import { ItemStack } from '../types';
import { getMaxDurability } from './registry';

/**
 * Pure item-wear rules. ItemStack.damage counts wear points (0 = pristine);
 * an item breaks when damage reaches its max durability. All randomness is
 * injected so tests are deterministic.
 */
export interface WearResult {
  /** The updated stack, or null when the item broke. */
  stack: ItemStack | null;
  broke: boolean;
}

/**
 * Apply wear points to a stack, honouring Unbreaking (chance to ignore a
 * wear roll entirely: level / (level + 1), capped at level 3). Items that
 * never wear (no durability entry) and stacks larger than one are returned
 * untouched — tools and weapons are never stacked in this game.
 */
export function applyItemWear(
  stack: ItemStack,
  amount: number,
  unbreakingLevel = 0,
  rng: () => number = Math.random,
): WearResult {
  const max = getMaxDurability(Number(stack.type));
  if (max === undefined || max <= 0 || amount <= 0) return { stack, broke: false };
  if (stack.count > 1) return { stack, broke: false };

  const level = Math.max(0, Math.min(3, Math.floor(unbreakingLevel)));
  if (level > 0 && rng() < level / (level + 1)) return { stack, broke: false };

  const nextDamage = (stack.damage ?? 0) + amount;
  if (nextDamage >= max) return { stack: null, broke: true };
  return { stack: { ...stack, damage: nextDamage }, broke: false };
}

/** Remaining durability for display, or null for items without durability. */
export function getRemainingDurability(stack: ItemStack): number | null {
  const max = getMaxDurability(Number(stack.type));
  if (max === undefined) return null;
  return Math.max(0, max - (stack.damage ?? 0));
}

/** 0..1 fraction of durability left (for bars); null when not applicable. */
export function getDurabilityFraction(stack: ItemStack): number | null {
  const max = getMaxDurability(Number(stack.type));
  if (max === undefined || max <= 0) return null;
  return Math.max(0, Math.min(1, 1 - (stack.damage ?? 0) / max));
}
