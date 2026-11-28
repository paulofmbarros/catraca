# Spec: F09 Check-in

Complexidade: **simple** (1 rota POST, 1 seção da página de gestão, 6 arquivos novos de código e 1 linha em `src/routes/index.ts`, nenhuma migração, nenhuma dependência nova). Feature de domínio, Wave 5, dona de **INV-7**; consome INV-2 (F04) e INV-6 (F02). Paralela a F05, F06, F07, F08, F10 (nenhum arquivo em comum).

## 1. Technical Overview

**What:** a seção "Check-in" da página de gestão do evento (`/organizer/events/{eventId}`): um campo de código e o botão `Validar`. O organizador dono informa o código de um ingresso (vitrine ou API) e vê, logo abaixo do campo, exatamente uma das cinco mensagens de R10, escolhida pela primeira situação verdadeira na ordem fixa. Na quinta situação o ingresso passa a `checkedIn` verdadeiro, uma única vez, mesmo com requisições simultâneas.

**Why:** a porta do evento precisa de uma resposta inequívoca e de uso único do ingresso. Esta feature é a **dona única** da ordem das mensagens e da decisão "libera ou não" (INV-7); a marcação em si (`marcarCheckIn`) e a leitura do ingresso são de F04 (INV-2) e o acesso é de F02 (INV-6). Nada aqui conta vagas, altera status de ingresso ou decide propriedade do evento.

**Scope:**

Included (PRD F09, sem divisão Core/Full):
- Seção `Check-in` registrada por diretório (F03): `src/checkin/checkin.secao.tsx`, ordem 30, sem editar `src/events/*`.
- `POST /organizer/events/{eventId}/check-in` (campo `code`), protegido pelo middleware de organizador (F02, já montado em `/organizer/*`) e por `exigirDonoDoEvento`.
- Normalização do código (espaços removidos, maiúsculas) e as cinco mensagens de R10 na ordem fixa.
- Uso único sob concorrência: a marcação é `marcarCheckIn` (um `UPDATE` condicional de F04); a mensagem só é `Entrada liberada` quando **esta** chamada marcou.
- Falha de gravação: nunca `Entrada liberada`; ingresso segue sem check-in.
- Módulo exportado para consumidores (F11 e testes): `MENSAGENS_CHECKIN`, `normalizarCodigo`, `validarCheckin`.

Excluded:
- Painel e suas definições (F10, INV-4), cancelamento e estorno (F11), transições de status (F04/F06), edição (F05), compra (F04/F07/F08).
- Desfazer check-in, lista de presentes, histórico de quem/quando validou, leitura por câmera/QR (fora do PRD).
- Janela de horário para o check-in (o brief não limita; ver A9).

**Consumes:**
- F02: `exigirDonoDoEvento(c, evento)` (INV-6), `usuarioAtual(c)`, `errorPage`/`Layout`/`htmlResponse` (`src/web/layout.tsx`), `registrarRotas` (`src/routes/index.ts`), middleware `/organizer/*` (302 `/login` para visitante, 403 para participante) e `checarOrigem` (CSRF).
- F03: `buscarEventoPorId`, tipo `Evento`, `STATUS_EVENTO`; `obterSecoes`/`renderizarSecoes` (`src/events/sections.ts`) e `gestaoPage` (`src/events/views.tsx`) para devolver a página de gestão completa após o POST; registro de seções por diretório.
- F04: `buscarIngressoPorCodigo(db, eventoId, codigo)`, `buscarIngressoPorId`, `marcarCheckIn(db, id)`, tipo `Ingresso` (`status`, `checkedIn`), `STATUS_INGRESSO`.

**Provides:**
- A seção "Check-in" e a rota `POST /organizer/events/{eventId}/check-in`.
- `src/checkin/mensagens.ts`: as cinco mensagens como constantes únicas (INV-7) e `normalizarCodigo`. F11 e qualquer outra feature que precise do texto importam daqui, nunca copiam o literal.
- `src/checkin/service.ts`: `validarCheckin(db, eventoId, codigoBruto)`, a decisão completa de R10.

### Assumptions e Decisions (auto-aceitas em modo batch; revisar e corrigir se necessário)

Escopo: **full scope, sem divisão Core/Full** no PRD para F09 (política Auto-Accept, linha "Scope").

| # | Decisão (o PRD não fixa) | Origem / linha da política |
|---|---------------------------|----------------------------|
| A1 | Identificadores TypeScript em ASCII sem acento: `validarCheckin`, `normalizarCodigo`, `MENSAGENS_CHECKIN`, `resultado-checkin`. Pasta `src/checkin/`. | partial PRD spec; padrão de F02/F03/F04 |
| A2 | Rota: `POST /organizer/events/{eventId}/check-in`, formulário `application/x-www-form-urlencoded` (multipart também aceito pelo parser), campo único `code`. Não há `GET` próprio: a seção vive na página de gestão. | partial PRD spec |
| A3 | Resposta do POST: **`200` com a página de gestão completa** (mesmas seções de um `GET`) mais o resultado, sem redirecionar. Motivo: a mensagem não pode ir em URL nem em cookie (forjável) e F09 não cria estado de "flash". Consequência aceita: recarregar a resposta reenvia o formulário (repete a validação; um segundo envio de ingresso liberado devolve `Ingresso já utilizado`, comportamento correto). Os cinco resultados de R10 usam `200`; só falha interna usa `500` (A10). | partial PRD spec |
| A4 | Marcação do resultado na página: `<p id="resultado-checkin" role="status" data-resultado="<chave>">mensagem</p>` imediatamente após o formulário, em destaque (negrito e cor por resultado). Chaves: `invalido`, `cancelado`, `nao_confirmado`, `ja_utilizado`, `liberado`, `erro`. O elemento **só existe** depois de um envio (a página aberta por `GET` não o contém). É o gancho estável para o avaliador, porque o texto `Evento cancelado` pode aparecer em outras partes da página (selo de F03, aviso de F05). | partial PRD spec |
| A5 | Normalização: remover **todo** espaço em branco Unicode (`\s`, inclusive tabulação, quebra de linha e espaço não separável), em qualquer posição, e converter para maiúsculas. Nenhuma outra transformação (sem remover hífen, sem cortar prefixo). Depois, a busca é por igualdade exata dentro do evento (`buscarIngressoPorCodigo`); prefixo, sufixo, curingas (`%`, `_`, `*`) e SQL não casam com nada. Entrada que não é texto (campo ausente, repetido ou arquivo) conta como código vazio. | PRD: "espaços removidos, maiúsculas"; resto = partial PRD spec |
| A6 | Código vazio, só com espaços ou ausente: `Ingresso inválido para este evento` (PRD Error Handling), sem consultar o banco. | PRD |
| A7 | A seção aparece em **qualquer status do evento** (rascunho, publicado, cancelado) e o campo **continua disponível** em evento cancelado, para que a lista de R10 seja observável inteira (código de outro evento continua `Ingresso inválido...` mesmo com o evento cancelado). A mensagem `Evento cancelado` só aparece como resultado de um envio, nunca fixa na página. Rascunho nunca tem ingresso: todo código resulta em `Ingresso inválido para este evento`. | PRD: "pode ocupar o lugar do campo; se o campo continuar disponível, vale a lista" |
| A8 | Campo após o envio: vazio depois de `Entrada liberada` (PRD Experience); nos demais resultados mantém o texto digitado (no máximo 64 caracteres, sempre escapado) para o organizador corrigir. O foco volta ao campo (`autofocus`). | PRD Experience; resto = partial PRD spec |
| A9 | Sem janela de horário: a data de início do evento não restringe o check-in (o brief não a menciona; um evento já iniciado ou terminado e não cancelado libera normalmente). | partial PRD spec |
| A10 | Falha de gravação (`marcarCheckIn` lança exceção, por exemplo banco bloqueado): `500`, mesma página de gestão, `data-resultado="erro"` com o texto `Não foi possível registrar o check-in. Tente novamente.`; **nunca** `Entrada liberada`, e o ingresso continua sem check-in. Detalhe técnico só no log do servidor; o número do cartão nunca é lido. | PRD Error Handling; texto = partial PRD spec |
| A11 | Corrida com cancelamento ou estorno: se `marcarCheckIn` devolve `false` (outra chamada marcou, ou o ingresso deixou de ser `confirmed` entre a leitura e a marcação), a decisão é **refeita sobre uma leitura nova** (evento, ingresso) pela mesma lista de R10; `Entrada liberada` só sai quando esta chamada marcou. Se mesmo assim nenhuma das quatro primeiras situações explica a falha, o resultado é `erro` (A10), nunca `liberado`. | INV-2, PRD Capabilities |
| A12 | Sem migração, sem tabela nova, sem sonda de linha de comando e sem variável de ambiente nova. O contrato cria ingressos pela sonda `probe` de F04 (e pela API de F08 quando integrada). | decisão do time (padrão F04) |
| A13 | Sem registro de auditoria (quem validou e quando): o PRD só exige `checkedIn` booleano. | partial PRD spec |
| A14 | Ordem da seção: 30 (Painel 10, Edição 20, Check-in 30, Cancelamento 90), id `checkin`. | AGENTS.md (F03) |

## 2. Architecture Impact

Componentes afetados: `src/checkin/*` (novo), `src/routes/index.ts` (uma linha), `AGENTS.md` (bloco "Módulo de check-in", como as features anteriores fizeram). Nenhum arquivo de F01 a F04 muda.

```mermaid
graph TD
    O["Organizador dono"] --> W["Pagina de gestao /organizer/events/id"]
    W --> S["Secao checkin (checkin.secao.tsx)"]
    S --> F["Formulario Validar"]
    F --> R["POST /organizer/events/id/check-in"]
    R --> MW["Middleware /organizer (F02)"]
    MW --> G["exigirDonoDoEvento (F02, INV-6)"]
    G --> V["validarCheckin (INV-7)"]
    V --> N["normalizarCodigo"]
    V --> Q["buscarIngressoPorCodigo + buscarEventoPorId (F04, F03)"]
    V --> M["marcarCheckIn (F04, INV-2)"]
    Q --> D[("SQLite: tickets, events")]
    M --> D
    V --> RES["resultado + mensagem (mensagens.ts)"]
    RES --> P["Pagina de gestao completa (F03: renderizarSecoes + gestaoPage)"]
```

Fluxo da decisão (`validarCheckin`), na ordem de R10, sempre sobre leituras do instante da chamada:

```mermaid
graph TD
    A["codigo bruto"] --> B["normalizar"]
    B --> C{"vazio?"}
    C -->|sim| I1["invalido"]
    C -->|nao| D{"ingresso existe neste evento?"}
    D -->|nao| I1
    D -->|sim| E{"evento cancelado?"}
    E -->|sim| I2["cancelado"]
    E -->|nao| F{"status = confirmed?"}
    F -->|nao| I3["nao_confirmado"]
    F -->|sim| G{"checkedIn?"}
    G -->|sim| I4["ja_utilizado"]
    G -->|nao| H{"marcarCheckIn: esta chamada marcou?"}
    H -->|sim| I5["liberado"]
    H -->|nao| X["reler e reavaliar (A11)"]
```

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Uso único sob concorrência | Só `marcarCheckIn` (UPDATE condicional de F04) decide quem libera; a leitura prévia serve apenas às mensagens 3 e 4 | Transação própria ou bloqueio na seção | Sem estado extra em F09 (INV-2 é de F04); custa a releitura de A11 no caso raro de corrida |
| Onde mora a ordem das mensagens | Uma função (`validarCheckin`) e um arquivo de constantes (`mensagens.ts`) | Mensagens espalhadas na view/rota | Um único dono para INV-7; F11 e testes importam o texto sem copiar |
| Resposta do POST | Página de gestão completa com `200`, sem redirecionar | Redirect 303 com mensagem em query/cookie | Mensagem fiel ao envio e sem canal forjável; recarregar reenvia o POST (aceito, A3) |
| Como a seção sabe o resultado | Mapa fraco (`WeakMap`) indexado pelo objeto `Request` da chamada, preenchido pela rota e lido pela seção | Estender `AppEnv` (arquivo de F02) ou passar por argumento (contrato de seções de F03 não permite) | Zero edição em arquivos compartilhados; estado vive só durante a requisição |
| Evento cancelado | Campo continua; vale a lista de R10 | Esconder o campo e mostrar `Evento cancelado` fixo | A lista inteira fica observável (INV-7: inválido antes de cancelado); a mensagem aparece só por envio |
| Entrada vazia ou hostil | Trata como código vazio/inexistente e responde `200` com `Ingresso inválido para este evento`; nunca `500` | Rejeitar com `422` | Atende o PRD (código vazio = inválido) e o "sem erro visível" ao organizador |

## 4. Component Overview

**Frontend (renderizado no servidor, JSX do Hono):**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/checkin/checkin.secao.tsx` | New | Seção descoberta por diretório (`secao = { id: 'checkin', ordem: 30, renderizar }`) | Renderizar o formulário e, se houver resultado desta requisição, a mensagem; devolver HTML para qualquer status do evento |
| `src/checkin/views.tsx` | New | Marcação da seção | Formulário (`code`, `Validar`), elemento `resultado-checkin` com `role="status"` e `data-resultado`, estilo de destaque, escape do valor digitado |

**Backend:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/checkin/mensagens.ts` | New | INV-7: texto e normalização | `MENSAGENS_CHECKIN` (cinco textos + texto de erro), tipo `ResultadoCheckin`, `normalizarCodigo(bruto: unknown): string` |
| `src/checkin/service.ts` | New | INV-7: decisão de R10 | `validarCheckin(db, eventoId, codigoBruto)` devolve `{ resultado, mensagem, ingressoId? }`; chama F04 e F03; trata falha de gravação e corrida (A10, A11) |
| `src/checkin/estado.ts` | New | Resultado da requisição corrente | `WeakMap<Request, Estado>`: `definirResultado(c, r)` e `resultadoDaRequisicao(c)` |
| `src/checkin/routes.tsx` | New | Rota do POST | `registrarCheckin(app)`: carrega evento, `exigirDonoDoEvento`, chama `validarCheckin`, relê o evento, renderiza a página de gestão completa (F03) com o status HTTP correto |
| `src/routes/index.ts` | Modified (uma linha) | Registro de rotas | `registrarCheckin(app); // F09` |
| `AGENTS.md` | Modified (bloco novo) | Porta de entrada dos agentes | Bloco "Módulo de check-in (F09: importe, nunca reimplemente)" para F11 |

**Database:** nenhuma migração. Leitura de `tickets` e `events` pelas funções de F03/F04; escrita só por `marcarCheckIn`.

## 5. API Contracts

### Endpoint: Validar código de check-in

- **Method:** POST
- **Path:** `/organizer/events/{eventId}/check-in`
- **Authentication:** sessão de organizador (cookie `catraca_session`); proteção de origem (`checarOrigem`) herdada.
- **Ordem de guardas:** middleware `/organizer/*` (F02) → carregar evento → `exigirDonoDoEvento` (F02) → ler o corpo → `validarCheckin`. O corpo só é lido depois de provado o dono: para quem não é dono nada do corpo é processado.

**Request** (`application/x-www-form-urlencoded`):

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `code` | `string` | Não | qualquer texto; normalizado (A5); ausente/vazio = código vazio | Código do ingresso, 8 caracteres `A-Z0-9` quando válido |

Campos extras (`eventId`, `status`, `organizerId`...) são ignorados; o evento vem só da URL e o dono, só da sessão.

**Request Example:**
```
POST /organizer/events/evt_8f2k4x1q/check-in
Content-Type: application/x-www-form-urlencoded

code=+k7q2 m9xa+
```

**Response (200, HTML):** a página de gestão completa do evento, contendo, logo após o formulário da seção:

| Situação (primeira verdadeira) | `data-resultado` | Texto exato do elemento |
|--------------------------------|------------------|-------------------------|
| 1. código vazio, inexistente ou de outro evento | `invalido` | `Ingresso inválido para este evento` |
| 2. evento cancelado | `cancelado` | `Evento cancelado` |
| 3. ingresso não está `confirmed` | `nao_confirmado` | `Ingresso não confirmado` |
| 4. ingresso já tem `checkedIn` | `ja_utilizado` | `Ingresso já utilizado` |
| 5. nenhuma das anteriores (e `marcarCheckIn` marcou) | `liberado` | `Entrada liberada` |

**Response Example (trecho):**
```html
<section id="checkin">
  <h2>Check-in</h2>
  <form method="post" action="/organizer/events/evt_8f2k4x1q/check-in">
    <label for="codigo-checkin">Código do ingresso</label>
    <input id="codigo-checkin" name="code" type="text" value="" autocomplete="off" autofocus />
    <button type="submit">Validar</button>
  </form>
  <p id="resultado-checkin" role="status" data-resultado="liberado">Entrada liberada</p>
</section>
```
(O elemento `resultado-checkin` é uma única linha, sem espaço entre a tag e o texto.)

**Error Codes:**

| Code | HTTP Status | Description |
|------|-------------|-------------|
| (sem código) | 302 `/login` | Visitante (middleware F02); nada do corpo é processado |
| (sem código) | 403 `Acesso restrito a organizadores` | Participante (middleware F02) |
| (sem código) | 403 `Origem não permitida` | `Origin` de outro host (`checarOrigem`, F02) |
| `Evento não encontrado` | 404 | Evento inexistente **ou** de outro organizador (INV-6, idêntico byte a byte); nada do evento no corpo; nenhum ingresso é alterado |
| `erro` | 500 | Falha de gravação (A10): página de gestão com `data-resultado="erro"` e `Não foi possível registrar o check-in. Tente novamente.`; ingresso sem check-in |

## 6. Data Model

Sem migração. Colunas lidas (definidas por F03/F04, Seção 6 de cada spec):

| Tabela | Colunas usadas por F09 | Uso |
|--------|------------------------|-----|
| `tickets` | `id`, `event_id`, `code`, `status`, `checked_in` | Busca por `(event_id, code)` (índice único `ux_tickets_code`); a escrita é só `checked_in` 0 → 1, feita por `marcarCheckIn` (gatilho `trg_tickets_checkin` de F04 é a rede de segurança: só de 0 para 1 e só em `confirmed`) |
| `events` | `id`, `status` | Detecção de `cancelled` (`STATUS_EVENTO.cancelled`) |

`checked_in` permanece 1 depois do estorno (F04, C20): o ingresso estornado deixa de contar em Check-ins por definição de INV-4 (F10), não por F09 desfazer algo.

## 7. Testing Strategy

Testes do implementador (Vitest, banco temporário via `tests/tickets/helpers.ts`: `setupDb`, `novoEvento`, `inserirIngresso`, `ingressoEm`); são adicionais aos testes caixa-preta da Seção 8 e do `contract.md`, que o avaliador executa.

| Test File | Test Type | Target | Coverage Goal |
|-----------|-----------|--------|---------------|
| `tests/checkin/mensagens.test.ts` | Unit | `normalizarCodigo`, constantes | 100% |
| `tests/checkin/service.test.ts` | Unit (banco temporário) | `validarCheckin` | 95% |
| `tests/checkin/http.test.ts` | Integration (`createApp` + `app.request`) | rota, seção, guardas | 90% |
| `tests/checkin/concorrencia.test.ts` | Integration | uso único sob rajada | cenários críticos |

**`tests/checkin/mensagens.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `normaliza_espacos_e_maiusculas` | `" k7q2 m9xa\t\n"`, NBSP interno | `K7Q2M9XA` |
| `normaliza_nao_texto_como_vazio` | `undefined`, `null`, `File`, array, número | `''` |
| `constantes_exatas` | As cinco mensagens e a de erro | igualdade literal com o brief (acentos NFC) |

**`tests/checkin/service.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `liberada_depois_ja_utilizado` | confirmado: 1ª chamada liberada, 2ª `ja_utilizado` | `checkedIn` 1 só depois da 1ª; status segue `confirmed` |
| `pendente_nao_confirmado` | pendente | `nao_confirmado`, `checkedIn` 0 |
| `recusado_cancelado_estornado_nao_confirmado` | os três status | `nao_confirmado` nos três |
| `codigo_inexistente_vazio_e_de_outro_evento` | `ZZZZZZZZ`, `''`, `'   '`, código de outro evento | `invalido` nos quatro; nada marcado |
| `ordem_invalido_antes_de_cancelado` | evento cancelado + código de outro evento | `invalido` |
| `ordem_cancelado_antes_de_nao_confirmado_e_ja_utilizado` | evento cancelado com ingresso `refunded`, `pending->cancelled`, `declined` e `refunded` com `checkedIn` | `cancelado` nos quatro |
| `ordem_nao_confirmado_antes_de_ja_utilizado` | evento publicado, ingresso `refunded` com `checkedIn` 1 | `nao_confirmado` |
| `normaliza_antes_de_buscar` | minúsculas e espaços internos | `liberado` |
| `curingas_e_prefixos_nao_casam` | `%`, `_`, `*`, 7 caracteres, 9 caracteres | `invalido` |
| `falha_de_gravacao_nunca_libera` | gatilho do banco aborta o UPDATE de `checked_in` | resultado `erro`, `checkedIn` 0 |
| `corrida_com_estorno_reavalia` | ingresso vira `refunded` entre leitura e marcação (simulado por stub da marcação) | `nao_confirmado` ou `cancelado`, nunca `liberado` |

**`tests/checkin/http.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `secao_checkin_na_gestao` | GET da gestão como dono | 200; `Check-in`, `name="code"`, `Validar`, sem `resultado-checkin` |
| `post_libera_e_limpa_campo` | confirmado, POST | 200; elemento com `Entrada liberada`; campo sem o código; `checkedIn` 1 |
| `post_repetido_ja_utilizado` | mesmo código de novo | `Ingresso já utilizado` |
| `post_pendente_e_invalidos` | pendente, `ZZZZZZZZ`, vazio, outro evento | mensagens exatas |
| `post_evento_cancelado` | evento cancelado | `Evento cancelado` no elemento; `Ingresso inválido...` para código de outro evento |
| `post_ingresso_da_api` | canal `api` confirmado | `Entrada liberada` |
| `post_outro_organizador_404` | B no evento de A com código válido | 404, `Evento não encontrado`, sem nome; ingresso intacto; corpo idêntico ao de evento inexistente |
| `post_participante_403_e_visitante_302` | sem organizador | 403 / 302 `/login`; ingresso intacto |
| `post_origem_cruzada_403` | `Origin` estranha | 403; ingresso intacto |
| `post_corpo_hostil_nao_quebra` | sem `code`, repetido, JSON, 5000 caracteres, `<script>` | 200 `Ingresso inválido...`; sem `<script>` literal; nunca 500 |
| `post_falha_de_gravacao_500` | gatilho aborta o UPDATE | 500; `erro`; sem `Entrada liberada`; `checkedIn` 0 |
| `secao_e_unica_e_na_ordem` | página com seção de exemplo de ordem 5 e 90 | `Check-in` aparece uma vez, entre elas |

**`tests/checkin/concorrencia.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `vinte_posts_simultaneos_um_liberado` | 20 `app.request` em `Promise.all` no mesmo código confirmado, repetido 3 vezes com ingressos novos | por rodada exatamente 1 `Entrada liberada` e 19 `Ingresso já utilizado`; `checked_in` 1 |
| `codigos_distintos_nao_se_bloqueiam` | 10 ingressos confirmados em paralelo | 10 `Entrada liberada` |

### Testes de aceitação caixa-preta (HTTP/UI)

Especificados na Seção 8 (um por `[Rnn]`/`[INV-x]`) e executáveis pelo `contract.md` (itens C1 a C22). Os do `contract.md` são o que o avaliador roda; os de cima são do implementador.

### Testes de integração (PRD, Cross-Feature Integration que cita F09)

| Critério PRD | Teste / item |
|--------------|--------------|
| `[F02->F09]` Check-in só do dono; B, participante e visitante não alcançam | `post_outro_organizador_404`, `post_participante_403_e_visitante_302`; contract C15 |
| `[F03->F09]` Seção aparece na gestão de F03 e reconhece evento cancelado | `secao_checkin_na_gestao`, `post_evento_cancelado`; contract C1, C8, C21 |
| `[F04->F09]` Código de F04 (vitrine ou API) validado; `pending` dá `Ingresso não confirmado`; `checkedIn` `true` em `GET /tickets/{id}` | `post_ingresso_da_api`, `post_pendente_e_invalidos`; contract C4, C13 |
| `[INV-2]` Dois check-ins simultâneos: um liberado, outro já utilizado, e Check-ins 1 no painel | `vinte_posts_simultaneos_um_liberado`; contract C10, C19 |
| `[INV-7]` Evento cancelado com ingresso estornado: `Evento cancelado`; código de outro evento: `Ingresso inválido...` | `ordem_invalido_antes_de_cancelado`; contract C8, C9 |

## 8. Traceability and Invariants

### 8.1 Rule coverage

| Rule / Invariant | Satisfied by | Black-box test (HTTP/UI) |
|------------------|--------------|--------------------------|
| `[R10]` mensagem 5, 4 (liberada, depois já utilizado) | `validarCheckin` passos 5 e 4; marcação por `marcarCheckIn` | `checkin_liberada_depois_ja_utilizado` (HTTP, C2); `checkin_ui_digitar_validar` (UI, C3) |
| `[R10]` mensagem 3 (não confirmado) | `validarCheckin` passo 3 | `checkin_pendente_nao_confirmado` (HTTP, C4); `checkin_recusado_cancelado_estornado` (HTTP, C5) |
| `[R10]` mensagem 1 (inválido: inexistente, de outro evento, vazio) | passos 1 e 2 da decisão, busca restrita ao evento | `checkin_codigos_invalidos` (HTTP, C6); `checkin_normaliza_codigo` (HTTP, C7) |
| `[R10]` mensagem 2 (cancelado) e ordem | passo 3 antes de 4 e 5, depois de 1 e 2 | `checkin_evento_cancelado` (HTTP, C8); `checkin_ordem_completa` (HTTP, C9) |
| `[R10]` ingresso da API aceito como o da vitrine | busca por `(evento, código)` independe do canal | `checkin_ingresso_api_e_vitrine` (HTTP, C13) |
| `[R09]` o `code` da compra é o que o check-in aceita | `buscarIngressoPorCodigo` (F04) | `checkin_ingresso_api_e_vitrine` (HTTP, C13); gateway real em C14 |
| `[R11]` (lado do check-in) estornado/cancelado após cancelar do evento | passos 2 e 3 | `checkin_apos_cancelamento_real` (HTTP/UI, C20; fluxo de cancelar: F11) |
| `[R12]` (lado do check-in) check-in não muda status; painel: Check-ins 1, Confirmados igual | `marcarCheckIn` só grava `checked_in` | `checkin_nao_altera_status` (HTTP, C2); `checkin_painel` (UI, C19; contagem: F10) |
| `[R13]` só o dono opera o check-in; B, participante e visitante não | guarda `exigirDonoDoEvento` + middleware (F02) antes de ler o corpo | `checkin_acesso_cruzado` (HTTP, C15) |
| `[INV-7]` | `mensagens.ts` + `validarCheckin` (dono) | C2 a C9, C13 |
| `[INV-2]` (consumida) | `marcarCheckIn` único ponto de escrita | `checkin_dois_simultaneos` (HTTP, C10), `checkin_corrida_com_estorno` (HTTP, C12) |
| `[INV-6]` (consumida) | `exigirDonoDoEvento` | `checkin_acesso_cruzado` (HTTP, C15) |
| `[INV-4]` (consumida) | F09 não calcula painel; só garante que o status não muda | `checkin_painel` (UI, C19) |

### 8.2 Owned invariants

**INV-7: mensagens de check-in na ordem fixa e uso único do ingresso.**
- **Módulo único:** `src/checkin/mensagens.ts` (os cinco textos) e `src/checkin/service.ts` (`validarCheckin`). Nenhuma outra feature escreve esses textos nem reordena as situações.
- **Contrato público:** `validarCheckin(db, eventoId, codigoBruto: unknown)` devolve `{ resultado: 'invalido' | 'cancelado' | 'nao_confirmado' | 'ja_utilizado' | 'liberado' | 'erro', mensagem: string, ingressoId?: string }`. A rota `POST /organizer/events/{eventId}/check-in` é a única superfície HTTP. `MENSAGENS_CHECKIN` é a fonte do texto para F11 e testes.
- **Ordem:** as situações são avaliadas em sequência, a primeira verdadeira vence (código/ingresso do evento, depois evento cancelado, depois status, depois `checkedIn`). A busca do ingresso é sempre restrita ao evento da URL, então "outro evento" e "inexistente" são indistinguíveis (mensagem 1) mesmo com o evento cancelado.
- **Uso único sob concorrência:** a liberação é decidida por **uma** instrução condicional de F04 (`UPDATE ... WHERE status='confirmed' AND checked_in=0`); de N requisições simultâneas, exatamente uma recebe `changes = 1` e é a única que responde `Entrada liberada`. As demais releem o ingresso e caem em `Ingresso já utilizado` (ou, se cancelamento/estorno ocorreu no meio, em `Evento cancelado` / `Ingresso não confirmado`). Há uma só instância do SQLite por processo e gravações serializadas pelo banco; não há transação própria nem cache em F09.
- **Falha:** exceção na marcação nunca vira `Entrada liberada` (A10); a resposta `500` não altera o ingresso.

### 8.3 Consumed invariants

| Invariante | Dono e contrato chamado | Declaração |
|------------|-------------------------|-----------|
| INV-2 (transições de status e check-in condicional) | F04: `marcarCheckIn(db, id)` devolve `true` só quando esta chamada marcou; `buscarIngressoPorCodigo(db, eventoId, codigo)`; status terminais `cancelled`/`refunded` | Esta feature **não recalcula** nem reimplementa a regra: nunca escreve `UPDATE tickets`, nunca muda `status`, só lê o ingresso e chama `marcarCheckIn` |
| INV-6 (acesso e propriedade do evento) | F02: `exigirDonoDoEvento(c, evento)`; middleware `exigirOrganizador` em `/organizer/*` | Esta feature **não recalcula** propriedade: não compara `organizerId` com o usuário nem escreve o texto `Evento não encontrado`; repassa a resposta da guarda |
| INV-4 (definições do painel) | F10: Confirmados inclui checados, Check-ins só de confirmados, Estornados só de `refunded` | F09 **não recalcula** nada do painel; apenas preserva a premissa (check-in não altera o status do ingresso) |
| INV-5 (evento vendável) | F03: `eventoVendavel` | Não usada: check-in independe de "à venda"; F09 só lê `status === 'cancelled'` do registro de F03, sem redefinir "vendável" |

### 8.4 Interaction scenarios

| Cenário (PRD) | Resultado observável |
|---------------|----------------------|
| `[INV-7]` evento cancelado com ingresso estornado | check-in do código do evento: `Evento cancelado`; código de outro evento (de qualquer organizador) ou `ZZZZZZZZ`: `Ingresso inválido para este evento`, mesmo com o evento cancelado |
| `[INV-2]` dois (ou vinte) check-ins simultâneos do mesmo código confirmado | exatamente um `Entrada liberada` e os demais `Ingresso já utilizado`; `checkedIn` 1; Check-ins 1 no painel |
| `[INV-2]` cancelar com ingresso pendente e resposta tardia do gateway (F11/F06) | ingresso segue `cancelled`; check-in do código: `Evento cancelado` |
| `[INV-4]` ingresso confirmado já checado e depois evento cancelado | vira `refunded`: check-in do código mostra `Evento cancelado`; sai de Confirmados, Check-ins e Receita (números: F10) |
| `[INV-6]` organizador B, participante e visitante tentando o check-in do evento de A | `404` `Evento não encontrado` / `403` / `302 /login`, sem dado do evento e **sem consumir o ingresso** |
| ingresso confirmado que é estornado depois do check-in, em evento ainda publicado | `Ingresso não confirmado` (situação 3 vence a 4) |
