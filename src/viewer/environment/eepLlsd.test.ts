import { describe, expect, it } from "vitest";
import { createEepAsset, DEFAULT_DAY_CYCLE } from "./dayCycle";
import { exportEepLlsdXml } from "./eepLlsd";

describe("EEP LLSD XML interchange", () => {
  it("exports an LLSD map with independent sky, water and day-cycle fields", () => {
    const asset = createEepAsset("Ocean & Sky", { sunIntensity: 1.4, waterMode: "ocean" }, DEFAULT_DAY_CYCLE);
    const xml = exportEepLlsdXml(asset);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain("<llsd><map>");
    expect(xml).toContain("<key>sky</key><map>");
    expect(xml).toContain("<key>water</key><map>");
    expect(xml).toContain("<key>dayCycle</key><array>");
    expect(xml).toContain("Ocean &amp; Sky");
    expect(xml).toContain("<real>1.4</real>");
    expect(xml).toContain("<boolean>true</boolean>");
  });

  it("rejects non-finite numeric values rather than writing invalid LLSD", () => {
    const asset = createEepAsset("Invalid", {}, DEFAULT_DAY_CYCLE);
    expect(() => exportEepLlsdXml({ ...asset, sky: { sunIntensity: Number.NaN } })).toThrow("LLSD 不允许 NaN 或 Infinity");
  });
});
