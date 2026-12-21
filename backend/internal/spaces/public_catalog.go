package spaces

import (
	"net/http"
	"strconv"
	"strings"
)

// publicList returns only published-space projections. It deliberately does not
// expose owner IDs, draft spaces, occupancy-management controls, or project data.
// Pagination uses the stable slug key so clients can browse without an offset scan.
func (h *Handler) publicList(w http.ResponseWriter, r *http.Request) {
	q := escapeLikeQuery(strings.TrimSpace(r.URL.Query().Get("q")))
	if len([]rune(q)) > 80 {
		fail(w, http.StatusBadRequest, "q must be 80 characters or fewer")
		return
	}

	limit := 24
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 50 {
			fail(w, http.StatusBadRequest, "limit must be between 1 and 50")
			return
		}
		limit = n
	}
	cursor := strings.TrimSpace(r.URL.Query().Get("cursor"))
	if cursor != "" && !validSlug(cursor) {
		fail(w, http.StatusBadRequest, "cursor must be a valid published-space slug")
		return
	}

	rows, err := h.DB.Query(r.Context(), `
		SELECT s.id::text, s.slug, s.name, COALESCE(u.display_name, ''),
		       s.li_used, s.li_capacity, s.updated_at
		FROM imago_spaces s
		JOIN imago_users u ON u.id = s.owner_user_id
		WHERE s.status = 'published'
		  AND ($1 = '' OR s.slug > $1)
		  AND ($2 = '' OR s.name ILIKE '%' || $2 || '%' ESCAPE '!' OR s.slug ILIKE '%' || $2 || '%' ESCAPE '!')
		ORDER BY s.slug ASC
		LIMIT $3
	`, cursor, q, limit+1)
	if err != nil {
		fail(w, http.StatusInternalServerError, "could not list published spaces")
		return
	}
	defer rows.Close()

	items := make([]PublicSpace, 0, limit)
	for rows.Next() {
		var item PublicSpace
		if err := rows.Scan(&item.ID, &item.Slug, &item.Name, &item.SellerName, &item.LiUsed, &item.LiCapacity, &item.UpdatedAt); err != nil {
			fail(w, http.StatusInternalServerError, "could not read published spaces")
			return
		}
		items = append(items, item)
	}
	if rows.Err() != nil {
		fail(w, http.StatusInternalServerError, "could not read published spaces")
		return
	}

	nextCursor := ""
	if len(items) > limit {
		items = items[:limit]
		nextCursor = items[len(items)-1].Slug
	}
	respond(w, http.StatusOK, map[string]any{
		"spaces":     items,
		"nextCursor": nextCursor,
	})
}

func escapeLikeQuery(value string) string {
	value = strings.ReplaceAll(value, "!", "!!")
	value = strings.ReplaceAll(value, "%", "!%")
	return strings.ReplaceAll(value, "_", "!_")
}
