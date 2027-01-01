/** Real-input combat + food scenario: kill a night mob with left clicks and eat cooked beef. */
export async function runCombatScenario({ report, cdp, evaluate, screenshot, sendKey, tapKey, click, mouse, sleep, waitReady, lookAt, GAME_URL }) {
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
    await sleep(200);
  };

  // =========================================================================
  // A. Night combat: wait for a hostile mob to approach, attack it with real
  //    mouse clicks, verify it dies and its drop lands in the inventory.
  // =========================================================================
  await cdp('Page.navigate', { url: GAME_URL });
  await sleep(500);
  await waitReady();
  await click('left');
  await sleep(400);
  await tapKey('Digit7', '7', 55); // iron pickaxe in the test loadout
  await sleep(200);
  const selectedWeapon = await evaluate('game.player.getSelectedItem()?.type ?? null');

  const nearestExpr = `(() => {
    const g = game, p = g.player.getState().position;
    const hosts = g.world.getEntities().filter(e => [1,2,3,4,5].includes(e.type));
    const list = hosts.map(e => ({ id:e.id, type:e.type, health:e.health, maxHealth:e.maxHealth,
      position:{x:e.position.x,y:e.position.y,z:e.position.z},
      distance:Math.hypot(e.position.x-p.x, e.position.y-p.y, e.position.z-p.z) }));
    list.sort((a,b) => a.distance - b.distance);
    return { count:list.length, nearest:list[0] ?? null, models:g.mobRenderer.models.size, health:g.player.getState().health,
      hunger:g.player.getState().hunger, playerPos:{x:p.x,y:p.y,z:p.z} };
  })()`;
  const spawned = await waitUntil(nearestExpr, v => v.nearest !== null, 90000, 500);
  record('combat-mob-spawned', { spawned: spawned.value, elapsed: spawned.elapsed, passed: spawned.ok && spawned.value.models >= 1 });

  const beforeInv = await evaluate(`game.player.getState().inventory.slots.map((s,i)=>s?{slot:i,type:s.type,count:s.count}:null).filter(Boolean)`);
  const beforeXp = await evaluate('game.player.getState().experience');
  const approach = await waitUntil(nearestExpr, v => !!v.nearest && v.nearest.distance <= 4.0, 90000, 250);

  const readMob = (id) => evaluate(`(() => { const g=game,e=g.world.getEntity(${id}); if(!e) return null; return {id:e.id,type:e.type,health:e.health,position:{x:e.position.x,y:e.position.y,z:e.position.z},playerHealth:g.player.getState().health}; })()`);
  const attackLog = [];
  let killed = null;
  let died = false;
  let attempts = 0;
  for (let guard = 0; guard < 120 && !killed && !died; guard++) {
    const state = await evaluate(nearestExpr);
    if (state.health <= 0) { died = true; break; }
    const mob = state.nearest;
    if (!mob) break;
    if (mob.distance > 4.0) { await sleep(250); continue; }
    // Wait for the melee cooldown (simulation time runs slower than wall time here).
    const ready = await waitUntil('({ cooldown: game.player.attackCooldown, health: game.player.getState().health })',
      v => v.cooldown <= 0.02 || v.health <= 0, 4000, 80);
    if (ready.value?.health <= 0 || ready.value?.cooldown > 0.02) { died = ready.value?.health <= 0; if (!died) continue; break; }
    const live = await readMob(mob.id);
    if (!live) continue;
    await lookAt({ x: live.position.x, y: live.position.y + 0.9, z: live.position.z });
    await sleep(80);
    const aimed = await readMob(mob.id);
    if (!aimed) continue;
    await lookAt({ x: aimed.position.x, y: aimed.position.y + 0.9, z: aimed.position.z });
    await mouse('mousePressed', 640, 360, 'left', 1);
    await sleep(420);
    await mouse('mouseReleased', 640, 360, 'left', 1);
    await sleep(180);
    attempts++;
    const after = await readMob(mob.id);
    attackLog.push({ attempt: attempts, targetId: mob.id, type: mob.type, distanceAtAim: mob.distance,
      before: { health: aimed.health, playerHealth: live.playerHealth }, after });
    if (!after) killed = { id: mob.id, type: mob.type, lastHealth: aimed.health };
  }
  const dropTypesFor = { 1: [329], 2: [335], 3: [215], 4: [213], 5: [218] };
  const expectedDrops = killed ? (dropTypesFor[killed.type] ?? []) : [];
  // Mob drops spawn as world item entities at the death position and the pickup
  // radius is only 1.65m, so a mob killed at melee range can leave its drop just
  // out of reach. Walk to the drop and wait for the pickup; the fixed-timestep
  // sim runs slower than wall time under the software renderer, so budget generously.
  if (killed && expectedDrops.length > 0) {
    const wanted = JSON.stringify(expectedDrops);
    const pickupDeadline = Date.now() + 45000;
    while (Date.now() < pickupDeadline) {
      const pickup = await evaluate(`(() => {
        const g = game, p = g.player.getState().position;
        const got = g.player.getState().inventory.slots.some(s => s && (${wanted}).includes(s.type));
        const drops = g.world.getEntities().filter(e => e.type === 100)
          .map(e => ({ x: e.position.x, y: e.position.y, z: e.position.z, itemType: Number(e.data.itemType ?? -1) }));
        const target = drops.find(d => (${wanted}).includes(d.itemType)) ?? drops[0] ?? null;
        const dist = target ? Math.hypot(target.x - p.x, target.y - (p.y + 0.6), target.z - p.z) : Infinity;
        return { got, target, dist };
      })()`);
      if (pickup.got || !pickup.target) break;
      if (pickup.dist > 1.2) {
        await lookAt({ x: pickup.target.x, y: pickup.target.y, z: pickup.target.z });
        await holdKey('KeyW', 'w', 87, 650);
      } else {
        await sleep(400); // within pickup range; let the sim's collect tick run
      }
    }
  }
  const finalState = await evaluate(nearestExpr);
  const afterInv = await evaluate(`game.player.getState().inventory.slots.map((s,i)=>s?{slot:i,type:s.type,count:s.count}:null).filter(Boolean)`);
  const afterXp = await evaluate('game.player.getState().experience');
  const added = afterInv.map(s => ({ ...s, before: beforeInv.find(b => b.slot === s.slot)?.count ?? 0 })).filter(s => s.count > s.before);
  const gotDrop = added.some(s => expectedDrops.includes(s.type));
  const mobGone = !!killed && await evaluate(`!game.world.getEntity(${killed.id})`);
  record('combat-kill-and-drop', {
    selectedWeapon,
    approach: { ok: approach.ok, elapsed: approach.elapsed, nearest: approach.value?.nearest },
    killed, died, attempts, attackLog, mobGone, added, xpBefore: beforeXp, xpAfter: afterXp,
    playerHealth: finalState.health, playerPos: finalState.playerPos,
    passed: selectedWeapon === 102 && !died && approach.ok && !!killed && mobGone && gotDrop && afterXp > beforeXp && attackLog.length > 0 && finalState.health > 0,
  });
  report.screenshots.push(await screenshot('combat-01-after-kill'));

  // =========================================================================
  // B. Food: start hungry through an initial scenario URL, then eat cooked
  //    beef with real Digit8 + right clicks; eating stops at full hunger.
  // =========================================================================
  const foodUrl = new URL(GAME_URL);
  foodUrl.searchParams.set('time', '0');
  foodUrl.searchParams.set('hunger', '10');
  await cdp('Page.navigate', { url: foodUrl.toString() });
  await sleep(500);
  await waitReady();
  await click('left');
  await sleep(400);
  await tapKey('Digit8', '8', 56);
  await sleep(200);
  const foodState = () => evaluate(`(() => { const p=game.player.getState(); return { hunger:p.hunger, saturation:p.saturation, selected:p.inventory.slots[p.selectedSlot]?.type ?? null, count:p.inventory.slots.filter(s=>s?.type===304).reduce((n,s)=>n+s.count,0), fullDrumsticks:[...document.querySelectorAll('#hunger-bar .drumstick')].filter(el=>el.dataset.state==='full').length }; })()`);
  const foodBefore = await foodState();
  const eatOnce = async () => {
    await mouse('mousePressed', 640, 360, 'right', 1);
    await sleep(80);
    await mouse('mouseReleased', 640, 360, 'right', 1);
    await sleep(450);
    return foodState();
  };
  const afterFirst = await eatOnce();
  const afterSecond = await eatOnce();
  const afterThird = await eatOnce();
  record('food-eat-cooked-beef', {
    before: foodBefore, afterFirst, afterSecond, afterThird,
    passed: foodBefore.selected === 304 && foodBefore.hunger === 10 && foodBefore.count === 16 &&
      afterFirst.hunger === 18 && Math.abs(afterFirst.saturation - 12.8) < 0.001 && afterFirst.count === 15 &&
      afterSecond.hunger === 20 && afterSecond.count === 14 &&
      afterThird.hunger === 20 && afterThird.count === 14 &&
      afterFirst.fullDrumsticks === 9 && afterSecond.fullDrumsticks === 10,
  });
  report.screenshots.push(await screenshot('combat-02-fed'));

  const required = ['combat-mob-spawned', 'combat-kill-and-drop', 'food-eat-cooked-beef'];
  report.failures = required.filter(name => report.steps.find(s => s.name === name)?.data?.passed !== true);
  report.passed = report.failures.length === 0 && report.errors.length === 0;
}
