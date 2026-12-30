import test from 'node:test';
import assert from 'node:assert/strict';
import { mapHotbarKey, resolveRightClickTap, shouldIgnoreKeyEvent } from '../../src/input/inputKeys';
import { createInputState, resetInputState, DEFAULT_INPUT } from '../../src/input/inputState';

test('mapHotbarKey maps Digit1..Digit9 to slots 0..8 and nothing else', () => {
  for (let i = 1; i <= 9; i++) {
    assert.equal(mapHotbarKey('Digit' + i), i - 1);
  }
  assert.equal(mapHotbarKey('KeyW'), null);
  assert.equal(mapHotbarKey('Digit0'), null);
  assert.equal(mapHotbarKey('Digit10'), null);
  assert.equal(mapHotbarKey('Numpad1'), null);
  assert.equal(mapHotbarKey(''), null);
});

test('resolveRightClickTap only treats a near-stationary press/release as a use', () => {
  assert.equal(resolveRightClickTap(0), true);
  assert.equal(resolveRightClickTap(5), true);
  assert.equal(resolveRightClickTap(5.0001), false);
  assert.equal(resolveRightClickTap(120), false);
});

test('shouldIgnoreKeyEvent guards form controls and tolerates missing targets', () => {
  assert.equal(shouldIgnoreKeyEvent('INPUT'), true);
  assert.equal(shouldIgnoreKeyEvent('TEXTAREA'), true);
  assert.equal(shouldIgnoreKeyEvent('input'), true);
  assert.equal(shouldIgnoreKeyEvent('DIV'), false);
  assert.equal(shouldIgnoreKeyEvent('BODY'), false);
  assert.equal(shouldIgnoreKeyEvent(null), false);
  assert.equal(shouldIgnoreKeyEvent(undefined), false);
});

test('createInputState starts clean and never shares the hotbar array with the template', () => {
  const a = createInputState();
  const b = createInputState();
  assert.notEqual(a.hotbarSlots, DEFAULT_INPUT.hotbarSlots);
  assert.notEqual(a.hotbarSlots, b.hotbarSlots);
  a.hotbarSlots[0] = true;
  assert.equal(b.hotbarSlots[0], false);
  assert.equal(DEFAULT_INPUT.hotbarSlots[0], false);
  assert.equal(a.forward, false);
  assert.equal(a.leftClick, false);
  assert.equal(a.inventory, false);
});

test('resetInputState clears every flag in place with a fresh hotbar array', () => {
  const input = createInputState();
  input.forward = true;
  input.jump = true;
  input.hotbarSlots[3] = true;
  input.rightClick = true;
  resetInputState(input);
  assert.equal(input.forward, false);
  assert.equal(input.jump, false);
  assert.equal(input.rightClick, false);
  assert.equal(input.hotbarSlots[3], false);
  // Reset must hand out a fresh array, never re-share the template's.
  assert.notEqual(input.hotbarSlots, DEFAULT_INPUT.hotbarSlots);
});
