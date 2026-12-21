package land

import (
	"crypto/rand"
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"net/url"
	"reflect"
	"strings"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const gridStep = 4
const maxParcels = 1000

type Handler struct { DB *pgxpool.Pool }

type Bounds struct {
	MinX float64 `json:"minX"`
	MaxX float64 `json:"maxX"`
	MinZ float64 `json:"minZ"`
	MaxZ float64 `json:"maxZ"`
}

type Flags struct {
	AllowBuild bool `json:"allowBuild"`
	AllowFly bool `json:"allowFly"`
	AllowScripts bool `json:"allowScripts"`
	SafeZone bool `json:"safeZone"`
	PublicEntry bool `json:"publicEntry"`
}

type AccessEntry struct {
	UserID string `json:"userId"`
	DisplayName string `json:"displayName"`
	AccessType string `json:"accessType"`
	Reason string `json:"reason"`
	CreatedAt time.Time `json:"createdAt"`
}

type Parcel struct {
	ID string `json:"id"`
	SpaceID string `json:"spaceId"`
	Name string `json:"name"`
	Owner string `json:"owner"`
	OwnerUserID string `json:"ownerUserId,omitempty"`
	Bounds
	ForSale bool `json:"forSale"`
	Price int64 `json:"price"`
	Flags Flags `json:"flags"`
	AutoReturnMinutes int `json:"autoReturnMinutes"`
	MediaURL string `json:"mediaUrl"`
	MusicURL string `json:"musicUrl"`
	Environment json.RawMessage `json:"environment,omitempty"`
	AccessList []AccessEntry `json:"accessList,omitempty"`
	CreatedAt time.Time `json:"createdAt,omitempty"`
	UpdatedAt time.Time `json:"updatedAt,omitempty"`
}

type ListResponse struct {
	RegionSizeM int `json:"regionSizeM"`
	Parcels []Parcel `json:"parcels"`
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.Handle("GET /api/v1/spaces/{id}/parcels", require(http.HandlerFunc(h.list)))
	mux.Handle("POST /api/v1/spaces/{id}/parcels/bootstrap", require(http.HandlerFunc(h.bootstrap)))
	mux.Handle("PATCH /api/v1/spaces/{id}/parcels/{parcelId}", require(http.HandlerFunc(h.update)))
	mux.Handle("POST /api/v1/spaces/{id}/parcels/{parcelId}/subdivide", require(http.HandlerFunc(h.subdivide)))
	mux.Handle("POST /api/v1/spaces/{id}/parcels/{parcelId}/join", require(http.HandlerFunc(h.join)))
	mux.Handle("POST /api/v1/spaces/{id}/parcels/{parcelId}/access", require(http.HandlerFunc(h.addAccess)))
	mux.Handle("DELETE /api/v1/spaces/{id}/parcels/{parcelId}/access/{userId}", require(http.HandlerFunc(h.removeAccess)))
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	u, ok := currentUser(w, r); if !ok { return }
	spaceID := r.PathValue("id")
	if !isUUID(spaceID) { fail(w, 404, "space not found"); return }
	var owner, status string
	var manager bool
	err := h.DB.QueryRow(r.Context(), `SELECT s.owner_user_id::text,s.status,EXISTS(SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$2) FROM imago_spaces s WHERE s.id=$1`, spaceID, u.ID).Scan(&owner,&status,&manager)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (status == "deletion_pending" || (status != "published" && !canManage(u,owner,manager)))) { fail(w,404,"space not found"); return }
	if err != nil { fail(w,500,"could not load Space"); return }
	var out ListResponse
	out.Parcels = []Parcel{}
	err = h.DB.QueryRow(r.Context(), `SELECT region_size_m FROM imago_space_land_settings WHERE space_id=$1`,spaceID).Scan(&out.RegionSizeM)
	if errors.Is(err,pgx.ErrNoRows) {
		respond(w,200,out); return
	}
	if err != nil { fail(w,500,"could not load parcel settings"); return }
	rows,err:=h.DB.Query(r.Context(),`SELECT p.id::text,p.space_id::text,p.name,COALESCE(NULLIF(u.display_name,''),p.owner_label),COALESCE(p.owner_user_id::text,''),p.min_x,p.max_x,p.min_z,p.max_z,p.for_sale,p.price,p.flags,p.auto_return_minutes,p.media_url,p.music_url,p.environment,p.created_at,p.updated_at FROM imago_land_parcels p LEFT JOIN imago_users u ON u.id=p.owner_user_id WHERE p.space_id=$1 ORDER BY p.created_at,p.id`,spaceID)
	if err!=nil { fail(w,500,"could not list parcels"); return }
	defer rows.Close()
	for rows.Next() {
		var p Parcel
		var raw []byte
		if err:=rows.Scan(&p.ID,&p.SpaceID,&p.Name,&p.Owner,&p.OwnerUserID,&p.MinX,&p.MaxX,&p.MinZ,&p.MaxZ,&p.ForSale,&p.Price,&raw,&p.AutoReturnMinutes,&p.MediaURL,&p.MusicURL,&p.Environment,&p.CreatedAt,&p.UpdatedAt);err!=nil { fail(w,500,"could not read parcels"); return }
		if err:=json.Unmarshal(raw,&p.Flags);err!=nil { fail(w,500,"stored parcel flags are invalid"); return }
		out.Parcels=append(out.Parcels,p)
	}
	if rows.Err()!=nil { fail(w,500,"could not read parcels"); return }
	rows.Close()
	canManageList := make([]bool, len(out.Parcels))
	anyManageable := false
	for i := range out.Parcels {
		parcel := &out.Parcels[i]
		parcel.AccessList = []AccessEntry{}
		effectiveParcelOwner := parcel.OwnerUserID
		if effectiveParcelOwner == "" {
			effectiveParcelOwner = owner
		}
		canManageList[i] = canManageParcel(u, owner, effectiveParcelOwner, manager)
		if canManageList[i] {
			anyManageable = true
		} else {
			// Public parcel discovery must not reveal account IDs or private allow/ban lists.
			parcel.OwnerUserID = ""
		}
	}
	if anyManageable {
		accessRows,err:=h.DB.Query(r.Context(),`SELECT a.parcel_id::text,a.user_id::text,COALESCE(u.display_name,''),a.access_type,a.reason,a.created_at FROM imago_land_access_entries a JOIN imago_land_parcels p ON p.id=a.parcel_id JOIN imago_users u ON u.id=a.user_id WHERE p.space_id=$1 ORDER BY a.created_at`,spaceID)
		if err!=nil { fail(w,500,"could not list parcel access entries"); return }
		defer accessRows.Close()
		index:=make(map[string]int,len(out.Parcels))
		for i,p:=range out.Parcels { index[p.ID]=i }
		for accessRows.Next() {
			var parcelID string;var entry AccessEntry
			if err:=accessRows.Scan(&parcelID,&entry.UserID,&entry.DisplayName,&entry.AccessType,&entry.Reason,&entry.CreatedAt);err!=nil { fail(w,500,"could not read parcel access entries"); return }
			if i,ok:=index[parcelID];ok && canManageList[i] {
				out.Parcels[i].AccessList = append(out.Parcels[i].AccessList, entry)
			}
		}
		if accessRows.Err()!=nil { fail(w,500,"could not read parcel access entries"); return }
	}
	respond(w,200,out)
}

func (h *Handler) bootstrap(w http.ResponseWriter,r *http.Request) {
	u,ok:=currentUser(w,r);if !ok{return}
	spaceID,ok:=h.authorizeManage(w,r,u);if !ok{return}
	var in struct { RegionSizeM int `json:"regionSizeM"`; Parcels []Parcel `json:"parcels"` }
	if !decode(w,r,&in){return}
	if !validRegionSize(in.RegionSizeM) || !validateParcelSet(in.RegionSizeM,in.Parcels) { fail(w,400,"parcel bounds must be inside the region, aligned to the 4m grid, and non-overlapping"); return }
	for _, parcel := range in.Parcels {
		if len(parcel.Environment) > 0 && !validParcelEnvironment(parcel.Environment) { fail(w,400,"parcel environment must be a JSON object no larger than 64 KiB"); return }
		if parcel.OwnerUserID != "" {
			if !isUUID(parcel.OwnerUserID) { fail(w,400,"ownerUserId must be a valid account UUID or empty"); return }
			var active bool
			if err := h.DB.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM imago_users WHERE id=$1 AND account_status='active')`, parcel.OwnerUserID).Scan(&active); err != nil { fail(w,500,"could not validate Parcel user"); return }
			if !active { fail(w,404,"active Parcel user not found"); return }
		}
	}
	tx,err:=h.DB.Begin(r.Context());if err!=nil{fail(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
	var locked string
	if err=tx.QueryRow(r.Context(),`SELECT id::text FROM imago_spaces WHERE id=$1 FOR UPDATE`,spaceID).Scan(&locked);err!=nil{fail(w,404,"space not found");return}
	var existingSize int
	err=tx.QueryRow(r.Context(),`SELECT region_size_m FROM imago_space_land_settings WHERE space_id=$1`,spaceID).Scan(&existingSize)
	if err==nil {
		if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit parcel bootstrap");return}
		h.list(w,r);return
	}
	if !errors.Is(err,pgx.ErrNoRows){fail(w,500,"could not read parcel settings");return}
	if _,err=tx.Exec(r.Context(),`INSERT INTO imago_space_land_settings(space_id,region_size_m) VALUES($1,$2)`,spaceID,in.RegionSizeM);err!=nil{fail(w,500,"could not initialize parcel settings");return}
	for _,p:=range in.Parcels {
		id,e:=newUUID();if e!=nil{fail(w,500,"could not allocate parcel id");return}
		if _,err=tx.Exec(r.Context(),`INSERT INTO imago_land_parcels(id,space_id,name,owner_label,owner_user_id,min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url,environment) VALUES($1,$2,$3,$4,NULLIF($5,'')::uuid,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,id,spaceID,strings.TrimSpace(p.Name),p.Owner,p.OwnerUserID,p.MinX,p.MaxX,p.MinZ,p.MaxZ,p.ForSale,p.Price,mustJSON(p.Flags),p.AutoReturnMinutes,p.MediaURL,p.MusicURL,nullableParcelJSON(p.Environment));err!=nil{fail(w,500,"could not save initial parcels");return}
	}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit parcel bootstrap");return}
	h.list(w,r)
}

func (h *Handler) update(w http.ResponseWriter,r *http.Request) {
	u,ok:=currentUser(w,r);if !ok{return}
	spaceID,regionManager,ok:=h.authorizeParcelManage(w,r,u);if !ok{return}
	parcelID:=r.PathValue("parcelId");if !isUUID(parcelID){fail(w,404,"parcel not found");return}
	var in struct { Name *string `json:"name"`; Owner *string `json:"owner"`; OwnerUserID *string `json:"ownerUserId"`; ForSale *bool `json:"forSale"`; Price *int64 `json:"price"`; Flags *Flags `json:"flags"`; AutoReturnMinutes *int `json:"autoReturnMinutes"`; MediaURL *string `json:"mediaUrl"`; MusicURL *string `json:"musicUrl"`; Environment json.RawMessage `json:"environment"` }
	if !decode(w,r,&in){return}
	if in.Name==nil&&in.Owner==nil&&in.OwnerUserID==nil&&in.ForSale==nil&&in.Price==nil&&in.Flags==nil&&in.AutoReturnMinutes==nil&&in.MediaURL==nil&&in.MusicURL==nil&&len(in.Environment)==0{fail(w,400,"no parcel changes supplied");return}
	if in.Name!=nil&&(strings.TrimSpace(*in.Name)==""||len([]rune(strings.TrimSpace(*in.Name)))>120){fail(w,400,"parcel name must contain 1 to 120 characters");return}
	if in.Owner!=nil&&len([]rune(*in.Owner))>120{fail(w,400,"parcel owner label is too long");return}
	if in.OwnerUserID!=nil&&!regionManager{fail(w,403,"only the Region owner or Estate Manager can assign a Parcel user");return}
	if in.OwnerUserID!=nil&&*in.OwnerUserID!=""&&!isUUID(*in.OwnerUserID){fail(w,400,"ownerUserId must be a valid account UUID or empty");return}
	if in.OwnerUserID!=nil&&*in.OwnerUserID!=""{var active bool;if err:=h.DB.QueryRow(r.Context(),`SELECT EXISTS(SELECT 1 FROM imago_users WHERE id=$1 AND account_status=$2)`,*in.OwnerUserID,"active").Scan(&active);err!=nil{fail(w,500,"could not validate Parcel user");return};if !active{fail(w,404,"active Parcel user not found");return}}
	if in.Price!=nil&&*in.Price<0{fail(w,400,"parcel price cannot be negative");return}
	if in.AutoReturnMinutes!=nil&&(*in.AutoReturnMinutes<0||*in.AutoReturnMinutes>43200){fail(w,400,"auto-return must be between 0 and 43200 minutes");return}
	if in.MediaURL!=nil&&(len(*in.MediaURL)>2048||!validStreamURL(*in.MediaURL)){fail(w,400,"media URL must be at most 2048 characters and an absolute HTTP(S) URL");return}
	if in.MusicURL!=nil&&(len(*in.MusicURL)>2048||!validStreamURL(*in.MusicURL)){fail(w,400,"music URL must be at most 2048 characters and an absolute HTTP(S) URL");return}
	if len(in.Environment)>0&&!validParcelEnvironment(in.Environment){fail(w,400,"environment must be a JSON object no larger than 64 KiB");return}
	tx,err:=h.DB.Begin(r.Context());if err!=nil{fail(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
	var p Parcel;var raw []byte
	err=tx.QueryRow(r.Context(),`SELECT id::text,space_id::text,name,owner_label,COALESCE(owner_user_id::text,''),min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url,environment,created_at,updated_at FROM imago_land_parcels WHERE id=$1 AND space_id=$2 FOR UPDATE`,parcelID,spaceID).Scan(&p.ID,&p.SpaceID,&p.Name,&p.Owner,&p.OwnerUserID,&p.MinX,&p.MaxX,&p.MinZ,&p.MaxZ,&p.ForSale,&p.Price,&raw,&p.AutoReturnMinutes,&p.MediaURL,&p.MusicURL,&p.Environment,&p.CreatedAt,&p.UpdatedAt)
	if errors.Is(err,pgx.ErrNoRows){fail(w,404,"parcel not found");return};if err!=nil{fail(w,500,"could not load parcel");return}
	if err=json.Unmarshal(raw,&p.Flags);err!=nil{fail(w,500,"stored parcel flags are invalid");return}
	if in.Name!=nil{p.Name=strings.TrimSpace(*in.Name)};if in.Owner!=nil{p.Owner=*in.Owner};if in.OwnerUserID!=nil{p.OwnerUserID=*in.OwnerUserID};if in.ForSale!=nil{p.ForSale=*in.ForSale};if in.Price!=nil{p.Price=*in.Price};if in.Flags!=nil{p.Flags=*in.Flags};if in.AutoReturnMinutes!=nil{p.AutoReturnMinutes=*in.AutoReturnMinutes};if in.MediaURL!=nil{p.MediaURL=*in.MediaURL};if in.MusicURL!=nil{p.MusicURL=*in.MusicURL};if len(in.Environment)>0{p.Environment=in.Environment}
	err=tx.QueryRow(r.Context(),`UPDATE imago_land_parcels SET name=$3,owner_label=$4,owner_user_id=NULLIF($5,'')::uuid,for_sale=$6,price=$7,flags=$8,auto_return_minutes=$9,media_url=$10,music_url=$11,environment=COALESCE($12::jsonb,environment),updated_at=now() WHERE id=$1 AND space_id=$2 RETURNING updated_at`,parcelID,spaceID,p.Name,p.Owner,p.OwnerUserID,p.ForSale,p.Price,mustJSON(p.Flags),p.AutoReturnMinutes,p.MediaURL,p.MusicURL,nullableParcelJSON(in.Environment)).Scan(&p.UpdatedAt)
	if err!=nil{fail(w,500,"could not update parcel");return}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit parcel update");return}
	respond(w,200,p)
}

func (h *Handler) subdivide(w http.ResponseWriter,r *http.Request) {
	u,ok:=currentUser(w,r);if !ok{return}
	spaceID,ok:=h.authorizeManage(w,r,u);if !ok{return}
	parcelID:=r.PathValue("parcelId");if !isUUID(parcelID){fail(w,404,"parcel not found");return}
	tx,err:=h.DB.Begin(r.Context());if err!=nil{fail(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
	var lockedSpace string
	if err=tx.QueryRow(r.Context(),`SELECT id::text FROM imago_spaces WHERE id=$1 FOR UPDATE`,spaceID).Scan(&lockedSpace);err!=nil{fail(w,404,"space not found");return}
	var size int
	if err=tx.QueryRow(r.Context(),`SELECT region_size_m FROM imago_space_land_settings WHERE space_id=$1`,spaceID).Scan(&size);err!=nil{fail(w,409,"parcel land has not been initialized");return}
	var parcelCount int
	if err=tx.QueryRow(r.Context(),`SELECT count(*) FROM imago_land_parcels WHERE space_id=$1`,spaceID).Scan(&parcelCount);err!=nil{fail(w,500,"could not count parcels");return}
	if parcelCount>=maxParcels{fail(w,409,"parcel limit reached");return}
	var p Parcel;var raw []byte
	err=tx.QueryRow(r.Context(),`SELECT id::text,space_id::text,name,owner_label,COALESCE(owner_user_id::text,''),min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url,environment FROM imago_land_parcels WHERE id=$1 AND space_id=$2 FOR UPDATE`,parcelID,spaceID).Scan(&p.ID,&p.SpaceID,&p.Name,&p.Owner,&p.OwnerUserID,&p.MinX,&p.MaxX,&p.MinZ,&p.MaxZ,&p.ForSale,&p.Price,&raw,&p.AutoReturnMinutes,&p.MediaURL,&p.MusicURL,&p.Environment)
	if errors.Is(err,pgx.ErrNoRows){fail(w,404,"parcel not found");return};if err!=nil{fail(w,500,"could not load parcel");return}
	if err=json.Unmarshal(raw,&p.Flags);err!=nil{fail(w,500,"stored parcel flags are invalid");return}
	p.AccessList,err=loadAccessList(r.Context(),tx,p.ID);if err!=nil{fail(w,500,"could not load parcel access list");return}
	width,depth:=p.MaxX-p.MinX,p.MaxZ-p.MinZ
	if width<2*gridStep&&depth<2*gridStep{fail(w,409,"parcel has reached the 4m x 4m minimum");return}
	second:=p
	second.ID,err=newUUID();if err!=nil{fail(w,500,"could not allocate parcel id");return}
	if width>=depth&&width>=2*gridStep {
		mid:=p.MinX+math.Floor((width/2)/gridStep)*gridStep
		if mid<=p.MinX||mid>=p.MaxX{fail(w,409,"parcel cannot be subdivided on the 4m grid");return}
		p.MaxX=mid;second.MinX=mid;second.Name=withSuffix(p.Name," (East)")
	} else {
		mid:=p.MinZ+math.Floor((depth/2)/gridStep)*gridStep
		if mid<=p.MinZ||mid>=p.MaxZ{fail(w,409,"parcel cannot be subdivided on the 4m grid");return}
		p.MaxZ=mid;second.MinZ=mid;second.Name=withSuffix(p.Name," (South)")
	}
	if err=saveGeometry(r,tx,p);err!=nil{fail(w,500,"could not save subdivided parcel");return}
	if _,err=tx.Exec(r.Context(),`INSERT INTO imago_land_parcels(id,space_id,name,owner_label,owner_user_id,min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url,environment) VALUES($1,$2,$3,$4,NULLIF($5,'')::uuid,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,second.ID,spaceID,second.Name,second.Owner,second.OwnerUserID,second.MinX,second.MaxX,second.MinZ,second.MaxZ,second.ForSale,second.Price,mustJSON(second.Flags),second.AutoReturnMinutes,second.MediaURL,second.MusicURL,nullableParcelJSON(second.Environment));err!=nil{fail(w,500,"could not create second parcel");return}
	if _,err=tx.Exec(r.Context(),`INSERT INTO imago_land_access_entries(parcel_id,user_id,access_type,reason) SELECT $1,user_id,access_type,reason FROM imago_land_access_entries WHERE parcel_id=$2`,second.ID,p.ID);err!=nil{fail(w,500,"could not copy parcel access list");return}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit subdivision");return}
	h.list(w,r)
}

func (h *Handler) join(w http.ResponseWriter,r *http.Request) {
	u,ok:=currentUser(w,r);if !ok{return}
	spaceID,ok:=h.authorizeManage(w,r,u);if !ok{return}
	parcelID:=r.PathValue("parcelId");if !isUUID(parcelID){fail(w,404,"parcel not found");return}
	var in struct { OtherParcelID string `json:"otherParcelId"` }
	if !decode(w,r,&in){return}
	if !isUUID(in.OtherParcelID)||in.OtherParcelID==parcelID{fail(w,400,"a different valid parcel id is required");return}
	tx,err:=h.DB.Begin(r.Context());if err!=nil{fail(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
	var lockedSpace string
	if err=tx.QueryRow(r.Context(),`SELECT id::text FROM imago_spaces WHERE id=$1 FOR UPDATE`,spaceID).Scan(&lockedSpace);err!=nil{fail(w,404,"space not found");return}
	var a,b Parcel;var rawA,rawB []byte
	load:=func(id string,p *Parcel,raw *[]byte)error{return tx.QueryRow(r.Context(),`SELECT id::text,space_id::text,name,owner_label,COALESCE(owner_user_id::text,''),min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url,environment FROM imago_land_parcels WHERE id=$1 AND space_id=$2 FOR UPDATE`,id,spaceID).Scan(&p.ID,&p.SpaceID,&p.Name,&p.Owner,&p.OwnerUserID,&p.MinX,&p.MaxX,&p.MinZ,&p.MaxZ,&p.ForSale,&p.Price,raw,&p.AutoReturnMinutes,&p.MediaURL,&p.MusicURL,&p.Environment)}
	if err=load(parcelID,&a,&rawA);err!=nil{fail(w,404,"parcel not found");return}
	if err=load(in.OtherParcelID,&b,&rawB);err!=nil{fail(w,404,"adjacent parcel not found");return}
	if json.Unmarshal(rawA,&a.Flags)!=nil||json.Unmarshal(rawB,&b.Flags)!=nil{fail(w,500,"stored parcel flags are invalid");return}
	a.AccessList,err=loadAccessList(r.Context(),tx,a.ID);if err!=nil{fail(w,500,"could not load parcel access list");return}
	b.AccessList,err=loadAccessList(r.Context(),tx,b.ID);if err!=nil{fail(w,500,"could not load parcel access list");return}
	merged,ok:=mergeAdjacent(a,b);if !ok{fail(w,409,"parcels must share a complete edge and have matching owner, permissions, sale, auto-return and media settings");return}
	err=tx.QueryRow(r.Context(),`UPDATE imago_land_parcels SET name=$3,min_x=$4,max_x=$5,min_z=$6,max_z=$7,updated_at=now() WHERE id=$1 AND space_id=$2 RETURNING updated_at`,a.ID,spaceID,merged.Name,merged.MinX,merged.MaxX,merged.MinZ,merged.MaxZ).Scan(&merged.UpdatedAt)
	if err!=nil{fail(w,500,"could not update joined parcel");return}
	if _,err=tx.Exec(r.Context(),`DELETE FROM imago_land_parcels WHERE id=$1 AND space_id=$2`,b.ID,spaceID);err!=nil{fail(w,500,"could not remove joined parcel");return}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit parcel join");return}
	h.list(w,r)
}

func (h *Handler) addAccess(w http.ResponseWriter,r *http.Request) {
	u,ok:=currentUser(w,r);if !ok{return}
	spaceID,_,ok:=h.authorizeParcelManage(w,r,u);if !ok{return}
	parcelID:=r.PathValue("parcelId");if !isUUID(parcelID){fail(w,404,"parcel not found");return}
	var in struct { UserID string `json:"userId"`; AccessType string `json:"accessType"`; Reason string `json:"reason"` }
	if !decode(w,r,&in){return}
	in.UserID=strings.TrimSpace(in.UserID)
	if !isUUID(in.UserID)||(in.AccessType!="allow"&&in.AccessType!="ban")||len([]rune(in.Reason))>500{fail(w,400,"valid userId, accessType (allow/ban), and a reason up to 500 characters are required");return}
	tx,err:=h.DB.Begin(r.Context());if err!=nil{fail(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
	var spaceOwnerID,parcelOwnerID string
	if err=tx.QueryRow(r.Context(),`SELECT s.owner_user_id::text,COALESCE(p.owner_user_id::text,s.owner_user_id::text) FROM imago_spaces s JOIN imago_land_parcels p ON p.space_id=s.id WHERE s.id=$1 AND p.id=$2 FOR UPDATE OF s,p`,spaceID,parcelID).Scan(&spaceOwnerID,&parcelOwnerID);err!=nil{fail(w,404,"parcel not found");return}
	if in.AccessType=="ban"&&(in.UserID==spaceOwnerID||in.UserID==parcelOwnerID){fail(w,400,"the Region owner and assigned Parcel user cannot be banned from their own land");return}
	var lockedParcel string
	if err=tx.QueryRow(r.Context(),`SELECT id::text FROM imago_land_parcels WHERE id=$1 AND space_id=$2 FOR UPDATE`,parcelID,spaceID).Scan(&lockedParcel);err!=nil{fail(w,404,"parcel not found");return}
	var active bool
	if err=tx.QueryRow(r.Context(),`SELECT EXISTS(SELECT 1 FROM imago_users WHERE id=$1 AND account_status='active')`,in.UserID).Scan(&active);err!=nil{fail(w,500,"could not validate account");return}
	if !active{fail(w,404,"active user not found");return}
	var count int
	if err=tx.QueryRow(r.Context(),`SELECT count(*) FROM imago_land_access_entries WHERE parcel_id=$1`,parcelID).Scan(&count);err!=nil{fail(w,500,"could not count parcel access entries");return}
	var exists bool
	if err=tx.QueryRow(r.Context(),`SELECT EXISTS(SELECT 1 FROM imago_land_access_entries WHERE parcel_id=$1 AND user_id=$2)`,parcelID,in.UserID).Scan(&exists);err!=nil{fail(w,500,"could not check parcel access entry");return}
	if count>=500&&!exists{fail(w,409,"parcel access list limit reached (500)");return}
	if _,err=tx.Exec(r.Context(),`INSERT INTO imago_land_access_entries(parcel_id,user_id,access_type,reason) VALUES($1,$2,$3,$4) ON CONFLICT(parcel_id,user_id) DO UPDATE SET access_type=EXCLUDED.access_type,reason=EXCLUDED.reason`,parcelID,in.UserID,in.AccessType,in.Reason);err!=nil{fail(w,500,"could not save parcel access entry");return}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit parcel access entry");return}
	h.list(w,r)
}

func (h *Handler) removeAccess(w http.ResponseWriter,r *http.Request) {
	u,ok:=currentUser(w,r);if !ok{return}
	spaceID,_,ok:=h.authorizeParcelManage(w,r,u);if !ok{return}
	parcelID,userID:=r.PathValue("parcelId"),r.PathValue("userId")
	if !isUUID(parcelID)||!isUUID(userID){fail(w,404,"parcel access entry not found");return}
	tx,err:=h.DB.Begin(r.Context());if err!=nil{fail(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
	var lockedSpace,lockedParcel string
	if err=tx.QueryRow(r.Context(),`SELECT id::text FROM imago_spaces WHERE id=$1 FOR UPDATE`,spaceID).Scan(&lockedSpace);err!=nil{fail(w,404,"space not found");return}
	if err=tx.QueryRow(r.Context(),`SELECT id::text FROM imago_land_parcels WHERE id=$1 AND space_id=$2 FOR UPDATE`,parcelID,spaceID).Scan(&lockedParcel);err!=nil{fail(w,404,"parcel not found");return}
	tag,err:=tx.Exec(r.Context(),`DELETE FROM imago_land_access_entries WHERE parcel_id=$1 AND user_id=$2`,parcelID,userID)
	if err!=nil{fail(w,500,"could not remove parcel access entry");return}
	if tag.RowsAffected()==0{fail(w,404,"parcel access entry not found");return}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit parcel access removal");return}
	h.list(w,r)
}

func (h *Handler) authorizeParcelManage(w http.ResponseWriter,r *http.Request,u auth.User)(string,bool,bool){
	id:=r.PathValue("id");parcelID:=r.PathValue("parcelId")
	if !isUUID(id)||!isUUID(parcelID){fail(w,404,"parcel not found");return "",false,false}
	var regionOwner,parcelOwner,status string;var estateManager bool
	err:=h.DB.QueryRow(r.Context(),`SELECT s.owner_user_id::text,COALESCE(p.owner_user_id::text,s.owner_user_id::text),s.status,EXISTS(SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$3) FROM imago_spaces s JOIN imago_land_parcels p ON p.space_id=s.id WHERE s.id=$1 AND p.id=$2`,id,parcelID,u.ID).Scan(&regionOwner,&parcelOwner,&status,&estateManager)
	if errors.Is(err,pgx.ErrNoRows)||(err==nil&&status=="deletion_pending"){fail(w,404,"parcel not found");return "",false,false}
	if err!=nil{fail(w,500,"could not load Parcel");return "",false,false}
	regionManager:=u.EffectiveRole=="admin"||regionOwner==u.ID||estateManager
	if !canManageParcel(u,regionOwner,parcelOwner,estateManager){fail(w,404,"parcel not found");return "",false,false}
	return id,regionManager,true
}
func (h *Handler) authorizeManage(w http.ResponseWriter,r *http.Request,u auth.User)(string,bool){
	id:=r.PathValue("id");if !isUUID(id){fail(w,404,"space not found");return "",false}
	var owner,status string;var manager bool
	err:=h.DB.QueryRow(r.Context(),`SELECT s.owner_user_id::text,s.status,EXISTS(SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$2) FROM imago_spaces s WHERE s.id=$1`,id,u.ID).Scan(&owner,&status,&manager)
	if errors.Is(err,pgx.ErrNoRows)||(err==nil&&(status=="deletion_pending"||!canManage(u,owner,manager))){fail(w,404,"space not found");return "",false}
	if err!=nil{fail(w,500,"could not load Space");return "",false}
	return id,true
}

func validateParcelSet(size int,parcels []Parcel)bool{
	if !validRegionSize(size)||len(parcels)==0||len(parcels)>maxParcels{return false}
	for i,p:=range parcels{
		if strings.TrimSpace(p.Name)==""||len([]rune(strings.TrimSpace(p.Name)))>120||len([]rune(p.Owner))>120||p.Price<0||p.AutoReturnMinutes<0||p.AutoReturnMinutes>43200||len(p.MediaURL)>2048||len(p.MusicURL)>2048||!validStreamURL(p.MediaURL)||!validStreamURL(p.MusicURL)||!validBounds(p.Bounds,size){return false}
		for j:=0;j<i;j++{if overlaps(p.Bounds,parcels[j].Bounds){return false}}
	}
	return true
}
func validBounds(b Bounds,size int)bool{
	half:=float64(size)/2
	values:=[]float64{b.MinX,b.MaxX,b.MinZ,b.MaxZ}
	for _,v:=range values{if math.IsNaN(v)||math.IsInf(v,0)||math.Abs(v)>half||math.Abs((v+half)/gridStep-math.Round((v+half)/gridStep))>1e-7{return false}}
	return b.MinX<b.MaxX&&b.MinZ<b.MaxZ
}
func validRegionSize(size int)bool{return size>=16&&size<=4096&&size%gridStep==0}
func validStreamURL(value string)bool{if strings.TrimSpace(value)==""{return true};parsed,err:=url.ParseRequestURI(value);return err==nil&&(parsed.Scheme=="https"||parsed.Scheme=="http")&&parsed.Host!=""}
func overlaps(a,b Bounds)bool{return math.Min(a.MaxX,b.MaxX)-math.Max(a.MinX,b.MinX)>1e-7&&math.Min(a.MaxZ,b.MaxZ)-math.Max(a.MinZ,b.MinZ)>1e-7}
func mergeAdjacent(a,b Parcel)(Parcel,bool){
	if a.Owner!=b.Owner||a.OwnerUserID!=b.OwnerUserID||a.ForSale!=b.ForSale||a.Price!=b.Price||a.AutoReturnMinutes!=b.AutoReturnMinutes||a.MediaURL!=b.MediaURL||a.MusicURL!=b.MusicURL||!reflect.DeepEqual(a.Environment,b.Environment)||!reflect.DeepEqual(a.Flags,b.Flags)||!sameAccessList(a.AccessList,b.AccessList){return Parcel{},false}
	eps:=1e-7
	sameZ:=math.Abs(a.MinZ-b.MinZ)<eps&&math.Abs(a.MaxZ-b.MaxZ)<eps
	sameX:=math.Abs(a.MinX-b.MinX)<eps&&math.Abs(a.MaxX-b.MaxX)<eps
	if sameZ&&(math.Abs(a.MaxX-b.MinX)<eps||math.Abs(b.MaxX-a.MinX)<eps){a.MinX=math.Min(a.MinX,b.MinX);a.MaxX=math.Max(a.MaxX,b.MaxX);return a,true}
	if sameX&&(math.Abs(a.MaxZ-b.MinZ)<eps||math.Abs(b.MaxZ-a.MinZ)<eps){a.MinZ=math.Min(a.MinZ,b.MinZ);a.MaxZ=math.Max(a.MaxZ,b.MaxZ);return a,true}
	return Parcel{},false
}
func sameAccessList(a,b []AccessEntry)bool{
	if len(a)!=len(b){return false}
	type entryValue struct{ accessType,reason string }
	entries:=make(map[string]entryValue,len(a))
	for _,item:=range a{entries[item.UserID]=entryValue{item.AccessType,item.Reason}}
	for _,item:=range b{value,ok:=entries[item.UserID];if !ok||value.accessType!=item.AccessType||value.reason!=item.Reason{return false}}
	return true
}
func canManage(u auth.User,owner string,manager bool)bool{return u.EffectiveRole=="admin"||(owner!=""&&owner==u.ID)||manager}
func canManageParcel(u auth.User,regionOwner,parcelOwner string,estateManager bool)bool{return canManage(u,regionOwner,estateManager)||(parcelOwner!=""&&parcelOwner==u.ID)}
func loadAccessList(ctx context.Context,tx pgx.Tx,parcelID string)([]AccessEntry,error){
	rows,err:=tx.Query(ctx,`SELECT a.user_id::text,COALESCE(u.display_name,''),a.access_type,a.reason,a.created_at FROM imago_land_access_entries a JOIN imago_users u ON u.id=a.user_id WHERE a.parcel_id=$1 ORDER BY a.created_at`,parcelID)
	if err!=nil{return nil,err}
	defer rows.Close()
	out:=make([]AccessEntry,0)
	for rows.Next(){var entry AccessEntry;if err:=rows.Scan(&entry.UserID,&entry.DisplayName,&entry.AccessType,&entry.Reason,&entry.CreatedAt);err!=nil{return nil,err};out=append(out,entry)}
	if err:=rows.Err();err!=nil{return nil,err}
	return out,nil
}
func validParcelEnvironment(raw json.RawMessage) bool {
	if len(raw) == 0 || len(raw) > 64<<10 || !json.Valid(raw) { return false }
	var object map[string]json.RawMessage
	return json.Unmarshal(raw, &object) == nil && object != nil
}
func nullableParcelJSON(raw json.RawMessage) any {
	if len(raw) == 0 { return nil }
	return string(raw)
}
func saveGeometry(r *http.Request,tx pgx.Tx,p Parcel)error{_,err:=tx.Exec(r.Context(),`UPDATE imago_land_parcels SET min_x=$3,max_x=$4,min_z=$5,max_z=$6,updated_at=now() WHERE id=$1 AND space_id=$2`,p.ID,p.SpaceID,p.MinX,p.MaxX,p.MinZ,p.MaxZ);return err}
func currentUser(w http.ResponseWriter,r *http.Request)(auth.User,bool){u,ok:=auth.UserFromContext(r.Context());if !ok{fail(w,401,"authentication required");return u,false};return u,true}
func decode(w http.ResponseWriter,r *http.Request,v any)bool{r.Body=http.MaxBytesReader(w,r.Body,2<<20);d:=json.NewDecoder(r.Body);d.DisallowUnknownFields();if err:=d.Decode(v);err!=nil{fail(w,400,"invalid JSON body");return false};if err:=d.Decode(new(any));!errors.Is(err,io.EOF){fail(w,400,"request must contain one JSON object");return false};return true}
func respond(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_ = json.NewEncoder(w).Encode(v)}
func fail(w http.ResponseWriter,status int,message string){respond(w,status,map[string]string{"error":message})}
func mustJSON(v any)string{b,_:=json.Marshal(v);return string(b)}
func withSuffix(name,suffix string)string{r:=[]rune(name);max:=120-len([]rune(suffix));if len(r)>max{r=r[:max]};return string(r)+suffix}
func isUUID(v string)bool{if len(v)!=36{return false};for i,c:=range v{if i==8||i==13||i==18||i==23{if c!='-'{return false};continue};if !((c>='0'&&c<='9')||(c>='a'&&c<='f')||(c>='A'&&c<='F')){return false}};return true}
func newUUID()(string,error){var b [16]byte;if _,err:=rand.Read(b[:]);err!=nil{return "",err};b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80;h:=hex.EncodeToString(b[:]);return h[:8]+"-"+h[8:12]+"-"+h[12:16]+"-"+h[16:20]+"-"+h[20:],nil}
