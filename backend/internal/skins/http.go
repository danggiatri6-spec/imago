package skins

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"path"
	"strings"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxSkinPackageBytes = 22 << 20

type Handler struct { DB *pgxpool.Pool }

type Skin struct {
	ID string `json:"id"`
	OwnerUserID string `json:"ownerUserId"`
	Name string `json:"name"`
	MimeType string `json:"mimeType"`
	PackageSize int64 `json:"packageSize"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, authenticated func(http.Handler) http.Handler) {
	mux.Handle("GET /api/skins", authenticated(http.HandlerFunc(h.list)))
	mux.Handle("POST /api/skins", authenticated(http.HandlerFunc(h.upload)))
	mux.Handle("GET /api/skins/{id}/file", authenticated(http.HandlerFunc(h.download)))
	mux.Handle("DELETE /api/skins/{id}", authenticated(http.HandlerFunc(h.remove)))
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok { skinError(w, http.StatusUnauthorized, "authentication required"); return }
	rows, err := h.DB.Query(r.Context(), `SELECT id, owner_user_id::text, name, mime_type, octet_length(package_bytes), created_at, updated_at FROM imago_skins WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT 500`, u.ID)
	if err != nil { skinError(w, 500, "could not list Skins"); return }
	defer rows.Close()
	items := make([]Skin, 0)
	for rows.Next() {
		var s Skin
		if err := rows.Scan(&s.ID,&s.OwnerUserID,&s.Name,&s.MimeType,&s.PackageSize,&s.CreatedAt,&s.UpdatedAt); err != nil { skinError(w,500,"could not read Skins"); return }
		items = append(items,s)
	}
	if rows.Err() != nil { skinError(w,500,"could not read Skins"); return }
	skinJSON(w,200,map[string]any{"skins":items})
}

func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context())
	if !ok { skinError(w,http.StatusUnauthorized,"authentication required"); return }
	if !auth.CanWriteAssets(u.EffectiveRole) { skinError(w,403,"Creator or Admin role required"); return }
	r.Body = http.MaxBytesReader(w,r.Body,maxSkinPackageBytes+(1<<20))
	if err := r.ParseMultipartForm(2<<20); err != nil { skinError(w,400,"invalid Skin upload or package exceeds 22 MB"); return }
	if r.MultipartForm != nil { defer r.MultipartForm.RemoveAll() }
	id := strings.TrimSpace(r.FormValue("id"))
	name := strings.TrimSpace(r.FormValue("name"))
	mimeType := strings.TrimSpace(r.FormValue("mimeType"))
	if len(id)<10 || len(id)>80 || !strings.HasPrefix(id,"mh-custom-skin-") { skinError(w,400,"invalid Skin id"); return }
	if name=="" || len([]rune(name))>120 { skinError(w,400,"Skin name must be 1-120 characters"); return }
	if mimeType!="image/png" && mimeType!="image/jpeg" && mimeType!="image/webp" { skinError(w,400,"unsupported Skin texture type"); return }
	file, header, err := r.FormFile("file")
	if err != nil { skinError(w,400,".imskin package is required"); return }
	defer file.Close()
	if header.Size<1 || header.Size>maxSkinPackageBytes || !strings.EqualFold(path.Ext(header.Filename),".imskin") { skinError(w,400,"Skin package must be a valid .imskin file under 22 MB"); return }
	data, err := io.ReadAll(io.LimitReader(file,maxSkinPackageBytes+1))
	if err!=nil || len(data)<1 || len(data)>maxSkinPackageBytes { skinError(w,400,"could not read Skin package or package exceeds 22 MB"); return }
	if err := validatePackage(data,id,name,mimeType); err != nil { skinError(w,400,err.Error()); return }
	var s Skin
	err = h.DB.QueryRow(r.Context(), `INSERT INTO imago_skins(id,owner_user_id,name,mime_type,package_bytes) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,mime_type=EXCLUDED.mime_type,package_bytes=EXCLUDED.package_bytes,updated_at=now() WHERE imago_skins.owner_user_id=EXCLUDED.owner_user_id RETURNING id,owner_user_id::text,name,mime_type,octet_length(package_bytes),created_at,updated_at`,id,u.ID,name,mimeType,data).Scan(&s.ID,&s.OwnerUserID,&s.Name,&s.MimeType,&s.PackageSize,&s.CreatedAt,&s.UpdatedAt)
	if errors.Is(err,pgx.ErrNoRows) { skinError(w,409,"Skin id belongs to another account"); return }
	if err!=nil { skinError(w,500,"could not persist Skin package"); return }
	skinJSON(w,http.StatusCreated,s)
}

func (h *Handler) download(w http.ResponseWriter, r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context())
	if !ok { skinError(w,401,"authentication required"); return }
	var data []byte
	err:=h.DB.QueryRow(r.Context(),`SELECT package_bytes FROM imago_skins WHERE id=$1 AND owner_user_id=$2`,r.PathValue("id"),u.ID).Scan(&data)
	if errors.Is(err,pgx.ErrNoRows) { skinError(w,404,"Skin not found"); return }
	if err!=nil { skinError(w,500,"could not load Skin package"); return }
	w.Header().Set("Content-Type","application/vnd.imago.skin+zip")
	w.Header().Set("Content-Length",itoa(len(data)))
	w.Header().Set("Content-Disposition",`attachment; filename="skin.imskin"`)
	w.WriteHeader(http.StatusOK); _,_=w.Write(data)
}

func (h *Handler) remove(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context())
	if !ok { skinError(w,401,"authentication required"); return }
	if !auth.CanWriteAssets(u.EffectiveRole) { skinError(w,403,"Creator or Admin role required"); return }
	tag,err:=h.DB.Exec(r.Context(),`DELETE FROM imago_skins WHERE id=$1 AND owner_user_id=$2`,r.PathValue("id"),u.ID)
	if err!=nil { skinError(w,500,"could not delete Skin"); return }
	if tag.RowsAffected()==0 { skinError(w,404,"Skin not found"); return }
	w.WriteHeader(http.StatusNoContent)
}

type packageManifest struct {
	Format string `json:"format"`
	Version int `json:"version"`
	ID string `json:"id"`
	Name string `json:"name"`
	AssetType string `json:"assetType"`
	BodyCompatibility struct {
		Standard string `json:"standard"`
		UVStandard string `json:"uvStandard"`
		Policy string `json:"policy"`
	} `json:"bodyCompatibility"`
	Texture struct {
		Path string `json:"path"`
		MimeType string `json:"mimeType"`
		Width int `json:"width"`
		Height int `json:"height"`
		ByteSize int64 `json:"byteSize"`
	} `json:"texture"`
}

func validatePackage(data []byte,id,name,mimeType string) error {
	zr,err:=zip.NewReader(bytes.NewReader(data),int64(len(data)))
	if err!=nil || len(zr.File)!=2 { return errors.New("invalid .imskin archive") }
	var manifest packageManifest
	var textureBytes []byte
	seenManifest:=false
	for _,f:=range zr.File {
		if f.Method!=zip.Store || f.UncompressedSize64>20<<20 { return errors.New("unsupported or oversized Skin archive entry") }
		rc,err:=f.Open(); if err!=nil { return errors.New("could not read Skin archive") }
		content,readErr:=io.ReadAll(io.LimitReader(rc,(20<<20)+1)); _=rc.Close()
		if readErr!=nil || len(content)>20<<20 { return errors.New("invalid Skin archive entry") }
		switch f.Name {
		case "manifest.json":
			if seenManifest { return errors.New("duplicate Skin manifest") }
			seenManifest=true
			if json.Unmarshal(content,&manifest)!=nil { return errors.New("invalid Skin manifest") }
		case "textures/albedo.png","textures/albedo.jpg","textures/albedo.webp":
			if textureBytes!=nil { return errors.New("Skin must contain exactly one texture") }
			textureBytes=content
		default:
			return errors.New("Skin archive contains an unexpected file")
		}
	}
	if !seenManifest || textureBytes==nil { return errors.New("Skin package must contain a manifest and one texture") }
	if manifest.Format!="imago.skin" || manifest.Version!=1 || manifest.AssetType!="skin" ||
		manifest.ID!=id || manifest.Name!=name || manifest.BodyCompatibility.Standard!="makehuman" ||
		manifest.BodyCompatibility.UVStandard!="makehuman-base-uv-v1" ||
		manifest.BodyCompatibility.Policy!="exact-uv-match" {
		return errors.New("Skin manifest or MakeHuman UV compatibility does not match")
	}
	if manifest.Texture.Path!="textures/albedo.png" && manifest.Texture.Path!="textures/albedo.jpg" && manifest.Texture.Path!="textures/albedo.webp" {
		return errors.New("unsupported Skin texture path")
	}
	if manifest.Texture.MimeType!=mimeType || manifest.Texture.Width<256 || manifest.Texture.Height<256 ||
		manifest.Texture.Width>8192 || manifest.Texture.Height>8192 ||
		manifest.Texture.ByteSize!=int64(len(textureBytes)) || len(textureBytes)<1 ||
		(manifest.Texture.MimeType=="image/png" && manifest.Texture.Path!="textures/albedo.png") ||
		(manifest.Texture.MimeType=="image/jpeg" && manifest.Texture.Path!="textures/albedo.jpg") ||
		(manifest.Texture.MimeType=="image/webp" && manifest.Texture.Path!="textures/albedo.webp") {
		return errors.New("Skin texture metadata does not match the stored texture")
	}
	return nil
}

func itoa(v int) string {
	if v==0 { return "0" }
	var b [20]byte; i:=len(b)
	for v>0 { i--; b[i]=byte('0'+v%10); v/=10 }
	return string(b[i:])
}
func skinJSON(w http.ResponseWriter,status int,v any) { w.Header().Set("Content-Type","application/json"); w.WriteHeader(status); _=json.NewEncoder(w).Encode(v) }
func skinError(w http.ResponseWriter,status int,message string) { skinJSON(w,status,map[string]string{"error":message}) }
