-- The ETag of the first page of each stream, sent with the next incremental sync.
CREATE TABLE repository_etags (
    repository_id INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    stream TEXT NOT NULL,
    etag TEXT NOT NULL,
    PRIMARY KEY(repository_id, stream)
);
