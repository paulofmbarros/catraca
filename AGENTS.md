# Catraca — AGENTS.md (entry point for all agents)

Ingressos para eventos pequenos. Fonte de verdade do produto: `docs/BRIEF.md` (regras R01-R13 e contratos fixos). Nunca contradizer o brief.

## Comandos
- Subir: `npm run up`  | Derrubar: `npm run down`  | Gates: `npm run gates`
- `up` é o único passo de um clone limpo (instala, migra, semeia, sobe em background, pid em `.run/`). `down` encerra tudo e verifica portas e containers. `gates` = `tsc --noEmit` + Vitest (banco temporário).
- Outros: `npm run seed` (`RESET=1` recria o banco), `npm run typecheck`, `npm test`.
- Credenciais da seed e chave de parceiro: `README.md`. Nunca usar chave real.

## Workflow (obrigatório)
0. `setup-harness` (feature de fundação) e depois `run-wave` orquestra as waves.
1. `prd-writer` em modo brief -> `docs/PRD.md` (regras rastreadas, invariantes compartilhadas com dono único).
2. `spec-writer` por onda -> `docs/<Fnn-nome>/spec.md` + `plan.md`.
3. `implement-feature` -> termina em `ready for evaluation` + `handoff.md`. Nunca aprova.
4. `evaluate-feature` -> OUTRO contexto, só caixa-preta contra `contract.md`; relatório novo e imutável em `evaluation/<Fnn>/<data>-<sha>.md`; estado em `docs/STATE.json`.
5. `integration-gate` -> fluxo do avaliador na `main` (docs/EVALUATOR-FLOW.md), agente que não implementou nada.

## Mapa dos artefatos
`docs/BRIEF.md`, `docs/PRD.md`, `docs/<Fnn-nome>/{spec,plan,contract}.md`, `evaluation/`, `docs/STATE.json`, `docs/EVALUATOR-FLOW.md`, `README.md`, `.claude/skills/`, `scripts/` (up/down/gates), `src/` (código), `tests/`.

Quem implementa uma feature nunca a avalia. Uma feature rejeitada volta ao implementador; a reavaliação roda todos os critérios de novo.

## Stack (decisão do time)
- Node + TypeScript, Hono com HTML renderizado no servidor, SQLite (better-sqlite3), Vitest para testes do implementador, Playwright para a interface.
- Migrações: um arquivo `src/db/migrations/NNNN_nome.sql` por mudança de esquema; cada feature adiciona o seu (nunca editar migração já aplicada por outra feature).
- Vagas: uma única função dona da regra (R05/R07), reserva atômica em transação; nunca recalcular vagas em outro lugar.
- Gateway: simulado, respostas persistidas com horário de vencimento e processadas por um worker (sobrevive a reinício); resposta tardia nunca altera ingresso estornado/cancelado. Atrasos do brief nunca encurtados no `up`; `GATEWAY_DELAY_SCALE` só vale com `NODE_ENV=test`.
- Porta: `APP_PORT` (padrão 3001; web e API compartilham). `WEB_PORT`/`API_PORT` opcionais. Banco em `data/`, nunca versionado. Chave de parceiro documentada no README.

## Invariantes compartilhadas (dono único; os demais só chamam o dono)
INV-1 vagas/reserva atômica, INV-2 transições de status, INV-3 preço pago: F04. INV-4 definições do painel: F10. INV-5 evento vendável: F03. INV-6 acesso/propriedade do evento: F02. INV-7 mensagens de check-in: F09. INV-8 resposta assíncrona do gateway: F06. Detalhes em `docs/PRD.md` (Shared Invariants).

## Guardas de acesso (F02: chame, nunca reimplemente)
`src/identity/guards.ts`: `usuarioAtual(c)`; `exigirParticipante` (F07); `exigirOrganizador` (já montado em `/organizer/*`, não reaplicar); `exigirDonoDoEvento(c, evento)` devolve `null` se o organizador logado é dono, senão a resposta `404 Evento não encontrado` (use: `const negado = exigirDonoDoEvento(c, evento); if (negado) return negado;`, depois de carregar o evento); `exigirChaveParceiro` (já montado em `/api/partner/*`). Layout comum e `errorPage` em `src/web/layout.tsx`. Rotas novas entram em `src/routes/index.ts` (`registrarRotas`); `AppEnv` tipa `c.get('db' | 'config' | 'user')`.

## Regras de trabalho
- Commits por fase, staging de arquivos específicos, sem `git add -A`.
- `evaluation/` pertence aos avaliadores; relatórios commitados nunca são alterados.
- Uma branch e um worktree por feature; PR para `main`; nunca commitar direto na `main` em feature.
- Nenhuma chave real, segredo ou banco versionado.

## Módulo de eventos (F03: importe, nunca reimplemente)
`src/events/`: `model.ts` (tipo `Evento`, `STATUS_EVENTO`, `rotuloStatus`); `vendavel.ts` (**INV-5**: `eventoVendavel(evento)` e `listarEventosVendaveis(db)`, única definição de "à venda"; F04 carrega o evento na própria transação e aplica o predicado); `repository.ts` (`buscarEventoPorId(db, id)` qualquer status e nunca decide acesso, `listarEventosDoOrganizador(db, organizerId)`, `criarEvento`, `publicarEvento`); `validation.ts` (`validarCamposEvento`, R01, para F05 reutilizar; F05 não reescreve R01); `format.ts` (`formatarReais`, `formatarDataHora`, `formatarInicioIso` para a API de F08, `paraCampoDataHora`). Identificadores em ASCII sem acento (`eventoVendavel`, não `eventoVendável`). Status no banco: `draft`, `published`, `cancelled`; F11 grava `cancelled` + `cancelled_at` com `UPDATE ... WHERE status = 'published'` (o gatilho recusa o resto).

**Seções da página de gestão (F05, F09, F10, F11):** crie `src/<sua-pasta>/<nome>.secao.tsx` exportando `secao = { id, ordem, renderizar({ c, db, user, evento }) }` (JSX ou `null`). Ordem sugerida: Painel 10, Edição 20, Check-in 30, Cancelamento 90. O registro descobre o arquivo sozinho (carga única por processo; reinicie o servidor). Não edite `src/events/*`. As rotas POST da sua feature entram em `src/routes/index.ts`. Veja `tests/events/fixtures/*.secao.tsx`.

## Módulo de ingressos (F04: chame, nunca reimplemente)
`src/tickets/` (F04 é dona de INV-1, INV-2 e INV-3; ninguém mais conta vagas, escreve `UPDATE tickets SET status/checked_in` nem grava preço pago). Funções recebem `db` primeiro. Identificadores em ASCII sem acento.
- `model.ts`: `STATUS_INGRESSO` (`pending`, `confirmed`, `declined`, `cancelled`, `refunded`), `rotuloStatusIngresso`, `CANAIS` (`vitrine`, `api`), tipo `Ingresso` (`id`, `eventId`, `code`, `status`, `checkedIn`, `pricePaidCents`, `channel`, `participantId`, `buyerEmail`, `createdAt`), `transicaoPermitida(de, para)`.
- `seats.ts` (INV-1): `vagasOcupadas(db, eventoId)` (pending + confirmed); `vagasDisponiveis(db, evento)` (0 se cancelado; leitura informativa, só a reserva é autoritativa); `alterarLotacao(db, eventoId, n)` devolve `{ ok: true, lotacao }` ou `{ ok: false, motivo }` com `nao_encontrado`, `evento_cancelado`, `lotacao_invalida` ou `abaixo_das_ocupadas` (este traz `ocupadas`, para a mensagem de F05). **F05 chama `alterarLotacao` e nunca compara lotação com ocupadas.**
- `purchase.ts`: `comprar(db, eventoId, { email, participanteId }, cartao, canal, opcoes?)` devolve `criado` (com `ingresso`), `invalid_request` (com `campos`: `email` e/ou `cartao`), `event_not_available` ou `sold_out`; exceção = erro interno, nada foi criado. F07/F08 mapeiam para `422`, `404`, `409` e `500`. `participanteId` é obrigatório em `vitrine` e ignorado em `api`. Grava só o final do cartão.
- `transitions.ts` (INV-2): `transicionarIngresso(db, id, de, para)` devolve `{ ok: true }` ou `{ ok: false, motivo }` com `transicao_invalida`, `nao_encontrado` ou `status_divergente` (traz `statusAtual`; F06 descarta a resposta tardia). Transições: `pending→confirmed|declined|cancelled`, `confirmed→refunded`. `marcarCheckIn(db, id)` devolve `true` só quando esta chamada marcou. Nenhuma das duas abre transação (F11 as chama dentro da sua).
- `repository.ts`: `buscarIngressoPorId`, `buscarIngressoPorCodigo(db, eventoId, codigo)` (igualdade exata, dentro do evento), `listarIngressosDoParticipante` (mais recente primeiro, só vitrine), `listarIngressosDoEvento`, `contarIngressosPorStatus` (5 chaves), `buscarPagamentoDoIngresso` (`{ ticketId, cardLast4, createdAt }`; F06 estende `payments` na sua migração).
- Sonda: `npm run -s probe -- <subcomando>` (comprar, vagas, lotacao, transicionar, checkin, ingresso, por-codigo, do-participante, contar, rajada, checkin-rajada, disputa-transicao); uma linha de JSON; mesmo `DB_PATH` do servidor. Não é montada pelo servidor.

## Gateway simulado e worker (F06: chame, nunca reimplemente)
`src/payments/gateway/` (F06 é dona de **INV-8**; só `apply.ts` escreve `payments.applied_at` e só `repository.ts` escreve `due_at`/`outcome`). Sem rota nem tela; `src/server.ts` inicia o worker (não o `createApp`). Importe de `index.ts`: `respostaDoGateway(final4)`, `agendarPagamentos(db)`, `aplicarPagamento(db, ticketId)` (`confirmado` | `recusado` | `descartado` | `ja_aplicado` | `nao_vencido`), `executarCiclo(db)`, `iniciarWorker(db, { config })`, `buscarPagamentoGateway(db, ticketId)`. Colunas de `payments` (migração `0005`): `due_at`, `outcome`, `applied_at`, `applied_result` (`confirmed`/`declined`/`discarded`). **F11:** para cancelar/estornar basta chamar `transicionarIngresso`; a resposta tardia do gateway para ingresso fora de `pending` é descartada sozinha (`discarded`), então F11 não precisa tocar em `payments`. F07/F08/F10 só leem o status.

## API de parceiros (F08)
`src/partner/` (`routes.ts`, `dto.ts`) é só tradução HTTP das três rotas de `/api/partner/*`; as regras ficam em F02 (chave), F03 (INV-5) e F04 (`comprar`, `vagasDisponiveis`, INV-1). Não replique regra de venda ou de vagas ali.

## Módulo de check-in (F09: importe, nunca reimplemente)
`src/checkin/` (F09 é dona de **INV-7**: ordem das cinco mensagens de R10 e uso único do ingresso). Ninguém mais escreve esses textos nem reordena as situações.
- `mensagens.ts`: `MENSAGENS_CHECKIN` (`invalido`, `cancelado`, `nao_confirmado`, `ja_utilizado`, `liberado`, `erro`; **fonte única do texto**, F11 e testes importam daqui), tipo `ResultadoCheckin`, `normalizarCodigo(bruto)` (remove todo espaço, maiúsculas; não texto vira `''`).
- `service.ts`: `validarCheckin(db, eventoId, codigoBruto)` devolve `{ resultado, mensagem, ingressoId? }`. Ordem: inválido (vazio, inexistente ou de outro evento) > evento cancelado > ingresso não `confirmed` > já utilizado > liberado. Só `marcarCheckIn` (F04) libera; falha de gravação vira `erro`, nunca `liberado`.
- Rota: `POST /organizer/events/:eventId/check-in` (campo `code`) devolve a página de gestão completa (200; 500 só em `erro`). Gancho estável: `<p id="resultado-checkin" role="status" data-resultado="<chave>">`, que só existe após um envio. Seção `checkin` (ordem 30) em `checkin.secao.tsx`.

## Painel (F10: chame, nunca reimplemente)
`src/dashboard/painel.ts` é a dona de **INV-4** (definições dos seis números). `calcularPainel(db, eventoId)` devolve `Painel | null` (`confirmados`, `pendentes`, `checkins`, `vagasDisponiveis`, `receitaCentavos`, `estornados`) lido de um único instante (transação de leitura). Definições: Confirmados = `confirmed` (checados incluídos); Check-ins = `confirmed` com check-in (estornado nunca conta); Receita = soma do `pricePaidCents` dos `confirmed`; Estornados = `refunded`; Vagas = `vagasDisponiveis` de F04. F09 e F11 não mantêm contagem própria: chamam esta função. `PAINEL_ROTULOS` e `valoresDoPainel` dão os textos (`Rótulo: valor`, receita via `formatarReais`). A seção `src/dashboard/painel.secao.tsx` (`id` `painel`, `ordem` 10) não tem rota própria.

## Cancelamento (F11: chame, nunca reimplemente)
`src/cancelamento/` (F11 é dona do fluxo R11, não de invariante). `cancelarEvento(db, eventoId)` (`cancelar.ts`) numa transação `BEGIN IMMEDIATE`: evento publicado -> `cancelled` (+ `cancelled_at`), `confirmed` -> `refunded`, `pending` -> `cancelled`, só por `transicionarIngresso` (F04); devolve `{ ok: true, estornados, cancelados }` ou `{ ok: false, motivo: 'nao_encontrado' | 'rascunho' | 'ja_cancelado' }`; qualquer falha lança e desfaz tudo. Não toca em `payments` (F06 descarta a resposta tardia). Rota `POST /organizer/events/:eventId/cancel` em dois passos: sem `confirmar=sim` devolve a página de gestão com o botão `Confirmar cancelamento: esta ação não pode ser desfeita` (200, nada muda); com `confirmar=sim` cancela e responde 303; rascunho ou já cancelado 409; outro dono 404; falha 500. Seção `cancelamento` (ordem 90) em `cancelamento.secao.tsx`, visível só para evento publicado.
