# Handoff F07 Vitrine e Meus Ingressos

Status: ready for evaluation (auto-verificação do implementador, não é aprovação).

## O que foi construído
- `src/vitrine/routes.tsx`, `src/vitrine/views.tsx`: `GET /` (vitrine), `GET /events/:eventId`, `POST /events/:eventId/purchase` (campo `cardNumber`), `GET /tickets`.
- `src/routes/index.ts`: `registrarVitrine(app)`. `src/app.ts` e `src/web/layout.tsx`: rota `/` e `paginaInicial` provisórias removidas.
- Testes: `tests/vitrine/http.test.ts`, `tests/vitrine/views.test.ts`. Nenhuma migração, dependência ou variável nova.

## Como subir
`npm run up` (padrão `http://localhost:3001`; `APP_PORT` e `DB_PATH` alteram). Reset: `RESET=1 npm run seed`. Derrubar: `npm run down`.
Credenciais: `README.md` (participante `participante@catraca.test` / `Participante-1`, organizador A `organizador.a@catraca.test` / `Organizador-A-1`, chave `catraca-partner-dev-key`).

## Invariantes
Dona de nenhuma. Consumidas por chamada ao dono: INV-1 (`comprar`, `vagasDisponiveis`, F04), INV-3 (preço gravado por `comprar`), INV-5 (`eventoVendavel`, `listarEventosVendaveis`, F03); guarda `exigirParticipante` e `errorPage`/`Layout` de F02. F07 nunca escreve em tabela diretamente.

## Estado do ambiente
F06 (gateway) não está nesta branch: ingressos ficam `pending`. Para confirmar/recusar use `npm run -s probe -- transicionar <ticketId> pending confirmed|declined` e recarregue `/tickets` (contrato, estado (a)). Com F06 integrada valem os prazos do brief.

## Decisões e lacunas
- Mensagem de erro do `POST` usa a página do evento com `role="alert"`; 404/500 usam página simples com o título como mensagem.
- Evento em `/tickets` é texto simples; se o evento sumisse, o nome sai vazio (não ocorre: eventos não são apagados).
- Prova de concorrência em processo único (20 POSTs); a com processos separados é o item C12 do contrato.
- Verificação manual contra o servidor real (porta 3107): login, vitrine, compra `303 /tickets`, ingresso `pendente`, segunda compra `409`.
