import test from 'node:test';
import assert from 'node:assert/strict';
import { getToolStats, getMaxDurability, hasDurability, getItemDisplayName } from '../../src/items/registry';
import { applyItemWear, getRemainingDurability, getDurabilityFraction } from '../../src/items/durability';
import { ItemType, ItemStack } from '../../src/types';

const TOOL_CLASSES = ['pickaxe', 'axe', 'shovel', 'hoe', 'sword'] as const;

test('getToolStats matches the historical range formula for all 25 tools', () => {
  for (let id = ItemType.WOODEN_PICKAXE; id <= ItemType.NETHERITE_SWORD; id++) {
    const group = Math.floor((id - ItemType.WOODEN_PICKAXE) / 5);
    const expectedTier = ((id - ItemType.WOODEN_PICKAXE) % 5) + 1;
    const stats = getToolStats(id);
    assert.equal(stats.type, TOOL_CLASSES[group], 'class for id ' + id);
    assert.equal(stats.level, expectedTier, 'tier for id ' + id);
  }
  // Everything outside the tool range reports no class and level 0.
  assert.deepEqual(getToolStats(ItemType.STICK), { level: 0 });
  assert.deepEqual(getToolStats(ItemType.SHEARS), { level: 0 });
  assert.deepEqual(getToolStats(1), { level: 0 });
});

test('durability table uses Minecraft-accurate tier values', () => {
  assert.equal(getMaxDurability(ItemType.WOODEN_PICKAXE), 60);
  assert.equal(getMaxDurability(ItemType.STONE_PICKAXE), 132);
  assert.equal(getMaxDurability(ItemType.IRON_PICKAXE), 251);
  assert.equal(getMaxDurability(ItemType.DIAMOND_PICKAXE), 1562);
  assert.equal(getMaxDurability(ItemType.NETHERITE_PICKAXE), 2032);
  // Same durability across all five classes within a tier.
  assert.equal(getMaxDurability(ItemType.WOODEN_AXE), 60);
  assert.equal(getMaxDurability(ItemType.WOODEN_SWORD), 60);
  assert.equal(getMaxDurability(ItemType.NETHERITE_SHOVEL), 2032);
  // Standalone items.
  assert.equal(getMaxDurability(ItemType.SHEARS), 238);
  assert.equal(getMaxDurability(ItemType.FLINT_AND_STEEL), 64);
  assert.equal(getMaxDurability(ItemType.SHIELD), 336);
  // Non-durable items.
  assert.equal(getMaxDurability(ItemType.STICK), undefined);
  assert.equal(hasDurability(ItemType.STICK), false);
  assert.equal(hasDurability(ItemType.IRON_PICKAXE), true);
});

test('applyItemWear increments damage and breaks exactly at max durability', () => {
  const pick: ItemStack = { type: ItemType.WOODEN_PICKAXE, count: 1 };
  let current: ItemStack | null = pick;
  let wears = 0;
  // A wooden pickaxe survives 59 wears and breaks on the 60th.
  for (let i = 0; i < 60; i++) {
    assert.ok(current, 'should survive until wear ' + i);
    const result = applyItemWear(current, 1);
    wears++;
    if (i < 59) {
      assert.equal(result.broke, false);
      assert.equal(result.stack?.damage, i + 1);
      current = result.stack;
    } else {
      assert.equal(result.broke, true);
      assert.equal(result.stack, null);
      current = null;
    }
  }
  assert.equal(wears, 60);
});

test('applyItemWear leaves non-durable items and stacks untouched', () => {
  const stick: ItemStack = { type: ItemType.STICK, count: 12 };
  const r1 = applyItemWear(stick, 1);
  assert.equal(r1.broke, false);
  assert.equal(r1.stack, stick, 'same reference, no wear for non-durable items');

  const fakeToolStack: ItemStack = { type: ItemType.WOODEN_PICKAXE, count: 2 };
  const r2 = applyItemWear(fakeToolStack, 1);
  assert.equal(r2.broke, false);
  assert.equal(r2.stack, fakeToolStack, 'tools never stack; a stack is never worn');

  const r3 = applyItemWear({ type: ItemType.WOODEN_PICKAXE, count: 1 }, 0);
  assert.equal(r3.broke, false, 'zero wear is a no-op');
});

test('Unbreaking skips wear rolls deterministically (level/(level+1))', () => {
  const pick: ItemStack = { type: ItemType.WOODEN_PICKAXE, count: 1 };
  // rng always below the skip threshold -> never wears.
  const never = applyItemWear(pick, 1, 1, () => 0);
  assert.equal(never.broke, false);
  assert.equal(never.stack?.damage, undefined);
  // rng always above the threshold -> always wears.
  const always = applyItemWear(pick, 1, 1, () => 0.99);
  assert.equal(always.broke, false);
  assert.equal(always.stack?.damage, 1);
  // Level is clamped to 3 (threshold 0.75): rng 0.8 still wears at level 3.
  const clamped = applyItemWear(pick, 1, 9, () => 0.8);
  assert.equal(clamped.stack?.damage, 1);
  // Negative/NaN levels are treated as 0.
  const negative = applyItemWear(pick, 1, -2, () => 0);
  assert.equal(negative.stack?.damage, 1);
});

test('remaining-durability helpers report display values', () => {
  const fresh: ItemStack = { type: ItemType.STONE_PICKAXE, count: 1 };
  assert.equal(getRemainingDurability(fresh), 132);
  assert.equal(getDurabilityFraction(fresh), 1);

  const worn: ItemStack = { type: ItemType.STONE_PICKAXE, count: 1, damage: 66 };
  assert.equal(getRemainingDurability(worn), 66);
  assert.equal(getDurabilityFraction(worn), 0.5);

  const over: ItemStack = { type: ItemType.STONE_PICKAXE, count: 1, damage: 999 };
  assert.equal(getRemainingDurability(over), 0);
  assert.equal(getDurabilityFraction(over), 0);

  assert.equal(getRemainingDurability({ type: ItemType.STICK, count: 1 }), null);
  assert.equal(getDurabilityFraction({ type: ItemType.STICK, count: 1 }), null);
});

test('getItemDisplayName humanizes enum keys', () => {
  assert.equal(getItemDisplayName(ItemType.WOODEN_PICKAXE), 'Wooden Pickaxe');
  assert.equal(getItemDisplayName(ItemType.NETHERITE_SWORD), 'Netherite Sword');
  assert.equal(getItemDisplayName(ItemType.FLINT_AND_STEEL), 'Flint And Steel');
  assert.equal(getItemDisplayName(999999), 'Item');
});
