package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

const cookieName = "imago_session"

type Service struct {
	DB *pgxpool.Pool
	CookieSecure bool
	CookieSameSite http.SameSite
	SessionTTL time.Duration
	ResendAPIKey string
	ResendFromEmail string
	PublicAPIURL string
	PublicWebURL string
}

type User struct {
	ID string `json:"id"`
	AccountStatus string `json:"accountStatus"`
	Email string `json:"email"`
	DisplayName string `json:"displayName"`
	AccountRole string `json:"accountRole"`
	EffectiveRole string `json:"effectiveRole"`
}

type contextKey struct{}

func (s *Service) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/auth/register", s.register)
	mux.HandleFunc("POST /api/auth/login", s.login)
	mux.HandleFunc("POST /api/auth/logout", s.logout)
	mux.HandleFunc("GET /api/auth/verify-email", s.verificationPrompt)
	mux.HandleFunc("POST /api/auth/verify-email", s.verifyEmail)
	mux.HandleFunc("POST /api/auth/resend-verification", s.resendVerification)
	mux.HandleFunc("POST /api/auth/password-reset/request", s.passwordResetRequest)
	mux.HandleFunc("GET /api/auth/password-reset/reset", s.passwordResetPrompt)
	mux.HandleFunc("POST /api/auth/password-reset/confirm", s.passwordResetConfirm)
	mux.Handle("GET /api/auth/me", s.Require(http.HandlerFunc(s.me)))
}

func (s *Service) register(w http.ResponseWriter, r *http.Request) {
	var in struct { Email string `json:"email"`; Password string `json:"password"`; Role string `json:"role"`; DisplayName string `json:"displayName"` }
	if !decode(w, r, &in) { return }
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if !validEmail(email) { writeError(w, 400, "invalid email"); return }
	if !s.checkRateLimits(w, r, "register", email, 3, 10, time.Hour) { return }
	if !s.mailConfigured() { writeError(w, http.StatusServiceUnavailable, "email delivery is not configured"); return }
	displayName := strings.TrimSpace(in.DisplayName)
	if n := utf8.RuneCountInString(displayName); n < 2 || n > 80 { writeError(w, 400, "display name must be 2-80 characters"); return }
	if msg := validatePassword(in.Password); msg != "" { writeError(w, 400, msg); return }
	role := strings.TrimSpace(in.Role)
	if role == "" { role = "player" }
	if role != "player" && role != "creator" { writeError(w, 400, "public registration role must be player or creator"); return }
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil { writeError(w, 500, "could not create account"); return }
	userID, err := newID()
	if err != nil { writeError(w, 500, "could not create account"); return }
	now := time.Now().UTC()
	tx, err := s.DB.Begin(r.Context())
	if err != nil { writeError(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	_, err = tx.Exec(r.Context(), `INSERT INTO imago_users(id,email,password_hash,account_role,display_name) VALUES($1,$2,$3,$4,$5)`, userID, email, string(hash), role, displayName)
	if err != nil {
		if isUniqueViolation(err) {
			// Answer exactly like a fresh registration so the endpoint cannot
			// be used to enumerate registered addresses.
			writeJSON(w, http.StatusAccepted, map[string]string{"status":"verification_required","message":"Check your email to verify your account before signing in."})
			return
		}
		writeError(w, 500, "could not create account")
		return
	}
	if role == "creator" {
		_, err = tx.Exec(r.Context(), `INSERT INTO imago_creator_entitlements(user_id,trial_started_at,trial_ends_at) VALUES($1,$2,$3)`, userID, now, now.Add(7*24*time.Hour))
		if err != nil { writeError(w, 500, "could not start creator trial"); return }
	}
	rawToken, tokenHash, err := newToken()
	if err != nil { writeError(w, 500, "could not create verification token"); return }
	if _, err = tx.Exec(r.Context(), `INSERT INTO imago_email_verification_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '24 hours')`, tokenHash, userID); err != nil { writeError(w, 500, "could not create verification token"); return }
	if err = tx.Commit(r.Context()); err != nil { writeError(w, 500, "could not create account"); return }
	if err = s.sendVerificationEmail(r.Context(), email, rawToken); err != nil {
		log.Printf("send verification email failed for %s: %v", email, err)
		writeError(w, http.StatusBadGateway, "account created; email delivery failed, request another verification email")
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"status":"verification_required","message":"Check your email to verify your account before signing in."})
}

var dummyPasswordHash = func() []byte {
	h, err := bcrypt.GenerateFromPassword([]byte("imago-timing-equalization-only"), bcrypt.DefaultCost)
	if err != nil { panic(err) }
	return h
}()

func (s *Service) login(w http.ResponseWriter, r *http.Request) {
	var in struct { Email string `json:"email"`; Password string `json:"password"` }
	if !decode(w, r, &in) { return }
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if !s.checkRateLimits(w, r, "login", email, 10, 30, 15*time.Minute) { return }
	var id, hash, accountStatus string
	var verifiedAt *time.Time
	err := s.DB.QueryRow(r.Context(), `SELECT id::text,password_hash,email_verified_at,account_status FROM imago_users WHERE email=$1`, email).Scan(&id,&hash,&verifiedAt,&accountStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		// Burn a comparable bcrypt comparison so account existence is not exposed by timing.
		_ = bcrypt.CompareHashAndPassword(dummyPasswordHash, []byte(in.Password))
		writeError(w, 401, "invalid email or password"); return
	}
	if err != nil { writeError(w, 500, "database unavailable"); return }
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password)) != nil { writeError(w, 401, "invalid email or password"); return }
	if verifiedAt == nil { writeError(w, http.StatusForbidden, "email verification required"); return }
	// Never mint a session for a suspended/frozen account; Require would
	// reject it later anyway, but the cookie should not be issued at all.
	if accountStatus != "active" { writeError(w, http.StatusForbidden, "account is not active"); return }
	raw, tokenHash, err := newToken()
	if err != nil { writeError(w, 500, "could not create session"); return }
	tx, err := s.DB.Begin(r.Context())
	if err != nil { writeError(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	if err = s.insertSession(r.Context(), tx, id, tokenHash); err != nil { writeError(w, 500, "could not create session"); return }
	if err = tx.Commit(r.Context()); err != nil { writeError(w, 500, "could not create session"); return }
	s.setCookie(w, raw)
	writeJSON(w, 200, map[string]string{"status":"authenticated"})
}

func (s *Service) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		sum := sha256.Sum256([]byte(c.Value))
		_, _ = s.DB.Exec(r.Context(), `UPDATE imago_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL`, sum[:])
	}
	http.SetCookie(w, &http.Cookie{Name:cookieName, Value:"", Path:"/", HttpOnly:true, Secure:s.CookieSecure, SameSite:s.cookieSameSite(), MaxAge:-1})
	writeJSON(w, 200, map[string]string{"status":"signed_out"})
}

func UserFromContext(ctx context.Context) (User, bool) {
	u, ok := ctx.Value(contextKey{}).(User)
	return u, ok
}

func (s *Service) me(w http.ResponseWriter, r *http.Request) {
	u, _ := r.Context().Value(contextKey{}).(User)
	writeJSON(w, 200, u)
}

func (s *Service) Require(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(cookieName)
		if err != nil || c.Value == "" { writeError(w, 401, "authentication required"); return }
		sum := sha256.Sum256([]byte(c.Value))
		var u User
		var trialEnd, paidUntil *time.Time
		err = s.DB.QueryRow(r.Context(), `
			SELECT u.id::text,u.email,u.display_name,u.account_role,u.account_status,e.trial_ends_at,e.paid_until
			FROM imago_sessions s
			JOIN imago_users u ON u.id=s.user_id
			LEFT JOIN imago_creator_entitlements e ON e.user_id=u.id
			WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now()
		`, sum[:]).Scan(&u.ID,&u.Email,&u.DisplayName,&u.AccountRole,&u.AccountStatus,&trialEnd,&paidUntil)
		if errors.Is(err, pgx.ErrNoRows) { writeError(w, 401, "session expired"); return }
		if err != nil { writeError(w, 500, "database unavailable"); return }
		if u.AccountStatus != "active" { writeError(w, 403, "account suspended"); return }
		u.EffectiveRole = effective(u.AccountRole, trialEnd, paidUntil, time.Now().UTC())
		_, _ = s.DB.Exec(r.Context(), `UPDATE imago_sessions SET last_seen_at=now() WHERE token_hash=$1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '5 minutes')`, sum[:])
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), contextKey{}, u)))
	})
}

// Optional populates the authenticated Imago user in context when a valid
// session cookie is present, but allows unauthenticated requests (such as
// InRealm SL Viewer requests authenticated by SL Avatar UUID) to continue.
func (s *Service) Optional(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(cookieName)
		if err != nil || c.Value == "" {
			next.ServeHTTP(w, r)
			return
		}
		sum := sha256.Sum256([]byte(c.Value))
		var u User
		var trialEnd, paidUntil *time.Time
		err = s.DB.QueryRow(r.Context(), `
			SELECT u.id::text,u.email,u.display_name,u.account_role,u.account_status,e.trial_ends_at,e.paid_until
			FROM imago_sessions s
			JOIN imago_users u ON u.id=s.user_id
			LEFT JOIN imago_creator_entitlements e ON e.user_id=u.id
			WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now()
		`, sum[:]).Scan(&u.ID, &u.Email, &u.DisplayName, &u.AccountRole, &u.AccountStatus, &trialEnd, &paidUntil)
		if err != nil || u.AccountStatus != "active" {
			next.ServeHTTP(w, r)
			return
		}
		u.EffectiveRole = effective(u.AccountRole, trialEnd, paidUntil, time.Now().UTC())
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), contextKey{}, u)))
	})
}

func effective(role string, trialEnd, paidUntil *time.Time, now time.Time) string {
	if role == "admin" { return "admin" }
	if role != "creator" { return "player" }
	if (trialEnd != nil && trialEnd.After(now)) || (paidUntil != nil && paidUntil.After(now)) { return "creator" }
	return "player"
}

func (s *Service) insertSession(ctx context.Context, tx pgx.Tx, userID string, hash []byte) error {
	ttl := s.SessionTTL
	if ttl <= 0 { ttl = 30*24*time.Hour }
	id, err := newID(); if err != nil { return err }
	_, err = tx.Exec(ctx, `INSERT INTO imago_sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,$4)`, id,userID,hash,time.Now().UTC().Add(ttl))
	return err
}

func (s *Service) setCookie(w http.ResponseWriter, token string) {
	ttl := s.SessionTTL; if ttl <= 0 { ttl = 30*24*time.Hour }
	http.SetCookie(w, &http.Cookie{Name:cookieName,Value:token,Path:"/",HttpOnly:true,Secure:s.CookieSecure,SameSite:s.cookieSameSite(),MaxAge:int(ttl.Seconds())})
}

func newToken() (string, []byte, error) {
	b := make([]byte,32); if _,err:=rand.Read(b); err!=nil{return "",nil,err}
	raw:=hex.EncodeToString(b); sum:=sha256.Sum256([]byte(raw)); return raw,sum[:],nil
}
func newID() (string,error) {
	b:=make([]byte,16); if _,err:=rand.Read(b);err!=nil{return "",err}
	b[6]=(b[6]&0x0f)|0x40; b[8]=(b[8]&0x3f)|0x80
	h:=hex.EncodeToString(b)
	return h[:8]+"-"+h[8:12]+"-"+h[12:16]+"-"+h[16:20]+"-"+h[20:],nil
}
func decode(w http.ResponseWriter,r *http.Request,dst any) bool {
	r.Body=http.MaxBytesReader(w,r.Body,16<<10); dec:=json.NewDecoder(r.Body); dec.DisallowUnknownFields()
	if err:=dec.Decode(dst);err!=nil{writeError(w,400,"invalid request body");return false}
	if err:=dec.Decode(new(any)); !errors.Is(err,io.EOF){writeError(w,400,"request must contain one JSON object");return false}
	return true
}
func writeJSON(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_ = json.NewEncoder(w).Encode(v)}
func writeError(w http.ResponseWriter,status int,message string){writeJSON(w,status,map[string]string{"error":message})}
func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
func validEmail(email string) bool {
	if email == "" || len(email) > 254 { return false }
	at := strings.LastIndexByte(email, '@')
	if at < 1 || at == len(email)-1 { return false }
	domain := email[at+1:]
	if !strings.Contains(domain, ".") || strings.HasPrefix(domain, ".") || strings.HasSuffix(domain, ".") || strings.Contains(domain, "..") { return false }
	addr, err := mail.ParseAddress(email)
	return err == nil && addr.Address == email
}

func (s *Service) cookieSameSite() http.SameSite {
	if s.CookieSameSite == http.SameSiteDefaultMode {
		return http.SameSiteLaxMode
	}
	return s.CookieSameSite
}
