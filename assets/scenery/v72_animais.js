// V7.2 — animais novos (só "versao": 7; V1–V6 seguem com os modelos de animais.js / v4_animais.js / v3_mundo.js).
// Os ids antigos (cachorro, gato, vaca, cavalo, galinha, pato, passaro, peixe...) montam estes modelos pelo
// MODELOS_V7 do kit.js. Cada bicho é UMA malha com esqueleto rígido (SkinnedMesh): os "ossos" são grupos (corpo,
// pescoço, cabeça, olhos, orelhas, rabo, coxa e canela de cada pata, asas...) e cada peça low-poly entra na malha
// do osso dela, com a cor nos vértices (pelagem pintada face a face: malhas, listras, pintas, barriga e meias).
//  - 1 desenho por animal (antes 11–30); geometria e material divididos entre todos os iguais (cache por id+pelagem).
//  - longe da câmera (ligarLodAnimal, chamado pela cena V7) troca pela geometria leve (menos triângulos).
//  - anima sozinho em função do tempo (respira, pisca, mexe orelhas e rabo, olha em volta) e da distância andada
//    (passo com as quatro patas desencontradas, joelho que dobra, cabeça que balança).
//  - comportamento: normal | pastar | descansar/deitar | sentar (cão, gato) | bicar (aves) | voando (aves) | nadar.
// Mesmo tamanho dos modelos antigos (pegada e altura), apoiados no chão, sem nada abaixo de y = 0.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MODELOS_V7, SCENERY } from './kit.js';
import { compartilhar } from '../characters/helpers.js';

const TAU = Math.PI * 2;
const ANTES = new Set(Object.keys(MODELOS_V7)); // MODELOS_V7 é dividido com veículos, móveis...

// ---------- material e formas-base (divididos por todos os animais) ----------
const MAT = compartilhar(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82, metalness: 0 }));
MAT.name = 'animal72';
const UNI = new Map();
function unidade(forma) {
  let g = UNI.get(forma);
  if (g) return g;
  const [tipo, a, b] = forma.split(':');
  if (tipo === 'ico') g = new THREE.IcosahedronGeometry(1, Number(a));
  else if (tipo === 'sup') { // superelipsoide: esfera facetada empurrada para a caixa (tronco de bicho sem "gomos")
    g = new THREE.IcosahedronGeometry(1, Number(a)); const e = Number(b); const ps = g.attributes.position;
    for (let i = 0; i < ps.count; i++) for (let c = 0; c < 3; c++) { const v = ps.getComponent(i, c); ps.setComponent(i, c, Math.sign(v) * Math.pow(Math.abs(v), e)); }
  }
  else if (tipo === 'anel') { // superelipsoide em anéis ao longo de z (listras de zebra caem certinhas nas faces)
    const [, , , n] = forma.split(':');
    g = new THREE.SphereGeometry(1, Number(n), Number(a)); g.rotateX(Math.PI / 2); const e = Number(b); const ps = g.attributes.position;
    for (let i = 0; i < ps.count; i++) for (let c = 0; c < 3; c++) { const v = ps.getComponent(i, c); ps.setComponent(i, c, Math.sign(v) * Math.pow(Math.abs(v), e)); }
  }
  else if (tipo === 'cubo') g = new RoundedBoxGeometry(1, 1, 1, 1, Number(a || 0.18));
  else if (tipo === 'cil') g = new THREE.CylinderGeometry(Number(b), 1, 1, Number(a)); // topo (+y) = b × base
  else if (tipo === 'cone') g = new THREE.ConeGeometry(1, 1, Number(a));
  else if (tipo === 'toro') g = new THREE.TorusGeometry(1, Number(b), 4, Number(a), Math.PI * 1.5);
  else throw new Error(`forma desconhecida ${forma}`);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (g.index) g = g.toNonIndexed();
  g.computeVertexNormals();
  UNI.set(forma, g);
  return g;
}
// no leve (longe) as esferas perdem um nível e os detalhes pequenos somem
const LEVE = { 'ico:2': 'ico:1', 'ico:1': 'ico:0' };
const leveDe = (f) => LEVE[f] || (f.startsWith('sup:') ? f.replace(/^sup:\d/, 'sup:1') : f.startsWith('anel:') ? f.replace(/^anel:\d+/, 'anel:10').replace(/:\d+$/, ':8') : f);

// ---------- ruído com semente (pelagens) ----------
function hash3(x, y, z, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function ruido(x, y, z, s = 1) {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
  const fx = x - xi; const fy = y - yi; const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx); const v = fy * fy * (3 - 2 * fy); const w = fz * fz * (3 - 2 * fz);
  let r = 0;
  for (let i = 0; i < 8; i++) {
    const dx = i & 1; const dy = (i >> 1) & 1; const dz = (i >> 2) & 1;
    r += hash3(xi + dx, yi + dy, zi + dz, s) * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
  }
  return r;
}
const fbm = (x, y, z, s) => ruido(x, y, z, s) * 0.65 + ruido(x * 2.3, y * 2.3, z * 2.3, s + 7) * 0.35;

// Pelagem: função (x, y, z, parte) → cor, no espaço do animal (escala 1, pose de montagem).
// c: { base, barriga, meia, rosto, focinho, dorso, partes: {parte: cor}, malhas: {cor, esc, limiar}, listras: {cor, freq},
//      pintas: {cor, esc, raio}, alturaBarriga, alturaMeia }
function pelagem(c) {
  const sem = c.semente ?? 3;
  return (x, y, z, parte) => {
    if (c.partes?.[parte]) return c.partes[parte];
    let cor = c.base;
    if (c.dorso && y > (c.alturaDorso ?? 1e9) && (parte === 'corpo' || parte === 'pescoco')) cor = c.dorso;
    if (c.barriga && y < (c.alturaBarriga ?? -1e9) && (parte === 'corpo' || parte === 'pescoco')) cor = c.barriga;
    if (c.meia && parte === 'perna' && y < (c.alturaMeia ?? 0)) return c.meia;
    if (c.malhas && (!c.malhas.partes || c.malhas.partes.includes(parte))) {
      const e = c.malhas.esc ?? 2.2;
      if (fbm(x * e + 11, y * e * 0.8, z * e, sem) > (c.malhas.limiar ?? 0.56)) cor = c.malhas.cor;
    }
    if (c.listras && (!c.listras.partes || c.listras.partes.includes(parte)) && y > (c.listras.min ?? -1e9)) {
      const f = c.listras.freq ?? 14;
      const v = Math.sin(z * f + Math.sin(y * f * 0.5) * 0.9 + (ruido(x * 4, y * 4, z * 4, sem) - 0.5) * (c.listras.ruido ?? 2.2));
      if (v > (c.listras.limiar ?? 0.35)) cor = c.listras.cor;
    }
    if (c.pintas && (!c.pintas.partes || c.pintas.partes.includes(parte))) {
      const e = c.pintas.esc ?? 9; const X = x * e; const Y = y * e; const Z = z * e;
      const xi = Math.floor(X); const yi = Math.floor(Y); const zi = Math.floor(Z);
      let dmin = 9;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const px = xi + i + hash3(xi + i, yi + j, zi + k, sem); const py = yi + j + hash3(xi + i, yi + j, zi + k, sem + 1); const pz = zi + k + hash3(xi + i, yi + j, zi + k, sem + 2);
        dmin = Math.min(dmin, Math.hypot(X - px, Y - py, Z - pz));
      }
      if (dmin < (c.pintas.raio ?? 0.28)) cor = c.pintas.cor;
    }
    if (c.rosto && parte === 'cabeca' && z > (c.rostoZ ?? 1e9) && Math.abs(x) < (c.rostoX ?? 0.04)) cor = c.rosto;
    return cor;
  };
}

// ---------- montador: ossos + peças → uma SkinnedMesh ----------
const CORES = new Map();
const corLinear = (c) => { let x = CORES.get(c); if (!x) { x = new THREE.Color(c); CORES.set(c, x); } return x; };
const CACHE = new Map(); // chave|lod → { geo, caixa }
const ERGUE_N = 24;
const AJUSTES = new Map(); // chave|pose → apoio no chão medido na malha (pastar, deitado, passo)
const VM = new THREE.Vector3();
// ponto mais baixo da malha deformada pelos ossos (o animal ainda está sozinho, sem pai: mundo = local)
function minMalha(g, sm, fora = null) {
  g.updateMatrixWorld(true); sm.skeleton.update();
  const n = sm.geometry.attributes.position.count; let m = Infinity; const si = sm.geometry.attributes.skinIndex;
  for (let i = 0; i < n; i++) { if (fora && fora.has(si.getX(i))) continue; sm.getVertexPosition(i, VM).applyMatrix4(sm.matrixWorld); if (VM.y < m) m = VM.y; }
  return m;
}
const _m = new THREE.Matrix4(); const _q = new THREE.Quaternion(); const _e = new THREE.Euler(); const _v = new THREE.Vector3(); const _s = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

class Rig {
  constructor(g) { this.g = g; this.ossos = []; this.pecas = []; }
  osso(pai, x = 0, y = 0, z = 0, nome = '') {
    const b = new THREE.Group(); b.name = nome; b.position.set(x, y, z);
    (pai || this.g).add(b); this.ossos.push(b); return b;
  }
  // peça: forma unitária posta em pos/rot/esc dentro do osso; cor = texto ou função (x,y,z) no espaço do animal
  p(osso, forma, pos, esc, cor, { rot = null, det = false, base = null } = {}) {
    const m = new THREE.Matrix4().compose(_v.fromArray(pos), rot ? _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])) : _q.identity(), _s.fromArray(esc));
    if (base) m.premultiply(base);
    this.pecas.push({ osso, forma, m, cor, det });
  }
  // tronco de cone de a até b (raios rA em a, rB em b)
  seg(osso, a, b, rA, rB, cor, { lados = 6, det = false } = {}) {
    const va = new THREE.Vector3(...a); const d = new THREE.Vector3(...b).sub(va); const L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize());
    const m = new THREE.Matrix4().compose(va.addScaledVector(d, 0.5), q, new THREE.Vector3(rA, L, rA));
    this.pecas.push({ osso, forma: `cil:${lados}:${(rB / rA).toFixed(2)}`, m, cor, det });
  }
  geometria(chave, leve) {
    const ck = `${chave}|${leve ? 'leve' : 'cheio'}`;
    let c = CACHE.get(ck);
    if (c) return c;
    this.g.updateMatrixWorld(true);
    const raiz = this.ossos[0];
    const inv = new THREE.Matrix4().copy(raiz.matrixWorld).invert();
    const rel = this.ossos.map((o) => new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const idx = new Map(this.ossos.map((o, i) => [o, i]));
    const P = []; const N = []; const C = []; const S = [];
    const caixa = new THREE.Box3(); const pt = new THREE.Vector3(); const mt = new THREE.Matrix4(); const nm = new THREE.Matrix3();
    for (const pc of this.pecas) {
      if (leve && pc.det) continue;
      const forma = leve ? leveDe(pc.forma) : pc.forma;
      const u = unidade(forma);
      const pos = u.attributes.position.array; const nor = u.attributes.normal.array;
      const bi = idx.get(pc.osso);
      nm.getNormalMatrix(pc.m);
      mt.multiplyMatrices(rel[bi], pc.m);
      const n0 = P.length / 3;
      for (let i = 0; i < pos.length; i += 3) {
        pt.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(pc.m); P.push(pt.x, pt.y, pt.z);
        pt.set(nor[i], nor[i + 1], nor[i + 2]).applyMatrix3(nm).normalize(); N.push(pt.x, pt.y, pt.z);
        pt.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(mt); caixa.expandByPoint(pt);
        S.push(bi);
      }
      // espelhado: mantém a face para fora
      if (pc.m.determinant() < 0) for (let i = n0; i < P.length / 3; i += 3) for (const A of [P, N]) for (let k = 0; k < 3; k++) { const t = A[(i + 1) * 3 + k]; A[(i + 1) * 3 + k] = A[(i + 2) * 3 + k]; A[(i + 2) * 3 + k] = t; }
      // cor por face (centro da face no espaço do animal): a pelagem fica em retalhos low-poly
      for (let f = 0; f < pos.length / 9; f++) {
        let cor = pc.cor;
        if (typeof cor === 'function') {
          pt.set((pos[f * 9] + pos[f * 9 + 3] + pos[f * 9 + 6]) / 3, (pos[f * 9 + 1] + pos[f * 9 + 4] + pos[f * 9 + 7]) / 3, (pos[f * 9 + 2] + pos[f * 9 + 5] + pos[f * 9 + 8]) / 3).applyMatrix4(mt);
          cor = cor(pt.x, pt.y, pt.z);
        }
        const cl = corLinear(cor);
        for (let k = 0; k < 3; k++) C.push(cl.r, cl.g, cl.b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    const si = new Uint16Array(S.length * 4); const sw = new Float32Array(S.length * 4);
    S.forEach((b, i) => { si[i * 4] = b; sw[i * 4] = 1; });
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    geo.name = `animal72:${ck}`;
    compartilhar(geo);
    c = { geo, caixa };
    CACHE.set(ck, c);
    return c;
  }
  finalizar(chave) {
    const { geo, caixa } = this.geometria(chave, false);
    const sm = new THREE.SkinnedMesh(geo, MAT);
    sm.name = 'animal72';
    const sk = new THREE.Skeleton(this.ossos, this.ossos.map(() => new THREE.Matrix4()));
    this.g.add(sm);
    sm.bind(sk, new THREE.Matrix4());
    // caixa da pose de montagem (com a escala e a altura da raiz); a esfera ganha folga para patas, pescoço e asas
    const raiz = this.ossos[0];
    raiz.updateMatrix();
    sm.boundingBox = caixa.clone().applyMatrix4(raiz.matrix);
    sm.boundingSphere = sm.boundingBox.getBoundingSphere(new THREE.Sphere());
    sm.boundingSphere.radius *= 1.35;
    const ud = this.g.userData;
    ud.animal72 = { chave, ossos: this.ossos.length, triangulos: geo.attributes.position.count / 3 };
    ud.lodAnimal = { malha: sm, leve: () => this.geometria(chave, true).geo, cheia: geo, dist: 26 * Math.max(0.5, Math.cbrt(Math.max(caixa.max.x - caixa.min.x, caixa.max.y - caixa.min.y, caixa.max.z - caixa.min.z) * (raiz.scale.x || 1))) };
    return sm;
  }
}

// olhos: esclera, íris, pupila e brilho num osso só (piscar = escala y do osso)
function olhos(R, cab, o) {
  const ob = R.osso(cab, 0, o.y, o.z, 'olhos');
  const r = o.r;
  for (const s of [-1, 1]) {
    const base = new THREE.Matrix4().compose(new THREE.Vector3(s * o.x, 0, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.inclina ?? 0, s * (o.yaw ?? 0.35), 0)), new THREE.Vector3(1, 1, 1));
    R.p(ob, 'ico:1', [0, 0, 0], [r, r, r * 0.78], o.esclera || '#fbfaf3', { base });
    if (o.iris) R.p(ob, 'ico:1', [0, 0, r * 0.5], [r * 0.66, r * 0.66, r * 0.36], o.iris, { base });
    const pz = o.iris ? 0.6 : 0.5;
    R.p(ob, 'ico:1', [0, 0, r * pz], o.fenda ? [r * 0.16, r * 0.56, r * 0.34] : [r * (o.iris ? 0.36 : 0.6), r * (o.iris ? 0.38 : 0.62), r * 0.36], o.pupila || '#141414', { base });
    R.p(ob, 'ico:0', [r * 0.22, r * 0.26, r * 0.86], [r * 0.17, r * 0.17, r * 0.1], '#ffffff', { base, det: true });
  }
  return ob;
}

// ---------- tempo: funções puras ----------
const piscar = (t, f) => { const u = ((t + f * 1.37) % 3.9 + 3.9) % 3.9; return u < 0.16 ? 1 - Math.sin((u / 0.16) * Math.PI) * 0.92 : 1; };
const tremer = (t, f) => { const a = Math.max(0, Math.sin(t * 0.83 + f * 2.1)); return Math.pow(a, 14) * Math.sin(t * 31) * 0.35; };
const liso = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
// ciclo "fica / vai / fica" em [0,1]: ida e volta suaves, com tempo parado nos extremos
const ciclo = (t, per, f, fracaoBaixo = 0.55) => { const u = (((t / per + f) % 1) + 1) % 1; const sobe = 0.12; if (u < sobe) return liso(u / sobe); if (u < sobe + fracaoBaixo) return 1; if (u < 2 * sobe + fracaoBaixo) return 1 - liso((u - sobe - fracaoBaixo) / sobe); return 0; };

// =====================================================================================
// QUADRÚPEDES
// =====================================================================================
// o: L, H, W, perna, pelo (função), grossura, casco|pata, pescoco {comp, ang, r0, r1, y}, cabeca(R, cab, o, cp) → info,
//    cauda {tipo, comp}, peito, anca, passo, abana, crina, la, corcova
function quad72(g, o, p, chave) {
  const k = p.escala ?? 1; const fase = p.fase ?? 0;
  const R = new Rig(g);
  const raiz = R.osso(null, 0, 0, 0, 'raiz'); raiz.scale.setScalar(k);
  const { L, H, W, perna } = o;
  const yC = perna + H / 2; const zq = -L * 0.3; const zc = -zq;
  const corpo = R.osso(raiz, 0, yC, zq, 'corpo');
  const cp = (parte) => (x, y, z) => o.pelo(x, y, z, parte);
  // tronco: barriga + peito + anca (três elipsoides que se cruzam: a silhueta tem ombro, cintura e garupa)
  const pe = o.peito ?? 1; const an = o.anca ?? 1;
  const tronco = R.osso(corpo, 0, 0, zc, 'tronco');
  const qd = o.quadrado ?? 0.68;
  R.p(tronco, o.troncoAneis ? `anel:${o.troncoAneis}:${qd}:14` : `sup:${o.detalheTronco ?? 2}:${qd}`, [0, 0, 0], [W * 0.5, H * 0.5 * (o.barrigaCai ?? 1), L * 0.5], cp('corpo'));
  if (pe > 1) R.p(tronco, 'ico:2', [0, H * 0.06, L * 0.24], [W * 0.5 * pe, H * 0.5 * pe, L * 0.26], cp('corpo'));
  if (an > 1) R.p(tronco, 'ico:2', [0, H * 0.06, -L * 0.25], [W * 0.5 * an, H * 0.5 * an, L * 0.24], cp('corpo'));
  if (o.la) for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU * 3; const zz = L * (0.36 - (i / 13) * 0.72); R.p(tronco, 'ico:1', [Math.cos(a) * W * 0.28, H * (0.18 + Math.sin(a) * 0.12), zz], [W * 0.3, H * 0.3, L * 0.16], cp('la')); }
  if (o.corcova) R.p(tronco, 'ico:1', [0, H * 0.48, L * 0.28], [W * 0.3, H * 0.32, L * 0.16], cp('corpo'));
  // patas: coxa (pivô no ombro/quadril) e canela (pivô no joelho)
  const patas = [];
  const gr = o.grossura ?? 0.16;
  for (const [sx, frente, off] of [[-1, false, 0], [-1, true, 0.25], [1, false, 0.5], [1, true, 0.75]]) {
    const zl = frente ? zc + L * 0.31 : zc - L * 0.3; const yl = -H * 0.08;
    const len = yC + yl; const l2 = perna * (o.joelho ?? 0.5); const l1 = len - l2;
    const coxa = R.osso(corpo, sx * W * 0.28, yl, zl, 'coxa');
    const canela = R.osso(coxa, 0, -l1, 0, 'canela');
    const r0 = Math.max(0.025, Math.min(W, L) * gr) * (frente ? 1 : 1.08); const r1 = r0 * 0.72; const r2 = r0 * 0.58;
    R.seg(coxa, [0, 0, 0], [0, -l1, 0], r0, r1, cp('perna'));
    if (!frente) R.p(coxa, 'ico:1', [0, -l1 * 0.18, -r0 * 0.2], [r0 * 1.25, l1 * 0.42, r0 * 1.5], cp('corpo')); // coxa/garupa
    else R.p(coxa, 'ico:1', [0, -l1 * 0.12, r0 * 0.1], [r0 * 1.15, l1 * 0.36, r0 * 1.25], cp('corpo')); // paleta
    R.p(canela, 'ico:0', [0, 0, 0], [r1 * 1.08, r1 * 1.1, r1 * 1.08], cp('perna'));
    if (o.pata) {
      const hp = Math.max(0.018, r2 * 0.9);
      R.seg(canela, [0, 0, 0], [0, -l2 + hp, 0], r1, r2, cp('perna'));
      R.p(canela, 'ico:1', [0, -l2 + 0.004 + hp * 0.5, r2 * 0.45], [r2 * 1.25, hp * 0.5, r2 * 1.7], cp('pata'));
    } else {
      const hc = Math.max(0.03, perna * 0.11);
      R.seg(canela, [0, 0, 0], [0, -l2 + hc, 0], r1, r2, cp('perna'));
      R.seg(canela, [0, -l2 + hc, 0.004], [0, -l2 + 0.004, 0.012], r2 * 1.1, r2 * 1.32, o.casco || '#3a2a20', { lados: 7 });
      if (o.tufoPata) R.p(canela, 'ico:0', [0, -l2 + hc * 1.3, 0], [r2 * 1.35, hc * 0.7, r2 * 1.35], o.tufoPata, { det: true });
    }
    patas.push({ coxa, canela, frente, off, sx, l1, l2 });
  }
  // pescoço e cabeça
  const pc = o.pescoco;
  const pes = R.osso(corpo, 0, H * (pc.y ?? 0.22), zc + L * (pc.z ?? 0.4), 'pescoco');
  pes.rotation.x = pc.ang;
  R.seg(pes, [0, -pc.comp * 0.25, 0], [0, pc.comp, 0], pc.r0, pc.r1, cp('pescoco'), { lados: 7 });
  if (o.crina) for (let i = 0; i < 6; i++) R.p(pes, 'cubo:0.3', [0, pc.comp * (0.05 + i * 0.17), -pc.r1 * 0.85], [pc.r1 * 0.45, pc.comp * 0.2, pc.r1 * 0.7], o.crina, { rot: [0.25, 0, 0] });
  if (o.barbela) R.p(pes, 'ico:1', [0, pc.comp * 0.25, pc.r0 * 0.55], [pc.r0 * 0.45, pc.comp * 0.55, pc.r0 * 0.5], cp('pescoco'));
  const cab = R.osso(pes, 0, pc.comp, 0, 'cabeca');
  cab.rotation.x = -pc.ang + (o.inclinaCabeca ?? 0.15);
  const ci = o.cabeca(R, cab, o, cp);
  // cauda (duas juntas)
  const ct = o.cauda;
  const c1 = R.osso(corpo, 0, H * (ct.y ?? 0.3), zc - L * 0.48, 'cauda');
  c1.rotation.x = ct.ang ?? -2.5;
  const c2 = R.osso(c1, 0, ct.comp * 0.5, 0, 'cauda2');
  c2.rotation.x = ct.curva ?? 0;
  const cr = ct.r ?? 0.03;
  if (ct.tipo === 'enrolada') { R.p(c1, 'toro:8:0.32', [0, ct.comp * 0.25, -0.02], [ct.comp * 0.32, ct.comp * 0.32, ct.comp * 0.32], cp('cauda'), { rot: [0, Math.PI / 2, 0] }); }
  else if (ct.tipo === 'pompom') R.p(c1, 'ico:1', [0, ct.comp * 0.2, 0], [ct.comp * 0.5, ct.comp * 0.5, ct.comp * 0.45], cp('cauda'));
  else {
    R.seg(c1, [0, 0, 0], [0, ct.comp * 0.52, 0], cr, cr * 0.85, cp('cauda'), { lados: 5 });
    R.seg(c2, [0, 0, 0], [0, ct.comp * 0.5, 0], cr * 0.85, cr * (ct.tipo === 'peluda' ? 1.3 : 0.55), cp('cauda'), { lados: 5 });
    if (ct.tipo === 'tufo') R.p(c2, 'ico:1', [0, ct.comp * 0.52, 0], [cr * 1.8, ct.comp * 0.16, cr * 1.8], ct.tufo || '#2a1d14');
    if (ct.tipo === 'crina') { R.seg(c1, [0, ct.comp * 0.25, 0], [0, ct.comp * 0.55, -0.02], cr * 1.6, cr * 2.2, ct.cor || cp('cauda'), { lados: 6 }); R.seg(c2, [0, 0, 0], [0, ct.comp * 0.55, 0], cr * 2.2, cr * 1.2, ct.cor || cp('cauda'), { lados: 6 }); }
    if (ct.tipo === 'peluda') R.p(c2, 'ico:1', [0, ct.comp * 0.35, 0], [cr * 1.7, ct.comp * 0.3, cr * 1.7], cp('cauda'));
  }
  const sm = R.finalizar(chave);

  // ---------- poses ----------
  const comp = { deitado: 'descansar', deitar: 'descansar', sentado: 'sentar', pastando: 'pastar' }[p.comportamento] || p.comportamento || 'normal';
  const passo = o.passo ?? Math.max(0.45, perna * 2.1);
  const ang0 = pc.ang; const cab0 = cab.rotation.x;
  // pastar: ângulo do pescoço que leva o focinho a ~6 cm do chão (medido na montagem)
  let angPasto = ang0 + 1.2;
  if (ci?.focinho) {
    const ponta = ci.focinho; const w = new THREE.Vector3();
    for (let a = ang0; a < ang0 + 2.6; a += 0.04) {
      pes.rotation.x = a; cab.rotation.x = cab0 + (a - ang0) * 0.35; g.updateMatrixWorld(true);
      w.copy(ponta).applyMatrix4(cab.matrixWorld); angPasto = a;
      if (w.y < 0.06 * k + (ci.raioFocinho ?? 0.03) * k) break;
    }
    // orelhas compridas, bochechas e chifres também não podem entrar no chão: recua o pescoço até tudo ficar acima
    if (comp === 'pastar') {
      const ch = `${chave}|pasto`;
      if (AJUSTES.has(ch)) angPasto = AJUSTES.get(ch);
      else {
        const pose = (a) => { pes.rotation.x = a; cab.rotation.x = cab0 + (a - ang0) * 0.35; return minMalha(g, sm); };
        while (angPasto > ang0 && pose(angPasto) < 0.006) angPasto -= 0.03;
        AJUSTES.set(ch, angPasto);
      }
    }
    pes.rotation.x = ang0; cab.rotation.x = cab0;
  }
  // sentar: o corpo gira no quadril até as patas da frente ficarem retas no chão
  const sentar = { desce: 0, giro: 0 };
  if (comp === 'sentar') {
    const fr = patas.find((x) => x.frente); const len = fr.l1 + fr.l2;
    const dz = fr.coxa.position.z; const dy = fr.coxa.position.y;
    sentar.desce = perna * 0.78;
    for (let a = 0; a > -1.2; a -= 0.01) {
      const yOmbro = yC - sentar.desce + dy * Math.cos(a) + dz * Math.sin(-a);
      sentar.giro = a; if (yOmbro >= len - 0.005) break;
    }
  }
  const pose = { dist: 0 };
  let ergue = null; // quanto subir o corpo em cada fase do passo para o casco/pata que gira não entrar no chão
  let desceDeitado = perna * 0.86 * k;
  const aplicarPatas = (d) => {
    const amp = Math.min(1, d * 4);
    const fi = (d / passo) * TAU;
    for (const pt of patas) {
      const psi = fi + pt.off * TAU;
      const quad = Math.sin(psi) * 0.42 * amp;
      const ergue = Math.max(0, -Math.cos(psi)) * amp; // fase de balanço: pata no ar
      pt.coxa.rotation.set(quad - ergue * 0.12, 0, 0);
      pt.canela.rotation.set(ergue * (pt.frente ? 0.95 : 0.55), 0, 0);
    }
    raiz.position.y = Math.abs(Math.sin(fi * 2)) * perna * 0.025 * amp * k;
    if (ergue) { const u = ((fi / TAU) % 1 + 1) % 1 * ERGUE_N; const i0 = Math.floor(u) % ERGUE_N; const fr = u - Math.floor(u); raiz.position.y += (ergue[i0] * (1 - fr) + ergue[(i0 + 1) % ERGUE_N] * fr) * amp; }
    corpo.rotation.z = Math.sin(fi) * 0.025 * amp;
    pose.balanco = Math.sin(fi * 2) * 0.05 * amp;
  };
  g.userData.andar = (d) => {
    pose.dist = d;
    if (comp === 'sentar' || comp === 'descansar') return;
    aplicarPatas(d);
    pes.rotation.x += pose.balanco;
  };
  g.userData.update = (t) => {
    const f = fase;
    const resp = Math.sin(t * (comp === 'descansar' ? 1.4 : 1.9) + f) * 0.014;
    tronco.scale.set(1 + resp, 1 + resp * 0.8, 1 + resp * 0.3);
    corpo.position.set(0, yC, zq); corpo.rotation.set(0, 0, 0);
    raiz.position.y = 0;
    ci.olhos.scale.y = piscar(t, f);
    for (const [i, orl] of ci.orelhas.entries()) { orl.rotation.copy(orl.userData.r0); orl.rotation.z += tremer(t, f + i * 0.7) * (i ? -1 : 1); }
    // cabeça olha em volta
    pes.rotation.set(ang0 + Math.sin(t * 0.9 + f) * 0.04, Math.sin(t * 0.37 + f * 1.7) * 0.18, 0);
    cab.rotation.set(cab0, Math.sin(t * 0.61 + f) * 0.22, 0);
    if (ci.boca) ci.boca.rotation.x = 0;
    // rabo
    const ab = o.abana ?? 2;
    c1.rotation.set(ct.ang ?? -2.5, 0, 0); c2.rotation.set(ct.curva ?? 0, 0, 0);
    if (ct.tipo !== 'enrolada' && ct.tipo !== 'pompom') {
      if (ab > 6) { c1.rotation.z = Math.sin(t * ab + f) * 0.55; c2.rotation.z = Math.sin(t * ab + f - 0.8) * 0.4; }
      else { const sw = Math.pow(Math.max(0, Math.sin(t * 0.7 + f * 3)), 3); c1.rotation.z = Math.sin(t * ab * 1.6 + f) * (0.12 + sw * 0.45); c2.rotation.z = Math.sin(t * ab * 1.6 + f - 0.9) * (0.1 + sw * 0.5); }
    } else c1.rotation.z = Math.sin(t * 5 + f) * 0.2;
    if (comp === 'pastar') {
      const b = ciclo(t, 7.5, f * 0.37, 0.58);
      pes.rotation.x = ang0 + (angPasto - ang0) * b + Math.sin(t * 0.9 + f) * 0.03 * (1 - b);
      pes.rotation.y *= 1 - b; cab.rotation.y *= 1 - b * 0.7;
      cab.rotation.x = cab0 + (angPasto - ang0) * 0.35 * b;
      if (ci.boca) ci.boca.rotation.x = b * (0.1 + Math.sin(t * 9) * 0.1);
      if (b > 0.9) cab.rotation.z = Math.sin(t * 4.5) * 0.06; // arranca o capim
    } else if (comp === 'descansar') {
      raiz.position.y = -desceDeitado;
      for (const pt of patas) {
        pt.coxa.rotation.set(pt.frente ? -1.42 : 1.38, 0, pt.sx * 0.12);
        pt.canela.rotation.set(pt.frente ? 2.75 : -2.6, 0, 0);
      }
      pes.rotation.x = ang0 + 0.25 * (o.pata ? 0.6 : 1); cab.rotation.x = cab0 - 0.15;
      if (o.pata) { c1.rotation.x = -1.7; c2.rotation.x = 0.25; c1.rotation.z *= 0.4; c2.rotation.z *= 0.4; } // rabo deitado no chão
      else { c1.rotation.x = -1.95; c2.rotation.x = 0.35; c1.rotation.z *= 0.3; c2.rotation.z *= 0.3; } // rabo caído atrás
      if (!o.pata) for (const pt of patas) if (!pt.frente) { pt.coxa.rotation.set(1.25, 0, pt.sx * 0.22); pt.canela.rotation.set(-2.75, 0, 0); } // casco dobrado sob a barriga
      if (o.pata) { for (const pt of patas) if (pt.frente) { pt.coxa.rotation.x = -1.48; pt.canela.rotation.x = 0.1; } }
    } else if (comp === 'sentar') {
      raiz.position.y = -sentar.desce * k;
      corpo.rotation.x = sentar.giro;
      for (const pt of patas) {
        if (pt.frente) { pt.coxa.rotation.set(-sentar.giro, 0, 0); pt.canela.rotation.set(0, 0, 0); }
        else { pt.coxa.rotation.set(-1.25 - sentar.giro * 0.2, 0, pt.sx * 0.18); pt.canela.rotation.set(2.25, 0, 0); }
      }
      pes.rotation.x = ang0 - sentar.giro * 0.55 + Math.sin(t * 0.9 + f) * 0.03;
      cab.rotation.x = cab0 + sentar.giro * 0.4;
      if (ci.boca && o.ofega) ci.boca.rotation.x = 0.16 + Math.sin(t * 7) * 0.06; // ofegante, língua de fora
    }
    if (comp !== 'sentar' && comp !== 'descansar') aplicarPatas(pose.dist);
  };
  // apoio no chão medido na própria malha (uma vez por modelo): deitado encosta a barriga/patas no chão; andando,
  // o corpo sobe o tanto que cada fase do passo pediria para nada atravessar o chão
  if (comp === 'descansar') {
    const ch = `${chave}|deitado`;
    if (!AJUSTES.has(ch)) { desceDeitado = 0; let m = Infinity; const rabo = new Set([c1, c2].map((b) => sm.skeleton.bones.indexOf(b))); // o rabo se ajeita sozinho
      for (const t of [0, 1.1, 2.2, 3.4]) { g.userData.update(t); m = Math.min(m, minMalha(g, sm, rabo)); } AJUSTES.set(ch, m - 0.002); }
    desceDeitado = AJUSTES.get(ch);
  } else if (comp !== 'sentar') {
    const ch = `${chave}|passo`;
    if (!AJUSTES.has(ch)) {
      const tab = new Float32Array(ERGUE_N); const voltas = Math.ceil(0.25 / passo);
      for (let i = 0; i < ERGUE_N; i++) { g.userData.update(0); aplicarPatas(passo * (voltas + i / ERGUE_N)); tab[i] = Math.max(0, 0.002 - minMalha(g, sm)); }
      AJUSTES.set(ch, tab.some((v) => v > 0) ? tab : null);
    }
    ergue = AJUSTES.get(ch);
  }
  g.userData.update(0);
  g.userData.mexemAnimal = true;
}

// ---------- cabeças ----------
const orelha = (R, cab, s, pos, r0) => { const o = R.osso(cab, s * pos[0], pos[1], pos[2], 'orelha'); o.rotation.set(...r0); o.userData.r0 = o.rotation.clone(); return o; };
// boi/vaca/cabra/ovelha
function cabecaBovino(R, cab, o, cp) {
  const [w, h, d] = o.cab; // largura, altura, comprimento
  R.p(cab, 'ico:2', [0, -h * 0.05, d * 0.18], [w * 0.5, h * 0.5, d * 0.42], cp('cabeca'));
  R.p(cab, 'cubo:0.35', [0, -h * 0.28, d * 0.62], [w * 0.82, h * 0.5, d * 0.36], o.focinho || cp('focinho'));
  for (const s of [-1, 1]) R.p(cab, 'ico:0', [s * w * 0.17, -h * 0.2, d * 0.8], [w * 0.07, h * 0.07, 0.02], o.narina || '#3b2520', { det: true });
  const boca = R.osso(cab, 0, -h * 0.48, d * 0.5, 'boca');
  R.p(boca, 'cubo:0.35', [0, 0, d * 0.08], [w * 0.62, h * 0.14, d * 0.26], o.focinho || cp('focinho'));
  const ol = olhos(R, cab, { x: w * 0.36, y: h * 0.1, z: d * 0.42, r: Math.max(0.03, w * 0.13), yaw: 0.55, iris: o.iris || '#3a2618' });
  const orelhas = [];
  for (const s of [-1, 1]) {
    const or = orelha(R, cab, s, [w * 0.45, h * 0.18, d * 0.05], [0, 0, s * -(o.orelhaCai ?? 0.25)]);
    R.p(or, 'ico:1', [s * w * 0.22, 0, 0], [w * 0.24, h * 0.09, d * 0.15], cp('orelha'));
    R.p(or, 'ico:1', [s * w * 0.24, 0, d * 0.035], [w * 0.17, h * 0.05, d * 0.1], o.orelhaDentro || '#e9a6a6', { det: true });
    orelhas.push(or);
  }
  if (o.chifres === 'curtos') for (const s of [-1, 1]) R.seg(cab, [s * w * 0.3, h * 0.32, d * 0.02], [s * w * 0.55, h * 0.62, d * 0.1], w * 0.07, w * 0.025, o.corChifre || '#efe2c4', { lados: 6 });
  if (o.chifres === 'longos') for (const s of [-1, 1]) { R.seg(cab, [s * w * 0.3, h * 0.3, d * 0.02], [s * w * 0.95, h * 0.45, d * 0.08], w * 0.08, w * 0.05, o.corChifre || '#efe2c4', { lados: 6 }); R.seg(cab, [s * w * 0.95, h * 0.45, d * 0.08], [s * w * 1.15, h * 0.85, d * 0.04], w * 0.05, w * 0.018, o.corChifre || '#efe2c4', { lados: 6 }); }
  if (o.chifres === 'cabra') for (const s of [-1, 1]) { R.seg(cab, [s * w * 0.18, h * 0.38, d * 0.12], [s * w * 0.24, h * 0.78, -d * 0.12], w * 0.07, w * 0.05, o.corChifre || '#8d7b6a', { lados: 5 }); R.seg(cab, [s * w * 0.24, h * 0.78, -d * 0.12], [s * w * 0.3, h * 0.72, -d * 0.4], w * 0.05, w * 0.015, o.corChifre || '#8d7b6a', { lados: 5 }); }
  if (o.topete) R.p(cab, 'ico:1', [0, h * 0.42, d * 0.12], [w * 0.36, h * 0.18, d * 0.18], o.topete);
  if (o.barba) R.seg(boca, [0, -h * 0.02, d * 0.05], [0, -h * 0.38, -d * 0.02], w * 0.12, w * 0.03, o.barba, { lados: 5 });
  return { olhos: ol, orelhas, boca, focinho: new THREE.Vector3(0, -h * 0.5, d * 0.78), raioFocinho: h * 0.1 };
}
// cavalo/burro/zebra
function cabecaCavalo(R, cab, o, cp) {
  const [w, h, d] = o.cab;
  R.p(cab, 'ico:2', [0, 0, d * 0.12], [w * 0.5, h * 0.48, d * 0.3], cp('cabeca'));
  R.seg(cab, [0, -h * 0.06, d * 0.1], [0, -h * 0.2, d * 0.85], w * 0.42, w * 0.36, cp('cabeca'), { lados: 7 });
  R.p(cab, 'ico:1', [0, -h * 0.3, d * 0.85], [w * 0.38, h * 0.26, d * 0.14], o.focinho || cp('focinho'));
  for (const s of [-1, 1]) R.p(cab, 'ico:0', [s * w * 0.17, -h * 0.26, d * 0.97], [w * 0.07, h * 0.06, 0.02], '#2a1c16', { det: true });
  const boca = R.osso(cab, 0, -h * 0.42, d * 0.6, 'boca');
  R.p(boca, 'ico:1', [0, 0, d * 0.15], [w * 0.3, h * 0.12, d * 0.2], o.focinho || cp('focinho'));
  const ol = olhos(R, cab, { x: w * 0.38, y: h * 0.12, z: d * 0.2, r: Math.max(0.03, w * 0.16), yaw: 0.6, iris: '#2b1a10' });
  const orelhas = [];
  for (const s of [-1, 1]) {
    const or = orelha(R, cab, s, [w * 0.24, h * 0.38, -d * 0.04], [-0.1, 0, s * -0.2]);
    R.p(or, 'cone:4', [0, (o.orelhaComp ?? h * 0.42) * 0.5, 0], [w * 0.13, o.orelhaComp ?? h * 0.42, w * 0.08], cp('orelha'));
    orelhas.push(or);
  }
  if (o.franja) R.p(cab, 'cubo:0.3', [0, h * 0.4, d * 0.1], [w * 0.3, h * 0.24, d * 0.16], o.franja, { rot: [0.5, 0, 0] });
  return { olhos: ol, orelhas, boca, focinho: new THREE.Vector3(0, -h * 0.42, d * 0.92), raioFocinho: h * 0.1 };
}
// cachorro
function cabecaCao(R, cab, o, cp) {
  const [w, h, d] = o.cab;
  R.p(cab, 'ico:2', [0, h * 0.06, d * 0.1], [w * 0.5, h * 0.5, d * 0.44], cp('cabeca'));
  const sf = o.focinhoComp ?? 0.5;
  R.p(cab, 'cubo:0.4', [0, -h * 0.14, d * (0.38 + sf * 0.4)], [w * 0.5, h * 0.38, d * sf], o.focinho || cp('focinho'));
  R.p(cab, 'ico:1', [0, -h * 0.02, d * (0.38 + sf * 0.88)], [w * 0.15, h * 0.11, d * 0.09], '#1b1715');
  const boca = R.osso(cab, 0, -h * 0.3, d * 0.38, 'boca');
  R.p(boca, 'cubo:0.4', [0, -h * 0.02, d * sf * 0.42], [w * 0.4, h * 0.12, d * sf * 0.8], o.focinho || cp('focinho'));
  R.p(boca, 'ico:1', [0, h * 0.02, d * sf * 0.62], [w * 0.15, h * 0.04, d * sf * 0.4], '#e8788a', { det: false });
  const ol = olhos(R, cab, { x: w * 0.25, y: h * 0.2, z: d * 0.42, r: Math.max(0.022, w * 0.14), yaw: 0.3, iris: o.iris || '#4a2c17' });
  const orelhas = [];
  for (const s of [-1, 1]) {
    if (o.orelhas === 'pontuda') {
      const or = orelha(R, cab, s, [w * 0.3, h * 0.42, -d * 0.02], [0, 0, s * -0.22]);
      R.p(or, 'cone:4', [0, h * 0.22, 0], [w * 0.17, h * 0.45, w * 0.08], cp('orelha'), { rot: [0, Math.PI / 4, 0] });
      orelhas.push(or);
    } else {
      const or = orelha(R, cab, s, [w * 0.42, h * 0.32, -d * 0.02], [0, 0, s * 0.35]);
      R.p(or, 'ico:1', [s * w * 0.06, -h * 0.32, 0], [w * 0.1, h * 0.38, d * 0.2], cp('orelha'));
      orelhas.push(or);
    }
  }
  return { olhos: ol, orelhas, boca, focinho: new THREE.Vector3(0, -h * 0.2, d * (0.38 + sf * 0.88)), raioFocinho: h * 0.15 };
}
// gato, coelho
function cabecaGato(R, cab, o, cp) {
  const [w, h, d] = o.cab;
  R.p(cab, 'ico:2', [0, h * 0.05, d * 0.12], [w * 0.5, h * 0.46, d * 0.44], cp('cabeca'));
  R.p(cab, 'ico:1', [0, -h * 0.12, d * 0.48], [w * 0.28, h * 0.2, d * 0.18], o.focinho || cp('focinho'));
  R.p(cab, 'ico:0', [0, -h * 0.04, d * 0.63], [w * 0.06, h * 0.045, 0.012], o.nariz || '#e58a99');
  const boca = R.osso(cab, 0, -h * 0.24, d * 0.4, 'boca');
  R.p(boca, 'ico:1', [0, 0, d * 0.05], [w * 0.16, h * 0.07, d * 0.12], o.focinho || cp('focinho'));
  for (const s of [-1, 1]) for (const a of [-0.12, 0.12]) R.seg(cab, [s * w * 0.18, -h * 0.1, d * 0.55], [s * w * 0.62, -h * 0.1 + a * h, d * 0.5], 0.0045, 0.003, '#f4f4f4', { lados: 3, det: true });
  const ol = olhos(R, cab, { x: w * 0.23, y: h * 0.1, z: d * 0.43, r: Math.max(0.018, w * 0.15), yaw: 0.25, iris: o.iris || '#8bc34a', fenda: !o.coelho });
  const orelhas = [];
  for (const s of [-1, 1]) {
    const or = orelha(R, cab, s, [w * (o.coelho ? 0.16 : 0.3), h * 0.38, -d * 0.04], [o.coelho ? -0.25 : 0, 0, s * -(o.coelho ? 0.12 : 0.2)]);
    const oh = o.coelho ? h * 1.25 : h * 0.5;
    if (o.coelho) { R.p(or, 'ico:1', [0, oh * 0.5, 0], [w * 0.13, oh * 0.5, w * 0.06], cp('orelha')); R.p(or, 'ico:1', [0, oh * 0.5, w * 0.03], [w * 0.08, oh * 0.4, w * 0.04], '#f1b8c2', { det: true }); }
    else { R.p(or, 'cone:4', [0, oh * 0.5, 0], [w * 0.2, oh, w * 0.09], cp('orelha'), { rot: [0, Math.PI / 4, 0] }); R.p(or, 'cone:4', [0, oh * 0.42, w * 0.035], [w * 0.12, oh * 0.7, w * 0.05], '#f1b0bc', { rot: [0, Math.PI / 4, 0], det: true }); }
    orelhas.push(or);
  }
  return { olhos: ol, orelhas, boca, focinho: new THREE.Vector3(0, -h * 0.2, d * 0.6), raioFocinho: h * 0.12 };
}
// porco
function cabecaPorco(R, cab, o, cp) {
  const [w, h, d] = o.cab;
  R.p(cab, 'ico:2', [0, 0, d * 0.15], [w * 0.5, h * 0.5, d * 0.45], cp('cabeca'));
  R.seg(cab, [0, -h * 0.12, d * 0.5], [0, -h * 0.12, d * 0.74], w * 0.24, w * 0.22, o.focinho || cp('focinho'), { lados: 9 });
  for (const s of [-1, 1]) R.p(cab, 'ico:0', [s * w * 0.08, -h * 0.12, d * 0.745], [w * 0.05, h * 0.07, 0.012], '#8c4256');
  const boca = R.osso(cab, 0, -h * 0.36, d * 0.45, 'boca');
  R.p(boca, 'ico:1', [0, 0, d * 0.08], [w * 0.26, h * 0.08, d * 0.16], cp('cabeca'));
  const ol = olhos(R, cab, { x: w * 0.24, y: h * 0.14, z: d * 0.5, r: Math.max(0.025, w * 0.1), yaw: 0.25, iris: '#2b1d17' });
  const orelhas = [];
  for (const s of [-1, 1]) {
    const or = orelha(R, cab, s, [w * 0.32, h * 0.38, d * 0.1], [0.75, 0, s * -0.35]);
    R.p(or, 'cone:4', [0, h * 0.18, 0], [w * 0.22, h * 0.38, w * 0.07], cp('orelha'), { rot: [0, Math.PI / 4, 0] });
    orelhas.push(or);
  }
  return { olhos: ol, orelhas, boca, focinho: new THREE.Vector3(0, -h * 0.34, d * 0.74), raioFocinho: h * 0.1 };
}

// ---------- espécies ----------
const P = (c) => pelagem(c);
const ESPECIES = {};
// cachorro (raça → proporções e cores)
const CAO_PELOS = {
  caramelo: { base: '#c98b4e', barriga: '#f1d6b0', alturaBarriga: 0.36, partes: { focinho: '#f1d6b0', orelha: '#8a5a32', pata: '#f1d6b0' } },
  preto: { base: '#2a2624', barriga: '#3b3532', alturaBarriga: 0.34, partes: { focinho: '#3b3532', orelha: '#1f1c1b', pata: '#3b3532' }, iris: '#6d3f1d' },
  malhado: { base: '#f4efe6', malhas: { cor: '#8a5530', esc: 3.2, limiar: 0.55 }, partes: { focinho: '#f4efe6', orelha: '#8a5530', pata: '#f4efe6' } },
  dalmata: { base: '#fbfbf7', pintas: { cor: '#1f1f1f', esc: 14, raio: 0.24 }, partes: { focinho: '#fbfbf7', orelha: '#262626', pata: '#fbfbf7' } },
  branco: { base: '#f5f2ea', barriga: '#fffdf8', alturaBarriga: 0.36, partes: { focinho: '#fffdf8', orelha: '#ece4d3' } },
  marrom: { base: '#6d4127', barriga: '#a06a45', alturaBarriga: 0.36, partes: { focinho: '#a06a45', orelha: '#4a2a18', pata: '#a06a45' } },
  husky: { base: '#8f9399', barriga: '#fbfbfb', alturaBarriga: 0.5, partes: { focinho: '#fbfbfb', orelha: '#6e7278', pata: '#fbfbfb' }, iris: '#58a6e0' },
  pastor: { base: '#c48a45', dorso: '#2b1d14', alturaDorso: 0.62, partes: { focinho: '#2b1d14', orelha: '#2b1d14' } },
  golden: { base: '#e0a85a', barriga: '#f3d29b', alturaBarriga: 0.5, partes: { focinho: '#f3d29b', orelha: '#c98b4e' } },
  beagle: { base: '#fbf8f2', malhas: { cor: '#2a1f18', esc: 2.6, limiar: 0.6, partes: ['corpo'] }, partes: { cabeca: '#c98b4e', focinho: '#fbf8f2', orelha: '#8d4a24' } },
};
function especieCao(dim, pelo, extra = {}) {
  const pel = CAO_PELOS[pelo] || CAO_PELOS.caramelo;
  const { L, H, perna } = dim; const W = dim.W ?? Math.max(0.2, L * 0.36);
  return {
    L, H, W, perna, pata: true, grossura: 0.17, peito: 1.08, anca: 0.95, ofega: true, abana: 10, quadrado: 0.74,
    pelo: P({ ...pel, alturaBarriga: pel.alturaBarriga ? perna + H * 0.3 : undefined, alturaDorso: pel.alturaDorso ? perna + H * 0.75 : undefined }), iris: pel.iris,
    pescoco: { comp: dim.pescoco ?? H * 0.45, ang: 0.62, r0: W * 0.36, r1: W * 0.3, y: 0.26, z: 0.38 },
    cab: dim.cab ?? [W * 1.02, H * 0.86, L * 0.36], cabeca: cabecaCao, orelhas: dim.orelhas || 'caida', focinhoComp: dim.focinho ?? 0.5,
    cauda: { tipo: dim.cauda || 'fina', comp: L * 0.42, ang: -0.55, curva: 0.35, r: W * 0.09 }, ...extra,
  };
}
const RACAS = {
  vira_lata: { dim: { L: 0.75, H: 0.32, perna: 0.32 }, pelo: 'caramelo' },
  dalmata: { dim: { L: 0.85, H: 0.34, perna: 0.42 }, pelo: 'dalmata' },
  salsicha: { dim: { L: 0.9, H: 0.24, perna: 0.13, W: 0.22, focinho: 0.62 }, pelo: 'marrom' },
  pastor: { dim: { L: 0.95, H: 0.4, perna: 0.45, orelhas: 'pontuda', cauda: 'peluda', focinho: 0.62 }, pelo: 'pastor' },
  husky: { dim: { L: 0.85, H: 0.36, perna: 0.4, orelhas: 'pontuda', cauda: 'peluda' }, pelo: 'husky' },
  poodle: { dim: { L: 0.5, H: 0.26, perna: 0.3, W: 0.22 }, pelo: 'branco', extra: { la: true } },
  buldogue: { dim: { L: 0.6, H: 0.32, perna: 0.18, W: 0.36, focinho: 0.25, pescoco: 0.06 }, pelo: 'branco' },
  golden: { dim: { L: 0.9, H: 0.36, perna: 0.42, cauda: 'peluda' }, pelo: 'golden' },
  chihuahua: { dim: { L: 0.38, H: 0.18, perna: 0.18, W: 0.15, orelhas: 'pontuda', focinho: 0.35 }, pelo: 'caramelo' },
  beagle: { dim: { L: 0.7, H: 0.3, perna: 0.3 }, pelo: 'beagle' },
  labrador_preto: { dim: { L: 0.9, H: 0.36, perna: 0.42 }, pelo: 'preto' },
  pug: { dim: { L: 0.5, H: 0.28, perna: 0.2, W: 0.3, focinho: 0.22, pescoco: 0.05 }, pelo: 'caramelo' },
};
ESPECIES.cachorro = (p) => especieCao({ L: 0.75, H: 0.32, perna: 0.32 }, p.pelagem || 'caramelo');
ESPECIES.cachorro_raca = (p) => { const r = RACAS[p.raca] || RACAS.vira_lata; return especieCao(r.dim, p.pelagem && CAO_PELOS[p.pelagem] ? p.pelagem : r.pelo, r.extra); };

const GATO_PELOS = {
  cinza_listrado: { base: '#8f9097', listras: { cor: '#55565c', freq: 30, partes: ['corpo', 'cauda', 'perna', 'cabeca'] }, partes: { focinho: '#ececef', pata: '#ececef' } },
  laranja: { base: '#e8913e', listras: { cor: '#c2621f', freq: 30, partes: ['corpo', 'cauda', 'perna', 'cabeca'] }, partes: { focinho: '#fbe6cc', pata: '#fbe6cc' } },
  preto: { base: '#232226', partes: { focinho: '#2e2d31' }, iris: '#f2c230' },
  frajola: { base: '#232226', barriga: '#f7f7f7', partes: { focinho: '#f7f7f7', pata: '#f7f7f7' }, iris: '#9ccc65' },
  siames: { base: '#efe3cf', partes: { cabeca: '#efe3cf', focinho: '#4e3a30', orelha: '#4e3a30', cauda: '#4e3a30', pata: '#4e3a30' }, meia: '#6a5244', iris: '#5aa9e6' },
  branco: { base: '#f7f5f0', partes: { focinho: '#ffffff' }, iris: '#5aa9e6' },
};
ESPECIES.gato = (p) => {
  const pel = GATO_PELOS[p.pelagem] || GATO_PELOS.cinza_listrado;
  return {
    L: 0.55, H: 0.22, W: 0.2, perna: 0.22, pata: true, grossura: 0.13, peito: 0.98, anca: 1.04, abana: 2.2, quadrado: 0.8,
    pelo: P({ ...pel, alturaBarriga: pel.barriga ? 0.3 : undefined, alturaMeia: 0.12 }), iris: pel.iris,
    pescoco: { comp: 0.08, ang: 0.5, r0: 0.07, r1: 0.065, y: 0.25, z: 0.4 },
    cab: [0.24, 0.2, 0.2], cabeca: cabecaGato,
    cauda: { tipo: 'fina', comp: 0.42, ang: -0.9, curva: 0.9, r: 0.022 },
  };
};
ESPECIES.coelho = (p) => ({
  L: 0.38, H: 0.24, W: 0.24, perna: 0.1, pata: true, grossura: 0.2, peito: 0.95, anca: 1.18, abana: 1, coelho: true, quadrado: 0.9,
  pelo: P({ base: { branco: '#f6f4ef', marrom: '#9a7253' }[p.pelagem] || '#cfc6c0', barriga: '#ffffff', alturaBarriga: 0.14, partes: { focinho: '#ffffff', cauda: '#ffffff' } }),
  pescoco: { comp: 0.04, ang: 0.3, r0: 0.08, r1: 0.075, y: 0.35, z: 0.4 },
  cab: [0.2, 0.19, 0.2], cabeca: cabecaGato, iris: '#2b1a12',
  cauda: { tipo: 'pompom', comp: 0.12, ang: -2.2 }, passo: 0.4,
});
const VACA_PELOS = {
  holandesa: { base: '#fbfaf5', malhas: { cor: '#1e1e1e', esc: 1.9, limiar: 0.55, partes: ['corpo', 'pescoco', 'cabeca', 'orelha'] }, meia: '#fbfaf5', alturaMeia: 0.4, partes: { focinho: '#f2a7b5', cauda: '#fbfaf5' } },
  marrom: { base: '#a8693a', barriga: '#d9b48c', alturaBarriga: 1.0, partes: { focinho: '#3d2a22', orelha: '#8a5530' }, rosto: '#d9b48c' },
  preta: { base: '#222120', partes: { focinho: '#3a3634' } },
  nelore: { base: '#ecebe6', dorso: '#c9c8c2', alturaDorso: 1.5, partes: { focinho: '#3a3634', orelha: '#d6d5cf' } },
};
function bovino(p, d, padrao) {
  const pel = VACA_PELOS[p.pelagem] || VACA_PELOS[padrao];
  return {
    L: 1.9, H: 0.85, W: 0.75, perna: 0.75, grossura: 0.125, casco: '#3a2a20', peito: 1.04, anca: 1.03, barrigaCai: 1.04, joelho: 0.5, quadrado: 0.55,
    pelo: P(pel), focinho: pel.partes?.focinho, iris: '#2a1a12', barbela: true,
    pescoco: { comp: 0.4, ang: 0.95, r0: 0.3, r1: 0.22, y: 0.22, z: 0.4 }, inclinaCabeca: 0.5,
    cab: [0.42, 0.42, 0.56], cabeca: cabecaBovino, chifres: 'curtos', orelhaDentro: '#e6a2a8',
    cauda: { tipo: 'tufo', comp: 0.95, ang: -2.9, curva: 0.05, r: 0.028, tufo: pel.base === '#fbfaf5' ? '#2a2a2a' : '#1d1612' }, abana: 1.6,
    ...d,
  };
}
ESPECIES.vaca = (p) => bovino(p, {}, 'holandesa');
ESPECIES.boi = (p) => bovino({ ...p, pelagem: p.pelagem || 'boi' }, { L: 2.1, H: 0.95, W: 0.85, grossura: 0.125, corcova: true, chifres: 'longos', cab: [0.46, 0.45, 0.58], barbela: true }, 'nelore');
VACA_PELOS.boi = { base: '#8d4a24', barriga: '#b66b3c', alturaBarriga: 1.0, partes: { focinho: '#d7a98a', orelha: '#7a3e1d' } };
ESPECIES.touro = (p) => bovino({ ...p, pelagem: p.pelagem || 'preta' }, { L: 2.0, H: 0.95, W: 0.9, grossura: 0.13, peito: 1.12, chifres: 'longos', cab: [0.5, 0.46, 0.55], topete: '#1a1918', focinho: '#4a3a33' }, 'preta');
const CAVALO_PELOS = {
  marrom: { base: '#8b5a2b', crina: '#2a1a10', meia: '#2e2118', alturaMeia: 0.45 },
  preto: { base: '#262220', crina: '#141211' },
  branco: { base: '#f2efe8', crina: '#dedad0' },
  alazao: { base: '#b8642e', crina: '#e8c98f', rosto: '#fbf7ef', meia: '#fbf7ef', alturaMeia: 0.3 },
  pampa: { base: '#f4f1ea', malhas: { cor: '#7a4a26', esc: 1.4, limiar: 0.52 }, crina: '#3a2618' },
  tordilho: { base: '#c9c9c6', pintas: { cor: '#8d8f93', esc: 7, raio: 0.3, partes: ['corpo'] }, crina: '#5d5f63' },
};
function equino(p, d, padrao, tab = CAVALO_PELOS) {
  const pel = tab[p.pelagem] || tab[padrao];
  return {
    L: 1.8, H: 0.7, W: 0.55, perna: 1.0, grossura: 0.11, casco: '#2b2522', peito: 1.06, anca: 1.04, joelho: 0.52, quadrado: 0.62,
    pelo: P({ ...pel, rostoZ: 0.4, rostoX: 0.06 }), crina: pel.crina, franja: pel.crina,
    pescoco: { comp: 0.75, ang: 0.5, r0: 0.27, r1: 0.16, y: 0.18, z: 0.4 }, inclinaCabeca: 0.25,
    cab: [0.26, 0.3, 0.52], cabeca: cabecaCavalo,
    cauda: { tipo: 'crina', comp: 0.85, ang: -2.95, curva: 0.06, r: 0.035, cor: pel.crina }, abana: 1.5, passo: 2.0,
    ...d,
  };
}
ESPECIES.cavalo = (p) => equino(p, {}, 'marrom');
ESPECIES.burro = (p) => equino(p, { L: 1.4, H: 0.6, W: 0.48, perna: 0.8, cab: [0.25, 0.3, 0.52], orelhaComp: 0.34, pescoco: { comp: 0.55, ang: 0.65, r0: 0.21, r1: 0.14, y: 0.15, z: 0.4 }, cauda: { tipo: 'tufo', comp: 0.7, ang: -2.8, curva: 0.1, r: 0.03, tufo: '#3a3a3a' }, passo: 1.6 }, 'cinza', {
  cinza: { base: '#9e9e9e', barriga: '#e0e0e0', alturaBarriga: 0.92, crina: '#4a4a4a', partes: { focinho: '#e6e6e6' } },
  marrom: { base: '#7a5a42', barriga: '#d8c8b5', alturaBarriga: 0.92, crina: '#3a2a20', partes: { focinho: '#d8c8b5' } },
});
ESPECIES.zebra = (p) => equino(p, { L: 1.7, H: 0.65, W: 0.5, perna: 0.95, cab: [0.27, 0.31, 0.55], cauda: { tipo: 'tufo', comp: 0.7, ang: -2.8, curva: 0.1, r: 0.03, tufo: '#1d1d1d' }, troncoAneis: 28 }, 'listras', {
  listras: { base: '#f7f7f4', listras: { cor: '#1f1f1f', freq: 17, limiar: 0.05, ruido: 0.5 }, crina: '#1f1f1f', partes: { focinho: '#262626' } },
});
const PORCO_PELOS = {
  rosa: { base: '#f4a6b4', barriga: '#f8c2cc', alturaBarriga: 0.36, partes: { focinho: '#ef8fa3' } },
  malhado: { base: '#f4b9c2', malhas: { cor: '#2a2526', esc: 2.6, limiar: 0.58 }, partes: { focinho: '#ef8fa3' } },
  preto: { base: '#2c2829', partes: { focinho: '#4a3c40' } },
};
ESPECIES.porco = (p) => ({
  L: 1.0, H: 0.5, W: 0.5, perna: 0.25, grossura: 0.13, casco: '#7b4a50', peito: 1.0, anca: 1.0, barrigaCai: 1.06, quadrado: 0.82,
  pelo: P(PORCO_PELOS[p.pelagem] || PORCO_PELOS.rosa),
  pescoco: { comp: 0.05, ang: 1.3, r0: 0.18, r1: 0.18, y: 0.12, z: 0.42 }, inclinaCabeca: 1.25,
  cab: [0.42, 0.38, 0.34], cabeca: cabecaPorco,
  cauda: { tipo: 'enrolada', comp: 0.18, ang: -2.2 }, passo: 0.55,
});
ESPECIES.ovelha = (p) => {
  const preta = p.pelagem === 'preta';
  return {
    L: 0.9, H: 0.5, W: 0.5, perna: 0.35, grossura: 0.1, casco: '#2a2a2a', la: true, peito: 1.0, quadrado: 0.75,
    pelo: P({ base: preta ? '#3a3533' : '#f4f1e8', partes: { perna: '#2b2826', cabeca: '#2b2826', orelha: '#2b2826', focinho: '#3a3532', la: preta ? '#4a4441' : '#f7f4ec', cauda: preta ? '#4a4441' : '#f7f4ec' } }),
    pescoco: { comp: 0.12, ang: 1.0, r0: 0.16, r1: 0.12, y: 0.22, z: 0.42 }, inclinaCabeca: 0.5,
    cab: [0.24, 0.26, 0.3], cabeca: cabecaBovino, orelhaCai: 0.45, orelhaDentro: '#c98d93', topete: preta ? '#4a4441' : '#f7f4ec', iris: '#3a2a14',
    cauda: { tipo: 'pompom', comp: 0.16, ang: -2.4 }, passo: 0.7,
  };
};
ESPECIES.cabra = (p) => ({
  L: 0.85, H: 0.42, W: 0.34, perna: 0.42, grossura: 0.11, casco: '#3a2f28', peito: 1.02, quadrado: 0.66,
  pelo: P({ branca: { base: '#eceff1' }, marrom: { base: '#8a5a38', barriga: '#d8c3a5', alturaBarriga: 0.55 }, malhada: { base: '#eceff1', malhas: { cor: '#5a3a26', esc: 3, limiar: 0.56 } } }[p.pelagem] || { base: '#eceff1', partes: { focinho: '#d7ccc8' } }),
  pescoco: { comp: 0.3, ang: 0.6, r0: 0.12, r1: 0.09, y: 0.25, z: 0.4 }, inclinaCabeca: 0.75,
  cab: [0.2, 0.22, 0.32], cabeca: cabecaBovino, chifres: 'cabra', barba: '#bdb4ad', orelhaCai: 0.5, iris: '#b98a2e',
  cauda: { tipo: 'pompom', comp: 0.12, ang: -0.6 }, passo: 0.9,
});

// =====================================================================================
// AVES
// =====================================================================================
const AVE_PELOS = {
  galinha: { branca: { base: '#fbfaf6' }, caipira: { base: '#a8522a', malhas: { cor: '#6e2f17', esc: 9, limiar: 0.55 }, partes: { cauda: '#2a2422' } }, preta: { base: '#26232a', partes: { cauda: '#1b4d3a' } }, carijo: { base: '#e7e2d8', pintas: { cor: '#3a3634', esc: 38, raio: 0.3 } } },
  pato: { selvagem: { base: '#9a948b', partes: { cabeca: '#1f6b3a', peito: '#7a4a32', cauda: '#2a2a2a', colar: '#f7f7f2' } }, branco: { base: '#faf8f2', partes: { colar: '#faf8f2' } } },
};
// o: { tipo, corpo:[w,h,d], perna, pescoco, cabeca (raio), bico, pelo, crista, barbela, caudaTipo, voa, asa }
function ave72(g, o, p, chave) {
  const k = p.escala ?? 1; const fase = p.fase ?? 0;
  const R = new Rig(g);
  const raiz = R.osso(null, 0, 0, 0, 'raiz'); raiz.scale.setScalar(k);
  const [w, h, d] = o.corpo;
  const yc = o.perna + h * 0.45;
  const corpo = R.osso(raiz, 0, yc, 0, 'corpo');
  const cp = (parte) => (x, y, z) => o.pelo(x, y, z, parte);
  R.p(corpo, 'ico:2', [0, 0, 0], [w * 0.5, h * 0.48, d * 0.5], cp('corpo'), { rot: [o.inclina ?? -0.2, 0, 0] });
  R.p(corpo, 'ico:1', [0, h * 0.05, d * 0.25], [w * 0.42, h * 0.4, d * 0.3], cp('peito'));
  // cauda
  const cauda = R.osso(corpo, 0, h * 0.12, -d * 0.4, 'cauda');
  if (o.caudaTipo === 'galinha') for (const [a, s] of [[-0.7, 1], [-0.35, 0.85], [-1.05, 0.8]]) R.p(cauda, 'ico:1', [0, h * 0.28 * s, -d * 0.12], [w * 0.1, h * 0.38 * s, d * 0.2], cp('cauda'), { rot: [a, 0, 0] });
  else R.p(cauda, 'cubo:0.3', [0, 0, -d * 0.22], [w * (o.caudaLarg ?? 0.55), h * 0.08, d * 0.45], cp('cauda'), { rot: [o.caudaAng ?? 0.25, 0, 0] });
  // asas (pivô no ombro): no voo a envergadura vai para o lado; dobrada, gira para trás e fica em pé, colada ao corpo
  const env = o.envergadura ?? d * 0.9; const corda = h * 0.62;
  const asas = [-1, 1].map((s) => {
    const a = R.osso(corpo, s * w * 0.47, h * 0.16, d * 0.18, 'asa'); a.rotation.order = 'YXZ';
    R.p(a, 'ico:1', [s * env * 0.24, 0, -corda * 0.42], [env * 0.3, h * 0.045, corda * 0.5], cp('asa'));
    const ponta = R.osso(a, s * env * 0.46, 0, 0, 'asa2'); ponta.rotation.order = 'YXZ';
    R.p(ponta, 'ico:1', [s * env * 0.26, 0, -corda * 0.5], [env * 0.32, h * 0.035, corda * 0.42], cp('ponta'));
    return { a, ponta, s };
  });
  const dobrar = (a, s, abre = 0) => { a.rotation.set(-Math.PI / 2 * (1 - abre), s * 1.42 * (1 - abre), 0); };
  for (const { a, s } of asas) dobrar(a, s); // pose de montagem com as asas dobradas (caixa do tamanho do bicho)
  // pescoço e cabeça
  const pes = R.osso(corpo, 0, h * 0.3, d * 0.3, 'pescoco');
  const comp = o.pescoco ?? h * 0.3;
  R.seg(pes, [0, -comp * 0.3, 0], [0, comp, 0], w * 0.2, w * 0.17, cp('pescoco'), { lados: 7 });
  if (o.colar) R.seg(pes, [0, comp * 0.55, 0], [0, comp * 0.7, 0], w * 0.19, w * 0.18, cp('colar'), { lados: 7 });
  const cab = R.osso(pes, 0, comp, 0, 'cabeca');
  const rc = o.cabeca;
  R.p(cab, 'ico:2', [0, rc * 0.3, rc * 0.15], [rc, rc * 0.95, rc * 1.05], cp('cabeca'));
  const bL = o.bicoL ?? rc * 0.7;
  const bico = R.osso(cab, 0, rc * 0.2, rc * 0.95, 'bico');
  if (o.bicoPato) { R.p(bico, 'cubo:0.4', [0, -rc * 0.05, bL * 0.45], [rc * 0.7, rc * 0.2, bL], o.bico); }
  else R.p(bico, 'cone:5', [0, 0, bL * 0.45], [rc * 0.32, bL, rc * 0.26], o.bico, { rot: [Math.PI / 2, 0, 0] });
  const ol = olhos(R, cab, { x: rc * 0.55, y: rc * 0.45, z: rc * 0.62, r: Math.max(0.012, rc * 0.3), yaw: 0.85, iris: o.iris });
  if (o.crista) for (let i = 0; i < 3; i++) R.p(cab, 'ico:1', [0, rc * 1.2, rc * (0.45 - i * 0.35)], [rc * 0.14, rc * (0.38 - Math.abs(i - 0.7) * 0.08), rc * 0.24], o.crista);
  if (o.barbela) R.p(cab, 'ico:1', [0, -rc * 0.35, rc * 0.85], [rc * 0.13, rc * 0.3, rc * 0.17], o.crista);
  // pernas com joelho e dedos
  const pernas = [-1, 1].map((s) => {
    const cx = R.osso(corpo, s * w * 0.2, -h * 0.2, 0, 'coxa');
    const lp = yc - h * 0.2;
    R.p(cx, 'ico:1', [0, -h * 0.05, 0], [w * 0.16, h * 0.22, w * 0.18], cp('corpo'));
    const cn = R.osso(cx, 0, -lp * 0.45, 0, 'canela');
    const rp = Math.max(0.008, w * 0.035);
    R.seg(cx, [0, 0, 0], [0, -lp * 0.45, 0], rp * 1.2, rp, o.pe);
    R.seg(cn, [0, 0, 0], [0, -lp * 0.55 + 0.006, 0], rp, rp * 0.9, o.pe, { lados: 5 });
    for (const a of [-0.5, 0, 0.5]) R.seg(cn, [0, -lp * 0.55 + rp * 0.85, 0], [Math.sin(a) * w * 0.18, -lp * 0.55 + rp * 0.85, Math.cos(a) * w * 0.18], rp * 0.8, rp * 0.6, o.pe, { lados: 4 });
    R.seg(cn, [0, -lp * 0.55 + rp * 0.85, 0], [0, -lp * 0.55 + rp * 0.85, -w * 0.1], rp * 0.8, rp * 0.6, o.pe, { lados: 4, det: true });
    if (o.patas) R.p(cn, 'cubo:0.2', [0, -lp * 0.55 + rp * 0.5 + 0.002, w * 0.08], [w * 0.32, rp, w * 0.28], o.pe);
    return { cx, cn, s };
  });
  R.finalizar(chave);
  const voando = !!p.voando;
  const comp0 = p.comportamento || o.comportamento || 'normal';
  const alturaVoo = voando ? (p.altura ?? 0) : 0;
  const pose = { dist: 0 };
  const andarPernas = (dd) => {
    const fi = (dd / (o.passo ?? (o.perna * 2.6 + 0.04))) * TAU; const amp = Math.min(1, dd * 6);
    for (const pn of pernas) {
      const psi = fi + (pn.s > 0 ? Math.PI : 0);
      pn.cx.rotation.set(Math.sin(psi) * 0.55 * amp, 0, 0);
      pn.cn.rotation.set(Math.max(0, -Math.cos(psi)) * 0.9 * amp, 0, 0);
    }
    raiz.position.y = alturaVoo * k + Math.abs(Math.sin(fi)) * o.perna * 0.12 * amp * k;
    corpo.rotation.z = Math.sin(fi) * (o.gingado ?? 0.06) * amp;
    // cabeça "de galinha": avança e volta a cada passo
    pes.position.z = d * 0.3 + Math.sin(fi * 2) * d * 0.06 * amp;
  };
  g.userData.andar = (dd) => { pose.dist = dd; if (!voando) andarPernas(dd); };
  g.userData.update = (t) => {
    const f = fase;
    ol.scale.y = piscar(t * 1.2, f);
    corpo.rotation.set(0, 0, 0); corpo.scale.setScalar(1 + Math.sin(t * 3 + f) * 0.012);
    pes.rotation.set(0.1, 0, 0); pes.position.z = d * 0.3;
    // olha em volta aos trancos (cabeça de ave fica parada e vira de repente)
    const passoOlhar = Math.floor(t * 1.3 + f * 3);
    cab.rotation.set(0, (hash3(passoOlhar, 3, 1, 7) - 0.5) * 1.3, (hash3(passoOlhar, 5, 2, 7) - 0.5) * 0.3);
    bico.rotation.x = 0;
    cauda.rotation.set(Math.sin(t * 2.3 + f) * 0.06, 0, 0);
    for (const { a, ponta, s } of asas) { dobrar(a, s); ponta.rotation.set(0, 0, 0); }
    raiz.position.y = alturaVoo * k;
    if (voando) {
      const bate = Math.sin(t * (o.batida ?? 12) + f);
      for (const { a, ponta, s } of asas) { a.rotation.set(0, s * 0.12, s * (0.2 + bate * 0.95)); ponta.rotation.z = s * bate * 0.45; }
      raiz.position.y = (alturaVoo + 0.06 + Math.sin(t * 3 + f) * 0.04) * k;
      corpo.rotation.x = -0.12 + bate * 0.04;
      for (const pn of pernas) { pn.cx.rotation.set(1.1, 0, 0); pn.cn.rotation.set(-1.4, 0, 0); }
      cab.rotation.x = 0.12; cab.rotation.y *= 0.3;
      return;
    }
    // asas: ajeita de vez em quando
    const ajeita = Math.pow(Math.max(0, Math.sin(t * 0.55 + f * 2.3)), 20);
    for (const { a, ponta, s } of asas) { dobrar(a, s, ajeita * (0.25 + Math.sin(t * 20) * 0.1)); ponta.rotation.z = s * ajeita * 0.3; }
    if (comp0 === 'bicar') {
      const b = ciclo(t, 2.6, f * 0.53, 0.25);
      const bicada = b * (0.8 + Math.max(0, Math.sin(t * 16)) * 0.5);
      corpo.rotation.x = b * 0.55; pes.rotation.x = 0.1 + bicada * 1.0; cab.rotation.x = bicada * 0.5; cab.rotation.y *= 1 - b;
      // cisca: uma pata raspa o chão para trás
      const cisca = ciclo(t, 5.3, f * 0.31 + 0.5, 0.18);
      pernas[1].cx.rotation.x = cisca * Math.max(0, Math.sin(t * 9)) * 0.7; pernas[1].cn.rotation.x = cisca * 0.4;
    } else for (const pn of pernas) { pn.cx.rotation.set(0, 0, 0); pn.cn.rotation.set(0, 0, 0); }
    if (comp0 !== 'bicar' || pose.dist > 0) andarPernas(pose.dist);
  };
  g.userData.update(0);
}
ESPECIES.galinha = (p) => {
  const pel = AVE_PELOS.galinha[p.pelagem] || (p.cor && p.cor !== '#ffffff' ? { base: p.cor } : AVE_PELOS.galinha.branca);
  return { tipo: 'galinha', corpo: [0.3, 0.3, 0.38], perna: 0.15, pescoco: 0.09, cabeca: 0.07, bico: '#f2a33a', bicoL: 0.06, pe: '#f2b33a', crista: '#e53935', barbela: true, caudaTipo: 'galinha', iris: '#d08a1d', comportamento: 'bicar', gingado: 0.05, pelo: P({ ...pel, partes: { ...(pel.partes || {}) } }), batida: 14 };
};
ESPECIES.pato = (p) => {
  const pel = AVE_PELOS.pato[p.pelagem] || (p.cor && p.cor !== '#f5f5f5' ? { base: p.cor } : AVE_PELOS.pato.selvagem);
  return { tipo: 'pato', corpo: [0.3, 0.24, 0.44], perna: 0.1, pescoco: 0.12, cabeca: 0.075, bico: '#ffb300', bicoL: 0.09, bicoPato: true, pe: '#ff9f1a', patas: true, colar: !!pel.partes?.colar, caudaTipo: 'curta', caudaAng: -0.35, caudaLarg: 0.45, iris: null, gingado: 0.14, inclina: 0, pelo: P(pel), batida: 11 };
};
ESPECIES.passaro = (p) => ({ tipo: 'passaro', corpo: [0.15, 0.15, 0.22], perna: 0.05, pescoco: 0.02, cabeca: 0.06, bico: '#f2a33a', bicoL: 0.045, pe: '#6d4c41', caudaTipo: 'curta', caudaAng: 0.35, caudaLarg: 0.5, envergadura: 0.16, gingado: 0.02, pelo: P({ base: p.cor || '#42a5f5', partes: { peito: '#fff3c4' } }), batida: 18, passo: 0.12 });
ESPECIES.pombo = (p) => ({ tipo: 'pombo', corpo: [0.16, 0.17, 0.3], perna: 0.06, pescoco: 0.05, cabeca: 0.05, bico: '#424242', bicoL: 0.035, pe: '#e57373', caudaTipo: 'curta', caudaAng: 0.15, envergadura: 0.32, comportamento: 'bicar', gingado: 0.03, iris: '#e65100', pelo: P({ base: p.cor || '#90a4ae', partes: { cabeca: '#546e7a', pescoco: '#5e8a7f', peito: '#9aa8b2', asa: '#8796a0', cauda: '#5f6f78' } }), batida: 11 });

// =====================================================================================
// PEIXES
// =====================================================================================
function peixe72(g, o, p, chave) {
  const k = p.escala ?? 1; const fase = p.fase ?? 0;
  const R = new Rig(g);
  const raiz = R.osso(null, 0, p.altura ?? 1, 0, 'raiz'); raiz.scale.setScalar(k);
  const { L, H, W } = o;
  const cp = (parte) => (x, y, z) => o.pelo(x, y, z, parte);
  const frente = R.osso(raiz, 0, 0, 0, 'corpo');
  R.p(frente, 'ico:2', [0, 0, L * 0.12], [W * 0.5, H * 0.5, L * 0.36], cp('corpo'));
  const tras = R.osso(frente, 0, 0, -L * 0.08, 'corpo2');
  R.p(tras, 'ico:2', [0, 0, -L * 0.14], [W * 0.42, H * 0.4, L * 0.3], cp('corpo'));
  const rabo = R.osso(tras, 0, 0, -L * 0.4, 'rabo');
  R.p(rabo, 'cone:4', [0, 0, -L * 0.12], [W * 0.12, L * 0.28, H * 0.55], cp('cauda'), { rot: [-Math.PI / 2, 0, 0] });
  R.p(rabo, 'cubo:0.2', [0, H * 0.18, -L * 0.17], [W * 0.08, H * 0.38, L * 0.14], cp('cauda'), { rot: [-0.6, 0, 0] });
  R.p(rabo, 'cubo:0.2', [0, -H * 0.18, -L * 0.17], [W * 0.08, H * 0.38, L * 0.14], cp('cauda'), { rot: [0.6, 0, 0] });
  R.p(frente, 'cubo:0.2', [0, H * 0.48, -L * 0.02], [W * 0.08, H * 0.3, L * 0.32], cp('barbatana'), { rot: [-0.25, 0, 0] });
  const nad = [-1, 1].map((s) => { const n = R.osso(frente, s * W * 0.42, -H * 0.12, L * 0.12, 'nadadeira'); R.p(n, 'cubo:0.2', [s * W * 0.2, 0, -L * 0.04], [W * 0.4, H * 0.04, L * 0.12], cp('barbatana'), { rot: [0, s * 0.5, 0] }); return { n, s }; });
  const ol = olhos(R, frente, { x: W * 0.36, y: H * 0.1, z: L * 0.3, r: Math.max(0.015, H * 0.13), yaw: 1.0, iris: o.iris || '#f5c542' });
  R.p(frente, 'ico:0', [0, -H * 0.12, L * 0.47], [W * 0.16, H * 0.05, L * 0.03], '#5a2a20', { det: true });
  R.finalizar(chave);
  g.userData.update = (t) => {
    const f = fase; const v = o.freq ?? 5;
    const a = Math.sin(t * v + f);
    frente.rotation.set(0, a * 0.08, 0);
    tras.rotation.y = Math.sin(t * v + f - 1.1) * 0.28;
    rabo.rotation.y = Math.sin(t * v + f - 2.1) * 0.45;
    for (const { n, s } of nad) n.rotation.z = s * Math.sin(t * v * 0.8 + f) * 0.4;
    raiz.position.y = ((p.altura ?? 1) + Math.sin(t * 1.3 + f) * 0.05 * k);
    ol.scale.y = 1;
  };
  g.userData.update(0);
}
const PEIXES = {
  peixe: (p) => ({ L: 0.42, H: 0.22, W: 0.1, pelo: P({ base: p.cor || '#ff8f00', listras: { cor: '#ffffff', freq: 22, limiar: 0.6, partes: ['corpo'] }, partes: { barbatana: p.cor || '#ff8f00', cauda: p.cor || '#ff8f00' } }) }),
  peixe_tropical: (p) => ({ L: 0.2, H: 0.16, W: 0.04, freq: 7, pelo: P({ base: p.cor || '#1e88e5', partes: { cauda: '#fdd835', barbatana: '#fdd835' }, listras: { cor: '#0d47a1', freq: 60, limiar: 0.75, partes: ['corpo'] } }) }),
  peixe_palhaco: () => ({ L: 0.13, H: 0.075, W: 0.045, freq: 8, pelo: (x, y, z, parte) => { if (parte !== 'corpo') return '#ff6d00'; const zz = z / 0.13; for (const c of [0.3, 0.02, -0.28]) { const d0 = Math.abs(zz - c); if (d0 < 0.055) return '#fafafa'; if (d0 < 0.075) return '#1a1a1a'; } return '#ff6d00'; } }),
};

// ---------- registro no MODELOS_V7 ----------
const SEM_CHAVE = new Set(['escala', 'fase', 'comportamento', 'voando', 'altura', 'v72', 'pecasSeparadas']);
const chaveDe = (id, p) => `${id}|${Object.entries(p).filter(([k2, v]) => !SEM_CHAVE.has(k2) && v !== undefined && typeof v !== 'object').map(([k2, v]) => `${k2}=${v}`).sort().join(',')}`;
for (const [id, fn] of Object.entries(ESPECIES)) {
  const ehAve = ['galinha', 'pato', 'passaro', 'pombo'].includes(id);
  MODELOS_V7[id] = (g, p) => (ehAve ? ave72 : quad72)(g, fn(p), p, chaveDe(id, p));
}
for (const [id, fn] of Object.entries(PEIXES)) MODELOS_V7[id] = (g, p) => peixe72(g, fn(p), p, chaveDe(id, p));

// ids que este módulo registrou em MODELOS_V7
export const IDS_ANIMAIS_V7 = Object.keys(MODELOS_V7).filter((id) => !ANTES.has(id));
export const PELAGENS_V7 = {
  cachorro: Object.keys(CAO_PELOS), cachorro_raca: Object.keys(CAO_PELOS), gato: Object.keys(GATO_PELOS), vaca: ['holandesa', 'marrom', 'preta', 'nelore'],
  boi: ['boi', 'nelore', 'marrom', 'preta'], touro: ['preta', 'marrom', 'boi'], cavalo: Object.keys(CAVALO_PELOS), burro: ['cinza', 'marrom'], porco: Object.keys(PORCO_PELOS),
  ovelha: ['branca', 'preta'], cabra: ['branca', 'marrom', 'malhada'], coelho: ['cinza', 'branco', 'marrom'], galinha: Object.keys(AVE_PELOS.galinha), pato: Object.keys(AVE_PELOS.pato),
};

// ---------- LOD: longe da câmera, a geometria leve (o mesmo esqueleto e a mesma animação) ----------
const camCache = new WeakMap();
const CX = new THREE.Vector3();
export function ligarLodAnimal(cena, obj) {
  const lod = obj.userData.lodAnimal;
  if (!lod) return;
  let leve = false;
  cena.extras.push((t) => {
    let c = camCache.get(cena);
    if (!c || c.t !== t) { try { c = { t, pos: cena.ctx.cameraEm(cena, t).pos.clone() }; } catch { return; } camCache.set(cena, c); }
    obj.getWorldPosition(CX);
    const longe = CX.distanceTo(c.pos) > lod.dist;
    if (longe === leve) return;
    leve = longe;
    lod.malha.geometry = longe ? lod.leve() : lod.cheia;
  });
}

// ---------- parâmetros e variantes novos (só a V7 usa; na V1–V6 o make antigo ignora e desenha igual) ----------
const COMPORTAMENTOS = {
  quad: 'normal | pastar (come no chão) | descansar/deitar (deitado) | sentar (cão, gato, coelho)',
  ave: 'normal | bicar (bica e cisca o chão)',
};
const CAES_GATOS = new Set(['cachorro', 'cachorro_raca', 'gato', 'coelho']);
export const PARAMS_NOVOS_V7 = {}; // id → parâmetros que este módulo acrescentou (o teste confere que a V6 desenha igual sem eles)
for (const id of IDS_ANIMAIS_V7) {
  const def = SCENERY[id];
  if (!def) continue;
  def.params ||= {};
  def.variants ||= {};
  const antes = new Set(Object.keys(def.params));
  const ave = ['galinha', 'pato', 'passaro', 'pombo'].includes(id);
  const peixe = !!PEIXES[id];
  if (!def.params.fase) def.params.fase = [0, 'desencontra o balanço de vários animais iguais'];
  if (!peixe && !def.params.comportamento) def.params.comportamento = ['normal', `${ave ? COMPORTAMENTOS.ave : COMPORTAMENTOS.quad} (V7)`];
  const pel = PELAGENS_V7[id];
  if (pel && !def.params.pelagem) {
    def.params.pelagem = ['', `V7: ${pel.join(' | ')} (vazio = a de sempre)`];
    for (const nome of pel) if (!def.variants[nome]) def.variants[nome] = { pelagem: nome };
  }
  if (CAES_GATOS.has(id) && !def.variants.sentado) def.variants.sentado = { comportamento: 'sentar' };
  if (!peixe && !ave && !def.variants.deitado) def.variants.deitado = { comportamento: 'descansar' };
  if (id === 'galinha' && !def.variants.bicando) def.variants.bicando = { comportamento: 'bicar' };
  PARAMS_NOVOS_V7[id] = Object.keys(def.params).filter((k) => !antes.has(k));
  if (!/ V7:/.test(def.description || '')) def.description = `${def.description || ''} V7: modelo novo de 1 desenho, com rosto, pelagem${pel ? 's' : ''} e animação (respira, pisca, mexe orelhas e rabo).`.trim();
}
