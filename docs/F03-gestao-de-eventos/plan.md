# Implementation Plan: F03 Gestão de Eventos

**Prerequisites:**
- F01 integrada na `main` (`npm run up`, `down`, `gates`; migrações `0001`; seed com as três contas)
- F02 integrada na `main` (ou branch da F03 criada a partir da branch da F02, `feat/F02-identidade-e-acesso`, enquanto o PR da F02 não é mesclado): guardas `exigirOrganizador`, `exigirDonoDoEvento`, `usuarioAtual`, layout e `errorPage`, `registrarRotas`, migração `0002`
- Node LTS (>= 20); nenhuma dependência nova (Hono JSX, better-sqlite3 e Vitest já instalados)
- Variáveis de ambiente já existentes: `APP_PORT`, `DB_PATH`, `PARTNER_API_KEY`; nenhuma nova
- Branch e worktree próprios para a feature; PR para a `main`

### Stage 1: Esquema e núcleo de dados do evento

**1. Migração de eventos** - Adicionar a migração `0003` com a tabela de eventos, as checagens de domínio, os índices e os gatilhos de transição de status e de dono imutável, conforme a Seção 6 da spec.

**2. Modelo e predicado de vendabilidade** - Criar o tipo de evento, os valores e rótulos de status e o módulo dono de INV-5 (predicado único e listagem de eventos vendáveis), conforme as Seções 5.6 e 8.

**3. Repositório de eventos** - Implementar geração de id, criação sempre em rascunho com o dono vindo do chamador, busca por id, listagem do organizador e publicação condicional e atômica, com os motivos de recusa da Seção 5.5.

### Stage 2: Regras de entrada e apresentação

**4. Validação R01** - Implementar o validador de campos de evento com as regras e mensagens por campo da Seção 5.3 (data futura no fuso `-03:00`, lotação inteira, preço em centavos sem ponto flutuante, limites de texto), exportado para reutilização por F05.

**5. Formatação** - Implementar os formatadores de reais, data e hora em `-03:00`, ISO com deslocamento e valor de campo de data e hora, usados pelas páginas e pelas features seguintes.

### Stage 3: Páginas, rotas e registro de seções

**6. Registro de seções da página de gestão** - Implementar a descoberta por diretório das seções de gestão, com ordenação, carga única por processo e isolamento de seção com defeito, conforme A15.

**7. Páginas** - Criar as visões da lista de eventos, do formulário de criação (com valores preservados e erro ao lado do campo) e da página de gestão (selo de status, botão `Publicar` só em rascunho, mensagens de recusa e seções).

**8. Rotas de eventos** - Implementar as cinco rotas da Seção 5 respeitando a ordem área, carregar evento e guarda de dono, com `new` antes do parâmetro de id e resposta idêntica para evento inexistente e alheio.

### Stage 4: Integração e documentação

**9. Fiação** - Registrar o módulo de eventos em `src/routes/index.ts` com uma única linha, sem tocar nos demais arquivos de F01 e F02.

**10. Fixtures de seção** - Adicionar as seções de exemplo e com defeito usadas para demonstrar a descoberta por diretório e o isolamento de falha.

**11. Documentação** - Registrar no `README` (Decisões) como o evento vendável e as transições de status foram garantidos, e no `AGENTS.md` o contrato do módulo `src/events` e a convenção `*.secao.tsx` que a Wave 5 deve seguir.
