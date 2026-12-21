/**
 * One-click Forest Instancer for foliage exhibits.
 * Extracts mesh geometries & materials from a single foliage model and renders 40-60
 * GPU-instanced trees within a 30m radius (leaving a 5m central clearing) using THREE.InstancedMesh.
 */

import * as THREE from "three";

export interface ForestConfig {
  /** Number of trees (clamped to 40..60, default 48) */
  count?: number;
  /** Outer radius in meters (default 30) */
  outerRadius?: number;
  /** Center clearing radius in meters (default 5) */
  innerClearingRadius?: number;
  /** Min uniform scale (default 0.8) */
  minScale?: number;
  /** Max uniform scale (default 1.2) */
  maxScale?: number;
  /** Deterministic seed for reproducible forest layouts */
  seed?: number;
}

export interface ForestTransform {
  x: number;
  z: number;
  rotY: number;
  scale: number;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure placement generator exported for unit tests:
 * Places `count` trees in [innerClearingRadius, outerRadius] with random Y rotation [0, 2pi) and scale [minScale, maxScale].
 */
export function generateForestTransforms(config: ForestConfig = {}): ForestTransform[] {
  const count = Math.max(40, Math.min(60, Math.round(config.count ?? 48)));
  const outerR = config.outerRadius ?? 30;
  const innerR = config.innerClearingRadius ?? 5;
  const minScale = config.minScale ?? 0.8;
  const maxScale = config.maxScale ?? 1.2;
  const rand = createMulberry32(config.seed ?? 1337);

  const transforms: ForestTransform[] = [];
  const innerSq = innerR * innerR;
  const outerSq = outerR * outerR;

  for (let i = 0; i < count; i++) {
    // Area-uniform annular sampling between innerR and outerR
    const r = Math.sqrt(innerSq + rand() * (outerSq - innerSq));
    const theta = rand() * Math.PI * 2;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const rotY = rand() * Math.PI * 2;
    const scale = minScale + rand() * (maxScale - minScale);
    transforms.push({ x, z, rotY, scale });
  }

  return transforms;
}

export class ForestInstancer {
  private readonly scene: THREE.Scene;
  private forestGroup: THREE.Group | null = null;
  private enabled = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public buildFromSource(sourceObject: THREE.Object3D, config: ForestConfig = {}): number {
    this.clear();

    sourceObject.updateMatrixWorld(true);
    const rootInverse = new THREE.Matrix4().copy(sourceObject.matrixWorld).invert();
    const transforms = generateForestTransforms(config);

    const group = new THREE.Group();
    group.name = "imago-forest-instancer";

    const dummy = new THREE.Object3D();
    const localMatrix = new THREE.Matrix4();
    const instanceMatrix = new THREE.Matrix4();
    let meshParts = 0;

    sourceObject.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry || !mesh.material) return;
      meshParts += 1;

      localMatrix.multiplyMatrices(rootInverse, mesh.matrixWorld);
      const instanced = new THREE.InstancedMesh(mesh.geometry, mesh.material, transforms.length);
      instanced.castShadow = true;
      instanced.receiveShadow = true;

      for (let i = 0; i < transforms.length; i++) {
        const tf = transforms[i]!;
        dummy.position.set(tf.x, 0, tf.z);
        dummy.rotation.set(0, tf.rotY, 0);
        dummy.scale.setScalar(tf.scale);
        dummy.updateMatrix();
        instanceMatrix.multiplyMatrices(dummy.matrix, localMatrix);
        instanced.setMatrixAt(i, instanceMatrix);
      }

      instanced.instanceMatrix.needsUpdate = true;
      group.add(instanced);
    });

    if (meshParts > 0) {
      this.forestGroup = group;
      this.scene.add(group);
      this.enabled = true;
      return transforms.length;
    }

    return 0;
  }

  public clear(): void {
    if (this.forestGroup) {
      this.scene.remove(this.forestGroup);
      this.forestGroup.traverse((obj) => {
        const inst = obj as THREE.InstancedMesh;
        if (inst.isInstancedMesh) {
          inst.dispose();
        }
      });
      this.forestGroup = null;
    }
    this.enabled = false;
  }

  public dispose(): void {
    this.clear();
  }
}
