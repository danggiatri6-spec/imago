package showroom

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
)

func TestPublicItemJSONDoesNotExposePrivateBillingOrStorageFields(t *testing.T) {
	payload, err := json.Marshal(PublicItem{
		ID: "item-1", Title: "Garden", Category: "nature",
		AvatarName: "Example Resident", InRealmUsername: "example.resident",
		ModelURL: "https://cdn.example.invalid/items/item-1/model.glb",
		ThumbURL: "https://cdn.example.invalid/items/item-1/thumb.webp",
		CreatedAt: time.Date(2026, 12, 27, 0, 0, 0, 0, time.UTC),
	})
	if err != nil {
		t.Fatalf("marshal public item: %v", err)
	}
	encoded := string(payload)
	for _, field := range []string{`"id"`, `"title"`, `"modelUrl"`, `"thumbUrl"`} {
		if !strings.Contains(encoded, field) {
			t.Errorf("public item is missing expected field %s: %s", field, encoded)
		}
	}
	for _, field := range []string{`"userId"`, `"r2ItemId"`, `"status"`, `"freeUntil"`, `"paidUntil"`, `"deleteAfter"`} {
		if strings.Contains(encoded, field) {
			t.Errorf("public item leaked private field %s: %s", field, encoded)
		}
	}
}

func TestCanManageShowroomRequiresCreatorOrAdmin(t *testing.T) {
	h := &Handler{}
	cases := []struct {
		name string
		user auth.User
		want bool
	}{
		{name: "player denied", user: auth.User{EffectiveRole: "player"}, want: false},
		{name: "creator allowed", user: auth.User{EffectiveRole: "creator"}, want: true},
		{name: "admin allowed", user: auth.User{EffectiveRole: "admin"}, want: true},
		{name: "account admin allowed", user: auth.User{AccountRole: "admin", EffectiveRole: "player"}, want: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := h.canManageShowroom(tc.user); got != tc.want {
				t.Fatalf("canManageShowroom() = %v, want %v", got, tc.want)
			}
		})
	}
}
