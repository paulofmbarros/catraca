# Catraca

## 1. Executive Summary

Catraca é uma plataforma de venda de ingressos para eventos pequenos. Organizadores criam e operam os próprios eventos (rascunho, publicação, edição, check-in na porta, painel de vendas e cancelamento). Participantes criam conta, compram ingressos na vitrine pública e acompanham os próprios ingressos. Parceiros (sistemas externos) vendem os mesmos ingressos por uma API autenticada por chave.

O valor central é **vender sem vender demais e sem perder o controle do estado**: a lotação nunca é ultrapassada, nem sob compras simultâneas; cada ingresso tem um código único e um status que só muda por caminhos permitidos; e o cancelamento do evento deixa todos os ingressos coerentes mesmo quando o gateway de pagamento responde depois.

Funcionamento em alto nível: toda compra (vitrine ou API) nasce `pending`, já ocupa vaga e é respondida sem esperar o gateway. Um gateway simulado responde de forma assíncrona (de 2 a 5 s ou de 30 a 40 s, conforme o final do cartão) e um worker persistente aplica a resposta: aprovado vira `confirmed`, recusado vira `declined` e libera a vaga. O organizador faz o check-in pelo código, acompanha o painel e pode cancelar o evento de forma irreversível. Tudo roda localmente com um único comando de subida, seed pronta e gateway simulado por padrão.

## 2. Problem and Opportunity

### The Problem

**Superlotação sob concorrência**
- Duas compras simultâneas pelo último ingresso vendem a mesma vaga duas vezes
- Parceiros e vitrine competem pelas mesmas vagas, sem uma fonte única de verdade
- A lotação reduzida por engano deixa o evento com mais ingressos do que vagas

**Pagamento assíncrono sem estado confiável**
- Um ingresso pendente precisa ocupar vaga, senão a vaga é vendida duas vezes antes de o gateway responder
- Resposta tardia do gateway pode ressuscitar um ingresso já cancelado ou estornado
- Reinício do servidor com respostas em voo perde ingressos pendentes para sempre

**Operação do evento sem controle**
- Check-in sem regra clara aceita ingresso de outro evento, não pago ou repetido
- Evento cancelado continua vendendo ou aparece na vitrine
- Receita calculada com o preço atual, e não com o preço pago, distorce o painel

**Acesso sem isolamento**
- Um organizador que cola o endereço da página de gestão de outro vê nomes, números e ingressos alheios
- Participante e visitante chegam à área de organizador

### The Opportunity

- Concorrência: uma única função dona das vagas, com reserva atômica em transação, entrega exatamente 5 respostas `202` e 25 `409` em 30 compras simultâneas para lotação 5, e isso é provado por teste repetível.
- Pagamento assíncrono: respostas do gateway persistidas com horário de vencimento e processadas por um worker que sobrevive a reinício, com transições de status guardadas (só `pending` aceita resposta).
- Operação: check-in com ordem fixa de mensagens, cancelamento atômico e painel calculado a partir do estado real dos ingressos, com o preço gravado em cada compra.
- Acesso: guarda única de propriedade do evento; evento alheio responde como inexistente.
- Entrega: um comando sobe tudo, outro derruba, outro roda os gates; a seed é rerodável e o modo padrão não exige chave real.

## 3. Target Audience

### Primary Users

**Visitante**
- Não tem login; só vê a vitrine de eventos à venda
- Precisa criar conta para comprar
- Não acessa a área de organizador

**Participante**
- Cria a própria conta (nome, e-mail e senha), entra e sai
- Compra um ingresso por compra e acompanha status e código em "Meus ingressos"
- Não acessa a área de organizador

**Organizador**
- Conta vem da seed; não se cadastra pelo produto
- Cria, edita, publica, cancela e opera os próprios eventos (check-in e painel)
- Só vê e opera os próprios eventos

**Parceiro**
- Sistema externo autenticado por chave no cabeçalho `X-Api-Key`
- Lista eventos à venda, compra um ingresso por chamada e consulta ingressos de qualquer canal
- Suas compras não ficam vinculadas a contas de participante, mas valem para lotação, painel, check-in e cancelamento

### Behavioral Profile

Todos os perfis esperam resposta imediata na compra (sem esperar o gateway), status do ingresso que reflita a realidade após recarregar a página, e mensagens exatas e previsíveis nas situações de erro. Não há necessidade de tempo real: recarregar a página basta.

## 4. Objectives

1. **Garantir** que as vagas ocupadas nunca superem a lotação.
2. **Responder** compras sem esperar o gateway e aplicar a resposta assíncrona de forma durável.
3. **Manter** o estado dos ingressos coerente após cancelamento do evento, inclusive com respostas tardias do gateway.
4. **Isolar** a área de organizador por propriedade do evento.
5. **Entregar** um produto reproduzível: um comando sobe, um derruba, um roda os gates, com seed e modo simulado.

### Success Metrics

| Objetivo | Métrica | Condição de medição |
|----------|---------|---------------------|
| 1 | Exatamente 5 respostas `202` e 25 `409` em 30 compras simultâneas pela API para evento de lotação 5; repetido com um evento novo | Comando `seq 30 \| xargs -P 30 curl` do fluxo do avaliador, duas rodadas; Vagas disponíveis 0 e Confirmados 5 em até 10 s |
| 1 | 0 ocasiões com vagas ocupadas > lotação | Teste automatizado de concorrência nos gates |
| 2 | Resposta da compra (`202` ou redirecionamento) em menos de 1 s, sem depender do gateway | Compra com cartão final `0003` (resposta do gateway em 30 a 40 s) |
| 2 | Cartão final `0001` fica `confirmed` em até 5 s; finais `0003` e `0004` continuam `pending` por 30 s e estão resolvidos aos 45 s | Consulta repetida a `GET /api/partner/tickets/{ticketId}` |
| 2 | 100% das respostas pendentes aplicadas após reiniciar o servidor | Teste: compra, reinício, ticket resolvido no horário previsto |
| 3 | Confirmados passam a `refunded` e pendentes a `cancelled` em até 10 s do cancelamento (alvo: síncrono, menos de 1 s) | Consulta aos ingressos após cancelar |
| 3 | 0 mudanças de status em ingressos `cancelled` ou `refunded` após resposta tardia do gateway | Consulta aos 45 s da compra pendente |
| 4 | 100% dos acessos cruzados (organizador B, participante, visitante, endereço direto) sem nenhum dado do evento alheio | Passo 11 do fluxo do avaliador |
| 5 | Subida a partir de clone limpo com um comando, seed carregada, em até 5 minutos; gates passam na `main` | Passos 1 e 17 do fluxo do avaliador |

## 5. User Stories

### F01. Harness e Fundação
- Como avaliador, quero subir o produto com um único comando a partir de um clone limpo para que ele fique acessível com a seed carregada
- Como avaliador, quero derrubar tudo que a subida iniciou para que nenhuma porta responda e nenhum container do projeto continue
- Como avaliador, quero rodar um comando de gates que inclui os testes automatizados para validar a `main`
- Como avaliador, quero ler no README as credenciais da seed e a chave de parceiro para operar o produto sem outro passo
- Como agente, quero ler o `AGENTS.md` na raiz para conhecer comandos, regras e mapa dos artefatos

### F02. Identidade e Acesso
- Como visitante, quero criar uma conta com nome, e-mail e senha para poder comprar ingressos
- Como participante, quero entrar e sair para proteger minha conta
- Como organizador da seed, quero entrar com minhas credenciais para acessar a área de organizador
- Como participante ou visitante, quero ser impedido de acessar a área de organizador
- Como organizador, quero que eventos de outros organizadores me apareçam como inexistentes para que ninguém veja dados alheios
- Como parceiro, quero que chave ausente ou inválida seja rejeitada com `401` para proteger a API

### F03. Gestão de Eventos
- Como organizador, quero criar um evento com nome, data e hora de início, local, lotação e preço para vendê-lo
- Como organizador, quero que todo evento nasça como rascunho para revisá-lo antes de publicar
- Como organizador, quero publicar um evento para que ele apareça na vitrine e na API
- Como organizador, quero ver a lista dos meus eventos e abrir a página de gestão de cada um por um endereço próprio
- Como organizador, quero que a data de início no passado seja rejeitada para não criar evento inválido

### F04. Núcleo de Ingressos
- Como sistema, quero calcular as vagas disponíveis em um único lugar para que vitrine, API, painel e edição concordem
- Como sistema, quero reservar a vaga atomicamente na compra para que a lotação nunca seja ultrapassada
- Como comprador (vitrine ou API), quero que a compra nasça pendente e já ocupe vaga para ter a vaga garantida enquanto o gateway responde
- Como sistema, quero gerar um código único por ingresso para usá-lo no check-in
- Como sistema, quero gravar o preço vigente em cada compra para que mudanças de preço só valham para compras posteriores
- Como sistema, quero um único ponto de transição de status que recuse transições inválidas

### F05. Edição de Evento
- Como organizador, quero editar nome, data, local, lotação e preço de um evento não cancelado para corrigi-lo
- Como organizador, quero que a lotação não possa ficar menor que as vagas ocupadas para não deixar ingressos vendidos sem vaga
- Como organizador, quero aumentar a lotação para vender mais ingressos
- Como organizador, quero mudar o preço sabendo que só compras futuras usam o novo valor

### F06. Gateway Simulado e Worker
- Como sistema, quero aprovar ou recusar o pagamento conforme o final do cartão para simular o gateway
- Como sistema, quero persistir cada resposta com horário de vencimento para que ela sobreviva a um reinício
- Como sistema, quero que um worker aplique respostas vencidas e ignore as que chegam para ingresso que não está mais pendente
- Como participante, quero que a recusa libere minha vaga para que outro comprador a use

### F07. Vitrine e Meus Ingressos
- Como visitante, quero ver os eventos publicados e não cancelados com data, local, preço e vagas para escolher um evento
- Como participante, quero comprar um ingresso com número de cartão de 16 dígitos para participar do evento
- Como participante, quero ver `Ingressos esgotados` quando não há vaga
- Como participante, quero ver em "Meus ingressos" o evento, o status e o código de cada ingresso que comprei

### F08. API de Parceiros
- Como parceiro, quero listar os eventos à venda com as vagas disponíveis para decidir o que vender
- Como parceiro, quero comprar um ingresso para um evento e receber `202` sem esperar o gateway
- Como parceiro, quero consultar um ingresso de qualquer canal para saber seu status e se já passou pelo check-in
- Como parceiro, quero erros previsíveis (`401`, `422`, `404`, `409`) na ordem do contrato

### F09. Check-in
- Como organizador, quero informar o código de um ingresso na página de gestão para liberar a entrada
- Como organizador, quero mensagens exatas (inválido, cancelado, não confirmado, já utilizado, liberado) para decidir na porta
- Como organizador, quero que um mesmo ingresso só passe uma vez, mesmo com dois check-ins simultâneos

### F10. Painel do Evento
- Como organizador, quero ver Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados do evento para acompanhar as vendas
- Como organizador, quero que o painel conte vendas da vitrine e da API juntas
- Como organizador, quero que a receita use o preço pago em cada compra para refletir mudanças de preço

### F11. Cancelamento de Evento
- Como organizador, quero cancelar um evento publicado de forma irreversível para encerrar vendas
- Como sistema, quero estornar ingressos confirmados e cancelar pendentes em até 10 s para manter o estado coerente
- Como sistema, quero que respostas tardias do gateway não alterem ingressos estornados ou cancelados
- Como organizador, quero que o evento cancelado não possa ser editado nem republicado

## 6. Functionalities

### F01. Harness e Fundação

**Provides:**
- Aplicação base (servidor HTTP, layout comum, roteamento, estilos globais) e conexão SQLite com migrações aplicadas na subida (used by F02, F03)
- Seed idempotente: 2 organizadores (A e B), 1 participante e a chave de parceiro, com credenciais documentadas no README (used by F02)
- Modo de gateway simulado como padrão, sem chave real (used by F06)

**Capabilities:**
- `npm run up` sobe tudo de um clone limpo (instala dependências, aplica migrações, executa a seed, inicia o servidor) sem nenhum outro passo; o produto e a API de parceiros respondem em `APP_PORT` (padrão `3001`)
- `npm run down` encerra tudo o que a subida iniciou: após ele, nenhuma porta aberta pela subida responde e `docker ps` não lista container do projeto
- `npm run gates` roda lint/typecheck e os testes automatizados (Vitest e, quando aplicável, Playwright) e passa na `main`
- Banco SQLite por sessão de trabalho em `data/`, nunca versionado (`.gitignore`)
- A seed é rerodável sem erro (upsert por e-mail); após `down` e nova subida, as credenciais continuam funcionando
- README com Como rodar, Endereços (`$WEB`, `$API`), Credenciais (organizador A, organizador B, participante, chave de parceiro), Mapa dos artefatos e Decisões
- `AGENTS.md` na raiz com comandos subir/derrubar/gates, regras e mapa dos artefatos; `CLAUDE.md` aponta para ele
- O modo padrão usa gateway simulado; nenhuma chave real é necessária para subir ou vender

**Experience:**
- Desenvolvedor ou avaliador roda `npm run up` e recebe no terminal os endereços e a confirmação de que a seed foi carregada
- `npm run down` imprime o que foi encerrado; rodá-lo duas vezes seguidas não gera erro

**Error Handling:**
- Porta `APP_PORT` ocupada na subida: encerra com mensagem `Porta <n> em uso; defina APP_PORT` e código de saída diferente de zero, sem deixar processos
- Falha na seed: a subida falha com a causa e não deixa o servidor no ar com banco pela metade
- `npm run down` sem nada em execução: termina com sucesso
- Banco de uma sessão anterior com esquema antigo: migrações são aplicadas na subida; se não for possível, a mensagem manda apagar `data/`

### F02. Identidade e Acesso

**Consumes:**
- F01: conexão SQLite, aplicação base, contas da seed (organizadores e participante), chave de parceiro

**Provides:**
- Sessão autenticada com identidade e papel (participante ou organizador) e guardas de rota `exigirParticipante` e `exigirOrganizador` (used by F03, F05, F07, F09, F10, F11)
- Guarda de propriedade `evento do organizador logado ou 404` (used by F03, F05, F09, F10, F11)
- Guarda de chave de parceiro, com resposta `401` `{"error":"unauthorized"}` (used by F08)
- Identidade do participante logado (id, nome, e-mail) (used by F07)

**Capabilities:**
- Cadastro de participante: nome (1 a 100 caracteres), e-mail (formato válido, único, normalizado em minúsculas) e senha (mínimo 8 caracteres), armazenada com hash `scrypt`
- Login e logout por e-mail e senha com cookie de sessão `HttpOnly`, `SameSite=Lax`; organizadores entram pelo mesmo formulário e vão para `/organizer`; participantes vão para `/`
- Área de organizador sob `/organizer/*`: visitante é redirecionado para `/login`; participante recebe `403` com `Acesso restrito a organizadores`
- Propriedade do evento (R13): organizador que acessa evento de outro recebe `404` com a página `Evento não encontrado`, sem nome, números ou ingressos do evento
- Chave de parceiro: cabeçalho `X-Api-Key` comparado em tempo constante com a chave da configuração (`PARTNER_API_KEY`, valor padrão documentado no README); ausente ou inválida responde `401` `{"error":"unauthorized"}` em toda rota `/api/partner/*`
- Organizadores só existem pela seed; não há cadastro de organizador pela interface

**Experience:**
- `/register` com campos nome, e-mail, senha; sucesso entra automaticamente e leva à vitrine; `/login` com e-mail e senha; botão "Sair" no cabeçalho de quem está logado
- Erros inline em português, sem revelar se o e-mail existe no login

**Error Handling:**
- E-mail já cadastrado: `Este e-mail já está cadastrado`
- Credenciais erradas: `E-mail ou senha incorretos` (mesma mensagem para e-mail inexistente e senha errada)
- Senha com menos de 8 caracteres: `A senha deve ter pelo menos 8 caracteres`
- Sessão expirada ou ausente em rota protegida: redireciona para `/login`
- Chave de parceiro ausente ou errada: `401` `{"error":"unauthorized"}`

### F03. Gestão de Eventos

**Consumes:**
- F01: conexão SQLite, aplicação base e layout
- F02: identidade do organizador logado, guarda `exigirOrganizador`, guarda de propriedade do evento

**Provides:**
- Registro de evento (id, nome, início, local, lotação, `priceCents`, status rascunho/publicado/cancelado, id do organizador dono) (used by F04, F05, F07, F08, F09, F10, F11)
- Predicado único `eventoVendável` (publicado e não cancelado) e listagem de eventos vendáveis (used by F04, F07, F08)
- Página de gestão em `/organizer/events/{eventId}` com registro de seções descoberto por diretório (cada feature adiciona o próprio arquivo de seção, sem editar arquivos compartilhados) (used by F05, F09, F10, F11)
- Lista dos eventos do organizador logado (used by F02 guarda de acesso, F10)

**Capabilities:**
- Campos (R01): nome (1 a 120 caracteres), data e hora de início (futura), local (1 a 200 caracteres), lotação (inteiro >= 1), preço em reais (> 0, até 2 casas decimais, aceita vírgula ou ponto; armazenado em `priceCents`)
- Data de início deve estar no futuro ao criar; data no passado é rejeitada e nada é gravado
- Todo evento nasce como rascunho (R02); só `publicado` e não `cancelado` aparece na vitrine e na API e aceita compras
- Publicar: o organizador dono publica um rascunho (a data ainda precisa estar no futuro); publicado não volta a rascunho
- Cada evento tem página de gestão com URL próprio `/organizer/events/{eventId}` (R04), onde ficam edição, publicação, cancelamento, check-in e painel (as seções de edição, check-in, painel e cancelamento são entregues por F05, F09, F10 e F11)
- Lista `/organizer/events` mostra só os eventos do organizador logado, com nome, data, status
- Datas armazenadas como instante UTC e exibidas e expostas no fuso fixo `-03:00` (formato ISO 8601 com deslocamento, ex.: `2026-12-05T21:00:00-03:00`)
- Ids de evento: `evt_` seguido de 4 a 8 caracteres alfanuméricos

**Experience:**
- `/organizer/events/new` com formulário (nome, data e hora, local, lotação, preço); sucesso redireciona à página de gestão do evento recém criado, com selo `Rascunho`
- Página de gestão exibe nome, data, local, lotação, preço, status e o botão `Publicar` quando rascunho; após publicar o selo vira `Publicado`
- Erros por campo em português ao lado do campo, com o formulário preservando os valores digitados

**Error Handling:**
- Data de início no passado: `A data de início precisa estar no futuro`, nada gravado
- Lotação menor que 1 ou não inteira: `A lotação deve ser um número inteiro maior ou igual a 1`
- Preço zero, negativo ou não numérico: `O preço deve ser maior que zero`
- Campo obrigatório vazio: `Campo obrigatório`
- Publicar evento já publicado ou cancelado: ação recusada, estado inalterado

### F04. Núcleo de Ingressos

**Consumes:**
- F03: registro de evento (id, lotação, `priceCents`, status, dono) e predicado `eventoVendável`

**Provides:**
- `vagasOcupadas(evento)`, `vagasDisponíveis(evento)` (R05; zero em evento cancelado) e `alterarLotação(evento, novaLotação)` com a checagem R03 sob o mesmo bloqueio da reserva (used by F05, F07, F08, F10, F11)
- `comprar(evento, comprador, cartão, canal)` que cria o ingresso `pending` e reserva a vaga de forma atômica, com resultado `criado`, `invalid_request`, `event_not_available` ou `sold_out` (used by F07, F08)
- Registro de ingresso (id `tkt_`, código de 8 caracteres, evento, status, `checkedIn`, preço pago em centavos, canal, participante opcional, e-mail do comprador, criado em) (used by F07, F08, F09, F10, F11)
- Registro de pagamento pendente por ingresso (ingresso, final do cartão, criado em), fila consumida pelo worker (used by F06)
- `transicionarIngresso(ingresso, de, para)` condicional (só muda se o status atual for `de`) e `marcarCheckIn(ingresso)` condicional (só se `confirmed` e `checkedIn` falso) (used by F06, F09, F11)
- Consultas: ingresso por id, ingresso por código dentro do evento, ingressos de um participante, contagens por status de um evento (used by F07, F08, F09, F10, F11)

**Capabilities:**
- Status e rótulos: `pending` pendente, `confirmed` confirmado, `declined` recusado, `cancelled` cancelado, `refunded` estornado; check-in é o campo `checkedIn`, não um status
- Vagas ocupadas (R05) = ingressos `pending` + `confirmed`; vagas disponíveis = lotação − ocupadas; evento cancelado = 0
- Compra (R06): um ingresso por compra, nasce `pending`, já ocupa vaga e é respondida sem esperar o gateway
- Reserva atômica (R07): verificar `eventoVendável`, calcular vagas e inserir o ingresso ocorrem na mesma transação SQLite `BEGIN IMMEDIATE`; as vagas ocupadas nunca passam da lotação, nem com compras simultâneas
- Ordem de validação da compra: corpo (e-mail mal formado ou cartão sem 16 dígitos: `invalid_request`, nada é criado), depois evento (inexistente, rascunho ou cancelado: `event_not_available`), depois vaga (`sold_out`)
- Código único do ingresso (R09): 8 caracteres `A-Z0-9`, restrição `UNIQUE` no banco, geração com nova tentativa em colisão
- Preço pago: `priceCents` do evento no instante da reserva é gravado no ingresso, na mesma transação; mudar o preço depois não altera ingressos existentes
- Transições permitidas e únicas: `pending`→`confirmed`, `pending`→`declined`, `pending`→`cancelled`, `confirmed`→`refunded`; qualquer outra é recusada; toda mudança de status passa por `transicionarIngresso`
- `alterarLotação` roda sob o mesmo bloqueio da reserva e recusa lotação menor que as vagas ocupadas (R03)
- Números de cartão não são armazenados; só o final de 4 dígitos fica no pagamento pendente

**Experience:** Feature de domínio sem tela própria; sua experiência são as respostas consumidas por F07 e F08 (resultado da compra, vagas disponíveis, códigos, status).

**Error Handling:**
- Compra simultânea pela última vaga: exatamente uma vence, as demais recebem `sold_out`; nenhum ingresso fica sem vaga
- Falha de gravação a meio da compra: a transação desfaz tudo, nenhum ingresso parcial e nenhuma vaga ocupada
- Colisão de código: nova geração até 5 tentativas; depois erro interno sem ingresso criado
- Transição inválida (por exemplo `refunded`→`confirmed`): recusada sem alterar o ingresso

### F05. Edição de Evento

**Consumes:**
- F02: guarda de propriedade do evento
- F03: registro de evento, página de gestão e seus pontos de extensão
- F04: `vagasOcupadas` e `alterarLotação` (checagem R03 atômica)

**Capabilities:**
- Edita nome, data e hora de início, local, lotação e preço de evento em rascunho ou publicado, só pelo organizador dono
- Data de início precisa estar no futuro também ao editar (R01)
- Lotação (R03): inteiro >= 1 e nunca menor que as vagas ocupadas (R05); reduzir abaixo é rejeitado; aumentar é aceito; a checagem é feita por `alterarLotação` de F04, nunca recalculada aqui
- Mudança de preço vale só para compras feitas depois dela; ingressos existentes mantêm o preço gravado (R03)
- Evento cancelado não pode ser editado: a seção não aparece e um envio direto é recusado

**Experience:**
- Seção "Editar evento" na página de gestão, pré-preenchida; sucesso mostra `Evento atualizado`; erros por campo preservando valores
- Em evento cancelado, a seção é substituída por `Evento cancelado: não pode ser editado`

**Error Handling:**
- Lotação abaixo das ocupadas: `A lotação não pode ser menor que as vagas ocupadas (<n>)`, nada alterado
- Data no passado: `A data de início precisa estar no futuro`
- Evento cancelado: envio direto recusado com `403` e `Evento cancelado: não pode ser editado`
- Evento de outro organizador: `404`

### F06. Gateway Simulado e Worker

**Consumes:**
- F01: modo de gateway simulado e conexão SQLite
- F04: registro de pagamento pendente (ingresso, final do cartão, criado em) e `transicionarIngresso`

**Capabilities:**
- Respostas por final do cartão: `0001` aprovado em 2 a 5 s; `0002` recusado em 2 a 5 s; `0003` aprovado em 30 a 40 s; `0004` recusado em 30 a 40 s; qualquer outro final recusado em 2 a 5 s
- Atrasos sorteados dentro de margens seguras: banda curta entre 2,0 e 4,5 s; banda longa entre 30,5 e 39,5 s (dentro do contrato do brief)
- Cada pagamento pendente recebe um horário de vencimento (`dueAt`) e o resultado previsto, persistidos no SQLite
- Um worker em processo consulta o banco a cada no máximo 250 ms e aplica toda resposta vencida; as respostas sobrevivem a reinício do servidor (o horário persistido continua valendo; respostas vencidas durante a queda são aplicadas na volta)
- Aplicação (R08): aprovado → `transicionarIngresso(pending→confirmed)`; recusado → `pending→declined`, o que libera a vaga (R05)
- Resposta que chega para ingresso que não está mais `pending` (cancelado ou estornado) é descartada e nunca altera o status
- Cada pagamento é aplicado no máximo uma vez
- Nenhum gateway real, e-mail ou notificação

**Experience:** Sem tela própria; a experiência é o status do ingresso mudando de `pending` para `confirmed` ou `declined` ao recarregar a página (F07) ou consultar a API (F08).

**Error Handling:**
- Servidor reiniciado com respostas pendentes: ao subir, o worker retoma todos os pagamentos sem resposta aplicada
- Resposta tardia para ingresso `cancelled` ou `refunded`: descartada, status inalterado
- Falha ao aplicar uma resposta: o pagamento continua pendente e é tentado de novo no ciclo seguinte; não bloqueia os demais
- Dois ciclos concorrentes sobre o mesmo pagamento: a transição condicional garante efeito único

### F07. Vitrine e Meus Ingressos

**Consumes:**
- F02: identidade do participante logado, guarda `exigirParticipante`
- F03: listagem de eventos vendáveis e predicado `eventoVendável`
- F04: `comprar`, `vagasDisponíveis`, registro de ingresso e consulta de ingressos do participante

**Capabilities:**
- Vitrine pública em `/` (sem login) lista eventos publicados e não cancelados com nome, data, local, preço em reais e vagas disponíveis (R02, R05)
- Comprar: participante logado informa o número do cartão (16 dígitos) na página do evento; a compra é de um ingresso (R06) e nasce pendente; visitante é levado a `/login`
- Sem vaga (R07): em vez do botão de compra aparece `Ingressos esgotados`; se a tentativa chegar com o evento já esgotado, a resposta da compra exibe `Ingressos esgotados`
- Cartão fora de 16 dígitos é rejeitado antes de criar o ingresso, com `Número de cartão inválido`
- "Meus ingressos" em `/tickets` lista, para cada ingresso do participante, o evento, o status (rótulo: pendente, confirmado, recusado, cancelado, estornado) e o código (R09), do mais recente ao mais antigo
- Evento cancelado ou rascunho nunca aparece na vitrine nem aceita compra pela interface

**Experience:**
- Compra bem-sucedida leva a "Meus ingressos" com o ingresso `pendente`; recarregando, vira `confirmado` ou `recusado` conforme o gateway (F06)
- A vitrine mostra o número de vagas disponíveis atualizado a cada carregamento
- Tentativa de compra sem vaga mostra `Ingressos esgotados` sem criar ingresso

**Error Handling:**
- Cartão inválido: `Número de cartão inválido`, nenhum ingresso criado
- Evento deixou de estar à venda (cancelado ou despublicado) entre a vitrine e a compra: `Evento indisponível`, nenhum ingresso criado
- Sem vaga: `Ingressos esgotados`
- Sessão expirada: redireciona para `/login`

### F08. API de Parceiros

**Consumes:**
- F02: guarda de chave de parceiro
- F03: listagem de eventos vendáveis e predicado `eventoVendável`
- F04: `comprar`, `vagasDisponíveis` e consulta de ingresso por id

**Capabilities:**
- Contrato fixo; toda rota exige `X-Api-Key`; sem ele ou com chave inválida: `401` `{"error":"unauthorized"}`; ids são strings
- `GET /api/partner/events` → `200` array de `{ "id", "name", "startsAt", "priceCents", "availableSeats" }` só com eventos publicados e não cancelados; `availableSeats` = vagas disponíveis (R05); `startsAt` em ISO 8601 com `-03:00`
- `POST /api/partner/events/{eventId}/purchases` com `Content-Type: application/json` e corpo `{ "buyerEmail", "cardNumber" }` → `202` `{ "ticketId", "code", "status": "pending" }` (R06)
- Erros da compra, verificados nesta ordem depois da chave: corpo inválido (campo faltando, e-mail mal formado, cartão sem 16 dígitos, JSON ilegível) `422` `{"error":"invalid_request"}`; evento inexistente, rascunho ou cancelado `404` `{"error":"event_not_available"}`; sem vaga `409` `{"error":"sold_out"}` (R07)
- `GET /api/partner/tickets/{ticketId}` → `200` `{ "ticketId", "code", "eventId", "status", "checkedIn" }` para ingresso de qualquer canal; inexistente `404` `{"error":"ticket_not_found"}`
- Compras pela API não ficam vinculadas a contas de participante, mas valem para lotação, painel, check-in e cancelamento como as da vitrine
- Valores de status na API: `pending`, `confirmed`, `declined`, `cancelled`, `refunded`

**Experience:** API JSON sem interface; as respostas devem ser exatamente as do contrato, com `Content-Type: application/json`.

**Error Handling:**
- Sem cabeçalho ou chave errada nas três rotas: `401` `{"error":"unauthorized"}`
- `"cardNumber":"123"`: `422` `{"error":"invalid_request"}`
- Evento em rascunho ou cancelado: `404` `{"error":"event_not_available"}`
- Última vaga disputada: um `202`, os demais `409` `{"error":"sold_out"}`
- Ingresso inexistente: `404` `{"error":"ticket_not_found"}`

### F09. Check-in

**Consumes:**
- F02: guarda de propriedade do evento
- F03: página de gestão e registro de evento (status cancelado)
- F04: consulta de ingresso por código no evento e `marcarCheckIn`

**Capabilities:**
- Na página de gestão, o organizador dono informa o código de um ingresso; o código é normalizado (espaços removidos, maiúsculas)
- A primeira situação verdadeira, nesta ordem, define a mensagem (R10):
  1. código inexistente ou de outro evento: `Ingresso inválido para este evento`
  2. evento cancelado: `Evento cancelado`
  3. ingresso não confirmado: `Ingresso não confirmado`
  4. ingresso já passou pelo check-in: `Ingresso já utilizado`
  5. nenhuma das anteriores: `Entrada liberada` (e o ingresso passa a `checkedIn` verdadeiro)
- Em evento cancelado, a mensagem `Evento cancelado` pode ocupar o lugar do campo; se o campo continuar disponível, vale a lista
- Check-in vale para ingressos da vitrine e da API
- Dois check-ins simultâneos do mesmo código resultam em exatamente um `Entrada liberada` e um `Ingresso já utilizado`; a marcação é feita por `marcarCheckIn` condicional
- Ter passado pelo check-in não altera o status do ingresso

**Experience:**
- Seção "Check-in" com campo de código e botão `Validar`; a mensagem aparece em destaque logo abaixo do campo, e o campo é limpo após `Entrada liberada`

**Error Handling:**
- Código vazio: `Ingresso inválido para este evento`
- Evento de outro organizador: `404` (nenhum dado do evento)
- Falha de gravação do check-in: a mensagem não é `Entrada liberada` e o ingresso continua sem check-in

### F10. Painel do Evento

**Consumes:**
- F02: guarda de propriedade do evento
- F03: página de gestão e registro de evento
- F04: contagens por status, `checkedIn`, preço pago por ingresso, `vagasDisponíveis`

**Capabilities:**
- Seção "Painel" na página de gestão, contando vendas da vitrine e da API (R12):
  - **Confirmados**: ingressos `confirmed`, inclusive os que já passaram pelo check-in
  - **Pendentes**: ingressos `pending`
  - **Check-ins**: ingressos `confirmed` com `checkedIn` verdadeiro
  - **Vagas disponíveis**: R05 (zero em evento cancelado)
  - **Receita**: soma de `priceCents` gravado em cada ingresso `confirmed`, mostrada em reais com vírgula (`R$ 350,00`)
  - **Estornados**: ingressos `refunded`
- Cada número é calculado do estado real dos ingressos a cada carregamento, sem contador armazenado

**Experience:**
- Seis cartões com rótulos exatamente `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita`, `Estornados`; recarregar a página atualiza os números

**Error Handling:** não aplicável: feature somente de leitura; falha apenas pede recarregar. Evento de outro organizador responde `404` sem dados.

### F11. Cancelamento de Evento

**Consumes:**
- F02: guarda de propriedade do evento
- F03: página de gestão, registro de evento e predicado `eventoVendável`
- F04: `transicionarIngresso`, contagens por status, `vagasDisponíveis`
- F06: regra de descarte de respostas do gateway para ingressos que não estão `pending`

**Capabilities:**
- O organizador dono cancela um evento publicado (R11); rascunho não tem cancelamento; o cancelamento é irreversível
- Numa única transação: o evento passa a `cancelado`, cada ingresso `confirmed` passa a `refunded` e cada `pending` passa a `cancelled`, todos por `transicionarIngresso`; ingressos `declined` não mudam; o conjunto fica visível em menos de 1 s (limite do brief: 10 s)
- Após o cancelamento o evento sai da vitrine e da API, a compra pela API responde `404` `event_not_available`, a compra pela vitrine é recusada, as vagas disponíveis são zero (R05), e o evento não pode ser editado nem republicado
- Resposta do gateway que chega depois não muda o status de nenhum ingresso (F06 descarta)
- Como a reserva (F04) checa `eventoVendável` na mesma transação, nenhuma compra entra depois do cancelamento

**Experience:**
- Seção "Cancelar evento" com botão `Cancelar evento` e uma etapa de confirmação explícita (`Confirmar cancelamento: esta ação não pode ser desfeita`); depois, a página mostra selo `Cancelado`, o painel com Estornados e a edição desativada

**Error Handling:**
- Cancelar evento em rascunho ou já cancelado: recusado, estado inalterado
- Falha no meio da transação: nada muda (evento continua publicado e ingressos intactos)
- Cancelar evento de outro organizador: `404`
- Resposta tardia do gateway após cancelar: ignorada, sem erro visível

### Shared Invariants

| ID | Invariant | Single owner (feature) | Consumers | Must hold when |
|----|-----------|------------------------|-----------|----------------|
| INV-1 | Vagas ocupadas = pendentes + confirmados; disponíveis = lotação − ocupadas (zero em cancelado); a reserva é atômica e as ocupadas nunca passam da lotação | F04 | F05, F07, F08, F10, F11 | 30 compras simultâneas pela API; compra simultânea à redução de lotação; recusa do gateway libera vaga; cancelamento zera vagas |
| INV-2 | Transições de status só pelo ponto único `transicionarIngresso`/`marcarCheckIn`, condicionais ao status atual; `cancelled` e `refunded` são terminais | F04 | F06, F09, F11 | Resposta tardia do gateway após cancelamento; dois check-ins simultâneos; cancelar com ingresso pendente |
| INV-3 | Preço cobrado e contado = `priceCents` do evento no instante da reserva, gravado no ingresso | F04 | F05, F10 | Mudar o preço entre duas compras; receita após mudança de preço; confirmação depois da mudança de preço |
| INV-4 | Definições do painel: Confirmados inclui checados; Check-ins só de confirmados; Receita só de confirmados; Estornados só de `refunded` | F10 | F09, F11 | Check-in feito; evento cancelado com confirmados e pendentes; recusa libera vaga mas não entra na receita |
| INV-5 | Evento vendável = publicado e não cancelado; só ele aparece na vitrine e na API e aceita compra | F03 | F04, F07, F08, F11 | Rascunho; publicado; cancelamento concorrente com compra |
| INV-6 | Só o organizador dono vê e opera o evento; qualquer outro acesso (mesmo por endereço direto) responde como inexistente; participante e visitante não entram na área | F02 | F03, F05, F09, F10, F11 | Organizador B abre a URL de gestão de A; participante e visitante abrem a mesma URL |
| INV-7 | Mensagens de check-in na ordem fixa (inválido, cancelado, não confirmado, já utilizado, liberado) e uso único do ingresso | F09 | F11 | Evento cancelado com ingresso estornado; ingresso de outro evento; ingresso pendente |
| INV-8 | Resposta do gateway persistida com horário de vencimento, aplicada uma única vez e sobrevivente a reinício | F06 | F11 | Reinício do servidor com respostas em voo; resposta tardia após cancelamento |

## 7. Out of Scope

**Pagamento e comunicação**
- Gateway de pagamento real, chaves reais, e-mail, SMS e notificações de qualquer tipo

**Ingressos**
- Mais de um ingresso por compra, mapa de assentos, tipos ou lotes de ingresso, cupons
- Cancelamento ou transferência de ingresso pelo participante
- Reembolso manual; o estorno só ocorre pelo cancelamento do evento

**Contas e acesso**
- Cadastro de organizador pelo produto (organizadores vêm da seed), recuperação de senha, login social, gestão de parceiros e rotação de chave

**Experiência e plataforma**
- Tempo real (recarregar a página basta), aplicativo mobile, qualidade visual além do funcional, internacionalização
- Fuso horário por usuário (fuso fixo `-03:00`; datas com pelo menos 1 dia de folga)
- Deploy ou ambiente além do local

**Eventos**
- Republicar ou reverter evento cancelado, evento recorrente, imagens do evento, categorias, busca e filtros na vitrine, paginação

## 8. Dependency Graph

| # | Feature | Priority | Dependencies |
|---|---------|----------|--------------|
| F01 | Harness e Fundação | 1 | None |
| F02 | Identidade e Acesso | 1 | F01 |
| F03 | Gestão de Eventos | 1 | F01, F02 |
| F04 | Núcleo de Ingressos | 1 | F03 |
| F05 | Edição de Evento | 1 | F02, F03, F04 |
| F06 | Gateway Simulado e Worker | 1 | F04 |
| F07 | Vitrine e Meus Ingressos | 1 | F02, F03, F04 |
| F08 | API de Parceiros | 1 | F02, F03, F04 |
| F09 | Check-in | 1 | F02, F03, F04 |
| F10 | Painel do Evento | 1 | F02, F03, F04 |
| F11 | Cancelamento de Evento | 1 | F02, F03, F04, F06 |

### Foundation Features
These features set up shared project infrastructure. In a greenfield project they must be implemented sequentially before or alongside any feature that depends on them:
- **F01 Harness e Fundação** — scaffolding do projeto (Node/TypeScript, servidor, layout, roteamento, estilos globais), SQLite e migrações, seed, comandos `up`/`down`/`gates`, README e `AGENTS.md`
- **F02 Identidade e Acesso** — camada de autenticação e autorização (esquema de usuários, sessão, guardas de rota e de propriedade, guarda de chave de parceiro) que todas as features de domínio usam

### Execution Waves
Features within the same wave can be built in parallel. A wave starts only after every feature in earlier waves is complete.

**Note:** Foundation features (see "Foundation Features" above) cannot run in parallel in a greenfield project even if they appear together in a wave — they share scaffolding files and must be implemented sequentially until the base is in place.

- **Wave 1**: F01
- **Wave 2**: F02
- **Wave 3**: F03
- **Wave 4**: F04
- **Wave 5**: F05, F06, F07, F08, F09, F10
- **Wave 6**: F11

**Parallel wave (intended):** a Wave 5 é a wave implementada em paralelo, cada feature em sua branch e worktree, integrada por PR. Ela é segura porque as seis features tocam arquivos disjuntos: cada uma vive em seu próprio módulo (`src/events/edit`, `src/payments/gateway`, `src/storefront`, `src/partner-api`, `src/checkin`, `src/dashboard`), cada seção da página de gestão é um arquivo próprio descoberto por diretório (sem editar o arquivo da página de F03), e todas só **chamam** as funções donas das invariantes (F04, F03, F02), nunca as reimplementam. Os pontos de contato esperados (rotas registradas, testes) são onde conflitos de merge podem aparecer e são resolvidos no PR.

### Priority levels
- **1** = Essential — product does not work without it
- **2** = Important — significant value addition
- **3** = Desirable — incremental improvement

```mermaid
graph TD
  F01[Harness] --> F02[Identidade]
  F01 --> F03[Eventos]
  F02 --> F03
  F03 --> F04[Ingressos]
  F02 --> F05[Edicao]
  F03 --> F05
  F04 --> F05
  F04 --> F06[Gateway]
  F02 --> F07[Vitrine]
  F03 --> F07
  F04 --> F07
  F02 --> F08[API Parceiros]
  F03 --> F08
  F04 --> F08
  F02 --> F09[Check-in]
  F03 --> F09
  F04 --> F09
  F02 --> F10[Painel]
  F03 --> F10
  F04 --> F10
  F02 --> F11[Cancelamento]
  F03 --> F11
  F04 --> F11
  F06 --> F11
```

## 9. Acceptance Criteria

### F01. Harness e Fundação
- [ ] Após clonar em pasta vazia e rodar `npm run up` (único passo), `$WEB` responde `200` e a seed está carregada, sem nenhum outro comando
- [ ] `npm run down` termina com sucesso; depois dele nenhuma porta aberta pela subida responde e `docker ps` não lista container do projeto
- [ ] Após `down` e nova subida, a subida ocorre sem erro e as credenciais da seed continuam funcionando
- [ ] Rodar a seed duas vezes seguidas não gera erro nem duplica contas (2 organizadores e 1 participante)
- [ ] `npm run gates` executa testes automatizados e passa na `main`
- [ ] A subida e uma compra funcionam em modo simulado, sem nenhuma chave real configurada
- [ ] O README contém Como rodar, Endereços, Credenciais (organizadores A e B, participante, chave de parceiro), Mapa dos artefatos e Decisões
- [ ] `AGENTS.md` existe na raiz com comandos subir/derrubar/gates e mapa dos artefatos, e `CLAUDE.md` aponta para ele
- [ ] Com `APP_PORT` ocupada, a subida falha com mensagem clara e código de saída diferente de zero, sem processos órfãos

### F02. Identidade e Acesso
- [ ] [R13] Visitante cria conta com nome, e-mail e senha de 8 ou mais caracteres e fica logado; e-mail repetido é rejeitado com `Este e-mail já está cadastrado`
- [ ] Participante entra e sai; credenciais erradas mostram `E-mail ou senha incorretos` (mesma mensagem para e-mail inexistente)
- [ ] Organizadores A e B entram com as credenciais do README e chegam a `/organizer`; não há tela de cadastro de organizador
- [ ] [R13] Visitante em `/organizer/events` é redirecionado a `/login`; participante logado em `/organizer/events` recebe `403`
- [ ] [R13] Organizador B ao abrir `/organizer/events/{idDeA}` recebe `404` sem nome, números ou ingressos do evento de A
- [ ] As três rotas `/api/partner/*` sem `X-Api-Key` ou com chave errada respondem `401` `{"error":"unauthorized"}`; com a chave correta não respondem `401`

### F03. Gestão de Eventos
- [ ] [R01] Organizador cria evento com nome, data futura, local, lotação 2 e preço R$ 100,00; o evento é gravado com `priceCents` 10000
- [ ] [R01] Criar evento com data de ontem é rejeitado com `A data de início precisa estar no futuro` e nada é gravado
- [ ] [R01] Lotação 0, lotação 1,5, preço 0 e preço negativo são rejeitados com as mensagens do campo
- [ ] [R02] Todo evento recém criado tem status Rascunho e não aparece na vitrine nem na listagem da API
- [ ] [R02] Após `Publicar`, o evento aparece na vitrine e em `GET /api/partner/events` com `availableSeats` igual à lotação e `priceCents` correto
- [ ] [R04] A página de gestão de cada evento tem URL próprio `/organizer/events/{eventId}` que reabre o mesmo evento
- [ ] [R13] `/organizer/events` do organizador B não lista eventos do organizador A

### F04. Núcleo de Ingressos
- [ ] [R05] Evento com lotação 2: uma compra pendente deixa `availableSeats` em 1; duas deixam em 0
- [ ] [R06] A compra devolve resultado sem esperar o gateway: com cartão final `0003`, a resposta chega em menos de 1 s com ingresso `pending`
- [ ] [R07] Com 0 vagas, a próxima compra pela API responde `409` `{"error":"sold_out"}` e nenhum ingresso é criado
- [ ] [R07] Em evento de lotação 5, 30 compras simultâneas pela API resultam em exatamente 5 respostas `202` e 25 `409`; repetido com um evento novo, o mesmo resultado
- [ ] [R05] Evento cancelado mostra vagas disponíveis 0
- [ ] [R09] Cada ingresso criado tem `code` de 8 caracteres `A-Z0-9`, único entre todos os ingressos
- [ ] [R03] Compra feita antes de mudar o preço mantém o valor antigo no ingresso; compra feita depois grava o novo (verificável pela Receita do painel)
- [ ] Cartão sem 16 dígitos ou e-mail mal formado não cria ingresso e não ocupa vaga

### F05. Edição de Evento
- [ ] [R01] Editar um evento com data no passado é rejeitado; com data futura é aceito
- [ ] [R03] Com 2 ingressos ocupados, reduzir a lotação para 1 é rejeitado com `A lotação não pode ser menor que as vagas ocupadas (2)`; reduzir para 2 é aceito
- [ ] [R03] Aumentar a lotação de 2 para 3 é aceito e `availableSeats` passa a refletir a nova lotação
- [ ] [R03] Mudar o preço de R$ 100,00 para R$ 150,00 vale só para as compras seguintes; ingressos anteriores seguem com R$ 100,00
- [ ] [R11] Em evento cancelado, o envio da edição é recusado (`403`) e a página mostra `Evento cancelado: não pode ser editado`
- [ ] [R13] Organizador B não consegue editar evento de A (`404`)

### F06. Gateway Simulado e Worker
- [ ] [R08] Cartão final `0001`: ingresso `pending` logo após a compra e `confirmed` em até 5 s; nunca confirmado antes de 2 s
- [ ] [R08] Cartão final `0002` ou final qualquer não listado: `declined` entre 2 e 5 s e a vaga é liberada
- [ ] [R08] Cartão final `0004`: continua `pending` aos 30 s e está `declined` aos 45 s; `availableSeats` volta a subir ao recusar
- [ ] [R08] Cartão final `0003`: continua `pending` aos 30 s e está `confirmed` aos 45 s
- [ ] [R05] Ingresso `pending` ocupa vaga até a resposta
- [ ] Reiniciando o servidor com uma resposta em voo, o ingresso ainda é resolvido no horário previsto
- [ ] A resposta de um pagamento é aplicada uma só vez (status não oscila em consultas repetidas)

### F07. Vitrine e Meus Ingressos
- [ ] [R02] Deslogado, a vitrine mostra eventos publicados e não cancelados e não mostra rascunhos nem cancelados
- [ ] [R06] Participante compra E1 na vitrine com `4000000000000001`; "Meus ingressos" mostra o ingresso `pendente` e, recarregando em até 5 s, `confirmado`
- [ ] [R09] "Meus ingressos" mostra, para cada ingresso, evento, status (rótulo) e código
- [ ] [R07] Com o evento sem vagas, a vitrine exibe `Ingressos esgotados` ao participante (no lugar da compra ou como resposta da tentativa)
- [ ] Cartão com menos ou mais de 16 dígitos é rejeitado com `Número de cartão inválido` e nenhum ingresso é criado
- [ ] [R08] Ingresso recusado mostra `recusado` e a vaga volta a aparecer na vitrine
- [ ] Visitante que tenta comprar é levado a `/login`

### F08. API de Parceiros
- [ ] [R02] `GET /api/partner/events` retorna só eventos publicados e não cancelados, com os campos `id`, `name`, `startsAt`, `priceCents`, `availableSeats`
- [ ] [R06] `POST /api/partner/events/{eventId}/purchases` com corpo válido responde `202` `{"ticketId","code","status":"pending"}`
- [ ] [R07] Sem vagas, a compra responde `409` `{"error":"sold_out"}`
- [ ] Corpo com `"cardNumber":"123"` responde `422` `{"error":"invalid_request"}`; corpo inválido tem precedência sobre evento inexistente
- [ ] Evento inexistente, em rascunho ou cancelado responde `404` `{"error":"event_not_available"}`
- [ ] `GET /api/partner/tickets/{ticketId}` responde `200` com `ticketId`, `code`, `eventId`, `status`, `checkedIn`; `ticketId` inexistente responde `404` `{"error":"ticket_not_found"}`
- [ ] [R09] O `code` da compra pela API é o mesmo que o check-in aceita
- [ ] As três rotas respondem `401` `{"error":"unauthorized"}` sem a chave ou com chave inválida

### F09. Check-in
- [ ] [R10] Ingresso confirmado do evento: `Entrada liberada`; o mesmo código de novo: `Ingresso já utilizado`
- [ ] [R10] Ingresso pendente: `Ingresso não confirmado`
- [ ] [R10] Código `ZZZZZZZZ` e código de outro evento: `Ingresso inválido para este evento`
- [ ] [R10] Em evento cancelado, o código de um ingresso do evento resulta em `Evento cancelado` (ou a mensagem aparece no lugar do campo)
- [ ] [R10] Ingresso comprado pela API é aceito no check-in como o da vitrine
- [ ] Dois check-ins simultâneos do mesmo código produzem exatamente um `Entrada liberada` e um `Ingresso já utilizado`
- [ ] [R13] Check-in do evento de outro organizador responde `404`; participante e visitante não acessam

### F10. Painel do Evento
- [ ] [R12] Painel mostra `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` e `Estornados`
- [ ] [R12] Com 3 ingressos confirmados (2 a R$ 100,00 e 1 a R$ 150,00, preço mudado entre eles) e lotação 3, o painel mostra Confirmados 3, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita `R$ 350,00`, Estornados 0
- [ ] [R12] Após um check-in, Check-ins passa a 1 e Confirmados continua 3
- [ ] [R12] O painel conta vendas da vitrine e da API juntas
- [ ] [R12] Ingresso recusado não entra em Confirmados nem na Receita
- [ ] [R13] Painel do evento de outro organizador não é exibido (`404`)

### F11. Cancelamento de Evento
- [ ] [R11] Organizador dono cancela evento publicado após confirmação explícita; o evento sai da vitrine e da listagem da API
- [ ] [R11] Compra pela API de evento cancelado responde `404` `{"error":"event_not_available"}`
- [ ] [R11] Em até 10 s do cancelamento, ingressos confirmados estão `refunded` e pendentes estão `cancelled`
- [ ] [R11] Aos 45 s da compra pendente cancelada, o ingresso continua `cancelled` (resposta tardia do gateway não altera)
- [ ] [R11] A página de gestão do evento cancelado não permite editar nem republicar
- [ ] [R12] O painel do evento cancelado mostra Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita `R$ 0,00` e Estornados igual ao número de confirmados que foram estornados
- [ ] Cancelar evento em rascunho ou já cancelado é recusado sem mudança

### Cross-Feature Integration
- [ ] [F01->F02] Contas de organizador A, organizador B e participante criadas pela seed de F01 entram via login de F02 com as credenciais do README; a chave de parceiro da seed é aceita pela guarda de F02
- [ ] [F01->F03] Sobre a aplicação base e o banco de F01, F03 cria e lista eventos e as migrações de F01 já contêm o esquema de eventos após `up` de um clone limpo
- [ ] [F02->F03] A criação de eventos só é possível logado como organizador (F02); o evento criado pertence ao organizador logado e só ele o vê em `/organizer/events`
- [ ] [F03->F04] Um evento publicado em F03 é comprável por F04; rascunho e cancelado recusam a compra com `event_not_available`
- [ ] [F02->F05] Organizador B não consegue abrir nem enviar a edição do evento de A (guarda de F02), e o organizador dono consegue
- [ ] [F03->F05] A seção de edição aparece na página de gestão de F03 e atualiza o registro do evento (nome, data, local, preço) que a vitrine reflete após recarregar
- [ ] [F04->F05] Com 2 ingressos ocupados por F04, reduzir a lotação para 1 em F05 é rejeitado e para 3 é aceito; `availableSeats` reflete a nova lotação
- [ ] [F04->F06] Uma compra feita por F04 com cartão final `0001` é confirmada pelo worker de F06 em até 5 s, e com final `0002` é recusada e libera a vaga
- [ ] [F02->F07] Participante criado em F02 compra na vitrine e vê em "Meus ingressos" só os próprios ingressos; visitante é levado ao login
- [ ] [F03->F07] A vitrine mostra exatamente os eventos publicados e não cancelados de F03, com nome, data, local e preço
- [ ] [F04->F07] A compra da vitrine nasce `pendente` e ocupa vaga (F04), e `Ingressos esgotados` aparece quando F04 informa 0 vagas
- [ ] [F02->F08] As três rotas da API rejeitam chave ausente/inválida com `401 unauthorized` e aceitam a chave do README
- [ ] [F03->F08] `GET /api/partner/events` lista só eventos publicados e não cancelados de F03; um evento publicado depois aparece e um cancelado some
- [ ] [F04->F08] `POST .../purchases` retorna `202 pending` com `ticketId` e `code` de F04; `GET /tickets/{id}` retorna o mesmo ingresso; `availableSeats` da listagem cai após a compra
- [ ] [F02->F09] Check-in só funciona para o organizador dono do evento; organizador B, participante e visitante não alcançam a seção
- [ ] [F03->F09] A seção de check-in aparece na página de gestão de F03 e reconhece evento cancelado como `Evento cancelado`
- [ ] [F04->F09] Um código gerado por F04 (vitrine ou API) é validado pelo check-in; ingresso `pending` dá `Ingresso não confirmado`; `checkedIn` aparece como `true` em `GET /tickets/{id}` depois
- [ ] [F02->F10] O painel só é exibido ao organizador dono; B, participante e visitante não veem números
- [ ] [F03->F10] A seção Painel aparece na página de gestão de F03 e os números mudam ao recarregar após compras, check-in e cancelamento
- [ ] [F04->F10] Cada número do painel bate com os ingressos de F04: Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita com o preço gravado e Estornados
- [ ] [F02->F11] Só o organizador dono cancela o evento; B recebe `404`
- [ ] [F03->F11] O cancelamento muda o status do evento de F03 para cancelado: sai da vitrine e da API, não aceita compra nem edição nem republicação
- [ ] [F04->F11] No cancelamento, F04 transiciona confirmados para `refunded` e pendentes para `cancelled` em até 10 s, e as vagas disponíveis passam a 0
- [ ] [F06->F11] Após cancelar com um ingresso pendente de cartão `0003`, a resposta de F06 aos 30 a 40 s não altera o ingresso, que continua `cancelled`
- [ ] [INV-1] 30 compras simultâneas pela API num evento de lotação 5 resultam em exatamente 5 `202` e 25 `409`, e o painel mostra Confirmados 5 e Vagas disponíveis 0 em até 10 s; o mesmo com um evento novo
- [ ] [INV-1] Lotação 2 com 2 compras pendentes: reduzir a lotação para 1 é rejeitado; ao cair uma recusa, a vaga volta e uma nova compra é aceita
- [ ] [INV-1] Cancelar enquanto compras chegam: nenhuma compra entra depois do cancelamento e as vagas disponíveis ficam em 0
- [ ] [INV-2] Cancelar com ingresso pendente e a resposta do gateway chegando depois: o ingresso continua `cancelled`, o painel não o conta como confirmado nem na receita e o check-in responde `Evento cancelado`
- [ ] [INV-2] Dois check-ins simultâneos do mesmo código confirmado: um `Entrada liberada`, outro `Ingresso já utilizado`, e Check-ins 1 no painel
- [ ] [INV-3] Compra a R$ 100,00, mudança de preço para R$ 150,00, compra a R$ 150,00: a Receita do painel soma R$ 250,00, e o preço antigo não é reaplicado ao ingresso já pago
- [ ] [INV-4] Ingresso confirmado que passou pelo check-in continua em Confirmados e conta em Check-ins; depois do cancelamento do evento ele vira Estornado, sai de Confirmados, de Check-ins e da Receita
- [ ] [INV-5] Rascunho fica fora da vitrine e da API, e a compra responde `404 event_not_available`; publicado aparece; cancelado some e responde `404 event_not_available`
- [ ] [INV-6] Organizador B abrindo o URL de gestão de E1 (de A), participante da seed e visitante abrindo o mesmo URL não veem nome, números ou ingressos de E1; A, de volta, vê tudo
- [ ] [INV-7] Evento cancelado com ingresso estornado: o check-in mostra `Evento cancelado`; código de outro evento mostra `Ingresso inválido para este evento` mesmo com evento cancelado
- [ ] [INV-8] Compra com cartão `0003`, servidor reiniciado antes dos 30 s: o ingresso continua `pending` até o horário previsto e então fica `confirmed`, sem perda
