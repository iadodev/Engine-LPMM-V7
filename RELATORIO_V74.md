# Engine-LPMM 7.4

O Mundinho quer ir à praia. Uma tela azul não vende passagem, o telefone novo tem um botão estranho e a viagem passa pelo fundo do mar. O projeto [novidades-v74](projects/novidades-v74/storyboard.json) usa o próprio Rust da engine. Depois da mudança de orientação sobre vozes, a edição ficou com legendas, música e efeitos, sem locução. O [texto para gravar](projects/novidades-v74/roteiro-gravar.txt) está em um bloco.

## O que mudou na imagem

Compare as mesmas oito cenas na ordem mão, close, bagagem, quarto, cozinha, avenida, shopping e campo. São recortes de projetos existentes em cópias de teste V7, sem substituir a versão dos originais.

| Antes | Depois |
|---|---|
| ![Cenas em 7.3](verificacao/v74/antes.jpg) | ![Cenas em 7.4](verificacao/v74/depois.jpg) |
| ![Produtos anteriores](verificacao/v74/itens/antes.jpg) | ![Produtos novos](verificacao/v74/itens/depois.jpg) |

![Aplicativos fictícios e câmeras do celular](verificacao/v74/apps/depois.jpg)

O telefone de mesa, de mão e de vitrine compartilha a mesma construção. Há moldura, botões, conector, lentes, capinha e dez aplicativos e um controle de canais com quatro estados cada. Os nomes antigos continuam disponíveis. A mão tem um polegar animado. O contato é aproximado e pode falhar conforme a pose. A luz de proximidade depende do enquadramento e da iluminação geral.

A mala ganhou frisos, etiqueta, rodízios e alça extensível. Na mala aberta, o parâmetro de progresso acomoda as peças de roupa e depois estica as cintas. A tampa usa a própria dobradiça. O chão e o pulso orientam a mala puxada, sem cálculo de peso. Há também mochila, TV, notebook, computador, mesa, cadeira, cama, sofá, porta e janela revistos. As imagens de produtos mostram a amostra em três vistas. Ainda falta comprovar cada peça em uso em todas as poses e distâncias.

A [contagem inicial](verificacao/v74/uso.json) cobre 48 projetos fora dos testes. Contou cada referência escrita, sem multiplicar geradores. Entre os itens de mão, foram cinco martelos, cinco malas e quatro celulares. Entre os cenários havia 237 casas simples e 34 carros sedã. Priorizei as queixas e os closes. A revisão de 17/12 cobre os dez tipos restantes encontrados nas mãos dos personagens dos roteiros analisados. Mantive os modelos simples para o perfil econômico. Alguns itens raros do catálogo, sem uso na amostra, continuam com a modelagem anterior. Ainda há poses em que a ferramenta pode atravessar o braço.

Cada linha mostra o modelo leve nas três primeiras imagens e o novo nas três seguintes. Veja a diferença no cabo e na garra do martelo, no formato da pá, na sacola aberta e nos botões do controle.

![Martelo, pá, sacola, microfone e apito](verificacao/v74/maos/comparacao0.jpg)
![Lanterna, mangueira, rolo, controle e chave](verificacao/v74/maos/comparacao1.jpg)

A opção de primeiro plano preserva os interiores da v7.2. A lista de compras acompanha a porta da geladeira, o painel do fogão indica as bocas acesas e a entrada da casa recebe arandela, campainha e tapete. O sedã e o hatch têm limpadores animados com chuva. O detalhe é opcional para manter o custo de ruas e prédios distantes. A galeria mostra geladeira, fogão, casa simples e sedã.

![Comparação de primeiro plano](verificacao/v74/planos/comparacao.jpg)

Os interiores têm acréscimos junto a pisos, janelas, paredes e pontos elétricos. Há desgaste localizado no asfalto e ajuste das escadas no shopping. O corredor da câmera é amostrado em cinco pontos. Isso reduz obstruções e pode deixar passar uma interferência entre amostras. O inspetor do Rust projeta caixas no quadro central e testa obstrução por um raio. Malhas instanciadas e planos parciais intencionais ainda podem enganá-lo.

## Oito provas

| Corpo | Mar | Órbita | Castelo |
|---|---|---|---|
| ![Corpo](verificacao/v74/temas/corpo/folha.jpg) | ![Oceano](verificacao/v74/temas/oceano/folha.jpg) | ![Órbita](verificacao/v74/temas/orbita/folha.jpg) | ![Torre](verificacao/v74/temas/castelo/folha.jpg) |
| Fábrica | Close | Esporte | Cozinha |
| ![Fábrica](verificacao/v74/temas/fabrica/folha.jpg) | ![Celular](verificacao/v74/temas/macro/folha.jpg) | ![Campo](verificacao/v74/temas/esporte/folha.jpg) | ![Cozinha](verificacao/v74/temas/cozinha/folha.jpg) |

Cada pasta contém seu storyboard de dois segundos. As provas de corpo e espaço são ilustrações esquemáticas. Elas expuseram um problema de escala na pista e a perda de um ator no enquadramento. O cálculo aceita tamanho escalar e a câmera em movimento tem a opção de proteger IDs no quadro.

## O que ainda limita uma cena

- O plano de corte próximo da V7 passou de 50 cm para 1,5 cm. A câmera ainda precisa estar do lado certo da superfície.
- O Rust continua recusando seções de pacote acima de 256 MiB. A exportação de cenas com deformação pode dividir o trabalho por cena. Uma única cena grande ainda pode exigir divisão manual.
- Os orçamentos de pares físicos, duração, deformação e grupos levam em conta o custo previsto. Permanecem proteções e simplificação à distância. Não houve ensaio até esgotar os 8 GB.
- O custo de um objeto novo considera faces, lados e cópias. Há perfil de revolução, extrusão, chanfro, espelhamento e tela. Use a [ajuda](tools/ajuda.mjs) no tópico v74. O caminho Rust aceita perfil e qualidade.
- O ritmo sugerido usa 5.993 palavras em 2.164,7 s de 18 vídeos do canal. Planeje 2,8 palavras por segundo. A [análise das referências](REFERENCIAS_V6.md) mostra os intervalos observados. As sugestões sobre gancho, ação e desfecho são hipóteses editoriais. Não há medição de retenção.

## Desempenho no PC do criador

O [interior](verificacao/v74/interior/storyboard.json) e a [cidade](verificacao/v74/cidade/storyboard.json) vêm das cenas 8 e 11 de novidades-v72. Cada amostra contém 60 quadros em 1080 × 1920, 30 fps, perfil ultra e um trabalhador. As colunas de tempo incluem apenas a respectiva operação. A RAM é o pico de memória residente medido por processo, sem somar a memória compartilhada da GPU.

| Amostra | Exportar antes → agora | Desenhar antes → agora | Economia no desenho | RAM do exportador | RAM do Rust |
|---|---|---|---|---|---|
| Interior | 1,537 → 2,158 s | 20,185 → 15,624 s | 22,6% | 159 → 159 MB | 683 → 669 MB |
| Cidade | 8,685 → 8,861 s | 18,189 → 17,037 s | 6,3% | 984 → 992 MB | 1.305 → 1.294 MB |

Exportar e desenhar juntos levaram 21,72 → 17,78 s no interior e 26,87 → 25,90 s na cidade. Os dois tempos e os dois picos do processo mais pesado caíram. O exportador da cidade cresceu 8 MB. O ganho de 20% no desenho só apareceu no interior com a configuração de menor memória. São ensaios curtos e a carga do computador varia. Não extrapole esse tempo para um filme inteiro.

O custo do cálculo de sombras de contato caiu de 187,3 para 60,6 ms por quadro no interior e de 87,7 para 53,0 ms na cidade. A integração da V7 em qualidade máxima usa meia largura e meia altura e nove amostras configuradas. A reconstrução usa normais e profundidade de resolução inteira. Reflexos e desfoque continuam ativos. O desfoque reutiliza o alvo das normais. O mapa das sombras diretas se adapta à saída, de 4.096 para 2.816 por lado nestes testes. Isso pode suavizar detalhes de sombra muito pequenos. A leitura de volta da GPU usa dois quadros em espera quando cada um ocupa pelo menos 7 MiB.

| Medições brutas | Base | Só integração menor | Nove amostras e mapa 4096 | Mapa adaptado com fila de três | Final com fila de dois |
|---|---|---|---|---|---|
| Interior | [20,19 s](verificacao/v74/interior-antes.json) | [19,95 s](verificacao/v74/interior-intermediario.json) | [14,57 s](verificacao/v74/interior-4096.json) | [13,27 s e 684 MB](verificacao/v74/interior-depois.json) | [15,62 s e 669 MB](verificacao/v74/interior-fila.json) |
| Cidade | [18,19 s](verificacao/v74/cidade-antes.json) | [17,54 s](verificacao/v74/cidade-intermediario.json) | [16,55 s](verificacao/v74/cidade-4096.json) | [13,72 s e 1.311 MB](verificacao/v74/cidade-depois.json) | [17,04 s e 1.294 MB](verificacao/v74/cidade-fila.json) |

## Verificação

A cópia local da v7.3 ficou no commit eb2d0dd antes das edições. O Rust recompilado passou nos 53 testes em modo release. Os pixels de uma cena de teste com mala e celular coincidiram em seis versões, de V1 a V6. Veja os hashes [anteriores](verificacao/v74/legado/antes.json) e [atuais](verificacao/v74/legado/depois.json). Essa amostra não garante identidade de cada quadro dos 51 projetos antigos. Os 51 validaram na conferência de roteiro.

A [auditoria](verificacao/v74/auditoria-depois.json) passou de 1.199 para 1.202 objetos após o registro da torre e das duas peças de cena do filme. Permaneceu com 496 achados, nenhum grave. Há 292 ocorrências de faces sobrepostas. As maiores pendências continuam nos prédios e no hotel. A regra de apoio conflita com a origem de certas peças articuladas da biblioteca. Não alterei essas origens às cegas.

## Som e escuta

A [página de prévias](catalog/sons/index.html) permite comparar passos, zíper, tecido, vidro, toque, buzina e os demais sons sintetizados. A posição estimada da fonte, o material, a distância e o tipo de cômodo guiam a mixagem. A música abaixa na fala e admite pausas e acentos por cena. Sons antigos ainda podem ficar no centro. O panorama não acompanha continuamente toda trajetória durante um som longo.

O ensaio separado com locução de arquivo chegou a −14,1 LUFS e −2,2 dBTP em WAV. A opção de áudio desativado impede que um arquivo de voz esquecido na pasta volte a tocar no vídeo. Escuta humana ainda necessária para avaliar timbre, emendas, legibilidade da voz em outros projetos e equilíbrio entre música e efeitos. Os números e o espectrograma não avaliam isso.

## Conferência da entrega

O check completo de 16/12 passou de dez falhas para nove. A leitura obrigatória agora soma 13.665 bytes. Restaram oito avisos de apoio, em antena do pedágio, asa externa, guindaste da balsa, eixo do caminhão, ilha e oceano, contando as variantes, e o teste agregado da biblioteca. Os outros 35 módulos V7 do check passaram. Não apareceu uma falha nova. Os 52 projetos presentes na entrega, incluindo a vitrine, validaram. Uma leitura concorrente tinha encontrado uma pasta de teste durante sua remoção. A nova execução, sem o teste temporário, terminou com zero falhas.

Em 17/12, depois da renderização, acrescentei os dez itens de mão e os detalhes opcionais de primeiro plano. As duas galerias passaram pelo validador e pelo Rust. Os testes de produtos, primeiro plano, composição, limites, som e ritmo passaram juntos em uma cópia do código da versão, sem as mudanças de outro vídeo em andamento. O catálogo foi gerado nessa mesma cópia. Os números do check completo, da auditoria e dos tempos são os da rodada anterior a esse complemento. O filme não usa os dez acessórios extras nem a opção de primeiro plano. Os tempos e a auditoria não medem o custo de ativá-la.

### O controle que trocava o mundo de canal

O [filme original](projects/novidades-v74/render/video.mp4) tem 32 cenas, 102,9 s e 3.087 quadros a 30 fps. O arquivo de 67.296.648 bytes combina H.264 vertical de 1080 × 1920 e AAC estéreo. A edição tem 66 trechos de [legenda](projects/novidades-v74/legendas.srt). A locução de trabalho usada antes da mudança de orientação deixou as marcações de tempo, mas não entrou na mixagem. Nenhum crédito de voz pago foi usado.

| Exportação | Desenho | Áudio | Montagem | Capa automática | Folha e inspeção | Total do kit |
|---|---|---|---|---|---|---|
| 64,7 s | 326,7 s | 13,4 s | 3,8 s | 1,3 s | 50,4 s | **460,6 s (7 min 41 s)** |

Medição do render em HD, sem reaproveitar a exportação e com um trabalhador. O total inclui outras tarefas do kit. A comparação com a versão anterior está nas amostras de interior e cidade. Não há um tempo v7.3 para esta história.

O script de renderização gravou a cópia em **D:\Videos & ferramentas\Videos\O controle que trocava o mundo de canal - Engine LPMM 7.4.mp4**. Os [dois SHA-256](verificacao/v74/sha256.txt) conferiram depois da cópia e novamente no dia seguinte. O FFmpeg leu e decodificou do disco D todas as imagens e o áudio, com parada em caso de erro. Terminou sem erro. Consulte as [propriedades](verificacao/v74/ffprobe.json) e a [medição no arquivo entregue](verificacao/v74/medicao-filme.json).

O áudio final teve **−14,2 LUFS, pico real de −1,6 dBTP e variação de volume de 2,9 LU**. O [registro de 133 entradas de som](verificacao/v74/sons-filme.json) inclui efeitos e ambientes. Ouça especialmente de 37 a 50 s, do zíper ao retorno dos passos e do motor após a pausa, e a passagem da praia ao primeiro plano no fim. Não confirmei de ouvido a naturalidade dessas entradas. Não há voz final para medir a inteligibilidade.

![Espectrograma do filme com a pausa antes da entrada dos sons da rua](verificacao/v74/espectrograma.png)

### Revisão e capa

Antes da mudança de orientação houve uma rodada com os três focos de crítica. A revisão direta das 21 tiras orientou os últimos ajustes. O telefone voltou a mostrar a tela na palma, os toques passaram a acompanhar os botões, o pagamento volta à conversa, a bateria preserva o estado e a volta ao primeiro plano foi alinhada. [Vitrines](AGENTE.md) agora passam por revisão direta. Para vídeos que pedem críticos, a configuração indica Haiku com esforço baixo ou o menor modelo disponível com visão.

| Primeira montagem | Revisão | HD |
|---|---|---|
| ![Prévia inicial](verificacao/v74/filme-inicial.jpg) | ![Primeira rodada](verificacao/v74/critica-1.jpg) | ![Quadros finais](verificacao/v74/filme-final.jpg) |

A [validação](verificacao/v74/valid-filme.json) sugeriu mais movimento nas cenas 3 e 12. Mantive o toque no falso telefone e as roupas entrando na mala. Conferi também as seis imagens sinalizadas no HD. Os fundos simples de dois closes e do espaço são intencionais. O ônibus é a fonte do motor e o polvo está suspenso na água nas duas aparições. O aviso do inspetor sobre flutuação não considera que o animal nada.

| Quadro automático | Capa escolhida |
|---|---|
| ![Quadro](verificacao/v74/capa-quadro.png) | ![Capa da história](projects/novidades-v74/capa.png) |

A [capa](verificacao/v74/capa/storyboard.json) é uma cena própria da engine. Foi salva no projeto e em render. A cópia na raiz do projeto sobrevive a uma nova renderização. A [postagem](projects/novidades-v74/postagem.md) está preparada. Nada foi publicado.
