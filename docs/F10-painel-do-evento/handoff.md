# Handoff F10 Painel do Evento (ready for evaluation)

Sem alegação de correção; o avaliador verifica contra `contract.md`.

## O que foi construído
- `src/dashboard/painel.ts`: `calcularPainel(db, eventoId)` (INV-4), `PAINEL_ROTULOS`, `valoresDoPainel`. Uma transação de leitura; só lê.
- `src/dashboard/painel.secao.tsx`: seção `painel` (ordem 10) da página de gestão `GET /organizer/events/{id}`, seis parágrafos `Rótulo: valor` com `data-metrica`. Sem rota própria (`.../painel` e `.../dashboard` dão 404).
- Documentação: seção "Painel" no `AGENTS.md` e linha em `README.md` > Decisões. Sem migração, sem dependência, sem variável nova, `src/events/*` e `src/routes/index.ts` intocados.
- Testes: `tests/dashboard/{painel,consistencia,secao}.test.ts` (23 testes).

## Invariantes
- Dona: INV-4 (`calcularPainel`).
- Reusa: INV-1 (`vagasDisponiveis`), INV-2 (só lê status/check-in), INV-3 (`pricePaidCents` por ingresso), INV-6 (guarda de F02 já aplicada pela rota de F03), `formatarReais` e registro de seções de F03.

## Como rodar
- `npm run up` (padrão `http://localhost:3001`; `APP_PORT`, `DB_PATH` opcionais), `RESET=1 npm run seed` recria o banco, `npm run down`, `npm run gates`.
- Contas e chave de parceiro: `README.md` (organizador A `organizador.a@catraca.test`, B `organizador.b@catraca.test`, participante `participante@catraca.test`).
- Estado do ambiente: depende do que está integrado na `main`; nesta branch só F01 a F04 existem (estado "isolada"): monte estados pela sonda de F04 (`npm run -s probe -- ...`) e pela interface de F03.

## Estado e lacunas conhecidas
- AT-16 (gateway real) e os trechos que dependem de F06 a F09/F11 só são exercitáveis depois da integração.
- A seção descoberta é carregada uma vez por processo: reiniciar o servidor após `up` já cobre.
