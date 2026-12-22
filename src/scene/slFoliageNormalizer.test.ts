import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  getSLTreeFacesSummary,
  normalizeSLMeshTree,
  resetSLTreeFace,
  updateSLTreeFace,
} from "./slFoliageNormalizer";

function makeMesh(name: string, material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  return mesh;
}

describe("slFoliageNormalizer", () => {
  it("normalizes foliage alpha masking, hides _PHYS meshes and exposes face summaries", () => {
    const leafMat = new THREE.MeshStandardMaterial({
      name: "Oak_Leaves",
      transparent: true,
      alphaTest: 0,
      depthWrite: false,
      map: new THREE.Texture(),
    });
    const barkMat = new THREE.MeshStandardMaterial({ name: "Bark" });
    const leaf = makeMesh("Oak", leafMat);
    const trunk = makeMesh("Trunk", barkMat);
    const phys = makeMesh("Oak_PHYS", barkMat);
    const root = new THREE.Group();
    root.add(leaf, trunk, phys);

    const result = normalizeSLMeshTree(root, { enableAlphaToCoverage: false });
    expect(result.physicsMeshes).toEqual([phys]);
    expect(phys.visible).toBe(false);
    expect(leaf.castShadow).toBe(true);
    expect(leaf.receiveShadow).toBe(true);
    expect(leafMat.transparent).toBe(false);
    expect(leafMat.alphaTest).toBe(0.45);
    expect(leafMat.depthWrite).toBe(true);
    expect(leafMat.alphaToCoverage).toBe(false);
    expect(leafMat.side).toBe(THREE.DoubleSide);
    expect(leafMat.map?.anisotropy).toBeGreaterThanOrEqual(4);

    const faces = getSLTreeFacesSummary(root);
    expect(faces).toHaveLength(2);
    expect(faces[0]?.isFoliage).toBe(true);
    expect(faces[0]?.alphaMode).toBe("MASK");
    expect(faces[1]?.alphaMode).toBe("NONE");

    updateSLTreeFace(root, 0, { alphaMode: "BLEND" });
    expect(leafMat.transparent).toBe(true);
    expect(leafMat.depthWrite).toBe(false);
    updateSLTreeFace(root, 0, { alphaMode: "MASK", alphaCutoff: 0.3 });
    expect(leafMat.alphaTest).toBe(0.3);
    // Respect the normalization-time enableAlphaToCoverage=false option.
    expect(leafMat.alphaToCoverage).toBe(false);
    updateSLTreeFace(root, 0, { doubleSided: false });
    expect(leafMat.side).toBe(THREE.FrontSide);

    resetSLTreeFace(root, 0);
    expect(leafMat.transparent).toBe(true);
    expect(leafMat.depthWrite).toBe(false);
    expect(leafMat.side).toBe(THREE.FrontSide);
  });

  it("assembles HIGH/_MED/_LOW sibling meshes into THREE.LOD", () => {
    const root = new THREE.Group();
    const high = makeMesh("Tree", new THREE.MeshBasicMaterial());
    const med = makeMesh("Tree_MED", new THREE.MeshBasicMaterial());
    const low = makeMesh("Tree_LOW", new THREE.MeshBasicMaterial());
    const phys = makeMesh("Tree_PHYS", new THREE.MeshBasicMaterial());
    root.add(high, med, low, phys);

    normalizeSLMeshTree(root, { assembleLOD: true });
    const lod = root.getObjectByName("Tree_SL_LOD") as THREE.LOD | undefined;
    expect(lod?.isLOD).toBe(true);
    expect(lod?.levels).toHaveLength(3);
    expect(lod?.levels.map((l) => l.object.name)).toEqual(["Tree", "Tree_MED", "Tree_LOW"]);
    expect(lod?.levels[1]?.distance).toBeGreaterThan(0);
  });

  it("applies legacy DAE PBR safeguards and optional normal-map flip", () => {
    const mat = new THREE.MeshStandardMaterial({
      name: "OldWall",
      roughness: 0.2,
      metalness: 0.8,
      normalMap: new THREE.Texture(),
    });
    mat.normalScale.set(1, 1);
    const root = new THREE.Group();
    root.add(makeMesh("Wall", mat));

    normalizeSLMeshTree(root, { isLegacyDAE: true, flipNormalY: true });
    expect(mat.roughness).toBeCloseTo(0.85);
    expect(mat.metalness).toBe(0);
    expect(mat.normalScale.y).toBeLessThan(0);
    expect(mat.side).toBe(THREE.FrontSide);
  });
});
