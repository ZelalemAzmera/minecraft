import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockType, ItemType, EntityType, BlockEntity } from '../../src/types/index.ts';
import { Chunk } from '../../src/world/chunk.ts';
import { WorldGenerator } from '../../src/world/generator.ts';
import { WorldManager } from '../../src/world/world.ts';
import { FURNACE_COOK_TIME, getFuelBurnTime, tickFurnace } from '../../src/world/furnace.ts';
import { FALLBACK_ICON_COLOR, getItemIcon, getItemIconColor } from '../../src/ui/itemIcons.ts';
import { shouldIgnoreEscapeAfterUnlock, shouldPauseOnPointerUnlock } from '../../src/ui/pausePolicy.ts';
import { applyFood, canEat, getFoodValue, isFood } from '../../src/food.ts';
import { findAttackTarget, getAttackDamage, getEntityAABB, getMobDrops, rayAABB } from '../../src/entities/combat.ts';
import { addItem, canAddItems, consumeIngredients, findMatchingRecipe } from '../../src/crafting/engine.ts';

test('chunk serialization round-trips multiple blocks and sections', () => {
  const chunk = new Chunk({ x: -2, z: 3 });
  chunk.setBlock(1, 2, 3, BlockType.STONE);
  chunk.setBlock(4, 19, 5, BlockType.WOOD_LOG);
  chunk.setBlock(15, 70, 15, BlockType.CRAFTING_TABLE);
  const copy = Chunk.deserialize(chunk.serialize(), chunk.position);
  assert.equal(copy.getBlock(1, 2, 3), BlockType.STONE);
  assert.equal(copy.getBlock(4, 19, 5), BlockType.WOOD_LOG);
  assert.equal(copy.getBlock(15, 70, 15), BlockType.CRAFTING_TABLE);
  assert.equal(copy.persistenceDirty, false);
});

test('seeded generation is deterministic', () => {
  const a = new WorldGenerator(4459656).generateChunk({ x: 2, z: -3 });
  const b = new WorldGenerator(4459656).generateChunk({ x: 2, z: -3 });
  assert.deepEqual(a.heightMap, b.heightMap);
  assert.deepEqual(a.biomeMap, b.biomeMap);
  for (let sectionY = 0; sectionY < a.sections.length; sectionY++) {
    assert.deepEqual(a.sections[sectionY]?.blocks, b.sections[sectionY]?.blocks);
  }
});

test('trees actually generate with the survival seed', () => {
  const generator = new WorldGenerator(4459656);
  let logs = 0;
  for (let cx = -2; cx <= 2; cx++) {
    for (let cz = -2; cz <= 2; cz++) {
      const chunk = generator.generateChunk({ x: cx, z: cz });
      for (const section of chunk.sections) {
        if (!section) continue;
        for (const block of section.blocks) if (block === BlockType.WOOD_LOG) logs++;
      }
    }
  }
  assert.ok(logs > 20, `expected a wooded world, found ${logs} logs in 25 chunks`);
});

test('ore progression generates coal, iron, and diamond at valid depths', () => {
  const generator = new WorldGenerator(4459656);
  const found = { coal: 0, iron: 0, diamond: 0 };
  for (let cx = -2; cx <= 2; cx++) {
    for (let cz = -2; cz <= 2; cz++) {
      const chunk = generator.generateChunk({ x: cx, z: cz });
      for (let sectionY = 0; sectionY < chunk.sections.length; sectionY++) {
        const section = chunk.sections[sectionY];
        if (!section) continue;
        for (let index = 0; index < section.blocks.length; index++) {
          const block = section.blocks[index];
          const y = sectionY * 16 + Math.floor(index / 256);
          if (block === BlockType.COAL_ORE) found.coal++;
          if (block === BlockType.IRON_ORE && y <= 64) found.iron++;
          if (block === BlockType.DIAMOND_ORE && y <= 16) found.diamond++;
        }
      }
    }
  }
  assert.ok(found.coal > 0, 'no coal generated');
  assert.ok(found.iron > 0, 'no iron generated at or below y=64');
  assert.ok(found.diamond > 0, 'no diamond generated at or below y=16');
});

test('spawn is dry open ground near wood for several seeds', () => {
  for (const seed of [4459656, 7, 11, 123456]) {
    const generator = new WorldGenerator(seed);
    const spawn = generator.getSpawnPosition();
    const chunkPos = { x: Math.floor(spawn.x / 16), z: Math.floor(spawn.z / 16) };
    const chunk = generator.generateChunk(chunkPos);
    const local = { x: Math.floor(spawn.x) - chunkPos.x * 16, z: Math.floor(spawn.z) - chunkPos.z * 16 };
    const groundY = Math.floor(spawn.y) - 1;
    const ground = chunk.getBlock(local.x, groundY, local.z);
    assert.notEqual(ground, BlockType.AIR, `seed ${seed}: spawn floats`);
    assert.notEqual(ground, BlockType.WATER, `seed ${seed}: spawn in water`);
    assert.notEqual(ground, BlockType.WOOD_LOG, `seed ${seed}: spawn on a trunk`);
    assert.notEqual(ground, BlockType.LEAVES, `seed ${seed}: spawn in a tree canopy`);
    assert.equal(chunk.getBlock(local.x, groundY + 1, local.z), BlockType.AIR, `seed ${seed}: feet blocked`);
    assert.equal(chunk.getBlock(local.x, groundY + 2, local.z), BlockType.AIR, `seed ${seed}: head blocked`);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = 1; dy <= 2; dy++) {
          assert.equal(chunk.getBlock(local.x + dx, groundY + dy, local.z + dz), BlockType.AIR,
            `seed ${seed}: body intersects a neighbouring block at ${dx},${dy},${dz}`);
        }
      }
    }
    assert.ok(groundY > 62, `seed ${seed}: spawn below sea level (${groundY})`);

    let logs = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const near = generator.generateChunk({ x: chunkPos.x + dx, z: chunkPos.z + dz });
        for (const section of near.sections) {
          if (!section) continue;
          for (const block of section.blocks) if (block === BlockType.WOOD_LOG) logs++;
        }
      }
    }
    assert.ok(logs >= 4, `seed ${seed}: no wood near spawn`);
  }
});

test('unloaded block reads are side-effect free', () => {
  const world = new WorldManager({ seed: 7 });
  assert.equal(world.getBlock(10000, 70, -10000), BlockType.AIR);
  assert.equal(world.getLoadedChunkCount(), 0);
});

test('block edits dirty the adjoining vertical section mesh', () => {
  const world = new WorldManager({ seed: 27 });
  const chunk = world.getChunk({ x: 0, z: 0 });
  world.setBlock(8, 63, 8, BlockType.STONE);
  world.setBlock(8, 64, 8, BlockType.STONE);
  const lower = chunk.getSection(3)!;
  const upper = chunk.getSection(4)!;
  lower.meshDirty = false;
  upper.meshDirty = false;
  chunk.dirty = false;
  world.setBlock(8, 64, 8, BlockType.AIR);
  assert.equal(upper.meshDirty, true);
  assert.equal(lower.meshDirty, true);
});

test('tool tiers and drops support early progression', () => {
  const world = new WorldManager({ seed: 11 });
  world.getChunk({ x: 0, z: 0 });
  world.setBlock(1, 80, 1, BlockType.STONE);
  assert.deepEqual(world.breakBlock(1, 80, 1, 'pickaxe', 1), [{ type: BlockType.COBBLESTONE, count: 1 }]);
  world.setBlock(2, 80, 2, BlockType.DIRT);
  assert.deepEqual(world.breakBlock(2, 80, 2, undefined, 0), [{ type: BlockType.DIRT, count: 1 }]);
  world.setBlock(4, 80, 4, BlockType.CRAFTING_TABLE);
  assert.deepEqual(world.breakBlock(4, 80, 4, 'pickaxe', 3), [{ type: BlockType.CRAFTING_TABLE, count: 1 }]);
  world.setBlock(5, 80, 5, BlockType.BEDROCK);
  assert.deepEqual(world.breakBlock(5, 80, 5, 'pickaxe', 3), []);
  assert.equal(world.getBlock(5, 80, 5), BlockType.BEDROCK);
  world.setBlock(3, 80, 3, BlockType.DIAMOND_ORE);
  assert.deepEqual(world.breakBlock(3, 80, 3, 'pickaxe', 2), []);
  world.setBlock(3, 80, 3, BlockType.DIAMOND_ORE);
  assert.deepEqual(world.breakBlock(3, 80, 3, 'pickaxe', 3), [{ type: ItemType.DIAMOND, count: 1 }]);
});

test('raycast reports the top face and correct placement cell', () => {
  const world = new WorldManager({ seed: 11 });
  world.getChunk({ x: 0, z: 0 });
  world.setBlock(0, 72, 0, BlockType.STONE);
  const origin = { x: 0.5, y: 74.5, z: 0.5 };
  const direction = { x: 0, y: -1, z: 0 };
  assert.deepEqual(world.raycast(origin, direction, 5), { x: 0, y: 72, z: 0, face: 0 });
  assert.deepEqual(world.getPlacePosition(origin, direction, 5), { x: 0, y: 73, z: 0 });
});

test('crafting matches translated patterns and consumes exactly one per slot', () => {
  const recipe = { id: 'sticks', pattern: ['A', 'A'], keys: { A: BlockType.WOOD_PLANKS }, result: { type: ItemType.STICK, count: 4 } };
  const grid = [
    [null, null, null],
    [null, { type: BlockType.WOOD_PLANKS, count: 2 }, null],
    [null, { type: BlockType.WOOD_PLANKS, count: 2 }, null],
  ];
  assert.equal(findMatchingRecipe(grid, [recipe])?.id, 'sticks');
  consumeIngredients(grid);
  assert.equal(grid[1][1]?.count, 1);
  assert.equal(grid[2][1]?.count, 1);
});

test('grouped return capacity cannot duplicate or partially lose items', () => {
  const inventory = { size: 1, slots: [{ type: BlockType.DIRT, count: 32 }] };
  const returning = [{ type: BlockType.DIRT, count: 32 }, { type: BlockType.STONE, count: 1 }];
  assert.equal(canAddItems(inventory, returning), false);
  assert.equal(inventory.slots[0]?.count, 32);
  assert.equal(canAddItems(inventory, [{ type: BlockType.DIRT, count: 32 }]), true);
  assert.equal(addItem(inventory, { type: BlockType.DIRT, count: 32 }), true);
  assert.equal(inventory.slots[0]?.count, 64);
});

test('furnace smelts iron ore with fuel and respects cook time', () => {
  const furnace: BlockEntity = {
    type: BlockType.FURNACE, x: 0, y: 0, z: 0,
    data: { inventory: [
      { type: BlockType.IRON_ORE, count: 3 },
      { type: ItemType.COAL, count: 1 },
      null,
    ] },
  };
  tickFurnace(furnace);
  const inv = furnace.data.inventory as Array<{ type: number; count: number } | null>;
  assert.equal(inv[0]?.count, 3, 'input consumed too early');
  assert.equal(inv[2], null, 'output appeared before cooking');
  assert.ok((furnace.data.fuelTime as number) > 0, 'fuel did not ignite');
  assert.ok((furnace.data.cookTime as number) > 0, 'cook progress did not start');

  for (let i = 1; i < FURNACE_COOK_TIME; i++) tickFurnace(furnace);
  assert.equal(inv[2]?.type, ItemType.IRON_INGOT);
  assert.equal(inv[2]?.count, 1);
  assert.equal(inv[0]?.count, 2);

  // One coal (1600 ticks) is enough to finish all three ores.
  for (let i = 0; i < FURNACE_COOK_TIME * 2 + 5; i++) tickFurnace(furnace);
  assert.equal(inv[0], null);
  assert.equal(inv[2]?.count, 3);
  assert.equal(inv[1], null, 'coal should be fully consumed');
});

test('furnace requires fuel and accepts wooden plank fuel', () => {
  const furnace: BlockEntity = {
    type: BlockType.FURNACE, x: 0, y: 0, z: 0,
    data: { inventory: [{ type: BlockType.IRON_ORE, count: 1 }, null, null] },
  };
  for (let i = 0; i < FURNACE_COOK_TIME + 10; i++) tickFurnace(furnace);
  const inv = furnace.data.inventory as Array<{ type: number; count: number } | null>;
  assert.equal(inv[2], null, 'furnace smelted without fuel');
  assert.equal(furnace.data.cookTime, 0);

  inv[1] = { type: BlockType.WOOD_PLANKS, count: 2 };
  for (let i = 0; i < FURNACE_COOK_TIME; i++) tickFurnace(furnace);
  assert.equal(inv[2]?.type, ItemType.IRON_INGOT);
  assert.equal(inv[0], null);
  assert.equal(getFuelBurnTime(BlockType.WOOD_PLANKS), 300);
  assert.equal(getFuelBurnTime(ItemType.COAL), 1600);
  assert.equal(getFuelBurnTime(BlockType.STONE), 0);
});

test('food values restore hunger and saturation only when hungry', () => {
  const beef = getFoodValue(ItemType.COOKED_BEEF)!;
  assert.ok(beef && beef.hunger === 8);
  assert.equal(isFood(ItemType.STICK), false);
  assert.equal(isFood(ItemType.ROTTEN_FLESH), true);
  assert.equal(canEat(20, 20, ItemType.COOKED_BEEF), false);
  assert.equal(canEat(10, 20, ItemType.COOKED_BEEF), true);
  assert.equal(canEat(10, 20, ItemType.STICK), false);
  const fed = applyFood(10, 0, 20, beef);
  assert.deepEqual(fed, { hunger: 18, saturation: 12.8 });
  const capped = applyFood(19, 1, 20, beef);
  assert.equal(capped.hunger, 20);
  assert.equal(capped.saturation, 13.8);
});

test('melee damage scales with weapon tier and entity raycast picks the aimed mob', () => {
  assert.equal(getAttackDamage(null), 1);
  assert.equal(getAttackDamage({ type: ItemType.WOODEN_PICKAXE, count: 1 }), 2);
  assert.equal(getAttackDamage({ type: ItemType.IRON_PICKAXE, count: 1 }), 4);
  assert.equal(getAttackDamage({ type: ItemType.IRON_SWORD, count: 1 }), 6);
  assert.equal(getAttackDamage({ type: ItemType.DIAMOND_AXE, count: 1 }), 6);

  const zombie = {
    id: 7, type: EntityType.ZOMBIE,
    position: { x: 0.5, y: 64, z: -2.5 }, velocity: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
    health: 20, maxHealth: 20, onGround: true, age: 0, data: {},
  };
  const origin = { x: 0.5, y: 65.6, z: 0.5 };
  const forward = { x: 0, y: 0, z: -1 };
  const hit = findAttackTarget([zombie], origin, forward, 5);
  assert.ok(hit && hit.entity.id === 7);
  assert.equal(findAttackTarget([zombie], origin, { x: 0, y: 0, z: 1 }, 5), null);
  assert.equal(findAttackTarget([zombie], origin, forward, 1.5), null, 'out of reach');
  assert.equal(findAttackTarget([zombie], origin, forward, 5, 7), null, 'self excluded');
  const box = getEntityAABB(zombie)!;
  assert.ok(rayAABB(origin, { x: 0, y: 1, z: 0 }, 5, box) === null, 'ray pointing up misses');

  const cowDrops = getMobDrops(EntityType.COW).map(d => d.type);
  assert.ok(cowDrops.includes(ItemType.RAW_BEEF));
  assert.ok(cowDrops.includes(ItemType.LEATHER));
  assert.equal(getMobDrops(EntityType.CREEPER)[0]?.type, ItemType.GUNPOWDER);
});

test('furnace cooks raw meat into cooked food', () => {
  const furnace: BlockEntity = {
    type: BlockType.FURNACE, x: 0, y: 0, z: 0,
    data: { inventory: [{ type: ItemType.RAW_BEEF, count: 2 }, { type: ItemType.COAL, count: 1 }, null] },
  };
  for (let i = 0; i < FURNACE_COOK_TIME + 5; i++) tickFurnace(furnace);
  const inv = furnace.data.inventory as Array<{ type: number; count: number } | null>;
  assert.equal(inv[2]?.type, ItemType.COOKED_BEEF);
  assert.equal(inv[2]?.count, 1);
  assert.equal(inv[0]?.count, 1);
});

test('pointer-lock loss pauses only when it was unexpected gameplay lock', () => {
  const base = { everLocked: true, expected: false, isPaused: false, uiOpen: false, isRunning: true };
  assert.equal(shouldPauseOnPointerUnlock(base), true, 'Esc releasing pointer lock must pause');
  assert.equal(shouldPauseOnPointerUnlock({ ...base, expected: true }), false, 'opening inventory must not pause');
  assert.equal(shouldPauseOnPointerUnlock({ ...base, uiOpen: true }), false, 'UI open must not pause');
  assert.equal(shouldPauseOnPointerUnlock({ ...base, isPaused: true }), false, 'already paused');
  assert.equal(shouldPauseOnPointerUnlock({ ...base, everLocked: false }), false, 'never locked (embedded fallback)');
  assert.equal(shouldPauseOnPointerUnlock({ ...base, isRunning: false }), false, 'stopped game');
  assert.equal(shouldIgnoreEscapeAfterUnlock(1000, 900), true, 'same key press delivered as keydown');
  assert.equal(shouldIgnoreEscapeAfterUnlock(2000, 900), false, 'later intentional Escape');
  assert.equal(shouldIgnoreEscapeAfterUnlock(1000, 0), false, 'manual pause has no debounce');
});

test('render distance setting is clamped and updated at runtime', () => {
  const world = new WorldManager({ seed: 4459656, renderDistance: 5 });
  assert.equal(world.getRenderDistance(), 5);
  assert.equal(world.setRenderDistance(20), 8);
  assert.equal(world.getRenderDistance(), 8);
  assert.equal(world.setRenderDistance(1), 2);
  assert.equal(world.setRenderDistance(4), 4);
  assert.equal(world.getRenderDistance(), 4);
});

test('every block and item has a dedicated icon color and gradient', () => {
  const blockTypes = Object.values(BlockType).filter((v): v is BlockType => typeof v === 'number');
  const itemTypes = Object.values(ItemType).filter((v): v is ItemType => typeof v === 'number');
  for (const type of [...blockTypes, ...itemTypes]) {
    const color = getItemIconColor(type);
    assert.notEqual(color.toLowerCase(), '#ff00ff', `type ${type} fell back to missing magenta`);
    assert.notEqual(color, FALLBACK_ICON_COLOR, `type ${type} has no dedicated color`);
    if (type !== BlockType.AIR) {
      assert.match(color, /^#[0-9a-f]{6}$/i, `type ${type} has an invalid color`);
      const icon = getItemIcon(type);
      assert.ok(icon.startsWith('linear-gradient(') && !icon.includes('ff00ff'), `type ${type} has a bad gradient`);
    }
  }
});
