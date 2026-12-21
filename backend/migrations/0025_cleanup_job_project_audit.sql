-- Preserve the target project UUID in completed cleanup-job audit history.
-- The worker verifies the job lease and deletes the project in one transaction;
-- retaining project_id must not be coupled to the project row's lifetime.
ALTER TABLE imago_cleanup_jobs
    DROP CONSTRAINT IF EXISTS imago_cleanup_jobs_project_id_fkey;

COMMENT ON COLUMN imago_cleanup_jobs.project_id IS
    'Historical Imago project identifier for cleanup audit; intentionally not a foreign key.';
