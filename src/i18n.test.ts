import { afterEach, describe, expect, it } from "vitest";
import { loadAppLanguage, saveAppLanguage, translate } from "./i18n";

describe("interface language", () => {
  afterEach(() => {
    Object.defineProperty(globalThis, "window", {
      value: undefined,
      configurable: true,
    });
  });

  it("defaults to English and persists Simplified Chinese", () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } },
      configurable: true,
    });
    expect(loadAppLanguage()).toBe("en");
    saveAppLanguage("zh-CN");
    expect(loadAppLanguage()).toBe("zh-CN");
  });

  it("translates known interface labels and preserves unknown content", () => {
    expect(translate("zh-CN", "Places to explore")).toBe("探索世界");
    expect(translate("en", "✨ 创造")).toBe("✨ Create");
    expect(translate("en", "登录")).toBe("Sign in");
    expect(translate("en", "我的场景")).toBe("My scenes");
    expect(translate("en", "正在加载用户…")).toBe("Loading users…");
    expect(translate("en", "Places to explore")).toBe("Places to explore");
    expect(translate("zh-CN", "A user-created world")).toBe("A user-created world");
    expect(translate("zh-CN", "Keyboard Shortcuts")).toBe("快捷键与键盘操作");
    expect(translate("en", "快捷键与键盘操作")).toBe("Keyboard Shortcuts");
    expect(translate("zh-CN", "Camera Mode")).toBe("视角模式");
    expect(translate("en", "视角模式")).toBe("Camera Mode");
    expect(translate("zh-CN", "Toggle always-run (walk 3.2 m/s, run 5.13 m/s)")).toBe("切换常驻跑步（步行 3.2 m/s，跑步 5.13 m/s）");
    expect(translate("zh-CN", "Editing Shape")).toBe("编辑体型");
    expect(translate("zh-CN", "Editing Skin (PBR)")).toBe("编辑皮肤（PBR）");
    expect(translate("zh-CN", "Body")).toBe("身体");
    expect(translate("zh-CN", "OpenSim parameters")).toBe("OpenSim 参数");
    expect(translate("zh-CN", "Head Size")).toBe("头大小");
    expect(translate("en", "头大小")).toBe("Head Size");
    expect(translate("zh-CN", "Clear-Sky Island")).toBe("晴空海岛");
    expect(translate("zh-CN", "Wave Height")).toBe("海浪大小");
    expect(translate("en", "🌕 满月")).toBe("🌕 Full Moon");
    expect(translate("zh-CN", "Pore and skin-surface normal detail")).toBe("毛孔 / 肌肤法线贴图");
    expect(translate("zh-CN", "Terrain Sculpting")).toBe("地形雕刻");
    expect(translate("en", "地形雕刻")).toBe("Terrain Sculpting");
    expect(translate("zh-CN", "Layered Water Bodies (Ocean + Lakes + Rivers)")).toBe("分层水体共存 (海面 + 湖泊 + 河流)");
    expect(translate("zh-CN", "Terrain preview generated:")).toBe("预览已生成：");
    expect(translate("zh-CN", "Raise Entire Terrain")).toBe("整体抬高");
    expect(translate("zh-CN", "Cloud sync complete:")).toBe("云端同步完成：");
    expect(translate("en", "地块合并失败。")).toBe("Parcel merge failed.");
    expect(translate("zh-CN", "Second Life Object Edit Menu")).toBe("Second Life 物件编辑菜单");
    expect(translate("zh-CN", "Douyin-style mobile camera panel")).toBe("抖音风格移动端拍摄面板");
    expect(translate("zh-CN", "Streaming Method")).toBe("推流方式");
    expect(translate("zh-CN", "Capture History")).toBe("本次拍摄记录");
    expect(translate("zh-CN", "Appearance…")).toBe("外观 Appearance…");
    expect(translate("zh-CN", "Teleport Home")).toBe("传送回家 Teleport Home");
    expect(translate("zh-CN", "🎨 Photo & World Filter Studio")).toBe("🎨 滤镜与世界滤镜工坊");
    expect(translate("zh-CN", "Explore Communities")).toBe("探索兴趣社群");
    expect(translate("zh-CN", "Inventory & Favorites")).toBe("随身物品 & 收藏");
    expect(translate("zh-CN", "Bayfront Main Plaza (Public Town)")).toBe("海湾主广场 (公开城镇)");
  });
});
