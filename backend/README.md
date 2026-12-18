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
- `DELETE /api/projects/{id}`: marks the project `deletion_pending`; this is a soft state transition, not a physical deletion or storage cleanup.

Player write requests are rejected server-side. The project owner is always taken from the authenticated session, never from the request body.

## Boundary

- This service owns its schema under the `imago_` table namespace.
- It does not import, call, migrate, or delete data from InRealm.
- InRealm source code may be used as an implementation reference only.
- An Imago Admin is not an InRealm Admin.
- Creator trial and paid entitlement are evaluated server-side.

## Current limitations

Email verification, login/register rate limiting, password reset, CSRF/origin policy for cross-site deployments, payment webhook verification, asset upload authorization, and cleanup worker execution are not yet implemented. Do not expose this service as production-ready until these controls and deployment hardening are complete.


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

Uploads are limited to 100 MB. The object bucket must remain private; browser access is proxied through the authenticated Imago API. Cloud storage credentials and bucket provisioning are deployment requirements; the API returns 503 for upload/download when storage is not configured. Shape metadata is only inserted after a successful object upload, and a failed metadata insert triggers best-effort object cleanup.


## Cloud MakeHuman Skins

Imago MakeHuman Skin packages are persisted in the authenticated user's PostgreSQL account storage. The browser creates a validated `.imskin` package (including its texture and MakeHuman UV manifest) and uploads the complete package to the API. The API exposes:
- `GET /api/skins`: list the signed-in user's saved Skins.
- `POST /api/skins`: save or replace an account-owned `.imskin` package.
- `GET /api/skins/{id}/file`: download the complete package.
- `DELETE /api/skins/{id}`: delete an account-owned Skin.

Apply `0006_imago_skins.sql` after the previous migrations. Packages are stored as PostgreSQL BYTEA (maximum 22 MiB); this does not require S3/R2 configuration. All operations are authenticated and scoped to the current Imago user. The viewer downloads saved packages during startup, validates the manifest/CRC/MakeHuman UV standard, and registers the extracted texture so Wear and export work after signing in on another device. Configure the frontend `VITE_API_BASE_URL` to the deployed Imago API origin before using cloud assets.
