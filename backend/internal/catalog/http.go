// Package catalog serves the public world/creator catalogue and the small set
// of authenticated profile/deleted-favorite endpoints consumed by the web app.
// It projects published imago_spaces onto the JSON contract expected by
// src/services/worldApi.ts instead of inventing a separate world table.
package catalog

import (
	"encoding/base64"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/danggiatri6-spec/imago/backend/internal/httpx"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	defaultPageLimit = 12
	maxPageLimit     = 100
	maxSearchLen     = 200
	maxItemIDLen     = 128
)

type Handler struct {
	DB *pgxpool.Pool
}

type creatorSummary struct {
	ID          string `json:"id"`
	Handle      string `json:"handle"`
	DisplayName string `json:"displayName"`
	Bio         string `json:"bio,omitempty"`
	AvatarURL   string `json:"avatarUrl,omitempty"`
	Verified    bool   `json:"verified,omitempty"`
}

type worldSummary struct {
	ID           string          `json:"id"`
	Slug         string          `json:"slug"`
	CreatorID    string          `json:"creatorId"`
	Title        string          `json:"title"`
	Summary      string          `json:"summary,omitempty"`
	Description  string          `json:"description,omitempty"`
	Category     string          `json:"category,omitempty"`
	Tags         []string        `json:"tags,omitempty"`
	ThumbnailURL string          `json:"thumbnailUrl,omitempty"`
	Visibility   string          `json:"visibility"`
	Status       string          `json:"status"`
	Creator      *creatorSummary `json:"creator,omitempty"`
	VisitCount   int             `json:"visitCount,omitempty"`
	Featured     bool            `json:"featured,omitempty"`
	PublishedAt  *time.Time      `json:"publishedAt,omitempty"`
	CreatedAt    *time.Time      `json:"createdAt,omitempty"`
	UpdatedAt    time.Time       `json:"updatedAt"`
}

type pageCursor struct {
	UpdatedAt time.Time
	ID        string
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	// Public catalogue: no cookie required.
	mux.HandleFunc("GET /api/v1/worlds", h.listWorlds)
	mux.HandleFunc("GET /api/v1/worlds/{id}", h.getWorld)
	mux.HandleFunc("GET /api/v1/creators", h.listCreators)
	mux.HandleFunc("GET /api/v1/creators/{id}", h.getCreator)
	// Authenticated account endpoints.
	mux.Handle("GET /api/v1/users/me/avatar", require(http.HandlerFunc(h.getMyAvatar)))
	mux.Handle("GET /api/v1/users/me/inventory/deleted", require(http.HandlerFunc(h.listDeletedFavorites)))
	mux.Handle("POST /api/v1/users/me/inventory/deleted", require(http.HandlerFunc(h.markDeletedFavorite)))
}

// fail emits the structured ApiErrorPayload that src/services/worldApi.ts parses.
func fail(w http.ResponseWriter, status int, code, message string) {
	httpx.WriteJSON(w, status, map[string]any{
		"statusCode": status,
		"code":       code,
		"message":    message,
	})
}

func creatorHandle(displayName, userID string) string {
	s := strings.ToLower(strings.TrimSpace(displayName))
	var b strings.Builder
	lastSep := false
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '.' || r == '_' {
			b.WriteRune(r)
			lastSep = false
		} else if !lastSep && b.Len() > 0 {
			b.WriteByte('.')
			lastSep = true
		}
	}
	out := strings.Trim(b.String(), "._")
	if out == "" {
		if len(userID) >= 8 {
			return "creator-" + strings.ToLower(userID[:8])
		}
		return "creator"
	}
	return out
}

func encodeCursor(c pageCursor) string {
	raw := c.UpdatedAt.UTC().Format(time.RFC3339Nano) + "|" + c.ID
	return base64.RawURLEncoding.EncodeToString([]byte(raw))
}

func decodeCursor(raw string) (pageCursor, error) {
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return pageCursor{}, err
	}
	parts := strings.SplitN(string(b), "|", 2)
	if len(parts) != 2 || !httpx.IsUUID(parts[1]) {
		return pageCursor{}, errors.New("malformed cursor")
	}
	updatedAt, err := time.Parse(time.RFC3339Nano, parts[0])
	if err != nil {
		return pageCursor{}, err
	}
	return pageCursor{UpdatedAt: updatedAt, ID: parts[1]}, nil
}

func parsePageLimit(raw string) (int, string) {
	if raw == "" {
		return defaultPageLimit, ""
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < 1 || n > maxPageLimit {
		return 0, "limit must be between 1 and 100"
	}
	return n, ""
}

func scanWorld(row interface{ Scan(...any) error }) (worldSummary, error) {
	var (
		s           worldSummary
		createdAt   time.Time
		updatedAt   time.Time
		displayName string
	)
	err := row.Scan(&s.ID, &s.Slug, &s.CreatorID, &s.Title, &createdAt, &updatedAt, &displayName)
	if err != nil {
		return worldSummary{}, err
	}
	s.Visibility = "public"
	s.Status = "published"
	s.PublishedAt = &createdAt
	s.CreatedAt = &createdAt
	s.UpdatedAt = updatedAt
	s.Creator = &creatorSummary{
		ID:          s.CreatorID,
		Handle:      creatorHandle(displayName, s.CreatorID),
		DisplayName: displayName,
	}
	return s, nil
}

const worldSelectColumns = `
	s.id::text, s.slug, s.owner_user_id::text, s.name, s.created_at, s.updated_at,
	COALESCE(u.display_name, '')`

func (h *Handler) listWorlds(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	// Only published spaces may ever appear in the public catalogue.
	if visibility := strings.TrimSpace(q.Get("visibility")); visibility != "" && !strings.EqualFold(visibility, "public") {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": []worldSummary{}, "nextCursor": nil})
		return
	}
	limit, msg := parsePageLimit(q.Get("limit"))
	if msg != "" {
		fail(w, http.StatusBadRequest, "INVALID_LIMIT", msg)
		return
	}
	search := strings.TrimSpace(q.Get("search"))
	if len(search) > maxSearchLen {
		fail(w, http.StatusBadRequest, "INVALID_SEARCH", "search query is too long")
		return
	}
	var cursorTime *time.Time
	var cursorID *string
	if raw := strings.TrimSpace(q.Get("cursor")); raw != "" {
		c, err := decodeCursor(raw)
		if err != nil {
			fail(w, http.StatusBadRequest, "INVALID_CURSOR", "invalid pagination cursor")
			return
		}
		cursorTime = &c.UpdatedAt
		cursorID = &c.ID
	}
	// category is accepted for API compatibility; imago_spaces has no category
	// column yet, so filtering on it would wrongly hide every published space.
	rows, err := h.DB.Query(r.Context(), `
		SELECT `+worldSelectColumns+`
		FROM imago_spaces s JOIN imago_users u ON u.id = s.owner_user_id
		WHERE s.status = 'published'
		  AND ($1 = '' OR strpos(lower(s.name), lower($1)) > 0)
		  AND ($2::timestamptz IS NULL OR (s.updated_at, s.id) < ($2::timestamptz, $3::uuid))
		ORDER BY s.updated_at DESC, s.id DESC
		LIMIT $4`, search, cursorTime, cursorID, limit+1)
	if err != nil {
		fail(w, http.StatusInternalServerError, "WORLD_LIST_FAILED", "could not list worlds")
		return
	}
	defer rows.Close()
	items := make([]worldSummary, 0, limit)
	for rows.Next() {
		s, err := scanWorld(rows)
		if err != nil {
			fail(w, http.StatusInternalServerError, "WORLD_LIST_FAILED", "could not read worlds")
			return
		}
		items = append(items, s)
	}
	if rows.Err() != nil {
		fail(w, http.StatusInternalServerError, "WORLD_LIST_FAILED", "could not read worlds")
		return
	}
	var nextCursor *string
	if len(items) > limit {
		items = items[:limit]
		last := items[len(items)-1]
		c := encodeCursor(pageCursor{UpdatedAt: last.UpdatedAt, ID: last.ID})
		nextCursor = &c
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": items, "nextCursor": nextCursor})
}

func (h *Handler) getWorld(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		fail(w, http.StatusNotFound, "WORLD_NOT_FOUND", "The requested world was not found.")
		return
	}
	var (
		s           worldSummary
		createdAt   time.Time
		updatedAt   time.Time
		displayName string
	)
	err := h.DB.QueryRow(r.Context(), `
		SELECT `+worldSelectColumns+`
		FROM imago_spaces s JOIN imago_users u ON u.id = s.owner_user_id
		WHERE (s.id::text = $1 OR s.slug = $1) AND s.status = 'published'
		LIMIT 1`, id).Scan(&s.ID, &s.Slug, &s.CreatorID, &s.Title, &createdAt, &updatedAt, &displayName)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, http.StatusNotFound, "WORLD_NOT_FOUND", "The requested world was not found.")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "WORLD_LOAD_FAILED", "could not load world")
		return
	}
	s.Visibility = "public"
	s.Status = "published"
	s.PublishedAt = &createdAt
	s.CreatedAt = &createdAt
	s.UpdatedAt = updatedAt
	s.Creator = &creatorSummary{
		ID:          s.CreatorID,
		Handle:      creatorHandle(displayName, s.CreatorID),
		DisplayName: displayName,
	}
	httpx.WriteJSON(w, http.StatusOK, s)
}

func creatorFromRow(id, displayName string) creatorSummary {
	return creatorSummary{
		ID:          id,
		Handle:      creatorHandle(displayName, id),
		DisplayName: displayName,
	}
}

func (h *Handler) listCreators(w http.ResponseWriter, r *http.Request) {
	rows, err := h.DB.Query(r.Context(), `
		SELECT DISTINCT u.id::text, COALESCE(u.display_name, '')
		FROM imago_users u
		JOIN imago_spaces s ON s.owner_user_id = u.id AND s.status = 'published'
		ORDER BY COALESCE(u.display_name, ''), u.id::text
		LIMIT 200`)
	if err != nil {
		fail(w, http.StatusInternalServerError, "CREATOR_LIST_FAILED", "could not list creators")
		return
	}
	defer rows.Close()
	items := make([]creatorSummary, 0)
	for rows.Next() {
		var id, displayName string
		if err := rows.Scan(&id, &displayName); err != nil {
			fail(w, http.StatusInternalServerError, "CREATOR_LIST_FAILED", "could not read creators")
			return
		}
		items = append(items, creatorFromRow(id, displayName))
	}
	if rows.Err() != nil {
		fail(w, http.StatusInternalServerError, "CREATOR_LIST_FAILED", "could not read creators")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"data": items})
}

func (h *Handler) getCreator(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	var displayName string
	err := h.DB.QueryRow(r.Context(), `
		SELECT COALESCE(u.display_name, '')
		FROM imago_users u
		WHERE u.id::text = $1
		  AND EXISTS (SELECT 1 FROM imago_spaces s WHERE s.owner_user_id = u.id AND s.status = 'published')`, id).
		Scan(&displayName)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, http.StatusNotFound, "CREATOR_NOT_FOUND", "The requested creator was not found.")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "CREATOR_LOAD_FAILED", "could not load creator")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, creatorFromRow(id, displayName))
}

// getMyAvatar reports the currently bound VRM avatar. No server-side VRM
// binding exists yet, so this honestly returns null instead of a 404.
func (h *Handler) getMyAvatar(w http.ResponseWriter, r *http.Request) {
	if _, ok := auth.UserFromContext(r.Context()); !ok {
		fail(w, http.StatusUnauthorized, "AUTH_REQUIRED", "authentication required")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"avatar": nil})
}

func (h *Handler) listDeletedFavorites(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok {
		fail(w, http.StatusUnauthorized, "AUTH_REQUIRED", "authentication required")
		return
	}
	rows, err := h.DB.Query(r.Context(), `SELECT item_id FROM imago_deleted_favorites WHERE user_id=$1`, u.ID)
	if err != nil {
		fail(w, http.StatusInternalServerError, "DELETED_LIST_FAILED", "could not load deleted favorites")
		return
	}
	defer rows.Close()
	ids := make([]string, 0)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			fail(w, http.StatusInternalServerError, "DELETED_LIST_FAILED", "could not read deleted favorites")
			return
		}
		ids = append(ids, id)
	}
	if rows.Err() != nil {
		fail(w, http.StatusInternalServerError, "DELETED_LIST_FAILED", "could not read deleted favorites")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deletedIds": ids})
}

func (h *Handler) markDeletedFavorite(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok {
		fail(w, http.StatusUnauthorized, "AUTH_REQUIRED", "authentication required")
		return
	}
	var in struct {
		ItemID string `json:"itemId"`
	}
	if !httpx.Decode(w, r, &in, 8<<10) {
		return
	}
	itemID := strings.TrimSpace(in.ItemID)
	if itemID == "" || len(itemID) > maxItemIDLen {
		fail(w, http.StatusBadRequest, "INVALID_ITEM_ID", "itemId is required")
		return
	}
	_, err := h.DB.Exec(r.Context(), `
		INSERT INTO imago_deleted_favorites(user_id, item_id)
		VALUES($1, $2) ON CONFLICT (user_id, item_id) DO NOTHING`, u.ID, itemID)
	if err != nil {
		fail(w, http.StatusInternalServerError, "DELETED_SAVE_FAILED", "could not save deleted favorite")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
