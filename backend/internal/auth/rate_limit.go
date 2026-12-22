package auth

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"log"
	"net"
	"net/http"
	"strconv"
	"sync/atomic"
	"time"
)

const rateLimitPruneInterval = 10 * time.Minute

var lastRateLimitPruneUnix int64

// sourceKey returns a one-way hash of the TCP peer address. Proxy-supplied
// headers (X-Forwarded-For and friends) are deliberately ignored because any
// client can set them; a reverse proxy that should be trusted has to enforce
// its own per-IP limits.
func sourceKey(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil || host == "" {
		host = r.RemoteAddr
	}
	sum := sha256.Sum256([]byte(host))
	return "ip:" + hex.EncodeToString(sum[:8])
}

// recordAttempt increments the counter for (action, key) and returns the new
// attempt count plus the start of the current window.
func (s *Service) recordAttempt(ctx context.Context, action, key string, window time.Duration) (int, time.Time, error) {
	hash := sha256.Sum256([]byte(action + "\x00" + key))
	var attempts int
	var started time.Time
	err := s.DB.QueryRow(ctx, `
		INSERT INTO imago_auth_rate_limits(action, key_hash, window_started_at, attempts)
		VALUES ($1, $2, now(), 1)
		ON CONFLICT (action, key_hash) DO UPDATE SET
			attempts = CASE
				WHEN imago_auth_rate_limits.window_started_at <= now() - make_interval(secs => $3::double precision) THEN 1
				ELSE imago_auth_rate_limits.attempts + 1
			END,
			window_started_at = CASE
				WHEN imago_auth_rate_limits.window_started_at <= now() - make_interval(secs => $3::double precision) THEN now()
				ELSE imago_auth_rate_limits.window_started_at
			END,
			updated_at = now()
		RETURNING attempts, window_started_at
	`, action, hash[:], int64(window.Seconds())).Scan(&attempts, &started)
	if err != nil {
		return 0, time.Time{}, err
	}
	// Prune expired keys at most once per interval so high-volume auth requests
	// do not trigger a full-table delete on every call.
	nowUnix := time.Now().Unix()
	prev := atomic.LoadInt64(&lastRateLimitPruneUnix)
	if nowUnix-prev >= int64(rateLimitPruneInterval.Seconds()) &&
		atomic.CompareAndSwapInt64(&lastRateLimitPruneUnix, prev, nowUnix) {
		_, _ = s.DB.Exec(ctx, `DELETE FROM imago_auth_rate_limits WHERE window_started_at < now() - interval '1 day'`)
	}
	return attempts, started, nil
}

// checkRateLimit enforces both an account-keyed and a source-keyed budget.
// Keying only on the account let an attacker lock a victim out by burning
// their quota, while keying only on the source allowed unlimited credential
// stuffing across many accounts.
func (s *Service) checkRateLimit(w http.ResponseWriter, r *http.Request, action, accountKey string, limit int, window time.Duration) bool {
	return s.checkRateLimits(w, r, action, accountKey, limit, limit*3, window)
}

// checkRateLimits is checkRateLimit with an explicit per-source limit.
func (s *Service) checkRateLimits(w http.ResponseWriter, r *http.Request, action, accountKey string, accountLimit, sourceLimit int, window time.Duration) bool {
	budgets := []struct {
		key   string
		limit int
	}{
		{accountKey, accountLimit},
		{sourceKey(r), sourceLimit},
	}
	for _, budget := range budgets {
		attempts, started, err := s.recordAttempt(r.Context(), action, budget.key, window)
		if err != nil {
			log.Printf("auth rate limit check failed (action=%s): %v", action, err)
			writeError(w, http.StatusServiceUnavailable, "authentication temporarily unavailable")
			return false
		}
		if attempts > budget.limit {
			retry := int(time.Until(started.Add(window)).Seconds())
			if retry < 1 {
				retry = 1
			}
			w.Header().Set("Retry-After", strconv.Itoa(retry))
			writeError(w, http.StatusTooManyRequests, "too many attempts; try again later")
			return false
		}
	}
	return true
}
