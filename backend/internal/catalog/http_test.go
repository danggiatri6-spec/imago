package catalog

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestCreatorHandleNeverExposesEmail(t *testing.T) {
	cases := []struct{ name, display, id, want string }{
		{"normal", "Anna Lee", "11111111-1111-4111-8111-111111111111", "anna.lee"},
		{"punctuation", "  A+B  Studio!  ", "11111111-1111-4111-8111-111111111111", "a.b.studio"},
		{"empty", "", "abcdef12-1111-4111-8111-111111111111", "creator-abcdef12"},
		{"unicode only", "艺术家", "abcdef12-1111-4111-8111-111111111111", "creator-abcdef12"},
	}
	for _, tc := range cases {
		if got := creatorHandle(tc.display, tc.id); got != tc.want {
			t.Fatalf("%s: creatorHandle(%q) = %q, want %q", tc.name, tc.display, got, tc.want)
		}
	}
}

func TestPageCursorRoundTrip(t *testing.T) {
	ts := time.Date(2026, 12, 20, 10, 11, 12, 123456789, time.UTC)
	id := "11111111-1111-4111-8111-111111111111"
	encoded := encodeCursor(pageCursor{UpdatedAt: ts, ID: id})
	got, err := decodeCursor(encoded)
	if err != nil || !got.UpdatedAt.Equal(ts) || got.ID != id {
		t.Fatalf("round trip failed: %+v, %v (encoded %q)", got, err, encoded)
	}
	for _, bad := range []string{"", "!!!", encodeCursor(pageCursor{UpdatedAt: ts, ID: "not-a-uuid"})} {
		if _, err := decodeCursor(bad); err == nil {
			t.Fatalf("expected cursor decode error for %q", bad)
		}
	}
}

func TestParsePageLimit(t *testing.T) {
	for _, tc := range []struct {
		raw     string
		want    int
		wantErr bool
	}{
		{"", defaultPageLimit, false},
		{"12", 12, false},
		{"100", 100, false},
		{"0", 0, true},
		{"101", 0, true},
		{"abc", 0, true},
	} {
		got, msg := parsePageLimit(tc.raw)
		if (msg != "") != tc.wantErr || (!tc.wantErr && got != tc.want) {
			t.Fatalf("parsePageLimit(%q) = (%d, %q)", tc.raw, got, msg)
		}
	}
}

type fakeRow struct{ values []any }

func (r fakeRow) Scan(dest ...any) error {
	if len(dest) != len(r.values) {
		return fmt.Errorf("dest %d != values %d", len(dest), len(r.values))
	}
	for i, d := range dest {
		switch p := d.(type) {
		case *string:
			v, ok := r.values[i].(string)
			if !ok {
				return fmt.Errorf("col %d: expected string", i)
			}
			*p = v
		case *time.Time:
			v, ok := r.values[i].(time.Time)
			if !ok {
				return fmt.Errorf("col %d: expected time", i)
			}
			*p = v
		default:
			return fmt.Errorf("col %d: unexpected dest %T", i, d)
		}
	}
	return nil
}

func TestScanWorldProjectsPublishedSpace(t *testing.T) {
	ts := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)
	row := fakeRow{values: []any{
		"11111111-1111-4111-8111-111111111111",
		"ocean-retreat",
		"22222222-2222-4222-8222-222222222222",
		"Ocean Retreat",
		ts, ts.Add(time.Hour),
		"Anna Lee",
	}}
	w, err := scanWorld(row)
	if err != nil {
		t.Fatalf("scanWorld: %v", err)
	}
	if w.ID != "11111111-1111-4111-8111-111111111111" || w.Slug != "ocean-retreat" || w.Title != "Ocean Retreat" {
		t.Fatalf("unexpected projection: %+v", w)
	}
	if w.Visibility != "public" || w.Status != "published" || w.CreatorID != "22222222-2222-4222-8222-222222222222" {
		t.Fatalf("unexpected visibility/status/creatorId: %+v", w)
	}
	if w.Creator == nil || w.Creator.Handle != "anna.lee" || w.Creator.DisplayName != "Anna Lee" {
		t.Fatalf("unexpected creator: %+v", w.Creator)
	}
	if w.PublishedAt == nil || !w.PublishedAt.Equal(ts) || !w.UpdatedAt.Equal(ts.Add(time.Hour)) {
		t.Fatalf("unexpected timestamps: %+v", w)
	}
	data, err := json.Marshal(w)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "@") {
		t.Fatalf("public world projection must not include email: %s", data)
	}
}

func TestListWorldsRejectsBadInputBeforeDatabaseAccess(t *testing.T) {
	h := &Handler{} // nil DB: any DB access would panic
	for _, tc := range []struct{ path, code string }{
		{"/api/v1/worlds?limit=999", "INVALID_LIMIT"},
		{"/api/v1/worlds?cursor=not-base64", "INVALID_CURSOR"},
		{"/api/v1/worlds?search=" + strings.Repeat("a", 201), "INVALID_SEARCH"},
	} {
		req := httptest.NewRequest(http.MethodGet, tc.path, nil)
		rec := httptest.NewRecorder()
		h.listWorlds(rec, req)
		if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), tc.code) {
			t.Fatalf("%s: got %d %s, want 400 %s", tc.path, rec.Code, rec.Body.String(), tc.code)
		}
		var payload map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
			t.Fatal(err)
		}
		if payload["statusCode"] != float64(400) || payload["code"] != tc.code {
			t.Fatalf("expected structured ApiErrorPayload, got %v", payload)
		}
	}
	// Non-public visibility must never reach the database.
	req := httptest.NewRequest(http.MethodGet, "/api/v1/worlds?visibility=private", nil)
	rec := httptest.NewRecorder()
	h.listWorlds(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"data":[]`) {
		t.Fatalf("expected empty public list, got %d %s", rec.Code, rec.Body.String())
	}
}

func TestCatalogAuthenticatedEndpointsFailClosed(t *testing.T) {
	h := &Handler{} // nil DB: any DB access would panic
	for _, tc := range []struct {
		method, path string
		fn           http.HandlerFunc
	}{
		{http.MethodGet, "/api/v1/users/me/avatar", h.getMyAvatar},
		{http.MethodGet, "/api/v1/users/me/inventory/deleted", h.listDeletedFavorites},
		{http.MethodPost, "/api/v1/users/me/inventory/deleted", h.markDeletedFavorite},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		rec := httptest.NewRecorder()
		tc.fn(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("%s %s: expected 401 without session, got %d", tc.method, tc.path, rec.Code)
		}
	}
}
