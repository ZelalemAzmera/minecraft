import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockType, EntityType, ItemType } from '../../src/types';
import { CRAFTING_RECIPES } from '../../src/ui/inventory';
import { getMobDrops } from '../../src/entities/combat';
import { getBlockDefinition } from '../../src/world/blocks';

test('bed recipe: three wool over three planks yields one bed', () => {
  const bed = CRAFTING_RECIPES.find(r => r.id === 'bed');
  assert.ok(bed, 'bed recipe exists');
  assert.deepEqual(bed!.pattern, ['AAA', 'BBB']);
  assert.equal(bed!.keys.A, ItemType.WOOL);
  assert.equal(bed!.keys.B, BlockType.WOOD_PLANKS);
  assert.equal(bed!.result.type, BlockType.BED);
  assert.equal(bed!.result.count, 1);
});

test('sheep drop mutton and wool (the bed crafting material)', () => {
  const drops = getMobDrops(EntityType.SHEEP);
  assert.equal(drops.length, 2);
  assert.deepEqual(drops[0], { type: ItemType.RAW_MUTTON, count: 1 });
  assert.deepEqual(drops[1], { type: ItemType.WOOL, count: 1 });
});

test('BED block definition is solid, soft, and self-dropping', () => {
  const def = getBlockDefinition(BlockType.BED);
  assert.ok(def, 'BED definition registered');
  assert.equal(def!.hardness, 0.2);
  assert.equal(def!.solid, true);
  assert.equal(def!.transparent, false);
  assert.deepEqual(def!.drops, [{ item: BlockType.BED, count: 1, chance: 1 }]);
});

test('slice 1.4 ids stay clear of the tool range and block-icon range', () => {
  // ItemStack.type shares one numeric space: blocks 0-99, items 100+. New ids
  // live above the old item max (549) and apart from each other.
  assert.equal(BlockType.BED, 550);
  assert.equal(ItemType.WOOL, 551);
  assert.ok(BlockType.BED > 549 && ItemType.WOOL > 549);
});
