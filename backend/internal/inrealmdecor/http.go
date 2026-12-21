package inrealmdecor

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/danggiatri6-spec/imago/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	maxOwnedItemsPerUser   = 5000
	maxInstancesPerParcel  = 2000
	slSigMaxClockSkewSec   = 300
)

type Handler struct {
	DB *pgxpool.Pool
	// ViewerSharedSecret enables HMAC-SHA256 verification for unregistered
	// InRealm SL Viewer requests (headers: X-InRealm-SL-Avatar-UUID,
	// X-InRealm-SL-Username, X-InRealm-SL-Timestamp, X-InRealm-SL-Signature).
	// AllowUnverifiedSLHeaders must be explicitly enabled for local dev only;
	// in production, requests with X-InRealm-SL-Avatar-UUID fail closed when
	// ViewerSharedSecret is empty.
	ViewerSharedSecret       string
	AllowUnverifiedSLHeaders bool
}

type actorIdentity struct {
	UserID       string
	Role         string
	SLAvatarUUID string
	SLUsername   string
	SLVerified   bool
}

type OwnedItem struct {
	ID            string    `json:"id"`
	OwnerUserID   string    `json:"ownerUserId,omitempty"`
	SLAvatarUUID  string    `json:"slAvatarUuid,omitempty"`
	SLUsername    string    `json:"slUsername,omitempty"`
	AssetID       string    `json:"assetId"`
	AssetURL      string    `json:"assetUrl"`
	AssetSHA256   string    `json:"assetSha256,omitempty"`
	ThumbnailURL  string    `json:"thumbnailUrl,omitempty"`
	Name          string    `json:"name"`
	Category      string    `json:"category"`
	AllowCopy     bool      `json:"allowCopy"`
	AllowModify   bool      `json:"allowModify"`
	AllowTransfer bool      `json:"allowTransfer"`
	DeployedCount int       `json:"deployedCount"`
	CreatedAt     time.Time `json:"createdAt"`
}

type ParcelInstance struct {
	ID                string     `json:"id"`
	ParcelUUID        string     `json:"parcelUuid"`
	RegionName        string     `json:"regionName"`
	OwnedItemID       string     `json:"ownedItemId"`
	OwnerUserID       string     `json:"ownerUserId,omitempty"`
	OwnerSLAvatarUUID string     `json:"ownerSlAvatarUuid,omitempty"`
	ItemName          string     `json:"itemName"`
	Category          string     `json:"category"`
	AssetID           string     `json:"assetId"`
	AssetURL          string     `json:"assetUrl"`
	AssetSHA256       string     `json:"assetSha256,omitempty"`
	AllowCopy         bool       `json:"allowCopy"`
	Position          [3]float64 `json:"position"`
	Rotation          [4]float64 `json:"rotation"`
	Scale             [3]float64 `json:"scale"`
	Revision          int64      `json:"revision"`
	SiblingIndex      int        `json:"siblingIndex"`
	SiblingTotal      int        `json:"siblingTotal"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt"`
}

var validCategories = map[string]bool{
	"decor": true, "foliage": true, "furniture": true, "structure": true, "lighting": true,
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux, optionalAuth func(http.Handler) http.Handler) {
	// Zero-registration checkout by SL Username and/or SL Avatar UUID
	mux.Handle("POST /api/v1/inrealm/guest-purchase", optionalAuth(http.HandlerFunc(h.guestPurchase)))
	// Claim web purchases bought with SL Username onto verified SL Avatar UUID
	mux.Handle("POST /api/v1/inrealm/sl-claim", optionalAuth(http.HandlerFunc(h.claimBySLName)))

	// Works for both registered Imago users AND unregistered InRealm SL Viewer players
	mux.Handle("GET /api/v1/inrealm/inventory", optionalAuth(http.HandlerFunc(h.listInventory)))
	mux.Handle("POST /api/v1/inrealm/inventory", optionalAuth(http.HandlerFunc(h.grantOwnedItem)))
	mux.Handle("GET /api/v1/inrealm/parcels/{parcelUuid}/instances", optionalAuth(http.HandlerFunc(h.listParcelInstances)))
	mux.Handle("POST /api/v1/inrealm/parcels/{parcelUuid}/instances", optionalAuth(http.HandlerFunc(h.rezInstance)))
	mux.Handle("POST /api/v1/inrealm/parcels/{parcelUuid}/instances/{instanceId}/copy", optionalAuth(http.HandlerFunc(h.copyInstance)))
	mux.Handle("PATCH /api/v1/inrealm/parcels/{parcelUuid}/instances/{instanceId}", optionalAuth(http.HandlerFunc(h.updateInstance)))
	mux.Handle("DELETE /api/v1/inrealm/parcels/{parcelUuid}/instances/{instanceId}", optionalAuth(http.HandlerFunc(h.removeInstance)))
	mux.Handle("DELETE /api/v1/inrealm/parcels/{parcelUuid}/instances", optionalAuth(http.HandlerFunc(h.removeSameItemInstances)))
}

func normalizeSLUsername(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" {
		return ""
	}
	parts := strings.Fields(s)
	if len(parts) >= 2 {
		return parts[0] + "." + parts[1]
	}
	s = parts[0]
	if !strings.Contains(s, ".") {
		return s + ".resident"
	}
	return s
}

func (h *Handler) resolveActor(r *http.Request) (actorIdentity, bool) {
	var a actorIdentity
	if u, ok := auth.UserFromContext(r.Context()); ok && u.ID != "" {
		a.UserID = u.ID
		a.Role = u.EffectiveRole
	}
	avUUID := strings.ToLower(strings.TrimSpace(r.Header.Get("X-InRealm-SL-Avatar-UUID")))
	slName := normalizeSLUsername(r.Header.Get("X-InRealm-SL-Username"))
	if avUUID != "" {
		if !isUUID(avUUID) {
			return actorIdentity{}, false
		}
		if h.ViewerSharedSecret != "" {
			if !h.verifySLSignature(r, avUUID, slName) {
				return actorIdentity{}, false
			}
			a.SLVerified = true
		} else if !h.AllowUnverifiedSLHeaders {
			// Fail closed: never trust raw SL identity headers without a secret unless explicitly opted in.
			return actorIdentity{}, false
		}
		a.SLAvatarUUID = avUUID
		a.SLUsername = slName
	}
	if a.UserID == "" && a.SLAvatarUUID == "" {
		return actorIdentity{}, false
	}
	return a, true
}

func (h *Handler) verifySLSignature(r *http.Request, avUUID, slName string) bool {
	tsStr := strings.TrimSpace(r.Header.Get("X-InRealm-SL-Timestamp"))
	sigHex := strings.ToLower(strings.TrimSpace(r.Header.Get("X-InRealm-SL-Signature")))
	ts, err := strconv.ParseInt(tsStr, 10, 64)
	if err != nil || sigHex == "" {
		return false
	}
	diff := time.Now().Unix() - ts
	if diff < -slSigMaxClockSkewSec || diff > slSigMaxClockSkewSec {
		return false
	}
	var bodyBytes []byte
	if r.Body != nil {
		b, err := io.ReadAll(io.LimitReader(r.Body, 16<<10))
		if err != nil {
			return false
		}
		bodyBytes = b
		r.Body = io.NopCloser(bytes.NewReader(bodyBytes))
	}
	bodySum := sha256.Sum256(bodyBytes)
	payload := r.Method + "|" + r.URL.Path + "|" + hex.EncodeToString(bodySum[:]) + "|" + avUUID + "|" + slName + "|" + tsStr
	mac := hmac.New(sha256.New, []byte(h.ViewerSharedSecret))
	mac.Write([]byte(payload))
	expected := hex.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(sigHex), []byte(expected))
}

func isSafeHTTPSURL(raw string, allowEmpty bool) bool {
	s := strings.TrimSpace(raw)
	if s == "" {
		return allowEmpty
	}
	if len(s) > 1024 {
		return false
	}
	parsed, err := url.Parse(s)
	return err == nil && parsed.Scheme == "https" && parsed.Hostname() != "" && parsed.User == nil
}

func escapeLikePattern(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(s)
}

func (h *Handler) autoClaimPendingBySLName(ctx context.Context, a actorIdentity) int64 {
	if a.SLAvatarUUID == "" || a.SLUsername == "" {
		return 0
	}
	tag, err := h.DB.Exec(ctx, `
		UPDATE imago_inrealm_owned_items
		SET sl_avatar_uuid = $1
		WHERE sl_avatar_uuid = '' AND sl_username = $2
	`, a.SLAvatarUUID, a.SLUsername)
	if err != nil {
		return 0
	}
	return tag.RowsAffected()
}

func nullableUUIDParam(id string) any {
	if id == "" {
		return nil
	}
	return id
}

// guestPurchase allows a verified InRealm SL Viewer request or Admin checkout
// flow to deliver a 0-LI Imago item without requiring an Imago account.
// canManuallyGrantOwnedItem is deliberately Admin-only. Viewer identity
// signatures authenticate a caller but do not prove ownership of an asset or
// payment/checkout entitlement. Creator and SL self-service grants must use a
// server-owned catalog and verified receipt flow, which is not implemented yet.
func canManuallyGrantOwnedItem(actor actorIdentity) bool {
	return actor.Role == "admin"
}

func (h *Handler) guestPurchase(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok {
		fail(w, 401, "verified InRealm SL signature or Admin role is required")
		return
	}
	// A signed identity is not a purchase receipt. Until a server-owned catalog
	// and verified checkout entitlement exist, only Admin may manually mint an
	// owned item. Never trust client-supplied asset metadata as proof of purchase.
	if !canManuallyGrantOwnedItem(actor) {
		fail(w, http.StatusServiceUnavailable, "catalog-backed guest checkout is not configured; no inventory item was granted")
		return
	}
	var in struct {
		SLAvatarUUID  string `json:"slAvatarUuid"`
		SLUsername    string `json:"slUsername"`
		AssetID       string `json:"assetId"`
		AssetURL      string `json:"assetUrl"`
		AssetSHA256   string `json:"assetSha256"`
		ThumbnailURL  string `json:"thumbnailUrl"`
		Name          string `json:"name"`
		Category      string `json:"category"`
		AllowCopy     *bool  `json:"allowCopy"`
		AllowModify   *bool  `json:"allowModify"`
		AllowTransfer *bool  `json:"allowTransfer"`
	}
	if !decode(w, r, &in) { return }

	avUUID := strings.ToLower(strings.TrimSpace(in.SLAvatarUUID))
	slName := normalizeSLUsername(in.SLUsername)
	if avUUID != "" && !isUUID(avUUID) {
		fail(w, 400, "invalid slAvatarUuid format")
		return
	}
	if avUUID == "" && slName == "" {
		fail(w, 400, "slUsername or slAvatarUuid is required for guest purchase")
		return
	}
	if actor.Role != "admin" {
		if avUUID != "" && avUUID != actor.SLAvatarUUID {
			fail(w, 403, "cannot purchase on behalf of another SL avatar")
			return
		}
		if avUUID == "" {
			avUUID = actor.SLAvatarUUID
		}
	}

	name := strings.TrimSpace(in.Name)
	assetID := strings.TrimSpace(in.AssetID)
	assetURL := strings.TrimSpace(in.AssetURL)
	thumbnailURL := strings.TrimSpace(in.ThumbnailURL)
	category := strings.ToLower(strings.TrimSpace(in.Category))
	if category == "" { category = "decor" }
	if utf8.RuneCountInString(name) < 1 || utf8.RuneCountInString(name) > 120 ||
		assetID == "" || len(assetID) > 128 || !isSafeHTTPSURL(assetURL, false) ||
		!isSafeHTTPSURL(thumbnailURL, true) || !validCategories[category] {
		fail(w, 400, "valid name, assetId, HTTPS assetUrl/thumbnailUrl and category are required")
		return
	}

	var count int
	if err := h.DB.QueryRow(r.Context(), `
		SELECT count(*) FROM imago_inrealm_owned_items
		WHERE ($1::uuid IS NOT NULL AND owner_user_id=$1::uuid)
		   OR ($2 <> '' AND sl_avatar_uuid=$2)
	`, nullableUUIDParam(actor.UserID), avUUID).Scan(&count); err != nil {
		fail(w, 500, "could not check inventory quota"); return
	}
	if count >= maxOwnedItemsPerUser { fail(w, 409, "InRealm inventory quota reached"); return }

	allowCopy, allowModify, allowTransfer := true, true, false
	if in.AllowCopy != nil { allowCopy = *in.AllowCopy }
	if in.AllowModify != nil { allowModify = *in.AllowModify }
	if in.AllowTransfer != nil { allowTransfer = *in.AllowTransfer }

	id, err := newUUID()
	if err != nil { fail(w, 500, "could not allocate owned item"); return }

	var out OwnedItem
	err = h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_inrealm_owned_items(
			id, owner_user_id, sl_avatar_uuid, sl_username, asset_id, asset_url, asset_sha256, thumbnail_url,
			name, category, allow_copy, allow_modify, allow_transfer
		)
		VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
		RETURNING id::text, COALESCE(owner_user_id::text, ''), sl_avatar_uuid, sl_username,
		          asset_id, asset_url, asset_sha256, thumbnail_url, name, category,
		          allow_copy, allow_modify, allow_transfer, created_at
	`, id, nullableUUIDParam(actor.UserID), avUUID, slName, assetID, assetURL,
		strings.TrimSpace(in.AssetSHA256), thumbnailURL,
		name, category, allowCopy, allowModify, allowTransfer).Scan(
		&out.ID, &out.OwnerUserID, &out.SLAvatarUUID, &out.SLUsername,
		&out.AssetID, &out.AssetURL, &out.AssetSHA256, &out.ThumbnailURL,
		&out.Name, &out.Category, &out.AllowCopy, &out.AllowModify, &out.AllowTransfer, &out.CreatedAt,
	)
	if err != nil { fail(w, 500, "could not save guest purchase"); return }
	respond(w, http.StatusCreated, out)
}

// claimBySLName binds pending web purchases made with slUsername to the
// verified SL Avatar UUID sent by InRealm SL Viewer.
func (h *Handler) claimBySLName(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok || actor.SLAvatarUUID == "" || actor.SLUsername == "" {
		fail(w, 401, "verified X-InRealm-SL-Avatar-UUID and X-InRealm-SL-Username headers are required")
		return
	}
	claimed := h.autoClaimPendingBySLName(r.Context(), actor)
	respond(w, 200, map[string]any{
		"claimed":      claimed,
		"slAvatarUuid": actor.SLAvatarUUID,
		"slUsername":   actor.SLUsername,
	})
}

func (h *Handler) listInventory(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok { fail(w, 401, "Imago session or X-InRealm-SL-Avatar-UUID is required"); return }
	_ = h.autoClaimPendingBySLName(r.Context(), actor)

	category := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("category")))
	q := escapeLikePattern(strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q"))))

	rows, err := h.DB.Query(r.Context(), `
		SELECT o.id::text, COALESCE(o.owner_user_id::text, ''), o.sl_avatar_uuid, o.sl_username,
		       o.asset_id, o.asset_url, o.asset_sha256, o.thumbnail_url, o.name, o.category,
		       o.allow_copy, o.allow_modify, o.allow_transfer,
		       (SELECT count(*) FROM imago_inrealm_parcel_instances i WHERE i.owned_item_id = o.id)::int,
		       o.created_at
		FROM imago_inrealm_owned_items o
		WHERE (($1::uuid IS NOT NULL AND o.owner_user_id = $1::uuid)
		    OR ($2 <> '' AND o.sl_avatar_uuid = $2))
		  AND ($3 = '' OR o.category = $3)
		  AND ($4 = '' OR lower(o.name) LIKE '%' || $4 || '%' ESCAPE '\')
		ORDER BY o.created_at DESC
		LIMIT 500
	`, nullableUUIDParam(actor.UserID), actor.SLAvatarUUID, category, q)
	if err != nil { fail(w, 500, "could not list InRealm inventory"); return }
	defer rows.Close()

	items := make([]OwnedItem, 0)
	for rows.Next() {
		var it OwnedItem
		if err := rows.Scan(
			&it.ID, &it.OwnerUserID, &it.SLAvatarUUID, &it.SLUsername,
			&it.AssetID, &it.AssetURL, &it.AssetSHA256, &it.ThumbnailURL, &it.Name, &it.Category,
			&it.AllowCopy, &it.AllowModify, &it.AllowTransfer, &it.DeployedCount, &it.CreatedAt,
		); err != nil {
			fail(w, 500, "could not read InRealm inventory")
			return
		}
		items = append(items, it)
	}
	if rows.Err() != nil { fail(w, 500, "could not read InRealm inventory"); return }
	respond(w, 200, map[string]any{"items": items})
}

func (h *Handler) grantOwnedItem(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok { fail(w, 401, "Imago session or X-InRealm-SL-Avatar-UUID is required"); return }
	if !canManuallyGrantOwnedItem(actor) {
		fail(w, http.StatusForbidden, "Admin role required for manual inventory grants")
		return
	}
	var in struct {
		SLAvatarUUID  string `json:"slAvatarUuid"`
		SLUsername    string `json:"slUsername"`
		AssetID       string `json:"assetId"`
		AssetURL      string `json:"assetUrl"`
		AssetSHA256   string `json:"assetSha256"`
		ThumbnailURL  string `json:"thumbnailUrl"`
		Name          string `json:"name"`
		Category      string `json:"category"`
		AllowCopy     *bool  `json:"allowCopy"`
		AllowModify   *bool  `json:"allowModify"`
		AllowTransfer *bool  `json:"allowTransfer"`
	}
	if !decode(w, r, &in) { return }
	name := strings.TrimSpace(in.Name)
	assetID := strings.TrimSpace(in.AssetID)
	assetURL := strings.TrimSpace(in.AssetURL)
	thumbnailURL := strings.TrimSpace(in.ThumbnailURL)
	category := strings.ToLower(strings.TrimSpace(in.Category))
	if category == "" { category = "decor" }
	if utf8.RuneCountInString(name) < 1 || utf8.RuneCountInString(name) > 120 ||
		assetID == "" || len(assetID) > 128 || !isSafeHTTPSURL(assetURL, false) ||
		!isSafeHTTPSURL(thumbnailURL, true) || !validCategories[category] {
		fail(w, 400, "valid name, assetId, HTTPS assetUrl/thumbnailUrl and category are required")
		return
	}

	avUUID := strings.ToLower(strings.TrimSpace(in.SLAvatarUUID))
	slName := normalizeSLUsername(in.SLUsername)
	if actor.Role != "admin" {
		if avUUID != "" && avUUID != actor.SLAvatarUUID {
			fail(w, 403, "cannot grant items to another SL avatar")
			return
		}
		avUUID = actor.SLAvatarUUID
		slName = actor.SLUsername
	} else {
		if avUUID == "" { avUUID = actor.SLAvatarUUID }
		if slName == "" { slName = actor.SLUsername }
	}

	var count int
	if err := h.DB.QueryRow(r.Context(), `
		SELECT count(*) FROM imago_inrealm_owned_items
		WHERE ($1::uuid IS NOT NULL AND owner_user_id=$1::uuid)
		   OR ($2 <> '' AND sl_avatar_uuid=$2)
	`, nullableUUIDParam(actor.UserID), avUUID).Scan(&count); err != nil {
		fail(w, 500, "could not check inventory quota"); return
	}
	if count >= maxOwnedItemsPerUser { fail(w, 409, "InRealm inventory quota reached"); return }

	allowCopy, allowModify, allowTransfer := true, true, false
	if in.AllowCopy != nil { allowCopy = *in.AllowCopy }
	if in.AllowModify != nil { allowModify = *in.AllowModify }
	if in.AllowTransfer != nil { allowTransfer = *in.AllowTransfer }

	id, err := newUUID()
	if err != nil { fail(w, 500, "could not allocate owned item"); return }

	var out OwnedItem
	err = h.DB.QueryRow(r.Context(), `
		INSERT INTO imago_inrealm_owned_items(
			id, owner_user_id, sl_avatar_uuid, sl_username, asset_id, asset_url, asset_sha256, thumbnail_url,
			name, category, allow_copy, allow_modify, allow_transfer
		)
		VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
		RETURNING id::text, COALESCE(owner_user_id::text, ''), sl_avatar_uuid, sl_username,
		          asset_id, asset_url, asset_sha256, thumbnail_url, name, category,
		          allow_copy, allow_modify, allow_transfer, created_at
	`, id, nullableUUIDParam(actor.UserID), avUUID, slName, assetID, assetURL,
		strings.TrimSpace(in.AssetSHA256), thumbnailURL,
		name, category, allowCopy, allowModify, allowTransfer).Scan(
		&out.ID, &out.OwnerUserID, &out.SLAvatarUUID, &out.SLUsername,
		&out.AssetID, &out.AssetURL, &out.AssetSHA256, &out.ThumbnailURL,
		&out.Name, &out.Category, &out.AllowCopy, &out.AllowModify, &out.AllowTransfer, &out.CreatedAt,
	)
	if err != nil { fail(w, 500, "could not save owned item"); return }
	respond(w, http.StatusCreated, out)
}


// canReadParcelInstances treats the parcel UUID as an identifier, never as a
// bearer token. Public visitors need a published Space and publicEntry=true;
// private access lists fail closed for SL guests whose Imago account cannot
// be mapped to an entry.
func canReadParcelInstances(actor actorIdentity, regionOwner, parcelOwner string, estateManager, spacePublished, publicEntry, hasAllowEntries, isAllowed, hasBanEntries, isBanned bool) bool {
	privileged := actor.Role == "admin" ||
		(actor.UserID != "" && (actor.UserID == regionOwner || actor.UserID == parcelOwner)) ||
		estateManager
	if privileged { return true }
	if !spacePublished || !publicEntry || isBanned || (hasBanEntries && actor.UserID == "") { return false }
	if hasAllowEntries && (actor.UserID == "" || !isAllowed) { return false }
	return true
}

func (h *Handler) listParcelInstances(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok { fail(w, 401, "Imago session or X-InRealm-SL-Avatar-UUID is required"); return }
	parcelUUID := strings.TrimSpace(r.PathValue("parcelUuid"))
	if !isUUID(parcelUUID) { fail(w, 400, "valid parcelUuid is required"); return }
	filterOwnedID := strings.TrimSpace(r.URL.Query().Get("ownedItemId"))
	if filterOwnedID != "" && !isUUID(filterOwnedID) { fail(w, 400, "invalid ownedItemId filter"); return }

	// A parcel UUID is not a read capability. Check the parent Space visibility,
	// publicEntry flag, and account access lists before returning asset URLs.
	var spaceStatus, regionOwner, parcelOwner string
	var rawParcelFlags []byte
	var estateManager, hasAllowEntries, isAllowed, hasBanEntries, isBanned bool
	err := h.DB.QueryRow(r.Context(), `
		SELECT s.status, s.owner_user_id::text,
		       COALESCE(p.owner_user_id::text, s.owner_user_id::text), p.flags,
		       EXISTS(SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$2::uuid),
		       EXISTS(SELECT 1 FROM imago_land_access_entries a WHERE a.parcel_id=p.id AND a.access_type='allow'),
		       EXISTS(SELECT 1 FROM imago_land_access_entries a WHERE a.parcel_id=p.id AND a.user_id=$2::uuid AND a.access_type='allow'),
		       EXISTS(SELECT 1 FROM imago_land_access_entries a WHERE a.parcel_id=p.id AND a.access_type='ban'),
		       EXISTS(SELECT 1 FROM imago_land_access_entries a WHERE a.parcel_id=p.id AND a.user_id=$2::uuid AND a.access_type='ban')
		FROM imago_land_parcels p
		JOIN imago_spaces s ON s.id=p.space_id
		WHERE p.id=$1
	`, parcelUUID, nullableUUIDParam(actor.UserID)).Scan(
		&spaceStatus, &regionOwner, &parcelOwner, &rawParcelFlags,
		&estateManager, &hasAllowEntries, &isAllowed, &hasBanEntries, &isBanned,
	)
	if errors.Is(err, pgx.ErrNoRows) { fail(w, 404, "parcel not found"); return }
	if err != nil { fail(w, 500, "could not verify parcel visibility"); return }
	var parcelFlags struct { PublicEntry *bool `json:"publicEntry"` }
	if err := json.Unmarshal(rawParcelFlags, &parcelFlags); err != nil { fail(w, 500, "stored parcel flags are invalid"); return }
	publicEntry := parcelFlags.PublicEntry == nil || *parcelFlags.PublicEntry
	if !canReadParcelInstances(actor, regionOwner, parcelOwner, estateManager, spaceStatus == "published", publicEntry, hasAllowEntries, isAllowed, hasBanEntries, isBanned) {
		fail(w, 404, "parcel not found")
		return
	}

	rows, err := h.DB.Query(r.Context(), `
		SELECT i.id::text, i.parcel_uuid::text, i.region_name, i.owned_item_id::text,
		       COALESCE(i.owner_user_id::text, ''), i.owner_sl_avatar_uuid,
		       o.name, o.category, o.asset_id, o.asset_url, o.asset_sha256, o.allow_copy,
		       i.pos_x, i.pos_y, i.pos_z, i.rot_x, i.rot_y, i.rot_z, i.rot_w,
		       i.scale_x, i.scale_y, i.scale_z, i.revision, i.created_at, i.updated_at
		FROM imago_inrealm_parcel_instances i
		JOIN imago_inrealm_owned_items o ON o.id = i.owned_item_id
		WHERE i.parcel_uuid = $1::uuid
		  AND ($2 = '' OR i.owned_item_id::text = $2)
		ORDER BY i.owned_item_id, i.created_at ASC
		LIMIT 2000
	`, parcelUUID, filterOwnedID)
	if err != nil { fail(w, 500, "could not list parcel instances"); return }
	defer rows.Close()

	instances := make([]ParcelInstance, 0)
	totals := make(map[string]int)
	for rows.Next() {
		var inst ParcelInstance
		if err := rows.Scan(
			&inst.ID, &inst.ParcelUUID, &inst.RegionName, &inst.OwnedItemID,
			&inst.OwnerUserID, &inst.OwnerSLAvatarUUID,
			&inst.ItemName, &inst.Category, &inst.AssetID, &inst.AssetURL, &inst.AssetSHA256, &inst.AllowCopy,
			&inst.Position[0], &inst.Position[1], &inst.Position[2],
			&inst.Rotation[0], &inst.Rotation[1], &inst.Rotation[2], &inst.Rotation[3],
			&inst.Scale[0], &inst.Scale[1], &inst.Scale[2],
			&inst.Revision, &inst.CreatedAt, &inst.UpdatedAt,
		); err != nil {
			fail(w, 500, "could not read parcel instances")
			return
		}
		totals[inst.OwnedItemID]++
		inst.SiblingIndex = totals[inst.OwnedItemID]
		instances = append(instances, inst)
	}
	if rows.Err() != nil { fail(w, 500, "could not read parcel instances"); return }
	for i := range instances {
		instances[i].SiblingTotal = totals[instances[i].OwnedItemID]
		isOwner := (actor.UserID != "" && instances[i].OwnerUserID == actor.UserID) ||
			(actor.SLAvatarUUID != "" && instances[i].OwnerSLAvatarUUID == actor.SLAvatarUUID)
		if actor.Role != "admin" && !isOwner {
			instances[i].OwnerUserID = ""
			instances[i].OwnerSLAvatarUUID = ""
		}
	}
	respond(w, 200, map[string]any{"parcelUuid": parcelUUID, "instances": instances})
}


var errParcelBuildDenied = errors.New("parcel build permission denied")

// lockParcelBuildAccess serializes rez/copy operations on the parcel row, making
// the per-parcel instance cap race-safe while enforcing the persisted land rules.
func lockParcelBuildAccess(ctx context.Context, tx pgx.Tx, parcelUUID string, actor actorIdentity) error {
	var rawFlags []byte
	var regionOwner, parcelOwner, status string
	var estateManager, hasAllowEntries, isAllowed, hasBanEntries, isBanned bool
	err := tx.QueryRow(ctx, `
		SELECT p.flags,
		       s.owner_user_id::text,
		       COALESCE(p.owner_user_id::text, s.owner_user_id::text),
		       s.status,
		       EXISTS(SELECT 1 FROM imago_estate_managers m WHERE m.space_id=s.id AND m.user_id=$2::uuid),
		       EXISTS(SELECT 1 FROM imago_land_access_entries a WHERE a.parcel_id=p.id AND a.access_type='allow'),
		       EXISTS(SELECT 1 FROM imago_land_access_entries a WHERE a.parcel_id=p.id AND a.user_id=$2::uuid AND a.access_type='allow'),
		       EXISTS(SELECT 1 FROM imago_land_access_entries a WHERE a.parcel_id=p.id AND a.access_type='ban'),
		       EXISTS(SELECT 1 FROM imago_land_access_entries a WHERE a.parcel_id=p.id AND a.user_id=$2::uuid AND a.access_type='ban')
		FROM imago_land_parcels p
		JOIN imago_spaces s ON s.id=p.space_id
		WHERE p.id=$1
		FOR UPDATE OF p
	`, parcelUUID, nullableUUIDParam(actor.UserID)).Scan(
		&rawFlags, &regionOwner, &parcelOwner, &status,
		&estateManager, &hasAllowEntries, &isAllowed, &hasBanEntries, &isBanned,
	)
	if err != nil {
		return err
	}
	if status == "deletion_pending" {
		return errParcelBuildDenied
	}
	var flags struct {
		AllowBuild *bool `json:"allowBuild"`
	}
	if err := json.Unmarshal(rawFlags, &flags); err != nil {
		return errors.New("invalid parcel flags")
	}
	allowBuild := flags.AllowBuild == nil || *flags.AllowBuild
	if !canBuildOnParcel(actor, regionOwner, parcelOwner, estateManager, allowBuild, hasAllowEntries, isAllowed, hasBanEntries, isBanned) {
		return errParcelBuildDenied
	}
	return nil
}

func canBuildOnParcel(actor actorIdentity, regionOwner, parcelOwner string, estateManager, allowBuild, hasAllowEntries, isAllowed, hasBanEntries, isBanned bool) bool {
	privileged := actor.Role == "admin" ||
		(actor.UserID != "" && (actor.UserID == regionOwner || actor.UserID == parcelOwner)) ||
		estateManager
	if privileged {
		return true
	}
	if !allowBuild || isBanned || (hasBanEntries && actor.UserID == "") {
		return false
	}
	// An unregistered SL identity cannot be matched to Imago's account-based
	// allow/ban list. Fail closed when an allow-list is configured.
	if hasAllowEntries && (actor.UserID == "" || !isAllowed) {
		return false
	}
	return true
}

func (h *Handler) rezInstance(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok { fail(w, 401, "Imago session or X-InRealm-SL-Avatar-UUID is required"); return }
	parcelUUID := strings.TrimSpace(r.PathValue("parcelUuid"))
	if !isUUID(parcelUUID) { fail(w, 400, "valid parcelUuid is required"); return }

	var in struct {
		OwnedItemID string      `json:"ownedItemId"`
		RegionName  string      `json:"regionName"`
		Position    [3]float64  `json:"position"`
		Rotation    *[4]float64 `json:"rotation"`
		Scale       *[3]float64 `json:"scale"`
	}
	if !decode(w, r, &in) { return }
	if !isUUID(in.OwnedItemID) { fail(w, 400, "valid ownedItemId is required"); return }
	rot := [4]float64{0, 0, 0, 1}
	if in.Rotation != nil { rot = *in.Rotation }
	scale := [3]float64{1, 1, 1}
	if in.Scale != nil { scale = *in.Scale }
	if msg := validateTransform(in.Position, rot, scale); msg != "" { fail(w, 400, msg); return }

	tx, err := h.DB.Begin(r.Context())
	if err != nil { fail(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())

	if err := lockParcelBuildAccess(r.Context(), tx, parcelUUID, actor); err != nil {
		if errors.Is(err, pgx.ErrNoRows) { fail(w, 404, "parcel not found"); return }
		if errors.Is(err, errParcelBuildDenied) { fail(w, 403, "parcel does not allow this avatar to build"); return }
		fail(w, 500, "could not verify parcel build permission"); return
	}

	var item OwnedItem
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, name, category, asset_id, asset_url, asset_sha256, allow_copy
		FROM imago_inrealm_owned_items
		WHERE id=$1
		  AND (($2::uuid IS NOT NULL AND owner_user_id=$2::uuid)
		    OR ($3 <> '' AND sl_avatar_uuid=$3))
		FOR UPDATE
	`, in.OwnedItemID, nullableUUIDParam(actor.UserID), actor.SLAvatarUUID).Scan(
		&item.ID, &item.Name, &item.Category, &item.AssetID, &item.AssetURL, &item.AssetSHA256, &item.AllowCopy,
	)
	if errors.Is(err, pgx.ErrNoRows) { fail(w, 404, "owned item not found"); return }
	if err != nil { fail(w, 500, "could not load owned item"); return }

	if !item.AllowCopy {
		var active int
		if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM imago_inrealm_parcel_instances WHERE owned_item_id=$1`, item.ID).Scan(&active); err != nil {
			fail(w, 500, "could not check no-copy instance lock"); return
		}
		if active > 0 {
			fail(w, 409, "no-copy item is already deployed; take it back before rezzing again")
			return
		}
	}

	var parcelCount int
	if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM imago_inrealm_parcel_instances WHERE parcel_uuid=$1`, parcelUUID).Scan(&parcelCount); err != nil {
		fail(w, 500, "could not check parcel instance limit"); return
	}
	if parcelCount >= maxInstancesPerParcel {
		fail(w, 409, "parcel 0-LI instance limit (2000) reached")
		return
	}

	newID, err := newUUID()
	if err != nil { fail(w, 500, "could not allocate instance id"); return }

	var out ParcelInstance
	err = tx.QueryRow(r.Context(), `
		INSERT INTO imago_inrealm_parcel_instances(
			id, parcel_uuid, region_name, owned_item_id, owner_user_id, owner_sl_avatar_uuid,
			pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, rot_w, scale_x, scale_y, scale_z
		)
		VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
		RETURNING id::text, parcel_uuid::text, region_name, owned_item_id::text,
		          COALESCE(owner_user_id::text, ''), owner_sl_avatar_uuid,
		          pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, rot_w, scale_x, scale_y, scale_z,
		          revision, created_at, updated_at
	`, newID, parcelUUID, strings.TrimSpace(in.RegionName), item.ID,
		nullableUUIDParam(actor.UserID), actor.SLAvatarUUID,
		in.Position[0], in.Position[1], in.Position[2],
		rot[0], rot[1], rot[2], rot[3], scale[0], scale[1], scale[2]).Scan(
		&out.ID, &out.ParcelUUID, &out.RegionName, &out.OwnedItemID,
		&out.OwnerUserID, &out.OwnerSLAvatarUUID,
		&out.Position[0], &out.Position[1], &out.Position[2],
		&out.Rotation[0], &out.Rotation[1], &out.Rotation[2], &out.Rotation[3],
		&out.Scale[0], &out.Scale[1], &out.Scale[2],
		&out.Revision, &out.CreatedAt, &out.UpdatedAt,
	)
	if err != nil { fail(w, 500, "could not rez instance"); return }

	var siblingTotal int
	_ = tx.QueryRow(r.Context(), `SELECT count(*) FROM imago_inrealm_parcel_instances WHERE parcel_uuid=$1 AND owned_item_id=$2`, parcelUUID, item.ID).Scan(&siblingTotal)
	if err := tx.Commit(r.Context()); err != nil { fail(w, 500, "could not commit instance"); return }

	out.ItemName = item.Name
	out.Category = item.Category
	out.AssetID = item.AssetID
	out.AssetURL = item.AssetURL
	out.AssetSHA256 = item.AssetSHA256
	out.AllowCopy = item.AllowCopy
	out.SiblingIndex = siblingTotal
	out.SiblingTotal = siblingTotal
	respond(w, http.StatusCreated, out)
}

func (h *Handler) copyInstance(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok { fail(w, 401, "Imago session or X-InRealm-SL-Avatar-UUID is required"); return }
	parcelUUID := strings.TrimSpace(r.PathValue("parcelUuid"))
	instanceID := strings.TrimSpace(r.PathValue("instanceId"))
	if !isUUID(parcelUUID) || !isUUID(instanceID) { fail(w, 404, "instance not found"); return }

	var in struct {
		Offset *[3]float64 `json:"offset"`
	}
	if r.ContentLength > 0 {
		if !decode(w, r, &in) { return }
	}
	offset := [3]float64{0.5, 0, 0}
	if in.Offset != nil { offset = *in.Offset }

	tx, err := h.DB.Begin(r.Context())
	if err != nil { fail(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())

	if err := lockParcelBuildAccess(r.Context(), tx, parcelUUID, actor); err != nil {
		if errors.Is(err, pgx.ErrNoRows) { fail(w, 404, "parcel not found"); return }
		if errors.Is(err, errParcelBuildDenied) { fail(w, 403, "parcel does not allow this avatar to build"); return }
		fail(w, 500, "could not verify parcel build permission"); return
	}

	var src ParcelInstance
	err = tx.QueryRow(r.Context(), `
		SELECT i.id::text, i.parcel_uuid, i.region_name, i.owned_item_id::text,
		       COALESCE(i.owner_user_id::text, ''), i.owner_sl_avatar_uuid,
		       o.name, o.category, o.asset_id, o.asset_url, o.asset_sha256, o.allow_copy,
		       i.pos_x, i.pos_y, i.pos_z, i.rot_x, i.rot_y, i.rot_z, i.rot_w,
		       i.scale_x, i.scale_y, i.scale_z
		FROM imago_inrealm_parcel_instances i
		JOIN imago_inrealm_owned_items o ON o.id = i.owned_item_id
		WHERE i.id=$1 AND i.parcel_uuid=$2
		  AND (($3::uuid IS NOT NULL AND i.owner_user_id=$3::uuid)
		    OR ($4 <> '' AND i.owner_sl_avatar_uuid=$4))
		FOR UPDATE OF o
	`, instanceID, parcelUUID, nullableUUIDParam(actor.UserID), actor.SLAvatarUUID).Scan(
		&src.ID, &src.ParcelUUID, &src.RegionName, &src.OwnedItemID,
		&src.OwnerUserID, &src.OwnerSLAvatarUUID,
		&src.ItemName, &src.Category, &src.AssetID, &src.AssetURL, &src.AssetSHA256, &src.AllowCopy,
		&src.Position[0], &src.Position[1], &src.Position[2],
		&src.Rotation[0], &src.Rotation[1], &src.Rotation[2], &src.Rotation[3],
		&src.Scale[0], &src.Scale[1], &src.Scale[2],
	)
	if errors.Is(err, pgx.ErrNoRows) { fail(w, 404, "instance not found"); return }
	if err != nil { fail(w, 500, "could not load instance to copy"); return }
	if !src.AllowCopy { fail(w, 403, "this item is no-copy and cannot be duplicated"); return }

	var parcelCount int
	if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM imago_inrealm_parcel_instances WHERE parcel_uuid=$1`, parcelUUID).Scan(&parcelCount); err != nil {
		fail(w, 500, "could not check parcel instance limit"); return
	}
	if parcelCount >= maxInstancesPerParcel { fail(w, 409, "parcel 0-LI instance limit (2000) reached"); return }

	nextPos := clampPosition([3]float64{
		src.Position[0] + offset[0],
		src.Position[1] + offset[1],
		src.Position[2] + offset[2],
	})
	newID, err := newUUID()
	if err != nil { fail(w, 500, "could not allocate copy id"); return }

	var out ParcelInstance
	err = tx.QueryRow(r.Context(), `
		INSERT INTO imago_inrealm_parcel_instances(
			id, parcel_uuid, region_name, owned_item_id, owner_user_id, owner_sl_avatar_uuid,
			pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, rot_w, scale_x, scale_y, scale_z
		)
		VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
		RETURNING id::text, parcel_uuid::text, region_name, owned_item_id::text,
		          COALESCE(owner_user_id::text, ''), owner_sl_avatar_uuid,
		          pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, rot_w, scale_x, scale_y, scale_z,
		          revision, created_at, updated_at
	`, newID, parcelUUID, src.RegionName, src.OwnedItemID,
		nullableUUIDParam(actor.UserID), actor.SLAvatarUUID,
		nextPos[0], nextPos[1], nextPos[2],
		src.Rotation[0], src.Rotation[1], src.Rotation[2], src.Rotation[3],
		src.Scale[0], src.Scale[1], src.Scale[2]).Scan(
		&out.ID, &out.ParcelUUID, &out.RegionName, &out.OwnedItemID,
		&out.OwnerUserID, &out.OwnerSLAvatarUUID,
		&out.Position[0], &out.Position[1], &out.Position[2],
		&out.Rotation[0], &out.Rotation[1], &out.Rotation[2], &out.Rotation[3],
		&out.Scale[0], &out.Scale[1], &out.Scale[2],
		&out.Revision, &out.CreatedAt, &out.UpdatedAt,
	)
	if err != nil { fail(w, 500, "could not copy instance"); return }

	var siblingTotal int
	_ = tx.QueryRow(r.Context(), `SELECT count(*) FROM imago_inrealm_parcel_instances WHERE parcel_uuid=$1 AND owned_item_id=$2`, parcelUUID, src.OwnedItemID).Scan(&siblingTotal)
	if err := tx.Commit(r.Context()); err != nil { fail(w, 500, "could not save copied instance"); return }

	out.ItemName = src.ItemName
	out.Category = src.Category
	out.AssetID = src.AssetID
	out.AssetURL = src.AssetURL
	out.AssetSHA256 = src.AssetSHA256
	out.AllowCopy = src.AllowCopy
	out.SiblingIndex = siblingTotal
	out.SiblingTotal = siblingTotal
	respond(w, http.StatusCreated, out)
}

func (h *Handler) updateInstance(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok { fail(w, 401, "Imago session or X-InRealm-SL-Avatar-UUID is required"); return }
	parcelUUID := strings.TrimSpace(r.PathValue("parcelUuid"))
	instanceID := strings.TrimSpace(r.PathValue("instanceId"))
	if !isUUID(parcelUUID) || !isUUID(instanceID) { fail(w, 404, "instance not found"); return }

	var in struct {
		Position         *[3]float64 `json:"position"`
		Rotation         *[4]float64 `json:"rotation"`
		Scale            *[3]float64 `json:"scale"`
		ExpectedRevision *int64      `json:"expectedRevision"`
	}
	if !decode(w, r, &in) { return }
	if in.Position == nil && in.Rotation == nil && in.Scale == nil {
		fail(w, 400, "position, rotation or scale is required"); return
	}

	tx, err := h.DB.Begin(r.Context())
	if err != nil { fail(w, 500, "database unavailable"); return }
	defer tx.Rollback(r.Context())

	var cur ParcelInstance
	err = tx.QueryRow(r.Context(), `
		SELECT id::text, parcel_uuid::text, region_name, owned_item_id::text,
		       COALESCE(owner_user_id::text, ''), owner_sl_avatar_uuid,
		       pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, rot_w, scale_x, scale_y, scale_z, revision, created_at
		FROM imago_inrealm_parcel_instances
		WHERE id=$1 AND parcel_uuid=$2
		  AND (($3::uuid IS NOT NULL AND owner_user_id=$3::uuid)
		    OR ($4 <> '' AND owner_sl_avatar_uuid=$4))
		FOR UPDATE
	`, instanceID, parcelUUID, nullableUUIDParam(actor.UserID), actor.SLAvatarUUID).Scan(
		&cur.ID, &cur.ParcelUUID, &cur.RegionName, &cur.OwnedItemID,
		&cur.OwnerUserID, &cur.OwnerSLAvatarUUID,
		&cur.Position[0], &cur.Position[1], &cur.Position[2],
		&cur.Rotation[0], &cur.Rotation[1], &cur.Rotation[2], &cur.Rotation[3],
		&cur.Scale[0], &cur.Scale[1], &cur.Scale[2], &cur.Revision, &cur.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) { fail(w, 404, "instance not found"); return }
	if err != nil { fail(w, 500, "could not load instance"); return }
	if in.ExpectedRevision != nil && *in.ExpectedRevision != cur.Revision {
		fail(w, 409, "instance was modified by another session; reload and retry"); return
	}

	if in.Position != nil { cur.Position = *in.Position }
	if in.Rotation != nil { cur.Rotation = *in.Rotation }
	if in.Scale != nil { cur.Scale = *in.Scale }
	if msg := validateTransform(cur.Position, cur.Rotation, cur.Scale); msg != "" { fail(w, 400, msg); return }

	err = tx.QueryRow(r.Context(), `
		UPDATE imago_inrealm_parcel_instances
		SET pos_x=$2, pos_y=$3, pos_z=$4, rot_x=$5, rot_y=$6, rot_z=$7, rot_w=$8,
		    scale_x=$9, scale_y=$10, scale_z=$11, revision=revision+1, updated_at=now()
		WHERE id=$1
		RETURNING revision, updated_at
	`, cur.ID, cur.Position[0], cur.Position[1], cur.Position[2],
		cur.Rotation[0], cur.Rotation[1], cur.Rotation[2], cur.Rotation[3],
		cur.Scale[0], cur.Scale[1], cur.Scale[2]).Scan(&cur.Revision, &cur.UpdatedAt)
	if err != nil { fail(w, 500, "could not update instance"); return }
	if err := tx.Commit(r.Context()); err != nil { fail(w, 500, "could not save instance update"); return }
	respond(w, 200, cur)
}

func (h *Handler) removeInstance(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok { fail(w, 401, "Imago session or X-InRealm-SL-Avatar-UUID is required"); return }
	parcelUUID := strings.TrimSpace(r.PathValue("parcelUuid"))
	instanceID := strings.TrimSpace(r.PathValue("instanceId"))
	if !isUUID(parcelUUID) || !isUUID(instanceID) { fail(w, 404, "instance not found"); return }
	tag, err := h.DB.Exec(r.Context(), `
		DELETE FROM imago_inrealm_parcel_instances
		WHERE id=$1 AND parcel_uuid=$2
		  AND (($3::uuid IS NOT NULL AND owner_user_id=$3::uuid)
		    OR ($4 <> '' AND owner_sl_avatar_uuid=$4))
	`, instanceID, parcelUUID, nullableUUIDParam(actor.UserID), actor.SLAvatarUUID)
	if err != nil { fail(w, 500, "could not remove instance"); return }
	if tag.RowsAffected() == 0 { fail(w, 404, "instance not found"); return }
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) removeSameItemInstances(w http.ResponseWriter, r *http.Request) {
	actor, ok := h.resolveActor(r)
	if !ok { fail(w, 401, "Imago session or X-InRealm-SL-Avatar-UUID is required"); return }
	parcelUUID := strings.TrimSpace(r.PathValue("parcelUuid"))
	ownedItemID := strings.TrimSpace(r.URL.Query().Get("ownedItemId"))
	if !isUUID(parcelUUID) || !isUUID(ownedItemID) { fail(w, 400, "valid parcelUuid and ownedItemId are required"); return }
	tag, err := h.DB.Exec(r.Context(), `
		DELETE FROM imago_inrealm_parcel_instances
		WHERE parcel_uuid=$1 AND owned_item_id=$2
		  AND (($3::uuid IS NOT NULL AND owner_user_id=$3::uuid)
		    OR ($4 <> '' AND owner_sl_avatar_uuid=$4))
	`, parcelUUID, ownedItemID, nullableUUIDParam(actor.UserID), actor.SLAvatarUUID)
	if err != nil { fail(w, 500, "could not remove item instances"); return }
	respond(w, 200, map[string]int64{"removed": tag.RowsAffected()})
}

func validateTransform(pos [3]float64, rot [4]float64, scale [3]float64) string {
	if !finite(pos[0]) || !finite(pos[1]) || !finite(pos[2]) ||
		pos[0] < 0 || pos[0] > 256 || pos[1] < 0 || pos[1] > 256 || pos[2] < 0 || pos[2] > 4096 {
		return "position must be within SL region bounds (x,y: 0..256, z: 0..4096)"
	}
	for _, v := range rot {
		if !finite(v) || v < -1.001 || v > 1.001 {
			return "rotation quaternion components must be finite within [-1, 1]"
		}
	}
	for _, s := range scale {
		if !finite(s) || s < 0.01 || s > 100 {
			return "scale components must be between 0.01 and 100"
		}
	}
	return ""
}

func clampPosition(pos [3]float64) [3]float64 {
	clamp := func(v, lo, hi float64) float64 {
		if !finite(v) { return lo }
		if v < lo { return lo }
		if v > hi { return hi }
		return v
	}
	return [3]float64{clamp(pos[0], 0, 256), clamp(pos[1], 0, 256), clamp(pos[2], 0, 4096)}
}

func finite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }

func isUUID(s string) bool {
	if len(s) != 36 { return false }
	for i := 0; i < 36; i++ {
		c := s[i]
		switch i {
		case 8, 13, 18, 23:
			if c != '-' { return false }
		default:
			if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) { return false }
		}
	}
	return true
}

func newUUID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil { return "", err }
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	h := hex.EncodeToString(b[:])
	return h[:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:], nil
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil { fail(w, 400, "invalid JSON body"); return false }
	if err := d.Decode(new(any)); !errors.Is(err, io.EOF) { fail(w, 400, "request must contain one JSON object"); return false }
	return true
}

func respond(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, status int, msg string) {
	respond(w, status, map[string]string{"error": msg})
}
