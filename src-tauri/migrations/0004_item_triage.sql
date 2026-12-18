-- Local inbox state for a work item. Timestamps use the same RFC 3339 format
-- as work_items.updated_at, so they compare as text.
--   pinned_at      when the item was pinned; NULL when it is not pinned.
--   archived_at    the item's updated_at when it was archived. The item stays
--                  hidden until it is updated after that.
--   snoozed_until  hidden until this time; kept after it passes, so the inbox
--                  can say the snooze ended, until the item is opened.
--   seen_at        the item's updated_at when it was last opened. The item is
--                  unread when it has changed since, or has never been seen.
CREATE TABLE item_triage (
    item_id INTEGER PRIMARY KEY REFERENCES work_items(id) ON DELETE CASCADE,
    pinned_at TEXT,
    archived_at TEXT,
    snoozed_until TEXT,
    seen_at TEXT
);

-- Items synced before the inbox tracked reading count as read.
INSERT INTO item_triage (item_id, seen_at) SELECT id, updated_at FROM work_items;
