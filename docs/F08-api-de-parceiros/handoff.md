# Handoff F08 API de Parceiros

Status: ready for evaluation (não é aprovação).

## O que foi construído
- `src/partner/routes.ts` (`registrarParceiros`): `GET /api/partner/events`, `POST /api/partner/events/:eventId/purchases`, `GET /api/partner/tickets/:ticketId`.
- `src/partner/dto.ts`: serialização com as chaves exatas do contrato (`startsAt` com `-03:00`, `checkedIn` booleano).
- Uma linha em `src/routes/index.ts` (`registrarParceiros(app); // F08`). Sem migração, sem dependência nova.
- Testes: `tests/partner/{dto,http,concurrency}.test.ts`. README (exemplos `curl`) e AGENTS.md atualizados.

## Como subir
`npm run up` (base `http://localhost:3001`, `APP_PORT` altera); `RESET=1 npm run seed` recria o banco; `npm run down` ao final.
Chave de parceiro: `catraca-partner-dev-key`. Contas da seed no README (organizador A `organizador.a@catraca.test` / `Organizador-A-1`, participante `participante@catraca.test` / `Participante-1`). A seed não traz eventos: crie e publique pelo fluxo do organizador (ver preparação do contract.md).

## Invariantes
- Dona de nenhuma. Consome INV-1 (`comprar`, `vagasDisponiveis`, F04), INV-5 (`listarEventosVendaveis` F03; `eventoVendavel` dentro de `comprar`), lê INV-2 (status). Guarda de chave é de F02 (não reaplicada).

## Decisões relevantes (spec A1 a A16)
- Ordem dos erros herdada de `comprar`: 401 (F02) > 422 > 404 > 409. Corpo ilegível, vazio, não objeto ou maior que 16 KiB: `422 invalid_request` antes de qualquer consulta.
- `Content-Type` tolerante; campos extras ignorados; exceção interna: `500 internal_error`.
- `Cache-Control: no-store` nas respostas de sucesso das rotas.

## Lacunas conhecidas
- Teste de concorrência usa `Promise.all` com `app.request` no mesmo processo (a concorrência real entre processos está em `tests/tickets/concurrency.test.ts`, F04); a rajada HTTP real (C11) deve ser provada pelo avaliador.
- Variante de chave com espaço no fim (C1) depende do tratamento de F02; não testada aqui (clientes HTTP aparam o valor).
- Itens que dependem de F06/F07/F09/F11 não foram exercitados nesta branch isolada.
