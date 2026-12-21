import type { ObjectInventoryItem, ObjectScriptLanguage } from "./favoritesAndSearch";

export function defaultScriptSource(language: ObjectScriptLanguage): string {
  if (language === "lua") return `function on_start()
  print("Hello, world!")
end
`;
  if (language === "mono-csharp") return `using System;

public class ObjectScript
{
    public void OnStart()
    {
        Console.WriteLine("Hello, world!");
    }
}
`;
  return `default
{
    state_entry()
    {
        llOwnerSay("Hello, world!");
    }
}
`;
}

export function createObjectInventoryItem(
  kind: ObjectInventoryItem["kind"],
  index: number,
  id: string,
): ObjectInventoryItem {
  const timestamp = Date.now();
  return kind === "script"
    ? {
        id, kind, name: `New Script ${index}.lsl`, language: "lsl",
        source: defaultScriptSource("lsl"), running: false,
        permissions: { copy: true, modify: true, transfer: false }, updatedAt: timestamp,
      }
    : {
        id, kind, name: `New Notecard ${index}`, body: "",
        permissions: { copy: true, modify: true, transfer: false }, updatedAt: timestamp,
      };
}

export function filterObjectInventory(items: ObjectInventoryItem[], filter: string): ObjectInventoryItem[] {
  const query = filter.trim().toLocaleLowerCase();
  if (!query) return items;
  return items.filter((item) => item.name.toLocaleLowerCase().includes(query) || item.kind.includes(query));
}

export function applyObjectInventoryPermissions(
  items: ObjectInventoryItem[],
  permissions: Partial<NonNullable<ObjectInventoryItem["permissions"]>>,
): ObjectInventoryItem[] {
  const updatedAt = Date.now();
  return items.map((item) => ({
    ...item,
    permissions: {
      copy: permissions.copy ?? item.permissions?.copy ?? true,
      modify: permissions.modify ?? item.permissions?.modify ?? true,
      transfer: permissions.transfer ?? item.permissions?.transfer ?? false,
    },
    updatedAt,
  }));
}

export function scriptFileExtension(language: ObjectScriptLanguage | undefined): string {
  return language === "lua" ? "lua" : language === "mono-csharp" ? "cs" : "lsl";
}

export interface InventoryProjectFile {
  path: string;
  content: string;
}

const ZIP_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = ZIP_CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Build a standards-compliant, uncompressed UTF-8 ZIP archive for IDE handoff. */
export function buildInventoryProjectZip(files: InventoryProjectFile[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;
  const write16 = (view: DataView, offset: number, value: number) => view.setUint16(offset, value, true);
  const write32 = (view: DataView, offset: number, value: number) => view.setUint32(offset, value >>> 0, true);

  for (const file of files) {
    const name = encoder.encode(file.path.replace(/^\/+/, "").replace(/\\/g, "/"));
    const data = encoder.encode(file.content);
    const checksum = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    write32(localView, 0, 0x04034b50);
    write16(localView, 4, 20);
    write16(localView, 6, 0x0800);
    write16(localView, 8, 0);
    write16(localView, 10, 0);
    write16(localView, 12, 0);
    write32(localView, 14, checksum);
    write32(localView, 18, data.length);
    write32(localView, 22, data.length);
    write16(localView, 26, name.length);
    write16(localView, 28, 0);
    local.set(name, 30);
    localParts.push(local, data);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    write32(centralView, 0, 0x02014b50);
    write16(centralView, 4, 20);
    write16(centralView, 6, 20);
    write16(centralView, 8, 0x0800);
    write16(centralView, 10, 0);
    write16(centralView, 12, 0);
    write16(centralView, 14, 0);
    write32(centralView, 16, checksum);
    write32(centralView, 20, data.length);
    write32(centralView, 24, data.length);
    write16(centralView, 28, name.length);
    write16(centralView, 30, 0);
    write16(centralView, 32, 0);
    write16(centralView, 34, 0);
    write16(centralView, 36, 0);
    write32(centralView, 38, 0);
    write32(centralView, 42, localOffset);
    central.set(name, 46);
    centralParts.push(central);
    localOffset += local.length + data.length;
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  write32(endView, 0, 0x06054b50);
  write16(endView, 4, 0);
  write16(endView, 6, 0);
  write16(endView, 8, files.length);
  write16(endView, 10, files.length);
  write32(endView, 12, centralSize);
  write32(endView, 16, localOffset);
  write16(endView, 20, 0);
  const parts = [...localParts, ...centralParts, end];
  const archiveLength = parts.reduce((total, part) => total + part.length, 0);
  const archive = new Uint8Array(archiveLength);
  let archiveOffset = 0;
  for (const part of parts) {
    archive.set(part, archiveOffset);
    archiveOffset += part.length;
  }
  return new Blob([archive.buffer as ArrayBuffer], { type: "application/zip" });
}

export function createInventoryProjectFiles(objectName: string, items: ObjectInventoryItem[]): InventoryProjectFile[] {
  const safeName = objectName.trim().replace(/[^a-z0-9._-]+/gi, "_") || "Object";
  const files: InventoryProjectFile[] = [];
  const usedPaths = new Set<string>();
  for (const item of items) {
    const extension = item.kind === "script" ? scriptFileExtension(item.language) : "txt";
    const base = item.name.replace(/\.[^.]+$/, "").replace(/[^a-z0-9._-]+/gi, "_") || (item.kind === "script" ? "Script" : "Notecard");
    const folder = item.kind === "script" ? "Scripts" : "Notecards";
    let filename = folder + "/" + base + "." + extension;
    let suffix = 2;
    while (usedPaths.has(filename.toLowerCase())) {
      filename = folder + "/" + base + "_" + suffix + "." + extension;
      suffix += 1;
    }
    usedPaths.add(filename.toLowerCase());
    files.push({ path: filename, content: item.kind === "script" ? item.source ?? "" : item.body ?? "" });
  }
  files.push({
    path: "README.md",
    content: "# " + objectName + " — Imago Object Contents\n\nThis project was exported from Imago. Script files are source-only exports; run support depends on the target runtime.\n\n- Object: " + objectName + "\n- Items: " + items.length + "\n- LSL: supported by Imago's built-in interpreter\n- Lua and Mono/C#: source files only; no execution runtime is bundled\n",
  });
  files.push({
    path: ".vscode/settings.json",
    content: JSON.stringify({
      "files.encoding": "utf8",
      "files.eol": "\n",
      "files.associations": { "*.lsl": "cpp", "*.lua": "lua", "*.cs": "csharp", "*.txt": "plaintext" },
    }, null, 2),
  });
  files.push({
    path: safeName + ".imago-inventory.json",
    content: JSON.stringify({ format: "imago-object-inventory", version: 1, objectName, exportedAt: new Date().toISOString(), items }, null, 2),
  });
  return files;
}

/** Legacy inventory records without an explicit flag retain their historical permissive behavior. */
export function isObjectInventoryItemCopyable(item: ObjectInventoryItem): boolean {
  return item.permissions?.copy !== false;
}

export function isObjectInventoryItemModifiable(item: ObjectInventoryItem): boolean {
  return item.permissions?.modify !== false;
}

export function getCopyableObjectInventoryItems(items: ObjectInventoryItem[]): ObjectInventoryItem[] {
  return items.filter(isObjectInventoryItemCopyable);
}
