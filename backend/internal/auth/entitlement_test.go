package auth

import (
	"testing"
	"time"
)

func TestEffectiveRoleUsesCurrentEntitlement(t *testing.T) {
	now:=time.Date(2026,12,16,12,0,0,0,time.UTC)
	future:=now.Add(time.Hour)
	past:=now.Add(-time.Hour)
	cases:=[]struct{name,role string;trial,paid *time.Time;want string}{
		{"admin ignores trial","admin",nil,nil,"admin"},
		{"player cannot inherit creator trial","player",&future,nil,"player"},
		{"active creator trial","creator",&future,nil,"creator"},
		{"expired creator trial","creator",&past,nil,"player"},
		{"paid creator","creator",&past,&future,"creator"},
		{"expired paid period","creator",nil,&past,"player"},
	}
	for _,tc:=range cases{t.Run(tc.name,func(t *testing.T){
		if got:=effective(tc.role,tc.trial,tc.paid,now);got!=tc.want{t.Fatalf("effective()=%q want %q",got,tc.want)}
	})}
}
