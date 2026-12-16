import * as THREE from "three";
import type { PlacedWorldObject } from "./favoritesAndSearch";
import type { SpaceTierId } from "./SpaceAndSafetyPanel";

export interface ObjectLandImpactBreakdown {
  instanceId: string;
  landImpact: number;
  downloadWeight: number;
  physicsWeight: number;
  serverWeight: number;
  triangles: number;
  drawCalls: number;
  vramMb: number;
}

export interface SceneLandImpactReport {
  totalLi: number;
  liBudget: number;
  downloadWeight: number;
  physicsWeight: number;
  serverWeight: number;
  totalTriangles: number;
  totalDrawCalls: number;
  totalVramMb: number;
  dynamicLightCount: number;
  status: "ok" | "warn" | "over";
  byObjectId: Record<string, ObjectLandImpactBreakdown>;
}

export function getLiBudgetForSpaceTier(tier: SpaceTierId | string, sizeMeters?: number): number {
  if (sizeMeters === 1024 || tier === "sandbox") return 800;
  if (sizeMeters === 512 || tier === "anna" || tier === "town" || tier === "residential") return 350;
  return 150;
}

function measureObject3DResources(root: THREE.Object3D): {
  triangles: number;
  drawCalls: number;
  vramBytes: number;
} {
  let triangles = 0;
  let drawCalls = 0;
  let vramBytes = 0;
  const seenTex = new Set<string>();
  const seenGeom = new Set<string>();

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (mesh.geometry instanceof THREE.RingGeometry) return;

    drawCalls += 1;
    const geom = mesh.geometry;
    const idx = geom.getIndex();
    const pos = geom.getAttribute("position");
    const triCount = idx ? Math.floor(idx.count / 3) : pos ? Math.floor(pos.count / 3) : 0;
    triangles += triCount;

    if (!seenGeom.has(geom.uuid)) {
      seenGeom.add(geom.uuid);
      if (pos) vramBytes += pos.array.byteLength;
      const norm = geom.getAttribute("normal");
      if (norm) vramBytes += norm.array.byteLength;
      const uv = geom.getAttribute("uv");
      if (uv) vramBytes += uv.array.byteLength;
      if (idx) vramBytes += idx.array.byteLength;
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      const std = mat as THREE.MeshStandardMaterial;
      const slots = [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap, std.emissiveMap];
      for (const tex of slots) {
        if (!tex || seenTex.has(tex.uuid)) continue;
        seenTex.add(tex.uuid);
        const img = tex.image as { width?: number; height?: number } | undefined;
        const w = img?.width ?? 256;
        const h = img?.height ?? 256;
        // RGBA8 + ~33% mipmap chain
        vramBytes += Math.round(w * h * 4 * 1.33);
      }
    }
  });

  return { triangles, drawCalls, vramBytes };
}

/**
 * Computes SL-aligned Land Impact (max(Download, Physics, Server)) with Web3D VRAM & Dynamic Light weights.
 */
export function calculateSceneLandImpact(params: {
  scene: THREE.Scene | null;
  placedObjects: readonly PlacedWorldObject[];
  spaceTier: SpaceTierId;
}): SceneLandImpactReport {
  const liBudget = getLiBudgetForSpaceTier(params.spaceTier);
  const byObjectId: Record<string, ObjectLandImpactBreakdown> = {};

  let totalLi = 0;
  let totalDownload = 0;
  let totalPhysics = 0;
  let totalServer = 0;
  let totalTriangles = 0;
  let totalDrawCalls = 0;
  let totalVramBytes = 0;
  let dynamicLightCount = 0;

  for (const item of params.placedObjects) {
    const liveGroup = params.scene?.getObjectByName(`Placed_${item.instanceId}`) ?? null;
    const measured = liveGroup
      ? measureObject3DResources(liveGroup)
      : {
          triangles: item.slMeshData ? Math.floor(item.slMeshData.positions.length / 9) : item.objectKind === "custom-glb" ? 2500 : 120,
          drawCalls: 1,
          vramBytes: item.objectKind === "custom-glb" ? 2 * 1024 * 1024 : 64 * 1024,
        };

    const isLight =
      item.objectKind === "point-light" ||
      item.objectKind === "spot-light" ||
      item.objectKind === "neon-strip";
    if (isLight) dynamicLightCount += 1;

    const vramMb = measured.vramBytes / (1024 * 1024);
    const downloadWeight = measured.triangles / 2500 + measured.drawCalls * 0.15 + vramMb / 16;
    const isWalkableMesh = Boolean(item.walkable ?? item.objectKind === "custom-glb");
    const physicsWeight = isWalkableMesh ? 0.5 + measured.triangles / 8000 : 0.5;
    const serverWeight =
      0.5 + (item.scriptId && item.scriptId !== "none" ? 0.5 : 0) + (isLight ? 2.0 : 0);

    const objLi = Math.max(1, Math.ceil(Math.max(downloadWeight, physicsWeight, serverWeight)));

    byObjectId[item.instanceId] = {
      instanceId: item.instanceId,
      landImpact: objLi,
      downloadWeight: Number(downloadWeight.toFixed(2)),
      physicsWeight: Number(physicsWeight.toFixed(2)),
      serverWeight: Number(serverWeight.toFixed(2)),
      triangles: measured.triangles,
      drawCalls: measured.drawCalls,
      vramMb: Number(vramMb.toFixed(2)),
    };

    totalLi += objLi;
    totalDownload += downloadWeight;
    totalPhysics += physicsWeight;
    totalServer += serverWeight;
    totalTriangles += measured.triangles;
    totalDrawCalls += measured.drawCalls;
    totalVramBytes += measured.vramBytes;
  }

  const ratio = totalLi / Math.max(1, liBudget);
  const status: "ok" | "warn" | "over" = ratio > 1 ? "over" : ratio >= 0.75 ? "warn" : "ok";

  return {
    totalLi,
    liBudget,
    downloadWeight: Number(totalDownload.toFixed(1)),
    physicsWeight: Number(totalPhysics.toFixed(1)),
    serverWeight: Number(totalServer.toFixed(1)),
    totalTriangles,
    totalDrawCalls,
    totalVramMb: Number((totalVramBytes / (1024 * 1024)).toFixed(1)),
    dynamicLightCount,
    status,
    byObjectId,
  };
}
