import * as THREE from 'three';
import { BlockType, CHUNK_SIZE, FaceDirection, Vec3, ChunkPos, FACE_DATA } from '../types';
import { Chunk, ChunkSection, SECTION_SIZE, chunkKey } from '../world/chunk';
import { getBlockDefinition, isTransparentBlock, TEXTURES, BLOCK_DEFINITIONS } from '../world/blocks';

const ATLAS_TILES = 16;
const TILE_SIZE = 16;
const FACE_SHADE = [1.0, 0.55, 0.8, 0.72, 0.65, 0.85];
const NEIGHBORS: Record<FaceDirection, [number, number, number]> = {
  [FaceDirection.TOP]: [0, 1, 0],
  [FaceDirection.BOTTOM]: [0, -1, 0],
  [FaceDirection.NORTH]: [0, 0, -1],
  [FaceDirection.SOUTH]: [0, 0, 1],
  [FaceDirection.WEST]: [-1, 0, 0],
  [FaceDirection.EAST]: [1, 0, 0],
};

interface SectionMeshes {
  solid: THREE.Mesh | null;
  water: THREE.Mesh | null;
}

/** Builds one reliable mesh per chunk section. No shared instanced attributes. */
export class BlockRenderer {
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private chunkMeshes = new Map<string, SectionMeshes>();
  private blockMaterial: THREE.MeshBasicMaterial;
  private waterMaterial: THREE.MeshBasicMaterial;
  private textureAtlas: THREE.CanvasTexture;
  private highlightMesh: THREE.Mesh | null = null;
  private highlightMaterial: THREE.MeshBasicMaterial;

  public stats = { drawCalls: 0, triangles: 0, chunksRendered: 0, facesRendered: 0 };

  constructor(scene: THREE.Scene, camera: THREE.Camera, _renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.camera = camera;
    this.textureAtlas = this.generateTextureAtlas();
    this.blockMaterial = new THREE.MeshBasicMaterial({
      map: this.textureAtlas,
      vertexColors: true,
      side: THREE.FrontSide,
    });
    this.waterMaterial = new THREE.MeshBasicMaterial({
      map: this.textureAtlas,
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    this.highlightMaterial = new THREE.MeshBasicMaterial({
      color: 0x111111,
      wireframe: true,
      transparent: true,
      opacity: 0.8,
      depthTest: true,
      depthWrite: false,
    });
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
      const faces: Array<[number, 'top' | 'bottom' | 'side']> = [
        [def.textureTop, 'top'],
        [def.textureBottom, 'bottom'],
        [def.textureSide, 'side'],
      ];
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
    };
    let base = colors[type];
    if (!base) {
      const hue = (type * 47) % 360;
      base = `hsl(${hue}, 28%, 48%)`;
    }
    ctx.fillStyle = base;
    ctx.fillRect(ox, oy, TILE_SIZE, TILE_SIZE);

    // Deterministic speckles keep the world readable without external assets.
    for (let py = 0; py < TILE_SIZE; py++) {
      for (let px = 0; px < TILE_SIZE; px++) {
        const n = ((px * 17 + py * 31 + index * 13 + type * 7) % 19) - 9;
        if (n === 0 || n === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.07)';
          ctx.fillRect(ox + px, oy + py, 1, 1);
        } else if (n === -1) {
          ctx.fillStyle = 'rgba(0,0,0,0.09)';
          ctx.fillRect(ox + px, oy + py, 1, 1);
        }
      }
    }

    if (type === BlockType.GRASS && face === 'side') {
      ctx.fillStyle = '#63a844';
      ctx.fillRect(ox, oy, TILE_SIZE, 4);
      for (let x = 0; x < TILE_SIZE; x += 3) ctx.fillRect(ox + x, oy + 4, 1, (x % 4) + 1);
    }
    if (type === BlockType.WOOD_PLANKS) {
      ctx.strokeStyle = '#76542f';
      for (let y = 4; y < TILE_SIZE; y += 4) {
        ctx.beginPath(); ctx.moveTo(ox, oy + y); ctx.lineTo(ox + TILE_SIZE, oy + y); ctx.stroke();
      }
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
      const spots = [[2, 3], [9, 2], [5, 7], [11, 10], [3, 12], [8, 13]];
      for (const [x, y] of spots) ctx.fillRect(ox + x, oy + y, 3, 3);
    }
    if (type === BlockType.TNT) {
      ctx.fillStyle = '#f0e5d5'; ctx.fillRect(ox, oy + 5, TILE_SIZE, 6);
      ctx.fillStyle = '#222'; ctx.font = 'bold 7px monospace'; ctx.fillText('TNT', ox + 2, oy + 11);
    }
    if (type === BlockType.GLASS) {
      ctx.strokeStyle = '#e5f4f6'; ctx.strokeRect(ox + 0.5, oy + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
    }
  }

  private textureFor(def: ReturnType<typeof getBlockDefinition>, face: FaceDirection): number {
    if (!def) return TEXTURES.MISSING;
    if (face === FaceDirection.TOP) return def.textureTop;
    if (face === FaceDirection.BOTTOM) return def.textureBottom;
    return def.textureSide;
  }

  private shouldRenderFace(chunk: Chunk, x: number, y: number, z: number, type: BlockType, face: FaceDirection): boolean {
    const def = getBlockDefinition(type);
    if (!def || !def.solid || type === BlockType.AIR) return false;
    const [dx, dy, dz] = NEIGHBORS[face];
    const neighbor = chunk.getBlock(x + dx, y + dy, z + dz);
    if (neighbor === BlockType.AIR) return true;
    if (type === BlockType.WATER) return neighbor !== BlockType.WATER && isTransparentBlock(neighbor);
    return isTransparentBlock(neighbor) && neighbor !== type;
  }

  private buildSection(chunk: Chunk, section: ChunkSection, water: boolean): THREE.BufferGeometry | null {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const baseY = section.y * SECTION_SIZE;
    const worldX = chunk.position.x * CHUNK_SIZE;
    const worldZ = chunk.position.z * CHUNK_SIZE;

    section.forEachBlock((lx, ly, lz, type) => {
      if ((type === BlockType.WATER) !== water) return;
      const def = getBlockDefinition(type);
      if (!def) return;
      const x = worldX + lx, y = baseY + ly, z = worldZ + lz;
      for (let face = 0; face <= 5; face++) {
        if (!this.shouldRenderFace(chunk, lx, y, lz, type, face as FaceDirection)) continue;
        const data = FACE_DATA[face as FaceDirection];
        const tile = this.textureFor(def, face as FaceDirection);
        const tx = tile % ATLAS_TILES;
        const ty = Math.floor(tile / ATLAS_TILES);
        const shade = FACE_SHADE[face];
        const start = positions.length / 3;
        for (let i = 0; i < 4; i++) {
          positions.push(x + data.vertices[i * 3], y + data.vertices[i * 3 + 1], z + data.vertices[i * 3 + 2]);
          normals.push(data.normal[0], data.normal[1], data.normal[2]);
          const [u, v] = data.uvs[i];
          // CanvasTexture is flipped vertically by Three.js; account for atlas row order.
          uvs.push((tx + u) / ATLAS_TILES, (ATLAS_TILES - 1 - ty + v) / ATLAS_TILES);
          const waterTint = water ? 0.8 : 1;
          colors.push(shade * waterTint, shade * (water ? 0.92 : 1), shade);
        }
        // FACE_DATA vertices are clockwise from outside; reverse for outward front faces.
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

  updateChunk(chunk: Chunk): void {
    const key = chunkKey(chunk.position);
    const existing = this.chunkMeshes.get(key) ?? { solid: null, water: null };
    const active = new Set<string>();
    for (const section of chunk.getNonEmptySections()) {
      active.add(String(section.y));
      for (const water of [false, true]) {
        const slot = water ? 'water' : 'solid';
        const geometry = this.buildSection(chunk, section, water);
        const old = existing[slot];
        if (old) {
          this.scene.remove(old);
          old.geometry.dispose();
          existing[slot] = null;
        }
        if (geometry) {
          const mesh = new THREE.Mesh(geometry, water ? this.waterMaterial : this.blockMaterial);
          mesh.name = `chunk_${key}_section_${section.y}_${slot}`;
          mesh.userData.sectionY = section.y;
          mesh.userData.chunkKey = key;
          mesh.frustumCulled = true;
          this.scene.add(mesh);
          existing[slot] = mesh;
        }
      }
    }
    // The world only dirties changed sections; rebuilding a chunk is safe for all of its sections.
    for (const slot of ['solid', 'water'] as const) {
      const mesh = existing[slot];
      if (mesh && !active.has(String(mesh.userData.sectionY))) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        existing[slot] = null;
      }
    }
    this.chunkMeshes.set(key, existing);
  }

  render(_elapsedTime: number = 0): void {
    this.stats.drawCalls = 0;
    this.stats.triangles = 0;
    this.stats.facesRendered = 0;
    this.stats.chunksRendered = this.chunkMeshes.size;
    for (const pair of this.chunkMeshes.values()) {
      for (const mesh of [pair.solid, pair.water]) {
        if (!mesh) continue;
        const index = mesh.geometry.getIndex();
        if (!index) continue;
        this.stats.drawCalls++;
        this.stats.triangles += index.count / 3;
        this.stats.facesRendered += index.count / 6;
      }
    }
  }

  showHighlight(position: Vec3, _face: FaceDirection): void {
    if (!this.highlightMesh) {
      this.highlightMesh = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 1.01), this.highlightMaterial);
      this.highlightMesh.renderOrder = 2;
      this.scene.add(this.highlightMesh);
    }
    this.highlightMesh.position.set(position.x + 0.5, position.y + 0.5, position.z + 0.5);
    this.highlightMesh.visible = true;
  }

  hideHighlight(): void {
    if (this.highlightMesh) this.highlightMesh.visible = false;
  }

  removeChunk(chunkPos: ChunkPos): void {
    const key = chunkKey(chunkPos);
    const pair = this.chunkMeshes.get(key);
    if (!pair) return;
    for (const mesh of [pair.solid, pair.water]) {
      if (mesh) { this.scene.remove(mesh); mesh.geometry.dispose(); }
    }
    this.chunkMeshes.delete(key);
  }

  dispose(): void {
    for (const key of Array.from(this.chunkMeshes.keys())) {
      const [x, z] = key.split(',').map(Number);
      this.removeChunk({ x, z });
    }
    if (this.highlightMesh) {
      this.scene.remove(this.highlightMesh);
      this.highlightMesh.geometry.dispose();
      this.highlightMesh = null;
    }
    this.blockMaterial.dispose();
    this.waterMaterial.dispose();
    this.highlightMaterial.dispose();
    this.textureAtlas.dispose();
  }

  getTextureAtlas(): THREE.Texture | null { return this.textureAtlas; }
}
