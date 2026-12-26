package auth

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *Service) mailConfigured() bool {
	return strings.TrimSpace(s.ResendAPIKey) != "" &&
		strings.TrimSpace(s.ResendFromEmail) != "" &&
		safeHTTPSBase(s.PublicAPIURL)
}

func safeHTTPSBase(raw string) bool {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	return err == nil && parsed.Scheme == "https" && parsed.Hostname() != "" &&
		parsed.User == nil && parsed.RawQuery == "" && parsed.Fragment == ""
}

func (s *Service) sendVerificationEmail(ctx context.Context, email, token string) error {
	if !s.mailConfigured() { return errors.New("email delivery is not configured") }
	verifyURL := strings.TrimRight(s.PublicAPIURL, "/") + "/api/auth/verify-email?token=" + url.QueryEscape(token)
	payload := map[string]any{
		"from": s.ResendFromEmail,
		"to": []string{email},
		"subject": "Verify your Inrealm account",
		"text": "Verify your Inrealm account using this one-time link (valid for 24 hours): " + verifyURL,
		"html": fmt.Sprintf("<p>Welcome to Inrealm.</p><p><a href=\"%s\">Verify your email address</a></p><p>This one-time link expires in 24 hours.</p>", html.EscapeString(verifyURL)),
	}
	body, err := json.Marshal(payload)
	if err != nil { return err }
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(body))
	if err != nil { return err }
	req.Header.Set("Authorization", "Bearer "+s.ResendAPIKey)
	req.Header.Set("Content-Type", "application/json")
	resp, err := (&http.Client{Timeout: 12 * time.Second}).Do(req)
	if err != nil { return err }
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		response, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return fmt.Errorf("email provider returned %s: %s", resp.Status, strings.TrimSpace(string(response)))
	}
	return nil
}

func (s *Service) verificationPrompt(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	token := strings.TrimSpace(r.URL.Query().Get("token"))
	if len(token) != 64 { http.Error(w, "Invalid or expired verification link.", http.StatusBadRequest); return }
	if _, err := hex.DecodeString(token); err != nil { http.Error(w, "Invalid or expired verification link.", http.StatusBadRequest); return }
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = fmt.Fprintf(w, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verify Inrealm email</title><body><main><h1>Verify your Inrealm email</h1><p>Press the button below to confirm this email address.</p><form method="post" action="/api/auth/verify-email"><input type="hidden" name="token" value="%s"><button type="submit">Confirm email address</button></form></main></body></html>`, token)
}

func (s *Service) verifyEmail(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	if err := r.ParseForm(); err != nil { http.Error(w, "Invalid verification request.", http.StatusBadRequest); return }
	token := strings.TrimSpace(r.FormValue("token"))
	if len(token) != 64 { s.redirectVerification(w, r, false); return }
	if _, err := hex.DecodeString(token); err != nil { s.redirectVerification(w, r, false); return }
	sum := sha256.Sum256([]byte(token))
	tx, err := s.DB.Begin(r.Context())
	if err != nil { writeError(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	var userID string
	err = tx.QueryRow(r.Context(), `SELECT user_id::text FROM imago_email_verification_tokens WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at>now() FOR UPDATE`, sum[:]).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) { s.redirectVerification(w, r, false); return }
	if err != nil { writeError(w, 500, "could not verify email"); return }
	if _, err = tx.Exec(r.Context(), `UPDATE imago_email_verification_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL`, userID); err != nil {
		writeError(w, 500, "could not verify email"); return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE imago_users SET email_verified_at=COALESCE(email_verified_at,now()),updated_at=now() WHERE id=$1`, userID); err != nil {
		writeError(w, 500, "could not verify email"); return
	}
	if err = tx.Commit(r.Context()); err != nil { writeError(w, 500, "could not verify email"); return }
	s.redirectVerification(w, r, true)
}

func (s *Service) resendVerification(w http.ResponseWriter, r *http.Request) {
	var in struct { Email string `json:"email"` }
	if !decode(w, r, &in) { return }
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if !validEmail(email) { writeError(w, 400, "invalid email"); return }
	if !s.checkRateLimits(w, r, "register", "resend:"+email, 3, 10, time.Hour) { return }
	if !s.mailConfigured() { writeError(w, 503, "email delivery is not configured"); return }
	var userID string
	var verifiedAt *time.Time
	err := s.DB.QueryRow(r.Context(), `SELECT id::text,email_verified_at FROM imago_users WHERE email=$1`, email).Scan(&userID,&verifiedAt)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && verifiedAt != nil) {
		writeJSON(w, http.StatusAccepted, map[string]string{"status":"verification_if_needed","message":"If the account needs verification, an email will be sent."})
		return
	}
	if err != nil { writeError(w, 500, "database unavailable"); return }
	raw, hash, err := newToken()
	if err != nil { writeError(w, 500, "could not create verification token"); return }
	tx, err := s.DB.Begin(r.Context())
	if err != nil { writeError(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	var lockedUserID string
	if err = tx.QueryRow(r.Context(), `SELECT id::text FROM imago_users WHERE id=$1 AND email_verified_at IS NULL FOR UPDATE`, userID).Scan(&lockedUserID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSON(w, http.StatusAccepted, map[string]string{"status":"verification_if_needed","message":"If the account needs verification, an email will be sent."})
		} else { writeError(w, 500, "could not refresh verification token") }
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE imago_email_verification_tokens SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL`, userID); err != nil {
		writeError(w, 500, "could not refresh verification token"); return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO imago_email_verification_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '24 hours')`, hash, userID); err != nil {
		writeError(w, 500, "could not create verification token"); return
	}
	if err = tx.Commit(r.Context()); err != nil { writeError(w, 500, "could not create verification token"); return }
	if err = s.sendVerificationEmail(r.Context(), email, raw); err != nil {
		log.Printf("resend verification email failed for %s: %v", email, err)
		writeError(w, http.StatusBadGateway, "email delivery failed; try again later")
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status":"verification_if_needed","message":"If the account needs verification, an email will be sent."})
}

func (s *Service) redirectVerification(w http.ResponseWriter, r *http.Request, success bool) {
	if !safeHTTPSBase(s.PublicWebURL) {
		status := "failed"
		if success { status = "verified" }
		writeJSON(w, http.StatusOK, map[string]string{"status":status})
		return
	}
	result := "0"
	if success { result = "1" }
	target := strings.TrimRight(s.PublicWebURL, "/") + "/?email_verified=" + result
	http.Redirect(w, r, target, http.StatusSeeOther)
}
