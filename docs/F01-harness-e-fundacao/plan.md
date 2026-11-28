# Implementation Plan: F01 Harness e Fundação

> Plano retroativo: registra o que a F01 entrega, na ordem natural de construção. Nada a implementar; serve de base para a avaliação independente.

**Prerequisites:** Node LTS (>= 20), npm e Git; nenhuma dependência global; nenhum serviço externo.

### Stage 1: Base executável

**1. Aplicação e configuração** - Servidor HTTP com layout comum, `/health` e roteamento, e configuração única por variáveis de ambiente (`APP_PORT` padrão 3001, gateway simulado fixo).

**2. Banco e seed** - Conexão SQLite em `data/`, migrador por arquivos numerados e seed idempotente com as três contas e a chave de parceiro.

### Stage 2: Comandos do avaliador

**3. Subida e queda** - `up` (instala, checa porta, migra, semeia, sobe em background, espera saúde) e `down` (encerra e verifica portas e contêineres), ambos seguros de repetir.

**4. Gates** - `gates` com typecheck e testes automatizados.

### Stage 3: Documentação

**5. README e AGENTS.md** - README com as seções exigidas e credenciais da seed; `AGENTS.md` na raiz e `CLAUDE.md` apontando para ele; `.gitignore` para `data/` e `.run/`.
