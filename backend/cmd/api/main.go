package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/danggiatri6-spec/imago/backend/internal/cleanup"
	"github.com/danggiatri6-spec/imago/backend/internal/admin"
	"github.com/danggiatri6-spec/imago/backend/internal/projects"
	"github.com/danggiatri6-spec/imago/backend/internal/shapes"
	"github.com/danggiatri6-spec/imago/backend/internal/skins"
	"github.com/danggiatri6-spec/imago/backend/internal/spaces"
	"github.com/danggiatri6-spec/imago/backend/internal/inventory"
	"github.com/danggiatri6-spec/imago/backend/internal/land"
	"github.com/danggiatri6-spec/imago/backend/internal/regions"
	"github.com/danggiatri6-spec/imago/backend/internal/inrealmpreview"
	"github.com/danggiatri6-spec/imago/backend/internal/inrealmdecor"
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
	allowUnverifiedSLHeaders, err := parseAllowUnverifiedSLHeaders(os.Getenv("IMAGO_ENV"), os.Getenv("IMAGO_ALLOW_UNVERIFIED_SL_HEADERS"))
	if err != nil { log.Fatal(err) }
	authService := &auth.Service{DB: db, CookieSecure: cookieSecure, CookieSameSite: sameSite, SessionTTL: 30*24*time.Hour, ResendAPIKey: os.Getenv("RESEND_API_KEY"), ResendFromEmail: os.Getenv("RESEND_FROM_EMAIL"), PublicAPIURL: os.Getenv("IMAGO_API_PUBLIC_URL"), PublicWebURL: os.Getenv("IMAGO_WEB_URL")}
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
	regionHandler := &regions.Handler{DB: db}
	regionHandler.RegisterRoutes(mux, authService.Require)
	landHandler := &land.Handler{DB: db}
	landHandler.RegisterRoutes(mux, authService.Require)
	adminHandler := &admin.Handler{DB: db, BootstrapToken: os.Getenv("IMAGO_ADMIN_BOOTSTRAP_TOKEN")}
	adminHandler.RegisterRoutes(mux, authService.Require)
	inrealmPreviewHandler := &inrealmpreview.Handler{DB: db, PublicShareURL: env("IMAGO_INREALM_SHARE_URL", "https://inrealm.cc"), ViewerSharedSecret: strings.TrimSpace(os.Getenv("IMAGO_INREALM_VIEWER_SECRET"))}
	inrealmPreviewHandler.RegisterRoutes(mux, authService.Require, authService.Optional)
	inrealmDecorHandler := &inrealmdecor.Handler{
		DB:                       db,
		ViewerSharedSecret:       strings.TrimSpace(os.Getenv("IMAGO_INREALM_VIEWER_SECRET")),
		AllowUnverifiedSLHeaders: allowUnverifiedSLHeaders,
	}
	inrealmDecorHandler.RegisterRoutes(mux, authService.Optional)

	cleanupWorker := cleanup.New(db)
	go cleanupWorker.Run(ctx)

	handler := http.Handler(mux)
	allowedOrigin := strings.TrimSpace(os.Getenv("IMAGO_ALLOWED_ORIGIN"))
	handler = csrfMiddleware(allowedOrigin, handler)
	if allowedOrigin != "" {
		handler = corsMiddleware(allowedOrigin, handler)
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


func parseAllowUnverifiedSLHeaders(environment, setting string) (bool, error) {
	enabled := strings.EqualFold(strings.TrimSpace(setting), "true")
	if !enabled {
		return false, nil
	}
	if !strings.EqualFold(strings.TrimSpace(environment), "development") {
		return false, errors.New("IMAGO_ALLOW_UNVERIFIED_SL_HEADERS=true is permitted only when IMAGO_ENV=development")
	}
	return true, nil
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" { return value }
	return fallback
}

func corsMiddleware(allowedOrigin string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			if origin != allowedOrigin {
				http.Error(w, "origin not allowed", http.StatusForbidden)
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", allowedOrigin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Imago-Bootstrap-Token, X-InRealm-SL-Avatar-UUID, X-InRealm-SL-Username, X-InRealm-SL-Timestamp, X-InRealm-SL-Signature")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
