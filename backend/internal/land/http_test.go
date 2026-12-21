package land

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
)

func TestValidateParcelSetRequiresValidNonOverlappingParcels(t *testing.T) {
	flags := Flags{AllowBuild:true,AllowFly:true,AllowScripts:true,PublicEntry:true}
	valid := []Parcel{
		{Name:"West",Owner:"owner",Bounds:Bounds{MinX:-16,MaxX:0,MinZ:-16,MaxZ:16},Flags:flags},
		{Name:"East",Owner:"owner",Bounds:Bounds{MinX:0,MaxX:16,MinZ:-16,MaxZ:16},Flags:flags},
	}
	if !validateParcelSet(32,valid) { t.Fatal("expected two parcels to cover a 32m region") }
	if !validateParcelSet(32,valid[:1]) { t.Fatal("unclaimed land may remain outside explicitly assigned parcels") }
	overlap:=append([]Parcel(nil),valid...)
	overlap[1].MinX=-4
	if validateParcelSet(32,overlap) { t.Fatal("must reject overlapping parcels") }
	offGrid:=append([]Parcel(nil),valid...)
	offGrid[0].MaxX=2
	if validateParcelSet(32,offGrid) { t.Fatal("must reject bounds not aligned to 4m grid") }
}

func TestValidateParcelSetRejectsInvalidRegionAndParcelLimits(t *testing.T) {
	if validRegionSize(18)||validRegionSize(4100)||validRegionSize(0) { t.Fatal("invalid region dimensions accepted") }
	if validateParcelSet(32,nil) { t.Fatal("empty parcel list must be rejected") }
	tooMany:=make([]Parcel,maxParcels+1)
	if validateParcelSet(32,tooMany) { t.Fatal("too many parcels must be rejected") }
}

func TestMergeAdjacentRequiresFullEdgeAndMatchingRules(t *testing.T) {
	flags:=Flags{AllowBuild:true,AllowFly:true,AllowScripts:true,PublicEntry:true}
	a:=Parcel{Name:"A",Owner:"owner",Bounds:Bounds{MinX:-16,MaxX:0,MinZ:-16,MaxZ:16},Flags:flags}
	b:=Parcel{Name:"B",Owner:"owner",Bounds:Bounds{MinX:0,MaxX:16,MinZ:-16,MaxZ:16},Flags:flags}
	merged,ok:=mergeAdjacent(a,b)
	if !ok||merged.MinX!=-16||merged.MaxX!=16||merged.MinZ!=-16||merged.MaxZ!=16 { t.Fatal("expected matching adjacent parcels to merge") }
	b.MinZ=-12
	if _,ok:=mergeAdjacent(a,b);ok { t.Fatal("partial shared edge must not merge") }
	b.MinZ=-16;b.Owner="other"
	if _,ok:=mergeAdjacent(a,b);ok { t.Fatal("different owners must not merge") }
}

func TestCanManageParcelSpace(t *testing.T) {
	if !canManage(auth.User{EffectiveRole:"admin",ID:"admin"},"owner",false) { t.Fatal("admin should manage") }
	if !canManage(auth.User{EffectiveRole:"creator",ID:"owner"},"owner",false) { t.Fatal("owner should manage") }
	if !canManage(auth.User{EffectiveRole:"player",ID:"manager"},"owner",true) { t.Fatal("Estate Manager should manage") }
	if canManage(auth.User{EffectiveRole:"player",ID:"visitor"},"owner",false) { t.Fatal("unassigned Player must not manage") }
}

func TestParcelStreamURLValidation(t *testing.T) {
	for _, value := range []string{"", "https://media.example.test/live", "http://stream.example.test/radio"} {
		if !validStreamURL(value) { t.Fatalf("expected URL to be accepted: %q", value) }
	}
	for _, value := range []string{"javascript:alert(1)", "ftp://media.example.test/file", "https:///missing-host", "not a URL"} {
		if validStreamURL(value) { t.Fatalf("expected URL to be rejected: %q", value) }
	}
}

func TestParcelJoinRequiresMatchingAboutLandSettings(t *testing.T) {
	flags := Flags{AllowBuild:true,AllowFly:true,AllowScripts:true,PublicEntry:true}
	a := Parcel{Owner:"owner",Bounds:Bounds{MinX:-16,MaxX:0,MinZ:-16,MaxZ:16},Flags:flags}
	b := Parcel{Owner:"owner",Bounds:Bounds{MinX:0,MaxX:16,MinZ:-16,MaxZ:16},Flags:flags}
	b.AutoReturnMinutes = 60
	if _,ok:=mergeAdjacent(a,b);ok { t.Fatal("different auto-return settings must not merge") }
	b.AutoReturnMinutes=0
	b.MediaURL="https://media.example.test"
	if _,ok:=mergeAdjacent(a,b);ok { t.Fatal("different media URLs must not merge") }
}

func TestParcelJoinRequiresIdenticalAccessLists(t *testing.T) {
	flags:=Flags{AllowBuild:true,AllowFly:true,AllowScripts:true,PublicEntry:true}
	a:=Parcel{Owner:"owner",Bounds:Bounds{MinX:-16,MaxX:0,MinZ:-16,MaxZ:16},Flags:flags,AccessList:[]AccessEntry{{UserID:"user-1",AccessType:"allow"}}}
	b:=Parcel{Owner:"owner",Bounds:Bounds{MinX:0,MaxX:16,MinZ:-16,MaxZ:16},Flags:flags,AccessList:[]AccessEntry{}}
	if _,ok:=mergeAdjacent(a,b);ok { t.Fatal("parcels with different access lists must not merge") }
	b.AccessList=[]AccessEntry{{UserID:"user-1",AccessType:"allow"}}
	if _,ok:=mergeAdjacent(a,b);!ok { t.Fatal("identical access lists should allow joining") }
}

func TestValidateParcelSetRejectsInvalidAboutLandValues(t *testing.T) {
	flags:=Flags{AllowBuild:true,AllowFly:true,AllowScripts:true,PublicEntry:true}
	p:=Parcel{Name:"Main",Owner:"owner",Bounds:Bounds{MinX:-16,MaxX:16,MinZ:-16,MaxZ:16},Flags:flags}
	if !validateParcelSet(32,[]Parcel{p}) { t.Fatal("expected valid initial parcel") }
	p.AutoReturnMinutes=43201
	if validateParcelSet(32,[]Parcel{p}) { t.Fatal("must reject auto-return above maximum") }
	p.AutoReturnMinutes=0;p.MediaURL="javascript:alert(1)"
	if validateParcelSet(32,[]Parcel{p}) { t.Fatal("must reject unsafe media URLs") }
}

func TestCanManageParcelRespectsRegionAndParcelOwnership(t *testing.T) {
	regionOwner := auth.User{ID: "region-owner", EffectiveRole: "creator"}
	parcelUser := auth.User{ID: "parcel-user", EffectiveRole: "player"}
	other := auth.User{ID: "other-user", EffectiveRole: "creator"}
	manager := auth.User{ID: "estate-manager", EffectiveRole: "player"}

	if !canManageParcel(regionOwner, regionOwner.ID, parcelUser.ID, false) {
		t.Fatal("Region owner must manage every Parcel")
	}
	if !canManageParcel(parcelUser, regionOwner.ID, parcelUser.ID, false) {
		t.Fatal("assigned Parcel user must manage their Parcel")
	}
	if !canManageParcel(manager, regionOwner.ID, parcelUser.ID, true) {
		t.Fatal("Estate Manager must manage Region parcels")
	}
	if canManageParcel(other, regionOwner.ID, parcelUser.ID, false) {
		t.Fatal("unassigned account must not manage another Parcel")
	}
}

func TestMergeAdjacentRequiresSameAssignedParcelUser(t *testing.T) {
	base := Parcel{Owner: "same label", OwnerUserID: "user-a", Bounds: Bounds{MinX: 0, MaxX: 4, MinZ: 0, MaxZ: 4}}
	other := Parcel{Owner: "same label", OwnerUserID: "user-b", Bounds: Bounds{MinX: 4, MaxX: 8, MinZ: 0, MaxZ: 4}}
	if _, ok := mergeAdjacent(base, other); ok {
		t.Fatal("parcels assigned to different accounts must not be joined")
	}
}


func TestParcelAccessListVisibilityIsScopedToParcelManagers(t *testing.T) {
    regionOwner := auth.User{ID: "region-owner", EffectiveRole: "creator"}
    parcelOwner := auth.User{ID: "parcel-owner", EffectiveRole: "player"}
    visitor := auth.User{ID: "visitor", EffectiveRole: "player"}
    if !canManageParcel(regionOwner, regionOwner.ID, parcelOwner.ID, false) {
        t.Fatal("Region owner must be able to read every Parcel access list")
    }
    if !canManageParcel(parcelOwner, regionOwner.ID, parcelOwner.ID, false) {
        t.Fatal("assigned Parcel owner must be able to read their own access list")
    }
    if canManageParcel(visitor, regionOwner.ID, parcelOwner.ID, false) {
        t.Fatal("unrelated visitor must not be able to read a Parcel access list")
    }
}

func TestParcelEnvironmentMustBeBoundedJSONObject(t *testing.T) {
	valid := json.RawMessage(`{"format":"imago-eep","version":1,"dayCycle":[{},{}]}`)
	if !validParcelEnvironment(valid) { t.Fatal("valid EEP environment object should be accepted") }
	for _, raw := range []json.RawMessage{
		json.RawMessage(`[]`),
		json.RawMessage(`null`),
		json.RawMessage(`"text"`),
		json.RawMessage(`not-json`),
	} {
		if validParcelEnvironment(raw) { t.Fatalf("expected invalid Parcel environment %s", raw) }
	}
	if validParcelEnvironment(json.RawMessage(`{"large":"`+strings.Repeat("x", 64<<10)+`"}`)) {
		t.Fatal("environment payload above 64 KiB must be rejected")
	}
}

func TestMergeAdjacentRequiresSameEnvironmentOverride(t *testing.T) {
	base := Parcel{Bounds: Bounds{MinX: 0, MaxX: 4, MinZ: 0, MaxZ: 4}, Environment: json.RawMessage(`{"name":"day"}`)}
	other := Parcel{Bounds: Bounds{MinX: 4, MaxX: 8, MinZ: 0, MaxZ: 4}, Environment: json.RawMessage(`{"name":"night"}`)}
	if _, ok := mergeAdjacent(base, other); ok {
		t.Fatal("Parcels with different environment overrides must not be joined")
	}
}
