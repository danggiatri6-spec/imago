# Save Imago scenes to InRealm Viewer

The Creator workspace now includes **Build → Export → 保存到 InRealm Viewer** for authenticated Imago Creators and Admins (the configured super-admin accounts are Admins for this permission check).

## What the action does

- Uses the current Imago HttpOnly session to request a short-lived, one-use export authorization.
- Creator authorization is checked against the source Imago space owner on the server. Admins can save spaces within their admin scope.
- Exports the active scene's visible mesh geometry and embedded textures into a self-contained GLB.
- Uploads the GLB and the full source `WorldSceneManifest` to the InRealm Cloud API at `https://viewer.inrealm.cc`.
- First save creates an InRealm draft; subsequent saves of the same Imago space create a new revision of the same InRealm Scene.

The shared signing secret is never exposed to browser code. The save token is short-lived, scoped to one source scene, and consumed once. The InRealm Owner Console can also request a separate one-use read token to list imported scenes (Creator: own scenes; Admin/Super Admin: all Imago-owned scenes).

## Deployment configuration

Set the same strong secret (at least 32 characters) on both server services:

- Imago API: `IMAGO_INREALM_BRIDGE_SECRET`
- InRealm Cloud API: `INREALM_BRIDGE_SECRET`

Set `VITE_INREALM_VIEWER_API_BASE_URL=https://viewer.inrealm.cc` on the Imago web build. Add `https://inrealm.cc` to InRealm Cloud's `INREALM_CORS_ORIGINS`, and add `https://viewer.inrealm.cc` to Imago API's `IMAGO_ALLOWED_ORIGIN` so the InRealm Owner Console can request a scoped scene-list token.

## Current compatibility boundary

The exported GLB includes supported visible meshes and embedded textures. The original Imago manifest is also preserved in the InRealm Scene Pack v2 extension, including sky, water, and procedural primitive data. The native Viewer currently loads the GLB geometry layer; it does not yet consume every Imago-only environment or interaction field. The save action therefore preserves these fields without claiming that all of them already render in the native Viewer.

Saving is not publishing or deploying. It does not use a Parcel and does not consume a paid Avatar deployment slot. Avatar deployment capacity is managed separately by the number of paid slots.
