-- Threads of GitHub's notifications list that GitDeck has seen, for issues and
-- pull requests of connected repositories. Timestamps use the same RFC 3339
-- format as work_items.updated_at, so they compare as text.
--   repo                owner/repo in lowercase, as repositories.slug.
--   kind                issue or pull_request.
--   reason              GitHub's reason for the thread (mention, assign, author, ...).
--   updated_at          GitHub's time of the thread when its event was raised, or
--                       when it was first recorded; later changes without an event
--                       leave it.
--   latest_comment_url  a change on a known thread means a new comment.
--   event               the last event raised for the thread: mention, assign,
--                       review_requested or comment; NULL when none was raised.
--   raised_at           when that event was raised.
CREATE TABLE notification_threads (
    thread_id TEXT PRIMARY KEY,
    repo TEXT NOT NULL,
    kind TEXT NOT NULL,
    number INTEGER NOT NULL,
    title TEXT NOT NULL,
    reason TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    latest_comment_url TEXT,
    event TEXT,
    raised_at TEXT
);

-- One row: the notification switches and the state of the poll.
--   keep_running   closing the window hides it, so notifications keep arriving.
--   last_modified  the Last-Modified of the last list read, sent with the next request.
--   polled_at      when a list was last read; NULL until the first one, which
--                  records threads without raising anything.
CREATE TABLE notification_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 1,
    mention INTEGER NOT NULL DEFAULT 1,
    assign INTEGER NOT NULL DEFAULT 1,
    review_requested INTEGER NOT NULL DEFAULT 1,
    comment INTEGER NOT NULL DEFAULT 1,
    keep_running INTEGER NOT NULL DEFAULT 1,
    last_modified TEXT,
    polled_at TEXT
);

INSERT INTO notification_settings (id) VALUES (1);
