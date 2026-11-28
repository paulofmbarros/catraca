# Implementation Plan: F11 Cancelamento de Evento

**Prerequisites:**
- F02, F03, F04, F06 (e F05, F09, F10 para a página completa) integradas na `main`
- Node LTS (>= 20); nenhuma dependência nova; nenhuma variável de ambiente nova
- Nenhuma migração; nenhum arquivo de `src/events/`, `src/identity/`, `src/tickets/`, `src/payments/`, `src/checkin/` ou `src/dashboard/` é editado
- Branch e worktree próprios (`feat/F11-cancelamento-de-evento`); PR para a `main`

### Stage 1: Regra de cancelamento (R11)

**1. Função de cancelamento** - Criar a função transacional que relê o evento, recusa rascunho, já cancelado e inexistente, muda o evento para cancelado e transiciona os ingressos pelo ponto único de F04, desfazendo tudo em qualquer falha, conforme a Seção 5 da spec. Cobrir atomicidade, evento sem ingressos e evento passado nos testes do implementador.

### Stage 2: Rota e seção

**2. Estado da requisição** - Criar o pequeno mapa por requisição que leva a etapa "confirmar" da rota para a seção, sem estender arquivos compartilhados.

**3. Marcação e seção** - Criar a view dos dois passos e registrar a seção "Cancelar evento" (ordem 90) no formato descoberto por diretório, visível só para evento publicado, com os textos exatos das decisões A3 e A5.

**4. Rota do POST** - Implementar a rota na ordem de guardas da Seção 5 (área, evento, dono, status, confirmação, cancelamento), com os códigos `200`, `303`, `409`, `404` e `500` da tabela, e registrá-la com uma linha em `src/routes/index.ts`.

### Stage 3: Entrega

**5. Provas de concorrência e de resposta tardia** - Escrever os testes de dois cancelamentos simultâneos, de compras durante o cancelamento e de resposta tardia do gateway, usando só as funções públicas de F04 e F06.

**6. Documentar** - Acrescentar a `AGENTS.md` o bloco "Cancelamento (F11)" e preparar o `handoff.md` com as premissas A1 a A9 e o estado em que cada item do `contract.md` pode ser verificado.
