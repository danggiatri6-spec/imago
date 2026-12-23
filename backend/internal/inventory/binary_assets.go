package inventory

import (
    "bytes"
    "fmt"
    "io"
    "net/http"
    "path/filepath"
    "strings"

    "github.com/danggiatri6-spec/imago/backend/internal/auth"
    "github.com/danggiatri6-spec/imago/backend/internal/storage"
)

const maxBinaryAssetBytes = 100 << 20

func (h *Handler) RegisterBinaryAssetRoutes(mux *http.ServeMux, authenticated func(http.Handler) http.Handler) {
    mux.Handle("POST /api/inventory/assets", authenticated(http.HandlerFunc(h.uploadBinaryAsset)))
    mux.Handle("GET /api/inventory/assets/{id}/file", authenticated(http.HandlerFunc(h.downloadBinaryAsset)))
    mux.Handle("DELETE /api/inventory/assets/{id}", authenticated(http.HandlerFunc(h.trashBinaryAsset)))
}

func allowedBinaryAssetType(v string) bool {
    switch v {
    case "clothing", "object", "landmark", "texture", "material", "animation", "sound", "gesture", "snapshot":
        return true
    default:
        return false
    }
}

func validBinaryAssetMime(assetType, mimeType string) bool {
    switch assetType {
    case "clothing", "object":
        return mimeType == "model/gltf-binary" || mimeType == "model/obj" || mimeType == "application/xml"
    case "animation":
        return mimeType == "model/gltf-binary" || mimeType == "model/obj" || mimeType == "application/xml" || mimeType == "application/x-bvh"
    case "landmark", "material":
        return mimeType == "application/json"
    case "gesture":
        return mimeType == "application/x-secondlife-gesture" || mimeType == "text/plain" || mimeType == "application/octet-stream"
    case "texture", "snapshot":
        return mimeType == "image/png" || mimeType == "image/jpeg" || mimeType == "image/webp"
    case "sound":
        return mimeType == "audio/ogg" || mimeType == "audio/wav" || mimeType == "audio/mpeg"
    default:
        return false
    }
}

func canonicalBinaryAssetMime(data []byte, declared string) string {
    detected := http.DetectContentType(data)
    if strings.HasPrefix(declared, "model/") || declared == "application/xml" || declared == "application/json" {
        return declared
    }
    if detected == "image/png" || detected == "image/jpeg" || detected == "image/webp" ||
        detected == "audio/ogg" || detected == "audio/wav" || detected == "audio/mpeg" {
        return detected
    }
    return declared
}

func (h *Handler) uploadBinaryAsset(w http.ResponseWriter, r *http.Request) {
    u, ok := auth.UserFromContext(r.Context())
    if !ok { inventoryError(w, 401, "authentication required"); return }
    if !auth.CanWriteAssets(u.EffectiveRole) { inventoryError(w, 403, "Creator or Admin role required"); return }
    objects := storage.New(storage.FromEnv())
    if !objects.Configured() { inventoryError(w, 503, "cloud object storage is not configured"); return }
    r.Body = http.MaxBytesReader(w, r.Body, maxBinaryAssetBytes+(1<<20))
    if err := r.ParseMultipartForm(2<<20); err != nil { inventoryError(w, 400, "invalid binary asset upload or file exceeds 100 MB"); return }
    if r.MultipartForm != nil { defer r.MultipartForm.RemoveAll() }
    assetType := strings.TrimSpace(strings.ToLower(r.FormValue("assetType")))
    name := strings.TrimSpace(r.FormValue("name"))
    category := strings.TrimSpace(r.FormValue("category"))
    if !allowedBinaryAssetType(assetType) || !validName(name) || len([]rune(category)) > 80 {
        inventoryError(w, 400, "valid assetType, name, and category are required"); return
    }
    file, header, err := r.FormFile("file")
    if err != nil { inventoryError(w, 400, "asset file is required"); return }
    defer file.Close()
    if header.Size < 1 || header.Size > maxBinaryAssetBytes { inventoryError(w, 413, "asset file must be between 1 byte and 100 MB"); return }
    data, err := io.ReadAll(io.LimitReader(file, maxBinaryAssetBytes+1))
    if err != nil || len(data) < 1 || len(data) > maxBinaryAssetBytes { inventoryError(w, 413, "could not read asset or file exceeds 100 MB"); return }
    declared := strings.TrimSpace(header.Header.Get("Content-Type"))
    sourceExt := strings.ToLower(filepath.Ext(filepath.Base(header.Filename)))
    switch sourceExt {
    case ".glb": declared = "model/gltf-binary"
    case ".obj": declared = "model/obj"
    case ".dae": declared = "application/xml"
    case ".json": declared = "application/json"
    case ".gesture": declared = "application/x-secondlife-gesture"
	case ".bvh": declared = "application/x-bvh"
    case ".png": declared = "image/png"
    case ".jpg", ".jpeg": declared = "image/jpeg"
    case ".webp": declared = "image/webp"
    case ".ogg": declared = "audio/ogg"
    case ".wav": declared = "audio/wav"
    case ".mp3": declared = "audio/mpeg"
    }
    if declared == "" || declared == "application/octet-stream" { declared = http.DetectContentType(data) }
    mimeType := canonicalBinaryAssetMime(data, declared)
    if !validBinaryAssetMime(assetType, mimeType) { inventoryError(w, 415, "file format is not allowed for this inventory asset type"); return }
    id, err := newUUID()
    if err != nil { inventoryError(w, 500, "could not allocate asset id"); return }
    ext := filepath.Ext(filepath.Base(header.Filename))
    if len(ext) > 12 || strings.ContainsAny(ext, "/\\") { ext = "" }
    key := fmt.Sprintf("imago/inventory-assets/%s/%s%s", u.ID, id, ext)
    if err := objects.PutStream(r.Context(), key, bytes.NewReader(data), int64(len(data)), mimeType); err != nil {
        inventoryError(w, 502, "cloud storage upload failed"); return
    }
    var item UnifiedItem
    err = h.DB.QueryRow(r.Context(), `INSERT INTO imago_inventory_assets
        (id,owner_user_id,asset_type,name,file_name,content_type,storage_key,byte_size,category)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
        RETURNING id::text,asset_type,name,file_name,content_type,byte_size,category,allow_copy,allow_modify,allow_transfer,deleted_at IS NOT NULL,created_at,updated_at`,
        id,u.ID,assetType,name,filepath.Base(header.Filename),mimeType,key,len(data),category).Scan(
        &item.ID,&item.AssetType,&item.Name,&item.FileName,&item.ContentType,&item.Size,&item.Category,
        &item.AllowCopy,&item.AllowModify,&item.AllowTransfer,&item.IsTrashed,&item.CreatedAt,&item.UpdatedAt)
    if err != nil {
        _ = objects.Delete(r.Context(), key)
        inventoryError(w, 500, "could not persist binary asset metadata"); return
    }
    item.Format = item.ContentType
    inventoryJSON(w, 201, item)
}

func (h *Handler) downloadBinaryAsset(w http.ResponseWriter, r *http.Request) {
    u, ok := auth.UserFromContext(r.Context())
    if !ok { inventoryError(w, 401, "authentication required"); return }
    id := r.PathValue("id")
    if !isUUID(id) { inventoryError(w, 404, "inventory asset not found"); return }
    var key, fileName, contentType string
    err := h.DB.QueryRow(r.Context(), `SELECT storage_key,file_name,content_type FROM imago_inventory_assets
        WHERE id=$1 AND (owner_user_id=$2 OR owner_user_id=(SELECT id FROM imago_users WHERE lower(email)=ANY($3::text[]) AND account_role='admin' AND account_status='active' ORDER BY created_at LIMIT 1)) AND deleted_at IS NULL`, id, u.ID, h.SuperAdminEmails).Scan(&key,&fileName,&contentType)
    if err != nil { inventoryError(w, 404, "inventory asset not found"); return }
    objects := storage.New(storage.FromEnv())
    resp, err := objects.GetStream(r.Context(), key)
    if err != nil { inventoryError(w, 502, "cloud storage download failed"); return }
    defer resp.Body.Close()
    w.Header().Set("Content-Type", contentType)
    w.Header().Set("X-Content-Type-Options", "nosniff")
    w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", filepath.Base(fileName)))
    if resp.ContentLength >= 0 { w.Header().Set("Content-Length", fmt.Sprintf("%d", resp.ContentLength)) }
    w.WriteHeader(http.StatusOK)
    _, _ = io.Copy(w, io.LimitReader(resp.Body, maxBinaryAssetBytes))
}

func (h *Handler) trashBinaryAsset(w http.ResponseWriter, r *http.Request) {
    u, ok := auth.UserFromContext(r.Context())
    if !ok { inventoryError(w, 401, "authentication required"); return }
    if !auth.CanWriteAssets(u.EffectiveRole) { inventoryError(w, 403, "Creator or Admin role required"); return }
    id := r.PathValue("id")
    if !isUUID(id) { inventoryError(w, 404, "inventory asset not found"); return }
    tag, err := h.DB.Exec(r.Context(), `UPDATE imago_inventory_assets SET deleted_at=now(),
        folder_id=(SELECT id FROM imago_inventory_folders WHERE owner_user_id=$2 AND folder_key='trash'),
        updated_at=now() WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL`, id, u.ID)
    if err != nil { inventoryError(w, 500, "could not move asset to Trash"); return }
    if tag.RowsAffected() == 0 { inventoryError(w, 404, "inventory asset not found"); return }
    w.WriteHeader(http.StatusNoContent)
}
