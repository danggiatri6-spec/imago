package regions

import (
	"encoding/json"
	"testing"
)

func TestCovenantURLValidation(t *testing.T) {
	for _, value := range []string{"", "https://example.com/covenant", "http://localhost:8080/rules"} {
		if !validCovenantURL(value) { t.Fatalf("expected valid covenant URL %q", value) }
	}
	for _, value := range []string{"javascript:alert(1)", "file:///etc/passwd", "//example.com/path", "not a url"} {
		if validCovenantURL(value) { t.Fatalf("expected invalid covenant URL %q", value) }
	}
}

func TestTerrainLayerValidation(t *testing.T) {
	valid := json.RawMessage(`[{"texture":"grass"},{"texture":"sand"},{"texture":"rock"},{"texture":"snow"}]`)
	if !validTerrainLayers(valid) { t.Fatal("four terrain layer objects should be accepted") }
	for _, raw := range []json.RawMessage{
		json.RawMessage(`[]`),
		json.RawMessage(`[{}, {}, {}]`),
		json.RawMessage(`[{}, {}, {}, [], {}]`),
		json.RawMessage(`{"not":"an array"}`),
		json.RawMessage(`not-json`),
	} {
		if validTerrainLayers(raw) { t.Fatalf("expected invalid terrain layer payload %s", raw) }
	}
}

func TestTerrainHeightRangesMustBeJSONObject(t *testing.T) {
	if !validJSONObject(json.RawMessage(`{"low":0,"high":100}`)) { t.Fatal("valid JSON object should be accepted") }
	for _, raw := range []json.RawMessage{json.RawMessage(`[]`), json.RawMessage(`null`), json.RawMessage(`"text"`), json.RawMessage(`bad`)} {
		if validJSONObject(raw) { t.Fatalf("expected invalid JSON object %s", raw) }
	}
}

func TestUUIDValidation(t *testing.T) {
	if !isUUID("550e8400-e29b-41d4-a716-446655440000") || isUUID("not-a-uuid") {
		t.Fatal("UUID validation did not match expected values")
	}
}

func TestCanManageRegion(t *testing.T) {
	if !canManageRegion("admin", "owner", "admin-user", false) {
		t.Fatal("Admin should manage every region")
	}
	if !canManageRegion("creator", "owner", "owner", false) {
		t.Fatal("Space owner should manage their region")
	}
	if !canManageRegion("player", "owner", "manager", true) {
		t.Fatal("assigned Estate Manager should manage the region")
	}
	if canManageRegion("player", "owner", "visitor", false) {
		t.Fatal("unassigned Player must not manage a region")
	}
}
