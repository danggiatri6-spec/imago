-- Idempotent lifecycle cleanup queue for expired Creator trials and user-archived projects.
-- Imago-owned schema only. Existing jobs are classified as owner cleanup jobs.
ALTER TABLE imago_cleanup_jobs
    ADD COLUMN IF NOT EXISTS job_kind TEXT NOT NULL DEFAULT 'owner_cleanup'
        CHECK (job_kind IN ('owner_cleanup', 'project_cleanup')),
    ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES imago_projects(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS lock_token UUID,
    ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 12 CHECK (max_attempts > 0);

-- One live owner-wide cleanup job per owner. Completed jobs remain as audit history;
-- the partial unique index prevents concurrent duplicate pending/running jobs.
CREATE UNIQUE INDEX IF NOT EXISTS imago_cleanup_jobs_live_owner_unique
    ON imago_cleanup_jobs(owner_user_id, job_kind)
    WHERE project_id IS NULL AND status IN ('pending', 'running', 'failed');

CREATE UNIQUE INDEX IF NOT EXISTS imago_cleanup_jobs_live_project_unique
    ON imago_cleanup_jobs(project_id, job_kind)
    WHERE project_id IS NOT NULL AND status IN ('pending', 'running', 'failed');

CREATE INDEX IF NOT EXISTS imago_cleanup_jobs_claim_idx
    ON imago_cleanup_jobs(status, available_at, created_at)
    WHERE status IN ('pending', 'failed');

-- A trial can be queued exactly once, while its effective role changes immediately
-- through auth.effective() based on trial_ends_at (no worker required for access control).
ALTER TABLE imago_creator_entitlements
    ADD COLUMN IF NOT EXISTS cleanup_enqueued_at TIMESTAMPTZ;
