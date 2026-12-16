package platform

import "time"

type Role string

const (
	RoleAdmin Role = "admin"
	RoleCreator Role = "creator"
	RolePlayer Role = "player"
)

type Entitlement struct {
	TrialStartedAt *time.Time
	TrialEndsAt *time.Time
	PaidUntil *time.Time
}

// EffectiveRole evaluates Creator access from current server-side entitlement.
// Expired Creators are immediately treated as Players, even with stale sessions.
func EffectiveRole(accountRole Role, entitlement Entitlement, now time.Time) Role {
	if accountRole == RoleAdmin { return RoleAdmin }
	if accountRole != RoleCreator { return RolePlayer }
	if entitlement.PaidUntil != nil && entitlement.PaidUntil.After(now) { return RoleCreator }
	if entitlement.TrialEndsAt != nil && entitlement.TrialEndsAt.After(now) { return RoleCreator }
	return RolePlayer
}

func CanCreateProject(role Role) bool { return role == RoleAdmin || role == RoleCreator }
func CanEditProject(role Role, ownerID, actorID string) bool {
	return role == RoleAdmin || (role == RoleCreator && ownerID != "" && ownerID == actorID)
}
