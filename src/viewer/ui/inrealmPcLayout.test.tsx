import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  getIrChatChannelClass,
  getIrPanelSide,
  getVisibleIrRailItems,
  IR_RAIL_ITEMS,
  toggleIrPanel,
} from "./inrealmPcLayout";
import { InRealmChatCapsule } from "./InRealmChatCapsule";
import { InRealmRailIcon } from "./InRealmIcons";
import {
  exportOutfitShareCode,
  importOutfitShareCode,
  isSafeOutfitPreviewUrl,
  saveOutfitPreset,
  toggleOutfitFavorite,
  updateOutfitPreset,
} from "../social/outfitPresetsStore";
import { translate } from "../../i18n";

const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
const minimalShell = readFileSync(resolve(process.cwd(), "src/viewer/ui/InRealmMinimalShell.tsx"), "utf8");
const desktopShell = readFileSync(resolve(process.cwd(), "src/viewer/ui/SlDesktopShell.tsx"), "utf8");
const chatSource = readFileSync(resolve(process.cwd(), "src/viewer/ui/InRealmChatCapsule.tsx"), "utf8");
const avatarFloater = readFileSync(resolve(process.cwd(), "src/viewer/ui/AvatarOutfitsFloater.tsx"), "utf8");
const sidePanels = readFileSync(resolve(process.cwd(), "src/viewer/ui/InRealmSidePanels.tsx"), "utf8");
const viewerRuntime = readFileSync(resolve(process.cwd(), "src/viewer/ViewerRuntime.tsx"), "utf8");

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
  };
}

describe("InRealm PC minimal layout", () => {
  it("exposes exactly 7 unique rail entries in the specified order", () => {
    expect(IR_RAIL_ITEMS.map((item) => item.id)).toEqual([
      "avatar", "inventory", "places", "camera", "move", "build", "menu",
    ]);
    expect(IR_RAIL_ITEMS.filter((item) => item.atBottom).map((item) => item.id)).toEqual(["menu"]);
    const inventory = IR_RAIL_ITEMS.find((item) => item.id === "inventory")!;
    expect(inventory.labelEn).toBe("My Inventory");
    expect(inventory.labelZh).toContain("Inventory");
  });

  it("docks the first panel beside the rail and the second on the right", () => {
    const first = toggleIrPanel([], "avatar");
    expect(first).toEqual(["avatar"]);
    expect(getIrPanelSide(first, "avatar")).toBe("left");

    const second = toggleIrPanel(first, "inventory");
    expect(second).toEqual(["avatar", "inventory"]);
    expect(getIrPanelSide(second, "avatar")).toBe("left");
    expect(getIrPanelSide(second, "inventory")).toBe("right");

    const third = toggleIrPanel(second, "camera");
    expect(third).toEqual(["inventory", "camera"]);
    expect(toggleIrPanel(third, "camera")).toEqual(["inventory"]);
  });

  it("always docks Build Inspector and Menu on the right", () => {
    const panels = toggleIrPanel(["avatar"], "build");
    expect(getIrPanelSide(panels, "build")).toBe("right");
    expect(toggleIrPanel(panels, "menu")).toContain("menu");
    expect(getIrPanelSide(["menu"], "menu")).toBe("right");
  });

  it("hides avatar, assets and build for signed-out Explorers", () => {
    const explorer = getVisibleIrRailItems(false).map((item) => item.id);
    expect(explorer).toEqual(["places", "camera", "move", "menu"]);
    expect(getVisibleIrRailItems(true)).toHaveLength(7);
  });

  it("uses cool blue / white active styling and avoids green highlights", () => {
    expect(css).toMatch(/\.ir-rail-btn\.active\s*\{[\s\S]*?--ir-blue[\s\S]*?--ir-ice[\s\S]*?#ffffff/);
    expect(css).toMatch(/\.ir-tab\.active\s*\{[\s\S]*?rgba\(77, 163, 255/);
    const irSection = css.slice(css.indexOf("InRealm (里界) PC Minimal Layout"));
    expect(irSection).not.toMatch(/34d399|4ade80|2dd4bf|10b981|16a34a/);
    expect(css).toMatch(/@media \(max-width: 900px\)[\s\S]*?\.ir-rail[\s\S]*?flex-direction: row/);
  });

  it("has no persistent top menu tree or bottom toolbar in the minimal shell", () => {
    expect(minimalShell).toContain('className="ir-rail"');
    expect(minimalShell).toContain('<InRealmChatCapsule');
    expect(minimalShell).toContain('className="ir-top-hover-zone"');
    expect(minimalShell).not.toContain('className="sl-bottom-dock"');
    expect(minimalShell).not.toContain('className="fs-top-stack"');
    expect(minimalShell).not.toContain('className="sl-side-floater-bar"');
  });

  it("keeps the classic top toolbar above the minimal rail with wider panels and modern icons", () => {
    expect(desktopShell).toContain("ir-with-classic-top");
    expect(desktopShell).toContain('className="fs-top-stack"');
    expect(desktopShell).toContain("{minimalShellNode}");
    expect(css).toContain("--ir-rail-w: 48px;");
    expect(css).toContain("--ir-panel-w: clamp(340px, 30vw, 400px);");
    expect(css).toMatch(/\.ir-with-classic-top \.ir-rail\s*\{[\s\S]*?--ir-top-offset/);
    expect(css).toMatch(/\.ir-rail-btn\.active::after\s*\{[\s\S]*?border-radius: 50%/);
    for (const icon of IR_RAIL_ITEMS) {
      const html = renderToStaticMarkup(<InRealmRailIcon name={icon.icon} />);
      expect(html).toContain('viewBox="0 0 24 24"');
      expect(html).toContain('stroke-width="1.8"');
      expect(html).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    }
  });

  it("shows exactly one close button per docked panel in a compact frozen titlebar", () => {
    const titlebarBlock = minimalShell.slice(
      minimalShell.indexOf('<div className="ir-docked-titlebar" data-imago-window-header>'),
      minimalShell.indexOf('<div className="ir-docked-content">'),
    );
    expect((titlebarBlock.match(/data-imago-window-close/g) ?? []).length).toBe(1);
    expect((titlebarBlock.match(/✕/g) ?? []).length).toBe(1);
    expect((minimalShell.match(/className="ir-docked-titlebar"/g) ?? []).length).toBe(1);
    expect(minimalShell).toContain('<div className="ir-docked-titlebar" data-imago-window-header>');
    expect(minimalShell).toContain('className="ir-title-tabs"');
    expect(avatarFloater).not.toContain("ir-panel-x");
    expect(avatarFloater).not.toContain("onClose");
    expect(sidePanels).not.toContain("ir-panel-x");
    expect(sidePanels).not.toContain("onClose");
    expect(css).toMatch(/\.ir-docked-titlebar\s*\{[\s\S]*?min-height: 30px[\s\S]*?padding: 3px 6px 3px 10px/);
    expect(css).toMatch(/\.ir-docked-titlebar \[data-imago-window-close\]\s*\{[\s\S]*?22px/);
    expect(css).not.toContain(".ir-tab-row");
  });
});

describe("My Outfits menu routing", () => {
  it("opens the Avatar rail directly on the saved outfits tab in minimal layout", () => {
    expect(viewerRuntime).toContain('detail: { id: "avatar", avatarTab: "outfits" }');
    expect(minimalShell).toContain('detail.avatarTab');
    expect(minimalShell).toContain('setAvatarTab(detail.avatarTab)');
    expect(minimalShell).toContain('setOpenPanels((cur) => cur.includes("avatar") ? cur : toggleIrPanel(cur, "avatar"))');
  });

  it("keeps My Outfits action distinct from the ordinary Outfit action", () => {
    const ordinary = viewerRuntime.slice(viewerRuntime.indexOf('case "me.appearance.outfit":'), viewerRuntime.indexOf('case "me.appearance.myOutfit":'));
    const saved = viewerRuntime.slice(viewerRuntime.indexOf('case "me.appearance.myOutfit":'), viewerRuntime.indexOf('case "me.appearance.hover":'));
    expect(ordinary).toContain('setAvatarStudioTabRequest({ tab: "outfit"');
    expect(saved).toContain('avatarTab: "outfits"');
    expect(saved).toContain("已保存穿搭");
  });
});

describe("Friends menu search routing", () => {
  it("opens the Places rail panel and focuses its search field in the minimal layout", () => {
    expect(viewerRuntime).toContain('new CustomEvent("inrealm:open-rail-panel", { detail: "places" })');
    expect(viewerRuntime).toContain('document.querySelector<HTMLInputElement>(".ir-minimal-shell .ir-search")?.focus()');
    expect(sidePanels).toContain('aria-label={t("Search places or people")}');
  });

  it("opens and focuses the classic people-and-places search field outside the minimal layout", () => {
    expect(viewerRuntime).toContain('openRightPanel("search")');
    expect(viewerRuntime).toContain('document.querySelector<HTMLInputElement>(\'.avatar-panel input[aria-label="Search people and places"]\')?.focus()');
  });
});

describe("Minimal chat capsule", () => {
  it("renders only channel dot, input and history arrow", () => {
    const html = renderToStaticMarkup(
      <InRealmChatCapsule messages={[]} onSubmit={() => {}} onOpenHistory={() => {}} />,
    );
    expect(html).toContain("ir-chat-channel-dot");
    expect(html).toContain("ir-chat-input");
    expect(html).toContain("ir-chat-history-arrow");
    expect(html).not.toContain("sl-dock-chip");
    expect(getIrChatChannelClass("im")).toBe("ir-chat-channel-dot im");
  });

  it("blurs the input after Enter so WASD returns to movement", () => {
    expect(chatSource).toContain("inputRef.current?.blur()");
    expect(chatSource).toContain('e.key !== "Enter"');
    expect(chatSource).toContain("setFloatOpen(true)");
    expect(chatSource).toContain("setFloatOpen(false)");
  });

  it("translates chat placeholder and controls into English", () => {
    expect(translate("zh-CN", "Chat...")).toBe("输入聊天内容...");
    expect(translate("en", "输入聊天内容...")).toBe("Chat...");
  });
});

describe("Avatar & Outfits reference list", () => {
  it("stores tags, favorite pin, body/asset references and tuning without duplicating assets", () => {
    const storage = memoryStorage();
    const saved = saveOutfitPreset({
      name: "Cyber Walk",
      vrmUrl: "ruth-max://maxine",
      baseOutfitEquipped: true,
      outfitTheme: "cyber-indigo",
      accessories: [],
      makehumanIds: ["mh-coat"],
      bodyAssetId: "ruth-max://maxine",
      itemAssetIds: ["base-outfit", "mh-coat"],
      tags: ["科幻"],
      tuning: { uvOffset: [0.1, -0.2], makeupId: "soft-glow" },
      previewImageUrl: "data:image/webp;base64,AAAA",
    }, storage);
    expect(saved[0]?.tags).toEqual(["科幻"]);
    expect(saved[0]?.bodyAssetId).toBe("ruth-max://maxine");
    expect(saved[0]?.itemAssetIds).toEqual(["base-outfit", "mh-coat"]);
    expect(saved[0]?.tuning?.makeupId).toBe("soft-glow");
    expect(saved[0]?.previewImageUrl).toBe("data:image/webp;base64,AAAA");

    const pinned = toggleOutfitFavorite(saved[0]!.id, storage);
    expect(pinned[0]?.favorite).toBe(true);
    const renamed = updateOutfitPreset(saved[0]!.id, { name: "Neon Walk" }, storage);
    expect(renamed[0]?.name).toBe("Neon Walk");
    expect(renamed[0]?.favorite).toBe(true);
  });

  it("exports and imports portable JSON share codes while rejecting unsafe payloads", () => {
    const storage = memoryStorage();
    const saved = saveOutfitPreset({
      name: "Daily Look",
      vrmUrl: "ruth-max://maxwell",
      baseOutfitEquipped: false,
      outfitTheme: "original",
      accessories: [],
      makehumanIds: [],
      tags: ["日常"],
      previewImageUrl: "data:image/png;base64,AAAA",
    }, storage);
    const code = exportOutfitShareCode(saved);
    expect(code).not.toContain("data:image/");
    const imported = importOutfitShareCode(code);
    expect(imported).toHaveLength(1);
    expect(imported[0]?.name).toBe("Daily Look");
    expect(imported[0]?.tags).toEqual(["日常"]);
    expect(importOutfitShareCode("not-json")).toEqual([]);
    expect(isSafeOutfitPreviewUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
  });
});
