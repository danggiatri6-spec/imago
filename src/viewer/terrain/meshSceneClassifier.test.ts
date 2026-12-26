import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { classifyMeshScene, createMeshSelectionRoot, summarizeMeshScene } from "./meshSceneClassifier";

function makeMesh(name: string): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(2, 1, 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.name = name;
  return mesh;
}

describe("mesh scene classifier", () => {
  it("separates named vegetation, water, buildings and terrain without modifying source nodes", () => {
    const root = new THREE.Group();
    const tree = makeMesh("Pine_Tree");
    const lake = makeMesh("Lake_Surface");
    const house = makeMesh("House_Main");
    const ground = makeMesh("Terrain_Ground");
    root.add(tree, lake, house, ground);

    const result = classifyMeshScene(root);
    expect(result.map((item) => item.role)).toEqual(["vegetation", "water", "building", "terrain"]);
    expect(result.map((item) => item.action)).toEqual(["keep-object", "extract-water", "keep-object", "bake-terrain"]);
    expect(tree.parent).toBe(root);
    expect(lake.parent).toBe(root);
    expect(tree.geometry).toBeInstanceOf(THREE.BufferGeometry);
    expect(summarizeMeshScene(result)).toMatchObject({ vegetation: 1, water: 1, building: 1, terrain: 1, review: 0 });
    root.clear();
    for (const mesh of [tree, lake, house, ground]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  });

  it("uses named parent groups when mesh nodes have no names", () => {
    const root = new THREE.Group();
    const grove = new THREE.Group();
    grove.name = "Vegetation";
    const unnamed = makeMesh("");
    grove.add(unnamed);
    root.add(grove);

    const [candidate] = classifyMeshScene(root);
    expect(candidate.role).toBe("vegetation");
    expect(candidate.action).toBe("keep-object");
    expect(candidate.nodePath).toEqual([0, 0]);
    root.clear();
    unnamed.geometry.dispose();
    (unnamed.material as THREE.Material).dispose();
  });

  it("routes ambiguous and multi-material terrain meshes to review", () => {
    const root = new THREE.Group();
    const unknown = makeMesh("Mesh_001");
    const multi = makeMesh("Terrain_Merged");
    multi.material = [
      new THREE.MeshBasicMaterial({ name: "Grass" }),
      new THREE.MeshBasicMaterial({ name: "Rock" }),
    ];
    multi.geometry.addGroup(0, 6, 0);
    multi.geometry.addGroup(6, 6, 1);
    root.add(unknown, multi);

    const result = classifyMeshScene(root);
    expect(result[0].role).toBe("review");
    expect(result[0].action).toBe("review");
    expect(result[1].role).toBe("review");
    expect(result[1].action).toBe("review");
    expect(result[1].reasons.join(" ")).toContain("不会按材质自动拆分");
    root.clear();
    for (const mesh of [unknown, multi]) {
      mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => material.dispose());
    }
  });
 
  it("creates a bake-only subset with world transforms and leaves source hierarchy intact", () => {
    const root = new THREE.Group();
    root.position.set(10, 2, -4);
    const terrainGroup = new THREE.Group();
    terrainGroup.position.set(3, 0, 5);
    const ground = makeMesh("Terrain_Ground");
    ground.position.set(1, 0, 2);
    terrainGroup.add(ground);
    root.add(terrainGroup);
    root.updateMatrixWorld(true);

    const [candidate] = classifyMeshScene(root);
    const selection = createMeshSelectionRoot([candidate]);
    selection.updateMatrixWorld(true);
    const expected = new THREE.Vector3(0, 0, 0).applyMatrix4(ground.matrixWorld);
    const actual = new THREE.Vector3(0, 0, 0).applyMatrix4(selection.children[0].matrixWorld);

    expect(actual.distanceTo(expected)).toBeLessThan(1e-6);
    expect(ground.parent).toBe(terrainGroup);
    expect(selection.children).toHaveLength(1);
    root.clear();
    ground.geometry.dispose();
    (ground.material as THREE.Material).dispose();
  });

  it("does not mistake street meshes for trees and recognizes camel-case node names", () => {
    const root = new THREE.Group();
    const street = makeMesh("Street_Road");
    const pine = makeMesh("pineTree_LOD0");
    root.add(street, pine);
    const result = classifyMeshScene(root);
    expect(result[0].role).toBe("building");
    expect(result[1].role).toBe("vegetation");
    root.clear();
    for (const mesh of [street, pine]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  });

});
