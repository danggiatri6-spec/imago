package avatarassets

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
)

const (
	maxOutfitManifestBytes = 64 << 10
	maxOutfitScreenshotBytes = 1 << 20
)


type outfitManifestAssetRefs struct {
	AvatarAssetID string `json:"avatarAssetId"`
	RiggedWearableAssetIDs []string `json:"riggedWearableAssetIds"`
	PlatformAccessoryAssetIDs []string `json:"platformAccessoryAssetIds"`
}

func parseOutfitManifestAssetRefs(raw []byte) (outfitManifestAssetRefs, error) {
	var refs outfitManifestAssetRefs
	if err := json.Unmarshal(raw, &refs); err != nil {
		return refs, errors.New("invalid outfit manifest")
	}
	if refs.AvatarAssetID != "" && !isUUID(refs.AvatarAssetID) {
		return refs, errors.New("avatarAssetId must reference a platform asset UUID")
	}
	if len(refs.RiggedWearableAssetIDs) > 20 {
		return refs, errors.New("an outfit can reference at most 20 Rigged Clothing assets")
	}
	seen := make(map[string]struct{}, len(refs.RiggedWearableAssetIDs))
	unique := refs.RiggedWearableAssetIDs[:0]
	for _, id := range refs.RiggedWearableAssetIDs {
		if !isUUID(id) {
			return refs, errors.New("riggedWearableAssetIds must contain platform asset UUIDs")
		}
		if _, exists := seen[id]; exists {
			continue
		}
		seen[id] = struct{}{}
		unique = append(unique, id)
	}
	refs.RiggedWearableAssetIDs = unique
	if len(refs.PlatformAccessoryAssetIDs) > 32 {
		return refs, errors.New("an outfit can reference at most 32 platform Accessory assets")
	}
	seenAccessories := make(map[string]struct{}, len(refs.PlatformAccessoryAssetIDs))
	uniqueAccessories := refs.PlatformAccessoryAssetIDs[:0]
	for _, id := range refs.PlatformAccessoryAssetIDs {
		if !isUUID(id) {
			return refs, errors.New("platformAccessoryAssetIds must contain platform asset UUIDs")
		}
		if _, exists := seenAccessories[id]; exists { continue }
		seenAccessories[id] = struct{}{}
		uniqueAccessories = append(uniqueAccessories, id)
	}
	refs.PlatformAccessoryAssetIDs = uniqueAccessories
	return refs, nil
}

func (h *Handler) validateOutfitManifestAssets(r *http.Request, raw []byte) error {
	refs, err := parseOutfitManifestAssetRefs(raw)
	if err != nil {
		return err
	}
	if refs.AvatarAssetID != "" {
		var exists bool
		err = h.DB.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_avatar_assets WHERE id=$1 AND asset_type='avatar' AND publication_state='published')`, refs.AvatarAssetID).Scan(&exists)
		if err != nil {
			return errors.New("could not validate outfit Avatar asset")
		}
		if !exists {
			return errors.New("outfit Avatar asset is missing or unpublished")
		}
	}
	for _, id := range refs.RiggedWearableAssetIDs {
		var exists bool
		err = h.DB.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_avatar_assets WHERE id=$1 AND asset_type='clothing' AND publication_state='published' AND compatibility->>'rigProfile'='sl-bento' AND compatibility->>'match'='direct')`, id).Scan(&exists)
		if err != nil { return errors.New("could not validate outfit Rigged Clothing") }
		if !exists { return errors.New("outfit contains missing, unpublished, or incompatible Rigged Clothing") }
	}
	for _, id := range refs.PlatformAccessoryAssetIDs {
		var exists bool
		err = h.DB.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_avatar_assets WHERE id=$1 AND asset_type='accessory' AND publication_state='published')`, id).Scan(&exists)
		if err != nil { return errors.New("could not validate outfit platform Accessory") }
		if !exists { return errors.New("outfit contains missing or unpublished platform Accessory") }
	}
	return nil
}

type OutfitPreset struct {
	ID string `json:"id"`
	Name string `json:"name"`
	Description string `json:"description"`
	Manifest json.RawMessage `json:"manifest"`
	ScreenshotURL string `json:"screenshotUrl,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func (h *Handler) registerOutfitRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.Handle("GET /api/avatar-outfits", require(http.HandlerFunc(h.listOutfits)))
	mux.Handle("POST /api/avatar-outfits", require(http.HandlerFunc(h.saveOutfit)))
	mux.Handle("PUT /api/avatar-outfits/{id}", require(http.HandlerFunc(h.saveOutfit)))
	mux.Handle("DELETE /api/avatar-outfits/{id}", require(http.HandlerFunc(h.deleteOutfit)))
	mux.Handle("GET /api/avatar-outfits/{id}/screenshot", require(http.HandlerFunc(h.outfitScreenshot)))
}

func outfitUser(r *http.Request) (string, bool) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok || strings.TrimSpace(u.ID) == "" { return "", false }
	return u.ID, true
}

func (h *Handler) listOutfits(w http.ResponseWriter, r *http.Request) {
	userID, ok := outfitUser(r); if !ok { fail(w, 401, "authentication required"); return }
	rows, err := h.DB.Query(r.Context(), `SELECT id::text,name,description,asset_manifest,COALESCE(screenshot_storage_key,''),created_at,updated_at FROM imago_avatar_outfit_presets WHERE owner_user_id=$1 AND NOT is_builtin ORDER BY updated_at DESC LIMIT 100`, userID)
	if err != nil { fail(w, 500, "could not list outfit presets"); return }; defer rows.Close()
	items := make([]OutfitPreset, 0)
	for rows.Next() {
		var item OutfitPreset; var screenshotKey string
		if err := rows.Scan(&item.ID,&item.Name,&item.Description,&item.Manifest,&screenshotKey,&item.CreatedAt,&item.UpdatedAt); err != nil { fail(w,500,"could not read outfit presets"); return }
		if screenshotKey != "" { item.ScreenshotURL = "/api/avatar-outfits/"+item.ID+"/screenshot" }
		items = append(items,item)
	}
	if rows.Err()!=nil { fail(w,500,"could not read outfit presets"); return }
	writeJSON(w,200,map[string]any{"outfits":items})
}

func (h *Handler) saveOutfit(w http.ResponseWriter, r *http.Request) {
	userID, ok := outfitUser(r); if !ok { fail(w,401,"authentication required"); return }
	r.Body=http.MaxBytesReader(w,r.Body,maxOutfitManifestBytes+maxOutfitScreenshotBytes+(1<<20))
	if err:=r.ParseMultipartForm(2<<20); err!=nil { fail(w,400,"invalid outfit payload or screenshot exceeds 1 MB"); return }
	if r.MultipartForm!=nil { defer r.MultipartForm.RemoveAll() }
	name:=strings.TrimSpace(r.FormValue("name")); description:=strings.TrimSpace(r.FormValue("description"))
	if name=="" || len([]rune(name))>64 || len([]rune(description))>1000 { fail(w,400,"name is required (max 64 characters); description max 1000"); return }
	manifest:=json.RawMessage(r.FormValue("manifest"))
	if len(manifest)==0 || len(manifest)>maxOutfitManifestBytes || !validJSONObject(manifest) { fail(w,400,"manifest must be a JSON object up to 64 KB"); return }
	if err:=h.validateOutfitManifestAssets(r,manifest); err!=nil { fail(w,400,err.Error()); return }
	var screenshot []byte; screenshotType:=""
	file,header,err:=r.FormFile("screenshot")
	if err==nil {
		defer file.Close()
		if header.Size<1 || header.Size>maxOutfitScreenshotBytes { fail(w,400,"screenshot must be between 1 byte and 1 MB"); return }
		screenshot,err=io.ReadAll(io.LimitReader(file,maxOutfitScreenshotBytes+1))
		if err!=nil || len(screenshot)==0 || len(screenshot)>maxOutfitScreenshotBytes { fail(w,400,"invalid screenshot"); return }
		screenshotType=detectOutfitScreenshotContentType(screenshot)
		if !validOutfitScreenshot(screenshotType,screenshot) { fail(w,400,"screenshot must be a valid JPEG, PNG, or WebP image"); return }
	} else if !errors.Is(err,http.ErrMissingFile) { fail(w,400,"invalid screenshot upload"); return }
	id:=r.PathValue("id"); isUpdate:=r.Method==http.MethodPut
	if isUpdate && !isUUID(id) { fail(w,404,"outfit preset not found"); return }
	var screenshotKey any
	if isUpdate {
		var existing string
		err=h.DB.QueryRow(r.Context(),`SELECT COALESCE(screenshot_storage_key,'') FROM imago_avatar_outfit_presets WHERE id=$1 AND owner_user_id=$2 AND NOT is_builtin`,id,userID).Scan(&existing)
		if errors.Is(err,pgx.ErrNoRows) { fail(w,404,"outfit preset not found"); return }; if err!=nil { fail(w,500,"could not load outfit preset"); return }
		if existing!="" { screenshotKey=existing }
	} else {
		id,err=newID(); if err!=nil { fail(w,500,"could not allocate outfit id"); return }
	}
	if len(screenshot)>0 {
		if !h.configured() { fail(w,503,"cloud object storage is not configured"); return }
		key:="imago/outfit-screenshots/"+userID+"/"+id+".jpg"
		if screenshotType=="image/png" { key="imago/outfit-screenshots/"+userID+"/"+id+".png" } else if screenshotType=="image/webp" { key="imago/outfit-screenshots/"+userID+"/"+id+".webp" }
		if err:=h.objectRequest(r.Context(),http.MethodPut,key,screenshot,screenshotType); err!=nil { fail(w,502,"screenshot upload failed"); return }
		screenshotKey=key
	}
	var item OutfitPreset
	if isUpdate {
		err=h.DB.QueryRow(r.Context(),`UPDATE imago_avatar_outfit_presets SET name=$3,description=$4,asset_manifest=$5::jsonb,screenshot_storage_key=$6,screenshot_content_type=CASE WHEN $6::text IS NULL THEN NULL WHEN $7='' THEN screenshot_content_type ELSE $7 END,screenshot_byte_size=CASE WHEN $6::text IS NULL THEN NULL WHEN $8=0 THEN screenshot_byte_size ELSE $8 END,updated_at=now() WHERE id=$1 AND owner_user_id=$2 AND NOT is_builtin RETURNING id::text,name,description,asset_manifest,created_at,updated_at`,id,userID,name,description,string(manifest),screenshotKey,screenshotType,len(screenshot)).Scan(&item.ID,&item.Name,&item.Description,&item.Manifest,&item.CreatedAt,&item.UpdatedAt)
	} else {
		err=h.DB.QueryRow(r.Context(),`INSERT INTO imago_avatar_outfit_presets(id,owner_user_id,name,description,asset_manifest,screenshot_storage_key,screenshot_content_type,screenshot_byte_size) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,NULLIF($8,0)) RETURNING id::text,name,description,asset_manifest,created_at,updated_at`,id,userID,name,description,string(manifest),screenshotKey,nullableString(screenshotType),len(screenshot)).Scan(&item.ID,&item.Name,&item.Description,&item.Manifest,&item.CreatedAt,&item.UpdatedAt)
	}
	if err!=nil { fail(w,500,"could not save outfit preset"); return }
	if screenshotKey!=nil { item.ScreenshotURL="/api/avatar-outfits/"+item.ID+"/screenshot" }
	writeJSON(w,200,item)
}

func nullableString(value string) any { if value=="" { return nil }; return value }

func (h *Handler) deleteOutfit(w http.ResponseWriter,r *http.Request) {
	userID,ok:=outfitUser(r); if !ok { fail(w,401,"authentication required"); return }
	id:=r.PathValue("id"); if !isUUID(id) { fail(w,404,"outfit preset not found"); return }
	tag,err:=h.DB.Exec(r.Context(),`DELETE FROM imago_avatar_outfit_presets WHERE id=$1 AND owner_user_id=$2 AND NOT is_builtin`,id,userID)
	if err!=nil { fail(w,500,"could not delete outfit preset"); return }; if tag.RowsAffected()==0 { fail(w,404,"outfit preset not found"); return }
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) outfitScreenshot(w http.ResponseWriter,r *http.Request) {
	userID,ok:=outfitUser(r); if !ok { fail(w,401,"authentication required"); return }
	id:=r.PathValue("id"); if !isUUID(id) { fail(w,404,"outfit screenshot not found"); return }
	var key,contentType string; var size int64
	err:=h.DB.QueryRow(r.Context(),`SELECT screenshot_storage_key,screenshot_content_type,screenshot_byte_size FROM imago_avatar_outfit_presets WHERE id=$1 AND owner_user_id=$2 AND NOT is_builtin AND screenshot_storage_key IS NOT NULL`,id,userID).Scan(&key,&contentType,&size)
	if errors.Is(err,pgx.ErrNoRows) { fail(w,404,"outfit screenshot not found"); return }; if err!=nil { fail(w,500,"could not load outfit screenshot"); return }
	resp,err:=h.objectGet(r.Context(),key); if err!=nil { fail(w,502,"screenshot download failed"); return }; defer resp.Body.Close()
	w.Header().Set("Content-Type",contentType); w.Header().Set("Content-Length",int64Header(size)); w.Header().Set("Cache-Control","private, max-age=300"); w.Header().Set("X-Content-Type-Options","nosniff")
	w.WriteHeader(200); _,_=io.Copy(w,io.LimitReader(resp.Body,maxOutfitScreenshotBytes))
}

func int64Header(value int64) string { return strconv.FormatInt(value, 10) }

func detectOutfitScreenshotContentType(data []byte) string {
	if len(data)>=3 && data[0]==0xff && data[1]==0xd8 && data[2]==0xff { return "image/jpeg" }
	if len(data)>=8 && string(data[:8])=="\x89PNG\r\n\x1a\n" { return "image/png" }
	if len(data)>=12 && string(data[:4])=="RIFF" && string(data[8:12])=="WEBP" { return "image/webp" }
	return "application/octet-stream"
}

func validOutfitScreenshot(contentType string, data []byte) bool {
	switch contentType {
	case "image/jpeg": return len(data)>=3 && data[0]==0xff && data[1]==0xd8 && data[2]==0xff
	case "image/png": return len(data)>=8 && string(data[:8])=="\x89PNG\r\n\x1a\n"
	case "image/webp": return len(data)>=12 && string(data[:4])=="RIFF" && string(data[8:12])=="WEBP"
	default: return false
	}
}
