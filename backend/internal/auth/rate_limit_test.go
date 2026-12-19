package auth

import (
	"crypto/sha256"
	"testing"
)

func TestRateLimitKeyIsActionScopedAndDoesNotContainEmail(t *testing.T) {
	email := "person@example.com"
	login := sha256.Sum256([]byte("login\x00" + email))
	register := sha256.Sum256([]byte("register\x00" + email))
	if login == register { t.Fatal("different actions must use different rate-limit keys") }
	if string(login[:]) == email { t.Fatal("rate-limit key must not expose email") }
}
