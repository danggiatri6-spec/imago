import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  SL_ANIMATION_STATE_CATALOG,
  getSlAnimationStateByName,
  getSlAnimationStateByUuid,
  getBundledSlAnimationStates,
  getUnbundledUserSlAnimationStates,
} from "./slAnimationStateCatalog";

describe("Second Life viewer animation state catalog", () => {
  it("contains the current Viewer UUID catalogue with unique names and UUIDs", () => {
    const symbols = new Set<string>();
    const uuids = new Set<string>();
    for (const entry of SL_ANIMATION_STATE_CATALOG) {
      expect(symbols.has(entry.viewerSymbol)).toBe(false);
      expect(uuids.has(entry.uuid.toLowerCase())).toBe(false);
      expect(entry.uuid).toMatch(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
      symbols.add(entry.viewerSymbol);
      uuids.add(entry.uuid.toLowerCase());
    }
    expect(SL_ANIMATION_STATE_CATALOG.length).toBeGreaterThanOrEqual(130);
    expect(SL_ANIMATION_STATE_CATALOG.filter((entry) => entry.userPlayable).length).toBeGreaterThanOrEqual(65);
  });

  it("resolves names and UUIDs case-insensitively", () => {
    const walk = getSlAnimationStateByName("walk");
    expect(walk?.uuid).toBe("6ed24bd8-91aa-4b12-ccc7-c97c857ab4e0");
    expect(getSlAnimationStateByUuid(walk!.uuid.toUpperCase())?.name).toBe("walk");
  });

  it("only marks BVH clips as bundled when the asset exists in the app", () => {
    const bundled = getBundledSlAnimationStates();
    expect(bundled.length).toBe(14);
    for (const entry of bundled) {
      expect(entry.bvhFile).toBeDefined();
      expect(fs.existsSync(path.resolve(process.cwd(), "public/animations/sl", entry.bvhFile!))).toBe(true);
    }
    expect(getUnbundledUserSlAnimationStates().length).toBeGreaterThan(0);
  });
});
