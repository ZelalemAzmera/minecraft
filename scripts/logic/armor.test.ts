import test from 'node:test';
import assert from 'node:assert/strict';
import { getArmorPoints, getArmorSlot, isArmor, getMaxDurability, getItemDisplayName } from '../../src/items/registry';
import { equippedArmorPoints, armorReduction, mitigateIncomingDamage } from '../../src/player/armor';
import { ItemType, ItemStack } from '../../src/types';

test('registry exposes Minecraft-accurate armor slots, points, and durability', () => {
  assert.equal(getArmorSlot(ItemType.IRON_HELMET), 'helmet');
  assert.equal(getArmorSlot(ItemType.IRON_CHESTPLATE), 'chestplate');
  assert.equal(getArmorSlot(ItemType.IRON_LEGGINGS), 'leggings');
  assert.equal(getArmorSlot(ItemType.IRON_BOOTS), 'boots');
  assert.equal(getArmorPoints(ItemType.DIAMOND_CHESTPLATE), 8);
  assert.equal(getArmorPoints(ItemType.LEATHER_HELMET), 1);
  assert.equal(getMaxDurability(ItemType.DIAMOND_CHESTPLATE), 528);
  assert.equal(getMaxDurability(ItemType.LEATHER_BOOTS), 65);
  assert.equal(isArmor(ItemType.IRON_HELMET), true);
  assert.equal(isArmor(ItemType.IRON_PICKAXE), false);
  assert.equal(getArmorPoints(ItemType.IRON_PICKAXE), 0);
});

test('equippedArmorPoints sums the four slots', () => {
  const armor: (ItemStack | null)[] = [
    { type: ItemType.IRON_HELMET, count: 1 },     // 2
    { type: ItemType.IRON_CHESTPLATE, count: 1 }, // 6
    null,
    { type: ItemType.IRON_BOOTS, count: 1 },      // 2
  ];
  assert.equal(equippedArmorPoints(armor), 10);
  assert.equal(equippedArmorPoints([null, null, null, null]), 0);
});

test('armorReduction is 4% per point and caps at 80%', () => {
  assert.equal(armorReduction(0), 0);
  assert.equal(armorReduction(10), 0.4);
  assert.equal(armorReduction(20), 0.8);
  assert.equal(armorReduction(50), 0.8);
  assert.equal(armorReduction(-5), 0);
});

test('mitigateIncomingDamage applies armor and ignores environmental', () => {
  const fullIron = 15; // 2+6+5+2 -> 60% reduction
  assert.equal(mitigateIncomingDamage(10, fullIron, false), 4);
  assert.equal(mitigateIncomingDamage(10, fullIron, true), 10);
  assert.equal(mitigateIncomingDamage(10, 0, false), 10);
  assert.equal(mitigateIncomingDamage(0, fullIron, false), 0);
  assert.equal(mitigateIncomingDamage(-3, fullIron, false), -3);
});

test('armor item display names', () => {
  assert.equal(getItemDisplayName(ItemType.IRON_CHESTPLATE), 'Iron Chestplate');
  assert.equal(getItemDisplayName(ItemType.NETHERITE_HELMET), 'Netherite Helmet');
});
