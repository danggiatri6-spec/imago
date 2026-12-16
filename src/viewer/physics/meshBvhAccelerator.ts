import * as THREE from "three";

interface BvhNode {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  left?: BvhNode;
  right?: BvhNode;
  /** Leaf triangle start indices (triIndex * 3 into index/position) */
  triangles?: Uint32Array;
}

export interface MeshTriangleBvh {
  root: BvhNode;
  triangleCount: number;
}

const LEAF_MAX_TRIANGLES = 16;
const _invMat = new THREE.Matrix4();
const _localRay = new THREE.Ray();
const _nodeBox = new THREE.Box3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const _triNormal = new THREE.Vector3();
const _edge1 = new THREE.Vector3();
const _edge2 = new THREE.Vector3();

function buildNode(
  triIndices: Uint32Array,
  centroidsX: Float32Array,
  centroidsY: Float32Array,
  centroidsZ: Float32Array,
  triMinX: Float32Array,
  triMinY: Float32Array,
  triMinZ: Float32Array,
  triMaxX: Float32Array,
  triMaxY: Float32Array,
  triMaxZ: Float32Array,
  depth: number,
): BvhNode {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < triIndices.length; i++) {
    const t = triIndices[i];
    if (triMinX[t] < minX) minX = triMinX[t];
    if (triMinY[t] < minY) minY = triMinY[t];
    if (triMinZ[t] < minZ) minZ = triMinZ[t];
    if (triMaxX[t] > maxX) maxX = triMaxX[t];
    if (triMaxY[t] > maxY) maxY = triMaxY[t];
    if (triMaxZ[t] > maxZ) maxZ = triMaxZ[t];
  }

  if (triIndices.length <= LEAF_MAX_TRIANGLES || depth >= 22) {
    return { minX, minY, minZ, maxX, maxY, maxZ, triangles: triIndices };
  }

  const dx = maxX - minX;
  const dy = maxY - minY;
  const dz = maxZ - minZ;
  const axis = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
  const centroids = axis === 0 ? centroidsX : axis === 1 ? centroidsY : centroidsZ;
  const mid =
    axis === 0 ? (minX + maxX) * 0.5 : axis === 1 ? (minY + maxY) * 0.5 : (minZ + maxZ) * 0.5;

  const leftList: number[] = [];
  const rightList: number[] = [];
  for (let i = 0; i < triIndices.length; i++) {
    const t = triIndices[i];
    if (centroids[t] < mid) {
      leftList.push(t);
    } else {
      rightList.push(t);
    }
  }

  if (leftList.length === 0 || rightList.length === 0) {
    const half = triIndices.length >> 1;
    return {
      minX,
      minY,
      minZ,
      maxX,
      maxY,
      maxZ,
      left: buildNode(
        triIndices.subarray(0, half),
        centroidsX,
        centroidsY,
        centroidsZ,
        triMinX,
        triMinY,
        triMinZ,
        triMaxX,
        triMaxY,
        triMaxZ,
        depth + 1,
      ),
      right: buildNode(
        triIndices.subarray(half),
        centroidsX,
        centroidsY,
        centroidsZ,
        triMinX,
        triMinY,
        triMinZ,
        triMaxX,
        triMaxY,
        triMaxZ,
        depth + 1,
      ),
    };
  }

  return {
    minX,
    minY,
    minZ,
    maxX,
    maxY,
    maxZ,
    left: buildNode(
      Uint32Array.from(leftList),
      centroidsX,
      centroidsY,
      centroidsZ,
      triMinX,
      triMinY,
      triMinZ,
      triMaxX,
      triMaxY,
      triMaxZ,
      depth + 1,
    ),
    right: buildNode(
      Uint32Array.from(rightList),
      centroidsX,
      centroidsY,
      centroidsZ,
      triMinX,
      triMinY,
      triMinZ,
      triMaxX,
      triMaxY,
      triMaxZ,
      depth + 1,
    ),
  };
}

export function getOrBuildGeometryBvh(geom: THREE.BufferGeometry): MeshTriangleBvh | null {
  const existing = geom.userData?.__bvhTree as MeshTriangleBvh | undefined;
  if (existing) return existing;

  const posAttr = geom.getAttribute("position");
  if (!posAttr || posAttr.count < 3) return null;

  const indexAttr = geom.getIndex();
  const triangleCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (triangleCount < 64) return null;

  const triIndices = new Uint32Array(triangleCount);
  const cx = new Float32Array(triangleCount);
  const cy = new Float32Array(triangleCount);
  const cz = new Float32Array(triangleCount);
  const minX = new Float32Array(triangleCount);
  const minY = new Float32Array(triangleCount);
  const minZ = new Float32Array(triangleCount);
  const maxX = new Float32Array(triangleCount);
  const maxY = new Float32Array(triangleCount);
  const maxZ = new Float32Array(triangleCount);

  for (let t = 0; t < triangleCount; t++) {
    triIndices[t] = t;
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const ax = posAttr.getX(i0);
    const ay = posAttr.getY(i0);
    const az = posAttr.getZ(i0);
    const bx = posAttr.getX(i1);
    const by = posAttr.getY(i1);
    const bz = posAttr.getZ(i1);
    const cxv = posAttr.getX(i2);
    const cyv = posAttr.getY(i2);
    const czv = posAttr.getZ(i2);

    cx[t] = (ax + bx + cxv) / 3;
    cy[t] = (ay + by + cyv) / 3;
    cz[t] = (az + bz + czv) / 3;
    minX[t] = Math.min(ax, bx, cxv);
    minY[t] = Math.min(ay, by, cyv);
    minZ[t] = Math.min(az, bz, czv);
    maxX[t] = Math.max(ax, bx, cxv);
    maxY[t] = Math.max(ay, by, cyv);
    maxZ[t] = Math.max(az, bz, czv);
  }

  const bvh: MeshTriangleBvh = {
    root: buildNode(triIndices, cx, cy, cz, minX, minY, minZ, maxX, maxY, maxZ, 0),
    triangleCount,
  };
  geom.userData.__bvhTree = bvh;
  return bvh;
}

export function raycastMeshWithBvh(
  mesh: THREE.Mesh,
  raycaster: THREE.Raycaster,
): THREE.Intersection[] {
  if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
    return raycaster.intersectObject(mesh, false);
  }
  const bvh = getOrBuildGeometryBvh(mesh.geometry);
  if (!bvh || Math.abs(mesh.matrixWorld.determinant()) < 1e-10) {
    return raycaster.intersectObject(mesh, false);
  }

  const posAttr = mesh.geometry.getAttribute("position");
  const indexAttr = mesh.geometry.getIndex();
  _invMat.copy(mesh.matrixWorld).invert();
  _localRay.copy(raycaster.ray).applyMatrix4(_invMat);

  const hits: THREE.Intersection[] = [];
  const stack: BvhNode[] = [bvh.root];

  while (stack.length > 0) {
    const node = stack.pop()!;
    _nodeBox.min.set(node.minX, node.minY, node.minZ);
    _nodeBox.max.set(node.maxX, node.maxY, node.maxZ);
    if (!_localRay.intersectsBox(_nodeBox)) continue;

    if (node.triangles) {
      const tris = node.triangles;
      for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

        _vA.fromBufferAttribute(posAttr, i0);
        _vB.fromBufferAttribute(posAttr, i1);
        _vC.fromBufferAttribute(posAttr, i2);

        const res = _localRay.intersectTriangle(_vA, _vB, _vC, false, _hitPoint);
        if (!res) continue;

        const worldPoint = _hitPoint.clone().applyMatrix4(mesh.matrixWorld);
        const distance = raycaster.ray.origin.distanceTo(worldPoint);
        if (distance < raycaster.near || distance > raycaster.far) continue;

        _edge1.subVectors(_vC, _vB);
        _edge2.subVectors(_vA, _vB);
        _triNormal.crossVectors(_edge1, _edge2).normalize();

        hits.push({
          distance,
          point: worldPoint,
          object: mesh,
          face: {
            a: i0,
            b: i1,
            c: i2,
            normal: _triNormal.clone(),
            materialIndex: 0,
          },
          faceIndex: t,
        });
      }
    } else {
      if (node.left) stack.push(node.left);
      if (node.right) stack.push(node.right);
    }
  }

  hits.sort((a, b) => a.distance - b.distance);
  return hits;
}
