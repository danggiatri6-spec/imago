const VAULT_DB_NAME = "world_persistent_vault_v1";
const VAULT_STORE_NAME = "kv";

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

export function mirrorKeyToVault(key: string, value: string | null): void {
  if (typeof window === "undefined" || !isSyncedKey(key)) return;

  // Same-origin IndexedDB mirror only (never mirror account/session data into window.name).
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
  // Disabled: window.name persists across cross-origin navigations and is unsafe for account/session hydration.
  return 0;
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
