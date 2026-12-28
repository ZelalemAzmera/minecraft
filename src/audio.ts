/** Local Minecraft sound effects in development, with lightweight procedural fallbacks. */
import { BlockType } from './types';

export type SfxName = 'break' | 'place' | 'hurt' | 'step' | 'portal' | 'craft' | 'eat';
type Material = 'earth' | 'stone' | 'wood' | 'sand' | 'glass' | 'metal';

const EARTH = new Set<BlockType>([BlockType.GRASS, BlockType.DIRT, BlockType.LEAVES, BlockType.SOUL_SAND]);
const WOOD = new Set<BlockType>([
  BlockType.WOOD_PLANKS, BlockType.WOOD_LOG, BlockType.CRAFTING_TABLE, BlockType.CHEST,
  BlockType.BOOKSHELF, BlockType.LADDER, BlockType.FENCE, BlockType.FENCE_GATE,
  BlockType.OAK_DOOR, BlockType.TRAPDOOR, BlockType.TORCH,
]);
const METAL = new Set<BlockType>([
  BlockType.IRON_BLOCK, BlockType.GOLD_BLOCK, BlockType.DIAMOND_BLOCK, BlockType.EMERALD_BLOCK,
  BlockType.ANVIL, BlockType.CAULDRON, BlockType.HOPPER, BlockType.RAIL,
]);

export function getBlockSoundMaterial(type: number): Material | null {
  if (type === BlockType.WATER || type === BlockType.LAVA || type === BlockType.NETHER_PORTAL) return null;
  if (EARTH.has(type)) return 'earth';
  if (type === BlockType.SAND || type === BlockType.RED_SAND) return 'sand';
  if (type === BlockType.GLASS || type === BlockType.GLASS_PANE) return 'glass';
  if (WOOD.has(type)) return 'wood';
  if (METAL.has(type)) return 'metal';
  return 'stone';
}

let context: AudioContext | null = null;
type SoundOption = string | { name: string; pitch?: number; volume?: number; type?: string };
type SoundDefinition = { sounds?: SoundOption[] };
type SoundDefinitions = Record<string, SoundDefinition>;
let soundDefinitions: Promise<SoundDefinitions | null> | null = null;
const decodedSounds = new Map<string, Promise<AudioBuffer | null>>();

/** Audio is initialized only after a user gesture to satisfy browser policies. */
export function initAudio(): void {
  if (context) return;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) context = new Ctor();
    if (context && import.meta.env?.DEV) void getSoundDefinitions();
  } catch {
    context = null;
  }
}

function getSoundDefinitions(): Promise<SoundDefinitions | null> {
  if (!soundDefinitions) {
    soundDefinitions = fetch('/local-minecraft-sounds/sounds.json')
      .then(async response => response.ok ? await response.json() as SoundDefinitions : null)
      .catch(() => null);
  }
  return soundDefinitions;
}

function soundEventFor(name: SfxName, material: Material | null): string {
  if (name === 'break' || name === 'place' || name === 'step') {
    const group = material === 'earth' ? 'grass' : material ?? 'stone';
    return `block.${group}.${name}`;
  }
  if (name === 'hurt') return 'entity.player.hurt';
  if (name === 'portal') return 'block.portal.travel';
  if (name === 'craft') return 'ui.button.click';
  return 'entity.generic.eat';
}

async function getDecodedSound(name: string): Promise<AudioBuffer | null> {
  if (!context) return null;
  const cleanName = name.replace(/^minecraft:/, '').replace(/^sounds\//, '').replace(/\.ogg$/, '');
  let pending = decodedSounds.get(cleanName);
  if (!pending) {
    pending = fetch(`/local-minecraft-sounds/sounds/${cleanName}.ogg`)
      .then(async response => response.ok ? await context!.decodeAudioData(await response.arrayBuffer()) : null)
      .catch(() => null);
    decodedSounds.set(cleanName, pending);
  }
  return pending;
}

function playLocalSfx(eventName: string, fallback: () => void): void {
  void (async () => {
    try {
      const definitions = await getSoundDefinitions();
      const options = definitions?.[eventName]?.sounds;
      if (!options?.length || !context) {
        fallback();
        return;
      }
      const selected = options[Math.floor(Math.random() * options.length)];
      const option = typeof selected === 'string' ? { name: selected } : selected;
      if (option.type === 'event') {
        fallback();
        return;
      }
      const buffer = await getDecodedSound(option.name);
      if (!buffer || !context) {
        fallback();
        return;
      }
      if (context.state === 'suspended') void context.resume();
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = option.pitch ?? 1;
      gain.gain.value = 0.12 * (option.volume ?? 1);
      source.connect(gain).connect(context.destination);
      source.start();
    } catch {
      fallback();
    }
  })();
}

function tone(frequency: number, endFrequency: number, duration: number, shape: OscillatorType, volume: number, offset = 0): void {
  if (!context) return;
  const now = context.currentTime + offset;
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = shape;
  oscillator.frequency.setValueAtTime(Math.max(25, frequency), now);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(25, endFrequency), now + duration);
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.2));
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(envelope).connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.01);
}

function softNoise(duration: number, volume: number, cutoff: number): void {
  if (!context) return;
  const frames = Math.max(1, Math.floor(context.sampleRate * duration));
  const buffer = context.createBuffer(1, frames, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  gain.gain.value = volume;
  source.buffer = buffer;
  source.connect(filter).connect(gain).connect(context.destination);
  source.start();
}

function playProceduralSfx(name: SfxName, material: Material | null): void {
  if (!context) return;
  const pitchByMaterial: Record<Material, number> = { earth: 0.8, stone: 1, wood: 1.35, sand: 0.9, glass: 1.7, metal: 1.5 };
  const pitch = pitchByMaterial[material ?? 'stone'] * (0.94 + Math.random() * 0.12);

  switch (name) {
    case 'break':
      softNoise(0.065, 0.055, material === 'glass' ? 5200 : 1500);
      tone(145 * pitch, 64 * pitch, 0.1, 'triangle', 0.035);
      break;
    case 'place':
      softNoise(0.035, 0.028, material === 'sand' ? 850 : 2300);
      tone(118 * pitch, 84 * pitch, 0.075, 'triangle', 0.035);
      break;
    case 'step':
      softNoise(0.025, 0.012, 650);
      tone(82 * pitch, 54 * pitch, 0.045, 'triangle', 0.014);
      break;
    case 'hurt':
      tone(175, 78, 0.17, 'sawtooth', 0.045);
      tone(68, 42, 0.12, 'triangle', 0.025, 0.02);
      break;
    case 'portal':
      tone(195, 390, 0.45, 'sine', 0.035);
      tone(293, 587, 0.5, 'sine', 0.022, 0.06);
      tone(392, 784, 0.55, 'sine', 0.016, 0.12);
      break;
    case 'craft':
      tone(440, 660, 0.085, 'triangle', 0.035);
      tone(554, 830, 0.1, 'sine', 0.023, 0.045);
      break;
    case 'eat':
      softNoise(0.045, 0.02, 900);
      tone(245, 195, 0.08, 'triangle', 0.024);
      break;
  }
}

/** Play a sound event from the local resource pack when available; otherwise use the generated fallback. */
export function playSfx(name: SfxName, blockType?: BlockType | number): void {
  if (!context) return;
  if (context.state === 'suspended') void context.resume();
  const material = blockType === undefined ? 'stone' : getBlockSoundMaterial(blockType);
  if ((name === 'break' || name === 'place' || name === 'step') && material === null) return;
  const fallback = () => playProceduralSfx(name, material);
  if (import.meta.env?.DEV) playLocalSfx(soundEventFor(name, material), fallback);
  else fallback();
}
