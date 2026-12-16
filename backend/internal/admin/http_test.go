package admin

import (
	"testing"
	"time"
)

func TestEffectiveRoleUsesCurrentServerEntitlement(t *testing.T) {
	now := time.Date(2026, 12, 16, 0, 0, 0, 0, time.UTC)
	future := now.Add(time.Hour)
	past := now.Add(-time.Hour)
	cases := []struct { name, role, want string; trial, paid *time.Time }{
		{name:"admin remains admin", role:"admin", want:"admin"},
		{name:"player remains player", role:"player", want:"player", trial:&future},
		{name:"active trial grants creator", role:"creator", want:"creator", trial:&future},
		{name:"expired trial falls back to player", role:"creator", want:"player", trial:&past},
		{name:"active paid period grants creator", role:"creator", want:"creator", paid:&future},
		{name:"expired paid period falls back to player", role:"creator", want:"player", paid:&past},
	}
	for _, tc := range cases {
		t.Run(tc.name,func(t *testing.T) {
			if got:=effectiveRole(tc.role,tc.trial,tc.paid,now); got!=tc.want { t.Fatalf("effectiveRole()=%q want %q",got,tc.want) }
		})
	}
}

func TestRoleAssignmentDoesNotAllowAdminEscalation(t *testing.T) {
	for _, role := range []string{"admin","super_admin","owner","", "moderator"} {
		if canAssignRole(role) { t.Fatalf("role %q must not be assignable through user management",role) }
	}
	if !canAssignRole("creator") || !canAssignRole("player") { t.Fatal("Creator and Player must remain assignable") }
}
