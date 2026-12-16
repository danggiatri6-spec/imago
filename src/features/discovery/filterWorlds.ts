import type { WorldSummary } from "../../types";

export const WORLD_CATEGORIES = ["All", "Community", "Showcase", "Discovery", "Island"] as const;

export function filterWorlds(
  worlds: WorldSummary[],
  query: string,
  category: string,
): WorldSummary[] {
  const normalizedQuery = query.trim().toLowerCase();
  return worlds.filter((world) => {
    const worldCategory = world.category ?? "Community";
    const matchesCategory = category === "All" || worldCategory === category;
    if (!matchesCategory) return false;
    if (!normalizedQuery) return true;

    const haystack = [
      world.title,
      world.description ?? "",
      worldCategory,
      ...(world.tags ?? []),
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}
