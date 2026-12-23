package inventory

import (
    "net/http"
    "strings"
    "time"
    "github.com/danggiatri6-spec/imago/backend/internal/auth"
)

type UnifiedItem struct {
    ID string `json:"id"`
    FolderID string `json:"folderId,omitempty"`
    AssetType string `json:"assetType"`
    Name string `json:"name"`
    Content string `json:"content,omitempty"`
    AssetID string `json:"assetId,omitempty"`
    AssetURL string `json:"assetUrl,omitempty"`
    ThumbnailURL string `json:"thumbnailUrl,omitempty"`
    Category string `json:"category,omitempty"`
    Format string `json:"format,omitempty"`
    ContentType string `json:"contentType,omitempty"`
    FileName string `json:"fileName,omitempty"`
    Size int64 `json:"size,omitempty"`
    AllowCopy bool `json:"allowCopy"`
    AllowModify bool `json:"allowModify"`
    AllowTransfer bool `json:"allowTransfer"`
    IsTrashed bool `json:"isTrashed"`
    IsDefault bool `json:"isDefault"`
    CreatedAt time.Time `json:"createdAt"`
    UpdatedAt time.Time `json:"updatedAt"`
}

func (h *Handler) RegisterUnifiedItemRoutes(mux *http.ServeMux, authenticated func(http.Handler) http.Handler) {
    mux.Handle("GET /api/inventory/unified", authenticated(http.HandlerFunc(h.listUnifiedItems)))
    mux.Handle("PATCH /api/inventory/unified/{assetType}/{id}", authenticated(http.HandlerFunc(h.moveUnifiedItem)))
}

func (h *Handler) listUnifiedItems(w http.ResponseWriter, r *http.Request) {
    u, ok := auth.UserFromContext(r.Context())
    if !ok { inventoryError(w, http.StatusUnauthorized, "authentication required"); return }
    tx, err := h.DB.Begin(r.Context())
    if err != nil { inventoryError(w, 500, "database unavailable"); return }
    defer tx.Rollback(r.Context())
    if err := h.ensureSystemFolders(r, tx, u.ID); err != nil { inventoryError(w, 500, "could not initialize inventory folders"); return }
    defaultOwnerID, err := h.platformDefaultOwnerID(r.Context())
    if err != nil { inventoryError(w, 500, "could not resolve platform default inventory"); return }
    if defaultOwnerID == "" { defaultOwnerID = u.ID }
    if defaultOwnerID != u.ID {
        if err := h.ensureSystemFolders(r, tx, defaultOwnerID); err != nil { inventoryError(w, 500, "could not initialize platform inventory folders"); return }
    }
    defaultFolderMap := make(map[string]string)
    if defaultOwnerID != u.ID {
        folderRows, err := tx.Query(r.Context(), "SELECT source.id::text, target.id::text FROM imago_inventory_folders source JOIN imago_inventory_folders target ON target.owner_user_id=$1 AND target.folder_key=source.folder_key WHERE source.owner_user_id=$2 AND source.is_system=TRUE", u.ID, defaultOwnerID)
        if err != nil { inventoryError(w, 500, "could not map platform inventory folders"); return }
        for folderRows.Next() { var sourceID, targetID string; if err := folderRows.Scan(&sourceID, &targetID); err != nil { folderRows.Close(); inventoryError(w, 500, "could not map platform inventory folders"); return }; defaultFolderMap[sourceID] = targetID }
        folderRows.Close()
        if err := folderRows.Err(); err != nil { inventoryError(w, 500, "could not map platform inventory folders"); return }
    }

    _, err = tx.Exec(r.Context(), `
        UPDATE imago_inventory_items SET folder_id = CASE
            WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash')
            WHEN item_type='script' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='scripts')
            ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='notecards') END
        WHERE owner_user_id=$1 AND folder_id IS NULL
    `, u.ID)
    if err != nil { inventoryError(w, 500, "could not migrate legacy inventory items"); return }
    _, err = tx.Exec(r.Context(), `
        UPDATE imago_shapes SET folder_id = CASE
            WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash')
            ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='shapes') END
        WHERE owner_user_id=$1 AND folder_id IS NULL
    `, u.ID)
    if err != nil { inventoryError(w, 500, "could not migrate Shape inventory items"); return }
    _, err = tx.Exec(r.Context(), `
        UPDATE imago_skins SET folder_id = CASE
            WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash')
            ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='skins') END
        WHERE owner_user_id=$1 AND folder_id IS NULL
    `, u.ID)
    if err != nil { inventoryError(w, 500, "could not migrate Skin inventory items"); return }
    _, err = tx.Exec(r.Context(), `
        UPDATE imago_inrealm_owned_items SET folder_id = CASE
            WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash')
            ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='inrealm-decor') END
        WHERE owner_user_id=$1 AND folder_id IS NULL
    `, u.ID)
    if err != nil { inventoryError(w, 500, "could not migrate InRealm inventory items"); return }

    _, err = tx.Exec(r.Context(), `
        UPDATE imago_inventory_assets SET folder_id = CASE
            WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash')
            WHEN asset_type='clothing' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='clothing')
            WHEN asset_type='landmark' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='landmarks')
            WHEN asset_type='texture' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='textures')
            WHEN asset_type='material' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='textures')
            WHEN asset_type='animation' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='animations')
            WHEN asset_type='sound' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='sounds')
            WHEN asset_type='gesture' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='gestures')
            WHEN asset_type='snapshot' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='snapshots')
            ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='objects') END
        WHERE owner_user_id=$1 AND folder_id IS NULL
    `, u.ID)
    if err != nil { inventoryError(w, 500, "could not migrate binary inventory assets"); return }

    // Gesture is its own SL inventory system folder. Move legacy Gesture assets
    // out of Animations, while preserving items intentionally placed in custom folders.
    _, err = tx.Exec(r.Context(), `
        UPDATE imago_inventory_assets AS asset SET folder_id = CASE
            WHEN asset.deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash')
            ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='gestures') END,
            updated_at=now()
        WHERE asset.owner_user_id=$1 AND asset.asset_type='gesture'
          AND (asset.folder_id IS NULL OR asset.folder_id IN (
              SELECT id FROM imago_inventory_folders
              WHERE owner_user_id=$1 AND folder_key IN ('animations','gestures','gesture')
          ))
    `, u.ID)
    if err != nil { inventoryError(w, 500, "could not migrate legacy Gesture assets"); return }

    if defaultOwnerID != u.ID {
        _, err = tx.Exec(r.Context(), "UPDATE imago_inventory_items SET folder_id=CASE WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash') WHEN item_type='script' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='scripts') ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='notecards') END WHERE owner_user_id=$1 AND folder_id IS NULL", defaultOwnerID)
        if err != nil { inventoryError(w, 500, "could not migrate platform script and notecard folders"); return }
        _, err = tx.Exec(r.Context(), "UPDATE imago_shapes SET folder_id=CASE WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash') ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='shapes') END WHERE owner_user_id=$1 AND folder_id IS NULL", defaultOwnerID)
        if err != nil { inventoryError(w, 500, "could not migrate platform Shape folders"); return }
        _, err = tx.Exec(r.Context(), "UPDATE imago_skins SET folder_id=CASE WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash') ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='skins') END WHERE owner_user_id=$1 AND folder_id IS NULL", defaultOwnerID)
        if err != nil { inventoryError(w, 500, "could not migrate platform Skin folders"); return }
        _, err = tx.Exec(r.Context(), "UPDATE imago_inrealm_owned_items SET folder_id=CASE WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash') ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='inrealm-decor') END WHERE owner_user_id=$1 AND folder_id IS NULL", defaultOwnerID)
        if err != nil { inventoryError(w, 500, "could not migrate platform InRealm folders"); return }
        _, err = tx.Exec(r.Context(), "UPDATE imago_inventory_assets SET folder_id=CASE WHEN deleted_at IS NOT NULL THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='trash') WHEN asset_type='clothing' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='clothing') WHEN asset_type='landmark' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='landmarks') WHEN asset_type IN ('texture','material') THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='textures') WHEN asset_type='animation' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='animations') WHEN asset_type='gesture' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='gestures') WHEN asset_type='sound' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='sounds') WHEN asset_type='snapshot' THEN (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='snapshots') ELSE (SELECT id FROM imago_inventory_folders WHERE owner_user_id=$1 AND folder_key='objects') END WHERE owner_user_id=$1 AND folder_id IS NULL", defaultOwnerID)
        if err != nil { inventoryError(w, 500, "could not migrate platform binary asset folders"); return }
    }
    items := make([]UnifiedItem, 0, 64)
    rows, err := tx.Query(r.Context(), `
        SELECT owner_user_id::text, id::text, COALESCE(folder_id::text,''), item_type, name, content,
               allow_copy, allow_modify, allow_transfer, deleted_at IS NOT NULL, created_at, updated_at
        FROM imago_inventory_items WHERE owner_user_id IN ($1,$2) AND (owner_user_id=$1 OR deleted_at IS NULL) ORDER BY updated_at DESC LIMIT 5000
    `, u.ID, defaultOwnerID)
    if err != nil { inventoryError(w, 500, "could not list account inventory"); return }
    for rows.Next() {
        var item UnifiedItem
        var ownerID string
        if err := rows.Scan(&ownerID, &item.ID, &item.FolderID, &item.AssetType, &item.Name, &item.Content,
            &item.AllowCopy, &item.AllowModify, &item.AllowTransfer, &item.IsTrashed, &item.CreatedAt, &item.UpdatedAt); err != nil {
            rows.Close(); inventoryError(w, 500, "could not read account inventory"); return
        }
        item.AssetType = "object-" + item.AssetType
        item.IsDefault = ownerID != u.ID
        if mapped, ok := defaultFolderMap[item.FolderID]; ok { item.FolderID = mapped }
        items = append(items, item)
    }
    rows.Close()
    if err := rows.Err(); err != nil { inventoryError(w, 500, "could not read account inventory"); return }

    decorRows, err := tx.Query(r.Context(), `
        SELECT owner_user_id::text, id::text, COALESCE(folder_id::text,''), asset_id, asset_url, thumbnail_url, name, category,
               allow_copy, allow_modify, allow_transfer, deleted_at IS NOT NULL, created_at
        FROM imago_inrealm_owned_items WHERE owner_user_id IN ($1,$2) AND (owner_user_id=$1 OR deleted_at IS NULL) ORDER BY created_at DESC LIMIT 5000
    `, u.ID, defaultOwnerID)
    if err != nil { inventoryError(w, 500, "could not list InRealm inventory"); return }
    for decorRows.Next() {
        var item UnifiedItem
        var ownerID string
        if err := decorRows.Scan(&ownerID, &item.ID, &item.FolderID, &item.AssetID, &item.AssetURL, &item.ThumbnailURL,
            &item.Name, &item.Category, &item.AllowCopy, &item.AllowModify, &item.AllowTransfer,
            &item.IsTrashed, &item.CreatedAt); err != nil {
            decorRows.Close(); inventoryError(w, 500, "could not read InRealm inventory"); return
        }
        item.AssetType = "inrealm-decor"
        item.IsDefault = ownerID != u.ID
        if mapped, ok := defaultFolderMap[item.FolderID]; ok { item.FolderID = mapped }
        item.UpdatedAt = item.CreatedAt
        items = append(items, item)
    }
    decorRows.Close()
    if err := decorRows.Err(); err != nil { inventoryError(w, 500, "could not read InRealm inventory"); return }

    shapeRows, err := tx.Query(r.Context(), `
        SELECT owner_user_id::text, id::text, COALESCE(folder_id::text,''), name, format, file_name, byte_size,
               deleted_at IS NOT NULL, created_at, updated_at
        FROM imago_shapes WHERE owner_user_id IN ($1,$2) AND (owner_user_id=$1 OR deleted_at IS NULL) ORDER BY updated_at DESC LIMIT 5000
    `, u.ID, defaultOwnerID)
    if err != nil { inventoryError(w, 500, "could not list Shape inventory"); return }
    for shapeRows.Next() {
        var item UnifiedItem
        var ownerID string
        if err := shapeRows.Scan(&ownerID, &item.ID, &item.FolderID, &item.Name, &item.Format, &item.FileName,
            &item.Size, &item.IsTrashed, &item.CreatedAt, &item.UpdatedAt); err != nil {
            shapeRows.Close(); inventoryError(w, 500, "could not read Shape inventory"); return
        }
        item.AssetType = "shape"
        item.IsDefault = ownerID != u.ID
        if mapped, ok := defaultFolderMap[item.FolderID]; ok { item.FolderID = mapped }
        item.AllowCopy, item.AllowModify, item.AllowTransfer = true, true, false
        items = append(items, item)
    }
    shapeRows.Close()
    if err := shapeRows.Err(); err != nil { inventoryError(w, 500, "could not read Shape inventory"); return }

    skinRows, err := tx.Query(r.Context(), `
        SELECT owner_user_id::text, id, COALESCE(folder_id::text,''), name, mime_type, package_size,
               deleted_at IS NOT NULL, created_at, updated_at
        FROM imago_skins WHERE owner_user_id IN ($1,$2) AND (owner_user_id=$1 OR deleted_at IS NULL) ORDER BY updated_at DESC LIMIT 5000
    `, u.ID, defaultOwnerID)
    if err != nil { inventoryError(w, 500, "could not list Skin inventory"); return }
    for skinRows.Next() {
        var item UnifiedItem
        var ownerID string
        if err := skinRows.Scan(&ownerID, &item.ID, &item.FolderID, &item.Name, &item.Category,
            &item.Size, &item.IsTrashed, &item.CreatedAt, &item.UpdatedAt); err != nil {
            skinRows.Close(); inventoryError(w, 500, "could not read Skin inventory"); return
        }
        item.AssetType = "skin"
        item.IsDefault = ownerID != u.ID
        if mapped, ok := defaultFolderMap[item.FolderID]; ok { item.FolderID = mapped }
        item.AllowCopy, item.AllowModify, item.AllowTransfer = true, true, false
        items = append(items, item)
    }
    skinRows.Close()
    if err := skinRows.Err(); err != nil { inventoryError(w, 500, "could not read Skin inventory"); return }

    assetRows, err := tx.Query(r.Context(), `
        SELECT owner_user_id::text, id::text, COALESCE(folder_id::text,''), asset_type, name, category,
               file_name, content_type, byte_size, allow_copy, allow_modify,
               allow_transfer, deleted_at IS NOT NULL, created_at, updated_at
        FROM imago_inventory_assets WHERE owner_user_id IN ($1,$2) AND (owner_user_id=$1 OR deleted_at IS NULL)
        ORDER BY updated_at DESC LIMIT 5000
    `, u.ID, defaultOwnerID)
    if err != nil { inventoryError(w, 500, "could not list binary inventory assets"); return }
    for assetRows.Next() {
        var item UnifiedItem
        var ownerID string
        if err := assetRows.Scan(&ownerID, &item.ID, &item.FolderID, &item.AssetType, &item.Name,
            &item.Category, &item.FileName, &item.ContentType, &item.Size,
            &item.AllowCopy, &item.AllowModify, &item.AllowTransfer,
            &item.IsTrashed, &item.CreatedAt, &item.UpdatedAt); err != nil {
            assetRows.Close(); inventoryError(w, 500, "could not read binary inventory assets"); return
        }
        item.Format = item.ContentType
        item.IsDefault = ownerID != u.ID
        if mapped, ok := defaultFolderMap[item.FolderID]; ok { item.FolderID = mapped }
        items = append(items, item)
    }
    assetRows.Close()
    if err := assetRows.Err(); err != nil { inventoryError(w, 500, "could not read binary inventory assets"); return }

    if err := tx.Commit(r.Context()); err != nil { inventoryError(w, 500, "could not save inventory migration"); return }
    inventoryJSON(w, 200, map[string]any{"items": items})
}

func (h *Handler) moveUnifiedItem(w http.ResponseWriter, r *http.Request) {
    u, ok := auth.UserFromContext(r.Context())
    if !ok { inventoryError(w, http.StatusUnauthorized, "authentication required"); return }
    assetType, id := r.PathValue("assetType"), r.PathValue("id")
    if assetType == "skin" {
        if len(id) < 10 || len(id) > 80 || !strings.HasPrefix(id, "mh-custom-skin-") { inventoryError(w, 404, "inventory item not found"); return }
    } else if !isUUID(id) { inventoryError(w, 404, "inventory item not found"); return }
    var in struct { FolderID string `json:"folderId"` }
    if !inventoryDecode(w, r, &in) { return }
    if !isUUID(in.FolderID) { inventoryError(w, 400, "valid folderId is required"); return }
    var folderKey string
    if err := h.DB.QueryRow(r.Context(), "SELECT folder_key FROM imago_inventory_folders WHERE id=$1 AND owner_user_id=$2", in.FolderID, u.ID).Scan(&folderKey); err != nil {
        inventoryError(w, 404, "inventory folder not found"); return
    }
    trashed := folderKey == "trash"
    var tag interface{ RowsAffected() int64 }
    var err error
    switch assetType {
    case "object-script", "object-notecard":
        itemType := strings.TrimPrefix(assetType, "object-")
        tag, err = h.DB.Exec(r.Context(), `UPDATE imago_inventory_items
            SET folder_id=$3, deleted_at=CASE WHEN $4 THEN COALESCE(deleted_at,now()) ELSE NULL END, updated_at=now()
            WHERE id=$1 AND owner_user_id=$2 AND item_type=$5`, id, u.ID, in.FolderID, trashed, itemType)
    case "inrealm-decor":
        tag, err = h.DB.Exec(r.Context(), `UPDATE imago_inrealm_owned_items
            SET folder_id=$3, deleted_at=CASE WHEN $4 THEN COALESCE(deleted_at,now()) ELSE NULL END
            WHERE id=$1 AND owner_user_id=$2`, id, u.ID, in.FolderID, trashed)
    case "shape":
        tag, err = h.DB.Exec(r.Context(), `UPDATE imago_shapes
            SET folder_id=$3, deleted_at=CASE WHEN $4 THEN COALESCE(deleted_at,now()) ELSE NULL END, updated_at=now()
            WHERE id=$1 AND owner_user_id=$2`, id, u.ID, in.FolderID, trashed)
    case "skin":
        tag, err = h.DB.Exec(r.Context(), `UPDATE imago_skins
            SET folder_id=$3, deleted_at=CASE WHEN $4 THEN COALESCE(deleted_at,now()) ELSE NULL END, updated_at=now()
            WHERE id=$1 AND owner_user_id=$2`, id, u.ID, in.FolderID, trashed)
    case "clothing", "object", "landmark", "texture", "material", "animation", "sound", "gesture", "snapshot":
        tag, err = h.DB.Exec(r.Context(), `UPDATE imago_inventory_assets
            SET folder_id=$3, deleted_at=CASE WHEN $4 THEN COALESCE(deleted_at,now()) ELSE NULL END, updated_at=now()
            WHERE id=$1 AND owner_user_id=$2 AND asset_type=$5`, id, u.ID, in.FolderID, trashed, assetType)
    default:
        inventoryError(w, 400, "unsupported inventory asset type"); return
    }
    if err != nil { inventoryError(w, 500, "could not move inventory item"); return }
    if tag.RowsAffected() == 0 { inventoryError(w, 404, "inventory item not found"); return }
    w.WriteHeader(http.StatusNoContent)
}
