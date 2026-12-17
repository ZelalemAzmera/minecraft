import { BlockType, Entity, EntityType, Vec3 } from './types';
import type { WorldManager } from './world/world';

export interface MobHooks {
  getPlayerPosition(): Vec3;
  damagePlayer(amount: number): void;
}

const MOB_TYPES: ReadonlySet<EntityType> = new Set([
  EntityType.ZOMBIE,
  EntityType.SKELETON,
  EntityType.CREEPER,
]);
const MOB_HEALTH: Partial<Record<EntityType, number>> = {
  [EntityType.ZOMBIE]: 20,
  [EntityType.SKELETON]: 20,
  [EntityType.CREEPER]: 20,
};
const ATTACK_RANGE = 1.35;
const MOVE_SPEED = 1.8;
const SPAWN_INTERVAL = 30; // simulation ticks (1.5 seconds at 20 TPS)
const MAX_MOBS = 12;
const RANDOM_SPAN = 20;
let spawnTimer = 0;

export function isNight(timeOfDay: number): boolean {
  return timeOfDay >= 12000 && timeOfDay < 23000;
}

function countMobs(world: WorldManager): number {
  return world.getEntities().filter(e => MOB_TYPES.has(e.type)).length;
}

function spawnMob(world: WorldManager, type: EntityType, x: number, z: number): Entity | null {
  // Never query unloaded chunks: getBlock would generate a fresh chunk per probe.
  const chunk = world.getChunkAt(x, z);
  if (!chunk) return null;
  const localX = x - chunk.position.x * 16;
  const localZ = z - chunk.position.z * 16;
  const surface = chunk.getHeight(localX, localZ);
  if (!Number.isFinite(surface) || surface < 1 || surface >= 250) return null;
  if (world.getBlock(x, surface, z) === BlockType.WATER) return null;
  if (world.getBlock(x, surface + 1, z) !== BlockType.AIR) return null;
  if (world.getBlock(x, surface + 2, z) !== BlockType.AIR) return null;

  return world.spawnEntity({
    type,
    position: { x: x + 0.5, y: surface + 1, z: z + 0.5 },
    velocity: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    health: MOB_HEALTH[type] ?? 20,
    maxHealth: MOB_HEALTH[type] ?? 20,
    onGround: false,
    age: 0,
    data: { lastAttack: 0 },
  });
}

/** Spawn a capped number of mobs at night, chase the player, and despawn at day. */
export function updateMobs(world: WorldManager, hooks: MobHooks, _deltaTime: number): void {
  const night = isNight(world.getTimeOfDay());
  const player = hooks.getPlayerPosition();

  spawnTimer++;
  if (night && spawnTimer >= SPAWN_INTERVAL) {
    spawnTimer = 0; // Critical: reset, otherwise mobs spawn every frame and exhaust memory.
    if (countMobs(world) < MAX_MOBS) {
      const x = Math.floor(player.x) + Math.floor(Math.random() * (2 * RANDOM_SPAN + 1)) - RANDOM_SPAN;
      const z = Math.floor(player.z) + Math.floor(Math.random() * (2 * RANDOM_SPAN + 1)) - RANDOM_SPAN;
      if (Math.hypot(x - player.x, z - player.z) > 8) {
        spawnMob(world, (EntityType.ZOMBIE + Math.floor(Math.random() * 3)) as EntityType, x, z);
      }
    }
  }

  const now = Date.now();
  for (const entity of world.getEntities()) {
    if (!MOB_TYPES.has(entity.type)) continue;
    if (!night || Math.hypot(entity.position.x - player.x, entity.position.z - player.z) > 72) {
      world.removeEntity(entity.id);
      continue;
    }

    const dx = player.x - entity.position.x;
    const dz = player.z - entity.position.z;
    const dist = Math.hypot(dx, dz);
    entity.rotation.y = Math.atan2(dx, dz);

    if (dist > ATTACK_RANGE && dist > 0.001) {
      entity.velocity.x = (dx / dist) * MOVE_SPEED;
      entity.velocity.z = (dz / dist) * MOVE_SPEED;
    } else {
      entity.velocity.x = 0;
      entity.velocity.z = 0;
      const lastAttack = Number(entity.data.lastAttack ?? 0);
      if (dist <= ATTACK_RANGE && now - lastAttack >= 1100) {
        hooks.damagePlayer(entity.type === EntityType.CREEPER ? 3 : 2);
        entity.data.lastAttack = now;
      }
    }
  }
}
