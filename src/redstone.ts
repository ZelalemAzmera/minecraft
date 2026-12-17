import { BlockType } from './types';
import type { WorldManager } from './world/world';

/** Block types that carry/pass redstone signal */
const CONDUCTOR_TYPES: ReadonlySet<BlockType> = new Set<BlockType>([
  BlockType.REDSTONE_BLOCK,
  BlockType.REDSTONE_WIRE,
  BlockType.REPEATER,
  BlockType.COMPARATOR,
  BlockType.PISTON,
  BlockType.STICKY_PISTON,
  BlockType.OBSERVER,
  BlockType.DISPENSER,
  BlockType.DROPPER,
  BlockType.TRIPWIRE_HOOK,
]);

/** Block types whose power comes from a toggle state (lever, button, pressure plate, redstone block) */
const TOGGLE_TYPES: ReadonlySet<BlockType> = new Set<BlockType>([
  BlockType.REDSTONE_BLOCK,
  BlockType.LEVER,
  BlockType.BUTTON,
  BlockType.PRESSURE_PLATE,
]);

/** All block types that participate in redstone (conductors + toggle inputs + daylight sensor) */
const SIGNAL_TYPES: ReadonlySet<BlockType> = new Set<BlockType>([
  ...Array.from(CONDUCTOR_TYPES),
  ...Array.from(TOGGLE_TYPES),
  BlockType.DAYLIGHT_SENSOR,
]);

const DAY_START = 12000; // timeOfDay value at which the "day" begins (20:00 in this sim)

function posKey(x: number, z: number): string {
  return x + ',' + z;
}

function neighbors(key: string): string[] {
  const [x, z] = key.split(',').map(Number);
  const out: string[] = [];
  out.push(posKey(x - 1, z));
  out.push(posKey(x + 1, z));
  out.push(posKey(x, z - 1));
  out.push(posKey(x, z + 1));
  return out;
}

/**
 * Simplified redstone signal simulation.
 * Supports: redstone block, redstone wire, repeater, comparator, piston, sticky piston,
 * observer, dispenser, droppers, tripwire hook, lever, button, pressure plate.
 * Signals are binary (on/off) and propagate through adjacent conductor cells.
 */
export class RedstoneSimulator {
  /** toggle state for lever/button/pressure plate/redstone block, keyed by "x,z" */
  private toggleState = new Map<string, boolean>();
  /** computed power map, keyed by "x,z" */
  private power = new Map<string, number>();

  /** Collect conductor positions near the player by sampling blocks in a window. */
  private collect(world: WorldManager): Map<string, BlockType> {
    const positions = new Map<string, BlockType>();
    const player = world.getPlayerPosition();
    const cx = Math.floor(player.x);
    const cz = Math.floor(player.z);
    const R = 8; // block radius around the player
    for (let x = cx - R; x <= cx + R; x++) {
      for (let z = cz - R; z <= cz + R; z++) {
        // Skip unloaded chunks (getBlock would generate a temporary chunk)
        if (!world.getChunkAt(x, z)) continue;
        // Redstone components typically occupy the lowest 4 block layers
        for (let y = 0; y < 4; y++) {
          const t = world.getBlock(x, y, z);
          if (t !== BlockType.AIR && SIGNAL_TYPES.has(t)) {
            const key = posKey(x, z);
            if (!positions.has(key)) positions.set(key, t);
          }
        }
      }
    }
    return positions;
  }

  /** Run one simulation tick. Call every game tick. */
  update(world: WorldManager): void {
    const positions = this.collect(world);
    const power = new Map<string, number>();

    // Seed constant sources (redstone blocks, toggles, daylight sensor)
    for (const [key, t] of positions) {
      if (t === BlockType.REDSTONE_BLOCK) {
        power.set(key, this.toggleState.get(key) ? 15 : 0);
      } else if (TOGGLE_TYPES.has(t)) {
        power.set(key, this.toggleState.get(key) ? 1 : 0);
      } else if (t === BlockType.DAYLIGHT_SENSOR) {
        power.set(key, world.getTimeOfDay() < DAY_START ? 1 : 0);
      }
    }

    // Relax signals: non-source conductors take the max of their neighbors
    for (let iter = 0; iter < 4; iter++) {
      for (const [key, t] of positions) {
        if (TOGGLE_TYPES.has(t) || t === BlockType.DAYLIGHT_SENSOR) continue;
        let p = 0;
        for (const n of neighbors(key)) {
          const np = power.get(n) ?? 0;
          if (np > p) p = np;
        }
        power.set(key, p);
      }
    }

    this.power = power;
  }

  /** Get the current redstone signal strength at a xz position (0 = off). */
  getPower(x: number, z: number): number {
    return this.power.get(posKey(x, z)) ?? 0;
  }

  /** Toggle a lever/button/pressure plate/redstone block. */
  toggle(x: number, z: number): boolean {
    const key = posKey(x, z);
    const on = !(this.toggleState.get(key) ?? false);
    this.toggleState.set(key, on);
    return on;
  }

  /** Set the toggle state directly (on = true). */
  setToggle(x: number, z: number, on: boolean): void {
    this.toggleState.set(posKey(x, z), on);
  }
}

/** Convenience singleton used by the game loop. */
export const redstoneSim = new RedstoneSimulator();
