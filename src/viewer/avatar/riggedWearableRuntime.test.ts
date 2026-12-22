import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { bindSlBentoWearableScene, disposeRiggedWearableScene } from "./riggedWearableRuntime";

function makeRiggedScene(boneNames: string[]) {
  const scene = new THREE.Group();
  const bones = boneNames.map((name) => {
    const bone = new THREE.Bone();
    bone.name = name;
    return bone;
  });
  for (let index = 1; index < bones.length; index += 1) bones[index - 1].add(bones[index]);
  scene.add(bones[0]);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 1, 0, 0], 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([0.7, 0.3, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  const skeleton = new THREE.Skeleton(bones);
  mesh.add(bones[0]);
  mesh.bind(skeleton);
  scene.add(mesh);
  return { scene, mesh };
}

describe("SL Bento wearable runtime binding", () => {
  it("rebinds garment skinning to the active Avatar bones", () => {
    const { scene, mesh } = makeRiggedScene(["mPelvis", "mTorso"]);
    const targetPelvis = new THREE.Bone();
    const targetTorso = new THREE.Bone();
    targetPelvis.name = "mPelvis";
    targetTorso.name = "mTorso";
    targetPelvis.add(targetTorso);

    const result = bindSlBentoWearableScene(scene, {
      mPelvis: targetPelvis,
      mTorso: targetTorso,
    });

    expect(result.skinnedMeshCount).toBe(1);
    expect(result.weightedBoneCount).toBe(2);
    expect(result.boundBoneCount).toBe(2);
    expect(mesh.skeleton.bones[0]).toBe(targetPelvis);
    expect(mesh.skeleton.bones[1]).toBe(targetTorso);
  });


  it("maps each garment armature independently when a GLB contains multiple rigs", () => {
    const first = makeRiggedScene(["mPelvis", "mTorso"]);
    const second = makeRiggedScene(["mPelvis", "mTorso"]);
    first.scene.add(second.scene);
    const targetPelvis = new THREE.Bone();
    const targetTorso = new THREE.Bone();
    targetPelvis.name = "mPelvis";
    targetTorso.name = "mTorso";
    targetPelvis.add(targetTorso);

    const result = bindSlBentoWearableScene(first.scene, {
      mPelvis: targetPelvis,
      mTorso: targetTorso,
    });
    expect(result.skinnedMeshCount).toBe(2);
    expect(first.mesh.skeleton.bones[0]).toBe(targetPelvis);
    const secondMesh = second.scene.children.find((node) => (node as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh;
    expect(secondMesh.skeleton.bones[0]).toBe(targetPelvis);
  });

  it("rejects weighted bones that cannot be mapped to SL Bento", () => {
    const { scene } = makeRiggedScene(["mPelvis", "customJoint"]);
    const targetPelvis = new THREE.Bone();
    targetPelvis.name = "mPelvis";
    expect(() => bindSlBentoWearableScene(scene, { mPelvis: targetPelvis })).toThrow("customJoint");
  });

  it("rejects static meshes", () => {
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
    expect(() => bindSlBentoWearableScene(scene, {})).toThrow("缺少 SkinnedMesh");
  });
});


describe("SL Bento wearable resource cleanup", () => {
  it("disposes shared material and texture resources once when a garment is removed", () => {
    const scene = new THREE.Group();
    const geometry = new THREE.BoxGeometry();
    const texture = new THREE.Texture();
    const material = new THREE.MeshStandardMaterial({ map: texture });
    const first = new THREE.Mesh(geometry, material);
    const second = new THREE.Mesh(geometry, material);
    scene.add(first, second);
    let materialDisposals = 0;
    let textureDisposals = 0;
    material.addEventListener("dispose", () => { materialDisposals += 1; });
    texture.addEventListener("dispose", () => { textureDisposals += 1; });

    disposeRiggedWearableScene(scene);

    expect(materialDisposals).toBe(1);
    expect(textureDisposals).toBe(1);
  });
});
