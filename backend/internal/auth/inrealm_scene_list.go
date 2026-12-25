package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"time"
)

// issueInRealmSceneListToken creates a one-use read token for the InRealm
// Owner/Admin console. Creators can list their own imported scenes; Admins
// (including configured super-admin accounts) can list all Imago-owned scenes.
func (s *Service) issueInRealmSceneListToken(w http.ResponseWriter, r *http.Request) {
	user, ok := UserFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	if user.EffectiveRole != "creator" && user.EffectiveRole != "admin" {
		writeError(w, http.StatusForbidden, "Creator or Admin role required")
		return
	}
	if len(s.InRealmBridgeSecret) < 32 {
		writeError(w, http.StatusServiceUnavailable, "InRealm scene bridge is not configured")
		return
	}

	sourceOwnerID := user.ID
	if user.EffectiveRole == "admin" {
		sourceOwnerID = "*"
	}
	rawID, _, err := newToken()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create scene-list authorization")
		return
	}
	now := time.Now().UTC()
	claims := inRealmExportClaims{
		SourceSceneID: "*",
		SourceOwnerID: sourceOwnerID,
		Issuer: "imago",
		Audience: "inrealm-scene-bridge",
		Subject: user.ID,
		Role: user.EffectiveRole,
		Scope: []string{"scene:read"},
		IssuedAt: now.Unix(),
		ExpiresAt: now.Add(90 * time.Second).Unix(),
		TokenID: rawID,
	}
	payload, err := json.Marshal(claims)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create scene-list authorization")
		return
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	mac := hmac.New(sha256.New, []byte(s.InRealmBridgeSecret))
	_, _ = mac.Write([]byte(encoded))
	token := encoded + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	writeJSON(w, http.StatusOK, map[string]any{
		"token": token,
		"tokenType": "Bearer",
		"expiresIn": 90,
		"userId": user.ID,
		"role": user.EffectiveRole,
	})
}
