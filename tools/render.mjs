// Render do vídeo: abre o player num Chrome/Edge/Chromium sem janela, desenha cada quadro e junta com o ffmpeg.
//
//   node tools/render.mjs projects/<nome>              → render/video.mp4 (1080×1920) + legendas.srt
//   node tools/render.mjs projects/<nome> --previa     → render/previa.mp4 (480×854, rápido)
//   node tools/render.mjs projects/<nome> --folha      → render/folha.jpg: UMA imagem com todas as cenas (para conferir)
//   node tools/render.mjs projects/<nome> --quadros     → 2 PNGs por cena em render/quadros/ + a folha
//   node tools/render.mjs projects/<nome> --conferir   → inspetor: quadros suspeitos (tela vazia/escura, principal cortado, quem fala
//                                                        de costas, texto na legenda, flutuando, câmera dentro, cena parada, objeto citado
//                                                        ausente) → render/inspecao.json + folha-problemas.jpg; --corrigir conserta o mecânico
//   node tools/render.mjs projects/<nome> --capa 1.2   → render/capa.png (instante 1.2 s)
//   opções: --de S --ate S | --qualidade basica|media|alta|maxima | --perfil economico|equilibrado|alto|ultra | --trabalhadores N | --sem-cache | --sem-som | --cpu | --saida arq.mp4
//
// Como cada quadro só depende do tempo, o vídeo é dividido em pedaços renderizados em paralelo e guardados
// em render/cache/: ao mudar uma cena, só ela é feita de novo.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer } from './serve.mjs';
import { acharNavegador } from './navegador.mjs';
import { prepararStoryboard } from '../engine/padroes.js';
import { normalizarPerfil, PERFIS } from '../engine/desempenho.js';
import { prepararAudio } from './som/audio.mjs';
import { etapa } from './etapas.mjs';
import { formatarCompacto, tamanhoSaida } from './formato.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const valor = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const comValor = ['saida', 'capa', 'de', 'ate', 'qualidade', 'trabalhadores', 'perfil'];
const projetoArg = args.find((a, i) => !a.startsWith('--') && !comValor.includes(args[i - 1]?.replace(/^--/, '')));
if (!projetoArg) {
  console.error('Uso: node tools/render.mjs projects/<nome> [--previa | --folha | --quadros | --conferir | --capa T] [--de S --ate S]');
  process.exit(1);
}
const projeto = projetoArg.replace(/\\/g, '/').replace(/\/$/, '');
const pasta = path.join(raiz, projeto);
const lerJSON = (arq, padrao = null) => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return padrao; } };
const bruto = lerJSON(path.join(pasta, 'storyboard.json'));
if (!bruto) { console.error(`Não achei (ou não li) ${projeto}/storyboard.json.`); process.exit(1); }
const palavras = lerJSON(path.join(pasta, bruto.palavras || 'palavras.json'), []);
const frases = lerJSON(path.join(pasta, 'frases.json'), []);
const canal = bruto.creditos === false ? null : lerJSON(path.join(raiz, 'config', 'canal.json'));
const { sb } = prepararStoryboard(bruto, { frases, palavras, canal, lerArquivo: (n) => fs.readFileSync(path.join(pasta, n), 'utf8') });

const navegador = acharNavegador();
if (!navegador) { console.error('Não encontrei Chrome, Edge, Brave ou Chromium. Instale um deles ou defina CHROME_PATH.'); process.exit(2); }
if (spawnSync('ffmpeg', ['-version']).status !== 0) { console.error('O ffmpeg não está instalado (ou não está no PATH). Instale-o e tente de novo.'); process.exit(2); }

const previa = flag('previa');
const folha = flag('folha') || flag('quadros') || flag('conferir');
const { W, H } = tamanhoSaida(sb.formato, previa);
const fps = previa ? Math.min(sb.formato.fps, 24) : sb.formato.fps;
const qualidade = valor('qualidade') || (previa ? 'media' : sb.qualidade || 'alta');
// V4: perfil de desempenho fixo (o vídeo precisa sair igual em qualquer máquina): --perfil, "desempenho.perfil" ou, na versão 4,
// "equilibrado" na prévia e "alto" no final. Projetos antigos sem perfil continuam com a "qualidade" da V3.
const perfilPedido = normalizarPerfil(valor('perfil') || bruto.desempenho?.perfil || (sb.versao >= 4 ? (previa ? 'equilibrado' : 'alto') : null));
const perfil = perfilPedido === 'auto' ? (previa ? 'equilibrado' : 'alto') : perfilPedido;
// V5: orçamento do perfil (desenhos por quadro) e teto da memória JS da página (passou → a página é reaberta entre pedaços)
const orc = PERFIS[perfil || 'alto'].orcamento;
const tetoJS = Number(valor('teto-mb')) || orc.memoriaJS;
const urlQualidade = (q) => (perfil ? `&perfil=${perfil}${valor('qualidade') ? `&qualidade=${q}` : ''}` : `&qualidade=${q}`);
const duracao = sb.duracao;
const de = Number(valor('de') ?? 0);
const ate = Math.min(Number(valor('ate') ?? duracao), duracao);
const saidaDir = path.join(pasta, 'render');
fs.mkdirSync(saidaDir, { recursive: true });
const rel = (a) => path.relative(raiz, a).replace(/\\/g, '/');

// número de abas em paralelo (cada aba usa um núcleo; deixa folga para o ffmpeg)
const nucleos = os.cpus().length;
// cada navegador usa ~0,5–0,8 GB: limita também pela memória livre (celular/nuvem com pouca RAM não trava)
const porMemoria = Math.max(1, Math.floor(os.freemem() / (0.8 * 1024 ** 3)));
const trabalhadores = Math.max(1, Number(valor('trabalhadores')) || Math.max(1, Math.min(4, Math.floor(nucleos / 2), porMemoria)));

const { server, port } = await startServer(0);
// cada trabalhador usa um navegador próprio (cada um com o seu processo de vídeo = paralelismo de verdade)
const lancar = () => puppeteer.launch({
  executablePath: navegador,
  headless: 'new',
  args: [
    '--no-sandbox', '--hide-scrollbars', '--mute-audio', '--ignore-gpu-blocklist', '--enable-webgl',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    ...(flag('cpu') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-unsafe-swiftshader']),
    `--window-size=${W},${H}`,
  ],
  defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
});
const navegadores = [];
const browser = await lancar();
navegadores.push(browser);

async function abrirPagina(w = W, h = H, q = qualidade, b = browser) {
  const page = await b.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.error('[página]', m.text()); });
  // conta as chamadas de desenho direto no WebGL (para a linha de orçamento)
  await page.evaluateOnNewDocument(() => {
    window.__desenhos = 0;
    for (const P of [window.WebGL2RenderingContext?.prototype, window.WebGLRenderingContext?.prototype].filter(Boolean)) {
      for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const o = P[f];
        if (o) P[f] = function (...a) { window.__desenhos++; return o.apply(this, a); };
      }
    }
  });
  await page.goto(`http://127.0.0.1:${port}/engine/player.html?projeto=${projeto}&render=1&w=${w}&h=${h}${urlQualidade(q)}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__pronto === true || window.__erro', { timeout: 180000 });
  const erro = await page.evaluate('window.__erro');
  if (erro) throw new Error(erro);
  return page;
}
async function fechar(code = 0) { for (const b of navegadores) await b.close().catch(() => {}); server.close(); process.exit(code); }
const rodarFF = (a) => new Promise((res, rej) => { const p = spawn('ffmpeg', a, { stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; p.stderr.on('data', (d) => { e += d; }); p.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg: ${e.split('\n').slice(-4).join(' ')}`)))); });

// medições de qualidade de um quadro (no navegador): tela uniforme/escura e texto fora da área segura
const MEDIR = `(() => {
  const c = document.getElementById('tela'); const p = document.createElement('canvas'); p.width = 36; p.height = 64;
  const g = p.getContext('2d'); g.drawImage(c, 0, 0, 36, 64); const d = g.getImageData(0, 0, 36, 64).data;
  let s = 0, s2 = 0, n = 0; const hist = new Map();
  for (let i = 0; i < d.length; i += 4) { const l = 0.2126*d[i] + 0.7152*d[i+1] + 0.0722*d[i+2]; s += l; s2 += l*l; n++; const k = (d[i]>>4)+'-'+(d[i+1]>>4)+'-'+(d[i+2]>>4); hist.set(k, (hist.get(k)||0)+1); }
  const media = s/n, desvio = Math.sqrt(Math.max(0, s2/n - media*media)); const dominante = Math.max(...hist.values())/n;
  const H = innerHeight; const fora = [...document.querySelectorAll('.texto, .elemento')].filter((e) => e.style.display !== 'none' && e.offsetParent !== null && !e.classList.contains('vinheta') && !e.classList.contains('divisoria'))
    .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && (r.top < H*0.055 || r.bottom > H*0.84)).length;
  return { media, desvio, dominante, fora };
})()`;

// --corrigir (com --conferir): consertos mecânicos do inspetor, só no que está escrito no storyboard original
// (posição 3D → chão, giro de quem fala, texto para cima, câmera geral/média). Guarda a versão anterior em render/.
function corrigirStoryboard(achados) {
  const feitos = [];
  const fonte = JSON.parse(fs.readFileSync(path.join(pasta, 'storyboard.json'), 'utf8'));
  const achar = (c, id) => {
    for (const k of ['objetos', 'personagens']) { const x = (c[k] || []).find((o) => o.id === id) || (fonte.mundo?.[k] || []).find((o) => o.id === id); if (x) return x; }
    return null;
  };
  const camMexida = new Set();
  for (const p of achados) {
    const k = p.conserto;
    const c = fonte.cenas?.[p.cena];
    if (!k || !c) continue;
    const onde = `cena ${p.cena + 1}`;
    if (k.tipo === 'chao') {
      const o = achar(c, k.alvo);
      if (o && Array.isArray(o.pos) && o.pos.length === 3) { o.pos = [o.pos[0], o.pos[2]]; feitos.push(`${onde}: "${k.alvo}" no chão`); }
    } else if (k.tipo === 'giro') {
      const o = achar(c, k.alvo);
      if (o && !o.movimentos?.length && !o.viraPara && o.giro !== k.giro) { o.giro = k.giro; feitos.push(`${onde}: "${k.alvo}" de frente ("giro": ${k.giro})`); }
    } else if (k.tipo === 'texto_alto') {
      const tx = (c.textos || []).find((x) => String(x.texto ?? '').trim() === k.texto);
      if (tx && tx.y !== 0.2) { delete tx.pos; tx.y = 0.2; feitos.push(`${onde}: texto "${k.texto.slice(0, 20)}" subiu`); }
    } else if (k.tipo === 'camera_frente') {
      const cam = c.camera;
      if (cam && typeof cam === 'object' && cam.angulo != null) { delete cam.angulo; camMexida.add(p.cena); feitos.push(`${onde}: câmera de frente para "${k.alvo}"`); }
    } else if (k.tipo.startsWith('camera_') && !camMexida.has(p.cena)) {
      const plano = k.tipo === 'camera_medio' ? 'medio' : 'geral';
      const cam = c.camera;
      if (typeof cam === 'string' || !cam) c.camera = fonte.versao >= 5 ? `${plano}:${k.alvo}` : { tipo: 'enquadrar', alvo: k.alvo, plano };
      else if (typeof cam === 'object' && !Array.isArray(cam) && (cam.tipo || 'enquadrar') === 'enquadrar') {
        cam.plano = plano; cam.alvo ??= k.alvo; delete cam.olhaDesloca;
        if (k.tipo === 'camera_angulo') cam.angulo = (cam.angulo || 0) + 40;
      } else continue; // câmera fixa/travelling/chaves: escrita à mão, não mexe
      camMexida.add(p.cena);
      feitos.push(`${onde}: câmera ${plano} em "${k.alvo}"`);
    }
  }
  if (feitos.length) {
    fs.copyFileSync(path.join(pasta, 'storyboard.json'), path.join(saidaDir, 'storyboard.antes-inspetor.json'));
    fs.writeFileSync(path.join(pasta, 'storyboard.json'), fonte.versao >= 5 ? formatarCompacto(fonte) : JSON.stringify(fonte, null, 1));
  }
  return feitos;
}

try {
  // ---------- capa ----------
  if (valor('capa') !== undefined) {
    const page = await abrirPagina();
    const t = Number(valor('capa'));
    await page.evaluate((x) => window.renderAt(x), t);
    const arq = valor('saida') || path.join(saidaDir, 'capa.png');
    await page.screenshot({ path: arq, type: 'png' });
    console.log(`Capa: ${rel(arq)} (${t}s).`);
    await fechar(0);
  }

  // ---------- folha de quadros (+ quadros individuais, + conferência com o inspetor V5) ----------
  if (folha) {
    const fw = 270;
    const fh = 480;
    const individuais = flag('quadros');
    const conferir = flag('conferir');
    const page = await abrirPagina(individuais ? W : fw * 2, individuais ? H : fh * 2, individuais ? qualidade : 'media');
    const dir = path.join(saidaDir, 'quadros');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'folha-'));
    const achados = []; // { cena, t, tipo, msg, conserto?, arq }
    const anotar = (i, t, arq, a) => { if (!achados.some((q) => q.cena === i && (q.msg === a.msg || (a.conserto && q.tipo === a.tipo && q.conserto?.alvo === a.conserto.alvo)))) achados.push({ cena: i, t: +t.toFixed(2), ...a, arq }); };
    let n = 0;
    for (const [i, c] of sb.cenas.entries()) {
      const tempos = individuais || conferir ? [c.inicio + Math.min(0.4, (c.fim - c.inicio) * 0.15), (c.inicio + c.fim) / 2] : [(c.inicio + c.fim) / 2];
      const arqs = [];
      for (const [j, t] of tempos.entries()) {
        await page.evaluate((x) => window.renderAt(x), t);
        const nome = `cena${String(i + 1).padStart(2, '0')}_${j === 0 && tempos.length > 1 ? 'inicio' : 'meio'}.png`;
        const arq = path.join(individuais ? dir : tmp, nome);
        await page.screenshot({ path: arq, type: 'png' });
        arqs.push(arq);
        if (conferir) {
          const m = await page.evaluate(MEDIR);
          const amb = { ...(sb.ambiente || {}), ...(c.ambiente || {}) };
          // no espaço o fundo preto domina a tela de propósito: só acusa se não houver nada
          const vazio = amb.fundo === 'espaco' ? m.desvio < 3 : m.desvio < 7 || m.dominante > 0.72;
          if (vazio) anotar(i, t, arq, { tipo: 'vazio', msg: 'tela quase uniforme (câmera dentro de objeto ou nada na frente) → mude "angulo"/"plano" da câmera ou use "geral:<alvo>".' });
          else if (m.media < 38 && amb.horario !== 'noite' && amb.fundo !== 'espaco') anotar(i, t, arq, { tipo: 'escuro', msg: 'imagem muito escura → "horario": "tarde" ou "luzes" na cena.' });
          if (m.fora) anotar(i, t, arq, { tipo: 'fora', msg: `${m.fora} texto(s)/elemento(s) fora da área segura (topo 6% / base 16%) → tire o "pos" do texto ou encurte.` });
          for (const a of await page.evaluate((x) => window.__inspecionar(x), t)) anotar(i, t, arq, a);
        }
        if (j === tempos.length - 1) fs.copyFileSync(arq, path.join(tmp, `f${String(n++).padStart(3, '0')}.png`));
      }
      if (conferir && tempos.length > 1) {
        for (const a of await page.evaluate((x) => window.__citados(x), tempos[1])) anotar(i, tempos[1], arqs[1], a);
        // por último: deixa a tela com a câmera congelada (o próximo quadro redesenha tudo)
        const mudou = await page.evaluate((a, b) => window.__movimento(a, b), tempos[0], tempos[1]);
        if (mudou < 0.001) anotar(i, tempos[1], arqs[1], { tipo: 'parada', msg: `nada se mexe na cena (${(mudou * 100).toFixed(2)}% da imagem muda) → use uma receita, fluxo, ação, "funcionar" ou movimento.` });
      }
    }
    // ffmpeg novo cai (falha de segmentação) no drawtext sem fontconfig: passa uma fonte do sistema quando houver
    const fonte = ['C:/Windows/Fonts/arial.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf', '/Library/Fonts/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find((f) => fs.existsSync(f));
    const fontArg = fonte ? `fontfile='${fonte.replace(':', '\\:')}':` : '';
    const ladrilhar = async (entrada, qtd, rotulo, saida) => {
      const cols = Math.min(6, qtd);
      await rodarFF(['-y', '-loglevel', 'error', '-framerate', '1', '-i', entrada, '-vf',
        `scale=${fw}:${fh},drawtext=${fontArg}text='${rotulo}':x=8:y=8:fontsize=30:fontcolor=yellow:box=1:boxcolor=black@0.7,tile=${cols}x${Math.ceil(qtd / cols)}:padding=4:color=black`,
        '-frames:v', '1', '-q:v', '4', saida]);
    };
    await ladrilhar(path.join(tmp, 'f%03d.png'), n, '%{eif\\:n+1\\:d}', path.join(saidaDir, 'folha.jpg'));
    console.log(`Folha: ${rel(path.join(saidaDir, 'folha.jpg'))} (${n} cenas numeradas)${individuais ? ` + quadros em ${rel(dir)}` : ''}.`);
    if (conferir) {
      // folha-problemas.jpg: só os quadros suspeitos (cada um com o número da cena)
      const arqsP = [...new Set(achados.map((a) => a.arq))];
      const fp = path.join(saidaDir, 'folha-problemas.jpg');
      fs.rmSync(fp, { force: true });
      for (const [k, a] of arqsP.entries()) {
        const ci = achados.find((x) => x.arq === a).cena;
        await rodarFF(['-y', '-loglevel', 'error', '-i', a, '-vf', `scale=${fw}:${fh},drawtext=${fontArg}text='cena ${ci + 1}':x=8:y=8:fontsize=30:fontcolor=yellow:box=1:boxcolor=black@0.7`, path.join(tmp, `p${String(k).padStart(3, '0')}.png`)]);
      }
      if (arqsP.length) await ladrilhar(path.join(tmp, 'p%03d.png'), arqsP.length, '', fp);
      const corrigidos = flag('corrigir') ? corrigirStoryboard(achados) : [];
      fs.writeFileSync(path.join(saidaDir, 'inspecao.json'), JSON.stringify({ quando: new Date().toISOString(), cenas: sb.cenas.length, quadros: sb.cenas.length * 2,
        imagensParaAbrir: arqsP.length, problemas: achados.map(({ arq, ...a }) => ({ ...a, cena: a.cena + 1 })), corrigidos }, null, 1));
      if (achados.length) console.log(`Suspeitos (abra só ${rel(fp)}, ${arqsP.length} imagem(ns)):\n- ${achados.map((a) => `cena ${a.cena + 1} (${a.t.toFixed(1)}s): ${a.msg}`).join('\n- ')}`);
      else console.log('Inspeção: nada suspeito (0 imagens para abrir).');
      for (const c of corrigidos) console.log(`Corrigido: ${c}`);
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    await fechar(0);
  }

  // ---------- vídeo: pedaços por cena, em paralelo, com cache ----------
  const hashArq = crypto.createHash('sha1');
  // varredura recursiva própria (readdirSync com { recursive } só existe a partir do Node 18.17/20)
  const listar = (dir, pre = '') => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((e) => (e.isDirectory() ? listar(path.join(dir, e.name), path.join(pre, e.name)) : e.isFile() ? [path.join(pre, e.name)] : []));
  for (const d of ['engine', 'assets']) {
    for (const f of listar(path.join(raiz, d))) hashArq.update(f).update(fs.readFileSync(path.join(raiz, d, f)));
  }
  const versaoMotor = hashArq.digest('hex').slice(0, 12);
  const global = JSON.stringify([versaoMotor, W, H, fps, qualidade, perfil, sb.desempenho, sb.ambiente, sb.legendas, sb.creditos, sb.visual, sb.progresso, sb.duracao]);
  const f0 = Math.round(de * fps);
  const f1 = Math.round(ate * fps);
  const pedacos = [];
  sb.cenas.forEach((c, i) => {
    const a = Math.max(f0, Math.ceil(c.inicio * fps - 1e-6));
    const b = Math.min(f1, Math.ceil(c.fim * fps - 1e-6));
    if (b <= a) return;
    const ws = palavras.filter((w) => w.fim > c.inicio - 1 && w.inicio < c.fim + 1);
    const anterior = c.transicao === 'continua' ? sb.cenas[i - 1] : null;
    const base = crypto.createHash('sha1').update(global).update(JSON.stringify([c, anterior, ws])).digest('hex').slice(0, 16);
    for (let k = a; k < b; k += 90) pedacos.push({ a: k, b: Math.min(b, k + 90), chave: `${base}_${k}_${Math.min(b, k + 90)}` });
  });
  const cacheDir = path.join(saidaDir, 'cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const semCache = flag('sem-cache');
  const pendentes = pedacos.filter((p) => semCache || !fs.existsSync(path.join(cacheDir, `${p.chave}.mp4`)));
  const total = pendentes.reduce((s, p) => s + p.b - p.a, 0);
  const inicio = Date.now();
  let feitos = 0;
  const orcam = { pior: 0, acima: new Set(), heap: 0, reaberta: 0 };
  // barra de progresso só num terminal de verdade, no Render Studio (MM_ETAPAS) ou com --detalhes: para a IA são dezenas de linhas inúteis
  const comProgresso = process.stdout.isTTY || process.env.MM_ETAPAS === '1' || flag('detalhes');
  const mostrar = () => {
    if (!comProgresso) return;
    const seg = (Date.now() - inicio) / 1000;
    const falta = feitos > 0 ? (seg / feitos) * (total - feitos) : 0;
    process.stdout.write(`\rQuadros ${feitos}/${total} (${Math.round((feitos / Math.max(1, total)) * 100)}%) · ${trabalhadores} em paralelo · faltam ~${Math.round(falta)}s   `);
  };
  etapa('renderizando', `${pedacos.length - pendentes.length} de ${pedacos.length} pedaços no cache · ${total} quadros a desenhar`);
  if (pendentes.length) {
    console.log(`${pedacos.length - pendentes.length} de ${pedacos.length} pedaços já prontos (cache); renderizando ${total} quadros.`);
    const fila = pendentes.slice();
    const trabalhar = async (n) => {
      let b = browser;
      if (n > 0) { b = await lancar(); navegadores.push(b); }
      let page = await abrirPagina(W, H, qualidade, b);
      while (fila.length) {
        const p = fila.shift();
        const arq = path.join(cacheDir, `${p.chave}.mp4`);
        const tmpArq = `${arq}.tmp.mp4`;
        const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
          '-c:v', 'libx264', '-preset', previa ? 'veryfast' : 'medium', '-crf', previa ? '26' : '18', '-pix_fmt', 'yuv420p', '-r', String(fps), tmpArq], { stdio: ['pipe', 'ignore', 'inherit'] });
        const fim = new Promise((res) => ff.on('close', res));
        for (let i = p.a; i < p.b; i++) {
          const n = await page.evaluate((x) => { window.__desenhos = 0; window.renderAt(x); return window.__desenhos; }, i / fps);
          if (n > orcam.pior) orcam.pior = n;
          if (n > orc.desenhos) orcam.acima.add(sb.cenas.findIndex((c) => i / fps < c.fim) + 1 || sb.cenas.length);
          const buf = await page.screenshot({ type: 'jpeg', quality: previa ? 82 : 95, optimizeForSpeed: true });
          if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
          feitos++;
          if (feitos % 15 === 0) mostrar();
        }
        ff.stdin.end();
        if ((await fim) !== 0) throw new Error('o ffmpeg falhou ao gravar um pedaço do vídeo.');
        fs.renameSync(tmpArq, arq);
        const heap = (await page.metrics()).JSHeapUsedSize / 1048576;
        orcam.heap = Math.max(orcam.heap, heap);
        // teto de memória: o player é função de t, então reabrir a página não muda nenhum quadro
        if (heap > tetoJS && fila.length) { await page.close(); page = await abrirPagina(W, H, qualidade, b); orcam.reaberta++; }
      }
      await page.close();
    };
    await Promise.all(Array.from({ length: Math.min(trabalhadores, pendentes.length) }, (_, n) => trabalhar(n)));
    mostrar();
    if (comProgresso) console.log('');
    const ac = [...orcam.acima].sort((a, b) => a - b);
    console.log(`Orçamento ${perfil || 'alto'}: pior quadro ${orcam.pior} desenhos (limite ${orc.desenhos})${ac.length ? ` ⚠ acima na(s) cena(s) ${ac.slice(0, 6).join(', ')}: menos objetos diferentes/vida ou perfil economico` : ''} · memória JS até ${Math.round(orcam.heap)} MB (teto ${tetoJS})${orcam.reaberta ? ` · página reaberta ${orcam.reaberta}×` : ''}`);
  }

  // junta os pedaços e mistura o áudio (narração + música + efeitos)
  etapa('finalizando', 'juntando os pedaços do vídeo');
  const lista = path.join(cacheDir, 'lista.txt');
  fs.writeFileSync(lista, pedacos.map((p) => `file '${path.join(cacheDir, `${p.chave}.mp4`).replace(/'/g, "'\\''")}'`).join('\n'));
  const mudo = path.join(cacheDir, 'mudo.mp4');
  await rodarFF(['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', mudo]);
  const saida = valor('saida') || path.join(saidaDir, previa ? 'previa.mp4' : 'video.mp4');
  if (!flag('sem-som')) etapa('audio', 'narração + música + efeitos (-14 LUFS)');
  const audio = flag('sem-som') ? null : await prepararAudio({ raiz, pasta, sb, palavras, de, ate, saidaDir });
  etapa('finalizando', 'gravando o MP4');
  // grava num arquivo provisório e só troca no fim: se o processo for interrompido, o vídeo anterior continua inteiro
  const parcial = saida.replace(/(\.mp4)?$/i, '.parcial.mp4');
  await rodarFF(['-y', '-loglevel', 'error', '-i', mudo, ...(audio ? [...(de > 0 ? ['-ss', String(de)] : []), '-i', audio.arquivo] : []), '-c:v', 'copy',
    ...(audio ? ['-c:a', 'aac', '-b:a', '192k', '-af', 'apad'] : []), '-t', String(ate - de), '-movflags', '+faststart', parcial]);
  fs.renameSync(parcial, saida);
  // legendas .srt (para subir na plataforma)
  if (palavras.length && !previa) {
    const srt = [];
    let bloco = [];
    const ts = (x) => { const ms = Math.max(0, Math.round((x - de) * 1000)); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
    const fechaBloco = () => { if (bloco.length) { srt.push(`${srt.length + 1}\n${ts(bloco[0].inicio)} --> ${ts(bloco[bloco.length - 1].fim)}\n${bloco.map((w) => w.palavra).join(' ')}\n`); bloco = []; } };
    for (const w of palavras.filter((x) => x.inicio >= de && x.fim <= ate)) { bloco.push(w); if (bloco.length >= 6 || /[.!?…]$/.test(w.palavra)) fechaBloco(); }
    fechaBloco();
    etapa('finalizando', 'gravando as legendas');
    fs.writeFileSync(path.join(saidaDir, 'legendas.srt'), srt.join('\n'));
  }
  const mb = (fs.statSync(saida).size / 1e6).toFixed(1);
  const seg = Math.round((Date.now() - inicio) / 1000);
  console.log(`Pronto: ${rel(saida)} (${W}×${H}, ${fps} fps, ${(ate - de).toFixed(1)}s, ${mb} MB, ${seg}s)${audio ? ` · áudio: ${audio.resumo}` : ' · sem áudio'}.`);
  await fechar(0);
} catch (e) {
  console.error(`
Erro no render: ${e.message}`); if (process.env.DEPURAR) console.error(e.stack);
  await fechar(1);
}
