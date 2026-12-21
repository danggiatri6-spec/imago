package inrealmpreview

import (
	"net/http/httptest"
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

func TestValidatePlacementInputAndSLURL(t *testing.T) {
	if msg := validatePlacementInput("InRealm Expo", "", [3]float64{128.5, 96.0, 24.2}, 90, [2]float64{32, 32}, nil); msg != "" {
		t.Fatalf("unexpected validation error: %s", msg)
	}
	if msg := validatePlacementInput("InRealm Expo", "", [3]float64{300, 96, 24}, 0, [2]float64{32, 32}, nil); msg == "" {
		t.Fatalf("expected out-of-bounds anchor X error")
	}
	slurl := buildSLURL("InRealm Expo", [3]float64{128.5, 96.0, 24.2})
	if slurl != "secondlife://InRealm%20Expo/128.5/96.0/24.2" {
		t.Fatalf("unexpected SLURL: %s", slurl)
	}
}

func TestPreviewClientIPUsesRemotePeerAndNormalizesAddresses(t *testing.T) {
	cases := []struct {
		remote string
		want string
		ok bool
	}{
		{remote: "192.0.2.10:4321", want: "192.0.2.10", ok: true},
		{remote: "[2001:db8::1]:443", want: "2001:db8::1", ok: true},
		{remote: "192.0.2.11", want: "192.0.2.11", ok: true},
		{remote: "not-an-ip:1234", ok: false},
	}
	for _, tc := range cases {
		r := httptest.NewRequest("POST", "/api/v1/inrealm/preview-sessions", nil)
		r.RemoteAddr = tc.remote
		r.Header.Set("X-Forwarded-For", "198.51.100.99")
		got, ok := previewClientIP(r)
		if ok != tc.ok || got != tc.want {
			t.Fatalf("previewClientIP(%q) = (%q, %v), want (%q, %v)", tc.remote, got, ok, tc.want, tc.ok)
		}
	}
}
