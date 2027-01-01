import { BlockType, ItemType } from '../types';

const BLOCK_ICON_TEXTURES: Partial<Record<BlockType, string>> = {
  [BlockType.GRASS]: 'block/grass_block_top',
  [BlockType.WOOD_PLANKS]: 'block/oak_planks',
  [BlockType.WOOD_LOG]: 'block/oak_log',
  [BlockType.LEAVES]: 'block/oak_leaves',
  [BlockType.WATER]: 'item/water_bucket',
  [BlockType.CRAFTING_TABLE]: 'block/crafting_table_front',
  [BlockType.FURNACE]: 'block/furnace_front',
  [BlockType.CHEST]: 'entity/chest/normal',
  [BlockType.REDSTONE_WIRE]: 'block/redstone_dust_dot',
  [BlockType.PISTON]: 'block/piston_top',
  [BlockType.STICKY_PISTON]: 'block/piston_top_sticky',
  [BlockType.OBSERVER]: 'block/observer_front',
  [BlockType.DISPENSER]: 'block/dispenser_front',
  [BlockType.DROPPER]: 'block/dropper_front',
  [BlockType.HOPPER]: 'block/hopper_outside',
  [BlockType.BUTTON]: 'block/stone',
  [BlockType.PRESSURE_PLATE]: 'block/stone',
  [BlockType.STRING]: 'block/cobweb',
  [BlockType.TNT]: 'block/tnt_side',
  [BlockType.ENCHANTING_TABLE]: 'block/enchanting_table_side',
  [BlockType.CAULDRON]: 'block/cauldron_side',
  [BlockType.END_PORTAL_FRAME]: 'block/end_portal_frame_top',
  [BlockType.END_PORTAL]: 'entity/end_portal/end_portal',
  [BlockType.QUARTZ_ORE]: 'block/nether_quartz_ore',
  [BlockType.QUARTZ_BLOCK]: 'block/quartz_block_side',
  [BlockType.FENCE]: 'block/oak_planks',
  [BlockType.FENCE_GATE]: 'block/oak_planks',
  [BlockType.OAK_DOOR]: 'block/oak_door_bottom',
  [BlockType.TRAPDOOR]: 'block/oak_trapdoor',
  [BlockType.PRESSURE_PLATE_WOOD]: 'block/oak_planks',
  [BlockType.MUSHROOM_STEW]: 'item/mushroom_stew',
  [BlockType.BOWL]: 'item/bowl',
  [BlockType.BREAD]: 'item/bread',
  [BlockType.CAKE]: 'item/cake',
  [BlockType.COOKIE]: 'item/cookie',
  [BlockType.GOLDEN_APPLE]: 'item/golden_apple',
  [BlockType.ENCHANTED_GOLDEN_APPLE]: 'item/golden_apple',
  [BlockType.DAYLIGHT_SENSOR]: 'block/daylight_detector_top',
  [BlockType.TRAPPED_CHEST]: 'entity/chest/normal',
  [BlockType.JUKEBOX]: 'block/jukebox_side',
  [BlockType.ENDER_CHEST]: 'block/obsidian',
  [BlockType.GLASS_PANE]: 'block/glass',
  [BlockType.HAY_BLOCK]: 'block/hay_block_side',
  [BlockType.LAVA]: 'item/lava_bucket',
};

const ITEM_ICON_TEXTURES: Partial<Record<ItemType, string>> = {
  [ItemType.CROSSBOW]: 'item/crossbow_standby',
  [ItemType.ANCIENT_DEBRIS]: 'block/ancient_debris_side',
  [ItemType.EYE_OF_ENDER]: 'item/ender_eye',
  [ItemType.ENCHANTED_GOLDEN_APPLE]: 'item/golden_apple',
  [ItemType.RAW_BEEF]: 'item/beef',
  [ItemType.RAW_PORKCHOP]: 'item/porkchop',
  [ItemType.RAW_CHICKEN]: 'item/chicken',
  [ItemType.RAW_MUTTON]: 'item/mutton',
  [ItemType.RAW_RABBIT]: 'item/rabbit',
  [ItemType.RAW_COD]: 'item/cod',
  [ItemType.RAW_SALMON]: 'item/salmon',
  [ItemType.GOLD_HELMET]: 'item/golden_helmet',
  [ItemType.GOLD_CHESTPLATE]: 'item/golden_chestplate',
  [ItemType.GOLD_LEGGINGS]: 'item/golden_leggings',
  [ItemType.GOLD_BOOTS]: 'item/golden_boots',
  [ItemType.TURTLE_SHELL]: 'item/turtle_helmet',
  [ItemType.BOOK_AND_QUILL]: 'item/writable_book',
  [ItemType.COMPASS]: 'item/compass_00',
  [ItemType.CLOCK]: 'item/clock_00',
  [ItemType.BOAT]: 'item/oak_boat',
  [ItemType.COMMAND_BLOCK]: 'block/command_block_front',
  [ItemType.STRUCTURE_BLOCK]: 'block/structure_block',
  [ItemType.DEBUG_STICK]: 'item/stick',
  [ItemType.RED_MUSHROOM]: 'block/red_mushroom',
  [ItemType.BROWN_MUSHROOM]: 'block/brown_mushroom',
  [ItemType.NETHER_QUARTZ]: 'item/quartz',
  [ItemType.GOLD_BLOCK]: 'block/gold_block',
  [ItemType.IRON_BLOCK]: 'block/iron_block',
  [ItemType.DIAMOND_BLOCK]: 'block/diamond_block',
  [ItemType.EMERALD_BLOCK]: 'block/emerald_block',
  [ItemType.NETHERITE_BLOCK_ITEM]: 'block/netherite_block',
  [ItemType.REDSTONE_TORCH]: 'block/redstone_torch',
  [ItemType.OBSIDIAN]: 'block/obsidian',
  [ItemType.WOOD_SLAB]: 'block/oak_planks',
};

function getLocalMinecraftIconPath(type: number): string | null {
  if (!import.meta.env?.DEV) return null;
  if (type > BlockType.AIR && type <= BlockType.GRAVEL) {
    const blockName = BlockType[type] as keyof typeof BlockType | undefined;
    return BLOCK_ICON_TEXTURES[type as BlockType] ?? (blockName ? `block/${String(blockName).toLowerCase()}` : null);
  }
  if (type === ItemType.SHIELD) return null;
  const itemName = ItemType[type] as keyof typeof ItemType | undefined;
  return ITEM_ICON_TEXTURES[type as ItemType] ?? (itemName ? `item/${String(itemName).toLowerCase()}` : null);
}

/**
 * Flat colors for inventory/HUD item icons. Kept in one place so the HUD,
 * inventory screen and block-entity screens (furnace/chest) always agree.
 */
const ITEM_COLORS: Record<number, string> = {
  [BlockType.AIR]: 'transparent',
  [BlockType.GRASS]: '#5d9b3b',
  [BlockType.DIRT]: '#8b6b42',
  [BlockType.STONE]: '#7a7a7a',
  [BlockType.COBBLESTONE]: '#6b6b6b',
  [BlockType.WOOD_PLANKS]: '#c19a6b',
  [BlockType.WOOD_LOG]: '#8b5a2b',
  [BlockType.LEAVES]: '#2d6b1e',
  [BlockType.SAND]: '#e8d8a8',
  [BlockType.WATER]: '#3a7bd5',
  [BlockType.BEDROCK]: '#1a1a1a',
  [BlockType.COAL_ORE]: '#3a3a3a',
  [BlockType.IRON_ORE]: '#8b6b4a',
  [BlockType.GOLD_ORE]: '#d4a82a',
  [BlockType.DIAMOND_ORE]: '#3ac8d4',
  [BlockType.REDSTONE_ORE]: '#8b2a2a',
  [BlockType.CRAFTING_TABLE]: '#8b6b42',
  [BlockType.FURNACE]: '#6b5b4a',
  [BlockType.CHEST]: '#8b5a2b',
  [BlockType.TORCH]: '#ffaa00',
  [BlockType.REDSTONE_BLOCK]: '#ff0000',
  [BlockType.REDSTONE_WIRE]: '#b02020',
  [BlockType.REPEATER]: '#9a9a9a',
  [BlockType.COMPARATOR]: '#8a8a9a',
  [BlockType.PISTON]: '#9a8a6a',
  [BlockType.STICKY_PISTON]: '#7a9a5a',
  [BlockType.OBSERVER]: '#6a6a6a',
  [BlockType.DISPENSER]: '#7a7a7a',
  [BlockType.DROPPER]: '#757575',
  [BlockType.HOPPER]: '#5a5a5a',
  [BlockType.RAIL]: '#a8a8a8',
  [BlockType.POWERED_RAIL]: '#c8a03a',
  [BlockType.DETECTOR_RAIL]: '#9a9a8a',
  [BlockType.LEVER]: '#8b6b42',
  [BlockType.BUTTON]: '#9a8a6a',
  [BlockType.PRESSURE_PLATE]: '#9a8a6a',
  [BlockType.TRIPWIRE_HOOK]: '#8b6b42',
  [BlockType.TRIPWIRE]: '#d0d0d0',
  [BlockType.STRING]: '#e0e0e0',
  [BlockType.GLASS]: '#a8d0e8',
  [BlockType.GLOWSTONE]: '#ffff8a',
  [BlockType.SEA_LANTERN]: '#bfe8e0',
  [BlockType.TNT]: '#d42a2a',
  [BlockType.BOOKSHELF]: '#9a7a4a',
  [BlockType.ENCHANTING_TABLE]: '#3a2a5a',
  [BlockType.ANVIL]: '#4a4a4a',
  [BlockType.BREWING_STAND]: '#b8a03a',
  [BlockType.CAULDRON]: '#4a4a4a',
  [BlockType.END_PORTAL_FRAME]: '#3a5a4a',
  [BlockType.END_PORTAL]: '#0a0a1a',
  [BlockType.END_STONE]: '#e8d8c8',
  [BlockType.NETHERRACK]: '#8b3a2a',
  [BlockType.SOUL_SAND]: '#a87a6a',
  [BlockType.QUARTZ_ORE]: '#e8e0d0',
  [BlockType.QUARTZ_BLOCK]: '#f0e0d0',
  [BlockType.OBSIDIAN]: '#1a0a2a',
  [BlockType.LADDER]: '#a07a4a',
  [BlockType.FENCE]: '#b08a5a',
  [BlockType.FENCE_GATE]: '#b08a5a',
  [BlockType.OAK_DOOR]: '#a87b48',
  [BlockType.TRAPDOOR]: '#a87b48',
  [BlockType.PRESSURE_PLATE_WOOD]: '#b08a5a',
  [BlockType.REDSTONE_TORCH]: '#ff3030',
  [BlockType.BOWL]: '#9a7a4a',
  [BlockType.MUSHROOM_STEW]: '#c89a6a',
  [BlockType.BREAD]: '#d4b88a',
  [BlockType.CAKE]: '#e8d0c8',
  [BlockType.COOKIE]: '#c89a5a',
  [BlockType.GOLDEN_APPLE]: '#f0d040',
  [BlockType.ENCHANTED_GOLDEN_APPLE]: '#ffe680',
  [BlockType.BEACON]: '#7ae8e0',
  [BlockType.REDSTONE_LAMP]: '#b07a3a',
  [BlockType.DAYLIGHT_SENSOR]: '#b8b09a',
  [BlockType.TRAPPED_CHEST]: '#8b5a2b',
  [BlockType.NOTE_BLOCK]: '#9a7a4a',
  [BlockType.JUKEBOX]: '#6b4a2b',
  [BlockType.ENDER_CHEST]: '#1a2a3a',
  [BlockType.GLASS_PANE]: '#c8e4f4',
  [BlockType.IRON_BARS]: '#9a9a9a',
  [BlockType.STONE_BRICKS]: '#7a7a7a',
  [BlockType.BRICKS]: '#a45a45',
  [BlockType.NETHER_BRICKS]: '#5a2a2a',
  [BlockType.SANDSTONE]: '#d8c890',
  [BlockType.RED_SANDSTONE]: '#b86a3a',
  [BlockType.PRISMARINE]: '#5a9a8a',
  [BlockType.DARK_PRISMARINE]: '#3a6a5a',
  [BlockType.HAY_BLOCK]: '#d8b83a',
  [BlockType.COAL_BLOCK]: '#2a2a2a',
  [BlockType.IRON_BLOCK]: '#c8c8d8',
  [BlockType.GOLD_BLOCK]: '#f0d040',
  [BlockType.DIAMOND_BLOCK]: '#3ac8d4',
  [BlockType.EMERALD_BLOCK]: '#3ac85a',
  [BlockType.NETHERITE_BLOCK]: '#4a3b3b',
  [BlockType.RED_NETHER_BRICKS]: '#7a2a2a',
  [BlockType.PURPUR_BLOCK]: '#a87aa8',
  [BlockType.END_STONE_BRICKS]: '#d8d0a8',
  [BlockType.RED_SAND]: '#b86a3a',
  [BlockType.LAVA]: '#ff4a0a',
  [BlockType.NETHER_PORTAL]: '#8a2be2',
  [BlockType.GRAVEL]: '#8a8781',
  [ItemType.RAW_IRON]: '#d8af93',
  [ItemType.RAW_GOLD]: '#e8c84a',
  [ItemType.FLINT]: '#3a3a3a',

  [ItemType.SHEARS]: '#c8c8d8',
  [ItemType.FISHING_ROD]: '#8b5a2b',
  [ItemType.FLINT_AND_STEEL]: '#9a9a9a',
  [ItemType.SHIELD]: '#9a7a4a',
  [ItemType.BOW]: '#8b5a2b',
  [ItemType.CROSSBOW]: '#8b6a3a',
  [ItemType.TRIDENT]: '#5ac8c8',

  [ItemType.STICK]: '#8b5a2b',
  [ItemType.COAL]: '#3a3a3a',
  [ItemType.CHARCOAL]: '#2a2a2a',
  [ItemType.IRON_INGOT]: '#c8c8d8',
  [ItemType.GOLD_INGOT]: '#e8c84a',
  [ItemType.DIAMOND]: '#3ac8d4',
  [ItemType.EMERALD]: '#3ac85a',
  [ItemType.NETHERITE_INGOT]: '#4a3b3b',
  [ItemType.NETHERITE_SCRAP]: '#6a4a4a',
  [ItemType.ANCIENT_DEBRIS]: '#6a4a4a',
  [ItemType.REDSTONE]: '#d52f2f',
  [ItemType.LAPIS_LAZULI]: '#2a4ab8',
  [ItemType.QUARTZ]: '#e8e0d0',
  [ItemType.STRING]: '#e0e0e0',
  [ItemType.FEATHER]: '#f0f0f0',
  [ItemType.GUNPOWDER]: '#6a6a6a',
  [ItemType.BLAZE_ROD]: '#e8b83a',
  [ItemType.BLAZE_POWDER]: '#f0d050',
  [ItemType.ENDER_PEARL]: '#2a8a7a',
  [ItemType.EYE_OF_ENDER]: '#4ac8a8',
  [ItemType.SLIME_BALL]: '#8ad85a',
  [ItemType.MAGMA_CREAM]: '#e88a2a',
  [ItemType.GHAST_TEAR]: '#e8e8d8',
  [ItemType.LEATHER]: '#8b4a2a',
  [ItemType.RABBIT_HIDE]: '#b08a6a',
  [ItemType.RABBIT_FOOT]: '#c8a87a',

  [ItemType.APPLE]: '#d83a3a',
  [ItemType.GOLDEN_APPLE]: '#f0d040',
  [ItemType.ENCHANTED_GOLDEN_APPLE]: '#ffe680',
  [ItemType.BREAD]: '#d4b88a',
  [ItemType.COOKED_BEEF]: '#8b3a2a',
  [ItemType.COOKED_CHICKEN]: '#c8905a',
  [ItemType.COOKED_PORKCHOP]: '#b87a5a',
  [ItemType.COOKED_MUTTON]: '#a86a4a',
  [ItemType.COOKED_RABBIT]: '#c8a06a',
  [ItemType.COOKED_COD]: '#c8b89a',
  [ItemType.COOKED_SALMON]: '#d87a5a',
  [ItemType.CARROT]: '#e88a2a',
  [ItemType.GOLDEN_CARROT]: '#f0d040',
  [ItemType.POTATO]: '#d8b86a',
  [ItemType.BAKED_POTATO]: '#c89a4a',
  [ItemType.POISONOUS_POTATO]: '#8ab83a',
  [ItemType.BEETROOT]: '#8a2a3a',
  [ItemType.BEETROOT_SOUP]: '#a83a4a',
  [ItemType.MUSHROOM_STEW]: '#c89a6a',
  [ItemType.RABBIT_STEW]: '#b87a4a',
  [ItemType.SUSPICIOUS_STEW]: '#9a8a5a',
  [ItemType.HONEY_BOTTLE]: '#e8a83a',

  [ItemType.WHEAT_SEEDS]: '#8ab84a',
  [ItemType.RAW_BEEF]: '#c85a5a',
  [ItemType.RAW_PORKCHOP]: '#e88a8a',
  [ItemType.RAW_CHICKEN]: '#e8c0a8',
  [ItemType.RAW_MUTTON]: '#c85a4a',
  [ItemType.RAW_RABBIT]: '#d8a08a',
  [ItemType.RAW_COD]: '#b8b8a8',
  [ItemType.RAW_SALMON]: '#e8886a',
  [ItemType.ROTTEN_FLESH]: '#8a5a3a',
  [ItemType.BONE]: '#e8e4d4',
  [ItemType.BEETROOT_SEEDS]: '#8a4a3a',
  [ItemType.PUMPKIN_SEEDS]: '#d8c88a',
  [ItemType.MELON_SEEDS]: '#4a3a2a',
  [ItemType.NETHER_WART]: '#8a2a4a',

  [ItemType.TURTLE_SHELL]: '#3a8b4a',

  [ItemType.BOOK]: '#8b5a2b',
  [ItemType.BOOK_AND_QUILL]: '#7a4a2b',
  [ItemType.WRITTEN_BOOK]: '#9a6a3a',
  [ItemType.MAP]: '#d8c89a',
  [ItemType.COMPASS]: '#a0a0a0',
  [ItemType.CLOCK]: '#d8c84a',
  [ItemType.BUCKET]: '#888888',
  [ItemType.WATER_BUCKET]: '#3a7bd5',
  [ItemType.LAVA_BUCKET]: '#ff6a00',
  [ItemType.MINECART]: '#6a6a6a',
  [ItemType.CHEST_MINECART]: '#8a6a3a',
  [ItemType.FURNACE_MINECART]: '#6b5b4a',
  [ItemType.TNT_MINECART]: '#d42a2a',
  [ItemType.HOPPER_MINECART]: '#5a5a5a',
  [ItemType.BOAT]: '#a07a4a',
  [ItemType.SADDLE]: '#8b4a2a',
  [ItemType.NAME_TAG]: '#d8c89a',
  [ItemType.LEAD]: '#a87a4a',
  [ItemType.COMMAND_BLOCK]: '#c88a4a',
  [ItemType.STRUCTURE_BLOCK]: '#6a6a8a',
  [ItemType.BARRIER]: '#d42a2a',
  [ItemType.DEBUG_STICK]: '#d84a9a',
  [ItemType.KNOWLEDGE_BOOK]: '#3a8a6a',
  [ItemType.RED_MUSHROOM]: '#c83a3a',
  [ItemType.BROWN_MUSHROOM]: '#9a7a5a',
  [ItemType.MILK_BUCKET]: '#f0f0f0',
  [ItemType.SUGAR]: '#f0f0f0',
  [ItemType.EGG]: '#e8d8b8',
  [ItemType.COCOA_BEANS]: '#6a3a2a',
  [ItemType.WHEAT]: '#d8c84a',
  [ItemType.INK_SAC]: '#2a2a3a',
  [ItemType.PRISMARINE_SHARD]: '#5ac8b8',
  [ItemType.PRISMARINE_CRYSTALS]: '#a8e8d8',
  [ItemType.POPPED_CHORUS_FRUIT]: '#a87aa8',
  [ItemType.NETHER_QUARTZ]: '#e8e0d0',
  [ItemType.GOLD_BLOCK]: '#f0d040',
  [ItemType.IRON_BLOCK]: '#c8c8d8',
  [ItemType.DIAMOND_BLOCK]: '#3ac8d4',
  [ItemType.EMERALD_BLOCK]: '#3ac85a',
  [ItemType.NETHERITE_BLOCK_ITEM]: '#4a3b3b',
  [ItemType.NETHER_BRICK]: '#5a2a2a',
  [ItemType.BRICK]: '#a45a45',
  [ItemType.REDSTONE_TORCH]: '#ff3030',
  [ItemType.BOWL]: '#9a7a4a',
  [ItemType.NETHER_STAR]: '#e8f0ff',
  [ItemType.OBSIDIAN]: '#1a0a2a',
  [ItemType.WOOD_SLAB]: '#b08a5a',
  // Slice 1.4: bed (matches the renderer's red tile) and sheep wool.
  [BlockType.BED]: '#a83232',
  [ItemType.WOOL]: '#e8e8e8',
};

/** Neutral fallback for items without an assigned palette color. */
export const FALLBACK_ICON_COLOR = '#7d7d7d';

/** Wood, stone, iron, diamond, netherite. */
const TOOL_TIER_COLORS = ['#a77b48', '#888888', '#c8c8d8', '#3ac8d4', '#4a3b3b'];

/** Leather, chainmail, iron, gold, diamond, netherite. */
const ARMOR_TIER_COLORS = ['#8b5a2b', '#9a9a9a', '#c8c8d8', '#e8c84a', '#3ac8d4', '#4a3b3b'];

export function getItemIconColor(type: number): string {
  const direct = ITEM_COLORS[type];
  if (direct) return direct;

  // Tools are ordered pickaxe/axe/shovel/hoe/sword by material tier; armor by
  // material set of four pieces. Derive a sensible color for any tier item.
  if (type >= ItemType.WOODEN_PICKAXE && type <= ItemType.NETHERITE_SWORD) {
    return TOOL_TIER_COLORS[(type - ItemType.WOODEN_PICKAXE) % TOOL_TIER_COLORS.length];
  }
  if (type >= ItemType.LEATHER_HELMET && type <= ItemType.NETHERITE_BOOTS) {
    const tier = Math.floor((type - ItemType.LEATHER_HELMET) / 4);
    return ARMOR_TIER_COLORS[Math.min(tier, ARMOR_TIER_COLORS.length - 1)];
  }
  return FALLBACK_ICON_COLOR;
}

function shadeColor(color: string, amount: number): string {
  const hex = color.replace('#', '');
  const r = Math.max(0, Math.min(255, parseInt(hex.slice(0, 2), 16) + amount));
  const g = Math.max(0, Math.min(255, parseInt(hex.slice(2, 4), 16) + amount));
  const b = Math.max(0, Math.min(255, parseInt(hex.slice(4, 6), 16) + amount));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/** Draw a compact original pixel icon from the item's palette color and type. */
export function getItemIcon(type: number, angle: number = 45): string {
  const localTexturePath = getLocalMinecraftIconPath(type);
  if (localTexturePath) return `url("/local-minecraft-textures/${localTexturePath}.png")`;

  const color = getItemIconColor(type);
  if (color === 'transparent') {
    return `linear-gradient(${angle}deg, transparent 0%, transparent 100%)`;
  }
  const dark = shadeColor(color, -52);
  const light = shadeColor(color, 40);
  let art: string;
  if (type > BlockType.AIR && type <= BlockType.GRAVEL) {
    art = `<path d="M2 4 8 1l6 3-6 3z" fill="${light}"/><path d="M2 4v7l6 4V7z" fill="${color}"/><path d="M8 7v8l6-4V4z" fill="${dark}"/><path d="M3 5 7 7v5l-4-2z" fill="${light}" opacity=".2"/>`;
  } else if (type >= ItemType.WOODEN_PICKAXE && type <= ItemType.TRIDENT) {
    art = `<path d="M7 5h2v9H7z" fill="#72512f"/><path d="M3 3h10v2H3z" fill="${dark}"/><path d="M4 2h8v2H4z" fill="${color}"/><path d="M5 1h6v1H5z" fill="${light}"/>`;
  } else if (type >= ItemType.APPLE && type <= ItemType.ROTTEN_FLESH) {
    art = `<path d="M8 4c-4-2-6 1-5 5 1 4 3 6 5 5 2 1 5-1 5-5 1-4-2-7-5-5z" fill="${color}"/><path d="M8 4c0-2 1-3 3-3" fill="none" stroke="#5a4127" stroke-width="2"/><path d="M5 7h2v2H5z" fill="${light}"/>`;
  } else if (type >= ItemType.COAL && type <= ItemType.RABBIT_FOOT) {
    art = `<path d="M8 1 14 5l-2 9H5L2 6z" fill="${dark}"/><path d="M8 2 13 6l-2 7H6L3 6z" fill="${color}"/><path d="m8 2 2 4-2 7-2-7z" fill="${light}" opacity=".7"/>`;
  } else {
    art = `<path d="M3 2h10v12H3z" fill="${dark}"/><path d="M4 3h8v10H4z" fill="${color}"/><path d="M5 4h6v2H5z" fill="${light}"/><path d="M5 8h2v2H5z" fill="${dark}" opacity=".45"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${art}</svg>`;
  return `linear-gradient(${angle}deg, transparent 0%, transparent 100%), url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
