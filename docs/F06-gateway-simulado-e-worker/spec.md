# Spec: F06 Gateway Simulado e Worker

Complexidade: **medium** (1 migração que estende 1 tabela e adiciona 2 gatilhos e 1 índice; 5 arquivos novos de código em `src/payments/gateway/` e 1 edição de 4 linhas em `src/server.ts`; nenhuma rota HTTP; 1 invariante própria, INV-8, com garantia sob reinício e concorrência; consome `transicionarIngresso` de F04). Feature de domínio sem tela, Wave 5, paralela a F05, F07 a F10 (arquivos disjuntos). F11 (Wave 6) depende dela.

## 1. Technical Overview

**What:** o gateway de pagamento simulado e o worker que aplica as respostas. Em `src/payments/gateway/`: (1) a **tabela de respostas** por final de cartão (`0001` aprovado curto, `0002` recusado curto, `0003` aprovado longo, `0004` recusado longo, qualquer outro recusado curto) e o sorteio do atraso dentro das bandas seguras (curta 2,0 a 4,5 s, longa 30,5 a 39,5 s); (2) o **agendamento**: cada pagamento pendente de F04 recebe `due_at` (horário de vencimento) e `outcome` (resultado previsto), persistidos no SQLite; (3) a **aplicação** de uma resposta vencida, numa transação `BEGIN IMMEDIATE`, que marca o pagamento como aplicado e chama `transicionarIngresso` (F04): aprovado vira `confirmed` (R08), recusado vira `declined` e libera a vaga (R05/R08), e a resposta para ingresso que não está mais `pending` é **descartada** sem alterar nada (R11, INV-2); (4) o **worker**: laço em processo, a cada 250 ms no máximo, que agenda os pagamentos novos e aplica os vencidos, retoma tudo depois de reinício e isola falhas por pagamento.

**Why:** a compra (F04) responde sem esperar o gateway e deixa o ingresso `pending` ocupando vaga. Sem um dono único da resposta assíncrona, uma resposta tardia ressuscitaria ingresso cancelado ou estornado depois do cancelamento (F11), um reinício perderia ingressos pendentes para sempre, e dois ciclos poderiam aplicar o mesmo pagamento duas vezes. INV-8 concentra o mecanismo: resposta persistida com horário de vencimento, aplicada uma única vez, sobrevivente a reinício, e a decisão de descartar fica na transição condicional de F04.

**Scope:**

Included (escopo completo; o PRD não divide F06 em Core e Full):
- Migração `0005_gateway.sql`: estende `payments` (F04) com `due_at`, `outcome`, `applied_at`, `applied_result`, índice parcial dos pagamentos não aplicados e dois gatilhos (resposta escrita uma vez; `due_at`/`outcome` imutáveis depois de definidos).
- Tabela única final do cartão -> resultado e banda; sorteio do atraso (injetável: `rng`, escala).
- Agendamento (`agendarPagamentos`), aplicação (`aplicarPagamento`) e ciclo (`executarCiclo`), todos com `db` como primeiro argumento (padrão F03/F04).
- Worker de processo (`iniciarWorker`) ligado em `src/server.ts` (único arquivo existente tocado), parado no desligamento.
- Leitura do estado do gateway de um pagamento (`buscarPagamentoGateway`) para testes e para o avaliador.
- README (Decisões: "Como a resposta assíncrona do gateway foi implementada") e `AGENTS.md` (contrato do módulo do gateway).

Excluded (outras features): criar o ingresso, vagas, transições e a tabela `payments` em si (F04); telas e rotas (F07, F08: só **leem** o status que o worker muda); cancelamento do evento e estorno em lote (F11, que chama `transicionarIngresso`; F06 só descarta a resposta tardia); painel (F10); qualquer gateway real, e-mail ou notificação (fora de escopo do produto).

**Consumes:**
- F01: conexão SQLite (`openDb`: WAL, `busy_timeout=5000`, `foreign_keys=ON`), runner de migrações, `loadConfig()` (`gatewayMode: 'simulated'`, `gatewayDelayScale`, que só vale com `NODE_ENV=test`), `src/server.ts` (ponto de subida e desligamento).
- F04: tabela `payments` (`ticket_id`, `card_last4`, `created_at`; migração `0004`), `transicionarIngresso(db, id, de, para)` (`src/tickets/transitions.ts`, INV-2; resultado `{ ok: true }` ou `{ ok: false, motivo: 'transicao_invalida' | 'nao_encontrado' | 'status_divergente', statusAtual? }`), `STATUS_INGRESSO` (`src/tickets/model.ts`). Vagas (R05) **não são recalculadas aqui**: recusar muda o status para `declined`, que deixa de contar em `vagasOcupadas`.

**Provides:** ver Seção 5 (contrato do módulo `src/payments/gateway`) e Seção 8 (INV-8). F11 consome a regra de descarte (resposta para ingresso fora de `pending` não altera nada); F07/F08 consomem o efeito (status muda sozinho).

### Assumptions e Decisions (auto-aceitas em modo batch; revisar e corrigir se necessário)

Escopo: **full scope, sem divisão Core/Full** no PRD para F06 (política Auto-Accept, linha "Scope").

| # | Decisão (o PRD não fixa ou deixa em aberto) | Origem / linha da política |
|---|---------------------------------------------|----------------------------|
| A1 | **Quem atribui `due_at` e `outcome`.** F04 insere a linha de `payments` sem esses campos e F06 não edita `src/tickets/*`. O **worker agenda por varredura**: a cada ciclo, para cada pagamento com `due_at IS NULL` e `applied_at IS NULL`, sorteia o atraso conforme o final do cartão e grava `due_at = created_at + atraso` e `outcome`, com `UPDATE ... WHERE ticket_id = ? AND due_at IS NULL` (efeito único). O atraso é contado a partir de `payments.created_at` (instante da compra), **não** do instante da varredura, então o atraso de 2 s ou 30 s do brief vale desde a compra mesmo se o servidor estava parado ou a varredura demorou até 250 ms. Alternativa descartada: gatilho SQL `AFTER INSERT` em `payments` (duplicaria a tabela final -> resultado em SQL e em TypeScript e não poderia usar a escala de testes). Consequência: `due_at` aparece em até 250 ms depois da compra (ou na primeira varredura depois da subida), nunca antes. | PRD omite o ponto de agendamento; arquivos de F04 não são editados |
| A2 | **Compras feitas com o servidor parado ou antes de F06** (pendentes herdados de um banco da F04): ficam com `due_at` nulo e são agendados na primeira varredura, com `created_at` antigo; se o vencimento já passou, são aplicados já no primeiro ciclo (a "resposta vencida durante a queda é aplicada na volta" do PRD). Nunca antes de 2 s da compra. | PRD Error Handling (reinício) |
| A3 | **Colunas novas em `payments`** (migração `0005_gateway.sql`, `ALTER TABLE ... ADD COLUMN`; migrações `0001` a `0004` não são editadas): `due_at TEXT` (ISO UTC com milissegundos e `Z`, mesmo formato de `created_at`, comparável por texto), `outcome TEXT` (`approved` ou `declined`, resultado previsto), `applied_at TEXT` (nulo até aplicar), `applied_result TEXT` (`confirmed`, `declined` ou `discarded`). Se outra feature da Wave 5 já ocupou o número `0005` quando F06 for implementada, usar o próximo número livre, nunca editar migração alheia. | padrão F03/F04; PRD manda estender na migração de F06 |
| A4 | **Bandas e sorteio.** Resposta curta: inteiro uniforme em [2000, 4500] ms. Longa: [30500, 39500] ms (margens de 0,5 s dentro de 2 a 5 s e 30 a 40 s do brief, já fixadas no PRD). Sorteio com `Math.random` por padrão, injetável (`rng`) para testes. A escala `gatewayDelayScale` multiplica o atraso sorteado **somente** quando `loadConfig` a entrega diferente de 1, o que só ocorre com `NODE_ENV=test`; o `up` nunca define `NODE_ENV=test`, então atrasos do brief nunca são encurtados no produto. | PRD + AGENTS.md |
| A5 | **Janela de varredura 250 ms** com `setInterval` e proteção contra reentrada (um ciclo em andamento impede o próximo no mesmo processo). Um ciclo roda imediatamente ao iniciar o worker (retomada). Lote por ciclo: até 200 agendamentos e 200 aplicações, em ordem de `due_at`; o excedente fica para o ciclo seguinte. Pior caso de atraso de aplicação: 250 ms + o tempo do ciclo, então a aplicação ocorre em no máximo ~4,8 s da compra na banda curta (< 5 s) e ~39,8 s na longa. | PRD (a cada no máximo 250 ms) |
| A6 | **Aplicação atômica e única** (`aplicarPagamento`): numa transação `BEGIN IMMEDIATE`: (1) relê o pagamento; sem linha ou `applied_at` preenchido: `ja_aplicado`; `due_at` nulo ou maior que agora: `nao_vencido`; (2) chama `transicionarIngresso(db, ticketId, 'pending', alvo)` com `alvo` = `confirmed` se `outcome = 'approved'`, senão `declined`; (3) grava `applied_at` e `applied_result` com `UPDATE payments SET ... WHERE ticket_id = ? AND applied_at IS NULL`. A transição e a marcação de aplicado commitam juntas ou nenhuma (falha no meio desfaz as duas e o pagamento continua pendente para o ciclo seguinte). Dois processos disputando o mesmo pagamento: o `BEGIN IMMEDIATE` serializa; o segundo relê `applied_at` e devolve `ja_aplicado`. | PRD Error Handling; INV-8 |
| A7 | **Descarte (R11, INV-2).** Se `transicionarIngresso` devolve `ok: false` (`status_divergente`, porque o ingresso já é `cancelled`, `refunded` ou outro status final, ou `nao_encontrado`), a resposta é **descartada**: nenhum status é alterado, `applied_result = 'discarded'`, `applied_at` é gravado (para nunca reaplicar) e não há erro nem log de erro (comportamento normal, no máximo uma linha informativa sem dados de cartão). F06 **não decide** quem pode mudar (isso é da tabela de transições de F04): não existe um `if status === 'cancelled'` em F06. `transicao_invalida` não ocorre (os dois pares usados são permitidos); se ocorrer, é erro de programação e lança. | PRD F06/F11; INV-2 |
| A8 | **Falha ao aplicar** (exceção: `SQLITE_BUSY` esgotado, gatilho de defesa, disco): a transação desfaz tudo, o worker registra uma linha de log `[gateway] erro ao aplicar <ticketId>: <mensagem>` (mensagem sem número de cartão: F06 só conhece o final de 4 dígitos), segue para o pagamento seguinte do lote e tenta de novo no próximo ciclo. Não há contador de tentativas nem desistência (uma recusa permanente seria um defeito a corrigir, não uma resposta a descartar). Falha de agendamento segue a mesma regra. | PRD Error Handling |
| A9 | **Sem cartão no gateway.** O gateway só enxerga `card_last4` (F04 nunca grava o número completo); nenhum log, tabela ou sonda do F06 contém mais que os 4 dígitos finais. | PRD F04 (números de cartão não são armazenados) |
| A10 | **Onde o worker roda.** `src/server.ts` (F01) chama `iniciarWorker(db, { config })` depois de `migrate` e `seed`, antes de abrir as portas, e `parar()` no encerramento (SIGTERM/SIGINT). `createApp` **não** inicia o worker (testes e smoke da F01 continuam sem laço em segundo plano). Um segundo processo apontando para o mesmo `DB_PATH` também pode rodar o worker sem efeitos duplicados (A6). O `up`/`down` não mudam: `down` mata o processo e as respostas em voo continuam persistidas. | PRD (worker em processo); F01 |
| A11 | **Modo do gateway.** O produto só tem o modo `simulated` (`config.gatewayMode`); `/health` já informa `"gatewayMode":"simulated"` e não é alterado. Nenhuma variável nova, nenhuma chave, nenhuma chamada de rede. | PRD F01/F06 |
| A12 | **Identificadores ASCII sem acento**, como F03/F04: `agendarPagamentos`, `aplicarPagamento`, `executarCiclo`, `iniciarWorker`, `respostaDoGateway`. | padrão F03 A1 / F04 A3 |
| A13 | **Superfície caixa-preta.** F06 não adiciona rota HTTP, tela nem sonda (F04 já tem a sonda). O avaliador compra pela sonda de F04 (`npm run -s probe -- comprar`) ou, se F07/F08 estiverem integradas, pelas rotas delas; observa o efeito pelo `status` do ingresso, pelas colunas de `payments` (parte da interface documentada na Seção 6, lidas com o `db` do contrato de F04) e reinicia o servidor com `npm run down` / `npm run up`. Quando F07/F08 existirem, o integration-gate repete os passos 5 a 8 e 12 a 14 do fluxo do avaliador por HTTP/UI. | decisão herdada de F04 A1 |
| A14 | **Sem tela de gestão do gateway e sem seção.** O PRD diz "sem tela própria"; F06 não cria `*.secao.tsx`. | PRD Experience |
| A15 | **Dependência de F04 não prevê "reabrir".** Um ingresso `declined` ou `confirmed` pelo worker nunca volta a `pending` (INV-2: sem transição de volta); o worker não tem caminho de reprocessamento manual. | INV-2 |

## 2. Architecture Impact

Componentes afetados:
- `src/payments/gateway/` (novo): `outcomes.ts`, `repository.ts`, `apply.ts`, `worker.ts`, `index.ts`.
- `src/db/migrations/0005_gateway.sql` (novo).
- `src/server.ts` (modificado: liga e desliga o worker).
- `README.md`, `AGENTS.md` (modificados: Decisões e contrato do módulo).
- Chamados sem alteração: `src/tickets/transitions.ts` (INV-2), `src/tickets/model.ts`, `src/config.ts`, `src/db/index.ts`, `src/db/migrate.ts`.

```mermaid
graph TD
    COMP["F04 comprar (ingresso pending + payments)"] --> PAY[("payments: due_at, outcome, applied_at")]
    SRV["src/server.ts"] --> WRK["worker.ts (ciclo 250 ms)"]
    WRK --> AGE["repository.ts: agendar pendentes"]
    AGE --> OUT["outcomes.ts: final do cartao -> resultado e atraso"]
    AGE --> PAY
    WRK --> APL["apply.ts: aplicarPagamento (BEGIN IMMEDIATE)"]
    APL --> PAY
    APL --> TRN["F04 transicionarIngresso (INV-2)"]
    TRN --> TKT[("tickets.status")]
    F11["F11 cancelamento"] --> TRN
    TKT --> VIS["F07 / F08 leem o status"]
```

Fluxo temporal: compra (F04, `created_at`) -> varredura agenda (`due_at = created_at + atraso`) -> ciclo em `due_at` aplica ou descarta -> F07/F08/F10 leem o status novo ao recarregar.

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Quem agenda `due_at` | Worker varre `due_at IS NULL` e agenda a partir de `created_at` (A1) | Gatilho SQL no `INSERT` de `payments`; ou F06 editar `comprar` | `due_at` aparece até 250 ms depois da compra; em troca nenhum arquivo de F04 é editado, a tabela fica só em TypeScript e a escala de testes funciona |
| Garantia de aplicação única | Transação imediata: marca `applied_at` e transiciona juntos, `UPDATE ... WHERE applied_at IS NULL` e gatilho de escrita única (A6) | Flag em memória, ou só confiar na transição condicional | Uma escrita por pagamento a mais; sobrevive a reinício e a dois processos |
| Descarte de resposta tardia | Delegar à transição condicional de F04 (`status_divergente`) e marcar `discarded` (A7) | Checar `status === 'pending'` em F06 antes de transicionar | Nenhuma regra de status duplicada (INV-2 tem dono único); custa uma tentativa de `UPDATE` sem efeito |
| Persistência da resposta | Colunas em `payments` (`due_at`, `outcome`, `applied_*`) | Tabela nova de respostas; fila em memória | Reutiliza a linha por ingresso de F04 (1 para 1); sobrevive a reinício; nenhum JOIN extra |
| Laço do worker | `setInterval` 250 ms com guarda de reentrada, 1 ciclo imediato ao iniciar (A5) | Um timer por pagamento (`setTimeout`) | Até 250 ms de atraso na aplicação (dentro da margem de 0,5 s das bandas); sem timers perdidos em reinício |
| Escala de atraso | `gatewayDelayScale` de `loadConfig` (só `NODE_ENV=test`), aplicada ao sorteio (A4) | Variável `GATEWAY_FAST` sempre ativa | Testes rápidos sem risco de encurtar o atraso do produto (regra do AGENTS.md) |

## 4. Component Overview

**Backend:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/payments/gateway/outcomes.ts` | New | Tabela do gateway simulado (única definição) | `respostaDoGateway(final4)` -> `{ resultado: 'approved'\|'declined', banda: 'curta'\|'longa' }`; `BANDAS` (limites em ms); `sortearAtrasoMs(banda, { rng?, escala? })` |
| `src/payments/gateway/repository.ts` | New | Acesso a `payments` do gateway | `agendarPagamentos(db, { agora?, rng?, escala?, limite? })`; `listarVencidos(db, agoraIso, limite)`; `buscarPagamentoGateway(db, ticketId)`; tipos `PagamentoGateway` |
| `src/payments/gateway/apply.ts` | New | Aplicar uma resposta vencida (INV-8) | `aplicarPagamento(db, ticketId, { agora? })` em `BEGIN IMMEDIATE`; chama `transicionarIngresso`; marca aplicado/descartado |
| `src/payments/gateway/worker.ts` | New | Ciclo e laço do worker | `executarCiclo(db, opcoes)` (agenda + aplica, isola falha por pagamento) e `iniciarWorker(db, { config?, intervaloMs?, log? })` que devolve `{ parar() }` |
| `src/payments/gateway/index.ts` | New | Ponto de importação | reexporta o contrato público (Seção 5) |
| `src/server.ts` | Modified | Subida/desligamento | chama `iniciarWorker` depois de `migrate`/`seed`; `parar()` no `shutdown` |
| `README.md` | Modified | Decisões | preenche o item "Como a resposta assíncrona do gateway foi implementada" (só esta linha) |
| `AGENTS.md` | Modified | Contrato para as demais features | seção curta "Gateway (F06)" com o contrato da Seção 5 e a regra de descarte para F11 |

**Database:**

| Migration File | Tables Affected | Operation | Notes |
|----------------|-----------------|-----------|-------|
| `src/db/migrations/0005_gateway.sql` | `payments` | ALTER ADD COLUMN x4, CREATE INDEX, CREATE TRIGGER x2 | Estende a tabela de F04; linhas antigas ficam com colunas nulas (agendadas pelo worker, A2) |

## 5. API Contracts

F06 **não expõe endpoint HTTP** (A13, A14). O contrato é interno (módulo `src/payments/gateway`) e observável (colunas de `payments` e status do ingresso). F07 e F08 não chamam o worker; só leem o status.

### 5.1 Respostas do gateway simulado (brief)

| Final do cartão | Resultado (`outcome`) | Banda | Atraso sorteado (ms) | Janela do brief |
|-----------------|----------------------|-------|----------------------|-----------------|
| `0001` | `approved` | curta | 2000 a 4500 | 2 a 5 s |
| `0002` | `declined` | curta | 2000 a 4500 | 2 a 5 s |
| `0003` | `approved` | longa | 30500 a 39500 | 30 a 40 s |
| `0004` | `declined` | longa | 30500 a 39500 | 30 a 40 s |
| qualquer outro | `declined` | curta | 2000 a 4500 | 2 a 5 s |

### 5.2 Funções do módulo (todas recebem `db` primeiro)

**`respostaDoGateway(final4: string)`** -> `{ resultado: 'approved' | 'declined'; banda: 'curta' | 'longa' }`. Pura. Única definição da tabela 5.1; o agendamento é o único chamador.

**`sortearAtrasoMs(banda, opcoes?: { rng?: () => number; escala?: number })`** -> inteiro em ms dentro da banda (limites inclusivos), multiplicado por `escala` (padrão 1) e arredondado.

**`agendarPagamentos(db, opcoes?: { rng?, escala?, limite? })`** -> `{ agendados: number }`. Para cada pagamento com `due_at IS NULL AND applied_at IS NULL`: `due_at = created_at + atraso`, `outcome` da tabela 5.1, com `UPDATE ... WHERE ticket_id = ? AND due_at IS NULL` (nunca sorteia de novo um pagamento já agendado). `escala` vem de `config.gatewayDelayScale` pelo worker.

**`aplicarPagamento(db, ticketId, opcoes?: { agora?: () => Date })`** -> um de:

| Resultado | Significado | Efeito |
|-----------|-------------|--------|
| `{ resultado: 'confirmado' }` | aprovado e o ingresso estava `pending` | ingresso `confirmed`; `applied_result = 'confirmed'` |
| `{ resultado: 'recusado' }` | recusado e o ingresso estava `pending` | ingresso `declined` (vaga liberada, R05); `applied_result = 'declined'` |
| `{ resultado: 'descartado', statusAtual? }` | o ingresso não está mais `pending` (ou não existe) | **nenhum status muda**; `applied_result = 'discarded'` |
| `{ resultado: 'ja_aplicado' }` | `applied_at` já preenchido (ou pagamento inexistente) | nenhuma escrita |
| `{ resultado: 'nao_vencido' }` | `due_at` nulo ou no futuro | nenhuma escrita |

Exceção = nada foi gravado (a transação desfez); quem chama tenta de novo (o worker, no ciclo seguinte).

**`executarCiclo(db, opcoes?)`** -> `{ agendados, aplicados: { confirmado, recusado, descartado }, falhas }`. Agenda e aplica os vencidos; falha em um pagamento é capturada e contada, não interrompe os demais (A8).

**`iniciarWorker(db, opcoes?: { config?: Config; intervaloMs?: number /* padrão 250 */; log?: (msg: string) => void })`** -> `{ parar(): void }`. Roda um ciclo imediato e depois a cada `intervaloMs` (sem reentrada). `parar()` limpa o timer e espera nada em segundo plano (ciclos são síncronos).

**`buscarPagamentoGateway(db, ticketId)`** -> `{ ticketId, cardLast4, createdAt, dueAt, outcome, appliedAt, appliedResult } | undefined` (valores nulos quando ainda não existem).

### 5.3 Contrato observável (caixa-preta)

| Observável | Valor |
|-----------|-------|
| `tickets.status` de uma compra `0001` | `pending` ao ser criada; `confirmed` com `applied_at - created_at` em [2,0 s; 5,0 s] |
| `tickets.status` de `0002` ou qualquer final não listado | `pending` e depois `declined` em [2,0 s; 5,0 s]; `vagasOcupadas` cai em 1 |
| `tickets.status` de `0003` | `pending` até 30 s e `confirmed` em [30 s; 40 s] |
| `tickets.status` de `0004` | `pending` até 30 s e `declined` em [30 s; 40 s]; vaga liberada |
| `payments.due_at - tickets.created_at` | em [2,0; 4,5] s (curta) ou [30,5; 39,5] s (longa), visível em até 1 s da compra com o servidor no ar |
| `payments.outcome` | `approved` para `0001` e `0003`; `declined` para os demais |
| `payments.applied_at` | nulo até a aplicação; depois nunca mais muda (gatilho `pagamento_ja_aplicado`) |
| `payments.applied_result` | `confirmed`, `declined` ou `discarded` |

**Códigos de erro internos** (mensagens dos gatilhos, usadas em `RAISE(ABORT, ...)`): `pagamento_ja_aplicado`, `pagamento_agendamento_imutavel`.

## 6. Data Model

**Table: `payments` (existente, F04; estendida por F06)**

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| `ticket_id` | `TEXT` | No | - | PK, FK `tickets(id)` (F04) |
| `card_last4` | `TEXT` | No | - | Final do cartão (F04); define a resposta do gateway |
| `created_at` | `TEXT` | No | agora UTC | Instante da compra (F04); origem do atraso |
| `due_at` | `TEXT` | **Yes** | `NULL` | **Novo.** Horário de vencimento da resposta (ISO UTC, ms, `Z`); nulo até a varredura agendar |
| `outcome` | `TEXT` | **Yes** | `NULL` | **Novo.** `approved` ou `declined`; definido junto com `due_at` |
| `applied_at` | `TEXT` | **Yes** | `NULL` | **Novo.** Quando a resposta foi aplicada ou descartada; nulo = ainda pendente |
| `applied_result` | `TEXT` | **Yes** | `NULL` | **Novo.** `confirmed`, `declined` ou `discarded` |

**Indexes:**

| Index Name | Columns | Type | Purpose |
|------------|---------|------|---------|
| `ix_payments_a_aplicar` | `due_at` WHERE `applied_at IS NULL` | btree parcial | varredura de agendamento (`due_at` nulo) e de vencidos, sem varrer pagamentos já aplicados |

**Constraints / gatilhos (defesa em profundidade):**

| Name | Type | Definition | Purpose |
|------|------|------------|---------|
| `ck` de domínio | validação no gatilho | `outcome` só `approved`/`declined`; `applied_result` só `confirmed`/`declined`/`discarded` (aplicados por `RAISE(ABORT)` pois `ALTER ADD COLUMN` limita `CHECK`) | domínio fechado |
| `trg_payments_aplicado_uma_vez` | `BEFORE UPDATE OF applied_at, applied_result` | aborta (`pagamento_ja_aplicado`) se `OLD.applied_at IS NOT NULL` e algum dos dois campos muda | INV-8: aplicada uma única vez, até contra script |
| `trg_payments_agendamento_imutavel` | `BEFORE UPDATE OF due_at, outcome` | aborta (`pagamento_agendamento_imutavel`) se `OLD.due_at IS NOT NULL` e `due_at` ou `outcome` mudam | o horário previsto sobrevive a reinício sem ser re-sorteado |

**Migration (`0005_gateway.sql`, descrição, sem código completo):** quatro `ALTER TABLE payments ADD COLUMN` (todas nulas, sem default), `CREATE INDEX ix_payments_a_aplicar ON payments (due_at) WHERE applied_at IS NULL` e os dois gatilhos acima; um terceiro gatilho `BEFORE UPDATE OF outcome, applied_result` valida o domínio dos valores. Banco da F04 com pagamentos existentes migra sem perda; linhas antigas são agendadas pelo worker (A2).

**Cross-Database Notes:** SQLite apenas (padrão do produto). Datas como texto ISO UTC com milissegundos para comparação lexicográfica.

## 7. Testing Strategy

O implementador roda estes testes com Vitest (`npm run gates`); o avaliador independente roda o `contract.md` (caixa-preta) e **não** depende desta suíte. Atrasos reais de 30 s não entram na suíte do implementador: os testes usam relógio injetado (`agora`), `rng` injetado e, quando sobem o servidor de verdade, `NODE_ENV=test` com `GATEWAY_DELAY_SCALE` pequeno.

**Test File Structure:**

| Test File | Test Type | Target | Coverage Goal |
|-----------|-----------|--------|---------------|
| `tests/payments/gateway/outcomes.test.ts` | Unit | tabela e sorteio | 100% das linhas da tabela 5.1 |
| `tests/payments/gateway/migration.test.ts` | Integration (SQLite) | `0005_gateway.sql` | colunas, índice, gatilhos |
| `tests/payments/gateway/schedule.test.ts` | Integration (SQLite) | `agendarPagamentos` | efeito único e a partir de `created_at` |
| `tests/payments/gateway/apply.test.ts` | Integration (SQLite) | `aplicarPagamento` | R08, descarte, aplicação única |
| `tests/payments/gateway/worker.test.ts` | Integration (SQLite) | `executarCiclo`, `iniciarWorker` | vencidos, falha isolada, reinício |
| `tests/payments/gateway/concurrency.test.ts` | Integration (2 conexões, 2 processos) | disputa pelo mesmo pagamento | efeito único |
| `tests/payments/gateway/server.test.ts` | End-to-end local (processo) | `src/server.ts` com worker | compra resolvida sem tocar no código |

**`outcomes.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `tabela_por_final` | `0001..0004` e finais `0000`, `0005`, `9999` | resultado e banda exatos da tabela 5.1 |
| `sorteio_dentro_das_bandas` | `rng` = 0, 0.5, 0.999999 | curta em [2000, 4500]; longa em [30500, 39500]; extremos alcançados |
| `escala_so_quando_informada` | `escala` 0.01 e ausente | com escala 1 os limites do brief; com 0.01 o atraso é 1/100 |
| `config_ignora_escala_fora_de_test` | `loadConfig({ GATEWAY_DELAY_SCALE: '0.01' })` sem `NODE_ENV=test` | `gatewayDelayScale` = 1 |

**`migration.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `colunas_novas_existem` | `PRAGMA table_info(payments)` | `due_at`, `outcome`, `applied_at`, `applied_result` existem e aceitam nulo |
| `pagamentos_de_f04_migram_sem_perda` | banco com `0001-0004` e um pagamento, depois `migrate` | linha intacta, colunas novas nulas |
| `aplicado_so_uma_vez` | `UPDATE applied_at` de aplicado | falha com `pagamento_ja_aplicado`; reescrever `applied_result` também |
| `agendamento_imutavel` | `UPDATE due_at`/`outcome` de agendado | falha com `pagamento_agendamento_imutavel`; agendar nulo é permitido |
| `dominio_fechado` | `outcome='x'`, `applied_result='y'` | falham |

**`schedule.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `agenda_por_final_do_cartao` | 5 compras (`0001..0004`, `0009`) via `comprar` | `outcome` e banda conforme 5.1 |
| `due_at_parte_de_created_at` | `created_at` 60 s atrás | `due_at - created_at` na banda (não relativo ao agora) |
| `nao_sorteia_de_novo` | duas varreduras seguidas | `due_at` e `outcome` idênticos |
| `ignora_aplicados` | pagamento com `applied_at` | permanece intacto |
| `pendente_herdado_sem_f06` | linha criada sem colunas novas | agendada na primeira varredura |

**`apply.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `aprovado_confirma` | `0001` vencido | status `confirmed`; `applied_result='confirmed'`; vagas ocupadas inalteradas |
| `recusado_libera_vaga` | `0002` vencido em evento lotação 1 | status `declined`; `vagasOcupadas` 0; nova compra `criado` |
| `nao_vencido_nao_aplica` | agora antes de `due_at` | `nao_vencido`; status `pending`; `applied_at` nulo |
| `tardia_cancelado_descarta` | ingresso `cancelled` antes da aplicação | `descartado`; status segue `cancelled`; `applied_result='discarded'` |
| `tardia_estornado_descarta` | ingresso `confirmed->refunded` antes | `descartado`; status segue `refunded` |
| `tardia_para_aprovado_e_recusado` | as duas saídas previstas para ingresso `cancelled` | nenhuma altera o status |
| `aplica_uma_vez` | `aplicarPagamento` duas vezes | segunda devolve `ja_aplicado`; sem escrita |
| `falha_desfaz_tudo` | gatilho de teste que aborta o `UPDATE payments` | exceção; status do ingresso continua `pending`; `applied_at` nulo |
| `ingresso_inexistente_descarta` | pagamento sem ingresso (FK desligada no teste) | `descartado` sem lançar |

**`worker.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `ciclo_aplica_so_vencidos` | 3 pagamentos, relógio avançando | cada um aplicado só depois do seu `due_at` |
| `falha_em_um_nao_bloqueia_os_demais` | gatilho que aborta o ingresso A | B aplicado; A segue `pending`; `falhas` 1; removido o gatilho, A aplicado no ciclo seguinte |
| `reinicio_retoma_pendentes` | worker novo sobre o mesmo arquivo de banco | pendentes agendados antes ainda aplicados no `due_at` original |
| `queda_cobre_o_vencimento` | `due_at` no passado ao iniciar | aplicado no ciclo imediato |
| `sem_reentrada` | ciclo longo simulado | segundo disparo enquanto roda é ignorado |
| `parar_encerra_o_laco` | `parar()` | nenhum ciclo depois |
| `intervalo_padrao_250ms` | timers falsos | ciclo a cada 250 ms |
| `sem_cartao_em_log` | log capturado numa falha | nenhuma sequência de 16 dígitos |

**`concurrency.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `duas_conexoes_mesmo_pagamento` | 50 pagamentos vencidos, 2 conexões alternando ciclos | cada ingresso com transição única; `applied_at` uma vez; contagens por status batem |
| `dois_processos_workers` | 2 processos filhos com o mesmo arquivo, 50 vencidos | exatamente 50 aplicações no total, nenhuma falha |
| `disputa_com_cancelamento` | `cancelled` (simulando F11) e aplicação em paralelo, 100 repetições | resultado final sempre `cancelled` ou `confirmed`, nunca `cancelled` revertido; se `cancelled` venceu, `applied_result='discarded'` |

**`server.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `servidor_resolve_compra_sozinho` | sobe `src/server.ts` com `NODE_ENV=test`, escala 0.01, banco temporário; compra `0001` e `0002` por `comprar` em outra conexão | `confirmed` e `declined` dentro de 2 s |
| `servidor_reiniciado_retoma` | compra `0003`, mata o processo, sobe outro, espera | resolvido sem perda |
| `sem_escala_em_producao` | sobe sem `NODE_ENV=test` com `GATEWAY_DELAY_SCALE=0.01`; compra `0001` | continua `pending` por pelo menos 2 s |

### Testes de aceitação caixa-preta (avaliador)

Especificados em termos de HTTP/UI/linha de comando e texto visível; detalhados em `contract.md`. Resumo (todos usam compra pela sonda de F04 ou, se integradas, F07/F08):

| Rule / criterion | Black-box test (nome) |
|------------------|-----------------------|
| `[R08]` `0001` | `cartao_0001_confirma_entre_2_e_5s` |
| `[R08]` `0002` e final não listado | `cartao_0002_e_outros_recusam_e_liberam_vaga` |
| `[R08]` `0004` | `cartao_0004_pending_aos_30s_declined_aos_45s` |
| `[R08]` `0003` | `cartao_0003_pending_aos_30s_confirmed_aos_45s` |
| `[R05]` pendente ocupa vaga | `pendente_ocupa_vaga_ate_a_resposta` |
| restart | `reinicio_com_resposta_em_voo` (graceful e `kill -9`) |
| aplicação única | `resposta_aplicada_uma_so_vez` |
| `[R11]`/`[F06->F11]`/`[INV-2]` | `resposta_tardia_nao_altera_cancelado_nem_estornado` |
| `[INV-8]` | `reinicio_e_queda_nao_perdem_respostas` |

## 8. Traceability and Invariants

### 8.1 Rule coverage

| Rule / Invariant | Satisfied by | Black-box test (HTTP/UI/CLI) |
|------------------|--------------|------------------------------|
| `[R08]` aprovado vira `confirmed`; recusado vira `declined` e libera a vaga | `aplicarPagamento` (A6) + tabela 5.1 | `cartao_0001_confirma_entre_2_e_5s`, `cartao_0002_e_outros_recusam_e_liberam_vaga`, `cartao_0003_pending_aos_30s_confirmed_aos_45s`, `cartao_0004_pending_aos_30s_declined_aos_45s` |
| `[R05]` pendente ocupa vaga até a resposta; recusa libera | F06 só muda o status; `vagasOcupadas` de F04 faz a conta (consumida, não recalculada) | `pendente_ocupa_vaga_ate_a_resposta`, `cartao_0004_...` (vaga volta) |
| `[R11]` resposta tardia não muda o ingresso cancelado ou estornado | descarte por `status_divergente` (A7) | `resposta_tardia_nao_altera_cancelado_nem_estornado` |
| `[R06]` (efeito) compra responde sem esperar o gateway | F04 responde antes; o worker age depois | `cartao_0003_pending_aos_30s_confirmed_aos_45s` (status `pending` logo após a compra) |
| `[INV-8]` | colunas persistidas + aplicação transacional única + retomada | `reinicio_e_queda_nao_perdem_respostas`, `resposta_aplicada_uma_so_vez` |

### 8.2 Owned invariants

**INV-8: resposta do gateway persistida com horário de vencimento, aplicada uma única vez e sobrevivente a reinício.**
- **Dono (módulo):** `src/payments/gateway/` (`apply.ts` é o único lugar que escreve `applied_at`; `repository.ts` é o único que escreve `due_at`/`outcome`).
- **Contrato público:** Seção 5 (funções e colunas observáveis); F11 depende da regra "resposta para ingresso fora de `pending` não altera nada" e F07/F08 do efeito no status.
- **Mecanismo:**
  1. *Persistida com vencimento:* `due_at` e `outcome` vão para o SQLite, contados desde `created_at`; reiniciar o processo não perde nem re-sorteia (`due_at` imutável por gatilho, `UPDATE ... WHERE due_at IS NULL`).
  2. *Aplicada uma única vez:* a aplicação roda numa transação `BEGIN IMMEDIATE` que relê `applied_at`, chama a transição condicional de F04 e grava `applied_at` com `WHERE applied_at IS NULL`; os dois efeitos commitam juntos. Dois ciclos ou dois processos serializam no bloqueio de escrita; o segundo vê `applied_at` preenchido. O gatilho de escrita única barra reescrita por fora.
  3. *Sobrevive a reinício:* nada é mantido em memória além do timer; ao subir, o primeiro ciclo roda de imediato e aplica o que venceu durante a queda.
  4. *Resposta tardia:* a transição `pending -> alvo` é condicional ao status atual (INV-2 de F04); se F11 já transicionou o ingresso para `cancelled` ou `refunded`, a transição não tem efeito e a resposta é marcada `discarded`.

### 8.3 Consumed invariants

| Invariante | Dono | Contrato chamado | Declaração |
|------------|------|------------------|------------|
| INV-2 transições de status | F04 | `transicionarIngresso(db, id, de, para)` com `pending->confirmed` e `pending->declined` (`src/tickets/transitions.ts`) | F06 **não** escreve `UPDATE tickets SET status` em lugar algum e **não recalcula** quais transições são permitidas nem quem está "cancelado": só interpreta o `ok: false` de F04 como descarte |
| INV-1 vagas | F04 | efeito de `declined` em `vagasOcupadas`/`vagasDisponiveis` | F06 **não conta vagas**; recusar apenas muda o status e a leitura de F04 libera a vaga |
| INV-5 evento vendável | F03 | n/a (a venda já foi decidida por F04 na compra) | F06 não consulta o evento |
| F01 modo do gateway | F01 | `loadConfig().gatewayMode`, `gatewayDelayScale` | F06 não cria variáveis de modo novas |

### 8.4 Interaction scenarios

| Cenário (PRD) | Resultado observável esperado |
|---------------|-------------------------------|
| `[F04->F06]` compra `0001` e `0002` | `0001`: `pending` e depois `confirmed` em até 5 s; `0002`: `declined` e a vaga volta (`ocupadas` cai em 1, nova compra aceita) |
| `[F06->F11]` cancelar com ingresso pendente de `0003` | aos 30 a 40 s a resposta é descartada: o ingresso continua `cancelled` (`applied_result='discarded'`), sem erro visível |
| `[INV-1]` lotação 2 com 2 pendentes | reduzir para 1 é rejeitado (F04); quando a recusa do gateway cai, `ocupadas` diminui e nova compra é aceita |
| `[INV-2]` resposta tardia depois do cancelamento | status `cancelled`, não conta como confirmado nem na receita; o check-in responde `Evento cancelado` (F09/F10 leem o status final) |
| `[INV-8]` `0003` com reinício antes dos 30 s | `pending` até o horário previsto e depois `confirmed`, sem perda |
| Confirmado pelo worker depois de F11 estornar | impossível por construção: `confirmed` só vem de `pending`; um ingresso já `refunded` ou `cancelled` não aceita a transição |
| Chegada do `confirmed` depois de mudança de preço | o preço pago (INV-3) já está gravado no ingresso; a confirmação não regrava nada (F06 não escreve preço) |
