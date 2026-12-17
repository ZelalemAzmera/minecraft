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
async function dragUp(amount = 100) {
  await beginLook();
  await mouse('mouseMoved', 640, Math.max(0, 100 - amount));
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
async function clickElement(selector, button = 'left') {
  const point = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {x:r.left + r.width / 2, y:r.top + r.height / 2};
  })()`);
  if (!point) throw new Error(`Missing clickable element: ${selector}`);
  await click(button, point.x, point.y);
}
async function waitForValue(expression, predicate, timeout = 30000) {
  const start = Date.now();
  let value;
  while (Date.now() - start < timeout) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await sleep(500);
  }
  return value;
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
  const readyData = await evaluate('({chunks:game.world.getLoadedChunkCount(), stats:game.blockRenderer.stats, position:game.player.getState().position})');
  report.steps.push({ name: 'world-ready', data: { ...readyData, passed: readyData.chunks >= 100 && readyData.stats.triangles > 0 && readyData.stats.drawCalls > readyData.chunks } });

  await click('left');
  await sleep(500);
  const canvasData = await evaluate('({pointerLock:document.pointerLockElement?.id || null, focused:document.activeElement?.id || null, hintHidden:document.getElementById("play-hint")?.classList.contains("hidden")})');
  report.steps.push({ name: 'canvas-click', data: { ...canvasData, passed: canvasData.focused === 'game-canvas' && canvasData.hintHidden } });

  // Actual right-drag cycles aim down toward the terrain.
  let aimed = await aim();
  for (let i = 0; i < 7 && !aimed.hit; i++) {
    await dragDown();
    aimed = await aim();
  }
  report.steps.push({ name: 'mouse-look', data: { ...aimed, passed: !!aimed.hit } });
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
  const stoneCountBefore = await evaluate('game.player.getSelectedItem()?.count ?? 0');
  await evaluate(`(() => {
    window.__placeCalls = [];
    game.player.setOnBlockPlace((x,y,z,type) => window.__placeCalls.push({x,y,z,type}));
  })()`);
  await click('right');
  await sleep(500);
  const placedType = placeTarget ? await evaluate(`game.world.getBlock(${placeTarget.x},${placeTarget.y},${placeTarget.z})`) : null;
  const placeCalls = await evaluate('window.__placeCalls');
  const stoneCountAfter = await evaluate('game.player.getSelectedItem()?.count ?? 0');
  const placePassed = !!placeTarget && placedType === 3 && stoneCountAfter === stoneCountBefore - 1 && placeCalls.length === 1;
  report.steps.push({ name: 'place-stone', data: { selectedSlot, target: placeTarget, stoneCountBefore, stoneCountAfter, placeCalls, resultingType: placedType, passed: placePassed } });

  // Step back as a player would, then place a table against the new stone block.
  await sendKey('KeyS', 's', 83, true);
  await waitForValue('game.player.getState().position.z', z => z > 1.2, 12000);
  await sendKey('KeyS', 's', 83, false);
  await sleep(250);
  await tapKey('Digit4', '4', 52);
  await sleep(250);
  aimed = await aim();
  for (let i = 0; i < 4 && !aimed.hit; i++) {
    await dragDown();
    aimed = await aim();
  }
  // Aim slightly farther away so the placement cell is outside the player AABB.
  if (aimed.hit) {
    await dragUp(30);
    aimed = await aim();
  }
  const tablePosition = aimed.place;
  const tableDebug = await evaluate('({position:game.player.getState().position,item:game.player.getSelectedItem(),hit:game.world.raycast(game.camera.position,game.camera.getWorldDirection(game.camera.position.clone()),5)})');
  await click('right');
  await sleep(500);
  const tableType = tablePosition ? await evaluate(`game.world.getBlock(${tablePosition.x},${tablePosition.y},${tablePosition.z})`) : null;
  await click('right');
  await sleep(500);
  const tableUI = await evaluate('({open:game.blockEntityOpen, slots:document.querySelectorAll(".slot").length})');
  report.steps.push({ name: 'crafting-table-interaction', data: { target: tablePosition, tableDebug, tableType, ...tableUI, passed: tableType === 15 && tableUI.open && tableUI.slots === 45 } });

  // Craft sticks through actual slot clicks: two vertical planks -> four sticks.
  const sticksBefore = await evaluate('game.player.getState().inventory.slots.filter(s => s?.type === 200).reduce((n,s) => n+s.count,0)');
  const craftTrace = [];
  const traceCraft = async label => craftTrace.push({ label, state: await evaluate('({dragged:game.blockEntityUI?.draggedItem,grid:game.blockEntityUI?.craftingGrid,playerPlanks:game.player.getState().inventory.slots[2],result:game.blockEntityUI?.craftingResult})') });
  await traceCraft('initial');
  await clickElement('.slot[data-target="player"][data-index="2"]');
  await traceCraft('picked planks');
  await clickElement('.slot[data-target="block"][data-index="0"]', 'right');
  await traceCraft('placed first single');
  await clickElement('.slot[data-target="block"][data-index="3"]', 'right');
  await traceCraft('placed second single');
  await clickElement('.slot[data-target="player"][data-index="2"]');
  await traceCraft('returned remaining planks');
  await sleep(250);
  const resultPreview = await evaluate('game.blockEntityUI?.craftingResult ?? null');
  await clickElement('#crafting-result');
  await sleep(300);
  const sticksAfter = await evaluate('game.player.getState().inventory.slots.filter(s => s?.type === 200).reduce((n,s) => n+s.count,0)');
  const gridRemaining = await evaluate('game.blockEntityUI.craftingGrid.flat().filter(Boolean).reduce((n,s) => n+s.count,0)');
  report.steps.push({ name: 'crafting-recipe', data: { sticksBefore, sticksAfter, resultPreview, gridRemaining, craftTrace, passed: resultPreview?.type === 200 && sticksAfter === sticksBefore + 4 && gridRemaining === 0 } });
  report.screenshots.push(await screenshot('03-crafting-table'));
  if (tableUI.open) {
    await tapKey('KeyE', 'e', 69);
    await sleep(300);
  }

  await tapKey('Digit7', '7', 55);
  await sleep(200);
  aimed = await aim();
  const breakTarget = aimed.hit;
  const breakTypeBefore = breakTarget ? await evaluate(`game.world.getBlock(${breakTarget.x},${breakTarget.y},${breakTarget.z})`) : null;
  await evaluate(`(() => {
    window.__breakCalls = [];
    game.player.setOnBlockBreak((x,y,z,drops) => window.__breakCalls.push({x,y,z,drops}));
  })()`);
  await mouse('mousePressed', 640, 360, 'left', 1);
  await sleep(400);
  const duringMine = await evaluate('({progress:game.player.breakProgress,breaking:game.player.breakingBlock,left:game.player.input.leftClick,blockUI:game.blockEntityOpen,inventory:game.inventoryOpen})');
  await waitForValue('window.__breakCalls.length', count => count > 0, 10000);
  await mouse('mouseReleased', 640, 360, 'left', 1);
  await sleep(300);
  const brokenType = breakTarget ? await evaluate(`game.world.getBlock(${breakTarget.x},${breakTarget.y},${breakTarget.z})`) : null;
  const breakCalls = await evaluate('window.__breakCalls');
  const brokeIntendedTarget = !!breakTarget && breakCalls.some(c => c.x === breakTarget.x && c.y === breakTarget.y && c.z === breakTarget.z);
  const minePassed = !!breakTarget && breakTypeBefore > 0 && brokenType === 0 && brokeIntendedTarget && (duringMine.progress > 0 || breakCalls.length > 0);
  report.steps.push({ name: 'mine-block', data: { target: breakTarget, breakTypeBefore, duringMine, breakCalls, resultingType: brokenType, passed: minePassed } });
  report.screenshots.push(await screenshot('02-after-mining'));

  await tapKey('KeyE', 'e', 69);
  await sleep(500);
  const inventoryData = await evaluate('({open:game.inventoryOpen, slots:document.querySelectorAll(".inventory-slot,.crafting-slot").length})');
  report.steps.push({ name: 'inventory-open', data: { ...inventoryData, passed: inventoryData.open && inventoryData.slots === 45 } });
  report.screenshots.push(await screenshot('03-inventory'));
  await tapKey('KeyE', 'e', 69);
  await sleep(300);
  const inventoryClosed = await evaluate('!game.inventoryOpen && !document.getElementById("inventory-overlay")');
  report.steps.push({ name: 'inventory-close', data: { closed: inventoryClosed, passed: inventoryClosed } });

  // Night/day are initial scenarios; all later changes come from real simulation ticks.
  await cdp('Page.navigate', { url: `${GAME_URL}&time=13000` });
  await waitReady();
  await click('left');
  const nightData = await waitForValue('({time:game.world.getTimeOfDay(),entities:game.world.getEntities().length,visibleModels:game.mobRenderer.models.size})', v => v.entities > 0, 20000);
  report.steps.push({ name: 'night-mobs', data: { ...nightData, passed: nightData.entities > 0 && nightData.visibleModels === nightData.entities } });
  report.screenshots.push(await screenshot('04-night-mobs'));

  await cdp('Page.navigate', { url: `${GAME_URL}&time=22500` });
  await waitReady();
  await click('left');
  const spawnedBeforeDawn = await waitForValue('game.world.getEntities().length', count => count > 0, 15000);
  const dayData = await waitForValue('({time:game.world.getTimeOfDay(),entities:game.world.getEntities().length})', v => v.time >= 23000 && v.entities === 0, 45000);
  report.steps.push({ name: 'day-despawn', data: { spawnedBeforeDawn, ...dayData, passed: spawnedBeforeDawn > 0 && dayData.time >= 23000 && dayData.entities === 0 } });

  report.screenshots.push(await screenshot('05-final'));
  const requiredSteps = ['world-ready','canvas-click','mouse-look','walk-forward','place-stone','crafting-table-interaction','crafting-recipe','mine-block','inventory-open','inventory-close','night-mobs','day-despawn'];
  report.failures = requiredSteps.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && errors.length === 0;
} catch (error) {
  report.fatal = error.stack || String(error);
  report.passed = false;
  try { report.screenshots.push(await screenshot('error')); } catch {}
}
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
ws.close();
