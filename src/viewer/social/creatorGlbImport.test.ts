import { describe, expect, it } from "vitest";
import {
  createPlacedGlbObject,
  formatGlbFileSize,
  stripGlbExtension,
  validateGlbFile,
  stripMeshExtension,
  validateGlbUrl,
  validateMeshFile,
  validateMeshUrl,
} from "./creatorGlbImport";

describe("creatorGlbImport", () => {
  it("validates .glb files and rejects non-glb or empty files", () => {
    expect(validateGlbFile("chair.glb", 1024).valid).toBe(true);
    expect(validateGlbFile("STATUE.GLB", 4096).valid).toBe(true);
    expect(validateGlbFile("avatar.vrm", 1024).valid).toBe(false);
    expect(validateGlbFile("empty.glb", 0).valid).toBe(false);
  });

  it("validates remote and blob .glb URLs", () => {
    expect(validateGlbUrl("https://cdn.example.com/assets/sofa.glb").valid).toBe(true);
    expect(validateGlbUrl("blob:https://world.local/1234-5678").valid).toBe(true);
    expect(validateGlbUrl("https://cdn.example.com/assets/sofa.obj").valid).toBe(false);
    expect(validateGlbUrl("not-a-url").valid).toBe(false);
  });

  it("formats file sizes, strips .glb extension, and creates custom-glb placed objects", () => {
    expect(formatGlbFileSize(512)).toBe("512 B");
    expect(formatGlbFileSize(2048)).toBe("2.0 KB");
    expect(formatGlbFileSize(2 * 1024 * 1024)).toBe("2.00 MB");
    expect(stripGlbExtension("NordicChair.GLB")).toBe("NordicChair");

    const placed = createPlacedGlbObject(
      {
        id: "glb-asset-1",
        name: "NordicChair",
        fileName: "NordicChair.glb",
        url: "blob:https://world.local/chair",
        sizeBytes: 2048,
        isBlobUrl: true,
        importedAtIso: "2026-12-12T00:00:00.000Z",
      },
      { x: 2.5, y: 0.4, z: -3.0 },
      "test1",
    );

    expect(placed.instanceId).toBe("obj-glb-test1");
    expect(placed.objectKind).toBe("custom-glb");
    expect(placed.glbUrl).toBe("blob:https://world.local/chair");
    expect(placed.x).toBe(2.5);
    expect(placed.y).toBe(0.4);
    expect(placed.z).toBe(-3.0);
  });

  it("supports validating all major 3D mesh formats for creator import", () => {
    for (const ext of [".glb", ".gltf", ".obj", ".fbx", ".stl", ".ply", ".dae", ".3ds", ".usdz", ".3mf", ".amf", ".wrl"]) {
      expect(validateMeshFile(`model${ext}`, 2048).valid).toBe(true);
      expect(validateMeshUrl(`https://cdn.example.com/assets/model${ext}`).valid).toBe(true);
    }
    expect(validateMeshFile("texture.png", 1024).valid).toBe(false);
    expect(stripMeshExtension("spaceship.fbx")).toBe("spaceship");
  });
});
