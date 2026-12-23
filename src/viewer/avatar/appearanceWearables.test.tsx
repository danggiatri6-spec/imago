import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APPEARANCE_EDIT_WEARABLE_EVENT,
  APPEARANCE_WEARABLES_CHANGED_EVENT,
  WEAR_APPEARANCE_EVENT,
  makeWearableId,
  sanitizeWearableName,
} from "./appearanceWearables";
import { hoverMetersToSlider, hoverSliderToMeters } from "./SlShapeAndSkinEditor";
import { buildFirestormInventoryTree } from "../social/firestormInventorySchema";
import { DEFAULT_SL_SHAPE, DEFAULT_SL_SKIN } from "./SlShapeAndSkinEditor";
import { translate } from "../../i18n";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const editor = read("src/viewer/avatar/SlShapeAndSkinEditor.tsx");
const runtime = read("src/viewer/ViewerRuntime.tsx");
const camera = read("src/viewer/camera/SlCameraController.tsx");
const inventory = read("src/viewer/social/UnifiedInventoryTreePanel.tsx");
const schema = read("src/viewer/social/firestormInventorySchema.ts");
const avatar = read("src/viewer/avatar/VrmAvatar.tsx");
const liveRig = read("src/viewer/avatar/slShapeLiveRig.ts");
const css = read("src/styles.css");

describe("SL / OpenSim live appearance editing and Inventory wearables", () => {
  it("maps Hover Height to meters across the full -3m .. +3m range", () => {
    expect(hoverSliderToMeters(0)).toBe(-3);
    expect(hoverSliderToMeters(50)).toBe(0);
    expect(hoverSliderToMeters(100)).toBe(3);
    expect(hoverMetersToSlider(-3)).toBe(0);
    expect(hoverMetersToSlider(0)).toBe(50);
    expect(hoverMetersToSlider(3)).toBe(100);
    expect(hoverSliderToMeters(hoverMetersToSlider(1.5))).toBe(1.5);
  });

  it("drives avatar ground offset and follow camera from Hover Height once", () => {
    expect(editor).toContain("showroomStore.setHoverHeight(hoverSliderToMeters(next.hover))");
    expect(editor).toContain("useShowroomSelector((s) => s.hoverHeight)");
    expect(editor).toContain('aria-label={s.key === "hover" ? "Hover Height" : s.label}');
    expect(liveRig).not.toContain("root.position.y = m.hoverOffsetY");
    expect(camera).toContain("posRef.current.y + hoverOffset + stanceOffsetRef.current");
    expect(camera).toContain("posRef.current.y + hoverOffset + jumpHeightRef.current");
  });

  it("replaces both legacy pop-out appearance dialogs with one modern floater", () => {
    expect(runtime).not.toContain("pieAppearanceModal");
    expect(runtime).not.toContain("selfBodyEditorOpen");
    expect(runtime).toContain('className="ir-appearance-floater"');
    expect(runtime).toContain('data-imago-window="appearance-editor"');
    expect(runtime).toContain("<SlShapeEditorPanel active={appearanceEditorMode === \"shape\"} />");
    expect(runtime).toContain("<SlSkinEditorPanel active={appearanceEditorMode === \"skin\"} />");
    expect(css).toMatch(/\.ir-appearance-floater\s*\{[\s\S]*?width: min\(392px/);
    expect(translate("en", "Edit Shape")).toBe("Edit Shape");
    expect(translate("en", "关闭外观编辑器")).toBe("Close Appearance Editor");
  });

  it("opens a file chooser when any skin zone thumbnail is clicked and stores uploaded textures", () => {
    expect(editor).toContain("zonePickerRefs.current[z.id]?.click()");
    expect(editor).toContain("aria-label={`Choose ${z.label} texture`}");
    expect(editor).toContain("compressSkinTextureFile(file)");
    expect(editor).toContain("saveSavedSkinTexture({");
    expect(editor).toContain("updatePbrMap(activeZone, channel, tex.dataUrl)");
    expect(editor).toContain('t("从物品栏贴图库选择")');
    expect(avatar).toContain("mat.color.set(zoneColorHex)");
    expect(avatar).toContain("classifySlSkinZone(mesh.name, mat.name, materialCount)");
    const mapping = read("src/viewer/avatar/slSkinMaterialMapping.ts");
    expect(mapping).toContain('if (/^(1head|2neck)/.test(material)) return "head"');
    expect(mapping).toContain('if (/^(6shorts|7legs|8feet)/.test(material)) return "lower"');
  });

  it("saves Shape and Skin wearables into Inventory Body Parts and supports Wear / Edit", () => {
    expect(editor).toContain('saveAppearanceWearable({');
    expect(editor).toContain("WEAR_APPEARANCE_EVENT");
    expect(editor).toContain("APPEARANCE_EDIT_WEARABLE_EVENT");
    expect(schema).toContain("appearanceWearables?: AppearanceWearable[]");
    expect(inventory).toContain("WEAR_APPEARANCE_EVENT");
    expect(inventory).toContain("openAppearanceWearable");

    expect(makeWearableId("shape")).toMatch(/^aw-shape-/);
    expect(sanitizeWearableName("  ", "My Shape")).toBe("My Shape");
    expect(sanitizeWearableName("  Summer Skin  ", "My Skin")).toBe("Summer Skin");
    expect([APPEARANCE_WEARABLES_CHANGED_EVENT, WEAR_APPEARANCE_EVENT, APPEARANCE_EDIT_WEARABLE_EVENT])
      .toEqual(["inrealm:appearance-wearables-changed", "inrealm:wear-appearance", "inrealm:appearance-edit-wearable"]);

    const built = buildFirestormInventoryTree({
      cloudFolders: [],
      cloudItems: [],
      favorites: [],
      activeVrmUrl: null,
      baseOutfitEquipped: true,
      activeOutfitTheme: "original",
      equippedAccessories: [],
      appearanceWearables: [
        { id: "aw-shape-1", kind: "shape", name: "Tall Elf", savedAtMs: 100, worn: true, shape: DEFAULT_SL_SHAPE },
        { id: "aw-skin-1", kind: "skin", name: "Sun Kissed", savedAtMs: 200, worn: false, skin: DEFAULT_SL_SKIN },
      ],
      sort: "name",
    });
    const bodyParts = built.root.children.find((node) => node.systemKey === "bodyparts")!;
    const elf = bodyParts.items.find((item) => item.appearanceWearableId === "aw-shape-1");
    const sun = bodyParts.items.find((item) => item.appearanceWearableId === "aw-skin-1");
    expect(elf).toMatchObject({ kind: "shape", name: "Tall Elf", worn: true });
    expect(sun).toMatchObject({ kind: "skin", name: "Sun Kissed", worn: false });
    expect(bodyParts.items.find((item) => item.id === "fs-builtin-shape")?.worn).toBe(false);
  });
});
