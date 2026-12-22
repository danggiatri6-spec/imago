import { describe, expect, it } from "vitest";
import type { WorldSummary } from "../../types";
import { filterWorlds } from "./filterWorlds";

const worlds: WorldSummary[] = [
  {
    id: "world-gallery-live",
    creatorId: "creator-1",
    title: "World Gallery",
    category: "Showcase",
    description: "A published gallery of creator-built spaces.",
    tags: ["discovery", "gallery"],
    status: "published",
    visibility: "public",
    updatedAt: "2026-12-12T00:00:00.000Z",
  },
  {
    id: "world-island-live",
    creatorId: "creator-2",
    title: "Harbor Island",
    category: "Island",
    description: "A residential island parcel.",
    tags: ["island", "residential"],
    status: "published",
    visibility: "public",
    updatedAt: "2026-12-12T00:00:00.000Z",
  },
];

describe("filterWorlds", () => {
  it("filters by category", () => {
    const res = filterWorlds(worlds, "", "Showcase");
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe("world-gallery-live");
  });

  it("filters by title, description, or tags case-insensitively", () => {
    const res = filterWorlds(worlds, "GALLERY", "All");
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe("world-gallery-live");
  });
});
