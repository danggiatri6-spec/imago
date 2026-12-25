# Imago deployment (Render + Supabase + Cloudflare R2)

This deployment is independent of InRealm. Create a dedicated Supabase project/database for Imago; never reuse an InRealm database or credentials.

## Render Blueprint

Use **New > Blueprint** and select this repository/branch. The Blueprint creates:
- `imago-api`: Go Docker API, using repository root as Docker context and `backend/Dockerfile`.
- `imago-web`: Vite static frontend.

Both services have `autoDeploy: false` so a commit does not silently roll out. Deploy manually after configuring the environment.

The API health check is `/healthz`. It checks process health only; verify database connectivity separately with `/readyz` after migrations.

## Required setup order

1. Create a dedicated Supabase project for Imago. Copy its PostgreSQL connection string into Render's `IMAGO_DATABASE_URL`. Supabase's direct database host is IPv6-only and Render cannot reach it, so use the **Session pooler** connection string (host `aws-<region>.pooler.supabase.com`, port `5432`, user `postgres.<project-ref>`). Keep `sslmode=require` in the URL. Do not use the transaction pooler (port `6543`) because the Go `pgx` driver uses prepared statements.
2. Create a Cloudflare R2 bucket for Imago assets. Create an R2 access key scoped to that bucket and enter the endpoint, bucket, access key ID and secret in the Render API service variables. Do not put secrets in GitHub or frontend variables.
3. Before enabling the API for users, back up the Imago database and apply **all embedded migrations** to the dedicated Imago database. The current repository includes migrations through `0030_imago_role_promotion_and_homestead.sql` (the migration runner applies every embedded migration that has not already been recorded). Do not manually stop at `0026` or use a migration list copied from an older deployment note. The free Render service may not provide an interactive shell, so the free-tier path is to run the migration from a trusted local machine with Go 1.26: set `IMAGO_DATABASE_URL` in your local environment, then run `cd backend && go run ./cmd/migrate`. Alternatively, use a platform one-off job if available. Never point this command at InRealm.
4. Deploy `imago-web`. Set `VITE_API_BASE_URL` to the exact HTTPS URL shown for the deployed API, with no trailing slash, then trigger a new static-site deploy because Vite embeds this value at build time.
5. Set API `IMAGO_ALLOWED_ORIGIN` to the exact HTTPS origin shown for the deployed static site (scheme + host only, no path), then redeploy the API.
6. Configure preview rate-limit client IP trust for the actual ingress path, then redeploy:
   - **Public Render ingress only:** Render documents that public Web Service traffic passes through Cloudflare and forwards `CF-Connecting-IP` ([Render DDoS / client IP guidance](https://render.com/articles/how-render-handles-ddos-attacks), [Render PocketBase trusted-proxy guidance](https://render.com/articles/host-pocketbase-on-render)). Set `IMAGO_TRUST_CF_CONNECTING_IP=true` only if this API is reached exclusively through Render's public ingress and no untrusted private-network caller can reach it. Render's Cloudflare edge rejects caller-supplied `CF-Connecting-IP`; do not assume the same for private-network traffic, which bypasses Cloudflare.
   - **Other reverse proxies:** set `IMAGO_TRUSTED_PROXY_CIDRS` to the exact CIDR ranges of the direct proxy peers and confirm their forwarding-chain behavior. The API trusts `X-Forwarded-For` only behind those peers.
   - If neither trust mode is safely established, leave both unset; the API falls back to the direct peer address. Do not copy Render outbound IP ranges as ingress proxy ranges, and never use `0.0.0.0/0` or `::/0`.
7. Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (a sender verified in Resend), `IMAGO_API_PUBLIC_URL` (the deployed API HTTPS URL), and `IMAGO_WEB_URL` (the deployed static site HTTPS URL) on the API service. New registrations require email verification; existing accounts are backfilled as verified. Note that Resend's sandbox sender `onboarding@resend.dev` only delivers to the Resend account owner's own address; verify a sending domain in Resend to deliver verification mail to other addresses.
8. Create the first Imago Admin using `POST /api/admin/bootstrap` with `X-Imago-Bootstrap-Token` (this endpoint is protected by the one-time bootstrap token, not a cookie):

   ```bash
   curl -X POST https://<imago-api-host>/api/admin/bootstrap \
     -H 'Content-Type: application/json' \
     -H "X-Imago-Bootstrap-Token: $IMAGO_ADMIN_BOOTSTRAP_TOKEN" \
     -d '{"email":"admin@example.com","password":"<12-72 byte password>","displayName":"Imago Admin"}'
   ```

   After successful bootstrap, remove `IMAGO_ADMIN_BOOTSTRAP_TOKEN` from Render and redeploy the API.
9. Verify `/healthz`, `/readyz`, registration/login, cookie persistence, project permissions, Shape upload/download and Skin flows before inviting users.

## Cloudflare upload Worker

The upload presign Worker is a separate deployment; Render does not deploy it. Its Wrangler entry point/configuration is `worker/wrangler.toml`. From the repository root, deploy it with:

```bash
npx wrangler@4 deploy --config worker/wrangler.toml
```

Before deploying, set these Worker secrets/variables in the Cloudflare dashboard (Workers & Pages → the Worker → Settings → Variables and Secrets): `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BASE_URL`, `ALLOWED_ORIGIN`, and `PRESIGN_TOKEN_SECRET`. The `PRESIGN_TOKEN_SECRET` value must exactly match API `IMAGO_UPLOAD_PRESIGN_SECRET`. Use the exact frontend origin; never use `*`. Scope the R2 key to the Imago bucket. Optional `R2_SIGN_CONTENT_LENGTH=false` is only a compatibility fallback if R2 rejects signed Content-Length. Optional KV binding setup is documented in `worker/wrangler.toml`; without KV, rate limiting is isolate-local and best-effort.

After setting secrets, deploy and verify that `POST /api/upload/presign` rejects unauthenticated requests and that an authenticated upload can PUT an asset to R2.

## Storage status

Both Shape files and new Skin packages use the private S3-compatible/R2 bucket. Migration `0008_imago_skins_object_storage.sql` adds object keys and package sizes while preserving existing Skin `BYTEA` rows for backward-compatible downloads. Existing packages are not copied automatically; use the documented legacy-read path and plan a separate one-off migration if existing database packages need to be moved to R2.

## Cookie and origin notes

The Render web and API hostnames are different origins, so credentialed CORS is required. `onrender.com` is listed in the Public Suffix List, so `imago-web.onrender.com` and `imago-api.onrender.com` are treated as **cross-site** by browsers even though they share the suffix. On the free `*.onrender.com` hostnames this means:

- The session cookie needs `IMAGO_COOKIE_SAME_SITE=None` together with `IMAGO_COOKIE_SECURE=true` (the Blueprint default). With `Lax`, browsers never attach `imago_session` to the frontend's `fetch()` calls. Browsers that block all third-party cookies (for example Safari, or Firefox with strict tracking protection) will still reject the cookie; use Chrome/Edge for the MVP smoke test and move both services under one registrable custom domain (for example `app.example.com` and `api.example.com`) to return to `SameSite=Lax`.
- Mutating requests (`POST`/`PUT`/`PATCH`/`DELETE`) are accepted when the `Origin` header exactly matches `IMAGO_ALLOWED_ORIGIN`. The exact origin is checked even if the browser labels the request `cross-site`. Requests without an `Origin` header need Fetch Metadata that is not `cross-site`. Never disable these checks or `Secure` to work around a deployment issue.

The frontend always sends requests with `credentials: "include"`. Test actual login/session persistence in target browsers before relying on it.

## Free-tier limitations

Render Free web services can sleep when idle and cold-start on the next request. Supabase Free projects may pause after inactivity and have storage/compute limits. R2 has free-tier quotas. These plans are suitable for early testing, not guaranteed always-on production hosting. Recheck current provider limits and backup/export options before launch.

## Not production-ready yet

The backend still lacks password reset, payment webhook verification, per-account asset quotas/abuse controls, and cleanup worker execution. New registrations require Resend email verification; existing accounts are backfilled as verified by migration 0010. Login and registration are persistently throttled by normalized account key; state-changing requests enforce the exact configured `Origin` allow-list (and reject `cross-site` Fetch Metadata when no `Origin` is sent). Set `IMAGO_ALLOWED_ORIGIN` before browser use. These safeguards do not replace a full production security review. Do not advertise public production readiness until the remaining controls are implemented and tested. The current `/healthz` endpoint does not prove database readiness; use `/readyz` after migration.
