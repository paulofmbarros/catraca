# Spec: F10 Painel do Evento

## 1. Technical Overview

**What:** a seção "Painel" da página de gestão do evento (`/organizer/events/{eventId}`). Mostra seis números do evento (Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados), calculados do estado real dos ingressos a cada carregamento, contando vendas da vitrine e da API juntas (R12). F10 é a **dona única das definições do painel** (`[INV-4]`): quem quiser mostrar ou usar esses números chama `calcularPainel`, nunca recalcula.

**Why:** os números do painel dependem de quatro regras que se confundem fácil (Confirmados inclui os que já passaram pelo check-in; Check-ins só conta confirmados; Receita só soma confirmados com o preço gravado em cada ingresso; Estornados só `refunded`). Concentrar a definição em uma função evita que F09 (check-in) e F11 (cancelamento) divirjam, e calcular tudo de uma só leitura consistente evita um painel que soma um ingresso duas vezes durante um cancelamento.

**Scope:**

Included:
- `src/dashboard/painel.ts`: `calcularPainel(db, eventoId)`, a única definição das seis métricas (`[INV-4]`).
- `src/dashboard/painel.secao.tsx`: a seção descoberta pelo registro de F03 (`id` `painel`, `ordem` 10), que renderiza o painel a cada GET da página de gestão.
- Apresentação em texto estável (`Rótulo: valor`) para o avaliador caixa-preta, valores monetários em reais com vírgula (`R$ 350,00`).
- Recusa de acesso a não donos, sem implementar nada: a seção só roda depois da guarda de propriedade de F02, já aplicada pela rota de gestão de F03.

Excluded:
- Check-in (F09), cancelamento (F11), edição (F05): F10 só lê o efeito deles.
- Nenhuma rota nova, nenhum endpoint JSON, nenhuma tabela, nenhuma migração, nenhum contador armazenado, nenhuma dependência nova.
- Atualização automática (polling, SSE): "os números mudam ao recarregar" (critério `[F03->F10]`).
- Contagem de `declined` e `cancelled`: o brief fixa seis números; recusados e cancelados não aparecem (ver A7).

**Consumes (PRD):**
- F02: `exigirDonoDoEvento` (INV-6). Já aplicada por F03 na rota de gestão antes de qualquer seção; F10 não a reimplementa e não cria rota própria.
- F03: contrato de seção (`secao = { id, ordem, renderizar({ c, db, user, evento }) }` em `src/events/sections.ts`), `buscarEventoPorId`, `formatarReais`, tipo `Evento`.
- F04: `listarIngressosDoEvento`, `vagasDisponiveis`, `STATUS_INGRESSO`, tipo `Ingresso` (`status`, `checkedIn`, `pricePaidCents`). F10 não conta vagas por conta própria e não grava nada em `tickets`.

**Provides (PRD):** a seção Painel (visível ao organizador dono) e a função `calcularPainel` que define o que cada número significa (INV-4, consumida por F09 e F11 quando precisarem exibir ou verificar esses números).

### Assumptions e Decisions (auto-aceitas em modo batch; revisar e corrigir se necessário)

Escopo: **full scope, sem divisão Core/Full** no PRD para F10 (política Auto-Accept, linha "Scope"). Dependências F02, F03 e F04 implementadas; avisos de dependência e de fundação ignorados conforme a orquestração.

| # | Decisão (o PRD não fixa ou deixa em aberto) | Origem / linha da política |
|---|---------------------------------------------|----------------------------|
| A1 | **Sem rota nova.** O painel só existe como seção da página de gestão de F03; não há endpoint JSON do painel nem rota de fragmento. Assim a única porta de entrada é `GET /organizer/events/{eventId}`, já protegida em ordem área (F02) → carregar → dono (F02). O brief não pede API do painel e a API de parceiros é de contrato fixo. Alternativa descartada: rota `/organizer/events/{id}/painel` (duplicaria a guarda e criaria mais uma superfície de vazamento por INV-6). | Technical decision with clear recommendation |
| A2 | **Nomes em ASCII sem acento**, como em F03/F04: `calcularPainel`, `PAINEL_ROTULOS`. O PRD escreve `vagasDisponíveis`; o código usa `vagasDisponiveis` (F04, A3). | codebase pattern |
| A3 | **Pasta própria `src/dashboard/`** (`painel.ts`, `painel.secao.tsx`), seguindo o padrão `src/<feature>/` e a convenção `*.secao.tsx` do `AGENTS.md`. `src/events/*` não é editado. Nenhuma linha em `src/routes/index.ts` (sem rota POST). | AGENTS.md |
| A4 | **Cálculo em uma leitura consistente.** `calcularPainel` roda em uma única transação de leitura (SQLite WAL, `db.transaction` adiado: todas as leituras enxergam o mesmo instante), relê o evento por id (a lotação pode ter mudado desde o carregamento da página) e agrega em memória os ingressos de `listarIngressosDoEvento`; as vagas vêm de `vagasDisponiveis` (F04, INV-1) chamada na mesma transação. Alternativas descartadas: (a) `contarIngressosPorStatus` + consultas separadas de check-in e receita (leituras em instantes diferentes poderiam contar um ingresso em dois números durante o cancelamento, que F11 faz numa transação); (b) `SELECT ... SUM` próprio sobre `tickets` (F10 passaria a ler a tabela de F04 diretamente e a duplicar a contagem de ocupadas). Custo aceito: leitura de todos os ingressos do evento, adequada a "eventos pequenos" (milhares no máximo). | Technical decision with clear recommendation |
| A5 | **Definições (INV-4), implementadas só em `calcularPainel`:** Confirmados = status `confirmed` (checados incluídos); Pendentes = `pending`; Check-ins = `confirmed` **e** `checkedIn` verdadeiro (um estornado que foi checado antes do cancelamento **não** conta); Receita = soma de `pricePaidCents` dos `confirmed` (nunca `events.price_cents`, nunca `refunded`, `declined` ou `pending`); Estornados = `refunded`; Vagas disponíveis = `vagasDisponiveis(db, evento)` de F04 (zero em cancelado). | PRD Capabilities / INV-4 |
| A6 | **Painel aparece em qualquer status do evento** (rascunho, publicado, cancelado). Em rascunho todos os números são 0 e Vagas disponíveis = lotação; em cancelado é o que F04 e F11 deixarem (Confirmados 0, Pendentes 0, Check-ins 0, Vagas 0, Receita `R$ 0,00`, Estornados = n). O PRD só fixa o caso cancelado; mostrar sempre evita uma regra extra sobre "quando mostrar". | partial PRD spec |
| A7 | **Só os seis números do brief.** Recusados e cancelados não têm métrica própria. Ingresso `declined` não entra em Confirmados nem em Receita (critério) e libera a vaga por F04; ingresso `cancelled` (pendente de evento cancelado) só some de Pendentes. | PRD / brief R12 |
| A8 | **Formato de saída estável para o avaliador.** Cada métrica é um parágrafo `Rótulo: valor` em um único trecho de texto, como a página de F03 (`Lotação: 2`): `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 350,00`, `Estornados: 0`. Contagens são inteiros sem separador de milhar; receita por `formatarReais` de F03 (ponto de milhar, vírgula decimal, `R$ 0,00` quando zero). O valor vai dentro de `<strong>` e cada parágrafo leva `data-metrica` (`confirmados`, `pendentes`, `checkins`, `vagas`, `receita`, `estornados`) para os testes do implementador; o texto visível é o que vale para o contrato. | partial PRD spec |
| A9 | **Falha no cálculo nunca mostra número errado.** Se `calcularPainel` lançar, a seção lança e o isolamento de F03 mostra `Seção indisponível` no lugar, com o resto da página intacto e o erro no log. Não há valor padrão de zeros em caso de erro. | codebase pattern (F03 A15) |
| A10 | **Sem cache e sem contador armazenado.** Cada GET recalcula; nenhuma tabela nova e nenhuma coluna agregada. "Recarregar" mostra o estado novo sem reiniciar o servidor. A seção não escreve no banco. | PRD Capabilities |
| A11 | **Posição:** `ordem` 10 (sugestão do `AGENTS.md`: Painel 10, Edição 20, Check-in 30, Cancelamento 90), `id` `painel`. O painel vem antes das demais seções. | AGENTS.md |
| A12 | **Estado do ambiente do avaliador.** F10 não tem rota própria, então o contrato monta os estados de ingresso pela sonda de F04 (`comprar`, `transicionar`, `checkin`) e pela interface de F03, como o contrato de F04 fez. Quando F06, F07, F08, F09 e F11 já estão integradas, os itens repetem os trechos relevantes pelos fluxos reais (HTTP, interface, esperas de 5 s, 10 s, 45 s). O avaliador registra em qual estado rodou (isolada ou integrada). | consistência com F04 A1/A22 |
| A13 | **Documentação para os consumidores:** o implementador acrescenta ao `AGENTS.md` uma seção "Painel (F10: chame, nunca reimplemente)" (conflito trivial de merge esperado na Wave 5) e uma linha em `README.md` > Decisões. | AGENTS.md |
| A14 | Sem novas dependências, sem migração, sem alteração de `package.json`. | PRD / boa prática |
| A15 | **Cancelamento visto pelo painel.** F11 transiciona confirmados e pendentes numa única transação (PRD F11); como `calcularPainel` lê num único instante, o painel mostra o estado de antes ou o de depois, nunca um meio-termo em que um ingresso apareça em Confirmados e em Estornados ao mesmo tempo. Entre o instante em que o evento passa a `cancelled` e a transição dos ingressos (apenas no estado isolado, onde F11 não existe e o avaliador simula os dois passos) o painel reflete o que os ingressos dizem. | PRD INV-4 / F11 |

## 2. Architecture Impact

```mermaid
graph TD
    A["Organizador dono"] --> B["GET /organizer/events/{eventId} (F03, guarda F02)"]
    B --> C["Registro de secoes (F03)"]
    C --> D["src/dashboard/painel.secao.tsx"]
    D --> E["calcularPainel (INV-4)"]
    E --> F["buscarEventoPorId (F03)"]
    E --> G["listarIngressosDoEvento (F04)"]
    E --> H["vagasDisponiveis (F04, INV-1)"]
    D --> I["formatarReais (F03)"]
    G --> J[("SQLite: tickets")]
    F --> K[("SQLite: events")]
```

Fluxo: a rota de gestão de F03 carrega o evento, aplica `exigirDonoDoEvento` (F02) e só então chama o registro de seções; F10 nunca roda para quem não é dono. A seção chama `calcularPainel`, que abre uma transação de leitura, relê o evento, lista os ingressos, agrega e pede as vagas a F04, e devolve um objeto simples que a seção formata. Visitante, participante e organizador não dono nunca chegam a este código (redirecionamento, `403`, `404`).

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Superfície do painel | Só seção da página de gestão (A1) | Endpoint JSON `/painel` | Sem API do painel; uma só porta de entrada protegida por INV-6 |
| Consistência dos números | Uma transação de leitura (snapshot WAL) com agregação em memória (A4) | Várias consultas de contagem em instantes diferentes | Lê todos os ingressos do evento; nunca mostra estado misturado |
| Dono das vagas | Chama `vagasDisponiveis` de F04 (INV-1) | Calcular `lotação − pendentes − confirmados` no painel | Nenhuma regra de vagas duplicada; o número informativo pode já estar defasado ao ser lido (aceito, igual ao de F04) |
| Dono das definições | `calcularPainel` único em `src/dashboard/painel.ts` (A5) | Cada seção/feature contando por conta própria | F09 e F11 chamam a função; a definição de "Check-ins só de confirmados" existe uma vez |
| Falha | `Seção indisponível` (A9) | Mostrar zeros | O organizador nunca confunde erro com "nenhuma venda" |

## 4. Component Overview

**Backend:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/dashboard/painel.ts` | New | Dono de INV-4 | Tipo `Painel`, `PAINEL_ROTULOS`, `calcularPainel(db, eventoId)` em transação de leitura; só leitura, sem escrita |
| `src/dashboard/painel.secao.tsx` | New | Seção da página de gestão | Exporta `secao` (`id` `painel`, `ordem` 10); renderiza os seis parágrafos `Rótulo: valor`; deixa a falha subir (isolamento de F03) |
| `AGENTS.md` | Modified | Entrada dos agentes | Seção "Painel (F10: chame, nunca reimplemente)" |
| `README.md` | Modified | Decisões | Uma linha sobre INV-4 e sobre o painel calculado a cada carregamento |
| `docs/F10-painel-do-evento/handoff.md` | New | Entrega ao avaliador | O que foi construído, estado do ambiente (isolada/integrada), como reproduzir cada item do contrato |

**Frontend:** a seção é JSX renderizado no servidor (padrão do projeto: Hono JSX); nenhum arquivo de script de cliente.

**Database:**

| Migration File | Tables Affected | Operation | Notes |
|----------------|-----------------|-----------|-------|
| nenhuma | `tickets`, `events` (leitura) | - | O painel é derivado; nenhum contador, nenhuma coluna nova (A10) |

Nenhum arquivo compartilhado é editado além de `AGENTS.md` e `README.md` (documentação); `src/routes/index.ts` não muda.

## 5. API Contracts

F10 não tem endpoint. Contratos: a função de domínio e o HTML da seção.

### 5.1 `calcularPainel` (`src/dashboard/painel.ts`)

`calcularPainel(db, eventoId)` devolve `null` se o evento não existe; senão um `Painel`:

| Campo | Tipo | Definição (INV-4) |
|-------|------|-------------------|
| `confirmados` | inteiro >= 0 | ingressos `confirmed`, incluídos os que já têm check-in |
| `pendentes` | inteiro >= 0 | ingressos `pending` |
| `checkins` | inteiro >= 0 | ingressos `confirmed` com `checkedIn` verdadeiro (nunca de `refunded`, `declined`, `cancelled`, `pending`) |
| `vagasDisponiveis` | inteiro >= 0 | `vagasDisponiveis(db, evento)` de F04 (0 em evento cancelado) |
| `receitaCentavos` | inteiro >= 0 | soma de `pricePaidCents` dos ingressos `confirmed` |
| `estornados` | inteiro >= 0 | ingressos `refunded` |

Garantias: todas as leituras vêm do mesmo instante do banco (A4), de modo que `confirmados + estornados + (recusados + cancelados + pendentes)` é o total de ingressos do evento naquele instante; a função não escreve, não abre transação de escrita e não guarda estado. Chamadores (seção, e F09/F11 se precisarem) passam o **id** do evento.

### 5.2 Seção "Painel" (HTML da página de gestão)

`GET /organizer/events/{eventId}` (rota de F03; autenticação e propriedade de F02): a resposta `200` do dono contém, na posição `ordem` 10:

| Elemento | Conteúdo visível |
|----------|------------------|
| `<section id="painel" data-secao="painel">` | contêiner |
| `<h2>` | `Painel` |
| `<p data-metrica="confirmados">` | `Confirmados: N` |
| `<p data-metrica="pendentes">` | `Pendentes: N` |
| `<p data-metrica="checkins">` | `Check-ins: N` |
| `<p data-metrica="vagas">` | `Vagas disponíveis: N` |
| `<p data-metrica="receita">` | `Receita: R$ 350,00` (formato de `formatarReais`) |
| `<p data-metrica="estornados">` | `Estornados: N` |

Exemplo para lotação 3 com 3 confirmados (2 a R$ 100,00 e 1 a R$ 150,00), nenhum check-in, nenhum estorno:

```
Painel
Confirmados: 3
Pendentes: 0
Check-ins: 0
Vagas disponíveis: 0
Receita: R$ 350,00
Estornados: 0
```

Respostas para quem não é dono (todas de F02/F03, F10 não as produz): visitante `302` para `/login`; participante `403` `Acesso restrito a organizadores`; organizador B (ou id inexistente) `404` `Evento não encontrado`, sem nome, números nem ingressos. Nenhuma outra URL expõe o painel (`.../painel`, `.../dashboard` respondem `404`).

### 5.3 Erros

| Situação | Resultado |
|----------|-----------|
| `calcularPainel` lança (banco indisponível etc.) | a seção lança; a página mostra `Seção indisponível` no lugar do painel, o restante renderiza, erro no log (A9) |
| Evento inexistente na releitura | `null`; a seção não é renderizada (`renderizar` devolve `null`); não ocorre na prática, pois a rota já carregou o evento |

## 6. Data Model

Sem alteração de esquema. O painel lê:

| Tabela | Colunas lidas (por F04/F03) | Índice usado |
|--------|-----------------------------|--------------|
| `tickets` | `status`, `checked_in`, `price_paid_cents` (via `listarIngressosDoEvento`) | `ix_tickets_event_status (event_id, status)` |
| `events` | `capacity`, `status` (via `buscarEventoPorId`) | PK |

Nenhuma migração (a regra "um arquivo por mudança de esquema" não se aplica). Nenhum contador armazenado (A10).

## 7. Testing Strategy

**Test File Structure:**

| Test File | Test Type | Target | Coverage Goal |
|-----------|-----------|--------|---------------|
| `tests/dashboard/painel.test.ts` | Unit (banco temporário) | `calcularPainel` | todas as definições e combinações de status x check-in |
| `tests/dashboard/consistencia.test.ts` | Integration (processo filho escritor) | leitura em um instante | invariante de soma sob escrita concorrente |
| `tests/dashboard/secao.test.tsx` | Integration (HTTP com `createApp`) | seção na página de gestão, acesso | texto, ordem, falha isolada, acesso por papel |

**`tests/dashboard/painel.test.ts`:**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `evento_sem_ingressos` | evento publicado lotação 3 | tudo 0, vagas 3, receita 0 |
| `evento_inexistente_devolve_null` | id desconhecido | `null` |
| `confirmados_inclui_os_checados` | 2 confirmados, 1 com check-in | confirmados 2, checkins 1 |
| `checkins_so_de_confirmados` | confirmado checado depois estornado; pendente; recusado | checkins 0 e confirmados 0 para o estornado (INV-4) |
| `receita_usa_preco_gravado_nao_o_do_evento` | 100,00, muda para 150,00, mais um; muda para 999,99 | receita 25000 (INV-3 consumida) |
| `receita_so_de_confirmados` | pending, declined, cancelled, refunded com preço | receita só dos confirmed |
| `estornados_so_refunded` | um de cada status | estornados 1 |
| `recusado_nao_entra_em_confirmados_nem_receita` | pending -> declined | confirmados 0, receita 0, vagas voltam |
| `vagas_vem_de_f04` | pendentes e confirmados | disponíveis = lotação - (pending + confirmed) |
| `evento_cancelado_estado_final` | 2 confirmados (1 checado), 1 pendente, 1 recusado; cancelar e transicionar | 0, 0, 0, vagas 0, receita 0, estornados 2 |
| `vitrine_e_api_somam_juntas` | 2 `vitrine` e 2 `api` confirmados | confirmados 4, receita 4 x preço |
| `nao_escreve_no_banco` | hash das tabelas antes e depois | iguais |
| `rascunho_mostra_zeros_e_vagas_igual_a_lotacao` | evento rascunho | zeros, vagas = lotação |

**`tests/dashboard/consistencia.test.ts`:**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `leitura_em_um_instante_nao_conta_ingresso_duas_vezes` | processo filho transiciona 50 confirmados para refunded um a um enquanto `calcularPainel` roda 500 vezes | em toda leitura `confirmados + estornados` = 50 e `receita = confirmados x preço` |

**`tests/dashboard/secao.test.tsx`:**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `pagina_do_dono_mostra_painel_com_rotulos` | GET como A | 200; `Painel`, `Confirmados:`, `Pendentes:`, `Check-ins:`, `Vagas disponíveis:`, `Receita:`, `Estornados:` |
| `exemplo_do_prd_350_reais` | 3 confirmados (2 x 100, 1 x 150), lotação 3 | `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 350,00`, `Estornados: 0` |
| `recarregar_reflete_mudancas_sem_reiniciar` | GET, comprar/confirmar/checar, GET | números novos; sem cache |
| `painel_antes_das_outras_secoes` | fixture com `ordem` 20 | `Painel` aparece antes |
| `nao_dono_nao_ve_numeros` | B, participante, visitante, id inexistente | 404 / 403 / 302; corpo sem nome do evento, sem `Confirmados:`, sem `R$ 350,00`; 404 de B idêntico ao de id inexistente |
| `falha_do_calculo_vira_secao_indisponivel` | `calcularPainel` forçado a lançar | página 200, `Seção indisponível`, nenhum número de painel, demais seções presentes |
| `receita_formata_milhar` | preço 1.234,56 x 3 | `R$ 3.703,68` |
| `nenhuma_rota_propria` | GET `.../painel`, `.../dashboard` como A | 404 |

### Black-box acceptance tests (HTTP/UI/sonda; usados pelo avaliador via `contract.md`)

Especificados só em termos de HTTP/UI (login, página de gestão), da sonda de F04 (`npm run -s probe -- ...`) e de leitura/escrita direta no banco para simular o que ainda não tem dono, como em F04. Texto lido da página: os parágrafos `Rótulo: valor` da Seção 5.2.

| ID | Rule / Invariant | Ação e resultado observável | Itens do contrato |
|----|------------------|-----------------------------|-------------------|
| AT-01 | [R12] | Página de gestão do dono mostra os seis rótulos; evento novo: `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: <lotação>`, `Receita: R$ 0,00`, `Estornados: 0` | C1 |
| AT-02 | [R12] exemplo do PRD | Lotação 3, 2 ingressos a R$ 100,00 e 1 a R$ 150,00 (preço mudado entre eles), todos confirmados: `3 / 0 / 0 / 0 / R$ 350,00 / 0` | C2 |
| AT-03 | [R12] [INV-4] check-in | Um check-in: `Check-ins: 1` e `Confirmados: 3` (continua); check-in repetido e de pendente não mudam | C3 |
| AT-04 | [R12] canais | Vitrine e API juntas: 2 + 2 confirmados somam `Confirmados: 4` e a receita das quatro | C4 |
| AT-05 | [R12] [R08] [INV-1] | Recusado não entra em Confirmados nem na Receita e libera a vaga (`Vagas disponíveis` volta); pendente conta em Pendentes e ocupa vaga | C5 |
| AT-06 | [R03] [INV-3] | Receita usa o preço gravado: R$ 100,00 + mudança + R$ 150,00 = `R$ 250,00`; nova mudança de preço não altera; confirmar depois da mudança não regrava | C6 |
| AT-07 | [R12] derivado | Números mudam ao recarregar sem reiniciar; nenhum contador armazenado; `down`/`up` preservam; carregar o painel não altera o banco | C7 |
| AT-08 | [R11] [R12] [INV-4] | Cancelado com confirmados (um checado), pendente e recusado: `Confirmados: 0 / Pendentes: 0 / Check-ins: 0 / Vagas disponíveis: 0 / Receita: R$ 0,00 / Estornados: 2` | C8 |
| AT-09 | [INV-1] | 30 compras simultâneas, lotação 5: painel `Confirmados: 5`, `Vagas disponíveis: 0`, `Pendentes: 0` (em até 10 s no estado integrada); repetido com evento novo | C9 |
| AT-10 | [INV-2] | Dois ou mais check-ins simultâneos do mesmo código: `Check-ins: 1` | C10 |
| AT-11 | [INV-2] | Cancelar com pendente e resposta tardia do gateway: ingresso continua `cancelled`, painel `Confirmados: 0`, receita `R$ 0,00` | C11 |
| AT-12 | [R13] [INV-6] [F02->F10] | B, participante e visitante não veem nome, números nem ingressos; A vê tudo; sem rota própria do painel | C12 |
| AT-13 | [F03->F10] | A seção aparece na página de gestão de rascunho, publicado e cancelado; nada de `src/events/` é editado | C13 |
| AT-14 | [F04->F10] | Cada número bate com a consulta direta aos ingressos (mistura de todos os status e de check-ins, inclusive estornado checado) | C14 |
| AT-15 | formato | Reais com ponto de milhar e vírgula (`R$ 1.234,56`, `R$ 0,01`) | C15 |
| AT-16 | gateway real (integrada) | Cartão `0001` vira Confirmados em até 5 s; `0002` vira recusado e libera a vaga; `0003` fica Pendentes até 30 a 40 s | C16 |
| AT-17 | gates | `npm run gates` passa e lista `tests/dashboard/` | C17 |

## 8. Traceability and Invariants

### Rule coverage

| Rule / Invariant | Satisfied by | Black-box test (HTTP/UI/sonda) |
|------------------|--------------|--------------------------------|
| `[R12]` painel com seis números, vitrine e API juntas, definições do brief | `calcularPainel` (agrega todos os canais, sem filtrar por `channel`) + seção `painel` | AT-01 a AT-05, AT-14, AT-15: `painel_mostra_seis_rotulos`, `exemplo_350_reais`, `checkin_incrementa_checkins_nao_reduz_confirmados`, `vitrine_e_api_juntas`, `recusado_fora_de_confirmados_e_receita`, `painel_bate_com_ingressos_f04` (C1 a C5, C14, C15) |
| `[R13]` painel do evento de outro organizador não é exibido | seção só roda depois da guarda de F02 em F03; sem rota própria | AT-12: `outro_organizador_participante_visitante_nao_veem_numeros` (C12) |
| `[R03]` mudança de preço só vale para compras seguintes (lado da Receita) | `receitaCentavos` soma `pricePaidCents` gravado (INV-3 de F04) | AT-06: `receita_usa_preco_gravado` (C6) |
| `[R05]` vagas disponíveis (zero em cancelado) | `vagasDisponiveis` de F04 | AT-01, AT-05, AT-08, AT-09 (C1, C5, C8, C9) |
| `[R08]` recusa libera a vaga e não entra na receita | `declined` não é confirmado nem ocupa vaga | AT-05 (C5) |
| `[R10]` check-in (lado do painel) | `checkins` = confirmados com `checkedIn` | AT-03, AT-10 (C3, C10); mensagens do check-in: **covered by F09** |
| `[R11]` cancelamento (lado do painel) | estornados = `refunded`; confirmados/check-ins/receita só de `confirmed` | AT-08, AT-11 (C8, C11); o cancelamento em si: **covered by F11** |
| `[R04]` página de gestão com URL próprio | seção entra na página de F03; sem rota nova | AT-13 (C13) |
| `[R06]` `[R07]` (consumidas indiretamente) | vagas e `sold_out` são de F04 | AT-09 (C9) |
| `[INV-1]` (consumida) | `vagasDisponiveis` de F04 | AT-05, AT-09 (C5, C9) |
| `[INV-2]` (consumida) | o painel só lê status/`checkedIn` gravados por `transicionarIngresso`/`marcarCheckIn` | AT-10, AT-11 (C10, C11) |
| `[INV-3]` (consumida) | soma do preço gravado | AT-06 (C6) |
| `[INV-4]` (**dona**) | `calcularPainel` | AT-02, AT-03, AT-05, AT-08, AT-14 (C2, C3, C5, C8, C14) |
| `[INV-6]` (consumida) | guarda `exigirDonoDoEvento` já aplicada na rota de F03 | AT-12 (C12) |

`[R01]`, `[R02]`, `[R09]` e `[INV-5]`, `[INV-7]`, `[INV-8]` não são tocadas por F10.

### Owned invariants

**INV-4: definições do painel (dono: F10).**
- Módulo único: `src/dashboard/painel.ts`. Contrato público: `calcularPainel(db, eventoId): Painel | null` (Seção 5.1). As definições de Confirmados, Pendentes, Check-ins, Receita e Estornados existem somente ali; Vagas disponíveis delega a F04.
- Mecanismo: uma única transação de leitura (instantâneo do SQLite em WAL) que relê o evento, lista os ingressos do evento e agrega em memória; Check-ins só olha `confirmed` com `checkedIn`; Receita só soma `pricePaidCents` de `confirmed`. Como nenhuma métrica é armazenada e tudo vem do mesmo instante, nenhum ingresso aparece em dois números incompatíveis (por exemplo Confirmados e Estornados) e o painel nunca "lembra" um valor antigo.
- Não é permitido a F09 e F11 manter contagem própria de check-ins, confirmados ou estornados: se precisarem dos números, chamam `calcularPainel`.

### Consumed invariants

| Invariante | Contrato do dono que F10 chama | Declaração |
|------------|--------------------------------|------------|
| INV-1 (F04) | `vagasDisponiveis(db, evento)` e `STATUS_OCUPAM_VAGA` indiretamente | F10 não recalcula vagas ocupadas nem disponíveis. |
| INV-2 (F04) | leitura de `status` e `checkedIn` gravados só por `transicionarIngresso` e `marcarCheckIn` | F10 não escreve em `tickets` e não decide transições. |
| INV-3 (F04) | `pricePaidCents` por ingresso (`listarIngressosDoEvento`) | F10 não recalcula preço: nunca usa `events.price_cents` para a receita. |
| INV-6 (F02) | `exigirDonoDoEvento(c, evento)` já aplicada pela rota `GET /organizer/events/:eventId` de F03 | F10 não reimplementa a guarda nem cria rota. |

### Interaction scenarios

| Cenário (PRD) | Resultado observável |
|---------------|----------------------|
| `[INV-1]` 30 compras simultâneas pela API, lotação 5 | painel: `Confirmados: 5`, `Vagas disponíveis: 0`, `Pendentes: 0` em até 10 s; com evento novo, o mesmo |
| `[INV-1]` recusa do gateway libera vaga | `Vagas disponíveis` volta a subir; recusado fora de Confirmados e da Receita |
| `[INV-1]` cancelar enquanto compras chegam | `Vagas disponíveis: 0` e nenhum Pendentes novo depois do cancelamento |
| `[INV-2]` cancelar com pendente e resposta do gateway tardia | ingresso continua `cancelled`; painel não o conta como confirmado nem na receita |
| `[INV-2]` dois check-ins simultâneos | `Check-ins: 1` |
| `[INV-3]` R$ 100,00 → R$ 150,00 → R$ 150,00 | `Receita: R$ 250,00`; preço antigo nunca reaplicado |
| `[INV-4]` check-in e depois cancelamento | antes: continua em Confirmados e conta em Check-ins; depois: vira Estornado, sai de Confirmados, de Check-ins e da Receita |
| `[INV-6]` B, participante e visitante abrem a URL de gestão de E1 | sem nome, números ou ingressos; A, de volta, vê tudo |
