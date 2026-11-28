# Catraca — AGENTS.md (entry point for all agents)

Ingressos para eventos pequenos. Fonte de verdade do produto: `docs/BRIEF.md` (regras R01-R13 e contratos fixos). Nunca contradizer o brief.

## Comandos (a criar pelo setup-harness; este arquivo é a fonte)
- Subir: `npm run up`  | Derrubar: `npm run down`  | Gates: `npm run gates`

## Workflow (obrigatório)
0. `setup-harness` (feature de fundação) e depois `run-wave` orquestra as waves.
1. `prd-writer` em modo brief -> `docs/PRD.md` (regras rastreadas, invariantes compartilhadas com dono único).
2. `spec-writer` por onda -> `docs/<Fnn-nome>/spec.md` + `plan.md`.
3. `implement-feature` -> termina em `ready for evaluation` + `handoff.md`. Nunca aprova.
4. `evaluate-feature` -> OUTRO contexto, só caixa-preta contra `contract.md`; relatório novo e imutável em `evaluation/<Fnn>/<data>-<sha>.md`; estado em `docs/STATE.json`.
5. `integration-gate` -> fluxo do avaliador na `main` (docs/EVALUATOR-FLOW.md), agente que não implementou nada.

## Mapa dos artefatos
`docs/BRIEF.md`, `docs/PRD.md`, `docs/<Fnn-nome>/{spec,plan,contract}.md`, `evaluation/`, `docs/STATE.json`, `docs/EVALUATOR-FLOW.md`, `.claude/skills/`.

Quem implementa uma feature nunca a avalia. Uma feature rejeitada volta ao implementador; a reavaliação roda todos os critérios de novo.

## Stack (decisão do time, ver design em docs/superpowers/specs/)
- Node + TypeScript, servidor com HTML renderizado no servidor, SQLite (better-sqlite3), Vitest para testes do implementador, Playwright para a interface.
- Vagas: uma única função dona da regra (R05/R07), reserva atômica em transação; nunca recalcular vagas em outro lugar.
- Gateway: simulado, respostas persistidas com horário de vencimento e processadas por um worker (sobrevive a reinício); resposta tardia nunca altera ingresso estornado/cancelado.
- Porta: `APP_PORT` (padrão 3001). Banco por sessão de trabalho em `data/`, nunca versionado. Chave de parceiro documentada no README.

## Regras de trabalho
- Commits por fase, staging de arquivos específicos, sem `git add -A`.
- `evaluation/` pertence aos avaliadores; relatórios commitados nunca são alterados.
- Uma branch e um worktree por feature; PR para `main`; nunca commitar direto na `main` em feature.
