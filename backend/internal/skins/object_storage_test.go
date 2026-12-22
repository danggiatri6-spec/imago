package skins

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/danggiatri6-spec/imago/backend/internal/storage"
)

func TestObjectStoragePutGetDelete(t *testing.T) {
	var mu sync.Mutex
	objects := map[string][]byte{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.Header.Get("Authorization"), "AWS4-HMAC-SHA256 ") {
			t.Errorf("missing SigV4 authorization header")
		}
		if r.Header.Get("x-amz-date") == "" || r.Header.Get("x-amz-content-sha256") == "" {
			t.Errorf("missing required AWS signing headers")
		}
		key := strings.TrimPrefix(r.URL.Path, "/imago-test/")
		mu.Lock()
		defer mu.Unlock()
		switch r.Method {
		case http.MethodPut:
			var body bytes.Buffer
			if _, err := body.ReadFrom(r.Body); err != nil { t.Errorf("read PUT body: %v", err) }
			objects[key] = body.Bytes()
			w.WriteHeader(http.StatusOK)
		case http.MethodGet:
			data, ok := objects[key]
			if !ok { http.NotFound(w, r); return }
			_, _ = w.Write(data)
		case http.MethodDelete:
			delete(objects, key)
			w.WriteHeader(http.StatusNoContent)
		default:
			t.Errorf("unexpected method %s", r.Method)
			http.Error(w, "unsupported", http.StatusMethodNotAllowed)
		}
	}))
	defer server.Close()

	h := &Handler{
		Objects: storage.New(storage.Config{
			Endpoint: server.URL, Bucket: "imago-test", Region: "auto",
			AccessKey: "test-access", SecretKey: "test-secret",
		}),
	}
	ctx := context.Background()
	want := []byte("validated .imskin test package")
	if err := h.objectRequest(ctx, http.MethodPut, "imago/skins/user/test.imskin", want, "application/vnd.imago.skin+zip"); err != nil {
		t.Fatalf("PUT: %v", err)
	}
	got, err := h.objectRequestBytes(ctx, http.MethodGet, "imago/skins/user/test.imskin", nil, "")
	if err != nil { t.Fatalf("GET: %v", err) }
	if !bytes.Equal(got, want) { t.Fatalf("GET body = %q, want %q", got, want) }
	if err := h.objectRequest(ctx, http.MethodDelete, "imago/skins/user/test.imskin", nil, ""); err != nil {
		t.Fatalf("DELETE: %v", err)
	}
	if _, err := h.objectRequestBytes(ctx, http.MethodGet, "imago/skins/user/test.imskin", nil, ""); err == nil {
		t.Fatal("GET after DELETE unexpectedly succeeded")
	}
}
