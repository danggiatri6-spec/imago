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
	for _, path := range []string{"/api/auth/verify-email", "/api/admin/bootstrap", "/api/auth/password-reset/confirm"} {
		req := httptest.NewRequest(http.MethodPost, path, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusNoContent {
			t.Fatalf("%s: expected token-protected endpoint allowed, got %d", path, rec.Code)
		}
	}
}

func TestCSRFMiddlewareSupportsCommaSeparatedOrigins(t *testing.T) {
	const primary = "https://inrealm.cc"
	const backup = "https://imago-web.onrender.com"
	for _, origin := range []string{primary, backup} {
		called := false
		h := csrfMiddleware(primary+", "+backup, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			called = true
			w.WriteHeader(http.StatusNoContent)
		}))
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
		req.Header.Set("Origin", origin)
		req.Header.Set("Sec-Fetch-Site", "cross-site")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusNoContent || !called {
			t.Fatalf("%s: expected allow-listed origin accepted, got %d", origin, rec.Code)
		}
	}
	h := csrfMiddleware(primary+","+backup, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	req := httptest.NewRequest(http.MethodDelete, "/api/resource", nil)
	req.Header.Set("Origin", "https://evil.example")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected unlisted origin rejected, got %d", rec.Code)
	}
}

func TestCSRFMiddlewareRequiresOriginForGuestPurchase(t *testing.T) {
	h := csrfMiddleware("https://app.example.com", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	req := httptest.NewRequest(http.MethodPost, "/api/v1/inrealm/guest-purchase", nil)
	req.Header.Set("Origin", "https://evil.example")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected guest-purchase cross-site mutation blocked, got %d", rec.Code)
	}
}
