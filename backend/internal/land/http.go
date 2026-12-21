package land

import (
	"crypto/rand"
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

type Parcel struct {
	ID string `json:"id"`
	SpaceID string `json:"spaceId"`
	Name string `json:"name"`
	Owner string `json:"owner"`
	Bounds
	ForSale bool `json:"forSale"`
	Price int64 `json:"price"`
	Flags Flags `json:"flags"`
	AutoReturnMinutes int `json:"autoReturnMinutes"`
	MediaURL string `json:"mediaUrl"`
	MusicURL string `json:"musicUrl"`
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
	rows,err:=h.DB.Query(r.Context(),`SELECT id::text,space_id::text,name,owner_label,min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url,created_at,updated_at FROM imago_land_parcels WHERE space_id=$1 ORDER BY created_at,id`,spaceID)
	if err!=nil { fail(w,500,"could not list parcels"); return }
	defer rows.Close()
	for rows.Next() {
		var p Parcel
		var raw []byte
		if err:=rows.Scan(&p.ID,&p.SpaceID,&p.Name,&p.Owner,&p.MinX,&p.MaxX,&p.MinZ,&p.MaxZ,&p.ForSale,&p.Price,&raw,&p.AutoReturnMinutes,&p.MediaURL,&p.MusicURL,&p.CreatedAt,&p.UpdatedAt);err!=nil { fail(w,500,"could not read parcels"); return }
		if err:=json.Unmarshal(raw,&p.Flags);err!=nil { fail(w,500,"stored parcel flags are invalid"); return }
		out.Parcels=append(out.Parcels,p)
	}
	if rows.Err()!=nil { fail(w,500,"could not read parcels"); return }
	respond(w,200,out)
}

func (h *Handler) bootstrap(w http.ResponseWriter,r *http.Request) {
	u,ok:=currentUser(w,r);if !ok{return}
	spaceID,ok:=h.authorizeManage(w,r,u);if !ok{return}
	var in struct { RegionSizeM int `json:"regionSizeM"`; Parcels []Parcel `json:"parcels"` }
	if !decode(w,r,&in){return}
	if !validRegionSize(in.RegionSizeM) || !validateParcelSet(in.RegionSizeM,in.Parcels) { fail(w,400,"parcel geometry must cover the region exactly on a 4m grid without overlaps"); return }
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
		if _,err=tx.Exec(r.Context(),`INSERT INTO imago_land_parcels(id,space_id,name,owner_label,min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,id,spaceID,strings.TrimSpace(p.Name),p.Owner,p.MinX,p.MaxX,p.MinZ,p.MaxZ,p.ForSale,p.Price,mustJSON(p.Flags),p.AutoReturnMinutes,p.MediaURL,p.MusicURL);err!=nil{fail(w,500,"could not save initial parcels");return}
	}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit parcel bootstrap");return}
	h.list(w,r)
}

func (h *Handler) update(w http.ResponseWriter,r *http.Request) {
	u,ok:=currentUser(w,r);if !ok{return}
	spaceID,ok:=h.authorizeManage(w,r,u);if !ok{return}
	parcelID:=r.PathValue("parcelId");if !isUUID(parcelID){fail(w,404,"parcel not found");return}
	var in struct { Name *string `json:"name"`; Owner *string `json:"owner"`; ForSale *bool `json:"forSale"`; Price *int64 `json:"price"`; Flags *Flags `json:"flags"`; AutoReturnMinutes *int `json:"autoReturnMinutes"`; MediaURL *string `json:"mediaUrl"`; MusicURL *string `json:"musicUrl"` }
	if !decode(w,r,&in){return}
	if in.Name==nil&&in.Owner==nil&&in.ForSale==nil&&in.Price==nil&&in.Flags==nil&&in.AutoReturnMinutes==nil&&in.MediaURL==nil&&in.MusicURL==nil{fail(w,400,"no parcel changes supplied");return}
	if in.Name!=nil&&(strings.TrimSpace(*in.Name)==""||len([]rune(strings.TrimSpace(*in.Name)))>120){fail(w,400,"parcel name must contain 1 to 120 characters");return}
	if in.Owner!=nil&&len([]rune(*in.Owner))>120{fail(w,400,"parcel owner label is too long");return}
	if in.Price!=nil&&*in.Price<0{fail(w,400,"parcel price cannot be negative");return}
	if in.AutoReturnMinutes!=nil&&(*in.AutoReturnMinutes<0||*in.AutoReturnMinutes>43200){fail(w,400,"auto-return must be between 0 and 43200 minutes");return}
	if in.MediaURL!=nil&&(len(*in.MediaURL)>2048||!validStreamURL(*in.MediaURL)){fail(w,400,"media URL must be at most 2048 characters and an absolute HTTP(S) URL");return}
	if in.MusicURL!=nil&&(len(*in.MusicURL)>2048||!validStreamURL(*in.MusicURL)){fail(w,400,"music URL must be at most 2048 characters and an absolute HTTP(S) URL");return}
	tx,err:=h.DB.Begin(r.Context());if err!=nil{fail(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
	var p Parcel;var raw []byte
	err=tx.QueryRow(r.Context(),`SELECT id::text,space_id::text,name,owner_label,min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url,created_at,updated_at FROM imago_land_parcels WHERE id=$1 AND space_id=$2 FOR UPDATE`,parcelID,spaceID).Scan(&p.ID,&p.SpaceID,&p.Name,&p.Owner,&p.MinX,&p.MaxX,&p.MinZ,&p.MaxZ,&p.ForSale,&p.Price,&raw,&p.AutoReturnMinutes,&p.MediaURL,&p.MusicURL,&p.CreatedAt,&p.UpdatedAt)
	if errors.Is(err,pgx.ErrNoRows){fail(w,404,"parcel not found");return};if err!=nil{fail(w,500,"could not load parcel");return}
	if err=json.Unmarshal(raw,&p.Flags);err!=nil{fail(w,500,"stored parcel flags are invalid");return}
	if in.Name!=nil{p.Name=strings.TrimSpace(*in.Name)};if in.Owner!=nil{p.Owner=*in.Owner};if in.ForSale!=nil{p.ForSale=*in.ForSale};if in.Price!=nil{p.Price=*in.Price};if in.Flags!=nil{p.Flags=*in.Flags};if in.AutoReturnMinutes!=nil{p.AutoReturnMinutes=*in.AutoReturnMinutes};if in.MediaURL!=nil{p.MediaURL=*in.MediaURL};if in.MusicURL!=nil{p.MusicURL=*in.MusicURL}
	err=tx.QueryRow(r.Context(),`UPDATE imago_land_parcels SET name=$3,owner_label=$4,for_sale=$5,price=$6,flags=$7,auto_return_minutes=$8,media_url=$9,music_url=$10,updated_at=now() WHERE id=$1 AND space_id=$2 RETURNING updated_at`,parcelID,spaceID,p.Name,p.Owner,p.ForSale,p.Price,mustJSON(p.Flags),p.AutoReturnMinutes,p.MediaURL,p.MusicURL).Scan(&p.UpdatedAt)
	if err!=nil{fail(w,500,"could not update parcel");return}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit parcel update");return}
	respond(w,200,p)
}

func (h *Handler) subdivide(w http.ResponseWriter,r *http.Request) {
	u,ok:=currentUser(w,r);if !ok{return}
	spaceID,ok:=h.authorizeManage(w,r,u);if !ok{return}
	parcelID:=r.PathValue("parcelId");if !isUUID(parcelID){fail(w,404,"parcel not found");return}
	tx,err:=h.DB.Begin(r.Context());if err!=nil{fail(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
	if _,err=tx.Exec(r.Context(),`SELECT id FROM imago_spaces WHERE id=$1 FOR UPDATE`,spaceID);err!=nil{fail(w,404,"space not found");return}
	var size int
	if err=tx.QueryRow(r.Context(),`SELECT region_size_m FROM imago_space_land_settings WHERE space_id=$1`,spaceID).Scan(&size);err!=nil{fail(w,409,"parcel land has not been initialized");return}
	var parcelCount int
	if err=tx.QueryRow(r.Context(),`SELECT count(*) FROM imago_land_parcels WHERE space_id=$1`,spaceID).Scan(&parcelCount);err!=nil{fail(w,500,"could not count parcels");return}
	if parcelCount>=maxParcels{fail(w,409,"parcel limit reached");return}
	var p Parcel;var raw []byte
	err=tx.QueryRow(r.Context(),`SELECT id::text,space_id::text,name,owner_label,min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url FROM imago_land_parcels WHERE id=$1 AND space_id=$2 FOR UPDATE`,parcelID,spaceID).Scan(&p.ID,&p.SpaceID,&p.Name,&p.Owner,&p.MinX,&p.MaxX,&p.MinZ,&p.MaxZ,&p.ForSale,&p.Price,&raw,&p.AutoReturnMinutes,&p.MediaURL,&p.MusicURL)
	if errors.Is(err,pgx.ErrNoRows){fail(w,404,"parcel not found");return};if err!=nil{fail(w,500,"could not load parcel");return}
	if err=json.Unmarshal(raw,&p.Flags);err!=nil{fail(w,500,"stored parcel flags are invalid");return}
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
	if _,err=tx.Exec(r.Context(),`INSERT INTO imago_land_parcels(id,space_id,name,owner_label,min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,second.ID,spaceID,second.Name,second.Owner,second.MinX,second.MaxX,second.MinZ,second.MaxZ,second.ForSale,second.Price,mustJSON(second.Flags),second.AutoReturnMinutes,second.MediaURL,second.MusicURL);err!=nil{fail(w,500,"could not create second parcel");return}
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
	if _,err=tx.Exec(r.Context(),`SELECT id FROM imago_spaces WHERE id=$1 FOR UPDATE`,spaceID);err!=nil{fail(w,404,"space not found");return}
	var a,b Parcel;var rawA,rawB []byte
	load:=func(id string,p *Parcel,raw *[]byte)error{return tx.QueryRow(r.Context(),`SELECT id::text,space_id::text,name,owner_label,min_x,max_x,min_z,max_z,for_sale,price,flags,auto_return_minutes,media_url,music_url FROM imago_land_parcels WHERE id=$1 AND space_id=$2 FOR UPDATE`,id,spaceID).Scan(&p.ID,&p.SpaceID,&p.Name,&p.Owner,&p.MinX,&p.MaxX,&p.MinZ,&p.MaxZ,&p.ForSale,&p.Price,raw,&p.AutoReturnMinutes,&p.MediaURL,&p.MusicURL)}
	if err=load(parcelID,&a,&rawA);err!=nil{fail(w,404,"parcel not found");return}
	if err=load(in.OtherParcelID,&b,&rawB);err!=nil{fail(w,404,"adjacent parcel not found");return}
	if json.Unmarshal(rawA,&a.Flags)!=nil||json.Unmarshal(rawB,&b.Flags)!=nil{fail(w,500,"stored parcel flags are invalid");return}
	merged,ok:=mergeAdjacent(a,b);if !ok{fail(w,409,"parcels must share a complete edge and have matching owner, permissions, sale, auto-return and media settings");return}
	err=tx.QueryRow(r.Context(),`UPDATE imago_land_parcels SET name=$3,min_x=$4,max_x=$5,min_z=$6,max_z=$7,updated_at=now() WHERE id=$1 AND space_id=$2 RETURNING updated_at`,a.ID,spaceID,merged.Name,merged.MinX,merged.MaxX,merged.MinZ,merged.MaxZ).Scan(&merged.UpdatedAt)
	if err!=nil{fail(w,500,"could not update joined parcel");return}
	if _,err=tx.Exec(r.Context(),`DELETE FROM imago_land_parcels WHERE id=$1 AND space_id=$2`,b.ID,spaceID);err!=nil{fail(w,500,"could not remove joined parcel");return}
	if err=tx.Commit(r.Context());err!=nil{fail(w,500,"could not commit parcel join");return}
	h.list(w,r)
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
		if strings.TrimSpace(p.Name)==""||len([]rune(strings.TrimSpace(p.Name)))>120||len([]rune(p.Owner))>120||p.Price<0||!validBounds(p.Bounds,size){return false}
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
	if a.Owner!=b.Owner||a.ForSale!=b.ForSale||a.Price!=b.Price||a.AutoReturnMinutes!=b.AutoReturnMinutes||a.MediaURL!=b.MediaURL||a.MusicURL!=b.MusicURL||!reflect.DeepEqual(a.Flags,b.Flags){return Parcel{},false}
	eps:=1e-7
	sameZ:=math.Abs(a.MinZ-b.MinZ)<eps&&math.Abs(a.MaxZ-b.MaxZ)<eps
	sameX:=math.Abs(a.MinX-b.MinX)<eps&&math.Abs(a.MaxX-b.MaxX)<eps
	if sameZ&&(math.Abs(a.MaxX-b.MinX)<eps||math.Abs(b.MaxX-a.MinX)<eps){a.MinX=math.Min(a.MinX,b.MinX);a.MaxX=math.Max(a.MaxX,b.MaxX);return a,true}
	if sameX&&(math.Abs(a.MaxZ-b.MinZ)<eps||math.Abs(b.MaxZ-a.MinZ)<eps){a.MinZ=math.Min(a.MinZ,b.MinZ);a.MaxZ=math.Max(a.MaxZ,b.MaxZ);return a,true}
	return Parcel{},false
}
func canManage(u auth.User,owner string,manager bool)bool{return u.EffectiveRole=="admin"||(owner!=""&&owner==u.ID)||manager}
func saveGeometry(r *http.Request,tx pgx.Tx,p Parcel)error{_,err:=tx.Exec(r.Context(),`UPDATE imago_land_parcels SET min_x=$3,max_x=$4,min_z=$5,max_z=$6,updated_at=now() WHERE id=$1 AND space_id=$2`,p.ID,p.SpaceID,p.MinX,p.MaxX,p.MinZ,p.MaxZ);return err}
func currentUser(w http.ResponseWriter,r *http.Request)(auth.User,bool){u,ok:=auth.UserFromContext(r.Context());if !ok{fail(w,401,"authentication required");return u,false};return u,true}
func decode(w http.ResponseWriter,r *http.Request,v any)bool{r.Body=http.MaxBytesReader(w,r.Body,2<<20);d:=json.NewDecoder(r.Body);d.DisallowUnknownFields();if err:=d.Decode(v);err!=nil{fail(w,400,"invalid JSON body");return false};if err:=d.Decode(new(any));!errors.Is(err,io.EOF){fail(w,400,"request must contain one JSON object");return false};return true}
func respond(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_ = json.NewEncoder(w).Encode(v)}
func fail(w http.ResponseWriter,status int,message string){respond(w,status,map[string]string{"error":message})}
func mustJSON(v any)string{b,_:=json.Marshal(v);return string(b)}
func withSuffix(name,suffix string)string{r:=[]rune(name);max:=120-len([]rune(suffix));if len(r)>max{r=r[:max]};return string(r)+suffix}
func isUUID(v string)bool{if len(v)!=36{return false};for i,c:=range v{if i==8||i==13||i==18||i==23{if c!='-'{return false};continue};if !((c>='0'&&c<='9')||(c>='a'&&c<='f')||(c>='A'&&c<='F')){return false}};return true}
func newUUID()(string,error){var b [16]byte;if _,err:=rand.Read(b[:]);err!=nil{return "",err};b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80;h:=hex.EncodeToString(b[:]);return h[:8]+"-"+h[8:12]+"-"+h[12:16]+"-"+h[16:20]+"-"+h[20:],nil}
