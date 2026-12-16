import { describe, expect, it } from "vitest";
import {
  BUILTIN_EXPRESSION_PACKS,
  captureFaceStateAsExpressionPack,
  convertLegacyClipToExpressionPack,
  getExpressionPackPeakFrame,
  matchFaceStateToExpressionPack,
  sampleExpressionPackFrame,
} from "./expressionPackLibrary";
import { createEmptyVrmLiveFaceState } from "./expressionPackLibrary";

describe("expressionPackLibrary", () => {
  it("contains curated presets across cute, social, meme, and stage categories", () => {
    const categories = new Set(BUILTIN_EXPRESSION_PACKS.map((p) => p.category));
    expect(categories.has("cute")).toBe(true);
    expect(categories.has("social")).toBe(true);
    expect(categories.has("meme")).toBe(true);
    expect(categories.has("stage")).toBe(true);
    expect(BUILTIN_EXPRESSION_PACKS.length).toBeGreaterThanOrEqual(10);
    for (const pack of BUILTIN_EXPRESSION_PACKS) {
      expect(pack.expressionPreset).toBeTruthy();
      expect(pack.gesture).toBeTruthy();
    }
  });

  it("samples smoothstep keyframe values and respects loop vs one-shot", () => {
    const wink = BUILTIN_EXPRESSION_PACKS.find((p) => p.id === "cute-wink")!;
    const mid = sampleExpressionPackFrame(wink, wink.durationSec * 0.5, false);
    expect(mid.activeWeight).toBe(1);
    expect(mid.blinkLeft).toBeGreaterThan(0.85);
    expect(mid.blinkRight).toBeLessThan(0.1);
    expect(mid.happy).toBeGreaterThan(0.85);

    const endOneShot = sampleExpressionPackFrame(wink, wink.durationSec * 2, false);
    expect(endOneShot.blinkLeft).toBe(0);

    const looped = sampleExpressionPackFrame(wink, wink.durationSec * 1.5, true);
    expect(looped.blinkLeft).toBeGreaterThan(0.85);
  });

  it("matches live camera face states to the closest expression pack", () => {
    const winkState = {
      ...createEmptyVrmLiveFaceState(),
      activeWeight: 1,
      happy: 0.9,
      blinkLeft: 0.95,
      blinkRight: 0.05,
      headRoll: -0.15,
    };
    const winkMatch = matchFaceStateToExpressionPack(winkState);
    expect(winkMatch?.item.id).toBe("cute-wink");
    expect(winkMatch?.confidence).toBeGreaterThan(75);

    const shockState = {
      ...createEmptyVrmLiveFaceState(),
      activeWeight: 1,
      surprised: 0.98,
      aa: 0.88,
      headPitch: -0.2,
    };
    const shockMatch = matchFaceStateToExpressionPack(shockState);
    expect(shockMatch?.item.id).toBe("meme-shock");
  });

  it("captures a camera face snapshot and converts legacy clips into custom packs", () => {
    const peak = getExpressionPackPeakFrame(BUILTIN_EXPRESSION_PACKS[0]!);
    expect(peak.mode).toBe("frozen");

    const captured = captureFaceStateAsExpressionPack(peak, "自拍比耶笑", "✌️");
    expect(captured.category).toBe("custom");
    expect(captured.isCustom).toBe(true);
    expect(captured.name).toBe("自拍比耶笑");
    expect(captured.keyframes.length).toBe(4);

    const migrated = convertLegacyClipToExpressionPack({
      id: "clip-1",
      name: "专属表情 #1",
      durationSec: 3,
      frames: [
        { happy: 0.2, aa: 0, blinkLeft: 0, blinkRight: 0, surprised: 0, headPitch: 0, headYaw: 0, headRoll: 0 },
        { happy: 0.9, aa: 0.4, blinkLeft: 1, blinkRight: 0, surprised: 0, headPitch: 0, headYaw: 0.1, headRoll: -0.1 },
      ],
    });
    expect(migrated.category).toBe("custom");
    expect(migrated.keyframes.length).toBe(2);
    expect(migrated.keyframes[1]?.t).toBe(1);
  });
});
