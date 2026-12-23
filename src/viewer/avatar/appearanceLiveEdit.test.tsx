import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  APPEARANCE_FOCUS_EVENT,
  APPEARANCE_FOCUS_LABELS,
  DEFAULT_SL_SHAPE,
  SHAPE_TAB_FOCUS_ZONE,
  SlShapeEditorPanel,
  SlSkinEditorPanel,
  computeSlAppearanceRigMetrics,
  computeSlSkinVisualStyle,
} from "./SlShapeAndSkinEditor";
import { applySlShapeToRig } from "./slShapeLiveRig";
import { computeAppearanceEditFocusPose } from "../camera/slCamera";

const runtime = readFileSync(resolve(process.cwd(), "src/viewer/ViewerRuntime.tsx"), "utf8");
const cameraController = readFileSync(resolve(process.cwd(), "src/viewer/camera/SlCameraController.tsx"), "utf8");
const shapeEditor = readFileSync(resolve(process.cwd(), "src/viewer/avatar/SlShapeAndSkinEditor.tsx"), "utf8");
const vrmAvatar = readFileSync(resolve(process.cwd(), "src/viewer/avatar/VrmAvatar.tsx"), "utf8");

function makeFeatureParts(names: readonly string[]) {
  const parts: Record<string, { object: THREE.Object3D; position: THREE.Vector3; scale: THREE.Vector3 }> = {};
  const root = new THREE.Group();
  for (const name of names) {
    const obj = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8));
    obj.name = name;
    obj.position.set(0.03, 0.12, 0.09);
    root.add(obj);
    parts[name] = { object: obj, position: obj.position.clone(), scale: obj.scale.clone() };
  }
  return { root, parts };
}

describe("live OpenSim / Firestorm Edit Appearance", () => {
  it("frames the edited body region like OpenSim, offset beside the docked editor", () => {
    const avatar = { x: 2, y: 0.5, z: -3 };
    const face = computeAppearanceEditFocusPose(avatar, 0, "eyes", "left");
    const legs = computeAppearanceEditFocusPose(avatar, 0, "legs", "left");
    const full = computeAppearanceEditFocusPose(avatar, 0, "full", "left");
    const right = computeAppearanceEditFocusPose(avatar, 0, "eyes", "right");

    expect(face.target.y).toBeGreaterThan(legs.target.y);
    expect(legs.target.y).toBeGreaterThan(avatar.y);
    expect(Math.hypot(face.position.x - face.target.x, face.position.z - face.target.z))
      .toBeLessThan(Math.hypot(full.position.x - full.target.x, full.position.z - full.target.z));
    // yaw=0 front camera looks along +Z, so screen-right is -X.
    // Editor docked on the left -> look-at shifts screen-left so the avatar appears on the right.
    expect(face.target.x - avatar.x).toBeGreaterThan(0);
    expect(right.target.x - avatar.x).toBeLessThan(0);
    expect(face.position.z).toBeLessThan(avatar.z); // front camera
  });

  it("maps every shape tab to a focus region with localized labels", () => {
    expect(Object.keys(SHAPE_TAB_FOCUS_ZONE)).toEqual([
      "body", "head", "eyes", "ears", "nose", "mouth", "chin", "torso", "legs",
    ]);
    for (const zone of Object.values(SHAPE_TAB_FOCUS_ZONE)) {
      expect(APPEARANCE_FOCUS_LABELS[zone].zh.length).toBeGreaterThan(0);
      expect(APPEARANCE_FOCUS_LABELS[zone].en.length).toBeGreaterThan(0);
    }
  });

  it("drives live per-feature deformation from facial Firestorm Shape sliders", () => {
    const base = computeSlAppearanceRigMetrics(DEFAULT_SL_SHAPE);
    const edited = computeSlAppearanceRigMetrics({
      ...DEFAULT_SL_SHAPE,
      eyeSize: 95,
      eyeSpacing: 90,
      noseWidth: 95,
      lipFullness: 92,
      bigEars: 90,
      chinDepth: 95,
    });
    expect(edited.faceDeform.eyeScale[0]).toBeGreaterThan(base.faceDeform.eyeScale[0]);
    expect(edited.faceDeform.eyeSpacing).toBeGreaterThan(base.faceDeform.eyeSpacing);
    expect(edited.faceDeform.noseScale[0]).toBeGreaterThan(base.faceDeform.noseScale[0]);
    expect(edited.faceDeform.lipScale[1]).toBeGreaterThan(base.faceDeform.lipScale[1]);
    expect(edited.faceDeform.earScale[0]).toBeGreaterThan(base.faceDeform.earScale[0]);
    expect(edited.faceDeform.jawScale[1]).toBeGreaterThan(base.faceDeform.jawScale[1]);
    // External rigs (no named feature parts) still see head-level feedback
    expect(edited.headScale).not.toEqual(base.headScale);
  });

  it("applies live shape changes immediately to named facial parts without drift", () => {
    const { parts } = makeFeatureParts(["eye_L", "eye_R", "nose", "mouth", "ear_L", "jaw"]);
    const bones: Record<string, THREE.Object3D> = {};
    const root = new THREE.Group();

    applySlShapeToRig(bones, root, DEFAULT_SL_SHAPE, parts);
    const noseRestScale = parts.nose.object.scale.clone();
    const mouthRestScale = parts.mouth.object.scale.clone();

    applySlShapeToRig(bones, root, { ...DEFAULT_SL_SHAPE, noseSize: 100, lipFullness: 100 }, parts);
    expect(parts.nose.object.scale.y).toBeGreaterThan(noseRestScale.y);
    expect(parts.mouth.object.scale.y).toBeGreaterThan(mouthRestScale.y);

    // Returning sliders to their prior values restores exact rest transform
    applySlShapeToRig(bones, root, DEFAULT_SL_SHAPE, parts);
    expect(parts.nose.object.scale.equals(noseRestScale)).toBe(true);
    expect(parts.mouth.object.scale.equals(mouthRestScale)).toBe(true);
  });

  it("updates skin tint and gloss live from makeup / face detail sliders", () => {
    const plain = computeSlSkinVisualStyle({ lipstick: 0, wrinkles: 0, freckles: 0 });
    const makeup = computeSlSkinVisualStyle({ lipstick: 85, lipPinkness: 80, wrinkles: 60, freckles: 50 });
    expect(makeup.headColorHex).not.toBe(plain.headColorHex);
    expect(makeup.roughness).not.toBe(plain.roughness);
  });

  it("renders live focus indicators in both Shape and Skin floaters", () => {
    const shapeHtml = renderToStaticMarkup(<SlShapeEditorPanel />);
    expect(shapeHtml).toContain("实时编辑部位");
    expect(shapeHtml).toContain("自动聚焦");
    expect(shapeHtml).toContain("对准部位");
    expect(shapeHtml).toContain("Body Thickness");

    const skinHtml = renderToStaticMarkup(<SlSkinEditorPanel />);
    expect(skinHtml).toContain("实时编辑部位");
    expect(skinHtml).toContain("头部皮肤");
  });

  it("wires appearance focus events into the live camera and keeps the editor draggable", () => {
    expect(shapeEditor).toContain(`export const APPEARANCE_FOCUS_EVENT = "${APPEARANCE_FOCUS_EVENT}"`);
    expect(shapeEditor).toContain("dispatchAppearanceFocus(focusZone)");
    expect(runtime).toContain(`window.addEventListener(APPEARANCE_FOCUS_EVENT, onFocus)`);
    expect(runtime).toContain("appearanceEditFocus={appearanceEditFocus}");
    expect(runtime).toContain('data-imago-window="appearance-editor"');
    expect(runtime).toContain("data-imago-window-header");
    expect(cameraController).toContain("computeAppearanceEditFocusPose(");
    expect(vrmAvatar).toContain("applySlShapeToRig(rig.bones, rig.root, shape, rig.featureParts)");
    expect(vrmAvatar).toContain("applySlShapeToRig(makehumanRig.bones, makehumanRig.root, shape)");
  });
});
