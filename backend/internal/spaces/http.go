package spaces

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/danggiatri6-spec/imago/backend/internal/billing"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	defaultCapacityLI = 5000
	maxCapacityLI     = 5_000_000
	maxLiUsed         = 5_000_000
	maxPreviewSamples = 500
)

var slugPattern = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

// Handler exposes Space CRUD, occupancy snapshots and the occupancy billing preview.
type Handler struct {
	DB      *pgxpool.Pool
	Billing billing.Config
	Now     func() time.Time
}

// Space is the owner/creator view of a space.
type Space struct {
	ID          string    `json:"id"`
	OwnerUserID string    `json:"ownerUserId"`
	SellerName  string    `json:"sellerName,omitempty"`
	Name        string    `json:"name"`
	Slug        string    `json:"slug"`
	Status      string    `json:"status"`
	LiUsed      int64     `json:"liUsed"`
	LiCapacity  int64     `json:"liCapacity"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

// PublicSpace is the anonymous projection returned for published spaces.
type PublicSpace struct {
	ID         string    `json:"id"`
	Slug       string    `json:"slug"`
	Name       string    `json:"name"`
	SellerName string    `json:"sellerName"`
	LiUsed     int64     `json:"liUsed"`
	LiCapacity int64     `json:"liCapacity"`
	UpdatedAt  time.Time `json:"updatedAt"`
}

// BillingPreview reports occupancy and chargeable LI using configured values only.
// PricingConfigured is false while no unit price is configured (pricing undecided).
type BillingPreview struct {
	SpaceID           string            `json:"spaceId"`
	Slug              string            `json:"slug"`
	LiUsed            int64             `json:"liUsed"`
	LiCapacity        int64             `json:"liCapacity"`
	Mode              billing.BillingMode `json:"mode"`
	BillableLI        int64             `json:"billableLi"`
	ChargeableLI      int64             `json:"chargeableLi"`
	AmountMicros      int64             `json:"amountMicros"`
	Currency          string            `json:"currency"`
	UnitPriceMicros   int64             `json:"unitPriceMicros"`
	UnitLI            int64             `json:"unitLi"`
	FreeAllowanceLI   int64             `json:"freeAllowanceLi"`
	Readings          int               `json:"readings"`
	PricingConfigured bool              `json:"pricingConfigured"`
}

// NewHandler builds a spaces handler and loads billing settings from the environment.
func NewHandler(db *pgxpool.Pool) (*Handler, error) {
	cfg, err := BillingConfigFromEnv()
	if err != nil {
		return nil, err
	}
	return &Handler{DB: db, Billing: cfg, Now: time.Now}, nil
}

// BillingConfigFromEnv reads all occupancy pricing settings from configuration.
// Defaults are intentionally unpriced (unit price 0) so no price is hardcoded.
func BillingConfigFromEnv() (billing.Config, error) {
	price, err := envInt64("IMAGO_BILLING_UNIT_PRICE_MICROS", 0)
	if err != nil {
		return billing.Config{}, err
	}
	unitLI, err := envInt64("IMAGO_BILLING_UNIT_LI", 1000)
	if err != nil {
		return billing.Config{}, err
	}
	freeAllowance, err := envInt64("IMAGO_BILLING_FREE_ALLOWANCE_LI", 0)
	if err != nil {
		return billing.Config{}, err
	}
	cfg := billing.Config{
		Currency:        envString("IMAGO_BILLING_CURRENCY", "USD"),
		UnitPriceMicros: price,
		UnitLI:          unitLI,
		FreeAllowanceLI: freeAllowance,
		Mode:            billing.BillingMode(strings.ToLower(envString("IMAGO_BILLING_MODE", string(billing.ModeSettlement)))),
	}
	if err := cfg.Validate(); err != nil {
		return billing.Config{}, err
	}
	return cfg, nil
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.HandleFunc("GET /api/v1/public/spaces/{slug}", h.publicGet)
	mux.Handle("GET /api/v1/spaces", require(http.HandlerFunc(h.list)))
	mux.Handle("POST /api/v1/spaces", require(http.HandlerFunc(h.create)))
	mux.Handle("GET /api/v1/spaces/{id}", require(http.HandlerFunc(h.get)))
	mux.Handle("PATCH /api/v1/spaces/{id}", require(http.HandlerFunc(h.update)))
	mux.Handle("DELETE /api/v1/spaces/{id}", require(http.HandlerFunc(h.archive)))
	mux.Handle("POST /api/v1/spaces/{id}/usage", require(http.HandlerFunc(h.recordUsage)))
	mux.Handle("GET /api/v1/spaces/{id}/billing-preview", require(http.HandlerFunc(h.billingPreview)))
}

func (h *Handler) publicGet(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	if !validSlug(slug) {
		fail(w, http.StatusNotFound, "space not found")
		return
	}
	var p PublicSpace
	err := h.DB.QueryRow(r.Context(), `
		SELECT s.id::text, s.slug, s.name, COALESCE(u.display_name, ''), s.li_used, s.li_capacity, s.updated_at
		FROM imago_spaces s JOIN imago_users u ON u.id = s.owner_user_id
		WHERE s.slug = $1 AND s.status = 'published'
	`, slug).Scan(&p.ID, &p.Slug, &p.Name, &p.SellerName, &p.LiUsed, &p.LiCapacity, &p.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, http.StatusNotFound, "space not found")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load space")
		return
	}
	respond(w, http.StatusOK, p)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	query := `
		SELECT s.id::text, s.owner_user_id::text, COALESCE(u.display_name, ''), s.name, s.slug, s.status, s.li_used, s.li_capacity, s.created_at, s.updated_at
		FROM imago_spaces s JOIN imago_users u ON u.id = s.owner_user_id
		ORDER BY s.updated_at DESC LIMIT 200`
	args := []any{}
	if u.EffectiveRole == "creator" {
		query = `
			SELECT s.id::text, s.owner_user_id::text, COALESCE(u.display_name, ''), s.name, s.slug, s.status, s.li_used, s.li_capacity, s.created_at, s.updated_at
			FROM imago_spaces s JOIN imago_users u ON u.id = s.owner_user_id
			WHERE (s.owner_user_id = $1 AND s.status <> 'deletion_pending')
			   OR s.status = 'published'
			   OR (s.status <> 'deletion_pending' AND EXISTS (SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$1))
			ORDER BY s.updated_at DESC LIMIT 200`
		args = append(args, u.ID)
	} else if u.EffectiveRole == "player" {
		query = `
			SELECT s.id::text, s.owner_user_id::text, COALESCE(u.display_name, ''), s.name, s.slug, s.status, s.li_used, s.li_capacity, s.created_at, s.updated_at
			FROM imago_spaces s JOIN imago_users u ON u.id = s.owner_user_id
			WHERE EXISTS (SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$1)
			  AND s.status <> 'deletion_pending'
			ORDER BY s.updated_at DESC LIMIT 200`
		args = append(args, u.ID)
	} else if u.EffectiveRole != "admin" {
		fail(w, http.StatusForbidden, "Creator, Admin, or assigned Estate Manager role required")
		return
	}
	rows, err := h.DB.Query(r.Context(), query, args...)
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not list spaces")
		return
	}
	defer rows.Close()
	items := make([]Space, 0)
	for rows.Next() {
		var s Space
		if err := rows.Scan(&s.ID, &s.OwnerUserID, &s.SellerName, &s.Name, &s.Slug, &s.Status, &s.LiUsed, &s.LiCapacity, &s.CreatedAt, &s.UpdatedAt); err != nil {
			fail(w, http.StatusInternalServerError, "could not read spaces")
			return
		}
		items = append(items, s)
	}
	if rows.Err() != nil {
		fail(w, http.StatusInternalServerError, "could not read spaces")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"spaces": items})
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	u, ok := requireProducer(w, r)
	if !ok {
		return
	}
	var in struct {
		Name       string `json:"name"`
		Slug       string `json:"slug"`
		LiCapacity *int64 `json:"liCapacity"`
	}
	if !decode(w, r, &in) {
		return
	}
	name := strings.TrimSpace(in.Name)
	slug := normalizeSlug(in.Slug)
	capacity := int64(defaultCapacityLI)
	if in.LiCapacity != nil {
		// liCapacity is a paid platform entitlement: only admins may set a
		// custom value, exactly like the PATCH handler already enforces.
		if u.EffectiveRole != "admin" {
			fail(w, http.StatusForbidden, "only platform admins may set a custom space liCapacity")
			return
		}
		capacity = *in.LiCapacity
	}
	if !validName(name) {
		fail(w, http.StatusBadRequest, "space name must be 1-120 characters")
		return
	}
	if !validSlug(slug) {
		fail(w, http.StatusBadRequest, "slug must be lowercase letters, digits and single hyphens (1-80 characters)")
		return
	}
	if !validCapacity(capacity) {
		fail(w, http.StatusBadRequest, "liCapacity must be between 1 and 5000000")
		return
	}
	id, err := newUUID()
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not create space")
		return
	}
	var s Space
	err = h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_spaces(id, owner_user_id, name, slug, status, li_used, li_capacity)
		VALUES($1, $2, $3, $4, 'draft', 0, $5)
		RETURNING id::text, owner_user_id::text, name, slug, status, li_used, li_capacity, created_at, updated_at
	`, id, u.ID, name, slug, capacity).Scan(&s.ID, &s.OwnerUserID, &s.Name, &s.Slug, &s.Status, &s.LiUsed, &s.LiCapacity, &s.CreatedAt, &s.UpdatedAt)
	if err != nil {
		if isUniqueViolation(err) {
			fail(w, http.StatusConflict, "space slug already exists")
			return
		}
		fail(w, http.StatusInternalServerError, "could not create space")
		return
	}
	s.SellerName = u.DisplayName
	writeJSON(w, http.StatusCreated, s)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	s, err := h.findByID(r)
	if err != nil {
		h.respondLookupError(w, err)
		return
	}
	var isEstateManager bool
	if err := h.DB.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_estate_managers WHERE space_id=$1 AND user_id=$2)`, s.ID, u.ID).Scan(&isEstateManager); err != nil {
		fail(w, http.StatusInternalServerError, "could not verify Estate Manager access")
		return
	}
	if !canViewSpace(u.EffectiveRole, s.OwnerUserID, u.ID, s.Status) && (!isEstateManager || s.Status == "deletion_pending") {
		fail(w, http.StatusNotFound, "space not found")
		return
	}
	writeJSON(w, http.StatusOK, s)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	s, err := h.findByID(r)
	if err != nil {
		h.respondLookupError(w, err)
		return
	}
	if !canManageSpace(u.EffectiveRole, s.OwnerUserID, u.ID) {
		fail(w, http.StatusNotFound, "space not found")
		return
	}
	var in struct {
		Name       *string `json:"name"`
		Slug       *string `json:"slug"`
		LiCapacity *int64  `json:"liCapacity"`
		Status     *string `json:"status"`
	}
	if !decode(w, r, &in) {
		return
	}
	name, slug, capacity, status := s.Name, s.Slug, s.LiCapacity, s.Status
	if in.Name != nil {
		name = strings.TrimSpace(*in.Name)
		if !validName(name) {
			fail(w, http.StatusBadRequest, "space name must be 1-120 characters")
			return
		}
	}
	if in.Slug != nil {
		slug = normalizeSlug(*in.Slug)
		if !validSlug(slug) {
			fail(w, http.StatusBadRequest, "slug must be lowercase letters, digits and single hyphens (1-80 characters)")
			return
		}
	}
	if in.LiCapacity != nil {
		if u.EffectiveRole != "admin" {
			fail(w, http.StatusForbidden, "only platform admins may change space liCapacity")
			return
		}
		capacity = *in.LiCapacity
		if !validCapacity(capacity) {
			fail(w, http.StatusBadRequest, "liCapacity must be between 1 and 5000000")
			return
		}
	}
	if in.Status != nil {
		next := *in.Status
		if next != "draft" && next != "published" && !(u.EffectiveRole == "admin" && next == "suspended") {
			fail(w, http.StatusBadRequest, "invalid space status")
			return
		}
		if !canTransitionSpaceStatus(u.EffectiveRole, s.Status, next) {
			fail(w, http.StatusConflict, "space status cannot be changed from "+s.Status)
			return
		}
		if next == "published" && s.LiUsed > capacity {
			fail(w, http.StatusConflict, "space occupancy exceeds capacity; reduce li_used or raise li_capacity")
			return
		}
		status = next
	}
	var out Space
	err = h.DB.QueryRow(r.Context(), `
		UPDATE imago_spaces SET name=$2, slug=$3, li_capacity=$4, status=$5, updated_at=now()
		WHERE id=$1
		RETURNING id::text, owner_user_id::text, name, slug, status, li_used, li_capacity, created_at, updated_at
	`, s.ID, name, slug, capacity, status).Scan(&out.ID, &out.OwnerUserID, &out.Name, &out.Slug, &out.Status, &out.LiUsed, &out.LiCapacity, &out.CreatedAt, &out.UpdatedAt)
	if err != nil {
		if isUniqueViolation(err) {
			fail(w, http.StatusConflict, "space slug already exists")
			return
		}
		fail(w, http.StatusInternalServerError, "could not update space")
		return
	}
	out.SellerName = s.SellerName
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) archive(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	s, err := h.findByID(r)
	if err != nil {
		h.respondLookupError(w, err)
		return
	}
	if !canManageSpace(u.EffectiveRole, s.OwnerUserID, u.ID) {
		fail(w, http.StatusNotFound, "space not found")
		return
	}
	if _, err := h.DB.Exec(r.Context(), `UPDATE imago_spaces SET status='deletion_pending', updated_at=now() WHERE id=$1`, s.ID); err != nil {
		fail(w, http.StatusInternalServerError, "could not archive space")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) recordUsage(w http.ResponseWriter, r *http.Request) {
	u, ok := requireProducer(w, r)
	if !ok {
		return
	}
	if u.EffectiveRole != "admin" {
		fail(w, http.StatusForbidden, "only platform admins or server-side asset accounting may record space usage")
		return
	}
	var in struct {
		LiUsed *int64 `json:"liUsed"`
	}
	if !decode(w, r, &in) {
		return
	}
	if in.LiUsed == nil || !validLiUsed(*in.LiUsed) {
		fail(w, http.StatusBadRequest, "liUsed must be between 0 and 5000000")
		return
	}
	spaceID := r.PathValue("id")
	if !isUUID(spaceID) {
		fail(w, http.StatusNotFound, "space not found")
		return
	}
	tx, err := h.DB.Begin(r.Context())
	if err != nil {
		fail(w, http.StatusInternalServerError, "database unavailable")
		return
	}
	defer tx.Rollback(r.Context())
	var status string
	if err := tx.QueryRow(r.Context(), `SELECT status FROM imago_spaces WHERE id=$1 FOR UPDATE`, spaceID).Scan(&status); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			fail(w, http.StatusNotFound, "space not found")
		} else {
			fail(w, http.StatusInternalServerError, "could not load space")
		}
		return
	}
	// recordUsage is admin-only (enforced above), so there is no per-owner
	// branch here; keep suspended/deleting spaces from being mutated.
	if status == "deletion_pending" {
		fail(w, http.StatusConflict, "space is pending deletion")
		return
	}
	if status == "suspended" {
		fail(w, http.StatusConflict, "space is suspended")
		return
	}
	var s Space
	if err := tx.QueryRow(r.Context(), `
		UPDATE imago_spaces SET li_used=$2, updated_at=now() WHERE id=$1
		RETURNING id::text, owner_user_id::text, name, slug, status, li_used, li_capacity, created_at, updated_at
	`, spaceID, *in.LiUsed).Scan(&s.ID, &s.OwnerUserID, &s.Name, &s.Slug, &s.Status, &s.LiUsed, &s.LiCapacity, &s.CreatedAt, &s.UpdatedAt); err != nil {
		fail(w, http.StatusInternalServerError, "could not update occupancy")
		return
	}
	snapshotID, err := newUUID()
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not record occupancy snapshot")
		return
	}
	if _, err := tx.Exec(r.Context(), `INSERT INTO imago_space_usage_snapshots(id, space_id, li_used) VALUES($1, $2, $3)`, snapshotID, spaceID, *in.LiUsed); err != nil {
		fail(w, http.StatusInternalServerError, "could not record occupancy snapshot")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		fail(w, http.StatusInternalServerError, "could not save occupancy")
		return
	}
	s.SellerName = u.DisplayName
	writeJSON(w, http.StatusOK, s)
}

func (h *Handler) billingPreview(w http.ResponseWriter, r *http.Request) {
	u, ok := requireProducer(w, r)
	if !ok {
		return
	}
	s, err := h.findByID(r)
	if err != nil {
		h.respondLookupError(w, err)
		return
	}
	if !canViewSpace(u.EffectiveRole, s.OwnerUserID, u.ID, s.Status) {
		fail(w, http.StatusNotFound, "space not found")
		return
	}
	rows, err := h.DB.Query(r.Context(), `SELECT li_used FROM imago_space_usage_snapshots WHERE space_id=$1 ORDER BY recorded_at DESC, id DESC LIMIT $2`, s.ID, maxPreviewSamples)
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not load occupancy snapshots")
		return
	}
	defer rows.Close()
	readings := make([]int64, 0, 32)
	for rows.Next() {
		var v int64
		if err := rows.Scan(&v); err != nil {
			fail(w, http.StatusInternalServerError, "could not read occupancy snapshots")
			return
		}
		readings = append(readings, v)
	}
	if rows.Err() != nil {
		fail(w, http.StatusInternalServerError, "could not read occupancy snapshots")
		return
	}
	for i, j := 0, len(readings)-1; i < j; i, j = i+1, j-1 {
		readings[i], readings[j] = readings[j], readings[i]
	}
	if len(readings) == 0 {
		readings = []int64{s.LiUsed}
	}
	report, err := billing.Estimate(h.Billing, readings)
	if err != nil {
		fail(w, http.StatusInternalServerError, "billing configuration is invalid")
		return
	}
	writeJSON(w, http.StatusOK, BillingPreview{
		SpaceID:           s.ID,
		Slug:              s.Slug,
		LiUsed:            s.LiUsed,
		LiCapacity:        s.LiCapacity,
		Mode:              report.Mode,
		BillableLI:        report.BillableLI,
		ChargeableLI:      report.ChargeableLI,
		AmountMicros:      report.AmountMicros,
		Currency:          report.Currency,
		UnitPriceMicros:   h.Billing.UnitPriceMicros,
		UnitLI:            h.Billing.UnitLI,
		FreeAllowanceLI:   h.Billing.FreeAllowanceLI,
		Readings:          report.Readings,
		PricingConfigured: h.Billing.UnitPriceMicros > 0,
	})
}

func (h *Handler) findByID(r *http.Request) (Space, error) {
	var s Space
	id := r.PathValue("id")
	if !isUUID(id) {
		return s, pgx.ErrNoRows
	}
	err := h.DB.QueryRow(r.Context(), `
		SELECT s.id::text, s.owner_user_id::text, COALESCE(u.display_name, ''), s.name, s.slug, s.status, s.li_used, s.li_capacity, s.created_at, s.updated_at
		FROM imago_spaces s JOIN imago_users u ON u.id = s.owner_user_id
		WHERE s.id = $1
	`, id).Scan(&s.ID, &s.OwnerUserID, &s.SellerName, &s.Name, &s.Slug, &s.Status, &s.LiUsed, &s.LiCapacity, &s.CreatedAt, &s.UpdatedAt)
	return s, err
}

func (h *Handler) respondLookupError(w http.ResponseWriter, err error) {
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, http.StatusNotFound, "space not found")
	} else {
		fail(w, http.StatusInternalServerError, "could not load space")
	}
}

func requireProducer(w http.ResponseWriter, r *http.Request) (auth.User, bool) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok {
		fail(w, http.StatusUnauthorized, "authentication required")
		return u, false
	}
	if u.EffectiveRole != "creator" && u.EffectiveRole != "admin" {
		fail(w, http.StatusForbidden, "Creator or Admin role required")
		return u, false
	}
	return u, true
}

func validSlug(slug string) bool {
	return len(slug) >= 1 && len(slug) <= 80 && slugPattern.MatchString(slug)
}
func normalizeSlug(slug string) string { return strings.ToLower(strings.TrimSpace(slug)) }
func validName(name string) bool {
	n := utf8.RuneCountInString(name)
	return n >= 1 && n <= 120
}
func validCapacity(v int64) bool { return v >= 1 && v <= maxCapacityLI }
func validLiUsed(v int64) bool { return v >= 0 && v <= maxLiUsed }

// canTransitionSpaceStatus mirrors the billing lifecycle: creators cannot revive
// admin-suspended spaces and deletion_pending is terminal for status edits.
func canTransitionSpaceStatus(role, current, next string) bool {
	if current == next {
		return true
	}
	if current == "deletion_pending" {
		return false
	}
	if current == "suspended" && role != "admin" {
		return false
	}
	return true
}
func canManageSpace(role, owner, actor string) bool {
	return role == "admin" || (role == "creator" && owner == actor && owner != "")
}
func canViewSpace(role, owner, actor, status string) bool {
	if role == "admin" {
		return true
	}
	return status != "deletion_pending" && owner == actor
}
func isUUID(s string) bool {
	if len(s) != 36 {
		return false
	}
	for i := 0; i < 36; i++ {
		c := s[i]
		switch i {
		case 8, 13, 18, 23:
			if c != '-' {
				return false
			}
		default:
			if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
				return false
			}
		}
	}
	return true
}

func envString(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
func envInt64(key string, fallback int64) (int64, error) {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback, nil
	}
	v, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil {
		return 0, fmt.Errorf("%s must be an integer", key)
	}
	return v, nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
func newUUID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	h := hex.EncodeToString(b[:])
	return h[:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:], nil
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		fail(w, http.StatusBadRequest, "invalid JSON body")
		return false
	}
	if err := d.Decode(new(any)); !errors.Is(err, io.EOF) {
		fail(w, http.StatusBadRequest, "request must contain one JSON object")
		return false
	}
	return true
}
func respond(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func writeJSON(w http.ResponseWriter, status int, v any) { respond(w, status, v) }
func fail(w http.ResponseWriter, status int, msg string) {
	respond(w, status, map[string]string{"error": msg})
}
