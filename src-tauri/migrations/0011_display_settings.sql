CREATE TABLE display_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    ui TEXT NOT NULL,
    code TEXT NOT NULL,
    code_size INTEGER,
    zoom REAL NOT NULL
);
