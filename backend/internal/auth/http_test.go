package auth

import (
	"strings"
	"testing"
)

func TestValidEmail(t *testing.T) {
	for _, ok := range []string{"user@example.com", "first.last+tag@sub.example.org"} {
		if !validEmail(ok) { t.Fatalf("valid email %q rejected", ok) }
	}
	for _, bad := range []string{"", "user@example.com ", "User <user@example.com>", "not-an-email", "a@b", strings.Repeat("a", 250) + "@example.com"} {
		if validEmail(bad) { t.Fatalf("invalid email %q accepted", bad) }
	}
}

func TestDummyPasswordHashIsComparableBcrypt(t *testing.T) {
	if len(dummyPasswordHash) == 0 { t.Fatal("dummy password hash is empty") }
	if dummyPasswordHash[0] != '$' { t.Fatalf("dummy password hash does not look like bcrypt: %q", string(dummyPasswordHash[:min(4, len(dummyPasswordHash))])) }
}
