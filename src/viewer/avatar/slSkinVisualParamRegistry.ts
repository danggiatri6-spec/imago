/**
 * Second Life native Skin wearable visual-parameter registry.
 *
 * Extracted from indra/newview/character/avatar_lad.xml in
 * secondlife/viewer commit 85a7020e4903e83701c3f1ccbc9a14bd84c9368b.
 * Only entries whose wearable attribute is "skin" are included. Some IDs
 * intentionally occur more than once in the source (mesh/parameter groups).
 * This registry validates wearable type membership; it does not claim that
 * every parameter has a live Imago editor control or rendering implementation.
 */
export interface SlSkinVisualParamDefinition {
  id: number;
  name: string;
  group: number;
  min: number;
  max: number;
}

export const SL_SKIN_VISUAL_PARAM_REGISTRY: readonly SlSkinVisualParamDefinition[] = [
  { id: 111, name: "Pigment", group: 0, min: 0, max: 1 },
  { id: 110, name: "Red Skin", group: 0, min: 0, max: 0.1 },
  { id: 108, name: "Rainbow Color", group: 0, min: 0, max: 1 },
  { id: 873, name: "Bump base", group: 1, min: 0, max: 1 },
  { id: 158, name: "Shading", group: 1, min: 0, max: 1 },
  { id: 159, name: "Shading", group: 1, min: 0, max: 1 },
  { id: 116, name: "Rosy Complexion", group: 0, min: 0, max: 1 },
  { id: 117, name: "Lip Pinkness", group: 0, min: 0, max: 1 },
  { id: 118, name: "Wrinkles", group: 1, min: 0, max: 1 },
  { id: 165, name: "Freckles", group: 0, min: 0, max: 1 },
  { id: 700, name: "Lipstick Color", group: 0, min: 0, max: 1 },
  { id: 701, name: "Lipstick", group: 0, min: 0, max: 0.9 },
  { id: 702, name: "Lipgloss", group: 0, min: 0, max: 1 },
  { id: 704, name: "Blush", group: 0, min: 0, max: 0.9 },
  { id: 705, name: "Blush Color", group: 0, min: 0, max: 1 },
  { id: 711, name: "Blush Opacity", group: 0, min: 0, max: 1 },
  { id: 708, name: "Out Shdw Color", group: 0, min: 0, max: 1 },
  { id: 706, name: "Out Shdw Opacity", group: 0, min: 0.2, max: 1 },
  { id: 707, name: "Outer Shadow", group: 0, min: 0, max: 0.7 },
  { id: 712, name: "In Shdw Color", group: 0, min: 0, max: 1 },
  { id: 713, name: "In Shdw Opacity", group: 0, min: 0.2, max: 1 },
  { id: 709, name: "Inner Shadow", group: 0, min: 0, max: 1 },
  { id: 703, name: "Eyeliner", group: 0, min: 0, max: 1 },
  { id: 714, name: "Eyeliner Color", group: 0, min: 0, max: 1 },
  { id: 874, name: "Bump upperdef", group: 1, min: 0, max: 1 },
  { id: 125, name: "Shading", group: 1, min: 0, max: 1 },
  { id: 126, name: "Shading", group: 1, min: 0, max: 1 },
  { id: 776, name: "freckles upper", group: 1, min: 0, max: 1 },
  { id: 710, name: "Nail Polish", group: 0, min: 0, max: 1 },
  { id: 715, name: "Nail Polish Color", group: 0, min: 0, max: 1 },
  { id: 878, name: "Bump upperdef", group: 1, min: 0, max: 1 },
  { id: 161, name: "Shading", group: 1, min: 0, max: 1 },
  { id: 777, name: "freckles lower", group: 1, min: 0, max: 1 },
  { id: 878, name: "Body Definition", group: 0, min: 0, max: 1 },
  { id: 777, name: "Body Freckles", group: 0, min: 0, max: 1 },
  { id: 873, name: "Facial Definition", group: 0, min: 0, max: 1 },
  { id: 118, name: "Wrinkles", group: 3, min: 0, max: 1 },
] as const;

const DEFINITIONS_BY_ID = new Map<number, SlSkinVisualParamDefinition[]>();
for (const definition of SL_SKIN_VISUAL_PARAM_REGISTRY) {
  const entries = DEFINITIONS_BY_ID.get(definition.id) ?? [];
  entries.push(definition);
  DEFINITIONS_BY_ID.set(definition.id, entries);
}

/** Returns all official Skin definitions for an ID (duplicates are present in avatar_lad.xml). */
export function getSlSkinVisualParamDefinitions(id: number): readonly SlSkinVisualParamDefinition[] {
  return DEFINITIONS_BY_ID.get(id) ?? [];
}

export interface SlSkinVisualParamClassification {
  recognized: Record<number, number>;
  unsupported: Record<number, number>;
}

/** Separates official Skin wearable parameters from unknown IDs without discarding either set. */
export function classifySlSkinVisualParameters(
  parameters: Record<number, number>,
): SlSkinVisualParamClassification {
  const recognized: Record<number, number> = {};
  const unsupported: Record<number, number> = {};
  for (const [rawId, value] of Object.entries(parameters)) {
    const id = Number(rawId);
    if (getSlSkinVisualParamDefinitions(id).length > 0) recognized[id] = value;
    else unsupported[id] = value;
  }
  return { recognized, unsupported };
}
