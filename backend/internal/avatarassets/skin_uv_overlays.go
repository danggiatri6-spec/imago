package avatarassets

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"image/png"
	"io"
	"net/http"
	"strings"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
)

const maxSkinUvOverlayBytes = 8 << 20

func (h *Handler) registerSkinUvOverlayRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.Handle("POST /api/skin-uv-overlays", require(http.HandlerFunc(h.uploadSkinUvOverlay)))
	mux.Handle("GET /api/skin-uv-overlays/{id}", require(http.HandlerFunc(h.downloadSkinUvOverlay)))
	mux.Handle("DELETE /api/skin-uv-overlays/{id}", require(http.HandlerFunc(h.deleteSkinUvOverlay)))
}

func skinUvOverlayUser(r *http.Request) (string, bool) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || strings.TrimSpace(u.ID) == "" {
		return "", false
	}
	return u.ID, true
}

func (h *Handler) uploadSkinUvOverlay(w http.ResponseWriter, r *http.Request) {
	userID, ok := skinUvOverlayUser(r)
	if !ok {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	if !h.configured() {
		fail(w, http.StatusServiceUnavailable, "cloud object storage is not configured")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxSkinUvOverlayBytes+(1<<20))
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		fail(w, http.StatusBadRequest, "invalid UV Overlay upload or file exceeds 8 MB")
		return
	}
	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		fail(w, http.StatusBadRequest, "UV Overlay image file is required")
		return
	}
	defer file.Close()
	if header.Size < 1 || header.Size > maxSkinUvOverlayBytes {
		fail(w, http.StatusBadRequest, "UV Overlay image must be between 1 byte and 8 MB")
		return
	}
	data, err := io.ReadAll(io.LimitReader(file, maxSkinUvOverlayBytes+1))
	if err != nil || len(data) < 1 || len(data) > maxSkinUvOverlayBytes {
		fail(w, http.StatusBadRequest, "could not read UV Overlay image")
		return
	}
	contentType := ""
	extension := ""
	switch {
	case len(data) >= 8 && string(data[:8]) == "\x89PNG\r\n\x1a\n":
		config, decodeErr := png.DecodeConfig(strings.NewReader(string(data)))
		if decodeErr != nil || config.Width < 1 || config.Height < 1 || config.Width > 8192 || config.Height > 8192 || int64(config.Width)*int64(config.Height) > 32_000_000 {
			fail(w, http.StatusBadRequest, "PNG UV Overlay dimensions are invalid or exceed 32 megapixels")
			return
		}
		contentType, extension = "image/png", "png"
	case len(data) >= 30 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP":
		contentType, extension = "image/webp", "webp"
	default:
		fail(w, http.StatusBadRequest, "UV Overlay must be a valid PNG or WebP image")
		return
	}
	id, err := newID()
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not allocate UV Overlay asset id")
		return
	}
	sum := sha256.Sum256(data)
	key := "imago/skin-uv-overlays/" + userID + "/" + id + "." + extension
	if err := h.objectRequest(r.Context(), http.MethodPut, key, data, contentType); err != nil {
		fail(w, http.StatusBadGateway, "UV Overlay cloud upload failed")
		return
	}
	_, err = h.DB.Exec(r.Context(), `INSERT INTO imago_skin_uv_overlays(id, owner_user_id, storage_key, content_type, byte_size, sha256_hex)
		VALUES($1, $2, $3, $4, $5, $6)`, id, userID, key, contentType, len(data), hex.EncodeToString(sum[:]))
	if err != nil {
		_ = h.objectRequest(r.Context(), http.MethodDelete, key, nil, "")
		fail(w, http.StatusInternalServerError, "could not save UV Overlay metadata")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"id": "cloud-uv-" + id,
		"contentType": contentType,
		"size": len(data),
		"url": "/api/skin-uv-overlays/" + id,
	})
}

func (h *Handler) downloadSkinUvOverlay(w http.ResponseWriter, r *http.Request) {
	userID, ok := skinUvOverlayUser(r)
	if !ok {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	rawID := strings.TrimPrefix(r.PathValue("id"), "cloud-uv-")
	if !isUUID(rawID) {
		fail(w, http.StatusNotFound, "UV Overlay asset not found")
		return
	}
	var key, contentType string
	var size int64
	err := h.DB.QueryRow(r.Context(), `SELECT storage_key, content_type, byte_size
		FROM imago_skin_uv_overlays WHERE id=$1 AND owner_user_id=$2`, rawID, userID).Scan(&key, &contentType, &size)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, http.StatusNotFound, "UV Overlay asset not found")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load UV Overlay asset")
		return
	}
	resp, err := h.objectGet(r.Context(), key)
	if err != nil {
		fail(w, http.StatusBadGateway, "UV Overlay cloud download failed")
		return
	}
	defer resp.Body.Close()
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Length", int64Header(size))
	w.Header().Set("Cache-Control", "private, max-age=300")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, io.LimitReader(resp.Body, maxSkinUvOverlayBytes))
}


func (h *Handler) deleteSkinUvOverlay(w http.ResponseWriter, r *http.Request) {
	userID, ok := skinUvOverlayUser(r)
	if !ok {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	rawID := strings.TrimPrefix(r.PathValue("id"), "cloud-uv-")
	if !isUUID(rawID) {
		fail(w, http.StatusNotFound, "UV Overlay asset not found")
		return
	}
	var key string
	err := h.DB.QueryRow(r.Context(), `SELECT storage_key FROM imago_skin_uv_overlays WHERE id=$1 AND owner_user_id=$2`, rawID, userID).Scan(&key)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, http.StatusNotFound, "UV Overlay asset not found")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load UV Overlay asset")
		return
	}
	if _, err := h.DB.Exec(r.Context(), `DELETE FROM imago_skin_uv_overlays WHERE id=$1 AND owner_user_id=$2`, rawID, userID); err != nil {
		fail(w, http.StatusInternalServerError, "could not delete UV Overlay metadata")
		return
	}
	if err := h.objectRequest(r.Context(), http.MethodDelete, key, nil, ""); err != nil {
		fail(w, http.StatusBadGateway, "UV Overlay metadata was deleted, but cloud object cleanup failed")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
