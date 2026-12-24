import * as THREE from 'three';

interface ParticleBurst {
  points: THREE.Points;
  velocities: Float32Array;
  life: number;
  maxLife: number;
}

const MAX_BURSTS = 24;
const PARTICLES_PER_BURST = 24;

/** Lightweight block-break / rain particle effects using a small points pool. */
export class ParticleSystem {
  private scene: THREE.Scene;
  private bursts: ParticleBurst[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Spawn a short-lived burst of colored particles at a world position. */
  spawnBurst(x: number, y: number, z: number, color: string, count = PARTICLES_PER_BURST): void {
    if (this.bursts.length >= MAX_BURSTS) {
      const oldest = this.bursts.shift();
      if (oldest) this.disposeBurst(oldest);
    }
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = x + (Math.random() - 0.5) * 0.6;
      positions[i * 3 + 1] = y + (Math.random() - 0.5) * 0.6;
      positions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
      velocities[i * 3] = (Math.random() - 0.5) * 3;
      velocities[i * 3 + 1] = Math.random() * 3;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 3;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: new THREE.Color(color),
      size: 0.12,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const points = new THREE.Points(geometry, material);
    this.scene.add(points);
    this.bursts.push({ points, velocities, life: 0.6, maxLife: 0.6 });
  }

  /** Spawn a rain streak column above the player. */
  spawnRain(x: number, y: number, z: number, count = 40): void {
    this.spawnBurst(x, y + 12, z, '#9db8d8', count);
  }

  /** Advance all bursts; removes expired ones. */
  update(dt: number): void {
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const burst = this.bursts[i];
      burst.life -= dt;
      const attr = burst.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let p = 0; p < arr.length; p += 3) {
        burst.velocities[p + 1] -= 9 * dt;
        arr[p] += burst.velocities[p] * dt;
        arr[p + 1] += burst.velocities[p + 1] * dt;
        arr[p + 2] += burst.velocities[p + 2] * dt;
      }
      attr.needsUpdate = true;
      const material = burst.points.material as THREE.PointsMaterial;
      material.opacity = Math.max(0, (burst.life / burst.maxLife) * 0.9);
      if (burst.life <= 0) {
        this.bursts.splice(i, 1);
        this.disposeBurst(burst);
      }
    }
  }

  private disposeBurst(burst: ParticleBurst): void {
    this.scene.remove(burst.points);
    burst.points.geometry.dispose();
    (burst.points.material as THREE.Material).dispose();
  }

  dispose(): void {
    for (const burst of this.bursts) this.disposeBurst(burst);
    this.bursts = [];
  }
}
