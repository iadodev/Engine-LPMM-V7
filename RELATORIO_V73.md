# Relatório da V7.3 (Engine LPMM 7.3.0)

A V7.3 continua a V7.2. Tudo o que é novo só liga com `"versao": 7`; V1–V6 renderizam igual.

## O que mudou

| Área | Mudança |
|---|---|
| Assentos | `engine/assentos.js`: uma convenção para a engine toda, `userData.assentos = [{nome, pos, giro, pes, tipo, borda, ...}]` (descrita no topo do arquivo). Os 45 objetos de sentar do catálogo, todos os veículos V7.2 e os móveis das casas V7.2 têm assentos; objetos sem dados explícitos são medidos no modelo (superfície do assento, encosto, frente, número de lugares, chão dos pés). Regras próprias para sofá de canto, privada, cadeira de dentista, camas (beirada), bancos de plataforma e ponto de ônibus, balanço, rede e arquibancada. |
| Sentar | `"assento": {"objeto": "<id>", "n": 0}` em qualquer objeto (as formas `"carro"` e `{"veiculo": ...}` continuam). `"em": "+1.5"` faz andar até a frente do assento e sentar. Clipe `sit` a menos de ~1,1 m de um assento livre encaixa nele, também nos sofás dos cômodos V7. Bacia na superfície, pés no chão por IK, pessoa anda junto com o objeto, nunca duas no mesmo lugar. Clipe de pé de quem está sentado vira o sentado (era o erro do cobrador). |
| Ônibus | Parâmetros `motorista` (todos) e `cobrador` (urbano) sentam uma pessoa sozinha; quem o roteiro põe no lugar tem prioridade. |
| Validador e inspetor | Erro para assento em objeto que não é de sentar, assento inexistente e duas pessoas no mesmo lugar. O inspetor avisa bacia a mais de 3 cm do assento, pé abaixo do chão e coxa ou canela atravessando o assento (aparece na folha do Rust). |
| Shopping | `engine/shopping.js`, fundo `shopping` na V7: 3 andares (0, 5,5 m, 11 m) em volta de um átrio com claraboia, guarda-corpos de vidro, passarelas, 2 escadas rolantes com degraus andando, elevador panorâmico octogonal; piso polido com reflexo, plantas, bancos, quiosques, totens, caixas 24h, placas. 42 lojas inventadas com vitrine, letreiro e estoque (roupa com manequins, calçados, eletrônicos, livraria, brinquedos, farmácia, ótica, esportes, cosméticos, banco). BRASILEIRANAS: letreiro vermelho com letras brancas e logo próprio, corredores de doces, brinquedos, casa e eletrônicos, faixas "QUEIMA TOTAL" e "SÓ HOJE", caixas com esteira. Supermercado. Praça de alimentação: 10 balcões (hambúrguer, pizza, japonês, pastel, açaí, café, frango, PF, tapioca, gelato) e 60 mesas. Cinema: saguão com bilheteria, bombonière, cartazes e telões de horários; sala com poltronas em degraus e porta-copos, tela animada, facho do projetor. 620 lugares de sentar, ~420 pessoas, filas nos balcões. |
| Desempenho do shopping | Zonas de lojas somem de longe e a sala do cinema só aparece com a câmera dentro: 17 a 61 desenhos de cenário no perfil alto (teste falha acima de 300). |
| Otimização | Saída idêntica (pacotes com os mesmos bytes, quadros do Rust com os mesmos pixels). `assets/scenery/desempate72.js` guarda o resultado para entradas iguais (6,7 → 3,2 s no novidades-v72). `tools/exportar-cena.mjs` comprime em outra thread e calcula a parte seguinte enquanto grava a anterior. Rust (`pos.rs`, `desenho.rs`): no ultra o bokeh reaproveita a profundidade do G-buffer (337 → 217 ms por quadro na cidade). `engine/cidade_real.js`: nomes de malha estáveis (antes usavam o uuid aleatório). |

## Tempos (exportação, antes → depois)

| Projeto | Prévia | Final |
|---|---|---|
| novidades-v72 | 47,5 → 31,6 s | 50,0 → 38,4 s |
| novidades-v71b | 23,8 → 17,4 s | 26,4 → 19,8 s |
| exemplo-v5 | 6,4 → 5,7 s | 7,2 → 6,5 s |

O desenho no Rust é ~96% do tempo do vídeo final; ali o ganho é de ~4% no total (~10% nas cenas de cidade).
`node tools/medir-tempo.mjs <projeto> [--previa] [--quadros N]` mede cada etapa.

## Testes

`node tools/check.mjs`: "Tudo certo." `cargo test --release`: 50 passam. Testes novos em `tests/v7/`: assentos72, shopping72,
otimiza72 (exige bytes e pixels iguais com e sem as otimizações).

## Limites conhecidos

- Na banqueta alta a pessoa fica quase de pé (como se senta de verdade numa banqueta de bar).
- O público de fundo (`vida`) ainda não procura assentos sozinho, só quem está no roteiro e o povo do shopping.
- O cinema fica escuro demais com `"horario": "noite"`; use tarde.
- Brilho do sol no piso da praça de alimentação.
- Cada cena do shopping precisa de um personagem animado ou movimento de câmera (regra de densidade de animação).
