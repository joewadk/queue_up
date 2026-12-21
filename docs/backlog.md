# Queue Up Backlog

## After the reminder MVP — Python practice on a phone

- [ ] Pair each hand-solved story with a Python method signature and examples. Let the learner translate their own reasoning into working code or practice reconstructing a few lines.
- [ ] Offer opt-in syntax help for indentation, colons, paired characters, loops and common data structures. Give line-specific feedback and let the learner correct the code before revealing an implementation.
- [ ] Compare an existing offline Python runtime with a smaller custom interpreter or syntax checker on an iPhone. Measure download size, memory, start time and compatibility before choosing. Clearly distinguish parsing, local test results and external acceptance.
- [ ] Save code and predictions offline, then add bounded execution and stepping as described in the [practice design](mobile-practice-design.md).

The current MVP stops at the hand exercise and a link to the corresponding LeetCode problem.

## Personal interview preparation while working at Accenture

Status: proposed backlog; not part of the committed mobile MVP.

Confirmed context: the first user is preparing applications while working at Accenture and has approximately one year of experience. Target roles may include system design rounds or AI-assisted repository-based exercises. Exact companies, seniority expectations, interview formats, and dates remain open. Do not assume these formats occur at every employer.

### Product goal

Recommend the next useful preparation activity for an actual application, using the user's available time and device. Extend the existing explain/predict/investigate/verify loop across algorithms, system design, and repository work. Keep phone sessions short and resumable; carry implementation work to a computer.

### P0: Personal preparation plan

- [ ] Add a lightweight target-role record: company, role, job description or personal notes, known rounds, interview date if known, and preparation priorities.
- [ ] Mark interview-format information as confirmed, reported, or unknown, with source/date where available. Do not infer a company's process solely from its name or title.
- [ ] Offer a useful plan before interview dates are known; support studying before an application is submitted.
- [ ] Build a small personal curriculum spanning coding, explaining previous work, system design fundamentals, and repo debugging. Use role-specific priorities rather than a universal allocation.
- [ ] Recommend by available time, phone/computer access, offline readiness, upcoming rounds, due review, and observed weaknesses. Keep selection optional and explain each suggestion.
- [ ] Preserve one continuation point per exercise and let the user defer a session without recording failure.

Acceptance: a role can be recorded quickly; the user can start a relevant phone session, pause, and continue on a computer. A role with unknown rounds does not receive invented requirements. Study time allocation remains adjustable.

### P1: System design interview practice

- [ ] Start with bounded prompts and foundational tradeoffs appropriate to the selected role; challenge level is configurable rather than determined by years of experience alone.
- [ ] Exercise requirements clarification, API and data modeling, basic capacity estimates, request flow, bottlenecks, reliability, and explaining tradeoffs.
- [ ] Ask one follow-up at a time: clarify assumptions, introduce a constraint, or ask what fails. Evaluate the reasoning against stated requirements instead of a single reference architecture.
- [ ] Provide phone-friendly building blocks for client, API, worker, queue, cache, and database, with editable connections and short notes. Provide a text/list alternative to diagram manipulation.
- [ ] Offer short exercises such as choosing a schema, tracing one request, diagnosing duplicate delivery, or comparing two designs. Carry the same artifact into a longer desktop mock interview.
- [ ] Record evidence separately for clarification, modeling, estimation, failure analysis, and tradeoff explanation. Do not reward adding infrastructure without a requirement.
- [ ] Download prompts and prepared constraint changes for offline work. Adaptive interviewer feedback follows the existing online/offline distinction.

Acceptance: the user can explain a simple end-to-end design, respond to a changed requirement, and revisit the original assumptions. Feedback identifies a concrete reasoning gap without treating unnecessary complexity as sophistication.

### P1: AI-assisted repository exercises

- [ ] Begin with small, purpose-built, versioned practice repos. Include a failing test or observable bug, task brief, pinned baseline, and a reproducible verification command.
- [ ] Support code navigation, explaining an unfamiliar execution path, diagnosing a defect, implementing a small feature, and reviewing a patch produced by AI.
- [ ] Define the exercise's AI policy explicitly: unavailable, hints only, or full assistant. These are practice modes; match an actual interview's rules when known.
- [ ] Require the learner to state a hypothesis, select supporting evidence, review proposed changes, and choose verification. Avoid enforcing an explanation before every harmless action.
- [ ] Track attribution: user edits, AI proposals, accepted/rejected changes, and tests actually run. A passing test is scoped evidence, not proof of complete correctness.
- [ ] Use the phone for a guided repo map, selected code excerpts, trace/prediction questions, patch review, and deciding the next investigation. Show sufficient context and permit opening surrounding code.
- [ ] Hand implementation and multi-file navigation to a computer with the same task, notes, relevant files, and hypotheses ready to resume.
- [ ] Keep code-execution claims honest: the initial offline Python runner cannot execute arbitrary Go/Java repos, Docker services, or unavailable dependencies. Mark fixtures as read-only, locally runnable, or desktop-required.
- [ ] Prefer local desktop execution for the first implementation; remote disposable sandboxes are a later cost/operations decision.
- [ ] Use personal or public practice material. Do not require importing Accenture/client source, credentials, internal documents, or proprietary interview materials.

Acceptance: reproduce a seeded failure, explain the relevant code path, propose a focused patch, inspect an AI-generated mistake, and verify the result. Pausing on the phone and resuming on desktop preserves the investigation. Recorded execution results identify the code revision and environment.

### P2: Experience and project explanations

- [ ] Practice a concise explanation of the user's own projects and work using sanitized personal notes.
- [ ] Follow up on contribution, implementation choices, testing, tradeoffs, and lessons learned. Never fabricate ownership, business outcomes, or experience.
- [ ] Help distinguish what the user personally implemented from team context and what they would improve now.

### Suggested first personal slice

One target-role profile; one small design exercise; one Python repo with a seeded bug; shared notes, resume behavior, and learning evidence. Example design: a background job-status API. Example repo task: investigate duplicate processing after a retry. These are proposed practice content, not claims about a company's interview questions.

Start with deterministic fixtures and prepared follow-ups. Add adaptive online feedback after the exercise itself is useful. Avoid building a job board, application automation, arbitrary remote execution platform, or a large curriculum before proving personal usefulness.

### Open decisions

- Target roles and companies, known interview rounds, and dates.
- Preferred implementation languages and repository stacks.
- Realistic weekly preparation capacity and typical commute length.
- Whether to prioritize system design or repo practice after the offline mobile foundation.
- Desired interview realism: time pressure, hint policy, and when feedback appears.

Related: [mobile practice design](mobile-practice-design.md), [product context](../PRODUCT.md).
