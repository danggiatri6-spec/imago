package multiplayer

import (
	"context"
	"errors"
	"sync"
	"time"
)

const (
	maxSnapshotRooms = 256
	snapshotInterval = time.Second
	snapshotLoadTimeout = 3 * time.Second
)

var errSnapshotCapacity = errors.New("room snapshot capacity reached")

type snapshotLoader func(context.Context, string) (snapshot, error)

type snapshotResult struct {
	snapshot snapshot
	err error
}

type snapshotRoom struct {
	cancel context.CancelFunc
	subs map[chan snapshotResult]struct{}
	wake chan struct{}
}

type snapshotHub struct {
	mu sync.Mutex
	rooms map[string]*snapshotRoom
	load snapshotLoader
}

func newSnapshotHub(load snapshotLoader) *snapshotHub {
	return &snapshotHub{rooms: make(map[string]*snapshotRoom), load: load}
}

// subscribe shares one polling loop among all SSE clients in a room.
// The returned release function is idempotent. Subscriber channels are never
// closed; cancellation is driven by the request context and release function.
func (h *snapshotHub) subscribe(room string) (<-chan snapshotResult, func(), error) {
	ch := make(chan snapshotResult, 1)
	h.mu.Lock()
	entry := h.rooms[room]
	if entry == nil {
		if len(h.rooms) >= maxSnapshotRooms {
			h.mu.Unlock()
			return nil, nil, errSnapshotCapacity
		}
		ctx, cancel := context.WithCancel(context.Background())
		entry = &snapshotRoom{cancel: cancel, subs: make(map[chan snapshotResult]struct{}), wake: make(chan struct{}, 1)}
		h.rooms[room] = entry
		go h.run(ctx, room, entry)
	}
	entry.subs[ch] = struct{}{}
	h.mu.Unlock()

	var once sync.Once
	release := func() {
		once.Do(func() {
			h.mu.Lock()
			if current := h.rooms[room]; current == entry {
				delete(current.subs, ch)
				if len(current.subs) == 0 {
					delete(h.rooms, room)
					current.cancel()
				}
			}
			h.mu.Unlock()
		})
	}
	return ch, release, nil
}


 // notify requests an immediate coalesced snapshot after a room write.
 // The periodic poll remains as a cross-process fallback.
 func (h *snapshotHub) notify(room string) {
 	h.mu.Lock()
 	entry := h.rooms[room]
 	if entry != nil {
 		select {
 		case entry.wake <- struct{}{}:
 		default:
 		}
 	}
 	h.mu.Unlock()
 }

func (h *snapshotHub) run(ctx context.Context, room string, entry *snapshotRoom) {
	ticker := time.NewTicker(snapshotInterval)
	defer ticker.Stop()
	poll := func() bool {
		loadCtx, cancel := context.WithTimeout(ctx, snapshotLoadTimeout)
		snap, err := h.load(loadCtx, room)
		cancel()
		h.mu.Lock()
		defer h.mu.Unlock()
		if h.rooms[room] != entry {
			return false
		}
		if err != nil {
			delete(h.rooms, room)
			for ch := range entry.subs {
				select {
				case ch <- snapshotResult{err: err}:
				default:
					select { case <-ch: default: }
					select { case ch <- snapshotResult{err: err}: default: }
				}
			}
			entry.cancel()
			return false
		}
		for ch := range entry.subs {
			// Keep only the newest state. A slow SSE writer must never block
			// the shared poller or other subscribers.
			select {
			case ch <- snapshotResult{snapshot: snap}:
			default:
				select { case <-ch: default: }
				select { case ch <- snapshotResult{snapshot: snap}: default: }
			}
		}
		return true
	}
	if !poll() { return }
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if !poll() { return }
		case <-entry.wake:
			if !poll() { return }
		}
	}
}

func (h *snapshotHub) roomCount() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.rooms)
}
