package multiplayer

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestRoomIdentityIssueAndVerify(t *testing.T) {
	signer := newIdentitySigner("test-room-secret")
	now := time.Date(2026, 12, 23, 4, 0, 0, 0, time.UTC)
	userID := "11111111-1111-4111-8111-111111111111"
	token, expiresAt, err := signer.issue(userID, now)
	if err != nil {
		t.Fatal(err)
	}
	if !expiresAt.Equal(now.Add(roomTokenTTL)) {
		t.Fatalf("unexpected expiry: %v", expiresAt)
	}
	got, ok := signer.verify(token, now.Add(time.Minute))
	if !ok || got.UserID != userID {
		t.Fatalf("valid token rejected: %+v ok=%v", got, ok)
	}
	// Expired token must be rejected.
	if _, ok := signer.verify(token, expiresAt.Add(time.Second)); ok {
		t.Fatal("expired token accepted")
	}
	// Tampering with the payload or signature must be rejected.
	parts := strings.Split(token, ".")
	if _, ok := signer.verify(parts[0]+"x."+parts[1], now); ok {
		t.Fatal("tampered payload accepted")
	}
	sig := []byte(parts[1])
	if sig[len(sig)-1] == 'A' {
		sig[len(sig)-1] = 'B'
	} else {
		sig[len(sig)-1] = 'A'
	}
	if _, ok := signer.verify(parts[0]+"."+string(sig), now); ok {
		t.Fatal("tampered signature accepted")
	}
	// A token signed by a different secret must be rejected.
	other := newIdentitySigner("another-secret")
	otherToken, _, err := other.issue(userID, now)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := signer.verify(otherToken, now); ok {
		t.Fatal("foreign-signed token accepted")
	}
	// Invalid user ID must not be issuable.
	if _, _, err := signer.issue("not-a-uuid", now); err == nil {
		t.Fatal("invalid user id accepted")
	}
}

func TestGuestSessionIssuesSignedIdentity(t *testing.T) {
	h := &Handler{SessionSecret: "test-room-secret"}
	h.RegisterRoutes(http.NewServeMux())
	req := httptest.NewRequest(http.MethodPost, "/api/v1/rooms/guest-session", nil)
	req.RemoteAddr = "192.0.2.40:1234"
	rec := httptest.NewRecorder()
	h.guestSession(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("status = %d, want 201 (body %s)", rec.Code, rec.Body.String())
	}
	var payload struct {
		UserID    string `json:"userId"`
		Token     string `json:"token"`
		ExpiresAt string `json:"expiresAt"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if !validGuest(payload.UserID) || payload.Token == "" || payload.ExpiresAt == "" {
		t.Fatalf("unexpected guest session payload: %+v", payload)
	}
	identity, ok := h.identity.verify(payload.Token, time.Now())
	if !ok || identity.UserID != payload.UserID {
		t.Fatalf("issued token did not verify: %+v ok=%v", identity, ok)
	}
}

func TestRoomEndpointsRequireValidToken(t *testing.T) {
	h := &Handler{SessionSecret: "test-room-secret"}
	h.RegisterRoutes(http.NewServeMux())
	cases := []struct {
		method, path string
		fn           http.HandlerFunc
	}{
		{http.MethodGet, "/api/v1/rooms/town/stream", h.stream},
		{http.MethodPost, "/api/v1/rooms/town/sync", h.sync},
		{http.MethodPost, "/api/v1/rooms/town/messages", h.postMessage},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{}`))
		req.SetPathValue("room", "town")
		req.RemoteAddr = "192.0.2.41:1234"
		rec := httptest.NewRecorder()
		tc.fn(rec, req)
		if rec.Code != http.StatusUnauthorized || !strings.Contains(rec.Body.String(), "room session token") {
			t.Fatalf("%s %s without token: got %d %s, want 401", tc.method, tc.path, rec.Code, rec.Body.String())
		}
		// A forged token must also be rejected before any DB access.
		req2 := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{}`))
		req2.SetPathValue("room", "town")
		req2.RemoteAddr = "192.0.2.41:1234"
		req2.Header.Set(HeaderRoomToken, "forged.token")
		rec2 := httptest.NewRecorder()
		tc.fn(rec2, req2)
		if rec2.Code != http.StatusUnauthorized {
			t.Fatalf("%s %s with forged token: got %d, want 401", tc.method, tc.path, rec2.Code)
		}
	}
}

func TestAuthenticateRoomIdentityAcceptsHeaderAndQuery(t *testing.T) {
	h := &Handler{SessionSecret: "test-room-secret"}
	h.RegisterRoutes(http.NewServeMux())
	userID := "22222222-2222-4222-8222-222222222222"
	token, _, err := h.identity.issue(userID, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/rooms/town/sync", nil)
	req.Header.Set(HeaderRoomToken, token)
	if got, ok := h.authenticateRoomIdentity(httptest.NewRecorder(), req); !ok || got.UserID != userID {
		t.Fatalf("header token rejected: %+v ok=%v", got, ok)
	}
	req2 := httptest.NewRequest(http.MethodGet, "/api/v1/rooms/town/stream?"+QueryRoomToken+"="+token, nil)
	if got, ok := h.authenticateRoomIdentity(httptest.NewRecorder(), req2); !ok || got.UserID != userID {
		t.Fatalf("query token rejected: %+v ok=%v", got, ok)
	}
}

func TestKeyedLimiterIsPerKeyAndBounded(t *testing.T) {
	l := newKeyedLimiter(1, 1, 2)
	now := time.Now()
	if !l.allow("guest-a", now) || !l.allow("guest-b", now) || l.allow("guest-a", now) {
		t.Fatal("per-key limits did not isolate identities")
	}
	if l.allow("guest-c", now) {
		t.Fatal("bounded limiter accepted a third key")
	}
	if !l.allow("guest-a", now.Add(2*time.Second)) {
		t.Fatal("identity bucket did not refill")
	}
}

func TestClientIPIgnoresProxyHeadersUnlessTrusted(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/api/v1/rooms/guest-session", nil)
	req.RemoteAddr = "198.51.100.10:54321"
	req.Header.Set("CF-Connecting-IP", "203.0.113.9")
	req.Header.Set("X-Forwarded-For", "203.0.113.8, 198.51.100.10")
	if got := clientIP(req, false); got != "198.51.100.10" {
		t.Fatalf("untrusted proxy header used: %q", got)
	}
	if got := clientIP(req, true); got != "203.0.113.9" {
		t.Fatalf("trusted CF-Connecting-IP ignored: %q", got)
	}
	req.Header.Del("CF-Connecting-IP")
	if got := clientIP(req, true); got != "203.0.113.8" {
		t.Fatalf("trusted X-Forwarded-For ignored: %q", got)
	}
}

func TestStreamSlotLimitsPerIdentity(t *testing.T) {
	h := &Handler{}
	h.RegisterRoutes(http.NewServeMux())
	rec := httptest.NewRecorder()
	for i := 0; i < maxStreamsPerIdentity; i++ {
		if !h.acquireStreamSlot(rec, "user-1") {
			t.Fatalf("slot %d should be available", i)
		}
	}
	if h.acquireStreamSlot(httptest.NewRecorder(), "user-1") {
		t.Fatal("stream slot cap not enforced")
	}
	if !h.acquireStreamSlot(httptest.NewRecorder(), "user-2") {
		t.Fatal("another identity should have independent stream slots")
	}
	for i := 0; i < maxStreamsPerIdentity; i++ {
		h.releaseStreamSlot("user-1")
	}
	if h.streamConns["user-1"] != 0 {
		t.Fatal("stream slots not released")
	}
}
