# Relatório da V7.2 (Engine LPMM 7.2.0)

A V7.2 continua a V7.1. Tudo o que é novo só liga com `"versao": 7`; V1–V6 renderizam igual.

## O que mudou

| Área | Mudança |
|---|---|
| Veículos | `assets/scenery/v72_veiculos.js`: carros, ônibus (urbano, escolar, dois andares), van, táxi, jipe, perua, moto e caminhão com interior, vidro `vidro`, retrovisores e assentos (`userData.assentos`). Ônibus urbano: bancos em pares com pegador, corredor, balaústres amarelos, barras com alças, catraca de três braços com cobrador, cabine do motorista, portas com degraus, campainha e letreiro. 15 a 16 desenhos por ônibus, 12 por carro. |
| Vidro e reflexos (Rust) | `rust/src/desenho.rs` e `pos.rs`: vidro transparente com reflexo e reflexos em tela no chão. Ray tracing de verdade precisa de placa de vídeo. |
| Mato | `engine/vegetacao_v72.js`: some a vegetação embaixo de veículos, casas, prédios, plataformas e móveis grandes, também no pacote do Rust. |
| Caminhos | `engine/caminhos.js`: quem anda contorna mesas, móveis e gente; quem para dentro de um móvel para na frente e olha para ele; entra na casa pelo vão da porta (pegadas das paredes e móveis da casa V7.2). O validador avisa quem fica de pé dentro de um móvel. |
| Casas e prédios | `assets/scenery/v72_casas.js`: paredes com espessura, janelas e portas de verdade, cômodos mobiliados, escada, apartamentos acesos à noite, LOD do interior; `portaAberta`, porta abre sozinha se alguém anda para dentro; câmera `"tipo": "janela"`. 5 a 8 desenhos por casa ou prédio. |
| Objetos ocos | `assets/scenery/v72_objetos.js`: geladeira (paredes de 4,5 cm com espuma, prateleiras, gavetas, comida, luz), freezer, fogão, forno, micro-ondas, máquina de lavar, guarda-roupa, armário, cômoda, estante, caixa de papelão e baú (novo). Abrem com `etapa`. `engine/deformar.js`: tampa do corte com furo (só a parede), sem buracos no contorno. |
| Cidade | `engine/cidade_real.js`, fundo `cidade_real`: ruas contínuas até ±640 m, calçadas, faixas, postes a cada 30 m com fios caídos, semáforo animado, bar, supermercado com estacionamento, padaria, farmácia, quadra, praça, ponto de ônibus, trânsito e montanhas. 138 a 336 desenhos no perfil alto. cidade, centro, bairro e rua_comercial usam as mesmas ruas na V7. |
| Favela | `engine/favela.js`, fundo `favela` (e `comunidade` na V7): ~445 casas de tijolo em 12 degraus do morro, lajes, caixas d'água, varais, becos, escadarias, fios e gatos, casas por dentro perto da câmera, 37 moradores (janela, varal, porta, escada, pipa). ~115 desenhos. |
| Animais | `assets/scenery/v72_animais.js`: 20 animais com esqueleto, olhos que piscam, pelagens (`pelagem`), andar com fases certas, `comportamento` pastar, deitado, sentado, bicar, nadar. 1 desenho por animal (antes 7 a 28); rebanho de 60 animais: 1270 → 60 desenhos. |
| Objetos sem erro | `tools/auditar-objetos.mjs` (1120 objetos): 6 malhas do avesso → 0; faces piscando 1289 → ~400 (`assets/scenery/desempate72.js`, também nas casas e veículos V7.2); peças soltas presas em ~50 objetos. |

## Testes

`node tools/check.mjs`: "Tudo certo." `cargo test --release`: 50 passam. Testes novos em `tests/v7/`: veiculos72, vidro72,
colisao72, casas72, objetos72, cidade72, favela72, animais72, auditoria72.

## Limites conhecidos

- Ray tracing aproximado (sem GPU aqui).
- Andares de cima das casas não entram nos caminhos; lojas do térreo do prédio comercial sem porta para a rua.
- Cidade: carros andando só nas ruas paralelas à avenida.
- Animais de V4/V5 (leão, girafa...) e outras aves continuam com o modelo antigo.
