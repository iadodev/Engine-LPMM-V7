# MundoModelado Render Studio

Painel web local para **preparar a narração, gerar os arquivos e renderizar os vídeos** sem digitar comandos.
Ele não tem engine própria: cada botão chama os comandos reais do kit (`tools/voz.mjs`, `tools/esboco.mjs`,
`tools/validar.mjs`, `tools/video.mjs` / `tools/render.mjs`) e mostra o que eles informam.

## Iniciar

```bash
npm install          # primeira vez
npm run studio       # abre em http://localhost:8787
```

- Se a porta 8787 estiver ocupada, o Studio usa a próxima livre (8788, 8789…) e mostra o endereço certo no terminal.
- Outra porta: `npm run studio -- --porta 9000`.
- **No celular (mesma rede Wi-Fi):** `npm run studio -- --rede` (ou `npm run app-celular`). O terminal mostra um endereço
  com código, ex.: `http://192.168.0.12:8787/?c=K7Q2XM`. Abra no Chrome do celular. Sem o código, o aparelho não acessa
  nada (o código fica em `.voz/servidor.json`; para trocar, apague esse arquivo).
- **Onde roda:** a voz e o render acontecem **no computador que executa o Studio**. O celular só controla e assiste.

## Fluxo (as cinco seções da página)

| Seção | O que faz | Comando real |
|---|---|---|
| **A. Projeto** | escolhe um projeto ou cria um novo; edita o roteiro (`narracao.txt`); abre um `.txt` ou copia o roteiro de outro projeto | `tools/novo-projeto.mjs` |
| **B. Narração** | escolhe o provedor e a voz e gera; ou importa um áudio gravado; ouve o resultado e mostra a duração real (medida pelo ffprobe) | `tools/voz.mjs gerar` · `tools/voz.mjs importar` |
| **C. Preparação** | confere os arquivos, cria o esboço do storyboard (se não houver) e valida | `tools/esboco.mjs` · `tools/validar.mjs --corrigir` |
| **D. Renderização** | prévia (480×854) ou vídeo final (1080×1920), com a etapa e os quadros reais, tempo decorrido e cancelamento | `tools/video.mjs` |
| **E. Resultados** | assiste ao vídeo e à prévia, baixa MP4, capa, legendas e auxiliares | arquivos de `projects/<nome>/render/` |

Os vídeos ficam salvos em `projects/<nome>/render/` mesmo depois de fechar o navegador.

## Arquivos que o painel produz (os mesmos da engine)

| Arquivo | Quem gera | Obrigatório? |
|---|---|---|
| `narracao.txt` | você (seção A) | para gerar a voz |
| `narracao.wav` ou `narracao.mp3` | voz (Kokoro/RVC = wav, ElevenLabs = mp3, importado = wav) | não (sem ele, vídeo sem voz) |
| `narracao.falado.txt` | voz (números por extenso) | não |
| `palavras.json` — `[{palavra, inicio, fim}]` | voz (legendas, boca, `legendas.srt`) | não (sem ele, sem legendas) |
| `frases.json` — `[{n, texto, inicio, fim}]` | voz (tempo das cenas) | não (o esboço estima) |
| `voz.json` | voz (provedor, áudio, duração; `"tempos": "estimados"` no áudio importado sem Whisper) | não |
| `storyboard.json` | esboço (seção C) ou você/o agente | **sim** |
| `render/previa.mp4`, `render/video.mp4`, `render/capa.png`, `render/legendas.srt`, `render/folha.jpg` | render | saídas |

Num projeto que **já tem** storyboard, a preparação **não mexe nas cenas**: só aponta `"audio"` para a narração que existe
e valida. Para recriar o esboço, marque a opção (o anterior fica em `storyboard.anterior.json`).

## Vozes

| Provedor | Quando aparece como disponível |
|---|---|
| **Kokoro (grátis)** | depois de `npm run voz -- instalar` (ou do botão “Instalar voz grátis…”, que pede confirmação: baixa ~0,5–1 GB para `.voz/`) |
| **ElevenLabs (paga)** | com `ELEVENLABS_API_KEY` no `.env` e uma voz escolhida. O painel pede concordância antes de enviar o texto. A chave nunca aparece na página |
| **Voz personalizada (RVC)** | com o Applio instalado e uma voz treinada (o treino é feito pelo terminal, com autorização do dono da voz: `docs/voz-personalizada.md`) |
| **Importar áudio** | sempre. O roteiro precisa ser o texto exato do áudio. Com a voz grátis instalada, os tempos vêm do Whisper; sem ela, são **estimados** pelas pausas do áudio e o painel avisa |

## Validação: erros técnicos × regras de qualidade

O validador do kit separa dois tipos de problema:
- **Erros técnicos** (nome que não existe, tempos inválidos, áudio ausente…): bloqueiam tudo.
- **Regras de qualidade do canal** (cada cena com pelo menos 2 tipos de animação; estrutura “erros até a perfeição” com erro
  e acerto na tela): o esboço automático **não** passa nelas, porque as cenas ainda estão vazias. Nesse caso a preparação
  termina “com pendências”, a **prévia pode sair como rascunho** (o render real, após confirmação) e o **vídeo final fica
  bloqueado** até as cenas serem preenchidas em `storyboard.json` (receitas, objetos, ações — ou peça ao agente).

## Segurança

- Por padrão o servidor escuta só em `127.0.0.1` (só este computador).
- Modo rede: código de pareamento obrigatório (8 tentativas erradas por minuto, depois bloqueia).
- O cabeçalho `Host` é conferido e toda ação exige o cabeçalho `X-Studio` (outro site aberto no navegador não consegue disparar ações).
- Nenhuma rota executa comando livre: só os scripts fixos do kit, com nome de projeto validado (`[a-z0-9_-]`).
- Arquivos só de `web/` e de `projects/<nome>/` (sem `..`, sem `.env`, sem `.voz`, sem o cache do render).
- Uma tarefa pesada por vez; um pedido duplicado recebe “Já existe uma tarefa em andamento”.
- Cancelar derruba o processo inteiro (Chromium, ffmpeg, Python) e apaga só os pedaços provisórios; roteiro, áudio e
  storyboard não são tocados, e o vídeo anterior continua inteiro (o MP4 novo é gravado num arquivo provisório e só
  substitui o antigo no fim).

## Resolução de problemas

| Sintoma | O que fazer |
|---|---|
| “Não consegui iniciar o Render Studio” | Rode `npm install` na pasta do kit. Confira `node -v` (18 ou mais novo). |
| Selo vermelho “falta: FFmpeg” | Instale o ffmpeg e deixe no PATH (Windows: `winget install ffmpeg`; macOS: `brew install ffmpeg`; Linux: `sudo apt install ffmpeg`). Reinicie o Studio. |
| Selo vermelho “falta: Navegador” | Instale Chrome, Edge, Brave ou Chromium, ou defina `CHROME_PATH` com o caminho do executável. |
| A porta 8787 está ocupada | O Studio usa a próxima livre e mostra o endereço; ou escolha: `npm run studio -- --porta 9000`. |
| Kokoro “indisponível” | Instale a voz grátis (botão ou `npm run voz -- instalar`). Precisa do Python 3.9–3.12. |
| ElevenLabs “indisponível” | Copie `.env.example` para `.env` e preencha `ELEVENLABS_API_KEY`; escolha a voz com “Listar vozes da conta”. |
| Legendas um pouco fora do lugar | Áudio importado sem Whisper (tempos estimados). Instale a voz grátis e importe de novo. |
| “O vídeo final só sai com o storyboard aprovado” | O esboço está com cenas vazias. Preencha as cenas (receitas, objetos, ações) e clique em “Só validar”. |
| “O texto da narração mudou depois que a voz foi gerada” | Gere a voz de novo; depois, se o número de frases mudou, recrie o esboço. |
| A página perdeu a conexão | O render continua no computador. A página reconecta sozinha e mostra o estado atual (pode recarregar). |
| O celular não abre o endereço | Mesma rede Wi-Fi; Studio iniciado com `--rede`; no Windows, permita o Node.js no Firewall. |
| Render muito lento | Normal sem placa de vídeo (~2–3 s por quadro em 1080p). Use a prévia para conferir; o final reaproveita o cache; “Qualidade: média” acelera ~40%. |
