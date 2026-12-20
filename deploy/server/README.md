# Imago on a single Linux server (Docker Compose + Caddy)

Runs the whole MVP on one host behind **one origin** (`https://<IMAGO_DOMAIN>`):

| Service | Role |
| --- | --- |
| `caddy` | HTTPS (auto TLS), serves the built frontend from `./dist`, reverse-proxies `/api/*`, `/healthz`, `/readyz` to `api:8080` |
| `api` | Go API from `backend/Dockerfile` (the image also contains `/app/imago-migrate`) |
| `postgres` | Dedicated Imago Postgres 16 database |

Because the viewer and the API share one origin, the session cookie works with `SameSite=Lax` and no CORS configuration is needed.

## Prerequisites

- Linux server (Ubuntu 22.04+ recommended), 2 vCPU / 4 GB RAM / 15 GB disk.
- Docker Engine and the Compose v2 plugin (`docker compose version` works).
- A domain whose A/AAAA record points at the server, with inbound TCP 80 and 443 open (Caddy obtains the certificate automatically).
  - No domain yet? You can test with `http://<server-ip>` by setting `IMAGO_COOKIE_SECURE=false`, replacing `https://imago.example.com` with `http://<server-ip>` and making the Caddy site block `http://` only — but use HTTPS before inviting anyone.

## Steps

```bash
# 1. Get the code
git clone https://github.com/danggiatri6-spec/imago.git
cd imago

# 2. Build the frontend into ./dist. VITE_API_BASE_URL is embedded at build time
#    and must be the public origin (no trailing slash).
corepack enable
pnpm install --frozen-lockfile
VITE_API_BASE_URL=https://imago.example.com pnpm exec vite build

#    No Node.js on the host? Build in a throw-away container instead:
# docker run --rm -v "$PWD":/app -w /app node:22-alpine sh -c \
#   'corepack enable && pnpm install --frozen-lockfile && VITE_API_BASE_URL=https://imago.example.com pnpm exec vite build'

# 3. Configure secrets
cp deploy/server/imago.env.example deploy/server/imago.env
#    Edit deploy/server/imago.env: IMAGO_DOMAIN, POSTGRES_PASSWORD, IMAGO_ALLOWED_ORIGIN,
#    IMAGO_API_PUBLIC_URL, IMAGO_WEB_URL, IMAGO_ADMIN_BOOTSTRAP_TOKEN, Resend, R2/S3.

# 4. Start the stack, then apply all database migrations
docker compose -f deploy/server/docker-compose.yml --env-file deploy/server/imago.env up -d --build
docker compose -f deploy/server/docker-compose.yml --env-file deploy/server/imago.env run --rm --entrypoint /app/imago-migrate api

# 5. Verify
curl -fsS https://imago.example.com/healthz
curl -fsS https://imago.example.com/readyz
```

Open `https://imago.example.com` — the viewer should load and show the login/register dialog.

### 6. Create the first Admin

```bash
curl -X POST https://imago.example.com/api/admin/bootstrap \
  -H 'Content-Type: application/json' \
  -H "X-Imago-Bootstrap-Token: <the value from imago.env>" \
  -d '{"email":"admin@example.com","password":"<12-72 byte password>","displayName":"Imago Admin"}'
```

Then remove `IMAGO_ADMIN_BOOTSTRAP_TOKEN` from `deploy/server/imago.env` and reload the API:

```bash
docker compose -f deploy/server/docker-compose.yml --env-file deploy/server/imago.env up -d api
```

## Operational notes

- **Email verification**: new accounts get a Resend verification mail (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, sender domain verified in Resend) and cannot sign in until the link is opened. Without Resend you can verify a test account directly:
  ```bash
  docker compose -f deploy/server/docker-compose.yml --env-file deploy/server/imago.env \
    exec postgres psql -U imago -d imago -c "UPDATE imago_users SET email_verified_at = now() WHERE email = 'you@example.com';"
  ```
- **Shape / Skin storage**: uploads use the private S3-compatible bucket (`IMAGO_S3_*`, Cloudflare R2 or MinIO). Without it the API still starts and serves the rest, but upload endpoints answer 503.
- **Changing the domain**: rebuild `./dist` with the new `VITE_API_BASE_URL` (step 2), update the `https://...` variables in `imago.env`, then `docker compose ... up -d`.
- **Updating**: `git pull`, rebuild `./dist`, `docker compose ... up -d --build`, then run the migrate command again (migrations are idempotent).
- **Backups**: back up the `imago_pgdata` volume (or `pg_dump`) and the R2 bucket.
- **Not production-hardened yet**: no password reset, payment webhook verification, per-account quotas or cleanup worker. Use for invited testing only.