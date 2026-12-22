CREATE TABLE repository_ai_actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    repository_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('issue', 'pull_request')),
    name TEXT NOT NULL,
    prompt TEXT NOT NULL
);

CREATE INDEX repository_ai_actions_repository ON repository_ai_actions (repository_id);
