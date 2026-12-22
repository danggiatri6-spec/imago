package spaces

import "testing"

func TestEscapeLikeQueryTreatsWildcardsLiterally(t *testing.T) {
	got := escapeLikeQuery(`100%_ready! `)
	want := `100!%!_ready!! `
	if got != want {
		t.Fatalf("escapeLikeQuery() = %q, want %q", got, want)
	}
}
