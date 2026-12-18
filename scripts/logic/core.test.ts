import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockType, ItemType } from '../../src/types/index.ts';
import { Chunk } from '../../src/world/chunk.ts';
import { WorldGenerator } from '../../src/world/generator.ts';
import { WorldManager } from '../../src/world/world.ts';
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
