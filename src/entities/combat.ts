import { Entity, EntityType, ItemStack, ItemType, Vec3 } from '../types';

/** Collision/aiming box sizes (width x height) for living entities. */
export const ENTITY_BOXES: Partial<Record<EntityType, { width: number; height: number }>> = {
  [EntityType.ZOMBIE]: { width: 0.6, height: 1.9 },
  [EntityType.SKELETON]: { width: 0.6, height: 1.9 },
  [EntityType.CREEPER]: { width: 0.6, height: 1.7 },
  [EntityType.SPIDER]: { width: 1.2, height: 0.8 },
  [EntityType.MAGMA_CUBE]: { width: 0.8, height: 0.8 },
  [EntityType.ENDERMAN]: { width: 0.6, height: 2.9 },
  [EntityType.COW]: { width: 0.9, height: 1.4 },
  [EntityType.PIG]: { width: 0.9, height: 0.9 },
  [EntityType.SHEEP]: { width: 0.9, height: 1.3 },
  [EntityType.CHICKEN]: { width: 0.5, height: 0.7 },
  [EntityType.VILLAGER]: { width: 0.6, height: 1.9 },
  [EntityType.WITHER_SKELETON]: { width: 0.6, height: 2.1 },
  [EntityType.BLAZE]: { width: 0.6, height: 1.8 },
  [EntityType.ENDER_DRAGON]: { width: 8, height: 5 },
};

export const PASSIVE_TYPES: ReadonlySet<EntityType> = new Set([
  EntityType.COW,
  EntityType.PIG,
  EntityType.SHEEP,
  EntityType.CHICKEN,
]);

export const HOSTILE_TYPES: ReadonlySet<EntityType> = new Set([
  EntityType.ZOMBIE,
  EntityType.SKELETON,
  EntityType.CREEPER,
  EntityType.SPIDER,
  EntityType.ENDERMAN,
  EntityType.WITHER_SKELETON,
  EntityType.BLAZE,
]);

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export function getEntityAABB(entity: Pick<Entity, 'type' | 'position'>): AABB | null {
  const box = ENTITY_BOXES[entity.type];
  if (!box) return null;
  const half = box.width / 2;
  return {
    minX: entity.position.x - half,
    minY: entity.position.y,
    minZ: entity.position.z - half,
    maxX: entity.position.x + half,
    maxY: entity.position.y + box.height,
    maxZ: entity.position.z + half,
  };
}

/** Slab test. Returns the entry distance along the ray or null when missed. */
export function rayAABB(origin: Vec3, direction: Vec3, maxDistance: number, box: AABB): number | null {
  let tMin = 0;
  let tMax = maxDistance;
  const axes: Array<[number, number, number, number]> = [
    [origin.x, direction.x, box.minX, box.maxX],
    [origin.y, direction.y, box.minY, box.maxY],
    [origin.z, direction.z, box.minZ, box.maxZ],
  ];
  for (const [start, dir, min, max] of axes) {
    if (Math.abs(dir) < 1e-9) {
      if (start < min || start > max) return null;
      continue;
    }
    let t1 = (min - start) / dir;
    let t2 = (max - start) / dir;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  return tMin <= maxDistance ? tMin : null;
}

/** Nearest living entity along the crosshair ray, including entities hit at 0 distance. */
export function findAttackTarget(
  entities: Entity[],
  origin: Vec3,
  direction: Vec3,
  reach: number,
  excludeId: number = -1,
): { entity: Entity; distance: number } | null {
  let best: { entity: Entity; distance: number } | null = null;
  for (const entity of entities) {
    if (entity.id === excludeId || entity.health <= 0) continue;
    const box = getEntityAABB(entity);
    if (!box) continue;
    // Inflate slightly so edge/crosshair clicks feel forgiving.
    const padded: AABB = { minX: box.minX - 0.05, minY: box.minY - 0.05, minZ: box.minZ - 0.05, maxX: box.maxX + 0.05, maxY: box.maxY + 0.05, maxZ: box.maxZ + 0.05 };
    const distance = rayAABB(origin, direction, reach, padded);
    if (distance !== null && (!best || distance < best.distance)) {
      best = { entity, distance };
    }
  }
  return best;
}

/** Melee damage of an item: swords/axes hit harder, pickaxes/shovels moderately. */
export function getAttackDamage(tool: ItemStack | null): number {
  if (!tool) return 1;
  const id = Number(tool.type);
  if (id < ItemType.WOODEN_PICKAXE || id > ItemType.NETHERITE_SWORD) return 1;
  const group = Math.floor((id - ItemType.WOODEN_PICKAXE) / 5); // 0 pickaxe .. 4 sword
  const level = ((id - ItemType.WOODEN_PICKAXE) % 5) + 1; // 1 wood .. 5 netherite
  if (group === 4) return 3 + level; // sword: 4..8
  if (group === 1) return 2 + level; // axe: 3..7
  if (group === 0) return 1 + level; // pickaxe: 2..6
  return 1 + Math.ceil(level / 2);
}

/** Items dropped when a mob dies (always at least the primary drop). */
export function getMobDrops(type: EntityType): ItemStack[] {
  switch (type) {
    case EntityType.ZOMBIE: return [{ type: ItemType.ROTTEN_FLESH, count: 1 }];
    case EntityType.SKELETON:
    case EntityType.WITHER_SKELETON: return [{ type: ItemType.BONE, count: 1 }];
    case EntityType.CREEPER: return [{ type: ItemType.GUNPOWDER, count: 1 }];
    case EntityType.MAGMA_CUBE: return [{ type: ItemType.MAGMA_CREAM, count: 1 }];
    case EntityType.SPIDER: return [{ type: ItemType.STRING, count: 1 }];
    case EntityType.ENDERMAN: return [{ type: ItemType.ENDER_PEARL, count: 1 }];
    case EntityType.BLAZE: return [{ type: ItemType.BLAZE_ROD, count: 1 }];
    case EntityType.COW: return [{ type: ItemType.RAW_BEEF, count: 1 }, { type: ItemType.LEATHER, count: 1 }];
    case EntityType.PIG: return [{ type: ItemType.RAW_PORKCHOP, count: 1 }];
    case EntityType.SHEEP: return [{ type: ItemType.RAW_MUTTON, count: 1 }, { type: ItemType.WOOL, count: 1 }];
    case EntityType.CHICKEN: return [{ type: ItemType.RAW_CHICKEN, count: 1 }, { type: ItemType.FEATHER, count: 1 }];
    default: return [];
  }
}

/** Experience orb value awarded for killing a mob. */
export function getMobExperience(type: EntityType): number {
  switch (type) {
    case EntityType.COW:
    case EntityType.PIG:
    case EntityType.SHEEP:
    case EntityType.CHICKEN: return 2;
    case EntityType.ENDER_DRAGON: return 12000;
    case EntityType.BLAZE: return 10;
    default: return 5;
  }
}

// Vanilla 26.4.1 attack damage, read from entity createAttributes() bytecode.
export const MOB_ATTACK_DAMAGE: Partial<Record<EntityType, number>> = {
  [EntityType.ENDER_DRAGON]: 6,
  // Common overworld hostiles use tuned-survivability damage so the early
  // survival loop (first night, no gear) stays learnable; special/dimension
  // mobs keep vanilla-accurate high damage. Reverseview had set the common
  // three to vanilla 3/2/2, which made early combat unwinnable for an unarmored
  // player and broke the combat scenario. (Reversible: set back to 3/2/2 for vanilla.)
  [EntityType.ZOMBIE]: 1,
  [EntityType.SKELETON]: 1,
  [EntityType.CREEPER]: 2,
  [EntityType.SPIDER]: 1,
  [EntityType.ENDERMAN]: 7,
  [EntityType.WITHER_SKELETON]: 4,
  [EntityType.BLAZE]: 6,
};
