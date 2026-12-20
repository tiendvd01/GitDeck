ALTER TABLE work_items ADD COLUMN filter_metadata TEXT NOT NULL DEFAULT 'null';
ALTER TABLE repository_sync_progress ADD COLUMN filter_backfill INTEGER NOT NULL DEFAULT 0;

-- Revisit older items once so their new filter fields are populated too.
INSERT INTO repository_sync_progress (repository_id, started_at, issue_page, pull_page, filter_backfill)
SELECT id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 1, 1, 1 FROM repositories
WHERE last_synced_at IS NOT NULL OR id IN (SELECT repository_id FROM repository_sync_progress)
ON CONFLICT(repository_id) DO UPDATE SET issue_page = 1, pull_page = 1, filter_backfill = 1;
DELETE FROM repository_etags;
