-- Cloud-backed user Shape assets. Imago-owned data only; never apply to InRealm.
CREATE TABLE IF NOT EXISTS imago_shapes (
    id UUID PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    format TEXT NOT NULL CHECK (format IN ('obj', 'dae', 'glb')),
    file_name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    storage_key TEXT NOT NULL UNIQUE,
    byte_size BIGINT NOT NULL CHECK (byte_size > 0 AND byte_size <= 104857600),
    mesh_count INTEGER NOT NULL CHECK (mesh_count > 0),
    vertex_count BIGINT NOT NULL CHECK (vertex_count > 0),
    triangle_count BIGINT NOT NULL CHECK (triangle_count >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imago_shapes_owner_created_idx ON imago_shapes(owner_user_id, created_at DESC);
