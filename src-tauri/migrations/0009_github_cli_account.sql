CREATE TABLE github_cli_account (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    login TEXT NOT NULL
);
