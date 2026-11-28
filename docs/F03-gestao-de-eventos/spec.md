# Spec: F03 Gestão de Eventos

Complexidade: **medium** (8 arquivos novos de código, 1 migração, 5 rotas HTML, 1 registro de seções, 1 tabela com gatilhos; contratos consumidos por 7 features). Feature de domínio, Wave 3, sequencial (F04 e a Wave 5 dependem dela).

## 1. Technical Overview

**What:** o registro de evento e tudo o que o organizador faz com ele antes das vendas: criar (sempre rascunho), listar os próprios eventos, abrir a página de gestão por URL próprio e publicar. Também entrega o ponto único que define "evento vendável" (INV-5) e o registro de seções da página de gestão, descoberto por diretório, onde F05, F09, F10 e F11 pendurarão as suas seções sem editar arquivo compartilhado.

**Why:** F04, F05, F07, F08, F09, F10 e F11 leem o mesmo registro de evento e todas precisam concordar sobre o que é "à venda". Um único módulo dono do predicado `eventoVendavel` (e da listagem que o usa) impede que vitrine, API e reserva divirjam. O registro de seções permite que seis features da Wave 5 evoluam a página de gestão em paralelo sem conflitos de merge nela.

**Scope:**

Included:
- Tabela `events` (migração `0003`) com checagens de domínio no banco e gatilhos que tornam as transições de status irreversíveis (`draft`→`published`→`cancelled`) e o dono imutável.
- Criação de evento (`GET/POST` em `/organizer/events/new` e `/organizer/events`): validação R01 campo a campo, status inicial sempre rascunho (R02), dono = organizador da sessão.
- Lista `/organizer/events` com só os eventos do organizador logado (R13).
- Página de gestão `/organizer/events/{eventId}` (R04): nome, data, local, lotação, preço, selo de status e botão `Publicar` quando rascunho; abaixo, as seções descobertas por diretório.
- Publicação (`POST /organizer/events/{eventId}/publish`): condicional e atômica; recusa evento já publicado, cancelado ou com data que já passou.
- Módulo interno provido às outras features (Seção 5.6): registro de evento, `eventoVendavel`, listagem de vendáveis, busca por id, listagem do organizador, validador R01 reutilizável (F05), formatadores de reais e de data/hora em `-03:00`.
- Layout, `errorPage` e guardas consumidos de F02; nenhum arquivo de F01 ou F02 é alterado, exceto uma linha em `src/routes/index.ts` (ponto de contato previsto).

Excluded (outras features): edição (F05), qualquer cálculo de vagas ou compra (F04), vitrine (F07), API de parceiros (F08), check-in (F09), painel (F10), cancelamento (F11). F03 **não** tem rota de cancelamento nem de edição; apenas reconhece o status `cancelled` quando outra feature o grava.

**Consumes:**
- F01: `openDb`, runner de migrações (`0003` é aplicada na subida), `AppEnv`/`createApp`, tabela `users`.
- F02: `exigirOrganizador` (já montado em `/organizer/*`), `exigirDonoDoEvento(c, evento)`, `usuarioAtual(c)`, `Layout`, `errorPage`, `htmlResponse` (`src/web/layout.tsx`), `registrarRotas` (`src/routes/index.ts`).

**Provides:** ver Seção 5.6 (módulo interno) e Seção 8 (INV-5).

### Assumptions e Decisions (auto-aceitas em modo batch; revisar e corrigir se necessário)

Escopo: **full scope — sem divisão Core/Full** no PRD para F03 (política Auto-Accept, linha "Scope").

| # | Decisão (o PRD não fixa) | Origem / linha da política |
|---|---------------------------|----------------------------|
| A1 | Identificadores TypeScript em **ASCII sem acento**: `eventoVendavel` (PRD: `eventoVendável`), `listarEventosVendaveis`. Os nomes de F02 já seguem isso (`exigirDonoDoEvento`). As specs de F04+ devem citar os nomes ASCII. | partial PRD spec; padrão do código F02 |
| A2 | Valores de status no banco: `draft`, `published`, `cancelled` (rótulos na interface: `Rascunho`, `Publicado`, `Cancelado`). Como o status é uma coluna única, "publicado e não cancelado" equivale a `status = 'published'`. | partial PRD spec |
| A3 | Campos do registro em TypeScript: `id`, `organizerId`, `name`, `startsAt` (instante UTC em ISO 8601 `...Z`), `location`, `capacity`, `priceCents`, `status`, `createdAt`, `publishedAt`, `cancelledAt`. O nome `organizerId` é o que a guarda de F02 exige. | contrato de F02 (5.4) |
| A4 | Id de evento: `evt_` + 8 caracteres `[a-z0-9]` aleatórios (criptográficos), nova tentativa em colisão (até 5). O PRD aceita 4 a 8; 8 minimiza colisão. | PRD: faixa de 4 a 8 |
| A5 | Datas: o campo aceita `YYYY-MM-DDTHH:mm` (valor de `datetime-local`, com ou sem segundos, aceitando também espaço no lugar do `T`), interpretado em `-03:00`; se vier deslocamento explícito (`Z` ou `±HH:MM`) ele é respeitado e convertido. Data de calendário inexistente (`2099-02-30`) ou texto livre: `Data e hora inválidas` (mensagem extra, `422`). Ano com 4 dígitos. Sem limite superior de data. | partial PRD spec |
| A6 | Futuro = instante estritamente maior que "agora" do servidor, na criação e na publicação. A data passando depois de publicado **não** tira o evento da venda (vendável = publicado e não cancelado; "datas com pelo menos 1 dia de folga" está fora de escopo). | PRD INV-5 / Out of Scope |
| A7 | Nome: `trim`, 1 a 120 (acima: `O nome deve ter no máximo 120 caracteres`). Local: `trim`, 1 a 200 (acima: `O local deve ter no máximo 200 caracteres`). Vazio ou só espaços: `Campo obrigatório`. | PRD fixa os limites; mensagens extras |
| A8 | Lotação: texto `trim` que casa `^\d+$` e vale >= 1 (aceita zeros à esquerda). `0`, `-3`, `1,5`, `1.5`, `abc`: `A lotação deve ser um número inteiro maior ou igual a 1`. Máximo 100000 (`A lotação máxima é 100000`), só para evitar valor absurdo. | PRD fixa a mensagem; máximo é default de segurança |
| A9 | Preço: texto `trim` que casa `^\d+([.,]\d{1,2})?$`, convertido para centavos por aritmética de inteiros (nunca por ponto flutuante: `19,99` vira `1999`). Zero, negativo, não numérico, separador de milhar: `O preço deve ser maior que zero`. Mais de 2 casas: `O preço deve ter no máximo 2 casas decimais`. Máximo R$ 1.000.000,00 (`O preço máximo é R$ 1.000.000,00`). | PRD fixa a mensagem e as 2 casas |
| A10 | Códigos HTTP (o PRD só fixa textos): criação inválida `422`; criação válida `303` para `/organizer/events/{id}`; publicar com sucesso `303` para a página de gestão; publicar evento já publicado ou cancelado `409`; publicar com data passada `422`; evento alheio ou inexistente `404`. | convenção SSR de F02 (A4, A5) |
| A11 | Mensagens extras de publicação: `Evento já publicado`, `Evento cancelado: não pode ser publicado`; a página de gestão é renderizada de novo com a mensagem em bloco `role="alert"`, estado inalterado. | partial PRD spec |
| A12 | Data exibida na interface como `dd/mm/aaaa hh:mm` (fuso `-03:00`) dentro de `<time datetime="...">`, cujo atributo traz o ISO 8601 com deslocamento (`2099-01-15T21:00:00-03:00`). A forma ISO com `-03:00` é o formato "exposto" do PRD e é o que F08 deve usar (`formatarInicioIso`). | PRD: fuso fixo |
| A13 | Preço exibido como `R$ 100,00` (vírgula decimal, ponto de milhar, espaço comum, não `&nbsp;`). Exportado como `formatarReais(priceCents)` para F07, F10 evitarem reimplementar a formatação (utilitário, não invariante). | PRD (R$ 350,00) |
| A14 | Lista `/organizer/events`: mais recentes primeiro (`createdAt` decrescente, `id` como desempate); estado vazio `Você ainda não tem eventos`; link `Novo evento`. A lista é filtrada **só** pelo id da sessão; qualquer parâmetro `organizerId` na consulta é ignorado. | partial PRD spec |
| A15 | Seções da página de gestão: descobertas por arquivos `*.secao.tsx` (também `.ts`/`.js`) em qualquer subpasta de `src/`, carregados uma vez por processo no primeiro acesso. Cada arquivo exporta `secao` com `id` único, `ordem` numérica e `renderizar(contexto)`. Ordem sugerida (não imposta): Painel 10, Edição 20, Check-in 30, Cancelamento 90; empate desfeito por `id`. Seção que lança erro ou devolve algo inválido é isolada: aparece `Seção indisponível` no lugar, o restante da página renderiza e o erro vai ao log. As **rotas POST** de cada feature continuam registradas em `src/routes/index.ts` (já previsto por F02/PRD como ponto de contato resolvido no PR). | PRD ("registro de seções descoberto por diretório") |
| A16 | O validador R01 (`validarCamposEvento`) é exportado para F05 reutilizar na edição (F05 não pode reescrever R01). F03 não oferece função de atualização de campos: F05 grava no registro de evento por conta própria e a lotação passa por `alterarLotação` (F04). Acréscimo aditivo ao "Provides" do PRD. | evitar duplicar R01 |
| A17 | Coluna `cancelled_at` (nula) já na migração `0003`, para F11 preencher sem nova migração; F03 nunca a escreve. `published_at` é escrita pela publicação. | partial PRD spec |
| A18 | Gatilhos no banco: (a) só `draft`→`published` e `published`→`cancelled` são aceitos em `UPDATE OF status` (`cancelled` é terminal, rascunho não é cancelável, publicado não volta); (b) `organizer_id` é imutável. Violação aborta com `transicao_de_status_invalida` / `dono_imutavel`. Defesa em profundidade para R11 e INV-5/INV-6. | boa prática |
| A19 | Não há evento na seed (o PRD só semeia contas). O fluxo do avaliador cria E1..E5. | PRD F01 |
| A20 | O critério `[F01->F03]` do PRD diz que "as migrações de F01 já contêm o esquema de eventos". Como o `AGENTS.md` manda cada feature adicionar a própria migração, a interpretação adotada é: o runner de migrações de F01 aplica a `0003_events.sql` de F03 em toda subida, e após `npm run up` de um clone limpo o esquema de eventos existe. | conflito texto do PRD x AGENTS.md; registrado |
| A21 | Sem paginação na lista, sem exclusão, sem busca (fora de escopo). Sem novas dependências. | PRD Out of Scope |

## 2. Architecture Impact

Componentes afetados: novo módulo `src/events/*`, nova migração `src/db/migrations/0003_events.sql`, uma linha em `src/routes/index.ts`. `src/app.ts`, `src/identity/*` e `src/web/layout.tsx` não mudam.

```mermaid
graph TD
    Browser[Organizador] --> App["src/app.ts (middlewares de F02)"]
    App --> OrgGuard["exigirOrganizador em /organizer/*"]
    OrgGuard --> Routes["src/routes/index.ts"]
    Routes --> EvRoutes["src/events/routes.tsx"]
    EvRoutes --> Valid["validation.ts (R01)"]
    EvRoutes --> Repo["repository.ts"]
    EvRoutes --> OwnerGuard["exigirDonoDoEvento (F02)"]
    EvRoutes --> Views["views.tsx"]
    EvRoutes --> Sections["sections.ts (descoberta)"]
    Sections --> SecFiles["*.secao.tsx de F05, F09, F10, F11"]
    Repo --> Vend["vendavel.ts (INV-5)"]
    Repo --> DB[(SQLite: events)]
    Views --> Fmt["format.ts"]
    FutureReaders["F04, F07, F08"] -. importam .-> Vend
    FutureReaders -. importam .-> Repo
    FutureEditors["F05"] -. importa .-> Valid
```

Fluxo de uma requisição de gestão: `exigirOrganizador` (F02, já montado) → handler carrega o evento por id (`repository`) → `exigirDonoDoEvento` (F02) → renderiza a página (F03) + seções. A ordem "área → carregar → dono" é a do contrato de F02 e não pode ser invertida.

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Definição de "vendável" (INV-5) | Um único módulo `vendavel.ts`: constante de status vendável, predicado puro sobre o registro e listagem que usa a mesma constante como parâmetro de consulta | Cada consumidor escrever `WHERE status='published'` | Uma só definição a mudar e a testar; custo: F07/F08 precisam importar a listagem em vez de montar a própria consulta |
| Transição de status | `UPDATE ... WHERE id = ? AND status = 'draft'` em uma única instrução, mais gatilho no banco | Ler o status e depois atualizar | Publicações simultâneas resolvem no banco (um vence); custo: mensagem de recusa vem de reler o estado após o `UPDATE` sem efeito |
| Propriedade na criação e na lista | `organizer_id` vem só da sessão; a lista filtra pelo id da sessão; acesso a evento individual passa por `exigirDonoDoEvento` | Aceitar `organizerId` do formulário | Sem forja de dono; custo: nenhum |
| Registro de seções | Descoberta por sufixo `*.secao.tsx` com importação dinâmica única | Arquivo índice editado por cada feature | Zero conflito de merge na Wave 5; custo: convenção de nome e carga assíncrona no primeiro acesso |
| Parse de preço e data | Parsers próprios, estritos, com aritmética de inteiros e regex ancorada | `parseFloat` / `new Date(texto)` | Sem erro de arredondamento nem datas "mágicas"; custo: formatos aceitos listados na spec |
| Esquema | Checagens `CHECK` e gatilhos no SQLite além da validação em TypeScript | Só validação na aplicação | Dado inválido não entra nem por script ou outra feature com bug; custo: gatilho a mais na migração |

## 4. Component Overview

**Backend / Web:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/events/model.ts` | New | Tipos e constantes | Tipo `Evento`, valores e rótulos de status, mapeamento linha do banco → `Evento` |
| `src/events/vendavel.ts` | New | Dono de INV-5 | `eventoVendavel(evento)`, `STATUS_VENDAVEL`, `listarEventosVendaveis(db)` |
| `src/events/repository.ts` | New | Acesso a dados | Gerar id, `criarEvento`, `buscarEventoPorId`, `listarEventosDoOrganizador`, `publicarEvento` condicional |
| `src/events/validation.ts` | New | Regra R01 | `validarCamposEvento` com mensagens por campo; parse estrito de data, lotação e preço |
| `src/events/format.ts` | New | Apresentação | `formatarReais`, `formatarDataHora`, `formatarInicioIso`, `paraCampoDataHora` |
| `src/events/sections.ts` | New | Registro de seções | Tipo `SecaoGestao`, descoberta por diretório, cache, ordenação, isolamento de falha |
| `src/events/views.tsx` | New | Páginas | Lista, formulário de criação, página de gestão (selo, botão, mensagens) |
| `src/events/routes.tsx` | New | Rotas | `registrarEventos(app)`: as cinco rotas da Seção 5, ordem `new` antes de `{eventId}` |
| `src/routes/index.ts` | Modified | Fiação | Uma linha `registrarEventos(app)` (conflito trivial esperado) |
| `tests/events/fixtures/exemplo.secao.tsx` | New | Fixture | Seção autocontida (sem imports relativos, para poder ser copiada para qualquer subpasta de `src/`) com `id` `exemplo-contrato`, `ordem` 5, que exibe o parágrafo `Seção de exemplo do contrato`; usada pelos testes de descoberta e pelo item de extensibilidade do contrato |
| `tests/events/fixtures/quebrada.secao.tsx` | New | Fixture | Seção autocontida com `id` `quebrada-contrato` que lança o erro `falha de proposito do contrato` (isolamento de falha) |

**Database:**

| Migration File | Tables Affected | Operation | Notes |
|----------------|-----------------|-----------|-------|
| `src/db/migrations/0003_events.sql` | `events` | CREATE TABLE + índices + 2 gatilhos | Esquema de eventos; transições de status e dono imutável garantidos no banco |

## 5. API Contracts

Autenticação de todas as rotas: cookie `catraca_session` de **organizador**, imposta pelo middleware `exigirOrganizador` de F02 sobre `/organizer/*` (visitante `302 /login`; participante `403 Acesso restrito a organizadores`). Formulários `application/x-www-form-urlencoded`. Anti-CSRF por `Origin` já em F02.

### 5.1 `GET /organizer/events`

`200` HTML: título `Meus eventos`, link `Novo evento` (`/organizer/events/new`) e uma linha por evento do organizador logado com o nome (link para `/organizer/events/{id}`), data `dd/mm/aaaa hh:mm` e rótulo de status. Sem eventos: `Você ainda não tem eventos`. Nunca inclui evento de outro organizador, com ou sem parâmetros na consulta.

### 5.2 `GET /organizer/events/new`

`200` HTML: formulário com campos `name`, `startsAt` (`datetime-local`), `location`, `capacity`, `price` (estes dois como texto, para que valores como `1,5` cheguem ao servidor e recebam a mensagem do PRD) e botão `Criar evento`.

### 5.3 `POST /organizer/events`

**Request:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `name` | string | Sim | `trim`, 1-120 | Nome do evento |
| `startsAt` | string | Sim | formato e futuro conforme A5/A6 | Início; sem deslocamento = `-03:00` |
| `location` | string | Sim | `trim`, 1-200 | Local |
| `capacity` | string | Sim | inteiro >= 1 (A8) | Lotação |
| `price` | string | Sim | `100`, `100,5`, `100.50`; > 0; até 2 casas (A9) | Preço em reais |

Campos extras (`organizerId`, `status`, `id`, `priceCents`) são **ignorados**: dono = sessão, status = rascunho, id gerado, centavos derivados de `price`.

**Request Example:** `name=Jazz no Porão&startsAt=2099-01-15T21:00&location=Rua das Flores, 10&capacity=2&price=100,00`

**Response (Success):** `303`, `Location: /organizer/events/evt_k3f9a2xq`. Efeito: evento `draft` com `priceCents` 10000, `capacity` 2, dono = organizador logado, `startsAt` gravado como instante UTC.

Nota de conversão: `2099-01-15T21:00` em `-03:00` é o instante `2099-01-16T00:00:00.000Z`; a página exibe `15/01/2099 21:00` e `datetime="2099-01-15T21:00:00-03:00"`.

**Error Codes:**

| Code | HTTP Status | Mensagem exibida junto ao campo (verbatim) |
|------|-------------|---------------------------------------------|
| campo obrigatório vazio | 422 | `Campo obrigatório` |
| início no passado | 422 | `A data de início precisa estar no futuro` |
| início ilegível ou inexistente | 422 | `Data e hora inválidas` |
| lotação < 1 ou não inteira | 422 | `A lotação deve ser um número inteiro maior ou igual a 1` |
| preço zero, negativo ou não numérico | 422 | `O preço deve ser maior que zero` |
| preço com mais de 2 casas | 422 | `O preço deve ter no máximo 2 casas decimais` |
| nome > 120 / local > 200 | 422 | `O nome deve ter no máximo 120 caracteres` / `O local deve ter no máximo 200 caracteres` |

Em erro (`422`): nada é gravado; o formulário volta com os valores digitados e a mensagem ao lado de cada campo inválido (todos os campos inválidos de uma vez).

### 5.4 `GET /organizer/events/{eventId}`

- **Ordem:** carregar o evento por id; `exigirDonoDoEvento(c, evento)`; renderizar.
- `200` HTML (dono): nome em `h1`; um parágrafo por dado no formato `Rótulo: valor` em um único trecho de texto (`Data: <time>15/01/2099 21:00</time>`, `Local: ...`, `Lotação: 2`, `Preço: R$ 100,00`) e o selo de status (`Rascunho`, `Publicado` ou `Cancelado`); botão `Publicar` (formulário `POST` para `.../publish`) **somente** em rascunho; a palavra `Publicar` não aparece em nenhum outro ponto da página; abaixo, as seções descobertas por ordem.
- `404` HTML `Evento não encontrado` (F02): id inexistente, id mal formado (`abc`, `evt_`, `..`) e evento de outro organizador, **com resposta idêntica** (status, corpo e cabeçalhos), sem nome, números ou ingressos.

### 5.5 `POST /organizer/events/{eventId}/publish`

Mesma ordem carregar → dono. Sem corpo obrigatório.

| Situação | HTTP Status | Resultado |
|----------|-------------|-----------|
| rascunho com data futura | 303 | `Location: /organizer/events/{eventId}`; status `published`, `published_at` gravado |
| já publicado | 409 | página de gestão com `Evento já publicado`; estado inalterado |
| cancelado | 409 | página de gestão com `Evento cancelado: não pode ser publicado`; estado inalterado |
| rascunho com início já passado | 422 | página de gestão com `A data de início precisa estar no futuro`; continua rascunho |
| inexistente ou de outro organizador | 404 | `Evento não encontrado`; nada muda |

Publicações simultâneas do mesmo rascunho: exatamente uma recebe `303`; as demais `409`.

### 5.6 Contrato interno provido às outras features (módulo `src/events`)

| Export | Arquivo | Assinatura (descrita) | Quem usa |
|--------|---------|----------------------|----------|
| tipo `Evento` | `model.ts` | `id, organizerId, name, startsAt, location, capacity, priceCents, status, createdAt, publishedAt, cancelledAt` | F04, F05, F07-F11 |
| `STATUS_EVENTO`, `rotuloStatus(status)` | `model.ts` | valores `draft`/`published`/`cancelled` e rótulos pt-BR | F07, F09, F10, F11 |
| `eventoVendavel(evento)` | `vendavel.ts` | registro → `boolean`; verdadeiro só para publicado e não cancelado. **Única** definição de INV-5 | F04 (dentro da transação de reserva), F07, F08, F11 |
| `listarEventosVendaveis(db)` | `vendavel.ts` | `Db` → `Evento[]`, só vendáveis, por `startsAt` crescente e `id` | F07, F08 |
| `buscarEventoPorId(db, id)` | `repository.ts` | `Db`, id → `Evento \| null` (qualquer status; nunca decide acesso) | F04, F05, F09, F10, F11 |
| `listarEventosDoOrganizador(db, organizerId)` | `repository.ts` | `Db`, id da sessão → `Evento[]` | F10 |
| `validarCamposEvento(entrada, agora?)` | `validation.ts` | campos em texto → `{ valor, erros }` por campo, R01 completo | F05 |
| `formatarReais(centavos)` | `format.ts` | inteiro → `R$ 100,00` | F07, F10 |
| `formatarDataHora(startsAt)` | `format.ts` | instante UTC → `dd/mm/aaaa hh:mm` em `-03:00` | F07, F08 (UI) |
| `formatarInicioIso(startsAt)` | `format.ts` | instante UTC → `2026-12-05T21:00:00-03:00` | F08, F07 |
| `paraCampoDataHora(startsAt)` | `format.ts` | instante UTC → valor `datetime-local` em `-03:00` (pré-preenchimento) | F05 |
| tipo `SecaoGestao` e convenção `*.secao.tsx` | `sections.ts` | `id`, `ordem`, `renderizar({ c, db, user, evento })` devolvendo JSX ou `null` | F05, F09, F10, F11 |

Seção que devolve `null` não ocupa espaço (ex.: F05 em evento cancelado devolve o próprio aviso, F11 em rascunho devolve `null`).

## 6. Data Model

**Table: `events`**

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| `id` | TEXT | No | - | Chave primária: `evt_` + 8 caracteres `[a-z0-9]` |
| `organizer_id` | TEXT | No | - | Dono; FK para `users(id)`; imutável |
| `name` | TEXT | No | - | 1-120 caracteres |
| `starts_at` | TEXT | No | - | Instante UTC ISO 8601 (`YYYY-MM-DDTHH:mm:ss.sssZ`) |
| `location` | TEXT | No | - | 1-200 caracteres |
| `capacity` | INTEGER | No | - | Lotação, >= 1 (F04 muda via `alterarLotação`) |
| `price_cents` | INTEGER | No | - | Preço em centavos, > 0 |
| `status` | TEXT | No | `'draft'` | `draft`, `published` ou `cancelled` |
| `created_at` | TEXT | No | `strftime('%Y-%m-%dT%H:%M:%fZ','now')` | Criação (UTC) |
| `published_at` | TEXT | Sim | - | Escrita só pela publicação |
| `cancelled_at` | TEXT | Sim | - | Reservada a F11 |

**Indexes:**

| Index Name | Columns | Type | Purpose |
|------------|---------|------|---------|
| `pk_events` | `id` | PRIMARY KEY | Carga da página de gestão e das demais features |
| `ix_events_organizer` | `organizer_id, created_at DESC` | btree | Lista do organizador |
| `ix_events_status_start` | `status, starts_at` | btree | Listagem de vendáveis |

**Constraints:**

| Constraint | Type | Definition | Purpose |
|------------|------|------------|---------|
| `fk_events_organizer` | FOREIGN KEY | `organizer_id REFERENCES users(id)` | Dono existente |
| `ck_events_id` | CHECK | `id` começa com `evt_` e tem 8 a 12 caracteres | Formato do id |
| `ck_events_name` / `ck_events_location` | CHECK | comprimento 1-120 / 1-200 | R01 |
| `ck_events_capacity` | CHECK | `capacity >= 1` | R01 |
| `ck_events_price` | CHECK | `price_cents > 0` | R01 |
| `ck_events_status` | CHECK | `status IN ('draft','published','cancelled')` | Domínio de status |

**Gatilhos:**

| Trigger | Evento | Regra |
|---------|--------|-------|
| `trg_events_status_transition` | `BEFORE UPDATE OF status` | Aceita só `draft`→`published` e `published`→`cancelled` (ou status igual); qualquer outra aborta com `transicao_de_status_invalida` |
| `trg_events_owner_immutable` | `BEFORE UPDATE OF organizer_id` | Aborta com `dono_imutavel` se o valor mudar |

**Migration (descrição):** `0003_events.sql` cria a tabela, os dois índices e os dois gatilhos; não altera tabelas existentes nem insere linhas. Compatível com a regra do `AGENTS.md` (um arquivo por mudança de esquema; migrações já aplicadas nunca são editadas).

## 7. Testing Strategy

Testes do implementador (Vitest, banco temporário, `app.request`). Os testes caixa-preta do avaliador estão no `contract.md` e abaixo.

| Test File | Test Type | Target | Coverage Goal |
|-----------|-----------|--------|---------------|
| `tests/events/validation.test.ts` | Unit | `validation.ts` | 100% das regras de A5-A9 |
| `tests/events/format.test.ts` | Unit | `format.ts` | reais, datas, deslocamento `-03:00` |
| `tests/events/repository.test.ts` | Integration (banco) | `repository.ts`, `vendavel.ts`, migração | criar, buscar, listar, publicar condicional, gatilhos |
| `tests/events/sections.test.ts` | Integration | `sections.ts` com fixtures | descoberta, ordem, isolamento de falha |
| `tests/events/http.test.ts` | Integration | app completo via `app.request` | rotas 5.1-5.5, acesso por papel e dono |

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `preco_100_virgula_00_vira_10000` | `100,00`, `100`, `100.5` | 10000, 10000, 10050 |
| `preco_19_99_nao_perde_centavo` | armadilha de ponto flutuante | 1999 |
| `preco_zero_negativo_texto_rejeitados` | `0`, `0,00`, `-10`, `abc`, `1e3` | `O preço deve ser maior que zero` |
| `preco_tres_casas_rejeitado` | `100,999` | mensagem de 2 casas |
| `lotacao_limites` | `1` ok; `0`, `-3`, `1,5`, `1.5`, `abc`, vazio | ok / mensagem do PRD / `Campo obrigatório` |
| `data_ontem_rejeitada_e_um_minuto_a_frente_aceita` | limite do "agora" injetado | mensagem do PRD / aceita |
| `data_sem_offset_e_menos_tres` | `2099-01-15T21:00` | instante `2099-01-16T00:00:00.000Z` |
| `data_com_z_e_convertida` | `2099-01-15T00:30:00Z` | exibe `14/01/2099 21:30` |
| `data_inexistente_e_texto_invalidos` | `2099-02-30T10:00`, `texto` | `Data e hora inválidas` |
| `nome_e_local_limites_e_trim` | 120/121, 200/201, só espaços | ok / mensagens / `Campo obrigatório`; valor gravado com `trim` |
| `formatar_reais` | 35000, 1, 100000000 | `R$ 350,00`, `R$ 0,01`, `R$ 1.000.000,00` |
| `criar_grava_rascunho_com_dono_da_sessao` | `criarEvento` | `status=draft`, dono, centavos, id `evt_[a-z0-9]{8}` |
| `ids_unicos_em_criacao_repetida` | 200 criações | 200 ids distintos |
| `colisao_de_id_tenta_de_novo` | gerador forçado a colidir | cria na tentativa seguinte; após 5 falhas, erro e nenhuma linha |
| `eventoVendavel_so_publicado` | os 3 status | falso, verdadeiro, falso |
| `listar_vendaveis_exclui_rascunho_e_cancelado` | 3 eventos | só o publicado, ordenado por início |
| `lista_do_organizador_so_do_dono` | A e B com eventos | cada um vê só os seus; ordem `createdAt` desc |
| `publicar_condicional_um_unico_vencedor` | 2 chamadas na mesma conexão e 10 requisições concorrentes | 1 sucesso, resto `ja_publicado` |
| `publicar_recusa_cancelado_e_data_passada` | estados forçados | recusa com motivo; status inalterado |
| `gatilho_recusa_published_para_draft_e_draft_para_cancelled` | `UPDATE` direto | erro `transicao_de_status_invalida` |
| `gatilho_aceita_published_para_cancelled_e_trava_o_terminal` | `UPDATE` direto | aceita; depois `cancelled`→`published` erra |
| `gatilho_dono_imutavel` | `UPDATE organizer_id` | erro `dono_imutavel` |
| `checks_do_esquema_recusam_lotacao_0_e_preco_0` | `INSERT` direto | erro de CHECK |
| `descobre_secoes_por_sufixo_e_ordena` | fixtures com `ordem` 20, 5, empate | ordem 5, 20, desempate por `id` |
| `secao_que_lanca_erro_e_isolada` | fixture quebrada | página 200, `Seção indisponível`, demais seções presentes |
| `pagina_renderiza_sem_nenhuma_secao` | diretório vazio | 200 com dados do evento |
| `http_criar_valido_303_e_pagina_de_gestao` | POST válido | 303 `/organizer/events/evt_...`; página com `Rascunho`, `Lotação: 2`, `Preço: R$ 100,00`, botão `Publicar` |
| `http_campos_extras_ignorados` | `organizerId`, `status=published` | dono = sessão; `Rascunho` |
| `http_invalido_422_preserva_valores_e_nao_grava` | vários erros | 422; valores no HTML; contagem de eventos inalterada |
| `http_nome_com_html_e_escapado` | `<script>` no nome | `&lt;script&gt;` no corpo |
| `http_lista_nao_mostra_evento_alheio_nem_com_parametro` | B com `?organizerId=usr_orgA` | lista sem eventos de A |
| `http_gestao_alheio_e_inexistente_respondem_igual` | B em evento de A vs `evt_zzzzzzzz` | mesmo status, corpo e cabeçalhos (404) |
| `http_gestao_ids_malformados_404` | `abc`, `evt_`, `%2e%2e` | 404 `Evento não encontrado` |
| `http_publicar_303_depois_409_ao_repetir` | duas publicações | 303; depois 409 `Evento já publicado` |
| `http_publicar_alheio_404_e_nao_muda` | B publica rascunho de A | 404; status continua `draft` |
| `http_publicar_via_get_nao_publica` | `GET .../publish` | status continua `draft` |
| `http_visitante_e_participante_nao_chegam` | 4 rotas × 2 papéis | 302 `/login` / 403; nada criado |
| `http_origin_cruzada_403_nao_cria` | `Origin` de outro host | 403; sem evento |

### Black-box acceptance tests (HTTP/UI; usados pelo avaliador via `contract.md`)

| ID | Rule / Invariant | Ação e resultado observável | Itens do contrato |
|----|------------------|-----------------------------|-------------------|
| AT-01 | [R01] | Criar com data futura, lotação 2, R$ 100,00: gravado com `priceCents` 10000 | C2, C3, C4 |
| AT-02 | [R01] | Data de ontem: `A data de início precisa estar no futuro`, nada gravado; um minuto atrás também rejeitado | C5, C6 |
| AT-03 | [R01] | Lotação 0 / 1,5, preço 0 / negativo / `19,99`; campos vazios; limites de texto | C7, C8, C9, C10 |
| AT-04 | [R01] | Fuso fixo `-03:00` e datas inválidas | C11 |
| AT-05 | [R02] | Rascunho fora da vitrine e da API; publicado aparece com `availableSeats` = lotação e `priceCents` correto (verificação completa após F07/F08) | C12, C13, C14 |
| AT-06 | [INV-5] | Publicação condicional: repetir recusa; 10 simultâneas dão 1 sucesso; data passada recusa; cancelado recusa e não volta | C15, C16, C17, C18 |
| AT-07 | [R04] | URL próprio reabre o mesmo evento | C19 |
| AT-08 | [R13] [INV-6] | Lista só do dono; B, participante e visitante não veem E1; A de volta vê tudo | C20, C21, C22, C23, C24 |
| AT-09 | [F03->F05/F09/F10/F11] | Seção descoberta por diretório aparece sem editar arquivo compartilhado; seção quebrada é isolada | C28, C29 |
| AT-10 | [F01->F03] | Clone limpo + `up`: esquema de eventos presente; dados sobrevivem a `down`/`up` e à seed | C1, C30, C31 |

## 8. Traceability and Invariants

### Rule coverage

| Rule / Invariant | Satisfied by | Black-box test (HTTP/UI) |
|------------------|--------------|--------------------------|
| `[R01]` campos e data futura (criação) | `validation.ts` (`validarCamposEvento`), `CHECK`s do esquema | AT-01..AT-04: `criar_evento_valido_grava_10000`, `data_ontem_rejeitada`, `lotacao_e_preco_invalidos`, `campos_obrigatorios_e_limites`, `fuso_fixo` (HTTP e UI; contrato C2-C11) |
| `[R01]` data futura na publicação | `publicarEvento` condicional (`starts_at` > agora) | AT-06: `publicar_rascunho_com_data_passada_recusado` (C17) |
| `[R02]` nasce rascunho; só publicado e não cancelado é vendável | status inicial `draft` fixo no repositório (campos extras ignorados); `eventoVendavel` | AT-05: `rascunho_fora_da_vitrine_e_da_api`, `publicado_aparece` (C12-C14; vitrine/API completas após F07/F08) |
| `[R04]` URL próprio de gestão | rota `GET /organizer/events/{eventId}` | AT-07: `url_de_gestao_reabre_o_mesmo_evento` (C19) |
| `[R11]` (parcial: não republicar) | gatilho de status + recusa `409` em evento cancelado | AT-06: `cancelado_nao_republica` (C18; cancelamento real em F11) |
| `[R13]` lista só do dono | filtro pela sessão em `listarEventosDoOrganizador` | AT-08: `lista_de_B_nao_mostra_eventos_de_A` (C20) |
| `[R13]` acesso direto ao evento alheio | `exigirDonoDoEvento` (F02) em todas as rotas por id | AT-08: `B_abre_url_de_A_404_sem_dados` (C21) |
| `[INV-5]` | `vendavel.ts`; publicação condicional; gatilhos | AT-05, AT-06 (C12-C18) |
| `[INV-6]` (consumida) | F02, ver abaixo | AT-08: `B_participante_visitante_e_A` (C21, C22) |

R03, R05-R10 e R12 não são tocadas por F03.

### Owned invariants

**INV-5: evento vendável = publicado e não cancelado; só ele aparece na vitrine e na API e aceita compra.**
- **Implementação única:** `src/events/vendavel.ts` (`eventoVendavel` e `listarEventosVendaveis`, ambos derivados da mesma constante de status). Nenhuma outra feature escreve a própria condição de vendabilidade nem a própria listagem de vendáveis.
- **Contrato público:** predicado puro sobre o registro carregado; listagem por `startsAt` crescente; ver 5.6. Quem precisa decidir "posso vender" **dentro de uma transação** (F04) carrega a linha na mesma conexão (`buscarEventoPorId`) e aplica o predicado a ela.
- **Mecanismo sob concorrência e tempo:** (1) o status vive em uma coluna única; (2) toda mudança de status é um `UPDATE` condicional de uma instrução (`WHERE status = <anterior>`), nunca ler-e-depois-escrever, de modo que duas publicações simultâneas têm exatamente um vencedor; (3) o gatilho do banco recusa `published`→`draft`, `draft`→`cancelled` e qualquer saída de `cancelled`, então nem uma feature com defeito reabre um evento cancelado; (4) como o SQLite serializa escritores, uma reserva de F04 (`BEGIN IMMEDIATE`) que lê o status na própria transação enxerga o estado antes ou depois do cancelamento de F11, nunca um estado intermediário. A data do evento passar não altera a vendabilidade (A6).

### Consumed invariants

| Invariante | Dono | Contrato chamado | Declaração |
|------------|------|------------------|------------|
| INV-6 (acesso e propriedade) | F02 | `exigirOrganizador` (montado em `/organizer/*`), `exigirDonoDoEvento(c, evento)` (devolve `null` ou a resposta `404 Evento não encontrado`), `usuarioAtual(c)`, `errorPage` | F03 **não recomputa** esta regra: nenhuma rota compara `organizerId` com o usuário nem escreve o texto de acesso negado. A lista do organizador filtra pelo id da sessão (escopo de consulta, não decisão de acesso a um evento) e nunca por parâmetro do cliente. A criação grava o id da sessão como dono. |
| Esquema e subida (F01) | F01 | `openDb`, runner de migrações, `AppEnv` | Usa sem alterar. |

INV-1, INV-2, INV-3 (F04), INV-4 (F10), INV-7 (F09) e INV-8 (F06) não são tocadas.

### Interaction scenarios

| Cenário | Resultado observável esperado |
|---------|-------------------------------|
| [INV-6] B abre `/organizer/events/{E1}` (de A); participante da seed e visitante abrem o mesmo URL; A volta | B: `404 Evento não encontrado` sem nome, números ou local de E1 e idêntico ao de id inexistente; participante: `403 Acesso restrito a organizadores`; visitante: `302 /login`; A: `200` com todos os dados |
| [INV-5] rascunho criado, publicado, depois cancelado (por F11, simulado por banco enquanto F11 não existe) | rascunho fora de vitrine e API; publicado dentro (vitrine/API); cancelado sai e a página mostra `Cancelado` sem `Publicar` |
| [INV-5] 10 publicações simultâneas do mesmo rascunho | exatamente um `303`, nove `409`; estado final `Publicado`; `published_at` gravado uma vez |
| [R01] rascunho cuja data já passou antes de ser publicado | `Publicar` recusado com `A data de início precisa estar no futuro`; continua `Rascunho` |
| [R11] `Publicar` direto em evento cancelado | `409 Evento cancelado: não pode ser publicado`; continua cancelado |
| [F03->F05/F09/F10/F11] arquivo `*.secao.tsx` novo em subpasta de `src/` | a seção aparece na página de gestão após reiniciar, sem editar nenhum arquivo compartilhado; seção com defeito mostra `Seção indisponível` e não derruba a página |
| [F01->F03] `up` de clone limpo, `down`, `up`, seed duas vezes | tabela de eventos existe desde a primeira subida; eventos criados continuam listados; a seed não os afeta |
