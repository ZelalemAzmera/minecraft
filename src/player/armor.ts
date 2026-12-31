import { ItemStack } from '../types';
import { getArmorPoints } from '../items/registry';

/**
 * Armor damage mitigation (pure, testable).
 *
 * Minecraft model: each armor point reduces incoming damage by 4%, capped at
 * 80% total reduction. Environmental damage (starvation, void) ignores armor.
 */
export const ARMOR_REDUCTION_PER_POINT = 0.04;
export const ARMOR_MAX_REDUCTION = 0.8;

/** Total armor points from the four equipped slots. */
export function equippedArmorPoints(armor: (ItemStack | null)[]): number {
  let points = 0;
  for (const piece of armor) {
    if (piece && piece.count > 0) points += getArmorPoints(Number(piece.type));
  }
  return points;
}

/** Fraction of damage removed by the given armor points (0..0.8). */
export function armorReduction(armorPoints: number): number {
  return Math.min(ARMOR_MAX_REDUCTION, Math.max(0, armorPoints) * ARMOR_REDUCTION_PER_POINT);
}

/** Damage after armor mitigation. Environmental damage and non-positive input pass through. */
export function mitigateIncomingDamage(amount: number, armorPoints: number, environmental: boolean): number {
  if (environmental || amount <= 0) return amount;
  return amount * (1 - armorReduction(armorPoints));
}
