---
name: integration-gate
description: The evaluator flow on main, run at the end by a fresh-context agent that implemented nothing. Executes the public 17-step flow literally plus extra cross-feature scenarios, writes an immutable report, and checks the delivery artifacts (step 18).
---

# Integration Gate (evaluator flow on `main`)

Features approved one by one can still break each other. This gate catches that. Run it on `main` after every feature's latest report approved, in a context separate from every implementer and from the per-feature evaluators.

## Rules
Same independence, immutability and evidence rules as `evaluate-feature`. Write the report to `evaluation/integration/<timestamp>-<sha7>.md` (new file per run, committed once, never edited). Start from a clean clone in an empty folder; use only what the README says.

## Part 1: the public flow, literally
Execute steps 1-17 of `docs/EVALUATOR-FLOW.md` (a verbatim copy of the evaluator flow given with the challenge) exactly, in order, with `$WEB`, `$API`, `$KEY` taken from the README. Record command, output/HTTP response, wait times and a screenshot for every UI observation. Include the exact waits (e.g. 45 s after T2/T5; 5 s confirmation windows; 10 s cancellation window; 30 parallel purchases twice with exactly 5x202 and 25x409).

## Part 2: extra cross-feature scenarios
- **X1 restart durability [R08][R11]**: with pending tickets whose gateway answers are still due, stop and start the app; pending tickets still resolve correctly, and a cancel still wins over a late answer.
- **X2 check-in order [R10]**: every pair of simultaneously true conditions yields the first-true message.
- **X3 capacity vs decline race [R05][R07][R08]**: purchases keep arriving while declines release seats; sampled occupied seats never exceed capacity.
- **X4 channel parity [R06][R12]**: partner and storefront tickets equal in occupancy, dashboard, check-in, cancellation; partner ticket lookup reflects `checkedIn` and status for storefront tickets.
- **X5 organizer isolation [R13]** on every sub-action (publish, cancel, check-in, edit) for another organizer's event.

## Part 3: step 18 artifact check
Verify against the PRD criteria: PRD/spec/plan/contract per feature, reports (each in exactly one commit: `git log --format="%h %ad" --date=iso -- <report>`), `docs/STATE.json` matches reality and its paths exist, `AGENTS.md` (+ tool file pointing to it), parallel-wave PRs listed in README with first-commit-before-last-commit-of-others, README sections.

## Verdict
`released` only if every step and scenario PASS with evidence and no NOT VERIFIED; otherwise `blocked`, naming the features and invariants involved so the owner can fix them, be re-evaluated per feature, and this gate re-run in full. If any of steps 1-17 fails the delivery is incomplete regardless of any other report.
