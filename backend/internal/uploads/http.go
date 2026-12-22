package uploads

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
)

const tokenTTL = 5 * time.Minute

// Handler issues short-lived HMAC tokens that authorize the Cloudflare Worker
// presign endpoint. The Worker verifies the exact same token format with
// PRESIGN_TOKEN_SECRET, so an unauthenticated caller cannot mint presigned
// R2 upload URLs.
type Handler struct {
	Secret string
}

type tokenPayload struct {
	Sub string `json:"sub"`
	Iat int64  `json:"iat"`
	Exp int64  `json:"exp"`
	Jti string `json:"jti"`
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.Handle("POST /api/upload/presign-token", require(http.HandlerFunc(h.issueToken)))
}

func (h *Handler) issueToken(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || u.ID == "" {
		fail(w, http.StatusUnauthorized, "authentication required")
		return
	}
	secret := strings.TrimSpace(h.Secret)
	if secret == "" {
		fail(w, http.StatusServiceUnavailable, "upload presign is not configured")
		return
	}
	jtiBytes := make([]byte, 12)
	if _, err := rand.Read(jtiBytes); err != nil {
		fail(w, http.StatusInternalServerError, "could not issue upload token")
		return
	}
	now := time.Now().UTC()
	payload := tokenPayload{
		Sub: u.ID,
		Iat: now.Unix(),
		Exp: now.Add(tokenTTL).Unix(),
		Jti: hex.EncodeToString(jtiBytes),
	}
	rawPayload, err := json.Marshal(payload)
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not issue upload token")
		return
	}
	payloadPart := base64.RawURLEncoding.EncodeToString(rawPayload)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(payloadPart))
	signature := hex.EncodeToString(mac.Sum(nil))

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]any{
		"token":     payloadPart + "." + signature,
		"expiresIn": int(tokenTTL.Seconds()),
	})
}

func fail(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
