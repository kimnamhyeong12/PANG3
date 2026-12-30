-- 프로젝트 · 통합 보고서 테이블 (feature/project-report).
-- 서버가 켜질 때 ProjectReportSchema 가 PostgreSQL 에 자동으로 실행한다 (기존 테이블·데이터는 건드리지 않음).
-- 모든 문장은 여러 번 실행해도 같은 결과가 되도록 IF NOT EXISTS 로 쓴다.
CREATE TABLE IF NOT EXISTS projects (
    project_id bigserial PRIMARY KEY,
    group_id bigint NOT NULL REFERENCES work_groups(group_id),
    name varchar(100) NOT NULL,
    start_date date,
    end_date date,
    status varchar(20) NOT NULL DEFAULT 'ACTIVE',
    created_by_user_id bigint REFERENCES users(user_id),
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp
);
CREATE INDEX IF NOT EXISTS idx_projects_group ON projects(group_id);

CREATE TABLE IF NOT EXISTS compiled_reports (
    report_id bigserial PRIMARY KEY,
    project_id bigint NOT NULL REFERENCES projects(project_id),
    title varchar(200) NOT NULL,
    group_by varchar(20) NOT NULL DEFAULT 'adminDong',
    status varchar(20) NOT NULL DEFAULT 'DRAFT',
    version integer NOT NULL DEFAULT 1,
    root_report_id bigint,
    snapshot_json jsonb,
    created_by_user_id bigint REFERENCES users(user_id),
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp,
    finalized_at timestamp,
    finalized_by_user_id bigint REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS idx_compiled_reports_project ON compiled_reports(project_id);
CREATE INDEX IF NOT EXISTS idx_compiled_reports_root ON compiled_reports(root_report_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_compiled_reports_root_version ON compiled_reports(root_report_id, version);
CREATE UNIQUE INDEX IF NOT EXISTS ux_compiled_reports_one_draft ON compiled_reports(root_report_id) WHERE status = 'DRAFT';

-- 보고서 기록(task_progress)이 지워지면 통합 보고서 항목도 같이 지운다
CREATE TABLE IF NOT EXISTS compiled_report_items (
    item_id bigserial PRIMARY KEY,
    report_id bigint NOT NULL REFERENCES compiled_reports(report_id) ON DELETE CASCADE,
    progress_id bigint NOT NULL REFERENCES task_progress(progress_id) ON DELETE CASCADE,
    sort_order integer NOT NULL DEFAULT 0,
    override_comment text,
    override_title varchar(200),
    override_photo_comments jsonb,
    added_by_user_id bigint,
    added_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT uk_compiled_report_items_report_progress UNIQUE (report_id, progress_id)
);
CREATE INDEX IF NOT EXISTS idx_compiled_report_items_progress ON compiled_report_items(progress_id);

-- 한 업무를 여러 프로젝트에 담기. 업무(task)가 지워지면 연결도 지운다
CREATE TABLE IF NOT EXISTS project_tasks (
    project_task_id bigserial PRIMARY KEY,
    project_id bigint NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
    task_id bigint NOT NULL REFERENCES task(task_id) ON DELETE CASCADE,
    linked_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT uk_project_tasks_project_task UNIQUE (project_id, task_id)
);
CREATE INDEX IF NOT EXISTS idx_project_tasks_task ON project_tasks(task_id);

-- Persistent destinations survive repeated task creation and deletion.
CREATE TABLE IF NOT EXISTS project_places (
 place_id bigserial PRIMARY KEY,
 project_id bigint NOT NULL REFERENCES projects(project_id),
 name varchar(255), road_address varchar(255), lat double precision, lng double precision,
 category varchar(255), sido varchar(255), sigungu varchar(255), admin_dong varchar(255)
);
CREATE INDEX IF NOT EXISTS idx_project_places_project ON project_places(project_id);
ALTER TABLE project_places ADD COLUMN IF NOT EXISTS created_by_user_id bigint REFERENCES users(user_id);
-- Attribute legacy places only where all linked visits agree on one creator.
UPDATE project_places p SET created_by_user_id=owners.creator
FROM (SELECT project_place_id,min(created_by_user_id) AS creator FROM task
      WHERE project_place_id IS NOT NULL GROUP BY project_place_id
      HAVING count(*)=count(created_by_user_id) AND count(DISTINCT created_by_user_id)=1) owners
WHERE p.place_id=owners.project_place_id AND p.created_by_user_id IS NULL;

CREATE TABLE IF NOT EXISTS account_erasure_files (
 path varchar(1500) PRIMARY KEY,
 created_at timestamp NOT NULL DEFAULT now()
);
ALTER TABLE task ADD COLUMN IF NOT EXISTS project_place_id bigint;
CREATE INDEX IF NOT EXISTS idx_task_project_place ON task(project_place_id);
ALTER TABLE task_progress ADD COLUMN IF NOT EXISTS work_stage_dates jsonb;

-- Run as schema owner before deploying billing code (runtime role has no DDL privilege).
ALTER TABLE users ADD COLUMN IF NOT EXISTS registered_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS trial_usage (
 user_id bigint PRIMARY KEY REFERENCES users(user_id),
 visits_used integer NOT NULL DEFAULT 0 CHECK(visits_used BETWEEN 0 AND 7),
 reports_used integer NOT NULL DEFAULT 0 CHECK(reports_used BETWEEN 0 AND 7)
);
CREATE TABLE IF NOT EXISTS play_receipts (
 token_hash varchar(64) PRIMARY KEY,
 user_id bigint NOT NULL REFERENCES users(user_id),
 purchase_token varchar(4096) NOT NULL,
 verified_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 active boolean NOT NULL,
 state varchar(255) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_play_receipts_user ON play_receipts(user_id);
CREATE TABLE IF NOT EXISTS subscription_access_grants (
 user_id bigint PRIMARY KEY REFERENCES users(user_id),
 expires_at timestamptz NOT NULL,
 reason varchar(255) NOT NULL
);

-- Global provider admission counters survive restarts and are never tied to an account.
CREATE TABLE IF NOT EXISTS external_api_usage (
 bucket varchar(200) PRIMARY KEY,
 used bigint NOT NULL DEFAULT 0 CHECK (used >= 0)
);
INSERT INTO external_api_usage(bucket,used) VALUES('kakao:1416343:gate',0) ON CONFLICT DO NOTHING;
-- Existing console usage on 2026-12-30: month 688, day <=14; reserve extra headroom.
INSERT INTO external_api_usage(bucket,used) VALUES('kakao:1416343:month:2026-12',10000) ON CONFLICT DO NOTHING;
INSERT INTO external_api_usage(bucket,used)
SELECT 'kakao:1416343:day:2026-12-30:' || product,100
FROM unnest(ARRAY['walk','car','car-destinations','car-origins','address','region','reverse','keyword','map-web','map-native','navigation']) AS product
ON CONFLICT DO NOTHING;
