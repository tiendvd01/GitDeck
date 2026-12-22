ALTER TABLE notification_settings ADD COLUMN issue_comment INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notification_settings ADD COLUMN changes_requested INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notification_settings ADD COLUMN approved INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notification_settings ADD COLUMN merged INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notification_settings ADD COLUMN request_removals INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notification_settings ADD COLUMN pull_mention INTEGER NOT NULL DEFAULT 0;

-- Preserve the previous merge preference and make other status updates opt-in.
UPDATE notification_settings SET merged = status_changes, status_changes = 0, last_modified = NULL;
