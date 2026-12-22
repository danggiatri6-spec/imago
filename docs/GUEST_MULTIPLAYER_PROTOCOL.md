# Guest multiplayer room protocol

This protocol is for anonymous visitors in an Imago world. It is separate from the authenticated account/session API and does not grant editing permissions.

## Room identity

The browser creates one UUID v4 guest ID for the current page session. A room key is the stable world ID plus the selected space tier:

`{worldId}:{spaceTier}`

All visitors must use the same world ID and tier to see one another. The backend validates UUID syntax, display-name length, space tier, room-name length, and packet size. Guest IDs and display names are client-provided identifiers; do not treat them as verified account identity.

## Endpoints

### `GET /api/v1/rooms/{room}/stream`

Server-Sent Events stream. Each event is a JSON room snapshot:

- `roomId`
- `peerCount`
- `peers[]`: user ID, display name, position, yaw, animation state, space tier, face-frame presence, update timestamp
- `messages[]`: the most recent 30 room chat messages

Within one API process, all SSE connections in the same room share one snapshot poller. The poller loads peers plus the latest 30 chat messages from PostgreSQL once per second and fans the immutable snapshot out to subscribers. Each subscriber has a one-item buffer; slow clients are advanced to the newest snapshot rather than blocking other clients. The process caps active room pollers at 256, evicts a room when its last subscriber disconnects, and closes subscribers if snapshot loading fails. SSE reconnects automatically; the next subscription restores current presence and recent chat. This is process-local only; multiple API instances still poll independently.

### `POST /api/v1/rooms/{room}/sync`

Request JSON:

```json
{
  "userId": "UUID",
  "displayName": "Visitor",
  "spaceTier": "town",
  "packetBase64": "..."
}
```

The base64 packet is the existing 10-byte compact transform format, optionally followed by face-frame bytes:

| Offset | Encoding | Meaning |
|---|---|---|
| 0 | uint8 | Version 1 in low 7 bits; high bit indicates face-frame payload |
| 1–2 | int16 LE | X position in centimetres |
| 3–4 | int16 LE | Y position in centimetres |
| 5–6 | int16 LE | Z position in centimetres |
| 7–8 | uint16 LE | Yaw normalized over 0–2π |
| 9 | uint8 | Animation index: idle, walk, run, jump, swim, sit, emote |
| 10+ | bytes | Optional face-frame payload |

The frontend posts a heartbeat at approximately 4 Hz. Presence is considered live for 20 seconds after the last update. Each API process applies an aggregate token-bucket ceiling of 400 sync requests/second with a burst of 800, and 20 chat requests/second with a burst of 40; excess requests receive HTTP 429 with `Retry-After: 1`. These are process-wide capacity guards, not per-IP fairness controls, and capacity is multiplied by the number of API instances. Each API process also accepts at most 256 concurrent room SSE streams; excess connections receive HTTP 503 with `Retry-After: 5`. Stale presence cleanup runs at most once per minute rather than on every avatar heartbeat.

### `POST /api/v1/rooms/{room}/messages`

Request JSON:

```json
{
  "userId": "UUID",
  "displayName": "Visitor",
  "channel": "local",
  "text": "Hello everyone"
}
```

Supported channels are `local` and `group`. Messages are limited to 500 UTF-8 bytes. A database-backed atomic per-room/per-guest cooldown rejects messages sent within 700 ms of the previous message, including concurrent attempts. Messages are persisted and appear in SSE snapshots. Old chat and cooldown rows are pruned after seven days.

## Deployment

1. Deploy the API and frontend from the same PR.
2. Run `cd backend && go run ./cmd/migrate` against the dedicated Imago database; this applies `0026_imago_multiplayer_rooms.sql`.
3. Set API `IMAGO_ALLOWED_ORIGIN` to the exact frontend origin, including scheme and hostname, with no trailing slash.
4. Set frontend build variable `VITE_API_BASE_URL` to the API origin. If omitted, the viewer falls back to `https://api.inrealm.cc`.
5. Configure edge/WAF per-IP rate limits for `/api/v1/rooms/*/stream`, `/sync`, and `/messages` before public anonymous access. The API's token buckets are aggregate per-process capacity guards, not per-IP abuse controls; guest UUIDs are client supplied and can be rotated by an attacker. Do not trust arbitrary `X-Forwarded-For` values at the application layer; configure client-IP enforcement at the trusted edge.
6. Verify the room endpoints with three independent browser profiles/devices before scaling the test to ten.

## Ten-guest smoke test

- First open the same world and space tier in three independent browser profiles/devices; verify each guest sees exactly the other two and never itself.
- Open a fourth client in a different world/room key; verify it sees none of the first three.
- Then scale to ten independent browser profiles/devices.
- Confirm each browser establishes an EventSource connection to `/stream`.
- Confirm each browser sends `/sync` at approximately 4 Hz and receives the other nine guest IDs in snapshots.
- Walk and turn each avatar; confirm position and yaw update in the other sessions. Stop while facing a non-default direction; the remote avatar must retain that heading.
- Send a unique local and group chat message from each guest; confirm delivery to the other sessions within two seconds.
- Close one browser; confirm its peer disappears after the 20-second presence lease.
- Repeat after an API restart to verify snapshots recover from PostgreSQL.

The current peer model is a lightweight remote-avatar representation. Full avatar appearance, outfit, inventory, voice transport, and authenticated identity replication are separate features.
