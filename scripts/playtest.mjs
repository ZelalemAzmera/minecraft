import fs from 'node:fs';
import path from 'node:path';
import { testTmpPath } from './test-paths.mjs';
import { runSurvivalScenario } from './survival-scenario.mjs';
import { runCombatScenario } from './combat-food-scenario.mjs';
import { runSaveScenario } from './save-scenario.mjs';
import { runNetherScenario } from './nether-scenario.mjs';
import { runEndScenario } from './end-scenario.mjs';
import { runBedScenario } from './bed-scenario.mjs';
import { runDoorLadderScenario } from './doorladder-scenario.mjs';
import { runSwimScenario } from './swim-scenario.mjs';

// Each scenario owns its own headless Chrome (see test-e2e.mjs); the port is
// passed through so concurrent runs never share (and corrupt) one browser.
const CDP_HTTP = `http://localhost:${process.env.CDP_PORT || 9222}`;
// The prefilled hotbar loadout exists only for the regression suite; survival
// must always start from the normal empty-inventory URL. `fresh=1` makes every
// scenario start from a clean world instead of auto-loading a stored save.
const GAME_URL = process.env.GAME_URL || (process.env.SCENARIO === 'survival'
  ? 'http://localhost:3011/?seed=4459656&fresh=1'
  : 'http://localhost:3011/?seed=4459656&loadout=test&fresh=1');
const OUT = process.env.PLAYTEST_OUT || testTmpPath('minecraft-playtest');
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
async function lookBy(dx, dy) {
  // Camera rotates by movement * 0.002 only while the right button is held.
  let remainingX = dx, remainingY = dy;
  for (let i = 0; i < 12 && (Math.abs(remainingX) > 1 || Math.abs(remainingY) > 1); i++) {
    const stepX = Math.max(-250, Math.min(250, remainingX));
    const stepY = Math.max(-250, Math.min(250, remainingY));
    await beginLook();
    await mouse('mouseMoved', Math.max(1, Math.min(1279, mouseX + stepX)), Math.max(1, Math.min(719, mouseY + stepY)));
    await endLook();
    await mouse('mouseMoved', 640, 360);
    remainingX -= stepX; remainingY -= stepY;
    await sleep(120);
  }
}
async function lookAt(target) {
  for (let i = 0; i < 10; i++) {
    const s = await evaluate(`(() => {
      const g = game, c = g.camera.position, r = g.player.getState().rotation, t = ${JSON.stringify(target)};
      const d = {x:t.x-c.x, y:t.y-c.y, z:t.z-c.z};
      const len = Math.hypot(d.x,d.y,d.z) || 1;
      return { yaw:r.y, pitch:r.x, desiredYaw:Math.atan2(-d.x/len,-d.z/len), desiredPitch:Math.asin(Math.max(-1,Math.min(1,d.y/len))) };
    })()`);
    const dyaw = ((s.desiredYaw - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const dpitch = s.desiredPitch - s.pitch;
    if (Math.abs(dyaw) < 0.03 && Math.abs(dpitch) < 0.03) return true;
    await lookBy(-dyaw / 0.002, -dpitch / 0.002);
  }
  return false;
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
  if (process.env.SCENARIO === 'survival') {
    await runSurvivalScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click,
      clickElement, waitForValue, waitReady, lookAt, aim, mouse, sleep, GAME_URL });
  } else if (process.env.SCENARIO === 'combat') {
    await runCombatScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click,
      clickElement, waitForValue, waitReady, lookAt, aim, mouse, sleep, GAME_URL });
  } else if (process.env.SCENARIO === 'save') {
    await runSaveScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click,
      clickElement, waitForValue, waitReady, lookAt, aim, mouse, sleep, GAME_URL });
  } else if (process.env.SCENARIO === 'nether') {
    await runNetherScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click,
      clickElement, waitForValue, waitReady, lookAt, aim, mouse, sleep, GAME_URL });
  } else if (process.env.SCENARIO === 'end') {
    await runEndScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click,
      clickElement, waitForValue, waitReady, lookAt, aim, mouse, sleep, GAME_URL });
  } else if (process.env.SCENARIO === 'bed') {
    await runBedScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click,
      clickElement, waitForValue, waitReady, lookAt, aim, mouse, sleep, GAME_URL });
  } else if (process.env.SCENARIO === 'doorladder') {
    await runDoorLadderScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click,
      clickElement, waitForValue, waitReady, lookAt, aim, mouse, sleep, GAME_URL });
  } else if (process.env.SCENARIO === 'swim') {
    await runSwimScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click,
      clickElement, waitForValue, waitReady, lookAt, aim, mouse, sleep, GAME_URL });
  } else {
  await cdp('Page.navigate', { url: GAME_URL });
  await waitReady();
  const readyData = await evaluate('({chunks:game.world.getLoadedChunkCount(), stats:game.blockRenderer.stats, position:game.player.getState().position})');
  report.steps.push({ name: 'world-ready', data: { ...readyData, passed: readyData.chunks >= 100 && readyData.stats.triangles > 0 && readyData.stats.drawCalls > readyData.chunks } });

  // Survival starts here: spawn must be dry land with wood in reach.
  const spawnData = await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const feet = {x:Math.floor(p.x), y:Math.floor(p.y), z:Math.floor(p.z)};
    let bodyIntersections = 0;
    for (let dx=-1; dx<=1; dx++) for (let dz=-1; dz<=1; dz++) for (let dy=0; dy<=1; dy++) {
      if (g.world.getBlock(feet.x+dx,feet.y+dy,feet.z+dz) !== 0) bodyIntersections++;
    }
    let logs = 0, water = 0, nearestLog = null;
    for (let dx=-24; dx<=24; dx++) for (let dz=-24; dz<=24; dz++) {
      const chunk = g.world.getChunkAt(feet.x+dx, feet.z+dz);
      if (!chunk) continue;
      for (let y=Math.max(1,feet.y-12); y<feet.y+16; y++) {
        const b = g.world.getBlock(feet.x+dx, y, feet.z+dz);
        if (b === 6) {
          logs++;
          const distance = Math.hypot(dx, y-p.y, dz);
          if (!nearestLog || distance < nearestLog.distance) nearestLog = {x:feet.x+dx+0.5,y:y+1,z:feet.z+dz+0.5,distance};
        } else if (b === 9) water++;
      }
    }
    return { position:p, ground:g.world.getBlock(feet.x, feet.y-1, feet.z), atFeet:g.world.getBlock(feet.x,feet.y,feet.z), logs, water, nearestLog, bodyIntersections };
  })()`);
  report.steps.push({ name: 'spawn-on-land', data: { ...spawnData, passed: spawnData.ground !== 0 && spawnData.ground !== 9 && spawnData.atFeet === 0 && spawnData.bodyIntersections === 0 && spawnData.logs > 0 } });

  await click('left');
  await sleep(500);
  const canvasData = await evaluate('({pointerLock:document.pointerLockElement?.id || null, focused:document.activeElement?.id || null, hintHidden:document.getElementById("play-hint")?.classList.contains("hidden")})');
  report.steps.push({ name: 'canvas-click', data: { ...canvasData, passed: canvasData.focused === 'game-canvas' && canvasData.hintHidden } });
  if (spawnData.nearestLog) await lookAt(spawnData.nearestLog);
  await sleep(300);
  report.screenshots.push(await screenshot('00-spawn'));

  // Actual right-drag cycles aim down toward the terrain.
  let aimed = await aim();
  for (let i = 0; i < 7 && !aimed.hit; i++) {
    await dragDown();
    aimed = await aim();
  }
  report.steps.push({ name: 'mouse-look', data: { ...aimed, passed: !!aimed.hit } });
  report.screenshots.push(await screenshot('01-terrain'));

  // Probe for an open, supported corridor using read-only raycasts, then verify
  // both W and S against the camera direction. A one-way distance test is not enough.
  const movementProbe = await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const directions = [{x:0,z:-1},{x:1,z:0},{x:0,z:1},{x:-1,z:0}];
    for (const direction of directions) {
      const low = g.world.raycast({x:p.x,y:p.y+0.2,z:p.z}, direction, 4);
      const high = g.world.raycast({x:p.x,y:p.y+1.5,z:p.z}, direction, 4);
      const grounds = [1,2,3].map(distance => g.world.raycast(
        {x:p.x+direction.x*distance, y:p.y+1, z:p.z+direction.z*distance},
        {x:0,y:-1,z:0}, 6));
      const safeDescent = grounds.every(ground => ground && ground.y + 1 <= p.y + 0.05 && ground.y + 1 >= p.y - 1.1 && g.world.getBlock(ground.x,ground.y,ground.z) !== 9);
      if (!low && !high && safeDescent) {
        return {direction, grounds, eyeY:g.camera.position.y};
      }
    }
    return null;
  })()`);
  let before = await evaluate('game.player.getState().position');
  let after = before;
  let afterBack = before;
  let forwardDistance = 0, backwardDistance = 0;
  let afterWalkInput = null, movementView = null, duringWalk = null;
  if (movementProbe) {
    const walkForward = movementProbe.direction;
    await lookAt({ x:before.x + walkForward.x*6, y:movementProbe.eyeY, z:before.z + walkForward.z*6 });
    movementView = await aim();
    await sendKey('KeyW', 'w', 87, true);
    await sleep(300);
    duringWalk = await evaluate(`(() => {
      const p = game.player, d = game.camera.position.clone();
      game.camera.getWorldDirection(d);
      return {input:{forward:p.input.forward,backward:p.input.backward}, velocity:{...p.getState().velocity}, direction:{x:d.x,y:d.y,z:d.z}, position:{...p.getState().position}};
    })()`);
    after = await waitForValue(`(() => {
      const p = game.player.getState().position, b = ${JSON.stringify(before)}, d = ${JSON.stringify(walkForward)};
      return {...p, forwardDistance:(p.x-b.x)*d.x+(p.z-b.z)*d.z};
    })()`, v => v.forwardDistance > 1.5, 4000);
    await sendKey('KeyW', 'w', 87, false);
    await sleep(300);
    after = await evaluate('game.player.getState().position');
    forwardDistance = (after.x-before.x)*walkForward.x + (after.z-before.z)*walkForward.z;

    await waitForValue('game.player.getState().isGrounded', grounded => grounded, 3000);
    // Returning along a downhill probe may require jumping back up a full block.
    await sendKey('Space', ' ', 32, true);
    await sendKey('KeyS', 's', 83, true);
    await waitForValue(`(() => {
      const p = game.player.getState().position, b = ${JSON.stringify(after)}, d = ${JSON.stringify(walkForward)};
      return {...p, backwardDistance:(p.x-b.x)*d.x+(p.z-b.z)*d.z};
    })()`, v => v.backwardDistance < -1.5, 5000);
    await sendKey('KeyS', 's', 83, false);
    await sendKey('Space', ' ', 32, false);
    await sleep(300);
    afterBack = await evaluate('game.player.getState().position');
    backwardDistance = (afterBack.x-after.x)*walkForward.x + (afterBack.z-after.z)*walkForward.z;
    afterWalkInput = await evaluate('({forward:game.player.input.forward,backward:game.player.input.backward})');
  }
  report.steps.push({ name: 'walk-forward', data: { movementProbe, movementView, duringWalk, before, after, afterBack, forwardDistance, backwardDistance, afterWalkInput, passed: !!movementProbe && forwardDistance > 1.2 && backwardDistance < -1.2 && !afterWalkInput?.forward && !afterWalkInput?.backward } });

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

  // Place a table against a nearby face without walking off the probed corridor.
  await tapKey('Digit4', '4', 52);
  await sleep(250);
  if (placeTarget) {
    const stoneCenter = {x:placeTarget.x+0.5,y:placeTarget.y+0.5,z:placeTarget.z+0.5};
    await waitForValue('game.player.getState().isGrounded', grounded => grounded, 3000);
    await lookAt(stoneCenter);
    await sendKey('KeyS', 's', 83, true);
    await sleep(450);
    await sendKey('KeyS', 's', 83, false);
    await sleep(300);
    await lookAt(stoneCenter);
    await sleep(250);
  }
  aimed = await aim();
  for (let i = 0; i < 4 && !aimed.hit; i++) {
    await dragDown();
    aimed = await aim();
  }
  aimed = await avoidPlayerCell(aimed);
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
  // A crafting table takes 2.5s of simulated time to break. Under the software
  // renderer the simulation can advance slower than wall time, so allow a
  // generous real-time window rather than a barely-sufficient 10s.
  await waitForValue('window.__breakCalls.length', count => count > 0, 25000);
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

  // Pause menu: first Esc opens a clickable menu, world freezes, settings
  // controls work through real clicks/keys, and buttons resume the game.
  const pauseTimeBefore = await evaluate('game.world.getTimeOfDay()');
  await tapKey('Escape', 'Escape', 27);
  await sleep(350);
  const pauseInfo = await evaluate(`(() => {
    const menu = document.getElementById('pause-menu');
    const main = document.getElementById('pause-main');
    const settings = document.getElementById('pause-settings');
    return {
      paused: game.isPaused,
      menu: !!menu,
      pointerEvents: menu ? getComputedStyle(menu).pointerEvents : null,
      mainVisible: !!main && getComputedStyle(main).display !== 'none',
      settingsVisible: !!settings && getComputedStyle(settings).display !== 'none',
      time: game.world.getTimeOfDay(),
    };
  })()`);
  await sleep(700);
  const pausedTimeAfter = await evaluate('game.world.getTimeOfDay()');
  report.steps.push({ name: 'pause-escape', data: { ...pauseInfo, pausedTimeAfter, passed: pauseInfo.paused && pauseInfo.menu && pauseInfo.pointerEvents === 'auto' && pauseInfo.mainVisible && !pauseInfo.settingsVisible && pauseInfo.time === pausedTimeAfter } });
  report.screenshots.push(await screenshot('06-pause-menu'));

  await clickElement('#settings-btn');
  await sleep(250);
  const settingsOpened = await evaluate(`(() => {
    const main = document.getElementById('pause-main'), settings = document.getElementById('pause-settings');
    return { mainVisible: getComputedStyle(main).display !== 'none', settingsVisible: getComputedStyle(settings).display !== 'none' };
  })()`);
  report.steps.push({ name: 'pause-settings-open', data: { ...settingsOpened, passed: !settingsOpened.mainVisible && settingsOpened.settingsVisible } });
  report.screenshots.push(await screenshot('07-pause-settings'));

  // FOV slider: real click changes the value and camera immediately; Home +
  // arrow keys restore 70 exactly so later camera math is unchanged.
  await clickElement('#setting-fov');
  await sleep(200);
  const fovClicked = await evaluate(`({value:Number(document.getElementById('setting-fov').value), fov:game.camera.fov, label:document.getElementById('setting-fov-value').textContent})`);
  await tapKey('Home', 'Home', 36);
  await sleep(100);
  const fovMin = await evaluate(`({value:Number(document.getElementById('setting-fov').value), fov:game.camera.fov})`);
  for (let i = 0; i < 20; i++) await tapKey('ArrowRight', 'ArrowRight', 39);
  await sleep(150);
  const fovRestored = await evaluate(`({value:Number(document.getElementById('setting-fov').value), fov:game.camera.fov, label:document.getElementById('setting-fov-value').textContent})`);
  report.steps.push({
    name: 'settings-fov',
    data: {
      clicked: fovClicked, min: fovMin, restored: fovRestored,
      passed: fovClicked.value !== 70 && Math.abs(fovClicked.fov - fovClicked.value) < 0.01 && fovClicked.label === String(fovClicked.value) &&
        fovMin.value === 50 && fovMin.fov === 50 && fovRestored.value === 70 && fovRestored.fov === 70 && fovRestored.label === '70',
    },
  });

  // Mouse sensitivity slider: click changes player sensitivity; restore to 1.0.
  await clickElement('#setting-sensitivity');
  await sleep(200);
  const sensClicked = await evaluate(`({value:Number(document.getElementById('setting-sensitivity').value), sensitivity:game.player.getSensitivity(), label:document.getElementById('setting-sensitivity-value').textContent})`);
  await tapKey('Home', 'Home', 36);
  await sleep(100);
  const sensMin = await evaluate(`({value:Number(document.getElementById('setting-sensitivity').value), sensitivity:game.player.getSensitivity()})`);
  for (let i = 0; i < 15; i++) await tapKey('ArrowRight', 'ArrowRight', 39);
  await sleep(150);
  const sensRestored = await evaluate(`({value:Number(document.getElementById('setting-sensitivity').value), sensitivity:game.player.getSensitivity(), label:document.getElementById('setting-sensitivity-value').textContent})`);
  report.steps.push({
    name: 'settings-sensitivity',
    data: {
      clicked: sensClicked, min: sensMin, restored: sensRestored,
      passed: sensClicked.value !== 1 && Math.abs(sensClicked.sensitivity - sensClicked.value) < 0.001 && sensClicked.label === sensClicked.value.toFixed(2) &&
        sensMin.value === 0.25 && sensMin.sensitivity === 0.25 && sensRestored.value === 1 && sensRestored.sensitivity === 1,
    },
  });

  // Render distance slider: changing it updates the world radius live; restore 5.
  await clickElement('#setting-render-distance');
  await sleep(150);
  await tapKey('Home', 'Home', 36);
  await sleep(150);
  const rdMin = await evaluate(`({value:Number(document.getElementById('setting-render-distance').value), radius:game.world.getRenderDistance()})`);
  for (let i = 0; i < 2; i++) await tapKey('ArrowRight', 'ArrowRight', 39);
  await sleep(150);
  const rdFour = await evaluate(`({value:Number(document.getElementById('setting-render-distance').value), radius:game.world.getRenderDistance()})`);
  await tapKey('ArrowRight', 'ArrowRight', 39);
  await sleep(150);
  const rdRestored = await evaluate(`({value:Number(document.getElementById('setting-render-distance').value), radius:game.world.getRenderDistance()})`);
  report.steps.push({
    name: 'settings-render-distance',
    data: {
      min: rdMin, four: rdFour, restored: rdRestored,
      passed: rdMin.value === 2 && rdMin.radius === 2 && rdFour.value === 4 && rdFour.radius === 4 && rdRestored.value === 5 && rdRestored.radius === 5,
    },
  });

  // Esc while a slider is focused returns from settings to the main pause page.
  await tapKey('Escape', 'Escape', 27);
  await sleep(250);
  const settingsEsc = await evaluate(`(() => {
    const main = document.getElementById('pause-main'), settings = document.getElementById('pause-settings');
    return { paused: game.isPaused, menu: !!document.getElementById('pause-menu'), mainVisible: getComputedStyle(main).display !== 'none', settingsVisible: getComputedStyle(settings).display !== 'none' };
  })()`);
  report.steps.push({ name: 'pause-settings-escape', data: { ...settingsEsc, passed: settingsEsc.paused && settingsEsc.menu && settingsEsc.mainVisible && !settingsEsc.settingsVisible } });

  // Real click on Back to Game resumes the simulation and refocuses the canvas.
  await clickElement('#resume-btn');
  await sleep(400);
  const resumed = await evaluate('({paused:game.isPaused, menu:!!document.getElementById("pause-menu"), active:document.activeElement?.id ?? null, time:game.world.getTimeOfDay()})');
  await sleep(800);
  const resumedTime = await evaluate('game.world.getTimeOfDay()');
  report.steps.push({
    name: 'pause-resume-click',
    data: {
      ...resumed, resumedTime,
      passed: resumed.paused === false && resumed.menu === false && resumed.active === 'game-canvas' && resumedTime !== resumed.time,
    },
  });

  // Esc toggles pause and resume with the keyboard too.
  await tapKey('Escape', 'Escape', 27);
  await sleep(300);
  const escPaused = await evaluate('({paused:game.isPaused, menu:!!document.getElementById("pause-menu")})');
  await tapKey('Escape', 'Escape', 27);
  await sleep(300);
  const escResumed = await evaluate('({paused:game.isPaused, menu:!!document.getElementById("pause-menu"), active:document.activeElement?.id ?? null})');
  report.steps.push({ name: 'pause-escape-toggle', data: { escPaused, escResumed, passed: escPaused.paused && escPaused.menu && !escResumed.paused && !escResumed.menu && escResumed.active === 'game-canvas' } });

  // Night/day are initial scenarios; all later changes come from real simulation ticks.
  await cdp('Page.navigate', { url: `${GAME_URL}&time=13000` });
  await waitReady();
  await click('left');
  const nightData = await waitForValue('({time:game.world.getTimeOfDay(),entities:game.world.getEntities().length,visibleModels:game.mobRenderer.models.size})', v => v.entities > 0, 20000);
  const nightLighting = await evaluate(`(() => {
    const g = game, color = g.scene.background;
    return { skyBrightness:color ? (color.r+color.g+color.b)/3 : null, sunIntensity:g.scene.sunLight?.intensity ?? null, moonIntensity:g.scene.moonLight?.intensity ?? null };
  })()`);
  report.steps.push({ name: 'night-lighting', data: { ...nightLighting, passed: nightLighting.skyBrightness !== null && nightLighting.skyBrightness < 0.3 && nightLighting.sunIntensity !== null && nightLighting.sunIntensity <= 0.1001 } });
  const nearest = await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const mobs = g.world.getEntities().map(e => ({ id:e.id, type:e.type, position:e.position, distance:Math.hypot(e.position.x-p.x, e.position.y-p.y, e.position.z-p.z) }));
    mobs.sort((a,b) => a.distance - b.distance);
    return mobs[0] ?? null;
  })()`);
  if (nearest) await lookAt({ x: nearest.position.x, y: nearest.position.y + 1, z: nearest.position.z });
  await sleep(400);
  const visibility = await evaluate(`(() => {
    const g = game, id = ${nearest?.id ?? -1};
    const e = g.world.getEntities().find(e => e.id === id);
    if (!e) return { onScreen:false };
    const v = new g.camera.position.constructor(e.position.x, e.position.y + 1, e.position.z);
    v.project(g.camera);
    return { onScreen:Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z > -1 && v.z < 1, ndc:{x:v.x,y:v.y,z:v.z} };
  })()`);
  report.steps.push({ name: 'night-mobs', data: { ...nightData, nearest, visibility, passed: nightData.entities > 0 && nightData.visibleModels === nightData.entities && !!nearest && nearest.distance < 60 && visibility.onScreen } });
  report.screenshots.push(await screenshot('04-night-mobs'));

  await cdp('Page.navigate', { url: `${GAME_URL}&time=22500` });
  await waitReady();
  await click('left');
  const spawnedBeforeDawn = await waitForValue('game.world.getEntities().length', count => count > 0, 15000);
  const dayData = await waitForValue('({time:game.world.getTimeOfDay(),entities:game.world.getEntities().length})', v => v.time >= 23000 && v.entities === 0, 45000);
  report.steps.push({ name: 'day-despawn', data: { spawnedBeforeDawn, ...dayData, passed: spawnedBeforeDawn > 0 && dayData.time >= 23000 && dayData.entities === 0 } });

  report.screenshots.push(await screenshot('05-final'));
  const requiredSteps = ['world-ready','spawn-on-land','canvas-click','mouse-look','walk-forward','place-stone','crafting-table-interaction','crafting-recipe','mine-block','inventory-open','inventory-close','pause-escape','pause-settings-open','settings-fov','settings-sensitivity','settings-render-distance','pause-settings-escape','pause-resume-click','pause-escape-toggle','night-mobs','night-lighting','day-despawn'];
  report.failures = requiredSteps.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && errors.length === 0;
  }
} catch (error) {
  report.fatal = error.stack || String(error);
  report.passed = false;
  try { report.screenshots.push(await screenshot('error')); } catch {}
}
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
ws.close();
