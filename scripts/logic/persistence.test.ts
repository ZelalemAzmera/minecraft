import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeChunkIndex,
  decodeEdits,
  encodeEdits,
  parseWorldSave,
  sanitizePlayerSave,
  serializeWorldSave,
  SAVE_VERSION,
  WorldSave,
} from '../../src/world/persistence';
import { chunkIndex, worldToChunkPos, worldToLocal } from '../../src/world/chunk';
import { BlockType, ItemType } from '../../src/types';

test('chunk edits round-trip through flat JSON arrays and reject bad entries', () => {
  const chunkPos = worldToChunkPos(-5, 12);
  const local = worldToLocal(-5, 70, 12);
  const index = chunkIndex(local.x, local.y, local.z);
  const key = `${chunkPos.x},${chunkPos.z}`;
  const edits = new Map([[key, new Map<number, number>([[index, BlockType.STONE], [5, BlockType.AIR]])]]);
  const encoded = encodeEdits(edits);
  assert.deepEqual(encoded[key], [index, BlockType.STONE, 5, BlockType.AIR]);
  const decoded = decodeEdits(encoded);
  assert.equal(decoded.get(key)?.get(index), BlockType.STONE);
  assert.equal(decoded.get(key)?.get(5), BlockType.AIR);

  const sanitized = decodeEdits({
    [key]: [index, BlockType.GLASS, -1, 3, 999999, 4, 7, -9, 9],
    broken: 'nope',
    empty: [],
  });
  assert.deepEqual([...sanitized.get(key)!.entries()], [[index, BlockType.GLASS]]);
  assert.equal(sanitized.has('broken'), false);
  assert.equal(sanitized.has('empty'), false);

  const coords = decodeChunkIndex(index);
  assert.deepEqual(coords, local);
});

test('world save serializes and parses back all fields', () => {
  const chunkPos = worldToChunkPos(3, -7);
  const local = worldToLocal(3, 64, -7);
  const index = chunkIndex(local.x, local.y, local.z);
  const key = `${chunkPos.x},${chunkPos.z}`;
  const save: Omit<WorldSave, 'version'> = {
    seed: 4459656,
    savedAt: 123456,
    timeOfDay: 18000,
    dayTime: 42,
    moonPhase: 3,
    raining: true,
    thundering: false,
    edits: { [key]: [index, BlockType.CRAFTING_TABLE] },
    blockEntities: [
      {
        type: BlockType.FURNACE, x: 3, y: 64, z: -7,
        data: { inventory: [{ type: BlockType.IRON_ORE, count: 5 }, { type: ItemType.COAL, count: 2 }, { type: ItemType.IRON_INGOT, count: 1 }], fuelTime: 100, maxFuelTime: 1600, cookTime: 55, maxCookTime: 200, lit: true },
      },
      {
        type: BlockType.CHEST, x: 9, y: 65, z: 9,
        data: { inventory: [null, { type: ItemType.IRON_PICKAXE, count: 1, damage: 12 }, { type: ItemType.COOKED_BEEF, count: 7 }] },
      },
    ],
    player: {
      position: { x: 10.5, y: 84, z: -2.25 },
      rotation: { x: 0.1, y: -1.2, z: 0 },
      health: 14, hunger: 11, saturation: 3.5, experience: 12, level: 2, selectedSlot: 6,
      inventory: [{ type: ItemType.IRON_PICKAXE, count: 1, damage: 4 }, null, { type: ItemType.COOKED_BEEF, count: 12 }],
      armor: [null, { type: ItemType.IRON_HELMET, count: 1 }, null, null],
      gamemode: 1,
      oxygen: 7,
    },
  };

  const json = serializeWorldSave(save);
  const parsed = parseWorldSave(json);
  assert.ok(parsed);
  assert.equal(parsed!.version, SAVE_VERSION);
  assert.equal(parsed!.seed, 4459656);
  assert.equal(parsed!.timeOfDay, 18000);
  assert.equal(parsed!.dayTime, 42);
  assert.equal(parsed!.moonPhase, 3);
  assert.equal(parsed!.raining, true);
  assert.equal(parsed!.thundering, false);
  assert.deepEqual(parsed!.edits, save.edits);
  assert.equal(parsed!.blockEntities.length, 2);
  const furnace = parsed!.blockEntities[0];
  assert.equal(furnace.type, BlockType.FURNACE);
  assert.equal(furnace.data.cookTime, 55);
  assert.equal(furnace.data.lit, true);
  assert.deepEqual(furnace.data.inventory, save.blockEntities[0].data.inventory);
  const chest = parsed!.blockEntities[1];
  assert.equal((chest.data.inventory as unknown[])[0], null);
  assert.deepEqual((chest.data.inventory as unknown[])[1], { type: ItemType.IRON_PICKAXE, count: 1, damage: 12 });
  assert.deepEqual(parsed!.player, {
    ...save.player,
    inventory: [
      { type: ItemType.IRON_PICKAXE, count: 1, damage: 4 },
      null,
      { type: ItemType.COOKED_BEEF, count: 12 },
      ...new Array(33).fill(null),
    ],
  });
});

test('corrupt or incompatible saves are rejected without throwing', () => {
  assert.equal(parseWorldSave(null), null);
  assert.equal(parseWorldSave(''), null);
  assert.equal(parseWorldSave('{not json'), null);
  assert.equal(parseWorldSave(JSON.stringify({ version: 99, seed: 1 })), null);
  assert.equal(parseWorldSave(JSON.stringify({ version: 1, seed: 'x' })), null);
  const ok = parseWorldSave(JSON.stringify({ version: 1, seed: 5 }));
  assert.ok(ok);
  assert.equal(ok!.timeOfDay, 0);
  assert.equal(ok!.player, null);
  assert.deepEqual(ok!.edits, {});
  assert.deepEqual(ok!.blockEntities, []);
});

test('player save clamps stats and rejects corrupt slots', () => {
  const cleaned = sanitizePlayerSave({
    position: { x: 1, y: 2, z: 3 },
    rotation: { x: 0, y: 2, z: 0 },
    health: 999, hunger: 6, saturation: 50, experience: -4, level: 3,
    selectedSlot: 42,
    inventory: [
      { type: BlockType.STONE, count: 999 },
      { type: BlockType.STONE, count: 0 },
      { type: 0, count: 4 },
      { type: ItemType.COBBLESTONE, count: 3.9, damage: -2 },
      'garbage',
    ],
  });
  assert.ok(cleaned);
  assert.equal(cleaned!.health, 20);
  assert.equal(cleaned!.hunger, 6);
  assert.equal(cleaned!.saturation, 6);
  assert.equal(cleaned!.experience, 0);
  assert.equal(cleaned!.selectedSlot, 8);
  assert.equal(cleaned!.inventory.length, 36);
  assert.deepEqual(cleaned!.inventory[0], { type: BlockType.STONE, count: 64 });
  assert.equal(cleaned!.inventory[1], null);
  assert.equal(cleaned!.inventory[2], null);
  assert.equal(cleaned!.inventory[4], null);
  assert.equal(sanitizePlayerSave({ position: { x: 1, y: NaN, z: 3 } }), null);
  assert.equal(sanitizePlayerSave(null), null);
});

test('block entity save data drops out-of-range positions and invalid inventories', () => {
  const parsed = parseWorldSave(JSON.stringify({
    version: 1,
    seed: 7,
    blockEntities: [
      { type: BlockType.CHEST, x: 1, y: 999, z: 1, data: {} },
      { type: BlockType.CHEST, x: 1.5, y: 2, z: 1, data: {} },
      { type: BlockType.CHEST, x: 2, y: 70, z: 3, data: { inventory: [{ type: 5, count: 2 }, { bad: true }] } },
      { type: BlockType.FURNACE, x: 4, y: 71, z: 5, data: { cookTime: -10, fuelTime: 30, inventory: 'nope' } },
    ],
  }));
  assert.ok(parsed);
  assert.equal(parsed!.blockEntities.length, 2);
  assert.deepEqual(parsed!.blockEntities[0].data.inventory, [{ type: 5, count: 2 }, null]);
  assert.equal(parsed!.blockEntities[1].data.cookTime, 0);
  assert.equal(parsed!.blockEntities[1].data.fuelTime, 30);
  assert.equal(parsed!.blockEntities[1].data.inventory, undefined);
});

test('v1 saves migrate to v2 with default armor/gamemode/spawnPoint/blockStates', () => {
  const parsed = parseWorldSave(JSON.stringify({
    version: 1,
    seed: 42,
    timeOfDay: 1000,
    player: {
      position: { x: 1, y: 2, z: 3 },
      rotation: { x: 0, y: 0, z: 0 },
      health: 20, hunger: 20, saturation: 5, experience: 0, level: 0, selectedSlot: 0,
      inventory: [],
    },
  }));
  assert.ok(parsed);
  assert.equal(parsed!.version, SAVE_VERSION);
  assert.equal(parsed!.seed, 42);
  assert.equal(parsed!.timeOfDay, 1000);
  assert.deepEqual(parsed!.player!.armor, [null, null, null, null]);
  assert.equal(parsed!.player!.gamemode, 0);
  assert.equal(parsed!.spawnPoint, null);
  assert.deepEqual(parsed!.blockStates, []);
});

test('v2 round-trips spawnPoint, blockStates, armor, and gamemode', () => {
  const save: Omit<WorldSave, 'version'> = {
    seed: 7, savedAt: 0, timeOfDay: 0, dayTime: 0, moonPhase: 0, raining: false, thundering: false,
    edits: {}, blockEntities: [],
    spawnPoint: { x: 10.5, y: 64, z: -3.25 },
    blockStates: [
      { x: 1, y: 64, z: 1, state: { facing: 'north', open: false } },
      { x: 2.7, y: 999, z: 2, state: {} },
    ],
    player: {
      position: { x: 0, y: 64, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
      health: 20, hunger: 20, saturation: 5, experience: 0, level: 0, selectedSlot: 0,
      inventory: [],
      armor: [null, { type: ItemType.IRON_CHESTPLATE, count: 1, damage: 100 }, null, null],
      gamemode: 1,
    },
  };
  const parsed = parseWorldSave(serializeWorldSave(save));
  assert.ok(parsed);
  assert.deepEqual(parsed!.spawnPoint, { x: 10.5, y: 64, z: -3.25 });
  assert.equal(parsed!.blockStates!.length, 1);
  assert.deepEqual(parsed!.blockStates![0].state, { facing: 'north', open: false });
  assert.equal(parsed!.player!.gamemode, 1);
  assert.deepEqual(parsed!.player!.armor![1], { type: ItemType.IRON_CHESTPLATE, count: 1, damage: 100 });
});
