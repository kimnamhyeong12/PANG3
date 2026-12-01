-- Read-only review queries. Not executed against the production database.
-- Run only after confirming the database and schema. No row contents or tokens are selected.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '20s';
SET LOCAL lock_timeout = '3s';
SET LOCAL search_path = public;

-- Tables, columns and actual constraints: compare with DATA_DICTIONARY.md.
SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;
SELECT c.relname AS table_name, p.conname, p.contype,
       pg_get_constraintdef(p.oid) AS definition
FROM pg_constraint p JOIN pg_class c ON c.oid = p.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' ORDER BY c.relname, p.conname;
SELECT tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public' ORDER BY tablename, indexname;

-- Expected conditional indexes. Both present=true and valid=true are required.
SELECT expected.name, i.indexrelid IS NOT NULL AS present, COALESCE(i.indisvalid, false) AS valid
FROM (VALUES ('ux_compiled_reports_one_draft'), ('uk_one_personal_workspace')) expected(name)
LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || expected.name)
LEFT JOIN pg_index i ON i.indexrelid = c.oid;

SELECT count(*) AS report_families_with_multiple_drafts FROM (
 SELECT root_report_id FROM compiled_reports WHERE status = 'DRAFT' AND root_report_id IS NOT NULL
 GROUP BY root_report_id HAVING count(*) > 1
) duplicates;
SELECT count(*) AS duplicate_task_request_keys FROM (
 SELECT created_by_user_id, creation_request_key FROM task WHERE creation_request_key IS NOT NULL
 GROUP BY created_by_user_id, creation_request_key HAVING count(*) > 1
) duplicates;
SELECT count(*) AS duplicate_progress_request_keys FROM (
 SELECT task_id, creation_request_key FROM task_progress WHERE creation_request_key IS NOT NULL
 GROUP BY task_id, creation_request_key HAVING count(*) > 1
) duplicates;

-- R03: groups with no members, or leaders who are no longer members.
SELECT count(*) AS groups_without_members FROM work_groups g
WHERE NOT EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.group_id);
SELECT count(*) AS leaders_without_membership FROM work_groups g
WHERE NOT EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.group_id AND m.user_id = g.leader_id);

-- R05: dangling transfer references after task deletion.
-- Completed/rejected transfer history may deliberately retain a deleted task ID.
-- The next PENDING count is the actionable error; do not delete historical rows automatically.
SELECT count(*) AS orphan_transfer_items FROM task_transfer_items i
LEFT JOIN task t ON t.task_id = i.task_id WHERE t.task_id IS NULL;
SELECT count(DISTINCT r.id) AS pending_transfers_with_deleted_tasks
FROM task_transfer_requests r JOIN task_transfer_items i ON i.request_id = r.id
LEFT JOIN task t ON t.task_id = i.task_id
WHERE r.status = 'PENDING' AND t.task_id IS NULL;

-- R07: more than one personal workspace per account (do not add a global leader UNIQUE).
SELECT count(*) AS owners_with_duplicate_personal_groups FROM (
 SELECT leader_id FROM work_groups WHERE is_personal = true GROUP BY leader_id HAVING count(*) > 1
) duplicates;

-- D02: two representations of the current assignee disagree.
SELECT count(*) AS mismatched_assignments
FROM task t JOIN task_assignments a ON a.task_id = t.task_id AND a.group_id = t.group_id
WHERE t.current_assignee_user_id IS DISTINCT FROM a.assignee_id;

-- Logical references without a JPA relationship.
SELECT count(*) AS orphan_project_place_references FROM task t
LEFT JOIN project_places p ON p.place_id = t.project_place_id
WHERE t.project_place_id IS NOT NULL AND p.place_id IS NULL;
SELECT count(*) AS performer_references_without_user FROM task_progress p
LEFT JOIN users u ON u.user_id = p.performed_by_user_id
WHERE p.performed_by_user_id IS NOT NULL AND u.user_id IS NULL;

-- Tied timestamps: task_progress supports historical records; do not treat every multi-row task as a duplicate.
SELECT count(*) AS tasks_with_tied_latest_timestamp FROM (
 SELECT p.task_id FROM task_progress p
 WHERE p.created_at = (SELECT max(q.created_at) FROM task_progress q WHERE q.task_id = p.task_id)
 GROUP BY p.task_id HAVING count(*) > 1
) ties;

ROLLBACK;
