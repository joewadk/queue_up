-- Bit 0 is Sunday. NULL minutes preserve the global hour for older clients.
ALTER TABLE web_push_subscriptions
    ADD COLUMN IF NOT EXISTS reminder_minute SMALLINT CHECK (reminder_minute BETWEEN 0 AND 1439),
    ADD COLUMN IF NOT EXISTS reminder_days SMALLINT NOT NULL DEFAULT 127 CHECK (reminder_days BETWEEN 1 AND 127),
    ADD COLUMN IF NOT EXISTS last_reminder_date DATE,
    ADD COLUMN IF NOT EXISTS claimed_until TIMESTAMPTZ;

-- Preserve the daily limit for subscriptions already notified before upgrade.
UPDATE web_push_subscriptions s
SET last_reminder_date = prev.last_sent
FROM (
    SELECT user_id, MAX(notification_date) AS last_sent
    FROM web_push_notification_log WHERE notification_kind = 'daily_queue'
    GROUP BY user_id
) prev
WHERE s.user_id = prev.user_id AND s.last_reminder_date IS NULL
    AND s.created_at <= (SELECT MAX(sent_at) FROM web_push_notification_log
        WHERE user_id = s.user_id AND notification_kind = 'daily_queue');
