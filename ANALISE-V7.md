# Análise da Engine LPMM V7 (7.0.0) — rodada 8

Testada no PC do criador: Windows 11, 8 GB de RAM, Intel UHD 620, Chrome, ffmpeg 9.1, motor Rust DX12. Tudo com 1 trabalhador.
Zip `engine-lpmm-v7 (1).zip`, aberto numa pasta separada. O kit atual (V6.1) não foi mexido.

## Os 4 erros da análise anterior: todos consertados
1. `npm run testes` agora pula `projects/dia-e-noite` com aviso e termina sem falha. ✔
2. Teste de tempo da física (`tests/v6/fisica.mjs`, item 7): mede de 5 a 15 rodadas e aceita até 1,8×. Passou. ✔
3. `titulo_arco` não é mais acusado de flutuar (marca `noAr`). A `demo-v7` agora sai com "inspeção: 0 imagens para abrir". ✔
4. `package-lock.json` agora tem o nome e a versão certos. ✔

## O que passou nesta versão
- 2030 arquivos: nenhum vazio, nenhum com bytes zerados, todo JSON válido, todo JS com sintaxe OK.
- `npm run check`: tudo certo (leitura obrigatória com 13.951 bytes).
- `npm run testes` (bateria no Chrome): tudo certo.
- Prévias, sem nenhum erro:

| Projeto | Motor | Tempo |
|---|---|---|
| `demo-v7` | JS | 86 s |
| `demo-v7-rodada8` | JS | 74 s |
| `demo-v7-rodada8` | Rust DX12 | 41 s |

- Nas prévias, os quadros do JS e do Rust saem praticamente iguais.
- O código Rust (`rust/src`) é igual ao da versão anterior, que já tinha compilado e passado nos 45 testes do `cargo test`. Não precisei compilar de novo.

## Detalhes visuais na `demo-v7-rodada8` (não são erros de código)
- **Cena das casas:** o `casa_sobrado` fica cortado na borda esquerda, e o rótulo "SOBRADO" aparece pela metade ("OBRADO"). Basta abrir mais a câmera ou trazer as casas para o centro.
- **Cena da sinuca (`sala_de_jogos`):**
  - No começo da cena (perto de 7,6 s) o mascote está de costas para a câmera, e o inspetor não acusou.
  - Um móvel roxo na frente da câmera sai cortado.
  - A parede do fundo está lisa e vazia. A V7 promete cômodo sempre detalhado (detalhe ≥ 0,8).
- O validador dá 3 sugestões nessa demo. São só sugestões, não erros.

## Não testado aqui
- `npm run desempenho` e `npm run galeria`.
- Voz e o vídeo final em 1080×1920.
- Mac e Linux.
