import * as THREE from "three";
import type { DynamicCollider } from "./bounds";

export interface StepSurfaceBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  /** Optional circle constraint (centerX, centerZ, radius) for round plazas/platforms */
  circle?: { x: number; z: number; radius: number };
}

export interface SceneCollisionData {
  colliders: DynamicCollider[];
  stepSurfaces: StepSurfaceBox[];
}

const IGNORED_GROUP_PREFIXES = [
  "PlayerAvatarRoot",
  "WorldSkyDome",
  "WorldWaterSurface",
  "TerrainSurface",
  "WaterSurface",
  "LocalLakeSurface",
  "RiverSplineSurface",
  "UnderwaterAndCausticsLayer",
  "WaterM6InteractionLayer",
  "WaterM7RainLayer",
  "WorldRainStreaks",
  "BuoyantRowboat",
  "BuoyantSwimRing",
  "StudioPortraitLights",
  "RemotePeersLayer",
];

function hasIgnoredAncestor(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.noCollision || cur.userData?.walkable === true) return true;
    if (cur.name && IGNORED_GROUP_PREFIXES.some((p) => cur!.name.startsWith(p))) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

export const MAX_AVATAR_STEP_HEIGHT = 0.56;

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, "YXZ");
const _localCenter = new THREE.Vector3();
const _localSize = new THREE.Vector3();
const _worldBox = new THREE.Box3();
const _worldSize = new THREE.Vector3();
const _worldCenter = new THREE.Vector3();

interface CollisionMeshHints {
  isRound?: boolean;
  colliderScaleXZ?: number;
  walkableTopInset?: number;
}

function classifyMatrixBox(
  id: string,
  geom: THREE.BufferGeometry,
  worldMat: THREE.Matrix4,
  playerFootY: number,
  colliders: DynamicCollider[],
  stepSurfaces: StepSurfaceBox[],
  hints?: CollisionMeshHints,
): void {
  if (!geom.boundingBox) {
    geom.computeBoundingBox();
  }
  if (!geom.boundingBox) return;

  _worldBox.copy(geom.boundingBox).applyMatrix4(worldMat);
  if (_worldBox.isEmpty()) return;

  _worldBox.getSize(_worldSize);
  _worldBox.getCenter(_worldCenter);

  // Skip huge terrain/sky/water slabs
  if (_worldSize.x > 28 || _worldSize.z > 28) return;
  if (_worldSize.x < 0.18 && _worldSize.z < 0.18) return;

  // Use at least y=0 reference when swimming so coastal piers/shores stay climbable from water
  const effectiveFootY = Math.max(0, playerFootY);

  // Skip overhead roofs / high branches above avatar head
  if (_worldBox.min.y > effectiveFootY + 1.95) return;
  // Skip underground foundations
  if (_worldBox.max.y < Math.min(playerFootY, 0) - 0.5) return;

  const scaleXZ = hints?.colliderScaleXZ ?? 1;
  const topInset = hints?.walkableTopInset ?? 0;
  const effectiveTopY = _worldBox.max.y - _worldSize.y * topInset;

  // Climbable steps / platforms / piers / low decks / rounded boulders (top within 0.56m above feet)
  const riseAboveFeet = effectiveTopY - effectiveFootY;
  if (riseAboveFeet <= MAX_AVATAR_STEP_HEIGHT && riseAboveFeet >= -0.35) {
    const isRound = geom.type === "CylinderGeometry" || Boolean(hints?.isRound);
    const radius = Math.max(_worldSize.x, _worldSize.z) * 0.5 * scaleXZ;
    const insetHalfX = _worldSize.x * 0.5 * scaleXZ;
    const insetHalfZ = _worldSize.z * 0.5 * scaleXZ;
    stepSurfaces.push({
      minX: _worldCenter.x - insetHalfX,
      maxX: _worldCenter.x + insetHalfX,
      minZ: _worldCenter.z - insetHalfZ,
      maxZ: _worldCenter.z + insetHalfZ,
      topY: effectiveTopY,
      circle: isRound ? { x: _worldCenter.x, z: _worldCenter.z, radius } : undefined,
    });
    return;
  }

  if (effectiveTopY < effectiveFootY + 0.15) return;

  // Decompose worldMat to extract tight rotated OBB (instead of inflated AABB for rotated shops/walls)
  worldMat.decompose(_pos, _quat, _scale);
  _euler.setFromQuaternion(_quat, "YXZ");
  const isPureYaw = Math.abs(_euler.x) < 0.08 && Math.abs(_euler.z) < 0.08;

  if (isPureYaw) {
    geom.boundingBox.getSize(_localSize);
    geom.boundingBox.getCenter(_localCenter);
    _localCenter.multiply(_scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), _euler.y).add(_pos);
    const halfX = Math.max(0.12, Math.abs(_localSize.x * _scale.x) * 0.5 * scaleXZ);
    const halfZ = Math.max(0.12, Math.abs(_localSize.z * _scale.z) * 0.5 * scaleXZ);
    const useCylinder =
      (geom.type === "CylinderGeometry" && Math.abs(_localSize.x - _localSize.z) < 0.1) ||
      (Boolean(hints?.isRound) && Math.abs(halfX - halfZ) < Math.max(halfX, halfZ) * 0.25);
    colliders.push({
      id,
      shape: useCylinder ? "cylinder" : "obb",
      x: _localCenter.x,
      z: _localCenter.z,
      halfX,
      halfZ,
      rotationY: _euler.y,
    });
  } else {
    const halfX = Math.max(0.12, _worldSize.x * 0.5 * scaleXZ);
    const halfZ = Math.max(0.12, _worldSize.z * 0.5 * scaleXZ);
    const useCylinder = Boolean(hints?.isRound) && Math.abs(halfX - halfZ) < Math.max(halfX, halfZ) * 0.25;
    colliders.push({
      id,
      shape: useCylinder ? "cylinder" : "obb",
      x: _worldCenter.x,
      z: _worldCenter.z,
      halfX,
      halfZ,
      rotationY: 0,
    });
  }
}

/**
 * Extracts both blocking solid obstacle colliders (with tight rotated OBBs and per-instance
 * InstancedMesh bounds) and climbable step/platform surfaces from rendered 3D scene meshes.
 */
export function extractSceneCollisionData(
  scene: THREE.Object3D,
  playerFootY: number,
): SceneCollisionData {
  const colliders: DynamicCollider[] = [];
  const stepSurfaces: StepSurfaceBox[] = [];
  const instanceMat = new THREE.Matrix4();
  const worldMat = new THREE.Matrix4();

  scene.updateMatrixWorld(true);

  scene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.visible) return;
    if (hasIgnoredAncestor(mesh)) return;

    const geom = mesh.geometry;
    if (!geom) return;
    if (geom.type === "RingGeometry" || geom.type === "PlaneGeometry" || geom.type === "CircleGeometry") {
      return;
    }

    const hints: CollisionMeshHints | undefined =
      mesh.userData?.collisionShape || mesh.userData?.colliderScaleXZ || mesh.userData?.walkableTopInset
        ? {
            isRound: mesh.userData?.collisionShape === "round",
            colliderScaleXZ:
              typeof mesh.userData?.colliderScaleXZ === "number" ? mesh.userData.colliderScaleXZ : undefined,
            walkableTopInset:
              typeof mesh.userData?.walkableTopInset === "number" ? mesh.userData.walkableTopInset : undefined,
          }
        : undefined;

    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      const instanced = mesh as THREE.InstancedMesh;
      for (let i = 0; i < instanced.count; i++) {
        instanced.getMatrixAt(i, instanceMat);
        worldMat.multiplyMatrices(instanced.matrixWorld, instanceMat);
        classifyMatrixBox(
          `scene-inst-${mesh.id}-${i}`,
          geom,
          worldMat,
          playerFootY,
          colliders,
          stepSurfaces,
          hints,
        );
      }
      return;
    }

    classifyMatrixBox(
      `scene-mesh-${mesh.id}`,
      geom,
      mesh.matrixWorld,
      playerFootY,
      colliders,
      stepSurfaces,
      hints,
    );
  });

  return { colliders, stepSurfaces };
}

export function extractSceneMeshColliders(
  scene: THREE.Object3D,
  playerFootY: number,
): DynamicCollider[] {
  return extractSceneCollisionData(scene, playerFootY).colliders;
}

/**
 * Computes the highest walkable step/platform surface under (x, z) that the avatar
 * can step onto from currentFootY.
 */
export function sampleWalkableStepHeight(
  x: number,
  z: number,
  currentFootY: number,
  stepSurfaces: readonly StepSurfaceBox[],
  baseGroundY: number,
): number {
  let bestY = baseGroundY;
  const effectiveFootY = Math.max(0, currentFootY);
  for (const s of stepSurfaces) {
    if (s.circle) {
      const dx = x - s.circle.x;
      const dz = z - s.circle.z;
      if (dx * dx + dz * dz > (s.circle.radius + 0.15) * (s.circle.radius + 0.15)) {
        continue;
      }
    } else if (x < s.minX - 0.15 || x > s.maxX + 0.15 || z < s.minZ - 0.15 || z > s.maxZ + 0.15) {
      continue;
    }
    if (s.topY <= effectiveFootY + MAX_AVATAR_STEP_HEIGHT && s.topY > bestY) {
      bestY = s.topY;
    }
  }
  return bestY;
}
