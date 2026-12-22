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

type snapshotResult struct {\n\tsnapshot snapshot\n\terr error\n}\n\ntype snapshotRoom struct {
	cancel context.CancelFunc
	subs map[chan snapshotResult]struct{}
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
		entry = &snapshotRoom{cancel: cancel, subs: make(map[chan snapshotResult]struct{})}
		h.rooms[room] = entry
		go h.run(ctx, room, entry)
	}
	entry.subs[ch] = struct{}{}
	h.mu.Unlock()

	var once sync.Once
	release := func() {
		once.Do(func() {
			h.mu.Lock()
			current := h.rooms[room]
			if current == entry {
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

func (h *snapshotHub) run(ctx context.Context, room string, entry *snapshotRoom) {
	ticker := time.NewTicker(snapshotInterval)
	defer ticker.Stop()
	poll := func() {
		loadCtx, cancel := context.WithTimeout(ctx, snapshotLoadTimeout)
		snap, err := h.load(loadCtx, room)
		cancel()
		if err != nil {
			h.mu.Lock()
			if h.rooms[room] == entry {
				delete(h.rooms, room)
				for ch := range entry.subs {
					select { case ch <- snapshotResult{err: err}: default: }
				}
				entry.cancel()
			}
			h.mu.Unlock()
			return
		}
		h.mu.Lock()
		defer h.mu.Unlock()
		if h.rooms[room] != entry {
			return
		}
		for ch := range entry.subs {
			// Keep only the newest state. A slow SSE writer must never block
			// the shared poller or other subscribers.
			select {
			case ch <- snapshotResult{snapshot: snap}:
			default:
				select {
				case <-ch:
				default:
				}
				select {
				case ch <- snap:
				default:
				}
			}
		}
	}
	poll()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			poll()
		}
	}
}

func (h *snapshotHub) roomCount() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.rooms)
}
