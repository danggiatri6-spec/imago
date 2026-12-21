package inventory

import (
    "crypto/rand"
    "encoding/hex"
    "encoding/json"
    "io"
    "errors"
    "net/http"
    "strings"
    "time"
    "unicode/utf8"

    "github.com/danggiatri6-spec/imago/backend/internal/auth"
    "github.com/jackc/pgx/v5"
    "github.com/jackc/pgx/v5/pgxpool"
)

const maxContentBytes = 256 << 10

type Handler struct { DB *pgxpool.Pool }

type Item struct {
    ID string `json:"id"`
    OwnerUserID string `json:"ownerUserId"`
    ObjectID string `json:"objectId"`
    ItemType string `json:"itemType"`
    ScriptLanguage string `json:"scriptLanguage"`
    Name string `json:"name"`
    Content string `json:"content"`
    AllowCopy bool `json:"allowCopy"`
    AllowModify bool `json:"allowModify"`
    AllowTransfer bool `json:"allowTransfer"`
    CreatedAt time.Time `json:"createdAt"`
    UpdatedAt time.Time `json:"updatedAt"`
}

type updateInput struct {
    Name *string `json:"name"`
    Content *string `json:"content"`
    AllowCopy *bool `json:"allowCopy"`
    AllowModify *bool `json:"allowModify"`
    AllowTransfer *bool `json:"allowTransfer"`
}

func canUpdateItem(item Item, in updateInput) bool {
    if item.AllowModify {
        return true
    }
    // A non-modifiable item cannot be unlocked by changing its own permission bits.
    return in.Name == nil && in.Content == nil && in.AllowCopy == nil &&
        in.AllowModify == nil && in.AllowTransfer == nil
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, authenticated func(http.Handler) http.Handler) {
    mux.Handle("GET /api/inventory", authenticated(http.HandlerFunc(h.list)))
    mux.Handle("POST /api/inventory", authenticated(http.HandlerFunc(h.create)))
    mux.Handle("PATCH /api/inventory/{id}", authenticated(http.HandlerFunc(h.update)))
    mux.Handle("DELETE /api/inventory/{id}", authenticated(http.HandlerFunc(h.remove)))
    mux.Handle("POST /api/inventory/{id}/transfer", authenticated(http.HandlerFunc(h.transfer)))
    mux.Handle("POST /api/inventory/{id}/attach", authenticated(http.HandlerFunc(h.attach)))
}

func inventoryUser(w http.ResponseWriter, r *http.Request) (auth.User, bool) {
    u, ok := auth.UserFromContext(r.Context())
    if !ok { inventoryError(w, 401, "authentication required"); return u, false }
    if !auth.CanWriteAssets(u.EffectiveRole) { inventoryError(w, 403, "Creator or Admin role required"); return u, false }
    return u, true
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
    u, ok := auth.UserFromContext(r.Context())
    if !ok { inventoryError(w,401,"authentication required"); return }
    scope := r.URL.Query().Get("scope")
    objectID := r.URL.Query().Get("objectId")
    rows, err := h.DB.Query(r.Context(), `SELECT id::text,owner_user_id::text,object_id,item_type,script_language,name,content,allow_copy,allow_modify,allow_transfer,created_at,updated_at FROM imago_inventory_items WHERE owner_user_id=$1 AND deleted_at IS NULL AND (($2='account' AND object_id='') OR ($2<>'account' AND ($3='' OR object_id=$3))) ORDER BY updated_at DESC LIMIT 1000`,u.ID,scope,objectID)
    if err != nil { inventoryError(w,500,"could not list inventory"); return }
    defer rows.Close()
    items:=make([]Item,0)
    for rows.Next() { var item Item; if err:=rows.Scan(&item.ID,&item.OwnerUserID,&item.ObjectID,&item.ItemType,&item.ScriptLanguage,&item.Name,&item.Content,&item.AllowCopy,&item.AllowModify,&item.AllowTransfer,&item.CreatedAt,&item.UpdatedAt);err!=nil{inventoryError(w,500,"could not read inventory");return};items=append(items,item) }
    if rows.Err()!=nil { inventoryError(w,500,"could not read inventory");return }
    inventoryJSON(w,200,map[string]any{"items":items})
}

func (h *Handler) create(w http.ResponseWriter,r *http.Request) {
    u,ok:=inventoryUser(w,r);if !ok{return}
    var in struct { ItemType string `json:"itemType"`; ObjectID string `json:"objectId"`; ScriptLanguage string `json:"scriptLanguage"`; Name string `json:"name"`; Content string `json:"content"`; AllowCopy *bool `json:"allowCopy"`; AllowModify *bool `json:"allowModify"`; AllowTransfer *bool `json:"allowTransfer"` }
    if !inventoryDecode(w,r,&in){return}
    if !validType(in.ItemType)||!validScriptLanguage(in.ItemType,in.ScriptLanguage)||!validName(in.Name)||!validObjectID(in.ObjectID)||len(in.Content)>maxContentBytes { inventoryError(w,400,"invalid inventory item type, name, or content size");return }
    var itemCount int
    if err:=h.DB.QueryRow(r.Context(),`SELECT count(*) FROM imago_inventory_items WHERE owner_user_id=$1`,u.ID).Scan(&itemCount); err!=nil { inventoryError(w,500,"could not check inventory quota");return }
    if itemCount>=5000 { inventoryError(w,409,"inventory item quota (5000) reached");return }
    copyAllowed,modifyAllowed,transferAllowed:=true,true,false
    if in.AllowCopy!=nil {copyAllowed=*in.AllowCopy};if in.AllowModify!=nil{modifyAllowed=*in.AllowModify};if in.AllowTransfer!=nil{transferAllowed=*in.AllowTransfer}
    id,err:=newUUID();if err!=nil{inventoryError(w,500,"could not allocate inventory item");return}
    var item Item
    language:=in.ScriptLanguage;if language==""{language="lsl"}
    err=h.DB.QueryRow(r.Context(),`INSERT INTO imago_inventory_items(id,owner_user_id,object_id,item_type,script_language,name,content,allow_copy,allow_modify,allow_transfer) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id::text,owner_user_id::text,object_id,item_type,script_language,name,content,allow_copy,allow_modify,allow_transfer,created_at,updated_at`,id,u.ID,in.ObjectID,in.ItemType,language,strings.TrimSpace(in.Name),in.Content,copyAllowed,modifyAllowed,transferAllowed).Scan(&item.ID,&item.OwnerUserID,&item.ObjectID,&item.ItemType,&item.ScriptLanguage,&item.Name,&item.Content,&item.AllowCopy,&item.AllowModify,&item.AllowTransfer,&item.CreatedAt,&item.UpdatedAt)
    if err!=nil{inventoryError(w,500,"could not create inventory item");return}
    inventoryJSON(w,201,item)
}

func (h *Handler) update(w http.ResponseWriter,r *http.Request) {
    u,ok:=inventoryUser(w,r);if !ok{return}
    id:=r.PathValue("id");if !isUUID(id){inventoryError(w,404,"inventory item not found");return}
    var in updateInput
    if !inventoryDecode(w,r,&in){return}
    if in.Name==nil&&in.Content==nil&&in.AllowCopy==nil&&in.AllowModify==nil&&in.AllowTransfer==nil{inventoryError(w,400,"no inventory changes supplied");return}
    tx,err:=h.DB.Begin(r.Context());if err!=nil{inventoryError(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
    var item Item
    err=tx.QueryRow(r.Context(),`SELECT id::text,owner_user_id::text,object_id,item_type,script_language,name,content,allow_copy,allow_modify,allow_transfer,created_at,updated_at FROM imago_inventory_items WHERE id=$1 AND owner_user_id=$2 FOR UPDATE`,id,u.ID).Scan(&item.ID,&item.OwnerUserID,&item.ObjectID,&item.ItemType,&item.ScriptLanguage,&item.Name,&item.Content,&item.AllowCopy,&item.AllowModify,&item.AllowTransfer,&item.CreatedAt,&item.UpdatedAt)
    if errors.Is(err,pgx.ErrNoRows){inventoryError(w,404,"inventory item not found");return};if err!=nil{inventoryError(w,500,"could not load inventory item");return}
    if !canUpdateItem(item,in){inventoryError(w,403,"item does not allow modification or permission changes");return}
    if in.Name!=nil {if !validName(*in.Name){inventoryError(w,400,"item name must be 1-120 characters");return};item.Name=strings.TrimSpace(*in.Name)}
    if in.Content!=nil {if len(*in.Content)>maxContentBytes{inventoryError(w,413,"inventory content exceeds 256 KB");return};item.Content=*in.Content}
    if in.AllowCopy!=nil{item.AllowCopy=*in.AllowCopy};if in.AllowModify!=nil{item.AllowModify=*in.AllowModify};if in.AllowTransfer!=nil{item.AllowTransfer=*in.AllowTransfer}
    err=tx.QueryRow(r.Context(),`UPDATE imago_inventory_items SET name=$2,content=$3,allow_copy=$4,allow_modify=$5,allow_transfer=$6,updated_at=now() WHERE id=$1 RETURNING updated_at`,id,item.Name,item.Content,item.AllowCopy,item.AllowModify,item.AllowTransfer).Scan(&item.UpdatedAt)
    if err!=nil{inventoryError(w,500,"could not update inventory item");return}
    if err=tx.Commit(r.Context());err!=nil{inventoryError(w,500,"could not save inventory item");return}
    inventoryJSON(w,200,item)
}

func (h *Handler) remove(w http.ResponseWriter,r *http.Request) {
    u,ok:=inventoryUser(w,r);if !ok{return}
    id:=r.PathValue("id");if !isUUID(id){inventoryError(w,404,"inventory item not found");return}
    // Move to Trash instead of permanently deleting; restore/purge are separate operations.
    tag,err:=h.DB.Exec(r.Context(),`UPDATE imago_inventory_items SET deleted_at=now(), folder_id=(SELECT id FROM imago_inventory_folders WHERE owner_user_id=$2 AND folder_key='trash'), updated_at=now() WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL`,id,u.ID)
    if err!=nil{inventoryError(w,500,"could not delete inventory item");return}
    if tag.RowsAffected()==0{inventoryError(w,404,"inventory item not found");return}
    w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) transfer(w http.ResponseWriter,r *http.Request) {
    u,ok:=inventoryUser(w,r);if !ok{return}
    id:=r.PathValue("id");if !isUUID(id){inventoryError(w,404,"inventory item not found");return}
    var in struct { RecipientEmail string `json:"recipientEmail"` }
    if !inventoryDecode(w,r,&in){return}
    recipientEmail:=strings.ToLower(strings.TrimSpace(in.RecipientEmail))
    if recipientEmail==""||len(recipientEmail)>254{inventoryError(w,400,"valid recipientEmail is required");return}
    tx,err:=h.DB.Begin(r.Context());if err!=nil{inventoryError(w,500,"database unavailable");return};defer tx.Rollback(r.Context())
    var item Item
    err=tx.QueryRow(r.Context(),`SELECT id::text,owner_user_id::text,object_id,item_type,script_language,name,content,allow_copy,allow_modify,allow_transfer,created_at,updated_at FROM imago_inventory_items WHERE id=$1 AND owner_user_id=$2 FOR UPDATE`,id,u.ID).Scan(&item.ID,&item.OwnerUserID,&item.ObjectID,&item.ItemType,&item.ScriptLanguage,&item.Name,&item.Content,&item.AllowCopy,&item.AllowModify,&item.AllowTransfer,&item.CreatedAt,&item.UpdatedAt)
    if errors.Is(err,pgx.ErrNoRows){inventoryError(w,404,"inventory item not found");return};if err!=nil{inventoryError(w,500,"could not load inventory item");return}
    if !item.AllowTransfer{inventoryError(w,403,"item does not allow transfer");return}
    var recipientID string
    err=tx.QueryRow(r.Context(),`SELECT id::text FROM imago_users WHERE lower(email)=$1 AND account_status='active'`,recipientEmail).Scan(&recipientID)
    if errors.Is(err,pgx.ErrNoRows){inventoryError(w,400,"transfer could not be completed");return};if err!=nil{inventoryError(w,500,"could not process transfer");return}
    if recipientID==u.ID{inventoryError(w,400,"cannot transfer an item to the same account");return}
    newID,err:=newUUID();if err!=nil{inventoryError(w,500,"could not allocate recipient item");return}
    var result Item
    if item.AllowCopy {
        err=tx.QueryRow(r.Context(),`INSERT INTO imago_inventory_items(id,owner_user_id,object_id,item_type,script_language,name,content,allow_copy,allow_modify,allow_transfer) VALUES($1,$2,'',$3,$4,$5,$6,$7,$8,$9) RETURNING id::text,owner_user_id::text,object_id,item_type,script_language,name,content,allow_copy,allow_modify,allow_transfer,created_at,updated_at`,newID,recipientID,item.ItemType,item.ScriptLanguage,item.Name,item.Content,item.AllowCopy,item.AllowModify,item.AllowTransfer).Scan(&result.ID,&result.OwnerUserID,&result.ObjectID,&result.ItemType,&result.ScriptLanguage,&result.Name,&result.Content,&result.AllowCopy,&result.AllowModify,&result.AllowTransfer,&result.CreatedAt,&result.UpdatedAt)
    } else {
        err=tx.QueryRow(r.Context(),`UPDATE imago_inventory_items SET owner_user_id=$2,object_id='',updated_at=now() WHERE id=$1 RETURNING id::text,owner_user_id::text,object_id,item_type,script_language,name,content,allow_copy,allow_modify,allow_transfer,created_at,updated_at`,id,recipientID).Scan(&result.ID,&result.OwnerUserID,&result.ObjectID,&result.ItemType,&result.ScriptLanguage,&result.Name,&result.Content,&result.AllowCopy,&result.AllowModify,&result.AllowTransfer,&result.CreatedAt,&result.UpdatedAt)
    }
    if err!=nil{inventoryError(w,500,"could not transfer inventory item");return}
    if err=tx.Commit(r.Context());err!=nil{inventoryError(w,500,"could not complete transfer");return}
    // Do not expose recipient's internal account UUID to the sender.
    result.OwnerUserID = ""
    inventoryJSON(w,200,map[string]any{"item":result,"mode":transferMode(item.AllowCopy)})
}

func (h *Handler) attach(w http.ResponseWriter, r *http.Request) {
    u, ok := inventoryUser(w, r)
    if !ok { return }
    id := r.PathValue("id")
    if !isUUID(id) { inventoryError(w, 404, "inventory item not found"); return }
    var in struct { ObjectID string `json:"objectId"` }
    if !inventoryDecode(w, r, &in) { return }
    if in.ObjectID == "" || !validObjectID(in.ObjectID) { inventoryError(w, 400, "valid objectId is required"); return }

    tx, err := h.DB.Begin(r.Context())
    if err != nil { inventoryError(w, 500, "database unavailable"); return }
    defer tx.Rollback(r.Context())

    var item Item
    err = tx.QueryRow(r.Context(), `SELECT id::text,owner_user_id::text,object_id,item_type,script_language,name,content,allow_copy,allow_modify,allow_transfer,created_at,updated_at FROM imago_inventory_items WHERE id=$1 AND owner_user_id=$2 FOR UPDATE`, id, u.ID).Scan(&item.ID, &item.OwnerUserID, &item.ObjectID, &item.ItemType, &item.ScriptLanguage, &item.Name, &item.Content, &item.AllowCopy, &item.AllowModify, &item.AllowTransfer, &item.CreatedAt, &item.UpdatedAt)
    if errors.Is(err, pgx.ErrNoRows) { inventoryError(w, 404, "inventory item not found"); return }
    if err != nil { inventoryError(w, 500, "could not load inventory item"); return }
    if !canAttachToObject(item.ObjectID, in.ObjectID) { inventoryError(w, 409, "inventory item is already attached to another object"); return }
    if !item.AllowModify && item.ObjectID != in.ObjectID { inventoryError(w, 403, "item does not allow modification"); return }
    if item.ObjectID == in.ObjectID {
        inventoryJSON(w, 200, item)
        return
    }

    err = tx.QueryRow(r.Context(), `UPDATE imago_inventory_items SET object_id=$2,updated_at=now() WHERE id=$1 RETURNING object_id,updated_at`, id, in.ObjectID).Scan(&item.ObjectID, &item.UpdatedAt)
    if err != nil { inventoryError(w, 500, "could not attach inventory item"); return }
    if err = tx.Commit(r.Context()); err != nil { inventoryError(w, 500, "could not attach inventory item"); return }
    inventoryJSON(w, 200, item)
}

func canAttachToObject(currentObjectID, requestedObjectID string) bool { return requestedObjectID != "" && validObjectID(requestedObjectID) && (currentObjectID == "" || currentObjectID == requestedObjectID) }
func transferMode(copyAllowed bool) string { if copyAllowed{return "copy"};return "move" }
func validObjectID(v string) bool { return len(v) <= 128 && !strings.ContainsAny(v, "\r\n\x00") }
func validType(v string)bool{return v=="script"||v=="notecard"}
func validScriptLanguage(itemType,language string)bool{if itemType!="script"{return language==""||language=="lsl"};return language==""||language=="lsl"||language=="lua"||language=="mono-csharp"}
func validName(v string)bool{n:=utf8.RuneCountInString(strings.TrimSpace(v));return n>=1&&n<=120}
func isUUID(s string)bool{if len(s)!=36{return false};for i,c:=range s{if i==8||i==13||i==18||i==23{if c!='-'{return false}}else if !((c>='0'&&c<='9')||(c>='a'&&c<='f')||(c>='A'&&c<='F')){return false}};return true}
func newUUID()(string,error){var b [16]byte;if _,err:=rand.Read(b[:]);err!=nil{return "",err};b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80;h:=hex.EncodeToString(b[:]);return h[:8]+"-"+h[8:12]+"-"+h[12:16]+"-"+h[16:20]+"-"+h[20:],nil}
func inventoryDecode(w http.ResponseWriter,r *http.Request,v any)bool{r.Body=http.MaxBytesReader(w,r.Body,maxContentBytes+(16<<10));d:=json.NewDecoder(r.Body);d.DisallowUnknownFields();if err:=d.Decode(v);err!=nil{inventoryError(w,400,"invalid JSON body");return false};if err:=d.Decode(new(any));!errors.Is(err,io.EOF){inventoryError(w,400,"request must contain one JSON object");return false};return true}
func inventoryJSON(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_ = json.NewEncoder(w).Encode(v)}
func inventoryError(w http.ResponseWriter,status int,msg string){inventoryJSON(w,status,map[string]string{"error":msg})}
