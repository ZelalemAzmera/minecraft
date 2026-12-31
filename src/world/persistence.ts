import { BlockType, CHUNK_HEIGHT, CHUNK_SIZE, ItemStack, Vec3 } from '../types';
import { getMaxDurability } from '../items/registry';

/** localStorage key for the single-player save slot. */
export const SAVE_STORAGE_KEY = 'minecraft-replica-world-v1';
export const SAVE_VERSION = 1;

/** Player state persisted with the world. */
export interface SavedPlayerState {
  position: Vec3;
  rotation: Vec3;
  health: number;
  hunger: number;
  saturation: number;
  experience: number;
  level: number;
  selectedSlot: number;
  inventory: (ItemStack | null)[];
}

/** A block entity (chest / furnace / crafting table) with its inventory. */
export interface SavedBlockEntity {
  type: BlockType;
  x: number;
  y: number;
  z: number;
  data: Record<string, unknown>;
}

/** Complete persisted world snapshot. */
export interface WorldSave {
  version: number;
  seed: number;
  savedAt: number;
  timeOfDay: number;
  dayTime: number;
  moonPhase: number;
  raining: boolean;
  thundering: boolean;
  /** chunkKey -> flat [localBlockIndex, blockType, ...] pairs of player edits. */
  edits: Record<string, number[]>;
  blockEntities: SavedBlockEntity[];
  player: SavedPlayerState | null;
}

const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT;
const INVENTORY_SIZE = 36;

/** Convert a chunk-local block index back to local coordinates. */
export function decodeChunkIndex(index: number): { x: number; y: number; z: number } {
  const x = index % CHUNK_SIZE;
  const z = Math.floor(index / CHUNK_SIZE) % CHUNK_SIZE;
  const y = Math.floor(index / (CHUNK_SIZE * CHUNK_SIZE));
  return { x, y, z };
}

/** Serialize per-chunk block edits into flat arrays for JSON storage. */
export function encodeEdits(edits: ReadonlyMap<string, ReadonlyMap<number, number>>): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [key, map] of edits) {
    if (map.size === 0) continue;
    const flat: number[] = [];
    for (const [index, type] of map) flat.push(index, type);
    out[key] = flat;
  }
  return out;
}

/** Validate raw edit arrays and convert them back into chunk edit maps. */
export function decodeEdits(raw: unknown): Map<string, Map<number, number>> {
  const result = new Map<string, Map<number, number>>();
  if (!raw || typeof raw !== 'object') return result;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue;
    const map = new Map<number, number>();
    for (let i = 0; i + 1 < value.length; i += 2) {
      const index = Number(value[i]);
      const type = Number(value[i + 1]);
      if (Number.isInteger(index) && index >= 0 && index < CHUNK_VOLUME &&
          Number.isInteger(type) && type >= 0 && type <= 0xffff) {
        map.set(index, type);
      }
    }
    if (map.size > 0) result.set(key, map);
  }
  return result;
}

function sanitizeEdits(raw: unknown): Record<string, number[]> {
  return encodeEdits(decodeEdits(raw));
}

function finiteNumber(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function sanitizeVec3(raw: unknown): Vec3 | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  const x = finiteNumber(v.x);
  const y = finiteNumber(v.y);
  const z = finiteNumber(v.z);
  if (x === null || y === null || z === null) return null;
  return { x, y, z };
}

function sanitizeItem(raw: unknown): ItemStack | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const type = finiteNumber(item.type);
  const count = finiteNumber(item.count);
  if (type === null || !Number.isInteger(type) || type <= 0 || type > 0xffff) return null;
  if (count === null || count <= 0) return null;
  const stack: ItemStack = {
    type: Math.floor(type) as ItemStack['type'],
    count: Math.max(1, Math.min(64, Math.floor(count))),
  };
  const damage = finiteNumber(item.damage);
  if (damage !== null && damage >= 0) {
    const max = getMaxDurability(Math.floor(type));
    // Clamp to one below max: an item at/over max should have broken already,
    // so a corrupt or stale value must never resurrect a destroyed tool.
    stack.damage = max !== undefined ? Math.min(Math.floor(damage), max - 1) : Math.floor(damage);
  }
  if (item.nbt && typeof item.nbt === 'object' && !Array.isArray(item.nbt)) {
    stack.nbt = item.nbt as Record<string, unknown>;
  }
  return stack;
}

/** Validate a persisted player snapshot, rejecting corrupt entries. */
export function sanitizePlayerSave(raw: unknown): SavedPlayerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const position = sanitizeVec3(p.position);
  if (!position) return null;
  const rotation = sanitizeVec3(p.rotation) ?? { x: 0, y: 0, z: 0 };
  const health = Math.max(1, Math.min(20, Math.floor(finiteNumber(p.health) ?? 20)));
  const hunger = Math.max(0, Math.min(20, Math.floor(finiteNumber(p.hunger) ?? 20)));
  const saturation = Math.max(0, Math.min(hunger, finiteNumber(p.saturation) ?? 0));
  const experience = Math.max(0, Math.floor(finiteNumber(p.experience) ?? 0));
  const level = Math.max(0, Math.floor(finiteNumber(p.level) ?? 0));
  const selectedSlot = Math.max(0, Math.min(8, Math.floor(finiteNumber(p.selectedSlot) ?? 0)));
  const inventory: (ItemStack | null)[] = new Array(INVENTORY_SIZE).fill(null);
  if (Array.isArray(p.inventory)) {
    for (let i = 0; i < Math.min(INVENTORY_SIZE, p.inventory.length); i++) {
      inventory[i] = sanitizeItem(p.inventory[i]);
    }
  }
  return { position, rotation, health, hunger, saturation, experience, level, selectedSlot, inventory };
}

function sanitizeBlockEntities(raw: unknown): SavedBlockEntity[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedBlockEntity[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const type = finiteNumber(e.type);
    const x = finiteNumber(e.x);
    const y = finiteNumber(e.y);
    const z = finiteNumber(e.z);
    if (type === null || x === null || y === null || z === null) continue;
    if (!Number.isInteger(type) || !Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) continue;
    if (y < 0 || y >= CHUNK_HEIGHT) continue;
    const dataIn = (e.data && typeof e.data === 'object' && !Array.isArray(e.data))
      ? e.data as Record<string, unknown>
      : {};
    const data: Record<string, unknown> = {};
    if (Array.isArray(dataIn.inventory)) data.inventory = dataIn.inventory.map(sanitizeItem);
    for (const key of ['fuelTime', 'maxFuelTime', 'cookTime', 'maxCookTime', 'lit']) {
      if (key === 'lit') data.lit = dataIn.lit === true;
      else {
        const n = finiteNumber(dataIn[key]);
        if (n !== null) data[key] = Math.max(0, n);
      }
    }
    out.push({ type: type as BlockType, x, y, z, data });
  }
  return out;
}

/** Parse and validate a save file from storage. Returns null when missing/corrupt. */
export function parseWorldSave(json: string | null | undefined): WorldSave | null {
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') return null;
    if (raw.version !== SAVE_VERSION) return null;
    const seed = finiteNumber(raw.seed);
    if (seed === null) return null;
    const rawTime = finiteNumber(raw.timeOfDay) ?? 0;
    const timeOfDay = ((Math.floor(rawTime) % 24000) + 24000) % 24000;
    const dayTime = Math.max(0, Math.floor(finiteNumber(raw.dayTime) ?? 0));
    const moonPhase = ((Math.floor(finiteNumber(raw.moonPhase) ?? 0) % 8) + 8) % 8;
    return {
      version: SAVE_VERSION,
      seed,
      savedAt: Math.max(0, Math.floor(finiteNumber(raw.savedAt) ?? 0)),
      timeOfDay,
      dayTime,
      moonPhase,
      raining: raw.raining === true,
      thundering: raw.thundering === true,
      edits: sanitizeEdits(raw.edits),
      blockEntities: sanitizeBlockEntities(raw.blockEntities),
      player: sanitizePlayerSave(raw.player),
    };
  } catch {
    return null;
  }
}

/** Serialize a complete save snapshot for localStorage. */
export function serializeWorldSave(save: Omit<WorldSave, 'version'>): string {
  const payload: WorldSave = { version: SAVE_VERSION, ...save };
  return JSON.stringify(payload);
}
