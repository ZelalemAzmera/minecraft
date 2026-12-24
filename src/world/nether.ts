import { BlockType, World } from '../types';
import { Noise2D } from './generator';

/** World columns at or beyond this X coordinate generate as the Nether. */
export const NETHER_START = 10000;
/** Bedrock ceiling height of the Nether. */
export const NETHER_CEILING = 127;
/** Lava sea level in the Nether; terrain below this floods with lava. */
export const NETHER_LAVA_LEVEL = 32;
/** Fortress grid cell size in blocks. */
export const FORTRESS_CELL = 384;

/** Deterministic 0..1 hash for structure placement. */
export function hash2(x: number, y: number, salt: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 2246822519)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

/** Nether terrain surface height for a world column (pure function of position). */
export function netherSurfaceHeight(wx: number, wz: number, noise: Noise2D): number {
  const base = noise.fbm(wx, wz, 4, 0.008, 1, 0.5);
  const ridges = Math.abs(noise.fbm(wx + 7000, wz - 3000, 2, 0.02, 1, 0.5));
  const height = 56 + base * 26 + ridges * 6;
  return Math.max(24, Math.min(104, Math.floor(height)));
}

/** True when a fortress structure exists for the cell containing (wx, wz). */
export function fortressForCell(wx: number, wz: number): { cx: number; cz: number; pathY: number } | null {
  const cellX = Math.floor(wx / FORTRESS_CELL);
  const cellZ = Math.floor(wz / FORTRESS_CELL);
  if (hash2(cellX, cellZ, 77) >= 0.55) return null;
  const cx = cellX * FORTRESS_CELL + 96 + Math.floor(hash2(cellX, cellZ, 78) * 192);
  const cz = cellZ * FORTRESS_CELL + 96 + Math.floor(hash2(cellX, cellZ, 79) * 192);
  const pathY = 52 + Math.floor(hash2(cellX, cellZ, 80) * 20);
  return { cx, cz, pathY };
}

export interface PortalResult {
  /** Position the player should stand after traveling (feet position). */
  standAt: { x: number; y: number; z: number };
  /** Centre column of the portal that was used or built. */
  centre: { x: number; z: number; groundY: number };
  built: boolean;
}

/** Find an existing portal near (cx, cz); scans loaded blocks only. */
export function findPortalNear(
  world: World,
  cx: number,
  cz: number,
  surfaceY: number,
  radius = 8,
): { x: number; y: number; z: number } | null {
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let y = surfaceY - 2; y <= surfaceY + 8; y++) {
        if (world.getBlock(cx + dx, y, cz + dz) === BlockType.NETHER_PORTAL) {
          return { x: cx + dx + 0.5, y, z: cz + dz + 0.5 };
        }
      }
    }
  }
  return null;
}

/**
 * Build a lit 4x5 nether portal whose bottom obsidian row sits AT groundY,
 * so the interior (groundY+1..groundY+3) is walk-in level with the ground.
 * The interior spans two columns along `axis` ('z' = interior extends in z).
 * Clears the space above first so the portal never spawns inside terrain.
 */
export function buildNetherPortal(
  world: World,
  cx: number,
  groundY: number,
  cz: number,
  axis: 'x' | 'z' = 'z',
): PortalResult {
  // Interior cells: 2 wide along the axis, 3 tall, starting at groundY+1.
  const interior: Array<{ x: number; y: number; z: number }> = [];
  for (let d = 0; d < 2; d++) {
    for (let h = 0; h < 3; h++) {
      interior.push(axis === 'z'
        ? { x: cx, y: groundY + 1 + h, z: cz + d }
        : { x: cx + d, y: groundY + 1 + h, z: cz });
    }
  }

  // Clear the space above the ground so nothing traps the frame.
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let y = groundY + 1; y <= groundY + 7; y++) {
        world.setBlock(cx + dx, y, cz + dz, BlockType.AIR);
      }
    }
  }

  // Bottom and top rows (4 blocks spanning the interior + 1 on each side).
  for (let d = -1; d <= 2; d++) {
    if (axis === 'z') {
      world.setBlock(cx, groundY, cz + d, BlockType.OBSIDIAN);
      world.setBlock(cx, groundY + 4, cz + d, BlockType.OBSIDIAN);
    } else {
      world.setBlock(cx + d, groundY, cz, BlockType.OBSIDIAN);
      world.setBlock(cx + d, groundY + 4, cz, BlockType.OBSIDIAN);
    }
  }
  // Side columns (3 tall between the rows).
  for (let h = 0; h < 3; h++) {
    if (axis === 'z') {
      world.setBlock(cx, groundY + 1 + h, cz - 1, BlockType.OBSIDIAN);
      world.setBlock(cx, groundY + 1 + h, cz + 2, BlockType.OBSIDIAN);
    } else {
      world.setBlock(cx - 1, groundY + 1 + h, cz, BlockType.OBSIDIAN);
      world.setBlock(cx + 2, groundY + 1 + h, cz, BlockType.OBSIDIAN);
    }
  }
  // Light the interior.
  for (const cell of interior) world.setBlock(cell.x, cell.y, cell.z, BlockType.NETHER_PORTAL);

  // Stand in the middle of the interior, at walk-in height.
  const standAt = axis === 'z'
    ? { x: cx + 0.5, y: groundY + 1, z: cz + 1.0 }
    : { x: cx + 1.0, y: groundY + 1, z: cz + 0.5 };
  return { standAt, centre: { x: cx, z: cz, groundY }, built: true };
}

/**
 * Arrange travel between dimensions: find a nearby existing portal or build a
 * new one at (cx, cz) with the given ground height, then return the standing
 * position. Callers must force-load the destination chunk first.
 */
export function travelToPortal(
  world: World,
  cx: number,
  cz: number,
  surfaceY: number,
  axis: 'x' | 'z' = 'z',
): PortalResult {
  const existing = findPortalNear(world, cx, cz, surfaceY);
  if (existing) {
    return { standAt: existing, centre: { x: Math.floor(existing.x), z: Math.floor(existing.z), groundY: surfaceY }, built: false };
  }
  return buildNetherPortal(world, cx, surfaceY, cz, axis);
}
