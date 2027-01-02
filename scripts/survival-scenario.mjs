/**
 * Real-input survival progression scenario (Milestone 2).
 *
 * Starts from a completely empty normal survival inventory. Read-only queries
 * choose goals and verify outcomes; every movement, block break, block place,
 * inventory click, recipe, furnace interaction, and equip action is a real
 * CDP mouse/keyboard event. No game state is granted or mutated from script.
 */
export async function runSurvivalScenario(ctx) {
  const { report, cdp, evaluate, screenshot, sendKey, tapKey, click, clickElement,
    waitForValue, waitReady, lookAt, aim, mouse, sleep, GAME_URL } = ctx;
  const required = [];

  const record = (name, data) => {
    required.push(name);
    const passed = data?.passed === true;
    report.steps.push({ name, data: { ...data, passed } });
    return passed;
  };
  const waitUntil = async (expression, predicate, timeout = 10000, interval = 120) => {
    const start = Date.now();
    let value;
    while (Date.now() - start < timeout) {
      value = await evaluate(expression);
      if (predicate(value)) return { ok: true, value, elapsed: Date.now() - start };
      await sleep(interval);
    }
    return { ok: false, value, elapsed: Date.now() - start };
  };

  // ---- inventory / item helpers -------------------------------------------
  const count = type => evaluate(`game.player.getState().inventory.slots.filter(s => s?.type === ${type}).reduce((n,s) => n+s.count,0)`);
  const slot = type => evaluate(`game.player.getState().inventory.slots.findIndex(s => s?.type === ${type})`);
  const position = () => evaluate('({...game.player.getState().position})');
  const inventorySnapshot = () => evaluate(`game.player.getState().inventory.slots.map((s,i)=>s?{slot:i,type:s.type,count:s.count}:null).filter(Boolean)`);
  const openInventory = async () => {
    if (!(await evaluate('game.inventoryOpen'))) {
      if (await evaluate('game.blockEntityOpen')) {
        await tapKey('KeyE', 'e', 69);
        await sleep(350);
      }
      await tapKey('KeyE', 'e', 69);
      await sleep(400);
    }
    return evaluate('!!game.inventoryUI && game.inventoryOpen');
  };
  /** Close the inventory with the real E key and return focus to the canvas. */
  const closeInventory = async () => {
    if (await evaluate('game.inventoryOpen')) {
      await tapKey('KeyE', 'e', 69);
      await sleep(350);
    }
  };

  /** Make sure an item is in a hotbar slot (0-8), moving it through the real UI if needed. */
  const ensureHotbar = async type => {
    const index = await slot(type);
    if (index < 0) return -1;
    if (index < 9) return index;
    if (!(await openInventory())) return -1;
    const dest = await evaluate(`game.player.getState().inventory.slots.findIndex((s,i)=>i<9&&!s)`);
    if (dest < 0) { await closeInventory(); return -1; }
    await clickElement(`.inventory-slot[data-index="${index}"]`);
    await clickElement(`.inventory-slot[data-index="${dest}"]`);
    await closeInventory();
    return dest;
  };

  const select = async type => {
    const index = await ensureHotbar(type);
    if (index < 0 || index > 8) return false;
    await tapKey(`Digit${index + 1}`, String(index + 1), 49 + index);
    await sleep(250);
    return (await evaluate('game.player.getSelectedItem()?.type ?? null')) === type;
  };

  // ---- crafting through the actual InventoryUI ----------------------------
  const craft = async (name, placements, resultType, expectedDelta) => {
    if (!(await openInventory())) return record(name, { error: 'inventory did not open', placements, resultType });
    const before = await count(resultType);
    const ingredientTypes = [...new Set(placements.map(p => p.type))];
    const beforeIngredients = {};
    for (const type of ingredientTypes) beforeIngredients[type] = await count(type);
    const trace = [];
    for (const placement of placements) {
      const index = await slot(placement.type);
      trace.push({ placement, index });
      if (index < 0) return record(name, { trace, error: 'missing ingredient', beforeIngredients });
      await clickElement(`.inventory-slot[data-index="${index}"]`);
      await clickElement(`.crafting-slot[data-x="${placement.x}"][data-y="${placement.y}"]`, 'right');
      if (await evaluate('!!game.inventoryUI?.draggedItem')) {
        await clickElement(`.inventory-slot[data-index="${index}"]`);
      }
      await sleep(90);
    }
    const preview = await evaluate('game.inventoryUI?.craftingResult ?? null');
    const beforeResultClick = await evaluate('({grid:game.inventoryUI?.craftingGrid.flat().map(s=>s?{type:s.type,count:s.count}:null),dragged:game.inventoryUI?.draggedItem??null})');
    if (preview?.type === resultType) await clickElement('#crafting-result');
    await sleep(250);
    const after = await count(resultType);
    const afterIngredients = {};
    for (const type of ingredientTypes) afterIngredients[type] = await count(type);
    const gridRemaining = await evaluate('game.inventoryUI?.craftingGrid.flat().filter(Boolean).reduce((n,s)=>n+s.count,0) ?? -1');
    const ingredientsUsed = ingredientTypes.every(type => {
      const expected = placements.filter(p => p.type === type).length;
      return beforeIngredients[type] - afterIngredients[type] === expected;
    });
    return record(name, {
      before, after, preview, gridRemaining, beforeIngredients, afterIngredients, beforeResultClick, trace,
      passed: preview?.type === resultType && preview?.count === expectedDelta &&
        after === before + expectedDelta && gridRemaining === 0 && ingredientsUsed,
    });
  };

  // ---- movement / mining helpers ------------------------------------------
  const walkTo = async (tx, tz, tol = 0.26, maxSteps = 140) => {
    const targetX = tx + 0.5, targetZ = tz + 0.5;
    let stuck = 0;
    for (let i = 0; i < maxSteps; i++) {
      const p = await position();
      const grounded = await evaluate('game.player.getState().isGrounded');
      const d = Math.hypot(targetX - p.x, targetZ - p.z);
      if (d <= tol && grounded) return { reached: true, steps: i, position: p };
      await lookAt({ x: targetX, y: p.y + 1.62, z: targetZ });
      const far = d > 1.2;
      const needJump = far || stuck > 0;
      const minMove = far ? 0.14 : 0.02;
      if (needJump) await sendKey('Space', ' ', 32, true);
      await sendKey('KeyW', 'w', 87, true);
      const pulsed = await waitUntil(`(() => {
        const s=game.player.getState();
        return {x:s.position.x,y:s.position.y,z:s.position.z,grounded:s.isGrounded};
      })()`, v => {
        const d2 = Math.hypot(targetX - v.x, targetZ - v.z);
        const moved = Math.hypot(v.x - p.x, v.z - p.z);
        return (d2 <= tol && v.grounded) || moved >= minMove;
      }, 5000, 60);
      await sendKey('KeyW', 'w', 87, false);
      if (needJump) await sendKey('Space', ' ', 32, false);
      const after = await position();
      const moved = Math.hypot(after.x - p.x, after.z - p.z);
      if (moved < 0.012) stuck++; else stuck = 0;
      if (pulsed.ok) {
        const d2 = Math.hypot(targetX - after.x, targetZ - after.z);
        if (d2 <= tol && (await evaluate('game.player.getState().isGrounded'))) {
          return { reached: true, steps: i + 1, position: after };
        }
      }
    }
    const p = await position();
    return { reached: Math.hypot(targetX - p.x, targetZ - p.z) <= tol, steps: maxSteps, position: p };
  };

  /** Hold the real left mouse button while looking straight down until the player
   *  drops to/below targetFeetY, then release and wait for landing. */
  const digDown = async targetFeetY => {
    const start = await position();
    await lookAt({ x: start.x + 0.001, y: start.y - 12, z: start.z });
    await sleep(180);
    await mouse('mousePressed', 640, 360, 'left', 1);
    const t0 = Date.now();
    let released = false;
    let low = start.y;
    // 28 stone blocks with a wooden pickaxe need ~60s+ of wall time at the
    // software renderer's simulation rate; keep a generous budget.
    while (Date.now() - t0 < 90000) {
      const p = await position();
      low = Math.min(low, p.y);
      if (p.y <= targetFeetY) { released = true; break; }
      await sleep(100);
    }
    await mouse('mouseReleased', 640, 360, 'left', 1);
    const landed = await waitUntil('game.player.getState().isGrounded', v => v === true, 8000, 150);
    const end = await position();
    return {
      start, end, minY: low, released, landed: landed.ok, elapsed: Date.now() - t0,
      timeOfDay: await evaluate('game.world.getTimeOfDay()'),
      time: Date.now(),
    };
  };

  /** Scan the loaded world for blocks of the given types directly visible from the
   *  player's eye within maxDist (uses the game's own raycast, read-only). */
  const findVisible = (types, maxDist = 4.6) => evaluate(`(() => {
    const g=game, p=g.player.getState().position;
    const origin={x:p.x, y:p.y+1.62, z:p.z};
    const wanted=new Set(${JSON.stringify(types)});
    const found=[];
    const bx=Math.floor(p.x), by=Math.floor(p.y), bz=Math.floor(p.z);
    const a=${Math.ceil(maxDist)};
    for(let x=bx-a;x<=bx+a;x++)for(let z=bz-a;z<=bz+a;z++)for(let y=by-a;y<=by+a;y++){
      const t=g.world.getBlock(x,y,z);
      if(!wanted.has(t))continue;
      const dx=x+0.5-origin.x, dy=y+0.5-origin.y, dz=z+0.5-origin.z;
      const len=Math.hypot(dx,dy,dz);
      if(len>${maxDist})continue;
      const hit=g.world.raycast(origin,{x:dx/len,y:dy/len,z:dz/len},len+0.02);
      if(hit&&hit.x===x&&hit.y===y&&hit.z===z)found.push({x,y,z,distance:len,type:t});
    }
    return found.sort((a,b)=>a.distance-b.distance);
  })()`);

  const mine = async (target, inventoryType, timeout = 12000) => {
    const before = inventoryType === null ? 0 : await count(inventoryType);
    const typeBefore = await evaluate(`game.world.getBlock(${target.x},${target.y},${target.z})`);
    if (!typeBefore) return { target, typeBefore, broken: false, error: 'target is air', countBefore: before, countAfter: before };
    // Never aim while still falling from a jump: the eye moves while the
    // rotation stays fixed, which would slide the crosshair off the target.
    await waitUntil('game.player.getState().isGrounded', v => v === true, 3000, 80);
    // Settle the aim by polling until the crosshair actually hits the target.
    // The camera interpolates after movement (and right after the approach
    // walk), so a fixed look-at count can miss - observed as the bottom log
    // of a freshly reached tree failing 'aim did not hit target'.
    let view = null;
    for (let settle = 0; settle < 12; settle++) {
      await lookAt({ x: target.x + 0.5, y: target.y + 0.5, z: target.z + 0.5 });
      await sleep(140);
      view = await aim();
      if (view.hit && view.hit.x === target.x && view.hit.y === target.y && view.hit.z === target.z) break;
    }
    if (!view || !view.hit || view.hit.x !== target.x || view.hit.y !== target.y || view.hit.z !== target.z) {
      return { target, typeBefore, broken: false, error: 'aim did not hit target', view, countBefore: before, countAfter: before };
    }
    await mouse('mousePressed', 640, 360, 'left', 1);
    // Hold-and-mine with conditional re-aim: under the slow simulation the
    // aim drifts off the target (worse at range), and handleBlockBreak resets
    // breakProgress whenever the ray's target changes - distant blocks could
    // otherwise stall forever (observed: iron at 3.3-3.7m timing out at 40s
    // while 2.4-2.8m blocks broke in ~4.5s). Check the ray periodically and
    // re-aim only when it actually left the target, so pointless sweeps
    // (which would themselves reset progress) never happen.
    const mineStart = Date.now();
    let nextCheck = mineStart + 900;
    let mineOk = false;
    let reaims = 0;
    while (Date.now() - mineStart < timeout) {
      const v = await evaluate(`(() => ({
        type:game.world.getBlock(${target.x},${target.y},${target.z}),
        count:game.player.getState().inventory.slots.filter(s=>s?.type===${inventoryType}).reduce((n,s)=>n+s.count,0)
      }))()`);
      if (v.type === 0 && v.count > before) { mineOk = true; break; }
      if (Date.now() >= nextCheck) {
        const view = await aim();
        if (!view.hit || view.hit.x !== target.x || view.hit.y !== target.y || view.hit.z !== target.z) {
          await lookAt({ x: target.x + 0.5, y: target.y + 0.5, z: target.z + 0.5 });
          reaims++;
        }
        nextCheck = Date.now() + 900;
      }
      await sleep(100);
    }
    await mouse('mouseReleased', 640, 360, 'left', 1);
    await sleep(220);
    const countAfter = await count(inventoryType);
    return {
      target, typeBefore, broken: mineOk, countBefore: before, countAfter,
      elapsed: Date.now() - mineStart, reaims, selected: await evaluate('game.player.getSelectedItem()?.type ?? null'),
    };
  };

  // =========================================================================
  // 1. Fresh empty survival world
  // =========================================================================
  await cdp('Page.navigate', { url: GAME_URL });
  await waitReady();
  await click('left');
  await sleep(400);
  const fresh = await evaluate(`({
    items:game.player.getState().inventory.slots.filter(Boolean).length,
    selected:game.player.getSelectedItem(),
    gamemode:game.player.getState().gamemode,
    loadout:new URLSearchParams(location.search).get('loadout'),
    position:game.player.getState().position,
    time:game.world.getTimeOfDay()
  })`);
  record('fresh-empty-survival', { ...fresh, passed: fresh.items === 0 && fresh.selected === null && fresh.gamemode === 0 && fresh.loadout === null });
  report.screenshots.push(await screenshot('survival-00-empty'));

  // =========================================================================
  // 2. Walk to the nearest reachable tree and punch four logs
  // =========================================================================
  const tree = await evaluate(`(() => {
    const g=game,p=g.player.getState().position,trees=new Map();
    for(let dx=-20;dx<=20;dx++)for(let dz=-20;dz<=20;dz++){
      if(!g.world.getChunkAt(Math.floor(p.x)+dx,Math.floor(p.z)+dz))continue;
      for(let y=Math.max(1,Math.floor(p.y)-12);y<Math.floor(p.y)+18;y++){
        const x=Math.floor(p.x)+dx,z=Math.floor(p.z)+dz;
        if(g.world.getBlock(x,y,z)!==6)continue;
        const key=x+','+z;
        if(!trees.has(key))trees.set(key,{x,z,baseY:y,topY:y,logs:0,logYs:[],distance:Math.hypot(x-p.x,z-p.z)});
        const tree=trees.get(key);tree.logs++;tree.logYs.push(y);tree.baseY=Math.min(tree.baseY,y);tree.topY=Math.max(tree.topY,y);
      }
    }
    const best=[...trees.values()].filter(t=>t.logs>=4).sort((a,b)=>a.distance-b.distance)[0]??null;
    if(best)best.logYs.sort((a,b)=>a-b);
    return best;
  })()`);

  // Coarse approach with jumping, then fine-align beside the trunk.
  const approachLog = [];
  let approachSteps = 0;
  if (tree) {
    for (let i = 0; i < 100; i++) {
      approachSteps = i;
      const p = await position();
      const d = Math.hypot(tree.x + 0.5 - p.x, tree.z + 0.5 - p.z);
      if (d <= 2.35) {
        if (await evaluate('game.player.getState().isGrounded')) break;
        await sleep(140);
        continue;
      }
      await lookAt({ x: tree.x + 0.5, y: p.y + 1.62, z: tree.z + 0.5 });
      const minMove = d > 4 ? 0.25 : 0.1;
      await sendKey('Space', ' ', 32, true);
      await sendKey('KeyW', 'w', 87, true);
      const pulsed = await waitUntil(`(() => {
        const s=game.player.getState(), pos=s.position;
        return {time:game.world.getTimeOfDay(),fps:game.fps,running:game.isRunning,paused:game.isPaused,
          active:document.activeElement?.id||document.activeElement?.tagName,visibility:document.visibilityState,
          input:{forward:game.player.input.forward,jump:game.player.input.jump},grounded:s.isGrounded,
          velocity:{...s.velocity},pos:{...pos}};
      })()`, v => {
        const d2 = Math.hypot(tree.x + 0.5 - v.pos.x, tree.z + 0.5 - v.pos.z);
        return d2 <= 2.35 || Math.hypot(v.pos.x - p.x, v.pos.z - p.z) >= minMove;
      }, 5000, 60);
      await sendKey('KeyW', 'w', 87, false);
      await sendKey('Space', ' ', 32, false);
      const after = await position();
      if (!pulsed.ok || i < 2 || i % 10 === 0) {
        approachLog.push({
          i, minMove, pulsed: pulsed.ok, elapsed: pulsed.elapsed, before: p, after,
          d: Math.hypot(tree.x + 0.5 - after.x, tree.z + 0.5 - after.z),
        });
      }
      if (!pulsed.ok) await sleep(120);
    }
  }
  await waitUntil('game.player.getState().isGrounded', v => v === true, 3000, 100);
  const atTree = await position();
  const treeDistance = tree ? Math.hypot(tree.x + 0.5 - atTree.x, tree.z + 0.5 - atTree.z) : Infinity;
  record('reach-tree', { tree, approachSteps, approachLog, atTree, treeDistance, passed: !!tree && treeDistance <= 2.6 });

  // Gather 4 logs from the tree's ACTUAL log positions: tree generation can
  // leave gaps (baseY..baseY+3 are not guaranteed contiguous), so mining a
  // fixed window once hit air and yielded only 3 logs. Walk the sorted log
  // list instead and stop after 4 broken logs.
  const woodResults = [];
  let brokenLogs = 0;
  for (const y of tree?.logYs ?? []) {
    if (brokenLogs >= 4) break;
    const target = { x: tree.x, y, z: tree.z };
    // Under the software renderer the first few seconds can run well below
    // real-time, so a 2s-hardness log may need a longer real-time hold. Retry
    // the same log once if the first hold times out.
    let result = await mine(target, 6, 30000);
    if (!result.broken) {
      result = { ...(await mine(target, 6, 30000)), retried: true };
    }
    woodResults.push(result);
    if (result.broken) brokenLogs++;
  }
  const logs = await count(6);
  record('gather-four-logs', { logs, results: woodResults, passed: logs >= 4 && brokenLogs >= 4 });
  report.screenshots.push(await screenshot('survival-01-wood'));

  // =========================================================================
  // 3. Craft planks, table, sticks, wooden pickaxe through real inventory UI
  // =========================================================================
  for (let i = 0; i < 4; i++) {
    await craft(`craft-planks-${i + 1}`, [{ type: 6, x: 0, y: 0 }], 5, 4);
  }
  const planksAfterLogs = await count(5);
  record('planks-total', { planks: planksAfterLogs, logsRemaining: await count(6), passed: planksAfterLogs === 16 && (await count(6)) === 0 });

  await craft('craft-table', [
    { type: 5, x: 0, y: 0 }, { type: 5, x: 1, y: 0 },
    { type: 5, x: 0, y: 1 }, { type: 5, x: 1, y: 1 },
  ], 15, 1);
  await craft('craft-sticks', [{ type: 5, x: 0, y: 0 }, { type: 5, x: 0, y: 1 }], 200, 4);
  await craft('craft-wooden-pickaxe', [
    { type: 5, x: 0, y: 0 }, { type: 5, x: 1, y: 0 }, { type: 5, x: 2, y: 0 },
    { type: 200, x: 1, y: 1 }, { type: 200, x: 1, y: 2 },
  ], 100, 1);
  await closeInventory();

  const woodenSelected = await select(100);
  const canvasFocusedAfterInventory = await evaluate('document.activeElement?.id ?? null');
  record('equip-wooden-pickaxe', {
    selected: woodenSelected, selectedItem: await evaluate('game.player.getSelectedItem()'),
    activeElement: canvasFocusedAfterInventory,
    passed: woodenSelected && canvasFocusedAfterInventory === 'game-canvas',
  });

  // =========================================================================
  // 4. Walk to the surface column above the cave, dig down with the wooden pickaxe
  // =========================================================================
  const column = { x: 13, z: 12 };
  const alignment = await walkTo(column.x, column.z, 0.26, 160);
  const beforeDig = await position();
  record('align-dig-site', {
    column, alignment, beforeDig,
    feetBlock: await evaluate(`game.world.getBlock(${column.x},${Math.floor(beforeDig.y)},${column.z})`),
    groundBlock: await evaluate(`game.world.getBlock(${Math.floor(beforeDig.x)},${Math.floor(beforeDig.y)-1},${Math.floor(beforeDig.z)})`),
    passed: alignment.reached && Math.abs(beforeDig.x - (column.x + 0.5)) <= 0.33 && Math.abs(beforeDig.z - (column.z + 0.5)) <= 0.33 && alignment.position.y > 83,
  });

  const dig = await digDown(58);
  const pickedUp = {
    cobble: await count(4), coal: await count(201), dirt: await count(2),
    logs: await count(6), planks: await count(5), sticks: await count(200),
  };
  const feet = await position();
  const visibleAtLanding = await evaluate(`(() => {
    const g=game,p=g.player.getState().position;
    return {
      feet:g.world.getBlock(Math.floor(p.x),Math.floor(p.y),Math.floor(p.z)),
      head:g.world.getBlock(Math.floor(p.x),Math.floor(p.y)+1,Math.floor(p.z)),
      ground:g.world.getBlock(Math.floor(p.x),Math.floor(p.y)-1,Math.floor(p.z)),
      timeOfDay:g.world.getTimeOfDay()
    };
  })()`);
  const visibleIron0 = await findVisible([12], 4.6);
  const visibleStone0 = await findVisible([3], 4.6);
  const visibleCoal0 = await findVisible([11], 4.6);
  record('dig-to-cave', {
    dig, pickedUp, ...visibleAtLanding,
    visibleIron: visibleIron0, visibleStone: visibleStone0, visibleCoal: visibleCoal0,
    passed: dig.released && dig.landed && feet.y <= 54 && feet.y >= 46 && pickedUp.cobble >= 6 && visibleAtLanding.feet === 0 && visibleAtLanding.head === 0,
  });
  report.screenshots.push(await screenshot('survival-02-cave'));

  // =========================================================================
  // 5. Mine the few extra exposed stone blocks needed for pickaxe + furnace
  // =========================================================================
  const extraStone = [];
  let cobble = await count(4);
  const feetY = Math.floor((await position()).y);
  for (let i = 0; i < 10 && cobble < 11; i++) {
    const candidates = await findVisible([3], 4.6);
    // Never mine the block the player is standing on.
    const p = await position();
    const support = { x: Math.floor(p.x), y: Math.floor(p.y) - 1, z: Math.floor(p.z) };
    const safe = candidates.find(b => b.y >= feetY && !(b.x === support.x && b.y === support.y && b.z === support.z));
    if (!safe) break;
    const result = await mine(safe, 4, 10000);
    extraStone.push(result);
    cobble = await count(4);
  }
  record('gather-cobblestone', {
    cobblestone: cobble, extraStone,
    passed: cobble >= 11 && extraStone.every(r => r.broken && r.countAfter > r.countBefore),
  });

  // =========================================================================
  // 6. Craft stone pickaxe + furnace, equip stone pickaxe
  // =========================================================================
  await craft('craft-stone-pickaxe', [
    { type: 4, x: 0, y: 0 }, { type: 4, x: 1, y: 0 }, { type: 4, x: 2, y: 0 },
    { type: 200, x: 1, y: 1 }, { type: 200, x: 1, y: 2 },
  ], 101, 1);
  await craft('craft-furnace', [
    { type: 4, x: 0, y: 0 }, { type: 4, x: 1, y: 0 }, { type: 4, x: 2, y: 0 },
    { type: 4, x: 0, y: 1 }, { type: 4, x: 2, y: 1 },
    { type: 4, x: 0, y: 2 }, { type: 4, x: 1, y: 2 }, { type: 4, x: 2, y: 2 },
  ], 16, 1);
  await closeInventory();

  const stoneSelected = await select(101);
  record('craft-and-equip-stone-tools', {
    stoneSelected, cobblestoneLeft: await count(4), furnaces: await count(16),
    inventory: await inventorySnapshot(),
    passed: stoneSelected && (await count(101)) === 1 && (await count(16)) === 1 && (await count(100)) === 1,
  });

  // =========================================================================
  // 7. Mine three visible iron ore blocks with the stone pickaxe
  // =========================================================================
  // Iron ore (hardness 3) breaks ~2x slower than stone, and the fixed-timestep
  // simulation runs below real time under the software renderer (see digDown's
  // 90s budget). Far vein blocks (3-4.5m) are aim-unstable at range - a single
  // hold often times out - so retry each block up to twice with a generous
  // timeout, prioritising iron retries over exposing stone. The inventory count
  // (below) is the ground truth: a block can break near the hold-timeout with
  // its drop picked up a tick later.
  const ironMined = [];
  const ironExtraStone = [];
  const ironAttempts = new Map();
  let ironOre = await count(12);
  for (let i = 0; i < 22 && ironOre < 3; i++) {
    const visible = await findVisible([12], 4.6);
    let target = visible.find(b => (ironAttempts.get(b.x + ',' + b.y + ',' + b.z) ?? 0) < 2);
    let kind = 'iron';
    if (!target) {
      // The cave landing position can shift slightly while falling. If the
      // remaining iron is behind a corner, mine one blocking stone block to
      // expose the rest of the vein. Never mine the block we stand on.
      const p = await position();
      const support = { x: Math.floor(p.x), y: Math.floor(p.y) - 1, z: Math.floor(p.z) };
      target = (await findVisible([3], 4.6)).find(b =>
        b.y >= Math.floor(p.y) && !(b.x === support.x && b.y === support.y && b.z === support.z));
      kind = 'stone';
    }
    if (!target) break;
    const key = target.x + ',' + target.y + ',' + target.z;
    if (kind === 'iron') ironAttempts.set(key, (ironAttempts.get(key) ?? 0) + 1);
    const result = await mine(target, kind === 'iron' ? 12 : 4, kind === 'iron' ? 55000 : 25000);
    if (kind === 'iron') ironMined.push(result); else ironExtraStone.push(result);
    ironOre = await count(12);
    await sleep(180);
  }
  record('mine-iron-ore', {
    ironOre, ironMined, ironExtraStone, inventory: await inventorySnapshot(),
    // Goal: collect 3 iron ore (proves stone-pickaxe mining works). A far
    // vein block can break near the hold-timeout with its drop picked up a
    // tick later, so counting only cleanly-detected breaks under-reports real
    // progress (observed: 3 iron collected but 2 clean detections). The
    // inventory count is the ground truth.
    passed: ironOre >= 3,
  });

  // =========================================================================
  // 8. Place the furnace in the cave and open its real UI
  // =========================================================================
  const furnaceSelected = await select(16);
  const placeSpot = await evaluate(`(() => {
    const g=game, p=g.player.getState().position;
    const origin={x:g.camera.position.x,y:g.camera.position.y,z:g.camera.position.z};
    const fx=Math.floor(p.x), fy=Math.floor(p.y), fz=Math.floor(p.z);
    const occupied=new Set([fx+','+fy+','+fz, fx+','+(fy+1)+','+fz]);
    const candidates=[];
    for(let dx=-3;dx<=3;dx++)for(let dz=-3;dz<=3;dz++)for(let dy=-1;dy<=1;dy++){
      const x=fx+dx,y=fy+dy,z=fz+dz;
      if(g.world.getBlock(x,y,z)!==0)continue;
      if(occupied.has(x+','+y+','+z))continue;
      if(g.world.getBlock(x,y-1,z)===0)continue;
      const tx=x+0.5, ty=y-0.08, tz=z+0.5;
      const ddx=tx-origin.x, ddy=ty-origin.y, ddz=tz-origin.z;
      const len=Math.hypot(ddx,ddy,ddz);
      if(len>4.5||len<1.2)continue;
      const dir={x:ddx/len,y:ddy/len,z:ddz/len};
      const hit=g.world.raycast(origin,dir,len+0.2);
      if(!hit||hit.x!==x||hit.y!==y-1||hit.z!==z)continue;
      const place=g.world.getPlacePosition(origin,dir,len+0.2);
      if(!place||place.x!==x||place.y!==y||place.z!==z)continue;
      candidates.push({x,y,z,target:{x:tx,y:ty,z:tz},support:{x,y:y-1,z},distance:len});
    }
    candidates.sort((a,b)=>a.distance-b.distance);
    return candidates[0]??null;
  })()`);
  let furnacePos = null;
  let placeView = null;
  if (placeSpot) {
    await lookAt(placeSpot.target);
    await sleep(220);
    placeView = await aim();
    await click('right');
    await sleep(500);
    const placed = await evaluate(`game.world.getBlock(${placeSpot.x},${placeSpot.y},${placeSpot.z})`);
    if (placed === 16) furnacePos = { x: placeSpot.x, y: placeSpot.y, z: placeSpot.z };
  }
  record('place-furnace', {
    furnaceSelected, placeSpot, placeView, furnacePos,
    blockAtCell: placeSpot ? await evaluate(`game.world.getBlock(${placeSpot.x},${placeSpot.y},${placeSpot.z})`) : null,
    passed: furnaceSelected && !!furnacePos,
  });

  let furnaceOpen = false;
  if (furnacePos) {
    await lookAt({ x: furnacePos.x + 0.5, y: furnacePos.y + 0.5, z: furnacePos.z + 0.5 });
    await sleep(220);
    await click('right');
    const opened = await waitUntil('game.blockEntityOpen', v => v === true, 4000, 150);
    furnaceOpen = opened.ok;
  }
  const furnaceStateBefore = furnacePos ? await evaluate(`(() => {
    const be=game.world.getBlockEntity(${furnacePos.x},${furnacePos.y},${furnacePos.z});
    return be?{type:be.type,data:{...be.data,slots:(be.data.inventory||[]).map(s=>s?{type:s.type,count:s.count}:null)}}:null;
  })()`) : null;
  const furnaceIcons = await evaluate(`(() => {
    const icons=[...document.querySelectorAll('.slot-icon')].map(el=>getComputedStyle(el).backgroundImage).filter(img=>img&&img!=='none');
    return {count:icons.length,magenta:icons.filter(img=>/255,\\s*0,\\s*255/.test(img)).length};
  })()`);
  record('open-furnace-ui', {
    furnacePos, furnaceOpen, blockEntity: furnaceStateBefore, icons: furnaceIcons,
    ui: await evaluate('({open:game.blockEntityOpen,hasUI:!!game.blockEntityUI,title:document.body.innerText.includes("Furnace"),slots:document.querySelectorAll(".slot").length})'),
    passed: furnaceOpen && furnaceStateBefore?.type === 16 && furnaceStateBefore?.data?.slots?.length === 3 && furnaceIcons.count > 0 && furnaceIcons.magenta === 0,
  });

  // =========================================================================
  // 9. Load iron ore + fuel with real UI clicks, watch cooking, take ingots
  // =========================================================================
  let loadState = null;
  let smelt = null;
  let takeState = null;
  if (furnaceOpen) {
    const oreSlot = await slot(12);
    await clickElement(`.slot[data-target="player"][data-index="${oreSlot}"]`);
    await clickElement('.slot[data-target="block"][data-index="0"]');
    await sleep(180);

    const fuelType = (await count(201)) > 0 ? 201 : 5;
    const fuelSlot = await slot(fuelType);
    await clickElement(`.slot[data-target="player"][data-index="${fuelSlot}"]`);
    await clickElement('.slot[data-target="block"][data-index="1"]');
    await sleep(180);
    loadState = {
      fuelType,
      residue: await evaluate('game.blockEntityUI?.draggedItem ?? null'),
      blockSlots: await evaluate(`(() => {
        const be=game.world.getBlockEntity(${furnacePos.x},${furnacePos.y},${furnacePos.z});
        return (be.data.inventory||[]).map(s=>s?{type:s.type,count:s.count}:null);
      })()`),
    };

    const smeltStart = Date.now();
    const samples = [];
    let midScreenshot = false;
    while (Date.now() - smeltStart < 240000) {
      const s = await evaluate(`(() => {
        const be=game.world.getBlockEntity(${furnacePos.x},${furnacePos.y},${furnacePos.z});
        const d=be?.data||{};
        return {cookTime:d.cookTime??0,fuelTime:d.fuelTime??0,maxFuelTime:d.maxFuelTime??0,cookMax:d.maxCookTime??0,lit:!!d.lit,
          input:d.inventory?.[0]?.count??0,output:d.inventory?.[2]?.count??0,outType:d.inventory?.[2]?.type??null,
          uiOpen:game.blockEntityOpen};
      })()`);
      samples.push({ t: Date.now() - smeltStart, ...s });
      if (!midScreenshot && s.cookTime > 40 && s.output === 0) {
        midScreenshot = true;
        report.screenshots.push(await screenshot('survival-03-furnace-smelting'));
      }
      if (s.output >= 3 && s.input === 0) break;
      await sleep(250);
    }
    const last = samples[samples.length - 1];
    smelt = {
      elapsed: Date.now() - smeltStart, samples: samples.filter((_, i) => i === 0 || i === samples.length - 1 || i % 16 === 0),
      sampleCount: samples.length, outputType: last?.outType ?? null,
    };

    await clickElement('.slot[data-target="block"][data-index="2"]');
    await sleep(120);
    const emptyPlayerSlot = await evaluate(`game.player.getState().inventory.slots.findIndex(s=>!s)`);
    if (emptyPlayerSlot >= 0) await clickElement(`.slot[data-target="player"][data-index="${emptyPlayerSlot}"]`);
    await sleep(200);
    takeState = {
      ingots: await count(203),
      emptyPlayerSlot,
      blockSlots: await evaluate(`(() => {
        const be=game.world.getBlockEntity(${furnacePos.x},${furnacePos.y},${furnacePos.z});
        return (be.data.inventory||[]).map(s=>s?{type:s.type,count:s.count}:null);
      })()`),
      dragged: await evaluate('game.blockEntityUI?.draggedItem ?? null'),
      outputDomCount: await evaluate('document.querySelector(\'.slot[data-target="block"][data-index="2"] .slot-count\')?.textContent ?? ""'),
    };
    report.screenshots.push(await screenshot('survival-04-furnace-done'));

    // Close the furnace UI with the real E key.
    await tapKey('KeyE', 'e', 69);
    await sleep(350);
  }
  const closedFurnaceFocused = await evaluate('document.activeElement?.id ?? null');
  record('furnace-smelt-iron', {
    loadState, smelt, takeState,
    closed: !(await evaluate('game.blockEntityOpen')),
    activeElement: closedFurnaceFocused,
    passed: !!loadState && loadState.blockSlots?.[0]?.count === 3 && loadState.blockSlots?.[1]?.count >= 1 &&
      smelt?.outputType === 203 && smelt?.samples?.length > 0 && smelt.samples[smelt.samples.length - 1]?.output === 3 &&
      takeState?.ingots === 3 && takeState?.dragged === null && takeState?.blockSlots?.[2] === null &&
      !(await evaluate('game.blockEntityOpen')) && closedFurnaceFocused === 'game-canvas',
  });

  // =========================================================================
  // 10. Craft an iron pickaxe from the smelted ingots and equip it
  // =========================================================================
  await craft('craft-more-sticks', [{ type: 5, x: 0, y: 0 }, { type: 5, x: 0, y: 1 }], 200, 4);
  await craft('craft-iron-pickaxe', [
    { type: 203, x: 0, y: 0 }, { type: 203, x: 1, y: 0 }, { type: 203, x: 2, y: 0 },
    { type: 200, x: 1, y: 1 }, { type: 200, x: 1, y: 2 },
  ], 102, 1);
  await closeInventory();

  const ironSelected = await select(102);
  const ironState = await evaluate(`(() => {
    const item=game.player.getSelectedItem();
    return {selectedItem:item,toolStats:item?game.player.getToolStats(item):null,timeOfDay:game.world.getTimeOfDay(),position:game.player.getState().position};
  })()`);
  const finalInventory = await inventorySnapshot();
  record('craft-and-equip-iron-pickaxe', {
    ironSelected, ...ironState, finalInventory,
    ironIngotsLeft: await count(203),
    stonePickaxe: await count(101), woodenPickaxe: await count(100),
    sticksLeft: await count(200), planksLeft: await count(5),
    passed: ironSelected && ironState.selectedItem?.type === 102 && ironState.toolStats?.type === 'pickaxe' &&
      ironState.toolStats?.level === 3 && (await count(203)) === 0 && (await count(100)) === 1 && (await count(101)) === 1,
  });
  report.screenshots.push(await screenshot('survival-05-iron-pickaxe'));

  // =========================================================================
  // 11. Prove the crafted iron pickaxe works: recover the placed furnace
  // =========================================================================
  if (furnacePos) {
    const furnaceMine = await mine(furnacePos, 16, 12000);
    const furnaceDrops = await count(16);
    record('mine-furnace-with-iron-pickaxe', {
      furnacePos, furnaceMine, furnaceDrops,
      airAfter: await evaluate(`game.world.getBlock(${furnacePos.x},${furnacePos.y},${furnacePos.z})`),
      passed: furnaceMine.broken && furnaceMine.selected === 102 && furnaceDrops >= 1 &&
        (await evaluate(`game.world.getBlock(${furnacePos.x},${furnacePos.y},${furnacePos.z})`)) === 0,
    });
    report.screenshots.push(await screenshot('survival-06-final'));
  } else {
    record('mine-furnace-with-iron-pickaxe', { passed: false, error: 'no furnace position' });
  }

  // ---- final verdict ------------------------------------------------------
  report.failures = required.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && report.errors.length === 0;
}
