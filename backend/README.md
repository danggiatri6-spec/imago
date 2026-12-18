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

This deployment wiring does not by itself make the service production-ready. Email verification, rate limiting, password reset, CSRF/origin hardening, and operational monitoring remain outstanding as listed above.
