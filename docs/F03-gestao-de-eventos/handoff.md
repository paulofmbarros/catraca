# Handoff: F03 Gestão de Eventos

Status do implementador: `ready for evaluation` (não é aprovação). Branch `feat/F03-gestao-de-eventos`, criada a partir de `feat/F02-identidade-e-acesso` (PR da F02 ainda aberto); o PR da F03 está empilhado sobre o da F02.

## Como subir e resetar
- `npm run up` (instala, migra, semeia, sobe em background). `npm run down` encerra. `RESET=1 npm run seed` recria o banco; `npm run seed` sem `RESET` é idempotente e não toca em eventos.
- `$WEB` = `$API` = `http://localhost:3001` (`APP_PORT` altera). Logs em `.run/server.log`.
- Seed e chave: ver `README.md` (organizador A `organizador.a@catraca.test`, B `organizador.b@catraca.test`, participante `participante@catraca.test`; chave de parceiro no README). Nenhum evento é semeado; o fluxo do avaliador cria os seus.
- Estado do ambiente: **branch isolada** (F07 e F08 ausentes): `GET /` é a página provisória e `GET /api/partner/events` com chave responde `404`.

## O que foi construído
- Migração `src/db/migrations/0003_events.sql`: tabela `events`, `CHECK`s, 2 índices, gatilhos `trg_events_status_transition` (`transicao_de_status_invalida`) e `trg_events_owner_immutable` (`dono_imutavel`).
- Módulo `src/events/`: `model.ts`, `vendavel.ts`, `repository.ts`, `validation.ts`, `format.ts`, `sections.ts`, `views.tsx`, `routes.tsx`; uma linha em `src/routes/index.ts` (`registrarEventos(app)`).
- Rotas (todas sob `exigirOrganizador` de F02): `GET /organizer/events`, `GET /organizer/events/new`, `POST /organizer/events`, `GET /organizer/events/{eventId}`, `POST /organizer/events/{eventId}/publish`.
- Seções da página de gestão por convenção `src/**/*.secao.tsx` (carga única por processo; reinicie ao adicionar). Fixtures em `tests/events/fixtures/`.
- Testes Vitest em `tests/events/` (validação, formatação, repositório/gatilhos, seções, HTTP).

## Invariantes
- **Dono (implementado):** INV-5 em `src/events/vendavel.ts` (`eventoVendavel`, `listarEventosVendaveis`); publicação é um `UPDATE` condicional de uma instrução; gatilhos no banco.
- **Consumidos por nome (F02):** `exigirOrganizador` (montado em `/organizer/*`), `exigirDonoDoEvento(c, evento)`, `usuarioAtual(c)`, `Layout`, `errorPage`, `htmlResponse`, `registrarRotas`. F03 não compara `organizerId` com o usuário em nenhuma rota. Consumidos de F01: `openDb`, runner de migrações, `AppEnv`.

## Lacunas e observações conhecidas
- `GET /organizer/events/%2e%2e`: o parser de URL colapsa `%2e%2e` em `..` antes do roteamento, então a resposta é o `404 Not Found` padrão do Hono (sem dado de evento), não a página `Evento não encontrado` de F02. `abc`, `evt_` e `%zz` recebem a página de F02. Corrigir exigiria mexer em `src/app.ts` (fora do escopo).
- C14 (vitrine e API) só verificável com F07/F08 integradas: aqui apenas `404` em `/api/partner/events` e `published` no banco. Itens de F05/F09/F10/F11 (seções reais, cancelamento real) dependem das features correspondentes.
- A fiação em `src/routes/index.ts` foi commitada no estágio 3 (não no 4), porque as rotas precisavam dela para os testes HTTP.
- Não há script de lint no projeto; `npm run gates` = `tsc --noEmit` + Vitest.
