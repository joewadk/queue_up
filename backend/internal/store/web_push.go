package store

import (
	"context"
	"fmt"
	"time"
)

type WebPushSubscriptionInput struct {
	UserID    string
	Endpoint  string
	P256DH    string
	Auth      string
	UserAgent string
	Minute    *int
	Days      int
}

type WebPushTarget struct {
	ID        int64
	Date      string
	UpdatedAt time.Time
	UserID    string
	Endpoint  string
	P256DH    string
	Auth      string
}

func (db *DB) SaveWebPushSubscription(ctx context.Context, input WebPushSubscriptionInput) error {
	var exists bool
	if err := db.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id = $1)`, input.UserID).Scan(&exists); err != nil {
		return fmt.Errorf("check user exists: %w", err)
	}
	if !exists {
		return ErrUserNotFound
	}

	if _, err := db.pool.Exec(ctx, `
		INSERT INTO web_push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, reminder_minute, reminder_days)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (endpoint) DO UPDATE
		SET user_id = EXCLUDED.user_id,
		    p256dh = EXCLUDED.p256dh,
		    auth = EXCLUDED.auth,
		    user_agent = EXCLUDED.user_agent,
		    reminder_minute = EXCLUDED.reminder_minute,
		    reminder_days = EXCLUDED.reminder_days,
		    last_reminder_date = CASE WHEN web_push_subscriptions.user_id = EXCLUDED.user_id THEN web_push_subscriptions.last_reminder_date END,
		    updated_at = NOW()
	`, input.UserID, input.Endpoint, input.P256DH, input.Auth, input.UserAgent, input.Minute, input.Days); err != nil {
		return fmt.Errorf("save web push subscription: %w", err)
	}
	return nil
}

func (db *DB) DeleteWebPushSubscription(ctx context.Context, endpoint string) error {
	if _, err := db.pool.Exec(ctx, `DELETE FROM web_push_subscriptions WHERE endpoint = $1`, endpoint); err != nil {
		return fmt.Errorf("delete web push subscription: %w", err)
	}
	return nil
}

func (db *DB) ListWebPushTargets(ctx context.Context, userID string) ([]WebPushTarget, error) {
	rows, err := db.pool.Query(ctx, `
		SELECT user_id::text, endpoint, p256dh, auth
		FROM web_push_subscriptions
		WHERE user_id = $1
		ORDER BY updated_at DESC
	`, userID)
	if err != nil {
		return nil, fmt.Errorf("query web push targets: %w", err)
	}
	defer rows.Close()

	targets := make([]WebPushTarget, 0)
	for rows.Next() {
		var target WebPushTarget
		if err := rows.Scan(&target.UserID, &target.Endpoint, &target.P256DH, &target.Auth); err != nil {
			return nil, fmt.Errorf("scan web push target: %w", err)
		}
		targets = append(targets, target)
	}
	if rows.Err() != nil {
		return nil, fmt.Errorf("iterate web push targets: %w", rows.Err())
	}
	return targets, nil
}

// A status lookup requires this device's private subscription endpoint.
func (db *DB) ReminderSettings(ctx context.Context, userID, endpoint string, defaultHour int) (string, int, int, bool, error) {
	var zone string
	var minute, days int
	var enabled bool
	err := db.pool.QueryRow(ctx, `
        SELECT u.timezone, COALESCE(s.reminder_minute, $3::int), COALESCE(s.reminder_days,127), s.id IS NOT NULL
        FROM users u LEFT JOIN web_push_subscriptions s ON u.id=s.user_id AND s.endpoint=$2
        WHERE u.id=$1`, userID, endpoint, defaultHour*60).Scan(&zone, &minute, &days, &enabled)
	return zone, minute, days, enabled, err
}

// Compare wall-clock minutes so the schedule follows the account through DST.
// Give a delayed server 30 minutes to catch up, without sending late-night nudges.
func reminderDue(local time.Time, minute, days int) bool {
	elapsed := local.Hour()*60 + local.Minute() - minute
	return days&(1<<local.Weekday()) != 0 && elapsed >= 0 && elapsed < 30
}

// A nonempty userID is an explicit send-now request, still subject to the daily limit.
func (db *DB) ListDailyReminderTargets(ctx context.Context, now time.Time, reminderHour int, userID string) ([]WebPushTarget, error) {
	rows, err := db.pool.Query(ctx, `
        SELECT s.id, u.id::text, u.timezone, s.endpoint, s.p256dh, s.auth, s.updated_at,
            COALESCE(s.reminder_minute,$1::int), s.reminder_days, COALESCE(s.last_reminder_date::text,'')
        FROM web_push_subscriptions s JOIN users u ON u.id=s.user_id
        WHERE ($2::text='' OR u.id::text=$2) AND (s.claimed_until IS NULL OR s.claimed_until <= NOW())`, reminderHour*60, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var targets []WebPushTarget
	for rows.Next() {
		var target WebPushTarget
		var zone, lastDate string
		var minute, days int
		if err := rows.Scan(&target.ID, &target.UserID, &zone, &target.Endpoint, &target.P256DH, &target.Auth, &target.UpdatedAt, &minute, &days, &lastDate); err != nil {
			return nil, err
		}
		loc, err := time.LoadLocation(zone)
		if err != nil {
			loc = time.UTC
		}
		local := now.In(loc)
		target.Date = local.Format(time.DateOnly)
		if target.Date != lastDate && (userID != "" || reminderDue(local, minute, days)) {
			targets = append(targets, target)
		}
	}
	return targets, rows.Err()
}

// Claim only immediately before sending. A crashed sender's lease expires.
func (db *DB) ClaimReminder(ctx context.Context, t WebPushTarget) (bool, error) {
	res, err := db.pool.Exec(ctx, `UPDATE web_push_subscriptions SET claimed_until=NOW()+INTERVAL '2 minutes'
        WHERE id=$1 AND updated_at=$2 AND last_reminder_date IS DISTINCT FROM $3::date
        AND (claimed_until IS NULL OR claimed_until <= NOW())`, t.ID, t.UpdatedAt, t.Date)
	return res.RowsAffected() == 1, err
}

func (db *DB) FinishReminder(ctx context.Context, t WebPushTarget, sent bool) error {
	_, err := db.pool.Exec(ctx, `UPDATE web_push_subscriptions SET claimed_until=NULL,
        last_reminder_date=CASE WHEN $2 THEN $3::date ELSE last_reminder_date END
        WHERE id=$1 AND user_id=$4`, t.ID, sent, t.Date, t.UserID)
	return err
}
