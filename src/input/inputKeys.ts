/**
 * Pure key/mouse decision helpers shared by the keyboard/mouse source and
 * unit tests. No DOM access here on purpose: everything testable stays pure.
 */

/** Digit1..Digit9 map to hotbar slots 0..8; anything else maps to null. */
export function mapHotbarKey(code: string): number | null {
  const match = /^Digit([1-9])$/.exec(code);
  return match ? Number(match[1]) - 1 : null;
}

/**
 * A right-button press/release is a one-shot "use" only when the cursor never
 * travelled meaningfully between press and release. Any longer drag is
 * mouse-look only (embedded pointer-lock fallback).
 */
export function resolveRightClickTap(lookDragDistance: number): boolean {
  return lookDragDistance <= 5;
}

/**
 * Keyboard events typed into form controls must never reach the game (e.g.
 * typing "w" into the seed field on the title screen).
 */
export function shouldIgnoreKeyEvent(tagName: string | null | undefined): boolean {
  const tag = (tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA';
}
