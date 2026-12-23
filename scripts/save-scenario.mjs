/** Real-input save/load scenario: edit the world, eat, walk, Save and Quit to
 *  Title, verify restoration after reload, verify autosave, then verify that a
 *  `fresh=1` URL starts a clean world instead of loading the save. */
export async function runSaveScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click, clickElement, sleep, waitReady, lookAt, aim, mouse, GAME_URL }) {
  const waitUntil = async (expression, predicate, timeout = 10000, interval = 150) => {
    const start = Date.now();
    let value;
    while (Date.now() - start < timeout) {
      try { value = await evaluate(expression); } catch { value = undefined; }
      if (predicate(value)) return { ok: true, value, elapsed: Date.now() - start };
      await sleep(interval);
    }
    return { ok: false, value, elapsed: Date.now() - start };
  };
  const record = (name, data) => {
    report.steps.push({ name, data: { ...data, passed: data.passed === true } });
    return data.passed === true;
  };
  const SAVE_KEY = 'minecraft-replica-world-v1';
  const SNAPSHOT_EXPR = `(() => {
    const p = game.player.getState();
    return {
      position: { x: p.position.x, y: p.position.y, z: p.position.z },
      rotation: { x: p.rotation.x, y: p.rotation.y, z: p.rotation.z },
      health: p.health, hunger: p.hunger, saturation: p.saturation,
      experience: p.experience, selectedSlot: p.selectedSlot,
      inventory: p.inventory.slots.map((s, i) => s ? { slot: i, type: s.type, count: s.count } : null).filter(Boolean),
      time: game.world.getTimeOfDay(), dayTime: game.world.getDayTime(),
      edits: game.world.getBlockEditsCount(), blockEntities: game.world.getBlockEntityCount(),
      seed: game.world.getSeed(),
    };
  })()`;

  const itemCell = (player, target) => {
    const feet = { x: Math.floor(player.x), y: Math.floor(player.y), z: Math.floor(player.z) };
    const head = { x: Math.floor(player.x), y: Math.floor(player.y + 1.62), z: Math.floor(player.z) };
    return (target.x === feet.x && target.y === feet.y && target.z === feet.z) ||
      (target.x === head.x && target.y === head.y && target.z === head.z);
  };
  // Aim at open ground near the player, avoiding block entities (right click
  // would open their UI instead of placing) and the player's own cells.
  const aimGround = async () => {
    const base = await evaluate(`(() => { const p = game.player.getState(); return { x: p.position.x, y: p.position.y, z: p.position.z, yaw: p.rotation.y }; })()`);
    const check = async () => {
      const current = await aim();
      if (!current.hit || !current.place) return { current, ok: false };
      const info = await evaluate(`(() => {
        const p = game.player.getState().position;
        const t = ${JSON.stringify(current.place)};
        const h = ${JSON.stringify(current.hit)};
        const feet = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
        const head = { x: Math.floor(p.x), y: Math.floor(p.y + 1.62), z: Math.floor(p.z) };
        const inside = (t.x === feet.x && t.y === feet.y && t.z === feet.z) || (t.x === head.x && t.y === head.y && t.z === head.z);
        return { block: game.world.getBlock(t.x, t.y, t.z), hitEntity: !!game.world.getBlockEntity(h.x, h.y, h.z), inside };
      })()`);
      return { current, ok: info.block === 0 && !info.hitEntity && !info.inside && current.place.y < 250, info };
    };
    let result = await check();
    for (let i = 0; i < 8 && !result.ok; i++) {
      const yaw = base.yaw + (i + 1) * 0.8;
      await lookAt({ x: base.x - Math.sin(yaw) * 3.5, y: base.y - 0.6, z: base.z - Math.cos(yaw) * 3.5 });
      await sleep(220);
      result = await check();
    }
    return result.current;
  };
  const rightClick = async () => {
    await mouse('mousePressed', 640, 360, 'right', 1);
    await sleep(90);
    await mouse('mouseReleased', 640, 360, 'right', 1);
    await sleep(450);
  };
  const placeBlock = async (slotDigit, expectedType) => {
    await tapKey(slotDigit, slotDigit.replace('Digit', ''), 48 + Number(slotDigit.replace('Digit', '')));
    await sleep(250);
    const before = await evaluate('game.player.getSelectedItem()');
    const aimed = await aimGround();
    const target = aimed.place;
    if (!target) return { ok: false, reason: 'no place target', aimed };
    await rightClick();
    const after = await evaluate(`({ type: game.world.getBlock(${target.x},${target.y},${target.z}), item: game.player.getSelectedItem() })`);
    const consumed = !!before && (before.count === 1 ? after.item === null : !!after.item && after.item.count === before.count - 1);
    return { ok: after.type === expectedType && consumed, target, before, consumed, after, aimed: { hit: aimed.hit, place: aimed.place } };
  };

  // =========================================================================
  // A. Fresh world (ignores any older save), make real changes, then use the
  //    pause menu's "Save and Quit to Title" button.
  // =========================================================================
  await cdp('Page.navigate', { url: GAME_URL });
  await sleep(500);
  await waitReady();
  await click('left');
  await sleep(450);

  const startSnapshot = await evaluate(SNAPSHOT_EXPR);
  const freshStart = await evaluate(`({ hasSave: !!localStorage.getItem(${JSON.stringify(SAVE_KEY)}), url: location.search })`);
  record('save-fresh-start', {
    ...freshStart, position: startSnapshot.position, edits: startSnapshot.edits, time: startSnapshot.time,
    passed: freshStart.url.includes('fresh=1') && startSnapshot.edits === 0 && startSnapshot.blockEntities === 0,
  });

  // Walk forward with a real held key first, so placed blocks stay within reach.
  const playerPos = await evaluate('game.player.getState().position');
  await lookAt({ x: playerPos.x, y: playerPos.y + 1.6, z: playerPos.z + 8 });
  await sleep(200);
  const walkBefore = await evaluate('({ ...game.player.getState().position })');
  await sendKey('KeyW', 'w', 87, true);
  await sleep(800);
  await sendKey('KeyW', 'w', 87, false);
  await sleep(500);
  const walkAfter = await evaluate('({ ...game.player.getState().position })');

  // Eat cooked beef while looking at the sky (no block in reach).
  await tapKey('Digit8', '8', 56);
  await sleep(250);
  await lookAt({ x: walkAfter.x + 5, y: walkAfter.y + 40, z: walkAfter.z - 5 });
  await sleep(250);
  const foodBefore = await evaluate('({ hunger: game.player.getState().hunger, saturation: game.player.getState().saturation, count: game.player.getState().inventory.slots.filter(s => s?.type === 304).reduce((n, s) => n + s.count, 0) })');
  await rightClick();
  const foodAfter = await evaluate('({ hunger: game.player.getState().hunger, saturation: game.player.getState().saturation, count: game.player.getState().inventory.slots.filter(s => s?.type === 304).reduce((n, s) => n + s.count, 0) })');

  // Look slightly down ahead so placement targets the ground, then place a
  // stone block and a crafting table with real right clicks.
  const groundAhead = await evaluate(`(() => { const p = game.player.getState().position; const yaw = game.player.getState().rotation.y; return { x: p.x - Math.sin(yaw) * 3.5, y: p.y - 0.6, z: p.z - Math.cos(yaw) * 3.5 }; })()`);
  await lookAt(groundAhead);
  await sleep(250);
  const stonePlace = await placeBlock('Digit2', 3);
  const tablePlace = await placeBlock('Digit4', 15);
  report.screenshots.push(await screenshot('save-01-placed'));

  // Select hotbar slot 5 (torches) and look at a fixed heading.
  await tapKey('Digit5', '5', 53);
  await sleep(200);
  const finalPos = await evaluate('game.player.getState().position');
  await lookAt({ x: finalPos.x + 6, y: finalPos.y + 1.0, z: finalPos.z + 2 });
  await sleep(350);

  const beforeSave = await evaluate(SNAPSHOT_EXPR);
  const worldChecksBefore = await evaluate(`({
    stone: ${stonePlace.target ? `game.world.getBlock(${stonePlace.target.x},${stonePlace.target.y},${stonePlace.target.z})` : -1},
    table: ${tablePlace.target ? `game.world.getBlock(${tablePlace.target.x},${tablePlace.target.y},${tablePlace.target.z})` : -1},
    tableEntity: ${tablePlace.target ? `!!game.world.getBlockEntity(${tablePlace.target.x},${tablePlace.target.y},${tablePlace.target.z})` : false},
  })`);

  await tapKey('Escape', 'Escape', 27);
  await sleep(500);
  const pauseState = await evaluate('({ paused: game.isPaused, menu: !!document.getElementById("pause-menu") })');
  await clickElement('#pause-menu #quit-btn');
  // The page navigates away; wait for the new instance to finish loading.
  await sleep(1500);
  await waitReady();
  await click('left');
  await sleep(500);

  const afterReload = await evaluate(SNAPSHOT_EXPR);
  const reloadInfo = await evaluate(`({ url: location.search, hasSave: !!localStorage.getItem(${JSON.stringify(SAVE_KEY)}) })`);
  const worldChecksAfter = await evaluate(`({
    stone: ${stonePlace.target ? `game.world.getBlock(${stonePlace.target.x},${stonePlace.target.y},${stonePlace.target.z})` : -1},
    table: ${tablePlace.target ? `game.world.getBlock(${tablePlace.target.x},${tablePlace.target.y},${tablePlace.target.z})` : -1},
    tableEntity: ${tablePlace.target ? `!!game.world.getBlockEntity(${tablePlace.target.x},${tablePlace.target.y},${tablePlace.target.z})` : false},
  })`);

  const posClose = Math.hypot(afterReload.position.x - beforeSave.position.x, afterReload.position.z - beforeSave.position.z) < 0.25 &&
    Math.abs(afterReload.position.y - beforeSave.position.y) < 1.0;
  const rotClose = Math.abs(afterReload.rotation.y - beforeSave.rotation.y) < 0.03 && Math.abs(afterReload.rotation.x - beforeSave.rotation.x) < 0.03;
  const invEqual = JSON.stringify(afterReload.inventory) === JSON.stringify(beforeSave.inventory);
  const statsEqual = afterReload.health === beforeSave.health && afterReload.hunger === beforeSave.hunger &&
    Math.abs(afterReload.saturation - beforeSave.saturation) < 0.01 && afterReload.experience === beforeSave.experience &&
    afterReload.selectedSlot === beforeSave.selectedSlot;
  const blocksRestored = worldChecksAfter.stone === 3 && worldChecksAfter.table === 15 && worldChecksAfter.tableEntity === true;
  const timeRestored = afterReload.seed === beforeSave.seed && afterReload.seed === 4459656 && afterReload.dayTime >= beforeSave.dayTime;

  // Open the restored crafting table with a real right click.
  let tableOpen = { open: false, slots: 0 };
  if (tablePlace.target) {
    await lookAt({ x: tablePlace.target.x + 0.5, y: tablePlace.target.y + 0.5, z: tablePlace.target.z + 0.5 });
    await sleep(300);
    await rightClick();
    tableOpen = await evaluate('({ open: game.blockEntityOpen, slots: document.querySelectorAll(".slot").length, uiEntity: !!game.blockEntityUI })');
    if (tableOpen.open) {
      await tapKey('KeyE', 'e', 69);
      await sleep(350);
    }
  }
  const tableClosed = await evaluate('!game.blockEntityOpen');
  record('save-restore-after-quit', {
    startSnapshot, stonePlace, tablePlace, foodBefore, foodAfter,
    walk: { before: walkBefore, after: walkAfter, moved: Math.hypot(walkAfter.x - walkBefore.x, walkAfter.z - walkBefore.z) },
    pauseState, reloadInfo, beforeSave, afterReload, worldChecksBefore, worldChecksAfter, tableOpen, tableClosed,
    checks: { posClose, rotClose, invEqual, statsEqual, blocksRestored, timeRestored },
    passed: pauseState.paused && pauseState.menu && !reloadInfo.url.includes('fresh=') &&
      stonePlace.ok && tablePlace.ok && foodBefore.hunger === 10 && foodAfter.hunger === 18 && foodAfter.count === foodBefore.count - 1 &&
      Math.hypot(walkAfter.x - walkBefore.x, walkAfter.z - walkBefore.z) > 0.5 &&
      beforeSave.selectedSlot === 4 && invEqual && statsEqual && posClose && rotClose && blocksRestored && timeRestored &&
      tableOpen.open && tableOpen.slots === 45 && tableClosed,
  });
  report.screenshots.push(await screenshot('save-02-restored'));

  // =========================================================================
  // B. Autosave: place dirt with real input, wait for the 15 s autosave tick,
  //    inspect the stored snapshot (read-only) and reload via the browser.
  // =========================================================================
  const DIRT = 2; // BlockType.DIRT
  const dirtPlace = await placeBlock('Digit1', DIRT);
  const autosave = await waitUntil(`(() => { try { const raw = localStorage.getItem(${JSON.stringify(SAVE_KEY)}); if (!raw) return null; const s = JSON.parse(raw); const flat = Object.values(s.edits || {}).flat(); return { savedAt: s.savedAt, hasDirt: flat.includes(${DIRT}), beef: (s.player?.inventory || []).filter(i => i && i.type === 304).reduce((n, i) => n + i.count, 0), hunger: s.player?.hunger ?? null }; } catch { return null; } })()`,
    v => !!v && v.hasDirt === true && v.beef === 15 && v.hunger === 18, 25000, 500);
  await cdp('Page.reload');
  await sleep(1500);
  await waitReady();
  await click('left');
  await sleep(500);
  const afterAutosaveReload = await evaluate(SNAPSHOT_EXPR);
  const dirtBlock = dirtPlace.target ? await evaluate(`game.world.getBlock(${dirtPlace.target.x},${dirtPlace.target.y},${dirtPlace.target.z})`) : -1;
  record('save-autosave-reload', {
    dirtPlace, autosave, afterAutosaveReload, dirtBlock,
    passed: dirtPlace.ok && autosave.ok && dirtBlock === DIRT && afterAutosaveReload.edits >= 3,
  });

  // =========================================================================
  // C. A URL with fresh=1 ignores the existing save and starts clean.
  // =========================================================================
  await cdp('Page.navigate', { url: GAME_URL });
  await sleep(500);
  await waitReady();
  await click('left');
  await sleep(400);
  const freshAgain = await evaluate(SNAPSHOT_EXPR);
  const freshBlock = dirtPlace.target ? await evaluate(`game.world.getBlock(${dirtPlace.target.x},${dirtPlace.target.y},${dirtPlace.target.z})`) : null;
  record('save-fresh-ignores-save', {
    freshAgain, freshBlock,
    passed: freshAgain.edits === 0 && freshAgain.blockEntities === 0 && freshAgain.hunger === 10 &&
      freshAgain.inventory.filter(s => s.type === 304).reduce((n, s) => n + s.count, 0) === 16 &&
      Math.abs(freshAgain.position.x - 9.5) < 0.01 && Math.abs(freshAgain.position.z - 9.5) < 0.01 && freshBlock !== DIRT,
  });

  const required = ['save-fresh-start', 'save-restore-after-quit', 'save-autosave-reload', 'save-fresh-ignores-save'];
  report.failures = required.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && report.errors.length === 0;
}
