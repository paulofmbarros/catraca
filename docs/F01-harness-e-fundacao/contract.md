# Contract: F01 Harness e Fundação

## Prerequisites

- **Ambiente:** um clone **limpo** da `main` em pasta vazia (`git clone <repo> $D && cd $D`, ou worktree limpo do ref avaliado), com Node LTS (>= 20), npm e Git. Nada global além disso. Porta 3001 livre (`lsof -i :3001 -sTCP:LISTEN` vazio) ou `APP_PORT` alternativo e `$WEB`/`$API` ajustados.
- **Credenciais (README):** organizador A `organizador.a@catraca.test` / `Organizador-A-1`; B `organizador.b@catraca.test` / `Organizador-B-1`; participante `participante@catraca.test` / `Participante-1`; chave `catraca-partner-dev-key`.
- **Ferramentas:** `curl`, `node`, `npm`, `lsof`, `git`; `docker` opcional.
- **Preparação (shell):**
  ```
  WEB=http://localhost:3001; API=$WEB; KEY=catraca-partner-dev-key
  db() { node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');console.log(JSON.stringify(d.prepare(process.argv[1]).all(...process.argv.slice(2))))" "$@"; }
  login() { curl -s -o /dev/null -w "%{http_code}" -X POST $WEB/login --data-urlencode "email=$1" --data-urlencode "password=$2"; }
  ```
- **Convenções:** "→" introduz o valor exato esperado. Nenhum item exige ler código.

## Items

| Item | How to verify (command or observable effect, with exact expected result) |
|------|--------------------------------------------------------------------------|
| C1 | Subida única de clone limpo (PRD 1, Experience). Em pasta vazia, sem rodar mais nada: `npm run up; echo "exit=$?"` → `exit=0`; a saída contém os endereços `WEB http://localhost:3001` e `API http://localhost:3001` e a confirmação de seed (`seed carregada`). `curl -s -o /dev/null -w "%{http_code}" $WEB/` → `200`; `curl -s $WEB/health` → `{"status":"ok","gatewayMode":"simulated"}`. `db "SELECT role,count(*) n FROM users GROUP BY role ORDER BY role"` → `[{"role":"organizer","n":2},{"role":"participant","n":1}]`. A API de parceiros responde na mesma porta: `curl -s -o /dev/null -w "%{http_code}" -H "X-Api-Key: $KEY" $API/api/partner/events` → `200`. Rodar `npm run up` de novo com o produto já no ar → `exit=0`, mensagem `já em execução`, sem segundo processo. |
| C2 | `down` (PRD 2, Experience, Error Handling). Com o produto no ar: `npm run down; echo "exit=$?"` → `exit=0`, saída com o processo encerrado e `ok: nenhuma porta responde e nenhum container do projeto`. `curl -s -o /dev/null -w "%{http_code}" --max-time 3 $WEB/health` → `000` (sem resposta); `lsof -i :3001 -sTCP:LISTEN` → vazio; `docker ps --filter name=catraca --format '{{.Names}}'` → vazio (ou `docker` ausente). Rodar `npm run down` **de novo** (nada em execução) → `exit=0`, saída `nada em execução`, sem erro. |
| C3 | Nova subida e credenciais (PRD 3, `[F01->F02]`). Depois do C2: `npm run up` → `exit=0`. `login organizador.a@catraca.test Organizador-A-1` → `303`; `login organizador.b@catraca.test Organizador-B-1` → `303`; `login participante@catraca.test Participante-1` → `303`; senha errada (`login organizador.a@catraca.test x`) **não** dá `303`. A chave de parceiro é aceita: `curl -s -o /dev/null -w "%{http_code}" -H "X-Api-Key: $KEY" $API/api/partner/events` → `200`; sem chave → `401` com `{"error":"unauthorized"}`; chave errada → `401`. |
| C4 | Seed idempotente (PRD 4). `npm run seed; echo "exit=$?"` duas vezes seguidas → `exit=0` nas duas, sem erro; `db "SELECT count(*) n FROM users"` → `[{"n":3}]` antes e depois; `db "SELECT email FROM users ORDER BY email"` → os três e-mails da seed, sem duplicata. Após as duas execuções os logins do C3 ainda funcionam. (`RESET=1 npm run seed` é opcional e recria o banco; se executado, o produto no ar deve ser reiniciado.) |
| C5 | Gates (PRD 5). `npm run gates; echo "exit=$?"` → `exit=0`; a saída mostra a etapa de typecheck e a de testes (`vitest`) e termina com `todos os gates passaram`; o número de testes executados é maior que zero. Um gate que falha devolve código diferente de zero: em cópia descartável do clone, quebrar um tipo (`echo 'const x: number = "a";' >> src/config.ts`) e rodar `npm run gates` → `exit` diferente de `0` e `FALHOU em: typecheck`; descartar a cópia (`git checkout -- src/config.ts`). |
| C6 | Modo simulado sem chave real (PRD 6, `[F01->F06]`). Em shell **sem** nenhuma variável de gateway/chave configurada (`env \| grep -i -E 'gateway\|api_key\|stripe\|card'` → só o que o avaliador definiu, nada de chave real), `npm run up` sobe; `curl -s $WEB/health` → `"gatewayMode":"simulated"`. Compra funciona: como A, criar e publicar um evento pela interface (`/organizer/events`, `Publicar`) e comprar pela API: `curl -s -X POST -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"c6@example.com","cardNumber":"4000000000000001"}' $API/api/partner/events/<id>/purchases` → `202` com `"status":"pending"`; após 6 s, `curl -s -H "X-Api-Key: $KEY" $API/api/partner/tickets/<ticketId>` → `"status":"confirmed"`. |
| C7 | README (PRD 7). `README.md` na raiz contém os títulos `## Como rodar`, `## Endereços`, `## Credenciais`, `## Mapa dos artefatos`, `## Decisões` (`grep -c` de cada → `1`); em Credenciais constam os e-mails e senhas dos organizadores A e B e do participante e a chave `catraca-partner-dev-key`, **idênticos** aos do ambiente (os logins do C3 funcionam com o que está escrito); `$WEB` e `$API` estão definidos em Endereços. Os comandos `npm run up`, `npm run down` e `npm run gates` aparecem em Como rodar. |
| C8 | AGENTS.md e CLAUDE.md (PRD 8). `AGENTS.md` existe na raiz e contém os comandos `npm run up`, `npm run down` e `npm run gates` e um mapa dos artefatos (`docs/BRIEF.md`, `docs/PRD.md`, `evaluation/`, `docs/STATE.json`); `CLAUDE.md` existe e referencia `AGENTS.md` (`grep -c AGENTS.md CLAUDE.md` ≥ `1`). |
| C9 | Porta ocupada (PRD 9, Error Handling, A3). Ocupar uma porta: `node -e "require('net').createServer().listen(3999,()=>setInterval(()=>{},1000))" &` e `OCUP=$!`. Com o produto derrubado (`npm run down`): `APP_PORT=3999 npm run up; echo "exit=$?"` → `exit` diferente de `0`; saída contém exatamente `Porta 3999 em uso; defina APP_PORT`. Depois: `ls .run/server.pid` → inexistente; `pgrep -f "src/server.ts"` → vazio (nenhum órfão); `kill $OCUP`. Em seguida `npm run up` normal volta a funcionar (`exit=0`). |
| C10 | Base para F03 (`[F01->F03]`). No clone limpo recém-subido (sem rodar nada além de `up`): `db "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('users','events','tickets','payments') ORDER BY name"` → as quatro tabelas existem (as migrações já foram aplicadas pela subida). Como A (`login` com cookie), `curl -si -b $J -X POST $WEB/organizer/events` com os campos de um evento válido cria o evento (`303` para `/organizer/events/<id>`) e `GET /organizer/events` o lista. |
| C11 | Higiene do repositório (PRD Capabilities). `git check-ignore -v data/catraca.db` → ignorado (`.gitignore`); `git ls-files data .run` → vazio; `git ls-files \| grep -E '\.(db\|sqlite)(-wal\|-shm)?$'` → vazio; nenhuma chave real no repositório: `git grep -n -i -E 'sk_live\|BEGIN (RSA\|PRIVATE) KEY\|AKIA[0-9A-Z]{16}' -- . ':!docs/F01-harness-e-fundacao/contract.md'` → vazio (o próprio contrato contém o padrão e é excluído). |
| C12 | Recuperação (Error Handling). Com o produto no ar, `kill -9` no pid de `.run/server.pid`; `npm run up; echo "exit=$?"` → ou sobe (`exit=0`) ou falha com mensagem clara mandando rodar `npm run down`; após `npm run down` e `npm run up` o produto responde `200` e os logins do C3 funcionam. `npm run down` nunca termina com erro quando não há nada rodando. |
| C13 | Gates na `main` (PRD 5). Na `main` (ou no ref avaliado) com clone limpo: `npm run gates` → `exit=0` (mesmo que o C5; registrar o sha avaliado e o número de testes). |

## Criteria mapping

### Per-feature criteria (PRD Section 9, F01)

| PRD criterion | Item(s) |
|---------------|---------|
| Após clonar em pasta vazia e rodar `npm run up` (único passo), `$WEB` responde `200` e a seed está carregada, sem nenhum outro comando | C1 |
| `npm run down` termina com sucesso; depois dele nenhuma porta aberta pela subida responde e `docker ps` não lista container do projeto | C2 |
| Após `down` e nova subida, a subida ocorre sem erro e as credenciais da seed continuam funcionando | C3, C12 |
| Rodar a seed duas vezes seguidas não gera erro nem duplica contas (2 organizadores e 1 participante) | C4 |
| `npm run gates` executa testes automatizados e passa na `main` | C5, C13 |
| A subida e uma compra funcionam em modo simulado, sem nenhuma chave real configurada | C6 |
| O README contém Como rodar, Endereços, Credenciais (organizadores A e B, participante, chave de parceiro), Mapa dos artefatos e Decisões | C7 |
| `AGENTS.md` existe na raiz com comandos subir/derrubar/gates e mapa dos artefatos, e `CLAUDE.md` aponta para ele | C8 |
| Com `APP_PORT` ocupada, a subida falha com mensagem clara e código de saída diferente de zero, sem processos órfãos | C9 |

### Cross-feature criteria (PRD, onde F01 é provedora)

| PRD criterion | Item(s) |
|---------------|---------|
| `[F01->F02]` Contas de organizador A, B e participante criadas pela seed entram via login de F02 com as credenciais do README; a chave de parceiro da seed é aceita pela guarda de F02 | C3 |
| `[F01->F03]` Sobre a aplicação base e o banco de F01, F03 cria e lista eventos e as migrações de F01 já contêm o esquema de eventos após `up` de um clone limpo | C10 |
| Banco em `data/` nunca versionado (Capabilities) | C11 |
