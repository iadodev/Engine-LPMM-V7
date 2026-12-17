// Exportador de cena da V5 Rust (etapa 3, primeira fatia verificável).
//
// Roda no Node, SEM navegador/DOM/WebGL: reaproveita os módulos originais
// (padroes/prepararStoryboard, cena/construirCena+atualizarCena, camera,
// fundos, assets) e grava um pacote JSON (manifesto) com, por tempo t
// amostrado: câmera, luzes, nós com hierarquia e matriz mundo, geometrias e
// materiais deduplicados por hash de conteúdo, contagens e a lista explícita
// do que esta fatia NÃO exporta. Os dados crus (vértices/índices/matrizes de
// instância) entram como hash+contagem; o binário é a etapa 4.
//
// Uso:
//   node tools/exportar-cena.mjs projects/_cidade-simulacao \
//     --tempos 0,2.5,5,7.5 --saida /tmp/pacote-cena.json
//   node tools/exportar-cena.mjs projects/_cidade-simulacao \
//     --trilhas [--cena 0] --saida /tmp/pacote-trilhas.json
//   node tools/exportar-cena.mjs projects/_cidade-simulacao \
//     --binario [--cena 0] --saida /tmp/pacote.mmcena
//   node tools/exportar-cena.mjs projects/<pais> \
//     --binario --em-partes --saida /tmp/partes   (pasta; ver abaixo)
//   --previa (com --binario/--trilhas): avalia só os quadros que a prévia
//     desenha (fps min(fps,24), mesma subamostragem do exe em video.rs:
//     n=round(total*24/fps), p=round(k*fps/24); em partes, por cena, como
//     o exe faz parte a parte). O pacote sai com fps da prévia nos campos
//     de cena, tempos originais e pelo menos 1 quadro por cena; sem
//     --previa o pacote é byte a byte o de sempre. Tempos por fase vão
//     no console (fasesExportacaoMs), fora do pacote.
//
// Modo em partes (país inteiro sem estourar a RAM): uma cena por vez —
// exporta, escreve parte-NNN.mmcena (pacote v1 comum, só aquela cena,
// registry de geometria/material/textura por parte) e libera trilhas,
// dados crus e a cena montada antes da próxima; no fim grava partes.json
// (manifesto das partes: arquivo, cena, quadros, hash, tamanho). Sem
// --em-partes nada muda: projeto pequeno segue num pacote só, byte a byte.
// Com --expose-gc o Node devolve o heap entre partes (render-rust usa).
//
// Modo binário (etapa 4): mesma amostragem quadro a quadro das trilhas, mas
// grava o pacote .mmcena v1 (docs/FORMATO-PACOTE-V1.md) + manifesto JSON ao
// lado (<saida>.manifesto.json, idêntico à seção MANIFESTO do binário):
// registries de geometria/material compartilhados entre cenas, geometria crua
// (position f32; normal i8 e cor u8 quantizadas com erro medido; demais
// atributos crus), trilhas de matriz LOCAL + hierarquia, câmera/luzes/
// fundo/névoa por quadro e eventos de visibilidade/material/geometria/
// instâncias. Conferência: tools/conferir-pacote.mjs (round-trip vs JSON).
//
// Modo trilhas (fatia 2): amostra cada cena inteira quadro a quadro na FPS
// final do storyboard expandido (sb.formato.fps; quadros como no render.mjs:
// i/fps, cena = [ceil(inicio*fps), ceil(fim*fps))). A base é a amostra cheia
// do primeiro quadro; nó que não muda fica só na base, nó que muda ganha
// trilha de matriz mundo (e visibilidade/materiais/instâncias/geometria
// quando mudam). Câmera, luzes, fundo e névoa vão por quadro. Serve para
// medir tamanho/tempo e decidir o binário da etapa 4 com número.
//
// Determinístico: sem relógio real nem aleatoriedade; rodar 2x com os mesmos
// argumentos gera o mesmo "hashPacote" (sha256 do JSON canônico sem o hash).
//
// Canvas de verdade sem navegador (etapa 11, tools/canvas2d.mjs):
// fundos/escritas/mundos/placas desenham a textura num <canvas>; aqui o
// canvas guarda os pixels RGBA e o texto é desenhado com fonte TrueType
// real do sistema (a pedida pelo kit não existe nesta máquina: entra a
// sans pesada que existe, registrada no manifesto — ver canvas2d.mjs).
// No modo binário os pixels vão na seção TEXTURAS (deflate cru, zlib do
// Node); no JSON vai só o hash dos pixels. Escritas são forçadas p/ a
// resolução cheia do canvas (como perto da câmera no render JS).

import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { Canvas2D, fontesUsadas } from './canvas2d.mjs';
import { criarCamada2D, tempoVisualEfeitos, anguloDeslize } from './camada2d.mjs';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as fsNode from 'node:fs';
import * as zlibNode from 'node:zlib';
import { Worker } from 'node:worker_threads';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const inicioProcesso = performance.now(); // fases no console, fora do pacote
const fasesMs = { avaliar: 0, hash: 0, binario: 0, espera: 0 };
const medirFase = (nome, fn) => { const t0 = performance.now(); const r = fn(); fasesMs[nome] += performance.now() - t0; return r; };

// ---------- canvas 2D real (antes de importar o motor) ----------
// etapa 12: só o contador — reter todo canvas criado segurava os pixels de
// canvas já descartado (nível de escrita trocado, fundo antigo) até o fim
let canvasesCriados = 0;
globalThis.document = {
  createElement(tipo) {
    if (tipo !== 'canvas') throw new Error(`exportar-cena: document.createElement('${tipo}') não suportado sem navegador`);
    canvasesCriados++;
    return new Canvas2D();
  },
};

// imports do motor só depois do shim (fundos/escritas usam document ao montar)
const THREE = await import('three');
const { prepararStoryboard } = await import('../engine/padroes.js');
const { construirCena, atualizarCena, trajeto, resolverPonto } = await import('../engine/cena.js');
const { sincronizarInstancias } = await import('../engine/lotes.js');
const { criarCameraEm } = await import('../engine/camera.js');
const { aplicarSubmerso } = await import('../engine/submerso.js');
const { horarioEm, aplicarHorario, ELEV } = await import('../engine/horario.js');
// V7: imagens PNG (rachaduras) lidas do disco na hora em que a textura é criada
const { usarLeituraNode, definirPastaProjeto } = await import('../engine/imagens.js');
usarLeituraNode(fsNode, zlibNode);
const { criarFundos, CHAO, INTERNOS } = await import('../engine/fundos.js');
const { definirVento, uniformesVentoV6 } = await import('../engine/vegetacao.js');
const { arquivosCitados } = await import('../engine/geradores.js');
const { normalizarPerfil, montarPerfil } = await import('../engine/desempenho.js');
const { setupEnvironment, setEnvironmentTime } = await import('../assets/index.js');
const { clamp, lerp, smooth, popBack, CURVAS, chaves, norm3, hash, naTela } = await import('../engine/util.js');
const { ICONES } = await import('../engine/sobreposicao.js');

// ---------- argumentos ----------
function uso() {
  console.error('Uso: node tools/exportar-cena.mjs <pasta-do-projeto> (--tempos 0,2.5,5 | --trilhas [--cena N] | --binario [--cena N] | --binario --em-partes) --saida /tmp/pacote.json');
  process.exit(2);
}
const args = process.argv.slice(2);
const pastaProjeto = args.find((a) => !a.startsWith('--'));
const valorArg = (nome) => { const i = args.indexOf(nome); return i >= 0 ? args[i + 1] : null; };
if (!pastaProjeto) uso();
const modoBinario = args.includes('--binario');
const modoTrilhas = args.includes('--trilhas') || modoBinario;
const modoPartes = args.includes('--em-partes');
const modoPrevia = args.includes('--previa');
const cenaFiltro = valorArg('--cena') === null ? null : Number(valorArg('--cena'));
if (cenaFiltro !== null && (!Number.isInteger(cenaFiltro) || cenaFiltro < 0)) uso();
if (modoPartes && (!modoBinario || cenaFiltro !== null)) uso(); // em partes = binário, todas as cenas, --saida é pasta
if (modoPrevia && !modoTrilhas) uso(); // prévia = trilhas/binário subamostrados
const tempos = (valorArg('--tempos') || '0').split(',').map(Number);
if (!modoTrilhas && (!tempos.length || tempos.some((t) => !Number.isFinite(t)))) uso();
const saida = valorArg('--saida');
if (!saida) uso();
const dirProjeto = resolve(RAIZ, pastaProjeto);
definirPastaProjeto(pathToFileURL(dirProjeto + '/'));

// ---------- storyboard (mesma leitura do player, trocando fetch por disco) ----------
const lerJSON = (caminho, opcional = false) => {
  if (!existsSync(caminho)) {
    if (opcional) return null;
    throw new Error(`Não consegui abrir ${caminho}. Confira o caminho do projeto.`);
  }
  return JSON.parse(readFileSync(caminho, 'utf8'));
};
const bruto = lerJSON(join(dirProjeto, 'storyboard.json'));
const palavras = lerJSON(join(dirProjeto, bruto.palavras || 'palavras.json'), true) || [];
const frases = lerJSON(join(dirProjeto, 'frases.json'), true) || [];
const canal = bruto.creditos === false ? null : lerJSON(join(RAIZ, 'config/canal.json'), true);
const textosArq = {};
for (const n of arquivosCitados(bruto)) {
  const c = join(dirProjeto, n);
  if (existsSync(c)) textosArq[n] = readFileSync(c, 'utf8');
}
const { sb } = prepararStoryboard(bruto, { frases, palavras, canal, lerArquivo: (n) => textosArq[n] ?? null });
const W = sb.formato.largura;
const H = sb.formato.altura;

// --previa: quadros avaliados = quadros desenhados na prévia (mesma conta
// do exe, rust/src/video.rs; render-rust.mjs repete p/ mapear a folha).
// Pacote único subamostra a faixa inteira; em partes, cada parte (cena)
// subamostra a sua, como o exe desenha parte a parte. Cena que ficaria
// sem quadro ganha o primeiro quadro dela (a folha precisa de um quadro
// por cena; a prévia desenha 1 quadro a mais e o áudio corta na duração).
const fpsPacote = modoPrevia ? Math.min(sb.formato.fps, 24) : sb.formato.fps;
const selecaoPrevia = (() => {
  if (!modoPrevia || !(fpsPacote < sb.formato.fps)) return null;
  const faixas = sb.cenas.map((def) => {
    const q0 = Math.ceil(def.inicio * sb.formato.fps - 1e-6);
    const q1 = Math.ceil(def.fim * sb.formato.fps - 1e-6);
    return { q0, total: Math.max(0, q1 - q0) };
  });
  const escolhidos = faixas.map(() => new Set());
  const subamostrar = (itens) => { // itens: [cena, ordemLocal][]
    const n = Math.max(1, Math.round(itens.length * fpsPacote / sb.formato.fps));
    for (let k = 0; k < n; k++) {
      const pos = Math.min(itens.length - 1, Math.round(k * sb.formato.fps / fpsPacote));
      escolhidos[itens[pos][0]].add(itens[pos][1]);
    }
  };
  if (modoPartes || cenaFiltro !== null) {
    faixas.forEach((f, i) => subamostrar(Array.from({ length: f.total }, (_, j) => [i, j])));
  } else {
    subamostrar(faixas.flatMap((f, i) => Array.from({ length: f.total }, (_, j) => [i, j])));
  }
  escolhidos.forEach((conj, i) => { if (!conj.size && faixas[i].total) conj.add(0); });
  return escolhidos;
})();

// perfil como no render.mjs: prévia 'auto' vira 'equilibrado', final 'alto'
// (sem detectar aparelho, que exigiria WebGL). lotes ligados como placa real.
const desemp = sb.desempenho || {};
const qualCLI=valorArg('--qualidade');
const perfilCLI=valorArg('--perfil') || ({basica:'economico',media:'equilibrado',alta:'alto',maxima:'ultra'})[qualCLI];
const perfilPedido = normalizarPerfil(perfilCLI || desemp.perfil || (sb.versao >= 4 ? 'auto' : null));
const nomePerfil = perfilPedido === 'auto' ? (modoPrevia ? 'equilibrado' : 'alto') : perfilPedido;
const perfil = nomePerfil ? montarPerfil(nomePerfil, desemp) : null;
// pos do palco p/ o Rust (rust/src/pos.rs): qualidade do storyboard (sem
// perfil ela manda; com perfil, perfil.qualidade vence no palco) e
// profundidade de campo resolvida como no player/palco (visual.profundidade
// na V4+ ou perfil.profundidade, ja com o ajuste desempenho.profundidade)
const profundidadePalco = (!!sb.visual?.profundidade && sb.versao >= 4) || !!perfil?.profundidade;
const lotes = desemp.lotes ?? true;
const sobDemanda = desemp.sobDemanda ?? true;

// ---------- palco sem WebGL (só cena/câmera/luz; pós fica de fora) ----------
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, W / H, sb.versao>=7?.015:.5, 900);
// V7.1: fundo vazio (engine/inspetor.js) no quadro do meio de cada cena; só lê a cena (o pacote não muda) e vai
// para <pacote>.fundo-v7.json, que a folha do motor rust (tools/folha-rust.mjs) transforma em aviso
const { medirFundoV7, inspecionar } = await import('../engine/inspetor.js');
const cameraV7 = camera; // exportarTrilhasCena tem um "camera" local (lista)
const fundoV7 = {};
const gravarFundoV7 = (arq, indices) => {
  if (sb.versao >= 7) writeFileSync(`${arq}.fundo-v7.json`, `${JSON.stringify({ versao: sb.versao, cenas: Object.fromEntries(indices.filter((i) => fundoV7[i]).map((i) => [i, fundoV7[i]])) })}\n`);
  else rmSync(`${arq}.fundo-v7.json`, { force: true });
};
const horarioInicial = (() => {
  const h = sb.ambiente?.horario;
  return Array.isArray(h) ? (Array.isArray(h[0]) ? h[0][1] : h[0]) : sb.ambiente?.ciclo ? 'dia' : h || 'dia';
})();
const env = setupEnvironment(scene, { time: horarioInicial, area: 30, fogFar: 420 });
scene.add(env.sun.target);
env.sun.shadow.bias = -0.0004;
env.sun.shadow.normalBias = 0.04;
// palco.js: basica/media sem perfil usa mapa 1536 (o env nasce 2048);
// com perfil, sombraMapa do perfil vence (1024/1536/2048/4096)
const qualidadePalco = perfil?.qualidade || sb.qualidade || 'alta';
if (qualidadePalco === 'basica' || qualidadePalco === 'media') env.sun.shadow.mapSize.set(1536, 1536);
if (perfil?.sombraMapa) env.sun.shadow.mapSize.set(perfil.sombraMapa, perfil.sombraMapa);
const fundos = criarFundos(scene, { lotes, maxFundos: sobDemanda ? 3 : 0, texturaLeve: perfil?.nome === 'economico' });

// ---------- cenas (montagem preguiçosa, como o player) ----------
const cenas = sb.cenas.map((def) => ({ def, pronta: false }));
let noiteAgora = 0;
const cameraEm = criarCameraEm({
  aspecto: W / H,
  cenaAnterior: (c) => { const a = cenas[cenas.indexOf(c) - 1]; return a ? garantir(a) : null; },
  posicionar: (a, t) => { if (a._tPos === t) return; const v = ctx.vento; ctx.vento = false; atualizarCena(a, t, palavras, true); ctx.vento = v; a._tPos = t; },
});
const ctx = {
  fps:sb.formato.fps, scene, cameraEm, visual: sb.visual || {}, layoutAtual: () => fundos.rotasAtuais(), versao: sb.versao, perfil, lotes,
  cenas: sb.cenas, // V6.12: física que continua entre cenas (igual ao player)
  fundoDe: (d) => ({ ...(sb.ambiente || {}), ...(d.ambiente || {}) }).fundo,
  ambienteDe: (d) => ({ ...(sb.ambiente || {}), ...(d.ambiente || {}) }), // V6.1: buraco na física
  aspecto: W / H, dimAtual: () => fundos.dimAtual(), pegadasAtuais: () => fundos.pegadasAtuais(), ehInterno: (f) => INTERNOS.has(f), nivel: () => 0, noiteAtual: () => noiteAgora,
};
function garantir(c) {
  if (c.pronta) return c;
  const i = cenas.indexOf(c);
  try {
    Object.assign(c, construirCena(c.def, ctx), { pronta: true });
  } catch (e) { throw new Error(`Cena ${i + 1} (${c.def.inicio}s): ${e.message}`); }
  return c;
}
const cenaEm = (t) => { let r = cenas[0]; for (const c of cenas) if (t >= c.def.inicio) r = c; return r; };

// camada 2D sem DOM (tools/camada2d.mjs): réplica de sobreposicao.js +
// legendas.js + efeitos.js; elementos por quadro + sprites rasterizados
// p/ o Rust desenhar por cima do 3D (quad texturizado) e anotação de
// efeitos (canvas/PiP) por quadro. Projeção/âncora iguais às do player
// (sobreposicao.js: projetar/ponto3d; vinheta com alvo usa a caixa
// projetada do objeto; lupa/janela sem pos usam a caixa do holder).
const projetar2d = (p) => {
  camera.updateMatrixWorld();
  const v = p.clone().project(camera);
  return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H, v.z < 1];
};
const ponto3d2d = (cena, p, t) => {
  if (Array.isArray(p)) return new THREE.Vector3(...norm3(p, 0));
  if (p.ancora && p.parte) {
    const pt = cena.ents[p.ancora]?.obj?.userData.partes?.[p.parte];
    if (pt) { pt.obj.updateWorldMatrix(true, false); return pt.obj.localToWorld(pt.centro.clone()); }
  }
  if (p.ancora && !p.desloca) {
    const ent = cena.ents[p.ancora];
    const tr = trajeto(ent, t);
    return new THREE.Vector3(tr.x, tr.y + (ent.baseY || 0) + ent.tamanho[1] * (p.alturaRel ?? 0.5) + (p.y || 0), tr.z);
  }
  return resolverPonto(cena, p, t, new THREE.Vector3());
};
const caixaTela2d = (cena, alvo, caixa) => {
  const ent = cena.ents[alvo];
  if (!ent) return null;
  const B = new THREE.Box3();
  const V2 = new THREE.Vector3();
  if (caixa) {
    B.makeEmpty();
    for (let i = 0; i < 8; i++) {
      B.expandByPoint(ent.obj.localToWorld(V2.set(
        caixa[0] + (i & 1 ? 0.5 : -0.5) * caixa[3],
        caixa[1] + (i & 2 ? 0.5 : -0.5) * caixa[4],
        caixa[2] + (i & 4 ? 0.5 : -0.5) * caixa[5],
      )));
    }
  } else B.setFromObject(ent.obj);
  if (B.isEmpty()) return null;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const [sx, sy] = projetar2d(V2.set(i & 1 ? B.max.x : B.min.x, i & 2 ? B.max.y : B.min.y, i & 4 ? B.max.z : B.min.z));
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }
  return [x0, y0, x1, y1];
};
// caixa projetada do holder (efeitos.js retangulosImportantes): null se
// vazia ou com canto atrás da câmera
const caixaEntidade2d = (cena, ent) => {
  const B = new THREE.Box3().setFromObject(ent.holder);
  if (B.isEmpty()) return null;
  const V2 = new THREE.Vector3();
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const [sx, sy, naFrente] = projetar2d(V2.set(
      i & 1 ? B.max.x : B.min.x, i & 2 ? B.max.y : B.min.y, i & 4 ? B.max.z : B.min.z));
    if (!naFrente) return null;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx);
    y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }
  return [x0, y0, x1, y1];
};
// câmera de lupa/janela/tela dividida (efeitos.js renderPips): mesma cena
// com a câmera do efeito e sem transição, no tempo visual
const cameraPip2d = (cena, camDef, tv) => {
  const falsa = { ...cena, def: { ...cena.def, camera: camDef || cena.def.camera, transicao: null }, _obst: {} };
  const c = cameraEm(falsa, tv);
  return { posicao: [c.pos.x, c.pos.y, c.pos.z], alvo: [c.look.x, c.look.y, c.look.z], fov: c.fov };
};
const camada2d = criarCamada2D({
  W, H, sb, palavras, icones: ICONES,
  util: { clamp, lerp, smooth, popBack, CURVAS, chaves, hash, naTela },
  projetar: projetar2d, ponto3d: ponto3d2d, caixaTela: caixaTela2d,
  cameraPip: cameraPip2d, caixaEntidade: caixaEntidade2d,
});

// ambiente da cena (primeiro horário). O horário dinâmico (lista/ciclo) é aplicado por quadro em
// prepararQuadro só na V7; V1–V6 seguem com o primeiro horário (saída congelada) e isso é declarado.
let ambAtual = null;
let ambInfo = null;
const naoExportadoGlobal = new Set([
  'camada 2D (sobreposicao.js: títulos, textos, rótulos, guias) — elementos por quadro exportados; sprites rasterizados (canvas2d) só no binário (seção TEXTURAS), JSON leva só o hash',
  'legendas queimadas (legendas.js) — elementos por quadro exportados; sprites só no binário, JSON leva só o hash',
  'efeitos do player (efeitos.js: flash, lupa/janela/PiP, tela dividida, relâmpago, filtro/transformação do canvas) — overlay e anotação por quadro exportados; desenho no passe de efeitos do Rust, sprites só no binário',
  'pós-processamento do palco (palco.js) — config exportada no manifesto (storyboard.qualidade/profundidade/grao); MSAA/GTAO/bloom/bokeh/grade aplicados pelo Rust (rust/src/pos.rs), sem WebGL aqui',
  'ambiente PMREM RoomEnvironment (scene.environment) — intensidade exportada (ambiente.intensidadeAmbiente); Rust aproxima por direção da normal, sem PMREM de verdade',
  'conteúdo de texturas de canvas (fundos/escritas/mundos) — pixels só no binário (seção TEXTURAS); JSON leva só o hash',
  'texto de placaTexto/escritas como imagem — pixels só no binário; fonte do sistema substitui a pedida (registrada no manifesto)',
  'dados crus de geometria/instâncias — só hash+contagem nesta fatia (binário é a etapa 4)',
  'vidro V6 (assets/scenery/buildings.js + palco.js): reflexo do céu por env map do palco só no JS; o Rust usa o tom de céu por vértice',
  'vento V3–V5 das plantas (onBeforeCompile antigo, sem userData.vento) — o Rust desenha parado; o vento V6 (userData.vento.formula "v6") vai por quadro e o Rust aplica (fn vento_v6)',
]);
function aplicarAmbiente(cena) {
  const amb = { ...(sb.ambiente || {}), ...(cena.def.ambiente || {}) };
  if (!(sb.versao >= 7) && (Array.isArray(amb.horario) || amb.ciclo)) naoExportadoGlobal.add('horário dinâmico interpolado (lista/ciclo) — usado só o primeiro horário');
  const horario = Array.isArray(amb.horario) ? (Array.isArray(amb.horario[0]) ? amb.horario[0][1] : amb.horario[0]) : amb.ciclo ? 'dia' : amb.horario || 'dia';
  const clima = amb.clima || 'limpo';
  const fundo = amb.fundo ?? 'campo';
  const temRua = (cena.def.objetos || []).some((o) => o.asset === 'rua_reta' || o.asset === 'cruzamento');
  const v3 = !!cena.def.vida;
  const v4 = sb.versao >= 4;
  const chave = JSON.stringify([horario, clima, fundo, amb.chao, amb.decoracao, amb.nuvens, amb.sol, temRua, v3, cena.def.vida?.vegetacao, v4, amb.variacao, amb.horizonte, amb.corte, amb.buraco, amb.povoado, amb.raios, ...(sb.versao >= 7 && (amb.ciclo || Array.isArray(amb.horario)) ? [amb.horario, amb.ciclo] : [])]); // V7: cena fixa depois de uma que anoitece não herda a noite
  if (chave === ambAtual) return { horario, clima, fundo };
  if (sb.versao >= 7) fundos.estrelas.material.opacity = 1; // igual ao player
  ambAtual = chave;
  setEnvironmentTime(scene, env, horario);
  ambInfo = fundos.aplicar(env, { fundo, chao: amb.chao, clima, horario, nuvens: amb.nuvens, sol: amb.sol, v3, v4, v5: sb.versao >= 5, horizonte: amb.horizonte, v6: sb.versao >= 6, v7: sb.versao >= 7, corte: amb.corte, buraco: amb.buraco, povoado: amb.povoado, raios: amb.raios, variacao: amb.variacao || 0, vegetacao: (cena.def.vida?.vegetacao ?? 1) * (v4 && perfil ? perfil.vegetacao : 1) });
  fundos.noite(horario === 'noite' ? 1 : 0);
  noiteAgora = horario === 'noite' ? 1 : 0;
  const horiz = ambInfo.ceu[1];
  scene.fog.color.set(horiz);
  scene.background = new THREE.Color(horiz);
  scene.fog.near = 70;
  scene.fog.far = 420;
  env.hemi.intensity *= 0.8;
  if (clima === 'chuva' || clima === 'tempestade') { env.sun.intensity *= 0.45; env.hemi.intensity *= 0.9; scene.fog.near = 25; }
  if (clima === 'neblina') { scene.fog.near = 8; scene.fog.far = 90; }
  const noite = horario === 'noite';
  if (ambInfo.interno) { scene.background = new THREE.Color('#e9dfcc'); scene.fog.color.set('#e9dfcc'); scene.fog.near = 26; scene.fog.far = 80; }
  if (ambInfo.fundoAgua) { const rio = ambInfo.fundo === 'fundo_rio'; scene.fog.color.set(rio ? '#4f7f4a' : '#1b7fb3'); scene.background = new THREE.Color(rio ? '#4f7f4a' : '#1b7fb3'); scene.fog.near = rio ? 6 : 12; env.sun.color.set(rio ? '#e6f5c8' : '#bfe9ff'); }
  if (ambInfo.espaco) { scene.background = new THREE.Color('#05060f'); scene.fog.near = 400; }
  const decorar = amb.decoracao !== false && ambInfo.chao === 'grama' && !temRua && !ambInfo.interno;
  if (ambInfo.fixo && ambInfo.chao !== 'grama') fundos.chaoMesh.material.color.set(ambInfo.chao === 'terra' ? '#9c7a52' : ambInfo.chao === 'areia' ? '#e6d3a1' : ambInfo.chao !== 'concreto' && CHAO[ambInfo.chao] ? CHAO[ambInfo.chao] : '#bdbdb7');
  fundos.decoracao.visible = decorar;
  return { horario, clima, fundo };
}

// ---------- serialização determinística ----------
const r6 = (x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 + 0 : x); // +0 mata -0
// componente ausente/não finito (ex.: left/right/top/bottom da câmera de
// sombra perspectiva de PointLight/SpotLight) vira null no JSON e NaN no
// binário — sem isto o undefined virava null no JSON e NaN no binário e o
// conferir-pacote acusava diferença onde não há (etapa 15)
const r6n = (x) => (Number.isFinite(x) ? r6(x) : null);
const vec = (v) => [r6(v.x), r6(v.y), r6(v.z)];
const cor = (c) => (c ? [r6(c.r), r6(c.g), r6(c.b)] : null);
const sha = (dados) => createHash('sha256').update(dados).digest('hex');
const hashArray = (arr) => sha(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength));
// InstancedMesh: só as primeiras `count` matrizes/cores valem (o resto do
// array é capacidade com resíduo de quadros anteriores — ex.: lote_instanciado
// sincronizado com menos casas visíveis). Hash e bytes crus vão fatiados no
// count; sem fatiar, o hash mudava pelo resíduo e o pacote levava matriz morta.
const hashInstancias = (o) => ({
  count: o.count,
  matrizesHash: hashArray(o.instanceMatrix.array.subarray(0, o.count * 16)),
  coresHash: o.instanceColor ? hashArray(o.instanceColor.array.subarray(0, o.count * 3)) : null,
});
const cruInstancias = (o) => ({
  count: o.count,
  matrizes: o.instanceMatrix.array.slice(0, o.count * 16),
  cores: o.instanceColor ? o.instanceColor.array.slice(0, o.count * 3) : null,
});

// JSON em fluxo (etapa 15): projeto longo (ex.: 158,7 s de trilhas) passa do
// limite de string do V8 e JSON.stringify(pacote) morria com RangeError
// "Invalid string length" — tanto no hashPacote quanto na escrita do JSON de
// trilhas, inclusive no modo binário (que só precisa do hash). Serializa
// emitindo pedaços, byte a byte igual ao JSON.stringify (compacto p/ o hash,
// indentado com 1 espaço p/ o arquivo): hashPacote e arquivo não mudam.
const cacheChaveJson = new Map(); // chave -> '"chave":' (e variante indentada)
const recuoJson = ['\n'];
function serializarJson(valor, emitir, indentado, nivel = 0, chave = '') {
  let v = valor;
  if (v !== null && typeof v === 'object' && typeof v.toJSON === 'function') v = v.toJSON(chave);
  if (v === null || typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') {
    emitir(JSON.stringify(v));
    return true;
  }
  if (Array.isArray(v)) {
    if (!v.length) { emitir('[]'); return true; }
    // lista so de numeros finitos/booleanos (matrizes das trilhas): join
    // da o mesmo texto que JSON.stringify item a item, sem recursao
    if (!indentado) {
      const tipo = typeof v[0];
      if (tipo === 'number' || tipo === 'boolean') {
        let soEscalar = true;
        for (let i = 0; i < v.length; i++) {
          if (typeof v[i] !== tipo || (tipo === 'number' && !Number.isFinite(v[i]))) { soEscalar = false; break; }
        }
        if (soEscalar) { emitir(`[${v.join(',')}]`); return true; }
      }
    }
    emitir('[');
    for (let i = 0; i < v.length; i++) {
      if (i) emitir(',');
      if (indentado) {
        while (recuoJson.length <= nivel + 1) recuoJson.push(`\n${' '.repeat(recuoJson.length)}`);
        emitir(recuoJson[nivel + 1]);
      }
      const item = v[i];
      if (item === null || typeof item === 'number' || typeof item === 'boolean' || typeof item === 'string') {
        emitir(JSON.stringify(item));
      } else if (!serializarJson(item, emitir, indentado, nivel + 1, String(i))) emitir('null');
    }
    if (indentado) emitir(recuoJson[nivel]);
    emitir(']');
    return true;
  }
  if (typeof v === 'object') {
    const entradas = [];
    for (const k of Object.keys(v)) {
      const item = v[k];
      const resolvido = item !== null && typeof item === 'object' && typeof item.toJSON === 'function' ? item.toJSON(k) : item;
      if (resolvido !== undefined && typeof resolvido !== 'function' && typeof resolvido !== 'symbol') entradas.push(k);
    }
    if (!entradas.length) { emitir('{}'); return true; }
    emitir('{');
    for (let i = 0; i < entradas.length; i++) {
      const k = entradas[i];
      if (i) emitir(',');
      if (indentado) {
        while (recuoJson.length <= nivel + 1) recuoJson.push(`\n${' '.repeat(recuoJson.length)}`);
        emitir(recuoJson[nivel + 1]);
      }
      const chaveCache = indentado ? `1${k}` : `0${k}`;
      let textoChave = cacheChaveJson.get(chaveCache);
      if (!textoChave) {
        textoChave = `${JSON.stringify(k)}:${indentado ? ' ' : ''}`;
        if (cacheChaveJson.size >= 4096) cacheChaveJson.clear();
        cacheChaveJson.set(chaveCache, textoChave);
      }
      emitir(textoChave);
      const item = v[k];
      if (item === null || typeof item === 'number' || typeof item === 'boolean' || typeof item === 'string') {
        emitir(JSON.stringify(item));
      } else serializarJson(item, emitir, indentado, nivel + 1, k);
    }
    if (indentado) emitir(recuoJson[nivel]);
    emitir('}');
    return true;
  }
  return false; // undefined/função/símbolo: fora, como no JSON.stringify
}
function hashJsonCompacto(valor) {
  const hash = createHash('sha256');
  let pedacos = [];
  let tamanho = 0;
  serializarJson(valor, (p) => {
    pedacos.push(p); tamanho += p.length;
    if (tamanho >= 1048576) { hash.update(pedacos.join('')); pedacos = []; tamanho = 0; }
  }, false);
  if (pedacos.length) hash.update(pedacos.join(''));
  return hash.digest('hex');
}
function escreverJsonIndentado(caminho, valor) {
  const fd = openSync(caminho, 'w');
  try {
    let pedacos = [];
    let tamanho = 0;
    const descarregar = () => { if (pedacos.length) { writeSync(fd, pedacos.join('')); pedacos = []; tamanho = 0; } };
    serializarJson(valor, (p) => {
      pedacos.push(p); tamanho += p.length;
      if (tamanho >= 1048576) descarregar();
    }, true);
    pedacos.push('\n');
    descarregar();
  } finally { closeSync(fd); }
}

// dados crus por hash de geometria (só no modo binário; cópia, porque a
// geometria viva pode mudar nos quadros seguintes e gerar outro hash)
const geometriasCruas = new Map();

const cacheGeometriaObjeto = new WeakMap(); // geo -> {digital, hash, desc}
const cacheNomesAtributos = new WeakMap(); // geo -> nomes ordenados
function digitalGeometria(geo) {
  // mesma digital que o hashGeometria das trilhas já usava: versão de cada
  // atributo + índice + drawRange (atributo que muda sobe a versão no three)
  let nomes = cacheNomesAtributos.get(geo);
  if (!nomes || nomes.length !== Object.keys(geo.attributes).length
    || nomes.some((n) => !(n in geo.attributes))) {
    nomes = Object.keys(geo.attributes).sort();
    cacheNomesAtributos.set(geo, nomes);
  }
  return {
    nomes,
    versoes: nomes.map((n) => geo.attributes[n].version),
    indiceVersao: geo.index?.version ?? -1,
    drawRange: [geo.drawRange.start, geo.drawRange.count],
  };
}
const digitalIgual = (a, b) => a.indiceVersao === b.indiceVersao
  && a.drawRange[0] === b.drawRange[0] && a.drawRange[1] === b.drawRange[1]
  && a.nomes.length === b.nomes.length
  && a.nomes.every((n, i) => n === b.nomes[i] && a.versoes[i] === b.versoes[i]);

function descreverGeometria(geo, registro) {
  const digital = digitalGeometria(geo);
  const emCache = cacheGeometriaObjeto.get(geo);
  if (emCache && digitalIgual(emCache.digital, digital)) {
    if (!registro.has(emCache.hash)) registro.set(emCache.hash, { hash: emCache.hash, ...emCache.desc });
    if (modoBinario && !geometriasCruas.has(emCache.hash)) capturarGeometriaCrua(geo, emCache.hash);
    return emCache.hash;
  }
  const atributos = {};
  let vertices = 0;
  for (const nome of Object.keys(geo.attributes).sort()) {
    const a = geo.attributes[nome];
    atributos[nome] = {
      itemSize: a.itemSize, count: a.count, tipo: a.array.constructor.name,
      normalizado: !!a.normalized, hash: hashArray(a.array),
    };
    if (nome === 'position') vertices = a.count;
  }
  const indice = geo.index
    ? { count: geo.index.count, tipo: geo.index.array.constructor.name, hash: hashArray(geo.index.array) }
    : null;
  const desc = {
    tipo: geo.type, vertices, indices: indice ? indice.count : 0,
    atributos, indice,
    grupos: (geo.groups || []).map((g) => ({ start: g.start, count: g.count, materialIndex: g.materialIndex ?? 0 })),
    drawRange: { start: geo.drawRange.start, count: geo.drawRange.count === Infinity ? null : geo.drawRange.count },
    morphs: Object.keys(geo.morphAttributes || {}).sort(),
  };
  const hash = sha(JSON.stringify(desc));
  cacheGeometriaObjeto.set(geo, { digital, hash, desc });
  if (!registro.has(hash)) registro.set(hash, { hash, ...desc });
  if (modoBinario && !geometriasCruas.has(hash)) capturarGeometriaCrua(geo, hash);
  return hash;
}

function capturarGeometriaCrua(geo, hash) {
  const crus = {};
  for (const nome of Object.keys(geo.attributes).sort()) {
    const a = geo.attributes[nome];
    crus[nome] = { itemSize: a.itemSize, count: a.count, tipo: a.array.constructor.name, normalizado: !!a.normalized, array: a.array.slice() };
  }
  geometriasCruas.set(hash, {
    atributos: crus,
    indice: geo.index ? { count: geo.index.count, tipo: geo.index.array.constructor.name, array: geo.index.array.slice() } : null,
    morphs: Object.keys(geo.morphAttributes || {}).sort(),
  });
}

// pixels de textura de canvas por hash (só no modo binário). Etapa 12:
// comprime na captura (deflate nível 6; nível 9 custava ~2x o tempo por
// ~0,2% de tamanho) em vez de reter os pixels crus até o fim — na cidade
// eram 60,5 MB crus retidos p/ 0,74 MB comprimidos (RSS do exportador).
const texturasCruas = new Map();
const hashCanvasCache = new WeakMap(); // canvas -> {versao, hash}
// V7.2 otimização: em partes, texturasCruas é limpo entre cenas e o mesmo canvas era comprimido de novo em cada parte;
// guarda o deflate por canvas + versão (a versão muda quando o desenho muda, como no hashCanvasCache) — mesmos bytes
const comprimidoCanvasCache = new WeakMap();
function comprimirPixelsCanvas(img) {
  const bruto = () => deflateRawSync(Buffer.from(img.pixels.buffer, img.pixels.byteOffset, img.pixels.byteLength), { level: 6 });
  if (process.env.MM_EXPORT_REFERENCIA === '1') return bruto();
  const c = comprimidoCanvasCache.get(img);
  if (c && c.versao === img.versao && c.largura === img.width && c.altura === img.height) return c.comprimido;
  const comprimido = bruto();
  comprimidoCanvasCache.set(img, { versao: img.versao, largura: img.width, altura: img.height, comprimido });
  return comprimido;
}
function descreverTextura(tex) {
  if (!tex) return null;
  const img = tex.image || {};
  const desc = {
    tipo: tex.isCanvasTexture ? 'CanvasTexture' : tex.constructor.name,
    largura: img.width ?? null, altura: img.height ?? null,
    wrapS: tex.wrapS, wrapT: tex.wrapT,
    repeat: [r6(tex.repeat.x), r6(tex.repeat.y)], offset: [r6(tex.offset.x), r6(tex.offset.y)],
    colorSpace: tex.colorSpace, anisotropy: tex.anisotropy,
    flipY: tex.flipY !== false,
    conteudoExportado: false,
  };
  if (img instanceof Canvas2D) {
    // etapa 11: hash dos pixels entra na descrição (material muda se o
    // desenho muda — escrita escrevendo vira variante por quadro, como o
    // plano de corte) e os pixels vão p/ a seção TEXTURAS do binário
    let cache = hashCanvasCache.get(img);
    if (!cache || cache.versao !== img.versao) {
      cache = { versao: img.versao, hash: sha(Buffer.from(img.pixels.buffer, img.pixels.byteOffset, img.pixels.byteLength)) };
      hashCanvasCache.set(img, cache);
    }
    // fora do cache-miss: em partes, texturasCruas é limpo entre cenas e o
    // canvas reaproveitado precisa recapturar (senão falta pixel no pacote)
    if (modoBinario && !texturasCruas.has(cache.hash)) {
      texturasCruas.set(cache.hash, {
        largura: img.width, altura: img.height,
        comprimido: comprimirPixelsCanvas(img),
      });
    }
    desc.pixelsHash = cache.hash;
    desc.conteudoExportado = true; // pixels capturados; vão no binário (JSON leva o hash)
  }
  return desc;
}

const cacheHashDescricao = new Map(); // etapa 12: desc serializada -> hash
// Cache por objeto material (velocidade, fatia C): a descrição era montada
// e serializada a cada nó/quadro (12% do tempo da cidade no perfil).
// "Foto" = todos os valores que a descrição lê, numa lista plana; foto
// igual => descrição e hash iguais, sem remontar/serializar/hashear
// shader. Valor que muda abaixo do r6 só causa cache-miss (recalcula a
// mesma descrição). Material com defines fica fora do cache (objeto
// mutável sem foto barata). Saída byte a byte igual à sem cache.
const CHAVES_COR = ['color', 'emissive', 'specular', 'groundColor'];
const CHAVES_ESCALAR = ['roughness', 'metalness', 'emissiveIntensity', 'opacity', 'alphaTest', 'side', 'flatShading',
  'vertexColors', 'fog', 'toneMapped', 'transparent', 'depthWrite', 'depthTest', 'polygonOffset',
  'polygonOffsetFactor', 'polygonOffsetUnits', 'size', 'sizeAttenuation', 'linewidth', 'shininess',
  'envMapIntensity', 'aoMapIntensity', 'lightMapIntensity', 'bumpScale', 'normalScale', 'displacementScale',
  'transmission', 'ior', 'thickness']; // V7.2: os 3 últimos só existem no MeshPhysicalMaterial (o Rust vira vidro)
// V7.2 vidro/reflexo (só "versao": 7): userData.vidro (true ou {opacidade, ior}) e userData.reflexo (0..1, SSR do
// ultra) do MATERIAL vão na descrição; os do Mesh já vão no userData do nó. Convenção completa em rust/src/desenho.rs
// (fn vidro_do_material). Texto estável p/ a foto do cache.
const udVidroV7 = (mat) => (sb.versao >= 7 && (mat.userData?.vidro || typeof mat.userData?.reflexo === 'number')
  ? JSON.stringify([mat.userData.vidro ?? null, mat.userData.reflexo ?? null]) : null);
const CHAVES_MAPA = ['map', 'alphaMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap', 'normalMap', 'lightMap'];
const cacheDescricaoMaterial = new WeakMap(); // mat -> { foto, hash, desc, texturas }
function fotoMaterial(mat) {
  if (mat.defines && Object.keys(mat.defines).length) return null;
  const foto = [mat.type, mat.name || ''];
  for (const k of CHAVES_COR) {
    const c = mat[k]?.isColor ? mat[k] : null;
    foto.push(c ? c.r : null, c ? c.g : null, c ? c.b : null);
  }
  for (const k of CHAVES_ESCALAR) foto.push(mat[k] !== undefined && typeof mat[k] !== 'object' ? mat[k] : null);
  foto.push(mat.normalScale?.isVector2 ? mat.normalScale.x : null, mat.normalScale?.isVector2 ? mat.normalScale.y : null);
  for (const k of CHAVES_MAPA) {
    const tex = mat[k];
    if (!tex) { foto.push(null); continue; }
    const img = tex.image || {};
    foto.push(tex, img, img.width ?? null, img.height ?? null, tex.wrapS, tex.wrapT,
      tex.repeat.x, tex.repeat.y, tex.offset.x, tex.offset.y, tex.colorSpace, tex.anisotropy,
      tex.flipY !== false, img instanceof Canvas2D ? img.versao : null);
  }
  const shader = !!(mat.isShaderMaterial || mat.isRawShaderMaterial);
  foto.push(shader);
  if (shader) {
    for (const nome of Object.keys(mat.uniforms || {}).sort()) {
      const v = mat.uniforms[nome].value;
      foto.push(nome, v?.isColor ? v.r : null, v?.isColor ? v.g : null, v?.isColor ? v.b : null,
        typeof v === 'number' ? v : null,
        v?.isVector2 ? v.x : null, v?.isVector2 ? v.y : null,
        v?.isVector3 ? v.x : null, v?.isVector3 ? v.y : null, v?.isVector3 ? v.z : null,
        v === null ? 'null' : typeof v);
    }
    foto.push(mat.vertexShader || '', mat.fragmentShader || '');
  }
  foto.push(mat.onBeforeCompile && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? mat.onBeforeCompile : null);
  const planos = mat.clippingPlanes || [];
  foto.push(planos.length);
  for (const pl of planos) foto.push(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
  foto.push(mat.colorWrite === false, !!mat.stencilWrite,
    mat.stencilWrite ? (mat.stencilRef ?? 0) : null,
    mat.stencilWrite ? mat.stencilFunc : null, mat.stencilWrite ? mat.stencilFail : null,
    mat.stencilWrite ? mat.stencilZFail : null, mat.stencilWrite ? mat.stencilZPass : null);
  foto.push(udVidroV7(mat));
  return foto;
}
const fotoIgual = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
// mesma sequencia de valores de fotoMaterial, comparando com a foto em
// cache sem montar lista nova (o hit era o caminho quente: array de
// ~80 itens + every a cada no/quadro). Diverge => false na hora.
function fotoIgualMaterial(mat, foto) {
  if (mat.defines && Object.keys(mat.defines).length) return false;
  let i = 0;
  const eq = (v) => foto[i++] === v;
  if (!eq(mat.type) || !eq(mat.name || '')) return false;
  for (const k of CHAVES_COR) {
    const c = mat[k]?.isColor ? mat[k] : null;
    if (!eq(c ? c.r : null) || !eq(c ? c.g : null) || !eq(c ? c.b : null)) return false;
  }
  for (const k of CHAVES_ESCALAR) {
    if (!eq(mat[k] !== undefined && typeof mat[k] !== 'object' ? mat[k] : null)) return false;
  }
  if (!eq(mat.normalScale?.isVector2 ? mat.normalScale.x : null)
    || !eq(mat.normalScale?.isVector2 ? mat.normalScale.y : null)) return false;
  for (const k of CHAVES_MAPA) {
    const tex = mat[k];
    if (!tex) { if (!eq(null)) return false; continue; }
    const img = tex.image || {};
    if (!eq(tex) || !eq(img) || !eq(img.width ?? null) || !eq(img.height ?? null)
      || !eq(tex.wrapS) || !eq(tex.wrapT) || !eq(tex.repeat.x) || !eq(tex.repeat.y)
      || !eq(tex.offset.x) || !eq(tex.offset.y) || !eq(tex.colorSpace)
      || !eq(tex.anisotropy) || !eq(tex.flipY !== false)
      || !eq(img instanceof Canvas2D ? img.versao : null)) return false;
  }
  const shader = !!(mat.isShaderMaterial || mat.isRawShaderMaterial);
  if (!eq(shader)) return false;
  if (shader) {
    for (const nome of Object.keys(mat.uniforms || {}).sort()) {
      const v = mat.uniforms[nome].value;
      if (!eq(nome) || !eq(v?.isColor ? v.r : null) || !eq(v?.isColor ? v.g : null)
        || !eq(v?.isColor ? v.b : null) || !eq(typeof v === 'number' ? v : null)
        || !eq(v?.isVector2 ? v.x : null) || !eq(v?.isVector2 ? v.y : null)
        || !eq(v?.isVector3 ? v.x : null) || !eq(v?.isVector3 ? v.y : null)
        || !eq(v?.isVector3 ? v.z : null) || !eq(v === null ? 'null' : typeof v)) return false;
    }
    if (!eq(mat.vertexShader || '') || !eq(mat.fragmentShader || '')) return false;
  }
  if (!eq(mat.onBeforeCompile && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile
    ? mat.onBeforeCompile : null)) return false;
  const planos = mat.clippingPlanes || [];
  if (!eq(planos.length)) return false;
  for (const pl of planos) {
    if (!eq(pl.normal.x) || !eq(pl.normal.y) || !eq(pl.normal.z) || !eq(pl.constant)) return false;
  }
  return eq(mat.colorWrite === false) && eq(!!mat.stencilWrite)
    && eq(mat.stencilWrite ? (mat.stencilRef ?? 0) : null)
    && eq(mat.stencilWrite ? mat.stencilFunc : null)
    && eq(mat.stencilWrite ? mat.stencilFail : null)
    && eq(mat.stencilWrite ? mat.stencilZFail : null)
    && eq(mat.stencilWrite ? mat.stencilZPass : null)
    && eq(udVidroV7(mat))
    && i === foto.length;
}
// V6.18 vento V6 das plantas (engine/vegetacao.js, materialVentoV6): o material marcado com
// userData.vento = { formula: 'v6', uRigidez } leva desc.vento = uRigidez e o quadro leva os uniforms
// (uniformesVentoV6). O Rust repete a fórmula em fn vento_v6 (rust/src/desenho.rs). O vento antigo
// (V3–V5, sem userData.vento) segue só com o hash do onBeforeCompile: o Rust desenha a planta parada.
// Trocar a fórmula: mude GLSL_VENTO_V6/ventoV6 (vegetacao.js) e fn vento_v6 (Rust) juntos; uniform novo
// entra em quadroVento() e em uniforme_vento() do Rust.
const ventoV6Mat = (mat) => (mat.userData?.vento?.formula === 'v6' ? mat.userData.vento : null);
const quadroVento = (u = uniformesVentoV6) => [u.uTempo.value, u.uVentoForca.value, u.uVentoDir.value.x, u.uVentoDir.value.y, u.uRajadaVel.value, u.uRajadaComp.value].map(r6);

function descreverMaterial(mat, registro, achados) {
  // contadores de achados iguais com ou sem cache
  for (const k of CHAVES_MAPA) if (mat[k]) achados.texturasCanvas++;
  if (mat.isShaderMaterial || mat.isRawShaderMaterial) achados.shadersProprios++;
  if (mat.onBeforeCompile && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && !ventoV6Mat(mat)) achados.onBeforeCompile++;
  if (mat.clippingPlanes?.length) achados.planosDeCorte += mat.clippingPlanes.length;
  const emCache = cacheDescricaoMaterial.get(mat);
  if (emCache && fotoIgualMaterial(mat, emCache.foto)) {
    if (!registro.has(emCache.hash)) registro.set(emCache.hash, { hash: emCache.hash, ...emCache.desc });
    // em partes texturasCruas limpa entre cenas: recaptura os pixels
    if (modoBinario) {
      for (const [pixelsHash, img] of emCache.texturas) {
        if (!texturasCruas.has(pixelsHash)) {
          texturasCruas.set(pixelsHash, {
            largura: img.width, altura: img.height,
            comprimido: comprimirPixelsCanvas(img),
          });
        }
      }
    }
    return emCache.hash;
  }
  const desc = { tipo: mat.type, nome: mat.name || '' };
  for (const k of CHAVES_COR) if (mat[k]?.isColor) desc[k] = cor(mat[k]);
  for (const k of CHAVES_ESCALAR) {
    if (mat[k] !== undefined && typeof mat[k] !== 'object') desc[k] = typeof mat[k] === 'number' ? r6(mat[k]) : mat[k];
  }
  if (mat.normalScale?.isVector2) desc.normalScale = [r6(mat.normalScale.x), r6(mat.normalScale.y)];
  for (const k of CHAVES_MAPA) {
    if (mat[k]) desc[k] = descreverTextura(mat[k]);
  }
  if (mat.isShaderMaterial || mat.isRawShaderMaterial) {
    desc.uniforms = {};
    for (const nome of Object.keys(mat.uniforms || {}).sort()) {
      const v = mat.uniforms[nome].value;
      desc.uniforms[nome] = v?.isColor ? cor(v) : typeof v === 'number' ? r6(v) : v?.isVector2 ? [r6(v.x), r6(v.y)] : v?.isVector3 ? vec(v) : v === null ? null : `(${typeof v})`;
    }
    desc.vertexShaderHash = sha(mat.vertexShader || '');
    desc.fragmentShaderHash = sha(mat.fragmentShader || '');
  }
  if (mat.onBeforeCompile && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
    desc.onBeforeCompileHash = sha(String(mat.onBeforeCompile));
    const vento = ventoV6Mat(mat);
    if (vento) desc.vento = vento.uRigidez;
  }
  if (mat.clippingPlanes?.length) {
    desc.planosDeCorte = mat.clippingPlanes.length;
    // etapa 10: a equação do plano (mundo) vai junto — só a contagem fazia o
    // desenho ignorar o corte e desenhar as tampas de stencil como malha
    // opaca. Plano que se move muda o hash do material e vira evento de
    // material por quadro (mesmo caminho de cor/opacidade). Mantém o lado
    // normal·p + constante >= 0, como o three.
    desc.planosCorte = mat.clippingPlanes.map((p) => [r6(p.normal.x), r6(p.normal.y), r6(p.normal.z), r6(p.constant)]);
    if (mat.clipIntersection) desc.clipIntersection = true; // V6.1 buraco: some só o que está dentro de todos os planos
  }
  // etapa 10: estado de stencil/cor só quando foge do padrão do three
  // (tampas de corte); material comum não ganha campo e o hash não muda.
  if (mat.colorWrite === false) desc.colorWrite = false;
  if (mat.stencilWrite) {
    desc.stencilWrite = true;
    desc.stencilRef = mat.stencilRef ?? 0;
    desc.stencilFunc = mat.stencilFunc;
    desc.stencilFail = mat.stencilFail;
    desc.stencilZFail = mat.stencilZFail;
    desc.stencilZPass = mat.stencilZPass;
  }
  if (mat.defines && Object.keys(mat.defines).length) desc.defines = mat.defines;
  if (udVidroV7(mat)) {
    const v = mat.userData.vidro;
    if (v) desc.vidro = typeof v === 'object' ? Object.fromEntries(['opacidade', 'ior'].filter((k) => typeof v[k] === 'number').map((k) => [k, r6(v[k])])) : true;
    if (typeof mat.userData.reflexo === 'number') desc.reflexo = r6(mat.userData.reflexo);
  }
  const serializada = JSON.stringify(desc);
  let hash = cacheHashDescricao.get(serializada);
  if (!hash) { hash = sha(serializada); cacheHashDescricao.set(serializada, hash); }
  if (!registro.has(hash)) registro.set(hash, { hash, ...desc });
  const foto = fotoMaterial(mat);
  if (foto) {
    const texturas = [];
    for (const k of CHAVES_MAPA) {
      if (desc[k]?.pixelsHash && mat[k]?.image instanceof Canvas2D) texturas.push([desc[k].pixelsHash, mat[k].image]);
    }
    cacheDescricaoMaterial.set(mat, { foto, hash, desc, texturas });
  }
  return hash;
}

function prepararQuadro(tReal) {
  const t = clamp(tReal, 0, sb.duracao);
  const cena = garantir(cenaEm(t));
  for (const c of cenas) if (c.pronta && c.grp) c.grp.visible = c === cena;
  const amb = aplicarAmbiente(cena);
  // V7: horário dinâmico, a mesma conta do player (engine/horario.js)
  const hor = horarioEm({ ...(sb.ambiente || {}), ...(cena.def.ambiente || {}) }, cena.def, t, sb.duracao);
  if (sb.versao >= 7 && hor.dinamico) {
    amb.dinamico = aplicarHorario(hor, { scene, env, fundos, ambInfo });
    noiteAgora = amb.dinamico.noiteK;
  }
  ctx.vento = ambInfo?.clima === 'vento' || ambInfo?.clima === 'tempestade';
  definirVento(ctx.vento, sb.versao >= 6 && ambInfo); // V6: força das rajadas pelo clima da cena (igual ao player)
  // efeitos.js: cena e câmera no tempo visual (lenta/acelerado/congelar);
  // legenda/textos/elementos/fundo seguem o tempo real, como no player
  const tv = tempoVisualEfeitos(cena.def, t);
  atualizarCena(cena, tv, palavras);
  cena._tPos = tv;

  let cam = cameraEm(cena, tv);
  const angDeslize = anguloDeslize(cena.def, t, { CURVAS });
  if (angDeslize) {
    const dir = new THREE.Vector3().subVectors(cam.look, cam.pos)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), angDeslize);
    cam = { ...cam, look: cam.pos.clone().add(dir) };
  }
  camera.position.copy(cam.pos);
  camera.lookAt(cam.look);
  camera.fov = cam.fov;
  camera.updateProjectionMatrix();
  const distCam = cam.pos.distanceTo(cam.look);
  const area = clamp(distCam * 0.9, 14, 90);
  const elevSol = amb.dinamico?.elevSol ?? ELEV[amb.horario] ?? 1;
  env.sun.target.position.copy(cam.look);
  env.sun.position.copy(cam.look).add(new THREE.Vector3(area * 0.5, area * 1.1 * elevSol, area * 0.8));
  Object.assign(env.sun.shadow.camera, { left: -area, right: area, top: area, bottom: -area, far: area * 5 });
  env.sun.shadow.camera.updateProjectionMatrix();
  if (ambInfo?.clima !== 'neblina') scene.fog.far = Math.max(520, distCam * 6);
  fundos.atualizar(t, cam.pos, cam.look, ambInfo);
  if (sb.versao >= 7) aplicarSubmerso(scene, cena, cam.pos); // V7: câmera debaixo d'água
  // etapa 11: escrita na resolução cheia do canvas (o render JS só reduz
  // placa longe da câmera; o pacote guarda o desenho cheio, determinístico)
  for (const es of cena.escritas || []) es.resolucao(camera, H, true);
  scene.updateMatrixWorld(true);
  // lote_instanciado (casas iguais): quem preenche count/matrizes é o
  // sincronizarInstancias do player a cada quadro; sem ele o pacote levava
  // as matrizes identidade da criação e o Rust desenhava as casas na origem
  // (prova cidade t=7,5s: placas flutuando, sem casas). Sem `vistas`: o corte
  // por frustum do player é só desempenho, a imagem é a mesma com todas as
  // visíveis — e o Rust não faz culling de instância.
  if (cena.instancias?.length) sincronizarInstancias(cena.instancias, cena.grp, null);
  return { t, tv, cena, amb, cam };
}

// só a cena ativa e o fundo atual: subárvores de outras cenas/fundos
// (invisíveis, guardadas pelo sobDemanda) não entram no pacote
function percorrerCena(cena, fn) {
  const pular = new Set(cenas.filter((c) => c !== cena && c.grp).map((c) => c.grp));
  for (const filho of scene.children) if (filho.name?.startsWith('fundo:') && !filho.visible) pular.add(filho);
  const rec = (o) => { if (pular.has(o)) return; fn(o); for (const f of o.children) rec(f); };
  rec(scene);
}

function amostrar(tReal, objetosOut = null) {
  const { t, tv, cena, amb, cam } = prepararQuadro(tReal);
  if (!modoTrilhas && sb.versao >= 7) fundoV7[cenas.indexOf(cena)] = medirFundoV7({ cena, camera, scene, W, H }); // V7.1 (--tempos)

  const geometrias = new Map();
  const materiais = new Map();
  const achados = { texturasCanvas: 0, shadersProprios: 0, onBeforeCompile: 0, planosDeCorte: 0, sprites: 0, escritas: 0, comUpdate: 0, comSetProgress: 0 };
  const nos = [];
  const luzes = [];
  const contagens = { nos: 0, malhas: 0, instanciadas: 0, instancias: 0, pontos: 0, linhas: 0, grupos: 0, luzes: 0, vertices: 0, indices: 0, triangulos: 0 };
  const indiceDe = new Map();
  percorrerCena(cena, (o) => {
    if (objetosOut) objetosOut.push(o);
    const idx = nos.length;
    indiceDe.set(o, idx);
    const no = {
      i: idx,
      pai: o.parent && indiceDe.has(o.parent) ? indiceDe.get(o.parent) : -1,
      nome: o.name || '',
      tipo: o.type,
      visivel: o.visible,
      matrizMundo: o.matrixWorld.elements.map(r6),
    };
    if (o.layers && o.layers.mask !== 1) no.camadas = o.layers.mask; // peca original fundida no corpo: fora das camadas de desenho
    if (o.renderOrder) no.renderOrder = o.renderOrder;
    if (o.frustumCulled === false) no.frustumCulled = false;
    if (o.castShadow) no.castShadow = true;
    if (o.receiveShadow) no.receiveShadow = true;
    const ud = o.userData || {};
    const flags = Object.keys(ud).filter((k) => typeof ud[k] !== 'function' && typeof ud[k] !== 'object').sort();
    if (flags.length) no.userData = Object.fromEntries(flags.map((k) => [k, ud[k]]));
    if (typeof ud.update === 'function') achados.comUpdate++;
    if (typeof ud.setProgress === 'function') achados.comSetProgress++;
    if (ud.ehEscrita) achados.escritas++;
    if (o.isSprite) achados.sprites++;
    if (o.geometry) {
      no.geometria = descreverGeometria(o.geometry, geometrias);
      const g = geometrias.get(no.geometria);
      contagens.vertices += g.vertices * (o.isInstancedMesh ? o.count : 1);
      contagens.indices += g.indices * (o.isInstancedMesh ? o.count : 1);
      if (o.isMesh) contagens.triangulos += Math.floor((g.indices || g.vertices) / 3) * (o.isInstancedMesh ? o.count : 1);
    }
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      no.materiais = mats.map((m) => descreverMaterial(m, materiais, achados));
    }
    if (o.isInstancedMesh) {
      no.instancias = hashInstancias(o);
      contagens.instanciadas++;
      contagens.instancias += o.count;
    }
    if (o.isMesh) contagens.malhas++;
    if (o.isPoints) contagens.pontos++;
    if (o.isLine) contagens.linhas++;
    if (o.isGroup) contagens.grupos++;
    if (o.isLight) {
      contagens.luzes++;
      const luz = {
        no: idx, tipo: o.type, cor: cor(o.color), intensidade: r6(o.intensity),
        posicao: vec(o.getWorldPosition(new THREE.Vector3())),
      };
      if (o.isHemisphereLight) luz.corChao = cor(o.groundColor);
      if (o.isDirectionalLight || o.isSpotLight) {
        luz.alvo = vec(o.target.getWorldPosition(new THREE.Vector3()));
        luz.sombra = {
          castShadow: o.castShadow, mapa: [o.shadow.mapSize.x, o.shadow.mapSize.y],
          bias: o.shadow.bias, normalBias: o.shadow.normalBias,
          camera: { left: r6n(o.shadow.camera.left), right: r6n(o.shadow.camera.right), top: r6n(o.shadow.camera.top), bottom: r6n(o.shadow.camera.bottom), near: r6n(o.shadow.camera.near), far: r6n(o.shadow.camera.far) },
        };
      }
      if (o.distance !== undefined) luz.distancia = r6(o.distance);
      if (o.decay !== undefined) luz.decay = r6(o.decay);
      if (o.angle !== undefined) luz.angulo = r6(o.angle);
      if (o.penumbra !== undefined) luz.penumbra = r6(o.penumbra);
      luzes.push(luz);
    }
    nos.push(no);
  });
  // SkinnedMesh (corpo fundido do personagem): ossos = pecas originais, na
  // ordem do skinIndex. Sem isto o desenho nao tem como fazer skinning.
  for (const [o, idx] of indiceDe) {
    if (!o.isSkinnedMesh || !o.skeleton) continue;
    nos[idx].ossos = o.skeleton.bones.map((b) => indiceDe.get(b) ?? -1);
    nos[idx].matrizLigacao = [...o.bindMatrix.elements];
    const inv = o.skeleton.boneInverses;
    const identidade = (e) => e.every((v, i) => v === (i % 5 === 0 ? 1 : 0));
    nos[idx].ossosInversas = inv && inv.some((m) => !identidade(m.elements))
      ? inv.flatMap((m) => [...m.elements]) : null;
  }
  contagens.nos = nos.length;
  contagens.geometriasUnicas = geometrias.size;
  contagens.materiaisUnicos = materiais.size;
  contagens.verticesUnicos = [...geometrias.values()].reduce((s, g) => s + g.vertices, 0);
  contagens.indicesUnicos = [...geometrias.values()].reduce((s, g) => s + g.indices, 0);

  const naoExportado = [...naoExportadoGlobal];
  if (achados.texturasCanvas) naoExportado.push(`${achados.texturasCanvas} usos de textura de canvas nesta amostra (pixels só no binário)`);
  if (achados.shadersProprios) naoExportado.push(`${achados.shadersProprios} ShaderMaterial próprios (uniforms exportados; GLSL só como hash)`);
  if (achados.onBeforeCompile) naoExportado.push(`${achados.onBeforeCompile} materiais com onBeforeCompile (só hash da função)`);
  // planos de corte: equação exportada (etapa 10), não é mais "não exportado"
  if (achados.sprites) naoExportado.push(`${achados.sprites} sprites — nó exportado, desenho não`);
  if (achados.escritas) naoExportado.push(`${achados.escritas} escritas/placas — texto desenhado nos pixels da textura (só no binário)`);

  return {
    t: r6(t),
    cena: { indice: cenas.indexOf(cena), inicio: cena.def.inicio, fim: cena.def.fim },
    // intensidadeAmbiente/exposicao replicam engine/player.js no horário
    // estático exportado (noite 0,07/0,72; fundo de água 0,22/0,88; resto
    // 0,32/0,88) — o Rust usa os dois no modelo de luz físico
    ambiente: {
      fundo: ambInfo?.fundo ?? amb.fundo, horario: amb.horario, clima: amb.clima, interno: !!ambInfo?.interno,
      intensidadeAmbiente: amb.dinamico ? r6(amb.dinamico.intensidadeAmbiente) : amb.horario === 'noite' ? 0.07 : ambInfo?.fundoAgua ? 0.22 : 0.32,
      exposicao: amb.dinamico ? r6(amb.dinamico.exposicao) : amb.horario === 'noite' ? 0.72 : 0.88,
    },
    camera: {
      posicao: vec(cam.pos), alvo: vec(cam.look), fov: r6(cam.fov),
      aspecto: r6(W / H), near: camera.near, far: camera.far,
    },
    fundo: scene.background?.isColor ? cor(scene.background) : null,
    nevoa: scene.fog ? { cor: cor(scene.fog.color), near: r6(scene.fog.near), far: r6(scene.fog.far) } : null,
    luzes,
    contagens,
    achados,
    geometrias: [...geometrias.values()].sort((a, b) => a.hash.localeCompare(b.hash)),
    materiais: [...materiais.values()].sort((a, b) => a.hash.localeCompare(b.hash)),
    nos,
    ...(() => {
      const q = camada2d.quadroEm(cena, t, { tv, clima: amb.clima, primeira: cenas.indexOf(cena) === 0 });
      return { elementos2d: q.elementos, ...(q.efeitos ? { efeitos: q.efeitos } : {}) };
    })(),
    naoExportado,
  };
}


// ---------- trilhas por quadro (fatia 2) ----------
const bytesTipo = { Float32Array: 4, Float64Array: 8, Uint32Array: 4, Int32Array: 4, Uint16Array: 2, Int16Array: 2, Uint8Array: 1, Int8Array: 1, Uint8ClampedArray: 1 };
const igual = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

function estimarBinario(base, stats) {
  // estimativa fundamentada, premissas explícitas (não é o formato ainda):
  // geometria crua = atributos+índice únicos; nó base = struct fixa de 96 B
  // (pai/tipo/flags/refs/matriz 64 B) sem strings; trilha de matriz =
  // 16 f32/quadro; câmera = 7 f32/quadro; luz = 16 f32/quadro/luz;
  // visibilidade = 1 B/quadro; material = índice u32/quadro.
  let geometriaBytes = 0;
  for (const g of base.geometrias) {
    for (const a of Object.values(g.atributos)) geometriaBytes += a.count * a.itemSize * (bytesTipo[a.tipo] ?? 4);
    if (g.indice) geometriaBytes += g.indice.count * (bytesTipo[g.indice.tipo] ?? 4);
  }
  const e = {
    premissas: 'geometria crua única; nó base 96 B sem strings; matriz 16xf32; câmera 7xf32; luz 16xf32; visibilidade 1 B; material u32 — tudo por quadro, sem compressão nem delta',
    geometriaBytes,
    instanciasBaseBytes: base.nos.reduce((soma, n) => soma + (n.instancias ? n.instancias.count * (64 + (n.instancias.coresHash ? 12 : 0)) : 0), 0),
    nosBaseBytes: base.nos.length * 96,
    trilhasMatrizBytes: stats.nosAnimados * stats.quadros * 64,
    trilhasMatrizLocalAlternativaBytes: stats.nosMatrizLocalAnimada * stats.quadros * 64,
    cameraBytes: stats.quadros * 28,
    luzesBytes: stats.quadros * base.luzes.length * 64,
    visibilidadeBytes: stats.nosVisibilidadeAnimada * stats.quadros,
    materiaisBytes: stats.nosMaterialAnimado * stats.quadros * 4,
    instanciasBytes: stats.instanciasMatrizesBytes,
  };
  e.totalBytes = e.geometriaBytes + e.instanciasBaseBytes + e.nosBaseBytes + e.trilhasMatrizBytes + e.cameraBytes
    + e.luzesBytes + e.visibilidadeBytes + e.materiaisBytes + e.instanciasBytes;
  e.bytesPorQuadroTrilhas = Math.round((e.trilhasMatrizBytes + e.cameraBytes + e.luzesBytes
    + e.visibilidadeBytes + e.materiaisBytes) / Math.max(1, stats.quadros));
  return e;
}

function exportarTrilhasCena(indiceCena) {
  const fps = sb.formato.fps;
  if (!Number.isFinite(fps) || fps <= 0) throw new Error(`FPS inválida no storyboard expandido: ${fps}`);
  const def = sb.cenas[indiceCena];
  // mesmos limites de quadro do render.mjs (fatia por cena)
  const q0 = Math.ceil(def.inicio * fps - 1e-6);
  const q1 = Math.ceil(def.fim * fps - 1e-6);
  const quadros = [];
  for (let i = q0; i < q1; i++) {
    if (!selecaoPrevia || selecaoPrevia[indiceCena].has(i - q0)) quadros.push(i);
  }
  if (!quadros.length) throw new Error(`Cena ${indiceCena} sem quadros (${def.inicio}–${def.fim}s a ${fps} fps)`);
  // V7.1: quadro avaliado mais perto do meio da cena (o da folha) mede o fundo vazio
  const tMeioV7 = (def.inicio + def.fim) / 2;
  const ordemMeioV7 = quadros.reduce((m, q, k) => (Math.abs(q / fps - tMeioV7) < Math.abs(quadros[m] / fps - tMeioV7) ? k : m), 0);

  const objetosBase = [];
  const base = amostrar(quadros[0] / fps, objetosBase);
  const indiceDe = new Map(objetosBase.map((o, i) => [o, i]));
  const geometrias = new Map(base.geometrias.map((g) => [g.hash, g]));
  const materiais = new Map(base.materiais.map((m) => [m.hash, m]));
  const achados = { texturasCanvas: 0, shadersProprios: 0, onBeforeCompile: 0, planosDeCorte: 0 };

  // estado por nó (índice da base; nós novos ganham índice ao aparecer)
  const estados = objetosBase.map((o, i) => ({
    objeto: o,
    matriz0: base.nos[i].matrizMundo,
    matrizLocal0: o.matrix.elements.map(r6),
    visivel0: base.nos[i].visivel,
    projeta0: !!base.nos[i].castShadow,
    materiais0: base.nos[i].materiais ?? null,
    geometria0: base.nos[i].geometria ?? null,
    instancias0: base.nos[i].instancias ?? null,
    matrizes: [], visibilidade: [], projetaSombra: [], materiais: [], geometrias: [], instancias: [],
    mudouMatriz: false, mudouLocal: false, mudouVis: false, mudouProjeta: false, mudouMat: false, mudouGeo: false, mudouInst: false,
    matrizAnterior: null, iguaisAnterior: 0,
    // captura binária (etapa 4): local exata por quadro + instâncias cruas
    matrizLocal0Exata: [...o.matrix.elements],
    matrizesLocais: modoBinario ? new Float64Array(quadros.length * 16) : null, quadrosLocais: 0,
    instanciasRaw0: modoBinario && o.isInstancedMesh ? cruInstancias(o) : null,
    instanciasEventos: [],
    instHashAnterior: base.nos[i].instancias
      ? { count: base.nos[i].instancias.count, matrizesHash: base.nos[i].instancias.matrizesHash, coresHash: base.nos[i].instancias.coresHash } : null,
  }));
  const nosNovos = [];
  const eventosNos = [];
  const cacheMaterial = new Map(); // objeto material -> hash no quadro atual
  const estadoGeometria = new Map(); // objeto geometria -> {versoes, hash}
  let instanciasMatrizesBytes = 0;

  const hashMaterial = (m) => {
    if (!cacheMaterial.has(m)) cacheMaterial.set(m, descreverMaterial(m, materiais, achados));
    return cacheMaterial.get(m);
  };
  const hashGeometria = (geo) => {
    const ant = estadoGeometria.get(geo);
    if (ant) {
      // mesma digital de digitalGeometria, conferida sem alocar
      // {nomes, versoes, drawRange} a cada no/quadro
      const d = ant.digital;
      let qtd = 0;
      for (const nome in geo.attributes) qtd++;
      let igualDigital = qtd === d.nomes.length
        && (geo.index?.version ?? -1) === d.indiceVersao
        && geo.drawRange.start === d.drawRange[0] && geo.drawRange.count === d.drawRange[1];
      for (let i = 0; igualDigital && i < d.nomes.length; i++) {
        igualDigital = geo.attributes[d.nomes[i]]?.version === d.versoes[i];
      }
      if (igualDigital) return ant.hash;
    }
    const hash = descreverGeometria(geo, geometrias);
    estadoGeometria.set(geo, { digital: digitalGeometria(geo), hash });
    return hash;
  };

  const ambCena = { ...(sb.ambiente || {}), ...(def.ambiente || {}) };
  const horarioDinamico = sb.versao >= 7 && (!!ambCena.ciclo || Array.isArray(ambCena.horario));
  const camera = [];
  const luzes = [];
  const fundoNevoa = [];
  const ambienteQuadros = []; // V7, horário dinâmico: intensidade do ambiente, exposição e cor do chão por quadro
  const ventoQuadros = []; // V6.18: quadroVento() por quadro (só sai se algum material tiver vento V6)
  // camada 2D por quadro: estados deduplicados (legenda/rótulo parados
  // repetem o mesmo estado); quadros2d[ordem] = índice do estado ou null
  const estados2d = [];
  const estado2dPorChave = new Map();
  const quadros2d = [];
  const estadosEfeitos = [];
  const estadoEfeitosPorChave = new Map();
  const quadrosEfeitos = [];

  quadros.forEach((qi, ordem) => {
    const t = qi / fps;
    let cena; let cam; let amb;
    if (ordem === 0) {
      cena = garantir(cenaEm(t));
      amb = { dinamico: base.ambiente };
      cam = { pos: new THREE.Vector3(...base.camera.posicao), look: new THREE.Vector3(...base.camera.alvo), fov: base.camera.fov };
    } else {
      ({ cena, cam, amb } = prepararQuadro(t));
    }
    camera.push({ posicao: vec(cam.pos), alvo: vec(cam.look), fov: r6(cam.fov) });
    if (sb.versao >= 7 && ordem === ordemMeioV7) {
      const op={cena,camera:cameraV7,scene,W,H,t};
      const medida=medirFundoV7(op);
      fundoV7[indiceCena] = {...medida, geometria:inspecionar({...op,geometria:true})};
    }
    const climaQuadro = ({ ...(sb.ambiente || {}), ...(def.ambiente || {}) }).clima || 'limpo';
    const quadro2d = camada2d.quadroEm(cena, t, {
      tv: tempoVisualEfeitos(def, t), clima: climaQuadro, primeira: indiceCena === 0,
    });
    const elementos2d = quadro2d.elementos;
    if (!elementos2d.length) quadros2d.push(null);
    else {
      const chave2d = JSON.stringify(elementos2d);
      let idx2d = estado2dPorChave.get(chave2d);
      if (idx2d === undefined) { idx2d = estados2d.length; estados2d.push(elementos2d); estado2dPorChave.set(chave2d, idx2d); }
      quadros2d.push(idx2d);
    }
    if (!quadro2d.efeitos) quadrosEfeitos.push(null);
    else {
      const chaveEf = JSON.stringify(quadro2d.efeitos);
      let idxEf = estadoEfeitosPorChave.get(chaveEf);
      if (idxEf === undefined) { idxEf = estadosEfeitos.length; estadosEfeitos.push(quadro2d.efeitos); estadoEfeitosPorChave.set(chaveEf, idxEf); }
      quadrosEfeitos.push(idxEf);
    }
    fundoNevoa.push({
      fundo: scene.background?.isColor ? cor(scene.background) : null,
      nevoa: scene.fog ? { cor: cor(scene.fog.color), near: r6(scene.fog.near), far: r6(scene.fog.far) } : null,
    });
    if (horarioDinamico) ambienteQuadros.push([r6(amb.dinamico.intensidadeAmbiente), r6(amb.dinamico.exposicao), ...cor(env.hemi.groundColor)]);
    const luzesQuadro = [];
    cacheMaterial.clear();
    const vistos = new Set();
    percorrerCena(cena, (o) => {
      if (o.isLight) {
        luzesQuadro.push({
          tipo: o.type, cor: cor(o.color), intensidade: r6(o.intensity),
          posicao: vec(o.getWorldPosition(new THREE.Vector3())),
          alvo: o.target ? vec(o.target.getWorldPosition(new THREE.Vector3())) : null,
          sombraCamera: o.shadow ? [o.shadow.camera.left, o.shadow.camera.right, o.shadow.camera.top, o.shadow.camera.bottom, o.shadow.camera.near, o.shadow.camera.far].map(r6n) : null,
        });
      }
      let idx = indiceDe.get(o);
      if (idx === undefined) {
        idx = estados.length;
        indiceDe.set(o, idx);
        const no = {
          i: idx, pai: o.parent && indiceDe.has(o.parent) ? indiceDe.get(o.parent) : -1,
          nome: o.name || '', tipo: o.type, visivel: o.visible,
          ...(o.layers && o.layers.mask !== 1 ? { camadas: o.layers.mask } : {}),
          matrizMundo: o.matrixWorld.elements.map(r6), apareceuNoQuadro: qi,
        };
        // mesmos campos da base (amostrar): sem eles o nó que aparece
        // depois perdia castShadow/receiveShadow/renderOrder/semAO
        if (o.renderOrder) no.renderOrder = o.renderOrder;
        if (o.frustumCulled === false) no.frustumCulled = false;
        if (o.castShadow) no.castShadow = true;
        if (o.receiveShadow) no.receiveShadow = true;
        const udNovo = o.userData || {};
        const flagsNovo = Object.keys(udNovo).filter((k) => typeof udNovo[k] !== 'function' && typeof udNovo[k] !== 'object').sort();
        if (flagsNovo.length) no.userData = Object.fromEntries(flagsNovo.map((k) => [k, udNovo[k]]));
        if (o.geometry) no.geometria = hashGeometria(o.geometry);
        if (o.material) no.materiais = (Array.isArray(o.material) ? o.material : [o.material]).map(hashMaterial);
        nosNovos.push(no);
        eventosNos.push({ quadro: qi, evento: 'apareceu', no: idx, nome: no.nome, tipo: no.tipo });
        estados.push({
          objeto: o, matriz0: no.matrizMundo, matrizLocal0: o.matrix.elements.map(r6),
          visivel0: no.visivel, projeta0: !!no.castShadow, materiais0: no.materiais ?? null, geometria0: no.geometria ?? null,
          instancias0: null, matrizes: [], visibilidade: [], projetaSombra: [], materiais: [], geometrias: [], instancias: [],
          mudouMatriz: true, mudouLocal: false, mudouVis: false, mudouProjeta: false, mudouMat: false, mudouGeo: false, mudouInst: false,
          matrizAnterior: null, iguaisAnterior: 0, apareceuNaOrdem: ordem,
          matrizLocal0Exata: [...o.matrix.elements],
          matrizesLocais: modoBinario ? new Float64Array(quadros.length * 16) : null, quadrosLocais: 0,
          instanciasRaw0: null, instanciasEventos: [], instHashAnterior: null,
        });
      }
      vistos.add(idx);
      const e = estados[idx];
      // mesma conta (r6 por componente), sem montar array quando a
      // matriz repete a do quadro anterior: reaproveita a referencia
      // (a serializacao do hash ve os mesmos valores)
      let igualAnterior = !!e.matrizAnterior;
      let igualBase = true;
      const elementosMundo = o.matrixWorld.elements;
      for (let k = 0; k < 16; k++) {
        const v = r6(elementosMundo[k]);
        if (igualAnterior && v !== e.matrizAnterior[k]) igualAnterior = false;
        if (v !== e.matriz0[k]) igualBase = false;
      }
      if (!igualBase) e.mudouMatriz = true;
      if (igualAnterior) {
        e.iguaisAnterior++;
        e.matrizes.push(e.matrizAnterior);
      } else {
        const matriz = elementosMundo.map(r6);
        e.matrizAnterior = matriz;
        e.matrizes.push(matriz);
      }
      // etapa 12: comparação sem alocar array por nó/quadro (mesma conta)
      if (!e.mudouLocal) {
        for (let k = 0; k < 16; k++) {
          if (r6(o.matrix.elements[k]) !== e.matrizLocal0[k]) { e.mudouLocal = true; break; }
        }
      }
      if (modoBinario) {
        e.matrizesLocais.set(o.matrix.elements, e.quadrosLocais * 16);
        e.quadrosLocais++;
      }
      e.visibilidade.push(o.visible);
      if (o.visible !== e.visivel0) e.mudouVis = true;
      // castShadow anima no por_dentro (casca fantasma: sombra só com
      // opacidade > 0,6); sem a trilha o Rust projetava a casca cheia
      e.projetaSombra.push(!!o.castShadow);
      if (!!o.castShadow !== e.projeta0) e.mudouProjeta = true;
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]).map(hashMaterial) : null;
      e.materiais.push(mats);
      if (!e.mudouMat && (mats === null) !== (e.materiais0 === null)
        || (!e.mudouMat && mats && e.materiais0 && !igual(mats, e.materiais0))) e.mudouMat = true;
      const geo = o.geometry ? hashGeometria(o.geometry) : null;
      e.geometrias.push(geo);
      if (geo !== e.geometria0) e.mudouGeo = true;
      if (o.isInstancedMesh) {
        // versao do atributo igual = array igual (convencao do three,
        // a mesma da digital de geometria): reaproveita os hashes sem
        // hashear o buffer inteiro a cada quadro
        const versaoMatriz = o.instanceMatrix.version;
        const versaoCor = o.instanceColor ? o.instanceColor.version : -1;
        const antInst = e.instHashAnterior;
        const inst = antInst && e.instVersoes && antInst.count === o.count
          && e.instVersoes.matriz === versaoMatriz && e.instVersoes.cor === versaoCor
          ? { count: o.count, matrizesHash: antInst.matrizesHash, coresHash: antInst.coresHash }
          : hashInstancias(o);
        e.instVersoes = { matriz: versaoMatriz, cor: versaoCor };
        e.instancias.push(inst);
        if (!e.instancias0 || inst.count !== e.instancias0.count
          || inst.matrizesHash !== e.instancias0.matrizesHash
          || inst.coresHash !== e.instancias0.coresHash) {
          e.mudouInst = true;
          if (ordem > 0) instanciasMatrizesBytes += o.count * 64;
        }
        if (modoBinario) {
          const ant = e.instHashAnterior;
          // count sozinho também é mudança (casa do fim some: matrizes das
          // restantes iguais, mas o Rust precisa parar de desenhar a última)
          if (!ant || ant.count !== inst.count || ant.matrizesHash !== inst.matrizesHash || ant.coresHash !== inst.coresHash) {
            // primeira aparição (nó novo) vira a base crua; mudança vira evento
            if (!e.instanciasRaw0 && !e.instanciasEventos.length && e.apareceuNaOrdem === ordem) {
              e.instanciasRaw0 = cruInstancias(o);
            } else {
              const cru = cruInstancias(o);
              e.instanciasEventos.push({
                ordem, count: o.count, matrizesHash: inst.matrizesHash, coresHash: inst.coresHash,
                matrizes: cru.matrizes, cores: cru.cores,
              });
            }
          }
          e.instHashAnterior = { count: inst.count, matrizesHash: inst.matrizesHash, coresHash: inst.coresHash };
        }
      } else e.instancias.push(null);
    });
    for (let i = 0; i < estados.length; i++) {
      if (!vistos.has(i) && estados[i].matrizes.length === ordem) {
        // nó sumiu neste quadro: preenche com o último estado e registra
        const e = estados[i];
        eventosNos.push({ quadro: qi, evento: 'sumiu', no: i, nome: e.objeto.name || '', tipo: e.objeto.type });
        e.mudouMatriz = true; e.mudouVis = true;
        e.matrizes.push(e.matrizAnterior ?? e.matriz0);
        if (modoBinario) {
          if (e.quadrosLocais) e.matrizesLocais.copyWithin(e.quadrosLocais * 16, (e.quadrosLocais - 1) * 16, e.quadrosLocais * 16);
          else e.matrizesLocais.set(e.matrizLocal0Exata, 0);
          e.quadrosLocais++;
        }
        e.visibilidade.push(false);
        e.projetaSombra.push(false);
        if (e.projeta0) e.mudouProjeta = true;
        e.materiais.push(e.materiais[e.materiais.length - 1] ?? e.materiais0);
        e.geometrias.push(e.geometrias[e.geometrias.length - 1] ?? e.geometria0);
        e.instancias.push(e.instancias[e.instancias.length - 1] ?? null);
      }
    }
    luzes.push(luzesQuadro);
    ventoQuadros.push(quadroVento());
  });
  const temVento = [...materiais.values()].some((m) => m.vento !== undefined);

  const nosAnimados = [];
  let nosMatrizLocalAnimada = 0;
  let matrizesIguaisAnterior = 0;
  estados.forEach((e, i) => {
    if (e.mudouLocal) nosMatrizLocalAnimada++;
    matrizesIguaisAnterior += e.iguaisAnterior;
    const animado = e.mudouMatriz || e.mudouVis || e.mudouProjeta || e.mudouMat || e.mudouGeo || e.mudouInst;
    if (!animado) return;
    const trilha = { no: i, matrizes: e.matrizes };
    if (e.mudouVis) trilha.visibilidade = e.visibilidade;
    if (e.mudouProjeta) trilha.projetaSombra = e.projetaSombra;
    if (e.mudouMat) trilha.materiais = e.materiais;
    if (e.mudouGeo) trilha.geometrias = e.geometrias;
    if (e.mudouInst) trilha.instancias = e.instancias;
    nosAnimados.push(trilha);
  });

  // registries finais (base + o que apareceu/mudou durante a cena)
  base.geometrias = [...geometrias.values()].sort((a, b) => a.hash.localeCompare(b.hash));
  base.materiais = [...materiais.values()].sort((a, b) => a.hash.localeCompare(b.hash));
  if (nosNovos.length) base.nos = [...base.nos, ...nosNovos];
  // ossos de SkinnedMesh que apareceu depois da base (indices ja completos)
  estados.forEach((e, i) => {
    const o = e.objeto;
    if (!o.isSkinnedMesh || !o.skeleton || base.nos[i].ossos) return;
    base.nos[i].ossos = o.skeleton.bones.map((b) => indiceDe.get(b) ?? -1);
    base.nos[i].matrizLigacao = [...o.bindMatrix.elements];
    const inv = o.skeleton.boneInverses;
    const identidade = (el) => el.every((v, k) => v === (k % 5 === 0 ? 1 : 0));
    base.nos[i].ossosInversas = inv && inv.some((m) => !identidade(m.elements))
      ? inv.flatMap((m) => [...m.elements]) : null;
  });

  const stats = {
    quadros: quadros.length,
    nosTotal: estados.length,
    nosAnimados: nosAnimados.length,
    nosEstaticos: estados.length - nosAnimados.length,
    nosMatrizLocalAnimada,
    nosVisibilidadeAnimada: estados.filter((e) => e.mudouVis).length,
    nosProjetaSombraAnimado: estados.filter((e) => e.mudouProjeta).length,
    nosMaterialAnimado: estados.filter((e) => e.mudouMat).length,
    nosGeometriaAnimada: estados.filter((e) => e.mudouGeo).length,
    nosInstanciasAnimadas: estados.filter((e) => e.mudouInst).length,
    matrizesIguaisAoQuadroAnterior: matrizesIguaisAnterior,
    matrizesTotal: estados.length * quadros.length,
    instanciasMatrizesBytes,
    eventosNos: eventosNos.length,
  };
  return {
    cena: { indice: indiceCena, inicio: def.inicio, fim: def.fim },
    fps: fpsPacote,
    quadroInicial: q0,
    quadroFinalExclusivo: q1,
    tempos: quadros.map((i) => r6(i / fps)),
    base,
    camera,
    luzes,
    fundoNevoa,
    nosAnimados,
    eventosNos,
    ...(estados2d.length ? { camada2d: { largura: W, altura: H, estados: estados2d, quadros: quadros2d } } : {}),
    ...(estadosEfeitos.length ? { efeitos: { largura: W, altura: H, estados: estadosEfeitos, quadros: quadrosEfeitos } } : {}),
    ...(horarioDinamico ? { ambienteDinamico: { formato: '[intensidadeAmbiente, exposicao, chaoR, chaoG, chaoB] por quadro', quadros: ambienteQuadros } } : {}),
    ...(temVento ? { vento: { formula: 'v6', formato: '[uTempo, uVentoForca, dirX, dirZ, uRajadaVel, uRajadaComp] por quadro (vegetacao.js uniformesVentoV6)', quadros: ventoQuadros } } : {}),
    contagensTrilha: stats,
    estimativaBinario: estimarBinario(base, stats),
    naoExportado: [
      ...base.naoExportado,
      'trilhas em matriz mundo arredondada a 1e-6 (mesma quantização da fatia 1); matriz local só contada, não exportada',
      'dados crus de instância/geometria animada — só hash por quadro (binário é a etapa 4)',
      selecaoPrevia
        ? 'prévia: só os quadros desenhados na prévia avaliados (subamostragem do exe); fps da cena = fps da prévia, tempos originais'
        : 'FPS da prévia (min(fps,24) no render.mjs) não amostrada; trilhas na FPS final',
    ],
    // captura interna do modo binário (removida antes de montar o JSON)
    ...(modoBinario ? {
      _binario: estados.map((e) => ({
        matrizLocal0Exata: e.matrizLocal0Exata, matrizesLocais: e.matrizesLocais, quadrosLocais: e.quadrosLocais,
        mudouLocal: e.mudouLocal, mudouVis: e.mudouVis, mudouProjeta: e.mudouProjeta, mudouMat: e.mudouMat,
        mudouGeo: e.mudouGeo, visibilidade: e.visibilidade, projetaSombra: e.projetaSombra, materiais: e.materiais,
        geometrias: e.geometrias, instanciasRaw0: e.instanciasRaw0,
        instanciasEventos: e.instanciasEventos, apareceuNaOrdem: e.apareceuNaOrdem ?? 0,
      })),
    } : {}),
  };
}

// ---------- pacote binário v1 (etapa 4; docs/FORMATO-PACOTE-V1.md) ----------
// Itens de naoExportado que o binário passa a exportar de verdade: saem da
// lista e ficam registrados em naoExportadoRemovidosPorExportacao.
const SUPERSEDIDOS_BINARIO = [
  'dados crus de geometria/instâncias — só hash+contagem nesta fatia (binário é a etapa 4)',
  'trilhas em matriz mundo arredondada a 1e-6 (mesma quantização da fatia 1); matriz local só contada, não exportada',
  'dados crus de instância/geometria animada — só hash por quadro (binário é a etapa 4)',
  // etapa 11: pixels de canvas (placas/escritas/fundos) vão na seção TEXTURAS
  'conteúdo de texturas de canvas (fundos/escritas/mundos) — pixels só no binário (seção TEXTURAS); JSON leva só o hash',
  'texto de placaTexto/escritas como imagem — pixels só no binário; fonte do sistema substitui a pedida (registrada no manifesto)',
  // camada 2D + legendas queimadas: elementos por quadro no manifesto e
  // sprites rasterizados na seção TEXTURAS (tools/camada2d.mjs)
  'camada 2D (sobreposicao.js: títulos, textos, rótulos, guias) — elementos por quadro exportados; sprites rasterizados (canvas2d) só no binário (seção TEXTURAS), JSON leva só o hash',
  'legendas queimadas (legendas.js) — elementos por quadro exportados; sprites só no binário, JSON leva só o hash',
  // efeitos (efeitos.js): overlay na camada2d + anotação canvas/PiP por quadro
  'efeitos do player (efeitos.js: flash, lupa/janela/PiP, tela dividida, relâmpago, filtro/transformação do canvas) — overlay e anotação por quadro exportados; desenho no passe de efeitos do Rust, sprites só no binário',
];
// itens com contagem variável que o binário também passa a exportar
const SUPERSEDIDOS_BINARIO_RE = [
  /^\d+ usos de textura de canvas nesta amostra \(pixels só no binário\)$/,
  /^\d+ escritas\/placas — texto desenhado nos pixels da textura \(só no binário\)$/,
];

const bufferCru = (arr) => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);

class SecaoBinaria {
  constructor(tipo, nome) { this.tipo = tipo; this.nome = nome; this.partes = []; this.tamanho = 0; }
  adicionar(buf, alinhamento = 8) {
    const pad = (alinhamento - (this.tamanho % alinhamento)) % alinhamento;
    if (pad) { this.partes.push(Buffer.alloc(pad)); this.tamanho += pad; }
    const offset = this.tamanho;
    this.partes.push(buf);
    this.tamanho += buf.length;
    return offset;
  }
  f64s(valores) {
    // Float64Array já é LE nesta máquina (conferido em escreverPacoteBinario)
    if (valores instanceof Float64Array) return this.adicionar(bufferCru(valores), 8);
    const buf = Buffer.alloc(valores.length * 8);
    valores.forEach((v, i) => buf.writeDoubleLE(v, i * 8));
    return this.adicionar(buf, 8);
  }
  dados() { return Buffer.concat(this.partes, this.tamanho); }
}

function quantizar(array, escala, minimo, maximo, Tipo) {
  const saida = new Tipo(array.length);
  let erroMaximo = 0;
  let clampados = 0;
  for (let i = 0; i < array.length; i++) {
    const v = array[i];
    if (v < minimo || v > maximo) clampados++;
    const q = Math.round(Math.min(maximo, Math.max(minimo, v)) * escala);
    saida[i] = q;
    const erro = Math.abs(q / escala - v);
    if (erro > erroMaximo) erroMaximo = erro;
  }
  return { buf: bufferCru(saida), erroMaximo, clampados };
}

// V7.2 otimização: a montagem do pacote é síncrona (lê o estado vivo da cena); a compressão das seções roda numa
// thread à parte (worker) e a gravação fica para finalizar() — em partes, enquanto a próxima cena é avaliada.
// Mesmos bytes: o worker roda o mesmo deflateRawSync nível 6. O manifesto é serializado na montagem com um marcador
// no lugar de "secoes" (os tamanhos comprimidos só existem depois) e o marcador vira o JSON das seções no fim.
// Os dados crus vão transferidos (sem cópia) e o worker os solta assim que comprime (gc lá dentro com --expose-gc):
// a RAM da parte anterior não fica presa durante a avaliação da seguinte.
const MARCADOR_SECOES = 'mm-secoes-marcador-7.2-c0f3e9a1';
const CODIGO_TRABALHADOR_ZLIB = `
const { parentPort } = require('node:worker_threads');
const zlib = require('node:zlib');
parentPort.on('message', ({ id, dados }) => {
  try {
    const bruto = Buffer.from(dados.buffer, dados.byteOffset, dados.byteLength);
    // saída num buffer só (chunkSize ≥ limite do deflate): menos pedaços soltos na memória da thread; mesmos bytes
    const r = zlib.deflateRawSync(bruto, { level: 6, chunkSize: Math.max(65536, bruto.length + (bruto.length >>> 10) + 65536) });
    if (r.length < bruto.length) {
      // resultado dono do próprio ArrayBuffer vai sem cópia; pedaço do pool é copiado
      const c = r.byteOffset === 0 && r.byteLength === r.buffer.byteLength ? r : Uint8Array.prototype.slice.call(r);
      parentPort.postMessage({ id, comprimido: c }, [c.buffer]);
    } else parentPort.postMessage({ id, devolvido: dados }, [dados.buffer]);
  } catch (e) { parentPort.postMessage({ id, erro: String((e && e.message) || e) }); }
  if (typeof gc === 'function') setImmediate(() => gc());
});`;
let trabalhadorZlib = null;
let pendentesZlib = 0;
let proximoIdZlib = 0;
const esperasZlib = new Map();
// → Promise<{ dadosArquivo, tamanhoDescomprimido }> (igual ao comprimirSecaoSync); `dados` fica inutilizável
function comprimirNoTrabalhador(dados) {
  if (!trabalhadorZlib) {
    trabalhadorZlib = new Worker(CODIGO_TRABALHADOR_ZLIB, { eval: true });
    trabalhadorZlib.unref();
    trabalhadorZlib.on('message', ({ id, comprimido, devolvido, erro }) => {
      const espera = esperasZlib.get(id);
      esperasZlib.delete(id);
      if (--pendentesZlib === 0) trabalhadorZlib.unref(); // sem trabalho: não segura o fim do processo
      if (erro) espera.erro(new Error(`compressão no worker: ${erro}`));
      else if (comprimido) espera.ok({ dadosArquivo: Buffer.from(comprimido.buffer, comprimido.byteOffset, comprimido.byteLength), tamanhoDescomprimido: espera.tamanho });
      else espera.ok({ dadosArquivo: Buffer.from(devolvido.buffer, devolvido.byteOffset, devolvido.byteLength), tamanhoDescomprimido: 0 });
    });
    trabalhadorZlib.on('error', (e) => { for (const espera of esperasZlib.values()) espera.erro(e); esperasZlib.clear(); });
  }
  // só um ArrayBuffer inteiro pode ser transferido (pedaço do pool do Buffer: copia)
  const inteiro = dados.byteOffset === 0 && dados.byteLength === dados.buffer.byteLength ? dados : Uint8Array.prototype.slice.call(dados);
  const id = proximoIdZlib++;
  return new Promise((ok, erro) => {
    esperasZlib.set(id, { ok, erro, tamanho: dados.length });
    if (pendentesZlib++ === 0) trabalhadorZlib.ref();
    trabalhadorZlib.postMessage({ id, dados: inteiro }, [inteiro.buffer]);
  });
}
function comprimirSecaoSync(dados) {
  const comprimido = deflateRawSync(dados, { level: 6 });
  return comprimido.length < dados.length
    ? { dadosArquivo: comprimido, tamanhoDescomprimido: dados.length }
    : { dadosArquivo: dados, tamanhoDescomprimido: 0 };
}
function escreverPacoteBinario(trilhas, dadosBinarios, hashPacoteTrilhas, destino = resolve(saida)) {
  if (Buffer.from(new Uint16Array([1]).buffer)[0] !== 1) {
    throw new Error('exportar-cena --binario exige máquina little-endian (formato v1 é LE)');
  }
  // registries compartilhados entre cenas, ordenados por hash (determinístico)
  const geoPorHash = new Map();
  const matPorHash = new Map();
  for (const tr of trilhas) {
    for (const g of tr.base.geometrias) if (!geoPorHash.has(g.hash)) geoPorHash.set(g.hash, g);
    for (const m of tr.base.materiais) if (!matPorHash.has(m.hash)) matPorHash.set(m.hash, m);
  }
  const geoHashes = [...geoPorHash.keys()].sort();
  const matHashes = [...matPorHash.keys()].sort();
  const geoIndice = new Map(geoHashes.map((h, i) => [h, i]));
  const matIndice = new Map(matHashes.map((h, i) => [h, i]));

  const secaoGeo = new SecaoBinaria(2, 'GEOMETRIA');
  const secaoInst = new SecaoBinaria(3, 'INSTANCIAS');
  const secaoTrilhas = new SecaoBinaria(4, 'TRILHAS');
  const secaoTexturas = new SecaoBinaria(5, 'TEXTURAS');
  let blobsInstancias = 0;
  const quant = {
    normal: { codificacao: 'i8', escala: 127, erroMaximo: 0, clampados: 0 },
    cor: { codificacao: 'u8', escala: 255, erroMaximo: 0, clampados: 0 },
  };
  const naoExportadoExtra = new Set([
    'atributos fora de position/normal/color vão crus com o tipo original (ex.: uv, skinIndex, skinWeight) — sem quantização nesta versão',
    'normal/cor quantizadas podem mudar o visual facetado — conferir na comparação visual (etapa 16); erro máximo medido vai no manifesto',
  ]);

  const geometrias = geoHashes.map((hash) => {
    const desc = geoPorHash.get(hash);
    const crua = geometriasCruas.get(hash);
    if (!crua) throw new Error(`Geometria ${hash} sem dados crus capturados (modo binário)`);
    if (crua.morphs.length) naoExportadoExtra.add(`morphAttributes (${crua.morphs.join(', ')}) da geometria ${hash.slice(0, 8)} — só nomes, dados não exportados`);
    const atributos = {};
    for (const nome of Object.keys(crua.atributos).sort()) {
      const a = crua.atributos[nome];
      const entrada = {
        itemSize: a.itemSize, count: a.count, tipoOriginal: a.tipo,
        normalizado: a.normalizado, hashOriginal: desc.atributos[nome]?.hash ?? null,
      };
      if (nome === 'normal' && a.tipo === 'Float32Array') {
        const q = quantizar(a.array, 127, -1, 1, Int8Array);
        entrada.codificacao = 'normal-i8';
        entrada.offset = secaoGeo.adicionar(q.buf, 8);
        entrada.tamanho = q.buf.length;
        entrada.erroMaximo = q.erroMaximo;
        entrada.clampados = q.clampados;
        quant.normal.erroMaximo = Math.max(quant.normal.erroMaximo, q.erroMaximo);
        quant.normal.clampados += q.clampados;
      } else if (nome === 'color' && a.tipo === 'Float32Array') {
        const q = quantizar(a.array, 255, 0, 1, Uint8Array);
        entrada.codificacao = 'cor-u8';
        entrada.offset = secaoGeo.adicionar(q.buf, 8);
        entrada.tamanho = q.buf.length;
        entrada.erroMaximo = q.erroMaximo;
        entrada.clampados = q.clampados;
        quant.cor.erroMaximo = Math.max(quant.cor.erroMaximo, q.erroMaximo);
        quant.cor.clampados += q.clampados;
      } else {
        const buf = bufferCru(a.array);
        entrada.codificacao = 'cru';
        entrada.offset = secaoGeo.adicionar(buf, 8);
        entrada.tamanho = buf.length;
      }
      atributos[nome] = entrada;
    }
    let indice = null;
    if (crua.indice) {
      const u32 = Uint32Array.from(crua.indice.array);
      const buf = bufferCru(u32);
      indice = {
        count: crua.indice.count, tipoOriginal: crua.indice.tipo, codificacao: 'u32',
        offset: secaoGeo.adicionar(buf, 8), tamanho: buf.length,
        hashOriginal: desc.indice?.hash ?? null,
      };
    }
    return {
      hash, tipo: desc.tipo, vertices: desc.vertices, indices: desc.indices,
      grupos: desc.grupos, drawRange: desc.drawRange, morphs: desc.morphs,
      atributos, indice,
    };
  });

  const cenas = trilhas.map((tr, ci) => {
    const dados = dadosBinarios[ci];
    const base = tr.base;
    const baseF64 = new Float64Array(dados.length * 16);
    dados.forEach((d, i) => baseF64.set(d.matrizLocal0Exata, i * 16));
    const matrizesLocaisBase = {
      offset: secaoTrilhas.f64s(baseF64),
      quantidade: dados.length, formato: '16xf64 por nó, coluna-maior (ordem do three)',
    };
    const nos = base.nos.map((n, i) => {
      const entrada = { i: n.i, pai: n.pai, nome: n.nome, tipo: n.tipo, visivel: n.visivel };
      for (const k of ['renderOrder', 'frustumCulled', 'castShadow', 'receiveShadow', 'userData', 'apareceuNoQuadro', 'camadas', 'ossos', 'matrizLigacao', 'ossosInversas']) {
        if (n[k] !== undefined) entrada[k] = n[k];
      }
      entrada.geometriaIndice = n.geometria ? geoIndice.get(n.geometria) : null;
      entrada.materiaisIndices = n.materiais ? n.materiais.map((h) => matIndice.get(h)) : null;
      const raw = dados[i].instanciasRaw0;
      if (raw) {
        const bufMat = bufferCru(raw.matrizes);
        const bufCor = raw.cores ? bufferCru(raw.cores) : null;
        entrada.instancias = {
          count: raw.count,
          matrizesOffset: secaoInst.adicionar(bufMat, 8), matrizesTamanho: bufMat.length,
          coresOffset: bufCor ? secaoInst.adicionar(bufCor, 8) : null,
          coresTamanho: bufCor ? bufCor.length : 0,
          matrizesHash: n.instancias?.matrizesHash ?? hashArray(raw.matrizes),
          coresHash: n.instancias?.coresHash ?? (raw.cores ? hashArray(raw.cores) : null),
        };
        blobsInstancias++;
      } else if (n.instancias) {
        throw new Error(`Nó ${i} da cena ${ci} tem instâncias na base sem dados crus capturados`);
      } else entrada.instancias = null;
      return entrada;
    });

    const trilhasNos = [];
    dados.forEach((d, i) => {
      if (!d.mudouLocal && !d.mudouVis && !d.mudouProjeta && !d.mudouMat && !d.mudouGeo && !d.instanciasEventos.length) return;
      const entrada = { no: i, inicioOrdem: d.apareceuNaOrdem, matrizLocal: null, visibilidade: null, projetaSombra: null, materiais: null, geometrias: null, instanciasEventos: [] };
      if (d.mudouLocal) {
        entrada.matrizLocal = {
          offset: secaoTrilhas.f64s(d.matrizesLocais.subarray(0, d.quadrosLocais * 16)),
          quadros: d.quadrosLocais,
          formato: '16xf64 por quadro, coluna-maior',
        };
      }
      if (d.mudouVis) {
        const buf = Buffer.from(d.visibilidade.map((v) => (v ? 1 : 0)));
        entrada.visibilidade = { offset: secaoTrilhas.adicionar(buf, 1), quadros: d.visibilidade.length, formato: 'u8 por quadro' };
      }
      if (d.mudouProjeta) {
        const buf = Buffer.from(d.projetaSombra.map((v) => (v ? 1 : 0)));
        entrada.projetaSombra = { offset: secaoTrilhas.adicionar(buf, 1), quadros: d.projetaSombra.length, formato: 'u8 por quadro (castShadow)' };
      }
      if (d.mudouMat) {
        const contagens = new Uint16Array(d.materiais.length);
        const indices = [];
        d.materiais.forEach((mats, q) => {
          contagens[q] = mats === null ? 65535 : mats.length;
          if (mats) for (const h of mats) indices.push(matIndice.get(h));
        });
        const bufC = bufferCru(contagens);
        const bufI = bufferCru(Uint32Array.from(indices));
        entrada.materiais = {
          offsetContagens: secaoTrilhas.adicionar(bufC, 2), offsetIndices: secaoTrilhas.adicionar(bufI, 4),
          quadros: d.materiais.length, formato: 'contagem u16 por quadro (65535 = sem material) + índices u32 no registry',
        };
      }
      if (d.mudouGeo) {
        const buf = bufferCru(Int32Array.from(d.geometrias.map((h) => (h ? geoIndice.get(h) : -1))));
        entrada.geometrias = { offset: secaoTrilhas.adicionar(buf, 4), quadros: d.geometrias.length, formato: 'i32 por quadro (-1 = sem geometria)' };
      }
      entrada.instanciasEventos = d.instanciasEventos.map((ev) => {
        const bufMat = bufferCru(ev.matrizes);
        const bufCor = ev.cores ? bufferCru(ev.cores) : null;
        blobsInstancias++;
        return {
          ordem: ev.ordem, count: ev.count,
          matrizesOffset: secaoInst.adicionar(bufMat, 8), matrizesTamanho: bufMat.length,
          coresOffset: bufCor ? secaoInst.adicionar(bufCor, 8) : null,
          coresTamanho: bufCor ? bufCor.length : 0,
          matrizesHash: ev.matrizesHash, coresHash: ev.coresHash,
        };
      });
      trilhasNos.push(entrada);
    });

    const porQuadroLuzes = tr.luzes[0]?.length ?? 0;
    if (tr.luzes.some((l) => l.length !== porQuadroLuzes)) {
      throw new Error(`Cena ${ci}: número de luzes muda por quadro — formato v1 não cobre, declarar antes de exportar`);
    }
    return {
      cena: tr.cena, fps: tr.fps, quadroInicial: tr.quadroInicial,
      quadroFinalExclusivo: tr.quadroFinalExclusivo, tempos: tr.tempos,
      ambiente: base.ambiente, cameraBase: base.camera, fundoBase: base.fundo,
      nevoaBase: base.nevoa, luzesBase: base.luzes, contagens: base.contagens,
      achados: base.achados, matrizesLocaisBase, nos, trilhasNos,
      camera: {
        offset: secaoTrilhas.f64s((() => {
          const v = new Float64Array(tr.camera.length * 7);
          tr.camera.forEach((c, i) => { v.set(c.posicao, i * 7); v.set(c.alvo, i * 7 + 3); v[i * 7 + 6] = c.fov; });
          return v;
        })()),
        quadros: tr.camera.length, formato: '7xf64 por quadro: posicao(3), alvo(3), fov',
      },
      luzes: {
        offset: secaoTrilhas.f64s((() => {
          const v = new Float64Array(tr.luzes.length * porQuadroLuzes * 16);
          tr.luzes.forEach((quadro, qi) => quadro.forEach((l, li) => {
            const o = (qi * porQuadroLuzes + li) * 16;
            v.set(l.cor, o); v[o + 3] = l.intensidade; v.set(l.posicao, o + 4);
            v.set((l.alvo ?? [NaN, NaN, NaN]).map((x) => x ?? NaN), o + 7);
            v.set((l.sombraCamera ?? [NaN, NaN, NaN, NaN, NaN, NaN]).map((x) => x ?? NaN), o + 10);
          }));
          return v;
        })()),
        quadros: tr.luzes.length, porQuadro: porQuadroLuzes,
        tipos: (tr.luzes[0] || []).map((l) => l.tipo),
        formato: '16xf64 por luz/quadro: cor(3), intensidade, posicao(3), alvo(3, NaN se ausente), sombraCamera(6, NaN se ausente)',
      },
      fundoNevoa: {
        offset: secaoTrilhas.f64s((() => {
          const v = new Float64Array(tr.fundoNevoa.length * 8);
          tr.fundoNevoa.forEach((f, i) => {
            v.set(f.fundo ?? [NaN, NaN, NaN], i * 8);
            v.set(f.nevoa ? [...f.nevoa.cor, f.nevoa.near, f.nevoa.far] : [NaN, NaN, NaN, NaN, NaN], i * 8 + 3);
          });
          return v;
        })()),
        quadros: tr.fundoNevoa.length,
        formato: '8xf64 por quadro: fundo(3), nevoaCor(3), nevoaNear, nevoaFar (NaN se ausente)',
      },
      eventosNos: tr.eventosNos, contagensTrilha: tr.contagensTrilha,
      ...(tr.camada2d ? { camada2d: tr.camada2d } : {}),
      ...(tr.efeitos ? { efeitos: tr.efeitos } : {}),
      ...(tr.ambienteDinamico ? { ambienteDinamico: tr.ambienteDinamico } : {}),
      ...(tr.vento ? { vento: tr.vento } : {}),
    };
  });

  if (quant.normal.clampados) naoExportadoExtra.add(`${quant.normal.clampados} componentes de normal fora de [-1,1] clampados na quantização i8`);
  if (quant.cor.clampados) naoExportadoExtra.add(`${quant.cor.clampados} componentes de cor fora de [0,1] clampados na quantização u8 (erro inclui o clamp)`);
  // etapa 11: registry de texturas de canvas (pixels RGBA em deflate cru;
  // o Rust descompacta com inflate próprio, sem crate nova). Só texturas
  // referenciadas por algum material do registry entram.
  for (const [hash, sprite2d] of camada2d.sprites) {
    if (!texturasCruas.has(hash)) texturasCruas.set(hash, sprite2d);
  }
  const hashesTexturaUsados = new Set();
  for (const tr of trilhas) {
    for (const estado of tr.camada2d?.estados || []) {
      for (const el of estado) if (el.forma === 'imagem' && el.textura) hashesTexturaUsados.add(el.textura);
    }
  }
  for (const m of matPorHash.values()) {
    for (const k of ['map', 'alphaMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap', 'normalMap', 'lightMap']) {
      if (m[k]?.pixelsHash) hashesTexturaUsados.add(m[k].pixelsHash);
    }
  }
  const texturas = [...hashesTexturaUsados].sort().map((hash) => {
    const crua = texturasCruas.get(hash);
    if (!crua) throw new Error(`Textura ${hash} sem pixels capturados (modo binário)`);
    return {
      hash, largura: crua.largura, altura: crua.altura,
      formato: 'RGBA8', codificacao: 'deflate-cru',
      offset: secaoTexturas.adicionar(crua.comprimido, 8),
      tamanho: crua.comprimido.length, tamanhoDescomprimido: crua.largura * crua.altura * 4,
    };
  });
  // etapa 12: deflate cru por seção (nível 6), sem perda — o conteúdo
  // lógico da seção é byte a byte o de antes, offsets internos não mudam.
  // Seção que não encolhe vai crua. No arquivo: flags bit0 = há seção
  // comprimida; campo reservado da entrada = tamanho descomprimido
  // (0 = crua). Pacote antigo (flags 0) continua lendo no leitor novo;
  // pacote novo exige leitor novo (o antigo recusa pelo tamanho da seção).
  const referencia = process.env.MM_EXPORT_REFERENCIA === '1'; // caminho antigo (referência do teste otimiza72)
  const secoesLogicas = [
    { tipo: 2, nome: 'GEOMETRIA', dados: secaoGeo.dados(), count: geometrias.length },
    { tipo: 3, nome: 'INSTANCIAS', dados: secaoInst.dados(), count: blobsInstancias },
    { tipo: 4, nome: 'TRILHAS', dados: secaoTrilhas.dados(), count: cenas.reduce((soma, c) => soma + c.trilhasNos.length, 0) },
    ...(texturas.length ? [{ tipo: 5, nome: 'TEXTURAS', dados: secaoTexturas.dados(), count: texturas.length }] : []),
  ];
  for (const s of secoesLogicas) {
    s.tamanho=s.dados.length;
    if(sb.versao>=7 && s.tamanho>256*1024*1024) throw Error('Seção '+s.nome+' excedeu 256 MiB. Divida o plano ou reduza as deformações simultâneas.');
  } // os dados crus seguem para o worker
  const compressoes = secoesLogicas.map((s) => (referencia ? Promise.resolve(comprimirSecaoSync(s.dados)) : comprimirNoTrabalhador(s.dados))
    .then((r) => { s.dados = null; Object.assign(s, r); }));
  compressoes.forEach((c) => c.catch(() => {})); // erro é tratado no finalizar (sem aviso de promessa solta)
  const naoExportadoUniao = [...new Set(trilhas.flatMap((tr) => tr.naoExportado))];
  const removidos = naoExportadoUniao.filter(
    (x) => SUPERSEDIDOS_BINARIO.includes(x) || SUPERSEDIDOS_BINARIO_RE.some((re) => re.test(x)),
  );
  const manifesto = {
    formato: 'mundomodelado-pacote-cena-binario',
    versaoFormato: 1,
    etapa: '4-binario-v1',
    projeto: basename(dirProjeto),
    storyboard: {
      versao: sb.versao, duracao: sb.duracao, formato: sb.formato,
      cenas: sb.cenas.length, perfil: nomePerfil, lotes,
      qualidade: sb.qualidade || null, profundidade: profundidadePalco,
      grao: typeof sb.visual?.grao === 'number' ? sb.visual.grao : 0,
    },
    hashPacoteTrilhas,
    endianness: 'little',
    // tamanho = conteúdo lógico (descomprimido), como antes; tamanhoArquivo
    // + codificacao são o aditivo da etapa 12 (só quando comprimida)
    secoes: MARCADOR_SECOES, // vira a lista de seções em finalizar() (tamanhos comprimidos)
    compressaoSecoes: {
      codificacao: 'deflate-cru', nivel: 6,
      regra: 'flags bit0 do cabeçalho; reservado da entrada da seção = tamanho descomprimido (0 = crua); conteúdo lógico idêntico ao pacote sem compressão',
    },
    offsetsRelativos: 'todos os offset do manifesto são relativos ao início da sua seção (GEOMETRIA/INSTANCIAS/TRILHAS); offsets absolutos e tamanhos das seções vão na tabela do cabeçalho',
    quantizacao: quant,
    // etapa 11 (aditivo; pacote antigo não tem): pixels de canvas + fonte
    ...(texturas.length ? { texturas, fontesTexto: fontesUsadas() } : {}),
    geometrias,
    materiais: matHashes.map((h) => matPorHash.get(h)),
    cenas,
    naoExportado: [...naoExportadoUniao.filter((x) => !removidos.includes(x)), ...naoExportadoExtra],
    naoExportadoRemovidosPorExportacao: removidos,
    exportadoNestaEtapa: [
      'dados crus de geometria (position f32; normal i8; cor u8; demais atributos crus; índice u32)',
      'dados crus de instâncias da base e dos eventos de mudança',
      'trilhas de matriz local exata (f64) + hierarquia (mundo se compõe no leitor)',
      'camadas de desenho por nó (mask != 1) e ossos/matriz de ligação de SkinnedMesh (corpo fundido do personagem)',
      'pixels RGBA das texturas de canvas (placas/escritas/fundos) na seção TEXTURAS, deflate cru; fonte do sistema registrada em fontesTexto',
      'seções em deflate cru nível 6 (etapa 12, sem perda; conteúdo lógico idêntico)',
      'camada 2D + legendas queimadas: elementos por quadro (texto/posição/estilo) em cenas[].camada2d e sprites rasterizados na seção TEXTURAS (tools/camada2d.mjs)',
      'config do pós do palco (qualidade/profundidade/grão) em storyboard do manifesto — MSAA/GTAO/bloom/bokeh/saída aplicados pelo Rust (rust/src/pos.rs)',
      'efeitos (efeitos.js): overlay (holofote/molduras/flash/explosão/confete) na camada2d e anotação canvas/PiP por quadro em cenas[].efeitos; tempo visual e deslize já aplicados na amostragem',
    ],
  };
  // serializado agora (o manifesto aponta para objetos vivos da cena); só o marcador muda no finalizar
  const textoManifesto = JSON.stringify(manifesto);
  const posMarcador = textoManifesto.indexOf(`"${MARCADOR_SECOES}"`);
  if (posMarcador < 0 || textoManifesto.indexOf(`"${MARCADOR_SECOES}"`, posMarcador + 1) >= 0) throw new Error('exportar-cena: marcador das seções não é único no manifesto');
  const contagens = { geometrias: geometrias.length, materiais: matHashes.length, texturas: texturas.length };
  return { finalizar: criarFinalizador({ compressoes, secoesLogicas, textoManifesto, posMarcador, quant, contagens, destino }) };
}

// Termina o pacote (espera a compressão, troca o marcador pelas seções, grava). Fora de escreverPacoteBinario de
// propósito: só segura o que recebe (um closure criado lá dentro seguraria geometrias/texturas cruas da montagem).
function criarFinalizador({ compressoes, secoesLogicas, textoManifesto, posMarcador, quant, contagens, destino }) {
  return async () => {
    await Promise.all(compressoes);
    const textoSecoes = JSON.stringify([
      { tipo: 1, nome: 'MANIFESTO' },
      ...secoesLogicas.map((s) => ({
        tipo: s.tipo, nome: s.nome, tamanho: s.tamanho,
        ...(s.tamanhoDescomprimido
          ? { codificacao: 'deflate-cru', tamanhoArquivo: s.dadosArquivo.length } : {}),
      })),
    ]);
    const marcador = `"${MARCADOR_SECOES}"`;
    const manifestoBuf = Buffer.from(`${textoManifesto.slice(0, posMarcador)}${textoSecoes}${textoManifesto.slice(posMarcador + marcador.length)}\n`, 'utf8');
    const secoes = [
      { tipo: 1, nome: 'MANIFESTO', tamanho: manifestoBuf.length, count: 1, ...comprimirSecaoSync(manifestoBuf) },
      ...secoesLogicas,
    ];
    const flags = secoes.some((s) => s.tamanhoDescomprimido) ? 1 : 0;
    const TAM_CABECALHO = 96;
    const TAM_ENTRADA = 32;
    const alinhar8 = (n) => Math.ceil(n / 8) * 8;
    let cursor = alinhar8(TAM_CABECALHO + secoes.length * TAM_ENTRADA);
    for (const s of secoes) { s.offset = cursor; cursor = alinhar8(cursor + s.dadosArquivo.length); }
    const total = secoes.length ? secoes[secoes.length - 1].offset + secoes[secoes.length - 1].dadosArquivo.length : cursor;
    const buf = Buffer.alloc(total);
    buf.write('MMCENA\0\0', 0, 'latin1');
    buf.writeUInt32LE(1, 8); // versão do formato
    buf.writeUInt32LE(TAM_CABECALHO, 12);
    buf.writeUInt32LE(flags, 16); // flags: bit0 = seção em deflate cru (etapa 12)
    buf.writeUInt32LE(secoes.length, 20);
    buf.writeBigUInt64LE(BigInt(secoes[0].offset), 24); // manifesto: offset
    buf.writeBigUInt64LE(BigInt(secoes[0].dadosArquivo.length), 32); // manifesto: tamanho no arquivo
    // 40..48 reservado; 48..80 sha256 de tudo depois do cabeçalho
    secoes.forEach((s, i) => {
      const p = TAM_CABECALHO + i * TAM_ENTRADA;
      buf.writeUInt32LE(s.tipo, p);
      buf.writeUInt32LE(s.tamanhoDescomprimido, p + 4); // 0 = crua (etapa 12)
      buf.writeBigUInt64LE(BigInt(s.offset), p + 8);
      buf.writeBigUInt64LE(BigInt(s.dadosArquivo.length), p + 16);
      buf.writeBigUInt64LE(BigInt(s.count), p + 24);
      s.dadosArquivo.copy(buf, s.offset);
    });
    createHash('sha256').update(buf.subarray(TAM_CABECALHO)).digest().copy(buf, 48);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, buf);
    writeFileSync(`${destino}.manifesto.json`, manifestoBuf);
    return {
      tamanho: buf.length, manifestoTamanho: manifestoBuf.length,
      secoes: secoes.map((s) => ({ nome: s.nome, offset: s.offset, tamanho: s.tamanho, tamanhoArquivo: s.dadosArquivo.length, count: s.count })),
      quantizacao: quant, ...contagens,
      hashArquivo: sha(buf),
    };
  };
}


// ---------- em partes: uma cena por vez, liberando entre partes ----------
// Solta tudo que uma cena reteve: cena montada (grp fora da scene; a
// anterior que a câmera remontou p/ transição também cai — no máximo 2
// montadas por vez), dados crus de geometria/textura (registry é por
// parte; a próxima recaptura do objeto vivo ou da cena remontada) e o
// cache de hash de material. Fundos (sobDemanda, teto próprio) e caches
// WeakMap por objeto ficam: são limitados pela variedade de assets.
// camada2d.sprites também fica (comprimido): o cacheSprite interno não é
// exportado, e limpar só os pixels impediria a recaptura na parte seguinte.
function liberarEntrePartes() {
  for (let i = 0; i < cenas.length; i++) {
    if (cenas[i].grp) scene.remove(cenas[i].grp);
    if (cenas[i].pronta) cenas[i] = { def: cenas[i].def, pronta: false };
  }
  geometriasCruas.clear();
  texturasCruas.clear();
  cacheHashDescricao.clear();
  globalThis.gc?.(); // só com --expose-gc; sem ele o V8 recolhe no ritmo dele
}

function exportarParte(i, dirPartes) {
  const tr = medirFase('avaliar', () => exportarTrilhasCena(i));
  const dados = tr._binario;
  delete tr._binario;
  const pacoteParte = {
    formato: 'mundomodelado-pacote-cena',
    versaoFormato: 1,
    etapa: '3-segunda-fatia-trilhas',
    projeto: basename(dirProjeto),
    storyboard: {
      versao: sb.versao, duracao: sb.duracao, formato: sb.formato,
      cenas: sb.cenas.length, perfil: nomePerfil, lotes,
      qualidade: sb.qualidade || null, profundidade: profundidadePalco,
      grao: typeof sb.visual?.grao === 'number' ? sb.visual.grao : 0,
    },
    modo: 'trilhas',
    canvasesShim: canvasesCriados,
    trilhas: [tr],
  };
  pacoteParte.hashPacote = medirFase('hash', () => hashJsonCompacto(pacoteParte));
  const arquivo = `parte-${String(i).padStart(3, '0')}.mmcena`;
  const pendente = medirFase('binario', () => escreverPacoteBinario([tr], [dados], pacoteParte.hashPacote, join(dirPartes, arquivo)));
  gravarFundoV7(join(dirPartes, arquivo), [i]);
  const info = {
    arquivo, cenas: [i],
    quadroInicial: tr.quadroInicial, quadroFinalExclusivo: tr.quadroFinalExclusivo,
    quadros: tr.contagensTrilha.quadros, nos: tr.contagensTrilha.nosTotal,
    hashPacote: pacoteParte.hashPacote,
  };
  // compressão + gravação terminam depois (finalizar), sobrepostas à cena seguinte
  return terminarParte(pendente, info);
  // tr/dados/pacoteParte morrem no retorno; liberarEntrePartes faz o resto
}
// fora de exportarParte de propósito: a função devolvida só segura pendente/info (um closure criado lá dentro
// seguraria o contexto inteiro — tr e dados da parte — até a parte seguinte terminar de avaliar)
function terminarParte(pendente, info) {
  return async () => {
    const r = await pendente.finalizar();
    return { ...info, sha256Arquivo: r.hashArquivo, tamanho: r.tamanho, geometrias: r.geometrias, materiais: r.materiais, texturas: r.texturas };
  };
}

async function exportarEmPartes() {
  const dirPartes = resolve(saida);
  mkdirSync(dirPartes, { recursive: true });
  // parte velha de rodada anterior (mais cenas) não fica p/ trás
  for (const nome of readdirSync(dirPartes)) {
    if (/^parte-\d+\.mmcena(\.manifesto\.json)?$/.test(nome) || nome === 'partes.json') {
      rmSync(join(dirPartes, nome), { force: true });
    }
  }
  const partes = [];
  // a parte i comprime/grava nas threads do zlib enquanto a parte i+1 é avaliada (mesmos bytes, mesma ordem no log)
  let anterior = null;
  const fechar = async (pendente) => {
    const t0 = performance.now();
    const info = await pendente.terminar();
    fasesMs.espera += performance.now() - t0;
    partes.push(info);
    console.log(`parte=${pendente.i} cena=${pendente.i} quadros=${info.quadros} nos=${info.nos} arquivo=${info.arquivo} tamanho=${info.tamanho} B rssMB=${Math.round(process.memoryUsage().rss / 1048576)}`);
  };
  for (let i = 0; i < sb.cenas.length; i++) {
    const terminar = exportarParte(i, dirPartes);
    liberarEntrePartes();
    if (anterior) await fechar(anterior);
    anterior = { i, terminar };
  }
  if (anterior) await fechar(anterior);
  escreverJsonIndentado(join(dirPartes, 'partes.json'), {
    formato: 'mundomodelado-pacote-em-partes',
    versaoFormato: 1,
    projeto: basename(dirProjeto),
    storyboard: {
      versao: sb.versao, duracao: sb.duracao, formato: sb.formato,
      cenas: sb.cenas.length, perfil: nomePerfil, lotes,
      qualidade: sb.qualidade || null, profundidade: profundidadePalco,
      grao: typeof sb.visual?.grao === 'number' ? sb.visual.grao : 0,
    },
    registro: 'por parte (geometria/material/textura repetem entre partes; cada parte é um .mmcena v1 comum, desenhável sozinha)',
    partes,
  });
  return partes;
}

const amostras = modoTrilhas ? [] : medirFase('avaliar', () => tempos.map((t) => amostrar(t)));
const inicioExport = performance.now();
let trilhas = null;
let pacote = null;
let resultadoBinario = null;
let partes = null;
if (modoPartes) {
  partes = await exportarEmPartes();
} else {
  trilhas = modoTrilhas
    ? medirFase('avaliar', () => sb.cenas.map((_, i) => i).filter((i) => cenaFiltro === null || i === cenaFiltro).map(exportarTrilhasCena))
    : null;
  if (modoTrilhas && !trilhas.length) uso();
  const dadosBinarios = modoBinario
    ? trilhas.map((tr) => { const d = tr._binario; delete tr._binario; return d; })
    : null;
  pacote = {
    formato: 'mundomodelado-pacote-cena',
    versaoFormato: 1,
    etapa: modoTrilhas ? '3-segunda-fatia-trilhas' : '3-primeira-fatia',
    projeto: basename(dirProjeto),
    storyboard: {
      versao: sb.versao, duracao: sb.duracao, formato: sb.formato,
      cenas: sb.cenas.length, perfil: nomePerfil, lotes,
      qualidade: sb.qualidade || null, profundidade: profundidadePalco,
      grao: typeof sb.visual?.grao === 'number' ? sb.visual.grao : 0,
    },
    ...(modoTrilhas ? { modo: 'trilhas' } : { tempos: tempos.map(r6) }),
    canvasesShim: canvasesCriados,
    ...(modoTrilhas ? { trilhas } : { amostras }),
  };
  pacote.hashPacote = medirFase('hash', () => hashJsonCompacto(pacote));
  if (modoBinario) {
    const pendente = medirFase('binario', () => escreverPacoteBinario(trilhas, dadosBinarios, pacote.hashPacote));
    const t0 = performance.now();
    resultadoBinario = await pendente.finalizar();
    fasesMs.binario += performance.now() - t0;
  } else {
    mkdirSync(dirname(resolve(saida)), { recursive: true });
    medirFase('binario', () => escreverJsonIndentado(resolve(saida), pacote));
  }
  gravarFundoV7(resolve(saida), Object.keys(fundoV7).map(Number));
}
for (const tr of trilhas || []) {
  const c = tr.contagensTrilha; const e = tr.estimativaBinario;
  console.log(`cena=${tr.cena.indice} fps=${tr.fps} quadros=${c.quadros} nos=${c.nosTotal} animados=${c.nosAnimados} estaticos=${c.nosEstaticos} localAnimada=${c.nosMatrizLocalAnimada} vis=${c.nosVisibilidadeAnimada} mat=${c.nosMaterialAnimado} geo=${c.nosGeometriaAnimada} inst=${c.nosInstanciasAnimadas} iguaisAnterior=${c.matrizesIguaisAoQuadroAnterior}/${c.matrizesTotal}`);
  console.log(`  estimativa binario: total=${e.totalBytes} B (geometria=${e.geometriaBytes} trilhasMatriz=${e.trilhasMatrizBytes} localAlt=${e.trilhasMatrizLocalAlternativaBytes}) bytes/quadroTrilhas=${e.bytesPorQuadroTrilhas}`);
  if (tr.camada2d) console.log(`  camada2d: estados=${tr.camada2d.estados.length} quadrosCom2d=${tr.camada2d.quadros.filter((q) => q !== null).length}/${tr.camada2d.quadros.length} sprites=${camada2d.sprites.size}`);
  if (tr.efeitos) console.log(`  efeitos: estados=${tr.efeitos.estados.length} quadrosComEfeitos=${tr.efeitos.quadros.filter((q) => q !== null).length}/${tr.efeitos.quadros.length}`);
}
for (const a of amostras) {
  console.log(`t=${a.t} cena=${a.cena.indice} nos=${a.contagens.nos} malhas=${a.contagens.malhas} instancias=${a.contagens.instancias} geometriasUnicas=${a.contagens.geometriasUnicas} materiaisUnicos=${a.contagens.materiaisUnicos} luzes=${a.contagens.luzes}`);
}
if (partes) {
  const total = partes.reduce((s, p) => s + p.tamanho, 0);
  console.log(`pacote em partes: ${resolve(saida)} (${partes.length} partes, ${total} B no total, manifesto partes.json)`);
} else {
  console.log(`pacote: ${resolve(saida)}`);
  console.log(`hashPacote: ${pacote.hashPacote}`);
}
if (resultadoBinario) {
  const r = resultadoBinario;
  console.log(`binario: ${r.tamanho} B (manifesto ${r.manifestoTamanho} B) geometrias=${r.geometrias} materiais=${r.materiais} texturas=${r.texturas}`);
  for (const s of r.secoes) console.log(`  secao ${s.nome}: offset=${s.offset} tamanho=${s.tamanho} tamanhoArquivo=${s.tamanhoArquivo} count=${s.count}`);
  console.log(`  quantizacao normal-i8: erroMaximo=${r.quantizacao.normal.erroMaximo} clampados=${r.quantizacao.normal.clampados}`);
  console.log(`  quantizacao cor-u8: erroMaximo=${r.quantizacao.cor.erroMaximo} clampados=${r.quantizacao.cor.clampados}`);
  console.log(`  manifesto: ${resolve(saida)}.manifesto.json`);
  console.log(`sha256Arquivo: ${r.hashArquivo}`);
}
// tempo/RAM só no console (fora do pacote, pra não quebrar o determinismo)
console.log(`tempoExportacaoMs: ${Math.round(performance.now() - inicioExport)}`);
console.log(`fasesExportacaoMs: preparar=${Math.max(0, Math.round(inicioExport - inicioProcesso))} avaliar=${Math.round(fasesMs.avaliar)} hash=${Math.round(fasesMs.hash)} binario=${Math.round(fasesMs.binario)}${fasesMs.espera ? ` esperaCompressao=${Math.round(fasesMs.espera)}` : ''} total=${Math.round(performance.now() - inicioProcesso)}${modoPrevia ? ` previa=1 fpsPacote=${fpsPacote}` : ''}`);
console.log(`ramRssMB: ${Math.round(process.memoryUsage().rss / 1048576)} heapMB: ${Math.round(process.memoryUsage().heapUsed / 1048576)}`);
{
  const { estatisticaCacheDesempate: ed } = await import('../assets/scenery/desempate72.js');
  if (ed.acertos || ed.faltas) console.log(`cacheDesempate: acertos=${ed.acertos} faltas=${ed.faltas} semCache=${ed.semCache}`);
}
