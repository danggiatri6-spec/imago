package auth

// CanWriteAssets reports whether an effective platform role may create,
// replace, or delete user-owned asset records. Players are browse-only.
func CanWriteAssets(effectiveRole string) bool {
	return effectiveRole == "creator" || effectiveRole == "admin"
}
