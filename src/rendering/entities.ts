import * as THREE from 'three';
import { Entity, EntityType } from '../types';

const HOSTILE = new Set([EntityType.ZOMBIE, EntityType.SKELETON, EntityType.CREEPER]);

/** Small, readable voxel models for entities returned by WorldManager. */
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

  private createModel(type: EntityType): THREE.Group {
    const g = new THREE.Group();
    if (type === EntityType.CREEPER) {
      g.add(this.part(0.55, 0.75, 0.35, 0x43a047, 0, 0.95, 0));
      g.add(this.part(0.62, 0.62, 0.62, 0x55b85a, 0, 1.55, 0));
      g.add(this.part(0.09, 0.13, 0.03, 0x102010, -0.15, 1.63, -0.32));
      g.add(this.part(0.09, 0.13, 0.03, 0x102010, 0.15, 1.63, -0.32));
      g.add(this.part(0.22, 0.17, 0.03, 0x102010, 0, 1.42, -0.32));
      for (const x of [-0.19, 0.19]) for (const z of [-0.12, 0.12]) {
        g.add(this.part(0.2, 0.45, 0.2, 0x39873d, x, 0.3, z));
      }
    } else {
      const skeletal = type === EntityType.SKELETON;
      const skin = skeletal ? 0xd0d0c8 : 0x679b68;
      const shirt = skeletal ? 0xb7b7b0 : 0x278b8b;
      const legs = skeletal ? 0x969690 : 0x353b84;
      g.add(this.part(0.55, 0.7, 0.3, shirt, 0, 1.05, 0));
      g.add(this.part(0.48, 0.48, 0.48, skin, 0, 1.65, 0));
      g.add(this.part(0.16, 0.68, 0.16, skin, -0.37, 1.04, 0));
      g.add(this.part(0.16, 0.68, 0.16, skin, 0.37, 1.04, 0));
      g.add(this.part(0.2, 0.7, 0.22, legs, -0.15, 0.35, 0));
      g.add(this.part(0.2, 0.7, 0.22, legs, 0.15, 0.35, 0));
      g.add(this.part(0.07, 0.09, 0.025, 0x181818, -0.12, 1.7, -0.25));
      g.add(this.part(0.07, 0.09, 0.025, 0x181818, 0.12, 1.7, -0.25));
    }
    return g;
  }

  update(entities: Entity[]): void {
    const active = new Set<number>();
    for (const entity of entities) {
      if (!HOSTILE.has(entity.type)) continue;
      active.add(entity.id);
      let model = this.models.get(entity.id);
      if (!model) {
        model = this.createModel(entity.type);
        this.models.set(entity.id, model);
        this.scene.add(model);
      }
      model.position.set(entity.position.x, entity.position.y, entity.position.z);
      model.rotation.y = entity.rotation.y;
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
