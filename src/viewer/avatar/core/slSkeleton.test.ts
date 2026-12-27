import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { attachMissingSlBentoBones, completeSlBentoHierarchy, indexSlBentoBones, normalizeLegacyAkSlHierarchy, slRotationToThree, SL_SKELETON_BONES } from "./slSkeleton";
import { validateSlBentoRig } from "./slGltfAnimationRetarget";

describe("canonical SL Bento skeleton", () => {
  it("converts SL Z-up local rotations into Three.js Y-up axes", () => {
    const slRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
    const converted = slRotationToThree(slRotation);
    const axis = new THREE.Vector3(converted.x, converted.y, converted.z).normalize();
    const expected = new THREE.Vector3(0, 1, 0);
    expect(axis.distanceTo(expected)).toBeLessThan(1e-6);
  });

  it("preserves rotation behavior under the SL-to-Three basis change", () => {
    const basis = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    const sourceRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.63);
    const sourceVector = new THREE.Vector3(0.3, 0.7, 0.2).normalize();
    const expected = sourceVector.clone().applyQuaternion(sourceRotation).applyQuaternion(basis);
    const actual = sourceVector.clone().applyQuaternion(basis).applyQuaternion(slRotationToThree(sourceRotation));
    expect(actual.distanceTo(expected)).toBeLessThan(1e-6);
  });

  it("contains the complete 133-joint official definition", () => {
    expect(SL_SKELETON_BONES).toHaveLength(133);
    const names = new Set(SL_SKELETON_BONES.map((bone) => bone.name));
    expect(names.size).toBe(133);
    expect(SL_SKELETON_BONES.every((bone) => bone.parent === null || names.has(bone.parent))).toBe(true);
    expect(SL_SKELETON_BONES[0].name).toBe("mPelvis");
    expect(SL_SKELETON_BONES.find((bone) => bone.name === "mFaceRoot")?.parent).toBe("mHead");
  });

  it("synthesizes missing joints as real Three.js bones under canonical parents", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone();
    pelvis.name = "mPelvis";
    root.add(pelvis);
    const bones = indexSlBentoBones(root);
    const added = attachMissingSlBentoBones(bones, 1);
    expect(added).toBe(132);
    expect(bones.size).toBe(133);
    expect(bones.get("mFaceRoot")).toBeInstanceOf(THREE.Bone);
    expect(bones.get("mFaceRoot")?.parent?.name).toBe("mHead");
    expect(bones.get("mHandIndex1Left")?.parent?.name).toBe("mWristLeft");
  });

  it("reparents female AK hip joints under mPelvis without changing bind pose", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone(); pelvis.name = "mPelvis"; pelvis.position.y = 1.06;
    const leftHip = new THREE.Bone(); leftHip.name = "mHipLeft"; leftHip.position.set(0.03, 1.02, 0.12);
    const rightHip = new THREE.Bone(); rightHip.name = "mHipRight"; rightHip.position.set(-0.03, 1.02, 0.12);
    root.add(pelvis, leftHip, rightHip);
    root.updateMatrixWorld(true);
    const leftBefore = leftHip.matrixWorld.clone();
    const rightBefore = rightHip.matrixWorld.clone();
    const result = normalizeLegacyAkSlHierarchy(root);
    root.updateMatrixWorld(true);
    expect(result.reparentedCount).toBe(2);
    expect(leftHip.parent).toBe(pelvis);
    expect(rightHip.parent).toBe(pelvis);
    leftHip.matrixWorld.elements.forEach((value, index) => expect(value).toBeCloseTo(leftBefore.elements[index], 6));
    rightHip.matrixWorld.elements.forEach((value, index) => expect(value).toBeCloseTo(rightBefore.elements[index], 6));
  });

  it("completes the female AK core rig to 133 Bento joints while preserving weighted joint transforms", () => {
    const root = new THREE.Group();
    const names = ["mPelvis", "mTorso", "mChest", "mNeck", "mHead",
      "mCollarLeft", "mShoulderLeft", "mElbowLeft", "mWristLeft",
      "mCollarRight", "mShoulderRight", "mElbowRight", "mWristRight",
      "mHipLeft", "mKneeLeft", "mAnkleLeft", "mHipRight", "mKneeRight", "mAnkleRight"];
    const source = new Map<string, THREE.Bone>();
    names.forEach((name, index) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.set(index * 0.012, 0.8 + index * 0.025, -index * 0.004);
      root.add(bone);
      source.set(name, bone);
    });
    root.updateMatrixWorld(true);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 1, 2, 3], 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([0.4, 0.3, 0.2, 0.1], 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    mesh.bind(new THREE.Skeleton([...source.values()]));
    const originalSkinIndices = Array.from(geometry.getAttribute("skinIndex").array as ArrayLike<number>);
    const originalSkinWeights = Array.from(geometry.getAttribute("skinWeight").array as ArrayLike<number>);
    root.add(mesh);
    root.updateMatrixWorld(true);
    const before = new Map([...source].map(([name, bone]) => [name, bone.matrixWorld.clone()]));
    const result = completeSlBentoHierarchy(root, 1);
    root.updateMatrixWorld(true);
    expect(result.bones.size).toBe(133);
    expect(result.synthesizedBoneCount).toBe(114);
    expect(mesh.skeleton.bones).toHaveLength(133);
    expect(Array.from(geometry.getAttribute("skinIndex").array as ArrayLike<number>)).toEqual(originalSkinIndices);
    expect(Array.from(geometry.getAttribute("skinWeight").array as ArrayLike<number>)).toEqual(originalSkinWeights);
    for (const [name, bone] of source) {
      bone.matrixWorld.elements.forEach((value, index) => expect(value).toBeCloseTo(before.get(name)!.elements[index], 6));
    }
    const report = validateSlBentoRig(root);
    expect(report.mappedCoreJointCount).toBe(19);
    expect(report.missingCoreJointIds).toEqual([]);
    expect(report.hierarchyIssues).toEqual([]);
  });

  it("reparents flattened male AK joints without changing bind-pose world matrices", () => {
    const root = new THREE.Group();
    const names = ["PELVIS", "BELLY", "CHEST", "NECK", "HEAD"];
    const bones = new Map<string, THREE.Bone>();
    names.forEach((name, index) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.set(index * 0.03, 1 + index * 0.2, -index * 0.01);
      root.add(bone);
      bones.set(name, bone);
    });
    root.updateMatrixWorld(true);
    const before = new Map([...bones].map(([name, bone]) => [name, bone.matrixWorld.clone()]));
    const result = normalizeLegacyAkSlHierarchy(root);
    root.updateMatrixWorld(true);
    expect(result.applied).toBe(true);
    expect(result.reparentedCount).toBe(4);
    expect(bones.get("BELLY")?.parent).toBe(bones.get("PELVIS"));
    expect(bones.get("CHEST")?.parent).toBe(bones.get("BELLY"));
    expect(bones.get("HEAD")?.parent).toBe(bones.get("NECK"));
    for (const [name, bone] of bones) {
      bone.matrixWorld.elements.forEach((value, index) => {
        expect(value).toBeCloseTo(before.get(name)!.elements[index], 6);
      });
    }
    expect(normalizeLegacyAkSlHierarchy(root).reparentedCount).toBe(0);
  });

  it("completes the legacy male AK joint set into the full 133-bone Bento hierarchy", () => {
    const root = new THREE.Group();
    const names = ["PELVIS", "BELLY", "CHEST", "NECK", "HEAD",
      "L_CLAVICLE", "L_UPPER_ARM", "L_LOWER_ARM", "mWristLeft", "L_HAND",
      "R_CLAVICLE", "R_UPPER_ARM", "R_LOWER_ARM", "mWristRight", "R_HAND",
      "L_UPPER_LEG", "L_LOWER_LEG", "mAnkleLeft", "R_UPPER_LEG", "R_LOWER_LEG", "mAnkleRight"];
    const source = new Map<string, THREE.Bone>();
    names.forEach((name, index) => { const bone = new THREE.Bone(); bone.name = name; bone.position.set(index * 0.01, 1 + index * 0.02, 0); root.add(bone); source.set(name, bone); });
    root.updateMatrixWorld(true);
    const skinMesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    skinMesh.bind(new THREE.Skeleton([source.get("PELVIS")!]));
    root.add(skinMesh);
    const before = new Map([...source].map(([name, bone]) => [name, bone.matrixWorld.clone()]));
    const result = completeSlBentoHierarchy(root, 1);
    root.updateMatrixWorld(true);
    expect(result.bones.size).toBe(133);
    expect(result.synthesizedBoneCount).toBe(114);
    expect(skinMesh.skeleton.bones).toHaveLength(133);
    expect(skinMesh.skeleton.boneInverses).toHaveLength(133);
    expect(result.bones.get("mPelvis")).toBe(source.get("PELVIS"));
    expect(result.bones.get("mTorso")).toBe(source.get("BELLY"));
    expect(source.get("BELLY")?.parent?.name).toBe("mSpine2");
    expect(source.get("CHEST")?.parent?.name).toBe("mSpine4");
    expect(source.get("L_UPPER_LEG")?.parent?.name).toBe("PELVIS");
    for (const [name, bone] of source) {
      bone.matrixWorld.elements.forEach((value, index) => expect(value).toBeCloseTo(before.get(name)!.elements[index], 6));
    }
  });

  it("is idempotent and completes every distinct imported skin skeleton", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone();
    pelvis.name = "mPelvis";
    root.add(pelvis);
    const first = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    first.bind(new THREE.Skeleton([pelvis]));
    const second = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    second.bind(new THREE.Skeleton([pelvis]));
    root.add(first, second);

    const firstPass = completeSlBentoHierarchy(root, 1);
    const secondPass = completeSlBentoHierarchy(root, 1);
    expect(firstPass.bones.size).toBe(133);
    expect(firstPass.synthesizedBoneCount).toBe(132);
    expect(secondPass.synthesizedBoneCount).toBe(0);
    expect(secondPass.reparentedCount).toBe(0);
    expect(first.skeleton.bones).toHaveLength(133);
    expect(second.skeleton.bones).toHaveLength(133);
    expect(first.skeleton.boneInverses).toHaveLength(133);
    expect(second.skeleton.boneInverses).toHaveLength(133);
    const report = validateSlBentoRig(root);
    expect(report.mappedCoreJointCount).toBe(19);
    expect(report.missingCoreJointIds).toEqual([]);
    expect(report.hierarchyIssues).toEqual([]);
  });


  it("keeps AK head facial joints on the same completed SL skeleton as the Ruth/Roth body", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone(); pelvis.name = "mPelvis";
    const neck = new THREE.Bone(); neck.name = "mNeck";
    const head = new THREE.Bone(); head.name = "mHead";
    const faceRoot = new THREE.Bone(); faceRoot.name = "mFaceRoot";
    const lipCorner = new THREE.Bone(); lipCorner.name = "mFaceLipCornerLeft";
    root.add(pelvis, neck, head, faceRoot, lipCorner);
    neck.add(head);
    head.add(faceRoot);
    faceRoot.add(lipCorner);

    const sharedSkeleton = new THREE.Skeleton([pelvis, neck, head, faceRoot, lipCorner]);
    const bodyGeometry = new THREE.BufferGeometry();
    bodyGeometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 0, 0, 0], 4));
    bodyGeometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0], 4));
    const bodyMesh = new THREE.SkinnedMesh(bodyGeometry, new THREE.MeshBasicMaterial());
    bodyMesh.bind(sharedSkeleton);
    const headGeometry = new THREE.BufferGeometry();
    headGeometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([2, 3, 4, 0], 4));
    headGeometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([0.5, 0.3, 0.2, 0], 4));
    const headMesh = new THREE.SkinnedMesh(headGeometry, new THREE.MeshBasicMaterial());
    headMesh.bind(sharedSkeleton);
    root.add(bodyMesh, headMesh);

    const bodyIndicesBefore = Array.from(bodyGeometry.getAttribute("skinIndex").array as ArrayLike<number>);
    const headIndicesBefore = Array.from(headGeometry.getAttribute("skinIndex").array as ArrayLike<number>);
    completeSlBentoHierarchy(root, 1);

    expect(bodyMesh.skeleton).toBe(headMesh.skeleton);
    expect(bodyMesh.skeleton.bones).toContain(head);
    expect(bodyMesh.skeleton.bones).toContain(faceRoot);
    expect(bodyMesh.skeleton.bones).toContain(lipCorner);
    expect(Array.from(bodyGeometry.getAttribute("skinIndex").array as ArrayLike<number>)).toEqual(bodyIndicesBefore);
    expect(Array.from(headGeometry.getAttribute("skinIndex").array as ArrayLike<number>)).toEqual(headIndicesBefore);
  });

  it("inserts weighted Ruth compatibility aliases into the shared SL motion chain", () => {
    const root = new THREE.Group();
    const make = (name: string, parent: THREE.Object3D): THREE.Bone => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.set(0.01, 0.02, 0.03);
      parent.add(bone);
      return bone;
    };
    const mPelvis = new THREE.Bone(); mPelvis.name = "mPelvis"; root.add(mPelvis);
    const pelvisAlias = make("PELVIS", mPelvis);
    const mSpine1 = make("mSpine1", mPelvis);
    const mSpine2 = make("mSpine2", mSpine1);
    const mTorso = make("mTorso", mSpine2);
    const bellyAlias = make("BELLY", mTorso);
    const mSpine3 = make("mSpine3", mTorso);
    const mSpine4 = make("mSpine4", mSpine3);
    const mChest = make("mChest", mSpine4);
    const chestAlias = make("CHEST", mChest);
    const mNeck = make("mNeck", mChest);
    const neckAlias = make("NECK", mNeck);
    const mHead = make("mHead", mNeck);
    const headAlias = make("HEAD", mHead);
    const faceRoot = make("mFaceRoot", mHead);
    const mCollarLeft = make("mCollarLeft", mChest);
    const collarAlias = make("L_CLAVICLE", mCollarLeft);
    const mShoulderLeft = make("mShoulderLeft", mCollarLeft);
    const upperArmAlias = make("L_UPPER_ARM", mShoulderLeft);
    const mElbowLeft = make("mElbowLeft", mShoulderLeft);
    const lowerArmAlias = make("L_LOWER_ARM", mElbowLeft);
    const mWristLeft = make("mWristLeft", mElbowLeft);
    const handAlias = make("L_HAND", mWristLeft);
    const finger = make("mHandIndex1Left", mWristLeft);
    const mHipLeft = make("mHipLeft", mPelvis);
    const upperLegAlias = make("L_UPPER_LEG", mHipLeft);
    const mKneeLeft = make("mKneeLeft", mHipLeft);
    const lowerLegAlias = make("L_LOWER_LEG", mKneeLeft);
    const mAnkleLeft = make("mAnkleLeft", mKneeLeft);
    const footAlias = make("L_FOOT", mAnkleLeft);
    const foot = make("mFootLeft", mAnkleLeft);

    root.updateMatrixWorld(true);
    const originalBones = [mPelvis, pelvisAlias, mSpine1, mSpine2, mTorso, bellyAlias, mSpine3, mSpine4,
      mChest, chestAlias, mNeck, neckAlias, mHead, headAlias, faceRoot, mCollarLeft, collarAlias,
      mShoulderLeft, upperArmAlias, mElbowLeft, lowerArmAlias, mWristLeft, handAlias, finger,
      mHipLeft, upperLegAlias, mKneeLeft, lowerLegAlias, mAnkleLeft, footAlias, foot];
    const bindWorld = new Map(originalBones.map((bone) => [bone, bone.matrixWorld.clone()]));
    const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    mesh.bind(new THREE.Skeleton(originalBones));
    root.add(mesh);

    const result = completeSlBentoHierarchy(root, 1);
    root.updateMatrixWorld(true);

    expect(result.reparentedCount).toBeGreaterThan(0);
    expect(mSpine1.parent).toBe(pelvisAlias);
    expect(mSpine3.parent).toBe(bellyAlias);
    expect(mNeck.parent).toBe(chestAlias);
    expect(mHead.parent).toBe(neckAlias);
    expect(faceRoot.parent).toBe(headAlias);
    expect(mCollarLeft.parent).toBe(chestAlias);
    expect(mShoulderLeft.parent).toBe(collarAlias);
    expect(mElbowLeft.parent).toBe(upperArmAlias);
    expect(mWristLeft.parent).toBe(lowerArmAlias);
    expect(finger.parent).toBe(handAlias);
    expect(mHipLeft.parent).toBe(pelvisAlias);
    expect(mKneeLeft.parent).toBe(upperLegAlias);
    expect(mAnkleLeft.parent).toBe(lowerLegAlias);
    expect(foot.parent).toBe(footAlias);
    for (const bone of originalBones) {
      bone.matrixWorld.elements.forEach((value, index) => {
        expect(value).toBeCloseTo(bindWorld.get(bone)!.elements[index], 6);
      });
    }
    expect(mesh.skeleton.bones).toContain(faceRoot);
    expect(mesh.skeleton.bones).toContain(finger);
  });

  it("resolves official aliases and prefixed Bento names", () => {
    const root = new THREE.Group();
    const pelvis = new THREE.Bone();
    pelvis.name = "Armature_mPelvis";
    root.add(pelvis);
    expect(indexSlBentoBones(root).get("mPelvis")).toBe(pelvis);
  });
});
