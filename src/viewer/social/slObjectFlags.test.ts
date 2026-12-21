import { describe, expect, it } from "vitest";
import {
  OPENSIM_PERM_EXPORT,
  hasOpenSimExportPermission,
  setOpenSimExportPermission,
} from "./slObjectFlags";

describe("OpenSim export permission bit", () => {
  it("uses the OpenSim-specific 1 << 16 bit", () => {
    expect(OPENSIM_PERM_EXPORT).toBe(65536);
  });
  it("sets and clears export without changing unrelated bits", () => {
    const unrelated = 0b10101;
    const enabled = setOpenSimExportPermission(unrelated, true);
    expect(enabled).toBe(unrelated | 65536);
    expect(hasOpenSimExportPermission(enabled)).toBe(true);
    expect(setOpenSimExportPermission(enabled, false)).toBe(unrelated);
    expect(hasOpenSimExportPermission(unrelated)).toBe(false);
  });
  it("handles missing masks", () => {
    expect(setOpenSimExportPermission(undefined, true)).toBe(65536);
    expect(hasOpenSimExportPermission(undefined)).toBe(false);
  });
});
