import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = readFileSync(resolve(process.cwd(), "src/viewer/social/TidewaterScannedDebris.tsx"), "utf8");
const vendorSource = readFileSync(resolve(process.cwd(), "src/viewer/social/TidewaterVendorStalls.tsx"), "utf8");
const credits = readFileSync(resolve(process.cwd(), "docs/TIDEWATER_SCANNED_ASSETS.md"), "utf8");

describe("Tidewater scanned CC0 beach debris", () => {
  it("pins the source assets to an immutable upstream commit", () => {
    expect(source).toContain("4811ba48d795197de5621985f404e765c0b7c0ef");
    expect(source).toContain("raw.githubusercontent.com/dgreenheck/tidewater");
  });

  it("loads the four credited Poly Haven scans with their PBR texture channels", () => {
    for (const asset of ["dead_quiver_trunk", "dead_quiver_branch_01", "dead_quiver_branch_02", "lambis_shell"]) {
      expect(source).toContain(asset);
    }
    expect(source).toContain('map: albedo');
    expect(source).toContain('normalMap: normal');
    expect(source).toContain('aoMap: arm');
    expect(source).toContain('roughnessMap: arm');
    expect(source).toContain('metalnessMap: arm');
    expect(source).toContain("new THREE.InstancedMesh");
  });

  it("decodes Tidewater packed vendor props into native Three.js PBR meshes", () => {
    expect(vendorSource).toContain("new Float32Array(buffer, 0, info.vertexCount * info.vertexFloats)");
    expect(vendorSource).toContain("new Uint32Array(buffer, info.indexByteOffset, info.indexCount)");
    expect(vendorSource).toContain("buildPropGeometry");
    expect(vendorSource).toContain("validatePropsIndex(info, buffer.byteLength)");
    expect(vendorSource).toContain("Promise.allSettled([");
    expect(vendorSource).toContain("preparedGeometries.forEach((geometry) => geometry.dispose())");
    expect(vendorSource).toContain("results.forEach((result) => {");
    expect(vendorSource).toContain("prop.vOff + prop.vCount > info.vertexCount");
    expect(vendorSource).toContain("index >= prop.vCount");
    expect(vendorSource).toContain("Three.js aoMap samples G");
    expect(vendorSource).not.toContain("aoMap: arm");
    expect(vendorSource).toContain('info.layers.indexOf("wooden_lantern_01_1")');
    expect(vendorSource).toContain("uv2ByVertex");
    expect(vendorSource).toContain("connected-component glass correction");
    expect(vendorSource).toContain("new THREE.MeshStandardMaterial");
    expect(vendorSource).toContain("TidewaterCC0Prop_");
    expect(vendorSource).toContain("TidewaterFishStandPropCluster");
    expect(vendorSource).toContain("FishStandCorrugatedRoofPanel");
    expect(vendorSource).toContain("FishStandIceChest");
    expect(vendorSource).toContain("FishStandHandPaintedSignBacking");
    expect(vendorSource).toContain("FishStandPriceBoardFace");
    expect(vendorSource).toContain("anchors[placement.site ?? \"chandlery\"]");
    for (const prop of ["WoodenTable_03", "wooden_display_shelves_01", "lifebuoy", "metal_jerrycan_green", "wooden_crate_01", "wooden_cutting_board", "fish_knife", "fishermans_hat"]) {
      expect(vendorSource).toContain(prop);
    }
  });

  it("documents CC0 provenance and the limits of this first integration", () => {
    expect(credits).toContain("CC0 1.0");
    expect(credits).toContain("not a port of Tidewater's WebGPU-specific");
    expect(credits).toContain("are not included by this integration");
  });
});
