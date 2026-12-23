package inventory

import "testing"

func TestGestureAssetMimeAcceptsNativePayloads(t *testing.T) {
    accepted := []string{
        "application/x-secondlife-gesture",
        "text/plain",
        "application/octet-stream",
    }
    for _, mimeType := range accepted {
        if !validBinaryAssetMime("gesture", mimeType) {
            t.Errorf("gesture MIME %q should be accepted", mimeType)
        }
    }
    if validBinaryAssetMime("gesture", "application/json") {
        t.Fatal("Gesture must not be restricted to JSON")
    }
}

func TestGestureAssetTypeIsIndependent(t *testing.T) {
    if !allowedBinaryAssetType("gesture") {
        t.Fatal("gesture must be a supported independent asset type")
    }
    if !validBinaryAssetMime("animation", "model/gltf-binary") {
        t.Fatal("animation validation should remain independent")
    }
}

func TestGestureAndAnimationHaveDistinctSystemFolders(t *testing.T) {
    folders := make(map[string]string, len(defaultSystemFolders))
    for _, folder := range defaultSystemFolders {
        folders[folder.key] = folder.name
    }
    if folders["animations"] != "Animations" {
        t.Fatalf("Animations system folder missing: %q", folders["animations"])
    }
    if folders["gestures"] != "Gestures" {
        t.Fatalf("Gestures system folder missing: %q", folders["gestures"])
    }
    if folders["animations"] == folders["gestures"] {
        t.Fatal("Gesture and Animation must not share a system folder")
    }
}

func TestAnimationAssetMimeAcceptsBVH(t *testing.T) {
	if !validBinaryAssetMime("animation", "application/x-bvh") {
		t.Fatal("BVH files must be accepted as Animation assets")
	}
	if validBinaryAssetMime("gesture", "application/x-bvh") {
		t.Fatal("BVH motion clips must remain separate from Gesture assets")
	}
}
