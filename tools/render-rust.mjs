// Render pelo motor Rust (etapa 14 da V5 Rust), atrás de opção explícita:
//   node tools/render-rust.mjs projects/<nome>  [--previa] [--sem-som] [--trabalhadores 1|2] [--encoder auto|qsv|libx264]
// --encoder (só motor rust): auto (padrão) testa h264_qsv no final e
// volta p/ libx264 se falhar; qsv/libx264 forçam. O log declara o usado.
// --trabalhadores 2 (padrão 1): desenha 2 partes/faixas em paralelo (2
// processos do exe + 2 ffmpeg) e 2 lotes da folha. Medido no PC
// (2026-12-07): não compensa — final exemplo ~142→133,7 s com pico de
// RAM 2828 MB, cidade ~44→46,7 s com 3044 MB; por isso o terminal avisa
// "2 trabalhadores no rust quase não ganha tempo e dobra a RAM" quando a
// opção é usada (a opção fica, o padrão continua 1). Acima de 2
// é limitado a 2 (PC de 8 GB). Progresso do exe (stderr, a cada
// quadro) é repassado ao terminal na hora, com prefixo da parte/faixa
// quando há 2 trabalhadores.
// (normalmente chamado por tools/video.mjs --motor rust, depois da validação.)
//
// Caminho, sem Chrome em nenhum passo:
//   1. exporta o pacote .mmcena com tools/exportar-cena.mjs (Node, sem navegador)
//      para render/cache-rust/pacote.mmcena, com CACHE por hash das entradas
//      (projeto fora de render/ + engine/ + assets/ + exportador/camada2d/
//      canvas2d + config/canal.json + package-lock): entrada igual, pacote
//      reaproveitado sem reexportar (sidecar .cache.json com tamanho e
//      sha256 do pacote, conferidos no hit). --sem-cache-pacote força
//      reexportar. Declarado: fonte do sistema usada nos textos do canvas
//      não entra no hash (trocar a fonte do PC não invalida o cache).
//      Na prévia (fps > 24) exporta pacote-previa.mmcena só com os quadros
//      desenhados na prévia (exportar-cena --previa); se o pacote completo
//      já está em cache, a prévia usa ele e o exe subamostra no desenho.
//      Tempos por fase no console (fasesSegundos) e em
//      render/cache-rust/fases-previa.json | fases-final.json;
//   2. roda `mundomodelado-render video` (desenha na GPU e escreve no pipe do
//      ffmpeg) gerando o vídeo mudo em render/cache-rust/;
//   3. junta o áudio reaproveitando tools/som/audio.mjs + ffmpeg aac 192k/
//      faststart, igual ao tools/render.mjs, gravando render/video.mp4 ou
//      render/previa.mp4 (parcial + renomeia: falha não quebra o anterior);
//   4. legendas.srt pela mesma regra do render.mjs (só no final, se há palavras);
//   5. capa.png no final: `desenhar` um quadro (BMP) + ffmpeg BMP→PNG;
//   6. folha.jpg + inspetor sem Chrome (tools/folha-rust.mjs): quadros pelo
//      exe, folha-problemas.jpg e inspecao.json como no fluxo JS.
// A camada 2D e as legendas queimadas entram no pacote (elementos por
// quadro + sprites, tools/camada2d.mjs) e o Rust desenha por cima do 3D.
// O motor JS continua o padrão; nada aqui muda o caminho de hoje.
//
// Em partes (projeto grande, ex.: país de 33 cenas): acima de 6 cenas ou
// 1800 quadros (ou com --em-partes; --sem-partes força o pacote único), o
// exportador grava uma parte por cena em render/cache-rust/partes/
// (parte-NNN.mmcena + partes.json, liberando memória entre cenas), o exe
// desenha parte a parte (1 trabalhador, como sempre) e o ffmpeg concatena
// os mudos com -c copy (mesmo codec/FPS em todas). Projeto pequeno segue
// no pacote único de sempre. Na prévia em partes, a subamostragem de FPS
// arredonda por parte (pode diferir 1 quadro por cena do pacote único).
//
// Onde o executável é procurado, nesta ordem:
//   1. variável de ambiente MM_RENDER_RUST (caminho do exe; se apontar para
//      um arquivo que não existe, erro claro — sem cair para o próximo);
//   2. rust/target/release/mundomodelado-render(.exe) (compilado no PC com
//      COMPILAR-RUST.bat; a entrega não traz .exe pronto).

import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { prepararStoryboard } from '../engine/padroes.js';
import { prepararAudio } from './som/audio.mjs';
import { etapa } from './etapas.mjs';
import { tamanhoSaida } from './formato.mjs';
import { gerarFolhaEInspecao } from './folha-rust.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const erroUso = (msg) => Object.assign(new Error(msg), { codigo: 2 });

// ---------- argumentos (só o que esta fatia sabe fazer; resto recusa claro) ----------
export function analisarArgs(args) {
  const op = { projeto: null, previa: false, semSom: false, trabalhadores: 1, emPartes: null, semCachePacote: false, encoder: 'auto' };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--previa') op.previa = true;
    else if (a === '--sem-som') op.semSom = true;
    else if (a === '--em-partes') op.emPartes = true;
    else if (a === '--sem-partes') op.emPartes = false;
    else if (a === '--sem-cache-pacote') op.semCachePacote = true;
    else if (a === '--detalhes') { /* do video.mjs; aqui só aceita */ }
    else if (a === '--folha' || a === '--conferir' || a === '--quadros') { /* folha/inspetor já rodam sempre no motor rust */ }
    else if (a === '--corrigir') throw erroUso('--corrigir (consertos do inspetor) ainda não existe no motor rust; rode a conferência pelo motor padrão (sem --motor rust) para corrigir.');
    else if (['--perfil','--qualidade'].includes(a)) {
      const v=args[++i];
      const permitidos=a==='--perfil'?['auto','economico','equilibrado','alto','ultra']:['basica','media','alta','maxima'];
      if (!permitidos.includes(v)) throw erroUso(a+' pede '+permitidos.join(', '));
      op[a.slice(2)]=v;
    }
    else if (a === '--encoder' || a.startsWith('--encoder=')) {
      const v = a === '--encoder' ? args[++i] : a.slice('--encoder='.length);
      if (!['auto', 'qsv', 'libx264'].includes(v)) throw erroUso('--encoder pede auto, qsv ou libx264 (auto: final testa h264_qsv e volta p/ libx264).');
      op.encoder = v;
    } else if (a === '--trabalhadores') {
      const v = Number(args[++i]);
      if (!Number.isInteger(v) || v < 1) throw erroUso('--trabalhadores pede um número inteiro >= 1 (o motor rust usa 1 ou 2).');
      op.trabalhadores = v;
    } else if (!a.startsWith('--') && !op.projeto) op.projeto = a;
    else throw erroUso(`opção "${a}" ainda não existe no motor rust (aceitas: --previa, --sem-som, --trabalhadores 1|2, --encoder auto|qsv|libx264, --em-partes, --sem-partes, --sem-cache-pacote). Para ela, use o motor padrão (sem --motor rust).`);
  }
  if(op.perfil && op.qualidade && op.perfil!==({basica:'economico',media:'equilibrado',alta:'alto',maxima:'ultra'})[op.qualidade])throw erroUso('Escolha um perfil ou a qualidade equivalente.');
  if (!op.projeto) throw erroUso('Uso: node tools/render-rust.mjs projects/<nome> [--previa] [--sem-som] [--trabalhadores 1|2]');
  return op;
}

// ---------- executável ----------
export function candidatosExe(raizKit, plataforma = process.platform) {
  const nome = plataforma === 'win32' ? 'mundomodelado-render.exe' : 'mundomodelado-render';
  return [path.join(raizKit, 'rust', 'target', 'release', nome)];
}

export function acharExe(raizKit = raiz, env = process.env, plataforma = process.platform) {
  if (env.MM_RENDER_RUST) {
    const exe = path.resolve(raizKit, env.MM_RENDER_RUST);
    if (!fs.existsSync(exe)) throw new Error(`MM_RENDER_RUST aponta para "${exe}", que não existe. Corrija a variável ou apague-a para usar a busca normal.`);
    return { exe, origem: 'MM_RENDER_RUST' };
  }
  for (const exe of candidatosExe(raizKit, plataforma)) {
    if (fs.existsSync(exe)) return { exe, origem: 'rust/target/release' };
  }
  const nome = plataforma === 'win32' ? 'mundomodelado-render.exe' : 'mundomodelado-render';
  throw new Error(`não achei o ${nome} do motor rust. Procurei: MM_RENDER_RUST e rust/target/release/${nome}. Compile com COMPILAR-RUST.bat na raiz do kit (cargo build --release).`);
}

// ---------- comandos ----------
export function argsVideoExe({ pacote, mudo, largura, altura, previa, de, ate, progressoBase, progressoTotal, encoder = 'auto' }) {
  return ['video', pacote, mudo, String(largura), String(altura),
    ...(previa ? ['--previa'] : []),
    ...(de !== undefined ? ['--de', String(de), '--ate', String(ate)] : []),
    ...(progressoTotal !== undefined
      ? ['--progresso', String(progressoBase || 0), String(progressoTotal)] : []),
    '--encoder', encoder];
}

// teto do motor rust: 2 trabalhadores (8 GB de RAM; padrão continua 1)
export function trabalhadoresEfetivos(op) {
  return Math.min(2, Math.max(1, op.trabalhadores || 1));
}

// aviso ao usar 2 trabalhadores (medido no PC: ganho pequeno/negativo e
// pico de RAM ~2x; a opção fica, o padrão continua 1)
export function avisoTrabalhadores(trabalhadores) {
  return trabalhadores > 1
    ? 'Aviso: 2 trabalhadores no rust quase não ganha tempo e dobra a RAM (medido: final exemplo ~142→133,7 s e 2828 MB; cidade ~44→46,7 s e 3044 MB). O padrão continua 1.'
    : null;
}

// total de quadros do storyboard na FPS cheia (mesma conta do exportador)
export function totalQuadrosStoryboard(sb) {
  const fps = sb.formato.fps;
  return sb.cenas.reduce((soma, c) => soma
    + Math.max(0, Math.ceil(c.fim * fps - 1e-6) - Math.ceil(c.inicio * fps - 1e-6)), 0);
}

// quadros desenhados de uma faixa (prévia subamostra como o exe:
// n = round(len * min(fps,24)/fps), no mínimo 1)
export function quadrosDesenhadosFaixa(quantidade, previa, fps) {
  if (!previa || fps <= 24) return quantidade;
  return Math.max(1, Math.round(quantidade * 24 / fps));
}

// divide [0,total) em faixas contíguas equilibradas p/ os trabalhadores
export function dividirFaixas(total, trabalhadores) {
  const n = Math.max(1, Math.min(trabalhadores, total));
  const faixas = [];
  let de = 0;
  for (let i = 0; i < n; i++) {
    const tamanho = Math.floor(total / n) + (i < total % n ? 1 : 0);
    faixas.push({ de, ate: de + tamanho - 1 });
    de += tamanho;
  }
  return faixas;
}

// roda o exe repassando stdout/stderr ao terminal na hora (progresso
// quadro a quadro incluso); com rótulo, prefixa cada linha do stderr
// ("[parte 3/9] quadro 120/1094 ...") p/ 2 trabalhadores não misturarem.
// A linha final "temposPartesMs ..." do exe (resumo médio por parte do
// desenho) é capturada e devolvida p/ entrar no fases-*.json (a
// PROVA-FINAL mostra no resultado); o resto só é repassado.
export function rodarExe(exe, args, { rotulo = null, cwd } = {}) {
  return new Promise((resolve) => {
    const filho = spawn(exe, args, { cwd });
    filho.stdout?.on('data', (d) => process.stdout.write(d));
    const temposPartesMs = [];
    const encoders = [];
    let resto = '';
    const tratarLinha = (linha) => {
      if (linha.startsWith('temposPartesMs ')) temposPartesMs.push(linha.trim());
      if (linha.startsWith('ffmpeg: encoder=')) encoders.push(linha.trim());
      process.stderr.write(rotulo ? `[${rotulo}] ${linha}\n` : `${linha}\n`);
    };
    filho.stderr?.on('data', (d) => {
      resto += d.toString();
      const linhas = resto.split('\n');
      resto = linhas.pop();
      for (const linha of linhas) tratarLinha(linha.replace(/\r$/, ''));
    });
    filho.on('error', () => resolve({ status: null, temposPartesMs, encoders }));
    filho.on('close', (status) => {
      if (resto) tratarLinha(resto.replace(/\r$/, ''));
      resolve({ status, temposPartesMs, encoders });
    });
  });
}

// ---------- em partes (projeto grande sem reter tudo na RAM) ----------
// Limite do pacote único: país (33 cenas) estoura; cidade (2 cenas/300
// quadros) fica no caminho de sempre. --em-partes/--sem-partes mandam mais.
export const LIMITE_PARTES = { cenas: 6, quadros: 1800 };
export function decidirEmPartes(sb, op) {
  if (op.emPartes !== null && op.emPartes !== undefined) return op.emPartes;
  if(sb.versao>=7 && sb.cenas.length>1 && sb.cenas.some(c=>c.objetos?.some(o=>o.deformar)))return true;
  return sb.cenas.length > LIMITE_PARTES.cenas
    || sb.duracao * sb.formato.fps > LIMITE_PARTES.quadros;
}

export function linhaListaConcat(arquivo) {
  return `file '${arquivo.replace(/'/g, "'\\''")}'`;
}

export function argsConcatFfmpeg(lista, saida) {
  return ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', saida];
}

// junta os mudos das partes sem recodificar (parcial + renomeia, como o resto)
export function concatenarPartes(arquivos, lista, saida) {
  fs.writeFileSync(lista, `${arquivos.map(linhaListaConcat).join('\n')}\n`);
  const parcial = saida.replace(/(\.mp4)?$/i, '.parcial.mp4');
  const r = spawnSync('ffmpeg', argsConcatFfmpeg(lista, parcial), { encoding: 'utf8' });
  if (r.status !== 0) {
    fs.rmSync(parcial, { force: true });
    throw new Error(`ffmpeg falhou ao concatenar as partes: ${(r.stderr || '').split('\n').filter(Boolean).slice(-3).join(' ')}`);
  }
  fs.renameSync(parcial, saida);
}

// instante da capa (s) → cena + quadro dentro da cena, na FPS cheia do pacote
export function quadroDaCapa(sb, t) {
  const fps = sb.formato.fps;
  const tempo = Math.min(Math.max(t, 0), Math.max(0, sb.duracao - 1 / fps));
  let cena = 0;
  sb.cenas.forEach((c, i) => { if (tempo >= c.inicio) cena = i; });
  const c = sb.cenas[cena];
  const q0 = Math.ceil(c.inicio * fps - 1e-6);
  const q1 = Math.ceil(c.fim * fps - 1e-6);
  const quadro = Math.min(Math.max(Math.round(tempo * fps) - q0, 0), Math.max(0, q1 - q0 - 1));
  return { cena, quadro };
}

// ---------- legendas .srt (mesma regra do render.mjs, sem --de/--ate nesta fatia) ----------
export function escreverLegendas(palavras, destino) {
  if (!palavras.length) return false;
  const srt = [];
  let bloco = [];
  const ts = (x) => { const ms = Math.max(0, Math.round(x * 1000)); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  const fechaBloco = () => { if (bloco.length) { srt.push(`${srt.length + 1}\n${ts(bloco[0].inicio)} --> ${ts(bloco[bloco.length - 1].fim)}\n${bloco.map((w) => w.palavra).join(' ')}\n`); bloco = []; } };
  for (const w of palavras) { bloco.push(w); if (bloco.length >= 6 || /[.!?…]$/.test(w.palavra)) fechaBloco(); }
  fechaBloco();
  fs.writeFileSync(destino, srt.join('\n'));
  return true;
}

// ---------- junção com áudio (mesmos argumentos do render.mjs) ----------
export function juntarComAudio({ mudo, saida, audio, duracao }) {
  const parcial = saida.replace(/(\.mp4)?$/i, '.parcial.mp4');
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', mudo,
    ...(audio ? ['-i', audio.arquivo] : []), '-c:v', 'copy',
    ...(audio ? ['-c:a', 'aac', '-b:a', '192k', '-af', 'apad'] : []),
    '-t', String(duracao), '-movflags', '+faststart', parcial], { encoding: 'utf8' });
  if (r.status !== 0) {
    fs.rmSync(parcial, { force: true });
    throw new Error(`ffmpeg falhou ao juntar o áudio: ${(r.stderr || '').split('\n').filter(Boolean).slice(-3).join(' ')}`);
  }
  fs.renameSync(parcial, saida);
}

export function converterBmpPng(bmp, png) {
  const parcial = png.replace(/(\.png)?$/i, '.parcial.png');
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', bmp, parcial], { encoding: 'utf8' });
  if (r.status !== 0) {
    fs.rmSync(parcial, { force: true });
    throw new Error(`ffmpeg falhou ao converter a capa: ${(r.stderr || '').split('\n').filter(Boolean).slice(-3).join(' ')}`);
  }
  fs.renameSync(parcial, png);
}

// ---------- cache de pacote + quadros da prévia (fatia C: velocidade) ----------
// Mesma subamostragem do exe (rust/src/video.rs) e do exportar-cena
// --previa: pacote único subamostra a faixa inteira; em partes, por cena.
// Devolve por cena os índices locais avaliados, ou null se fps <= 24
// (prévia desenha todos os quadros; pacote da prévia = pacote completo).
export function quadrosPreviaPorCena(sb, emPartes) {
  const fps = sb.formato.fps;
  const fpsPrevia = Math.min(fps, 24);
  if (!(fpsPrevia < fps)) return null;
  const faixas = sb.cenas.map((def) => {
    const q0 = Math.ceil(def.inicio * fps - 1e-6);
    const q1 = Math.ceil(def.fim * fps - 1e-6);
    return Math.max(0, q1 - q0);
  });
  const escolhidos = faixas.map(() => []);
  const subamostrar = (itens) => {
    const n = Math.max(1, Math.round(itens.length * fpsPrevia / fps));
    const vistos = new Set();
    for (let k = 0; k < n; k++) {
      const pos = Math.min(itens.length - 1, Math.round(k * fps / fpsPrevia));
      const [cena, local] = itens[pos];
      if (!vistos.has(`${cena}:${local}`)) { vistos.add(`${cena}:${local}`); escolhidos[cena].push(local); }
    }
  };
  if (emPartes) faixas.forEach((total, i) => subamostrar(Array.from({ length: total }, (_, j) => [i, j])));
  else subamostrar(faixas.flatMap((total, i) => Array.from({ length: total }, (_, j) => [i, j])));
  escolhidos.forEach((lista, i) => { if (!lista.length && faixas[i]) lista.push(0); lista.sort((a, b) => a - b); });
  return escolhidos;
}

// Hash de tudo que o pacote depende: arquivos do projeto (fora de
// render/), código do kit que o exportador executa (engine/, assets/,
// exportar-cena/camada2d/canvas2d), config/canal.json e package-lock
// (versão do three). Modo (prévia/em partes) entra na conta.
export function hashBaseEntradasPacote({ raizKit, pastaProjeto, emPartes }) {
  const hash = createHash('sha256');
  hash.update(`cache-pacote-v1 emPartes=${emPartes ? 1 : 0}\n`);
  const somarArquivo = (caminho, rotulo) => {
    const dados = fs.readFileSync(caminho);
    hash.update(`${rotulo} ${dados.length}\n`);
    hash.update(dados);
    hash.update('\n');
  };
  const somarPasta = (pasta, rotuloBase, excluirRender = false) => {
    if (!fs.existsSync(pasta)) return;
    const entradas = fs.readdirSync(pasta, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entradas) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      if (excluirRender && e.name === 'render' && e.isDirectory()) continue;
      // áudio/vídeo do projeto não entra no pacote (só palavras/frases):
      // fora do hash p/ narração regravada não invalidar o cache
      if (excluirRender && /\.(wav|mp3|ogg|m4a|flac|mp4|mov)$/i.test(e.name)) continue;
      const caminho = path.join(pasta, e.name);
      const rotulo = `${rotuloBase}/${e.name}`;
      if (e.isDirectory()) somarPasta(caminho, rotulo);
      else if (e.isFile()) somarArquivo(caminho, rotulo);
    }
  };
  somarPasta(pastaProjeto, 'projeto', true);
  somarPasta(path.join(raizKit, 'engine'), 'engine');
  somarPasta(path.join(raizKit, 'assets'), 'assets');
  for (const nome of ['exportar-cena.mjs', 'camada2d.mjs', 'canvas2d.mjs']) {
    const caminho = path.join(raizKit, 'tools', nome);
    if (fs.existsSync(caminho)) somarArquivo(caminho, `tools/${nome}`);
  }
  for (const rel of ['config/canal.json', 'package-lock.json']) {
    const caminho = path.join(raizKit, rel);
    if (fs.existsSync(caminho)) somarArquivo(caminho, rel);
  }
  return hash.digest('hex');
}

// hash final = base dos arquivos + modo; base calculada uma vez por render
export function hashEntradasPacote({ raizKit, pastaProjeto, previa, emPartes, hashBase = null }) {
  const base = hashBase ?? hashBaseEntradasPacote({ raizKit, pastaProjeto, emPartes });
  return createHash('sha256').update(`cache-pacote-v1 previa=${previa ? 1 : 0} emPartes=${emPartes ? 1 : 0} base=${base}`).digest('hex');
}

const sha256Arquivo = (caminho) => createHash('sha256').update(fs.readFileSync(caminho)).digest('hex');

// Hit só com sidecar conferindo: hash das entradas + tamanho + sha256 do
// pacote (pacote truncado/corrompido vira miss e reexporta).
export function cachePacoteValido(pacote, hashEntradas) {
  try {
    const sidecar = JSON.parse(fs.readFileSync(`${pacote}.cache.json`, 'utf8'));
    if (sidecar.hashEntradas !== hashEntradas) return false;
    const st = fs.statSync(pacote);
    return st.size === sidecar.tamanho && sha256Arquivo(pacote) === sidecar.sha256Arquivo;
  } catch { return false; }
}

export function gravarCachePacote(pacote, hashEntradas) {
  fs.writeFileSync(`${pacote}.cache.json`, `${JSON.stringify({
    versao: 1, hashEntradas,
    tamanho: fs.statSync(pacote).size, sha256Arquivo: sha256Arquivo(pacote),
  }, null, 1)}\n`);
}

export function cachePartesValido(dirPartes, hashEntradas, totalCenas) {
  try {
    const sidecar = JSON.parse(fs.readFileSync(path.join(dirPartes, 'cache.json'), 'utf8'));
    if (sidecar.hashEntradas !== hashEntradas || sidecar.partes?.length !== totalCenas) return false;
    return sidecar.partes.every((parte) => {
      const caminho = path.join(dirPartes, parte.arquivo);
      return fs.statSync(caminho).size === parte.tamanho && sha256Arquivo(caminho) === parte.sha256Arquivo;
    });
  } catch { return false; }
}

export function gravarCachePartes(dirPartes, hashEntradas) {
  const manifesto = JSON.parse(fs.readFileSync(path.join(dirPartes, 'partes.json'), 'utf8'));
  const partes = manifesto.partes.map((parte) => ({
    arquivo: parte.arquivo,
    tamanho: fs.statSync(path.join(dirPartes, parte.arquivo)).size,
    sha256Arquivo: sha256Arquivo(path.join(dirPartes, parte.arquivo)),
  }));
  fs.writeFileSync(path.join(dirPartes, 'cache.json'), `${JSON.stringify({ versao: 1, hashEntradas, partes }, null, 1)}\n`);
}

// ---------- fluxo ----------
async function main() {
  const inicio = Date.now();
  let op;
  try { op = analisarArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(e.codigo || 2); }
  const pasta = path.resolve(raiz, op.projeto);
  const lerJSON = (arq, padrao = null) => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return padrao; } };
  const bruto = lerJSON(path.join(pasta, 'storyboard.json'));
  if (!bruto) { console.error(`Não achei (ou não li) ${op.projeto}/storyboard.json.`); process.exit(1); }
  const palavras = lerJSON(path.join(pasta, bruto.palavras || 'palavras.json'), []);
  const frases = lerJSON(path.join(pasta, 'frases.json'), []);
  const canal = bruto.creditos === false ? null : lerJSON(path.join(raiz, 'config', 'canal.json'));
  const { sb } = prepararStoryboard(bruto, {
    frases, palavras, canal,
    lerArquivo: (n) => { try { return fs.readFileSync(path.join(pasta, n), 'utf8'); } catch { return null; } },
  });

  // mesmos tamanhos/FPS do render.mjs: prévia é 480p e no máximo 24 fps
  const { W, H } = tamanhoSaida(sb.formato, op.previa);
  const fps = op.previa ? Math.min(sb.formato.fps, 24) : sb.formato.fps;
  const saidaDir = path.join(pasta, 'render');
  const cacheRust = path.join(saidaDir, 'cache-rust');
  fs.mkdirSync(cacheRust, { recursive: true });
  const rel = (a) => path.relative(raiz, a).replace(/\\/g, '/');
  const saida = path.join(saidaDir, op.previa ? 'previa.mp4' : 'video.mp4');

  if (spawnSync('ffmpeg', ['-version']).status !== 0) { console.error('O ffmpeg não está instalado (ou não está no PATH). Instale-o e tente de novo.'); process.exit(1); }
  let achado;
  try { achado = acharExe(); } catch (e) { console.error(e.message); process.exit(1); }
  const trabalhadores = trabalhadoresEfetivos(op);
  if (op.trabalhadores > trabalhadores) console.log(`Motor rust usa no máximo ${trabalhadores} trabalhadores (RAM); --trabalhadores ${op.trabalhadores} limitado a ${trabalhadores}.`);
  const aviso = avisoTrabalhadores(trabalhadores);
  if (aviso) console.log(aviso);

  // tempos por fase (console + cache-rust/fases-*.json, gravado a cada
  // fase p/ sobrar evidência mesmo em falha)
  const fases = { exportar: 0, desenhar: 0, audio: 0, ffmpeg: 0, capa: 0, folha: 0 };
  // resumos "temposPartesMs ..." de cada exe de vídeo (1 por parte/faixa)
  const temposPartesMs = [];
  const encoders = [];
  let pacoteCache = 'miss';
  const arquivoFases = path.join(cacheRust, op.previa ? 'fases-previa.json' : 'fases-final.json');
  const gravarFases = () => {
    try {
      fs.writeFileSync(arquivoFases, `${JSON.stringify({
        previa: op.previa, emPartes: decidirEmPartes(sb, op), pacoteCache, trabalhadores,
        encoderPedido: op.encoder,
        ...(encoders.length ? { encoders } : {}),
        ...(temposPartesMs.length ? { temposPartesMs } : {}),
        fasesSegundos: Object.fromEntries(Object.entries(fases).map(([k, v]) => [k, Math.round(v * 10) / 10])),
        totalSegundos: Math.round((Date.now() - inicio) / 100) / 10,
      }, null, 1)}\n`);
    } catch { /* fases são evidência, não podem quebrar o render */ }
  };
  const medir = async (nome, fn) => {
    const t0 = Date.now();
    try { return await fn(); } finally { fases[nome] += (Date.now() - t0) / 1000; gravarFases(); }
  };

  // 1) pacote de cena (sem navegador); projeto grande vai em partes.
  // Cache por hash das entradas; prévia usa pacote próprio (perfil
  // equilibrado como o JS, e só os quadros desenhados se fps>24) — nunca o
  // completo de perfil alto, que pesaria e divergiria da prévia JS.
  const emPartes = decidirEmPartes(sb, op);
  const quadrosPrevia = op.previa ? quadrosPreviaPorCena(sb, emPartes) : null;
  let pacote = path.join(cacheRust, 'pacote.mmcena');
  let dirPartes = path.join(cacheRust, 'partes');
  let pacotePreviaSubamostrado = false;
  let partesInfo = null;
  await medir('exportar', async () => {
    const hashBase = hashBaseEntradasPacote({ raizKit: raiz, pastaProjeto: pasta, emPartes });
    const opcoesVisuais=['perfil','qualidade'].flatMap(k=>op[k]?['--'+k,op[k]]:[]);
    const chaveVisual=opcoesVisuais.join('|');
    const hashCompleto = hashEntradasPacote({ previa: false, emPartes, hashBase: hashBase+chaveVisual });
    let hashEntradas = hashCompleto;
    if (op.previa) {
      pacotePreviaSubamostrado = true;
      pacote = path.join(cacheRust, 'pacote-previa.mmcena');
      dirPartes = path.join(cacheRust, 'partes-previa');
      hashEntradas = hashEntradasPacote({ previa: true, emPartes, hashBase: hashBase+chaveVisual });
    }
    const emCache = !op.semCachePacote && (emPartes
      ? cachePartesValido(dirPartes, hashEntradas, sb.cenas.length)
      : cachePacoteValido(pacote, hashEntradas));
    if (emCache) {
      pacoteCache = 'hit';
      console.log(`Pacote em cache (${pacoteCache}): ${rel(emPartes ? dirPartes : pacote)} — entradas iguais, sem reexportar.`);
    } else {
      pacoteCache = op.semCachePacote ? 'sem-cache' : 'miss';
      etapa('renderizando', emPartes ? 'exportando em partes, cena a cena (motor rust)' : 'exportando o pacote de cena (motor rust)');
      const argsExp = emPartes
        ? ['--expose-gc', path.join(raiz, 'tools', 'exportar-cena.mjs'), op.projeto, '--binario', '--em-partes', ...(pacotePreviaSubamostrado ? ['--previa'] : []), '--saida', dirPartes]
        : [path.join(raiz, 'tools', 'exportar-cena.mjs'), op.projeto, '--binario', ...(pacotePreviaSubamostrado ? ['--previa'] : []), '--saida', pacote];
      argsExp.push(...opcoesVisuais);
      const exp = spawnSync(process.execPath, argsExp, { cwd: raiz, stdio: 'inherit' });
      if (exp.status !== 0) { console.error('A exportação do pacote de cena falhou (acima). O vídeo anterior, se havia, ficou intacto.'); process.exit(1); }
      if (emPartes) gravarCachePartes(dirPartes, hashEntradas);
      else gravarCachePacote(pacote, hashEntradas);
    }
    if (emPartes) {
      partesInfo = lerJSON(path.join(dirPartes, 'partes.json'));
      if (!partesInfo?.partes?.length || partesInfo.partes.length !== sb.cenas.length) {
        console.error(`Manifesto de partes inválido em ${rel(dirPartes)}/partes.json (esperava ${sb.cenas.length} partes). O vídeo anterior, se havia, ficou intacto.`);
        process.exit(1);
      }
    }
  });

  // 2) vídeo mudo pelo exe (GPU + pipe do ffmpeg). Com 2 trabalhadores:
  // em partes, 2 partes por vez (fila); pacote único, 2 faixas de
  // quadros concatenadas sem recodificar (na prévia a subamostragem
  // arredonda por faixa, como em partes). Progresso global via
  // --progresso base total; stderr repassado ao terminal na hora.
  etapa('renderizando', op.previa ? 'prévia (motor rust)' : 'vídeo final (motor rust)');
  const mudo = path.join(cacheRust, op.previa ? 'mudo-previa.mp4' : 'mudo.mp4');
  const tDesenhar = Date.now();
  const fpsCheio = sb.formato.fps;
  // desenha uma lista de trabalhos {args, rotulo, erro} com até
  // `trabalhadores` processos; falha para de lançar novos (os em curso
  // terminam) e devolve a primeira mensagem de erro
  const desenharTrabalhos = async (trabalhos) => {
    let proximo = 0;
    let erro = null;
    const rodar = async () => {
      while (!erro && proximo < trabalhos.length) {
        const trabalho = trabalhos[proximo++];
        const vid = await rodarExe(achado.exe, trabalho.args, {
          rotulo: trabalhadores > 1 ? trabalho.rotulo : null, cwd: raiz,
        });
        temposPartesMs.push(...(vid.temposPartesMs || []));
        encoders.push(...(vid.encoders || []));
        gravarFases();
        if (vid.status !== 0 && !erro) erro = trabalho.erro(vid.status);
      }
    };
    await Promise.all(Array.from(
      { length: Math.max(1, Math.min(trabalhadores, trabalhos.length)) },
      () => rodar(),
    ));
    return erro;
  };
  if (!emPartes) {
    // faixas sobre os quadros DO PACOTE: na prévia o pacote já vem
    // subamostrado (fps 24, só os quadros desenhados), então faixa e
    // progresso contam esses quadros, não os do storyboard
    const totalQuadros = op.previa && quadrosPrevia
      ? quadrosPrevia.reduce((soma, lista) => soma + lista.length, 0)
      : totalQuadrosStoryboard(sb);
    const faixas = trabalhadores > 1 && totalQuadros >= 2
      ? dividirFaixas(totalQuadros, trabalhadores)
      : [{ de: 0, ate: totalQuadros - 1 }];
    const totalDesenhados = totalQuadros;
    console.log(`Motor rust: ${rel(achado.exe)} (${achado.origem}), pacote ${rel(pacote)} (${fs.statSync(pacote).size} B), ${faixas.length} faixa(s), sem Chrome.`);
    let base = 0;
    const mudos = faixas.map((f, i) => (faixas.length > 1
      ? path.join(cacheRust, `mudo-faixa${i}.mp4`) : mudo));
    const trabalhos = faixas.map((f, i) => {
      const args = argsVideoExe({
        pacote, mudo: mudos[i], largura: W, altura: H, previa: op.previa,
        ...(faixas.length > 1 ? { de: f.de, ate: f.ate } : {}),
        progressoBase: base, progressoTotal: totalDesenhados, encoder: op.encoder,
      });
      base += f.ate - f.de + 1;
      return {
        args, rotulo: `faixa ${i + 1}/${faixas.length}`,
        erro: (status) => `O motor rust falhou ao desenhar o vídeo (faixa ${i + 1}/${faixas.length}, código ${status ?? '?'}). ${rel(saida)} anterior, se havia, ficou intacto.`,
      };
    });
    const erro = await desenharTrabalhos(trabalhos);
    if (erro) { console.error(erro); process.exit(1); }
    fases.desenhar += (Date.now() - tDesenhar) / 1000; gravarFases();
    if (faixas.length > 1) {
      try {
        await medir('ffmpeg', async () => concatenarPartes(mudos, path.join(cacheRust, 'lista-concat-faixas.txt'), mudo));
      } catch (e) {
        console.error(`${e.message} ${rel(saida)} anterior, se havia, ficou intacto.`);
        process.exit(1);
      }
      for (const m of mudos) fs.rmSync(m, { force: true });
    }
  } else {
    const totalPartes = partesInfo.partes.reduce((s, p) => s + p.tamanho, 0);
    console.log(`Motor rust: ${rel(achado.exe)} (${achado.origem}), ${partesInfo.partes.length} partes em ${rel(dirPartes)} (${totalPartes} B), desenhando ${trabalhadores} por vez, sem Chrome.`);
    // quadros desenhados por parte (prévia subamostrada por cena)
    const desenhadosParte = partesInfo.partes.map((parte, i) => (op.previa && quadrosPrevia
      ? quadrosPrevia[i].length
      : quadrosDesenhadosFaixa(parte.quadros, op.previa, fpsCheio)));
    const totalDesenhados = desenhadosParte.reduce((a, b) => a + b, 0);
    let base = 0;
    const mudos = partesInfo.partes.map((_, i) => path.join(dirPartes, `mudo-${String(i).padStart(3, '0')}.mp4`));
    const trabalhos = partesInfo.partes.map((parte, i) => {
      const args = argsVideoExe({
        pacote: path.join(dirPartes, parte.arquivo), mudo: mudos[i],
        largura: W, altura: H, previa: op.previa,
        progressoBase: base, progressoTotal: totalDesenhados, encoder: op.encoder,
      });
      base += desenhadosParte[i];
      return {
        args, rotulo: `parte ${i + 1}/${partesInfo.partes.length}`,
        erro: (status) => `O motor rust falhou ao desenhar a parte ${i + 1}/${partesInfo.partes.length} (cena ${parte.cenas.join(',')}, código ${status ?? '?'}). ${rel(saida)} anterior, se havia, ficou intacto.`,
      };
    });
    const erro = await desenharTrabalhos(trabalhos);
    if (erro) { console.error(erro); process.exit(1); }
    fases.desenhar += (Date.now() - tDesenhar) / 1000; gravarFases();
    try {
      await medir('ffmpeg', async () => concatenarPartes(mudos, path.join(dirPartes, 'lista-concat.txt'), mudo));
    } catch (e) {
      console.error(`${e.message} ${rel(saida)} anterior, se havia, ficou intacto.`);
      process.exit(1);
    }
    for (const m of mudos) fs.rmSync(m, { force: true }); // pacotes ficam p/ capa/conferência
  }

  // 3) áudio + junção, igual ao render.mjs
  if (!op.semSom) etapa('audio', 'narração + música + efeitos (-14 LUFS)');
  let audio = null;
  try {
    audio = op.semSom ? null : await medir('audio', () => prepararAudio({ raiz, pasta, sb, palavras, de: 0, ate: sb.duracao, saidaDir }));
    etapa('finalizando', 'gravando o MP4');
    await medir('ffmpeg', async () => juntarComAudio({ mudo, saida, audio, duracao: sb.duracao }));
  } catch (e) {
    console.error(`Erro ao juntar o áudio: ${e.message} O vídeo anterior, se havia, ficou intacto.`);
    process.exit(1);
  }

  // 4) legendas .srt (só no final, como hoje)
  if (!op.previa && palavras.length) {
    etapa('finalizando', 'gravando as legendas');
    escreverLegendas(palavras, path.join(saidaDir, 'legendas.srt'));
  }

  // 5) capa (só no final, como hoje): um quadro desenhado pelo exe + BMP→PNG
  if (!op.previa) {
    etapa('finalizando', 'gerando a capa (motor rust)');
    const t = Number(bruto.capa ?? 1.2);
    const { cena, quadro } = quadroDaCapa(sb, t);
    const bmp = path.join(cacheRust, 'capa.bmp');
    // em partes, a capa sai do pacote da parte que tem a cena (índice local)
    const parteCapa = emPartes ? partesInfo.partes.find((p) => p.cenas.includes(cena)) : null;
    const pacoteCapa = parteCapa ? path.join(dirPartes, parteCapa.arquivo) : pacote;
    const cenaCapa = parteCapa ? parteCapa.cenas.indexOf(cena) : cena;
    const cap = await medir('capa', async () => spawnSync(achado.exe, ['desenhar', pacoteCapa, String(cenaCapa), String(quadro), bmp, String(W), String(H)], { cwd: raiz, stdio: 'inherit' }));
    try {
      if (cap.status !== 0) throw new Error(`o exe saiu com código ${cap.status ?? '?'}`);
      await medir('ffmpeg', async () => converterBmpPng(bmp, path.join(saidaDir, 'capa.png')));
    } catch (e) {
      console.error(`A capa falhou (${e.message}), mas o vídeo foi gerado: ${rel(saida)}.`);
      process.exit(1);
    }
  }

  // 6) folha + inspetor sem Chrome (quadros pelo exe; ver folha-rust.mjs)
  etapa('finalizando', 'folha de quadros + inspetor (motor rust)');
  // pacote da prévia subamostrado: quadro da folha = posição do quadro
  // avaliado mais perto do tempo pedido, dentro da cena
  const quadroDoTempo = pacotePreviaSubamostrado && quadrosPrevia
    ? (sbFolha, t) => {
      const { cena, quadro } = quadroDaCapa(sbFolha, t);
      const lista = quadrosPrevia[cena];
      let melhor = 0;
      lista.forEach((local, i) => { if (Math.abs(local - quadro) < Math.abs(lista[melhor] - quadro)) melhor = i; });
      return { cena, quadro: melhor };
    }
    : quadroDaCapa;
  try {
    const folha = await medir('folha', () => gerarFolhaEInspecao({
      sb, palavras, exe: achado.exe, pacote, saidaDir, trabalhadores,
      quadroDoTempo,
      resolverPacote: emPartes
        ? (ci) => {
          const parte = partesInfo.partes.find((pt) => pt.cenas.includes(ci));
          return { pacote: path.join(dirPartes, parte.arquivo), cenaLocal: parte.cenas.indexOf(ci) };
        }
        : undefined,
    }));
    console.log(`Folha: ${rel(folha.folha)} (${sb.cenas.length} cenas numeradas).`);
    if (folha.achados.length) {
      console.log(`Suspeitos (abra só ${rel(folha.folhaProblemas)}, ${folha.imagensParaAbrir} imagem(ns)):\n- ${folha.achados.map((a) => `cena ${a.cena + 1} (${a.t.toFixed(1)}s): ${a.msg}`).join('\n- ')}`);
    } else console.log('Inspeção: nada suspeito (0 imagens para abrir).');
  } catch (e) {
    console.error(`A folha/inspetor falhou (${e.message}), mas o vídeo foi gerado: ${rel(saida)}.`);
    process.exit(1);
  }

  const mb = (fs.statSync(saida).size / 1e6).toFixed(1);
  const seg = Math.round((Date.now() - inicio) / 1000);
  console.log(`Pronto: ${rel(saida)} (${W}×${H}, ${fps} fps, ${sb.duracao.toFixed(1)}s, ${mb} MB, ${seg}s)${audio ? ` · áudio: ${audio.resumo}` : ' · sem áudio'} · motor rust.`);
  gravarFases();
  const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  console.log(`fasesSegundos: exportar=${f1(fases.exportar)}(${pacoteCache}) desenhar=${f1(fases.desenhar)} audio=${f1(fases.audio)} ffmpeg=${f1(fases.ffmpeg)} capa=${f1(fases.capa)} folha=${f1(fases.folha)} total=${f1((Date.now() - inicio) / 1000)}`);
  console.log('Declarado: inspetor sem Chrome (na V7, recorte, costas e apoio são estimados no quadro central); camada 2D e legendas queimadas desenhadas pelo Rust.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`Erro no render rust: ${e.message}`); process.exit(1); });
}
