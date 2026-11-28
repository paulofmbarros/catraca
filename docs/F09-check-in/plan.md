# Implementation Plan: F09 Check-in

**Prerequisites:**
- F02, F03 e F04 integradas na `main` (guardas e layout, registro de seções por diretório e página de gestão, módulo de ingressos com `marcarCheckIn` e `buscarIngressoPorCodigo`)
- Node LTS (>= 20); nenhuma dependência nova (Hono JSX, better-sqlite3 e Vitest já instalados)
- Variáveis de ambiente: nenhuma nova (`APP_PORT`, `DB_PATH`, `PARTNER_API_KEY` existentes)
- Nenhuma migração e nenhum arquivo de `src/events/*`, `src/identity/*` ou `src/tickets/*` é editado
- Branch e worktree próprios para a feature; PR para a `main`

### Stage 1: Decisão do check-in (INV-7)

**1. Mensagens e normalização** - Criar o módulo único das cinco mensagens de R10, do texto de falha e da normalização do código, conforme a Seção 3 e a Seção 8.2 da spec. Esse módulo é a única fonte do texto para esta feature e para F11.

**2. Serviço de validação** - Implementar a função que aplica a lista de R10 na ordem fixa sobre leituras de F03 e F04 e que libera a entrada somente quando a marcação de F04 reporta que esta chamada marcou. Cobrir a releitura em caso de corrida e a falha de gravação, sem nunca devolver liberação nesses casos (A10, A11).

### Stage 2: Seção e rota na página de gestão

**3. Marcação da seção** - Criar a view do formulário (campo de código e botão `Validar`) e do elemento de resultado em destaque logo abaixo do campo, com o gancho estável e o escape do valor digitado descritos na Seção 5 da spec.

**4. Seção descoberta por diretório** - Registrar a seção "Check-in" (ordem 30) no formato de F03, lendo o resultado da requisição corrente por um pequeno mapa indexado pela requisição, sem tocar nos arquivos compartilhados. A seção aparece em qualquer status do evento.

**5. Rota do POST** - Criar a rota de envio do código seguindo a ordem de guardas da Seção 5: middleware de organizador, evento carregado, guarda de dono de F02, e só então o corpo. Devolver a página de gestão completa de F03 com o resultado e o status HTTP correto, e registrar a rota com uma linha em `src/routes/index.ts`.

### Stage 3: Entrega para consumidores

**6. Documentar o módulo** - Acrescentar a `AGENTS.md` o bloco "Módulo de check-in (F09: importe, nunca reimplemente)" com os nomes exportados, o gancho `resultado-checkin` e a regra de que o texto das mensagens vem de `mensagens.ts`. Preparar o `handoff.md` com as decisões A1 a A14 da spec e o estado em que cada item do `contract.md` pode ser verificado.
