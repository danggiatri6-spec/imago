package shapes

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/danggiatri6-spec/imago/backend/internal/httpx"
	"github.com/danggiatri6-spec/imago/backend/internal/storage"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxShapeBytes = 100 << 20

// Client-reported mesh statistics are only sanity-checked: they must stay
// within sane bounds and cannot exceed the uploaded byte count.
const (
	maxReportedVertices  int64 = 50_000_000
	maxReportedTriangles int64 = 100_000_000
)

// looksLikeCollada accepts an XML prologue or BOM followed by a COLLADA root.
func looksLikeCollada(head []byte) bool {
	trimmed := strings.TrimLeft(string(head), "\ufeff \t\r\n")
	if !strings.HasPrefix(trimmed, "<?xml") && !strings.HasPrefix(trimmed, "<COLLADA") && !strings.HasPrefix(trimmed, "<!DOCTYPE") {
		return false
	}
	return strings.Contains(strings.ToUpper(trimmed), "COLLADA") || strings.Contains(trimmed, "<?xml")
}

// looksLikeWavefrontObj requires printable text with at least one OBJ directive.
func looksLikeWavefrontObj(head []byte) bool {
	for _, b := range head {
		if b == 0 { return false }
	}
	text := string(head)
	for _, line := range strings.Split(text, "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") { continue }
		if strings.HasPrefix(trimmed, "v ") || strings.HasPrefix(trimmed, "vn ") || strings.HasPrefix(trimmed, "vt ") ||
			strings.HasPrefix(trimmed, "f ") || strings.HasPrefix(trimmed, "o ") || strings.HasPrefix(trimmed, "mtllib ") {
			return true
		}
	}
	return false
}

type Handler struct {
	DB *pgxpool.Pool
	SuperAdminEmails []string
	// Objects is the shared S3/R2 client (see internal/storage).
	Objects *storage.Client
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
	return &Handler{DB: db, Objects: storage.New(storage.FromEnv())}
}
func (h *Handler) configured() bool { return h.Objects.Configured() }

func (h *Handler) RegisterRoutes(mux *http.ServeMux, authenticated func(http.Handler) http.Handler) {
	mux.Handle("GET /api/shapes",authenticated(http.HandlerFunc(h.list)))
	mux.Handle("POST /api/shapes",authenticated(http.HandlerFunc(h.upload)))
	mux.Handle("GET /api/shapes/{id}/file",authenticated(http.HandlerFunc(h.download)))
	mux.Handle("DELETE /api/shapes/{id}",authenticated(http.HandlerFunc(h.remove)))
}
func (h *Handler) list(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context());if !ok{writeError(w,401,"authentication required");return}
	rows,err:=h.DB.Query(r.Context(),`SELECT id::text,owner_user_id::text,name,format,file_name,content_type,byte_size,mesh_count,vertex_count,triangle_count,created_at,updated_at FROM imago_shapes WHERE owner_user_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 500`,u.ID)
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
	if stats.VertexCount>maxReportedVertices || stats.TriangleCount>maxReportedTriangles || stats.VertexCount>header.Size {
		writeError(w,400,"mesh statistics are not plausible for this file size");return
	}
	br:=bufio.NewReader(io.LimitReader(file,maxShapeBytes))
	head,peekErr:=br.Peek(1024)
	if peekErr!=nil && len(head)==0 { writeError(w,400,"could not read model file");return }
	switch format {
	case "glb":
		if len(head)<4 || string(head[:4])!="glTF" {
			writeError(w,400,"file content is not a valid GLB model");return
		}
	case "dae":
		if !looksLikeCollada(head) {
			writeError(w,400,"file content is not a valid COLLADA document");return
		}
	case "obj":
		if !looksLikeWavefrontObj(head) {
			writeError(w,400,"file content is not a valid Wavefront OBJ model");return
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
	s,err:=h.find(r.Context(),r.PathValue("id"),u.ID)
	if errors.Is(err,pgx.ErrNoRows) && len(h.SuperAdminEmails)>0 {
		err=h.DB.QueryRow(r.Context(),`SELECT id::text,owner_user_id::text,name,format,file_name,content_type,byte_size,mesh_count,vertex_count,triangle_count,created_at,updated_at,storage_key FROM imago_shapes WHERE id=$1 AND owner_user_id=(SELECT id FROM imago_users WHERE lower(email)=ANY($2::text[]) AND account_role='admin' AND account_status='active' ORDER BY created_at LIMIT 1) AND deleted_at IS NULL`,r.PathValue("id"),h.SuperAdminEmails).Scan(&s.ID,&s.OwnerUserID,&s.Name,&s.Format,&s.FileName,&s.ContentType,&s.Size,&s.MeshCount,&s.VertexCount,&s.TriangleCount,&s.CreatedAt,&s.UpdatedAt,&s.StorageKey)
	}
	if errors.Is(err,pgx.ErrNoRows){writeError(w,404,"Shape not found");return};if err!=nil{writeError(w,500,"could not load Shape");return}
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
	if _,err:=h.DB.Exec(r.Context(),`UPDATE imago_shapes SET deleted_at=now(), folder_id=(SELECT id FROM imago_inventory_folders WHERE owner_user_id=$2 AND folder_key='trash'), updated_at=now() WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL`,s.ID,u.ID);err!=nil{writeError(w,500,"could not move Shape to Trash");return}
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

func (h *Handler) objectPutStream(ctx context.Context, key string, body io.Reader, size int64, contentType string) error {
	return h.Objects.PutStream(ctx, key, body, size, contentType)
}

func (h *Handler) objectGetStream(ctx context.Context, key string) (*http.Response, error) {
	return h.Objects.GetStream(ctx, key)
}

func (h *Handler) objectRequest(ctx context.Context, method, key string, body []byte, contentType string) error {
	_, err := h.objectRequestBytes(ctx, method, key, body, contentType)
	return err
}

func (h *Handler) objectRequestBytes(ctx context.Context, method, key string, body []byte, contentType string) ([]byte, error) {
	return h.Objects.RequestBytes(ctx, method, key, body, contentType, maxShapeBytes)
}

func (h *Handler) find(ctx context.Context,id,owner string)(Shape,error){
	var s Shape
	if !isUUID(id){return s,pgx.ErrNoRows}
	err:=h.DB.QueryRow(ctx,`SELECT id::text,owner_user_id::text,name,format,file_name,content_type,byte_size,mesh_count,vertex_count,triangle_count,created_at,updated_at,storage_key FROM imago_shapes WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL`,id,owner).Scan(&s.ID,&s.OwnerUserID,&s.Name,&s.Format,&s.FileName,&s.ContentType,&s.Size,&s.MeshCount,&s.VertexCount,&s.TriangleCount,&s.CreatedAt,&s.UpdatedAt,&s.StorageKey)
	return s,err
}
func isUUID(s string)bool{return httpx.IsUUID(s)}
func newID()(string,error){return httpx.NewID()}
func writeJSON(w http.ResponseWriter,status int,v any){httpx.WriteJSON(w,status,v)}
func writeError(w http.ResponseWriter,status int,msg string){httpx.WriteError(w,status,msg)}
