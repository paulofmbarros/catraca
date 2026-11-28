# Spec: F01 Harness e Fundação

> **Spec retroativa.** A F01 foi implementada e integrada na `main` antes de existir spec, plano e contrato (ver `docs/STATE.json`, nota da F01). Este documento descreve o comportamento que o PRD exige e que o produto já entrega, para que a F01 passe por avaliação independente como as demais. Escrito a partir do PRD, do brief e da interface pública (`npm run up|down|gates|seed`, README, AGENTS.md); não altera código.

**Complexidade:** medium (scaffolding, três scripts, configuração, esquema base, seed). Seção 8 incluída (F01 não possui invariante compartilhada; ver 8.2).

## 1. Technical Overview

**What:** a fundação executável do produto: servidor HTTP com layout comum e roteamento, SQLite com migrações aplicadas na subida, seed idempotente (2 organizadores, 1 participante, chave de parceiro), gateway simulado como único modo, e os comandos `npm run up`, `down`, `gates` e `seed`, mais README e `AGENTS.md`.

**Why:** o avaliador precisa subir, derrubar e validar o produto sem nenhum outro passo, e as features F02 a F11 precisam de uma base estável (conexão, migrações, layout, contas da seed).

**Scope**
- Included (PRD Provides/Capabilities): `up`, `down`, `gates`, `seed` rerodável; aplicação base e layout; banco em `data/` fora do git; porta `APP_PORT` (padrão 3001) com web e API compartilhando; gateway simulado sem chave real; README (Como rodar, Endereços, Credenciais, Mapa dos artefatos, Decisões); `AGENTS.md` na raiz e `CLAUDE.md` apontando para ele.
- Excluded: autenticação e guardas (F02), eventos (F03), ingressos (F04), gateway e worker (F06), qualquer tela de produto.

## 2. Architecture Impact

```mermaid
graph TD
    A["npm run up"] --> B["instala dependencias se faltar"]
    B --> C{"porta livre?"}
    C -->|nao| X["erro: Porta n em uso; defina APP_PORT"]
    C -->|sim| D["migra + seed idempotente"]
    D --> E["servidor em background, pid em .run/"]
    E --> F["espera /health responder"]
    G["npm run down"] --> H["encerra pid, confere portas e containers catraca"]
    I["npm run gates"] --> J["tsc --noEmit + vitest run"]
```

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Comandos | Scripts Node puros em `scripts/` (`up.mjs`, `down.mjs`, `gates.mjs`, `lib.mjs`), pid e log em `.run/` | Makefile ou Docker Compose | Só Node e Git; nada global |
| Banco | SQLite (`better-sqlite3`), WAL, `busy_timeout` 5 s, arquivo em `data/` ignorado pelo git | Postgres em container | Sem serviços externos; `down` não precisa derrubar contêiner |
| Migrações | Arquivos `src/db/migrations/NNNN_nome.sql` aplicados em ordem e uma única vez na subida | ORM com migrações | Cada feature adiciona o seu arquivo |
| Seed | Upsert por e-mail (`organizador.a@catraca.test`, `organizador.b@catraca.test`, `participante@catraca.test`), senha em hash `scrypt`; nunca apaga dados de venda; `RESET=1` recria o banco | Truncar e recriar | Rerodável sem duplicar contas |
| Gateway | Modo simulado fixo; `GATEWAY_DELAY_SCALE` só com `NODE_ENV=test` | Modo real configurável | Nenhuma chave real necessária |
| Porta | `APP_PORT` (padrão 3001); `WEB_PORT`/`API_PORT` opcionais | Portas separadas obrigatórias | Web e API no mesmo processo |

### Assumptions (revise se necessário)
- **A1.** Endpoint de saúde `GET /health` devolve `200` com `{"status":"ok","gatewayMode":"simulated"}`; `GET /` devolve `200`.
- **A2.** Chave de parceiro padrão `catraca-partner-dev-key` (documentada no README), substituível por `PARTNER_API_KEY`.
- **A3.** Porta ocupada: `npm run up` imprime `Porta <n> em uso; defina APP_PORT`, sai com código diferente de zero e não deixa processo nem pid.
- **A4.** `npm run down` sem nada em execução imprime `nada em execução` e sai com 0; duas execuções seguidas não geram erro.
- **A5.** Seed com falha: a subida falha com a causa e não inicia o servidor.

## 4. Component Overview

| File Path | Purpose | Key Responsibilities |
|-----------|---------|---------------------|
| `scripts/up.mjs` | `npm run up` | Idempotente; instala, checa porta, migra e semeia, sobe em background, espera saúde, imprime endereços |
| `scripts/down.mjs` | `npm run down` | Encerra o processo da subida; confirma que nenhuma porta responde e que não há contêiner `catraca*` |
| `scripts/gates.mjs` | `npm run gates` | `tsc --noEmit` e `vitest run`; código de saída diferente de zero em falha |
| `scripts/lib.mjs` | Utilidades | Portas, pid, saúde, espera |
| `src/config.ts` | Configuração | Variáveis de ambiente com padrões fixos |
| `src/app.ts`, `src/server.ts`, `src/web/layout.tsx` | Aplicação base | Hono, roteamento, layout comum, `errorPage`, `/health` |
| `src/db/index.ts`, `src/db/migrate.ts`, `src/db/seed.ts`, `src/db/migrations/0001_users.sql` | Banco | Conexão, migrador, seed idempotente, tabela `users` |
| `README.md`, `AGENTS.md`, `CLAUDE.md`, `.gitignore` | Documentação e higiene | Seções exigidas; entrada dos agentes; `data/` e `.run/` ignorados |
| `tests/harness.test.ts` | Testes do implementador | Migrações, seed, configuração, smoke do servidor |

## 5. API Contracts

| Method / Path | Resposta |
|---------------|----------|
| `GET /health` | `200` `{"status":"ok","gatewayMode":"simulated"}` |
| `GET /` | `200` (HTML) |

Comandos: `npm run up` (saída com `WEB`, `API` e confirmação da seed), `npm run down` (saída com o que foi encerrado), `npm run gates`, `npm run seed` (`RESET=1` recria o banco).

## 6. Data Model

Tabela `users` (migração `0001`): `id` (PK), `name`, `email` (único), `password_hash`, `role` (`participant` ou `organizer`), `created_at`. As demais migrações (`0002` a `0005`) pertencem a F02, F03, F04 e F06.

## 7. Testing Strategy

Testes do implementador em `tests/harness.test.ts` (migrações uma única vez; seed cria 2 organizadores e 1 participante e é idempotente; senhas em hash; portas padrão e inválidas; escala de atraso só em `NODE_ENV=test`; smoke `/health` e `/` e porta ocupada). A aceitação caixa-preta está na Seção 8 e no `contract.md` (C1 a C13).

### Testes de integração (PRD, Cross-Feature que cita F01)

| Critério PRD | Item |
|--------------|------|
| `[F01->F02]` contas da seed entram via login de F02; chave de parceiro aceita pela guarda | contract C3 |
| `[F01->F03]` F03 cria e lista eventos sobre a base de F01; migrações já contêm o esquema de eventos após `up` de um clone limpo | contract C10 |

## 8. Traceability and Invariants

### 8.1 Rule coverage

| Rule / critério PRD | Satisfied by | Black-box (HTTP/CLI) |
|---------------------|--------------|----------------------|
| Subida única de clone limpo, `$WEB` 200, seed carregada | `up` | C1 |
| `down` encerra tudo, sem porta nem contêiner; sem nada rodando termina com sucesso | `down` | C2 |
| `down` e nova subida; credenciais continuam | `up` idempotente + seed | C3 |
| Seed duas vezes sem erro nem duplicar | seed upsert | C4 |
| `gates` roda testes e passa na `main` | `gates` | C5 |
| Modo simulado sem chave real; compra funciona | `gatewayMode` fixo | C6 |
| README com as seções exigidas | README | C7 |
| `AGENTS.md` e `CLAUDE.md` | arquivos | C8 |
| `APP_PORT` ocupada: erro claro, saída diferente de zero, sem órfãos | `up` passo da porta | C9 |
| Experiência de terminal (endereços e confirmação da seed) | `up` | C1 |
| Banco em `data/` nunca versionado | `.gitignore` | C11 |

### 8.2 Owned invariants
Nenhuma invariante compartilhada (INV-1 a INV-8) pertence à F01.

### 8.3 Consumed invariants
Nenhuma.

### 8.4 Interaction scenarios
`[F01->F02]` e `[F01->F03]` acima. `[F01->F06]`: o modo simulado é o padrão sem configuração (C6).
