package showroom

import (
	"encoding/json"
	"math"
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

func TestIsPublicHTTPSURL(t *testing.T) {
	cases := []struct {
		url  string
		want bool
	}{
		{url: "https://cdn.inrealm.cc/items/123/model.glb", want: true},
		{url: "https://assets.example.com/model.glb?version=2", want: true},
		{url: "http://cdn.inrealm.cc/model.glb", want: false},
		{url: "https://localhost/model.glb", want: false},
		{url: "https://127.0.0.1/model.glb", want: false},
		{url: "https://192.168.1.10/model.glb", want: false},
		{url: "https://storage.internal/model.glb", want: false},
		{url: "https://metadata/model.glb", want: false},
		{url: "https://user:pass@cdn.inrealm.cc/model.glb", want: false},
		{url: "/items/123/model.glb", want: false},
	}
	for _, tc := range cases {
		t.Run(tc.url, func(t *testing.T) {
			if got := isPublicHTTPSURL(tc.url); got != tc.want {
				t.Fatalf("isPublicHTTPSURL(%q) = %v, want %v", tc.url, got, tc.want)
			}
		})
	}
}

func TestValidSceneTransformBounds(t *testing.T) {
	valid := SceneObject{
		Position: [3]float64{20, 0, -20},
		Rotation: [3]float64{0, 1.2, 0},
		Scale: [3]float64{1, 1, 1},
	}
	if !validSceneTransform(valid) {
		t.Fatal("expected ordinary showroom transform to be valid")
	}
	cases := []struct {
		name string
		edit func(*SceneObject)
	}{
		{name: "position too large", edit: func(o *SceneObject) { o.Position[0] = 1001 }},
		{name: "rotation too large", edit: func(o *SceneObject) { o.Rotation[1] = 7 }},
		{name: "zero scale", edit: func(o *SceneObject) { o.Scale[2] = 0 }},
		{name: "infinite scale", edit: func(o *SceneObject) { o.Scale[0] = math.Inf(1) }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			object := valid
			tc.edit(&object)
			if validSceneTransform(object) {
				t.Fatal("expected invalid transform to be rejected")
			}
		})
	}
}
