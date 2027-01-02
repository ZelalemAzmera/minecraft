import { ItemStack, BlockType, ItemType, Inventory, CraftingRecipe } from '../types';
import { getBlockDefinition, BLOCK_DEFINITIONS } from '../world/blocks';
import { addItem, canAddItems, matchesRecipe as matchesCraftingRecipe } from '../crafting/engine';
import { getItemIcon } from './itemIcons';
import { getDurabilityFraction } from '../items/durability';
import { getArmorSlot } from '../items/registry';

/** Simplified crafting recipe format using arrays */
export interface SimpleRecipe {
  id: string;
  pattern: string[]; // Shaped recipe pattern, from 1x1 through 3x3
  keys: Record<string, BlockType | ItemType>; // key -> item type
  result: ItemStack;
}

/** The game's original workbench recipes. */
const LEGACY_RECIPES: SimpleRecipe[] = [
  // Planks
  {
    id: 'planks_oak',
    pattern: ['A'],
    keys: { A: BlockType.WOOD_LOG },
    result: { type: BlockType.WOOD_PLANKS, count: 4 },
  },
  // Sticks
  {
    id: 'sticks',
    pattern: ['A', 'A'],
    keys: { A: BlockType.WOOD_PLANKS },
    result: { type: ItemType.STICK, count: 4 },
  },
  // Crafting Table
  {
    id: 'crafting_table',
    pattern: ['AA', 'AA'],
    keys: { A: BlockType.WOOD_PLANKS },
    result: { type: BlockType.CRAFTING_TABLE, count: 1 },
  },
  // Bed (slice 1.4): wool across the top, planks below - sleep + spawn point
  {
    id: 'bed',
    pattern: ['AAA', 'BBB'],
    keys: { A: ItemType.WOOL, B: BlockType.WOOD_PLANKS },
    result: { type: BlockType.BED, count: 1 },
  },
  // Oak Door (slice 1.5): six planks in two columns yield three doors
  // (vanilla 1.20 recipe data, verified against minecraft-assets).
  {
    id: 'oak_door',
    pattern: ['AA', 'AA', 'AA'],
    keys: { A: BlockType.WOOD_PLANKS },
    result: { type: BlockType.OAK_DOOR, count: 3 },
  },
  // Ladder (slice 1.5): seven sticks in the vanilla bracket yield three
  // ladders (vanilla 1.20 recipe data).
  {
    id: 'ladder',
    pattern: ['A A', 'AAA', 'A A'],
    keys: { A: ItemType.STICK },
    result: { type: BlockType.LADDER, count: 3 },
  },
  // Pickaxes
  {
    id: 'wooden_pickaxe',
    pattern: ['AAA', ' B ', ' B '],
    keys: { A: BlockType.WOOD_PLANKS, B: ItemType.STICK },
    result: { type: ItemType.WOODEN_PICKAXE, count: 1 },
  },
  {
    id: 'stone_pickaxe',
    pattern: ['AAA', ' B ', ' B '],
    keys: { A: BlockType.COBBLESTONE, B: ItemType.STICK },
    result: { type: ItemType.STONE_PICKAXE, count: 1 },
  },
  {
    id: 'iron_pickaxe',
    pattern: ['AAA', ' B ', ' B '],
    keys: { A: ItemType.IRON_INGOT, B: ItemType.STICK },
    result: { type: ItemType.IRON_PICKAXE, count: 1 },
  },
  {
    id: 'diamond_pickaxe',
    pattern: ['AAA', ' B ', ' B '],
    keys: { A: ItemType.DIAMOND, B: ItemType.STICK },
    result: { type: ItemType.DIAMOND_PICKAXE, count: 1 },
  },
  // Axes
  {
    id: 'wooden_axe',
    pattern: ['AA', 'AB', ' B '],
    keys: { A: BlockType.WOOD_PLANKS, B: ItemType.STICK },
    result: { type: ItemType.WOODEN_AXE, count: 1 },
  },
  {
    id: 'stone_axe',
    pattern: ['AA', 'AB', ' B '],
    keys: { A: BlockType.COBBLESTONE, B: ItemType.STICK },
    result: { type: ItemType.STONE_AXE, count: 1 },
  },
  // Shovels
  {
    id: 'wooden_shovel',
    pattern: ['A', ' B ', ' B '],
    keys: { A: BlockType.WOOD_PLANKS, B: ItemType.STICK },
    result: { type: ItemType.WOODEN_SHOVEL, count: 1 },
  },
  // Swords
  {
    id: 'wooden_sword',
    pattern: ['A', 'A', ' B '],
    keys: { A: BlockType.WOOD_PLANKS, B: ItemType.STICK },
    result: { type: ItemType.WOODEN_SWORD, count: 1 },
  },
  {
    id: 'stone_sword',
    pattern: ['A', 'A', ' B '],
    keys: { A: BlockType.COBBLESTONE, B: ItemType.STICK },
    result: { type: ItemType.STONE_SWORD, count: 1 },
  },
  // Furnace
  {
    id: 'furnace',
    pattern: ['AAA', 'A A', 'AAA'],
    keys: { A: BlockType.COBBLESTONE },
    result: { type: BlockType.FURNACE, count: 1 },
  },
  // Chest
  {
    id: 'chest',
    pattern: ['AAA', 'A A', 'AAA'],
    keys: { A: BlockType.WOOD_PLANKS },
    result: { type: BlockType.CHEST, count: 1 },
  },
  // Torches
  {
    id: 'torches',
    pattern: ['A', 'B'],
    keys: { A: ItemType.COAL, B: ItemType.STICK },
    result: { type: BlockType.TORCH, count: 4 },
  },
  // Ladders
  {
    id: 'ladder',
    pattern: ['A A', 'AAA', 'A A'],
    keys: { A: ItemType.STICK },
    result: { type: BlockType.LADDER, count: 3 },
  },
  // Fence
  {
    id: 'fence',
    pattern: ['A A', 'A A', 'A A'],
    keys: { A: BlockType.WOOD_PLANKS },
    result: { type: BlockType.FENCE, count: 3 },
  },
  // Fence Gate
  {
    id: 'fence_gate',
    pattern: ['A A', 'A A', 'A A'],
    keys: { A: ItemType.STICK },
    result: { type: BlockType.FENCE_GATE, count: 1 },
  },
  // Door
  {
    id: 'door',
    pattern: ['AA', 'AA', 'AA'],
    keys: { A: BlockType.WOOD_PLANKS },
    result: { type: BlockType.OAK_DOOR, count: 3 },
  },
  // Trapdoor
  {
    id: 'trapdoor',
    pattern: ['AAA', 'AAA'],
    keys: { A: BlockType.WOOD_PLANKS },
    result: { type: BlockType.TRAPDOOR, count: 2 },
  },
  // Pressure Plate
  {
    id: 'pressure_plate',
    pattern: ['AA'],
    keys: { A: BlockType.WOOD_PLANKS },
    result: { type: BlockType.PRESSURE_PLATE, count: 1 },
  },
  // Button
  {
    id: 'button',
    pattern: ['A'],
    keys: { A: BlockType.STONE },
    result: { type: BlockType.BUTTON, count: 1 },
  },
  // Lever
  {
    id: 'lever',
    pattern: ['A', 'B'],
    keys: { A: BlockType.COBBLESTONE, B: ItemType.STICK },
    result: { type: BlockType.LEVER, count: 1 },
  },
  // Redstone Torch
  {
    id: 'redstone_torch',
    pattern: ['A', 'B'],
    keys: { A: ItemType.REDSTONE, B: ItemType.STICK },
    result: { type: BlockType.REDSTONE_TORCH, count: 1 },
  },
  // Redstone Repeater
  {
    id: 'repeater',
    pattern: ['AAA', 'BCB', 'AAA'],
    keys: { A: BlockType.STONE, B: ItemType.REDSTONE, C: BlockType.REDSTONE_TORCH },
    result: { type: BlockType.REPEATER, count: 1 },
  },
  // Redstone Comparator
  {
    id: 'comparator',
    pattern: [' A ', 'BCB', 'DED'],
    keys: { A: ItemType.REDSTONE_TORCH, B: BlockType.STONE, C: ItemType.QUARTZ, D: BlockType.STONE, E: ItemType.REDSTONE },
    result: { type: BlockType.COMPARATOR, count: 1 },
  },
  // Piston
  {
    id: 'piston',
    pattern: ['AAA', 'BCB', 'BCB'],
    keys: { A: BlockType.COBBLESTONE, B: ItemType.REDSTONE, C: ItemType.IRON_INGOT },
    result: { type: BlockType.PISTON, count: 1 },
  },
  // Sticky Piston
  {
    id: 'sticky_piston',
    pattern: ['A', 'B'],
    keys: { A: BlockType.PISTON, B: ItemType.SLIME_BALL },
    result: { type: BlockType.STICKY_PISTON, count: 1 },
  },
  // Observer
  {
    id: 'observer',
    pattern: ['AAA', 'BCB', 'AAA'],
    keys: { A: BlockType.COBBLESTONE, B: ItemType.REDSTONE, C: ItemType.QUARTZ },
    result: { type: BlockType.OBSERVER, count: 1 },
  },
  // Dispenser
  {
    id: 'dispenser',
    pattern: ['AAA', 'BCB', 'AAA'],
    keys: { A: BlockType.COBBLESTONE, B: ItemType.REDSTONE, C: ItemType.BOW },
    result: { type: BlockType.DISPENSER, count: 1 },
  },
  // Dropper
  {
    id: 'dropper',
    pattern: ['AAA', 'BCB', 'AAA'],
    keys: { A: BlockType.COBBLESTONE, B: ItemType.REDSTONE, C: BlockType.COBBLESTONE },
    result: { type: BlockType.DROPPER, count: 1 },
  },
  // Hopper
  {
    id: 'hopper',
    pattern: ['A A', 'AAA', ' B '],
    keys: { A: ItemType.IRON_INGOT, B: BlockType.CHEST },
    result: { type: BlockType.HOPPER, count: 1 },
  },
  // Rails
  {
    id: 'rails',
    pattern: ['A A', 'A A', 'A A'],
    keys: { A: ItemType.IRON_INGOT, B: ItemType.STICK },
    result: { type: BlockType.RAIL, count: 16 },
  },
  // Powered Rails
  {
    id: 'powered_rails',
    pattern: ['A A', 'A A', 'A A'],
    keys: { A: ItemType.GOLD_INGOT, B: ItemType.STICK, C: ItemType.REDSTONE },
    result: { type: BlockType.POWERED_RAIL, count: 6 },
  },
  // Detector Rails
  {
    id: 'detector_rails',
    pattern: ['A A', 'BCB', 'A A'],
    keys: { A: ItemType.IRON_INGOT, B: ItemType.REDSTONE, C: BlockType.STONE },
    result: { type: BlockType.DETECTOR_RAIL, count: 6 },
  },
  // Minecart
  {
    id: 'minecart',
    pattern: ['A A', 'AAA'],
    keys: { A: ItemType.IRON_INGOT },
    result: { type: ItemType.MINECART, count: 1 },
  },
  // Boat
  {
    id: 'boat',
    pattern: ['A A', 'AAA'],
    keys: { A: BlockType.WOOD_PLANKS },
    result: { type: ItemType.BOAT, count: 1 },
  },
  // Bowl
  {
    id: 'bowl',
    pattern: ['A A', ' B '],
    keys: { A: BlockType.WOOD_PLANKS, B: BlockType.WOOD_PLANKS },
    result: { type: ItemType.BOWL, count: 4 },
  },
  // Mushroom Stew
  {
    id: 'mushroom_stew',
    pattern: ['A B', ' C '],
    keys: { A: ItemType.RED_MUSHROOM, B: ItemType.BROWN_MUSHROOM, C: ItemType.BOWL },
    result: { type: ItemType.MUSHROOM_STEW, count: 1 },
  },
  // Bread
  {
    id: 'bread',
    pattern: ['AAA'],
    keys: { A: ItemType.WHEAT },
    result: { type: ItemType.BREAD, count: 1 },
  },
  // Golden Apple
  {
    id: 'golden_apple',
    pattern: ['AAA', 'ABA', 'AAA'],
    keys: { A: ItemType.GOLD_INGOT, B: ItemType.APPLE },
    result: { type: ItemType.GOLDEN_APPLE, count: 1 },
  },
  // Enchanted Golden Apple
  {
    id: 'enchanted_golden_apple',
    pattern: ['AAA', 'ABA', 'AAA'],
    keys: { A: ItemType.GOLD_BLOCK, B: ItemType.APPLE },
    result: { type: ItemType.ENCHANTED_GOLDEN_APPLE, count: 1 },
  },
  // Beacon
  {
    id: 'beacon',
    pattern: ['AAA', 'BCB', 'DDD'],
    keys: { A: BlockType.GLASS, B: ItemType.NETHER_STAR, C: ItemType.OBSIDIAN, D: ItemType.OBSIDIAN },
    result: { type: BlockType.BEACON, count: 1 },
  },
  // Anvil
  {
    id: 'anvil',
    pattern: ['AAA', '  B', 'CCC'],
    keys: { A: ItemType.IRON_BLOCK, B: ItemType.IRON_INGOT, C: ItemType.IRON_BLOCK },
    result: { type: BlockType.ANVIL, count: 1 },
  },
  // Enchanting Table
  {
    id: 'enchanting_table',
    pattern: [' A ', 'BCB', 'DDD'],
    keys: { A: ItemType.BOOK, B: ItemType.DIAMOND, C: BlockType.OBSIDIAN, D: BlockType.OBSIDIAN },
    result: { type: BlockType.ENCHANTING_TABLE, count: 1 },
  },
  // Flint and Steel (iron over flint)
  {
    id: 'flint_and_steel',
    pattern: ['A', 'B'],
    keys: { A: ItemType.IRON_INGOT, B: ItemType.FLINT },
    result: { type: ItemType.FLINT_AND_STEEL, count: 1 },
  },
  // Blaze Powder (one blaze rod yields two)
  {
    id: 'blaze_powder',
    pattern: ['A'],
    keys: { A: ItemType.BLAZE_ROD },
    result: { type: ItemType.BLAZE_POWDER, count: 2 },
  },
  // Eye of Ender (blaze powder + ender pearl)
  {
    id: 'eye_of_ender',
    pattern: ['AB'],
    keys: { A: ItemType.BLAZE_POWDER, B: ItemType.ENDER_PEARL },
    result: { type: ItemType.EYE_OF_ENDER, count: 1 },
  },
  // Brewing Stand
  {
    id: 'brewing_stand',
    pattern: [' A ', 'BBB'],
    keys: { A: ItemType.BLAZE_ROD, B: BlockType.COBBLESTONE },
    result: { type: BlockType.BREWING_STAND, count: 1 },
  },
  // Cauldron
  {
    id: 'cauldron',
    pattern: ['A A', 'A A', 'AAA'],
    keys: { A: ItemType.IRON_INGOT },
    result: { type: BlockType.CAULDRON, count: 1 },
  },
  // Ender Chest
  {
    id: 'ender_chest',
    pattern: ['AAA', 'ABA', 'AAA'],
    keys: { A: BlockType.OBSIDIAN, B: ItemType.EYE_OF_ENDER },
    result: { type: BlockType.ENDER_CHEST, count: 1 },
  },
  // Jukebox
  {
    id: 'jukebox',
    pattern: ['AAA', 'ABA', 'AAA'],
    keys: { A: BlockType.WOOD_PLANKS, B: ItemType.DIAMOND },
    result: { type: BlockType.JUKEBOX, count: 1 },
  },
  // Note Block
  {
    id: 'note_block',
    pattern: ['AAA', 'ABA', 'AAA'],
    keys: { A: BlockType.WOOD_PLANKS, B: ItemType.REDSTONE },
    result: { type: BlockType.NOTE_BLOCK, count: 1 },
  },
  // Redstone Lamp
  {
    id: 'redstone_lamp',
    pattern: [' A ', 'BCB', ' A '],
    keys: { A: BlockType.GLOWSTONE, B: ItemType.REDSTONE, C: BlockType.GLOWSTONE },
    result: { type: BlockType.REDSTONE_LAMP, count: 1 },
  },
  // Daylight Sensor
  {
    id: 'daylight_sensor',
    pattern: ['AAA', 'BBB', 'CCC'],
    keys: { A: BlockType.GLASS, B: ItemType.NETHER_QUARTZ, C: BlockType.WOOD_PLANKS },
    result: { type: BlockType.DAYLIGHT_SENSOR, count: 1 },
  },
  // Tripwire Hook
  {
    id: 'tripwire_hook',
    pattern: ['A', 'B', 'C'],
    keys: { A: ItemType.IRON_INGOT, B: ItemType.STICK, C: BlockType.WOOD_PLANKS },
    result: { type: BlockType.TRIPWIRE_HOOK, count: 2 },
  },
  // Trapped Chest
  {
    id: 'trapped_chest',
    pattern: ['A', 'B'],
    keys: { A: BlockType.CHEST, B: BlockType.TRIPWIRE_HOOK },
    result: { type: BlockType.TRAPPED_CHEST, count: 1 },
  },
  // Redstone Block
  {
    id: 'redstone_block',
    pattern: ['AAA', 'AAA', 'AAA'],
    keys: { A: ItemType.REDSTONE },
    result: { type: BlockType.REDSTONE_BLOCK, count: 1 },
  },
  // Quartz Block
  {
    id: 'quartz_block',
    pattern: ['AA', 'AA'],
    keys: { A: ItemType.QUARTZ },
    result: { type: BlockType.QUARTZ_BLOCK, count: 1 },
  },
  // Glass Panes
  {
    id: 'glass_panes',
    pattern: ['AAA', 'AAA'],
    keys: { A: BlockType.GLASS },
    result: { type: BlockType.GLASS_PANE, count: 16 },
  },
  // Iron Bars
  {
    id: 'iron_bars',
    pattern: ['AAA', 'AAA'],
    keys: { A: ItemType.IRON_INGOT },
    result: { type: BlockType.IRON_BARS, count: 16 },
  },
  // Stone Bricks
  {
    id: 'stone_bricks',
    pattern: ['AA', 'AA'],
    keys: { A: BlockType.STONE },
    result: { type: BlockType.STONE_BRICKS, count: 4 },
  },
  // Bricks
  {
    id: 'bricks',
    pattern: ['AA', 'AA'],
    keys: { A: ItemType.BRICK },
    result: { type: BlockType.BRICKS, count: 1 },
  },
  // Nether Bricks
  {
    id: 'nether_bricks',
    pattern: ['AA', 'AA'],
    keys: { A: ItemType.NETHER_BRICK },
    result: { type: BlockType.NETHER_BRICKS, count: 1 },
  },
  // Sandstone
  {
    id: 'sandstone',
    pattern: ['AA', 'AA'],
    keys: { A: BlockType.SAND },
    result: { type: BlockType.SANDSTONE, count: 1 },
  },
  // Red Sandstone
  {
    id: 'red_sandstone',
    pattern: ['AA', 'AA'],
    keys: { A: BlockType.RED_SAND },
    result: { type: BlockType.RED_SANDSTONE, count: 1 },
  },
  // Prismarine
  {
    id: 'prismarine',
    pattern: ['AA', 'AA'],
    keys: { A: ItemType.PRISMARINE_SHARD },
    result: { type: BlockType.PRISMARINE, count: 1 },
  },
  // Dark Prismarine
  {
    id: 'dark_prismarine',
    pattern: ['AA', 'AA'],
    keys: { A: ItemType.PRISMARINE_SHARD, B: ItemType.INK_SAC },
    result: { type: BlockType.DARK_PRISMARINE, count: 1 },
  },
  // Sea Lantern
  {
    id: 'sea_lantern',
    pattern: ['A A', 'A A'],
    keys: { A: ItemType.PRISMARINE_CRYSTALS, B: ItemType.PRISMARINE_SHARD },
    result: { type: BlockType.SEA_LANTERN, count: 1 },
  },
  // Hay Bale
  {
    id: 'hay_bale',
    pattern: ['AAA', 'AAA', 'AAA'],
    keys: { A: ItemType.WHEAT },
    result: { type: BlockType.HAY_BLOCK, count: 1 },
  },
  // Coal Block
  {
    id: 'coal_block',
    pattern: ['AAA', 'AAA', 'AAA'],
    keys: { A: ItemType.COAL },
    result: { type: BlockType.COAL_BLOCK, count: 1 },
  },
  // Iron Block
  {
    id: 'iron_block',
    pattern: ['AAA', 'AAA', 'AAA'],
    keys: { A: ItemType.IRON_INGOT },
    result: { type: BlockType.IRON_BLOCK, count: 1 },
  },
  // Gold Block
  {
    id: 'gold_block',
    pattern: ['AAA', 'AAA', 'AAA'],
    keys: { A: ItemType.GOLD_INGOT },
    result: { type: BlockType.GOLD_BLOCK, count: 1 },
  },
  // Diamond Block
  {
    id: 'diamond_block',
    pattern: ['AAA', 'AAA', 'AAA'],
    keys: { A: ItemType.DIAMOND },
    result: { type: BlockType.DIAMOND_BLOCK, count: 1 },
  },
  // Emerald Block
  {
    id: 'emerald_block',
    pattern: ['AAA', 'AAA', 'AAA'],
    keys: { A: ItemType.EMERALD },
    result: { type: BlockType.EMERALD_BLOCK, count: 1 },
  },
  // Netherite Block
  {
    id: 'netherite_block',
    pattern: ['AAA', 'AAA', 'AAA'],
    keys: { A: ItemType.NETHERITE_INGOT },
    result: { type: BlockType.NETHERITE_BLOCK, count: 1 },
  },
  // Red Nether Bricks
  {
    id: 'red_nether_bricks',
    pattern: ['AA', 'AA'],
    keys: { A: ItemType.NETHER_BRICK, B: ItemType.NETHER_WART },
    result: { type: BlockType.RED_NETHER_BRICKS, count: 1 },
  },
  // Purpur Block
  {
    id: 'purpur_block',
    pattern: ['AA', 'AA'],
    keys: { A: ItemType.POPPED_CHORUS_FRUIT },
    result: { type: BlockType.PURPUR_BLOCK, count: 4 },
  },
  // End Stone Bricks
  {
    id: 'end_stone_bricks',
    pattern: ['AA', 'AA'],
    keys: { A: BlockType.END_STONE },
    result: { type: BlockType.END_STONE_BRICKS, count: 4 },
  },
];

export const CRAFTING_RECIPES: SimpleRecipe[] = LEGACY_RECIPES;

/** Inventory UI */
export class InventoryUI {
  // 3x3 player grid: the survival loop (and many browser Minecraft builds)
  // craft pickaxes/furnaces directly from the inventory; the placed crafting
  // table remains a 3x3 block entity for authenticity. Reverseview had this at
  // 2x2, which broke every 3x3 recipe crafted without placing a table.
  private readonly craftingSize = 3;
  private container: HTMLElement;
  private inventory: Inventory;
  private craftingGrid: (ItemStack | null)[][] = [[null, null, null], [null, null, null], [null, null, null]];
  private craftingResult: ItemStack | null = null;
  private draggedItem: ItemStack | null = null;
  private dragSource: { type: 'inventory' | 'crafting' | 'result' | 'armor'; index: number } | null = null;
  private armor: (ItemStack | null)[];
  private onClose?: () => void;
  private onChange?: () => void;
  private closed: boolean = false;
  
  constructor(inventory: Inventory, armor: (ItemStack | null)[]) {
    this.inventory = inventory;
    this.armor = armor;
    this.container = this.createInventoryElement();
    document.body.appendChild(this.container);
    this.update();
  }
  
  /** Create inventory DOM element */
  private createInventoryElement(): HTMLElement {
    const slotSize = Math.max(26, Math.min(40, Math.floor((window.innerWidth - 84) / 9)));
    const craftSlotSize = Math.max(32, Math.min(44, slotSize + 4));
    const iconSize = Math.min(32, slotSize - 8);
    const overlay = document.createElement('div');
    overlay.id = 'inventory-overlay';
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      box-sizing: border-box;
      background: rgba(0, 0, 0, 0.7);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 8px;
      z-index: 200;
      font-family: 'Minecraft', 'Minecraftia', monospace;
    `;
    
    const panel = document.createElement('div');
    panel.style.cssText = `
      background: rgba(30, 30, 30, 0.95);
      border: 2px solid #555;
      border-radius: 8px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      width: max-content;
      max-width: calc(100vw - 16px);
      max-height: calc(100vh - 16px);
      min-width: 0;
      box-sizing: border-box;
      overflow: auto;
      box-shadow: 0 0 30px rgba(0,0,0,0.8);
    `;
    
    // Title
    const title = document.createElement('h2');
    title.textContent = 'Inventory';
    title.style.cssText = `
      margin: 0;
      color: #fff;
      text-shadow: 1px 1px 0 black;
      font-size: 24px;
    `;
    panel.appendChild(title);
    
    // Main content area
    const content = document.createElement('div');
    content.style.cssText = `
      display: flex;
      gap: 16px;
      flex-wrap: wrap;
      justify-content: center;
    `;

    // Recipe book sits beside the hand-crafting grid like the vanilla screen.
    const recipeBook = document.createElement('div');
    recipeBook.id = 'recipe-book';
    recipeBook.setAttribute('aria-label', 'Recipe book');
    recipeBook.style.cssText = `
      display: none;
      align-content: start;
      grid-template-columns: repeat(4, 38px);
      gap: 4px;
      width: max-content;
      max-height: 220px;
      overflow-y: auto;
      padding: 8px;
      background: #c6c6c6;
      border: 2px solid #555;
      box-shadow: inset 2px 2px #fff, inset -2px -2px #555;
    `;
    for (const recipe of this.getHandRecipes()) {
      const recipeButton = document.createElement('button');
      recipeButton.type = 'button';
      recipeButton.className = 'recipe-book-recipe';
      recipeButton.dataset.recipeId = recipe.id;
      recipeButton.title = this.recipeName(recipe);
      recipeButton.setAttribute('aria-label', `Craft ${this.recipeName(recipe)}`);
      recipeButton.style.cssText = `
        width: 38px;
        height: 38px;
        padding: 4px;
        display: grid;
        place-items: center;
        background: #8b8b8b;
        border: 2px solid #373737;
        border-top-color: #fff;
        border-left-color: #fff;
        cursor: pointer;
        image-rendering: pixelated;
      `;
      const recipeIcon = document.createElement('span');
      recipeIcon.className = 'recipe-book-icon';
      recipeIcon.style.cssText = `
        width: 26px;
        height: 26px;
        background-position: center;
        background-size: contain;
        background-repeat: no-repeat;
        image-rendering: pixelated;
      `;
      recipeIcon.style.backgroundImage = getItemIcon(recipe.result.type);
      recipeButton.appendChild(recipeIcon);
      recipeButton.addEventListener('click', () => this.placeRecipe(recipe));
      recipeBook.appendChild(recipeButton);
    }
    content.appendChild(recipeBook);
    
    // Left side - crafting
    const craftingArea = document.createElement('div');
    craftingArea.style.cssText = `
      display: flex;
      flex-direction: column;
      gap: 12px;
      align-items: center;
    `;
    
    // Player inventory uses the vanilla 2x2 hand-crafting grid.
    const craftingGrid = document.createElement('div');
    craftingGrid.id = 'crafting-grid';
    craftingGrid.style.cssText = `
      display: grid;
      grid-template-columns: repeat(2, ${craftSlotSize}px);
      grid-template-rows: repeat(2, ${craftSlotSize}px);
      gap: 4px;
      background: rgba(0,0,0,0.3);
      padding: 8px;
      border-radius: 4px;
      border: 1px solid #444;
    `;
    
    for (let y = 0; y < this.craftingSize; y++) {
      for (let x = 0; x < this.craftingSize; x++) {
        const slot = this.createCraftingSlot(x, y, craftSlotSize);
        craftingGrid.appendChild(slot);
      }
    }

    const craftingHeader = document.createElement('div');
    craftingHeader.style.cssText = 'display:flex; align-items:center; gap:8px;';
    const recipeBookToggle = document.createElement('button');
    recipeBookToggle.type = 'button';
    recipeBookToggle.id = 'recipe-book-toggle';
    recipeBookToggle.title = 'Recipe book';
    recipeBookToggle.setAttribute('aria-label', 'Toggle recipe book');
    recipeBookToggle.style.cssText = `
      width: 38px;
      height: 38px;
      padding: 5px;
      display: grid;
      place-items: center;
      background: #8b8b8b;
      border: 2px solid #373737;
      border-top-color: #fff;
      border-left-color: #fff;
      cursor: pointer;
    `;
    const recipeBookIcon = document.createElement('span');
    recipeBookIcon.style.cssText = `
      width: 24px;
      height: 24px;
      background: ${getItemIcon(ItemType.BOOK)} center / contain no-repeat;
      image-rendering: pixelated;
    `;
    recipeBookToggle.appendChild(recipeBookIcon);
    recipeBookToggle.addEventListener('click', () => {
      recipeBook.style.display = recipeBook.style.display === 'grid' ? 'none' : 'grid';
      this.updateRecipeBook();
    });
    craftingHeader.append(recipeBookToggle, craftingGrid);
    craftingArea.appendChild(craftingHeader);
    
    // Crafting result
    const resultSlot = document.createElement('div');
    resultSlot.id = 'crafting-result';
    resultSlot.style.cssText = `
      width: ${craftSlotSize}px;
      height: ${craftSlotSize}px;
      background: rgba(0,0,0,0.3);
      border: 2px dashed #666;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
    `;
    
    const resultArrow = document.createElement('div');
    resultArrow.style.cssText = `
      position: absolute;
      left: -30px;
      width: 24px;
      height: 24px;
      background: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M8.59 16.58L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.42z" fill="white"/></svg>');
      background-size: contain;
      pointer-events: none;
    `;
    resultSlot.appendChild(resultArrow);
    
    const resultIcon = document.createElement('div');
    resultIcon.className = 'result-icon';
    resultIcon.style.cssText = `
      width: ${craftSlotSize - 8}px;
      height: ${craftSlotSize - 8}px;
      background-size: ${craftSlotSize - 8}px ${craftSlotSize - 8}px;
      background-position: center;
      background-repeat: no-repeat;
      image-rendering: pixelated;
    `;
    resultSlot.appendChild(resultIcon);
    
    const resultCount = document.createElement('span');
    resultCount.className = 'result-count';
    resultCount.style.cssText = `
      position: absolute;
      bottom: 2px;
      right: 2px;
      font-size: 12px;
      color: white;
      text-shadow: 1px 1px 0 black;
    `;
    resultSlot.appendChild(resultCount);
    
    craftingArea.appendChild(resultSlot);
    
    content.appendChild(craftingArea);
    
    // Right side - player inventory
    const playerInventory = document.createElement('div');
    playerInventory.style.cssText = `
      display: flex;
      flex-direction: column;
      gap: 8px;
    `;
    
    // Armor slots
    const armorSlots = document.createElement('div');
    armorSlots.style.cssText = `
      display: flex;
      gap: 4px;
      justify-content: center;
    `;
    
    const armorTypes = ['Helmet', 'Chestplate', 'Leggings', 'Boots'];
    armorTypes.forEach((type, i) => {
      const slot = document.createElement('div');
      slot.className = 'armor-slot';
      slot.dataset.index = i.toString();
      slot.style.cssText = `
        width: ${slotSize}px;
        height: ${slotSize}px;
        background: rgba(0,0,0,0.3);
        border: 1px solid #444;
        border-radius: 3px;
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
      `;
      
      const icon = document.createElement('div');
      icon.className = 'armor-icon';
      icon.style.cssText = `
        width: ${iconSize}px;
        height: ${iconSize}px;
        background-size: ${iconSize}px ${iconSize}px;
        background-position: center;
        background-repeat: no-repeat;
        image-rendering: pixelated;
        opacity: 0.3;
      `;
      slot.addEventListener('click', () => this.onArmorSlotClick(i));
      slot.appendChild(icon);
      armorSlots.appendChild(slot);
    });
    
    playerInventory.appendChild(armorSlots);
    
    // Main inventory (3 rows of 9)
    const mainInventory = document.createElement('div');
    mainInventory.id = 'main-inventory';
    mainInventory.style.cssText = `
      display: grid;
      grid-template-columns: repeat(9, ${slotSize}px);
      grid-template-rows: repeat(3, ${slotSize}px);
      gap: 4px;
      background: rgba(0,0,0,0.3);
      padding: 8px;
      border-radius: 4px;
      border: 1px solid #444;
    `;
    
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 9; x++) {
        const slot = this.createInventorySlot(y * 9 + x + 9, slotSize, iconSize); // Skip hotbar (0-8)
        mainInventory.appendChild(slot);
      }
    }
    
    playerInventory.appendChild(mainInventory);
    
    // Hotbar
    const hotbar = document.createElement('div');
    hotbar.id = 'hotbar-inventory';
    hotbar.style.cssText = `
      display: grid;
      grid-template-columns: repeat(9, ${slotSize}px);
      gap: 4px;
      background: rgba(0,0,0,0.3);
      padding: 8px;
      border-radius: 4px;
      border: 1px solid #444;
    `;
    
    for (let i = 0; i < 9; i++) {
      const slot = this.createInventorySlot(i, slotSize, iconSize);
      hotbar.appendChild(slot);
    }
    
    playerInventory.appendChild(hotbar);
    
    content.appendChild(playerInventory);
    panel.appendChild(content);
    
    // Close button
    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close (E)';
    closeBtn.style.cssText = `
      padding: 10px 20px;
      background: #c00;
      border: none;
      color: white;
      cursor: pointer;
      font-family: inherit;
      font-size: 16px;
      border-radius: 4px;
      align-self: center;
    `;
    closeBtn.addEventListener('click', () => this.close());
    panel.appendChild(closeBtn);
    
    overlay.appendChild(panel);
    
    // Close on overlay click
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });
    
    // E/Escape are owned by the game shell; no persistent document listener here.
    return overlay;
  }
  
  /** Create crafting grid slot */
  private createCraftingSlot(x: number, y: number, slotSize: number): HTMLElement {
    const slot = document.createElement('div');
    slot.className = 'crafting-slot';
    slot.dataset.x = x.toString();
    slot.dataset.y = y.toString();
    slot.style.cssText = `
      width: ${slotSize}px;
      height: ${slotSize}px;
      background: rgba(255,255,255,0.05);
      border: 1px solid #444;
      border-radius: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      cursor: pointer;
    `;
    
    const icon = document.createElement('div');
    icon.className = 'slot-icon';
    icon.style.cssText = `
      width: ${slotSize - 8}px;
      height: ${slotSize - 8}px;
      background-size: ${slotSize - 8}px ${slotSize - 8}px;
      background-position: center;
      background-repeat: no-repeat;
      image-rendering: pixelated;
    `;
    slot.appendChild(icon);
    
    const count = document.createElement('span');
    count.className = 'slot-count';
    count.style.cssText = `
      position: absolute;
      bottom: 1px;
      right: 2px;
      font-size: 11px;
      color: white;
      text-shadow: 1px 1px 0 black;
    `;
    slot.appendChild(count);
    
    slot.addEventListener('click', (e) => this.onCraftingSlotClick(x, y, e));
    slot.addEventListener('contextmenu', (e) => this.onCraftingSlotRightClick(x, y, e));
    
    return slot;
  }
  
  /** Create inventory slot */
  private createInventorySlot(index: number, slotSize: number, iconSize: number): HTMLElement {
    const slot = document.createElement('div');
    slot.className = 'inventory-slot';
    slot.dataset.index = index.toString();
    slot.style.cssText = `
      width: ${slotSize}px;
      height: ${slotSize}px;
      background: rgba(255,255,255,0.05);
      border: 1px solid #444;
      border-radius: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      cursor: pointer;
    `;
    
    if (index < 9) {
      slot.style.border = '2px solid #666';
    }
    
    const icon = document.createElement('div');
    icon.className = 'slot-icon';
    icon.style.cssText = `
      width: ${iconSize}px;
      height: ${iconSize}px;
      background-size: ${iconSize}px ${iconSize}px;
      background-position: center;
      background-repeat: no-repeat;
      image-rendering: pixelated;
    `;
    slot.appendChild(icon);
    
    const count = document.createElement('span');
    count.className = 'slot-count';
    count.style.cssText = `
      position: absolute;
      bottom: 1px;
      right: 2px;
      font-size: 11px;
      color: white;
      text-shadow: 1px 1px 0 black;
    `;
    slot.appendChild(count);
    
    const dur = document.createElement('div');
    dur.className = 'slot-durability';
    dur.style.cssText = 'position:absolute;bottom:0;left:0;height:2px;width:0;background:#3fbc3f;pointer-events:none;display:none;';
    slot.appendChild(dur);
    
    slot.addEventListener('click', (e) => this.onInventorySlotClick(index, e));
    slot.addEventListener('contextmenu', (e) => this.onInventorySlotRightClick(index, e));
    
    return slot;
  }
  
  /** Handle crafting slot left click */
  private onCraftingSlotClick(x: number, y: number, event: MouseEvent): void {
    const index = y * this.craftingSize + x;
    const slot = this.craftingGrid[y][x];
    
    if (event.shiftKey) {
      if (slot) {
        this.moveItemToInventory(slot);
        this.craftingGrid[y][x] = null;
        this.updateCraftingResult();
      }
    } else if (this.draggedItem) {
      if (!slot || this.canStack(slot, this.draggedItem)) {
        this.placeDraggedItem('crafting', index);
      }
    } else if (slot) {
      this.pickupItem('crafting', index, slot);
    }
    
    this.update();
  }
  
  /** Handle crafting slot right click */
  private onCraftingSlotRightClick(x: number, y: number, event: MouseEvent): void {
    event.preventDefault();
    const index = y * this.craftingSize + x;
    const slot = this.craftingGrid[y][x];
    
    if (this.draggedItem) {
      if (!slot || (this.canStack(slot, this.draggedItem) && slot.count < 64)) {
        this.placeSingleDraggedItem('crafting', index);
      }
    } else if (slot) {
      this.pickupHalf('crafting', index, slot);
    }
    
    this.update();
  }
  
  /** Handle inventory slot left click */
  private onInventorySlotClick(index: number, event: MouseEvent): void {
    const slot = this.inventory.slots[index];
    
    if (event.shiftKey) {
      if (slot) {
        this.moveItemToCrafting(slot, index);
      }
    } else if (this.draggedItem) {
      if (!slot || this.canStack(slot, this.draggedItem)) {
        this.placeDraggedItem('inventory', index);
      }
    } else if (slot) {
      this.pickupItem('inventory', index, slot);
    }
    
    this.update();
  }
  
  /** Handle inventory slot right click */
  private onInventorySlotRightClick(index: number, event: MouseEvent): void {
    event.preventDefault();
    const slot = this.inventory.slots[index];
    
    if (this.draggedItem) {
      if (!slot || (this.canStack(slot, this.draggedItem) && slot.count < 64)) {
        this.placeSingleDraggedItem('inventory', index);
      }
    } else if (slot) {
      this.pickupHalf('inventory', index, slot);
    }
    
    this.update();
  }
  
  /** Click an armor slot: drag a matching piece to equip (swap), or click to unequip. */
  private onArmorSlotClick(index: number): void {
    const slotOrder = ['helmet', 'chestplate', 'leggings', 'boots'] as const;
    const requiredSlot = slotOrder[index];
    const current = this.armor[index];
    if (this.draggedItem) {
      const itemSlot = getArmorSlot(Number(this.draggedItem.type));
      if (itemSlot === requiredSlot) {
        const previous = current;
        this.armor[index] = this.draggedItem;
        this.draggedItem = previous;
        this.dragSource = previous ? { type: 'armor', index } : null;
      }
    } else if (current && current.count > 0) {
      this.draggedItem = { ...current };
      this.dragSource = { type: 'armor', index };
      this.armor[index] = null;
    }
    this.update();
    this.onChange?.();
  }

  /** Pick up item from slot */
  private pickupItem(source: 'inventory' | 'crafting' | 'result', index: number, item: ItemStack): void {
    this.draggedItem = { ...item };
    this.dragSource = { type: source, index };
    
    if (source === 'inventory') {
      this.inventory.slots[index] = null;
    } else if (source === 'crafting') {
      const y = Math.floor(index / this.craftingSize);
      const x = index % this.craftingSize;
      this.craftingGrid[y][x] = null;
      this.updateCraftingResult();
    } else if (source === 'result') {
      this.craftingResult = null;
    }
    
    this.updateCursor();
  }
  
  /** Pick up half of item stack */
  private pickupHalf(source: 'inventory' | 'crafting' | 'result', index: number, item: ItemStack): void {
    const half = Math.ceil(item.count / 2);
    this.draggedItem = { type: item.type, count: half, damage: item.damage, nbt: item.nbt };
    this.dragSource = { type: source, index };
    
    item.count -= half;
    if (item.count <= 0) {
      if (source === 'inventory') {
        this.inventory.slots[index] = null;
      } else if (source === 'crafting') {
        const y = Math.floor(index / this.craftingSize);
        const x = index % this.craftingSize;
        this.craftingGrid[y][x] = null;
        this.updateCraftingResult();
      }
    }
    
    this.updateCursor();
  }
  
  /** Place dragged item */
  private placeDraggedItem(target: 'inventory' | 'crafting', index: number): void {
    if (!this.draggedItem || !this.dragSource) return;
    
    if (target === 'inventory') {
      const slot = this.inventory.slots[index];
      if (slot && this.canStack(slot, this.draggedItem)) {
        const space = 64 - slot.count;
        const move = Math.min(space, this.draggedItem.count);
        slot.count += move;
        this.draggedItem.count -= move;
        if (this.draggedItem.count <= 0) {
          this.draggedItem = null;
          this.dragSource = null;
        }
      } else if (!slot) {
        this.inventory.slots[index] = this.draggedItem;
        this.draggedItem = null;
        this.dragSource = null;
      }
    } else if (target === 'crafting') {
      const y = Math.floor(index / this.craftingSize);
      const x = index % this.craftingSize;
      const slot = this.craftingGrid[y][x];
      if (slot && this.canStack(slot, this.draggedItem)) {
        const space = 64 - slot.count;
        const move = Math.min(space, this.draggedItem.count);
        slot.count += move;
        this.draggedItem.count -= move;
        if (this.draggedItem.count <= 0) {
          this.draggedItem = null;
          this.dragSource = null;
        }
        this.updateCraftingResult();
      } else if (!slot) {
        this.craftingGrid[y][x] = this.draggedItem;
        this.draggedItem = null;
        this.dragSource = null;
        this.updateCraftingResult();
      }
    }
    
    this.updateCursor();
  }
  
  /** Place single dragged item */
  private placeSingleDraggedItem(target: 'inventory' | 'crafting', index: number): void {
    if (!this.draggedItem || !this.dragSource) return;
    
    const singleItem = { ...this.draggedItem, count: 1 };
    this.draggedItem.count--;
    if (this.draggedItem.count <= 0) {
      this.draggedItem = null;
      this.dragSource = null;
    }
    
    if (target === 'inventory') {
      const slot = this.inventory.slots[index];
      if (slot && this.canStack(slot, singleItem)) {
        slot.count++;
      } else if (!slot) {
        this.inventory.slots[index] = singleItem;
      } else if (this.draggedItem) {
        this.draggedItem.count++;
      }
    } else if (target === 'crafting') {
      const y = Math.floor(index / this.craftingSize);
      const x = index % this.craftingSize;
      const slot = this.craftingGrid[y][x];
      if (slot && this.canStack(slot, singleItem)) {
        slot.count++;
        this.updateCraftingResult();
      } else if (!slot) {
        this.craftingGrid[y][x] = singleItem;
        this.updateCraftingResult();
      } else if (this.draggedItem) {
        this.draggedItem.count++;
      }
    }
    
    this.updateCursor();
  }
  
  /** Move item from crafting to inventory */
  private moveItemToInventory(item: ItemStack): void {
    for (let i = 0; i < this.inventory.size; i++) {
      const slot = this.inventory.slots[i];
      if (slot && this.canStack(slot, item)) {
        const space = 64 - slot.count;
        const move = Math.min(space, item.count);
        slot.count += move;
        item.count -= move;
        if (item.count <= 0) return;
      }
    }
    
    for (let i = 0; i < this.inventory.size; i++) {
      if (!this.inventory.slots[i]) {
        this.inventory.slots[i] = { ...item };
        return;
      }
    }
  }
  
  /** Move item from inventory to crafting */
  private moveItemToCrafting(item: ItemStack, invIndex: number): void {
    for (let y = 0; y < this.craftingSize; y++) {
      for (let x = 0; x < this.craftingSize; x++) {
        if (!this.craftingGrid[y][x]) {
          this.craftingGrid[y][x] = { ...item };
          this.inventory.slots[invIndex] = null;
          this.updateCraftingResult();
          return;
        }
      }
    }
  }
  
  /** Check if items can stack */
  private canStack(a: ItemStack, b: ItemStack): boolean {
    return a.type === b.type && a.damage === b.damage;
  }
  
  /** Update crafting result based on grid */
  private updateCraftingResult(): void {
    for (const recipe of CRAFTING_RECIPES) {
      if (this.matchesRecipe(recipe)) {
        this.craftingResult = { ...recipe.result };
        return;
      }
    }
    this.craftingResult = null;
  }
  
  /** Check if crafting grid matches recipe */
  private matchesRecipe(recipe: SimpleRecipe): boolean {
    return matchesCraftingRecipe(this.craftingGrid, recipe);
  }
  
  /** Take crafting result */
  private takeCraftingResult(): void {
    if (!this.craftingResult) return;
    
    let canFit = false;
    for (let i = 0; i < this.inventory.size; i++) {
      const slot = this.inventory.slots[i];
      if (!slot || (this.canStack(slot, this.craftingResult) && slot.count < 64)) {
        canFit = true;
        break;
      }
    }
    
    if (!canFit) return;
    
    // Consume ingredients
    for (const recipe of CRAFTING_RECIPES) {
      if (this.matchesRecipe(recipe)) {
        for (let y = 0; y < this.craftingSize; y++) {
          for (let x = 0; x < this.craftingSize; x++) {
            const item = this.craftingGrid[y][x];
            if (item) {
              item.count--;
              if (item.count <= 0) {
                this.craftingGrid[y][x] = null;
              }
            }
          }
        }
        break;
      }
    }
    
    this.addToInventory(this.craftingResult);
    this.craftingResult = null;
    this.updateCraftingResult();
  }
  
  /** Add item to inventory */
  private addToInventory(item: ItemStack): boolean {
    for (let i = 0; i < this.inventory.size; i++) {
      const slot = this.inventory.slots[i];
      if (slot && this.canStack(slot, item)) {
        const space = 64 - slot.count;
        const add = Math.min(space, item.count);
        slot.count += add;
        item.count -= add;
        if (item.count === 0) return true;
      }
    }
    
    for (let i = 0; i < this.inventory.size; i++) {
      if (!this.inventory.slots[i]) {
        // Decrement the source by what moved (mirrors the stacking branch) so
        // callers can rely on the remainder — same dupe bug class as the
        // controller's collectDroppedItems path.
        const moved = Math.min(64, item.count);
        this.inventory.slots[i] = { ...item, count: moved };
        item.count -= moved;
        return true;
      }
    }
    
    return false;
  }
  
  /** Update cursor with dragged item */
  private updateCursor(): void {
    const container = this.container;
    let cursor = container.querySelector('.drag-cursor') as HTMLElement;
    
    if (this.draggedItem) {
      if (!cursor) {
        cursor = document.createElement('div');
        cursor.className = 'drag-cursor';
        cursor.style.cssText = `
          position: fixed;
          width: 32px;
          height: 32px;
          pointer-events: none;
          z-index: 1000;
          background-size: 32px 32px;
          background-position: center;
          background-repeat: no-repeat;
          image-rendering: pixelated;
          transform: translate(-50%, -50%);
        `;
        container.appendChild(cursor);
      }
      
      cursor.style.backgroundImage = getItemIcon(this.draggedItem.type);
      
      const moveHandler = (e: MouseEvent) => {
        cursor.style.left = `${e.clientX}px`;
        cursor.style.top = `${e.clientY}px`;
      };
      
      document.addEventListener('mousemove', moveHandler);
      cursor.dataset.handler = 'true';
      
      const cleanup = () => {
        document.removeEventListener('mousemove', moveHandler);
        if (cursor.parentNode) cursor.remove();
      };
      
      (cursor as any).cleanup = cleanup;
    } else if (cursor) {
      if ((cursor as any).cleanup) (cursor as any).cleanup();
      cursor.remove();
    }
  }
  
  /** Update UI */
  update(): void {
    this.updateRecipeBook();
    const craftingGrid = this.container.querySelector('#crafting-grid');
    if (craftingGrid) {
      const slots = craftingGrid.querySelectorAll('.crafting-slot');
      slots.forEach((slot) => {
        const x = parseInt((slot as HTMLElement).dataset.x!);
        const y = parseInt((slot as HTMLElement).dataset.y!);
        const item = this.craftingGrid[y][x];
        const icon = slot.querySelector('.slot-icon') as HTMLElement;
        const count = slot.querySelector('.slot-count') as HTMLElement;
        
        if (item) {
          icon.style.backgroundImage = getItemIcon(item.type);
          count.textContent = item.count > 1 ? item.count.toString() : '';
        } else {
          icon.style.backgroundImage = '';
          count.textContent = '';
        }
      });
    }
    
    const resultSlot = this.container.querySelector('#crafting-result');
    if (resultSlot) {
      const icon = resultSlot.querySelector('.result-icon') as HTMLElement;
      const count = resultSlot.querySelector('.result-count') as HTMLElement;
      
      if (this.craftingResult) {
        icon.style.backgroundImage = getItemIcon(this.craftingResult.type);
        count.textContent = this.craftingResult.count > 1 ? this.craftingResult.count.toString() : '';
        const resultSlotEl = resultSlot as HTMLElement;
        resultSlotEl.style.borderColor = '#0f0';
        resultSlotEl.style.cursor = 'pointer';
        
        resultSlotEl.onclick = () => {
          this.takeCraftingResult();
          this.update();
        };
      } else {
        icon.style.backgroundImage = '';
        count.textContent = '';
        const resultSlotEl = resultSlot as HTMLElement;
        resultSlotEl.style.borderColor = '#666';
        resultSlotEl.style.cursor = 'default';
        resultSlotEl.onclick = null;
      }
    }
    
    const inventorySlots = this.container.querySelectorAll('.inventory-slot');
    inventorySlots.forEach((slot) => {
      const index = parseInt((slot as HTMLElement).dataset.index!);
      const item = this.inventory.slots[index];
      const icon = slot.querySelector('.slot-icon') as HTMLElement;
      const count = slot.querySelector('.slot-count') as HTMLElement;
      
      const dur = slot.querySelector('.slot-durability') as HTMLElement | null;
      if (item) {
        icon.style.backgroundImage = getItemIcon(item.type);
        count.textContent = item.count > 1 ? item.count.toString() : '';
        if (dur) {
          const frac = getDurabilityFraction(item);
          if (frac !== null) {
            dur.style.display = 'block';
            dur.style.width = (frac * 100) + '%';
            dur.style.background = frac > 0.5 ? '#3fbc3f' : frac > 0.2 ? '#d6b03f' : '#d63f3f';
          } else {
            dur.style.display = 'none';
          }
        }
      } else {
        icon.style.backgroundImage = '';
        count.textContent = '';
        if (dur) dur.style.display = 'none';
      }
    });
    
    const armorSlots = this.container.querySelectorAll('.armor-slot');
    armorSlots.forEach((slot) => {
      const el = slot as HTMLElement;
      const index = parseInt(el.dataset.index ?? '0', 10);
      const icon = el.querySelector('.armor-icon') as HTMLElement;
      const piece = this.armor[index];
      if (piece && piece.count > 0) {
        icon.style.backgroundImage = getItemIcon(piece.type);
        icon.style.opacity = '1';
      } else {
        icon.style.backgroundImage = '';
        icon.style.opacity = '0.3';
      }
    });
  }

  private getHandRecipes(): SimpleRecipe[] {
    return CRAFTING_RECIPES.filter(recipe =>
      recipe.pattern.length <= this.craftingSize &&
      Math.max(...recipe.pattern.map(row => row.length)) <= this.craftingSize,
    );
  }

  private recipeName(recipe: SimpleRecipe): string {
    const type = recipe.result.type;
    const raw = getBlockDefinition(type as BlockType)?.name ?? ItemType[type] ?? BlockType[type] ?? `Item ${type}`;
    return raw.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
  }

  private recipeRequirements(recipe: SimpleRecipe): Map<number, number> {
    const needed = new Map<number, number>();
    for (const row of recipe.pattern) {
      for (const key of row) {
        if (key === ' ') continue;
        const type = recipe.keys[key];
        if (type !== undefined) needed.set(type, (needed.get(type) ?? 0) + 1);
      }
    }
    return needed;
  }

  private recipeAvailable(recipe: SimpleRecipe): boolean {
    for (const [type, required] of this.recipeRequirements(recipe)) {
      const available = this.inventory.slots.reduce((total, item) => total + (item?.type === type ? item.count : 0), 0);
      if (available < required) return false;
    }
    return true;
  }

  private updateRecipeBook(): void {
    const buttons = this.container.querySelectorAll<HTMLButtonElement>('.recipe-book-recipe');
    buttons.forEach(button => {
      const recipe = this.getHandRecipes().find(item => item.id === button.dataset.recipeId);
      const available = recipe ? this.recipeAvailable(recipe) : false;
      button.disabled = !available;
      button.style.opacity = available ? '1' : '0.45';
      button.style.filter = available ? 'none' : 'grayscale(0.65)';
    });
  }

  private placeRecipe(recipe: SimpleRecipe): void {
    const currentIngredients = this.craftingGrid.flat().filter((item): item is ItemStack => item !== null);
    if (!canAddItems(this.inventory, currentIngredients)) return;
    for (const item of currentIngredients) addItem(this.inventory, { ...item });
    for (let y = 0; y < this.craftingSize; y++) {
      for (let x = 0; x < this.craftingSize; x++) this.craftingGrid[y][x] = null;
    }

    if (!this.recipeAvailable(recipe)) {
      this.updateCraftingResult();
      this.update();
      this.onChange?.();
      return;
    }

    for (let y = 0; y < recipe.pattern.length; y++) {
      for (let x = 0; x < recipe.pattern[y].length; x++) {
        const key = recipe.pattern[y][x];
        if (key === ' ') continue;
        const type = recipe.keys[key];
        if (type === undefined) continue;
        const inventoryIndex = this.inventory.slots.findIndex(item => item?.type === type && item.count > 0);
        if (inventoryIndex < 0) continue;
        const item = this.inventory.slots[inventoryIndex]!;
        item.count--;
        if (item.count <= 0) this.inventory.slots[inventoryIndex] = null;
        this.craftingGrid[y][x] = { type, count: 1 };
      }
    }

    this.updateCraftingResult();
    this.update();
    this.onChange?.();
  }
  
  /** Set close callback */
  setOnClose(callback: () => void): void {
    this.onClose = callback;
  }
  
  /** Set change callback */
  setOnChange(callback: () => void): void {
    this.onChange = callback;
  }
  
  /** Close inventory */
  close(): void {
    if (this.closed) return;
    const returning: ItemStack[] = [];
    if (this.draggedItem) returning.push(this.draggedItem);
    for (const row of this.craftingGrid) for (const item of row) if (item) returning.push(item);
    // Keep the window open rather than deleting items when nothing can fit.
    if (!canAddItems(this.inventory, returning)) {
      this.update();
      return;
    }
    for (const item of returning) addItem(this.inventory, item);

    this.closed = true;
    this.draggedItem = null;
    this.dragSource = null;
    for (let y = 0; y < this.craftingSize; y++) for (let x = 0; x < this.craftingSize; x++) this.craftingGrid[y][x] = null;
    // The result preview is not an item until takeCraftingResult() consumes ingredients.
    this.craftingResult = null;
    this.updateCursor();
    this.container.remove();
    this.onChange?.();
    this.onClose?.();
  }
  
  /** Get inventory */
  getInventory(): Inventory {
    return this.inventory;
  }
}
