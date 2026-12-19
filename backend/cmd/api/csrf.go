package main

import (
	"net/http"
	"strings"
)

// csrfMiddleware protects cookie-authenticated mutations using browser-generated
// Fetch Metadata plus an exact Origin allow-list. It intentionally does not
// infer client identity from proxy headers.
func csrfMiddleware(allowedOrigin string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && r.URL.Path == "/api/auth/verify-email" {
			// This endpoint is protected by a one-time 256-bit email token, not a session cookie.
			next.ServeHTTP(w, r)
			return
		}
		switch r.Method {
		case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
		default:
			next.ServeHTTP(w, r)
			return
		}

		if strings.EqualFold(strings.TrimSpace(r.Header.Get("Sec-Fetch-Site")), "cross-site") {
			http.Error(w, "cross-site request rejected", http.StatusForbidden)
			return
		}
		if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" {
			if allowedOrigin == "" || origin != allowedOrigin {
				http.Error(w, "origin not allowed", http.StatusForbidden)
				return
			}
		} else if strings.TrimSpace(r.Header.Get("Sec-Fetch-Site")) == "" {
			http.Error(w, "origin metadata required", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}
