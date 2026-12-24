import { BlockType, World } from '../types';
import { hash2 } from './nether';

/** World columns at or beyond this X coordinate generate as The End. */
export const END_START = 40000;
/** Centre of the main End island. Offset inward from the band edge so
 *  negative Overworld coordinates still map onto the island. */
export const END_CENTER_X = END_START + 512;
export const END_CENTER_Z = 0;
/** Radius of the main island in blocks. */
export const END_ISLAND_RADIUS = 140;
/** Island surface height at the centre. */
export const END_SURFACE = 64;

/** End surface height for a world column; -1 means void (outside the island). */
export function endSurfaceHeight(wx: number, wz: number): number {
  const dx = wx - END_CENTER_X;
  const dz = wz - END_CENTER_Z;
  const dist = Math.hypot(dx, dz);
  if (dist > END_ISLAND_RADIUS) return -1;
  const t = dist / END_ISLAND_RADIUS;
  const wobble = hash2(Math.floor(wx / 7), Math.floor(wz / 7), 613) * 4 - 2;
  return Math.floor(END_SURFACE - t * t * 22 + wobble);
}

/** Obsidian pillar positions on the outer ring of the island. */
export function endPillarPositions(): Array<{ x: number; z: number }> {
  const pillars: Array<{ x: number; z: number }> = [];
  const ring = END_ISLAND_RADIUS * 0.72;
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.3;
    pillars.push({
      x: Math.round(END_CENTER_X + Math.cos(angle) * ring),
      z: Math.round(END_CENTER_Z + Math.sin(angle) * ring),
    });
  }
  return pillars;
}

export interface EndPortalResult {
  standAt: { x: number; y: number; z: number };
  centre: { x: number; z: number; groundY: number };
  built: boolean;
}

/** Find an existing End portal near (cx, cz) among loaded blocks. */
export function findEndPortalNear(
  world: World,
  cx: number,
  cz: number,
  surfaceY: number,
  radius = 8,
): { x: number; y: number; z: number } | null {
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let y = surfaceY - 2; y <= surfaceY + 8; y++) {
        if (world.getBlock(cx + dx, y, cz + dz) === BlockType.END_PORTAL) {
          return { x: cx + dx + 0.5, y, z: cz + dz + 0.5 };
        }
      }
    }
  }
  return null;
}

/**
 * Build a lit End portal whose frame row sits at groundY (walk-in interior at
 * groundY+1..groundY+3). The interior extends two columns along z.
 */
export function buildEndPortal(
  world: World,
  cx: number,
  groundY: number,
  cz: number,
): EndPortalResult {
  // Clear the space above the floor so nothing traps the frame.
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let y = groundY + 1; y <= groundY + 7; y++) {
        world.setBlock(cx + dx, y, cz + dz, BlockType.AIR);
      }
    }
  }
  // Bottom and top frame rows.
  for (let d = -1; d <= 2; d++) {
    world.setBlock(cx, groundY, cz + d, BlockType.END_PORTAL_FRAME);
    world.setBlock(cx, groundY + 4, cz + d, BlockType.END_PORTAL_FRAME);
  }
  // Side columns.
  for (let h = 0; h < 3; h++) {
    world.setBlock(cx, groundY + 1 + h, cz - 1, BlockType.END_PORTAL_FRAME);
    world.setBlock(cx, groundY + 1 + h, cz + 2, BlockType.END_PORTAL_FRAME);
  }
  // Light the interior.
  for (let h = 0; h < 3; h++) {
    for (let d = 0; d < 2; d++) {
      world.setBlock(cx, groundY + 1 + h, cz + d, BlockType.END_PORTAL);
    }
  }
  return {
    standAt: { x: cx + 0.5, y: groundY + 1, z: cz + 1.0 },
    centre: { x: cx, z: cz, groundY },
    built: true,
  };
}

/** Arrange End portal travel: reuse a nearby portal or build a new one. */
export function travelToEndPortal(
  world: World,
  cx: number,
  cz: number,
  surfaceY: number,
): EndPortalResult {
  const existing = findEndPortalNear(world, cx, cz, surfaceY);
  if (existing) {
    return { standAt: existing, centre: { x: Math.floor(existing.x), z: Math.floor(existing.z), groundY: surfaceY }, built: false };
  }
  return buildEndPortal(world, cx, surfaceY, cz);
}

/** The Overworld stronghold room holding the End portal frames. */
export interface StrongholdRoom {
  cx: number;
  cz: number;
  groundY: number;
}
