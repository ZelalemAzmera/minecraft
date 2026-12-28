import * as THREE from 'three';
import { Entity, EntityType } from '../types';
import { ENTITY_BOXES } from '../entities/combat';
import { getItemIconColor } from '../ui/itemIcons';

/** Small, readable voxel models for living entities returned by WorldManager. */
export class MobRenderer {
  private scene: THREE.Scene;
  private models = new Map<number, THREE.Group>();

  constructor(scene: THREE.Scene) { this.scene = scene; }

  private part(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshLambertMaterial({ color })
    );
    mesh.position.set(x, y, z);
    return mesh;
  }

  /** Humanoid used for zombie, skeleton, villager and enderman silhouettes. */
  private humanoid(skin: number, shirt: number, legs: number, height: number, robe: boolean = false): THREE.Group {
    const g = new THREE.Group();
    const scale = height / 1.95;
    if (robe) g.add(this.part(0.6, 1.15 * scale, 0.4, shirt, 0, 0.62 * scale, 0));
    else g.add(this.part(0.55, 0.7 * scale, 0.3, shirt, 0, 1.05 * scale, 0));
    g.add(this.part(0.48 * scale, 0.48 * scale, 0.48 * scale, skin, 0, 1.65 * scale, 0));
    g.add(this.part(0.16 * scale, 0.68 * scale, 0.16 * scale, skin, -0.37 * scale, 1.04 * scale, 0));
    g.add(this.part(0.16 * scale, 0.68 * scale, 0.16 * scale, skin, 0.37 * scale, 1.04 * scale, 0));
    if (!robe) {
      g.add(this.part(0.2 * scale, 0.7 * scale, 0.22 * scale, legs, -0.15 * scale, 0.35 * scale, 0));
      g.add(this.part(0.2 * scale, 0.7 * scale, 0.22 * scale, legs, 0.15 * scale, 0.35 * scale, 0));
    }
    return g;
  }

  private quadruped(body: number, head: number, leg: number, bw: number, bh: number, bd: number, bodyY: number, legH: number, legW: number): THREE.Group {
    const g = new THREE.Group();
    g.add(this.part(bw, bh, bd, body, 0, bodyY, 0));
    g.add(this.part(bw * 0.55, bh * 0.75, bw * 0.55, head, 0, bodyY + bh * 0.35, -bd * 0.62));
    const lx = bw * 0.32, lz = bd * 0.32;
    for (const x of [-lx, lx]) for (const z of [-lz, lz]) {
      g.add(this.part(legW, legH, legW, leg, x, legH / 2, z));
    }
    return g;
  }

  private createModel(type: EntityType): THREE.Group {
    const g = new THREE.Group();
    switch (type) {
      case EntityType.CREEPER:
        g.add(this.part(0.55, 0.75, 0.35, 0x43a047, 0, 0.95, 0));
        g.add(this.part(0.62, 0.62, 0.62, 0x55b85a, 0, 1.55, 0));
        g.add(this.part(0.09, 0.13, 0.03, 0x102010, -0.15, 1.63, -0.32));
        g.add(this.part(0.09, 0.13, 0.03, 0x102010, 0.15, 1.63, -0.32));
        g.add(this.part(0.22, 0.17, 0.03, 0x102010, 0, 1.42, -0.32));
        for (const x of [-0.19, 0.19]) for (const z of [-0.12, 0.12]) g.add(this.part(0.2, 0.45, 0.2, 0x39873d, x, 0.3, z));
        break;
      case EntityType.COW: {
        const cow = this.quadruped(0x5a4030, 0x6a4a38, 0x3a2a20, 0.85, 0.75, 1.25, 0.95, 0.6, 0.2);
        cow.add(this.part(0.16, 0.16, 0.16, 0xd8d0c0, -0.28, 1.55, -0.75));
        cow.add(this.part(0.16, 0.16, 0.16, 0xd8d0c0, 0.28, 1.55, -0.75));
        g.add(cow);
        break;
      }
      case EntityType.PIG:
        g.add(this.quadruped(0xe89a9a, 0xf0aaaa, 0xd88080, 0.78, 0.62, 1.05, 0.72, 0.42, 0.18));
        break;
      case EntityType.SHEEP:
        g.add(this.quadruped(0xe8e4dc, 0xd8c8b8, 0xc8b8a8, 0.9, 0.8, 1.2, 1.0, 0.6, 0.2));
        break;
      case EntityType.CHICKEN:
        g.add(this.part(0.36, 0.32, 0.44, 0xf0f0ea, 0, 0.46, 0));
        g.add(this.part(0.26, 0.28, 0.26, 0xffffff, 0, 0.76, -0.2));
        g.add(this.part(0.14, 0.08, 0.14, 0xe8a020, 0, 0.72, -0.37));
        g.add(this.part(0.07, 0.24, 0.07, 0xd8a020, -0.1, 0.14, 0));
        g.add(this.part(0.07, 0.24, 0.07, 0xd8a020, 0.1, 0.14, 0));
        break;
      case EntityType.SPIDER:
        g.add(this.part(0.7, 0.45, 0.9, 0x2a2020, 0, 0.45, 0));
        g.add(this.part(0.42, 0.36, 0.42, 0x342828, 0, 0.42, -0.58));
        for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
          g.add(this.part(0.08, 0.08, 0.85, 0x201818, side * 0.5, 0.35, -0.35 + i * 0.24));
        }
        g.add(this.part(0.1, 0.08, 0.05, 0xd02020, -0.13, 0.48, -0.8));
        g.add(this.part(0.1, 0.08, 0.05, 0xd02020, 0.13, 0.48, -0.8));
        break;
      case EntityType.ENDERMAN:
        g.add(this.humanoid(0x161616, 0x101010, 0x101010, 2.9));
        g.add(this.part(0.1, 0.06, 0.03, 0xc060e0, -0.13, 2.45, -0.25));
        g.add(this.part(0.1, 0.06, 0.03, 0xc060e0, 0.13, 2.45, -0.25));
        break;
      case EntityType.VILLAGER:
        g.add(this.humanoid(0xc89a7a, 0x6b4a3a, 0x5a3a2a, 1.95, true));
        g.add(this.part(0.14, 0.22, 0.14, 0xb88868, 0, 1.6, -0.3));
        break;
      case EntityType.MAGMA_CUBE:
        g.add(this.part(0.8, 0.8, 0.8, 0xc85a10, 0, 0.4, 0));
        g.add(this.part(0.52, 0.52, 0.52, 0xf8a020, 0, 0.44, 0));
        g.add(this.part(0.3, 0.3, 0.3, 0x402008, 0, 0.5, 0));
        break;
      case EntityType.BLAZE:
        g.add(this.part(0.55, 0.55, 0.55, 0xe8c030, 0, 1.1, 0));
        g.add(this.part(0.42, 0.42, 0.42, 0xf8e060, 0, 1.65, 0));
        for (const a of [0, Math.PI / 3, -Math.PI / 3, Math.PI * 2 / 3, -Math.PI * 2 / 3]) {
          g.add(this.part(0.12, 0.7, 0.12, 0xf0b020, Math.sin(a) * 0.5, 0.75, Math.cos(a) * 0.5));
        }
        g.add(this.part(0.09, 0.09, 0.03, 0x402000, -0.13, 1.7, -0.22));
        g.add(this.part(0.09, 0.09, 0.03, 0x402000, 0.13, 1.7, -0.22));
        break;
      case EntityType.ENDER_DRAGON:
        g.add(this.part(2.6, 1.5, 5.0, 0x16161e, 0, 3.0, 0));
        g.add(this.part(1.5, 1.2, 1.8, 0x101018, 0, 3.4, -3.4));
        g.add(this.part(0.25, 0.2, 0.4, 0xd060f0, -0.45, 3.6, -4.2));
        g.add(this.part(0.25, 0.2, 0.4, 0xd060f0, 0.45, 3.6, -4.2));
        g.add(this.part(7.0, 0.25, 2.6, 0x1e1e2a, -4.2, 3.4, 0));
        g.add(this.part(7.0, 0.25, 2.6, 0x1e1e2a, 4.2, 3.4, 0));
        g.add(this.part(1.4, 1.2, 3.5, 0x12121a, 0, 2.8, 4.0));
        break;
      default: {
        const skeletal = type === EntityType.SKELETON || type === EntityType.WITHER_SKELETON;
        const wither = type === EntityType.WITHER_SKELETON;
        const skin = wither ? 0x303034 : skeletal ? 0xd0d0c8 : 0x679b68;
        const shirt = wither ? 0x242428 : skeletal ? 0xb7b7b0 : 0x278b8b;
        const legs = wither ? 0x202024 : skeletal ? 0x969690 : 0x353b84;
        g.add(this.humanoid(skin, shirt, legs, wither ? 2.1 : 1.9));
        g.add(this.part(0.07, 0.09, 0.025, 0x181818, -0.12, 1.7, -0.25));
        g.add(this.part(0.07, 0.09, 0.025, 0x181818, 0.12, 1.7, -0.25));
      }
    }
    return g;
  }

  update(entities: Entity[]): void {
    const active = new Set<number>();
    for (const entity of entities) {
      if (entity.type === EntityType.ITEM) {
        active.add(entity.id);
        let itemModel = this.models.get(entity.id);
        if (!itemModel) {
          const itemColor = getItemIconColor(Number(entity.data.itemType));
          const color = itemColor === 'transparent' ? 0xded8c8 : itemColor;
          itemModel = new THREE.Group();
          const cube = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.26), new THREE.MeshLambertMaterial({ color }));
          cube.rotation.set(0.35, 0.5, 0.2);
          itemModel.add(cube);
          this.models.set(entity.id, itemModel);
          this.scene.add(itemModel);
        }
        itemModel.position.set(entity.position.x, entity.position.y + 0.16 + Math.sin(entity.age * 0.12) * 0.045, entity.position.z);
        itemModel.rotation.y = entity.age * 0.035;
        continue;
      }
      if (!ENTITY_BOXES[entity.type]) continue;
      active.add(entity.id);
      let model = this.models.get(entity.id);
      if (!model) {
        model = this.createModel(entity.type);
        this.models.set(entity.id, model);
        this.scene.add(model);
      }
      model.position.set(entity.position.x, entity.position.y, entity.position.z);
      model.rotation.y = entity.rotation.y;
      // Brief red-tinted hurt flash without rebuilding materials every frame.
      const hurt = Number(entity.data.hurtTime ?? 0) > 0;
      model.scale.setScalar(hurt ? 0.94 : 1);
    }
    for (const [id, model] of this.models) {
      if (active.has(id)) continue;
      this.scene.remove(model);
      this.disposeModel(model);
      this.models.delete(id);
    }
  }

  private disposeModel(model: THREE.Group): void {
    model.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }

  dispose(): void {
    for (const model of this.models.values()) {
      this.scene.remove(model);
      this.disposeModel(model);
    }
    this.models.clear();
  }
}
