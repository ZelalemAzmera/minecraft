import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFallDamage, FallTracker, FALL_SAFE_DISTANCE } from '../../src/player/fall';
import { initialWeather, advanceWeather, weatherSkyFactor } from '../../src/weather';

test('fall damage starts only past the safe distance', () => {
  assert.equal(computeFallDamage(0), 0);
  assert.equal(computeFallDamage(FALL_SAFE_DISTANCE), 0);
  assert.equal(computeFallDamage(FALL_SAFE_DISTANCE + 0.9), 0);
  assert.equal(computeFallDamage(7), 4);
  assert.equal(computeFallDamage(20), 17);
  assert.equal(computeFallDamage(NaN), 0);
  assert.equal(computeFallDamage(-5), 0);
});

test('FallTracker accumulates while falling and charges on landing', () => {
  const tracker = new FallTracker();
  // A short hop: no damage.
  for (let i = 0; i < 10; i++) tracker.update(-5, false);
  tracker.update(0, true);
  assert.equal(tracker.takeLandedDamage(), 0);

  // A long fall: real damage.
  for (let i = 0; i < 40; i++) tracker.update(-10, false);
  tracker.update(0, true);
  const damage = tracker.takeLandedDamage();
  assert.ok(damage > 5, `expected fall damage, got ${damage}`);
  // Landing twice in a row does not charge again.
  assert.equal(tracker.takeLandedDamage(), 0);
});

test('weather stays clear with unlucky rolls and storms with lucky ones', () => {
  let state = initialWeather();
  for (let i = 0; i < 2000; i++) state = advanceWeather(state, 1, () => 0.99);
  assert.equal(state.raining, false);
  assert.equal(state.thundering, false);
  assert.equal(weatherSkyFactor(state), 1);

  state = initialWeather();
  state = advanceWeather(state, 120, () => 0.01);
  assert.equal(state.raining, true);
  assert.equal(state.thundering, true);
  assert.ok(weatherSkyFactor(state) < 1);

  // The storm eventually ends.
  for (let i = 0; i < 400; i++) state = advanceWeather(state, 1, () => 0.99);
  assert.equal(state.raining, false);
  assert.equal(weatherSkyFactor(state), 1);
});
