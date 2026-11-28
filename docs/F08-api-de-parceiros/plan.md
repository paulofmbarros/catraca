# Implementation Plan: F08 API de Parceiros

**Prerequisites:**
- F01, F02, F03 e F04 integradas na `main` (`npm run up`, `down`, `gates`; guarda `exigirChaveParceiro` já montada em `/api/partner/*`; `listarEventosVendaveis` e `formatarInicioIso` de F03; `comprar`, `vagasDisponiveis` e `buscarIngressoPorId` de F04)
- Node LTS (>= 20); nenhuma dependência nova (Hono, better-sqlite3, tsx e Vitest já instalados); nenhuma migração
- Variáveis de ambiente já existentes: `APP_PORT`, `DB_PATH`, `PARTNER_API_KEY`; nenhuma nova
- Branch e worktree próprios para a feature; PR para a `main`; conflito trivial esperado em `src/routes/index.ts` (uma linha por feature da Wave 5)
- Ler antes: Seção 1 (Assumptions A1 a A16), Seção 5 (contratos) e Seção 8 (invariantes consumidas) da spec, mais a seção "Módulo de ingressos" do `AGENTS.md`

### Stage 1: Rotas de leitura e serialização

**1. Serialização do contrato** - Criar o módulo de serialização que transforma evento e ingresso nos objetos exatos do contrato fixo (chaves, `startsAt` com `-03:00`, `checkedIn` booleano), conforme a Seção 5 e A9, A10. Sem dados extras nas respostas.

**2. Listagem de eventos à venda** - Registrar a rota de listagem usando a listagem única de eventos vendáveis de F03 e as vagas disponíveis de F04, com respostas JSON e `Cache-Control` conforme A9 e A11. Não repetir nenhuma condição de venda nem conta de vagas.

**3. Consulta de ingresso** - Registrar a rota de consulta por id de ingresso de qualquer canal, com o `404 ticket_not_found` do contrato, conforme A10.

**4. Registro das rotas** - Acrescentar a linha de registro em `src/routes/index.ts` e confirmar que a guarda de chave de F02 continua sendo a única barreira de acesso, conforme A1 e A2.

### Stage 2: Compra e fechamento

**5. Rota de compra** - Registrar a rota de compra: ler o corpo com tolerância, chamar `comprar` no canal `api` e traduzir cada resultado para o status e o corpo fixos (`202`, `422`, `404`, `409`), com `500 internal_error` para exceção, conforme A3 a A8 e A13. A ordem dos erros vem de F04; nada de checagem própria de evento ou vaga.

**6. README e AGENTS.md** - Documentar no README exemplos `curl` das três rotas com a chave do README e os erros previstos, e acrescentar no `AGENTS.md` uma linha dizendo que a API de parceiros é só tradução HTTP e que as regras ficam em F02, F03 e F04, conforme Seção 2.

**7. Handoff** - Registrar em `docs/F08-api-de-parceiros/handoff.md` como subir, o que foi construído, as invariantes consumidas (INV-1, INV-5) e as decisões A1 a A16 que o avaliador deve conhecer, além de lacunas conhecidas.
