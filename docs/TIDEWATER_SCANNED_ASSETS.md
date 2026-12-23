# Tidewater scanned beach assets in Imago

Imago references four original beach-debris scans from Tidewater's `public/models/debris/` directory:

| Asset | Original source | Licence |
|---|---|---|
| `dead_quiver_trunk` | [Poly Haven – Dead Quiver Trunk](https://polyhaven.com/a/dead_quiver_trunk) | CC0 1.0 |
| `dead_quiver_branch_01` | [Poly Haven – Dead Quiver Branch 01](https://polyhaven.com/a/dead_quiver_branch_01) | CC0 1.0 |
| `dead_quiver_branch_02` | [Poly Haven – Dead Quiver Branch 02](https://polyhaven.com/a/dead_quiver_branch_02) | CC0 1.0 |
| `lambis_shell` | [Poly Haven – Lambis Shell](https://polyhaven.com/a/lambis_shell) | CC0 1.0 |

Source repository: https://github.com/dgreenheck/tidewater

The asset URLs are pinned to Tidewater commit `4811ba48d795197de5621985f404e765c0b7c0ef` so that upstream changes cannot silently alter the referenced files. The source credits file identifies all four scans as Poly Haven CC0 1.0 assets. Each asset consists of a geometry-only GLB with LOD0/LOD1/LOD2 meshes plus separate 1K albedo, tangent-space normal, and ARM (AO/roughness/metalness) JPEG textures.

Imago currently loads LOD0 and creates its own Three.js `InstancedMesh` beach scatter. This is an initial native Three.js integration, not a port of Tidewater's WebGPU-specific three-level LOD renderer or its complete debris-placement/obstacle system. If upstream hosting becomes unavailable, the CC0 files can be mirrored into Imago's own asset storage without changing their licence.

The Rocketbox vendor avatars and other non-debris content are not included by this integration.

## Next scene-authenticity stage

The pinned Tidewater source also contains the Poly Haven CC0 vendor-stall kit:
`public/models/props/props.bin`, `props.json`, the matching PBR maps, and `signs.png`.
Its `src/game/FishStand.js`, `Chandlery.js`, and `StallKit.js` assemble the beach fish stand
and chandlery from those assets plus procedural timber, roofing, ropes, and display details.
The props binary is a packed vertex/index format rather than a standalone GLB, so it is
intentionally not treated as a GLB by the current loader. A subsequent port should decode
the documented `props.json` offsets and remap the material layers into Three.js, or convert
the meshes to glTF during an asset-preparation step. Imago now decodes the packed vertex/index buffers at runtime in `TidewaterVendorStalls.tsx`, builds native Three.js geometries grouped by source texture layer, and loads the corresponding albedo, normal, and ARM maps into `MeshStandardMaterial`. The first pass places the original scanned table, shelves, toolbox, life ring, lantern, life jacket, jerrycans, crates, and bucket as a compact vendor-prop cluster. The original complete fish-stand/chandlery buildings, signs, vendor NPCs, gameplay logic, and Tidewater custom shader are not yet ported; those remain separate follow-up work.


## Original vendor layout adaptation

The vendor-prop decoder now reproduces the source transforms from Tidewater's
pinned `Chandlery.js` for the work table, toolbox, display shelf, life ring,
lantern, life jacket, fuel cans, and crate. A second anchor reproduces the
`FishStand.js` location and places its cutting board, knife, lantern, hat,
life ring, crates, and bucket.

The fish buyer's shack is reconstructed as native Three.js plank geometry:
timber posts, back and side boards, floor, counter, corrugated roof panels,
and the blue ice chest. It follows the dimensions and local-space layout in
Tidewater's original `buildStall()` fallback. The original WebGPU shader,
hand-painted texture atlas/sign, dynamic fish display, scale details, drying
net, vendor NPC, and shop/gameplay logic are not included in this scene-only
adaptation yet.


The lantern decoder also mirrors Tidewater's special connected-component
correction: glass panes are assigned the dedicated glass texture layer, and
the source's generated secondary UV coordinates are retained for ambient
occlusion. This avoids treating the lantern as a single opaque material.
