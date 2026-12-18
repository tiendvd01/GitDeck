CREATE TABLE repositories (
    id INTEGER PRIMARY KEY,
    provider TEXT NOT NULL DEFAULT 'github',
    host TEXT NOT NULL DEFAULT 'github.com',
    slug TEXT NOT NULL COLLATE NOCASE,
    web_url TEXT NOT NULL,
    default_branch TEXT NOT NULL,
    checkout_path TEXT,
    has_token INTEGER NOT NULL DEFAULT 0,
    last_synced_at TEXT,
    sync_error TEXT,
    UNIQUE(provider, host, slug)
);

CREATE TABLE work_items (
    id INTEGER PRIMARY KEY,
    repository_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('issue', 'pull_request')),
    remote_id TEXT NOT NULL,
    number INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    state TEXT NOT NULL,
    author TEXT,
    labels TEXT NOT NULL,
    assignees TEXT NOT NULL,
    url TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    base_ref TEXT,
    base_sha TEXT,
    head_sha TEXT,
    UNIQUE(repository_id, kind, remote_id)
);
CREATE INDEX work_items_by_repo ON work_items(repository_id, updated_at DESC);

CREATE TABLE board_columns (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    position INTEGER NOT NULL
);
INSERT INTO board_columns (title, position) VALUES ('Backlog', 0), ('In Progress', 1), ('Review', 2), ('Done', 3);

CREATE TABLE board_cards (
    item_id INTEGER PRIMARY KEY REFERENCES work_items(id) ON DELETE CASCADE,
    column_id INTEGER NOT NULL REFERENCES board_columns(id),
    position INTEGER NOT NULL
);
CREATE INDEX board_cards_by_column ON board_cards(column_id, position);

CREATE TABLE integration_runs (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
    integration_id TEXT NOT NULL,
    action_id TEXT NOT NULL,
    revision TEXT NOT NULL,
    external_id TEXT NOT NULL,
    external_url TEXT,
    project_path TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(item_id, integration_id, action_id, revision)
);
