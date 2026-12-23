import { useEffect, useRef } from "react";
import * as THREE from "three";
import { sampleTidewaterIslandHeight } from "./tidewaterHeightfield";

// Tidewater's CC0 Poly Haven vendor props, pinned to the source commit.
// props.bin is decoded here instead of being incorrectly treated as a GLB.
const SOURCE = "https://raw.githubusercontent.com/dgreenheck/tidewater/4811ba48d795197de5621985f404e765c0b7c0ef/public/models/props/";
type PropPlacement = { name: string; x: number; y?: number; z: number; yaw: number };
const PROP_PLACEMENTS: PropPlacement[] = [
  // Exact local transforms from Tidewater's original Chandlery.js.
  { name: "WoodenTable_03", x: 0, y: 0, z: 0, yaw: 0.01 },
  { name: "metal_toolbox", x: -0.38, y: 0.83, z: -0.02, yaw: 0.12 },
  { name: "wooden_display_shelves_01", x: 0, y: 0, z: -1.4, yaw: Math.PI / 2 },
  { name: "lifebuoy", x: 1.08, y: 1.47, z: -1.6, yaw: 0.04 },
  { name: "wooden_lantern_01", x: -0.75, y: 1.36, z: -1.45, yaw: 0.3 },
  { name: "life_jacket", x: -1.08, y: 1.05, z: -1.6, yaw: 0.08 },
  { name: "metal_jerrycan_green", x: 1.1, y: 0, z: 0.05, yaw: 0.3 },
  { name: "metal_jerrycan_green", x: 1.38, y: 0, z: 0.32, yaw: -0.25 },
  { name: "plastic_jerrycan", x: 1.2, y: 0, z: 0.45, yaw: 1.3 },
  { name: "wooden_crate_01", x: 1.35, y: 0, z: -0.75, yaw: Math.PI / 2 + 0.2 },
];

type PropInfo = { vOff: number; vCount: number; iOff: number; iCount: number };
type PropsIndex = { vertexFloats: number; vertexCount: number; indexCount: number; indexByteOffset: number; layers: string[]; props: Record<string, PropInfo> };

function buildPropGeometry(vertices: Float32Array, indices: Uint32Array, info: PropsIndex, prop: PropInfo) {
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < prop.iCount; i += 3) {
    const tri = [0, 1, 2].map((n) => indices[prop.iOff + i + n]);
    const layer = Math.max(0, Math.floor(vertices[(prop.vOff + tri[0]) * info.vertexFloats + 8]));
    const bucket = buckets.get(layer) ?? [];
    bucket.push(...tri);
    buckets.set(layer, bucket);
  }

  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], finalIndices: number[] = [];
  const groups: Array<{ start: number; count: number; materialIndex: number }> = [];
  for (const [layer, triangles] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
    const start = finalIndices.length;
    for (const sourceIndex of triangles) {
      const offset = (prop.vOff + sourceIndex) * info.vertexFloats;
      positions.push(vertices[offset], vertices[offset + 1], vertices[offset + 2]);
      normals.push(vertices[offset + 3], vertices[offset + 4], vertices[offset + 5]);
      uvs.push(vertices[offset + 6], vertices[offset + 7]);
      finalIndices.push(finalIndices.length);
    }
    groups.push({ start, count: finalIndices.length - start, materialIndex: layer });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new THREE.Float32BufferAttribute(uvs.slice(), 2));
  geometry.setIndex(finalIndices);
  groups.forEach((group) => geometry.addGroup(group.start, group.count, group.materialIndex));
  geometry.computeBoundingSphere();
  return geometry;
}

function loadTexture(url: string, color: boolean): Promise<THREE.Texture> {
  return new THREE.TextureLoader().loadAsync(url).then((texture) => {
    texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.anisotropy = 4;
    return texture;
  });
}

/** Real CC0 vendor-kit props decoded from Tidewater's packed binary format. */
export function TidewaterVendorStalls() {
  const rootRef = useRef<THREE.Group>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let disposed = false;
    const owned: THREE.Object3D[] = [];
    const materials: THREE.MeshStandardMaterial[] = [];
    const textures: THREE.Texture[] = [];

    const run = async () => {
      const [jsonResponse, binaryResponse] = await Promise.all([
        fetch(SOURCE + "props.json"),
        fetch(SOURCE + "props.bin"),
      ]);
      if (!jsonResponse.ok || !binaryResponse.ok) throw new Error("Tidewater vendor props download failed");
      const info = await jsonResponse.json() as PropsIndex;
      const buffer = await binaryResponse.arrayBuffer();
      if (buffer.byteLength < info.indexByteOffset + info.indexCount * 4) throw new Error("Tidewater props.bin is truncated");
      const vertices = new Float32Array(buffer, 0, info.vertexCount * info.vertexFloats);
      const indices = new Uint32Array(buffer, info.indexByteOffset, info.indexCount);

      const prepared = PROP_PLACEMENTS.map((placement) => {
        const prop = info.props[placement.name];
        if (!prop) throw new Error("Tidewater prop is missing: " + placement.name);
        return { placement, geometry: buildPropGeometry(vertices, indices, info, prop) };
      });
      const usedLayers = [...new Set(prepared.flatMap(({ geometry }) =>
        geometry.groups.map((group) => group.materialIndex),
      ))];
      const layerMaterials: THREE.MeshStandardMaterial[] = [];
      for (const layerIndex of usedLayers) {
        const layerName = info.layers[layerIndex];
        if (!layerName) throw new Error("Tidewater material layer is missing: " + layerIndex);
        const [map, normalMap, arm] = await Promise.all([
          loadTexture(SOURCE + "p_" + layerName + "_a.jpg", true),
          loadTexture(SOURCE + "p_" + layerName + "_n.jpg", false),
          loadTexture(SOURCE + "p_" + layerName + "_r.jpg", false),
        ]);
        textures.push(map, normalMap, arm);
        const material = new THREE.MeshStandardMaterial({
          map, normalMap, aoMap: arm, roughnessMap: arm, metalnessMap: arm,
          roughness: 0.82, metalness: 0,
        });
        materials.push(material);
        layerMaterials[layerIndex] = material;
      }
      if (disposed) {
        prepared.forEach(({ geometry }) => geometry.dispose());
        materials.forEach((material) => material.dispose());
        textures.forEach((texture) => texture.dispose());
        return;
      }

      const vendorAnchor = new THREE.Group();
      vendorAnchor.name = "TidewaterChandleryPropCluster";
      vendorAnchor.position.set(85.5, sampleTidewaterIslandHeight(85.5, -60.5), -60.5);
      vendorAnchor.rotation.y = -1.9;
      root.add(vendorAnchor);
      owned.push(vendorAnchor);

      for (const { placement, geometry } of prepared) {
        const mesh = new THREE.Mesh(geometry, layerMaterials);
        mesh.name = "TidewaterCC0Prop_" + placement.name;
        mesh.position.set(placement.x, placement.y ?? 0, placement.z);
        mesh.rotation.y = placement.yaw;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        vendorAnchor.add(mesh);
      }
    };

    void run().catch((error) => {
      if (!disposed) console.warn("Tidewater CC0 vendor kit unavailable:", error);
    });

    return () => {
      disposed = true;
      owned.forEach((object) => {
        root.remove(object);
        object.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh) mesh.geometry.dispose();
        });
      });
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
    };
  }, []);

  return <group ref={rootRef} name="TidewaterScannedVendorProps" />;
}
