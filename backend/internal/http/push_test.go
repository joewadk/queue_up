package http

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestWarmups(t *testing.T) {
	data, err := staticFS.ReadFile("static/stories.json")
	if err != nil {
		t.Fatal(err)
	}
	type round struct {
		Question, Explanation, Unit, Hint string
		Options                           []string
		Answer                            *int
	}
	var pack []struct {
		ID, Slug, Title, Prompt, Hint, Ask, Why, Level string
		Steps, Data                                    []string
		Solve                                          struct {
			Instruction, Retry string
			Options            []string
			Answer             []int
		}
		Explain, Stretch round
	}
	if err := json.Unmarshal(data, &pack); err != nil || len(pack) == 0 {
		t.Fatal("empty or invalid pack")
	}
	for i, story := range pack {
		if story.ID == "" || story.Slug == "" || story.Hint == "" || story.Ask == "" || story.Why == "" || len(story.Steps) == 0 || len(story.Data) == 0 {
			t.Errorf("incomplete story %d", i)
		}
		solve := story.Solve
		count := len(solve.Options)
		if solve.Instruction != "" {
			count = len(story.Data)
		} else if len(solve.Answer) != 1 || count < 2 {
			t.Errorf("%s needs one answer and multiple options", story.ID)
		}
		if story.Level == "" || solve.Retry == "" || len(solve.Answer) == 0 || story.Stretch.Hint == "" {
			t.Errorf("missing practice information in %s", story.ID)
		}
		seen := map[int]bool{}
		for _, index := range solve.Answer {
			if index < 0 || index >= count || seen[index] {
				t.Errorf("invalid selection index %d in %s", index, story.ID)
			}
			seen[index] = true
		}
		for _, step := range []round{story.Explain, story.Stretch} {
			if step.Question == "" || step.Explanation == "" || step.Answer == nil || *step.Answer < 0 ||
				(step.Unit == "" && (len(step.Options) < 2 || *step.Answer >= len(step.Options))) ||
				(step.Unit != "" && (len(step.Options) > 0 || *step.Answer > 99999)) {
				t.Errorf("invalid follow-up in %s: %s", story.ID, step.Question)
			}
		}
	}
}

func TestDailyStoryLinks(t *testing.T) {
	data, err := staticFS.ReadFile("static/interviews.json")
	if err != nil {
		t.Fatal(err)
	}
	var pack []struct {
		ID, Slug, Title, Prompt, Starter, Solution, Bug, Probe, Debug string
		Tests                                                         []json.RawMessage
		CaseIndex                                                     int
	}
	if err := json.Unmarshal(data, &pack); err != nil || len(pack) == 0 {
		t.Fatal("empty or invalid interviews")
	}
	links := map[string]bool{}
	for i, story := range pack {
		if story.ID == "" || story.Slug == "" || story.Prompt == "" || story.Starter == "" ||
			story.Solution == story.Bug || story.Probe == "" || story.Debug == "" ||
			story.CaseIndex < 0 || story.CaseIndex >= len(story.Tests) {
			t.Errorf("invalid interview %d", i)
		}
		day := time.Unix(int64(i)*86400, 0).UTC().Format(time.DateOnly)
		p, err := dailyStoryPayload(day)
		if err != nil || p.URL != "/app/?story="+story.ID || p.Body != story.Prompt || !strings.Contains(p.Title, story.Title) || links[p.URL] {
			t.Errorf("inconsistent or repeated notification %s at %s", p.URL, day)
		}
		links[p.URL] = true
	}
}

func TestInvalidSchedules(t *testing.T) {
	for _, body := range []string{`{"days":0}`, `{"days":128}`, `{"minute":1440}`, `{"minute":-1}`} {
		w := httptest.NewRecorder()
		handlePushSubscriptions(nil)(w, httptest.NewRequest("POST", "/", strings.NewReader(body)))
		if w.Code != 400 || !strings.Contains(w.Body.String(), "time") {
			t.Errorf("bad validation for %s: %s", body, w.Body)
		}
	}
}
