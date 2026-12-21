package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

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

func TestUnverifiedSLHeadersAreDevelopmentOnly(t *testing.T) {
	cases := []struct {
		name string
		env string
		raw string
		want bool
		wantErr bool
	}{
		{name: "disabled by default", env: "production", raw: "", want: false},
		{name: "false remains disabled", env: "production", raw: "false", want: false},
		{name: "development opt-in", env: "development", raw: "true", want: true},
		{name: "production rejects bypass", env: "production", raw: "true", wantErr: true},
		{name: "staging rejects bypass", env: "staging", raw: "true", wantErr: true},
		{name: "unknown environment rejects bypass", env: "", raw: "true", wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseAllowUnverifiedSLHeaders(tc.env, tc.raw)
			if (err != nil) != tc.wantErr { t.Fatalf("error=%v wantErr=%v", err, tc.wantErr) }
			if err == nil && got != tc.want { t.Fatalf("got=%v want=%v", got, tc.want) }
		})
	}
}
