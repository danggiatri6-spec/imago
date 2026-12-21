-- Latest authoritative avatar transform per user and room.
CREATE TABLE IF NOT EXISTS imago_room_presence (
  room_id TEXT NOT NULL CHECK (room_id ~ '^[a-zA-Z0-9_-]{1,80}$'),
  user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  space_tier TEXT NOT NULL CHECK (space_tier IN ('chatroom','room','town','residential','private-land','anna','sandbox')),
  packet BYTEA NOT NULL CHECK (octet_length(packet) BETWEEN 10 AND 65536),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX IF NOT EXISTS imago_room_presence_recent_idx
  ON imago_room_presence(room_id, updated_at DESC);
