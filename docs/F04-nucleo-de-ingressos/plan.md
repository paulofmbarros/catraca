# Implementation Plan: F04 Núcleo de Ingressos

**Prerequisites:**
- F01, F02 e F03 integradas na `main` (`npm run up`, `down`, `gates`; migrações `0001` a `0003`; seed com as três contas; módulo `src/events` com `eventoVendavel` e `buscarEventoPorId`; `normalizeEmail` em `src/identity/users.ts`)
- Node LTS (>= 20); nenhuma dependência nova (better-sqlite3, Hono, tsx e Vitest já instalados)
- Variáveis de ambiente já existentes: `APP_PORT`, `DB_PATH`, `PARTNER_API_KEY`; nenhuma nova. A sonda usa o mesmo `DB_PATH` do servidor
- Branch e worktree próprios para a feature; PR para a `main`
- Ler antes: Seção 1 (Assumptions A1 a A23), Seção 5 (contratos) e Seção 8 (mecanismos de concorrência) da spec

### Stage 1: Esquema e modelo

**1. Migração de ingressos** - Adicionar a migração `0004` com as tabelas de ingressos e de pagamentos pendentes, os índices, as checagens de domínio e os gatilhos de defesa em profundidade, inclusive o gatilho de lotação mínima na tabela de eventos, conforme a Seção 6 da spec. Não editar migrações já aplicadas.

**2. Modelo do ingresso** - Criar os tipos, os valores e rótulos de status, o conjunto de status que ocupam vaga, a tabela de transições permitidas, os canais e o mapeamento linha do banco para ingresso, conforme a Seção 5.1.

**3. Identificadores** - Implementar a geração do código de ingresso e do id de ingresso com sorteio criptográfico sem viés, injetáveis para tornar a colisão reproduzível, conforme A6 e A10.

### Stage 2: Dono das vagas e da compra

**4. Vagas e lotação** - Implementar a contagem única de vagas ocupadas, as vagas disponíveis (zero em evento cancelado) e a alteração de lotação em transação imediata com a checagem R03, conforme a Seção 5.2 e A12, A13.

**5. Compra** - Implementar a validação do corpo, a reserva atômica em uma transação imediata (reler o evento, aplicar o predicado de F03, contar, inserir o ingresso pendente com o preço vigente e o pagamento pendente), a nova tentativa em colisão de código e o resultado tipado na ordem de validação do brief, conforme a Seção 5.3 e A4, A7 a A11, A23.

### Stage 3: Transições, consultas e sonda

**6. Transições e check-in** - Implementar o ponto único de mudança de status condicional ao status atual e a marcação condicional de check-in, sem abrir transação própria, conforme a Seção 5.4 e A14, A15.

**7. Consultas** - Implementar a busca por id, a busca por código dentro do evento, a listagem do participante e do evento, a contagem por status e a leitura do pagamento do ingresso, conforme a Seção 5.5 e A19.

**8. Sonda de linha de comando** - Criar a sonda com os subcomandos da Seção 5.8, a saída JSON de uma linha, o código de saída em erro e as rajadas em processos separados com largada sincronizada, e registrar o script correspondente em `package.json`. Nunca imprimir número de cartão.

### Stage 4: Documentação e integração

**9. README** - Preencher em Decisões como R07 foi garantida sob concorrência (transação imediata, relido do evento sob o bloqueio, gatilhos de defesa) e registrar a sonda como a forma de provar a regra, conforme a Seção 8.

**10. AGENTS.md** - Acrescentar a seção "Módulo de ingressos (F04: chame, nunca reimplemente)" com os nomes, o que cada função devolve e as garantias para F05 a F11 da Seção 5.6, mais o comando da sonda.

**11. Handoff** - Registrar em `docs/F04-nucleo-de-ingressos/handoff.md` como subir e resetar, o que foi construído, as invariantes donas e consumidas, o estado do ambiente (branch isolada: nenhuma rota de compra) e as lacunas conhecidas, para o avaliador.
