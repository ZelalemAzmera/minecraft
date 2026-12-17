import { BlockType, Inventory, ItemStack, ItemType } from '../types';

export interface CraftingGridRecipe {
  id: string;
  pattern: string[];
  keys: Record<string, BlockType | ItemType>;
  result: ItemStack;
}

export type CraftingGrid = (ItemStack | null)[][];

/** Match a shaped recipe anywhere in a 3x3 grid without accepting extra items. */
export function matchesRecipe(grid: CraftingGrid, recipe: CraftingGridRecipe): boolean {
  const height = recipe.pattern.length;
  const width = Math.max(...recipe.pattern.map(row => row.length));
  if (height < 1 || width < 1 || height > 3 || width > 3) return false;

  for (let offsetY = 0; offsetY <= 3 - height; offsetY++) {
    for (let offsetX = 0; offsetX <= 3 - width; offsetX++) {
      let matches = true;
      for (let y = 0; y < 3 && matches; y++) {
        for (let x = 0; x < 3 && matches; x++) {
          const item = grid[y]?.[x] ?? null;
          const patternY = y - offsetY;
          const patternX = x - offsetX;
          const key = patternY >= 0 && patternY < height && patternX >= 0 && patternX < (recipe.pattern[patternY]?.length ?? 0)
            ? recipe.pattern[patternY][patternX]
            : ' ';
          if (key === ' ') {
            if (item) matches = false;
          } else {
            const expected = recipe.keys[key];
            if (expected === undefined || !item || item.type !== expected) matches = false;
          }
        }
      }
      if (matches) return true;
    }
  }
  return false;
}

export function findMatchingRecipe(grid: CraftingGrid, recipes: CraftingGridRecipe[]): CraftingGridRecipe | null {
  return recipes.find(recipe => matchesRecipe(grid, recipe)) ?? null;
}

function canStack(a: ItemStack, b: ItemStack): boolean {
  return a.type === b.type && a.damage === b.damage;
}

/** Non-mutating capacity check. */
export function canAddItem(inventory: Inventory, item: ItemStack): boolean {
  let remaining = item.count;
  for (const slot of inventory.slots) {
    if (slot && canStack(slot, item)) remaining -= Math.max(0, Math.min(64 - slot.count, remaining));
    if (remaining <= 0) return true;
  }
  for (const slot of inventory.slots) {
    if (!slot) return true;
  }
  return false;
}

/** Check a group of returned items against shared remaining capacity. */
export function canAddItems(inventory: Inventory, items: ItemStack[]): boolean {
  const simulated: Inventory = { size: inventory.size, slots: inventory.slots.map(slot => slot ? { ...slot } : null) };
  for (const item of items) {
    if (!canAddItem(simulated, item) || !addItem(simulated, item)) return false;
  }
  return true;
}

/** Insert as much as possible; returns true only when the entire stack fits. */
export function addItem(inventory: Inventory, item: ItemStack): boolean {
  let remaining = item.count;
  for (const slot of inventory.slots) {
    if (slot && canStack(slot, item) && slot.count < 64) {
      const moved = Math.min(64 - slot.count, remaining);
      slot.count += moved;
      remaining -= moved;
      if (remaining === 0) return true;
    }
  }
  for (let i = 0; i < inventory.slots.length && remaining > 0; i++) {
    if (!inventory.slots[i]) {
      const moved = Math.min(64, remaining);
      inventory.slots[i] = { ...item, count: moved };
      remaining -= moved;
    }
  }
  return remaining === 0;
}

export function consumeIngredients(grid: CraftingGrid): void {
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      const item = grid[y][x];
      if (!item) continue;
      item.count--;
      if (item.count <= 0) grid[y][x] = null;
    }
  }
}
