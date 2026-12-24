/** Pure weather state machine helpers (simulation seconds). */

export interface WeatherState {
  raining: boolean;
  thundering: boolean;
  /** Seconds left in the current weather phase. */
  timeLeft: number;
  /** Seconds until the next weather roll. */
  nextRoll: number;
}

export function initialWeather(): WeatherState {
  return { raining: false, thundering: false, timeLeft: 0, nextRoll: 60 };
}

/**
 * Advance the weather by `dt` seconds. `roll` returns a 0..1 random number.
 * Clear weather rolls every ~2 minutes for a 25% storm chance (half of storms
 * thunder); storms last 1-3 minutes.
 */
export function advanceWeather(state: WeatherState, dt: number, roll: () => number): WeatherState {
  const next: WeatherState = { ...state };
  next.nextRoll -= dt;
  next.timeLeft -= dt;
  if (next.raining && next.timeLeft <= 0) {
    next.raining = false;
    next.thundering = false;
    next.timeLeft = 0;
    next.nextRoll = 60 + roll() * 120;
    return next;
  }
  if (!next.raining && next.nextRoll <= 0) {
    const value = roll();
    if (value < 0.25) {
      next.raining = true;
      next.thundering = value < 0.08;
      next.timeLeft = 60 + roll() * 120;
    } else {
      next.nextRoll = 60 + roll() * 120;
    }
  }
  return next;
}

/** Sky darkening factor (1 = clear, lower = stormy) for rendering. */
export function weatherSkyFactor(state: WeatherState): number {
  if (!state.raining) return 1;
  return state.thundering ? 0.55 : 0.7;
}
