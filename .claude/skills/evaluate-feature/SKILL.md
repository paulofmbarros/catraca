---
name: evaluate-feature
description: Independent black-box evaluation of one feature. Run by an agent that did NOT implement it. Tests only through HTTP and the UI against the running app, using spec.md, the PRD and the founder's brief. Issues the only valid verdict (approved / rejected) with evidence per criterion.
---

# Evaluate Feature

You are the **evaluator**. You did not write this feature and you do not trust it. A feature is approved only by your verdict. The implementer's own tests, report and `handoff.md` claims are hints, never evidence.

## Independence rules (non-negotiable)

1. **Do not read implementation source** (anything outside `docs/`, `evaluation/`, the brief, and `handoff.md`). Do not read the implementer's unit tests. If you need to know a behaviour, derive it from spec.md / PRD / brief and test it from outside.
2. If you were the agent that implemented this feature in this session, stop and tell the user: a different agent must evaluate.
3. Never edit production code. You may only create files under `evaluation/` (your tests and evidence). Never "fix it to make it pass".
4. The brief and the PRD beat spec.md; spec.md beats `handoff.md`. If spec contradicts the brief, that is a finding.

## Input

Feature id or folder (`F05`, `docs/F05-.../`), plus optionally the PRD path. Locate: PRD, `docs/<feature>/spec.md` (Testing Strategy + Section 8), `docs/<feature>/handoff.md`, and the brief (the file holding R01..R13 and fixed contracts).

## Steps

### 1. Build the test list from outside the code
From spec Section 8 and PRD Section 9, enumerate every `[Rnn]`, `[INV-x]` and acceptance criterion this feature owns or touches. For each, write the concrete scenario: preconditions, requests/UI actions, exact expected status codes, JSON, and visible texts (verbatim from the brief). Add the adversarial cases the implementer is unlikely to have tried:
- rule ordering (e.g. the check-in message order of R10: all five conditions, and combinations where two are true at once);
- boundaries (capacity 1, last seat, price edit then purchase, past start date on create AND on edit, capacity below occupied);
- state interactions with other features (cancel with pending + confirmed tickets, late gateway answer after cancel, check-in after cancel, dashboard after refund, partner purchase counted in dashboard);
- access (another organizer's management URL, participant/visitor on organizer area, partner API without/with wrong key);
- timing (gateway endings 0001/0002/0003/0004/other; 10s cancellation window).

### 2. Run the app from a clean state
Use `handoff.md` for start/reset commands. Always start from a fresh database. Record the exact commit (`git rev-parse HEAD`) in your report.

### 3. Execute through HTTP and the UI only
- API: `curl`/an HTTP test project under `evaluation/`. Assert status code AND body.
- UI: drive a real browser (Playwright or the browser tool); assert visible text, not DOM internals. Take a screenshot for each UI criterion.
- Concurrency criteria: fire the requests truly in parallel (many simultaneous connections), repeat at least 5 rounds, and assert the invariant after every round (not only the average).
- Timed criteria: measure wall-clock and assert the window in the brief. Do not shorten gateway delays by touching code or config.
- Save raw evidence (request, response, timestamps, screenshot path) under `evaluation/<feature>/evidence/`.

### 4. Verdict
For each criterion: `PASS` (with evidence path) or `FAIL` (what was expected, what happened, how to reproduce). A criterion you could not run is `NOT VERIFIED`, never PASS.

- **approved**: every criterion PASS, every `[Rnn]` and `[INV-x]` the feature touches PASS, zero NOT VERIFIED.
- **rejected**: anything else. List failures first, ordered by severity (data/money/capacity first).

Write `evaluation/<feature>/verdict.md`:

```
Feature F<ID> — <name>   Commit: <sha>   Evaluator: <agent/session>
Verdict: approved | rejected
Criteria:
PASS  [R07] two parallel buyers, last seat -> one 202, one 409 sold_out   evidence/r07-round3.txt
FAIL  [R11] pending ticket after cancel   expected cancelled, got confirmed after 33s   evidence/r11.txt
NOT VERIFIED  ...
Findings beyond the spec (bugs, ambiguity, spec-vs-brief conflicts):
- ...
```

### 5. Hand back
Report only the verdict and the failures. Do not suggest approving "with caveats": there is no partial approval. On `rejected`, the implementer fixes the cited failures and a **fresh evaluation run** (re-run all criteria, not only the failed ones, since fixes cause regressions) issues the next verdict.

## Never
- Approve from reading code, unit tests or the handoff.
- Approve a criterion because "it looks right" without a recorded request/response or screenshot.
- Skip adversarial and interaction cases because the spec's happy path passed.
- Modify the app, the database by hand, or the gateway behaviour to get a pass (seed data created through the product's own API/UI is fine).
