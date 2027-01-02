/** Swim & bucket scenario (slice 1.6): a player-centered water pool (placed as
 *  setup) submerges the player so we can verify bucket fill/place with real
 *  clicks, oxygen drain/regen, the HUD bubble row, and swim-up buoyancy.
 *  Swim-up runs last with its own fresh water so the regen cleanup (which
 *  clears the pool) never turns it into a plain jump. */
export async function runSwimScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click, clickElement, mouse, sleep, waitReady, lookAt, GAME_URL }) {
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
  const position = () => evaluate('({...game.player.getState().position})');
  const oxygen = () => evaluate('game.player.getState().oxygen');
  const rightClickAt = async () => {
    await mouse('mousePressed', 640, 360, 'right', 1);
    await sleep(90);
    await mouse('mouseReleased', 640, 360, 'right', 1);
    await sleep(450);
  };

  // =========================================================================
  // 1. Fresh day world with the swim loadout (a bucket)
  // =========================================================================
  await cdp('Page.navigate', { url: GAME_URL });
  await sleep(500);
  await waitReady();
  await click('left');
  await sleep(400);
  const loadout = await evaluate(`(() => {
    const s = game.player.getState().inventory.slots;
    return { bucket: s[0]?.type ?? null, oxygen: game.player.getState().oxygen };
  })()`);
  record('swim-loadout', { ...loadout, passed: loadout.bucket === 506 && loadout.oxygen === 10 });
  report.screenshots.push(await screenshot('swim-00-loadout'));

  // =========================================================================
  // 2. Place a 3x3 water pool centered on the player (setup): three levels
  //    (feet..feet+2) guarantee submersion. Water is static in this replica.
  // =========================================================================
  const p0 = await position();
  const pool = await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const WATER = 9; // BlockType.WATER
    const bx = Math.floor(p.x), bz = Math.floor(p.z), by = Math.floor(p.y);
    let placed = 0;
    for (let x = bx-1; x <= bx+1; x++)
      for (let z = bz-1; z <= bz+1; z++)
        for (let y = by; y <= by+2; y++) { g.world.setBlock(x, y, z, WATER); placed++; }
    return { placed, bx, by, bz };
  })()`);
  const submerged = await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const bx = Math.floor(p.x), bz = Math.floor(p.z);
    return {
      torso: g.world.getBlock(bx, Math.floor(p.y + 1.0), bz),
      head: g.world.getBlock(bx, Math.floor(p.y + 1.62), bz),
    };
  })()`);
  record('place-pool', { pool, submerged, passed: pool.placed === 27 && submerged.torso === 9 && submerged.head === 9 });

  // =========================================================================
  // 3. Bucket fill: select the bucket, aim at a torso-level pool block, scoop.
  //    Diagnostics record the selected item and what the crosshair hits.
  // =========================================================================
  await tapKey('Digit1', '1', 49);
  await sleep(250);
  const fillDiag = await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const sel = g.player.getSelectedItem();
    // Aim reference: the torso-level ring block east of the player.
    const aimBlock = { x: Math.floor(p.x)+1, y: Math.floor(p.y)+1, z: Math.floor(p.z) };
    return { selected: sel ? sel.type : null, aimBlock };
  })()`);
  await lookAt({ x: fillDiag.aimBlock.x + 0.5, y: fillDiag.aimBlock.y + 0.5, z: fillDiag.aimBlock.z + 0.5 });
  await sleep(300);
  const preClickAim = await evaluate(`(() => {
    const g = window.game;
    const origin = g.camera.position.clone();
    const dir = origin.clone();
    g.camera.getWorldDirection(dir);
    const hit = g.world.raycast(origin, dir, 5);
    return { hit, hitType: hit ? g.world.getBlock(hit.x, hit.y, hit.z) : null };
  })()`);
  const bucketBefore = await count(506);
  await rightClickAt();
  const waterBucketAfter = await count(507);
  const bucketAfter = await count(506);
  record('bucket-fill', {
    bucketBefore, waterBucketAfter, bucketAfter, fillDiag, preClickAim,
    passed: bucketBefore === 1 && waterBucketAfter === 1 && bucketAfter === 0,
  });
  report.screenshots.push(await screenshot('swim-01-filled'));

  // =========================================================================
  // 4. Bucket place: with the water bucket, pour onto the ground nearby; the
  //    fluid lands and the bucket empties. Verify a NEW water block appears
  //    away from the pool (the pool itself would otherwise mask a no-op).
  // =========================================================================
  await tapKey('Digit1', '1', 49);
  await sleep(250);
  const pBefore = await position();
  // Find a solid (non-water) block on the dry-ground ring around the 3x3 pool
  // (radius 3-4). Pouring there lands water in open air (the ray meets the
  // ground's top face, so the placement cell is the air above it), and the
  // wide water count below catches it wherever it settles. An arbitrary aim
  // once raycast into a depression and hit nothing.
  const target = await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const bx = Math.floor(p.x), bz = Math.floor(p.z), by = Math.floor(p.y);
    for (let r = 3; r <= 4; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const x = bx + dx, z = bz + dz;
          for (let y = by + 1; y >= by - 2; y--) {
            const b = g.world.getBlock(x, y, z);
            if (b !== 0 && b !== 9) return { x, y, z };
          }
        }
      }
    }
    return null;
  })()`);
  let solidAim = null;
  if (target) {
    for (let i = 0; i < 12 && solidAim === null; i++) {
      await lookAt({ x: target.x + 0.5, y: target.y + 0.5, z: target.z + 0.5 });
      await sleep(180);
      solidAim = await evaluate(`(() => {
        const g = window.game, o = g.camera.position.clone(), d = o.clone();
        g.camera.getWorldDirection(d);
        const h = g.world.raycast(o, d, 5);
        return h ? g.world.getBlock(h.x, h.y, h.z) : null;
      })()`);
    }
  }
  const countWater = () => evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const bx = Math.floor(p.x), bz = Math.floor(p.z), by = Math.floor(p.y);
    let n = 0;
    for (let x = bx-5; x <= bx+5; x++) for (let z = bz-5; z <= bz+5; z++) for (let y = by-2; y <= by+3; y++)
      if (g.world.getBlock(x, y, z) === 9) n++;
    return n;
  })()`);
  const waterBeforePour = await countWater();
  await rightClickAt();
  await sleep(300);
  const waterAfterPour = await countWater();
  const waterBucketLeft = await count(507);
  const bucketLeft = await count(506);
  record('bucket-place', {
    target, solidAim, waterBeforePour, waterAfterPour, waterBucketLeft, bucketLeft,
    passed: !!target && solidAim !== null && waterAfterPour > waterBeforePour && waterBucketLeft === 0 && bucketLeft === 1,
  });
  report.screenshots.push(await screenshot('swim-02-poured'));

  // =========================================================================
  // 5. Oxygen drain: submerged, breath falls; the HUD bubble row appears.
  //    (Oxygen may already be part-drained from the setup steps, so verify the
  //    drain delta and the bubbles rather than a fixed start value.)
  // =========================================================================
  const oxygenStart = await oxygen();
  await sleep(4000);
  const oxygenMid = await oxygen();
  const hud = await evaluate(`(() => {
    const bar = document.querySelector('#oxygen-bar');
    if (!bar) return { exists: false };
    const bubbles = [...bar.querySelectorAll('.bubble')];
    return {
      exists: true,
      visible: bar.style.visibility === 'visible',
      full: bubbles.filter(b => b.dataset.state === 'full').length,
      total: bubbles.length,
    };
  })()`);
  record('oxygen-drain', {
    oxygenStart, oxygenMid, hud,
    passed: oxygenStart <= 10 && oxygenMid < oxygenStart && hud.exists && hud.visible &&
      hud.total === 10 && hud.full > 0 && hud.full < 10,
  });
  report.screenshots.push(await screenshot('swim-03-draining'));

  // =========================================================================
  // 6. Oxygen regen: clear the water at the player's CURRENT head level and
  //    above (the head block is floor(p.y+1.62)); breath refills.
  // =========================================================================
  await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const bx = Math.floor(p.x), bz = Math.floor(p.z), headY = Math.floor(p.y + 1.62);
    for (let x = bx-1; x <= bx+1; x++)
      for (let z = bz-1; z <= bz+1; z++)
        for (let y = headY; y <= headY+3; y++)
          g.world.setBlock(x, y, z, 0);
  })()`);
  await sleep(3000);
  const oxygenAfterRegen = await oxygen();
  record('oxygen-regen', { oxygenMid, oxygenAfterRegen, passed: oxygenAfterRegen > oxygenMid });

  // =========================================================================
  // 7. Swim up: lay fresh water around the player (the regen step cleared the
  //    pool), then hold jump. In water this swims up (not a ground jump).
  // =========================================================================
  await evaluate(`(() => {
    const g = game, p = g.player.getState().position;
    const bx = Math.floor(p.x), bz = Math.floor(p.z), by = Math.floor(p.y);
    for (let x = bx-1; x <= bx+1; x++)
      for (let z = bz-1; z <= bz+1; z++)
        for (let y = by; y <= by+1; y++)
          g.world.setBlock(x, y, z, 9);
  })()`);
  await sleep(300);
  const yBefore = (await position()).y;
  let peakY = yBefore;
  for (let i = 0; i < 8; i++) {
    await holdKey('Space', ' ', 32, 400);
    const q = await position();
    peakY = Math.max(peakY, q.y);
  }
  record('swim-up', { yBefore, peakY, risen: peakY - yBefore, passed: (peakY - yBefore) >= 0.8 });
  report.screenshots.push(await screenshot('swim-04-swam'));

  const required = ['swim-loadout', 'place-pool', 'bucket-fill', 'bucket-place', 'oxygen-drain', 'oxygen-regen', 'swim-up'];
  report.failures = required.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && report.errors.length === 0;
}