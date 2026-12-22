// Package storage provides the single S3/R2-compatible client used by the
// backend. The AWS SigV4 signing code used to be duplicated in the shapes and
// skins handlers, which made it easy to fix a signing bug in one place and
// miss the other copies.
package storage

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// Config describes an S3-compatible endpoint (Cloudflare R2 in production).
type Config struct {
	Endpoint  string
	Bucket    string
	Region    string
	AccessKey string
	SecretKey string
	Timeout   time.Duration
}

// FromEnv reads the IMAGO_S3_* environment variables.
func FromEnv() Config {
	region := strings.TrimSpace(os.Getenv("IMAGO_S3_REGION"))
	if region == "" {
		region = "auto"
	}
	return Config{
		Endpoint:  strings.TrimRight(strings.TrimSpace(os.Getenv("IMAGO_S3_ENDPOINT")), "/"),
		Bucket:    strings.TrimSpace(os.Getenv("IMAGO_S3_BUCKET")),
		Region:    region,
		AccessKey: strings.TrimSpace(os.Getenv("IMAGO_S3_ACCESS_KEY_ID")),
		SecretKey: strings.TrimSpace(os.Getenv("IMAGO_S3_SECRET_ACCESS_KEY")),
		Timeout:   2 * time.Minute,
	}
}

// Client talks to the configured bucket.
type Client struct {
	cfg  Config
	http *http.Client
}

// New builds a client. A zero Timeout falls back to two minutes.
func New(cfg Config) *Client {
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = 2 * time.Minute
	}
	return &Client{cfg: cfg, http: &http.Client{Timeout: timeout}}
}

// Configured reports whether every required credential is present.
func (c *Client) Configured() bool {
	return c != nil && c.cfg.Endpoint != "" && c.cfg.Bucket != "" && c.cfg.AccessKey != "" && c.cfg.SecretKey != ""
}

func hmacSHA(key []byte, value string) []byte {
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(value))
	return mac.Sum(nil)
}

func (c *Client) signedRequest(ctx context.Context, method, key string, body io.Reader, contentLength int64, payloadHex, contentType string) (*http.Request, error) {
	if !c.Configured() {
		return nil, errors.New("object storage is not configured")
	}
	base, err := url.Parse(c.cfg.Endpoint)
	if err != nil {
		return nil, err
	}
	base.Path = strings.TrimRight(base.Path, "/") + "/" + c.cfg.Bucket + "/" + key
	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	date := now.Format("20060102")
	canonicalHeaders := "host:" + base.Host + "\n" + "x-amz-content-sha256:" + payloadHex + "\n" + "x-amz-date:" + amzDate + "\n"
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	if contentType != "" {
		canonicalHeaders = "content-type:" + strings.TrimSpace(contentType) + "\n" + canonicalHeaders
		signedHeaders = "content-type;" + signedHeaders
	}
	canonicalRequest := method + "\n" + base.EscapedPath() + "\n\n" + canonicalHeaders + "\n" + signedHeaders + "\n" + payloadHex
	scope := date + "/" + c.cfg.Region + "/s3/aws4_request"
	requestHash := sha256.Sum256([]byte(canonicalRequest))
	stringToSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex.EncodeToString(requestHash[:])
	kDate := hmacSHA([]byte("AWS4"+c.cfg.SecretKey), date)
	kRegion := hmacSHA(kDate, c.cfg.Region)
	kService := hmacSHA(kRegion, "s3")
	kSigning := hmacSHA(kService, "aws4_request")
	signature := hex.EncodeToString(hmacSHA(kSigning, stringToSign))
	authorization := "AWS4-HMAC-SHA256 Credential=" + c.cfg.AccessKey + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature

	req, err := http.NewRequestWithContext(ctx, method, base.String(), body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("x-amz-content-sha256", payloadHex)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("Authorization", authorization)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	if contentLength >= 0 {
		req.ContentLength = contentLength
	}
	return req, nil
}

// PutStream uploads a streaming body using an unsigned payload hash.
func (c *Client) PutStream(ctx context.Context, key string, body io.Reader, size int64, contentType string) error {
	req, err := c.signedRequest(ctx, http.MethodPut, key, body, size, "UNSIGNED-PAYLOAD", contentType)
	if err != nil {
		return err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("object storage returned HTTP %d: %s", resp.StatusCode, string(errBody))
	}
	return nil
}

// GetStream opens an object for reading. The caller must close the body.
func (c *Client) GetStream(ctx context.Context, key string) (*http.Response, error) {
	emptyHash := sha256.Sum256(nil)
	req, err := c.signedRequest(ctx, http.MethodGet, key, nil, -1, hex.EncodeToString(emptyHash[:]), "")
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()
		return nil, fmt.Errorf("object storage returned HTTP %d: %s", resp.StatusCode, string(errBody))
	}
	return resp, nil
}

// RequestBytes performs a signed request with a fully buffered body and
// returns the (size-capped) response body.
func (c *Client) RequestBytes(ctx context.Context, method, key string, body []byte, contentType string, maxRead int64) ([]byte, error) {
	payloadHash := sha256.Sum256(body)
	var reader io.Reader
	if body != nil {
		reader = bytes.NewReader(body)
	}
	req, err := c.signedRequest(ctx, method, key, reader, int64(len(body)), hex.EncodeToString(payloadHash[:]), contentType)
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if maxRead <= 0 {
		maxRead = 8 << 20
	}
	result, err := io.ReadAll(io.LimitReader(resp.Body, maxRead+1))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("object storage returned HTTP %d: %s", resp.StatusCode, string(result))
	}
	if int64(len(result)) > maxRead {
		return nil, errors.New("object storage response exceeds the configured size limit")
	}
	return result, nil
}

// Delete removes an object. A missing object is treated as success so cleanup
// retries stay idempotent.
func (c *Client) Delete(ctx context.Context, key string) error {
	emptyHash := sha256.Sum256(nil)
	req, err := c.signedRequest(ctx, http.MethodDelete, key, nil, -1, hex.EncodeToString(emptyHash[:]), "")
	if err != nil {
		return err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("object storage returned HTTP %d: %s", resp.StatusCode, string(errBody))
	}
	return nil
}
