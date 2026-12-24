import * as THREE from 'three';
import { BlockType, CHUNK_SIZE, FaceDirection, Vec3, ChunkPos, FACE_DATA } from '../types';
import { Chunk, ChunkSection, SECTION_SIZE, chunkKey } from '../world/chunk';
import type { WorldManager } from '../world/world';
import { getBlockDefinition, isTransparentBlock, TEXTURES, BLOCK_DEFINITIONS } from '../world/blocks';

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
  public stats = { drawCalls: 0, triangles: 0, chunksRendered: 0, facesRendered: 0 };

  constructor(scene: THREE.Scene, camera: THREE.Camera, _renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.camera = camera;
    this.textureAtlas = this.generateTextureAtlas();
    this.materials = {
      solid: new THREE.MeshBasicMaterial({ map: this.textureAtlas, vertexColors: true, side: THREE.FrontSide }),
      cutout: new THREE.MeshBasicMaterial({ map: this.textureAtlas, vertexColors: true, side: THREE.DoubleSide }),
      translucent: new THREE.MeshBasicMaterial({ map: this.textureAtlas, vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.68, depthWrite: false }),
    };
    this.highlightMaterial = new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.9, depthWrite: false });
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
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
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
    if (type === BlockType.WATER || type === BlockType.GLASS) return 'translucent';
    if (type === BlockType.LEAVES) return 'cutout';
    // Decorations need dedicated models; never draw them as missing-texture cubes.
    return getBlockDefinition(type)?.solid ? 'solid' : null;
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

  private buildSection(chunk: Chunk, section: ChunkSection, world: WorldManager, category: RenderCategory): THREE.BufferGeometry | null {
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
    const baseY = section.y * SECTION_SIZE;
    const worldX = chunk.position.x * CHUNK_SIZE, worldZ = chunk.position.z * CHUNK_SIZE;
    section.forEachBlock((lx, ly, lz, type) => {
      if (this.categoryFor(type) !== category) return;
      const def = getBlockDefinition(type);
      if (!def) return;
      const x = worldX + lx, y = baseY + ly, z = worldZ + lz;
      for (let face = 0; face <= 5; face++) {
        if (!this.shouldRenderFace(world, x, y, z, type, face as FaceDirection)) continue;
        const data = FACE_DATA[face as FaceDirection], tile = this.textureFor(def, face as FaceDirection);
        const tx = tile % ATLAS_TILES, ty = Math.floor(tile / ATLAS_TILES), shade = FACE_SHADE[face], start = positions.length / 3;
        for (let i = 0; i < 4; i++) {
          positions.push(x + data.vertices[i * 3], y + data.vertices[i * 3 + 1], z + data.vertices[i * 3 + 2]);
          normals.push(data.normal[0], data.normal[1], data.normal[2]);
          const [u, v] = data.uvs[i];
          uvs.push((tx + u) / ATLAS_TILES, (ATLAS_TILES - 1 - ty + v) / ATLAS_TILES);
          const waterTint = type === BlockType.WATER ? 0.8 : 1;
          colors.push(shade * waterTint, shade * (type === BlockType.WATER ? 0.92 : 1), shade);
        }
        indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
      }
    });
    if (indices.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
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
    for (const material of Object.values(this.materials)) material.dispose();
    this.highlightMaterial.dispose();
    this.textureAtlas.dispose();
  }
  getTextureAtlas(): THREE.Texture | null { return this.textureAtlas; }
}
