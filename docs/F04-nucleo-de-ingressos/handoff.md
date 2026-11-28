# Handoff: F04 Núcleo de Ingressos

Status do implementador: `ready for evaluation` (não é aprovação). Branch `feat/F04-implementacao`, criada de `origin/main` (58b4980, com F01, F02 e F03 integradas).

## Como subir e resetar
- `npm run up` (instala, migra, semeia, sobe em background). `npm run down` encerra. `RESET=1 npm run seed` recria o banco; `npm run seed` sem `RESET` é idempotente e não toca em ingressos.
- `$WEB` = `$API` = `http://localhost:3001` (`APP_PORT` altera). Logs em `.run/server.log`.
- Seed e chave: ver `README.md` (organizador A `organizador.a@catraca.test`, B `organizador.b@catraca.test`, participante `participante@catraca.test` com id `usr_part`; chave de parceiro `catraca-partner-dev-key`). Nenhum evento nem ingresso é semeado; os itens do contrato criam os seus pela interface de F03.
- Sonda (único canal caixa-preta, A1): `npm run -s probe -- <subcomando> ...` a partir da raiz, com o **mesmo `DB_PATH`** do servidor (padrão `data/catraca.db`). Uma linha de JSON por chamada; erro de uso ou exceção: `{"erro","mensagem"}` e código 1. Subcomandos e formato exato: spec, Seção 5.8, e contrato, Prerequisites.
- Estado do ambiente: **branch isolada** (F05 a F11 ausentes): nenhuma rota de compra existe (`POST /api/partner/events/{id}/purchases` com chave responde `404`, sem chave `401`; `GET /tickets` responde `404`). Nada confirma nem recusa ingressos sozinho (F06 ausente): estados `confirmed`, `declined` etc. vêm de `transicionar` na sonda.

## O que foi construído
- Migração `src/db/migrations/0004_tickets.sql`: tabelas `tickets` e `payments`, índices `ux_tickets_code`, `ix_tickets_event_status`, `ix_tickets_participant`, `CHECK`s de domínio, cinco gatilhos `trg_tickets_*` (`ingresso_nasce_pendente`, `lotacao_excedida`, `transicao_de_status_invalida`, `checkin_invalido`, `ingresso_imutavel`) e `trg_events_lotacao_minima` (`lotacao_abaixo_das_ocupadas`).
- Módulo `src/tickets/`: `model.ts`, `code.ts`, `seats.ts`, `purchase.ts`, `transitions.ts`, `repository.ts`, `probe.ts`. Contrato do módulo para F05 a F11 no `AGENTS.md` (seção "Módulo de ingressos").
- `package.json`: script `probe`. `README.md`: Decisões, "Como R07 foi garantida". Nenhuma rota HTTP adicionada; `src/routes/index.ts` não foi tocado.
- Testes Vitest em `tests/tickets/` (migração, código, vagas, compra, transições, consultas, concorrência em processos separados, sonda).

## Invariantes
- **Donas (implementadas):** INV-1 (`seats.ts` + reserva em `purchase.ts`, `BEGIN IMMEDIATE`, evento relido sob o bloqueio), INV-2 (`transitions.ts`: `UPDATE` condicional de uma instrução; `marcarCheckIn` idem), INV-3 (`price_paid_cents` lido do evento relido na transação e imutável por gatilho).
- **Consumidas por nome:** INV-5 de F03 (`eventoVendavel` e `buscarEventoPorId`; F04 não reescreve a condição de vendável); de F01 `openDb`, runner de migrações, `loadConfig`; de F02 `normalizeEmail`.

## Lacunas e observações conhecidas
- A expressão de e-mail (`EMAIL_RE`) é repetida em `purchase.ts` porque a de F02 não é exportada (spec A7); um teste garante que as duas decidem igual nos casos de F02.
- Cancelar o evento não transiciona ingressos (isso é F11): enquanto isso, `vagasOcupadas` de evento cancelado continua contando seus ingressos, mas `vagasDisponiveis` já devolve 0.
- Não há script de lint no projeto; `npm run gates` = `tsc --noEmit` + Vitest.
- Itens do contrato marcados "covered by F05..F11 / integration-gate" (forma HTTP `202`/`409`, painel, mensagens de check-in, worker) não são exercitáveis aqui.
- Em estado integrada (F06 presente) o cartão `0003` aprova entre 30 e 40 s depois da compra; ver Prerequisites do contrato.
