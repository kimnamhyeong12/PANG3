-- Apply to the intended PostgreSQL database before deploying the new backend.
-- No existing task/report rows are deleted or merged.
BEGIN;
ALTER TABLE task ADD COLUMN IF NOT EXISTS version bigint NOT NULL DEFAULT 0;
ALTER TABLE task ADD COLUMN IF NOT EXISTS creation_request_key varchar(80);
ALTER TABLE task ADD COLUMN IF NOT EXISTS creation_request_hash varchar(64);
ALTER TABLE task_progress ADD COLUMN IF NOT EXISTS creation_request_key varchar(80);
ALTER TABLE task_progress ADD COLUMN IF NOT EXISTS creation_request_hash varchar(64);
CREATE UNIQUE INDEX IF NOT EXISTS uk_task_creation_request ON task(created_by_user_id, creation_request_key);
CREATE UNIQUE INDEX IF NOT EXISTS uk_progress_creation_request ON task_progress(task_id, creation_request_key);
-- Existing duplicate personal workspaces need a reviewed data migration, never an automatic delete.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM work_groups WHERE is_personal = true GROUP BY leader_id HAVING count(*) > 1) THEN
  RAISE EXCEPTION 'Duplicate personal workspaces exist. Review and consolidate references before applying this index.';
 END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uk_one_personal_workspace ON work_groups(leader_id) WHERE is_personal = true;
COMMIT;
