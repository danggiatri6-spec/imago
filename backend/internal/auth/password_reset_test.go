package auth

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestValidResetToken(t *testing.T) {
	good := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	if !validResetToken(good) {
		t.Fatal("expected 64-char hex token to be valid")
	}
	for _, bad := range []string{"", "short", strings.Repeat("z", 64), good + "00"} {
		if validResetToken(bad) {
			t.Fatalf("expected token rejected: %q", bad)
		}
	}
}

func TestPasswordResetPromptRequiresPostWithToken(t *testing.T) {
	s := &Service{}
	rec := httptest.NewRecorder()
	token := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	req := httptest.NewRequest("GET", "https://api.example.com/api/auth/password-reset/reset?token="+token, nil)
	s.passwordResetPrompt(rec, req)
	if rec.Code != 200 {
		t.Fatalf("expected confirmation page, got %d", rec.Code)
	}
	body := rec.Body.String()
	if !strings.Contains(body, token) || !strings.Contains(body, "method=\"post\"") {
		t.Fatal("reset page must require explicit POST confirmation")
	}
	if rec.Header().Get("Referrer-Policy") != "no-referrer" {
		t.Fatal("reset page must suppress referrer")
	}
}
