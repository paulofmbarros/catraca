# Spec: F08 API de Parceiros

Complexidade: **simple** (3 rotas JSON, 1 arquivo de rotas e 1 de serialização, 1 linha em `src/routes/index.ts`; sem migração, sem tabela, sem dependência nova; toda regra de domínio é delegada a F02, F03 e F04). Feature de integração, Wave 5, depende de F02, F03 e F04 (todas implementadas). Dona de nenhuma invariante compartilhada; consome INV-1, INV-5 e lê o status de INV-2.

## 1. Technical Overview

**What:** a API de parceiros do brief (contrato fixo), três rotas sob `/api/partner/*`: listar eventos à venda (`GET /api/partner/events`), comprar um ingresso (`POST /api/partner/events/{eventId}/purchases`) e consultar um ingresso de qualquer canal (`GET /api/partner/tickets/{ticketId}`). F08 é só tradução HTTP: lê o JSON recebido, chama as funções donas (`listarEventosVendaveis`, `vagasDisponiveis`, `comprar`, `buscarIngressoPorId`), mapeia o resultado tipado para o status e o corpo exatos do contrato e devolve JSON.

**Why:** a API é a segunda porta de venda do produto (a primeira é a vitrine, F07). Ela precisa devolver exatamente os corpos do contrato fixo e a mesma decisão de venda da vitrine; por isso F08 não decide nada sozinha: "à venda" é de F03 (INV-5), vaga e reserva atômica são de F04 (INV-1) e a chave é de F02.

**Scope:**

Included (escopo completo; o PRD não divide F08 em Core e Full):
- `GET /api/partner/events` (R02, R05): eventos vendáveis com `id`, `name`, `startsAt` (ISO 8601 com `-03:00`), `priceCents`, `availableSeats`.
- `POST /api/partner/events/{eventId}/purchases` (R06, R07, R09): corpo JSON `{ buyerEmail, cardNumber }`, resposta `202` sem esperar o gateway; erros `422`, `404`, `409` na ordem do contrato.
- `GET /api/partner/tickets/{ticketId}`: `ticketId`, `code`, `eventId`, `status`, `checkedIn`, para ingresso de qualquer canal; `404 ticket_not_found`.
- Corpo ilegível, inválido ou de tamanho absurdo vira `422 invalid_request` (nunca `500`); exceção interna vira `500 {"error":"internal_error"}` sem criar ingresso.
- Registro das rotas em `src/routes/index.ts` (uma linha).

Excluded (outras features ou fora do PRD): a guarda de chave (já montada por F02 em `/api/partner/*`, não reaplicar); o predicado de venda (F03); vagas, reserva, validação do corpo de compra, código e preço pago (F04); gateway e confirmação (F06); check-in (F09); painel (F10); cancelamento (F11); gestão de parceiros e rotação de chave, paginação e filtros da listagem (Out of Scope do PRD).

**Consumes (PRD):**
- F02: `exigirChaveParceiro`, já montada em `app.use('/api/partner/*', ...)` em `src/app.ts`, antes de qualquer rota e de qualquer leitura de corpo. Resposta `401 {"error":"unauthorized"}`.
- F03: `listarEventosVendaveis(db)` e `eventoVendavel` (INV-5; esta feature só chama a listagem, o predicado é aplicado dentro de `comprar`), `buscarEventoPorId`, `formatarInicioIso` (`src/events/format.ts`).
- F04: `comprar(db, eventoId, { email }, cartao, 'api')`, `vagasDisponiveis(db, evento)`, `buscarIngressoPorId(db, id)`, `CANAIS`, tipo `Ingresso`.

**Provides (PRD):** as três rotas HTTP do contrato fixo. Nenhum módulo interno consumido por outra feature.

### Assumptions e Decisions (auto-aceitas em modo batch; revisar e corrigir se necessário)

Escopo: **full scope, sem divisão Core/Full** no PRD para F08 (política Auto-Accept, linha "Scope"). Dependências e fundação: tratadas pelo orquestrador (F02, F03, F04 implementadas).

| # | Decisão (o PRD não fixa ou deixa em aberto) | Origem / linha da política |
|---|---------------------------------------------|----------------------------|
| A1 | **Onde vive o código:** pasta nova `src/partner/` com `routes.ts` (`registrarParceiros(app)`) e `dto.ts` (serialização). Nenhum arquivo de F01 a F04 é alterado, exceto uma linha em `src/routes/index.ts` (`registrarParceiros(app); // F08`), o ponto de contato previsto no próprio arquivo. | AGENTS.md (rotas entram em `registrarRotas`); padrão de `src/events/routes.tsx` |
| A2 | **A guarda de chave não é reaplicada.** O middleware de F02 já protege `/api/partner/*` antes das rotas e antes de ler o corpo; por isso `401` vence `422`, `404` e `409` sem código em F08. Um teste prova a precedência (chave ausente + corpo inválido + evento inexistente = `401`). | AGENTS.md (Guardas); PRD Consumes F02 |
| A3 | **Ordem dos erros da compra** (brief): chave (F02) -> corpo (`422`) -> evento (`404`) -> vaga (`409`). Ela é herdada de `comprar` (F04, A23): a validação do corpo roda sem tocar no banco e vem antes de achar o evento; F08 só traduz `invalid_request`, `event_not_available`, `sold_out` e `criado`. F08 não tem segunda checagem de evento ou de vaga. | F04 A23; PRD Capabilities F08 |
| A4 | **Leitura do corpo:** `await c.req.text()` e `JSON.parse` em `try`. Aceita qualquer `Content-Type` (inclusive ausente ou com `; charset=utf-8`): o brief fixa `application/json` como o que o parceiro envia, e ser tolerante com o cabeçalho nunca quebra um parceiro correto. Corpo vazio, JSON ilegível, JSON que não é objeto (`null`, array, string, número) ou maior que 16 KiB => `422 invalid_request`. Campos extras (`status`, `priceCents`, `eventId`, `channel`) são ignorados: só `buyerEmail` e `cardNumber` são lidos. | partial PRD spec |
| A5 | **Validação dos campos:** F08 repassa `buyerEmail` e `cardNumber` como recebidos (qualquer tipo) a `comprar`, que valida (e-mail com formato, cartão string de exatamente 16 dígitos; número JSON, `null`, ausente, espaços e hífens são inválidos) e normaliza o e-mail. F08 não repete a regex nem o tamanho. | F04 A7; AGENTS.md ("chame, nunca reimplemente") |
| A6 | **Canal e participante:** a compra usa canal `api` e nenhum `participanteId`; o ingresso nunca fica vinculado a conta de participante (imposto por `CHECK` no banco, F04 A9). | PRD Capabilities F08; F04 A9 |
| A7 | **Resposta `202`:** `{ "ticketId": ingresso.id, "code": ingresso.code, "status": ingresso.status }` (sempre `pending` na criação). Nada espera o gateway: F08 não importa nada de gateway e não grava pagamento (a linha de `payments` já nasce dentro de `comprar`, F04 A16; F06 a processa). | R06; F04 A16 |
| A8 | **Mapeamento fixo** do resultado de `comprar`: `criado` -> `202`; `invalid_request` -> `422 {"error":"invalid_request"}`; `event_not_available` -> `404 {"error":"event_not_available"}`; `sold_out` -> `409 {"error":"sold_out"}`; exceção -> `500 {"error":"internal_error"}` (F04 A11: nada foi criado). Os `campos` de `invalid_request` não vão para o corpo (o contrato fixa só o `error`). | PRD Error Handling; F04 A11 |
| A9 | **Listagem:** `listarEventosVendaveis(db)` (INV-5, ordem de início crescente e id, a que F03 já define) mapeada para `{ id, name, startsAt, priceCents, availableSeats }`. `startsAt` = `formatarInicioIso(evento.startsAt)`; `availableSeats` = `vagasDisponiveis(db, evento)` (leitura informativa; só a reserva é autoritativa). Sem filtro, sem paginação. Lista vazia = `200 []`. Nenhum campo extra (nem `location`, `capacity`, `status`, `organizerId`). | PRD Capabilities F08; AGENTS.md |
| A10 | **Consulta de ingresso:** `buscarIngressoPorId(db, ticketId)` exato (maiúsculas diferentes de `tkt_...` não casam); resposta `{ ticketId, code, eventId, status, checkedIn }` com `checkedIn` booleano (`true`/`false`, não `0`/`1`) e `status` no valor cru (`pending`, `confirmed`, `declined`, `cancelled`, `refunded`; nunca rótulo em português). Qualquer canal (vitrine ou API) e qualquer status de evento são consultáveis com a chave de parceiro. Não devolve e-mail do comprador, participante, preço nem cartão. | PRD Capabilities F08; brief |
| A11 | **Cabeçalhos:** toda resposta (inclusive erros de F08) usa `c.json(...)` => `Content-Type: application/json`; acrescenta `Cache-Control: no-store` (disponibilidade e status mudam a cada chamada). | PRD Experience F08; boa prática |
| A12 | **Rotas de F08 desconhecidas ou métodos não previstos** (por exemplo `DELETE` ou um caminho sob `/api/partner/` fora do contrato): sem tratamento próprio; a resposta é a `404` padrão do Hono (com chave) ou `401` (sem chave, F02). O contrato fixo não define esses casos. | partial PRD spec |
| A13 | **Sem log de corpo:** F08 nunca registra `cardNumber` nem `buyerEmail` (nem no console de erro). Em exceção, loga só a mensagem do erro. O número do cartão nunca é gravado (F04 grava só o final). | boa prática; F04 |
| A14 | **Concorrência por contrato, não por F08.** As rotas são síncronas e não guardam estado; a garantia de 5 `202` e 25 `409` com 30 compras simultâneas é de F04 (INV-1: `BEGIN IMMEDIATE`, releitura do evento e contagem sob o bloqueio). F08 prova a forma HTTP disso (teste `rajada_30_via_http_5_aceitas_25_esgotadas`), não reimplementa. | PRD INV-1; F04 |
| A15 | **Nenhuma tecnologia nova.** Hono, better-sqlite3, Vitest e Playwright já instalados. Os testes do implementador usam `app.request` (padrão de `tests/events/http.test.ts`) e um banco temporário. | Auto-Accept (nova tecnologia: n/a) |
| A16 | **Padrões do código observado** (Layer 1 e 2): Node + TypeScript ESM (importações `.js`); Hono com `AppEnv` tipando `c.get('db'|'config'|'user')`; funções de domínio recebem `db` primeiro; identificadores ASCII sem acento (`eventoVendavel`, `vagasDisponiveis`); rotas registradas por `registrarX(app)` em `src/routes/index.ts`; testes Vitest em `tests/<modulo>/*.test.ts` com banco temporário em `os.tmpdir()`; erros de API em JSON `{ "error": "..." }`; fuso fixo `-03:00` via `formatarInicioIso`. Sem conflito de padrões encontrado. | Auto-Accept (padrões conflitantes: n/a) |

## 2. Architecture Impact

Componentes afetados: pasta nova `src/partner/` (2 arquivos), uma linha em `src/routes/index.ts`, testes novos em `tests/partner/`, seção no `README.md` (exemplos `curl` da API) e `AGENTS.md` (uma linha: a API é só tradução, não replicar regras). Nenhuma migração, nenhum arquivo de F01 a F04 além da linha de registro.

```mermaid
graph TD
    Parceiro["Parceiro (X-Api-Key)"] --> Chave["F02 exigirChaveParceiro (/api/partner/*)"]
    Chave --> Rotas["src/partner/routes.ts"]
    Rotas --> Dto["src/partner/dto.ts"]
    Rotas --> Lista["F03 listarEventosVendaveis (INV-5)"]
    Rotas --> Vagas["F04 vagasDisponiveis (INV-1)"]
    Rotas --> Comprar["F04 comprar (INV-1, INV-3, INV-5)"]
    Rotas --> Busca["F04 buscarIngressoPorId"]
    Lista --> DB[("SQLite events")]
    Vagas --> DB
    Comprar --> DB
    Busca --> DB
    Worker["F06 worker do gateway"] -. "confirma ou recusa depois" .-> DB
```

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Onde validar o corpo da compra | Só `comprar` (F04) valida; F08 apenas garante que o corpo é um objeto JSON | Revalidar e-mail e cartão em F08 antes de chamar | Uma única regra (sem divergência com a vitrine); F08 depende do texto `invalid_request` de F04, que é contrato fixo |
| Ordem dos erros | Herdar a ordem de `comprar` (corpo, evento, vaga) depois da chave de F02 | Checar evento em F08 antes de validar o corpo | Impossível errar a ordem do brief; custo: F08 não pode otimizar com uma consulta prévia de evento |
| `Content-Type` | Tolerante (parse do texto como JSON em qualquer tipo) | Exigir `application/json` e responder `422` ou `415` | Nunca rejeita parceiro válido; aceita mais do que o contrato descreve (inofensivo) |
| Disponibilidade na listagem | `vagasDisponiveis` por evento, fora de transação | Contagem própria em SQL agregada | Chamadas extras (aceitável para poucos eventos); nenhuma regra de vaga duplicada (INV-1) |
| Erro interno | `500 {"error":"internal_error"}` capturado por rota | Deixar o erro subir para o manipulador padrão do Hono | Corpo sempre JSON; custo: um `try/catch` em cada rota |

## 4. Component Overview

**Backend:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/partner/routes.ts` | New | Rotas da API de parceiros (`registrarParceiros(app)`) | Ler o corpo JSON com tolerância; chamar as funções donas; mapear resultados para status e corpos fixos; capturar exceção como `500 internal_error`; cabeçalho `Cache-Control: no-store` |
| `src/partner/dto.ts` | New | Serialização do contrato fixo | `eventoParaApi(db, evento)`, `ingressoParaApi(ingresso)`, `ingressoCriadoParaApi(ingresso)`; garante as chaves exatas e `checkedIn` booleano |
| `src/routes/index.ts` | Modified | Registro de rotas | Uma linha: `registrarParceiros(app); // F08` |

**Tests:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `tests/partner/dto.test.ts` | New | Serialização | Chaves exatas, `startsAt` com `-03:00`, `checkedIn` booleano |
| `tests/partner/http.test.ts` | New | Contrato HTTP via `app.request` | 401, listagem, compra, erros e ordem, consulta |
| `tests/partner/concurrency.test.ts` | New | Forma HTTP da lotação | 30 `POST` simultâneos (processos/`Promise.all` sobre o mesmo arquivo de banco) |

**Database:** nenhuma migração (sem tabela nova; usa `events`, `tickets`, `payments` de F03 e F04).

## 5. API Contracts

Todas as rotas: autenticação por cabeçalho `X-Api-Key` (F02); respostas `application/json`; ids são strings (`evt_` + 8 caracteres e `tkt_` + 8 caracteres, escolhidos por F03 e F04).

### 5.1 Erro de autenticação (todas as rotas)

Sem `X-Api-Key`, vazia ou diferente da chave do README (`catraca-partner-dev-key`, ou `PARTNER_API_KEY`):

| Code | HTTP Status | Body |
|------|-------------|------|
| `unauthorized` | 401 | `{"error":"unauthorized"}` |

A resposta vem de F02 antes de qualquer rota; vale também para corpo inválido ou evento inexistente.

### 5.2 `GET /api/partner/events`

**Method / Path / Auth:** GET `/api/partner/events`, chave de parceiro. Sem parâmetros (parâmetros de consulta são ignorados).

**Response (200):**

| Field | Type | Description |
|-------|------|-------------|
| `[].id` | `string` | id do evento (`evt_...`) |
| `[].name` | `string` | nome |
| `[].startsAt` | `string` | início em ISO 8601 com `-03:00` (`2026-12-05T21:00:00-03:00`), via `formatarInicioIso` |
| `[].priceCents` | `integer` | preço vigente em centavos |
| `[].availableSeats` | `integer` | vagas disponíveis (R05), `vagasDisponiveis` |

```json
[
  { "id": "evt_8f2k0a1b", "name": "Jazz no Porão", "startsAt": "2026-12-05T21:00:00-03:00", "priceCents": 10000, "availableSeats": 2 }
]
```

Só eventos publicados e não cancelados (INV-5). Rascunho e cancelado não aparecem. Lista vazia: `[]`.

### 5.3 `POST /api/partner/events/{eventId}/purchases`

**Method / Path / Auth:** POST, chave de parceiro. `eventId` na URL.

**Request:**

| Field | Type | Required | Validation (de `comprar`, F04) | Description |
|-------|------|----------|-------------------------------|-------------|
| `buyerEmail` | `string` | Yes | formato de e-mail, até 254 caracteres; gravado em minúsculas | e-mail do comprador |
| `cardNumber` | `string` | Yes | exatamente 16 dígitos `0-9` | número do cartão (só o final é gravado) |

```json
{ "buyerEmail": "ana@example.com", "cardNumber": "4000000000000001" }
```

**Response (202):**

| Field | Type | Description |
|-------|------|-------------|
| `ticketId` | `string` | `tkt_...` |
| `code` | `string` | código de 8 caracteres `A-Z0-9` (R09) |
| `status` | `string` | sempre `pending` |

```json
{ "ticketId": "tkt_51xq0a1b", "code": "K7Q2M9XA", "status": "pending" }
```

**Error Codes (verificados nesta ordem, depois da chave):**

| Code | HTTP Status | Quando |
|------|-------------|--------|
| `invalid_request` | 422 | corpo vazio, JSON ilegível, não objeto, maior que 16 KiB, campo faltando, e-mail mal formado, cartão sem 16 dígitos ou de tipo errado |
| `event_not_available` | 404 | evento inexistente, rascunho ou cancelado |
| `sold_out` | 409 | sem vaga disponível |
| `internal_error` | 500 | exceção interna; nenhum ingresso foi criado |

Corpo inválido tem precedência sobre evento inexistente; evento cancelado com lotação cheia responde `404`, não `409` (F04 A23).

### 5.4 `GET /api/partner/tickets/{ticketId}`

**Method / Path / Auth:** GET, chave de parceiro.

**Response (200):**

| Field | Type | Description |
|-------|------|-------------|
| `ticketId` | `string` | `tkt_...` |
| `code` | `string` | código do ingresso |
| `eventId` | `string` | `evt_...` |
| `status` | `string` | `pending`, `confirmed`, `declined`, `cancelled` ou `refunded` |
| `checkedIn` | `boolean` | já passou pelo check-in |

```json
{ "ticketId": "tkt_51xq0a1b", "code": "K7Q2M9XA", "eventId": "evt_8f2k0a1b", "status": "confirmed", "checkedIn": false }
```

**Error Codes:**

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `ticket_not_found` | 404 | `ticketId` que não existe (inclui formato estranho, caixa trocada, tentativa de injeção) |

## 6. Data Model

Sem mudança de esquema. F08 só lê `events` (via F03) e escreve ingressos exclusivamente por `comprar` (F04) nas tabelas `tickets` e `payments`. Colunas relevantes para o avaliador (interface documentada por F04): `tickets(id, event_id, code, status, checked_in, price_paid_cents, channel, participant_id, buyer_email)`, `payments(ticket_id, card_last4)`, `events(id, capacity, price_cents, status, cancelled_at)`.

## 7. Testing Strategy

Testes do implementador (Vitest, banco temporário, `app.request` sobre `createApp`; adicionais, nunca substituem a Seção 8 nem o contrato):

| Test File | Test Type | Target | Coverage Goal |
|-----------|-----------|--------|---------------|
| `tests/partner/dto.test.ts` | Unit | `src/partner/dto.ts` | 100% |
| `tests/partner/http.test.ts` | Integration (HTTP) | as três rotas | todos os ramos de `routes.ts` |
| `tests/partner/concurrency.test.ts` | Integration (concorrência) | `POST .../purchases` | 30 simultâneas |

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `dto: evento_tem_so_cinco_chaves` | serializa um evento | chaves exatas `id,name,startsAt,priceCents,availableSeats` |
| `dto: starts_at_com_menos_tres` | início 2026-12-06T00:00:00Z | `2026-12-05T21:00:00-03:00` |
| `dto: checkedIn_booleano` | ingresso com `checked_in` 0 e 1 | `false` e `true`, tipo booleano |
| `dto: ingresso_nao_vaza_dados` | serializa ingresso | sem `buyerEmail`, `participantId`, `pricePaidCents`, `channel` |
| `http: sem_chave_401_nas_tres_rotas` | sem cabeçalho, vazio, errado | `401` e `{"error":"unauthorized"}` |
| `http: 401_vence_422_e_404` | sem chave + corpo inválido + evento inexistente | `401` |
| `http: lista_so_vendaveis` | rascunho, publicado, cancelado | só o publicado, cinco chaves |
| `http: lista_available_seats_cai_apos_compra` | compra e lista de novo | `availableSeats` diminui em 1 |
| `http: compra_202_pending` | corpo válido | `202`, chaves exatas, `status` `pending`, linha `tickets` canal `api` sem participante |
| `http: compra_nao_espera_gateway` | cartão `...0003` | resposta em menos de 1 s, ingresso `pending` |
| `http: compra_422_casos` | cartão `123`, 15 e 17 dígitos, número JSON, `null`, e-mail ruim, campo faltando, JSON ilegível, `[]`, `null`, corpo vazio, corpo gigante | `422 invalid_request`, nenhum ingresso criado |
| `http: ordem_422_404_409` | combinações corpo/evento/vaga | `422` vence `404`; `404` vence `409`; `409` só com evento vendável cheio |
| `http: compra_404_evento_indisponivel` | inexistente, rascunho, cancelado | `404 event_not_available`, nenhum ingresso |
| `http: compra_409_sold_out` | lotação 1, duas compras | `202` e `409 sold_out`, uma linha em `tickets` |
| `http: campos_extras_ignorados` | corpo com `status`, `priceCents` | ingresso `pending` com preço do evento |
| `http: content_type_tolerante` | `application/json; charset=utf-8` e sem cabeçalho | `202` |
| `http: consulta_200_qualquer_canal` | ingresso API e ingresso vitrine (inserido via F04) | cinco chaves, `checkedIn` booleano, status cru |
| `http: consulta_status_cru` | cada status e check-in | valor da API, nunca rótulo |
| `http: consulta_404_ticket_not_found` | inexistente, caixa trocada, injeção | `404 ticket_not_found` |
| `concurrency: rajada_30_via_http_5_aceitas_25_esgotadas` | lotação 5, 30 `POST` simultâneos, 3 eventos novos | 5 `202` e 25 `409`; 5 ocupadas; 5 códigos distintos |

### Black-box acceptance tests (feitos pelo avaliador, só HTTP ou comandos; detalhados em `contract.md`)

Os testes de aceite caixa-preta, um por regra e invariante, estão na tabela da Seção 8 e como itens C1 a C22 de `contract.md`. Cada critério de aceite do PRD para F08 e cada critério de integração que cita F08 está mapeado ali (marcando `covered by F<outra>` quando a prova final pertence a outra feature).

## 8. Traceability and Invariants

### 8.1 Rule coverage

| Rule / Criterion | Satisfied by | Black-box test (nível HTTP) |
|------------------|--------------|-----------------------------|
| `[R02]` só publicado e não cancelado na listagem e na compra | `GET /events` chama `listarEventosVendaveis`; `POST` recusa via `comprar` (`event_not_available`) | C2, C3, C9 |
| `[R05]` `availableSeats` = lotação menos ocupadas; zero em cancelado | `vagasDisponiveis` (F04) por evento da lista | C3, C12 |
| `[R06]` compra de um ingresso, `202` imediato, nasce `pending` e ocupa vaga | `comprar(..., 'api')` e resposta `202` sem gateway | C4, C5, C12 |
| `[R07]` sem vaga `409 sold_out`; nunca passa da lotação com concorrência | resultado `sold_out` de `comprar`; reserva atômica de F04 | C10, C11 |
| `[R09]` código único, o mesmo que o check-in aceita | `code` vem do ingresso criado por F04; `GET` o devolve | C4, C5, C17 (aceitação no check-in: `covered by F09`) |
| Corpo inválido (`"cardNumber":"123"`) `422`; precedência sobre evento | `invalid_request` de `comprar`, que valida antes de achar o evento | C8, C9 |
| Evento inexistente, rascunho ou cancelado `404 event_not_available` | `event_not_available` de `comprar` | C9, C14 |
| `GET /tickets/{id}` 200 com cinco campos; inexistente `404 ticket_not_found` | `buscarIngressoPorId` + `ingressoParaApi` | C5, C6, C7 |
| Três rotas `401 unauthorized` sem chave ou chave inválida | guarda de F02 montada em `/api/partner/*` | C1 |
| Compras pela API não ficam vinculadas a participante e valem para lotação, painel, check-in, cancelamento | canal `api`, `participant_id` nulo; reserva e status são de F04 | C4, C15, C16 (painel `covered by F10`, check-in `covered by F09`, cancelamento `covered by F11`) |

### 8.2 Owned invariants

Nenhuma. F08 não é dona de invariante compartilhada (PRD, Shared Invariants: donas são F02, F03, F04, F06, F09, F10). Sem invariante sem dono.

### 8.3 Consumed invariants

| Invariante | Dono / contrato chamado | Declaração |
|------------|-------------------------|-----------|
| `[INV-1]` vagas e reserva atômica | F04: `comprar` (reserva em `BEGIN IMMEDIATE`, `sold_out`) e `vagasDisponiveis` | Esta feature não recalcula vagas nem compara lotação com ocupadas; `availableSeats` é o retorno de `vagasDisponiveis` e o `409` é o `sold_out` de `comprar` |
| `[INV-5]` evento vendável | F03: `listarEventosVendaveis` (listagem) e o predicado `eventoVendavel` aplicado dentro de `comprar` | Esta feature não escreve condição de status de evento nem consulta própria de eventos à venda |
| `[INV-2]` transições de status | F04 (`transicionarIngresso`, `marcarCheckIn`) | F08 só lê `status` e `checked_in`; nunca escreve em `tickets` fora de `comprar` |
| `[INV-3]` preço pago | F04 grava `price_paid_cents` na reserva | F08 não lê nem escreve preço pago; `priceCents` da listagem é o preço vigente do evento |
| Guarda de chave (F02) | `exigirChaveParceiro` | Não reaplicada nem reescrita; F08 não lê `X-Api-Key` |

### 8.4 Interaction scenarios

| Cenário (PRD) | Resultado observável | Item |
|---------------|----------------------|------|
| `[INV-1]` 30 compras simultâneas pela API, lotação 5 (e evento novo) | exatamente 5 `202` e 25 `409 sold_out`; 5 ingressos pendentes ou confirmados no banco (painel: `covered by F10`) | C11 |
| `[INV-1]` lotação 2 com 2 pendentes; cai uma recusa | `availableSeats` 0, depois 1; nova compra `202`, a seguinte `409` | C12 |
| `[INV-1]` cancelar enquanto compras chegam | cada resposta é `202`, `404` ou `409`; nenhum ingresso criado depois do cancelamento; compra posterior `404`; evento some da lista | C14 |
| `[INV-5]` rascunho, publicado, cancelado | rascunho: fora da lista e compra `404`; publicado: na lista e compra `202`; cancelado: some e compra `404` | C2, C3, C9, C14 |
| `[INV-2]` consulta depois de mudança de status | `GET` reflete `confirmed`, `declined`, `cancelled`, `refunded` e `checkedIn` `true` | C6 |
| `[INV-3]` mudança de preço entre compras | lista mostra o preço novo; ingresso antigo mantém o preço pago (verificado no banco; Receita: `covered by F10`) | C13 |
| `[F06]` resposta do gateway depois da compra | a compra já respondeu `202 pending`; `GET` passa a `confirmed` ou `declined` quando F06 age | C4, C18 (`covered by F06` na parte do worker) |
