package inrealmpreview

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	DefaultPreviewTTLSeconds = 600 // 10 minutes ephemeral showcase
	PreviewCooldownWindow    = 60 * time.Minute
	maxManifestBytes         = 256 << 10 // 256 KiB
	pruneIntervalSeconds     = 300
	maxPreviewAttemptsPerIP  = 10
	previewIPRateWindow      = time.Hour
)

var (
	slugPattern       = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	regionNamePattern = regexp.MustCompile(`^[a-zA-Z0-9 _.-]{1,64}$`)
	lastPruneUnix     int64
)

type Handler struct {
	DB                 *pgxpool.Pool
	PublicShareURL     string // defaults to "https://inrealm.cc"
	ViewerSharedSecret string // verifies SL Viewer identity headers when configured
}

type Placement struct {
	SpaceID               string          `json:"spaceId"`
	RegionName            string          `json:"regionName"`
	ParcelUUID            string          `json:"parcelUuid,omitempty"`
	AnchorPosition        [3]float64      `json:"anchorPosition"`
	YawDegrees            float64         `json:"yawDegrees"`
	FootprintMeters       [2]float64      `json:"footprintMeters"`
	AllowRelativeFallback bool            `json:"allowRelativeFallback"`
	PreviewEnabled        bool            `json:"previewEnabled"`
	ScenePackManifest     json.RawMessage `json:"scenePackManifest,omitempty"`
	ShareURL              string          `json:"shareUrl"`
	SLURL                 string          `json:"slurl"`
	UpdatedAt             *time.Time      `json:"updatedAt,omitempty"`
}

type PreviewSessionResponse struct {
	SessionID  string          `json:"sessionId"`
	Token      string          `json:"token"`
	TTLSeconds int             `json:"ttlSeconds"`
	ExpiresAt  time.Time       `json:"expiresAt"`
	Scene      PreviewSceneRef `json:"scene"`
	Placement  Placement       `json:"placement"`
	Manifest   json.RawMessage `json:"manifest"`
}

type PreviewSceneRef struct {
	ID       string `json:"id"`
	Slug     string `json:"slug"`
	Title    string `json:"title"`
	ShareURL string `json:"shareUrl"`
	SLURL    string `json:"slurl"`
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require, optionalAuth func(http.Handler) http.Handler) {
	mux.Handle("GET /api/v1/spaces/{id}/inrealm-placement", require(http.HandlerFunc(h.getPlacement)))
	mux.Handle("PUT /api/v1/spaces/{id}/inrealm-placement", require(http.HandlerFunc(h.putPlacement)))
	mux.Handle("POST /api/v1/inrealm/preview-sessions", optionalAuth(http.HandlerFunc(h.createPreviewSession)))
}

func (h *Handler) shareBase() string {
	base := strings.TrimRight(strings.TrimSpace(h.PublicShareURL), "/")
	if base == "" {
		return "https://inrealm.cc"
	}
	return base
}

func (h *Handler) getPlacement(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok { fail(w, 401, "authentication required"); return }
	spaceID, slug, ok := h.authorizeSpaceRead(w, r, u)
	if !ok { return }
	p, err := h.loadPlacement(r, spaceID, slug)
	if err != nil { fail(w, 500, "could not load InRealm placement"); return }
	respond(w, 200, p)
}

func (h *Handler) putPlacement(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok { fail(w, 401, "authentication required"); return }
	spaceID, slug, ok := h.authorizeSpaceWrite(w, r, u)
	if !ok { return }

	var in struct {
		RegionName            string          `json:"regionName"`
		ParcelUUID            string          `json:"parcelUuid"`
		AnchorPosition        [3]float64      `json:"anchorPosition"`
		YawDegrees            float64         `json:"yawDegrees"`
		FootprintMeters       [2]float64      `json:"footprintMeters"`
		AllowRelativeFallback bool            `json:"allowRelativeFallback"`
		PreviewEnabled        *bool           `json:"previewEnabled"`
		ScenePackManifest     json.RawMessage `json:"scenePackManifest"`
	}
	if !decode(w, r, &in, maxManifestBytes+16<<10) { return }

	in.RegionName = strings.TrimSpace(in.RegionName)
	in.ParcelUUID = strings.TrimSpace(in.ParcelUUID)
	if errMsg := validatePlacementInput(in.RegionName, in.ParcelUUID, in.AnchorPosition, in.YawDegrees, in.FootprintMeters, in.ScenePackManifest); errMsg != "" {
		fail(w, 400, errMsg)
		return
	}
	previewEnabled := true
	if in.PreviewEnabled != nil {
		previewEnabled = *in.PreviewEnabled
	}
	manifest := in.ScenePackManifest
	if len(manifest) == 0 {
		manifest = json.RawMessage(`{}`)
	}

	var updatedAt time.Time
	err := h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_space_inrealm_placements(
			space_id, region_name, parcel_uuid,
			anchor_x, anchor_y, anchor_z, yaw_degrees,
			footprint_x, footprint_y, allow_relative_fallback,
			preview_enabled, scene_pack_manifest, updated_by, updated_at
		)
		VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now())
		ON CONFLICT(space_id) DO UPDATE SET
			region_name=EXCLUDED.region_name,
			parcel_uuid=EXCLUDED.parcel_uuid,
			anchor_x=EXCLUDED.anchor_x,
			anchor_y=EXCLUDED.anchor_y,
			anchor_z=EXCLUDED.anchor_z,
			yaw_degrees=EXCLUDED.yaw_degrees,
			footprint_x=EXCLUDED.footprint_x,
			footprint_y=EXCLUDED.footprint_y,
			allow_relative_fallback=EXCLUDED.allow_relative_fallback,
			preview_enabled=EXCLUDED.preview_enabled,
			scene_pack_manifest=EXCLUDED.scene_pack_manifest,
			updated_by=EXCLUDED.updated_by,
			updated_at=now()
		RETURNING updated_at
	`, spaceID, in.RegionName, in.ParcelUUID,
		in.AnchorPosition[0], in.AnchorPosition[1], in.AnchorPosition[2], in.YawDegrees,
		in.FootprintMeters[0], in.FootprintMeters[1], in.AllowRelativeFallback,
		previewEnabled, manifest, u.ID).Scan(&updatedAt)
	if err != nil { fail(w, 500, "could not save InRealm placement"); return }

	shareURL := h.shareBase() + "/s/" + slug
	respond(w, 200, Placement{
		SpaceID:               spaceID,
		RegionName:            in.RegionName,
		ParcelUUID:            in.ParcelUUID,
		AnchorPosition:        in.AnchorPosition,
		YawDegrees:            in.YawDegrees,
		FootprintMeters:       in.FootprintMeters,
		AllowRelativeFallback: in.AllowRelativeFallback,
		PreviewEnabled:        previewEnabled,
		ScenePackManifest:     manifest,
		ShareURL:              shareURL,
		SLURL:                 buildSLURL(in.RegionName, in.AnchorPosition),
		UpdatedAt:             &updatedAt,
	})
}


func previewClientIP(r *http.Request) (string, bool) {
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err != nil { host = strings.TrimSpace(r.RemoteAddr) }
	ip := net.ParseIP(host)
	if ip == nil { return "", false }
	return ip.String(), true
}

func (h *Handler) checkPreviewIPRateLimit(w http.ResponseWriter, r *http.Request, spaceID string) bool {
	ip, ok := previewClientIP(r)
	if !ok { fail(w, http.StatusBadRequest, "client address is unavailable"); return false }
	key := sha256.Sum256([]byte("inrealm_preview\x00" + ip + "\x00" + spaceID))
	var attempts int
	var started time.Time
	err := h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_auth_rate_limits(action, key_hash, window_started_at, attempts)
		VALUES ('inrealm_preview', $1, now(), 1)
		ON CONFLICT (action, key_hash) DO UPDATE SET
			attempts = CASE WHEN imago_auth_rate_limits.window_started_at <= now() - make_interval(secs => $2::double precision) THEN 1 ELSE imago_auth_rate_limits.attempts + 1 END,
			window_started_at = CASE WHEN imago_auth_rate_limits.window_started_at <= now() - make_interval(secs => $2::double precision) THEN now() ELSE imago_auth_rate_limits.window_started_at END,
			updated_at = now()
		RETURNING attempts, window_started_at
	`, key[:], int64(previewIPRateWindow.Seconds())).Scan(&attempts, &started)
	if err != nil { fail(w, http.StatusServiceUnavailable, "preview rate limit temporarily unavailable"); return false }
	if attempts > maxPreviewAttemptsPerIP {
		retry := int(time.Until(started.Add(previewIPRateWindow)).Seconds())
		if retry < 1 { retry = 1 }
		w.Header().Set("Retry-After", strconv.Itoa(retry))
		respond(w, http.StatusTooManyRequests, map[string]any{"error": "preview rate limit reached for this network", "retryAfterSeconds": retry})
		return false
	}
	return true
}


// verifiedSLViewerIdentity verifies the same request-signing contract used by
// the InRealm decor API. The request body is restored for the JSON decoder.
func verifiedSLViewerIdentity(r *http.Request, secret string) (avatarUUID string, hasHeaders, verified bool) {
	avatarUUID = strings.ToLower(strings.TrimSpace(r.Header.Get("X-InRealm-SL-Avatar-UUID")))
	username := normalizePreviewSLUsername(r.Header.Get("X-InRealm-SL-Username"))
	tsStr := strings.TrimSpace(r.Header.Get("X-InRealm-SL-Timestamp"))
	sig := strings.ToLower(strings.TrimSpace(r.Header.Get("X-InRealm-SL-Signature")))
	hasHeaders = avatarUUID != "" || username != "" || tsStr != "" || sig != ""
	if !hasHeaders || secret == "" || !isUUID(avatarUUID) || tsStr == "" || sig == "" {
		return avatarUUID, hasHeaders, false
	}
	ts, err := strconv.ParseInt(tsStr, 10, 64)
	if err != nil { return avatarUUID, true, false }
	delta := time.Now().Unix() - ts
	if delta < -300 || delta > 300 { return avatarUUID, true, false }
	body, err := io.ReadAll(io.LimitReader(r.Body, (16<<10)+1))
	if err != nil || len(body) > 16<<10 { return avatarUUID, true, false }
	r.Body = io.NopCloser(strings.NewReader(string(body)))
	sum := sha256.Sum256(body)
	payload := r.Method + "|" + r.URL.Path + "|" + hex.EncodeToString(sum[:]) + "|" + avatarUUID + "|" + username + "|" + tsStr
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(payload))
	expected := hex.EncodeToString(mac.Sum(nil))
	return avatarUUID, true, hmac.Equal([]byte(sig), []byte(expected))
}

func normalizePreviewSLUsername(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" { return "" }
	parts := strings.Fields(s)
	if len(parts) >= 2 { return parts[0] + "." + parts[1] }
	s = parts[0]
	if !strings.Contains(s, ".") { return s + ".resident" }
	return s
}

// previewViewerSubject avoids trusting a caller-supplied avatar UUID. Verified
// SL identities and authenticated Imago accounts get stable per-user cooldowns;
// anonymous browser previews are scoped to a hash of the peer IP and scene.
func previewViewerSubject(r *http.Request, spaceID, slAvatarUUID string, slVerified bool) (string, bool) {
	if slVerified { return "sl:" + slAvatarUUID, true }
	if u, ok := auth.UserFromContext(r.Context()); ok && u.ID != "" {
		return "user:" + u.ID, true
	}
	ip, ok := previewClientIP(r)
	if !ok { return "", false }
	sum := sha256.Sum256([]byte("inrealm_preview_subject\x00" + spaceID + "\x00" + ip))
	return "ip:" + hex.EncodeToString(sum[:]), true
}

func (h *Handler) createPreviewSession(w http.ResponseWriter, r *http.Request) {
	// Verify signed SL identity before decoding: the HMAC covers the exact raw
	// request body. Browser callers may still preview anonymously, but their
	// client-supplied avatarUuid is never used as an authenticated identity.
	slAvatarUUID, hasSLHeaders, slVerified := verifiedSLViewerIdentity(r, h.ViewerSharedSecret)
	if hasSLHeaders && !slVerified {
		fail(w, http.StatusUnauthorized, "invalid or expired SL Viewer identity signature")
		return
	}

	var in struct {
		SceneRef   string `json:"sceneRef"`
		AvatarUUID string `json:"avatarUuid"`
	}
	if !decode(w, r, &in, 16<<10) { return }

	slug, err := parseAllowedInRealmSceneRef(in.SceneRef)
	if err != nil { fail(w, 400, err.Error()); return }

	avatarUUID := strings.ToLower(strings.TrimSpace(in.AvatarUUID))
	if avatarUUID != "" && !isUUID(avatarUUID) { fail(w, 400, "avatarUuid must be a valid UUID when supplied"); return }
	if slVerified && avatarUUID != "" && avatarUUID != slAvatarUUID {
		fail(w, http.StatusForbidden, "avatarUuid does not match the signed SL Viewer identity")
		return
	}

	var spaceID, title, status string
	err = h.DB.QueryRow(r.Context(), `
		SELECT id::text, name, status
		FROM imago_spaces
		WHERE slug=$1
	`, slug).Scan(&spaceID, &title, &status)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && status != "published") {
		fail(w, 404, "previewable scene not found")
		return
	}
	if err != nil { fail(w, 500, "could not look up scene"); return }

	p, err := h.loadPlacement(r, spaceID, slug)
	if err != nil { fail(w, 500, "could not load scene spatial anchor"); return }
	if !p.PreviewEnabled {
		fail(w, 403, "ephemeral InRealm preview is disabled for this scene")
		return
	}
	if p.RegionName == "" && !p.AllowRelativeFallback {
		fail(w, 409, "scene has no configured SL spatial anchor")
		return
	}

	if !h.checkPreviewIPRateLimit(w, r, spaceID) { return }

	// Serialize the cooldown check and insert so concurrent requests cannot create duplicate sessions.
	tx, err := h.DB.Begin(r.Context())
	if err != nil { fail(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	subject, ok := previewViewerSubject(r, spaceID, slAvatarUUID, slVerified)
	if !ok { fail(w, http.StatusBadRequest, "client address is unavailable for anonymous preview"); return }
	// The subject is derived from a verified SL signature, an authenticated
	// Imago session, or the network peer. Never key cooldowns by body.avatarUuid.
	if _, err := tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, spaceID+"|"+subject); err != nil {
		fail(w, 500, "could not lock preview cooldown"); return
	}
	var lastCreated time.Time
	err = tx.QueryRow(r.Context(), `
		SELECT created_at FROM imago_inrealm_preview_sessions
		WHERE space_id=$1 AND viewer_subject=$2 AND created_at > now() - interval '60 minutes'
		ORDER BY created_at DESC LIMIT 1
	`, spaceID, subject).Scan(&lastCreated)
	if err == nil {
		retrySec := int(time.Until(lastCreated.Add(PreviewCooldownWindow)).Seconds())
		if retrySec < 1 { retrySec = 1 }
		respond(w, http.StatusTooManyRequests, map[string]any{
			"error":             "preview cooldown active for this scene",
			"retryAfterSeconds": retrySec,
		})
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		fail(w, 500, "could not verify preview cooldown")
		return
	}

	sessionID, err := newUUID()
	if err != nil { fail(w, 500, "could not allocate preview session"); return }
	token, tokenHash, err := newToken()
	if err != nil { fail(w, 500, "could not generate preview token"); return }

	now := time.Now().UTC()
	expiresAt := now.Add(DefaultPreviewTTLSeconds * time.Second)
	_, err = tx.Exec(r.Context(), `
		INSERT INTO imago_inrealm_preview_sessions(id, space_id, viewer_subject, token_hash, ttl_seconds, created_at, expires_at)
		VALUES($1,$2,$3,$4,$5,$6,$7)
	`, sessionID, spaceID, subject, tokenHash, DefaultPreviewTTLSeconds, now, expiresAt)
	if err != nil { fail(w, 500, "could not create preview session"); return }
	if err := tx.Commit(r.Context()); err != nil { fail(w, 500, "could not commit preview session"); return }

	h.maybePruneExpired(r)

	manifest := p.ScenePackManifest
	if len(manifest) == 0 {
		manifest = json.RawMessage(`{}`)
	}
	respond(w, http.StatusCreated, PreviewSessionResponse{
		SessionID:  sessionID,
		Token:      token,
		TTLSeconds: DefaultPreviewTTLSeconds,
		ExpiresAt:  expiresAt,
		Scene: PreviewSceneRef{
			ID:       spaceID,
			Slug:     slug,
			Title:    title,
			ShareURL: p.ShareURL,
			SLURL:    p.SLURL,
		},
		Placement: p,
		Manifest:  manifest,
	})
}

func (h *Handler) maybePruneExpired(r *http.Request) {
	nowUnix := time.Now().Unix()
	prev := atomic.LoadInt64(&lastPruneUnix)
	if nowUnix-prev >= pruneIntervalSeconds && atomic.CompareAndSwapInt64(&lastPruneUnix, prev, nowUnix) {
		_, _ = h.DB.Exec(r.Context(), `DELETE FROM imago_inrealm_preview_sessions WHERE expires_at < now() - interval '2 hours'`)
		_, _ = h.DB.Exec(r.Context(), `DELETE FROM imago_auth_rate_limits WHERE action='inrealm_preview' AND window_started_at < now() - interval '1 day'`)
	}
}

func (h *Handler) loadPlacement(r *http.Request, spaceID, slug string) (Placement, error) {
	p := Placement{
		SpaceID:         spaceID,
		AnchorPosition:  [3]float64{128, 128, 25},
		FootprintMeters: [2]float64{32, 32},
		PreviewEnabled:  true,
		ShareURL:        h.shareBase() + "/s/" + slug,
	}
	var updatedAt time.Time
	err := h.DB.QueryRow(r.Context(), `
		SELECT region_name, parcel_uuid, anchor_x, anchor_y, anchor_z, yaw_degrees,
		       footprint_x, footprint_y, allow_relative_fallback, preview_enabled,
		       scene_pack_manifest, updated_at
		FROM imago_space_inrealm_placements
		WHERE space_id=$1
	`, spaceID).Scan(
		&p.RegionName, &p.ParcelUUID,
		&p.AnchorPosition[0], &p.AnchorPosition[1], &p.AnchorPosition[2], &p.YawDegrees,
		&p.FootprintMeters[0], &p.FootprintMeters[1],
		&p.AllowRelativeFallback, &p.PreviewEnabled,
		&p.ScenePackManifest, &updatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, nil
	}
	if err != nil {
		return Placement{}, err
	}
	p.UpdatedAt = &updatedAt
	p.SLURL = buildSLURL(p.RegionName, p.AnchorPosition)
	return p, nil
}

func (h *Handler) authorizeSpaceRead(w http.ResponseWriter, r *http.Request, u auth.User) (string, string, bool) {
	id := r.PathValue("id")
	if !isUUID(id) { fail(w, 404, "space not found"); return "", "", false }
	var owner, slug, status string
	var isManager bool
	err := h.DB.QueryRow(r.Context(), `
		SELECT s.owner_user_id::text, s.slug, s.status,
		       EXISTS(SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$2)
		FROM imago_spaces s WHERE s.id=$1
	`, id, u.ID).Scan(&owner, &slug, &status, &isManager)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && status == "deletion_pending") {
		fail(w, 404, "space not found"); return "", "", false
	}
	if err != nil { fail(w, 500, "could not load space"); return "", "", false }
	if status != "published" && u.EffectiveRole != "admin" && owner != u.ID && !isManager {
		fail(w, 404, "space not found"); return "", "", false
	}
	return id, slug, true
}

func (h *Handler) authorizeSpaceWrite(w http.ResponseWriter, r *http.Request, u auth.User) (string, string, bool) {
	id := r.PathValue("id")
	if !isUUID(id) { fail(w, 404, "space not found"); return "", "", false }
	var owner, slug, status string
	var isManager bool
	err := h.DB.QueryRow(r.Context(), `
		SELECT s.owner_user_id::text, s.slug, s.status,
		       EXISTS(SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$2)
		FROM imago_spaces s WHERE s.id=$1
	`, id, u.ID).Scan(&owner, &slug, &status, &isManager)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && status == "deletion_pending") {
		fail(w, 404, "space not found"); return "", "", false
	}
	if err != nil { fail(w, 500, "could not load space"); return "", "", false }
	if u.EffectiveRole != "admin" && owner != u.ID && !isManager {
		fail(w, 403, "only the Space owner, Estate Manager, or Admin can configure InRealm placement"); return "", "", false
	}
	return id, slug, true
}

// parseAllowedInRealmSceneRef strictly accepts bare slugs or https://inrealm.cc/s/<slug> URLs.
func parseAllowedInRealmSceneRef(raw string) (string, error) {
	s := strings.TrimSpace(raw)
	if s == "" || len(s) > 512 {
		return "", errors.New("sceneRef is required")
	}
	if !strings.Contains(s, "://") && !strings.Contains(s, "/") {
		slug := strings.ToLower(s)
		if !slugPattern.MatchString(slug) || len(slug) > 80 {
			return "", errors.New("invalid scene slug")
		}
		return slug, nil
	}
	if !strings.HasPrefix(strings.ToLower(s), "https://") && !strings.HasPrefix(strings.ToLower(s), "http://") {
		s = "https://" + s
	}
	u, err := url.Parse(s)
	if err != nil || u.Scheme != "https" {
		return "", errors.New("sceneRef must be an https://inrealm.cc URL or scene slug")
	}
	host := strings.ToLower(u.Hostname())
	if host != "inrealm.cc" && host != "www.inrealm.cc" {
		return "", errors.New("only inrealm.cc scene URLs are allowed")
	}
	parts := strings.Split(strings.Trim(u.Path, "/"), "/")
	var slug string
	if len(parts) == 2 && (parts[0] == "s" || parts[0] == "scene" || parts[0] == "scenes") {
		slug = strings.ToLower(parts[1])
	} else if len(parts) == 1 {
		slug = strings.ToLower(parts[0])
	}
	if !slugPattern.MatchString(slug) || len(slug) > 80 {
		return "", errors.New("invalid scene slug in inrealm.cc URL")
	}
	return slug, nil
}

func validatePlacementInput(regionName, parcelUUID string, anchor [3]float64, yaw float64, footprint [2]float64, manifest json.RawMessage) string {
	if regionName != "" && !regionNamePattern.MatchString(regionName) {
		return "regionName must be 1-64 safe characters"
	}
	if parcelUUID != "" && !isUUID(parcelUUID) {
		return "parcelUuid must be a valid UUID or empty"
	}
	if !finite(anchor[0]) || !finite(anchor[1]) || !finite(anchor[2]) ||
		anchor[0] < 0 || anchor[0] > 256 || anchor[1] < 0 || anchor[1] > 256 || anchor[2] < 0 || anchor[2] > 4096 {
		return "anchorPosition must be within SL region bounds (x,y: 0..256, z: 0..4096)"
	}
	if !finite(yaw) || yaw < -360 || yaw > 360 {
		return "yawDegrees must be between -360 and 360"
	}
	if !finite(footprint[0]) || !finite(footprint[1]) ||
		footprint[0] < 1 || footprint[0] > 256 || footprint[1] < 1 || footprint[1] > 256 {
		return "footprintMeters must be between 1 and 256 meters"
	}
	if len(manifest) > maxManifestBytes {
		return "scenePackManifest exceeds 256 KiB"
	}
	if len(manifest) > 0 {
		var obj map[string]any
		if err := json.Unmarshal(manifest, &obj); err != nil || obj == nil {
			return "scenePackManifest must be a valid JSON object"
		}
	}
	if utf8.RuneCountInString(regionName) > 64 {
		return "regionName too long"
	}
	return ""
}

func buildSLURL(regionName string, anchor [3]float64) string {
	if strings.TrimSpace(regionName) == "" {
		return ""
	}
	return fmt.Sprintf("secondlife://%s/%.1f/%.1f/%.1f", url.PathEscape(regionName), anchor[0], anchor[1], anchor[2])
}

func finite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }

func isUUID(s string) bool {
	if len(s) != 36 { return false }
	for i := 0; i < 36; i++ {
		c := s[i]
		switch i {
		case 8, 13, 18, 23:
			if c != '-' { return false }
		default:
			if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) { return false }
		}
	}
	return true
}

func newUUID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil { return "", err }
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	h := hex.EncodeToString(b[:])
	return h[:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:], nil
}

func newToken() (string, []byte, error) {
	var b [32]byte
	if _, err := rand.Read(b[:]); err != nil { return "", nil, err }
	token := hex.EncodeToString(b[:])
	sum := sha256.Sum256([]byte(token))
	return token, sum[:], nil
}

func decode(w http.ResponseWriter, r *http.Request, v any, maxBytes int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil { fail(w, 400, "invalid JSON body"); return false }
	if err := d.Decode(new(any)); !errors.Is(err, io.EOF) { fail(w, 400, "request must contain one JSON object"); return false }
	return true
}

func respond(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, status int, msg string) {
	respond(w, status, map[string]string{"error": msg})
}
