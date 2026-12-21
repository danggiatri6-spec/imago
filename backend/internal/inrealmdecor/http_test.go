package inrealmdecor

import "testing"

func TestValidateTransformAndClamp(t *testing.T) {
	if msg := validateTransform([3]float64{128, 96, 25}, [4]float64{0, 0, 0, 1}, [3]float64{1, 1, 1}); msg != "" {
		t.Fatalf("unexpected error: %s", msg)
	}
	if msg := validateTransform([3]float64{300, 96, 25}, [4]float64{0, 0, 0, 1}, [3]float64{1, 1, 1}); msg == "" {
		t.Fatalf("expected out of bounds X error")
	}
	if msg := validateTransform([3]float64{10, 10, 10}, [4]float64{0, 0, 0, 1}, [3]float64{0, 1, 1}); msg == "" {
		t.Fatalf("expected scale error for 0")
	}
	clamped := clampPosition([3]float64{256.4, -2, 5000})
	if clamped != [3]float64{256, 0, 4096} {
		t.Fatalf("unexpected clamped pos: %v", clamped)
	}
}

func TestSafeHTTPSURL(t *testing.T) {
	if !isSafeHTTPSURL("https://cdn.inrealm.cc/models/chair.glb", false) {
		t.Fatal("expected valid https URL to pass")
	}
	if !isSafeHTTPSURL("", true) || isSafeHTTPSURL("", false) {
		t.Fatal("allowEmpty check failed")
	}
	for _, bad := range []string{"javascript:alert(1)", "http://cdn.inrealm.cc/a.glb", "data:text/html,hi", "https://user:pass@cdn.inrealm.cc/a.glb"} {
		if isSafeHTTPSURL(bad, false) {
			t.Fatalf("expected unsafe URL %q to be rejected", bad)
		}
	}
}

func TestEscapeLikePattern(t *testing.T) {
	if got := escapeLikePattern(`100%_test\name`); got != `100\%\_test\\name` {
		t.Fatalf("unexpected escaped pattern: %q", got)
	}
}

func TestCanBuildOnParcelHonorsFlagsAndAccessLists(t *testing.T) {
	guest := actorIdentity{SLAvatarUUID: "11111111-1111-4111-8111-111111111111"}
	account := actorIdentity{UserID: "22222222-2222-4222-8222-222222222222"}
	admin := actorIdentity{Role: "admin"}
	cases := []struct {
		name string
		actor actorIdentity
		regionOwner, parcelOwner string
		manager, allowBuild, hasAllow, allowed, hasBan, banned bool
		want bool
	}{
		{name: "open parcel accepts guest", actor: guest, allowBuild: true, want: true},
		{name: "build disabled rejects guest", actor: guest, allowBuild: false, want: false},
		{name: "banned account rejected", actor: account, allowBuild: true, banned: true, want: false},
		{name: "allow-list rejects other account", actor: account, allowBuild: true, hasAllow: true, want: false},
		{name: "allow-list accepts listed account", actor: account, allowBuild: true, hasAllow: true, allowed: true, want: true},
		{name: "allow-list rejects unmapped guest", actor: guest, allowBuild: true, hasAllow: true, want: false},
		{name: "ban-list fails closed for unmapped guest", actor: guest, allowBuild: true, hasBan: true, want: false},
		{name: "ban-list permits non-banned registered account", actor: account, allowBuild: true, hasBan: true, want: true},
		{name: "parcel owner overrides build flag", actor: account, parcelOwner: account.UserID, allowBuild: false, want: true},
		{name: "region owner overrides ban", actor: account, regionOwner: account.UserID, banned: true, allowBuild: false, want: true},
		{name: "estate manager overrides build flag", actor: account, manager: true, allowBuild: false, want: true},
		{name: "admin overrides build flag", actor: admin, allowBuild: false, want: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := canBuildOnParcel(tc.actor, tc.regionOwner, tc.parcelOwner, tc.manager, tc.allowBuild, tc.hasAllow, tc.allowed, tc.hasBan, tc.banned)
			if got != tc.want { t.Fatalf("canBuildOnParcel() = %v, want %v", got, tc.want) }
		})
	}
}

func TestCanReadParcelInstancesEnforcesVisibilityAndAccessLists(t *testing.T) {
	guest := actorIdentity{SLAvatarUUID: "11111111-1111-4111-8111-111111111111"}
	account := actorIdentity{UserID: "22222222-2222-4222-8222-222222222222"}
	admin := actorIdentity{Role: "admin"}
	cases := []struct {
		name string
		actor actorIdentity
		regionOwner, parcelOwner string
		manager, published, publicEntry, hasAllow, allowed, hasBan, banned bool
		want bool
	}{
		{name: "published public parcel accepts guest", actor: guest, published: true, publicEntry: true, want: true},
		{name: "unpublished parcel hides from guest", actor: guest, publicEntry: true, want: false},
		{name: "private entry parcel hides from guest", actor: guest, published: true, want: false},
		{name: "allow-list rejects unmapped guest", actor: guest, published: true, publicEntry: true, hasAllow: true, want: false},
		{name: "ban-list rejects unmapped guest", actor: guest, published: true, publicEntry: true, hasBan: true, want: false},
		{name: "listed account can read", actor: account, published: true, publicEntry: true, hasAllow: true, allowed: true, want: true},
		{name: "unlisted account cannot read", actor: account, published: true, publicEntry: true, hasAllow: true, want: false},
		{name: "banned account cannot read", actor: account, published: true, publicEntry: true, hasBan: true, banned: true, want: false},
		{name: "region owner can read private parcel", actor: account, regionOwner: account.UserID, want: true},
		{name: "parcel owner can read unpublished parcel", actor: account, parcelOwner: account.UserID, want: true},
		{name: "estate manager can read private parcel", actor: account, manager: true, want: true},
		{name: "admin can read private parcel", actor: admin, want: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := canReadParcelInstances(tc.actor, tc.regionOwner, tc.parcelOwner, tc.manager, tc.published, tc.publicEntry, tc.hasAllow, tc.allowed, tc.hasBan, tc.banned)
			if got != tc.want { t.Fatalf("canReadParcelInstances() = %v, want %v", got, tc.want) }
		})
	}
}

func TestManualInventoryGrantIsAdminOnly(t *testing.T) {
	cases := []struct {
		name string
		actor actorIdentity
		want bool
	}{
		{name: "admin can manually grant", actor: actorIdentity{Role: "admin"}, want: true},
		{name: "creator cannot self grant", actor: actorIdentity{Role: "creator", UserID: "22222222-2222-4222-8222-222222222222"}, want: false},
		{name: "player cannot self grant", actor: actorIdentity{Role: "player", UserID: "33333333-3333-4333-8333-333333333333"}, want: false},
		{name: "verified SL identity is not a purchase receipt", actor: actorIdentity{SLAvatarUUID: "11111111-1111-4111-8111-111111111111", SLVerified: true}, want: false},
		{name: "unverified SL identity cannot self grant", actor: actorIdentity{SLAvatarUUID: "11111111-1111-4111-8111-111111111111"}, want: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := canManuallyGrantOwnedItem(tc.actor); got != tc.want {
				t.Fatalf("canManuallyGrantOwnedItem() = %v, want %v", got, tc.want)
			}
		})
	}
}
