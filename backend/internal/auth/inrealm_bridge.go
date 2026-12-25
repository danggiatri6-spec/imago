package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

type inRealmExportClaims struct {
	SourceSceneID string `json:"source_scene_id"`
	SourceOwnerID string `json:"source_owner_id"`
	Issuer    string   `json:"iss"`
	Audience  string   `json:"aud"`
	Subject   string   `json:"sub"`
	Role      string   `json:"role"`
	Scope     []string `json:"scope"`
	IssuedAt  int64    `json:"iat"`
	ExpiresAt int64    `json:"exp"`
	TokenID   string   `json:"jti"`
}

// issueInRealmExportToken exchanges the authenticated Imago session for a
// short-lived, narrowly scoped token. The signing secret is shared only by
// the Imago API and InRealm Cloud API; it is never returned to the browser.
func (s *Service) issueInRealmExportToken(w http.ResponseWriter, r *http.Request) {
	var request struct { SourceSceneID string `json:"sourceSceneId"` }
	if !decode(w, r, &request) { return }
	request.SourceSceneID = strings.TrimSpace(request.SourceSceneID)
	if request.SourceSceneID == "" || len(request.SourceSceneID) > 128 {
		writeError(w, http.StatusBadRequest, "sourceSceneId is required")
		return
	}
	user, ok := UserFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	if user.EffectiveRole != "creator" && user.EffectiveRole != "admin" {
		writeError(w, http.StatusForbidden, "Creator or Admin role required")
		return
	}
	var sourceOwnerID string
	err := s.DB.QueryRow(r.Context(), `SELECT owner_user_id::text FROM imago_spaces WHERE id::text=$1 OR slug=$1 LIMIT 1`, request.SourceSceneID).Scan(&sourceOwnerID)
	if err != nil {
		writeError(w, http.StatusNotFound, "Imago scene not found")
		return
	}
	if user.EffectiveRole == "creator" && sourceOwnerID != user.ID {
		writeError(w, http.StatusForbidden, "Creator can only export scenes they own")
		return
	}
	if len(s.InRealmBridgeSecret) < 32 {
		writeError(w, http.StatusServiceUnavailable, "InRealm scene bridge is not configured")
		return
	}

	rawID, _, err := newToken()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create export authorization")
		return
	}
	now := time.Now().UTC()
	claims := inRealmExportClaims{
		SourceSceneID: request.SourceSceneID,
		SourceOwnerID: sourceOwnerID,
		Issuer: "imago",
		Audience: "inrealm-scene-bridge",
		Subject: user.ID,
		Role: user.EffectiveRole,
		Scope: []string{"scene:write"},
		IssuedAt: now.Unix(),
		ExpiresAt: now.Add(90 * time.Second).Unix(),
		TokenID: rawID,
	}
	payload, err := json.Marshal(claims)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create export authorization")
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
		"sourceSceneId": request.SourceSceneID,
		"sourceOwnerId": sourceOwnerID,
	})
}
