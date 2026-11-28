# Handoff: F11 Cancelamento de Evento

Estado: ready for evaluation (não é aprovação). Branch `feat/F11-cancelamento-de-evento`.

## Como rodar
`npm run up` (único passo; `npm run down` ao final). Base `http://localhost:3001` (`APP_PORT` altera). Credenciais e chave de parceiro: `README.md` (organizador A/B, participante, `catraca-partner-dev-key`). `RESET=1 npm run seed` recria o banco.

## O que foi construído
- `src/cancelamento/cancelar.ts`: `cancelarEvento`, transação única (INV-2 via `transicionarIngresso`, F04).
- `src/cancelamento/routes.tsx`: `POST /organizer/events/:eventId/cancel` em dois passos (200 confirmação, 303 sucesso, 409 rascunho/já cancelado, 404 outro dono, 500 falha).
- `src/cancelamento/cancelamento.secao.tsx` + `views.tsx` + `estado.ts`: seção "Cancelar evento" (ordem 90), visível só em evento publicado.
- Uma linha em `src/routes/index.ts`; bloco em `AGENTS.md`. Nenhuma migração.

## Invariantes
Não é dona de nenhuma. Consome por nome: `transicionarIngresso` (INV-2, F04), `exigirDonoDoEvento` (INV-6, F02), `eventoVendavel` via reserva de F04 (INV-5, F03), descarte de `aplicarPagamento` (INV-8, F06), `calcularPainel` (INV-4, F10), mensagens de check-in (INV-7, F09). F11 não escreve `UPDATE tickets` nem toca em `payments`.

## Premissas (spec A1 a A9) seguidas
Botão da etapa 2 com o texto exato do PRD; só `confirmar=sim` confirma; rascunho/já cancelado 409; evento passado pode ser cancelado; `GET` na rota não cancela.

## Lacunas conhecidas
- Itens do contract com espera real do gateway (C7, C8, C18: 6 s, 25 s, 45 s) e com reinício do servidor não foram exercidos pelo implementador contra o servidor real; cobertos por testes de domínio (`aplicarPagamento` com vencimento forçado).
- Testes de "concorrência" de compra vs cancelamento rodam no mesmo processo (SQLite síncrono, serializados pelo bloqueio); a rajada HTTP real é do contract C15/C16.
