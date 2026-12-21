# Queue Up Backend (Postgres Foundation)

This backend scaffold now powers the desktop agent MVP (mobile-focused clients are still next up) with local Postgres as the source of truth.

## Private iPhone preview

After connecting this PC and your iPhone to the same Tailscale network, run `./infra/preview-iphone.ps1` in PowerShell from the repository root. The script stages only the mobile files in a separate temporary directory and runs Tailscale Serve in the foreground. If prompted, enable HTTPS for the tailnet. Open the displayed address with `/app/` in Safari and install while online. After the Home Screen app shows **Ready offline**, stop the preview with Ctrl+C and test in Airplane Mode. The preview does not forward API calls.

## Run Postgres

From repo root:

```bash
docker compose -f infra/docker/docker-compose.yml up -d
```

The first startup automatically applies SQL files in `backend/migrations`.

For an existing volume, apply outstanding migrations in order without deleting data. For the mobile reminder update, run these from the repository root with the database running.

```bash
docker compose --env-file .env -f infra/docker/docker-compose.yml exec -T postgres psql -U queue_up -d queue_up -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/006_web_push_subscriptions.sql -f /docker-entrypoint-initdb.d/007_reminder_schedules.sql
docker compose --env-file .env -f infra/docker/docker-compose.yml up -d --build go-backend
```

## Run Backend

Run the provided bash script to start the backend:

```bash
./docker-up.sh
```

This script will spin up the Postgres database and the Go backend server using Docker Compose. Ensure Docker is installed and running on your system.

## Run API (after Go is installed)

```bash
cd backend
go run ./cmd/api-server
```

Required env vars for submission sanitizer webhook (Java service):

```bash
export SUBMISSION_SANITIZER_WEBHOOK_URL="http://localhost:8090/v1/submissions/sanitize"
export SUBMISSION_SANITIZER_WEBHOOK_TIMEOUT_MS="3000"
```

`/v1/completions` now requires the sanitizer webhook to be configured and reachable.

Optional recommender fallback env vars (LeetCode API seed):

```bash
export LEETCODE_API_BASE_URL="https://leetcode-api-pied.vercel.app"
export LEETCODE_API_TIMEOUT_MS="4000"
```

Optional PWA push notification env vars:

```bash
cd backend
go run ./cmd/vapid-keys
export VAPID_PUBLIC_KEY="<generated public key>"
export VAPID_PRIVATE_KEY="<generated private key>"
export VAPID_SUBJECT="mailto:admin@example.com"
export PUSH_DAILY_REMINDER_HOUR="9"
```

Health check:

```bash
curl http://localhost:8080/health
```

## Current Endpoints

- `GET /health`
- `GET /v1/recommendation/today?user_id=<uuid>`
- `POST /v1/completions`
- `GET /v1/daily-queue?user_id=<uuid>&date=YYYY-MM-DD` (`date` optional)
- `GET /v1/concepts`
- `GET /v1/users/by-leetcode?username=<leetcode_username>`
- `POST /v1/users/bootstrap` (creates first-time local user after LeetCode username verification)
- `PUT /v1/users/{user_id}/concepts` (set preferred categories)
- `POST /v1/users/{user_id}/queue/refresh` (refresh today's queue)
- `GET /v1/users/{user_id}/history?limit=50` (recent completed problems)
- `GET /app/` (installable mobile PWA)
- `GET /v1/push/vapid-public-key`
- `POST /v1/push/settings` returns schedule, configuration and account time zone given `user_id` and the device's subscription `endpoint`.
- `POST /v1/push/subscriptions`
- `DELETE /v1/push/subscriptions`
- `POST /v1/users/{user_id}/push/test`
- `POST /v1/users/{user_id}/push/daily`

Example:

```bash
curl "http://localhost:8080/v1/recommendation/today?user_id=00000000-0000-0000-0000-000000000001"
```

Notes:

- Returns existing assignments for today if they already exist.
- Otherwise creates up to 3 assignments (`Easy` + `NEETCODE_150` seed).
- Prioritizes the user's selected concept preferences when available.

Completion example:

```bash
curl -X POST "http://localhost:8080/v1/completions" \
  -H "Content-Type: application/json" \
  -d "{\"user_id\":\"00000000-0000-0000-0000-000000000001\",\"problem_id\":1,\"timestamp\":\"2026-03-31T15:00:00Z\",\"source\":\"desktop\",\"verification\":\"manual\"}"
```

Webhook contract (for Java sanitizer):

- Request JSON:
  - `user_id` (string)
  - `problem_id` (number)
  - `expected_slug` (string)
  - `submission_url` (string)
- Response JSON:
  - `valid` (boolean)
  - `sanitized_submission_url` (string)
  - `reason` (string, optional; used when `valid=false`)

Daily queue with completion checkbox state:

```bash
curl "http://localhost:8080/v1/daily-queue?user_id=00000000-0000-0000-0000-000000000001"
```

## Mobile PWA + iPhone Push

The backend serves the mobile PWA at `/app/`. Practice is available without a profile.

iPhone Web Push requires the app to be installed as a Home Screen web app and served over HTTPS. Localhost is useful for desktop testing, but it will not deliver real iPhone notifications.

On iPhone, open the HTTPS site in Safari, choose Share → Add to Home Screen, then launch from the icon while online. Wait for **Ready offline**. Under Problems you can check how many exercises were saved. If a download is incomplete, reconnect and reload. The browser may clear stored site data.

The service worker caches 321 interviews, 16 warm-ups and the Python runtime. Open Problems to search by name, variation or topic. The difficulty filter reflects the original catalog entry. Paired exercises have separate drafts. Each uses its companion’s solution as a debugging exercise, with a counterexample in case 2.

The pack includes two variations for each of 157 families and preserves the original seven interviews and their IDs. The families cover the 153 distinct slugs from the seeded database plus Encode and Decode Strings, Walls and Gates, Rotting Oranges and Reconstruct Itinerary. The repeated union-find entry for Longest Consecutive Sequence shares its slug with the array version. The questions and small test cases are local practice material. With the PC off, a cached app can run the six to ten cases per problem, save drafts, and replay the first 250 line events of a selected case. Use print() for variable values. The follow-ups are written in advance and the approach is self-assessed.

The local runner uses the module and settrace WebAssembly files from `@micropython/micropython-webassembly-pyscript@1.28.0-6` with the upstream license in `static/micropython-LICENSE.txt`. A new worker per run has a 2 MiB Python heap and a five-second deadline. Only execute trusted code. The runtime has JavaScript interop and the worker is not a security sandbox. MicroPython support and these local tests differ from the LeetCode judge.

The service worker saves the entire practice pack. It checks the cached file list and retries missing files on reconnect. Increment `CACHE_NAME` in `service-worker.js` when changing the pack or app assets. Progress and notes are local to the browser profile. The app resumes the last problem on the same day. The daily rotation runs locally and is independent of coding assignments.

Open Queue once while connected to save the last queue and recent completions for that profile. Offline, the tab shows a timestamped snapshot. It refreshes when reopened online or when the connection returns while viewing the tab. LeetCode pages and submissions require a connection. The service worker leaves API calls alone.

In Reminders, choose a time and days, then choose a delivery method.

- **Queue Up push notifications** — Enter a username if prompted, then tap Turn on reminders.
- **ChatGPT reminders** — Copy the generated request into the ChatGPT mobile app, check the task confirmation and allow notifications. [Manage that task in ChatGPT](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt). The request includes the schedule and a link on HTTPS sites. No queue history, notes or profile ID are included. Queue Up cannot change or cancel this task.
- **Calendar event** — Download and import an independent recurring event. Calendar events follow local calendar time and must be managed in Calendar.

Push requires a running backend, VAPID keys and migrations through 007. The subscription body accepts optional `minute` (0–1439 after midnight in the user's account time zone) and `days` (1–127, Sunday bit 0 through Saturday bit 6). Older clients default to every day at `PUSH_DAILY_REMINDER_HOUR`. The server scans each minute, retries within 30 minutes on the same local date, and records provider acceptance per subscription. A skipped daylight-saving time may miss its window. The provider can delay delivery. An explicit daily send ignores the time and weekday but shares the daily limit. Use the separate test endpoint for a delivery check.

```bash
curl -X POST "https://your-backend.example.com/v1/users/<user_id>/push/daily"
```

### Updating the interview pack

The source is in [practice](practice/). Each family in `build.py` defines shared inputs, two problem statements, and Python implementations. A vertical bar separates alternate lines. The generator picks deterministic cases from the shared inputs, evaluates the reference code with CPython and saves the expected outputs in `internal/http/static/interviews.json`. It only executes trusted repository code. Regenerate from the repository root and bump the service worker cache version when changing the pack.

```sh
python backend/practice/build.py
python backend/practice/build.py --check
python backend/practice/test_pack.py
```

The independent Python tests check coverage, case diversity and selected answers with alternative algorithms. The browser test executes all solutions and all deliberately faulty variants in the offline MicroPython worker. Local tests do not establish acceptance on LeetCode.

### Offline regression test

With Playwright and its Chromium browser installed, run `node --test backend/tests/offline.test.cjs` from the repository root. The test starts a temporary loopback server and needs no database. It checks cold launch, saved answers and notes, every exercise, and recovery after a cached file goes missing.

## Schema & Problem Catalog

- `users` record the Clerk identity and timezone that every assignment references.
- `concepts` stores both topic and technique buckets, so the backend can label Arrays, Graphs, Queue, DFS, prefix sums, and the rest.
- `user_concept_preferences` captures what concept clusters the user selected so scheduler decisions can favor those buckets.
- `problems` is the seeded catalog. Each row keeps the `slug`, difficulty, canonical `url`, `source_set` tag (`NEETCODE_150` plus the DSU/Queue extras), deterministic `queue_rank`, and raw LeetCode `tags`, making it easy to grow the catalog with specialized sets (prefix sums, cumulative sums, segment trees) over time.
- `problem_concepts` maps problems to one or more concepts/techniques so assignments can cross-link multiple learning goals.
- `daily_assignments` enforces the “three problems/day” cap, records `position`, and tracks status transitions (`ASSIGNED`, `COMPLETED`, `SKIPPED`) for spaced repetition analytics.

The catalog currently leans on NeetCode 150 plus manual additions and is being expanded with more specialized problems (prefix sums, cumulative sums, etc.) as the database is curated.

## End-to-End Local Test Commands

1. Start/reset DB:
   - `docker compose -f infra/docker/docker-compose.yml down -v`
   - `docker compose -f infra/docker/docker-compose.yml up -d`
2. Run backend:
   - `cd backend`
   - `go mod tidy`
   - `go run ./cmd/api-server`
3. Check health:
   - `curl http://localhost:8080/health`
4. Generate today recommendation:
   - `curl "http://localhost:8080/v1/recommendation/today?user_id=00000000-0000-0000-0000-000000000001"`
5. Mark one as complete:
   - `curl -X POST "http://localhost:8080/v1/completions" -H "Content-Type: application/json" -d "{\"user_id\":\"00000000-0000-0000-0000-000000000001\",\"problem_id\":1,\"source\":\"desktop\",\"verification\":\"manual\"}"`
6. Verify mobile checkbox source endpoint:
   - `curl "http://localhost:8080/v1/daily-queue?user_id=00000000-0000-0000-0000-000000000001"`

## Why Postgres First

- Reliable source of truth for assignment history, concept preferences, and mastery progression.
- Needed for spaced repetition correctness and analytics.
- Redis can be added next for real-time pub/sub and caching once core logic is stable.
