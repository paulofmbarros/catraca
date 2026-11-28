# Spec: F04 Núcleo de Ingressos

Complexidade: **medium** (1 migração com 2 tabelas, 5 gatilhos em `tickets` e 1 em `events`; 7 arquivos novos de código de domínio; sem rotas HTTP; 3 invariantes próprias com garantia sob concorrência; contrato consumido por 8 features). Feature de domínio, Wave 4, sequencial (F05 a F11 dependem dela).

## 1. Technical Overview

**What:** o domínio de ingressos, sem tela e sem rota. Entrega, em um módulo novo `src/tickets/`: (1) o cálculo único de vagas (R05) e a alteração de lotação com a checagem R03 sob o mesmo bloqueio da reserva; (2) a compra `comprar`, que valida o corpo, confere `eventoVendavel` e as vagas, grava o ingresso `pending` com o preço vigente e o registro de pagamento pendente numa só transação `BEGIN IMMEDIATE` (R06, R07, R09); (3) o registro de ingresso com código único de 8 caracteres; (4) o ponto único de mudança de status, `transicionarIngresso`, e o de check-in, `marcarCheckIn`, ambos condicionais ao estado atual (INV-2); (5) as consultas que F07 a F11 consomem. Também entrega uma **sonda** de linha de comando (`npm run probe`) que exercita essas funções contra o banco real, porque a feature não tem superfície HTTP e o avaliador precisa de caixa-preta (ver A1).

**Why:** vitrine (F07), API (F08), painel (F10), edição (F05), check-in (F09), worker (F06) e cancelamento (F11) leem e escrevem o mesmo conjunto de ingressos. Se cada uma contar vagas, trocar status ou gravar preço por conta própria, a lotação estoura sob compras simultâneas, uma resposta tardia do gateway ressuscita ingresso cancelado e o painel deixa de bater com o que foi cobrado. Um único dono por regra (INV-1, INV-2, INV-3), com o mecanismo de concorrência dentro do próprio dono, elimina essas divergências.

**Scope:**

Included (escopo completo; o PRD não divide F04 em Core e Full):
- Migração `0004_tickets.sql`: tabelas `tickets` e `payments`, índices, checagens de domínio, gatilhos de defesa em profundidade e um gatilho em `events` que impede a lotação de ficar abaixo das vagas ocupadas.
- `STATUS_INGRESSO`, rótulos em português, conjunto de status que ocupam vaga e tabela de transições permitidas (R05, INV-2).
- `vagasOcupadas`, `vagasDisponiveis` (zero em evento cancelado) e `alterarLotacao` (R03, R05, INV-1).
- `comprar` com resultado `criado`, `invalid_request`, `event_not_available` ou `sold_out`, na ordem de validação do brief (R06, R07, R09, INV-1, INV-3).
- Geração de id `tkt_...` e de código `A-Z0-9` de 8 caracteres com nova tentativa em colisão (R09).
- `transicionarIngresso` e `marcarCheckIn` (INV-2).
- Consultas: ingresso por id, por código dentro do evento, ingressos de um participante, ingressos de um evento, contagem por status.
- Registro de pagamento pendente (ingresso, final do cartão, criado em) para o worker de F06.
- Sonda `src/tickets/probe.ts` e script `npm run probe`: único canal caixa-preta da F04 (A1).
- README (Decisões: como R07 foi garantida) e `AGENTS.md` (contrato do módulo de ingressos).

Excluded (outras features): rotas HTTP e telas da vitrine (F07) e da API (F08); aplicação das respostas do gateway, `dueAt` e worker (F06); mensagens e tela de check-in (F09); definição dos números do painel (F10, INV-4); cancelamento do evento e estorno em lote (F11, que **chama** `transicionarIngresso`); edição de campos do evento e formulário de lotação (F05, que **chama** `alterarLotacao`).

**Consumes:**
- F03: tipo `Evento` e `EVENTO_COLUNAS`/`eventoDeLinha` (`src/events/model.ts`); `STATUS_EVENTO`; `eventoVendavel(evento)` (`src/events/vendavel.ts`, INV-5, única definição de "à venda"); `buscarEventoPorId(db, id)` (`src/events/repository.ts`, qualquer status, nunca decide acesso); tabela `events` (migração `0003`, colunas `id`, `capacity`, `price_cents`, `status`, `cancelled_at`).
- F01: `openDb` (`journal_mode=WAL`, `busy_timeout=5000`, `foreign_keys=ON`), runner de migrações, `Db`, `loadConfig` (caminho do banco para a sonda).
- F02: `normalizeEmail` (`src/identity/users.ts`) para normalizar o e-mail do comprador; ids de usuário (`users.id`) para `participant_id`. F04 não usa guardas: não tem rota.

**Provides:** ver Seção 5 (contrato interno do módulo `src/tickets`) e Seção 8 (INV-1, INV-2, INV-3).

### Assumptions e Decisions (auto-aceitas em modo batch; revisar e corrigir se necessário)

Escopo: **full scope, sem divisão Core/Full** no PRD para F04 (política Auto-Accept, linha "Scope").

| # | Decisão (o PRD não fixa ou deixa em aberto) | Origem / linha da política |
|---|---------------------------------------------|----------------------------|
| A1 | **Como o avaliador exercita um domínio sem tela nem rota.** F04 entrega a sonda `npm run probe -- <subcomando> ...` (arquivo `src/tickets/probe.ts`, executado com `tsx`, igual à seed). Ela abre o banco de `loadConfig()` (`DB_PATH`, padrão `data/catraca.db`), chama as funções reais do domínio e imprime **uma linha de JSON** no stdout (formato fixo, Seção 5.8). As rajadas simultâneas usam **processos do sistema operacional separados** (uma conexão SQLite por processo, largada sincronizada), que é o cenário em que `BEGIN IMMEDIATE` e o bloqueio de escrita do SQLite realmente importam. Eventos são criados e publicados pela interface de F03 (HTTP); estados que ainda não têm dono (gateway, cancelamento) são simulados por `UPDATE` direto no banco, como a F03 já fez (precedente: contrato de F03, C17 e C18). **Nenhuma rota HTTP é adicionada.** Quando F07 e F08 existirem, o integration-gate repete os itens de concorrência por HTTP (passo 15 do fluxo do avaliador). | partial PRD spec; decisão exigida pelo orquestrador; ver também A2 |
| A2 | Alternativas descartadas para a superfície caixa-preta: (a) rota HTTP de teste em `/api/partner/*` ou `/internal/*`: conflitaria com F08 na Wave 5 e deixaria uma rota de compra sem guarda de produto no código final; (b) só testes Vitest: o avaliador não pode ler código nem a suíte do implementador. A sonda não é montada pelo servidor (`up` nunca a executa) e só opera com acesso ao arquivo do banco, o mesmo nível de acesso que o contrato de F03 já exige (`db`/`dbx`). | boa prática |
| A3 | Identificadores TypeScript em **ASCII sem acento**, como em F03 (A1): `vagasDisponiveis`, `alterarLotacao`, `transicionarIngresso`, `marcarCheckIn`. O PRD escreve `vagasDisponíveis`/`alterarLotação`; as specs de F05 a F11 devem citar os nomes ASCII. | padrão do código F02/F03 |
| A4 | **`comprar` recebe o id do evento, não o registro.** O PRD escreve `comprar(evento, comprador, cartão, canal)`, mas a atomicidade (R07, INV-5) exige reler o evento (status, lotação, preço) **dentro** da transação, e F08 precisa distinguir evento inexistente de rascunho (ambos `event_not_available`, mas inexistente não tem registro). Assinatura adotada: `comprar(db, eventoId, comprador, cartao, canal, opcoes?)`. Quem já tem o registro passa `evento.id`. | PRD ambíguo; correção de segurança |
| A5 | Funções de F04 recebem `db` como primeiro argumento (padrão de `src/events/repository.ts`). `vagasOcupadas(db, eventoId)`; `vagasDisponiveis(db, evento)` recebe o **registro** (`id`, `capacity`, `status`) já carregado pelo chamador; `alterarLotacao(db, eventoId, novaLotacao)`. Fora de `comprar` e `alterarLotacao`, o valor de `vagasDisponiveis` é uma leitura informativa que pode ficar defasada; só a reserva dentro da transação é autoritativa. | padrão do código |
| A6 | Valores no banco e na API: status `pending`, `confirmed`, `declined`, `cancelled`, `refunded` (brief); canal `vitrine` ou `api`; ids de ingresso `tkt_` + 8 caracteres `[a-z0-9]` aleatórios (criptográficos), nova tentativa em colisão (a mesma estratégia de `gerarIdEvento`); o brief mostra `tkt_51xq` (4 caracteres) mas só exige string. | partial PRD spec |
| A7 | **Validação do corpo (`invalid_request`):** `cartao` é string que casa exatamente `^\d{16}$` (sem normalização: espaços, hífens, letras e 15 ou 17 dígitos são inválidos; F07 e F08 repassam o valor recebido, cada uma com a sua mensagem). `comprador.email` é string; após `normalizeEmail` (trim e minúsculas) deve ter até 254 caracteres e casar o mesmo formato usado no cadastro de F02 (`^[^\s@]+@[^\s@]+\.[^\s@]+$`); a expressão é repetida em F04 (a de F02 não é exportada e F02 não é alterada), e um teste garante que as duas concordam nos casos de F02. Tipos errados (número, nulo, ausente) também são `invalid_request`. O resultado traz `campos`: lista com `email` e/ou `cartao`, nesta ordem, para F07 escolher a mensagem. Validar não toca no banco. | partial PRD spec |
| A8 | E-mail do comprador é gravado normalizado (minúsculas, sem espaços laterais). Para canal `vitrine` o e-mail é o do participante logado (F07 o passa); para `api`, o do corpo. | partial PRD spec |
| A9 | `comprador.participanteId` só é usado no canal `vitrine` e é obrigatório nele (ausência é erro de programação: lança `Error`, nada é gravado). No canal `api` é **ignorado** e `participant_id` fica nulo, imposto também por `CHECK` no banco ("compras pela API não ficam vinculadas a contas de participante"). | PRD + boa prática |
| A10 | Código do ingresso: 8 caracteres de `A-Z0-9`, sorteados com `crypto.randomBytes` sem viés de módulo (rejeita bytes >= 252, como o id de evento). Restrição `UNIQUE` **global** no banco (único entre todos os ingressos, não só no evento). Colisão: a tentativa de `INSERT` que viola o `UNIQUE` é refeita com novo código, até 5 tentativas na mesma transação (uma violação de restrição aborta só a instrução, não a transação, no SQLite); esgotadas, lança `Error` com a mensagem `nao_foi_possivel_gerar_codigo_unico`, a transação desfaz tudo e nenhum ingresso nem vaga ficam para trás. O alfabeto inclui caracteres parecidos (`0/O`, `1/I`) porque o PRD fixa `A-Z0-9`. | PRD (5 tentativas) + partial PRD spec |
| A11 | Qualquer exceção lançada por `comprar` (falha de gravação, `SQLITE_BUSY` esgotado, colisões esgotadas) significa "erro interno, nada foi criado". F07 e F08 respondem `500`; não há resultado de domínio para isso. | PRD Error Handling |
| A12 | `vagasDisponiveis`: evento `cancelled` = 0; qualquer outro status = `max(0, capacity − ocupadas)` (rascunho incluído: o PRD só exige o zero do cancelado). Ocupadas = ingressos `pending` + `confirmed` (R05), definido uma única vez por `STATUS_OCUPAM_VAGA`. Cancelar não transiciona ingressos por si (F11 o faz): até F11 transicioná-los, `vagasOcupadas` de um evento cancelado continua contando-os, mas `vagasDisponiveis` já devolve 0. | PRD R05 |
| A13 | `alterarLotacao` roda em `BEGIN IMMEDIATE`: relê o evento, recusa evento inexistente (`nao_encontrado`), cancelado (`evento_cancelado`, defesa em profundidade: F05 já recusa antes), lotação que não seja inteiro >= 1 (`lotacao_invalida`) e lotação menor que as ocupadas (`abaixo_das_ocupadas`, devolvendo `ocupadas` para a mensagem `A lotação não pode ser menor que as vagas ocupadas (<n>)` de F05); senão grava a nova lotação com `UPDATE` condicional (`WHERE id = ? AND status <> 'cancelled'`). Aumentar e manter igual são aceitos. Só altera `capacity`: nenhum outro campo do evento. | PRD R03 |
| A14 | Transições permitidas (única fonte, usada pela função e espelhada nos gatilhos): `pending→confirmed`, `pending→declined`, `pending→cancelled`, `confirmed→refunded`. `transicionarIngresso(db, ingressoId, de, para)` devolve `{ ok: true }` ou `{ ok: false, motivo }` com `motivo` = `transicao_invalida` (o par não está na tabela; nada é lido nem gravado), `nao_encontrado` ou `status_divergente` (o par é permitido mas o status atual não é `de`; devolve `statusAtual`). Uma única instrução `UPDATE ... WHERE id = ? AND status = <de>`; sem ler antes de escrever. A função **não abre transação própria**, para F11 poder chamá-la várias vezes dentro da transação de cancelamento. | PRD INV-2 |
| A15 | `marcarCheckIn(db, ingressoId)` devolve `true` só quando **esta chamada** marcou: `UPDATE ... SET checked_in = 1 WHERE id = ? AND status = 'confirmed' AND checked_in = 0`. `false` cobre inexistente, não confirmado e já usado; F09 decide a mensagem (INV-7) lendo o ingresso antes e usa o `false` da disputa como `Ingresso já utilizado`. O check-in não altera o status e é irreversível (gatilho). Um ingresso que passou pelo check-in e depois vira `refunded` mantém `checked_in = 1` (o painel de F10 conta Check-ins só entre `confirmed`). | PRD INV-2/INV-4 |
| A16 | Registro de pagamento: tabela `payments` (`ticket_id` PK, `card_last4`, `created_at`), uma linha por ingresso, criada na mesma transação da compra. F06 a **estende** na sua própria migração (`dueAt`, resultado previsto, aplicado em) com `ALTER TABLE ... ADD COLUMN`; F04 não define o atraso nem o resultado, que são do gateway. O número completo do cartão nunca é gravado (nem no banco, nem em log, nem na sonda): só os 4 últimos dígitos. | PRD F04/F06 |
| A17 | Preço pago: `events.price_cents` lido **dentro** da transação da reserva e gravado em `tickets.price_paid_cents`; a coluna é imutável por gatilho (INV-3), então confirmar depois de uma mudança de preço não regrava nada. | PRD INV-3 |
| A18 | Gatilhos de defesa em profundidade (além da lógica em TypeScript, para que nem script, nem feature com defeito quebrem as regras): ingresso nasce `pending` e `checked_in = 0`; inserção que excederia a lotação aborta (`lotacao_excedida`); só as 4 transições de A14; `checked_in` só vai de 0 para 1 e só em `confirmed`; colunas imutáveis depois de criadas; lotação do evento não pode ser reduzida abaixo das ocupadas. O SQL dos gatilhos repete a lista `pending, confirmed` e as 4 transições; testes garantem que função e gatilhos concordam para toda combinação. | boa prática |
| A19 | Consultas: `buscarIngressoPorId`; `buscarIngressoPorCodigo(db, eventoId, codigo)` (igualdade exata no evento informado; normalizar espaços e caixa é de F09); `listarIngressosDoParticipante(db, participanteId)` do mais recente ao mais antigo (`created_at` decrescente, depois `rowid` decrescente), só canal `vitrine`; `listarIngressosDoEvento(db, eventoId)` mais antigos primeiro; `contarIngressosPorStatus(db, eventoId)` com as 5 chaves sempre presentes. F04 **não** define os números do painel (INV-4 é de F10): entrega os dados brutos. | partial PRD spec |
| A20 | Migração única `0004_tickets.sql` (um arquivo por mudança de esquema, regra do `AGENTS.md`); a migração `0003` não é editada, o gatilho novo em `events` mora na `0004`. | AGENTS.md |
| A21 | Sem novas dependências. A sonda usa `child_process` do Node e `tsx` (já instalado). `package.json` ganha só o script `probe`. | PRD / boa prática |
| A22 | O PRD cita "30 compras simultâneas pela API" como critério de F04, mas a rota é de F08. Para F04, o critério vale no domínio (sonda, 30 processos) e a forma HTTP fica **coberta por F08 e pelo integration-gate**; o contrato marca cada trecho assim. O mesmo vale para "Receita do painel" (F10) e para "cancelar enquanto compras chegam" com cancelamento real (F11): F04 prova a parte que depende só dela, com cancelamento simulado por `UPDATE` direto. | PRD Cross-Feature |
| A23 | Ordem de validação de `comprar` (brief e PRD): (1) corpo, sem tocar no banco; (2) evento: inexistente ou `!eventoVendavel` é `event_not_available`; (3) vaga: `sold_out`. Corolários: corpo inválido vence evento inexistente; evento cancelado e lotado responde `event_not_available`, não `sold_out`; evento lotado com corpo inválido responde `invalid_request`. | brief / PRD |

## 2. Architecture Impact

Componentes afetados: novo módulo `src/tickets/*`, nova migração `src/db/migrations/0004_tickets.sql`, script `probe` em `package.json`, `README.md` (Decisões) e `AGENTS.md` (contrato do módulo). Nenhum arquivo de F01, F02 ou F03 é alterado (`src/routes/index.ts` não muda: F04 não registra rota).

```mermaid
graph TD
    F07["F07 vitrine"] --> Buy["src/tickets/purchase.ts comprar"]
    F08["F08 API de parceiros"] --> Buy
    F05["F05 edição"] --> Seats["src/tickets/seats.ts"]
    F06["F06 worker"] --> Trans["src/tickets/transitions.ts"]
    F09["F09 check-in"] --> Trans
    F11["F11 cancelamento"] --> Trans
    F10["F10 painel"] --> Repo["src/tickets/repository.ts"]
    Buy --> Seats
    Buy --> Code["src/tickets/code.ts"]
    Buy --> Vend["src/events/vendavel.ts eventoVendavel (F03, INV-5)"]
    Buy --> EvRepo["src/events/repository.ts buscarEventoPorId (F03)"]
    Seats --> Model["src/tickets/model.ts"]
    Trans --> Model
    Repo --> Model
    Buy --> DB[(SQLite: tickets, payments, events)]
    Seats --> DB
    Trans --> DB
    Repo --> DB
    Probe["src/tickets/probe.ts (sonda)"] --> Buy
    Probe --> Seats
    Probe --> Trans
    Probe --> Repo
    Evaluator["Avaliador caixa-preta"] --> Probe
    Evaluator -. HTTP de F03 e SQL leitura .-> DB
```

Fluxo de uma compra: `comprar` valida o corpo (sem banco) → abre `BEGIN IMMEDIATE` → relê o evento por `buscarEventoPorId` e aplica `eventoVendavel` → conta ocupadas com a função única de `seats.ts` → compara com a lotação → insere o ingresso (preço lido do evento relido, id e código novos) → insere o pagamento pendente (só o final do cartão) → `COMMIT`. Qualquer falha antes do `COMMIT` desfaz tudo. O bloco transacional é **inteiramente síncrono** (sem `await`), para não abrir janela entre a contagem e a inserção.

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Reserva atômica (INV-1) | Uma transação `BEGIN IMMEDIATE` que relê o evento, conta ocupadas e insere o ingresso; o bloqueio de escrita do SQLite é tomado no início, antes de contar | Transação comum (deferred): ler, contar e depois tentar escrever; contador de vagas armazenado e decrementado | `IMMEDIATE` serializa compradores entre conexões e processos (os que esperam aguardam até `busy_timeout`); evita o cenário em que dois leitores contam a mesma vaga livre e só um consegue promover para escrita. Custo: compras seriais (aceitável: milissegundos por compra). Contador armazenado foi descartado: duas fontes da verdade |
| Defesa no banco | Gatilhos: nasce pendente, lotação excedida, transições, check-in só de 0 para 1 em confirmado, colunas imutáveis, lotação mínima | Só validação em TypeScript | Nem um script ou feature com defeito estoura a lotação ou reabre ingresso terminal; custo: o SQL repete 2 listas (ocupam vaga, transições), vigiadas por testes de concordância |
| Mudança de status (INV-2) | `UPDATE ... WHERE id = ? AND status = <de>` de uma instrução, com tabela de pares permitidos checada antes; gatilho como rede | Ler o status e depois atualizar | De N chamadas concorrentes sobre o mesmo ingresso exatamente uma vence; resposta tardia do gateway para ingresso `cancelled` vira `status_divergente`. Custo: o motivo de recusa vem de reler após o `UPDATE` sem efeito |
| Preço pago (INV-3) | Lido do evento relido na própria transação e gravado no ingresso; coluna imutável | Gravar só o id do evento e calcular a receita com o preço atual | Mudar o preço nunca reescreve ingressos; custo: uma coluna a mais |
| Código do ingresso | Aleatório criptográfico de 8 caracteres, `UNIQUE` global, nova tentativa em colisão (até 5) | Código sequencial ou derivado do id | Não enumerável; custo: colisão rara tratada por nova tentativa |
| Superfície caixa-preta | Sonda de linha de comando com rajadas em processos separados (A1, A2) | Rota HTTP de teste; só testes unitários | Prova a concorrência real entre conexões sem tocar no contrato HTTP de F08; custo: o avaliador usa um comando documentado em vez de HTTP (o integration-gate repete por HTTP) |
| Quem conta vagas | Uma função (`vagasOcupadas`), chamada por `comprar`, `alterarLotacao` e `vagasDisponiveis`; os gatilhos espelham a mesma lista | Cada consumidor com a própria consulta | Uma só definição de R05 para mudar e testar; custo: F07, F08, F10 precisam chamar a função em vez de montar SQL |

## 4. Component Overview

**Backend / domínio:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/tickets/model.ts` | New | Tipos e constantes | `STATUS_INGRESSO`, `rotuloStatusIngresso`, `STATUS_OCUPAM_VAGA`, `TRANSICOES_PERMITIDAS`, tipo `Ingresso`, `CANAIS`, mapeamento linha do banco para `Ingresso` |
| `src/tickets/code.ts` | New | Identificadores | `gerarCodigoIngresso` (8 caracteres `A-Z0-9`), `gerarIdIngresso` (`tkt_` + 8 `[a-z0-9]`), ambos sem viés de módulo e injetáveis em `comprar` |
| `src/tickets/seats.ts` | New | Dono de INV-1 (vagas) | `vagasOcupadas`, `vagasDisponiveis`, `alterarLotacao` em `BEGIN IMMEDIATE`; única consulta que conta ocupadas |
| `src/tickets/purchase.ts` | New | Compra | Validação do corpo, transação de reserva, inserção do ingresso e do pagamento, retentativa de colisão, resultado tipado |
| `src/tickets/transitions.ts` | New | Dono de INV-2 | `transicionarIngresso`, `marcarCheckIn`, `transicaoPermitida(de, para)` |
| `src/tickets/repository.ts` | New | Consultas | `buscarIngressoPorId`, `buscarIngressoPorCodigo`, `listarIngressosDoParticipante`, `listarIngressosDoEvento`, `contarIngressosPorStatus`, `buscarPagamentoDoIngresso` |
| `src/tickets/probe.ts` | New | Sonda caixa-preta (A1) | Subcomandos da Seção 5.8, rajadas em processos separados, saída JSON de uma linha, nunca imprime número de cartão |
| `package.json` | Modified | Script | Uma linha: `"probe": "tsx src/tickets/probe.ts"` |
| `README.md` | Modified | Decisões | Preenche "Como R07 foi garantida sob concorrência" e cita a sonda e o contrato do módulo |
| `AGENTS.md` | Modified | Contrato do módulo | Nova seção "Módulo de ingressos (F04: chame, nunca reimplemente)" com nomes e assinaturas descritas |

**Database:**

| Migration File | Tables Affected | Operation | Notes |
|----------------|-----------------|-----------|-------|
| `src/db/migrations/0004_tickets.sql` | `tickets`, `payments`, `events` | CREATE TABLE x2 + índices + 5 gatilhos em `tickets` + 1 gatilho em `events` | Esquema de ingressos e pagamentos pendentes; regras de domínio também no banco; não altera colunas existentes |

Nenhum arquivo de rota, layout ou sessão é tocado.

## 5. API Contracts

F04 **não expõe rotas HTTP** (A1, A2). Seus contratos são (5.1 a 5.7) o módulo interno que F05 a F11 importam e (5.8) a sonda de linha de comando que o avaliador usa. As tabelas descrevem assinaturas e resultados, não código.

### 5.1 Tipos e constantes (`src/tickets/model.ts`)

| Export | Conteúdo | Quem usa |
|--------|----------|----------|
| `STATUS_INGRESSO` | `pending`, `confirmed`, `declined`, `cancelled`, `refunded` (valores da API) | F06, F07, F08, F09, F10, F11 |
| `rotuloStatusIngresso(status)` | `pendente`, `confirmado`, `recusado`, `cancelado`, `estornado` | F07 (Meus ingressos), F09, F10 |
| `STATUS_OCUPAM_VAGA` | `pending` e `confirmed` (única definição de R05; os gatilhos espelham) | F04 apenas (outros chamam `vagasOcupadas`) |
| `TRANSICOES_PERMITIDAS` e `transicaoPermitida(de, para)` | as 4 transições de A14 | F04 (e leitura por F11) |
| `CANAIS` | `vitrine`, `api` | F07, F08 |
| tipo `Ingresso` | `id`, `eventId`, `code`, `status`, `checkedIn` (booleano), `pricePaidCents`, `channel`, `participantId` (ou nulo), `buyerEmail`, `createdAt` | F07 a F11 |

### 5.2 Vagas e lotação (`src/tickets/seats.ts`)

| Export | Assinatura (descrita) | Resultado |
|--------|----------------------|-----------|
| `vagasOcupadas(db, eventoId)` | `Db`, id → inteiro | ingressos `pending` + `confirmed` do evento; `0` para evento sem ingressos ou inexistente |
| `vagasDisponiveis(db, evento)` | `Db`, registro com `id`, `capacity`, `status` → inteiro | `0` se `cancelled`; senão `max(0, capacity − vagasOcupadas)` |
| `alterarLotacao(db, eventoId, novaLotacao)` | `Db`, id, inteiro → resultado | `{ ok: true, lotacao }`; ou `{ ok: false, motivo }` com `motivo` em `nao_encontrado`, `evento_cancelado`, `lotacao_invalida`, `abaixo_das_ocupadas` (este traz `ocupadas`) |

`alterarLotacao` e a reserva de `comprar` disputam o mesmo bloqueio de escrita (`BEGIN IMMEDIATE`): se a redução vence, a compra seguinte vê a lotação nova; se a compra vence, a redução vê as ocupadas novas e pode ser recusada.

### 5.3 Compra (`src/tickets/purchase.ts`)

`comprar(db, eventoId, comprador, cartao, canal, opcoes?)`.

| Argumento | Tipo | Descrição |
|-----------|------|-----------|
| `eventoId` | texto | id do evento; relido dentro da transação |
| `comprador` | objeto | `email` (texto) e `participanteId` (obrigatório em `vitrine`, ignorado em `api`) |
| `cartao` | texto | exatamente 16 dígitos; só os 4 últimos são gravados |
| `canal` | `vitrine` ou `api` | origem da venda |
| `opcoes` | opcional | geradores de id e de código e relógio, só para testes determinísticos |

**Resultado** (união discriminada por `resultado`):

| `resultado` | Campos adicionais | Quando |
|-------------|-------------------|--------|
| `criado` | `ingresso` (tipo `Ingresso`, `status` `pending`, `checkedIn` falso, `pricePaidCents` = preço do evento no instante da reserva) | compra aceita; vaga já ocupada |
| `invalid_request` | `campos` (`email` e/ou `cartao`, nesta ordem) | corpo inválido (A7); banco intocado |
| `event_not_available` | nenhum | evento inexistente, rascunho ou cancelado (`!eventoVendavel`) |
| `sold_out` | nenhum | vagas disponíveis = 0 |

Exceções (A11): falha de gravação, `SQLITE_BUSY` esgotado e 5 colisões de código lançam `Error`; nada é criado.

**Exemplo (descrição de um resultado `criado`, apenas ilustrativo):**

```json
{
  "resultado": "criado",
  "ingresso": {
    "id": "tkt_k3f9a2xq",
    "eventId": "evt_8f2k0abc",
    "code": "K7Q2M9XA",
    "status": "pending",
    "checkedIn": false,
    "pricePaidCents": 10000,
    "channel": "api",
    "participantId": null,
    "buyerEmail": "ana@example.com",
    "createdAt": "2026-12-01T12:00:00.000Z"
  }
}
```

### 5.4 Transições e check-in (`src/tickets/transitions.ts`)

| Export | Assinatura (descrita) | Resultado |
|--------|----------------------|-----------|
| `transicionarIngresso(db, ingressoId, de, para)` | `Db`, id, status, status → resultado | `{ ok: true }`; ou `{ ok: false, motivo: 'transicao_invalida' }` (par fora da tabela, sem tocar no banco); `{ ok: false, motivo: 'nao_encontrado' }`; `{ ok: false, motivo: 'status_divergente', statusAtual }` (par permitido, mas o status atual não é `de`) |
| `marcarCheckIn(db, ingressoId)` | `Db`, id → booleano | `true` só se esta chamada marcou (`confirmed` e `checkedIn` falso); `false` em qualquer outro caso |
| `transicaoPermitida(de, para)` | dois status → booleano | consulta à tabela de A14 |

Nenhuma das duas abre transação própria; podem ser chamadas dentro da transação de outra feature (F11).

### 5.5 Consultas (`src/tickets/repository.ts`)

| Export | Assinatura (descrita) | Resultado | Quem usa |
|--------|----------------------|-----------|----------|
| `buscarIngressoPorId(db, id)` | `Db`, id | `Ingresso` ou nulo | F08 (consulta), F06, F09, F11 |
| `buscarIngressoPorCodigo(db, eventoId, codigo)` | `Db`, id do evento, código exato | `Ingresso` ou nulo; código de **outro evento** não é achado | F09 |
| `listarIngressosDoParticipante(db, participanteId)` | `Db`, id do participante | lista, mais recente primeiro; só canal `vitrine` | F07 |
| `listarIngressosDoEvento(db, eventoId)` | `Db`, id | lista, mais antigo primeiro | F10, F11 |
| `contarIngressosPorStatus(db, eventoId)` | `Db`, id | objeto com as 5 chaves de status (zero quando não há) | F10, F11 |
| `buscarPagamentoDoIngresso(db, ingressoId)` | `Db`, id | `{ ticketId, cardLast4, createdAt }` ou nulo | F06 |

### 5.6 Garantias para os consumidores

- F05 chama `alterarLotacao` e nunca compara lotação com ocupadas por conta própria; a mensagem `A lotação não pode ser menor que as vagas ocupadas (<n>)` usa o `ocupadas` devolvido.
- F06 aplica respostas só com `transicionarIngresso(pending→confirmed)` ou `(pending→declined)`; `status_divergente` significa "descartar" (resposta tardia).
- F07 e F08 chamam `comprar` e mapeiam: `criado` → sucesso; `invalid_request` → `422`/`Número de cartão inválido`; `event_not_available` → `404`/`Evento indisponível`; `sold_out` → `409`/`Ingressos esgotados`; exceção → `500`.
- F09 lê com `buscarIngressoPorCodigo` e grava só com `marcarCheckIn`.
- F10 lê com `contarIngressosPorStatus`, `listarIngressosDoEvento` (preço pago e `checkedIn` por ingresso) e `vagasDisponiveis`; as definições dos seis números são de F10.
- F11 transiciona dentro da sua transação com `transicionarIngresso` e não escreve `UPDATE tickets` por conta própria.

### 5.7 Erros e códigos

F04 não tem códigos HTTP. Resultados de domínio e exceções estão em 5.3 e 5.4; mensagens para o usuário final são de F07 e F08.

### 5.8 Sonda de linha de comando (superfície caixa-preta da F04)

Invocação: `npm run -s probe -- <subcomando> <argumentos>` (a partir da raiz, com o mesmo `DB_PATH` do servidor; `-s` mantém o stdout limpo). Cada subcomando imprime **uma linha de JSON** e sai com código `0`; erro de uso ou exceção do domínio imprime `{"erro":"<codigo>","mensagem":"<texto>"}` e sai com código `1`. O número do cartão nunca aparece na saída.

| Subcomando | Argumentos | Saída em caso de sucesso |
|------------|-----------|--------------------------|
| `comprar` | `<eventoId> <email> <cartao> <canal> [participanteId]` | `{"resultado":"criado","ticketId":"tkt_...","code":"XXXXXXXX","status":"pending","ms":<n>}`; ou `{"resultado":"invalid_request","campos":[...],"ms":<n>}`; `{"resultado":"event_not_available","ms":<n>}`; `{"resultado":"sold_out","ms":<n>}`. `ms` é o tempo da chamada a `comprar` |
| `vagas` | `<eventoId>` | `{"eventId","capacity","status","ocupadas","disponiveis"}` (`disponiveis` por `vagasDisponiveis`) ou `{"erro":"nao_encontrado"}` com código 1 |
| `lotacao` | `<eventoId> <n>` | `{"ok":true,"lotacao":<n>}` ou `{"ok":false,"motivo":"...","ocupadas":<n>}` (`ocupadas` só em `abaixo_das_ocupadas`) |
| `transicionar` | `<ticketId> <de> <para>` | resultado de `transicionarIngresso` como JSON (`{"ok":true}` ou `{"ok":false,"motivo":"...","statusAtual":"..."}`) |
| `checkin` | `<ticketId>` | `{"marcado":true}` ou `{"marcado":false}` |
| `ingresso` | `<ticketId>` | campos de `Ingresso` mais `cardLast4`; ou `{"erro":"nao_encontrado"}` com código 1 |
| `por-codigo` | `<eventoId> <codigo>` | `Ingresso` como em `ingresso`, ou `{"erro":"nao_encontrado"}` com código 1 |
| `do-participante` | `<participanteId>` | lista (JSON) de ingressos, mais recente primeiro, só canal `vitrine` |
| `contar` | `<eventoId>` | `{"pending":n,"confirmed":n,"declined":n,"cancelled":n,"refunded":n}` |
| `rajada` | `<eventoId> <n> [--lotacao <m>] [--cancelar]` | dispara `n` compras em `n` **processos separados** (e-mail `carga<i>@example.com`, cartão final `0003`, canal `api`), com largada sincronizada; com `--lotacao` também um processo que chama `alterarLotacao(m)`; com `--cancelar` também um processo que simula o cancelamento (`UPDATE` único de `status='cancelled'` com `cancelled_at`). Saída: `{"criado":n,"sold_out":n,"event_not_available":n,"invalid_request":n,"outros":n,"ocupadas":n,"lotacaoFinal":n,"lotacaoAceita":true|false|null,"cancelado":true|false|null,"codigosDistintos":n}` |
| `checkin-rajada` | `<ticketId> <n>` | `n` processos chamam `marcarCheckIn` ao mesmo tempo: `{"marcados":n,"naoMarcados":n}` |
| `disputa-transicao` | `<ticketId> <de> <para1,para2,...>` | um processo por destino chama `transicionarIngresso(de, para)` ao mesmo tempo: `{"resultados":[{"para":"...","ok":true|false,"motivo":"..."}],"statusFinal":"..."}` |

Os subcomandos internos de processo (prefixo `_`) existem só para as rajadas e não fazem parte do contrato. A sonda não registra rota, não é executada por `up` e não altera nenhum dado além do que a função de domínio chamada altera (a simulação de cancelamento de `--cancelar` é o único `UPDATE` direto e é rotulada na saída como `cancelado`).

## 6. Data Model

**Table: `tickets`**

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| `id` | TEXT | No | - | Chave primária: `tkt_` + 8 caracteres `[a-z0-9]` |
| `event_id` | TEXT | No | - | FK para `events(id)`; imutável |
| `code` | TEXT | No | - | Código de check-in, 8 caracteres `A-Z0-9`; `UNIQUE` global; imutável |
| `status` | TEXT | No | `'pending'` | `pending`, `confirmed`, `declined`, `cancelled`, `refunded` |
| `checked_in` | INTEGER | No | `0` | 0 ou 1; vai só de 0 para 1, e só em `confirmed` |
| `price_paid_cents` | INTEGER | No | - | `events.price_cents` no instante da reserva; > 0; imutável |
| `channel` | TEXT | No | - | `vitrine` ou `api`; imutável |
| `participant_id` | TEXT | Sim | - | FK para `users(id)`; preenchido só no canal `vitrine`; imutável |
| `buyer_email` | TEXT | No | - | E-mail normalizado (até 254); imutável |
| `created_at` | TEXT | No | `strftime('%Y-%m-%dT%H:%M:%fZ','now')` | Criação (UTC, milissegundos) |

**Indexes:**

| Index Name | Columns | Type | Purpose |
|------------|---------|------|---------|
| `pk_tickets` | `id` | PRIMARY KEY | Consulta por id (F08, F06, F09) |
| `ux_tickets_code` | `code` | UNIQUE | R09, unicidade global e busca por código |
| `ix_tickets_event_status` | `event_id, status` | btree | Contagem de ocupadas e do painel |
| `ix_tickets_participant` | `participant_id, created_at DESC` | btree | "Meus ingressos" (F07) |

**Constraints:**

| Constraint | Type | Definition | Purpose |
|------------|------|------------|---------|
| `fk_tickets_event` | FOREIGN KEY | `event_id REFERENCES events(id)` | Evento existente |
| `fk_tickets_participant` | FOREIGN KEY | `participant_id REFERENCES users(id)` | Participante existente |
| `ck_tickets_id` | CHECK | `id` começa com `tkt_` e tem 8 a 12 caracteres | Formato do id |
| `ck_tickets_code` | CHECK | tamanho 8 e só `A-Z0-9` | R09 |
| `ck_tickets_status` | CHECK | `status IN ('pending','confirmed','declined','cancelled','refunded')` | Domínio de status |
| `ck_tickets_checked_in` | CHECK | `checked_in IN (0,1)` | Booleano |
| `ck_tickets_price` | CHECK | `price_paid_cents > 0` | Preço válido |
| `ck_tickets_channel` | CHECK | `channel IN ('vitrine','api')` | Domínio de canal |
| `ck_tickets_participant_channel` | CHECK | `vitrine` exige `participant_id`; `api` exige nulo | Compra por API sem vínculo |
| `ck_tickets_email` | CHECK | tamanho de `buyer_email` entre 3 e 254 | Limite |

**Table: `payments`** (uma linha por ingresso; F06 a estende)

| Column | Type | Nullable | Default | Description |
|--------|------|----------|---------|-------------|
| `ticket_id` | TEXT | No | - | PK e FK para `tickets(id)` |
| `card_last4` | TEXT | No | - | 4 dígitos; o número completo nunca é gravado |
| `created_at` | TEXT | No | `strftime('%Y-%m-%dT%H:%M:%fZ','now')` | Criação (UTC) |

Constraints: `pk_payments` PRIMARY KEY (`ticket_id`); `fk_payments_ticket` FOREIGN KEY; `ck_payments_last4` CHECK (4 caracteres, só dígitos).

**Gatilhos:**

| Trigger | Tabela e evento | Regra |
|---------|-----------------|-------|
| `trg_tickets_nasce_pendente` | `tickets`, `BEFORE INSERT` | aborta com `ingresso_nasce_pendente` se `status` não é `pending` ou `checked_in` não é 0 (R06) |
| `trg_tickets_lotacao` | `tickets`, `BEFORE INSERT` | aborta com `lotacao_excedida` se ocupadas do evento + 1 passaria a lotação (R07, rede de segurança) |
| `trg_tickets_status_transition` | `tickets`, `BEFORE UPDATE OF status` | aceita só as 4 transições de A14 (ou status igual); qualquer outra aborta com `transicao_de_status_invalida` (INV-2) |
| `trg_tickets_checkin` | `tickets`, `BEFORE UPDATE OF checked_in` | aborta com `checkin_invalido` se não for 0→1 em ingresso `confirmed` |
| `trg_tickets_imutaveis` | `tickets`, `BEFORE UPDATE OF id, event_id, code, price_paid_cents, channel, participant_id, buyer_email` | aborta com `ingresso_imutavel` se algum valor mudar (INV-3) |
| `trg_events_lotacao_minima` | `events`, `BEFORE UPDATE OF capacity` | aborta com `lotacao_abaixo_das_ocupadas` se a nova lotação for menor que as ocupadas (R03, rede de segurança) |

**Migration (descrição):** `0004_tickets.sql` cria `tickets`, `payments`, os índices e os seis gatilhos acima (cinco em `tickets`, um em `events`); não altera colunas existentes nem insere linhas. Compatível com a regra do `AGENTS.md` (um arquivo por mudança de esquema; migrações aplicadas nunca são editadas). Observação de ordem: a `0004` usa o nome de coluna `events.capacity` e `events.id` da `0003`.

## 7. Testing Strategy

Testes do implementador (Vitest, banco temporário em arquivo; não há rota, então não se usa `app.request`). Os testes caixa-preta do avaliador estão no `contract.md` e na tabela final desta seção. A rajada em processos separados dos testes usa a mesma lógica da sonda.

| Test File | Test Type | Target | Coverage Goal |
|-----------|-----------|--------|---------------|
| `tests/tickets/migration.test.ts` | Integration (banco) | `0004_tickets.sql`: tabelas, `CHECK`s, gatilhos | todo gatilho e toda restrição |
| `tests/tickets/code.test.ts` | Unit | `code.ts` | formato, alfabeto, ausência de viés, injeção |
| `tests/tickets/seats.test.ts` | Integration (banco) | `seats.ts` | R05, R03, cancelado, concordância com gatilhos |
| `tests/tickets/purchase.test.ts` | Integration (banco) | `purchase.ts` | ordem de validação, reserva, preço, código, rollback |
| `tests/tickets/transitions.test.ts` | Integration (banco) | `transitions.ts` | matriz de transições, condicionais, check-in |
| `tests/tickets/repository.test.ts` | Integration (banco) | `repository.ts` | consultas e ordenação |
| `tests/tickets/concurrency.test.ts` | Integration (processos) | reserva, lotação, check-in e transição sob concorrência | N processos, 30 compras para lotação 5 |
| `tests/tickets/probe.test.ts` | Integration (processo) | `probe.ts` | formato da saída, código de saída, sem cartão na saída |

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `migracao_cria_tabelas_e_indices` | aplicar `0001` a `0004` | `tickets`, `payments`, índices e gatilhos existem; reaplicar não faz nada |
| `ingresso_nasce_pendente_por_gatilho` | `INSERT` com `confirmed` ou `checked_in = 1` | erro `ingresso_nasce_pendente` |
| `gatilho_lotacao_excedida` | inserir além da lotação por SQL | erro `lotacao_excedida`; dentro da lotação aceita |
| `gatilho_transicoes_invalidas` | `UPDATE` direto de `refunded→confirmed`, `confirmed→pending`, `cancelled→confirmed`, `pending→refunded` | erro `transicao_de_status_invalida`; as 4 permitidas passam |
| `gatilho_checkin_so_de_0_para_1_em_confirmado` | check-in em `pending`; desfazer check-in | erro `checkin_invalido` |
| `gatilho_imutaveis` | alterar `price_paid_cents`, `code`, `event_id`, `channel`, `buyer_email`, `participant_id` | erro `ingresso_imutavel`; `status` e `checked_in` continuam alteráveis |
| `gatilho_lotacao_minima_em_events` | `UPDATE events SET capacity` abaixo das ocupadas | erro `lotacao_abaixo_das_ocupadas`; igual ou maior passa |
| `check_canal_e_participante` | `api` com participante; `vitrine` sem | erro de `CHECK` |
| `codigo_unique_global` | duas inserções com o mesmo código em eventos diferentes | erro `UNIQUE` |
| `gatilhos_e_funcao_concordam_em_ocupadas_e_transicoes` | todo status x ocupa vaga; todo par de status | `STATUS_OCUPAM_VAGA` e `TRANSICOES_PERMITIDAS` coincidem com o que os gatilhos aceitam |
| `codigo_8_caracteres_a_z_0_9` | 10 000 códigos | todos casam `^[A-Z0-9]{8}$`; distribuição sem viés grosseiro |
| `id_tkt_8_caracteres` | 1 000 ids | todos casam `^tkt_[a-z0-9]{8}$` |
| `vagas_lotacao_2_uma_e_duas_compras` | R05: 1 e 2 pendentes | ocupadas 1 e 2; disponíveis 1 e 0 |
| `vagas_contam_pendente_e_confirmado_nao_recusado` | status variados | só `pending` e `confirmed` ocupam |
| `vagas_evento_cancelado_zero` | evento `cancelled` com e sem ingressos | disponíveis 0 |
| `vagas_nunca_negativas` | lotação menor que ocupadas forçada por SQL desligando o gatilho em teste | disponíveis 0 |
| `alterar_lotacao_recusa_abaixo_das_ocupadas` | 2 ocupadas, nova lotação 1 | `abaixo_das_ocupadas` com `ocupadas` 2; lotação inalterada |
| `alterar_lotacao_aceita_igual_e_maior` | 2 → 2 e 2 → 3 | `ok`; disponíveis refletem |
| `alterar_lotacao_invalida_e_cancelada_e_inexistente` | 0, 1,5, texto; cancelado; id inexistente | `lotacao_invalida`, `evento_cancelado`, `nao_encontrado` |
| `alterar_lotacao_libera_com_recusa` | 2 pendentes; uma vira `declined` | redução para 1 passa a ser aceita |
| `comprar_cria_pendente_e_ocupa_vaga` | evento publicado lotação 2 | `criado`, `pending`, `checkedIn` falso, ocupadas +1, pagamento criado |
| `comprar_grava_so_final_do_cartao` | cartão `4000000000000003` | `payments.card_last4 = '0003'`; nenhuma coluna de nenhuma tabela contém os 16 dígitos |
| `comprar_ordem_de_validacao` | corpo ruim + evento inexistente; corpo ruim + lotado; válido + inexistente; rascunho; cancelado lotado; lotado válido | `invalid_request`; `invalid_request`; `event_not_available`; `event_not_available`; `event_not_available`; `sold_out` |
| `comprar_corpo_invalido_nao_toca_no_banco` | cartão `123`, 15 e 17 dígitos, com espaços, letras, vazio, número; e-mail `abc`, `a@b`, `a b@c.com`, vazio, nulo | `invalid_request` com `campos` corretos; contagem de ingressos e pagamentos inalterada |
| `comprar_normaliza_email` | `  ANA@Ex.COM ` | gravado `ana@ex.com` |
| `email_do_comprador_concorda_com_cadastro_de_f02` | casos de F02 (`abc`, `a@b`, `a b@c.com`) | mesmas decisões |
| `comprar_api_ignora_participante` | canal `api` com `participanteId` | `participant_id` nulo |
| `comprar_vitrine_sem_participante_lanca_erro` | canal `vitrine` sem id | lança erro; nada gravado |
| `comprar_grava_preco_vigente` | comprar, mudar `price_cents`, comprar | 10000 e 15000; confirmar depois não muda |
| `comprar_sold_out_nao_cria_ingresso` | lotação 1 cheia | `sold_out`; contagem inalterada |
| `comprar_colisao_de_codigo_tenta_de_novo` | gerador forçado a repetir 2 vezes | cria na terceira; um ingresso só |
| `comprar_colisao_5_vezes_lanca_e_desfaz` | gerador sempre repete | lança `nao_foi_possivel_gerar_codigo_unico`; zero ingressos e zero pagamentos; vaga livre |
| `comprar_falha_de_gravacao_desfaz_tudo` | gatilho temporário recusa `INSERT` em `payments` | lança; zero ingressos; vagas intactas |
| `comprar_dentro_de_transacao_externa_nao_quebra` | chamada dentro de `db.transaction` do chamador | funciona (ponto de savepoint) e desfaz junto se o chamador falhar |
| `transicoes_permitidas_ok` | as 4 | `{ ok: true }`; status novo |
| `transicoes_invalidas_matriz_completa` | os 21 pares restantes (incluindo `x→x`) | `transicao_invalida`; ingresso inalterado |
| `transicao_status_divergente` | par permitido com `de` errado | `status_divergente` com `statusAtual`; inalterado |
| `transicao_nao_encontrado` | id inexistente | `nao_encontrado` |
| `transicao_resposta_tardia_nao_ressuscita` | `pending→cancelled`, depois `pending→confirmed` | segunda `status_divergente`; continua `cancelled` |
| `transicao_terminais_nunca_mudam` | `cancelled` e `refunded` para todo destino | todas recusadas |
| `marcar_checkin_so_confirmado_uma_vez` | `pending`; `confirmed`; repetir; `declined` | `false`; `true`; `false`; `false` |
| `checkin_nao_altera_status_e_sobrevive_a_estorno` | confirmar, check-in, estornar | status `refunded`; `checkedIn` verdadeiro |
| `consulta_por_codigo_so_dentro_do_evento` | código do evento A buscado no B | nulo |
| `lista_do_participante_mais_recente_primeiro_so_vitrine` | 3 compras vitrine e 1 api | ordem decrescente; sem o ingresso de `api` |
| `contagem_por_status_tem_5_chaves` | evento vazio e evento misto | 5 chaves, zeros quando vazio |
| `concorrencia_30_processos_lotacao_5` | 30 processos, lotação 5; repetir com evento novo | 5 `criado`, 25 `sold_out`, ocupadas 5, 5 ingressos; 2 rodadas |
| `concorrencia_ultima_vaga` | lotação 1, 20 processos | 1 `criado`, 19 `sold_out` |
| `concorrencia_compra_x_reducao_de_lotacao` | rajada com `lotacao` menor, 10 rodadas | sempre ocupadas <= lotação final; aceita se, e só se, a lotação final é a nova |
| `concorrencia_compra_x_cancelamento_simulado` | rajada com cancelamento, 10 rodadas | nenhum ingresso com `created_at` posterior a `cancelled_at`; compra posterior é `event_not_available` |
| `concorrencia_checkin_unico` | 20 processos, mesmo ingresso confirmado | exatamente 1 `true` |
| `concorrencia_disputa_de_transicao` | 3 destinos ao mesmo tempo, 10 ingressos | exatamente 1 `ok` por ingresso; status final = o destino vencedor |
| `concorrencia_com_escritor_externo` | rajada enquanto outra conexão escreve em `events` | nenhuma compra falha por bloqueio (`outros` 0) |
| `probe_comprar_saida_e_sem_cartao` | executar `comprar` | uma linha de JSON; campos de A1; sem os 16 dígitos na saída |
| `probe_erro_de_uso_sai_com_1` | subcomando inexistente, argumentos faltando | `{"erro":...}` e código 1 |

### Black-box acceptance tests (HTTP/UI/sonda; usados pelo avaliador via `contract.md`)

F04 não tem HTTP nem UI próprios. Os testes abaixo são especificados só em termos de comandos da sonda (Seção 5.8), HTTP de F03 (criar e publicar evento) e leitura/escrita direta no banco (`db`/`dbx`, precedente de F03). Os itens `C<n>` são os do `contract.md`.

| ID | Rule / Invariant | Ação e resultado observável | Itens do contrato |
|----|------------------|-----------------------------|-------------------|
| AT-01 | [R05] [R06] | Evento lotação 2: compra pendente deixa disponíveis 1; duas deixam 0; resposta `criado`/`pending` em menos de 1 s com cartão `0003` | C1 |
| AT-02 | [R07] | Lotação 1 cheia: próxima compra `sold_out`; nenhum ingresso criado | C2 |
| AT-03 | [INV-5] ordem de validação | Corpo inválido vence evento inexistente; inexistente, rascunho e cancelado dão `event_not_available`; lotado válido dá `sold_out`; cancelado lotado dá `event_not_available` | C3, C26 |
| AT-04 | corpo inválido | Cartão sem 16 dígitos e e-mail mal formado: `invalid_request`, sem ingresso e sem vaga ocupada; e-mail normalizado | C4 |
| AT-05 | [R09] | 40 códigos de 8 caracteres `A-Z0-9`, todos distintos; `UNIQUE` global no banco; id `tkt_` | C5 |
| AT-06 | [R07] [INV-1] | 30 compras simultâneas em processos separados, lotação 5: 5 `criado` e 25 `sold_out`, 2 rodadas; última vaga com 20 processos: 1 e 19 | C6, C7 |
| AT-07 | [INV-1] [R03] | Compra simultânea à redução de lotação: ocupadas nunca passam da lotação final | C8 |
| AT-08 | [R03] | Redução abaixo das ocupadas recusada com `ocupadas`; igual e maior aceitos; gatilho do banco como rede | C9 |
| AT-09 | [INV-1] [R08] | 2 pendentes: reduzir para 1 é recusado; ao cair uma recusa a vaga volta e nova compra é aceita | C10 |
| AT-10 | [INV-1] [R05] | Evento cancelado: disponíveis 0 e compra `event_not_available`; compras e cancelamento simulado em corrida não deixam ingresso posterior ao cancelamento | C11, C12 |
| AT-11 | [INV-3] | Preço congelado: antes e depois da mudança de preço os ingressos mantêm 10000 e 15000; coluna imutável | C13 |
| AT-12 | [R06] [R07] | Gatilhos recusam ingresso nascido confirmado, lotação excedida por SQL e canal `api` com participante | C14 |
| AT-13 | [INV-2] | 4 transições válidas; matriz de transições inválidas recusada sem alterar; `status_divergente`; terminais imutáveis; disputa de 3 destinos tem exatamente 1 vencedor | C15, C16, C17, C18, C19 |
| AT-14 | [INV-2] | `marcarCheckIn` só em confirmado, uma vez; 20 processos dão 1 marcação; check-in sobrevive a estorno | C20, C21 |
| AT-15 | consultas | Por id, por código só no evento, do participante (mais recente primeiro, só vitrine), contagem por status | C22 |
| AT-16 | cartão | Só o final de 4 dígitos é gravado; o número completo não existe em nenhuma tabela; uma linha de pagamento por ingresso | C24 |
| AT-17 | rollback | Falha de gravação a meio da compra desfaz tudo | C25 |
| AT-18 | escritor externo | Rajada com escritas HTTP simultâneas no mesmo banco: nenhuma compra falha por bloqueio | C28 |
| AT-19 | [F01->F04] subida e persistência | Clone limpo: `0004` aplicada; ingressos sobrevivem a `down`/`up` e à seed | C27 |
| AT-20 | sem superfície HTTP | Branch isolada: nenhuma rota de compra existe; F04 não monta rota | C29 |

## 8. Traceability and Invariants

### Rule coverage

| Rule / Invariant | Satisfied by | Black-box test (HTTP/UI/sonda) |
|------------------|--------------|--------------------------------|
| `[R03]` lotação nunca menor que as ocupadas | `alterarLotacao` em `BEGIN IMMEDIATE` (mesmo bloqueio da reserva) + gatilho `trg_events_lotacao_minima` | AT-08, AT-09: `lotacao_recusa_abaixo_das_ocupadas`, `lotacao_aceita_igual_e_maior` (C9, C10); corrida AT-07 (C8) |
| `[R03]` mudança de preço só vale para compras seguintes | preço lido do evento relido na transação, gravado em `price_paid_cents`, imutável | AT-11: `preco_congelado_por_compra` (C13; "Receita do painel" coberta por F10) |
| `[R05]` vagas ocupadas e disponíveis; cancelado = 0 | `vagasOcupadas` (`STATUS_OCUPAM_VAGA`), `vagasDisponiveis` | AT-01, AT-10: `vagas_uma_e_duas_compras`, `vagas_cancelado_zero` (C1, C11) |
| `[R06]` compra nasce pendente, ocupa vaga, resposta sem esperar o gateway | `comprar` (status `pending` fixo, gatilho `nasce_pendente`; sem chamada ao gateway) | AT-01: `compra_pendente_ocupa_vaga_em_menos_de_1s` (C1) |
| `[R07]` sem vaga, `sold_out`; ocupadas nunca passam da lotação, nem simultâneas | reserva em `BEGIN IMMEDIATE` + gatilho `lotacao_excedida` | AT-02, AT-06, AT-07, AT-12: `sold_out_nao_cria`, `rajada_30_lotacao_5`, `ultima_vaga`, `compra_x_reducao` (C2, C6, C7, C8, C14) |
| `[R08]` recusa libera a vaga | `declined` não está em `STATUS_OCUPAM_VAGA`; `transicionarIngresso(pending→declined)` | AT-09: `recusa_libera_vaga_e_nova_compra` (C10); resposta do gateway em F06 |
| `[R09]` código único de 8 caracteres | `gerarCodigoIngresso`, `UNIQUE` global, nova tentativa em colisão | AT-05: `codigos_unicos_8_caracteres` (C5); colisão forçada só nos testes do implementador |
| `[R11]` (parcial: transições usadas pelo cancelamento) | tabela de transições; `cancelled` e `refunded` terminais | AT-13: `terminais_nunca_mudam`, `cancelamento_simulado_nao_deixa_ingresso_posterior` (C16, C19, C12); fluxo real em F11 |
| `[INV-1]` | `seats.ts` + `purchase.ts` (dono) | AT-06, AT-07, AT-09, AT-10 (C6 a C12) |
| `[INV-2]` | `transitions.ts` (dono) | AT-13, AT-14 (C15 a C21) |
| `[INV-3]` | `price_paid_cents` imutável (dono) | AT-11 (C13) |
| `[INV-5]` (consumida) | `eventoVendavel` de F03 dentro da transação | AT-03: `ordem_de_validacao_e_estados_do_evento` (C3, C26) |

R01, R02, R04, R10, R12 e R13 não são tocadas por F04 (R02 é consumida via INV-5; o painel e o check-in usam os dados de F04 mas definem as próprias regras).

### Owned invariants

**INV-1: vagas ocupadas = `pending` + `confirmed`; disponíveis = lotação − ocupadas (zero em cancelado); a reserva é atômica e as ocupadas nunca passam da lotação.**
- **Implementação única:** `src/tickets/seats.ts` (`vagasOcupadas`, `vagasDisponiveis`, `alterarLotacao`) e a reserva em `src/tickets/purchase.ts`, que chama a mesma contagem. Nenhuma outra feature conta vagas nem compara lotação com ocupadas.
- **Contrato público:** seções 5.2 e 5.3.
- **Mecanismo sob concorrência:** (1) `comprar` e `alterarLotacao` abrem a transação como `BEGIN IMMEDIATE`, o que toma o bloqueio de escrita do banco **antes** de qualquer leitura; (2) dentro dela, e só dentro dela, relêem o evento (status, lotação, preço), contam as ocupadas e gravam, de modo que contagem e inserção ficam sob o mesmo bloqueio, sem janela entre "ler vagas" e "gravar ingresso"; (3) escritores concorrentes, sejam threads de outro processo, o worker de F06 ou a sonda, esperam o bloqueio por até `busy_timeout` (5 s) e então enxergam o estado já confirmado do anterior; (4) o bloco é totalmente síncrono (sem `await`), então no processo do servidor duas requisições também não se intercalam; (5) rede de segurança no banco: o gatilho `lotacao_excedida` aborta qualquer `INSERT` que passaria a lotação e o gatilho `lotacao_abaixo_das_ocupadas` aborta qualquer redução de lotação abaixo das ocupadas, mesmo que alguém escreva SQL por fora; (6) uma recusa do gateway libera a vaga porque `declined` sai do conjunto que ocupa vaga, sem contador a corrigir.
- **Prova:** 30 processos simultâneos para lotação 5 resultam em 5 `criado` e 25 `sold_out`, duas rodadas; compra em corrida com redução de lotação nunca deixa ocupadas > lotação final; compra em corrida com cancelamento simulado não deixa ingresso posterior ao cancelamento (C6, C7, C8, C12).

**INV-2: transições de status só por `transicionarIngresso` e `marcarCheckIn`, condicionais ao status atual; `cancelled` e `refunded` são terminais.**
- **Implementação única:** `src/tickets/transitions.ts`. Nenhuma outra feature escreve `UPDATE tickets SET status` nem `checked_in`.
- **Contrato público:** seção 5.4 e A14, A15.
- **Mecanismo:** (1) a tabela `TRANSICOES_PERMITIDAS` é a única lista de pares válidos (`pending→confirmed`, `pending→declined`, `pending→cancelled`, `confirmed→refunded`); par fora dela é recusado sem tocar no banco; (2) a mudança é um único `UPDATE ... WHERE id = ? AND status = <de>`: de N chamadas simultâneas sobre o mesmo ingresso exatamente uma tem efeito, as demais recebem `status_divergente` (é assim que a resposta tardia do gateway é descartada quando o ingresso já virou `cancelled` ou `refunded`); (3) `marcarCheckIn` é um único `UPDATE ... WHERE status = 'confirmed' AND checked_in = 0`: dois check-ins simultâneos têm um único `true`; (4) rede de segurança no banco: gatilhos `transicao_de_status_invalida` e `checkin_invalido` abortam qualquer `UPDATE` direto fora das regras; (5) as funções não abrem transação, então F11 pode transicionar todos os ingressos de um evento dentro da própria transação de cancelamento.
- **Prova:** matriz completa de pares inválidos recusada; disputa de 3 destinos com exatamente 1 vencedor; 20 check-ins simultâneos com 1 marcação (C15 a C21).

**INV-3: preço cobrado e contado = `priceCents` do evento no instante da reserva, gravado no ingresso.**
- **Implementação única:** a leitura de `price_cents` do evento relido e o `INSERT` do ingresso acontecem na mesma transação de `comprar` (`src/tickets/purchase.ts`); a coluna `price_paid_cents` é imutável por gatilho (`ingresso_imutavel`).
- **Mecanismo:** como o preço é lido sob o bloqueio de escrita, uma mudança de preço de F05 ou vale integralmente antes da compra ou integralmente depois; confirmar, recusar ou estornar nunca regrava o preço.
- **Prova:** compra a 10000, mudança para 15000, compra a 15000: 10000 e 15000 nos ingressos; tentativa de alterar `price_paid_cents` por SQL é recusada (C13).

### Consumed invariants

| Invariante | Dono | Contrato chamado | Declaração |
|------------|------|------------------|------------|
| INV-5 (evento vendável) | F03 | `eventoVendavel(evento)` em `src/events/vendavel.ts`; `buscarEventoPorId(db, id)` em `src/events/repository.ts` para reler o evento **dentro** da transação (a decisão da reserva é aplicar o predicado ao registro relido) | F04 **não recomputa** esta regra: não escreve `status = 'published'` em nenhuma consulta nem lista eventos vendáveis. Para decidir `event_not_available` apenas aplica o predicado de F03 |
| Esquema e subida (F01) | F01 | `openDb`, runner de migrações, `Db`, `loadConfig` | Usa sem alterar; a `0004` é só uma migração nova |
| Identidade do participante (F02) | F02 | `normalizeEmail`, `users.id` | Usa o normalizador; não cria usuário nem guarda. F04 não tem rota, portanto não usa `exigirParticipante` nem `exigirDonoDoEvento`; INV-6 é aplicada por F07, F08, F09, F10 e F11 nas suas rotas |

INV-4 (F10), INV-6 (F02), INV-7 (F09) e INV-8 (F06) não são tocadas por F04. O registro `payments` é entrada de INV-8 (F06 o consome e estende), sem que F04 decida atraso, resultado ou momento de aplicação.

### Interaction scenarios

| Cenário | Resultado observável esperado |
|---------|-------------------------------|
| [INV-1] 30 compras simultâneas (processos separados) num evento de lotação 5; repetir com evento novo | 5 `criado` e 25 `sold_out` em cada rodada; 5 ingressos no banco; disponíveis 0 (a mesma conta por HTTP e o painel Confirmados 5 ficam com F08/F10 e o integration-gate) |
| [INV-1] lotação 2 com 2 pendentes: reduzir para 1; cair uma recusa; nova compra | redução `abaixo_das_ocupadas` com `ocupadas` 2; depois da recusa disponíveis 1 e a nova compra é `criado` |
| [INV-1] compra em corrida com redução de lotação | nunca ocupadas > lotação final; redução aceita se, e só se, ficou a lotação nova |
| [INV-1] cancelar enquanto compras chegam (cancelamento simulado) | nenhum ingresso com `created_at` posterior a `cancelled_at`; depois do cancelamento, `event_not_available` e disponíveis 0 |
| [INV-2] cancelar com ingresso pendente e a resposta do gateway chegando depois | `pending→cancelled` aceito; depois `pending→confirmed` recusado com `status_divergente`; continua `cancelled` |
| [INV-2] dois check-ins simultâneos do mesmo código confirmado | exatamente um `true` |
| [INV-2] confirmar, recusar e cancelar o mesmo ingresso ao mesmo tempo | exatamente uma transição vence; o status final é a dela |
| [INV-3] compra a R$ 100,00, mudança para R$ 150,00, compra a R$ 150,00 | ingressos com 10000 e 15000; o preço antigo não é reaplicado ao ingresso pago |
| [INV-5] rascunho, publicado, cancelado | rascunho e cancelado: `event_not_available`; publicado: `criado`; cancelado deixa disponíveis 0 |
| [F03->F04] evento publicado em F03 é comprável por F04 | `criado` depois de publicar pela interface de F03; antes, `event_not_available` |
| [F01->F04] `up` de clone limpo, `down`, `up`, seed duas vezes | tabelas de ingressos existem desde a primeira subida; ingressos sobrevivem; a seed não os apaga |
