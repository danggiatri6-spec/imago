// Command cleanup drains due jobs from imago_cleanup_jobs following
// backend/docs/CLEANUP_LIFECYCLE.md. By default it runs in dry-run mode and
// only logs what it would remove; pass -execute to delete objects and rows.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/danggiatri6-spec/imago/backend/internal/httpx"
	"github.com/danggiatri6-spec/imago/backend/internal/storage"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type cleanupJob struct {
	ID          string
	OwnerUserID string
	JobKind     string
	ProjectID   *string
	Attempts    int
	MaxAttempts int
	LockToken   string
}

func main() {
	execute := flag.Bool("execute", false, "Actually delete storage objects and database rows (default is dry-run)")
	limit := flag.Int("limit", 10, "Maximum number of jobs to process in this run")
	flag.Parse()

	dsn := os.Getenv("IMAGO_DATABASE_URL")
	if dsn == "" {
		log.Fatal("IMAGO_DATABASE_URL is required")
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		log.Fatalf("create database pool: %v", err)
	}
	defer db.Close()

	store := storage.New(storage.FromEnv())
	if *execute && !store.Configured() {
		log.Fatal("object storage must be configured (IMAGO_S3_*) when running with -execute")
	}

	if *execute {
		enqueued, err := enqueueExpiredTrials(ctx, db)
		if err != nil {
			log.Printf("WARN: enqueue expired trials: %v", err)
		} else if enqueued > 0 {
			log.Printf("enqueued %d expired creator trial cleanup job(s)", enqueued)
		}
	}

	processed := 0
	for i := 0; i < *limit; i++ {
		if ctx.Err() != nil {
			break
		}
		if !*execute {
			pending, err := peekDueJobs(ctx, db, *limit)
			if err != nil {
				log.Fatalf("peek due jobs: %v", err)
			}
			log.Printf("[dry-run] %d due cleanup job(s) found", len(pending))
			for _, j := range pending {
				keys, _ := listOwnerObjectKeys(ctx, db, j.OwnerUserID)
				log.Printf("[dry-run] job=%s kind=%s owner=%s attempts=%d/%d storage_keys=%d",
					j.ID, j.JobKind, j.OwnerUserID, j.Attempts, j.MaxAttempts, len(keys))
			}
			return
		}

		job, ok, err := claimJob(ctx, db)
		if err != nil {
			log.Fatalf("claim cleanup job: %v", err)
		}
		if !ok {
			break
		}
		processed++
		if err := processJob(ctx, db, store, job); err != nil {
			log.Printf("job %s failed (attempt %d/%d): %v", job.ID, job.Attempts, job.MaxAttempts, err)
			if rerr := failJob(ctx, db, job, err); rerr != nil {
				log.Printf("WARN: could not record failure for job %s: %v", job.ID, rerr)
			}
			continue
		}
		if err := completeJob(ctx, db, job); err != nil {
			log.Printf("WARN: could not mark job %s completed: %v", job.ID, err)
		} else {
			log.Printf("completed cleanup job %s (kind=%s owner=%s)", job.ID, job.JobKind, job.OwnerUserID)
		}
	}
	log.Printf("cleanup finished: processed=%d execute=%v", processed, *execute)
}

func enqueueExpiredTrials(ctx context.Context, db *pgxpool.Pool) (int, error) {
	tx, err := db.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT e.user_id::text
		FROM imago_creator_entitlements e
		JOIN imago_users u ON u.id = e.user_id
		WHERE e.cleanup_enqueued_at IS NULL
		  AND e.trial_ends_at IS NOT NULL
		  AND e.trial_ends_at < now()
		  AND (e.paid_until IS NULL OR e.paid_until < now())
		  AND u.account_role <> 'admin'
		FOR UPDATE OF e SKIP LOCKED`)
	if err != nil {
		return 0, err
	}
	var userIDs []string
	for rows.Next() {
		var uid string
		if err := rows.Scan(&uid); err != nil {
			rows.Close()
			return 0, err
		}
		userIDs = append(userIDs, uid)
	}
	rows.Close()
	if rows.Err() != nil {
		return 0, rows.Err()
	}

	count := 0
	for _, uid := range userIDs {
		jobID, err := httpx.NewUUID()
		if err != nil {
			return count, err
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO imago_cleanup_jobs (id, owner_user_id, job_kind, status)
			VALUES ($1, $2, 'owner_cleanup', 'pending')
			ON CONFLICT DO NOTHING`, jobID, uid)
		if err != nil {
			return count, err
		}
		_, err = tx.Exec(ctx, `
			UPDATE imago_creator_entitlements
			SET cleanup_enqueued_at = now()
			WHERE user_id = $1`, uid)
		if err != nil {
			return count, err
		}
		count++
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return count, nil
}

func peekDueJobs(ctx context.Context, db *pgxpool.Pool, limit int) ([]cleanupJob, error) {
	rows, err := db.Query(ctx, `
		SELECT id::text, owner_user_id::text, job_kind, project_id::text, attempts, max_attempts
		FROM imago_cleanup_jobs
		WHERE status IN ('pending', 'failed')
		  AND attempts < max_attempts
		  AND available_at <= now()
		ORDER BY available_at, created_at
		LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []cleanupJob
	for rows.Next() {
		var j cleanupJob
		if err := rows.Scan(&j.ID, &j.OwnerUserID, &j.JobKind, &j.ProjectID, &j.Attempts, &j.MaxAttempts); err != nil {
			return nil, err
		}
		out = append(out, j)
	}
	return out, rows.Err()
}

func claimJob(ctx context.Context, db *pgxpool.Pool) (cleanupJob, bool, error) {
	token, err := httpx.NewUUID()
	if err != nil {
		return cleanupJob{}, false, err
	}
	var j cleanupJob
	err = db.QueryRow(ctx, `
		WITH due AS (
			SELECT id
			FROM imago_cleanup_jobs
			WHERE status IN ('pending', 'failed')
			  AND attempts < max_attempts
			  AND available_at <= now()
			ORDER BY available_at, created_at
			FOR UPDATE SKIP LOCKED
			LIMIT 1
		)
		UPDATE imago_cleanup_jobs j
		SET status = 'running',
		    attempts = j.attempts + 1,
		    locked_at = now(),
		    lock_token = $1
		FROM due
		WHERE j.id = due.id
		RETURNING j.id::text, j.owner_user_id::text, j.job_kind, j.project_id::text, j.attempts, j.max_attempts`,
		token,
	).Scan(&j.ID, &j.OwnerUserID, &j.JobKind, &j.ProjectID, &j.Attempts, &j.MaxAttempts)
	if errors.Is(err, pgx.ErrNoRows) {
		return cleanupJob{}, false, nil
	}
	if err != nil {
		return cleanupJob{}, false, err
	}
	j.LockToken = token
	return j, true, nil
}

func listOwnerObjectKeys(ctx context.Context, db *pgxpool.Pool, ownerUserID string) ([]string, error) {
	var keys []string
	rows, err := db.Query(ctx, `SELECT storage_key FROM imago_shapes WHERE owner_user_id = $1`, ownerUserID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err != nil {
			rows.Close()
			return nil, err
		}
		if k != "" {
			keys = append(keys, k)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	srows, err := db.Query(ctx, `SELECT storage_key FROM imago_skins WHERE owner_user_id = $1 AND storage_key IS NOT NULL`, ownerUserID)
	if err != nil {
		return nil, err
	}
	for srows.Next() {
		var k string
		if err := srows.Scan(&k); err != nil {
			srows.Close()
			return nil, err
		}
		if k != "" {
			keys = append(keys, k)
		}
	}
	srows.Close()
	return keys, srows.Err()
}

func processJob(ctx context.Context, db *pgxpool.Pool, store *storage.Client, job cleanupJob) error {
	if job.JobKind == "project_cleanup" && job.ProjectID != nil {
		_, err := db.Exec(ctx, `DELETE FROM imago_projects WHERE id = $1 AND owner_user_id = $2`, *job.ProjectID, job.OwnerUserID)
		return err
	}
	keys, err := listOwnerObjectKeys(ctx, db, job.OwnerUserID)
	if err != nil {
		return fmt.Errorf("list object keys: %w", err)
	}
	for _, key := range keys {
		if err := store.Delete(ctx, key); err != nil {
			return fmt.Errorf("delete object %s: %w", key, err)
		}
	}
	tx, err := db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `DELETE FROM imago_shapes WHERE owner_user_id = $1`, job.OwnerUserID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM imago_skins WHERE owner_user_id = $1`, job.OwnerUserID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM imago_projects WHERE owner_user_id = $1`, job.OwnerUserID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func completeJob(ctx context.Context, db *pgxpool.Pool, job cleanupJob) error {
	_, err := db.Exec(ctx, `
		UPDATE imago_cleanup_jobs
		SET status = 'completed',
		    completed_at = now(),
		    locked_at = NULL,
		    lock_token = NULL,
		    last_error = NULL
		WHERE id = $1 AND lock_token = $2`,
		job.ID, job.LockToken)
	return err
}

func failJob(ctx context.Context, db *pgxpool.Pool, job cleanupJob, jobErr error) error {
	msg := jobErr.Error()
	if len(msg) > 500 {
		msg = msg[:500]
	}
	backoffMinutes := 1 << min(job.Attempts, 8)
	_, err := db.Exec(ctx, `
		UPDATE imago_cleanup_jobs
		SET status = 'failed',
		    last_error = $3,
		    locked_at = NULL,
		    lock_token = NULL,
		    available_at = now() + make_interval(mins => $4)
		WHERE id = $1 AND lock_token = $2`,
		job.ID, job.LockToken, msg, backoffMinutes)
	return err
}
