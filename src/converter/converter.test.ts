import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  extractColladaImageRefs,
  extractGltfExternalRefs,
  extractMtlImageRefs,
  findMissingTextures,
  getBasename,
  inspectIngestedFolder,
  type IngestedFileEntry,
} from "./folderReader";
import { computeTargetDimensions } from "./textureCompress";
import { parseXmlString } from "./workerDomShim";
import { autoGroundObject, countSceneTriangles, fixMaterialsForCategory } from "./convert.worker";
import { readZipFileToEntries, parseZipCentralDirectory } from "./zipReader";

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

/**
 * Minimal stored (method 0) ZIP builder for deterministic unit tests without external deps.
 */
function buildStoredZip(
  files: Array<{ name: string; content: string; flags?: number; fakeUncompressedSize?: number }>,
): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = encoder.encode(f.name);
    const dataBytes = encoder.encode(f.content);
    const flags = f.flags ?? 0;
    const uncompSize = f.fakeUncompressedSize ?? dataBytes.byteLength;

    const local = new Uint8Array(30 + nameBytes.byteLength + dataBytes.byteLength);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint32(18, dataBytes.byteLength, true);
    lv.setUint32(22, uncompSize, true);
    lv.setUint16(26, nameBytes.byteLength, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.byteLength);
    localParts.push(local);

    const cd = new Uint8Array(46 + nameBytes.byteLength);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, 0, true); // stored
    cv.setUint32(20, dataBytes.byteLength, true);
    cv.setUint32(24, uncompSize, true);
    cv.setUint16(28, nameBytes.byteLength, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    centralParts.push(cd);

    offset += local.byteLength;
  }

  const cdOffset = offset;
  const cdSize = centralParts.reduce((s, p) => s + p.byteLength, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdOffset, true);

  const total = cdOffset + cdSize + 22;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  return out;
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

  it("extracts external buffer/image refs from .gltf JSON and recognizes FBX/STL/PLY", async () => {
    const gltf = JSON.stringify({
      buffers: [{ uri: "scene.bin" }, { uri: "data:application/octet-stream;base64,AA==" }],
      images: [{ uri: "textures/albedo.png" }, { uri: "data:image/png;base64,AA==" }],
    });
    expect(extractGltfExternalRefs(gltf)).toEqual(["scene.bin", "albedo.png"]);

    const entries = [
      makeMockEntry("pack/part.stl", "solid a\nendsolid a"),
      makeMockEntry("pack/hero.fbx", "Kaydara FBX Binary" + "x".repeat(200)),
      makeMockEntry("pack/scan.ply", "ply\nformat ascii 1.0\nend_header\n"),
    ];
    const inspection = await inspectIngestedFolder(entries);
    expect(inspection.format).toBe("fbx");
    expect(inspection.modelCandidates.map((m) => m.name)).toEqual(["hero.fbx", "part.stl", "scan.ply"]);
  });

  it("extracts valid 3D assets from ZIP while filtering junk/traversal and blocking bombs/encryption", async () => {
    const zipBytes = buildStoredZip([
      { name: "model/chair.obj", content: "v 0 0 0\n" },
      { name: "model/tex/wood.png", content: "PNG" },
      { name: "__MACOSX/model/._chair.obj", content: "junk" },
      { name: "../evil.obj", content: "traversal" },
      { name: "model/payload.exe", content: "MZ" },
    ]);
    const cd = parseZipCentralDirectory(zipBytes);
    expect(cd.length).toBe(5);

    const mockZipFile = {
      name: "chair.zip",
      size: zipBytes.byteLength,
      arrayBuffer: async () => zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength),
    } as unknown as File;

    const extracted = await readZipFileToEntries(mockZipFile);
    expect(extracted.map((e) => e.relativePath)).toEqual(["model/chair.obj", "model/tex/wood.png"]);

    // Encrypted ZIP must be rejected
    const encryptedBytes = buildStoredZip([{ name: "secret.obj", content: "v 0 0 0", flags: 0x1 }]);
    const encryptedFile = {
      name: "secret.zip",
      size: encryptedBytes.byteLength,
      arrayBuffer: async () =>
        encryptedBytes.buffer.slice(encryptedBytes.byteOffset, encryptedBytes.byteOffset + encryptedBytes.byteLength),
    } as unknown as File;
    await expect(readZipFileToEntries(encryptedFile)).rejects.toThrow(/加密/);

    // Zip Bomb (uncompressed header exceeds limit) must be rejected before decompression
    const bombBytes = buildStoredZip([
      { name: "huge.obj", content: "v 0 0 0", fakeUncompressedSize: 900 * 1024 * 1024 },
    ]);
    const bombFile = {
      name: "bomb.zip",
      size: bombBytes.byteLength,
      arrayBuffer: async () =>
        bombBytes.buffer.slice(bombBytes.byteOffset, bombBytes.byteOffset + bombBytes.byteLength),
    } as unknown as File;
    await expect(readZipFileToEntries(bombFile)).rejects.toThrow(/解压后体积超过安全上限/);

    // Forged small uncompressedSize header must still be caught by actual output accounting
    const forgedBytes = buildStoredZip([
      { name: "large.obj", content: "v 0 0 0\n".repeat(2048), fakeUncompressedSize: 1 },
    ]);
    const forgedFile = {
      name: "forged.zip",
      size: forgedBytes.byteLength,
      arrayBuffer: async () =>
        forgedBytes.buffer.slice(forgedBytes.byteOffset, forgedBytes.byteOffset + forgedBytes.byteLength),
    } as unknown as File;
    await expect(readZipFileToEntries(forgedFile, { maxUncompressedBytes: 1024 })).rejects.toThrow(
      /解压后体积超过安全上限/,
    );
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

  it("auto-grounds meshes (X/Z centered, min.y = 0), counts triangles, and applies foliage alpha cutout rules", () => {
    const group = new THREE.Group();
    const geom = new THREE.BoxGeometry(2, 4, 2);
    const mat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(10, 5, -6);
    group.add(mesh);

    expect(countSceneTriangles(group)).toEqual({ meshCount: 1, triangleCount: 12 });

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
