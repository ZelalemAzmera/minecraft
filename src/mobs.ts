import { BlockType, Entity, EntityType, ItemStack, Vec3 } from './types';
import type { WorldManager } from './world/world';
import { isSolidBlock } from './world/blocks';
import { HOSTILE_TYPES, PASSIVE_TYPES, getMobDrops, getMobExperience, MOB_ATTACK_DAMAGE } from './entities/combat';
import { createOfferState } from './trading';

export interface MobHooks {
  getPlayerPosition(): Vec3;
  damagePlayer(amount: number, source?: EntityType): void;
}

export interface MobDamageResult {
  killed: boolean;
  drops: ItemStack[];
  experience: number;
}

// Vanilla 26.4.1 max health, read from entity createAttributes() bytecode.
const MOB_HEALTH: Partial<Record<EntityType, number>> = {
  [EntityType.ZOMBIE]: 20, [EntityType.SKELETON]: 20, [EntityType.CREEPER]: 20,
  [EntityType.SPIDER]: 16, [EntityType.ENDERMAN]: 40, [EntityType.WITHER_SKELETON]: 20,
  [EntityType.BLAZE]: 20, [EntityType.VILLAGER]: 20, [EntityType.COW]: 10,
  [EntityType.PIG]: 10, [EntityType.SHEEP]: 8, [EntityType.CHICKEN]: 4,
  [EntityType.ENDER_DRAGON]: 200,
};
const ATTACK_RANGE = 1.6;
const HOSTILE_SPEED = 2.0;
const PASSIVE_SPEED = 1.0;
const SPAWN_INTERVAL = 60; // simulation ticks (3 seconds at 20 TPS)
const MAX_HOSTILE = 8;
const MAX_PASSIVE = 6;
const MAX_ATTACKERS = 1; // prevent overlapping mobs from stun-locking a new player
const RANDOM_SPAN = 20;
const ATTACK_COOLDOWN_TICKS = 60;
const GRAVITY = 22;
// Passive animals only spawn in bright daylight (not at dawn/dusk), while
// hostiles spawn at night; both despawn when their window ends.
const DAYTIME_START = 2000;
const DAYTIME_END = 10000;
let spawnTimer = 0;

export function isNight(timeOfDay: number): boolean {
  return timeOfDay >= 12000 && timeOfDay < 23000;
}

function countMobs(world: WorldManager, types: ReadonlySet<EntityType>): number {
  return world.getEntities().filter(e => types.has(e.type)).length;
}

function spawnMob(world: WorldManager, type: EntityType, x: number, z: number, referenceY: number, heightWindow = 8): Entity | null {
  // Never query unloaded chunks: getBlock would generate a fresh chunk per probe.
  const chunk = world.getChunkAt(x, z);
  if (!chunk) return null;
  const localX = x - chunk.position.x * 16;
  const localZ = z - chunk.position.z * 16;
  const surface = chunk.getHeight(localX, localZ);
  if (!Number.isFinite(surface) || surface < 1 || surface >= 250) return null;
  // Only surface spawns close to the player's elevation; deep valleys/caves below
  // the player are unreachable and would just waste the mob cap.
  if (Math.abs(surface + 1 - referenceY) > heightWindow) return null;
  const ground = world.getBlock(x, surface, z);
  if (ground === BlockType.WATER || ground === BlockType.LEAVES || ground === BlockType.WOOD_LOG) return null;
  if (PASSIVE_TYPES.has(type) && ground !== BlockType.GRASS) return null;
  if (world.getBlock(x, surface + 1, z) !== BlockType.AIR) return null;
  if (world.getBlock(x, surface + 2, z) !== BlockType.AIR) return null;
  const maxHealth = MOB_HEALTH[type] ?? 20;
  const data: Record<string, unknown> = { attackTimer: 0, hurtTime: 0, wanderTimer: Math.floor(Math.random() * 60), wanderYaw: Math.random() * Math.PI * 2 };
  if (type === EntityType.VILLAGER) data.offers = createOfferState();
  return world.spawnEntity({
    type,
    position: { x: x + 0.5, y: surface + 1, z: z + 0.5 },
    velocity: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: Math.random() * Math.PI * 2, z: 0 },
    health: maxHealth,
    maxHealth,
    onGround: true,
    age: 0,
    data,
  });
}

/** Treat unloaded chunks as solid so mobs never walk or fall out of the loaded world. */
function blockForMob(world: WorldManager, x: number, y: number, z: number): BlockType {
  if (!world.getChunkAt(x, z)) return BlockType.BEDROCK;
  return world.getBlock(x, y, z);
}

function solidForMob(world: WorldManager, x: number, y: number, z: number): boolean {
  const block = blockForMob(world, Math.floor(x), Math.floor(y), Math.floor(z));
  return block !== BlockType.AIR && isSolidBlock(block);
}

function moveMob(world: WorldManager, entity: Entity, dt: number): void {
  const pos = entity.position;
  const vel = entity.velocity;
  const half = 0.3;
  const height = 1.7;
  const blockedAt = (x: number, y: number, z: number): boolean =>
    solidForMob(world, x - half, y, z - half) || solidForMob(world, x + half, y, z - half) ||
    solidForMob(world, x - half, y, z + half) || solidForMob(world, x + half, y, z + half) ||
    solidForMob(world, x - half, y + height, z - half) || solidForMob(world, x + half, y + height, z - half) ||
    solidForMob(world, x - half, y + height, z + half) || solidForMob(world, x + half, y + height, z + half);

  // Horizontal movement with simple 1-block step-up.
  const nextX = pos.x + vel.x * dt;
  if (!blockedAt(nextX, pos.y, pos.z)) {
    pos.x = nextX;
  } else if (entity.onGround && !blockedAt(nextX, pos.y + 1, pos.z)) {
    pos.x = nextX; pos.y += 1;
  } else {
    vel.x = 0;
  }
  const nextZ = pos.z + vel.z * dt;
  if (!blockedAt(pos.x, pos.y, nextZ)) {
    pos.z = nextZ;
  } else if (entity.onGround && !blockedAt(pos.x, pos.y + 1, nextZ)) {
    pos.z = nextZ; pos.y += 1;
  } else {
    vel.z = 0;
  }

  // Gravity and ground collision.
  vel.y = Math.max(-40, vel.y - GRAVITY * dt);
  const nextY = pos.y + vel.y * dt;
  if (vel.y <= 0 && (solidForMob(world, pos.x, nextY, pos.z) || solidForMob(world, pos.x, nextY + 0.01, pos.z))) {
    pos.y = Math.floor(nextY) + 1;
    vel.y = 0;
    entity.onGround = true;
  } else {
    pos.y = nextY;
    entity.onGround = false;
  }
}

/** Apply damage + knockback to a mob. Removes it and returns drops when killed. */
export function damageMob(world: WorldManager, entity: Entity, damage: number, knockback?: Vec3): MobDamageResult {
  entity.health = Math.max(0, entity.health - damage);
  entity.data.hurtTime = 8;
  if (knockback) {
    entity.velocity.x = knockback.x;
    entity.velocity.z = knockback.z;
    entity.velocity.y = Math.max(entity.velocity.y, 4.2);
    entity.onGround = false;
  }
  if (entity.health > 0) return { killed: false, drops: [], experience: 0 };
  const drops = getMobDrops(entity.type);
  const experience = getMobExperience(entity.type);
  world.removeEntity(entity.id);
  return { killed: true, drops, experience };
}

/** Spawn mobs, move them, and resolve hostile attacks. Called once per simulation tick. */
export function updateMobs(world: WorldManager, hooks: MobHooks, deltaTime: number): void {
  const timeOfDay = world.getTimeOfDay();
  const player = hooks.getPlayerPosition();
  // The Nether has no day/night cycle: hostiles spawn and persist continuously.
  const nether = world.isNetherArea(player.x);
  const end = world.isEndArea(player.x);
  const night = isNight(timeOfDay) || nether;
  const daytime = !nether && !end && timeOfDay >= DAYTIME_START && timeOfDay < DAYTIME_END;

  spawnTimer++;
  if (spawnTimer >= SPAWN_INTERVAL) {
    spawnTimer = 0;
    const hostile = night && countMobs(world, HOSTILE_TYPES) < MAX_HOSTILE;
    const passive = daytime && countMobs(world, PASSIVE_TYPES) < MAX_PASSIVE;
    if (hostile || passive) {
      // Sample a handful of columns per interval so hills/valleys around the
      // player do not starve spawning for long stretches. The Nether's rugged
      // terrain gets more attempts and a wider elevation window.
      const attempts = nether ? 16 : 8;
      for (let attempt = 0; attempt < attempts; attempt++) {
        const x = Math.floor(player.x) + Math.floor(Math.random() * (2 * RANDOM_SPAN + 1)) - RANDOM_SPAN;
        const z = Math.floor(player.z) + Math.floor(Math.random() * (2 * RANDOM_SPAN + 1)) - RANDOM_SPAN;
        const dist = Math.hypot(x - player.x, z - player.z);
        if (hostile && dist <= 8) continue;
        if (passive && (dist <= 6 || dist >= 26)) continue;
        const type = nether
          ? (Math.random() < 0.7 ? EntityType.BLAZE : EntityType.MAGMA_CUBE)
          : hostile
            ? (EntityType.ZOMBIE + Math.floor(Math.random() * 3)) as EntityType
            : [EntityType.COW, EntityType.PIG, EntityType.SHEEP, EntityType.CHICKEN][Math.floor(Math.random() * 4)];
        if (spawnMob(world, type, x, z, player.y, nether ? 12 : 8)) break;
      }
    }
  }

  // Only the nearest few hostiles actively chase the player; the rest wander
  // so a crowded night stays survivable for an unarmored player.
  const pursuers = new Set<number>();
  if (night) {
    world.getEntities()
      .filter(e => HOSTILE_TYPES.has(e.type) && e.health > 0)
      .map(e => ({ e, dist: Math.hypot(e.position.x - player.x, e.position.z - player.z) }))
      .filter(entry => entry.dist <= 32)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, MAX_ATTACKERS)
      .forEach(entry => pursuers.add(entry.e.id));
  }

  for (const entity of world.getEntities()) {
    const dragon = entity.type === EntityType.ENDER_DRAGON;
    const hostile = HOSTILE_TYPES.has(entity.type);
    const passive = PASSIVE_TYPES.has(entity.type);
    if (!hostile && !passive && !dragon) continue;
    const pdx = entity.position.x - player.x;
    const pdz = entity.position.z - player.z;
    const playerDist = Math.hypot(pdx, pdz);
    // The dragon never despawns; other mobs follow the usual distance rules.
    const despawn = !dragon && (playerDist > 72 || (hostile && !night) || (passive && playerDist > 48));
    if (despawn) {
      world.removeEntity(entity.id);
      continue;
    }

    entity.age++;
    const hurtTime = Number(entity.data.hurtTime ?? 0);
    if (hurtTime > 0) {
      entity.data.hurtTime = hurtTime - 1;
      // Knocked-back mobs slide and slow down without chasing.
      entity.velocity.x *= 0.82;
      entity.velocity.z *= 0.82;
      moveMob(world, entity, deltaTime);
      continue;
    }

    if (dragon) {
      // The dragon hovers above the player and swoops for melee hits.
      const dist = Math.hypot(pdx, pdz) || 0.001;
      entity.rotation.y = Math.atan2(pdx, pdz);
      let attackTimer = Math.max(0, Number(entity.data.attackTimer ?? 0) - 1);
      if (dist > 4) {
        entity.velocity.x = (-pdx / dist) * 2.5;
        entity.velocity.z = (-pdz / dist) * 2.5;
      } else {
        entity.velocity.x = 0;
        entity.velocity.z = 0;
        if (attackTimer <= 0) {
          attackTimer = 50;
          hooks.damagePlayer(MOB_ATTACK_DAMAGE[EntityType.ENDER_DRAGON] ?? 6, EntityType.ENDER_DRAGON);
        }
      }
      entity.data.attackTimer = attackTimer;
      // The dragon integrates its own hover/swoop motion; world physics skips it.
      entity.velocity.y = 0;
      entity.position.x += entity.velocity.x * deltaTime;
      entity.position.z += entity.velocity.z * deltaTime;
      entity.position.y += (player.y + 6 - entity.position.y) * Math.min(1, 1.5 * deltaTime);
      entity.onGround = false;
      continue;
    }

    if (hostile && pursuers.has(entity.id)) {
      const dx = player.x - entity.position.x;
      const dz = player.z - entity.position.z;
      const dist = Math.hypot(dx, dz);
      entity.rotation.y = Math.atan2(dx, dz);
      let attackTimer = Math.max(0, Number(entity.data.attackTimer ?? 0) - 1);
      if (dist > ATTACK_RANGE && dist > 0.001) {
        entity.velocity.x = (dx / dist) * HOSTILE_SPEED;
        entity.velocity.z = (dz / dist) * HOSTILE_SPEED;
      } else {
        entity.velocity.x = 0;
        entity.velocity.z = 0;
        if (attackTimer <= 0) {
          attackTimer = ATTACK_COOLDOWN_TICKS;
          hooks.damagePlayer(MOB_ATTACK_DAMAGE[entity.type] ?? 2, entity.type);
        }
      }
      entity.data.attackTimer = attackTimer;
    } else {
      // Passive wander (idle hostiles that are not chasing also drift around).
      let wanderTimer = Number(entity.data.wanderTimer ?? 0) - 1;
      if (wanderTimer <= 0) {
        wanderTimer = 80 + Math.floor(Math.random() * 120);
        entity.data.wanderYaw = Math.random() * Math.PI * 2;
        entity.data.wandering = Math.random() < 0.6;
      }
      entity.data.wanderTimer = wanderTimer;
      const yaw = Number(entity.data.wanderYaw ?? 0);
      if (entity.data.wandering) {
        entity.velocity.x = Math.sin(yaw) * PASSIVE_SPEED;
        entity.velocity.z = Math.cos(yaw) * PASSIVE_SPEED;
        entity.rotation.y = yaw;
      } else {
        entity.velocity.x = 0;
        entity.velocity.z = 0;
      }
    }
    moveMob(world, entity, deltaTime);
  }
}
