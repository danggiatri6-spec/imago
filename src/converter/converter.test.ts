import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  extractColladaImageRefs,
  extractMtlImageRefs,
  findMissingTextures,
  getBasename,
  inspectIngestedFolder,
  type IngestedFileEntry,
} from "./folderReader";
import { computeTargetDimensions } from "./textureCompress";
import { parseXmlString } from "./workerDomShim";
import { autoGroundObject, fixMaterialsForCategory } from "./convert.worker";

function makeMockEntry(relativePath: string, content: string): IngestedFileEntry {
  const name = getBasename(relativePath);
  const bytes = new TextEncoder().encode(content);
  const fakeFile = {
    name,
    size: bytes.byteLength,
    text: async () => content,
    arrayBuffer: async () => bytes.buffer.slice(0),
  } as unknown as File;
  return {
    relativePath,
    basenameLower: name.toLowerCase(),
    name,
    size: bytes.byteLength,
    file: fakeFile,
  };
}

describe("Module 1: Pure-frontend converter pipeline", () => {
  it("extracts <library_images> -> <image> -> <init_from> refs and flags missing textures", async () => {
    const sampleDae = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA version="1.4.1">
  <library_images>
    <image id="bark-img"><init_from>C:\\Users\\SL\\Textures\\Oak_Bark.TGA</init_from></image>
    <image id="leaf-img"><init_from>../textures/Oak_Leaves.png</init_from></image>
  </library_images>
</COLLADA>`;

    const refs = extractColladaImageRefs(sampleDae);
    expect(refs).toEqual(["Oak_Bark.TGA", "Oak_Leaves.png"]);

    const folderEntries = [
      makeMockEntry("tree/oak_phys.dae", "<COLLADA/>"),
      makeMockEntry("tree/oak_high.dae", sampleDae + " ".repeat(500)),
      makeMockEntry("tree/tex/oak_bark.tga", "TGA_DATA"),
    ];

    const inspection = await inspectIngestedFolder(folderEntries);
    expect(inspection.primaryModel?.name).toBe("oak_high.dae");
    expect(inspection.modelCandidates.map((m) => m.name)).toEqual(["oak_high.dae", "oak_phys.dae"]);
    expect(inspection.missingTextures).toEqual(["Oak_Leaves.png"]);
  });

  it("extracts MTL texture references and computes case-insensitive missing files", () => {
    const mtl = `
newmtl Wood
map_Kd textures/Roof_Tiles.jpg
map_Bump -bm 0.5 C:\\assets\\Roof_Normal.PNG
`;
    const refs = extractMtlImageRefs(mtl);
    expect(refs).toEqual(["Roof_Tiles.jpg", "Roof_Normal.PNG"]);
    const missing = findMissingTextures(refs, [{ basenameLower: "roof_tiles.jpg" }]);
    expect(missing).toEqual(["Roof_Normal.PNG"]);
  });

  it("scales textures >1024px proportionally while leaving smaller textures intact", () => {
    expect(computeTargetDimensions(2048, 1024, 1024)).toEqual({ width: 1024, height: 512 });
    expect(computeTargetDimensions(512, 2048, 1024)).toEqual({ width: 256, height: 1024 });
    expect(computeTargetDimensions(1024, 768, 1024)).toEqual({ width: 1024, height: 768 });
  });

  it("parses COLLADA XML cleanly inside workerDomShim without browser DOMParser", () => {
    const doc = parseXmlString(
      `<COLLADA version="1.4.1"><library_images><image id="i1"><init_from>leaf.png</init_from></image></library_images></COLLADA>`,
    );
    const images = doc.getElementsByTagName("image");
    expect(images.length).toBe(1);
    expect(images[0]?.getAttribute("id")).toBe("i1");
    expect(images[0]?.getElementsByTagName("init_from")[0]?.textContent).toBe("leaf.png");
  });

  it("auto-grounds meshes (X/Z centered, min.y = 0) and applies foliage alpha cutout rules", () => {
    const group = new THREE.Group();
    const geom = new THREE.BoxGeometry(2, 4, 2);
    const mat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(10, 5, -6);
    group.add(mesh);

    const size = autoGroundObject(group);
    expect(size.x).toBeCloseTo(2, 4);
    expect(size.y).toBeCloseTo(4, 4);
    expect(size.z).toBeCloseTo(2, 4);

    const groundedBox = new THREE.Box3().setFromObject(group);
    const center = new THREE.Vector3();
    groundedBox.getCenter(center);
    expect(center.x).toBeCloseTo(0, 4);
    expect(center.z).toBeCloseTo(0, 4);
    expect(groundedBox.min.y).toBeCloseTo(0, 4);

    const matCount = fixMaterialsForCategory(group, "foliage");
    expect(matCount).toBe(1);
    expect(mat.transparent).toBe(false);
    expect(mat.alphaTest).toBe(0.5);
    expect(mat.side).toBe(THREE.DoubleSide);
  });
});
