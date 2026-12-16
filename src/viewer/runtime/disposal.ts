import * as THREE from "three";

export function disposeMaterial(material: THREE.Material): void {
  const record = material as unknown as Record<string, unknown>;
  for (const value of Object.values(record)) {
    if (value instanceof THREE.Texture) {
      value.dispose();
    }
  }
  material.dispose();
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === "function") {
      mesh.geometry.dispose();
    }
    if (Array.isArray(mesh.material)) {
      for (const mat of mesh.material) {
        disposeMaterial(mat);
      }
    } else if (mesh.material) {
      disposeMaterial(mesh.material);
    }
  });
}
