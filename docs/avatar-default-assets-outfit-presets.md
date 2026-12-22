# Imago Avatar Default Asset Library and Outfit Presets

## Product behavior

- Admin-created or admin-uploaded Avatar assets are reviewed and published into the platform catalog. Only published catalog assets are treated as built-in defaults.
- Asset types: complete avatar, Shape, Skin, Clothing, Accessory, and Texture. Each record carries file format, content type, storage key, SHA-256, thumbnail, metadata, and rig/UV compatibility metadata.
- User-created assets remain in the user's inventory unless explicitly published by an administrator. Publishing must never silently convert a private user asset into a platform asset.
- The left-side Avatar entry opens the Avatar/Wardrobe floater. Its first action is Load Welcome Pack, which applies a compatible complete avatar preset as one atomic appearance change. The user can then replace individual Shape, Skin, Clothing, Accessory, and Texture slots.
- The user can save the current appearance as a named outfit preset. Each preset includes a versioned asset manifest and a screenshot preview captured from the live 3D viewport. The screenshot is stored as an image asset, not as an unbounded base64 payload in localStorage.
- Presets must retain asset IDs and version/hash references so later catalog updates do not silently change an already-saved outfit. Missing or incompatible assets are reported before applying the preset.

## Data model

Migration 0026_imago_avatar_catalog_and_outfits.sql introduces:
- imago_avatar_assets: admin-uploaded platform assets. Uploads enter draft state; only explicit admin publication exposes them to users.
- imago_avatar_outfit_presets: private user presets and platform Welcome Pack presets, including a screenshot object-storage reference and an immutable asset manifest.

The migration is only the persistence foundation. It does not by itself implement authenticated admin upload/publish endpoints, R2 object transfer, client catalog loading, rig-specific wearable attachment, or cloud outfit CRUD.

## Implementation order

1. Add authenticated admin upload, validate file signatures/formats and size, store objects in R2, and create draft catalog rows. Admin publish/withdraw actions control publication_state and is_builtin.
2. Add read-only published catalog endpoints and user-owned outfit preset CRUD endpoints. Enforce admin role server-side; never trust a client-supplied is_builtin. The outfit endpoints enforce owner-only reads, updates, deletes, and screenshot access.
3. Add the Avatar left-rail entry and Welcome Pack action; load the whole appearance atomically, then support per-slot replacement.
4. Extend the wearable runtime to attach only assets compatible with the active body rig and UV standard. Skin and texture assets must retain the existing SLUV/BoM compatibility checks.
5. Save a live viewport screenshot to R2 and persist its object key with the outfit manifest. The current implementation renders cloud thumbnails in My Outfits and supports create, rename, overwrite-current-look, delete, and apply. Rename and overwrite use the owner-scoped PUT endpoint.

## Current incremental UI work

The current branch adds a bounded JPEG screenshot thumbnail to local outfit presets as a temporary preview path. It is intentionally capped and validated; cloud-backed screenshot storage replaces this local preview path in the completed feature.


## Rigged Clothing import contract
- Platform Clothing uploads accept rigged GLB/VRM files and automatically inspect their SkinnedMesh count, skeleton bone names, and actually weighted bones before upload.
- The importer identifies SL Bento, MakeHuman, Mixamo, and VRM-style humanoid naming; stores the detected rig profile, match confidence, weighted-bone coverage, and unmapped bone names in compatibility metadata.
- Static meshes are rejected from the Rigged Clothing upload path. Unknown or incompletely mapped rigs remain drafts for review instead of being advertised as compatible.
- This is the import-time skeleton inspection and compatibility gate. Runtime retargeting/attachment of uploaded catalog garments onto the live Avatar remains a separate implementation step; detection is not represented as completed garment wearing.
