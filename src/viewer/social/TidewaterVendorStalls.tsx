import { useEffect, useRef } from "react";
import * as THREE from "three";
import { sampleTidewaterIslandHeight } from "./tidewaterHeightfield";

// Tidewater's CC0 Poly Haven vendor props, pinned to the source commit.
// props.bin is decoded here instead of being incorrectly treated as a GLB.
const SOURCE = "https://raw.githubusercontent.com/dgreenheck/tidewater/4811ba48d795197de5621985f404e765c0b7c0ef/public/models/props/";
type PropPlacement = { name: string; x: number; y?: number; z: number; yaw: number; site?: "chandlery" | "fishstand" };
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
  // Props placed around the original Tidewater fish buyer's stall.
  { name: "wooden_cutting_board", x: 0.32, y: 1.045, z: 0.88, yaw: 0.12, site: "fishstand" },
  { name: "fish_knife", x: 0.3, y: 1.094, z: 0.84, yaw: 1.1, site: "fishstand" },
  { name: "lifebuoy", x: 1.345, y: 1.05, z: -0.3, yaw: Math.PI / 2 + 0.03, site: "fishstand" },
  { name: "wooden_lantern_01", x: -0.9, y: 1.64, z: 0.1, yaw: 0.4, site: "fishstand" },
  { name: "fishermans_hat", x: -0.4, y: 1.72, z: -0.73, yaw: 0.2, site: "fishstand" },
  { name: "wooden_crate_01", x: -1.85, y: 0, z: 0.25, yaw: Math.PI / 2 + 0.06, site: "fishstand" },
  { name: "wooden_crate_01", x: -1.84, y: 0.335, z: 0.28, yaw: Math.PI / 2 - 0.1, site: "fishstand" },
  { name: "wooden_crate_02", x: 1.8, y: 0, z: -0.2, yaw: 0.03, site: "fishstand" },
  { name: "wooden_bucket_01", x: 1.55, y: 0, z: 1.05, yaw: 0.7, site: "fishstand" },
];

type PropInfo = { vOff: number; vCount: number; iOff: number; iCount: number };
type PropsIndex = { vertexFloats: number; vertexCount: number; indexCount: number; indexByteOffset: number; layers: string[]; props: Record<string, PropInfo> };

function validatePropsIndex(info: PropsIndex, bufferBytes: number) {
  if (info.vertexFloats !== 9 || !Number.isInteger(info.vertexCount) || info.vertexCount <= 0 ||
      !Number.isInteger(info.indexCount) || info.indexCount <= 0 ||
      !Number.isInteger(info.indexByteOffset) || info.indexByteOffset % 4 !== 0 ||
      !Array.isArray(info.layers) || !info.props) {
    throw new Error("Tidewater props.json has an invalid header");
  }
  const vertexBytes = info.vertexCount * info.vertexFloats * Float32Array.BYTES_PER_ELEMENT;
  const indexEnd = info.indexByteOffset + info.indexCount * Uint32Array.BYTES_PER_ELEMENT;
  if (vertexBytes > info.indexByteOffset || indexEnd > bufferBytes) {
    throw new Error("Tidewater props.bin has invalid vertex/index ranges");
  }
  for (const [name, prop] of Object.entries(info.props)) {
    if (!Number.isInteger(prop.vOff) || !Number.isInteger(prop.vCount) ||
        !Number.isInteger(prop.iOff) || !Number.isInteger(prop.iCount) ||
        prop.vOff < 0 || prop.vCount <= 0 || prop.iOff < 0 || prop.iCount <= 0 ||
        prop.vOff + prop.vCount > info.vertexCount ||
        prop.iOff + prop.iCount > info.indexCount || prop.iCount % 3 !== 0) {
      throw new Error("Tidewater prop has invalid packed ranges: " + name);
    }
  }
}

function buildPropGeometry(vertices: Float32Array, indices: Uint32Array, info: PropsIndex, prop: PropInfo, propName: string) {
  const layerByVertex = new Float32Array(prop.vCount);
  const uv2ByVertex = new Float32Array(prop.vCount * 2);
  for (let i = 0; i < prop.vCount; i++) {
    const k = (prop.vOff + i) * info.vertexFloats;
    layerByVertex[i] = vertices[k + 8];
    uv2ByVertex[i * 2] = vertices[k + 6];
    uv2ByVertex[i * 2 + 1] = vertices[k + 7];
  }

  // Match Tidewater's connected-component glass correction for its lantern.
  if (propName === "wooden_lantern_01") {
    const glassLayer = info.layers.indexOf("wooden_lantern_01_1");
    if (glassLayer >= 0) {
      const parent = new Int32Array(prop.vCount);
      for (let i = 0; i < prop.vCount; i++) parent[i] = i;
      const find = (value: number): number => {
        let root = value;
        while (parent[root] !== root) root = parent[root];
        while (parent[value] !== value) {
          const next = parent[value];
          parent[value] = root;
          value = next;
        }
        return root;
      };
      const union = (a: number, b: number) => { parent[find(a)] = find(b); };
      const seen = new Map<string, number>();
      for (let i = 0; i < prop.vCount; i++) {
        const k = (prop.vOff + i) * info.vertexFloats;
        const key = [0, 1, 2].map((axis) => Math.round(vertices[k + axis] * 1e4)).join(",");
        const previous = seen.get(key);
        if (previous !== undefined) union(i, previous);
        else seen.set(key, i);
      }
      for (let i = 0; i < prop.iCount; i += 3) {
        const a = indices[prop.iOff + i];
        union(a, indices[prop.iOff + i + 1]);
        union(a, indices[prop.iOff + i + 2]);
      }
      const bounds = new Map<number, [number, number, number, number, number, number]>();
      for (let i = 0; i < prop.vCount; i++) {
        const root = find(i), k = (prop.vOff + i) * info.vertexFloats;
        let b = bounds.get(root);
        if (!b) bounds.set(root, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
        for (let axis = 0; axis < 3; axis++) {
          b[axis] = Math.min(b[axis], vertices[k + axis]);
          b[axis + 3] = Math.max(b[axis + 3], vertices[k + axis]);
        }
      }
      for (let i = 0; i < prop.vCount; i++) {
        const k = (prop.vOff + i) * info.vertexFloats;
        const b = bounds.get(find(i));
        if (!b) continue;
        const thinX = b[3] - b[0] < b[5] - b[2];
        const pane = b[4] - b[1] > 0.2 && b[1] > 0.045 && b[4] < 0.3 &&
          Math.min(b[3] - b[0], b[5] - b[2]) < 0.015;
        layerByVertex[i] = pane ? glassLayer : vertices[k + 8];
        uv2ByVertex[i * 2] = thinX ? vertices[k + 2] : vertices[k];
        uv2ByVertex[i * 2 + 1] = vertices[k + 1];
      }
    }
  }

  const buckets = new Map<number, number[]>();
  for (let i = 0; i < prop.iCount; i += 3) {
    const tri = [0, 1, 2].map((n) => indices[prop.iOff + i + n]);
    if (tri.some((index) => !Number.isInteger(index) || index < 0 || index >= prop.vCount)) {
      throw new Error("Tidewater prop index is outside its local vertex range: " + propName);
    }
    const layer = Math.max(0, Math.floor(layerByVertex[tri[0]]));
    const bucket = buckets.get(layer) ?? [];
    bucket.push(...tri);
    buckets.set(layer, bucket);
  }

  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], uv2s: number[] = [], finalIndices: number[] = [];
  const groups: Array<{ start: number; count: number; materialIndex: number }> = [];
  for (const [layer, triangles] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
    const start = finalIndices.length;
    for (const sourceIndex of triangles) {
      const offset = (prop.vOff + sourceIndex) * info.vertexFloats;
      positions.push(vertices[offset], vertices[offset + 1], vertices[offset + 2]);
      normals.push(vertices[offset + 3], vertices[offset + 4], vertices[offset + 5]);
      uvs.push(vertices[offset + 6], vertices[offset + 7]);
      uv2s.push(uv2ByVertex[sourceIndex * 2], uv2ByVertex[sourceIndex * 2 + 1]);
      finalIndices.push(finalIndices.length);
    }
    groups.push({ start, count: finalIndices.length - start, materialIndex: layer });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("uv2", new THREE.Float32BufferAttribute(uv2s, 2));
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

async function loadLayerTextures(layerName: string): Promise<[THREE.Texture, THREE.Texture, THREE.Texture]> {
  const results = await Promise.allSettled([
    loadTexture(SOURCE + "p_" + layerName + "_a.jpg", true),
    loadTexture(SOURCE + "p_" + layerName + "_n.jpg", false),
    loadTexture(SOURCE + "p_" + layerName + "_r.jpg", false),
  ]);
  const failed = results.find((result) => result.status === "rejected");
  if (failed?.status === "rejected") {
    results.forEach((result) => {
      if (result.status === "fulfilled") result.value.dispose();
    });
    throw failed.reason;
  }
  return results.map((result) => (result as PromiseFulfilledResult<THREE.Texture>).value) as
    [THREE.Texture, THREE.Texture, THREE.Texture];
}

/** Real CC0 vendor-kit props decoded from Tidewater's packed binary format. */
export function TidewaterVendorStalls() {
  const rootRef = useRef<THREE.Group>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let disposed = false;
    const owned: THREE.Object3D[] = [];
    const preparedGeometries: THREE.BufferGeometry[] = [];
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
      validatePropsIndex(info, buffer.byteLength);
      const vertices = new Float32Array(buffer, 0, info.vertexCount * info.vertexFloats);
      const indices = new Uint32Array(buffer, info.indexByteOffset, info.indexCount);

      const prepared = PROP_PLACEMENTS.map((placement) => {
        const prop = info.props[placement.name];
        if (!prop) throw new Error("Tidewater prop is missing: " + placement.name);
        return { placement, geometry: buildPropGeometry(vertices, indices, info, prop, placement.name) };
      });
      preparedGeometries.push(...prepared.map(({ geometry }) => geometry));
      const usedLayers = [...new Set(prepared.flatMap(({ geometry }) =>
        geometry.groups.map((group) => group.materialIndex),
      ))];
      const layerMaterials: THREE.MeshStandardMaterial[] = [];
      for (const layerIndex of usedLayers) {
        const layerName = info.layers[layerIndex];
        if (!layerName) throw new Error("Tidewater material layer is missing: " + layerIndex);
        const [map, normalMap, arm] = await loadLayerTextures(layerName);
        textures.push(map, normalMap, arm);
        const material = new THREE.MeshStandardMaterial({
          // Tidewater ARM packs AO in R, roughness in G and metalness in B.\n          // Three.js aoMap samples G, so applying ARM directly as aoMap would\n          // incorrectly use roughness as ambient occlusion. Keep the valid G/B channels.\n          map, normalMap, roughnessMap: arm, metalnessMap: arm,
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

      const anchors = {
        chandlery: new THREE.Group(),
        fishstand: new THREE.Group(),
      };
      anchors.chandlery.name = "TidewaterChandleryPropCluster";
      anchors.chandlery.position.set(85.5, sampleTidewaterIslandHeight(85.5, -60.5), -60.5);
      anchors.chandlery.rotation.y = -1.9;
      anchors.fishstand.name = "TidewaterFishStandPropCluster";
      anchors.fishstand.position.set(49.9, sampleTidewaterIslandHeight(49.9, -74.6), -74.6);
      anchors.fishstand.rotation.y = 1.45;
      root.add(anchors.chandlery, anchors.fishstand);
      owned.push(anchors.chandlery, anchors.fishstand);

      for (const { placement, geometry } of prepared) {
        const mesh = new THREE.Mesh(geometry, layerMaterials);
        mesh.name = "TidewaterCC0Prop_" + placement.name;
        mesh.position.set(placement.x, placement.y ?? 0, placement.z);
        mesh.rotation.y = placement.yaw;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        anchors[placement.site ?? "chandlery"].add(mesh);
      }

      // Fish buyer's weathered plank shack, based on Tidewater FishStand.buildStall().
      const wood = new THREE.MeshStandardMaterial({ color: 0x82715d, roughness: 0.94 });
      const darkWood = new THREE.MeshStandardMaterial({ color: 0x655744, roughness: 0.96 });
      const tin = new THREE.MeshStandardMaterial({ color: 0x737d82, roughness: 0.68, metalness: 0.45 });
      const blue = new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.6 });
      const ice = new THREE.MeshStandardMaterial({ color: 0xe7eef0, roughness: 0.22 });
      const signBoard = new THREE.MeshStandardMaterial({ color: 0x79674f, roughness: 0.92 });
      const chalk = new THREE.MeshStandardMaterial({ color: 0x252d2a, roughness: 0.96 });
      materials.push(wood, darkWood, tin, blue, ice, signBoard, chalk);
      const addBox = (parent: THREE.Group, name: string, size: [number, number, number], pos: [number, number, number], material: THREE.Material, rotX = 0) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
        mesh.name = name;
        mesh.position.set(...pos);
        mesh.rotation.x = rotX;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        parent.add(mesh);
      };
      for (const [x, z, h] of [[-1.25, 0.75, 2.45], [1.25, 0.75, 2.42], [-1.25, -0.75, 2.12], [1.25, -0.75, 2.15]] as const) {
        addBox(anchors.fishstand, "FishStandTimberPost", [0.1, h, 0.1], [x, h / 2, z], darkWood);
      }
      for (let i = 0; i < 18; i++) {
        const x = -1.25 + i * 0.147;
        addBox(anchors.fishstand, "FishStandBackPlank", [0.135, 2.05, 0.022], [x, 1.03, -0.8], i % 2 ? wood : darkWood);
      }
      for (const side of [-1, 1]) for (let i = 0; i < 11; i++) {
        addBox(anchors.fishstand, "FishStandSidePlank", [0.022, 1.0, 0.13], [side * 1.3, 0.52, -0.72 + i * 0.145], wood);
      }
      for (let i = 0; i < 9; i++) {
        addBox(anchors.fishstand, "FishStandFloorBoard", [2.52, 0.04, 0.165], [0, 0.04, -0.7 + i * 0.172], i % 2 ? darkWood : wood);
      }
      for (let i = 0; i < 7; i++) {
        addBox(anchors.fishstand, "FishStandCounterFront", [2.56, 0.13, 0.025], [0, 0.18 + i * 0.14, 0.8], i % 2 ? wood : darkWood);
      }
      for (let i = 0; i < 4; i++) {
        addBox(anchors.fishstand, "FishStandCounterTop", [2.7, 0.045, 0.15], [0, 1.02, 0.66 + i * 0.155], i % 2 ? wood : darkWood);
      }
      for (let i = 0; i < 4; i++) {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.018, 2.1), tin);
        roof.name = "FishStandCorrugatedRoofPanel";
        roof.position.set(-1.14 + i * 0.76, 2.4, 0.04);
        roof.rotation.x = -0.16;
        roof.castShadow = true;
        roof.receiveShadow = true;
        anchors.fishstand.add(roof);
      }
      addBox(anchors.fishstand, "FishStandIceChest", [0.9, 0.22, 0.5], [-0.55, 1.15, 0.85], blue);
      addBox(anchors.fishstand, "FishStandIceTop", [0.84, 0.03, 0.44], [-0.55, 1.255, 0.85], ice);
      addBox(anchors.fishstand, "FishStandHandPaintedSignBacking", [2.3, 0.32, 0.055], [0, 2.13, 0.855], signBoard);
      addBox(anchors.fishstand, "FishStandSignFace", [2.12, 0.23, 0.012], [0, 2.13, 0.889], chalk);
      addBox(anchors.fishstand, "FishStandPriceBoardFrame", [0.62, 0.82, 0.045], [1.95, 0.42, 1.45], signBoard, -0.35);
      addBox(anchors.fishstand, "FishStandPriceBoardFace", [0.54, 0.72, 0.012], [1.95, 0.42, 1.48], chalk, -0.35);
    };

    void run().catch((error) => {
      preparedGeometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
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
