---
name: setup-harness
description: Build the minimal harness so agents, evaluators and fixers need nothing from anyone. Up/down/gates commands, idempotent seed, simulated gateway by default, README with credentials, AGENTS.md as the agents' entry point.
---

# Setup Harness

Do this as the first foundation feature, before domain features. Done = every item below verified from a clean clone.

## Deliverables
1. **`npm run up`** (or `./scripts/up.sh`): from a clean clone, with only Node LTS, Git (Docker optional), installs deps, migrates, loads the seed, starts the product in the background (pid file under `.run/`), waits until `$WEB` and `$API` answer, prints the URLs. No other step. Safe to run twice.
2. **`npm run down`**: stops everything `up` started (pid file, any container it started) and verifies no product port answers and no project container remains. Safe when nothing is running.
3. **`npm run gates`**: lint/typecheck + automated tests (unit and integration against a temp database) and a quick smoke of the contract commands that need no waiting. Exit non-zero on failure. Must pass on `main`.
4. **Seed**: 2 organizers (A, B) and 1 participant; idempotent (running again neither fails nor duplicates; it must not reset sales data unless `RESET=1`). Partner API key fixed and documented.
5. **Simulated gateway is the default mode**; no real key anywhere. Delays follow the brief (2-5 s / 30-40 s by card ending). An env var may shorten delays for unit tests only; never in `up`.
6. **README.md**: how to up/down/gates; `$WEB`/`$API` URLs; seed credentials (organizer A, organizer B, participant) and partner key; card endings table; map of artifacts (PRD, per-feature spec/plan/contract, evaluation reports, `docs/STATE.json`, AGENTS.md); the parallel-wave PR links (filled by `run-wave`); and a **Decisões** section: the stack and why, how R07 is guaranteed under concurrency, how the asynchronous gateway response is implemented, how evaluation was isolated from the implementer. Create the README skeleton with all five sections (Como rodar, Endereços, Credenciais, Mapa dos artefatos, Decisões) now; later features and `run-wave` fill in their parts.
7. **`AGENTS.md`** at the root: up/down/gates commands, project rules (workflow, separation of duties, invariants with single owners, commit and branch rules, no real keys), artifact map. `CLAUDE.md` contains only a pointer: "Read AGENTS.md".
8. **Ports** configurable by env (`WEB_PORT`, `API_PORT`) with fixed defaults; a busy port gives a clear error.

## Verify
In a fresh temp clone: `up` -> curl `$API/api/partner/events` with the key -> `down` -> check ports and `docker ps` -> `up` again -> seed credentials still log in -> `gates`.

## Never
Require manual steps, global installs beyond Node/Git/Docker, or leave processes/containers running after `down`.
