package slauth

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

const testAvatarUUID = "11111111-1111-4111-8111-111111111111"

func signedHeaderRequest(body string) *http.Request {
	req := httptest.NewRequest(http.MethodPost, "/api/v1/inrealm/preview-sessions", strings.NewReader(body))
	req.Header.Set(HeaderAvatarUUID, testAvatarUUID)
	req.Header.Set(HeaderUsername, "Test Resident")
	req.Header.Set(HeaderTimestamp, strconv.FormatInt(time.Now().Unix(), 10))
	req.Header.Set(HeaderSignature, "deadbeef")
	req.Header.Set(HeaderNonce, "0123456789abcdef")
	return req
}

func TestVerifyRejectsDuplicateSecurityHeaders(t *testing.T) {
	for _, header := range []string{
		HeaderAvatarUUID,
		HeaderUsername,
		HeaderTimestamp,
		HeaderSignature,
		HeaderNonce,
	} {
		t.Run(header, func(t *testing.T) {
			req := signedHeaderRequest("{}")
			req.Header.Add(header, req.Header.Get(header))
			verifier := &Verifier{Secret: "test-secret"}
			if verifier.Verify(req.Context(), req, testAvatarUUID, NormalizeUsername("Test Resident")) {
				t.Fatalf("accepted duplicate %s header", header)
			}
		})
	}
}

func TestVerifyRejectsSignedBodyOverLimit(t *testing.T) {
	body := strings.Repeat("x", MaxSignedBodyBytes+1)
	req := signedHeaderRequest(body)
	verifier := &Verifier{Secret: "test-secret"}
	if verifier.Verify(req.Context(), req, testAvatarUUID, NormalizeUsername("Test Resident")) {
		t.Fatal("accepted a request body larger than MaxSignedBodyBytes")
	}
}
