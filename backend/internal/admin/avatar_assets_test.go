package admin

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAvatarAssetValidationHelpers(t *testing.T) {
	if !validAvatarAssetType("avatar") || !validAvatarAssetType("clothing") || validAvatarAssetType("exe") {
		t.Fatal("unexpected asset type validation")
	}
	if !validPublicationState("draft") || !validPublicationState("published") || !validPublicationState("archived") || validPublicationState("deleted") {
		t.Fatal("unexpected publication state validation")
	}
	if !validAvatarAssetFormat("avatar", "vrm") || validAvatarAssetFormat("avatar", "glb") {
		t.Fatal("unexpected avatar format validation")
	}
	if !validAvatarAssetFormat("skin", "imskin") || !validAvatarAssetFormat("texture", "webp") || validAvatarAssetFormat("texture", "svg") {
		t.Fatal("unexpected skin/texture format validation")
	}
}

func TestAvatarAssetEndpointsFailClosedWithoutAdmin(t *testing.T) {
	h := &Handler{} // nil DB: unauthorized requests must never touch DB
	for _, tc := range []struct {
		method, path, body string
		fn                 http.HandlerFunc
	}{
		{http.MethodGet, "/api/admin/avatar-assets", "", h.listAvatarAssets},
		{http.MethodPost, "/api/admin/avatar-assets", "", h.createAvatarAsset},
		{http.MethodPatch, "/api/admin/avatar-assets/11111111-1111-4111-8111-111111111111/publication", `{"state":"published"}`, h.updateAvatarAssetPublication},
	} {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		rec := httptest.NewRecorder()
		tc.fn(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("%s %s: expected 401 without session, got %d: %s", tc.method, tc.path, rec.Code, rec.Body.String())
		}
	}
}
