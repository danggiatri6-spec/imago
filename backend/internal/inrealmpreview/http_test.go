package inrealmpreview

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/slauth"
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


func TestVerifierRunsBeforeDecodeAndPreservesSignedBody(t *testing.T) {
	const secret = "viewer-secret-for-test"
	const avatarUUID = "11111111-1111-4111-8111-111111111111"
	const body = `{"sceneRef":"ocean-retreat","avatarUuid":"11111111-1111-4111-8111-111111111111"}`
	username := slauth.NormalizeUsername("Test Resident")
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	bodyHash := sha256.Sum256([]byte(body))
	payload := "POST|/api/v1/inrealm/preview-sessions|" + hex.EncodeToString(bodyHash[:]) +
		"|" + avatarUUID + "|" + username + "|" + timestamp + "|"
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(payload))

	req := httptest.NewRequest(http.MethodPost, "/api/v1/inrealm/preview-sessions", strings.NewReader(body))
	req.Header.Set(slauth.HeaderAvatarUUID, avatarUUID)
	req.Header.Set(slauth.HeaderUsername, "Test Resident")
	req.Header.Set(slauth.HeaderTimestamp, timestamp)
	req.Header.Set(slauth.HeaderSignature, hex.EncodeToString(mac.Sum(nil)))
	verifier := &slauth.Verifier{Secret: secret}
	if !verifier.Verify(req.Context(), req, avatarUUID, username) {
		t.Fatal("valid HMAC signature was rejected")
	}

	var decoded struct {
		SceneRef string `json:"sceneRef"`
		AvatarUUID string `json:"avatarUuid"`
	}
	if err := json.NewDecoder(req.Body).Decode(&decoded); err != nil {
		t.Fatalf("request body was not restored after HMAC verification: %v", err)
	}
	if decoded.SceneRef != "ocean-retreat" || decoded.AvatarUUID != avatarUUID {
		t.Fatalf("decoded body mismatch after verification: %+v", decoded)
	}
}

func TestSourceIPTrustsCloudflareHeaderOnlyWhenExplicitlyEnabled(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/", nil)
	req.RemoteAddr = "10.0.0.10:443"
	req.Header.Set("CF-Connecting-IP", "198.51.100.24")
	req.Header.Set("X-Forwarded-For", "203.0.113.99")

	if got := sourceIP(req, nil, true); got != "198.51.100.24" {
		t.Fatalf("explicit Cloudflare trust returned %q, want 198.51.100.24", got)
	}
	if got := sourceIP(req, nil, false); got != "10.0.0.10" {
		t.Fatalf("disabled Cloudflare trust returned %q, want direct peer", got)
	}

	req.Header.Set("CF-Connecting-IP", "198.51.100.24, 203.0.113.99")
	if got := sourceIP(req, nil, true); got != "10.0.0.10" {
		t.Fatalf("invalid multi-address CF-Connecting-IP returned %q, want direct peer", got)
	}

	req.Header.Del("CF-Connecting-IP")
	req.Header.Add("CF-Connecting-IP", "198.51.100.24")
	req.Header.Add("CF-Connecting-IP", "203.0.113.99")
	if got := sourceIP(req, nil, true); got != "10.0.0.10" {
		t.Fatalf("duplicate CF-Connecting-IP headers returned %q, want direct peer", got)
	}
}

func TestSourceIPUsesForwardedAddressOnlyFromTrustedProxy(t *testing.T) {
	_, trusted, err := net.ParseCIDR("10.0.0.0/8")
	if err != nil { t.Fatal(err) }

	proxied := httptest.NewRequest(http.MethodPost, "/", nil)
	proxied.RemoteAddr = "10.0.0.10:443"
	proxied.Header.Set("X-Forwarded-For", "198.51.100.24, 10.0.0.20")
	if got := sourceIP(proxied, []*net.IPNet{trusted}, false); got != "198.51.100.24" {
		t.Fatalf("trusted proxy client IP = %q, want 198.51.100.24", got)
	}

	multipleHeaders := httptest.NewRequest(http.MethodPost, "/", nil)
	multipleHeaders.RemoteAddr = "10.0.0.10:443"
	multipleHeaders.Header.Add("X-Forwarded-For", "198.51.100.24")
	multipleHeaders.Header.Add("X-Forwarded-For", "10.0.0.20")
	if got := sourceIP(multipleHeaders, []*net.IPNet{trusted}, false); got != "198.51.100.24" {
		t.Fatalf("multiple X-Forwarded-For fields resolved to %q, want 198.51.100.24", got)
	}

	direct := httptest.NewRequest(http.MethodPost, "/", nil)
	direct.RemoteAddr = "203.0.113.9:1234"
	direct.Header.Set("X-Forwarded-For", "198.51.100.24")
	if got := sourceIP(direct, []*net.IPNet{trusted}, false); got != "203.0.113.9" {
		t.Fatalf("untrusted forwarded header changed source IP: got %q", got)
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
