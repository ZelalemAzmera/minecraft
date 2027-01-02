/** Real-input End scenario: find the stronghold, light the End portal with an
 *  eye of ender, travel to The End, verify the dragon, and return. */
export async function runEndScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click, clickElement, sleep, waitReady, lookAt, aim, mouse, GAME_URL }) {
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
  const END_PORTAL = 49;
  const FRAME = 48;
  const END_START = 40000;

  const rightClick = async () => {
    await mouse('mousePressed', 640, 360, 'right', 1);
    await sleep(90);
    await mouse('mouseReleased', 640, 360, 'right', 1);
    await sleep(450);
  };
  const holdKey = async (code, key, vk, ms) => {
    await sendKey(code, key, vk, true);
    await sleep(ms);
    await sendKey(code, key, vk, false);
    await sleep(200);
  };
  const jump = async () => {
    await sendKey('Space', ' ', 32, true);
    await sleep(60);
    await sendKey('Space', ' ', 32, false);
  };

  // =========================================================================
  // A. Fresh end loadout; locate the stronghold room and its portal frames.
  // =========================================================================
  await cdp('Page.navigate', { url: GAME_URL });
  await sleep(500);
  await waitReady();
  await click('left');
  await sleep(450);

  const room = await evaluate('game.world.getStrongholdPosition()');
  const startInv = await evaluate('game.player.getState().inventory.slots.map((s,i)=>s?{slot:i,type:s.type,count:s.count}:null).filter(Boolean)');
  const loadoutOk = startInv.some(s => s.slot === 0 && s.type === 219 && s.count === 16);
  record('end-stronghold-found', {
    room, loadoutOk,
    passed: !!room && loadoutOk && Number.isFinite(room.cx) && Number.isFinite(room.cz) && Number.isFinite(room.groundY),
  });
  if (!room) {
    report.failures = ['end-stronghold-found', 'end-walk-to-stronghold', 'end-portal-lit', 'end-travel', 'end-dragon', 'end-return'];
    report.passed = false;
    return;
  }

  // =========================================================================
  // B. Walk to the stronghold (real held W key with steering + retries).
  // =========================================================================
  let walk = { ok: false, distance: null };
  let stalls = 0;
  let lastDist = Infinity;
  // Naive straight-line walking over generated End terrain is timing-sensitive:
  // under load the sim rate drifts and the player can stick on an obstacle a
  // few blocks short. Give it more iterations, and on a stall jump AND strafe
  // sideways (alternating) so it works around steps and walls instead of
  // bouncing straight back into the same one.
  for (let i = 0; i < 150 && !walk.ok; i++) {
    const pos = await evaluate('({ ...game.player.getState().position })');
    const dist = Math.hypot(pos.x - room.cx, pos.z - room.cz);
    walk = { ok: dist < 7, distance: dist, iteration: i };
    if (walk.ok) break;
    if (dist > lastDist - 0.15) stalls++; else stalls = 0;
    lastDist = dist;
    await lookAt({ x: room.cx + 0.5, y: room.groundY + 1.5, z: room.cz + 0.5 });
    await sleep(150);
    if (stalls >= 3) {
      await jump();
      const strafeRight = (i % 6) < 3;
      await holdKey(strafeRight ? 'KeyD' : 'KeyA', strafeRight ? 'd' : 'a', strafeRight ? 68 : 65, 320);
      stalls = 0;
    } else {
      await holdKey('KeyW', 'w', 87, 350);
    }
  }
  record('end-walk-to-stronghold', {
    walk, room,
    passed: walk.ok,
  });

  // =========================================================================
  // C. Verify the frames and light the portal with an eye of ender.
  // =========================================================================
  const frameScan = await evaluate(`(() => {
    const r = ${JSON.stringify(room)};
    const frames = [];
    for (let dz = -3; dz <= 3; dz++) {
      if (game.world.getBlock(r.cx, r.groundY, r.cz + dz) === ${FRAME}) frames.push({ x: r.cx, y: r.groundY, z: r.cz + dz });
    }
    return frames;
  })()`);
  await tapKey('Digit1', '1', 49); // eye of ender
  await sleep(250);
  const selectedEye = await evaluate('game.player.getSelectedItem()?.type ?? null');
  let litPortal = null;
  if (frameScan.length > 0) {
    const frame = frameScan[0];
    // Walk into interaction reach of the frame before using the eye.
    for (let i = 0; i < 10; i++) {
      const pos = await evaluate('({ ...game.player.getState().position })');
      const d = Math.hypot(pos.x - (frame.x + 0.5), pos.z - (frame.z + 0.5));
      if (d < 3.0) break;
      await lookAt({ x: frame.x + 0.5, y: frame.y + 1, z: frame.z + 0.5 });
      await sleep(150);
      await holdKey('KeyW', 'w', 87, 250);
    }
    const readLit = () => evaluate(`(() => {
      const f = ${JSON.stringify(frame)};
      const cells = [];
      for (let h = 0; h < 3; h++) for (let d = 0; d < 2; d++) cells.push(game.world.getBlock(f.x, f.y + 1 + h, f.z + d));
      return cells;
    })()`);
    await lookAt({ x: frame.x + 0.5, y: frame.y + 0.5, z: frame.z + 0.5 });
    await sleep(300);
    await rightClick();
    await sleep(500);
    litPortal = await readLit();
    if (!litPortal.every(t => t === END_PORTAL)) {
      // One retry: close the last gap and click again.
      for (let i = 0; i < 6; i++) {
        const pos = await evaluate('({ ...game.player.getState().position })');
        if (Math.hypot(pos.x - (frame.x + 0.5), pos.z - (frame.z + 0.5)) < 2.5) break;
        await lookAt({ x: frame.x + 0.5, y: frame.y + 1, z: frame.z + 0.5 });
        await sleep(150);
        await holdKey('KeyW', 'w', 87, 200);
      }
      await lookAt({ x: frame.x + 0.5, y: frame.y + 0.5, z: frame.z + 0.5 });
      await sleep(250);
      await rightClick();
      await sleep(500);
      litPortal = await readLit();
    }
  }
  const portalLit = !!litPortal && litPortal.length === 6 && litPortal.every(t => t === END_PORTAL);
  record('end-portal-lit', {
    frameScan, selectedEye, litPortal,
    passed: frameScan.length === 4 && selectedEye === 219 && portalLit,
  });
  report.screenshots.push(await screenshot('end-01-portal'));

  // =========================================================================
  // D. Walk into the End portal and verify arrival + the dragon.
  // =========================================================================
  const interiorCenter = frameScan.length > 0
    ? { x: frameScan[0].x + 0.5, y: frameScan[0].y + 2, z: frameScan[0].z + 1.0 }
    : null;
  let travel = { ok: false };
  let arrived = null;
  const travelTrace = [];
  for (let attempt = 0; attempt < 2 && !travel.ok; attempt++) {
    if (interiorCenter) {
      // Stand on the open (+x) side of the portal so the frame sides never
      // block the walk-in, then push into the interior repeatedly: under the
      // software renderer a single held key may cover too little distance.
      await lookAt({ x: interiorCenter.x + 4, y: interiorCenter.y, z: interiorCenter.z });
      await sleep(200);
      await holdKey('KeyW', 'w', 87, 350);
      for (let push = 0; push < 6 && !travel.ok; push++) {
        await lookAt(interiorCenter);
        await sleep(150);
        travelTrace.push(await evaluate(`(() => {
          const p = game.player.getState();
          const fx = Math.floor(p.position.x), fy = Math.floor(p.position.y), fz = Math.floor(p.position.z);
          return {
            x: +p.position.x.toFixed(2), y: +p.position.y.toFixed(2), z: +p.position.z.toFixed(2),
            grounded: p.isGrounded, hp: p.health,
            feet: game.world.getBlock(fx, fy, fz), below: game.world.getBlock(fx, fy - 1, fz),
          };
        })()`));
        await holdKey('KeyW', 'w', 87, 700);
        travel = await waitUntil('({ x: game.player.getState().position.x })', v => v && v.x >= END_START, 2500, 400);
      }
    }
  }
  // Diagnostic step: kept out of `required`, but report an honest criterion
  // (the walk-in crossed the portal threshold) instead of a permanent false.
  record('end-travel-trace', { travelTrace, interiorCenter, frameScan, passed: travel.ok });
  if (travel.ok) {
    arrived = await evaluate(`(() => {
      const p = game.player.getState().position;
      return {
        x: p.x, y: p.y, z: p.z,
        inEnd: game.world.isEndArea(p.x),
        below: game.world.getBlock(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)),
        dragon: game.world.getEntities().filter(e => e.type === 33).length,
        models: game.mobRenderer.models.size,
      };
    })()`);
  }
  // Standing inside the portal the block below is the frame row; on the island
  // rim it is end stone.
  record('end-travel', {
    travel, arrived,
    passed: travel.ok && !!arrived && arrived.inEnd === true &&
      (arrived.below === 48 || arrived.below === 50 || arrived.below === 95),
  });
  report.screenshots.push(await screenshot('end-02-arrived'));

  const dragon = await waitUntil(`(() => {
    const g = game;
    const dragons = g.world.getEntities().filter(e => e.type === 33);
    return { count: dragons.length, models: g.mobRenderer.models.size, health: dragons[0]?.health ?? 0 };
  })()`, v => v && v.count > 0 && v.models > 0, 30000, 700);
  record('end-dragon', {
    dragon: dragon.value, elapsed: dragon.elapsed,
    passed: dragon.ok && dragon.value.count >= 1 && dragon.value.models >= 1 && dragon.value.health === 200,
  });

  // =========================================================================
  // E. Step out, walk back in, return to the Overworld.
  // =========================================================================
  const arrivalPortal = await evaluate(`(() => {
    const p = game.player.getState().position;
    const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
    for (let dx = -10; dx <= 10; dx++) for (let dz = -10; dz <= 10; dz++) for (let y = by - 4; y <= by + 8; y++)
      if (game.world.getBlock(bx + dx, y, bz + dz) === ${END_PORTAL}) return { x: bx + dx + 0.5, y, z: bz + dz + 0.5 };
    return null;
  })()`);
  let returned = { ok: false };
  let backState = null;
  if (arrivalPortal) {
    await lookAt({ x: arrivalPortal.x + 5, y: arrivalPortal.y, z: arrivalPortal.z });
    await sleep(250);
    await holdKey('KeyW', 'w', 87, 400);
    await sleep(300);
    for (let attempt = 0; attempt < 2 && !returned.ok; attempt++) {
      for (let push = 0; push < 6 && !returned.ok; push++) {
        await lookAt({ x: arrivalPortal.x, y: arrivalPortal.y + 1, z: arrivalPortal.z });
        await sleep(150);
        await holdKey('KeyW', 'w', 87, 700);
        returned = await waitUntil('({ x: game.player.getState().position.x })', v => v && v.x < END_START, 2500, 400);
      }
    }
    if (returned.ok) {
      backState = await evaluate(`(() => {
        const p = game.player.getState().position;
        return { x: p.x, y: p.y, z: p.z, health: game.player.getState().health };
      })()`);
    }
  }
  const returnPortal = backState ? await evaluate(`(() => {
    const b = ${JSON.stringify(backState)};
    const bx = Math.floor(b.x), by = Math.floor(b.y), bz = Math.floor(b.z);
    for (let dx = -10; dx <= 10; dx++) for (let dz = -10; dz <= 10; dz++) for (let y = by - 4; y <= by + 8; y++)
      if (game.world.getBlock(bx + dx, y, bz + dz) === ${END_PORTAL}) return { x: bx + dx + 0.5, y, z: bz + dz + 0.5 };
    return null;
  })()`) : null;
  record('end-return', {
    returned, backState, arrivalPortal, returnPortal,
    passed: returned.ok && !!backState && backState.x < END_START && !!returnPortal,
  });
  report.screenshots.push(await screenshot('end-03-returned'));

  const required = ['end-stronghold-found', 'end-walk-to-stronghold', 'end-portal-lit', 'end-travel', 'end-dragon', 'end-return'];
  report.failures = required.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && report.errors.length === 0;
}
