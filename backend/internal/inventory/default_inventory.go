package inventory

import (
    "context"
    "errors"

    "github.com/jackc/pgx/v5"
)

// platformDefaultOwnerID resolves the configured super-admin account. The
// super-admin's own inventory is the platform catalog; no client-supplied
// account id is ever trusted for this lookup.
func (h *Handler) platformDefaultOwnerID(ctx context.Context) (string, error) {
    if len(h.SuperAdminEmails) == 0 {
        return "", nil
    }
    var id string
    err := h.DB.QueryRow(ctx, `
        SELECT id::text
        FROM imago_users
        WHERE lower(email)=ANY($1::text[]) AND account_role='admin' AND account_status='active'
        ORDER BY created_at
        LIMIT 1
    `, h.SuperAdminEmails).Scan(&id)
    if errors.Is(err, pgx.ErrNoRows) {
        return "", nil
    }
    return id, err
}

// defaultFolderIDMap maps the super-admin's system-folder IDs to the current
// user's corresponding system folders. Custom default folders keep their
// shared IDs and are exposed read-only.
func (h *Handler) defaultFolderIDMap(ctx context.Context, userID, defaultOwnerID string) (map[string]string, error) {
    result := make(map[string]string)
    if defaultOwnerID == "" || defaultOwnerID == userID {
        return result, nil
    }
    rows, err := h.DB.Query(ctx, `
        SELECT source.id::text, target.id::text
        FROM imago_inventory_folders source
        JOIN imago_inventory_folders target
          ON target.owner_user_id=$1 AND target.folder_key=source.folder_key
        WHERE source.owner_user_id=$2 AND source.is_system=TRUE
    `, userID, defaultOwnerID)
    if err != nil { return nil, err }
    defer rows.Close()
    for rows.Next() {
        var sourceID, targetID string
        if err := rows.Scan(&sourceID, &targetID); err != nil { return nil, err }
        result[sourceID] = targetID
    }
    return result, rows.Err()
}
