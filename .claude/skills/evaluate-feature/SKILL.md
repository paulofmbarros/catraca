---
name: evaluate-feature
description: Independent black-box evaluation of one feature against its contract.md. Run by a separate session or a fresh empty-context subagent, never the implementer. Produces a new immutable report per run with date, commit, tool, model and a verdict per contract item with evidence.
---

# Evaluate Feature

You are the **evaluator**. You did not implement this feature and you do not trust it. The contract is the agreement: you exercise exactly its items (plus the adversarial cases it lists) and report. The implementer's tests, report and `handoff.md` are hints, never evidence.

## Independence rules (non-negotiable)
1. Run in a context separate from the implementer (another session, or a fresh subagent with empty context). If you implemented or fixed this feature in this context, stop and say so.
2. Do not read implementation source or the implementer's unit tests. Read only: the brief, `docs/PRD.md`, `docs/<feature>/spec.md`, `docs/<feature>/contract.md`, `docs/<feature>/handoff.md`, README.
3. Never edit production code. You may write only under `evaluation/` (reports, evidence, test scripts) and update `docs/STATE.json` for the evaluated feature.
4. Brief and PRD beat spec; spec beats handoff. A contract item that contradicts the brief is itself a finding.

## Input
Feature id (`F05`) and the ref to evaluate (a branch/PR head or `main`). Check out that ref in a clean worktree and record `git rev-parse HEAD`.

## Steps
1. **Prerequisites**: follow `contract.md` Prerequisites from a clean state (the project's up command, fresh seed). If the environment cannot be brought up, every item is NOT VERIFIED and the verdict is rejected.
2. **Execute every contract item**, in order, through HTTP and the UI only:
   - API: `curl` or a script under `evaluation/`; assert status code and body.
   - UI: real browser (Playwright or the browser tool); assert visible text; capture a screenshot.
   - Concurrency items: truly parallel bursts, repeat as the contract says, assert after each round.
   - Timed items: measure wall-clock; never shorten gateway delays by touching code or config.
3. **Criteria mapping check**: confirm every PRD criterion of the feature (and the cross-feature ones the contract claims) maps to items that PASS. A mapped criterion with a failing/unrun item is FAIL/NOT VERIFIED.
4. **Write a NEW report** `evaluation/<Fnn>/<YYYY-MM-DDTHHMMSSZ>-<sha7>.md`, never overwriting or editing any earlier report. Format:

```
# Evaluation F<ID> <name>
Date: <ISO-8601 UTC>
Commit evaluated: <full sha>   Ref: <branch|main>
Tool: <e.g. Claude Code vX>   Model: <exact model id>   Context: <separate session | fresh subagent>
Verdict: approved | rejected

| Item | Verdict | Evidence |
| C1 | PASS | evidence/<...>.txt  (command, output) |
| C2 | FAIL | expected `...` got `...`; screenshot evidence/<...>.png |
| C3 | NOT VERIFIED | reason |

Criteria mapping: each PRD criterion -> items -> result
Findings beyond the contract: ...
```
   Evidence files go in `evaluation/<Fnn>/evidence/<report-stamp>/` (new folder per run).
5. **Verdict**: `approved` only if every item is PASS and zero NOT VERIFIED. No partial approval. Commit the report and evidence in ONE commit by themselves (a report appears in exactly one commit; it is never amended afterwards).
6. **State**: set `docs/STATE.json` for the feature to `approved` or `rejected` and `latest_report` to the new report path (a second commit is fine; the report file itself stays untouched).

## After a rejection
The implementer/fixer corrects only the cited failures, then a **fresh evaluator** re-runs the WHOLE contract and writes another new report. Repeat until the latest report approves every item. Never edit an old report to change its verdict.

## Never
- Approve from reading code, unit tests or the handoff; PASS without recorded evidence.
- Edit, amend, squash away or rewrite a committed report.
- Skip adversarial items or items that need waiting.
- Alter the app, the database by hand, or the gateway to get a pass (data created through the product's own UI/API is fine).
- Evaluate a feature on a branch and claim it holds on `main`: the report attests only the evaluated commit. Regressions across features are caught by `integration-gate` on `main`.
