# Imago account and project cleanup lifecycle

This document describes the staged cleanup contract. Cleanup is deliberately not run during API startup or inline with a user request.

## Access changes immediately

The auth effective-role function evaluates the stored Creator trial and paid entitlement timestamps on every authenticated request. Once a trial or paid period expires, the effective role is Player immediately; the cleanup queue is not an access-control gate. Admin accounts are never demoted by Creator trial logic.

## Queue semantics

Migration 0011_imago_cleanup_queue_hardening.sql extends imago_cleanup_jobs with explicit job kind, optional project target, lease fields, and retry cap. It adds partial unique indexes to avoid duplicate live owner-wide or project jobs. Completed jobs remain as audit records.

- User-archived projects are first marked deletion_pending; this hides them from non-admin reads and blocks restoring them through the project API.
- Owner-wide cleanup is reserved for Creator trial expiry or explicit account cleanup. It must never be used for Admin accounts.
- A periodic sweeper should enqueue expired Creator trials once using cleanup_enqueued_at and mark that Creator's projects/spaces deletion_pending in the same database transaction.
- The API process runs a periodic project-cleanup worker. It claims due `project_cleanup` jobs with `FOR UPDATE SKIP LOCKED`, issues a fresh lock_token, and leases them with locked_at. A worker may complete a job only while it owns the current token. Stale leases are reclaimable; exhausted stale leases are left failed for operator inspection.
- On failure, persist a bounded error, increment attempts, clear the lease and set available_at with exponential backoff. Exhausted jobs remain failed for operator inspection. Owner-wide `owner_cleanup` jobs are deliberately not consumed by this worker until the full paid-entitlement and retention policy is implemented.

## Deletion order and recovery

1. Mark records pending; keep metadata and foreign keys intact.
2. Enumerate exact object keys from Imago asset, Shape and Skin metadata, scoped by owner/project. Never construct a key from user-provided names.
3. Delete objects from Imago's configured private R2 bucket. Treat an already-missing object as success; never touch an InRealm bucket.
4. Delete the project row only when it is still `deletion_pending`; its Imago asset metadata is removed by foreign-key cascade.
5. Mark the job completed in the same transaction. The job retains its project UUID as audit history (migration 0025 removes the old `ON DELETE SET NULL` relationship).

If object deletion partially succeeds, the next attempt repeats it safely. If the DB step fails after object deletion, the job retries; missing objects are accepted and the still-present metadata allows the retry to finish. Avoid deleting metadata before object deletion, because that would lose the key needed to clean an orphaned object.

## Deployment sequencing

Migration 0011 is additive. Apply it only after migrations 0001–0010 on the dedicated Imago database. The project worker is now wired into the API process and requires the Imago S3-compatible storage configuration only when a project actually has object keys to delete. The Creator-trial sweeper and owner-wide cleanup worker are still not implemented; do not describe trial cleanup as automatic.
