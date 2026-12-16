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
