# Implementation Plan: F07 Vitrine e Meus Ingressos

**Prerequisites:**
- F01, F02, F03 e F04 integradas na `main` (`npm run up`, `down`, `gates`; guardas em `src/identity/guards.ts`; `listarEventosVendaveis` e `buscarEventoPorId` em `src/events`; `comprar`, `vagasDisponiveis` e `listarIngressosDoParticipante` em `src/tickets`)
- Node LTS (>= 20); nenhuma dependência nova e nenhuma migração (Seção 6 da spec)
- Variáveis de ambiente já existentes (`APP_PORT`, `DB_PATH`, `PARTNER_API_KEY`); nenhuma nova
- Branch e worktree próprios para a feature; PR para a `main`; F05, F06, F08, F09 e F10 são paralelas (o único arquivo compartilhado é `src/routes/index.ts`, com conflito trivial de merge)
- Ler antes: Seção 1 (Assumptions A1 a A18), Seção 5 (contratos de rota) e Seção 8 (invariantes consumidas) da spec

### Stage 1: Interface pública

**1. Páginas** - Criar o módulo de visões com a vitrine, a página do evento (formulário, `Ingressos esgotados` ou aviso ao organizador), a página de erro de evento indisponível e a página de Meus ingressos, reaproveitando o layout comum e os formatadores de F03, conforme as seções 5.1, 5.2 e 5.4 da spec.

**2. Vitrine e página do evento** - Implementar as rotas de leitura da vitrine e do evento sobre a listagem e o predicado de vendável de F03 e a contagem de vagas de F04, sem cache e sem reordenar nem refiltrar, conforme A4, A5, A9 e A11.

**3. Substituir a página inicial provisória** - Registrar o módulo em `src/routes/index.ts` e remover a rota e a função da página inicial provisória, mantendo o cabeçalho de F02, conforme A15.

### Stage 2: Compra e Meus ingressos

**4. Compra** - Implementar o envio do formulário, protegido pela guarda de participante de F02, que chama a compra de F04 no canal da vitrine com os dados da sessão e traduz cada resultado (criado, cartão inválido, indisponível, esgotado, erro interno) na resposta da tabela 5.3, sem logar nem devolver o número do cartão, conforme A2, A6 a A8 e A14.

**5. Meus ingressos** - Implementar a rota protegida que lista os ingressos do participante da sessão, do mais recente ao mais antigo, com evento, rótulo de status e código, conforme A12 e a seção 5.4.

### Stage 3: Verificação e entrega

**6. Handoff** - Registrar em `docs/F07-vitrine-e-meus-ingressos/handoff.md` como subir e resetar, o que foi construído, as invariantes consumidas e o estado do ambiente (F06 presente ou ausente, e como simular a resposta do gateway com a sonda de F04), as lacunas conhecidas e os comandos para repetir os itens do contrato.
