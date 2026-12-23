import { beforeEach, describe, expect, it } from "vitest";
import {
  canManageScene,
  createCustomSim,
  deleteCustomSim,
  loadCustomSims,
  CUSTOM_SIMS_STORAGE_KEY,
} from "./customSimsStore";
import {
  exportAccountAndWorldBackupJson,
  importAccountAndWorldBackupJson,
  registerLocalAccount,
} from "./localAuthStore";

describe("customSimsStore", () => {
  it("grants land editing to the scene owner and admins, but not unrelated players", () => {
    const scene = { createdByUserId: "land-owner-42" };
    expect(canManageScene(scene, "land-owner-42", "member")).toBe(true);
    expect(canManageScene(scene, "visitor-7", "member")).toBe(false);
    expect(canManageScene(scene, "admin-1", "admin")).toBe(true);
    expect(canManageScene(scene, "super-admin-1", "super_admin")).toBe(true);
  });
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      value: {
        name: "",
        localStorage: {
          get length() {
            return store.size;
          },
          key: (idx: number) => Array.from(store.keys())[idx] ?? null,
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, val: string) => store.set(key, val),
          removeItem: (key: string) => store.delete(key),
        },
      },
      configurable: true,
    });
  });

  it("keeps the built-in island scenes and creates independent user-owned Sims", () => {
    const initial = loadCustomSims();
    expect(initial.map((sim) => sim.id)).toEqual(["sim-ponlai", "sim-tidewater"]);
    expect(initial[0]?.scenePreset).toBe("ponlai");

    const sim1 = createCustomSim({
      title: "测试海岛 Sim",
      sizeMeters: 512,
      terrainPreset: "island",
      scenePreset: "default",
      createdByUserId: "admin-1",
      createdByName: "RootAdmin",
    });
    const sim2 = createCustomSim({
      title: "翡翠沙盒 Sim",
      sizeMeters: 1024,
      terrainPreset: "flat-sandbox",
      createdByUserId: "admin-1",
      createdByName: "RootAdmin",
    });

    expect(sim1.id).not.toBe(sim2.id);
    expect(sim1.spaceTier).toBe("anna");
    expect(sim2.spaceTier).toBe("sandbox");

    const all = loadCustomSims();
    expect(all.map((s) => s.title)).toContain("测试海岛 Sim");
    expect(all.map((s) => s.title)).toContain("翡翠沙盒 Sim");

    const remaining = deleteCustomSim(sim1.id);
    expect(remaining.some((s) => s.id === sim1.id)).toBe(false);
    expect(remaining.some((s) => s.id === sim2.id)).toBe(true);
    expect(remaining.map((sim) => sim.id)).toEqual(["sim-ponlai", "sim-tidewater", sim2.id]);
  });

  it("restores Ponlai and removes other retired bundled sample scenes", () => {
    store.set(CUSTOM_SIMS_STORAGE_KEY, JSON.stringify([
      { id: "sim-ultrawater", title: "Old water sample" },
      { id: "sim-user-1", title: "My island", scenePreset: "default" },
    ]));

    const loaded = loadCustomSims();
    expect(loaded.map((sim) => sim.id)).toEqual(["sim-ponlai", "sim-tidewater", "sim-user-1"]);
    expect(loaded.find((sim) => sim.id === "sim-ponlai")?.scenePreset).toBe("ponlai");
    const persisted = JSON.parse(store.get(CUSTOM_SIMS_STORAGE_KEY) ?? "[]") as Array<{ id: string; scenePreset?: string }>;
    expect(persisted.map((sim) => sim.id)).toEqual(["sim-ponlai", "sim-tidewater", "sim-user-1"]);
  });

  it("supports admin role registration and preserves custom Sims in backup export/import", async () => {
    const reg = await registerLocalAccount({
      username: "SysAdmin",
      password: "adminpassword",
      role: "admin",
    });
    expect(reg.ok).toBe(true);
    expect(reg.user?.role).toBe("admin");

    createCustomSim({
      title: "管理员专属岛",
      sizeMeters: 256,
      terrainPreset: "alpine-valley",
      createdByUserId: reg.user!.userId,
      createdByName: reg.user!.displayName,
    });

    const backup = exportAccountAndWorldBackupJson();
    store.clear();

    const restored = importAccountAndWorldBackupJson(backup);
    expect(restored.ok).toBe(true);
    const titles = loadCustomSims().map((s) => s.title);
    expect(titles).toContain("管理员专属岛");
    expect(titles).toContain("Ponlai 蓬莱海岛");
  });
});
