# Security remediation: admin identity and API contract

## Scope and branch

This remediation is being prepared on `security/p0-admin-auth-api-contract`, based on `feat/firestorm-pie-menu-parity`. It does not modify `main`, PR #20, or PR #21.

## P0 — administrator identity

- The admin console no longer reads a browser-stored trusted session to decide whether someone is an administrator.
- The console restores its session using `GET /api/auth/me`; login uses `POST /api/auth/login`; logout uses `POST /api/auth/logout`.
- The console only opens when the server reports `effectiveRole === "admin"`.
- The account-management panel now reads `GET /api/admin/users` and writes role/status changes through `PATCH /api/admin/users/{id}`.
- The UI no longer offers browser-side creation of a `super_admin` or local role promotion.
- Legacy browser account data is not used for authorization. Exported backups contain an empty legacy account list, and imports ignore legacy account credentials.
- The bootstrap endpoint remains server-side only: `POST /api/admin/bootstrap` requires the secret `IMAGO_ADMIN_BOOTSTRAP_TOKEN` in `X-Imago-Bootstrap-Token`. Do not put that token in browser code, localStorage, or a public frontend environment variable. The endpoint is one-time and closes after the first admin exists.

## P1 — unverified SL identity headers

`IMAGO_ALLOW_UNVERIFIED_SL_HEADERS=true` bypasses signature validation when no viewer shared secret is configured. Startup now rejects this setting unless `IMAGO_ENV=development`. The default environment is `production`, so an unset environment variable is fail-closed. Production/staging must use the HMAC-signed SL identity headers and a configured `IMAGO_INREALM_VIEWER_SECRET`.

## API contract findings

The Go backend currently registers these relevant routes:

| Capability | Backend route | Auth |
|---|---|---|
| Register / login / logout / current user | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me` | Cookie session |
| Admin bootstrap | `POST /api/admin/bootstrap` | Bootstrap secret |
| Admin user list / update / session revoke | `/api/admin/users`, `/api/admin/users/{id}`, `/api/admin/users/{id}/sessions/revoke` | Admin session |
| Space management | `/api/v1/spaces` and `/api/v1/spaces/{id}` | Authenticated |
| Published space lookup | `GET /api/v1/public/spaces/{slug}` | Public |
| Projects | `/api/projects` and `/api/projects/{id}` | Authenticated |

The public catalogue gap is now partially addressed by `GET /api/v1/public/spaces?q=&limit=24&cursor=`:
- It returns only published spaces, with a minimal anonymous projection (`id`, `slug`, `name`, `sellerName`, LI summary, `updatedAt`).
- Search matches the published space name or slug; page size is bounded to 1–50 (default 24).
- Pagination uses the stable slug cursor and returns `nextCursor`.
- It does not expose owner IDs, drafts, private management records, project data, or scene manifests.

This is a public discovery/catalogue endpoint only. It does not satisfy the viewer scene-detail contract; a separate scene manifest API remains required.

The following legacy frontend contracts are not registered by the current Go backend:

- `GET /api/v1/worlds` and `GET /api/v1/worlds/{id}`
- `GET /api/v1/creators` and `GET /api/v1/creators/{id}`
- `GET /api/v1/users/me/avatar`

These cannot safely be mapped to `/api/v1/spaces`: the spaces list is authenticated and returns ownership/LI management records, while the public space route returns only one published-space summary by slug. Neither route returns the viewer's `WorldDetail` / `sceneManifest` contract. Projects are also a distinct resource and are not interchangeable with published worlds.

Until a proper public catalogue, scene-detail, creator-directory, and avatar-profile API is implemented, the frontend service now fails closed with explicit 501-style `WorldApiError` codes instead of sending requests to nonexistent endpoints. In a configured app, catalogue failure is shown as an API error and must not be replaced with demo worlds or demo creators.

## Demo data policy

- Demo worlds/creators are now available only in a Vite development build when `VITE_API_BASE_URL` is not configured.
- A production build without `VITE_API_BASE_URL` starts in an error state and does not populate the catalogue with demo worlds.
- A configured API that lacks the catalogue endpoints reports the missing contract; it does not silently fall back to demo data.

## Remaining work (not claimed complete)

1. Implement a public published-space catalogue with search/pagination and a viewer-compatible scene manifest response.
2. Implement public creator directory and authenticated avatar-profile endpoints, or remove their frontend features until those endpoints exist.
3. Move Sim/Skybox administration, billing rates/usage, pipeline assets, and OAR archive operations from browser-local stores to server-backed endpoints. The current admin console still contains legacy local-data tools; server authentication protects entry, but local-only actions are not a substitute for persistent server administration.
4. Investigate the missing `0021` migration. The current runner applies existing filenames in sorted order and does not enforce contiguous numbering; do not invent a no-op `0021` until Git history and the production migration ledger establish whether a deleted migration must be restored.
5. Add end-to-end tests proving non-admin sessions receive 403 from every admin route and admin UI cannot be entered with forged localStorage values.

## Verification notes

The new frontend tests assert that missing catalogue/detail contracts fail closed without issuing network requests. Full CI/build results must be checked on the final branch head before this remediation is considered complete.
