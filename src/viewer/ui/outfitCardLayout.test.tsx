import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildTakeOffState,
  collectOutfitTags,
  loadCustomTags,
  matchesOutfitFilter,
  OUTFIT_CUSTOM_TAGS_KEY,
  parseCustomTags,
  saveCustomTags,
} from "./outfitCardLayout";
import { translate } from "../../i18n";

const component = readFileSync(resolve(process.cwd(), "src/viewer/ui/AvatarOutfitsFloater.tsx"), "utf8");
const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
  };
}

describe("custom outfit tags and card actions", () => {
  it("parses user-defined tags from commas and whitespace", () => {
    expect(parseCustomTags("日常, 赛博，古风  休闲、日常")).toEqual(["日常", "赛博", "古风", "休闲"]);
    expect(parseCustomTags(" , , ")).toEqual([]);
    expect(parseCustomTags("a,b,c,d,e,f,g,h,i,j")).toHaveLength(8);
    expect(parseCustomTags("一二三四五六七八九十一二三四五六七八九十")).toEqual(["一二三四五六七八九十一二三四五六"]);
  });

  it("collects custom tags and tags already used by saved outfits", () => {
    const presets = [
      { id: "1", name: "A", savedAtMs: 1, vrmUrl: null, baseOutfitEquipped: false, outfitTheme: "original", accessories: [], makehumanIds: [], tags: ["日常", "街头"] },
      { id: "2", name: "B", savedAtMs: 2, vrmUrl: null, baseOutfitEquipped: false, outfitTheme: "original", accessories: [], makehumanIds: [], tags: ["赛博"] },
    ];
    expect(collectOutfitTags(presets as never, ["礼服"])).toEqual(["礼服", "日常", "街头", "赛博"]);
    expect(matchesOutfitFilter(presets[0] as never, "tag:街头")).toBe(true);
    expect(matchesOutfitFilter(presets[0] as never, "tag:赛博")).toBe(false);
    expect(matchesOutfitFilter(presets[0] as never, "all")).toBe(true);
  });

  it("persists custom tags to localStorage", () => {
    const storage = memoryStorage();
    expect(saveCustomTags(["日常", "赛博"], storage)).toEqual(["日常", "赛博"]);
    expect(storage.getItem(OUTFIT_CUSTOM_TAGS_KEY)).toContain("赛博");
    expect(loadCustomTags(storage)).toEqual(["日常", "赛博"]);
    expect(loadCustomTags(memoryStorage())).toEqual([]);
  });

  it("takes off clothing while keeping the current avatar body", () => {
    const state = buildTakeOffState({ vrmUrl: "ruth-max://maxine" });
    expect(state.vrmUrl).toBe("ruth-max://maxine");
    expect(state.baseOutfitEquipped).toBe(false);
    expect(state.outfitTheme).toBe("original");
    expect(state.accessories).toEqual([]);
    expect(state.makehumanIds).toEqual([]);
  });

  it("renders left upload/snapshot preview and right Wear / Take Off / Save actions", () => {
    expect(component).toContain('className="ir-outfit-preview-wrap"');
    expect(component).toContain('className="ir-outfit-thumb-btn"');
    expect(component).toContain('title={t("Upload preview image")}');
    expect(component).toContain('className="ir-outfit-snap-btn"');
    expect(component).toContain('accept="image/png,image/jpeg,image/webp"');
    expect(component).toContain('makeOutfitPreviewDataUrl(canvas, 180, 240)');
    expect(component).toContain('{t("Wear")}</button>');
    expect(component).toContain('{t("Take Off")}</button>');
    expect(component).toContain('{t("Save")}</button>');
    expect(component).toContain("buildTakeOffState(");
    expect(component).toContain("filterTags.map((tag)");
    expect(component).toContain("<CustomTagEditor");
    expect(component).not.toContain('"日常"');
    expect(component).not.toContain('"科幻"');
    expect(component).not.toContain('"古风"');
    expect(css).toMatch(/\.ir-outfit-card\s*\{[\s\S]*?grid-template-columns: 104px minmax\(0, 1fr\)/);
    expect(css).toMatch(/\.ir-outfit-thumb-btn\s*\{[\s\S]*?height: 128px/);
  });

  it("translates the new actions into English", () => {
    expect(translate("zh-CN", "Take Off")).toBe("脱掉");
    expect(translate("zh-CN", "Upload preview image")).toBe("点击上传预览图");
    expect(translate("zh-CN", "Custom tags, comma separated")).toBe("自定义标签（逗号分隔）");
    expect(translate("en", "请上传 PNG / JPEG / WebP 图片（≤5MB）")).toBe("Please upload a PNG / JPEG / WebP image (≤5MB)");
  });
});
