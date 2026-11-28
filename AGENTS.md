# Catraca — AGENTS.md (entry point for all agents)

Ingressos para eventos pequenos. Fonte de verdade do produto: `docs/BRIEF.md` (regras R01-R13 e contratos fixos). Nunca contradizer o brief.

## Comandos
- Subir: `npm run up`  | Derrubar: `npm run down`  | Gates: `npm run gates`
- `up` é o único passo de um clone limpo (instala, migra, semeia, sobe em background, pid em `.run/`). `down` encerra tudo e verifica portas e containers. `gates` = `tsc --noEmit` + Vitest (banco temporário).
- Outros: `npm run seed` (`RESET=1` recria o banco), `npm run typecheck`, `npm test`.
- Credenciais da seed e chave de parceiro: `README.md`. Nunca usar chave real.

## Workflow (obrigatório)
0. `setup-harness` (feature de fundação) e depois `run-wave` orquestra as waves.
1. `prd-writer` em modo brief -> `docs/PRD.md` (regras rastreadas, invariantes compartilhadas com dono único).
2. `spec-writer` por onda -> `docs/<Fnn-nome>/spec.md` + `plan.md`.
3. `implement-feature` -> termina em `ready for evaluation` + `handoff.md`. Nunca aprova.
4. `evaluate-feature` -> OUTRO contexto, só caixa-preta contra `contract.md`; relatório novo e imutável em `evaluation/<Fnn>/<data>-<sha>.md`; estado em `docs/STATE.json`.
5. `integration-gate` -> fluxo do avaliador na `main` (docs/EVALUATOR-FLOW.md), agente que não implementou nada.

## Mapa dos artefatos
`docs/BRIEF.md`, `docs/PRD.md`, `docs/<Fnn-nome>/{spec,plan,contract}.md`, `evaluation/`, `docs/STATE.json`, `docs/EVALUATOR-FLOW.md`, `README.md`, `.claude/skills/`, `scripts/` (up/down/gates), `src/` (código), `tests/`.

Quem implementa uma feature nunca a avalia. Uma feature rejeitada volta ao implementador; a reavaliação roda todos os critérios de novo.

## Stack (decisão do time)
- Node + TypeScript, Hono com HTML renderizado no servidor, SQLite (better-sqlite3), Vitest para testes do implementador, Playwright para a interface.
- Migrações: um arquivo `src/db/migrations/NNNN_nome.sql` por mudança de esquema; cada feature adiciona o seu (nunca editar migração já aplicada por outra feature).
- Vagas: uma única função dona da regra (R05/R07), reserva atômica em transação; nunca recalcular vagas em outro lugar.
- Gateway: simulado, respostas persistidas com horário de vencimento e processadas por um worker (sobrevive a reinício); resposta tardia nunca altera ingresso estornado/cancelado. Atrasos do brief nunca encurtados no `up`; `GATEWAY_DELAY_SCALE` só vale com `NODE_ENV=test`.
- Porta: `APP_PORT` (padrão 3001; web e API compartilham). `WEB_PORT`/`API_PORT` opcionais. Banco em `data/`, nunca versionado. Chave de parceiro documentada no README.

## Invariantes compartilhadas (dono único; os demais só chamam o dono)
INV-1 vagas/reserva atômica, INV-2 transições de status, INV-3 preço pago: F04. INV-4 definições do painel: F10. INV-5 evento vendável: F03. INV-6 acesso/propriedade do evento: F02. INV-7 mensagens de check-in: F09. INV-8 resposta assíncrona do gateway: F06. Detalhes em `docs/PRD.md` (Shared Invariants).

## Guardas de acesso (F02: chame, nunca reimplemente)
`src/identity/guards.ts`: `usuarioAtual(c)`; `exigirParticipante` (F07); `exigirOrganizador` (já montado em `/organizer/*`, não reaplicar); `exigirDonoDoEvento(c, evento)` devolve `null` se o organizador logado é dono, senão a resposta `404 Evento não encontrado` (use: `const negado = exigirDonoDoEvento(c, evento); if (negado) return negado;`, depois de carregar o evento); `exigirChaveParceiro` (já montado em `/api/partner/*`). Layout comum e `errorPage` em `src/web/layout.tsx`. Rotas novas entram em `src/routes/index.ts` (`registrarRotas`); `AppEnv` tipa `c.get('db' | 'config' | 'user')`.

## Regras de trabalho
- Commits por fase, staging de arquivos específicos, sem `git add -A`.
- `evaluation/` pertence aos avaliadores; relatórios commitados nunca são alterados.
- Uma branch e um worktree por feature; PR para `main`; nunca commitar direto na `main` em feature.
- Nenhuma chave real, segredo ou banco versionado.

## Módulo de eventos (F03: importe, nunca reimplemente)
`src/events/`: `model.ts` (tipo `Evento`, `STATUS_EVENTO`, `rotuloStatus`); `vendavel.ts` (**INV-5**: `eventoVendavel(evento)` e `listarEventosVendaveis(db)`, única definição de "à venda"; F04 carrega o evento na própria transação e aplica o predicado); `repository.ts` (`buscarEventoPorId(db, id)` qualquer status e nunca decide acesso, `listarEventosDoOrganizador(db, organizerId)`, `criarEvento`, `publicarEvento`); `validation.ts` (`validarCamposEvento`, R01, para F05 reutilizar; F05 não reescreve R01); `format.ts` (`formatarReais`, `formatarDataHora`, `formatarInicioIso` para a API de F08, `paraCampoDataHora`). Identificadores em ASCII sem acento (`eventoVendavel`, não `eventoVendável`). Status no banco: `draft`, `published`, `cancelled`; F11 grava `cancelled` + `cancelled_at` com `UPDATE ... WHERE status = 'published'` (o gatilho recusa o resto).

**Seções da página de gestão (F05, F09, F10, F11):** crie `src/<sua-pasta>/<nome>.secao.tsx` exportando `secao = { id, ordem, renderizar({ c, db, user, evento }) }` (JSX ou `null`). Ordem sugerida: Painel 10, Edição 20, Check-in 30, Cancelamento 90. O registro descobre o arquivo sozinho (carga única por processo; reinicie o servidor). Não edite `src/events/*`. As rotas POST da sua feature entram em `src/routes/index.ts`. Veja `tests/events/fixtures/*.secao.tsx`.
