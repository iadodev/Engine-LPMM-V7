# Relatório da V7.1 (Engine LPMM 7.1.0)

A V7.1 continua a V7. Tudo o que é novo só liga com `"versao": 7`; V1–V6 renderizam igual (hash dos pacotes conferido).

## O que mudou

| Área | Mudança |
|---|---|
| Marcas em PNG | `queimado`, `ferrugem`, `mofo`, `mancha_agua`, `sujeira`, coloridas, 4 estágios cada (`assets/texturas/marcas`, geradas por `tools/gerar-marcas.mjs`). `"marca"` no objeto: parada ou crescendo, `opacidade`, `estagio`, PNG do projeto. Faces de lado para o projetor ficam de fora (sem riscos esticados). |
| Deformar | `achatar` (pancada com quique, ou devagar com `de`/`ate`), `murchar` (topo desce e enruga), `partir_ao_meio` (metades tombam para os lados), `lascar` (só a quina voa). Validador confere tipos e faixas. |
| Biblioteca | 99 objetos: 41 novos de festa, hospital, mercado e quintal (média de 8,8 peças por objeto, contra 5,9 dos antigos, com triângulos parecidos) e 4 casas (`casa_palafita`, `casa_tabuas`, `predinho`, `casa_em_obra`). |
| Cômodos | `cozinha_restaurante`, `loja_eletronicos`, `sala_de_reuniao`, `vestiario`, `sala_de_servidores`, `atelie_costura` (83 a 148 desenhos por cômodo). Lustres da sala de jantar e da sala de jogos presos no teto. |
| Animações | 10 clips: lavar_louca, trocar_lampada, apertar_cano, assoprar_velas, abrir_presente, cochilar_sofa, procurar_chaves, passar_roupa, pendurar_roupa, esfregar_maos_frio (249 no total). |
| Inspetor | `fundo_vazio`: mede quanto do fundo ficou vazio atrás do personagem (0,4 a 11 ms por cena); grava `<pacote>.fundo-v7.json` e marca a cena na folha. |
| Casa por dentro | Assets animados declaram `userData.mexem`; o resto funde em lote. Objetos animados −53% de desenhos; cozinha 78 → 65; apartamento 112 → 83; triângulos iguais. |
| Rust | Descompressão nova e sha256 em paralelo: abrir o pacote da prévia da rodada 8 caiu de 800 para 245 ms, com os mesmos bytes. `cargo test --release`: 48 de 48. |

## Como conferir
- `npm run check` (todos os testes, incluindo `tests/v7/*71*`, `cenario_vazio` e `rust71`).
- Demo: `projects/demo-v71` (achatar, murchar, partir ao meio, lascar, marcas, cozinha de restaurante, sala de servidores, festa).
- `npm run ajuda -- marca`, `achatar`, `murchar`, `partir`, `lascar`, `festa`, `servidores`.

## Limites conhecidos
- Este relatório foi feito num contêiner sem placa de vídeo e sem Chrome: os quadros finais (Rust e JS) não foram desenhados aqui. A forma das deformações e das marcas foi conferida com um desenho simples por software; vale olhar a demo no seu PC.
- Seções do pacote têm limite de 256 MB: um vídeo longo (perto de 50 s) com muita deformação pode passar disso.
- `partir_ao_meio` e `lascar` mostram o lado de dentro oco, como o `quebrar` da V7 (não há tampa no corte).
- Asset animado novo precisa declarar `mexem`; sem isso ele só não ganha a otimização.
- Os objetos novos da biblioteca ainda não entram sozinhos no detalhamento automático dos cômodos; use pelo nome no storyboard.
