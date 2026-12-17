# Referências da V6 — análise dos 7 vídeos do ZIP

> Fonte: `C:\Users\<usuario>\Downloads\vídeos.zip`, extraído em `C:\Users\<usuario>\MundoModelado\referencias-v6\videos` (fora do kit e fora do Git).
> Material de estudo de técnica. Nada é copiado: personagens, roteiros, marcas e trilhas dos vídeos não entram no kit.
> Método (2026-12-08):
> - `ffprobe` em cada arquivo;
> - folha com 16 quadros espaçados por vídeo (`referencias-v6/folhas/v1..v7.jpg`);
> - 7 tiras de movimento com 8 quadros a cada 0,2 s (`referencias-v6/movimento/`);
> - contagem de cortes com `select=gt(scene,0.25)` (`referencias-v6/cortes.txt`).

## 0. Ficha técnica (medida)
| # | Arquivo (tema) | Duração | Resolução | FPS | Cortes | Plano médio |
|---|---|---|---|---|---|---|
| v1 | encanamento da casa | 173,4 s | 1080×1920 (9:16) | 30 | 26 | 6,4 s |
| v2 | poste de energia | 179,1 s | 1080×1920 | 30 | 35 | 5,0 s |
| v3 | gôndola de fachada | 178,7 s | 1080×1920 | 30 | 23 | 7,4 s |
| v4 | elevador (cabos, contrapeso, freios) | 173,2 s | 1080×1920 | 30 | 23 | 7,2 s |
| v5 | construção de estádio | 140,4 s | 1080×1920 | 30 | 21 | 6,4 s |
| v6 | casa em encosta | 177,1 s | 1080×1920 | 30 | 21 | 8,0 s |
| v7 | porão embaixo da casa | 178,2 s | 1080×1920 | 30 | 6* | 25,5 s* |
\* v7 usa planos longos com câmera em movimento contínuo e cortes suaves; o detector com limiar 0,25 conta menos.
O kit já está no mesmo formato (1080×1920, 30 fps) e num ritmo parecido (uma cena por frase, cerca de 5 s).

## 1. Linguagem comum dos 7 vídeos (o que vale para todos)
1. **Estrutura erro → rebobinar → acerto** (v1, v4, v6, v7): a tentativa errada aparece **em preto e branco**, entra um "◀◀" com
   **listras horizontais de fita VHS**, a cena **volta para trás no tempo** (a terra sobe de novo, o elevador sobe) e a nova tentativa sai colorida.
   É exatamente a estrutura "erros até a perfeição" do canal. O kit tem `pretoebranco`, mas **não tem rebobinar**.
2. **Mundo em corte ("diorama")** (v1, v2, v6, v7, v5): o chão é uma fatia grossa com **camadas de solo** visíveis (grama → terra →
   argila → areia → rocha, com pedrinhas), e canos, fundações, estacas e porões aparecem dentro da terra. O kit só tem o objeto `corte_terreno`, um bloco isolado.
3. **Legenda de uma palavra por vez**, centralizada, branca com contorno. O kit já faz assim (`legendas.js`, `palavrasPorBloco = 1`).
4. **Etiquetas em pílula** ("• VENTO FORTE", "• SÓ APOIADA", "• 13.800 VOLTS", verde/vermelha) presas a um ponto 3D, e **títulos 3D
   amarelos em arco** ("RODAPÉ", "GUIAS", "ENCANAMENTO"). O kit tem `rotulos` e `textos`; o estilo pílula com ponto ainda não existe.
5. **Fundo cheio**: morros **cobertos de casas** (v2), **floresta de pinheiros** nas encostas (v6), **skyline denso** de arranha-céus (v3),
   estádio com **milhares de torcedores** (v5). O horizonte do kit (rodada 1) é um anel liso, sem nada em cima.
6. **Setas de força** 3D vermelha, verde e azul (v3, v4, v1), **X vermelho** de erro (v2), ícones de relógio, calendário e dinheiro. O kit tem setas e receitas de erro.
7. **Partículas em trilhas**: bolinhas descendo o cano (v1), pontos de corrente nos fios (v2), água na brita (v7), chuva escorrendo na encosta (v6).
   O kit tem `fluxos` e `fluxo_interno`.
8. **Final com confete** e uma pergunta ou chamada. O kit já faz.
9. **Câmera**: drone recuando para revelar o vale (v6), aproximação rápida de cima (v5), plano fixo com objeto descendo (v3) e acompanhamento.
   O kit tem `revela`, `drone`, `segue`, `travelling` e `chaves`.

## 2. Ficha por vídeo

### v1 — Encanamento da casa
- **Conteúdo:** banheiro, ralo, esgoto sob a casa, sifão, caixa d'água, casa em corte com encanamento.
- **Visual:** azulejos, chuveiro, terra em corte com pedrinhas, canos bege e azuis, água em partículas azuis, banheiro alagado "aquário" com bolhas (humor).
- **Movimento:** bolas descendo o cano em fila, personagem nadando debaixo d'água, rebobinar no fim do erro, casa inteira em corte com confete.
- **Sistemas:** corte do chão com camadas, fluxo em cano (✅ existe), água cobrindo a cena (🔶 `fundo_do_mar` existe, falta "inundar cômodo"), rebobinar (❌).
- **Dificuldade:** média. **Impacto:** baixo (o corte é 1 malha; as partículas já são instanciadas). **Prioridade:** alta (corte e rebobinar).

### v2 — Poste de energia
- **Conteúdo:** bairro em morros, poste, fios, transformador, medidor, relé fotoelétrico, choque elétrico.
- **Visual:** morros verdes **cobertos de casinhas** até o horizonte, nuvens fofas, poste à noite com **cone de luz**, painel 2D com barras animadas
  ("MESMA POTÊNCIA 127 V × 13.800 V"), ondas senoidais num cartão, pílulas verdes e vermelhas.
- **Movimento:** pontos de corrente correndo nos fios, choque (personagem branco-azulado com fumaça e faíscas), X vermelho surgindo.
- **Sistemas:** povoamento dos morros (❌), cone de luz (❌), cartão 2D com barras (🔶 a sobreposição tem gráfico e barra), choque (🔶 há efeitos de brilho e fumaça).
- **Dificuldade:** média. **Impacto:** povoar os morros com instâncias custa 1–3 desenhos. **Prioridade:** alta (povoar) e média (cone de luz).

### v3 — Gôndola de fachada
- **Conteúdo:** gôndola de limpeza descendo pela fachada de vidro, cabos, contrapeso, trilhos no topo.
- **Visual:** **skyline denso** em volta, **fachada de vidro com reflexo e escritórios visíveis por dentro** (gente e sofás atrás do vidro),
  tela dividida com gangorra (analogia), títulos 3D em arco, vidro trincado.
- **Movimento:** gôndola descendo com balanço leve, cabos esticando.
- **Sistemas:** vidro com reflexo (🔶 o material existe, sem reflexo do céu), skyline povoado (❌ no horizonte), tela dividida (✅).
- **Dificuldade:** alta para o interior visível pelo vidro, média para o reflexo. **Impacto:** o reflexo por env map é barato no JS; no Rust precisa de suporte.
  **Prioridade:** média.

### v4 — Elevador
- **Conteúdo:** máquina de tração, cabos, contrapeso, freio de segurança com molas, poço em corte.
- **Visual:** corredores internos, cabine com pessoas, **molas vermelhas**, pílulas "SEM ELETRICIDADE" e "FREIO ATIVADO".
- **Movimento:** cabine despencando, **rebobinar completo** (cinza → listras → ◀◀ → a cena volta), molas comprimindo.
- **Sistemas:** rebobinar (❌), elevador (✅ asset `elevador`), molas (🔶 componível com `forma`/`tubo`).
- **Dificuldade:** baixa no kit (o tempo já é função pura de t; rebobinar = tocar t ao contrário). **Impacto:** zero de GPU. **Prioridade:** **máxima**.

### v5 — Estádio de futebol
- **Conteúdo:** de campinho de terra a estádio: drenagem, gramado, arquibancadas, cobertura, iluminação, vomitórios.
- **Visual:** **arquibancadas lotadas** (milhares de torcedores em 2 cores), sol com **raios**, chuva e poça de lama, vista de cima com listras no gramado.
- **Movimento:** jogadores correndo, goleiro mergulhando, aproximação rápida de cima, torcida.
- **Sistemas:** plateia instanciada (❌; `multidoes` existe, mas é pequena), raios de sol (❌), estádio (❌ cenário; componível).
- **Dificuldade:** média. **Impacto:** 2–5 mil torcedores só cabem instanciados (1–3 desenhos); no Rust, animar matriz por quadro pesa no pacote. **Prioridade:** média.

### v6 — Casa em encosta
- **Conteúdo:** deslizamento, casa sobre pilares, chuva escorrendo, muro de arrimo, tirantes, drenagem, bomba, escada no morro.
- **Visual:** **encostas com floresta de pinheiros**, rio no vale, estrada, chuva forte, placa "60", relógio "ANOS", terra caindo.
- **Movimento:** **casa escorregando com escombros**, drone recuando até mostrar o vale, filetes de água descendo a encosta, rebobinar.
- **Sistemas:** escombros com física (🔶 há física, falta "quebrar em pedaços"), floresta nos morros (❌), relevo inclinado (❌; o chão é plano).
- **Dificuldade:** alta para o relevo onde se anda, média para escombros e floresta de fundo. **Impacto:** escombros custam até 64 corpos, ~1 desenho instanciado.
  **Prioridade:** alta (escombros e floresta).

### v7 — Porão
- **Conteúdo:** escavação, escoramento, rebaixamento do lençol freático, brita drenante, estação elevatória, impermeabilização.
- **Visual:** **casa em corte sobre o solo em camadas**, porão com escada, interiores (sofá, quadros, TV), cones de obra, água azul na brita.
- **Movimento:** trabalhador **soterrado** por torrões de terra (física de detritos) e **rebobinar** que devolve a terra ao lugar; planos longos com a câmera passeando.
- **Sistemas:** corte do chão (❌), escombros (🔶), rebobinar (❌), interiores (✅ 14 interiores V5).
- **Dificuldade:** média. **Impacto:** baixo. **Prioridade:** alta.

## 3. Recursos genéricos (servem a muitos tipos de cena)
| Recurso genérico | Usado em | Já existe? | Para quê |
|---|---|---|---|
| **Rebobinar** (cinza + listras VHS + ◀◀ + tempo ao contrário) | v1 v4 v6 v7 | ❌ | toda virada de "erro" para "nova tentativa" |
| **Chão em corte com camadas de solo** | v1 v2 v6 v7 v5 | 🔶 só o objeto `corte_terreno` | canos, fundações, raízes, porões, minas, poços, metrô |
| **Fundo povoado** (casas, prédios e árvores nos morros e no horizonte) | v2 v3 v6 v5 | ❌ | qualquer cena aberta deixa de parecer vazia |
| **Escombros com física** (objeto quebra em pedaços que caem) | v6 v7 v4 | 🔶 física sem quebra | deslizamento, demolição, terra caindo, vidro trincando |
| **Pilha estável e personagem empurrando** | v5 v7 | 🔶 caixa×caixa aproximada | empilhar, empurrar, carregar |
| **Plateia instanciada** | v5 | 🔶 `multidoes` pequena | estádio, show, auditório, escola |
| **Cone de luz e raios de sol** | v2 v5 | ❌ | noite, poste, holofote, palco, sol forte |
| **Vidro com reflexo do céu** | v3 | 🔶 | fachadas, janelas, vitrines |
| **Pés sem deslizar e desvio entre pedestres** | v5 (jogadores), todos (caminhada) | 🔶 | toda cena com gente andando |
| **Vento com rajadas e floresta de fundo** | v6 v2 | 🔶 vento uniforme | toda cena com vegetação |

## 4. O que não vamos copiar
- O personagem boneco de madeira com capacete amarelo e o estilo exato dos títulos: o kit já tem o próprio elenco (mundinho) e a própria identidade.
- Telas de "jogo em breve" e cartões de outros canais.

## Releitura visual de 16/12/2026 · base para a 7.4

Sete arquivos locais em Downloads/vídeos, somente leitura. FFmpeg, uma imagem por seis segundos (centros em 3, 9, 15 s etc.). Tempos abaixo são amostras da ação visível, com incerteza de cerca de três segundos nas transições. Não são medições de retenção. As lacunas acima descrevem a V6 à época.

| Tema | Primeiro quadro amostrado (3 s) | Mudanças visíveis e escalada (s) | Surpresa | Fechamento observado |
|---|---|---|---|---|
| Encanamento | Corte do chão e banheiro | 9 alaga, 15 volta, 33 escoamento, 51 analogia, 75 reservatório, 99 boia, 129 pia | 141 separação sob a pia, 153 caminho até a rua | 165 chuveiro funcionando, 171 casa inteira |
| Poste | Pontos em movimento no fio | 9 noite, 21 detalhe, 33 fundação, 51 erro, 69 rede, 81 luz, 105 gráfico, 123 transformador | 147–153 luz automática depois do medidor | 165 quadro de casa, 177 volta ao bairro |
| Gôndola | Janela vista de fora, risco imediato | 15 viga, 21 analogia, 39 forças, 51 plataforma, 63 inclina, 81 volta, 99 cabo | 129 vidro trincado, 147–165 escala do prédio | 171 ponto de vista interno, 177 convite |
| Elevador | Subida a pé acelerada | 15 edifício, 27 máquina, 39 contrapeso, 51 roda, 69 vão, 87 passageiros, 105 falta de luz | 123 queda, 135–153 mecanismos em corte | 159 base, 165 chegada, 171 prédio e pergunta |
| Estádio | Campo de terra com jogadores | 15 grama, 21 lama, 33 drenagem, 45 torcida, 57 sol, 69 cobertura, 87 sombras | 111 gargalo de saída depois da iluminação | 123 saídas, 135 estádio inteiro |
| Encosta | Casa no declive | 9 pilares, 21 chuva, 27 deslizamento, 57 escorrega, 63 volta, 75 corte, 99 malha | 129 barreira, 147–159 transporte de compras | 165 fachada, 171 vista ampla |
| Porão | Cômodo embaixo do piso | 15 apoio, 27 volta, 45 contenção, 63 água, 81 fresta, 99 dreno, 123 banheiro | 135–159 bombeamento e entrada pela janela | 171 casa em corte, 177 convite |

A troca de problema costuma atravessar dois ou três quadros amostrados. A imagem muda antes disso. Manter um eixo de ação, mostrar a consequência e então abrir o plano para revelar onde a peça se encaixa. No banheiro, as juntas dão escala. Na fachada, atrás do vidro veem-se poltrona, quadro e gente. No estádio, a câmera desce até os tubos antes de voltar ao gramado. São princípios de composição, sem incorporar imagens, fala ou som desses vídeos.

### Abertura e intervalo das viradas

Segunda leitura a um quadro por segundo. O tempo do gancho é a primeira evidência visual amostrada, com precisão de um segundo. Intervalos aproximados calculados pelas viradas da tabela anterior, sujeitos à amostragem de seis segundos.

| Tema | Gancho (s) | Intervalo entre viradas listadas (s) |
|---|---|---|
| Porão | 0–1, terra em corte sob a sala | 12–24 |
| Encanamento | 1–2, chão se abre diante da casa | 6–30 |
| Poste | 0–1, postes surgem ao longo da via | 12–24 |
| Gôndola | 0–1, alcance difícil pela janela | 6–18 |
| Elevador | 1–2, entregador diante dos lances | 12–18 |
| Estádio | 0–1, times alinhados sobre terra | 6–18 |
| Encosta | 0–1, apoio da casa no declive | 6–30 |
