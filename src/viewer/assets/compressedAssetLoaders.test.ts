import { describe, expect, it } from "vitest";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  configureCompressedGltfLoader,
  validateCompressedAssetBudget,
} from "./compressedAssetLoaders";

describe("Compressed Asset Pipeline (Draco / Meshopt / KTX2)", () => {
  it("attaches Draco, KTX2, and Meshopt decoders cleanly onto GLTFLoader", () => {
    const loader = new GLTFLoader();
    const handles = configureCompressedGltfLoader(loader);
    expect(handles.meshoptEnabled).toBe(true);
    expect(handles.dracoLoader).toBeDefined();
    expect(handles.ktx2Loader).toBeDefined();
    handles.dispose();
  });

  it("validates mobile vs desktop VRAM, Draw Call, and compression budgets", () => {
    const okMobile = validateCompressedAssetBudget(
      {
        assetId: "avatar-vrm-ktx2",
        meshCompression: "meshopt",
        textureCompression: "ktx2",
        fileSizeKb: 3800,
        estimatedVramMb: 28,
        triangles: 42_000,
        drawCalls: 24,
      },
      "mobile",
    );
    expect(okMobile.passed).toBe(true);
    expect(okMobile.warnings).toHaveLength(0);

    const overMobile = validateCompressedAssetBudget(
      {
        assetId: "uncompressed-city",
        meshCompression: "none",
        textureCompression: "png",
        fileSizeKb: 14_500,
        estimatedVramMb: 96,
        triangles: 140_000,
        drawCalls: 130,
      },
      "mobile",
    );
    expect(overMobile.passed).toBe(false);
    expect(overMobile.errors.length).toBeGreaterThanOrEqual(3);
    expect(overMobile.warnings.length).toBe(2);
  });
});
