package avatarassets

import (
	"bufio"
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
	"strconv"
	"strings"
	"unicode/utf8"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxAssetBytes = 200 << 20

type Handler struct {
	DB *pgxpool.Pool
	Endpoint, Bucket, Region, AccessKey, SecretKey string
	Client *http.Client
}

type Asset struct {
	ID string `json:"id"`
	Type string `json:"type"`
	Name string `json:"name"`
	Description string `json:"description"`
	Format string `json:"format"`
	ContentType string `json:"contentType"`
	Size int64 `json:"size"`
	SHA256 string `json:"sha256"`
	Compatibility json.RawMessage `json:"compatibility"`
	Metadata json.RawMessage `json:"metadata"`
	IsBuiltin bool `json:"isBuiltin"`
	PublicationState string `json:"publicationState"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
	StorageKey string `json:"-"`
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{DB:db, Endpoint:strings.TrimRight(os.Getenv("IMAGO_S3_ENDPOINT"),"/"), Bucket:os.Getenv("IMAGO_S3_BUCKET"), Region:assetEnv("IMAGO_S3_REGION","auto"), AccessKey:os.Getenv("IMAGO_S3_ACCESS_KEY_ID"), SecretKey:os.Getenv("IMAGO_S3_SECRET_ACCESS_KEY"), Client:&http.Client{Timeout:5*time.Minute}}
}
func assetEnv(k, fallback string) string { if v:=os.Getenv(k); v!="" { return v }; return fallback }
func (h *Handler) configured() bool { return h.Endpoint!="" && h.Bucket!="" && h.AccessKey!="" && h.SecretKey!="" }

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.Handle("GET /api/avatar-assets", require(http.HandlerFunc(h.list)))
	mux.Handle("GET /api/admin/avatar-assets", require(http.HandlerFunc(h.listAdmin)))
	mux.Handle("GET /api/avatar-assets/{id}/file", require(http.HandlerFunc(h.download)))
	mux.Handle("POST /api/admin/avatar-assets", require(http.HandlerFunc(h.upload)))
	mux.Handle("PATCH /api/admin/avatar-assets/{id}/publication", require(http.HandlerFunc(h.setPublication)))
	h.registerOutfitRoutes(mux, require)
	h.registerSkinUvOverlayRoutes(mux, require)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	if _,ok:=auth.UserFromContext(r.Context()); !ok { fail(w,401,"authentication required"); return }
	assetType:=strings.TrimSpace(r.URL.Query().Get("type"))
	if assetType!="" && !validType(assetType) { fail(w,400,"unsupported asset type"); return }
	rows,err:=h.DB.Query(r.Context(),`SELECT id::text,asset_type,name,description,format,content_type,byte_size,sha256_hex,compatibility,metadata,is_builtin,created_at,updated_at FROM imago_avatar_assets WHERE publication_state='published' AND ($1='' OR asset_type=$1) ORDER BY sort_order,name LIMIT 500`,assetType)
	if err!=nil { fail(w,500,"could not list avatar assets"); return }
	defer rows.Close()
	items:=make([]Asset,0)
	for rows.Next() {
		var a Asset
		if err:=rows.Scan(&a.ID,&a.Type,&a.Name,&a.Description,&a.Format,&a.ContentType,&a.Size,&a.SHA256,&a.Compatibility,&a.Metadata,&a.IsBuiltin,&a.CreatedAt,&a.UpdatedAt); err!=nil { fail(w,500,"could not read avatar assets"); return }
		items=append(items,a)
	}
	if rows.Err()!=nil { fail(w,500,"could not read avatar assets"); return }
	writeJSON(w,200,map[string]any{"assets":items})
}

func (h *Handler) listAdmin(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context()); if !ok { fail(w,401,"authentication required"); return }
	if u.EffectiveRole!="admin" { fail(w,403,"Admin role required"); return }
	rows,err:=h.DB.Query(r.Context(),`SELECT id::text,asset_type,name,description,format,content_type,byte_size,sha256_hex,compatibility,metadata,is_builtin,publication_state,created_at,updated_at FROM imago_avatar_assets ORDER BY created_at DESC LIMIT 500`)
	if err!=nil { fail(w,500,"could not list avatar assets"); return }; defer rows.Close()
	items:=make([]Asset,0)
	for rows.Next() { var a Asset; if err:=rows.Scan(&a.ID,&a.Type,&a.Name,&a.Description,&a.Format,&a.ContentType,&a.Size,&a.SHA256,&a.Compatibility,&a.Metadata,&a.IsBuiltin,&a.PublicationState,&a.CreatedAt,&a.UpdatedAt); err!=nil { fail(w,500,"could not read avatar assets"); return }; items=append(items,a) }
	if rows.Err()!=nil { fail(w,500,"could not read avatar assets"); return }; writeJSON(w,200,map[string]any{"assets":items})
}

func (h *Handler) upload(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context()); if !ok { fail(w,401,"authentication required"); return }
	if u.EffectiveRole!="admin" { fail(w,403,"Admin role required"); return }
	if !h.configured() { fail(w,503,"cloud object storage is not configured"); return }
	r.Body=http.MaxBytesReader(w,r.Body,maxAssetBytes+(1<<20))
	if err:=r.ParseMultipartForm(8<<20); err!=nil { fail(w,400,"invalid upload or asset exceeds 200 MB"); return }
	if r.MultipartForm!=nil { defer r.MultipartForm.RemoveAll() }
	assetType:=strings.TrimSpace(r.FormValue("type"))
	name:=strings.TrimSpace(r.FormValue("name"))
	description:=strings.TrimSpace(r.FormValue("description"))
	if !validType(assetType) { fail(w,400,"unsupported asset type"); return }
	if name=="" || len([]rune(name))>120 || len([]rune(description))>2000 { fail(w,400,"name is required (max 120 characters); description max 2000"); return }
	compatibility:=json.RawMessage(r.FormValue("compatibility")); if len(compatibility)==0 { compatibility=json.RawMessage("{}") }
	metadata:=json.RawMessage(r.FormValue("metadata")); if len(metadata)==0 { metadata=json.RawMessage("{}") }
	if !validJSONObject(compatibility)||!validJSONObject(metadata) { fail(w,400,"compatibility and metadata must be JSON objects"); return }
	file,header,err:=r.FormFile("file"); if err!=nil { fail(w,400,"asset file is required"); return }; defer file.Close()
	if header.Size<1 || header.Size>maxAssetBytes { fail(w,400,"asset file must be between 1 byte and 200 MB"); return }
	format:=strings.TrimPrefix(strings.ToLower(path.Ext(header.Filename)),".")
	if assetType=="shape" && strings.HasSuffix(strings.ToLower(header.Filename),".shape.json") { format="shape" }
	contentType,ok:=allowedFormat(assetType,format); if !ok { fail(w,400,"file format is not supported for this asset type"); return }
	reader:=bufio.NewReader(io.LimitReader(file,maxAssetBytes+1))
	data,err:=io.ReadAll(reader); if err!=nil || len(data)<1 || int64(len(data))>maxAssetBytes { fail(w,400,"could not read asset file"); return }
	if !validFileSignature(format,data) { fail(w,400,"file content does not match its declared format"); return }
	sum:=sha256.Sum256(data); digest:=hex.EncodeToString(sum[:])
	id,err:=newID(); if err!=nil { fail(w,500,"could not allocate asset id"); return }
	key:="imago/avatar-assets/"+id+"."+format
	if err:=h.objectRequest(r.Context(),http.MethodPut,key,data,contentType); err!=nil { fail(w,502,"cloud storage upload failed"); return }
	var a Asset
	err=h.DB.QueryRow(r.Context(),`INSERT INTO imago_avatar_assets(id,owner_user_id,asset_type,name,description,format,content_type,storage_key,byte_size,sha256_hex,compatibility,metadata,publication_state,is_builtin,created_by) VALUES($1,NULL,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,'draft',false,$12) RETURNING id::text,asset_type,name,description,format,content_type,byte_size,sha256_hex,compatibility,metadata,is_builtin,created_at,updated_at`,id,assetType,name,description,format,contentType,key,len(data),digest,string(compatibility),string(metadata),u.ID).Scan(&a.ID,&a.Type,&a.Name,&a.Description,&a.Format,&a.ContentType,&a.Size,&a.SHA256,&a.Compatibility,&a.Metadata,&a.IsBuiltin,&a.CreatedAt,&a.UpdatedAt)
	if err!=nil { _=h.objectRequest(context.Background(),http.MethodDelete,key,nil,""); fail(w,500,"could not save avatar asset metadata"); return }
	writeJSON(w,201,a)
}

func (h *Handler) setPublication(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context()); if !ok { fail(w,401,"authentication required"); return }
	if u.EffectiveRole!="admin" { fail(w,403,"Admin role required"); return }
	id:=r.PathValue("id"); if !isUUID(id) { fail(w,404,"asset not found"); return }
	var in struct { State string `json:"state"` }
	if err:=json.NewDecoder(http.MaxBytesReader(w,r.Body,4096)).Decode(&in); err!=nil { fail(w,400,"invalid JSON body"); return }
	state:=strings.TrimSpace(in.State)
	if state!="published" && state!="archived" && state!="draft" { fail(w,400,"state must be draft, published, or archived"); return }
	var assetType string
	var compatibility, metadata json.RawMessage
	lookupErr:=h.DB.QueryRow(r.Context(),`SELECT asset_type,compatibility,metadata FROM imago_avatar_assets WHERE id=$1`,id).Scan(&assetType,&compatibility,&metadata)
	if errors.Is(lookupErr,pgx.ErrNoRows) { fail(w,404,"asset not found"); return }
	if lookupErr!=nil { fail(w,500,"could not load asset compatibility"); return }
	if state=="published" && !canPublishAvatarAsset(assetType,compatibility) {
		fail(w,400,"Rigged Clothing can only be published after direct SL Bento compatibility is confirmed")
		return
	}
	if state=="published" && assetType=="avatar" {
		refs, parseErr := parseWelcomePackAssetRefs(metadata)
		if parseErr != nil { fail(w,400,parseErr.Error()); return }
		for expectedType, ids := range refs {
			for _, refID := range ids {
				var exists bool
				err := h.DB.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_avatar_assets WHERE id=$1 AND asset_type=$2 AND publication_state='published' AND ($2<>'clothing' OR (compatibility->>'rigProfile'='sl-bento' AND compatibility->>'match'='direct')))`, refID, expectedType).Scan(&exists)
				if err != nil { fail(w,500,"could not validate Welcome Pack assets"); return }
				if !exists { fail(w,400,"Welcome Pack references missing, unpublished, or incompatible "+expectedType+" asset: "+refID); return }
			}
		}
	}
	tag,err:=h.DB.Exec(r.Context(),`UPDATE imago_avatar_assets SET publication_state=$2,is_builtin=($2='published'),updated_at=now() WHERE id=$1`,id,state)
	if err!=nil { fail(w,500,"could not update asset publication"); return }
	if tag.RowsAffected()==0 { fail(w,404,"asset not found"); return }
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) download(w http.ResponseWriter,r *http.Request) {
	if _,ok:=auth.UserFromContext(r.Context()); !ok { fail(w,401,"authentication required"); return }
	id:=r.PathValue("id"); if !isUUID(id) { fail(w,404,"asset not found"); return }
	var key,filename string
	var size int64
	err:=h.DB.QueryRow(r.Context(),`SELECT storage_key,name||CASE WHEN format='shape' THEN '.shape.json' ELSE '.'||format END,byte_size FROM imago_avatar_assets WHERE id=$1 AND publication_state='published'`,id).Scan(&key,&filename,&size)
	if errors.Is(err,pgx.ErrNoRows) { fail(w,404,"asset not found"); return }
	if err!=nil { fail(w,500,"could not load avatar asset"); return }
	resp,err:=h.objectGet(r.Context(),key); if err!=nil { fail(w,502,"cloud storage download failed"); return }; defer resp.Body.Close()
	w.Header().Set("Content-Type","application/octet-stream"); w.Header().Set("X-Content-Type-Options","nosniff"); w.Header().Set("Content-Disposition",fmt.Sprintf("attachment; filename=%q",filename))
	if size>0 { w.Header().Set("Content-Length",strconv.FormatInt(size,10)) }
	w.WriteHeader(200); _,_=io.Copy(w,io.LimitReader(resp.Body,maxAssetBytes))
}


type welcomePackAssetManifest struct {
	Version int `json:"version"`
	ShapeAssetID string `json:"shapeAssetId"`
	SkinAssetID string `json:"skinAssetId"`
	ClothingAssetIDs []string `json:"clothingAssetIds"`
	AccessoryAssetIDs []string `json:"accessoryAssetIds"`
	TextureAssetIDs map[string]string `json:"textureAssetIds"`
}

func parseWelcomePackAssetRefs(metadata json.RawMessage) (map[string][]string, error) {
	refs := map[string][]string{}
	var root map[string]json.RawMessage
	if len(metadata)==0 || string(metadata)=="null" { return refs,nil }
	if err:=json.Unmarshal(metadata,&root); err!=nil { return nil,errors.New("Welcome Pack metadata must be a JSON object") }
	raw,ok:=root["welcomePack"]; if !ok { return refs,nil }
	var enabled bool
	if err:=json.Unmarshal(raw,&enabled); err==nil {
		if enabled { return refs,nil }
		return refs,nil
	}
	var manifest welcomePackAssetManifest
	if err:=json.Unmarshal(raw,&manifest); err!=nil || manifest.Version!=1 { return nil,errors.New("Welcome Pack manifest must use version 1") }
	add:=func(kind,id string) error {
		if id=="" { return nil }
		if !isUUID(id) { return errors.New("Welcome Pack contains an invalid "+kind+" asset UUID") }
		refs[kind]=append(refs[kind],id)
		return nil
	}
	if err:=add("shape",manifest.ShapeAssetID); err!=nil{return nil,err}
	if err:=add("skin",manifest.SkinAssetID); err!=nil{return nil,err}
	if len(manifest.ClothingAssetIDs)>32 || len(manifest.AccessoryAssetIDs)>32 || len(manifest.TextureAssetIDs)>3 { return nil,errors.New("Welcome Pack supports at most 32 clothing, 32 accessories, and 3 textures") }
	for _,id:=range manifest.ClothingAssetIDs { if err:=add("clothing",id);err!=nil{return nil,err} }
	for _,id:=range manifest.AccessoryAssetIDs { if err:=add("accessory",id);err!=nil{return nil,err} }
	for zone,id:=range manifest.TextureAssetIDs {
		if zone!="head" && zone!="upper" && zone!="lower" { return nil,errors.New("Welcome Pack texture zones must be head, upper, or lower") }
		if err:=add("texture",id);err!=nil{return nil,err}
	}
	for kind,ids:=range refs {
		seen:=map[string]bool{}; unique:=ids[:0]
		for _,id:=range ids { if !seen[id] { seen[id]=true; unique=append(unique,id) } }
		refs[kind]=unique
	}
	return refs,nil
}

func canPublishAvatarAsset(assetType string, compatibility json.RawMessage) bool {
	if assetType != "clothing" {
		return true
	}
	var metadata struct {
		RigProfile string `json:"rigProfile"`
		Match string `json:"match"`
	}
	if err := json.Unmarshal(compatibility, &metadata); err != nil {
		return false
	}
	return metadata.RigProfile == "sl-bento" && metadata.Match == "direct"
}

func validType(t string) bool { switch t { case "avatar","shape","skin","clothing","accessory","texture": return true }; return false }
func allowedFormat(t,f string)(string,bool) {
	switch t {
	case "avatar": if f=="vrm" { return "model/vrm",true }
	case "shape": if f=="shape" { return "application/json",true }; if f=="glb" { return "model/gltf-binary",true }; if f=="obj" { return "text/plain; charset=utf-8",true }; if f=="dae" { return "application/xml",true }
	case "skin": if f=="wearable" { return "application/vnd.secondlife.wearable",true }
	case "clothing","accessory": if f=="glb" { return "model/gltf-binary",true }; if f=="vrm" { return "model/vrm",true }
	case "texture": if f=="png" { return "image/png",true }; if f=="jpg"||f=="jpeg" { return "image/jpeg",true }; if f=="webp" { return "image/webp",true }
	}
	return "",false
}
func validFileSignature(format string,b []byte) bool {
	switch format {
	case "glb": return len(b)>=12 && string(b[:4])=="glTF"
	case "vrm": return len(b)>=12 && string(b[:4])=="glTF"
	case "png": return len(b)>=8 && string(b[:8])=="\x89PNG\r\n\x1a\n"
	case "jpg","jpeg": return len(b)>=3 && b[0]==0xff && b[1]==0xd8 && b[2]==0xff
	case "webp": return len(b)>=12 && string(b[:4])=="RIFF" && string(b[8:12])=="WEBP"
	case "wearable": return validSLWearableSkin(b)
	case "shape": return validShapeAssetJSON(b)
	case "obj","dae": return len(b)>0 && (strings.Contains(string(b[:min(len(b),4096)]),"v ") || strings.Contains(string(b[:min(len(b),4096)]),"<COLLADA"))
	}
	return false
}

func validSLWearableSkin(data []byte) bool {
	if len(data) == 0 || len(data) > 2<<20 || !utf8.Valid(data) {
		return false
	}
	text := strings.TrimPrefix(string(data), "\uFEFF")
	lines := strings.Split(strings.ReplaceAll(strings.ReplaceAll(text, "\r\n", "\n"), "\r", "\n"), "\n")
	if len(lines) < 5 || strings.TrimSpace(lines[0]) != "LLWearable version 22" {
		return false
	}
	wearableTypeCount := 0
	for _, line := range lines {
		if strings.HasPrefix(strings.TrimSpace(line), "type ") {
			wearableTypeCount++
			if strings.TrimSpace(line) != "type 1" {
				return false
			}
		}
	}
	return wearableTypeCount == 1
}

func validJSONObject(raw json.RawMessage) bool { var v map[string]any; return json.Unmarshal(raw,&v)==nil && v!=nil }
func validShapeAssetJSON(raw []byte) bool {
	var document struct {
		Format string `json:"format"`
		Version int `json:"version"`
		Params map[string]json.RawMessage `json:"params"`
	}
	if err := json.Unmarshal(raw, &document); err != nil { return false }
	return document.Format == "inrealm-sl-shape" && document.Version == 3 && len(document.Params) > 0
}

func (h *Handler) signedRequest(ctx context.Context,method,key string,body []byte,contentType string)(*http.Request,error) {
	if !h.configured(){return nil,errors.New("object storage is not configured")}
	base,err:=url.Parse(h.Endpoint); if err!=nil{return nil,err}; base.Path=strings.TrimRight(base.Path,"/")+"/"+h.Bucket+"/"+key
	payload:=sha256.Sum256(body); payloadHex:=hex.EncodeToString(payload[:]); now:=time.Now().UTC(); amz:=now.Format("20060102T150405Z"); date:=now.Format("20060102")
	headers:="host:"+base.Host+"\n"+"x-amz-content-sha256:"+payloadHex+"\n"+"x-amz-date:"+amz+"\n"; signed:="host;x-amz-content-sha256;x-amz-date"
	if contentType!="" { headers="content-type:"+strings.TrimSpace(contentType)+"\n"+headers; signed="content-type;"+signed }
	canonical:=method+"\n"+base.EscapedPath()+"\n\n"+headers+"\n"+signed+"\n"+payloadHex
	scope:=date+"/"+h.Region+"/s3/aws4_request"; hashed:=sha256.Sum256([]byte(canonical)); toSign:="AWS4-HMAC-SHA256\n"+amz+"\n"+scope+"\n"+hex.EncodeToString(hashed[:])
	kDate:=mac([]byte("AWS4"+h.SecretKey),date); kRegion:=mac(kDate,h.Region); kService:=mac(kRegion,"s3"); kSigning:=mac(kService,"aws4_request")
	sig:=hex.EncodeToString(mac(kSigning,toSign)); authz:="AWS4-HMAC-SHA256 Credential="+h.AccessKey+"/"+scope+", SignedHeaders="+signed+", Signature="+sig
	req,err:=http.NewRequestWithContext(ctx,method,base.String(),strings.NewReader(string(body))); if err!=nil{return nil,err}
	req.Header.Set("x-amz-content-sha256",payloadHex); req.Header.Set("x-amz-date",amz); req.Header.Set("Authorization",authz); if contentType!=""{req.Header.Set("Content-Type",contentType)}; req.ContentLength=int64(len(body))
	return req,nil
}
func (h *Handler) objectRequest(ctx context.Context,method,key string,body []byte,contentType string)error {
	req,err:=h.signedRequest(ctx,method,key,body,contentType); if err!=nil{return err}
	client:=h.Client; if client==nil{client=&http.Client{Timeout:5*time.Minute}}
	resp,err:=client.Do(req); if err!=nil{return err}; defer resp.Body.Close()
	if resp.StatusCode<200||resp.StatusCode>=300 { msg,_:=io.ReadAll(io.LimitReader(resp.Body,2048)); return fmt.Errorf("object storage HTTP %d: %s",resp.StatusCode,string(msg)) }; return nil
}
func (h *Handler) objectGet(ctx context.Context,key string)(*http.Response,error) {
	req,err:=h.signedRequest(ctx,http.MethodGet,key,nil,""); if err!=nil{return nil,err}
	empty:=sha256.Sum256(nil); req.Header.Set("x-amz-content-sha256",hex.EncodeToString(empty[:]))
	// Re-sign GET with the empty-payload hash, as required by S3 SigV4.
	req,err=h.signedRequest(ctx,http.MethodGet,key,[]byte{},""); if err!=nil{return nil,err}
	client:=h.Client; if client==nil{client=&http.Client{Timeout:5*time.Minute}}
	resp,err:=client.Do(req); if err!=nil{return nil,err}; if resp.StatusCode<200||resp.StatusCode>=300 { msg,_:=io.ReadAll(io.LimitReader(resp.Body,2048)); _=resp.Body.Close(); return nil,fmt.Errorf("object storage HTTP %d: %s",resp.StatusCode,string(msg)) }; return resp,nil
}
func mac(key []byte,value string)[]byte { m:=hmac.New(sha256.New,key); _,_=m.Write([]byte(value)); return m.Sum(nil) }
func newID()(string,error) { var b [16]byte; if _,err:=rand.Read(b[:]);err!=nil{return "",err}; b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128; s:=hex.EncodeToString(b[:]); return s[:8]+"-"+s[8:12]+"-"+s[12:16]+"-"+s[16:20]+"-"+s[20:],nil }
func isUUID(s string)bool { if len(s)!=36{return false}; for i:=0;i<36;i++ { c:=s[i]; if i==8||i==13||i==18||i==23 { if c!='-'{return false} } else if !((c>='0'&&c<='9')||(c>='a'&&c<='f')||(c>='A'&&c<='F')) { return false } }; return true }
func fail(w http.ResponseWriter,status int,msg string){writeJSON(w,status,map[string]string{"error":msg})}
func writeJSON(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_=json.NewEncoder(w).Encode(v)}
