import { describe, expect, it, vi } from "vitest";
import {
  attachAccountCloudInventoryItem,
  createInventoryFolder,
  downloadUnifiedInventoryAsset,
  createObjectCloudInventoryItem,
  deleteObjectCloudInventoryItem,
  listAccountCloudInventory,
  listObjectCloudInventory,
  listInventoryFolders,
  listUnifiedInventory,
  moveUnifiedInventoryItem,
  transferObjectCloudInventoryItem,
  updateObjectCloudInventoryItem,
} from "./inventoryCloudApi";
import type { ObjectInventoryItem } from "../viewer/social/favoritesAndSearch";

const sample: ObjectInventoryItem = {
  id: "local-id",
  kind: "script",
  name: "Door.lsl",
  language: "lsl",
  source: "default { state_entry() { llOwnerSay(\"hi\"); } }",
  permissions: { copy: true, modify: true, transfer: false },
};

describe("inventoryCloudApi", () => {
  it("loads inventory scoped to an object using the authenticated cookie", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ items: [{ id: "cloud-id", ownerUserId: "user-1", objectId: "object-1", itemType: "script", scriptLanguage: "lsl", name: "Door.lsl", content: "source", allowCopy: true, allowModify: true, allowTransfer: false, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z" }] }),
    });
    const items = await listObjectCloudInventory("object-1", { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(items[0]).toMatchObject({ id: "cloud-id", kind: "script", source: "source", running: false });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.test/api/inventory?objectId=object-1");
    expect(init.credentials).toBe("include");
  });

  it("creates an object-bound item and maps the server UUID back to the viewer model", async () => {
    const record = { id: "server-uuid", ownerUserId: "u1", objectId: "obj", itemType: "script", scriptLanguage: "lsl", name: sample.name, content: sample.source, allowCopy: true, allowModify: true, allowTransfer: false, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z" };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => record });
    const item = await createObjectCloudInventoryItem("obj", sample, { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(item.id).toBe("server-uuid");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ objectId: "obj", itemType: "script", scriptLanguage: "lsl" });
  });

  it("sends only fields accepted by the PATCH endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: "cloud-id", ownerUserId: "u1", objectId: "obj", itemType: "script", scriptLanguage: "lsl", name: "Renamed", content: "new", allowCopy: false, allowModify: true, allowTransfer: false, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-21T00:00:00Z" }) });
    await updateObjectCloudInventoryItem("cloud-id", { ...sample, name: "Renamed", source: "new", permissions: { copy: false, modify: true, transfer: false } }, { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ name: "Renamed", content: "new", allowCopy: false, allowModify: true, allowTransfer: false });
  });

  it("deletes and transfers by server inventory ID", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 204 })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ mode: "move", item: { id: "moved-id", ownerUserId: "u2", objectId: "", itemType: "notecard", scriptLanguage: "lsl", name: "Note", content: "body", allowCopy: false, allowModify: true, allowTransfer: true, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-21T00:00:00Z" } }) });
    await deleteObjectCloudInventoryItem("cloud-id", { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch });
    const moved = await transferObjectCloudInventoryItem("cloud-id", "recipient@example.test", { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(moved.mode).toBe("move");
    expect(moved.item).toMatchObject({ id: "moved-id", kind: "notecard", body: "body" });
    expect(JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body))).toEqual({ recipientEmail: "recipient@example.test" });
  });

  it("lists only account-level received items", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ items: [{ id: "received-id", ownerUserId: "u1", objectId: "", itemType: "notecard", scriptLanguage: "lsl", name: "Received note", content: "hello", allowCopy: true, allowModify: true, allowTransfer: false, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-21T00:00:00Z" }] }),
    });
    const items = await listAccountCloudInventory({ baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "received-id", kind: "notecard", body: "hello" });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.example.test/api/inventory?scope=account");
  });

  it("attaches an account item to a selected object and maps the returned record", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ id: "received-id", ownerUserId: "u1", objectId: "object-2", itemType: "notecard", scriptLanguage: "lsl", name: "Received note", content: "hello", allowCopy: true, allowModify: true, allowTransfer: false, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-21T00:00:00Z" }),
    });
    const item = await attachAccountCloudInventoryItem("received-id", "object-2", { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(item).toMatchObject({ id: "received-id", kind: "notecard", body: "hello" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.test/api/inventory/received-id/attach");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ objectId: "object-2" });
  });

  it("rejects an unconfigured cloud API instead of silently falling back to local storage", async () => {
    await expect(listObjectCloudInventory("object-1", { baseUrl: "" })).rejects.toThrow("API 尚未配置");
  });
});


describe("unified inventory API", () => {
  it("loads the tree and merges account and InRealm asset types", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ folders: [{ id: "f1", folderKey: "objects", name: "Objects", isSystem: true, sortOrder: 30 }] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [
        { id: "s1", folderId: "f2", assetType: "object-script", name: "door", allowCopy: true, allowModify: true, allowTransfer: false, isTrashed: false, createdAt: "2026-12-21T00:00:00Z", updatedAt: "2026-12-21T00:00:00Z" },
        { id: "d1", folderId: "f3", assetType: "inrealm-decor", name: "lamp", assetUrl: "https://assets.example/lamp.glb", allowCopy: true, allowModify: false, allowTransfer: false, isTrashed: false, createdAt: "2026-12-21T00:00:00Z", updatedAt: "2026-12-21T00:00:00Z" },
        { id: "shape-1", folderId: "f4", assetType: "shape", name: "Avatar Shape", format: "glb", fileName: "avatar.glb", size: 2048, allowCopy: true, allowModify: true, allowTransfer: false, isTrashed: false, createdAt: "2026-12-21T00:00:00Z", updatedAt: "2026-12-21T00:00:00Z" },
        { id: "mh-custom-skin-123456", folderId: "f5", assetType: "skin", name: "Summer Skin", category: "image/png", size: 4096, allowCopy: true, allowModify: true, allowTransfer: false, isTrashed: false, createdAt: "2026-12-21T00:00:00Z", updatedAt: "2026-12-21T00:00:00Z" },
      ] }) });
    const options = { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch };
    const folders = await listInventoryFolders(options);
    const items = await listUnifiedInventory(options);
    expect(folders[0]).toMatchObject({ id: "f1", name: "Objects" });
    expect(items.map((item) => item.assetType)).toEqual(["object-script", "inrealm-decor", "shape", "skin"]);
    expect(items[2]).toMatchObject({ format: "glb", fileName: "avatar.glb", size: 2048 });
    expect(items[3]).toMatchObject({ id: "mh-custom-skin-123456", category: "image/png" });
    expect(items[1].assetUrl).toBe("https://assets.example/lamp.glb");
    expect((fetchMock.mock.calls[0]?.[0])).toBe("https://api.example.test/api/inventory/folders");
    expect((fetchMock.mock.calls[1]?.[0])).toBe("https://api.example.test/api/inventory/unified");
  });

  it("creates a nested custom folder using its parent ID", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 201,
      json: async () => ({ id: "child", parentId: "objects", folderKey: "custom:child", name: "My Props", isSystem: false, sortOrder: 0 }),
    });
    const folder = await createInventoryFolder("My Props", "objects", {
      baseUrl: "https://api.example.test",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(folder).toMatchObject({ id: "child", parentId: "objects", name: "My Props" });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ name: "My Props", parentId: "objects" });
  });
});

describe("unified inventory asset downloads", () => {
  it("downloads private Shape and Skin files with the authenticated session", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(["asset"]) });
    const options = { baseUrl: "https://api.example.test", fetchImpl: fetchMock as unknown as typeof fetch };
    const shape = await downloadUnifiedInventoryAsset({ id: "shape-id", assetType: "shape", name: "Avatar", allowCopy: true, allowModify: true, allowTransfer: false, isTrashed: false, createdAt: "", updatedAt: "" }, options);
    expect(await shape.text()).toBe("asset");
    const skin = await downloadUnifiedInventoryAsset({ id: "mh-custom-skin-123456", assetType: "skin", name: "Skin", allowCopy: true, allowModify: true, allowTransfer: false, isTrashed: false, createdAt: "", updatedAt: "" }, options);
    expect(await skin.text()).toBe("asset");
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "https://api.example.test/api/shapes/shape-id/file",
      "https://api.example.test/api/skins/mh-custom-skin-123456/file",
    ]);
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).credentials).toBe("include");
  });
});

describe("unified inventory move API", () => {
  it("moves and restores a unified asset through its typed endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    await moveUnifiedInventoryItem("inrealm-decor", "decor-id", "trash-folder", {
      baseUrl: "https://api.example.test",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example.test/api/inventory/unified/inrealm-decor/decor-id");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ folderId: "trash-folder" });

    await moveUnifiedInventoryItem("skin", "mh-custom-skin-123456", "skins-folder", {
      baseUrl: "https://api.example.test",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const [skinUrl, skinInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(skinUrl).toBe("https://api.example.test/api/inventory/unified/skin/mh-custom-skin-123456");
    expect(skinInit.method).toBe("PATCH");
  });
});
