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

	"github.com/danggiatri6-spec/imago/backend/internal/slauth"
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
	InRealmBridgeSecret string
}

type User struct {
	ID string `json:"id"`
	AccountStatus string `json:"accountStatus"`
	Email string `json:"email"`
	DisplayName string `json:"displayName"`
	AvatarName string `json:"avatarName,omitempty"`
	InRealmUsername string `json:"inrealmUsername,omitempty"`
	// BalanceL is the creator's InRealm wallet balance in Linden dollars (L$).
	BalanceL int64 `json:"balanceL"`
	AccountRole string `json:"accountRole"`
	EffectiveRole string `json:"effectiveRole"`
	HomesteadSpaceID string `json:"homesteadSpaceId,omitempty"`
	HomesteadSlug string `json:"homesteadSlug,omitempty"`
	CreatorRequestStatus string `json:"creatorRequestStatus,omitempty"`
}

type contextKey struct{}

func (s *Service) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/auth/register", s.register)
	mux.HandleFunc("POST /api/auth/login", s.login)
	mux.HandleFunc("POST /api/auth/logout", s.logout)
	mux.HandleFunc("GET /api/auth/verify-email", s.verificationPrompt)
	mux.HandleFunc("POST /api/auth/verify-email", s.verifyEmail)
	mux.HandleFunc("POST /api/auth/resend-verification", s.resendVerification)
	mux.Handle("POST /api/auth/creator-requests", s.Require(http.HandlerFunc(s.submitCreatorRequest)))
	mux.Handle("GET /api/auth/creator-requests", s.Require(http.HandlerFunc(s.listMyCreatorRequests)))
	mux.HandleFunc("POST /api/auth/password-reset/request", s.passwordResetRequest)
	mux.HandleFunc("GET /api/auth/password-reset/reset", s.passwordResetPrompt)
	mux.HandleFunc("POST /api/auth/password-reset/confirm", s.passwordResetConfirm)
	mux.Handle("GET /api/auth/me", s.Require(http.HandlerFunc(s.me)))
	mux.Handle("POST /api/inrealm/export-token", s.Require(http.HandlerFunc(s.issueInRealmExportToken)))
	mux.Handle("POST /api/inrealm/scene-list-token", s.Require(http.HandlerFunc(s.issueInRealmSceneListToken)))
}

func (s *Service) register(w http.ResponseWriter, r *http.Request) {
	var in struct { Email string `json:"email"`; Password string `json:"password"`; Role string `json:"role"`; DisplayName string `json:"displayName"`; AvatarName string `json:"avatarName"`; InRealmUsername string `json:"inrealmUsername"` }
	if !decode(w, r, &in) { return }
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if !validEmail(email) { writeError(w, 400, "invalid email"); return }
	if !s.checkRateLimits(w, r, "register", email, 3, 10, time.Hour) { return }
	if !s.mailConfigured() { writeError(w, http.StatusServiceUnavailable, "email delivery is not configured"); return }
	displayName := strings.TrimSpace(in.DisplayName)
	if n := utf8.RuneCountInString(displayName); n < 2 || n > 80 { writeError(w, 400, "display name must be 2-80 characters"); return }
	// SL Avatar display name (optional, falls back to display name).
	avatarName := strings.TrimSpace(in.AvatarName)
	if avatarName == "" { avatarName = displayName }
	if n := utf8.RuneCountInString(avatarName); n < 2 || n > 63 { writeError(w, 400, "avatar name must be 2-63 characters"); return }
	// SL-style username ("firstname.lastname"), optional for backwards compatibility.
	inrealmUsername := slauth.NormalizeUsername(in.InRealmUsername)
	if inrealmUsername != "" {
		if n := utf8.RuneCountInString(inrealmUsername); n < 3 || n > 63 || !strings.Contains(inrealmUsername, ".") { writeError(w, 400, "inrealm username must be 3-63 characters in firstname.lastname form"); return }
	}
	if msg := validatePassword(in.Password); msg != "" { writeError(w, 400, msg); return }
	// Public registration always creates a standard player account.
	// Creator privileges are granted later via admin approval / upgrade.
	const role = "player"
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil { writeError(w, 500, "could not create account"); return }
	userID, err := newID()
	if err != nil { writeError(w, 500, "could not create account"); return }
	tx, err := s.DB.Begin(r.Context())
	if err != nil { writeError(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	_, err = tx.Exec(r.Context(), `INSERT INTO imago_users(id,email,password_hash,account_role,display_name,avatar_name,inrealm_username) VALUES($1,$2,$3,$4,$5,$6,$7)`, userID, email, string(hash), role, displayName, avatarName, inrealmUsername)
	if err != nil {
		if isUniqueViolationOn(err, "imago_users_inrealm_username_unique") {
			writeError(w, 409, "inrealm username is already taken")
			return
		}
		if isUniqueViolation(err) {
			// Answer exactly like a fresh registration so the endpoint cannot
			// be used to enumerate registered addresses.
			writeJSON(w, http.StatusAccepted, map[string]string{"status":"verification_required","message":"Check your email to verify your account before signing in."})
			return
		}
		log.Printf("register insert imago_users failed for %s: %v", email, err)
		writeError(w, 500, "could not create account")
		return
	}
	// Every registered Player receives one personal land grant (Homestead).
	// Scoped Creator rights are derived from ownership of this land, never from
	// a self-selected account role. This is atomic with account registration.
	if _, spErr := tx.Exec(r.Context(), `SAVEPOINT sp_homestead`); spErr == nil {
		if err = createPlayerHomestead(r.Context(), tx, userID, displayName); err != nil {
			log.Printf("register createPlayerHomestead failed for %s (continuing registration): %v", email, err)
			_, _ = tx.Exec(r.Context(), `ROLLBACK TO SAVEPOINT sp_homestead`)
		}
		_, _ = tx.Exec(r.Context(), `RELEASE SAVEPOINT sp_homestead`)
	}
	rawToken, tokenHash, err := newToken()
	if err != nil { writeError(w, 500, "could not create verification token"); return }
	if _, err = tx.Exec(r.Context(), `INSERT INTO imago_email_verification_tokens(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '24 hours')`, tokenHash, userID); err != nil { writeError(w, 500, "could not create verification token"); return }
	if err = tx.Commit(r.Context()); err != nil { log.Printf("register tx.Commit failed for %s: %v", email, err); writeError(w, 500, "could not create account"); return }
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
	err := s.DB.QueryRow(r.Context(), `SELECT id::text,password_hash,email_verified_at,COALESCE(account_status,'active') FROM imago_users WHERE email=$1`, email).Scan(&id,&hash,&verifiedAt,&accountStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		// Burn a comparable bcrypt comparison so account existence is not exposed by timing.
		_ = bcrypt.CompareHashAndPassword(dummyPasswordHash, []byte(in.Password))
		writeError(w, 401, "invalid email or password")
		return
		writeError(w, 401, "invalid email or password"); return
	}
	if err != nil { log.Printf("login query failed for %s: %v", email, err); writeError(w, 500, "database unavailable"); return }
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
			SELECT u.id::text,u.email,u.display_name,u.avatar_name,u.inrealm_username,u.balance_l,u.account_role,u.account_status,e.trial_ends_at,e.paid_until
			FROM imago_sessions s
			JOIN imago_users u ON u.id=s.user_id
			LEFT JOIN imago_creator_entitlements e ON e.user_id=u.id
			WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now()
		`, sum[:]).Scan(&u.ID,&u.Email,&u.DisplayName,&u.AvatarName,&u.InRealmUsername,&u.BalanceL,&u.AccountRole,&u.AccountStatus,&trialEnd,&paidUntil)
		if errors.Is(err, pgx.ErrNoRows) { writeError(w, 401, "session expired"); return }
		if err != nil { writeError(w, 500, "database unavailable"); return }
		if u.AccountStatus != "active" { writeError(w, 403, "account suspended"); return }
		u.EffectiveRole = effective(u.AccountRole, trialEnd, paidUntil, time.Now().UTC())
		s.loadIdentityExtras(r.Context(), u.ID, &u)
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
			SELECT u.id::text,u.email,u.display_name,u.avatar_name,u.inrealm_username,u.balance_l,u.account_role,u.account_status,e.trial_ends_at,e.paid_until
			FROM imago_sessions s
			JOIN imago_users u ON u.id=s.user_id
			LEFT JOIN imago_creator_entitlements e ON e.user_id=u.id
			WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now()
		`, sum[:]).Scan(&u.ID, &u.Email, &u.DisplayName, &u.AvatarName, &u.InRealmUsername, &u.BalanceL, &u.AccountRole, &u.AccountStatus, &trialEnd, &paidUntil)
		if err != nil || u.AccountStatus != "active" {
			next.ServeHTTP(w, r)
			return
		}
		u.EffectiveRole = effective(u.AccountRole, trialEnd, paidUntil, time.Now().UTC())
		s.loadIdentityExtras(r.Context(), u.ID, &u)
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), contextKey{}, u)))
	})
}

func effective(role string, trialEnd, paidUntil *time.Time, now time.Time) string {
	if role == "admin" { return "admin" }
	if role != "creator" { return "player" }
	if (trialEnd != nil && trialEnd.After(now)) || (paidUntil != nil && paidUntil.After(now)) { return "creator" }
	return "player"
}

// createPlayerHomestead provisions the personal land granted to every newly
// registered Player, with a full-region parcel owned by that account.
func createPlayerHomestead(ctx context.Context, tx pgx.Tx, userID, displayName string) error {
	spaceID, err := newID()
	if err != nil { return err }
	parcelID, err := newID()
	if err != nil { return err }
	slug := "home-" + strings.ReplaceAll(userID[:8], "-", "")
	name := displayName + " 的家园"
	if utf8.RuneCountInString(name) > 120 { name = "我的家园" }
	if _, err = tx.Exec(ctx, `INSERT INTO imago_spaces(id,owner_user_id,name,slug,status,li_used,li_capacity) VALUES($1,$2,$3,$4,'draft',0,5000)`, spaceID, userID, name, slug); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO imago_space_land_settings(space_id,region_size_m) VALUES($1,128)`, spaceID); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO imago_land_parcels(id,space_id,name,owner_label,owner_user_id,min_x,max_x,min_z,max_z,flags) VALUES($1,$2,'Homestead',$3,$4,0,128,0,128,'{"allowBuild":true,"allowFly":true,"allowScripts":true,"safeZone":false,"publicEntry":true}'::jsonb)`, parcelID, spaceID, displayName, userID); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO imago_user_homesteads(user_id,space_id,parcel_id) VALUES($1,$2,$3)`, userID, spaceID, parcelID)
	return err
}

func validatePromotionReason(reason string) (string, bool) {
	reason = strings.TrimSpace(reason)
	n := utf8.RuneCountInString(reason)
	if n < 10 || n > 1000 { return "", false }
	return reason, true
}

// submitCreatorRequest records a Player's application for global Creator status.
// It can never change the account role itself; only an Admin decision does.
func (s *Service) submitCreatorRequest(w http.ResponseWriter, r *http.Request) {
	u, ok := UserFromContext(r.Context())
	if !ok { writeError(w, 401, "authentication required"); return }
	if u.AccountRole != "player" { writeError(w, 409, "only Player accounts may apply for Creator promotion"); return }
	var in struct { Reason string `json:"reason"` }
	if !decode(w, r, &in) { return }
	reason, valid := validatePromotionReason(in.Reason)
	if !valid { writeError(w, 400, "reason must be 10-1000 characters"); return }
	if !s.checkRateLimits(w, r, "creator-request", u.ID, 3, 10, time.Hour) { return }
	var existing string
	err := s.DB.QueryRow(r.Context(), `SELECT status FROM imago_creator_promotion_requests WHERE user_id=$1 AND status='pending'`, u.ID).Scan(&existing)
	if err == nil { writeError(w, 409, "a Creator promotion request is already pending"); return }
	if !errors.Is(err, pgx.ErrNoRows) { writeError(w, 500, "database unavailable"); return }
	id, err := newID()
	if err != nil { writeError(w, 500, "could not submit request"); return }
	_, err = s.DB.Exec(r.Context(), `INSERT INTO imago_creator_promotion_requests(id,user_id,reason) VALUES($1,$2,$3)`, id, u.ID, reason)
	if err != nil {
		if isUniqueViolation(err) { writeError(w, 409, "a Creator promotion request is already pending"); return }
		writeError(w, 500, "could not submit request")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"id": id, "status": "pending", "message": "Creator promotion request submitted for admin review."})
}

func (s *Service) listMyCreatorRequests(w http.ResponseWriter, r *http.Request) {
	u, ok := UserFromContext(r.Context())
	if !ok { writeError(w, 401, "authentication required"); return }
	rows, err := s.DB.Query(r.Context(), `SELECT id::text,reason,status,review_note,created_at,reviewed_at FROM imago_creator_promotion_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`, u.ID)
	if err != nil { writeError(w, 500, "database unavailable"); return }
	defer rows.Close()
	type requestSummary struct {
		ID string `json:"id"`
		Reason string `json:"reason"`
		Status string `json:"status"`
		ReviewNote string `json:"reviewNote"`
		CreatedAt time.Time `json:"createdAt"`
		ReviewedAt *time.Time `json:"reviewedAt"`
	}
	requests := []requestSummary{}
	for rows.Next() {
		var item requestSummary
		if err := rows.Scan(&item.ID, &item.Reason, &item.Status, &item.ReviewNote, &item.CreatedAt, &item.ReviewedAt); err != nil {
			writeError(w, 500, "could not read requests"); return
		}
		requests = append(requests, item)
	}
	if rows.Err() != nil { writeError(w, 500, "could not read requests"); return }
	writeJSON(w, 200, map[string]any{"requests": requests})
}

func (s *Service) loadIdentityExtras(ctx context.Context, userID string, u *User) {
	var spaceID, slug, reqStatus *string
	err := s.DB.QueryRow(ctx, `
		SELECT h.space_id::text, sp.slug,
			(SELECT r.status FROM imago_creator_promotion_requests r WHERE r.user_id=$1 ORDER BY r.created_at DESC LIMIT 1)
		FROM imago_user_homesteads h JOIN imago_spaces sp ON sp.id=h.space_id
		WHERE h.user_id=$1`, userID).Scan(&spaceID, &slug, &reqStatus)
	if err == nil {
		if spaceID != nil { u.HomesteadSpaceID = *spaceID }
		if slug != nil { u.HomesteadSlug = *slug }
	}
	if reqStatus != nil { u.CreatorRequestStatus = *reqStatus }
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
func isUniqueViolationOn(err error, constraint string) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == constraint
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
