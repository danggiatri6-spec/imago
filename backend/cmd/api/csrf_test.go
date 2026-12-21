package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCSRFMiddlewareRejectsCrossSiteMutation(t *testing.T) {
	called := false
	h := csrfMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		w.WriteHeader(http.StatusNoContent)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/projects", nil)
	req.Header.Set("Origin", "https://evil.example")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden || called {
		t.Fatalf("expected cross-site mutation blocked, got %d", rec.Code)
	}
}

func TestCSRFMiddlewareAllowsConfiguredOriginAndSafeRead(t *testing.T) {
	h := csrfMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	for _, method := range []string{http.MethodPost, http.MethodPatch, http.MethodDelete, http.MethodGet} {
		req := httptest.NewRequest(method, "/api/resource", nil)
		req.Header.Set("Origin", "https://app.example.com")
		req.Header.Set("Sec-Fetch-Site", "same-site")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusNoContent {
			t.Fatalf("%s: expected allowed, got %d", method, rec.Code)
		}
	}
}

// Two *.onrender.com services are different sites (onrender.com is a public
// suffix), so browsers send Sec-Fetch-Site: cross-site together with the exact
// web Origin. The exact Origin allow-list match must still be accepted.
func TestCSRFMiddlewareAllowsConfiguredOriginWhenBrowserSaysCrossSite(t *testing.T) {
	called := false
	h := csrfMiddleware("https://imago-web.onrender.com", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		w.WriteHeader(http.StatusNoContent)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	req.Header.Set("Origin", "https://imago-web.onrender.com")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent || !called {
		t.Fatalf("expected exact allow-listed origin allowed, got %d", rec.Code)
	}
}

func TestCSRFMiddlewareRejectsCrossSiteWithoutOrigin(t *testing.T) {
	h := csrfMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/resource", nil)
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected forbidden, got %d", rec.Code)
	}
}

func TestCSRFMiddlewareRejectsMutationWithoutOriginMetadata(t *testing.T) {
	h := csrfMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/resource", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected forbidden, got %d", rec.Code)
	}
}

func TestCSRFMiddlewareRejectsConfiguredOriginWhenAllowListMissing(t *testing.T) {
	h := csrfMiddleware("", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/resource", nil)
	req.Header.Set("Origin", "https://app.example.com")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected forbidden without allow-list, got %d", rec.Code)
	}
}

func TestCSRFMiddlewareAllowsTokenProtectedEndpointsWithoutOrigin(t *testing.T) {
	h := csrfMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	for _, path := range []string{"/api/auth/verify-email", "/api/admin/bootstrap"} {
		req := httptest.NewRequest(http.MethodPost, path, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusNoContent {
			t.Fatalf("%s: expected token-protected endpoint allowed, got %d", path, rec.Code)
		}
	}
}
func TestCSRFMiddlewareProtectsCookieAuthenticatedPreviewAndGuestPurchase(t *testing.T) {
	h := csrfMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	for _, path := range []string{"/api/v1/inrealm/preview-sessions", "/api/v1/inrealm/guest-purchase"} {
		req := httptest.NewRequest(http.MethodPost, path, nil)
		req.AddCookie(&http.Cookie{Name: "imago_session", Value: "session-token"})
		req.Header.Set("Origin", "https://evil.example")
		req.Header.Set("Sec-Fetch-Site", "cross-site")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("%s: cookie-authenticated cross-site request must be blocked, got %d", path, rec.Code)
		}
	}
}

func TestCSRFMiddlewareAllowsSignedSLViewerRequestWithoutCookie(t *testing.T) {
	called := false
	h := csrfMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		w.WriteHeader(http.StatusNoContent)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/v1/inrealm/preview-sessions", nil)
	req.Header.Set("X-InRealm-SL-Avatar-UUID", "11111111-1111-4111-8111-111111111111")
	req.Header.Set("X-InRealm-SL-Signature", "signature")
	req.Header.Set("Origin", "https://evil.example")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent || !called {
		t.Fatalf("signed non-cookie Viewer request should reach HMAC verification, got %d", rec.Code)
	}
}

func TestParseAllowUnverifiedSLHeaders(t *testing.T) {
	cases := []struct {
		name, environment, setting string
		want bool
		wantErr bool
	}{
		{name: "unset flag stays disabled", environment: "production", setting: "", want: false},
		{name: "false flag stays disabled", environment: "production", setting: "false", want: false},
		{name: "development can opt in", environment: "development", setting: "true", want: true},
		{name: "production cannot opt in", environment: "production", setting: "true", wantErr: true},
		{name: "missing environment cannot opt in", environment: "", setting: "true", wantErr: true},
		{name: "staging cannot opt in", environment: "staging", setting: "true", wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseAllowUnverifiedSLHeaders(tc.environment, tc.setting)
			if (err != nil) != tc.wantErr {
				t.Fatalf("parseAllowUnverifiedSLHeaders() error = %v, wantErr %v", err, tc.wantErr)
			}
			if err == nil && got != tc.want {
				t.Fatalf("parseAllowUnverifiedSLHeaders() = %v, want %v", got, tc.want)
			}
		})
	}
}
