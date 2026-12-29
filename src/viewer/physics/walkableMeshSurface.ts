import * as THREE from "three";
import { getOrBuildGeometryBvh, raycastMeshWithBvh } from "./meshBvhAccelerator";

/** cos(63°) ≈ 0.45 — slopes gentler than ~63° are walkable; near-vertical cliffs block movement */
export const MAX_WALKABLE_SLOPE_COS = 0.45;
export const MAX_WALKABLE_STEP_UP = 1.05;
export const FOOT_RIM_PROBE_RADIUS = 0.16;

const _rayOrigin = new THREE.Vector3();
const _rayDown = new THREE.Vector3(0, -1, 0);
const _rayDirXZ = new THREE.Vector3();
const _downRaycaster = new THREE.Raycaster();
const _wallRaycaster = new THREE.Raycaster();
const _worldBox = new THREE.Box3();
const _normalMat = new THREE.Matrix3();
const _worldNormal = new THREE.Vector3();

const NON_WALKABLE_NAME_PREFIXES = [
  "PlayerAvatarRoot",
  "VrmAvatarRoot",
  "SlBuiltinAvatarRoot",
  "WorldSkyDome",
  "WorldWaterSurface",
  "WaterSurface",
  "LocalLakeSurface",
  "RiverSplineSurface",
  "UnderwaterAndCausticsLayer",
  "WaterM6InteractionLayer",
  "WaterM7RainLayer",
  "WorldRainStreaks",
  "StudioPortraitLights",
  "RemotePeersLayer",
  "TerrainSurface",
];

function isNonWalkableNode(obj: THREE.Object3D): boolean {
  if (
    obj.userData?.noCollision === true ||
    obj.userData?.walkable === false ||
    obj.userData?.isAvatar === true ||
    obj.userData?.isWater === true ||
    obj.userData?.isSky === true ||
    obj.userData?.isGizmo === true
  ) {
    return true;
  }
  if (
    obj.name &&
    NON_WALKABLE_NAME_PREFIXES.some((prefix) => obj.name.startsWith(prefix))
  ) {
    return true;
  }
  return false;
}

function isWalkableAncestor(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  let foundWalkable = false;
  while (cur) {
    if (isNonWalkableNode(cur)) return false;
    if (cur.userData?.walkable === true) {
      foundWalkable = true;
    }
    cur = cur.parent;
  }
  return foundWalkable;
}

function isInvisibleMaterial(mesh: THREE.Mesh): boolean {
  const mat = mesh.material;
  if (!mat) return false;
  const mats = Array.isArray(mat) ? mat : [mat];
  if (mats.length === 0) return false;
  return mats.every((m) => {
    const std = m as THREE.Material & { opacity?: number; transparent?: boolean };
    return Boolean(std.transparent) && typeof std.opacity === "number" && std.opacity < 0.05;
  });
}

function isDoubleSidedHit(hit: THREE.Intersection): boolean {
  const mesh = hit.object as THREE.Mesh;
  const mat = mesh.material;
  if (!mat) return false;
  const targetMat = Array.isArray(mat)
    ? mat[hit.face?.materialIndex ?? 0] ?? mat[0]
    : mat;
  return Boolean(targetMat && (targetMat.side === THREE.DoubleSide || targetMat.side === THREE.BackSide));
}

function computeMeshWorldBox(mesh: THREE.Mesh, outBox: THREE.Box3): boolean {
  const inst = mesh as THREE.InstancedMesh;
  if (inst.isInstancedMesh) {
    if (!inst.boundingBox) {
      inst.computeBoundingBox();
    }
    if (!inst.boundingBox) return false;
    outBox.copy(inst.boundingBox).applyMatrix4(inst.matrixWorld);
    return true;
  }
  const bb = mesh.geometry.boundingBox;
  if (!bb) return false;
  outBox.copy(bb).applyMatrix4(mesh.matrixWorld);
  return true;
}

export function collectWalkableMeshes(scene: THREE.Object3D): THREE.Mesh[] {
  const result: THREE.Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    if (!mesh.geometry) return;
    if (mesh.geometry.type === "RingGeometry") return;
    if (isInvisibleMaterial(mesh)) return;
    if (!isWalkableAncestor(mesh)) return;

    const inst = mesh as THREE.InstancedMesh;
    if (inst.isInstancedMesh) {
      if (inst.count <= 0) return;
      if (!inst.boundingBox) inst.computeBoundingBox();
    } else {
      if (!mesh.geometry.boundingBox) {
        mesh.geometry.computeBoundingBox();
      }
      getOrBuildGeometryBvh(mesh.geometry);
    }
    result.push(mesh);
  });
  return result;
}

function getWorldNormalY(hit: THREE.Intersection): number {
  if (!hit.face) return 1;
  _normalMat.getNormalMatrix(hit.object.matrixWorld);
  _worldNormal.copy(hit.face.normal).applyMatrix3(_normalMat).normalize();
  return isDoubleSidedHit(hit) ? Math.abs(_worldNormal.y) : _worldNormal.y;
}

function getWorldNormalXZ(hit: THREE.Intersection, rayDir: THREE.Vector3): THREE.Vector3 {
  if (!hit.face) return _worldNormal.set(-rayDir.x, 0, -rayDir.z);
  _normalMat.getNormalMatrix(hit.object.matrixWorld);
  _worldNormal.copy(hit.face.normal).applyMatrix3(_normalMat).normalize();
  if (isDoubleSidedHit(hit) && _worldNormal.x * rayDir.x + _worldNormal.z * rayDir.z > 0) {
    _worldNormal.negate();
  }
  return _worldNormal;
}

export interface WalkableGroundHit {
  y: number;
  normalY: number;
}

function sampleSingleRayGround(
  candidates: readonly THREE.Mesh[],
  x: number,
  currentFootY: number,
  z: number,
  maxStepUp: number,
): WalkableGroundHit | null {
  const startY = currentFootY + maxStepUp + 0.25;
  _rayOrigin.set(x, startY, z);
  _downRaycaster.set(_rayOrigin, _rayDown);
  _downRaycaster.near = 0.01;
  _downRaycaster.far = Math.max(128, startY + 128);

  let best: WalkableGroundHit | null = null;
  for (let i = 0; i < candidates.length; i++) {
    const meshHits = raycastMeshWithBvh(candidates[i], _downRaycaster);
    for (let j = 0; j < meshHits.length; j++) {
      const hit = meshHits[j];
      if (hit.point.y > currentFootY + maxStepUp) continue;
      const ny = getWorldNormalY(hit);
      if (ny < MAX_WALKABLE_SLOPE_COS) continue;
      if (!best || hit.point.y > best.y) {
        best = { y: hit.point.y, normalY: ny };
      }
    }
  }
  return best;
}

export function computeWalkableTopY(
  meshes: readonly THREE.Mesh[],
  fallbackTop = 400,
): number {
  let top = fallbackTop;
  for (let i = 0; i < meshes.length; i++) {
    if (computeMeshWorldBox(meshes[i], _worldBox)) {
      if (_worldBox.max.y + 50 > top) {
        top = _worldBox.max.y + 50;
      }
    }
  }
  return top;
}

export function sampleWalkableMeshGround(
  meshes: readonly THREE.Mesh[],
  x: number,
  currentFootY: number,
  z: number,
  maxStepUp = MAX_WALKABLE_STEP_UP,
): WalkableGroundHit | null {
  if (meshes.length === 0) return null;

  const margin = FOOT_RIM_PROBE_RADIUS + 0.12;
  const candidates: THREE.Mesh[] = [];
  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i];
    if (!computeMeshWorldBox(mesh, _worldBox)) continue;
    if (
      x >= _worldBox.min.x - margin &&
      x <= _worldBox.max.x + margin &&
      z >= _worldBox.min.z - margin &&
      z <= _worldBox.max.z + margin
    ) {
      candidates.push(mesh);
    }
  }
  if (candidates.length === 0) return null;

  const centerHit = sampleSingleRayGround(candidates, x, currentFootY, z, maxStepUp);
  if (centerHit && centerHit.y >= currentFootY - 0.14) {
    return centerHit;
  }

  let best: WalkableGroundHit | null = centerHit;
  const r = FOOT_RIM_PROBE_RADIUS;
  const rimOffsets: readonly [number, number][] = [
    [r, 0],
    [-r, 0],
    [0, r],
    [0, -r],
  ];
  for (let k = 0; k < rimOffsets.length; k++) {
    const [ox, oz] = rimOffsets[k];
    const rimHit = sampleSingleRayGround(candidates, x + ox, currentFootY, z + oz, Math.min(maxStepUp, 0.35));
    if (rimHit && (!best || rimHit.y > best.y)) {
      best = rimHit;
    }
  }
  return best;
}

export function resolveWalkableMeshWallSlide(
  meshes: readonly THREE.Mesh[],
  curPos: { x: number; y: number; z: number },
  nextPos: { x: number; z: number },
  radius = 0.3,
): { x: number; z: number } {
  if (meshes.length === 0) return nextPos;
  const dx = nextPos.x - curPos.x;
  const dz = nextPos.z - curPos.z;
  const moveDist = Math.hypot(dx, dz);
  if (moveDist < 1e-5) return nextPos;

  const minX = Math.min(curPos.x, nextPos.x) - radius - 0.2;
  const maxX = Math.max(curPos.x, nextPos.x) + radius + 0.2;
  const minZ = Math.min(curPos.z, nextPos.z) - radius - 0.2;
  const maxZ = Math.max(curPos.z, nextPos.z) + radius + 0.2;
  const minY = curPos.y + 0.4;
  const maxY = curPos.y + 1.75;

  const nearMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    if (!computeMeshWorldBox(m, _worldBox)) continue;
    if (
      _worldBox.max.x >= minX &&
      _worldBox.min.x <= maxX &&
      _worldBox.max.z >= minZ &&
      _worldBox.min.z <= maxZ &&
      _worldBox.max.y >= minY &&
      _worldBox.min.y <= maxY
    ) {
      nearMeshes.push(m);
    }
  }
  if (nearMeshes.length === 0) return nextPos;

  _rayDirXZ.set(dx / moveDist, 0, dz / moveDist);
  const probeHeights = [curPos.y + 0.85, curPos.y + 1.35];

  for (const py of probeHeights) {
    _rayOrigin.set(curPos.x, py, curPos.z);
    _wallRaycaster.set(_rayOrigin, _rayDirXZ);
    _wallRaycaster.near = 0.01;
    _wallRaycaster.far = moveDist + radius;

    const hits: THREE.Intersection[] = [];
    for (let i = 0; i < nearMeshes.length; i++) {
      const meshHits = raycastMeshWithBvh(nearMeshes[i], _wallRaycaster);
      for (let j = 0; j < meshHits.length; j++) hits.push(meshHits[j]);
    }
    hits.sort((a, b) => a.distance - b.distance);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      const wn = getWorldNormalXZ(hit, _rayDirXZ);
      if (Math.abs(wn.y) >= MAX_WALKABLE_SLOPE_COS) continue;

      const nx = wn.x;
      const nz = wn.z;
      const nLen = Math.hypot(nx, nz);
      if (nLen < 1e-4) continue;
      const unx = nx / nLen;
      const unz = nz / nLen;

      const dot = dx * unx + dz * unz;
      if (dot < 0) {
        const slideDx = dx - dot * unx;
        const slideDz = dz - dot * unz;
        const allowedDist = Math.max(0, hit.distance - radius);
        const pushBack = hit.distance < radius ? (radius - hit.distance) * 0.5 : 0;
        return {
          x: curPos.x + slideDx + unx * pushBack + (dx / moveDist) * Math.min(0, allowedDist),
          z: curPos.z + slideDz + unz * pushBack + (dz / moveDist) * Math.min(0, allowedDist),
        };
      }
    }
  }

  return nextPos;
}
