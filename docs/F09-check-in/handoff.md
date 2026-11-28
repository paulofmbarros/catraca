# Handoff F09 Check-in

Status: ready for evaluation (não é aprovação).

## O que foi construído
- `src/checkin/mensagens.ts`, `service.ts` (INV-7), `estado.ts`, `views.tsx`, `checkin.secao.tsx` (seção `checkin`, ordem 30), `routes.tsx` (`POST /organizer/events/:eventId/check-in`).
- Uma linha em `src/routes/index.ts` (`registrarCheckin(app); // F09`) e bloco "Módulo de check-in" em `AGENTS.md`.
- Sem migração, sem dependência nova, sem sonda nova.
- Testes: `tests/checkin/*` (mensagens, service, corrida, http, concorrência).

## Como subir
`npm run up` (padrão `http://localhost:3001`; `APP_PORT` altera; `DB_PATH` deve ser o mesmo no shell do avaliador). `RESET=1 npm run seed` recria o banco. `npm run down` ao final.
Contas e chave de parceiro: `README.md` (organizador A/B, participante, `catraca-partner-dev-key`).

## Invariantes
- Dona: INV-7 (`mensagens.ts` + `validarCheckin`).
- Consumidas (chamadas, sem reimplementar): INV-2 (F04: `buscarIngressoPorCodigo`, `marcarCheckIn`), INV-6 (F02: `exigirDonoDoEvento` + middleware `/organizer/*`). Leitura de status do evento via F03 (`buscarEventoPorId`).

## Decisões
A1 a A14 da `spec.md` seguidas. Pontos de atenção: resposta do POST é a página de gestão completa com 200 (500 só em falha de gravação); resultado passado à seção por `WeakMap` indexado pelo `Request`; corpo lido só depois de `exigirDonoDoEvento`; campo `code` repetido ou não texto conta como vazio.

## Como verificar os itens do contract.md
Todos os itens C1 a C22 usam a sonda `probe` de F04, `dbx` e o POST acima; itens `(integrada)` dependem de F06/F07/F08/F10/F11 e ficam `pendente: integration-gate` em estado isolado. Smoke manual feito em `APP_PORT=3109`: liberada, já utilizada e inválida com `200`.

## Lacunas conhecidas
- Itens de UI (C3, C19) e os que dependem de F10/F11 não foram exercitados por navegador aqui.
- Sem janela de horário nem auditoria de quem validou (A9, A13).
