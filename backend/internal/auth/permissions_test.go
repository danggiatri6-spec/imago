package auth

import "testing"

func TestCanWriteAssets(t *testing.T) {
	cases := []struct { role string; want bool }{
		{"admin", true}, {"creator", true}, {"player", false}, {"", false}, {"suspended", false},
	}
	for _, tc := range cases {
		if got := CanWriteAssets(tc.role); got != tc.want {
			t.Errorf("CanWriteAssets(%q) = %v, want %v", tc.role, got, tc.want)
		}
	}
}
