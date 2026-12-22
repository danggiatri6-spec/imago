package multiplayer

import (
	"sync"
	"time"
)

// tokenBucket is a process-local aggregate limiter. It protects this API
// process and its database pool; edge/WAF per-IP limits are still required.
type tokenBucket struct {
	mu sync.Mutex
	ratePerSecond float64
	burst float64
	tokens float64
	last time.Time
}

func newTokenBucket(ratePerSecond, burst float64) *tokenBucket {
	if ratePerSecond <= 0 { ratePerSecond = 1 }
	if burst < 1 { burst = 1 }
	return &tokenBucket{
		ratePerSecond: ratePerSecond,
		burst: burst,
		tokens: burst,
		last: time.Now(),
	}
}

func (b *tokenBucket) allow(now time.Time) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	if now.After(b.last) {
		b.tokens += now.Sub(b.last).Seconds() * b.ratePerSecond
		if b.tokens > b.burst { b.tokens = b.burst }
		b.last = now
	}
	if b.tokens < 1 { return false }
	b.tokens--
	return true
}
