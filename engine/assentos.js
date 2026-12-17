// V7.3 — LUGARES PARA SENTAR (uma convenção só para a engine inteira). Só "versao" ≥ 7; V1–V6 iguais.
//
// ============================== CONVENÇÃO (leia antes de criar um objeto em que dá para sentar) ==============================
//   obj.userData.assentos = [{
//     nome: 'lugar1',        // único no objeto; o storyboard pede {"objeto": "<id>", "nome": "lugar1"} (ou "n": 0)
//     pos: [x, y, z],        // ponto da SUPERFÍCIE do assento onde apoia o quadril (meio da bacia), no espaço LOCAL do
//                            // objeto (frente do objeto +Z, base em y = 0, antes da escala do storyboard)
//     giro: 0,               // graus em torno de y: para onde a pessoa sentada olha (0 = +Z do objeto, 90 = +X).
//                            // Também vale frente: [x, z] (direção) no lugar de giro.
//     pes: 0,                // y (local) do chão ou apoio onde ficam os pés (piso do ônibus, apoio da banqueta). OBRIGATÓRIO
//                            // no formato novo: é ele que separa do formato antigo (abaixo)
//     tipo: 'cadeira',       // cadeira | poltrona | sofa | banco | banqueta | pufe | banco_carro | vaso | cama | arquibancada |
//                            // selim | rede | reclinada | chao
//     // opcionais:
//     altura: 0.45,          // pos[1] - pes (informativo; a engine recalcula)
//     borda: 0.2,            // metros do quadril até a borda da frente do assento (a coxa não pode afundar ali); medido
//                            // sozinho pela geometria se faltar
//     joelho: 0.3,           // metros à frente do quadril onde ficam os pés (pouco espaço: banco de ônibus, carro)
//     motorista: true,       // mãos no volante ("sit" com arms 'wheel')
//     bracos: 'table',       // 'lap' | 'wheel' | 'table' (braços na mesa)
//     pernas: 'abertas', inclina: 0.4, // moto, bicicleta (montado)
//     mexe: 0,               // o lugar acompanha obj.userData.mexem[0] (cadeira de balanço, balanço)
//   }, ...]                  // móvel de vários lugares (sofá, mesa com cadeiras, banco de ônibus): UMA entrada por lugar
//   Formato antigo (veículos da V7.2): sem "pes", pos = chão debaixo do quadril e altura = almofada acima dele. Continua valendo.
//   Quem não declara: assentosDe(obj) mede sozinho pela geometria (tabela REGRAS por asset + detecção genérica: superfície
//   plana entre 0,25 e 0,62 m com espaço livre em cima; encosto alto atrás decide a frente).
// ==============================================================================================================================
//
// No storyboard V7:
//   "assento": {"objeto": "sofa", "n": 1} | {"objeto": "mesa", "nome": "lugar3"} | "carro" | {"veiculo": "onibus", "lugar": "cobrador"}
//     ("em": "+1.5" → anda até a frente do lugar e senta nesse instante; sem "em", fica sentado a cena toda)
//   Sem "assento": quem toca um clip de sentar (sit, sit_talk, cochilar_sofa...) perto de um lugar livre (até ~1 m) senta nele.
//   Ônibus com "params": {"cobrador": true, "motorista": true} já vem com o cobrador e o motorista sentados.
// Sentado: quadril na superfície, coxas apoiadas (no máximo ~3 cm dentro da borda da almofada), pés no chão/apoio (ou na
// ponta dos pés / pendurados quando o assento é alto demais), virado para a frente do lugar, andando junto com o objeto.
// Dois personagens nunca dividem o mesmo lugar.

import * as THREE from 'three';
import { makeScenery, definirVersaoCenario, versaoDoCenario, rng } from '../assets/scenery/kit.js';

const DEG = Math.PI / 180;
// medidas do esqueleto (assets/characters/skeleton.js), em metros do personagem de escala 1
const COXA = 0.30; const CANELA = 0.28; const PE = 0.10; const ALTURA_QUADRIL = 0.68;
export const SOBRE_ASSENTO = 0.055; // junta do quadril acima da superfície (bacia encosta; coxa entra ~1,5 cm na almofada)
const RAIO_COXA = 0.072;
const FOLGA_JOELHO = 0.05; // raio da canela + folga entre ela e a frente do assento
const AFUNDA_BORDA = 0.03; // quanto a coxa pode entrar na borda da frente (almofada) sem parecer atravessar

// clips de sentar (têm seatHeight e não pisam no chão)
export const CLIPS_SENTADO = new Set(['sit', 'drive', 'sit_type', 'sit_talk', 'sit_eat', 'sit_down', 'sit_relaxed', 'sit_read', 'study', 'sit_phone', 'watch_tv', 'sit_think', 'sentado_celular_rindo', 'sentado_comendo_conversando', 'cochilar_sofa']);
// de pé → sentado (quem está sentado e "fala", "come"... faz a versão sentada)
const SENTADO_DE = { idle: 'sit', talk: 'sit_talk', eat: 'sit_eat', phone: 'sit_phone', read: 'sit_read', think: 'sit_think', type: 'sit_type', type_stand: 'sit_type', listen: 'sit', wave: null };

// ---------------- tabela por asset (o que a detecção genérica não acerta sozinha) ----------------
// tipo: nome do lugar; min/max: faixa da superfície (m); lugares: quantos por superfície; frente: giro quando não há encosto;
// pontos: lugares fixos [x, z, giro] (a altura é medida); fn(g, p): lista pronta (formato da convenção)
const REGRAS = [
  [/^banqueta/, { tipo: 'banqueta', min: 0.55, max: 0.92 }],
  [/^(puff|pufe)$/, { tipo: 'pufe', lugares: 1 }],
  [/^vaso_sanitario$|^descarga$/, { tipo: 'vaso', pontos: [[0, 0.07, 0]], min: 0.3, max: 0.6, raio: 0.15 }],
  [/^sofa$/, { tipo: 'sofa', pontos: [[-0.58, -0.08, 0], [0, -0.08, 0], [0.58, -0.08, 0]] }],
  [/^sofa_canto$/, { tipo: 'sofa', pontos: [[-1.02, 0.0, 0], [-0.46, 0.0, 0], [0.95, 0.95, -90], [0.95, 1.95, -90]] }], // a almofada vermelha fica em z 1,6 da asa
  [/^cadeira_dentista$/, { tipo: 'reclinada', pontos: [[0, 0.02, 0]], min: 0.3, max: 0.8 }],
  [/^ponto_onibus$/, { tipo: 'banco', giro: 0 }],
  [/^cama_hospital$/, { tipo: 'cama', pontos: [[0.33, 0.15, 90], [-0.33, 0.15, -90]], min: 0.4, max: 0.9 }],
  [/^cama(_madeira|_branco|_preto)?$/, { tipo: 'cama', pontos: 'beiradas', min: 0.35, max: 0.75 }],
  [/^(mesa_jantar|mesa_bar_plastico|carteira)$/, { tipo: 'cadeira', bracos: 'table' }],
  [/^sofa/, { tipo: 'sofa' }],
  [/^(poltrona|cadeira_acompanhante)/, { tipo: 'poltrona', lugares: 1 }],
  [/^cadeira_(dentista|praia)$/, { tipo: 'reclinada', lugares: 1, min: 0.2, max: 0.75 }],
  [/^cadeira_balanco$/, { tipo: 'cadeira', lugares: 1, mexe: 0 }],
  [/^cadeira_(rodas|escritorio|coleta)$/, { tipo: 'cadeira', lugares: 1 }],
  [/^cadeira/, { tipo: 'cadeira', lugares: 1 }],
  [/^(banco|banco_praca|banco_madeira|banco_branco|banco_preto)$/, { tipo: 'banco' }],
  [/^plataforma_trem$/, { tipo: 'banco', fn: (g, p) => { // bancos de 1,6 m sem encosto a cada 6 m, virados para os trilhos (+X)
    const out = []; const L = p.comprimento ?? 30;
    for (let z = -L / 2 + 3; z < L / 2; z += 6) for (const dz of [-0.52, 0, 0.52]) out.push({ nome: `banco${out.length + 1}`, pos: [-1.5, 1.45, z + 1.5 + dz], giro: 90, pes: 1, borda: 0.2, tipo: 'banco' });
    return out;
  } }],
  [/^rede_descanso$/, { tipo: 'rede', pontos: [[0, 0, 0]], min: 0.3, max: 0.9, lugares: 1 }],
  [/^balanco$/, { tipo: 'banco', pontos: [[-0.75, 0, 0], [0.75, 0, 0]], min: 0.4, max: 0.7, mexePorLugar: true }],
  [/^arquibancada$/, { tipo: 'arquibancada', fn: lugaresArquibancada }],
];
// assets em que dá para sentar (o teste confere que todos têm lugares)
export const SENTAVEL = /^(cadeira|sofa|poltrona|banco$|banco_|banqueta|puff$|pufe$|vaso_sanitario$|cama(_madeira|_branco|_preto|_hospital)?$|carteira$|mesa_jantar$|mesa_bar_plastico$|ponto_onibus$|plataforma_trem$|arquibancada$|rede_descanso$|balanco$)/;
const regraDe = (id) => REGRAS.find(([re]) => re.test(id || ''))?.[1] || null;

// ---------------- geometria: superfícies viradas para cima ----------------
const RC = new THREE.Raycaster();
const _O = new THREE.Vector3(); const _D = new THREE.Vector3(0, -1, 0); const _N = new THREE.Vector3(); const _NM = new THREE.Matrix3();
function malhasDe(g) {
  const l = [];
  g.updateMatrixWorld(true);
  g.traverse((m) => {
    if (!m.isMesh || !m.geometry?.attributes?.position || m.userData.ehContorno) return;
    const mt = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mt && (mt.visible === false || (mt.transparent && (mt.opacity ?? 1) < 0.35))) return; // vidro não é assento
    l.push(m);
  });
  return l;
}
// todos os toques de um raio de cima para baixo em (x, z): [{ y, cima }] (cima = face virada para cima)
function tocar(malhas, x, z, topo) {
  _O.set(x, topo, z);
  RC.set(_O, _D); RC.far = topo + 50;
  return RC.intersectObjects(malhas, false).map((h) => {
    let cima = false;
    if (h.face) { _NM.getNormalMatrix(h.object.matrixWorld); _N.copy(h.face.normal).applyMatrix3(_NM).normalize(); cima = _N.y > 0.35; }
    return { y: h.point.y, cima };
  });
}
// superfície de sentar em (x, z): a mais alta virada para cima entre min e max, com ~0,5 m livres em cima
function superficieEm(hits, min, max, livre = 0.5) {
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (!h.cima || h.y < min || h.y > max) continue;
    if (hits.some((o) => o.y > h.y + 0.03 && o.y < h.y + livre)) continue;
    return h.y;
  }
  return null;
}

// ---------------- detecção genérica ----------------
// devolve lugares { nome, pos, giro, pes, borda, tipo } no espaço do grupo g
function analisar(g, regra = {}) {
  const malhas = malhasDe(g);
  if (!malhas.length) return [];
  const box = new THREE.Box3();
  for (const m of malhas) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); }
  const tam = box.getSize(new THREE.Vector3());
  if (Math.max(tam.x, tam.z) > 40) return [];
  const min = regra.min ?? 0.25; const max = regra.max ?? 0.62;
  const c = Math.min(0.08, Math.max(0.03, Math.max(tam.x, tam.z) / 70)) * (regra.passo ?? 1);
  const nx = Math.max(1, Math.ceil(tam.x / c)); const nz = Math.max(1, Math.ceil(tam.z / c));
  const topo = box.max.y + 0.2;
  const X = (i) => box.min.x + (i + 0.5) * (tam.x / nx); const Z = (k) => box.min.z + (k + 0.5) * (tam.z / nz);
  const alto = new Float32Array(nx * nz).fill(-Infinity); const sent = new Float32Array(nx * nz).fill(NaN);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const h = tocar(malhas, X(i), Z(k), topo);
    if (h.length) alto[k * nx + i] = h[0].y;
    const s = superficieEm(h, min, max);
    if (s !== null) sent[k * nx + i] = s;
  }
  // regiões planas (vizinhos com menos de 3,5 cm de diferença)
  const comp = new Int32Array(nx * nz).fill(-1); const regioes = [];
  for (let q = 0; q < nx * nz; q++) {
    if (Number.isNaN(sent[q]) || comp[q] >= 0) continue;
    const id = regioes.length; const cel = [q]; comp[q] = id;
    for (let j = 0; j < cel.length; j++) {
      const a = cel[j]; const ai = a % nx; const ak = (a - ai) / nx;
      for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) { // pula fresta de 1 célula (ripas)
        const bi = ai + di; const bk = ak + dk; if (bi < 0 || bk < 0 || bi >= nx || bk >= nz) continue;
        const b = bk * nx + bi;
        if (comp[b] >= 0 || Number.isNaN(sent[b]) || Math.abs(sent[b] - sent[a]) > 0.05) continue;
        comp[b] = id; cel.push(b);
      }
    }
    regioes.push(cel);
  }
  const lugares = [];
  const area0 = 0.06; // m² mínimos de um assento
  for (const [id, cel] of regioes.entries()) {
    if (cel.length * c * c < area0) continue;
    let i0 = Infinity; let i1 = -Infinity; let k0 = Infinity; let k1 = -Infinity; const ys = [];
    for (const q of cel) { const i = q % nx; const k = (q - i) / nx; i0 = Math.min(i0, i); i1 = Math.max(i1, i); k0 = Math.min(k0, k); k1 = Math.max(k1, k); ys.push(sent[q]); }
    ys.sort((a, b) => a - b);
    const y = ys[Math.floor(ys.length / 2)];
    const largX = (i1 - i0 + 1) * (tam.x / nx); const largZ = (k1 - k0 + 1) * (tam.z / nz);
    if (Math.min(largX, largZ) < 0.24) continue;
    // encosto: o lado com mais vizinhos altos (≥ 25 cm acima) logo depois da borda
    const lados = [[1, 0, 90], [-1, 0, -90], [0, 1, 0], [0, -1, 180]].map(([di, dk, giro]) => {
      let borda = 0; let altos = 0; let exc = 0;
      for (const q of cel) {
        const i = q % nx; const k = (q - i) / nx;
        const vi = i + di; const vk = k + dk;
        if (vi >= 0 && vk >= 0 && vi < nx && vk < nz && comp[vk * nx + vi] === id) continue;
        borda++;
        for (let p = 1; p <= Math.max(2, Math.round(0.16 / c)); p++) {
          const wi = i + di * p; const wk = k + dk * p; if (wi < 0 || wk < 0 || wi >= nx || wk >= nz) break;
          const a = alto[wk * nx + wi];
          if (a >= y + 0.25) { altos++; exc += a - y; break; }
        }
      }
      return { di, dk, giro, frac: borda ? altos / borda : 0, exc: altos ? exc / altos : 0 };
    });
    const enc = lados.filter((l) => l.frac >= 0.4).sort((a, b) => b.frac * b.exc - a.frac * a.exc)[0] || null;
    // frente = oposto do encosto
    const giro = regra.giro ?? (enc ? (enc.giro + 180) % 360 : (regra.frente ?? 0));
    const fx = Math.round(Math.sin(giro * DEG)); const fz = Math.round(Math.cos(giro * DEG));
    // eixo da largura (u) e da profundidade (v, para a frente)
    const ux = fz !== 0 ? 1 : 0; const uz = fz !== 0 ? 0 : 1;
    const xmin = box.min.x + i0 * (tam.x / nx); const xmax = box.min.x + (i1 + 1) * (tam.x / nx);
    const zmin = box.min.z + k0 * (tam.z / nz); const zmax = box.min.z + (k1 + 1) * (tam.z / nz);
    const [u0, u1] = ux ? [xmin, xmax] : [zmin, zmax];
    const [vTras, vFrente] = fx > 0 ? [xmin, xmax] : fx < 0 ? [-xmax, -xmin] : fz > 0 ? [zmin, zmax] : [-zmax, -zmin]; // v com sinal da frente
    const W = u1 - u0; const D = vFrente - vTras;
    const n = regra.lugares ?? Math.max(1, Math.min(8, Math.floor((W + 0.06) / 0.5)));
    const v = enc ? vTras + Math.min(0.15, D * 0.45) : (vTras + vFrente) / 2;
    for (let j = 0; j < n; j++) {
      const u = u0 + ((j + 0.5) * W) / n;
      const vx = fx !== 0 ? v * fx : u; const vz = fz !== 0 ? v * fz : u;
      const x = ux ? u : vx; const z = ux ? vz : u;
      lugares.push({ x, z, giro, borda: vFrente - v, y, enc: !!enc });
    }
  }
  // dois lugares a menos de 50 cm: fica o mais alto (almofada, não o friso da frente nem o braço)
  const unicos = lugares.filter((L) => !lugares.some((M) => M !== L && Math.hypot(M.x - L.x, M.z - L.z) < 0.5 && (M.y > L.y + 0.04 || (Math.abs(M.y - L.y) <= 0.04 && lugares.indexOf(M) < lugares.indexOf(L)))));
  // superfície (o mais alto em volta do quadril: furo do vaso, fresta entre ripas) e chão dos pés
  const out = [];
  for (const L of unicos) out.push(completar(malhas, box, L, regra));
  return out.filter(Boolean);
}
// mede altura da superfície (máximo num raio de 9 cm), chão dos pés e borda da frente de um lugar {x, z, giro, y?, borda?}
function completar(malhas, box, L, regra = {}) {
  const min = regra.min ?? 0.25; const max = regra.max ?? 0.62; const topo = box.max.y + 0.2;
  let y = -Infinity; const ra = regra.raio ?? 0.09;
  for (const [dx, dz] of [[0, 0], [ra * 0.67, 0], [-ra * 0.67, 0], [0, ra * 0.67], [0, -ra * 0.67], [ra, ra], [-ra, ra], [ra, -ra], [-ra, -ra], [ra * 1.4, 0], [-ra * 1.4, 0]]) {
    const s = superficieEm(tocar(malhas, L.x + dx, L.z + dz, topo), min, max, 0.42);
    if (s !== null && (L.y === undefined || Math.abs(s - L.y) < 0.09)) y = Math.max(y, s);
  }
  if (!Number.isFinite(y)) y = L.y ?? null;
  if (y === null || y === undefined) return null;
  const sx = Math.sin(L.giro * DEG); const sz = Math.cos(L.giro * DEG);
  // borda: anda para a frente até a superfície cair
  let borda = L.borda;
  if (borda === undefined) {
    borda = 0.5;
    for (let d = 0.02; d <= 0.6; d += 0.02) {
      const s = superficieEm(tocar(malhas, L.x + sx * d, L.z + sz * d, topo), y - 0.06, y + 0.06, 0.3);
      if (s === null) { borda = d - 0.01; break; }
    }
  }
  // pés: logo depois da borda da frente, a primeira superfície de cima (se estiver pelo menos 18 cm abaixo do assento:
  // degrau, piso do veículo, aro da banqueta); senão o chão (y = 0)
  let pes = 0;
  for (const d of [Math.max(0.26, borda + 0.1), Math.max(0.32, borda + 0.16)]) {
    const h = tocar(malhas, L.x + sx * d, L.z + sz * d, topo).find((q) => q.cima);
    if (h && h.y <= y - 0.18 && h.y > pes) pes = h.y;
  }
  return { x: L.x, z: L.z, y, giro: L.giro, borda: Math.max(0.02, borda), pes, enc: L.enc };
}

// arquibancada (assets/scenery/v6_plateia.js): degraus de 0,8 m × 0,42 m, faixa de assento (10 cm) no alto de cada degrau,
// pés no degrau da frente. Os lugares da torcida já estão ocupados (mesmo sorteio do asset): só os livres entram, até 240,
// das fileiras de baixo e do meio para os lados (onde a câmera chega).
function lugaresArquibancada(g, p) {
  const N = Math.max(1, Math.round(p.fileiras ?? 24)); const W = p.largura ?? 44; const d = 0.8; const hs = 0.42; const h0 = 1.1;
  const D = N * d; const topo = (i) => h0 + i * hs; const zFila = (i) => D / 2 - (i + 0.5) * d;
  const R = rng(p.semente ?? 7);
  const porFila = Math.max(1, Math.floor(W / 0.55));
  const todos = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < porFila; j++) todos.push([i, j]);
  for (let k = todos.length - 1; k > 0; k--) { const r = Math.floor(R() * (k + 1)); [todos[k], todos[r]] = [todos[r], todos[k]]; }
  const n = Math.min(2000, Math.round(p.torcedores ?? 1500), Math.round(todos.length * Math.min(1, p.ocupacao ?? 0.92)));
  const livres = todos.slice(n).sort((a, b) => a[0] - b[0] || Math.abs(a[1] - porFila / 2) - Math.abs(b[1] - porFila / 2)).slice(0, 240);
  return livres.map(([i, j]) => ({
    nome: `fileira${i + 1}_${j + 1}`, pos: [-W / 2 + (j + 0.5) * (W / porFila), topo(i) + 0.1, zFila(i) + d * 0.32],
    giro: 0, pes: i ? topo(i - 1) : h0 - 0.1, borda: 0.08, tipo: 'arquibancada',
  }));
}

// ---------------- leitura (explícito, tabela ou detecção) ----------------
const CACHE = new Map(); // id|params → lugares (local)
const DOS_OBJETOS = new WeakMap();
// lugares de um asset (modelo V7 montado fora da cena, só uma vez por id/params)
export function assentosDoAsset(id, params = {}) {
  const chave = `${id}|${JSON.stringify(params)}`;
  if (CACHE.has(chave)) return CACHE.get(chave);
  let r = [];
  const v0 = versaoDoCenario();
  try {
    definirVersaoCenario(7);
    const g = makeScenery(id, params);
    r = lerAssentos(g, id, params);
  } catch { r = []; }
  definirVersaoCenario(v0);
  CACHE.set(chave, r);
  return r;
}
// lugares do objeto da cena (o grupo de makeScenery): explícitos (userData.assentos) ou medidos no modelo igual
export function assentosDe(obj) {
  if (!obj) return [];
  if (DOS_OBJETOS.has(obj)) return DOS_OBJETOS.get(obj);
  let r;
  const sc = obj.userData?.scenery;
  if (obj.userData?.assentos?.length) r = normalizarLista(obj.userData.assentos, obj);
  else if (sc?.id) r = assentosDoAsset(sc.id, sc.params || {});
  else r = [];
  DOS_OBJETOS.set(obj, r);
  return r;
}
function lerAssentos(g, id, params) {
  if (g.userData.assentos?.length) return normalizarLista(g.userData.assentos, g);
  const regra = regraDe(id);
  if (!regra && !SENTAVEL.test(id)) return [];
  const R = regra || {};
  let lista;
  if (R.fn) lista = R.fn(g, params);
  else if (R.pontos) {
    const malhas = malhasDe(g); const box = new THREE.Box3();
    for (const m of malhas) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); }
    let pts = R.pontos;
    if (pts === 'beiradas') { const cz = (box.min.z + box.max.z) / 2 + (box.max.z - box.min.z) * 0.12; pts = [[box.max.x - 0.2, cz, 90], [box.min.x + 0.2, cz, -90]]; }
    lista = pts.map(([x, z, giro], j) => {
      const L = completar(malhas, box, { x, z, giro }, R);
      return L && { nome: `${R.tipo}${j + 1}`, pos: [L.x, L.y, L.z], giro: L.giro, pes: L.pes, borda: Math.max(0.05, L.borda), tipo: R.tipo, ...(R.mexePorLugar ? { mexe: j } : {}) };
    }).filter(Boolean);
  } else {
    lista = analisar(g, R).map((L, j) => ({ nome: `${R.tipo || 'lugar'}${j + 1}`, pos: [L.x, L.y, L.z], giro: L.giro, pes: L.pes, borda: L.borda, tipo: R.tipo || tipoPeloId(id), ...(L.enc ? { encosto: true } : {}) }));
  }
  for (const a of lista) {
    if (R.bracos) a.bracos ??= R.bracos;
    if (R.mexe !== undefined) a.mexe ??= R.mexe;
    if (R.motorista) a.motorista ??= true;
  }
  return normalizarLista(lista, g);
}
const tipoPeloId = (id) => (/sofa/.test(id) ? 'sofa' : /poltrona/.test(id) ? 'poltrona' : /banqueta/.test(id) ? 'banqueta' : /banco/.test(id) ? 'banco' : 'cadeira');

// formato da convenção (aceita o antigo: sem "pes", pos no chão e altura acima dele)
const r3 = (v) => Math.round(v * 1000) / 1000;
export function normalizarAssento(a, i = 0) {
  if (!a || !Array.isArray(a.pos)) return null;
  const antigo = a.pes === undefined;
  const pes = antigo ? a.pos[1] : a.pes;
  const y = antigo ? a.pos[1] + (a.altura ?? 0.45) : a.pos[1];
  const giro = a.frente ? Math.atan2(a.frente[0], a.frente[1]) / DEG : (a.giro || 0);
  return {
    ...a, nome: a.nome || `lugar${i + 1}`, pos: [r3(a.pos[0]), r3(y), r3(a.pos[2])], giro: r3(giro), pes: r3(pes), altura: r3(y - pes),
    tipo: a.tipo || (a.pernas === 'abertas' ? 'selim' : antigo ? 'banco_carro' : 'cadeira'),
    ...(a.borda !== undefined ? { borda: r3(a.borda) } : {}),
  };
}
function normalizarLista(lista, g = null) {
  const out = lista.map(normalizarAssento).filter(Boolean);
  // borda que faltou: mede na geometria do próprio objeto
  const falta = out.filter((a) => a.borda === undefined && a.tipo !== 'selim');
  if (falta.length && g) {
    const malhas = malhasDe(g); const box = new THREE.Box3();
    for (const m of malhas) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); }
    for (const a of falta) {
      const sx = Math.sin(a.giro * DEG); const sz = Math.cos(a.giro * DEG); a.borda = 0.45;
      for (let d = 0.02; d <= 0.5; d += 0.02) {
        const s = superficieEm(tocar(malhas, a.pos[0] + sx * d, a.pos[2] + sz * d, box.max.y + 0.2), a.pos[1] - 0.06, a.pos[1] + 0.06, 0.25);
        if (s === null) { a.borda = r3(Math.max(0.03, d - 0.01)); break; }
      }
    }
  }
  return out;
}
// o asset tem lugar para sentar? (validador, teste)
export const ehSentavel = (id, params = {}) => assentosDoAsset(id, params).length > 0;
// "lugar"/"nome"/"n" do storyboard → índice (ou -1)
export function indiceDoLugar(lista, a) {
  if (typeof a !== 'object' || a === null) return -2; // "assento": "carro" → o primeiro livre
  const nome = a.nome ?? a.lugar;
  if (nome !== undefined) return lista.findIndex((s) => s.nome === nome);
  if (a.n !== undefined) return Number.isInteger(a.n) && a.n >= 0 && a.n < lista.length ? a.n : -1;
  return -2;
}

// ---------------- postura: quadril, coxa e pés para um lugar (metros do personagem, escala 1) ----------------
// A = altura da superfície acima do apoio dos pés; borda = do quadril (lugar) até a borda da frente.
// Devolve { avanca (m para a frente do lugar), Dy (queda do quadril ao tornozelo), f (tornozelo à frente do quadril), ponta (rad) }
export function planejarPostura(A, borda = 0.25, { joelho } = {}) {
  const Hj = A + SOBRE_ASSENTO; // junta do quadril acima do chão
  const Dreq = Hj - PE; // queda até o tornozelo com o pé chato no chão
  if (joelho !== undefined) return { avanca: 0, Dy: Math.min(Dreq, COXA + CANELA - 0.02), f: joelho, ponta: 0 };
  if (Dreq <= CANELA + 0.005) { // assento baixo (carro, pufe): joelhos para cima, pés um pouco à frente
    const f = Math.min(0.42, 0.31 + (CANELA - Dreq) * 0.9);
    // o joelho passa da borda da frente (senão a canela desce por dentro do banco): escorrega o quadril se precisar
    const avanca = Math.max(0, Math.min(Math.max(0, borda - 0.07), borda + FOLGA_JOELHO - (f - 0.03)));
    return { avanca, Dy: Math.max(0.05, Dreq), f, ponta: 0 };
  }
  // coxa desce até o pé tocar; a coxa não pode afundar na borda da frente: escorrega o quadril para a frente se precisar
  const tol = SOBRE_ASSENTO + AFUNDA_BORDA - RAIO_COXA;
  const maxAvanca = Math.max(0, borda - 0.07);
  for (let av = 0; ; av = Math.min(maxAvanca, av + 0.02)) {
    const e = Math.max(0.02, borda - av);
    const tmax = Math.min(30 * DEG, Math.atan2(Math.max(0, tol), e));
    const alcance = CANELA + COXA * Math.sin(tmax);
    const t = Math.min(tmax, Math.asin(Math.max(-1, Math.min(1, (Dreq - CANELA) / COXA))));
    const joelhoFora = COXA * Math.cos(t) >= e + FOLGA_JOELHO; // joelho além da borda: a canela desce na frente do assento
    if ((Dreq <= alcance + 0.045 && joelhoFora) || av >= maxAvanca) {
      const Dy = CANELA + COXA * Math.sin(t);
      const falta = Dreq - Dy; // > 0: pés não chegam ao chão → ponta dos pés (até ~6 cm), resto pendurado
      return { avanca: av, Dy, f: COXA * Math.cos(t) + Math.max(0, Math.min(0.05, falta)) * 0.3, ponta: falta > 0.005 ? Math.min(55, (falta / 0.06) * 45) * DEG : 0 };
    }
  }
}

// ---------------- pernas: IK de 2 ossos no esqueleto já animado ----------------
const _Qh = new THREE.Quaternion(); const _E = new THREE.Euler(); const _H = new THREE.Vector3(); const _T = new THREE.Vector3(); const _Dv = new THREE.Vector3();
function ikPerna(ch, s, alvo, w, ponta) {
  const J = ch.joints; const a = COXA; const b = CANELA;
  _Qh.setFromEuler(_E.set(J.hips.rotation.x, J.hips.rotation.y, J.hips.rotation.z, 'YXZ'));
  _H.set(s === 'L' ? 0.1 : -0.1, 0, 0).applyQuaternion(_Qh).add(J.hips.position);
  _Dv.copy(alvo).sub(_H).applyQuaternion(_Qh.invert());
  const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 0.02, _Dv.length()));
  const joelho = Math.acos(Math.min(1, Math.max(-1, (d * d - a * a - b * b) / (2 * a * b))));
  const cy = -a - b * Math.cos(joelho); const cz = -b * Math.sin(joelho);
  const abre = Math.asin(Math.min(1, Math.max(-1, _Dv.x / -cy)));
  const passo = Math.atan2(_Dv.z, _Dv.y) - Math.atan2(cz, Math.cos(abre) * cy);
  const ang = (x) => Math.atan2(Math.sin(x), Math.cos(x));
  const leg = J['leg' + s]; const shin = J['shin' + s]; const foot = J['foot' + s];
  const mix = (de, para) => de + ang(para - de) * w;
  leg.rotation.set(mix(leg.rotation.x, ang(passo)), leg.rotation.y * (1 - w), mix(leg.rotation.z, abre));
  shin.rotation.set(mix(shin.rotation.x, joelho), shin.rotation.y * (1 - w), shin.rotation.z * (1 - w));
  foot.rotation.set(mix(foot.rotation.x, -(passo + joelho) - J.hips.rotation.x + ponta), foot.rotation.y * (1 - w), mix(foot.rotation.z, -abre));
}

// ---------------- lugar no mundo ----------------
const _M = new THREE.Matrix4(); const _Pq = new THREE.Vector3(); const _Qo = new THREE.Quaternion(); const _S = new THREE.Vector3();
// nó que o lugar acompanha (o objeto ou uma peça que mexe)
const PARADO = {}; // lugar sem peça que mexe (chão debaixo de um balanço)
const noDoLugar = (obj, a) => (a.mexe !== undefined && obj.userData?.mexem?.[a.mexe]) || obj;
// ponto local do lugar (x, y, z no espaço do objeto) → mundo
function pontoMundo(obj, a, x, y, z, out) {
  const no = noDoLugar(obj, a);
  out.set(x, y, z);
  if (no !== obj) { // peça que mexe (balanço): o lugar está no espaço do objeto com a peça parada; segue o giro dela
    obj.updateWorldMatrix(true, true);
    // matriz da peça parada relativa ao objeto (uma vez)
    const R0 = no.userData.repousoAssento ||= (() => { const e = no.rotation.clone(); no.rotation.set(0, 0, 0); no.updateMatrixWorld(true); const m = new THREE.Matrix4().copy(obj.matrixWorld).invert().multiply(no.matrixWorld); no.rotation.copy(e); no.updateMatrixWorld(true); return m; })();
    _M.copy(R0).invert();
    return out.applyMatrix4(_M).applyMatrix4(no.matrixWorld);
  }
  return out.applyMatrix4(obj.matrixWorld);
}

// ---------------- personagens sentados na cena ----------------
const ehSentar = (clip) => CLIPS_SENTADO.has(clip);
// quanto o corpo base está sentado em t pelo tempo dos trechos (quando a altura do quadril não diz: banco na altura dele)
function sentadoNoClip(ent, t) {
  let w = 0;
  for (const seg of ent.camadas[0] || []) {
    const a = seg.start ?? -Infinity; const b = seg.end ?? Infinity; const f = Math.max(0.05, seg.fade ?? 0.2);
    if (t < a || t > b + f) continue;
    if (ehSentar(seg.clip)) w = Math.max(w, Math.min(1, (t - a) / f, t > b ? 1 - (t - b) / f : 1));
    else if (seg.clip === 'stand_up' || seg.clip === 'sit_down') { const u = Math.min(1, Math.max(0, (t - a) / Math.max(0.1, b - a))); w = Math.max(w, seg.clip === 'stand_up' ? 1 - u : u); }
  }
  return Math.max(0, Math.min(1, w));
}
const tempo = (cena, v, padrao) => {
  if (v === undefined || v === null) return padrao;
  if (typeof v === 'number') return v;
  const m = /^\+?(-?\d+(?:\.\d+)?)$/.exec(String(v).trim());
  return m ? (String(v).trim().startsWith('+') ? (cena.def.inicio ?? 0) + Number(m[1]) : Number(m[1])) : padrao;
};

// personagens que o objeto traz sozinho (ônibus com "cobrador": true / "motorista": true), só V7
export function personagensDosAssentos(def) {
  const out = [];
  for (const o of def.objetos || []) {
    const p = o.params || {};
    if (!/^onibus/.test(o.asset || '') || !(p.cobrador || p.motorista)) continue;
    const ja = new Set((def.personagens || []).map((c) => JSON.stringify(c.assento && typeof c.assento === 'object' ? [c.assento.veiculo ?? c.assento.objeto, c.assento.nome ?? c.assento.lugar] : null)));
    for (const [lugar, ok, prof] of [['motorista', p.motorista, 'motorista_onibus'], ['cobrador', p.cobrador, 'comerciante']]) {
      if (!ok || ja.has(JSON.stringify([o.id, lugar]))) continue;
      if (lugar === 'cobrador' && o.asset !== 'onibus') continue; // só o urbano tem cobrador
      out.push({ id: `${o.id}_${lugar}`, preset: 'pessoa', profissao: prof, idade: 'adulto', semente: [...`${o.id}${lugar}`].reduce((h, x) => (h * 31 + x.charCodeAt(0)) % 99991, 11), assento: { veiculo: o.id, lugar }, acoes: [{ clip: lugar === 'motorista' ? 'sit' : 'sit_talk', params: lugar === 'motorista' ? { arms: 'wheel' } : {} }], automatico: true });
    }
  }
  return out;
}

// construirCena (V7) chama depois de criar personagens e camadas; devolve atualizar(t) (ou null)
// fns: { resolverPonto, yawDe, trajeto, refazer(ent) }
export function prepararSentados(cena, fns) {
  const ents = Object.values(cena.ents);
  const objs = ents.filter((e) => e.tipo === 'objeto' && e.obj);
  const pessoas = ents.filter((e) => e.tipo === 'personagem');
  const ini = cena.def.inicio ?? 0; const fim = cena.def.fim ?? ini + 5;
  const ocupado = new Map(); // "objeto|nome" → personagem
  const lista = [];
  const lugaresDe = (e) => assentosDe(e.obj);
  const chave = (e, a) => `${e.id}|${a.nome}`;

  // 1) "assento" explícito
  for (const ent of pessoas) {
    const a = ent.def?.assento;
    if (!a) continue;
    const id = typeof a === 'string' ? a : (a.objeto ?? a.veiculo);
    const v = cena.ents[id];
    if (!v || v.tipo !== 'objeto') throw new Error(`"${ent.id}" tem "assento" em "${id}", que não existe na cena.`);
    const lugares = lugaresDe(v);
    if (!lugares.length) throw new Error(`"${ent.id}" tem "assento" em "${id}" (${v.def.asset}), que não tem lugar para sentar.`);
    let k = indiceDoLugar(lugares, a);
    if (k === -1) throw new Error(`"${ent.id}": "${id}" não tem o lugar pedido (${lugares.length} lugares: n de 0 a ${lugares.length - 1}; nomes ${lugares.slice(0, 6).map((s) => s.nome).join(', ')}${lugares.length > 6 ? '…' : ''}).`);
    if (k === -2) k = lugares.findIndex((s) => !ocupado.has(chave(v, s)));
    if (k < 0) throw new Error(`"${ent.id}": todos os lugares de "${id}" já estão ocupados.`);
    const qual = lugares[k];
    if (ocupado.has(chave(v, qual))) throw new Error(`"${ent.id}" e "${ocupado.get(chave(v, qual))}" no mesmo lugar ("${id}", ${qual.nome}).`);
    ocupado.set(chave(v, qual), ent.id);
    const ts = typeof a === 'object' ? tempo(cena, a.em, ini) : ini;
    const te = typeof a === 'object' ? tempo(cena, a.ate, fim + 1) : fim + 1;
    lista.push({ ent, v, qual, ts, te, explicito: true });
  }
  // 2) clip de sentar perto de um lugar livre (só o 1º trecho sentado de cada um); "candidatos": objetos da cena
  // agora e, na 1ª atualização completa, os móveis do fundo (cômodo, casa) — ver sentarNoFundoV7 abaixo
  const pendentes = new Set(pessoas.filter((e) => !e.def?.assento && (e.def.acoes || []).some((x) => ehSentar(x.clip))));
  const implicitos = (candidatos) => {
    const novos = [];
    for (const ent of [...pendentes]) {
      const acao = (ent.def.acoes || []).find((x) => ehSentar(x.clip));
      const ts = Math.max(ini, acao.de ?? ini); const te = acao.ate ?? fim + 1;
      const p = fns.trajeto(ent, ts);
      let melhor = null;
      for (const v of candidatos) {
        const lugares = lugaresDe(v);
        if (!lugares.length) continue;
        for (const s of lugares) {
          if (ocupado.has(chave(v, s))) continue;
          const P = mundoDoLugar(cena, v, s, ts, fns);
          const d = Math.hypot(P.frente[0] - p.x, P.frente[2] - p.z);
          const d2 = Math.hypot(P.quadril[0] - p.x, P.quadril[2] - p.z);
          const dd = Math.min(d, d2);
          if (dd < 1.1 && (!melhor || dd < melhor.d)) melhor = { v, s, d: dd };
        }
      }
      if (!melhor) continue;
      pendentes.delete(ent);
      ocupado.set(chave(melhor.v, melhor.s), ent.id);
      novos.push({ ent, v: melhor.v, qual: melhor.s, ts, te, explicito: false });
    }
    return novos;
  };
  lista.push(...implicitos(objs));
  // móveis do fundo: chamado por cena.js (finalizarCaminhosV7) com o grupo "fundo:…" visível, antes das rotas
  cena.sentarNoFundoV7 = (fundo) => {
    if (!fundo || !pendentes.size) return;
    fundo.updateWorldMatrix(true, true);
    const cand = [];
    fundo.traverse((o) => {
      if (o === fundo || !(o.userData?.assentos?.length || (o.userData?.scenery && SENTAVEL.test(o.userData.scenery.id)))) return;
      if (cand.some((c) => { for (let q = o.parent; q; q = q.parent) if (q === c.obj) return true; return false; })) return;
      o.matrixWorld.decompose(_Pq, _Qo, _S);
      cand.push({ id: `fundo:${o.userData.scenery?.id || o.name}#${cand.length}`, obj: o, holder: o, escala: _S.y, fundo: true });
    });
    const novos = implicitos(cand);
    for (const r of novos) preparar(r);
    lista.push(...novos);
  };
  if (!lista.length && !pendentes.size) return null;

  // 3) preparo de cada um: postura, camadas, caminho até a frente do lugar
  function preparar(r) {
    const { ent, v, qual } = r;
    const s = ent.escala || 1; const ve = v.escala || 1;
    r.post = qual.tipo === 'selim' || qual.tipo === 'chao' ? null : planejarPostura((qual.altura * ve) / s, ((qual.borda ?? 0.25) * ve) / s, { joelho: qual.joelho !== undefined ? (qual.joelho * ve) / s : undefined });
    const sh = Math.max(0.12, (qual.altura * ve) / s); // seatHeight do clip (metros do personagem)
    r.sh = sh;
    // camadas: os clips de sentar ganham a altura do lugar; de pé no trecho sentado vira a versão sentada
    const base = ent.camadas[0] ||= [];
    const cobre = (seg) => (seg.start ?? -Infinity) < r.te && (seg.end ?? Infinity) > r.ts;
    let achou = false;
    for (const camada of ent.camadas) for (const seg of camada) {
      if (!cobre(seg)) continue;
      if (seg.clip === 'stand_up') { seg.params = { ...(seg.params || {}), seatHeight: sh }; continue; }
      if (camada === base && !ehSentar(seg.clip) && SENTADO_DE[seg.clip]) seg.clip = SENTADO_DE[seg.clip];
      if (!ehSentar(seg.clip)) continue;
      achou = true;
      seg.params = { ...(seg.params || {}), seatHeight: sh };
      if (seg.clip === 'sit' && seg.params.arms === undefined) seg.params.arms = qual.motorista ? 'wheel' : qual.bracos || 'lap';
      if (r.ts <= ini + 0.05 && (seg.start ?? -Infinity) <= ini + 0.05) seg.start = (seg.start ?? ini) - 0.6; // já começa sentado
      if (r.te >= fim + 0.5 && (seg.end ?? Infinity) >= fim - 0.05) seg.end = fim + 1; // não levanta no fim da cena
    }
    // no corpo base, o que ainda for de pé no trecho sentado vai para cima (só tronco, braços e cabeça) e entra um "sit" embaixo
    const tira = base.filter((seg) => cobre(seg) && !ehSentar(seg.clip) && seg.clip !== 'stand_up' && seg.clip !== 'sit_down');
    if (tira.length || !achou) {
      for (const seg of tira) base.splice(base.indexOf(seg), 1);
      if (tira.length) ent.camadas.push(tira.map((seg) => ({ ...seg, mask: seg.mask || ['arms', 'head', 'face'] })));
      if (!base.some((seg) => cobre(seg) && ehSentar(seg.clip))) {
        const st = r.ts <= ini + 0.05 ? ini - 0.6 : r.ts;
        base.push({ clip: 'sit', start: st, end: r.te, fade: 0.2, params: { seatHeight: sh, arms: qual.motorista ? 'wheel' : qual.bracos || 'lap' } });
        base.sort((x, y) => (x.start ?? 0) - (y.start ?? 0));
      }
    }
    // sentado a cena toda: a posição "oficial" (câmera, balões, caminhos) é o lugar; acompanha o objeto se ele andar
    if (r.ts <= ini + 0.05 && r.te < fim - 0.05) {
      // começa sentado e levanta no meio: de pé ele fica na frente do lugar (não dentro do móvel)
      const Pp = mundoDoLugar(cena, v, qual, ini, fns);
      const p0 = fns.trajeto(ent, ini);
      if (Math.hypot(p0.x - Pp.quadril[0], p0.z - Pp.quadril[2]) < 0.45 * ve + 0.1) {
        ent.pos0 = [Pp.frente[0], ent.pos0[1], Pp.frente[2]];
        ent.yaw0 = Pp.yaw;
        fns.refazer?.(ent);
      }
    } else if (r.ts <= ini + 0.05) {
      r.inteiro = true;
      const anda = v.segs?.some((sg) => sg.len > 0.01);
      // clip de sentar perto de um móvel parado: o "pos" do storyboard continua valendo (só o corpo vai para o lugar)
      if (!r.explicito && !anda) { ent.def = { ...ent.def, desviar: false }; return; }
      const Pp = mundoDoLugar(cena, v, qual, ini, fns);
      ent.pos0 = Pp.chao.slice();
      if (anda) {
        ent.segs = v.segs.map((sg) => {
          const yaA = fns.yawDe(cena, v, sg.m.de); const yaB = fns.yawDe(cena, v, sg.m.ate);
          const off = (p, ya) => { const lx = qual.pos[0] * ve; const lz = qual.pos[2] * ve; return [p[0] + lx * Math.cos(ya) + lz * Math.sin(ya), p[1] + qual.pes * ve, p[2] - lx * Math.sin(ya) + lz * Math.cos(ya)]; };
          return { ...sg, a: off(sg.a, yaA), b: off(sg.b, yaB), sp: sg.sp ? { em: (u) => off(sg.sp.em(u), yaA + (yaB - yaA) * u) } : null };
        });
      } else ent.segs = [];
      ent.yaw0 = Pp.yaw;
      ent.eventosYaw = [];
      ent.def = { ...ent.def, desviar: false }; // caminhos.js: quem está sentado não desvia nem é empurrado
    } else if (r.explicito) {
      // anda até a frente do lugar: o último movimento antes de sentar termina lá (ou entra um movimento novo)
      const Pp = mundoDoLugar(cena, v, qual, r.ts, fns);
      const movs = ent.movimentos || [];
      const ult = [...movs].reverse().find((m) => (m.ate ?? Infinity) <= r.ts + 0.05);
      const fr = [Pp.frente[0], Pp.frente[2]];
      if (ult) ult.para = fr;
      else {
        const p0 = fns.trajeto(ent, r.ts - 0.05);
        if (Math.hypot(p0.x - fr[0], p0.z - fr[1]) > 0.15) {
          const dur = Math.min(Math.max(0.6, Math.hypot(p0.x - fr[0], p0.z - fr[1]) / 1.1), Math.max(0.3, r.ts - ini));
          movs.push({ para: fr, de: r.ts - dur, ate: r.ts, clip: 'walk' });
          ent.movimentos = movs.sort((x, y) => x.de - y.de);
          (ent.camadas[0] ||= []).push({ clip: 'walk', start: r.ts - dur, end: r.ts, fade: 0.2 });
          ent.camadas[0].sort((x, y) => (x.start ?? 0) - (y.start ?? 0));
        }
      }
      fns.refazer?.(ent);
    }
  }
  for (const r of lista) preparar(r);

  const P = new THREE.Vector3(); const F = new THREE.Vector3(); const Qg = new THREE.Quaternion(); const Qy = new THREE.Quaternion(); const EIXO = new THREE.Vector3(0, 1, 0);
  const alvo = new THREE.Vector3();
  const atualizar = (t) => {
    cena.grp.updateWorldMatrix(true, false);
    Qg.setFromRotationMatrix(new THREE.Matrix4().extractRotation(cena.grp.matrixWorld)).invert();
    for (const r of lista) {
      const { ent, v, qual, post } = r;
      if (t < r.ts - 0.7 || t > r.te + 1.6) { r.peso = 0; continue; }
      const ch = ent.ch; const s = ent.escala || 1; const ve = v.escala || 1;
      // quanto já sentou: a altura do quadril do clip entre de pé e sentado
      const hY = ch.joints.hips.position.y;
      const den = r.sh + 0.045 - ALTURA_QUADRIL; // < 0: o quadril desce para sentar; > 0 (criança em banco alto): sobe
      const w = Math.abs(den) > 0.08 ? Math.max(0, Math.min(1, (hY - ALTURA_QUADRIL) / den)) : sentadoNoClip(ent, t);
      r.peso = w;
      if (w <= 0.001 && !r.inteiro) continue;
      v.holder.updateMatrixWorld(true);
      const no = noDoLugar(v.obj, qual);
      no.updateWorldMatrix(true, false);
      // giro do lugar no mundo
      v.obj.matrixWorld.decompose(_Pq, _Qo, _S);
      const yawObj = Math.atan2(2 * (_Qo.w * _Qo.y + _Qo.x * _Qo.z), 1 - 2 * (_Qo.y * _Qo.y + _Qo.x * _Qo.x));
      const yaw = yawObj + qual.giro * DEG;
      const fx = Math.sin(yaw); const fz = Math.cos(yaw);
      // quadril: superfície + avanço para a borda
      const av = (post?.avanca || 0) * s / ve;
      pontoMundo(v.obj, qual, qual.pos[0] + Math.sin(qual.giro * DEG) * av, qual.pos[1], qual.pos[2] + Math.cos(qual.giro * DEG) * av, P);
      pontoMundo(v.obj, PARADO, qual.pos[0], qual.pes, qual.pos[2], F); // o chão não balança com o assento
      const hx = ch.joints.hips.position.x; const hz = ch.joints.hips.position.z;
      let x = P.x - (hx * Math.cos(yaw) + hz * Math.sin(yaw)) * s;
      let z = P.z - (-hx * Math.sin(yaw) + hz * Math.cos(yaw)) * s;
      let y = qual.tipo === 'selim' ? Math.max(F.y, P.y - s * (hY - 0.045)) : Math.max(F.y, P.y + SOBRE_ASSENTO * s - s * hY);
      let ya = yaw;
      if (!r.inteiro && w < 1) {
        // levantando/sentando: sai da posição do trajeto (de pé na frente do lugar) e escorrega até o lugar
        const h = ent.holder;
        const k = w * w * (3 - 2 * w);
        x = h.position.x + (x - h.position.x) * k; z = h.position.z + (z - h.position.z) * k;
        y = h.position.y + (y - h.position.y) * Math.min(1, w * 1.5);
        let dy = yaw - h.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        ya = h.rotation.y + dy * Math.min(1, w * 1.6);
      }
      alvo.set(x, y, z);
      cena.grp.worldToLocal(alvo);
      ent.holder.position.copy(alvo);
      Qy.setFromAxisAngle(EIXO, ya);
      ent.holder.quaternion.copy(Qg).multiply(Qy);
      if (r.inteiro) ent.holder.visible = v.holder.visible;
      if (qual.pernas === 'abertas') { ch.joints.legL.rotation.z += 0.42 * w; ch.joints.legR.rotation.z -= 0.42 * w; ch.joints.shinL.rotation.z -= 0.3 * w; ch.joints.shinR.rotation.z += 0.3 * w; }
      if (qual.inclina) ch.joints.spine.rotation.x += qual.inclina * w;
      if (post && w > 0.001) {
        // pés: chão do lugar (no espaço do personagem, sem escala)
        const hj = ch.joints.hips.position;
        const pesLocal = (F.y - y) / s; // chão em relação à raiz
        const Dy = Math.min(post.Dy, hj.y - pesLocal - PE + 0.002); // o tornozelo não desce abaixo do chão
        for (const lado of ['L', 'R']) {
          _T.set((lado === 'L' ? 0.115 : -0.115) + hj.x, hj.y - Dy, hj.z + post.f);
          ikPerna(ch, lado, _T, w, post.ponta);
        }
      }
    }
  };
  atualizar.lista = lista;
  cena.sentadosV7 = lista;
  return atualizar;
}

// lugar no mundo no instante t: quadril, chão debaixo dele, frente (onde a pessoa fica de pé antes de sentar) e giro
function mundoDoLugar(cena, v, qual, t, { resolverPonto, yawDe }) {
  const ve = v.escala || 1;
  if (v.fundo) { // móvel do fundo (fica parado): direto da matriz dele, no espaço da cena
    cena.grp.updateWorldMatrix(true, false);
    const Pw = cena.grp.worldToLocal(pontoMundo(v.obj, qual, qual.pos[0], qual.pos[1], qual.pos[2], new THREE.Vector3()));
    const Cw = cena.grp.worldToLocal(pontoMundo(v.obj, PARADO, qual.pos[0], qual.pes, qual.pos[2], new THREE.Vector3()));
    v.obj.matrixWorld.decompose(_Pq, _Qo, _S);
    const yaw = Math.atan2(2 * (_Qo.w * _Qo.y + _Qo.x * _Qo.z), 1 - 2 * (_Qo.y * _Qo.y + _Qo.x * _Qo.x)) + qual.giro * DEG;
    const d = Math.max(0.3, ((qual.borda ?? 0.25) + 0.12) * ve);
    return { quadril: Pw.toArray(), chao: Cw.toArray(), frente: [Cw.x + Math.sin(yaw) * d, Cw.y, Cw.z + Math.cos(yaw) * d], yaw };
  }
  const P = new THREE.Vector3();
  resolverPonto(cena, { ancora: v.id, desloca: [qual.pos[0], qual.pos[1], qual.pos[2]] }, t, P);
  const C = new THREE.Vector3();
  resolverPonto(cena, { ancora: v.id, desloca: [qual.pos[0], qual.pes, qual.pos[2]] }, t, C);
  const yaw = yawDe(cena, v, t) + qual.giro * DEG;
  const d = ((qual.borda ?? 0.25) + 0.12) * ve; // de pé com a ponta dos pés passando a borda
  return { quadril: [P.x, P.y, P.z], chao: [C.x, C.y, C.z], frente: [C.x + Math.sin(yaw) * Math.max(0.3, d), C.y, C.z + Math.cos(yaw) * Math.max(0.3, d)], yaw };
}

// ---------------- conferência (inspetor, teste): sentado de verdade? ----------------
// Para cada personagem sentado agora (peso ≥ 0,95): a bacia está na superfície (±3 cm), os pés não descem do chão e
// coxa/canela não atravessam o objeto do lugar nem outros objetos da cena. Devolve [{ personagem, msg, ... }].
const _A = new THREE.Vector3(); const _B = new THREE.Vector3(); const _C = new THREE.Vector3(); const _Dir = new THREE.Vector3();
export function conferirSentados(cena) {
  const out = [];
  for (const r of cena.sentadosV7 || []) {
    if (!(r.peso >= 0.95) || !r.ent.holder.visible) continue;
    const { ent, v, qual } = r; const ch = ent.ch; const s = ent.escala || 1;
    ch.root.updateMatrixWorld(true);
    const J = ch.joints;
    J.hips.getWorldPosition(_A);
    const sup = pontoMundo(v.obj, qual, qual.pos[0], qual.pos[1], qual.pos[2], new THREE.Vector3());
    const chao = pontoMundo(v.obj, PARADO, qual.pos[0], qual.pes, qual.pos[2], new THREE.Vector3());
    const bacia = _A.y - SOBRE_ASSENTO * s; // fundo da bacia
    const nome = `${v.id}/${qual.nome}`;
    if (qual.tipo !== 'selim' && Math.abs(bacia - sup.y) > 0.03) out.push({ personagem: ent.id, tipo: 'bacia', lugar: nome, erro: +(bacia - sup.y).toFixed(3), msg: `"${ent.id}" sentado em ${nome} com a bacia ${Math.round(Math.abs(bacia - sup.y) * 100)} cm ${bacia > sup.y ? 'acima' : 'abaixo'} do assento.` });
    for (const lado of ['L', 'R']) {
      J['foot' + lado].getWorldPosition(_B);
      if (_B.y - PE * s < chao.y - 0.02) out.push({ personagem: ent.id, tipo: 'pe', lugar: nome, msg: `"${ent.id}" sentado em ${nome} com o pé ${Math.round((chao.y - (_B.y - PE * s)) * 100)} cm abaixo do chão.` });
    }
    const cruzou = pernasAtravessam(ch, s, [v.obj], qual);
    if (cruzou) out.push({ personagem: ent.id, tipo: 'perna', lugar: nome, msg: `"${ent.id}" sentado em ${nome}: ${cruzou}.` });
  }
  return out;
}
// coxa e canela (eixo, com o raio de baixo) atravessando as malhas dos objetos? (raio do joelho até o quadril e até o tornozelo)
export function pernasAtravessam(ch, s, objetos, qual = null) {
  const malhas = objetos.flatMap((o) => malhasDe(o));
  if (!malhas.length) return null;
  const J = ch.joints;
  for (const lado of ['L', 'R']) {
    J['leg' + lado].getWorldPosition(_A); J['shin' + lado].getWorldPosition(_B); J['foot' + lado].getWorldPosition(_C);
    // coxa: a linha de baixo (raio da coxa abaixo do eixo, menos a folga da almofada)
    const desce = (RAIO_COXA - AFUNDA_BORDA - 0.012) * s;
    for (const [p0, p1, nome, dy] of [[_A, _B, 'coxa', desce], [_B, _C, 'canela', 0]]) {
      const a = p0.clone(); a.y -= dy; const b = p1.clone(); b.y -= dy;
      // começa um pouco depois da junta (a bacia encosta no assento de propósito)
      const L = a.distanceTo(b); if (L < 1e-3) continue;
      _Dir.subVectors(b, a).normalize();
      const ini = nome === 'coxa' ? 0.12 * s : 0.03 * s;
      RC.set(a.clone().addScaledVector(_Dir, ini), _Dir); RC.far = Math.max(0, L - ini - 0.02 * s);
      const h = RC.far > 0 ? RC.intersectObjects(malhas, false)[0] : null;
      if (h) return `${nome} ${lado === 'L' ? 'esquerda' : 'direita'} atravessa ${h.object.name || 'o assento'}`;
    }
  }
  return null;
}
// avisos do inspetor a partir dos achados
export function avisoSentado(c) {
  return { tipo: 'sentado', msg: `${c.msg} → use "assento": {"objeto": "<id>", "n": 0} (a V7 senta certo) ou mude o lugar.` };
}
// lista de lugares de um asset para o validador: [{nome}] (vazia = não dá para sentar)
export function lugaresDoAssetParaValidar(o) {
  try { return assentosDoAsset(o.asset, { ...(o.variante ? { variant: o.variante } : {}), ...(o.params || {}) }); } catch { return []; }
}
