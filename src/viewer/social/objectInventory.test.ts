import { describe, expect, it } from "vitest";
import {
  applyObjectInventoryPermissions,
  buildInventoryProjectZip,
  createInventoryProjectFiles,
  createObjectInventoryItem,
  defaultScriptSource,
  filterObjectInventory,
  getCopyableObjectInventoryItems,
  isObjectInventoryItemCopyable,
  isObjectInventoryItemModifiable,
  scriptFileExtension,
} from "./objectInventory";

describe("object inventory", () => {
  it("creates persistent script and notecard records with default permissions", () => {
    const script = createObjectInventoryItem("script", 1, "script-1");
    const notecard = createObjectInventoryItem("notecard", 1, "note-1");
    expect(script).toMatchObject({ id: "script-1", kind: "script", language: "lsl", running: false });
    expect(script.source).toContain("state_entry()");
    expect(notecard).toMatchObject({ id: "note-1", kind: "notecard", body: "" });
    expect(script.permissions).toEqual({ copy: true, modify: true, transfer: false });
  });

  it("provides language-specific starter source and file extensions", () => {
    expect(defaultScriptSource("lsl")).toContain("llOwnerSay");
    expect(defaultScriptSource("lua")).toContain("function on_start");
    expect(defaultScriptSource("mono-csharp")).toContain("public class ObjectScript");
    expect(scriptFileExtension("lsl")).toBe("lsl");
    expect(scriptFileExtension("lua")).toBe("lua");
    expect(scriptFileExtension("mono-csharp")).toBe("cs");
  });

  it("filters inventory by name or kind without mutating source items", () => {
    const items = [
      createObjectInventoryItem("script", 1, "script-1"),
      createObjectInventoryItem("notecard", 1, "note-1"),
    ];
    expect(filterObjectInventory(items, "SCRIPT")).toHaveLength(1);
    expect(filterObjectInventory(items, "notecard")).toHaveLength(1);
    expect(filterObjectInventory(items, "  ")).toHaveLength(2);
    expect(items).toHaveLength(2);
  });

  it("enforces item copy and modify flags while preserving legacy records", () => {
    const copyable = createObjectInventoryItem("script", 1, "copyable");
    const noCopy = { ...createObjectInventoryItem("notecard", 1, "no-copy"), permissions: { copy: false, modify: true, transfer: false } };
    const noModify = { ...createObjectInventoryItem("script", 2, "no-modify"), permissions: { copy: true, modify: false, transfer: false } };
    const legacy = { id: "legacy", kind: "notecard" as const, name: "Legacy" };
    expect(isObjectInventoryItemCopyable(noCopy)).toBe(false);
    expect(isObjectInventoryItemModifiable(noModify)).toBe(false);
    expect(isObjectInventoryItemCopyable(legacy)).toBe(true);
    expect(isObjectInventoryItemModifiable(legacy)).toBe(true);
    expect(getCopyableObjectInventoryItems([copyable, noCopy, noModify, legacy]).map((item) => item.id)).toEqual(["copyable", "no-modify", "legacy"]);
  });

  it("applies batch permissions to every item and returns updated records", () => {
    const items = [
      createObjectInventoryItem("script", 1, "script-1"),
      createObjectInventoryItem("notecard", 1, "note-1"),
    ];
    const updated = applyObjectInventoryPermissions(items, { copy: false, modify: true, transfer: true });
    expect(updated).toHaveLength(2);
    expect(updated.every((item) => item.permissions?.copy === false && item.permissions.modify && item.permissions.transfer)).toBe(true);
    expect(items[0]?.permissions?.copy).toBe(true);
  });

  it("preserves each item's transfer permission when batch copy/modify flags change", () => {
    const transferable = { ...createObjectInventoryItem("script", 1, "transferable"), permissions: { copy: true, modify: true, transfer: true } };
    const restricted = { ...createObjectInventoryItem("notecard", 1, "restricted"), permissions: { copy: true, modify: true, transfer: false } };
    const updated = applyObjectInventoryPermissions([transferable, restricted], { copy: false, modify: false });
    expect(updated[0]?.permissions).toEqual({ copy: false, modify: false, transfer: true });
    expect(updated[1]?.permissions).toEqual({ copy: false, modify: false, transfer: false });
  });

  it("creates a complete IDE project with unique source filenames and VS Code settings", () => {
    const items = [
      { ...createObjectInventoryItem("script", 1, "script-1"), name: "Main Script.lsl", source: "default { state_entry() {} }" },
      { ...createObjectInventoryItem("script", 2, "script-2"), name: "Main Script.lsl", language: "lua", source: "function on_start() end" },
      { ...createObjectInventoryItem("notecard", 1, "note-1"), name: "Read Me", body: "说明内容" },
    ];
    const files = createInventoryProjectFiles("测试物体", items);
    expect(files.map((file) => file.path)).toContain("Scripts/Main_Script.lsl");
    expect(files.map((file) => file.path)).toContain("Scripts/Main_Script.lua");
    expect(files.map((file) => file.path)).toContain("Notecards/Read_Me.txt");
    expect(files.find((file) => file.path === ".vscode/settings.json")?.content).toContain('"*.lsl": "cpp"');
    expect(files.find((file) => file.path === "README.md")?.content).toContain("Lua and Mono/C#");
  });

  it("builds a valid ZIP archive with UTF-8 names and central directory", async () => {
    const blob = buildInventoryProjectZip([
      { path: "脚本/main.lsl", content: "default { state_entry() {} }" },
      { path: "README.md", content: "Imago" },
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    expect(blob.type).toBe("application/zip");
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(new TextDecoder().decode(bytes)).toContain("脚本/main.lsl");
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(bytes.length - 12, true)).toBe(2);
  });
});
