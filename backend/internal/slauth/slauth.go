// Package slauth verifies InRealm SL Viewer requests.
//
// The viewer authenticates with four headers:
//
//	X-InRealm-SL-Avatar-UUID
//	X-InRealm-SL-Username
//	X-InRealm-SL-Timestamp
//	X-InRealm-SL-Signature
//
// plus, when nonces are required, a single-use
//
//	X-InRealm-SL-Nonce
//
// The signature is HMAC-SHA256 over
//
//	METHOD|PATH|sha256(body)|avatarUuid|username|timestamp|nonce
//
// Nonces make a captured request unusable a second time inside the clock-skew
// window; the previous implementation only checked the timestamp.
package slauth

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// MaxClockSkewSec is the accepted timestamp drift in either direction.
	MaxClockSkewSec = 300
	// NonceTTL must cover the full skew window so a replay cannot outlive it.
	NonceTTL = 10 * time.Minute
	// MinNonceLen keeps the nonce space large enough to avoid collisions.
	MinNonceLen = 16
	// MaxNonceLen bounds the stored value.
	MaxNonceLen = 128
	// MaxSignedBodyBytes bounds how much of the body is hashed and buffered.
	MaxSignedBodyBytes = 4 << 20

	HeaderAvatarUUID = "X-InRealm-SL-Avatar-UUID"
	HeaderUsername   = "X-InRealm-SL-Username"
	HeaderTimestamp  = "X-InRealm-SL-Timestamp"
	HeaderSignature  = "X-InRealm-SL-Signature"
	HeaderNonce      = "X-InRealm-SL-Nonce"
)

// NonceStore records single-use nonces.
type NonceStore interface {
	// Consume stores the nonce and reports whether it had not been used
	// before. An error must be treated as "deny" by the caller.
	Consume(ctx context.Context, avatarUUID, nonce string, ttl time.Duration) (bool, error)
}

// Verifier checks viewer signatures.
type Verifier struct {
	// Secret is the shared viewer secret. An empty secret disables
	// verification and every caller must then fail closed.
	Secret string
	// RequireNonce rejects requests without a single-use nonce header.
	RequireNonce bool
	// Nonces stores consumed nonces. When nil and RequireNonce is true,
	// verification fails closed.
	Nonces NonceStore
}

// DBNonceStore keeps consumed nonces in PostgreSQL so every API instance
// shares the same replay window.
type DBNonceStore struct {
	DB *pgxpool.Pool
}

var noncePruneCounter atomic.Uint64

// Consume inserts the hashed nonce; a conflict means it was already used.
func (s DBNonceStore) Consume(ctx context.Context, avatarUUID, nonce string, ttl time.Duration) (bool, error) {
	if s.DB == nil {
		return false, context.Canceled
	}
	sum := sha256.Sum256([]byte(avatarUUID + "\x00" + nonce))
	tag, err := s.DB.Exec(ctx, `
		INSERT INTO imago_inrealm_sl_nonces(nonce_hash, avatar_uuid, expires_at)
		VALUES($1, $2, now() + make_interval(secs => $3::double precision))
		ON CONFLICT (nonce_hash) DO NOTHING
	`, sum[:], avatarUUID, ttl.Seconds())
	if err != nil {
		return false, err
	}
	// Opportunistic pruning: roughly every 500th request.
	if noncePruneCounter.Add(1)%500 == 0 {
		_, _ = s.DB.Exec(ctx, `DELETE FROM imago_inrealm_sl_nonces WHERE expires_at < now()`)
	}
	return tag.RowsAffected() == 1, nil
}

// NormalizeUsername lowercases an SL name and folds "first last" into the
// "first.last" form used for lookups.
func NormalizeUsername(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" {
		return ""
	}
	parts := strings.Fields(s)
	if len(parts) >= 2 {
		return parts[0] + "." + parts[1]
	}
	s = parts[0]
	if !strings.Contains(s, ".") {
		return s + ".resident"
	}
	return s
}


// singleHeaderValue rejects missing required headers and ambiguous duplicate
// security headers. net/http Header.Get silently selects one value when a
// request contains repeated fields, which can differ across intermediaries.
func singleHeaderValue(r *http.Request, name string, required bool) (string, bool) {
	values := r.Header.Values(name)
	if len(values) == 0 {
		return "", !required
	}
	if len(values) != 1 {
		return "", false
	}
	return strings.TrimSpace(values[0]), true
}

// Verify checks the signature (and, when required, the nonce) for a request
// that already carries a validated avatar UUID and normalized username.
// It returns false when the request must be rejected.
func (v *Verifier) Verify(ctx context.Context, r *http.Request, avatarUUID, username string) bool {
	if v == nil || v.Secret == "" {
		return false
	}
	avatarHeader, ok := singleHeaderValue(r, HeaderAvatarUUID, true)
	if !ok || !strings.EqualFold(avatarHeader, avatarUUID) || avatarUUID == "" {
		return false
	}
	usernameHeader, ok := singleHeaderValue(r, HeaderUsername, true)
	if !ok || NormalizeUsername(usernameHeader) != username || username == "" {
		return false
	}
	tsStr, ok := singleHeaderValue(r, HeaderTimestamp, true)
	if !ok {
		return false
	}
	sigValue, ok := singleHeaderValue(r, HeaderSignature, true)
	if !ok {
		return false
	}
	sigHex := strings.ToLower(sigValue)
	ts, err := strconv.ParseInt(tsStr, 10, 64)
	if err != nil || sigHex == "" {
		return false
	}
	diff := time.Now().Unix() - ts
	if diff < -MaxClockSkewSec || diff > MaxClockSkewSec {
		return false
	}
	nonce, ok := singleHeaderValue(r, HeaderNonce, v.RequireNonce)
	if !ok {
		return false
	}
	if v.RequireNonce && (len(nonce) < MinNonceLen || len(nonce) > MaxNonceLen) {
		return false
	}

	var bodyBytes []byte
	if r.Body != nil {
		b, readErr := io.ReadAll(io.LimitReader(r.Body, MaxSignedBodyBytes+1))
		if readErr != nil || len(b) > MaxSignedBodyBytes {
			return false
		}
		bodyBytes = b
		r.Body = io.NopCloser(bytes.NewReader(bodyBytes))
	}
	bodySum := sha256.Sum256(bodyBytes)
	payload := r.Method + "|" + r.URL.Path + "|" + hex.EncodeToString(bodySum[:]) +
		"|" + avatarUUID + "|" + username + "|" + tsStr + "|" + nonce
	mac := hmac.New(sha256.New, []byte(v.Secret))
	mac.Write([]byte(payload))
	expected := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(sigHex), []byte(expected)) {
		return false
	}

	if v.RequireNonce {
		if v.Nonces == nil {
			return false
		}
		fresh, err := v.Nonces.Consume(ctx, avatarUUID, nonce, NonceTTL)
		if err != nil || !fresh {
			return false
		}
	}
	return true
}
