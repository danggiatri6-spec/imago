package rooms

import "testing"

func TestValidatePacket(t *testing.T) {
	valid := []byte{1,0,0,0,0,0,0,0,0,0}
	if err := validatePacket(valid); err != nil { t.Fatalf("valid packet rejected: %v",err) }
	cases := [][]byte{
		{},
		{2,0,0,0,0,0,0,0,0,0},
		{1,0,0,0,0,0,0,0,0,7},
		{1,0,0,0,0,0,0,0,0,0,1},
	}
	for i, packet := range cases {
		if err := validatePacket(packet); err == nil { t.Errorf("case %d should be rejected",i) }
	}
}

func TestDecodePacket(t *testing.T) {
	packet := []byte{1,100,0,200,0,44,1,0,64,1}
	var p peer
	if err := decodePacket(packet,&p); err != nil { t.Fatal(err) }
	if p.Position != [3]float64{1,2,3} { t.Fatalf("unexpected position: %#v",p.Position) }
	if p.AnimState != "walk" { t.Fatalf("unexpected animation: %s",p.AnimState) }
	if p.Yaw <= 0 { t.Fatal("expected positive yaw") }
}
