package skins

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"strings"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxSkinPackageBytes = 22 << 20

type Handler struct {
	DB *pgxpool.Pool
	Endpoint, Bucket, Region, AccessKey, SecretKey string
	Client *http.Client
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{
		DB: db,
		Endpoint: strings.TrimRight(os.Getenv("IMAGO_S3_ENDPOINT"), "/"),
		Bucket: os.Getenv("IMAGO_S3_BUCKET"),
		Region: skinEnv("IMAGO_S3_REGION", "auto"),
		AccessKey: os.Getenv("IMAGO_S3_ACCESS_KEY_ID"),
		SecretKey: os.Getenv("IMAGO_S3_SECRET_ACCESS_KEY"),
		Client: &http.Client{Timeout: 2 * time.Minute},
	}
}

func skinEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" { return value }
	return fallback
}

func (h *Handler) configured() bool {
	return h.Endpoint != "" && h.Bucket != "" && h.AccessKey != "" && h.SecretKey != ""
}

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
	rows, err := h.DB.Query(r.Context(), `SELECT id, owner_user_id::text, name, mime_type, package_size, created_at, updated_at FROM imago_skins WHERE owner_user_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 500`, u.ID)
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
	if !h.configured() { skinError(w,503,"cloud object storage is not configured"); return }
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
	var oldKey string
	_ = h.DB.QueryRow(r.Context(), `SELECT COALESCE(storage_key,'') FROM imago_skins WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL`, id, u.ID).Scan(&oldKey)
	storageID, err := newStorageID()
	if err != nil { skinError(w,500,"could not allocate Skin storage key"); return }
	key := "imago/skins/" + u.ID + "/" + storageID + ".imskin"
	if err := h.objectRequest(r.Context(), http.MethodPut, key, data, "application/vnd.imago.skin+zip"); err != nil {
		skinError(w,502,"cloud storage upload failed"); return
	}
	var s Skin
	err = h.DB.QueryRow(r.Context(), `INSERT INTO imago_skins(id,owner_user_id,name,mime_type,package_bytes,storage_key,package_size) VALUES($1,$2,$3,$4,NULL,$5,$6) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,mime_type=EXCLUDED.mime_type,package_bytes=NULL,storage_key=EXCLUDED.storage_key,package_size=EXCLUDED.package_size,folder_id=CASE WHEN imago_skins.deleted_at IS NOT NULL THEN NULL ELSE imago_skins.folder_id END,deleted_at=NULL,updated_at=now() WHERE imago_skins.owner_user_id=EXCLUDED.owner_user_id RETURNING id,owner_user_id::text,name,mime_type,package_size,created_at,updated_at`,id,u.ID,name,mimeType,key,len(data)).Scan(&s.ID,&s.OwnerUserID,&s.Name,&s.MimeType,&s.PackageSize,&s.CreatedAt,&s.UpdatedAt)
	if errors.Is(err,pgx.ErrNoRows) {
		_ = h.objectRequest(context.Background(), http.MethodDelete, key, nil, "")
		skinError(w,409,"Skin id belongs to another account"); return
	}
	if err!=nil {
		_ = h.objectRequest(context.Background(), http.MethodDelete, key, nil, "")
		skinError(w,500,"could not persist Skin metadata"); return
	}
	if oldKey != "" && oldKey != key { _ = h.objectRequest(context.Background(), http.MethodDelete, oldKey, nil, "") }
	skinJSON(w,http.StatusCreated,s)
}

func (h *Handler) download(w http.ResponseWriter, r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context())
	if !ok { skinError(w,401,"authentication required"); return }
	var data []byte
	var storageKey string
	err:=h.DB.QueryRow(r.Context(),`SELECT COALESCE(storage_key,''),package_bytes FROM imago_skins WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL`,r.PathValue("id"),u.ID).Scan(&storageKey,&data)
	if errors.Is(err,pgx.ErrNoRows) { skinError(w,404,"Skin not found"); return }
	if err!=nil { skinError(w,500,"could not load Skin package"); return }
	if storageKey != "" {
		if !h.configured() { skinError(w,503,"cloud object storage is not configured"); return }
		data, err = h.objectRequestBytes(r.Context(), http.MethodGet, storageKey, nil, "")
		if err != nil { skinError(w,502,"cloud storage download failed"); return }
	}
	w.Header().Set("Content-Type","application/vnd.imago.skin+zip")
	w.Header().Set("X-Content-Type-Options","nosniff")
	w.Header().Set("Content-Length",itoa(len(data)))
	w.Header().Set("Content-Disposition",`attachment; filename="skin.imskin"`)
	w.WriteHeader(http.StatusOK); _,_=w.Write(data)
}

func (h *Handler) remove(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context())
	if !ok { skinError(w,401,"authentication required"); return }
	if !auth.CanWriteAssets(u.EffectiveRole) { skinError(w,403,"Creator or Admin role required"); return }
	var storageKey string
	err:=h.DB.QueryRow(r.Context(),`SELECT COALESCE(storage_key,'') FROM imago_skins WHERE id=$1 AND owner_user_id=$2`,r.PathValue("id"),u.ID).Scan(&storageKey)
	if errors.Is(err,pgx.ErrNoRows) { skinError(w,404,"Skin not found"); return }
	if err!=nil { skinError(w,500,"could not load Skin"); return }
	tag,err:=h.DB.Exec(r.Context(),`UPDATE imago_skins SET deleted_at=now(), folder_id=(SELECT id FROM imago_inventory_folders WHERE owner_user_id=$2 AND folder_key='trash'), updated_at=now() WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL`,r.PathValue("id"),u.ID)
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

func allowedSkinTextureMime(path string) (string, bool) {
	switch path {
	case "textures/albedo.png", "textures/head.png", "textures/upper.png", "textures/lower.png":
		return "image/png", true
	case "textures/albedo.jpg", "textures/head.jpg", "textures/upper.jpg", "textures/lower.jpg":
		return "image/jpeg", true
	case "textures/albedo.webp", "textures/head.webp", "textures/upper.webp", "textures/lower.webp":
		return "image/webp", true
	default:
		return "", false
	}
}

func hasMatchingImageMagic(mimeType string, data []byte) bool {
	switch mimeType {
	case "image/png":
		return len(data) >= 8 && string(data[:8]) == "\x89PNG\r\n\x1a\n"
	case "image/jpeg":
		return len(data) >= 3 && data[0] == 0xff && data[1] == 0xd8 && data[2] == 0xff
	case "image/webp":
		return len(data) >= 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP"
	default:
		return false
	}
}

func validatePackage(data []byte,id,name,mimeType string) error {
	zr,err:=zip.NewReader(bytes.NewReader(data),int64(len(data)))
	if err!=nil || len(zr.File)<2 || len(zr.File)>5 { return errors.New("invalid .imskin archive") }
	var manifest packageManifest
	textures:=make(map[string][]byte)
	seenManifest:=false
	for _,f:=range zr.File {
		if (f.Method!=zip.Store && f.Method!=zip.Deflate) || f.UncompressedSize64>20<<20 { return errors.New("unsupported or oversized Skin archive entry") }
		rc,err:=f.Open(); if err!=nil { return errors.New("could not read Skin archive") }
		content,readErr:=io.ReadAll(io.LimitReader(rc,(20<<20)+1)); _=rc.Close()
		if readErr!=nil || len(content)>20<<20 { return errors.New("invalid Skin archive entry") }
		if f.Name == "manifest.json" {
			if seenManifest { return errors.New("duplicate Skin manifest") }
			seenManifest=true
			if json.Unmarshal(content,&manifest)!=nil { return errors.New("invalid Skin manifest") }
			continue
		}
		texMime, ok := allowedSkinTextureMime(f.Name)
		if !ok { return errors.New("Skin archive contains an unexpected file") }
		if _, dup := textures[f.Name]; dup { return errors.New("duplicate Skin texture entry") }
		if !hasMatchingImageMagic(texMime, content) { return errors.New("Skin texture bytes do not match declared image format") }
		textures[f.Name] = content
	}
	if !seenManifest || len(textures)==0 { return errors.New("Skin package must contain a manifest and at least one texture") }
	isMakeHuman := manifest.BodyCompatibility.Standard=="makehuman" && manifest.BodyCompatibility.UVStandard=="makehuman-base-uv-v1"
	isSLBento := manifest.BodyCompatibility.Standard=="sl-bento" && (manifest.BodyCompatibility.UVStandard=="sl-classic-3zone" || manifest.BodyCompatibility.UVStandard=="sl-bento-uv-v1")
	if manifest.Format!="imago.skin" || manifest.Version!=1 || manifest.AssetType!="skin" ||
		manifest.ID!=id || manifest.Name!=name || (!isMakeHuman && !isSLBento) ||
		manifest.BodyCompatibility.Policy!="exact-uv-match" {
		return errors.New("Skin manifest or avatar UV compatibility does not match")
	}
	if isMakeHuman && len(textures)!=1 {
		return errors.New("MakeHuman Skin must contain exactly one texture")
	}
	primaryBytes, ok := textures[manifest.Texture.Path]
	if !ok { return errors.New("unsupported or missing primary Skin texture path") }
	expectedMime, ok := allowedSkinTextureMime(manifest.Texture.Path)
	if !ok || manifest.Texture.MimeType!=mimeType || manifest.Texture.MimeType!=expectedMime ||
		manifest.Texture.Width<256 || manifest.Texture.Height<256 ||
		manifest.Texture.Width>8192 || manifest.Texture.Height>8192 ||
		manifest.Texture.ByteSize!=int64(len(primaryBytes)) || len(primaryBytes)<1 {
		return errors.New("Skin texture metadata does not match the stored texture")
	}
	return nil
}


func newStorageID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil { return "", err }
	return hex.EncodeToString(b[:]), nil
}

func (h *Handler) objectRequest(ctx context.Context, method, key string, body []byte, contentType string) error {
	_, err := h.objectRequestBytes(ctx, method, key, body, contentType)
	return err
}

func (h *Handler) objectRequestBytes(ctx context.Context, method, key string, body []byte, contentType string) ([]byte, error) {
	if !h.configured() { return nil, errors.New("object storage is not configured") }
	base, err := url.Parse(h.Endpoint)
	if err != nil { return nil, err }
	base.Path = strings.TrimRight(base.Path, "/") + "/" + h.Bucket + "/" + key
	payloadHash := sha256.Sum256(body)
	payloadHex := hex.EncodeToString(payloadHash[:])
	now := time.Now().UTC()
	amzDate, date := now.Format("20060102T150405Z"), now.Format("20060102")
	canonicalHeaders := "host:" + base.Host + "\n" + "x-amz-content-sha256:" + payloadHex + "\n" + "x-amz-date:" + amzDate + "\n"
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	if contentType != "" {
		canonicalHeaders = "content-type:" + strings.TrimSpace(contentType) + "\n" + canonicalHeaders
		signedHeaders = "content-type;" + signedHeaders
	}
	canonicalRequest := method + "\n" + base.EscapedPath() + "\n\n" + canonicalHeaders + "\n" + signedHeaders + "\n" + payloadHex
	scope := date + "/" + h.Region + "/s3/aws4_request"
	requestHash := sha256.Sum256([]byte(canonicalRequest))
	stringToSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex.EncodeToString(requestHash[:])
	kDate := skinHMAC([]byte("AWS4"+h.SecretKey), date)
	kRegion := skinHMAC(kDate, h.Region)
	kService := skinHMAC(kRegion, "s3")
	kSigning := skinHMAC(kService, "aws4_request")
	signature := hex.EncodeToString(skinHMAC(kSigning, stringToSign))
	authorization := "AWS4-HMAC-SHA256 Credential=" + h.AccessKey + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature
	var reader io.Reader
	if body != nil { reader = bytes.NewReader(body) }
	req, err := http.NewRequestWithContext(ctx, method, base.String(), reader)
	if err != nil { return nil, err }
	req.Header.Set("x-amz-content-sha256", payloadHex)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("Authorization", authorization)
	if contentType != "" { req.Header.Set("Content-Type", contentType) }
	if body != nil { req.ContentLength = int64(len(body)) }
	client := h.Client
	if client == nil { client = &http.Client{Timeout: 2*time.Minute} }
	resp, err := client.Do(req)
	if err != nil { return nil, err }
	defer resp.Body.Close()
	result, err := io.ReadAll(io.LimitReader(resp.Body, maxSkinPackageBytes+1))
	if err != nil { return nil, err }
	if resp.StatusCode < 200 || resp.StatusCode >= 300 { return nil, fmt.Errorf("object storage returned HTTP %d: %s", resp.StatusCode, string(result)) }
	if len(result) > maxSkinPackageBytes { return nil, errors.New("object storage response exceeds Skin package limit") }
	return result, nil
}

func skinHMAC(key []byte, value string) []byte {
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(value))
	return mac.Sum(nil)
}

func itoa(v int) string {
	if v==0 { return "0" }
	var b [20]byte; i:=len(b)
	for v>0 { i--; b[i]=byte('0'+v%10); v/=10 }
	return string(b[i:])
}
func skinJSON(w http.ResponseWriter,status int,v any) { w.Header().Set("Content-Type","application/json"); w.WriteHeader(status); _=json.NewEncoder(w).Encode(v) }
func skinError(w http.ResponseWriter,status int,message string) { skinJSON(w,status,map[string]string{"error":message}) }
