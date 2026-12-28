/** Safe fall distance in blocks before damage starts (vanilla: 3). */
export const FALL_SAFE_DISTANCE = 3;

/** Damage taken for a fall of `distance` blocks (0 when safe). */
export function computeFallDamage(distance: number): number {
  if (!Number.isFinite(distance) || distance <= FALL_SAFE_DISTANCE) return 0;
  return Math.floor(distance - FALL_SAFE_DISTANCE);
}

/** Accumulate fall distance while falling; resets on ground contact. */
export class FallTracker {
  private distance = 0;
  private falling = false;

  /** Call with vertical speed in blocks/second and elapsed seconds. */
  update(velocityY: number, isGrounded: boolean, deltaTime = 0.05): void {
    if (isGrounded) {
      const landed = this.distance;
      this.distance = 0;
      this.falling = false;
      this.lastLanded = landed;
      return;
    }
    if (velocityY < 0) this.falling = true;
    if (this.falling) this.distance += Math.max(0, -velocityY) * Math.max(0, deltaTime);
  }

  private lastLanded = 0;

  /** Damage from the most recent landing (0 when the fall was safe). */
  takeLandedDamage(): number {
    const damage = computeFallDamage(this.lastLanded);
    this.lastLanded = 0;
    return damage;
  }

  /** Drop any accumulated fall (teleport, respawn, death). */
  reset(): void {
    this.distance = 0;
    this.lastLanded = 0;
    this.falling = false;
  }
}
