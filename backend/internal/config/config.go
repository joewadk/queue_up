package config

import (
	"os"
	"strconv"
	"time"
)

type Config struct {
	HTTPAddr                          string
	DatabaseURL                       string
	SubmissionSanitizerWebhookURL     string
	SubmissionSanitizerWebhookTimeout time.Duration
	LeetCodeAPIBaseURL                string
	LeetCodeAPITimeout                time.Duration
	VAPIDPublicKey                    string
	VAPIDPrivateKey                   string
	VAPIDSubject                      string
	DailyReminderHour                 int
}

// load in the env vars
func Load() Config {
	return Config{
		HTTPAddr:                          envOrDefault("HTTP_ADDR", ":8080"),
		DatabaseURL:                       envOrDefault("DATABASE_URL", "postgres://queue_up@localhost:5432/queue_up?sslmode=disable"),
		SubmissionSanitizerWebhookURL:     envOrDefault("SUBMISSION_SANITIZER_WEBHOOK_URL", ""),
		SubmissionSanitizerWebhookTimeout: envDurationOrDefault("SUBMISSION_SANITIZER_WEBHOOK_TIMEOUT_MS", 3000*time.Millisecond),
		LeetCodeAPIBaseURL:                envOrDefault("LEETCODE_API_BASE_URL", "https://leetcode-api-pied.vercel.app"),
		LeetCodeAPITimeout:                envDurationOrDefault("LEETCODE_API_TIMEOUT_MS", 4000*time.Millisecond),
		VAPIDPublicKey:                    envOrDefault("VAPID_PUBLIC_KEY", ""),
		VAPIDPrivateKey:                   envOrDefault("VAPID_PRIVATE_KEY", ""),
		VAPIDSubject:                      envOrDefault("VAPID_SUBJECT", "mailto:admin@queue-up.local"),
		DailyReminderHour:                 envIntOrDefault("PUSH_DAILY_REMINDER_HOUR", 9),
	}
}

// helper function to read env vars with a default fallback
func envOrDefault(key, fallback string) string {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	return v
}

func envDurationOrDefault(key string, fallback time.Duration) time.Duration {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	ms, err := strconv.Atoi(v)
	if err != nil || ms <= 0 {
		return fallback
	}
	return time.Duration(ms) * time.Millisecond
}

func envIntOrDefault(key string, fallback int) int {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return parsed
}
