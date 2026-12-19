package auth

import (
	"net/http/httptest"
	"strings"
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

func TestVerificationPromptDoesNotConsumeTokenOnGET(t *testing.T) {
	s := &Service{}
	rec := httptest.NewRecorder()
	token := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	req := httptest.NewRequest("GET", "https://api.example.com/api/auth/verify-email?token="+token, nil)
	s.verificationPrompt(rec, req)
	if rec.Code != 200 { t.Fatalf("expected confirmation page, got %d", rec.Code) }
	if !strings.Contains(rec.Body.String(), token) || !strings.Contains(rec.Body.String(), "method=\"post\"") {
		t.Fatal("verification page must require explicit POST confirmation")
	}
	if rec.Header().Get("Referrer-Policy") != "no-referrer" { t.Fatal("verification page must suppress referrer") }
}

func TestMailConfigurationRequiresHTTPSPublicAPI(t *testing.T) {
	s := &Service{ResendAPIKey:"key", ResendFromEmail:"Imago <no-reply@example.com>", PublicAPIURL:"http://api.example.com"}
	if s.mailConfigured() { t.Fatal("verification links must use HTTPS") }
	s.PublicAPIURL = "https://api.example.com"
	if !s.mailConfigured() { t.Fatal("valid HTTPS API URL should be accepted") }
}

func TestSafeHTTPSBaseRejectsUnsafeURLForms(t *testing.T) {
	for _, value := range []string{"", "http://api.example.com", "https://user:pass@api.example.com", "https://api.example.com/?next=https://evil.example", "https://api.example.com/#fragment"} {
		if safeHTTPSBase(value) { t.Fatalf("unsafe URL accepted: %s", value) }
	}
}
