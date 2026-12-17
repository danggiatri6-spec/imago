package assets

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxSkinBytes = 20 << 20

type Handler struct {
	DB *pgxpool.Pool
	StorageDir string
}

type Skin struct {
	ID string `json:"id"`
	Name string `json:"name"`
	ContentType string `json:"contentType"`
	ByteSize int64 `json:"byteSize"`
	Width int `json:"width"`
	Height int `json:"height"`
	CreatedAt string `json:"createdAt"`
	TextureURL string `json:"textureUrl"`
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, authenticated func(http.Handler) http.Handler) {
	mux.Handle("GET /api/assets/makehuman-skins", authenticated(http.HandlerFunc(h.list)))
	mux.Handle("POST /api/assets/makehuman-skins", authenticated(http.HandlerFunc(h.upload)))
	mux.Handle("GET /api/assets/makehuman-skins/{id}", authenticated(http.HandlerFunc(h.get)))
	mux.Handle("GET /api/assets/makehuman-skins/{id}/texture", authenticated(http.HandlerFunc(h.texture)))
	mux.Handle("PATCH /api/assets/makehuman-skins/{id}", authenticated(http.HandlerFunc(h.rename)))
	mux.Handle("DELETE /api/assets/makehuman-skins/{id}", authenticated(http.HandlerFunc(h.remove)))
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context()); if !ok { fail(w, 401, "authentication required"); return }
	rows, err := h.DB.Query(r.Context(), `SELECT id::text,name,content_type,byte_size,width,height,created_at::text FROM imago_user_assets WHERE owner_user_id=$1 AND asset_type='makehuman_skin' ORDER BY created_at DESC LIMIT 200`, u.ID)
	if err != nil { fail(w,500,"could not list skin assets"); return }; defer rows.Close()
	items := make([]Skin,0)
	for rows.Next() { var s Skin; if err:=rows.Scan(&s.ID,&s.Name,&s.ContentType,&s.ByteSize,&s.Width,&s.Height,&s.CreatedAt);err!=nil{fail(w,500,"could not read skin assets");return}; s.TextureURL="/api/assets/makehuman-skins/"+s.ID+"/texture"; items=append(items,s) }
	if rows.Err()!=nil { fail(w,500,"could not read skin assets");return }; respond(w,200,items)
}

func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context()); if !ok { fail(w,401,"authentication required"); return }
	if err:=r.ParseMultipartForm(maxSkinBytes+1<<20); err!=nil { fail(w,400,"invalid multipart upload or upload too large"); return }
	if r.MultipartForm!=nil { defer r.MultipartForm.RemoveAll() }
	file, header, err := r.FormFile("file"); if err!=nil { fail(w,400,"file field is required");return }; defer file.Close()
	if header.Size<=0 || header.Size>maxSkinBytes { fail(w,400,"skin texture must be between 1 byte and 20 MB");return }
	data,err:=io.ReadAll(io.LimitReader(file,maxSkinBytes+1));if err!=nil||len(data)>maxSkinBytes{fail(w,400,"skin texture exceeds 20 MB");return}
	contentType,width,height,err:=inspectImage(data);if err!=nil{fail(w,400,err.Error());return}
	name:=strings.TrimSpace(r.FormValue("name"));if name==""{name=strings.TrimSuffix(filepath.Base(header.Filename),filepath.Ext(header.Filename))};if name==""{name="MakeHuman Skin"};if len([]rune(name))>120{fail(w,400,"name must be 1-120 characters");return}
	id,err:=newUUID();if err!=nil{fail(w,500,"could not create asset");return}
	key:=id+filepath.Ext(strings.ToLower(header.Filename));if key==id { switch contentType {case "image/png":key+=".png";case "image/jpeg":key+=".jpg";case "image/webp":key+=".webp"} }
	if err:=os.MkdirAll(h.StorageDir,0700);err!=nil{fail(w,500,"asset storage unavailable");return}
	path:=filepath.Join(h.StorageDir,key)
	if err:=writeAtomic(path,data);err!=nil{fail(w,500,"could not store skin texture");return}
	var s Skin
	err=h.DB.QueryRow(r.Context(),`INSERT INTO imago_user_assets(id,owner_user_id,asset_type,name,storage_key,content_type,byte_size,width,height) VALUES($1,$2,'makehuman_skin',$3,$4,$5,$6,$7,$8) RETURNING id::text,name,content_type,byte_size,width,height,created_at::text`,id,u.ID,name,key,contentType,len(data),width,height).Scan(&s.ID,&s.Name,&s.ContentType,&s.ByteSize,&s.Width,&s.Height,&s.CreatedAt)
	if err!=nil{_ = os.Remove(path);fail(w,500,"could not register skin asset");return}
	s.TextureURL="/api/assets/makehuman-skins/"+s.ID+"/texture";respond(w,201,s)
}

func (h *Handler) get(w http.ResponseWriter,r *http.Request) {
	s,_,err:=h.findOwned(r);if err!=nil{h.findError(w,err);return};respond(w,200,s)
}
func (h *Handler) texture(w http.ResponseWriter,r *http.Request) {
	s,key,err:=h.findOwned(r);if err!=nil{h.findError(w,err);return}
	path:=filepath.Join(h.StorageDir,filepath.Base(key));f,err:=os.Open(path);if err!=nil{fail(w,404,"texture not found");return};defer f.Close()
	w.Header().Set("Content-Type",s.ContentType);w.Header().Set("Content-Length",strconv.FormatInt(s.ByteSize,10));w.Header().Set("Content-Disposition",`inline; filename="skin-texture"`);w.Header().Set("Cache-Control","private, no-store");w.Header().Set("X-Content-Type-Options","nosniff")
	_,_=io.Copy(w,f)
}
func (h *Handler) rename(w http.ResponseWriter,r *http.Request) {
	_,ok:=auth.UserFromContext(r.Context());if !ok{fail(w,401,"authentication required");return}
	r.Body=http.MaxBytesReader(w,r.Body,4096);var in struct{Name string `json:"name"`};d:=json.NewDecoder(r.Body);d.DisallowUnknownFields();if d.Decode(&in)!=nil{fail(w,400,"invalid JSON body");return}
	name:=strings.TrimSpace(in.Name);if name==""||len([]rune(name))>120{fail(w,400,"name must be 1-120 characters");return}
	s,_,err:=h.findOwned(r);if err!=nil{h.findError(w,err);return}
	err=h.DB.QueryRow(r.Context(),`UPDATE imago_user_assets SET name=$2,updated_at=now() WHERE id=$1 RETURNING id::text,name,content_type,byte_size,width,height,created_at::text`,s.ID,name).Scan(&s.ID,&s.Name,&s.ContentType,&s.ByteSize,&s.Width,&s.Height,&s.CreatedAt)
	if err!=nil{fail(w,500,"could not rename skin asset");return};s.TextureURL="/api/assets/makehuman-skins/"+s.ID+"/texture";respond(w,200,s)
}
func (h *Handler) remove(w http.ResponseWriter,r *http.Request) {
	s,key,err:=h.findOwned(r);if err!=nil{h.findError(w,err);return}
	if _,err=h.DB.Exec(r.Context(),`DELETE FROM imago_user_assets WHERE id=$1`,s.ID);err!=nil{fail(w,500,"could not delete skin asset");return}
	_ = os.Remove(filepath.Join(h.StorageDir,filepath.Base(key)));w.WriteHeader(http.StatusNoContent)
}
func (h *Handler) findOwned(r *http.Request)(Skin,string,error) {
	u,ok:=auth.UserFromContext(r.Context());if !ok{return Skin{},"",errors.New("unauthorized")}
	var s Skin;var key string
	err:=h.DB.QueryRow(r.Context(),`SELECT id::text,name,content_type,byte_size,width,height,created_at::text,storage_key FROM imago_user_assets WHERE id=$1 AND owner_user_id=$2 AND asset_type='makehuman_skin'`,r.PathValue("id"),u.ID).Scan(&s.ID,&s.Name,&s.ContentType,&s.ByteSize,&s.Width,&s.Height,&s.CreatedAt,&key)
	if err==nil{s.TextureURL="/api/assets/makehuman-skins/"+s.ID+"/texture};return s,key,err
}
func (h *Handler) findError(w http.ResponseWriter,err error){if errors.Is(err,pgx.ErrNoRows){fail(w,404,"skin asset not found")}else if err.Error()=="unauthorized"{fail(w,401,"authentication required")}else{fail(w,500,"could not load skin asset")}}
func inspectImage(b []byte)(string,int,int,error){
	var ct string;var w,h int
	switch {
	case len(b)>=24&&string(b[:8])=="\x89PNG\r\n\x1a\n":
		ct="image/png";w=int(be32(b[16:20]));h=int(be32(b[20:24]))
	case len(b)>=4&&b[0]==0xff&&b[1]==0xd8:
		ct="image/jpeg";for i:=2;i+9<len(b);{if b[i]!=0xff{i++;continue};m:=b[i+1];i+=2;if m==0xd8||m==0xd9||m==0x01||(m>=0xd0&&m<=0xd7){continue};if i+2>len(b){break};n:=int(b[i])<<8|int(b[i+1]);if n<2||i+n>len(b){break};if (m>=0xc0&&m<=0xc3)||(m>=0xc5&&m<=0xc7)||(m>=0xc9&&m<=0xcb)||(m>=0xcd&&m<=0xcf){if n>=7{h=int(b[i+3])<<8|int(b[i+4]);w=int(b[i+5])<<8|int(b[i+6])};break};i+=n}
	case len(b)>=30&&string(b[:4])=="RIFF"&&string(b[8:12])=="WEBP":
		ct="image/webp";chunk:=string(b[12:16]);switch chunk{case "VP8X":w=1+int(b[24])+(int(b[25])<<8)+(int(b[26])<<16);h=1+int(b[27])+(int(b[28])<<8)+(int(b[29])<<16);case "VP8L":if len(b)>=25&&b[20]==0x2f{w=1+int(b[21])+((int(b[22])&0x3f)<<8);h=1+((int(b[22])>>6)&0x03)+(int(b[23])<<2)+((int(b[24])&0x0f)<<10)};case "VP8 ":if len(b)>=30&&b[23]==0x9d&&b[24]==0x01&&b[25]==0x2a{w=int(b[26])|int(b[27]&0x3f)<<8;h=int(b[28])|int(b[29]&0x3f)<<8}}
	default:return "",0,0,fmt.Errorf("only PNG, JPEG, and WebP images are supported")
	}
	if w<1||h<1||w>8192||h>8192||int64(w)*int64(h)>40_000_000{return "",0,0,fmt.Errorf("image dimensions must be at most 8192 x 8192 and 40 megapixels")}
	return ct,w,h,nil
}
func be32(b []byte)uint32{return uint32(b[0])<<24|uint32(b[1])<<16|uint32(b[2])<<8|uint32(b[3])}
func writeAtomic(path string,b []byte)error{f,err:=os.CreateTemp(filepath.Dir(path),".upload-*");if err!=nil{return err};tmp:=f.Name();ok:=false;defer func(){if !ok{_ = os.Remove(tmp)}}();if _,err=f.Write(b);err!=nil{_ = f.Close();return err};if err=f.Sync();err!=nil{_ = f.Close();return err};if err=f.Close();err!=nil{return err};if err=os.Rename(tmp,path);err!=nil{return err};ok=true;return nil}
func newUUID()(string,error){var b [16]byte;if _,err:=rand.Read(b[:]);err!=nil{return "",err};b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80;h:=hex.EncodeToString(b[:]);return h[:8]+"-"+h[8:12]+"-"+h[12:16]+"-"+h[16:20]+"-"+h[20:],nil}
func respond(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_ = json.NewEncoder(w).Encode(v)}
func fail(w http.ResponseWriter,status int,msg string){respond(w,status,map[string]string{"error":msg})}
var _ = mime.TypeByExtension
