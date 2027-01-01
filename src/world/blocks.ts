import { BlockType, ItemType, BlockDefinition, FaceDirection } from '../types';

export type { BlockDefinition };

/** Texture atlas indices (for a 16x16 texture atlas) */
export const TEXTURES = {
  // Grass
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  // Stone
  STONE: 3,
  COBBLESTONE: 4,
  // Wood
  WOOD_PLANKS: 5,
  WOOD_LOG_TOP: 6,
  WOOD_LOG_SIDE: 7,
  LEAVES: 8,
  // Sand
  SAND: 9,
  // Water
  WATER_STILL: 10,
  WATER_FLOW: 11,
  // Lava
  LAVA_STILL: 12,
  LAVA_FLOW: 13,
  // Bedrock
  BEDROCK: 14,
  // Ores
  COAL_ORE: 15,
  IRON_ORE: 16,
  GOLD_ORE: 17,
  DIAMOND_ORE: 18,
  REDSTONE_ORE: 19,
  QUARTZ_ORE: 20,
  // Crafting/Utility
  CRAFTING_TABLE_TOP: 21,
  CRAFTING_TABLE_SIDE: 22,
  CRAFTING_TABLE_FRONT: 23,
  FURNACE_TOP: 24,
  FURNACE_SIDE: 25,
  FURNACE_FRONT: 26,
  FURNACE_FRONT_ON: 27,
  CHEST_TOP: 28,
  CHEST_SIDE: 29,
  CHEST_FRONT: 30,
  // Redstone
  REDSTONE_BLOCK: 31,
  REDSTONE_WIRE: 32,
  REPEATER_OFF: 33,
  REPEATER_ON: 34,
  COMPARATOR_OFF: 35,
  COMPARATOR_ON: 36,
  PISTON_TOP: 37,
  PISTON_SIDE: 38,
  PISTON_BOTTOM: 39,
  PISTON_INNER: 40,
  OBSERVER_TOP: 41,
  OBSERVER_SIDE: 42,
  OBSERVER_FACE: 43,
  DISPENSER_TOP: 44,
  DISPENSER_SIDE: 45,
  DISPENSER_FRONT: 46,
  DROPPER_TOP: 47,
  DROPPER_SIDE: 48,
  DROPPER_FRONT: 49,
  HOPPER_TOP: 50,
  HOPPER_SIDE: 51,
  HOPPER_BOTTOM: 52,
  // Rails
  RAIL: 53,
  POWERED_RAIL_OFF: 54,
  POWERED_RAIL_ON: 55,
  DETECTOR_RAIL: 56,
  // Switches
  LEVER: 57,
  BUTTON: 58,
  PRESSURE_PLATE_STONE: 59,
  PRESSURE_PLATE_WOOD: 60,
  TRIPWIRE_HOOK: 61,
  TRIPWIRE: 62,
  STRING: 63,
  // Decorative
  GLASS: 64,
  GLOWSTONE: 65,
  SEA_LANTERN: 66,
  TNT_TOP: 67,
  TNT_SIDE: 68,
  TNT_BOTTOM: 69,
  BOOKSHELF: 70,
  ENCHANTING_TABLE_TOP: 71,
  ENCHANTING_TABLE_SIDE: 72,
  ENCHANTING_TABLE_BOTTOM: 73,
  ANVIL_TOP: 74,
  ANVIL_SIDE: 75,
  BREWING_STAND: 76,
  CAULDRON: 77,
  END_PORTAL_FRAME: 78,
  END_PORTAL: 79,
  END_STONE: 80,
  NETHERRACK: 81,
  SOUL_SAND: 82,
  QUARTZ_BLOCK: 83,
  NETHER_PORTAL: 84,
  GRAVEL: 85,
  OBSIDIAN: 86,
  // Slice 1.4: bed (atlas tiles 91-93; 87-90 are reserved special tiles)
  BED_TOP: 91,
  BED_SIDE: 92,
  BED_BOTTOM: 93,
  // Slice 1.5: door + ladder
  OAK_DOOR_SIDE: 94,
  OAK_DOOR_TOP: 95,
  LADDER: 96,
  // Missing texture
  MISSING: 255,
} as const;

/** Block definitions registry */
export const BLOCK_DEFINITIONS: Map<BlockType, BlockDefinition> = new Map();

function registerBlock(def: BlockDefinition): void {
  BLOCK_DEFINITIONS.set(def.id, def);
}

// AIR
registerBlock({
  id: BlockType.AIR,
  name: 'Air',
  transparent: true,
  solid: false,
  hardness: 0,
  blastResistance: 0,
  luminosity: 0,
  textureTop: TEXTURES.MISSING,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 0,
});

// GRASS BLOCK
registerBlock({
  id: BlockType.GRASS,
  name: 'Grass Block',
  transparent: false,
  solid: true,
  hardness: 0.6,
  blastResistance: 0.6,
  luminosity: 0,
  textureTop: TEXTURES.GRASS_TOP,
  textureBottom: TEXTURES.DIRT,
  textureSide: TEXTURES.GRASS_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'shovel',
  toolLevel: 0,
  drops: [{ item: BlockType.DIRT, count: 1, chance: 1 }],
});

// DIRT
registerBlock({
  id: BlockType.DIRT,
  name: 'Dirt',
  transparent: false,
  solid: true,
  hardness: 0.5,
  blastResistance: 0.5,
  luminosity: 0,
  textureTop: TEXTURES.DIRT,
  textureBottom: TEXTURES.DIRT,
  textureSide: TEXTURES.DIRT,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'shovel',
  toolLevel: 0,
});

// STONE
registerBlock({
  id: BlockType.STONE,
  name: 'Stone',
  transparent: false,
  solid: true,
  hardness: 1.5,
  blastResistance: 6,
  luminosity: 0,
  textureTop: TEXTURES.STONE,
  textureBottom: TEXTURES.STONE,
  textureSide: TEXTURES.STONE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  drops: [{ item: BlockType.COBBLESTONE, count: 1, chance: 1 }],
});

// COBBLESTONE
registerBlock({
  id: BlockType.COBBLESTONE,
  name: 'Cobblestone',
  transparent: false,
  solid: true,
  hardness: 2,
  blastResistance: 6,
  luminosity: 0,
  textureTop: TEXTURES.COBBLESTONE,
  textureBottom: TEXTURES.COBBLESTONE,
  textureSide: TEXTURES.COBBLESTONE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
});

// WOOD PLANKS
registerBlock({
  id: BlockType.WOOD_PLANKS,
  name: 'Oak Planks',
  transparent: false,
  solid: true,
  hardness: 2,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.WOOD_PLANKS,
  textureBottom: TEXTURES.WOOD_PLANKS,
  textureSide: TEXTURES.WOOD_PLANKS,
  isFlammable: true,
  burnTime: 300,
  stackSize: 64,
  toolType: 'axe',
  toolLevel: 0,
});

// WOOD LOG
registerBlock({
  id: BlockType.WOOD_LOG,
  name: 'Oak Log',
  transparent: false,
  solid: true,
  hardness: 2,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.WOOD_LOG_TOP,
  textureBottom: TEXTURES.WOOD_LOG_TOP,
  textureSide: TEXTURES.WOOD_LOG_SIDE,
  isFlammable: true,
  burnTime: 300,
  stackSize: 64,
  toolType: 'axe',
  toolLevel: 0,
});

// LEAVES
registerBlock({
  id: BlockType.LEAVES,
  name: 'Oak Leaves',
  transparent: true,
  solid: false,
  hardness: 0.2,
  blastResistance: 0.2,
  luminosity: 0,
  textureTop: TEXTURES.LEAVES,
  textureBottom: TEXTURES.LEAVES,
  textureSide: TEXTURES.LEAVES,
  isFlammable: true,
  burnTime: 60,
  stackSize: 64,
  toolType: 'hoe',
  toolLevel: 0,
  drops: [
    { item: BlockType.LEAVES, count: 1, chance: 0.05 }, // sapling
    { item: ItemType.STICK, count: 1, chance: 0.02 },
  ],
});

// SAND
registerBlock({
  id: BlockType.SAND,
  name: 'Sand',
  transparent: false,
  solid: true,
  hardness: 0.5,
  blastResistance: 0.5,
  luminosity: 0,
  textureTop: TEXTURES.SAND,
  textureBottom: TEXTURES.SAND,
  textureSide: TEXTURES.SAND,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'shovel',
  toolLevel: 0,
  onUpdate: (world, x, y, z) => {
    // Falling sand logic would go here
  },
});

// WATER
registerBlock({
  id: BlockType.WATER,
  name: 'Water',
  transparent: true,
  solid: false,
  hardness: 100, // unbreakable
  blastResistance: 100,
  luminosity: 0,
  textureTop: TEXTURES.WATER_STILL,
  textureBottom: TEXTURES.WATER_STILL,
  textureSide: TEXTURES.WATER_STILL,
  isFlammable: false,
  burnTime: 0,
  stackSize: 0,
  toolType: 'hand',
  toolLevel: 0,
  onUpdate: (world, x, y, z) => {
    // Water poured next to lava turns the lava into obsidian.
    const neighbors = [
      [x + 1, y, z], [x - 1, y, z],
      [x, y + 1, z], [x, y - 1, z],
      [x, y, z + 1], [x, y, z - 1],
    ];
    for (const [nx, ny, nz] of neighbors) {
      if (world.getBlock(nx, ny, nz) === BlockType.LAVA) {
        world.setBlock(nx, ny, nz, BlockType.OBSIDIAN);
        return;
      }
    }
  },
});

// LAVA
registerBlock({
  id: BlockType.LAVA,
  name: 'Lava',
  transparent: true,
  solid: false,
  hardness: 100,
  blastResistance: 100,
  luminosity: 15,
  textureTop: TEXTURES.LAVA_STILL,
  textureBottom: TEXTURES.LAVA_STILL,
  textureSide: TEXTURES.LAVA_STILL,
  isFlammable: false,
  burnTime: 0,
  stackSize: 0,
  toolType: 'hand',
  toolLevel: 0,
  onUpdate: (world, x, y, z) => {
    const neighbors = [
      [x + 1, y, z], [x - 1, y, z],
      [x, y + 1, z], [x, y - 1, z],
      [x, y, z + 1], [x, y, z - 1],
    ];
    for (const [nx, ny, nz] of neighbors) {
      if (world.getBlock(nx, ny, nz) === BlockType.WATER) {
        world.setBlock(x, y, z, BlockType.OBSIDIAN);
        return;
      }
    }
  },
});

// BEDROCK
registerBlock({
  id: BlockType.BEDROCK,
  name: 'Bedrock',
  transparent: false,
  solid: true,
  hardness: -1, // unbreakable
  blastResistance: 3600000,
  luminosity: 0,
  textureTop: TEXTURES.BEDROCK,
  textureBottom: TEXTURES.BEDROCK,
  textureSide: TEXTURES.BEDROCK,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 5,
});

// COAL ORE
registerBlock({
  id: BlockType.COAL_ORE,
  name: 'Coal Ore',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.COAL_ORE,
  textureBottom: TEXTURES.COAL_ORE,
  textureSide: TEXTURES.COAL_ORE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  drops: [{ item: ItemType.COAL, count: 1, chance: 1 }],
});

// IRON ORE
registerBlock({
  id: BlockType.IRON_ORE,
  name: 'Iron Ore',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.IRON_ORE,
  textureBottom: TEXTURES.IRON_ORE,
  textureSide: TEXTURES.IRON_ORE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 2,
  drops: [{ item: BlockType.IRON_ORE, count: 1, chance: 1 }],
});

// GOLD ORE
registerBlock({
  id: BlockType.GOLD_ORE,
  name: 'Gold Ore',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.GOLD_ORE,
  textureBottom: TEXTURES.GOLD_ORE,
  textureSide: TEXTURES.GOLD_ORE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 3,
  drops: [{ item: BlockType.GOLD_ORE, count: 1, chance: 1 }],
});

// DIAMOND ORE
registerBlock({
  id: BlockType.DIAMOND_ORE,
  name: 'Diamond Ore',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.DIAMOND_ORE,
  textureBottom: TEXTURES.DIAMOND_ORE,
  textureSide: TEXTURES.DIAMOND_ORE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 3,
  drops: [{ item: ItemType.DIAMOND, count: 1, chance: 1 }],
});

// REDSTONE ORE
registerBlock({
  id: BlockType.REDSTONE_ORE,
  name: 'Redstone Ore',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 3,
  luminosity: 4, // glows when clicked
  textureTop: TEXTURES.REDSTONE_ORE,
  textureBottom: TEXTURES.REDSTONE_ORE,
  textureSide: TEXTURES.REDSTONE_ORE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 3,
  conductsRedstone: true,
  drops: [{ item: ItemType.REDSTONE, count: 4, chance: 1 }], // Would be redstone dust item
});

// CRAFTING TABLE
registerBlock({
  id: BlockType.CRAFTING_TABLE,
  name: 'Crafting Table',
  transparent: false,
  solid: true,
  hardness: 2.5,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.CRAFTING_TABLE_TOP,
  textureBottom: TEXTURES.WOOD_PLANKS,
  textureSide: TEXTURES.CRAFTING_TABLE_SIDE,
  isFlammable: true,
  burnTime: 300,
  stackSize: 64,
  toolType: 'axe',
  toolLevel: 0,
  onRightClick: (world, x, y, z) => {
    // Open crafting UI
  },
});

// FURNACE
registerBlock({
  id: BlockType.FURNACE,
  name: 'Furnace',
  transparent: false,
  solid: true,
  hardness: 3.5,
  blastResistance: 3.5,
  luminosity: 0,
  textureTop: TEXTURES.FURNACE_TOP,
  textureBottom: TEXTURES.FURNACE_TOP,
  textureSide: TEXTURES.FURNACE_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  onRightClick: (world, x, y, z) => {
    // Open furnace UI
  },
});

// CHEST
registerBlock({
  id: BlockType.CHEST,
  name: 'Chest',
  transparent: false,
  solid: true,
  hardness: 2.5,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.CHEST_TOP,
  textureBottom: TEXTURES.CHEST_TOP,
  textureSide: TEXTURES.CHEST_SIDE,
  isFlammable: true,
  burnTime: 300,
  stackSize: 64,
  toolType: 'axe',
  toolLevel: 0,
  onRightClick: (world, x, y, z) => {
    // Open chest UI
  },
});

// TORCH
registerBlock({
  id: BlockType.TORCH,
  name: 'Torch',
  transparent: true,
  solid: false,
  hardness: 0,
  blastResistance: 0,
  luminosity: 14,
  textureTop: TEXTURES.MISSING,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING, // Special rendering
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'hand',
  toolLevel: 0,
});

// REDSTONE BLOCK
registerBlock({
  id: BlockType.REDSTONE_BLOCK,
  name: 'Block of Redstone',
  transparent: false,
  solid: true,
  hardness: 5,
  blastResistance: 6,
  luminosity: 15,
  textureTop: TEXTURES.REDSTONE_BLOCK,
  textureBottom: TEXTURES.REDSTONE_BLOCK,
  textureSide: TEXTURES.REDSTONE_BLOCK,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 2,
  conductsRedstone: true,
  redstonePower: 15,
});

// REDSTONE WIRE
registerBlock({
  id: BlockType.REDSTONE_WIRE,
  name: 'Redstone Dust',
  transparent: true,
  solid: false,
  hardness: 0,
  blastResistance: 0,
  luminosity: 0, // varies with power
  textureTop: TEXTURES.REDSTONE_WIRE,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'hand',
  toolLevel: 0,
  conductsRedstone: true,
});

// REPEATER
registerBlock({
  id: BlockType.REPEATER,
  name: 'Redstone Repeater',
  transparent: true,
  solid: false,
  hardness: 0,
  blastResistance: 0,
  luminosity: 0,
  textureTop: TEXTURES.REPEATER_OFF,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'hand',
  toolLevel: 0,
  conductsRedstone: true,
  onRightClick: (world, x, y, z) => {
    // Change delay
  },
});

// COMPARATOR
registerBlock({
  id: BlockType.COMPARATOR,
  name: 'Redstone Comparator',
  transparent: true,
  solid: false,
  hardness: 0,
  blastResistance: 0,
  luminosity: 0,
  textureTop: TEXTURES.COMPARATOR_OFF,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'hand',
  toolLevel: 0,
  conductsRedstone: true,
  onRightClick: (world, x, y, z) => {
    // Toggle mode
  },
});

// PISTON
registerBlock({
  id: BlockType.PISTON,
  name: 'Piston',
  transparent: false,
  solid: true,
  hardness: 1.5,
  blastResistance: 2.5,
  luminosity: 0,
  textureTop: TEXTURES.PISTON_TOP,
  textureBottom: TEXTURES.PISTON_BOTTOM,
  textureSide: TEXTURES.PISTON_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  conductsRedstone: true,
});

// STICKY PISTON
registerBlock({
  id: BlockType.STICKY_PISTON,
  name: 'Sticky Piston',
  transparent: false,
  solid: true,
  hardness: 1.5,
  blastResistance: 2.5,
  luminosity: 0,
  textureTop: TEXTURES.PISTON_TOP,
  textureBottom: TEXTURES.PISTON_BOTTOM,
  textureSide: TEXTURES.PISTON_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  conductsRedstone: true,
});

// OBSERVER
registerBlock({
  id: BlockType.OBSERVER,
  name: 'Observer',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.OBSERVER_TOP,
  textureBottom: TEXTURES.OBSERVER_FACE,
  textureSide: TEXTURES.OBSERVER_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  conductsRedstone: true,
});

// DISPENSER
registerBlock({
  id: BlockType.DISPENSER,
  name: 'Dispenser',
  transparent: false,
  solid: true,
  hardness: 3.5,
  blastResistance: 3.5,
  luminosity: 0,
  textureTop: TEXTURES.DISPENSER_TOP,
  textureBottom: TEXTURES.DISPENSER_TOP,
  textureSide: TEXTURES.DISPENSER_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  conductsRedstone: true,
  onRightClick: (world, x, y, z) => {
    // Open dispenser UI
  },
});

// DROPPER
registerBlock({
  id: BlockType.DROPPER,
  name: 'Dropper',
  transparent: false,
  solid: true,
  hardness: 3.5,
  blastResistance: 3.5,
  luminosity: 0,
  textureTop: TEXTURES.DROPPER_TOP,
  textureBottom: TEXTURES.DROPPER_TOP,
  textureSide: TEXTURES.DROPPER_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  conductsRedstone: true,
  onRightClick: (world, x, y, z) => {
    // Open dropper UI
  },
});

// HOPPER
registerBlock({
  id: BlockType.HOPPER,
  name: 'Hopper',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.HOPPER_TOP,
  textureBottom: TEXTURES.HOPPER_BOTTOM,
  textureSide: TEXTURES.HOPPER_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  conductsRedstone: true,
  onRightClick: (world, x, y, z) => {
    // Open hopper UI
  },
});

// RAIL
registerBlock({
  id: BlockType.RAIL,
  name: 'Rail',
  transparent: true,
  solid: false,
  hardness: 0.7,
  blastResistance: 0.7,
  luminosity: 0,
  textureTop: TEXTURES.RAIL,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 0,
});

// POWERED RAIL
registerBlock({
  id: BlockType.POWERED_RAIL,
  name: 'Powered Rail',
  transparent: true,
  solid: false,
  hardness: 0.7,
  blastResistance: 0.7,
  luminosity: 0,
  textureTop: TEXTURES.POWERED_RAIL_OFF,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 0,
  conductsRedstone: true,
});

// DETECTOR RAIL
registerBlock({
  id: BlockType.DETECTOR_RAIL,
  name: 'Detector Rail',
  transparent: true,
  solid: false,
  hardness: 0.7,
  blastResistance: 0.7,
  luminosity: 0,
  textureTop: TEXTURES.DETECTOR_RAIL,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 0,
  conductsRedstone: true,
});

// LEVER
registerBlock({
  id: BlockType.LEVER,
  name: 'Lever',
  transparent: true,
  solid: false,
  hardness: 0.5,
  blastResistance: 0.5,
  luminosity: 0,
  textureTop: TEXTURES.LEVER,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'hand',
  toolLevel: 0,
  conductsRedstone: true,
  onRightClick: (world, x, y, z) => {
    // Toggle lever
  },
});

// BUTTON
registerBlock({
  id: BlockType.BUTTON,
  name: 'Stone Button',
  transparent: true,
  solid: false,
  hardness: 0.5,
  blastResistance: 0.5,
  luminosity: 0,
  textureTop: TEXTURES.BUTTON,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 0,
  conductsRedstone: true,
  onRightClick: (world, x, y, z) => {
    // Press button
  },
});

// PRESSURE PLATE
registerBlock({
  id: BlockType.PRESSURE_PLATE,
  name: 'Stone Pressure Plate',
  transparent: true,
  solid: false,
  hardness: 0.5,
  blastResistance: 0.5,
  luminosity: 0,
  textureTop: TEXTURES.PRESSURE_PLATE_STONE,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 0,
  conductsRedstone: true,
});

// TRIPWIRE HOOK
registerBlock({
  id: BlockType.TRIPWIRE_HOOK,
  name: 'Tripwire Hook',
  transparent: true,
  solid: false,
  hardness: 0,
  blastResistance: 0,
  luminosity: 0,
  textureTop: TEXTURES.TRIPWIRE_HOOK,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'hand',
  toolLevel: 0,
  conductsRedstone: true,
});

// TRIPWIRE
registerBlock({
  id: BlockType.TRIPWIRE,
  name: 'Tripwire',
  transparent: true,
  solid: false,
  hardness: 0,
  blastResistance: 0,
  luminosity: 0,
  textureTop: TEXTURES.TRIPWIRE,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'hand',
  toolLevel: 0,
  conductsRedstone: true,
});

// STRING
registerBlock({
  id: BlockType.STRING,
  name: 'String',
  transparent: true,
  solid: false,
  hardness: 0,
  blastResistance: 0,
  luminosity: 0,
  textureTop: TEXTURES.STRING,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'hand',
  toolLevel: 0,
  conductsRedstone: true,
});

// GLASS
registerBlock({
  id: BlockType.GLASS,
  name: 'Glass',
  transparent: true,
  solid: true,
  hardness: 0.3,
  blastResistance: 0.3,
  luminosity: 0,
  textureTop: TEXTURES.GLASS,
  textureBottom: TEXTURES.GLASS,
  textureSide: TEXTURES.GLASS,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  drops: [], // Silk touch only
});

// GLOWSTONE
registerBlock({
  id: BlockType.GLOWSTONE,
  name: 'Glowstone',
  transparent: false,
  solid: true,
  hardness: 0.3,
  blastResistance: 0.3,
  luminosity: 15,
  textureTop: TEXTURES.GLOWSTONE,
  textureBottom: TEXTURES.GLOWSTONE,
  textureSide: TEXTURES.GLOWSTONE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  drops: [{ item: BlockType.GLOWSTONE, count: 2, chance: 1 }], // Would be glowstone dust
});

// SEA LANTERN
registerBlock({
  id: BlockType.SEA_LANTERN,
  name: 'Sea Lantern',
  transparent: false,
  solid: true,
  hardness: 0.3,
  blastResistance: 0.3,
  luminosity: 15,
  textureTop: TEXTURES.SEA_LANTERN,
  textureBottom: TEXTURES.SEA_LANTERN,
  textureSide: TEXTURES.SEA_LANTERN,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
});

// TNT
registerBlock({
  id: BlockType.TNT,
  name: 'TNT',
  transparent: false,
  solid: true,
  hardness: 0,
  blastResistance: 0,
  luminosity: 0,
  textureTop: TEXTURES.TNT_TOP,
  textureBottom: TEXTURES.TNT_BOTTOM,
  textureSide: TEXTURES.TNT_SIDE,
  isFlammable: true,
  burnTime: 0,
  stackSize: 64,
  toolType: 'hand',
  toolLevel: 0,
  onRightClick: (world, x, y, z) => {
    // Prime TNT
  },
});

// BOOKSHELF
registerBlock({
  id: BlockType.BOOKSHELF,
  name: 'Bookshelf',
  transparent: false,
  solid: true,
  hardness: 1.5,
  blastResistance: 1.5,
  luminosity: 0,
  textureTop: TEXTURES.BOOKSHELF,
  textureBottom: TEXTURES.BOOKSHELF,
  textureSide: TEXTURES.BOOKSHELF,
  isFlammable: true,
  burnTime: 300,
  stackSize: 64,
  toolType: 'axe',
  toolLevel: 0,
});

// ENCHANTING TABLE
registerBlock({
  id: BlockType.ENCHANTING_TABLE,
  name: 'Enchanting Table',
  transparent: false,
  solid: true,
  hardness: 5,
  blastResistance: 6,
  luminosity: 7,
  textureTop: TEXTURES.ENCHANTING_TABLE_TOP,
  textureBottom: TEXTURES.ENCHANTING_TABLE_BOTTOM,
  textureSide: TEXTURES.ENCHANTING_TABLE_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 2,
  onRightClick: (world, x, y, z) => {
    // Open enchanting UI
  },
});

// ANVIL
registerBlock({
  id: BlockType.ANVIL,
  name: 'Anvil',
  transparent: false,
  solid: true,
  hardness: 5,
  blastResistance: 6,
  luminosity: 0,
  textureTop: TEXTURES.ANVIL_TOP,
  textureBottom: TEXTURES.ANVIL_SIDE,
  textureSide: TEXTURES.ANVIL_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 2,
  onRightClick: (world, x, y, z) => {
    // Open anvil UI
  },
  onUpdate: (world, x, y, z) => {
    // Falling anvil logic
  },
});

// BREWING STAND
registerBlock({
  id: BlockType.BREWING_STAND,
  name: 'Brewing Stand',
  transparent: true,
  solid: false,
  hardness: 0.5,
  blastResistance: 0.5,
  luminosity: 0,
  textureTop: TEXTURES.BREWING_STAND,
  textureBottom: TEXTURES.MISSING,
  textureSide: TEXTURES.MISSING,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  onRightClick: (world, x, y, z) => {
    // Open brewing UI
  },
});

// CAULDRON
registerBlock({
  id: BlockType.CAULDRON,
  name: 'Cauldron',
  transparent: true,
  solid: true,
  hardness: 2,
  blastResistance: 2,
  luminosity: 0,
  textureTop: TEXTURES.CAULDRON,
  textureBottom: TEXTURES.CAULDRON,
  textureSide: TEXTURES.CAULDRON,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  onRightClick: (world, x, y, z) => {
    // Interact with cauldron
  },
});

// END PORTAL FRAME
registerBlock({
  id: BlockType.END_PORTAL_FRAME,
  name: 'End Portal Frame',
  transparent: false,
  solid: true,
  hardness: -1, // unbreakable in survival
  blastResistance: 3600000,
  luminosity: 0,
  textureTop: TEXTURES.END_PORTAL_FRAME,
  textureBottom: TEXTURES.END_PORTAL_FRAME,
  textureSide: TEXTURES.END_PORTAL_FRAME,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 5,
  onRightClick: (world, x, y, z) => {
    // Place eye of ender
  },
});

// END PORTAL
registerBlock({
  id: BlockType.END_PORTAL,
  name: 'End Portal',
  transparent: true,
  solid: false,
  hardness: -1,
  blastResistance: 3600000,
  luminosity: 15,
  textureTop: TEXTURES.END_PORTAL,
  textureBottom: TEXTURES.END_PORTAL,
  textureSide: TEXTURES.END_PORTAL,
  isFlammable: false,
  burnTime: 0,
  stackSize: 0,
  toolType: 'hand',
  toolLevel: 0,
});

// END STONE
registerBlock({
  id: BlockType.END_STONE,
  name: 'End Stone',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 45,
  luminosity: 0,
  textureTop: TEXTURES.END_STONE,
  textureBottom: TEXTURES.END_STONE,
  textureSide: TEXTURES.END_STONE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
});

// NETHERRACK
registerBlock({
  id: BlockType.NETHERRACK,
  name: 'Netherrack',
  transparent: false,
  solid: true,
  hardness: 0.4,
  blastResistance: 0.4,
  luminosity: 0,
  textureTop: TEXTURES.NETHERRACK,
  textureBottom: TEXTURES.NETHERRACK,
  textureSide: TEXTURES.NETHERRACK,
  isFlammable: true,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
});

// SOUL SAND
registerBlock({
  id: BlockType.SOUL_SAND,
  name: 'Soul Sand',
  transparent: false,
  solid: true,
  hardness: 0.5,
  blastResistance: 0.5,
  luminosity: 0,
  textureTop: TEXTURES.SOUL_SAND,
  textureBottom: TEXTURES.SOUL_SAND,
  textureSide: TEXTURES.SOUL_SAND,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'shovel',
  toolLevel: 0,
});

// QUARTZ ORE
registerBlock({
  id: BlockType.QUARTZ_ORE,
  name: 'Nether Quartz Ore',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.QUARTZ_ORE,
  textureBottom: TEXTURES.QUARTZ_ORE,
  textureSide: TEXTURES.QUARTZ_ORE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
  drops: [{ item: BlockType.QUARTZ_ORE, count: 1, chance: 1 }], // Would drop quartz
});

// QUARTZ BLOCK
registerBlock({
  id: BlockType.QUARTZ_BLOCK,
  name: 'Block of Quartz',
  transparent: false,
  solid: true,
  hardness: 0.8,
  blastResistance: 0.8,
  luminosity: 0,
  textureTop: TEXTURES.QUARTZ_BLOCK,
  textureBottom: TEXTURES.QUARTZ_BLOCK,
  textureSide: TEXTURES.QUARTZ_BLOCK,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 1,
});

// NETHER PORTAL
registerBlock({
  id: BlockType.NETHER_PORTAL,
  name: 'Nether Portal',
  transparent: true,
  solid: false,
  hardness: -1, // unbreakable
  blastResistance: -1,
  luminosity: 10,
  textureTop: TEXTURES.NETHER_PORTAL,
  textureBottom: TEXTURES.NETHER_PORTAL,
  textureSide: TEXTURES.NETHER_PORTAL,
  isFlammable: false,
  burnTime: 0,
  stackSize: 0,
  toolType: 'hand',
  toolLevel: 0,
});

// GRAVEL
registerBlock({
  id: BlockType.GRAVEL,
  name: 'Gravel',
  transparent: false,
  solid: true,
  hardness: 0.6,
  blastResistance: 0.6,
  luminosity: 0,
  textureTop: TEXTURES.GRAVEL,
  textureBottom: TEXTURES.GRAVEL,
  textureSide: TEXTURES.GRAVEL,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'shovel',
  toolLevel: 0,
  drops: [
    { item: BlockType.GRAVEL, count: 1, chance: 0.65 },
    { item: ItemType.FLINT, count: 1, chance: 0.35 },
  ],
});

// OBSIDIAN
registerBlock({
  id: BlockType.OBSIDIAN,
  name: 'Obsidian',
  transparent: false,
  solid: true,
  hardness: 50, // very slow to break; diamond pickaxe required
  blastResistance: 1200,
  luminosity: 0,
  textureTop: TEXTURES.OBSIDIAN,
  textureBottom: TEXTURES.OBSIDIAN,
  textureSide: TEXTURES.OBSIDIAN,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'pickaxe',
  toolLevel: 4,
});

/** Get block definition by type */
export function getBlockDefinition(type: BlockType): BlockDefinition | undefined {
  return BLOCK_DEFINITIONS.get(type);
}

/** Check if block is solid (can stand on) */
export function isSolidBlock(type: BlockType): boolean {
  const def = BLOCK_DEFINITIONS.get(type);
  return def?.solid ?? false;
}

/** Check if block is transparent (for rendering) */
export function isTransparentBlock(type: BlockType): boolean {
  const def = BLOCK_DEFINITIONS.get(type);
  return def?.transparent ?? true;
}

/** Get block hardness */
export function getBlockHardness(type: BlockType): number {
  const def = BLOCK_DEFINITIONS.get(type);
  return def?.hardness ?? 0;
}

/** Get block light emission */
export function getBlockLuminosity(type: BlockType): number {
  const def = BLOCK_DEFINITIONS.get(type);
  return def?.luminosity ?? 0;
}

/** Get texture for block face */
export function getBlockTexture(type: BlockType, face: FaceDirection): number {
  const def = BLOCK_DEFINITIONS.get(type);
  if (!def) return TEXTURES.MISSING;
  
  switch (face) {
    case FaceDirection.TOP:
      return def.textureTop;
    case FaceDirection.BOTTOM:
      return def.textureBottom;
    default:
      return def.textureSide;
  }
}

/** Check if block can be harvested by tool */
export function canHarvestBlock(type: BlockType, toolType?: string, toolLevel: number = 0): boolean {
  const def = BLOCK_DEFINITIONS.get(type);
  if (!def) return false;
  if (def.hardness < 0) return false; // unbreakable
  if (!def.toolType) return true; // no tool required
  const requiredLevel = def.toolLevel ?? 0;
  // Tier-zero blocks drop with any tool (or by hand); higher tiers require a match.
  if (requiredLevel === 0) return true;
  if (toolType !== def.toolType) return false;
  return toolLevel >= requiredLevel;
}

// OAK DOOR (slice 1.5). Single-block door for the browser replica; right-click
// toggles open/closed via blockStates. Closed doors are solid; open doors are
// passable (see WorldManager.isSolidAt) and render as a thin panel.
registerBlock({
  id: BlockType.OAK_DOOR,
  name: 'Oak Door',
  transparent: false,
  solid: true,
  hardness: 3,
  blastResistance: 3,
  luminosity: 0,
  textureTop: TEXTURES.OAK_DOOR_TOP,
  textureBottom: TEXTURES.OAK_DOOR_TOP,
  textureSide: TEXTURES.OAK_DOOR_SIDE,
  isFlammable: true,
  burnTime: 10,
  stackSize: 16,
  toolType: 'axe',
  toolLevel: 0,
  drops: [{ item: BlockType.OAK_DOOR, count: 1, chance: 1 }],
});

// LADDER (slice 1.5). Never solid (players pass through and climb); placed
// against a wall with a facing stored in blockStates. Renders as a thin panel.
registerBlock({
  id: BlockType.LADDER,
  name: 'Ladder',
  transparent: true,
  solid: false,
  placeableNonSolid: true,
  hardness: 0.4,
  blastResistance: 0.4,
  luminosity: 0,
  textureTop: TEXTURES.LADDER,
  textureBottom: TEXTURES.LADDER,
  textureSide: TEXTURES.LADDER,
  isFlammable: false,
  burnTime: 0,
  stackSize: 64,
  toolType: 'axe',
  toolLevel: 0,
  drops: [{ item: BlockType.LADDER, count: 1, chance: 1 }],
});

// BED (slice 1.4: sleep + spawn point). Single-block bed for the browser
// replica; right-clicking it at night sets the spawn point and skips to
// morning (see the sleep handling in main.ts).
registerBlock({
  id: BlockType.BED,
  name: 'Bed',
  transparent: false,
  solid: true,
  hardness: 0.2,
  blastResistance: 1,
  luminosity: 0,
  textureTop: TEXTURES.BED_TOP,
  textureBottom: TEXTURES.BED_BOTTOM,
  textureSide: TEXTURES.BED_SIDE,
  isFlammable: false,
  burnTime: 0,
  stackSize: 1,
  toolType: 'axe',
  toolLevel: 0,
  drops: [{ item: BlockType.BED, count: 1, chance: 1 }],
});

// Every ordinary solid block has a useful self-drop unless its definition above
// gives it a special result (stone, ores, leaves, and gravel do).
for (const def of BLOCK_DEFINITIONS.values()) {
  if (!def.drops && def.solid && def.hardness >= 0 && def.id !== BlockType.GLASS && def.id !== BlockType.GLASS_PANE) {
    def.drops = [{ item: def.id, count: 1, chance: 1 }];
  }
}
