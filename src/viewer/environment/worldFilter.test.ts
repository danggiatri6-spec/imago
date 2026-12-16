import { describe, expect, it } from "vitest";
import { DEFAULT_ENVIRONMENT_SETTINGS } from "./environmentConfig";
import * as THREE from "three";
import { MANGA_WORLD_SHADER, WORLD_FILTER_OPTIONS } from "./WorldFilterPostProcess";
import { classifySceneMeshRole, getVanGoghTier } from "./vanGoghWorldPipeline";

describe("WorldFilterPostProcess", () => {
  it("defaults environment worldFilter to none and exposes manga, vangogh, and semi-realistic options", () => {
    expect(DEFAULT_ENVIRONMENT_SETTINGS.worldFilter).toBe("none");
    expect(DEFAULT_ENVIRONMENT_SETTINGS.worldFilterStrength).toBe(1.0);
    expect(DEFAULT_ENVIRONMENT_SETTINGS.avatarFilterStrength).toBe(1.0);
    const ids = WORLD_FILTER_OPTIONS.map((o) => o.id);
    expect(ids).toEqual(["none", "manga", "manga-color", "anime-clear", "cyberpunk", "dreamcore", "dark-fantasy", "vangogh-impression", "vangogh", "vangogh-dream", "semi-realistic"]);
    const animeClear = WORLD_FILTER_OPTIONS.find((o) => o.id === "anime-clear");
    expect(animeClear?.label).toBe("Anime 清透");
  });

  it("defines valid GLSL uniforms including uWorldStrength and Sobel/halftone shader source", () => {
    expect(MANGA_WORLD_SHADER.uniforms.uColorMode.value).toBe(0);
    expect(MANGA_WORLD_SHADER.uniforms.uWorldStrength.value).toBe(1);
    expect(MANGA_WORLD_SHADER.fragmentShader).toContain("halftoneDot");
    expect(MANGA_WORLD_SHADER.fragmentShader).toContain("inkEdge");
    expect(MANGA_WORLD_SHADER.fragmentShader).toContain("uWorldStrength");
  });

  it("classifies scene roles for Van Gogh world-space brushstrokes and maps 3 Van Gogh tiers", () => {
    expect(getVanGoghTier("vangogh-impression")).toBe(1);
    expect(getVanGoghTier("vangogh")).toBe(2);
    expect(getVanGoghTier("vangogh-dream")).toBe(3);
    expect(getVanGoghTier("none")).toBe(0);

    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(10));
    skyMesh.name = "WorldSkyDome";
    expect(classifySceneMeshRole(skyMesh)).toBe("sky");

    const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 10));
    waterMesh.name = "LocalLakeSurface";
    expect(classifySceneMeshRole(waterMesh)).toBe("water");

    const treeGroup = new THREE.Group();
    treeGroup.name = "SakuraTree";
    const leafMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    treeGroup.add(leafMesh);
    expect(classifySceneMeshRole(leafMesh)).toBe("foliage");
  });
});
