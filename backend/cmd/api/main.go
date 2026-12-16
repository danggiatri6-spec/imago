package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/danggiatri6-spec/imago/backend/internal/projects"
)

func main() {
	addr := env("IMAGO_HTTP_ADDR", ":8080")
	dsn := os.Getenv("IMAGO_DATABASE_URL")
	if dsn == "" { log.Fatal("IMAGO_DATABASE_URL is required") }

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil { log.Fatalf("create database pool: %v", err) }
	defer db.Close()

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte("{\"status\":\"ok\",\"service\":\"imago-api\"}"))
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		checkCtx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := db.Ping(checkCtx); err != nil { http.Error(w, "database unavailable", http.StatusServiceUnavailable); return }
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte("{\"status\":\"ready\"}"))
	})

	cookieSecure, err := strconv.ParseBool(env("IMAGO_COOKIE_SECURE", "true"))
	if err != nil { log.Fatal("IMAGO_COOKIE_SECURE must be true or false") }
	authService := &auth.Service{DB: db, CookieSecure: cookieSecure, SessionTTL: 30*24*time.Hour}
	authService.RegisterRoutes(mux)
	projectHandler := &projects.Handler{DB: db}
	projectHandler.RegisterRoutes(mux, authService.Require)

	server := &http.Server{Addr: addr, Handler: mux, ReadHeaderTimeout: 5*time.Second}
	go func() {
		log.Printf("Imago API listening on %s", addr)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) { log.Fatalf("http server: %v", err) }
	}()
	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil { log.Printf("shutdown: %v", err) }
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" { return value }
	return fallback
}
