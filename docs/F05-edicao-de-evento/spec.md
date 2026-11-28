# Spec: F05 Edição de Evento

Complexidade: **simple** (5 arquivos novos de código, 1 rota POST, 1 seção da página de gestão, nenhuma migração, nenhuma tabela nova; 2 funções de F04 e 1 validador de F03 reutilizados). Feature de domínio e interface, Wave 5 (paralela a F06 a F10).

## 1. Technical Overview

**What:** a seção "Editar evento" da página de gestão `/organizer/events/{eventId}` e a rota que a recebe (`POST /organizer/events/{eventId}/edit`). O organizador dono altera nome, data e hora de início, local, lotação e preço de um evento em rascunho ou publicado; evento cancelado não é editável (a seção some e o envio direto é recusado com `403`). A seção é um arquivo `*.secao.tsx` descoberto por diretório (contrato de F03); nenhum arquivo de F01, F02, F03 ou F04 é editado, exceto uma linha em `src/routes/index.ts` (ponto de contato previsto da Wave 5).

**Why:** F05 é só orquestração. As regras que ela exige pertencem a outros donos: R01 é de F03 (`validarCamposEvento`), a checagem R03 de lotação é de F04 (`alterarLotacao`, INV-1) e a propriedade do evento é de F02 (`exigirDonoDoEvento`, INV-6). O valor técnico da feature é aplicar as quatro mudanças de forma **atômica** (tudo ou nada), sem recontar vagas, sem tocar no preço já gravado nos ingressos (INV-3) e sem deixar uma edição concorrente com um cancelamento ou com uma compra produzir estado incoerente.

**Scope:**

Included:
- Seção "Editar evento" (formulário pré-preenchido, mensagem `Evento atualizado`, erros por campo preservando os valores digitados); em evento cancelado, a seção é substituída por `Evento cancelado: não pode ser editado`.
- `POST /organizer/events/{eventId}/edit`: ordem área (F02) -> carregar evento -> guarda de dono (F02) -> evento cancelado (`403`) -> validação R01 (F03) -> gravação atômica (lotação por `alterarLotacao` de F04).
- Mudança de preço vale só para compras seguintes: F05 altera apenas `events.price_cents`; o preço pago de cada ingresso (gravado por F04 na reserva) nunca é tocado.
- Registro da rota em `src/routes/index.ts` (uma linha).

Excluded (outras features): validação R01 (F03), contagem de vagas e checagem R03 (F04), guarda de acesso (F02), publicação (F03), cancelamento (F11), painel e Receita (F10), vitrine e API (F07, F08). F05 **não** muda status do evento, não cria rota GET própria e não tem migração.

**Consumes (PRD):**
- F02: `exigirDonoDoEvento(c, evento)`, `usuarioAtual(c)`, `exigirOrganizador` (já montado em `/organizer/*`), `errorPage`, `Layout`, `htmlResponse`.
- F03: tipo `Evento`, `buscarEventoPorId`, `validarCamposEvento` (R01) e `CAMPOS_EVENTO`, `formatarReais`, `paraCampoDataHora`, `rotuloStatus`, `obterSecoes`/`renderizarSecoes`/`gestaoPage` (para re-renderizar a página com erros), contrato de seção (`secao = { id, ordem, renderizar }`).
- F04: `alterarLotacao(db, eventoId, n)` (R03 sob o mesmo bloqueio da reserva) e, só nos testes, `comprar`, `transicionarIngresso`, `vagasDisponiveis`.

**Provides (PRD):** F05 não tem bloco Provides nem é dona de invariante.

### Assumptions e Decisions (auto-aceitas em modo batch; revisar e corrigir se necessário)

Escopo: **full scope, sem divisão Core/Full** no PRD para F05 (política Auto-Accept, linha "Scope"). Dependências F02/F03/F04 implementadas (avisos de dependência e de fundação ignorados).

| # | Decisão (o PRD não fixa) | Origem / linha da política |
|---|---------------------------|----------------------------|
| A1 | Rota de envio: `POST /organizer/events/{eventId}/edit` (irmã de `/publish`). Sem rota `GET` própria: o formulário vive na página de gestão. Corpo `application/x-www-form-urlencoded` com os campos `name`, `startsAt`, `location`, `capacity`, `price` (mesmos nomes de `CAMPOS_EVENTO` de F03). Campos extras (`id`, `status`, `organizerId`, `priceCents`, `pricePaidCents`) nunca são lidos. | Partial PRD spec; padrão de F03 (`/publish`) |
| A2 | Ordem de decisão do `POST`: (1) middleware de F02 (visitante `302 /login`, participante `403`); (2) carregar evento; (3) `exigirDonoDoEvento` (`404` para inexistente e alheio, resposta idêntica); (4) evento `cancelled` -> `403` com a página de gestão contendo `Evento cancelado: não pode ser editado`; (5) validação R01; (6) gravação atômica. Organizador B em evento cancelado de A recebe `404`, nunca `403` (a guarda de dono vem antes e não vaza o estado). | PRD Error Handling + INV-6 |
| A3 | Sucesso: `303` para `/organizer/events/{eventId}?edicao=ok` (post-redirect-get). A seção lê `c.req.query('edicao') === 'ok'` e mostra `Evento atualizado` (elemento `role="status"`); recarregar a página sem o parâmetro não repete a mensagem. | Partial PRD spec ("sucesso mostra Evento atualizado"); padrão de F03 (`303` após criar) |
| A4 | Erro de validação: `422` com a página de gestão completa re-renderizada (todas as seções), o formulário com os valores **digitados** e a mensagem do campo em `<p class="field-error">` ao lado dele. A página mostra o evento como está no banco (nada foi alterado). Para o `POST` entregar o estado ao arquivo da seção sem editar arquivos de F03, o módulo de edição guarda o estado em um `WeakMap` indexado pelo `Context` da requisição (`estadoEdicao`), lido pela seção durante `renderizarSecoes`. | Partial PRD spec; padrão de F03 (422 + valores preservados) |
| A5 | Rótulo e identificação: título da seção `Editar evento`; rótulos `Nome`, `Data e hora de início`, `Local`, `Lotação`, `Preço (R$)` (como em F03); ids de campo com prefixo `edit-` (`edit-name`, ...) para não colidir com outras seções; botão `Salvar alterações`; `<form method="post" action="/organizer/events/{eventId}/edit">`. Id da seção `edicao`, ordem `20` (sugestão do AGENTS.md). | Partial PRD spec; AGENTS.md (ordem de seções) |
| A6 | Pré-preenchimento: nome e local como gravados; data por `paraCampoDataHora` (relógio de parede em `-03:00`, formato `datetime-local`); lotação inteira; preço em reais com vírgula e duas casas (`100,00`) por um pequeno formatador local `centavosParaCampo` (F03 só expõe `formatarReais`, com `R$ `; F05 não edita `src/events/format.ts`). | Padrão de F03; "não edite src/events/*" |
| A7 | A data precisa estar no futuro **em toda edição**, mesmo que o organizador não a tenha alterado: evento publicado cujo início já passou só pode ser salvo com uma nova data futura (`A data de início precisa estar no futuro`). É a leitura literal de R01 ("ao criar e ao editar"). | R01 (brief); decisão de simplicidade |
| A8 | Gravação atômica de ponta a ponta: um `db.transaction(...).immediate()` externo (BEGIN IMMEDIATE) relê o evento, recusa `cancelled`, chama `alterarLotacao` somente se a lotação enviada difere da gravada, e então faz um único `UPDATE events SET name, starts_at, location, price_cents WHERE id = ? AND status <> 'cancelled'` exigindo `changes = 1`. Qualquer recusa lança um sentinela que desfaz tudo (rollback): se a lotação é rejeitada, nome, data, local e preço do mesmo envio **também não** são gravados. A chamada interna a `alterarLotacao` (que abre a própria transação imediata) vira SAVEPOINT por ser aninhada (comportamento do better-sqlite3); o teste de unidade `atualizar_lotacao_aninhada_vira_savepoint` prova isso. Se o implementador constatar que o aninhamento não se comporta assim, a alternativa aceita é: chamar `alterarLotacao` primeiro e, se o `UPDATE` seguinte não afetar a linha (cancelamento concorrente), devolver `403` (a lotação pode ter mudado; documentar no handoff). | Technical decision; INV-1/INV-5 sob concorrência |
| A9 | Lotação igual à gravada não chama `alterarLotacao` (nada a checar; `ocupadas <= lotação` já vale). Lotação diferente (maior ou menor) sempre passa por ela, que é a única dona de R03. F05 nunca lê `vagasOcupadas` para decidir; só usa o `ocupadas` devolvido por `alterarLotacao` para montar a mensagem. | PRD ("nunca recalculada aqui"); AGENTS.md |
| A10 | Mensagem de lotação abaixo das ocupadas: exatamente `A lotação não pode ser menor que as vagas ocupadas (<n>)` com `<n>` = `ocupadas` de `alterarLotacao`, no campo lotação, `422`. Motivo `lotacao_invalida` (inalcançável após R01) vira a mensagem de lotação de R01; `evento_cancelado` vira `403` (A2); `nao_encontrado` vira `404` (`errorPage` `Evento não encontrado`). | PRD Error Handling; contrato de F04 (`alterarLotacao`) |
| A11 | Sem alteração real (valores idênticos aos gravados): ainda é sucesso (`303` e `Evento atualizado`), o `UPDATE` é idempotente. Nome e local recebem `trim` (R01 de F03). Valores com HTML são escapados na renderização (JSX do Hono), nunca interpretados. | Partial PRD spec |
| A12 | Corpo ilegível, ausente ou de outro `Content-Type`: tratado como formulário vazio (`corpoDoForm` como em F03) -> `422` com `Campo obrigatório` nos cinco campos, nunca `500`. | Padrão de F03 |
| A13 | Anti-CSRF e cookies: herdados do middleware `checarOrigem` e da sessão de F02; F05 não adiciona token. | Padrão do código (F02) |
| A14 | Edição de rascunho é permitida e **não** muda o status: rascunho continua fora da vitrine e da API, publicado continua publicado (INV-5 é de F03; F05 nunca escreve `status`). | PRD Capabilities ("rascunho ou publicado") |
| A15 | Nenhuma dependência nova, nenhuma migração, nenhuma variável de ambiente. O gatilho `trg_events_lotacao_minima` de F04 permanece como rede de segurança no banco; F05 não depende dele para a regra. | Codebase (0004) |

## 2. Architecture Impact

Componentes afetados:
- `src/events/edit/edicao.secao.tsx` (novo): seção da página de gestão (formulário, mensagens, estado de erro).
- `src/events/edit/routes.tsx` (novo): `registrarEdicao(app)` com o `POST .../edit`.
- `src/events/edit/atualizar.ts` (novo): `atualizarEvento(db, eventoId, valor)`, a transação atômica da A8.
- `src/events/edit/estado.ts` (novo): `estadoEdicao` (`WeakMap<Context, EstadoEdicao>`) e o formatador `centavosParaCampo`.
- `src/routes/index.ts` (modificado, uma linha): `registrarEdicao(app); // F05`.
- Reutilizados sem alteração: `src/identity/guards.ts`, `src/events/{validation,repository,sections,views,format,model}.ts`, `src/tickets/seats.ts`.

```mermaid
graph TD
    U["Organizador"] --> G["GET /organizer/events/:id"]
    G --> P["gestaoPage (F03)"]
    P --> S["edicao.secao.tsx"]
    U --> R["POST /organizer/events/:id/edit"]
    R --> M["exigirOrganizador (F02, middleware)"]
    M --> O["exigirDonoDoEvento (F02)"]
    O --> V["validarCamposEvento (F03, R01)"]
    V --> A["atualizarEvento (F05)"]
    A --> L["alterarLotacao (F04, R03)"]
    A --> DB["SQLite events"]
    R --> E["estadoEdicao (WeakMap)"]
    E --> S
```

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Atomicidade da edição | Transação externa imediata com rollback por sentinela; `alterarLotacao` aninhada (savepoint) | Chamar `alterarLotacao` e depois um `UPDATE` separado | Mais uma camada de transação, mas "tudo ou nada" e sem janela de cancelamento entre as duas escritas |
| Checagem R03 | Delegar a `alterarLotacao` de F04 (sob o bloqueio da reserva) | Comparar com `vagasOcupadas` em F05 | Perde-se a mensagem "pré-validada", ganha-se INV-1 sem corrida; contagem em um único lugar |
| Mostrar erros e sucesso | 422 com página completa + `WeakMap` por requisição; sucesso por PRG com `?edicao=ok` | Exportar helper de F03 ou editar `routes.tsx` de F03 | Estado em memória por requisição (sem vazamento: `WeakMap`), zero edição de arquivos de outras features |
| Preço | Só `events.price_cents`; ingressos intocados | Atualizar também ingressos pendentes | INV-3: o preço pago é o do instante da reserva, mesmo que a confirmação chegue depois da mudança |
| Evento cancelado | Guarda no `POST` (403) e na seção (mensagem), mais a condição `status <> 'cancelled'` no `UPDATE` | Só esconder o formulário | Defesa em profundidade; resiste a cancelamento concorrente e a envio direto |

## 4. Component Overview

**Backend / Frontend (servidor renderiza HTML):**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/events/edit/atualizar.ts` | New | Gravação atômica da edição | Transação imediata; recusa cancelado; delega lotação a `alterarLotacao`; `UPDATE` condicional dos demais campos; devolve união `ok` / `cancelado` / `abaixo_das_ocupadas {ocupadas}` / `nao_encontrado` |
| `src/events/edit/routes.tsx` | New | `POST /organizer/events/:eventId/edit` | Ordem da A2; ler só os cinco campos; mapear resultado para `303`, `422`, `403`, `404`; re-renderizar a página de gestão |
| `src/events/edit/edicao.secao.tsx` | New | Seção `edicao` (ordem 20) | Formulário pré-preenchido; `Evento atualizado`; erros por campo; substituição por `Evento cancelado: não pode ser editado` |
| `src/events/edit/estado.ts` | New | Estado por requisição e formatação de campo | `estadoEdicao` (valores digitados e erros); `centavosParaCampo` |
| `src/routes/index.ts` | Modified | Registro das rotas | Uma linha `registrarEdicao(app)` |

**Database:** nenhuma migração (A15). Tabelas lidas/escritas: `events` (colunas `name`, `starts_at`, `location`, `capacity`, `price_cents`; `capacity` só via `alterarLotacao`).

## 5. API Contracts

### 5.1 `POST /organizer/events/{eventId}/edit`

- **Autenticação:** sessão de organizador (middleware de F02 em `/organizer/*`) + dono do evento (`exigirDonoDoEvento`).
- **Content-Type:** `application/x-www-form-urlencoded`.

**Request:**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `name` | string | Yes | R01 de F03: 1 a 120 caracteres após `trim` | Nome |
| `startsAt` | string | Yes | R01: `YYYY-MM-DDTHH:mm` em `-03:00` (ou com deslocamento), futuro | Início |
| `location` | string | Yes | R01: 1 a 200 caracteres | Local |
| `capacity` | string | Yes | R01: inteiro >= 1 (máx. 100000); R03 por `alterarLotacao` | Lotação |
| `price` | string | Yes | R01: reais > 0, até 2 casas, vírgula ou ponto | Preço |

**Request Example:**
```
name=Jazz+no+Por%C3%A3o+II&startsAt=2026-12-20T21%3A00&location=Rua+das+Flores%2C+10&capacity=3&price=150%2C00
```

**Responses:**

| Situação | HTTP | Corpo / efeito |
|----------|------|----------------|
| Sucesso | `303` | `Location: /organizer/events/{eventId}?edicao=ok`; evento atualizado; ao seguir, a página contém `Evento atualizado` e os novos valores (`Lotação: 3`, `Preço: R$ 150,00`) |
| Campo inválido (R01) | `422` | Página de gestão com a mensagem de cada campo inválido (todas de uma vez) e os valores digitados; nada alterado |
| Lotação menor que as ocupadas | `422` | Mesma página, no campo lotação: `A lotação não pode ser menor que as vagas ocupadas (<n>)`; nada alterado (nem os outros campos do mesmo envio) |
| Evento cancelado (dono) | `403` | Página de gestão com `Evento cancelado: não pode ser editado`; nada alterado |
| Evento inexistente ou de outro organizador | `404` | `errorPage` `Evento não encontrado`, sem nome nem números; resposta idêntica nos dois casos |
| Participante | `403` | `Acesso restrito a organizadores` (F02) |
| Visitante | `302` | `Location: /login` (F02) |
| Falha interna | `500` | nada gravado (rollback) |

**Mensagens de campo (vindas de F03, exatas):** `Campo obrigatório`; `A data de início precisa estar no futuro`; `Data e hora inválidas`; `A lotação deve ser um número inteiro maior ou igual a 1`; `A lotação máxima é 100000`; `O preço deve ser maior que zero`; `O preço deve ter no máximo 2 casas decimais`; `O preço máximo é R$ 1.000.000,00`; `O nome deve ter no máximo 120 caracteres`; `O local deve ter no máximo 200 caracteres`.

### 5.2 Seção "Editar evento" (parte da página `GET /organizer/events/{eventId}`)

- Evento `draft` ou `published`: `<section id="edicao">` com `<h2>Editar evento</h2>`, o formulário da 5.1 pré-preenchido (A6), `Evento atualizado` quando `?edicao=ok`, e o botão `Salvar alterações`.
- Evento `cancelled`: `<section id="edicao">` com apenas `Evento cancelado: não pode ser editado` (nenhum `<form>` com `action` terminando em `/edit`).
- Nunca aparece para quem não é o dono (a página inteira responde `404` antes de renderizar seções).

### 5.3 Contrato interno (módulo `src/events/edit`)

`atualizarEvento(db, eventoId, valor)` com `valor = { name, startsAt, location, capacity, priceCents }` (saída de `validarCamposEvento`) devolve `{ ok: true }`, `{ ok: false, motivo: 'cancelado' }`, `{ ok: false, motivo: 'nao_encontrado' }` ou `{ ok: false, motivo: 'abaixo_das_ocupadas', ocupadas }`. Lança em falha inesperada (rollback já aplicado).

## 6. Data Model

Nenhuma mudança de esquema. Colunas de `events` tocadas por F05: `name`, `starts_at` (instante UTC ISO `...Z`), `location`, `price_cents` (via `UPDATE` condicional) e `capacity` (somente via `alterarLotacao`). Colunas que F05 **nunca** escreve: `id`, `organizer_id`, `status`, `created_at`, `published_at`, `cancelled_at` e qualquer coluna de `tickets`/`payments`. Redes de segurança já existentes no banco: `ck_events_*` (domínio), `trg_events_status_transition`, `trg_events_owner_immutable`, `trg_events_lotacao_minima` (F04), `trg_tickets_imutaveis` (preço pago imutável).

## 7. Testing Strategy

Testes do implementador (Vitest, banco temporário como em `tests/events/http.test.ts`); são adicionais aos black-box abaixo.

| Test File | Test Type | Target | Coverage Goal |
|-----------|-----------|--------|---------------|
| `tests/events/edit/atualizar.test.ts` | Unit (banco) | `atualizarEvento` | 90% |
| `tests/events/edit/estado.test.ts` | Unit | `centavosParaCampo`, `estadoEdicao` | 90% |
| `tests/events/edit/secao.test.ts` | Unit/Integration | `edicao.secao.tsx` com contexto montado | 85% |
| `tests/events/edit/http.test.ts` | Integration (`app.request`) | `POST .../edit` e página de gestão | 85% |
| `tests/events/edit/concorrencia.test.ts` | Integration (processos) | edição x compras, edição x edição | caminhos críticos |

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `atualizar_grava_quatro_campos_e_lotacao` | Edição válida | linha atualizada; `status`, `organizer_id` iguais |
| `atualizar_lotacao_aninhada_vira_savepoint` | `alterarLotacao` dentro da transação externa | rejeição desfaz também nome/preço do mesmo envio |
| `atualizar_lotacao_igual_nao_chama_alterar` | Lotação inalterada | sucesso sem `alterarLotacao` (espiao) |
| `atualizar_abaixo_das_ocupadas_devolve_n` | 2 pendentes, lotação 1 | `abaixo_das_ocupadas` com `ocupadas` 2; nada gravado |
| `atualizar_igual_as_ocupadas_aceita` | 2 pendentes, lotação 2 | `ok` |
| `atualizar_cancelado_recusa_sem_gravar` | Evento `cancelled` | `cancelado`; linha intacta |
| `atualizar_inexistente` | id inexistente | `nao_encontrado` |
| `atualizar_nao_toca_ingressos` | Mudar preço com ingresso pendente | `price_paid_cents` do ingresso inalterado |
| `centavos_para_campo_formata_virgula` | 10000, 15050, 5 | `100,00`, `150,50`, `0,05` |
| `secao_rascunho_e_publicado_mostram_formulario_preenchido` | Render | valores, `datetime-local`, botão |
| `secao_cancelado_mostra_mensagem_sem_form` | Render | `Evento cancelado: não pode ser editado`; sem `<form>` |
| `secao_mostra_evento_atualizado_so_com_query` | `?edicao=ok` | mensagem presente só com o parâmetro |
| `secao_escapa_html_no_valor` | Nome com `<script>` | escapado |
| `http_edicao_valida_303_e_pagina_reflete` | POST completo | `303` + `Location`; GET mostra novos valores |
| `http_validacao_422_preserva_valores_e_nao_grava` | Vários campos inválidos | todas as mensagens; valores digitados; banco intacto |
| `http_data_passada_rejeitada` | Data de ontem | `A data de início precisa estar no futuro` |
| `http_lotacao_abaixo_das_ocupadas_mensagem_exata` | 2 ocupadas, lotação 1 | `...vagas ocupadas (2)`; 422; nome do mesmo envio não gravado |
| `http_cancelado_403_e_mensagem` | Dono em evento cancelado | `403`; mensagem; banco intacto |
| `http_outro_organizador_404_igual_ao_inexistente` | B em evento de A e id falso | corpos idênticos; sem nome |
| `http_participante_403_visitante_302` | Papéis | `403` / `302 /login` |
| `http_campos_extras_ignorados` | `status`, `organizerId`, `priceCents` | colunas inalteradas |
| `http_corpo_vazio_422_nunca_500` | Sem campos / JSON | 5x `Campo obrigatório` |
| `concorrencia_edicao_x_compras_nunca_excede` | Rajada de compras + edição de lotação | `ocupadas <= capacity` sempre |
| `concorrencia_edicao_x_cancelamento` | `UPDATE status` simulado durante a edição | edição `ok` antes ou `cancelado` depois; nunca meio-gravado |

### Black-box acceptance tests (HTTP/UI; usados pelo avaliador via `contract.md`)

Especificados só em termos de requisições, respostas e texto visível. Cada um tem item em `contract.md` (C1 a C20; C21 são os gates).

| Black-box test | Cobre | Item |
|----------------|-------|------|
| `bb_form_preenchido_e_campos` | `[R04]` seção na página de gestão | C1 |
| `bb_edicao_valida_atualiza_pagina_e_banco` | `[F03->F05]`, `[R01]` | C2 |
| `bb_data_passada_rejeitada_futura_aceita` | `[R01]` | C3 |
| `bb_validacao_por_campo_preserva_valores` | `[R01]` | C4 |
| `bb_lotacao_abaixo_das_ocupadas_rejeitada` | `[R03]`, `[F04->F05]`, `[INV-1]` | C5 |
| `bb_lotacao_maior_aceita_e_vagas_refletem` | `[R03]`, `[F04->F05]` | C6 |
| `bb_recusa_libera_vaga_e_permite_reduzir` | `[INV-1]` | C7 |
| `bb_preco_so_vale_para_compras_seguintes` | `[R03]`, `[INV-3]` | C8 |
| `bb_evento_cancelado_nao_edita` | `[R11]` | C9 |
| `bb_acesso_cruzado_404_403_302` | `[R13]`, `[INV-6]`, `[F02->F05]` | C10 |
| `bb_status_inalterado_e_campos_extras_ignorados` | `[R02]`, `[INV-5]` | C11 |
| `bb_edicao_concorrente_com_compras` | `[INV-1]`, `[R07]` | C12 |
| `bb_edicoes_simultaneas` | atomicidade | C13 |
| `bb_edicao_persiste_apos_reinicio` | persistência | C14 |
| `bb_vitrine_e_api_refletem_edicao` | `[F03->F05]`, `[F04->F05]` (integrada) | C15 |
| `bb_pagina_de_gestao_preserva_outras_secoes` | pontos de extensão de F03 | C16 |
| `bb_corpo_vazio_e_outro_content_type_422` | robustez | C17 |
| `bb_html_no_nome_escapado` | segurança | C18 |
| `bb_origem_cruzada_recusada` | `[F02]` anti-CSRF | C19 |
| `bb_data_ja_passada_exige_nova_data` | `[R01]` (A7) | C20 |

## 8. Traceability and Invariants

### Rule coverage

| Rule | Satisfied by | Black-box test (HTTP/UI) |
|------|--------------|--------------------------|
| `[R01]` | `validarCamposEvento` de F03 sobre os cinco campos em toda edição (A7); F05 não reescreve a regra | `bb_data_passada_rejeitada_futura_aceita`, `bb_validacao_por_campo_preserva_valores`, `bb_data_ja_passada_exige_nova_data` |
| `[R02]` | F05 nunca escreve `status`; rascunho edita sem publicar (A14) | `bb_status_inalterado_e_campos_extras_ignorados` |
| `[R03]` | Lotação por `alterarLotacao` de F04; preço só em `events.price_cents` | `bb_lotacao_abaixo_das_ocupadas_rejeitada`, `bb_lotacao_maior_aceita_e_vagas_refletem`, `bb_preco_so_vale_para_compras_seguintes` |
| `[R04]` | Seção dentro da página `/organizer/events/{eventId}`, `POST` no mesmo prefixo | `bb_form_preenchido_e_campos` |
| `[R05]` | Vagas só lidas de F04 (via reflexo em `availableSeats`/vagas) | `bb_lotacao_maior_aceita_e_vagas_refletem`, `bb_recusa_libera_vaga_e_permite_reduzir` |
| `[R07]` | Edição concorrente com compras sem exceder lotação (reserva e `alterarLotacao` sob o mesmo bloqueio) | `bb_edicao_concorrente_com_compras` |
| `[R11]` (parte: não editar cancelado) | `403` + seção substituída + `UPDATE` condicional | `bb_evento_cancelado_nao_edita` |
| `[R13]` | `exigirDonoDoEvento` antes de qualquer leitura de corpo | `bb_acesso_cruzado_404_403_302` |

### Owned invariants

F05 **não é dona de nenhuma invariante** (PRD, Shared Invariants). Nada a expor.

### Consumed invariants

| Invariante | Owner e contrato chamado | Mecanismo / declaração |
|------------|--------------------------|------------------------|
| INV-1 (vagas, R03 atômica) | F04: `alterarLotacao(db, eventoId, n)` -> `{ ok: true, lotacao }` ou `{ ok: false, motivo, ocupadas? }` | Sob o mesmo `BEGIN IMMEDIATE` da reserva; F05 a chama dentro da própria transação (savepoint). **Esta feature não recalcula vagas ocupadas nem compara lotação com ocupadas.** |
| INV-3 (preço pago) | F04: o preço pago é gravado em `tickets.price_paid_cents` na reserva e é imutável (`trg_tickets_imutaveis`) | F05 só escreve `events.price_cents`; nunca toca `tickets`. **Esta feature não recalcula nem regrava preço pago.** |
| INV-5 (evento vendável) | F03: `eventoVendavel` | F05 nunca escreve `status`; edição de rascunho não o torna vendável e edição de publicado não o altera. **Não recalcula vendabilidade.** |
| INV-6 (acesso/propriedade) | F02: `exigirDonoDoEvento(c, evento)` e middleware `exigirOrganizador` | Chamado antes de ler o corpo; `404` idêntico para inexistente e alheio. **Não compara `organizerId` com o usuário em lugar algum.** |

### Interaction scenarios

| Cenário (PRD) | Resultado observável |
|---------------|----------------------|
| `[INV-1]` lotação 2 com 2 pendentes: reduzir para 1; cai uma recusa; reduzir de novo | 1ª tentativa `422` com `(2)`; após a recusa (F06 ou simulada) a mesma edição é aceita (`303`) e nova compra é aceita/recusada conforme as vagas |
| `[INV-1]` compra simultânea à redução de lotação | Em todos os desfechos `ocupadas <= capacity`; edição aceita implica `capacity` novo e ocupadas <= novo, edição rejeitada implica `capacity` antiga |
| `[INV-3]` compra a R$ 100,00, edição para R$ 150,00, compra a R$ 150,00 | `price_paid_cents` 10000 e 15000; o primeiro nunca vira 15000, nem após confirmação; Receita R$ 250,00 (F10) |
| `[INV-5]` editar rascunho / publicado | status e visibilidade na vitrine/API não mudam |
| `[INV-6]` B abre/edita evento de A; participante; visitante | `404` / `403` / `302 /login`, sem dados, sem alteração |
| `[R11]` evento cancelado | seção substituída; `POST` `403`; sem alteração |
| Edição simultânea ao cancelamento | desfecho único: edição aplicada antes do cancelamento ou recusada (`403`) depois; nunca evento cancelado com campos meio-editados |
