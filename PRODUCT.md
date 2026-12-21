# Queue Up Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users and Operating Context

People practicing coding interviews on a phone during commutes, including trains, with limited typing space, intermittent connectivity, and frequent interruptions. Desktop practice remains available as a continuation of mobile work.

## Product Purpose

Practice opens a medium-level coding interview. Sketch the approach, respond to a follow-up, implement Python, trace a counterexample and repair a separate bug. The original word problems are optional warm-ups.

### Longer-term direction

Make short sessions useful for developing an approach, explaining it under interview questioning, writing pseudocode and Python, tracing execution, and diagnosing bugs deliberately.

## Confirmed Direction

- Mobile practice becomes the main product; desktop distraction enforcement becomes optional.
- Offer reasoning and coding, with reasoning as the default and freedom to move between them.
- Use interview follow-ups to challenge explanations and assumptions.
- Exercise line-by-line execution and mental models of debugging, including predicting state and verifying proposed fixes.
- Minimize phone typing; provide accessible template shortcuts for linked lists, trees, tries, union-find, and related scaffolding.
- Deliver through the web without requiring App Store distribution or an Apple developer membership.
- Design for offline practice and revisit the recommendation system around the new learning workflow.
- Keep hosting and device resource costs low.

## Existing Implementation Evidence

- Go API and Postgres backend: `backend/internal/http/`, `backend/internal/store/`, `backend/migrations/`.
- Embedded mobile PWA: `backend/internal/http/static/`.
- The service worker caches the shell and the interview pack, MicroPython runtime and warm-ups. Local storage keeps answers, notes and the last synced queue. MicroPython runs trusted practice code in a dedicated worker.
- Current recommendations use preferred tags, catalog order, prior completions, and a seven-day exclusion; they do not implement a per-user recall model.
- Current completion recording depends on a submission sanitizer webhook. Local practice progress stays on the device.

## Product Principles

1. Save context and work across interruptions.
2. Automate syntax and setup while preserving reasoning and predictions.
3. Challenge the learner without immediately supplying the answer.
4. Distinguish practice evidence from verified external submissions.
5. Make network availability visible only when it affects an action.

## Open Decisions

Python runtime selection, initial problem content and test provenance, hosting provider, authentication, interview feedback implementation, and mastery scheduling parameters remain unselected. Proposed behavior and implementation stages are recorded in `docs/mobile-practice-design.md`; they are not shipped features.
