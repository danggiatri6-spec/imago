package admin

import (
	"testing"
	"time"
	"net/http/httptest"
	"strings"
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

func TestBootstrapDisabledWithoutConfiguredSecret(t *testing.T) {
	h := &Handler{}
	req := httptest.NewRequest("POST", "/api/admin/bootstrap", strings.NewReader("{}"))
	res := httptest.NewRecorder()
	h.bootstrap(res, req)
	if res.Code != 404 { t.Fatalf("expected disabled bootstrap 404, got %d",res.Code) }
}

func TestBootstrapRejectsWrongSecretBeforeDatabaseAccess(t *testing.T) {
	h := &Handler{BootstrapToken:"expected-long-secret"}
	req := httptest.NewRequest("POST", "/api/admin/bootstrap", strings.NewReader("{}"))
	req.Header.Set("X-Imago-Bootstrap-Token","wrong")
	res := httptest.NewRecorder()
	h.bootstrap(res, req)
	if res.Code != 401 { t.Fatalf("expected unauthorized 401, got %d",res.Code) }
}

func TestAdminAccountsCannotBeModifiedThroughUserManagement(t *testing.T) {
	if canModifyAccount("admin") { t.Fatal("admin accounts must not be demoted or suspended through user management") }
	if !canModifyAccount("creator") || !canModifyAccount("player") { t.Fatal("creator and player accounts must remain manageable") }
}

func TestSuperAdminHierarchy(t *testing.T) {
	if canAssignRoleBy(false, "admin") { t.Fatal("regular admin must not assign admin role") }
	if !canAssignRoleBy(true, "admin") { t.Fatal("super admin must be able to assign admin role") }
	if canAssignRoleBy(true, "super_admin") { t.Fatal("super_admin role must not be assignable via API") }
	if !canModifyAccountBy(true, "admin", false) { t.Fatal("super admin must be able to modify regular admin") }
	if canModifyAccountBy(true, "admin", true) { t.Fatal("super admin accounts must remain protected") }
	if canModifyAccountBy(false, "admin", false) { t.Fatal("regular admin must not modify admin accounts") }
}

func TestCreatorPromotionDecisionRequiresRejectionNote(t *testing.T) {
	if _, ok := validateCreatorDecision(false, ""); ok {
		t.Fatal("rejection must include a review note")
	}
	if note, ok := validateCreatorDecision(true, ""); !ok || note != "" {
		t.Fatalf("approval without note should be allowed, got %q ok=%v", note, ok)
	}
	if _, ok := validateCreatorDecision(true, strings.Repeat("x", 501)); ok {
		t.Fatal("overlong review note must be rejected")
	}
}

func TestValidEmail(t *testing.T) {
	for _, ok := range []string{"user@example.com","first.last+tag@sub.example.org"} {
		if !validEmail(ok) { t.Fatalf("valid email %q rejected", ok) }
	}
	for _, bad := range []string{"", "user@example.com ", "User <user@example.com>", "not-an-email", "a@b", strings.Repeat("a", 250)+"@example.com"} {
		if validEmail(bad) { t.Fatalf("invalid email %q accepted", bad) }
	}
}

func TestIsUUID(t *testing.T) {
	if !isUUID("2f7d6a1e-3c4b-4a5d-9e8f-0a1b2c3d4e5f") { t.Fatal("valid UUID rejected") }
	for _, bad := range []string{"", "not-a-uuid", "2f7d6a1e-3c4b-4a5d-9e8f-0a1b2c3d4e5", "2f7d6a1e-3c4b-4a5d-9e8f-0a1b2c3d4e5g"} {
		if isUUID(bad) { t.Fatalf("invalid UUID %q accepted", bad) }
	}
}

func TestValidateEntitlementGrant(t *testing.T) {
	d30 := 30
	days, mode, msg := validateEntitlementGrant(&d30, "")
	if days != 30 || mode != "paid" || msg != "" { t.Fatalf("default grant = (%d,%q,%q)", days, mode, msg) }
	days, mode, msg = validateEntitlementGrant(&d30, "TRIAL")
	if days != 30 || mode != "trial" || msg != "" { t.Fatalf("trial grant = (%d,%q,%q)", days, mode, msg) }
	zero, tooMany := 0, 3661
	for _, tc := range []struct{ days *int; mode string }{{nil, "paid"}, {&zero, "paid"}, {&tooMany, "paid"}, {&d30, "forever"}} {
		if _, _, msg := validateEntitlementGrant(tc.days, tc.mode); msg == "" { t.Fatalf("invalid grant accepted: %+v", tc) }
	}
}
