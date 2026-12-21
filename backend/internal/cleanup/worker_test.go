package cleanup

import "testing"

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
