package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSLHeaderPolicy(t *testing.T) {
	if ok, warn := slHeaderPolicy(false, false); !ok || warn != "" {
		t.Fatalf("disabled escape hatch should be silent: ok=%v warn=%q", ok, warn)
	}
	if ok, warn := slHeaderPolicy(false, true); !ok || warn != "" {
		t.Fatalf("disabled escape hatch should be silent on hosted: ok=%v warn=%q", ok, warn)
	}
	if ok, warn := slHeaderPolicy(true, true); ok || warn == "" || !strings.Contains(warn, "refused on hosted") {
		t.Fatalf("hosted deployment must refuse unverified SL headers: ok=%v warn=%q", ok, warn)
	}
	if ok, warn := slHeaderPolicy(true, false); !ok || !strings.Contains(warn, "development use only") {
		t.Fatalf("local escape hatch must warn: ok=%v warn=%q", ok, warn)
	}
}

func TestCORSMiddlewareAllowsConfiguredCredentialedOrigin(t *testing.T) {
	called := false
	handler := corsMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		called = true
		w.WriteHeader(http.StatusOK)
	}))
	req := httptest.NewRequest(http.MethodOptions, "/api/auth/login", nil)
	req.Header.Set("Origin", "https://app.example.com")
	req.Header.Set("Access-Control-Request-Method", "POST")
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)

	if res.Code != http.StatusNoContent {
		t.Fatalf("expected 204 preflight, got %d", res.Code)
	}
	if res.Header().Get("Access-Control-Allow-Origin") != "https://app.example.com" {
		t.Fatalf("unexpected allow-origin: %q", res.Header().Get("Access-Control-Allow-Origin"))
	}
	if res.Header().Get("Access-Control-Allow-Credentials") != "true" {
		t.Fatal("credentialed CORS was not enabled")
	}
	if called {
		t.Fatal("preflight must not reach the application handler")
	}
}

func TestCORSMiddlewareRejectsUnlistedOrigin(t *testing.T) {
	handler := corsMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	req.Header.Set("Origin", "https://attacker.example")
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unlisted origin, got %d", res.Code)
	}
}
