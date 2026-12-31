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

export interface ItemMeta {
  maxDurability?: number;
  toolClass?: ToolClass;
  /** 1 = wood … 5 = netherite (the five crafted tool tiers). */
  tier?: number;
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
