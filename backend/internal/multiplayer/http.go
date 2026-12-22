package multiplayer

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	maxRoomNameBytes = 120
	maxPacketBytes   = 2048
	maxChatBytes     = 500
	peerLease        = 20 * time.Second
	maxStreamsPerIdentity = 4
)

var uuidPattern = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

type Handler struct {
	DB *pgxpool.Pool
	// SessionSecret signs anonymous room session tokens; empty generates an
	// ephemeral process key (set IMAGO_ROOM_SESSION_SECRET in production).
	SessionSecret string
	// TrustProxyHeaders enables CF-Connecting-IP / X-Forwarded-For extraction
	// only when the server sits behind a trusted reverse proxy.
	TrustProxyHeaders bool

	identity *identitySigner
	syncLimiter *tokenBucket
	chatLimiter *tokenBucket
	syncIdentityLimiter *keyedLimiter
	chatIdentityLimiter *keyedLimiter
	syncSourceLimiter *keyedLimiter
	chatSourceLimiter *keyedLimiter
	guestSessionLimiter *keyedLimiter
	streamConnsMu sync.Mutex
	streamConns map[string]int
	cleanupMu sync.Mutex
	lastCleanup time.Time
	streamSlots chan struct{}
	snapshotHub *snapshotHub
}

type peer struct {
	UserID string `json:"userId"`
	DisplayName string `json:"displayName"`
	Position [3]float64 `json:"position"`
	Yaw float64 `json:"yaw"`
	AnimState string `json:"animState"`
	SpaceTier string `json:"spaceTier"`
	HasFaceFrame bool `json:"hasFaceFrame"`
	UpdatedAtMs int64 `json:"updatedAtMs"`
}

type message struct {
	ID string `json:"id"`
	UserID string `json:"userId"`
	DisplayName string `json:"displayName"`
	Channel string `json:"channel"`
	Text string `json:"text"`
	CreatedAt string `json:"createdAt"`
}

type snapshot struct {
	RoomID string `json:"roomId"`
	PeerCount int `json:"peerCount"`
	Peers []peer `json:"peers"`
	Messages []message `json:"messages"`
}

type syncInput struct {
	UserID string `json:"userId"`
	DisplayName string `json:"displayName"`
	SpaceTier string `json:"spaceTier"`
	PacketBase64 string `json:"packetBase64"`
}

type chatInput struct {
	UserID string `json:"userId"`
	DisplayName string `json:"displayName"`
	Channel string `json:"channel"`
	Text string `json:"text"`
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	// Bound open SSE connections per API process; edge-level per-IP limits are still required.
	h.identity = newIdentitySigner(h.SessionSecret)
	h.streamSlots = make(chan struct{}, 256)
	h.streamConns = make(map[string]int)
	h.syncLimiter = newTokenBucket(400, 800)
	h.chatLimiter = newTokenBucket(20, 40)
	// Per-identity buckets prevent one guest from exhausting the aggregate pool;
	// per-source buckets bound abusive IPs even when identities are rotated.
	h.syncIdentityLimiter = newKeyedLimiter(8, 16, 8192)
	h.chatIdentityLimiter = newKeyedLimiter(1, 3, 8192)
	h.syncSourceLimiter = newKeyedLimiter(60, 120, 4096)
	h.chatSourceLimiter = newKeyedLimiter(12, 24, 4096)
	h.guestSessionLimiter = newKeyedLimiter(0.5, 8, 4096)
	h.snapshotHub = newSnapshotHub(h.loadSnapshot)
	mux.HandleFunc("POST /api/v1/rooms/guest-session", h.guestSession)
	mux.HandleFunc("GET /api/v1/rooms/{room}/stream", h.stream)
	mux.HandleFunc("POST /api/v1/rooms/{room}/sync", h.sync)
	mux.HandleFunc("POST /api/v1/rooms/{room}/messages", h.postMessage)
}

// guestSession issues a signed room identity for anonymous visitors. Signed-in
// users are bound to their real account UUID instead of a throwaway guest ID.
// Every room read/write endpoint requires the returned token, so user IDs can
// no longer be self-reported or forged to evade chat cooldowns.
func (h *Handler) guestSession(w http.ResponseWriter, r *http.Request) {
	now := time.Now()
	source := clientIP(r, h.TrustProxyHeaders)
	if !h.guestSessionLimiter.allow(source, now) {
		w.Header().Set("Retry-After", "2")
		writeError(w, http.StatusTooManyRequests, "room session request limit exceeded")
		return
	}
	userID := ""
	if u, ok := auth.UserFromContext(r.Context()); ok {
		userID = u.ID
	}
	if userID == "" {
		var err error
		userID, err = newUUID()
		if err != nil {
			writeError(w, 500, "could not create room identity")
			return
		}
	}
	token, expiresAt, err := h.identity.issue(userID, now)
	if err != nil {
		writeError(w, 500, "could not sign room identity")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusCreated, map[string]any{
		"userId": userID,
		"token": token,
		"expiresAt": expiresAt.UTC().Format(time.RFC3339),
	})
}

func (h *Handler) roomRateLimit(w http.ResponseWriter, r *http.Request, identity roomIdentity, global *tokenBucket, perIdentity, perSource *keyedLimiter, kind string) bool {
	now := time.Now()
	source := clientIP(r, h.TrustProxyHeaders)
	if !global.allow(now) || !perIdentity.allow(identity.UserID, now) || !perSource.allow(source, now) {
		w.Header().Set("Retry-After", "1")
		writeError(w, http.StatusTooManyRequests, "room "+kind+" capacity exceeded")
		return false
	}
	return true
}

func (h *Handler) sync(w http.ResponseWriter, r *http.Request) {
	room, ok := roomName(w, r)
	if !ok { return }
	identity, ok := h.authenticateRoomIdentity(w, r)
	if !ok { return }
	if !h.roomRateLimit(w, r, identity, h.syncLimiter, h.syncIdentityLimiter, h.syncSourceLimiter, "sync") { return }
	r.Body = http.MaxBytesReader(w, r.Body, 8<<10)
	var in syncInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil { writeError(w, 400, "invalid sync payload"); return }
	if !validDisplayName(in.DisplayName) || !validSpaceTier(in.SpaceTier) {
		writeError(w, 400, "invalid display name or space tier"); return
	}
	packet, err := base64.StdEncoding.DecodeString(in.PacketBase64)
	if err != nil || len(packet) < 10 || len(packet) > maxPacketBytes {
		writeError(w, 400, "invalid transform packet"); return
	}
	state, err := decodePacket(packet)
	if err != nil { writeError(w, 400, err.Error()); return }
	ctx := r.Context()
	// identity.UserID comes from the signed room session token; in.UserID is ignored.
	_, err = h.DB.Exec(ctx, `
		INSERT INTO imago_room_peers(room_id,user_id,display_name,space_tier,position_x,position_y,position_z,yaw,anim_state,has_face_frame,last_seen_at)
		VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())
		ON CONFLICT(room_id,user_id) DO UPDATE SET
			display_name=EXCLUDED.display_name, space_tier=EXCLUDED.space_tier,
			position_x=EXCLUDED.position_x, position_y=EXCLUDED.position_y,
			position_z=EXCLUDED.position_z, yaw=EXCLUDED.yaw,
			anim_state=EXCLUDED.anim_state, has_face_frame=EXCLUDED.has_face_frame,
			last_seen_at=now()
	`, room, identity.UserID, in.DisplayName, in.SpaceTier, state.position[0], state.position[1], state.position[2], state.yaw, state.anim, state.hasFace)
	if err != nil { writeError(w, 503, "room sync storage unavailable"); return }
	h.cleanupExpiredRows(ctx)
	w.WriteHeader(http.StatusNoContent)
}

// cleanupExpiredRows runs bounded maintenance at most once per API process per minute.
 // It must not execute a DELETE for every 4 Hz avatar heartbeat.
func (h *Handler) cleanupExpiredRows(ctx context.Context) {
	now := time.Now()
	h.cleanupMu.Lock()
	if now.Sub(h.lastCleanup) < time.Minute {
		h.cleanupMu.Unlock()
		return
	}
	h.lastCleanup = now
	h.cleanupMu.Unlock()

	_, _ = h.DB.Exec(ctx, `DELETE FROM imago_room_peers WHERE last_seen_at < now()-interval '2 minutes'`)
	_, _ = h.DB.Exec(ctx, `DELETE FROM imago_room_messages WHERE created_at < now()-interval '7 days'`)
	_, _ = h.DB.Exec(ctx, `DELETE FROM imago_room_chat_rate_limits WHERE last_sent_at < now()-interval '7 days'`)
}

func (h *Handler) acquireStreamSlot(w http.ResponseWriter, userID string) bool {
	h.streamConnsMu.Lock()
	defer h.streamConnsMu.Unlock()
	if h.streamConns[userID] >= maxStreamsPerIdentity {
		w.Header().Set("Retry-After", "5")
		writeError(w, http.StatusTooManyRequests, "room stream limit exceeded for this identity")
		return false
	}
	h.streamConns[userID]++
	return true
}

func (h *Handler) releaseStreamSlot(userID string) {
	h.streamConnsMu.Lock()
	defer h.streamConnsMu.Unlock()
	if h.streamConns[userID] <= 1 {
		delete(h.streamConns, userID)
	} else {
		h.streamConns[userID]--
	}
}

func (h *Handler) stream(w http.ResponseWriter, r *http.Request) {
	room, ok := roomName(w, r)
	if !ok { return }
	identity, ok := h.authenticateRoomIdentity(w, r)
	if !ok { return }
	if !h.acquireStreamSlot(w, identity.UserID) { return }
	defer h.releaseStreamSlot(identity.UserID)
	select {
	case h.streamSlots <- struct{}{}:
		defer func() { <-h.streamSlots }()
	default:
		w.Header().Set("Retry-After", "5")
		writeError(w, http.StatusServiceUnavailable, "room stream capacity reached")
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok { writeError(w, 500, "streaming is not supported"); return }
	snapshots, release, err := h.snapshotHub.subscribe(room)
	if err != nil {
		w.Header().Set("Retry-After", "5")
		writeError(w, http.StatusServiceUnavailable, "room snapshot capacity reached")
		return
	}
	defer release()

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case result := <-snapshots:
			if result.err != nil { return }
			payload, err := json.Marshal(result.snapshot)
			if err != nil { return }
			if err := writeSSEData(w, payload); err != nil { return }
			flusher.Flush()
		case <-heartbeat.C:
			if err := writeSSEKeepalive(w); err != nil { return }
			flusher.Flush()
		}
	}
}

func writeSSEData(w io.Writer, payload []byte) error {
	_, err := fmt.Fprintf(w, "data: %s\n\n", payload)
	return err
}

func writeSSEKeepalive(w io.Writer) error {
	_, err := io.WriteString(w, ": keep-alive\n\n")
	return err
}

func (h *Handler) loadSnapshot(ctx context.Context, room string) (snapshot, error) {
	out := snapshot{RoomID: room, Peers: make([]peer, 0), Messages: make([]message, 0)}
	rows, err := h.DB.Query(ctx, `
		SELECT user_id::text,display_name,position_x,position_y,position_z,yaw,anim_state,space_tier,has_face_frame,
		       (extract(epoch FROM last_seen_at)*1000)::bigint
		FROM imago_room_peers
		WHERE room_id=$1 AND last_seen_at > now()-($2::interval)
		ORDER BY last_seen_at DESC LIMIT 128
	`, room, peerLease.String())
	if err != nil { return out, err }
	defer rows.Close()
	for rows.Next() {
		var p peer
		if err := rows.Scan(&p.UserID,&p.DisplayName,&p.Position[0],&p.Position[1],&p.Position[2],&p.Yaw,&p.AnimState,&p.SpaceTier,&p.HasFaceFrame,&p.UpdatedAtMs); err != nil { return out, err }
		out.Peers = append(out.Peers,p)
	}
	if err := rows.Err(); err != nil { return out, err }
	out.PeerCount = len(out.Peers)
	msgRows, err := h.DB.Query(ctx, `
		SELECT id::text,user_id::text,display_name,channel,body,created_at
		FROM (SELECT id,user_id,display_name,channel,body,created_at
		      FROM imago_room_messages WHERE room_id=$1
		      ORDER BY created_at DESC LIMIT 30) recent
		ORDER BY created_at ASC
	`, room)
	if err != nil { return out, err }
	defer msgRows.Close()
	for msgRows.Next() {
		var m message
		var created time.Time
		if err := msgRows.Scan(&m.ID,&m.UserID,&m.DisplayName,&m.Channel,&m.Text,&created); err != nil { return out, err }
		m.CreatedAt = created.UTC().Format(time.RFC3339Nano)
		out.Messages = append(out.Messages,m)
	}
	if err := msgRows.Err(); err != nil { return out, err }
	return out,nil
}

func (h *Handler) postMessage(w http.ResponseWriter, r *http.Request) {
	room, ok := roomName(w, r)
	if !ok { return }
	identity, ok := h.authenticateRoomIdentity(w, r)
	if !ok { return }
	if !h.roomRateLimit(w, r, identity, h.chatLimiter, h.chatIdentityLimiter, h.chatSourceLimiter, "chat") { return }
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	var in chatInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil { writeError(w,400,"invalid chat payload"); return }
	in.Text = strings.TrimSpace(in.Text)
	if !validDisplayName(in.DisplayName) || !utf8.ValidString(in.Text) || len([]byte(in.Text)) == 0 || len([]byte(in.Text)) > maxChatBytes {
		writeError(w,400,"invalid display name or message"); return
	}
	if in.Channel == "" { in.Channel = "local" }
	if in.Channel != "local" && in.Channel != "group" { writeError(w,400,"invalid chat channel"); return }
	// Atomically claim the per-room cooldown for the server-verified identity.
	// A read-then-insert check races when two messages arrive concurrently.
	rateTag, err := h.DB.Exec(r.Context(), `
		INSERT INTO imago_room_chat_rate_limits(room_id,user_id,last_sent_at)
		VALUES($1,$2,now())
		ON CONFLICT(room_id,user_id) DO UPDATE
		SET last_sent_at=EXCLUDED.last_sent_at
		WHERE imago_room_chat_rate_limits.last_sent_at < now()-interval '700 milliseconds'
	`, room, identity.UserID)
	if err != nil {
		writeError(w,503,"chat storage unavailable"); return
	}
	if rateTag.RowsAffected() == 0 {
		writeError(w,429,"chat rate limit exceeded"); return
	}
	id, err := newUUID()
	if err != nil { writeError(w,500,"could not create message id"); return }
	var created time.Time
	err = h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_room_messages(id,room_id,user_id,display_name,channel,body)
		VALUES($1,$2,$3,$4,$5,$6) RETURNING created_at
	`,id,room,identity.UserID,in.DisplayName,in.Channel,in.Text).Scan(&created)
	if err != nil { writeError(w,503,"chat storage unavailable"); return }
	writeJSON(w,201,message{ID:id,UserID:identity.UserID,DisplayName:in.DisplayName,Channel:in.Channel,Text:in.Text,CreatedAt:created.UTC().Format(time.RFC3339Nano)})
}

type decodedState struct { position [3]float64; yaw float64; anim string; hasFace bool }

func decodePacket(packet []byte) (decodedState,error) {
	if len(packet)<10 || packet[0]&0x7f != 1 { return decodedState{},errors.New("unsupported transform packet version") }
	animNames:=[]string{"idle","walk","run","jump","swim","sit","emote"}
	animIndex:=int(packet[9])
	if animIndex>=len(animNames) { return decodedState{},errors.New("invalid animation state") }
	var out decodedState
	for i,offset:=range []int{1,3,5} {
		v:=int16(binary.LittleEndian.Uint16(packet[offset:offset+2]))
		out.position[i]=float64(v)/100
		if math.Abs(out.position[i])>30000 { return decodedState{},errors.New("transform is outside supported bounds") }
	}
	yaw:=binary.LittleEndian.Uint16(packet[7:9])
	out.yaw=float64(yaw)/65535*(math.Pi*2)
	out.anim=animNames[animIndex]
	out.hasFace=packet[0]&0x80 != 0 && len(packet)>10
	return out,nil
}

func roomName(w http.ResponseWriter,r *http.Request)(string,bool) {
	room:=strings.TrimSpace(r.PathValue("room"))
	if room=="" || len([]byte(room))>maxRoomNameBytes || !utf8.ValidString(room) {
		writeError(w,400,"invalid room name"); return "",false
	}
	for _,ch:=range room { if ch<0x20 || ch==0x7f { writeError(w,400,"invalid room name"); return "",false } }
	return room,true
}
func validGuest(id string) bool { return uuidPattern.MatchString(id) }
func validDisplayName(name string) bool { n:=utf8.RuneCountInString(strings.TrimSpace(name)); return n>=1 && n<=80 }
func validSpaceTier(tier string) bool {
	switch tier { case "chatroom","room","town","residential","private-land","anna","sandbox": return true }
	return false
}
func writeError(w http.ResponseWriter, status int, message string) {
	writeJSONStatus(w, status, map[string]string{"error": message})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	writeJSONStatus(w, status, value)
}

func writeJSONStatus(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func newUUID()(string,error) {
	b:=make([]byte,16)
	if _,err:=rand.Read(b);err!=nil{return "",err}
	b[6]=(b[6]&0x0f)|0x40; b[8]=(b[8]&0x3f)|0x80
	h:=fmt.Sprintf("%x",b)
	return h[:8]+"-"+h[8:12]+"-"+h[12:16]+"-"+h[16:20]+"-"+h[20:],nil
}
