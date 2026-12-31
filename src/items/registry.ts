import { ItemType } from '../types';

/**
 * Central item metadata: durability, tool class and tier.
 *
 * Single source of truth for "does this item wear out, how fast, and what
 * tool is it". The controller's historical range-based tool lookup
 * (WOODEN_PICKAXE..NETHERITE_SWORD, five classes x five tiers) is preserved
 * exactly by getToolStats so mining speeds do not drift.
 */
export type ToolClass =
  | 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword'
  | 'shears' | 'shield' | 'fishing_rod' | 'flint_and_steel' | 'bow' | 'crossbow' | 'trident';

export type ArmorSlot = 'helmet' | 'chestplate' | 'leggings' | 'boots';

export interface ItemMeta {
  maxDurability?: number;
  toolClass?: ToolClass;
  /** 1 = wood … 5 = netherite (the five crafted tool tiers). */
  tier?: number;
  /** Armor equip slot. */
  armorSlot?: ArmorSlot;
  /** Armor points when equipped (4% damage reduction each, capped at 80%). */
  armorPoints?: number;
}

/** Minecraft-accurate durability for the five tool tiers. */
const TIER_DURABILITY = [60, 132, 251, 1562, 2032] as const;
const TOOL_CLASSES = ['pickaxe', 'axe', 'shovel', 'hoe', 'sword'] as const;

const meta = new Map<number, ItemMeta>();

// The 25 classic tools sit consecutively from WOODEN_PICKAXE (100):
// pickaxe, axe, shovel, hoe, sword — each in five tier steps.
for (let group = 0; group < TOOL_CLASSES.length; group++) {
  for (let tier = 0; tier < TIER_DURABILITY.length; tier++) {
    meta.set(ItemType.WOODEN_PICKAXE + group * 5 + tier, {
      toolClass: TOOL_CLASSES[group],
      tier: tier + 1,
      maxDurability: TIER_DURABILITY[tier],
    });
  }
}

// Standalone durable items.
meta.set(ItemType.SHEARS, { toolClass: 'shears', maxDurability: 238 });
meta.set(ItemType.FISHING_ROD, { toolClass: 'fishing_rod', maxDurability: 64 });
meta.set(ItemType.FLINT_AND_STEEL, { toolClass: 'flint_and_steel', maxDurability: 64 });
meta.set(ItemType.SHIELD, { toolClass: 'shield', maxDurability: 336 });
meta.set(ItemType.BOW, { toolClass: 'bow', maxDurability: 384 });
meta.set(ItemType.CROSSBOW, { toolClass: 'crossbow', maxDurability: 411 });
meta.set(ItemType.TRIDENT, { toolClass: 'trident', maxDurability: 250 });

// Armor: six materials x four pieces, Minecraft-accurate points + durability.
// Items sit consecutively from LEATHER_HELMET (400) as [helmet, chest, legs, boots].
const ARMOR_SLOTS: ArmorSlot[] = ['helmet', 'chestplate', 'leggings', 'boots'];
const ARMOR_MATERIALS: { start: number; points: [number, number, number, number]; durability: [number, number, number, number] }[] = [
  { start: ItemType.LEATHER_HELMET, points: [1, 3, 2, 1], durability: [55, 80, 75, 65] },
  { start: ItemType.CHAINMAIL_HELMET, points: [1, 5, 4, 1], durability: [165, 240, 225, 195] },
  { start: ItemType.IRON_HELMET, points: [2, 6, 5, 2], durability: [165, 240, 225, 195] },
  { start: ItemType.GOLD_HELMET, points: [2, 5, 3, 1], durability: [112, 162, 150, 130] },
  { start: ItemType.DIAMOND_HELMET, points: [3, 8, 6, 3], durability: [363, 528, 495, 429] },
  { start: ItemType.NETHERITE_HELMET, points: [3, 8, 6, 3], durability: [407, 592, 555, 481] },
];
for (const material of ARMOR_MATERIALS) {
  for (let i = 0; i < 4; i++) {
    meta.set(material.start + i, {
      armorSlot: ARMOR_SLOTS[i],
      armorPoints: material.points[i],
      maxDurability: material.durability[i],
    });
  }
}

export const ITEM_META: ReadonlyMap<number, ItemMeta> = meta;

export function getItemMeta(type: number): ItemMeta | undefined {
  return meta.get(type);
}

export function getMaxDurability(type: number): number | undefined {
  return meta.get(type)?.maxDurability;
}

export function hasDurability(type: number): boolean {
  return meta.get(type)?.maxDurability !== undefined;
}

/**
 * Tool class + tier for the classic 25 tools. Mirrors the historical
 * controller range check exactly: anything outside WOODEN_PICKAXE..
 * NETHERITE_SWORD reports no class and level 0, so break-speed behaviour
 * is unchanged.
 */
export function getToolStats(type: number): { type?: ToolClass; level: number } {
  const id = Number(type);
  if (id < ItemType.WOODEN_PICKAXE || id > ItemType.NETHERITE_SWORD) return { level: 0 };
  const m = meta.get(id);
  return { type: m?.toolClass, level: m?.tier ?? 0 };
}

export function getArmorSlot(type: number): ArmorSlot | undefined {
  return meta.get(type)?.armorSlot;
}

export function getArmorPoints(type: number): number {
  return meta.get(type)?.armorPoints ?? 0;
}

export function isArmor(type: number): boolean {
  return meta.get(type)?.armorSlot !== undefined;
}

/** "WOODEN_PICKAXE" -> "Wooden Pickaxe" (chat messages, tooltips). */
export function getItemDisplayName(type: number): string {
  const key = (ItemType as Record<number, string>)[type];
  if (!key) return 'Item';
  return key
    .toLowerCase()
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
