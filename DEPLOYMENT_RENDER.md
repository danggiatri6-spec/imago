# Imago deployment (Render + Supabase + Cloudflare R2)

This deployment is independent of InRealm. Create a dedicated Supabase project/database for Imago; never reuse an InRealm database or credentials.

## Render Blueprint

Use **New > Blueprint** and select this repository/branch. The Blueprint creates:
- `imago-api`: Go Docker API, using repository root as Docker context and `backend/Dockerfile`.
- `imago-web`: Vite static frontend.

Both services have `autoDeploy: false` so a commit does not silently roll out. Deploy manually after configuring the environment.

The API health check is `/healthz`. It checks process health only; verify database connectivity separately with `/readyz` after migrations.

## Required setup order

1. Create a dedicated Supabase project for Imago. Copy its PostgreSQL connection string into Render's `IMAGO_DATABASE_URL`. Prefer the Supabase connection option compatible with Render's outbound network (use the session pooler if direct IPv6 connectivity is unavailable).
2. Create a Cloudflare R2 bucket for Imago assets. Create an R2 access key scoped to that bucket and enter the endpoint, bucket, access key ID and secret in the Render API service variables. Do not put secrets in GitHub or frontend variables.
3. Before enabling the API for users, back up the Imago database and apply all embedded migrations (including `0009_imago_auth_rate_limits.sql` and `0010_imago_email_verification.sql`) to the dedicated Imago database. The free Render service may not provide an interactive shell, so the free-tier path is to run the migration from a trusted local machine with Go 1.23: set `IMAGO_DATABASE_URL` in your local environment, then run `cd backend && go run ./cmd/migrate`. Alternatively, use a platform one-off job if available. Never point this command at InRealm.
4. Deploy `imago-web`. Set `VITE_API_BASE_URL` to the exact HTTPS URL shown for the deployed API, with no trailing slash, then trigger a new static-site deploy because Vite embeds this value at build time.
5. Set API `IMAGO_ALLOWED_ORIGIN` to the exact HTTPS origin shown for the deployed static site (scheme + host only, no path), then redeploy the API.
6. Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (a sender verified in Resend), `IMAGO_API_PUBLIC_URL`, and `IMAGO_WEB_URL` on the API service. New registrations require email verification; existing accounts are backfilled as verified. Test delivery to an address permitted by your Resend account.
7. Create the first Imago Admin using `POST /api/admin/bootstrap` with `X-Imago-Bootstrap-Token`. After successful bootstrap, remove `IMAGO_ADMIN_BOOTSTRAP_TOKEN` from Render and redeploy the API.
8. Verify `/healthz`, `/readyz`, registration/login, cookie persistence, project permissions, Shape upload/download and Skin flows before inviting users.

## Storage status

Both Shape files and new Skin packages use the private S3-compatible/R2 bucket. Migration `0008_imago_skins_object_storage.sql` adds object keys and package sizes while preserving existing Skin `BYTEA` rows for backward-compatible downloads. Existing packages are not copied automatically; use the documented legacy-read path and plan a separate one-off migration if existing database packages need to be moved to R2.

## Cookie and origin notes

The Render web and API hostnames are different origins, so credentialed CORS is required. They are normally sibling subdomains of `onrender.com` and therefore same-site in modern browsers; keep `IMAGO_COOKIE_SAME_SITE=Lax` and `IMAGO_COOKIE_SECURE=true`. The frontend must send requests with credentials. Test actual login/session persistence in target browsers before relying on it. If the browser blocks cookies or deployment domains differ in site context, move both behind a shared custom domain/reverse proxy when the domain is available; do not weaken cookie security to work around a deployment issue.

## Free-tier limitations

Render Free web services can sleep when idle and cold-start on the next request. Supabase Free projects may pause after inactivity and have storage/compute limits. R2 has free-tier quotas. These plans are suitable for early testing, not guaranteed always-on production hosting. Recheck current provider limits and backup/export options before launch.

## Not production-ready yet

The backend still lacks password reset, payment webhook verification, per-account asset quotas/abuse controls, and cleanup worker execution. New registrations require Resend email verification; existing accounts are backfilled as verified by migration 0010. Login and registration are persistently throttled by normalized account key; state-changing requests reject cross-site Fetch Metadata and enforce the exact configured Origin. Set `IMAGO_ALLOWED_ORIGIN` before browser use. These safeguards do not replace a full production security review. Do not advertise public production readiness until the remaining controls are implemented and tested. The current `/healthz` endpoint does not prove database readiness; use `/readyz` after migration.
