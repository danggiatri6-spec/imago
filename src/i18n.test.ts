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
  });
});
