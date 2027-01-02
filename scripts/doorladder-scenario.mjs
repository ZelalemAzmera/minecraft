/** Door & ladder scenario (slice 1.5): craft doors/ladders with vanilla
 *  recipes, build a prediction-guided dirt wall at the (flat) spawn, hang
 *  ladders on it and climb up/down with real key input, then run the door
 *  chain (place, closed-blocks walk, toggle, walk-through, persistence
 *  reload last). Terrain here is sloped, so every placement is driven by
 *  the game's own placement prediction rather than raw aim geometry. */
export async function runDoorLadderScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click, clickElement, mouse, sleep, waitReady, lookAt, GAME_URL }) {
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
  const record = (name, data) => {
    report.steps.push({ name, data: { ...data, passed: data.passed === true } });
    return data.passed === true;
  };
  const holdKey = async (code, key, vk, ms) => {
    await sendKey(code, key, vk, true);
    await sleep(ms);
    await sendKey(code, key, vk, false);
    await sleep(150);
  };
  const count = type => evaluate(`game.player.getState().inventory.slots.filter(s => s?.type === ${type}).reduce((n,s) => n+s.count,0)`);
  const slot = type => evaluate(`game.player.getState().inventory.slots.findIndex(s => s?.type === ${type})`);
  const position = () => evaluate('({...game.player.getState().position})');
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
  const closeInventory = async () => {
    if (await evaluate('game.inventoryOpen')) {
      await tapKey('KeyE', 'e', 69);
      await sleep(350);
    }
  };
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
  /** Place one ingredient into a crafting grid cell (real UI clicks). */
  const placeIngredient = async (type, x, y) => {
    const index = await slot(type);
    if (index < 0) return false;
    await clickElement(`.inventory-slot[data-index="${index}"]`);
    await clickElement(`.crafting-slot[data-x="${x}"][data-y="${y}"]`, 'right');
    if (await evaluate('!!game.inventoryUI?.draggedItem')) {
      await clickElement(`.inventory-slot[data-index="${index}"]`);
    }
    await sleep(90);
    return true;
  };
  const rightClickAt = async () => {
    await mouse('mousePressed', 640, 360, 'right', 1);
    await sleep(90);
    await mouse('mouseReleased', 640, 360, 'right', 1);
    await sleep(450);
  };
  /** Scan for blocks of a type near the player. */
  const findNear = (type, range = 5) => evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    const found = [];
    for (let x = bx-${range}; x <= bx+${range} && found.length < 8; x++)
      for (let y = by-3; y <= by+6 && found.length < 8; y++)
        for (let z = bz-${range}; z <= bz+${range} && found.length < 8; z++)
          if (g.world.getBlock(x,y,z) === ${type}) found.push({x,y,z});
    return found;
  })()`);
  // Poll the game's own placement prediction until it stabilises (the camera
  // interpolates toward the aim, so a single read can be stale).
  const stablePrediction = async () => {
    let pred = null;
    let prevKey = '';
    for (let settle = 0; settle < 8; settle++) {
      pred = await evaluate('game.player.getPlacementPrediction()');
      const key = pred ? pred.x + ',' + pred.y + ',' + pred.z : 'null';
      if (key === prevKey) break;
      prevKey = key;
      await sleep(160);
    }
    return pred;
  };

  // =========================================================================
  // 1. Fresh day world with the door/ladder kit
  // =========================================================================
  await cdp('Page.navigate', { url: GAME_URL });
  await sleep(500);
  await waitReady();
  await click('left');
  await sleep(400);
  const loadout = await evaluate(`(() => {
    const s = game.player.getState().inventory.slots;
    return {
      table: s[0]?.type ?? null, planks: s[1]?.type ?? null, planksCount: s[1]?.count ?? 0,
      sticks: s[2]?.type ?? null, sticksCount: s[2]?.count ?? 0,
      dirt: s[3]?.type ?? null, dirtCount: s[3]?.count ?? 0,
    };
  })()`);
  record('doorladder-loadout', { ...loadout, passed:
    loadout.table === 15 && loadout.planks === 5 && loadout.planksCount === 12 &&
    loadout.sticks === 200 && loadout.sticksCount === 8 &&
    loadout.dirt === 2 && loadout.dirtCount === 8 });
  report.screenshots.push(await screenshot('dl-00-loadout'));

  // =========================================================================
  // 2. Craft 3 doors (6 planks, two columns) and 3 ladders (7 sticks bracket)
  // =========================================================================
  const invOpened = await openInventory();
  let craftData = { error: 'inventory did not open' };
  let craftPassed = false;
  if (invOpened) {
    const doorPlacements = [[0,0],[1,0],[0,1],[1,1],[0,2],[1,2]];
    const beforeDoors = await count(59), beforePlanks = await count(5);
    for (const [x, y] of doorPlacements) await placeIngredient(5, x, y);
    const doorPreview = await evaluate('game.inventoryUI?.craftingResult ?? null');
    if (doorPreview?.type === 59) await clickElement('#crafting-result');
    await sleep(250);
    const afterDoors = await count(59), afterPlanks = await count(5);
    const ladderPlacements = [[0,0],[2,0],[0,1],[1,1],[2,1],[0,2],[2,2]];
    const beforeLadders = await count(56), beforeSticks = await count(200);
    for (const [x, y] of ladderPlacements) await placeIngredient(200, x, y);
    const ladderPreview = await evaluate('game.inventoryUI?.craftingResult ?? null');
    if (ladderPreview?.type === 56) await clickElement('#crafting-result');
    await sleep(250);
    const afterLadders = await count(56), afterSticks = await count(200);
    const gridRemaining = await evaluate('game.inventoryUI?.craftingGrid.flat().filter(Boolean).reduce((n,s)=>n+s.count,0) ?? -1');
    craftData = {
      doorPreview, afterDoors, afterPlanks, ladderPreview, afterLadders, afterSticks, gridRemaining,
      beforeDoors, beforePlanks, beforeLadders, beforeSticks,
    };
    craftPassed = doorPreview?.type === 59 && doorPreview?.count === 3 &&
      afterDoors === beforeDoors + 3 && afterPlanks === beforePlanks - 6 &&
      ladderPreview?.type === 56 && ladderPreview?.count === 3 &&
      afterLadders === beforeLadders + 3 && afterSticks === beforeSticks - 7 &&
      gridRemaining === 0;
    await closeInventory();
  }
  record('craft-door-and-ladder', { ...craftData, passed: craftPassed });

  // =========================================================================
  // 3. Build a 3-tall dirt wall near the spawn with PREDICTION-GUIDED
  //    placement. Directions avoid the +X/+Z quadrant so the wall never
  //    blocks the door placement later. The base cell must sit at or below
  //    the player's feet: its top face has to be below the eye for the
  //    stacking aims below to descend onto it.
  // =========================================================================
  const dirtSelected = await select(2);
  let pillarOk = false;
  let wall = null; // { cells: [D1, D2, D3], toward: {x, z} }
  {
    const diags = [];
    const p = await position();
    const dirs = [[-2, 1], [-1, -2], [-2, -2], [2, -1]];
    let D1 = null;
    for (let attempt = 0; attempt < 8 && !D1; attempt++) {
      const [ox, oz] = dirs[attempt % 4];
      await lookAt({ x: p.x + ox, y: p.y + 0.1 - (attempt % 4) * 0.3, z: p.z + oz });
      const pred = await stablePrediction();
      diags.push({ step: 'D1', attempt, pred });
      if (pred && pred.y <= Math.floor(p.y) &&
          Math.hypot(pred.x + 0.5 - p.x, pred.z + 0.5 - p.z) <= 4.5) {
        await rightClickAt();
        const got = await evaluate(`game.world.getBlock(${pred.x}, ${pred.y}, ${pred.z})`);
        if (got === 2) D1 = pred;
      }
      await sleep(150);
    }
    // Stack on top, steering the aim until the prediction names the cell
    // directly above the current top.
    let top = D1;
    for (let level = 0; level < 2 && top; level++) {
      const target = { x: top.x, y: top.y + 1, z: top.z };
      // A top face is only visible from above: if the eye sits at or below
      // the face being aimed at (the current top's top), a side face would
      // absorb every ray - skip this stack.
      const eyeY = (await position()).y + 1.62;
      const aimFaceY = top.y + 1.0;
      if (eyeY <= aimFaceY) {
        diags.push({ step: 'stack' + level, skipped: 'eye below aim face', eyeY, aimFaceY });
        break;
      }
      let placedTop = null;
      for (let attempt = 0; attempt < 8 && !placedTop; attempt++) {
        const nudgeY = [1.0, 0.85, 1.15, 0.7][attempt % 4];
        await lookAt({ x: top.x + 0.5, y: top.y + nudgeY, z: top.z + 0.5 });
        const pred = await stablePrediction();
        diags.push({ step: 'stack' + level, attempt, pred, target });
        if (pred && pred.x === target.x && pred.y === target.y && pred.z === target.z) {
          await rightClickAt();
          const got = await evaluate(`game.world.getBlock(${target.x}, ${target.y}, ${target.z})`);
          if (got === 2) placedTop = target;
        }
        await sleep(150);
      }
      // Keep the previous top when this stack attempt failed (a 2-block wall
      // still supports the adjacent-pair climb).
      if (placedTop) top = placedTop;
    }
    // A 2-block wall is enough: the climb only needs two adjacent ladder
    // levels, and a third block's top face sits above the player's eye (a
    // top face above eye level is invisible from below, so the stack ray
    // hits a side face instead). Attempt the third, but accept either.
    if (D1 && top && top.y >= D1.y + 1) {
      // The wall faces the side the player built from: toward = back at them.
      const p2 = await position();
      const dx = p2.x - (D1.x + 0.5);
      const dz = p2.z - (D1.z + 0.5);
      const toward = Math.abs(dx) >= Math.abs(dz)
        ? { x: Math.sign(dx), z: 0 }
        : { x: 0, z: Math.sign(dz) };
      const cells = [];
      for (let y = D1.y; y <= top.y; y++) cells.push({ x: D1.x, y, z: D1.z });
      wall = { cells, toward };
      pillarOk = true;
    }
    record('dirt-pillar', { dirtSelected, wall, diags, pillarOk, passed: dirtSelected && pillarOk });
  }

  // =========================================================================
  // 4. Hang ladders on the wall face toward the player (prediction guided,
  //    same technique as the wall build).
  // =========================================================================
  const ladderSelected = await select(56);
  const ladderPlaced = [];
  let ladderDiags = null;
  {
    if (wall) {
      const { cells, toward } = wall;
      const levelDiagnostics = [];
      for (let level = 0; level < cells.length; level++) {
        const wallCell = cells[level];
        const target = { x: wallCell.x + toward.x, y: wallCell.y, z: wallCell.z + toward.z };
        let placed = null;
        let lastPred = null;
        let lastState = null;
        for (let attempt = 0; attempt < 10 && !placed; attempt++) {
          // Aim at the wall face toward the player (centre, then varying
          // height); the prediction must name the ladder cell in front.
          const nudgeY = [0.5, 0.35, 0.65, 0.2, 0.8][attempt % 5];
          await lookAt({
            x: wallCell.x + 0.5 + toward.x * 0.5,
            y: wallCell.y + nudgeY,
            z: wallCell.z + 0.5 + toward.z * 0.5,
          });
          const pred = await stablePrediction();
          lastPred = pred;
          if (pred && pred.x === target.x && pred.y === target.y && pred.z === target.z) {
            await rightClickAt();
            const got = await evaluate(`game.world.getBlock(${target.x}, ${target.y}, ${target.z})`);
            if (got === 56) {
              placed = target;
              lastState = await evaluate(`(() => { const s = game.world.getBlockState(${target.x}, ${target.y}, ${target.z}); return s ? {...s} : null; })()`);
            }
          }
          await sleep(150);
        }
        levelDiagnostics.push({ level, target, placed, state: lastState, lastPred });
        ladderPlaced.push({ level, targetY: target.y, placed });
      }
      ladderDiags = { wall, levelDiagnostics };
    }
    const ladders = await findNear(56, 6);
    // On sloped terrain the lowest wall level can sit inside the hillside
    // (its ladder cell is solid ground), so require two ADJACENT placed
    // ladders instead of all three - that is all the climb needs.
    const placedLevels = ladderPlaced.filter(l => !!l.placed).map(l => l.level);
    const hasAdjacentPair = placedLevels.some(l => placedLevels.includes(l + 1));
    record('place-ladders', {
      ladderSelected, ladderDiags, ladderPlaced, ladders, placedLevels, hasAdjacentPair,
      passed: ladderSelected && hasAdjacentPair && ladders.length >= 2,
    });
    report.screenshots.push(await screenshot('dl-03-ladders'));

    // =======================================================================
    // 5. Climb: stand at the ladder base, hold W to rise, S to descend.
    // =======================================================================
    // Climb from the lowest placed ladder that has an adjacent partner.
    const placedByLevel = new Map();
    for (const l of ladderPlaced) if (l.placed) placedByLevel.set(l.level, l.placed);
    let base = null;
    for (const lvl of [...placedByLevel.keys()].sort((a, b) => a - b)) {
      if (placedByLevel.has(lvl + 1)) { base = placedByLevel.get(lvl); break; }
    }
    if (base) {
      // Phase 1: walk into the ladder column until contact (the climb branch
      // takes over on contact and may rise on its own - phase 2 resets to the
      // bottom before measuring).
      for (let i = 0; i < 12; i++) {
        const p = await position();
        if (Math.hypot(base.x + 0.5 - p.x, base.z + 0.5 - p.z) <= 0.7) break;
        await lookAt({ x: base.x + 0.5, y: p.y + 1.4, z: base.z + 0.5 });
        await holdKey('KeyW', 'w', 87, 400);
      }
      // Phase 2a: guarantee a bottom start (the approach can climb partway).
      for (let i = 0; i < 10; i++) {
        const p = await position();
        if (p.y <= base.y + 0.35) break;
        await lookAt({ x: base.x + 0.5, y: p.y + 1.0, z: base.z + 0.5 });
        await holdKey('KeyS', 's', 83, 400);
      }
      // Phase 2b: hold W to rise. Stall detection only ends the climb after
      // the player has risen at least once (approach pulses add no rise).
      const beforeClimb = await position();
      let prevY = beforeClimb.y;
      let stalled = 0;
      let everRose = false;
      for (let i = 0; i < 24 && !(everRose && stalled >= 3); i++) {
        await lookAt({ x: base.x + 0.5, y: beforeClimb.y + 1.0, z: base.z + 0.5 });
        await holdKey('KeyW', 'w', 87, 450);
        const q = await position();
        if (q.y - prevY >= 0.05) { everRose = true; stalled = 0; } else stalled++;
        prevY = q.y;
      }
      const afterClimb = await position();
      prevY = afterClimb.y;
      stalled = 0;
      for (let i = 0; i < 20 && stalled < 2; i++) {
        await lookAt({ x: base.x + 0.5, y: base.y + 1.0, z: base.z + 0.5 });
        await holdKey('KeyS', 's', 83, 450);
        const q = await position();
        if (prevY - q.y < 0.05) stalled++; else stalled = 0;
        prevY = q.y;
        if (q.y <= base.y + 0.4) break;
      }
      const afterDescend = await position();
      record('climb-ladder', {
        base, beforeClimb, afterClimb, afterDescend,
        climbed: afterClimb.y - beforeClimb.y,
        descended: beforeClimb.y - afterDescend.y,
        passed: (afterClimb.y - beforeClimb.y) >= 1.5 && (afterDescend.y - beforeClimb.y) <= 0.6,
      });
      report.screenshots.push(await screenshot('dl-04-climbed'));
    } else {
      record('climb-ladder', { skipped: true, passed: false });
    }
  }

  // =========================================================================
  // 6. Place the door a few blocks ahead and run the door chain. Runs last
  //    so the wall/ladder/climb sections keep the reliable flat spawn area.
  // =========================================================================
  const doorSelected = await select(59);
  const preDoor = await position();
  await lookAt({ x: preDoor.x + 2.6, y: preDoor.y + 0.3, z: preDoor.z + 1.4 });
  await sleep(300);
  await rightClickAt();
  const doorScan = await findNear(59, 5);
  const doorCount = await count(59);
  const doorPos = doorScan[0] ?? null;
  record('place-door', { doorSelected, doorPos, doorCount, scan: doorScan, passed: doorSelected && !!doorPos && doorCount === 2 });
  report.screenshots.push(await screenshot('dl-01-door'));

  if (doorPos) {
    // ---------------------------------------------------------------------
    // 6a. Closed door blocks: walk into it until contact and verify we stop
    //     short (a closed door keeps the centre >= ~0.7 from the cell centre).
    // ---------------------------------------------------------------------
    const solidClosed = await evaluate(`game.world.isSolidAt(${doorPos.x}, ${doorPos.y}, ${doorPos.z})`);
    const startWalk = await position();
    const distStart = Math.hypot(doorPos.x + 0.5 - startWalk.x, doorPos.z + 0.5 - startWalk.z);
    for (let i = 0; i < 14; i++) {
      const p = await position();
      if (Math.hypot(doorPos.x + 0.5 - p.x, doorPos.z + 0.5 - p.z) < 1.1) break;
      await lookAt({ x: doorPos.x + 0.5, y: p.y + 1.2, z: doorPos.z + 0.5 });
      await holdKey('KeyW', 'w', 87, 380);
    }
    const afterBlocked = await position();
    const distBlocked = Math.hypot(doorPos.x + 0.5 - afterBlocked.x, doorPos.z + 0.5 - afterBlocked.z);
    record('door-closed-blocks', {
      solidClosed, distStart, distBlocked, afterBlocked,
      passed: solidClosed === true && distStart > 1.5 && distBlocked >= 0.7,
    });

    // ---------------------------------------------------------------------
    // 6b. Toggle open with a real right-click; state + solidity flip.
    // ---------------------------------------------------------------------
    await lookAt({ x: doorPos.x + 0.5, y: doorPos.y + 0.5, z: doorPos.z + 0.5 });
    await sleep(300);
    await rightClickAt();
    const openState = await evaluate(`(() => {
      const s = game.world.getBlockState(${doorPos.x}, ${doorPos.y}, ${doorPos.z});
      return { state: s ? {...s} : null, solid: game.world.isSolidAt(${doorPos.x}, ${doorPos.y}, ${doorPos.z}) };
    })()`);
    record('door-toggle-open', { ...openState, passed: openState.state?.open === true && openState.solid === false });

    // ---------------------------------------------------------------------
    // 6c. Walk through the open doorway. The approach axis comes from the
    //     closed-blocks end position; "through" means the player's projection
    //     onto that axis goes past the door centre (or they end up inside the
    //     cell). Re-aim every pulse: the camera interpolates, and a stale
    //     rotation once walked the player away from an open door.
    // ---------------------------------------------------------------------
    const endBlocked = await position();
    const ax = doorPos.x + 0.5 - endBlocked.x;
    const az = doorPos.z + 0.5 - endBlocked.z;
    const alen = Math.hypot(ax, az) || 1;
    const ux = ax / alen, uz = az / alen;
    let walkedThrough = { ok: false, minDist: Infinity, crossed: false, attempts: [] };
    for (let attempt = 0; attempt < 3 && !walkedThrough.ok; attempt++) {
      let minDist = Infinity;
      let crossed = false;
      for (let i = 0; i < 8; i++) {
        const q0 = await position();
        await lookAt({ x: doorPos.x + 0.5, y: q0.y + 1.2, z: doorPos.z + 0.5 });
        await sleep(120);
        await holdKey('KeyW', 'w', 87, 380);
        const q = await position();
        minDist = Math.min(minDist, Math.hypot(doorPos.x + 0.5 - q.x, doorPos.z + 0.5 - q.z));
        const proj = (doorPos.x + 0.5 - q.x) * ux + (doorPos.z + 0.5 - q.z) * uz;
        if (proj < -0.15) crossed = true; // past the door centre along the approach axis
      }
      walkedThrough.attempts.push({ attempt, minDist, crossed });
      if (minDist <= 0.55 || crossed) { walkedThrough.ok = true; walkedThrough.minDist = minDist; walkedThrough.crossed = crossed; }
    }
    record('door-walk-through', { ...walkedThrough, passed: walkedThrough.ok });
    report.screenshots.push(await screenshot('dl-02-through-door'));

    // ---------------------------------------------------------------------
    // 6d. Persist (explicit save) + reload: door and its open state survive.
    // ---------------------------------------------------------------------
    const savedState = await evaluate(`(() => {
      const ok = game.saveGame();
      const s = game.world.getBlockState(${doorPos.x}, ${doorPos.y}, ${doorPos.z});
      return { ok, state: s ? {...s} : null };
    })()`);
    const reloadUrl = new URL(GAME_URL);
    reloadUrl.searchParams.delete('fresh');
    await cdp('Page.navigate', { url: reloadUrl.toString() });
    await sleep(500);
    await waitReady();
    await sleep(800);
    const reloaded = await evaluate(`(() => {
      const g = game, p = g.player.getState().position;
      let door = null;
      const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
      for (let x = bx-8; x <= bx+8 && !door; x++)
        for (let y = by-4; y <= by+6 && !door; y++)
          for (let z = bz-8; z <= bz+8 && !door; z++)
            if (g.world.getBlock(x,y,z) === 59) door = {x,y,z};
      const s = door ? g.world.getBlockState(door.x, door.y, door.z) : null;
      return {
        spawnPoint: g.playerSpawnPoint ? {...g.playerSpawnPoint} : null,
        door, state: s ? {...s} : null, solid: door ? g.world.isSolidAt(door.x, door.y, door.z) : null,
        time: g.world.getTimeOfDay(),
      };
    })()`);
    record('door-state-persistence', {
      saved: savedState, reloaded,
      passed: savedState.ok === true && !!reloaded.door &&
        reloaded.state?.open === true && reloaded.solid === false &&
        reloaded.door.x === doorPos.x && reloaded.door.y === doorPos.y && reloaded.door.z === doorPos.z,
    });
    await click('left');
    await sleep(300);
  }

  const required = ['doorladder-loadout', 'craft-door-and-ladder', 'dirt-pillar', 'place-ladders',
    'climb-ladder', 'place-door', 'door-closed-blocks', 'door-toggle-open', 'door-walk-through', 'door-state-persistence'];
  report.failures = required.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && report.errors.length === 0;
}