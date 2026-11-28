# Handoff: F02 Identidade e Acesso

Status: **ready for evaluation** (não é aprovação; a avaliação independente usa só o `contract.md`, este arquivo, a spec e o PRD).

## O que foi construído
- Migração `0002_sessions.sql`: tabela `sessions` (só o SHA-256 do token) e índice único em `lower(email)`.
- Cadastro de participante (`/register`), login (`/login`), logout (`POST /logout`), entrada do organizador (`/organizer`).
- Guardas em `src/identity/guards.ts` (contrato abaixo), layout comum em `src/web/layout.tsx`, registro de rotas em `src/routes/index.ts`.
- Middlewares montados em `createApp`, nesta ordem: sessão, checagem de `Origin` (POST), chave de parceiro em `/api/partner/*`, guarda de organizador em `/organizer/*`.

## Como subir e reiniciar o estado
- Subir: `npm run up` (clone limpo, único passo). Derrubar: `npm run down`. Gates: `npm run gates`.
- Base URL: `$WEB` = `$API` = `http://localhost:3001` (`APP_PORT` altera).
- Zerar o banco: `npm run down && RESET=1 npm run seed && npm run up`.
- Contas da seed e chave de parceiro: `README.md` (organizadores A e B, participante, `catraca-partner-dev-key`).

## Invariantes
- **Dona:** INV-6 (só o organizador dono vê e opera o evento; "não é seu" e "não existe" respondem igual). Implementada uma vez em `exigirOrganizador` + `exigirDonoDoEvento`.
- **Reutilizadas:** nenhuma de outro dono. Usa apenas contratos da F01 (`openDb`, `migrate`, `loadConfig`, `hashPassword`/`verifyPassword`).

## Contrato das guardas (para as features seguintes)
`usuarioAtual(c)`, `exigirParticipante`, `exigirOrganizador` (já montado), `exigirDonoDoEvento(c, evento)` -> `Response | null`, `exigirChaveParceiro` (já montado), `carregarSessao`, `checarOrigem`, tipo `AppEnv`.

## Desvios da spec
- `owner-guard.test.ts` foi unido a `guards.test.ts` (mesmos cenários).
- O layout e as páginas de erro entraram na etapa 2 (as guardas precisam delas); `paginaInicial` ficou em `layout.tsx` para `app.ts` não precisar de JSX.
- `registrarRotas(app, deps)` recebe `deps`, mas a F02 não o usa (as rotas leem `c.get('db')`).

## Lacunas conhecidas
- Itens do contrato que dependem de eventos reais (R13 com `404` para evento alheio, INV-6 ponta a ponta, `[F02->F03/F05/F07/F09/F10/F11]`) são cobertos pelas features donas; aqui só há prova unitária (`tests/identity/guards.test.ts`).
- `/organizer/events` ainda não existe (F03): visitante recebe `302 /login` e participante `403` antes de qualquer `404`; organizador logado recebe `404` genérico do Hono.
- Sem rate limiting, recuperação de senha ou cadastro de organizador (fora de escopo no PRD).
