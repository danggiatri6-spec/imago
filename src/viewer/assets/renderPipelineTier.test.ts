import { describe, expect, it } from "vitest";
import { detectRenderPipelineProfile } from "./renderPipelineTier";
import {
  clearSimAssetPack,
  exportSimAssetPackManifest,
  importSimAssetPackManifest,
  loadSimAssetPack,
  setSimAssetSlotUrl,
} from "./ponlaiAssetPack";

describe("renderPipelineTier & ponlaiAssetPack", () => {
  it("auto-selects mobile-optimized tier on phones and desktop-ultra on high-end desktops", () => {
    const mobile = detectRenderPipelineProfile(
      {
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148",
        viewportWidth: 390,
        hasCoarsePointer: true,
        hardwareConcurrency: 6,
        deviceMemoryGb: 4,
        webGpuAvailable: false,
      },
      "auto",
    );
    expect(mobile.isMobileDevice).toBe(true);
    expect(mobile.activeTier).toBe("mobile-optimized");
    expect(mobile.budget.lodLevel).toBe(2);
    expect(mobile.budget.grassBladeCount).toBe(5500);

    const desktop = detectRenderPipelineProfile(
      {
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0",
        viewportWidth: 1920,
        hasCoarsePointer: false,
        hardwareConcurrency: 12,
        deviceMemoryGb: 16,
        webGpuAvailable: true,
      },
      "auto",
    );
    expect(desktop.isMobileDevice).toBe(false);
    expect(desktop.activeTier).toBe("desktop-ultra");
    expect(desktop.webGpuAvailable).toBe(true);
    expect(desktop.budget.terrainSegments).toBe(320);
    expect(desktop.budget.shadowMapSize).toBe(2048);
  });

  it("selects the low-budget tier for software WebGL renderers even on desktop hardware", () => {
    const software = detectRenderPipelineProfile(
      {
        userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0",
        viewportWidth: 1920,
        hasCoarsePointer: false,
        hardwareConcurrency: 16,
        deviceMemoryGb: 32,
        webGpuAvailable: false,
        isSoftwareRenderer: true,
      },
      "auto",
    );
    expect(software.isMobileDevice).toBe(false);
    expect(software.isSoftwareRenderer).toBe(true);
    expect(software.activeTier).toBe("mobile-optimized");
    expect(software.budget.grassBladeCount).toBe(5500);
    expect(software.budget.terrainSegments).toBe(144);
  });

  it("binds external GLB/KTX2 asset URLs and round-trips manifest JSON cleanly", () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
      },
    };
    try {
    clearSimAssetPack("sim-ponlai");
    setSimAssetSlotUrl("sim-ponlai", "bambooGlb", "https://cdn.example.com/assets/ponlai_bamboo_draco.glb");
    setSimAssetSlotUrl("sim-ponlai", "cliffAlbedoTex", "https://cdn.example.com/assets/cliff_2k.ktx2");

    const loaded = loadSimAssetPack("sim-ponlai");
    expect(loaded?.slots.bambooGlb?.format).toBe("glb");
    expect(loaded?.slots.cliffAlbedoTex?.format).toBe("ktx2");

    const json = exportSimAssetPackManifest("sim-ponlai");
    clearSimAssetPack("sim-ponlai");
    expect(loadSimAssetPack("sim-ponlai")).toBeNull();

    const imported = importSimAssetPackManifest("sim-ponlai", json);
    expect(imported.slots.bambooGlb?.uri).toBe("https://cdn.example.com/assets/ponlai_bamboo_draco.glb");
    expect(imported.slots.cliffAlbedoTex?.uri).toBe("https://cdn.example.com/assets/cliff_2k.ktx2");
    clearSimAssetPack("sim-ponlai");
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
