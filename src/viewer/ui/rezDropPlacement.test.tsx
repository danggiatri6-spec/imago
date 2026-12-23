import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { translate } from "../../i18n";
import { createDefaultFavorites, type FavoriteObjectItem } from "../social/favoritesAndSearch";
import { InRealmSidePanels } from "./InRealmSidePanels";
import {
  decodeInventoryDrop,
  encodeFavoriteObjectDrag,
  makeDataTransferLike,
} from "./inventoryDropPayload";
import { resolveRezPlacement, snapRezCoordinate } from "./rezDropPlacement";

const DT_FAVORITE_ID_FALLBACK = "application/x-inrealm-favorite-id";
const runtime = readFileSync(resolve(process.cwd(), "src/viewer/ViewerRuntime.tsx"), "utf8");
const sidePanels = readFileSync(resolve(process.cwd(), "src/viewer/ui/InRealmSidePanels.tsx"), "utf8");
const unifiedInventory = readFileSync(resolve(process.cwd(), "src/viewer/social/UnifiedInventoryTreePanel.tsx"), "utf8");
const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

const flatGround = () => 0;
const objects = createDefaultFavorites().filter(
  (item): item is FavoriteObjectItem => item.category === "object",
);
const mirror = objects[0]!;

describe("deterministic Rez placement", () => {
  it("snaps click placement to a 0.25m grid", () => {
    expect(snapRezCoordinate(3.13)).toBe(3.25);
    expect(snapRezCoordinate(-2.12)).toBe(-2);
  });

  it("places at a fixed point in front of the avatar regardless of existing object count", () => {
    const a = resolveRezPlacement({ x: 10, z: -5 }, 0, flatGround);
    const b = resolveRezPlacement({ x: 10, z: -5 }, 0, flatGround);
    expect(a).toEqual({ x: 10, y: 0, z: -8 });
    expect(b).toEqual(a);
    expect(resolveRezPlacement({ x: 10, z: -5 }, Math.PI / 2, flatGround)).toEqual({
      x: 13,
      y: 0,
      z: -5,
    });
  });

  it("uses the exact creator-selected drag-and-drop ground point", () => {
    const pos = resolveRezPlacement(
      { x: 10, z: -5 },
      0,
      flatGround,
      { x: 17.42, y: 1.25, z: -19.08 },
    );
    expect(pos).toEqual({ x: 17.42, y: 1.25, z: -19.08 });
    expect(resolveRezPlacement({ x: 0, z: 0 }, 0, flatGround, { x: 999, y: 0, z: -999 })).toEqual({
      x: 44,
      y: 0,
      z: -44,
    });
  });

  it("round-trips full favorite object payload for drop into the 3D scene", () => {
    const encoded = encodeFavoriteObjectDrag(mirror);
    const decoded = decodeInventoryDrop(
      makeDataTransferLike({
        [encoded.mime]: encoded.payload,
        [DT_FAVORITE_ID_FALLBACK]: encoded.favoriteId,
        "text/plain": encoded.plain,
      }),
    );
    expect(decoded).toMatchObject({ kind: "favorite-object", favoriteId: mirror.id });
    expect(decoded?.kind === "favorite-object" && decoded.object?.name).toBe(mirror.name);
    expect(decoded?.kind === "favorite-object" && decoded.object?.objectKind).toBe(mirror.objectKind);
  });
});

describe("drag-and-drop Rez wiring", () => {
  it("makes PC Inventory object rows draggable with full payload", () => {
    expect(sidePanels).toContain("<UnifiedInventoryTreePanel");
    expect(sidePanels).not.toContain("ir-drag-object-row");
    expect(unifiedInventory).toContain("draggable={draggable}");
    expect(unifiedInventory).toContain("encodeFavoriteObjectDrag(item.favoriteItem)");
    expect(unifiedInventory).toContain("event.dataTransfer.setData(encoded.mime, encoded.payload)");
    expect(unifiedInventory).toContain("onRezObject?.(fav)");
    expect(sidePanels).toContain("onRezObject: (item: FavoriteObjectItem, dropPos?:");

    const html = renderToStaticMarkup(
      <InRealmSidePanels
        panel="inventory"
        uiLanguage="zh-CN"
        isSignedIn
        role="creator"
        landOwnerModeAvailable={false}
        favorites={objects}
        placedObjects={[]}
        selectedObjectId={null}
        onSelectObject={() => {}}
        onUpdatePlacedObject={() => {}}
        onApplyBody={() => {}}
        onApplyClothing={() => {}}
        onRezObject={() => {}}
        onTeleportToLandmark={() => {}}
        requestedKindFilter="object"
        onTeleportBooth={() => {}}
        onDispatchMenuAction={() => {}}
        cameraMode="follow"
        onSetCameraMode={() => {}}
        isFlying={false}
      />,
    );
    expect(html).toContain('role="tree"');
    expect(html).toContain('draggable="true"');
    expect(html).toContain(mirror.name);
  });

  it("shows a ground drop marker and rezzes at the raycast position", () => {
    expect(runtime).toContain("setDropPreview(pos ? { clientX: e.clientX, clientY: e.clientY, ...pos } : null)");
    expect(runtime).toContain('className="ir-rez-drop-marker"');
    expect(runtime).toContain("const dropPos = resolveDropWorldPosition(e.clientX, e.clientY)");
    expect(runtime).toContain("handleRezObject(found, dropPos)");
    expect(runtime).toContain("handleRezUnifiedDecor(payload.item, dropPos)");
    expect(runtime).toContain("resolveRezPlacement(");
    expect(runtime).not.toContain("placedObjects.length % 6");
    expect(css).toMatch(/\.ir-rez-drop-marker\s*\{[\s\S]*?pointer-events: none/);
  });

  it("returns owned objects to inventory on Return (to Owner)", () => {
    expect(runtime).toContain('id: `returned-${target.instanceId}`');
    expect(runtime).toContain("已退回「${target.name}」至物主库存");
    expect(translate("zh-CN", "Return (to Owner)")).toBe("退回物主");
    expect(translate("en", "Return (to Owner)")).toBe("Return (to Owner)");
    expect(translate("en", "松手放置")).toBe("Release to Rez");
  });
});
