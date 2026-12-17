package assets

import (
	"testing"
)

func TestInspectImageRejectsNonImageAndOversizeDimensions(t *testing.T) {
	if _,_,_,err:=inspectImage([]byte("not an image"));err==nil { t.Fatal("expected invalid image error") }
	png:=[]byte{0x89,'P','N','G',13,10,26,10,0,0,0,13,'I','H','D','R',0,0,0,1,0,0,0,1}
	if ct,w,h,err:=inspectImage(png);err!=nil||ct!="image/png"||w!=1||h!=1 { t.Fatalf("unexpected png result: %q %d %d %v",ct,w,h,err) }
	large:=append([]byte{},png...);large[16]=0x20;large[17]=0x01
	if _,_,_,err:=inspectImage(large);err==nil { t.Fatal("expected dimension limit error") }
}
