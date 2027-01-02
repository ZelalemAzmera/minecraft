import { BlockType, CHUNK_SIZE, CHUNK_HEIGHT, ChunkPos, Vec3, BiomeType, World, BlockEntity, Entity, EntityType, ItemStack } from '../types';
import { Chunk, ChunkSection, chunkIndex, chunkKey, worldToChunkPos, worldToLocal, getNonEmptySections, NEIGHBOR_OFFSETS } from './chunk';
import { WorldGenerator } from './generator';
import { isSolidBlock, isTransparentBlock, getBlockHardness, getBlockLuminosity, getBlockDefinition, canHarvestBlock } from './blocks';
import { tickFurnace } from './furnace';
import { decodeChunkIndex, decodeEdits, encodeEdits, SavedBlockEntity, SavedBlockState, WorldSave } from './persistence';
import { VillageSite, buildVillageLayout, groupLayoutByColumn, VILLAGE_RADIUS, VILLAGE_FLATTEN_MARGIN } from './village';

/** Chunk load priority */
export enum ChunkPriority {
  IMMEDIATE = 0,
  HIGH = 1,
  NORMAL = 2,
  LOW = 3,
  UNLOAD = 4,
}

/** Chunk load request */
export interface ChunkLoadRequest {
  position: ChunkPos;
  priority: ChunkPriority;
  callback?: (chunk: Chunk | null) => void;
}

/** World configuration */
export interface WorldConfig {
  seed: number;
  renderDistance: number; // chunks
  simulationDistance: number; // chunks
  generateStructures: boolean;
  flatWorld: boolean;
}

/** Default world config */
export const DEFAULT_WORLD_CONFIG: WorldConfig = {
  seed: Date.now(),
  renderDistance: 8,
  simulationDistance: 4,
  generateStructures: true,
  flatWorld: false,
};

/** Block change callback */
export type BlockChangeCallback = (x: number, y: number, z: number, oldType: BlockType, newType: BlockType) => void;

/** Entity change callback */
export type EntityChangeCallback = (entity: Entity, added: boolean) => void;

/** World class - manages chunks, entities, and game logic */
export class WorldManager implements World {
  private config: WorldConfig;
  private generator: WorldGenerator;
  private chunks: Map<string, Chunk> = new Map();
  private loadQueue: ChunkLoadRequest[] = [];
  private loadedChunks: Set<string> = new Set();
  private pendingChunkKeys: Set<string> = new Set();
  private chunkLifecycleCallbacks: Set<(pos: ChunkPos, loaded: boolean) => void> = new Set();
  
  // Callbacks
  private blockChangeCallbacks: Set<BlockChangeCallback> = new Set();
  private entityChangeCallbacks: Set<EntityChangeCallback> = new Set();
  
  // Entities
  private entities: Map<number, Entity> = new Map();
  private nextEntityId: number = 1;
  private playerEntityId: number = -1;
  
  // Block entities
  private blockEntities: Map<string, BlockEntity> = new Map();

  // Persistence: player edits per chunk (chunkKey -> local block index -> type)
  // are re-applied whenever a chunk is generated, so edits survive chunk
  // unloading, reloads and save/load round trips.
  private blockEdits: Map<string, Map<number, number>> = new Map();

  // Slice 1.5: per-block metadata (door open/facing, ladder facing), keyed by
  // "x,y,z". Persisted through the save's blockStates field; the mesher reads
  // it for state-aware geometry and collision reads it via isSolidAt().
  private blockStates: Map<string, Record<string, unknown>> = new Map();
  private savedPlayerPosition: Vec3 | null = null;
  private worldSpawn: Vec3 = { x: 0, y: 64, z: 0 };
  private inBlockUpdate: boolean = false;
  
  // Time/Weather
  private timeOfDay: number = 0;
  private dayTime: number = 0;
  private moonPhase: number = 0;
  private raining: boolean = false;
  private thundering: boolean = false;
  
  // Player position for chunk loading
  private playerChunkPos: ChunkPos = { x: 0, z: 0 };
  private playerPosition: Vec3 = { x: 0, y: 64, z: 0 };
  
  constructor(config: Partial<WorldConfig> = {}) {
    this.config = { ...DEFAULT_WORLD_CONFIG, ...config };
    this.generator = new WorldGenerator(this.config.seed);
  }
  
  /** Initialize world */
  async initialize(): Promise<void> {
    // Generate spawn chunks around the world spawn, or around the saved player
    // position when a save was loaded before initialization.
    const spawnPos = this.generator.getSpawnPosition();
    this.worldSpawn = { ...spawnPos };
    const initialPos = this.savedPlayerPosition ? { ...this.savedPlayerPosition } : spawnPos;
    this.playerPosition = initialPos;
    this.playerChunkPos = worldToChunkPos(Math.floor(initialPos.x), Math.floor(initialPos.z));
    
    // Queue the full render distance, then generate only the immediate 3x3
    // neighborhood before handing control to the game loop. The remaining
    // chunks stream in through update(), so startup does not freeze while the
    // whole view distance is generated synchronously.
    await this.loadChunksAround(this.playerChunkPos, this.config.renderDistance);
    while (this.loadQueue.some(request => request.priority <= ChunkPriority.HIGH)) {
      this.processLoadQueue();
    }
  }

  /** Apply a validated save snapshot before initialize(). */
  loadSave(save: WorldSave): void {
    this.blockEdits = decodeEdits(save.edits);
    this.blockStates.clear();
    for (const entry of save.blockStates ?? []) {
      this.blockStates.set(entry.x + ',' + entry.y + ',' + entry.z, entry.state);
    }
    this.blockEntities.clear();
    for (const entity of save.blockEntities) {
      this.blockEntities.set(`${entity.x},${entity.y},${entity.z}`, {
        type: entity.type,
        x: entity.x,
        y: entity.y,
        z: entity.z,
        data: JSON.parse(JSON.stringify(entity.data)) as Record<string, unknown>,
      });
    }
    this.timeOfDay = ((save.timeOfDay % 24000) + 24000) % 24000;
    this.dayTime = Math.max(0, save.dayTime);
    this.moonPhase = ((save.moonPhase % 8) + 8) % 8;
    this.raining = save.raining;
    this.thundering = save.thundering;
    this.savedPlayerPosition = save.player ? { ...save.player.position } : null;
    // Re-apply edits if any chunks were generated before loadSave().
    for (const [key, chunk] of this.chunks) this.applyEditsToChunk(key, chunk);
  }

  /** Replay stored player edits onto a freshly generated chunk. */
  private applyEditsToChunk(key: string, chunk: Chunk): void {
    const edits = this.blockEdits.get(key);
    if (!edits || edits.size === 0) return;
    for (const [index, type] of edits) {
      const local = decodeChunkIndex(index);
      chunk.setBlock(local.x, local.y, local.z, type as BlockType);
    }
    chunk.persistenceDirty = false;
  }

  /** Serialize player block edits for storage. */
  serializeEdits(): Record<string, number[]> {
    return encodeEdits(this.blockEdits);
  }

  /** Serialize all block entities (chest/furnace/crafting table data). */
  serializeBlockEntities(): SavedBlockEntity[] {
    const result: SavedBlockEntity[] = [];
    for (const entity of this.blockEntities.values()) {
      result.push({
        type: entity.type,
        x: entity.x,
        y: entity.y,
        z: entity.z,
        data: JSON.parse(JSON.stringify(entity.data)) as Record<string, unknown>,
      });
    }
    return result;
  }

  getSeed(): number { return this.config.seed; }

  /** Original world spawn (used for respawning even after loading a save). */
  getSpawnPosition(): Vec3 { return { ...this.worldSpawn }; }

  /** True when the world column belongs to the Nether dimension. */
  isNetherArea(x: number): boolean { return this.generator.isNetherArea(x); }

  /** True when the world column belongs to The End dimension. */
  isEndArea(x: number): boolean { return this.generator.isEndArea(x); }

  /** Surface height of a Nether column (for portal placement). */
  getNetherSurfaceY(x: number, z: number): number { return this.generator.getNetherSurfaceY(x, z); }

  /** End island surface height of a column (-1 = void). */
  getEndSurfaceY(x: number, z: number): number { return this.generator.getEndSurfaceY(x, z); }

  /** Overworld surface height of a column (for portal placement). */
  getSurfaceY(x: number, z: number): number { return this.generator.getSurfaceY(x, z); }

  /** Overworld stronghold room holding the End portal frames. */
  getStrongholdPosition() { return this.generator.getStrongholdPosition(); }

  getBlockEditsCount(): number {
    let total = 0;
    for (const edits of this.blockEdits.values()) total += edits.size;
    return total;
  }

  getBlockEntityCount(): number { return this.blockEntities.size; }
  
  /** Update world (called each tick) */
  update(deltaTime: number): void {
    // Update time
    this.dayTime++;
    this.timeOfDay = (this.timeOfDay + 1) % 24000;
    if (this.timeOfDay === 0) {
      this.moonPhase = (this.moonPhase + 1) % 8;
    }
    
    // Process chunk load queue
    this.processLoadQueue();
    
    // Update entities
    this.updateEntities(deltaTime);

    // Tick loaded furnace block entities (fuel, smelting progress, output)
    this.updateFurnaces();

    // Unload distant chunks
    this.unloadDistantChunks();
  }

  /** Advance loaded furnaces by one simulation tick */
  private updateFurnaces(): void {
    for (const entity of this.blockEntities.values()) {
      if (entity.type !== BlockType.FURNACE) continue;
      // Do not smelt in unloaded chunks.
      if (!this.chunks.has(chunkKey(worldToChunkPos(entity.x, entity.z)))) continue;
      tickFurnace(entity);
    }
  }
  
  /** Process chunk load queue */
  private processLoadQueue(): void {
    // Sort by priority
    this.loadQueue.sort((a, b) => a.priority - b.priority);
    
    // Process up to 4 chunks per frame
    for (let i = 0; i < Math.min(4, this.loadQueue.length); i++) {
      const request = this.loadQueue.shift()!;
      const key = chunkKey(request.position);
      this.pendingChunkKeys.delete(key);
      
      if (this.chunks.has(key)) {
        const chunk = this.chunks.get(key)!;
        chunk.lastAccessed = Date.now();
        this.loadedChunks.add(key);
        request.callback?.(chunk);
      } else {
        // Generate chunk and replay any stored player edits for it.
        const chunk = this.generator.generateChunk(request.position);
        this.applyEditsToChunk(key, chunk);
        this.chunks.set(key, chunk);
        this.loadedChunks.add(key);
        this.notifyChunkLifecycle(request.position, true);
        request.callback?.(chunk);
      }
    }
  }
  
  /** Load chunks around a position */
  async loadChunksAround(center: ChunkPos, radius: number): Promise<void> {
    const requests: ChunkLoadRequest[] = [];
    
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dz));
        const pos = { x: center.x + dx, z: center.z + dz };
        const key = chunkKey(pos);
        
        if (!this.chunks.has(key) && !this.loadedChunks.has(key) && !this.pendingChunkKeys.has(key)) {
          let priority: ChunkPriority;
          if (dist === 0) priority = ChunkPriority.IMMEDIATE;
          else if (dist <= 1) priority = ChunkPriority.HIGH;
          else if (dist <= 3) priority = ChunkPriority.NORMAL;
          else priority = ChunkPriority.LOW;
          
          requests.push({ position: pos, priority });
          this.pendingChunkKeys.add(key);
        }
      }
    }
    
    this.loadQueue.push(...requests);
  }
  
  /** Update player position and load/unload chunks */
  setPlayerPosition(pos: Vec3): void {
    this.playerPosition = pos;
    const newChunkPos = worldToChunkPos(Math.floor(pos.x), Math.floor(pos.z));
    
    if (newChunkPos.x !== this.playerChunkPos.x || newChunkPos.z !== this.playerChunkPos.z) {
      this.playerChunkPos = newChunkPos;
      this.loadChunksAround(newChunkPos, this.config.renderDistance);
    }
  }

  /** Change the render distance at runtime, streaming in chunks for the new radius. */
  setRenderDistance(radius: number): number {
    const next = Math.max(2, Math.min(8, Math.round(radius)));
    if (next === this.config.renderDistance) return next;
    this.config.renderDistance = next;
    this.loadChunksAround(this.playerChunkPos, next);
    // Distant chunks outside the smaller radius are unloaded on the next update.
    return next;
  }

  getRenderDistance(): number {
    return this.config.renderDistance;
  }

  /** Get player spawn position */
  getPlayerPosition(): Vec3 {
    return { ...this.playerPosition };
  }
  
  /** Unload distant chunks */
  private unloadDistantChunks(): void {
    const unloadDistance = this.config.renderDistance + 2;
    
    for (const [key, chunk] of this.chunks) {
      const dx = Math.abs(chunk.position.x - this.playerChunkPos.x);
      const dz = Math.abs(chunk.position.z - this.playerChunkPos.z);
      const dist = Math.max(dx, dz);
      
      if (dist > unloadDistance) {
        // Save chunk if dirty
        if (chunk.persistenceDirty) {
          this.saveChunk(chunk);
        }
        this.chunks.delete(key);
        this.loadedChunks.delete(key);
        this.notifyChunkLifecycle(chunk.position, false);
      }
    }
  }
  
  /** Persist edits of an unloading chunk (edits stay in blockEdits for regeneration). */
  private saveChunk(chunk: Chunk): void {
    chunk.persistenceDirty = false;
  }
  
  /** Get chunk at position (generates if needed) */
  getChunk(pos: ChunkPos): Chunk {
    const key = chunkKey(pos);
    let chunk = this.chunks.get(key);
    
    if (!chunk) {
      chunk = this.generator.generateChunk(pos);
      this.applyEditsToChunk(key, chunk);
      this.chunks.set(key, chunk);
      this.loadedChunks.add(key);
      this.notifyChunkLifecycle(pos, true);
    }
    
    chunk.lastAccessed = Date.now();
    return chunk;
  }
  
  /** Get chunk synchronously (returns null if not loaded) */
  getChunkSync(pos: ChunkPos): Chunk | null {
    return this.chunks.get(chunkKey(pos)) ?? null;
  }
  
  /** Get block at world coordinates */
  getBlock(x: number, y: number, z: number): BlockType {
    if (y < 0 || y >= CHUNK_HEIGHT) return BlockType.AIR;
    
    const chunkPos = worldToChunkPos(x, z);
    const chunk = this.chunks.get(chunkKey(chunkPos));
    
    // Reads are side-effect free. Use getChunk()/forceLoadChunk() to generate explicitly.
    if (!chunk) return BlockType.AIR;
    
    const local = worldToLocal(x, y, z);
    return chunk.getBlock(local.x, local.y, local.z);
  }
  
  /** Set block at world coordinates */
  setBlock(x: number, y: number, z: number, type: BlockType): boolean {
    if (y < 0 || y >= CHUNK_HEIGHT) return false;
    
    const chunkPos = worldToChunkPos(x, z);
    const chunk = this.getChunk(chunkPos);
    const local = worldToLocal(x, y, z);
    
    const oldType = chunk.getBlock(local.x, local.y, local.z);
    if (oldType === type) return false;
    
    const changed = chunk.setBlock(local.x, local.y, local.z, type);
    
    if (changed) {
      // Record the player edit so it survives chunk unload and save/load.
      const key = chunkKey(chunkPos);
      let edits = this.blockEdits.get(key);
      if (!edits) {
        edits = new Map();
        this.blockEdits.set(key, edits);
      }
      edits.set(chunkIndex(local.x, local.y, local.z), type);
      // Keep interactive blocks usable immediately after placement.
      if (type === BlockType.AIR) {
        this.removeBlockEntity(x, y, z);
      } else if (type === BlockType.CHEST || type === BlockType.FURNACE || type === BlockType.CRAFTING_TABLE) {
        const size = type === BlockType.CHEST ? 27 : type === BlockType.FURNACE ? 3 : 9;
        this.setBlockEntity(x, y, z, {
          type, x, y, z,
          data: { inventory: new Array(size).fill(null) },
        });
      } else {
        // Replacing an interactive block with an ordinary block drops its data.
        this.removeBlockEntity(x, y, z);
      }
      // Stateful blocks (door/ladder) lose their metadata when removed or
      // replaced by an ordinary block.
      if (type !== BlockType.OAK_DOOR && type !== BlockType.LADDER) {
        this.blockStates.delete(this.blockStateKey(x, y, z));
      }
      // Notify callbacks
      for (const callback of this.blockChangeCallbacks) {
        callback(x, y, z, oldType, type);
      }
      
      // Update neighbor chunks if on border
      this.updateNeighborChunks(chunkPos, local.x, local.y, local.z);
      // Face visibility depends on the blocks above/below as well as across
      // chunk borders. Rebuild the adjoining section when an edit touches its
      // boundary so mining doesn't leave stale faces or reveal sky seams.
      this.markAdjacentSectionsDirty(chunkPos, local.x, local.y, local.z);

      // Run block update logic (e.g. water next to lava turns it to obsidian).
      // The guard prevents recursive update chains from looping.
      if (!this.inBlockUpdate) {
        const def = getBlockDefinition(type);
        if (def?.onUpdate) {
          this.inBlockUpdate = true;
          try {
            def.onUpdate(this, x, y, z);
          } finally {
            this.inBlockUpdate = false;
          }
        }
      }
    }
    
    return changed;
  }

  private blockStateKey(x: number, y: number, z: number): string {
    return x + ',' + y + ',' + z;
  }

  /** Per-block metadata (door open/facing, ladder facing); null when unset. */
  getBlockState(x: number, y: number, z: number): Record<string, unknown> | null {
    return this.blockStates.get(this.blockStateKey(x, y, z)) ?? null;
  }

  /** Store per-block metadata and rebuild the section that renders it. */
  setBlockState(x: number, y: number, z: number, state: Record<string, unknown>): void {
    this.blockStates.set(this.blockStateKey(x, y, z), state);
    const chunkPos = worldToChunkPos(x, z);
    const chunk = this.getChunk(chunkPos);
    const local = worldToLocal(x, y, z);
    const section = chunk?.getSection(Math.floor(local.y / 16));
    if (section) {
      section.meshDirty = true;
      chunk.dirty = true;
    }
  }

  /**
   * State-aware solidity: an open door is passable even though its block
   * definition is solid. Collision should use this instead of isSolidBlock.
   */
  isSolidAt(x: number, y: number, z: number): boolean {
    const type = this.getBlock(x, y, z);
    if (!isSolidBlock(type)) return false;
    if (type === BlockType.OAK_DOOR && this.getBlockState(x, y, z)?.open === true) return false;
    return true;
  }

  /** Serialize per-block metadata for the save. */
  serializeBlockStates(): SavedBlockState[] {
    const out: SavedBlockState[] = [];
    for (const [key, state] of this.blockStates) {
      const parts = key.split(',').map(Number);
      out.push({ x: parts[0], y: parts[1], z: parts[2], state });
    }
    return out;
  }

  private markAdjacentSectionsDirty(chunkPos: ChunkPos, localX: number, localY: number, localZ: number): void {
    const sectionY = Math.floor(localY / 16);
    const neighbors: Array<{ x: number; y: number; z: number }> = [];
    if (localY % 16 === 0 && sectionY > 0) neighbors.push({ x: chunkPos.x, y: sectionY - 1, z: chunkPos.z });
    if (localY % 16 === 15 && sectionY < CHUNK_HEIGHT / 16 - 1) neighbors.push({ x: chunkPos.x, y: sectionY + 1, z: chunkPos.z });
    if (localX === 0) neighbors.push({ x: chunkPos.x - 1, y: sectionY, z: chunkPos.z });
    if (localX === CHUNK_SIZE - 1) neighbors.push({ x: chunkPos.x + 1, y: sectionY, z: chunkPos.z });
    if (localZ === 0) neighbors.push({ x: chunkPos.x, y: sectionY, z: chunkPos.z - 1 });
    if (localZ === CHUNK_SIZE - 1) neighbors.push({ x: chunkPos.x, y: sectionY, z: chunkPos.z + 1 });
    for (const pos of neighbors) {
      const chunk = this.chunks.get(chunkKey({ x: pos.x, z: pos.z }));
      const section = chunk?.getSection(pos.y);
      if (section) {
        section.meshDirty = true;
        chunk!.dirty = true;
      }
    }
  }
  
  /** Update neighbor chunks when block changes on border */
  private updateNeighborChunks(chunkPos: ChunkPos, localX: number, localY: number, localZ: number): void {
    const neighbors: ChunkPos[] = [];
    
    if (localX === 0) neighbors.push({ x: chunkPos.x - 1, z: chunkPos.z });
    if (localX === CHUNK_SIZE - 1) neighbors.push({ x: chunkPos.x + 1, z: chunkPos.z });
    if (localZ === 0) neighbors.push({ x: chunkPos.x, z: chunkPos.z - 1 });
    if (localZ === CHUNK_SIZE - 1) neighbors.push({ x: chunkPos.x, z: chunkPos.z + 1 });
    
    for (const neighbor of neighbors) {
      const key = chunkKey(neighbor);
      if (this.chunks.has(key)) {
        const neighborChunk = this.chunks.get(key)!;
        const section = neighborChunk.getSection(Math.floor(localY / 16));
        if (section) {
          section.meshDirty = true;
          neighborChunk.dirty = true;
        }
      }
    }
  }
  
  /** Get block entity */
  getBlockEntity(x: number, y: number, z: number): BlockEntity | null {
    const key = `${x},${y},${z}`;
    return this.blockEntities.get(key) ?? null;
  }
  
  /** Set block entity */
  setBlockEntity(x: number, y: number, z: number, entity: BlockEntity): void {
    const key = `${x},${y},${z}`;
    this.blockEntities.set(key, entity);
  }
  
  /** Remove block entity */
  removeBlockEntity(x: number, y: number, z: number): void {
    const key = `${x},${y},${z}`;
    this.blockEntities.delete(key);
  }
  
  /** Get biome at position */
  getBiome(x: number, z: number): BiomeType {
    const chunkPos = worldToChunkPos(x, z);
    const chunk = this.chunks.get(chunkKey(chunkPos));
    
    if (!chunk) {
      return this.generator.getBiome(x, z);
    }
    
    const local = worldToLocal(x, 0, z);
    return chunk.getBiome(local.x, local.z);
  }
  
  /** Get light level (simplified) */
  getLightLevel(x: number, y: number, z: number): number {
    const skyLight = this.getSkyLight(x, y, z);
    const blockLight = this.getBlockLight(x, y, z);
    return Math.max(skyLight, blockLight);
  }
  
  /** Get sky light level */
  getSkyLight(x: number, y: number, z: number): number {
    // Simplified: full sunlight above ground, decreases underground
    if (y >= CHUNK_HEIGHT - 10) return 15;
    
    // Check for blocks above
    for (let yy = y + 1; yy < CHUNK_HEIGHT; yy++) {
      const block = this.getBlock(x, yy, z);
      if (block !== BlockType.AIR && !isTransparentBlock(block)) {
        return 0;
      }
    }
    
    // Time-based
    if (this.timeOfDay < 12000) {
      return 15; // Day
    } else if (this.timeOfDay < 13000) {
      return Math.floor(15 * (13000 - this.timeOfDay) / 1000); // Sunset
    } else if (this.timeOfDay < 23000) {
      return 4; // Night (moonlight)
    } else {
      return Math.floor(15 * (this.timeOfDay - 23000) / 1000); // Sunrise
    }
  }
  
  /** Get block light level */
  getBlockLight(x: number, y: number, z: number): number {
    // Check adjacent blocks for light sources
    let maxLight = 0;
    const luminousBlocks: [number, number, number][] = [
      [x+1, y, z], [x-1, y, z],
      [x, y+1, z], [x, y-1, z],
      [x, y, z+1], [x, y, z-1],
    ];
    
    for (const [bx, by, bz] of luminousBlocks) {
      const block = this.getBlock(bx, by, bz);
      const def = getBlockDefinition(block);
      if (def?.luminosity) {
        maxLight = Math.max(maxLight, def.luminosity - 1);
      }
    }
    
    // Check current block
    const current = this.getBlock(x, y, z);
    const def = getBlockDefinition(current);
    if (def?.luminosity) {
      maxLight = Math.max(maxLight, def.luminosity);
    }
    
    return maxLight;
  }
  
  /** Get block hardness */
  getBlockHardness(x: number, y: number, z: number): number {
    const block = this.getBlock(x, y, z);
    return getBlockHardness(block);
  }
  
  /** Break block (survival mode) */
  breakBlock(x: number, y: number, z: number, toolType?: string, toolLevel: number = 0): ItemStack[] {
    const block = this.getBlock(x, y, z);
    if (block === BlockType.AIR) return [];
    
    const def = getBlockDefinition(block);
    if (!def) return [];
    
    if (def.hardness < 0) return [];
    const canHarvest = canHarvestBlock(block, toolType, toolLevel);
    
    const drops: ItemStack[] = [];
    
    if (canHarvest) {
      if (def.drops) {
        const rollCount = (d: { count: number; countMax?: number }): number => {
          if (d.countMax === undefined || d.countMax <= d.count) return d.count;
          return d.count + Math.floor(Math.random() * (d.countMax - d.count + 1));
        };
        const groups = new Map<number, typeof def.drops>();
        for (const drop of def.drops) {
          if (drop.group === undefined) {
            if (Math.random() < drop.chance) drops.push({ type: drop.item, count: rollCount(drop) });
          } else {
            const list = groups.get(drop.group) ?? [];
            list.push(drop);
            groups.set(drop.group, list);
          }
        }
        // One roll per group: pick at most one alternative (for example flint vs gravel).
        for (const list of groups.values()) {
          let roll = Math.random();
          for (const drop of list) {
            roll -= drop.chance;
            if (roll < 0) {
              drops.push({ type: drop.item, count: rollCount(drop) });
              break;
            }
          }
        }
      } else if (def.stackSize > 0) {
        // Most blocks drop themselves unless their definition overrides it.
        drops.push({ type: block, count: 1 });
      }
    }
    
    // Set to air
    this.setBlock(x, y, z, BlockType.AIR);
    
    // Remove block entity if any
    this.removeBlockEntity(x, y, z);
    
    return drops;
  }
  
  /** Place block */
  placeBlock(x: number, y: number, z: number, type: BlockType, playerRotation?: Vec3): boolean {
    const def = getBlockDefinition(type);
    if (!def) return false;
    
    // Check if can place (not inside another block)
    const current = this.getBlock(x, y, z);
    if (current !== BlockType.AIR && isSolidBlock(current)) return false;
    
    // Handle special placements (rotation, etc.)
    // For now, just place the block
    return this.setBlock(x, y, z, type);
  }
  
  /** Raycast from position in direction */
  raycast(origin: Vec3, direction: Vec3, maxDistance: number = 5): { x: number; y: number; z: number; face: number } | null {
    // Simple DDA raycasting
    const step = 0.05;
    let distance = 0;
    
    while (distance < maxDistance) {
      const x = origin.x + direction.x * distance;
      const y = origin.y + direction.y * distance;
      const z = origin.z + direction.z * distance;
      
      const blockX = Math.floor(x);
      const blockY = Math.floor(y);
      const blockZ = Math.floor(z);
      
      const block = this.getBlock(blockX, blockY, blockZ);
      if (block !== BlockType.AIR && isSolidBlock(block)) {
        // Determine face
        let face = 0;
        const prevX = x - direction.x * step;
        const prevY = y - direction.y * step;
        const prevZ = z - direction.z * step;
        
        if (Math.floor(prevX) !== blockX) face = direction.x > 0 ? 4 : 5;
        else if (Math.floor(prevY) !== blockY) face = direction.y > 0 ? 1 : 0;
        else face = direction.z > 0 ? 2 : 3;
        
        return { x: blockX, y: blockY, z: blockZ, face };
      }
      
      distance += step;
    }
    
    return null;
  }
  
  /**
   * DDA raycast that stops at fluid blocks (water/lava). The solid raycast
   * passes straight through water (it is not solid), so bucket scooping needs
   * its own fluid-aware target. Returns the fluid block or null.
   */
  raycastFluid(origin: Vec3, direction: Vec3, maxDistance: number = 5): { x: number; y: number; z: number } | null {
    const step = 0.05;
    let distance = 0;
    while (distance < maxDistance) {
      const x = origin.x + direction.x * distance;
      const y = origin.y + direction.y * distance;
      const z = origin.z + direction.z * distance;
      const blockX = Math.floor(x);
      const blockY = Math.floor(y);
      const blockZ = Math.floor(z);
      const block = this.getBlock(blockX, blockY, blockZ);
      if (block === BlockType.WATER || block === BlockType.LAVA) {
        return { x: blockX, y: blockY, z: blockZ };
      }
      distance += step;
    }
    return null;
  }
  
  /** Get adjacent block position for placing */
  getPlacePosition(origin: Vec3, direction: Vec3, maxDistance: number = 5): { x: number; y: number; z: number } | null {
    const hit = this.raycast(origin, direction, maxDistance);
    if (!hit) return null;
    
    // Return position adjacent to hit face
    switch (hit.face) {
      case 0: return { x: hit.x, y: hit.y + 1, z: hit.z }; // Top
      case 1: return { x: hit.x, y: hit.y - 1, z: hit.z }; // Bottom
      case 2: return { x: hit.x, y: hit.y, z: hit.z - 1 }; // North
      case 3: return { x: hit.x, y: hit.y, z: hit.z + 1 }; // South
      case 4: return { x: hit.x - 1, y: hit.y, z: hit.z }; // West
      case 5: return { x: hit.x + 1, y: hit.y, z: hit.z }; // East
    }
    return null;
  }
  
  // Entity management
  /** Spawn entity */
  spawnEntity(entity: Omit<Entity, 'id'>): Entity {
    const id = this.nextEntityId++;
    const fullEntity: Entity = { ...entity, id };
    this.entities.set(id, fullEntity);
    
    for (const callback of this.entityChangeCallbacks) {
      callback(fullEntity, true);
    }
    
    return fullEntity;
  }
  
  /** Remove entity */
  removeEntity(id: number): void {
    const entity = this.entities.get(id);
    if (entity) {
      this.entities.delete(id);
      for (const callback of this.entityChangeCallbacks) {
        callback(entity, false);
      }
    }
  }
  
  /** Get entity by ID */
  getEntity(id: number): Entity | null {
    return this.entities.get(id) ?? null;
  }
  
  /** Get all entities */
  getEntities(): Entity[] {
    return Array.from(this.entities.values());
  }
  
  /** Get entities in radius */
  getEntitiesInRadius(pos: Vec3, radius: number): Entity[] {
    const radiusSq = radius * radius;
    return Array.from(this.entities.values()).filter(e => {
      const dx = e.position.x - pos.x;
      const dy = e.position.y - pos.y;
      const dz = e.position.z - pos.z;
      return dx * dx + dy * dy + dz * dz <= radiusSq;
    });
  }
  
  /** Set player entity */
  setPlayerEntity(entity: Entity): void {
    this.playerEntityId = entity.id;
    this.entities.set(entity.id, entity);
  }
  
  /** Get player entity */
  getPlayerEntity(): Entity | null {
    if (this.playerEntityId < 0) return null;
    return this.entities.get(this.playerEntityId) ?? null;
  }
  
  /** Update all entities */
  private updateEntities(deltaTime: number): void {
    for (const entity of this.entities.values()) {
      this.updateEntity(entity, deltaTime);
    }
  }
  
  /** Update single entity */
  private updateEntity(entity: Entity, deltaTime: number): void {
    // Flying entities are moved entirely by their own AI (hover, swoop);
    // applying gravity/collision here would tunnel them through terrain.
    if (entity.type === EntityType.ENDER_DRAGON || entity.type === EntityType.GHAST) {
      entity.age++;
      return;
    }
    if (entity.type === EntityType.ITEM && entity.age > 3600) {
      this.removeEntity(entity.id);
      return;
    }
    // Magnetism: pickup-eligible dropped items drift toward the player so
    // close-range mining actually collects. Without this the spawn toss
    // throws items ~5 blocks away — far outside the 1.65 pickup radius —
    // and broken blocks silently vanish from the inventory loop.
    if (entity.type === EntityType.ITEM && entity.age >= 8) {
      const dx = this.playerPosition.x - entity.position.x;
      const dy = (this.playerPosition.y + 0.6) - entity.position.y;
      const dz = this.playerPosition.z - entity.position.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < 12.25 && distSq > 0.0001) { // 3.5 blocks
        const dist = Math.sqrt(distSq);
        const pull = 12 * deltaTime;
        entity.velocity.x += (dx / dist) * pull;
        entity.velocity.y += (dy / dist) * pull;
        entity.velocity.z += (dz / dist) * pull;
      }
    }
    // Apply gravity
    if (!entity.onGround) {
      entity.velocity.y -= 9.81 * deltaTime * 0.08; // Minecraft gravity
    }
    
    // Apply velocity
    entity.position.x += entity.velocity.x * deltaTime;
    entity.position.y += entity.velocity.y * deltaTime;
    entity.position.z += entity.velocity.z * deltaTime;
    
    // Simple collision with blocks
    this.resolveCollisions(entity);
    
    // Update age
    entity.age++;
    
    // Entity-specific AI would go here
  }
  
  /** Simple collision resolution */
  private resolveCollisions(entity: Entity): void {
    const radius = 0.3;
    const height = 1.8;
    
    entity.onGround = false;
    
    // Check Y collision
    const minY = Math.floor(entity.position.y);
    const maxY = Math.floor(entity.position.y + height);
    const minX = Math.floor(entity.position.x - radius);
    const maxX = Math.floor(entity.position.x + radius);
    const minZ = Math.floor(entity.position.z - radius);
    const maxZ = Math.floor(entity.position.z + radius);
    
    // Ground check
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        const block = this.getBlock(x, minY - 1, z);
        if (block !== BlockType.AIR && isSolidBlock(block)) {
          entity.onGround = true;
          if (entity.position.y < minY) {
            entity.position.y = minY;
            entity.velocity.y = 0;
          }
        }
      }
    }
    
    // Ceiling check
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        const block = this.getBlock(x, maxY + 1, z);
        if (block !== BlockType.AIR && isSolidBlock(block)) {
          if (entity.position.y + height > maxY + 1) {
            entity.position.y = maxY + 1 - height;
            entity.velocity.y = 0;
          }
        }
      }
    }
    
    // Horizontal collision (simplified)
    // X axis
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        const block = this.getBlock(maxX + 1, y, z);
        if (block !== BlockType.AIR && isSolidBlock(block)) {
          if (entity.position.x + radius > maxX + 1) {
            entity.position.x = maxX + 1 - radius;
            entity.velocity.x = 0;
          }
        }
        const block2 = this.getBlock(minX - 1, y, z);
        if (block2 !== BlockType.AIR && isSolidBlock(block2)) {
          if (entity.position.x - radius < minX) {
            entity.position.x = minX + radius;
            entity.velocity.x = 0;
          }
        }
      }
    }
    
    // Z axis
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const block = this.getBlock(x, y, maxZ + 1);
        if (block !== BlockType.AIR && isSolidBlock(block)) {
          if (entity.position.z + radius > maxZ + 1) {
            entity.position.z = maxZ + 1 - radius;
            entity.velocity.z = 0;
          }
        }
        const block2 = this.getBlock(x, y, minZ - 1);
        if (block2 !== BlockType.AIR && isSolidBlock(block2)) {
          if (entity.position.z - radius < minZ) {
            entity.position.z = minZ + radius;
            entity.velocity.z = 0;
          }
        }
      }
    }
  }
  
  private notifyChunkLifecycle(pos: ChunkPos, loaded: boolean): void {
    for (const callback of this.chunkLifecycleCallbacks) callback(pos, loaded);
  }

  onChunkLifecycle(callback: (pos: ChunkPos, loaded: boolean) => void): () => void {
    this.chunkLifecycleCallbacks.add(callback);
    return () => this.chunkLifecycleCallbacks.delete(callback);
  }

  // Time/Weather
  getTimeOfDay(): number { return this.timeOfDay; }
  getDayTime(): number { return this.dayTime; }
  getMoonPhase(): number { return this.moonPhase; }
  isRaining(): boolean { return this.raining; }
  isThundering(): boolean { return this.thundering; }
  
  setTimeOfDay(time: number): void { this.timeOfDay = time % 24000; }
  setRaining(raining: boolean): void { this.raining = raining; }
  setThundering(thundering: boolean): void { this.thundering = thundering; }
  
  // Callbacks
  onBlockChange(callback: BlockChangeCallback): () => void {
    this.blockChangeCallbacks.add(callback);
    return () => this.blockChangeCallbacks.delete(callback);
  }
  
  onEntityChange(callback: EntityChangeCallback): () => void {
    this.entityChangeCallbacks.add(callback);
    return () => this.entityChangeCallbacks.delete(callback);
  }
  
  /** Get loaded chunk count */
  getLoadedChunkCount(): number {
    return this.chunks.size;
  }
  
  /** Get chunk at world position */
  getChunkAt(x: number, z: number): Chunk | null {
    return this.getChunkSync(worldToChunkPos(x, z));
  }
  
  /** Check if chunk is loaded */
  isChunkLoaded(pos: ChunkPos): boolean {
    return this.chunks.has(chunkKey(pos));
  }
  
  /** Force load chunk */
  async forceLoadChunk(pos: ChunkPos): Promise<Chunk> {
    const existing = this.getChunkSync(pos);
    if (existing) return existing;
    return new Promise((resolve) => {
      const key = chunkKey(pos);
      if (this.pendingChunkKeys.has(key)) {
        this.loadQueue.push({ position: pos, priority: ChunkPriority.IMMEDIATE, callback: chunk => resolve(chunk!) });
        return;
      }
      this.pendingChunkKeys.add(key);
      this.loadQueue.push({
        position: pos,
        priority: ChunkPriority.IMMEDIATE,
        callback: (chunk) => resolve(chunk!),
      });
    });
  }
}
