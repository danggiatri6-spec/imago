package multiplayer

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// keyedLimiter applies a per-key token bucket with a bounded key table.
// Keys are server-derived (signed room identity or client IP), never raw
// client-supplied display names or user IDs.
type keyedLimiter struct {
	mu            sync.Mutex
	buckets       map[string]*tokenBucket
	ratePerSecond float64
	burst         float64
	maxEntries    int
	lastSweep     time.Time
}

func newKeyedLimiter(ratePerSecond, burst float64, maxEntries int) *keyedLimiter {
	if maxEntries <= 0 {
		maxEntries = 4096
	}
	return &keyedLimiter{
		buckets:       make(map[string]*tokenBucket),
		ratePerSecond: ratePerSecond,
		burst:         burst,
		maxEntries:    maxEntries,
		lastSweep:     time.Now(),
	}
}

func (l *keyedLimiter) allow(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if now.Sub(l.lastSweep) > 2*time.Minute {
		for k, b := range l.buckets {
			if now.Sub(b.last) > 10*time.Minute {
				delete(l.buckets, k)
			}
		}
		l.lastSweep = now
	}
	b := l.buckets[key]
	if b == nil {
		if len(l.buckets) >= l.maxEntries {
			return false // fail closed when the tracking table is saturated
		}
		b = &tokenBucket{
			ratePerSecond: l.ratePerSecond,
			burst:         l.burst,
			tokens:        l.burst,
			last:          now,
		}
		l.buckets[key] = b
	}
	return b.allow(now)
}

func (l *keyedLimiter) size() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.buckets)
}

// clientIP returns the rate-limit source address. Proxy headers are only
// consulted when IMAGO_TRUST_PROXY_HEADERS=true (i.e. behind a trusted edge
// such as Render/Cloudflare); otherwise they are ignored because clients can
// forge X-Forwarded-For to bypass per-source limits.
func clientIP(r *http.Request, trustProxy bool) string {
	if trustProxy {
		for _, header := range []string{"CF-Connecting-IP", "X-Real-IP"} {
			if v := strings.TrimSpace(r.Header.Get(header)); v != "" {
				return normalizeIP(v)
			}
		}
		if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
			if first := strings.TrimSpace(strings.SplitN(xff, ",", 2)[0]); first != "" {
				return normalizeIP(first)
			}
		}
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err != nil || host == "" {
		return normalizeIP(r.RemoteAddr)
	}
	return normalizeIP(host)
}

func normalizeIP(raw string) string {
	s := strings.TrimSpace(raw)
	if ip := net.ParseIP(s); ip != nil {
		return ip.String()
	}
	if len(s) > 64 {
		return s[:64]
	}
	return s
}
