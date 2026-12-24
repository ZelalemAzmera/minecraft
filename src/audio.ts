/** Tiny WebAudio sound effects (no assets: short synthesized blips). */

export type SfxName = 'break' | 'place' | 'hurt' | 'step' | 'portal' | 'craft';

let ctx: AudioContext | null = null;
let failed = false;

/** Create the AudioContext lazily on the first user gesture. */
export function initAudio(): void {
  if (ctx || failed) return;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) { failed = true; return; }
    ctx = new Ctor();
  } catch {
    failed = true;
  }
}

interface Blip {
  type: OscillatorType;
  start: number;
  end: number;
  duration: number;
  gain: number;
}

const BLIPS: Record<SfxName, Blip[]> = {
  break: [{ type: 'square', start: 220, end: 90, duration: 0.12, gain: 0.06 }],
  place: [{ type: 'triangle', start: 160, end: 220, duration: 0.07, gain: 0.05 }],
  hurt: [{ type: 'sawtooth', start: 140, end: 70, duration: 0.18, gain: 0.07 }],
  step: [{ type: 'triangle', start: 90, end: 60, duration: 0.04, gain: 0.02 }],
  portal: [{ type: 'sine', start: 220, end: 660, duration: 0.5, gain: 0.05 }],
  craft: [{ type: 'triangle', start: 330, end: 440, duration: 0.1, gain: 0.05 }],
};

/** Play a synthesized effect; silently does nothing when audio is unavailable. */
export function playSfx(name: SfxName): void {
  if (!ctx || failed) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    for (const blip of BLIPS[name]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = blip.type;
      osc.frequency.setValueAtTime(blip.start, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, blip.end), now + blip.duration);
      gain.gain.setValueAtTime(blip.gain, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + blip.duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + blip.duration + 0.02);
    }
  } catch {
    failed = true;
  }
}
