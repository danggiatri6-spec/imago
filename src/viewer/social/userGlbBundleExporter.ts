import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { PlacedWorldObject } from "./favoritesAndSearch";

export interface UserGlbBundleSummary {
  objectCount: number;
  textureCount: number;
  fileName: string;
  byteLength: number;
}

export function sanitizeGlbFileName(username: string): string {
  const cleaned = username
    .trim()
    .replace(/^@+/, "")
    .replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${cleaned || "creator"}-world-items.glb`;
}

const OPENSIM_PERM_EXPORT = 1 << 16;

export function canExportPlacedObject(obj: PlacedWorldObject, ownerUserId?: string): boolean {
  // Objects without ownership metadata remain exportable for legacy/local scenes.
  if (!obj.ownerId) return true;
  if (ownerUserId && obj.ownerId === ownerUserId) return true;
  const everyoneExport =
    Boolean(obj.anyoneExport) ||
    ((((Number.isFinite(obj.everyonePermMask) ? obj.everyonePermMask ?? 0 : 0) >>> 0) &
      OPENSIM_PERM_EXPORT) !== 0);
  return everyoneExport;
}

export function filterUserPlacedObjects(
  placedObjects: readonly PlacedWorldObject[],
  ownerUserId?: string,
): PlacedWorldObject[] {
  return placedObjects.filter((obj) => canExportPlacedObject(obj, ownerUserId));
}

export function countUniqueTexturesInObject3D(root: THREE.Object3D): number {
  const seen = new Set<string>();
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      const slots = [
        std.map,
        std.normalMap,
        std.roughnessMap,
        std.metalnessMap,
        std.aoMap,
        std.emissiveMap,
      ];
      for (const tex of slots) {
        if (tex) {
          seen.add(tex.uuid);
        }
      }
    }
  });
  return seen.size;
}

export async function exportUserItemsAndTexturesToGlb(params: {
  scene: THREE.Object3D;
  placedObjects: readonly PlacedWorldObject[];
  ownerUserId?: string;
  ownerDisplayName: string;
}): Promise<{ blob: Blob; summary: UserGlbBundleSummary }> {
  const userObjects = filterUserPlacedObjects(params.placedObjects, params.ownerUserId);
  if (userObjects.length === 0) {
    throw new Error("当前用户场景中暂无可打包的物品");
  }

  const exportRoot = new THREE.Group();
  exportRoot.name = `WorldUserBundle_${params.ownerDisplayName}`;

  let includedCount = 0;
  for (const item of userObjects) {
    const liveGroup = params.scene.getObjectByName(`Placed_${item.instanceId}`);
    if (liveGroup) {
      const cloned = liveGroup.clone(true);
      cloned.name = item.name || item.instanceId;
      // Remove editor-only selection ring meshes
      const toRemove: THREE.Object3D[] = [];
      cloned.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry instanceof THREE.RingGeometry) {
          toRemove.push(mesh);
        }
      });
      for (const r of toRemove) {
        r.parent?.remove(r);
      }
      cloned.userData = {
        instanceId: item.instanceId,
        name: item.name,
        objectKind: item.objectKind,
        ownerId: params.ownerUserId ?? item.ownerId ?? "local-user",
        ownerDisplayName: params.ownerDisplayName,
      };
      exportRoot.add(cloned);
      includedCount += 1;
    } else {
      // Fallback placeholder mesh if object is currently unloaded
      const fallback = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: item.accentHex || "#38bdf8" }),
      );
      fallback.name = item.name || item.instanceId;
      fallback.position.set(item.x, item.y, item.z);
      fallback.rotation.set(item.rotationX ?? 0, item.rotationY, item.rotationZ ?? 0);
      fallback.scale.set(
        item.scaleX ?? item.scale ?? 1,
        item.scaleY ?? item.scale ?? 1,
        item.scaleZ ?? item.scale ?? 1,
      );
      exportRoot.add(fallback);
      includedCount += 1;
    }
  }

  const textureCount = countUniqueTexturesInObject3D(exportRoot);
  const exporter = new GLTFExporter();
  const glbBuffer = await exporter.parseAsync(exportRoot, {
    binary: true,
    onlyVisible: true,
    embedImages: true,
  });

  if (!(glbBuffer instanceof ArrayBuffer)) {
    throw new Error("GLB 二进制导出失败");
  }

  const fileName = sanitizeGlbFileName(params.ownerDisplayName);
  const blob = new Blob([glbBuffer], { type: "model/gltf-binary" });
  return {
    blob,
    summary: {
      objectCount: includedCount,
      textureCount,
      fileName,
      byteLength: blob.size,
    },
  };
}

const EXCLUDED_SKYBOX_EXPORT_NAMES = new Set([
  "WorldWaterSurface",
  "SkyAtmosphereDome",
  "VrmAvatarRoot",
  "PlayerAvatarRoot",
  "TransformControls",
]);

function shouldExcludeFromSkyboxExport(obj: THREE.Object3D): boolean {
  if (EXCLUDED_SKYBOX_EXPORT_NAMES.has(obj.name)) return true;
  if (obj.userData?.excludeFromSkyboxExport || obj.userData?.isAvatar || obj.userData?.isGizmo) {
    return true;
  }
  const anyObj = obj as THREE.Object3D & { isTransformControls?: boolean; isHelper?: boolean };
  if (anyObj.isTransformControls || anyObj.isHelper) return true;
  return false;
}

function clipTriangleAboveZeroY(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  na: THREE.Vector3,
  nb: THREE.Vector3,
  nc: THREE.Vector3,
  uva: THREE.Vector2,
  uvb: THREE.Vector2,
  uvc: THREE.Vector2,
): Array<{ pos: THREE.Vector3; norm: THREE.Vector3; uv: THREE.Vector2 }[]> {
  const verts = [
    { pos: a, norm: na, uv: uva },
    { pos: b, norm: nb, uv: uvb },
    { pos: c, norm: nc, uv: uvc },
  ];
  const out: Array<{ pos: THREE.Vector3; norm: THREE.Vector3; uv: THREE.Vector2 }> = [];
  for (let i = 0; i < 3; i++) {
    const cur = verts[i];
    const nxt = verts[(i + 1) % 3];
    const curIn = cur.pos.y >= 0;
    const nxtIn = nxt.pos.y >= 0;
    if (curIn) out.push(cur);
    if (curIn !== nxtIn) {
      const denom = nxt.pos.y - cur.pos.y;
      const t = Math.abs(denom) < 1e-7 ? 0 : -cur.pos.y / denom;
      const pos = cur.pos.clone().lerp(nxt.pos, t);
      pos.y = 0;
      const norm = cur.norm.clone().lerp(nxt.norm, t).normalize();
      const uv = cur.uv.clone().lerp(nxt.uv, t);
      out.push({ pos, norm, uv });
    }
  }
  if (out.length < 3) return [];
  if (out.length === 3) return [[out[0], out[1], out[2]]];
  return [
    [out[0], out[1], out[2]],
    [out[0], out[2], out[3]],
  ];
}

function buildTerrainMeshAboveZeroY(mesh: THREE.Mesh): THREE.Mesh | null {
  const geom = mesh.geometry;
  const posAttr = geom.getAttribute("position");
  if (!posAttr) return null;
  const normAttr = geom.getAttribute("normal");
  const uvAttr = geom.getAttribute("uv");
  const index = geom.getIndex();

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const readVert = (idx: number) => {
    const pos = new THREE.Vector3(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx)).applyMatrix4(
      mesh.matrixWorld,
    );
    const norm = normAttr
      ? new THREE.Vector3(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx))
          .applyMatrix3(normalMatrix)
          .normalize()
      : new THREE.Vector3(0, 1, 0);
    const uv = uvAttr ? new THREE.Vector2(uvAttr.getX(idx), uvAttr.getY(idx)) : new THREE.Vector2(0, 0);
    return { pos, norm, uv };
  };

  const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const v0 = readVert(i0);
    const v1 = readVert(i1);
    const v2 = readVert(i2);
    if (v0.pos.y < 0 && v1.pos.y < 0 && v2.pos.y < 0) continue;

    const clipped = clipTriangleAboveZeroY(v0.pos, v1.pos, v2.pos, v0.norm, v1.norm, v2.norm, v0.uv, v1.uv, v2.uv);
    for (const tri of clipped) {
      for (const v of tri) {
        positions.push(v.pos.x, v.pos.y, v.pos.z);
        normals.push(v.norm.x, v.norm.y, v.norm.z);
        uvs.push(v.uv.x, v.uv.y);
        // Elevation-based vertex tint (sand near 0m -> grass -> rock)
        const h = v.pos.y;
        const c =
          h < 0.8
            ? new THREE.Color("#d6c496")
            : h < 3.2
              ? new THREE.Color("#5a8f49")
              : new THREE.Color("#78716c");
        colors.push(c.r, c.g, c.b);
      }
    }
  }

  if (positions.length === 0) return null;
  const outGeom = new THREE.BufferGeometry();
  outGeom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  outGeom.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  outGeom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  outGeom.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));

  const outMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
  });
  const outMesh = new THREE.Mesh(outGeom, outMat);
  outMesh.name = "WorldSlTerrain_Above0m";
  return outMesh;
}

/**
 * Exports the entire active Skybox / Scene (architecture, optional Y>=0 terrain, GLB stage, prims, and placed 3D models)
 * into a single binary .glb file with embedded textures, excluding sky dome, water shader, avatar, and gizmos.
 */
export async function exportEntireSkyboxToGlb(params: {
  scene: THREE.Scene;
  worldTitle: string;
  includeTerrain?: boolean;
}): Promise<{ blob: Blob; summary: UserGlbBundleSummary }> {
  const includeTerrain = params.includeTerrain ?? true;
  params.scene.updateMatrixWorld(true);
  const exportRoot = new THREE.Group();
  const safeTitle =
    params.worldTitle
      .trim()
      .replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "inrealm-skybox";
  exportRoot.name = `Skybox_${safeTitle}`;

  let meshCount = 0;

  params.scene.traverse((child) => {
    if (!child.visible) return;
    // Skip descendants of excluded subtrees (e.g. avatar, gizmos, water, sky)
    let cur: THREE.Object3D | null = child;
    while (cur) {
      if (shouldExcludeFromSkyboxExport(cur)) return;
      cur = cur.parent;
    }

    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (mesh.name === "WorldSlTerrain") {
      if (!includeTerrain) return;
      const terrainAboveZero = buildTerrainMeshAboveZeroY(mesh);
      if (terrainAboveZero) {
        exportRoot.add(terrainAboveZero);
        meshCount += 1;
      }
      return;
    }
    // Skip editor-only selection rings and infinite/backside sky domes
    if (mesh.geometry instanceof THREE.RingGeometry) return;
    if (mesh.geometry instanceof THREE.SphereGeometry) {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (mat && mat.side === THREE.BackSide) return;
    }

    // GLTFExporter only supports MeshStandardMaterial / MeshPhysicalMaterial / MeshBasicMaterial / MeshLambertMaterial / MeshPhongMaterial
    const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const hasCustomShader = rawMats.some((m) => m instanceof THREE.ShaderMaterial);
    if (hasCustomShader) return;

    const clonedMat = Array.isArray(mesh.material)
      ? mesh.material.map((m) => m.clone())
      : mesh.material.clone();
    const exportedMesh = new THREE.Mesh(mesh.geometry.clone(), clonedMat);
    exportedMesh.name = mesh.name || `SkyboxMesh_${meshCount + 1}`;

    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    mesh.matrixWorld.decompose(pos, quat, scl);
    exportedMesh.position.copy(pos);
    exportedMesh.quaternion.copy(quat);
    exportedMesh.scale.copy(scl);

    exportRoot.add(exportedMesh);
    meshCount += 1;
  });

  if (meshCount === 0) {
    throw new Error("当前 Skybox 场景中没有可导出的 3D 网格");
  }

  const textureCount = countUniqueTexturesInObject3D(exportRoot);
  const exporter = new GLTFExporter();
  const glbBuffer = await exporter.parseAsync(exportRoot, {
    binary: true,
    onlyVisible: true,
    embedImages: true,
  });

  if (!(glbBuffer instanceof ArrayBuffer)) {
    throw new Error("整个 Skybox GLB 二进制导出失败");
  }

  const fileName = `${safeTitle}-skybox.glb`;
  const blob = new Blob([glbBuffer], { type: "model/gltf-binary" });
  return {
    blob,
    summary: {
      objectCount: meshCount,
      textureCount,
      fileName,
      byteLength: blob.size,
    },
  };
}
