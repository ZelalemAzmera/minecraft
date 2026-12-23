import { ItemType, ItemStack } from './types';

/** Enchantment definition */
export interface Enchantment {
  id: string;
  name: string;
  maxLevel: number;
  /** Item types this enchantment can apply to (empty = all) */
  applicableTo: number[];
  /** Weight for random selection (higher = more common) */
  weight: number;
  /** Minimum enchantability level required */
  minEnchantability: number;
}

/** All available enchantments */
export const ENCHANTMENTS: Enchantment[] = [
  // Sword enchantments
  { id: 'sharpness', name: 'Sharpness', maxLevel: 5, applicableTo: [ItemType.WOODEN_SWORD, ItemType.STONE_SWORD, ItemType.IRON_SWORD, ItemType.DIAMOND_SWORD, ItemType.NETHERITE_SWORD], weight: 10, minEnchantability: 1 },
  { id: 'smite', name: 'Smite', maxLevel: 5, applicableTo: [ItemType.WOODEN_SWORD, ItemType.STONE_SWORD, ItemType.IRON_SWORD, ItemType.DIAMOND_SWORD, ItemType.NETHERITE_SWORD], weight: 5, minEnchantability: 5 },
  { id: 'bane_of_arthropods', name: 'Bane of Arthropods', maxLevel: 5, applicableTo: [ItemType.WOODEN_SWORD, ItemType.STONE_SWORD, ItemType.IRON_SWORD, ItemType.DIAMOND_SWORD, ItemType.NETHERITE_SWORD], weight: 5, minEnchantability: 5 },
  { id: 'knockback', name: 'Knockback', maxLevel: 2, applicableTo: [ItemType.WOODEN_SWORD, ItemType.STONE_SWORD, ItemType.IRON_SWORD, ItemType.DIAMOND_SWORD, ItemType.NETHERITE_SWORD], weight: 5, minEnchantability: 5 },
  { id: 'fire_aspect', name: 'Fire Aspect', maxLevel: 2, applicableTo: [ItemType.WOODEN_SWORD, ItemType.STONE_SWORD, ItemType.IRON_SWORD, ItemType.DIAMOND_SWORD, ItemType.NETHERITE_SWORD], weight: 2, minEnchantability: 10 },
  { id: 'looting', name: 'Looting', maxLevel: 3, applicableTo: [ItemType.WOODEN_SWORD, ItemType.STONE_SWORD, ItemType.IRON_SWORD, ItemType.DIAMOND_SWORD, ItemType.NETHERITE_SWORD], weight: 2, minEnchantability: 15 },
  { id: 'sweeping_edge', name: 'Sweeping Edge', maxLevel: 3, applicableTo: [ItemType.WOODEN_SWORD, ItemType.STONE_SWORD, ItemType.IRON_SWORD, ItemType.DIAMOND_SWORD, ItemType.NETHERITE_SWORD], weight: 2, minEnchantability: 10 },

  // Tool enchantments
  { id: 'efficiency', name: 'Efficiency', maxLevel: 5, applicableTo: [ItemType.WOODEN_PICKAXE, ItemType.STONE_PICKAXE, ItemType.IRON_PICKAXE, ItemType.DIAMOND_PICKAXE, ItemType.NETHERITE_PICKAXE, ItemType.WOODEN_AXE, ItemType.STONE_AXE, ItemType.IRON_AXE, ItemType.DIAMOND_AXE, ItemType.NETHERITE_AXE, ItemType.WOODEN_SHOVEL, ItemType.STONE_SHOVEL, ItemType.IRON_SHOVEL, ItemType.DIAMOND_SHOVEL, ItemType.NETHERITE_SHOVEL], weight: 10, minEnchantability: 1 },
  { id: 'silk_touch', name: 'Silk Touch', maxLevel: 1, applicableTo: [ItemType.WOODEN_PICKAXE, ItemType.STONE_PICKAXE, ItemType.IRON_PICKAXE, ItemType.DIAMOND_PICKAXE, ItemType.NETHERITE_PICKAXE, ItemType.WOODEN_SHOVEL, ItemType.STONE_SHOVEL, ItemType.IRON_SHOVEL, ItemType.DIAMOND_SHOVEL, ItemType.NETHERITE_SHOVEL], weight: 1, minEnchantability: 15 },
  { id: 'unbreaking', name: 'Unbreaking', maxLevel: 3, applicableTo: [], weight: 5, minEnchantability: 5 }, // all tools/armor
  { id: 'fortune', name: 'Fortune', maxLevel: 3, applicableTo: [ItemType.WOODEN_PICKAXE, ItemType.STONE_PICKAXE, ItemType.IRON_PICKAXE, ItemType.DIAMOND_PICKAXE, ItemType.NETHERITE_PICKAXE, ItemType.WOODEN_SHOVEL, ItemType.STONE_SHOVEL, ItemType.IRON_SHOVEL, ItemType.DIAMOND_SHOVEL, ItemType.NETHERITE_SHOVEL], weight: 2, minEnchantability: 15 },

  // Armor enchantments
  { id: 'protection', name: 'Protection', maxLevel: 4, applicableTo: [], weight: 10, minEnchantability: 1 }, // all armor
  { id: 'fire_protection', name: 'Fire Protection', maxLevel: 4, applicableTo: [], weight: 5, minEnchantability: 5 },
  { id: 'feather_falling', name: 'Feather Falling', maxLevel: 4, applicableTo: [ItemType.LEATHER_BOOTS, ItemType.CHAINMAIL_BOOTS, ItemType.IRON_BOOTS, ItemType.DIAMOND_BOOTS, ItemType.NETHERITE_BOOTS], weight: 5, minEnchantability: 5 },
  { id: 'blast_protection', name: 'Blast Protection', maxLevel: 4, applicableTo: [], weight: 5, minEnchantability: 5 },
  { id: 'projectile_protection', name: 'Projectile Protection', maxLevel: 4, applicableTo: [], weight: 5, minEnchantability: 5 },
  { id: 'respiration', name: 'Respiration', maxLevel: 3, applicableTo: [ItemType.LEATHER_HELMET, ItemType.CHAINMAIL_HELMET, ItemType.IRON_HELMET, ItemType.DIAMOND_HELMET, ItemType.NETHERITE_HELMET], weight: 2, minEnchantability: 10 },
  { id: 'aqua_affinity', name: 'Aqua Affinity', maxLevel: 1, applicableTo: [ItemType.LEATHER_HELMET, ItemType.CHAINMAIL_HELMET, ItemType.IRON_HELMET, ItemType.DIAMOND_HELMET, ItemType.NETHERITE_HELMET], weight: 2, minEnchantability: 5 },
  { id: 'thorns', name: 'Thorns', maxLevel: 3, applicableTo: [], weight: 1, minEnchantability: 20 },
  { id: 'depth_strider', name: 'Depth Strider', maxLevel: 3, applicableTo: [ItemType.LEATHER_BOOTS, ItemType.CHAINMAIL_BOOTS, ItemType.IRON_BOOTS, ItemType.DIAMOND_BOOTS, ItemType.NETHERITE_BOOTS], weight: 2, minEnchantability: 10 },

  // Bow/Crossbow
  { id: 'power', name: 'Power', maxLevel: 5, applicableTo: [ItemType.BOW], weight: 10, minEnchantability: 1 },
  { id: 'punch', name: 'Punch', maxLevel: 2, applicableTo: [ItemType.BOW], weight: 5, minEnchantability: 5 },
  { id: 'flame', name: 'Flame', maxLevel: 1, applicableTo: [ItemType.BOW], weight: 2, minEnchantability: 10 },
  { id: 'infinity', name: 'Infinity', maxLevel: 1, applicableTo: [ItemType.BOW], weight: 1, minEnchantability: 20 },

  // Fishing rod
  { id: 'luck_of_the_sea', name: 'Luck of the Sea', maxLevel: 3, applicableTo: [ItemType.FISHING_ROD], weight: 2, minEnchantability: 10 },
  { id: 'lure', name: 'Lure', maxLevel: 3, applicableTo: [ItemType.FISHING_ROD], weight: 2, minEnchantability: 10 },

  // Trident
  { id: 'loyalty', name: 'Loyalty', maxLevel: 3, applicableTo: [ItemType.TRIDENT], weight: 5, minEnchantability: 5 },
  { id: 'impaling', name: 'Impaling', maxLevel: 5, applicableTo: [ItemType.TRIDENT], weight: 2, minEnchantability: 10 },
  { id: 'riptide', name: 'Riptide', maxLevel: 3, applicableTo: [ItemType.TRIDENT], weight: 2, minEnchantability: 10 },
  { id: 'channeling', name: 'Channeling', maxLevel: 1, applicableTo: [ItemType.TRIDENT], weight: 1, minEnchantability: 20 },

  // Crossbow
  { id: 'multishot', name: 'Multishot', maxLevel: 1, applicableTo: [ItemType.CROSSBOW], weight: 1, minEnchantability: 20 },
  { id: 'quick_charge', name: 'Quick Charge', maxLevel: 3, applicableTo: [ItemType.CROSSBOW], weight: 2, minEnchantability: 10 },
  { id: 'piercing', name: 'Piercing', maxLevel: 4, applicableTo: [ItemType.CROSSBOW], weight: 2, minEnchantability: 10 },

  // Other
  { id: 'mending', name: 'Mending', maxLevel: 1, applicableTo: [], weight: 2, minEnchantability: 30 },
  { id: 'curse_of_binding', name: 'Curse of Binding', maxLevel: 1, applicableTo: [], weight: 1, minEnchantability: 25 },
  { id: 'curse_of_vanishing', name: 'Curse of Vanishing', maxLevel: 1, applicableTo: [], weight: 1, minEnchantability: 25 },
];

/** Get enchantments applicable to an item type */
export function getApplicableEnchantments(itemType: number): Enchantment[] {
  return ENCHANTMENTS.filter(e => e.applicableTo.length === 0 || e.applicableTo.includes(itemType));
}

/** Enchantment slot result */
export interface EnchantmentOption {
  enchantment: Enchantment;
  level: number;
}

/** Generate 3 enchantment options for the enchanting table */
export function generateEnchantmentOptions(
  itemType: number,
  enchantability: number,
  bookshelves: number,
  xpLevel: number,
  lapis: number
): EnchantmentOption[] {
  const applicable = getApplicableEnchantments(itemType);
  if (applicable.length === 0) return [];

  const options: EnchantmentOption[] = [];
  const used = new Set<string>();

  for (let i = 0; i < 3; i++) {
    // Base enchantment level calculation (simplified from Minecraft)
    const baseLevel = 1 + Math.floor(bookshelves / 2) + Math.floor(Math.random() * (enchantability / 4 + 1));
    const level = Math.min(Math.max(baseLevel, 1), 30);

    // Filter enchantments by level requirement and availability
    const candidates = applicable.filter(e => {
      if (used.has(e.id)) return false;
      if (e.minEnchantability > level) return false;
      return true;
    });

    if (candidates.length === 0) break;

    // Weighted random selection
    const totalWeight = candidates.reduce((sum, e) => sum + e.weight, 0);
    let roll = Math.random() * totalWeight;
    let selected: Enchantment | null = null;
    for (const e of candidates) {
      roll -= e.weight;
      if (roll <= 0) { selected = e; break; }
    }
    if (!selected) selected = candidates[0];

    const finalLevel = Math.min(selected.maxLevel, Math.max(1, Math.floor(level / 7) + Math.floor(Math.random() * 3)));
    options.push({ enchantment: selected, level: finalLevel });
    used.add(selected.id);
  }

  return options;
}

/** Calculate XP cost for an enchantment option */
export function calculateXPCost(option: EnchantmentOption, bookshelves: number): number {
  const baseCost = option.enchantment.minEnchantability * option.level;
  const bookshelfBonus = bookshelves * 0.5;
  return Math.ceil(baseCost + bookshelfBonus);
}

/** Check if player can afford enchantment (XP + lapis) */
export function canEnchant(xpLevel: number, lapisCount: number, option: EnchantmentOption, bookshelves: number): boolean {
  const cost = calculateXPCost(option, bookshelves);
  return xpLevel >= cost && lapisCount >= option.level;
}

/** Apply enchantment to an item stack */
export function applyEnchantment(stack: ItemStack, option: EnchantmentOption): ItemStack {
  const newStack = { ...stack };
  if (!newStack.nbt) newStack.nbt = {};
  const enchants = (newStack.nbt.enchants as EnchantmentOption[]) || [];
  // Remove existing same enchantment
  const filtered = enchants.filter(e => e.enchantment.id !== option.enchantment.id);
  filtered.push(option);
  newStack.nbt.enchants = filtered;
  return newStack;
}

/** Get item enchantability based on material */
export function getItemEnchantability(itemType: number): number {
  // Simplified enchantability values (higher = better enchantments)
  if (itemType >= ItemType.WOODEN_PICKAXE && itemType <= ItemType.NETHERITE_SWORD) {
    const material = (itemType - ItemType.WOODEN_PICKAXE) % 5;
    const base = [15, 5, 14, 10, 15]; // wood, stone, iron, diamond, netherite
    return base[material];
  }
  if (itemType >= ItemType.LEATHER_HELMET && itemType <= ItemType.NETHERITE_BOOTS) {
    const material = Math.floor((itemType - ItemType.LEATHER_HELMET) / 4);
    const base = [15, 12, 9, 10, 15]; // leather, chainmail, iron, diamond, netherite
    return base[material];
  }
  if (itemType === ItemType.BOW) return 1;
  if (itemType === ItemType.CROSSBOW) return 1;
  if (itemType === ItemType.FISHING_ROD) return 1;
  if (itemType === ItemType.TRIDENT) return 1;
  if (itemType === ItemType.SHIELD) return 1;
  return 0;
}

/** Count bookshelves around enchanting table (simplified: check 5x5x2 area) */
export function countBookshelves(world: any, x: number, y: number, z: number): number {
  let count = 0;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dy = 0; dy <= 1; dy++) {
        if (world.getBlock(x + dx, y + dy, z + dz) === 43) { // BOOKSHELF = 43
          count++;
        }
      }
    }
  }
  return Math.min(count, 15); // Cap at 15
}
