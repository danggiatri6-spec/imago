import { afterEach, describe, expect, it } from "vitest";
import { loadAppLanguage, saveAppLanguage, translate } from "./i18n";

describe("interface language", () => {
  afterEach(() => {
    Object.defineProperty(globalThis, "window", {
      value: undefined,
      configurable: true,
    });
  });

  it("defaults to Simplified Chinese, falls back from legacy bi, and persists English", () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } },
      configurable: true,
    });
    expect(loadAppLanguage()).toBe("zh-CN");
    saveAppLanguage("bi");
    expect(loadAppLanguage()).toBe("zh-CN");
    saveAppLanguage("en");
    expect(loadAppLanguage()).toBe("en");
    saveAppLanguage("zh-CN");
    expect(loadAppLanguage()).toBe("zh-CN");
  });

  it("translates known interface labels and preserves unknown content", () => {
    expect(translate("zh-CN", "Places to explore")).toBe("探索世界");
    expect(translate("en", "Places to explore")).toBe("Places to explore");
    expect(translate("bi", "Places to explore")).toBe("探索世界 / Places to explore");
    expect(translate("bi", "Profile")).toBe("个人资料 / Profile");
    expect(translate("zh-CN", "A user-created world")).toBe("A user-created world");
  });
});
