package cleanup

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestValidImagoAssetKey(t *testing.T) {
	cases := []struct{ key string; want bool }{
		{"imago/projects/a/asset.glb", true},
		{"imago/asset.bin", true},
		{"", false},
		{"inrealm/assets/a.glb", false},
		{"../imago/a", false},
		{"imago/../outside", false},
		{"imago//empty", false},
		{"imago/a?delete=all", false},
		{"imago/a\\b", false},
	}
	for _, tc := range cases {
		if got := validImagoAssetKey(tc.key); got != tc.want {
			t.Errorf("validImagoAssetKey(%q)=%v, want %v", tc.key, got, tc.want)
		}
	}
}

func TestDeleteObjectUsesOnlyConfiguredImagoBucket(t *testing.T) {
	for _, status := range []int{http.StatusNoContent, http.StatusNotFound} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodDelete {
				t.Errorf("method = %s, want DELETE", r.Method)
			}
			if r.URL.Path != "/imago-test/imago/projects/p1/model.glb" {
				t.Errorf("path = %q, unexpected object key/bucket", r.URL.Path)
			}
			if !strings.HasPrefix(r.Header.Get("Authorization"), "AWS4-HMAC-SHA256 ") {
				t.Errorf("missing SigV4 authorization")
			}
			if r.Header.Get("x-amz-content-sha256") == "" || r.Header.Get("x-amz-date") == "" {
				t.Errorf("missing SigV4 headers")
			}
			w.WriteHeader(status)
		}))
		w := &Worker{Endpoint: server.URL, Bucket: "imago-test", Region: "auto", AccessKey: "test-access", SecretKey: "test-secret", Client: server.Client()}
		err := w.deleteObject(context.Background(), "imago/projects/p1/model.glb")
		server.Close()
		if err != nil {
			t.Fatalf("DELETE with storage status %d: %v", status, err)
		}
	}
}

func TestDeleteObjectRejectsUnconfiguredStorage(t *testing.T) {
	w := &Worker{}
	if err := w.deleteObject(context.Background(), "imago/projects/p1/model.glb"); err == nil {
		t.Fatal("expected unconfigured storage to fail closed")
	}
}
