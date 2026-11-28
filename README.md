# Catraca

Ingressos para eventos pequenos: vitrine pública, compra por participantes, API de parceiros, check-in, painel e cancelamento de eventos. Fonte de verdade do produto: [`docs/BRIEF.md`](docs/BRIEF.md).

## Como rodar

**Pré-requisitos:** Node.js LTS (>= 20), npm e Git. Docker é opcional (o produto não precisa dele). O banco é SQLite embutido; nenhuma chave real é necessária (gateway simulado).

```bash
npm run up      # instala, migra, carrega a seed e sobe o produto em background
npm run down    # encerra tudo o que o up iniciou e verifica que nada sobrou
npm run gates   # typecheck + testes automatizados; precisa passar na main
```

- `npm run up` é o único passo a partir de um clone limpo e pode ser repetido sem erro. Logs em `.run/server.log`; o banco fica em `data/` (nunca versionado).
- `npm run down` é seguro mesmo sem nada rodando; ao terminar confirma que nenhuma porta responde e que nenhum container `catraca*` existe.
- Porta ocupada: a subida falha com `Porta <n> em uso; defina APP_PORT`.

Variáveis de ambiente (todas opcionais): `APP_PORT` (padrão `3001`), `WEB_PORT` e `API_PORT` (padrão: `APP_PORT`), `DB_PATH` (padrão `data/catraca.db`), `PARTNER_API_KEY`. `RESET=1 npm run seed` recria o banco do zero; sem `RESET`, a seed nunca apaga dados de venda.

## Endereços

| Variável | Endereço padrão |
|----------|-----------------|
| `$WEB` | http://localhost:3001 |
| `$API` | http://localhost:3001 (rotas em `/api/partner/*`) |
| Healthcheck | http://localhost:3001/health |

## Credenciais

Contas da seed (criadas por `npm run up`, rerodável):

| Papel | E-mail | Senha |
|-------|--------|-------|
| Organizador A | `organizador.a@catraca.test` | `Organizador-A-1` |
| Organizador B | `organizador.b@catraca.test` | `Organizador-B-1` |
| Participante | `participante@catraca.test` | `Participante-1` |

**Chave de parceiro** (cabeçalho `X-Api-Key`): `catraca-partner-dev-key` (pode ser trocada com `PARTNER_API_KEY`).

Gateway simulado (modo padrão), pelo final do cartão de 16 dígitos (ex.: `4000000000000001`):

| Final | Resultado | Resposta |
|-------|-----------|----------|
| `0001` | aprovado | 2 a 5 s |
| `0002` | recusado | 2 a 5 s |
| `0003` | aprovado | 30 a 40 s |
| `0004` | recusado | 30 a 40 s |
| qualquer outro | recusado | 2 a 5 s |

## Mapa dos artefatos

| Artefato | Onde |
|----------|------|
| Brief (fonte de verdade) | [`docs/BRIEF.md`](docs/BRIEF.md) |
| Requisitos da entrega / fluxo do avaliador | [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md), [`docs/EVALUATOR-FLOW.md`](docs/EVALUATOR-FLOW.md) |
| PRD | [`docs/PRD.md`](docs/PRD.md) |
| Por feature: spec, plano e contrato | `docs/<Fnn-nome>/{spec,plan,contract}.md` |
| Relatórios de avaliação (imutáveis) | `evaluation/<Fnn>/<data>-<sha>.md` |
| Estado do projeto | `docs/STATE.json` |
| Entrada dos agentes | [`AGENTS.md`](AGENTS.md) (o `CLAUDE.md` aponta para ele) |
| Skills do fluxo | `.claude/skills/` |
| PRs da wave paralela (F05, F06 e F09, dentro da Wave 5) | [tabela de PRs da Wave 5](#prs-da-wave-5) |
| PR da Wave 6 (F11) | [tabela de PRs da Wave 6](#prs-da-wave-6) |
| Limitações aceitas na entrega | [Limitações aceitas](#limitações-aceitas) |

## PRs da Wave 5

Seis implementadores rodaram em paralelo, cada um em seu worktree e sua branch (`../catraca-wt/<Fnn>`), com PR para a `main`. Horários dos commits de implementação de cada PR (fuso +01:00, em 2026-11-28; sem contar os commits de merge posteriores):

| Feature | PR | Branch | Primeiro commit | Último commit | PR de avaliação aprovada |
|---|---|---|---|---|---|
| F05 | #13 | `feat/F05-edicao-de-evento` | 22:48:09 (`8539bf8`) | 22:51:42 (`e3c86da`) | #19 |
| F06 | #14 | `feat/F06-gateway-simulado-e-worker` | 22:48:49 (`c67ff80`) | 22:53:27 (`1c12b85`) | #20 |
| F07 | #10 | `feat/F07-vitrine-e-meus-ingressos` | 22:48:05 (`3790a83`) | 22:49:15 (`029b896`) | #16 |
| F08 | #9 | `feat/F08-api-de-parceiros` | 22:50:12 (`762ad64`) | 22:50:52 (`310f5e7`) | #21 (o #15 rejeitou `310f5e7`) |
| F09 | #12 | `feat/F09-check-in` | 22:48:07 (`fd42ce0`) | 22:51:15 (`064d6f3`) | #17 |
| F10 | #11 | `feat/F10-painel-do-evento` | 22:48:22 (`680032f`) | 22:49:27 (`8ad9898`) | #18 |

**Wave paralela declarada para a entrega: F05, F06 e F09 (PRs #13, #14, #12).** Prova pelos commits de implementação da tabela acima: o primeiro commit de cada um (F05 22:48:09, F06 22:48:49, F09 22:48:07) é anterior ao último commit dos outros dois (F05 22:51:42, F06 22:53:27, F09 22:51:15). F07 (#10) e F10 (#11) também se sobrepõem entre si (22:48:05 e 22:48:22 contra 22:49:15 e 22:49:27) e a cada um dos três.

**F08 não entra nessa alegação:** o primeiro commit do F08 (22:50:12) veio depois do último commit do F07 (22:49:15) e do F10 (22:49:27), então pelos commits o F08 não se sobrepõe a esses dois. Os seis foram disparados juntos, mas a sobreposição de todos contra todos não está provada.

## PRs da Wave 6

A Wave 6 tem uma só feature (F11), então não há paralelismo. Horários dos commits de implementação (fuso +01:00, em 2026-11-28):

| Feature | PR | Branch | Primeiro commit | Último commit | PR de avaliação aprovada |
|---------|----|--------|-----------------|---------------|--------------------------|
| F11 | #22 | `feat/F11-cancelamento-de-evento` | 23:44:08 (`94b1493`) | 23:46:01 (`875a5a8`) | #23 |

## Limitações aceitas

Registradas pelo dono do projeto em 2026-11-29, depois da segunda rodada do `integration-gate` (`blocked` em `0df36a7`; relatório na branch `gate2/2026-11-28T233727Z`, em `evaluation/integration/2026-11-28T234924Z-0df36a7.md`). O veredito do gate não foi alterado: as duas pendências abaixo foram aceitas, não corrigidas.

1. **Paralelismo estrito de F07, F08 e F10 entre si não provado (a wave paralela declarada é F05, F06 e F09).** O primeiro commit do PR da F08 (#9, 21:50:12Z) veio depois do último commit dos PRs da F07 (#10, 21:49:15Z) e da F10 (#11, 21:49:27Z). As demais combinações se sobrepõem. A wave rodou com seis implementadores disparados juntos, em worktrees e branches próprios, mas a sobreposição de todos contra todos não está provada pelos commits.
2. **`ticketId` de ingresso da vitrine não é observável.** Nenhuma tela nem resposta pública expõe o `ticketId` de uma compra feita na vitrine (só o código em "Meus ingressos"), então a consulta `GET /api/partner/tickets/{ticketId}` de um ingresso da vitrine não pôde ser exercitada pelo avaliador (cenário X4 do gate, NOT VERIFIED nesse subitem). O brief só define essa consulta para ingressos da API; vagas, painel, check-in e cancelamento tratam os dois canais igual.
3. **Perfil de navegador no histórico do git.** Os 131 arquivos de um perfil de Chrome descartável, gerado pelo avaliador da F02, foram removidos do índice (commit `4ae8af1`) e `.profile/` agora é ignorado; continuam alcançáveis no histórico, que não é reescrito para preservar os commits dos PRs. Conferido antes de tornar o repositório público: o perfil não tem URLs no histórico de navegação, logins salvos, cookies, autofill nem conta Google, só caches e preferências do navegador.

## API de parceiros (F08)

Três rotas sob `/api/partner/*`, todas com `X-Api-Key: catraca-partner-dev-key` (sem a chave: `401 {"error":"unauthorized"}`).

```
curl -s -H "X-Api-Key: catraca-partner-dev-key" http://localhost:3001/api/partner/events
curl -s -X POST -H "X-Api-Key: catraca-partner-dev-key" -H 'Content-Type: application/json' \
  -d '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}' \
  http://localhost:3001/api/partner/events/<eventId>/purchases      # 202 {"ticketId","code","status":"pending"}
curl -s -H "X-Api-Key: catraca-partner-dev-key" http://localhost:3001/api/partner/tickets/<ticketId>
```

Erros da compra, nesta ordem: `401 unauthorized`, `422 invalid_request` (corpo ilegível ou inválido), `404 event_not_available` (inexistente, rascunho ou cancelado), `409 sold_out`; consulta inexistente: `404 ticket_not_found`.

## Decisões

- **Stack e por quê:** Node + TypeScript, Hono com HTML renderizado no servidor, SQLite via `better-sqlite3` e Vitest/Playwright para testes. Escolhida para subir com um comando, só com Node, sem serviços externos; SQLite em modo WAL dá transações atômicas simples, que a reserva de vagas usa.
- **Harness:** `up`/`down` são scripts Node puros (pid em `.run/`, logs em `.run/server.log`); `gates` roda `tsc --noEmit` e a suíte Vitest, que inclui um smoke do servidor contra banco temporário. As migrações são arquivos `src/db/migrations/NNNN_*.sql` aplicados em ordem na subida.
- **Identidade e propriedade do evento (F02):** sessão em tabela `sessions` (cookie `catraca_session`, `HttpOnly`, `SameSite=Lax`, 7 dias); só o SHA-256 do token fica no banco, e o logout apaga a linha (invalida no servidor). Senhas com `scrypt`. A guarda de área (`exigirOrganizador`) é montada uma vez em `/organizer/*`; a propriedade do evento (INV-6) é uma única função, `exigirDonoDoEvento`, que responde "não é seu" e "não existe" com o mesmo `404 Evento não encontrado`. A chave de parceiro é comparada em tempo constante e protege `/api/partner/*` inteiro, antes de qualquer validação de corpo. POSTs com `Origin` de outro host recebem `403`.
- **Evento vendável e transições de status (F03):** "vendável" (INV-5) tem uma única definição em `src/events/vendavel.ts` (`eventoVendavel` e `listarEventosVendaveis`, ambos derivados de `STATUS_VENDAVEL = 'published'`); vitrine, API e reserva importam daí. Toda mudança de status é um `UPDATE` condicional de uma instrução (`WHERE status = <anterior>`), então de 10 publicações simultâneas exatamente uma vence. A migração `0003` ainda impõe no banco `CHECK`s de domínio e dois gatilhos: só `draft`→`published` e `published`→`cancelled` (cancelado é terminal; erro `transicao_de_status_invalida`) e `organizer_id` imutável (`dono_imutavel`). A página de gestão descobre seções `*.secao.tsx` por diretório; uma seção com defeito é isolada (`Seção indisponível`).
- **Como R07 foi garantida sob concorrência (F04):** a reserva de `comprar` e a troca de lotação de `alterarLotacao` rodam em transação `BEGIN IMMEDIATE`, que toma o bloqueio de escrita do SQLite **antes** de qualquer leitura; dentro dela releem o evento (status, lotação, preço), contam as ocupadas com a única função `vagasOcupadas` (`pending` + `confirmed`) e só então gravam, então não há janela entre "ler vagas" e "gravar ingresso". O bloco é todo síncrono (sem `await`). Escritores de outros processos (outra conexão, o worker de F06) esperam o bloqueio por até `busy_timeout` (5 s) e enxergam o estado já confirmado. Rede de segurança no banco (migração `0004`): gatilhos `lotacao_excedida`, `lotacao_abaixo_das_ocupadas`, `ingresso_nasce_pendente`, `transicao_de_status_invalida`, `checkin_invalido` e `ingresso_imutavel`. Como F04 não tem rota, a prova é a **sonda** `npm run -s probe -- <subcomando>` (mesmo `DB_PATH` do servidor): `rajada <eventoId> 30` dispara 30 compras em 30 processos separados com largada sincronizada (lotação 5 resulta em 5 `criado` e 25 `sold_out`); `checkin-rajada` e `disputa-transicao` fazem o mesmo para check-in e transições. O contrato do módulo para F05 a F11 está no `AGENTS.md`; o contrato de verificação, em `docs/F04-nucleo-de-ingressos/contract.md`.
- **Como a resposta assíncrona do gateway foi implementada (F06, INV-8):** a compra (F04) responde sem esperar e deixa o ingresso `pending` com uma linha em `payments`. Um worker em processo (`src/payments/gateway/`, ciclo a cada 250 ms, ciclo imediato ao subir) agenda por varredura cada pagamento sem vencimento gravando `due_at = created_at + atraso` e `outcome` no SQLite (atraso sorteado na banda do final do cartão: curta 2,0 a 4,5 s, longa 30,5 a 39,5 s, dentro das janelas de 2 a 5 s e 30 a 40 s do brief; o atraso conta desde a compra, nunca desde a varredura, e é imutável por gatilho, então reinício não re-sorteia). Ao vencer, `aplicarPagamento` roda numa transação `BEGIN IMMEDIATE` que chama `transicionarIngresso` (F04) e marca `applied_at` juntos: aprovado vira `confirmed`, recusado vira `declined` (a vaga volta porque `declined` não conta em `vagasOcupadas`). Se o ingresso já não está `pending` (cancelado ou estornado por F11), a transição condicional de F04 não tem efeito e a resposta é **descartada** (`applied_result = 'discarded'`), sem regra de status duplicada em F06. Uma resposta só é aplicada uma vez (gatilho de escrita única, também entre dois processos). O que venceu durante uma queda é aplicado no primeiro ciclo depois da subida. Falha ao aplicar desfaz tudo e é tentada no ciclo seguinte, sem bloquear os demais. `GATEWAY_DELAY_SCALE` só vale com `NODE_ENV=test`; o `up` nunca encurta os atrasos.

- **Painel do evento (F10):** os seis números (INV-4) são calculados a cada carregamento da página de gestão por `calcularPainel` (`src/dashboard/painel.ts`), numa única transação de leitura; nenhum contador é armazenado e a Receita soma o preço gravado em cada ingresso confirmado. Falha no cálculo mostra `Seção indisponível`, nunca zeros.
- **Como a avaliação foi isolada do implementador:** quem implementa nunca avalia. Cada feature foi avaliada por um agente de contexto novo, só pela caixa-preta contra o `contract.md` (HTTP e interface), que escreveu um relatório novo e imutável em `evaluation/<Fnn>/<data>-<sha>.md`. O F08 foi rejeitado uma vez (relatório `evaluation/F08/2026-11-28T220809Z-310f5e7.md`, mantido) e reavaliado inteiro por outro avaliador depois da correção do contrato.
