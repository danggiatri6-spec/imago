export const IMSKIN_FORMAT = "imago.skin";
export const IMSKIN_VERSION = 1;
export const MAKEHUMAN_UV_STANDARD = "makehuman-base-uv-v1";

export interface ImSkinManifest {
  format: typeof IMSKIN_FORMAT;
  version: typeof IMSKIN_VERSION;
  id: string;
  name: string;
  assetType: "skin";
  bodyCompatibility: {
    standard: "makehuman";
    uvStandard: string;
    policy: "exact-uv-match";
  };
  texture: {
    path: string;
    mimeType: string;
    width: number;
    height: number;
    byteSize: number;
  };
  createdAt: string;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function put16(view: DataView, offset: number, value: number): void { view.setUint16(offset, value, true); }
function put32(view: DataView, offset: number, value: number): void { view.setUint32(offset, value >>> 0, true); }

function zipStored(entries: Array<{ name: string; data: Uint8Array }>): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    put32(lv, 0, 0x04034b50); put16(lv, 4, 20); put16(lv, 6, 0x0800);
    put16(lv, 8, 0); put16(lv, 10, 0); put16(lv, 12, 0);
    put32(lv, 14, crc); put32(lv, 18, entry.data.length); put32(lv, 22, entry.data.length);
    put16(lv, 26, name.length); put16(lv, 28, 0); local.set(name, 30);
    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    put32(cv, 0, 0x02014b50); put16(cv, 4, 20); put16(cv, 6, 20);
    put16(cv, 8, 0x0800); put16(cv, 10, 0); put16(cv, 12, 0); put16(cv, 14, 0);
    put32(cv, 16, crc); put32(cv, 20, entry.data.length); put32(cv, 24, entry.data.length);
    put16(cv, 28, name.length); put16(cv, 30, 0); put16(cv, 32, 0);
    put16(cv, 34, 0); put16(cv, 36, 0); put32(cv, 38, 0); put32(cv, 42, offset);
    central.set(name, 46); centralParts.push(central);
    offset += local.length + entry.data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  put32(ev, 0, 0x06054b50); put16(ev, 4, 0); put16(ev, 6, 0);
  put16(ev, 8, entries.length); put16(ev, 10, entries.length);
  put32(ev, 12, centralSize); put32(ev, 16, offset); put16(ev, 20, 0);
  return new Blob([...localParts, ...centralParts, end], { type: "application/vnd.imago.skin+zip" });
}

export async function createImSkinPackage(
  file: File,
  details: { id: string; name: string; width: number; height: number; createdAt: number },
): Promise<Blob> {
  const extension = file.type === "image/png" ? "png" : file.type === "image/jpeg" ? "jpg" : "webp";
  const texturePath = `textures/albedo.${extension}`;
  const manifest: ImSkinManifest = {
    format: IMSKIN_FORMAT,
    version: IMSKIN_VERSION,
    id: details.id,
    name: details.name,
    assetType: "skin",
    bodyCompatibility: {
      standard: "makehuman",
      uvStandard: MAKEHUMAN_UV_STANDARD,
      policy: "exact-uv-match",
    },
    texture: {
      path: texturePath,
      mimeType: file.type,
      width: details.width,
      height: details.height,
      byteSize: file.size,
    },
    createdAt: new Date(details.createdAt).toISOString(),
  };
  const encoder = new TextEncoder();
  return zipStored([
    { name: "manifest.json", data: encoder.encode(JSON.stringify(manifest, null, 2)) },
    { name: texturePath, data: new Uint8Array(await file.arrayBuffer()) },
  ]);
}
