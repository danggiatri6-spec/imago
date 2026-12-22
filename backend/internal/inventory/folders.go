package inventory

import (
    "errors"
    "net/http"
    "strings"
    "time"

    "github.com/danggiatri6-spec/imago/backend/internal/auth"
    "github.com/jackc/pgx/v5"
)

type Folder struct {
    ID string `json:"id"`
    ParentID string `json:"parentId,omitempty"`
    FolderKey string `json:"folderKey"`
    Name string `json:"name"`
    IsSystem bool `json:"isSystem"`
    IsDefault bool `json:"isDefault"`
    SortOrder int `json:"sortOrder"`
    CreatedAt time.Time `json:"createdAt"`
    UpdatedAt time.Time `json:"updatedAt"`
}

type systemFolder struct { key, name, parent string; order int }

var defaultSystemFolders = []systemFolder{
    {"body-parts", "Body Parts", "", 10},
    {"skins", "Skins", "body-parts", 12},
    {"shapes", "Shapes", "body-parts", 14},
    {"clothing", "Clothing", "", 20},
    {"objects", "Objects", "", 30},
    {"animations", "Animations", "", 40},
    {"gestures", "Gestures", "", 45},
    {"sounds", "Sounds", "", 50},
    {"scripts", "Scripts", "", 60},
    {"notecards", "Notecards", "", 70},
    {"settings", "Settings (EEP)", "", 80},
    {"outfits", "Outfits", "", 90},
    {"current-outfit", "Current Outfit", "", 100},
    {"received-items", "Received Items", "", 110},
    {"lost-and-found", "Lost And Found", "", 120},
    {"trash", "Trash", "", 130},
    {"textures", "Textures", "", 140},
    {"landmarks", "Landmarks", "", 150},
    {"snapshots", "Photo Album", "", 175},
    {"inrealm-decor", "InRealm Decor", "objects", 180},
}

func (h *Handler) RegisterUnifiedRoutes(mux *http.ServeMux, authenticated func(http.Handler) http.Handler) {
    mux.Handle("GET /api/inventory/folders", authenticated(http.HandlerFunc(h.listFolders)))
    mux.Handle("POST /api/inventory/folders", authenticated(http.HandlerFunc(h.createFolder)))
}

func (h *Handler) ensureSystemFolders(r *http.Request, tx pgx.Tx, ownerID string) error {
    ids := make(map[string]string, len(defaultSystemFolders))
    for _, folder := range defaultSystemFolders {
        var parent any
        if folder.parent != "" {
            parentID, ok := ids[folder.parent]
            if !ok { return errors.New("invalid system folder parent order") }
            parent = parentID
        }
        id, err := newUUID()
        if err != nil { return err }
        _, err = tx.Exec(r.Context(), `
            INSERT INTO imago_inventory_folders(id, owner_user_id, parent_id, folder_key, name, is_system, sort_order)
            VALUES($1,$2,$3,$4,$5,TRUE,$6)
            ON CONFLICT(owner_user_id, folder_key) DO NOTHING
        `, id, ownerID, parent, folder.key, folder.name, folder.order)
        if err != nil { return err }
        var storedID string
        if err := tx.QueryRow(r.Context(), `SELECT id::text FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key=$2`, ownerID, folder.key).Scan(&storedID); err != nil { return err }
        ids[folder.key] = storedID
    }
    return nil
}

func (h *Handler) listFolders(w http.ResponseWriter, r *http.Request) {
    u, ok := auth.UserFromContext(r.Context())
    if !ok { inventoryError(w, http.StatusUnauthorized, "authentication required"); return }
    defaultOwnerID, err := h.platformDefaultOwnerID(r.Context())
    if err != nil { inventoryError(w, 500, "could not resolve platform default inventory"); return }
    tx, err := h.DB.Begin(r.Context())
    if err != nil { inventoryError(w, 500, "database unavailable"); return }
    defer tx.Rollback(r.Context())
    if err := h.ensureSystemFolders(r, tx, u.ID); err != nil { inventoryError(w, 500, "could not initialize inventory folders"); return }
    if defaultOwnerID != "" && defaultOwnerID != u.ID {
        if err := h.ensureSystemFolders(r, tx, defaultOwnerID); err != nil { inventoryError(w, 500, "could not initialize platform inventory folders"); return }
    }
    if err := tx.Commit(r.Context()); err != nil { inventoryError(w, 500, "could not save inventory folders"); return }
    folders := make([]Folder, 0, 32)
    rows, err := h.DB.Query(r.Context(), "SELECT id::text, COALESCE(parent_id::text,''), folder_key, name, is_system, sort_order, created_at, updated_at FROM imago_inventory_folders WHERE owner_user_id=$1 ORDER BY sort_order, lower(name)", u.ID)
    if err != nil { inventoryError(w, 500, "could not list inventory folders"); return }
    for rows.Next() {
        var f Folder
        if err := rows.Scan(&f.ID, &f.ParentID, &f.FolderKey, &f.Name, &f.IsSystem, &f.SortOrder, &f.CreatedAt, &f.UpdatedAt); err != nil { rows.Close(); inventoryError(w, 500, "could not read inventory folders"); return }
        folders = append(folders, f)
    }
    rows.Close()
    if err := rows.Err(); err != nil { inventoryError(w, 500, "could not read inventory folders"); return }
    if defaultOwnerID != "" && defaultOwnerID != u.ID {
        systemFolderMap, err := h.defaultFolderIDMap(r.Context(), u.ID, defaultOwnerID)
        if err != nil { inventoryError(w, 500, "could not map platform inventory folders"); return }
        sharedRows, err := h.DB.Query(r.Context(), "SELECT id::text, COALESCE(parent_id::text,''), folder_key, name, is_system, sort_order, created_at, updated_at FROM imago_inventory_folders WHERE owner_user_id=$1 AND is_system=FALSE ORDER BY sort_order, lower(name)", defaultOwnerID)
        if err != nil { inventoryError(w, 500, "could not list platform inventory folders"); return }
        for sharedRows.Next() {
            var f Folder
            if err := sharedRows.Scan(&f.ID, &f.ParentID, &f.FolderKey, &f.Name, &f.IsSystem, &f.SortOrder, &f.CreatedAt, &f.UpdatedAt); err != nil { sharedRows.Close(); inventoryError(w, 500, "could not read platform inventory folders"); return }
            if mapped, ok := systemFolderMap[f.ParentID]; ok { f.ParentID = mapped }
            f.IsDefault = true
            folders = append(folders, f)
        }
        sharedRows.Close()
        if err := sharedRows.Err(); err != nil { inventoryError(w, 500, "could not read platform inventory folders"); return }
    }
    inventoryJSON(w, 200, map[string]any{"folders": folders})
}

func (h *Handler) createFolder(w http.ResponseWriter, r *http.Request) {
    u, ok := auth.UserFromContext(r.Context())
    if !ok { inventoryError(w, http.StatusUnauthorized, "authentication required"); return }
    var in struct { Name string `json:"name"`; ParentID string `json:"parentId"` }
    if !inventoryDecode(w, r, &in) { return }
    name := strings.TrimSpace(in.Name)
    if utf8Length(name) < 1 || utf8Length(name) > 80 { inventoryError(w, 400, "folder name must be 1-80 characters"); return }
    tx, err := h.DB.Begin(r.Context())
    if err != nil { inventoryError(w, 500, "database unavailable"); return }
    defer tx.Rollback(r.Context())
    if err := h.ensureSystemFolders(r, tx, u.ID); err != nil { inventoryError(w, 500, "could not initialize inventory folders"); return }
    var parent any
    if in.ParentID != "" {
        var parentID string
        if err := tx.QueryRow(r.Context(), `SELECT id::text FROM imago_inventory_folders WHERE id=$1 AND owner_user_id=$2`, in.ParentID, u.ID).Scan(&parentID); err != nil {
            if errors.Is(err, pgx.ErrNoRows) { inventoryError(w, 404, "parent folder not found") } else { inventoryError(w, 500, "could not validate parent folder") }
            return
        }
        parent = parentID
    }
    id, err := newUUID()
    if err != nil { inventoryError(w, 500, "could not allocate folder"); return }
    key := "custom:" + id
    var f Folder
    err = tx.QueryRow(r.Context(), `
        INSERT INTO imago_inventory_folders(id, owner_user_id, parent_id, folder_key, name, is_system)
        VALUES($1,$2,$3,$4,$5,FALSE)
        RETURNING id::text, COALESCE(parent_id::text,''), folder_key, name, is_system, sort_order, created_at, updated_at
    `, id, u.ID, parent, key, name).Scan(&f.ID, &f.ParentID, &f.FolderKey, &f.Name, &f.IsSystem, &f.SortOrder, &f.CreatedAt, &f.UpdatedAt)
    if err != nil { inventoryError(w, 500, "could not create inventory folder"); return }
    if err := tx.Commit(r.Context()); err != nil { inventoryError(w, 500, "could not save inventory folder"); return }
    inventoryJSON(w, 201, f)
}

func utf8Length(value string) int { return len([]rune(value)) }
