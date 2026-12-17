import fs from 'node:fs';
import path from 'node:path';

const CDP_HTTP = 'http://localhost:9222';
const GAME_URL = process.env.GAME_URL || 'http://localhost:3011/?seed=4459656';
const OUT = process.env.PLAYTEST_OUT || 'C:/Users/zelal/AppData/Local/Temp/opencode/minecraft-playtest';
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const targets = await (await fetch(`${CDP_HTTP}/json/list`)).json();
const target = targets.find(t => t.type === 'page');
if (!target) throw new Error('No Chrome page target found');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let nextId = 1;
const pending = new Map();
const errors = [];
ws.onmessage = event => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.text + ': ' + (msg.params.exceptionDetails.exception?.description || ''));
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error' && !msg.params.entry.text.includes('favicon')) errors.push(msg.params.entry.text);
};
function cdp(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function screenshot(name) {
  const result = await cdp('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = path.join(OUT, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
  return file;
}
async function sendKey(code, key, vk, down = true) {
  await cdp('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key, windowsVirtualKeyCode: vk });
}
async function tapKey(code, key, vk) { await sendKey(code, key, vk, true); await sendKey(code, key, vk, false); }
let mouseX = 640, mouseY = 360, rightDragging = false;
async function mouse(type, x, y, button = 'none', clickCount = 0) {
  mouseX = x; mouseY = y;
  await cdp('Input.dispatchMouseEvent', { type, x, y, button, clickCount, buttons: rightDragging ? 2 : 0 });
}
async function beginLook() {
  rightDragging = true;
  await mouse('mousePressed', mouseX, mouseY, 'right', 1);
}
async function endLook() {
  await mouse('mouseReleased', mouseX, mouseY, 'right', 1);
  rightDragging = false;
}
async function dragDown() {
  await beginLook();
  await mouse('mouseMoved', 640, 400);
  await endLook();
  // Reposition without holding the button, then repeat for continuous turning.
  await mouse('mouseMoved', 640, 100);
  await sleep(300);
}
async function dragUp() {
  await beginLook();
  await mouse('mouseMoved', 640, 0);
  await endLook();
  await mouse('mouseMoved', 640, 100);
  await sleep(300);
}
async function click(button = 'left', x = 640, y = 360) {
  await mouse('mouseMoved', x, y);
  await sleep(60);
  await mouse('mousePressed', x, y, button, 1);
  await sleep(80);
  await mouse('mouseReleased', x, y, button, 1);
}
async function waitReady() {
  const start = Date.now();
  while (Date.now() - start < 120000) {
    const ready = await evaluate('!!(window.game && window.game.world && window.game.world.getLoadedChunkCount() >= 100 && window.game.blockRenderer.stats.triangles > 0)').catch(() => false);
    if (ready) return;
    await sleep(1000);
  }
  throw new Error('Game did not become ready');
}
async function avoidPlayerCell(initial) {
  let current = initial;
  for (let i = 0; i < 6 && current.place; i++) {
    const t = current.place;
    const inside = await evaluate(`(() => {
      const p = game.player.getState().position;
      const t = ${JSON.stringify(t)};
      const feet = {x:Math.floor(p.x),y:Math.floor(p.y),z:Math.floor(p.z)};
      const head = {x:Math.floor(p.x),y:Math.floor(p.y + 1.62),z:Math.floor(p.z)};
      return (t.x === feet.x && t.y === feet.y && t.z === feet.z) ||
             (t.x === head.x && t.y === head.y && t.z === head.z);
    })()`);
    if (!inside) break;
    await dragUp();
    current = await aim();
  }
  return current;
}
async function aim() {
  return evaluate(`(() => {
    const g = window.game;
    const origin = g.camera.position.clone();
    const direction = origin.constructor ? new origin.constructor() : origin.clone();
    g.camera.getWorldDirection(direction);
    const hit = g.world.raycast(origin, direction, 5);
    const place = g.world.getPlacePosition(origin, direction, 5);
    return { hit, place, hitType: hit ? g.world.getBlock(hit.x, hit.y, hit.z) : null, direction: {x:direction.x,y:direction.y,z:direction.z} };
  })()`);
}

const report = { steps: [], screenshots: [], errors };
try {
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Log.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: GAME_URL });
  await waitReady();
  report.steps.push({ name: 'world-ready', data: await evaluate('({chunks:game.world.getLoadedChunkCount(), stats:game.blockRenderer.stats, position:game.player.getState().position})') });

  await click('left');
  await sleep(500);
  report.steps.push({ name: 'canvas-click', data: await evaluate('({pointerLock:document.pointerLockElement?.id || null, focused:document.activeElement?.id || null, hintHidden:document.getElementById("play-hint")?.classList.contains("hidden")})') });

  // Actual right-drag cycles aim down toward the terrain.
  let aimed = await aim();
  for (let i = 0; i < 7 && !aimed.hit; i++) {
    await dragDown();
    aimed = await aim();
  }
  report.steps.push({ name: 'mouse-look', data: aimed });
  report.screenshots.push(await screenshot('01-terrain'));

  const before = await evaluate('game.player.getState().position');
  await sendKey('KeyW', 'w', 87, true);
  await sleep(2500);
  await sendKey('KeyW', 'w', 87, false);
  await sleep(300);
  let after = await evaluate('game.player.getState().position');
  let distance = Math.hypot(after.x - before.x, after.z - before.z);
  if (distance <= 0.5) {
    // Terrain may block forward movement; verify the opposite direction too.
    await sendKey('KeyS', 's', 83, true);
    await sleep(1800);
    await sendKey('KeyS', 's', 83, false);
    await sleep(300);
    after = await evaluate('game.player.getState().position');
    distance = Math.hypot(after.x - before.x, after.z - before.z);
  }
  report.steps.push({ name: 'walk-forward', data: { before, after, distance, passed: distance > 0.5 } });

  // Re-acquire a solid target after walking before placing or mining.
  aimed = await aim();
  for (let i = 0; i < 7 && !aimed.hit; i++) {
    await dragDown();
    aimed = await aim();
  }

  aimed = await avoidPlayerCell(aimed);

  // Place against a real face first, then mine the block we just placed.
  await tapKey('Digit2', '2', 50);
  await sleep(250);
  const selectedSlot = await evaluate('game.player.getState().selectedSlot');
  aimed = await aim();
  const placeTarget = aimed.place;
  await evaluate(`(() => {
    window.__placeCalls = [];
    window.__mouseEvents = [];
    game.player.setOnBlockPlace((x,y,z,type) => window.__placeCalls.push({x,y,z,type}));
    for (const type of ['mousedown','mouseup','mousemove']) {
      document.addEventListener(type, e => window.__mouseEvents.push({type,button:e.button,buttons:e.buttons,movementY:e.movementY}), true);
    }
  })()`);
  await click('right');
  await sleep(500);
  const placedType = placeTarget ? await evaluate(`game.world.getBlock(${placeTarget.x},${placeTarget.y},${placeTarget.z})`) : null;
  const clickState = await evaluate('({rightClick:game.player.input.rightClick,item:game.player.getSelectedItem(),lookDragDistance:game.player.lookDragDistance,selected:game.player.getState().selectedSlot,placeCalls:window.__placeCalls,mouseEvents:window.__mouseEvents.slice(-12)})');
  report.steps.push({ name: 'place-stone', data: { selectedSlot, target: placeTarget, clickState, resultingType: placedType, passed: !!placeTarget && placedType === 3 } });

  // Place a crafting table against the new stone block, then right-click it to open its UI.
  await tapKey('Digit4', '4', 52);
  await sleep(250);
  aimed = await aim();
  aimed = await avoidPlayerCell(aimed);
  const tablePosition = aimed.place;
  await click('right');
  await sleep(500);
  const tableType = tablePosition ? await evaluate(`game.world.getBlock(${tablePosition.x},${tablePosition.y},${tablePosition.z})`) : null;
  await click('right');
  await sleep(500);
  const tableUI = await evaluate('({open:game.blockEntityOpen, slots:document.querySelectorAll(".slot").length})');
  report.steps.push({ name: 'crafting-table-interaction', data: { target: tablePosition, tableType, ...tableUI, passed: tableType === 15 && tableUI.open && tableUI.slots > 0 } });
  report.screenshots.push(await screenshot('03-crafting-table'));
  if (tableUI.open) {
    await tapKey('KeyE', 'e', 69);
    await sleep(300);
  }

  await tapKey('Digit7', '7', 55);
  await sleep(200);
  aimed = await aim();
  const breakTarget = aimed.hit || placeTarget;
  await mouse('mousePressed', 640, 360, 'left', 1);
  await sleep(2000);
  const duringMine = await evaluate('({progress:game.player.breakProgress,breaking:game.player.breakingBlock,left:game.player.input.leftClick,blockUI:game.blockEntityOpen,inventory:game.inventoryOpen})');
  await sleep(2000);
  await mouse('mouseReleased', 640, 360, 'left', 1);
  await sleep(300);
  const brokenType = breakTarget ? await evaluate(`game.world.getBlock(${breakTarget.x},${breakTarget.y},${breakTarget.z})`) : null;
  const mineState = await evaluate('({progress:game.player.breakProgress,breaking:game.player.breakingBlock,left:game.player.input.leftClick,blockUI:game.blockEntityOpen,inventory:game.inventoryOpen})');
  report.steps.push({ name: 'mine-block', data: { target: breakTarget, duringMine, mineState, resultingType: brokenType, passed: !!breakTarget && brokenType === 0 } });
  report.screenshots.push(await screenshot('02-after-mining'));

  await tapKey('KeyE', 'e', 69);
  await sleep(500);
  report.steps.push({ name: 'inventory-open', data: await evaluate('({open:game.inventoryOpen, slots:document.querySelectorAll(".inventory-slot,.crafting-slot").length})') });
  report.screenshots.push(await screenshot('03-inventory'));
  await tapKey('KeyE', 'e', 69);
  await sleep(300);

  // Accelerate the day/night cycle only to exercise the already-implemented spawning rules.
  await evaluate('game.world.setTimeOfDay(13000)');
  await sleep(18000);
  report.steps.push({ name: 'night-mobs', data: await evaluate('({time:game.world.getTimeOfDay(), entities:game.world.getEntities().length, visibleModels:game.mobRenderer.models.size})') });
  report.screenshots.push(await screenshot('04-night-mobs'));
  await evaluate('game.world.setTimeOfDay(5000)');
  await sleep(1000);
  report.steps.push({ name: 'day-despawn', data: await evaluate('({entities:game.world.getEntities().length})') });

  report.screenshots.push(await screenshot('05-final'));
  report.passed = report.steps.filter(s => s.data?.passed === false).length === 0 && errors.length === 0;
} catch (error) {
  report.fatal = error.stack || String(error);
  report.passed = false;
  try { report.screenshots.push(await screenshot('error')); } catch {}
}
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
ws.close();
