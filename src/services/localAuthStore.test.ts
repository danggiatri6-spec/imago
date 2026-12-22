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

  it("registers with username as nickname and rejects duplicate usernames", () => {
    const res = registerLocalAccount({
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

    const dup = registerLocalAccount({
      username: "anna",
      password: "secret123",
      confirmPassword: "secret123",
    });
    expect(dup.ok).toBe(false);
    expect(dup.error).toContain("已存在");
  });

  it("supports logging in with username (or email) and validates password", () => {
    registerLocalAccount({
      username: "Nova",
      email: "nova@world.local",
      password: "mypassword",
    });
    logoutLocalAccount();
    expect(loadTrustedSession()).toBeNull();

    const wrong = loginLocalAccount("Nova", "wrongpass");
    expect(wrong.ok).toBe(false);

    const okByName = loginLocalAccount("nova", "mypassword");
    expect(okByName.ok).toBe(true);
    expect(loadTrustedSession()?.displayName).toBe("Nova");

    logoutLocalAccount();
    const okByEmail = loginLocalAccount("nova@world.local", "mypassword");
    expect(okByEmail.ok).toBe(true);
    expect(loadTrustedSession()?.displayName).toBe("Nova");
  });

  it("evicts legacy world_captured_thumbs_v1 and retries when localStorage hits quota", () => {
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

    const res = registerLocalAccount({
      username: "QuotaUser",
      password: "secret123",
    });
    expect(res.ok).toBe(true);
    expect(store.has("world_captured_thumbs_v1")).toBe(false);
    expect(isUsernameTaken("QuotaUser")).toBe(true);
  });

  it("excludes local credentials from backups and ignores forged legacy admin accounts on import", () => {
    const reg = registerLocalAccount({
      username: "AnnaCreator",
      password: "secret123",
    });
    expect(reg.ok).toBe(true);
    saveUserPreferences(reg.user!.userId, { flycamSpeed: 12 });

    const backup = JSON.parse(exportAccountAndWorldBackupJson()) as { accounts: unknown[]; session: unknown; preferencesByKey: Record<string, string> };
    expect(backup.accounts).toEqual([]);
    expect(backup.session).toBeNull();

    // Simulate a legacy backup supplied by an untrusted browser. Even a forged
    // super_admin role and password hash must not create a local identity.
    backup.accounts = [{
      userId: "forged-admin",
      username: "ForgedAdmin",
      email: "admin@example.test",
      handle: "@forged",
      displayName: "Forged Admin",
      role: "super_admin",
      passwordHash: "attacker-controlled",
      createdAtIso: "2026-01-01T00:00:00.000Z",
    }];

    // Simulate opening a brand-new standalone HTML origin with empty localStorage.
    store.clear();
    expect(loadTrustedSession()).toBeNull();
    expect(isUsernameTaken("AnnaCreator")).toBe(false);

    const imported = importAccountAndWorldBackupJson(JSON.stringify(backup));
    expect(imported.ok).toBe(true);
    expect(imported.importedAccounts).toBe(0);
    expect(imported.importedSettings).toBe(1);
    expect(isUsernameTaken("ForgedAdmin")).toBe(false);
    expect(loadTrustedSession()).toBeNull();
    expect(loadUserPreferences(reg.user!.userId)?.flycamSpeed).toBe(12);
  });
});
