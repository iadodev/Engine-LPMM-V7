# Engine LPMM V7 (7.3)

**Engine Low Poly Mundo Modelado** — motor de vídeos 3D explicativos em estilo cartoon low-poly (render em Rust + JS, narração, música e legendas automáticas).

> **Licença:** código **público para leitura**, mas **não é open source livre**. Veja o arquivo [LICENSE](LICENSE): uso pessoal para criar vídeos permitido; cópia, redistribuição, derivados, engenharia reversa e uso para treinar IA são proibidos sem autorização.
> **Chaves/segredos:** nenhum vai no repositório. Para voz paga, copie `.env.example` para `.env` (ele é ignorado pelo Git) e coloque a sua chave.

## Novidades da V7
Ligue com `"versao": 7` (o esboço já sai assim; `--v6` gera V6). Projetos V1–V6 renderizam igual a antes.
- **Motor Rust no Windows, Mac e Linux:** escolhe DX12, Metal ou Vulkan/GL pelo sistema e, sem placa de vídeo, cai no adaptador de software. No Linux/Mac compile com `sh COMPILAR-RUST.sh` (detalhes em `docs/ATIVACAO-RUST.md`).
- **4 objetos novos para vídeos explicativos**, todos animados pela `etapa` e desenhados também no Rust:
  `agua_subindo` (enchente, aquário, tanque, com bolhas e superfície balançando), `vidro_trincado` (janela, vitrine: a trinca corre do ponto do impacto até a moldura), `choque_eletrico` (faísca que pisca entre dois pontos) e `titulo_arco` (título 3D em arco, letra por letra).
- **Sol da tarde mais quente:** raios de sol mais fortes e dourados com `"horario": "tarde"`.
- **Arquibancada leve** no perfil `economico` (metade dos torcedores e da taxa de atualização).
- **Verificação (`npm run check`) passa num clone do GitHub:** fixtures privadas que não vêm no repositório são puladas com aviso, em vez de quebrar.
- **Estilo dos shorts explicativos de "corrente de erros":**
  - câmera que mostra o narrador grande ao lado do objeto no 9:16, no ângulo que mostra os dois melhor;
  - cada objeto no lugar real dele sozinho (água pequena no banheiro; choque e vidro trincado na sala), com tomada, interruptor e quadros presos na parede;
  - cano de verdade, contínuo, com curvas, luvas e porcas (antes eram trechos com esferas nas juntas); água, gás ou sangue num cano correm dentro dele, seguindo as curvas, com o cano em corte transparente (`"dentro": "id_do_cano"` no fluxo);
  - água sem tamanho enche o cômodo inteiro até o teto, e a câmera debaixo d'água fica submersa (tudo azul, ou marrom na enchente);
  - reações do mascote à consequência numa linha (`{"reacao": "choque", "em": "+1"}`: choque, afundar, cair, lancado, soterrado, escorregar, nadar), com partículas, tremor e som;
  - setas de força coloridas com número (`"tipo": "forca"`), pílulas com bolinha (`"tipo": "rotulo"`) e painel `COMENTE "X"` no topo (`"comente": "X"`);
  - palavra-chave da legenda em amarelo pelo sentido ("Esse é o sifão");
  - torcer, esticar e quebrar qualquer objeto (`"deformar": [{"tipo": "torcer", "graus": 180}]`), e rachaduras em PNG coladas na superfície (`"rachadura": {"lado": "frente"}`), inclusive com um PNG seu; demo `projects/demo-v7-deformar`;
  - todo cenário detalhado (cada cômodo com os objetos dele) e, quando falta um objeto, a IA o cria em peças no próprio storyboard (`"objetosNovos"`) e o vídeo o guarda na biblioteca (`assets/biblioteca`) para os próximos; `npm run ajuda -- biblioteca`, demo `projects/demo-v7-biblioteca`;
  - modelo de roteiro rápido com bordão e fecho fixo: `npm run esboco -- projects/<nome> --estrutura corrente_de_erros --comente PALAVRA` (docs/roteiro-viral.md).
- **Rodada 8 — mais objetos, cômodos, animações e deformações:**
  - biblioteca com 54 objetos prontos (cozinha, banheiro, sala, escritório, oficina, jardim, praia) e 4 casas (`casa_sobrado`, `casa_vila`, `kitnet`, `casas_geminadas`), muitos com variantes de cor e partes animáveis: `node tools/biblioteca.mjs lista`;
  - 6 cômodos novos (só V7): `sala_de_jantar`, `home_office`, `consultorio_dentista`, `sala_de_jogos`, `quarto_casal`, `mercadinho` (`"ambiente": {"fundo": "sala_de_jogos"}`);
  - 10 animações de situações do mascote (`{"clip": "desentupir"}`): desentupir, tampar_nariz, espiar_dentro, carregar_balde, segurar_vazamento, tropecar, pular_susto, escovar_dentes, tacada_sinuca, jogar_fliperama;
  - derreter, inflar, amassar e entortar qualquer objeto (`"deformar": [{"tipo": "derreter", "quanto": 0.7}]`);
  - cômodos e cenários abertos mais caprichados (nada em cima dos móveis, objetos altos na parede, objetos da biblioteca na praia, no campo, na cidade e na obra) e objetos da biblioteca montados com menos malhas.
- Autoteste novo `tests/v7/`, demo `projects/demo-v7` (encanamento em corrente de erros), ajuda `npm run ajuda -- v7`. Relatório: `RELATORIO_V7.md`.

### V7.1 (7.1.0)
- **Marcas em PNG coloridas:** `"marca": [{"imagem": "queimado", "lado": "frente"}]` com `queimado`, `ferrugem`, `mofo`, `mancha_agua` e `sujeira` (4 estágios cada, ou um PNG seu); parada ou crescendo com `"de"`/`"ate"`.
- **Deformações novas:** `achatar` (pancada, com quique), `murchar` (perde o ar e enruga), `partir_ao_meio` (as metades tombam) e `lascar` (só a quina voa).
- **Biblioteca com 99 objetos:** 41 novos de festa, hospital, mercado e quintal, e 4 casas (`casa_palafita`, `casa_tabuas`, `predinho`, `casa_em_obra`).
- **6 cômodos novos:** `cozinha_restaurante`, `loja_eletronicos`, `sala_de_reuniao`, `vestiario`, `sala_de_servidores`, `atelie_costura`; os lustres da sala de jantar e da sala de jogos agora pendem do teto.
- **10 animações do mascote:** lavar_louca, trocar_lampada, apertar_cano, assoprar_velas, abrir_presente, cochilar_sofa, procurar_chaves, passar_roupa, pendurar_roupa, esfregar_maos_frio.
- **Inspetor de cenário vazio:** a folha de problemas marca a cena cujo fundo ficou vazio atrás do personagem (`fundo_vazio`).
- **Casa por dentro mais leve:** objetos animados fundem as partes que não mexem (−53% de desenhos; cozinha 78 → 65, apartamento 112 → 83), com os mesmos triângulos.
- **Rust mais rápido:** o pacote abre cerca de 3× mais rápido (descompressão nova e conferência em paralelo), com os mesmos bytes.
- Demo `projects/demo-v71`, ajuda `npm run ajuda -- marca` (e `achatar`, `murchar`, `partir`, `lascar`, `festa`...). Relatório: `RELATORIO_V71.md`.

### V7.2 (7.2.0)
- **Veículos por dentro:** vidro transparente, retrovisores, bancos de verdade; o ônibus tem corredor, balaústres, catraca e cobrador. Personagem senta com `"assento": "carro"`.
- **Vidro e reflexos no Rust:** o mais perto de ray tracing sem placa de vídeo.
- **Casas e prédios por dentro:** janelas de vidro, cômodos mobiliados, porta que abre sozinha e câmera `"tipo": "janela"` que entra pela janela.
- **Geladeira e móveis ocos:** partir ao meio mostra prateleiras e comida; portas e gavetas abrem com `etapa`.
- **Ninguém atravessa nada:** o caminho contorna mesas, móveis e gente, e entra pela porta; sem mato dentro de veículos e casas.
- **Fundos `cidade_real` e `favela`:** ruas até o horizonte com postes e fios, bar, mercado, quadra, montanhas; favela com becos, escadarias e moradores na janela.
- **20 animais refeitos:** pelagens, andar certo, pastar, deitar, sentar; 1 desenho por animal.
- **Objetos sem erro:** auditoria de todos, peças do avesso e faces piscando corrigidas. Relatório: `RELATORIO_V72.md`.

### V7.3 (7.3.0)
- **Sentar sem erro em tudo:** cadeiras, sofás, bancos, privada, arquibancada, carros e ônibus têm pontos de assento; `"assento": {"objeto": "sofa"}` em qualquer objeto. Cobrador e motorista sentados com `cobrador: true` e `motorista: true`.
- **Fundo `shopping`:** 3 andares, escadas rolantes, 42 lojas, BRASILEIRANAS, supermercado, praça de alimentação e cinema com sala de projeção.
- **Mais rápido, mesma imagem:** exportação até 33% mais rápida e bokeh mais barato no Rust, com os mesmos bytes e pixels. `node tools/medir-tempo.mjs <projeto>` mede cada etapa. Relatório: `RELATORIO_V73.md`.

---
# Kit de Vídeos 3D Explicativos — MundoModelado (v4)

Uma pasta que transforma o seu agente de IA (Claude Code, Codex ou outro que leia arquivos e rode comandos) em um **criador de vídeos 3D explicativos** no estilo cartoon low-poly: personagens, cenário completo, roteiro que prende, narração, **música e efeitos sonoros gerados na hora (sem direitos autorais)**, legendas, capa e texto de postagem. Você só diz **a ideia** e **a duração**.

## Duas versões
| | Computador | Celular |
|---|---|---|
| Como usa | Claude Code (ou outro agente) no seu PC | app do Claude no celular (a IA roda na nuvem e te manda o MP4 no chat) |
| Precisa | Node.js 18+, ffmpeg e Chrome/Edge/Brave | nada no celular: anexe o zip na conversa |
| Arquivo | `kit-video-3d-computador.zip` | `kit-video-3d-celular.zip` |

## Como usar (3 passos)
1. Descompacte (computador) ou anexe o zip na conversa (celular).
2. Cole o prompt de `PROMPT.md` (ideia, duração, voz).
3. Responda à sinopse (ou peça "modo automático") e receba o vídeo pronto.

## MundoModelado Render Studio (painel web, sem terminal)
Para preparar a narração, gerar os arquivos e renderizar pelo navegador:

1. **Descompacte** o kit numa pasta (ex.: `Documentos/kit-video-3d`).
2. **Instale** as dependências uma vez, nessa pasta: `npm install`.
3. **Inicie** o painel: `npm run studio`.
4. **Abra** o endereço mostrado no terminal: `http://localhost:8787` (se a porta estiver ocupada, ele usa a próxima livre e mostra qual).
5. **Projeto:** escolha um existente ou crie um novo vídeo e escreva o roteiro.
6. **Narração:** escolha a voz e clique em *Gerar narração* (ou importe um áudio gravado).
7. **Preparação:** *Preparar e validar* (cria o esboço do storyboard, se não houver, e valida).
8. **Renderização:** *Gerar prévia* para conferir e *Renderização final* para o MP4 1080×1920 + capa + legendas.
9. **Resultados:** assista e baixe o vídeo, a capa e as legendas (ficam salvos em `projects/<nome>/render/`).

No celular, na mesma rede Wi-Fi: `npm run studio -- --rede` e abra o endereço com código que aparece no terminal.
A voz e o render rodam **no computador**; o celular só controla e assiste. Guia completo: `docs/render-studio.md`.

### Requisitos
| | Versão | Para quê |
|---|---|---|
| **Node.js** | 18 ou mais novo | painel, engine e ferramentas |
| **FFmpeg** (com `ffprobe`) | qualquer recente, no PATH | juntar quadros, áudio e medir durações |
| **Chrome, Edge, Brave ou Chromium** | instalado (ou `CHROME_PATH`) | o render desenha cada quadro num navegador sem janela |
| Python 3.9–3.12 | só para a voz grátis (Kokoro + Whisper) | opcional |

## Novidades da V4
Ligue com `"versao": 4` (projetos novos já saem assim). Projetos V1–V3 renderizam igual a antes.
- **Gente de todo tipo:** 127 personagens prontos (77 novos: família, crianças, adolescentes, idosos, saúde, escola, escritório, obra, fábrica, campo, cozinha, comércio, polícia, bombeiros, entregas, transporte, viagem e esporte) e um gerador `"preset": "pessoa"` que combina idade, gênero, profissão e contexto (praia, frio, escritório, escola, esporte, festa, viagem) com 11 tipos de roupa, 6 calçados, 11 penteados e 12 chapéus novos e 21 acessórios.
- **155 animações** (94 novas): andar rápido, na ponta dos pés, marchar, mancar, empurrar carrinho; apertar a mão, abraçar, entregar, bater na porta, selfie; examinar, dar aula, consertar, cozinhar, plantar, assentar tijolo, passar no caixa, orientar o trânsito; beber, ler, estudar, ver TV… e **16 combinações** prontas (andar mexendo no celular, sentado comendo e conversando…).
- **Emoções no corpo e no rosto:** 15 expressões novas (confuso, curioso, concentrado, dúvida, aliviado, desconfiado, tímido, chocado…), postura do corpo por emoção que combina com a fala sem perder a boca, e boca mais natural na fala.
- **382 objetos novos** (673 no total): cidade (outdoor, orelhão, quiosque, coreto, poste solar, ciclovia, prédios e pontes), transporte (SUV, picape, ônibus escolar, caminhão de lixo, carro de polícia…), máquinas de obra (retroescavadeira, bulldozer…), casa por dentro (cozinha completa, sala, banheiro…), ciência e tecnologia (robô, bobina de Tesla, servidores, chip…), comida (65), ferramentas (22) e **46 animais novos** (82 no total: zebra, tigre, panda, lhama, tucano, arara, polvo, orca, joaninha, vaga-lume…) que andam, comem, descansam, voam e nadam.
- **Vegetação:** 76 espécies (55 novas: ipês, araucária, frutíferas, palmeiras, cactos, flores, plantações como milho, trigo, café e cana, plantas aquáticas como vitória-régia e aguapé…), com 3 formas por espécie, crescimento de muda a adulta (`estagio`, ou crescendo na cena), balançando ao vento e plantadas sozinhas por bioma.
- **17 cenários novos:** bairro, centro, comunidade, rua comercial, shopping, escola, universidade, biblioteca, auditório, aeroporto, estação de trem, porto, plantação, savana, floresta temperada, fundo de rio e estação espacial — com variações (`"variacao"`) e versões novas de zona industrial, deserto, montanhas, polar e fundo do mar.
- **Diretor de cena:** lê a fala e completa só o que falta — objetos citados aparecem na hora da palavra, gestos nos verbos, emoção, câmera e transições (regras locais, sem IA e sem internet).
- **Detalhamento automático** (`"detalhe": 0..1.5`): enfeita o entorno sem tapar quem explica.
- **Desempenho:** perfis Econômico, Equilibrado, Alto e Ultra; cenas montadas sob demanda e liberadas depois; peças paradas juntas em lotes (com placa de vídeo); objetos e plantas instanciados; detalhes distantes que somem (LOD); ajuste automático no player quando o FPS cai (painel ⚙, tecla D); `npm run desempenho` mede FPS, memória, desenhos e carga (também simulando celular).
- **Galeria** com busca e filtros (tipo, categoria, custo, só novidades): `catalog/galeria.html`.
- Relatório completo com números medidos: `docs/RELATORIO-V4.md`.

## Novidades da V3
- **Mundos vivos:**
  - **Cidade:** ruas, faixas, semáforos que funcionam, carros que param no vermelho, pedestres, prédios com janelas que acendem à noite.
  - **Fazenda:** animais pastando, estrada de terra, celeiro, plantações.
  - **Floresta:** 21 espécies de plantas que balançam ao vento.
  - Também: parque, praia, obra e espaço profundo.
  - Tudo aparece sozinho (`"versao": 3`), sem descrever cada coisa.
- **Interiores completos:** apartamento, escritório, recepção com elevadores, hospital, supermercado, restaurante, fábrica, sala de aula e laboratório, com gente trabalhando, estudando e comendo.
- **Inteligência visual:** a engine lê a fala da cena e escolhe o cenário. Ex.: "agricultor na fazenda" vira fazenda com agricultor.
- **Dia e noite** mudando durante a cena.
- **Anatomia refeita:** coração com aorta, câmaras e válvulas (no corte); pulmões com brônquios; cérebro com lobos; estômago; intestinos; esqueleto; osso; músculo; neurônio; célula.
- **Sons novos e agradáveis**, com 3 variações cada, e **11 estilos de música**.
- **Voz personalizada** (Applio/RVC, no seu notebook, só CPU): veja `docs/voz-personalizada.md`.
- **Render Studio:** painel web local para narração, preparação e render (também pelo celular, na mesma rede): `docs/render-studio.md`.

## O que tem dentro
- **127 personagens** (mascote `mundinho`, professores, alunos, adolescentes, cientista, médicos, enfermeiros, garçom, carteiro, piloto, astronauta, bombeira, confeiteira…) + "pessoa" (gente comum variada por idade, gênero, profissão e contexto), **155 animações** (com 16 combinações), 23 chapéus e 69 objetos de mão; boca com formas de vogal e piscar automático; 28 expressões; multidões e população automática.
- **673 objetos** em 23 categorias: obra, casas, cidade, natureza, **animais que andam** (82), **vegetação** (74), **alimentos** (65), **ferramentas**, **urbano**, **escola**, **laboratório**, **corpo humano** (coração que bate, pulmões que respiram…), **espaço**, **casa por dentro**, **transporte**, **tecnologia**, **energia**. Galeria: `catalog/galeria.html`.
- **47 receitas**: uma linha vira uma cena inteira (ciclo da água, fotossíntese, circuito, compostagem, foguete, vulcão, erro/acerto, parabéns…).
- **Motor**: mundo contínuo entre cenas, câmera que segue/sobrevoa/revela e desvia de paredes, 9 transições, câmera lenta, congelar, lupa, janela de detalhe, tela dividida, holofote, explosão, confete; montagem peça por peça, vista explodida, corte com miolo cheio, raio-X, rostinho em qualquer objeto, murchar/crescer; textos escritos nas paredes (giz, neon, grafite…); contadores, gráficos, balões, listas, cotas; 33 tipos de partícula; noite, neve, tempestade e 46 cenários (mundos vivos, cômodos mobiliados com corte "casa de bonecas", espaço profundo e lua), com dia e noite que mudam na cena.
- **Som**: música procedural em 11 estilos que abaixa quando a voz fala, 47 efeitos limpos com 3 variações cada (erro, acerto, descoberta, atenção, conclusão, aparece, some, crescimento…) que entram sozinhos e ficam mais baixos durante a fala, volume final -14 LUFS. Ouça em `catalog/sons/index.html`.
- **Créditos do canal**: marca d'água discreta e cartão final "Seguir @MundoModeladoofc".
- **Economia de tokens**: o agente lê ~14 KB por sessão (V3: ~14 KB; mesmo com o catálogo 2× maior); storyboard curto com receitas, `mundo` e tempos automáticos; uma folha única para conferir as cenas; validador que corrige sozinho.
- **Render**: paralelo, com cache por cena (mudou uma cena, só ela é refeita), `legendas.srt` e capa.

## Comandos úteis
```bash
npm install                                   # primeira vez
npm run studio                                # painel web: http://localhost:8787 (--rede para o celular)
npm run voz -- diagnostico                    # o computador roda a voz grátis?
npm run voz -- importar projects/<nome> audio.mp3   # usa um áudio já gravado como narração
npm run novo -- "Título do vídeo"             # cria a pasta de um vídeo
npm run esboco -- projects/<nome>             # storyboard com uma cena por frase
npm run video -- projects/<nome> --previa     # valida, confere e faz a prévia
npm run video -- projects/<nome>              # vídeo final 1080×1920 + capa + legendas
npm run video -- projects/<nome> --motor rust --trabalhadores 1  # mesmo vídeo pelo motor Rust, sem Chrome (opcional; padrão é JS — ver docs/ATIVACAO-RUST.md)
npm run ajuda -- <tópico>                     # referência só do que precisa
npm run catalogo -- buscar <palavra>          # acha objetos, personagens, animações e receitas
npm run catalogo -- lista personagens saude   # lista por categoria (animacoes, pecas, expressoes, cenarios)
npm run desempenho -- projects/<nome>         # mede FPS, memória e carga (--celular simula um celular)
npm run render -- projects/<nome> --perfil economico   # conferência rápida
npm run galeria                               # imagens do catálogo
npm run check                                 # testa o kit inteiro
npm run empacotar                             # gera as duas versões em dist/
```
Ver no navegador: `npm run estudio` e abra o endereço mostrado (personagens, cenário, galeria e projetos com recarga automática).

## Resolução de problemas
| Sintoma | O que fazer |
|---|---|
| `npm install` falha | Confira `node -v` (18+) e a internet; apague `node_modules` e rode de novo. |
| “O ffmpeg não está instalado” | Instale o FFmpeg e deixe no PATH (Windows: `winget install ffmpeg`; macOS: `brew install ffmpeg`; Linux: `sudo apt install ffmpeg`). |
| “Não encontrei Chrome, Edge, Brave ou Chromium” | Instale um deles ou defina `CHROME_PATH` com o caminho do executável. |
| A porta 8787 está ocupada | O Studio usa a próxima livre e mostra o endereço; ou `npm run studio -- --porta 9000`. |
| Voz indisponível no painel | O painel diz o motivo: voz grátis não instalada (`npm run voz -- instalar`), falta a chave do ElevenLabs no `.env`, ou nenhuma voz personalizada treinada. |
| “O vídeo final só sai com o storyboard aprovado” | O esboço automático tem cenas vazias; o validador exige cenas animadas. Preencha as cenas (ou peça ao agente) e valide. A prévia de rascunho funciona antes disso. |
| Quadro cinza/escuro, nome que não existe, áudio cortado | Veja a tabela “Falhas comuns” em `AGENTE.md`. |
| Mais casos | `docs/render-studio.md` (painel) e `docs/voz.md` (voz). |

## Limites conhecidos
- O estilo é cartoon de propósito (não é realista).
- Sem placa de vídeo (como na nuvem), cada quadro 1080p leva ~2–3 s: use `--folha`/`--previa` para conferir e o cache para o final.
- Os números de desempenho da V4 foram medidos no Chromium sem placa de vídeo (SwiftShader) e em celular **simulado** (tela, toque e CPU mais lenta); não foram medidos em aparelhos reais (veja `docs/RELATORIO-V4.md`).
- O diretor de cena usa regras de palavras: ele erra às vezes (confira a folha) e o que você escreve à mão sempre vence.
- A naturalidade da voz grátis em português deve ser avaliada de ouvido.
- Confira as regras atuais das plataformas sobre conteúdo feito com IA.
