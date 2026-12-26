package main

import (
	"net/http"
	"strings"
)

// csrfMiddleware protects cookie-authenticated mutations using browser-generated
// Fetch Metadata plus an exact Origin allow-list. It intentionally does not
// infer client identity from proxy headers.
//
// A mutation whose Origin header is present must match one of the
// comma-separated IMAGO_ALLOWED_ORIGIN entries exactly. This also covers hosts
// where the web app and the API are separate sites rather than same-site
// siblings (for example two *.onrender.com services, because onrender.com is a
// public suffix). Browsers cannot forge the Origin header on cross-site
// requests, so an exact allow-list match remains a strong CSRF control.
func csrfMiddleware(allowedOrigin string, next http.Handler) http.Handler {
	allowedOrigins := parseAllowedOrigins(allowedOrigin)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/v1/inrealm/") && strings.TrimSpace(r.Header.Get("X-InRealm-SL-Avatar-UUID")) != "" {
			if _, err := r.Cookie("imago_session"); err != nil {
				// Non-cookie InRealm SL Viewer requests authenticated via SL Avatar UUID (+ HMAC).
				next.ServeHTTP(w, r)
				return
			}
		}
		if r.Method == http.MethodPost && r.URL.Path == "/api/showroom/provisioning/terminal-payment" {
			// Server-to-server call from the Second Life blue Showroom ATM (llHTTPRequest has no Origin).
			// Authenticated solely via X-Provisioning-Key (verified with constant-time compare).
			if _, err := r.Cookie("imago_session"); err != nil && strings.TrimSpace(r.Header.Get("X-Provisioning-Key")) != "" {
				next.ServeHTTP(w, r)
				return
			}
		}
		if r.Method == http.MethodPost && (r.URL.Path == "/api/auth/verify-email" || r.URL.Path == "/api/admin/bootstrap" || r.URL.Path == "/api/auth/password-reset/confirm") {
			// These endpoints are protected by one-time high-entropy tokens
			// (email verification / password reset / admin bootstrap token).
			// guest-purchase is intentionally NOT exempt: it accepts the Admin
			// session cookie, so it must pass the normal Origin/Fetch-Metadata checks.
			next.ServeHTTP(w, r)
			return
		}
		if r.Method == http.MethodPost && r.URL.Path == "/api/v1/inrealm/preview-sessions" {
			// The preview session endpoint is called by the InRealm SL Viewer,
			// which cannot send an Origin header. It is only exempt when the
			// request carries no session cookie and presents the signed viewer
			// headers (the handler verifies the HMAC). Anything else must pass
			// the normal Origin/Fetch-Metadata checks.
			if _, err := r.Cookie("imago_session"); err != nil {
				if strings.TrimSpace(r.Header.Get("X-InRealm-SL-Signature")) != "" &&
					strings.TrimSpace(r.Header.Get("X-InRealm-SL-Avatar-UUID")) != "" {
					next.ServeHTTP(w, r)
					return
				}
			}
		}
		switch r.Method {
		case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
		default:
			next.ServeHTTP(w, r)
			return
		}

		origin := strings.TrimSpace(r.Header.Get("Origin"))
		fetchSite := strings.TrimSpace(r.Header.Get("Sec-Fetch-Site"))
		if origin != "" {
			if len(allowedOrigins) == 0 || !originAllowed(allowedOrigins, origin) {
				http.Error(w, "origin not allowed", http.StatusForbidden)
				return
			}
			next.ServeHTTP(w, r)
			return
		}
		// No Origin header (for example older same-origin form submissions):
		// require Fetch Metadata that is not cross-site.
		if fetchSite == "" || strings.EqualFold(fetchSite, "cross-site") {
			http.Error(w, "origin metadata required", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}