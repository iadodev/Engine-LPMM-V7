# Engine-LPMM 7.4 · 16/12/2026

Trabalhar em v7.4. Segurança da v7.3 em eb2d0dd. Ler AGENTE.md e docs/PROMPT-V7.4.md. Nunca descartar a árvore nem rodar dois renders. Um trabalhador. Referências somente leitura. Nada de downloads, créditos pagos ou publicação sem permissão.

## 0 · Base

- npm run check executou os 31 módulos tests/v7. Dez falhas de origem. Oito de altura em antena_pedagio, asa_externa, balsa_guindaste (duas variantes), eixo_caminhao (duas variantes), ilha_grande e oceano. Guia e resumo com 15.203 bytes. O teste biblioteca acusa 17 origens fora do chão, incluindo as peças articuladas. Preservar os pontos de encaixe dos projetos antigos.
- Auditoria V7 em 183,7 s, 1.199 objetos, 496 achados, zero graves. 292 sobreposições de faces. Sete folhas das referências vistas, notas em REFERENCIAS_V6.md.
- validar-projetos.mjs conferiu 51 storyboards existentes, zero erros. uso.mjs registrou 48 projetos fora de _teste*, contando referências explícitas e não instâncias geradas.
- Medidor corrigido no Windows (importação por URL e amostragem do pico do processo). As duas amostras vêm de novidades-v72, cenas 8 e 11, dois segundos cada, 1080×1920, 30 fps, perfil ultra. Usar node tools/medir-tempo.mjs verificacao/v74/interior ou cidade, com --trabalhadores 1 e --json. Não extrapolar para o vídeo todo.
- verificacao/v74/provas.mjs preparar extrai cópias V7 das oito cenas por dois segundos. antes ou depois gera a folha na ordem mão, close, mala, quarto, cozinha, avenida, shopping, campo. legado.mjs compara pixels de um quadro com celular e mala em V1–V6. galeria.mjs fotografa os produtos em três ângulos.

- Antes, desenho Rust dos 60 quadros de interior 20,185 s / pico 683 MB, cidade 18,189 s / 1.305 MB. Exportação 1,537 s / 159 MB e 8,685 s / 984 MB, respectivamente.

## Ordem de trabalho original
1. Objetos e itens de mão.
2. Ambiente, luz e oclusão.
3. Limites e provas de oito temas.
4. Som.
5. Roteiro e retenção.
6. Desempenho, fechamento, filme sem locução, revisão direta e HD.

## 1 · Produtos

17 IDs auditados sem achado, testes produtos74 e comodos71, galeria Rust em verificacao/v74/{itens,apps}, seis hashes iguais ao ponto de partida. As vistas do celular receberam recuo para caber. Tela em quatro estados por aplicativo, dedo aproximado no mesmo pulso, luz local à noite, modo leve para vitrine ou perfil econômico. Mala de mão acompanha a altura do pulso e a distância, sem simular peso. As roupas da mala aberta são internas. Usar a base em vez de empilhar outras roupas no mesmo lugar. TV, computador, notebook, mesa, cadeira, cama, sofá, janela e porta atualizados. Mantidos os modelos internos da 7.2 de geladeira, fogão, casas e veículos. Falta a revisão de todos os itens de mão e o encaixe exato do dedo em cada pose.

## 2 · Ambientes

Detalhes de janela, cortina, tomadas, azulejos e piso, remendos na cidade e nas pistas de forma simples. Poda amostrada no percurso, afastamento de animais do título, desvio da escada do piso superior, camera.ombro e camera.preservarGiro. Inspetor geométrico no meio dos planos do Rust. Na segunda comparação Rust das oito provas, o celular voltou para a palma, o letreiro está livre dos animais e dá para ver os degraus da escada. Restam um arbusto atrás do texto, recortes do enquadramento antigo e luz intensa no braço do close. A inspeção de obstáculos usa um raio central e pode errar, especialmente com figurantes instanciados. Testes detalhes71, comodos71 e composicao74 passaram.

## 3 · Limites

Plano de corte de 15 mm na V7 (Rust lê o near do pacote), perfis e qualidades no exportador com chave de cache, V7 com deformações dividida por cena. Orçamentos por duração para pares físicos, malhas animadas, figurantes e rebanhos. Peças passam por custo estimado em vez de limite de 80. Formas extras, espelho e tela. Oito storyboards validados, segunda folha de cada um conferida em verificacao/v74/temas. Provas revelaram erro em tamanho escalar na pista e corte do ator. Corrigidos com teste e camera.proteger. Testes limites74, composicao74, deformar, deformar71, biblioteca71. Ainda há risco de atingir a proteção de 256 MiB em uma única cena. Não há subdivisão automática dentro dela. Teste de estresse de RAM pendente.

## 4 · Som

V7 com declaração de som ou material, passos pelo piso, distância, panorama e reflexos curtos de interiores. Música baixa durante a fala, pausa em erro e acentos de tensão, acerto e final. Lista em render/sons.json. Catálogo de prévias gerado. Teste som74 passou. Mistura de ensaio com uma locução existente do kit e 27 efeitos em cinco ambientes. De −14,7 para −14,1 LUFS com a segunda passagem, pico −2,2 dBTP. Posição aproximada pelo ângulo da câmera e movimento da fonte. Efeitos históricos ainda centralizados. Falta medir o AAC do filme e ouvir subjetivamente.

## 5 · Ritmo

18 MP4 com alinhamento, 5.993 palavras em 2.164,7 s pelo FFprobe. Usar 2,8 palavras/s com pausas. Aberturas conferidas a 1 fps, viradas a cada 6 s de amostragem. Planejamento por ação, sinais de fala sem movimento, abertura tardia, plano parado, promessa e desfecho. Hipóteses com falsos positivos, sem taxa de retenção. Teste ritmo74 passou e os 51 storyboards existentes continuam válidos.

## 6 · Desempenho e filme em curso

Após a fase 5, compilação offline com COMPILAR-RUST.ps1 e 52 testes Rust passaram. No ultra da V7, a integração das sombras de contato roda em meia resolução com nove amostras configuradas. Profundidade, normais e filtro continuam em resolução inteira. O desfoque reutiliza o alvo de normais e o mapa de sombra se adapta à saída. Interior 20,185 → 13,265 s, cidade 18,189 → 13,718 s para o desenho. Pico RSS do Rust 683 → 684 e 1.305 → 1.311 MB. Meta de tempo do desenho atingida, de memória ainda não. Conferir os JSON de verificacao/v74. Novo teste de roupas na mala e efeito de buzina.

Mudança do pedido durante a produção. O dono dispensou vozes locais após a geração de 102,87 s de Kokoro. Entregar SEM locução, manter tempos de legenda, trilha e efeitos. V7 respeita audio false mesmo com WAV local. Sem créditos pagos. Primeiro check após a atualização foi interrompido e revelou falhas com câmera de teste incompleta. Corrigida faixaLivre para ignorar amostras sem pos ou look. Refazer check e auditoria depois da inclusão dos três objetos do projeto, conferir as seis imagens antigas, concluir as críticas e conferir as duas cópias do filme.

### Ensaio de memória e prévia

O resultado acima de 13,265/13,718 s é intermediário. A versão de menor memória põe dois quadros em trânsito quando cada cópia tem pelo menos 7 MiB. 53 testes Rust passaram e os hashes pós-compilação das seis versões antigas conferem. Resultados finais em interior-fila.json e cidade-fila.json, 15,624 s e 669 MB no interior, 17,037 s e 1.294 MB na cidade. O pico do processo mais pesado caiu em ambos. A etapa de exportação da cidade aumentou 8 MB. Nova auditoria com 1.202 objetos, 496 achados sem graves, em 214,2 s.

Primeira inspeção interna do vídeo sem voz revelou a tela quase de perfil, o rótulo de rota errado, reinício da bateria e cortes na câmera. Acrescentados apresentação na palma, extensão da alça, intervalo e pausa na última tela, controle de canais e legenda em grupos. Verificar as tiras e os três pareceres depois da nova prévia.

### Preferências e revisão direta

O criador esclareceu que vitrines da versão dispensam críticos e pediu o menor modelo nas críticas necessárias. Registrado em AGENTE.md, na skill criar-video e no agente critico-video. Antes da orientação houve uma rodada em três focos. Não abrir outra para esta vitrine. Conferi diretamente as 21 tiras após a revisão. O toque, a montagem das câmeras, o retorno da conversa depois do pagamento, a passagem do espaço ao castelo e o celular na praia agora aparecem na ordem. Foram corrigidos também o topo do boné e a legenda que cobria o botão. Na edição final, hora do telefone fixa, sinais de toque alinhados ao gesto e rosto de volta ao neutro para fechar em loop.

Teste de assentos foi corrigido afastando as almofadas e o friso da área das pernas. Mesa ganhou superfície contínua sob as juntas, aparelhos da loja de fundo entram em lote no modo leve. Testes específicos assentos72, comodos71 e otimizacao71 passaram. Aguardando término do check geral e do vídeo com um trabalhador. O storyboard da capa separada fica em verificacao/v74/capa.

### Fechamento do kit

O check completo caiu de dez para nove erros, os mesmos oito de apoio e o teste agregado da biblioteca. Não entrou nenhum novo. A validação em paralelo com o check havia lido a pasta temporária do teste da cozinha durante sua remoção. Refeita sem a pasta transitória, terminou com 52 projetos e zero erros. AGENTE.md e o resumo juntos ocupam 13.665 bytes. Catálogo regenerado. HD iniciado às 21h37 com um trabalhador após a saída do check.

## Entrega conferida em 17/12/2026

A situação final substitui as pendências intermediárias acima. Ver [relatório completo](../RELATORIO_V74.md). Concluído o HD de novidades-v74 com um trabalhador. Duração de 102,9 s em 3.087 quadros e 460,6 s de produção. O MP4 é local em projects/novidades-v74/render e tem uma cópia verificada em D. O áudio AAC sem voz mediu −14,2 LUFS e −1,6 dBTP. A capa da raiz do projeto é a escolhida. Outra execução do kit pode refazer a capa automática na subpasta render. Uma rodada de crítica precedeu a preferência por revisão direta nas vitrines. Nenhuma nova rodada. Sem publicação ou créditos pagos.

Commit e65c90a acrescenta os dez itens de mão recorrentes que faltavam e os detalhes opcionais de primeiro plano para cozinha, casas, sedã e hatch. Galerias verificacao/v74/maos e planos validadas e vistas no Rust. Os seis testes específicos da v7.4 passaram depois do complemento em uma cópia separada do kit. Os ensaios gerais e as medições de desempenho antecedem o complemento. As mudanças de outro projeto em curso foram preservadas fora dos commits desta entrega.

Pendências reais incluem a escuta do áudio, os nove erros antigos de apoio e biblioteca, os casos de obstrução entre amostras, ferramentas em poses extremas, itens de mão sem uso observado e a divisão de uma única cena muito grande. O ganho de 20% no desenho foi atingido no interior, não na cidade. Não houve medição de retenção da audiência.
