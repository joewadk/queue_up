# Queue Up: Mobile Interview Practice

Status: working design draft  
Date: November 5, 2026  
Product authority: [PRODUCT.md](../PRODUCT.md)

This document captures the agreed product direction and proposes the experience and architecture needed to deliver it. Screen organization, implementation choices, limits, and scheduling rules below are proposals unless explicitly described as confirmed. No implementation or device benchmark is implied.

## 1. Problem and outcome

Queue Up currently centers on a daily problem queue, external LeetCode practice, and desktop distraction enforcement. The new center is a resumable mobile interview-practice session.

A user on a train should be able to understand a problem, explain an approach, answer follow-ups, write pseudocode or Python, and investigate a failure. They must be able to stop when their train arrives and resume with their reasoning intact. Poor connectivity must not erase progress or prevent downloaded practice.

Success means useful learning with little setup and typing: the user can explain why an algorithm works, predict its execution, locate a bug, and verify a fix. Accepted code alone is insufficient evidence of these skills.

### Confirmed requirements

- Mobile is primary; desktop enforcement is optional.
- Reasoning is the default, with full coding available.
- Interview-style follow-ups are desirable.
- Tracing and hypothesis-driven debugging are core exercises.
- Phone input needs shortcuts and templates, including linked lists, union-find, trees, and tries.
- Web delivery, offline capability, inexpensive hosting, and a redesigned recommendation policy are required directions.

### Initial scope boundaries

Propose Python as the first executable language and a small, curated, fully tested problem pack. Do not initially reproduce the full LeetCode judge, add live voice interviewing, run an on-device language model, or replace the desktop client. Official LeetCode acceptance remains an external result.

## 2. Primary journey

1. Open Practice and resume unfinished work, or start one recommended session.
2. Read the prompt and examples without exposing the intended technique.
3. Explain an approach in short prose or bullets.
4. Answer an interviewer follow-up that probes the actual explanation.
5. Express the approach as pseudocode, then optionally implement Python.
6. Predict an output or selected state before executing.
7. Run tests or trace execution; inspect where actual state diverges from the prediction.
8. State a debugging hypothesis, edit, and verify with relevant cases.
9. End or pause the session; record learning evidence and preserve the exact continuation point.

The sequence is guidance, not a locked wizard. Users may move directly to code, return to the prompt, skip a reflection, or run normally. Challenge mode encourages explanation without trapping the user in mandatory text entry.

## 3. Information architecture and iOS behavior

Proposed bottom tabs:

| Surface | Purpose |
| --- | --- |
| Practice | Continue current work or start one suggested session |
| Library | Search, choose topics, and manage downloaded problems |
| Progress | Review learning evidence and past sessions |

Keep profile and settings behind an account control. Do not place a dashboard or three-problem checklist ahead of the active task.

Within a session, provide Problem, Approach, and Code views. Preserve cursor position, scroll position, notes, active test, and selected view. Open the prompt or an example in a dismissible sheet from the editor. Interview questions appear in context; reading a long chat history must not be necessary to continue.

When the keyboard is visible, prioritize the editor, its accessory row, and the current action; allow global navigation to recede. Respect safe areas and native scrolling. Use touch targets of at least 44 CSS pixels for primary controls, scalable text, visible focus, accessible labels, and reduced-motion support. Every hold or swipe shortcut has an ordinary tap alternative. Do not depend on hover or prevent browser zoom.

## 4. Interviewer and approach evaluation

Evaluate algorithmic reasoning rather than sentiment. A viable brute-force solution is valid even when an improvement is possible. Accept alternative correct approaches; request clarification when the explanation is ambiguous.

### Proposed bounded workflow

1. Receive the problem version, rubric, current explanation, previous answers, assistance history, and requested challenge level.
2. Check feasibility against constraints and identify missing assumptions or counterexamples.
3. Select one objective: clarification, correctness, invariant, complexity, or tradeoff.
4. Return structured feedback with an assessment, a concise justification, one follow-up, and uncertainty.
5. Validate the response format and display it without rewriting the user's work.

Start with a bounded evaluator workflow; introduce additional agent passes only if an evaluation set demonstrates benefit. Set a response timeout and cost budget. Do not send a model request on every keystroke. The user explicitly requests feedback or answers a follow-up.

Use small nudges before stronger hints. Avoid leading questions that disclose the solution. An uncertain evaluation cannot block progress. Late responses must attach to the revision they evaluated and must not overwrite newer feedback.

Example: after a hash-map proposal, ask what each entry represents; after pseudocode, ask why lookup precedes insertion. Follow-ups should adapt rather than repeat a fixed checklist.

### Offline behavior

Initial adaptive free-text evaluation requires connectivity. Offline sessions use prepared follow-ups, explicit self-checks, and deterministic execution exercises. Clearly distinguish prepared questions from AI feedback. Save a pending feedback request only when the user chooses it; request feedback on the relevant revision after reconnecting. AI failure leaves all editing and local execution available.

## 5. Efficient input and templates

### Editor accessory row

Provide indent, dedent, paired symbols, colon, undo, and Templates above the keyboard. Paired insertion places the cursor inside the pair. Preserve indentation on Enter and support Python block indentation. Avoid replacing a capable editor with a custom keyboard.

Tap Templates to browse. Hold Templates for recent or favorite items; holding is optional. If individual template buttons are shown, tap inserts the chosen default and hold opens variants. Show the insertion preview before a large snippet is committed.

| Template type | Examples | Assistance handling |
| --- | --- | --- |
| Interface scaffolding | `Solution`, method signature, imports | Available by default |
| Data representations | `ListNode`, `TreeNode`, trie node | Available by default unless their design is the task |
| Construction and display | List-to-linked-list, level-order tree builder, structure inspection | Available by default |
| Algorithm skeletons | Union-find interface, traversal loop skeleton | Explicit choice; record assistance |
| Complete algorithms | Path-compressed union-find, BFS, DFS, trie insert/search | Optional stronger assistance; record exactly what was inserted |

Interview relevance determines whether a template supplies the answer. Full union-find or trie operations are not universally neutral boilerplate. Never hide assistance or prohibit a learner from using it.

Insert at the cursor with matching indentation, editable named placeholders, Next/Previous field controls, collision handling for existing definitions, and a single undo operation. Reuse a matching helper rather than duplicate it. Template definitions and helper behavior are versioned with the runner.

### Other input reductions

- Accept concise bullets and pseudocode; allow the operating system's dictation where available without promising offline dictation.
- Use selections for bounded answers, but require a brief explanation where reasoning is the objective.
- For tracing, ask for changed values only; allow tapping a line or node to identify a divergence.
- Build test inputs with structured fields and example chips; raw input editing remains available.
- Keep the learner's own approach and pseudocode accessible while coding. Do not automatically turn them into a completed solution.

## 6. Prediction and debugging

The debugger teaches a repeatable loop:

1. Predict output or state.
2. Observe actual execution.
3. Identify the first divergence.
4. Explain a cause and propose a change.
5. Predict the change's effect.
6. Verify the failing case and a relevant additional case.

Show the current line, nearby code, call frame, and selected variables. Expand collections on demand. For linked lists and trees, visualize stable node identities and pointer relationships. For union-find, show parent relationships and changes. Visualizations must reflect captured state, not model-generated guesses.

Support Step, Continue, and stopping at a selected line. Stepping into helpers should be optional. Permit jumping over iterations and returning from a call. Keep full tracing optional outside focused exercises.

Proposed implementation: investigate Python tracing hooks inside the worker and emit bounded state snapshots. A worker alone does not provide debugger semantics. Prototype pause/resume, recursion, mutable-object identity, output volume, and tracing overhead before committing. A simpler initial option is a bounded recorded trace with user-paced playback; disclose that execution has already occurred. Label line events consistently as before-execution or after-execution, and use that convention in predictions.

Bound event count, collection previews, call depth, and execution duration. Explain when a trace is truncated. Never invent omitted execution state.

## 7. Offline execution and downloads

### Proposed architecture

- PWA interface and assets cached through a service worker.
- Version-pinned Pyodide candidate runtime and required standard-library dependencies downloaded explicitly.
- Python executes in a dedicated Web Worker, separate from the interface.
- Versioned problem packs include prompts, examples, signatures, tests, comparators, prepared questions, and required helpers.
- IndexedDB stores drafts, session state, evidence events, download manifests, and pending sync operations.

Pyodide is a candidate, not a selected or benchmarked runtime. Do not download the complete scientific package ecosystem. Test required modules and supported Python semantics against the selected runtime.

### Download experience

Offer “Keep my next sessions available offline,” show estimated size, and expose manual download/removal. Account for metered connections without assuming the browser can reliably identify Wi-Fi. Download to a staged version, verify required assets and a runner smoke test, and only then show Available offline. Keep the last working version until the replacement is complete. Storage-full and interrupted-download states need actionable recovery.

Reasoning sessions must not load Python unnecessarily. Offline coding requires both the problem pack and runtime; distinguish those readiness states. Do not automatically download a new runtime on every launch.

### Runner contract

Support `Solution` methods, approved imports, input conversion, fresh test inputs, helper classes, and problem-specific result comparison. Include mutation contracts, order-insensitive results, and floating-point tolerances where relevant. Stateful design problems need their own operation-sequence adapter and may be deferred from the first pack.

Run bounded tests sequentially and reset execution state between runs. Provide Stop and terminate/recreate the worker on timeout. Bound stdout, stderr, input sizes, and trace data. A worker is not a complete security sandbox; review Python-to-JavaScript bridging and prevent user code from accessing credentials or performing unintended network operations. Do not claim a hard per-worker memory limit without proving one in the chosen browser/runtime.

“Downloaded tests passed” is a local result. It is not equivalent to acceptance against LeetCode's hidden judge. Local timing is diagnostic rather than a comparable LeetCode performance ranking.

## 8. Persistence and synchronization

Persist code, approach, pseudocode, predictions, interview turns, selected view, cursor, and the next step. Save drafts locally as the user edits and flush at interaction boundaries; do not rely solely on close or background events. Execution must never be the only place a draft exists.

Show Saved on this iPhone, Sync pending, and Synced accurately. If local saving fails, keep the in-memory draft and expose copy/export immediately. Request persistent storage where supported, but do not promise that browser storage cannot be cleared.

Use append-only evidence events with unique IDs, client sequence, occurrence time, and problem/runtime version. Server ingestion must be idempotent and tolerate retries. Keep drafts revisioned; when different devices edit the same revision, preserve both versions and offer a choice rather than silently overwriting. Account changes must isolate local data.

Resume the latest saved checkpoint after suspension or worker loss. Discard incomplete execution state and rerun from saved code when necessary. Session progress must not depend on server availability or a LeetCode submission URL.

## 9. Recommendations and learning evidence

### Current behavior

`backend/internal/store/recommendation.go` selects up to three daily problems, filters selected tags, excludes recently completed problems for seven days, favors unseen problems, then sorts by catalog rank before difficulty. It does not estimate individual recall or separately measure reasoning and implementation.

### Proposed policy

Recommend a practice activity and its objective, not only a problem. Start with transparent rules and versioned parameters rather than a learned ranking model.

1. Offer unfinished work without forcing its continuation.
2. Determine eligible activities from downloaded availability, supported runner features, user topic goals, and optional time/mode preferences.
3. Prioritize due reviews and weak skills, with space for new learning and topic variety.
4. Avoid immediate repetitive assignments unless the learner is explicitly repairing a misconception.
5. Explain the suggestion in one sentence without revealing the intended solution.

Track evidence for approach formation, explanation, tracing, implementation, diagnosis, and verification. Keep assistance level and evidence source alongside outcomes. An AI judgment, self-report, local test pass, and verified external acceptance have different evidential strength. They must not collapse into one completion bit.

Store a per-user review state for a problem or learning objective: last practice, outcome, assistance, next review date, and policy version. Begin with conservative configurable intervals; select exact intervals after pilot observations. Concept-level generalization is weaker evidence than independent success on a new problem. Do not treat interruptions or lack of connectivity as failures. Do not equate typing time with learning difficulty.

Offline selection operates over a downloaded candidate pool and local evidence. Syncing reconciles evidence and future recommendations without changing the active problem. A missed day should not create a mandatory backlog.

## 10. Proposed data and API changes

Add separate entities for versioned problem packs, practice sessions, draft revisions, learning events, review state, and structured feedback requests/results. Maintain the existing completion record for its existing external-submission purpose.

Proposed API responsibilities:

- Fetch candidate activities and versioned pack manifests.
- Download pack contents and check compatibility.
- Upsert versioned session drafts with conflict detection.
- Ingest batches of idempotent practice events.
- Request bounded interview feedback for a specific revision.
- Retrieve synchronized progress and updated review state.

Endpoint names and schema details remain open. Do not route offline progress through `RecordCompletion`, which currently requires the sanitizer webhook. Preserve compatibility for the existing desktop queue while introducing practice sessions alongside it.

## 11. Hosting, bandwidth, and phone budgets

Prefer static delivery for the interface, runtime, and problem packs. Retain Go/Postgres for account sync and server recommendations when required. Provider selection is open; previous free-tier suggestions were options, not deployment decisions. Adaptive AI introduces a separate per-session cost that must be measured and bounded. Background reminders need a scheduler that remains available even if the API host sleeps.

Earlier estimates of 10–30 MB initial downloads and under 50 MB initial storage are provisional planning ranges, not accepted performance claims. Measure transfer-compressed bytes separately from stored bytes. Report runtime version and included dependencies.

Measure on an identified iPhone/iOS combination: cold and warm launch, runtime initialization, first test result, trace overhead, representative memory, interrupted-session recovery, and a normal practice session's battery/thermal behavior. Choose release budgets from those results. Large test suites and memory-heavy problems can be excluded from mobile execution while remaining available for reasoning.

## 12. Delivery stages and acceptance

### Stage 1: Offline practice foundation

One curated problem pack, reasoning/pseudocode/Python drafts, keyboard tools, initial templates, local test execution, offline readiness, and checkpoint recovery.

Acceptance: download while online; enable airplane mode; cold-open the Home Screen site; read, edit, run, pause, reopen, and retain work. Test interrupted downloads, unavailable storage, syntax errors, infinite loops, and runtime reloads. No offline action depends on the backend.

### Stage 2: Trace and debugging exercises

Prediction prompts, bounded actual execution traces, state inspection, and a hypothesis/verification loop. Start with arrays/hash maps, then add node-based structures.

Acceptance: a known buggy solution produces the correct captured divergence; user predictions remain distinguishable from actual state; truncation is explicit; stopping execution preserves drafts. Confirm the interaction remains usable with the phone keyboard open.

### Stage 3: Interview feedback and recommendation policy

Bounded online approach/pseudocode evaluation, adaptive follow-ups, assistance-aware evidence, review dates, and offline candidate selection.

Acceptance: evaluate a curated set containing correct alternative approaches, brute force, ambiguous explanations, subtle incorrect solutions, and requests for hints. Measure misleading feedback and unwanted answer disclosure. Network failure leaves practice usable. Suggestions explain their objective and do not replace active work.

### Stage 4: Cross-device continuity

Authenticated sync, preserved conflict versions, desktop handoff, and optional focus enforcement integration.

Acceptance: duplicate and reordered sync batches do not duplicate evidence; concurrent edits preserve both drafts; switching devices resumes meaningful context; account switching does not expose another user's data.

## 13. Open decisions before implementation

Future personal-preparation extensions for one year of experience, including system design and AI-assisted repository exercises, are tracked separately in [the backlog](backlog.md). They do not expand the committed mobile foundation stages above.

1. Which small problem set and legally usable prompts/tests form the first complete offline pack?
2. Which iPhone and iOS versions define the first device acceptance targets?
3. Does the first release include online AI feedback, or prove offline execution and tracing first?
4. Can recorded trace playback meet the first learning goal, or is interactive paused execution essential immediately?
5. Which authentication and hosting setup supports inexpensive sync and bounded AI usage?
6. Which templates count as default scaffolding for each exercise, and how is stronger help presented?

## 14. Technical references

- [Pyodide deployment](https://pyodide.org/en/stable/usage/downloading-and-deploying.html)
- [Pyodide Web Worker execution](https://pyodide.org/en/stable/usage/webworker.html)
- [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)

No claim about LeetCode's internal mobile implementation is used as a design dependency. Offline code execution in its official mobile app was not established during the investigation.
