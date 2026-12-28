import { BlockType, CHUNK_SIZE, CHUNK_HEIGHT, ChunkPos, BiomeType, Vec3 } from '../types';
import { Chunk, ChunkSection, SECTION_SIZE, chunkKey, worldToLocal } from './chunk';
import { isSolidBlock, getBlockDefinition } from './blocks';
import {
  NETHER_START, NETHER_CEILING, NETHER_LAVA_LEVEL, netherSurfaceHeight,
  fortressForCell, hash2,
} from './nether';
import {
  END_START, END_CENTER_X, END_CENTER_Z, END_ISLAND_RADIUS, END_SURFACE,
  endSurfaceHeight, endPillarPositions, StrongholdRoom,
} from './end';
import { VillageSite, buildVillageLayout, groupLayoutByColumn, VILLAGE_RADIUS, VILLAGE_FLATTEN_MARGIN } from './village';
import { getSnowLayerHeight } from './surfaces';

/** Fast pseudo-random number generator */
export class Random {
  private seed: number;
  
  constructor(seed: number = Date.now()) {
    this.seed = seed >>> 0;
  }
  
  /** Set seed */
  setSeed(seed: number): void {
    this.seed = seed >>> 0;
  }
  
  /** Next random 32-bit integer */
  nextInt(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed;
  }
  
  /** Next random float 0-1 */
  nextFloat(): number {
    return this.nextInt() / 0x100000000;
  }
  
  /** Next random int in range [min, max) */
  nextRange(min: number, max: number): number {
    return min + Math.floor(this.nextFloat() * (max - min));
  }
  
  /** Next boolean with probability */
  nextBoolean(probability: number = 0.5): boolean {
    return this.nextFloat() < probability;
  }
}

/** 2D Simplex/Perlin-like noise for terrain generation */
export class Noise2D {
  private perm: Uint8Array;
  private permGrad3: number[][];
  
  constructor(seed: number = Date.now()) {
    const rand = new Random(seed);
    this.perm = new Uint8Array(512);
    this.permGrad3 = [];
    
    // Initialize permutation table
    const p = new Array(256).fill(0).map((_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = rand.nextRange(0, i + 1);
      [p[i], p[j]] = [p[j], p[i]];
    }
    
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
    }
    
    // Gradient vectors for 3D noise
    const grads = [
      [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
      [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
      [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
    ];
    
    for (let i = 0; i < 512; i++) {
      this.permGrad3[i] = grads[this.perm[i] % 12];
    }
  }
  
  /** 2D noise */
  noise2D(x: number, z: number): number {
    return this.noise3D(x, 0, z);
  }
  
  /** 3D noise */
  noise3D(x: number, y: number, z: number): number {
    // Skew input to determine which simplex cell
    const F3 = 1.0 / 3.0;
    const s = (x + y + z) * F3;
    const i = Math.floor(x + s);
    const j = Math.floor(y + s);
    const k = Math.floor(z + s);
    
    const G3 = 1.0 / 6.0;
    const t = (i + j + k) * G3;
    const X0 = i - t;
    const Y0 = j - t;
    const Z0 = k - t;
    const x0 = x - X0;
    const y0 = y - Y0;
    const z0 = z - Z0;
    
    // Determine which tetrahedron
    let i1, j1, k1;
    let i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }
    
    const x1 = x0 - i1 + G3;
    const y1 = y0 - j1 + G3;
    const z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2.0 * G3;
    const y2 = y0 - j2 + 2.0 * G3;
    const z2 = z0 - k2 + 2.0 * G3;
    const x3 = x0 - 1.0 + 3.0 * G3;
    const y3 = y0 - 1.0 + 3.0 * G3;
    const z3 = z0 - 1.0 + 3.0 * G3;
    
    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    
    let n0, n1, n2, n3;
    const t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (t0 < 0) n0 = 0;
    else {
      const g0 = this.permGrad3[ii + this.perm[jj + this.perm[kk]]];
      const falloff0 = t0 * t0;
      n0 = falloff0 * falloff0 * (g0[0] * x0 + g0[1] * y0 + g0[2] * z0);
    }
    
    const t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (t1 < 0) n1 = 0;
    else {
      const g1 = this.permGrad3[ii + i1 + this.perm[jj + j1 + this.perm[kk + k1]]];
      const falloff1 = t1 * t1;
      n1 = falloff1 * falloff1 * (g1[0] * x1 + g1[1] * y1 + g1[2] * z1);
    }
    
    const t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (t2 < 0) n2 = 0;
    else {
      const g2 = this.permGrad3[ii + i2 + this.perm[jj + j2 + this.perm[kk + k2]]];
      const falloff2 = t2 * t2;
      n2 = falloff2 * falloff2 * (g2[0] * x2 + g2[1] * y2 + g2[2] * z2);
    }
    
    const t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t3 < 0) n3 = 0;
    else {
      const g3 = this.permGrad3[ii + 1 + this.perm[jj + 1 + this.perm[kk + 1]]];
      const falloff3 = t3 * t3;
      n3 = falloff3 * falloff3 * (g3[0] * x3 + g3[1] * y3 + g3[2] * z3);
    }
    
    return 32.0 * (n0 + n1 + n2 + n3);
  }
  
  /** Fractal Brownian Motion (fBm) */
  fbm(x: number, z: number, octaves: number = 4, frequency: number = 0.01, amplitude: number = 1, gain: number = 0.5): number {
    let sum = 0;
    let amp = amplitude;
    let freq = frequency;
    for (let i = 0; i < octaves; i++) {
      sum += this.noise2D(x * freq, z * freq) * amp;
      amp *= gain;
      freq *= 2;
    }
    return sum;
  }
  
  /** Ridged noise for mountains */
  ridged(x: number, z: number, octaves: number = 4, frequency: number = 0.01): number {
    let sum = 0;
    let amp = 1;
    let freq = frequency;
    for (let i = 0; i < octaves; i++) {
      const n = Math.abs(this.noise2D(x * freq, z * freq));
      sum += (1 - n) * (1 - n) * amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum;
  }
}

/** Biome data */
export interface BiomeData {
  id: BiomeType;
  name: string;
  temperature: number;
  humidity: number;
  baseHeight: number;
  heightVariation: number;
  topBlock: BlockType;
  fillerBlock: BlockType;
  treeFrequency: number;
  flowerFrequency: number;
}

/** Biome definitions */
export const BIOMES: Map<BiomeType, BiomeData> = new Map([
  [BiomeType.PLAINS, {
    id: BiomeType.PLAINS,
    name: 'Plains',
    temperature: 0.8,
    humidity: 0.4,
    baseHeight: 64,
    heightVariation: 8,
    topBlock: BlockType.GRASS,
    fillerBlock: BlockType.DIRT,
    treeFrequency: 0.004,
    flowerFrequency: 0.02,
  }],
  [BiomeType.FOREST, {
    id: BiomeType.FOREST,
    name: 'Forest',
    temperature: 0.7,
    humidity: 0.6,
    baseHeight: 68,
    heightVariation: 12,
    topBlock: BlockType.GRASS,
    fillerBlock: BlockType.DIRT,
    treeFrequency: 0.05,
    flowerFrequency: 0.01,
  }],
  [BiomeType.TAIGA, {
    id: BiomeType.TAIGA,
    name: 'Taiga',
    temperature: 0.25,
    humidity: 0.8,
    baseHeight: 70,
    heightVariation: 15,
    topBlock: BlockType.GRASS,
    fillerBlock: BlockType.DIRT,
    treeFrequency: 0.05,
    flowerFrequency: 0.005,
  }],
  [BiomeType.SWAMP, {
    id: BiomeType.SWAMP,
    name: 'Swamp',
    temperature: 0.8,
    humidity: 0.9,
    baseHeight: 62,
    heightVariation: 4,
    topBlock: BlockType.GRASS,
    fillerBlock: BlockType.DIRT,
    treeFrequency: 0.02,
    flowerFrequency: 0.001,
  }],
  [BiomeType.DESERT, {
    id: BiomeType.DESERT,
    name: 'Desert',
    temperature: 2.0,
    humidity: 0.0,
    baseHeight: 64,
    heightVariation: 6,
    topBlock: BlockType.SAND,
    fillerBlock: BlockType.SAND,
    treeFrequency: 0,
    flowerFrequency: 0,
  }],
  [BiomeType.SAVANNA, {
    id: BiomeType.SAVANNA,
    name: 'Savanna',
    temperature: 1.2,
    humidity: 0.0,
    baseHeight: 70,
    heightVariation: 20,
    topBlock: BlockType.GRASS,
    fillerBlock: BlockType.DIRT,
    treeFrequency: 0.006,
    flowerFrequency: 0.005,
  }],
  [BiomeType.JUNGLE, {
    id: BiomeType.JUNGLE,
    name: 'Jungle',
    temperature: 0.95,
    humidity: 0.9,
    baseHeight: 72,
    heightVariation: 25,
    topBlock: BlockType.GRASS,
    fillerBlock: BlockType.DIRT,
    treeFrequency: 0.09,
    flowerFrequency: 0.02,
  }],
  [BiomeType.BADLANDS, {
    id: BiomeType.BADLANDS,
    name: 'Badlands',
    temperature: 2.0,
    humidity: 0.0,
    baseHeight: 75,
    heightVariation: 30,
    topBlock: BlockType.SAND, // Would be red sand
    fillerBlock: BlockType.SAND,
    treeFrequency: 0,
    flowerFrequency: 0,
  }],
  [BiomeType.MOUNTAINS, {
    id: BiomeType.MOUNTAINS,
    name: 'Mountains',
    temperature: 0.2,
    humidity: 0.3,
    baseHeight: 100,
    heightVariation: 50,
    topBlock: BlockType.GRASS,
    fillerBlock: BlockType.STONE,
    treeFrequency: 0.006,
    flowerFrequency: 0,
  }],
  [BiomeType.OCEAN, {
    id: BiomeType.OCEAN,
    name: 'Ocean',
    temperature: 0.5,
    humidity: 0.5,
    baseHeight: 48,
    heightVariation: 10,
    topBlock: BlockType.SAND,
    fillerBlock: BlockType.SAND,
    treeFrequency: 0,
    flowerFrequency: 0,
  }],
  [BiomeType.SNOWY_TUNDRA, {
    id: BiomeType.SNOWY_TUNDRA,
    name: 'Snowy Tundra',
    temperature: 0.0,
    humidity: 0.5,
    baseHeight: 64,
    heightVariation: 8,
    topBlock: BlockType.GRASS, // Snow layer is cosmetic polish; keep a real grass surface.
    fillerBlock: BlockType.DIRT,
    treeFrequency: 0.006,
    flowerFrequency: 0,
  }],
  [BiomeType.SNOWY_TAIGA, {
    id: BiomeType.SNOWY_TAIGA,
    name: 'Snowy Taiga',
    temperature: 0.1,
    humidity: 0.6,
    baseHeight: 70,
    heightVariation: 15,
    topBlock: BlockType.GRASS, // Snow layer is cosmetic polish; keep a real grass surface.
    fillerBlock: BlockType.DIRT,
    treeFrequency: 0.05,
    flowerFrequency: 0,
  }],
  [BiomeType.MUSHROOM_FIELDS, {
    id: BiomeType.MUSHROOM_FIELDS,
    name: 'Mushroom Fields',
    temperature: 0.9,
    humidity: 1.0,
    baseHeight: 64,
    heightVariation: 4,
    topBlock: BlockType.GRASS, // Would be MYCELIUM
    fillerBlock: BlockType.DIRT,
    treeFrequency: 0,
    flowerFrequency: 0.05,
  }],
  [BiomeType.DEEP_OCEAN, {
    id: BiomeType.DEEP_OCEAN,
    name: 'Deep Ocean',
    temperature: 0.5,
    humidity: 0.5,
    baseHeight: 30,
    heightVariation: 10,
    topBlock: BlockType.SAND,
    fillerBlock: BlockType.SAND,
    treeFrequency: 0,
    flowerFrequency: 0,
  }],
  [BiomeType.RIVER, {
    id: BiomeType.RIVER,
    name: 'River',
    temperature: 0.5,
    humidity: 0.5,
    baseHeight: 50,
    heightVariation: 4,
    topBlock: BlockType.SAND,
    fillerBlock: BlockType.SAND,
    treeFrequency: 0,
    flowerFrequency: 0.01,
  }],
  [BiomeType.BEACH, {
    id: BiomeType.BEACH,
    name: 'Beach',
    temperature: 0.8,
    humidity: 0.4,
    baseHeight: 63,
    heightVariation: 2,
    topBlock: BlockType.SAND,
    fillerBlock: BlockType.SAND,
    treeFrequency: 0,
    flowerFrequency: 0,
  }],
]);

/** World generator */
export class WorldGenerator {
  private seed: number;
  private continentalNoise: Noise2D;
  private erosionNoise: Noise2D;
  private ridgeNoise: Noise2D;
  private biomeNoise: Noise2D;
  private temperatureNoise: Noise2D;
  private humidityNoise: Noise2D;
  private caveNoise: Noise2D;
  private caveNoise3D: Noise2D;
  private treeNoise: Noise2D;
  private structureNoise: Noise2D;
  private villageNoise: Noise2D;
  private netherNoise: Noise2D;
  
  constructor(seed: number = Date.now()) {
    this.seed = seed;
    this.continentalNoise = new Noise2D(seed + 1);
    this.erosionNoise = new Noise2D(seed + 2);
    this.ridgeNoise = new Noise2D(seed + 3);
    this.biomeNoise = new Noise2D(seed + 4);
    this.temperatureNoise = new Noise2D(seed + 5);
    this.humidityNoise = new Noise2D(seed + 6);
    this.caveNoise = new Noise2D(seed + 7);
    this.caveNoise3D = new Noise2D(seed + 8);
    this.treeNoise = new Noise2D(seed + 9);
    this.structureNoise = new Noise2D(seed + 10);
    this.villageNoise = new Noise2D(seed + 11);
    this.netherNoise = new Noise2D(seed + 12);

  }
  
  /** True when the world column belongs to the Nether dimension. */
  isNetherArea(worldX: number): boolean {
    return worldX >= NETHER_START && worldX < END_START;
  }

  /** True when the world column belongs to The End dimension. */
  isEndArea(worldX: number): boolean {
    return worldX >= END_START;
  }

  /** End island surface height for a world column (-1 = void). */
  getEndSurfaceY(worldX: number, worldZ: number): number {
    return endSurfaceHeight(worldX, worldZ);
  }

  private cachedStronghold: StrongholdRoom | null = null;

  /** Deterministic Overworld stronghold room containing the End portal frames. */
  getStrongholdPosition(): StrongholdRoom | null {
    if (this.cachedStronghold) return this.cachedStronghold;
    for (let r = 36; r <= 96; r += 4) {
      const angle = hash2(this.seed, r, 71) * Math.PI * 2;
      const cx = Math.round(Math.cos(angle) * r);
      const cz = Math.round(Math.sin(angle) * r);
      const biome = this.getBiome(cx, cz);
      if (biome === BiomeType.OCEAN || biome === BiomeType.DEEP_OCEAN || biome === BiomeType.RIVER) continue;
      const biomeData = BIOMES.get(biome);
      if (!biomeData) continue;
      const groundY = this.getHeight(cx, cz, biomeData);
      if (groundY < 63 || groundY > 100) continue;
      this.cachedStronghold = { cx, cz, groundY };
      return this.cachedStronghold;
    }
    return null;
  }

  /** Stamp the stronghold portal room when its chunk is generated. */
  private generateStrongholdRoom(chunk: Chunk): void {
    const room = this.getStrongholdPosition();
    if (!room) return;
    const worldX = chunk.position.x * CHUNK_SIZE;
    const worldZ = chunk.position.z * CHUNK_SIZE;
    for (let dx = -5; dx <= 5; dx++) {
      for (let dz = -5; dz <= 5; dz++) {
        const wx = room.cx + dx;
        const wz = room.cz + dz;
        const lx = wx - worldX;
        const lz = wz - worldZ;
        if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) continue;
        const inside = Math.abs(dx) <= 4 && Math.abs(dz) <= 4;
        if (inside) {
          // Open ruined platform: floor, roof on corner pillars, no walls, so
          // the portal can be reached from any direction.
          for (let y = room.groundY + 1; y <= room.groundY + 4; y++) chunk.setBlock(lx, y, lz, BlockType.AIR);
          chunk.setBlock(lx, room.groundY, lz, BlockType.STONE_BRICKS);
          chunk.setBlock(lx, room.groundY + 4, lz, BlockType.STONE_BRICKS);
          if (Math.abs(dx) === 4 && Math.abs(dz) === 4) {
            for (let y = room.groundY + 1; y <= room.groundY + 3; y++) chunk.setBlock(lx, y, lz, BlockType.STONE_BRICKS);
          }
        }
        // Portal frame row along z through the centre at floor level.
        if (dx === 0 && dz >= -1 && dz <= 2) {
          chunk.setBlock(lx, room.groundY, lz, BlockType.END_PORTAL_FRAME);
        }
      }
    }
  }

  /** Nether surface height for a world column (used for portal placement). */
  getNetherSurfaceY(worldX: number, worldZ: number): number {
    return netherSurfaceHeight(worldX, worldZ, this.netherNoise);
  }

  /** Overworld surface height for a world column (used for portal placement). */
  getSurfaceY(worldX: number, worldZ: number): number {
    const biome = this.getBiome(worldX, worldZ);
    const biomeData = BIOMES.get(biome);
    if (!biomeData) return 64;
    return this.getHeight(worldX, worldZ, biomeData);
  }

  /** Generate a chunk */
  generateChunk(chunkPos: ChunkPos): Chunk {
    const chunk = new Chunk(chunkPos);
    chunk.suspendHeightMapUpdates = true;
    const worldX = chunkPos.x * CHUNK_SIZE;
    const worldZ = chunkPos.z * CHUNK_SIZE;

    // The End dimension chunks use separate island terrain generation.
    if (this.isEndArea(worldX)) {
      this.generateEndChunk(chunk, worldX, worldZ);
      chunk.suspendHeightMapUpdates = false;
      chunk.rebuildHeightMap();
      for (let x = 0; x < CHUNK_SIZE; x++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
          const surface = endSurfaceHeight(worldX + x, worldZ + z);
          chunk.heightMap[z * CHUNK_SIZE + x] = surface < 0 ? 0 : surface;
        }
      }
      chunk.generated = true;
      chunk.dirty = true;
      chunk.persistenceDirty = false;
      return chunk;
    }

    // Nether dimension chunks use entirely separate terrain generation.
    if (this.isNetherArea(worldX)) {
      this.generateNetherChunk(chunk, worldX, worldZ);
      chunk.suspendHeightMapUpdates = false;
      chunk.rebuildHeightMap();
      // The bedrock ceiling would otherwise dominate every column's height;
      // restore the true nether floor surface for spawns and portals.
      for (let x = 0; x < CHUNK_SIZE; x++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
          chunk.heightMap[z * CHUNK_SIZE + x] = netherSurfaceHeight(worldX + x, worldZ + z, this.netherNoise);
        }
      }
      chunk.generated = true;
      chunk.dirty = true;
      chunk.persistenceDirty = false;
      return chunk;
    }
    
    // Generate heightmap and biomes for each column
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const wx = worldX + x;
        const wz = worldZ + z;
        
        // Determine biome
        const biome = this.getBiome(wx, wz);
        chunk.setBiome(x, z, biome);
        const biomeData = BIOMES.get(biome)!;
        
        // Generate height
        const height = this.getHeight(wx, wz, biomeData);
        chunk.heightMap[z * CHUNK_SIZE + x] = height;
        
        // Generate column
        this.generateColumn(chunk, x, z, height, biomeData);
      }
    }
    
    // Generate caves
    this.generateCaves(chunk);

    // Lava pools on cave floors deep underground (source of obsidian).
    this.generateLavaPools(chunk);
    
    // Generate ores
    this.generateOres(chunk);
    
    // Generate structures (trees, etc.)
    this.generateStructures(chunk);

    // Generate villages (if in a suitable biome).
    this.generateVillages(chunk);

    // The Overworld stronghold with the End portal frames.
    this.generateStrongholdRoom(chunk);
    
    chunk.suspendHeightMapUpdates = false;
    chunk.rebuildHeightMap();
    chunk.generated = true;
    chunk.dirty = true;
    chunk.persistenceDirty = false;
    return chunk;
  }

  /** Deep underground lava pools so players can harvest obsidian. */
  private generateLavaPools(chunk: Chunk): void {
    const worldX = chunk.position.x * CHUNK_SIZE;
    const worldZ = chunk.position.z * CHUNK_SIZE;
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const wx = worldX + x;
        const wz = worldZ + z;
        // Only in patchy regions deep down.
        if (hash2(Math.floor(wx / 6), Math.floor(wz / 6), 913) > 0.12) continue;
        for (let y = 6; y <= 24; y++) {
          if (chunk.getBlock(x, y, z) !== BlockType.AIR) continue;
          const below = chunk.getBlock(x, y - 1, z);
          if (below === BlockType.AIR || !isSolidBlock(below)) continue;
          // Fill a small pool on the cave floor.
          let depth = 0;
          while (depth < 3 && chunk.getBlock(x, y + depth, z) === BlockType.AIR) {
            chunk.setBlock(x, y + depth, z, BlockType.LAVA);
            depth++;
          }
          break;
        }
      }
    }
  }

  /** Nether terrain: netherrack caves of rock, lava seas, glowstone, soul sand, quartz. */
  private generateNetherChunk(chunk: Chunk, worldX: number, worldZ: number): void {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const wx = worldX + x;
        const wz = worldZ + z;
        chunk.setBiome(x, z, BiomeType.NETHER_WASTES);
        const surface = netherSurfaceHeight(wx, wz, this.netherNoise);
        chunk.heightMap[z * CHUNK_SIZE + x] = surface;

        // Bedrock floor.
        chunk.setBlock(x, 0, z, BlockType.BEDROCK);
        for (let y = 1; y <= surface; y++) {
          chunk.setBlock(x, y, z, BlockType.NETHERRACK);
        }
        // Soul sand patches on the surface.
        if (surface > 2 && hash2(Math.floor(wx / 9), Math.floor(wz / 9), 311) < 0.22) {
          chunk.setBlock(x, surface, z, BlockType.SOUL_SAND);
        }
        // Lava sea fills low terrain.
        for (let y = surface + 1; y <= NETHER_LAVA_LEVEL; y++) {
          chunk.setBlock(x, y, z, BlockType.LAVA);
        }
        // Carve air pockets (nether "caves") above the lava line.
        const cave = this.caveNoise3D.noise3D(wx * 0.03, (surface + 6) * 0.03, wz * 0.03);
        if (Math.abs(cave) > 0.62 && surface + 4 < NETHER_CEILING - 4) {
          for (let y = surface + 1; y <= Math.min(surface + 6, NETHER_LAVA_LEVEL + 8); y++) {
            chunk.setBlock(x, y, z, BlockType.AIR);
          }
        }
        // Ceiling: netherrack with glowstone clusters, bedrock on top.
        for (let y = NETHER_CEILING - 6; y < NETHER_CEILING; y++) {
          if (hash2(wx * 3 + y, wz * 5 - y, 419) < 0.035) {
            chunk.setBlock(x, y, z, BlockType.GLOWSTONE);
          } else {
            chunk.setBlock(x, y, z, BlockType.NETHERRACK);
          }
        }
        chunk.setBlock(x, NETHER_CEILING, z, BlockType.BEDROCK);
        for (let y = NETHER_CEILING + 1; y < CHUNK_HEIGHT; y++) {
          chunk.setBlock(x, y, z, BlockType.AIR);
        }
      }
    }

    // Quartz ore veins in the netherrack.
    for (let i = 0; i < 5; i++) {
      const vx = Math.floor(this.netherNoise.noise2D(worldX + i * 977, worldZ - i * 613) * 8 + 8);
      const vz = Math.floor(this.netherNoise.noise2D(worldZ + i * 733, worldX + i * 521) * 8 + 8);
      const vy = 20 + Math.floor(this.netherNoise.noise2D(worldX - i * 311, worldZ + i * 419) * 10 + 10);
      this.generateVein(chunk, vx, vy, vz, BlockType.QUARTZ_ORE, 10, [BlockType.NETHERRACK]);
    }

    // Nether fortress ruins.
    this.generateNetherFortress(chunk, worldX, worldZ);
  }

  /** The End: a floating end-stone island with obsidian pillars over void. */
  private generateEndChunk(chunk: Chunk, worldX: number, worldZ: number): void {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const wx = worldX + x;
        const wz = worldZ + z;
        chunk.setBiome(x, z, BiomeType.THE_END);
        const surface = endSurfaceHeight(wx, wz);
        chunk.heightMap[z * CHUNK_SIZE + x] = surface < 0 ? 0 : surface;
        if (surface < 0) continue; // void outside the island
        for (let y = 0; y <= surface; y++) {
          chunk.setBlock(x, y, z, BlockType.END_STONE);
        }
        // End stone bricks crust near the rim, like vanilla's outer islands.
        if (surface > 40 && hash2(Math.floor(wx / 5), Math.floor(wz / 5), 631) < 0.25) {
          chunk.setBlock(x, surface, z, BlockType.END_STONE_BRICKS);
        }
      }
    }

    // Obsidian pillars with platforms on the outer ring.
    for (const pillar of endPillarPositions()) {
      const lx = pillar.x - worldX;
      const lz = pillar.z - worldZ;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) continue;
      const surface = endSurfaceHeight(pillar.x, pillar.z);
      if (surface < 0) continue;
      const top = surface + 34;
      for (let y = surface; y <= top; y++) chunk.setBlock(lx, y, lz, BlockType.OBSIDIAN);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const px = lx + dx;
          const pz = lz + dz;
          if (px < 0 || px >= CHUNK_SIZE || pz < 0 || pz >= CHUNK_SIZE) continue;
          chunk.setBlock(px, top + 1, pz, BlockType.OBSIDIAN);
        }
      }
    }
  }

  /** Stamp simplified nether fortress walkways and a central hall. */
  private generateNetherFortress(chunk: Chunk, worldX: number, worldZ: number): void {
    const fortress = fortressForCell(worldX + CHUNK_SIZE / 2, worldZ + CHUNK_SIZE / 2);
    if (!fortress) return;
    const { cx, cz, pathY } = fortress;

    // Walkway along x through the chunk at the fortress path height.
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const wx = worldX + x;
      const localZ = cz - worldZ;
      if (localZ < 0 || localZ >= CHUNK_SIZE) continue;
      // Floor and railing.
      chunk.setBlock(x, pathY, localZ, BlockType.NETHER_BRICKS);
      if (x % 7 === 0) {
        chunk.setBlock(x, pathY + 1, localZ, BlockType.NETHER_BRICKS);
        chunk.setBlock(x, pathY + 2, localZ, BlockType.NETHER_BRICKS);
      }
      // Support pillars down toward the ground every 11 blocks.
      if (x % 11 === 0) {
        for (let y = pathY - 1; y >= 30; y--) {
          if (chunk.getBlock(x, y, localZ) === BlockType.AIR || chunk.getBlock(x, y, localZ) === BlockType.LAVA) {
            chunk.setBlock(x, y, localZ, BlockType.NETHER_BRICKS);
          } else break;
        }
      }
    }

    // Central hall when the chunk contains the fortress centre.
    const localCX = cx - worldX;
    const localCZ = cz - worldZ;
    if (localCX >= -3 && localCX <= 3 && localCZ >= -3 && localCZ <= 3) {
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) {
          const x = localCX + dx;
          const z = localCZ + dz;
          if (x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) continue;
          // Hollow hall: floor, walls, ceiling, one doorway.
          const edge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
          chunk.setBlock(x, pathY - 1, z, BlockType.NETHER_BRICKS); // floor
          chunk.setBlock(x, pathY + 4, z, BlockType.NETHER_BRICKS); // ceiling
          if (edge) {
            const doorway = dx === -3 && dz === 0;
            if (!doorway) chunk.setBlock(x, pathY, z, BlockType.NETHER_BRICKS);
            if (!doorway) chunk.setBlock(x, pathY + 1, z, BlockType.NETHER_BRICKS);
            if (!(dx === -3 && (dz === 1 || dz === -1))) chunk.setBlock(x, pathY + 2, z, BlockType.NETHER_BRICKS);
            if (!(dx === -3 && (dz === 1 || dz === -1))) chunk.setBlock(x, pathY + 3, z, BlockType.NETHER_BRICKS);
          } else {
            chunk.setBlock(x, pathY, z, BlockType.AIR);
            chunk.setBlock(x, pathY + 1, z, BlockType.AIR);
            chunk.setBlock(x, pathY + 2, z, BlockType.AIR);
            chunk.setBlock(x, pathY + 3, z, BlockType.AIR);
            if (hash2(worldX + x, worldZ + z, 517) < 0.2) {
              chunk.setBlock(x, pathY, z, BlockType.GLOWSTONE);
            }
          }
        }
      }
    }
  }
  
  /** Get biome at world position */
  getBiome(x: number, z: number): BiomeType {
    // Large-scale continental noise creates actual water biomes before land selection.
    const continental = this.continentalNoise.fbm(x, z, 2, 0.0015, 1, 0.5);
    if (continental < -0.24) return BiomeType.DEEP_OCEAN;
    if (continental < -0.14) return BiomeType.OCEAN;
    if (continental < -0.10) return BiomeType.RIVER;

    // Use temperature/humidity noise to determine biome
    const temp = this.temperatureNoise.fbm(x, z, 2, 0.001, 1, 0.5);
    const hum = this.humidityNoise.fbm(x, z, 2, 0.001, 1, 0.5);
    
    // Simple biome selection based on temperature/humidity
    if (temp < 0.1) return BiomeType.SNOWY_TUNDRA;
    if (temp < 0.3) {
      if (hum > 0.6) return BiomeType.TAIGA;
      return BiomeType.PLAINS;
    }
    if (temp < 0.6) {
      if (hum > 0.7) return BiomeType.JUNGLE;
      if (hum > 0.4) return BiomeType.FOREST;
      return BiomeType.PLAINS;
    }
    if (temp < 1.0) {
      if (hum > 0.5) return BiomeType.SWAMP;
      if (hum > 0.2) return BiomeType.SAVANNA;
      return BiomeType.DESERT;
    }
    if (hum > 0.3) return BiomeType.BADLANDS;
    return BiomeType.DESERT;
  }
  
  /** Get terrain height at position */
  getHeight(x: number, z: number, biomeData: BiomeData): number {
    // Continental scale
    const continental = this.continentalNoise.fbm(x, z, 4, 0.002, 1, 0.5);
    
    // Erosion
    const erosion = this.erosionNoise.fbm(x, z, 4, 0.005, 0.5, 0.5);
    
    // Ridges for mountains
    const ridges = this.ridgeNoise.ridged(x, z, 3, 0.003);
    
    // Combine
    let height = biomeData.baseHeight;
    height += continental * 30;
    height += erosion * 15;
    height += ridges * biomeData.heightVariation * 0.5;
    
    // Clamp
    return Math.max(0, Math.min(CHUNK_HEIGHT - 1, Math.floor(height)));
  }
  
  /** Generate a single column */
  private generateColumn(chunk: Chunk, x: number, z: number, height: number, biomeData: BiomeData): void {
    const topBlock = biomeData.topBlock;
    const fillerBlock = biomeData.fillerBlock;
    
    for (let y = 0; y <= height; y++) {
      let blockType: BlockType;
      
      if (y === height) {
        blockType = topBlock;
      } else if (y >= height - 3) {
        blockType = fillerBlock;
      } else if (y > height - 10) {
        blockType = fillerBlock;
      } else {
        blockType = BlockType.STONE;
      }
      
      // Bedrock at bottom
      if (y <= 4) {
        if (y === 0) blockType = BlockType.BEDROCK;
        else {
          const wx = chunk.position.x * CHUNK_SIZE + x;
          const wz = chunk.position.z * CHUNK_SIZE + z;
          const rand = new Random(this.seed + wx * 73856093 + y * 19349663 + wz * 83492791);
          if (rand.nextFloat() < 0.1) blockType = BlockType.BEDROCK;
        }
      }
      
      chunk.setBlock(x, y, z, blockType);
    }
    
    // Water for oceans/rivers
    if (biomeData.id === BiomeType.OCEAN || biomeData.id === BiomeType.DEEP_OCEAN) {
      for (let y = height + 1; y <= 62; y++) {
        chunk.setBlock(x, y, z, BlockType.WATER);
      }
    } else if (biomeData.id === BiomeType.RIVER) {
      for (let y = height + 1; y <= 62; y++) {
        chunk.setBlock(x, y, z, BlockType.WATER);
      }
    }
  }
  
  /** Generate caves */
  private generateCaves(chunk: Chunk): void {
    const worldX = chunk.position.x * CHUNK_SIZE;
    const worldZ = chunk.position.z * CHUNK_SIZE;
    
    // Pre-compute surface heights for this chunk to avoid carving ground
    const surfaceHeights: number[] = new Array(CHUNK_SIZE * CHUNK_SIZE);
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        surfaceHeights[z * CHUNK_SIZE + x] = chunk.getHeight(x, z);
      }
    }
    
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const surfaceY = surfaceHeights[z * CHUNK_SIZE + x];
        // Don't carve within 5 blocks of the surface
        const caveCeiling = Math.max(8, surfaceY - 5);
        
        for (let y = 8; y < CHUNK_HEIGHT - 10; y++) {
          // Skip if too close to surface
          if (y >= caveCeiling) continue;
          
          const wx = worldX + x;
          const wy = y;
          const wz = worldZ + z;
          
          // 3D cave noise
          const caveValue = this.caveNoise3D.noise3D(wx * 0.02, wy * 0.02, wz * 0.02);
          const caveValue2 = this.caveNoise3D.noise3D(wx * 0.03 + 100, wy * 0.03 + 100, wz * 0.03 + 100);
          
          // Combine for more natural caves
          const combined = Math.max(Math.abs(caveValue), Math.abs(caveValue2));
          
          if (combined > 0.7) {
            const currentBlock = chunk.getBlock(x, y, z);
            if (isSolidBlock(currentBlock) && currentBlock !== BlockType.BEDROCK) {
              chunk.setBlock(x, y, z, BlockType.AIR);
            }
          }
          
          // Ravines - only deep underground
          if (y < 60) {
            const ravine = this.caveNoise.noise2D(wx * 0.005, wz * 0.005);
            if (ravine > 0.9) {
              for (let ry = y; ry < y + 10 && ry < CHUNK_HEIGHT; ry++) {
                // Stop ravine if it reaches near surface
                if (ry >= caveCeiling) break;
                const block = chunk.getBlock(x, ry, z);
                if (isSolidBlock(block) && block !== BlockType.BEDROCK) {
                  chunk.setBlock(x, ry, z, BlockType.AIR);
                }
              }
            }
          }
        }
      }
    }
  }
  
  /** Generate ores */
  private generateOres(chunk: Chunk): void {
    const worldX = chunk.position.x * CHUNK_SIZE;
    const worldZ = chunk.position.z * CHUNK_SIZE;
    
    const oreConfigs: Array<{ type: BlockType; minY: number; maxY: number; veinSize: number; frequency: number; targetBlocks: BlockType[] }> = [
      { type: BlockType.COAL_ORE, minY: 0, maxY: 128, veinSize: 20, frequency: 0.02, targetBlocks: [BlockType.STONE] },
      { type: BlockType.IRON_ORE, minY: 0, maxY: 64, veinSize: 10, frequency: 0.008, targetBlocks: [BlockType.STONE] },
      { type: BlockType.GOLD_ORE, minY: 0, maxY: 32, veinSize: 6, frequency: 0.003, targetBlocks: [BlockType.STONE] },
      { type: BlockType.DIAMOND_ORE, minY: 0, maxY: 16, veinSize: 4, frequency: 0.001, targetBlocks: [BlockType.STONE] },
      { type: BlockType.REDSTONE_ORE, minY: 0, maxY: 16, veinSize: 6, frequency: 0.002, targetBlocks: [BlockType.STONE] },
      { type: BlockType.QUARTZ_ORE, minY: 10, maxY: 118, veinSize: 12, frequency: 0.015, targetBlocks: [BlockType.NETHERRACK] },
    ];
    
    for (const config of oreConfigs) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
          for (let y = config.minY; y <= config.maxY; y++) {
            const wx = worldX + x;
            const wz = worldZ + z;
            
            // Simplex noise almost never reaches the old 0.99+ thresholds, which
            // removed iron/diamonds from progression. Use a uniform seeded roll.
            if (this.blockRoll(wx, y, wz, 0x0e00 + config.type) < config.frequency) {
              const current = chunk.getBlock(x, y, z);
              if (config.targetBlocks.includes(current)) {
                // Generate vein
                this.generateVein(chunk, x, y, z, config.type, config.veinSize, config.targetBlocks);
              }
            }
          }
        }
      }
    }
  }
  
  /** Generate ore vein */
  private generateVein(chunk: Chunk, x: number, y: number, z: number, type: BlockType, size: number, targets: BlockType[]): void {
    const rand = new Random(this.seed + x * 10000 + y * 100 + z);
    let cx = x, cy = y, cz = z;
    
    for (let i = 0; i < size; i++) {
      if (cx < 0 || cx >= CHUNK_SIZE || cy < 0 || cy >= CHUNK_HEIGHT || cz < 0 || cz >= CHUNK_SIZE) break;
      
      const current = chunk.getBlock(cx, cy, cz);
      if (targets.includes(current)) {
        chunk.setBlock(cx, cy, cz, type);
      }
      
      // Random walk
      cx += rand.nextRange(-1, 2);
      cy += rand.nextRange(-1, 2);
      cz += rand.nextRange(-1, 2);
    }
  }
  
  /** Deterministic uniform [0,1) roll for one world block. */
  private blockRoll(wx: number, y: number, wz: number, salt: number): number {
    let h = (this.seed ^ salt) >>> 0;
    h = Math.imul(h ^ (wx | 0), 0x27d4eb2d) >>> 0;
    h = Math.imul(h ^ (y | 0), 0x9e3779b1) >>> 0;
    h = Math.imul(h ^ (wz | 0), 0x165667b1) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    return (h >>> 0) / 0x100000000;
  }

  /** Deterministic uniform [0,1) roll for one world column. */
  private columnRoll(wx: number, wz: number, salt: number): number {
    let h = (this.seed ^ salt) >>> 0;
    h = Math.imul(h ^ (wx | 0), 0x27d4eb2d) >>> 0;
    h = Math.imul(h ^ (wz | 0), 0x165667b1) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    return (h >>> 0) / 0x100000000;
  }

  /** Generate structures (trees, etc.) */
  private generateStructures(chunk: Chunk): void {
    const worldX = chunk.position.x * CHUNK_SIZE;
    const worldZ = chunk.position.z * CHUNK_SIZE;
    
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const height = chunk.getHeight(x, z);
        if (height <= 0) continue;
        
        const biome = chunk.getBiome(x, z);
        const biomeData = BIOMES.get(biome)!;
        const blockBelow = chunk.getBlock(x, height, z);
        
        // Trees. A hashed per-column roll is required here: simplex noise almost
        // never exceeds 0.99, so the old `noise > 1 - frequency` test grew no trees.
        if (blockBelow === biomeData.topBlock && biomeData.treeFrequency > 0) {
          const wx = worldX + x;
          const wz = worldZ + z;
          if (this.columnRoll(wx, wz, 0x7e55) < biomeData.treeFrequency) {
            this.generateTree(chunk, x, height + 1, z, biomeData);
          }
        }

        // Gravel patches on the surface (the only source of flint).
        if (blockBelow === biomeData.topBlock) {
          const wx = worldX + x;
          const wz = worldZ + z;
          if (this.columnRoll(wx, wz, 0x6f11) < 0.012) {
            chunk.setBlock(x, height, z, BlockType.GRAVEL);
            if (height > 1) chunk.setBlock(x, height - 1, z, BlockType.GRAVEL);
          }
        }
        
        // Flowers
        if (blockBelow === biomeData.topBlock && biomeData.flowerFrequency > 0) {
          const wx = worldX + x;
          const wz = worldZ + z;
          const flowerRand = this.treeNoise.noise2D(wx * 2 + 500, wz * 2 + 500);
          
          if (flowerRand > 1 - biomeData.flowerFrequency) {
            // Would place flower (tall grass, poppy, etc.)
          }
        }
      }
    }
  }
  
  /** Generate villages in suitable biomes (plains, savanna, desert, taiga). */
  private generateVillages(chunk: Chunk): void {
    const biome = chunk.getBiome(0, 0);
    // Only generate villages in flat-ish land biomes.
    const villageBiomes = new Set([
      0, // PLAINS
      2, // TAIGA
      4, // DESERT
      5, // SAVANNA
    ]);
    if (!villageBiomes.has(biome)) return;
    
    const worldX = chunk.position.x * CHUNK_SIZE;
    const worldZ = chunk.position.z * CHUNK_SIZE;
    
    // Deterministic village placement: one village per ~10 chunks.
    const cellX = Math.floor(worldX / (CHUNK_SIZE * 10));
    const cellZ = Math.floor(worldZ / (CHUNK_SIZE * 10));
    const villageCenterX = cellX * CHUNK_SIZE * 10 + Math.floor(this.villageNoise.noise2D(cellX * 100, cellZ * 100) * CHUNK_SIZE * 8);
    const villageCenterZ = cellZ * CHUNK_SIZE * 10 + Math.floor(this.villageNoise.noise2D(cellX * 100 + 500, cellZ * 100 + 500) * CHUNK_SIZE * 8);
    
    const chunkMinX = worldX;
    const chunkMaxX = worldX + CHUNK_SIZE - 1;
    const chunkMinZ = worldZ;
    const chunkMaxZ = worldZ + CHUNK_SIZE - 1;
    
    // Only stamp the village if its centre is within this chunk's bounds.
    if (villageCenterX < chunkMinX || villageCenterX > chunkMaxX ||
        villageCenterZ < chunkMinZ || villageCenterZ > chunkMaxZ) {
      return;
    }
    
    // Sample ground level at the village centre.
    const groundY = chunk.getHeight(villageCenterX - worldX, villageCenterZ - worldZ);
    if (groundY < 50 || groundY > 150) return; // Too high or too low.
    
    const site = { x: villageCenterX, z: villageCenterZ, groundY };
    const layout = buildVillageLayout(site);
    const columns = groupLayoutByColumn(layout);
    
    const margin = VILLAGE_FLATTEN_MARGIN;
    for (const [colKey, blocks] of columns) {
      const [wxStr, wzStr] = colKey.split(',').map(Number);
      const localX = wxStr - worldX;
      const localZ = wzStr - worldZ;
      if (localX < -margin || localX >= CHUNK_SIZE + margin ||
          localZ < -margin || localZ >= CHUNK_SIZE + margin) continue;
      
      // Flatten column to the site's groundY before stamping structures.
      for (let y = 0; y <= groundY + 10; y++) {
        const current = chunk.getBlock(localX, y, localZ);
        if (current !== BlockType.AIR && current !== BlockType.WATER) {
          chunk.setBlock(localX, y, localZ, BlockType.AIR);
        }
      }
      
      // Stamp each block in the column, sorted bottom-to-top.
      blocks.sort((a, b) => a.y - b.y);
      for (const block of blocks) {
        const lx = block.x - worldX;
        const lz = block.z - worldZ;
        if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE && block.y < CHUNK_HEIGHT) {
          chunk.setBlock(lx, block.y, lz, block.type);
        }
      }
    }
  }
  
  /** Generate a tree */
  private generateTree(chunk: Chunk, x: number, y: number, z: number, biomeData: BiomeData): void {
    const wx = chunk.position.x * CHUNK_SIZE + x;
    const wz = chunk.position.z * CHUNK_SIZE + z;
    const rand = new Random(this.seed + wx * 1000 + wz);
    const height = rand.nextRange(4, 7);
    
    // Trunk
    for (let i = 0; i < height; i++) {
      if (y + i < CHUNK_HEIGHT) {
        chunk.setBlock(x, y + i, z, BlockType.WOOD_LOG);
      }
    }
    
    // Leaves
    const leafStart = y + height - 3;
    for (let ly = leafStart; ly < y + height + 2; ly++) {
      const radius = ly >= y + height ? 1 : 2;
      for (let lx = -radius; lx <= radius; lx++) {
        for (let lz = -radius; lz <= radius; lz++) {
          if (lx * lx + lz * lz <= radius * radius + 0.5) {
            const bx = x + lx;
            const bz = z + lz;
            if (bx >= 0 && bx < CHUNK_SIZE && bz >= 0 && bz < CHUNK_SIZE && ly < CHUNK_HEIGHT) {
              const current = chunk.getBlock(bx, ly, bz);
              if (current === BlockType.AIR) {
                chunk.setBlock(bx, ly, bz, BlockType.LEAVES);
              }
            }
          }
        }
      }
    }
  }
  
  /** Get spawn position */
  getSpawnPosition(): Vec3 {
    // Cache candidates so a spawn search never regenerates the same chunk per column.
    const candidates = new Map<string, Chunk>();
    const chunkFor = (pos: ChunkPos): Chunk => {
      const key = chunkKey(pos);
      let chunk = candidates.get(key);
      if (!chunk) {
        chunk = this.generateChunk(pos);
        candidates.set(key, chunk);
      }
      return chunk;
    };

    // Count logs once per candidate chunk so spawn always starts near wood.
    const woodCounts = new Map<string, number>();
    const woodInChunk = (chunk: Chunk): number => {
      const key = chunkKey(chunk.position);
      let count = woodCounts.get(key);
      if (count === undefined) {
        count = 0;
        for (const section of chunk.sections) {
          if (!section) continue;
          for (const block of section.blocks) {
            if (block === BlockType.WOOD_LOG) count++;
          }
        }
        woodCounts.set(key, count);
      }
      return count;
    };

    const isWaterBiome = (biome: BiomeType): boolean =>
      biome === BiomeType.OCEAN || biome === BiomeType.DEEP_OCEAN || biome === BiomeType.RIVER;

    // Find dry, open, above-sea-level ground near 0,0, preferring chunks with trees.
    let fallback: Vec3 | null = null;
    for (let radius = 0; radius < 64; radius++) {
      for (let x = -radius; x <= radius; x++) {
        for (let z = -radius; z <= radius; z++) {
          if (Math.abs(x) !== radius && Math.abs(z) !== radius) continue;
          if (isWaterBiome(this.getBiome(x, z))) continue; // cheap rejection before generating

          const chunk = chunkFor(worldToChunkPos(x, z));
          const local = worldToLocal(x, 0, z);
          const height = chunk.getHeight(local.x, local.z);
          if (height <= 63 || height > 110) continue;

          const ground = chunk.getBlock(local.x, height, local.z);
          if (ground === BlockType.AIR || ground === BlockType.WATER ||
              ground === BlockType.LEAVES || ground === BlockType.WOOD_LOG) continue;
          if (chunk.getBlock(local.x, height + 1, local.z) !== BlockType.AIR) continue;
          if (chunk.getBlock(local.x, height + 2, local.z) !== BlockType.AIR) continue;
          // The player is 0.6 blocks wide: a single empty column can still spawn
          // inside a neighbouring trunk or canopy and trigger collision ejection.
          if (local.x < 1 || local.x >= CHUNK_SIZE - 1 || local.z < 1 || local.z >= CHUNK_SIZE - 1) continue;
          let bodyClear = true;
          for (let dx = -1; dx <= 1 && bodyClear; dx++) {
            for (let dz = -1; dz <= 1 && bodyClear; dz++) {
              for (let dy = 1; dy <= 2; dy++) {
                if (chunk.getBlock(local.x + dx, height + dy, local.z + dz) !== BlockType.AIR) {
                  bodyClear = false;
                  break;
                }
              }
            }
          }
          if (!bodyClear) continue;

          const snowHeight = getSnowLayerHeight(ground, chunk.getBiome(local.x, local.z));
          const position = { x: x + 0.5, y: height + 1 + snowHeight, z: z + 0.5 };
          if (woodInChunk(chunk) >= 4) return position;
          if (!fallback) fallback = position;
        }
      }
    }
    return fallback ?? { x: 0.5, y: 80, z: 0.5 };
  }
}

/** Convert world coordinates to chunk position */
function worldToChunkPos(x: number, z: number): ChunkPos {
  return {
    x: Math.floor(x / CHUNK_SIZE),
    z: Math.floor(z / CHUNK_SIZE),
  };
}
