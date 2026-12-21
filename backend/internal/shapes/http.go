package shapes

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/hmac"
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
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxShapeBytes = 100 << 20

type Handler struct {
	DB *pgxpool.Pool
	Endpoint, Bucket, Region, AccessKey, SecretKey string
	Client *http.Client
}

type Shape struct {
	ID string `json:"id"`
	OwnerUserID string `json:"ownerUserId"`
	Name string `json:"name"`
	Format string `json:"format"`
	FileName string `json:"fileName"`
	ContentType string `json:"contentType"`
	Size int64 `json:"size"`
	MeshCount int `json:"meshCount"`
	VertexCount int64 `json:"vertexCount"`
	TriangleCount int64 `json:"triangleCount"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
	StorageKey string `json:"-"`
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{DB:db, Endpoint:strings.TrimRight(os.Getenv("IMAGO_S3_ENDPOINT"),"/"), Bucket:os.Getenv("IMAGO_S3_BUCKET"), Region:env("IMAGO_S3_REGION","auto"), AccessKey:os.Getenv("IMAGO_S3_ACCESS_KEY_ID"), SecretKey:os.Getenv("IMAGO_S3_SECRET_ACCESS_KEY"), Client:&http.Client{Timeout:2*time.Minute}}
}
func env(k, fallback string) string { if v:=os.Getenv(k); v!="" { return v }; return fallback }
func (h *Handler) configured() bool { return h.Endpoint!=""&&h.Bucket!=""&&h.AccessKey!=""&&h.SecretKey!="" }

func (h *Handler) RegisterRoutes(mux *http.ServeMux, authenticated func(http.Handler) http.Handler) {
	mux.Handle("GET /api/shapes",authenticated(http.HandlerFunc(h.list)))
	mux.Handle("POST /api/shapes",authenticated(http.HandlerFunc(h.upload)))
	mux.Handle("GET /api/shapes/{id}/file",authenticated(http.HandlerFunc(h.download)))
	mux.Handle("DELETE /api/shapes/{id}",authenticated(http.HandlerFunc(h.remove)))
}
func (h *Handler) list(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context());if !ok{writeError(w,401,"authentication required");return}
	rows,err:=h.DB.Query(r.Context(),`SELECT id::text,owner_user_id::text,name,format,file_name,content_type,byte_size,mesh_count,vertex_count,triangle_count,created_at,updated_at FROM imago_shapes WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT 500`,u.ID)
	if err!=nil{writeError(w,500,"could not list Shapes");return};defer rows.Close()
	items:=make([]Shape,0)
	for rows.Next(){var s Shape;if err:=rows.Scan(&s.ID,&s.OwnerUserID,&s.Name,&s.Format,&s.FileName,&s.ContentType,&s.Size,&s.MeshCount,&s.VertexCount,&s.TriangleCount,&s.CreatedAt,&s.UpdatedAt);err!=nil{writeError(w,500,"could not read Shapes");return};items=append(items,s)}
	if rows.Err()!=nil{writeError(w,500,"could not read Shapes");return}
	writeJSON(w,200,map[string]any{"shapes":items})
}
func (h *Handler) upload(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context());if !ok{writeError(w,401,"authentication required");return}
	if !auth.CanWriteAssets(u.EffectiveRole) { writeError(w,403,"Creator or Admin role required"); return }
	if !h.configured(){writeError(w,503,"cloud object storage is not configured");return}
	r.Body=http.MaxBytesReader(w,r.Body,maxShapeBytes+(1<<20))
	if err:=r.ParseMultipartForm(8<<20);err!=nil{writeError(w,400,"invalid multipart upload or file exceeds 100 MB");return}
	defer func(){if r.MultipartForm!=nil{_ = r.MultipartForm.RemoveAll()}}()
	name:=strings.TrimSpace(r.FormValue("name"));if name==""||len([]rune(name))>120{writeError(w,400,"Shape name must be 1-120 characters");return}
	format:=strings.ToLower(strings.TrimSpace(r.FormValue("format")))
	if format!="obj"&&format!="dae"&&format!="glb"{writeError(w,400,"unsupported Shape format");return}
	var stats struct{MeshCount int `json:"meshCount"`;VertexCount int64 `json:"vertexCount"`;TriangleCount int64 `json:"triangleCount"`}
	if err:=json.Unmarshal([]byte(r.FormValue("stats")),&stats);err!=nil||stats.MeshCount<1||stats.VertexCount<1||stats.TriangleCount<0{writeError(w,400,"invalid mesh statistics");return}
	file,header,err:=r.FormFile("file");if err!=nil{writeError(w,400,"model file is required");return};defer file.Close()
	if header.Size<1||header.Size>maxShapeBytes{writeError(w,400,"model file must be between 1 byte and 100 MB");return}
	ext:="."+format
	fileName:=path.Base(header.Filename)
	if !strings.HasSuffix(strings.ToLower(fileName),ext){writeError(w,400,"file extension does not match Shape format");return}
	br:=bufio.NewReader(io.LimitReader(file,maxShapeBytes))
	if format=="glb" {
		magic,peekErr:=br.Peek(4)
		if peekErr!=nil || string(magic)!="glTF" {
			writeError(w,400,"file content is not a valid GLB model");return
		}
	}
	id,err:=newID();if err!=nil{writeError(w,500,"could not allocate Shape id");return}
	key:="imago/shapes/"+u.ID+"/"+id+ext
	contentType:=canonicalShapeContentType(format)
	if err:=h.objectPutStream(r.Context(),key,br,header.Size,contentType);err!=nil{writeError(w,502,"cloud storage upload failed");return}
	var s Shape
	err=h.DB.QueryRow(r.Context(),`INSERT INTO imago_shapes(id,owner_user_id,name,format,file_name,content_type,storage_key,byte_size,mesh_count,vertex_count,triangle_count) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id::text,owner_user_id::text,name,format,file_name,content_type,byte_size,mesh_count,vertex_count,triangle_count,created_at,updated_at`,id,u.ID,name,format,fileName,contentType,key,header.Size,stats.MeshCount,stats.VertexCount,stats.TriangleCount).Scan(&s.ID,&s.OwnerUserID,&s.Name,&s.Format,&s.FileName,&s.ContentType,&s.Size,&s.MeshCount,&s.VertexCount,&s.TriangleCount,&s.CreatedAt,&s.UpdatedAt)
	if err!=nil{_ = h.objectRequest(context.Background(),http.MethodDelete,key,nil,"");writeError(w,500,"could not save Shape metadata");return}
	writeJSON(w,201,s)
}
func (h *Handler) download(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context());if !ok{writeError(w,401,"authentication required");return}
	if !h.configured(){writeError(w,503,"cloud object storage is not configured");return}
	s,err:=h.find(r.Context(),r.PathValue("id"),u.ID);if errors.Is(err,pgx.ErrNoRows){writeError(w,404,"Shape not found");return};if err!=nil{writeError(w,500,"could not load Shape");return}
	resp,err:=h.objectGetStream(r.Context(),s.StorageKey);if err!=nil{writeError(w,502,"cloud storage download failed");return}
	defer resp.Body.Close()
	w.Header().Set("Content-Type",canonicalShapeContentType(s.Format))
	w.Header().Set("X-Content-Type-Options","nosniff")
	if resp.ContentLength>=0 { w.Header().Set("Content-Length",strconv.FormatInt(resp.ContentLength,10)) }
	w.Header().Set("Content-Disposition",fmt.Sprintf("attachment; filename=%q",s.FileName))
	w.WriteHeader(http.StatusOK)
	_,_=io.Copy(w,io.LimitReader(resp.Body,maxShapeBytes))
}
func (h *Handler) remove(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context());if !ok{writeError(w,401,"authentication required");return}
	if !auth.CanWriteAssets(u.EffectiveRole) { writeError(w,403,"Creator or Admin role required"); return }
	if !h.configured(){writeError(w,503,"cloud object storage is not configured");return}
	s,err:=h.find(r.Context(),r.PathValue("id"),u.ID);if errors.Is(err,pgx.ErrNoRows){writeError(w,404,"Shape not found");return};if err!=nil{writeError(w,500,"could not load Shape");return}
	if _,err:=h.DB.Exec(r.Context(),`DELETE FROM imago_shapes WHERE id=$1 AND owner_user_id=$2`,s.ID,u.ID);err!=nil{writeError(w,500,"could not delete Shape");return}
	if h.configured(){if err:=h.objectRequest(r.Context(),http.MethodDelete,s.StorageKey,nil,"");err!=nil{writeError(w,502,"cloud storage delete failed");return}}
	w.WriteHeader(http.StatusNoContent)
}

func canonicalShapeContentType(format string) string {
	switch format {
	case "glb":
		return "model/gltf-binary"
	case "dae":
		return "application/xml"
	case "obj":
		return "text/plain; charset=utf-8"
	default:
		return "application/octet-stream"
	}
}

func (h *Handler) signedS3Request(ctx context.Context, method, key string, body io.Reader, contentLength int64, payloadHex, contentType string) (*http.Request, error) {
	if !h.configured() { return nil, errors.New("object storage is not configured") }
	base, err := url.Parse(h.Endpoint); if err != nil { return nil, err }
	base.Path = strings.TrimRight(base.Path, "/") + "/" + h.Bucket + "/" + key
	now := time.Now().UTC(); amzDate := now.Format("20060102T150405Z"); date := now.Format("20060102")
	host := base.Host
	canonicalHeaders := "host:" + host + "\n" + "x-amz-content-sha256:" + payloadHex + "\n" + "x-amz-date:" + amzDate + "\n"
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	if contentType != "" {
		canonicalHeaders = "content-type:" + strings.TrimSpace(contentType) + "\n" + canonicalHeaders
		signedHeaders = "content-type;" + signedHeaders
	}
	canonicalRequest := method + "\n" + base.EscapedPath() + "\n\n" + canonicalHeaders + "\n" + signedHeaders + "\n" + payloadHex
	scope := date + "/" + h.Region + "/s3/aws4_request"
	crHash := sha256.Sum256([]byte(canonicalRequest))
	stringToSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex.EncodeToString(crHash[:])
	kDate := hmacSHA([]byte("AWS4"+h.SecretKey), date); kRegion := hmacSHA(kDate, h.Region); kService := hmacSHA(kRegion, "s3"); kSigning := hmacSHA(kService, "aws4_request")
	signature := hex.EncodeToString(hmacSHA(kSigning, stringToSign))
	authorization := "AWS4-HMAC-SHA256 Credential=" + h.AccessKey + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature
	req, err := http.NewRequestWithContext(ctx, method, base.String(), body); if err != nil { return nil, err }
	req.Header.Set("x-amz-content-sha256", payloadHex); req.Header.Set("x-amz-date", amzDate); req.Header.Set("Authorization", authorization)
	if contentType != "" { req.Header.Set("Content-Type", contentType) }
	if contentLength >= 0 { req.ContentLength = contentLength }
	return req, nil
}

func (h *Handler) objectPutStream(ctx context.Context, key string, body io.Reader, size int64, contentType string) error {
	req, err := h.signedS3Request(ctx, http.MethodPut, key, body, size, "UNSIGNED-PAYLOAD", contentType)
	if err != nil { return err }
	client := h.Client; if client == nil { client = &http.Client{Timeout: 5 * time.Minute} }
	resp, err := client.Do(req); if err != nil { return err }
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("object storage returned HTTP %d: %s", resp.StatusCode, string(errBody))
	}
	return nil
}

func (h *Handler) objectGetStream(ctx context.Context, key string) (*http.Response, error) {
	emptyHash := sha256.Sum256(nil)
	req, err := h.signedS3Request(ctx, http.MethodGet, key, nil, -1, hex.EncodeToString(emptyHash[:]), "")
	if err != nil { return nil, err }
	client := h.Client; if client == nil { client = &http.Client{Timeout: 5 * time.Minute} }
	resp, err := client.Do(req); if err != nil { return nil, err }
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()
		return nil, fmt.Errorf("object storage returned HTTP %d: %s", resp.StatusCode, string(errBody))
	}
	return resp, nil
}
func (h *Handler) find(ctx context.Context,id,owner string)(Shape,error){
	var s Shape
	if !isUUID(id){return s,pgx.ErrNoRows}
	err:=h.DB.QueryRow(ctx,`SELECT id::text,owner_user_id::text,name,format,file_name,content_type,byte_size,mesh_count,vertex_count,triangle_count,created_at,updated_at,storage_key FROM imago_shapes WHERE id=$1 AND owner_user_id=$2`,id,owner).Scan(&s.ID,&s.OwnerUserID,&s.Name,&s.Format,&s.FileName,&s.ContentType,&s.Size,&s.MeshCount,&s.VertexCount,&s.TriangleCount,&s.CreatedAt,&s.UpdatedAt,&s.StorageKey)
	return s,err
}
func isUUID(s string)bool{
	if len(s)!=36{return false}
	for i:=0;i<36;i++{
		c:=s[i]
		switch i{
		case 8,13,18,23:
			if c!='-'{return false}
		default:
			if !((c>='0'&&c<='9')||(c>='a'&&c<='f')||(c>='A'&&c<='F')){return false}
		}
	}
	return true
}
func (h *Handler) objectRequest(ctx context.Context,method,key string,body []byte,contentType string)error{_,err:=h.objectRequestBytes(ctx,method,key,body,contentType);return err}
func (h *Handler) objectRequestBytes(ctx context.Context,method,key string,body []byte,contentType string)([]byte,error){
	if !h.configured(){return nil,errors.New("object storage is not configured")}
	base,err:=url.Parse(h.Endpoint);if err!=nil{return nil,err}
	base.Path=strings.TrimRight(base.Path,"/")+"/"+h.Bucket+"/"+key
	payloadHash:=sha256.Sum256(body);payloadHex:=hex.EncodeToString(payloadHash[:])
	now:=time.Now().UTC();amzDate:=now.Format("20060102T150405Z");date:=now.Format("20060102")
	host:=base.Host
	canonicalHeaders:="host:"+host+"\n"+"x-amz-content-sha256:"+payloadHex+"\n"+"x-amz-date:"+amzDate+"\n"
	signedHeaders:="host;x-amz-content-sha256;x-amz-date"
	if contentType!=""{canonicalHeaders="content-type:"+strings.TrimSpace(contentType)+"\n"+canonicalHeaders;signedHeaders="content-type;"+signedHeaders}
	canonicalRequest:=method+"\n"+base.EscapedPath()+"\n\n"+canonicalHeaders+"\n"+signedHeaders+"\n"+payloadHex
	scope:=date+"/"+h.Region+"/s3/aws4_request"
	crHash:=sha256.Sum256([]byte(canonicalRequest))
	stringToSign:="AWS4-HMAC-SHA256\n"+amzDate+"\n"+scope+"\n"+hex.EncodeToString(crHash[:])
	kDate:=hmacSHA([]byte("AWS4"+h.SecretKey),date);kRegion:=hmacSHA(kDate,h.Region);kService:=hmacSHA(kRegion,"s3");kSigning:=hmacSHA(kService,"aws4_request")
	signature:=hex.EncodeToString(hmacSHA(kSigning,stringToSign))
	authorization:="AWS4-HMAC-SHA256 Credential="+h.AccessKey+"/"+scope+", SignedHeaders="+signedHeaders+", Signature="+signature
	var reader io.Reader;if body!=nil{reader=bytes.NewReader(body)}
	req,err:=http.NewRequestWithContext(ctx,method,base.String(),reader);if err!=nil{return nil,err}
	req.Header.Set("x-amz-content-sha256",payloadHex);req.Header.Set("x-amz-date",amzDate);req.Header.Set("Authorization",authorization)
	if contentType!=""{req.Header.Set("Content-Type",contentType)}
	if body!=nil{req.ContentLength=int64(len(body))}
	client:=h.Client;if client==nil{client=&http.Client{Timeout:2*time.Minute}}
	resp,err:=client.Do(req);if err!=nil{return nil,err};defer resp.Body.Close()
	result,readErr:=io.ReadAll(io.LimitReader(resp.Body,maxShapeBytes+1));if readErr!=nil{return nil,readErr}
	if resp.StatusCode<200||resp.StatusCode>=300{return nil,fmt.Errorf("object storage returned HTTP %d: %s",resp.StatusCode,string(result))}
	return result,nil
}
func hmacSHA(key []byte,value string)[]byte{m:=hmac.New(sha256.New,key);_,_=m.Write([]byte(value));return m.Sum(nil)}
func newID()(string,error){var b [16]byte;if _,err:=rand.Read(b[:]);err!=nil{return "",err};b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;v:=hex.EncodeToString(b[:]);return v[:8]+"-"+v[8:12]+"-"+v[12:16]+"-"+v[16:20]+"-"+v[20:],nil}
func writeJSON(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_=json.NewEncoder(w).Encode(v)}
func writeError(w http.ResponseWriter,status int,msg string){writeJSON(w,status,map[string]string{"error":msg})}
