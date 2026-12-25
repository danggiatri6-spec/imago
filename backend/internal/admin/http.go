package admin

import (
	"crypto/subtle"
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/crypto/bcrypt"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/danggiatri6-spec/imago/backend/internal/httpx"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Handler struct {
	DB *pgxpool.Pool
	BootstrapToken string
	SuperAdminEmails []string
}

type userSummary struct {
	ID string `json:"id"`
	Email string `json:"email"`
	DisplayName string `json:"displayName"`
	AccountRole string `json:"accountRole"`
	EffectiveRole string `json:"effectiveRole"`
	AccountStatus string `json:"accountStatus"`
	IsSuperAdmin bool `json:"isSuperAdmin"`
	CreatedAt time.Time `json:"createdAt"`
	TrialEndsAt *time.Time `json:"trialEndsAt"`
	PaidUntil *time.Time `json:"paidUntil"`
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.HandleFunc("POST /api/admin/bootstrap", h.bootstrap)
	mux.Handle("GET /api/admin/users", require(http.HandlerFunc(h.listUsers)))
	mux.Handle("PATCH /api/admin/users/{id}", require(http.HandlerFunc(h.updateUser)))
	mux.Handle("POST /api/admin/users/{id}/sessions/revoke", require(http.HandlerFunc(h.revokeSessions)))
	mux.Handle("POST /api/admin/users/{id}/entitlement", require(http.HandlerFunc(h.grantEntitlement)))
	mux.Handle("GET /api/admin/creator-requests", require(http.HandlerFunc(h.listCreatorRequests)))
	mux.Handle("POST /api/admin/creator-requests/{id}/decision", require(http.HandlerFunc(h.decideCreatorRequest)))
	mux.Handle("GET /api/admin/avatar-assets", require(http.HandlerFunc(h.listAvatarAssets)))
	mux.Handle("POST /api/admin/avatar-assets", require(http.HandlerFunc(h.createAvatarAsset)))
	mux.Handle("PATCH /api/admin/avatar-assets/{id}/publication", require(http.HandlerFunc(h.updateAvatarAssetPublication)))
}

type creatorRequestSummary struct {
	ID string `json:"id"`
	UserID string `json:"userId"`
	Email string `json:"email"`
	DisplayName string `json:"displayName"`
	Reason string `json:"reason"`
	Status string `json:"status"`
	ReviewNote string `json:"reviewNote"`
	CreatedAt time.Time `json:"createdAt"`
	ReviewedAt *time.Time `json:"reviewedAt"`
}

func (h *Handler) listCreatorRequests(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) { return }
	rows, err := h.DB.Query(r.Context(), `
		SELECT req.id::text,req.user_id::text,u.email,u.display_name,req.reason,req.status,req.review_note,req.created_at,req.reviewed_at
		FROM imago_creator_promotion_requests req
		JOIN imago_users u ON u.id=req.user_id
		ORDER BY (req.status='pending') DESC, req.created_at DESC LIMIT 200`)
	if err != nil { fail(w, 500, "database unavailable"); return }
	defer rows.Close()
	items := []creatorRequestSummary{}
	for rows.Next() {
		var item creatorRequestSummary
		if err := rows.Scan(&item.ID, &item.UserID, &item.Email, &item.DisplayName, &item.Reason, &item.Status, &item.ReviewNote, &item.CreatedAt, &item.ReviewedAt); err != nil {
			fail(w, 500, "could not read Creator requests"); return
		}
		items = append(items, item)
	}
	if rows.Err() != nil { fail(w, 500, "could not read Creator requests"); return }
	writeJSON(w, 200, map[string]any{"requests": items})
}

func validateCreatorDecision(approve bool, note string) (string, bool) {
	note = strings.TrimSpace(note)
	if utf8.RuneCountInString(note) > 500 { return "", false }
	if !approve && utf8.RuneCountInString(note) < 2 { return "", false }
	return note, true
}

// decideCreatorRequest is the only server-side path that promotes a Player to
// global Creator. Approval is atomic with granting the 7-day Creator trial.
func (h *Handler) decideCreatorRequest(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) { return }
	actor, _ := auth.UserFromContext(r.Context())
	id := r.PathValue("id")
	if !isUUID(id) { fail(w, 404, "request not found"); return }
	var in struct { Approve *bool `json:"approve"`; Note string `json:"note"` }
	if !decode(w, r, &in) { return }
	if in.Approve == nil { fail(w, 400, "approve is required"); return }
	note, ok := validateCreatorDecision(*in.Approve, in.Note)
	if !ok { fail(w, 400, "rejection requires a note of at least 2 characters and notes may not exceed 500 characters"); return }

	tx, err := h.DB.Begin(r.Context())
	if err != nil { fail(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	var userID, status string
	err = tx.QueryRow(r.Context(), `SELECT user_id::text,status FROM imago_creator_promotion_requests WHERE id=$1 FOR UPDATE`, id).Scan(&userID, &status)
	if errors.Is(err, pgx.ErrNoRows) { fail(w, 404, "request not found"); return }
	if err != nil { fail(w, 500, "could not load request"); return }
	if status != "pending" { fail(w, 409, "request has already been reviewed"); return }
	decision := "rejected"
	if *in.Approve {
		var currentRole string
		if err = tx.QueryRow(r.Context(), `SELECT account_role FROM imago_users WHERE id=$1 FOR UPDATE`, userID).Scan(&currentRole); err != nil {
			fail(w, 500, "could not load target account"); return
		}
		if currentRole != "player" { fail(w, 409, "target account is no longer a Player"); return }
		if _, err = tx.Exec(r.Context(), `UPDATE imago_users SET account_role='creator',updated_at=now() WHERE id=$1`, userID); err != nil {
			fail(w, 500, "could not promote account"); return
		}
		if _, err = tx.Exec(r.Context(), `INSERT INTO imago_creator_entitlements(user_id,trial_started_at,trial_ends_at) VALUES($1,now(),now()+interval '7 days') ON CONFLICT(user_id) DO UPDATE SET trial_started_at=COALESCE(imago_creator_entitlements.trial_started_at,now()),trial_ends_at=COALESCE(imago_creator_entitlements.trial_ends_at,now()+interval '7 days'),updated_at=now()`, userID); err != nil {
			fail(w, 500, "could not grant Creator trial"); return
		}
		decision = "approved"
	}
	if _, err = tx.Exec(r.Context(), `UPDATE imago_creator_promotion_requests SET status=$2,reviewed_by=$3,review_note=$4,reviewed_at=now() WHERE id=$1`, id, decision, actor.ID, note); err != nil {
		fail(w, 500, "could not record decision"); return
	}
	if err = tx.Commit(r.Context()); err != nil { fail(w, 500, "could not commit decision"); return }
	writeJSON(w, 200, map[string]string{"id": id, "status": decision})
}

func (h *Handler) bootstrap(w http.ResponseWriter, r *http.Request) {
	if h.BootstrapToken == "" { fail(w, http.StatusNotFound, "bootstrap is disabled"); return }
	provided := r.Header.Get("X-Imago-Bootstrap-Token")
	if len(provided) != len(h.BootstrapToken) || subtle.ConstantTimeCompare([]byte(provided), []byte(h.BootstrapToken)) != 1 {
		fail(w, http.StatusUnauthorized, "invalid bootstrap credential"); return
	}
	var in struct { Email string `json:"email"`; Password string `json:"password"`; DisplayName string `json:"displayName"` }
	if !decode(w, r, &in) { return }
	email := strings.ToLower(strings.TrimSpace(in.Email))
	displayName := strings.TrimSpace(in.DisplayName)
	displayNameLen := utf8.RuneCountInString(displayName)
	if !validEmail(email) || displayNameLen < 2 || displayNameLen > 80 || len(in.Password) < 12 || len(in.Password) > 72 {
		fail(w, http.StatusBadRequest, "valid email, 2-80 character display name and 12-72 byte password are required"); return
	}
	hash, err := hashPassword(in.Password)
	if err != nil { fail(w, http.StatusInternalServerError, "could not hash password"); return }
	id, err := newID()
	if err != nil { fail(w, http.StatusInternalServerError, "could not create admin"); return }
	tx, err := h.DB.Begin(r.Context())
	if err != nil { fail(w, http.StatusInternalServerError, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	if _, err = tx.Exec(r.Context(), "SELECT pg_advisory_xact_lock(731904221)"); err != nil { fail(w, 500, "database unavailable"); return }
	var count int
	if err = tx.QueryRow(r.Context(), "SELECT count(*) FROM imago_users WHERE account_role='admin'").Scan(&count); err != nil { fail(w, 500, "database unavailable"); return }
	if count != 0 { fail(w, http.StatusConflict, "an Imago admin already exists; bootstrap is closed"); return }
	_, err = tx.Exec(r.Context(), "INSERT INTO imago_users(id,email,password_hash,display_name,account_role,account_status,email_verified_at) VALUES($1,$2,$3,$4,'admin','active',now())", id, email, hash, displayName)
	if err != nil { fail(w, 500, "could not create admin"); return }
	if err = tx.Commit(r.Context()); err != nil { fail(w, 500, "could not create admin"); return }
	writeJSON(w, http.StatusCreated, map[string]string{"id": id, "email": email, "role": "admin", "message": "Admin created. Sign in through /api/auth/login."})
}

func (h *Handler) listUsers(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) { return }
	rows, err := h.DB.Query(r.Context(), "SELECT u.id::text,u.email,u.display_name,u.account_role,u.account_status,u.created_at,e.trial_ends_at,e.paid_until FROM imago_users u LEFT JOIN imago_creator_entitlements e ON e.user_id=u.id ORDER BY u.created_at DESC LIMIT 500")
	if err != nil { fail(w, 500, "could not list users"); return }
	defer rows.Close()
	users := make([]userSummary, 0)
	for rows.Next() {
		var u userSummary
		if err := rows.Scan(&u.ID,&u.Email,&u.DisplayName,&u.AccountRole,&u.AccountStatus,&u.CreatedAt,&u.TrialEndsAt,&u.PaidUntil); err != nil { fail(w,500,"could not read users"); return }
		u.EffectiveRole = effectiveRole(u.AccountRole, u.TrialEndsAt, u.PaidUntil, time.Now().UTC())
		if u.AccountStatus != "active" { u.EffectiveRole = "suspended" }
		u.IsSuperAdmin = h.isSuperAdminEmail(u.Email)
		users = append(users,u)
	}
	if rows.Err() != nil { fail(w,500,"could not read users"); return }
	writeJSON(w,200,map[string]any{"users":users})
}

func (h *Handler) updateUser(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w,r) { return }
	actor, _ := auth.UserFromContext(r.Context())
	actorIsSuperAdmin := h.isSuperAdminEmail(actor.Email)
	var in struct { Role *string `json:"role"`; Status *string `json:"status"` }
	if !decode(w,r,&in) { return }
	if in.Role == nil && in.Status == nil { fail(w,400,"role or status is required"); return }
	if in.Role != nil && !canAssignRoleBy(actorIsSuperAdmin, *in.Role) { fail(w,400,"insufficient permission to assign this role"); return }
	if in.Status != nil && *in.Status != "active" && *in.Status != "suspended" { fail(w,400,"status must be active or suspended"); return }
	id := r.PathValue("id")
	if !isUUID(id) { fail(w,404,"user not found"); return }
	tx, err := h.DB.Begin(r.Context())
	if err != nil { fail(w,500,"database unavailable"); return }
	defer tx.Rollback(r.Context())
	var currentRole, targetEmail string
	if err = tx.QueryRow(r.Context(),"SELECT account_role, email FROM imago_users WHERE id=$1 FOR UPDATE",id).Scan(&currentRole, &targetEmail); err != nil {
		if errors.Is(err,pgx.ErrNoRows) { fail(w,404,"user not found") } else { fail(w,500,"could not load user") }
		return
	}
	targetIsSuperAdmin := h.isSuperAdminEmail(targetEmail)
	if !canModifyAccountBy(actorIsSuperAdmin, currentRole, targetIsSuperAdmin) { fail(w,403,"this account cannot be modified here"); return }
	if in.Role != nil {
		if (*in.Role != "admin" && currentRole == "admin") {
			if _, err = tx.Exec(r.Context(),"SELECT pg_advisory_xact_lock(731904221)"); err != nil { fail(w,500,"could not lock admin safety check"); return }
			var activeAdmins int
			if err = tx.QueryRow(r.Context(),"SELECT count(*) FROM imago_users WHERE account_role='admin' AND account_status='active'").Scan(&activeAdmins); err != nil { fail(w,500,"could not check admin safety"); return }
			if activeAdmins <= 1 { fail(w,409,"cannot demote the last active Imago admin"); return }
		}
		if *in.Role == "admin" {
			_, err = tx.Exec(r.Context(),"UPDATE imago_users SET account_role='admin',updated_at=now() WHERE id=$1",id)
		} else if *in.Role == "creator" {
			_, err = tx.Exec(r.Context(),"UPDATE imago_users SET account_role='creator',updated_at=now() WHERE id=$1",id)
			if err == nil {
				_, err = tx.Exec(r.Context(),"INSERT INTO imago_creator_entitlements(user_id,trial_started_at,trial_ends_at) VALUES($1,now(),now()+interval '7 days') ON CONFLICT(user_id) DO UPDATE SET trial_started_at=COALESCE(imago_creator_entitlements.trial_started_at,now()),trial_ends_at=COALESCE(imago_creator_entitlements.trial_ends_at,now()+interval '7 days'),updated_at=now()",id)
			}
		} else {
			_, err = tx.Exec(r.Context(),"UPDATE imago_users SET account_role='player',updated_at=now() WHERE id=$1",id)
		}
		if err != nil { fail(w,500,"could not update role"); return }
	}
	if in.Status != nil {
		if *in.Status == "suspended" && currentRole == "admin" {
			if _, err = tx.Exec(r.Context(),"SELECT pg_advisory_xact_lock(731904221)"); err != nil { fail(w,500,"could not lock admin safety check"); return }
			var activeAdmins int
			if err = tx.QueryRow(r.Context(),"SELECT count(*) FROM imago_users WHERE account_role='admin' AND account_status='active'").Scan(&activeAdmins); err != nil { fail(w,500,"could not check admin safety"); return }
			if activeAdmins <= 1 { fail(w,409,"cannot suspend the last active Imago admin"); return }
		}
		_, err = tx.Exec(r.Context(),"UPDATE imago_users SET account_status=$2,updated_at=now() WHERE id=$1",id,*in.Status)
		if err != nil { fail(w,500,"could not update account status"); return }
		if *in.Status == "suspended" {
			_, err = tx.Exec(r.Context(),"UPDATE imago_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",id)
			if err != nil { fail(w,500,"could not revoke sessions"); return }
		}
	}
	if err = tx.Commit(r.Context()); err != nil { fail(w,500,"could not update user"); return }
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) revokeSessions(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w,r) { return }
	actor, _ := auth.UserFromContext(r.Context())
	if !h.canModifyTargetBy(w, r, h.isSuperAdminEmail(actor.Email)) { return }
	id := r.PathValue("id")
	tag, err := h.DB.Exec(r.Context(),"UPDATE imago_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",id)
	if err != nil { fail(w,500,"could not revoke sessions"); return }
	writeJSON(w,200,map[string]int64{"revoked":tag.RowsAffected()})
}

// grantEntitlement is the manual billing-mode fallback while payment providers
// and prices are undecided: an Admin can extend trial or paid access for a Creator.
func (h *Handler) grantEntitlement(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) { return }
	actor, _ := auth.UserFromContext(r.Context())
	if !h.canModifyTargetBy(w, r, h.isSuperAdminEmail(actor.Email)) { return }
	id := r.PathValue("id")
	var in struct {
		Days *int   `json:"days"`
		Mode string `json:"mode"`
	}
	if !decode(w, r, &in) { return }
	days, mode, msg := validateEntitlementGrant(in.Days, in.Mode)
	if msg != "" { fail(w, 400, msg); return }
	tx, err := h.DB.Begin(r.Context())
	if err != nil { fail(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	var role string
	if err = tx.QueryRow(r.Context(), "SELECT account_role FROM imago_users WHERE id=$1 FOR UPDATE", id).Scan(&role); err != nil {
		if errors.Is(err, pgx.ErrNoRows) { fail(w, 404, "user not found") } else { fail(w, 500, "could not load user") }
		return
	}
	if role != "creator" { fail(w, 409, "creator account required"); return }
	var trialEndsAt, paidUntil *time.Time
	if mode == "trial" {
		err = tx.QueryRow(r.Context(), `
			INSERT INTO imago_creator_entitlements(user_id, trial_started_at, trial_ends_at)
			VALUES($1, now(), now() + make_interval(days => $2))
			ON CONFLICT(user_id) DO UPDATE SET
				trial_ends_at = GREATEST(COALESCE(imago_creator_entitlements.trial_ends_at, now()), now()) + make_interval(days => $2),
				trial_started_at = COALESCE(imago_creator_entitlements.trial_started_at, now()),
				updated_at = now()
			RETURNING trial_ends_at, paid_until
		`, id, days).Scan(&trialEndsAt, &paidUntil)
	} else {
		err = tx.QueryRow(r.Context(), `
			INSERT INTO imago_creator_entitlements(user_id, trial_started_at, trial_ends_at, paid_until)
			VALUES($1, NULL, NULL, now() + make_interval(days => $2))
			ON CONFLICT(user_id) DO UPDATE SET
				paid_until = GREATEST(COALESCE(imago_creator_entitlements.paid_until, now()), now()) + make_interval(days => $2),
				updated_at = now()
			RETURNING trial_ends_at, paid_until
		`, id, days).Scan(&trialEndsAt, &paidUntil)
	}
	if err != nil { fail(w, 500, "could not update entitlement"); return }
	if err = tx.Commit(r.Context()); err != nil { fail(w, 500, "could not update entitlement"); return }
	writeJSON(w, 200, map[string]any{
		"userId": id, "mode": mode, "days": days, "trialEndsAt": trialEndsAt, "paidUntil": paidUntil, "billingMode": "manual",
	})
}

func validateEntitlementGrant(days *int, mode string) (int, string, string) {
	m := strings.ToLower(strings.TrimSpace(mode))
	if m == "" { m = "paid" }
	if m != "paid" && m != "trial" { return 0, "", "mode must be paid or trial" }
	if days == nil || *days < 1 || *days > 3660 { return 0, "", "days must be between 1 and 3660" }
	return *days, m, ""
}

// canModifyTargetBy applies the same admin hierarchy check as updateUser to
// every account-scoped mutation (session revocation, entitlement grants).
// Super admins are never valid targets, and a regular admin may not act on
// another admin account. Without this, requireAdmin alone would let any admin
// revoke a super admin's sessions or rewrite an admin-controlled account.
// It writes the error response itself and reports whether the caller may go on.
func (h *Handler) canModifyTargetBy(w http.ResponseWriter, r *http.Request, actorIsSuperAdmin bool) bool {
	id := r.PathValue("id")
	if !isUUID(id) { fail(w, 404, "user not found"); return false }
	var role, email string
	err := h.DB.QueryRow(r.Context(), "SELECT account_role, email FROM imago_users WHERE id=$1", id).Scan(&role, &email)
	if errors.Is(err, pgx.ErrNoRows) { fail(w, 404, "user not found"); return false }
	if err != nil { fail(w, 500, "could not load user"); return false }
	if !canModifyAccountBy(actorIsSuperAdmin, role, h.isSuperAdminEmail(email)) {
		fail(w, 403, "this account cannot be modified here")
		return false
	}
	return true
}

func requireAdmin(w http.ResponseWriter, r *http.Request) bool {
	u, ok := auth.UserFromContext(r.Context())
	if !ok { fail(w,401,"authentication required"); return false }
	if u.EffectiveRole != "admin" { fail(w,403,"Admin role required"); return false }
	return true
}
func effectiveRole(role string, trialEnd, paidUntil *time.Time, now time.Time) string {
	if role == "admin" { return "admin" }
	if role != "creator" { return "player" }
	if (trialEnd != nil && trialEnd.After(now)) || (paidUntil != nil && paidUntil.After(now)) { return "creator" }
	return "player"
}
func fail(w http.ResponseWriter, status int, message string) { httpx.WriteError(w, status, message) }
func writeJSON(w http.ResponseWriter, status int, value any) { httpx.WriteJSON(w, status, value) }
func decode(w http.ResponseWriter, r *http.Request, value any) bool {
	return httpx.Decode(w, r, value, 16<<10)
}

func hashPassword(password string) (string,error) {
	hash,err:=bcrypt.GenerateFromPassword([]byte(password),bcrypt.DefaultCost)
	return string(hash),err
}
func newID() (string, error) { return httpx.NewID() }

func (h *Handler) isSuperAdminEmail(email string) bool {
	target := strings.ToLower(strings.TrimSpace(email))
	if target == "" {
		return false
	}
	for _, allowed := range h.SuperAdminEmails {
		if target == strings.ToLower(strings.TrimSpace(allowed)) {
			return true
		}
	}
	return false
}
func canAssignRole(role string) bool { return role == "creator" || role == "player" }
func canAssignRoleBy(actorIsSuperAdmin bool, role string) bool {
	if role == "creator" || role == "player" {
		return true
	}
	return actorIsSuperAdmin && role == "admin"
}
func canModifyAccount(currentRole string) bool { return currentRole != "admin" }
func canModifyAccountBy(actorIsSuperAdmin bool, currentRole string, targetIsSuperAdmin bool) bool {
	if targetIsSuperAdmin {
		return false
	}
	if currentRole == "admin" {
		return actorIsSuperAdmin
	}
	return true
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
func isUUID(s string) bool { return httpx.IsUUID(s) }
