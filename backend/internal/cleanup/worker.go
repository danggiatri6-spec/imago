package cleanup

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Worker struct {
	DB *pgxpool.Pool
	Endpoint, Bucket, Region, AccessKey, SecretKey string
	Client *http.Client
	PollInterval time.Duration
	BatchSize int
}

func New(db *pgxpool.Pool) *Worker {
	return &Worker{
		DB: db,
		Endpoint: strings.TrimRight(os.Getenv("IMAGO_S3_ENDPOINT"), "/"),
		Bucket: os.Getenv("IMAGO_S3_BUCKET"),
		Region: env("IMAGO_S3_REGION", "auto"),
		AccessKey: os.Getenv("IMAGO_S3_ACCESS_KEY_ID"),
		SecretKey: os.Getenv("IMAGO_S3_SECRET_ACCESS_KEY"),
		Client: &http.Client{Timeout: 30 * time.Second},
		PollInterval: 15 * time.Second,
		BatchSize: 5,
	}
}

func env(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" { return v }
	return fallback
}

func (w *Worker) configured() bool {
	return w.Endpoint != "" && w.Bucket != "" && w.AccessKey != "" && w.SecretKey != ""
}

// Run only consumes project_cleanup jobs. Owner-wide jobs remain untouched until
// their separate data-retention and paid-entitlement policy is implemented.
func (w *Worker) Run(ctx context.Context) {
	if w.DB == nil { log.Printf("cleanup worker disabled: database is unavailable"); return }
	interval := w.PollInterval
	if interval <= 0 { interval = 15 * time.Second }
	batch := w.BatchSize
	if batch < 1 || batch > 50 { batch = 5 }
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		w.drain(ctx, batch)
		select {
		case <-ctx.Done(): return
		case <-ticker.C:
		}
	}
}

type job struct { ID, ProjectID, LockToken string; Attempts, MaxAttempts int }

func (w *Worker) drain(ctx context.Context, limit int) {
	for i := 0; i < limit; i++ {
		if ctx.Err() != nil { return }
		j, err := w.claim(ctx)
		if errors.Is(err, pgx.ErrNoRows) { return }
		if err != nil { log.Printf("cleanup worker claim failed: %v", err); return }
		if err := w.process(ctx, j); err != nil {
			log.Printf("cleanup job %s failed (attempt %d/%d): %v", j.ID, j.Attempts, j.MaxAttempts, err)
			if updateErr := w.fail(ctx, j, err); updateErr != nil { log.Printf("cleanup job %s retry state update failed: %v", j.ID, updateErr) }
		}
	}
}

func randomUUID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil { return "", err }
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	s := hex.EncodeToString(b[:])
	return s[:8]+"-"+s[8:12]+"-"+s[12:16]+"-"+s[16:20]+"-"+s[20:], nil
}

func (w *Worker) claim(ctx context.Context) (job, error) {
	var j job
	token, err := randomUUID()
	if err != nil { return j, err }
	err = w.DB.QueryRow(ctx, `
		WITH exhausted AS (
			UPDATE imago_cleanup_jobs
			SET status='failed', last_error='worker lease expired after maximum attempts', locked_at=NULL, lock_token=NULL
			WHERE job_kind='project_cleanup' AND status='running'
			  AND locked_at < now() - interval '15 minutes' AND attempts >= max_attempts
		), candidate AS (
			SELECT id FROM imago_cleanup_jobs
			WHERE job_kind='project_cleanup' AND attempts < max_attempts
			  AND ((status IN ('pending','failed') AND available_at <= now())
			    OR (status='running' AND locked_at < now() - interval '15 minutes'))
			ORDER BY available_at, created_at
			FOR UPDATE SKIP LOCKED
			LIMIT 1
		)
		UPDATE imago_cleanup_jobs j
		SET status='running', attempts=j.attempts+1, locked_at=now(), lock_token=$1, last_error=NULL
		FROM candidate c
		WHERE j.id=c.id
		RETURNING j.id::text, COALESCE(j.project_id::text,''), j.lock_token::text, j.attempts, j.max_attempts
	`, token).Scan(&j.ID,&j.ProjectID,&j.LockToken,&j.Attempts,&j.MaxAttempts)
	return j, err
}

func validImagoAssetKey(key string) bool {
	if !strings.HasPrefix(key, "imago/") || strings.Contains(key, "\\") || strings.ContainsAny(key, "?#") { return false }
	for _, part := range strings.Split(key, "/") { if part == "" || part == "." || part == ".." { return false } }
	return true
}

func (w *Worker) process(ctx context.Context, j job) error {
	if j.ProjectID == "" { return errors.New("project cleanup job has no project id") }
	rows, err := w.DB.Query(ctx, `SELECT storage_key FROM imago_assets WHERE project_id=$1 ORDER BY storage_key`, j.ProjectID)
	if err != nil { return fmt.Errorf("list project assets: %w", err) }
	keys := make([]string, 0, 16)
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil { rows.Close(); return fmt.Errorf("read project asset key: %w", err) }
		if !validImagoAssetKey(key) { rows.Close(); return fmt.Errorf("refusing to delete out-of-scope asset key %q", key) }
		keys = append(keys, key)
	}
	if err := rows.Err(); err != nil { rows.Close(); return fmt.Errorf("iterate project assets: %w", err) }
	rows.Close()

	for _, key := range keys {
		if err := w.deleteObject(ctx, key); err != nil { return fmt.Errorf("delete asset %q: %w", key, err) }
	}

	tx, err := w.DB.Begin(ctx)
	if err != nil { return fmt.Errorf("begin project finalization: %w", err) }
	defer tx.Rollback(ctx)
	var status string
	err = tx.QueryRow(ctx, `SELECT status FROM imago_cleanup_jobs WHERE id=$1 AND status='running' AND lock_token=$2 FOR UPDATE`, j.ID, j.LockToken).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) { return errors.New("cleanup lease was lost before finalization") }
	if err != nil { return fmt.Errorf("verify cleanup lease: %w", err) }

	// Missing projects are treated as already cleaned. Existing projects are only
	// deleted after every object-store delete succeeded.
	tag, err := tx.Exec(ctx, `DELETE FROM imago_projects WHERE id=$1 AND status='deletion_pending'`, j.ProjectID)
	if err != nil { return fmt.Errorf("delete project metadata: %w", err) }
	if tag.RowsAffected() == 0 {
		var exists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM imago_projects WHERE id=$1)`, j.ProjectID).Scan(&exists); err != nil { return fmt.Errorf("verify project deletion state: %w", err) }
		if exists { return errors.New("project is not in deletion_pending state; refusing destructive cleanup") }
	}
	jobTag, err := tx.Exec(ctx, `UPDATE imago_cleanup_jobs SET status='completed', completed_at=now(), locked_at=NULL, lock_token=NULL, last_error=NULL WHERE id=$1 AND status='running' AND lock_token=$2`, j.ID, j.LockToken)
	if err != nil { return fmt.Errorf("complete cleanup job: %w", err) }
	if jobTag.RowsAffected() != 1 { return errors.New("cleanup lease changed during finalization") }
	if err := tx.Commit(ctx); err != nil { return fmt.Errorf("commit project cleanup: %w", err) }
	return nil
}

func (w *Worker) fail(ctx context.Context, j job, cause error) error {
	message := cause.Error()
	if len(message) > 1000 { message = message[:1000] }
	_, err := w.DB.Exec(ctx, `
		UPDATE imago_cleanup_jobs
		SET status='failed', last_error=$3, locked_at=NULL, lock_token=NULL,
		    available_at=now() + make_interval(secs => LEAST(3600, (power(2, LEAST(attempts,10)))::int))
		WHERE id=$1 AND status='running' AND lock_token=$2
	`, j.ID, j.LockToken, message)
	return err
}

func (w *Worker) deleteObject(ctx context.Context, key string) error {
	if !validImagoAssetKey(key) { return errors.New("asset key is outside the Imago object namespace") }
	if !w.configured() { return errors.New("Imago S3 object storage is not configured") }
	base, err := url.Parse(w.Endpoint)
	if err != nil { return err }
	base.Path = strings.TrimRight(base.Path, "/") + "/" + w.Bucket + "/" + key
	payloadHash := sha256.Sum256(nil)
	payloadHex := hex.EncodeToString(payloadHash[:])
	now := time.Now().UTC()
	amzDate, date := now.Format("20060102T150405Z"), now.Format("20060102")
	canonicalHeaders := "host:" + base.Host + "\n" + "x-amz-content-sha256:" + payloadHex + "\n" + "x-amz-date:" + amzDate + "\n"
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	canonicalRequest := http.MethodDelete + "\n" + base.EscapedPath() + "\n\n" + canonicalHeaders + "\n" + signedHeaders + "\n" + payloadHex
	scope := date + "/" + w.Region + "/s3/aws4_request"
	requestHash := sha256.Sum256([]byte(canonicalRequest))
	stringToSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex.EncodeToString(requestHash[:])
	kDate := sign([]byte("AWS4"+w.SecretKey), date)
	kRegion := sign(kDate, w.Region)
	kService := sign(kRegion, "s3")
	kSigning := sign(kService, "aws4_request")
	signature := hex.EncodeToString(sign(kSigning, stringToSign))
	authorization := "AWS4-HMAC-SHA256 Credential=" + w.AccessKey + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, base.String(), nil)
	if err != nil { return err }
	req.Header.Set("x-amz-content-sha256", payloadHex)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("Authorization", authorization)
	client := w.Client
	if client == nil { client = &http.Client{Timeout: 30*time.Second} }
	resp, err := client.Do(req)
	if err != nil { return err }
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	if resp.StatusCode == http.StatusNotFound { return nil }
	if resp.StatusCode < 200 || resp.StatusCode >= 300 { return fmt.Errorf("object storage returned HTTP %d", resp.StatusCode) }
	return nil
}

func sign(key []byte, value string) []byte {
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(value))
	return mac.Sum(nil)
}
