package inrealmpreview

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestParseAllowedInRealmSceneRef(t *testing.T) {
	valid := map[string]string{
		"ocean-retreat":                                   "ocean-retreat",
		"https://inrealm.cc/s/ocean-retreat":              "ocean-retreat",
		"https://www.inrealm.cc/scene/Gallery-01?x=128":   "gallery-01",
		"inrealm.cc/s/expo-hall":                          "expo-hall",
	}
	for input, want := range valid {
		got, err := parseAllowedInRealmSceneRef(input)
		if err != nil || got != want {
			t.Fatalf("parseAllowedInRealmSceneRef(%q) = (%q, %v), want (%q, nil)", input, got, err, want)
		}
	}
	invalid := []string{
		"",
		"http://inrealm.cc/s/ocean-retreat",
		"https://evil.example/s/ocean-retreat",
		"https://inrealm.cc.evil.com/s/ocean-retreat",
		"https://inrealm.cc/a/b/c",
	}
	for _, input := range invalid {
		if got, err := parseAllowedInRealmSceneRef(input); err == nil {
			t.Fatalf("expected error for %q, got slug %q", input, got)
		}
	}
}

func TestCreatePreviewSessionFailsClosedWithoutViewerSecret(t *testing.T) {
	h := &Handler{}
	body := `{"sceneRef":"ocean-retreat","avatarUuid":"11111111-1111-4111-8111-111111111111"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/inrealm/preview-sessions", strings.NewReader(body))
	req.RemoteAddr = "192.0.2.10:1234"
	rec := httptest.NewRecorder()
	h.createPreviewSession(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusServiceUnavailable)
	}
	if !strings.Contains(rec.Body.String(), "not configured") {
		t.Fatalf("unexpected body: %s", rec.Body.String())
	}
}

func TestCreatePreviewSessionRejectsUnsignedWhenSecretConfigured(t *testing.T) {
	h := &Handler{ViewerSharedSecret: "test-viewer-secret"}
	body := `{"sceneRef":"ocean-retreat","avatarUuid":"11111111-1111-4111-8111-111111111111"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/inrealm/preview-sessions", strings.NewReader(body))
	req.RemoteAddr = "192.0.2.11:1234"
	rec := httptest.NewRecorder()
	h.createPreviewSession(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want %d (body %s)", rec.Code, http.StatusUnauthorized, rec.Body.String())
	}
}

func TestValidatePlacementInputAndSLURL(t *testing.T) {
	if msg := validatePlacementInput("InRealm Expo", "", [3]float64{128.5, 96.0, 24.2}, 90, [2]float64{32, 32}, nil); msg != "" {
		t.Fatalf("unexpected validation error: %s", msg)
	}
	if msg := validatePlacementInput("InRealm Expo", "", [3]float64{512, 512, 24}, 0, [2]float64{512, 512}, nil); msg != "" {
		t.Fatalf("expected 512x512 varregion anchor to be valid: %s", msg)
	}
	if msg := validatePlacementInput("InRealm Expo", "", [3]float64{1100, 96, 24}, 0, [2]float64{32, 32}, nil); msg == "" {
		t.Fatalf("expected out-of-bounds anchor X error")
	}
	slurl := buildSLURL("https://inrealm.cc", "InRealm Expo", [3]float64{128.5, 96.0, 24.2})
	if slurl != "https://inrealm.cc/?region=InRealm+Expo&x=128.5&y=96.0&z=24.2" {
		t.Fatalf("unexpected location URL: %s", slurl)
	}
}
