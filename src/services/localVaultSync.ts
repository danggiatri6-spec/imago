const VAULT_DB_NAME = "world_persistent_vault_v1";
const VAULT_STORE_NAME = "kv";
const WINDOW_NAME_PREFIX = "__WORLD_VAULT_V1__:";

const SYNCED_EXACT_KEYS = new Set([
  "world_registered_accounts_v1",
  "world_trusted_session_v1",
  "world_creator_visibility_v1",
  "world_custom_sims_v1",
  "world_billing_rates_v1",
  "world_scene_monthly_usage_v1",
]);

function isSyncedKey(key: string): boolean {
  return SYNCED_EXACT_KEYS.has(key) || key.startsWith("world_user_settings_v1:");
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(VAULT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
        db.createObjectStore(VAULT_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

function readWindowNameVault(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.name || "";
    if (!raw.startsWith(WINDOW_NAME_PREFIX)) return {};
    const parsed = JSON.parse(raw.slice(WINDOW_NAME_PREFIX.length));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeWindowNameVault(map: Record<string, string>): void {
  if (typeof window === "undefined") return;
  try {
    // Keep window.name compact (< 512 KB) so reloads stay fast
    const encoded = WINDOW_NAME_PREFIX + JSON.stringify(map);
    if (encoded.length <= 512 * 1024) {
      window.name = encoded;
    }
  } catch {
    // ignore window.name errors
  }
}

export function mirrorKeyToVault(key: string, value: string | null): void {
  if (typeof window === "undefined" || !isSyncedKey(key)) return;

  // 1. Synchronous window.name mirror (survives reloads even in opaque iframe origins)
  const current = readWindowNameVault();
  if (value === null) {
    delete current[key];
  } else {
    current[key] = value;
  }
  writeWindowNameVault(current);

  // 2. Asynchronous IndexedDB mirror
  void openVaultDb()
    .then((db) => {
      const tx = db.transaction(VAULT_STORE_NAME, "readwrite");
      const store = tx.objectStore(VAULT_STORE_NAME);
      if (value === null) {
        store.delete(key);
      } else {
        store.put(value, key);
      }
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    })
    .catch(() => {
      // ignore IndexedDB errors in restricted environments
    });
}

export function hydrateVaultSyncFromWindowName(): number {
  if (typeof window === "undefined") return 0;
  const map = readWindowNameVault();
  let restored = 0;
  for (const [k, v] of Object.entries(map)) {
    if (!isSyncedKey(k) || typeof v !== "string") continue;
    try {
      if (window.localStorage.getItem(k) === null) {
        window.localStorage.setItem(k, v);
        restored += 1;
      }
    } catch {
      // ignore
    }
  }
  return restored;
}

export async function hydrateVaultFromIndexedDb(): Promise<number> {
  if (typeof window === "undefined") return 0;
  try {
    const db = await openVaultDb();
    return await new Promise<number>((resolve) => {
      const tx = db.transaction(VAULT_STORE_NAME, "readonly");
      const store = tx.objectStore(VAULT_STORE_NAME);
      const req = store.openCursor();
      let restored = 0;
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const k = String(cursor.key);
          const v = cursor.value;
          if (isSyncedKey(k) && typeof v === "string") {
            try {
              if (window.localStorage.getItem(k) === null) {
                window.localStorage.setItem(k, v);
                restored += 1;
              }
            } catch {
              // ignore
            }
          }
          cursor.continue();
        } else {
          db.close();
          resolve(restored);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(restored);
      };
    });
  } catch {
    return 0;
  }
}
