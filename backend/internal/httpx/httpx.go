// Package httpx holds the small HTTP/JSON/UUID helpers that used to be copied
// into almost every backend package. Keeping a single implementation avoids
// security fixes being applied to one copy and missed in another.
package httpx

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
)

// DefaultMaxBodyBytes is the request body cap used by most JSON endpoints.
const DefaultMaxBodyBytes int64 = 16 << 10

// IsUUID reports whether s is a canonical 36-character UUID string.
func IsUUID(s string) bool {
	if len(s) != 36 {
		return false
	}
	for i := 0; i < 36; i++ {
		c := s[i]
		switch i {
		case 8, 13, 18, 23:
			if c != '-' {
				return false
			}
		default:
			if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
				return false
			}
		}
	}
	return true
}

// NewUUID returns a random RFC 4122 version 4 UUID string.
func NewUUID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	h := hex.EncodeToString(b[:])
	return h[:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:], nil
}

// NewID is a compatibility alias for NewUUID.
func NewID() (string, error) { return NewUUID() }

// WriteJSON writes v as a JSON response with the given status code.
func WriteJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// WriteError writes a {"error": message} JSON response.
func WriteError(w http.ResponseWriter, status int, message string) {
	WriteJSON(w, status, map[string]string{"error": message})
}

// Fail is an alias for WriteError kept for readability at call sites.
func Fail(w http.ResponseWriter, status int, message string) { WriteError(w, status, message) }

// Respond is an alias for WriteJSON kept for readability at call sites.
func Respond(w http.ResponseWriter, status int, v any) { WriteJSON(w, status, v) }

// Decode reads exactly one JSON object from the request body into dst.
// Unknown fields are rejected, the body is capped at maxBytes (use
// DefaultMaxBodyBytes when no specific limit applies) and trailing data is
// treated as an error. It writes the error response itself and returns false
// when the body is not acceptable.
func Decode(w http.ResponseWriter, r *http.Request, dst any, maxBytes int64) bool {
	if maxBytes <= 0 {
		maxBytes = DefaultMaxBodyBytes
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return false
	}
	if err := dec.Decode(new(any)); !errors.Is(err, io.EOF) {
		WriteError(w, http.StatusBadRequest, "request must contain one JSON object")
		return false
	}
	return true
}

// DecodeDefault decodes with DefaultMaxBodyBytes.
func DecodeDefault(w http.ResponseWriter, r *http.Request, dst any) bool {
	return Decode(w, r, dst, DefaultMaxBodyBytes)
}
