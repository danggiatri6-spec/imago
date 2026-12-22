import { describe, expect, it } from "vitest";
import {
  buildScriptInfoSummary,
  serializeObjectToBackupJson,
  serializeObjectToSlXml,
} from "./objectPieActions";

describe("objectPieActions", () => {
  it("serializes an object to valid escaped SL XML", () => {
    const xml = serializeObjectToSlXml({
      instanceId: "obj-1",
      name: 'Chair & "Lamp" <A>',
      objectKind: "prim",
      x: 1.5,
      y: 2,
      z: -3.25,
      rotY: 0.5,
      scale: 1.2,
      accentHex: "#38bdf8",
      inventory: [{ id: "scr-1", name: "sit.lsl", kind: "script", language: "lsl" }],
    });
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain("Chair &amp; &quot;Lamp&quot; &lt;A&gt;");
    expect(xml).toContain('position x="1.5000" y="2.0000" z="-3.2500"');
    expect(xml).toContain('kind="script" language="lsl">sit.lsl</item>');
  });

  it("serializes an object backup JSON with schema version", () => {
    const json = serializeObjectToBackupJson(
      { instanceId: "obj-2", name: "Pavilion", x: 0, y: 0, z: 0 },
      "2026-12-21T00:00:00.000Z",
    );
    const parsed = JSON.parse(json) as { format: string; exportedAt: string; object: { instanceId: string } };
    expect(parsed.format).toBe("imago-object-backup/v1");
    expect(parsed.exportedAt).toBe("2026-12-21T00:00:00.000Z");
    expect(parsed.object.instanceId).toBe("obj-2");
  });

  it("builds accurate script info summaries for scripted and unscripted objects", () => {
    expect(buildScriptInfoSummary("Table", [], [])).toContain("无运行中脚本");
    const summary = buildScriptInfoSummary(
      "Lounge Chair",
      ["obj-1:scr-1"],
      [{ name: "AVsitter.lsl", language: "lsl" }],
    );
    expect(summary).toContain("运行中 1 个");
    expect(summary).toContain("资产脚本 1 个");
    expect(summary).toContain("AVsitter.lsl (LSL)");
  });
});
