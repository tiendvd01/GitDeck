ALTER TABLE notification_settings ADD COLUMN account_login TEXT;

-- Earlier events were not verified against a personal reason or account.
DELETE FROM notification_threads;
UPDATE notification_settings SET last_modified = NULL, polled_at = NULL;
