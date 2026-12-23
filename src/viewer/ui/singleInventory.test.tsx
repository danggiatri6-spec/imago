import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { translate } from "../../i18n";
import { getIrRailItem, IR_RAIL_ITEMS } from "./inrealmPcLayout";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("single unified Inventory (no separate Favorites / Assets system)", () => {
  it("exposes Inventory as the only rail entry for collections and assets", () => {
    expect(IR_RAIL_ITEMS.filter((item) => item.id === "inventory" || item.id === "favorites")).toHaveLength(1);
    expect(getIrRailItem("inventory")?.labelEn).toBe("My Inventory");
    expect(translate("zh-CN", "My Inventory")).toBe("物品栏");
    expect(translate("en", "My Inventory")).toBe("My Inventory");
  });

  it("renders the same UnifiedInventoryTreePanel in both PC minimal and classic layouts", () => {
    const sidePanels = source("src/viewer/ui/InRealmSidePanels.tsx");
    const classic = source("src/viewer/social/FavoritesAndSearchPanel.tsx");
    expect(sidePanels).toContain("<UnifiedInventoryTreePanel");
    expect(classic).toContain("<UnifiedInventoryTreePanel");
    expect(sidePanels).not.toContain("Open Full Inventory");
    expect(sidePanels).not.toContain("FAVORITE_CATEGORY_META");
    expect(classic).not.toContain("FAVORITE_CATEGORY_META");
    expect(classic).not.toContain("showUnifiedInventory");
  });

  it("does not show an empty Favorites folder alongside the Inventory system folders", () => {
    const schema = source("src/viewer/social/firestormInventorySchema.ts");
    expect(schema).not.toContain('key: "favorites", label: "Favorites"');
  });

  it("routes Alt+I and the menu to the same docked Inventory panel in minimal layout", () => {
    const runtime = source("src/viewer/ViewerRuntime.tsx");
    const minimalShell = source("src/viewer/ui/InRealmMinimalShell.tsx");
    expect(runtime).toContain('case "content.inventory":');
    expect(runtime).toContain("openInventoryPanel()");
    expect(runtime).toContain('new CustomEvent("inrealm:open-rail-panel", { detail: "inventory" })');
    expect(minimalShell).toContain('window.addEventListener("inrealm:open-rail-panel", onOpenRailPanel)');
    expect(minimalShell).toContain("toggleIrPanel(cur.filter((item) => item !== id), id)");
  });
});
