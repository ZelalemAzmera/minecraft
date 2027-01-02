import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockType, ItemType } from '../../src/types';
import { CRAFTING_RECIPES } from '../../src/ui/inventory';
import { getBlockDefinition, isSolidBlock } from '../../src/world/blocks';
import { WorldManager } from '../../src/world/world';

test('oak door recipe: six planks in two columns yield three doors', () => {
  const door = CRAFTING_RECIPES.find(r => r.id === 'oak_door');
  assert.ok(door, 'oak_door recipe exists');
  assert.deepEqual(door!.pattern, ['AA', 'AA', 'AA']);
  assert.equal(door!.keys.A, BlockType.WOOD_PLANKS);
  assert.equal(door!.result.type, BlockType.OAK_DOOR);
  assert.equal(door!.result.count, 3); // vanilla 1.20 data-file yield
});

test('ladder recipe: seven sticks in the vanilla bracket yield three ladders', () => {
  const ladder = CRAFTING_RECIPES.find(r => r.id === 'ladder');
  assert.ok(ladder, 'ladder recipe exists');
  assert.deepEqual(ladder!.pattern, ['A A', 'AAA', 'A A']);
  assert.equal(ladder!.keys.A, ItemType.STICK);
  assert.equal(ladder!.result.type, BlockType.LADDER);
  assert.equal(ladder!.result.count, 3); // vanilla 1.20 data-file yield
  const stickCells = ladder!.pattern.join('').split('').filter(c => c === 'A').length;
  assert.equal(stickCells, 7);
});

test('door is solid; ladder is never solid but placeable; both self-drop', () => {
  const door = getBlockDefinition(BlockType.OAK_DOOR);
  const ladder = getBlockDefinition(BlockType.LADDER);
  assert.ok(door && ladder, 'definitions registered');
  assert.equal(door!.solid, true);
  assert.equal(isSolidBlock(BlockType.OAK_DOOR), true);
  assert.equal(ladder!.solid, false);
  assert.equal(ladder!.placeableNonSolid, true);
  assert.equal(isSolidBlock(BlockType.LADDER), false);
  assert.deepEqual(door!.drops, [{ item: BlockType.OAK_DOOR, count: 1, chance: 1 }]);
  assert.deepEqual(ladder!.drops, [{ item: BlockType.LADDER, count: 1, chance: 1 }]);
});

test('open doors are passable; closing them blocks again; removal clears state', () => {
  const world = new WorldManager({ seed: 4459656, renderDistance: 2 });
  const x = 8, y = 70, z = 8;
  world.setBlock(x, y, z, BlockType.OAK_DOOR);
  assert.equal(world.isSolidAt(x, y, z), true, 'closed door blocks');
  world.setBlockState(x, y, z, { facing: 0, open: true });
  assert.equal(world.isSolidAt(x, y, z), false, 'open door is passable');
  world.setBlockState(x, y, z, { facing: 0, open: false });
  assert.equal(world.isSolidAt(x, y, z), true, 'closing again blocks');
  // Ladders are never solid, with or without state.
  world.setBlock(x + 1, y, z, BlockType.LADDER);
  assert.equal(world.isSolidAt(x + 1, y, z), false, 'ladder is never solid');
  world.setBlockState(x + 1, y, z, { facing: 1 });
  assert.equal(world.isSolidAt(x + 1, y, z), false, 'ladder still never solid');
  // Removing a stateful block drops its metadata.
  world.setBlock(x, y, z, BlockType.AIR);
  assert.equal(world.getBlockState(x, y, z), null, 'state cleared on removal');
});

test('blockStates serialize to saved entries keyed by position', () => {
  const world = new WorldManager({ seed: 4459656, renderDistance: 2 });
  world.setBlock(5, 64, 5, BlockType.OAK_DOOR);
  world.setBlockState(5, 64, 5, { facing: 2, open: true });
  world.setBlock(6, 64, 5, BlockType.LADDER);
  world.setBlockState(6, 64, 5, { facing: 3, open: false });
  const serialized = world.serializeBlockStates();
  assert.equal(serialized.length, 2);
  const doorEntry = serialized.find(e => e.x === 5 && e.y === 64 && e.z === 5);
  const ladderEntry = serialized.find(e => e.x === 6 && e.y === 64 && e.z === 5);
  assert.ok(doorEntry && ladderEntry);
  assert.deepEqual(doorEntry!.state, { facing: 2, open: true });
  assert.deepEqual(ladderEntry!.state, { facing: 3, open: false });
});
