package admin

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/danggiatri6-spec/imago/backend/internal/httpx"
	"github.com/danggiatri6-spec/imago/backend/internal/storage"
	"github.com/jackc/pgx/v5"
)

const maxAvatarAssetBytes = 200 << 20 // 200 MiB

type avatarAssetSummary struct {
	ID               string    `json:"id"`
	Type             string    `json:"type"`
	Name             string    `json:"name"`
	Description      string    `json:"description"`
	Format           string    `json:"format"`
	ContentType      string    `json:"contentType"`
	Size             int64     `json:"size"`
	SHA256           string    `json:"sha256"`
	IsBuiltin        bool      `json:"isBuiltin"`
	PublicationState string    `json:"publicationState"`
	CreatedAt        time.Time `json:"createdAt"`
	UpdatedAt        time.Time `json:"updatedAt"`
}

func validAvatarAssetType(v string) bool {
	switch v {
	case "avatar", "shape", "skin", "clothing", "accessory", "texture":
		return true
	default:
		return false
	}
}

func validPublicationState(v string) bool {
	switch v {
	case "draft", "published", "archived":
		return true
	default:
		return false
	}
}

func validAvatarAssetFormat(assetType, ext string) bool {
	switch assetType {
	case "avatar":
		return ext == "vrm"
	case "shape":
		return ext == "glb" || ext == "obj" || ext == "dae"
	case "skin":
		return ext == "imskin"
	case "clothing", "accessory":
		return ext == "glb" || ext == "vrm"
	case "texture":
		return ext == "png" || ext == "jpg" || ext == "jpeg" || ext == "webp"
	default:
		return false
	}
}

func (h *Handler) listAvatarAssets(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	rows, err := h.DB.Query(r.Context(), `
		SELECT id::text, asset_type, name, description, format, content_type,
		       byte_size, sha256, is_builtin, publication_state, created_at, updated_at
		FROM imago_avatar_assets
		ORDER BY created_at DESC
		LIMIT 200`)
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "could not list avatar assets")
		return
	}
	defer rows.Close()
	assets := make([]avatarAssetSummary, 0)
	for rows.Next() {
		var a avatarAssetSummary
		if err := rows.Scan(
			&a.ID, &a.Type, &a.Name, &a.Description, &a.Format, &a.ContentType,
			&a.Size, &a.SHA256, &a.IsBuiltin, &a.PublicationState, &a.CreatedAt, &a.UpdatedAt,
		); err != nil {
			httpx.WriteError(w, http.StatusInternalServerError, "could not read avatar assets")
			return
		}
		assets = append(assets, a)
	}
	if rows.Err() != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "could not read avatar assets")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"assets": assets})
}

func (h *Handler) createAvatarAsset(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	user, ok := auth.UserFromContext(r.Context())
	if !ok {
		httpx.WriteError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	store := storage.New(storage.FromEnv())
	if !store.Configured() {
		httpx.WriteError(w, http.StatusServiceUnavailable, "object storage is not configured")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAvatarAssetBytes+(1<<20))
	if err := r.ParseMultipartForm(16 << 20); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid multipart upload")
		return
	}
	defer func() {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}()

	assetType := strings.ToLower(strings.TrimSpace(r.FormValue("type")))
	if !validAvatarAssetType(assetType) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid avatar asset type")
		return
	}
	name := strings.TrimSpace(r.FormValue("name"))
	if n := utf8.RuneCountInString(name); n < 1 || n > 120 {
		httpx.WriteError(w, http.StatusBadRequest, "asset name must be 1 to 120 characters")
		return
	}
	description := strings.TrimSpace(r.FormValue("description"))
	if utf8.RuneCountInString(description) > 2000 {
		httpx.WriteError(w, http.StatusBadRequest, "description must be at most 2000 characters")
		return
	}
	compatibility := strings.TrimSpace(r.FormValue("compatibility"))
	if compatibility == "" {
		compatibility = "{}"
	}
	if !json.Valid([]byte(compatibility)) {
		httpx.WriteError(w, http.StatusBadRequest, "compatibility must be valid JSON")
		return
	}
	metadata := strings.TrimSpace(r.FormValue("metadata"))
	if metadata == "" {
		metadata = "{}"
	}
	if !json.Valid([]byte(metadata)) {
		httpx.WriteError(w, http.StatusBadRequest, "metadata must be valid JSON")
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "file is required")
		return
	}
	defer file.Close()

	ext := strings.TrimPrefix(strings.ToLower(filepath.Ext(header.Filename)), ".")
	if !validAvatarAssetFormat(assetType, ext) {
		httpx.WriteError(w, http.StatusBadRequest, "unsupported file format for asset type")
		return
	}

	data, err := io.ReadAll(io.LimitReader(file, maxAvatarAssetBytes+1))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "could not read uploaded file")
		return
	}
	if len(data) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "uploaded file is empty")
		return
	}
	if int64(len(data)) > maxAvatarAssetBytes {
		httpx.WriteError(w, http.StatusRequestEntityTooLarge, "uploaded file exceeds 200 MB limit")
		return
	}

	sum := sha256.Sum256(data)
	shaHex := hex.EncodeToString(sum[:])
	id, err := httpx.NewUUID()
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "could not generate asset id")
		return
	}
	contentType := strings.TrimSpace(header.Header.Get("Content-Type"))
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	storageKey := "avatar-assets/" + id + "." + ext

	if err := store.PutStream(r.Context(), storageKey, bytes.NewReader(data), int64(len(data)), contentType); err != nil {
		httpx.WriteError(w, http.StatusBadGateway, "could not store avatar asset")
		return
	}

	var a avatarAssetSummary
	err = h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_avatar_assets
			(id, asset_type, name, description, format, content_type, storage_key,
			 byte_size, sha256, is_builtin, publication_state, compatibility, metadata, uploaded_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,'draft',$10::jsonb,$11::jsonb,$12)
		RETURNING id::text, asset_type, name, description, format, content_type,
		          byte_size, sha256, is_builtin, publication_state, created_at, updated_at`,
		id, assetType, name, description, ext, contentType, storageKey,
		int64(len(data)), shaHex, compatibility, metadata, user.ID,
	).Scan(
		&a.ID, &a.Type, &a.Name, &a.Description, &a.Format, &a.ContentType,
		&a.Size, &a.SHA256, &a.IsBuiltin, &a.PublicationState, &a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		_ = store.Delete(r.Context(), storageKey)
		httpx.WriteError(w, http.StatusInternalServerError, "could not save avatar asset metadata")
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, a)
}

func (h *Handler) updateAvatarAssetPublication(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if !httpx.IsUUID(id) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid asset id")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	var in struct {
		State string `json:"state"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	state := strings.ToLower(strings.TrimSpace(in.State))
	if !validPublicationState(state) {
		httpx.WriteError(w, http.StatusBadRequest, "state must be draft, published, or archived")
		return
	}
	var a avatarAssetSummary
	err := h.DB.QueryRow(r.Context(), `
		UPDATE imago_avatar_assets
		SET publication_state = $2, updated_at = now()
		WHERE id = $1
		RETURNING id::text, asset_type, name, description, format, content_type,
		          byte_size, sha256, is_builtin, publication_state, created_at, updated_at`,
		id, state,
	).Scan(
		&a.ID, &a.Type, &a.Name, &a.Description, &a.Format, &a.ContentType,
		&a.Size, &a.SHA256, &a.IsBuiltin, &a.PublicationState, &a.CreatedAt, &a.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "avatar asset not found")
		return
	}
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, "could not update avatar asset publication")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, a)
}
