import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldManager } from '../../src/world/world';
import { BlockType, EntityType } from '../../src/types';

/** Flat stone floor at y=79 with air above, so dropped items rest in view. */
function flatArena(w: WorldManager): void {
  for (let x = -6; x <= 6; x++) {
    for (let z = -6; z <= 6; z++) {
      w.setBlock(x, 79, z, BlockType.STONE);
      w.setBlock(x, 80, z, BlockType.AIR);
      w.setBlock(x, 81, z, BlockType.AIR);
    }
  }
}

function spawnItem(w: WorldManager, x: number, y: number, z: number, age: number) {
  return w.spawnEntity({
    type: EntityType.ITEM,
    position: { x, y, z },
    velocity: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    health: 1,
    maxHealth: 1,
    onGround: false,
    age,
    data: { itemType: BlockType.WOOD_LOG, count: 1 },
  });
}

const findItem = (w: WorldManager, x: number) =>
  w.getEntities().find(e => e.type === EntityType.ITEM && Math.abs(e.position.x - x) < 3);

test('pickup-eligible dropped items magnetize toward the player', () => {
  const w = new WorldManager({ seed: 7 });
  w.getChunk({ x: 0, z: 0 });
  flatArena(w);
  w.setPlayerPosition({ x: 0.5, y: 80, z: 0.5 });

  const item = spawnItem(w, 2.5, 80.3, 0.5, 8);
  const startDist = Math.hypot(item.position.x - 0.5, item.position.z - 0.5);
  assert.ok(startDist > 1.9, 'item starts out of pickup range');

  // 3 seconds of simulation at 20 Hz.
  for (let i = 0; i < 60; i++) w.update(0.05);

  const moved = w.getEntities().find(e => e.id === item.id);
  assert.ok(moved, 'item still exists (not despawned)');
  const endDist = Math.hypot(moved.position.x - 0.5, moved.position.z - 0.5);
  assert.ok(endDist < 1.0, 'magnetism pulled the item next to the player, dist=' + endDist.toFixed(2));
  assert.ok(moved.age > 8, 'age keeps incrementing');
});

test('items younger than the pickup age are not attracted', () => {
  const w = new WorldManager({ seed: 7 });
  w.getChunk({ x: 0, z: 0 });
  flatArena(w);
  w.setPlayerPosition({ x: 0.5, y: 80, z: 0.5 });

  const item = spawnItem(w, -2.5, 80.3, 0.5, 0);
  // Only 5 ticks: age reaches 5, still below the 8-tick eligibility gate.
  for (let i = 0; i < 5; i++) w.update(0.05);

  const moved = w.getEntities().find(e => e.id === item.id);
  assert.ok(moved, 'item still exists');
  assert.ok(Math.abs(moved.position.x - -2.5) < 0.01, 'no horizontal drift before pickup age');
  assert.ok(moved.position.y <= 80.35, 'gravity still applies (item rests on the floor)');
});

test('magnetism does not yank items from farther than 3.5 blocks', () => {
  const w = new WorldManager({ seed: 7 });
  w.getChunk({ x: 0, z: 0 });
  flatArena(w);
  w.setPlayerPosition({ x: 0.5, y: 80, z: 0.5 });

  // An item at 3.9 blocks stays untouched (outside the 3.5 radius); one at
  // 3.0 blocks gets pulled in.
  const far = spawnItem(w, 4.4, 80.3, 0.5, 8);   // 3.9 blocks from player
  const near = spawnItem(w, 3.5, 80.3, 0.5, 8);  // 3.0 blocks from player
  for (let i = 0; i < 20; i++) w.update(0.05);

  const farMoved = w.getEntities().find(e => e.id === far.id);
  const nearMoved = w.getEntities().find(e => e.id === near.id);
  assert.ok(farMoved && nearMoved);
  const farDist = Math.hypot(farMoved.position.x - 0.5, farMoved.position.z - 0.5);
  const nearDist = Math.hypot(nearMoved.position.x - 0.5, nearMoved.position.z - 0.5);
  assert.ok(farDist > 3.2, 'item beyond the magnetism radius is untouched, dist=' + farDist.toFixed(2));
  assert.ok(nearDist < farDist - 0.5, 'item inside the radius gets pulled, dist=' + nearDist.toFixed(2));
});
