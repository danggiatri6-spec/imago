package multiplayer

import (
	"bytes"
	"encoding/binary"
	"math"
	"testing"
	"time"
)

func TestDecodePacket(t *testing.T) {
	packet := make([]byte, 10)
	packet[0] = 1 | 0x80
	binary.LittleEndian.PutUint16(packet[1:3], uint16(int16(525)))
	binary.LittleEndian.PutUint16(packet[3:5], uint16(65456))
	binary.LittleEndian.PutUint16(packet[5:7], uint16(int16(410)))
	binary.LittleEndian.PutUint16(packet[7:9], 32768)
	packet[9] = 2
	packet = append(packet, 0x7f)
	state, err := decodePacket(packet)
	if err != nil { t.Fatal(err) }
	if math.Abs(state.position[0]-5.25)>0.001 || math.Abs(state.position[1]+0.8)>0.001 || math.Abs(state.position[2]-4.1)>0.001 {
		t.Fatalf("unexpected decoded position: %#v", state.position)
	}
	if math.Abs(state.yaw-math.Pi)>0.001 { t.Fatalf("unexpected yaw: %f",state.yaw) }
	if state.anim!="run" || !state.hasFace { t.Fatalf("unexpected state: %#v",state) }
}

func TestDecodePacketRejectsInvalidVersionAndAnimation(t *testing.T) {
	if _,err:=decodePacket(make([]byte,9)); err==nil { t.Fatal("expected short packet rejection") }
	packet:=make([]byte,10); packet[0]=2
	if _,err:=decodePacket(packet); err==nil { t.Fatal("expected version rejection") }
	packet[0]=1; packet[9]=255
	if _,err:=decodePacket(packet); err==nil { t.Fatal("expected animation rejection") }
}

func TestGuestAndRoomValidation(t *testing.T) {
	if !validGuest("c6a9bcb5-f62e-4f57-8f0a-80e5a1e1f5a2") { t.Fatal("valid UUID rejected") }
	if validGuest("self-abcdef") { t.Fatal("legacy short guest id accepted") }
	if !validDisplayName("Visitor 10") || validDisplayName(" ") { t.Fatal("display-name validation failed") }
	if !validSpaceTier("town") || validSpaceTier("root") { t.Fatal("space-tier validation failed") }
}

func TestTokenBucketEnforcesBurstAndRefills(t *testing.T) {
	now := time.Unix(100, 0)
	limiter := &tokenBucket{
		ratePerSecond: 2,
		burst: 2,
		tokens: 2,
		last: now,
	}
	if !limiter.allow(now) || !limiter.allow(now) {
		t.Fatal("initial burst should be allowed")
	}
	if limiter.allow(now) {
		t.Fatal("request beyond burst should be rejected")
	}
	if !limiter.allow(now.Add(500*time.Millisecond)) {
		t.Fatal("one token should refill after 500ms")
	}
	if limiter.allow(now.Add(500*time.Millisecond)) {
		t.Fatal("bucket should be empty after consuming refilled token")
	}
}\n
func TestSSEWireFormatUsesEventDelimiters(t *testing.T) {
	var data bytes.Buffer
	if err := writeSSEData(&data, []byte(`{"roomId":"town"}`)); err != nil {
		t.Fatal(err)
	}
	if got, want := data.String(), "data: {\"roomId\":\"town\"}\n\n"; got != want {
		t.Fatalf("unexpected SSE data frame: %q", got)
	}

	data.Reset()
	if err := writeSSEKeepalive(&data); err != nil {
		t.Fatal(err)
	}
	if got, want := data.String(), ": keep-alive\n\n"; got != want {
		t.Fatalf("unexpected SSE keepalive frame: %q", got)
	}
}
