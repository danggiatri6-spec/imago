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
