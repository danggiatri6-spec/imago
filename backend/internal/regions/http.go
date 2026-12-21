package regions

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxEstateManagers = 20
const maxEstateBans = 500

type Handler struct { DB *pgxpool.Pool }

type Manager struct {
	UserID string `json:"userId"`
	DisplayName string `json:"displayName"`
	CreatedAt time.Time `json:"createdAt"`
}

type Ban struct {
	UserID string `json:"userId"`
	DisplayName string `json:"displayName"`
	Reason string `json:"reason"`
	CreatedAt time.Time `json:"createdAt"`
}

type Settings struct {
	SpaceID string `json:"spaceId"`
	DisableFlying bool `json:"disableFlying"`
	DisableScripts bool `json:"disableScripts"`
	DisablePhysics bool `json:"disablePhysics"`
	AllowDamage bool `json:"allowDamage"`
	TerrainLayers json.RawMessage `json:"terrainLayers"`
	TerrainHeightRanges json.RawMessage `json:"terrainHeightRanges"`
	CovenantText string `json:"covenantText"`
	CovenantURL string `json:"covenantUrl"`
	Environment json.RawMessage `json:"environment"`
	UpdatedAt time.Time `json:"updatedAt"`
	Managers []Manager `json:"managers"`
	Bans []Ban `json:"bans"`
}

type HandlerResponse struct {
	Settings Settings `json:"settings"`
	Restart *RestartJob `json:"restart,omitempty"`
}

type RestartJob struct {
	ID string `json:"id"`
	Status string `json:"status"`
	RequestedAt time.Time `json:"requestedAt"`
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.Handle("GET /api/v1/spaces/{id}/region", require(http.HandlerFunc(h.get)))
	mux.Handle("GET /api/v1/spaces/{id}/environment", require(http.HandlerFunc(h.getEnvironment)))
	mux.Handle("PATCH /api/v1/spaces/{id}/region", require(http.HandlerFunc(h.update)))
	mux.Handle("POST /api/v1/spaces/{id}/region/managers", require(http.HandlerFunc(h.addManager)))
	mux.Handle("DELETE /api/v1/spaces/{id}/region/managers/{userId}", require(http.HandlerFunc(h.removeManager)))
	mux.Handle("POST /api/v1/spaces/{id}/region/bans", require(http.HandlerFunc(h.addBan)))
	mux.Handle("DELETE /api/v1/spaces/{id}/region/bans/{userId}", require(http.HandlerFunc(h.removeBan)))
	mux.Handle("POST /api/v1/spaces/{id}/region/restart", require(http.HandlerFunc(h.restart)))
	mux.Handle("DELETE /api/v1/spaces/{id}/region/restart", require(http.HandlerFunc(h.cancelRestart)))
}

func (h *Handler) getEnvironment(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r)
	if !ok { return }
	spaceID := r.PathValue("id")
	if !isUUID(spaceID) { fail(w, 404, "space not found"); return }
	var owner, status string
	var isManager bool
	err := h.DB.QueryRow(r.Context(), `
		SELECT s.owner_user_id::text,s.status,
		       EXISTS(SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$2)
		FROM imago_spaces s WHERE s.id=$1
	`, spaceID, u.ID).Scan(&owner, &status, &isManager)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (status == "deletion_pending" || (status != "published" && !canManageRegion(u.EffectiveRole, owner, u.ID, isManager)))) {
		fail(w, 404, "space not found"); return
	}
	if err != nil { fail(w, 500, "could not load Space"); return }
	var environment json.RawMessage
	err = h.DB.QueryRow(r.Context(), `
		SELECT environment FROM imago_region_settings WHERE space_id=$1
	`, spaceID).Scan(&environment)
	if errors.Is(err, pgx.ErrNoRows) { environment = json.RawMessage(`{}`) } else if err != nil {
		fail(w, 500, "could not load shared environment"); return
	}
	if len(environment) == 0 { environment = json.RawMessage(`{}`) }
	w.Header().Set("Cache-Control", "private, no-store")
	respond(w, 200, map[string]json.RawMessage{"environment": environment})
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r); if !ok { return }
	spaceID, ok := h.authorizeSpace(w, r, u); if !ok { return }
	out, err := h.readSettings(r, spaceID)
	if err != nil { fail(w, 500, "could not load region settings"); return }
	respond(w, 200, out)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r); if !ok { return }
	spaceID, ok := h.authorizeSpace(w, r, u); if !ok { return }
	var in struct {
		DisableFlying *bool `json:"disableFlying"`
		DisableScripts *bool `json:"disableScripts"`
		DisablePhysics *bool `json:"disablePhysics"`
		AllowDamage *bool `json:"allowDamage"`
		TerrainLayers json.RawMessage `json:"terrainLayers"`
		TerrainHeightRanges json.RawMessage `json:"terrainHeightRanges"`
		Environment json.RawMessage `json:"environment"`
		CovenantText *string `json:"covenantText"`
		CovenantURL *string `json:"covenantUrl"`
	}
	if !decode(w, r, &in) { return }
	if in.TerrainLayers != nil && !validTerrainLayers(in.TerrainLayers) { fail(w, 400, "terrainLayers must be a JSON array containing exactly four layer definitions"); return }
	if in.TerrainHeightRanges != nil && !validJSONObject(in.TerrainHeightRanges) { fail(w, 400, "terrainHeightRanges must be a JSON object"); return }
	if in.Environment != nil && !validJSONObject(in.Environment) { fail(w, 400, "environment must be a JSON object no larger than 64 KiB"); return }
	covenantText, covenantURL := (*string)(nil), (*string)(nil)
	if in.CovenantText != nil {
		value := strings.TrimSpace(*in.CovenantText)
		if utf8.RuneCountInString(value) > 10000 { fail(w, 400, "covenantText must be at most 10000 characters"); return }
		covenantText = &value
	}
	if in.CovenantURL != nil {
		value := strings.TrimSpace(*in.CovenantURL)
		if !validCovenantURL(value) { fail(w, 400, "covenantUrl must be an empty value or an http(s) URL"); return }
		covenantURL = &value
	}
	_, err := h.DB.Exec(r.Context(), `
		INSERT INTO imago_region_settings(space_id) VALUES($1) ON CONFLICT(space_id) DO NOTHING
	`, spaceID)
	if err != nil { fail(w, 500, "could not initialize region settings"); return }
	_, err = h.DB.Exec(r.Context(), `
		UPDATE imago_region_settings SET
			disable_flying=COALESCE($2,disable_flying),
			disable_scripts=COALESCE($3,disable_scripts),
			disable_physics=COALESCE($4,disable_physics),
			allow_damage=COALESCE($5,allow_damage),
			terrain_layers=COALESCE($6::jsonb,terrain_layers),
			terrain_height_ranges=COALESCE($7::jsonb,terrain_height_ranges),
			covenant_text=COALESCE($8,covenant_text),
			covenant_url=COALESCE($9,covenant_url),
			environment=COALESCE($10::jsonb,environment),
			updated_at=now()
		WHERE space_id=$1
	`, spaceID, in.DisableFlying, in.DisableScripts, in.DisablePhysics, in.AllowDamage, nullableJSON(in.TerrainLayers), nullableJSON(in.TerrainHeightRanges), covenantText, covenantURL, nullableJSON(in.Environment))
	if err != nil { fail(w, 500, "could not update region settings"); return }
	out, err := h.readSettings(r, spaceID)
	if err != nil { fail(w, 500, "region settings updated but could not be reloaded"); return }
	respond(w, 200, out)
}

func (h *Handler) addManager(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r); if !ok { return }
	spaceID, ok := h.authorizeSpaceOwnerOrAdmin(w, r, u); if !ok { return }
	var in struct { UserID string `json:"userId"` }
	if !decode(w, r, &in) { return }
	if !isUUID(in.UserID) || in.UserID == u.ID { fail(w, 400, "valid non-owner userId is required"); return }
	tx, err := h.DB.Begin(r.Context()); if err != nil { fail(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	var ownerID string
	if err = tx.QueryRow(r.Context(), `SELECT owner_user_id::text FROM imago_spaces WHERE id=$1 FOR UPDATE`, spaceID).Scan(&ownerID); err != nil { fail(w, 404, "space not found"); return }
	if in.UserID == ownerID { fail(w, 400, "the Space owner cannot be assigned as a manager or banned"); return }
	var exists bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_users WHERE id=$1 AND account_status='active')`, in.UserID).Scan(&exists); err != nil || !exists { fail(w, 404, "manager account not found"); return }
	var count int
	if err = tx.QueryRow(r.Context(), `SELECT count(*) FROM imago_estate_managers WHERE space_id=$1`, spaceID).Scan(&count); err != nil { fail(w, 500, "could not count estate managers"); return }
	var already bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_estate_managers WHERE space_id=$1 AND user_id=$2)`, spaceID, in.UserID).Scan(&already); err != nil { fail(w, 500, "could not check estate manager"); return }
	if !already && count >= maxEstateManagers { fail(w, 409, "estate manager limit is 20"); return }
	_, err = tx.Exec(r.Context(), `INSERT INTO imago_estate_managers(space_id,user_id,added_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, spaceID, in.UserID, u.ID)
	if err != nil { fail(w, 500, "could not add estate manager"); return }
	if err = tx.Commit(r.Context()); err != nil { fail(w, 500, "could not save estate manager"); return }
	out, err := h.readSettings(r, spaceID); if err != nil { fail(w, 500, "manager added but settings could not be reloaded"); return }
	respond(w, 200, out)
}

func (h *Handler) removeManager(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r); if !ok { return }
	spaceID, ok := h.authorizeSpaceOwnerOrAdmin(w, r, u); if !ok { return }
	userID := r.PathValue("userId"); if !isUUID(userID) { fail(w, 404, "estate manager not found"); return }
	if _, err := h.DB.Exec(r.Context(), `DELETE FROM imago_estate_managers WHERE space_id=$1 AND user_id=$2`, spaceID, userID); err != nil { fail(w, 500, "could not remove estate manager"); return }
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) addBan(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r); if !ok { return }
	spaceID, ok := h.authorizeSpace(w, r, u); if !ok { return }
	var in struct { UserID string `json:"userId"`; Reason string `json:"reason"` }
	if !decode(w, r, &in) { return }
	in.Reason = strings.TrimSpace(in.Reason)
	if !isUUID(in.UserID) || in.UserID == u.ID || utf8.RuneCountInString(in.Reason) > 500 { fail(w, 400, "valid non-owner userId and a reason up to 500 characters are required"); return }
	tx, err := h.DB.Begin(r.Context()); if err != nil { fail(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	var ownerID string
	if err = tx.QueryRow(r.Context(), `SELECT owner_user_id::text FROM imago_spaces WHERE id=$1 FOR UPDATE`, spaceID).Scan(&ownerID); err != nil { fail(w, 404, "space not found"); return }
	if in.UserID == ownerID { fail(w, 400, "the Space owner cannot be assigned as a manager or banned"); return }
	var exists bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_users WHERE id=$1 AND account_status='active')`, in.UserID).Scan(&exists); err != nil || !exists { fail(w, 404, "account to ban not found"); return }
	var count int
	if err = tx.QueryRow(r.Context(), `SELECT count(*) FROM imago_estate_bans WHERE space_id=$1`, spaceID).Scan(&count); err != nil { fail(w, 500, "could not count estate bans"); return }
	var already bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_estate_bans WHERE space_id=$1 AND banned_user_id=$2)`, spaceID, in.UserID).Scan(&already); err != nil { fail(w, 500, "could not check estate ban"); return }
	if !already && count >= maxEstateBans { fail(w, 409, "estate ban limit is 500"); return }
	_, err = tx.Exec(r.Context(), `INSERT INTO imago_estate_bans(space_id,banned_user_id,banned_by,reason) VALUES($1,$2,$3,$4) ON CONFLICT(space_id,banned_user_id) DO UPDATE SET reason=EXCLUDED.reason`, spaceID, in.UserID, u.ID, in.Reason)
	if err != nil { fail(w, 500, "could not add estate ban"); return }
	// Revoke any estate manager privileges when banning an account from this Space.
	if _, err = tx.Exec(r.Context(), `DELETE FROM imago_estate_managers WHERE space_id=$1 AND user_id=$2`, spaceID, in.UserID); err != nil { fail(w, 500, "could not revoke banned user's manager access"); return }
	if err = tx.Commit(r.Context()); err != nil { fail(w, 500, "could not save estate ban"); return }
	out, err := h.readSettings(r, spaceID); if err != nil { fail(w, 500, "ban added but settings could not be reloaded"); return }
	respond(w, 200, out)
}

func (h *Handler) removeBan(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r); if !ok { return }
	spaceID, ok := h.authorizeSpace(w, r, u); if !ok { return }
	userID := r.PathValue("userId"); if !isUUID(userID) { fail(w, 404, "estate ban not found"); return }
	if _, err := h.DB.Exec(r.Context(), `DELETE FROM imago_estate_bans WHERE space_id=$1 AND banned_user_id=$2`, spaceID, userID); err != nil { fail(w, 500, "could not remove estate ban"); return }
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) restart(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r); if !ok { return }
	spaceID, ok := h.authorizeSpace(w, r, u); if !ok { return }
	// Expire stale pending jobs older than 5 minutes so an offline worker cannot deadlock the region.
	_, _ = h.DB.Exec(r.Context(), `UPDATE imago_region_restart_jobs SET status='failed' WHERE space_id=$1 AND status='pending' AND requested_at < now() - interval '5 minutes'`, spaceID)
	id, err := newUUID(); if err != nil { fail(w, 500, "could not create restart request"); return }
	var job RestartJob
	err = h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_region_restart_jobs(id,space_id,requested_by)
		VALUES($1,$2,$3)
		ON CONFLICT (space_id) WHERE status IN ('pending','running') DO NOTHING
		RETURNING id::text,status,requested_at
	`, id, spaceID, u.ID).Scan(&job.ID, &job.Status, &job.RequestedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		err = h.DB.QueryRow(r.Context(), `SELECT id::text,status,requested_at FROM imago_region_restart_jobs WHERE space_id=$1 AND status IN ('pending','running')`, spaceID).Scan(&job.ID, &job.Status, &job.RequestedAt)
	}
	if err != nil { fail(w, 500, "could not queue region restart"); return }
	respond(w, http.StatusAccepted, map[string]any{"job": job, "message": "restart queued; a region worker must execute this request"})
}

func (h *Handler) cancelRestart(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r); if !ok { return }
	spaceID, ok := h.authorizeSpace(w, r, u); if !ok { return }
	if _, err := h.DB.Exec(r.Context(), `UPDATE imago_region_restart_jobs SET status='failed' WHERE space_id=$1 AND status='pending'`, spaceID); err != nil {
		fail(w, 500, "could not cancel pending restart"); return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) authorizeSpaceOwnerOrAdmin(w http.ResponseWriter, r *http.Request, u auth.User) (string, bool) {
	id := r.PathValue("id")
	if !isUUID(id) { fail(w, 404, "space not found"); return "", false }
	var owner, status string
	err := h.DB.QueryRow(r.Context(), `SELECT owner_user_id::text, status FROM imago_spaces WHERE id=$1`, id).Scan(&owner, &status)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && status == "deletion_pending") {
		fail(w, 404, "space not found"); return "", false
	}
	if err != nil { fail(w, 500, "could not authorize space"); return "", false }
	if u.EffectiveRole != "admin" && owner != u.ID {
		fail(w, 403, "only the Space owner or platform admin can manage Estate Managers"); return "", false
	}
	return id, true
}

func (h *Handler) authorizeSpace(w http.ResponseWriter, r *http.Request, u auth.User) (string, bool) {
	id := r.PathValue("id")
	if !isUUID(id) { fail(w, 404, "space not found"); return "", false }
	var owner, status string
	var isManager bool
	err := h.DB.QueryRow(r.Context(), `
		SELECT s.owner_user_id::text,s.status,
		       EXISTS(SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$2)
		FROM imago_spaces s WHERE s.id=$1
	`, id, u.ID).Scan(&owner, &status, &isManager)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (status == "deletion_pending" || !canManageRegion(u.EffectiveRole, owner, u.ID, isManager))) {
		fail(w, 404, "space not found"); return "", false
	}
	if err != nil { fail(w, 500, "could not load space"); return "", false }
	return id, true
}

func (h *Handler) readSettings(r *http.Request, spaceID string) (HandlerResponse, error) {
	var out HandlerResponse
	_, err := h.DB.Exec(r.Context(), `
		INSERT INTO imago_region_settings(space_id) VALUES($1) ON CONFLICT(space_id) DO NOTHING
	`, spaceID)
	if err != nil { return out, err }
	out.Settings = Settings{Managers: []Manager{}, Bans: []Ban{}}
	err = h.DB.QueryRow(r.Context(), `
		SELECT space_id::text,disable_flying,disable_scripts,disable_physics,allow_damage,
		       terrain_layers,terrain_height_ranges,covenant_text,covenant_url,environment,updated_at
		FROM imago_region_settings WHERE space_id=$1
	`, spaceID).Scan(&out.Settings.SpaceID,&out.Settings.DisableFlying,&out.Settings.DisableScripts,&out.Settings.DisablePhysics,&out.Settings.AllowDamage,&out.Settings.TerrainLayers,&out.Settings.TerrainHeightRanges,&out.Settings.CovenantText,&out.Settings.CovenantURL,&out.Settings.Environment,&out.Settings.UpdatedAt)
	if err != nil { return out, err }
	rows, err := h.DB.Query(r.Context(), `
		SELECT m.user_id::text,COALESCE(u.display_name,''),m.created_at
		FROM imago_estate_managers m JOIN imago_users u ON u.id=m.user_id
		WHERE m.space_id=$1 ORDER BY m.created_at
	`, spaceID)
	if err != nil { return out, err }
	for rows.Next() { var item Manager; if err := rows.Scan(&item.UserID,&item.DisplayName,&item.CreatedAt); err != nil { rows.Close(); return out, err }; out.Settings.Managers=append(out.Settings.Managers,item) }
	if err := rows.Err(); err != nil { rows.Close(); return out, err }; rows.Close()
	rows, err = h.DB.Query(r.Context(), `
		SELECT b.banned_user_id::text,COALESCE(u.display_name,''),b.reason,b.created_at
		FROM imago_estate_bans b JOIN imago_users u ON u.id=b.banned_user_id
		WHERE b.space_id=$1 ORDER BY b.created_at DESC
	`, spaceID)
	if err != nil { return out, err }
	for rows.Next() { var item Ban; if err := rows.Scan(&item.UserID,&item.DisplayName,&item.Reason,&item.CreatedAt); err != nil { rows.Close(); return out, err }; out.Settings.Bans=append(out.Settings.Bans,item) }
	if err := rows.Err(); err != nil { rows.Close(); return out, err }; rows.Close()
	var job RestartJob
	err = h.DB.QueryRow(r.Context(), `SELECT id::text,status,requested_at FROM imago_region_restart_jobs WHERE space_id=$1 AND status IN ('pending','running') ORDER BY requested_at DESC LIMIT 1`, spaceID).Scan(&job.ID,&job.Status,&job.RequestedAt)
	if err == nil { out.Restart=&job } else if !errors.Is(err, pgx.ErrNoRows) { return out, err }
	return out,nil
}

func canManageRegion(role, ownerID, actorID string, isEstateManager bool) bool {
	return role == "admin" || (ownerID != "" && ownerID == actorID) || isEstateManager
}

func currentUser(w http.ResponseWriter, r *http.Request) (auth.User, bool) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok { fail(w, 401, "authentication required"); return u, false }
	return u,true
}
func validTerrainLayers(raw json.RawMessage) bool {
	if len(raw)==0 || len(raw)>64<<10 || !json.Valid(raw) { return false }
	var layers []json.RawMessage
	if json.Unmarshal(raw,&layers)!=nil || len(layers)!=4 { return false }
	for _, layer := range layers { if !validJSONObject(layer) { return false } }
	return true
}
func validJSONObject(raw json.RawMessage) bool {
	if len(raw)==0 || len(raw)>64<<10 || !json.Valid(raw) { return false }
	var object map[string]json.RawMessage
	return json.Unmarshal(raw,&object)==nil && object!=nil
}
func nullableJSON(raw json.RawMessage) any { if len(raw)==0 { return nil }; return string(raw) }
func validCovenantURL(value string) bool {
	if value=="" { return true }
	parsed,err:=url.ParseRequestURI(value)
	return err==nil && (parsed.Scheme=="https" || parsed.Scheme=="http") && parsed.Host!=""
}
func isUUID(value string) bool {
	if len(value)!=36 { return false }
	for i,c:=range value { if i==8||i==13||i==18||i==23 { if c!='-' { return false }; continue }; if !((c>='0'&&c<='9')||(c>='a'&&c<='f')||(c>='A'&&c<='F')) { return false } }
	return true
}
func newUUID() (string,error) {
	var b [16]byte
	if _,err:=rand.Read(b[:]); err!=nil { return "",err }
	b[6]=(b[6]&0x0f)|0x40
	b[8]=(b[8]&0x3f)|0x80
	h:=hex.EncodeToString(b[:])
	return h[:8]+"-"+h[8:12]+"-"+h[12:16]+"-"+h[16:20]+"-"+h[20:],nil
}
func decode(w http.ResponseWriter,r *http.Request,v any) bool {
	r.Body=http.MaxBytesReader(w,r.Body,64<<10); d:=json.NewDecoder(r.Body); d.DisallowUnknownFields()
	if err:=d.Decode(v);err!=nil { fail(w,400,"invalid JSON body");return false }
	if err:=d.Decode(new(any));!errors.Is(err,io.EOF) { fail(w,400,"request must contain one JSON object");return false }
	return true
}
func respond(w http.ResponseWriter,status int,value any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_ = json.NewEncoder(w).Encode(value)}
func fail(w http.ResponseWriter,status int,message string){respond(w,status,map[string]string{"error":message})}
