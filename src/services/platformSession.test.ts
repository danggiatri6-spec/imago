import { beforeEach, describe, expect, it } from "vitest";
import {
  evaluateWorldAccess,
  loadSyncedWorldVisibility,
  loadTrustedSession,
  saveSyncedWorldVisibility,
  saveTrustedSession,
  type TrustedSessionUser,
} from "./platformSession";

const creatorSession: TrustedSessionUser = {
  userId: "creator-test-1",
  handle: "@creator_test",
  displayName: "星海创作者",
  role: "creator",
  friendIds: [],
  authenticatedAtIso: "2026-12-10T00:00:00.000Z",
};

function installMemoryStorage() {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
  (globalThis as unknown as { window: { localStorage: typeof storage } }).window = {
    localStorage: storage,
  };
}

describe("Phase 5 platformSession", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it("persists and clears trusted login sessions", () => {
    expect(loadTrustedSession()).toBeNull();
    const session = creatorSession;
    saveTrustedSession(session);
    const loaded = loadTrustedSession();
    expect(loaded).not.toBeNull();
    expect(loaded?.displayName).toBe("星海创作者");
    expect(loaded?.role).toBe("creator");

    saveTrustedSession(null);
    expect(loadTrustedSession()).toBeNull();
  });

  it("syncs creator world visibility per worldId", () => {
    expect(loadSyncedWorldVisibility("world-alpha")).toBe("public");
    saveSyncedWorldVisibility("world-alpha", "friends-only");
    saveSyncedWorldVisibility("world-beta", "private");

    expect(loadSyncedWorldVisibility("world-alpha")).toBe("friends-only");
    expect(loadSyncedWorldVisibility("world-beta")).toBe("private");
  });

  it("evaluates restricted worlds with friends-only and invite code rules", () => {
    const member: TrustedSessionUser = {
      userId: "member-1",
      handle: "@member1",
      displayName: "Member 1",
      role: "member",
      friendIds: ["creator-self-001"],
      authenticatedAtIso: "2026-12-10T00:00:00.000Z",
    };

    expect(
      evaluateWorldAccess(null, {
        worldId: "w-1",
        ownerId: "creator-self-001",
        visibility: "friends-only",
        published: true,
      }).reason,
    ).toBe("auth-required");

    expect(
      evaluateWorldAccess(member, {
        worldId: "w-1",
        ownerId: "creator-self-001",
        visibility: "friends-only",
        published: true,
      }).allowed,
    ).toBe(true);

    expect(
      evaluateWorldAccess(
        member,
        {
          worldId: "w-2",
          ownerId: "creator-self-001",
          visibility: "private",
          published: true,
          inviteCode: "ACG-888",
        },
        "ACG-888",
      ).allowed,
    ).toBe(true);
  });
});
