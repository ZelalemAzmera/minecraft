/** Real-input Nether scenario: craft flint and steel, light a portal, travel
 *  to the Nether, verify the environment and a blaze spawn, then return. */
export async function runNetherScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click, clickElement, sleep, waitReady, lookAt, aim, mouse, GAME_URL }) {
  const waitUntil = async (expression, predicate, timeout = 10000, interval = 200) => {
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
  const PORTAL = 98;
  const NETHER_START = 10000;

  const rightClick = async () => {
    await mouse('mousePressed', 640, 360, 'right', 1);
    await sleep(90);
    await mouse('mouseReleased', 640, 360, 'right', 1);
    await sleep(450);
  };
  const itemCell = (player, target) => {
    const feet = { x: Math.floor(player.x), y: Math.floor(player.y), z: Math.floor(player.z) };
    const head = { x: Math.floor(player.x), y: Math.floor(player.y + 1.62), z: Math.floor(player.z) };
    return (target.x === feet.x && target.y === feet.y && target.z === feet.z) ||
      (target.x === head.x && target.y === head.y && target.z === head.z);
  };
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
  const placeSelected = async (expectedType) => {
    const before = await evaluate('game.player.getSelectedItem()');
    const aimed = await aimGround();
    const target = aimed.place;
    if (!target) return { ok: false, reason: 'no place target' };
    await rightClick();
    const after = await evaluate(`({ type: game.world.getBlock(${target.x},${target.y},${target.z}), item: game.player.getSelectedItem() })`);
    const consumed = !!before && (before.count === 1 ? after.item === null : !!after.item && after.item.count === before.count - 1);
    return { ok: after.type === expectedType && consumed, target, before, after };
  };
  const holdKey = async (code, key, vk, ms) => {
    await sendKey(code, key, vk, true);
    await sleep(ms);
    await sendKey(code, key, vk, false);
    await sleep(250);
  };
  const findPortalNear = (radius = 10) => evaluate(`(() => {
    const p = game.player.getState().position;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    for (let dx = -${radius}; dx <= ${radius}; dx++)
      for (let dz = -${radius}; dz <= ${radius}; dz++)
        for (let y = by - 4; y <= by + 8; y++)
          if (game.world.getBlock(bx + dx, y, bz + dz) === ${PORTAL}) return { x: bx + dx + 0.5, y, z: bz + dz + 0.5 };
    return null;
  })()`);

  // =========================================================================
  // A. Fresh nether loadout; craft flint and steel with real UI clicks.
  // =========================================================================
  await cdp('Page.navigate', { url: GAME_URL });
  await sleep(500);
  await waitReady();
  await click('left');
  await sleep(450);

  const startInv = await evaluate('game.player.getState().inventory.slots.map((s,i)=>s?{slot:i,type:s.type,count:s.count}:null).filter(Boolean)');
  const loadoutOk = startInv.some(s => s.slot === 0 && s.type === 55 && s.count === 12) &&
    startInv.some(s => s.slot === 1 && s.type === 547 && s.count === 2) &&
    startInv.some(s => s.slot === 2 && s.type === 203 && s.count === 2);

  await tapKey('Digit4', '4', 52); // crafting table
  await sleep(250);
  const tablePlace = await placeSelected(15);
  await sleep(200);
  // Open the crafting table.
  if (tablePlace.target) {
    await lookAt({ x: tablePlace.target.x + 0.5, y: tablePlace.target.y + 0.5, z: tablePlace.target.z + 0.5 });
    await sleep(300);
    await rightClick();
    await sleep(400);
  }
  const uiOpen = await evaluate('({ open: game.blockEntityOpen, slots: document.querySelectorAll(".slot").length })');
  let crafted = { ok: false };
  if (uiOpen.open) {
    await clickElement('.slot[data-target="player"][data-index="2"]'); // iron ingot
    await sleep(150);
    await clickElement('.slot[data-target="block"][data-index="0"]');
    await sleep(150);
    await clickElement('.slot[data-target="player"][data-index="1"]'); // flint
    await sleep(150);
    await clickElement('.slot[data-target="block"][data-index="3"]');
    await sleep(250);
    const resultPreview = await evaluate('game.blockEntityUI?.craftingResult ?? null');
    await clickElement('#crafting-result');
    await sleep(350);
    // Close first: the unused half-stacks sit in the crafting grid until the
    // UI returns them to the inventory on close.
    await tapKey('KeyE', 'e', 69);
    await sleep(350);
    const afterCraft = await evaluate(`(() => {
      const inv = game.player.getState().inventory.slots;
      return {
        flintAndSteel: inv.filter(s => s?.type === 127).reduce((n, s) => n + s.count, 0),
        iron: inv.filter(s => s?.type === 203).reduce((n, s) => n + s.count, 0),
        flint: inv.filter(s => s?.type === 547).reduce((n, s) => n + s.count, 0),
      };
    })()`);
    crafted = { ok: resultPreview?.type === 127 && afterCraft.flintAndSteel === 1 && afterCraft.iron === 1 && afterCraft.flint === 1, resultPreview, afterCraft };
  }
  record('nether-craft-flint-and-steel', {
    loadoutOk, tablePlace, uiOpen, crafted,
    passed: loadoutOk && tablePlace.ok && uiOpen.open && uiOpen.slots === 45 && crafted.ok,
  });
  report.screenshots.push(await screenshot('nether-01-crafted'));

  // =========================================================================
  // B. Place obsidian, light it with flint and steel, verify the portal.
  // =========================================================================
  await tapKey('Digit1', '1', 49); // obsidian
  await sleep(250);
  const playerBeforePlace = await evaluate('({ ...game.player.getState().position })');
  const obsidianPlace = await placeSelected(55);
  const obsidian = obsidianPlace.target;
  // The portal interior axis matches the approach direction so the frame's
  // open side faces the player.
  const approachDx = obsidian ? obsidian.x + 0.5 - playerBeforePlace.x : 0;
  const approachDz = obsidian ? obsidian.z + 0.5 - playerBeforePlace.z : 1;
  const portalAxis = Math.abs(approachDz) > Math.abs(approachDx) ? 'x' : 'z';
  let portalAxisFinal = null;
  let interiorCenter = obsidian
    ? (portalAxis === 'z'
      ? { x: obsidian.x + 0.5, y: obsidian.y + 1, z: obsidian.z + 1.0 }
      : { x: obsidian.x + 1.0, y: obsidian.y + 1, z: obsidian.z + 0.5 })
    : null;
  // Flint and steel landed in the first free hotbar slot (the emptied table slot).
  const steelSlot = await evaluate('game.player.getState().inventory.slots.findIndex(s => s?.type === 127)');
  await tapKey(`Digit${steelSlot + 1}`, String(steelSlot + 1), 48 + steelSlot + 1);
  await sleep(250);
  const steelSelected = await evaluate('game.player.getSelectedItem()?.type ?? null');
  if (obsidian) {
    await lookAt({ x: obsidian.x + 0.5, y: obsidian.y + 0.5, z: obsidian.z + 0.5 });
    await sleep(300);
    await rightClick();
    await sleep(500);
  }
  // Detect the portal's actual interior axis from the world instead of
  // guessing it, then verify all six interior cells are lit.
  const portalProbe = obsidian ? await evaluate(`(() => {
    const o = ${JSON.stringify(obsidian)};
    const zCells = [];
    const xCells = [];
    for (let dy = 0; dy <= 2; dy++) {
      for (let d = 0; d <= 1; d++) {
        zCells.push(game.world.getBlock(o.x, o.y + dy, o.z + d));
        xCells.push(game.world.getBlock(o.x + d, o.y + dy, o.z));
      }
    }
    const zLit = zCells.every(t => t === ${PORTAL});
    const xLit = xCells.every(t => t === ${PORTAL});
    return { zCells, xCells, zLit, xLit };
  })()`) : null;
  const portalLit = !!portalProbe && (portalProbe.zLit || portalProbe.xLit);
  if (portalProbe?.zLit) portalAxisFinal = 'z';
  else if (portalProbe?.xLit) portalAxisFinal = 'x';
  if (obsidian && portalAxisFinal) {
    interiorCenter = portalAxisFinal === 'z'
      ? { x: obsidian.x + 0.5, y: obsidian.y + 1, z: obsidian.z + 1.0 }
      : { x: obsidian.x + 1.0, y: obsidian.y + 1, z: obsidian.z + 0.5 };
  }
  record('nether-portal-lit', {
    obsidianPlace, steelSlot, steelSelected, obsidian, portalAxis, portalProbe,
    passed: obsidianPlace.ok && steelSelected === 127 && portalLit,
  });
  report.screenshots.push(await screenshot('nether-02-portal'));

  // =========================================================================
  // C. Walk into the portal and verify arrival in the Nether.
  // =========================================================================
  let travel = { ok: false };
  let arrived = null;
  for (let attempt = 0; attempt < 3 && !travel.ok; attempt++) {
    if (interiorCenter) {
      await lookAt(interiorCenter);
      await sleep(250);
    }
    await sendKey('Space', ' ', 32, true);
    await sleep(60);
    await sendKey('Space', ' ', 32, false);
    await holdKey('KeyW', 'w', 87, 900);
    travel = await waitUntil('({ x: game.player.getState().position.x })', v => v && v.x >= NETHER_START, 12000, 400);
  }
  if (travel.ok) {
    arrived = await evaluate(`(() => {
      const p = game.player.getState().position;
      return {
        x: p.x, y: p.y, z: p.z,
        inNether: game.world.isNetherArea(p.x),
        below: game.world.getBlock(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)),
        portal: (() => {
          const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
          for (let dx = -10; dx <= 10; dx++) for (let dz = -10; dz <= 10; dz++) for (let y = by - 4; y <= by + 8; y++)
            if (game.world.getBlock(bx + dx, y, bz + dz) === ${PORTAL}) return { x: bx + dx + 0.5, y, z: bz + dz + 0.5 };
          return null;
        })(),
      };
    })()`);
  }
  record('nether-travel', {
    travel, arrived,
    passed: travel.ok && !!arrived && arrived.inNether === true && !!arrived.portal,
  });
  report.screenshots.push(await screenshot('nether-03-arrived'));

  // =========================================================================
  // D. Nether environment: blaze/magma cube spawns and is rendered.
  // =========================================================================
  const blaze = await waitUntil(`(() => {
    const g = game;
    const mobs = g.world.getEntities().filter(e => e.type === 29 || e.type === 30);
    return { count: mobs.length, models: g.mobRenderer.models.size, entities: g.world.getEntities().length, health: g.player.getState().health };
  })()`, v => v && v.count > 0, 90000, 700);
  record('nether-blaze-spawned', {
    blaze: blaze.value, elapsed: blaze.elapsed,
    passed: blaze.ok && blaze.value.models >= blaze.value.entities,
  });

  // =========================================================================
  // E. Step out of the arrival portal, walk back in, return to the Overworld.
  // =========================================================================
  const arrivalPortal = arrived?.portal ?? null;
  let returned = { ok: false };
  let backState = null;
  if (arrivalPortal) {
    // Step off the portal platform first so the portal re-arms.
    await lookAt({ x: arrivalPortal.x + 5, y: arrivalPortal.y, z: arrivalPortal.z });
    await sleep(250);
    await holdKey('KeyW', 'w', 87, 400);
    await sleep(300);
    for (let attempt = 0; attempt < 3 && !returned.ok; attempt++) {
      await lookAt({ x: arrivalPortal.x, y: arrivalPortal.y + 1, z: arrivalPortal.z });
      await sleep(250);
      await sendKey('Space', ' ', 32, true);
      await sleep(60);
      await sendKey('Space', ' ', 32, false);
      await holdKey('KeyW', 'w', 87, 900);
      returned = await waitUntil('({ x: game.player.getState().position.x })', v => v && v.x < NETHER_START, 12000, 400);
    }
    if (returned.ok) {
      backState = await evaluate(`(() => {
        const p = game.player.getState().position;
        return { x: p.x, y: p.y, z: p.z, health: game.player.getState().health };
      })()`);
    }
  }
  const originalPortal = obsidian ? await findPortalNear(8) : null;
  const nearOriginal = obsidian && backState
    ? Math.hypot(backState.x - (obsidian.x + 0.5), backState.z - (obsidian.z + 0.5)) < 14
    : false;
  record('nether-return', {
    returned, backState, originalPortal, nearOriginal,
    passed: returned.ok && !!backState && backState.x < NETHER_START && !!originalPortal && nearOriginal,
  });
  report.screenshots.push(await screenshot('nether-04-returned'));

  const required = ['nether-craft-flint-and-steel', 'nether-portal-lit', 'nether-travel', 'nether-blaze-spawned', 'nether-return'];
  report.failures = required.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && report.errors.length === 0;
}
