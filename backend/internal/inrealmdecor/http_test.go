package inrealmdecor

import "testing"

func TestValidateTransformAndClamp(t *testing.T) {
	if msg := validateTransform([3]float64{128, 96, 25}, [4]float64{0, 0, 0, 1}, [3]float64{1, 1, 1}); msg != "" {
		t.Fatalf("unexpected error: %s", msg)
	}
	if msg := validateTransform([3]float64{1025, 96, 25}, [4]float64{0, 0, 0, 1}, [3]float64{1, 1, 1}); msg == "" {
		t.Fatalf("expected out of bounds X error")
	}
	if msg := validateTransform([3]float64{512, 768, 25}, [4]float64{0, 0, 0, 1}, [3]float64{1, 1, 1}); msg != "" {
		t.Fatalf("expected varregion coordinate (512,768) to be valid: %s", msg)
	}
	if msg := validateTransform([3]float64{10, 10, 10}, [4]float64{0, 0, 0, 1}, [3]float64{0, 1, 1}); msg == "" {
		t.Fatalf("expected scale error for 0")
	}
	clamped := clampPosition([3]float64{1024.4, -2, 5000})
	if clamped != [3]float64{1024, 0, 4096} {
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
