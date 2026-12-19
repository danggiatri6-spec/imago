package auth

import (
	"net/http/httptest"
	"testing"
)

func TestMailConfigurationRequiresProviderAndPublicAPIURL(t *testing.T) {
	s := &Service{ResendAPIKey:"key", ResendFromEmail:"Imago <no-reply@example.com>"}
	if s.mailConfigured() { t.Fatal("mail configuration must require public API URL") }
	s.PublicAPIURL = "https://api.example.com"
	if !s.mailConfigured() { t.Fatal("complete mail configuration should be enabled") }
	s.ResendAPIKey = ""
	if s.mailConfigured() { t.Fatal("mail configuration must require provider key") }
}

func TestVerificationRedirectUsesConfiguredWebOrigin(t *testing.T) {
	s := &Service{PublicWebURL:"https://app.example.com/"}
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("GET", "https://api.example.com/api/auth/verify-email?token=not-a-real-token", nil)
	s.redirectVerification(rec, req, true)
	if rec.Code != 303 { t.Fatalf("expected redirect, got %d", rec.Code) }
	if got := rec.Header().Get("Location"); got != "https://app.example.com/?email_verified=1" {
		t.Fatalf("unexpected redirect target: %s", got)
	}
}
