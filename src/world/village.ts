import { BlockType, Vec3 } from '../types';

/** A generated village site. Coordinates are absolute world block coordinates. */
export interface VillageSite {
  x: number;
  z: number;
  groundY: number;
  radius: number;
  /** Absolute spawn points for the village's traders (feet positions). */
  villagers: Vec3[];
}

export interface VillageBlock {
  x: number;
  y: number;
  z: number;
  type: BlockType;
}

/** Half-size of the flattened village footprint (square). */
export const VILLAGE_RADIUS = 14;
/** Flattened border around the footprint so structures never float over cliffs. */
export const VILLAGE_FLATTEN_MARGIN = 1;

export function villageColumnKey(wx: number, wz: number): string {
  return `${wx},${wz}`;
}

/** Deterministic village layout relative to a site's centre and ground level. */
export function buildVillageLayout(site: { x: number; z: number; groundY: number }): VillageBlock[] {
  const blocks: VillageBlock[] = [];
  const set = (dx: number, dy: number, dz: number, type: BlockType) => {
    blocks.push({ x: site.x + dx, y: site.groundY + dy, z: site.z + dz, type });
  };
  const half = VILLAGE_RADIUS;

  // Cross paths through the centre of the village.
  for (let d = -half; d <= half; d++) {
    set(d, 0, 0, BlockType.COBBLESTONE);
    set(0, 0, d, BlockType.COBBLESTONE);
  }

  // 9x9 plaza with a stone-brick rim.
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      const rim = Math.abs(dx) === 4 || Math.abs(dz) === 4;
      set(dx, 0, dz, rim ? BlockType.STONE_BRICKS : BlockType.COBBLESTONE);
    }
  }

  // Simple 6x6 houses: plank floor, log corners, plank walls, glass windows,
  // a 2-high doorway on the plaza-facing wall, flat plank roof and a torch.
  const addHouse = (x0: number, z0: number, doorOnMaxZ: boolean) => {
    for (let dx = 0; dx < 6; dx++) for (let dz = 0; dz < 6; dz++) set(x0 + dx, 0, z0 + dz, BlockType.WOOD_PLANKS);
    for (let level = 1; level <= 3; level++) {
      for (let dx = 0; dx < 6; dx++) {
        for (let dz = 0; dz < 6; dz++) {
          const edgeX = dx === 0 || dx === 5;
          const edgeZ = dz === 0 || dz === 5;
          if (!edgeX && !edgeZ) continue;
          const corner = edgeX && edgeZ;
          // Doorway: two blocks wide on the front wall, two blocks high.
          const doorDz = doorOnMaxZ ? 5 : 0;
          const isDoor = edgeZ && !edgeX && dz === doorDz && (dx === 2 || dx === 3) && level <= 2;
          if (isDoor) continue;
          let type: BlockType = corner ? BlockType.WOOD_LOG : BlockType.WOOD_PLANKS;
          if (level === 2 && edgeX && !corner && (dz === 2 || dz === 3)) type = BlockType.GLASS;
          set(x0 + dx, level, z0 + dz, type);
        }
      }
    }
    for (let dx = 0; dx < 6; dx++) for (let dz = 0; dz < 6; dz++) set(x0 + dx, 4, z0 + dz, BlockType.WOOD_PLANKS);
    set(x0 + 2, 1, z0 + 2, BlockType.TORCH);
  };
  addHouse(6, -8, true);
  addHouse(-11, 3, false);

  // Farm plot south of the plaza: log border, tilled rows and a water channel.
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = 6; dz <= 10; dz++) {
      if (dx === -4 || dx === 4 || dz === 6 || dz === 10) set(dx, 0, dz, BlockType.WOOD_LOG);
      else if (dz === 8) set(dx, 0, dz, BlockType.WATER);
      else set(dx, 0, dz, BlockType.DIRT);
    }
  }

  // Well in the north-west quadrant.
  for (let dx = -10; dx <= -8; dx++) {
    for (let dz = -8; dz <= -6; dz++) {
      set(dx, 0, dz, dx === -9 && dz === -7 ? BlockType.WATER : BlockType.COBBLESTONE);
    }
  }
  for (const dx of [-10, -8]) for (const dz of [-8, -6]) { set(dx, 1, dz, BlockType.WOOD_LOG); set(dx, 2, dz, BlockType.WOOD_LOG); }
  for (let dx = -10; dx <= -8; dx++) for (let dz = -8; dz <= -6; dz++) set(dx, 3, dz, BlockType.WOOD_PLANKS);

  // Lamp posts on the plaza corners.
  for (const dx of [-5, 5]) {
    for (const dz of [-5, 5]) {
      set(dx, 1, dz, BlockType.WOOD_LOG);
      set(dx, 2, dz, BlockType.WOOD_LOG);
      set(dx, 3, dz, BlockType.TORCH);
    }
  }

  return blocks;
}

/** Villager spawn offsets on the open plaza (relative to site centre). */
export const VILLAGE_VILLAGER_OFFSETS: ReadonlyArray<{ dx: number; dz: number }> = [
  { dx: 2, dz: 2 },
  { dx: -2, dz: 2 },
  { dx: 1, dz: -2 },
];

/** Group layout blocks by column for fast per-chunk stamping. */
export function groupLayoutByColumn(blocks: VillageBlock[]): Map<string, VillageBlock[]> {
  const columns = new Map<string, VillageBlock[]>();
  for (const block of blocks) {
    const key = villageColumnKey(block.x, block.z);
    let list = columns.get(key);
    if (!list) { list = []; columns.set(key, list); }
    list.push(block);
  }
  return columns;
}

/** Spawn villagers at the village plaza locations. */
export function spawnVillagersAtSite(world: any, site: { x: number; z: number; groundY: number }): void {
  for (const offset of VILLAGE_VILLAGER_OFFSETS) {
    const wx = site.x + offset.dx;
    const wz = site.z + offset.dz;
    const wy = site.groundY + 1;
    const block = world.getBlock(wx, wy - 1, wz);
    if (block !== 0) continue; // needs solid ground
    if (world.getBlock(wx, wy, wz) !== 0 || world.getBlock(wx, wy + 1, wz) !== 0) continue;
    world.spawnEntity({
      type: 10, // EntityType.VILLAGER
      position: { x: wx + 0.5, y: wy, z: wz + 0.5 },
      velocity: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: Math.random() * Math.PI * 2, z: 0 },
      health: 20,
      maxHealth: 20,
      onGround: true,
      age: 0,
      data: { attackTimer: 0, hurtTime: 0, wanderTimer: Math.floor(Math.random() * 60), wanderYaw: Math.random() * Math.PI * 2 },
    });
  }
}
