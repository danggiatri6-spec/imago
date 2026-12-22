package auth

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

const (
	passwordResetTokenTTL = time.Hour
	minPasswordRunes      = 10
	maxPasswordBytes      = 72
)

func validatePassword(password string) string {
	if utf8.RuneCountInString(password) < minPasswordRunes {
		return "password must be at least 10 characters and include uppercase, lowercase, a digit, and a special character"
	}
	if len(password) > maxPasswordBytes {
		return "password must be at most 72 bytes"
	}
	var hasUpper, hasLower, hasDigit, hasSpecial bool
	for _, r := range password {
		switch {
		case unicode.IsUpper(r):
			hasUpper = true
		case unicode.IsLower(r):
			hasLower = true
		case unicode.IsDigit(r):
			hasDigit = true
		case !unicode.IsSpace(r):
			hasSpecial = true
		}
	}
	if !hasUpper || !hasLower || !hasDigit || !hasSpecial {
		return "password must include uppercase, lowercase, a digit, and a special character"
	}
	return ""
}

func (s *Service) sendPasswordResetEmail(ctx context.Context, email, token string) error {
	if !s.mailConfigured() {
		return errors.New("email delivery is not configured")
	}
	resetURL := strings.TrimRight(s.PublicAPIURL, "/") + "/api/auth/password-reset/reset?token=" + url.QueryEscape(token)
	payload := map[string]any{
		"from":    s.ResendFromEmail,
		"to":      []string{email},
		"subject": "Reset your Imago password",
		"text":    "Reset your Imago password using this one-time link (valid for 1 hour): " + resetURL + "\n\nIf you did not request this, you can ignore this email.",
		"html": fmt.Sprintf(
			"<p>We received a request to reset your Imago password.</p><p><a href=\"%s\">Reset your password</a></p><p>This one-time link expires in 1 hour. If you did not request this, you can safely ignore this email.</p>",
			html.EscapeString(resetURL),
		),
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+s.ResendAPIKey)
	req.Header.Set("Content-Type", "application/json")
	resp, err := (&http.Client{Timeout: 12 * time.Second}).Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		response, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return fmt.Errorf("email provider returned %s: %s", resp.Status, strings.TrimSpace(string(response)))
	}
	return nil
}

func (s *Service) passwordResetRequest(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var in struct {
		Email string `json:"email"`
	}
	if !decode(w, r, &in) {
		return
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if !validEmail(email) {
		writeError(w, http.StatusBadRequest, "invalid email")
		return
	}
	if !s.checkRateLimits(w, r, "register", "password-reset:"+email, 3, 10, time.Hour) {
		return
	}
	if !s.mailConfigured() {
		writeError(w, http.StatusServiceUnavailable, "email delivery is not configured")
		return
	}
	var userID string
	err := s.DB.QueryRow(r.Context(), `
		SELECT id::text FROM imago_users
		WHERE email=$1 AND account_status='active'
	`, email).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, http.StatusAccepted, map[string]string{
			"status":  "password_reset_if_needed",
			"message": "If the account exists, a password reset email will be sent.",
		})
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "database unavailable")
		return
	}
	raw, hash, err := newToken()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create reset token")
		return
	}
	tx, err := s.DB.Begin(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "database unavailable")
		return
	}
	defer tx.Rollback(r.Context())
	if _, err = tx.Exec(r.Context(), `
		UPDATE imago_password_reset_tokens SET consumed_at=now()
		WHERE user_id=$1 AND consumed_at IS NULL
	`, userID); err != nil {
		writeError(w, http.StatusInternalServerError, "could not create reset token")
		return
	}
	if _, err = tx.Exec(r.Context(), `
		INSERT INTO imago_password_reset_tokens(token_hash, user_id, expires_at)
		VALUES($1, $2, now() + make_interval(secs => $3))
	`, hash, userID, passwordResetTokenTTL.Seconds()); err != nil {
		writeError(w, http.StatusInternalServerError, "could not create reset token")
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		writeError(w, http.StatusInternalServerError, "could not create reset token")
		return
	}
	if err = s.sendPasswordResetEmail(r.Context(), email, raw); err != nil {
		log.Printf("send password reset email failed for %s: %v", email, err)
		writeError(w, http.StatusBadGateway, "email delivery failed; try again later")
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{
		"status":  "password_reset_if_needed",
		"message": "If the account exists, a password reset email will be sent.",
	})
}

func validResetToken(token string) bool {
	if len(token) != 64 {
		return false
	}
	_, err := hex.DecodeString(token)
	return err == nil
}

func (s *Service) passwordResetPrompt(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Frame-Options", "DENY")
	token := strings.TrimSpace(r.URL.Query().Get("token"))
	if !validResetToken(token) {
		http.Error(w, "Invalid or expired password reset link.", http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = fmt.Fprintf(w, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reset Imago password</title><body><main><h1>Reset your Imago password</h1><p>Choose a new password (at least 10 characters, max 72 bytes, with uppercase, lowercase, a digit, and a special character). Existing sessions will be signed out.</p><form method="post" action="/api/auth/password-reset/confirm"><input type="hidden" name="token" value="%s"><label>New password <input type="password" name="password" minlength="10" maxlength="72" required autocomplete="new-password"></label><button type="submit">Set new password</button></form></main></body></html>`, html.EscapeString(token))
}

func (s *Service) passwordResetConfirm(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	if err := r.ParseForm(); err != nil {
		s.redirectPasswordReset(w, r, false)
		return
	}
	token := strings.TrimSpace(r.FormValue("token"))
	password := r.FormValue("password")
	if !validResetToken(token) || validatePassword(password) != "" {
		s.redirectPasswordReset(w, r, false)
		return
	}
	sum := sha256.Sum256([]byte(token))
	tx, err := s.DB.Begin(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "database unavailable")
		return
	}
	defer tx.Rollback(r.Context())
	var userID string
	err = tx.QueryRow(r.Context(), `
		SELECT user_id::text FROM imago_password_reset_tokens
		WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at>now()
		FOR UPDATE
	`, sum[:]).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		s.redirectPasswordReset(w, r, false)
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not reset password")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not reset password")
		return
	}
	if _, err = tx.Exec(r.Context(), `
		UPDATE imago_password_reset_tokens SET consumed_at=now()
		WHERE user_id=$1 AND consumed_at IS NULL
	`, userID); err != nil {
		writeError(w, http.StatusInternalServerError, "could not reset password")
		return
	}
	if _, err = tx.Exec(r.Context(), `
		UPDATE imago_users SET password_hash=$2, updated_at=now() WHERE id=$1
	`, userID, string(hash)); err != nil {
		writeError(w, http.StatusInternalServerError, "could not reset password")
		return
	}
	if _, err = tx.Exec(r.Context(), `
		UPDATE imago_sessions SET revoked_at=now()
		WHERE user_id=$1 AND revoked_at IS NULL
	`, userID); err != nil {
		writeError(w, http.StatusInternalServerError, "could not reset password")
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		writeError(w, http.StatusInternalServerError, "could not reset password")
		return
	}
	s.redirectPasswordReset(w, r, true)
}

func (s *Service) redirectPasswordReset(w http.ResponseWriter, r *http.Request, success bool) {
	if !safeHTTPSBase(s.PublicWebURL) {
		status := "failed"
		if success {
			status = "reset"
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": status})
		return
	}
	result := "0"
	if success {
		result = "1"
	}
	target := strings.TrimRight(s.PublicWebURL, "/") + "/?password_reset=" + result
	http.Redirect(w, r, target, http.StatusSeeOther)
}
