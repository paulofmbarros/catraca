---
name: integration-gate
description: Final cross-feature gate for the whole product. Run after every feature has an approved verdict. A fresh agent runs end-to-end scenarios that cross features (the original failure modes) plus a concurrency proof, against a clean database, and issues the release verdict.
---

# Integration Gate

Each feature approved on its own is not a product approved. This gate exists because features that passed alone broke when they met. Run it only after every feature has `Verdict: approved` in `evaluation/<feature>/verdict.md`, and run it by an agent that implemented none of the features.

## Rules
- Same independence rules as `evaluate-feature` (no reading implementation source, no editing production code, evidence saved under `evaluation/integration/`).
- Clean database before each scenario group. Record the commit sha.
- Every scenario below is mandatory. If the PRD adds `[INV-x]` scenarios, add them too.

## Mandatory scenarios

**G1. Capacity under concurrency [R05][R07]** — Event with capacity 100. Fire 150 purchases truly in parallel, mixing storefront and partner API. Assert after each of 5 rounds: exactly 100 accepted, 50 `Ingressos esgotados` / `sold_out`, occupied seats = 100, available = 0, dashboard consistent. Repeat with capacity 1 and 20 parallel buyers. Repeat once while the gateway answers are arriving (card ...0001) so decline-and-release races with new buyers: occupied must never exceed capacity at any sampled moment.

**G2. Declined purchase frees the seat [R08]** — Fill to capacity with pending tickets using card ...0004 (30–40s decline). After the decline arrives, seat is available again and a new purchase succeeds. Dashboard pending/confirmed/available match at each step.

**G3. Cancelled event stops entry [R10][R11]** — Event with a confirmed, a pending (card ...0003) and a checked-in ticket. Cancel. Within 10s: confirmed -> `refunded`, pending -> `cancelled`. Check-in of each code (organizer page, any code) shows `Evento cancelado` when the field is available, otherwise the field is absent; never `Entrada liberada`. Event gone from storefront and partner list; purchase attempts -> `404 event_not_available`; edit and republish refused.

**G4. Late gateway answer after cancel [R11]** — Pending ticket (card ...0003, approves at 30–40s). Cancel at ~5s. Wait past 45s. Ticket still `cancelled`, never `confirmed`; revenue unchanged; same for a late decline.

**G5. Refund is not revenue [R12]** — Sell confirmed tickets, check some in, change the price, sell more, cancel: assert dashboard at every step: Confirmados incl. checked-in, Pendentes, Check-ins, Vagas, Receita = sum of price paid at each purchase time, Estornados. After cancel, receita and counts follow the brief's definitions exactly; refunded is never added to revenue.

**G6. Channels are equal [R06][R12][R10][R11]** — Partner purchase and storefront purchase both count in occupancy, dashboard, check-in and cancellation; partner `GET /api/partner/tickets/{id}` reflects status and `checkedIn` for storefront tickets too.

**G7. Access control across everything [R13]** — Organizer B opens organizer A's management URL directly (and every sub-action: publish, cancel, check-in, edit): no data and no effect. Participant/visitor on organizer area: denied. Partner routes: 401 `{"error":"unauthorized"}` without/with wrong key on every route.

**G8. Restart durability [R08][R11]** — With pending tickets whose gateway answers are still due, restart the app. Pending tickets still resolve to the right status afterwards and a cancel still wins over a late answer.

**G9. Check-in message order [R10]** — Cover every pair where two conditions hold at once (other event + cancelled event, cancelled + not confirmed, not confirmed + already used) and assert the first-true message of the brief's order.

## Verdict
Write `evaluation/integration/verdict.md` as in `evaluate-feature`. `released` only if every scenario PASS with evidence and zero NOT VERIFIED. Otherwise `blocked`, with each failure naming the features and invariants involved, so the owner feature can be reopened and re-evaluated, then this gate re-run in full.
