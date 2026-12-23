# Imago Platform Roles & Creator Promotion

## Identity ladder

| Identity | How obtained | Permissions |
| --- | --- | --- |
| **Explorer** | Unregistered visitor | Browse published worlds, try on appearance, view landmarks and chat. No account, no inventory sync, no building. |
| **Player** | Public registration (`POST /api/auth/register` always creates `account_role = 'player'`) | Browse worlds, save appearance/outfits/landmarks/inventory, and receive **one personal Homestead land** (`imago_spaces` + `imago_land_parcels` + `imago_user_homesteads`) provisioned atomically with registration. |
| **Land Owner (scoped Creator)** | Automatically true for a Player on their own Homestead / own parcel or space | Full Creator-equivalent build, rez, terrain, object edit and environment rights **scoped to that own land only**. The platform role remains `player`; the role badge never changes to Creator. |
| **Creator** | Player submits `POST /api/auth/creator-requests` (reason 10–1000 chars) and an **Admin** explicitly approves via `POST /api/admin/creator-requests/{id}/decision` | Global Creator rights across permitted projects, exhibit upload/publish, and a 7-day Creator trial entitlement created atomically with approval. |
| **Admin** | Protected one-time bootstrap only | Global Imago administration and Creator promotion review. Public registration and client-side toggles can never create Admin. |

**No self-elevation.** A client cannot promote itself: URL parameters (`?role=creator`, `?mode=curator`), local role badge clicks, registration payloads, local account backups, and local storage sessions are all ignored for authorization. Every authenticated request reloads the account role, entitlement, Homestead and pending promotion status from PostgreSQL. Approval of a promotion request is the only server path from `player` to `creator` besides explicit Admin user management.

## Authentication

Authentication uses bcrypt password hashes and opaque random session tokens. Only the token hash is stored in `imago_sessions`; cookies are HttpOnly, SameSite=Lax, Secure by default, and revocable server-side. New registrations require email verification before login. Expired unpaid Creators resolve to Player even when using a previously issued session.

## Promotion workflow

1. `POST /api/auth/creator-requests` with `{"reason": "..."}` (requires active Player session, 10–1000 chars, rate-limited, at most one `pending` request per user via partial unique index).
2. `GET /api/auth/creator-requests` returns the account's own request history and review notes.
3. `GET /api/admin/creator-requests` lists all applications for Admins, pending first.
4. `POST /api/admin/creator-requests/{id}/decision` with `{"approve": true|false, "note": "..."}` locks the request row, rejects double decisions, and on approval atomically sets `account_role = 'creator'` plus a 7-day `imago_creator_entitlements` trial. Rejection requires a review note.

## Payment

Only a verified payment-provider webhook may extend `paid_until`. Verify provider signatures, persist provider event IDs for idempotency, reject stale/out-of-order events, and never accept a browser-provided paid flag.

## Expiry and cleanup

Expiry revokes write access immediately. Cleanup is a separate, idempotent worker operation scoped only to rows and object-storage keys owned by Imago. It must never call an InRealm delete API or traverse foreign storage namespaces.

Project data removal is staged through `imago_cleanup_jobs`. Permanent object deletion must be guarded by an explicit retention policy/configuration before the worker is enabled. This keeps authorization expiry deterministic without silently hard-deleting creator work before the retention window is decided.

## Project & land access

Project handlers enforce role and owner checks on every request. Players can list/read published projects only and manage only their own Homestead/land. Approved Creators can create projects and edit/archive only their own projects. Admins can manage all projects. Land handlers check `imago_spaces.owner_user_id`, `imago_land_parcels.owner_user_id` and `imago_estate_managers`, so own-land Creator rights never leak into other regions. The DELETE endpoint only marks `deletion_pending`; it does not physically delete records or objects.

## Admin operations

Admin APIs can list Imago users, switch users between Creator and Player, review Creator promotion applications, suspend/reactivate accounts, and revoke active sessions. They cannot promote another account to Admin. The last active Admin cannot be suspended. Creator trial dates are not reset by repeated role changes. Suspension blocks subsequent authenticated requests and revokes existing sessions. These controls are confined to the Imago database and never grant InRealm privileges.

## Remaining security work

Email verification is implemented for registration/login; login/register rate limiting, explicit origin/CSRF protection for cross-site deployments, payment webhook verification, asset upload authorization and realtime session revocation must be verified for the production deployment.
