-- Thread reasons do not identify an action or the person who performed it.
DROP TABLE notification_threads;

CREATE TABLE notification_events (
    event_id TEXT PRIMARY KEY,
    repository_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('issue', 'pull_request')),
    number INTEGER NOT NULL,
    title TEXT NOT NULL,
    event TEXT NOT NULL,
    actor TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    raised INTEGER NOT NULL
);

CREATE INDEX notification_events_by_item ON notification_events (repository_id, kind, number, updated_at DESC);

ALTER TABLE notification_settings ADD COLUMN review_activity INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notification_settings ADD COLUMN status_changes INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notification_settings ADD COLUMN started_at TEXT;
UPDATE notification_settings SET last_modified = NULL, polled_at = NULL;
