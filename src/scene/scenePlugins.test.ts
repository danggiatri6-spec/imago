import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { EnvironmentManager, SHOWCASE_ENV_PRESETS } from "./EnvironmentManager";
import { ForestInstancer, generateForestTransforms } from "./ForestInstancer";
import { ScaleReference, SCALE_REFERENCE_HEIGHT_METERS } from "./ScaleReference";
import { InteractionRunner } from "./InteractionRunner";

describe("Module 2: Main Viewer Scene Enhancement Plugins", () => {
  it("EnvironmentManager defines 4 lightweight presets with /public-env/ HDRI paths and FogExp2", () => {
    expect(SHOWCASE_ENV_PRESETS.map((p) => p.id)).toEqual([
      "sunny-meadow",
      "coastal-water",
      "dusk-night",
      "minimal-studio",
    ]);
    for (const p of SHOWCASE_ENV_PRESETS) {
      expect(p.hdriPath.startsWith("/public-env/")).toBe(true);
    }

    const scene = new THREE.Scene();
    const env = new EnvironmentManager(scene);
    env.attach("coastal-water");
    expect(scene.fog).toBeInstanceOf(THREE.FogExp2);
    expect(env.getPreset()).toBe("coastal-water");
    env.dispose();
  });

  it("ForestInstancer places 40-60 trees within 30m radius with 5m central clearing and 0.8-1.2 scale", () => {
    const transforms = generateForestTransforms({ count: 50, outerRadius: 30, innerClearingRadius: 5, seed: 42 });
    expect(transforms.length).toBe(50);
    for (const tf of transforms) {
      const dist = Math.hypot(tf.x, tf.z);
      expect(dist).toBeGreaterThanOrEqual(4.99);
      expect(dist).toBeLessThanOrEqual(30.01);
      expect(tf.rotY).toBeGreaterThanOrEqual(0);
      expect(tf.rotY).toBeLessThanOrEqual(Math.PI * 2);
      expect(tf.scale).toBeGreaterThanOrEqual(0.8);
      expect(tf.scale).toBeLessThanOrEqual(1.2);
    }

    const scene = new THREE.Scene();
    const tree = new THREE.Mesh(new THREE.ConeGeometry(1, 3, 6), new THREE.MeshStandardMaterial());
    const instancer = new ForestInstancer(scene);
    const created = instancer.buildFromSource(tree, { count: 48 });
    expect(created).toBe(48);
    expect(instancer.isEnabled()).toBe(true);
    instancer.dispose();
  });

  it("ScaleReference creates an exact 1.8m humanoid figure", () => {
    const scene = new THREE.Scene();
    const scaleRef = new ScaleReference(scene, [0, 0, 0]);
    scaleRef.setVisible(true);
    expect(scaleRef.isVisible()).toBe(true);

    const box = new THREE.Box3().setFromObject(scaleRef.getObject());
    expect(box.min.y).toBeCloseTo(0, 1);
    expect(box.max.y).toBeCloseTo(SCALE_REFERENCE_HEIGHT_METERS, 1);
    scaleRef.dispose();
  });

  it("InteractionRunner stays silent on empty config and binds door/light/texture-hud rules", () => {
    const root = new THREE.Group();
    const door = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.1), new THREE.MeshStandardMaterial());
    door.name = "Front_Door";
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2), new THREE.MeshStandardMaterial());
    lamp.name = "Porch_Light";
    root.add(door, lamp);

    const fakeEl = {
      addEventListener: () => {},
      removeEventListener: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    } as unknown as HTMLElement;

    const runner = new InteractionRunner(root, new THREE.PerspectiveCamera(), fakeEl);
    expect(runner.applyConfig({})).toBe(false);

    const ok = runner.applyConfig({
      interactions: [
        { type: "door", targetName: "Front_Door", openAngleDeg: 90 },
        { type: "light", targetName: "Porch_Light", defaultOn: true },
        {
          type: "texture-hud",
          title: "Seasons",
          variants: [
            { id: "spring", label: "Spring", tintColor: "#ffffff" },
            { id: "autumn", label: "Autumn", tintColor: "#d97706" },
          ],
        },
      ],
    });
    expect(ok).toBe(true);
    expect(runner.getHudGroups().length).toBe(1);
    runner.selectHudVariant(0, "autumn");
    expect(runner.getHudGroups()[0]?.activeId).toBe("autumn");
    runner.dispose();
  });
});
