import { BlockEntity, BlockType, ItemStack, ItemType } from '../types';
import { getBlockDefinition } from './blocks';

/** Ticks required to smelt one item (10 seconds at 20 TPS, like Minecraft). */
export const FURNACE_COOK_TIME = 200;

/** Original smelting recipes supported by this compact survival game. */
const LEGACY_SMELTING_RECIPES: Record<number, number> = {
  [BlockType.IRON_ORE]: ItemType.IRON_INGOT,
  [BlockType.GOLD_ORE]: ItemType.GOLD_INGOT,
  [BlockType.SAND]: BlockType.GLASS,
  [BlockType.COBBLESTONE]: BlockType.STONE,
  [BlockType.WOOD_LOG]: ItemType.CHARCOAL,
  [ItemType.RAW_BEEF]: ItemType.COOKED_BEEF,
  [ItemType.RAW_PORKCHOP]: ItemType.COOKED_PORKCHOP,
  [ItemType.RAW_CHICKEN]: ItemType.COOKED_CHICKEN,
  [ItemType.RAW_MUTTON]: ItemType.COOKED_MUTTON,
  [ItemType.RAW_RABBIT]: ItemType.COOKED_RABBIT,
  [ItemType.RAW_COD]: ItemType.COOKED_COD,
  [ItemType.RAW_SALMON]: ItemType.COOKED_SALMON,
};

/** Burn times (ticks) for non-block fuel items. */
const ITEM_FUEL: Record<number, number> = {
  [ItemType.COAL]: 1600,
  [ItemType.CHARCOAL]: 1600,
  [ItemType.STICK]: 100,
};

/** Input item -> output item. */
const SMELTING_RECIPES: Record<number, { output: number; count: number }> = {};
for (const [input, output] of Object.entries(LEGACY_SMELTING_RECIPES)) {
  const key = Number(input);
  SMELTING_RECIPES[key] = { output, count: 1 };
}

export function getSmeltingResult(inputType: number): number | null {
  return SMELTING_RECIPES[inputType]?.output ?? null;
}

export function getSmeltingCount(inputType: number): number {
  return SMELTING_RECIPES[inputType]?.count ?? 1;
}

/** Burn time in ticks for a fuel item stack type (0 = not a fuel). */
export function getFuelBurnTime(type: number): number {
  const itemBurn = ITEM_FUEL[type];
  if (itemBurn) return itemBurn;

  // Wooden tools (pickaxe, axe, shovel, hoe, sword) smelt one item each.
  if (type >= ItemType.WOODEN_PICKAXE && type <= ItemType.WOODEN_SWORD) {
    const slotInGroup = (type - ItemType.WOODEN_PICKAXE) % 5;
    if (slotInGroup === 0) return 200;
  }

  const def = getBlockDefinition(type as BlockType);
  if (def && def.burnTime > 0) return def.burnTime;
  return 0;
}

/** Slots in a furnace block entity: 0 input, 1 fuel, 2 output. */
export function getFurnaceInventory(blockEntity: BlockEntity): (ItemStack | null)[] {
  let inv = blockEntity.data.inventory as (ItemStack | null)[] | undefined;
  if (!inv) {
    inv = [null, null, null];
    blockEntity.data.inventory = inv;
  }
  while (inv.length < 3) inv.push(null);
  return inv;
}

/** Advance a furnace block entity by one simulation tick. */
export function tickFurnace(blockEntity: BlockEntity): void {
  const inv = getFurnaceInventory(blockEntity);
  const data = blockEntity.data;

  let fuelTime = (data.fuelTime as number) || 0;
  let maxFuelTime = (data.maxFuelTime as number) || 0;
  let cookTime = (data.cookTime as number) || 0;

  const input = inv[0];
  const fuel = inv[1];
  const output = inv[2];
  const resultType = input && input.count > 0 ? getSmeltingResult(input.type) : null;
  const canSmelt = resultType !== null &&
    (!output || (output.type === resultType && output.count < 64));

  // Light fresh fuel only when there is something to smelt. Existing fuel keeps
  // burning down even if the input is removed, matching furnace behaviour.
  if (fuelTime <= 0 && canSmelt && fuel && fuel.count > 0) {
    const burnTime = getFuelBurnTime(fuel.type);
    if (burnTime > 0) {
      fuelTime = burnTime;
      maxFuelTime = burnTime;
      fuel.count--;
      if (fuel.count <= 0) inv[1] = null;
    }
  }

  if (fuelTime > 0) {
    fuelTime--;
    if (canSmelt && resultType !== null && input) {
      cookTime++;
      if (cookTime >= FURNACE_COOK_TIME) {
        cookTime = 0;
        input.count--;
        if (input.count <= 0) inv[0] = null;
        const resultCount = getSmeltingCount(input.type);
        if (output) {
          output.count += resultCount;
        } else {
          inv[2] = { type: resultType as BlockType | ItemType, count: resultCount };
        }
      }
    } else {
      cookTime = Math.max(0, cookTime - 2);
    }
  } else {
    maxFuelTime = 0;
    // Like vanilla furnaces, an unlit furnace loses partial cook progress at
    // two ticks per tick (it is preserved only while fuel is burning).
    cookTime = Math.max(0, cookTime - 2);
  }

  data.fuelTime = fuelTime;
  data.maxFuelTime = maxFuelTime;
  data.cookTime = cookTime;
  data.maxCookTime = FURNACE_COOK_TIME;
  data.lit = fuelTime > 0;
}
