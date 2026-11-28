---
name: run-wave
description: Orchestrate delivery in dependency waves. One branch and git worktree per feature, implementers in parallel inside tmux panes when a wave has 2+ features, independent evaluation per feature, PRs to main, state file kept truthful, and the proof that the parallel wave really overlapped.
---

# Run Wave

Input: the PRD's Execution Waves. Process waves in order. A wave starts only when every earlier wave is merged to `main` AND each of its features has an approving latest report.

## State file `docs/STATE.json`
```
{ "features": { "F03": { "status": "pending|in_progress|ready_for_evaluation|rejected|approved|merged",
  "branch": "feat/F03-...", "pr": 12, "latest_report": "evaluation/F03/2026-...-abc1234.md" } } }
```
Update at every transition and commit it. At delivery every feature is `merged` (concluded) and every `latest_report` path exists.

## Per wave
1. **Specs**: run `spec-writer` (batch mode for the wave) -> spec.md, plan.md, contract.md per feature; check contract mapping (every PRD criterion mapped; cross-feature criteria covered by at least one contract). Commit on `main`.
2. **Branches**: for each feature `git worktree add ../catraca-wt/<Fnn> -b feat/<Fnn>-<name> main`.
3. **Parallel implement (waves with 2+ features)**: start ALL implementers at the same time, one per worktree, each as a separate agent session. Preferred: tmux, one pane per feature:
   ```
   tmux new-session -d -s wave<N> -n F04 -c ../catraca-wt/F04 'claude -p "/implement-feature F04" --permission-mode acceptEdits'
   tmux new-window -t wave<N> -n F05 -c ../catraca-wt/F05 'claude -p "/implement-feature F05" --permission-mode acceptEdits'
   ```
   (Subagents with `isolation: worktree` are an acceptable equivalent.) Each implementer commits after every phase and opens its own PR when done. **Do not serialize them**: the proof requires the first commit of every PR to precede the last commit of the others. Verify with `git log --format='%h %aI' main..feat/<branch>` per branch before merging; if the overlap is not there, the wave did not count as parallel.
4. **Evaluate each feature** with `evaluate-feature` in a fresh context, on the PR head. Rejected -> corrector (a new context) fixes only cited failures -> new evaluation of the whole contract -> repeat.
5. **Merge PRs** to `main` (squash is allowed; the evidence is the PR commit list on GitHub, so never delete a PR's history by force-pushing over it after opening). Resolve merge conflicts by hand in the later PR, re-run `gates`, re-run the affected contract items; if the conflict changed behavior, re-evaluate.
6. **README PR table**: list the wave's PRs with number, branch, first and last commit timestamps.
7. Update `docs/STATE.json`, commit.

## Last: integration
When all waves are merged, run `integration-gate` on `main` in a fresh context. A `blocked` verdict reopens the owner features.

## Delivery
Everything must be on `main` and the GitHub repository must be **public** at delivery (it is private during development). Making it public is outward-facing: do it only after the user confirms. Do not delete the PR history; branches may be deleted after merge.

## Never
Merge a PR whose latest evaluation report is not approved at its head commit; edit committed reports; run the parallel wave's implementers one after another; let an implementer evaluate.
