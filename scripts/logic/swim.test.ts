import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockType, ItemType, MAX_OXYGEN } from '../../src/types';
import { parseWorldSave, serializeWorldSave, WorldSave } from '../../src/world/persistence';

test('MAX_OXYGEN is the bubble count a player starts with', () => {
  assert.equal(MAX_OXYGEN, 10);
});

test('bucket and fluid item ids exist and are distinct', () => {
  assert.equal(ItemType.BUCKET, 506);
  assert.equal(ItemType.WATER_BUCKET, 507);
  assert.equal(ItemType.LAVA_BUCKET, 508);
  assert.notEqual(ItemType.BUCKET, ItemType.WATER_BUCKET);
  assert.notEqual(ItemType.WATER_BUCKET, ItemType.LAVA_BUCKET);
  // Water/lava are blocks (placed into the world), not inventory items.
  assert.equal(typeof BlockType.WATER, 'number');
  assert.equal(typeof BlockType.LAVA, 'number');
});

function baseSave(player: Record<string, unknown>): Omit<WorldSave, 'version'> {
  return {
    seed: 7, savedAt: 0, timeOfDay: 0, dayTime: 0, moonPhase: 0, raining: false, thundering: false,
    edits: {}, blockEntities: [],
    player: {
      position: { x: 0, y: 64, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
      health: 20, hunger: 20, saturation: 5, experience: 0, level: 0, selectedSlot: 0,
      inventory: [],
      ...player,
    } as WorldSave['player'],
  };
}

test('oxygen round-trips through the save', () => {
  const parsed = parseWorldSave(serializeWorldSave(baseSave({ oxygen: 4 })));
  assert.ok(parsed);
  assert.equal(parsed!.player!.oxygen, 4);
});

test('a save without oxygen defaults to a full breath', () => {
  const parsed = parseWorldSave(serializeWorldSave(baseSave({})));
  assert.ok(parsed);
  assert.equal(parsed!.player!.oxygen, MAX_OXYGEN);
});

test('oxygen is clamped to the 0..MAX_OXYGEN range on load', () => {
  const over = parseWorldSave(serializeWorldSave(baseSave({ oxygen: 999 })));
  assert.equal(over!.player!.oxygen, MAX_OXYGEN);
  const under = parseWorldSave(serializeWorldSave(baseSave({ oxygen: -5 })));
  assert.equal(under!.player!.oxygen, 0);
});
