// Player do vídeo: lê projects/<nome>/storyboard.json e desenha qualquer instante t (segundos).
// Tudo é função pura de t — o render (tools/render.mjs) chama window.renderAt(t) quadro a quadro.
// Referência do formato: docs/storyboard.md (ou: npm run ajuda)
//
// URL: /engine/player.html?projeto=projects/exemplo            (visualizar no navegador, com controles)
//      /engine/player.html?projeto=projects/exemplo&render=1   (usado pelo render, sem controles)

import * as THREE from 'three';
import { setEnvironmentTime } from '../assets/index.js';
import { criarLegendas } from './legendas.js';
import { criarPalco } from './palco.js';
import { criarFundos, CHAO, INTERNOS } from './fundos.js';
import { definirVento } from './vegetacao.js';
import { construirCena, atualizarCena, trajeto, resolverPonto } from './cena.js';
import { criarCameraEm } from './camera.js';
import { aplicarSubmerso } from './submerso.js';
import { horarioEm, aplicarHorario, ELEV } from './horario.js';
import { carregarImagens, imagensDoStoryboard, definirPastaProjeto } from './imagens.js';
import { criarSobreposicoes } from './sobreposicao.js';
import { criarEfeitos } from './efeitos.js';
import { prepararStoryboard } from './padroes.js';
import { arquivosCitados } from './geradores.js';
import { clamp } from './util.js';
import { normalizarPerfil, montarPerfil, detectarCapacidade, criarGerenciador, NIVEIS, PERFIS_NOMES } from './desempenho.js';
import { descartar, podarCaches, sincronizarInstancias } from './lotes.js';

const q = new URLSearchParams(location.search);
const projeto = q.get('projeto');
const modoRender = q.get('render') === '1';

function erro(msg) {
  window.__erro = msg;
  console.error(msg);
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;top:8px;left:8px;right:8px;background:#7a1f1f;color:#fff;padding:10px;font:14px system-ui;z-index:99;white-space:pre-wrap';
  d.textContent = `Erro: ${msg}`;
  document.body.appendChild(d);
}
addEventListener('error', (e) => erro(e.message));
addEventListener('unhandledrejection', (e) => erro(String(e.reason?.message || e.reason)));

async function pegarJSON(url, opcional = false) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) {
    if (opcional) return null;
    throw new Error(`Não consegui abrir ${url} (${r.status}). Confira o caminho do projeto.`);
  }
  return r.json();
}

if (!projeto) throw new Error('Faltou ?projeto=projects/<nome> na URL.');
const bruto = await pegarJSON(`/${projeto}/storyboard.json`);
const palavras = (await pegarJSON(`/${projeto}/${bruto.palavras || 'palavras.json'}`, true)) || [];
const frases = (await pegarJSON(`/${projeto}/frases.json`, true)) || [];
const canal = bruto.creditos === false ? null : await pegarJSON('/config/canal.json', true);
const textosArq = {};
for (const n of arquivosCitados(bruto)) { const r = await fetch(`/${projeto}/${n}`, { cache: 'no-store' }); if (r.ok) textosArq[n] = await r.text(); }
const { sb } = prepararStoryboard(bruto, { frases, palavras, canal, lerArquivo: (n) => textosArq[n] ?? null });
window.__storyboard = sb;
// V7: imagens PNG (rachaduras da engine e as do projeto) carregadas antes do primeiro quadro
if (sb.versao >= 7) {
  definirPastaProjeto(new URL(`/${projeto}/`, location.href));
  await carregarImagens(imagensDoStoryboard(sb));
}

// ---------- palco ----------
const W = Number(q.get('w')) || sb.formato.largura;
const H = Number(q.get('h')) || sb.formato.altura;
const FPS = sb.formato.fps;
const DUR = sb.duracao;
const palcoEl = document.getElementById('palco');
palcoEl.style.width = `${W}px`;
palcoEl.style.height = `${H}px`;
palcoEl.style.setProperty('--u', `${H / 1920}px`);
if (!modoRender) {
  const ajustar = () => {
    const s = Math.min(innerWidth / W, (innerHeight - 40) / H);
    palcoEl.style.transform = `scale(${s})`;
    palcoEl.style.marginLeft = `${(innerWidth - W * s) / 2}px`;
  };
  ajustar();
  addEventListener('resize', ajustar);
}

const qualidade = q.get('qualidade') || sb.qualidade || 'alta';
// ---------- desempenho (V4): perfil, capacidade do aparelho, lotes e carregamento sob demanda ----------
const tCarga0 = performance.now();
const desemp = sb.desempenho || {};
const perfilPedido = normalizarPerfil(q.get('perfil') || desemp.perfil || (sb.versao >= 4 ? 'auto' : null));
const capacidade = perfilPedido || !modoRender ? detectarCapacidade() : null;
const nomePerfil = perfilPedido === 'auto' ? (modoRender ? 'alto' : capacidade.perfil) : perfilPedido;
const perfil = nomePerfil ? montarPerfil(nomePerfil, desemp) : null;
// "qualidade" explícita na URL (ex.: --qualidade do render) vale sobre a do perfil
if (perfil && q.get('qualidade') && !q.get('perfil')) perfil.qualidade = q.get('qualidade');
const urlBool = (n) => (q.has(n) ? q.get(n) !== '0' : undefined);
// lotes: sem perda visual, juntam peças paradas (bem menos chamadas de desenho). Com placa de vídeo é ganho certo;
// sem placa (SwiftShader, nuvem) o tempo não muda e a memória sobe, então ficam desligados por padrão nesse caso.
const capLotes = capacidade || detectarCapacidade();
const lotes = urlBool('lotes') ?? desemp.lotes ?? !capLotes.software;
const sobDemanda = urlBool('sobdemanda') ?? desemp.sobDemanda ?? true; // monta cada cena só quando ela vai aparecer e libera as distantes
const canvas = document.getElementById('tela');
const palco = criarPalco({ versao:sb.versao, canvas, W, H, qualidade, ambiente: sb.ambiente?.horario || 'dia', perfil, profundidade: !!sb.visual?.profundidade && sb.versao >= 4 });
const { scene, camera, env } = palco;
const fundos = criarFundos(scene, { lotes, maxFundos: sobDemanda ? 3 : 0, texturaLeve: perfil?.nome === 'economico' });
const fx = document.getElementById('fx');
const raizCamadas = document.getElementById('camadas');

// ---------- cenas ----------
let cenas = [];
const frVista = new THREE.Frustum();
const MV = new THREE.Matrix4();
const cameraEm = criarCameraEm({ aspecto: W / H, cenaAnterior: (c) => { const a = cenas[cenas.indexOf(c) - 1]; return a ? garantir(a) : null; },
  // a câmera final da cena anterior (transição "continua") precisa da cena parada naquele instante, venha ela de onde vier
  // (acabou de ser montada numa página nova ou ficou no último quadro desenhado): senão o desvio de parede muda o quadro
  posicionar: (a, t) => { if (a._tPos === t) return; const v = ctx.vento; ctx.vento = false; atualizarCena(a, t, palavras, true); ctx.vento = v; a._tPos = t; } });
const ctx = { scene, cameraEm, cenas: sb.cenas, visual: sb.visual || {}, layoutAtual: () => fundos.rotasAtuais(), versao: sb.versao, perfil, lotes, fundoDe: (d) => ({ ...(sb.ambiente || {}), ...(d.ambiente || {}) }).fundo,
  ambienteDe: (d) => ({ ...(sb.ambiente || {}), ...(d.ambiente || {}) }), // V6.1: buraco na física
  aspecto: W / H, dimAtual: () => fundos.dimAtual(), pegadasAtuais: () => fundos.pegadasAtuais(), ehInterno: (f) => INTERNOS.has(f), nivel: () => window.__desempenho?.gerente?.nivel ?? 0, noiteAtual: () => noiteAgora };
let noiteAgora = 0;
const sobre = criarSobreposicoes({ W, H, sb, camera });
const efeitos = criarEfeitos({ W, H, palco, canvas, fx, raiz: raizCamadas });
// cada cena começa como "esboço" e é montada na primeira vez que precisa aparecer
function garantir(c) {
  if (c.pronta) return c;
  const i = cenas.indexOf(c);
  try {
    const nova = construirCena(c.def, ctx);
    const dom = c.dom;
    Object.assign(c, nova, { pronta: true });
    if (dom) Object.assign(c, dom);
    else { sobre.construir(c); c.dom = { textos: c.textos, elementos: c.elementos }; }
  } catch (e) { throw new Error(`Cena ${i + 1} (${c.def.inicio}s): ${e.message}`); }
  return c;
}
// libera da memória as cenas longe da atual (mantém a anterior, a atual e a próxima)
function liberarDistantes(atual) {
  if (!sobDemanda) return;
  const i = cenas.indexOf(atual);
  let liberou = 0;
  cenas.forEach((c, k) => {
    if (!c.pronta || Math.abs(k - i) <= 1) return;
    descartar(c.grp);
    // volta a ser só o esboço: nada da cena montada fica preso na memória (personagens, vida, fluxos, closures)
    for (const k of Object.keys(c)) if (!['def', 'dom', 'textos', 'elementos'].includes(k)) delete c[k];
    c.pronta = false; c.ents = {}; c.grp = null; liberou++;
  });
  // peças em cache que só as cenas liberadas usavam (ex.: figurantes com medidas sorteadas) também saem
  if (liberou) podarCaches(scene);
}
cenas = sb.cenas.map((def) => ({ def, pronta: false, textos: [], elementos: [] }));
if (!sobDemanda) cenas.forEach(garantir);

const ponto3d = (cena, p, t) => {
  if (p.ancora && !p.desloca) {
    const ent = cena.ents[p.ancora];
    const tr = trajeto(ent, t);
    return new THREE.Vector3(tr.x, tr.y + (ent.baseY || 0) + ent.tamanho[1] * (p.alturaRel ?? 0.5), tr.z);
  }
  return resolverPonto(cena, p, t, new THREE.Vector3());
};

// ---------- legendas ----------
const legendaEl = document.getElementById('legenda');
const legendas = sb.legendas?.ativo === false || !palavras.length ? null : criarLegendas(legendaEl, palavras, sb.legendas || {});

// ---------- quadro ----------
let cenaAtiva = null;
let ambAtual = null;
let ambInfo = null;

function cenaEm(t) {
  let r = cenas[0];
  for (const c of cenas) if (t >= c.def.inicio) r = c;
  return r;
}

let elevSol = 1;

function aplicarAmbiente(cena) {
  const amb = { ...(sb.ambiente || {}), ...(cena.def.ambiente || {}) };
  const horario = Array.isArray(amb.horario) ? (Array.isArray(amb.horario[0]) ? amb.horario[0][1] : amb.horario[0]) : amb.ciclo ? 'dia' : amb.horario || 'dia';
  const clima = amb.clima || 'limpo';
  const fundo = amb.fundo ?? 'campo';
  const temRua = (cena.def.objetos || []).some((o) => o.asset === 'rua_reta' || o.asset === 'cruzamento');
  const v3 = !!cena.def.vida;
  const v4 = sb.versao >= 4;
  const chave = JSON.stringify([horario, clima, fundo, amb.chao, amb.decoracao, amb.nuvens, amb.sol, temRua, v3, cena.def.vida?.vegetacao, v4, amb.variacao, amb.horizonte, amb.corte, amb.buraco, amb.povoado, amb.raios, ...(sb.versao >= 7 && (amb.ciclo || Array.isArray(amb.horario)) ? [amb.horario, amb.ciclo] : [])]); // V7: cena fixa depois de uma que anoitece não herda a noite
  if (chave === ambAtual) return;
  ambAtual = chave;
  setEnvironmentTime(scene, env, horario);
  ambInfo = fundos.aplicar(env, { fundo, chao: amb.chao, clima, horario, nuvens: amb.nuvens, sol: amb.sol, v3, v4, v5: sb.versao >= 5, horizonte: amb.horizonte, v6: sb.versao >= 6, v7: sb.versao >= 7, corte: amb.corte, buraco: amb.buraco, povoado: amb.povoado, raios: amb.raios, variacao: amb.variacao || 0, vegetacao: (cena.def.vida?.vegetacao ?? 1) * (v4 && perfil ? perfil.vegetacao : 1) });
  elevSol = ELEV[horario] ?? 1;
  if (sb.versao >= 7) fundos.estrelas.material.opacity = 1; // o horário dinâmico de outra cena deixa as estrelas apagadas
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
  scene.environmentIntensity = noite ? 0.07 : ambInfo.fundoAgua ? 0.22 : 0.32;
  palco.renderer.toneMappingExposure = noite ? 0.72 : 0.88;
  if (ambInfo.interno) { scene.background = new THREE.Color('#e9dfcc'); scene.fog.color.set('#e9dfcc'); scene.fog.near = 26; scene.fog.far = 80; }
  if (ambInfo.fundoAgua) { const rio = ambInfo.fundo === 'fundo_rio'; scene.fog.color.set(rio ? '#4f7f4a' : '#1b7fb3'); scene.background = new THREE.Color(rio ? '#4f7f4a' : '#1b7fb3'); scene.fog.near = rio ? 6 : 12; env.sun.color.set(rio ? '#e6f5c8' : '#bfe9ff'); }
  if (ambInfo.espaco) { scene.background = new THREE.Color('#05060f'); scene.fog.near = 400; }
  const decorar = amb.decoracao !== false && ambInfo.chao === 'grama' && !temRua && !ambInfo.interno;
  if (ambInfo.fixo && ambInfo.chao !== 'grama') fundos.chaoMesh.material.color.set(ambInfo.chao === 'terra' ? '#9c7a52' : ambInfo.chao === 'areia' ? '#e6d3a1' : ambInfo.chao !== 'concreto' && CHAO[ambInfo.chao] ? CHAO[ambInfo.chao] : '#bdbdb7');
  fundos.decoracao.visible = decorar;
}

window.renderAt = (tReal) => {
  gerente?.inicioQuadro();
  const t = clamp(tReal, 0, DUR);
  const cena = garantir(cenaEm(t));
  if (cena !== cenaAtiva) {
    if (cenaAtiva?.grp) cenaAtiva.grp.visible = false;
    cena.grp.visible = true;
    cenaAtiva = cena;
    liberarDistantes(cena);
  }
  aplicarAmbiente(cena);
  const hor = horarioEm({ ...(sb.ambiente || {}), ...(cena.def.ambiente || {}) }, cena.def, t, DUR);
  if (hor.dinamico) {
    const r = aplicarHorario(hor, { scene, env, fundos, ambInfo });
    elevSol = r.elevSol;
    noiteAgora = r.noiteK;
    scene.environmentIntensity = r.intensidadeAmbiente;
    palco.renderer.toneMappingExposure = r.exposicao;
  }
  const tv = efeitos.tempoVisual(cena, t);
  ctx.vento = ambInfo?.clima === 'vento' || ambInfo?.clima === 'tempestade';
  definirVento(ctx.vento, sb.versao >= 6 && ambInfo); // V6: força das rajadas pelo clima da cena
  atualizarCena(cena, tv, palavras);
  cena._tPos = tv;
  // gerenciador adaptativo nível ≥ 2: metade das partículas (elas continuam onde estão; só são desenhadas menos)
  const nivelD = window.__desempenho?.gerente?.nivel ?? 0;
  for (const f of cena.fluxos || []) { const N = f.mesh.instanceMatrix.count; f.mesh.count = nivelD >= 2 ? Math.ceil(N * 0.5) : N; }

  // câmera
  let cam = cameraEm(cena, tv);
  cam = efeitos.ajustarCamera(cena, t, cam);
  camera.position.copy(cam.pos);
  camera.lookAt(cam.look);
  if (camera.fov !== cam.fov) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
  const distCam = cam.pos.distanceTo(cam.look);
  palco.definirFoco?.(distCam);
  const area = clamp(distCam * 0.9, 14, 90);
  env.sun.target.position.copy(cam.look);
  env.sun.position.copy(cam.look).add(new THREE.Vector3(area * 0.5, area * 1.1 * elevSol, area * 0.8));
  Object.assign(env.sun.shadow.camera, { left: -area, right: area, top: area, bottom: -area, far: area * 5 });
  env.sun.shadow.camera.updateProjectionMatrix();
  if (ambInfo?.clima !== 'neblina') scene.fog.far = Math.max(520, distCam * 6);
  fundos.atualizar(t, cam.pos, cam.look, ambInfo);
  if (sb.versao >= 7) aplicarSubmerso(scene, cena, cam.pos); // V7: câmera debaixo d'água
  camera.updateMatrixWorld();

  // camadas 2D e efeitos
  const tituloVisivel = sobre.atualizar(t, cena, cenas);
  const dividida = efeitos.aplicar(cena, t, cena === cenas[0], sobre.projetar, ponto3d);
  // tempestade: relâmpago de vez em quando (determinístico)
  if (ambInfo?.clima === 'tempestade') {
    const fase = t % 5.3;
    if (fase < 0.16 && Number(fx.style.opacity) < 0.5) { fx.style.background = '#eef4ff'; fx.style.opacity = String(fase < 0.05 || fase > 0.1 ? 0.55 : 0.15); }
  }
  const baseLegenda = sb.legendas?.posicaoY ?? 0.68;
  const posLegenda = String(baseLegenda + (tituloVisivel ? 0.05 : 0));
  if (legendaEl.dataset.pos !== posLegenda) { legendaEl.dataset.pos = posLegenda; legendaEl.style.setProperty('--pos-legenda', posLegenda); }
  if (legendas) legendas.atualizar(t);

  // V5: com lupa/janela/tela dividida há outras câmeras: placas na resolução cheia e instâncias sem corte
  const comPip = dividida || (cena.def.efeitos || []).some((f) => (f.tipo === 'lupa' || f.tipo === 'janela') && tv >= f.de && tv < f.ate);
  for (const es of cena.escritas || []) es.resolucao?.(camera, palco.renderer.domElement.height, comPip);
  // V5: peças instanciadas (casas iguais) — só vão para a placa as que a câmera ou a sombra do sol alcançam
  if (cena.instancias?.length) {
    let vistas = null;
    if (!comPip) {
      frVista.setFromProjectionMatrix(MV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      vistas = [frVista];
      if (env.sun.castShadow && palco.renderer.shadowMap.enabled) { env.sun.updateMatrixWorld(); env.sun.target.updateMatrixWorld(); env.sun.shadow.updateMatrices(env.sun); vistas.push(env.sun.shadow.getFrustum()); }
    }
    sincronizarInstancias(cena.instancias, cena.grp, vistas);
  }
  if (!dividida) palco.render();
  else { palco.renderer.setRenderTarget(null); palco.renderer.clear(); }
  efeitos.renderPips(cena, tv, cameraEm);
  gerente?.fimQuadro();
};

window.__debug = { cenas: () => cenas.filter((c) => c.pronta), todas: () => cenas, cameraEm, garantir, palco };
// V5: inspetor do `render --conferir` (o módulo só carrega quando pedido)
const insp = () => import('./inspetor.js');
window.__inspecionar = async (t) => { const m = await insp(); window.renderAt(t); return m.inspecionar({ cena: cenaAtiva, camera, scene, W, H, t: cenaAtiva._tPos ?? t }); };
window.__citados = async (t) => { const m = await insp(); window.renderAt(t); return m.citadosAusentes(cenaAtiva, palavras, scene); };
window.__movimento = async (tA, tB) => (await insp()).movimento({ renderAt: window.renderAt, camera, palco }, tA, tB);
// ---------- gerenciador de desempenho ----------
const gerente = criarGerenciador({ palco, perfil, capacidade, adaptativo: !modoRender && desemp.adaptativo !== false && !!perfil, aoMudar: (n, txt) => { if (!modoRender) console.info(`[desempenho] nível ${n}: ${txt}`); } });
function contarCena(c) {
  let personagens = 0; let particulas = 0; let objetos = 0; let vida = 0;
  c.grp?.traverse((o) => { if (o.name?.startsWith('personagem:')) personagens++; else if (o.isInstancedMesh && o.frustumCulled === false) particulas += o.count; });
  objetos = Object.values(c.ents || {}).filter((e) => e.tipo === 'objeto').length;
  c.grp?.traverse((o) => { if (o.name === 'vida') o.traverse((x) => { if (x.name?.startsWith('personagem:')) vida++; }); });
  return { objetos, personagens, particulas, vida };
}
window.__desempenho = {
  resumo: () => ({ ...gerente.resumo(), ...(cenaAtiva ? contarCena(cenaAtiva) : {}), cenasNaMemoria: cenas.filter((c) => c.pronta).length, cenas: cenas.length, sobDemanda, lotes }),
  definirNivel: (n) => gerente.definirNivel(n), gerente,
};
window.__info = { duracao: DUR, fps: FPS, largura: W, altura: H, cenas: sb.cenas.map((c) => [c.inicio, c.fim]) };

// ---------- modo visualização (com controles e áudio) ----------
if (!modoRender) {
  const ctrl = document.getElementById('controles');
  ctrl.hidden = false;
  const linha = document.getElementById('linha');
  const tempoEl = document.getElementById('tempo');
  const btn = document.getElementById('tocar');
  const audio = sb.audio ? new Audio(`/${projeto}/${sb.audio}`) : null;
  let tocando = false;
  let t0 = 0;
  let relogio = 0;
  let tAtual = 0;
  const mostrar = (t) => {
    tAtual = t;
    window.renderAt(t);
    linha.value = String((t / DUR) * 1000);
    tempoEl.textContent = `${t.toFixed(1)}s / ${DUR.toFixed(1)}s`;
  };
  const ir = (t) => { t0 = t; relogio = performance.now(); mostrar(t); if (audio) audio.currentTime = t; };
  btn.onclick = () => {
    tocando = !tocando;
    btn.textContent = tocando ? 'Pausar' : 'Tocar';
    if (tocando) { t0 = tAtual; relogio = performance.now(); if (audio) { audio.currentTime = t0; audio.play(); } } else if (audio) audio.pause();
  };
  linha.oninput = () => ir((linha.value / 1000) * DUR);
  const laco = () => {
    if (tocando) {
      gerente.marcarExibicao(performance.now());
      let t = t0 + (performance.now() - relogio) / 1000;
      if (t >= DUR) { t = 0; t0 = 0; relogio = performance.now(); if (audio) { audio.currentTime = 0; audio.play(); } }
      mostrar(t);
    }
    requestAnimationFrame(laco);
  };
  window.__irPara = ir;
  // botões das cenas, guia da área segura (tecla Z) e recarga automática quando o storyboard muda
  const cenasEl = document.createElement('div');
  cenasEl.id = 'cenas';
  cenasEl.innerHTML = sb.cenas.map((c, i) => `<button title="${c.inicio.toFixed(1)}s">${i + 1}</button>`).join('') + '<button id="zona" title="área segura">Z</button>';
  ctrl.appendChild(cenasEl);
  cenasEl.querySelectorAll('button').forEach((b, i) => { if (b.id !== 'zona') b.onclick = () => ir(sb.cenas[i].inicio + 0.05); });
  const zona = document.createElement('div');
  zona.id = 'area-segura';
  zona.hidden = true;
  palcoEl.appendChild(zona);
  const alternaZona = () => { zona.hidden = !zona.hidden; };
  document.getElementById('zona').onclick = alternaZona;
  addEventListener('keydown', (e) => { if (e.key === 'z' || e.key === 'Z') alternaZona(); if (e.key === ' ') btn.onclick(); });
  let assinatura = JSON.stringify(bruto);
  setInterval(async () => {
    try {
      const novo = await (await fetch(`/${projeto}/storyboard.json`, { cache: 'no-store' })).text();
      if (JSON.stringify(JSON.parse(novo)) !== assinatura) { assinatura = null; location.search = `?projeto=${projeto}&t=${tAtual.toFixed(2)}`; }
    } catch { /* arquivo sendo gravado: tenta de novo */ }
  }, 1500);
  ir(Number(q.get('t')) || 0);
  laco();
  criarPainelDesempenho(ctrl);
} else {
  window.renderAt(0);
}
gerente.definirCarregamento(performance.now() - tCarga0);
window.__pronto = true;

// painel (tecla D ou botão ⚙): perfil, ajuste automático e medições ao vivo — pensado também para toque
function criarPainelDesempenho(ctrl) {
  const b = document.createElement('button');
  b.id = 'botao-desempenho'; b.textContent = '⚙'; b.title = 'desempenho (D)';
  ctrl.appendChild(b);
  const p = document.createElement('div');
  p.id = 'painel-desempenho'; p.hidden = true;
  const opcoes = ['auto', ...PERFIS_NOMES].map((n) => `<option value="${n}"${(perfilPedido || 'alto') === n ? ' selected' : ''}>${n}</option>`).join('');
  p.innerHTML = `<label>perfil <select id="sel-perfil">${opcoes}</select></label> <label><input type="checkbox" id="chk-adapt"${gerente.adaptativo ? ' checked' : ''}> ajuste automático</label><pre id="txt-desemp"></pre>`;
  document.body.appendChild(p);
  const alterna = () => { p.hidden = !p.hidden; };
  b.onclick = alterna;
  addEventListener('keydown', (e) => { if (e.key === 'd' || e.key === 'D') alterna(); });
  p.querySelector('#sel-perfil').onchange = (e) => { const u = new URLSearchParams(location.search); u.set('perfil', e.target.value); location.search = u.toString(); };
  p.querySelector('#chk-adapt').onchange = (e) => { gerente.adaptativo = e.target.checked; if (!e.target.checked) gerente.definirNivel(0); };
  setInterval(() => {
    if (p.hidden) return;
    const r = window.__desempenho.resumo();
    p.querySelector('#txt-desemp').textContent = `perfil ${r.perfil || '(V3: qualidade ' + qualidade + ')'} · nível ${r.nivel} (${NIVEIS[r.nivel]})
FPS ${r.fps ?? '—'} (alvo ${r.alvoFps}) · quadro ${r.quadroMs} ms
desenhos ${r.chamadas} · triângulos ${r.triangulos}
objetos ${r.objetos} · personagens ${r.personagens} · vida ${r.vida} · partículas ${r.particulas}
memória ${r.memoriaMB ?? '—'} MB · geometrias ${r.geometrias} · texturas ${r.texturas}
cenas na memória ${r.cenasNaMemoria}/${r.cenas} · carregou em ${r.carregamentoMs} ms
aparelho: ${r.capacidade ? `${r.capacidade.nivel}${r.capacidade.movel ? ' · celular' : ''}${r.capacidade.software ? ' · sem placa de vídeo' : ''}` : '—'}`;
  }, 500);
}
