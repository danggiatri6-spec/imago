import { describe, expect, it } from "vitest";
import { DEMO_WORLDS } from "./demoCatalogue";
import { filterWorlds } from "./filterWorlds";

describe("filterWorlds", () => {
  it("filters by category", () => {
    const res = filterWorlds(DEMO_WORLDS, "", "Showcase");
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe("demo-digital-atelier");
  });

  it("filters by title, description, or tags case-insensitively", () => {
    const res = filterWorlds(DEMO_WORLDS, "GALLERY", "All");
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe("demo-world-gallery");
  });
});
