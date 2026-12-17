---
name: criar-video
description: Abre um formulário (tema, tempo, voz, nível de detalhe) e faz o vídeo do kit do começo ao fim, sozinho - Opus produz a prévia em 480p, 3 críticos Haiku batem nela, Opus corrige e só o vídeo aprovado é renderizado em HD. Use sempre que o criador pedir um vídeo novo, ou para criticar e corrigir um vídeo que já existe.
argument-hint: "(vazio abre o formulário) | <tema> | continuar projects/<nome> | corrigir projects/<nome>"
model: Codex-opus-5-5
effort: xhigh
---

Pedido: $ARGUMENTS

Siga o `AGENTE.md`, com o fluxo abaixo no lugar dos passos 8 e 9. Por onde começar:
- **Vazio ou um tema:** formulário (passo 0).
- **`continuar projects/<nome>`:** o criador mandou o áudio. Leia o formulário no `ideia.md`, rode `npm run voz -- importar projects/<nome> <áudio>` e siga do esboço (passo 6 do `AGENTE.md`).
- **`corrigir projects/<nome>`:** vá direto ao passo 1.

Depois do formulário é modo automático: pule o portão 1 e não pergunte mais nada. Pare só para esperar o áudio do criador e para o que o `AGENTE.md` manda pedir permissão (instalar, gastar crédito pago, apagar).

## 0. Formulário
Antes de perguntar, olhe só os nomes das pastas em `projects/`, para não sugerir tema repetido. Depois faça as perguntas abaixo **numa chamada só** de `AskUserQuestion`, uma resposta por pergunta. Pule a que o pedido já respondeu ("ponte, 2 minutos" deixa só voz e detalhe).

1. **Tema** — "Qual é o tema do vídeo?" Três sugestões suas, inéditas no canal e fortes em erro visual, cada uma com o gancho de contraste na descrição. Diga na pergunta que ele pode escrever o próprio tema em "Other".
2. **Tempo** — "Quanto tempo? (de 60 segundos a 3 minutos)"
3. **Voz** — "Qual voz?"
4. **Detalhe** — "Qual o nível de detalhe?"

| Tempo | Palavras no roteiro (2,8 por segundo, medido nos vídeos do canal) |
|---|---|
| 60 segundos | 170 |
| 1 minuto e meio | 250 |
| 2 minutos (recomendado) | 335 |
| 3 minutos | 500 |

Outro tempo: segundos × 2,8. Menos de 60 s vira 60 s e mais de 3 min vira 3 min; avise numa linha.

| Voz | O que fazer |
|---|---|
| Eu mando o áudio (recomendado) | Escreva `narracao.txt` e `roteiro-gravar.txt` (bloco único, seção 7 do `AGENTE.md`), mostre o roteiro no chat e **pare até o áudio chegar**. Quando ele mandar, chame esta skill com `continuar projects/<nome>` |
| ElevenLabs automática (gasta créditos) | `npm run voz -- gerar projects/<nome> --provedor elevenlabs`. Escolher esta opção já é a permissão para gastar, uma vez. Se falhar, não troque de voz sozinho: conte o erro e pergunte |
| Dora, grátis (feminina) | `npm run voz -- gerar projects/<nome> --provedor kokoro --voz pf_dora` |
| Alex, grátis (masculina) | `npm run voz -- gerar projects/<nome> --provedor kokoro --voz pm_alex` |

| Detalhe | `"detalhe"` no storyboard | Cenas |
|---|---|---|
| Simples | 0.8 (mínimo da V7) | objetos prontos do catálogo, cenário limpo, render mais rápido |
| Caprichado (recomendado) | 1.2 | entorno cheio; objeto principal modelado se o catálogo não tiver um bom |
| Máximo | 1.5 | tudo do Caprichado, mais peças e `por_dentro` no objeto principal e um segundo plano nas frases longas; render mais demorado |

O nível muda o capricho, nunca a qualidade mínima: movimento, cenário real e os críticos valem nos três.

Sem resposta ao formulário, pare e espere; não escolha por ele. Com as respostas, crie o projeto e anote no topo do `ideia.md` uma linha `Formulário: tema · tempo · voz · detalhe`, que é de onde o `continuar` e o `corrigir` leem as escolhas.

## 1. Prévia em 480p
Confira se não há outro render rodando; se houver, espere. Depois:
1. `npm run video -- projects/<nome> --previa --trabalhadores 1`. Abra a folha e conserte o que já estiver visivelmente errado, antes de gastar os críticos.
2. `npm run tiras -- projects/<nome>` (quadros da prévia com o tempo escrito, que é o que os críticos enxergam).

## 2. Três críticos
Numa mensagem só, abra 3 agentes `critico-video`, cada um com a pasta do projeto e um foco: `defeitos`, `historia`, `retencao`. Não passe `model` nem `effort`: já estão no agente (Haiku, médio). Da segunda rodada em diante, mande também a lista do que você corrigiu. Espere os três.

O esforço desta skill vale só no turno em que ela foi chamada. Se a resposta dos críticos chegar num turno novo, chame a skill `criar-video` com `corrigir projects/<nome>` e siga do passo 3, sem refazer a prévia.

## 3. Correção
Junte os relatórios e tire os repetidos. Confira cada item na tira do tempo citado antes de mexer: o crítico erra, e "consertar" o que está certo estraga o vídeo. Corrija todo GRAVE e MÉDIO confirmado; o LEVE, só se for barato. Defeito que se repete em várias cenas se conserta na causa, não cena a cena.

**A crítica também melhora a engine.** Para cada defeito confirmado, pergunte se outro vídeo cairia nele. Se a causa for da engine (opção ignorada, desenho torto, aviso que faltou), conserte lá, e não só neste storyboard: mudança pequena, sem alterar o visual de versões antigas a não ser para corrigir defeito, com teste em `tests/v7/` e linha no `CHANGELOG.md`. Se a causa for só deste vídeo, conserte só aqui.

Gere prévia e tiras de novo e volte ao passo 2.

## 4. Quando vai para HD
- **Aprovado:** nenhum GRAVE confirmado na última prévia, vista pelos críticos depois da última correção. Renderize o final em 1080×1920 como manda a seção 7 do `AGENTE.md`, confira e faça a postagem.
- **Três rodadas e ainda há GRAVE:** não renderize em HD. Mostre a prévia ao criador, diga em palavras simples o que falta e pergunte se sobe assim mesmo.

Na entrega, diga quantas rodadas foram, o que os críticos acharam de mais importante e o que você recusou e por quê.
