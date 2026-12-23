# InRealm / Imago Semi-Realistic Anime Base Avatar

## Goal

Create a semi-realistic anime female prototype on top of the existing RuthAndRoth Maxine / SL BOM + Bento asset path. Preserve the current Ruth Max avatar as the untouched fallback. This is a separate appearance profile, not a replacement for the SL-compatible base.

## Verified repository baseline

- Runtime avatar loader: `src/viewer/avatar/ruthMaxAvatarLoader.ts`.
- The loader supports `max`, `maxine`, and `maxwell` variants and discovers mesh files from RuthAndRoth/Max at runtime; optional local mirroring is provided by `pnpm run sync:ruth-max`.
- `public/avatars/ruth-max/LICENSE.md` records CC-BY-4.0 attribution and SL/OpenSim BOM UV provenance.
- SL skin atlas assignment already exists in `src/viewer/avatar/slSkinMaterialMapping.ts`: head/neck, upper, and lower zones.
- Shape deformation already exists in `src/viewer/avatar/slShapeLiveRig.ts`, driven by canonical Bento bones and optional named facial feature parts.
- The runtime currently has a procedural built-in fallback. That fallback does not use the legacy SL UV layout; the skin application correctly avoids projecting SL skin atlases onto it.

Important: the repository's sync script downloads model files from the upstream RuthAndRoth/Max repository. Do not assume the actual mesh binaries are committed locally merely because the mirror directory and sync script exist. The sync script has now been hardened on this feature branch: it refuses to silently label one variant's mesh as another variant and writes a source manifest with upstream path, Git blob SHA, byte count, and SHA-256.

## Visual target

- Semi-realistic anime, not chibi and not strongly exaggerated.
- Natural adult human body proportions, slightly stylized face and eyes.
- Soft, coherent skin shading; avoid a plastic/toy look.
- Female prototype first; male counterpart only after the female pipeline passes.
- Head should ultimately be a replaceable asset, but the original Ruth Max head remains available as fallback.

## Compatibility invariants

1. Do not change the existing SL BOM UV coordinates on the body.
2. Do not change the existing Bento skeleton hierarchy or canonical bone mapping.
3. Keep the original Ruth Max head and materials recoverable.
4. Keep head, upper-body, and lower-body skin atlas mapping separate.
5. A shared UV layout is not proof of clothing compatibility; validate actual garments against the target body.
6. No generated or edited asset may be committed until its source, license, topology, scale, UVs, and rig are checked.

## Implementation phases

### Phase 0 — Asset audit (required before geometry edits)

- Run `pnpm run sync:ruth-max` in a clean checkout, then record the exact upstream mesh paths and hashes for Maxine.
- Inspect the downloaded DAE/GLB in Blender: object names, mesh boundaries, material slots, UV layer names, vertex groups, armature hierarchy, rest pose, dimensions, and transforms.
- Determine whether the source head is a separate mesh/object or part of a combined skinned body.
- Export diagnostic screenshots: front, side, back, wireframe, UV layout, and armature.
- Confirm whether facial feature parts are actual meshes/bones or only names expected by the existing deformation adapter.

### Phase 1 — Non-destructive visual prototype

- Add a separate Anime appearance profile; do not overwrite the original Ruth Max profile.
- First test style changes on the existing geometry: eye scale/spacing, jaw/chin, nose, lip, head-to-body ratio, skin roughness, and eye material response.
- Apply deformations from immutable rest transforms so repeated slider changes never accumulate transforms.
- If the upstream mesh has no separable facial parts, do not fake a replacement by scaling unrelated bones; proceed to a dedicated head mesh.

### Phase 2 — Dedicated anime head

- Create or source a separately licensed head mesh with a documented source file.
- Match the Ruth Max neck opening, head pivot, scale, forward axis, and Bento head/neck attachment points.
- Retarget skinning to the existing head/neck bones; add face bones or blendshapes only through an adapter.
- Hide the original head geometry only when the replacement head has loaded and passed validation; restore it on load failure.
- Use a dedicated anime head UV/material initially. Only claim direct SL head-skin compatibility after validating the UV coordinates against real BOM head textures.

### Phase 3 — Body and clothing validation

- Keep the Ruth Max body mesh and BOM UVs as the first baseline.
- Add optional, bounded shape morphs only after checking that they do not invalidate existing garment fit.
- Test at minimum: shirt/top, trousers, shoes, and one full-body outfit.
- Record clipping, gaps, skin seams, and animation deformation for idle, walk, run, sit, and common Bento gestures.

### Phase 4 — Production asset pipeline

- Define an `.inrealm-avatar` source package containing mesh, textures, rig mapping, morph metadata, attribution, and compatibility version.
- Generate optimized runtime GLB only from validated source assets.
- Add automated tests for asset metadata, required bones, UV channels, material-zone mapping, and graceful fallback.

## Acceptance criteria for the first prototype

- Original Ruth Max remains selectable and visually unchanged.
- Female anime profile loads without breaking avatar movement or Bento gestures.
- Body BOM head/upper/lower skin application still works on the original body.
- Anime head attaches without visible neck gap at neutral pose and during head turns.
- No claim of general SL clothing compatibility until the garment test set passes.
- All third-party asset attribution and license notices are retained.

## Current next action

Run `pnpm run sync:ruth-max` and inspect its output. If the upstream repository does not expose clearly named Maxine/Maxwell/Max mesh files, the script now stops instead of silently duplicating a different body. Once the exact Maxine asset is mirrored, inspect it in Blender and record the mesh structure, face/neck boundaries, UV layers, armature and weights. Do not build a replacement head or change runtime attachment logic until these facts are known.

### Blender audit helper

A non-destructive audit script is now available at `scripts/blender/audit_ruth_max.py`. After syncing the source assets, run (from the repository root):

```bash
blender --background --python scripts/blender/audit_ruth_max.py -- \
  --input public/avatars/ruth-max/maxine.glb \
  --output public/avatars/ruth-max/audit/maxine-audit.json
```

For a DAE input, use the corresponding `.dae` filename. Collada import is only available in Blender builds that include the Collada importer; if unavailable, convert the source to GLB using a Blender build with Collada support, then audit the GLB. A `.blend` file is also accepted. Add `--clean-scene` when running in an existing Blender session and you explicitly want to clear that scene first.

The JSON report records object hierarchy, mesh counts, dimensions, material slots, UV-layer names and coordinate bounds, vertex groups, armature bones, and overall bounds. It also emits name-based head/body hints. Those hints are not anatomical proof: inspect the actual mesh boundaries, UV islands, weights, rest pose, and deformation visually before making geometry or runtime changes. The helper does not generate or modify avatar geometry.

### Current next action

Run the hardened sync command, then run the Blender audit against the actual Maxine file that the manifest identifies. Keep the resulting JSON report and Blender screenshots as review artifacts; do not commit downloaded model binaries or claim a head/body split until the audit confirms it.

### License verification note

The upstream repository's current `README.md` and `LICENSE.md` identify the Max/Maxine/Maxwell avatar mesh as **CC-BY-4.0**; the upstream `LICENSE.md` separately identifies the HUD button mesh as CC-BY-4.0 and asks that included credits and license files be retained. This is more specific and authoritative for the repository assets than an earlier third-party resource post that described the project as CC-BY-NC during its development. Keep attribution and bundled notices, and verify the license of any separately contributed texture, animation, or accessory before redistributing it. Sources: https://github.com/RuthAndRoth/Max/blob/master/README.md and https://github.com/RuthAndRoth/Max/blob/master/LICENSE.md.

### Phase 1 code prototype — first non-destructive face pass

The feature branch now contains a selectable `ANIME_BASE_AVATAR_STYLE` preset in `src/viewer/avatar/avatarStyleConverter.ts` (semi-realistic shading, anime-peach tint, beauty filter enabled at conservative strength). Ruth Max style application now consumes `animeBeautyFilter` and applies small, reversible adjustments to facial parts only when the imported asset exposes recognizable named feature objects: eyes/irises slightly enlarged, nose subtly reduced, lips slightly fuller, and jaw/cheeks lightly softened. Every application starts from captured rest transforms, so toggling the filter off restores the original transforms without cumulative scaling.

The repository mesh selector is also now strict: requesting Maxine cannot silently select Maxwell (or vice versa), and the neutral Max variant must be explicitly named. Tests cover variant mismatch rejection, the appearance preset, and reversible facial-part transforms.

**Important limitation:** this is a runtime appearance prototype, not a newly modeled Anime Head. If the upstream mesh does not expose separately named facial parts, those particular adjustments safely do nothing; no arbitrary bones or combined mesh regions are scaled. The preset can be supplied through the existing `VrmAvatar` `avatarStyle` prop. The actual imported Maxine geometry still needs Blender audit and visual review before making a replacement head or claiming a visible finished character.

#### Follow-up safety refinement

The face preset now restores only the facial feature transforms it owns (eyes, irises, brows, cheeks, nose, mouth, jaw). It deliberately leaves unrelated feature transforms such as ears untouched, so disabling Anime styling does not erase a separate live Shape edit. A regression test covers this case. The Ruth Max loader test also now explicitly imports Three.js for its mesh fixtures.

CI status: no GitHub Actions run was associated with the latest push commit when checked. The tests have been authored but have **not** been executed in this session.



## Face-feature support diagnostics

The viewer now exports `getRuthMaxAnimeBeautySupport(rig)`. It reports the independently named face parts available to the non-destructive Anime Beauty preset and the missing feature keys. The preset deliberately does not guess at combined or unnamed face meshes: an unrecognized head mesh is left untouched rather than being scaled as though it were an isolated eye, nose, or mouth.

A unit test covers the built-in Maxine prototype (11/11 named parts) and an empty feature rig (0/11). This verifies the diagnostic contract only; it does **not** establish that the upstream RuthAndRoth Maxine DAE/GLB contains those independently named parts. The upstream binary asset still needs a Blender audit, and tests/build have not been run in this environment.
