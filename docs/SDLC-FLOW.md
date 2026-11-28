# SDLC do Catraca (fluxo com agentes)

Cada passo é uma skill de `.claude/skills/`. Diagrama visual com exemplo real: [`skills-flow.excalidraw`](skills-flow.excalidraw) (abrir em excalidraw.com ou na extensão do VS Code).

```mermaid
flowchart TD
    A([Brief do fundador<br/>docs/BRIEF.md]) --> B["/setup-harness<br/>up · down · gates · seed · README · AGENTS.md"]
    B --> C["/prd-writer (modo brief)<br/>docs/PRD.md: regras R01-R13, waves, invariantes"]
    C --> D{{"Próxima wave<br/>(anterior merged + approved)"}}

    D --> E["/spec-writer (batch)<br/>spec.md · plan.md · contract.md"]
    E --> F["git worktree + branch por feature<br/>feat/Fnn-nome"]
    F --> G["/implement-feature Fnn<br/>1 commit por fase · handoff.md · PR<br/>(paralelo em tmux se wave tem 2+ features)"]
    G --> H["STATE: ready_for_evaluation"]
    H --> I["/evaluate-feature Fnn<br/>CONTEXTO NOVO · caixa-preta vs contract.md"]
    I --> J{Todos os itens<br/>PASS com evidência?}
    J -- "não: rejected<br/>(novo relatório imutável)" --> K["Corrector (contexto novo)<br/>corrige só as falhas citadas"]
    K --> I
    J -- "sim: approved" --> L["Merge do PR na main<br/>STATE → merged"]
    L --> M{Há mais waves?}
    M -- sim --> D
    M -- não --> N["/integration-gate na main<br/>fluxo de 17 passos + X1-X5 + artefatos"]
    N --> O{released?}
    O -- "blocked" --> P["Reabre features donas<br/>reavalia e repete o gate"]
    P --> N
    O -- "released" --> Q([Entrega: repositório público<br/>após confirmação do utilizador])
```

## Papéis e contextos

| Skill | Quem corre | Contexto | Saída |
|---|---|---|---|
| `setup-harness` | agente | sessão normal | `up`/`down`/`gates`, README, AGENTS.md |
| `prd-writer` | agente | sessão normal | `docs/PRD.md` |
| `run-wave` | orquestrador | sessão principal | branches, worktrees, PRs, `STATE.json` |
| `spec-writer` | agente | sessão normal | `spec.md`, `plan.md`, `contract.md` |
| `implement-feature` | implementador | 1 sessão por feature | código, commits por fase, `handoff.md`, PR |
| `evaluate-feature` | avaliador | **novo**, nunca o implementador | `evaluation/Fnn/<data>-<sha>.md` |
| `integration-gate` | avaliador final | **novo**, não implementou nada | `evaluation/integration/<data>-<sha>.md` |

Regras fixas: quem implementa nunca avalia; relatórios são imutáveis; nunca commit direto na `main`; `docs/STATE.json` reflete cada transição.
