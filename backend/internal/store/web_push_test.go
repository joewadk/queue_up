package store

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"
	_ "time/tzdata"
)

func TestReminderWindow(t *testing.T) {
	zone, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		utc  string
		want bool
	}{
		{"2026-03-06T12:34:00Z", false}, // Friday, EST
		{"2026-03-06T12:35:00Z", true},
		{"2026-03-07T12:35:00Z", false}, // Saturday
		{"2026-03-09T11:35:00Z", true},  // Monday, EDT
		{"2026-03-09T12:04:00Z", true},
		{"2026-03-09T12:05:00Z", false},
	} {
		now, err := time.Parse(time.RFC3339, tc.utc)
		if err != nil {
			t.Fatal(err)
		}
		if reminderDue(now.In(zone), 455, 62) != tc.want {
			t.Errorf("wrong eligibility at %s", tc.utc)
		}
	}
}

// Use only a disposable migrated database. The test creates a temporary profile.
func TestReminderClaim(t *testing.T) {
	url := os.Getenv("QUEUE_UP_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set QUEUE_UP_TEST_DATABASE_URL to run PostgreSQL integration test")
	}
	ctx := context.Background()
	db, err := Open(url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	profile, created, err := db.BootstrapUser(ctx, fmt.Sprintf("reminder_%d", time.Now().UnixNano()), "America/New_York")
	if err != nil || !created {
		t.Fatalf("test user: %v", err)
	}
	defer db.pool.Exec(ctx, "DELETE FROM users WHERE id=$1", profile.UserID)
	minute := 455
	input := WebPushSubscriptionInput{UserID: profile.UserID, Endpoint: "https://example.invalid/" + profile.UserID, Minute: &minute, Days: 62, P256DH: "test", Auth: "test"}
	if err := db.SaveWebPushSubscription(ctx, input); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 14, 12, 35, 0, 0, time.UTC)
	list := func() []WebPushTarget {
		targets, err := db.ListDailyReminderTargets(ctx, now, 9, "")
		if err != nil {
			t.Fatal(err)
		}
		var matches []WebPushTarget
		for _, target := range targets {
			if target.UserID == profile.UserID {
				matches = append(matches, target)
			}
		}
		return matches
	}
	targets := list()
	if len(targets) != 1 {
		t.Fatal("expected one due reminder")
	}
	target := targets[0]
	for _, want := range []bool{true, false} {
		got, err := db.ClaimReminder(ctx, target)
		if err != nil || got != want {
			t.Fatalf("claim: got %v want %v, %v", got, want, err)
		}
	}
	if err := db.FinishReminder(ctx, target, false); err != nil {
		t.Fatal(err)
	}
	if ok, err := db.ClaimReminder(ctx, target); err != nil || !ok {
		t.Fatalf("retry: %v", err)
	}
	if err := db.FinishReminder(ctx, target, true); err != nil {
		t.Fatal(err)
	}
	if len(list()) != 0 {
		t.Fatal("already accepted")
	}
	now = now.AddDate(0, 0, 1)
	if len(list()) != 1 {
		t.Fatal("next day should be eligible")
	}
}
