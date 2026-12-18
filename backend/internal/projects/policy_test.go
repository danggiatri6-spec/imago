package projects

import "testing"

func TestProjectAuthorization(t *testing.T) {
	cases:=[]struct{name,role,owner,actor,status string;read,manage bool}{
		{"player reads published","player","owner","visitor","published",true,false},
		{"player cannot read draft","player","owner","visitor","draft",false,false},
		{"creator reads own draft","creator","owner","owner","draft",true,true},
		{"creator cannot manage another","creator","owner","other","published",true,false},
		{"admin manages all","admin","owner","admin","draft",true,true},
		{"creator cannot read own deletion pending","creator","owner","owner","deletion_pending",false,true},
		{"player cannot read deletion pending","player","owner","visitor","deletion_pending",false,false},
	}
	for _,c:=range cases{t.Run(c.name,func(t *testing.T){
		if got:=canRead(c.role,c.owner,c.actor,c.status);got!=c.read{t.Fatalf("read=%v want %v",got,c.read)}
		if got:=canManage(c.role,c.owner,c.actor);got!=c.manage{t.Fatalf("manage=%v want %v",got,c.manage)}
	})}
	if canWrite("player"){t.Fatal("player must not write")}
	if !canWrite("creator")||!canWrite("admin"){t.Fatal("creator and admin must write")}
}

func TestProjectStatusTransitions(t *testing.T) {
	cases := []struct{ name, role, current, next string; allowed bool }{
		{"creator publishes draft", "creator", "draft", "published", true},
		{"creator unpublishes own project", "creator", "published", "draft", true},
		{"creator cannot revive suspended project", "creator", "suspended", "published", false},
		{"creator cannot revive suspended project as draft", "creator", "suspended", "draft", false},
		{"admin can restore suspended project", "admin", "suspended", "published", true},
		{"creator cannot restore deletion pending", "creator", "deletion_pending", "published", false},
		{"admin cannot restore deletion pending via status", "admin", "deletion_pending", "published", false},
		{"same status is a no-op", "creator", "suspended", "suspended", true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := canTransitionStatus(c.role, c.current, c.next); got != c.allowed {
				t.Fatalf("canTransitionStatus(%q,%q,%q)=%v want %v", c.role, c.current, c.next, got, c.allowed)
			}
		})
	}
}

func TestIsUUID(t *testing.T) {
	if !isUUID("2f7d6a1e-3c4b-4a5d-9e8f-0a1b2c3d4e5f") { t.Fatal("valid UUID rejected") }
	for _, bad := range []string{"", "not-a-uuid", "2f7d6a1e-3c4b-4a5d-9e8f-0a1b2c3d4e5", "2f7d6a1e-3c4b-4a5d-9e8f-0a1b2c3d4e5g", "2f7d6a1e3c4b4a5d9e8f0a1b2c3d4e5f00"} {
		if isUUID(bad) { t.Fatalf("invalid UUID %q accepted", bad) }
	}
}
