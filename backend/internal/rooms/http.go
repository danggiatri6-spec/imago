package rooms

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5/pgxpool"
)

var roomIDPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,80}$`)

type Handler struct { DB *pgxpool.Pool }

type syncRequest struct {
	UserID string `json:"userId"` // accepted for older clients; never trusted
	DisplayName string `json:"displayName"`
	SpaceTier string `json:"spaceTier"`
	PacketBase64 string `json:"packetBase64"`
}

type peer struct {
	UserID string `json:"userId"`
	DisplayName string `json:"displayName"`
	Position [3]float64 `json:"position"`
	Yaw float64 `json:"yaw"`
	AnimState string `json:"animState"`
	SpaceTier string `json:"spaceTier"`
	HasFaceFrame bool `json:"hasFaceFrame"`
	UpdatedAtMS int64 `json:"updatedAtMs"`
}

type snapshot struct {
	RoomID string `json:"roomId"`
	PeerCount int `json:"peerCount"`
	Peers []peer `json:"peers"`
}

var validTiers = map[string]bool{
	"chatroom":true, "room":true, "town":true, "residential":true,
	"private-land":true, "anna":true, "sandbox":true,
}
var animations = []string{"idle","walk","run","jump","swim","sit","emote"}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, require func(http.Handler) http.Handler) {
	mux.Handle("POST /api/v1/rooms/{roomId}/sync", require(http.HandlerFunc(h.sync)))
	mux.Handle("GET /api/v1/rooms/{roomId}/stream", require(http.HandlerFunc(h.stream)))
}

func (h *Handler) sync(w http.ResponseWriter, r *http.Request) {
	roomID := r.PathValue("roomId")
	user, ok := auth.UserFromContext(r.Context())
	if !ok { writeError(w, http.StatusUnauthorized, "authentication required"); return }
	if !roomIDPattern.MatchString(roomID) { writeError(w, http.StatusBadRequest, "invalid room id"); return }
	r.Body = http.MaxBytesReader(w, r.Body, 96<<10)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	var in syncRequest
	if err := dec.Decode(&in); err != nil { writeError(w, 400, "invalid sync payload"); return }
	if len(in.DisplayName) < 1 || len(in.DisplayName) > 80 || !validTiers[in.SpaceTier] {
		writeError(w, 400, "invalid display name or space tier"); return
	}
	packet, err := base64.StdEncoding.DecodeString(in.PacketBase64)
	if err != nil { writeError(w, 400, "invalid packet encoding"); return }
	if err := validatePacket(packet); err != nil { writeError(w, 400, err.Error()); return }
	_, err = h.DB.Exec(r.Context(), `
		INSERT INTO imago_room_presence(room_id,user_id,display_name,space_tier,packet,updated_at)
		VALUES($1,$2,$3,$4,$5,now())
		ON CONFLICT(room_id,user_id) DO UPDATE SET
		 display_name=EXCLUDED.display_name, space_tier=EXCLUDED.space_tier,
		 packet=EXCLUDED.packet, updated_at=now()
	`, roomID, user.ID, in.DisplayName, in.SpaceTier, packet)
	if err != nil { writeError(w, 500, "could not publish room state"); return }
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) stream(w http.ResponseWriter, r *http.Request) {
	roomID := r.PathValue("roomId")
	if !roomIDPattern.MatchString(roomID) { writeError(w, 400, "invalid room id"); return }
	flusher, ok := w.(http.Flusher)
	if !ok { writeError(w, 500, "streaming is not supported"); return }
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("X-Accel-Buffering", "no")
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		snap, err := h.readSnapshot(r, roomID)
		if err != nil { return }
		payload, err := json.Marshal(snap)
		if err != nil { return }
		if _, err = fmt.Fprintf(w, "data: %s\n\n", payload); err != nil { return }
		flusher.Flush()
		select {
		case <-r.Context().Done(): return
		case <-ticker.C:
		}
	}
}

func (h *Handler) readSnapshot(r *http.Request, roomID string) (snapshot, error) {
	rows, err := h.DB.Query(r.Context(), `
		SELECT user_id::text,display_name,space_tier,packet,
		       (extract(epoch FROM updated_at)*1000)::bigint
		FROM imago_room_presence
		WHERE room_id=$1 AND updated_at > now()-interval '15 seconds'
		ORDER BY updated_at DESC LIMIT 100
	`, roomID)
	if err != nil { return snapshot{}, err }
	defer rows.Close()
	out := snapshot{RoomID:roomID, Peers:make([]peer,0,16)}
	for rows.Next() {
		var p peer
		var tier string
		var packet []byte
		if err := rows.Scan(&p.UserID,&p.DisplayName,&tier,&packet,&p.UpdatedAtMS); err != nil { return snapshot{}, err }
		p.SpaceTier = tier
		if err := decodePacket(packet,&p); err != nil { continue }
		out.Peers = append(out.Peers,p)
	}
	if err := rows.Err(); err != nil { return snapshot{}, err }
	out.PeerCount = len(out.Peers)
	return out,nil
}

func validatePacket(packet []byte) error {
	if len(packet) < 10 || len(packet) > 65536 { return errors.New("invalid packet length") }
	if packet[0]&0x7f != 1 { return errors.New("unsupported packet version") }
	if int(packet[9]) >= len(animations) { return errors.New("invalid animation state") }
	if packet[0]&0x80 == 0 && len(packet) != 10 { return errors.New("unexpected packet payload") }
	return nil
}

func decodePacket(packet []byte, p *peer) error {
	if err := validatePacket(packet); err != nil { return err }
	x := int16(uint16(packet[1]) | uint16(packet[2])<<8)
	y := int16(uint16(packet[3]) | uint16(packet[4])<<8)
	z := int16(uint16(packet[5]) | uint16(packet[6])<<8)
	yaw := uint16(packet[7]) | uint16(packet[8])<<8
	p.Position = [3]float64{float64(x)/100,float64(y)/100,float64(z)/100}
	p.Yaw = float64(yaw)/65535*2*3.141592653589793
	p.AnimState = animations[int(packet[9])]
	p.HasFaceFrame = packet[0]&0x80 != 0 && len(packet)>10
	return nil
}

func writeError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type","application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error":message})
}
