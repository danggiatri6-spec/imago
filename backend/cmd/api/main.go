package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/danggiatri6-spec/imago/backend/internal/admin"
	"github.com/danggiatri6-spec/imago/backend/internal/projects"
	"github.com/danggiatri6-spec/imago/backend/internal/shapes"
	"github.com/danggiatri6-spec/imago/backend/internal/skins"
	"github.com/danggiatri6-spec/imago/backend/internal/spaces"
	"github.com/danggiatri6-spec/imago/backend/internal/inventory"
	"github.com/danggiatri6-spec/imago/backend/internal/land"
	"github.com/danggiatri6-spec/imago/backend/internal/regions"
	"github.com/danggiatri6-spec/imago/backend/internal/inrealmpreview"
	"github.com/danggiatri6-spec/imago/backend/internal/slauth"
	"github.com/danggiatri6-spec/imago/backend/internal/inrealmdecor"
	"github.com/danggiatri6-spec/imago/backend/internal/multiplayer"
	"github.com/danggiatri6-spec/imago/backend/internal/catalog"
	"github.com/danggiatri6-spec/imago/backend/internal/uploads"
	"github.com/danggiatri6-spec/imago/backend/internal/showroom"
)

func main() {
	addr := env("IMAGO_HTTP_ADDR", ":"+env("PORT", "8080"))
	dsn := os.Getenv("IMAGO_DATABASE_URL")
	if dsn == "" { log.Fatal("IMAGO_DATABASE_URL is required") }

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil { log.Fatalf("create database pool: %v", err) }
	defer db.Close()

	// Ensure homestead, promotion and SL Showroom creator identity schema exist on startup (idempotent 0030/0032).
	{
		migCtx, migCancel := context.WithTimeout(ctx, 20*time.Second)
		if _, err := db.Exec(migCtx, `
			CREATE TABLE IF NOT EXISTS imago_user_homesteads (
				user_id UUID PRIMARY KEY REFERENCES imago_users(id) ON DELETE CASCADE,
				space_id UUID NOT NULL UNIQUE REFERENCES imago_spaces(id) ON DELETE CASCADE,
				parcel_id UUID REFERENCES imago_land_parcels(id) ON DELETE SET NULL,
				created_at TIMESTAMPTZ NOT NULL DEFAULT now()
			);
			CREATE TABLE IF NOT EXISTS imago_creator_promotion_requests (
				id UUID PRIMARY KEY,
				user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
				reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 10 AND 1000),
				status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
				reviewed_by UUID REFERENCES imago_users(id) ON DELETE SET NULL,
				review_note TEXT NOT NULL DEFAULT '' CHECK (char_length(review_note) <= 500),
				created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
				reviewed_at TIMESTAMPTZ
			);
			CREATE UNIQUE INDEX IF NOT EXISTS imago_creator_promotion_one_pending_idx
				ON imago_creator_promotion_requests(user_id) WHERE status = 'pending';
			CREATE INDEX IF NOT EXISTS imago_creator_promotion_status_idx
				ON imago_creator_promotion_requests(status, created_at DESC);
			ALTER TABLE imago_users ADD COLUMN IF NOT EXISTS avatar_name TEXT NOT NULL DEFAULT '';
			ALTER TABLE imago_users ADD COLUMN IF NOT EXISTS inrealm_username TEXT NOT NULL DEFAULT '';
			ALTER TABLE imago_users ADD COLUMN IF NOT EXISTS balance_l INTEGER NOT NULL DEFAULT 0;
			CREATE UNIQUE INDEX IF NOT EXISTS imago_users_inrealm_username_unique
				ON imago_users (lower(inrealm_username))
				WHERE inrealm_username <> '';
			CREATE TABLE IF NOT EXISTS imago_showroom_settings (
				id INTEGER PRIMARY KEY CHECK (id = 1),
				free_days INTEGER NOT NULL DEFAULT 14 CHECK (free_days >= 0 AND free_days <= 365),
				weekly_fee_l INTEGER NOT NULL DEFAULT 5 CHECK (weekly_fee_l >= 0 AND weekly_fee_l <= 100000),
				grace_days INTEGER NOT NULL DEFAULT 14 CHECK (grace_days >= 0 AND grace_days <= 365),
				updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
			);
			INSERT INTO imago_showroom_settings (id, free_days, weekly_fee_l, grace_days)
			VALUES (1, 14, 5, 14)
			ON CONFLICT (id) DO NOTHING;
			CREATE TABLE IF NOT EXISTS imago_showroom_items (
				id TEXT PRIMARY KEY,
				user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
				title TEXT NOT NULL,
				category TEXT NOT NULL CHECK (category IN ('fashion', 'nature', 'home')),
				avatar_name TEXT NOT NULL DEFAULT '',
				inrealm_username TEXT NOT NULL DEFAULT '',
				model_url TEXT NOT NULL,
				r2_item_id TEXT NOT NULL DEFAULT '',
				marketplace_url TEXT NOT NULL DEFAULT '',
				mannequin TEXT NOT NULL DEFAULT 'none',
				fashion_slot TEXT NOT NULL DEFAULT '',
				skybox_mode BOOLEAN NOT NULL DEFAULT FALSE,
				status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'grace', 'deleted')),
				free_until TIMESTAMPTZ NOT NULL,
				paid_until TIMESTAMPTZ,
				delete_after TIMESTAMPTZ,
				created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
				updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
			);
			CREATE INDEX IF NOT EXISTS imago_showroom_items_user_idx ON imago_showroom_items(user_id, created_at DESC);
			CREATE INDEX IF NOT EXISTS imago_showroom_items_expiry_idx ON imago_showroom_items(status, delete_after);
			ALTER TABLE imago_showroom_items ADD COLUMN IF NOT EXISTS thumb_url TEXT NOT NULL DEFAULT '';
			CREATE TABLE IF NOT EXISTS imago_showroom_scenes (
				user_id UUID PRIMARY KEY REFERENCES imago_users(id) ON DELETE CASCADE,
				scene_json JSONB NOT NULL DEFAULT '{"objects":[]}'::jsonb,
				updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
			);
			CREATE TABLE IF NOT EXISTS imago_showroom_payments (
				external_tx_id TEXT PRIMARY KEY,
				user_id UUID NOT NULL REFERENCES imago_users(id) ON DELETE CASCADE,
				avatar_name TEXT NOT NULL DEFAULT '',
				avatar_uuid TEXT NOT NULL DEFAULT '',
				amount_l INTEGER NOT NULL CHECK (amount_l > 0),
				plan TEXT NOT NULL DEFAULT 'showroom_topup',
				created_at TIMESTAMPTZ NOT NULL DEFAULT now()
			);
		`); err != nil {
			log.Printf("startup migration 0030/0032 warning: %v", err)
		} else {
			log.Printf("startup migration 0030/0032 ensured")
		}
		for _, superEmail := range splitCSV(os.Getenv("IMAGO_SUPER_ADMIN_EMAIL"), "") {
			if _, err := db.Exec(migCtx, `UPDATE imago_users SET account_role='admin', updated_at=now() WHERE lower(email)=$1 AND account_role <> 'admin'`, superEmail); err != nil {
				log.Printf("ensure super admin role warning: %v", err)
			}
		}
		migCancel()
	}

	mux := http.NewServeMux()
	health := func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte("{\"status\":\"ok\",\"service\":\"imago-api\"}"))
	}
	mux.HandleFunc("GET /healthz", health)
	mux.HandleFunc("GET /health", health)
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		checkCtx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := db.Ping(checkCtx); err != nil { http.Error(w, "database unavailable", http.StatusServiceUnavailable); return }
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte("{\"status\":\"ready\"}"))
	})

	cookieSecure, err := strconv.ParseBool(env("IMAGO_COOKIE_SECURE", "true"))
	if err != nil { log.Fatal("IMAGO_COOKIE_SECURE must be true or false") }
	sameSite := http.SameSiteLaxMode
	switch strings.ToLower(strings.TrimSpace(env("IMAGO_COOKIE_SAME_SITE", "Lax"))) {
	case "lax": sameSite = http.SameSiteLaxMode
	case "strict": sameSite = http.SameSiteStrictMode
	case "none": sameSite = http.SameSiteNoneMode
	default: log.Fatal("IMAGO_COOKIE_SAME_SITE must be Lax, Strict, or None")
	}
	if sameSite == http.SameSiteNoneMode && !cookieSecure { log.Fatal("SameSite=None requires IMAGO_COOKIE_SECURE=true") }
	authService := &auth.Service{DB: db, CookieSecure: cookieSecure, CookieSameSite: sameSite, SessionTTL: 30*24*time.Hour, ResendAPIKey: os.Getenv("RESEND_API_KEY"), ResendFromEmail: os.Getenv("RESEND_FROM_EMAIL"), PublicAPIURL: os.Getenv("IMAGO_API_PUBLIC_URL"), PublicWebURL: os.Getenv("IMAGO_WEB_URL"), InRealmBridgeSecret: strings.TrimSpace(os.Getenv("IMAGO_INREALM_BRIDGE_SECRET"))}
	authService.RegisterRoutes(mux)
	projectHandler := &projects.Handler{DB: db}
	projectHandler.RegisterRoutes(mux, authService.Require)
	shapeHandler := shapes.NewHandler(db)
	shapeHandler.RegisterRoutes(mux, authService.Require)
	skinHandler := skins.NewHandler(db)
	skinHandler.RegisterRoutes(mux, authService.Require)
	spaceHandler, err := spaces.NewHandler(db)
	if err != nil { log.Fatalf("billing configuration: %v", err) }
	spaceHandler.RegisterRoutes(mux, authService.Require)
	inventoryHandler := &inventory.Handler{DB: db}
	inventoryHandler.RegisterRoutes(mux, authService.Require)
	inventoryHandler.RegisterUnifiedRoutes(mux, authService.Require)
	inventoryHandler.RegisterUnifiedItemRoutes(mux, authService.Require)
	regionHandler := &regions.Handler{DB: db}
	regionHandler.RegisterRoutes(mux, authService.Require)
	landHandler := &land.Handler{DB: db}
	landHandler.RegisterRoutes(mux, authService.Require)
	adminHandler := &admin.Handler{
		DB:               db,
		BootstrapToken:   os.Getenv("IMAGO_ADMIN_BOOTSTRAP_TOKEN"),
		SuperAdminEmails: splitCSV(os.Getenv("IMAGO_SUPER_ADMIN_EMAIL"), ""),
	}
	adminHandler.RegisterRoutes(mux, authService.Require)
	trustedProxyCIDRs, err := parseTrustedProxyCIDRs(os.Getenv("IMAGO_TRUSTED_PROXY_CIDRS"))
	if err != nil {
		log.Fatalf("invalid IMAGO_TRUSTED_PROXY_CIDRS: %v", err)
	}
	trustCloudflareClientIP, err := strconv.ParseBool(env("IMAGO_TRUST_CF_CONNECTING_IP", "false"))
	if err != nil {
		log.Fatal("IMAGO_TRUST_CF_CONNECTING_IP must be true or false")
	}
	isRender := strings.EqualFold(strings.TrimSpace(os.Getenv("RENDER")), "true")
	if isRender && !trustCloudflareClientIP && len(trustedProxyCIDRs) == 0 {
		log.Printf("WARN: preview rate limiting uses the direct TCP peer address. For public Render ingress, set IMAGO_TRUST_CF_CONNECTING_IP=true only if this API is not reachable by untrusted private-network callers; otherwise configure verified IMAGO_TRUSTED_PROXY_CIDRS.")
	}
	if isRender && trustCloudflareClientIP {
		log.Printf("INFO: preview rate limiting trusts CF-Connecting-IP; ensure this API is reached only through Render's public Cloudflare ingress, not by untrusted private-network callers.")
	}
	viewerSecret := strings.TrimSpace(os.Getenv("IMAGO_INREALM_VIEWER_SECRET"))
	requireSLNonce := !strings.EqualFold(strings.TrimSpace(os.Getenv("IMAGO_INREALM_REQUIRE_SL_NONCE")), "false")
	allowUnverifiedSLHeaders := strings.EqualFold(strings.TrimSpace(os.Getenv("IMAGO_ALLOW_UNVERIFIED_SL_HEADERS")), "true")
	allowed, warn := slHeaderPolicy(allowUnverifiedSLHeaders, strings.EqualFold(strings.TrimSpace(os.Getenv("RENDER")), "true"))
	if warn != "" {
		if !allowed {
			log.Fatal(warn)
		}
		log.Printf("WARN: %s", warn)
	}
	nonceStore := slauth.DBNonceStore{DB: db}
	inrealmPreviewHandler := &inrealmpreview.Handler{
		DB:                        db,
		PublicShareURL:            env("IMAGO_INREALM_SHARE_URL", "https://inrealm.cc"),
		ViewerSharedSecret:        viewerSecret,
		AllowUnverifiedSLHeaders:  allowUnverifiedSLHeaders,
		RequireSLNonce:            requireSLNonce,
		NonceStore:                nonceStore,
		MaxActiveSessionsPerSpace: envInt("IMAGO_INREALM_PREVIEW_MAX_ACTIVE", 200),
		RateLimitPerMinute:        envInt("IMAGO_INREALM_PREVIEW_RATE_PER_MINUTE", 30),
		TrustedProxyCIDRs:          trustedProxyCIDRs,
		TrustCloudflareClientIP:    trustCloudflareClientIP,
	}
	inrealmPreviewHandler.RegisterRoutes(mux, authService.Require)
	inrealmDecorHandler := &inrealmdecor.Handler{
		DB:                       db,
		ViewerSharedSecret:       viewerSecret,
		AllowUnverifiedSLHeaders: allowUnverifiedSLHeaders,
		AllowedAssetHosts:        splitCSV(os.Getenv("IMAGO_INREALM_ASSET_HOSTS"), "cdn.inrealm.cc"),
		RequireSLNonce:           requireSLNonce,
		NonceStore:               nonceStore,
	}
	inrealmDecorHandler.RegisterRoutes(mux, authService.Optional)
	uploadHandler := &uploads.Handler{Secret: strings.TrimSpace(os.Getenv("IMAGO_UPLOAD_PRESIGN_SECRET"))}
	uploadHandler.RegisterRoutes(mux, authService.Require)

	showroomHandler := &showroom.Handler{
		DB:               db,
		SuperAdminEmails: splitCSV(os.Getenv("IMAGO_SUPER_ADMIN_EMAIL"), ""),
		ProvisioningKey:  firstNonEmpty(os.Getenv("IMAGO_SHOWROOM_PROVISIONING_KEY"), os.Getenv("INREALM_PROVISIONING_KEY")),
	}
	showroomHandler.RegisterRoutes(mux, authService.Require)
	showroomHandler.StartCleanupWorker(ctx)

	multiplayerHandler := &multiplayer.Handler{
		DB:                db,
		SessionSecret:     os.Getenv("IMAGO_ROOM_SESSION_SECRET"),
		TrustProxyHeaders: strings.EqualFold(strings.TrimSpace(os.Getenv("IMAGO_TRUST_PROXY_HEADERS")), "true"),
	}
	multiplayerHandler.RegisterRoutes(mux)

	catalogHandler := &catalog.Handler{DB: db}
	catalogHandler.RegisterRoutes(mux, authService.Require)

	handler := http.Handler(mux)
	allowedOrigin := strings.TrimSpace(os.Getenv("IMAGO_ALLOWED_ORIGIN"))
	publicAPIURL := strings.TrimSpace(os.Getenv("IMAGO_API_PUBLIC_URL"))
	handler = csrfMiddleware(allowedOrigin, handler)
	if len(parseAllowedOrigins(allowedOrigin)) > 0 {
		handler = corsMiddlewareWithAPIOrigin(allowedOrigin, publicAPIURL, handler)
	}
	server := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       5 * time.Minute,
		WriteTimeout:      5 * time.Minute,
		IdleTimeout:       2 * time.Minute,
	}
	go func() {
		log.Printf("Imago API listening on %s", addr)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) { log.Fatalf("http server: %v", err) }
	}()
	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil { log.Printf("shutdown: %v", err) }
}


func parseTrustedProxyCIDRs(raw string) ([]*net.IPNet, error) {
	var ranges []*net.IPNet
	for _, item := range strings.Split(raw, ",") {
		value := strings.TrimSpace(item)
		if value == "" {
			continue
		}
		_, cidr, err := net.ParseCIDR(value)
		if err != nil {
			return nil, fmt.Errorf("parse %q: %w", value, err)
		}
		prefix, _ := cidr.Mask.Size()
		if prefix == 0 {
			return nil, fmt.Errorf("parse %q: unrestricted /0 proxy ranges are not allowed", value)
		}
		ranges = append(ranges, cidr)
	}
	return ranges, nil
}

func splitCSV(raw, fallback string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.ToLower(strings.TrimSpace(part)); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	if len(out) == 0 && fallback != "" {
		out = append(out, fallback)
	}
	return out
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" { return value }
	return fallback
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

// parseAllowedOrigins splits the comma-separated IMAGO_ALLOWED_ORIGIN value.
// Entries are trimmed of whitespace and a trailing slash; empty entries and
// duplicates are dropped. Values are otherwise kept verbatim so the CORS
// response can echo exactly the origin the browser sent.
func parseAllowedOrigins(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	seen := make(map[string]bool, len(parts))
	for _, part := range parts {
		origin := strings.TrimRight(strings.TrimSpace(part), "/")
		if origin == "" || seen[origin] {
			continue
		}
		seen[origin] = true
		out = append(out, origin)
	}
	return out
}

// originAllowed performs the exact, case-sensitive Origin comparison used by
// both the CORS and CSRF layers. Browsers cannot forge Origin on cross-site
// requests, so an exact allow-list match stays a strong CSRF control.
func originAllowed(allowed []string, origin string) bool {
	for _, candidate := range allowed {
		if origin == candidate {
			return true
		}
	}
	return false
}

func corsMiddleware(allowedOrigin string, next http.Handler) http.Handler {
	return corsMiddlewareWithAPIOrigin(allowedOrigin, "", next)
}

func corsMiddlewareWithAPIOrigin(allowedOrigin, publicAPIURL string, next http.Handler) http.Handler {
	allowedOrigins := parseAllowedOrigins(allowedOrigin)
	publicAPIOrigin := strings.TrimRight(strings.TrimSpace(publicAPIURL), "/")
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := strings.TrimSpace(r.Header.Get("Origin"))
		if origin != "" {
			if isSameOriginAuthFormPost(r, origin, publicAPIOrigin) {
				next.ServeHTTP(w, r)
				return
			}
			if !originAllowed(allowedOrigins, origin) {
				http.Error(w, "origin not allowed", http.StatusForbidden)
				return
			}
			// Echo the matched origin rather than the first configured value
			// when IMAGO_ALLOWED_ORIGIN contains several origins.
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Imago-Bootstrap-Token, X-Imago-Room-Token, X-InRealm-SL-Avatar-UUID, X-InRealm-SL-Username, X-InRealm-SL-Timestamp, X-InRealm-SL-Nonce, X-InRealm-SL-Signature")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// isSameOriginAuthFormPost reports whether a token-protected HTML form POST may
// bypass the exact Origin allow-list. Only the API's own origin qualifies;
// `Origin: null` is accepted because some mobile browsers / WebViews send it
// under Referrer-Policy: no-referrer, where the one-time 256-bit token is the
// sole CSRF control. All other origins must pass the normal allow-list check.
func isSameOriginAuthFormPost(r *http.Request, origin, publicAPIOrigin string) bool {
	if r.Method != http.MethodPost {
		return false
	}
	if r.URL.Path != "/api/auth/verify-email" && r.URL.Path != "/api/auth/password-reset/confirm" {
		return false
	}
	if origin == "" || origin == "null" {
		return true
	}
	return publicAPIOrigin != "" && origin == publicAPIOrigin
}

// slHeaderPolicy decides whether the development-only escape hatch that skips
// InRealm SL Viewer signature verification may be used. Hosted deployments
// (Render sets RENDER=true) are refused outright; everywhere else the caller
// gets a message to log as a warning.
func slHeaderPolicy(allowUnverified, hosted bool) (allowed bool, warning string) {
	if !allowUnverified {
		return true, ""
	}
	if hosted {
		return false, "IMAGO_ALLOW_UNVERIFIED_SL_HEADERS=true is refused on hosted deployments (RENDER=true); configure IMAGO_INREALM_VIEWER_SECRET instead"
	}
	return true, "IMAGO_ALLOW_UNVERIFIED_SL_HEADERS=true disables InRealm SL Viewer signature verification; development use only"
}

func envInt(key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value <= 0 {
		return fallback
	}
	return value
}
