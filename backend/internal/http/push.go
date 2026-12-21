package http

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"

	"queue_up/backend/internal/store"
)

type PushOptions struct {
	VAPIDPublicKey    string
	VAPIDPrivateKey   string
	VAPIDSubject      string
	DailyReminderHour int
}

type pushSubscriptionRequest struct {
	Minute       *int   `json:"minute"`
	Days         *int   `json:"days"`
	UserID       string `json:"user_id"`
	Endpoint     string `json:"endpoint"`
	Subscription struct {
		Endpoint string `json:"endpoint"`
		Keys     struct {
			P256DH string `json:"p256dh"`
			Auth   string `json:"auth"`
		} `json:"keys"`
	} `json:"subscription"`
}

func (o PushOptions) configured() bool {
	return strings.TrimSpace(o.VAPIDPublicKey) != "" && strings.TrimSpace(o.VAPIDPrivateKey) != ""
}

func (o PushOptions) reminderHour() int {
	if o.DailyReminderHour < 0 || o.DailyReminderHour > 23 {
		return 9
	}
	return o.DailyReminderHour
}

func handleVAPIDPublicKey(options PushOptions) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "method not allowed"})
			return
		}
		if !options.configured() {
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{
				"configured": false,
				"error":      "web push is not configured",
			})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"configured":       true,
			"vapid_public_key": options.VAPIDPublicKey,
		})
	}
}

func handleReminderSettings(db *store.DB, options PushOptions) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, 405, map[string]string{"error": "method not allowed"})
			return
		}
		var req pushSubscriptionRequest
		if json.NewDecoder(r.Body).Decode(&req) != nil || req.UserID == "" {
			writeJSON(w, 400, map[string]string{"error": "user_id required"})
			return
		}
		zone, minute, days, enabled, err := db.ReminderSettings(r.Context(), req.UserID, req.Endpoint, options.reminderHour())
		if err != nil {
			writeJSON(w, 503, map[string]string{"error": "Could not load this device’s reminder. Try refreshing."})
			return
		}
		writeJSON(w, 200, map[string]any{"enabled": enabled, "minute": minute, "days": days, "timezone": zone, "configured": options.configured()})
	}
}

func handlePushSubscriptions(db *store.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPost:
			var req pushSubscriptionRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]any{"error": "invalid json body"})
				return
			}
			endpoint := strings.TrimSpace(req.Subscription.Endpoint)
			if endpoint == "" {
				endpoint = strings.TrimSpace(req.Endpoint)
			}
			days := 127
			if req.Days != nil {
				days = *req.Days
			}
			if days < 1 || days > 127 || (req.Minute != nil && (*req.Minute < 0 || *req.Minute > 1439)) {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Choose a valid time and at least one day."})
				return
			}
			input := store.WebPushSubscriptionInput{
				Minute: req.Minute, Days: days,
				UserID:    strings.TrimSpace(req.UserID),
				Endpoint:  endpoint,
				P256DH:    strings.TrimSpace(req.Subscription.Keys.P256DH),
				Auth:      strings.TrimSpace(req.Subscription.Keys.Auth),
				UserAgent: r.UserAgent(),
			}
			if input.UserID == "" || input.Endpoint == "" || input.P256DH == "" || input.Auth == "" {
				writeJSON(w, http.StatusBadRequest, map[string]any{"error": "user_id, endpoint, p256dh, and auth are required"})
				return
			}
			ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
			defer cancel()
			if err := db.SaveWebPushSubscription(ctx, input); err != nil {
				if errors.Is(err, store.ErrUserNotFound) {
					writeJSON(w, http.StatusNotFound, map[string]any{"error": "user not found"})
					return
				}
				writeJSON(w, http.StatusInternalServerError, map[string]any{"error": err.Error()})
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"status": "ok"})

		case http.MethodDelete:
			var req pushSubscriptionRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]any{"error": "invalid json body"})
				return
			}
			endpoint := strings.TrimSpace(req.Endpoint)
			if endpoint == "" {
				endpoint = strings.TrimSpace(req.Subscription.Endpoint)
			}
			if endpoint == "" {
				writeJSON(w, http.StatusBadRequest, map[string]any{"error": "endpoint is required"})
				return
			}
			ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
			defer cancel()
			if err := db.DeleteWebPushSubscription(ctx, endpoint); err != nil {
				writeJSON(w, http.StatusInternalServerError, map[string]any{"error": err.Error()})
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"status": "ok"})

		default:
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "method not allowed"})
		}
	}
}

func handleUserTestPush(db *store.DB, options PushOptions) func(http.ResponseWriter, *http.Request, string) {
	return func(w http.ResponseWriter, r *http.Request, userID string) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "method not allowed"})
			return
		}
		payload := pushPayload{
			Title: "Queue Up notifications are ready",
			Body:  "Tap to open your practice session.",
			URL:   "/app/",
			Tag:   "queue-up-test",
		}
		sent, err := sendUserPush(r.Context(), db, options, userID, payload)
		if err != nil {
			writePushError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "sent": sent})
	}
}

func handleUserDailyPush(db *store.DB, options PushOptions) func(http.ResponseWriter, *http.Request, string) {
	return func(w http.ResponseWriter, r *http.Request, userID string) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "method not allowed"})
			return
		}
		sent, err := sendReminders(r.Context(), db, options, userID)
		if err != nil {
			writePushError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "sent": sent})
	}
}

func sendUserPush(ctx context.Context, db *store.DB, options PushOptions, userID string, payload pushPayload) (int, error) {
	if !options.configured() {
		return 0, fmt.Errorf("web push is not configured")
	}
	targets, err := db.ListWebPushTargets(ctx, userID)
	if err != nil {
		return 0, err
	}
	if len(targets) == 0 {
		return 0, fmt.Errorf("no push subscriptions found for user")
	}
	return sendPushToTargets(ctx, db, options, targets, payload)
}

func sendPushToTargets(ctx context.Context, db *store.DB, options PushOptions, targets []store.WebPushTarget, payload pushPayload) (int, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return 0, fmt.Errorf("marshal push payload: %w", err)
	}

	sent := 0
	var firstErr error
	for _, target := range targets {
		sub := &webpush.Subscription{
			Endpoint: target.Endpoint,
			Keys: webpush.Keys{
				P256dh: target.P256DH,
				Auth:   target.Auth,
			},
		}
		sendCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
		resp, err := webpush.SendNotificationWithContext(sendCtx, body, sub, &webpush.Options{
			// webpush-go v1.3.0 adds the mailto prefix.
			Subscriber:      strings.TrimPrefix(options.VAPIDSubject, "mailto:"),
			VAPIDPublicKey:  options.VAPIDPublicKey,
			VAPIDPrivateKey: options.VAPIDPrivateKey,
			TTL:             1800,
		})
		cancel()
		if resp != nil {
			if resp.StatusCode/100 != 2 {
				err = fmt.Errorf("push provider returned HTTP %d", resp.StatusCode)
			}
			_ = resp.Body.Close()
			if resp.StatusCode == http.StatusGone || resp.StatusCode == http.StatusNotFound {
				_ = db.DeleteWebPushSubscription(ctx, target.Endpoint)
			}
		}
		if err != nil {
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		sent++
	}
	return sent, firstErr
}

func StartDailyReminderLoop(ctx context.Context, db *store.DB, options PushOptions) {
	if !options.configured() {
		return
	}
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()

		runDailyReminderPass(ctx, db, options)
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				runDailyReminderPass(ctx, db, options)
			}
		}
	}()
}

func runDailyReminderPass(ctx context.Context, db *store.DB, options PushOptions) {
	if _, err := sendReminders(ctx, db, options, ""); err != nil {
		log.Printf("daily reminder: %v", err)
	}
}

func sendReminders(ctx context.Context, db *store.DB, options PushOptions, userID string) (int, error) {
	if !options.configured() {
		return 0, fmt.Errorf("web push is not configured")
	}
	targets, err := db.ListDailyReminderTargets(ctx, time.Now(), options.reminderHour(), userID)
	if err != nil {
		return 0, err
	}
	var firstErr error
	total := 0
	for _, target := range targets {
		sent, err := sendReminder(ctx, db, options, target)
		if err != nil && firstErr == nil {
			firstErr = err
		}
		total += sent
	}
	return total, firstErr
}

func sendReminder(ctx context.Context, db *store.DB, options PushOptions, target store.WebPushTarget) (int, error) {
	payload, err := dailyStoryPayload(target.Date)
	if err != nil {
		return 0, err
	}
	claimed, err := db.ClaimReminder(ctx, target)
	if err != nil || !claimed {
		return 0, err
	}
	sent, err := sendPushToTargets(ctx, db, options, []store.WebPushTarget{target}, payload)
	return sent, errors.Join(err, db.FinishReminder(ctx, target, sent > 0))
}

type pushPayload struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url"`
	Tag   string `json:"tag"`
}

// Decode the embedded reminder fields only once, regardless of subscriber count.
type interviewReminder struct{ ID, Title, Prompt string }

var interviewReminders = sync.OnceValues(func() ([]interviewReminder, error) {
	data, err := staticFS.ReadFile("static/interviews.json")
	if err != nil {
		return nil, err
	}
	var pack []interviewReminder
	if err := json.Unmarshal(data, &pack); err != nil || len(pack) == 0 {
		return nil, fmt.Errorf("invalid practice pack")
	}
	return pack, nil
})

// The phone uses the same date rotation offline, independent of coding completions.
func dailyStoryPayload(date string) (pushPayload, error) {
	day, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return pushPayload{}, err
	}
	stories, err := interviewReminders()
	if err != nil {
		return pushPayload{}, err
	}
	story := stories[day.Unix()/86400%int64(len(stories))]
	return pushPayload{
		Title: story.Title + " · Queue Up",
		Body:  story.Prompt,
		URL:   "/app/?story=" + story.ID,
		Tag:   "queue-up-daily",
	}, nil
}

func writePushError(w http.ResponseWriter, err error) {
	if errors.Is(err, store.ErrUserNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]any{"error": "user not found"})
		return
	}
	msg := err.Error()
	status := http.StatusInternalServerError
	if strings.Contains(msg, "not configured") || strings.Contains(msg, "no push subscriptions") {
		status = http.StatusServiceUnavailable
	}
	writeJSON(w, status, map[string]any{"error": msg})
}
