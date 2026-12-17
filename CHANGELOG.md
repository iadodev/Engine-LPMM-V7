# Changelog

## 7.4.0 · 16/12/2026

- Celular, bagagem e interiores detalhados em projetos V7. Telas com dez aplicativos fictícios e galeria de comparação em verificacao/v74.
- Enquadramento e inspeção no Rust, close a partir de 15 mm, objetos por contorno e orçamento de malha. Perfis de qualidade no Rust.
- Vídeos de vitrine recebem revisão direta. Quando a produção pede críticos, o kit orienta usar o menor modelo com visão, com esforço baixo.
- Dez itens de mão revistos. A opção primeiroPlano acrescenta detalhes à geladeira, ao fogão, às casas e ao sedã e hatch. Com chuva, os limpadores se movem.
- Ajustes de encaixe do sofá e do tampo, vitrines leves, gestos de toque no celular, estados programados de tela e bateria coerente.
- A mala recebe roupas e elásticos por etapa. A câmera tolera amostras incompletas. A opção audio false impede a entrada automática de voz na V7.
- Efeitos por posição e material, mixagem em duas passagens e planejamento pelo ritmo medido do canal.
- Sombras de contato com reconstrução em resolução cheia na qualidade máxima V7. Consulte RELATORIO_V74.md para medições e limites.
- Acessório novo `colete_salva_vidas` (de avião): murcho por padrão, cheio com `{"tipo": "colete_salva_vidas", "inflado": true}`. Teste: `tests/v7/colete.mjs`.
- `tools/pecas.mjs`: ajudantes de modelagem usados pelos projetos que criam objetos de biblioteca.
- Motor Rust: posição relativa à câmera no vértice e nas faces planas. Cenário longe da origem (x = 3000) saía com peças remendadas e listras nos braços. Teste: `profundidade_longe_da_origem` (`cargo test`).
- Motor Rust, qualidade final da V7: o sombreamento de contato some entre 30 e 70 m. Com a câmera a partir de 15 mm, ele virava ruído e escurecia o mar e a mata ao longe. A prévia não usa esse efeito, então o defeito só aparecia no HD.
- `montagem`: a última peça agora pousa no lugar (ficava no ar). Legenda: o artigo "um/uma" não é mais pintado como número. Teste: `tests/v7/montagem_legenda.mjs`.

### Alterações anteriores ainda sem seção própria
- `/criar-video` sem nada abre um formulário: tema, tempo (60 s a 3 min), voz e nível de detalhe (simples 0.8, caprichado 1.2, máximo 1.5).
- Skill `criar-video` (`.claude/skills/criar-video`): o Opus 5.5 no esforço extra faz o vídeo sozinho, 3 críticos Haiku no médio
  (`.claude/agents/critico-video.md`: defeitos, história, retenção) batem na prévia, o Opus corrige, e só o vídeo aprovado vai para HD (até 3 rodadas).
- `npm run tiras -- projects/<nome> [--final]`: quadros do vídeo com o tempo escrito, em `render/tiras/`.
- Prévia em 480p (480×854; antes 540×960) nos dois motores.
- Ícones, setas e contornos no motor Rust: a ponta do traço saía quase 3× mais grossa, a ponta redonda virava para dentro,
  o contorno fechado tinha uma fresta e o estilo do `<g>` do SVG era ignorado (`tools/canvas2d.mjs`, `tools/camada2d.mjs`).
  O X e o ✓ eram os piores; os 43 ícones agora saem como no navegador.
- V7: personagem obedece `aparece`/`some`/`entrada`/`saida` (antes eram ignorados em silêncio). V1–V6 não mudam.
- Entrada e saída `icado`: a peça desce ou sobe pendurada no cabo do guindaste, desenhado sozinho.
- Validador (V7): aviso de continuidade, com os cortes em que um objeto some ou muda de lugar sem motivo.
- Teste novo: `tests/v7/continuidade.mjs`.
- Carros da família `carro_<tipo>_<cor>`: o para-brisa e o vidro de trás ficavam escondidos dentro da cabine; agora aparecem
  (vale em todas as versões, é correção de defeito). Teste: `tests/v7/carro_vidros.mjs`.
- V7: etiqueta, balão, fluxo e câmera presos num objeto que anda por `anim.pos` agora vão junto (antes ficavam no lugar
  de partida), e etiqueta/balão não é mais cortado pela lateral da tela. Teste: `tests/v7/ancora_anim.mjs`.
- Motor Rust (V7): horário dinâmico (`"horario"` em lista, `"ciclo"`) agora muda ao longo da cena como no player: céu, luzes, névoa,
  estrelas, exposição e cor do chão por quadro (`engine/horario.js`, usado pelos dois motores). Antes ficava no primeiro horário.
  Cena fixa depois de uma que anoitece não herda a noite. V1–V6 seguem com o primeiro horário no Rust.
- Motor Rust (V7): brilho (bloom) com profundidade de campo sai na cor da luz; antes somava só o vermelho e ficava cinza.
- Motor JS: vídeo V7 com o mesmo objeto em duas cenas parava com erro; as malhas fundidas agora continuam legíveis (`engine/lotes.js`).
  Teste: `tests/v7/horario_lotes.mjs`.

## 7.3.0 — 2026-12-16 (V7.3)

Tudo só com `"versao": 7`; V1–V6 renderizam igual.

- Assentos sem erro (`engine/assentos.js`): todo lugar de sentar (45 objetos do catálogo, veículos, móveis das casas V7.2, cadeiras
  do shopping) tem pontos de assento em `userData.assentos`. Senta em qualquer objeto com `"assento": {"objeto": "<id>", "n": 0}`;
  `"em": "+1.5"` anda até o assento e senta; clipe `sit` perto de um assento livre encaixa nele. Bacia no assento, pés no chão,
  sem perna atravessando, duas pessoas nunca no mesmo lugar. Clipe de pé (`idle`) de quem está sentado vira a versão sentada.
- Ônibus com `cobrador: true` e `motorista: true` (sentam sozinhos); `{"veiculo": "onibus", "lugar": "cobrador"}`.
- Validador recusa assento em objeto que não é de sentar, assento inexistente ou ocupado; o inspetor avisa quem está sentado fora
  do assento ou com a perna dentro dele.
- Fundo `shopping` (`engine/shopping.js`): 3 andares em volta de um átrio com claraboia, escadas rolantes e elevador panorâmico,
  42 lojas com vitrine e estoque, loja de departamentos BRASILEIRANAS, supermercado, praça de alimentação com 10 balcões e 60
  mesas, cinema com saguão, bombonière e sala com poltronas em degraus; 620 lugares de sentar e ~420 pessoas. 17 a 61 desenhos.
  V1–V6 continuam com o shopping antigo.
- Otimização com saída idêntica (mesmos bytes no pacote, mesmos pixels): exportação 23 a 33% mais rápida em cenas V7
  (cache do desempate, compressão em outra thread, parte seguinte calculada enquanto a anterior é gravada), bokeh do Rust ~35%
  mais barato no ultra. `tools/medir-tempo.mjs` mede cada etapa. Nomes das malhas da `cidade_real` agora são estáveis.
- Testes novos em `tests/v7/`: assentos72, shopping72, otimiza72.

## 7.2.0 — 2026-12-15 (V7.2)

Tudo só com `"versao": 7`; V1–V6 renderizam igual.

- Veículos refeitos por dentro (`assets/scenery/v72_veiculos.js`): vidro transparente, retrovisores, bancos de verdade, painel e
  volante; personagem senta com `"assento": "carro"` ou `{"veiculo": "onibus", "n": 3}`. Ônibus urbano com bancos em pares,
  corredor, balaústres, catraca com cobrador, cabine do motorista, portas com degraus e letreiro; piso fechado em todo veículo.
- Vidro e reflexos no Rust (material `vidro`, reflexos no chão e no vidro): o mais perto de ray tracing sem placa de vídeo.
- Sem mato dentro de veículos, casas e plataformas (`engine/vegetacao_v72.js`).
- Personagem não atravessa mesas, móveis e gente (`engine/caminhos.js`): o caminho contorna, quem para dentro de um móvel para na
  frente dele, e entra na casa pelo vão da porta.
- Casas e prédios por dentro (`assets/scenery/v72_casas.js`): paredes com espessura, janelas de vidro, cômodos mobiliados, escada,
  apartamentos acesos à noite; porta abre sozinha quando alguém anda para dentro; câmera `"tipo": "janela"` entra pela janela.
- Geladeira, freezer, fogão, forno, micro-ondas, máquina de lavar, guarda-roupa, armário, cômoda, estante, caixa de papelão e baú
  ocos e com o que tem dentro (`assets/scenery/v72_objetos.js`); abrem com `etapa`. partir_ao_meio e lascar mostram o interior
  (tampa só na espessura da parede).
- Fundo `cidade_real` (`engine/cidade_real.js`): ruas contínuas até o horizonte, postes com fios, semáforo, faixas, bar, mercado,
  padaria, farmácia, quadra, praça, ponto de ônibus, trânsito, gente e montanhas. cidade, centro, bairro e rua_comercial usam as
  mesmas ruas na V7.
- Fundo `favela` (`engine/favela.js`; `comunidade` vira favela na V7): morro com casas de tijolo, lajes, caixas d'água, becos,
  escadarias, fios, casas por dentro perto da câmera e moradores na janela, no varal, na escada e soltando pipa.
- 20 animais refeitos (`assets/scenery/v72_animais.js`): rosto, pelagens (`pelagem`), andar com as patas certas, pastar, deitar,
  sentar, bicar e nadar (`comportamento`); 1 desenho por animal (antes 7 a 28) e versão leve de longe.
- Objetos sem erro: auditoria de todos (`tools/auditar-objetos.mjs`), peças viradas do avesso corrigidas, faces piscando resolvidas
  sozinhas (`assets/scenery/desempate72.js`), peças soltas presas.
- Testes novos em `tests/v7/`: veiculos72, vidro72, colisao72, casas72, objetos72, cidade72, favela72, animais72, auditoria72.

## 7.1.0 — 2026-12-13 (V7.1)

- Cenários se enchem com os objetos novos da biblioteca (mercado, hospital, garagem, praia, campo e outros), no quadro e longe da frente da câmera; casa nova ao fundo em campo, praia, obra e bairro.
- Os 6 cômodos novos ganharam a mobília que identifica cada um (ateliê com máquinas de costura e manequins, vestiário com armários e chuveiros, servidores com racks, cabos e ar de precisão…).
- partir_ao_meio e lascar fecham o corte com miolo sólido (tampas que acompanham cada pedaço); quebrar continua igual.
- Demo novidades-v71b: vídeo das novidades refeito com câmera em movimento e perfil ultra.
Tudo só com `"versao": 7`; V1–V6 renderizam igual (hash dos pacotes conferido).
- Marcas em PNG coloridas (`tools/gerar-marcas.mjs` gera `assets/texturas/marcas/<familia>_1..4.png`, 512 px, determinístico):
  `queimado`, `ferrugem`, `mofo`, `mancha_agua`, `sujeira`. No objeto: `"marca": [{"imagem", "lado", "ponto", "tamanho", "giro",
  "opacidade", "estagio", "de", "ate"}]`; sem `de`/`ate` a marca fica parada (último estágio ou `estagio` 1–4). Faces quase de lado
  para o projetor ficam fora da marca (sem riscos esticados). Objeto com marca não entra em lote fundido.
- `"deformar"` ganha `achatar` (`altura`, `alargar`; com `em` é uma pancada de 0,18 s com quique), `murchar` (`quanto`),
  `partir_ao_meio` (`em`, `eixo` x/z, `graus`, `posicao`, `abertura`) e `lascar` (`em`, `lado`, `canto`, `lateral`, `tamanho`).
  Validador confere tipos e faixas; `TIPOS_DEFORMAR` e `QUEBRAS_V7` exportados por `engine/deformar.js`.
- Biblioteca: 45 objetos novos (41 de festa, hospital, mercado e quintal, mais `casa_palafita`, `casa_tabuas`, `predinho`,
  `casa_em_obra`): 99 no total.
- Cômodos (`COMODOS_V71` em `engine/interiores_v7.js`): `cozinha_restaurante`, `loja_eletronicos`, `sala_de_reuniao`, `vestiario`,
  `sala_de_servidores`, `atelie_costura`. Lustres da `sala_de_jantar` e da `sala_de_jogos` presos no teto.
- Animações (`SITUACOES_V71_CLIPS` em `assets/animations/clips_v7.js`): lavar_louca, trocar_lampada, apertar_cano, assoprar_velas,
  abrir_presente, cochilar_sofa, procurar_chaves, passar_roupa, pendurar_roupa, esfregar_maos_frio (249 animações no total).
- Inspetor: problema `fundo_vazio` (`medirFundoV7`/`avisoFundoV7` em `engine/inspetor.js`); o exportador grava
  `<pacote>.fundo-v7.json` ao lado do pacote (o pacote não muda) e `tools/folha-rust.mjs` marca a cena na folha. `--corrigir` ignora.
- Otimização da casa por dentro: assets animados declaram `g.userData.mexem` (as partes que mexem) e o resto funde em lote
  (`fundirComPartesMoveis` em `engine/lotes.js`). Desenhos de objetos animados −53%; cozinha 78 → 65; apartamento 112 → 83.
  **Asset animado novo precisa de `mexem`**, senão continua sem fundir.
- Rust: descompressão nova (`rust/src/inflate.rs`, leitor de 64 bits e tabela de 10 bits) e sha256 das seções em paralelo
  (`rust/src/pacote.rs`); `conferir` mostra o sha256 de cada seção. Pacote abre ~3× mais rápido, mesmos bytes; 48 testes passam.
- Demo `projects/demo-v71`; testes novos em `tests/v7/` (deformar71, biblioteca71, comodos71, animacoes71, cenario_vazio,
  otimizacao71, rust71); ajuda com os nomes novos. Relatório: `RELATORIO_V71.md`.

## 7.0.0 — 2026-12-11 (V7)

### Rodada 8 — mais objetos, cômodos, animações e deformações
- Biblioteca (`assets/biblioteca/*.json`, usados pelo nome no storyboard) com 54 objetos: 43 novos de cozinha, banheiro,
  sala, escritório/escola, oficina, jardim/rua/praia e móveis dos cômodos novos, mais 4 casas (`casa_sobrado`, `casa_vila`,
  `kitnet`, `casas_geminadas`, categoria casas); muitos com `"variante"` de cor e partes nomeadas animáveis
  (`node tools/biblioteca.mjs lista`).
- 6 cômodos novos, só com `"versao": 7` (`engine/interiores_v7.js`; o validador recusa versão menor): `sala_de_jantar`,
  `home_office`, `consultorio_dentista`, `sala_de_jogos`, `quarto_casal`, `mercadinho`.
- 10 animações do mascote no grupo `situacoes` (`assets/animations/clips_v7.js`): desentupir, tampar_nariz, espiar_dentro,
  carregar_balde, segurar_vazamento, tropecar, pular_susto, escovar_dentes, tacada_sinuca, jogar_fliperama.
- `"deformar"` ganha `derreter` (topo desce, base escorre; `quanto`, `espalhar`), `inflar` (`fator`, `arredondar`; base no
  chão), `amassar` (`forca`) e `entortar` (`graus`, `lado`; negativo dobra para o outro lado); validador confere os parâmetros.
- Detalhamento automático V7: nada em cima dos móveis do cômodo, objetos altos encostados na parede virados para dentro,
  cômodos e cenários abertos (praia, campo/rural, cidade, obra) com objetos da biblioteca. V6 não muda.
- Otimização: objetos da biblioteca montados com menos malhas (geometria compartilhada e peças fundidas por material):
  os 54 objetos passam de 448 para 321 malhas (−28%) e de 89.542 para 75.142 triângulos (−16%), com o mesmo tamanho e as
  mesmas partes nomeadas. Objeto com `montagem`/`explodir`/`etapa` é montado peça a peça (`"pecasSeparadas": true`).
  A caixa (`sceneryBox`) de objeto da biblioteca é medida pelos vértices: telhado em losango não infla mais o enquadramento.
- Correções do teste no Windows: `npm run testes` pula projeto privado ausente (`projects/dia-e-noite`) com aviso;
  teste de tempo da física (V6) mede mais rodadas e aceita até 1,8× (teto de 400 ms mantido); inspetor não acusa mais
  `titulo_arco` de flutuar (marca `noAr` no asset, ou `"noAr": true` no objeto); `package-lock.json` com o nome e a versão certos.
- Demo `projects/demo-v7-rodada8` (casas, sala de jogos, consultório, derreter, inflar, amassar, entortar).
- Ajuda `npm run ajuda -- v7` (e `derreter`, `entortar`, `sinuca`, `mercadinho`, `comodos`...); RESUMO lista os cenários V7.

### Novos recursos (só com `"versao": 7`; V1–V6 continuam iguais)
- Assets `agua_subindo` (variantes enchente/aquario/tanque), `vidro_trincado` (janela/vitrine), `choque_eletrico` (amarelo/fraco)
  e `titulo_arco` (verde/vermelho/reto): animados pela `etapa`, função pura do tempo, poucos desenhos (instanciados ou fundidos).
- Raios de sol à tarde mais fortes e dourados (JS e Rust, via exportador).
- Arquibancada no perfil `economico`: metade dos torcedores e metade da taxa de atualização da torcida.
- Esboço cria V7 por padrão (`--v6` volta); validador aceita `"versao"` de 1 a 7; ajuda `npm run ajuda -- v7`.

### Estilo dos shorts explicativos (só com `"versao": 7`)
- Câmera: em plano médio/close o personagem fica maior no 9:16; objetos e grupos são medidos pela caixa projetada;
  o diretor monta câmera objeto + narrador em plano médio com `anguloAuto` (melhor ângulo sem pular durante a cena).
- Diretor põe o objeto no lugar real (água pequena → banheiro; choque e vidro trincado → sala de estar); `"lugar": false` desliga.
- Reações do personagem (`engine/reacoes.js`, clips em `assets/animations/clips_v7.js`): choque, afundar, cair, lancado,
  soterrado, escorregar (+ tonto depois), com partículas presas no personagem, tremor e som.
- `engine/estilo_v7.js`: elementos `forca` (seta na cor da força + pílula) e `rotulo`, painel `"comente"`, chaves da legenda
  pelo sentido da fala (também sem voz, pelo texto das frases).
- Esboço `--estrutura corrente_de_erros` e `--comente`; seção "Corrente de erros" em docs/roteiro-viral.md.
- Validador aceita o título em arco como gancho e o painel COMENTE como chamada final.
- Água sem tamanho (ou variante `comodo`) enche o cômodo inteiro até o teto; câmera abaixo do nível fica submersa
  (`engine/submerso.js`, névoa e fundo na cor da água, igual no JS e no Rust); reação `nadar`; tomada, interruptor e
  quadros soltos no cômodo vão para a parede. Autoteste `tests/v7/agua_comodo.mjs`.
- Fluxo que corre num cano fica dentro do cano: gotas e dispersão limitadas ao raio do tubo/veia, tubo opaco vira corte
  transparente, `"dentro": "id"` usa os pontos do cano (`engine/fluxo_cano.js`); vale também para as receitas
  agua_no_cano, tanque_enchendo, coracao_batendo e vento_energia. Autoteste `tests/v7/fluxo_cano.mjs`.
- Enchente mais opaca e brilhante (não parece mais chão de terra). Autoteste `tests/v7/estilo.mjs`.
- `"deformar"` em qualquer objeto (`engine/deformar.js`): `torcer` (espiral, divide a malha para não virar ampulheta),
  `esticar` (com `ancora` e volume) e `quebrar` (a própria malha se parte em pedaços que voam e pousam no chão; para os
  lados, não para a câmera). Função pura do tempo; Rust recebe a malha de cada quadro.
- Rachaduras em PNG (`assets/texturas/rachaduras/`, geradas por `tools/gerar-rachaduras.mjs`): `"rachadura"` cola um
  decalque na face do objeto (4 estágios, cresce com `de`/`ate`), aceita PNG do próprio projeto; leitor de PNG puro
  (`engine/png.js`, `engine/imagens.js`) no player e no exportador. O `vidro_trincado` passou a usar a teia em PNG.
  Validador confere `deformar` e `rachadura`. Demo `projects/demo-v7-deformar`, autoteste `tests/v7/deformar.mjs`.
- Cano de verdade (`assets/scenery/cano_geo.js`): o `tubo` deixou de ser um cilindro por trecho com uma esfera em cada
  ponto (parecia esferas juntas, pior quando transparente) e vira uma malha contínua com curvas nos cantos, luvas nas
  curvas e porcas sextavadas nas pontas (`params.modelo: "cano"`, ligado sozinho na V7); líquido dentro ganha uma
  coluna de água e o fluxo segue as mesmas curvas. Fio com faísca fica liso (`conexoes: false`). `casa_corte` ganha
  canos e fios contínuos (`canoReal`). Demo `projects/demo-v7-cano`.
- Objetos criados para o vídeo: `"objetosNovos"` no storyboard descreve em peças (caixa, cilindro, cone, esfera, toro,
  tubo, placa; cor, giro, brilho, opacidade, metal, repetir) o objeto que a engine não tem (`assets/scenery/objetos_novos.js`);
  ele vira asset comum e `npm run video` o guarda em `assets/biblioteca/<id>.json` (`tools/biblioteca.mjs`; módulo gerado
  `assets/scenery/v7_biblioteca.js`) para os próximos vídeos. Não troca asset da engine com o mesmo nome; o `--corrigir`
  não troca o nome novo por um parecido. Biblioteca inicial com 11 objetos (desentupidor, balde, rodo, vassoura,
  cesto_roupa, pilha_toalhas, papel_higienico, tapete_banheiro, caixa_papelao, cabideiro, escada_dobravel).
- Cenário sempre detalhado: `"detalhe"` padrão 1 e mínimo 0.8 (false ou menos sobe para 0.8, com aviso); cada cômodo
  ganha os objetos dele (banheiro, cozinha, lavanderia, quarto, sala, escritório, escola, oficina, loja).
  AGENTE.md regra 5 atualizada; ajuda `npm run ajuda -- biblioteca`; demo `projects/demo-v7-biblioteca`;
  autoteste `tests/v7/biblioteca.mjs`.

### Motor Rust
- Backend por sistema (DX12 no Windows, Metal no Mac, Vulkan/GL no Linux), `MM_RUST_BACKEND` força um,
  e adaptador de software como última reserva. `COMPILAR-RUST.sh` para Linux/Mac.

### Verificação e documentação
- `npm run check` não quebra mais num clone público: fixtures privadas ausentes são puladas com aviso.
- Autoteste `tests/v7/explicativos.mjs` (variantes, etapa, determinismo, custo, perfil econômico), carregado pelo check.
- Opção `semSombra` em `userData` para malhas que não devem projetar sombra (água, faíscas, vidro).
- AGENTE.md com a seção V7; leitura obrigatória de volta abaixo de 14 KB.

## 6.1.0 — 2026-12-10 (buraco fundo)

- `"ambiente": {"buraco": {"x","z","largura","comprimento","profundidade","camadas"}}` (só V6): buraco retangular de verdade no chão,
  em qualquer cenário externo (cidade inclusive): chão furado, 4 paredes com as camadas de solo, fundo; o cenário em volta
  é tirado ou recortado no shader (JS e Rust) e a vida não anda na borda. Física: o que cai dentro vai até o fundo e bate nas paredes.
- Rust: recorte retangular (4 planos com `clipIntersection`) no desenho e na sombra.
- Câmera: alvo dentro do buraco → ela sobe o ângulo até olhar pela boca (pode descer dentro do buraco; nunca fica na terra em volta).
- Inspetor: no buraco o chão é o fundo (não acusa "enfiado no chão" nem conserta a posição sozinho).
- Validador, ajuda (`npm run ajuda -- buraco`), autotestes (ambiente e física) e demo `projects/demo-buraco`.

## 6.0.0 — 2026-12-09 (V6 Rust, rodada 2)

### Novos recursos (só com `"versao": 6`; V1–V5 continuam iguais)
- Chão em corte com camadas de solo, canos e estacas (`"ambiente": {"corte": ...}`); morros com casas (`povoado`); raios de sol.
- Vento com rajadas pelo clima, bosques e clareiras; o vento V6 sai igual no motor Rust.
- Pé de apoio cravado no chão ao andar; pedestres da vida desviam uns dos outros; asset `arquibancada` (até 2000 torcedores em 3 desenhos).
- Física 2: pilha de caixas estável, `quebrar` em pedaços, receita `desmoronar`, personagem empurra, `continua` entre cenas.
- Efeito `rebobinar` (volta no tempo em preto e branco, com listras de fita, ◀◀ e som).
- Vidro que reflete o céu (reflexo completo só no JS) e cones de luz à noite.
- Rust: estrelas e neve (Points), vento V6.
- Esboço cria V6 por padrão (`--v5` volta). Ajuda: `npm run ajuda -- v6 fisica`. 8 demos novas.

### Desempenho
- Bichos, carros, cães e objetos animados do mundo fundidos: demo-horizonte em V6 com 152 desenhos por quadro (eram 480).
- Material que muda no `update` (pisca-pisca, LED) fica fora da fusão.

### Correções
- Rust: o buffer de ossos estourava na troca de cena quando o nó seguinte tinha mais ossos.
- Teste de tempo da física: relativo à V5 na mesma rodada (o absoluto oscilava 2× com o PC ocupado).

### Testes
- `tests/v6/*.mjs` (ambiente, efeitos, física, personagens, vegetação, desempenho) no `npm run check`; `cargo test` 44/44.
- Relatório completo com números e limitações: `RELATORIO_V6_RUST.md`.

## 5.1.0 — 2026-12-08 (evolução, rodada 1)

### Novos recursos (só com `"versao": 5`; V1–V4 continuam iguais)
- Horizonte distante: montanhas a 520 m com neve nos picos, colinas a 330 m e silhueta de prédios nos cenários urbanos.
  Usa perspectiva aérea pela cor do céu. `"ambiente": {"horizonte": false}` desliga.
- Céu em 3 tons, com faixa de névoa no horizonte e brilho em volta do sol (amanhecer e tarde). O sol aparece também na tarde.
  Sai igual no motor JS e no Rust.
- Nuvens: camada alta achatada, formatos novos e cor pelo horário (amanhecer e tarde quentes, noite azulada).
- Física determinística (`engine/fisica.js`): `"fisica": true | "fixo" | {...}` no objeto e `"gravidade"` na cena.
  Objetos caem, quicam, rolam, tombam, são empurrados e batem, sempre iguais em todo render. Ajuda: `npm run ajuda -- fisica`.
- Demos permanentes: `projects/demo-horizonte`, `projects/demo-cidade` e `projects/demo-fisica`.

### Correções
- As nuvens saltavam 80 m a cada ~50 s de vídeo. Agora o anel gira em velocidade fixa (vale para todas as versões).
- O GTAO do motor JS escurecia o horizonte distante quase até o preto. O horizonte agora fica fora da oclusão.
- O ambiente é reaplicado quando só `horizonte` muda entre cenas.

### Desempenho
- F1–F3: +3 desenhos e ~+7 mil triângulos por quadro no campo V5, sem quadro mais lento.
- Física: custo só ao montar a cena (20 corpos × 30 s em 61–134 ms); por quadro é só uma interpolação.

### Testes
- `tests/v5/fundos.mjs` (15 verificações) e `tests/v5/fisica.mjs` (9 casos) entram no `npm run check`.
- Rust: teste `ceu_v5_so_liga_com_os_uniforms_novos` (42/42).

### Incompatibilidades
- Projetos V1–V4: só o movimento das nuvens mudou (correção do salto). Vento e tempestade não aceleram mais as nuvens.
- Repositório: Git recriado no C: em 2026-12-08 (o histórico antigo ficou no disco D: danificado).
