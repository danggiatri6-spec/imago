package multiplayer

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	// HeaderRoomToken carries the signed guest/account room session token.
	HeaderRoomToken = "X-Imago-Room-Token"
	// QueryRoomToken is the fallback for EventSource, which cannot set headers.
	QueryRoomToken = "roomToken"
	roomTokenTTL   = 24 * time.Hour
)

// roomIdentity is the server-authoritative identity for room endpoints.
// UserID is always derived from a signed token, never from client JSON.
type roomIdentity struct {
	UserID    string
	ExpiresAt time.Time
}

type identitySigner struct{ secret []byte }

func newIdentitySigner(secret string) *identitySigner {
	if s := strings.TrimSpace(secret); s != "" {
		return &identitySigner{secret: []byte(s)}
	}
	// Ephemeral process key: guest tokens are unforgeable while the process
	// lives, but invalidate on restart. Production should set
	// IMAGO_ROOM_SESSION_SECRET so sessions survive deploys.
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic("multiplayer: crypto/rand unavailable for room session secret")
	}
	return &identitySigner{secret: b}
}

func (s *identitySigner) mac(payload string) string {
	m := hmac.New(sha256.New, s.secret)
	_, _ = m.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

func (s *identitySigner) issue(userID string, now time.Time) (string, time.Time, error) {
	userID = strings.ToLower(strings.TrimSpace(userID))
	if !validGuest(userID) {
		return "", time.Time{}, errors.New("invalid room identity")
	}
	expiresAt := now.UTC().Add(roomTokenTTL).Truncate(time.Second)
	payload := base64.RawURLEncoding.EncodeToString([]byte(userID + "|" + strconv.FormatInt(expiresAt.Unix(), 10)))
	return payload + "." + s.mac(payload), expiresAt, nil
}

func (s *identitySigner) verify(token string, now time.Time) (roomIdentity, bool) {
	parts := strings.Split(token, ".")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return roomIdentity{}, false
	}
	if !hmac.Equal([]byte(parts[1]), []byte(s.mac(parts[0]))) {
		return roomIdentity{}, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return roomIdentity{}, false
	}
	fields := strings.SplitN(string(raw), "|", 2)
	if len(fields) != 2 || !validGuest(fields[0]) {
		return roomIdentity{}, false
	}
	expiresUnix, err := parseUnixSeconds(fields[1])
	if err != nil {
		return roomIdentity{}, false
	}
	expiresAt := time.Unix(expiresUnix, 0).UTC()
	if !now.Before(expiresAt) || expiresAt.After(now.Add(roomTokenTTL+10*time.Minute)) {
		return roomIdentity{}, false
	}
	return roomIdentity{UserID: strings.ToLower(fields[0]), ExpiresAt: expiresAt}, true
}

func parseUnixSeconds(raw string) (int64, error) {
	if raw == "" || len(raw) > 20 {
		return 0, errors.New("invalid unix timestamp")
	}
	var v int64
	for i := 0; i < len(raw); i++ {
		c := raw[i]
		if c < '0' || c > '9' {
			return 0, errors.New("invalid unix timestamp")
		}
		v = v*10 + int64(c-'0')
	}
	return v, nil
}

func (h *Handler) authenticateRoomIdentity(w http.ResponseWriter, r *http.Request) (roomIdentity, bool) {
	token := strings.TrimSpace(r.Header.Get(HeaderRoomToken))
	if token == "" {
		token = strings.TrimSpace(r.URL.Query().Get(QueryRoomToken))
	}
	identity, ok := h.identity.verify(token, time.Now())
	if !ok {
		w.Header().Set("Cache-Control", "no-store")
		writeError(w, http.StatusUnauthorized, "valid room session token required")
		return roomIdentity{}, false
	}
	return identity, true
}
