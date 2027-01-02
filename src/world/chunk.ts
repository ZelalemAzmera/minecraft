import { BlockType, CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_VOLUME, ChunkPos, Vec3, BlockEntity } from '../types';
import { getBlockDefinition, isSolidBlock, isTransparentBlock } from './blocks';

/** Chunk section (16x16x16) for efficient rendering and culling */
export const SECTION_SIZE = 16;
export const SECTION_VOLUME = SECTION_SIZE * SECTION_SIZE * SECTION_SIZE;

/** Flat array index from 3D coordinates within chunk */
export function chunkIndex(x: number, y: number, z: number): number {
  return (y * CHUNK_SIZE + z) * CHUNK_SIZE + x;
}

/** Flat array index from 3D coordinates within section */
export function sectionIndex(x: number, y: number, z: number): number {
  return (y * SECTION_SIZE + z) * SECTION_SIZE + x;
}

/** Convert world position to chunk position */
export function worldToChunkPos(x: number, z: number): ChunkPos {
  // Use proper floor division for negative numbers
  return {
    x: x >= 0 ? Math.floor(x / CHUNK_SIZE) : -Math.ceil(-x / CHUNK_SIZE),
    z: z >= 0 ? Math.floor(z / CHUNK_SIZE) : -Math.ceil(-z / CHUNK_SIZE),
  };
}

/** Convert world position to local chunk coordinates */
export function worldToLocal(x: number, y: number, z: number): Vec3 {
  const localX = x - worldToChunkPos(x, 0).x * CHUNK_SIZE;
  const localZ = z - worldToChunkPos(0, z).z * CHUNK_SIZE;
  return {
    x: Math.floor(localX),
    y: Math.max(0, Math.min(CHUNK_HEIGHT - 1, y)),
    z: Math.floor(localZ),
  };
}

/** Chunk section data */
export class ChunkSection {
  public readonly y: number; // Section Y index (0-15 for 256 height)
  public blocks: Uint16Array; // BlockType per block
  public blockEntities: Map<number, BlockEntity>; // Index -> BlockEntity
  public dirty: boolean = true;
  public meshDirty: boolean = true;
  public nonAirCount: number = 0;
  public transparentCount: number = 0;
  // Slice 1.7 lighting: cached per-section sky/block light (0-15 per block),
  // recomputed when the section's blocks change (lightDirty) or on first mesh.
  public blockLight: Uint8Array | null = null;
  public skyLight: Uint8Array | null = null;
  public lightDirty: boolean = true;

  constructor(y: number) {
    this.y = y;
    this.blocks = new Uint16Array(SECTION_VOLUME);
    this.blockEntities = new Map();
  }

  /** Get block at local section coordinates */
  getBlock(x: number, y: number, z: number): BlockType {
    return this.blocks[sectionIndex(x, y, z)];
  }

  /** Set block at local section coordinates */
  setBlock(x: number, y: number, z: number, type: BlockType): boolean {
    const idx = sectionIndex(x, y, z);
    const oldType = this.blocks[idx];
    if (oldType === type) return false;

    const oldDef = oldType !== BlockType.AIR ? getBlockDefinition(oldType) : null;
    const newDef = type !== BlockType.AIR ? getBlockDefinition(type) : null;

    this.blocks[idx] = type;
    this.dirty = true;
    this.meshDirty = true;
    this.lightDirty = true;

    if (oldType !== BlockType.AIR) this.nonAirCount--;
    if (type !== BlockType.AIR) this.nonAirCount++;

    if (oldDef?.transparent) this.transparentCount--;
    if (newDef?.transparent) this.transparentCount++;

    return true;
  }

  /** Check if section is empty (all air) */
  isEmpty(): boolean {
    return this.nonAirCount === 0;
  }

  /** Check if section is full (no air) */
  isFull(): boolean {
    return this.nonAirCount === SECTION_VOLUME;
  }

  /** Get block entity */
  getBlockEntity(localIndex: number): BlockEntity | null {
    return this.blockEntities.get(localIndex) ?? null;
  }

  /** Set block entity */
  setBlockEntity(localIndex: number, entity: BlockEntity): void {
    this.blockEntities.set(localIndex, entity);
    this.dirty = true;
  }

  /** Remove block entity */
  removeBlockEntity(localIndex: number): void {
    this.blockEntities.delete(localIndex);
    this.dirty = true;
  }

  /** Iterate all non-air blocks */
  forEachBlock(callback: (x: number, y: number, z: number, type: BlockType) => void): void {
    for (let i = 0; i < SECTION_VOLUME; i++) {
      const type = this.blocks[i];
      if (type !== BlockType.AIR) {
        const x = i % SECTION_SIZE;
        const y = Math.floor(i / (SECTION_SIZE * SECTION_SIZE)) % SECTION_SIZE;
        const z = Math.floor(i / SECTION_SIZE) % SECTION_SIZE;
        callback(x, y, z, type);
      }
    }
  }
}

/** Chunk data structure */
export class Chunk {
  public readonly position: ChunkPos;
  public sections: (ChunkSection | null)[] = new Array(CHUNK_HEIGHT / SECTION_SIZE).fill(null);
  /** Mesh revision flag. Kept separate from persistence so rendering cannot discard edits. */
  public dirty: boolean = true;
  public persistenceDirty: boolean = false;
  /** Bulk generation writes the heightmap directly and rebuilds it once at the end. */
  public suspendHeightMapUpdates: boolean = false;
  public generated: boolean = false;
  public lastAccessed: number = Date.now();
  public blockLight: Uint8Array | null = null; // 4-bit per block
  public skyLight: Uint8Array | null = null; // 4-bit per block
  public heightMap: Int16Array; // Highest solid block per column
  public biomeMap: Uint8Array; // Biome per column (256)

  constructor(position: ChunkPos) {
    this.position = position;
    this.heightMap = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    this.biomeMap = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
    // Initialize heightmap to -1 (unknown)
    this.heightMap.fill(-1);
  }

  /** Get section at Y index, create if needed */
  getSection(sectionY: number, create: boolean = false): ChunkSection | null {
    if (sectionY < 0 || sectionY >= this.sections.length) return null;
    
    let section = this.sections[sectionY];
    if (!section && create) {
      section = new ChunkSection(sectionY);
      this.sections[sectionY] = section;
      this.dirty = true;
    }
    return section;
  }

  /** Get block at world coordinates */
  getBlock(x: number, y: number, z: number): BlockType {
    if (y < 0 || y >= CHUNK_HEIGHT) return BlockType.AIR;
    
    const sectionY = Math.floor(y / SECTION_SIZE);
    const section = this.sections[sectionY];
    if (!section) return BlockType.AIR;
    
    const localY = y % SECTION_SIZE;
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    
    return section.getBlock(localX, localY, localZ);
  }

  /** Set block at world coordinates */
  setBlock(x: number, y: number, z: number, type: BlockType): boolean {
    if (y < 0 || y >= CHUNK_HEIGHT) return false;
    
    const sectionY = Math.floor(y / SECTION_SIZE);
    const section = this.getSection(sectionY, true);
    if (!section) return false;
    
    const localY = y % SECTION_SIZE;
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    
    const changed = section.setBlock(localX, localY, localZ, type);
    if (changed) {
      this.dirty = true;
      this.persistenceDirty = true;
      if (!this.suspendHeightMapUpdates) this.updateHeightMap(localX, localZ);
    }
    return changed;
  }

  /** Update heightmap for a column */
  updateHeightMap(x: number, z: number): void {
    let highest = -1;
    for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
      const type = this.getBlock(x, y, z);
      if (type !== BlockType.AIR && isSolidBlock(type)) {
        highest = y;
        break;
      }
    }
    this.heightMap[z * CHUNK_SIZE + x] = highest;
  }

  /** Rebuild every column once after bulk generation. */
  rebuildHeightMap(): void {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) this.updateHeightMap(x, z);
    }
  }

  /** Get height at column */
  getHeight(x: number, z: number): number {
    const idx = z * CHUNK_SIZE + x;
    if (this.heightMap[idx] >= 0) return this.heightMap[idx];
    
    // Compute if not cached
    this.updateHeightMap(x, z);
    return this.heightMap[idx];
  }

  /** Get biome at column */
  getBiome(x: number, z: number): number {
    return this.biomeMap[z * CHUNK_SIZE + x];
  }

  /** Set biome at column */
  setBiome(x: number, z: number, biome: number): void {
    this.biomeMap[z * CHUNK_SIZE + x] = biome;
  }

  /** Get block entity */
  getBlockEntity(x: number, y: number, z: number): BlockEntity | null {
    if (y < 0 || y >= CHUNK_HEIGHT) return null;
    
    const sectionY = Math.floor(y / SECTION_SIZE);
    const section = this.sections[sectionY];
    if (!section) return null;
    
    const localY = y % SECTION_SIZE;
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const idx = sectionIndex(localX, localY, localZ);
    
    return section.getBlockEntity(idx);
  }

  /** Set block entity */
  setBlockEntity(x: number, y: number, z: number, entity: BlockEntity): void {
    if (y < 0 || y >= CHUNK_HEIGHT) return;
    
    const sectionY = Math.floor(y / SECTION_SIZE);
    const section = this.getSection(sectionY, true);
    if (!section) return;
    
    const localY = y % SECTION_SIZE;
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const idx = sectionIndex(localX, localY, localZ);
    
    section.setBlockEntity(idx, entity);
  }

  /** Remove block entity */
  removeBlockEntity(x: number, y: number, z: number): void {
    if (y < 0 || y >= CHUNK_HEIGHT) return;
    
    const sectionY = Math.floor(y / SECTION_SIZE);
    const section = this.sections[sectionY];
    if (!section) return;
    
    const localY = y % SECTION_SIZE;
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const idx = sectionIndex(localX, localY, localZ);
    
    section.removeBlockEntity(idx);
  }

  /** Check if chunk has any non-air blocks */
  hasContent(): boolean {
    return this.sections.some(s => s && !s.isEmpty());
  }

  /** Get all non-empty sections */
  getNonEmptySections(): ChunkSection[] {
    return this.sections.filter((s): s is ChunkSection => s !== null && !s.isEmpty());
  }

  /** Serialize chunk for saving */
  serialize(): Uint8Array {
    // Simple serialization: [sectionCount][sectionData...]
    // Each section: [y][nonAirCount][blockData...]
    const sections = this.getNonEmptySections();
    let totalSize = 1; // section count
    
    for (const section of sections) {
      totalSize += 1 + 2 + section.nonAirCount * 5; // y + count + (x,y,z,typeLow,typeHigh) * count
    }
    
    const buffer = new Uint8Array(totalSize);
    let offset = 0;
    buffer[offset++] = sections.length;
    
    for (const section of sections) {
      buffer[offset++] = section.y;
      const count = section.nonAirCount;
      buffer[offset++] = count & 0xFF;
      buffer[offset++] = (count >> 8) & 0xFF;
      
      section.forEachBlock((x, y, z, type) => {
        buffer[offset++] = x;
        buffer[offset++] = y;
        buffer[offset++] = z;
        buffer[offset++] = type & 0xFF;
        buffer[offset++] = (type >> 8) & 0xFF;
      });
    }
    
    return buffer;
  }

  /** Deserialize chunk data */
  static deserialize(data: Uint8Array, position: ChunkPos): Chunk {
    const chunk = new Chunk(position);
    let offset = 0;
    const sectionCount = data[offset++];
    
    for (let i = 0; i < sectionCount; i++) {
      const y = data[offset++];
      const count = data[offset++] | (data[offset++] << 8);
      const section = chunk.getSection(y, true)!;
      
      for (let j = 0; j < count; j++) {
        const x = data[offset++];
        const y = data[offset++];
        const z = data[offset++];
        const type = data[offset++] | (data[offset++] << 8);
        section.setBlock(x, y, z, type);
      }
    }
    
    chunk.generated = true;
    chunk.dirty = true;
    chunk.persistenceDirty = false;
    return chunk;
  }
}

/** Get non-empty sections from chunk */
export function getNonEmptySections(chunk: Chunk): ChunkSection[] {
  return chunk.getNonEmptySections();
}

/** Chunk key for map storage */
export function chunkKey(pos: ChunkPos): string {
  return `${pos.x},${pos.z}`;
}

/** Parse chunk key */
export function parseChunkKey(key: string): ChunkPos {
  const [x, z] = key.split(',').map(Number);
  return { x, z };
}

/** Neighbor chunk offsets */
export const NEIGHBOR_OFFSETS: ChunkPos[] = [
  { x: -1, z: 0 }, { x: 1, z: 0 },
  { x: 0, z: -1 }, { x: 0, z: 1 },
  { x: -1, z: -1 }, { x: -1, z: 1 },
  { x: 1, z: -1 }, { x: 1, z: 1 },
];