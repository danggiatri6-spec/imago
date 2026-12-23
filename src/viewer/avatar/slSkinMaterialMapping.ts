export type SlSkinZone = "head" | "upper" | "lower";

/**
 * Resolve a RuthAndRoth Max material to the corresponding classic SL skin atlas.
 * The bundled Max DAE uses numbered material names (1head ... 8feet).
 * These names describe body UV regions, even when they contain words such as
 * "tank", "sleeves", "gloves" or "shorts"; do not treat them as worn clothing.
 */
export function classifySlSkinZone(
  meshName: string,
  materialName: string,
  materialCount: number,
): SlSkinZone | null {
  const normalize = (value: string) =>
    value.toLowerCase().replace(/[\s_.:-]+/g, "");

  const material = normalize(materialName);
  const mesh = normalize(meshName);

  // Explicit RuthAndRoth Max DAE material-to-SL-atlas mapping.
  // SL head skin atlas includes the head-to-neck transition; keep neck on head map.
  if (/^(1head|2neck)/.test(material)) return "head";
  if (/^(3tank|4sleeves|5gloves)/.test(material)) return "upper";
  if (/^(6shorts|7legs|8feet)/.test(material)) return "lower";

  const classifyGeneric = (name: string): SlSkinZone | null => {
    if (!name) return null;
    if (/(eye|iris|lash|brow|hair|teeth|tooth|tongue|mouth|nail|shoe|boot|jacket|outfit|alpha)/.test(name)) {
      return null;
    }
    if (/(head|face)/.test(name)) return "head";
    if (/(neck|upper|torso|chest|shoulder|arm|hand)/.test(name)) return "upper";
    if (/(lower|pelvis|hip|thigh|leg|foot|feet)/.test(name)) return "lower";
    return null;
  };

  // A named material is more precise than its containing mesh.
  const byMaterial = classifyGeneric(material);
  if (byMaterial) return byMaterial;

  // Never spread one atlas across a multi-material generic body mesh.
  if (materialCount === 1) return classifyGeneric(mesh);
  return null;
}
