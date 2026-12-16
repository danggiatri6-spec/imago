# Imago Platform Roles & Creator Trial

## Roles
- Admin: global Imago administration.
- Creator: create, edit, publish and manage only projects owned by that account.
- Player: browse and enter published worlds; no project write or asset upload permissions.

The stored account role is not sufficient to authorize Creator actions. Every request computes effective role from the current entitlement in the database. A Creator trial lasts seven days from first server-side activation. Once the trial expires, an unpaid account is immediately treated as Player, including requests made with older access tokens or open realtime connections after their next authorization check.

## Payment
Only a verified payment-provider webhook may extend paid_until. Verify provider signatures, persist provider event IDs for idempotency, reject stale/out-of-order events, and never accept a browser-provided paid flag.

## Expiry and cleanup
Expiry revokes write access immediately. Cleanup is a separate, idempotent worker operation scoped only to rows and object-storage keys owned by Imago. It must never call an InRealm delete API or traverse foreign storage namespaces.

Project data removal is staged through imago_cleanup_jobs. Permanent object deletion must be guarded by an explicit retention policy/configuration before the worker is enabled. This keeps authorization expiry deterministic without silently hard-deleting creator work before the retention window is decided.

## Admin bootstrap
No public registration endpoint may accept admin or super_admin. Admin creation must be a one-time protected operational action, not a client-selected role.
