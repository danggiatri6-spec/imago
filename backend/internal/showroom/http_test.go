package showroom

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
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
