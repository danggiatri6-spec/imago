# Imago account and project cleanup lifecycle

This document describes the staged cleanup contract. Cleanup is deliberately not run during API startup or inline with a user request.

## Access changes immediately

The auth effective-role function evaluates the stored Creator trial and paid entitlement timestamps on every authenticated request. Once a trial or paid period expires, the effective role is Player immediately; the cleanup queue is not an access-control gate. Admin accounts are never demoted by Creator trial logic.

## Queue semantics

Migration 0011_imago_cleanup_queue_hardening.sql extends imago_cleanup_jobs with explicit job kind, optional project target, lease fields, and retry cap. It adds partial unique indexes to avoid duplicate live owner-wide or project jobs. Completed jobs remain as audit records.

- User-archived projects are first marked deletion_pending; this hides them from non-admin reads and blocks restoring them through the project API.
- Owner-wide cleanup is reserved for Creator trial expiry or explicit account cleanup. It must never be used for Admin accounts.
- A periodic sweeper should enqueue expired Creator trials once using cleanup_enqueued_at and mark that Creator's projects/spaces deletion_pending in the same database transaction.
- A worker should claim due jobs with FOR UPDATE SKIP LOCKED, issue a fresh lock_token, and lease them with locked_at. A worker may complete a job only while it owns the current token.
- On failure, persist a bounded error, increment attempts, clear the lease and set available_at with exponential backoff. Exhausted jobs remain failed for operator inspection.

## Deletion order and recovery

1. Mark records pending; keep metadata and foreign keys intact.
2. Enumerate exact object keys from Imago asset, Shape and Skin metadata, scoped by owner/project. Never construct a key from user-provided names.
3. Delete objects from Imago's configured private R2 bucket. Treat an already-missing object as success; never touch an InRealm bucket.
4. Delete corresponding metadata and project/space records in a database transaction, relying on Imago's foreign-key cascades only after object cleanup succeeds.
5. Mark the job completed.

If object deletion partially succeeds, the next attempt repeats it safely. If the DB step fails after object deletion, the job retries; missing objects are accepted and the still-present metadata allows the retry to finish. Avoid deleting metadata before object deletion, because that would lose the key needed to clean an orphaned object.

## Deployment sequencing

Migration 0011 is additive. Apply it only after migrations 0001–0010 on the dedicated Imago database. Until a worker and sweeper are deployed, expiration still changes effective access immediately, but pending projects and stored objects may remain; do not describe cleanup as automatic yet.
