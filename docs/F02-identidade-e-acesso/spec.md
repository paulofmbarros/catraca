# Spec: F02 Identidade e Acesso

Complexidade: **medium** (6-10 arquivos novos, 1 migração, ~7 rotas/middlewares, guardas consumidas por 7 features). Feature de fundação (autenticação e autorização): sequencial, Wave 2.

## 1. Technical Overview

**What:** camada de identidade e acesso do produto: cadastro de participante, login/logout com sessão em cookie, guardas de rota por papel (`exigirParticipante`, `exigirOrganizador`), guarda de propriedade do evento (`exigirDonoDoEvento`, INV-6), guarda de chave de parceiro para `/api/partner/*` (`exigirChaveParceiro`), layout HTML compartilhado com cabeçalho de sessão e a página `/organizer` (entrada da área de organizador).

**Why:** toda feature de domínio precisa saber *quem* faz a requisição e se pode agir sobre o recurso. Centralizar isso em um único módulo impede que F03, F05, F07-F11 reimplementem autorização (INV-6 tem dono único: F02).

**Scope:**

Included:
- Cadastro de participante (`/register`), login (`/login`) e logout (`POST /logout`) por e-mail e senha; organizadores entram pelo mesmo formulário (contas vêm da seed da F01).
- Sessão em SQLite (nova migração `0002`), cookie `catraca_session` (`HttpOnly`, `SameSite=Lax`).
- Guardas exportadas (contrato na Seção 5.4) e a identidade do usuário logado (`usuarioAtual`).
- Guarda de área `/organizer/*` montada como middleware (visitante → `/login`; participante → `403 Acesso restrito a organizadores`).
- Guarda `/api/partner/*` montada como middleware (`401 {"error":"unauthorized"}`), valendo mesmo antes de a F08 existir.
- `src/web/layout.tsx` (layout comum com cabeçalho: `Entrar`/`Cadastrar` ou nome + `Sair`) e `src/routes/index.ts` (registro explícito de módulos de rota, que as demais features estendem).
- Página `/organizer` (placeholder "Área do organizador") e cabeçalho aplicado à página `/`.

Excluded (outras features ou fora de escopo do PRD): eventos e a página de gestão (F03), compra e "Meus ingressos" (F07), rotas de negócio da API (F08), recuperação de senha, login social, cadastro de organizador pelo produto, rate limiting, "lembrar-me".

**Consumes (F01):** conexão SQLite (`openDb`), runner de migrações, `loadConfig().partnerApiKey`, `hashPassword`/`verifyPassword`, `users` e as 3 contas da seed.
**Provides:** ver Seção 5.4 (guardas) e Seção 8 (INV-6).

### Assumptions (decisões auto-aceitas; revisar e corrigir se necessário)

| # | Decisão (o PRD não fixa) | Origem |
|---|---------------------------|--------|
| A1 | Views em **Hono JSX** (`.tsx`, `jsxImportSource: hono/jsx` já configurado em `tsconfig.json`); escapa HTML por padrão. O HTML em string da F01 é migrado para o layout. | padrão do código (Hono) |
| A2 | Token de sessão: 32 bytes aleatórios (`crypto.randomBytes`), enviado ao cliente em base64url; no banco só o **SHA-256** do token. Vazar o banco não vaza sessões. | boa prática |
| A3 | Cookie `catraca_session`; atributos `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800` (7 dias, expiração fixa, sem renovação). Sem `Secure` (produto roda em HTTP local). | PRD fixa `HttpOnly` e `SameSite=Lax` |
| A4 | Formulários `application/x-www-form-urlencoded`; resposta de sucesso de POST é `303 See Other`. | convenção SSR |
| A5 | Códigos de erro de formulário: validação `422`, e-mail duplicado `409`, credenciais erradas `401`. O PRD só fixa os textos. | boa prática |
| A6 | Senha: 8 a 200 caracteres, hash `scrypt` (`hashPassword` da F01). Nome: 1 a 100 caracteres após `trim`. E-mail: até 254 caracteres, `trim` + minúsculas, formato `local@dominio.tld` simples. | PRD fixa mínimo 8, nome 1-100 |
| A7 | Mensagens extras (além das fixas do PRD): `E-mail inválido`, `Campo obrigatório` (nome/e-mail/senha vazios), `O nome deve ter no máximo 100 caracteres`, `Acesso restrito a participantes` (organizador em rota de participante, `403`). | consistência com o PRD |
| A8 | Redireciona guarda sem sessão para `/login` com `302`. Pós-login: organizador → `/organizer`, participante → `/`; não há parâmetro `next` (evita open redirect). Pós-cadastro: login automático e `/`. | PRD |
| A9 | Resposta para "evento inexistente" e "evento de outro organizador" é **idêntica** (mesmo status, corpo e cabeçalhos): `404` com a página `Evento não encontrado`. Não vaza existência. | R13 / INV-6 |
| A10 | Anti-CSRF: `SameSite=Lax` + checagem de `Origin`: em método não seguro, se o cabeçalho `Origin` existir e seu host for diferente do cabeçalho `Host`, responde `403`. Sem `Origin` (curl) passa. | boa prática |
| A11 | Login com e-mail inexistente executa uma verificação de hash contra um hash fictício para igualar o tempo; a mesma mensagem e o mesmo status são usados nos dois casos. | evita enumeração |
| A12 | Unicidade de e-mail case-insensitive: índice único em `lower(email)` na migração `0002` (a coluna `users.email` já é `UNIQUE`). Violação concorrente é capturada e vira `409`. | robustez |
| A13 | Sessões expiradas são ignoradas na leitura e apagadas oportunisticamente (no login e no logout). Sem job de limpeza. | simplicidade |
| A14 | Registro de rotas explícito em `src/routes/index.ts` (`registrarRotas(app, deps)`); cada feature adiciona uma linha. Conflito de merge é aceito e esperado na Wave 5 (PRD). | PRD Section 8 |
| A15 | Ids de usuário criados no cadastro: `usr_` + 10 caracteres base36 aleatórios. | consistência com a seed |
| A16 | Sem rate limiting, bloqueio de conta ou verificação de e-mail (fora de escopo; sem e-mail no produto). | PRD Out of Scope |
| A17 | A guarda de chave de parceiro compara o SHA-256 da chave recebida com o da chave configurada via `timingSafeEqual`; `X-Api-Key` ausente, vazio ou diferente → `401`. | PRD: tempo constante |

## 2. Architecture Impact

Componentes afetados: `src/app.ts` (monta middlewares e rotas), novo módulo `src/identity/*`, novo `src/web/layout.tsx`, novo `src/routes/index.ts`, nova migração `0002_sessions.sql`.

```mermaid
graph TD
    Browser[Browser] --> App["src/app.ts"]
    Curl["Parceiro (curl)"] --> App
    App --> Origin["Checagem de Origin (POST)"]
    App --> PartnerGuard["exigirChaveParceiro em /api/partner/*"]
    App --> OrgGuard["exigirOrganizador em /organizer/*"]
    App --> Routes["src/routes/index.ts"]
    Routes --> IdRoutes["src/identity/routes.tsx"]
    IdRoutes --> Users["users.ts"]
    IdRoutes --> Sessions["session.ts"]
    OrgGuard --> Sessions
    Sessions --> DB[(SQLite: sessions, users)]
    Users --> DB
    IdRoutes --> Layout["src/web/layout.tsx"]
    FutureFeatures["F03, F05, F07 a F11"] -. importam .-> Guards["src/identity/guards.ts"]
    Guards --> Sessions
```

Ordem dos middlewares em `createApp`: (1) checagem de `Origin`, (2) sessão: lê o cookie e popula `c.var.user` quando válida (não bloqueia), (3) `exigirChaveParceiro` em `/api/partner/*`, (4) `exigirOrganizador` em `/organizer/*`, (5) rotas.

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Armazenamento da sessão | Tabela `sessions` no SQLite com hash do token | JWT assinado em cookie | Sem estado no cliente nem segredo de assinatura a gerenciar; logout invalida de fato; custo: uma leitura no banco por requisição (local, desprezível) |
| Onde aplicar a guarda de área | Middleware em `/organizer/*` (valendo para todas as features, inclusive futuras) | Cada rota chamar a guarda | Impossível esquecer a guarda em rota nova; custo: rotas não-organizador sob `/organizer` não existem |
| Guarda de propriedade | Função `exigirDonoDoEvento(c, evento)` que recebe o evento já carregado | F02 consultar a tabela de eventos | F02 não depende do esquema de eventos (F03 depende de F02, não o inverso); custo: cada feature precisa carregar o evento antes de chamar a guarda |
| Views | Hono JSX | Template string / engine externa | Escape automático e tipagem; custo: arquivos `.tsx` |
| Fiação das rotas | Registro explícito em `src/routes/index.ts` | Descoberta automática por diretório | Simples e tipado; custo: arquivo compartilhado (conflito trivial de merge) |

## 4. Component Overview

**Backend / Web:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/identity/session.ts` | New | Sessões | Gerar token, criar/consultar/apagar sessão, montar e limpar o cookie, expiração de 7 dias |
| `src/identity/users.ts` | New | Contas | Buscar por e-mail, criar participante, normalizar e validar nome/e-mail/senha, autenticar credenciais (com hash fictício) |
| `src/identity/guards.ts` | New | Guardas públicas | `usuarioAtual`, `exigirParticipante`, `exigirOrganizador`, `exigirDonoDoEvento`, `exigirChaveParceiro`, `checarOrigem`, página `Evento não encontrado` |
| `src/identity/routes.tsx` | New | Rotas de identidade | `GET/POST /register`, `GET/POST /login`, `POST /logout`, `GET /organizer` |
| `src/web/layout.tsx` | New | Layout comum | Documento HTML pt-BR, cabeçalho com estado de sessão, slot de conteúdo; componente `Layout` e helper de página de erro |
| `src/routes/index.ts` | New | Registro de rotas | `registrarRotas(app, deps)`; chama o módulo de identidade (demais features adicionam o seu) |
| `src/app.ts` | Modified | Composição | Monta os middlewares na ordem da Seção 2 e chama `registrarRotas`; `/` passa a usar o `Layout` |

**Database:**

| Migration File | Tables Affected | Operation | Notes |
|----------------|-----------------|-----------|-------|
| `src/db/migrations/0002_sessions.sql` | `sessions`, `users` | CREATE TABLE + CREATE UNIQUE INDEX | Sessões; unicidade de e-mail sem diferenciar maiúsculas |

## 5. API Contracts

Autenticação padrão: cookie `catraca_session`. Todos os formulários usam `application/x-www-form-urlencoded`.

### 5.1 `GET /register` e `POST /register`

- **Auth:** nenhuma (usuário já logado é redirecionado `302` para `/`).
- `GET` → `200` HTML: formulário com campos `name`, `email`, `password`; **sem** campo de papel.

**Request (POST):**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `name` | string | Sim | 1-100 após `trim` | Nome exibido |
| `email` | string | Sim | formato válido, ≤254, único (sem diferenciar caixa) | Normalizado em minúsculas |
| `password` | string | Sim | 8-200 caracteres | Guardada com `scrypt` |

Campos extras (ex.: `role=organizer`) são **ignorados**: o papel gravado é sempre `participant`.

**Request Example:** `name=Ana Teste&email=Ana1@Example.com&password=senha-12345`

**Response (Success):** `303`, `Location: /`, `Set-Cookie: catraca_session=<token>; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`.

**Error Codes:**

| Code | HTTP Status | Mensagem exibida (verbatim) |
|------|-------------|-----------------------------|
| e-mail já existe | 409 | `Este e-mail já está cadastrado` |
| senha curta | 422 | `A senha deve ter pelo menos 8 caracteres` |
| e-mail malformado | 422 | `E-mail inválido` |
| campo vazio | 422 | `Campo obrigatório` |
| nome > 100 | 422 | `O nome deve ter no máximo 100 caracteres` |

Em erro: nenhuma conta, nenhuma sessão, nenhum `Set-Cookie`; o formulário volta preenchido (exceto a senha) com a mensagem junto ao campo.

### 5.2 `GET /login` e `POST /login`

- **Auth:** nenhuma (já logado → `302` para a página inicial do papel).
- `GET` → `200` HTML: campos `email`, `password`.

**Request (POST):** `email` (obrigatório, normalizado), `password` (obrigatório).

**Response (Success):** `303` + `Set-Cookie` (mesmos atributos). `Location: /organizer` para organizador, `/` para participante.

**Error Codes:**

| Code | HTTP Status | Mensagem exibida |
|------|-------------|------------------|
| credenciais erradas ou e-mail inexistente | 401 | `E-mail ou senha incorretos` (idêntica nos dois casos) |
| campo vazio | 422 | `Campo obrigatório` |

### 5.3 `POST /logout` e `GET /organizer`

- `POST /logout` (auth: qualquer): apaga a sessão no banco, responde `303 Location: /` com `Set-Cookie: catraca_session=; Max-Age=0; Path=/`. Sem sessão: também `303 /` (idempotente).
- `GET /organizer` (auth: organizador) → `200` HTML com `Área do organizador`, o nome do organizador e o link `Meus eventos` (`/organizer/events`, entregue pela F03).

### 5.4 Contrato das guardas (consumido pelas outras features)

Módulo `src/identity/guards.ts` (nomes exatos, em português, conforme o PRD):

| Export | Assinatura (descrita) | Comportamento |
|--------|----------------------|---------------|
| `usuarioAtual(c)` | contexto Hono → `{ id, name, email, role } \| null` | Lê `c.var.user` (populado pelo middleware de sessão). Identidade do participante para a F07 (id, nome, e-mail). |
| `exigirParticipante` | middleware Hono | Sem sessão: `302 /login`. Papel organizador: `403` com `Acesso restrito a participantes`. Participante: segue e garante `c.var.user`. Para F07 (compra e "Meus ingressos"). |
| `exigirOrganizador` | middleware Hono | Sem sessão: `302 /login`. Participante: `403` com `Acesso restrito a organizadores`. Organizador: segue. **Já montado** em `/organizer/*` por `createApp`; features não precisam reaplicar. |
| `exigirDonoDoEvento(c, evento)` | `evento`: objeto com `organizerId` ou `null/undefined` → `Response \| null` | `null` se o usuário logado é organizador e `evento.organizerId === usuario.id`. Caso contrário devolve a resposta `404` `Evento não encontrado` (a mesma para evento inexistente). Uso: `const negado = exigirDonoDoEvento(c, evento); if (negado) return negado;`. Para F03, F05, F09, F10, F11. |
| `exigirChaveParceiro` | middleware Hono | `X-Api-Key` ausente/vazia/errada → `401` `{"error":"unauthorized"}` (`Content-Type: application/json`). **Já montado** em `/api/partner/*`. Para F08. |

**Response (guarda de chave):**
```json
{ "error": "unauthorized" }
```

### 5.5 Páginas de erro compartilhadas

`403` área restrita: página com o texto da guarda. `404` evento: página com `Evento não encontrado` (sem nome, números ou ids no corpo).

## 6. Data Model

**Table: `sessions`**

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| `token_hash` | TEXT | No | - | SHA-256 (hex) do token do cookie; chave primária |
| `user_id` | TEXT | No | - | FK para `users(id)`, `ON DELETE CASCADE` |
| `created_at` | TEXT | No | `strftime('%Y-%m-%dT%H:%M:%fZ','now')` | Criação (UTC) |
| `expires_at` | TEXT | No | - | Expiração (UTC, ISO 8601), `created_at + 7 dias` |

**Indexes:**

| Index Name | Columns | Type | Purpose |
|------------|---------|------|---------|
| `pk_sessions` | `token_hash` | PRIMARY KEY | Busca por token a cada requisição |
| `ix_sessions_user` | `user_id` | btree | Limpeza por usuário |
| `ix_sessions_expires` | `expires_at` | btree | Limpeza de expiradas |
| `ux_users_email_lower` | `lower(email)` em `users` | UNIQUE | Unicidade sem diferenciar caixa |

**Constraints:** `fk_sessions_user` (FOREIGN KEY `user_id` → `users(id)` ON DELETE CASCADE).

**Migration (descrição):** `0002_sessions.sql` cria `sessions`, os dois índices e o índice único em `lower(email)`. Não altera linhas existentes (a seed já grava e-mails em minúsculas).

## 7. Testing Strategy

Testes do implementador (Vitest, banco temporário). Os testes caixa-preta do avaliador estão no `contract.md` e na Seção 8.

| Test File | Test Type | Target | Coverage Goal |
|-----------|-----------|--------|---------------|
| `tests/identity/validation.test.ts` | Unit | normalização e validação em `users.ts` | 100% das regras de A6/A7 |
| `tests/identity/session.test.ts` | Unit/Integration | `session.ts` | criação, expiração, apagar, hash |
| `tests/identity/guards.test.ts` | Integration | guardas montadas em app Hono mínimo | todos os ramos de 5.4 |
| `tests/identity/http.test.ts` | Integration | app completo via `app.fetch` | cadastro, login, logout, área, chave |
| `tests/identity/owner-guard.test.ts` | Unit | `exigirDonoDoEvento` | dono, outro organizador, inexistente, participante |

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `normaliza_email_minusculas_e_trim` | `  ANA@Ex.com ` | `ana@ex.com` |
| `rejeita_senha_com_7_caracteres` | senha curta | mensagem `A senha deve ter pelo menos 8 caracteres` |
| `rejeita_nome_vazio_e_nome_101` | limites de nome | `Campo obrigatório` / `O nome deve ter no máximo 100 caracteres` |
| `rejeita_email_malformado` | `abc`, `a@b`, `a b@c.com` | `E-mail inválido` |
| `token_da_sessao_nao_fica_em_claro` | criar sessão | `sessions.token_hash` ≠ token do cookie e = sha256 |
| `sessao_expirada_e_ignorada` | `expires_at` no passado | `usuarioAtual` nulo |
| `logout_apaga_sessao` | apagar | linha removida, cookie com `Max-Age=0` |
| `cadastro_cria_participante_e_loga` | POST /register válido | 303 `/`, `role=participant`, cookie válido |
| `cadastro_ignora_campo_role` | `role=organizer` | `role=participant` no banco |
| `cadastro_email_duplicado_case_insensitive` | `ANA@..` após `ana@..` | 409 + mensagem, sem cookie, 1 conta |
| `cadastro_concorrente_mesmo_email` | 2 POST simultâneos | um 303 e um 409; 1 conta |
| `login_mensagem_igual_para_email_inexistente_e_senha_errada` | dois casos | 401, mesma mensagem |
| `login_organizador_vai_para_organizer` | seed A | 303 `/organizer` |
| `organizer_visitante_redireciona_login` | sem cookie | 302 `/login` |
| `organizer_participante_403` | cookie de participante | 403 + `Acesso restrito a organizadores` |
| `organizer_organizador_200` | seed A/B | 200 + `Área do organizador` |
| `cookie_forjado_vira_visitante` | `catraca_session=abc` | tratado como visitante, sem 500 |
| `parceiro_sem_chave_401_nas_tres_rotas` | 3 rotas × (sem cabeçalho, errada, vazia) | 401 `{"error":"unauthorized"}` |
| `parceiro_chave_correta_nao_e_401` | chave do README | status ≠ 401 |
| `chave_tem_precedencia_sobre_corpo_invalido` | POST sem chave com corpo ruim | 401 |
| `origin_diferente_em_post_403` | `Origin` de outro host | 403 |
| `dono_do_evento_passa` | organizador dono | `null` |
| `outro_organizador_e_inexistente_respondem_igual` | B em evento de A vs `null` | mesmo status, corpo e cabeçalhos (404) |
| `participante_e_visitante_nao_passam_pela_guarda_de_dono` | sem papel organizador | 404 (a guarda de área é aplicada antes) |

### Black-box acceptance tests (HTTP/UI; usados pelo avaliador via `contract.md`)

| ID | Rule / Invariant | Ação e resultado observável |
|----|------------------|-----------------------------|
| AT-01 | [R13] participante e visitante fora da área | Visitante `GET /organizer/events` → 302 `/login`; participante → 403 `Acesso restrito a organizadores` |
| AT-02 | [R13] organizador entra | Seed A e B: login → 303 `/organizer`; `/organizer` mostra `Área do organizador` |
| AT-03 | [R13] sem cadastro de organizador | `/register` sem campo de papel; `role=organizer` ignorado (cookie resultante recebe 403 em `/organizer`) |
| AT-04 | [R13] evento alheio some | Organizador B abre a URL de gestão de A → 404 sem dados (**covered by F03**, usa eventos reais) |
| AT-05 | API sem chave | 3 rotas × (sem cabeçalho, chave errada) → 401 `{"error":"unauthorized"}` |
| AT-06 | [INV-6] | Mesmo cenário de AT-04 com participante e visitante (**covered by F03**) |

## 8. Traceability and Invariants

### Rule coverage

| Rule / Invariant | Satisfied by | Black-box test (HTTP/UI) |
|------------------|--------------|--------------------------|
| `[R13]` área de organizador (papéis) | middleware `exigirOrganizador` em `/organizer/*`; sem cadastro de organizador | AT-01, AT-02, AT-03 (contrato C9-C13) |
| `[R13]` isolamento por propriedade | `exigirDonoDoEvento` (resposta idêntica a evento inexistente) | AT-04 (covered by F03; mecanismo em `owner-guard.test.ts`) |
| `[INV-6]` | `exigirDonoDoEvento` + `exigirOrganizador` | AT-06 (covered by F03) |
| Contrato de chave de parceiro (PRD F02) | `exigirChaveParceiro` em `/api/partner/*` | AT-05 (contrato C14-C16) |

R01-R12 não são tocadas por F02.

### Owned invariants

**INV-6: só o organizador dono vê e opera o evento; qualquer outro acesso responde como inexistente; participante e visitante não entram na área.**
- **Implementação única:** `src/identity/guards.ts` (`exigirOrganizador` + `exigirDonoDoEvento`). Nenhuma outra feature pode comparar `organizerId` com o usuário nem decidir o texto de acesso negado.
- **Contrato público:** ver 5.4. Ordem obrigatória de uso: área (`exigirOrganizador`, já no middleware) → carregar o evento → `exigirDonoDoEvento`.
- **Mecanismo:** a comparação é feita no servidor contra a identidade da sessão (nunca contra id vindo do cliente); a resposta para "não é dono" e "não existe" é construída pela mesma função, garantindo corpo, status e cabeçalhos idênticos (sem canal de enumeração por id).

### Consumed invariants

Nenhuma invariante de outro dono é consumida. F02 usa apenas contratos de F01 (`openDb`, migrações, `loadConfig`, `hashPassword`/`verifyPassword`) e não recalcula nenhuma regra de F03/F04.

### Interaction scenarios

| Cenário | Resultado observável esperado |
|---------|-------------------------------|
| [INV-6] Organizador B abre a URL de gestão do evento de A | `404` com `Evento não encontrado`; nenhum nome, número ou ingresso de A (verificado com eventos reais em F03) |
| [INV-6] Participante da seed e visitante abrem a mesma URL | participante `403 Acesso restrito a organizadores`; visitante `302 /login`; nenhum dado de A |
| [F02->F08] Chamada à API de parceiro sem chave ou com chave errada | `401 {"error":"unauthorized"}` em qualquer rota `/api/partner/*`, inclusive antes de validar o corpo |
| [F01->F02] Seed rerodada e subida após derrubada | as três contas continuam entrando com as credenciais do README |
