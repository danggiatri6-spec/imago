import { describe, expect, it } from "vitest";
import {
  buildPhotoFilterCss,
  createDefaultPhotoFilterPreset,
  createDefaultWorldFilterPreset,
  decodeFilterShareCode,
  encodeFilterShareCode,
} from "./customFilterPresets";
import { MANGA_WORLD_SHADER } from "./WorldFilterPostProcess";

describe("customFilterPresets", () => {
  it("creates world filter presets from built-in templates and round-trips WF1 share codes", () => {
    const preset = createDefaultWorldFilterPreset("霓虹夜雨", "cyberpunk", "Anna");
    preset.price = 18;
    expect(preset.kind).toBe("world-shader");
    expect(preset.worldParams?.templateId).toBe("cyberpunk");

    const code = encodeFilterShareCode(preset);
    expect(code.startsWith("WF1:")).toBe(true);

    const decoded = decodeFilterShareCode(code);
    expect(decoded).not.toBeNull();
    expect(decoded!.name).toBe("霓虹夜雨");
    expect(decoded!.creatorName).toBe("Anna");
    expect(decoded!.price).toBe(18);
    expect(decoded!.worldParams?.bloomIntensity).toBe(preset.worldParams?.bloomIntensity);
  });

  it("creates photo filter presets with valid CSS filter strings and rejects invalid share codes", () => {
    const photo = createDefaultPhotoFilterPreset("日系空气感", "Mira");
    expect(photo.kind).toBe("photo-grade");
    const css = buildPhotoFilterCss(photo.photoParams!);
    expect(css).toContain("brightness(");
    expect(css).toContain("saturate(");

    expect(decodeFilterShareCode("invalid-code")).toBeNull();
    expect(decodeFilterShareCode("WF1:not-valid-base64")).toBeNull();
  });

  it("exposes parameterized custom uniforms in MANGA_WORLD_SHADER", () => {
    expect(MANGA_WORLD_SHADER.uniforms.uUseCustom.value).toBe(0);
    expect(MANGA_WORLD_SHADER.fragmentShader).toContain("uUseCustom");
    expect(MANGA_WORLD_SHADER.fragmentShader).toContain("uCustBloomInt");
    expect(MANGA_WORLD_SHADER.fragmentShader).toContain("uCustShadowTint");
  });
});
