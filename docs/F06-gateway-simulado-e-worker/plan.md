# Implementation Plan: F06 Gateway Simulado e Worker

**Prerequisites:**
- F01, F02, F03 e F04 integradas na `main` (`npm run up`, `down`, `gates`; migrações `0001` a `0004`; tabela `payments` e `transicionarIngresso` em `src/tickets/`; `loadConfig` com `gatewayDelayScale`)
- Node LTS (>= 20); nenhuma dependência nova (better-sqlite3, tsx e Vitest já instalados)
- Variáveis de ambiente já existentes: `APP_PORT`, `DB_PATH`, `GATEWAY_DELAY_SCALE` (só vale com `NODE_ENV=test`); nenhuma nova
- Branch e worktree próprios; PR para a `main`. Arquivos tocados fora de `src/payments/gateway/`: `src/db/migrations/0005_gateway.sql` (ou o próximo número livre), `src/server.ts`, `README.md` (só a linha do gateway em Decisões) e `AGENTS.md` (só a seção do gateway). Não editar `src/tickets/*`, `src/routes/index.ts` nem migrações existentes (a Wave 5 corre em paralelo)
- Ler antes: Seção 1 (Assumptions A1 a A15), Seção 5 (contrato) e Seção 8 (mecanismo de INV-8) da spec; `contract.md` para os itens que o avaliador vai rodar

### Stage 1: Esquema e regras do gateway

**1. Migração do gateway** - Adicionar a migração que estende a tabela de pagamentos de F04 com o horário de vencimento, o resultado previsto e o registro de aplicação, mais o índice parcial e os gatilhos de escrita única e de agendamento imutável, conforme a Seção 6 da spec. Não editar migrações anteriores e conferir o número livre na `main`.

**2. Tabela de respostas e sorteio de atraso** - Criar a definição única de final do cartão para resultado e banda, os limites das bandas curta e longa e o sorteio injetável (gerador e escala), conforme a Seção 5.1 e A4. A escala só chega ao sorteio vinda da configuração.

**3. Agendamento dos pagamentos** - Implementar o acesso a pagamentos do gateway: agendar por varredura os pagamentos sem vencimento a partir do instante da compra, listar os vencidos e ler o estado de um pagamento, conforme A1, A2 e a Seção 5.2.

### Stage 2: Aplicação e worker

**4. Aplicação de uma resposta (INV-8)** - Implementar a aplicação atômica e única de uma resposta vencida: marcar como aplicada e chamar a transição condicional de F04 na mesma transação imediata, confirmando, recusando ou descartando a resposta tardia, conforme A6, A7 e a Seção 8.2. Nenhuma regra de status ou de vagas é reescrita aqui.

**5. Ciclo e laço do worker** - Implementar o ciclo (agendar e aplicar os vencidos, isolando a falha de cada pagamento) e o laço em processo com intervalo de 250 ms, sem reentrada, ciclo imediato ao iniciar e parada limpa, conforme A5 e A8. O ponto de importação reexporta o contrato público da Seção 5.2.

### Stage 3: Integração, documentação e verificação

**6. Ligar o worker ao servidor** - Iniciar o worker em `src/server.ts` depois da migração e da seed, parando-o no encerramento, sem iniciá-lo dentro de `createApp`, conforme A10. Confirmar que `up` e `down` continuam funcionando e que o produto responde antes do primeiro ciclo.

**7. Testes automatizados** - Escrever a suíte da Seção 7 da spec (tabela e sorteio, migração, agendamento, aplicação, worker, concorrência com duas conexões e dois processos, servidor completo com escala de teste) e fazer `npm run gates` passar. Nenhum teste espera 30 s reais.

**8. README e AGENTS.md** - Preencher em Decisões do README o item de como a resposta assíncrona do gateway foi implementada (mecanismo de INV-8, bandas, descarte, reinício) e registrar no `AGENTS.md` o contrato do módulo do gateway para F11. Editar só as linhas do gateway para não conflitar com as demais features da wave.

**9. Verificação contra o contrato** - Subir com `npm run up` e executar os itens do `contract.md`, incluindo os de espera (aos 29 e 45 s) e os de reinício (`down`/`up` e `kill -9`), registrando o que passou e o que ficou de fora no `handoff.md`. Terminar em `ready for evaluation`; nunca aprovar a própria feature.
