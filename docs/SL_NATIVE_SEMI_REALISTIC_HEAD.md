# SL Native Semi-Realistic Head — Development Baseline

Status: Phase 0 code audit complete; read-only Blender audit utility added; geometry work not yet started.
Branch: `feature/sl-native-semi-realistic-head`

## Product target

Build an original, neutral semi-realistic head for Imago on the existing Second Life / OpenSim avatar foundation. The art direction is refined game-character realism (FFVII Remake / FFXVI-like proportions), not photoreal scan, generic VRM anime, or exaggerated toon.

The head should support male/female appearance variation while preserving one shared head topology and UV layout wherever practical. Do not assume the current third-party Max / Maxine / Maxwell meshes share identical topology until their actual mesh data is compared.

## Repository audit findings (2026-12-25)

- `public/avatars/ruth-max/LICENSE.md` identifies RuthAndRoth/Max as CC-BY-4.0 and its UV as Second Life / OpenSim BOM UV (Linden Lab attribution). An external project-history page describes Max assets as CC-BY-NC-4.0; the repository metadata and external description conflict and should be reconciled before redistribution. Licensing is not a design filter, but attribution metadata must remain accurate.
- External Max project documentation describes one underlying neutral Max mesh morphable into Maxine and Maxwell, and developer notes explain that the classic SL system avatar uses mesh morphs for appearance sliders. Treat this as a promising structural reference, not proof that the exact runtime files currently consumed by Imago preserve identical head topology and UVs.
- `src/viewer/avatar/ruthMaxAvatarLoader.ts` loads external Max / Maxine / Maxwell DAE/GLB assets and has an offline built-in Bento fallback.
- The loader normalizes imported avatar height/orientation and maps SL Bento bones. The current built-in fallback is a procedural/sculpted rig fallback, not the target production-quality head asset.
- `src/viewer/avatar/slSkinMaterialMapping.ts` maps the Max DAE's numbered materials to classic SL skin atlas zones. The head and neck are intentionally mapped to the head atlas.
- `src/viewer/avatar/SlShapeAndSkinEditor.tsx` already defines many Firestorm/SL face-shape controls.
- `src/viewer/avatar/slShapeLiveRig.ts` currently applies many facial controls by transforming named feature objects (eyes, brows, cheeks, nose, mouth, jaw). This is not a true continuous face-mesh morph-target system.
- `src/viewer/avatar/VrmAvatar.tsx` integrates the RuthMax rig, saved SL shape/skin, and live appearance changes.
- `scripts/audit-sl-avatar-meshes.py` is now available on this branch. It performs a read-only Blender structural audit of mesh counts, UV layer bounds, materials, vertex groups, armature bones, modifiers, and existing shape keys. It deliberately does not claim UV-atlas compatibility or infer neck-loop quality.

## Non-negotiable constraints

1. Keep Imago and InRealm repository boundaries intact; this work belongs in Imago.
2. Preserve the SL Bento skeleton contract and existing animation compatibility.
3. Preserve BOM skin compatibility. Do not claim exact head UV compatibility until the source mesh UV coordinates and atlas orientation are inspected.
4. Keep head, eyes, teeth, tongue, and optional lashes as clearly identified components where technically appropriate.
5. Avoid destructive edits to the existing RuthAndRoth source assets. New original head assets must live in a clearly named Imago-owned asset directory.
6. Do not replace the existing production avatar or default selection until the new head passes the acceptance tests.
7. Do not use object-scale tricks as a substitute for proper face topology and morph targets.

## Phase 1 — inspect and establish reference

- Obtain the exact current Max / Maxine / Maxwell source mesh files used by Imago, plus the upstream Blender `.blend` authoring source if available. The existing `pnpm run sync:ruth-max` script downloads runtime `.glb` / `.dae` assets only; it does not fetch the authoring `.blend` file.
- Run `scripts/audit-sl-avatar-meshes.py` in Blender against each authoring source and save a separate JSON report for each variant.
- Record mesh object names, vertex/triangle counts, material assignments, UV layers, UV bounds, neck boundary vertices, skeleton hierarchy, and existing shape keys/morph targets.
- Compare Max, Maxine, and Maxwell topology and UV coordinates; report whether they are identical, compatible by vertex order, or separate meshes.
- Capture front, side, three-quarter, wireframe, UV, and neck-interface reference views.
- Identify the actual classic SL head/body skin atlas and confirm how the neck seam is represented.

Deliverable: an audit report with measured facts and screenshots. No sculpting assumptions before this is complete.

## Phase 2 — original head blockout

- Create an original neutral semi-realistic head based on the measured SL head/neck interface.
- Prioritize clean facial deformation loops: concentric loops around eyes and mouth, cheek/nasolabial flow, jaw/chin flow, and clean neck transition.
- Maintain a stable neck boundary and a controlled seam against the SL body.
- Keep a shared neutral topology for male/female shape variations.
- Create an explicit UV transfer/bake plan if exact legacy BOM head UV preservation is impossible.

Deliverable: Blender source file plus neutral head preview and UV inspection.

## Phase 3 — real morph system

Create actual vertex morph targets on the head mesh (not moving detached feature parts) for:
- male/female proportion blend;
- jaw width/angle and chin;
- brow/forehead;
- cheekbone and cheek volume;
- nose bridge, width and tip;
- eye size/spacing/opening;
- lip width/fullness and mouth corners.

Keep gender morphs independent from expression morphs. Add neutral defaults and clamp slider ranges to avoid self-intersections and broken silhouettes.

## Phase 4 — expression and runtime integration

- Add a face morph target registry and a stable name-to-runtime mapping.
- Map a first expression set (blink, jaw open, smile, frown, brow raise, brow lower, lip pucker, lip funnel) to the new geometry.
- Keep a future FACS/ARKit mapping layer separate from the mesh asset's internal morph names.
- Integrate with the existing VrmAvatar/RuthMax path without breaking SL Bento animation, skin slots, saved shapes, or outfit loading.

## Acceptance gates

- [ ] The original neutral head is visually approved from front, side, and three-quarter views.
- [ ] Male/female morphs use the same vertex count, vertex order, and UV layout.
- [ ] UV inspection confirms the intended BOM skin atlas mapping; neck seam is checked with multiple skin tones.
- [ ] Head follows the existing SL Bento head/neck skeleton and does not drift during walk, run, sit, fly, and facial animation.
- [ ] Expression morphs deform continuous facial surfaces without gaps or detached-feature artifacts.
- [ ] Saved shape and skin reload correctly across sessions.
- [ ] Existing Max/Maxine/Maxwell selection and fallback remain functional until explicit replacement approval.

## Current decision

Use the SL system-avatar definitions and BOM atlas as the compatibility authority. Use RuthAndRoth Max as the most relevant open-source structural reference because its project documentation describes a neutral mesh with male/female morph variants. Do not assume the runtime assets currently loaded by Imago are identical in vertex order, UVs, or morph data until the Blender audit proves it. The preferred final result is an Imago-owned, original semi-realistic head that preserves the SL neck/skeleton/skin contract, with shared male/female topology and UV.
