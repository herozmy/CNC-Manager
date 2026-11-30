ALTER TABLE user_session ADD COLUMN idle_timeout INTEGER NOT NULL DEFAULT 1;
-- Existing sessions did not opt in to a long login.
UPDATE user_session SET expires_at = MIN(expires_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 minutes'));
