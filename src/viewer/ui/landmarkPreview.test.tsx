import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { translate } from "../../i18n";
import { createDefaultFavorites, type FavoriteLandmarkItem } from "../social/favoritesAndSearch";
import { InRealmSidePanels } from "./InRealmSidePanels";
import { LandmarkPreviewCard } from "./LandmarkPreviewCard";
import {
  buildLandmarkOverviewSvg,
  buildLandmarkPreviewSvg,
  getLandmarkVisualTheme,
  projectLandmarkToOverview,
} from "./landmarkPreview";
import { isSafeLandmarkPreviewUrl } from "./landmarkPreviewDb";

const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
const runtime = readFileSync(resolve(process.cwd(), "src/viewer/ViewerRuntime.tsx"), "utf8");
const sidePanels = readFileSync(resolve(process.cwd(), "src/viewer/ui/InRealmSidePanels.tsx"), "utf8");
const unifiedInventory = readFileSync(resolve(process.cwd(), "src/viewer/social/UnifiedInventoryTreePanel.tsx"), "utf8");
const minimalShell = readFileSync(resolve(process.cwd(), "src/viewer/ui/InRealmMinimalShell.tsx"), "utf8");

const allFavorites = createDefaultFavorites();
const landmarks = allFavorites.filter((item): item is FavoriteLandmarkItem => item.category === "landmark");
const harbor = landmarks[0]!;
const alpine = landmarks.find((lm) => lm.terrainPreset === "alpine-valley")!;
const cliff = landmarks.find((lm) => lm.name.includes("山崖"))!;

function decodeSvgDataUrl(url: string): string {
  expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
  return decodeURIComponent(url.slice("data:image/svg+xml;charset=utf-8,".length));
}

describe("landmark preview & aerial overview generation", () => {
  it("generates a styled scenic preview from landmark metadata", () => {
    const svg = decodeSvgDataUrl(buildLandmarkPreviewSvg(harbor));
    expect(svg).toContain("<svg");
    expect(svg).toContain(harbor.name);
    expect(svg).toContain("Town");
    expect(svg).toContain(`(${Math.round(harbor.x)}, ${Math.round(harbor.z)})`);
  });

  it("uses distinct terrain themes for alpine, cliff and coast", () => {
    expect(getLandmarkVisualTheme(alpine).kind).toBe("alpine");
    expect(getLandmarkVisualTheme(cliff).kind).toBe("cliff");
    expect(getLandmarkVisualTheme(harbor).kind).toBe("coastal");
    expect(buildLandmarkPreviewSvg(alpine)).not.toBe(buildLandmarkPreviewSvg(harbor));
  });

  it("projects world coordinates into the aerial map and includes other landmarks", () => {
    expect(projectLandmarkToOverview(0, 0)).toEqual({ px: 120, py: 70 });
    expect(projectLandmarkToOverview(32, -32)).toEqual({ px: 216, py: 6 });
    expect(projectLandmarkToOverview(-99, 99)).toEqual({ px: 24, py: 134 });

    const svg = decodeSvgDataUrl(buildLandmarkOverviewSvg(harbor, landmarks));
    expect(svg).toContain("俯瞰图");
    expect(svg).toContain("出生点");
    expect(svg).toContain("N");
    expect(svg).toContain(cliff.name.slice(0, 8));
  });

  it("only accepts safe binary image data URLs for uploaded previews", () => {
    expect(isSafeLandmarkPreviewUrl("data:image/webp;base64,AAAA")).toBe(true);
    expect(isSafeLandmarkPreviewUrl("data:image/svg+xml;base64,AAAA")).toBe(false);
    expect(isSafeLandmarkPreviewUrl("javascript:alert(1)")).toBe(false);
  });
});

describe("landmark showcase card", () => {
  it("shows preview image, description, aerial overview and teleport button", () => {
    const html = renderToStaticMarkup(
      <LandmarkPreviewCard
        landmark={harbor}
        allLandmarks={landmarks}
        onTeleport={() => {}}
        onCaptureSnapshot={() => null}
      />,
    );
    expect(html).toContain('class="ir-landmark-card"');
    expect(html).toContain('role="button"');
    expect(html).toContain('class="ir-landmark-preview"');
    expect(html).toContain('class="ir-landmark-overview-btn"');
    expect(html).toContain("ir-landmark-tp");
    expect(html).toContain(harbor.subtitle);
    expect(html).toContain("传送至此地标");
    expect(html).toContain("俯瞰图 · 点击直达");
    expect(html).toContain("点击上传地标预览图");
    expect(html).toContain("快照当前场景作为预览图");
    expect((html.match(/data:image\/svg\+xml/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("wires click-to-teleport inside the single Inventory without double dispatch", () => {
    expect(unifiedInventory).toContain("<LandmarkPreviewCard");
    expect(unifiedInventory).toContain("onTeleportToLandmark(lm.x, lm.z, lm.name, lm.terrainPreset, lm.spaceTier)");
    expect(unifiedInventory).toContain("onCaptureSnapshot={onCaptureLandmarkPreview}");
    expect(sidePanels).toContain("<UnifiedInventoryTreePanel");
    expect(sidePanels).not.toContain("<LandmarkPreviewCard");
    expect(minimalShell).toContain("onTeleportToLandmark={minimalProps.onTeleportToLandmark}");
    expect(runtime).toContain("onTeleportToLandmark: (x, z, label, terrainPreset, spaceTier) =>");
    expect(runtime).toContain("triggerTeleport(x, z, label, terrainPreset, spaceTier)");

    const card = readFileSync(resolve(process.cwd(), "src/viewer/ui/LandmarkPreviewCard.tsx"), "utf8");
    expect(card).toContain('onClick={() => onTeleport(landmark)}');
    expect(card).toContain('stopAndRun(e, () => onTeleport(landmark))');
    expect(card).toContain("e.stopPropagation()");
    expect(css).toMatch(/\.ir-landmark-card\s*\{[\s\S]*?cursor: pointer/);
    expect(css).toMatch(/\.ir-landmark-overview-btn\s*\{[\s\S]*?cursor: pointer/);
  });

  it("renders landmark cards inside the unified Inventory panel", () => {
    const html = renderToStaticMarkup(
      <InRealmSidePanels
        panel="inventory"
        uiLanguage="zh-CN"
        isSignedIn
        role="player"
        landOwnerModeAvailable={false}
        favorites={allFavorites}
        placedObjects={[]}
        selectedObjectId={null}
        onSelectObject={() => {}}
        onUpdatePlacedObject={() => {}}
        onApplyBody={() => {}}
        onApplyClothing={() => {}}
        onRezObject={() => {}}
        onTeleportToLandmark={() => {}}
        onCaptureLandmarkPreview={() => null}
        requestedKindFilter="landmark"
        onTeleportBooth={() => {}}
        onDispatchMenuAction={() => {}}
        cameraMode="follow"
        onSetCameraMode={() => {}}
        isFlying={false}
      />,
    );
    expect(html).toContain('role="tree"');
    expect(html).toContain('class="ir-landmark-card"');
    expect(html).toContain(harbor.name);
    expect(html).toContain("ir-landmark-tp");
  });

  it("localizes landmark showcase labels into English", () => {
    expect(translate("en", "传送至此地标")).toBe("Teleport to Landmark");
    expect(translate("en", "俯瞰图 · 点击直达")).toBe("Aerial overview · Click to go");
    expect(translate("en", "点击快速传送")).toBe("Click to teleport");
  });
});
