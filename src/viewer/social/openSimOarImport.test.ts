import { describe, expect, it } from "vitest";
import { readOpenSimOarFile } from "./openSimOarImport";

function tarEntry(name: string, value: string): Uint8Array {
  const data = new TextEncoder().encode(value);
  const blocks = Math.ceil(data.length / 512);
  const output = new Uint8Array(512 + blocks * 512);
  const header = output.subarray(0, 512);
  header.set(new TextEncoder().encode(name).subarray(0, 100), 0);
  header.set(new TextEncoder().encode("0000644\0"), 100);
  header.set(new TextEncoder().encode("0000000\0"), 108);
  header.set(new TextEncoder().encode("0000000\0"), 116);
  header.set(new TextEncoder().encode(data.length.toString(8).padStart(11, "0") + "\0"), 124);
  header.set(new TextEncoder().encode("00000000000\0"), 136);
  header[156] = 48;
  header.set(new TextEncoder().encode("ustar\0"), 257);
  header.set(new TextEncoder().encode("00"), 263);
  let checksum = 0;
  for (const byte of header) checksum += byte;
  header.set(new TextEncoder().encode(checksum.toString(8).padStart(6, "0") + "\0 "), 148);
  output.set(data, 512);
  return output;
}

function makeTar(entries: Array<[string, string]>): File {
  const parts = entries.map(([name, value]) => tarEntry(name, value));
  const total = parts.reduce((sum, part) => sum + part.length, 1024);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return new File([bytes], "sample.oar", { type: "application/octet-stream" });
}

describe("readOpenSimOarFile", () => {
  it("inspects archive metadata, object XML, terrain and asset entries", async () => {
    const file = makeTar([
      ["archive.xml", "<archive><region_name>Test Region</region_name></archive>"],
      ["objects/region/object-1.xml", "<SceneObjectGroup />"],
      ["terrain/region.r32", "heightmap"],
      ["assets/asset-1", "asset-data"],
    ]);
    const result = await readOpenSimOarFile(file);
    expect(result.regionName).toBe("Test Region");
    expect(result.objectXmlFiles).toHaveLength(1);
    expect(result.terrainFiles).toContain("terrain/region.r32");
    expect(result.assetFiles).toContain("assets/asset-1");
    expect(result.entries.length).toBe(4);
    expect(result.warnings).toHaveLength(0);
  });

  it("rejects unsupported file extensions", async () => {
    const file = new File(["not an OAR"], "backup.zip");
    await expect(readOpenSimOarFile(file)).rejects.toThrow("请选择 OpenSim OAR 文件");
  });
});
