# Contract: F02 Identidade e Acesso

## Prerequisites

- **Ambiente:** clone limpo na `main` (com a F02 integrada); `npm run up` (único passo). Produto e API em `$WEB` = `$API` = `http://localhost:3001` (padrão; `APP_PORT` altera). `npm run down` ao final.
- **Seed e chave (README):** organizador A `organizador.a@catraca.test` / `Organizador-A-1`; organizador B `organizador.b@catraca.test` / `Organizador-B-1`; participante `participante@catraca.test` / `Participante-1`; `$KEY` = `catraca-partner-dev-key`.
- **Ferramentas:** `curl` (com cookie jar `-c`/`-b`), `node` e um navegador (Playwright ou equivalente) para os itens de UI.
- **Convenções:** `$J_*` = arquivo de cookies. Itens de formulário usam `application/x-www-form-urlencoded` (padrão do `curl -d`). Todos os itens são caixa-preta (HTTP ou UI). Esta feature ainda não tem rotas de eventos nem de negócio da API: critérios que dependem delas estão marcados `covered by F03/F07/...`.

## Items

| Item | How to verify (command or observable effect, with exact expected result) |
|------|--------------------------------------------------------------------------|
| C1 | Subida limpa: `npm run up`; `curl -s -o /dev/null -w "%{http_code}" $WEB/register` e `$WEB/login` → `200` cada. Os HTMLs têm campos `name`, `email`, `password` (register) e `email`, `password` (login). |
| C2 | Cadastro válido: `curl -si -c $J_ana -X POST $WEB/register -d 'name=Ana Teste&email=Ana1@Example.com&password=senha-12345'` → `303`, `Location: /`, `Set-Cookie: catraca_session=...` contendo `HttpOnly`, `SameSite=Lax` e `Path=/`. |
| C3 | Logado como participante novo: `curl -s -b $J_ana $WEB/` contém `Ana Teste` e o controle `Sair`; sem cookie contém `Entrar` e `Cadastrar` e não contém `Sair`. (UI: o cabeçalho muda entre visitante e logado.) |
| C4 | E-mail duplicado: repetir C2 com o mesmo e-mail (e depois com `ANA1@EXAMPLE.COM`, outro `name`) → `409`, corpo contém `Este e-mail já está cadastrado`, **sem** `Set-Cookie`. Em seguida o login de `ana1@example.com` com `senha-12345` continua funcionando (nenhuma segunda conta, senha original intacta). |
| C5 | Validação: `password=1234567` → `422` + `A senha deve ter pelo menos 8 caracteres`; `email=abc` → `422` + `E-mail inválido`; `name=` (vazio) → `422` + `Campo obrigatório`; `name` com 101 caracteres → `422` + `O nome deve ter no máximo 100 caracteres`. Em todos: sem `Set-Cookie` e sem conta criada (login com o e-mail usado falha com C7). |
| C6 | Login do participante da seed: `curl -si -c $J_p -X POST $WEB/login -d 'email=participante@catraca.test&password=Participante-1'` → `303`, `Location: /`, `Set-Cookie: catraca_session=...`. E-mail em outra caixa (`PARTICIPANTE@CATRACA.TEST`) também entra. |
| C7 | Credenciais erradas: senha errada para `participante@catraca.test` e e-mail inexistente `ninguem@example.com` → ambos `401` com a mesma mensagem `E-mail ou senha incorretos`, sem `Set-Cookie`. |
| C8 | Logout: `curl -si -b $J_p -c $J_p -X POST $WEB/logout` → `303`, `Location: /`, `Set-Cookie: catraca_session=` com `Max-Age=0`. Depois, reusar o **valor antigo** do cookie em `$WEB/organizer` → `302` `Location: /login` (a sessão foi invalidada no servidor, não só no navegador). `POST /logout` sem cookie também → `303 /`. |
| C9 | Organizadores: login de A e de B (credenciais do README) → `303`, `Location: /organizer`; `curl -s -b $J_A $WEB/organizer` → `200` contendo `Área do organizador`; idem com B. |
| C10 | Sem cadastro de organizador: `GET $WEB/register` não tem campo de papel (nenhum `role`/`organizer` no formulário). `curl -si -c $J_x -X POST $WEB/register -d 'name=Eve&email=eve@example.com&password=senha-12345&role=organizer'` → `303`; com esse cookie `curl -s -o /dev/null -w "%{http_code}" -b $J_x $WEB/organizer` → `403` (a conta criada é participante). |
| C11 | Visitante fora da área: sem cookie, `GET $WEB/organizer`, `$WEB/organizer/events` e `$WEB/organizer/events/evt_xxxx` → `302` com `Location: /login`; `POST $WEB/organizer/events` → `302 /login` (nenhuma delas devolve `200`, `404` ou dado). |
| C12 | Participante fora da área: com o cookie do participante (C6 ou C2), `GET $WEB/organizer`, `$WEB/organizer/events` e `$WEB/organizer/events/evt_xxxx` → `403` com o texto `Acesso restrito a organizadores`; `POST $WEB/organizer/events` → `403`. |
| C13 | Cookie forjado ou lixo: `curl -si -H "Cookie: catraca_session=abc" $WEB/organizer` e com valor de 200 caracteres → tratado como visitante (`302 /login`), nunca `500`. |
| C14 | Chave de parceiro, rejeição: para cada rota `GET $API/api/partner/events`, `POST $API/api/partner/events/evt_x/purchases` (corpo inválido `{}` incluído) e `GET $API/api/partner/tickets/tkt_x`, em três variações (sem cabeçalho, `X-Api-Key: errada`, `X-Api-Key:` vazio) → `401`, corpo exatamente `{"error":"unauthorized"}`, `Content-Type` JSON. Também para um subcaminho qualquer, ex.: `GET $API/api/partner/qualquer` sem chave → `401`. |
| C15 | Chave de parceiro, aceitação: `curl -s -o /dev/null -w "%{http_code}" -H "X-Api-Key: $KEY" $API/api/partner/events` → status **diferente de `401`** (esperado `404` enquanto a F08 não existe e `200` depois). O mesmo para `tickets/tkt_x` e `POST .../purchases`. |
| C16 | Precedência da chave: `POST $API/api/partner/events/evt_x/purchases` sem chave e com corpo `{"cardNumber":"123"}` → `401` (e não `422`). |
| C17 | Persistência e seed: `curl -c $J_A` login de A; `npm run down`; `npm run up`; o **mesmo** cookie em `$WEB/organizer` → `200` (sessão sobrevive a reinício). `npm run seed` duas vezes seguidas → sem erro e sem contas duplicadas; os três logins da seed (C6, C9) continuam funcionando. |
| C18 | Origem cruzada: `curl -si -X POST $WEB/login -H "Origin: http://evil.example" -d 'email=participante@catraca.test&password=Participante-1'` → `403`, sem `Set-Cookie`. Com `Origin: $WEB` o mesmo POST → `303`. |
| C19 | Cadastro simultâneo: 10 `POST /register` em paralelo (`xargs -P 10`) com o mesmo e-mail novo → exatamente 1 resposta `303` e 9 `409`; depois exatamente 1 login válido para esse e-mail. |
| C20 | Gates: `npm run gates` passa na branch da F02 e na `main` após o merge (inclui os testes da feature). |

## Criteria mapping

### Per-feature criteria (PRD Section 9, F02)

| PRD criterion | Item(s) |
|---------------|---------|
| `[R13]` Visitante cria conta com nome, e-mail e senha de 8 ou mais caracteres e fica logado; e-mail repetido é rejeitado com `Este e-mail já está cadastrado` | C2, C3, C4, C5, C19 |
| Participante entra e sai; credenciais erradas mostram `E-mail ou senha incorretos` (mesma mensagem para e-mail inexistente) | C6, C7, C8 |
| Organizadores A e B entram com as credenciais do README e chegam a `/organizer`; não há tela de cadastro de organizador | C9, C10, C17 |
| `[R13]` Visitante em `/organizer/events` é redirecionado a `/login`; participante logado em `/organizer/events` recebe `403` | C11, C12, C13 |
| `[R13]` Organizador B ao abrir `/organizer/events/{idDeA}` recebe `404` sem nome, números ou ingressos do evento de A | **covered by F03** (precisa de eventos reais; F03 inclui o item de acesso cruzado). Suporte nesta feature: C11, C12 provam que participante e visitante nunca chegam à rota. |
| As três rotas `/api/partner/*` sem `X-Api-Key` ou com chave errada respondem `401` `{"error":"unauthorized"}`; com a chave correta não respondem `401` | C14, C15, C16 |

### Cross-feature criteria (F02 provedora ou consumidora)

| PRD criterion | Item(s) |
|---------------|---------|
| `[F01->F02]` Contas de organizador A, organizador B e participante criadas pela seed de F01 entram via login de F02 com as credenciais do README; a chave de parceiro da seed é aceita pela guarda de F02 | C6, C9, C15, C17 |
| `[F02->F03]` A criação de eventos só é possível logado como organizador (F02); o evento criado pertence ao organizador logado e só ele o vê em `/organizer/events` | **covered by F03** (suporte: C9, C11, C12 provam a guarda de área) |
| `[F02->F05]` Organizador B não consegue abrir nem enviar a edição do evento de A (guarda de F02), e o organizador dono consegue | **covered by F05** (suporte: C11, C12) |
| `[F02->F07]` Participante criado em F02 compra na vitrine e vê em "Meus ingressos" só os próprios ingressos; visitante é levado ao login | **covered by F07** (suporte: C2, C3, C6) |
| `[F02->F08]` As três rotas da API rejeitam chave ausente/inválida com `401 unauthorized` e aceitam a chave do README | C14, C15, C16 (provedora); F08 também cobre com as rotas reais |
| `[F02->F09]` Check-in só funciona para o organizador dono do evento; organizador B, participante e visitante não alcançam a seção | **covered by F09** (suporte: C11, C12) |
| `[F02->F10]` O painel só é exibido ao organizador dono; B, participante e visitante não veem números | **covered by F10** (suporte: C11, C12) |
| `[F02->F11]` Só o organizador dono cancela o evento; B recebe `404` | **covered by F11** (suporte: C11, C12) |
| `[INV-6]` Organizador B abrindo o URL de gestão de E1 (de A), participante da seed e visitante abrindo o mesmo URL não veem nome, números ou ingressos de E1; A, de volta, vê tudo | **covered by F03** (suporte nesta feature: C11, C12, C13) |
