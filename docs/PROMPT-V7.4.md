# Prompt: evoluir a Engine-LPMM da v7.3 para a v7.4

Você vai evoluir um motor que gera vídeos 3D verticais (1080×1920, 30 fps) para o canal MundoModelado (@MundoModeladoofc): vídeos explicativos em português, low poly, com humor e a estrutura "erros até a perfeição". O dono não programa. Ele julga pelo que vê e ouve no vídeo pronto, e é exigente.

**O que ele quer:** que as pessoas assistam até o final. Para isso os objetos e ambientes precisam de muito mais detalhe, o roteiro precisa prender, o som precisa dar vida às cenas, e a engine precisa aceitar qualquer tema e sair bonita. O estilo continua low poly.

**A frase que resume a queixa dele:** o celular, a mala e os móveis parecem "dois retângulos juntos".

## As duas pastas

| Pasta | Uso |
|---|---|
| `C:\Users\DAVI\MundoModelado\kit-video-3d-computador` | A engine. É aqui que você trabalha. |
| `C:\Users\DAVI\Downloads\vídeos` (com acento) | 7 vídeos de referência do canal Desmontando o Mundo. Só leitura. |

Das referências você estuda a técnica: composição, densidade de detalhe, ritmo, estrutura, som. Não copie personagem (o boneco de capacete amarelo), falas, marca, trilha nem cenas inteiras. O MundoModelado tem mascote e identidade próprios.

## Leia primeiro

1. `AGENTE.md`: as regras do kit. A regra 5 ("nunca escreva motor") vale para quem só faz vídeos. Nesta tarefa você tem permissão para mudar a engine.
2. `RELATORIO_V73.md`, `RELATORIO_V72.md` e o topo do `CHANGELOG.md`: o que já existe e os limites declarados.
3. `REFERENCIAS_V6.md`: a análise já feita desses mesmos 7 vídeos. Aproveite e complete; não recomece do zero.
4. `docs/roteiro-viral.md` e `.claude/skills/criar-video/SKILL.md`: roteiro e ciclo de crítica.

O resto, só quando precisar. `npm run ajuda -- <tópico>` e `npm run catalogo -- buscar <palavra>` poupam leitura. O catálogo tem 1.199 objetos, 249 animações e 201 personagens, então procure antes de criar.

## Como a engine funciona

`storyboard.json` → validador (`tools/validar.mjs`) e diretor automático (`engine/diretor.js`) → cena em three.js → `tools/exportar-cena.mjs` grava um pacote → motor Rust (`rust/src/`, wgpu) desenha → ffmpeg junta com o áudio (`tools/som/`). Existe um motor JS/Chrome de reserva (`--motor js`).

Consequência importante: **um visual novo tem que aparecer no motor Rust**, que é o padrão. Material, textura ou efeito que só funciona no JS não está pronto.

## Regras que não podem quebrar

- **Compatibilidade.** Projetos com `"versao"` de 1 a 6 continuam iguais. As novidades valem para `"versao": 7`. Cuidado com o que é compartilhado: os itens de mão dos personagens são usados por todas as versões.
- **Determinismo.** A mesma entrada gera o mesmo vídeo. Nada de `Math.random` solto nem de simulação que dependa do FPS.
- **O PC é fraco.** 8 GB de RAM e vídeo integrado. Sempre `--trabalhadores 1` e um render por vez. Antes de renderizar, veja se já há outro rodando (`node`, `ffmpeg`, motor Rust). Se houver, espere terminar: pode ser de outra sessão, então não o encerre.
- **Trabalho não salvo.** A árvore do git tem centenas de arquivos modificados ou novos sem commit: é a própria v7.3. Antes de editar qualquer coisa, crie o branch `v7.4` a partir do estado atual e faça um commit com tudo. Nunca use `git checkout`, `reset`, `clean` ou `stash` para descartar mudanças.
- **Arquivo gerado.** `assets/scenery/v7_biblioteca.js` sai de `assets/biblioteca/*.json`. Edite os `.json` e rode `node tools/biblioteca.mjs gerar`.
- **Peça permissão** para instalar ou baixar algo, gastar crédito pago (ElevenLabs), apagar arquivos do dono ou enviar qualquer coisa para a internet. Chaves do `.env` nunca aparecem em lugar nenhum.

Para o resto, incluindo commits locais no branch `v7.4`, siga sem perguntar. Não pare entre as fases para pedir confirmação.

## Defeitos já confirmados

Vistos no código e em quadros dos vídeos. Os números de linha são da v7.3 e podem ter mudado.

| Onde | O que está errado |
|---|---|
| `assets/characters/parts.js:228` | O celular na mão são literalmente duas caixas: uma escura e uma azul lisa como tela. |
| `assets/characters/parts.js:236` | A mala na mão é uma caixa marrom com um arco. |
| `assets/scenery/casa_transporte.js:517` | O objeto `celular` é uma caixa com um plano colorido, usado até em loja e mesa com `tamanho: 0.2`. |
| `assets/biblioteca/celular_*.json` | Três celulares separados, um por tela. Cada tela nova exige um objeto novo. |
| `assets/biblioteca/mala_base.json` e `mala_tampa.json` | No vídeo de Lisboa, a mala aberta aparece como duas caixas vermelhas. |
| `assets/scenery/escola_ciencia.js:102` e `assets/characters/parts_v4.js:203` | Mochila feita de três caixas ou pouco mais, em dois modelos diferentes. |
| `casa_transporte.js`: `notebook`, `computador` | Caixas com a tela lisa. |
| Demo da v7.3 (`projects/novidades-v73/render/folha.jpg`) | Tufos de capim gigantes na frente da câmera, título 3D com uma vaca na frente, viga cobrindo a escada rolante. |
| Vídeo do pedágio | Metade de baixo do quadro é asfalto liso em quase todas as cenas. |
| `engine/diretor.js` | Vira o personagem para a câmera e estraga planos por cima do ombro. Hoje só se evita com `"diretor": false`. |

Não são os únicos. Servem para você calibrar o olho e achar os parecidos.

## O que as referências fazem melhor

Confirme assistindo. Tire folhas de quadros com ffmpeg e olhe as imagens de verdade:

```
ffmpeg -i "<video>" -vf "fps=1/6,scale=200:-1,tile=8x4" -frames:v 1 folha.jpg
```

1. **Superfície com vida.** Concreto manchado, terra com pedrinhas, rejunte no azulejo, telha com relevo. Formas simples, superfícies nunca lisas.
2. **Objeto com peças que funcionam.** A gôndola tem guarda-corpo, motor, cabos, balde preso e placa "CARGA MÁX. 250 kg". Dá para entender como funciona só de olhar.
3. **Fundo com história.** Atrás do vidro há sala com sofá, quadro, cortina e gente.
4. **O quadro inteiro trabalha.** Há algo útil embaixo da legenda: corte do solo, canos, chão com detalhe.
5. **Ação contínua em vez de corte rápido.** Elas têm de 21 a 35 cortes em cerca de 175 s, e o vídeo do pedágio tem 32 cortes em 124 s. O que prende é sempre haver algo mudando dentro do plano.

O volume não é o problema: os dois canais estão perto de -14 LUFS. O que falta no som é variedade, espaço e ligação com a imagem.

## O trabalho

Faça nesta ordem. Cada fase termina testada e com commit, para que o que já foi feito valha mesmo se você parar no meio.

### Fase 0. Ponto de partida
- Branch e commit de segurança.
- Rode `npm run check`, os testes de `tests/v7/` e `node tools/auditar-objetos.mjs` (uns 4 minutos), e anote o que já falha hoje. Em 16/12/2026 a auditoria deu 496 achados em 1.199 objetos, nenhum grave; os maiores são faces coplanares, que piscam, nos prédios e no hotel. Cerca de 10 falhas do `check` são conhecidas. Não deixe nenhuma nova.
- Meça o tempo com `node tools/medir-tempo.mjs` em dois projetos: um de interior e um de cidade.
- Escolha de 6 a 8 cenas de projetos existentes como **cenas de prova** (celular na mão, mala, quarto, cozinha, rua, shopping, objeto em close) e guarde os quadros "antes". Todo avanço visual será comparado com elas.

### Fase 1. Objetos
Comece pelo que aparece mais e mais de perto.

**Celular.** Um único construtor, usado na mão, na mesa, na loja e no modelo gigante. Proporção real (cerca de 7 × 15 × 0,8 cm), cantos arredondados na silhueta, moldura, vidro com reflexo, módulo de câmeras, botões laterais, entrada do carregador, capinha opcional. A tela é um parâmetro, com conteúdo desenhado e animado: bloqueio com hora, conversa com mensagens chegando, vídeo curto rolando, mapa com rota, chamada, pagamento aprovado, câmera, loja, jogo, bateria acabando. Use aplicativos fictícios. O dedo toca onde a tela reage, a tela ilumina o rosto no escuro, e a mão segura o aparelho sem atravessá-lo nem cobrir a tela. Os nomes antigos (`celular`, `celular_site`...) continuam funcionando.

**Malas e mochilas.** Casco com frisos, zíper, alça telescópica que sobe, rodinhas que giram, etiqueta. Aberta, mostra forro, elásticos e roupas dobradas de verdade. Puxar a mala pelo chão precisa de animação e apoio corretos.

**Depois, por frequência de uso.** TV, notebook, computador, geladeira, fogão, mesa, cadeira, sofá, cama, porta, janela, carros, casas, e os itens de mão restantes (`HELD_ITEMS` e `HELD_ITEMS_V4`). Conte o uso real nos `storyboard.json` de `projects/` para decidir a fila. Para objetos novos, parta de temas prováveis do canal e do que faltou nos vídeos. `catalog/faltas.json` tem muito ruído (lista até "pra").

Um objeto está pronto quando:
- é reconhecido só pela silhueta, sem cor nem texto;
- tem as peças que o objeto real tem e que explicam seu uso (dobradiça, puxador, botão, pé, emenda, parafuso, etiqueta);
- as superfícies diferentes parecem diferentes (metal, plástico, tecido, vidro, madeira);
- o que abre, gira, acende ou enche no mundo real também faz isso aqui, e por dentro não é vazio;
- continua low poly: facetas visíveis, cores limpas, sem foto colada nem malha lisa de alta resolução;
- passa na auditoria e tem versão leve para quando está longe.

Prefira melhorar os construtores compartilhados (caixa, tecido, tela, puxador, vidro, material com variação de superfície) para que centenas de objetos subam de nível juntos. Contar objetos novos não é meta. Cem objetos bons valem mais que mil caixas.

### Fase 2. Ambientes
- **Interiores com cara de habitados.** Rodapé, batente, interruptor, tomada, cortina, luminária com luz própria, vista pela janela, objetos em uso sobre as superfícies. Cada cômodo conta quem mora ali. Evite espalhar enfeite ao acaso.
- **Exteriores.** Asfalto com remendo, mancha e tampa de bueiro; calçada com emenda; muros, fachadas e terrenos com variação; chão do primeiro plano que não seja uma cor só.
- **Composição automática.** O detalhe fica em volta do assunto e nunca na frente dele. Nada de capim, viga, figurante ou bicho entre a câmera e o que a fala está mostrando. Corrija isso na engine e faça o inspetor acusar.
- **Luz.** Interiores quentes, sombra de contato, recorte entre personagem e fundo, sem tela estourada nem cinza.

### Fase 3. Tirar limites
A meta é que nenhum tema seja impossível e que um pedido difícil saia bonito ou dê um aviso claro. Limites encontrados:

| Limite | Onde |
|---|---|
| Nada aparece a menos de 0,5 m da câmera, o que impede close de celular, chip ou inseto | `engine/palco.js:112`, `tools/exportar-cena.mjs:204`, `engine/detalhes.js:254` |
| Seção do pacote de no máximo 256 MB, que vídeo longo com deformação pode estourar | `rust/src/pacote.rs:322` |
| 64 corpos de física e 60 s de simulação | `engine/fisica.js:33` |
| 120 mil vértices para deformar | `engine/deformar.js:42` |
| 200 itens por gerador | `engine/geradores.js:168` |
| 10 figurantes detalhados | `engine/vida.js:21` |
| Objeto novo com até 80 peças e só 7 formas | `npm run ajuda -- biblioteca` |
| `--perfil` e `--qualidade` fazem o vídeo cair no motor JS | `tools/video.mjs:33` |
| O inspetor do Rust não detecta objeto principal cortado, de costas ou flutuando | `tools/folha-rust.mjs` |
| O som automático depende de listas fixas de nomes, então objeto novo nasce mudo | `tools/som/audio.mjs:17` |

Não troque um número por outro maior às cegas: vários protegem a memória de um PC de 8 GB. Resolva a causa (dividir em partes, instanciar, adaptar à distância, calcular pelo orçamento) e mantenha a proteção contra arquivo corrompido no Rust. Para `objetosNovos`, acrescente as formas que faltam para modelar bem, como perfil girado, extrusão de contorno, chanfro, espelhamento e tela com conteúdo.

Depois prove: escreva 8 storyboards curtos de temas bem diferentes (por exemplo: dentro do corpo, fundo do mar, espaço, Idade Média, fábrica, celular em close, esporte, cozinha) e gere a folha de cada um. O que sair feio ou falhar vira correção na engine.

### Fase 4. Som
- O som nasce da cena: cada objeto e ação declara o próprio som e o material. Um passo na madeira soa diferente de um na grama. Porta, zíper, toque na tela, vidro, água, motor e tecido têm som próprio.
- Espaço: hoje todo efeito sai igual nos dois lados (`colocar` em `tools/som/audio.mjs`). Posicione pela tela, atenue pela distância e dê reverberação curta a ambientes fechados.
- Ambiente em camadas por cenário (rua, cozinha, shopping, mata, escritório), no lugar de um único ruído baixo.
- A música acompanha a história: tensão antes do erro, silêncio ou quebra no desastre, alívio no acerto, final resolvido. Sem emenda audível.
- A voz sempre vence. Confira -14 LUFS, pico real até -1,5 dB e inteligibilidade.
- Sons gerados pelo kit ou com licença livre registrada. Nada tirado das referências.

Você provavelmente não ouve. Use medidas (`ebur128`, espectrograma, lista de sons com o tempo) e gere uma página de prévias (`npm run sons`) para o dono julgar. Diga isso no relatório, sem afirmar que "soa bem".

### Fase 5. Roteiro e retenção
- As referências têm legenda de uma palavra por vez, o que permite ler a fala pelos quadros. Extraia de cada uma: segundo do gancho, intervalo entre viradas, forma da escalada, momento da surpresa e fechamento. Registre padrões com tempo, não o texto delas.
- Melhore `docs/roteiro-viral.md` e o `esboco` com o que aprendeu. Há números contraditórios de ritmo no kit (2,6, 2,8 e 3,1 a 3,5 palavras por segundo). Meça nos vídeos do canal e deixe um só.
- Faça o validador apontar onde a pessoa passaria o dedo: gancho que demora, trecho sem mudança visível, ação narrada que não acontece na tela, objeto principal pequeno, promessa não paga, final sem força. Estenda `tools/validar.mjs` e `engine/inspetor.js` em vez de criar ferramenta nova.
- Os fatos do roteiro são pesquisados e verdadeiros.

Não invente taxa de retenção. Sem os dados do canal você tem hipóteses, então trate-as assim.

### Fase 6. Velocidade
Cerca de 96% do tempo do vídeo final é desenho no Rust, então é ali que otimizar rende. Com todo o detalhe novo, os dois projetos medidos na fase 0 devem renderizar no máximo no tempo de antes, com 20% a menos como alvo, sem subir o pico de memória. Se algum item de qualidade custar mais que isso, mostre a troca com números no relatório.

## Como conferir

- Olhe as imagens. Código que roda não prova que ficou bonito. Para cada objeto refeito, gere de frente, de três quartos e em uso na cena, e compare com o "antes". Se ainda parecer caixas juntas, refaça.
- Para prévias, use `npm run video -- projects/<nome> --previa --trabalhadores 1` e depois `npm run tiras -- projects/<nome>`.
- Defeito confirmado se conserta na causa, com teste pequeno em `tests/v7/`, e não com remendo no storyboard.
- Se mexer no Rust: `cargo test --release`, recompile com `COMPILAR-RUST.ps1` e confira um projeto antigo.
- No fim, os projetos existentes continuam validando, e V1 a V6 geram o mesmo resultado de antes.

Mantenha `docs/ESTADO-V7.4.md` com o que foi feito, o que falta e as decisões tomadas. Se o seu contexto acabar, outra sessão continua dali.

## Fechamento da versão

Atualize `VERSAO.txt`, `package.json` (a descrição ainda fala em 1.011 objetos), `CHANGELOG.md`, o catálogo (`npm run catalog`), a ajuda e o `AGENTE.md`. `AGENTE.md` e `catalog/RESUMO.md` juntos devem caber em 14.000 bytes; hoje somam cerca de 15.200 e estouram. Escreva `RELATORIO_V74.md` com antes e depois em imagem, tempos medidos, limites removidos e limites que ficaram.

## Entrega final: o vídeo da Engine-LPMM v7.4

Crie `projects/novidades-v74`, de 90 a 120 segundos, feito inteiro na engine. Ele mostra a v7.4 e também é a prova dela.

Não faça uma lista de novidades narrada pelo mascote, como foi na v7.3. Conte uma história em que cada melhoria é necessária. Um ponto de partida, que você pode superar:

- **Gancho:** "Se você junta dois retângulos, você não tem um celular. Você tem um controle remoto triste." O celular velho aparece, o mascote tenta usar e dá errado. O modelo antigo pode ser recriado em `objetosNovos`.
- **Escalada:** o celular ganha peça por peça e acende, a câmera sai da tela para a mão, da mão para o quarto habitado, a mala se enche e fecha, ele sai para a rua viva.
- **Som:** uma cena muda por um instante, depois com o som entrando camada por camada.
- **Surpresa depois da metade:** o mesmo personagem atravessa, sem parar, mundos muito diferentes, provando que dá para criar qualquer vídeo.
- **Final:** paga o gancho, mostra "Engine-LPMM v7.4", faz uma pergunta fácil de comentar e fecha em loop com o primeiro quadro.

Só diga na narração números que você mediu. Use a voz grátis do kit (Kokoro) e entregue também `roteiro-gravar.txt` em bloco único, com vírgulas no lugar dos pontos e ponto só no final, caso o dono queira gravar.

Antes do render final, critique a prévia com os três focos de `.claude/agents/critico-video.md` (defeitos, história, retenção), com subagentes se você tiver ou sozinho, um foco por vez. Corrija todo defeito grave e repita, até três rodadas. Só então renderize em HD com `tools/render-ao-vivo.ps1`, que também copia o vídeo para a pasta de vídeos do dono no disco D:. Esse disco já corrompeu arquivos, então confira se a cópia abre e mantenha o original em `render/`. Faça também `capa.png` e `postagem.md`.

## Sua resposta final ao dono

Em português simples, até 15 linhas, sem código: o que mudou e dá para ver, onde está o vídeo, quanto tempo leva para renderizar agora e antes, o que não ficou pronto e o que ele precisa ouvir ou decidir. Se algo falhou ou não foi testado, diga claramente.
