package auth

import (
	"crypto/sha256"
	"net/http"
	"strconv"
	"sync/atomic"
	"time"
)

const rateLimitPruneInterval = 10 * time.Minute

var lastRateLimitPruneUnix int64

// checkRateLimit stores only a one-way hash of the normalized account key.
// It deliberately does not trust proxy-supplied client IP headers.
func (s *Service) checkRateLimit(w http.ResponseWriter, r *http.Request, action, accountKey string, limit int, window time.Duration) bool {
	key := sha256.Sum256([]byte(action + "\x00" + accountKey))
	var attempts int
	var started time.Time
	err := s.DB.QueryRow(r.Context(), `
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
	`, action, key[:], int64(window.Seconds())).Scan(&attempts, &started)
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, "authentication temporarily unavailable")
		return false
	}
	// Prune expired keys at most once per interval so high-volume auth requests
	// do not trigger a full-table delete on every call.
	nowUnix := time.Now().Unix()
	prev := atomic.LoadInt64(&lastRateLimitPruneUnix)
	if nowUnix-prev >= int64(rateLimitPruneInterval.Seconds()) &&
		atomic.CompareAndSwapInt64(&lastRateLimitPruneUnix, prev, nowUnix) {
		_, _ = s.DB.Exec(r.Context(), `DELETE FROM imago_auth_rate_limits WHERE window_started_at < now() - interval '1 day'`)
	}
	if attempts > limit {
		retry := int(time.Until(started.Add(window)).Seconds())
		if retry < 1 { retry = 1 }
		w.Header().Set("Retry-After", strconv.Itoa(retry))
		writeError(w, http.StatusTooManyRequests, "too many attempts; try again later")
		return false
	}
	return true
}

