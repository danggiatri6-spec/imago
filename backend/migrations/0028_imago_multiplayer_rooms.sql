-- Shared visitor presence and room chat for independent browser sessions.
CREATE TABLE IF NOT EXISTS imago_room_peers (
    room_id TEXT NOT NULL,
    user_id UUID NOT NULL,
    display_name VARCHAR(80) NOT NULL,
    space_tier VARCHAR(24) NOT NULL,
    position_x DOUBLE PRECISION NOT NULL,
    position_y DOUBLE PRECISION NOT NULL,
    position_z DOUBLE PRECISION NOT NULL,
    yaw DOUBLE PRECISION NOT NULL,
    anim_state VARCHAR(12) NOT NULL,
    has_face_frame BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, user_id),
    CHECK (char_length(room_id) BETWEEN 1 AND 120),
    CHECK (space_tier IN ('chatroom','room','town','residential','private-land','anna','sandbox')),
    CHECK (anim_state IN ('idle','walk','run','jump','swim','sit','emote'))
);
CREATE INDEX IF NOT EXISTS imago_room_peers_live_idx
    ON imago_room_peers(room_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS imago_room_messages (
    id UUID PRIMARY KEY,
    room_id TEXT NOT NULL,
    user_id UUID NOT NULL,
    display_name VARCHAR(80) NOT NULL,
    channel VARCHAR(12) NOT NULL DEFAULT 'local',
    body VARCHAR(500) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (char_length(room_id) BETWEEN 1 AND 120),
    CHECK (channel IN ('local','group'))
);
CREATE INDEX IF NOT EXISTS imago_room_messages_recent_idx
    ON imago_room_messages(room_id, created_at DESC);


-- Atomic guest chat cooldown. This prevents concurrent requests from racing
-- through a SELECT-then-INSERT cooldown check.
CREATE TABLE IF NOT EXISTS imago_room_chat_rate_limits (
    room_id TEXT NOT NULL,
    user_id UUID NOT NULL,
    last_sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, user_id),
    CHECK (char_length(room_id) BETWEEN 1 AND 120)
);
