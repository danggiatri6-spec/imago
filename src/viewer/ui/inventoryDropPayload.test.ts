import { describe, expect, it } from "vitest";
import {
  DT_FAVORITE_ID,
  DT_FAVORITE_OBJECT,
  DT_UNIFIED_DECOR,
  decodeInventoryDrop,
  encodeFavoriteObjectDrag,
  encodeUnifiedDecorDrag,
  isInventoryDragTypes,
  makeDataTransferLike,
  PLAIN_PREFIX_FAV,
} from "./inventoryDropPayload";
import type { FavoriteObjectItem } from "../social/favoritesAndSearch";

const favObject: FavoriteObjectItem = {
  id: "fav-obj-1",
  name: "Test Sculpt",
  subtitle: "Mesh",
  category: "object",
  objectKind: "custom-glb",
  accentHex: "#22d3ee",
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("inventory drop payloads", () => {
  it("round-trips a favorite object dragged out of the unified inventory tree", () => {
    const encoded = encodeFavoriteObjectDrag(favObject);
    const data = makeDataTransferLike({
      [DT_FAVORITE_ID]: encoded.favoriteId,
      [encoded.mime]: encoded.payload,
      "text/plain": encoded.plain,
    });
    expect(isInventoryDragTypes(data.types)).toBe(true);
    expect(decodeInventoryDrop(data)).toEqual({
      kind: "favorite-object",
      favoriteId: "fav-obj-1",
      object: favObject,
    });
  });

  it("decodes the legacy favorite-id drag format", () => {
    const data = makeDataTransferLike({
      [DT_FAVORITE_ID]: "fav-obj-2",
      "text/plain": `${PLAIN_PREFIX_FAV}fav-obj-2`,
    });
    expect(decodeInventoryDrop(data)).toEqual({
      kind: "favorite-object",
      favoriteId: "fav-obj-2",
    });
  });

  it("decodes a cloud decor drag including its asset URL", () => {
    const encoded = encodeUnifiedDecorDrag({
      id: "cloud-1",
      name: "Cloud Chair",
      assetUrl: "https://r2.example.com/chair.glb",
      fileName: "chair.glb",
    });
    const data = makeDataTransferLike({
      [DT_UNIFIED_DECOR]: encoded.payload,
      "text/plain": encoded.plain,
    });
    expect(decodeInventoryDrop(data)).toEqual({
      kind: "unified-decor",
      item: {
        id: "cloud-1",
        name: "Cloud Chair",
        assetUrl: "https://r2.example.com/chair.glb",
        fileName: "chair.glb",
      },
    });
  });

  it("rejects unrelated text drags and malformed JSON", () => {
    expect(decodeInventoryDrop(makeDataTransferLike({ "text/plain": "hello world" }))).toBeNull();
    expect(decodeInventoryDrop(makeDataTransferLike({
      [DT_FAVORITE_OBJECT]: "{not json",
      "text/plain": "inrealm-favorite-object:{not json",
    }))).toBeNull();
    expect(decodeInventoryDrop(makeDataTransferLike({
      [DT_UNIFIED_DECOR]: JSON.stringify({ id: "x" }),
      "text/plain": `inrealm-decor:${JSON.stringify({ id: "x" })}`,
    }))).toBeNull();
    expect(isInventoryDragTypes(["text/uri-list"])).toBe(false);
  });
});
