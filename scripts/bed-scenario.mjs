/** Bed / sleep / spawn-point scenario (slice 1.4): craft a bed from wool +
 *  planks in the 3x3 inventory grid, place it, sleep at night (spawn point set
 *  + morning skip), get rejected during the day, survive a reload with the bed
 *  spawn persisted, then die and respawn at the bed instead of the world spawn.
 *  Core mechanics use real input; mob cleanup around the sleep step is setup
 *  only (hostile spawns would otherwise legitimately block sleeping). */
export async function runBedScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click, clickElement, mouse, sleep, waitReady, lookAt, GAME_URL }) {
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
  const lastChat = () => evaluate(`(() => { const c = document.querySelectorAll('#chat-container div'); return c.length ? c[c.length-1].textContent : null; })()`);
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

  // =========================================================================
  // 1. Fresh night world with the bed loadout (table, 3 wool, 12 planks)
  // =========================================================================
  await cdp('Page.navigate', { url: GAME_URL });
  await sleep(500);
  await waitReady();
  await click('left');
  await sleep(400);
  const loadout = await evaluate(`(() => {
    const s = game.player.getState().inventory.slots;
    return {
      table: s[0]?.type ?? null, wool: s[1]?.type ?? null, woolCount: s[1]?.count ?? 0,
      planks: s[2]?.type ?? null, planksCount: s[2]?.count ?? 0,
      time: game.world.getTimeOfDay(),
    };
  })()`);
  record('bed-loadout', { ...loadout, passed:
    loadout.table === 15 && loadout.wool === 551 && loadout.woolCount === 3 &&
    loadout.planks === 5 && loadout.planksCount === 12 &&
    loadout.time >= 10000 && loadout.time < 24000 }); // 13000 = night
  report.screenshots.push(await screenshot('bed-00-night'));

  // =========================================================================
  // 2. Walk a few blocks away so the bed spawn is distinguishable from the
  //    world spawn (the respawn check below requires real separation).
  // =========================================================================
  const walkStart = await position();
  const walkTarget = { x: walkStart.x + 5, y: walkStart.y, z: walkStart.z + 3 };
  let walked = { reached: false, steps: 0, position: walkStart };
  for (let i = 0; i < 70; i++) {
    const p = await position();
    const grounded = await evaluate('game.player.getState().isGrounded');
    const d = Math.hypot(walkTarget.x + 0.5 - p.x, walkTarget.z + 0.5 - p.z);
    if (d <= 0.6 && grounded) { walked = { reached: true, steps: i, position: p }; break; }
    await lookAt({ x: walkTarget.x + 0.5, y: p.y + 1.62, z: walkTarget.z + 0.5 });
    const far = d > 1.5;
    if (far || i % 7 === 0) await holdKey('Space', ' ', 32, 60);
    await holdKey('KeyW', 'w', 87, far ? 420 : 260);
    const after = await position();
    const moved = Math.hypot(after.x - p.x, after.z - p.z);
    if (moved < 0.05 && i > 20) break; // genuinely stuck
  }
  const walkEnd = await position();
  const walkDist = Math.hypot(walkEnd.x - walkStart.x, walkEnd.z - walkStart.z);
  record('walk-away', { start: walkStart, end: walkEnd, dist: walkDist, ...walked, passed: walkDist >= 3 });
  report.screenshots.push(await screenshot('bed-01-walked'));

  // =========================================================================
  // 3. Craft the bed in the 3x3 inventory grid: wool across the top row,
  //    planks in the middle row (vanilla arrangement).
  // =========================================================================
  const craftPlacements = [
    { type: 551, x: 0, y: 0 }, { type: 551, x: 1, y: 0 }, { type: 551, x: 2, y: 0 },
    { type: 5, x: 0, y: 1 }, { type: 5, x: 1, y: 1 }, { type: 5, x: 2, y: 1 },
  ];
  const invOpened = await openInventory();
  let craftData = { error: 'inventory did not open' };
  let craftPassed = false;
  if (invOpened) {
    const before = { bed: await count(550), wool: await count(551), planks: await count(5) };
    const trace = [];
    for (const placement of craftPlacements) {
      const index = await slot(placement.type);
      trace.push({ placement, index });
      if (index < 0) break;
      await clickElement(`.inventory-slot[data-index="${index}"]`);
      await clickElement(`.crafting-slot[data-x="${placement.x}"][data-y="${placement.y}"]`, 'right');
      if (await evaluate('!!game.inventoryUI?.draggedItem')) {
        await clickElement(`.inventory-slot[data-index="${index}"]`);
      }
      await sleep(90);
    }
    const preview = await evaluate('game.inventoryUI?.craftingResult ?? null');
    if (preview?.type === 550) await clickElement('#crafting-result');
    await sleep(250);
    const after = { bed: await count(550), wool: await count(551), planks: await count(5) };
    const gridRemaining = await evaluate('game.inventoryUI?.craftingGrid.flat().filter(Boolean).reduce((n,s)=>n+s.count,0) ?? -1');
    craftData = { before, after, preview, gridRemaining, trace };
    craftPassed = preview?.type === 550 && preview?.count === 1 &&
      after.bed === before.bed + 1 && after.wool === before.wool - 3 &&
      after.planks === before.planks - 3 && gridRemaining === 0;
    await closeInventory();
  }
  record('craft-bed', { ...craftData, passed: craftPassed });

  // =========================================================================
  // 4. Place the bed a couple of blocks in front of the player.
  // =========================================================================
  const bedSelected = await select(550);
  const prePlace = await position();
  await lookAt({ x: prePlace.x + 2.2, y: prePlace.y + 0.2, z: prePlace.z + 1.2 });
  await sleep(250);
  await mouse('mousePressed', 640, 360, 'right', 1);
  await sleep(90);
  await mouse('mouseReleased', 640, 360, 'right', 1);
  await sleep(500);
  const bedState = await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    let found = null;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    for (let x = bx-4; x <= bx+4 && !found; x++)
      for (let y = by-3; y <= by+3 && !found; y++)
        for (let z = bz-4; z <= bz+4 && !found; z++)
          if (g.world.getBlock(x,y,z) === 550) found = {x,y,z};
    return { found, bedCount: g.player.getState().inventory.slots.filter(s=>s?.type===550).reduce((n,s)=>n+s.count,0) };
  })()`);
  record('place-bed', { bedSelected, ...bedState, passed: bedSelected && !!bedState.found && bedState.bedCount === 0 });
  report.screenshots.push(await screenshot('bed-02-placed'));

  // =========================================================================
  // 5. Sleep at night: spawn point set to the standing tile + morning skip.
  //    Setup: remove hostiles near the bed (legitimate spawn-blockers), with
  //    retries in case a new mob wanders in during the step.
  // =========================================================================
  const clearHostiles = () => evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const hostiles = [1,2,3,4,5]; // zombie..enderman (overworld night spawns)
    let removed = 0;
    for (const e of g.world.getEntities()) {
      if (hostiles.includes(e.type) && Math.hypot(e.position.x-p.x, e.position.y-p.y, e.position.z-p.z) <= 16) {
        g.world.removeEntity(e.id); removed++;
      }
    }
    return removed;
  })()`);
  const timeBeforeSleep = await evaluate('game.world.getTimeOfDay()');
  const posBeforeSleep = await position();
  let sleepData = { attempts: [] };
  let sleepPassed = false;
  for (let attempt = 0; attempt < 3 && !sleepPassed; attempt++) {
    const removed = await clearHostiles();
    await lookAt({ x: bedState.found.x + 0.5, y: bedState.found.y + 0.5, z: bedState.found.z + 0.5 });
    await sleep(300);
    await mouse('mousePressed', 640, 360, 'right', 1);
    await sleep(90);
    await mouse('mouseReleased', 640, 360, 'right', 1);
    await sleep(700);
    const after = await evaluate(`({
      time: game.world.getTimeOfDay(),
      spawnPoint: game.playerSpawnPoint ? {...game.playerSpawnPoint} : null,
      chat: (() => { const c = document.querySelectorAll('#chat-container div'); return c.length ? c[c.length-1].textContent : null; })(),
    })`);
    const jumpedToMorning = after.time >= 2000 && after.time < 10000 &&
      (after.time - timeBeforeSleep + 24000) % 24000 > 100; // real forward jump
    const spawnOk = !!after.spawnPoint &&
      Math.abs(after.spawnPoint.x - Math.floor(posBeforeSleep.x)) <= 1 &&
      Math.abs(after.spawnPoint.y - Math.floor(posBeforeSleep.y)) <= 1 &&
      Math.abs(after.spawnPoint.z - Math.floor(posBeforeSleep.z)) <= 1;
    sleepData.attempts.push({ attempt, removed, timeBefore: timeBeforeSleep, ...after, jumpedToMorning, spawnOk });
    sleepPassed = jumpedToMorning && spawnOk && /Sleep well/.test(after.chat ?? '');
  }
  record('sleep-night', { ...sleepData, passed: sleepPassed });
  report.screenshots.push(await screenshot('bed-03-slept'));

  // =========================================================================
  // 6. Right-click the bed again during the day: rejected with the vanilla
  //    message and no time change.
  // =========================================================================
  const timeBeforeDayClick = await evaluate('game.world.getTimeOfDay()');
  await lookAt({ x: bedState.found.x + 0.5, y: bedState.found.y + 0.5, z: bedState.found.z + 0.5 });
  await sleep(300);
  await mouse('mousePressed', 640, 360, 'right', 1);
  await sleep(90);
  await mouse('mouseReleased', 640, 360, 'right', 1);
  await sleep(600);
  const dayClick = await evaluate(`({
    time: game.world.getTimeOfDay(),
    chat: (() => { const c = document.querySelectorAll('#chat-container div'); return c.length ? c[c.length-1].textContent : null; })(),
  })`);
  const dayRejected = /only sleep at night/.test(dayClick.chat ?? '') &&
    Math.abs(dayClick.time - timeBeforeDayClick) < 600; // no morning jump
  record('sleep-day-rejected', { timeBefore: timeBeforeDayClick, ...dayClick, passed: dayRejected });

  // =========================================================================
  // 7. Reload without fresh=1: the save (written by the sleep) must restore
  //    the spawn point and the placed bed.
  // =========================================================================
  const savedSpawn = await evaluate('game.playerSpawnPoint ? {...game.playerSpawnPoint} : null');
  const reloadUrl = new URL(GAME_URL);
  reloadUrl.searchParams.delete('fresh');
  reloadUrl.searchParams.delete('loadout');
  reloadUrl.searchParams.delete('time');
  await cdp('Page.navigate', { url: reloadUrl.toString() });
  await sleep(500);
  await waitReady();
  await sleep(800);
  const reloaded = await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    let bed = null;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    for (let x = bx-6; x <= bx+6 && !bed; x++)
      for (let y = by-4; y <= by+4 && !bed; y++)
        for (let z = bz-6; z <= bz+6 && !bed; z++)
          if (g.world.getBlock(x,y,z) === 550) bed = {x,y,z};
    return {
      spawnPoint: g.playerSpawnPoint ? {...g.playerSpawnPoint} : null,
      bed, time: g.world.getTimeOfDay(),
    };
  })()`);
  const spawnRestored = !!reloaded.spawnPoint && !!savedSpawn &&
    Math.abs(reloaded.spawnPoint.x - savedSpawn.x) < 0.01 &&
    Math.abs(reloaded.spawnPoint.y - savedSpawn.y) < 0.01 &&
    Math.abs(reloaded.spawnPoint.z - savedSpawn.z) < 0.01;
  record('persistence-reload', { savedSpawn, ...reloaded, passed: spawnRestored && !!reloaded.bed && reloaded.time < 10000 });
  report.screenshots.push(await screenshot('bed-04-reloaded'));

  // =========================================================================
  // 8. Die and respawn at the bed (not the world spawn).
  // =========================================================================
  await click('left');
  await sleep(300);
  await evaluate('game.player.damage(100)');
  const deathScreen = await waitUntil('!!document.getElementById("death-screen")', v => v === true, 8000, 150);
  // clickElement returns void (it throws when the element is missing), so the
  // click's success is proven by the respawn state below, not by its return.
  let respawnClickError = null;
  if (deathScreen.ok) {
    try { await clickElement('#respawn-btn'); } catch (err) { respawnClickError = String(err); }
  }
  const respawned = await waitUntil(`({
    pos: {...game.player.getState().position},
    health: game.player.getState().health,
    spawnPoint: game.playerSpawnPoint ? {...game.playerSpawnPoint} : null,
    worldSpawn: {...game.spawnPosition},
  })`, v => v.health > 0 && !!v.spawnPoint &&
    Math.hypot(v.pos.x - (v.spawnPoint.x + 0.5), v.pos.z - (v.spawnPoint.z + 0.5)) < 2.0, 12000, 200);
  const atBed = respawned.ok && respawned.value ? respawned.value : null;
  const worldSpawnDist = atBed && atBed.worldSpawn ?
    Math.hypot(atBed.pos.x - atBed.worldSpawn.x, atBed.pos.z - atBed.worldSpawn.z) : 0;
  record('die-respawn-bed', {
    deathScreen: deathScreen.ok, respawnClickError,
    respawned: respawned.ok, state: respawned.value ?? null, worldSpawnDist,
    passed: deathScreen.ok && !respawnClickError && respawned.ok && worldSpawnDist >= 2,
  });
  report.screenshots.push(await screenshot('bed-05-respawned'));

  const required = ['bed-loadout', 'walk-away', 'craft-bed', 'place-bed', 'sleep-night', 'sleep-day-rejected', 'persistence-reload', 'die-respawn-bed'];
  report.failures = required.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && report.errors.length === 0;
}
