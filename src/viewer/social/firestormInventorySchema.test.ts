import { describe, expect, it } from "vitest";
import {
  buildFirestormInventoryTree,
  classifyReceivedProductFolder,
  FIRESTORM_SYSTEM_FOLDERS,
  formatFirestormPermissions,
  mapCloudFolderKeyToSystem,
} from "./firestormInventorySchema";
import type { FavoriteItem } from "./favoritesAndSearch";

describe("firestormInventorySchema", () => {
  it("defines the canonical Firestorm system folders including Body Parts, Clothing, Objects, Landmarks, Scripts, Notecards, Textures, and Trash", () => {
    const keys = FIRESTORM_SYSTEM_FOLDERS.map((f) => f.key);
    expect(keys).toContain("animations");
    expect(keys).toContain("gestures");
    expect(keys).toContain("bodyparts");
    expect(keys).toContain("clothing");
    expect(keys).toContain("currentoutfit");
    expect(keys).toContain("landmarks");
    expect(keys).toContain("notecards");
    expect(keys).toContain("objects");
    expect(keys).toContain("scripts");
    expect(keys).toContain("textures");
    expect(keys).toContain("trash");
  });

  it("maps cloud system folder keys to Firestorm folders and places local + cloud items accurately", () => {
    expect(mapCloudFolderKeyToSystem("inrealm-decor")).toBe("objects");
    expect(mapCloudFolderKeyToSystem("shapes")).toBe("bodyparts");
    expect(mapCloudFolderKeyToSystem("skins")).toBe("bodyparts");
    expect(mapCloudFolderKeyToSystem("scripts")).toBe("scripts");
    expect(mapCloudFolderKeyToSystem("notecards")).toBe("notecards");
    expect(mapCloudFolderKeyToSystem("trash")).toBe("trash");
    expect(mapCloudFolderKeyToSystem("gestures")).toBe("gestures");
    expect(mapCloudFolderKeyToSystem("gesture")).toBe("gestures");
    expect(mapCloudFolderKeyToSystem("received-items")).toBe("inbox");
    expect(mapCloudFolderKeyToSystem("lost-and-found")).toBe("lostandfound");

    const favorites: FavoriteItem[] = [
      {
        id: "fav-body-1",
        category: "body",
        name: "Base Female Avatar",
        subtitle: "SL Bento",
        vrmUrl: "ruth-max://maxine",
      },
      {
        id: "fav-obj-1",
        category: "object",
        name: "Wooden Crate",
        subtitle: "Prim",
        primitiveType: "box",
        color: "#8b5a2b",
      },
      {
        id: "fav-lm-1",
        category: "landmark",
        name: "Bay Plaza",
        subtitle: "Town",
        x: 0,
        z: 0,
      },
    ];

    const built = buildFirestormInventoryTree({
      cloudFolders: [
        {
          id: "cf-objects",
          folderKey: "inrealm-decor",
          name: "InRealm Decor",
          isSystem: true,
          sortOrder: 1,
          createdAt: "2026-12-20T00:00:00Z",
          updatedAt: "2026-12-20T00:00:00Z",
        },
        {
          id: "cf-custom",
          folderKey: "custom-1",
          name: "My Builds",
          isSystem: false,
          sortOrder: 2,
          createdAt: "2026-12-20T00:00:00Z",
          updatedAt: "2026-12-20T00:00:00Z",
        },
      ],
      cloudItems: [
        {
          id: "decor-1",
          folderId: "cf-objects",
          assetType: "inrealm-decor",
          name: "Sakura Tree",
          assetUrl: "https://example.com/sakura.glb",
          allowCopy: true,
          allowModify: false,
          allowTransfer: false,
          isTrashed: false,
          createdAt: "2026-12-21T00:00:00Z",
          updatedAt: "2026-12-21T00:00:00Z",
        },
        {
          id: "script-1",
          assetType: "object-script",
          name: "Door Opener",
          allowCopy: true,
          allowModify: true,
          allowTransfer: true,
          isTrashed: false,
          createdAt: "2026-12-21T01:00:00Z",
          updatedAt: "2026-12-21T01:00:00Z",
        },
      ],
      favorites,
      activeVrmUrl: "ruth-max://maxine",
      baseOutfitEquipped: true,
      activeOutfitTheme: "original",
      equippedAccessories: [],
      sort: "name",
    });

    const objectsFolder = built.root.children.find((c) => c.systemKey === "objects");
    const bodyPartsFolder = built.root.children.find((c) => c.systemKey === "bodyparts");
    const scriptsFolder = built.root.children.find((c) => c.systemKey === "scripts");
    const customFolder = built.root.children.find((c) => c.cloudFolderId === "cf-custom");

    expect(objectsFolder?.items.map((i) => i.name)).toEqual(["Sakura Tree", "Wooden Crate"]);
    expect(bodyPartsFolder?.items.some((i) => i.name === "Base Female Avatar")).toBe(false);
    expect(bodyPartsFolder?.items).toHaveLength(0);
    expect(bodyPartsFolder?.children.find((c) => c.name === "Shapes")?.items.some((i) => i.name === "Base Female Avatar")).toBe(true);
    expect(bodyPartsFolder?.children.find((c) => c.name === "Shapes")?.items.some((i) => i.name === "Default Avatar Shape")).toBe(true);
    expect(bodyPartsFolder?.children.find((c) => c.name === "Skins")?.items.some((i) => i.name === "Default Avatar Skin")).toBe(true);
    expect(scriptsFolder?.items.map((i) => i.name)).toEqual(["Door Opener"]);
    expect(customFolder?.name).toBe("My Builds");
    expect(built.wornItems.some((i) => i.name === "Base Female Avatar")).toBe(true);
    expect(built.wornItems.some((i) => i.name === "Default Avatar Shape")).toBe(true);
    expect(formatFirestormPermissions({ allowCopy: true, allowModify: false, allowTransfer: false })).toBe(
      "(no modify, no transfer)",
    );
  });
  it("classifies received product folders recursively without splitting their contents", () => {
    // Avatar package with nested Shape/Skin wins Body Parts classification.
    expect(classifyReceivedProductFolder({
      children: [{ items: [{ assetType: "shape" }, { assetType: "skin" }, { kind: "object" }] }],
    })).toBe("bodyparts");

    // Clothing bundle containing object accessories still goes to Clothing.
    expect(classifyReceivedProductFolder({
      items: [{ assetType: "inrealm-decor", category: "clothing" }, { assetType: "inrealm-decor", category: "object" }],
      children: [{ items: [{ kind: "shoe" }, { kind: "object" }] }],
    })).toBe("clothing");

    // A pure scenery/mesh package is placed in Objects.
    expect(classifyReceivedProductFolder({
      children: [{ items: [{ kind: "object" }, { assetType: "mesh" }] }],
    })).toBe("objects");

    // Gesture and Animation remain distinct destination folders.
    expect(classifyReceivedProductFolder({ items: [{ assetType: "gesture" }] })).toBe("gestures");
    expect(classifyReceivedProductFolder({ items: [{ assetType: "animation" }] })).toBe("animations");
    // A mixed package stays intact in Received Items rather than conflating types.
    expect(classifyReceivedProductFolder({ items: [{ assetType: "gesture" }, { assetType: "animation" }] })).toBe("inbox");

    // Shape/Skin has higher priority than clothing when both appear in one avatar pack.
    expect(classifyReceivedProductFolder({
      items: [{ kind: "clothing" }, { kind: "skin" }],
    })).toBe("bodyparts");
  });

  it("auto-routes intact received folders into Body Parts, Clothing, or Objects", () => {
    const now = "2026-12-23T00:00:00Z";
    const folders = [
      { id: "received", folderKey: "received-items", name: "Received Items", isSystem: true, sortOrder: 1, createdAt: now, updatedAt: now },
      { id: "avatar-pack", parentId: "received", folderKey: "product", name: "Avatar Deluxe Pack", isSystem: false, sortOrder: 1, createdAt: now, updatedAt: now },
      { id: "clothing-pack", parentId: "received", folderKey: "product", name: "Winter Outfit Bundle", isSystem: false, sortOrder: 2, createdAt: now, updatedAt: now },
      { id: "scene-pack", parentId: "received", folderKey: "product", name: "Island Landscape", isSystem: false, sortOrder: 3, createdAt: now, updatedAt: now },
    ];
    const makeItem = (id: string, folderId: string, assetType: "shape" | "skin" | "inrealm-decor", category?: string) => ({
      id, folderId, assetType, name: id, category, allowCopy: true, allowModify: true,
      allowTransfer: true, isTrashed: false, createdAt: now, updatedAt: now,
    });
    const built = buildFirestormInventoryTree({
      cloudFolders: folders,
      cloudItems: [
        makeItem("pack-shape", "avatar-pack", "shape"),
        makeItem("pack-object", "avatar-pack", "inrealm-decor"),
        makeItem("shirt", "clothing-pack", "inrealm-decor", "clothing"),
        makeItem("accessory", "clothing-pack", "inrealm-decor", "object"),
        makeItem("landscape", "scene-pack", "inrealm-decor", "object"),
        { id: "wave", assetType: "gesture", name: "Wave", allowCopy: true, allowModify: true, allowTransfer: false, isTrashed: false, createdAt: now, updatedAt: now },
      ],
      favorites: [],
      activeVrmUrl: null,
      baseOutfitEquipped: false,
      activeOutfitTheme: "original",
      equippedAccessories: [],
      sort: "name",
    });
    const findFolder = (name: string) => built.root.children
      .flatMap((node) => [node, ...node.children])
      .find((node) => node.name === name);
    expect(findFolder("Avatar Deluxe Pack")?.parentId).toBe("fs-sys-bodyparts");
    expect(findFolder("Winter Outfit Bundle")?.parentId).toBe("fs-sys-clothing");
    expect(findFolder("Island Landscape")?.parentId).toBe("fs-sys-objects");
    const gestures = built.root.children.find((node) => node.systemKey === "gestures");
    expect(gestures?.items.some((item) => item.name === "Wave" && item.kind === "gesture")).toBe(true);
    // The items stay in their original cloud package folder.
    expect(findFolder("Avatar Deluxe Pack")?.items.map((item) => item.name).sort()).toEqual(["pack-object", "pack-shape"]);
  });

});
