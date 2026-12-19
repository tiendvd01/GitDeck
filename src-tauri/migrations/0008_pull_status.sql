-- What the inbox knows about a pull request besides its page in the REST list.
--   requested_reviewers  JSON array of the logins asked to review.
--   review_decision      APPROVED, CHANGES_REQUESTED or REVIEW_REQUIRED; NULL when unknown.
--   checks               success, failure or pending for the last commit; NULL when unknown.
-- review_decision and checks are written on their own and leave updated_at
-- alone, so a CI result does not make an item unread.
ALTER TABLE work_items ADD COLUMN requested_reviewers TEXT NOT NULL DEFAULT '[]';
ALTER TABLE work_items ADD COLUMN review_decision TEXT;
ALTER TABLE work_items ADD COLUMN checks TEXT;
