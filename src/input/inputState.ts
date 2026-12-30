/**
 * Shared player input state.
 *
 * Every input source (keyboard/mouse today, touch later) writes into one
 * InputState object owned by the PlayerController. Keeping the shape here —
 * instead of inside the controller — lets future sources reuse it without
 * importing the controller (and without circular imports).
 */
export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
  sneak: boolean;
  fly: boolean;
  mouseX: number;
  mouseY: number;
  leftClick: boolean;
  rightClick: boolean;
  middleClick: boolean;
  scrollUp: boolean;
  scrollDown: boolean;
  hotbarSlots: boolean[]; // 1-9 keys
  inventory: boolean;
  drop: boolean;
}

/** Default input state (template; use createInputState for a fresh copy). */
export const DEFAULT_INPUT: InputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jump: false,
  sprint: false,
  sneak: false,
  fly: false,
  mouseX: 0,
  mouseY: 0,
  leftClick: false,
  rightClick: false,
  middleClick: false,
  scrollUp: false,
  scrollDown: false,
  hotbarSlots: new Array(9).fill(false),
  inventory: false,
  drop: false,
};

/**
 * A fresh InputState with its own hotbarSlots array. The plain object spread
 * of DEFAULT_INPUT would share the template's array, so mutations would leak
 * back into the default.
 */
export function createInputState(): InputState {
  return { ...DEFAULT_INPUT, hotbarSlots: new Array(9).fill(false) };
}

/** Reset every field of an existing state object in place. */
export function resetInputState(input: InputState): void {
  Object.assign(input, DEFAULT_INPUT, { hotbarSlots: new Array(9).fill(false) });
}
