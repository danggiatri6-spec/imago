import type { FavoriteObjectItem } from "../social/favoritesAndSearch";

export const DT_FAVORITE_ID = "application/x-inrealm-favorite-id";
export const DT_FAVORITE_OBJECT = "application/x-inrealm-favorite-object";
export const DT_UNIFIED_DECOR = "application/x-inrealm-unified-decor";

export const PLAIN_PREFIX_FAV = "inrealm-fav:";
export const PLAIN_PREFIX_FAV_OBJECT = "inrealm-favorite-object:";
export const PLAIN_PREFIX_DECOR = "inrealm-decor:";

export interface UnifiedDecorDragItem {
  id: string;
  name: string;
  assetUrl?: string;
  fileName?: string;
}

export type InventoryDragPayload =
  | { kind: "favorite-object"; favoriteId: string; object?: FavoriteObjectItem }
  | { kind: "unified-decor"; item: UnifiedDecorDragItem };

export interface DataTransferLike {
  types?: readonly string[] | DOMStringList;
  getData(format: string): string;
}

export function isInventoryDragTypes(types: readonly string[] | DOMStringList | undefined): boolean {
  if (!types) return false;
  const list = Array.from(types);
  return (
    list.includes(DT_FAVORITE_ID) ||
    list.includes(DT_FAVORITE_OBJECT) ||
    list.includes(DT_UNIFIED_DECOR) ||
    list.some((type) => type === "text/plain")
  );
}

export function encodeFavoriteObjectDrag(item: FavoriteObjectItem): {
  mime: string;
  favoriteId: string;
  payload: string;
  plain: string;
} {
  const payload = JSON.stringify(item);
  return {
    mime: DT_FAVORITE_OBJECT,
    favoriteId: item.id,
    payload,
    plain: `${PLAIN_PREFIX_FAV_OBJECT}${payload}`,
  };
}

export function encodeUnifiedDecorDrag(item: UnifiedDecorDragItem): {
  mime: string;
  payload: string;
  plain: string;
} {
  const payload = JSON.stringify(item);
  return {
    mime: DT_UNIFIED_DECOR,
    payload,
    plain: `${PLAIN_PREFIX_DECOR}${payload}`,
  };
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // ignore malformed payload
  }
  return null;
}

/**
 * Resolve an inventory drag/drop into either a favorite object id (optionally
 * with the full object payload) or a cloud decor asset. Accepts both the legacy
 * `inrealm-fav:<id>` format and the UnifiedInventoryTreePanel payloads.
 */
export function decodeInventoryDrop(data: DataTransferLike): InventoryDragPayload | null {
  const plain = data.getData("text/plain") || "";
  const favoriteObjectRaw =
    data.getData(DT_FAVORITE_OBJECT) ||
    (plain.startsWith(PLAIN_PREFIX_FAV_OBJECT) ? plain.slice(PLAIN_PREFIX_FAV_OBJECT.length) : "");
  const decorRaw =
    data.getData(DT_UNIFIED_DECOR) ||
    (plain.startsWith(PLAIN_PREFIX_DECOR) ? plain.slice(PLAIN_PREFIX_DECOR.length) : "");
  const favoriteIdRaw =
    data.getData(DT_FAVORITE_ID) ||
    (plain.startsWith(PLAIN_PREFIX_FAV) ? plain.slice(PLAIN_PREFIX_FAV.length) : "");

  if (favoriteObjectRaw) {
    const obj = parseJsonObject(favoriteObjectRaw);
    if (obj && typeof obj.id === "string" && obj.id) {
      if (obj.category === "object" || !favoriteIdRaw) {
        return {
          kind: "favorite-object",
          favoriteId: obj.id,
          object: obj as unknown as FavoriteObjectItem,
        };
      }
    }
  }
  if (favoriteIdRaw) {
    return { kind: "favorite-object", favoriteId: favoriteIdRaw };
  }
  if (decorRaw) {
    const obj = parseJsonObject(decorRaw);
    if (obj && typeof obj.id === "string" && typeof obj.assetUrl === "string" && obj.assetUrl) {
      return {
        kind: "unified-decor",
        item: {
          id: obj.id,
          name: typeof obj.name === "string" ? obj.name : "未命名物品",
          assetUrl: obj.assetUrl,
          fileName: typeof obj.fileName === "string" ? obj.fileName : undefined,
        },
      };
    }
  }
  return null;
}

/** Helper for tests and non-browser callers that cannot construct a DataTransfer. */
export function makeDataTransferLike(values: Record<string, string>): DataTransferLike {
  return {
    types: Object.keys(values),
    getData: (format: string) => values[format] ?? "",
  };
}
