package avatarassets

import "testing"

func TestAllowedFormatByAssetType(t *testing.T) {
	cases:=[]struct{kind,format string; ok bool}{
		{"avatar","vrm",true},{"avatar","glb",false},{"avatar","obj",false},
		{"shape","obj",true},{"shape","dae",true},{"shape","png",false},
		{"skin","wearable",true},{"skin","imskin",false},{"skin","png",false},
		{"clothing","glb",true},{"accessory","vrm",true},
		{"texture","png",true},{"texture","webp",true},{"texture","glb",false},
	}
	for _,tc:=range cases { _,ok:=allowedFormat(tc.kind,tc.format); if ok!=tc.ok { t.Errorf("allowedFormat(%q,%q)=%v want %v",tc.kind,tc.format,ok,tc.ok) } }
}

func TestFileSignatureValidation(t *testing.T) {
	cases:=[]struct{format string; data []byte; ok bool}{
		{"glb",[]byte("glTF\x02\x00\x00\x00xxxx"),true},
		{"vrm",[]byte("glTF\x02\x00\x00\x00xxxx"),true},
		{"png",[]byte("\x89PNG\r\n\x1a\n"),true},
		{"jpg",[]byte{0xff,0xd8,0xff,0x00},true},
		{"webp",[]byte("RIFFxxxxWEBP"),true},
		{"wearable",[]byte("LLWearable version 22\nSkin\n\npermissions 0\n{\ncreator_id       00000000-0000-0000-0000-000000000000\nowner_id         00000000-0000-0000-0000-000000000000\nlast_owner_id    00000000-0000-0000-0000-000000000000\ngroup_id         00000000-0000-0000-0000-000000000000\nbase_mask        7fffffff\nowner_mask       7fffffff\ngroup_mask       00000000\neveryone_mask    00000000\nnext_owner_mask  00082000\n}\nsale_info 0\n{\nsale_type       not\nsale_price      0\n}\ntype 1\nparameters 0\ntextures 0\n"),true},
		{"wearable",[]byte("LLWearable version 22\nSkin\n\npermissions 0\n{\ncreator_id       00000000-0000-0000-0000-000000000000\nowner_id         00000000-0000-0000-0000-000000000000\nlast_owner_id    00000000-0000-0000-0000-000000000000\ngroup_id         00000000-0000-0000-0000-000000000000\nbase_mask        7fffffff\nowner_mask       7fffffff\ngroup_mask       00000000\neveryone_mask    00000000\nnext_owner_mask  00082000\n}\nsale_info 0\n{\nsale_type       not\nsale_price      0\n}\ntype 0\nparameters 0\ntextures 0\n"),false},
		{"png",[]byte("not an image"),false},
		{"glb",[]byte("not a glb file"),false},
	}
	for _,tc:=range cases { if got:=validFileSignature(tc.format,tc.data); got!=tc.ok { t.Errorf("validFileSignature(%q)=%v want %v",tc.format,got,tc.ok) } }
}

func TestValidJSONObject(t *testing.T) {
	for _,raw:=range []string{`{}`,`{"rig":"sl-bento"}`} { if !validJSONObject([]byte(raw)) { t.Errorf("expected valid object: %s",raw) } }
	for _,raw:=range []string{"", "[]", "null", "not-json"} { if validJSONObject([]byte(raw)) { t.Errorf("expected invalid object: %s",raw) } }
}

func TestValidOutfitScreenshot(t *testing.T) {
	cases := []struct { contentType string; data []byte; ok bool }{
		{"image/jpeg", []byte{0xff,0xd8,0xff,0x00}, true},
		{"image/png", []byte{0x89,'P','N','G',0x0d,0x0a,0x1a,0x0a}, true},
		{"image/webp", []byte("RIFFxxxxWEBP"), true},
		{"image/jpeg", []byte("not jpeg"), false},
		{"application/octet-stream", []byte("RIFFxxxxWEBP"), false},
	}
	for _, tc := range cases {
		if got := validOutfitScreenshot(tc.contentType, tc.data); got != tc.ok {
			t.Errorf("validOutfitScreenshot(%q)=%v want %v", tc.contentType, got, tc.ok)
		}
	}
}

func TestParseWelcomePackAssetRefs(t *testing.T) {
	metadata := []byte(`{"welcomePack":{"version":1,"shapeAssetId":"11111111-1111-4111-8111-111111111111","skinAssetId":"22222222-2222-4222-8222-222222222222","clothingAssetIds":["33333333-3333-4333-8333-333333333333"],"accessoryAssetIds":["44444444-4444-4444-8444-444444444444"],"textureAssetIds":{"head":"55555555-5555-4555-8555-555555555555","upper":"66666666-6666-4666-8666-666666666666"}}}`)
	refs, err := parseWelcomePackAssetRefs(metadata)
	if err != nil { t.Fatal(err) }
	if len(refs["shape"])!=1 || len(refs["skin"])!=1 || len(refs["clothing"])!=1 || len(refs["accessory"])!=1 || len(refs["texture"])!=2 {
		t.Fatalf("unexpected Welcome Pack references: %#v", refs)
	}
	for _, raw := range [][]byte{
		[]byte(`{"welcomePack":{"version":2}}`),
		[]byte(`{"welcomePack":{"version":1,"shapeAssetId":"not-a-uuid"}}`),
		[]byte(`{"welcomePack":{"version":1,"textureAssetIds":{"body":"55555555-5555-4555-8555-555555555555"}}}`),
	} {
		if _, err := parseWelcomePackAssetRefs(raw); err == nil { t.Errorf("expected invalid Welcome Pack manifest to be rejected: %s", raw) }
	}
	legacy, err := parseWelcomePackAssetRefs([]byte(`{"welcomePack":true}`))
	if err != nil || len(legacy)!=0 { t.Fatalf("legacy boolean marker should remain supported, refs=%#v err=%v",legacy,err) }
}

func TestCanPublishAvatarAsset(t *testing.T) {
	cases := []struct {
		kind, compatibility string
		want bool
	}{
		{"avatar", `{}`, true},
		{"shape", `{}`, true},
		{"clothing", `{"rigProfile":"sl-bento","match":"direct"}`, true},
		{"clothing", `{"rigProfile":"mixamo","match":"retargetable"}`, false},
		{"clothing", `{"rigProfile":"sl-bento","match":"manual-review"}`, false},
		{"clothing", `{}`, false},
	}
	for _, tc := range cases {
		if got := canPublishAvatarAsset(tc.kind, []byte(tc.compatibility)); got != tc.want {
			t.Errorf("canPublishAvatarAsset(%q,%s)=%v want %v", tc.kind, tc.compatibility, got, tc.want)
		}
	}
}

func TestParseOutfitManifestAssetRefs(t *testing.T) {
	validAvatar := "11111111-1111-4111-8111-111111111111"
	validClothing := "22222222-2222-4222-8222-222222222222"
	validAccessory := "33333333-3333-4333-8333-333333333333"
	refs, err := parseOutfitManifestAssetRefs([]byte(`{"avatarAssetId":"`+validAvatar+`","riggedWearableAssetIds":["`+validClothing+`","`+validClothing+`"],"platformAccessoryAssetIds":["`+validAccessory+`","`+validAccessory+`"]}`))
	if err != nil {
		t.Fatalf("expected valid references: %v", err)
	}
	if refs.AvatarAssetID != validAvatar {
		t.Fatalf("avatar asset id = %q", refs.AvatarAssetID)
	}
	if len(refs.RiggedWearableAssetIDs) != 1 || refs.RiggedWearableAssetIDs[0] != validClothing {
		t.Fatalf("expected deduplicated clothing IDs, got %#v", refs.RiggedWearableAssetIDs)
	}
	if len(refs.PlatformAccessoryAssetIDs) != 1 || refs.PlatformAccessoryAssetIDs[0] != validAccessory {
		t.Fatalf("expected deduplicated Accessory IDs, got %#v", refs.PlatformAccessoryAssetIDs)
	}

	if _, err := parseOutfitManifestAssetRefs([]byte(`{"avatarAssetId":"not-a-uuid"}`)); err == nil {
		t.Fatal("expected malformed avatar asset reference to be rejected")
	}
	if _, err := parseOutfitManifestAssetRefs([]byte(`{"riggedWearableAssetIds":["not-a-uuid"]}`)); err == nil {
		t.Fatal("expected malformed clothing asset reference to be rejected")
	}
	if _, err := parseOutfitManifestAssetRefs([]byte(`{"platformAccessoryAssetIds":["not-a-uuid"]}`)); err == nil {
		t.Fatal("expected malformed platform Accessory reference to be rejected")
	}
}
