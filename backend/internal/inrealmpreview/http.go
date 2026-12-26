package inrealmpreview

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/danggiatri6-spec/imago/backend/internal/httpx"
	"github.com/danggiatri6-spec/imago/backend/internal/slauth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	DefaultPreviewTTLSeconds = 600 // 10 minutes ephemeral showcase
	PreviewCooldownWindow    = 60 * time.Minute
	maxManifestBytes         = 256 << 10 // 256 KiB
	pruneIntervalSeconds     = 300
	defaultMaxActiveSessions = 200
	defaultRatePerMinute     = 30
)

var (
	slugPattern       = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	regionNamePattern = regexp.MustCompile(`^[a-zA-Z0-9 _.-]{1,64}$`)
	lastPruneUnix     int64
)

type Handler struct {
	DB             *pgxpool.Pool
	PublicShareURL string // defaults to "https://inrealm.cc"

	// ViewerSharedSecret enables HMAC verification of InRealm SL Viewer
	// requests. When empty the endpoint fails closed (503) unless
	// AllowUnverifiedSLHeaders is explicitly enabled for local development.
	ViewerSharedSecret string
	// AllowUnverifiedSLHeaders must be explicitly enabled for local dev only.
	// Without it, preview sessions are rejected while ViewerSharedSecret is
	// empty instead of trusting self-reported avatar UUIDs.
	AllowUnverifiedSLHeaders bool
	// RequireSLNonce makes single-use nonces mandatory for viewer signatures.
	RequireSLNonce bool
	// NonceStore records consumed nonces; required when RequireSLNonce is set.
	NonceStore slauth.NonceStore
	// MaxActiveSessionsPerSpace caps concurrently live preview sessions.
	MaxActiveSessionsPerSpace int
	// RateLimitPerMinute caps preview session creations per source per minute.
	RateLimitPerMinute int
	// TrustCloudflareClientIP allows CF-Connecting-IP for requests known to arrive
	// through Render's public Cloudflare ingress. Do not enable when untrusted
	// private-network callers can reach this handler.
	TrustCloudflareClientIP bool
	// TrustedProxyCIDRs lists reverse-proxy peer ranges allowed to supply X-Forwarded-For.
	// Forwarded client IPs are ignored unless the direct TCP peer matches one of these ranges.
	TrustedProxyCIDRs []*net.IPNet
}

type previewBucket struct {
	minute int64
	count  int
}

var (
	previewRateMu      sync.Mutex
	previewRateBuckets = map[string]*previewBucket{}
)


func sourceIP(r *http.Request, trusted []*net.IPNet, trustCloudflare bool) string {
	remoteHost, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err != nil || remoteHost == "" {
		remoteHost = strings.TrimSpace(r.RemoteAddr)
	}
	remoteIP := net.ParseIP(remoteHost)
	if remoteIP == nil {
		return remoteHost
	}
	// Render's public ingress is Cloudflare-backed. Trust this single-address
	// header only behind an explicit deployment opt-in; private-network traffic
	// bypasses Cloudflare and must not be allowed to assert it.
	if trustCloudflare {
		values := r.Header.Values("CF-Connecting-IP")
		if len(values) == 1 {
			if forwarded := net.ParseIP(strings.TrimSpace(values[0])); forwarded != nil {
				return forwarded.String()
			}
		}
	}
	isTrusted := func(ip net.IP) bool {
		for _, cidr := range trusted {
			if cidr != nil && cidr.Contains(ip) {
				return true
			}
		}
		return false
	}
	// Never trust client-supplied forwarding headers unless the direct peer is
	// an explicitly configured reverse proxy.
	if !isTrusted(remoteIP) {
		return remoteIP.String()
	}
	// Multiple X-Forwarded-For header fields form one ordered list. Do not
	// inspect only Header.Get(), which can hide additional values.
	values := r.Header.Values("X-Forwarded-For")
	if len(values) == 0 {
		return remoteIP.String()
	}
	chain := make([]string, 0, len(values))
	for _, value := range values {
		chain = append(chain, strings.Split(value, ",")...)
	}
	ips := make([]net.IP, 0, len(chain))
	for _, item := range chain {
		ip := net.ParseIP(strings.TrimSpace(item))
		if ip == nil {
			return remoteIP.String()
		}
		ips = append(ips, ip)
	}
	// X-Forwarded-For is ordered client -> proxy. Walk from the trusted
	// ingress backwards and select the first untrusted address.
	for i := len(ips) - 1; i >= 0; i-- {
		if !isTrusted(ips[i]) {
			return ips[i].String()
		}
	}
	return ips[0].String()
}

// allowPreviewRequest enforces a per-source and a global per-minute budget.
// Forwarded client addresses are accepted only from the explicitly enabled
// Cloudflare ingress header or a configured trusted-proxy CIDR.
func (h *Handler) allowPreviewRequest(r *http.Request) bool {
	perSource := h.RateLimitPerMinute
	if perSource <= 0 {
		perSource = defaultRatePerMinute
	}
	global := perSource * 10
	host := sourceIP(r, h.TrustedProxyCIDRs, h.TrustCloudflareClientIP)
	sum := sha256.Sum256([]byte(host))
	sourceKey := "ip:" + hex.EncodeToString(sum[:8])

	nowMinute := time.Now().Unix() / 60
	previewRateMu.Lock()
	defer previewRateMu.Unlock()
	for _, entry := range []struct {
		key   string
		limit int
	}{{sourceKey, perSource}, {"global", global}} {
		bucket := previewRateBuckets[entry.key]
		if bucket == nil || bucket.minute != nowMinute {
			bucket = &previewBucket{minute: nowMinute, count: 0}
			previewRateBuckets[entry.key] = bucket
		}
		bucket.count++
		if bucket.count > entry.limit {
			return false
		}
	}
	if len(previewRateBuckets) > 10000 {
		for k, v := range previewRateBuckets {
			if v.minute < nowMinute-1 {
				delete(previewRateBuckets, k)
			}
		}
	}
	return true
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

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.Handle("GET /api/v1/spaces/{id}/inrealm-placement", require(http.HandlerFunc(h.getPlacement)))
	mux.Handle("PUT /api/v1/spaces/{id}/inrealm-placement", require(http.HandlerFunc(h.putPlacement)))
	mux.HandleFunc("POST /api/v1/inrealm/preview-sessions", h.createPreviewSession)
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
		SLURL:                 buildSLURL(h.shareBase(), in.RegionName, in.AnchorPosition),
		UpdatedAt:             &updatedAt,
	})
}

func (h *Handler) createPreviewSession(w http.ResponseWriter, r *http.Request) {
	if h.ViewerSharedSecret == "" && !h.AllowUnverifiedSLHeaders {
		// Fail closed: without a shared secret the viewer HMAC cannot be
		// verified, so self-reported avatar UUIDs must not be trusted.
		fail(w, http.StatusServiceUnavailable, "preview service is not configured")
		return
	}
	if !h.allowPreviewRequest(r) {
		w.Header().Set("Retry-After", "60")
		fail(w, http.StatusTooManyRequests, "too many preview session requests; try again later")
		return
	}
	// Verify the viewer signature against the RAW request body BEFORE decoding
	// it. slauth.Verifier.Verify hashes r.Body and restores it, so decode()
	// below sees exactly the bytes that were signed. Decoding first drains
	// r.Body to EOF and makes every real SL Viewer signature fail with 401.
	headerUUID := strings.ToLower(strings.TrimSpace(r.Header.Get(slauth.HeaderAvatarUUID)))
	if h.ViewerSharedSecret != "" {
		if headerUUID == "" {
			fail(w, 401, "signed X-InRealm-SL-Avatar-UUID header matching avatarUuid is required")
			return
		}
		verifier := &slauth.Verifier{Secret: h.ViewerSharedSecret, RequireNonce: h.RequireSLNonce, Nonces: h.NonceStore}
		if !verifier.Verify(r.Context(), r, headerUUID, slauth.NormalizeUsername(r.Header.Get(slauth.HeaderUsername))) {
			fail(w, 401, "invalid InRealm SL Viewer signature")
			return
		}
	}

	var in struct {
		SceneRef   string `json:"sceneRef"`
		AvatarUUID string `json:"avatarUuid"`
	}
	if !decode(w, r, &in, 16<<10) { return }

	slug, err := parseAllowedInRealmSceneRef(in.SceneRef)
	if err != nil { fail(w, 400, err.Error()); return }

	avatarUUID := strings.ToLower(strings.TrimSpace(in.AvatarUUID))
	if !isUUID(avatarUUID) { fail(w, 400, "valid avatarUuid is required"); return }

	// The cooldown is keyed on the avatar UUID, so the UUID must be proven by
	// the viewer signature instead of being self-reported by the caller. The
	// HMAC covers the body but not the JSON fields, so this comparison is what
	// binds the signed header UUID to the decoded avatarUuid.
	if h.ViewerSharedSecret != "" && headerUUID != avatarUUID {
		fail(w, 401, "signed X-InRealm-SL-Avatar-UUID header matching avatarUuid is required")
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

	maxActive := h.MaxActiveSessionsPerSpace
	if maxActive <= 0 {
		maxActive = defaultMaxActiveSessions
	}
	var activeSessions int
	if err := h.DB.QueryRow(r.Context(), `
		SELECT count(*) FROM imago_inrealm_preview_sessions
		WHERE space_id=$1 AND expires_at > now()
	`, spaceID).Scan(&activeSessions); err != nil {
		fail(w, 500, "could not verify preview session capacity")
		return
	}
	if activeSessions >= maxActive {
		fail(w, http.StatusTooManyRequests, "this scene already has the maximum number of active preview sessions")
		return
	}

	// Enforce per-(space, avatar) cooldown so 10-minute ephemeral preview cannot be looped indefinitely.
	var lastCreated time.Time
	err = h.DB.QueryRow(r.Context(), `
		SELECT created_at FROM imago_inrealm_preview_sessions
		WHERE space_id=$1 AND viewer_subject=$2 AND created_at > now() - interval '60 minutes'
		ORDER BY created_at DESC LIMIT 1
	`, spaceID, avatarUUID).Scan(&lastCreated)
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
	_, err = h.DB.Exec(r.Context(), `
		INSERT INTO imago_inrealm_preview_sessions(id, space_id, viewer_subject, token_hash, ttl_seconds, created_at, expires_at)
		VALUES($1,$2,$3,$4,$5,$6,$7)
	`, sessionID, spaceID, avatarUUID, tokenHash, DefaultPreviewTTLSeconds, now, expiresAt)
	if err != nil { fail(w, 500, "could not create preview session"); return }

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
	p.SLURL = buildSLURL(h.shareBase(), p.RegionName, p.AnchorPosition)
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
		anchor[0] < 0 || anchor[0] > 1024 || anchor[1] < 0 || anchor[1] > 1024 || anchor[2] < 0 || anchor[2] > 4096 {
		return "anchorPosition must be within region bounds (x,y: 0..1024, z: 0..4096)"
	}
	if !finite(yaw) || yaw < -360 || yaw > 360 {
		return "yawDegrees must be between -360 and 360"
	}
	if !finite(footprint[0]) || !finite(footprint[1]) ||
		footprint[0] < 1 || footprint[0] > 1024 || footprint[1] < 1 || footprint[1] > 1024 {
		return "footprintMeters must be between 1 and 1024 meters"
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

func buildSLURL(baseURL, regionName string, anchor [3]float64) string {
	clean := strings.TrimSpace(regionName)
	if clean == "" {
		return ""
	}
	base := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if base == "" {
		base = "https://inrealm.cc"
	}
	q := url.Values{}
	q.Set("region", clean)
	q.Set("x", fmt.Sprintf("%.1f", anchor[0]))
	q.Set("y", fmt.Sprintf("%.1f", anchor[1]))
	q.Set("z", fmt.Sprintf("%.1f", anchor[2]))
	return base + "/?" + q.Encode()
}

func finite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }

func isUUID(s string) bool { return httpx.IsUUID(s) }

func newUUID() (string, error) { return httpx.NewUUID() }

func newToken() (string, []byte, error) {
	var b [32]byte
	if _, err := rand.Read(b[:]); err != nil { return "", nil, err }
	token := hex.EncodeToString(b[:])
	sum := sha256.Sum256([]byte(token))
	return token, sum[:], nil
}

func decode(w http.ResponseWriter, r *http.Request, v any, maxBytes int64) bool {
	return httpx.Decode(w, r, v, maxBytes)
}

func respond(w http.ResponseWriter, status int, v any) { httpx.Respond(w, status, v) }

func fail(w http.ResponseWriter, status int, msg string) { httpx.Fail(w, status, msg) }
