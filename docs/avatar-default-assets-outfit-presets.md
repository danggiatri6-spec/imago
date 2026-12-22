# Imago Avatar Default Asset Library and Outfit Presets

## Implemented behavior

- Admin uploads create draft platform assets. Only explicit admin publication exposes an asset in the published catalog; publishing is protected by server-side admin checks.
- Supported catalog records: complete Avatar (VRM), Shape (GLB/OBJ/DAE), Skin (.wearable / LLWearable v22), Clothing (GLB/VRM), Accessory (GLB/VRM), and Texture (PNG/JPEG/WebP).
- Complete VRM Avatar assets can be uploaded and published in the catalog. A version 1 `metadata.welcomePack` manifest can reference published Shape, native SL Skin wearable, direct-match SL Bento Clothing, static Accessory, and per-zone Texture assets. The Viewer now preflights the base Avatar and every referenced child file before changing the current Avatar: Shape v3 and native Skin wearable syntax are parsed, Skin texture UUID references are resolved against the published texture catalog, explicit per-zone images are decoded, and Clothing/Accessory payloads are downloaded and size-checked. Only after preflight succeeds does it switch the base Avatar and apply the referenced assets. The exact preflight Blob bytes are reused for the base Avatar, Shape, Skin, and explicit per-zone Texture application, avoiding a second fetch and preventing those assets from changing between preflight and apply; repeated references to the same catalog ID are deduplicated within the preflight cache; Clothing and Accessory runtime loaders still perform their own fetch/GLTF parse and are not yet fed the staged payloads. This substantially reduces failures caused by missing or unreadable files. Runtime loading now stages the complete requested Rigged Clothing set and static Accessory set off-avatar; each category is attached only after every item in that category has downloaded, parsed, and passed its binding/attachment checks. A failure disposes that category's staging group instead of leaving a partially attached subset. This is category-level staging, not a single transaction for the whole Welcome Pack: the base Avatar is still switched first, Clothing and Accessory commit independently, and a later category or application failure can leave the new base Avatar and another successfully committed category in place. Within each category, the currently equipped platform set now remains mounted while its replacement downloads/parses/validates; the old set is removed only after the complete replacement commits. Clearing a category explicitly removes its prior set. Component unmount disposes the last committed platform sets. The backend validates UUIDs, asset types, publication state, limits, and direct SL Bento Clothing compatibility before the base Avatar can be published.
- Published SL Bento Rigged Clothing can be selected from the Avatar floater. The runtime downloads the garment by stable catalog ID and binds its SkinnedMesh to the active SL Bento skeleton. Only direct SL Bento matches are eligible for publication as automatically wearable Clothing.
- Saved My Outfits presets support cloud create, rename, overwrite, delete, and apply. Presets retain the complete Avatar catalog ID, built-in accessory and MakeHuman selections, published static platform Accessory catalog IDs, SL Bento Rigged Clothing catalog IDs, sanitized SL Shape v3 and compact SL Skin visual-parameter snapshots, and a viewport screenshot stored in S3-compatible object storage. Applying an outfit restores the saved Shape and Skin parameter values through the live editor event paths. Skin texture image data is intentionally not embedded in the 64 KB manifest; stable per-zone Texture catalog IDs (head/upper/lower) are saved and re-downloaded through the authenticated catalog file endpoint when applying the outfit on another device. Only catalog-backed Albedo references are restored; arbitrary local uploads and PBR normal/roughness/metallic/AO maps are not yet portable. Static platform Accessory GLB/VRM scenes attach to SL Bento head/chest/pelvis/hand/foot anchors; optional metadata `attachmentPoint` and bounded `attachmentTransform` (position/rotation/scale) control placement. Skinned accessory files are rejected and must use the Rigged Clothing workflow.
- Local outfit storage remains as a fallback if the cloud API is unavailable. Cloud screenshots are owner-scoped and validated as JPEG, PNG, or WebP with a 1 MB limit. Outfit manifests are limited to 64 KB.

## Persistence and deployment

Migrations `0026_imago_avatar_catalog_and_outfits.sql` and `0027_imago_skin_uv_overlays.sql` introduce:
- `imago_avatar_assets`: admin-managed platform asset catalog with publication state, compatibility and metadata.
- `imago_avatar_outfit_presets`: private user outfit manifests and screenshot object-storage references.
- `imago_skin_uv_overlays`: private, owner-scoped PNG/WebP overlay references, content hashes and object-storage keys.

The migration has not been applied to production. Production use also requires valid S3/R2 endpoint, bucket, region, access-key and secret-key configuration. Cloud storage and database behavior have not yet been verified end-to-end against the production deployment.

## Compatibility and safety

- The import UI inspects SkinnedMesh, source bones, and actually weighted bones. Mixamo, VRM-humanoid, MakeHuman, and unknown skeletons may be classified for review, but are not automatically retargeted.
- The admin UI blocks upload as a publishable wearable unless the report is `rigProfile: sl-bento` and `match: direct`. The backend independently rejects publication of Clothing records without those compatibility fields.
- The live binder rejects missing weighted-bone mappings instead of silently assigning them to an unrelated bone.
- Rigged Clothing IDs are persisted in cloud and local outfit manifests and restored when an outfit is applied.

## Remaining work

- **Known runtime blocker — uploaded base Avatar loading:** the current Avatar runtime does not parse an arbitrary catalog VRM/GLB URL as a replacement base model. `ViewerRuntime.handleSelectBuiltInAvatarAsset` currently creates an object URL and assigns it to `vrmUrl`, but `VrmAvatar` only has explicit runtime paths for the built-in RuthAndRoth/Max rig and MakeHuman URI bodies; it does not load a general uploaded VRM. The built-in path can report `loaded` for the fallback rig even though the selected catalog file was never parsed. Therefore, catalog upload/publication and Welcome Pack file preflight are implemented, but **applying a catalog base Avatar is not yet a verified model swap**. The handler also revokes the previous Blob URL before any model-load acknowledgement. Do not treat the current success notice or `return true` as proof that the new model rendered. The next implementation must add a real VRM loader/rig compatibility contract, expose load-success/load-failure acknowledgement from `VrmAvatar`, retain the previous model and Blob URL until the replacement commits, and roll back on parse/rig failure.


- Published SL Shape v3 parameter assets and per-zone Albedo Texture assets are wired to their existing live editor slots. Outfit presets persist and restore bounded SL Skin visual parameters, stable per-zone catalog Texture IDs, and native LLWearable v22 snapshots. The Viewer resolves wearable texture UUIDs, applies the Skin to Bento materials, and restores original materials when switching Skin. This remains an Imago material approximation: full SLUV/BoM baking, exact per-mesh `avatar_lad.xml` deformation and Firestorm-equivalent rendering are not implemented. PBR normal/roughness/metallic/AO references and arbitrary local texture uploads are not yet portable. Published static Accessory assets now have a viewer equip/unequip path on SL Bento; accessory attachment metadata and visual fit still require asset-by-asset validation.
- Mixamo/VRM/MakeHuman clothing needs proportion-aware retargeting, bone-length compensation, and fit-preview validation.
- Welcome Pack application still needs transactional staging/rollback, a preview screenshot and explicit manifest editor in the admin UI. The admin UI now includes a guided picker for published Shape, Skin, direct-match SL Bento Clothing, Accessory, and Head/Upper/Lower Texture assets; manual JSON editing remains available. Welcome Pack still needs one cross-category transaction that stages the base Avatar, Shape, Skin, Clothing, Accessory, and Texture payloads together and preserves the previous appearance until a single commit. Current Clothing and Accessory staging is independent per category; it does not roll back a successfully committed category if another category later fails. A preview screenshot workflow and authenticated end-to-end tests are also outstanding.
- Apply migrations 0026 and 0027 and run authenticated end-to-end tests against the configured production database and object store before launch. Cloud UV Overlay upload/download has unit/CI coverage for surrounding manifest behavior, but has not yet been verified against the production identity, database and R2/S3 configuration.


Avatar Studio now provides numeric per-accessory position/rotation/scale controls. Per-outfit transforms are bounded and persisted with My Outfits; viewport drag-gizmo editing remains future work.

## Avatar runtime replacement safety

- Platform default Avatar replacement now stages the candidate Blob URL and retains the currently committed Avatar URL while `VrmAvatar` loads the replacement. The old Blob URL is revoked only after the replacement reports `loaded`.
- If the replacement reports `failed`, the candidate URL is revoked and the previous URL / active asset ID are restored. This protects the base Avatar swap from a failed model load; it does not yet make the entire Welcome Pack (Shape, Skin, Clothing, Accessory and Texture) one atomic transaction.
- Welcome Pack preflight validates referenced files before changing appearance. Runtime application after preflight can still partially apply non-avatar components if a later application step fails. A full appearance snapshot/rollback for non-Avatar components remains outstanding. The runtime now waits for the base Avatar load result before continuing Welcome Pack application.

## Welcome Pack manifest format

Place this object in the Avatar asset's `metadata.welcomePack` field. Upload and publish every referenced child asset first, then publish the base Avatar. The server rejects missing, unpublished, wrong-type, malformed, or incompatible references.

```json
{
  "welcomePack": {
    "version": 1,
    "shapeAssetId": "<published-shape-uuid>",
    "skinAssetId": "<published-skin-uuid>",
    "clothingAssetIds": ["<published-sl-bento-clothing-uuid>"],
    "accessoryAssetIds": ["<published-accessory-uuid>"],
    "textureAssetIds": {
      "head": "<published-texture-uuid>",
      "upper": "<published-texture-uuid>",
      "lower": "<published-texture-uuid>"
    }
  }
}
```

`shapeAssetId`, `skinAssetId`, and any `textureAssetIds` zones may be omitted. Clothing and Accessory arrays may contain up to 32 IDs each; texture zones are limited to `head`, `upper`, and `lower`.


### Skin UV Overlay status

- The Skin editor supports per-zone transparent PNG/WebP Overlay layers for Head, Upper and Lower, with layer ordering, opacity and blend mode controls. The compositor combines full-zone atlas images against the current zone Albedo; input images must use the same UV layout/orientation and exact dimensions.
- Overlay image bytes are stored in browser IndexedDB under stable `local-uv-*` IDs; Skin localStorage and Outfit manifests persist only IDs plus layer settings, never blob URLs or Base64 image bytes. Applying a local Outfit resolves the ID back to its IndexedDB Blob and creates a runtime object URL. When a cloud Outfit is saved, local IndexedDB overlay Blobs are uploaded through authenticated `POST /api/skin-uv-overlays`; the returned `cloud-uv-*` IDs replace local IDs in the cloud manifest. Authenticated `GET /api/skin-uv-overlays/{id}` restores the image on another device; owner-scoped `DELETE` supports cleanup. Legacy bounded inline PNG/WebP layers are migrated to cloud assets during save, while existing HTTPS overlay URLs remain external references. The endpoint enforces owner isolation, PNG/WebP content signatures, an 8 MB file limit, and PNG dimension/pixel limits. Local Outfit manifests continue to use IndexedDB IDs; no object URLs or Base64 images are persisted. Production deployment must apply migration 0027 and configure the existing S3/R2 credentials.
- The runtime keeps the base Skin Albedo on UV0 and renders transparent Overlay layers through a separate shader pass sampling `imagoUv1`; authored GLB `uv1` coordinates are preferred, with a copy of UV0 used as a backwards-compatible fallback. Overlay layers do not replace the original SL Albedo. The editor now offers a standard 4096×4096 UV1 atlas with eight 1024×1024 feature tiles (lips, eyeliner, eyeshadow, blush, freckles, nails, body detail, custom), and layers can target a feature tile or an explicit normalized rectangle. Local patch images are drawn into their selected tile at atlas resolution. For these feature tiles to line up, the avatar GLB must author UV1 vertex coordinates into the corresponding tile; fallback UV1 is only a copy of UV0 and cannot automatically isolate lips/eyes from a combined face mesh; to avoid painting a local patch onto an unrelated UV island, feature-tile layers are skipped on meshes without authored GLB `uv1`, while full-atlas layers retain the UV0 fallback. Automatic UV island extraction/remapping and SL BoM baking remain outstanding. The Skin editor provides a downloadable 4096×4096 PNG atlas guide; it is a coordinate guide for mesh/texture authoring, not an automatic unwrap tool.
