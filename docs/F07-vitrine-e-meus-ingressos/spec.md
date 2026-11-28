# Spec: F07 Vitrine e Meus Ingressos

Complexidade: **simple** (4 rotas HTTP renderizadas no servidor, 3 arquivos novos de código, nenhuma migração, nenhuma dependência nova, nenhuma integração externa; toda regra de domínio é chamada de F02, F03 e F04). Feature de interface da Wave 5, paralela a F05, F06, F08, F09 e F10; depende de F02, F03 e F04, já integradas. Não é dona de nenhuma invariante compartilhada; consome INV-1, INV-3 e INV-5 e usa a guarda de F02.

## 1. Technical Overview

**What:** a face pública e do participante do produto, em HTML renderizado no servidor (Hono JSX, igual a F02 e F03): (1) a **vitrine** em `/`, aberta a visitantes, listando os eventos vendáveis com nome, data, local, preço em reais e vagas disponíveis, que **substitui a página inicial provisória** de F02; (2) a **página pública do evento** `/events/{eventId}` com o formulário de compra (campo do número do cartão); (3) o **envio da compra** `POST /events/{eventId}/purchase`, restrito a participante, que chama `comprar` de F04 no canal `vitrine` e traduz o resultado em tela; (4) **Meus ingressos** em `/tickets`, restrito a participante, com evento, status (rótulo) e código de cada ingresso do participante, do mais recente ao mais antigo.

**Why:** o brief exige que o visitante veja a vitrine, que o participante compre e acompanhe `pendente -> confirmado/recusado` ao recarregar, e que `Ingressos esgotados` apareça quando não há vaga. Toda a lógica que decide esses resultados já tem dono: "à venda" é de F03 (INV-5), vagas, reserva e preço gravado são de F04 (INV-1, INV-3), a identidade e a guarda `exigirParticipante` são de F02, a mudança de status é de F06 pelo ponto único de F04 (INV-2). F07 só apresenta e encaminha; se recalculasse qualquer uma dessas regras, a vitrine poderia divergir da API de parceiros, do painel e da reserva.

**Scope:**

Included (escopo completo; o PRD não divide F07 em Core e Full):
- Rota `GET /` (vitrine pública) e remoção da página inicial provisória (`paginaInicial` e a rota `/` em `src/app.ts`).
- Rota `GET /events/{eventId}`: dados do evento, vagas disponíveis, formulário de compra ou `Ingressos esgotados`.
- Rota `POST /events/{eventId}/purchase` com `exigirParticipante`: compra de um ingresso, mapeamento dos resultados de `comprar` (`criado`, `invalid_request`, `event_not_available`, `sold_out`, exceção) para respostas.
- Rota `GET /tickets` com `exigirParticipante`: "Meus ingressos".
- Mensagens fixas: `Ingressos esgotados`, `Número de cartão inválido`, `Evento indisponível`.
- Testes do implementador (Vitest) e `handoff.md`.

Excluded (dono em outra feature ou fora de escopo no PRD):
- Cálculo de vagas, reserva, código, preço gravado, transições de status (F04); predicado de vendável e listagem (F03); sessão, login, cadastro e guardas (F02).
- Confirmação ou recusa pelo gateway (F06): F07 só mostra o status que encontra no banco.
- API de parceiros (F08), check-in (F09), painel (F10), cancelamento (F11), edição (F05).
- Busca, filtros, paginação na vitrine, cancelamento ou transferência de ingresso pelo participante, e-mail e notificações (PRD, Out of Scope).

**PRD blocks used:** Consumes (F02, F03, F04), Capabilities, Experience, Error Handling de F07; Section 9 de F07; Cross-Feature `[F02->F07]`, `[F03->F07]`, `[F04->F07]`; Shared Invariants INV-1, INV-3, INV-5 (consumidas).

### Assumptions e Decisions (auto-aceitas em modo batch; revisar e corrigir se necessário)

Escopo: **full scope, sem divisão Core/Full** no PRD para F07 (política Auto-Accept, linha "Scope").

| # | Decisão (o PRD não fixa ou deixa em aberto) | Origem / linha da política |
|---|---------------------------------------------|----------------------------|
| A1 | **Endereços.** O PRD fixa só `/`, `/tickets` e `/login`. A página do evento é `GET /events/{eventId}` (o id de F03, `evt_...`) e a compra é `POST /events/{eventId}/purchase`, corpo `application/x-www-form-urlencoded` com o campo `cardNumber`. Não colide com `/organizer/*` (F03) nem `/api/partner/*` (F08). Cada evento na vitrine é um link `href="/events/{id}"`, o que dá ao avaliador o `id` sem consultar o banco. | Partial PRD specification |
| A2 | **Códigos HTTP** (o PRD fixa só os textos; convenção SSR de F02 A4/A5 e F03 A10): compra criada `303` para `/tickets`; cartão inválido `422` e a página do evento é renderizada de novo com a mensagem; sem vaga `409` com a página do evento e `Ingressos esgotados`; evento indisponível `404`; visitante ou sessão expirada `302` para `/login` (comportamento de `exigirParticipante`); organizador `403` (idem); erro interno `500`. | Partial PRD specification; padrão de F02/F03 |
| A3 | **Visitante vê o formulário.** Na página do evento o visitante vê o mesmo formulário que o participante; ao enviar, a guarda o leva a `/login` (`302`), sem ler o corpo nem criar ingresso. Organizador logado vê os dados do evento sem formulário, com o texto `Contas de organizador não compram ingressos`. Depois do login não há retorno à compra (login vai para `/`, comportamento de F02). | PRD: "visitante é levado a /login"; Partial PRD |
| A4 | **`Ingressos esgotados` no lugar da compra.** Quando `vagasDisponiveis(db, evento)` é 0 (inclui evento cancelado, mas esse nem chega à tela), a vitrine e a página do evento mostram o texto `Ingressos esgotados` e **não** mostram o formulário nem o link de compra. Se a tentativa chega com o evento já esgotado (`sold_out` de `comprar`), a resposta é `409` com a página do evento com `Ingressos esgotados`. A decisão autoritativa é sempre a de `comprar`; o número da tela é só informativo. | PRD R07 (as duas formas) |
| A5 | **`Evento indisponível`.** `GET /events/{id}` e `POST /events/{id}/purchase` de evento inexistente, rascunho ou cancelado respondem `404` com a página de erro `Evento indisponível` (mesma função `errorPage` de F02, mesmo corpo para os três casos: nenhum dado do evento é revelado). Quem decide "vendável" é `eventoVendavel` de F03 (GET) e `comprar` (POST, resultado `event_not_available`). | PRD Error Handling; INV-5 |
| A6 | **Ordem de validação do POST** = a de F04 (corpo inválido, depois indisponível, depois esgotado). Logo cartão inválido em evento indisponível mostra `Número de cartão inválido`, como na API de parceiros do brief. A guarda de papel vem antes de tudo (visitante `302`, organizador `403`). | Brief (ordem de erros), F04 A4 |
| A7 | **Cartão.** Entregue a `comprar` exatamente como veio (sem `trim`, sem remover espaços ou hífens: `4000 0000 0000 0001` é inválido, como o brief define 16 dígitos). Campo ausente, repetido ou não texto vira entrada inválida. O número **nunca** é repetido no HTML de volta (o campo reaparece vazio), nunca é registrado em log nem gravado (F04 grava só o final). | Brief; F04 A7 |
| A8 | **Comprador.** Canal `vitrine`; `participanteId` = id da sessão; e-mail = e-mail da sessão. Qualquer outro campo do corpo (`price`, `priceCents`, `buyerEmail`, `participantId`, `status`, `channel`) é ignorado. O preço cobrado é o que F04 lê do evento sob o bloqueio da reserva (INV-3); a tela não envia nem confirma preço. | INV-3; F04 contrato |
| A9 | **Ordem e conteúdo da vitrine.** A ordem é a de `listarEventosVendaveis` (início crescente, id como desempate); F07 não reordena nem refiltra. Sem paginação (Out of Scope). Estado vazio: `Nenhum evento à venda no momento`. Evento publicado cuja data já passou continua listado (INV-5 é só status; F03 impede data passada na criação e a edição é de F05). | INV-5; Out of Scope |
| A10 | **Formato dos dados.** Data `dd/mm/aaaa hh:mm` dentro de `<time datetime="...-03:00">` (`formatarDataHora`, `formatarInicioIso`), preço `R$ 100,00` (`formatarReais`), vagas como `Vagas disponíveis: N`. Os três formatadores vêm de `src/events/format.ts` (F03 A12, A13). | F03 |
| A11 | **Atualização a cada carregamento.** As páginas `/`, `/events/{id}` e `/tickets` respondem com `Cache-Control: no-store`, e as vagas e os status são lidos do banco em cada requisição (nenhum cache em memória). | PRD Experience |
| A12 | **Meus ingressos.** Fonte: `listarIngressosDoParticipante(db, user.id)` (mais recente primeiro, só canal `vitrine`; compras de API nunca aparecem). Cada ingresso mostra `Evento: <nome>` (com a data), `Status: <rótulo>` (`rotuloStatusIngresso`) e `Código: <código>`. O evento vem de `buscarEventoPorId` (qualquer status, só para exibir; não decide acesso) e é texto simples, não link (evento cancelado não tem página pública). Estado vazio: `Você ainda não comprou ingressos`. O filtro é só o id da sessão: parâmetros de consulta como `participantId` são ignorados. | PRD R09; INV-6 de F02 (não aplicável: guarda de participante) |
| A13 | **Sem idempotência.** Cada `POST` válido é uma compra (R06: um ingresso por compra). O `303` com redirecionamento (post/redirect/get) evita compra duplicada ao recarregar `/tickets`; reenviar o formulário é uma nova compra, por decisão do produto. | R06 |
| A14 | **Erro interno.** Exceção de `comprar` (nada foi criado, F04) vira `500` com a página `Não foi possível concluir a compra. Tente novamente`; nenhuma mensagem de banco ou de pilha vai ao cliente. | Partial PRD; F04 contrato |
| A15 | **Sem tecnologia nova.** Nenhuma migração, dependência, variável de ambiente ou script novo. Cabeçalho do layout (`Meus ingressos` para participante, `Entrar`/`Cadastrar` para visitante) já existe em F02 e é mantido; a página inicial provisória e a rota `/` de `src/app.ts` são removidas e substituídas pela vitrine (sem mudar o layout nem os testes de F02, que só dependem do cabeçalho). | Pattern discovery |
| A16 | **Anti-CSRF** só pela `checarOrigem` já montada por F02 (rejeita `Origin` de outro host em método não seguro); nenhum token novo. | Pattern discovery (F02) |
| A17 | **Estado do ambiente de avaliação.** F06 (gateway) é paralela. Em branch isolada nada resolve o ingresso sozinho: ele fica `pendente` e o avaliador simula a resposta com `npm run -s probe -- transicionar` (F04). Integrada, os prazos do brief valem (2 a 5 s e 30 a 40 s). O contrato registra os dois modos. | Wave 5 |
| A18 | **Padrões de código escolhidos** (conflitos e lacunas): módulo por feature em `src/<pasta>/` com `routes.tsx` e `views.tsx` (F02, F03); função `registrarVitrine(app)` registrada em `src/routes/index.ts`; identificadores ASCII sem acento (AGENTS.md); testes Vitest com `createApp` e `app.request` sobre banco temporário (`tests/events/http.test.ts`). | Pattern discovery; policy "Multiple conflicting patterns" |
| A19 | **Texto contínuo para verificação.** Cada rótulo de dado (`Evento: ...`, `Status: ...`, `Código: ...`, `Local: ...`, `Preço: ...`, `Vagas disponíveis: N`) é impresso como uma única sequência de texto no mesmo elemento, sem marcação interna entre o rótulo e o valor; num bloco de ingresso, a ordem é Evento, Status, Código. Assim, o avaliador acha as strings tanto no navegador quanto removendo as tags do HTML. | Partial PRD specification |

## 2. Architecture Impact

Componentes afetados:
- Novos: `src/vitrine/routes.tsx`, `src/vitrine/views.tsx`; testes em `tests/vitrine/`.
- Modificados: `src/routes/index.ts` (uma linha), `src/app.ts` (remove a rota `/` provisória e o import), `src/web/layout.tsx` (remove `paginaInicial`).
- Chamados, nunca alterados: `src/identity/guards.ts` (`usuarioAtual`, `exigirParticipante`), `src/events/vendavel.ts` (`eventoVendavel`, `listarEventosVendaveis`), `src/events/repository.ts` (`buscarEventoPorId`), `src/events/format.ts`, `src/tickets/purchase.ts` (`comprar`), `src/tickets/seats.ts` (`vagasDisponiveis`), `src/tickets/repository.ts` (`listarIngressosDoParticipante`), `src/tickets/model.ts` (`rotuloStatusIngresso`).

```mermaid
graph TD
    V["Visitante / Participante"] --> R["src/vitrine/routes.tsx"]
    R --> G["exigirParticipante (F02)"]
    R --> E["eventoVendavel / listarEventosVendaveis (F03)"]
    R --> S["vagasDisponiveis (F04)"]
    R --> C["comprar canal vitrine (F04)"]
    R --> L["listarIngressosDoParticipante (F04)"]
    R --> W["views.tsx + Layout (F02)"]
    C --> DB[("SQLite")]
    E --> DB
    S --> DB
    L --> DB
    F6["Worker do gateway (F06)"] -.->|"muda o status via F04"| DB
```

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Quem decide vendável e esgotado na compra | `comprar` de F04 decide tudo sob o bloqueio; a tela só mapeia o resultado | Conferir `eventoVendavel`/vagas na rota antes de chamar `comprar` | Aceita um carregamento a mais para renderizar a resposta, mas elimina a janela entre "conferir" e "reservar" (INV-1, INV-5) |
| Esgotado na tela | Mostrar `Ingressos esgotados` no lugar do formulário com base em `vagasDisponiveis` (informativo) e também como resposta `409` da tentativa | Só uma das duas formas | O brief aceita ambas; as duas cobrem a página velha e o corrida de última vaga |
| Visitante na compra | Formulário visível a todos; guarda `exigirParticipante` redireciona o envio a `/login` | Esconder o formulário do visitante e mostrar link de login | Reaproveita a guarda de F02 sem nova lógica; o avaliador tem um caminho HTTP único (`POST` sem cookie `302 /login`) |
| Resposta de sucesso | `303` para `/tickets` (post/redirect/get) | Renderizar "Meus ingressos" direto na resposta do POST | Um redirecionamento a mais; recarregar não repete a compra |
| Atualização das vagas | Ler do banco a cada requisição e `Cache-Control: no-store` | Cache curto em memória | Uma consulta por evento por carregamento (volume pequeno), em troca de nunca mostrar vaga velha |

## 4. Component Overview

**Backend / interface (SSR):**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/vitrine/routes.tsx` | New | Rotas `GET /`, `GET /events/:eventId`, `POST /events/:eventId/purchase`, `GET /tickets`; exporta `registrarVitrine(app)` | Aplica `exigirParticipante` no POST e em `/tickets`; chama `comprar` com canal `vitrine`, `participanteId` e e-mail da sessão; mapeia resultados para status e telas; `Cache-Control: no-store`; nunca lê o corpo além de `cardNumber` |
| `src/vitrine/views.tsx` | New | Páginas: vitrine, evento (com formulário, esgotado ou mensagem) e Meus ingressos | Usa `Layout` e `htmlResponse` de F02; formata data, preço e rótulo com os utilitários existentes; escapa todo texto (nome e local de evento vêm de organizadores); campo do cartão sempre vazio |
| `src/routes/index.ts` | Modified | Registro de rotas | Uma linha `registrarVitrine(app)` (conflito trivial de merge esperado na Wave 5) |
| `src/app.ts` | Modified | Aplicação base | Remove `app.get('/', ...)` provisório e o import de `paginaInicial` |
| `src/web/layout.tsx` | Modified | Layout comum | Remove `paginaInicial`; resto intocado |
| `tests/vitrine/http.test.ts` | New | Testes HTTP do implementador | Ver Seção 7 |
| `tests/vitrine/views.test.ts` | New | Testes de apresentação | Escape, formatos, estados vazios |
| `docs/F07-vitrine-e-meus-ingressos/handoff.md` | New | Entrega ao avaliador | Como subir, estado do ambiente (F06 presente ou não), lacunas |

**Database:** nenhuma migração e nenhuma tabela nova (Seção 6).

## 5. API Contracts

Todas as rotas são HTML renderizado no servidor (`text/html; charset=UTF-8`), não JSON. Formulários `application/x-www-form-urlencoded`. Mensagens em português exatamente como abaixo.

### 5.1 Vitrine

- **Method/Path:** `GET /` · **Authentication:** nenhuma (visitante, participante ou organizador; o cabeçalho do layout muda conforme a sessão).
- **Resposta `200`:** `<h1>Eventos</h1>` e uma lista; para cada evento de `listarEventosVendaveis(db)`:

| Elemento visível | Conteúdo |
|------------------|----------|
| Nome | link `<a href="/events/{id}">{nome}</a>` |
| Data | `<time datetime="2099-01-15T21:00:00-03:00">15/01/2099 21:00</time>` |
| Local | `Local: {local}` |
| Preço | `Preço: R$ 100,00` |
| Vagas | `Vagas disponíveis: 2` (`vagasDisponiveis`) quando maior que 0; quando 0, no lugar da compra, o texto `Ingressos esgotados` |

- Lista vazia: `Nenhum evento à venda no momento`. Cabeçalho `Cache-Control: no-store`.
- **Erros:** nenhum específico (visitante nunca é bloqueado).

### 5.2 Página do evento

- **Method/Path:** `GET /events/{eventId}` · **Authentication:** nenhuma.
- **Resposta `200`** (evento vendável por `eventoVendavel`): nome, data, local, `Preço: R$ ...`, `Vagas disponíveis: N`; se N maior que 0 e o usuário não é organizador: formulário `POST /events/{eventId}/purchase` com o campo `cardNumber` (rótulo `Número do cartão`) e botão `Comprar ingresso`; se N igual a 0: `Ingressos esgotados` sem formulário; organizador logado: `Contas de organizador não compram ingressos` sem formulário.

| Código | HTTP | Descrição |
|--------|------|-----------|
| (página `Evento indisponível`) | 404 | evento inexistente, rascunho ou cancelado (mesmo corpo nos três casos) |

### 5.3 Comprar

- **Method/Path:** `POST /events/{eventId}/purchase` · **Authentication:** sessão de participante (`exigirParticipante`).

**Request (form):**

| Field | Type | Required | Validation | Description |
|-------|------|----------|------------|-------------|
| `cardNumber` | string | Sim | exatamente 16 dígitos `0-9`, sem espaços (validado por `comprar`) | Número do cartão; o final decide o gateway (F06) |

Campos extras são ignorados (A8). Exemplo: `cardNumber=4000000000000001`.

**Resultados** (mapeamento de `comprar`; ordem de F04 depois da guarda):

| Situação | HTTP | Resposta |
|----------|------|----------|
| Visitante / sessão ausente ou expirada | 302 | `Location: /login`, nada criado |
| Organizador logado | 403 | página `Acesso restrito a participantes` (F02), nada criado |
| `criado` | 303 | `Location: /tickets`; ingresso `pending`, canal `vitrine`, `participantId` e e-mail da sessão, preço do evento no instante da reserva |
| `invalid_request` (cartão) | 422 | página do evento com `Número de cartão inválido` (em bloco `role="alert"`), campo vazio, nenhum ingresso criado |
| `invalid_request` com e-mail inválido | 500 | não ocorre em condições normais (o e-mail vem da sessão, validado no cadastro); tratado como erro interno |
| `event_not_available` | 404 | página `Evento indisponível`, nenhum ingresso criado |
| `sold_out` | 409 | página do evento com `Ingressos esgotados` sem formulário, nenhum ingresso criado |
| exceção | 500 | página `Não foi possível concluir a compra. Tente novamente`, nada criado |

### 5.4 Meus ingressos

- **Method/Path:** `GET /tickets` · **Authentication:** sessão de participante (`exigirParticipante`: visitante `302 /login`, organizador `403`).
- **Resposta `200`:** `<h1>Meus ingressos</h1>` e, para cada ingresso de `listarIngressosDoParticipante`, na ordem recebida (mais recente primeiro):

| Elemento visível | Conteúdo |
|------------------|----------|
| Evento | `Evento: {nome do evento}` e a data `dd/mm/aaaa hh:mm` |
| Status | `Status: pendente` (ou `confirmado`, `recusado`, `cancelado`, `estornado`) |
| Código | `Código: K7Q2M9XA` |

Sem ingressos: `Você ainda não comprou ingressos`. Cabeçalho `Cache-Control: no-store`. A página nunca mostra número de cartão, ingressos de outros participantes nem de compras da API.

## 6. Data Model

**Sem alteração de esquema.** Nenhuma migração nova (`src/db/migrations` fica como está) e nenhuma tabela criada por F07; ela é consumidora de leitura de `events` (via F03) e `tickets` (via F04), e escreve apenas por `comprar` de F04. Nenhum `INSERT`, `UPDATE` ou `DELETE` direto de F07 em qualquer tabela.

Colunas lidas (para referência dos testes e do avaliador): `events` (`id`, `name`, `starts_at`, `location`, `capacity`, `price_cents`, `status`), `tickets` (`id`, `event_id`, `code`, `status`, `price_paid_cents`, `channel`, `participant_id`, `buyer_email`, `created_at`), `payments` (`ticket_id`, `card_last4`).

## 7. Testing Strategy

Testes do implementador (Vitest, `createApp` + `app.request`, banco temporário com migrações e seed, no padrão de `tests/events/http.test.ts`). Os testes caixa-preta do avaliador estão ao fim desta seção e em `contract.md`.

| Test File | Test Type | Target | Coverage Goal |
|-----------|-----------|--------|---------------|
| `tests/vitrine/http.test.ts` | Integração HTTP | as 4 rotas, guardas, mapeamento dos resultados de `comprar` | todo caminho da tabela 5.3 e 5.4 |
| `tests/vitrine/views.test.ts` | Unitário de apresentação | escape, formatos, estados vazios | 100% dos ramos de `views.tsx` |

**`tests/vitrine/http.test.ts`:**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `vitrine_visitante_lista_so_publicados` | Rascunho, publicado e cancelado de F03 | `200`; só o publicado aparece, com nome, data, local, `R$`, `Vagas disponíveis: N` e link `/events/{id}`; sem `Sair` |
| `vitrine_ordem_e_vazia` | Dois eventos com inícios diferentes; sem eventos | ordem por início; `Nenhum evento à venda no momento` |
| `vitrine_vagas_atualizam_a_cada_carregamento` | Compra entre duas leituras | número cai de 2 para 1; `Cache-Control` contém `no-store` |
| `vitrine_esgotado_no_lugar_da_compra` | Lotação 1 com 1 ingresso | `Ingressos esgotados`; sem formulário nem `Comprar ingresso` |
| `evento_pagina_200_para_vendavel_e_404_indisponivel` | publicado, rascunho, cancelado, inexistente | `200` / `404` com `Evento indisponível` e corpo idêntico entre os três 404 |
| `evento_formulario_por_papel` | visitante, participante, organizador | visitante e participante veem o formulário; organizador vê `Contas de organizador não compram ingressos` |
| `compra_visitante_302_login_sem_criar` | POST sem cookie | `302` `/login`; `count(tickets)` igual |
| `compra_organizador_403_sem_criar` | POST como organizador | `403`; nada criado |
| `compra_sessao_invalida_302_login` | cookie lixo e cookie de sessão encerrada | `302` `/login` |
| `compra_valida_303_tickets_pendente` | POST `4000000000000001` | `303` `/tickets`; linha com `status` `pending`, `channel` `vitrine`, `participant_id`, e-mail da sessão, preço do evento; `payments.card_last4` `0001` |
| `compra_ignora_campos_extras` | corpo com `priceCents`, `buyerEmail`, `participantId`, `status` | ingresso com preço do evento, e-mail e id da sessão, `pending` |
| `compra_cartao_invalido_422` | 15 dígitos, 17, vazio, letras, com espaços, ausente | `422`; `Número de cartão inválido`; nenhum ingresso; resposta não contém o valor digitado |
| `compra_esgotado_409` | lotação 1 cheia | `409`; `Ingressos esgotados`; contagem inalterada |
| `compra_evento_indisponivel_404` | rascunho, cancelado, inexistente, e cancelamento entre `GET` e `POST` | `404` `Evento indisponível`; nada criado |
| `compra_ordem_de_validacao` | cartão inválido em rascunho | `422` `Número de cartão inválido` (ordem de F04) |
| `compra_erro_interno_500` | `comprar` forçada a lançar (banco fechado no teste) | `500`; texto `Não foi possível concluir a compra`; sem mensagem de pilha |
| `compra_nao_loga_nem_ecoa_cartao` | espiar `console` e corpo | número completo ausente de logs e da resposta |
| `compras_simultaneas_ultima_vaga` | 20 `POST` em paralelo (`Promise.all`) em evento de lotação 3, participantes distintos | exatamente 3 `303` e 17 `409`; `vagasOcupadas` 3 (prova em processo único; a prova com processos separados é o item C12 do contrato) |
| `tickets_visitante_302_organizador_403` | `GET /tickets` | `302` `/login`; `403` |
| `tickets_lista_evento_status_codigo` | um ingresso em cada status | rótulos `pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`, o código e o nome do evento de cada um |
| `tickets_ordem_mais_recente_primeiro` | três compras | ordem inversa de criação |
| `tickets_so_do_participante_e_so_vitrine` | outro participante e compra de canal `api` | não aparecem; `?participantId=` ignorado |
| `tickets_estado_vazio` | participante novo | `Você ainda não comprou ingressos` |
| `tickets_status_reflete_o_banco_ao_recarregar` | `transicionarIngresso` entre duas leituras | `pendente` depois `confirmado`; `recusado` libera a vaga na vitrine |
| `inicio_provisorio_removido` | `GET /` | contém a vitrine e não contém `Ingressos para eventos pequenos` como página provisória; testes de F02 (cabeçalho) continuam verdes |

**`tests/vitrine/views.test.ts`:** `escapa_nome_e_local_com_html` (nome `<script>x</script>` sai como texto), `formata_data_preco_e_vagas`, `campo_do_cartao_sempre_vazio`, `estados_vazios`.

### Black-box acceptance tests (HTTP/UI; usados pelo avaliador via `contract.md`)

| ID | Rule / Invariant | Test (somente HTTP e texto visível) | Item do contrato |
|----|------------------|--------------------------------------|------------------|
| AT-01 | `[R02]`, `[INV-5]`, `[F03->F07]` | `vitrine_publicados_sim_rascunho_e_cancelado_nao` | C1, C16 |
| AT-02 | `[R05]` | `vagas_atualizam_a_cada_carregamento` | C2 |
| AT-03 | `[R06]`, `[F04->F07]` | `compra_vitrine_nasce_pendente_e_ocupa_vaga` | C4 |
| AT-04 | `[R06]` | `compra_responde_sem_esperar_o_gateway` | C5 |
| AT-05 | `[R09]` | `meus_ingressos_evento_status_codigo` | C6 |
| AT-06 | `[F02->F07]` | `meus_ingressos_so_os_proprios` | C7 |
| AT-07 | criterio sem tag | `visitante_que_compra_vai_para_login` | C3 |
| AT-08 | `[R07]` | `esgotado_no_lugar_da_compra_e_na_tentativa` | C8 |
| AT-09 | criterio sem tag | `cartao_invalido_422_sem_ingresso` | C9 |
| AT-10 | `[R08]` | `recusa_libera_vaga_na_vitrine` | C10 |
| AT-11 | `[INV-5]` | `evento_indisponivel_antes_e_depois_da_pagina` | C11 |
| AT-12 | `[INV-1]` | `compras_simultaneas_pela_vitrine_nunca_passam_da_lotacao` | C12 |
| AT-13 | `[INV-3]` | `preco_gravado_na_compra_vitrine` | C13 |
| AT-14 | acesso | `organizador_nao_compra_nem_ve_meus_ingressos` | C14 |
| AT-15 | adversarial | `corpo_adulterado_nao_muda_preco_nem_dono` | C15 |
| AT-16 | adversarial | `sessao_expirada_e_logout` | C17 |

## 8. Traceability and Invariants

### Rule coverage

| Rule / Invariant | Satisfied by | Black-box test (HTTP/UI) |
|------------------|--------------|--------------------------|
| `[R02]` só publicado e não cancelado na vitrine e na compra | `listarEventosVendaveis` e `eventoVendavel` (F03); `comprar` devolve `event_not_available`; F07 não escreve condição de status | AT-01, AT-11: `vitrine_publicados_sim_rascunho_e_cancelado_nao`, `evento_indisponivel_antes_e_depois_da_pagina` (C1, C11, C16; HTTP) |
| `[R05]` vagas disponíveis exibidas | `vagasDisponiveis` (F04) lida a cada requisição, sem cache | AT-02: `vagas_atualizam_a_cada_carregamento` (C2; UI/HTTP) |
| `[R06]` compra de um ingresso, nasce pendente, ocupa vaga, resposta sem esperar o gateway | `comprar` canal `vitrine`; `303` imediato; F07 não chama gateway | AT-03, AT-04: `compra_vitrine_nasce_pendente_e_ocupa_vaga`, `compra_responde_sem_esperar_o_gateway` (C4, C5) |
| `[R07]` sem vaga: `Ingressos esgotados`; ocupadas nunca passam da lotação | texto no lugar da compra (A4) e `409` da tentativa; a garantia é a reserva de F04 | AT-08, AT-12: `esgotado_no_lugar_da_compra_e_na_tentativa`, `compras_simultaneas_pela_vitrine_nunca_passam_da_lotacao` (C8, C12) |
| `[R08]` recusa libera a vaga e mostra `recusado` | F07 só lê o status e as vagas; a transição é de F06 via F04 | AT-10: `recusa_libera_vaga_na_vitrine` (C10; depende de F06 integrada ou simulada com a sonda de F04) |
| `[R09]` Meus ingressos mostra evento, status e código | `listarIngressosDoParticipante` + `rotuloStatusIngresso` | AT-05: `meus_ingressos_evento_status_codigo` (C6) |
| `[R11]` (parcial: evento cancelado some da vitrine e não vende) | `eventoVendavel` (F03); o cancelamento é de F11 | C11, C16 (cancelamento simulado no banco; fluxo real: covered by F11) |
| `[INV-1]` (consumida) | `comprar` e `vagasDisponiveis` de F04 | AT-08, AT-12 (C8, C10, C12) |
| `[INV-3]` (consumida) | preço gravado por `comprar` | AT-13: `preco_gravado_na_compra_vitrine` (C13) |
| `[INV-5]` (consumida) | `eventoVendavel`, `listarEventosVendaveis` de F03 | AT-01, AT-11 (C1, C11, C16) |

R01, R03, R04, R10, R12 e R13 não são tocadas por F07. A guarda de participante (`exigirParticipante`) é de F02 (INV-6 só diz respeito à área do organizador; F07 não a usa).

### Owned invariants

**F07 não é dona de nenhuma invariante compartilhada.** O PRD (Shared Invariants) atribui INV-1, INV-2, INV-3 a F04, INV-4 a F10, INV-5 a F03, INV-6 a F02, INV-7 a F09 e INV-8 a F06; F07 aparece como consumidora de INV-1, INV-3 e INV-5 e nada mais. Nenhuma invariante tocada fica sem dono.

### Consumed invariants

| Invariante | Dono | Contrato chamado | Declaração |
|------------|------|------------------|------------|
| INV-1 (vagas e reserva atômica) | F04 | `vagasDisponiveis(db, evento)` (leitura informativa para exibir o número e escolher entre formulário e `Ingressos esgotados`); `comprar(db, eventoId, { email, participanteId }, cartao, 'vitrine')` (reserva autoritativa) | F07 **não recalcula** vagas: não conta ingressos, não compara lotação com ocupadas, não decide esgotado sozinha na compra (o `409` vem do resultado `sold_out`) |
| INV-3 (preço gravado) | F04 | o preço é lido e gravado por `comprar` na transação da reserva; leitura por `Ingresso.pricePaidCents` se necessário | F07 **não grava nem recalcula** preço pago e não aceita preço vindo do formulário |
| INV-5 (evento vendável) | F03 | `eventoVendavel(evento)`, `listarEventosVendaveis(db)`, `buscarEventoPorId(db, id)` | F07 **não escreve** `status = 'published'` nem `cancelled` em nenhuma consulta e não monta a própria lista de vendáveis |
| INV-2 (transições de status) | F04 | nenhuma chamada | F07 nunca escreve `status` ou `checked_in`; só lê o status para exibir |
| Identidade e guarda de participante | F02 | `usuarioAtual(c)`, `exigirParticipante`, `errorPage`, `Layout` | F07 não cria usuário, não reimplementa redirecionamento nem decide texto de acesso negado |

INV-4, INV-6, INV-7 e INV-8 não são tocadas por F07.

### Interaction scenarios

| Cenário | Resultado observável esperado |
|---------|-------------------------------|
| [F02->F07] participante criado em F02 compra e vê só os próprios ingressos; visitante vai ao login | `/tickets` mostra apenas os ingressos de vitrine do próprio participante; `POST` sem cookie `302 /login` (C3, C7) |
| [F03->F07] a vitrine mostra exatamente os eventos publicados e não cancelados | rascunho e cancelado ausentes; publicado depois aparece ao recarregar; cancelado some (C1, C16) |
| [F04->F07] a compra nasce `pendente`, ocupa vaga, e `Ingressos esgotados` aparece com 0 vagas | ingresso `pending`/`vitrine` no banco; `Vagas disponíveis` cai 1; esgotado sem formulário (C4, C8) |
| [INV-1] 20 a 30 compras simultâneas pela vitrine em lotação pequena | exatamente a lotação em `303`, o resto `409`; ocupadas igual à lotação (C12) |
| [INV-1] recusa libera a vaga | depois de `recusado`, a vitrine mostra a vaga de volta e nova compra é aceita (C10) |
| [INV-5] evento cancelado entre a vitrine e a compra | `POST` responde `404` `Evento indisponível`, nenhum ingresso (C11) |
| [INV-3] mudança de preço entre duas compras | o ingresso antigo guarda o preço antigo; a vitrine mostra o novo (C13) |
| [F04->F06] compra com final `0001` vira `confirmado` em até 5 s ao recarregar; `0002` vira `recusado` e libera a vaga | **covered by F06** (F07 apresenta: C4 e C10) |
| [F03->F05] edição de nome, data, local, preço aparece na vitrine ao recarregar | **covered by F05** (F07 apresenta: C16 simula a mudança no banco) |
| [F04->F08] `availableSeats` da API cai após compra da vitrine, e vice-versa | **covered by F08** (suporte: C2 usa a contagem da vitrine) |
