/**
 * Pure policy helpers for pausing. Kept separate from the DOM so they can be
 * unit-tested without a browser.
 */

export interface PointerUnlockContext {
  /** True once the canvas has actually held pointer lock at least once. */
  everLocked: boolean;
  /** True when the game itself asked to leave pointer lock (opening a UI, pausing). */
  expected: boolean;
  isPaused: boolean;
  /** Inventory or block-entity screen is open. */
  uiOpen: boolean;
  isRunning: boolean;
}

/**
 * The browser consumes Escape to release pointer lock, so Chrome often does not
 * deliver a keydown event for that first press. Treat an unexpected loss of
 * pointer lock as the player pressing Escape: open the pause menu.
 */
export function shouldPauseOnPointerUnlock(ctx: PointerUnlockContext): boolean {
  return ctx.everLocked && !ctx.expected && !ctx.isPaused && !ctx.uiOpen && ctx.isRunning;
}

/**
 * When Escape arrives as a keydown shortly after an automatic pause caused by
 * pointer-lock loss, it is the same physical key press. Ignore it so the menu
 * is not immediately closed again.
 */
export function shouldIgnoreEscapeAfterUnlock(now: number, lastUnlockPauseAt: number, windowMs: number = 350): boolean {
  return lastUnlockPauseAt > 0 && now - lastUnlockPauseAt >= 0 && now - lastUnlockPauseAt < windowMs;
}
