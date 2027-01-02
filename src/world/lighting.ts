import { BlockType } from '../types';

/**
 * Slice 1.7 light engine.
 *
 * Per-section BFS flood-fill lighting, cached on the ChunkSection and consumed
 * by the renderer's vertex colors. Two light channels:
 *  - skyLight: enters columns with open sky access at full strength, flows
 *    straight down at full strength and sideways with -1 decay (open shafts
 *    stay lit, cave mouths fade inward, deep caves go dark).
 *  - blockLight: radiates from luminous blocks (torches, lava, glowstone) with
 *    -1 decay per step in every direction.
 * Light only propagates through non-opaque blocks. Opaque (solid) blocks don't
 * conduct light but receive the brightest neighbouring light so their faces
 * still render lit.
 *
 * The functions below are pure (they take accessors, not a World) so the
 * propagation rules are unit-testable without a live world.
 */

export const LIGHT_SECTION_SIZE = 16;
export const LIGHT_SECTION_VOLUME = 4096;
export const MAX_LIGHT = 15;

export function lightIndex(x: number, y: number, z: number): number {
  return (y * LIGHT_SECTION_SIZE + z) * LIGHT_SECTION_SIZE + x;
}

export interface SectionLighting {
  blockLight: Uint8Array;
  skyLight: Uint8Array;
}

interface LightAccessors {
  /** Block type at section-local coords (0..15). */
  getBlock: (x: number, y: number, z: number) => BlockType;
  /** True when the block blocks light propagation (opaque solid). */
  isOpaque: (type: BlockType) => boolean;
  /** Light emitted by a block (0-15). */
  luminosity: (type: BlockType) => number;
  /** True when the column (x,z) is open to the sky (transparent all the way up). */
  hasSkyAccess: (x: number, z: number) => boolean;
}

const NEIGHBOURS: Array<[number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];

/**
 * Compute sky + block light for one 16^3 section.
 * `skySeedLevel` is the light level sky access enters at (15 by day; the caller
 * scales for time of day or the renderer applies a day factor — we keep it at
 * MAX_LIGHT and let the renderer darken for night so lighting need not be
 * recomputed as the sun moves).
 */
export function computeSectionLighting(a: LightAccessors): SectionLighting {
  const blockLight = new Uint8Array(LIGHT_SECTION_VOLUME);
  const skyLight = new Uint8Array(LIGHT_SECTION_VOLUME);
  const S = LIGHT_SECTION_SIZE;

  const decode = (i: number): [number, number, number] => [
    i % S,
    Math.floor(i / (S * S)),
    Math.floor(i / S) % S,
  ];

  // ---- Sky light -----------------------------------------------------------
  // Seed every column that sees the sky at the top of the section; flood down
  // at full strength and sideways with decay.
  const skyQueue: number[] = [];
  for (let x = 0; x < S; x++) {
    for (let z = 0; z < S; z++) {
      if (!a.hasSkyAccess(x, z)) continue;
      // Seed the topmost non-opaque cell of the column inside the section.
      for (let y = S - 1; y >= 0; y--) {
        const type = a.getBlock(x, y, z);
        if (a.isOpaque(type)) break;
        const i = lightIndex(x, y, z);
        skyLight[i] = MAX_LIGHT;
        skyQueue.push(i);
        break; // only the topmost transparent cell seeds; it flows downward
      }
    }
  }
  floodFill(skyLight, skyQueue, a, true);

  // ---- Block light ---------------------------------------------------------
  const blockQueue: number[] = [];
  for (let y = 0; y < S; y++) {
    for (let z = 0; z < S; z++) {
      for (let x = 0; x < S; x++) {
        const lum = a.luminosity(a.getBlock(x, y, z));
        if (lum > 0) {
          const i = lightIndex(x, y, z);
          if (lum > blockLight[i]) {
            blockLight[i] = lum;
            blockQueue.push(i);
          }
        }
      }
    }
  }
  floodFill(blockLight, blockQueue, a, false);

  // ---- Opaque blocks receive neighbouring light (for rendering) ------------
  for (let y = 0; y < S; y++) {
    for (let z = 0; z < S; z++) {
      for (let x = 0; x < S; x++) {
        const i = lightIndex(x, y, z);
        if (!a.isOpaque(a.getBlock(x, y, z))) continue;
        let bestSky = 0;
        let bestBlock = 0;
        for (const [dx, dy, dz] of NEIGHBOURS) {
          const nx = x + dx, ny = y + dy, nz = z + dz;
          if (nx < 0 || ny < 0 || nz < 0 || nx >= S || ny >= S || nz >= S) continue;
          const ni = lightIndex(nx, ny, nz);
          if (skyLight[ni] > bestSky) bestSky = skyLight[ni];
          if (blockLight[ni] > bestBlock) bestBlock = blockLight[ni];
        }
        skyLight[i] = bestSky;
        blockLight[i] = bestBlock;
      }
    }
  }

  return { blockLight, skyLight };
}

/**
 * Breadth-first flood through non-opaque blocks. `decayDown` keeps the light
 * level when moving straight down (open shafts stay bright for sky light);
 * otherwise every step costs 1. A cell is only re-queued when it gains light.
 */
function floodFill(
  light: Uint8Array,
  queue: number[],
  a: LightAccessors,
  decayDown: boolean,
): void {
  const S = LIGHT_SECTION_SIZE;
  let head = 0;
  while (head < queue.length) {
    const i = queue[head++];
    const level = light[i];
    if (level <= 1) continue;
    const x = i % S;
    const y = Math.floor(i / (S * S));
    const z = Math.floor(i / S) % S;
    for (const [dx, dy, dz] of NEIGHBOURS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (nx < 0 || ny < 0 || nz < 0 || nx >= S || ny >= S || nz >= S) continue;
      const type = a.getBlock(nx, ny, nz);
      if (a.isOpaque(type)) continue; // light does not conduct through solids
      const step = (decayDown && dy === -1) ? 0 : 1;
      const next = level - step;
      if (next <= 0) continue;
      const ni = lightIndex(nx, ny, nz);
      if (next > light[ni]) {
        light[ni] = next;
        queue.push(ni);
      }
    }
  }
}

/**
 * Brightness multiplier (0..1) for a combined light level, with a small ambient
 * floor so unlit geometry is dark but not invisible. Mapped roughly like
 * Minecraft's curve (linear here for predictability).
 */
export function lightBrightness(lightLevel: number): number {
  const clamped = Math.max(0, Math.min(MAX_LIGHT, lightLevel));
  const MIN_BRIGHTNESS = 0.08;
  return MIN_BRIGHTNESS + (1 - MIN_BRIGHTNESS) * (clamped / MAX_LIGHT);
}

/**
 * Day/night multiplier applied to sky light at render time (block light is
 * unaffected). Mirrors the world's day window (2000..10000) with dawn/dusk
 * ramps and a moonlight floor at night.
 */
export function dayLightFactor(timeOfDay: number): number {
  const NIGHT = 0.27;      // moonlight ~ 4/15
  const t = ((timeOfDay % 24000) + 24000) % 24000;
  if (t >= 2000 && t < 10000) {
    if (t < 3000) return NIGHT + (1 - NIGHT) * (t - 2000) / 1000;   // dawn
    if (t > 9000) return 1 - (1 - NIGHT) * (t - 9000) / 1000;        // dusk
    return 1;
  }
  return NIGHT;
}