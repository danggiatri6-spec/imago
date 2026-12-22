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


func TestCORSMiddlewareAllowsSLNonceHeader(t *testing.T) {
	handler := corsMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	req := httptest.NewRequest(http.MethodOptions, "/api/v1/inrealm/preview-sessions", nil)
	req.Header.Set("Origin", "https://app.example.com")
	req.Header.Set("Access-Control-Request-Method", "POST")
	req.Header.Set("Access-Control-Request-Headers", "content-type,x-inrealm-sl-nonce")
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusNoContent {
		t.Fatalf("expected 204 preflight, got %d", res.Code)
	}
	if !strings.Contains(strings.ToLower(res.Header().Get("Access-Control-Allow-Headers")), "x-inrealm-sl-nonce") {
		t.Fatalf("nonce header missing from CORS allow list: %q", res.Header().Get("Access-Control-Allow-Headers"))
	}
}

func TestParseTrustedProxyCIDRs(t *testing.T) {
	ranges, err := parseTrustedProxyCIDRs("10.0.0.0/8, 2001:db8::/32")
	if err != nil {
		t.Fatal(err)
	}
	if len(ranges) != 2 {
		t.Fatalf("got %d trusted ranges, want 2", len(ranges))
	}
	if _, err := parseTrustedProxyCIDRs("not-a-cidr"); err == nil {
		t.Fatal("expected invalid CIDR to fail startup parsing")
	}
	for _, unrestricted := range []string{"0.0.0.0/0", "::/0"} {
		if _, err := parseTrustedProxyCIDRs(unrestricted); err == nil {
			t.Errorf("expected unrestricted proxy range %q to be rejected", unrestricted)
		}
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

func TestCORSMiddlewareAllowsSameOriginAuthFormPosts(t *testing.T) {
	handler := corsMiddlewareWithAPIOrigin("https://inrealm.cc", "https://api.inrealm.cc", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusSeeOther)
	}))
	for _, path := range []string{"/api/auth/verify-email", "/api/auth/password-reset/confirm"} {
		req := httptest.NewRequest(http.MethodPost, path, nil)
		req.Header.Set("Origin", "https://api.inrealm.cc")
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != http.StatusSeeOther {
			t.Fatalf("%s: expected 303 for same-origin API form post, got %d", path, res.Code)
		}
	}
	// `Origin: null` (sent by some WebViews under Referrer-Policy: no-referrer)
	// must also be allowed on token-protected auth form POSTs.
	req := httptest.NewRequest(http.MethodPost, "/api/auth/verify-email", nil)
	req.Header.Set("Origin", "null")
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusSeeOther {
		t.Fatalf("expected 303 for Origin: null auth form post, got %d", res.Code)
	}
	// Evil origin on normal API endpoints must still be rejected.
	req2 := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	req2.Header.Set("Origin", "https://evil.example")
	res2 := httptest.NewRecorder()
	handler.ServeHTTP(res2, req2)
	if res2.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for evil origin on /api/auth/login, got %d", res2.Code)
	}
}
