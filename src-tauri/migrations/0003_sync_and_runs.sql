CREATE TABLE repository_sync_progress (
    repository_id INTEGER PRIMARY KEY REFERENCES repositories(id) ON DELETE CASCADE,
    started_at TEXT NOT NULL,
    issue_page INTEGER,
    pull_page INTEGER,
    retry_at TEXT
);

CREATE TABLE integration_requests (
    item_id INTEGER NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
    integration_id TEXT NOT NULL,
    action_id TEXT NOT NULL,
    revision TEXT NOT NULL,
    request_id TEXT NOT NULL UNIQUE,
    project_path TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY(item_id, integration_id, action_id, revision)
);

ALTER TABLE integration_runs ADD COLUMN external_kind TEXT NOT NULL DEFAULT 'thread';
