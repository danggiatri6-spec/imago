package showroom

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"log"
	"math"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	DefaultFreeDays   = 14
	DefaultWeeklyFeeL = 5
	DefaultGraceDays  = 14
)

type Settings struct {
	FreeDays   int       `json:"freeDays"`
	WeeklyFeeL int       `json:"weeklyFeeL"`
	GraceDays  int       `json:"graceDays"`
	UpdatedAt  time.Time `json:"updatedAt"`
}

type Item struct {
	ID              string     `json:"id"`
	UserID          string     `json:"userId"`
	Title           string     `json:"title"`
	Category        string     `json:"category"`
	AvatarName      string     `json:"avatarName"`
	InRealmUsername string     `json:"inrealmUsername"`
	ModelURL        string     `json:"modelUrl"`
	ThumbURL        string     `json:"thumbUrl"`
	R2ItemID        string     `json:"r2ItemId"`
	MarketplaceURL  string     `json:"marketplaceUrl"`
	Mannequin       string     `json:"mannequin"`
	FashionSlot     string     `json:"fashionSlot"`
	SkyboxMode      bool       `json:"skyboxMode"`
	Status          string     `json:"status"`
	FreeUntil       time.Time  `json:"freeUntil"`
	PaidUntil       *time.Time `json:"paidUntil"`
	DeleteAfter     *time.Time `json:"deleteAfter"`
	CreatedAt       time.Time  `json:"createdAt"`
}

type PublicItem struct {
	ID              string    `json:"id"`
	Title           string    `json:"title"`
	Category        string    `json:"category"`
	AvatarName      string    `json:"avatarName"`
	InRealmUsername string    `json:"inrealmUsername"`
	ModelURL        string    `json:"modelUrl"`
	ThumbURL        string    `json:"thumbUrl"`
	MarketplaceURL  string    `json:"marketplaceUrl"`
	Mannequin       string    `json:"mannequin"`
	FashionSlot     string    `json:"fashionSlot"`
	SkyboxMode      bool      `json:"skyboxMode"`
	CreatedAt       time.Time `json:"createdAt"`
}

type SceneObject struct {
	ID string `json:"id"`
	Title string `json:"title"`
	FileName string `json:"fileName"`
	ModelURL string `json:"modelUrl"`
	Position [3]float64 `json:"position"`
	Rotation [3]float64 `json:"rotation"`
	Scale [3]float64 `json:"scale"`
	Visible bool `json:"visible"`
}
type SceneDocument struct {
	Objects []SceneObject `json:"objects"`
	UpdatedAt time.Time `json:"updatedAt,omitempty"`
}
type Handler struct {
	DB               *pgxpool.Pool
	SuperAdminEmails []string
	ProvisioningKey  string
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.HandleFunc("GET /api/showroom/settings", h.getPublicSettings)
	mux.HandleFunc("POST /api/showroom/provisioning/terminal-payment", h.recordTerminalPayment)
	mux.Handle("GET /api/admin/showroom/settings", require(http.HandlerFunc(h.getAdminSettings)))
	mux.Handle("PUT /api/admin/showroom/settings", require(http.HandlerFunc(h.updateAdminSettings)))
	mux.Handle("PATCH /api/admin/showroom/settings", require(http.HandlerFunc(h.updateAdminSettings)))
	mux.Handle("GET /api/admin/showroom/creators", require(http.HandlerFunc(h.listCreatorBilling)))
	mux.HandleFunc("GET /api/showroom/public/{username}/items", h.listPublicItems)
	mux.HandleFunc("GET /api/showroom/public/{username}/scene", h.getPublicScene)
	mux.Handle("GET /api/showroom/scene", require(http.HandlerFunc(h.getScene)))
	mux.Handle("PUT /api/showroom/scene", require(http.HandlerFunc(h.saveScene)))
	mux.Handle("GET /api/showroom/items", require(http.HandlerFunc(h.listMyItems)))
	mux.Handle("POST /api/showroom/items", require(http.HandlerFunc(h.createItem)))
	mux.Handle("DELETE /api/showroom/items/{id}", require(http.HandlerFunc(h.deleteItem)))
	mux.Handle("POST /api/showroom/items/{id}/renew", require(http.HandlerFunc(h.renewItem)))
}

func (h *Handler) loadSettings(ctx context.Context) (Settings, error) {
	var s Settings
	err := h.DB.QueryRow(ctx, `
		SELECT free_days, weekly_fee_l, grace_days, updated_at
		FROM imago_showroom_settings
		WHERE id = 1
	`).Scan(&s.FreeDays, &s.WeeklyFeeL, &s.GraceDays, &s.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Settings{
			FreeDays:   DefaultFreeDays,
			WeeklyFeeL: DefaultWeeklyFeeL,
			GraceDays:  DefaultGraceDays,
			UpdatedAt:  time.Now().UTC(),
		}, nil
	}
	return s, err
}

func (h *Handler) isAdmin(u auth.User) bool {
	if strings.EqualFold(u.AccountRole, "admin") || strings.EqualFold(u.EffectiveRole, "admin") {
		return true
	}
	email := strings.ToLower(strings.TrimSpace(u.Email))
	for _, allowed := range h.SuperAdminEmails {
		if email != "" && email == strings.ToLower(strings.TrimSpace(allowed)) {
			return true
		}
	}
	return false
}

func (h *Handler) canManageShowroom(u auth.User) bool {
	return auth.CanWriteAssets(strings.ToLower(strings.TrimSpace(u.EffectiveRole))) || h.isAdmin(u)
}

func validSceneTransform(object SceneObject) bool {
	for _, value := range object.Position {
		if math.IsNaN(value) || math.IsInf(value, 0) || math.Abs(value) > 1000 {
			return false
		}
	}
	for _, value := range object.Rotation {
		if math.IsNaN(value) || math.IsInf(value, 0) || math.Abs(value) > 2*math.Pi {
			return false
		}
	}
	for _, value := range object.Scale {
		if math.IsNaN(value) || math.IsInf(value, 0) || value <= 0 || value > 100 {
			return false
		}
	}
	return true
}

func isPublicHTTPSURL(raw string) bool {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" || parsed.User != nil {
		return false
	}
	host := strings.ToLower(strings.TrimSuffix(parsed.Hostname(), "."))
	if host == "localhost" || strings.HasSuffix(host, ".localhost") || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") || strings.HasSuffix(host, ".lan") || strings.HasSuffix(host, ".home.arpa") {
		return false
	}
	ip := net.ParseIP(host)
	if ip == nil && !strings.Contains(host, ".") {
		return false
	}
	if ip != nil && (ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsUnspecified()) {
		return false
	}
	return true
}

func (h *Handler) getPublicSettings(w http.ResponseWriter, r *http.Request) {
	s, err := h.loadSettings(r.Context())
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load showroom settings")
		return
	}
	writeJSON(w, http.StatusOK, s)
}

func (h *Handler) getAdminSettings(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || !h.isAdmin(u) {
		fail(w, http.StatusForbidden, "admin access required")
		return
	}
	s, err := h.loadSettings(r.Context())
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load showroom settings")
		return
	}
	writeJSON(w, http.StatusOK, s)
}

func (h *Handler) updateAdminSettings(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || !h.isAdmin(u) {
		fail(w, http.StatusForbidden, "admin access required")
		return
	}
	var in struct {
		FreeDays   *int `json:"freeDays"`
		WeeklyFeeL *int `json:"weeklyFeeL"`
		GraceDays  *int `json:"graceDays"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in); err != nil {
		fail(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	current, err := h.loadSettings(r.Context())
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load current showroom settings")
		return
	}
	freeDays := current.FreeDays
	weeklyFeeL := current.WeeklyFeeL
	graceDays := current.GraceDays
	if in.FreeDays != nil {
		if *in.FreeDays < 0 || *in.FreeDays > 365 {
			fail(w, http.StatusBadRequest, "freeDays must be between 0 and 365")
			return
		}
		freeDays = *in.FreeDays
	}
	if in.WeeklyFeeL != nil {
		if *in.WeeklyFeeL < 0 || *in.WeeklyFeeL > 100000 {
			fail(w, http.StatusBadRequest, "weeklyFeeL must be between 0 and 100000")
			return
		}
		weeklyFeeL = *in.WeeklyFeeL
	}
	if in.GraceDays != nil {
		if *in.GraceDays < 0 || *in.GraceDays > 365 {
			fail(w, http.StatusBadRequest, "graceDays must be between 0 and 365")
			return
		}
		graceDays = *in.GraceDays
	}
	var updated Settings
	err = h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_showroom_settings (id, free_days, weekly_fee_l, grace_days, updated_at)
		VALUES (1, $1, $2, $3, now())
		ON CONFLICT (id) DO UPDATE SET
			free_days = EXCLUDED.free_days,
			weekly_fee_l = EXCLUDED.weekly_fee_l,
			grace_days = EXCLUDED.grace_days,
			updated_at = now()
		RETURNING free_days, weekly_fee_l, grace_days, updated_at
	`, freeDays, weeklyFeeL, graceDays).Scan(&updated.FreeDays, &updated.WeeklyFeeL, &updated.GraceDays, &updated.UpdatedAt)
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not update showroom settings")
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

type CreatorBillingSummary struct {
	UserID          string     `json:"userId"`
	Email           string     `json:"email"`
	DisplayName     string     `json:"displayName"`
	AvatarName      string     `json:"avatarName"`
	InRealmUsername string     `json:"inrealmUsername"`
	BalanceL        int64      `json:"balanceL"`
	TotalItems      int        `json:"totalItems"`
	FreeItems       int        `json:"freeItems"`
	ActiveItems     int        `json:"activeItems"`
	GraceItems      int        `json:"graceItems"`
	BillableItems   int        `json:"billableItems"`
	WeeklyCostL     int        `json:"weeklyCostL"`
	LastUploadAt    *time.Time `json:"lastUploadAt"`
}

func (h *Handler) listCreatorBilling(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || !h.isAdmin(u) {
		fail(w, http.StatusForbidden, "admin access required")
		return
	}
	s, err := h.loadSettings(r.Context())
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load showroom settings")
		return
	}
	rows, err := h.DB.Query(r.Context(), `
		SELECT
			u.id::text,
			u.email,
			u.display_name,
			COALESCE(u.avatar_name, ''),
			COALESCE(u.inrealm_username, ''),
			COALESCE(u.balance_l, 0),
			COUNT(i.id) FILTER (WHERE i.status <> 'deleted') AS total_items,
			COUNT(i.id) FILTER (WHERE i.status = 'active' AND i.free_until >= now()) AS free_items,
			COUNT(i.id) FILTER (WHERE i.status = 'active') AS active_items,
			COUNT(i.id) FILTER (WHERE i.status = 'grace') AS grace_items,
			COUNT(i.id) FILTER (WHERE i.status <> 'deleted' AND i.free_until < now()) AS billable_items,
			MAX(i.created_at) FILTER (WHERE i.status <> 'deleted') AS last_upload_at
		FROM imago_users u
		LEFT JOIN imago_showroom_items i ON i.user_id = u.id
		GROUP BY u.id
		HAVING COUNT(i.id) FILTER (WHERE i.status <> 'deleted') > 0 OR COALESCE(u.balance_l, 0) > 0 OR COALESCE(u.avatar_name, '') <> ''
		ORDER BY total_items DESC, COALESCE(u.balance_l, 0) DESC, u.created_at DESC
		LIMIT 300
	`)
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load creator billing stats")
		return
	}
	defer rows.Close()
	creators := []CreatorBillingSummary{}
	for rows.Next() {
		var c CreatorBillingSummary
		if err := rows.Scan(
			&c.UserID, &c.Email, &c.DisplayName, &c.AvatarName, &c.InRealmUsername,
			&c.BalanceL, &c.TotalItems, &c.FreeItems, &c.ActiveItems, &c.GraceItems,
			&c.BillableItems, &c.LastUploadAt,
		); err != nil {
			fail(w, http.StatusInternalServerError, "could not read creator billing row")
			return
		}
		c.WeeklyCostL = c.BillableItems * s.WeeklyFeeL
		creators = append(creators, c)
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"settings": s,
		"creators": creators,
	})
}

func (h *Handler) getScene(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || u.ID == "" { fail(w, http.StatusUnauthorized, "authentication required"); return }
	var raw []byte
	var updatedAt time.Time
	err := h.DB.QueryRow(r.Context(), `SELECT scene_json, updated_at FROM imago_showroom_scenes WHERE user_id=$1`, u.ID).Scan(&raw, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) { writeJSON(w, http.StatusOK, SceneDocument{Objects: []SceneObject{}}); return }
	if err != nil { fail(w, http.StatusInternalServerError, "could not load creator scene"); return }
	var scene SceneDocument
	if err := json.Unmarshal(raw, &scene); err != nil { fail(w, http.StatusInternalServerError, "stored creator scene is invalid"); return }
	scene.UpdatedAt = updatedAt
	if scene.Objects == nil { scene.Objects = []SceneObject{} }
	writeJSON(w, http.StatusOK, scene)
}

func (h *Handler) saveScene(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || u.ID == "" { fail(w, http.StatusUnauthorized, "authentication required"); return }
	if !h.canManageShowroom(u) { fail(w, http.StatusForbidden, "creator access required"); return }
	var scene SceneDocument
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256*1024)).Decode(&scene); err != nil { fail(w, http.StatusBadRequest, "invalid scene JSON or scene exceeds 256 KB"); return }
	if len(scene.Objects) > 40 { fail(w, http.StatusBadRequest, "scene may contain at most 40 objects"); return }
	for _, object := range scene.Objects {
		if strings.TrimSpace(object.ID) == "" || len(object.ID) > 100 || strings.TrimSpace(object.Title) == "" || len(object.Title) > 120 { fail(w, http.StatusBadRequest, "every scene object needs a valid id and title"); return }
		if !isPublicHTTPSURL(object.ModelURL) { fail(w, http.StatusBadRequest, "every scene object needs a public HTTPS modelUrl"); return }
		if !validSceneTransform(object) { fail(w, http.StatusBadRequest, "scene object transform is outside the supported range"); return }
	}
	if scene.Objects == nil { scene.Objects = []SceneObject{} }
	payload, err := json.Marshal(SceneDocument{Objects: scene.Objects})
	if err != nil { fail(w, http.StatusBadRequest, "could not encode scene document"); return }
	var updatedAt time.Time
	err = h.DB.QueryRow(r.Context(), `INSERT INTO imago_showroom_scenes (user_id, scene_json, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (user_id) DO UPDATE SET scene_json=EXCLUDED.scene_json, updated_at=now() RETURNING updated_at`, u.ID, string(payload)).Scan(&updatedAt)
	if err != nil { fail(w, http.StatusInternalServerError, "could not save creator scene"); return }
	writeJSON(w, http.StatusOK, SceneDocument{Objects: scene.Objects, UpdatedAt: updatedAt})
}
func (h *Handler) listMyItems(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || u.ID == "" {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	rows, err := h.DB.Query(r.Context(), `
		SELECT id, user_id::text, title, category, avatar_name, inrealm_username, model_url, thumb_url, r2_item_id,
		       marketplace_url, mannequin, fashion_slot, skybox_mode, status,
		       free_until, paid_until, delete_after, created_at
		FROM imago_showroom_items
		WHERE user_id = $1 AND status <> 'deleted'
		ORDER BY created_at DESC
		LIMIT 200
	`, u.ID)
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not list showroom items")
		return
	}
	defer rows.Close()
	items := []Item{}
	for rows.Next() {
		var it Item
		if err := rows.Scan(
			&it.ID, &it.UserID, &it.Title, &it.Category, &it.AvatarName, &it.InRealmUsername,
			&it.ModelURL, &it.ThumbURL, &it.R2ItemID, &it.MarketplaceURL, &it.Mannequin, &it.FashionSlot,
			&it.SkyboxMode, &it.Status, &it.FreeUntil, &it.PaidUntil, &it.DeleteAfter, &it.CreatedAt,
		); err != nil {
			fail(w, http.StatusInternalServerError, "could not read showroom item")
			return
		}
		items = append(items, it)
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *Handler) getPublicScene(w http.ResponseWriter, r *http.Request) {
	username := strings.TrimSpace(r.PathValue("username"))
	if username == "" || len(username) > 80 { fail(w, http.StatusBadRequest, "creator username is required"); return }
	var raw []byte
	var updatedAt time.Time
	err := h.DB.QueryRow(r.Context(), `
		SELECT s.scene_json, s.updated_at
		FROM imago_showroom_scenes s
		JOIN imago_users u ON u.id = s.user_id
		WHERE lower(u.inrealm_username) = lower($1)
		  AND EXISTS (
			SELECT 1 FROM imago_showroom_items i
			WHERE i.user_id = u.id
			  AND i.status = 'active'
			  AND COALESCE(i.paid_until, i.free_until) > now()
		  AND i.model_url <> ''
		  )
	`, username).Scan(&raw, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) { writeJSON(w, http.StatusOK, SceneDocument{Objects: []SceneObject{}}); return }
	if err != nil { fail(w, http.StatusInternalServerError, "could not load public creator scene"); return }
	var scene SceneDocument
	if err := json.Unmarshal(raw, &scene); err != nil { fail(w, http.StatusInternalServerError, "stored creator scene is invalid"); return }
	scene.UpdatedAt = updatedAt
	if scene.Objects == nil { scene.Objects = []SceneObject{} }
	writeJSON(w, http.StatusOK, scene)
}
func (h *Handler) listPublicItems(w http.ResponseWriter, r *http.Request) {
	username := strings.TrimSpace(r.PathValue("username"))
	if username == "" || len(username) > 80 { fail(w, http.StatusBadRequest, "creator username is required"); return }
	rows, err := h.DB.Query(r.Context(), `
		SELECT i.id, i.title, i.category, i.avatar_name, i.inrealm_username, i.model_url, i.thumb_url,
		       i.marketplace_url, i.mannequin, i.fashion_slot, i.skybox_mode, i.created_at
		FROM imago_showroom_items i JOIN imago_users u ON u.id = i.user_id
		WHERE lower(u.inrealm_username) = lower($1) AND i.status = 'active' AND COALESCE(i.paid_until, i.free_until) > now()
		ORDER BY i.created_at DESC LIMIT 100
	`, username)
	if err != nil { fail(w, http.StatusInternalServerError, "could not list public showroom items"); return }
	defer rows.Close()
	items := []PublicItem{}
	for rows.Next() {
		var item PublicItem
		if err := rows.Scan(&item.ID, &item.Title, &item.Category, &item.AvatarName, &item.InRealmUsername, &item.ModelURL, &item.ThumbURL, &item.MarketplaceURL, &item.Mannequin, &item.FashionSlot, &item.SkyboxMode, &item.CreatedAt); err != nil { fail(w, http.StatusInternalServerError, "could not read public showroom item"); return }
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		fail(w, http.StatusInternalServerError, "could not finish reading public showroom items")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}
func (h *Handler) createItem(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || u.ID == "" {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	if !h.canManageShowroom(u) {
		fail(w, http.StatusForbidden, "creator access required")
		return
	}
	var in struct {
		ID             string `json:"id"`
		Title          string `json:"title"`
		Category       string `json:"category"`
		AvatarName     string `json:"avatarName"`
		ModelURL       string `json:"modelUrl"`
		ThumbURL       string `json:"thumbUrl"`
		R2ItemID       string `json:"r2ItemId"`
		MarketplaceURL string `json:"marketplaceUrl"`
		Mannequin      string `json:"mannequin"`
		FashionSlot    string `json:"fashionSlot"`
		SkyboxMode     bool   `json:"skyboxMode"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&in); err != nil {
		fail(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	id := strings.TrimSpace(in.ID)
	title := strings.TrimSpace(in.Title)
	cat := strings.TrimSpace(in.Category)
	modelURL := strings.TrimSpace(in.ModelURL)
	thumbURL := strings.TrimSpace(in.ThumbURL)
	if id == "" || len(id) > 80 {
		fail(w, http.StatusBadRequest, "valid id is required")
		return
	}
	if title == "" || len(title) > 120 {
		fail(w, http.StatusBadRequest, "title must be 1-120 characters")
		return
	}
	if cat != "fashion" && cat != "nature" && cat != "home" {
		fail(w, http.StatusBadRequest, "invalid category")
		return
	}
	if thumbURL != "" && !isPublicHTTPSURL(thumbURL) { fail(w, http.StatusBadRequest, "thumbUrl must be a public HTTPS URL"); return }
	if !isPublicHTTPSURL(modelURL) {
		fail(w, http.StatusBadRequest, "valid modelUrl is required")
		return
	}
	s, err := h.loadSettings(r.Context())
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load showroom settings")
		return
	}
	freeUntil := time.Now().UTC().Add(time.Duration(s.FreeDays) * 24 * time.Hour)
	avatarName := strings.TrimSpace(in.AvatarName)
	if avatarName == "" {
		avatarName = u.DisplayName
	}
	mannequin := strings.TrimSpace(in.Mannequin)
	if mannequin == "" {
		mannequin = "none"
	}
	var it Item
	err = h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_showroom_items (
			id, user_id, title, category, avatar_name, inrealm_username,
			model_url, thumb_url, r2_item_id, marketplace_url, mannequin, fashion_slot,
			skybox_mode, status, free_until
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'active',$14)
		RETURNING id, user_id::text, title, category, avatar_name, inrealm_username, model_url, thumb_url, r2_item_id,
		          marketplace_url, mannequin, fashion_slot, skybox_mode, status,
		          free_until, paid_until, delete_after, created_at
	`, id, u.ID, title, cat, avatarName, u.InRealmUsername, modelURL, thumbURL, strings.TrimSpace(in.R2ItemID),
		strings.TrimSpace(in.MarketplaceURL), mannequin, strings.TrimSpace(in.FashionSlot), in.SkyboxMode, freeUntil,
	).Scan(
		&it.ID, &it.UserID, &it.Title, &it.Category, &it.AvatarName, &it.InRealmUsername,
		&it.ModelURL, &it.ThumbURL, &it.R2ItemID, &it.MarketplaceURL, &it.Mannequin, &it.FashionSlot,
		&it.SkyboxMode, &it.Status, &it.FreeUntil, &it.PaidUntil, &it.DeleteAfter, &it.CreatedAt,
	)
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not save showroom item")
		return
	}
	writeJSON(w, http.StatusCreated, it)
}

func (h *Handler) deleteItem(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || u.ID == "" {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		fail(w, http.StatusBadRequest, "item id is required")
		return
	}
	var tagRows int64
	if h.isAdmin(u) {
		ct, err := h.DB.Exec(r.Context(), `UPDATE imago_showroom_items SET status='deleted', updated_at=now() WHERE id=$1 AND status<>'deleted'`, id)
		if err != nil {
			fail(w, http.StatusInternalServerError, "could not delete item")
			return
		}
		tagRows = ct.RowsAffected()
	} else {
		ct, err := h.DB.Exec(r.Context(), `UPDATE imago_showroom_items SET status='deleted', updated_at=now() WHERE id=$1 AND user_id=$2 AND status<>'deleted'`, id, u.ID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "could not delete item")
			return
		}
		tagRows = ct.RowsAffected()
	}
	if tagRows == 0 {
		fail(w, http.StatusNotFound, "item not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true, "id": id})
}

func (h *Handler) renewItem(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || u.ID == "" {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	if !h.canManageShowroom(u) {
		fail(w, http.StatusForbidden, "creator access required")
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		fail(w, http.StatusBadRequest, "item id is required")
		return
	}
	s, err := h.loadSettings(r.Context())
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load showroom settings")
		return
	}
	tx, err := h.DB.Begin(r.Context())
	if err != nil {
		fail(w, http.StatusInternalServerError, "database unavailable")
		return
	}
	defer tx.Rollback(r.Context())

	var balance int
	if err := tx.QueryRow(r.Context(), `SELECT balance_l FROM imago_users WHERE id=$1 FOR UPDATE`, u.ID).Scan(&balance); err != nil {
		fail(w, http.StatusInternalServerError, "could not read balance")
		return
	}
	var freeUntil time.Time
	var paidUntil *time.Time
	err = tx.QueryRow(r.Context(), `
		SELECT free_until, paid_until FROM imago_showroom_items
		WHERE id=$1 AND user_id=$2 AND status<>'deleted' FOR UPDATE
	`, id, u.ID).Scan(&freeUntil, &paidUntil)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, http.StatusNotFound, "item not found")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load item")
		return
	}
	if balance < s.WeeklyFeeL {
		fail(w, http.StatusPaymentRequired, "insufficient L$ balance; please top up at the blue Showroom ATM")
		return
	}
	newBalance := balance - s.WeeklyFeeL
	if _, err := tx.Exec(r.Context(), `UPDATE imago_users SET balance_l=$1, updated_at=now() WHERE id=$2`, newBalance, u.ID); err != nil {
		fail(w, http.StatusInternalServerError, "could not deduct balance")
		return
	}
	base := time.Now().UTC()
	if freeUntil.After(base) {
		base = freeUntil
	}
	if paidUntil != nil && paidUntil.After(base) {
		base = *paidUntil
	}
	nextPaid := base.Add(7 * 24 * time.Hour)
	if _, err := tx.Exec(r.Context(), `
		UPDATE imago_showroom_items
		SET paid_until=$1, delete_after=NULL, status='active', updated_at=now()
		WHERE id=$2
	`, nextPaid, id); err != nil {
		fail(w, http.StatusInternalServerError, "could not renew item")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		fail(w, http.StatusInternalServerError, "could not commit renewal")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":         id,
		"paidUntil":  nextPaid,
		"balanceL":   newBalance,
		"chargedL":   s.WeeklyFeeL,
		"status":     "active",
	})
}

func (h *Handler) StartCleanupWorker(ctx context.Context) {
	go func() {
		ticker := time.NewTicker(1 * time.Hour)
		defer ticker.Stop()
		h.runBillingAndCleanup(ctx)
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				h.runBillingAndCleanup(ctx)
			}
		}
	}()
}

func (h *Handler) runBillingAndCleanup(ctx context.Context) {
	s, err := h.loadSettings(ctx)
	if err != nil {
		log.Printf("showroom cleanup: load settings failed: %v", err)
		return
	}
	// 1. Move expired active items to grace period (auto-renew if user has enough L$).
	rows, err := h.DB.Query(ctx, `
		SELECT id, user_id::text, COALESCE(paid_until, free_until)
		FROM imago_showroom_items
		WHERE status='active' AND COALESCE(paid_until, free_until) < now()
		LIMIT 200
	`)
	if err != nil {
		log.Printf("showroom cleanup: query expired failed: %v", err)
		return
	}
	type expRow struct {
		id, userID string
		dueAt      time.Time
	}
	var expired []expRow
	for rows.Next() {
		var r expRow
		if err := rows.Scan(&r.id, &r.userID, &r.dueAt); err == nil {
			expired = append(expired, r)
		}
	}
	rows.Close()

	for _, ex := range expired {
		tx, err := h.DB.Begin(ctx)
		if err != nil {
			continue
		}
		var bal int
		if err := tx.QueryRow(ctx, `SELECT balance_l FROM imago_users WHERE id=$1 FOR UPDATE`, ex.userID).Scan(&bal); err != nil {
			_ = tx.Rollback(ctx)
			continue
		}
		if s.WeeklyFeeL == 0 || bal >= s.WeeklyFeeL {
			newBal := bal - s.WeeklyFeeL
			nextPaid := ex.dueAt.Add(7 * 24 * time.Hour)
			if nextPaid.Before(time.Now().UTC()) {
				nextPaid = time.Now().UTC().Add(7 * 24 * time.Hour)
			}
			_, _ = tx.Exec(ctx, `UPDATE imago_users SET balance_l=$1, updated_at=now() WHERE id=$2`, newBal, ex.userID)
			_, _ = tx.Exec(ctx, `UPDATE imago_showroom_items SET paid_until=$1, delete_after=NULL, status='active', updated_at=now() WHERE id=$2`, nextPaid, ex.id)
		} else {
			delAt := time.Now().UTC().Add(time.Duration(s.GraceDays) * 24 * time.Hour)
			_, _ = tx.Exec(ctx, `UPDATE imago_showroom_items SET status='grace', delete_after=$1, updated_at=now() WHERE id=$2`, delAt, ex.id)
		}
		_ = tx.Commit(ctx)
	}

	// 2. Soft-delete grace items past delete_after.
	ct, err := h.DB.Exec(ctx, `
		UPDATE imago_showroom_items
		SET status='deleted', updated_at=now()
		WHERE status='grace' AND delete_after IS NOT NULL AND delete_after < now()
	`)
	if err != nil {
		log.Printf("showroom cleanup: auto-delete failed: %v", err)
	} else if ct.RowsAffected() > 0 {
		log.Printf("showroom cleanup: auto-deleted %d expired items", ct.RowsAffected())
	}
}

func normalizeAvatarKey(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = strings.ReplaceAll(s, ".", " ")
	fields := strings.Fields(s)
	return strings.Join(fields, " ")
}

func (h *Handler) recordTerminalPayment(w http.ResponseWriter, r *http.Request) {
	expected := strings.TrimSpace(h.ProvisioningKey)
	if expected == "" {
		fail(w, http.StatusServiceUnavailable, "provisioning key not configured")
		return
	}
	provided := strings.TrimSpace(r.Header.Get("X-Provisioning-Key"))
	if subtle.ConstantTimeCompare([]byte(provided), []byte(expected)) != 1 {
		fail(w, http.StatusUnauthorized, "invalid provisioning key")
		return
	}
	var in struct {
		ExternalTxID string `json:"external_tx_id"`
		AvatarUUID   string `json:"avatar_uuid"`
		AvatarName   string `json:"avatar_name"`
		AmountLinden int    `json:"amount_linden"`
		Plan         string `json:"plan"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&in); err != nil {
		fail(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	txID := strings.TrimSpace(in.ExternalTxID)
	avatarKey := normalizeAvatarKey(in.AvatarName)
	if txID == "" || avatarKey == "" || in.AmountLinden <= 0 {
		fail(w, http.StatusBadRequest, "external_tx_id, avatar_name, and positive amount_linden are required")
		return
	}
	plan := strings.TrimSpace(in.Plan)
	if plan == "" {
		plan = "showroom_topup"
	}

	tx, err := h.DB.Begin(r.Context())
	if err != nil {
		fail(w, http.StatusInternalServerError, "database unavailable")
		return
	}
	defer tx.Rollback(r.Context())

	// Match imago_users by normalized avatar_name (dot/space insensitive).
	var userID, matchedAvatar string
	var balance int64
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, COALESCE(avatar_name, display_name), COALESCE(balance_l, 0)
		FROM imago_users
		WHERE regexp_replace(lower(replace(btrim(COALESCE(avatar_name, '')), '.', ' ')), '\s+', ' ', 'g') = $1
		   OR regexp_replace(lower(replace(btrim(COALESCE(display_name, '')), '.', ' ')), '\s+', ' ', 'g') = $1
		ORDER BY created_at ASC
		LIMIT 1
		FOR UPDATE
	`, avatarKey).Scan(&userID, &matchedAvatar, &balance)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, http.StatusNotFound, "no Showroom Creator account found for this SL avatar name; please register at https://inrealm.cc/showroom/creator first")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not look up account")
		return
	}

	// Idempotent insert into ledger
	ct, err := tx.Exec(r.Context(), `
		INSERT INTO imago_showroom_payments (external_tx_id, user_id, avatar_name, avatar_uuid, amount_l, plan)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (external_tx_id) DO NOTHING
	`, txID, userID, strings.TrimSpace(in.AvatarName), strings.TrimSpace(in.AvatarUUID), in.AmountLinden, plan)
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not record payment")
		return
	}
	if ct.RowsAffected() == 0 {
		_ = tx.Commit(r.Context())
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":                  true,
			"duplicate":           true,
			"avatar_name":         matchedAvatar,
			"paid_balance_linden": balance,
		})
		return
	}

	newBalance := balance + int64(in.AmountLinden)
	if _, err := tx.Exec(r.Context(), `UPDATE imago_users SET balance_l=$1, updated_at=now() WHERE id=$2`, newBalance, userID); err != nil {
		fail(w, http.StatusInternalServerError, "could not credit balance")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		fail(w, http.StatusInternalServerError, "could not commit payment")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":                  true,
		"avatar_name":         matchedAvatar,
		"amount_linden":       in.AmountLinden,
		"paid_balance_linden": newBalance,
	})
}

func fail(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
