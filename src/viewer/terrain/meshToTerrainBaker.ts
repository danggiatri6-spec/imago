import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import type { TerrainV2Data } from "./terrainStudioV2";
import { rebuildTerrainSplatWeights } from "./terrainStudioV2";

export interface MeshBakeResult {
  terrain: TerrainV2Data;
  heightRangeMeters: [number, number];
  sizeMeters: number;
  warning: string;
}

function barycentricXZ(
  px: number, pz: number,
  ax: number, az: number, bx: number, bz: number, cx: number, cz: number,
): [number, number, number] | null {
  const v0x = bx - ax, v0z = bz - az, v1x = cx - ax, v1z = cz - az;
  const v2x = px - ax, v2z = pz - az;
  const den = v0x * v1z - v1x * v0z;
  if (Math.abs(den) < 1e-10) return null;
  const v = (v2x * v1z - v1x * v2z) / den;
  const w = (v0x * v2z - v2x * v0z) / den;
  const u = 1 - v - w;
  return u >= -1e-5 && v >= -1e-5 && w >= -1e-5 ? [u, v, w] : null;
}

/** CPU-side top-surface rasterization. No source mesh bytes are uploaded. */
export function bakeObjectToTerrain(root: THREE.Object3D, resolution: 256 | 512): MeshBakeResult {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) throw new Error("模型没有可烘焙的网格");
  const sizeX = bounds.max.x - bounds.min.x, sizeZ = bounds.max.z - bounds.min.z;
  const sizeMeters = Math.max(sizeX, sizeZ);
  const minY = bounds.min.y, maxY = bounds.max.y;
  if (!(sizeMeters > 0) || !(maxY > minY)) throw new Error("模型包围盒尺寸无效");
  const heights = new Float32Array(resolution * resolution);
  const covered = new Uint8Array(resolution * resolution);
  const positions = new THREE.Vector3();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry;
    const position = geometry.getAttribute("position");
    if (!position) return;
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    const readVertex = (n: number): THREE.Vector3 => {
      const vertexIndex = index ? index.getX(n) : n;
      positions.fromBufferAttribute(position, vertexIndex).applyMatrix4(object.matrixWorld);
      return positions.clone();
    };
    for (let tri = 0; tri + 2 < count; tri += 3) {
      const a = readVertex(tri), b = readVertex(tri + 1), c = readVertex(tri + 2);
      const minX = Math.max(0, Math.floor(((Math.min(a.x, b.x, c.x) - bounds.min.x) / sizeX) * (resolution - 1)));
      const maxX = Math.min(resolution - 1, Math.ceil(((Math.max(a.x, b.x, c.x) - bounds.min.x) / sizeX) * (resolution - 1)));
      const minZ = Math.max(0, Math.floor(((Math.min(a.z, b.z, c.z) - bounds.min.z) / sizeZ) * (resolution - 1)));
      const maxZ = Math.min(resolution - 1, Math.ceil(((Math.max(a.z, b.z, c.z) - bounds.min.z) / sizeZ) * (resolution - 1)));
      for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
        const wx = bounds.min.x + (x / (resolution - 1)) * sizeX;
        const wz = bounds.min.z + (z / (resolution - 1)) * sizeZ;
        const weights = barycentricXZ(wx, wz, a.x, a.z, b.x, b.z, c.x, c.z);
        if (!weights) continue;
        const y = weights[0] * a.y + weights[1] * b.y + weights[2] * c.y;
        const i = z * resolution + x;
        if (!covered[i] || y > minY + heights[i] * (maxY - minY)) {
          heights[i] = (y - minY) / (maxY - minY);
          covered[i] = 1;
        }
      }
    }
  });
  const terrain: TerrainV2Data = {
    resolution, sizeMeters, seed: 0, preset: "coral-island", heights,
    splatWeights: new Float32Array(resolution * resolution * 3),
  };
  rebuildTerrainSplatWeights(terrain, 0.02);
  return {
    terrain,
    heightRangeMeters: [minY, maxY],
    sizeMeters,
    warning: "高度图为 2.5D；洞穴或悬空结构建议保留为独立叠加 GLB。",
  };
}

export async function parseMeshFile(file: File): Promise<THREE.Object3D> {
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension === "obj") return new OBJLoader().parse(await file.text());
  if (extension === "glb" || extension === "gltf") {
    const data = await file.arrayBuffer();
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) =>
      loader.parse(data, "", (result) => resolve(result), reject),
    );
    return gltf.scene;
  }
  throw new Error("仅支持 .obj、.glb 或 .gltf 文件");
}
