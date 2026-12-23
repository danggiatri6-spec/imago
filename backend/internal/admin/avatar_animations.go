package admin

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
)

type avatarDefaultState struct {
	ID string `json:"id"`
	Label string `json:"label"`
	MaleAssetID *string `json:"maleAssetId"`
	FemaleAssetID *string `json:"femaleAssetId"`
}

type avatarAnimationAsset struct {
	ID string `json:"id"`
	Name string `json:"name"`
	FileName string `json:"fileName"`
}

var avatarDefaultStates = []struct { ID, Label string }{
	{"stand-1", "站立姿势 1"}, {"stand-2", "站立姿势 2"}, {"stand-3", "站立姿势 3"}, {"stand-4", "站立姿势 4"},
	{"stand", "站立"}, {"walk", "行走"}, {"run", "跑步"}, {"fly", "飞行"}, {"fly-slow", "慢速飞行"},
	{"hover", "悬停"}, {"hover-up", "向上悬停"}, {"hover-down", "向下悬停"},
	{"land", "着陆"}, {"soft-land", "轻柔着陆"}, {"sit", "坐下"}, {"sit-ground", "地面坐姿"},
	{"talk", "说话"}, {"turn-left", "向左转身"}, {"turn-right", "向右转身"},
}

func (h *Handler) getAvatarDefaultAnimations(w http.ResponseWriter, r *http.Request) {
	if _, ok := auth.UserFromContext(r.Context()); !ok { fail(w, http.StatusUnauthorized, "authentication required"); return }
	var assets []avatarAnimationAsset
	rows, err := h.DB.Query(r.Context(), `
		SELECT a.id::text, a.name, a.file_name
		FROM imago_inventory_assets a
		JOIN imago_users u ON u.id=a.owner_user_id
		WHERE lower(u.email)=ANY($1::text[]) AND a.asset_type='animation'
		  AND a.content_type='application/x-bvh' AND lower(a.file_name) LIKE '%.bvh'
		  AND a.deleted_at IS NULL
		ORDER BY lower(a.name), lower(a.file_name)
	`, h.SuperAdminEmails)
	if err != nil { fail(w, 500, "could not list platform BVH animations"); return }
	defer rows.Close()
	assets = make([]avatarAnimationAsset, 0)
	for rows.Next() {
		var asset avatarAnimationAsset
		if err := rows.Scan(&asset.ID, &asset.Name, &asset.FileName); err != nil { fail(w, 500, "could not read platform BVH animations"); return }
		assets = append(assets, asset)
	}
	if rows.Err() != nil { fail(w, 500, "could not read platform BVH animations"); return }

	states := make([]avatarDefaultState, 0, len(avatarDefaultStates))
	for _, definition := range avatarDefaultStates {
		state := avatarDefaultState{ID: definition.ID, Label: definition.Label}
		err := h.DB.QueryRow(r.Context(), `SELECT male_asset_id::text, female_asset_id::text FROM imago_avatar_default_animations WHERE state_id=$1`, definition.ID).Scan(&state.MaleAssetID, &state.FemaleAssetID)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) { fail(w, 500, "could not load avatar default animation mapping"); return }
		states = append(states, state)
	}
	writeJSON(w, 200, map[string]any{"states": states, "assets": assets})
}

func (h *Handler) putAvatarDefaultAnimations(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.UserFromContext(r.Context())
	if !ok { fail(w, http.StatusUnauthorized, "authentication required"); return }
	if !h.isSuperAdminEmail(actor.Email) { fail(w, http.StatusForbidden, "super admin permission required"); return }
	var input struct { States []struct {
		ID string `json:"id"`
		MaleAssetID *string `json:"maleAssetId"`
		FemaleAssetID *string `json:"femaleAssetId"`
	} `json:"states"` }
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil { fail(w, 400, "invalid avatar animation mapping"); return }
	validStates := make(map[string]bool, len(avatarDefaultStates))
	for _, state := range avatarDefaultStates { validStates[state.ID] = true }
	if len(input.States) != len(avatarDefaultStates) { fail(w, 400, "all default animation states must be supplied"); return }
	seen := make(map[string]bool, len(input.States))
	tx, err := h.DB.Begin(r.Context())
	if err != nil { fail(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())
	for _, state := range input.States {
		state.ID = strings.TrimSpace(state.ID)
		if !validStates[state.ID] || seen[state.ID] { fail(w, 400, "unknown or duplicate default animation state"); return }
		seen[state.ID] = true
		for _, assetID := range []*string{state.MaleAssetID, state.FemaleAssetID} {
			if assetID == nil || strings.TrimSpace(*assetID) == "" { continue }
			var exists bool
			err := tx.QueryRow(r.Context(), `
				SELECT EXISTS(
					SELECT 1 FROM imago_inventory_assets a
					WHERE a.id=$1 AND a.owner_user_id=(SELECT id FROM imago_users WHERE lower(email)=ANY($2::text[]) ORDER BY created_at LIMIT 1)
					  AND a.asset_type='animation' AND a.content_type='application/x-bvh'
					  AND lower(a.file_name) LIKE '%.bvh' AND a.deleted_at IS NULL
				)
			`, strings.TrimSpace(*assetID), h.SuperAdminEmails).Scan(&exists)
			if err != nil || !exists { fail(w, 400, "selected BVH must be an active platform Animation in the super-admin Inventory"); return }
			*assetID = strings.TrimSpace(*assetID)
		}
		_, err = tx.Exec(r.Context(), `
			INSERT INTO imago_avatar_default_animations(state_id,male_asset_id,female_asset_id,updated_at)
			VALUES($1,$2,$3,now())
			ON CONFLICT(state_id) DO UPDATE SET male_asset_id=EXCLUDED.male_asset_id,
			  female_asset_id=EXCLUDED.female_asset_id, updated_at=now()
		`, state.ID, state.MaleAssetID, state.FemaleAssetID)
		if err != nil { fail(w, 500, "could not save avatar default animation mapping"); return }
	}
	if err := tx.Commit(r.Context()); err != nil { fail(w, 500, "could not save avatar default animation mapping"); return }
	h.getAvatarDefaultAnimations(w, r)
}
