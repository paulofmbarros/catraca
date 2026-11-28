# Implementation Plan: F05 Edição de Evento

**Prerequisites:**
- F02, F03 e F04 integradas na `main` (`npm run up`, `down`, `gates`; migrações `0001` a `0004`; seed com as três contas; guardas de `src/identity/guards.ts`; módulo `src/events` com `validarCamposEvento`, `buscarEventoPorId`, `paraCampoDataHora` e o registro de seções; `alterarLotacao` em `src/tickets/seats.ts`)
- Node LTS (>= 20); nenhuma dependência nova (Hono JSX, better-sqlite3 e Vitest já instalados); nenhuma migração
- Variáveis de ambiente já existentes: `APP_PORT`, `DB_PATH`, `PARTNER_API_KEY`; nenhuma nova
- Branch e worktree próprios para a feature (Wave 5); PR para a `main`; único ponto de contato esperado com outras features: `src/routes/index.ts`
- Ler antes: Seção 1 (Assumptions A1 a A15), Seção 5 (contratos) e Seção 8 da spec

### Stage 1: Núcleo da edição

**1. Gravação atômica da edição** - Criar o módulo que aplica a edição de ponta a ponta em uma única transação imediata, delegando a lotação a F04, gravando os demais campos de forma condicional ao evento não estar cancelado e devolvendo o motivo de cada recusa, conforme A8 a A10 e a Seção 5.3 da spec.

**2. Estado por requisição e formatação de campo** - Criar o estado de edição por requisição (valores digitados e erros por campo) e o formatador do preço para o campo do formulário, conforme A4 e A6.

### Stage 2: Interface e rota

**3. Seção "Editar evento"** - Criar o arquivo de seção descoberto por diretório, com o formulário pré-preenchido, a mensagem de sucesso, os erros por campo e a substituição por mensagem fixa em evento cancelado, conforme A3, A5 e a Seção 5.2.

**4. Rota de edição e registro** - Implementar o envio da edição respeitando a ordem área, carregar evento, guarda de dono, evento cancelado, validação R01 e gravação, mapeando cada resultado para a resposta da Seção 5.1, e registrar a rota com uma linha em `src/routes/index.ts`.
