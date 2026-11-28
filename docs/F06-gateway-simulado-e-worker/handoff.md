# Handoff F06 Gateway Simulado e Worker

Status: `ready for evaluation` (não é aprovação; o avaliador independente roda `contract.md`).

## O que foi construído
- Migração `src/db/migrations/0005_gateway.sql`: estende `payments` com `due_at`, `outcome`, `applied_at`, `applied_result`; índice parcial `ix_payments_a_aplicar`; gatilhos `pagamento_dominio_invalido`, `pagamento_ja_aplicado`, `pagamento_agendamento_imutavel`.
- `src/payments/gateway/`: `outcomes.ts` (tabela final do cartão -> resultado e banda; sorteio injetável), `repository.ts` (agendamento por varredura, vencidos, `buscarPagamentoGateway`), `apply.ts` (aplicação em `BEGIN IMMEDIATE`), `worker.ts` (`executarCiclo`, `iniciarWorker`, 250 ms), `index.ts`.
- `src/server.ts`: inicia o worker depois de `migrate`/`seed` e o para no `shutdown`. `createApp` não inicia o worker.
- README (Decisões) e AGENTS.md (seção do gateway) atualizados. Sem rota HTTP, tela ou sonda nova (A13/A14).

## Como subir e resetar
- `npm run up` / `npm run down` / `npm run gates`. Porta padrão `APP_PORT=3001`; `DB_PATH` altera o banco (exporte o mesmo valor no shell que lê o banco). Reset: `npm run down`, apagar o arquivo do banco, `npm run up` (ou `RESET=1 npm run seed`).
- Credenciais e chave de parceiro: `README.md` (organizador A `organizador.a@catraca.test` / `Organizador-A-1`; chave `catraca-partner-dev-key`).
- Compra para exercitar: `npm run -s probe -- comprar <eventoId> <email> <cartao16> api` (sonda de F04).

## Invariantes
- Dona de INV-8 (`src/payments/gateway/`).
- Consome INV-2 (`transicionarIngresso` de F04; F06 não escreve `UPDATE tickets` e não decide quem está cancelado) e INV-1 (só muda o status; `vagasOcupadas` faz a conta).

## Decisões e desvios
- Número da migração: `0005` estava livre na `main` e nas worktrees da wave no momento da implementação.
- `comprar` só injeta relógio no `tickets.created_at`; `payments.created_at` usa o relógio do banco. O atraso conta desde `payments.created_at` (spec A1); os testes retrocedem esse campo por UPDATE quando precisam de compra antiga.
- `aplicarPagamento` com pagamento inexistente devolve `ja_aplicado` (spec 5.2); `outcome` nulo com `due_at` não nulo trata como `nao_vencido`.

## Verificação própria (não é aprovação)
- `npm run gates`: tsc limpo, 25 arquivos / 199 testes passando (inclui `tests/payments/gateway/*`: tabela, migração, agendamento, aplicação, worker, concorrência com 2 conexões e 2 processos, servidor completo com escala de teste).
- Execução manual contra `npm run up` (APP_PORT 3106, banco próprio): `0001` confirmou em 3,5 s; `0002` recusou em 4,5 s; `0003` ficou `pending` até ~31 s e `confirmed` aos 31 s; `0004` `declined` aos 37,8 s; reinício `down`/`up` e `kill -9` com resposta em voo mantiveram `due_at` e resolveram no horário.

## Lacunas conhecidas
- Itens do contrato não repetidos manualmente: C11 (cancelamento simulado com respostas tardias, coberto por testes `tardia_*` e `disputa_com_cancelamento`), C12 (falha injetada, coberto por `falha_em_um_nao_bloqueia_os_demais`), C14 (dois servidores; coberto por `dois_processos_workers`), C15 (coberto por `sem_escala_em_producao`), C9/C9b (aplicação na volta; coberto por `queda_cobre_o_vencimento`), C20/C21 (dependem de F07/F08).
