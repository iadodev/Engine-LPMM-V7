# Referência do storyboard (leia por tópico: `npm run ajuda -- <tópico>`)

## storyboard
Arquivo `projects/<nome>/storyboard.json`. Quase tudo é opcional: o motor preenche o resto.
```json
{ "titulo": "Esterco fresco mata a horta?", "estrutura": "tentativa_e_erro",
  "narrador": "guia", "ritmo": "continuo", "musica": "alegre",
  "ambiente": { "fundo": "fazenda" },
  "mundo": { "personagens": [{ "id": "guia", "preset": "mundinho", "pos": [2, 2] }],
             "objetos": [{ "id": "horta", "asset": "horta", "pos": [0, 0] }] },
  "cenas": [ { "frases": [1], "receitas": [{ "receita": "cai_do_ceu", "asset": "monte", "params": { "material": "esterco" }, "rosto": true }] } ] }
```
- `duracao`: automática (fim da fala + 0,6 s). `formato`: 1080×1920×30.
- `narrador`: id do personagem que fala; ele faz "talk" com a boca na fala e vira para a câmera sozinho.
- `ritmo: "continuo"`: a câmera desliza entre as cenas em vez de corte seco (estilo "mundo contínuo"). Quando o fundo muda (ou `mundo: false`), vira `zoom` sozinho.
- `estrutura: "tentativa_e_erro"`: o validador confere erro → consequência → acerto (veja tópico tentativa_e_erro).
- `qualidade`: basica | media | alta (padrão) | maxima. `visual`: { "contorno": true } = traço de desenho.
- `capa`: segundo usado para a capa. `progresso`: true = barra de capítulos no topo. `versao`: 2 (padrão), **3** (mundos vivos: vida ambiente e contexto automático ligados) ou **4** (diretor, detalhe, gente variada, emoções no corpo e perfis de desempenho — tópico v4).
- **V3** (`"versao": 3`): cada cena ganha **vida** (pessoas, carros e animais de fundo) e a engine **lê a fala** para escolher o cenário (ver tópicos vida e contexto). Storyboards antigos (1 e 2) continuam iguais.
- **V4** (`"versao": 4`): tudo da V3 + diretor de cena, detalhamento automático, 127 personagens, 155 animações, 15 expressões novas, 17 cenários novos e perfis de desempenho. Projetos 1–3 renderizam igual (tópico v4).

## cena
```json
{ "frases": [3, 4], "capitulo": true, "transicao": "flash", "foco": "horta", "oculta": ["guia"], "mundo": false,
  "objetos": [], "personagens": [], "multidoes": [], "fluxos": [], "rastros": [], "escritas": [], "luzes": [],
  "textos": [], "elementos": [], "efeitos": [], "sons": [], "receitas": [], "camera": {}, "ambiente": {} }
```
- Tempo da cena: `frases` (pega de frases.json), ou `dur` (segundos), ou `inicio`/`fim` explícitos. Sem nada: divide o espaço.
- Tempos internos podem ser relativos: `"+1.2"` (do início da cena), `"-0.5"` (antes do fim), `"50%"`, `"inicio"`, `"fim"`.
- Cada cena tem o `mundo` + o que ela lista (mesmo id = completa/sobrescreve o do mundo). `oculta` esconde itens do mundo nela.
- `capitulo: true` → flash + virada na música. `foco`: id que a câmera automática mira.
- Sem `camera`: câmera automática varia plano e ângulo a cada corte.

## mundo
`"mundo": { "objetos": [...], "personagens": [...], "fluxos": [...], "escritas": [...], "luzes": [...] }`
Declarado uma vez, aparece em todas as cenas (continuidade sem repetir). Numa cena, liste o mesmo id só com o que muda
(ex.: `{ "id": "guia", "acoes": [{ "clip": "dig" }] }`). Cena com `"mundo": false` não usa o mundo.

## receitas
Uma linha vira a cena: `"receitas": [{ "receita": "ciclo_agua" }]` (ou `"receita": "nome"`). Parâmetros na mesma chave.
Lista: `npm run catalogo -- lista receitas` · detalhes: `npm run catalogo -- ver <receita>`.
`quem` = id de personagem que já está na cena/mundo; `preset` = personagem novo; `alvo` = id de objeto.
Os ids criados começam com o nome da receita (ex.: `composteira_pilha`), para você mirar câmera/elementos neles.

## objetos
```json
{ "id": "casa", "asset": "casa_simples", "variante": "verde", "params": {}, "pos": [0, 0], "giro": 0, "escala": 1,
  "aparece": 2.1, "entrada": "cai_do_ceu", "some": 5, "saida": "encolhe", "etapa": [[2, 0], [5, 1]], "opacidade": 0.4 }
```
- `pos`: [x, z] no chão ou [x, y, z]. Metros. `giro` 0 olha para +Z (para a câmera padrão).
- `etapa`: progresso 0..1 nos assets com * no catálogo (cresce, enche, abre, decola...). Nos outros, vira "montagem".
- `entrada`: pop (padrão) | cai_do_ceu (quica) | sobe_do_chao | gira | icado. `saida`: encolhe | sobe | afunda | icado. `icado` = peça de obra pendurada no cabo do guindaste (use em vez de deixar a peça voar sozinha). Na V7, `aparece`/`some`/`entrada`/`saida` valem também para personagens.
- `anim`: `{ "pos": [[t,[x,y,z]],...], "giro": [[t,graus]], "gira": 90, "eixo": "y", "escala": [[t,k]], "oscila": { "eixo": "y", "amp": 0.3, "freq": 1 }, "pulsa": 0.05, "balanca": { "amp": 8, "freq": 1 } }`.
- Animais andam sozinhos (patas) quando têm `movimentos`; veículos giram as rodas.

## didaticos
Valem para QUALQUER objeto (campos do objeto):
- `montagem`: [[t,0],[t2,1]] monta peça por peça · `explodir`: [[t,0],[t2,1],[t3,0]] vista explodida.
- `corte`: { "eixo": "z", "de": t, "ate": t2, "corInterna": "#5a3b2a" } abre ao meio com o miolo cheio (cada peça na sua cor; `"tampa": false` deixa oco) · `raiox`: true | [[t,0..1]].
- `"permanece": true` (objeto ou personagem): continua nas cenas seguintes, parado onde terminou, até uma cena com `"mundo": false`. As receitas `cai_do_ceu` e `queda` aceitam `"permanece": true`.
- `cor`: [[t,"#hex"],...] muda a cor · `matiz`: { "cor": "#f00", "chaves": [[t,0],[t2,1]] } tinge.
- `brilho`: [[t,0..1]] (+ `brilhoCor`) acende · `piscar`: 2 (vezes/s) · `contorno`: true | "#cor" destaque.
- `rosto`: true | { "expressao": "feliz|triste|bravo|assustado|nojo|travesso|neutro", "olha": [x,y] } olhinhos e boca.
  `expressoes`: [[t, "triste"], [t2, "feliz"]] troca a expressão no tempo.
- `crescer`: [[t,0],[t2,1]] cresce do chão · `murchar`: [[t,0],[t2,1]] planta amarela e cai.

## movimentos
Objetos e personagens: `"movimentos": [{ "de": 2, "ate": 6, "para": [x, z] }]` (ou `[x, y, z]` para subir/voar).
- Caminho curvo: `{ "de": 2, "ate": 6, "caminho": [[x,z], [x,z], ...] }` (vira na direção da curva).
- `curva`: linear | suave | acelera | freia | quica · `altura`: 1.5 = arco (pulo/voo) · `vira`: false não gira.
- Personagem: `clip` walk (padrão) | run | push | carry | swim | climb; a passada se ajusta sozinha.
- `viraPara`: [{ "em": t, "alvo": "camera" | id | [x,z] | graus }] (o corpo vira).

## personagens
```json
{ "id": "guia", "preset": "mundinho", "pos": [2, 2], "giro": 0, "overrides": { "held": { "R": "lupa" }, "hat": { "type": "palha" } },
  "acoes": [{ "clip": "point", "de": 3, "ate": 5, "params": { "dir": "forwardUp" }, "expressao": "happy" },
            { "clip": "talk", "fala": true, "camada": 1, "mascara": ["head", "face"] }],
  "olhaPara": [{ "em": 3, "alvo": "horta", "ate": 6 }], "segura": [{ "objeto": "caixa", "de": 4, "ate": 7, "mao": "R" }] }
```
- `acoes`: sem `de`/`ate` = a cena inteira. `camada` 1+ sobrepõe só as partes da `mascara` (head, face, arms, armL, armR, legs, torso).
- `fala: true` (com talk): boca no ritmo das palavras, com formato de vogal. O `narrador` faz isso sozinho.
- `olhaPara`: só a cabeça segue o alvo. `segura`: o objeto vai para a mão e anda junto.
- Animações, presets, itens de mão e chapéus: `catalog/RESUMO.md`; detalhes: `npm run catalogo -- ver <nome>`.

- **`"preset": "pessoa"`**: gente comum variada, com `"idade": "crianca|adolescente|adulto|idoso"`, `"genero": "f|m"`, `"profissao": "<preset>"` e `"semente"` (cada id vira uma pessoa diferente).
- Personagens V3 (50): os 34 anteriores + adolescente, adolescente_menina, estudante, enfermeira, enfermeiro, atendente, garcom, carteiro, recepcionista, programadora, veterinaria, faxineiro, vendedor, idoso_bengala, bebe, ciclista.
- Animações V3 (61): + walk_dog (passear com cachorro), jog, walk_slow, stairs, stand_up, open_door, saw, drill, eat, sweep, browse, sit_type, sit_talk, sit_eat, play.

## vida
**V3, ligada por padrão.** O cenário se enche de vida sozinho, sem você descrever cada coisa:
- Na cidade, pedestres andam nas calçadas, atravessam na faixa quando o semáforo fecha e passeiam com cachorro. Carros, ônibus e motos circulam nas faixas, guardam distância e param no vermelho.
- Na fazenda, animais pastam. Também há pássaros em bando e borboletas.
- Nos interiores, a população combina com o lugar: alunos sentados, cientistas, gente no escritório, clientes, garçom, médicos.
- Ninguém passa entre a câmera e quem está explicando, nem pela área da ação. Quem fica perto da câmera vira personagem completo; quem está longe é desenhado de forma leve (LOD).
- Controles (no vídeo ou na cena): `"vida": { "populacao": 0.6, "vegetacao": 0.7, "detalhe": "baixo|medio|alto", "animacao": 1, "distancia": 1 }`. `"vida": false` desliga.
  - `populacao`: 0 a 1,5. `animacao`: velocidade de quem anda. `distancia`: afasta a população da ação.
- Fundos com vida: cidade, fazenda/campo, floresta, selva, parque, praia/litoral, obra e todos os interiores.
- **V5**: rotinas assadas casa → ponto → trabalho nas calçadas; fila na frente de vendedor/atendente/caixa (avança um passo de cada vez); vendedor onde há conversa; crianças brincando em roda perto de flores/bancos; ônibus para no ponto (ciclo de 26 s); pares conversando, bancos e travessia na faixa continuam.
- **V5 reação**: efeito `confete` → a vida aplaude; `explosao`/`tremor` → susto e fuga curta para longe do sujeito (sem entrar no corredor da câmera).
- **V5 ambiente**: folhas ao vento, poças e fumaça (industrial/fábrica), pássaros e borboletas; luzes acendem à noite nos cenários de cidade. Som ambiente por cenário com loops baixinhos (cidade = motor, praia = água, mata/campo = vento; `"vida": false` desliga também o som).
- **LOD em 3 níveis**: completo (perto da câmera ou posto de detalhe, até o limite do `detalhe`), leve (figurante instanciado) e fora (além de 140 m, nem desenha). Tudo é função pura do tempo: mesmo storyboard = mesmo vídeo.

## contexto
**V3.** Para cenas sem `ambiente.fundo`, a engine lê a fala, a `nota` e os textos e escolhe o cenário. Exemplos:
- "uma pessoa caminhando pela cidade" → cidade;
- "agricultor na fazenda" → fazenda;
- "o apartamento" → apartamento mobiliado;
- "planeta Terra no espaço" → espaço;
- "à noite" → horário noite.

Se a cena estiver vazia, ela também põe um protagonista coerente (agricultor cavando, cientista, professora…). O que você escrever à mão sempre vence. `"contexto": false` desliga; `"contexto": "forte"` vale mesmo com fundo global. Em `"contexto"` da cena dá para dar uma dica: `"contexto": "rua movimentada à noite"`.

## v4
**Ligue com `"versao": 4`.** Sem isso, nada muda: projetos antigos saem iguais (conferido por imagem e por expansão do storyboard).
- **Diretor** (tópico diretor): completa objetos citados, gestos, emoção e câmera a partir da fala. `"diretor": false` desliga (no vídeo ou na cena).
- **Detalhe** (tópico detalhe): `"detalhe": 0..1.5` enfeita o entorno sem tapar quem explica (padrão 0,6).
- **Gente**: `"preset": "pessoa"` com `profissao` e `contexto` (tópico pessoas); 77 presets novos (`npm run catalogo -- lista personagens`).
- **Ações**: 94 animações novas e 16 combinações prontas (tópico combinacoes); emoção no corpo (tópico emocao).
- **Cenários novos** (tópico cenarios_v4) e `"ambiente": { "variacao": 0..3 }`.
- **Desempenho** (tópico desempenho): perfis economico/equilibrado/alto/ultra, carregamento sob demanda, lotes, LOD e ajuste automático.
- **Boca**: na V4 a fala usa visemas mais suaves (abre e fecha com a sílaba, fecha nas pausas e não treme em palavras curtas). Projetos 1–3 mantêm a boca antiga.
- Para converter um projeto: ponha `"versao": 4` e rode `npm run video -- projects/<nome> --previa`; confira a folha (o diretor pode ter acrescentado objetos).

## v5
**Ligue com `"versao": 5`** (tudo da V4 continua). Sem isso, nada muda (V1–V4 conferidos por expansão no `npm run check`).
- **Por dentro**: receitas `por_dentro`, `escala`, `comparar`; verbos `dentro`, `rotulos`, `destacar`, `funcionar`, `fluxo_interno`, `camadas` (tópico por_dentro).
- **Diga o padrão, não os elementos**: `gerar` (tópico geradores), `rotulos` em lote (tópico rotulos), `grupos` com uma ação (tópico grupos).
- **Câmera curta**: `"camera": "geral:casas"` · `"medio:guia"` · `"close:guia"` · `"segue:guia"` · `"sobrevoo:bairro"` · `"revela:casa"` · `"entra:motor"`. O alvo pode ser um grupo inteiro ou um membro (`"casas[3]"`). Coordenadas (fixa/travelling) viram opção avançada.
- **Cena sem tempo pega a próxima frase**: não precisa de `"frases": [n]` quando as cenas seguem a narração em ordem; `nota` igual à fala é opcional.
- **Formato compacto**: um item por linha, uma cena por linha. `npm run compactar -- projects/<nome> --v5` converte (grades → `gerar`, etiquetas → `rotulos`, grupo andando junto → `grupos`) e só grava com `--gravar` se o vídeo sair idêntico.
- **Inspetor**: o `npm run video` confere as cenas em 3D e diz "abra só folha-problemas.jpg" ou "0 imagens para abrir" (tópico inspetor).
- **Saída enxuta**: `npm run video -- projects/<nome> --previa` mostra poucas linhas; problema = 1 linha com a correção; o resto vai para `render/relatorio.json` (`--detalhes` mostra tudo).
- **Mais conteúdo**: famílias de objetos (tópico familias), 37 profissões brasileiras (tópico pessoas), animações apontar/mexer/apresentador/corpo (tópico combinacoes), 14 interiores (tópico cenarios_v5), animais em grupo (tópico animais_grupo) e elenco fixo do canal (tópico elenco).
- **Céu e horizonte (evolução 2026-12)**: em cenário aberto, montanhas e colinas ao fundo (silhueta de prédios nos urbanos), céu em 3 tons com brilho em volta do sol (amanhecer e tarde) e nuvens em 2 alturas com a cor do horário. `"ambiente": {"horizonte": false}` desliga o horizonte. As nuvens andam sem salto em todas as versões.
- **Física**: `"fisica": true | "fixo" | {...}` no objeto; cai, quica, rola, tomba, é empurrado e bate, sempre igual em todo render (tópico fisica).
- **Diretor V5**: fala com "por dentro / como funciona / camada / partes" abre o objeto citado (ou o já escrito) com rótulos, destaque, ciclo e fluxo; o cenário pela fala conhece os interiores V5.

## geradores
**V5.** Um item com `"gerar"` vira N objetos ou personagens (no `mundo` ou na cena). Exemplo:
`{"gerar":"grade","nome":"casas","n":68,"linhas":2,"origem":[0,-9],"passo":[5,18],"assets":["casa_simples","sobrado"],"escala":0.5,"virar":"rua"}`
- Formas: `grade` (`linhas`/`colunas`, `passo` [dx,dz], preenche coluna por coluna; `"ordem":"linhas"` troca), `fileira` (`passo`, `zigue` [dx,dz] alterna um lado e outro), `circulo` (`centro`, `raio`, `angulo`), `espalhar` (`area` [x0,z0,x1,z1], `distancia` mínima, `sorteio`), `ao_longo` (`pontos` [[x,z],...]), `pilha` (`pos`, `passo` na altura), `prateleira` (`colunas`, `passo` [dx,dy], `base`).
- `virar`: `"rua"` (grade: cada fileira olha para o meio) · `"centro"`/`"fora"` (círculo) · `"caminho"` (ao_longo) · `"sortear"` (espalhar).
- `assets`/`presets` alternam na ordem; `"variar": {"cor": ["#f00","#0f0"], "aparece": {"de": 10, "passo": 0.2}}` muda um campo por membro (lista em ciclo ou progressão). Qualquer outro campo (`escala`, `params`, `entrada`...) vale para todos.
- Ids: `casas_1`, `casas_2`... (molde: `"ids": "m{n}"`). Pessoas geradas já saem diferentes (semente própria).
- Membros em qualquer lugar (câmera, `ancora`, `oculta`, `id` de ajuste na cena, `grupos`): `"casas"` (todos) · `"casas[3]"` (o 4º, conta do zero) · `"casas[0..9]"` · `"casas[-1]"` · `"casas.primeira"` · `"casas.ultima"`. Ex.: `"objetos": [{"id": "casas[0..2]", "some": "+1"}]`.

## rotulos
**V5.** Etiquetas em lote, na lista `escritas`: `{"rotulos": "casas", "textos": ["Ana", "Bia"]}` — uma placa na frente de cada membro, na ordem.
- `"textos": "arquivo:nomes.txt"` lê um nome por linha de um arquivo da pasta do projeto (lista grande fica fora do JSON) · `"textos": "Casa {n}"` (molde: `{n}` = 1, 2, 3...; `{id}` = id do membro).
- Vários grupos seguidos: `"rotulos": ["tt", "ig"]`. Padrão: `estilo` placa, `face` frente; mude como numa escrita comum (`altura`, `largura`, `de`, `animacao`...). Ids: `tag_<id>` (ou `"ids": "nome_{n}"`).
- Rótulos das PARTES de um objeto (seta até a peça, na palavra falada): `"rotulos": true` no próprio objeto (tópico por_dentro).

## grupos
**V5.** Na cena, `"grupos": [...]` dá UMA ação a um grupo inteiro (gerado com `gerar` ou uma lista de ids):
- Andar junto: `{"grupo": "moradores", "andar": [6, 0], "alternar": true, "ate": "+2.9"}` (`alternar`: um vai, o seguinte volta).
- Ir para: `{"grupo": "moradores", "acao": "ir_para", "alvo": "casas", "formacao": "cada_um_na_sua"}` · formações: `fila`, `roda`, `espalhar` (padrão para um lugar), `cada_um_na_sua` (padrão para um grupo: cada um para na frente do seu). `alvo` pode ser [x, z], um id ou um grupo.
- Ação/emoção: `{"grupo": "torcida", "acao": "cheer", "emocao": "feliz", "atraso": 0.1}` (`atraso` = um depois do outro, em onda).

## familias
**V5.** Variantes por tabela (nome exato: `npm run catalogo -- lista familias <familia>` ou `buscar <palavra>`):
- **casa (48)**: `casa_<estilo>_<cor>` (terrea, varanda, sobrado, laje, garagem, muro × 8 cores).
- **predio (42)**: `predio_<altura>_<cor>` (baixo, medio, alto × 7 cores, com janelas acesas à noite).
- **loja (45)**: `loja_<ramo>` com letreiro (padaria, farmacia, mercadinho, acougue, papelaria…).
- **carro (48)**: `carro_<modelo>_<cor>` (compacto, sedan, suv, picape…; rodas giram ao mover).
- **movel (45)**: `<movel>_<material>` (mesa, cadeira, banco, estante, sofa… × madeira, branco, preto, colorido…).
- **rocha (42)**: `rocha_<forma>_<pedra>` (redonda, alta, chata… × granito, arenito, basalto…).
- **quadrupede (28)**: animais novos (tatu, quati, cutia, paca, gamba, bufalo, bisao, guepardo…; `lista animais`).
Item novo só conta no `node tools/contar.mjs` depois de aprovado em `catalog/aprovacao.json` (`node tools/aprovar.mjs --trabalhadores 1`).

## animais_grupo
**V5.** Bando/rebanho numa linha, na lista `objetos` do mundo ou da cena:
`{"grupo": {"asset": "vaca", "n": 6, "area": [-8, -6, 8, 2], "nome": "rebanho", "pastar": true}}`
- `assets: ["vaca", "boi"]` alterna espécies; sem `area`, usa `pos`/`centro` + `raio`; `distancia` = distância mínima; `sorteio` muda a distribuição (mesma semente = mesmo rebanho).
- Cada animal sai com `fase`, escala e giro próprios (não balançam juntos); `pastar: true` alterna pastar/normal, ou `comportamento: "pastar"|["pastar","descansar"]`.
- O `nome` vira grupo: `"camera": "geral:rebanho"`, membros `rebanho[0]`, `rebanho.ultima` e ação em `grupos` funcionam.
- Atalho na cena/mundo: `"gruposAnimais": [{...}, {...}]` ou `"grupo": {...}` fora de `objetos`.

## elenco
**V5.** Personagens fixos do canal em `config/canal.json` (não precisa repetir no storyboard):
`"elenco": { "principal": "mundinho", "especialista": "cientista", "curiosos": ["aluno", "aluna", "homem", "mulher", "velhinho"] }`
- `principal`: narrador padrão do esboço; se ele estiver no `mundo` e o storyboard não escolher `narrador`, o diretor usa ele; cena vazia ganha o principal (não um ator qualquer).
- `especialista`: entra (uma vez por cena, se houver lugar livre) em fala técnica ou "por dentro", explicando.
- `curiosos`: um por cena de pergunta/curiosidade, alternando a lista, com emoção de curioso.
- No storyboard, `"elenco": {...}` sobrescreve o do canal naquele vídeo. O que já está escrito à mão sempre vence; `"diretor": false` desliga.

## por_dentro
**V5.** Mostrar uma coisa POR DENTRO (como funciona). 40 objetos com partes com nome, ciclo e fluxo: `npm run catalogo -- lista pordentro` (ver as partes: `npm run catalogo -- ver descarga`; imagem: `catalog/galeria/pordentro.jpg`).
- Jeito curto: receita `{"receita": "por_dentro", "asset": "descarga"}` → câmera mergulha, casca vira fantasma, rótulos entram na palavra falada, partes acendem na ordem do roteiro e o ciclo funciona.
- Verbos no objeto (cada um aceita `true`, `{de, ate}` ou chaves `[[t, v]]`): `dentro` (casca fantasma) · `rotulos` (`true`, `["boia","vedante"]` ou `{"boia": "BÓIA"}`) · `destacar` (`"boia"`, `true` = roteiro, `["a","b"]`) · `funcionar` (`true`, `0.5` = velocidade, `0` pausa) · `fluxo_interno` (`true` ou `"agua"`) · `camadas` (descasca: casca, depois estrutura).
- Na cena: `"passos": ["abre", "desce", "enche"]` (lista numerada que entra na palavra). Receitas irmãs: `escala` (mergulho casa → parede → tijolo → grão → molécula), `comparar` (tela dividida errado × certo ou antes × depois).
- Rótulos ficam em colunas nas laterais, entre o topo e a legenda, sem cobrir um ao outro: não posicione à mão. O que for escrito à mão (câmera, chaves) sempre vence.

## inspetor
**V5.** O `npm run video` confere cada cena em 3D (dois instantes por cena) e só manda abrir o que está errado: **abra só `render/folha-problemas.jpg`** (só os quadros suspeitos, com o número da cena). Projeto limpo: "0 imagens para abrir".
- Acusa: principal fora do quadro ou cortado · quem fala de costas/fora do quadro · texto em cima da legenda · objeto flutuando ou atravessando o chão · câmera dentro de objeto · cena parada (nada se mexe; nuvens não contam) · objeto citado na fala que não está na cena (só cena sem objetos, como o diretor).
- Conserta sozinho o mecânico no `storyboard.json` (o anterior fica em `render/storyboard.antes-inspetor.json`): posição 3D → chão `[x, z]`, `giro` de quem fala, texto para cima (`"y": 0.2`), câmera `geral:`/`medio:` no alvo. Câmera `fixa`/`travelling`/`chaves` escrita à mão não é mexida.
- Lista completa com o conserto de cada um: `render/inspecao.json`. Manual: `node tools/render.mjs projects/<nome> --conferir [--corrigir] --trabalhadores 1`.

## diretor
**V4.** Regras locais (sem IA, sem internet), na ordem — e só para o que a cena NÃO definiu:
1. **Objetos citados**: "a semente", "um trator", "o coração" → o objeto entra ao lado do narrador na hora da palavra. Coisas grandes (prédio, navio) ficam por conta do cenário. Máx. 2 por cena.
2. **Gestos pelos verbos**: olhe, mostrar, explicar, pensar, comer, beber, ler, digitar, ligar, foto, comemorar, palmas, tchau, cuidado, pular, dançar, medir, esperar, joinha… viram a ação do narrador (em camada, sem perder a fala).
3. **Emoção**: "parabéns", "cuidado", "nojento", "infelizmente", "ufa", "incrível", "mito", "você sabia"… → rosto + postura (`emocao` parcial, a boca continua falando).
4. **Câmera**: plano pelo tamanho do assunto, o narrador sempre no quadro e de frente; vira para a câmera ~1 s depois de chegar.
5. **Transição**: mesmo fundo → `continua`; fundo novo → `zoom`.
- O validador resume o que o diretor fez (`npm run validar -- projects/<nome> --tudo` lista cena a cena). Desligar: `"diretor": false` no vídeo ou na cena.
- **V5**: "por dentro / como funciona / camada(s) / partes / miolo" na fala → o objeto citado vira a variante com partes (ex.: coração → `coracao_por_dentro`) e abre com `dentro` + `rotulos` + `destacar` + `funcionar` + `fluxo_interno` (com "camada", também `camadas`); objeto com partes já escrito à mão ganha os mesmos verbos. Elenco fixo: tópico elenco.

## detalhe
**V4.** `"detalhe": 0.6` (padrão) no vídeo ou na cena; `0` ou `false` desliga, até `1.5`.
- Por tipo de cenário: cidade (lixeira, hidrante, banco, placas…), rural (feno, lenha, carrinho), floresta (tocos, pedras, formigueiro), praia (conchas, estrela-do-mar), deserto (cactos), obra (cones, tijolos, cimento), interiores (vasos, puff, luminária), fundo do mar (corais).
- Mais vegetação rasteira do bioma (instanciada) e luz de poste à noite nas cidades.
- Regras: nada perto de quem está na cena, nada no corredor câmera → assunto, nada na frente do assunto no quadro; longe da câmera some (LOD).
- Sempre igual para o mesmo storyboard (semente fixa).

## pessoas
**V4.** `{ "id": "p1", "preset": "pessoa", "profissao": "medico", "contexto": "praia", "idade": "idoso", "genero": "f", "estilo": "vivo", "semente": 7, "pos": [2, 1] }`
- Tudo opcional; cada `id`/`semente` vira uma pessoa diferente (400 sorteios → 398 combinações distintas no teste).
- `idade`: bebe, crianca, adolescente, adulto, idoso. `contexto`: casual, praia, frio, escritorio, escola, esporte, festa, viagem.
- `profissao`: medico, enfermeiro, cientista, professor, policial, bombeiro, construtor, engenheiro, agricultor, mecanico, cozinheiro, comerciante, entregador, passageiro, turista, atleta, escritorio, estudante, gari, operario (roupa e acessórios do ofício). Para um personagem pronto de outra profissão (piloto, astronauta, dentista…), use o preset: `npm run catalogo -- lista personagens`.
- **Profissões V5 (37)**: carteiro, motorista_onibus, frentista, feirante, vigilante, agente_transito, salva_vidas, garcom, cabeleireiro, padeiro, caixa, diarista, eletricista, encanador, pintor, jardineiro, veterinario, dentista, farmaceutico, piloto, comissario, motoboy, pescador, socorrista, juiz, advogado, jornalista, fotografo, streamer, programador, artista, musico, bibliotecario, porteiro, sorveteiro, taxista, recepcionista. Uso: `{"preset":"pessoa","profissao":"carteiro"}` ou preset pronto `<profissao>_homem|mulher` (74).
- Peças avulsas em `overrides`: `"top": { "type": "jaleco|terno|moletom|vestido|macacao|uniforme|…" }`, `"calcado": "bota|salto|chinelo|…"`, `"acessorios": ["mochila", "oculos_sol", "cracha", "estetoscopio", …]`, `"hat": { "type": "boina|capacete_moto|tiara|fone|…" }`, `"hair": { "style": "afro|braids|top_knot|dreads|…" }`. Todas: `npm run catalogo -- lista pecas`.

## emocao
**V4.** Na ação: `{ "clip": "talk", "emocao": "confuso" }` → postura do corpo + rosto por cima da ação, sem tirar a boca da fala.
- Sozinha: `{ "emocao": "triste", "de": 2, "ate": 4 }`. `intensidade`: 0..1.5.
- Emoções: feliz, triste, surpreso, medo, confuso, curioso, nojo, raiva, preocupado, concentrado, sono, empolgado, duvida, alivio, desconfiado, timido, entediado, determinado…
- Expressões de rosto novas (`"expressao"`): confuso, curioso, concentrado, duvida, aliviado, desconfiado, timido, entediado, determinado, chocado, envergonhado, maroto, cansado, apaixonado, chorando. Os nomes em substantivo também valem (tristeza, medo, surpresa…).
- `"suavizacao": 0.4` muda o tempo de entrada/saída (padrão: transições suaves automáticas na V4).

## combinacoes
**V4.** Combinações prontas (um clip só, sem duplicar arquivos): andar_celular, andar_conversando, andar_lendo, andar_bebendo, andar_preocupado, correr_comemorando, carregar_falando, empurrar_olhando, passear_cachorro_falando, sentado_celular_rindo, sentado_comendo_conversando, bracos_cruzados_falando, maos_cintura_falando, apontar_falando, agachado_examinando, ouvir_pensando.
- Para montar a sua: duas ações, a de cima com `camada` e `mascara` (tópico personagens). Ex.: andar + `{ "clip": "text", "camada": 1, "mascara": ["arms", "head"] }`.
- **Grupos V5 (67)**: apontar (apontar_frente, apontar_cima, apontar_baixo, apontar_lado, apontar_voce…), mexer em partes (girar_manivela, apertar_botao, puxar_alavanca, abrir_tampa, encaixar_peca…), apresentador (mostrar_pequeno/medio/grande, comparar_maos, enumerar, ta_da…), corpo (espreguicar, bocejar, cocar_cabeca, nao_sei…). Lista: `npm run catalogo -- lista animacoes apontar|mexer|apresentador|corpo`.
- Grupos novos: locomoção (walk_fast, stroll, tiptoe, sneak, march, limp, sprint, walk_happy, walk_sad, push_cart, walk_back), interações (handshake, hug, give, receive, knock, selfie, photo…), profissões (examine, teach, lab_work, repair, chop, flip_pan, plant, lay_brick, scan_items, measure, direct_traffic, mop…), cotidiano (drink, read_book, study, text, watch_tv, kick_ball…). Lista: `npm run catalogo -- lista animacoes <grupo>`.

## cenarios_v4
**V4** (precisam de `"versao": 4`): **bairro**, **centro**, **comunidade**, **rua_comercial**, **escola**, **universidade**, **aeroporto**, **estacao_trem**, **porto**, **plantacao**, **savana**, **floresta_temperada**, **fundo_rio** (mundos vivos com gente, carros e animais) e os interiores **shopping**, **biblioteca**, **estacao_espacial**, **auditorio**.
- industrial, deserto, montanhas, polar e fundo_do_mar ganham versão nova (mais completa) na V4.
- `"ambiente": { "variacao": 0..3 }`: muda cores, disposição e itens do mesmo cenário (mesma variação = mesmo resultado).
- Ver cada um: `npm run catalogo -- ver aeroporto` · imagem: `catalog/galeria/itens/f_<nome>.jpg`.

## cenarios_v5
**V5** (precisam de `"versao": 5`; o validador bloqueia nas versões anteriores): interiores **sala_de_estar**, **consultorio**, **farmacia**, **padaria**, **academia**, **salao_beleza**, **oficina**, **garagem**, **lavanderia**, **quarto_crianca**, **estudio**, **museu**, **cinema**, **loja_roupas**.
- Corte casa de bonecas, com vida automática (gente no lugar certo) e detalhe.
- O cenário pela fala conhece todos: "fui à farmácia" → farmacia, "treino na academia" → academia, "filme no cinema" → cinema (só na V5).
- Ver cada um: `npm run catalogo -- ver farmacia` · imagem: `catalog/galeria/itens/f_<nome>.jpg`.

## desempenho
**V4.** `"desempenho": { "perfil": "economico|equilibrado|alto|ultra|auto" }` no vídeo. Padrão no render: prévia `equilibrado`, final `alto` (o vídeo sai igual em qualquer máquina). No player: `auto` (detecta o aparelho).
| perfil | qualidade | sombras | partículas | vida | detalhe | distância de detalhe |
|---|---|---|---|---|---|---|
| economico | basica | 1024 | 50% | 50% | 40% | 60% |
| equilibrado | media | 1536 | 80% | 80% | 70% | 85% |
| alto | alta | 2048 | 100% | 100% | 100% | 100% |
| ultra | maxima | 4096 suaves | 125% | 115% | 125% | 150% + profundidade de campo |
- Ajustes manuais por cima: `"desempenho": { "perfil": "alto", "particulas": 0.5, "detalhe": 0.8, "vida": 0.7, "sombras": "media", "lotes": true, "sobDemanda": true, "adaptativo": false }`.
- **Sob demanda**: cada cena só é montada quando vai aparecer; as distantes são liberadas (memória estável em vídeos longos).
- **Lotes**: peças paradas viram uma malha só (bem menos chamadas de desenho). Liga sozinho com placa de vídeo; sem placa (nuvem) fica desligado, pois não acelera.
- **V5 (sem mudar a imagem):** objetos iguais (≥ 3 do mesmo asset) viram um desenho só (instanciados; repetidos quase não pesam); peças de cada personagem viram 1 malha por material; placas e textos usam a resolução do tamanho real na tela; oclusão (GTAO) com ruído fixo → duas execuções dão o mesmo vídeo.
- **Orçamento** (V5): o `video` mostra 1 linha `Orçamento <perfil>: pior quadro N desenhos (limite L) · memória JS até M MB (teto T)`. Limites: economico 150 / 300 MB · equilibrado 250 / 400 · alto 400 / 600 · ultra 800 / 900. Passou do limite de desenhos → a linha cita as cenas: menos objetos diferentes/vida ou perfil economico. Passou do teto → a página é reaberta entre pedaços (mesmos quadros); `--teto-mb N` muda o teto.
- **Ajuste automático** (player): se o FPS cai, reduz em ordem: detalhes distantes → partículas → sombras → pós-processamento → resolução 75% → 60%. Volta quando melhora. Painel ⚙ (tecla D) mostra FPS, memória, objetos, personagens e permite fixar o nível.
- Comandos: `npm run render -- projects/<nome> --perfil economico` (conferência rápida) · `npm run desempenho -- projects/<nome> [--celular] [--perfil alto]` (mede FPS, memória, desenhos e tempo de carga).
- Visual extra (custa mais): `"visual": { "profundidade": true }` (desfoque de fundo, já ligado no ultra).

## multidao
`"multidoes": [{ "n": 16, "area": [x0, z0, x1, z1], "acao": "idle|walk|run|cheer|mix|clap", "giro": 0, "presets": [...], "semente": 7 }]`
Pessoas variadas desenhadas juntas (estádio, rua cheia, plateia, sala de aula).

## camera
- **V5**: forma curta em texto, `"camera": "geral:casas"` (tópico v5); alvo pode ser um grupo inteiro.
- `enquadrar` (padrão): `{ "alvo": "id", "plano": "geral|medio|close|detalhe|topo", "angulo": 20, "elevacao": 12, "deriva": -15, "aproxima": 0.85, "fov": 38 }`.
  `angulo` conta da frente do alvo; `deriva` gira durante a cena; `aproxima` < 1 = chega perto.
- `segue`: `{ "tipo": "segue", "alvo": "carro", "angulo": 160, "distancia": 8, "altura": 3, "atraso": 0.4 }` persegue quem anda. Sem `distancia`, ela se afasta o suficiente para o alvo caber no quadro vertical.
- `drone`: `{ "tipo": "drone", "alvo": "x", "raio": 28, "altura": 22, "graus": 70 }` sobrevoo.
- `revela`: `{ "tipo": "revela", "alvo": "x" }` grua: começa baixo e perto, sobe revelando.
- `chaves`: `{ "tipo": "chaves", "chaves": [{ "t": 0, "pos": [x,y,z], "olha": "id" }, { "t": 3, "pos": [...] }] }`.
- `fixa`: `{ "tipo": "fixa", "pos": [x,y,z], "olha": "id" | [x,y,z] }` · `travelling`: `{ "de": {pos, olha}, "para": {pos, olha} }`.
- Extras: `"balanco": 0.6` (câmera na mão). Se algo grande ficar entre o alvo e a câmera, ela se aproxima sozinha (desligue com `"antiParede": false`).

## transicoes
`"transicao"` na cena: corte (padrão) | flash | fade | continua (desliza da câmera anterior) | circulo (íris) | deslize (chicote) | zoom | giro | desfoque.

## fluxos
Partículas que mostram o processo: `{ "material": "agua", "origem": [x,y,z] | { "ancora": "id", "desloca": [dx,dy,dz] }, "destino": ..., "taxa": 30, "de": t, "ate": t2 }`.
- `caminho`: [[x,y,z],...] percorre um cano/fio/veia (use com asset `tubo` transparente).
- Chuva/folhas/confete/dinheiro/pétalas: `"area": [x0, z0, x1, z1], "altura": 8` (caem sobre a região).
- Opções: `tamanho`, `dispersao`, `espalha`, `vida`, `arco`, `subida`, `vento`, `raio` (orbita), `alcance` (anéis), `deitado`.
- Materiais: pedra, brita, areia, terra, concreto, asfalto, agua, fumaca, vapor, poeira, ar, bolha, neve, eletricidade, luz,
  fagulha, fogo, folhas, petalas, confete, chuva, estrelas, dinheiro, coracoes, celulas, oxigenio, co2, moleculas, calor, som, sinal, dados, cheiro.

## rastros
`{ "seguir": "pav", "largura": 3.2, "altura": 0.07, "cor": "#222", "recuo": 2.6, "de": t, "ate": t2 }`: faixa que cresce atrás de quem se move (asfalto novo, trilha molhada, risco de tinta).

## escritas
Texto escrito NO cenário 3D (parede, placa, lousa, chão, tela), aceita acentos:
`{ "texto": "PERIGO", "ancora": "casa", "face": "frente|tras|esquerda|direita|topo", "altura": 2, "desloca": [dx, dy], "estilo": "pintura", "animacao": "escrevendo", "de": t, "ate": t2, "largura": 3, "cor": "#hex" }`
Sem ancora: `"pos": [x,y,z], "giro": graus, "deitado": true` (no chão).
Estilos: pintura, grafite, giz, placa, neon, letreiro, chao, tela. Animações: aparece, escrevendo, pintando, pisca.

## luzes
`{ "tipo": "ponto|holofote", "pos": [x,y,z] | "ancora": "id", "cor": "#ffcc66", "intensidade": 3 | [[t,0],[t2,3]], "pisca": 2, "alvo": "id" }`. Bom à noite.

## textos
`{ "texto": "3 DIAS", "estilo": "tempo", "de": t, "ate": t2, "animacao": "pop|palavras|maquina|quica|desliza", "cor": "#hex", "y": 0.12 }`
Estilos: titulo (gancho), destaque (amarelo), pergunta (painel final), rodape, tempo (relógio), erro (vermelho), acerto (verde), dado (laranja).
Use pouco: a legenda já mostra a fala. Texto ACRESCENTA (número, rótulo, provocação), até ~30 caracteres.
Dois textos de cima ao mesmo tempo (sem `y`) se empilham sozinhos, na ordem em que entram.

## elementos
Sempre fora do rosto e da legenda (faixa 62–74%). Posição: `"pos": [x, y]` (0..1 da tela) ou `"ancora": "id"` (+ `alturaRel`, `dx`, `dy`).
- `seta` { direcao: direita|esquerda|cima|baixo|horizontal|vertical, cor, pulsa } · `icone` { icone } (npm run ajuda -- icones)
- `etiqueta` { texto, ponto: cor, "linha": true (linha-guia até o objeto) } · `balao` { texto, ancora, estilo: fala|pensamento|grito }
- `contador` { valorDe, valorAte, unidade, prefixo, casas, abreviar, rotulo, duracao } · `grafico` { forma: barras|pizza|linha, dados: [{rotulo, valor, cor}], titulo }
- `lista` { titulo, itens: [...], marca: numero|check, revela: [tempos] } · `cota` { a, b, texto: "10 m" } · `seta_curva` { a, b, cor, texto }
  (a/b: [x,y,z] ou { ancora, desloca }).

## icones
x, v, alerta, interrogacao, exclamacao, coracao, estrela, lampada, relogio, dinheiro, fogo, proibido, raio, gota, floco, sol, lua,
nuvem, chuva, folha, planta, terra, atomo, olho, ima, bateria, wifi, celular, casa, carro, joinha, lixo, reciclagem, quente, frio,
cadeado, lupa, engrenagem, foguete, musica, nojo, feliz, triste, bacteria.

## efeitos
`{ "tipo": "...", "de": t, "ate": t2 }`:
- pretoebranco { zoom } (momento ruim) · zoom { para } · tremor { intensidade } · holofote { ancora, raio } (escurece o resto)
- camera_lenta { velocidade: 0.35 } · acelerado { velocidade: 3 } · congelar (freeze + clarão)
- rebobinar { de, ate, velocidade: 3 } (V6: o erro volta no tempo em preto e branco, com listras de fita e ◀◀; depois do `ate` a cena segue do ponto rebobinado, para a nova tentativa). Sem `ate`, vai até o fim da cena.
- explosao { em, ancora | pos, texto: "POW!" } · confete (comemoração)
- lupa { camera: { alvo, plano: "close" }, pos: [0.68,0.34], tamanho, rotulo } · janela { camera, rotulo: "RAIZ", pos } (quadro com moldura). Sem `pos`, escolhem sozinhas um lugar que não cobre o rosto de ninguém.
- tela_dividida { a: { camera }, b: { camera }, rotuloA, rotuloB } (antes × depois)

## ambiente
`"ambiente": { "fundo": "campo", "chao": "grama", "horario": "dia", "clima": "limpo", "sol": true, "nuvens": true, "decoracao": true }` (no vídeo ou na cena).
- Fundos: campo, cidade, floresta, deserto, litoral, praia, parque, obra, industrial, interior, apartamento, montanhas, polar, fazenda, selva, fundo_do_mar, espaco, lua, sala_de_aula, cozinha, banheiro, quarto, laboratorio, escritorio, recepcao, hospital, supermercado, restaurante, fabrica.
- **V4** (com `"versao": 4`): bairro, centro, comunidade, rua_comercial, escola, universidade, aeroporto, estacao_trem, porto, plantacao, savana, floresta_temperada, fundo_rio, shopping, biblioteca, estacao_espacial, auditorio; `"variacao": 0..3` (tópico cenarios_v4).
- Mundos vivos (V3): **cidade**, **fazenda/campo**, **floresta/selva**, **parque**, **praia** e **obra** são cenários em escala real, montados em volta da ação:
  - **cidade:** ruas com faixas, calçadas, faixa de pedestres, semáforos que funcionam, prédios com janelas que acendem à noite, árvores, postes, bancos, ponto de ônibus;
  - **fazenda:** estrada de terra, cercas, celeiro, casa, silo, cata-vento, plantações, lago;
  - **espaço:** estrelas em 3 profundidades, nebulosas, galáxias, planetas ao fundo, cinturão de asteroides, cometa, satélite, estação espacial e poeira.
- Cômodos (interior, sala_de_aula, cozinha, banheiro, quarto, laboratorio): ~11 × 10 m, já mobiliados, com o centro livre para a ação. A parede entre a câmera e o centro some sozinha (casa de bonecas). `espaco` não tem chão (estrelas em volta); para pisar, use `lua`.
- Chão: grama, terra, areia, concreto, asfalto, madeira, piso, neve, azulejo, carpete, lua, fundo_mar, plantacao.
- Horário: dia, tarde, amanhecer, nublado, noite (lua, estrelas, janelas acesas). Clima: limpo, chuva, neve, neblina, tempestade, vento.
- **Dia e noite que mudam durante a cena:** `"horario": [["inicio", "tarde"], ["+3", "noite"]]` ou `["amanhecer", "dia"]` (espalhados pela cena). Céu, sol, luz, neblina, postes, janelas e estrelas acompanham. `"ciclo": true` no ambiente do vídeo faz amanhecer → dia → tarde → noite ao longo do vídeo todo.

## som
Gerado pela engine, sem direitos autorais, mixado sozinho (música abaixa quando a voz fala; volume final -14 LUFS).
- `"musica": "alegre" | { "estilo": "alegre|curiosidade|epico|calmo|tenso|infantil|lofi|aventura|tecnologia|acustico|misterio", "volume": 0.28, "bpm": 110, "semente": 3 } | false`
- `"sons": { "auto": true, "volume": 1 } | false`. Automáticos: transição → whoosh, objeto aparece → aparece, some → desaparece, crescer → crescimento,
  cai_do_ceu → boing, ícone x → buzz, v → acerto, texto erro → erro, acerto → acerto, destaque/dado → destaque, pergunta → atencao,
  lupa/janela → descoberta, confete → aplausos + conclusao, tremor → impacto, máquinas → motor, água, fogo, chuva, martelo, passos...
  Cada efeito tem 3 variações (a engine alterna sozinha) e fica mais baixo durante a fala. Ouça todos em `catalog/sons/index.html`.
- Manual na cena: `"sons": [{ "som": "sino", "em": "+1.5", "volume": 0.6 }]` (loops aceitam `ate`).
- Sons: erro, acerto, descoberta, atencao, destaque, conclusao, aparece, desaparece, crescimento, movimento, whoosh, whoosh_curto, pop, clique,
  tique, ding, notificacao, brilho, boing, surpresa, risada, bolha, sino, dinheiro, camera, impacto, boom, explosao, martelo, passo, digitacao,
  motor, agua, chuva, vento, fogo, aplausos, zumbido, relogio. Nomes antigos continuam valendo (falha = erro, sucesso = acerto, buzz = "não").

## creditos
Lê `config/canal.json` ("nome" e/ou "handle"): marca d'água discreta + cartão final animado "Seguir @canal".
No storyboard: `"creditos": { "handle": "@MundoModeladoofc", "marca": true, "cartaoFinal": true, "opacidade": 0.38 }` ou `false`.

## legendas
`"legendas": { "estilo": "classico|caixa|karaoke|pulo", "palavrasPorBloco": 1, "corDestaque": "#ffd60a", "posicaoY": 0.68, "destaques": true, "chaves": { "nitrogênio": "#ffd60a" } }`
`destaques` pinta números sozinho; `chaves` pinta palavras escolhidas.

## comandos
```
npm run novo -- "Título"                     cria projects/<nome>/
npm run voz -- gerar projects/<nome>         narração + palavras.json + frases.json
npm run esboco -- projects/<nome> [--estrutura tentativa_e_erro]   storyboard com uma cena por frase
npm run validar -- projects/<nome> --corrigir   erros + consertos automáticos (saída curta)
npm run render -- projects/<nome> --folha    UMA imagem com todas as cenas (confira antes do vídeo)
npm run render -- projects/<nome> --conferir  aponta quadros suspeitos (tela cinza/escura, texto fora)
npm run video -- projects/<nome> [--previa]  faz tudo: valida, confere, renderiza, capa, legendas.srt
npm run video -- projects/<nome> --motor rust [--previa] --trabalhadores 1  mesmo comando pelo motor Rust, sem Chrome (opcional; sem a opção o padrão é JS/Chrome; inspetor/folha pulados e declarados — docs/ATIVACAO-RUST.md)
npm run catalogo -- buscar <palavra> | ver <nome> | lista <categoria>
npm run ajuda -- <tópico>                    este arquivo, só o tópico
npm run galeria                              imagens do catálogo em catalog/galeria/
```
Render guarda pedaços em `render/cache/`: mudou uma cena, só ela é refeita.

## processos
Tudo que a narração diz ACONTECE na tela. Cada cena com 2+ tipos de animação: movimento, fluxo, transformação (etapa, montagem,
crescer, cor...), máquina (assets ~) e ação de personagem. Câmera e fala não contam.
| Quero mostrar | Use |
|---|---|
| matéria caindo/fluindo | fluxos (pedra, areia, agua...) origem → destino |
| algo dentro de cano/fio/veia | tubo/vaso_sanguineo transparente + fluxo com "caminho" |
| construir/montar | receita construir, "montagem", etapa |
| ver por dentro | corte, raiox, opacidade, explodir, casa_corte, celula, corpo_humano |
| crescer/encher | etapa (horta, plantacao, tanque, bequer, termometro), crescer |
| erro × acerto | receitas erro / acerto, comparacao, tela_dividida |
| passar o tempo | receita tempo_passa, relogio_parede (acelera) |
| um dado | contador, grafico, etiqueta com linha |
| algo pequeno/invisível | lupa, janela, escala grande, rosto (micróbios com olhinhos) |
| energia/sinal/calor/cheiro | fluxos eletricidade, sinal, calor, som, cheiro |
Sem asset pronto: componha com `forma` (caixa, cilindro, esfera, cone, toro, capsula), `tubo`, fluxos e anim. Nunca escreva código.

## tentativa_e_erro
Estrutura "erros até a perfeição" (prende muito): o espectador ("você") TENTA, ERRA, VÊ A CONSEQUÊNCIA, entende o PORQUÊ, tenta de novo...
1. Gancho: a tentativa errada que muita gente faz ("você joga esterco fresquinho direto na horta").
2. Consequência visível: tempo_passa ("3 DIAS"), murchar, cheiro, vizinho reclamando, janela mostrando a raiz. Receita `erro`.
3. Por quê: o mecanismo (lupa nos micróbios, NPK com etiquetas, comparação pequeno × grande).
4. Segunda tentativa → erro de novo ("QUEIMOU DE NOVO"): reforça o problema.
5. Jeito certo, passo a passo (montagem em camadas, termômetro 60 °C, revirar "1× POR SEMANA").
6. Resultado + curiosidade surpreendente + `parabens` + pergunta fácil de comentar + cartão "Seguir".
Use `"estrutura": "tentativa_e_erro"` para o validador conferir (erro antes, acerto depois, pergunta no fim).

## estrategias
Veja `docs/estrategias.md` (o que aprendemos dos vídeos de referência: mundo contínuo, objetos com personalidade, cores com significado...).
