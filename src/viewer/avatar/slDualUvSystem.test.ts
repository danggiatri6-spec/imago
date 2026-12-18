import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { attachSLDualUvSystem } from "./slDualUvSystem";

function makeZoneMesh(materialName = "mat_head") {
  const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const material = new THREE.MeshStandardMaterial({ color: "#ffffff" });
  material.name = materialName;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "HeadMesh";
  return { mesh, material };
}

describe("SL dual-UV bind-space isolation", () => {
  it("uses an independent material/uniform set for meshes sharing one source material", () => {
    const root = new THREE.Group();
    const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const shared = new THREE.MeshStandardMaterial();
    shared.name = "mat_head";
    const first = new THREE.Mesh(geometry, shared);
    const second = new THREE.Mesh(geometry, shared);
    first.position.set(0.1, 0.2, 0.3);
    second.position.set(1.1, 0.2, 0.3);
    first.scale.set(2, 3, 4);
    root.add(first, second);

    const controller = attachSLDualUvSystem(root);
    const firstMaterial = first.material as THREE.MeshStandardMaterial;
    const secondMaterial = second.material as THREE.MeshStandardMaterial;
    const firstUniforms = firstMaterial.userData.slDualUvUniforms;
    const secondUniforms = secondMaterial.userData.slDualUvUniforms;

    expect(firstMaterial).not.toBe(shared);
    expect(secondMaterial).not.toBe(shared);
    expect(firstMaterial).not.toBe(secondMaterial);
    expect(firstUniforms.uMeshToAvatarBind.value.elements[12]).toBeCloseTo(0.1);
    expect(secondUniforms.uMeshToAvatarBind.value.elements[12]).toBeCloseTo(1.1);
    expect(firstUniforms.uMeshToAvatarNormal.value.elements).toHaveLength(9);
    expect(firstUniforms.uMeshToAvatarNormal.value.elements[0]).toBeCloseTo(0.5);
    controller.dispose();
  });

  it("maps the verified Ruth2 v4 head, tank and shorts body material groups", () => {
    const root = new THREE.Group();
    const head = makeZoneMesh("mat_head");
    const chest = makeZoneMesh("mat_tank");
    const pelvis = makeZoneMesh("mat_shorts");
    root.add(head.mesh, chest.mesh, pelvis.mesh);

    const controller = attachSLDualUvSystem(root);
    expect(controller.capabilities.zones.head).toBe(true);
    expect(controller.capabilities.zones.chest).toBe(true);
    expect(controller.capabilities.zones.pelvis).toBe(true);
    expect(controller.capabilities.detectedSlots.map((slot) => slot.assignedZone)).toEqual(["head", "chest", "pelvis"]);
    controller.dispose();
  });

  it("does not misclassify tank and shorts clothing materials as skin zones", () => {
    const root = new THREE.Group();
    const tank = makeZoneMesh("3tank");
    const shorts = makeZoneMesh("6shorts");
    root.add(tank.mesh, shorts.mesh);

    const controller = attachSLDualUvSystem(root);
    expect(controller.capabilities.zones.head).toBe(false);
    expect(controller.capabilities.zones.chest).toBe(false);
    expect(controller.capabilities.zones.pelvis).toBe(false);
    expect(controller.capabilities.detectedSlots.every((slot) => slot.assignedZone === null)).toBe(true);
    controller.dispose();
  });

  it("does not enable uv1 unless the mesh explicitly declares the local UV channel", () => {
    const root = new THREE.Group();
    const { mesh } = makeZoneMesh();
    mesh.geometry.setAttribute("uv1", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1], 2));
    root.add(mesh);

    const controller = attachSLDualUvSystem(root);
    const material = mesh.material as THREE.MeshStandardMaterial;
    expect(material.userData.slDualUvUniforms.uUseExistingUv1.value).toBe(0);
    controller.dispose();
  });

  it("honors an explicit uv1 local-channel declaration", () => {
    const root = new THREE.Group();
    const { mesh } = makeZoneMesh();
    mesh.geometry.setAttribute("uv1", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1], 2));
    mesh.userData.slLocalUvChannel = "uv1";
    root.add(mesh);

    const controller = attachSLDualUvSystem(root);
    const material = mesh.material as THREE.MeshStandardMaterial;
    expect(material.userData.slDualUvUniforms.uUseExistingUv1.value).toBe(1);
    expect(mesh.geometry.getAttribute("aImagoUv1")).toBe(mesh.geometry.getAttribute("uv1"));
    controller.dispose();
  });

  it("uses the normalized DAE forward axis when projecting the front mask", () => {
    const root = new THREE.Group();
    const { mesh } = makeZoneMesh();
    root.add(mesh);

    const controller = attachSLDualUvSystem(root, { frontSign: -1 });
    const material = mesh.material as THREE.MeshStandardMaterial;
    expect(material.userData.slDualUvUniforms.uFrontSign.value).toBe(-1);
    controller.dispose();
  });

  it("reports procedural Bento as unsupported and does not patch its materials", () => {
    const root = new THREE.Group();
    const { mesh, material } = makeZoneMesh();
    root.add(mesh);

    const controller = attachSLDualUvSystem(root, { isProceduralBody: true });
    expect(controller.capabilities.supported).toBe(false);
    expect(controller.capabilities.zones.head).toBe(false);
    expect(mesh.material).toBe(material);
    controller.dispose();
  });
});
