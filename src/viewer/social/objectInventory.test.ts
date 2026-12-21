import { describe, expect, it } from "vitest";
import {
  applyObjectInventoryPermissions,
  createObjectInventoryItem,
  defaultScriptSource,
  filterObjectInventory,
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
});
