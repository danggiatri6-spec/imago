# Imago Avatar Default Asset Library and Outfit Presets

## Implemented behavior

- Admin uploads create draft platform assets. Only explicit admin publication exposes an asset in the published catalog; publishing is protected by server-side admin checks.
- Supported catalog records: complete Avatar (VRM), Shape (GLB/OBJ/DAE), Skin (.wearable / LLWearable v22), Clothing (GLB/VRM), Accessory (GLB/VRM), and Texture (PNG/JPEG/WebP).
- Complete VRM Avatar assets can be loaded from the Welcome Pack section in the Avatar floater. The current Welcome Pack action loads one complete VRM asset; it is not yet a multi-file atomic manifest of independent Shape/Skin/Clothing/Texture assets.
- Published SL Bento Rigged Clothing can be selected from the Avatar floater. The runtime downloads the garment by stable catalog ID and binds its SkinnedMesh to the active SL Bento skeleton. Only direct SL Bento matches are eligible for publication as automatically wearable Clothing.
- Saved My Outfits presets support cloud create, rename, overwrite, delete, and apply. Presets retain the complete Avatar catalog ID, built-in accessory and MakeHuman selections, published static platform Accessory catalog IDs, SL Bento Rigged Clothing catalog IDs, sanitized SL Shape v3 and compact SL Skin visual-parameter snapshots, and a viewport screenshot stored in S3-compatible object storage. Applying an outfit restores the saved Shape and Skin parameter values through the live editor event paths. Skin texture image data is intentionally not embedded in the 64 KB manifest; stable per-zone Texture catalog IDs (head/upper/lower) are saved and re-downloaded through the authenticated catalog file endpoint when applying the outfit on another device. Only catalog-backed Albedo references are restored; arbitrary local uploads and PBR normal/roughness/metallic/AO maps are not yet portable. Static platform Accessory GLB/VRM scenes attach to SL Bento head/chest/pelvis/hand/foot anchors; optional metadata `attachmentPoint` and bounded `attachmentTransform` (position/rotation/scale) control placement. Skinned accessory files are rejected and must use the Rigged Clothing workflow.
- Local outfit storage remains as a fallback if the cloud API is unavailable. Cloud screenshots are owner-scoped and validated as JPEG, PNG, or WebP with a 1 MB limit. Outfit manifests are limited to 64 KB.

## Persistence and deployment

Migration `0026_imago_avatar_catalog_and_outfits.sql` introduces:
- `imago_avatar_assets`: admin-managed platform asset catalog with publication state, compatibility and metadata.
- `imago_avatar_outfit_presets`: private user outfit manifests and screenshot object-storage references.

The migration has not been applied to production. Production use also requires valid S3/R2 endpoint, bucket, region, access-key and secret-key configuration. Cloud storage and database behavior have not yet been verified end-to-end against the production deployment.

## Compatibility and safety

- The import UI inspects SkinnedMesh, source bones, and actually weighted bones. Mixamo, VRM-humanoid, MakeHuman, and unknown skeletons may be classified for review, but are not automatically retargeted.
- The admin UI blocks upload as a publishable wearable unless the report is `rigProfile: sl-bento` and `match: direct`. The backend independently rejects publication of Clothing records without those compatibility fields.
- The live binder rejects missing weighted-bone mappings instead of silently assigning them to an unrelated bone.
- Rigged Clothing IDs are persisted in cloud and local outfit manifests and restored when an outfit is applied.

## Remaining work

- Published SL Shape v3 parameter assets and per-zone Albedo Texture assets are wired to their existing live editor slots. Outfit presets persist and restore bounded SL Skin visual parameters plus stable per-zone catalog Texture IDs for head/upper/lower Albedo. PBR normal/roughness/metallic/AO references and arbitrary local texture uploads are not yet portable. Native SL Skin `.wearable` v22 files are accepted by the admin upload path and validated as Skin wearable type 1; Viewer-side application, texture UUID resolution, SLUV/BoM material mapping, and original-material restoration are not yet implemented. Published static Accessory assets now have a viewer equip/unequip path on SL Bento; accessory attachment metadata and visual fit still require asset-by-asset validation.
- Native Skin upload accepts and validates LLWearable v22 files. Viewer-side wearable application, SL texture UUID resolution, SLUV/BoM material mapping, and original-material restoration are still outstanding.
- Mixamo/VRM/MakeHuman clothing needs proportion-aware retargeting, bone-length compensation, and fit-preview validation.
- The complete Welcome Pack should eventually become a versioned manifest that atomically applies independent Avatar, Shape, Skin, Clothing, Accessory, and Texture assets.
- Apply migration 0026 and run authenticated end-to-end tests against the configured production database and object store before launch.


Avatar Studio now provides numeric per-accessory position/rotation/scale controls. Per-outfit transforms are bounded and persisted with My Outfits; viewport drag-gizmo editing remains future work.
