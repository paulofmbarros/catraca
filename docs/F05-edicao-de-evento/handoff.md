# Handoff F05 Edição de Evento

Status: ready for evaluation (não é aprovação). Contrato: `docs/F05-edicao-de-evento/contract.md`.

## O que foi construído
- `src/events/edit/atualizar.ts`: `atualizarEvento(db, id, valor)`, transação imediata externa; lotação delegada a `alterarLotacao` (F04, aninhada vira SAVEPOINT); `UPDATE` condicional a `status <> 'cancelled'`; recusa desfaz tudo.
- `src/events/edit/estado.ts`: `estadoEdicao` (WeakMap por Context), `centavosParaCampo`.
- `src/events/edit/edicao.secao.tsx`: seção `edicao` (ordem 20), formulário pré-preenchido, `Evento atualizado` só com `?edicao=ok`, substituição em evento cancelado.
- `src/events/edit/routes.tsx`: `POST /organizer/events/:eventId/edit` (303 / 422 / 403 / 404); registrado em `src/routes/index.ts` (uma linha).
- Testes: `tests/events/edit/{atualizar,estado,http,concorrencia}.test.ts`. Sem migração, sem dependência nova.

## Como subir
`npm run up` (padrão `http://localhost:3001`; `APP_PORT`/`DB_PATH` alteram), `npm run down` ao final, `RESET=1 npm run seed` recria o banco. Credenciais e chave de parceiro: `README.md` (organizador.a/b@catraca.test, participante@catraca.test, `catraca-partner-dev-key`).

## Invariantes
Consumidas (não reimplementadas): INV-1 (`alterarLotacao`, F04), INV-3 (só `events.price_cents` é escrito), INV-5 (`status` nunca escrito), INV-6 (`exigirDonoDoEvento`, F02); R01 por `validarCamposEvento` (F03). F05 não é dona de nenhuma.

## Estado de verificação
Smoke manual em porta 3105 de C1, C2, C5, C10, C13: ok. `npm run gates`: passou.

## Lacunas conhecidas
- Itens de vitrine/API (C6 parte, C15) dependem de F07/F08 (ausentes nesta branch).
- Não há teste de edição simultânea com processos HTTP além do C13 manual; a unidade cobre sem mistura via transação.
