# Implementation Plan: F02 Identidade e Acesso

**Prerequisites:**
- F01 integrada na `main` (`npm run up`, `down`, `gates` funcionando; migração `0001` e seed presentes)
- Node LTS (>= 20), dependências já instaladas pela F01 (Hono, better-sqlite3, Vitest); nenhuma dependência nova
- Variáveis de ambiente já existentes: `APP_PORT`, `DB_PATH`, `PARTNER_API_KEY` (padrão documentado no README)
- Branch e worktree próprios para a feature; PR para a `main`

### Stage 1: Persistência de identidade

**1. Migração de sessões** - Adicionar a migração `0002` que cria o armazenamento de sessões e reforça a unicidade de e-mail sem diferenciar maiúsculas, conforme a Seção 6 da spec.

**2. Armazenamento de sessões** - Implementar o módulo de sessões: criar, consultar, apagar, expirar e montar/limpar o cookie, com o token nunca guardado em claro (Seção 1, A2/A3).

**3. Contas de usuário** - Implementar o módulo de usuários: normalização e validação dos campos de cadastro, criação de participante, busca por e-mail e autenticação de credenciais com a mesma resposta para e-mail inexistente e senha errada.

### Stage 2: Guardas de acesso

**4. Sessão no contexto e guardas de papel** - Criar o middleware que lê o cookie e expõe a identidade, e as guardas de participante e de organizador com os redirecionamentos e mensagens da Seção 5.4.

**5. Guarda de propriedade do evento** - Criar a guarda que decide se o organizador logado é dono do evento e devolve a resposta única de "Evento não encontrado", idêntica para evento inexistente (INV-6).

**6. Guarda de chave de parceiro e checagem de origem** - Criar a guarda de `X-Api-Key` com comparação em tempo constante e a checagem de `Origin` para métodos não seguros.

### Stage 3: Interface e rotas

**7. Layout compartilhado** - Criar o layout HTML comum em português com cabeçalho que muda conforme a sessão (visitante, participante, organizador) e as páginas de erro reutilizáveis.

**8. Rotas de cadastro, login e logout** - Implementar as telas e ações de identidade com as mensagens e códigos da Seção 5, sem campo de papel e ignorando qualquer tentativa de enviá-lo.

**9. Área do organizador** - Implementar a página de entrada de `/organizer` e montar a guarda de organizador sobre todo o prefixo `/organizer/*`.

### Stage 4: Integração e documentação

**10. Fiação da aplicação** - Compor, em `createApp`, os middlewares na ordem da Seção 2, criar o registro explícito de rotas para as próximas features e migrar a página inicial para o layout compartilhado.

**11. Documentação** - Registrar no README (Decisões) como a identidade e a propriedade do evento foram implementadas e atualizar o `AGENTS.md` com o contrato das guardas que as demais features devem chamar.
