# Requisitos e critérios de aceite da entrega (cópia do desafio)

O brief (`docs/BRIEF.md`) diz o que o produto faz; isto diz como ele precisa chegar lá. Fluxo público do avaliador: `docs/EVALUATOR-FLOW.md`.

## 1. PRD que conecta as features
Divisão em features é nossa. O PRD precisa: >=5 features com ID; provides/consumes por feature; grafo de dependências e waves (>=1 wave com 2+ features); critérios de aceite por feature e, para cada dependência do grafo, >=1 critério cross-feature; cada regra R01-R13 citada em >=1 critério; seção de fora de escopo.

## 2. Spec, plano e contrato por feature
Cada feature: spec (decisões técnicas), plano em etapas, contrato (pré-requisitos de ambiente; itens verificáveis por comando ou efeito observável; mapeamento critério do PRD -> >=1 item). Cada critério cross-feature coberto no contrato de >=1 das features envolvidas.

## 3. Harness mínimo
Um comando sobe tudo de um clone limpo com seed, sem outro passo; um comando derruba tudo que a subida iniciou; um comando roda os gates (testes automatizados incluídos) e passa na `main`; seed cria 2 organizadores e 1 participante, rerodável sem erro, credenciais e chave de parceiro no README; modo padrão com gateway simulado, sem chave real; `AGENTS.md` na raiz (comandos, regras, mapa dos artefatos); arquivo específico da ferramenta aponta para ele.

## 4. Entrega em waves, uma em paralelo
Implementação por agentes na ordem das waves. >=1 wave de 2+ features implementada em paralelo, cada feature na sua branch (worktree ou equivalente), ao mesmo tempo, integradas à `main` por PRs. Prova: lista de commits dos PRs no GitHub (vale com squash e branch apagada): o primeiro commit de cada PR da wave é anterior ao último commit dos outros. Conflito de merge faz parte.

## 5. Avaliação independente
Quem implementou não avalia. Cada feature é avaliada contra o contrato por agente com contexto separado (outra sessão ou subagente novo de contexto vazio). Cada avaliação gera relatório novo, nunca alterado depois de commitado, com data, commit avaliado, ferramenta e modelo e veredito de cada item com evidência (saída de comando, resposta HTTP, screenshot). Item reprovado volta para correção e nova avaliação até o relatório mais recente aprovar tudo. O relatório atesta a feature no commit avaliado; regressões entre features são pegas pelo fluxo do avaliador na `main`, ao final.

## 6. Estado do projeto
Arquivo de estado (`docs/STATE.json`): para cada feature, status e caminho do relatório mais recente. Memória do projeto entre sessões; deve bater com a realidade na entrega.

## Restrições
Agente: Claude Code/Codex/Gemini CLI/Cursor. Git e GitHub com PRs. Docker. Máquina do avaliador: só Linux ou macOS, Docker, Git e Node.js LTS; qualquer runtime além do Node roda em container.

## Fora de escopo
Deploy/ambiente além do local; gateway real, e-mail, notificações; mobile e qualidade visual; cadastro de organizador pelo produto; mais de um ingresso por compra, mapa de assentos, cancelamento/transferência pelo participante; tempo real (recarregar a página basta); fuso horário (datas com >=1 dia de folga).

## Critérios de aceite (todos obrigatórios)
**Ambiente e harness**: clone limpo + comando de subida do README deixa o produto acessível com seed, sem outro passo; derrubar e subir de novo funciona (seed inclusive); derrubar encerra tudo (nenhuma porta responde, nenhum container do projeto); gates passam na `main` e rodam testes automatizados; produto sobe e vende em modo simulado sem chave; `AGENTS.md` com comandos subir/derrubar/gates e mapa dos artefatos, arquivo da ferramenta aponta para ele.

**Produto**: rascunho fora da vitrine e da API, publicado aparece (R02); data no passado rejeitada (R01); reduzir lotação abaixo das ocupadas rejeitado, aumentar aceito (R03); compra pela vitrine nasce pendente, confirma em até 5s com cartão 0001 e aparece em "Meus ingressos" com evento, status e código (R06,R08,R09); pendente ocupa vaga até a resposta, recusa libera (R05,R06,R08); sem vaga: `Ingressos esgotados` / `409 sold_out` (R07); duas rodadas, evento novo com lotação 5, 30 compras simultâneas pela API = exatamente 5x`202` e 25x`409` (R07); receita usa preço vigente em cada compra (R03,R12); check-in com a mensagem exata de cada situação de R10; evento cancelado sai da vitrine e da API, recusa compras (`404 event_not_available`), não é editável (R11); após cancelar, confirmados estornados e pendentes cancelados em até 10s, e assim permanecem depois do gateway responder (R11); cada número do painel bate com o estado dos ingressos (R12); organizador não vê dados de evento de outro (lista nem endereço direto), participante e visitante não acessam a área (R13).

**API de parceiros**: três rotas seguem o contrato fixo; sem chave/chave inválida `401 unauthorized` nas três; compras pela API contam em lotação, painel, check-in e cancelamento como as da vitrine.

**Especificação**: PRD com >=5 features/ID, provides/consumes, grafo, waves (uma com 2+), fora de escopo; cada dependência do grafo com >=1 critério cross-feature; R01-R13 citadas; cada feature com spec, plano e contrato mapeando cada critério a >=1 item; cada critério cross-feature no mapeamento de >=1 contrato.

**Avaliação e estado**: cada feature com >=1 relatório (data, commit avaliado, ferramenta e modelo, veredito por item com evidência); relatório mais recente aprova todos os itens; nenhum relatório alterado depois do commit que o criou; arquivo de estado lista todas as features como concluídas com o caminho do relatório mais recente, e todos os caminhos existem.

**Paralelismo e entrega**: wave de 2+ features em branches separadas ao mesmo tempo, PRs mergeados e listados no README, primeiro commit de cada PR anterior ao último dos outros; README com todas as seções do Entregável.

## Entregável
Repositório **público** no GitHub, tudo na branch `main`. Objetivo: produto subindo com um comando; PRD; spec, plano e contrato por feature; relatórios de avaliação por agente separado do implementador; arquivo de estado; harness (subir, derrubar, gates, seed, `AGENTS.md`); >=1 wave em paralelo integrada por PRs; README.

README com: **Como rodar** (pré-requisitos; subir, derrubar, gates); **Endereços** (`$WEB`, `$API`); **Credenciais** (organizador A, B, participante, chave de parceiro); **Mapa dos artefatos** (PRD; pasta de cada feature com spec, plano, contrato e relatórios; arquivo de estado; `AGENTS.md`; links dos PRs da wave paralela); **Decisões** (a stack e por quê; como R07 foi garantida sob concorrência; como a resposta assíncrona do gateway foi implementada; como a avaliação foi isolada do implementador).

Regras: um projeto por repositório; os PRs da wave paralela continuam visíveis no GitHub (branches podem ser apagadas depois do merge).
