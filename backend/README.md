# Imago Backend

独立于 InRealm 的 Imago Go API。Imago 自己管理身份、会话、平台角色、Creator entitlement，以及后续的项目和资产生命周期。

## Run

    cd backend
    cp .env.example .env
    go mod tidy
    go run ./cmd/api

Required:
- `IMAGO_DATABASE_URL`: PostgreSQL connection string
- `IMAGO_HTTP_ADDR`: optional, defaults to `:8080`
- `IMAGO_COOKIE_SECURE`: defaults to `true`; set `false` only for local HTTP development

Apply Imago migrations in order before using authentication:
- `migrations/0001_imago_platform.sql`
- `migrations/0002_imago_sessions.sql`
- `migrations/0003_imago_user_display_names.sql`
- `migrations/0004_imago_account_status.sql`
- `migrations/0005_imago_shapes.sql`
- `migrations/0006_imago_skins.sql`
- `migrations/0007_imago_spaces_occupancy.sql`
- `migrations/0008_imago_skins_object_storage.sql`
- `migrations/0009_imago_auth_rate_limits.sql` and `migrations/0010_imago_email_verification.sql`
- `migrations/0011_imago_cleanup_queue_hardening.sql`
- `migrations/0012_imago_inventory.sql`
- `migrations/0013_imago_inventory_script_language.sql`
- `migrations/0014_imago_inventory_object_binding.sql`
- `migrations/0015_imago_region_estate.sql`
- `migrations/0016_imago_land_parcels.sql`
- `migrations/0017_imago_about_land_media_return.sql`
- `migrations/0018_imago_land_access_lists.sql`
- `migrations/0019_imago_parcel_users.sql`
- `migrations/0020_imago_shared_environment.sql`
- `migrations/0022_imago_inrealm_preview_anchors.sql`
- `migrations/0023_imago_inrealm_decor_inventory.sql`
- `migrations/0024_imago_preview_ip_rate_limits.sql`
- `migrations/0025_cleanup_job_project_audit.sql`

For an existing deployment, run the migration binary once against the configured database before enabling the inventory UI:

    IMAGO_DATABASE_URL="postgres://..." /app/imago-migrate

The migration runner records applied filenames in `imago_schema_migrations`, serializes concurrent runs with a PostgreSQL advisory lock, and skips migrations already applied. Parcel persistence, auto-return/media metadata, and parcel allow/ban lists require migrations `0016` through `0018`; apply them before opening the cloud About Land controls.

## Parcel / About Land API

- `GET /api/v1/spaces/{id}/parcels`: read the persistent 4m-grid parcel map for a published Space or a Space the caller manages.
- `POST /api/v1/spaces/{id}/parcels/bootstrap`: initialize parcel geometry once with `regionSizeM` and a non-overlapping parcel set (unclaimed land may remain outside assigned parcels). Region size must be 16–4096m and divisible by 4; bounds are centered around the region origin.
- `PATCH /api/v1/spaces/{id}/parcels/{parcelId}`: update parcel name, owner label, sale status, price, permission flags, auto-return minutes, media URL, and music URL.
- `POST /api/v1/spaces/{id}/parcels/{parcelId}/subdivide`: split the selected rectangle on the 4m grid; the smallest resulting parcel is 4m × 4m.
- `POST /api/v1/spaces/{id}/parcels/{parcelId}/join`: join another parcel only when both share a complete edge and have identical owner, permissions, sale, auto-return, media, and access-list settings.
- `POST /api/v1/spaces/{id}/parcels/{parcelId}/access`: add or update a user in the parcel allow-list or ban list (maximum 500 entries).
- `DELETE /api/v1/spaces/{id}/parcels/{parcelId}/access/{userId}`: remove a parcel access entry.

Region geometry operations (bootstrap, subdivide, join) require the Region owner, Admin, or an assigned Estate Manager. A Parcel can be assigned to a real Imago account through `ownerUserId`; that assigned Parcel user may update the Parcel's own About Land settings and access list, but cannot subdivide/join parcels, reassign the Parcel, or change Region settings. Only the Region owner/Admin/Estate Manager can assign or clear a Parcel user. Deleting an account clears its Parcel assignment. Geometry changes lock the parent Space row and run in a database transaction. Auto-return is persisted as a setting only; a simulator cleanup worker must enforce it. Media and music URLs are persisted but playback/parcel audio isolation still requires runtime integration. Access/ban entries are stored and displayed but must be enforced by the simulator admission layer before they become security boundaries. The current editor stores rectangular parcel bounds; unclaimed areas are allowed, and arbitrary bitmap-shaped OpenSimulator parcels are not yet supported by this API.

## SL Viewer identity boundary

`IMAGO_INREALM_VIEWER_SECRET` must be held only by a trusted server-side Viewer bridge or relay. Never embed this shared secret in a downloadable public Viewer binary: anyone who extracts it can forge SL identity headers. The current HMAC header scheme is transitional and does not yet provide one-time nonce replay protection or independently prove a viewer's SL login identity. Do not treat it as a production-grade identity boundary for untrusted clients until the signer is moved behind a trusted relay and replay protection is deployed.

## InRealm zero-registration inventory grants

The SL identity HMAC authenticates a request only when its signer is held by a trusted server-side relay; it does not prove that the caller owns an asset or completed a purchase. The current repository does not yet implement a server-owned InRealm product catalog or verified checkout receipt ledger. Therefore `POST /api/v1/inrealm/guest-purchase` returns HTTP 503 for non-Admin callers, and `POST /api/v1/inrealm/inventory` permits manual grants only to Admins. This is intentional fail-closed behavior: client-supplied asset IDs, URLs, names, and permission flags must never mint inventory by themselves. The zero-registration player purchase flow must not be re-enabled until catalog ownership, server-generated asset delivery metadata, and idempotent verified purchase receipts are implemented and tested.

## Object inventory API

- `GET /api/inventory?objectId=<id>`: list the signed-in user's items attached to one object.
- `GET /api/inventory?scope=account`: list account-level items that are not attached to an object (including received transfers).
- `POST /api/inventory`: create an object-bound or account-level item. Mutations require an authenticated Creator or Admin.
- `POST /api/inventory/{id}/attach`: attach an account-level item to an object owned by the signed-in account; the item ID and permissions are retained.
- `POST /api/inventory/{id}/transfer`: transfer an item to another active account. Copy permission determines whether the sender keeps the original or the item is moved.
- `PATCH` and `DELETE /api/inventory/{id}`: update or remove an owned item, subject to its Modify permission.


## Region and Estate API (server-side foundation)

A hosted Imago Space is the Region boundary. Migration `0015_imago_region_estate.sql` stores region rules, four terrain-layer definitions and height thresholds, Covenant text/URL, Estate Managers, Estate Bans, and durable restart requests. Parcel reads require authentication and are available to signed-in users for published Spaces. Region-level land operations require the Region owner (Creator), Admin, or assigned Estate Manager; an assigned Parcel user is scoped to that Parcel's own settings and access list. Estate Managers can manage region settings and the Estate Manager/Ban lists.

- `GET /api/v1/spaces/{id}/region`: read settings, manager list, ban list, and any pending/running restart job.
- `PATCH /api/v1/spaces/{id}/region`: update `disableFlying`, `disableScripts`, `disablePhysics`, `allowDamage`, exactly four `terrainLayers`, `terrainHeightRanges`, `covenantText`, and `covenantUrl`.
- `POST /api/v1/spaces/{id}/region/managers` with `{"userId":"..." }`: add an existing account as Estate Manager (maximum 20; assigned managers may manage region settings.
- `DELETE /api/v1/spaces/{id}/region/managers/{userId}`: remove an Estate Manager.
- `POST /api/v1/spaces/{id}/region/bans` with `{"userId":"...","reason":"..." }`: add an existing account to the Estate Ban list (maximum 500).
- `DELETE /api/v1/spaces/{id}/region/bans/{userId}`: remove an Estate Ban.
- `POST /api/v1/spaces/{id}/region/restart`: enqueue a durable restart request and return HTTP 202.

Public InRealm preview creation is limited to 10 requests per immediate peer IP and Space per hour, in addition to a 60-minute per-Space/per-avatar cooldown. Only a SHA-256 key is persisted for the IP-based throttle; forwarded client-IP headers are deliberately not trusted. If the API is deployed behind a reverse proxy, ensure the Go server's `RemoteAddr` is the actual client peer or configure an authenticated trusted-proxy layer before relying on per-IP fairness.

The restart endpoint only queues work. A region runtime worker, execution state transitions, and actual simulator restart are not implemented yet; a pending job must not be presented as a completed restart. These settings APIs also do not yet enforce movement, scripts, physics, damage, bans, or manager powers inside a live simulation. They are the persistent control-plane foundation, not a complete OpenSim simulator.

## Authentication API

- `POST /api/auth/register`: accepts email, password (12-72 bytes), and optional role (`player` or `creator`). Admin cannot be selected publicly. Creator trial is created once in the same database transaction.
- `POST /api/auth/login`: verifies bcrypt password hash and issues an opaque random session token in an HttpOnly, SameSite=Lax cookie.
- `POST /api/auth/logout`: revokes the server-side session and clears the cookie.
- `GET /api/auth/me`: resolves the current session and computes effective role from current database entitlement.

Only a SHA-256 hash of the opaque session token is stored. Protected requests resolve the user and current trial/payment expiry from PostgreSQL; role claims from the browser are never trusted. Sessions expire after 30 days. The cookie is Secure by default.

## Project API

All project endpoints require a valid Imago session cookie:
- `GET /api/projects`: Admin sees all; Creator sees owned projects and published projects; Player sees published projects only.
- `POST /api/projects`: Creator/Admin create a draft owned by the authenticated account.
- `GET /api/projects/{id}`: visibility is enforced server-side.
- `PATCH /api/projects/{id}`: Creator can edit only owned projects; Admin can manage all. Creator can set draft/published; Admin can also suspend.
- `DELETE /api/projects/{id}`: atomically marks the project `deletion_pending` and enqueues one idempotent `project_cleanup` job. The API process consumes `project_cleanup` jobs in the background, deletes only Imago-prefixed keys from the configured Imago bucket, and removes project metadata only after object deletion succeeds. Failed jobs retry with bounded exponential backoff. This worker does not delete account-level Shape/Skin/inventory assets. Creator-trial owner cleanup remains deferred; expiry immediately changes effective access to Player but does not automatically delete resources.

Player write requests are rejected server-side. The project owner is always taken from the authenticated session, never from the request body.

## Boundary

- This service owns its schema under the `imago_` table namespace.
- It does not import, call, migrate, or delete data from InRealm.
- InRealm source code may be used as an implementation reference only.
- An Imago Admin is not an InRealm Admin.
- Creator trial and paid entitlement are evaluated server-side.

## Current limitations

Password reset, payment webhook verification, per-account asset quotas/abuse controls, and the Creator-trial expiry sweeper/owner-wide cleanup worker are not yet implemented. The project-archive cleanup worker is implemented and runs in the API process; see `docs/CLEANUP_LIFECYCLE.md`. Email verification is enforced for new registrations through Resend; migration 0010 marks existing accounts as verified to preserve access. Login/register attempts are throttled persistently per normalized email key (login: 10 per 15 minutes; registration: 3 per hour); raw email addresses are not stored in the limiter table. Mutation endpoints reject cross-site Fetch Metadata and require an exact configured Origin when the browser sends one. Set `IMAGO_ALLOWED_ORIGIN` to the exact frontend origin; requests with an Origin header are rejected when this setting is empty. This is defense-in-depth, not a substitute for password reset, abuse controls, or a production security review. Do not expose this service as production-ready until these controls and deployment hardening are complete.


### Frontend account configuration

For the GitHub Pages build, add a repository Actions variable named `VITE_API_BASE_URL` with the public HTTPS base URL of the Imago API (for example, `https://api.example.com`, without a trailing path). The Pages workflow injects this value at build time. Do not put database credentials or other secrets in this variable. If it is unset, the UI deliberately refuses registration and login instead of creating misleading local-only accounts.

### Browser authentication deployment

The web app and API should preferably share one origin through a reverse proxy. If they use different origins, set `IMAGO_ALLOWED_ORIGIN` to the exact web-app origin (scheme, host, and optional port; no wildcard) so credentialed CORS preflight is allowed. Keep `IMAGO_COOKIE_SAME_SITE=Lax` for same-site subdomains. Only use `None` when the web app and API are genuinely cross-site, and keep `IMAGO_COOKIE_SECURE=true` (HTTPS is mandatory). The frontend sends the Imago session cookie with `credentials: include`; it never stores the session token in localStorage.


Apply the Imago migrations in order before starting the API: `0001_imago_platform.sql`, `0002_imago_sessions.sql`, then `0003_imago_user_display_names.sql`. Migration 0003 adds the profile display-name field required by the current registration and `/api/auth/me` response contract. Do not run these migrations against InRealm.


### Imago Admin bootstrap and operations

Apply migration `0004_imago_account_status.sql` after migrations 0001-0003. Set `IMAGO_ADMIN_BOOTSTRAP_TOKEN` to a long random secret before first startup. Send one request to `POST /api/admin/bootstrap` with that value in `X-Imago-Bootstrap-Token` and a JSON body containing `email`, `password` (12-72 bytes), and `displayName`. Bootstrap succeeds only while no Imago admin exists; a database advisory lock prevents concurrent first-admin creation. Sign in normally at `/api/auth/login`, then remove the bootstrap secret from the environment and restart the service.

Authenticated Admin-only endpoints:
- `GET /api/admin/users`: list Imago users and current effective entitlement summary.
- `PATCH /api/admin/users/{id}`: set `role` to `creator` or `player`, and/or `status` to `active` or `suspended`. Admin role assignment is intentionally not exposed.
- `POST /api/admin/users/{id}/sessions/revoke`: revoke all active sessions for that Imago user.

Suspending an account immediately blocks authenticated requests and revokes its sessions. Creator trial activation is one-time; toggling a role later does not restart an expired trial. All endpoints and tables belong exclusively to Imago.


## Space occupancy billing (foundation)

Billing is primarily based on a Space's actual occupancy, measured in SL Land Impact (`li_used`). Visitors, accounts and concurrent users are not billed. Migration `0007_imago_spaces_occupancy.sql` adds `imago_spaces` (slug, status, `li_used`, technical `li_capacity`) and `imago_space_usage_snapshots` (append-only occupancy history for each Space).

`internal/billing` contains the pure occupancy billing calculation used by the API layer:
- `billable_li` per billing period: `settlement` (last snapshot, default), `peak` (highest snapshot) or `average` (rounded mean).
- `chargeable_li = max(0, billable_li - free_allowance_li)`.
- `amount_micros = ceil(chargeable_li * unit_price_micros / unit_li)` when a unit price is configured; with `unit_price_micros = 0` (pricing not decided yet) the amount is 0 while occupancy and chargeable LI are still reported.
- Currency, unit price, unit LI, free allowance, billing mode and period are configuration values and must not be hardcoded in the frontend. Payment provider integration and automatic renewal remain pending; until then `billing_mode=manual` lets an Admin activate/extend `paid_until`.

### Space API (occupancy + billing preview)

Public (anonymous, published spaces only):
- `GET /api/v1/public/spaces/{slug}`: returns id, slug, name, sellerName, `liUsed`, `liCapacity`, updatedAt. Drafts, suspended and deletion_pending spaces return 404.

Authenticated Creator/Admin:
- `GET /api/v1/spaces`: Admin lists all spaces; Creator lists owned, non-deleted spaces.
- `POST /api/v1/spaces`: create a draft space (`name`, `slug`, optional `liCapacity`, default 5000 technical placeholder). Occupancy starts at 0.
- `GET /api/v1/spaces/{id}`, `PATCH /api/v1/spaces/{id}`, `DELETE /api/v1/spaces/{id}`: owner/Admin only. Creators can set `draft`/`published`; only Admin can set `suspended` and restore a suspended space; `deletion_pending` is terminal. Publishing is rejected when `li_used > li_capacity`.
- `POST /api/v1/spaces/{id}/usage` with `{"liUsed": 3420}`: updates `li_used` and appends an `imago_space_usage_snapshots` row atomically.
- `GET /api/v1/spaces/{id}/billing-preview`: computes `billableLi`, `chargeableLi`, `amountMicros` from the latest snapshots (or current `liUsed` when no snapshot exists) using environment billing configuration:
  - `IMAGO_BILLING_MODE`: `settlement` (default) / `peak` / `average`
  - `IMAGO_BILLING_UNIT_PRICE_MICROS`: price per `IMAGO_BILLING_UNIT_LI` in micros; default `0` (pricing undecided → amount 0, `pricingConfigured=false`)
  - `IMAGO_BILLING_UNIT_LI`: default `1000`
  - `IMAGO_BILLING_FREE_ALLOWANCE_LI`: default `0`
  - `IMAGO_BILLING_CURRENCY`: default `USD`
  - Invalid billing configuration prevents API startup with a clear error.

Admin manual billing fallback (`billing_mode=manual`):
- `POST /api/admin/users/{id}/entitlement` with `{"days": 30, "mode": "paid"}` (or `"mode": "trial"`): extends `paid_until` or `trial_ends_at` from `max(current, now())` for a Creator account. Admin accounts are rejected by the existing user-management guard; non-Creator accounts return 409. This is the transition path until a payment provider and prices are decided.

## Cloud Shape Assets

Shape assets are stored in Imago's own PostgreSQL metadata table and an S3-compatible object store (AWS S3 or Cloudflare R2). They are not stored in browser IndexedDB. The API requires a valid Imago session cookie and scopes list, download, and delete operations to the authenticated account.

Configure all of the following before enabling Shape uploads:
- `IMAGO_S3_ENDPOINT`: S3-compatible endpoint, e.g. the account R2 endpoint or AWS S3 endpoint.
- `IMAGO_S3_BUCKET`: private bucket name.
- `IMAGO_S3_REGION`: signing region; use `auto` for Cloudflare R2.
- `IMAGO_S3_ACCESS_KEY_ID` and `IMAGO_S3_SECRET_ACCESS_KEY`: server-side credentials. Never expose these to the browser.

Apply `0005_imago_shapes.sql` after the previous Imago migrations. The API exposes:
- `GET /api/shapes`: list the signed-in user's Shapes.
- `POST /api/shapes`: multipart upload (file, name, format, stats).
- `GET /api/shapes/{id}/file`: download a Shape owned by the signed-in user.
- `DELETE /api/shapes/{id}`: delete the user's Shape and cloud object.

Uploads are limited to 100 MB. Player accounts can list/download their own assets but cannot upload, replace, or delete; Creator and Admin roles can write assets. The object bucket must remain private; browser access is proxied through the authenticated Imago API. Cloud storage credentials and bucket provisioning are deployment requirements; the API returns 503 for upload/download when storage is not configured. Shape metadata is only inserted after a successful object upload, and a failed metadata insert triggers best-effort object cleanup.


## Cloud MakeHuman Skins

Imago MakeHuman Skin packages are stored in the authenticated user's private R2/S3 object storage, with account-scoped metadata in PostgreSQL. The browser creates a validated `.imskin` package (including its texture and MakeHuman UV manifest) and uploads the complete package to the API. The API exposes:
- `GET /api/skins`: list the signed-in user's saved Skins.
- `POST /api/skins`: save or replace an account-owned `.imskin` package.
- `GET /api/skins/{id}/file`: download the complete package.
- `DELETE /api/skins/{id}`: delete an account-owned Skin.

Apply `0006_imago_skins.sql` and then `0008_imago_skins_object_storage.sql`. New packages (maximum 22 MiB) are stored in the configured private S3-compatible bucket; legacy BYTEA packages remain readable until separately migrated. Configure the same `IMAGO_S3_*` variables used by Shape storage. All operations are authenticated and scoped to the current Imago user. Player accounts may list/download assets but cannot upload, replace, or delete them; Creator and Admin may write assets. The viewer downloads saved packages during startup, validates the manifest/CRC/MakeHuman UV standard, and registers the extracted texture so Wear and export work after signing in on another device. Configure the frontend `VITE_API_BASE_URL` to the deployed Imago API origin before using cloud assets.

## Railway deployment

The repository includes `backend/Dockerfile`, a standalone migration binary, and a migration runner. Configure the Railway service in its dashboard as follows (do not add a `railway.toml`: Railway has deprecated Config as Code for new services):

1. Create a Railway project and add a PostgreSQL service.
2. Add a service from this GitHub repository. Keep the service root directory at `/`.
3. In the API service build settings, select Dockerfile and set its path to `backend/Dockerfile`.
4. Set the deploy settings:
   - Pre-deploy command: `/app/imago-migrate`
   - Start command: `/app/imago-api`
   - Healthcheck path: `/readyz`
   - Restart policy: `ON_FAILURE`
5. Add these API service variables:
   - `IMAGO_DATABASE_URL`: reference the PostgreSQL service's private connection URL (Railway commonly exposes it as `DATABASE_URL`; map that value to this variable).
   - `IMAGO_COOKIE_SECURE=true`
   - `IMAGO_COOKIE_SAME_SITE=None` for the current GitHub Pages origin plus a Railway API domain, because these are cross-site.
   - `IMAGO_ALLOWED_ORIGIN=https://danggiatri6-spec.github.io` (the exact web origin; do not include the `/imago/` path).
   - `IMAGO_ADMIN_BOOTSTRAP_TOKEN`: a long random one-time secret for first-admin bootstrap; remove it after bootstrap.
6. Deploy. The pre-deploy command applies embedded SQL migrations in filename order and records each completed migration in `imago_schema_migrations`; a PostgreSQL advisory lock prevents concurrent migration runs.
7. The API listens on Railway's assigned `PORT` (or `IMAGO_HTTP_ADDR` if explicitly set). The `/readyz` healthcheck verifies database connectivity.
8. Copy the public API URL into the GitHub repository Actions variable `VITE_API_BASE_URL`, then redeploy the Pages workflow.

Important browser limitation: a GitHub Pages site on `github.io` calling an API on `railway.app` uses a cross-site cookie. `SameSite=None; Secure` is required, but browsers that block third-party cookies may still reject the session cookie. For reliable production login, use a custom domain with the web app and API on the same registrable domain (for example, `app.example.com` and `api.example.com`) or change the authentication transport to a first-party token flow. Do not assume the default Pages/Railway hostnames guarantee persistent browser sessions.

Use a dedicated Imago PostgreSQL database. Never point `IMAGO_DATABASE_URL` at an InRealm database. The API image runs as a non-root user. The migration command is idempotent and only applies files not already recorded in the Imago migration ledger.

This deployment wiring does not by itself make the service production-ready. Password reset, payment webhook verification, per-account asset quotas/abuse controls, cleanup worker execution, and operational monitoring remain outstanding. New registrations require Resend email verification; login/register throttling and CSRF/Origin defenses are implemented. The Render flow is documented in `DEPLOYMENT_RENDER.md`.
