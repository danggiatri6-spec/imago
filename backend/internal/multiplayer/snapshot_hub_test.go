package multiplayer

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"
)

func receiveSnapshot(t *testing.T, ch <-chan snapshotResult) snapshot {
	t.Helper()
	select {
	case got := <-ch:
		if got.err != nil { t.Fatalf("snapshot load failed: %v", got.err) }
		return got.snapshot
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
		case result := <-fast:
			if result.err != nil { t.Fatalf("snapshot load failed: %v", result.err) }
			latest = result.snapshot
		case <-deadline:
			t.Fatal("shared poller stalled behind slow subscriber")
		}
	}
	if latest.PeerCount < 2 { t.Fatalf("expected newer snapshot, got %d", latest.PeerCount) }
	if got := receiveSnapshot(t, slow); got.PeerCount < 1 {
		t.Fatalf("slow subscriber did not retain a snapshot: %#v", got)
	}
}

func TestSnapshotHubLoadErrorNotifiesSubscribersAndReleasesRoom(t *testing.T) {
	wantErr := errors.New("database unavailable")
	hub := newSnapshotHub(func(context.Context, string) (snapshot, error) {
		return snapshot{}, wantErr
	})
	ch, release, err := hub.subscribe("broken-room")
	if err != nil { t.Fatal(err) }
	defer release()
	select {
	case result := <-ch:
		if !errors.Is(result.err, wantErr) { t.Fatalf("expected load error %v, got %v", wantErr, result.err) }
	case <-time.After(time.Second):
		t.Fatal("subscriber was not notified about snapshot load failure")
	}
	if got := hub.roomCount(); got != 0 { t.Fatalf("failed room was not evicted: %d", got) }
}

func TestSnapshotHubNotifyPublishesWithoutWaitingForPollInterval(t *testing.T) {
	var loads atomic.Int32
	hub := newSnapshotHub(func(context.Context, string) (snapshot, error) {
		loads.Add(1)
		return snapshot{RoomID: "world:town", Peers: []peer{}, Messages: []message{}}, nil
	})
	updates, release, err := hub.subscribe("world:town")
	if err != nil { t.Fatal(err) }
	defer release()

	receiveSnapshot(t, updates)
	before := loads.Load()
	start := time.Now()
	hub.notify("world:town")

	select {
	case result := <-updates:
		if result.err != nil { t.Fatalf("snapshot load failed: %v", result.err) }
		if elapsed := time.Since(start); elapsed >= 500*time.Millisecond {
			t.Fatalf("notified snapshot took too long: %s", elapsed)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatal("room notification did not trigger an immediate snapshot")
	}
	if got := loads.Load(); got <= before {
		t.Fatalf("expected a new snapshot load after notify; before=%d after=%d", before, got)
	}
}
