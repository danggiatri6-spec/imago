import { beforeEach, describe, expect, it } from "vitest";
import {
  exportAccountAndWorldBackupJson,
  importAccountAndWorldBackupJson,
  isUsernameTaken,
  loginLocalAccount,
  logoutLocalAccount,
  registerLocalAccount,
} from "./localAuthStore";
import { loadTrustedSession } from "./platformSession";
import { loadUserPreferences, saveUserPreferences } from "./userPreferencesStore";

describe("localAuthStore", () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: {
          get length() { return store.size; },
          key: (idx: number) => Array.from(store.keys())[idx] ?? null,
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, val: string) => store.set(key, val),
          removeItem: (key: string) => store.delete(key),
        },
      },
      configurable: true,
    });
  });

  it("registers with username as nickname and rejects duplicate usernames", async () => {
    const res = await registerLocalAccount({
      username: "Anna",
      password: "secret123",
      confirmPassword: "secret123",
      role: "creator",
    });

    expect(res.ok).toBe(true);
    expect(res.user?.displayName).toBe("Anna");
    expect(res.user?.handle).toBe("@Anna");
    expect(loadTrustedSession()?.displayName).toBe("Anna");
    expect(isUsernameTaken("anna")).toBe(true);

    const dup = await registerLocalAccount({
      username: "anna",
      password: "secret123",
      confirmPassword: "secret123",
    });
    expect(dup.ok).toBe(false);
    expect(dup.error).toContain("已存在");
  });

  it("supports logging in with username (or email) and validates password", async () => {
    await registerLocalAccount({
      username: "Nova",
      email: "nova@world.local",
      password: "mypassword",
    });
    logoutLocalAccount();
    expect(loadTrustedSession()).toBeNull();

    const wrong = await loginLocalAccount("Nova", "wrongpass");
    expect(wrong.ok).toBe(false);

    const okByName = await loginLocalAccount("nova", "mypassword");
    expect(okByName.ok).toBe(true);
    expect(loadTrustedSession()?.displayName).toBe("Nova");

    logoutLocalAccount();
    const okByEmail = await loginLocalAccount("nova@world.local", "mypassword");
    expect(okByEmail.ok).toBe(true);
    expect(loadTrustedSession()?.displayName).toBe("Nova");
  });

  it("evicts legacy world_captured_thumbs_v1 and retries when localStorage hits quota", async () => {
    store.set("world_captured_thumbs_v1", "huge-thumbnail-cache");
    let threwOnce = false;
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, val: string) => {
            if (store.has("world_captured_thumbs_v1") && !threwOnce) {
              threwOnce = true;
              throw new Error("QuotaExceededError");
            }
            store.set(key, val);
          },
          removeItem: (key: string) => store.delete(key),
        },
      },
      configurable: true,
    });

    const res = await registerLocalAccount({
      username: "QuotaUser",
      password: "secret123",
    });
    expect(res.ok).toBe(true);
    expect(store.has("world_captured_thumbs_v1")).toBe(false);
    expect(isUsernameTaken("QuotaUser")).toBe(true);
  });

  it("exports and imports accounts and preferences across isolated storage", async () => {
    const reg = await registerLocalAccount({
      username: "AnnaCreator",
      password: "secret123",
    });
    expect(reg.ok).toBe(true);
    saveUserPreferences(reg.user!.userId, { flycamSpeed: 12 });

    const backupJson = exportAccountAndWorldBackupJson();
    const parsedBackup = JSON.parse(backupJson) as { accounts: Array<{ passwordHash?: string }>; session: unknown };
    expect(parsedBackup.accounts[0]?.passwordHash).toBe("");
    expect(parsedBackup.session).toBeNull();

    // Simulate opening a brand-new standalone HTML origin with empty localStorage
    store.clear();
    expect(loadTrustedSession()).toBeNull();
    expect(isUsernameTaken("AnnaCreator")).toBe(false);

    const imported = importAccountAndWorldBackupJson(backupJson);
    expect(imported.ok).toBe(true);
    expect(imported.importedAccounts).toBe(1);
    expect(imported.importedSettings).toBe(1);
    // Importing a backup must not restore an authenticated session.
    expect(loadTrustedSession()).toBeNull();
    expect(loadUserPreferences(reg.user!.userId)?.flycamSpeed).toBe(12);
    const importedLogin = await loginLocalAccount("AnnaCreator", "secret123");
    expect(importedLogin.ok).toBe(false);
  });
});
