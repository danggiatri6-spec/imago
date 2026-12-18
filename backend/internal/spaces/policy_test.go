package spaces

import (
	"strings"
	"testing"

	"github.com/danggiatri6-spec/imago/backend/internal/billing"
)

func TestValidSlug(t *testing.T) {
	for _, ok := range []string{"a", "vespera-glass-villa", "room-1024"} {
		if !validSlug(ok) {
			t.Fatalf("valid slug %q rejected", ok)
		}
	}
	for _, bad := range []string{"", "Vespera", "has space", "a--b", "-leading", "trailing-", "under_score", strings.Repeat("a", 81)} {
		if validSlug(bad) {
			t.Fatalf("invalid slug %q accepted", bad)
		}
	}
}

func TestValidNameCountsRunes(t *testing.T) {
	if !validName(strings.Repeat("展", 120)) {
		t.Fatal("120-character Chinese name must be accepted")
	}
	if validName(strings.Repeat("展", 121)) || validName("") {
		t.Fatal("empty or overlong name accepted")
	}
}

func TestCapacityAndOccupancyBounds(t *testing.T) {
	if validCapacity(0) || validCapacity(-1) || validCapacity(maxCapacityLI+1) {
		t.Fatal("invalid capacity accepted")
	}
	if !validCapacity(1) || !validCapacity(defaultCapacityLI) {
		t.Fatal("valid capacity rejected")
	}
	if validLiUsed(-1) || validLiUsed(maxLiUsed+1) {
		t.Fatal("invalid liUsed accepted")
	}
	if !validLiUsed(0) || !validLiUsed(3420) {
		t.Fatal("valid liUsed rejected")
	}
}

func TestSpaceStatusTransitions(t *testing.T) {
	cases := []struct {
		name, role, current, next string
		allowed                   bool
	}{
		{"creator publishes draft", "creator", "draft", "published", true},
		{"creator unpublishes", "creator", "published", "draft", true},
		{"creator cannot revive suspended", "creator", "suspended", "published", false},
		{"admin can restore suspended", "admin", "suspended", "published", true},
		{"nobody restores deletion pending", "admin", "deletion_pending", "published", false},
		{"same status no-op", "creator", "suspended", "suspended", true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := canTransitionSpaceStatus(c.role, c.current, c.next); got != c.allowed {
				t.Fatalf("got %v want %v", got, c.allowed)
			}
		})
	}
}

func TestSpacePermissions(t *testing.T) {
	if !canManageSpace("creator", "owner", "owner") || !canManageSpace("admin", "owner", "admin") {
		t.Fatal("owner/admin should manage")
	}
	if canManageSpace("creator", "owner", "other") || canManageSpace("player", "owner", "owner") {
		t.Fatal("non-owner/player must not manage")
	}
	if canViewSpace("creator", "owner", "owner", "deletion_pending") {
		t.Fatal("creator must not view deletion_pending space")
	}
	if canViewSpace("admin", "owner", "admin", "deletion_pending") != true {
		t.Fatal("admin must view all spaces")
	}
}

func TestIsUUID(t *testing.T) {
	if !isUUID("2f7d6a1e-3c4b-4a5d-9e8f-0a1b2c3d4e5f") {
		t.Fatal("valid UUID rejected")
	}
	if isUUID("not-a-uuid") || isUUID("") {
		t.Fatal("invalid UUID accepted")
	}
}

func TestBillingConfigFromEnvDefaultsAreUnpriced(t *testing.T) {
	for _, key := range []string{"IMAGO_BILLING_UNIT_PRICE_MICROS", "IMAGO_BILLING_UNIT_LI", "IMAGO_BILLING_FREE_ALLOWANCE_LI", "IMAGO_BILLING_CURRENCY", "IMAGO_BILLING_MODE"} {
		t.Setenv(key, "")
	}
	cfg, err := BillingConfigFromEnv()
	if err != nil {
		t.Fatalf("default billing config error: %v", err)
	}
	if cfg.UnitPriceMicros != 0 || cfg.UnitLI != 1000 || cfg.Mode != billing.ModeSettlement || cfg.Currency != "USD" {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}
}

func TestBillingConfigFromEnvReadsOverrides(t *testing.T) {
	t.Setenv("IMAGO_BILLING_UNIT_PRICE_MICROS", "500000")
	t.Setenv("IMAGO_BILLING_UNIT_LI", "1000")
	t.Setenv("IMAGO_BILLING_FREE_ALLOWANCE_LI", "500")
	t.Setenv("IMAGO_BILLING_CURRENCY", "eur")
	t.Setenv("IMAGO_BILLING_MODE", "peak")
	cfg, err := BillingConfigFromEnv()
	if err != nil {
		t.Fatalf("override billing config error: %v", err)
	}
	if cfg.UnitPriceMicros != 500000 || cfg.FreeAllowanceLI != 500 || cfg.Currency != "eur" || cfg.Mode != billing.ModePeak {
		t.Fatalf("unexpected override config: %+v", cfg)
	}
}

func TestBillingConfigFromEnvRejectsInvalidNumbers(t *testing.T) {
	t.Setenv("IMAGO_BILLING_UNIT_PRICE_MICROS", "abc")
	if _, err := BillingConfigFromEnv(); err == nil {
		t.Fatal("non-integer price must be rejected")
	}
}
