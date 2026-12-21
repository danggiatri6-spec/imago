package inrealmpreview

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http/httptest"
	"strings"
	"strconv"
	"testing"
	"time"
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

func TestPreviewViewerSubjectDoesNotTrustBodyAvatarUUID(t *testing.T) {
	request := httptest.NewRequest("POST", "/api/v1/inrealm/preview-sessions", nil)
	request.RemoteAddr = "192.0.2.55:1234"
	first, ok := previewViewerSubject(request, "space-1", "", false)
	if !ok { t.Fatal("expected anonymous subject") }
	second, ok := previewViewerSubject(request, "space-1", "", false)
	if !ok || first != second { t.Fatalf("anonymous subject must be stable: %q vs %q", first, second) }
	if strings.HasPrefix(first, "sl:") { t.Fatalf("unverified caller must not get an SL subject: %q", first) }
	otherScene, ok := previewViewerSubject(request, "space-2", "", false)
	if !ok || otherScene == first { t.Fatal("cooldown subject must be scoped to scene") }
}

func TestVerifiedSLViewerIdentity(t *testing.T) {
	body := `{"sceneRef":"gallery","avatarUuid":"11111111-1111-4111-8111-111111111111"}`
	ts := time.Now().Unix()
	avatar := "11111111-1111-4111-8111-111111111111"
	username := "tester.resident"
	bodySum := sha256.Sum256([]byte(body))
	// Build the signature with the same canonical fields as the Viewer bridge.
	tsStr := strconv.FormatInt(ts, 10)
	payload := "POST|/api/v1/inrealm/preview-sessions|" + hex.EncodeToString(bodySum[:]) + "|" + avatar + "|" + username + "|" + tsStr
	mac := hmac.New(sha256.New, []byte("test-secret"))
	_, _ = mac.Write([]byte(payload))
	r := httptest.NewRequest("POST", "/api/v1/inrealm/preview-sessions", strings.NewReader(body))
	r.Header.Set("X-InRealm-SL-Avatar-UUID", avatar)
	r.Header.Set("X-InRealm-SL-Username", username)
	r.Header.Set("X-InRealm-SL-Timestamp", tsStr)
	r.Header.Set("X-InRealm-SL-Signature", hex.EncodeToString(mac.Sum(nil)))
	got, hasHeaders, verified := verifiedSLViewerIdentity(r, "test-secret")
	if !hasHeaders || !verified || got != avatar { t.Fatalf("valid signature rejected: %q %v %v", got, hasHeaders, verified) }
	// The body must remain readable by the subsequent JSON decoder.
	buf := make([]byte, len(body))
	if _, err := r.Body.Read(buf); err != nil || string(buf) != body { t.Fatalf("request body was not restored: %q %v", string(buf), err) }

	r = httptest.NewRequest("POST", "/api/v1/inrealm/preview-sessions", strings.NewReader(body+" "))
	r.Header.Set("X-InRealm-SL-Avatar-UUID", avatar)
	r.Header.Set("X-InRealm-SL-Username", username)
	r.Header.Set("X-InRealm-SL-Timestamp", tsStr)
	r.Header.Set("X-InRealm-SL-Signature", hex.EncodeToString(mac.Sum(nil)))
	_, hasHeaders, verified = verifiedSLViewerIdentity(r, "test-secret")
	if !hasHeaders || verified { t.Fatal("tampered body must invalidate SL signature") }
}

