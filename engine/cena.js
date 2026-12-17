import { vertices74 } from './orcamento74.js';
import { desgaste } from './composicao74.js';
// Montagem e atualização das cenas: objetos, personagens, multidões, fluxos, rastros, escritas e luzes.
// Tudo é função do tempo t (render exato e repetível).

import * as THREE from 'three';
import { criarVida } from './vida.js';
import {
  makePreset, makeCharacter, pessoaAleatoria, gerarPessoa, makeScenery, SCENERY, animate, moveSpeed, setProgress, updateScenery, rollWheels, sceneryBox, PRESET_NAMES,
} from '../assets/index.js';
import { criarFluxo, MATERIAIS } from './fluxos.js';
import { prepararDeformacoesV7 } from './deformar.js';
import { prepararDidaticos, entradaSaida, adicionarContorno } from './didaticos.js';
import { prepararPorDentro } from './por_dentro.js';
import { criarEscrita } from './escritas.js';
import { fundirEstatico, fundirPersonagem, assetParado, instanciarLotes, fundivelComMoveis, fundirComPartesMoveis } from './lotes.js';
import { bocaNaFalaV4 } from './labios.js';
import { criarDetalhes } from './detalhes.js';
import { rotearCenaV7 } from './caminhos.js';
import { prepararFisica } from './fisica.js';
import { prepararObjetoV6, iluminacaoV6 } from '../assets/scenery/v4_cidade.js';
import { ligarLodV72 } from '../assets/scenery/v72_casas.js';
import { prepararAssentosV7 } from '../assets/scenery/v72_veiculos.js';
import { personagensDosAssentos } from './assentos.js';
import { ligarLodAnimal } from '../assets/scenery/v72_animais.js';
import { definirVersaoCenario } from '../assets/scenery/kit.js';
import { CLIPS as CLIPS_MAP, sampleClip } from '../assets/index.js';
import { DEG, clamp, smooth, dif, norm3, chaves, chavesVec, curva, spline, hash, semente } from './util.js';

// ---------- trajetórias (linha reta, caminho curvo, arco/pulo, curva de velocidade) ----------
function prepararMovimentos(ent) {
  let cur = ent.pos0.slice();
  ent.segs = ent.movimentos.map((m, i) => {
    const a = cur.slice();
    let b;
    let sp = null;
    if (m.caminho && m.caminho.length) {
      const pts = [a, ...m.caminho.map((p) => (p.length === 2 ? [p[0], a[1], p[1]] : p))];
      sp = spline(pts);
      b = pts[pts.length - 1].slice();
    } else {
      const para = m.para || [a[0], a[2]];
      b = para.length === 3 ? [para[0], para[1], para[2]] : [para[0], a[1], para[1]];
    }
    // V7 (engine/caminhos.js): fim tirado de dentro do móvel e/ou rota que desvia (mesmos "de"/"ate" e curva)
    const r = ent.rotasV7?.[i];
    if (r?.b) b = r.b.slice();
    const curvaPadrao = sp ? 'suave' : 'linear';
    if (r?.sp) sp = r.sp;
    const len = sp ? sp.comprimento : Math.hypot(b[0] - a[0], b[2] - a[2]);
    cur = b;
    return { m, a, b, sp, len, ease: curva(m.curva || curvaPadrao), altura: m.altura || 0 };
  });
}
// V7: refaz os trechos e os giros de quem andou (depois das rotas): vira para onde anda no começo de cada trecho,
// segue a tangente da rota durante o trecho e, se o fim foi tirado de dentro de um móvel, vira para ele ao chegar
function refazerMovimentosV7(ent) {
  prepararMovimentos(ent);
  const vira = ent.eventosYaw.filter((e) => 'alvo' in e); // viraPara (guardam o giro já calculado)
  const mov = [];
  ent.segs.forEach((s, i) => {
    if (s.sp?.rota && s.m.vira !== false) {
      const p = s.sp.pts; const k = p.length - 1;
      if (Math.hypot(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]) > 1e-4) mov.push({ t: s.m.de, yaw: Math.atan2(p[k][0] - p[k - 1][0], p[k][2] - p[k - 1][2]), rapido: true });
    } else if (!s.sp) {
      const dx = s.b[0] - s.a[0];
      const dz = s.b[2] - s.a[2];
      if (Math.hypot(dx, dz) > 0.01 && s.m.vira !== false) mov.push({ t: s.m.de, yaw: Math.atan2(dx, dz), rapido: true });
    }
    const olha = ent.rotasV7?.[i]?.olha;
    if (olha !== null && olha !== undefined && s.m.vira !== false) mov.push({ t: s.m.ate, yaw: olha });
  });
  ent.eventosYaw = [...mov, ...vira].sort((a, b) => a.t - b.t);
}
// V7: rotas de todos os personagens, na primeira atualização completa da cena (o cenário dela já está aplicado:
// o grupo "fundo:…" visível tem os móveis). Antes disso (só a câmera de outra cena olhando), vale a linha reta.
function finalizarCaminhosV7(cena) {
  const cv = cena.caminhosV7;
  cv.pendente = false;
  const fundo = cena.ctx.scene?.children.find((o) => o.visible && o.name?.startsWith('fundo:')) || null;
  cv.fundo = fundo;
  cena.sentarNoFundoV7?.(fundo); // V7.3 (engine/assentos.js): clip de sentar perto de um sofá/cadeira do cômodo
  try { cv.relatorio = rotearCenaV7(cena, { fundo, refazer: refazerMovimentosV7, trajeto }); } catch (e) { cv.erro = e.message; }
}

export function trajeto(ent, t) {
  let [x, y, z] = ent.pos0;
  let dist = 0;
  for (const s of ent.segs) {
    if (t <= s.m.de) break;
    if (t >= s.m.ate) { dist += s.len; [x, y, z] = s.b; continue; }
    const u = s.ease(clamp((t - s.m.de) / Math.max(1e-4, s.m.ate - s.m.de), 0, 1));
    if (s.sp) [x, y, z] = s.sp.em(u);
    else { x = s.a[0] + (s.b[0] - s.a[0]) * u; y = s.a[1] + (s.b[1] - s.a[1]) * u; z = s.a[2] + (s.b[2] - s.a[2]) * u; }
    y += s.altura * 4 * u * (1 - u);
    dist += s.len * u;
    break;
  }
  // V7: "anim.pos" também é lugar: etiqueta, balão, fluxo e câmera presos no objeto vão junto
  if (ent.animPos) [x, y, z] = chavesVec(ent.animPos, t, ent.def.anim.suave !== false);
  return { x, y, z, dist };
}

// ponto do mundo: [x,y,z] ou { ancora: "id", desloca: [dx,dy,dz] } (gira junto com o objeto/personagem)
export function resolverPonto(cena, p, t, out) {
  if (Array.isArray(p)) return out.set(p[0], p[1], p[2] ?? 0);
  const ent = cena.ents[p.ancora];
  const tr = trajeto(ent, t);
  const yaw = yawDe(cena, ent, t);
  const [dx, dy, dz] = p.desloca || [0, 0, 0];
  const s = ent.escala || 1;
  const c = Math.cos(yaw);
  const sn = Math.sin(yaw);
  // parte móvel do objeto (ex.: foguete subindo): o asset informa o deslocamento atual em userData.offsetAncora()
  const off = ent.obj?.userData.offsetAncora?.() || ZERO3;
  return out.set(tr.x + ((dx + off[0]) * c + (dz + off[2]) * sn) * s, tr.y + (dy + off[1]) * s, tr.z + (-(dx + off[0]) * sn + (dz + off[2]) * c) * s);
}
const ZERO3 = [0, 0, 0];

export const centro = (cena, alvo, t) => {
  if (Array.isArray(alvo)) return new THREE.Vector3(...norm3(alvo, 0));
  const ent = cena.ents[alvo];
  if (!ent) throw new Error(`Alvo "${alvo}" não existe na cena de ${cena.def.inicio}s.`);
  const p = trajeto(ent, t);
  const off = ent.obj?.userData.offsetAncora?.();
  const s = ent.escala || 1;
  return new THREE.Vector3(p.x + (off ? off[0] * s : 0), p.y + (ent.baseY || 0) + ent.tamanho[1] * 0.5 + (off ? off[1] * s : 0), p.z + (off ? off[2] * s : 0));
};

export function yawDe(cena, ent, t) {
  // dentro de um caminho curvo: segue a tangente
  for (const s of ent.segs) {
    if (s.sp && t > s.m.de && t < s.m.ate && s.m.vira !== false) {
      const a = trajeto(ent, t - 0.04);
      const b = trajeto(ent, t + 0.04);
      if (Math.hypot(b.x - a.x, b.z - a.z) > 1e-4) {
        const y = Math.atan2(b.x - a.x, b.z - a.z);
        // V7: rota que desvia começa a virar de onde estava olhando (sem estalo no primeiro passo)
        if (s.sp.rota && t - s.m.de < 0.3) { const y0 = yawDe(cena, ent, s.m.de - 1e-3); return y0 + dif(y - y0) * smooth((t - s.m.de) / 0.3); }
        return y;
      }
    }
  }
  let prev = ent.yaw0;
  let cur = ent.yaw0;
  let tc = -Infinity;
  let rapido = false;
  for (const e of ent.eventosYaw) {
    if (e.t > t) break;
    if (e.yaw === undefined) {
      const p = trajeto(ent, e.t);
      let alvo;
      if (e.alvo === 'camera') alvo = cena.ctx.cameraEm(cena, e.t).pos;
      else if (typeof e.alvo === 'number') e.yaw = e.alvo * DEG;
      else alvo = centro(cena, e.alvo, e.t);
      if (alvo) e.yaw = Math.atan2(alvo.x - p.x, alvo.z - p.z);
    }
    prev = cur;
    cur = e.yaw;
    tc = e.t;
    rapido = !!e.rapido;
  }
  const k = smooth(clamp((t - tc) / (rapido ? 0.2 : 0.4), 0, 1));
  return prev + dif(cur - prev) * k;
}

// ---------- boca sincronizada com a fala (formas de vogal) ----------
const VOGAL = { a: [1, 1.15], á: [1, 1.15], â: [0.9, 1.1], ã: [0.85, 1.1], e: [0.7, 1.3], é: [0.8, 1.3], ê: [0.7, 1.25], i: [0.45, 1.4], í: [0.5, 1.4], o: [0.85, 0.75], ó: [0.9, 0.75], ô: [0.8, 0.72], õ: [0.8, 0.72], u: [0.6, 0.6], ú: [0.6, 0.6] };
export function bocaNaFala(palavras, t) {
  let lo = 0;
  let hi = palavras.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const w = palavras[mid];
    if (t < w.inicio) hi = mid - 1;
    else if (t >= w.fim) lo = mid + 1;
    else {
      const letras = w.palavra.toLowerCase().replace(/[^\p{L}]/gu, '');
      const vogais = [...letras].filter((c) => VOGAL[c]);
      const silabas = Math.max(1, vogais.length || Math.round(letras.length / 3));
      const k = (t - w.inicio) / Math.max(0.05, w.fim - w.inicio);
      const v = VOGAL[vogais[Math.min(vogais.length - 1, Math.floor(k * silabas))]] || [0.8, 1];
      const abre = Math.abs(Math.sin(Math.PI * silabas * k));
      return { abre: 0.18 + 0.66 * abre * v[0], largura: v[1] };
    }
  }
  return { abre: 0.03, largura: 1 };
}

// ---------- V4: transições naturais ----------
// A duração da mistura entre dois clips seguidos cresce com a diferença entre as poses (sentar→correr leva mais que
// andar→andar rápido) e, ao sair de uma pose sentada para uma de pé, entra um "levantar" automático.
const SENTADO = (n) => CLIPS_MAP[n]?.grounded === false && CLIPS_MAP[n]?.params?.seatHeight;
function distanciaPoses(a, b) {
  let d = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === 'face' || k === 'hipsPos') continue;
    const x = a[k] || [0, 0, 0]; const y = b[k] || [0, 0, 0];
    d += Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]);
  }
  const ha = a.hipsPos?.[1] ?? 0; const hb = b.hipsPos?.[1] ?? 0;
  return d + Math.abs(ha - hb) * 400;
}
function suavizarTransicoes(camadas) {
  for (const camada of camadas) {
    for (let i = 1; i < camada.length; i++) {
      const a = camada[i - 1]; const b = camada[i];
      if (a.end === undefined || b.start > a.end + 1e-3 || !CLIPS_MAP[a.clip] || !CLIPS_MAP[b.clip]) continue;
      if (SENTADO(a.clip) && !SENTADO(b.clip) && CLIPS_MAP[b.clip].grounded !== false && !['stand_up', 'sit_down'].includes(b.clip) && (b.end ?? Infinity) - b.start > 1.6) {
        camada.splice(i, 0, { clip: 'stand_up', start: b.start, end: b.start + 0.9, params: { seatHeight: a.params?.seatHeight ?? 0.34 }, fade: 0.15 });
        b.start += 0.9; i++;
        continue;
      }
      if (b.fade !== undefined) continue;
      try {
        const pa = sampleClip(a.clip, (a.end - a.start) * (a.speed ?? 1), a.params || {});
        const pb = sampleClip(b.clip, 0, b.params || {});
        b.fade = Math.min(0.75, Math.max(0.25, 0.25 + distanciaPoses(pa, pb) / 900));
      } catch { /* clip com parâmetro estranho: fica a transição padrão */ }
    }
  }
}

// ---------- multidão: N pessoas variadas (paradas, andando ou comemorando) ----------
const PRESETS_MULTIDAO = ['homem', 'mulher', 'velhinho', 'velhinha', 'crianca', 'menina', 'construtor', 'engenheira', 'motorista'];
function criarMultidao(grp, d, ctx = {}) {
  const rnd = semente(d.semente ?? 7);
  const n = Math.min(60, d.n ?? 16);
  const area = d.area || [-6, -6, 6, 6];
  const presets = (d.presets || PRESETS_MULTIDAO).filter((p) => PRESET_NAMES.includes(p));
  const cores = ['#e57373', '#64b5f6', '#81c784', '#ffd54f', '#ba68c8', '#4db6ac', '#ff8a65', '#90a4ae', '#f06292', '#aed581'];
  const pessoas = [];
  for (let i = 0; i < n; i++) {
    const ch = makePreset(presets[i % presets.length], { top: { color: cores[Math.floor(rnd() * cores.length)] } });
    const x = area[0] + rnd() * (area[2] - area[0]);
    const z = area[1] + rnd() * (area[3] - area[1]);
    ch.root.position.set(x, 0, z);
    ch.root.rotation.y = d.olhaPara === 'camera' ? 0 : (d.giro ?? 0) * DEG + (rnd() - 0.5) * 0.8;
    if (ctx.lotes && !ctx.visual?.toon && !ctx.visual?.contorno) fundirPersonagem(ch);
    grp.add(ch.root);
    pessoas.push({ ch, x, z, fase: rnd() * 10, vel: 0.8 + rnd() * 0.5 });
  }
  const acao = d.acao || 'idle';
  return (t) => {
    for (const p of pessoas) {
      let clip = acao;
      if (acao === 'walk' || acao === 'run') {
        const dir = (d.giro ?? 0) * DEG;
        const L = (area[3] - area[1]) || 10;
        const s = ((t * p.vel * (acao === 'run' ? 2.6 : 0.95) + p.fase) % L) - L / 2;
        p.ch.root.position.set(p.x + Math.sin(dir) * s, 0, p.z + Math.cos(dir) * s);
        p.ch.root.rotation.y = dir;
      }
      if (acao === 'mix') clip = ['idle', 'talk', 'cheer', 'wave', 'look_around'][Math.floor(p.fase) % 5];
      animate(p.ch, [[{ clip, start: -p.fase, speed: p.vel }]], t);
    }
  };
}

// ---------- visual "toon": sombreado em faixas (desenho animado) ----------
let gradienteToon = null;
const cacheToon = new Map();
function aplicarToon(raiz) {
  if (!gradienteToon) {
    gradienteToon = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
    gradienteToon.minFilter = gradienteToon.magFilter = THREE.NearestFilter;
    gradienteToon.needsUpdate = true;
  }
  raiz.traverse((m) => {
    if (!m.isMesh || m.userData.ehContorno || !m.material?.isMeshStandardMaterial) return;
    let t = cacheToon.get(m.material.uuid);
    if (!t) {
      const o = m.material;
      t = new THREE.MeshToonMaterial({ color: o.color, map: o.map, gradientMap: gradienteToon, transparent: o.transparent, opacity: o.opacity, side: o.side, emissive: o.emissive, emissiveIntensity: o.emissiveIntensity, depthWrite: o.depthWrite });
      cacheToon.set(o.uuid, t);
    }
    m.material = t;
  });
}

// recursos didáticos que mexem nas peças/materiais do objeto (aí ele não pode ser fundido em lote)
const MEXE_NAS_PECAS = ['montagem', 'explodir', 'corte', 'cor', 'matiz', 'brilho', 'piscar', 'contorno', 'raiox', 'rosto', 'murchar'];
// V5: objetos com partes nomeadas (rótulos, camadas, ciclo) e opacidade animada também não
// V7.1 (moveis = true): asset animado que diz o que se mexe (userData.mexem) funde o resto (lotes.js)
const podeFundir = (o, obj, ctx, moveis = false) => ctx.lotes && !(ctx.versao >= 7 && (o.deformar || o.rachadura || o.marca)) && !ctx.visual?.toon && !ctx.visual?.contorno && !(o.opacidade !== undefined && ((ctx.versao >= 5 && Array.isArray(o.opacidade)) || o.opacidade < 1)) && !obj.userData.partes
  && !MEXE_NAS_PECAS.some((k) => o[k] !== undefined && o[k] !== false) && !(o.etapa !== undefined && !obj.userData.setProgress)
  && (moveis ? fundivelComMoveis(obj, { anda: (o.movimentos || []).length > 0 }) : assetParado(obj, { usaEtapa: o.etapa !== undefined, anda: (o.movimentos || []).length > 0 }));

// V7: perfil econômico deixa a arquibancada leve (metade dos torcedores e da taxa de atualização da torcida)
export function paramsDoPerfil(o, ctx) {
  const p = { ...(o.params || {}) };
  if (ctx.versao>=7 && /^celular(?:_|$)/.test(o.asset) && p.leve===undefined && ctx.perfil?.nome==='economico') p.leve=true;
  if (ctx.versao >= 7 && o.asset === 'arquibancada' && ctx.perfil?.nome === 'economico') {
    p.torcedores = Math.round((p.torcedores ?? 1500) * 0.5);
    p.hz = Math.max(2, Math.round((p.hz ?? 10) / 2));
  }
  return p;
}

// ---------- construção ----------
export function construirCena(def, ctx) {
  const grp = new THREE.Group();
  grp.visible = false;
  ctx.scene.add(grp);
  const ents = {};
  const cena = { def, grp, ents, ctx, textos: [], extras: [] };
  definirVersaoCenario(ctx.versao); // V7.2: ids de veículo montam o modelo com interior (v72_veiculos.js)

  const novaEnt = (id, tipo, holder, d, tamanho, extra = {}) => {
    if (!id) throw new Error(`Toda entidade precisa de "id" (cena ${def.inicio}s).`);
    if (ents[id]) throw new Error(`id repetido na cena de ${def.inicio}s: "${id}".`);
    const pos0 = norm3(d.pos || [0, 0], 0);
    const ent = {
      id, tipo, holder, def: d, pos0, yaw0: (d.giro || 0) * DEG, tamanho,
      animPos: ctx.versao >= 7 ? d.anim?.pos : null,
      movimentos: (d.movimentos || []).slice().sort((a, b) => a.de - b.de),
      eventosYaw: [], ...extra,
    };
    prepararMovimentos(ent);
    for (const s of ent.segs) {
      if (s.sp) continue;
      const dx = s.b[0] - s.a[0];
      const dz = s.b[2] - s.a[2];
      if (Math.hypot(dx, dz) > 0.01 && s.m.vira !== false) ent.eventosYaw.push({ t: s.m.de, yaw: Math.atan2(dx, dz), rapido: true });
    }
    for (const v of d.viraPara || []) ent.eventosYaw.push({ t: v.em, alvo: v.alvo });
    ent.eventosYaw.sort((a, b) => a.t - b.t);
    ents[id] = ent;
    return ent;
  };

  for (const o of def.objetos || []) {
    // V7: objeto da biblioteca que se monta ou explode peça a peça fica com uma malha por peça (sem fundir por material)
    const separar = (o.montagem || o.explodir || o.etapa) && SCENERY[o.asset]?.objetoNovo ? { pecasSeparadas: true } : {};
    const obj = makeScenery(o.asset, { ...(o.variante ? { variant: o.variante } : {}), ...paramsDoPerfil(o, ctx), ...separar, ...(ctx.versao >= 7 && SCENERY[o.asset]?.v72 ? { v72: true } : {}) });
    if (ctx.versao >= 7) desgaste(obj,o);
    if (ctx.versao >= 6) prepararObjetoV6(obj, ctx); // V6: vidro com céu e marcas dos cones de luz (antes de fundir)
    if (podeFundir(o, obj, ctx)) fundirEstatico(obj, { chave: `${o.asset}|${o.variante || ''}|${JSON.stringify(o.params || {})}` });
    else if (ctx.versao >= 7 && podeFundir(o, obj, ctx, true)) fundirComPartesMoveis(obj, { chave: `${o.asset}|${o.variante || ''}|${JSON.stringify(o.params || {})}` });
    if (o.opacidade !== undefined && o.opacidade < 1) {
      obj.traverse((m) => {
        if (!m.isMesh || m.userData.opacidadePropria) return; // V7: água dentro do cano guarda a opacidade dela
        m.material = m.material.clone();
        m.material.transparent = true;
        m.material.opacity = o.opacidade;
        m.material.depthWrite = false;
        m.castShadow = false;
      });
    }
    if (ctx.visual?.toon && !o.opacidade) aplicarToon(obj);
    if (ctx.visual?.contorno && !o.contorno) adicionarContorno(obj, '#1d1d1d', 0.025);
    const holder = new THREE.Group();
    holder.add(obj);
    grp.add(holder);
    if (ctx.versao >= 7 && obj.userData.lodInterior) ligarLodV72(cena, obj); // V7.2: interior da casa só de perto
    if (ctx.versao >= 7 && obj.userData.lodAnimal) ligarLodAnimal(cena, obj); // V7.2: animal longe da câmera usa a malha leve
    const s = o.escala || 1;
    holder.scale.setScalar(s);
    const caixa = sceneryBox(obj);
    const size = caixa.getSize(new THREE.Vector3()).multiplyScalar(s);
    const ent = novaEnt(o.id, 'objeto', holder, o, [size.x, size.y, size.z], { obj, escala: s, baseY: Math.max(0, caixa.min.y * s), centro: caixa.getCenter(new THREE.Vector3()).multiplyScalar(s) });
    ent.didatico = prepararDidaticos(ent);
    ent.porDentro = prepararPorDentro(ent, ctx.versao);
    if (ctx.versao >= 7) ent.deformarV7 = prepararDeformacoesV7(ent, o, o.deformar ? vertices74(def.fim-def.inicio,ctx.fps||30,def.objetos.filter(a=>a.deformar).length) : undefined); // V7: torcer, esticar, quebrar, rachadura PNG
  }

  // V7.3: ônibus com "cobrador"/"motorista": true trazem a pessoa sentada (engine/assentos.js)
  for (const c of ctx.versao >= 7 ? [...(def.personagens || []), ...personagensDosAssentos(def)] : def.personagens || []) {
    // "pessoa": gente comum variada (idade, gênero e profissão opcionais), sempre igual para a mesma semente
    const sem = c.semente ?? [...String(c.id || 'p')].reduce((h, x) => (h * 31 + x.charCodeAt(0)) % 99991, 7);
    // "pessoa": gente comum. V4 → gerarPessoa (idade, gênero, profissão, contexto, estilo); antes → pessoaAleatoria (igual à V3)
    const opcoes = ctx.versao>=7 ? { itensLeves:ctx.perfil?.nome==='economico', ...c.overrides, v74:true,
      aparelho:{ luz: (def.ambiente?.horario === 'noite'), ...c.overrides?.aparelho } } : c.overrides || {};
    const ch = c.preset === 'pessoa'
      ? makeCharacter({ ...(ctx.versao >= 4 && !PRESET_NAMES.includes(c.profissao)
        ? gerarPessoa(sem, { idade: c.idade, genero: c.genero, profissao: c.profissao, contexto: c.contexto, estilo: c.estilo })
        : pessoaAleatoria(sem, { idade: c.idade, genero: c.genero, profissao: c.profissao })), ...opcoes, name: c.id })
      : makePreset(c.preset, opcoes);
    if (ctx.visual?.toon) aplicarToon(ch.root);
    if (ctx.visual?.contorno) adicionarContorno(ch.root, '#1d1d1d', 0.012);
    else if (ctx.lotes && !ctx.visual?.toon) fundirPersonagem(ch);
    grp.add(ch.root);
    const s = ch.heightScale;
    const ent = novaEnt(c.id, 'personagem', ch.root, c, [0.9 * s, 1.72 * s, 0.9 * s], { ch, escala: s });
    const camadas = [];
    const add = (i, seg) => { (camadas[i] ||= []).push(seg); };
    for (const sg of ent.segs) {
      const m = sg.m;
      const clip = m.clip || 'walk';
      let speed = 1;
      try {
        const real = sg.len / Math.max(0.01, m.ate - m.de);
        speed = clamp((real / moveSpeed(ch, clip)) * (m.velocidade || 1), 0.3, 2.6);
      } catch { speed = 1; }
      // V6: a fase do passo sai da distância andada e o pé de apoio fica cravado no chão (animator.js: pesNoChao)
      const passo = ctx.versao >= 6 && sg.len > 0.05 && CLIPS_MAP[clip]?.metersPerSecond
        ? { dist: (t) => trajeto(ent, t).dist, mps: moveSpeed(ch, clip) / (m.velocidade || 1), raiz: (t, h) => poseBase(cena, ent, t, h) } : null;
      if (sg.len > 0.05 || m.clip) add(0, { clip, start: m.de, end: m.ate, speed, fade: 0.2, ...(passo && { passo }) });
    }
    for (const a of c.acoes || []) {
      // V4: "emocao" (postura do corpo + rosto). Sozinha vira a ação; junto com um clip, entra numa camada por cima.
      if (a.emocao && !a.clip) { add(a.camada || 0, { clip: 'emocao', start: a.de, end: a.ate, params: { emocao: a.emocao, intensidade: a.intensidade ?? 1, parcial: ctx.versao >= 4 }, expression: a.expressao, mask: a.mascara, fade: a.suavizacao }); continue; }
      add(a.camada || 0, {
        clip: a.clip, start: a.de, end: a.ate, speed: a.velocidade, params: { ...(a.params || {}), ...(ctx.versao >= 4 && a.fala ? { lipsyncV4: true } : {}) },
        expression: a.expressao, mask: a.mascara, fade: a.suavizacao, fala: !!a.fala,
      });
      if (a.emocao) add((a.camada || 0) + 2, { clip: 'emocao', start: a.de, end: a.ate, params: { emocao: a.emocao, intensidade: a.intensidade ?? 0.8, parcial: ctx.versao >= 4 }, mask: CLIPS_MAP[a.clip]?.locomocao || ['walk', 'run', 'carry', 'push'].includes(a.clip) ? ['head', 'face', 'chest'] : ['head', 'face', 'torso'], fade: a.suavizacao });
    }
    ent.camadas = [];
    for (let i = 0; i < camadas.length; i++) ent.camadas.push((camadas[i] || []).sort((a, b) => a.start - b.start));
    if (ctx.versao >= 4) suavizarTransicoes(ent.camadas);
  }
  // física (V5): a cena inteira assada de uma vez, todos os corpos juntos (para colidirem). Fica depois dos
  // personagens porque a pose em "de" pode virar para um deles (viraPara). Sem "fisica" nos objetos, não cria nada.
  // V6: a física entre cenas monta a cena anterior só até aqui (ctx.soFisica) para saber onde cada objeto parou.
  if (ctx.versao >= 7) cena.assentos = prepararAssentosV7(cena, { resolverPonto, yawDe, trajeto, refazer: refazerMovimentosV7 }); // V7.3: sentar em qualquer lugar (engine/assentos.js)
  prepararFisica(cena, poseBase, construirCena);
  if (ctx.soFisica) return cena;
  // V7 (engine/caminhos.js): quem anda desvia de móveis, objetos e dos outros; calculado na 1ª atualização completa
  if (ctx.versao >= 7 && Object.values(ents).some((e) => e.tipo === 'personagem')) {
    const pers = Object.values(ents).filter((e) => e.tipo === 'personagem');
    cena.caminhosV7 = { pendente: true, trajeto };
    // posição e velocidade de cada personagem em t (a vida do fundo abre caminho para eles)
    cena.personagensEmV7 = (t) => pers.map((e) => {
      const p = trajeto(e, t); const a = trajeto(e, t - 0.05); const b = trajeto(e, t + 0.05);
      return { x: p.x, z: p.z, vx: (b.x - a.x) / 0.1, vz: (b.z - a.z) / 0.1, raio: 0.24 * (e.escala || 1) };
    });
  }

  // "icado": cabo do guindaste em cima do objeto enquanto ele desce ou sobe (some quando pousa)
  for (const ent of Object.values(ents)) {
    const d = ent.def;
    if (ent.tipo !== 'objeto' || (d.entrada !== 'icado' && d.saida !== 'icado')) continue;
    const cabo = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 60, 6), new THREE.MeshStandardMaterial({ color: '#263238', roughness: 0.8 }));
    cabo.visible = false;
    grp.add(cabo);
    cena.extras.push((t) => {
      const es = entradaSaida(d, t, ent.tamanho[1]);
      cabo.visible = es.vis && es.dy > 0.05;
      cabo.position.copy(ent.holder.position);
      cabo.position.y += ent.tamanho[1] * 0.95 + 30;
    });
  }
  for (const m of def.multidoes || []) cena.extras.push(criarMultidao(grp, m, ctx));
  // vida ambiente (V3): pessoas, carros e animais de fundo pelos caminhos do cenário
  // detalhamento automático (V4): objetos secundários, vegetação rasteira e luz ambiente, fora do caminho da câmera
  if (ctx.versao >= 4 && def.detalhe) cena.extras.push(criarDetalhes(cena, ctx, Number(def.detalhe)));
  if (def.vida) cena.extras.push(criarVida(cena, ctx, ctx.perfil && ctx.perfil.vida !== 1 ? { ...def.vida, populacao: (def.vida.populacao ?? 0.6) * ctx.perfil.vida } : def.vida));

  // segurar objetos: { objeto, de, ate, mao } dentro do personagem ("segura")
  cena.segurados = [];
  for (const c of def.personagens || []) {
    for (const sg of [].concat(c.segura || [])) {
      if (!ents[sg.objeto]) throw new Error(`"${c.id}" segura "${sg.objeto}", que não existe na cena.`);
      cena.segurados.push({ quem: ents[c.id], obj: ents[sg.objeto], de: sg.de ?? def.inicio, ate: sg.ate ?? Infinity, mao: sg.mao || 'R', desloca: sg.desloca || [0, -0.08, 0.12] });
    }
  }

  const checaPonto = (p, rot) => {
    if (p && !Array.isArray(p) && !ents[p.ancora]) throw new Error(`Fluxo: ${rot} com ancora "${p.ancora}" que não existe na cena.`);
  };
  cena.fluxos = (def.fluxos || []).map((f0) => {
    let f = f0;
    if (!f.origem && !f.caminho && !f.area && !['chuva', 'folhas', 'petalas', 'confete', 'dinheiro'].includes(f.material)) throw new Error('Fluxo sem "origem" (ou "caminho"/"area").');
    if (!f.origem) f = { ...f, origem: [0, 0, 0] };
    checaPonto(f.origem, 'origem');
    checaPonto(f.destino, 'destino');
    const fator = ctx.perfil?.particulas ?? 1;
    const fl = criarFluxo({ ...f, de: f.de ?? def.inicio, ate: f.ate ?? def.fim, ...(fator !== 1 ? { taxa: Math.max(1, (f.taxa ?? MATERIAIS[f.material]?.taxa ?? 40) * fator) } : {}) }, (p, t, out) => resolverPonto(cena, p, t, out));
    grp.add(fl.mesh);
    return fl;
  });
  cena.rastros = (def.rastros || []).map((r) => {
    const ent = ents[r.seguir];
    if (!ent) throw new Error(`Rastro seguindo "${r.seguir}" que não existe na cena.`);
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: r.cor || '#26262a', roughness: r.brilho ? 0.35 : 0.92, flatShading: true }));
    m.receiveShadow = true;
    m.visible = false;
    grp.add(m);
    return { r, ent, m };
  });
  cena.escritas = (def.escritas || []).map((e) => {
    if (e.ancora && !ents[e.ancora]) throw new Error(`Escrita com ancora "${e.ancora}" que não existe na cena.`);
    const es = criarEscrita(e, def);
    grp.add(es.mesh);
    return es;
  });
  cena.luzes = (def.luzes || []).map((l) => {
    const cor = l.cor || '#fff1c4';
    const luz = l.tipo === 'holofote' ? new THREE.SpotLight(cor, 0, l.alcance ?? 30, (l.abertura ?? 30) * DEG, 0.5, 1.2) : new THREE.PointLight(cor, 0, l.alcance ?? 18, 1.4);
    grp.add(luz);
    if (luz.target) grp.add(luz.target);
    let bulbo = null;
    if (l.bulbo !== false && l.tipo !== 'holofote') {
      bulbo = new THREE.Mesh(new THREE.SphereGeometry(l.raio ?? 0.12, 10, 8), new THREE.MeshBasicMaterial({ color: cor }));
      grp.add(bulbo);
    }
    return { l, luz, bulbo };
  });
  // V5: a mesma peça fundida em vários objetos (casas iguais) vira uma malha instanciada por peça: bem menos desenhos
  if (ctx.versao >= 6) cena.luzV6 = iluminacaoV6(cena, ctx);
  cena.instancias = ctx.lotes ? instanciarLotes(grp, Object.values(ents).filter((e) => e.tipo === 'objeto').map((e) => e.holder)) : [];
  return cena;
}

const P = new THREE.Vector3();
const Q = new THREE.Vector3();

// pose do storyboard em t (trajeto, giro e anim) gravada em h: função pura de t. A física parte dela em "de"
// e a usa nos obstáculos, sem depender do estado atual do holder (a cena é montada mais de uma vez).
export function poseBase(cena, ent, t, h) {
  const p = trajeto(ent, t);
  h.position.set(p.x, p.y, p.z);
  const yaw = yawDe(cena, ent, t);
  h.rotation.set(0, yaw, 0);
  let esc = 1;
  const an = ent.def.anim;
  if (an) {
    if (an.pos) { const v = chavesVec(an.pos, t, an.suave !== false); h.position.set(v[0], v[1], v[2]); }
    const eixo = an.eixo || 'y';
    let ang = 0;
    if (an.giro) ang += chaves(an.giro, t) * DEG;
    if (an.gira) ang += an.gira * t * DEG;
    if (ang) h.rotation[eixo] += ang;
    if (an.escala) esc *= chaves(an.escala, t);
    if (an.pulsa) esc *= 1 + an.pulsa * Math.sin(t * 6);
    if (an.oscila) {
      const o = an.oscila;
      h.position[o.eixo || 'y'] += Math.sin(t * (o.freq ?? 1) * Math.PI * 2) * (o.amp ?? 0.2);
    }
    if (an.balanca) h.rotation.z += Math.sin(t * (an.balanca.freq ?? 1) * Math.PI * 2) * (an.balanca.amp ?? 8) * DEG;
  }
  return { p, yaw, esc };
}

// ---------- atualização (t = tempo do vídeo, já remapeado se houver câmera lenta) ----------
// soObjetos: só posiciona os objetos (o que o desvio de parede da câmera usa), sem personagens, textos nem vida
export function atualizarCena(cena, t, palavras, soObjetos = false) {
  if (!soObjetos && cena.caminhosV7?.pendente) finalizarCaminhosV7(cena);
  for (const ent of Object.values(cena.ents)) {
    if (soObjetos && ent.tipo !== 'objeto') continue;
    const { p, yaw, esc } = poseBase(cena, ent, t, ent.holder);
    ent.yawBase = yaw;
    const d = ent.def;
    let escAnim = esc;
    if (d.crescer) escAnim *= Math.max(0.0001, chaves(d.crescer, t, true));
    if (ent.tipo === 'objeto') {
      // vento: árvores e plantas balançam
      if (cena.ctx.vento && /arvore|palmeira|arbusto|girassol|flor|plantacao|horta|pinheiro/.test(d.asset)) ent.holder.rotation.z += Math.sin(t * 1.9 + p.x * 0.7) * 0.05 + 0.03;
      if (cena.ctx.versao>=7 && typeof d.etapa==='number' && ent.obj.userData.setProgress)
        setProgress(ent.obj,clamp(d.etapa,0,1));
      else if (d.etapa && ent.obj.userData.setProgress) setProgress(ent.obj, clamp(chaves(d.etapa, t), 0, 1));
      updateScenery(ent.obj, ent.obj.userData.tela ? t - cena.def.inicio : t);
      rollWheels(ent.obj, p.dist);
      if (ent.fisica) ent.fisica(t);
      const es = entradaSaida(d, t, ent.tamanho[1]);
      ent.holder.visible = es.vis && !(t >= ent.quebraEm); // V6: quebrou → só os pedaços aparecem
      ent.holder.position.y += es.dy;
      ent.holder.rotation.y += es.giro;
      ent.holder.scale.setScalar(Math.max(0.0001, ent.escala * es.esc * escAnim));
      if (ent.didatico) ent.didatico(t);
      if (ent.porDentro) ent.porDentro(t);
      if (ent.deformarV7) ent.deformarV7(t);
    } else {
      for (const camada of ent.camadas) {
        for (const seg of camada) {
          if (!seg.fala) continue;
          const b = (cena.ctx.versao >= 4 ? bocaNaFalaV4 : bocaNaFala)(palavras, t);
          seg.params.mouthOpen = b.abre;
          seg.params.mouthWide = b.largura;
        }
      }
      animate(ent.ch, ent.camadas, t);
      for (const item of ent.ch.itens74) {
        item.userData.update?.(t-cena.def.inicio);
        if (!item.userData.puxar && !item.userData.exibir) continue;
        // No referencial do personagem, neutralizar o giro do pulso e ajustar a alça à mão.
        const mao=item.parent, local=new THREE.Matrix4();
        mao.updateWorldMatrix(true,false);
        local.copy(ent.holder.matrixWorld).invert().multiply(mao.matrixWorld);
        item.quaternion.setFromRotationMatrix(new THREE.Matrix4().extractRotation(local)).invert();
        // Centro da palma definido em makeCharacter. Na pose de apresentação,
        // o visor permanece voltado para a frente do corpo mesmo se o punho vira.
        if (item.userData.exibir) {
          item.position.set(0,.014,.061).applyQuaternion(item.quaternion);
          item.position.y-=.035;
          continue;
        }
        const altura=local.elements[13]-.035*local.elements[5];
        item.userData.ajustarAlca(altura);
        item.position.set(0,-altura,.074).applyQuaternion(item.quaternion);
        item.position.y-=.035;
        rollWheels(item,p.dist);
      }
      // V7: "aparece"/"some" (com "entrada"/"saida") também valem para personagem; antes eram ignorados em silêncio
      const es = cena.ctx.versao >= 7 && (d.aparece !== undefined || d.some !== undefined) ? entradaSaida(d, t, ent.tamanho[1]) : null;
      if (es) { ent.holder.visible = es.vis; ent.holder.position.y += es.dy; ent.holder.rotation.y += es.giro; }
      if (d.crescer || es) ent.holder.scale.setScalar(Math.max(0.0001, escAnim * (es ? es.esc : 1)));
      // olhaPara: cabeça segue um alvo sem girar o corpo
      if (d.olhaPara) {
        const ev = [].concat(d.olhaPara).filter((o) => o.em <= t && (o.ate ?? Infinity) > t).pop();
        if (ev) {
          const alvo = ev.alvo === 'camera' ? cena.ctx.cameraEm(cena, t).pos : centro(cena, ev.alvo, t);
          const yaw = Math.atan2(alvo.x - p.x, alvo.z - p.z) - ent.holder.rotation.y;
          const k = smooth(clamp((t - ev.em) / 0.35, 0, 1));
          ent.ch.joints.head.rotation.y += clamp(dif(yaw), -1.2, 1.2) * k;
        }
      }
    }
  }
  if (soObjetos) return;
  cena.assentos?.(t);
  // objetos segurados na mão
  for (const s of cena.segurados) {
    if (t < s.de || t >= s.ate) continue;
    const mao = s.quem.ch.joints[`hand${s.mao}`];
    s.quem.holder.updateMatrixWorld(true);
    mao.getWorldPosition(P);
    Q.set(...s.desloca).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.quem.holder.rotation.y);
    s.obj.holder.position.copy(P).add(Q);
    s.obj.holder.position.y -= s.obj.tamanho[1] * 0.5;
    s.obj.holder.rotation.y = s.quem.holder.rotation.y;
  }
  for (const f of cena.extras) f(t);
  for (const f of cena.fluxos) f.atualizar(t);
  for (const { r, ent, m } of cena.rastros) {
    const t0 = r.de ?? cena.def.inicio;
    if (t < t0) { m.visible = false; continue; }
    const a = trajeto(ent, t0);
    const b = trajeto(ent, Math.min(t, r.ate ?? cena.def.fim));
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const L0 = Math.hypot(dx, dz);
    const len = L0 - (r.recuo || 0);
    if (L0 < 0.05 || len < 0.05) { m.visible = false; continue; }
    const ux = dx / L0;
    const uz = dz / L0;
    const lat = r.lateral || 0;
    const alt = r.altura ?? 0.07;
    m.visible = true;
    m.position.set(a.x + (ux * len) / 2 - uz * lat, (r.base ?? 0) + alt / 2, a.z + (uz * len) / 2 + ux * lat);
    m.scale.set(r.largura ?? 3, alt, len);
    m.rotation.y = Math.atan2(ux, uz);
  }
  for (const es of cena.escritas) es.atualizar(t, cena);
  for (const { l, luz, bulbo } of cena.luzes) {
    const on = (t >= (l.de ?? -Infinity) && t < (l.ate ?? Infinity));
    let I = on ? (Array.isArray(l.intensidade) ? chaves(l.intensidade, t, true) : (l.intensidade ?? 3)) : 0;
    if (l.pisca) I *= 0.55 + 0.45 * Math.sin(t * Math.PI * 2 * l.pisca);
    luz.intensity = I * (l.tipo === 'holofote' ? 30 : 4);
    const pt = l.ancora ? resolverPonto(cena, { ancora: l.ancora, desloca: l.desloca || [0, 2, 0] }, t, P) : P.set(...norm3(l.pos || [0, 3, 0], 3));
    luz.position.copy(pt);
    if (luz.target) {
      const alvo = l.alvo ? centro(cena, l.alvo, t) : new THREE.Vector3(pt.x, 0, pt.z);
      luz.target.position.copy(alvo);
    }
    if (bulbo) { bulbo.position.copy(pt); bulbo.visible = I > 0.05; }
  }
  cena.luzV6?.(t);
}

// rastros de pulsos — usado por efeitos (aceita entrada/saída)
export { hash };
