# Imago Platform Roles & Creator Trial

## Roles
- Admin: global Imago administration.
- Creator: create, edit, publish and manage only projects owned by that account.
- Player: browse and enter published worlds; no project write or asset upload permissions.

Public registration accepts only Player or Creator. Admin bootstrap must be a protected operational action. A Creator trial lasts seven days from first server-side activation and is created atomically with account registration. Re-registering or logging in never resets it.

Authentication uses bcrypt password hashes and opaque random session tokens. Only the token hash is stored in `imago_sessions`; cookies are HttpOnly, SameSite=Lax, Secure by default, and revocable server-side. Each authenticated request reloads the account and current entitlement from PostgreSQL. Expired unpaid Creators resolve to Player even when using a previously issued session.

## Payment
Only a verified payment-provider webhook may extend `paid_until`. Verify provider signatures, persist provider event IDs for idempotency, reject stale/out-of-order events, and never accept a browser-provided paid flag.

## Expiry and cleanup
Expiry revokes write access immediately. Cleanup is a separate, idempotent worker operation scoped only to rows and object-storage keys owned by Imago. It must never call an InRealm delete API or traverse foreign storage namespaces.

Project data removal is staged through `imago_cleanup_jobs`. Permanent object deletion must be guarded by an explicit retention policy/configuration before the worker is enabled. This keeps authorization expiry deterministic without silently hard-deleting creator work before the retention window is decided.

## Project access

Project handlers enforce role and owner checks on every request. Players can list/read published projects only. Creators can create projects and edit/archive only their own projects. Admins can manage all projects. The DELETE endpoint only marks `deletion_pending`; it does not physically delete records or objects.

## Remaining security work
Email verification, login/register rate limiting, password reset, explicit origin/CSRF protection for cross-site deployments, payment webhook verification, asset upload authorization and realtime session revocation are not yet implemented. These are required before production exposure.


## Admin operations

The first Imago Admin is created only through the one-time protected bootstrap endpoint while no Admin exists. Public registration cannot create Admin accounts. Admin APIs can list Imago users, switch users between Creator and Player, suspend/reactivate accounts, and revoke their active sessions. They cannot promote another account to Admin. The last active Admin cannot be suspended. Creator trial dates are not reset by repeated role changes. Suspension blocks subsequent authenticated requests and revokes existing sessions. These controls are confined to the Imago database and never grant InRealm privileges.
