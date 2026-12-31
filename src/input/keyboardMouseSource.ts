import { initAudio } from '../audio';
import { InputState } from './inputState';
import { mapHotbarKey, resolveRightClickTap, shouldIgnoreKeyEvent } from './inputKeys';

/**
 * What the input source needs from the game side. The source translates raw
 * DOM events into InputState mutations and these callbacks; it never touches
 * player physics, camera math or the world.
 */
export interface KeyboardMouseHooks {
  /** Live state object the source mutates (owned by the controller). */
  input: InputState;
  /** Raw look delta in pixels; the controller applies sensitivity/yaw/pitch. */
  onLookDelta(dx: number, dy: number): void;
  /** Canvas click: focus, init audio, hide the play hint, request pointer lock. */
  onCanvasClick(): void;
  /** Digit1..Digit9 pressed (slot already selected by the source's caller). */
  onSelectHotbarSlot(index: number): void;
  /** Window/tab lost focus: drop every held key so nothing sticks. */
  onFocusLost(): void;
}

/**
 * Keyboard + mouse input source.
 *
 * Owns all document-level listeners (movement, keys, buttons, wheel) behind a
 * single AbortController so dispose() truly removes them — the old
 * bind()-and-removeEventListener pattern was a no-op leak. Also resets stuck
 * keys on window blur / tab hide, which the raw listeners could not do when
 * keyup events were lost.
 *
 * A future TouchInputSource implements the same hooks contract and writes into
 * the same InputState; the controller stays agnostic of the device.
 */
export class KeyboardMouseInputSource {
  private readonly abort = new AbortController();
  private lookDragDistance = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly hooks: KeyboardMouseHooks,
  ) {
    this.attach();
  }

  private attach(): void {
    const { signal } = this.abort;
    // Embedded browsers may reject pointer lock; the canvas click still
    // focuses it so the right-drag look fallback works.
    this.canvas.addEventListener('click', () => this.hooks.onCanvasClick(), { signal });
    // DOM-less environments (unit tests, SSR) simply skip the listeners.
    if (typeof document === 'undefined') return;
    document.addEventListener('mousemove', (e) => this.onMouseMove(e), { signal });
    document.addEventListener('keydown', (e) => this.onKeyDown(e), { signal });
    document.addEventListener('keyup', (e) => this.onKeyUp(e), { signal });
    document.addEventListener('mousedown', (e) => this.onMouseDown(e), { signal });
    document.addEventListener('mouseup', (e) => this.onMouseUp(e), { signal });
    document.addEventListener('wheel', (e) => this.onWheel(e), { signal });
    document.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.onFocusLost();
    }, { signal });
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', () => this.onFocusLost(), { signal });
    }
  }

  /** Remove every listener registered by this source. */
  dispose(): void {
    this.abort.abort();
  }

  /** Forget right-drag travel (called when a modal UI opens/closes). */
  resetTransient(): void {
    this.lookDragDistance = 0;
  }

  private isPointerLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  private onFocusLost(): void {
    this.lookDragDistance = 0;
    this.hooks.onFocusLost();
  }

  private onMouseMove(event: MouseEvent): void {
    const locked = this.isPointerLocked();
    // Embedded fallback: right-drag to look. This lets the player lift and re-drag
    // at screen edges instead of getting stuck when pointer lock is unavailable.
    if (!locked && (document.activeElement !== this.canvas || (event.buttons & 2) === 0)) return;
    if (!locked) this.lookDragDistance += Math.abs(event.movementX) + Math.abs(event.movementY);
    this.hooks.onLookDelta(event.movementX, event.movementY);
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (shouldIgnoreKeyEvent(event.target instanceof Element ? event.target.tagName : null)) return;

    const input = this.hooks.input;
    switch (event.code) {
      case 'KeyW': input.forward = true; break;
      case 'KeyS': input.backward = true; break;
      case 'KeyA': input.left = true; break;
      case 'KeyD': input.right = true; break;
      case 'Space': input.jump = true; break;
      case 'ShiftLeft': input.sprint = true; break;
      case 'ControlLeft': input.sneak = true; break;
      case 'KeyF': input.fly = true; break;
      case 'KeyE': input.inventory = true; break;
      case 'KeyQ': if (!event.repeat) input.drop = true; break;
      default: {
        const slot = mapHotbarKey(event.code);
        if (slot !== null) {
          input.hotbarSlots[slot] = true;
          this.hooks.onSelectHotbarSlot(slot);
        }
      }
    }
  }

  private onKeyUp(event: KeyboardEvent): void {
    const input = this.hooks.input;
    switch (event.code) {
      case 'KeyW': input.forward = false; break;
      case 'KeyS': input.backward = false; break;
      case 'KeyA': input.left = false; break;
      case 'KeyD': input.right = false; break;
      case 'Space': input.jump = false; break;
      case 'ShiftLeft': input.sprint = false; break;
      case 'ControlLeft': input.sneak = false; break;
      case 'KeyF': input.fly = false; break;
      case 'KeyE': input.inventory = false; break;
      case 'KeyQ': input.drop = false; break;
      default: {
        const slot = mapHotbarKey(event.code);
        if (slot !== null) input.hotbarSlots[slot] = false;
      }
    }
  }

  private onMouseDown(event: MouseEvent): void {
    if (event.button === 0) this.hooks.input.leftClick = true;
    else if (event.button === 1) this.hooks.input.middleClick = true;
    else if (event.button === 2) {
      // Queue on release: a frame during right-drag must never place a block.
      this.hooks.input.rightClick = false;
      this.lookDragDistance = 0;
    }
  }

  private onMouseUp(event: MouseEvent): void {
    if (event.button === 0) this.hooks.input.leftClick = false;
    else if (event.button === 1) this.hooks.input.middleClick = false;
    // A short press/release is a one-shot action consumed by handleInteraction.
    // Holding still also works, but any meaningful drag is mouse-look only.
    if (event.button === 2) {
      this.hooks.input.rightClick = resolveRightClickTap(this.lookDragDistance);
      this.lookDragDistance = 0;
    }
  }

  private onWheel(event: WheelEvent): void {
    event.preventDefault();
    if (event.deltaY > 0) this.hooks.input.scrollDown = true;
    else if (event.deltaY < 0) this.hooks.input.scrollUp = true;
  }
}
