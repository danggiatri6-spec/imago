package projects

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Handler struct { DB *pgxpool.Pool }

type Project struct {
	ID string `json:"id"`
	OwnerUserID string `json:"ownerUserId"`
	Name string `json:"name"`
	Status string `json:"status"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, authenticated func(http.Handler) http.Handler) {
	mux.Handle("GET /api/projects", authenticated(http.HandlerFunc(h.list)))
	mux.Handle("POST /api/projects", authenticated(http.HandlerFunc(h.create)))
	mux.Handle("GET /api/projects/{id}", authenticated(http.HandlerFunc(h.get)))
	mux.Handle("PATCH /api/projects/{id}", authenticated(http.HandlerFunc(h.update)))
	mux.Handle("DELETE /api/projects/{id}", authenticated(http.HandlerFunc(h.archive)))
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context()); if !ok { fail(w, 401, "authentication required"); return }
	var projects []Project
	query := `SELECT id::text,owner_user_id::text,name,status,created_at,updated_at FROM imago_projects ORDER BY updated_at DESC LIMIT 200`
	args := []any{}
	if u.EffectiveRole == "creator" { query = `SELECT id::text,owner_user_id::text,name,status,created_at,updated_at FROM imago_projects WHERE (owner_user_id=$1 AND status <> 'deletion_pending') OR status='published' ORDER BY updated_at DESC LIMIT 200`; args = append(args,u.ID) }
	if u.EffectiveRole == "player" { query = `SELECT id::text,owner_user_id::text,name,status,created_at,updated_at FROM imago_projects WHERE status='published' ORDER BY updated_at DESC LIMIT 200` }
	result, err := h.DB.Query(r.Context(),query,args...)
	if err != nil { fail(w,500,"could not list projects"); return }
	defer result.Close()
	for result.Next() { var p Project; if err:=result.Scan(&p.ID,&p.OwnerUserID,&p.Name,&p.Status,&p.CreatedAt,&p.UpdatedAt);err!=nil{fail(w,500,"could not read projects");return}; projects=append(projects,p) }
	if result.Err()!=nil { fail(w,500,"could not read projects");return }
	if projects==nil { projects=[]Project{} }
	respond(w,200,projects)
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	u, ok := auth.UserFromContext(r.Context()); if !ok { fail(w,401,"authentication required");return }
	if !canWrite(u.EffectiveRole) { fail(w,403,"Creator or Admin role required");return }
	var in struct { Name string `json:"name"` }
	if !decode(w,r,&in) { return }
	name:=strings.TrimSpace(in.Name)
	if n:=utf8.RuneCountInString(name); n<1 || n>120 { fail(w,400,"project name must be 1-120 characters");return }
	var projectCount int
	if err:=h.DB.QueryRow(r.Context(),`SELECT count(*) FROM imago_projects WHERE owner_user_id=$1 AND status <> 'deletion_pending'`,u.ID).Scan(&projectCount); err!=nil { fail(w,500,"could not check project quota");return }
	if projectCount>=100 { fail(w,409,"project quota (100) reached");return }
	id,err:=newUUID();if err!=nil{fail(w,500,"could not create project");return}
	var p Project
	err=h.DB.QueryRow(r.Context(),`INSERT INTO imago_projects(id,owner_user_id,name,status) VALUES($1,$2,$3,'draft') RETURNING id::text,owner_user_id::text,name,status,created_at,updated_at`,id,u.ID,name).Scan(&p.ID,&p.OwnerUserID,&p.Name,&p.Status,&p.CreatedAt,&p.UpdatedAt)
	if err!=nil{fail(w,500,"could not create project");return}
	respond(w,201,p)
}

func (h *Handler) get(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context());if !ok{fail(w,401,"authentication required");return}
	p,err:=h.find(r);if err!=nil{
		if errors.Is(err,pgx.ErrNoRows){fail(w,404,"project not found")}else{fail(w,500,"could not load project")}
		return
	}
	if !canRead(u.EffectiveRole,p.OwnerUserID,u.ID,p.Status){fail(w,404,"project not found");return}
	respond(w,200,p)
}

func (h *Handler) update(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context());if !ok{fail(w,401,"authentication required");return}
	p,err:=h.find(r);if err!=nil{
		if errors.Is(err,pgx.ErrNoRows){fail(w,404,"project not found")}else{fail(w,500,"could not load project")}
		return
	}
	if !canManage(u.EffectiveRole,p.OwnerUserID,u.ID){fail(w,404,"project not found");return}
	if p.Status == "deletion_pending" { fail(w,409,"project is pending deletion and cannot be modified"); return }
	var in struct { Name *string `json:"name"`; Status *string `json:"status"` }
	if !decode(w,r,&in){return}
	name:=p.Name;status:=p.Status
	if in.Name!=nil{name=strings.TrimSpace(*in.Name);if n:=utf8.RuneCountInString(name); n<1 || n>120 {fail(w,400,"project name must be 1-120 characters");return}}
	if in.Status!=nil{
		next:=*in.Status
		if next!="draft"&&next!="published"&&!(u.EffectiveRole=="admin"&&next=="suspended"){fail(w,400,"invalid project status");return}
		if !canTransitionStatus(u.EffectiveRole,p.Status,next){fail(w,409,"project status cannot be changed from "+p.Status);return}
		status=next
	}
	err=h.DB.QueryRow(r.Context(),`UPDATE imago_projects SET name=$2,status=$3,updated_at=now() WHERE id=$1 AND status=$4 RETURNING id::text,owner_user_id::text,name,status,created_at,updated_at`,p.ID,name,status,p.Status).Scan(&p.ID,&p.OwnerUserID,&p.Name,&p.Status,&p.CreatedAt,&p.UpdatedAt)
	if errors.Is(err,pgx.ErrNoRows){fail(w,409,"project changed while you were editing; reload and retry");return}
	if err!=nil{fail(w,500,"could not update project");return}
	respond(w,200,p)
}

func (h *Handler) archive(w http.ResponseWriter,r *http.Request) {
	u,ok:=auth.UserFromContext(r.Context());if !ok{fail(w,401,"authentication required");return}
	p,err:=h.find(r);if err!=nil{
		if errors.Is(err,pgx.ErrNoRows){fail(w,404,"project not found")}else{fail(w,500,"could not load project")}
		return
	}
	if !canManage(u.EffectiveRole,p.OwnerUserID,u.ID){fail(w,404,"project not found");return}
	jobID,err:=newUUID();if err!=nil{fail(w,500,"could not enqueue project cleanup");return}
	tx,err:=h.DB.Begin(r.Context());if err!=nil{fail(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
	var ownerID string
	err=tx.QueryRow(r.Context(),`UPDATE imago_projects SET status='deletion_pending',updated_at=now() WHERE id=$1 AND status <> 'deletion_pending' RETURNING owner_user_id::text`,p.ID).Scan(&ownerID)
	if errors.Is(err,pgx.ErrNoRows){fail(w,409,"project is already pending deletion");return}
	if err!=nil{fail(w,500,"could not archive project");return}
	_,err=tx.Exec(r.Context(),`
		INSERT INTO imago_cleanup_jobs(id,owner_user_id,job_kind,project_id,status)
		VALUES($1,$2,'project_cleanup',$3,'pending')
		ON CONFLICT (project_id,job_kind)
		WHERE project_id IS NOT NULL AND status IN ('pending','running','failed')
		DO NOTHING
	`,jobID,ownerID,p.ID)
	if err!=nil{fail(w,500,"could not enqueue project cleanup");return}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not archive project");return}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) find(r *http.Request)(Project,error){
	var p Project
	id:=r.PathValue("id")
	if !isUUID(id){return p,pgx.ErrNoRows}
	err:=h.DB.QueryRow(r.Context(),`SELECT id::text,owner_user_id::text,name,status,created_at,updated_at FROM imago_projects WHERE id=$1`,id).Scan(&p.ID,&p.OwnerUserID,&p.Name,&p.Status,&p.CreatedAt,&p.UpdatedAt)
	return p,err
}

func canWrite(role string)bool{return role=="admin"||role=="creator"}
func canManage(role,owner,actor string)bool{return role=="admin"||(role=="creator"&&owner==actor&&owner!="")}
func canRead(role,owner,actor,status string)bool{return role=="admin"||(status!="deletion_pending"&&(status=="published"||(role=="creator"&&owner==actor)))}
// canTransitionStatus prevents creators from reviving a project an admin suspended
// and prevents anyone from restoring a project that is already marked for deletion.
func canTransitionStatus(role,current,next string)bool{
	if current==next{return true}
	if current=="deletion_pending"{return false}
	if current=="suspended"&&role!="admin"{return false}
	return true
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

func decode(w http.ResponseWriter,r *http.Request,v any)bool{
	r.Body=http.MaxBytesReader(w,r.Body,16<<10);d:=json.NewDecoder(r.Body);d.DisallowUnknownFields()
	if err:=d.Decode(v);err!=nil{fail(w,400,"invalid JSON body");return false}
	if err:=d.Decode(new(any));!errors.Is(err,io.EOF){fail(w,400,"request must contain one JSON object");return false}
	return true
}
func respond(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_ = json.NewEncoder(w).Encode(v)}
func fail(w http.ResponseWriter,status int,msg string){respond(w,status,map[string]string{"error":msg})}
var randRead = rand.Read
var hexEncode = hex.EncodeToString

func newUUID()(string,error){
	var b [16]byte
	if _,err:=randRead(b[:]);err!=nil{return "",err}
	b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80
	h:=hexEncode(b[:])
	return h[:8]+"-"+h[8:12]+"-"+h[12:16]+"-"+h[16:20]+"-"+h[20:],nil
}
