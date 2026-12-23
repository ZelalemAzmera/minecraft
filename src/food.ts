import { ItemType } from './types';

/** Hunger points and saturation restored by eating one item. */
export interface FoodValue {
  hunger: number;
  saturation: number;
}

export const FOOD_VALUES: Partial<Record<ItemType, FoodValue>> = {
  [ItemType.APPLE]: { hunger: 4, saturation: 2.4 },
  [ItemType.GOLDEN_APPLE]: { hunger: 4, saturation: 9.6 },
  [ItemType.BREAD]: { hunger: 5, saturation: 6 },
  [ItemType.COOKED_BEEF]: { hunger: 8, saturation: 12.8 },
  [ItemType.COOKED_PORKCHOP]: { hunger: 8, saturation: 12.8 },
  [ItemType.COOKED_CHICKEN]: { hunger: 6, saturation: 7.2 },
  [ItemType.COOKED_MUTTON]: { hunger: 6, saturation: 9.6 },
  [ItemType.COOKED_RABBIT]: { hunger: 5, saturation: 6 },
  [ItemType.COOKED_COD]: { hunger: 5, saturation: 6 },
  [ItemType.COOKED_SALMON]: { hunger: 6, saturation: 9.6 },
  [ItemType.RAW_BEEF]: { hunger: 3, saturation: 1.8 },
  [ItemType.RAW_PORKCHOP]: { hunger: 3, saturation: 1.8 },
  [ItemType.RAW_CHICKEN]: { hunger: 2, saturation: 1.2 },
  [ItemType.RAW_MUTTON]: { hunger: 2, saturation: 1.2 },
  [ItemType.RAW_RABBIT]: { hunger: 3, saturation: 1.8 },
  [ItemType.RAW_COD]: { hunger: 2, saturation: 0.4 },
  [ItemType.RAW_SALMON]: { hunger: 2, saturation: 0.4 },
  [ItemType.ROTTEN_FLESH]: { hunger: 4, saturation: 0.8 },
  [ItemType.CARROT]: { hunger: 3, saturation: 3.6 },
  [ItemType.POTATO]: { hunger: 1, saturation: 0.6 },
  [ItemType.BAKED_POTATO]: { hunger: 5, saturation: 6 },
  [ItemType.MUSHROOM_STEW]: { hunger: 6, saturation: 7.2 },
  [ItemType.BEETROOT]: { hunger: 1, saturation: 1.2 },
  [ItemType.BEETROOT_SOUP]: { hunger: 6, saturation: 7.2 },
  [ItemType.RABBIT_STEW]: { hunger: 10, saturation: 12 },
  [ItemType.HONEY_BOTTLE]: { hunger: 6, saturation: 1.2 },
};

export function getFoodValue(type: number): FoodValue | null {
  return FOOD_VALUES[type as ItemType] ?? null;
}

export function isFood(type: number): boolean {
  return getFoodValue(type) !== null;
}

/** A player can only eat while hunger is not full. */
export function canEat(hunger: number, maxHunger: number, type: number): boolean {
  return isFood(type) && hunger < maxHunger;
}

/** Apply a food item's hunger/saturation, clamped to valid player ranges. */
export function applyFood(
  hunger: number,
  saturation: number,
  maxHunger: number,
  value: FoodValue,
): { hunger: number; saturation: number } {
  const nextHunger = Math.min(maxHunger, Math.max(0, hunger) + value.hunger);
  return {
    hunger: nextHunger,
    saturation: Math.min(nextHunger, Math.max(0, saturation) + value.saturation),
  };
}
