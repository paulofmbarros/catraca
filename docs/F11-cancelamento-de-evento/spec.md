# Spec: F11 Cancelamento de Evento

**Complexidade:** simple (1 rota, 1 função de domínio, 1 seção, nenhuma migração). Seção 8 incluída porque F11 toca quatro regras do brief e consome seis invariantes.

## 1. Technical Overview

**What:** o organizador dono cancela um evento **publicado**, de forma irreversível, depois de uma confirmação explícita. Numa única transação o evento vai a `cancelled` e todo ingresso `confirmed` vai a `refunded` e todo `pending` a `cancelled` (R11). Ingressos `declined`, `cancelled` e `refunded` não mudam.

**Why:** manter o estado coerente (evento fora de venda, vagas zero, estornos feitos) sem que nenhuma compra ou resposta tardia do gateway entre depois do cancelamento. F11 não define nenhuma regra nova de status, vaga, acesso ou painel: orquestra as funções dos donos.

**Scope**
- Included (PRD Core Scope, F11 não tem bloco Full Scope):
  - seção "Cancelar evento" na página de gestão (ordem 90) com botão `Cancelar evento` e etapa de confirmação explícita;
  - rota `POST /organizer/events/{eventId}/cancel` (dois passos, ver Seção 5);
  - função de domínio `cancelarEvento(db, eventoId)`, transacional;
  - recusa de rascunho e de evento já cancelado, sem mudança de estado;
  - bloco "Cancelamento (F11)" em `AGENTS.md` e `handoff.md`.
- Consumed (PRD Consumes): F02 `exigirDonoDoEvento`; F03 página de gestão, `buscarEventoPorId`, registro de seções, `STATUS_EVENTO`; F04 `transicionarIngresso`, `listarIngressosDoEvento`, `vagasDisponiveis`; F06 descarte de resposta tardia (sem chamada: `aplicarPagamento` já descarta quando o ingresso não está `pending`).
- Provided: `cancelarEvento` e a seção; nada que outras features precisem importar.
- Excluded: edição/republicação bloqueadas (já entregues por F05 e F03: F11 só prova que o evento cancelado as recusa); contagens do painel (F10); mensagem de check-in (F09); estorno financeiro real (o gateway é simulado, "estornado" é só o status).

## 2. Architecture Impact

```mermaid
graph TD
    A["Organizador"] --> B["POST /organizer/events/:id/cancel"]
    B --> C["exigirDonoDoEvento (F02)"]
    C --> D{"confirmar = sim?"}
    D -->|nao| E["pagina de gestao com etapa de confirmacao (200)"]
    D -->|sim| F["cancelarEvento (F11)"]
    F --> G["BEGIN IMMEDIATE"]
    G --> H["UPDATE events published -> cancelled"]
    G --> I["transicionarIngresso (F04) por ingresso"]
    G --> J["COMMIT ou ROLLBACK total"]
    J --> K["303 para a pagina de gestao"]
    L["Worker do gateway (F06)"] -->|resposta tardia| M["aplicarPagamento: descarta se nao pending"]
    N["comprar (F04)"] -->|mesmo bloqueio| O["eventoVendavel recusa cancelado"]
```

Componentes afetados: `src/cancelamento/*` (novo), `src/routes/index.ts` (uma linha), `AGENTS.md` (bloco). Nenhum arquivo de `src/events/`, `src/identity/`, `src/tickets/`, `src/payments/`, `src/checkin/`, `src/dashboard/` ou `src/db/migrations/` é editado.

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|----------|----------------|----------------------|-----------|
| Confirmação explícita | Servidor em dois passos na mesma rota: sem `confirmar=sim` devolve a página de gestão com o aviso e o botão de confirmar; com `confirmar=sim` cancela | `confirm()` de JavaScript no navegador | Funciona sem JS e é verificável por HTTP; custa um POST a mais |
| Atomicidade | Uma transação `BEGIN IMMEDIATE` (padrão de `comprar`, `alterarLotacao`, `aplicarPagamento`) com o UPDATE do evento e todas as transições; qualquer falha lança e desfaz tudo | Transição por ingresso fora de transação | Garante "falha no meio: nada muda" e serializa com compras e com o worker |
| Quem muda o evento | `UPDATE events SET status='cancelled', cancelled_at=? WHERE id=? AND status='published'` dentro da transação, em F11 (AGENTS.md: "F11 grava `cancelled` + `cancelled_at`"); o gatilho de F03 recusa o resto | Função nova em `src/events/repository.ts` | Não edita arquivos de F03; o gatilho continua sendo a rede de segurança |
| Transição dos ingressos | Só `transicionarIngresso(db, id, 'confirmed','refunded')` e `('pending','cancelled')`; ingressos lidos por `listarIngressosDoEvento` | `UPDATE tickets` direto em lote | Respeita INV-2; custa N UPDATEs numa transação (lotação baixa, bem abaixo de 1 s) |
| Falha de transição | `ok: false` de qualquer transição lança erro e a transação desfaz; a rota responde `500` com mensagem fixa | Ignorar e seguir | Nunca deixa evento cancelado com ingressos intactos |
| Resposta tardia do gateway | F11 não toca em `payments`; F06 descarta porque o ingresso já não é `pending` (INV-8) | Marcar `payments.applied_at` no cancelamento | Sem segunda escrita de INV-8 fora do dono |
| Resultado da etapa 1 para a seção | `WeakMap<Request, EstadoCancelamento>` preenchido pela rota e lido pela seção (mesmo padrão de F09/F05) | Estender `AppEnv` | Zero edição em arquivos compartilhados |

### Assumptions (auto-accept; revise e corrija se necessário)
- **A1.** Rascunho e evento já cancelado: `409` com mensagem na página de gestão (`Evento em rascunho não pode ser cancelado` / `Evento já cancelado`), estado intacto. Mesmo padrão do `409` de F03 para `Evento já publicado`.
- **A2.** Evento publicado com data já passada **pode** ser cancelado (R11 só exige "publicado").
- **A3.** O texto do botão da etapa 2 é exatamente `Confirmar cancelamento: esta ação não pode ser desfeita` (texto do PRD usado como rótulo do botão, para ser ao mesmo tempo aviso e ação). Botão da etapa 1: `Cancelar evento`. Link `Voltar` na etapa 2 (GET da página de gestão).
- **A4.** Sucesso: `303` para `/organizer/events/{id}`; a página mostra `Status: Cancelado` (selo de F03), `Editar evento` desativado (F05: `Evento cancelado: não pode ser editado`), sem botão `Publicar`, painel com Estornados (F10). A seção `Cancelar evento` some para evento cancelado e para rascunho.
- **A5.** Etapa 1 sem `confirmar=sim` (inclusive qualquer valor diferente) responde `200` com a confirmação e **não altera nada**. Só o valor literal `sim` confirma.
- **A6.** Falha interna: `500`, mensagem `Não foi possível cancelar o evento. Tente novamente.` (`role="alert"`), estado intacto.
- **A7.** Acesso: participante `403` e visitante `302 /login` pelo middleware de F02; B `404 Evento não encontrado` por `exigirDonoDoEvento`. Origem cruzada `403` por `checarOrigem` (global). O corpo só é lido depois de provado o dono.
- **A8.** `GET /organizer/events/{id}/cancel` não existe (`404`/`405` do roteador): cancelar nunca por GET.
- **A9.** Contagem de ingressos em uma transação nunca passa da lotação, então o laço é pequeno; sem paginação.

## 4. Component Overview

**Frontend (JSX do Hono, renderizado no servidor):**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/cancelamento/cancelamento.secao.tsx` | New | Seção descoberta por diretório (`id: 'cancelamento'`, `ordem: 90`) | Evento publicado: formulário `Cancelar evento`; etapa de confirmação quando o estado da requisição pede; `null` para rascunho e cancelado |
| `src/cancelamento/views.tsx` | New | Marcação | Formulário da etapa 1, formulário da etapa 2 (campo oculto `confirmar=sim`, botão `Confirmar cancelamento: esta ação não pode ser desfeita`, link `Voltar`), ganchos `id="cancelamento"`, `data-etapa` |

**Backend:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|-----------|--------------|---------|---------------------|
| `src/cancelamento/cancelar.ts` | New | Fluxo de R11 | `cancelarEvento(db, eventoId, opcoes?)` devolve `{ ok: true, estornados, cancelados }` ou `{ ok: false, motivo: 'nao_encontrado' \| 'rascunho' \| 'ja_cancelado' }`; lança em qualquer falha (a transação desfaz) |
| `src/cancelamento/estado.ts` | New | Estado da requisição | `WeakMap<Request, EstadoCancelamento>` com `definirEtapa(c, 'confirmar')` e `etapaDaRequisicao(c)` |
| `src/cancelamento/routes.tsx` | New | Rota | `registrarCancelamento(app)`: ordem de guardas da Seção 5; renderiza a página de gestão completa (F03) |
| `src/routes/index.ts` | Modified (uma linha) | Registro | `registrarCancelamento(app); // F11` |
| `AGENTS.md` | Modified (bloco novo) | Porta de entrada | Bloco "Cancelamento (F11)" |

**Database:** nenhuma migração. Escritas: `events.status`/`cancelled_at` (UPDATE condicional) e `tickets.status` (só por `transicionarIngresso`).

## 5. API Contracts

### Endpoint: Cancelar evento (dois passos)

- **Method / Path:** `POST /organizer/events/{eventId}/cancel`
- **Authentication:** sessão de organizador; `checarOrigem` global.
- **Ordem de guardas:** middleware `/organizer/*` (F02) → `buscarEventoPorId` → `exigirDonoDoEvento` → status do evento → corpo (`confirmar`) → `cancelarEvento`.
- **Corpo:** `application/x-www-form-urlencoded`; campo `confirmar` (opcional). Qualquer outro campo (`status`, `organizerId`, `eventId`) é ignorado.

| Situação | Status HTTP | Resposta |
|----------|-------------|----------|
| Publicado, sem `confirmar=sim` | `200` | Página de gestão com `<section id="cancelamento" data-etapa="confirmar">` e o botão `Confirmar cancelamento: esta ação não pode ser desfeita`; nada muda |
| Publicado, `confirmar=sim`, sucesso | `303` | `Location: /organizer/events/{eventId}`; GET mostra `Status: Cancelado` |
| Rascunho | `409` | Página de gestão com `Evento em rascunho não pode ser cancelado` (`role="alert"`); estado intacto |
| Já cancelado | `409` | Página de gestão com `Evento já cancelado`; ingressos intactos |
| Evento de outro organizador ou inexistente | `404` | `Evento não encontrado` (corpo idêntico nos dois casos), sem dado do evento |
| Participante / visitante | `403` / `302 /login` | Middleware de F02 |
| Falha interna | `500` | `Não foi possível cancelar o evento. Tente novamente.`; evento publicado e ingressos intactos |

Exemplo (etapa 2, sucesso): `curl -si -b $J_A -X POST $WEB/organizer/events/$E/cancel -d 'confirmar=sim'` → `HTTP/1.1 303 See Other`, `Location: /organizer/events/$E`.

### Função de domínio

`cancelarEvento(db, eventoId, opcoes?: { aposTransicao?: (ingressoId: string) => void })` (`opcoes` só para testes de falha no meio). Dentro de `db.transaction(...).immediate()`: (1) relê o evento; ausente → `nao_encontrado`, `draft` → `rascunho`, `cancelled` → `ja_cancelado`; (2) UPDATE condicional do evento (`changes` deve ser 1, senão lança); (3) para cada ingresso do evento em `confirmed` ou `pending`, `transicionarIngresso`; qualquer `ok: false` lança; (4) devolve as contagens.

## 6. Data Model

Sem migração. Colunas usadas: `events.status`, `events.cancelled_at` (já existem em `0003_events.sql`, com o gatilho `trg_events_status_transition`); `tickets.status` (gatilho de INV-2 em `0004_tickets.sql`).

## 7. Testing Strategy

Testes do implementador (Vitest; banco temporário; `app.request`). Os de aceitação caixa-preta estão na Seção 8 e em `contract.md`.

**`tests/cancelamento/cancelar.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `cancela_e_transiciona_todos` | evento publicado com 2 `confirmed`, 2 `pending`, 1 `declined` | evento `cancelled` com `cancelled_at`; `refunded` ×2, `cancelled` ×2, `declined` intacto; retorno `{ estornados: 2, cancelados: 2 }` |
| `recusa_rascunho` | evento `draft` | `rascunho`; nada muda |
| `recusa_ja_cancelado_sem_tocar` | segundo cancelamento | `ja_cancelado`; ingressos e `cancelled_at` iguais |
| `recusa_inexistente` | id desconhecido | `nao_encontrado` |
| `falha_no_meio_desfaz_tudo` | `aposTransicao` lança no 2º ingresso | lança; evento `published`; todos os ingressos como antes |
| `transicao_recusada_desfaz_tudo` | gatilho aborta a transição de um ingresso | idem |
| `evento_sem_ingressos` | publicado sem ingressos | `cancelled`; `{ 0, 0 }` |
| `vagas_zero_apos_cancelar` | lotação 5 com 3 ocupadas | `vagasDisponiveis` 0; `vagasOcupadas` 0 |
| `evento_passado_pode_cancelar` | publicado com início no passado (inserido direto) | `ok` |

**`tests/cancelamento/http.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `secao_so_em_evento_publicado` | GET da gestão em rascunho, publicado e cancelado | `Cancelar evento` só no publicado; uma única vez |
| `etapa1_pede_confirmacao_sem_alterar` | POST sem `confirmar`, com `confirmar=nao`, vazio | `200`; `Confirmar cancelamento: esta ação não pode ser desfeita`; evento `published` |
| `etapa2_cancela_e_redireciona` | POST `confirmar=sim` | `303`; GET mostra `Cancelado`, sem `Publicar`, `Evento cancelado: não pode ser editado` |
| `rascunho_e_ja_cancelado_409` | duas recusas | `409`; mensagens exatas; estado inalterado |
| `outro_organizador_404_identico` | B no evento de A, e evento inexistente | `404`, corpos iguais; evento de A `published` |
| `participante_403_visitante_302` | sem organizador | `403` / `302 /login`; evento intacto |
| `origem_cruzada_403` | `Origin` estranha | `403`; intacto |
| `get_cancel_nao_cancela` | GET na rota | `404` ou `405`; intacto |
| `campos_forjados_ignorados` | `status=published&organizerId=...` no corpo | só cancela o evento da URL |
| `falha_interna_500` | gatilho aborta a transição | `500`, mensagem fixa; evento `published` |

**`tests/cancelamento/concorrencia.test.ts`**

| Test Function | Description | Assertions |
|---------------|-------------|------------|
| `dois_cancelamentos_simultaneos` | 10 POST `confirmar=sim` em paralelo | exatamente um `303` e nove `409`; ingressos transicionados uma vez |
| `compras_durante_o_cancelamento` | 30 compras (`comprar`) em paralelo com o cancelamento | nenhum ingresso `pending`/`confirmed` depois; todos os criados antes estão `cancelled`; compras depois devolvem `event_not_available`; vagas 0 |
| `resposta_tardia_nao_altera` | pendente cancelado, `aplicarPagamento` depois do vencimento | `descartado`; ingresso `cancelled`; `payments.applied_result` `discarded` |
| `gateway_aprova_antes_do_cancelamento` | `aplicarPagamento` aprova, depois cancela | ingresso `refunded` |

### Testes de aceitação caixa-preta (HTTP/UI)

Seção 8 e `contract.md` (C1 a C20).

### Testes de integração (PRD, Cross-Feature que cita F11)

| Critério PRD | Teste / item |
|--------------|--------------|
| `[F02->F11]` só o dono cancela; B `404` | `outro_organizador_404_identico`; contract C9 |
| `[F03->F11]` sai da vitrine e da API; sem compra, edição, republicação | `etapa2_cancela_e_redireciona`; contract C3, C4, C5, C6 |
| `[F04->F11]` confirmados `refunded`, pendentes `cancelled` em até 10 s, vagas 0 | `cancela_e_transiciona_todos`, `vagas_zero_apos_cancelar`; contract C7 |
| `[F06->F11]` cartão `0003` pendente continua `cancelled` aos 30 a 40 s | `resposta_tardia_nao_altera`; contract C8 |

## 8. Traceability and Invariants

### 8.1 Rule coverage

| Rule / Invariant | Satisfied by | Black-box test (HTTP/UI) |
|------------------|--------------|--------------------------|
| `[R11]` cancelamento pelo dono, após confirmação explícita, irreversível | rota de dois passos + `cancelarEvento` | `cancelar_dois_passos` (UI/HTTP, C1, C2, C3) |
| `[R11]` sai da vitrine e da API; compra recusada | INV-5 de F03 (`eventoVendavel`) lida pela reserva de F04 | `cancelado_fora_de_venda` (HTTP, C4, C5, C6) |
| `[R11]` em até 10 s: confirmados `refunded`, pendentes `cancelled` | `transicionarIngresso` dentro da transação | `cancelamento_transiciona_ingressos` (HTTP, C7) |
| `[R11]` resposta tardia do gateway não altera | INV-8 de F06 (descarte) | `cancelamento_resposta_tardia` (HTTP, C8) |
| `[R11]` sem edição nem republicação | F05 (`403`) e F03 (`409`) sobre o status `cancelled` | `cancelado_sem_edicao_nem_publicacao` (HTTP/UI, C10) |
| `[R12]` painel do cancelado | F10 lê os ingressos já transicionados | `painel_apos_cancelamento` (UI, C11) |
| `[R05]` vagas zero | `vagasDisponiveis` de F04 | C7, C11 |
| `[R13]` só o dono cancela | `exigirDonoDoEvento` | `cancelamento_acesso_cruzado` (HTTP, C9) |
| Recusa de rascunho e de já cancelado | `cancelarEvento` motivos | `cancelamento_recusas` (HTTP, C12) |
| Atomicidade | uma transação `BEGIN IMMEDIATE` | `cancelamento_falha_nao_altera` (HTTP, C14) |
| `[INV-1]` cancelar enquanto compras chegam | mesmo bloqueio de `comprar` | `cancelamento_concorrente` (HTTP, C15) |
| `[INV-2]` | só `transicionarIngresso` | C7, C8, C16 |
| `[INV-4]` | F10 | C11, C17 |
| `[INV-5]` | F03 | C4, C5, C6 |
| `[INV-6]` | F02 | C9 |
| `[INV-7]` | F09 | C13 |
| `[INV-8]` | F06 | C8, C18 |

### 8.2 Owned invariants

F11 não é dona de nenhuma invariante compartilhada. Ela é dona do fluxo R11 (transação única de cancelamento), cuja correção depende só de INV-1, INV-2, INV-5 e INV-8 de outros donos. Mecanismo de atomicidade: `BEGIN IMMEDIATE` (a mesma exclusão de escrita de `comprar`, `alterarLotacao` e `aplicarPagamento`), então compra, resposta do gateway e cancelamento nunca se intercalam; uma exceção em qualquer ponto desfaz evento e ingressos juntos.

### 8.3 Consumed invariants

| Invariante | Dono e contrato chamado | Declaração |
|------------|-------------------------|-----------|
| INV-1 vagas | F04: `vagasDisponiveis` (zero em cancelado), reserva atômica de `comprar` | F11 não conta vagas nem recalcula; as vagas zero resultam do status `cancelled` |
| INV-2 transições | F04: `transicionarIngresso(db, id, de, para)` | F11 não escreve `UPDATE tickets`; só chama a função e trata `ok: false` como falha |
| INV-4 painel | F10: `calcularPainel` | F11 não mantém contagem; o painel é só observado |
| INV-5 evento vendável | F03: `eventoVendavel` na reserva de F04 | F11 não redefine "vendável"; só muda o status por UPDATE condicional (o gatilho de F03 recusa o resto) |
| INV-6 acesso | F02: `exigirDonoDoEvento`, middleware `/organizer/*` | F11 não compara dono nem escreve `Evento não encontrado` |
| INV-7 mensagens | F09: `MENSAGENS_CHECKIN` | F11 não escreve mensagem de check-in |
| INV-8 gateway | F06: `aplicarPagamento` descarta resposta fora de `pending` | F11 não toca em `payments` |

### 8.4 Interaction scenarios

| Cenário (PRD) | Resultado observável |
|---------------|----------------------|
| `[INV-1]` cancelar com compras chegando | nenhuma compra entra depois; vagas 0; não há `pending`/`confirmed` ao final |
| `[INV-2]` cancelar com pendente e resposta tardia | ingresso `cancelled` aos 45 s; painel não o conta; check-in `Evento cancelado` |
| `[INV-4]` confirmado já checado e depois cancelado | `refunded`; sai de Confirmados, Check-ins e Receita; Estornados +1 |
| `[INV-7]` cancelado com ingresso estornado | check-in: `Evento cancelado`; código de outro evento: `Ingresso inválido para este evento` |
| `[INV-8]` servidor reiniciado depois de cancelar | resposta que vence depois continua descartada |
| `[INV-6]` B, participante, visitante | `404` / `403` / `302`; evento de A segue publicado |
