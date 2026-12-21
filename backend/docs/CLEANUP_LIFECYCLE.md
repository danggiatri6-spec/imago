# Imago account and project cleanup lifecycle

This document records the implemented behavior and the deliberately deferred account-retention policy.

## Creator entitlement and access

- A public Creator registration creates one seven-day trial in the same transaction as the account.
- Every authenticated request resolves the current entitlement from PostgreSQL. A Creator remains a Creator while either the trial end or paid-until timestamp is in the future; otherwise the effective role is Player.
- Expiry changes access immediately. No background job is needed to demote access, and Admin accounts are never demoted by Creator entitlement logic.
- The repository does not yet implement a trial-expiry sweeper, an owner-wide cleanup executor, or a retention/grace-period policy. Trial expiry therefore does **not** automatically delete projects, Spaces, Shapes, Skins, or inventory.

## Project archive and worker

- A user-initiated project archive marks only that project `deletion_pending` and enqueues one idempotent `project_cleanup` job in the same database transaction.
- The API process starts a background worker at API startup. It polls immediately and then every 15 seconds, processing up to five jobs per batch.
- The worker claims only `project_cleanup` jobs using `FOR UPDATE SKIP LOCKED`, assigns a fresh `lock_token`, and leases the job. A stale lease can be reclaimed after 15 minutes. Exhausted stale jobs are marked failed for operator inspection.
- The worker enumerates `imago_assets.storage_key` rows for that project. It accepts only keys under the `imago/` namespace and deletes objects from the configured Imago S3-compatible bucket using SigV4. HTTP 404 is treated as already deleted.
- Object-store deletion must succeed before project metadata is deleted. Final project deletion and job completion happen in one database transaction after the worker verifies that it still owns the lease and that the project remains `deletion_pending`.
- Failures preserve project metadata and retry with bounded exponential backoff (up to 12 attempts). Partial object deletion is safe to retry because missing objects count as success.
- Migration `0025_cleanup_job_project_audit.sql` removes the project foreign key from cleanup jobs so the project UUID remains available in completed-job audit history.

## Explicit non-goals and protected assets

- The project worker does **not** enumerate or delete account-level Shape, Skin, or inventory objects. These are user-owned assets, not project assets, and remain outside project archive scope.
- The worker does not consume `owner_cleanup` jobs. Do not enqueue owner-wide jobs as a substitute for project archive.
- No automated Creator trial expiry deletion is currently active. Before implementing it, define the grace period, paid-entitlement precedence, renewal/payment race handling, export/recovery window, and exactly which owned resources are retained or deleted. Then implement the entitlement transition and cleanup enqueue atomically, with Admin exclusion and tests.
- No InRealm storage, database, or account data is read or deleted by this Imago worker.

## Migration and deployment

The migration runner embeds every `*.sql` file in this directory, sorts by filename, records each applied filename in `imago_schema_migrations`, and serializes concurrent runs with a PostgreSQL advisory lock. The Docker image builds `/app/imago-migrate`; run it as the deployment pre-start/pre-deploy step before the API starts. This includes migration `0025_cleanup_job_project_audit.sql`.

The worker needs `IMAGO_S3_ENDPOINT`, `IMAGO_S3_BUCKET`, `IMAGO_S3_ACCESS_KEY_ID`, and `IMAGO_S3_SECRET_ACCESS_KEY` only when the project has object keys to delete. Use credentials scoped to the Imago bucket; never reuse InRealm credentials or point this API at an InRealm database.
