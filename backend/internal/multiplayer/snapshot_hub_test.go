package multiplayer

import (
	"context"
	"sync/atomic"
	"testing"
	"time"
)

func receiveSnapshot(t *testing.T, ch <-chan snapshot) snapshot {
	t.Helper()
	select {
	case got := <-ch:
		return got
	case <-time.After(2500 * time.Millisecond):
		t.Fatal("timed out waiting for room snapshot")
		return snapshot{}
	}
}

func TestSnapshotHubSharesRoomPollerAndCleansUp(t *testing.T) {
	var loads atomic.Int32
	hub := newSnapshotHub(func(_ context.Context, room string) (snapshot, error) {
		loads.Add(1)
		return snapshot{RoomID: room, PeerCount: 1, Peers: []peer{}, Messages: []message{}}, nil
	})

	first, releaseFirst, err := hub.subscribe("world:town")
	if err != nil { t.Fatal(err) }
	if got := receiveSnapshot(t, first); got.RoomID != "world:town" {
		t.Fatalf("unexpected first snapshot room: %q", got.RoomID)
	}
	second, releaseSecond, err := hub.subscribe("world:town")
	if err != nil { t.Fatal(err) }
	receiveSnapshot(t, first)
	if got := receiveSnapshot(t, second); got.RoomID != "world:town" {
		t.Fatalf("unexpected second snapshot room: %q", got.RoomID)
	}
	if got := loads.Load(); got < 2 || got > 3 {
		t.Fatalf("expected one shared poller, observed %d loads", got)
	}
	if got := hub.roomCount(); got != 1 { t.Fatalf("expected one active room, got %d", got) }

	releaseFirst()
	if got := hub.roomCount(); got != 1 { t.Fatalf("room removed while a subscriber remained: %d", got) }
	releaseSecond()
	if got := hub.roomCount(); got != 0 { t.Fatalf("room cache not cleaned up: %d", got) }
	// Idempotent release must be safe.
	releaseSecond()
}

func TestSnapshotHubSlowSubscriberDoesNotBlockOthers(t *testing.T) {
	var loads atomic.Int32
	hub := newSnapshotHub(func(_ context.Context, room string) (snapshot, error) {
		n := loads.Add(1)
		return snapshot{RoomID: room, PeerCount: int(n)}, nil
	})
	slow, releaseSlow, err := hub.subscribe("slow-room")
	if err != nil { t.Fatal(err) }
	defer releaseSlow()
	fast, releaseFast, err := hub.subscribe("slow-room")
	if err != nil { t.Fatal(err) }
	defer releaseFast()

	first := receiveSnapshot(t, fast)
	// Leave the slow subscriber unread while the shared poller continues.
	var latest snapshot
	deadline := time.After(2500 * time.Millisecond)
	for latest.PeerCount <= first.PeerCount {
		select {
		case latest = <-fast:
		case <-deadline:
			t.Fatal("shared poller stalled behind slow subscriber")
		}
	}
	if latest.PeerCount < 2 { t.Fatalf("expected newer snapshot, got %d", latest.PeerCount) }
	if got := receiveSnapshot(t, slow); got.PeerCount < 1 {
		t.Fatalf("slow subscriber did not retain a snapshot: %#v", got)
	}
}
