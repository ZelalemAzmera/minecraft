import * as THREE from 'three';
import { BiomeType, BlockType, CHUNK_SIZE, CHUNK_HEIGHT, FaceDirection, Vec3, ChunkPos, FACE_DATA } from '../types';
import { Chunk, ChunkSection, SECTION_SIZE, chunkKey } from '../world/chunk';
import type { WorldManager } from '../world/world';
import { getBlockDefinition, isTransparentBlock, TEXTURES, BLOCK_DEFINITIONS } from '../world/blocks';
import { getSnowLayerHeight } from '../world/surfaces';
import { computeSectionLighting, lightBrightness, dayLightFactor, lightIndex } from '../world/lighting';
import { LOCAL_MINECRAFT_TEXTURES } from './minecraftTextures';

const ATLAS_TILES = 16;
const TILE_SIZE = 16;
const FACE_SHADE = [1.0, 0.55, 0.8, 0.72, 0.65, 0.85];
const NEIGHBORS: Record<FaceDirection, [number, number, number]> = {
  [FaceDirection.TOP]: [0, 1, 0], [FaceDirection.BOTTOM]: [0, -1, 0],
  [FaceDirection.NORTH]: [0, 0, -1], [FaceDirection.SOUTH]: [0, 0, 1],
  [FaceDirection.WEST]: [-1, 0, 0], [FaceDirection.EAST]: [1, 0, 0],
};

type RenderCategory = 'solid' | 'cutout' | 'translucent';
type SectionMeshes = Partial<Record<RenderCategory, THREE.Mesh>>;
const CATEGORIES: RenderCategory[] = ['solid', 'cutout', 'translucent'];
type MeshData = { positions: number[]; normals: number[]; uvs: number[]; colors: number[]; indices: number[] };

// Extra tiles hold original torch and snow details drawn into the atlas below.
const SPECIAL_TILES = [87, 88, 89, 90] as const;
const SNOW_LAYER_TILE = 89;
const GRASS_SNOW_SIDE_TILE = 90;

/** Independent meshes for every chunk section and render category. */
export class BlockRenderer {
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  /** Keys are "chunkX,chunkZ/sectionY". */
  private chunkMeshes = new Map<string, SectionMeshes>();
  private materials: Record<RenderCategory, THREE.MeshBasicMaterial>;
  private textureAtlas: THREE.CanvasTexture;
  private highlightMesh: THREE.LineSegments | null = null;
  private highlightMaterial: THREE.LineBasicMaterial;
  private placementPreview: THREE.Mesh | null = null;
  private placementOutline: THREE.LineSegments | null = null;
  private placementMaterial = new THREE.MeshBasicMaterial({ color: 0x9fe9c4, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  private placementLineMaterial = new THREE.LineBasicMaterial({ color: 0xc8ffe2, transparent: true, opacity: 0.85, depthWrite: false });
  public stats = { drawCalls: 0, triangles: 0, chunksRendered: 0, facesRendered: 0 };

  constructor(scene: THREE.Scene, camera: THREE.Camera, _renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.camera = camera;
    this.textureAtlas = this.generateTextureAtlas();
    if (import.meta.env.DEV) this.loadLocalMinecraftTextures();
    this.materials = {
      // Opaque terrain must stay in the opaque pass. Putting every stone/dirt
      // face in the transparent pass sorts whole chunk meshes by their centres
      // and produces visible gaps when adjacent chunks overlap in depth.
      solid: new THREE.MeshBasicMaterial({ map: this.textureAtlas, vertexColors: true, side: THREE.FrontSide, transparent: false, depthWrite: true, alphaTest: 0.08 }),
      // Alpha-tested foliage and sprites still write depth at their opaque texels;
      // their transparent texels are discarded without sorting the whole chunk.
      cutout: new THREE.MeshBasicMaterial({ map: this.textureAtlas, vertexColors: true, side: THREE.DoubleSide, transparent: false, depthWrite: true, alphaTest: 0.08 }),
      translucent: new THREE.MeshBasicMaterial({ map: this.textureAtlas, vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.68, depthWrite: false }),
    };
    this.highlightMaterial = new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.9, depthWrite: false });
  }

  /** Replace mapped fallback tiles with the first square frame from the local resource pack in dev mode. */
  private loadLocalMinecraftTextures(): void {
    const canvas = this.textureAtlas.image as HTMLCanvasElement;
    const context = canvas.getContext('2d');
    if (!context) return;

    for (const [rawTile, path] of Object.entries(LOCAL_MINECRAFT_TEXTURES)) {
      const tile = Number(rawTile);
      const image = new Image();
      image.onload = () => {
        const x = (tile % ATLAS_TILES) * TILE_SIZE;
        const y = Math.floor(tile / ATLAS_TILES) * TILE_SIZE;
        context.clearRect(x, y, TILE_SIZE, TILE_SIZE);
        context.imageSmoothingEnabled = false;
        const frameSize = Math.min(image.naturalWidth, image.naturalHeight);
        context.drawImage(image, 0, 0, frameSize, frameSize, x, y, TILE_SIZE, TILE_SIZE);
        this.textureAtlas.needsUpdate = true;
      };
      image.src = `/local-minecraft-textures/${path}.png`;
    }
  }

  private generateTextureAtlas(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS_TILES * TILE_SIZE;
    canvas.height = ATLAS_TILES * TILE_SIZE;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#6b6b6b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const drawn = new Set<number>();
    for (const [type, def] of BLOCK_DEFINITIONS) {
      if (type === BlockType.AIR) continue;
      const faces: Array<[number, 'top' | 'bottom' | 'side']> = [[def.textureTop, 'top'], [def.textureBottom, 'bottom'], [def.textureSide, 'side']];
      for (const [index, face] of faces) {
        if (drawn.has(index)) continue;
        drawn.add(index);
        this.drawTile(ctx, index, type, face);
      }
    }
    this.drawSpecialTiles(ctx);
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  /** Draw the small, original atlas tiles used by torches and winter terrain. */
  private drawSpecialTiles(ctx: CanvasRenderingContext2D): void {
    for (const tile of SPECIAL_TILES) {
      const ox = (tile % ATLAS_TILES) * TILE_SIZE;
      const oy = Math.floor(tile / ATLAS_TILES) * TILE_SIZE;
      if (tile === 87 || tile === 88) {
        const core = tile === 87 ? '#f7c94b' : '#e95d53';
        ctx.fillStyle = '#45372a'; ctx.fillRect(ox + 6, oy + 5, 4, 9);
        ctx.fillStyle = core; ctx.fillRect(ox + 5, oy + 2, 6, 6);
        ctx.fillStyle = '#fff0a2'; ctx.fillRect(ox + 7, oy + 3, 2, 2);
      } else if (tile === 89) {
        ctx.fillStyle = '#e9f1f1'; ctx.fillRect(ox, oy, TILE_SIZE, TILE_SIZE);
        for (let x = 1; x < TILE_SIZE; x += 4) { ctx.fillStyle = '#c9d8dc'; ctx.fillRect(ox + x, oy + ((x * 3) % 11), 1, 1); }
      } else {
        ctx.fillStyle = '#7c653f'; ctx.fillRect(ox, oy, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = '#e9f1f1'; ctx.fillRect(ox, oy, TILE_SIZE, 4);
        for (let x = 1; x < TILE_SIZE; x += 4) { ctx.fillStyle = '#e9f1f1'; ctx.fillRect(ox + x, oy + 4, 1, (x % 3) + 1); }
      }
    }
  }

  private drawTile(ctx: CanvasRenderingContext2D, index: number, type: BlockType, face: 'top' | 'bottom' | 'side'): void {
    const ox = (index % ATLAS_TILES) * TILE_SIZE;
    const oy = Math.floor(index / ATLAS_TILES) * TILE_SIZE;
    const colors: Partial<Record<BlockType, string>> = {
      [BlockType.GRASS]: face === 'top' ? '#63a844' : face === 'bottom' ? '#87603e' : '#7c653f',
      [BlockType.DIRT]: '#87603e', [BlockType.STONE]: '#808080', [BlockType.COBBLESTONE]: '#707070',
      [BlockType.WOOD_PLANKS]: '#b88b50', [BlockType.WOOD_LOG]: face === 'side' ? '#76502d' : '#a47a46',
      [BlockType.LEAVES]: '#347b2c', [BlockType.SAND]: '#d9ca8a', [BlockType.WATER]: '#377dcc',
      [BlockType.BEDROCK]: '#292929', [BlockType.COAL_ORE]: '#696969', [BlockType.IRON_ORE]: '#847d73',
      [BlockType.GOLD_ORE]: '#817d68', [BlockType.DIAMOND_ORE]: '#6c8585', [BlockType.REDSTONE_ORE]: '#806868',
      [BlockType.CRAFTING_TABLE]: '#9a6938', [BlockType.FURNACE]: '#77736d', [BlockType.CHEST]: '#a76a27',
      [BlockType.TORCH]: '#e6a92e', [BlockType.GLASS]: '#b8d9df', [BlockType.GLOWSTONE]: '#d7b85c',
      [BlockType.TNT]: '#b94135', [BlockType.OBSIDIAN]: '#251b36', [BlockType.NETHERRACK]: '#763c3c',
      [BlockType.SOUL_SAND]: '#665044', [BlockType.QUARTZ_BLOCK]: '#ded8cc', [BlockType.END_STONE]: '#d4d19a',
      [BlockType.LAVA]: '#e85d1a', [BlockType.NETHER_PORTAL]: '#7a1fb8', [BlockType.GRAVEL]: '#7d7a75',
      [BlockType.STONE_BRICKS]: '#7a7a72', [BlockType.NETHER_BRICKS]: '#2e1a1a',
      [BlockType.END_PORTAL]: '#150a24', [BlockType.END_PORTAL_FRAME]: '#3a5a4a',
      [BlockType.END_STONE_BRICKS]: '#d8d0a8',
      [BlockType.BED]: '#a83232',
      [BlockType.OAK_DOOR]: '#7a5230',
    };
    ctx.fillStyle = colors[type] || `hsl(${(type * 47) % 360}, 28%, 48%)`;
    ctx.fillRect(ox, oy, TILE_SIZE, TILE_SIZE);
    for (let py = 0; py < TILE_SIZE; py++) {
      for (let px = 0; px < TILE_SIZE; px++) {
        const n = ((px * 17 + py * 31 + index * 13 + type * 7) % 19) - 9;
        if (n === 0 || n === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(ox + px, oy + py, 1, 1);
        } else if (n === -1) {
          ctx.fillStyle = 'rgba(0,0,0,0.09)'; ctx.fillRect(ox + px, oy + py, 1, 1);
        }
      }
    }
    if (type === BlockType.GRASS && face === 'side') {
      ctx.fillStyle = '#63a844'; ctx.fillRect(ox, oy, TILE_SIZE, 4);
      for (let x = 0; x < TILE_SIZE; x += 3) ctx.fillRect(ox + x, oy + 4, 1, (x % 4) + 1);
    }
    if (type === BlockType.WOOD_PLANKS) {
      ctx.strokeStyle = '#76542f';
      for (let y = 4; y < TILE_SIZE; y += 4) { ctx.beginPath(); ctx.moveTo(ox, oy + y); ctx.lineTo(ox + TILE_SIZE, oy + y); ctx.stroke(); }
    }
    if (type === BlockType.WOOD_LOG && face === 'side') {
      ctx.fillStyle = 'rgba(35,18,7,0.25)';
      for (let x = 2; x < TILE_SIZE; x += 5) ctx.fillRect(ox + x, oy, 2, TILE_SIZE);
    }
    const oreColors: Partial<Record<BlockType, string>> = {
      [BlockType.COAL_ORE]: '#202020', [BlockType.IRON_ORE]: '#c59a78', [BlockType.GOLD_ORE]: '#e6c33c',
      [BlockType.DIAMOND_ORE]: '#45d5d5', [BlockType.REDSTONE_ORE]: '#d52f2f',
    };
    const ore = oreColors[type];
    if (ore) {
      ctx.fillStyle = ore;
      for (const [x, y] of [[2, 3], [9, 2], [5, 7], [11, 10], [3, 12], [8, 13]]) ctx.fillRect(ox + x, oy + y, 3, 3);
    }
    if (type === BlockType.TNT) {
      ctx.fillStyle = '#f0e5d5'; ctx.fillRect(ox, oy + 5, TILE_SIZE, 6);
      ctx.fillStyle = '#222'; ctx.font = 'bold 7px monospace'; ctx.fillText('TNT', ox + 2, oy + 11);
    }
    if (type === BlockType.BED && face === 'top') {
      // White pillow at one end of the red bed top.
      ctx.fillStyle = '#e8e0d0'; ctx.fillRect(ox + 2, oy + 2, TILE_SIZE - 4, 5);
    }
    if (type === BlockType.OAK_DOOR) {
      // Two recessed panels + a small handle on the door-brown base.
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(ox + 2, oy + 2, TILE_SIZE - 4, 5);
      ctx.fillRect(ox + 2, oy + 9, TILE_SIZE - 4, 5);
      ctx.fillStyle = '#3a2a18';
      ctx.fillRect(ox + TILE_SIZE - 4, oy + 7, 2, 2);
    }
    if (type === BlockType.LADDER) {
      // Cutout tile: transparent background, two rails + rungs.
      ctx.clearRect(ox, oy, TILE_SIZE, TILE_SIZE);
      ctx.fillStyle = '#8a5a2b';
      ctx.fillRect(ox + 2, oy, 2, TILE_SIZE);
      ctx.fillRect(ox + TILE_SIZE - 4, oy, 2, TILE_SIZE);
      for (let y = 2; y < TILE_SIZE; y += 5) {
        ctx.fillRect(ox + 2, oy + y, TILE_SIZE - 4, 2);
      }
    }
    if (type === BlockType.GLASS) { ctx.strokeStyle = '#e5f4f6'; ctx.strokeRect(ox + 0.5, oy + 0.5, TILE_SIZE - 1, TILE_SIZE - 1); }
  }

  private textureFor(def: ReturnType<typeof getBlockDefinition>, face: FaceDirection): number {
    if (!def) return TEXTURES.MISSING;
    if (face === FaceDirection.TOP) return def.textureTop;
    if (face === FaceDirection.BOTTOM) return def.textureBottom;
    return def.textureSide;
  }

  private categoryFor(type: BlockType): RenderCategory | null {
    if (type === BlockType.AIR) return null;
    if (type === BlockType.WATER || type === BlockType.GLASS || type === BlockType.END_PORTAL || type === BlockType.NETHER_PORTAL) return 'translucent';
    if (type === BlockType.LEAVES || this.isDecorativeBlock(type)) return 'cutout';
    // Lava is non-colliding but still occupies a textured volume.
    if (type === BlockType.LAVA) return 'solid';
    return getBlockDefinition(type)?.solid ? 'solid' : null;
  }

  private isDecorativeBlock(type: BlockType): boolean {
    return type === BlockType.TORCH || type === BlockType.REDSTONE_TORCH ||
      type === BlockType.LADDER || // slice 1.5: thin wall panel with cutout alpha
      type === BlockType.REDSTONE_WIRE || type === BlockType.REPEATER || type === BlockType.COMPARATOR ||
      type === BlockType.RAIL || type === BlockType.POWERED_RAIL || type === BlockType.DETECTOR_RAIL ||
      type === BlockType.LEVER || type === BlockType.BUTTON || type === BlockType.PRESSURE_PLATE ||
      type === BlockType.PRESSURE_PLATE_WOOD || type === BlockType.TRIPWIRE_HOOK ||
      type === BlockType.TRIPWIRE || type === BlockType.STRING || type === BlockType.BREWING_STAND;
  }

  private appendFace(
    data: MeshData,
    x: number,
    y: number,
    z: number,
    min: [number, number, number],
    max: [number, number, number],
    tile: number,
    face: FaceDirection,
    uvRect: [number, number, number, number] = [0, 0, 1, 1],
  ): void {
    const faceData = FACE_DATA[face];
    const tx = tile % ATLAS_TILES, ty = Math.floor(tile / ATLAS_TILES);
    const shade = FACE_SHADE[face];
    const start = data.positions.length / 3;
    for (let i = 0; i < 4; i++) {
      const vx = faceData.vertices[i * 3], vy = faceData.vertices[i * 3 + 1], vz = faceData.vertices[i * 3 + 2];
      data.positions.push(x + min[0] + vx * (max[0] - min[0]), y + min[1] + vy * (max[1] - min[1]), z + min[2] + vz * (max[2] - min[2]));
      data.normals.push(...faceData.normal);
      const [u, v] = faceData.uvs[i];
      const u0 = uvRect[0] + u * (uvRect[2] - uvRect[0]);
      const v0 = uvRect[1] + v * (uvRect[3] - uvRect[1]);
      data.uvs.push((tx + u0) / ATLAS_TILES, (ATLAS_TILES - 1 - ty + v0) / ATLAS_TILES);
      data.colors.push(shade, shade, shade);
    }
    data.indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
  }

  private appendCuboid(data: MeshData, x: number, y: number, z: number, min: [number, number, number], max: [number, number, number], tile: number): void {
    for (let face = 0; face <= 5; face++) this.appendFace(data, x, y, z, min, max, tile, face as FaceDirection);
  }

  /** Bake a thin snow layer over an exposed terrain block top. */
  private appendSnowLayer(data: MeshData, world: WorldManager, x: number, y: number, z: number, height: number): void {
    const min: [number, number, number] = [0, 1, 0];
    const max: [number, number, number] = [1, 1 + height, 1];
    this.appendFace(data, x, y, z, min, max, SNOW_LAYER_TILE, FaceDirection.TOP);

    // The block model's four side UVs select the bottom two pixels of snow.png.
    const sideUV: [number, number, number, number] = [0, 0, 1, height];
    for (const face of [FaceDirection.NORTH, FaceDirection.SOUTH, FaceDirection.WEST, FaceDirection.EAST]) {
      const [dx, , dz] = NEIGHBORS[face];
      const sameLevel = world.getBlock(x + dx, y, z + dz);
      const aboveNeighbor = world.getBlock(x + dx, y + 1, z + dz);
      if ((sameLevel !== BlockType.AIR && !isTransparentBlock(sameLevel)) ||
          (aboveNeighbor !== BlockType.AIR && !isTransparentBlock(aboveNeighbor))) continue;
      this.appendFace(data, x, y, z, min, max, SNOW_LAYER_TILE, face, sideUV);
    }
  }

  private appendSpecialBlock(data: MeshData, type: BlockType, x: number, y: number, z: number, tile: number, world?: WorldManager): boolean {
    if (type === BlockType.TORCH || type === BlockType.REDSTONE_TORCH) {
      const sprite = type === BlockType.TORCH ? 87 : 88;
      this.appendFace(data, x, y, z, [0.29, 0.08, 0.5], [0.71, 0.92, 0.5], sprite, FaceDirection.NORTH);
      this.appendFace(data, x, y, z, [0.5, 0.08, 0.29], [0.5, 0.92, 0.71], sprite, FaceDirection.WEST);
      return true;
    }
    if (type === BlockType.NETHER_PORTAL) {
      // There is no axis state in this clone, so cross two vertical textured quads.
      this.appendFace(data, x, y, z, [0, 0, 0.5], [1, 1, 0.5], tile, FaceDirection.NORTH);
      this.appendFace(data, x, y, z, [0.5, 0, 0], [0.5, 1, 1], tile, FaceDirection.WEST);
      return true;
    }
    if (type === BlockType.END_PORTAL) {
      this.appendFace(data, x, y, z, [0, 0.01, 0], [1, 0.01, 1], tile, FaceDirection.TOP);
      return true;
    }
    if (type === BlockType.BREWING_STAND) {
      this.appendCuboid(data, x, y, z, [0.18, 0.03, 0.18], [0.82, 0.11, 0.82], tile);
      this.appendCuboid(data, x, y, z, [0.45, 0.1, 0.45], [0.55, 0.8, 0.55], tile);
      this.appendCuboid(data, x, y, z, [0.1, 0.72, 0.1], [0.9, 0.79, 0.18], tile);
      this.appendCuboid(data, x, y, z, [0.1, 0.72, 0.82], [0.9, 0.79, 0.9], tile);
      return true;
    }
    if (type === BlockType.PRESSURE_PLATE || type === BlockType.PRESSURE_PLATE_WOOD) {
      this.appendCuboid(data, x, y, z, [0.06, 0.015, 0.06], [0.94, 0.075, 0.94], tile);
      return true;
    }
    if (type === BlockType.BUTTON) {
      this.appendCuboid(data, x, y, z, [0.36, 0.38, 0.36], [0.64, 0.5, 0.64], tile);
      return true;
    }
    if (type === BlockType.LEVER) {
      this.appendCuboid(data, x, y, z, [0.3, 0.02, 0.3], [0.7, 0.1, 0.7], tile);
      this.appendCuboid(data, x, y, z, [0.46, 0.1, 0.46], [0.54, 0.72, 0.54], tile);
      return true;
    }
    // Rails, redstone, tripwire and string use the transparent vanilla top sprites.
    if (type === BlockType.REDSTONE_WIRE || type === BlockType.REPEATER || type === BlockType.COMPARATOR ||
        type === BlockType.RAIL || type === BlockType.POWERED_RAIL || type === BlockType.DETECTOR_RAIL ||
        type === BlockType.TRIPWIRE_HOOK || type === BlockType.TRIPWIRE || type === BlockType.STRING) {
      this.appendFace(data, x, y, z, [0, 0.02, 0], [1, 0.02, 1], tile, FaceDirection.TOP);
      return true;
    }
    if (type === BlockType.LADDER) {
      // Thin panel against the wall side stored in blockStates (facing:
      // 0=N/-Z, 1=S/+Z, 2=W/-X, 3=E/+X). Closed doors below reuse the plain
      // cube path; only the open state needs special geometry.
      const facing = Number(world?.getBlockState(x, y, z)?.facing ?? 0);
      if (facing === 1) this.appendCuboid(data, x, y, z, [0.06, 0, 0.88], [0.94, 1, 0.98], tile);
      else if (facing === 2) this.appendCuboid(data, x, y, z, [0.02, 0, 0.06], [0.12, 1, 0.94], tile);
      else if (facing === 3) this.appendCuboid(data, x, y, z, [0.88, 0, 0.06], [0.98, 1, 0.94], tile);
      else this.appendCuboid(data, x, y, z, [0.06, 0, 0.02], [0.94, 1, 0.12], tile);
      return true;
    }
    if (type === BlockType.OAK_DOOR && world?.getBlockState(x, y, z)?.open === true) {
      // Open door: thin panel folded against one vertical edge of the cell.
      const facing = Number(world?.getBlockState(x, y, z)?.facing ?? 0);
      if (facing === 2 || facing === 3) this.appendCuboid(data, x, y, z, [0.08, 0, 0.02], [0.92, 1, 0.14], tile);
      else this.appendCuboid(data, x, y, z, [0.02, 0, 0.08], [0.14, 1, 0.92], tile);
      return true;
    }
    return false;
  }

  private shouldRenderFace(world: WorldManager, x: number, y: number, z: number, type: BlockType, face: FaceDirection): boolean {
    if (!this.categoryFor(type)) return false;
    const [dx, dy, dz] = NEIGHBORS[face];
    const neighbor = world.getBlock(x + dx, y + dy, z + dz);
    if (neighbor === BlockType.AIR) return true;
    if (neighbor === type && isTransparentBlock(type)) return false;
    if (type === BlockType.WATER) return neighbor !== BlockType.WATER && isTransparentBlock(neighbor);
    return isTransparentBlock(neighbor) && neighbor !== type;
  }

  /**
   * Lazily compute (and cache) this section's sky/block light. Sky access is
   * resolved against the live world; the result is stored on the section and
   * reused across the three category mesh passes until a block change flags it
   * dirty (ChunkSection.setBlock).
   */
  private ensureSectionLighting(chunk: Chunk, section: ChunkSection, world: WorldManager): void {
    if (!section.lightDirty && section.blockLight && section.skyLight) return;
    const baseX = chunk.position.x * CHUNK_SIZE;
    const baseZ = chunk.position.z * CHUNK_SIZE;
    const baseY = section.y * SECTION_SIZE;
    const S = SECTION_SIZE;
    const isOpaque = (type: BlockType): boolean => {
      const d = getBlockDefinition(type);
      return !!d && d.solid && !d.transparent;
    };
    const hasSkyAccess = (lx: number, lz: number): boolean => {
      // Cheap early-out: an opaque top layer admits no sky light into the
      // section, so covered (underground) columns skip the world scan entirely.
      if (isOpaque(section.getBlock(lx, S - 1, lz))) return false;
      const ax = baseX + lx, az = baseZ + lz;
      for (let y = baseY + S; y < CHUNK_HEIGHT; y++) {
        if (isOpaque(world.getBlock(ax, y, az))) return false;
      }
      return true;
    };
    const result = computeSectionLighting({
      getBlock: (x, y, z) => section.getBlock(x, y, z),
      isOpaque,
      luminosity: (type) => getBlockDefinition(type)?.luminosity ?? 0,
      hasSkyAccess,
    });
    section.blockLight = result.blockLight;
    section.skyLight = result.skyLight;
    section.lightDirty = false;
  }

  private buildSection(chunk: Chunk, section: ChunkSection, world: WorldManager, category: RenderCategory): THREE.BufferGeometry | null {
    const data: MeshData = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
    const baseY = section.y * SECTION_SIZE;
    const worldX = chunk.position.x * CHUNK_SIZE, worldZ = chunk.position.z * CHUNK_SIZE;
    this.ensureSectionLighting(chunk, section, world);
    const dayFactor = dayLightFactor(world.getTimeOfDay());
    const lightBlock = section.blockLight!;
    const lightSky = section.skyLight!;
    section.forEachBlock((lx, ly, lz, type) => {
      if (this.categoryFor(type) !== category) return;
      const def = getBlockDefinition(type);
      if (!def) return;
      const x = worldX + lx, y = baseY + ly, z = worldZ + lz;
      if (this.appendSpecialBlock(data, type, x, y, z, def.textureTop, world)) return;
      for (let face = 0; face <= 5; face++) {
        if (!this.shouldRenderFace(world, x, y, z, type, face as FaceDirection)) continue;
        const faceData = FACE_DATA[face as FaceDirection];
        const direction = face as FaceDirection;
        const biome = chunk.getBiome(lx, lz);
        const snowyBiome = biome === BiomeType.SNOWY_TUNDRA || biome === BiomeType.SNOWY_TAIGA;
        let tile = this.textureFor(def, direction);
        if (snowyBiome && type === BlockType.GRASS && direction !== FaceDirection.TOP && direction !== FaceDirection.BOTTOM) {
          tile = GRASS_SNOW_SIDE_TILE;
        }
        // Slice 1.7 lighting: darken faces by the block's combined light
        // (sky light scaled by time of day, vs block light), with an ambient
        // floor so unlit geometry stays faintly visible.
        const li = lightIndex(lx, ly, lz);
        const lightLevel = Math.max(lightSky[li] * dayFactor, lightBlock[li]);
        const shade = FACE_SHADE[face] * lightBrightness(lightLevel);
        const start = data.positions.length / 3;
        const tx = tile % ATLAS_TILES, ty = Math.floor(tile / ATLAS_TILES);
        for (let i = 0; i < 4; i++) {
          data.positions.push(x + faceData.vertices[i * 3], y + faceData.vertices[i * 3 + 1], z + faceData.vertices[i * 3 + 2]);
          data.normals.push(faceData.normal[0], faceData.normal[1], faceData.normal[2]);
          const [u, v] = faceData.uvs[i];
          data.uvs.push((tx + u) / ATLAS_TILES, (ATLAS_TILES - 1 - ty + v) / ATLAS_TILES);
          const waterTint = type === BlockType.WATER ? 0.8 : 1;
          data.colors.push(shade * waterTint, shade * (type === BlockType.WATER ? 0.92 : 1), shade);
        }
        data.indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
        if (direction === FaceDirection.TOP) {
          const snowHeight = getSnowLayerHeight(type, biome);
          if (snowHeight > 0 && snowHeight <= 0.125) {
            this.appendSnowLayer(data, world, x, y, z, snowHeight);
          }
        }
      }
    });
    if (data.indices.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3));
    geometry.setIndex(data.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  updateChunk(chunk: Chunk, world: WorldManager): void {
    const baseKey = chunkKey(chunk.position), active = new Set<string>(), sections = chunk.getNonEmptySections();
    const anySectionDirty = sections.some(section => section.meshDirty);
    const rebuildAll = chunk.dirty && !anySectionDirty;
    for (const section of sections) {
      const key = `${baseKey}/${section.y}`;
      active.add(key);
      if (!rebuildAll && !section.meshDirty && this.chunkMeshes.has(key)) continue;
      const previous = this.chunkMeshes.get(key) ?? {};
      for (const category of CATEGORIES) {
        const old = previous[category];
        if (old) { this.scene.remove(old); old.geometry.dispose(); delete previous[category]; }
        const geometry = this.buildSection(chunk, section, world, category);
        if (geometry) {
          const mesh = new THREE.Mesh(geometry, this.materials[category]);
          mesh.name = `chunk_${baseKey}_section_${section.y}_${category}`;
          mesh.userData.sectionY = section.y;
          mesh.userData.chunkKey = baseKey;
          mesh.frustumCulled = true;
          if (category === 'translucent') mesh.renderOrder = 1;
          this.scene.add(mesh);
          previous[category] = mesh;
        }
      }
      this.chunkMeshes.set(key, previous);
    }
    for (const [key, meshes] of Array.from(this.chunkMeshes)) {
      if (key.startsWith(`${baseKey}/`) && !active.has(key)) this.disposeSection(key, meshes);
    }
  }

  render(_elapsedTime: number = 0): void {
    this.stats.drawCalls = 0; this.stats.triangles = 0; this.stats.facesRendered = 0;
    const chunks = new Set<string>();
    for (const [key, pair] of this.chunkMeshes) {
      chunks.add(key.split('/')[0]);
      for (const category of CATEGORIES) {
        const mesh = pair[category], index = mesh?.geometry.getIndex();
        if (!index) continue;
        this.stats.drawCalls++;
        this.stats.triangles += index.count / 3;
        this.stats.facesRendered += index.count / 6;
      }
    }
    this.stats.chunksRendered = chunks.size;
  }

  showHighlight(position: Vec3, _face: FaceDirection): void {
    if (!this.highlightMesh) {
      this.highlightMesh = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), this.highlightMaterial);
      this.highlightMesh.renderOrder = 2;
      this.scene.add(this.highlightMesh);
    }
    this.highlightMesh.position.set(position.x + 0.5, position.y + 0.5, position.z + 0.5);
    this.highlightMesh.visible = true;
  }
  hideHighlight(): void { if (this.highlightMesh) this.highlightMesh.visible = false; }

  /** Show a translucent cube at the currently valid block placement position. */
  showPlacementPreview(position: Vec3): void {
    if (!this.placementPreview) {
      const geometry = new THREE.BoxGeometry(0.96, 0.96, 0.96);
      this.placementPreview = new THREE.Mesh(geometry, this.placementMaterial);
      this.placementPreview.renderOrder = 3;
      this.placementOutline = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), this.placementLineMaterial);
      this.placementOutline.renderOrder = 4;
      this.scene.add(this.placementPreview, this.placementOutline);
    }
    const x = position.x + 0.5, y = position.y + 0.5, z = position.z + 0.5;
    this.placementPreview.position.set(x, y, z);
    this.placementOutline!.position.set(x, y, z);
    this.placementPreview.visible = true;
    this.placementOutline!.visible = true;
  }

  hidePlacementPreview(): void {
    if (this.placementPreview) this.placementPreview.visible = false;
    if (this.placementOutline) this.placementOutline.visible = false;
  }

  private disposeSection(key: string, meshes: SectionMeshes): void {
    for (const category of CATEGORIES) {
      const mesh = meshes[category];
      if (mesh) { this.scene.remove(mesh); mesh.geometry.dispose(); }
    }
    this.chunkMeshes.delete(key);
  }
  removeChunk(chunkPos: ChunkPos): void {
    const prefix = `${chunkKey(chunkPos)}/`;
    for (const [key, meshes] of Array.from(this.chunkMeshes)) if (key.startsWith(prefix)) this.disposeSection(key, meshes);
  }
  dispose(): void {
    for (const [key, meshes] of Array.from(this.chunkMeshes)) this.disposeSection(key, meshes);
    if (this.highlightMesh) { this.scene.remove(this.highlightMesh); this.highlightMesh.geometry.dispose(); this.highlightMesh = null; }
    if (this.placementPreview) { this.scene.remove(this.placementPreview); this.placementPreview.geometry.dispose(); this.placementPreview = null; }
    if (this.placementOutline) { this.scene.remove(this.placementOutline); this.placementOutline.geometry.dispose(); this.placementOutline = null; }
    for (const material of Object.values(this.materials)) material.dispose();
    this.highlightMaterial.dispose();
    this.placementMaterial.dispose();
    this.placementLineMaterial.dispose();
    this.textureAtlas.dispose();
  }
  getTextureAtlas(): THREE.Texture | null { return this.textureAtlas; }
}
