package platform

import (
	"testing"
	"time"
)

func TestEffectiveRole(t *testing.T) {
	now := time.Date(2026, 12, 16, 12, 0, 0, 0, time.UTC)
	future, past := now.Add(24*time.Hour), now.Add(-time.Second)
	tests := []struct { name string; role Role; ent Entitlement; want Role }{
		{"admin independent of subscription", RoleAdmin, Entitlement{}, RoleAdmin},
		{"player remains player", RolePlayer, Entitlement{TrialEndsAt:&future}, RolePlayer},
		{"active trial", RoleCreator, Entitlement{TrialEndsAt:&future}, RoleCreator},
		{"expired trial downgrades", RoleCreator, Entitlement{TrialEndsAt:&past}, RolePlayer},
		{"paid period keeps creator", RoleCreator, Entitlement{TrialEndsAt:&past, PaidUntil:&future}, RoleCreator},
		{"expired payment downgrades", RoleCreator, Entitlement{PaidUntil:&past}, RolePlayer},
	}
	for _, tt := range tests { t.Run(tt.name, func(t *testing.T) {
		if got := EffectiveRole(tt.role, tt.ent, now); got != tt.want { t.Fatalf("got %q, want %q", got, tt.want) }
	}) }
}

func TestCreatorProjectOwnership(t *testing.T) {
	if !CanEditProject(RoleCreator, "u1", "u1") { t.Fatal("owner should edit own project") }
	if CanEditProject(RoleCreator, "u1", "u2") { t.Fatal("creator must not edit another user's project") }
	if !CanEditProject(RoleAdmin, "u1", "u2") { t.Fatal("admin should manage all projects") }
	if CanCreateProject(RolePlayer) { t.Fatal("player must not create projects") }
}
