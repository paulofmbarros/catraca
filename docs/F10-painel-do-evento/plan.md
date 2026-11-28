# Implementation Plan: F10 Painel do Evento

**Prerequisites:**
- F01, F02, F03 e F04 integradas na `main` (`npm run up`, `down`, `gates`; seed com as três contas; seções de gestão descobertas por `*.secao.tsx` em `src/events/sections.ts`; `buscarEventoPorId` e `formatarReais` de F03; `listarIngressosDoEvento` e `vagasDisponiveis` de F04)
- Node LTS (>= 20); nenhuma dependência nova, nenhuma migração, nenhuma variável de ambiente nova
- Branch e worktree próprios para a feature; PR para a `main`; commits por fase, com staging de arquivos específicos
- Ler antes: Seção 1 (Assumptions A1 a A15), Seção 5 (contratos da função e do HTML) e Seção 8 (INV-4) da spec; `docs/F10-painel-do-evento/contract.md`
- Não editar `src/events/*` nem `src/routes/index.ts`; F10 não tem rota

### Stage 1: Definições do painel (INV-4)

**1. Cálculo do painel** - Criar o módulo dono das definições do painel: uma função que, numa única leitura consistente, relê o evento, agrega os ingressos do evento e pede as vagas disponíveis a F04, devolvendo os seis números definidos na Seção 5.1 (Check-ins só de confirmados, Receita só do preço gravado dos confirmados, Estornados só `refunded`). Conforme A4 e A5; a função só lê.

**2. Rótulos e formato** - Definir no mesmo módulo os rótulos fixos dos seis números e a regra de apresentação (`Rótulo: valor`, receita em reais com vírgula pelo formatador de F03), de modo que seção, testes e consumidores usem os mesmos textos. Conforme A8 e a Seção 5.2.

### Stage 2: Seção na página de gestão e entrega

**3. Seção Painel** - Criar o arquivo de seção descoberto pelo registro de F03 (`id` e `ordem` da Seção 5.2) que chama o cálculo para o evento do contexto e renderiza os seis parágrafos; falha no cálculo deve subir para o isolamento de F03, sem número padrão. Conforme A9, A10 e A11; nenhum arquivo compartilhado é editado.

**4. Documentação para consumidores** - Acrescentar ao `AGENTS.md` a seção "Painel (F10: chame, nunca reimplemente)" com o nome da função, o formato do resultado e a regra de que F09 e F11 não mantêm contagem própria, e registrar no `README.md` (Decisões) como o painel é derivado e consistente. Conforme A13.

**5. Handoff** - Registrar em `docs/F10-painel-do-evento/handoff.md` o que foi construído, o estado do ambiente (isolada ou integrada, quais features já estavam na `main`), como reproduzir cada item do contrato e qualquer decisão que divirja da spec, terminando em `ready for evaluation`.
