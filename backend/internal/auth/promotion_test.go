package auth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestValidatePromotionReason(t *testing.T) {
	if _, ok := validatePromotionReason("  too short "); ok {
		t.Fatal("short promotion reason must be rejected")
	}
	reason, ok := validatePromotionReason("  I want to build a public gallery for my community  ")
	if !ok || reason != "I want to build a public gallery for my community" {
		t.Fatalf("expected trimmed valid reason, got %q ok=%v", reason, ok)
	}
	if _, ok := validatePromotionReason(strings.Repeat("a", 1001)); ok {
		t.Fatal("overlong promotion reason must be rejected")
	}
}

func TestCreatorRoleCannotBeSelfAssigned(t *testing.T) {
	if effective("player", nil, nil, timeNow()) != "player" {
		t.Fatal("public registration role must remain Player")
	}
}

func timeNow() time.Time { return time.Date(2026, 12, 23, 0, 0, 0, 0, time.UTC) }

func contextWithUser(u User) context.Context { return context.WithValue(context.Background(), contextKey{}, u) }

func TestSubmitCreatorRequestRejectsCreatorAccountBeforeDatabase(t *testing.T) {
	// No DB configured: non-player accounts must be rejected before touching storage.
	s := &Service{}
	req := httptest.NewRequest("POST", "/api/auth/creator-requests", strings.NewReader(`{"reason":"valid long enough reason"}`))
	res := httptest.NewRecorder()
	s.submitCreatorRequest(res, req.WithContext(contextWithUser(User{ID: "u1", AccountRole: "creator", EffectiveRole: "creator"})))
	if res.Code != http.StatusConflict {
		t.Fatalf("expected 409 for creator account, got %d", res.Code)
	}
}

func TestSubmitCreatorRequestRejectsShortReason(t *testing.T) {
	s := &Service{}
	req := httptest.NewRequest("POST", "/api/auth/creator-requests", strings.NewReader(`{"reason":"short"}`))
	res := httptest.NewRecorder()
	s.submitCreatorRequest(res, req.WithContext(contextWithUser(User{ID: "u1", AccountRole: "player", EffectiveRole: "player"})))
	if res.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for short reason, got %d", res.Code)
	}
}
