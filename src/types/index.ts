/** Block types in the game */
export enum BlockType {
  AIR = 0,
  GRASS = 1,
  DIRT = 2,
  STONE = 3,
  COBBLESTONE = 4,
  WOOD_PLANKS = 5,
  WOOD_LOG = 6,
  LEAVES = 7,
  SAND = 8,
  WATER = 9,
  BEDROCK = 10,
  COAL_ORE = 11,
  IRON_ORE = 12,
  GOLD_ORE = 13,
  DIAMOND_ORE = 14,
  CRAFTING_TABLE = 15,
  FURNACE = 16,
  CHEST = 17,
  TORCH = 18,
  REDSTONE_ORE = 19,
  REDSTONE_BLOCK = 20,
  REDSTONE_WIRE = 21,
  REPEATER = 22,
  COMPARATOR = 23,
  PISTON = 24,
  STICKY_PISTON = 25,
  OBSERVER = 26,
  DISPENSER = 27,
  DROPPER = 28,
  HOPPER = 29,
  RAIL = 30,
  POWERED_RAIL = 31,
  DETECTOR_RAIL = 32,
  LEVER = 33,
  BUTTON = 34,
  PRESSURE_PLATE = 35,
  TRIPWIRE_HOOK = 36,
  TRIPWIRE = 37,
  STRING = 38,
  GLASS = 39,
  GLOWSTONE = 40,
  SEA_LANTERN = 41,
  TNT = 42,
  BOOKSHELF = 43,
  ENCHANTING_TABLE = 44,
  ANVIL = 45,
  BREWING_STAND = 46,
  CAULDRON = 47,
  END_PORTAL_FRAME = 48,
  END_PORTAL = 49,
  END_STONE = 50,
  NETHERRACK = 51,
  SOUL_SAND = 52,
  QUARTZ_ORE = 53,
  QUARTZ_BLOCK = 54,
  // Additional blocks for crafting
  OBSIDIAN = 55,
  LADDER = 56,
  FENCE = 57,
  FENCE_GATE = 58,
  OAK_DOOR = 59,
  TRAPDOOR = 60,
  PRESSURE_PLATE_WOOD = 61,
  REDSTONE_TORCH = 62,
  BOWL = 63,
  MUSHROOM_STEW = 64,
  BREAD = 65,
  CAKE = 66,
  COOKIE = 67,
  GOLDEN_APPLE = 68,
  ENCHANTED_GOLDEN_APPLE = 69,
  BEACON = 70,
  REDSTONE_LAMP = 71,
  DAYLIGHT_SENSOR = 72,
  TRAPPED_CHEST = 73,
  NOTE_BLOCK = 74,
  JUKEBOX = 75,
  ENDER_CHEST = 76,
  GLASS_PANE = 77,
  IRON_BARS = 78,
  STONE_BRICKS = 79,
  BRICKS = 80,
  NETHER_BRICKS = 81,
  SANDSTONE = 82,
  RED_SANDSTONE = 83,
  PRISMARINE = 84,
  DARK_PRISMARINE = 85,
  HAY_BLOCK = 86,
  COAL_BLOCK = 87,
  IRON_BLOCK = 88,
  GOLD_BLOCK = 89,
  DIAMOND_BLOCK = 90,
  EMERALD_BLOCK = 91,
  NETHERITE_BLOCK = 92,
  RED_NETHER_BRICKS = 93,
  PURPUR_BLOCK = 94,
  END_STONE_BRICKS = 95,
  RED_SAND = 96,
  LAVA = 97,
  NETHER_PORTAL = 98,
  GRAVEL = 99,
  // Slice 1.4 additions. Block ids live above the ItemType range (100-549) so
  // the shared ItemStack.type space stays unambiguous; chunk storage is a
  // Uint16Array and the save sanitizers accept up to 0xffff.
  BED = 550,
}

/** Block properties */
export interface BlockDefinition {
  id: BlockType;
  name: string;
  transparent: boolean;
  solid: boolean;
  hardness: number; // 0 = instant break, higher = slower
  blastResistance: number;
  luminosity: number; // 0-15
  textureTop: number; // texture atlas index
  textureBottom: number;
  textureSide: number;
  isFlammable: boolean;
  burnTime: number; // for fuel
  stackSize: number;
  toolType?: 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword' | 'hand';
  toolLevel?: number; // 0=hand, 1=wood, 2=stone, 3=iron, 4=diamond, 5=netherite
  /** Non-solid blocks that can still be placed by hand (slice 1.5: ladders attach to walls). */
  placeableNonSolid?: boolean;
  drops?: { item: BlockType | ItemType; count: number; countMax?: number; chance: number; group?: number }[];
  onRightClick?: (world: World, x: number, y: number, z: number) => void;
  onUpdate?: (world: World, x: number, y: number, z: number) => void;
  conductsRedstone?: boolean;
  redstonePower?: number;
}

/** Face directions for block rendering */
export enum FaceDirection {
  TOP = 0,
  BOTTOM = 1,
  NORTH = 2, // -Z
  SOUTH = 3, // +Z
  WEST = 4, // -X
  EAST = 5, // +X
}

/** Face data for rendering */
export const FACE_DATA: Record<FaceDirection, { normal: [number, number, number]; uvs: [number, number][]; vertices: number[] }> = {
  [FaceDirection.TOP]: {
    normal: [0, 1, 0],
    uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
    vertices: [0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1],
  },
  [FaceDirection.BOTTOM]: {
    normal: [0, -1, 0],
    uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
    vertices: [0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0],
  },
  [FaceDirection.NORTH]: {
    normal: [0, 0, -1],
    uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
    vertices: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
  },
  [FaceDirection.SOUTH]: {
    normal: [0, 0, 1],
    uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
    vertices: [1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1],
  },
  [FaceDirection.WEST]: {
    normal: [-1, 0, 0],
    uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
    vertices: [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 1],
  },
  [FaceDirection.EAST]: {
    normal: [1, 0, 0],
    uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
    vertices: [1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0],
  },
};

/** Chunk dimensions */
export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 256;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;

/** World position */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Chunk position */
export interface ChunkPos {
  x: number;
  z: number;
}

/** Bubble units of breath a player starts with (slice 1.6: swimming/drowning). */
export const MAX_OXYGEN = 10;

/** Player state */
export interface PlayerState {
  position: Vec3;
  velocity: Vec3;
  rotation: Vec3; // pitch, yaw, roll
  health: number;
  maxHealth: number;
  hunger: number;
  maxHunger: number;
  saturation: number;
  /** Breath remaining (0..MAX_OXYGEN); drains underwater, causes drowning at 0. */
  oxygen: number;
  experience: number;
  level: number;
  gamemode: GameMode;
  selectedSlot: number;
  inventory: Inventory;
  /** Equipped armor [helmet, chestplate, leggings, boots]. */
  armor: (ItemStack | null)[];
  isGrounded: boolean;
  isSprinting: boolean;
  isSneaking: boolean;
  isFlying: boolean;
  flySpeed: number;
  walkSpeed: number;
}

/** Game modes */
export enum GameMode {
  SURVIVAL = 0,
  CREATIVE = 1,
  ADVENTURE = 2,
  SPECTATOR = 3,
}

/** Inventory slot */
export interface ItemStack {
  type: BlockType | ItemType;
  count: number;
  damage?: number; // for tools
  nbt?: Record<string, unknown>; // enchantments, custom data
}

/** Inventory */
export interface Inventory {
  slots: (ItemStack | null)[];
  size: number;
}

/** Item types (non-block items) */
export enum ItemType {
  // Tools
  WOODEN_PICKAXE = 100,
  STONE_PICKAXE = 101,
  IRON_PICKAXE = 102,
  DIAMOND_PICKAXE = 103,
  NETHERITE_PICKAXE = 104,
  WOODEN_AXE = 105,
  STONE_AXE = 106,
  IRON_AXE = 107,
  DIAMOND_AXE = 108,
  NETHERITE_AXE = 109,
  WOODEN_SHOVEL = 110,
  STONE_SHOVEL = 111,
  IRON_SHOVEL = 112,
  DIAMOND_SHOVEL = 113,
  NETHERITE_SHOVEL = 114,
  WOODEN_HOE = 115,
  STONE_HOE = 116,
  IRON_HOE = 117,
  DIAMOND_HOE = 118,
  NETHERITE_HOE = 119,
  WOODEN_SWORD = 120,
  STONE_SWORD = 121,
  IRON_SWORD = 122,
  DIAMOND_SWORD = 123,
  NETHERITE_SWORD = 124,
  SHEARS = 125,
  FISHING_ROD = 126,
  FLINT_AND_STEEL = 127,
  SHIELD = 128,
  BOW = 129,
  CROSSBOW = 130,
  TRIDENT = 131,
  // Materials
  STICK = 200,
  COAL = 201,
  CHARCOAL = 202,
  IRON_INGOT = 203,
  GOLD_INGOT = 204,
  DIAMOND = 205,
  EMERALD = 206,
  NETHERITE_INGOT = 207,
  NETHERITE_SCRAP = 208,
  ANCIENT_DEBRIS = 209,
  REDSTONE = 210,
  LAPIS_LAZULI = 211,
  QUARTZ = 212,
  STRING = 213,
  FEATHER = 214,
  GUNPOWDER = 215,
  BLAZE_ROD = 216,
  BLAZE_POWDER = 217,
  ENDER_PEARL = 218,
  EYE_OF_ENDER = 219,
  SLIME_BALL = 220,
  MAGMA_CREAM = 221,
  GHAST_TEAR = 222,
  LEATHER = 223,
  RABBIT_HIDE = 224,
  RABBIT_FOOT = 225,
  // Food
  APPLE = 300,
  GOLDEN_APPLE = 301,
  ENCHANTED_GOLDEN_APPLE = 302,
  BREAD = 303,
  COOKED_BEEF = 304,
  COOKED_CHICKEN = 305,
  COOKED_PORKCHOP = 306,
  COOKED_MUTTON = 307,
  COOKED_RABBIT = 308,
  COOKED_COD = 309,
  COOKED_SALMON = 310,
  CARROT = 311,
  GOLDEN_CARROT = 312,
  // Raw meats (smelt into the cooked foods above) and monster drops.
  RAW_BEEF = 322,
  RAW_PORKCHOP = 323,
  RAW_CHICKEN = 324,
  RAW_MUTTON = 325,
  RAW_RABBIT = 326,
  RAW_COD = 327,
  RAW_SALMON = 328,
  ROTTEN_FLESH = 329,
  BONE = 335,
  POTATO = 313,
  BAKED_POTATO = 314,
  POISONOUS_POTATO = 315,
  BEETROOT = 316,
  BEETROOT_SOUP = 317,
  MUSHROOM_STEW = 318,
  RABBIT_STEW = 319,
  SUSPICIOUS_STEW = 320,
  HONEY_BOTTLE = 321,
  // Seeds/plants
  WHEAT_SEEDS = 330,
  BEETROOT_SEEDS = 331,
  PUMPKIN_SEEDS = 332,
  MELON_SEEDS = 333,
  NETHER_WART = 334,
  // Armor
  LEATHER_HELMET = 400,
  LEATHER_CHESTPLATE = 401,
  LEATHER_LEGGINGS = 402,
  LEATHER_BOOTS = 403,
  CHAINMAIL_HELMET = 404,
  CHAINMAIL_CHESTPLATE = 405,
  CHAINMAIL_LEGGINGS = 406,
  CHAINMAIL_BOOTS = 407,
  IRON_HELMET = 408,
  IRON_CHESTPLATE = 409,
  IRON_LEGGINGS = 410,
  IRON_BOOTS = 411,
  GOLD_HELMET = 412,
  GOLD_CHESTPLATE = 413,
  GOLD_LEGGINGS = 414,
  GOLD_BOOTS = 415,
  DIAMOND_HELMET = 416,
  DIAMOND_CHESTPLATE = 417,
  DIAMOND_LEGGINGS = 418,
  DIAMOND_BOOTS = 419,
  NETHERITE_HELMET = 420,
  NETHERITE_CHESTPLATE = 421,
  NETHERITE_LEGGINGS = 422,
  NETHERITE_BOOTS = 423,
  TURTLE_SHELL = 424,
  // Misc
  BOOK = 500,
  BOOK_AND_QUILL = 501,
  WRITTEN_BOOK = 502,
  MAP = 503,
  COMPASS = 504,
  CLOCK = 505,
  BUCKET = 506,
  WATER_BUCKET = 507,
  LAVA_BUCKET = 508,
  MINECART = 509,
  CHEST_MINECART = 510,
  FURNACE_MINECART = 511,
  TNT_MINECART = 512,
  HOPPER_MINECART = 513,
  BOAT = 514,
  SADDLE = 515,
  NAME_TAG = 516,
  LEAD = 517,
  COMMAND_BLOCK = 518,
  STRUCTURE_BLOCK = 519,
  BARRIER = 520,
  DEBUG_STICK = 521,
  KNOWLEDGE_BOOK = 522,
  // Additional items for crafting
  RED_MUSHROOM = 523,
  BROWN_MUSHROOM = 524,
  MILK_BUCKET = 525,
  SUGAR = 526,
  EGG = 527,
  COCOA_BEANS = 528,
  WHEAT = 529,
  INK_SAC = 530,
  PRISMARINE_SHARD = 531,
  PRISMARINE_CRYSTALS = 532,
  POPPED_CHORUS_FRUIT = 533,
  NETHER_QUARTZ = 534,
  GOLD_BLOCK = 535,
  IRON_BLOCK = 536,
  DIAMOND_BLOCK = 537,
  EMERALD_BLOCK = 538,
  NETHERITE_BLOCK_ITEM = 539,
  NETHER_BRICK = 540,
  BRICK = 541,
  // Missing items for recipes (only those not already defined)
  REDSTONE_TORCH = 542,
  BOWL = 543,
  NETHER_STAR = 544,
  OBSIDIAN = 545,
  WOOD_SLAB = 546,
  FLINT = 547,
  // Raw ore drops (smelt into ingots like vanilla)
  RAW_IRON = 548,
  RAW_GOLD = 549,
  // Slice 1.4: sheep wool (bed crafting material; not placeable this slice)
  WOOL = 551,
  // Note: QUARTZ, MILK_BUCKET, SUGAR, NETHERITE_SCRAP already defined above
}

/** Crafting recipe */
export interface CraftingRecipe {
  id: string;
  pattern: string[]; // 3x3 grid, ' ' for empty
  key: Record<string, BlockType | ItemType>;
  result: ItemStack;
  shaped: boolean; // true for shaped, false for shapeless
}

/** Entity types */
export enum EntityType {
  PLAYER = 0,
  ZOMBIE = 1,
  SKELETON = 2,
  CREEPER = 3,
  SPIDER = 4,
  ENDERMAN = 5,
  COW = 6,
  PIG = 7,
  SHEEP = 8,
  CHICKEN = 9,
  VILLAGER = 10,
  WOLF = 11,
  CAT = 12,
  HORSE = 13,
  LLAMA = 14,
  PARROT = 15,
  BEE = 16,
  FOX = 17,
  PANDA = 18,
  POLAR_BEAR = 19,
  DOLPHIN = 20,
  TURTLE = 21,
  PHANTOM = 22,
  RAVAGER = 23,
  PILLAGER = 24,
  VINDICATOR = 25,
  EVOKER = 26,
  WITCH = 27,
  WITHER_SKELETON = 28,
  BLAZE = 29,
  MAGMA_CUBE = 30,
  SLIME = 31,
  GHAST = 32,
  ENDER_DRAGON = 33,
  WITHER = 34,
  SHULKER = 35,
  ITEM = 100,
  EXPERIENCE_ORB = 101,
  ARROW = 102,
  FIREWORK = 103,
  TNT_ENTITY = 104,
  FALLING_BLOCK = 105,
  MINECART = 106,
  BOAT = 107,
}

/** Entity state */
export interface Entity {
  id: number;
  type: EntityType;
  position: Vec3;
  velocity: Vec3;
  rotation: Vec3;
  health: number;
  maxHealth: number;
  onGround: boolean;
  age: number; // ticks alive
  data: Record<string, unknown>;
}

/** Biome types */
export enum BiomeType {
  PLAINS = 0,
  FOREST = 1,
  TAIGA = 2,
  SWAMP = 3,
  DESERT = 4,
  SAVANNA = 5,
  JUNGLE = 6,
  BADLANDS = 7,
  SNOWY_TUNDRA = 8,
  SNOWY_TAIGA = 9,
  MOUNTAINS = 10,
  MUSHROOM_FIELDS = 11,
  OCEAN = 12,
  DEEP_OCEAN = 13,
  RIVER = 14,
  BEACH = 15,
  NETHER_WASTES = 16,
  SOUL_SAND_VALLEY = 17,
  CRIMSON_FOREST = 18,
  WARPED_FOREST = 19,
  BASALT_DELTAS = 20,
  THE_END = 21,
  SMALL_END_ISLANDS = 22,
  END_MIDLANDS = 23,
  END_HIGHLANDS = 24,
  END_BARRENS = 25,
}

/** World interface (minimal for type references) */
export interface World {
  getBlock(x: number, y: number, z: number): BlockType;
  setBlock(x: number, y: number, z: number, type: BlockType): boolean;
  getBlockEntity(x: number, y: number, z: number): BlockEntity | null;
  setBlockEntity(x: number, y: number, z: number, entity: BlockEntity): void;
  getBiome(x: number, z: number): BiomeType;
  getLightLevel(x: number, y: number, z: number): number;
  getSkyLight(x: number, y: number, z: number): number;
  getBlockLight(x: number, y: number, z: number): number;
}

/** Block entity for complex blocks (chests, furnaces, etc.) */
export interface BlockEntity {
  type: BlockType;
  x: number;
  y: number;
  z: number;
  data: Record<string, unknown>;
}

/** Redstone component */
export interface RedstoneComponent {
  power: number; // 0-15
  canProvidePower: boolean;
  canReceivePower: boolean;
  strongPower: boolean; // powers the block it's attached to
  weakPower: boolean; // powers adjacent blocks
}

/** Weather state */
export interface WeatherState {
  raining: boolean;
  thundering: boolean;
  rainStrength: number; // 0-1
  thunderStrength: number; // 0-1
}

/** Time state */
export interface TimeState {
  timeOfDay: number; // 0-24000 (ticks)
  dayTime: number; // total ticks
  moonPhase: number; // 0-7
}

/** Game settings */
export interface GameSettings {
  renderDistance: number; // chunks
  fov: number;
  sensitivity: number;
  invertedMouse: boolean;
  autoJump: boolean;
  viewBobbing: boolean;
  particles: 'minimal' | 'decreased' | 'all';
  graphics: 'fast' | 'fancy';
  smoothLighting: boolean;
  clouds: boolean;
  entityShadows: boolean;
  fovEffectScale: number;
  showSubtitles: boolean;
  language: string;
}