// V7.2 — VEÍCULOS POR DENTRO. Com "versao": 7 os ids antigos de veículo (carro_sedan, onibus, moto, caminhao_bau,
// carro_<tipo>_<cor>...) montam estes modelos novos (kit.js: MODELOS_V7); V1–V6 seguem com os antigos.
// Cada veículo fechado tem lataria com aberturas de verdade (portas, colunas e janelas vazadas), vidro transparente
// (material "vidro", uma malha por veículo), bancos onde o personagem cabe sentado, volante, painel com mostradores,
// câmbio, retrovisor interno e externos, faróis e lanternas acesos, rodas com aro, frisos de porta, placas e para-choques.
// As peças paradas são juntadas aqui mesmo por material (cor por vértice): ~10–15 desenhos por veículo, também andando.
// Assentos: obj.userData.assentos = [{ pos: [x, y, z], giro, altura, nome, motorista?, pernas?, inclina? }] no espaço
// do veículo (frente +Z): pos = onde ficam os pés (o chão do veículo) debaixo do quadril; altura = assento acima dele.
// No storyboard V7, personagem com "assento": "carro" (ou {"veiculo": "carro", "n": 1}) senta ali e anda junto.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { register, SCENERY, MODELOS_V7, rbox } from './kit.js';
import { compartilhar } from '../characters/helpers.js';
import { placaTexto } from './texto.js';
import { prepararPodaV72 } from '../../engine/vegetacao_v72.js';
import { prepararSentados } from '../../engine/assentos.js';
import { desempatar } from './desempate72.js';

const ANTES = new Set(Object.keys(MODELOS_V7)); // MODELOS_V7 é dividido com outros módulos (móveis etc.)

const DEG = Math.PI / 180;
const ALTURA_ASSENTO = 0.3; // almofada acima do chão do veículo: sentado, a cabeça fica ~1,28 acima dela e cabe sob o teto

// ---------- materiais (compartilhados) ----------
const DEF_MAT = {
  pintura: { vertexColors: true, color: '#ffffff', roughness: 0.4, metalness: 0.1 },
  fosco: { vertexColors: true, color: '#ffffff', roughness: 0.85, metalness: 0 },
  espelho: { color: '#dfe7ef', roughness: 0.1, metalness: 0.6 },
  vidro: { name: 'vidro', color: '#d6edf7', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide },
  farol: { color: '#fff6c8', emissive: '#fff1c2', emissiveIntensity: 0.9, roughness: 0.3 }, // cor #fff6c8: a V6 põe o cone de luz à noite
  lanterna: { color: '#c62828', emissive: '#ff2b1c', emissiveIntensity: 0.6, roughness: 0.35 },
  tela: { color: '#132131', emissive: '#3b86cf', emissiveIntensity: 0.6, roughness: 0.3 },
  letreiro: { color: '#2a1a05', emissive: '#ffb020', emissiveIntensity: 0.9, roughness: 0.4 },
  luz: { color: '#fffbe8', emissive: '#fff4d2', emissiveIntensity: 0.7, roughness: 0.4 },
};
const MATS = new Map();
export function materialV72(nome) {
  let m = MATS.get(nome);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ flatShading: true, ...DEF_MAT[nome] });
    MATS.set(nome, compartilhar(m));
  }
  return m;
}
// luz que pisca (giroflex/sirene): material próprio do veículo (a intensidade muda no update)
const luzPisca = (cor) => new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: 0.15, roughness: 0.35, flatShading: true });

// ---------- montador: junta as peças por material (cor por vértice) ----------
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const matriz = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4()
  .compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz));
const BASE_LADO = new THREE.Matrix4().makeBasis(V3(0, 0, 1), V3(0, 1, 0), V3(-1, 0, 0)); // forma (z, y) extrudada para −X
const FACES_HEXA = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
const geoCaixa = new Map();
const caixaLisa = (w, h, d) => { const k = `${w}|${h}|${d}`; if (!geoCaixa.has(k)) geoCaixa.set(k, new THREE.BoxGeometry(w, h, d)); return geoCaixa.get(k); };
const geoCil = new Map();
const cilindro = (rt, rb, h, seg) => { const k = `${rt}|${rb}|${h}|${seg}`; if (!geoCil.has(k)) geoCil.set(k, new THREE.CylinderGeometry(rt, rb, h, seg)); return geoCil.get(k); };

export class Montador {
  constructor() { this.baldes = new Map(); this.pilha = [new THREE.Matrix4()]; }
  get topo() { return this.pilha[this.pilha.length - 1]; }
  com(m, fn) { this.pilha.push(this.topo.clone().multiply(m)); try { fn(); } finally { this.pilha.pop(); } }
  // fn(1) do lado esquerdo (+X); a mesma fn espelhada faz o direito
  espelhado(fn) { fn(1); this.com(new THREE.Matrix4().makeScale(-1, 1, 1), () => fn(-1)); }
  add(balde, geo, cor, m = null) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.clearGroups();
    g.morphAttributes = {};
    const M = m ? this.topo.clone().multiply(m) : this.topo;
    g.applyMatrix4(M);
    if (M.determinant() < 0) { // espelhado: vira a ordem dos vértices para a face continuar para fora
      const a = g.attributes.position.array;
      for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
    }
    g.computeVertexNormals();
    const c = new THREE.Color(cor);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!this.baldes.has(balde)) this.baldes.set(balde, []);
    this.baldes.get(balde).push(g);
    return g;
  }
  // caixa centrada em (x, y, z); r > 0 chanfra as quinas
  caixa(b, cor, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, r = 0) {
    const geo = r > 0 ? rbox(w, h, d, Math.min(r, Math.min(w, h, d) / 2 - 1e-4)) : caixaLisa(w, h, d);
    return this.add(b, geo, cor, matriz(x, y, z, rx, ry, rz));
  }
  cil(b, cor, rt, rb, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 10) { return this.add(b, cilindro(rt, rb, h, seg), cor, matriz(x, y, z, rx, ry, rz)); }
  bola(b, cor, r, x, y, z, sx = 1, sy = 1, sz = 1, det = 1) { return this.add(b, new THREE.IcosahedronGeometry(r, det), cor, matriz(x, y, z, 0, 0, 0, sx, sy, sz)); }
  // sólido de 8 cantos (0–3 uma face, 4–7 a oposta na mesma ordem); faces viradas para fora pelo centro
  hexa(b, cor, P) {
    const c = [0, 0, 0];
    for (const p of P) { c[0] += p[0] / 8; c[1] += p[1] / 8; c[2] += p[2] / 8; }
    const pos = [];
    const A = new THREE.Vector3(); const B = new THREE.Vector3(); const C = new THREE.Vector3(); const N = new THREE.Vector3(); const D = new THREE.Vector3();
    for (const f of FACES_HEXA) {
      for (const [i, j, k] of [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]) {
        A.set(...P[i]); B.set(...P[j]); C.set(...P[k]);
        N.subVectors(B, A).cross(D.subVectors(C, A));
        if (N.lengthSq() < 1e-14) continue;
        D.set((A.x + B.x + C.x) / 3 - c[0], (A.y + B.y + C.y) / 3 - c[1], (A.z + B.z + C.z) / 3 - c[2]);
        if (N.dot(D) < 0) pos.push(...P[i], ...P[k], ...P[j]);
        else pos.push(...P[i], ...P[j], ...P[k]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return this.add(b, g, cor);
  }
  // placa a partir de um quadrilátero e um deslocamento (espessura)
  laje(b, cor, q, e) { return this.hexa(b, cor, [...q, ...q.map((p) => [p[0] + e[0], p[1] + e[1], p[2] + e[2]])]); }
  extrudar(b, cor, forma, prof, m, seg = 10) {
    return this.add(b, new THREE.ExtrudeGeometry(forma, { depth: prof, bevelEnabled: false, curveSegments: seg }), cor, m);
  }
  fundir() {
    const r = new Map();
    for (const [b, lista] of this.baldes) {
      const geo = mergeGeometries(lista, false);
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      r.set(b, compartilhar(geo));
    }
    return r;
  }
}

// geometrias juntadas de cada modelo (o mesmo veículo com os mesmos parâmetros reaproveita)
const CACHE = new Map();
function corpo(g, chave, desenhar) {
  let geos = CACHE.get(chave);
  if (!geos) { const m = new Montador(); desenhar(m); geos = m.fundir(); CACHE.set(chave, geos); }
  for (const [b, geo] of geos) {
    const malha = new THREE.Mesh(geo, materialV72(b));
    malha.name = `v72_${b}`;
    if (b === 'vidro' || b === 'luz' || b === 'letreiro') { malha.userData.semSombra = true; malha.castShadow = false; }
    g.add(malha);
  }
}

// ---------- 2D: polígonos no plano (z, y) ----------
// polilinha aberta deslocada `e` para o lado de `ref` (canto em esquadro)
function deslocar(pts, e, ref) {
  const n = pts.length; const N = [];
  for (let i = 0; i < n - 1; i++) {
    const [az, ay] = pts[i]; const [bz, by] = pts[i + 1];
    const l = Math.hypot(bz - az, by - ay) || 1;
    let nz = -(by - ay) / l; let ny = (bz - az) / l;
    if ((ref[0] - (az + bz) / 2) * nz + (ref[1] - (ay + by) / 2) * ny < 0) { nz = -nz; ny = -ny; }
    N.push([nz, ny]);
  }
  return pts.map((p, i) => {
    const a = N[Math.max(0, i - 1)]; const b = N[Math.min(n - 2, i)];
    const s = 1 + a[0] * b[0] + a[1] * b[1];
    if (s < 0.2) return [p[0] + e * b[0], p[1] + e * b[1]];
    return [p[0] + (e * (a[0] + b[0])) / s, p[1] + (e * (a[1] + b[1])) / s];
  });
}
const centro2 = (P) => P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]);
// polígono convexo encolhido f para dentro (f < 0 cresce)
function encolher(P, f) {
  const c = centro2(P); const n = P.length; const L = [];
  for (let i = 0; i < n; i++) {
    const a = P[i]; const b = P[(i + 1) % n];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / l; let ny = (b[0] - a[0]) / l;
    if ((c[0] - a[0]) * nx + (c[1] - a[1]) * ny < 0) { nx = -nx; ny = -ny; }
    L.push({ p: [a[0] + f * nx, a[1] + f * ny], d: [b[0] - a[0], b[1] - a[1]] });
  }
  return L.map((l2, i) => {
    const l1 = L[(i - 1 + n) % n];
    const den = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0];
    if (Math.abs(den) < 1e-9) return l2.p;
    const t = ((l2.p[0] - l1.p[0]) * l2.d[1] - (l2.p[1] - l1.p[1]) * l2.d[0]) / den;
    return [l1.p[0] + t * l1.d[0], l1.p[1] + t * l1.d[1]];
  });
}
// recorta o polígono pelo semiplano s·(z − z0) ≤ 0
function cortar(P, z0, s) {
  const out = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i]; const b = P[(i + 1) % P.length];
    const da = s * (a[0] - z0); const db = s * (b[0] - z0);
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const area2 = (P) => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const forma = (P) => { const s = new THREE.Shape(); P.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath(); return s; };
const caminho = (P) => { const s = new THREE.Path(); P.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath(); return s; };
// base da lateral com o recorte das rodas: de z0 (trás) até z1 (frente) em y = sol
function baseComArcos(s, z0, z1, sol, eixos, r, ra) {
  s.lineTo(z0, sol);
  for (const e of [...eixos].sort((a, b) => a - b)) {
    const dz = Math.sqrt(Math.max(0.0001, ra * ra - (sol - r) ** 2));
    s.lineTo(e - dz, sol);
    s.absarc(e, r, ra, Math.atan2(sol - r, -dz), Math.atan2(sol - r, dz), true);
  }
  s.lineTo(z1, sol);
}

// ---------- peças ----------
// roda: grupo que gira (rollWheels); pneu + aro com raios numa malha só
const GEO_RODA = new Map();
function geoRoda(r, w, dupla = false, aro = '#c9ced6') {
  const k = `${r}|${w}|${dupla}|${aro}`;
  if (!GEO_RODA.has(k)) {
    const m = new Montador();
    const pneus = dupla ? [-(w / 2 + 0.012), w / 2 + 0.012] : [0];
    for (const x of pneus) {
      m.cil('fosco', '#24262a', r, r, w, x, 0, 0, 0, 0, Math.PI / 2, 18);
      m.cil('fosco', '#303237', r * 0.93, r * 0.93, w + 0.02, x, 0, 0, 0, 0, Math.PI / 2, 18);
    }
    const xa = pneus[pneus.length - 1] + w / 2 + 0.008;
    m.cil('fosco', aro, r * 0.64, r * 0.64, 0.03, xa - 0.012, 0, 0, 0, 0, Math.PI / 2, 12);
    m.cil('fosco', '#7d848c', r * 0.5, r * 0.5, 0.03, xa - 0.004, 0, 0, 0, 0, Math.PI / 2, 10);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      m.caixa('fosco', aro, 0.03, r * 0.5, r * 0.13, xa + 0.004, Math.cos(a) * r * 0.31, Math.sin(a) * r * 0.31, a, 0, 0);
    }
    m.cil('fosco', '#e2e6ea', r * 0.15, r * 0.15, 0.05, xa + 0.006, 0, 0, 0, 0, Math.PI / 2, 8);
    m.cil('fosco', aro, r * 0.6, r * 0.6, 0.02, pneus[0] - w / 2 - 0.004, 0, 0, 0, 0, Math.PI / 2, 10); // lado de dentro
    GEO_RODA.set(k, m.fundir().get('fosco'));
  }
  return GEO_RODA.get(k);
}
function roda(g, x, y, z, r, w, dupla = false, aro) {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.userData.wheelRadius = r;
  const malha = new THREE.Mesh(geoRoda(r, w, dupla, aro), materialV72('fosco'));
  if (x < 0) malha.rotation.y = Math.PI; // aro sempre para fora
  grp.add(malha);
  g.add(grp);
  return grp;
}
function farol(g, w, h, d, x, y, z, rx = 0) {
  const m = new THREE.Mesh(rbox(w, h, d, Math.min(0.03, Math.min(w, h, d) / 2 - 1e-4)), materialV72('farol'));
  m.position.set(x, y, z); m.rotation.x = rx; m.name = 'v72_farol';
  g.add(m);
  return m;
}
// banco com almofada, encosto inclinado e apoio de cabeça; (x, z) = quadril de quem senta, piso = chão
function banco(m, { x, z, piso, cor, larg = 0.56, lugares = 1, enc = 12, cabeca = true, alt = ALTURA_ASSENTO, encH = 0.66 }) {
  // banco de carro estofado: trilhos e pé, almofada com abas laterais (o meio fica em piso + alt), encosto com abas,
  // gomos costurados e concha de trás, apoios de cabeça em hastes; com vários lugares vira um banco inteiriço
  const escuro = new THREE.Color(cor).multiplyScalar(0.72).getStyle();
  const claro = new THREE.Color(cor).lerp(new THREE.Color('#9aa0a8'), 0.18).getStyle();
  const costura = new THREE.Color(cor).multiplyScalar(0.55).getStyle();
  const topo = piso + alt;
  const n = lugares;
  const lx = (i) => (n === 1 ? 0 : (i - (n - 1) / 2) * (larg / n));
  // pé e trilhos
  m.caixa('fosco', '#2c2f35', larg - 0.2, topo - 0.14 - piso, 0.32, x, piso + (topo - 0.14 - piso) / 2, z + 0.06, 0, 0, 0, 0.02);
  for (const s of [-1, 1]) m.caixa('fosco', '#1b1d21', 0.035, 0.03, 0.5, x + s * (larg / 2 - 0.12), piso + 0.015, z + 0.06);
  // almofada: base, meio (um pouco mais baixo que as abas), abas dos lados e a frente arredondada
  m.caixa('fosco', escuro, larg, 0.07, 0.5, x, topo - 0.105, z + 0.08, 0, 0, 0, 0.03);
  m.caixa('fosco', claro, larg - 0.12, 0.08, 0.46, x, topo - 0.04, z + 0.07, 0, 0, 0, 0.035);
  for (let i = 1; i < n; i++) m.caixa('fosco', costura, 0.012, 0.06, 0.44, x + (lx(i) + lx(i - 1)) / 2, topo - 0.035, z + 0.07);
  for (const s of [-1, 1]) m.caixa('fosco', cor, 0.08, 0.13, 0.5, x + s * (larg / 2 - 0.04), topo - 0.05, z + 0.08, 0, 0, 0, 0.035);
  m.caixa('fosco', cor, larg - 0.04, 0.1, 0.09, x, topo - 0.06, z + 0.3, 0, 0, 0, 0.04);
  if (n === 1) m.caixa('fosco', '#1b1d21', 0.02, 0.03, 0.12, x + larg / 2 + 0.008, topo - 0.1, z - 0.08, 0, 0, 0, 0.006); // alavanca
  const zp = z - 0.17 - 0.07;
  m.com(matriz(x, topo - 0.06, zp, -enc * DEG), () => {
    // concha de trás, meio com gomos e abas laterais viradas para dentro
    m.caixa('fosco', escuro, larg, encH, 0.08, 0, encH / 2, -0.03, 0, 0, 0, 0.035);
    m.caixa('fosco', claro, larg - 0.14, encH - 0.08, 0.07, 0, encH / 2 - 0.01, 0.035, 0, 0, 0, 0.03);
    for (const y of [0.2, 0.36, 0.5].map((f) => f * encH / 0.66)) m.caixa('fosco', costura, larg - 0.16, 0.01, 0.008, 0, y, 0.071);
    for (let i = 1; i < n; i++) m.caixa('fosco', costura, 0.012, encH - 0.12, 0.012, (lx(i) + lx(i - 1)) / 2, encH / 2, 0.07);
    for (const s of [-1, 1]) m.caixa('fosco', cor, 0.09, encH * 0.82, 0.15, s * (larg / 2 - 0.045), encH * 0.42, 0.04, 0, -s * 0.18, 0, 0.035);
    if (!cabeca) return;
    for (let i = 0; i < n; i++) {
      const xi = lx(i);
      for (const s of [-1, 1]) m.cil('fosco', '#8d949c', 0.012, 0.012, 0.12, xi + s * 0.08, encH + 0.05, -0.01, 0, 0, 0, 5);
      m.caixa('fosco', cor, 0.3, 0.19, 0.12, xi, encH + 0.16, -0.01, 0, 0, 0, 0.05);
      m.caixa('fosco', claro, 0.24, 0.13, 0.01, xi, encH + 0.16, 0.05, 0, 0, 0, 0.004);
    }
  });
}
function volante(m, x, y, z, raio, incl, cor = '#1f2226') {
  m.com(matriz(x, y, z, incl), () => {
    m.add('fosco', new THREE.TorusGeometry(raio, 0.024, 5, 16), cor);
    for (const a of [0, 2.2, -2.2]) m.caixa('fosco', cor, 0.03, raio, 0.025, Math.sin(a) * raio / 2, -Math.cos(a) * raio / 2, 0, 0, 0, a);
    m.cil('fosco', '#3a3f46', raio * 0.28, raio * 0.28, 0.05, 0, 0, 0.01, Math.PI / 2, 0, 0, 10);
    m.cil('fosco', '#30343a', 0.035, 0.045, 0.34, 0, 0, 0.19, Math.PI / 2, 0, 0, 8);
  });
}
// mostrador redondo virado para trás (−Z), centro em (x, y, z)
function mostrador(m, x, y, z, r, ang = 0.6) {
  m.cil('fosco', '#15171a', r + 0.012, r + 0.012, 0.02, x, y, z + 0.006, Math.PI / 2, 0, 0, 14);
  m.cil('fosco', '#f3f1ea', r, r, 0.02, x, y, z, Math.PI / 2, 0, 0, 14);
  m.caixa('fosco', '#d9302a', 0.008, r * 0.85, 0.008, x + Math.sin(ang) * r * 0.4, y + Math.cos(ang) * r * 0.4, z - 0.012, 0, 0, -ang);
}
function espelhoInterno(m, y, z) {
  m.caixa('fosco', '#2a2d33', 0.03, 0.07, 0.03, 0, y + 0.06, z + 0.01);
  m.caixa('fosco', '#2a2d33', 0.27, 0.085, 0.04, 0, y, z, 0, 0, 0, 0.015);
  m.caixa('espelho', '#ffffff', 0.245, 0.065, 0.006, 0, y, z - 0.021);
}
// retrovisor externo do lado +X: haste saindo de (x, y, z) para fora
function retrovisor(m, cor, x, y, z, braco = 0.14, esc = 1) {
  m.caixa('fosco', '#24272c', braco, 0.04, 0.06, x + braco / 2, y, z, 0, 0, 0, 0.012);
  m.caixa('pintura', cor, 0.2 * esc, 0.13 * esc, 0.1, x + braco + 0.07 * esc, y + 0.02, z, 0, 0, 0, 0.03);
  m.caixa('espelho', '#ffffff', 0.17 * esc, 0.1 * esc, 0.006, x + braco + 0.07 * esc, y + 0.02, z - 0.052);
}
function placa(m, x, y, z, frente = 1) {
  m.caixa('fosco', '#f4f4f0', 0.42, 0.14, 0.02, x, y, z);
  m.caixa('fosco', '#1f4fb5', 0.42, 0.032, 0.022, x, y + 0.054, z);
  m.caixa('fosco', '#2b2d31', 0.3, 0.035, 0.024, x, y - 0.012, z + frente * 0.002);
}

// =====================================================================================================
// CARROCERIA GENÉRICA (carros, vans, cabines de caminhão)
// =====================================================================================================
// o = { L, W, r, eixos, sol, piso, cint, teto, zPara, zTopo, zFimTeto, zVigia, frente[], traseira[], colunas[], fileiras[] ... }
function prepararCarro(o) {
  const c = {
    t: 0.05, tg: 0.045, ombro: 0.07, tumble: 8 * DEG, r: 0.36, lw: 0.26, sol: 0.28, piso: 0.32, quadro: 0.065, coluna: 0.07,
    interior: '#3d4249', painel: '#2a2d33', forro: '#d8d3c7', carpete: '#33363c', aro: '#c9ced6', ...o,
  };
  c.ra = c.r + 0.075;
  c.xb = c.W / 2 - c.ombro;
  c.cosT = Math.cos(c.tumble);
  c.xo = (y) => c.xb - (y - c.cint) * Math.tan(c.tumble); // face de fora da lateral de cima na altura y
  c.in = c.W / 2 - c.t; // face de dentro da porta
  // perfil de fora da parte de baixo: frente (do chão até a base do para-brisa) + traseira (da base do vidro de trás ao chão)
  c.perfil = [...c.frente, ...c.traseira];
  c.tipos = c.perfil.slice(0, -1).map((p, i) => (i === c.frente.length - 1 ? 'cint' : p[2] || 'pele'));
  c.ref = [0, (c.sol + c.cint) / 2];
  c.estufa = c.estufaPts || [[c.zPara, c.cint], [c.zTopo, c.teto], [c.zFimTeto, c.teto], [c.zVigia, c.cint]];
  // assentos (pés no piso, quadril sobre a almofada)
  c.xs = c.xs ?? Math.min(0.47, c.W * 0.225);
  c.assentos = [];
  for (const f of c.fileiras) {
    const pos = f.lugares || (f.tipo === 'frente' ? [c.xs, -c.xs] : f.n === 2 ? [0.42, -0.42] : [0.5, 0, -0.5]);
    pos.forEach((x, i) => c.assentos.push({ pos: [x, c.piso, f.z], giro: 0, altura: ALTURA_ASSENTO, borda: 0.35, tipo: 'banco_carro', nome: f.tipo === 'frente' ? (i ? 'passageiro' : 'motorista') : `fileira${c.fileiras.indexOf(f) + 1}_${i + 1}`, ...(f.tipo === 'frente' && !i ? { motorista: true } : {}) }));
  }
  return c;
}

// lataria + vidros + interior de um carro (tudo no montador)
function desenharCarro(m, c, cor) {
  const { W, L, t, tg, piso, cint, teto, sol } = c;
  const cv = c.corVidro;
  // --- lateral de baixo (portas, para-lamas), com o recorte das rodas
  const topo = deslocar(c.perfil.map((p) => [p[0], p[1]]), 0.012, c.ref);
  const s = forma(topo);
  s.curves.pop(); // tira o fechamento: a base com os arcos fecha a forma
  baseComArcos(s, topo[topo.length - 1][0], topo[0][0], sol, c.eixos, c.r, c.ra);
  s.closePath();
  m.espelhado(() => m.extrudar('pintura', cor, s, t, new THREE.Matrix4().makeTranslation(W / 2, 0, 0).multiply(BASE_LADO), 12));
  // --- casca: capô, frente, tampa do porta-malas, traseira (largura toda) e ombros (só nas laterais)
  for (let i = 0; i < c.perfil.length - 1; i++) {
    const [az, ay] = c.perfil[i]; const [bz, by] = c.perfil[i + 1];
    const l = Math.hypot(bz - az, by - ay); if (l < 1e-3) continue;
    let nz = -(by - ay) / l; let ny = (bz - az) / l;
    if ((c.ref[0] - (az + bz) / 2) * nz + (c.ref[1] - (ay + by) / 2) * ny < 0) { nz = -nz; ny = -ny; }
    if (c.tipos[i] === 'cint') {
      const x0 = c.xb - tg - 0.012; const x1 = W / 2 + 0.006;
      m.espelhado(() => m.caixa('pintura', cor, x1 - x0, 0.045, Math.abs(bz - az), (x0 + x1) / 2, cint - 0.0225, (az + bz) / 2));
      continue;
    }
    const h = W / 2 + 0.006; const e = 0.05;
    const corP = c.corPele?.(i) || cor;
    m.laje('pintura', corP, [[-h, ay, az], [h, ay, az], [h, by, bz], [-h, by, bz]], [0, ny * e, nz * e]);
  }
  // --- lateral de cima (colunas + molduras), vidros laterais, para-brisa, vidro de trás, teto e forro
  if (!c.aberto) {
    const hOf = (y) => (y - cint) / c.cosT;
    const G = c.estufa.map(([z, y]) => [z, hOf(Math.min(y, teto - 0.012))]);
    G[0][1] = -0.012; G[G.length - 1][1] = -0.012;
    const Gi = encolher(c.estufa.map(([z, y]) => [z, hOf(y)]), c.quadro);
    const lim = [Infinity, ...[...c.colunas].sort((a, b) => b - a), -Infinity];
    const janelas = [];
    for (let k = 0; k < lim.length - 1; k++) {
      if (c.janelas && !c.janelas.includes(k)) continue;
      let P = Gi;
      if (lim[k] !== Infinity) P = cortar(P, lim[k] - c.coluna, 1);
      if (lim[k + 1] !== -Infinity) P = cortar(P, lim[k + 1] + c.coluna, -1);
      if (P.length >= 3 && area2(P) > 0.02) janelas.push(P);
    }
    const sg = forma(G);
    sg.holes = janelas.map(caminho);
    m.espelhado(() => {
      const M = new THREE.Matrix4().makeTranslation(c.xb, cint, 0).multiply(new THREE.Matrix4().makeRotationZ(c.tumble)).multiply(BASE_LADO);
      m.extrudar('pintura', c.corEstufa || cor, sg, tg, M);
      for (const P of janelas) m.extrudar('vidro', cv, forma(encolher(P, -0.016)), 0.012, M.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, tg / 2 - 0.006)));
    });
    // teto (cada trecho de cima da estufa) com forro por baixo
    const E = c.estufa;
    for (let i = 1; i < E.length - 2; i++) {
      const [az, ay] = E[i]; const [bz, by] = E[i + 1];
      const ha = c.xo(ay) + 0.014; const hb = c.xo(by) + 0.014;
      const ext = i === 1 ? 0.03 : 0; const ext2 = i === E.length - 3 ? -0.03 : 0;
      m.laje('pintura', cor, [[-ha, ay, az + ext], [ha, ay, az + ext], [hb, by, bz + ext2], [-hb, by, bz + ext2]], [0, -0.06, 0]);
      const fa = c.xo(ay) - tg - 0.004; const fb = c.xo(by) - tg - 0.004;
      m.laje('fosco', c.forro, [[-fa, ay - 0.068, az], [fa, ay - 0.068, az], [fb, by - 0.068, bz], [-fb, by - 0.068, bz]], [0, -0.022, 0]);
    }
    // para-brisa e vidro de trás (entre as colunas), um pouco para dentro da linha da lataria
    const vidroPlano = (A, B, dentro) => {
      const [az, ay] = A; const [bz, by] = B;
      const l = Math.hypot(bz - az, by - ay); const nz = -(by - ay) / l * dentro; const ny = (bz - az) / l * dentro;
      const off = 0.025;
      const ya = ay + 0.01; const yb = by - 0.07;
      const ka = (ya - ay) / (by - ay); const kb = (yb - ay) / (by - ay);
      const za = az + (bz - az) * ka; const zb = az + (bz - az) * kb;
      const xa = c.xo(ya) - tg * 0.5; const xb = c.xo(yb) - tg * 0.5;
      m.laje('vidro', cv, [[-xa, ya + ny * off, za + nz * off], [xa, ya + ny * off, za + nz * off], [xb, yb + ny * off, zb + nz * off], [-xb, yb + ny * off, zb + nz * off]], [0, ny * 0.012, nz * 0.012]);
    };
    vidroPlano(E[0], E[1], -1);
    const n = E.length;
    if (c.semVigia) {
      const [az, ay] = E[n - 2]; const [bz, by] = E[n - 1];
      const ha = c.xo(ay) + 0.006; const hb = c.xo(by) + 0.006;
      m.laje('pintura', cor, [[-ha, ay, az], [ha, ay, az], [hb, by, bz], [-hb, by, bz]], [0, 0, 0.05]);
    } else vidroPlano(E[n - 1], E[n - 2], 1);
    // borracha escura em volta do para-brisa (base)
    m.caixa('fosco', '#1d1f23', 2 * c.xo(cint) - 0.02, 0.025, 0.05, 0, cint + 0.012, c.zPara - 0.03);
    espelhoInterno(m, teto - 0.2, E[1][0] - 0.12);
    // quebra-sol
    m.espelhado(() => m.caixa('fosco', c.forro, 0.42, 0.018, 0.2, c.xs, teto - 0.1, E[1][0] - 0.16, -0.15, 0, 0, 0.008));
  } else {
    // conversível: só o para-brisa com moldura
    const [az, ay] = [c.zPara, cint]; const zt = c.zPara - 0.32; const yt = cint + 0.48;
    m.espelhado(() => m.laje('pintura', cor, [[c.xb - 0.04, ay, az], [c.xb + 0.02, ay, az], [c.xb - 0.01, yt, zt], [c.xb - 0.07, yt, zt]], [0, 0, -0.05]));
    m.laje('pintura', cor, [[-c.xb + 0.04, yt - 0.04, zt + 0.01], [c.xb - 0.04, yt - 0.04, zt + 0.01], [c.xb - 0.04, yt, zt], [-c.xb + 0.04, yt, zt]], [0, 0, -0.05]);
    m.laje('vidro', cv, [[-c.xb + 0.05, ay + 0.02, az - 0.03], [c.xb - 0.05, ay + 0.02, az - 0.03], [c.xb - 0.07, yt - 0.04, zt - 0.02], [-c.xb + 0.07, yt - 0.04, zt - 0.02]], [0, 0, -0.012]);
    m.caixa('fosco', '#2a2d33', 0.2, 0.06, 0.03, 0, yt - 0.08, zt - 0.06);
    m.caixa('espelho', '#ffffff', 0.18, 0.045, 0.006, 0, yt - 0.08, zt - 0.078);
  }
  // --- piso (estreito onde passam as rodas) e caixas de roda por dentro
  // a faixa estreita acompanha a parede da caixa de roda (raio ra + 0.035), entrando 4 mm nela: sem fresta para o chão
  const R2p = c.ra + 0.035; const dzP = Math.sqrt(Math.max(0.0001, R2p * R2p - (sol - c.r) ** 2)) - 0.004;
  const faixas = c.eixos.map((e) => [e - dzP, e + dzP]).sort((a, b) => a[0] - b[0]);
  const zMin = -L / 2 + 0.06; const zMax = L / 2 - 0.06;
  let z0 = zMin;
  const pisoPeca = (a, b, larg) => { if (b - a > 0.01) m.caixa('fosco', c.carpete, larg, piso - sol + 0.03, b - a, 0, (piso + sol - 0.03) / 2, (a + b) / 2); };
  for (const [a, b] of faixas) { pisoPeca(z0, Math.max(z0, a), 2 * c.in); pisoPeca(Math.max(z0, a), b, 2 * (W / 2 - 0.415)); z0 = b; }
  pisoPeca(z0, zMax, 2 * c.in);
  for (const e of c.eixos) {
    const dz = Math.sqrt(Math.max(0.0001, c.ra * c.ra - (sol - c.r) ** 2));
    const anel = new THREE.Shape();
    const R2 = c.ra + 0.035; const dz2 = Math.sqrt(Math.max(0.0001, R2 * R2 - (sol - c.r) ** 2));
    anel.moveTo(e - dz2, sol);
    anel.absarc(e, c.r, R2, Math.atan2(sol - c.r, -dz2), Math.atan2(sol - c.r, dz2), true);
    anel.lineTo(e + dz, sol);
    anel.absarc(e, c.r, c.ra, Math.atan2(sol - c.r, dz), Math.atan2(sol - c.r, -dz), false);
    anel.closePath();
    const parede = new THREE.Shape();
    parede.moveTo(e - dz2, sol);
    parede.absarc(e, c.r, R2, Math.atan2(sol - c.r, -dz2), Math.atan2(sol - c.r, dz2), true);
    parede.closePath();
    m.espelhado(() => {
      m.extrudar('fosco', '#1b1c1f', anel, 0.4 - t, new THREE.Matrix4().makeTranslation(W / 2 - t, 0, 0).multiply(BASE_LADO));
      m.extrudar('fosco', c.interior === '#3d4249' ? '#2f3338' : c.interior, parede, 0.03, new THREE.Matrix4().makeTranslation(W / 2 - 0.4, 0, 0).multiply(BASE_LADO));
    });
  }
  if (!c.semInterior) interiorCarro(m, c, cor);
  detalhesCarro(m, c, cor);
}

// painel, bancos, console, portas por dentro
function interiorCarro(m, c, cor) {
  const { piso, cint, W } = c;
  const fr = c.fileiras.find((f) => f.tipo === 'frente');
  const zH = fr.z;
  const zPainel = zH + (c.painelDist ?? 0.62);
  const yVol = piso + 0.385 + 0.43;
  // parede corta-fogo e painel
  const zFogo = Math.min(c.zPara - 0.05, zH + 0.86);
  m.caixa('fosco', '#26292e', 2 * c.in, cint - piso, 0.05, 0, (cint + piso) / 2, zFogo + 0.025);
  const yP0 = Math.max(piso + 0.62, cint - 0.34);
  const zFrentePainel = c.zPara - 0.02;
  m.caixa('fosco', c.painel, 2 * c.in, cint + 0.03 - yP0, zFrentePainel - zPainel, 0, (cint + 0.03 + yP0) / 2, (zFrentePainel + zPainel) / 2, 0, 0, 0, 0.03);
  m.caixa('fosco', '#3a3e45', 2 * c.in - 0.04, 0.03, 0.1, 0, cint - 0.02, zPainel - 0.03, 0, 0, 0, 0.01); // friso
  // painel de instrumentos do motorista (lado +X) com dois mostradores
  const xm = c.xs;
  m.caixa('fosco', '#1d1f23', 0.46, 0.13, 0.16, xm, cint + 0.06, zPainel + 0.05, 0, 0, 0, 0.03);
  mostrador(m, xm - 0.1, cint - 0.03, zPainel - 0.012, 0.062, 0.9);
  mostrador(m, xm + 0.1, cint - 0.03, zPainel - 0.012, 0.062, -0.4);
  // tela central, saídas de ar e porta-luvas
  m.caixa('tela', '#ffffff', 0.27, 0.16, 0.02, 0, cint - 0.1, zPainel - 0.012, -0.12, 0, 0);
  for (const x of [-0.2, 0.2, xm + 0.3, -xm - 0.3]) m.caixa('fosco', '#15171a', 0.12, 0.05, 0.012, x, cint - 0.03, zPainel - 0.006);
  m.caixa('fosco', '#3a3e45', 0.38, 0.006, 0.012, -xm, cint - 0.16, zPainel - 0.006);
  volante(m, xm, yVol, zH + 0.47, 0.18, -0.45);
  // pedais
  for (const dx of [-0.13, 0, 0.13]) m.caixa('fosco', '#2b2e33', 0.07, 0.11, 0.025, xm + dx, piso + 0.1, zH + 0.66, -0.5, 0, 0, 0.005);
  // console central com câmbio e freio de mão
  if (!c.semConsole) {
    m.caixa('fosco', '#2c2f35', 0.2, 0.36, zPainel - (zH - 0.22), 0, piso + 0.18, (zPainel + zH - 0.22) / 2, 0, 0, 0, 0.03);
    m.cil('fosco', '#9aa1a9', 0.012, 0.012, 0.2, 0, piso + 0.45, zH + 0.3, -0.15, 0, 0, 6);
    m.bola('fosco', '#1a1c20', 0.038, 0, piso + 0.56, zH + 0.28, 1, 1, 1, 1);
    m.caixa('fosco', '#1a1c20', 0.05, 0.04, 0.2, 0, piso + 0.39, zH - 0.02, 0.2, 0, 0, 0.01);
  }
  // bancos
  for (const f of c.fileiras) {
    if (f.tipo === 'frente') for (const x of [c.xs, -c.xs]) banco(m, { x, z: f.z, piso, cor: c.interior, larg: 0.56 });
    else {
      const lugares = f.lugares || (f.n === 2 ? [0.42, -0.42] : [0.5, 0, -0.5]);
      const larg = Math.min(2 * (W / 2 - 0.42), Math.max(...lugares) - Math.min(...lugares) + 0.56);
      const xm = (Math.max(...lugares) + Math.min(...lugares)) / 2;
      banco(m, { x: Math.max(-(W / 2 - 0.42) + larg / 2, Math.min(W / 2 - 0.42 - larg / 2, xm)), z: f.z, piso, cor: c.interior, larg, lugares: lugares.length, encH: 0.62 });
    }
  }
  // portas por dentro: forro com apoio de braço (entre o painel e o fim da cabine)
  const zIni = zPainel - 0.05; const zFim = c.fimCabine ?? (c.fileiras[c.fileiras.length - 1].z - 0.35);
  m.espelhado(() => {
    m.caixa('fosco', '#4a5059', 0.03, cint - 0.06 - (piso + 0.05), zIni - zFim, c.in - 0.016, (cint - 0.06 + piso + 0.05) / 2, (zIni + zFim) / 2);
    m.caixa('fosco', '#3a3f46', 0.07, 0.05, zIni - zFim - 0.2, c.in - 0.05, piso + 0.5, (zIni + zFim) / 2, 0, 0, 0, 0.015);
  });
  // atrás do último banco: parede do porta-malas (sedã) ou tampão (hatch)
  if (c.portaMalas) {
    const zr = c.fileiras[c.fileiras.length - 1].z - 0.42;
    m.caixa('fosco', '#2a2d33', 2 * c.in, cint - piso - 0.02, 0.04, 0, (cint + piso - 0.02) / 2, zr);
    m.caixa('fosco', '#2a2d33', 2 * c.in, 0.025, Math.abs(zr - c.zVigia), 0, cint - 0.03, (zr + c.zVigia) / 2);
  }
}

// frente, traseira, frisos, maçanetas, retrovisores, placas
function detalhesCarro(m, c, cor) {
  const { W, L, cint, sol } = c;
  const zf = c.perfil[0][0]; const zt = c.perfil[c.perfil.length - 1][0];
  const yFar = c.yFarol ?? (c.frente[c.frente.length - 3]?.[1] ?? cint) - 0.14;
  // para-choques
  const corPara = c.corParachoque || '#2e3136';
  m.caixa('fosco', corPara, W + 0.04, 0.24, 0.18, 0, sol + 0.13, zf + 0.03, 0, 0, 0, 0.06);
  m.caixa('fosco', corPara, W + 0.04, 0.24, 0.18, 0, sol + 0.13, zt - 0.03, 0, 0, 0, 0.06);
  if (!c.semGrade) {
    m.caixa('fosco', '#1c1e22', W * 0.42, 0.16, 0.03, 0, yFar - 0.02, zf + 0.005, 0, 0, 0, 0.02);
    for (let k = 0; k < 3; k++) m.caixa('fosco', '#4a4f57', W * 0.4, 0.012, 0.035, 0, yFar - 0.07 + k * 0.05, zf + 0.007);
  }
  placa(m, 0, sol + 0.14, zf + 0.13, 1);
  placa(m, 0, sol + 0.14, zt - 0.13, -1);
  // luzes de trás (lanternas acesas), ré e setas
  const yLan = c.yLanterna ?? Math.min(cint - 0.1, (c.traseira[1]?.[1] ?? cint) - 0.12);
  m.espelhado(() => {
    m.caixa('lanterna', '#ffffff', 0.34, 0.15, 0.05, W / 2 - 0.26, yLan, zt - 0.012, 0, 0, 0, 0.02);
    m.caixa('fosco', '#f2f2ee', 0.1, 0.06, 0.05, W / 2 - 0.5, yLan - 0.02, zt - 0.01, 0, 0, 0, 0.01);
    m.caixa('fosco', '#f5a623', 0.1, 0.05, 0.05, W / 2 - 0.14, yFar - 0.11, zf + 0.012, 0, 0, 0, 0.01);
    // frisos das portas e maçanetas
    for (const z of c.frisos) m.caixa('fosco', '#1c1f24', 0.008, cint - 0.04 - (sol + 0.06), 0.014, W / 2 + 0.002, (cint - 0.04 + sol + 0.06) / 2, z);
    for (const z of c.macanetas) m.caixa('pintura', '#cfd4da', 0.02, 0.035, 0.15, W / 2 + 0.008, cint - 0.12, z, 0, 0, 0, 0.008);
    // retrovisor externo
    if (!c.semRetrovisor) retrovisor(m, cor, W / 2 - 0.02, cint + 0.1, c.zPara - 0.16);
  });
  // escapamento
  m.cil('fosco', '#7d848c', 0.035, 0.035, 0.2, -W / 2 + 0.4, sol + 0.02, zt + 0.02, Math.PI / 2, 0, 0, 8);
}

function extrasCarro(g, c) {
  const zf = c.perfil[0][0];
  const yFar = c.yFarol ?? (c.frente[c.frente.length - 3]?.[1] ?? c.cint) - 0.14;
  if (!c.semFarol) for (const s of [-1, 1]) farol(g, c.farolW ?? 0.34, 0.15, 0.06, s * (c.W / 2 - 0.27), yFar, zf + 0.012);
  for (const e of c.eixos) for (const s of [-1, 1]) roda(g, s * (c.W / 2 - c.lw / 2 - 0.035), c.r, e, c.r, c.lw, false, c.aro);
  g.userData.assentos = c.assentos.map((a) => ({ ...a, pos: [...a.pos] }));
}

// ---------- tipos de carro ----------
// perfil: [z, y] (+ 'cint' quando o trecho que começa ali é só ombro lateral, ex.: borda da caçamba)
function cfgCarro(tipo) {
  const base = (o) => o;
  const T = {
    sedan: () => base({
      L: 4.8, W: 2.0, eixos: [1.52, -1.55], cint: 1.05, teto: 2.04, zPara: 1.27, zTopo: 0.52, zFimTeto: -0.98, zVigia: -1.64,
      frente: [[2.37, 0.28], [2.37, 0.8], [2.22, 0.93], [1.27, 1.05]], traseira: [[-1.64, 1.05], [-2.22, 1.03], [-2.37, 0.9], [-2.37, 0.28]],
      colunas: [-0.24], fileiras: [{ tipo: 'frente', z: 0.2 }, { tipo: 'banco', z: -0.7 }], portaMalas: true,
      frisos: [1.24, -0.24, -1.05], macanetas: [-0.1, -0.92],
    }),
    hatch: () => base({
      L: 4.3, W: 2.0, eixos: [1.36, -1.38], cint: 1.05, teto: 2.04, zPara: 1.12, zTopo: 0.4, zFimTeto: -1.32, zVigia: -1.98,
      frente: [[2.12, 0.28], [2.12, 0.8], [1.97, 0.94], [1.12, 1.05]], traseira: [[-1.98, 1.05], [-2.12, 0.95], [-2.12, 0.28]],
      colunas: [-0.2], fileiras: [{ tipo: 'frente', z: 0.3 }, { tipo: 'banco', z: -0.56 }], tampao: true,
      frisos: [1.09, -0.2, -0.9], macanetas: [-0.06, -0.78],
    }),
    compacto: () => base({
      L: 4.0, W: 1.96, eixos: [1.26, -1.28], cint: 1.04, teto: 2.03, zPara: 1.0, zTopo: 0.32, zFimTeto: -1.3, zVigia: -1.84,
      frente: [[1.97, 0.28], [1.97, 0.8], [1.83, 0.93], [1.0, 1.04]], traseira: [[-1.84, 1.04], [-1.97, 0.94], [-1.97, 0.28]],
      colunas: [-0.2], fileiras: [{ tipo: 'frente', z: 0.25 }, { tipo: 'banco', z: -0.6, n: 2 }],
      frisos: [0.97, -0.2, -0.86], macanetas: [-0.06, -0.74],
    }),
    perua: () => base({
      L: 4.95, W: 2.0, eixos: [1.56, -1.6], cint: 1.05, teto: 2.04, zPara: 1.3, zTopo: 0.56, zFimTeto: -2.18, zVigia: -2.36,
      frente: [[2.45, 0.28], [2.45, 0.8], [2.3, 0.93], [1.3, 1.05]], traseira: [[-2.36, 1.05], [-2.45, 0.95], [-2.45, 0.28]],
      colunas: [-0.22, -1.12], fileiras: [{ tipo: 'frente', z: 0.22 }, { tipo: 'banco', z: -0.64 }],
      frisos: [1.27, -0.22, -1.08], macanetas: [-0.08, -0.94],
    }),
    suv: () => base({
      L: 4.85, W: 2.1, r: 0.42, sol: 0.4, piso: 0.46, eixos: [1.5, -1.55], cint: 1.3, teto: 2.2, zPara: 1.3, zTopo: 0.64, zFimTeto: -1.98, zVigia: -2.3,
      frente: [[2.42, 0.4], [2.42, 1.05], [2.3, 1.16], [1.3, 1.3]], traseira: [[-2.3, 1.3], [-2.42, 1.2], [-2.42, 0.4]],
      colunas: [-0.22, -1.14], fileiras: [{ tipo: 'frente', z: 0.24 }, { tipo: 'banco', z: -0.64 }], rack: true,
      frisos: [1.27, -0.22, -1.06], macanetas: [-0.08, -0.92], corParachoque: '#26282c',
    }),
    jipe: () => base({
      L: 4.15, W: 2.05, r: 0.44, sol: 0.46, piso: 0.5, eixos: [1.34, -1.3], cint: 1.32, teto: 2.25, zPara: 1.0, zTopo: 0.84, zFimTeto: -1.97, zVigia: -2.0,
      frente: [[2.07, 0.46], [2.07, 1.2], [2.0, 1.27], [1.0, 1.32]], traseira: [[-2.0, 1.32], [-2.07, 1.28], [-2.07, 0.46]],
      colunas: [-0.18, -1.08], fileiras: [{ tipo: 'frente', z: 0.22 }, { tipo: 'banco', z: -0.62, n: 2 }], estepe: true, corParachoque: '#1f2024',
      frisos: [0.97, -0.18, -0.86], macanetas: [-0.04, -0.74], farolW: 0.22,
    }),
    picape: () => base({
      L: 5.45, W: 2.1, r: 0.42, sol: 0.4, piso: 0.46, eixos: [1.98, -1.78], cint: 1.28, teto: 2.18, zPara: 1.72, zTopo: 1.04, zFimTeto: -0.55, zVigia: -0.6,
      frente: [[2.72, 0.4], [2.72, 1.04], [2.6, 1.15], [1.72, 1.28]], traseira: [[-0.6, 1.28, 'cint'], [-2.7, 1.28], [-2.7, 0.4]],
      colunas: [0.24], fileiras: [{ tipo: 'frente', z: 0.66 }, { tipo: 'banco', z: -0.2, n: 2, lugares: [0.42, -0.42] }], cacamba: true, semVigiaAlta: true,
      frisos: [1.69, 0.24, -0.58], macanetas: [0.38, -0.44], fimCabine: -0.56,
    }),
    minivan: () => base({
      L: 5.05, W: 2.1, r: 0.38, sol: 0.32, piso: 0.38, eixos: [1.7, -1.66], cint: 1.15, teto: 2.2, zPara: 1.55, zTopo: 0.76, zFimTeto: -2.3, zVigia: -2.44,
      frente: [[2.52, 0.32], [2.52, 0.86], [2.36, 0.99], [1.55, 1.15]], traseira: [[-2.44, 1.15], [-2.52, 1.05], [-2.52, 0.32]],
      colunas: [-0.02, -0.92], fileiras: [{ tipo: 'frente', z: 0.46 }, { tipo: 'banco', z: -0.42 }, { tipo: 'banco', z: -1.32, n: 2 }],
      frisos: [1.52, -0.02, -1.0], macanetas: [0.12, -0.86],
    }),
    esportivo: () => base({
      L: 4.65, W: 2.08, r: 0.36, sol: 0.22, piso: 0.24, eixos: [1.45, -1.5], cint: 0.92, teto: 1.95, zPara: 1.02, zTopo: 0.24, zFimTeto: -0.55, zVigia: -1.48,
      frente: [[2.3, 0.22], [2.3, 0.56], [2.1, 0.7], [1.02, 0.92]], traseira: [[-1.48, 0.92], [-2.2, 0.95], [-2.3, 0.8], [-2.3, 0.22]],
      colunas: [], fileiras: [{ tipo: 'frente', z: -0.1 }], aerofolio: true, portaMalas: false, tumble: 11 * DEG,
      frisos: [0.98, -0.62], macanetas: [-0.48], yFarol: 0.6,
    }),
    conversivel: () => base({
      L: 4.5, W: 2.0, eixos: [1.42, -1.45], cint: 1.0, teto: 1.9, zPara: 1.12, zTopo: 0.5, zFimTeto: -0.9, zVigia: -1.38,
      frente: [[2.22, 0.28], [2.22, 0.78], [2.08, 0.9], [1.12, 1.0]], traseira: [[-1.38, 1.0], [-2.1, 0.98], [-2.22, 0.86], [-2.22, 0.28]],
      colunas: [], fileiras: [{ tipo: 'frente', z: 0.12 }, { tipo: 'banco', z: -0.74, n: 2 }], aberto: true, capota: true,
      frisos: [1.09, -0.38], macanetas: [-0.24],
    }),
    antigo: () => {
      const arco = []; const n = 7;
      for (let i = 0; i <= n; i++) { const a = Math.PI * (0.92 - 0.84 * (i / n)); arco.push([-0.28 + Math.cos(a) * 1.05, 1.0 + Math.sin(a) * 1.18]); }
      return base({
        L: 4.15, W: 1.96, r: 0.38, sol: 0.34, piso: 0.36, eixos: [1.32, -1.3], cint: 1.0, teto: 2.18, zPara: 0.97, zTopo: 0.35, zFimTeto: -0.9, zVigia: -1.25,
        estufaPts: [[0.9, 1.0], ...arco.slice(1, -1).reverse().map(([z, y]) => [-z - 0.56, y]).reverse(), [-1.25, 1.0]],
        frente: [[2.07, 0.34], [2.07, 0.6], [1.95, 0.8], [1.6, 0.94], [0.9, 1.0]], traseira: [[-1.25, 1.0], [-1.75, 0.92], [-2.0, 0.72], [-2.07, 0.5], [-2.07, 0.34]],
        colunas: [-0.32], fileiras: [{ tipo: 'frente', z: 0.1 }, { tipo: 'banco', z: -0.62, n: 2 }], paralamas: true, semGrade: true, yFarol: 0.78,
        frisos: [0.86, -0.36], macanetas: [-0.22], semConsole: false,
      });
    },
    van: () => base({
      L: 5.6, W: 2.15, r: 0.4, sol: 0.38, piso: 0.5, eixos: [2.08, -1.92], cint: 1.38, teto: 2.75, zPara: 2.0, zTopo: 1.42, zFimTeto: -2.74, zVigia: -2.76,
      frente: [[2.8, 0.38], [2.8, 1.06], [2.66, 1.2], [2.0, 1.38]], traseira: [[-2.76, 1.38], [-2.8, 1.3], [-2.8, 0.38]],
      colunas: [0.52, -0.42, -1.4], fileiras: [{ tipo: 'frente', z: 1.0 }, { tipo: 'banco', z: 0.05 }, { tipo: 'banco', z: -0.9 }, { tipo: 'banco', z: -1.88, lugares: [0.46, -0.46] }],
      frisos: [1.97, 0.52, -0.9], macanetas: [0.66, -0.76], fimCabine: -2.3,
    }),
  };
  const c = T[tipo]();
  return c;
}

// pintura: tipo + cor + extras (faixa, luminoso, giroflex...) → grupo pronto
function fazerCarro(g, tipo, p, extra = {}) {
  const cor = p.cor || p.color || '#d9473a';
  const o = { ...cfgCarro(tipo), ...(extra.cfg || {}) };
  const c = prepararCarro(o);
  const chave = `carro|${tipo}|${cor}|${JSON.stringify(extra.chave || '')}`;
  corpo(g, chave, (m) => {
    desenharCarro(m, c, cor);
    acabamentoTipo(m, c, cor);
    extra.desenhar?.(m, c, cor);
  });
  extrasCarro(g, c);
  extra.depois?.(g, c, cor);
  g.userData.interiorV7 = true;
  return c;
}

// detalhes que dependem do tipo (caçamba da picape, estepe, rack, aerofólio, capota, para-lamas redondos)
function acabamentoTipo(m, c, cor) {
  const { W, cint, piso } = c;
  if (c.rack) m.espelhado(() => { m.caixa('fosco', '#2b2e33', 0.05, 0.05, 2.3, c.xo(c.teto) - 0.1, c.teto + 0.06, -0.6); for (const z of [0.5, -1.7]) m.caixa('fosco', '#2b2e33', 0.05, 0.07, 0.06, c.xo(c.teto) - 0.1, c.teto + 0.02, z); });
  if (c.cacamba) {
    const zc = c.zVigia - 0.02; const zt = -c.L / 2 + 0.05; const yC = 0.9;
    m.caixa('fosco', '#2c2f34', 2 * c.in, 0.05, zc - zt, 0, yC - 0.025, (zc + zt) / 2); // assoalho da caçamba
    m.caixa('pintura', cor, 2 * c.xb, cint - piso + 0.02, 0.05, 0, (cint + piso) / 2, zc - 0.005); // parede de trás da cabine
    for (const e of c.eixos.filter((e) => e < 0)) m.espelhado(() => m.caixa('fosco', '#2c2f34', 0.36, 0.2, 2 * c.ra + 0.1, c.in - 0.18, yC + 0.1, e, 0, 0, 0, 0.04));
    m.espelhado(() => m.caixa('fosco', '#2b2e33', 0.04, 0.04, zc - zt - 0.3, c.in - 0.02, cint + 0.02, (zc + zt) / 2));
    // vidro de trás da cabine (o da estufa fica no fim da cabine)
  }
  if (c.estepe) {
    m.cil('fosco', '#24262a', c.r * 0.95, c.r * 0.95, 0.24, 0, 1.05, -c.L / 2 - 0.15, Math.PI / 2, 0, 0, 16);
    m.cil('fosco', '#c9ced6', c.r * 0.6, c.r * 0.6, 0.26, 0, 1.05, -c.L / 2 - 0.15, Math.PI / 2, 0, 0, 10);
    m.caixa('fosco', '#2b2e33', 0.12, 0.12, 0.08, 0, 1.05, -c.L / 2 - 0.02);
  }
  if (c.aerofolio) {
    m.caixa('pintura', '#1f2226', 1.8, 0.05, 0.32, 0, 1.18, -2.08, 0.1, 0, 0, 0.02);
    m.espelhado(() => m.caixa('pintura', '#1f2226', 0.05, 0.24, 0.12, 0.72, 1.04, -2.06));
  }
  if (c.capota) m.caixa('fosco', '#2b2e33', 2 * c.in - 0.1, 0.2, 0.42, 0, cint + 0.06, c.zVigia + 0.25, 0, 0, 0, 0.08);
  if (c.paralamas) for (const e of c.eixos) m.espelhado(() => {
    const p = new THREE.Shape(); const R = c.ra + 0.09;
    p.moveTo(e - R, c.sol); p.absarc(e, c.r + 0.02, R, Math.PI + 0.15, -0.15, true); p.lineTo(e + c.ra * 0.95, c.sol); p.absarc(e, c.r, c.ra, -0.05, Math.PI + 0.05, false); p.closePath();
    m.extrudar('pintura', cor, p, 0.2, new THREE.Matrix4().makeTranslation(W / 2 + 0.1, 0, 0).multiply(BASE_LADO), 12);
  });
  if (c.semGrade && c.paralamas) m.espelhado(() => { m.cil('fosco', '#cfd4da', 0.13, 0.13, 0.06, W / 2 - 0.25, 0.8, c.perfil[0][0] - 0.12, Math.PI / 2 - 0.3, 0, 0, 12); });
}

// =====================================================================================================
// REGISTRO DOS CARROS (ids antigos ganham o modelo V7; ids novos valem em qualquer versão)
// =====================================================================================================
const CARRO_V7 = (id, tipo, extra = {}) => { MODELOS_V7[id] = (g, p) => fazerCarro(g, tipo, { ...p, ...(extra.cor ? { cor: p.cor || p.color || extra.cor } : {}) }, extra); };

// faixa lateral pintada (polícia, táxi, ambulância)
const faixaLateral = (cor, y0, h) => ({ desenhar: (m, c) => m.espelhado(() => m.caixa('pintura', cor, 0.008, h, c.L - 0.9, c.W / 2 + 0.006, y0 + h / 2, (c.perfil[0][0] + c.perfil[c.perfil.length - 1][0]) / 2 + 0.0)) });
// barra de luzes no teto (giroflex): materiais próprios para piscar
function giroflex(g, c, z, { cores = ['#e53935', '#1e88e5'], pisca = true, larg = 1.1 } = {}) {
  const base = new THREE.Mesh(rbox(larg + 0.08, 0.06, 0.3, 0.02), materialV72('fosco'));
  const yb = c.teto + 0.03;
  const corBase = new THREE.Color('#2a2d33'); const n = base.geometry.attributes.position.count;
  const geo = base.geometry.clone(); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [corBase.r, corBase.g, corBase.b][i % 3]), 3));
  base.geometry = geo; base.position.set(0, yb, z); g.add(base);
  const luzes = cores.map((cr, i) => {
    const l = new THREE.Mesh(rbox(larg / 2 - 0.02, 0.12, 0.24, 0.04), luzPisca(cr));
    l.position.set((i ? -1 : 1) * (larg / 4), yb + 0.09, z); l.name = 'v72_giroflex'; l.userData.semSombra = true;
    g.add(l);
    return l;
  });
  if (pisca) {
    g.userData.update = (t) => luzes.forEach((l, i) => { l.material.emissiveIntensity = (Math.floor(t * 5) + i) % 2 ? 2.2 : 0.15; });
    g.userData.mexem = luzes;
  } else luzes.forEach((l) => { l.material.emissiveIntensity = 0.9; });
  return luzes;
}
function luminoso(g, c, texto, z, cor = '#fff6c8') {
  const m = new THREE.Mesh(rbox(0.62, 0.2, 0.28, 0.04), new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: 0.35, roughness: 0.4, flatShading: true }));
  m.position.set(0, c.teto + 0.1, z); g.add(m);
  if (texto) for (const s of [1, -1]) placaTexto(g, texto, 0.5, 0.13, { cor: '#1b1b1b', pos: [0, c.teto + 0.1, z + s * 0.142], rot: [0, s > 0 ? 0 : Math.PI, 0] });
}

// o sedã antigo tem o parâmetro taxi
MODELOS_V7.carro_sedan = (g, p) => {
  const ex = p.taxi ? { ...faixaLateral('#1e4fb0', 0.66, 0.1), chave: 'taxi', depois: (gg, c) => luminoso(gg, c, 'TÁXI', -0.2) } : {};
  fazerCarro(g, 'sedan', p, ex);
};
CARRO_V7('carro_hatch', 'hatch');
CARRO_V7('suv', 'suv');
CARRO_V7('picape', 'picape');
CARRO_V7('esportivo', 'esportivo');
CARRO_V7('conversivel', 'conversivel');
CARRO_V7('minivan', 'minivan');
CARRO_V7('carro_antigo', 'antigo');
const POLICIA = { cfg: { corPele: null }, chave: 'policia', ...faixaLateral('#1a2f6e', 0.55, 0.3), depois: (g, c) => giroflex(g, c, -0.25, { pisca: !!g.userData._pisca }) };
MODELOS_V7.carro_policia = (g, p) => { g.userData._pisca = !!p.sirene; fazerCarro(g, 'sedan', { cor: p.cor || '#fafafa' }, POLICIA); delete g.userData._pisca; };
MODELOS_V7.viatura = (g, p) => { g.userData._pisca = p.sirene !== false; fazerCarro(g, 'suv', { cor: '#fafafa' }, POLICIA); delete g.userData._pisca; };
MODELOS_V7.carro_autoescola = (g, p) => fazerCarro(g, 'hatch', { cor: p.cor || '#ffffff' }, {
  chave: 'autoescola', depois: (gg, c) => { luminoso(gg, c, 'AUTOESCOLA', -0.3, '#fdd835'); },
});
MODELOS_V7.carro_eletrico = (g, p) => fazerCarro(g, 'compacto', { cor: p.cor || '#00acc1' }, {
  chave: 'eletrico', cfg: { semGrade: true },
  desenhar: (m, c) => { m.caixa('fosco', '#1d1f23', 0.12, 0.12, 0.3, c.W / 2 - 0.02, 0.9, -1.45, 0, 0, 0, 0.02); },
  depois: (gg, c) => {
    if (p.carregando === false) return;
    const m = new Montador();
    m.caixa('pintura', '#eceff1', 0.5, 1.6, 0.35, 2, 0.8, -1.5, 0, 0, 0, 0.05);
    m.caixa('fosco', '#263238', 0.36, 0.3, 0.02, 2, 1.15, -1.32);
    const curva = new THREE.CatmullRomCurve3([V3(2, 1.0, -1.32), V3(1.7, 0.3, -1.25), V3(1.3, 0.5, -1.4), V3(c.W / 2 + 0.05, 0.9, -1.45)]);
    m.add('fosco', new THREE.TubeGeometry(curva, 20, 0.03, 5), '#263238');
    for (const [b, geo] of m.fundir()) gg.add(new THREE.Mesh(geo, materialV72(b)));
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.08, 0.02), luzPisca('#76ff03'));
    led.position.set(2, 1.3, -1.32); gg.add(led);
    gg.userData.update = (t) => { led.material.emissiveIntensity = 0.5 + Math.abs(Math.sin(t * 2)) * 1.5; };
    gg.userData.mexem = [led];
  },
});
// família carro_<tipo>_<cor> (V5): mesmo modelo V7 do tipo
const TIPO_FAMILIA = { compacto: 'compacto', sedan: 'sedan', suv: 'suv', picape: 'picape', perua: 'perua', minivan: 'minivan', jipe: 'jipe', conversivel: 'conversivel' };
for (const id of Object.keys(SCENERY)) {
  const k = /^carro_([a-z]+)_[a-z]+$/.exec(id)?.[1];
  if (k && TIPO_FAMILIA[k] && SCENERY[id].familia === 'carro') {
    MODELOS_V7[id] = (g, p) => {
      const r = new THREE.Group(); g.add(r);
      fazerCarro(r, TIPO_FAMILIA[k], { cor: p.cor });
      r.scale.setScalar(p.escala ?? 1);
      g.userData.assentos = r.userData.assentos?.map((a) => ({ ...a, pos: a.pos.map((v) => v * (p.escala ?? 1)), altura: a.altura * (p.escala ?? 1), ...(a.borda ? { borda: a.borda * (p.escala ?? 1) } : {}) }));
      if (r.userData.update) g.userData.update = r.userData.update;
      g.userData.interiorV7 = true;
    };
  }
}
// ids novos
register('taxi', {
  category: 'transporte', label: 'Táxi', description: 'Táxi sedã com luminoso "TÁXI" no teto e faixa lateral; por dentro: bancos, volante, painel (V7: personagem com "assento"). Rodas giram ao andar.',
  params: { cor: ['#f2c94c', 'cor da carroceria'], faixa: ['#1e4fb0', 'cor da faixa'] }, variants: { branco: { cor: '#f4f4f0', faixa: '#c62828' } },
  make(g, p) { fazerCarro(g, 'sedan', p, { ...faixaLateral(p.faixa, 0.66, 0.1), chave: `taxi${p.faixa}`, depois: (gg, c) => luminoso(gg, c, 'TÁXI', -0.2) }); },
});
register('van', {
  category: 'transporte', label: 'Van de passageiros', description: 'Van alta com 4 fileiras de bancos, janelas laterais e porta corrediça (escolar, turismo, lotação). Rodas giram ao andar.',
  params: { cor: ['#eceff1', 'cor'] }, variants: { amarela: { cor: '#fdd835' }, azul: { cor: '#1e88e5' } },
  make(g, p) { fazerCarro(g, 'van', p); },
});
register('carro_perua', {
  category: 'transporte', label: 'Perua', description: 'Perua (station wagon) com porta-malas grande e janela atrás da porta. Rodas giram ao andar.',
  params: { cor: ['#2f6fbf', 'cor'] }, variants: { prata: { cor: '#b8bec6' }, vermelha: { cor: '#d63c33' } },
  make(g, p) { fazerCarro(g, 'perua', p); },
});
register('jipe', {
  category: 'transporte', label: 'Jipe', description: 'Jipe quadrado com estepe atrás (trilha, campo). Rodas giram ao andar.',
  params: { cor: ['#4f7a3a', 'cor'] }, variants: { areia: { cor: '#c8b27a' }, vermelho: { cor: '#c62828' } },
  make(g, p) { fazerCarro(g, 'jipe', p); },
});

// =====================================================================================================
// VANS ESPECIAIS: entrega (baú sem janelas atrás) e ambulância
// =====================================================================================================
MODELOS_V7.van_entrega = (g, p) => fazerCarro(g, 'van', { cor: p.cor || '#fafafa' }, {
  chave: 'entrega', cfg: { janelas: [0], fileiras: [{ tipo: 'frente', z: 1.0 }], fimCabine: 0.4 },
  desenhar: (m, c) => {
    m.caixa('fosco', '#4a5059', 2 * c.in, c.teto - 0.1 - c.piso, 0.05, 0, (c.teto - 0.1 + c.piso) / 2, 0.42); // divisória
    m.espelhado(() => {
      m.caixa('pintura', '#e53935', 0.008, 0.36, 3.0, c.W / 2 + 0.006, 1.42, -0.9);
      for (const y of [0.9, 1.5, 2.1]) m.caixa('fosco', '#8d949c', 0.4, 0.03, 2.6, c.in - 0.2, y, -1.0);
    });
    for (let i = 0; i < 6; i++) m.caixa('fosco', ['#c8a36b', '#b78f55', '#d3b27d'][i % 3], 0.34, 0.3, 0.4, (i % 2 ? -1 : 1) * 0.78, 0.92 + 0.155 + Math.floor(i / 2) * 0.6, -0.3 - (i % 3) * 0.75);
  },
});
MODELOS_V7.ambulancia = (g, p) => fazerCarro(g, 'van', { cor: '#fafafa' }, {
  chave: 'ambulancia', cfg: { janelas: [0, 2], fileiras: [{ tipo: 'frente', z: 1.0 }, { tipo: 'banco', z: -0.6, lugares: [-0.62] }], fimCabine: -2.3 },
  desenhar: (m, c) => {
    m.espelhado(() => {
      m.caixa('pintura', '#e53935', 0.008, 0.16, 4.6, c.W / 2 + 0.006, 1.0, -0.2);
      m.caixa('pintura', '#e53935', 0.01, 0.5, 0.16, c.W / 2 + 0.008, 1.95, -1.0);
      m.caixa('pintura', '#e53935', 0.01, 0.16, 0.5, c.W / 2 + 0.008, 1.95, -1.0);
    });
    // maca, armários e cilindro de oxigênio
    m.caixa('fosco', '#b0b8c0', 0.62, 0.05, 1.9, 0.45, c.piso + 0.55, -1.3, 0, 0, 0, 0.02);
    m.caixa('fosco', '#eef2f6', 0.58, 0.1, 1.85, 0.45, c.piso + 0.62, -1.3, 0, 0, 0, 0.04);
    m.caixa('fosco', '#eef2f6', 0.5, 0.12, 0.3, 0.45, c.piso + 0.72, -0.5, 0.2, 0, 0, 0.05);
    for (const z of [-0.5, -2.1]) for (const x of [0.25, 0.65]) m.cil('fosco', '#7d848c', 0.02, 0.02, 0.5, x, c.piso + 0.27, z, 0, 0, 0, 6);
    m.caixa('fosco', '#dfe4ea', 0.36, 0.9, 1.6, -c.in + 0.18, c.teto - 0.6, -1.3, 0, 0, 0, 0.03);
    m.cil('fosco', '#2e7d32', 0.09, 0.09, 0.8, -c.in + 0.15, c.piso + 0.4, -2.2, 0, 0, 0, 10);
    m.caixa('fosco', '#4a5059', 2 * c.in, 0.9, 0.04, 0, c.teto - 0.6, 0.45);
  },
  depois: (gg, c) => { giroflex(gg, c, 1.3, { cores: ['#e53935', '#e53935'], pisca: p.sirene !== false, larg: 1.4 }); },
});

// =====================================================================================================
// =====================================================================================================
// ÔNIBUS (urbano, escolar, dois andares) — como os urbanos brasileiros: piso alto com degraus nas portas (folhas de
// vidro dobráveis), motorista à esquerda com painel, volante quase deitado e validador; porta de entrada na frente
// à direita; catraca de três braços com o cobrador sentado ao lado (balcão) sobre a caixa da roda; bancos em pares
// (concha de plástico + estofado, pega-mão no encosto, perna no corredor, suporte na parede), preferenciais amarelos,
// bancos sobre as caixas de roda num degrau, banco de 5 no fundo; balaústres amarelos, barras no teto com alças,
// botões de parada, luminárias, escotilhas, placa "PARADA SOLICITADA", piso de borracha canelada e paredes revestidas.
// O piso é fechado de ponta a ponta (caixas de roda e poços das portas fechados): o chão nunca aparece por dentro.
// =====================================================================================================
const AMARELO = '#f2c21b';
const INOX = '#c9ced6';
const ARMACAO = '#4b5058';
const REVEST = '#d9d5ca'; // revestimento das paredes por dentro
const PISO_BUS = '#4a4d53';
const GEO_BUS = new Map();
// encosto visto de frente (topo arredondado, um pouco mais estreito em cima), extrudado na espessura (+Z)
function geoEncosto(w, h, raio, esp, ch) {
  const k = `${w}|${h}|${raio}|${esp}|${ch}`;
  if (!GEO_BUS.has(k)) {
    const s = new THREE.Shape();
    const wt = w * 0.93;
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(wt / 2, h - raio);
    s.absarc(wt / 2 - raio, h - raio, raio, 0, Math.PI / 2, false);
    s.lineTo(-wt / 2 + raio, h);
    s.absarc(-wt / 2 + raio, h - raio, raio, Math.PI / 2, Math.PI, false);
    s.closePath();
    GEO_BUS.set(k, new THREE.ExtrudeGeometry(s, { depth: esp, bevelEnabled: ch > 0, bevelThickness: ch, bevelSize: ch, bevelSegments: 1, curveSegments: 4 }));
  }
  return GEO_BUS.get(k);
}
const geoAlca = () => { if (!GEO_BUS.has('alca')) GEO_BUS.set('alca', new THREE.TorusGeometry(0.052, 0.011, 4, 10)); return GEO_BUS.get('alca'); };
// caixa pelos limites
const bloco = (m, b, cor, x0, x1, y0, y1, z0, z1, r = 0) => m.caixa(b, cor, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, r);

// banco de passageiro: bandeja + almofada estofada (topo = y0 + ALTURA_ASSENTO), encosto de concha com estofado e
// listras do tecido; pega: −1/+1 põe o pega-mão em cima do encosto, deslocado para esse lado (o corredor)
function bancoOnibus(m, x, y0, z, { estofado, listra, concha = '#98a1ab', pega = 0 }) {
  const ya = y0 + ALTURA_ASSENTO;
  m.caixa('fosco', concha, 0.43, 0.045, 0.45, x, ya - 0.088, z + 0.05, 0, 0, 0, 0.018);
  m.caixa('fosco', estofado, 0.41, 0.07, 0.43, x, ya - 0.035, z + 0.06, 0, 0, 0, 0.03);
  m.com(matriz(x, ya - 0.075, z - 0.2, -11 * DEG), () => {
    m.add('fosco', geoEncosto(0.43, 0.66, 0.09, 0.034, 0.012), concha, matriz(0, 0, -0.046));
    m.add('fosco', geoEncosto(0.36, 0.5, 0.07, 0.02, 0.008), estofado, matriz(0, 0.085, 0));
    if (listra) for (const y of [0.33, 0.4]) m.caixa('fosco', listra, 0.33, 0.022, 0.006, 0, y, 0.031);
    if (pega) {
      const dx = pega * 0.07;
      for (const s of [-1, 1]) m.cil('fosco', INOX, 0.013, 0.013, 0.09, dx + s * 0.085, 0.69, -0.022, 0, 0, 0, 6);
      m.cil('fosco', INOX, 0.016, 0.016, 0.21, dx, 0.735, -0.022, 0, 0, Math.PI / 2, 6);
    }
  });
}
// par de bancos de um lado (s = +1 esquerda, −1 direita) com a armação: tubos, perna no corredor, suporte na parede
function parDeBancos(m, c, s, z, y0, cores) {
  bancoOnibus(m, s * c.xJan, y0, z, cores);
  bancoOnibus(m, s * c.xCor, y0, z, { ...cores, pega: -s });
  const xa = s * (c.xCor - 0.16); const xw = s * (c.xi - 0.03);
  const yf = y0 + ALTURA_ASSENTO - 0.125;
  for (const dz of [-0.08, 0.2]) m.cil('fosco', ARMACAO, 0.016, 0.016, Math.abs(xw - xa), (xa + xw) / 2, yf, z + dz, 0, 0, Math.PI / 2, 6);
  m.cil('fosco', ARMACAO, 0.022, 0.03, yf - y0, xa, (yf + y0) / 2, z + 0.06, 0, 0, 0, 8);
  m.caixa('fosco', '#33363b', 0.1, 0.012, 0.18, xa, y0 + 0.006, z + 0.06);
  m.caixa('fosco', ARMACAO, 0.025, 0.12, 0.38, xw + s * 0.012, yf, z + 0.06);
}
const poste = (m, x, z, y0, y1, cor = AMARELO) => m.cil('fosco', cor, 0.021, 0.021, y1 - y0, x, (y0 + y1) / 2, z, 0, 0, 0, 8);
// botão de parada num balaústre (caixinha preta com botão vermelho virado para o corredor)
function botaoPoste(m, x, y, z, nx) {
  m.caixa('fosco', '#24262b', 0.06, 0.1, 0.06, x, y, z, 0, 0, 0, 0.012);
  m.cil('fosco', '#e53935', 0.018, 0.018, 0.025, x + nx * 0.035, y + 0.012, z, 0, 0, Math.PI / 2, 8);
}
// alça pendurada na barra do teto (barra ao longo de Z)
function alca(m, x, yb, z) {
  m.caixa('fosco', '#2a2c30', 0.028, 0.17, 0.012, x, yb - 0.085, z);
  m.add('fosco', geoAlca(), '#eceff1', matriz(x, yb - 0.17 - 0.052, z, 0, Math.PI / 2, 0));
}
// catraca de três braços: gabinete inox, tampo com contador, cabeça inclinada e braços a 120° (um atravessa o corredor
// para −X); (x, z) = centro do gabinete no chão y0
function catraca(m, x, y0, z) {
  bloco(m, 'pintura', '#a3aab3', x - 0.12, x + 0.12, y0, y0 + 0.86, z - 0.17, z + 0.17, 0.03);
  bloco(m, 'pintura', '#bfc5cc', x - 0.15, x + 0.15, y0 + 0.86, y0 + 1.0, z - 0.21, z + 0.21, 0.04);
  bloco(m, 'fosco', '#1b1d21', x - 0.07, x + 0.07, y0 + 0.9, y0 + 0.97, z + 0.205, z + 0.215);
  m.caixa('tela', '#ffffff', 0.1, 0.045, 0.008, x, y0 + 0.935, z + 0.216);
  for (const dz of [-0.1, 0.1]) bloco(m, 'fosco', '#7d848c', x - 0.121, x - 0.11, y0 + 0.1, y0 + 0.8, z + dz - 0.015, z + dz + 0.015);
  const hx = x - 0.3; const hy = y0 + 0.86;
  // cabeça presa na lateral do gabinete; eixo no plano YZ a 45°: um braço deitado atravessa o corredor (−X),
  // os outros dois passam ao lado do gabinete, um subindo para a frente e outro descendo para trás
  bloco(m, 'pintura', '#8d949c', hx, x - 0.11, hy - 0.05, hy + 0.04, z - 0.05, z + 0.05, 0.015);
  m.com(matriz(hx, hy, z, -Math.PI / 4, 0, 0), () => {
    m.cil('pintura', '#8d949c', 0.075, 0.09, 0.09, 0, 0, 0, 0, 0, 0, 12);
    m.cil('fosco', '#d7dbe0', 0.05, 0.05, 0.02, 0, 0.05, 0, 0, 0, 0, 12);
    for (let k = 0; k < 3; k++) {
      const a = Math.PI + (k * 2 * Math.PI) / 3; // k = 0 → −X
      m.com(matriz(0, 0, 0, 0, -a, 0), () => {
        m.cil('fosco', INOX, 0.022, 0.022, 0.46, 0.25, 0, 0, 0, 0, Math.PI / 2, 8);
        m.bola('fosco', INOX, 0.026, 0.48, 0, 0, 1, 1, 1, 0);
      });
    }
  });
}
// validador de cartão: caixa escura com visor, alvo do cartão e luzes; frente para +Z local
function validador(m, x, y, z, giro) {
  m.com(matriz(x, y, z, 0, giro, 0), () => {
    m.caixa('fosco', '#2b2e33', 0.18, 0.27, 0.1, 0, 0, 0, 0, 0, 0, 0.02);
    m.caixa('tela', '#ffffff', 0.12, 0.07, 0.006, 0, 0.07, 0.051);
    m.cil('fosco', '#f2c21b', 0.045, 0.045, 0.008, 0, -0.04, 0.051, Math.PI / 2, 0, 0, 12);
    m.cil('fosco', '#1b1d21', 0.03, 0.03, 0.01, 0, -0.04, 0.052, Math.PI / 2, 0, 0, 12);
    m.caixa('fosco', '#43a047', 0.03, 0.012, 0.006, -0.04, -0.11, 0.051);
    m.caixa('fosco', '#e53935', 0.03, 0.012, 0.006, 0.04, -0.11, 0.051);
  });
}

function fazerOnibus(g, p, o) {
  const tipo = o.tipo || 'urbano';
  const urbano = tipo === 'urbano';
  const dois = tipo === 'dois';
  const c = {
    L: 10.6, W: 2.55, H: 3.15, r: 0.52, sol: 0.36, piso: dois ? 0.42 : 0.72, t: 0.06, yJ: dois ? [1.15, 2.12] : [1.5, 2.62], ...o,
  };
  const cor = p.cor || p.color || o.cor;
  const faixa = p.faixa || p.stripe || o.faixa;
  const { L, W, H, r, sol, piso, t, yJ } = c;
  const ra = r + 0.09;
  c.xi = W / 2 - t; c.xJan = 0.95; c.xCor = 0.5;
  const xi = c.xi;
  const eF = L / 2 - 2.3; const eT = -L / 2 + 2.75;
  const zMot = L / 2 - 1.08; // quadril do motorista
  const yPod = 1.2; const yPodT = yPod + 0.02; // caixas de roda: corpo até yPod, tampo de borracha até yPodT
  const pisoSup = 2.45; const yJ2 = [2.95, 3.95];
  const yForro = H - 0.12; // face de baixo do forro: yForro − 0.015
  const yTeto = dois ? pisoSup - 0.12 : yForro; // teto do salão de baixo
  const yBarra = dois ? 2.12 : piso + 1.9;
  const yTopo = yTeto - 0.01; // balaústres entram 5 mm no forro
  const porta1 = [L / 2 - 1.3, L / 2 - 0.35];
  const porta2 = tipo === 'escolar' ? null : [-0.45, 0.75];
  const portas = [porta1, porta2].filter(Boolean);
  const zCob = eF; const zCat = eF - 0.95; const zCab = zMot - 0.54; // cobrador, catraca, parede atrás do motorista
  const zBanco = -L / 2 + 0.58; // banco do fundo (5 lugares)
  const temFundo = !dois;
  // ---------- assentos (sempre os mesmos para o mesmo tipo) ----------
  const assentos = [];
  const novo = (x, y, z, nome, extra = {}) => assentos.push({ pos: [x, y, z], giro: 0, altura: ALTURA_ASSENTO, borda: 0.27, tipo: 'banco_carro', nome, ...extra });
  novo(0.72, piso, zMot, 'motorista', { motorista: true, borda: 0.35 });
  if (urbano) novo(0.82, yPodT, zCob, 'cobrador', { giro: -90, borda: 0.35 });
  const caixas = urbano ? [eT] : [eF, eT];
  const podioBanco = !dois;
  const fileiras = []; // { z, podio }
  {
    let z = urbano ? zCat - 0.85 : zMot - 1.05; // atrás da catraca sobra lugar para os joelhos
    const zMin = dois ? -L / 2 + 2.2 : zBanco + 0.84;
    while (z >= zMin - 0.02) {
      const e = caixas.find((ee) => z >= ee - 0.9 && z < ee + 1.22);
      if (e !== undefined) {
        if (podioBanco) for (const zz of [e + 0.38, e - 0.46]) if (zz + 0.3 < zCab - 0.03) fileiras.push({ z: +zz.toFixed(3), podio: true });
        z = e - 1.32;
        continue;
      }
      fileiras.push({ z: +z.toFixed(3), podio: false });
      z -= 0.84;
    }
  }
  const naPorta = (z) => portas.some(([a, b]) => z + 0.36 > a - 0.12 && z - 0.32 < b + 0.12)
    || (urbano && porta2 && z > porta2[0] - 1.0 && z < porta2[0]); // espaço da cadeira de rodas atrás da porta do meio
  const preferencial = (k) => urbano && k === 0;
  const lados = [];
  fileiras.forEach((f, k) => {
    for (const s of [1, -1]) {
      if (s < 0 && naPorta(f.z)) continue;
      lados.push({ ...f, s, k, pref: preferencial(k) });
      for (const x of [c.xJan, c.xCor]) novo(s * x, f.podio ? yPodT : piso, f.z, `banco_${assentos.length}`);
    }
  });
  const xFundo = [0.94, 0.47, 0, -0.47, -0.94];
  if (temFundo) for (const x of xFundo) novo(x, piso, zBanco, `fundo_${assentos.length}`);
  if (urbano) for (const x of [-c.xJan, -c.xCor]) novo(x, yPodT, eF + 0.1, `preferencial_${assentos.length}`);
  const fileirasCima = [];
  if (dois) for (let z = L / 2 - 1.0; z > -L / 2 + 2.2; z -= 0.84) { fileirasCima.push(+z.toFixed(3)); for (const s of [1, -1]) for (const x of [c.xJan, c.xCor]) novo(s * x, pisoSup, +z.toFixed(3), `cima_${assentos.length}`); }

  const corEst = tipo === 'escolar' ? '#2f5fb8' : '#2c56a8';
  const CORES = { estofado: corEst, listra: '#5d86d6' };
  const PREF = { estofado: '#f2b705', listra: '#d98f00', concha: '#5f6670' };
  const chave = `onibus72|${JSON.stringify([cor, faixa, tipo, L])}`;
  corpo(g, chave, (m) => {
    // ================= LATARIA =================
    // laterais: contorno com os arcos das rodas e (à direita, −X) o vão das portas; janelas vazadas
    const furosLado = (lado) => {
      const furos = [];
      const fileira = (y0, y1, zA, zB) => {
        const n = Math.max(1, Math.round((zA - zB) / 1.3)); const passo = (zA - zB) / n;
        for (let k = 0; k < n; k++) furos.push([[zA - k * passo - 0.06, y0], [zA - (k + 1) * passo + 0.06, y0], [zA - (k + 1) * passo + 0.06, y1], [zA - k * passo - 0.06, y1]]);
      };
      const trechos = [];
      if (lado > 0) trechos.push([L / 2 - 0.4, -L / 2 + 0.45]);
      else {
        let zA = porta1[0] - 0.14;
        for (const [a, b] of portas.slice(1).sort((u, v) => v[0] - u[0])) { trechos.push([zA, b + 0.14]); zA = a - 0.14; }
        trechos.push([zA, -L / 2 + 0.45]);
      }
      for (const [a, b] of trechos) if (a - b > 0.5) fileira(yJ[0], yJ[1], a, b);
      if (dois) fileira(yJ2[0], yJ2[1], L / 2 - 0.3, -L / 2 + 0.5);
      return furos;
    };
    const janelas = { 1: furosLado(1), '-1': furosLado(-1) };
    for (const lado of [1, -1]) {
      const s = new THREE.Shape();
      s.moveTo(L / 2 - 0.03, H - 0.09); s.lineTo(-L / 2 + 0.03, H - 0.09); s.lineTo(-L / 2 + 0.03, sol);
      const ev = [eT, eF].map((e) => ({ z: e, roda: true }));
      if (lado < 0) for (const [a, b] of portas) ev.push({ z: a, porta: [a, b] });
      ev.sort((u, v) => u.z - v.z);
      for (const e of ev) {
        if (e.roda) {
          const dz = Math.sqrt(Math.max(0.0001, ra * ra - (sol - r) ** 2));
          s.lineTo(e.z - dz, sol); s.absarc(e.z, r, ra, Math.atan2(sol - r, -dz), Math.atan2(sol - r, dz), true);
        } else { const [a, b] = e.porta; s.lineTo(a, sol); s.lineTo(a, yJ[1]); s.lineTo(b, yJ[1]); s.lineTo(b, sol); }
      }
      s.lineTo(L / 2 - 0.03, sol); s.closePath();
      const furos = janelas[lado];
      s.holes = furos.map(caminho);
      const M = new THREE.Matrix4().makeScale(lado, 1, 1).multiply(new THREE.Matrix4().makeTranslation(W / 2, 0, 0)).multiply(BASE_LADO);
      m.extrudar('pintura', cor, s, t, M, 12);
      for (const f of furos) {
        m.extrudar('vidro', '#ffffff', forma(encolher(f, -0.02)), 0.012, M.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, t / 2 - 0.006)));
        // borracha preta em volta (por fora e por dentro) e o trilho da janela de correr
        const [za, zb] = [f[0][0], f[1][0]]; const [y0, y1] = [f[0][1], f[2][1]];
        const yc = y0 + (y1 - y0) * 0.62;
        for (const xf of [W / 2 + 0.004, xi - 0.004]) {
          const xx = lado * xf;
          bloco(m, 'fosco', '#1c1e22', xx - 0.008, xx + 0.008, y0 - 0.02, y0 + 0.02, zb, za);
          bloco(m, 'fosco', '#1c1e22', xx - 0.008, xx + 0.008, y1 - 0.02, y1 + 0.02, zb, za);
          bloco(m, 'fosco', '#1c1e22', xx - 0.008, xx + 0.008, y0, y1, za - 0.02, za + 0.02);
          bloco(m, 'fosco', '#1c1e22', xx - 0.008, xx + 0.008, y0, y1, zb - 0.02, zb + 0.02);
          bloco(m, 'fosco', '#2a2d33', xx - 0.01, xx + 0.01, yc - 0.018, yc + 0.018, zb, za);
        }
      }
      if (faixa) { // faixa abaixo das janelas (partida nas portas)
        const cortes = [-L / 2 + 0.05, ...(lado < 0 ? portas.flat() : []), L / 2 - 0.05].sort((u, v) => u - v);
        const yf = yJ[0] - 0.3;
        for (let i = 0; i < cortes.length - 1; i += 1) {
          const [za, zb] = [cortes[i], cortes[i + 1]];
          if (zb - za < 0.05 || (lado < 0 && portas.some(([a, b]) => za >= a - 1e-6 && zb <= b + 1e-6))) continue;
          bloco(m, 'pintura', faixa, lado * (W / 2), lado * (W / 2 + 0.008), yf, yf + 0.2, za, zb);
        }
        if (tipo === 'escolar') m.caixa('pintura', '#1b1b1b', 0.008, 0.08, L - 0.1, lado * (W / 2 + 0.004), yJ[1] + 0.12, 0);
      }
      // lanternas laterais âmbar
      for (const z of [L / 2 - 0.6, -1.3, -L / 2 + 0.6]) m.caixa('fosco', '#f5a623', 0.012, 0.05, 0.1, lado * (W / 2 + 0.006), sol + 0.12, z, 0, 0, 0, 0.01);
    }
    // frente (para-brisa em duas partes) e traseira (vidro)
    const painel = (z, furos, ladoZ) => {
      const s = new THREE.Shape();
      s.moveTo(-W / 2 - 0.006, sol); s.lineTo(W / 2 + 0.006, sol); s.lineTo(W / 2 + 0.006, H - 0.09); s.lineTo(-W / 2 - 0.006, H - 0.09); s.closePath();
      s.holes = furos.map(([x0, x1, y0, y1]) => caminho([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]));
      m.extrudar('pintura', cor, s, t, new THREE.Matrix4().makeTranslation(0, 0, z - (ladoZ > 0 ? t : 0)));
      for (const [x0, x1, y0, y1] of furos) {
        m.caixa('vidro', '#ffffff', x1 - x0 + 0.04, y1 - y0 + 0.04, 0.012, (x0 + x1) / 2, (y0 + y1) / 2, z - ladoZ * t / 2);
        for (const zz of [z + ladoZ * 0.004, z - ladoZ * (t + 0.004)]) {
          bloco(m, 'fosco', '#1c1e22', x0 - 0.02, x1 + 0.02, y0 - 0.02, y0 + 0.015, zz - 0.006, zz + 0.006);
          bloco(m, 'fosco', '#1c1e22', x0 - 0.02, x1 + 0.02, y1 - 0.015, y1 + 0.02, zz - 0.006, zz + 0.006);
          bloco(m, 'fosco', '#1c1e22', x0 - 0.02, x0 + 0.015, y0, y1, zz - 0.006, zz + 0.006);
          bloco(m, 'fosco', '#1c1e22', x1 - 0.015, x1 + 0.02, y0, y1, zz - 0.006, zz + 0.006);
        }
      }
    };
    const yPB = dois ? [1.0, 2.15] : [1.28, 2.6];
    const frente = [[-W / 2 + 0.13, -0.04, ...yPB], [0.04, W / 2 - 0.13, ...yPB]];
    if (dois) frente.push([-W / 2 + 0.14, W / 2 - 0.14, ...yJ2]);
    painel(L / 2, frente, 1);
    const traseira = dois ? [[-0.75, 0.75, 1.55, 2.1], [-0.85, 0.85, 3.0, 3.9]] : [[-0.78, 0.78, 1.75, 2.55]];
    painel(-L / 2, traseira, -1);
    // limpadores
    for (const x of [-0.55, 0.6]) m.caixa('fosco', '#1c1e22', 0.62, 0.025, 0.02, x, yPB[0] + 0.1, L / 2 + 0.012, 0, 0, 0.35);
    // letreiro (caixa com o luminoso) em cima do para-brisa; por dentro a caixa dele fica no teto da frente
    const yL = dois ? 2.38 : 2.83;
    m.caixa('fosco', '#15171a', W - 0.42, 0.34, 0.05, 0, yL, L / 2 - 0.02);
    m.caixa('letreiro', '#ffffff', W - 0.56, 0.24, 0.02, 0, yL, L / 2 + 0.008);
    m.caixa('fosco', '#15171a', 0.9, 0.2, 0.04, 0, 2.75, -L / 2 + 0.0);
    m.caixa('letreiro', '#ffffff', 0.8, 0.13, 0.02, 0, 2.75, -L / 2 - 0.016);
    // teto (ar-condicionado e escotilhas)
    m.caixa('pintura', cor, W + 0.03, 0.1, L + 0.02, 0, H - 0.05, 0, 0, 0, 0, 0.04);
    m.caixa('pintura', '#e8eaee', 1.6, 0.25, 2.2, 0, H + 0.12, -0.6, 0, 0, 0, 0.06);
    for (let k = 0; k < 6; k++) m.caixa('fosco', '#9aa1a9', 1.4, 0.012, 0.06, 0, H + 0.25, -1.5 + k * 0.36);
    for (const z of [1.9, -3.0]) m.caixa('fosco', '#b8bec6', 0.62, 0.06, 0.62, 0, H + 0.02, z, 0, 0, 0, 0.02);

    // ================= PISO FECHADO, CAIXAS DE RODA E POÇOS DAS PORTAS =================
    const cortesZ = new Set([-L / 2 + t, L / 2 - t]);
    const faixaRoda = (e) => [e - 0.65, e + 0.62];
    for (const e of [eF, eT]) for (const v of faixaRoda(e)) cortesZ.add(v);
    for (const [a, b] of portas) { cortesZ.add(a); cortesZ.add(b); }
    const zs = [...cortesZ].sort((a, b) => a - b);
    for (let i = 0; i < zs.length - 1; i++) {
      const [za, zb] = [zs[i], zs[i + 1]]; const zm = (za + zb) / 2;
      let x0 = -xi; let x1 = xi;
      if ([eF, eT].some((e) => zm > e - 0.65 && zm < e + 0.62)) { x0 = -0.74; x1 = 0.74; }
      if (portas.some(([a, b]) => zm > a && zm < b)) x0 = Math.max(x0, -0.7);
      bloco(m, 'fosco', PISO_BUS, x0, x1, sol - 0.02, piso, za, zb);
    }
    // tapete canelado do corredor
    const zTap0 = -L / 2 + 0.95; const zTap1 = L / 2 - 0.62;
    bloco(m, 'fosco', '#3a3d42', -0.27, 0.27, piso, piso + 0.006, zTap0, zTap1);
    for (let k = 0; k < 9; k++) { const x = -0.24 + k * 0.06; bloco(m, 'fosco', '#2c2f33', x - 0.008, x + 0.008, piso + 0.006, piso + 0.013, zTap0 + 0.02, zTap1 - 0.02); }
    // caixas de roda: túnel com o arco (do lado de fora) + degrau por dentro; tampo com friso amarelo
    for (const e of [eF, eT]) for (const s of [1, -1]) {
      const [za, zb] = faixaRoda(e);
      const dz = Math.sqrt(Math.max(0.0001, ra * ra - (sol - r) ** 2));
      const tunel = new THREE.Shape();
      tunel.moveTo(za, sol); tunel.lineTo(e - dz, sol);
      tunel.absarc(e, r, ra, Math.atan2(sol - r, -dz), Math.atan2(sol - r, dz), true);
      tunel.lineTo(zb, sol); tunel.lineTo(zb, yPod); tunel.lineTo(za, yPod); tunel.closePath();
      m.extrudar('fosco', '#2a2c30', tunel, 0.5, new THREE.Matrix4().makeScale(s, 1, 1).multiply(new THREE.Matrix4().makeTranslation(xi, 0, 0)).multiply(BASE_LADO), 12);
      bloco(m, 'fosco', '#8f959c', s * 0.265, s * (xi - 0.49), piso - 0.01, yPod, za, zb);
      bloco(m, 'fosco', PISO_BUS, s * 0.255, s * xi, yPod, yPodT, za - 0.01, zb + 0.01);
      bloco(m, 'fosco', AMARELO, s * 0.252, s * 0.3, yPod + 0.002, yPodT + 0.004, za - 0.012, zb + 0.012);
      for (const zz of [za - 0.012, zb + 0.012]) bloco(m, 'fosco', AMARELO, s * 0.252, s * xi, yPod - 0.006, yPodT + 0.004, zz - 0.01, zz + 0.01);
    }
    // poços das portas (lado direito): dois degraus fechados com friso amarelo
    for (const [a, b] of portas) {
      bloco(m, 'fosco', PISO_BUS, -W / 2 + 0.012, -0.95, 0.16, 0.3, a, b);
      bloco(m, 'fosco', PISO_BUS, -0.96, -0.69, 0.16, piso - 0.21, a, b);
      bloco(m, 'fosco', AMARELO, -W / 2 + 0.012, -W / 2 + 0.07, 0.3, 0.308, a, b);
      bloco(m, 'fosco', AMARELO, -0.965, -0.91, piso - 0.21, piso - 0.202, a, b);
      bloco(m, 'fosco', AMARELO, -0.705, -0.65, piso, piso + 0.008, a, b);
      // folhas dobráveis (4 painéis de vidro com moldura), fechadas no plano da lateral
      const w = (b - a) / 4; const xd = -W / 2 + t / 2; const yd0 = 0.32; const yd1 = yJ[1] - 0.02;
      for (let k = 0; k < 4; k++) {
        const z0 = a + k * w; const z1 = z0 + w;
        bloco(m, 'fosco', '#24272c', xd - 0.022, xd + 0.022, yd0, yd0 + 0.08, z0 + 0.004, z1 - 0.004);
        bloco(m, 'fosco', '#24272c', xd - 0.022, xd + 0.022, yd1 - 0.06, yd1, z0 + 0.004, z1 - 0.004);
        bloco(m, 'fosco', '#24272c', xd - 0.022, xd + 0.022, yd0 + 0.9, yd0 + 0.96, z0 + 0.004, z1 - 0.004);
        for (const zz of [z0 + 0.025, z1 - 0.025]) bloco(m, 'fosco', '#24272c', xd - 0.022, xd + 0.022, yd0, yd1, zz - 0.021, zz + 0.021);
        bloco(m, 'vidro', '#ffffff', xd - 0.006, xd + 0.006, yd0 + 0.06, yd1 - 0.04, z0 + 0.03, z1 - 0.03);
        if (k === 1 || k === 2) m.cil('fosco', INOX, 0.012, 0.012, 0.7, xd + 0.05, yd0 + 1.25, k === 1 ? z1 - 0.07 : z0 + 0.07, 0, 0, 0, 6);
      }
      bloco(m, 'fosco', '#111214', xd - 0.024, xd + 0.024, yd0, yd1, (a + b) / 2 - 0.006, (a + b) / 2 + 0.006);
      // balaústres dos dois lados da porta
      for (const zz of [a + 0.06, b - 0.06]) poste(m, -0.67, zz, piso, yTopo);
    }

    // ================= PAREDES, TETO, LUZES =================
    for (const s of [1, -1]) {
      const xr = s * (xi - 0.012);
      // revestimento de baixo (sem as portas e sem a frente do motorista), peitoril, colunas, de cima
      const vaos = s < 0 ? portas : [];
      const zs2 = [-L / 2 + t, ...vaos.flat(), L / 2 - 0.6].sort((u, v) => u - v);
      for (let i = 0; i < zs2.length - 1; i += 1) {
        const [za, zb] = [zs2[i], zs2[i + 1]];
        if (vaos.some(([a, b]) => za >= a - 1e-6 && zb <= b + 1e-6)) continue;
        bloco(m, 'fosco', REVEST, xr - 0.012, xr + 0.012, piso, yJ[0] - 0.02, za, zb);
        bloco(m, 'fosco', '#6f757d', xr - s * 0.04, xr + s * 0.005, yJ[0] - 0.03, yJ[0], za, zb);
      }
      const fur = janelas[s].filter((f) => f[0][1] === yJ[0]).map((f) => [f[1][0], f[0][0]]).sort((u, v) => u[0] - v[0]);
      for (let i = 0; i < fur.length - 1; i++) bloco(m, 'fosco', REVEST, xr - 0.014, xr + 0.014, yJ[0], yJ[1], fur[i][1] + 0.02, fur[i + 1][0] - 0.02);
      bloco(m, 'fosco', REVEST, xr - 0.012, xr + 0.012, yJ[1] + 0.02, yTeto - 0.015, -L / 2 + t, L / 2 - 0.5);
      // botões de parada em cima das colunas
      if (!dois) for (let i = 0; i < fur.length - 1; i += 1) { const z = (fur[i][1] + fur[i + 1][0]) / 2; m.caixa('fosco', '#24262b', 0.03, 0.06, 0.09, xr - s * 0.015, yJ[1] + 0.12, z, 0, 0, 0, 0.01); m.cil('fosco', '#e53935', 0.02, 0.02, 0.02, xr - s * 0.035, yJ[1] + 0.12, z, 0, 0, Math.PI / 2, 8); }
    }
    // fundo por dentro
    {
      const [, x1, y0, y1] = traseira[0]; const zf = -L / 2 + t;
      bloco(m, 'fosco', REVEST, -xi, xi, piso, y0 - 0.02, zf, zf + 0.02);
      bloco(m, 'fosco', REVEST, -xi, xi, y1 + 0.02, yTeto - 0.015, zf, zf + 0.02);
      for (const s of [1, -1]) bloco(m, 'fosco', REVEST, s * (x1 + 0.02), s * xi, y0 - 0.02, y1 + 0.02, zf, zf + 0.02);
    }
    // forro(s), dutos com luminárias e grelhas de ar, escotilhas
    const forros = dois ? [pisoSup - 0.12, yForro] : [yForro];
    for (const y of forros) {
      const vaoEscada = dois && y < pisoSup;
      bloco(m, 'fosco', '#ebe8e1', -xi, xi, y - 0.015, y + 0.015, vaoEscada ? -L / 2 + 1.75 : -L / 2 + t, L / 2 - t);
      if (vaoEscada) bloco(m, 'fosco', '#ebe8e1', 0.05, xi, y - 0.015, y + 0.015, -L / 2 + t, -L / 2 + 1.75);
      for (const s of [1, -1]) {
        bloco(m, 'fosco', '#cfd2d6', s * 0.63, s * 0.93, y - 0.1, y - 0.015, (vaoEscada ? -L / 2 + 1.8 : -L / 2 + 0.3), L / 2 - 0.65);
        bloco(m, 'luz', '#ffffff', s * 0.66, s * 0.8, y - 0.106, y - 0.096, (vaoEscada ? -L / 2 + 1.9 : -L / 2 + 0.5), L / 2 - 0.9);
        for (let z = vaoEscada ? -L / 2 + 2.0 : -L / 2 + 0.8; z < L / 2 - 1; z += 1.1) bloco(m, 'fosco', '#6b7178', s * 0.84, s * 0.9, y - 0.106, y - 0.1, z, z + 0.4);
      }
      if (y === yForro) for (const z of [1.9, -3.0]) { bloco(m, 'fosco', '#9aa1a9', -0.34, 0.34, y - 0.025, y - 0.012, z - 0.34, z + 0.34); bloco(m, 'fosco', '#dfe3e6', -0.28, 0.28, y - 0.03, y - 0.024, z - 0.28, z + 0.28); }
    }
    // caixa do letreiro por dentro, no teto da frente
    const yCx = Math.max(yPB[1] + 0.04, yTeto - 0.36);
    bloco(m, 'fosco', '#3a3e45', -W / 2 + 0.2, W / 2 - 0.2, yCx, yTeto - 0.015, L / 2 - 0.36, L / 2 - t);

    // ================= POSTO DO MOTORISTA =================
    // painel na base do para-brisa, console baixo do lado da porta, módulo de instrumentos atrás do volante
    bloco(m, 'fosco', '#2a2d33', 0.05, xi, piso, yPB[0] + 0.06, zMot + 0.82, L / 2 - t, 0.03);
    bloco(m, 'fosco', '#2a2d33', -xi, 0.06, piso, yPB[0] - 0.12, porta1[1] + 0.02, L / 2 - t, 0.03);
    bloco(m, 'fosco', '#1d1f23', 0.42, 1.02, piso + 0.36, piso + 0.62, zMot + 0.62, zMot + 0.83, 0.03);
    mostrador(m, 0.56, piso + 0.5, zMot + 0.608, 0.07, 0.5); mostrador(m, 0.88, piso + 0.5, zMot + 0.608, 0.07, -0.6);
    m.caixa('tela', '#ffffff', 0.13, 0.08, 0.01, 0.72, piso + 0.5, zMot + 0.615);
    for (let k = 0; k < 5; k++) m.caixa('fosco', ['#e53935', '#43a047', '#f5a623', '#eceff1', '#1e88e5'][k], 0.04, 0.02, 0.04, 0.12 + k * 0.055, yPB[0] + 0.07, L / 2 - 0.15);
    for (let k = 0; k < 4; k++) m.caixa('fosco', '#15171a', 0.12, 0.05, 0.012, -0.9 + k * 0.22, yPB[0] - 0.17, porta1[1] + 0.014);
    volante(m, 0.72, piso + 0.74, zMot + 0.46, 0.25, 1.08);
    banco(m, { x: 0.72, z: zMot, piso, cor: '#3d4249', larg: 0.56 });
    for (const dx of [-0.12, 0.04]) m.caixa('fosco', '#2b2e33', 0.08, 0.11, 0.025, 0.72 + dx, piso + 0.1, zMot + 0.72, -0.5, 0, 0, 0.005); // pedais
    m.caixa('fosco', '#3a3e45', 0.6, 0.02, 0.26, 0.72, yCx - 0.01, L / 2 - 0.45, 0, 0, 0, 0.008); // quebra-sol
    // cabine: parede atrás do banco (vidro em cima) e mureta do lado do corredor com o validador num balaústre
    bloco(m, 'fosco', '#7b8189', 0.3, xi, piso, piso + 0.95, zCab - 0.02, zCab + 0.02);
    bloco(m, 'vidro', '#ffffff', 0.32, xi, piso + 0.95, piso + 1.6, zCab - 0.006, zCab + 0.006);
    bloco(m, 'fosco', '#2a2d33', 0.3, xi, piso + 1.6, piso + 1.64, zCab - 0.02, zCab + 0.02);
    const zMur = porta1[1] - 0.25;
    bloco(m, 'fosco', '#7b8189', 0.28, 0.32, piso, piso + 0.95, zCab, zMur);
    bloco(m, 'fosco', '#2a2d33', 0.27, 0.33, piso + 0.95, piso + 0.99, zCab - 0.02, zMur);
    poste(m, 0.3, zCab, piso, yTopo);
    poste(m, 0.3, zMur, piso, yTopo);
    validador(m, 0.229, piso + 1.2, zMur, -Math.PI / 2);
    espelhoInterno(m, yCx - 0.07, L / 2 - 0.37);

    // ================= COBRADOR E CATRACA (urbano) =================
    if (urbano) {
      // banco do cobrador sobre a caixa da roda, virado para o corredor; balcão com tampo de madeira e moedeiro
      m.com(matriz(0.82, yPodT, zCob, 0, -Math.PI / 2, 0), () => banco(m, { x: 0, z: 0, piso: 0, cor: '#3d4249', larg: 0.5, cabeca: false, encH: 0.56, enc: 4 }));
      const yB = yPodT + 0.62;
      bloco(m, 'fosco', '#7b8189', 0.27, 0.33, yPodT, yB, zCob - 0.5, zCob + 0.42);
      bloco(m, 'fosco', '#6d4c41', 0.25, 0.62, yB, yB + 0.04, zCob - 0.52, zCob + 0.44, 0.012);
      bloco(m, 'fosco', '#2a2d33', 0.33, 0.5, yB + 0.04, yB + 0.06, zCob - 0.1, zCob + 0.12, 0.006);
      bloco(m, 'fosco', '#5d4037', 0.36, 0.6, yPodT + 0.3, yB - 0.02, zCob + 0.22, zCob + 0.44, 0.01);
      poste(m, 0.3, zCob + 0.47, yB + 0.04, yTopo);
      validador(m, 0.3, yB + 0.3, zCob + 0.541, 0);
      catraca(m, 0.42, piso, zCat);
      // mureta do lado da porta: a catraca fecha o resto do corredor
      bloco(m, 'fosco', '#7b8189', -xi, -0.42, piso, piso + 0.98, zCat - 0.02, zCat + 0.02);
      bloco(m, 'fosco', AMARELO, -xi, -0.42, piso + 0.98, piso + 1.02, zCat - 0.03, zCat + 0.03);
      poste(m, -0.42, zCat, piso, yTopo);
      // bancos preferenciais antes da catraca (lado da porta, sobre a caixa da roda) e o adesivo
      parDeBancos(m, c, -1, eF + 0.1, yPodT, PREF);
      bloco(m, 'fosco', '#1565c0', -(xi - 0.024), -(xi - 0.012), yJ[0] - 0.32, yJ[0] - 0.1, eF + 0.4, eF + 0.6);
    }

    // ================= BANCOS, BALAÚSTRES, BARRAS E ALÇAS =================
    lados.forEach((f) => {
      const y0 = f.podio ? yPodT : piso;
      parDeBancos(m, c, f.s, f.z, y0, f.pref ? PREF : CORES);
      if (!urbano && !dois) return;
      if ((f.k + (f.s > 0 ? 0 : 1)) % 2 === 0) { // balaústre com botão a cada duas fileiras, alternando os lados
        const xp = f.s * (f.podio ? 0.22 : 0.255);
        poste(m, xp, f.z - 0.45, piso, yTopo);
        botaoPoste(m, xp, piso + 1.15, f.z - 0.45, -f.s);
      }
    });
    if (temFundo) {
      for (const x of xFundo) bancoOnibus(m, x, piso, zBanco, CORES);
      bloco(m, 'fosco', ARMACAO, -xi, xi, piso, piso + ALTURA_ASSENTO - 0.11, zBanco - 0.1, zBanco + 0.2);
    }
    if (urbano || dois) {
      const zB0 = -L / 2 + 0.9; const zB1 = urbano ? zCat + 0.2 : L / 2 - 1.2;
      const barra = (x, za, zb) => {
        m.cil('fosco', AMARELO, 0.02, 0.02, zb - za, x, yBarra, (za + zb) / 2, Math.PI / 2, 0, 0, 8);
        for (const z of [za + 0.08, ...Array.from({ length: Math.floor((zb - za - 0.3) / 1.6) }, (_, i) => za + 0.08 + (i + 1) * 1.6), zb - 0.08]) m.cil('fosco', AMARELO, 0.014, 0.014, yTopo - yBarra, x, (yTopo + yBarra) / 2, z, 0, 0, 0, 6);
        for (let z = za + 0.3; z < zb - 0.15; z += 0.5) alca(m, x, yBarra - 0.02, z);
      };
      for (const s of [-1, 1]) barra(s * 0.36, zB0, zB1);
      if (urbano) barra(-0.36, zCat + 0.5, porta1[1] - 0.15); // trecho da entrada
    }
    // espaço da cadeira de rodas (atrás da porta do meio): corrimão na parede e adesivo
    if (urbano && porta2) {
      const zr = porta2[0] - 0.5;
      bloco(m, 'fosco', '#1565c0', -(xi - 0.024), -(xi - 0.012), piso + 0.95, piso + 1.2, zr - 0.12, zr + 0.12);
      m.cil('fosco', AMARELO, 0.02, 0.02, 0.8, -(xi - 0.08), piso + 0.85, zr, Math.PI / 2, 0, 0, 8);
      for (const z of [zr - 0.35, zr + 0.35]) m.cil('fosco', AMARELO, 0.016, 0.016, 0.08, -(xi - 0.04), piso + 0.85, z, 0, 0, Math.PI / 2, 6);
    }

    if (urbano) bloco(m, 'fosco', '#1d1f23', -0.38, 0.38, yForro - 0.125, yForro - 0.012, zCat + 0.3, zCat + 0.33); // caixa da placa "parada solicitada"

    // ================= DOIS ANDARES: piso de cima e escada =================
    if (dois) {
      bloco(m, 'fosco', '#3e4247', -xi, xi, pisoSup - 0.12, pisoSup, -L / 2 + 1.75, L / 2 - t);
      bloco(m, 'fosco', '#3e4247', 0.05, xi, pisoSup - 0.12, pisoSup, -L / 2 + t, -L / 2 + 1.75);
      const nD = 9; const hD = (pisoSup - piso) / nD;
      for (let k = 0; k < nD; k++) bloco(m, 'fosco', '#5b616b', -xi, -0.05, piso, piso + hD * (k + 1), -L / 2 + 0.45 + k * 0.145, -L / 2 + 0.6 + k * 0.145);
      m.cil('fosco', AMARELO, 0.022, 0.022, 1.9, 0.0, piso + 1.25, -L / 2 + 1.1, 0.88, 0, 0, 6);
      for (const z of fileirasCima) for (const s of [1, -1]) parDeBancos(m, c, s, z, pisoSup, CORES);
      for (const s of [1, -1]) bloco(m, 'fosco', REVEST, s * (xi - 0.024), s * xi, pisoSup, yJ2[0] - 0.02, -L / 2 + t, L / 2 - t);
    }

    // ================= POR FORA: para-choques, grade, placas, luzes, retrovisores =================
    m.caixa('fosco', '#2e3136', W + 0.06, 0.32, 0.2, 0, sol + 0.12, L / 2 + 0.02, 0, 0, 0, 0.06);
    m.caixa('fosco', '#2e3136', W + 0.06, 0.32, 0.2, 0, sol + 0.12, -L / 2 - 0.02, 0, 0, 0, 0.06);
    m.caixa('fosco', '#1c1e22', 1.3, 0.3, 0.03, 0, 0.78, L / 2 + 0.012, 0, 0, 0, 0.02);
    for (let k = 0; k < 4; k++) m.caixa('fosco', '#4a4f57', 1.24, 0.014, 0.035, 0, 0.68 + k * 0.065, L / 2 + 0.014);
    m.caixa('fosco', '#1c1e22', 1.6, 0.5, 0.03, 0, 1.15, -L / 2 - 0.012, 0, 0, 0, 0.02);
    placa(m, 0, sol + 0.14, L / 2 + 0.13, 1); placa(m, 0, sol + 0.14, -L / 2 - 0.13, -1);
    m.espelhado(() => {
      m.caixa('lanterna', '#ffffff', 0.22, 0.5, 0.05, W / 2 - 0.18, 1.0, -L / 2 - 0.018, 0, 0, 0, 0.03);
      m.caixa('fosco', '#f5a623', 0.18, 0.08, 0.05, W / 2 - 0.2, 0.98, L / 2 + 0.015, 0, 0, 0, 0.01);
      const yo = yPB[1] + 0.12;
      const curva = new THREE.CatmullRomCurve3([V3(W / 2 - 0.05, yo + 0.05, L / 2 - 0.15), V3(W / 2 + 0.22, yo + 0.05, L / 2 + 0.05), V3(W / 2 + 0.22, yo - 0.35, L / 2 + 0.3)]);
      m.add('fosco', new THREE.TubeGeometry(curva, 8, 0.025, 5), '#1f2226');
      m.caixa('fosco', '#1f2226', 0.2, 0.42, 0.08, W / 2 + 0.22, yo - 0.58, L / 2 + 0.32, 0, 0, 0, 0.03);
      m.caixa('espelho', '#ffffff', 0.17, 0.38, 0.006, W / 2 + 0.22, yo - 0.58, L / 2 + 0.278);
    });
  });
  for (const s of [-1, 1]) farol(g, 0.36, 0.18, 0.06, s * (W / 2 - 0.36), 0.78, L / 2 + 0.012);
  for (const e of [eF, eT]) for (const s of [-1, 1]) roda(g, s * (W / 2 - 0.2), r, e, r, 0.3, e === eT);
  const yL = dois ? 2.38 : 2.83;
  placaTexto(g, p.letreiro || o.letreiro || 'CENTRO', W - 0.66, 0.2, { cor: '#ffcc33', fundo: '#120c02', emissivo: true, pos: [0, yL, L / 2 + 0.022] });
  if (urbano) placaTexto(g, 'PARADA SOLICITADA', 0.7, 0.1, { cor: '#ff4a3d', fundo: '#160606', emissivo: true, pos: [0, yForro - 0.067, zCat + 0.3 - 0.004], rot: [0, Math.PI, 0] });
  g.userData.assentos = assentos.map((a) => ({ ...a, pos: [...a.pos] }));
  g.userData.interiorV7 = true;
}
MODELOS_V7.onibus = (g, p) => fazerOnibus(g, p, { cor: '#f2c94c', faixa: '#3d6fb6' });
MODELOS_V7.onibus_escolar = (g, p) => fazerOnibus(g, { ...p, cor: p.cor || '#fbc02d' }, { tipo: 'escolar', L: 9.4, cor: '#fbc02d', faixa: '#1b1b1b', letreiro: 'ESCOLAR' });
MODELOS_V7.onibus_dois_andares = (g, p) => fazerOnibus(g, { ...p, cor: p.cor || '#c62828' }, { tipo: 'dois', H: 4.35, cor: '#c62828', faixa: '#f2c94c', letreiro: 'TURISMO' });

// =====================================================================================================
// CAMINHÕES: cabine avançada com interior + chassi + carga (baú, tanque, lixo, bombeiro, cegonha, caçamba, betoneira)
// =====================================================================================================
function cfgCabine(o = {}) {
  const Lc = o.Lc || 2.35;
  return {
    L: Lc, W: 2.45, r: 0.52, lw: 0.32, sol: 0.74, piso: 1.22, cint: 1.88, teto: 3.05, ombro: 0.05, tumble: 3 * DEG,
    zPara: Lc / 2 - 0.12, zTopo: Lc / 2 - 0.32, zFimTeto: -Lc / 2 + 0.04, zVigia: -Lc / 2 + 0.05,
    frente: [[Lc / 2, 0.74], [Lc / 2, 1.72], [Lc / 2 - 0.05, 1.84], [Lc / 2 - 0.12, 1.88]], traseira: [[-Lc / 2 + 0.05, 1.88], [-Lc / 2 + 0.05, 0.74]],
    eixos: [Lc / 2 - 0.85], colunas: o.colunas || [], fileiras: o.fileiras || [{ tipo: 'frente', z: Lc / 2 - 1.12 }], xs: 0.55, semVigia: true,
    frisos: [Lc / 2 - 0.2, -Lc / 2 + 0.25], macanetas: [-Lc / 2 + 0.45], painelDist: 0.6, semConsole: true, yFarol: 0.98, fimCabine: -Lc / 2 + 0.2,
    quadro: 0.08, ...o,
  };
}
function fazerCaminhao(g, p, { L = 10, corCab, carga, chave, cab = {}, eixosT = null, desenharCarga, depois }) {
  const cfg = cfgCabine(cab);
  const c = prepararCarro(cfg);
  const zCab = L / 2 - c.L / 2;
  const eT = eixosT || [-L / 2 + 2.3, -L / 2 + 3.55];
  corpo(g, `caminhao|${chave}|${corCab}|${JSON.stringify(p)}`, (m) => {
    m.com(matriz(0, 0, zCab), () => {
      desenharCarro(m, c, corCab);
      // degraus, para-sol, luzes do teto, defletor
      m.espelhado(() => { m.caixa('fosco', '#3a3f46', 0.3, 0.05, 0.5, c.W / 2 - 0.1, 0.55, c.L / 2 - 0.85 + 0.75); m.caixa('fosco', '#3a3f46', 0.3, 0.05, 0.5, c.W / 2 - 0.1, 0.95, c.L / 2 - 0.85 + 0.75); });
      m.caixa('pintura', corCab, c.W - 0.1, 0.06, 0.25, 0, c.teto + 0.02, c.zTopo + 0.12, 0.2, 0, 0, 0.02);
      for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) m.caixa('fosco', '#f5a623', 0.1, 0.05, 0.06, x, c.teto + 0.03, c.zTopo + 0.18);
      m.espelhado(() => {
        m.caixa('fosco', '#24272c', 0.04, 0.6, 0.04, c.W / 2 + 0.2, c.cint + 0.2, c.zPara - 0.25);
        m.caixa('fosco', '#24272c', 0.24, 0.04, 0.04, c.W / 2 + 0.1, c.cint + 0.45, c.zPara - 0.25);
        m.caixa('fosco', '#24272c', 0.2, 0.5, 0.08, c.W / 2 + 0.25, c.cint + 0.2, c.zPara - 0.2, 0, 0, 0, 0.02);
        m.caixa('espelho', '#ffffff', 0.17, 0.46, 0.006, c.W / 2 + 0.25, c.cint + 0.2, c.zPara - 0.243);
      });
    });
    // chassi, tanque de diesel, para-lamas, para-choque traseiro, lanternas
    for (const s of [-1, 1]) m.caixa('fosco', '#2b2e33', 0.16, 0.26, L - 0.5, s * 0.48, 0.86, -0.05);
    for (let z = -L / 2 + 0.6; z < zCab; z += 1.6) m.caixa('fosco', '#2b2e33', 0.9, 0.12, 0.12, 0, 0.86, z);
    m.cil('fosco', '#c9ced6', 0.28, 0.28, 1.0, 1.0, 0.68, zCab - c.L / 2 - 0.75, Math.PI / 2, 0, 0, 12);
    m.caixa('fosco', '#2b2e33', 0.4, 0.4, 0.6, -0.95, 0.65, zCab - c.L / 2 - 0.7, 0, 0, 0, 0.03);
    m.espelhado(() => { for (const e of eT) m.caixa('fosco', '#1f2226', 0.62, 0.04, 1.3, c.W / 2 - 0.3, 1.16, e, 0, 0, 0, 0.01); });
    m.caixa('fosco', '#2b2e33', c.W - 0.1, 0.14, 0.1, 0, 0.55, -L / 2 + 0.06);
    m.espelhado(() => m.caixa('lanterna', '#ffffff', 0.28, 0.12, 0.05, c.W / 2 - 0.3, 0.72, -L / 2 + 0.04, 0, 0, 0, 0.02));
    placa(m, 0, 0.75, -L / 2 + 0.05, -1);
    desenharCarga?.(m, c, zCab);
  });
  for (const s of [-1, 1]) farol(g, 0.36, 0.16, 0.06, s * (c.W / 2 - 0.36), c.yFarol, L / 2 + 0.012);
  for (const s of [-1, 1]) roda(g, s * (c.W / 2 - 0.22), c.r, zCab + c.eixos[0], c.r, 0.32);
  for (const e of eT) for (const s of [-1, 1]) roda(g, s * (c.W / 2 - 0.36), c.r, e, c.r, 0.28, true);
  g.userData.assentos = c.assentos.map((a) => ({ ...a, pos: [a.pos[0], a.pos[1], a.pos[2] + zCab] }));
  g.userData.interiorV7 = true;
  depois?.(g, c, zCab);
  return { c, zCab };
}
const cargaBau = (cor, faixa) => (m, c, zCab) => {
  const z0 = zCab - c.L / 2 - 0.12; const z1 = -5 + 0.1; const y0 = 1.02; const y1 = 3.4;
  m.caixa('fosco', '#3a3f46', c.W, 0.1, z0 - z1, 0, y0 + 0.05, (z0 + z1) / 2);
  m.caixa('pintura', cor, c.W, y1 - y0 - 0.1, z0 - z1, 0, (y0 + 0.1 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, 0.04);
  m.espelhado(() => {
    for (let z = z1 + 0.4; z < z0 - 0.2; z += 0.6) m.caixa('pintura', '#c9ced6', 0.02, y1 - y0 - 0.2, 0.05, c.W / 2 + 0.008, (y0 + y1) / 2 + 0.05, z);
    if (faixa) m.caixa('pintura', faixa, 0.03, 0.4, z0 - z1 - 0.3, c.W / 2 + 0.012, 2.3, (z0 + z1) / 2);
  });
  m.caixa('fosco', '#2a2d33', 0.012, y1 - y0 - 0.3, 0.03, 0, (y0 + y1) / 2 + 0.05, z1 - 0.005);
  for (const s of [-1, 1]) { m.cil('fosco', '#9aa1a9', 0.02, 0.02, y1 - y0 - 0.4, s * 0.4, (y0 + y1) / 2 + 0.05, z1 - 0.02, 0, 0, 0, 6); m.caixa('fosco', '#9aa1a9', 0.1, 0.04, 0.05, s * 0.3, 2.0, z1 - 0.03); }
};
MODELOS_V7.caminhao_bau = (g, p) => fazerCaminhao(g, p, { corCab: '#eceff1', chave: 'bau', desenharCarga: cargaBau('#eceff1', '#1e88e5') });
MODELOS_V7.caminhao_tanque = (g, p) => fazerCaminhao(g, p, {
  corCab: '#1565c0', chave: `tanque${p.cor}`, desenharCarga: (m, c, zCab) => {
    const z0 = zCab - c.L / 2 - 0.25; const z1 = -4.85; const zc = (z0 + z1) / 2; const comp = z0 - z1 - 0.6;
    m.cil('pintura', p.cor || '#eceff1', 1.12, 1.12, comp, 0, 2.15, zc, Math.PI / 2, 0, 0, 20);
    for (const s of [-1, 1]) m.bola('pintura', p.cor || '#eceff1', 1.12, 0, 2.15, zc + s * comp / 2, 1, 1, 0.26, 2);
    for (let k = -1; k <= 1; k++) m.caixa('fosco', '#3a3f46', 1.9, 0.5, 0.1, 0, 1.25, zc + k * 2, 0, 0, 0, 0.02);
    m.caixa('fosco', '#8d949c', 0.5, 0.04, comp, 0, 3.3, zc);
    for (const z of [-1.5, 0, 1.5]) m.cil('fosco', '#5b616b', 0.18, 0.18, 0.12, 0, 3.28, zc + z, 0, 0, 0, 10);
    for (let k = 0; k < 7; k++) m.caixa('fosco', '#8d949c', 0.4, 0.03, 0.04, 0, 1.3 + k * 0.3, z1 + 0.18);
    m.caixa('pintura', '#e53935', 0.02, 0.3, comp - 0.4, 1.13, 2.15, zc);
    m.caixa('pintura', '#e53935', 0.02, 0.3, comp - 0.4, -1.13, 2.15, zc);
  },
});
MODELOS_V7.caminhao_lixo = (g, p) => fazerCaminhao(g, p, {
  corCab: '#fafafa', chave: `lixo${p.cor}`, desenharCarga: (m, c, zCab) => {
    const cor = p.cor || '#43a047';
    const z0 = zCab - c.L / 2 - 0.1; const z1 = -3.4;
    m.caixa('pintura', cor, c.W, 2.35, z0 - z1, 0, 1.02 + 1.175, (z0 + z1) / 2, 0, 0, 0, 0.12);
    m.espelhado(() => { for (let z = z1 + 0.5; z < z0; z += 0.8) m.caixa('pintura', new THREE.Color(cor).multiplyScalar(0.8).getStyle(), 0.03, 2.1, 0.08, c.W / 2 + 0.01, 2.2, z); });
    // compactador atrás (traseira inclinada com boca escura)
    m.hexa('pintura', '#9aa1a9', [[-1.2, 0.85, z1], [1.2, 0.85, z1], [1.2, 3.3, z1], [-1.2, 3.3, z1], [-1.2, 1.0, -4.9], [1.2, 1.0, -4.9], [1.2, 2.6, -4.75], [-1.2, 2.6, -4.75]]);
    m.laje('fosco', '#15171a', [[-0.95, 1.05, -4.905], [0.95, 1.05, -4.905], [0.95, 1.95, -4.86], [-0.95, 1.95, -4.86]], [0, 0, -0.01]);
    m.espelhado(() => { m.caixa('fosco', '#f5a623', 0.5, 0.05, 0.3, 0.8, 0.62, -4.95); m.cil('fosco', '#cfd4da', 0.02, 0.02, 0.8, 1.1, 1.6, -4.92, 0, 0, 0, 6); });
  },
});
MODELOS_V7.caminhao_bombeiro = (g, p) => fazerCaminhao(g, p, {
  corCab: '#c62828', chave: 'bombeiro', cab: { Lc: 3.3, colunas: [0.0], fileiras: [{ tipo: 'frente', z: 0.53 }, { tipo: 'banco', z: -0.6, lugares: [0.55, 0, -0.55] }], macanetas: [-0.2, -1.2], frisos: [1.45, 0.0, -1.4], fimCabine: -1.1 },
  desenharCarga: (m, c, zCab) => {
    const z0 = zCab - c.L / 2 - 0.1; const z1 = -4.9;
    m.caixa('pintura', '#c62828', c.W, 1.6, z0 - z1, 0, 1.02 + 0.8, (z0 + z1) / 2, 0, 0, 0, 0.06);
    m.espelhado(() => {
      for (let k = 0; k < 3; k++) { const zz = z0 - 0.3 - k * ((z0 - z1 - 0.6) / 3); m.caixa('fosco', '#c9ced6', 0.02, 1.3, (z0 - z1 - 0.9) / 3, c.W / 2 + 0.006, 1.8, zz - (z0 - z1 - 0.6) / 6); }
      m.caixa('pintura', '#fdd835', 0.02, 0.14, z0 - z1, c.W / 2 + 0.012, 1.1, (z0 + z1) / 2);
    });
    // escada no teto
    for (const s of [-1, 1]) m.caixa('fosco', '#cfd4da', 0.08, 0.1, 6.0, s * 0.35, 2.82, -1.6);
    for (let k = 0; k < 20; k++) m.cil('fosco', '#cfd4da', 0.02, 0.02, 0.7, 0, 2.82, -4.5 + k * 0.3, 0, 0, Math.PI / 2, 5);
    m.caixa('fosco', '#3a3f46', 0.5, 0.2, 0.5, 0, 2.7, 1.2);
    m.cil('fosco', '#f2f2ee', 0.35, 0.35, 0.5, 0, 2.6, -4.3, 0, 0, Math.PI / 2, 14);
  },
  depois: (g2, c, zCab) => { const ls = giroflex(g2, { teto: c.teto }, zCab + c.zTopo - 0.1, { pisca: p.sirene !== false && p.sirene !== undefined ? true : !!p.sirene, larg: 1.6 }); return ls; },
});
MODELOS_V7.caminhao_cegonha = (g, p) => fazerCaminhao(g, p, {
  L: 13.5, corCab: p.cor || '#e53935', chave: 'cegonha', eixosT: [-4.0, -5.2],
  desenharCarga: (m, c, zCab) => {
    const z0 = zCab - c.L / 2 - 0.1; const z1 = -6.6;
    m.caixa('fosco', '#5b616b', c.W, 0.14, z0 - z1, 0, 1.1, (z0 + z1) / 2);
    m.caixa('fosco', '#5b616b', c.W, 0.12, z0 - z1 + c.L, 0, 3.05, (z0 + z1 + c.L) / 2);
    m.espelhado(() => { for (let z = z1 + 0.2; z < z0 + c.L; z += 2.4) m.caixa('fosco', '#5b616b', 0.1, 1.95, 0.1, c.W / 2 - 0.05, 2.1, z); });
    // carros levados (os mesmos modelos V7, sem rodas que giram)
    const cores = ['#1e88e5', '#fdd835', '#43a047', '#eceff1'];
    [[1.17, z0 - 2.4], [1.17, z0 - 6.6 + 0.1], [3.11, z0 - 1.2], [3.11, z0 - 5.6]].forEach(([y, z], i) => {
      m.com(matriz(0, y, z, 0, 0, 0, 0.8, 0.8, 0.8), () => {
        const cc = prepararCarro(cfgCarro('compacto'));
        desenharCarro(m, cc, cores[i]);
        for (const e of cc.eixos) m.espelhado(() => m.cil('fosco', '#24262a', cc.r, cc.r, cc.lw, cc.W / 2 - cc.lw / 2 - 0.035, cc.r, e, 0, 0, Math.PI / 2, 12));
      });
    });
  },
});
const cacamba = (g, p, zIni) => {
  const bed = new THREE.Group(); bed.position.set(0, 1.02, -4.9); g.add(bed);
  const m = new Montador();
  const comp = zIni + 4.9;
  m.caixa('pintura', p.bed || '#7b8794', 2.5, 0.16, comp, 0, 0.08, comp / 2, 0, 0, 0, 0.03);
  for (const s of [-1, 1]) m.caixa('pintura', p.bed || '#7b8794', 0.12, 1.25, comp, s * 1.19, 0.16 + 0.625, comp / 2, 0, 0, 0, 0.03);
  m.caixa('pintura', p.bed || '#7b8794', 2.5, 1.75, 0.12, 0, 0.16 + 0.875, comp - 0.06, 0, 0, 0, 0.03);
  m.caixa('pintura', p.bed || '#7b8794', 2.5, 1.0, 0.1, 0, 0.66, 0.05, 0, 0, 0, 0.03);
  m.caixa('pintura', p.bed || '#7b8794', 2.5, 0.12, 0.9, 0, 1.95, comp + 0.3, 0, 0, 0, 0.03);
  m.espelhado(() => { for (let z = 0.6; z < comp; z += 1.1) m.caixa('pintura', '#5b616b', 0.05, 1.2, 0.1, 1.27, 0.75, z); });
  for (const [b, geo] of m.fundir()) bed.add(new THREE.Mesh(geo, materialV72(b)));
  const set = (k) => { bed.rotation.x = -k * 0.85; };
  set(p.tilt || 0);
  g.userData.setProgress = set;
  g.userData.mexem = [bed];
};
MODELOS_V7.caminhao_cacamba = (g, p) => fazerCaminhao(g, p, { corCab: p.cab || '#f28c28', chave: 'cacamba', depois: (gg, c, zCab) => cacamba(gg, p, zCab - c.L / 2 - 0.15) });
function tamborBetoneira(alvo, cor, giro) {
  const pivot = new THREE.Group(); pivot.position.set(0, 2.45, -1.3); pivot.rotation.x = -1.31; alvo.add(pivot);
  const spin = new THREE.Group(); pivot.add(spin);
  const m = new Montador();
  m.cil('pintura', cor, 1.15, 1.15, 3.0, 0, 0, 0, 0, 0, 0, 14);
  m.cil('pintura', cor, 1.15, 0.3, 1.6, 0, 2.3, 0, 0, 0, 0, 14);
  m.cil('pintura', cor, 0.3, 1.15, 1.3, 0, -2.15, 0, 0, 0, 0, 14);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; m.caixa('pintura', '#ffffff', 0.16, 3.1, 0.14, Math.cos(a) * 1.17, 0, Math.sin(a) * 1.17, 0, -a, 0); }
  for (const [b, geo] of m.fundir()) spin.add(new THREE.Mesh(geo, materialV72(b)));
  if (giro) alvo.userData.update = (t) => { spin.rotation.y = t * 1.2; };
  alvo.userData.mexem = [spin];
}
const baseBetoneira = (m, c, zCab) => {
  m.caixa('fosco', '#5a606b', 1.6, 0.9, 2.6, 0, 1.4, -2.9, 0, 0, 0, 0.06);
  m.caixa('fosco', '#5a606b', 1.4, 0.6, 0.6, 0, 1.3, zCab - c.L / 2 - 0.5, 0, 0, 0, 0.05);
  m.caixa('fosco', '#3a3f46', 0.5, 0.5, 0.8, 0, 2.6, -4.5, 0.5, 0, 0, 0.04);
};
MODELOS_V7.betoneira = (g, p) => fazerCaminhao(g, p, { corCab: p.cab || '#f2f2f2', chave: 'betoneira', desenharCarga: baseBetoneira, depois: (gg) => tamborBetoneira(gg, p.drum || '#f28c28', true) });
MODELOS_V7.caminhao_betoneira = (g, p) => fazerCaminhao(g, p, { L: 8.6, corCab: '#eceff1', chave: 'betoneira2', eixosT: [-2.0, -3.2], desenharCarga: baseBetoneira, depois: (gg) => tamborBetoneira(gg, '#f57c00', false) });
MODELOS_V7.espargidor = (g, p) => fazerCaminhao(g, p, {
  corCab: p.cab || '#f2f2f2', chave: 'espargidor', desenharCarga: (m, c, zCab) => {
    m.cil('pintura', p.tank || '#2f3338', 1.0, 1.0, 5.4, 0, 2.05, -1.25, Math.PI / 2, 0, 0, 16);
    for (const z of [-3.95, 1.45]) m.bola('pintura', p.tank || '#2f3338', 1.0, 0, 2.05, z, 1, 1, 0.3, 2);
    for (let k = -1; k <= 1; k++) m.caixa('fosco', '#3a3f46', 1.7, 0.5, 0.1, 0, 1.2, -1.25 + k * 1.8);
    m.caixa('fosco', '#9aa0a6', 0.3, 0.3, 4.8, 0, 3.08, -1.2, 0, 0, 0, 0.05);
    m.caixa('fosco', '#1f2328', 2.9, 0.14, 0.14, 0, 0.55, -5.1, 0, 0, 0, 0.03);
    for (let i = -4; i <= 4; i++) m.caixa('fosco', '#1f2328', 0.06, 0.2, 0.06, i * 0.32, 0.38, -5.1);
  },
  depois: (gg) => {
    const jato = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.02, 7), materialV72('fosco'));
    const geo = jato.geometry.toNonIndexed(); const cc = new THREE.Color('#14151a');
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).map((_, i) => [cc.r, cc.g, cc.b][i % 3]), 3));
    jato.geometry = geo; jato.position.set(0, 0.01, -8.8); gg.add(jato);
    const set = (k) => { jato.visible = k > 0.5; };
    set(p.spraying ? 1 : 0);
    gg.userData.setProgress = set;
    gg.userData.mexem = [jato];
  },
});

// =====================================================================================================
// DUAS RODAS: moto, scooter, bicicleta (assento com pernas abertas e tronco inclinado)
// =====================================================================================================
function rodaRaios(g, z, r, w, cor = '#c9ced6', aro = '#24262a', raios = 12) {
  const grp = new THREE.Group(); grp.position.set(0, r, z); grp.userData.wheelRadius = r; g.add(grp);
  const k = `raios|${r}|${w}|${cor}|${aro}|${raios}`;
  if (!GEO_RODA.has(k)) {
    const m = new Montador();
    m.add('fosco', new THREE.TorusGeometry(r - w * 0.5, w * 0.5, 6, 22), aro, matriz(0, 0, 0, 0, Math.PI / 2, 0));
    m.add('fosco', new THREE.TorusGeometry(r - w * 1.05, w * 0.18, 4, 22), cor, matriz(0, 0, 0, 0, Math.PI / 2, 0));
    for (let i = 0; i < raios; i++) { const a = (i / raios) * Math.PI; m.caixa('fosco', cor, 0.008, 2 * (r - w), 0.008, 0, 0, 0, a, 0, 0); }
    m.cil('fosco', '#8d949c', r * 0.12, r * 0.12, 0.1, 0, 0, 0, 0, 0, Math.PI / 2, 8);
    GEO_RODA.set(k, m.fundir().get('fosco'));
  }
  grp.add(new THREE.Mesh(GEO_RODA.get(k), materialV72('fosco')));
  return grp;
}
const tubo = (m, cor, a, b, r = 0.025, balde = 'pintura') => {
  const A = V3(...a); const B = V3(...b); const d = B.clone().sub(A); const l = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize());
  const M = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, V3(1, 1, 1));
  m.add(balde, cilindro(r, r, l, 7), cor, M);
};
function fazerMoto(g, p, { scooter = false } = {}) {
  const cor = p.cor || '#e53935';
  corpo(g, `moto|${cor}|${scooter}`, (m) => {
    // garfo, guidão com retrovisores, tanque, banco, motor, escapamento, para-lamas
    tubo(m, '#c9ced6', [0, 0.32, 0.7], [0, 1.02, 0.5], 0.03, 'fosco');
    if (!scooter) {
      tubo(m, '#2b2e33', [0, 1.0, 0.5], [0, 0.55, -0.05], 0.045, 'fosco');
      tubo(m, '#2b2e33', [0, 0.55, -0.05], [0, 0.34, -0.7], 0.04, 'fosco');
      m.hexa('pintura', cor, [[-0.13, 0.78, 0.48], [0.13, 0.78, 0.48], [0.13, 0.78, 0.06], [-0.13, 0.78, 0.06], [-0.1, 0.97, 0.45], [0.1, 0.97, 0.45], [0.09, 0.88, 0.08], [-0.09, 0.88, 0.08]]);
      m.caixa('fosco', '#4a4f57', 0.32, 0.32, 0.42, 0, 0.5, 0.2, 0, 0, 0, 0.05); // motor
      m.caixa('fosco', '#2b2e33', 0.24, 0.08, 0.6, 0, 0.79, -0.22, 0, 0, 0, 0.03); // banco do piloto
      m.caixa('fosco', '#2b2e33', 0.22, 0.08, 0.34, 0, 0.85, -0.6, 0, 0, 0, 0.03); // garupa
      m.caixa('pintura', cor, 0.26, 0.12, 0.5, 0, 0.72, -0.62, -0.15, 0, 0, 0.04); // rabeta
      tubo(m, '#cfd4da', [0.14, 0.38, 0.1], [0.16, 0.45, -0.75], 0.04, 'fosco');
      m.espelhado(() => { m.caixa('fosco', '#2b2e33', 0.14, 0.03, 0.06, 0.2, 0.42, -0.06); m.caixa('fosco', '#2b2e33', 0.12, 0.03, 0.06, 0.18, 0.55, -0.55); });
    } else {
      m.caixa('pintura', cor, 0.42, 0.45, 0.95, 0, 0.5, -0.35, 0, 0, 0, 0.14);
      m.caixa('fosco', '#3a3f46', 0.36, 0.05, 0.5, 0, 0.3, 0.25, 0, 0, 0, 0.02); // assoalho
      m.caixa('pintura', cor, 0.4, 0.7, 0.18, 0, 0.62, 0.55, -0.25, 0, 0, 0.08); // escudo
      m.caixa('fosco', '#2b2e33', 0.3, 0.1, 0.62, 0, 0.78, -0.32, 0, 0, 0, 0.04);
      m.caixa('fosco', '#3a3f46', 0.3, 0.2, 0.3, 0, 0.85, -0.78, 0, 0, 0, 0.05); // baú
    }
    m.caixa('pintura', cor, 0.16, 0.04, 0.45, 0, 0.66, 0.72, 0.3, 0, 0, 0.02); // para-lama da frente
    tubo(m, '#2b2e33', [-0.38, 1.1, 0.48], [0.38, 1.1, 0.48], 0.018, 'fosco');
    m.espelhado(() => {
      m.cil('fosco', '#1a1c20', 0.025, 0.025, 0.12, 0.38, 1.1, 0.48, 0, 0, Math.PI / 2, 6);
      tubo(m, '#2b2e33', [0.26, 1.1, 0.48], [0.3, 1.36, 0.44], 0.009, 'fosco');
      m.caixa('fosco', '#2b2e33', 0.13, 0.08, 0.03, 0.32, 1.39, 0.44, 0, 0, 0, 0.012);
      m.caixa('espelho', '#ffffff', 0.11, 0.065, 0.006, 0.32, 1.39, 0.426);
    });
    m.caixa('fosco', '#1d1f23', 0.2, 0.12, 0.08, 0, 1.12, 0.6, 0, 0, 0, 0.02); // painel
    mostrador(m, 0, 1.16, 0.56, 0.045, 0.4);
    m.caixa('lanterna', '#ffffff', 0.14, 0.06, 0.04, 0, 0.78, -0.92, 0, 0, 0, 0.015);
    placa(m, 0, 0.62, -0.92, -1);
  });
  farol(g, 0.16, 0.14, 0.1, 0, 1.0, 0.66);
  rodaRaios(g, 0.7, 0.32, 0.09, '#c9ced6', '#24262a', 10);
  rodaRaios(g, -0.7, 0.32, 0.1, '#c9ced6', '#24262a', 10);
  g.userData.assentos = scooter
    ? [{ pos: [0, 0.3, -0.25], giro: 0, altura: 0.53, nome: 'piloto', motorista: true, pernas: 'abertas', inclina: 0.1 }]
    : [{ pos: [0, 0, -0.08], giro: 0, altura: 0.83, nome: 'piloto', motorista: true, pernas: 'abertas', inclina: 0.3 }, { pos: [0, 0, -0.64], giro: 0, altura: 0.89, nome: 'garupa', pernas: 'abertas', inclina: 0.08 }];
  g.userData.interiorV7 = true;
}
MODELOS_V7.moto = (g, p) => fazerMoto(g, p);
MODELOS_V7.scooter = (g, p) => fazerMoto(g, p, { scooter: true });
function fazerBicicleta(g, p, { esc = 1, rodinhas = false } = {}) {
  const cor = p.cor || '#e53935';
  const raiz = new THREE.Group(); raiz.scale.setScalar(esc); g.add(raiz);
  corpo(raiz, `bici|${cor}|${rodinhas}`, (m) => {
    const R = 0.36; const zt = -0.56; const zf = 0.56;
    const sel = [0, 0.86, -0.2]; const mov = [0, 0.36, 0]; const cab = [0, 0.95, 0.42];
    tubo(m, cor, [0, R, zt], mov); tubo(m, cor, mov, [0, 0.83, -0.16]); tubo(m, cor, [0, R, zt], [0, 0.82, -0.17]);
    tubo(m, cor, [0, 0.82, -0.16], [0, 0.9, 0.4]); tubo(m, cor, mov, [0, 0.88, 0.4]);
    tubo(m, '#c9ced6', [0, 0.97, 0.43], [0, R, zf], 0.02, 'fosco');
    tubo(m, '#c9ced6', [0, 0.83, -0.16], sel, 0.016, 'fosco');
    m.caixa('fosco', '#2b2e33', 0.16, 0.05, 0.27, 0, 0.885, -0.22, 0, 0, 0, 0.02);
    tubo(m, '#c9ced6', [0, 0.97, 0.43], [0, 1.15, 0.38], 0.016, 'fosco');
    tubo(m, '#2b2e33', [-0.3, 1.15, 0.38], [0.3, 1.15, 0.38], 0.016, 'fosco');
    m.espelhado(() => m.cil('fosco', '#1a1c20', 0.022, 0.022, 0.1, 0.32, 1.15, 0.38, 0, 0, Math.PI / 2, 6));
    // coroa, pedivela, pedais e corrente
    m.cil('fosco', '#8d949c', 0.1, 0.1, 0.02, 0.06, 0.36, 0, 0, 0, Math.PI / 2, 14);
    m.espelhado(() => { tubo(m, '#3a3f46', [0.08, 0.36, 0], [0.1, 0.2, 0.06], 0.014, 'fosco'); m.caixa('fosco', '#1a1c20', 0.1, 0.025, 0.06, 0.15, 0.2, 0.06); });
    tubo(m, '#3a3f46', [0.06, 0.46, 0], [0.06, 0.4, zt], 0.006, 'fosco'); tubo(m, '#3a3f46', [0.06, 0.26, 0], [0.06, 0.32, zt], 0.006, 'fosco');
    if (rodinhas) m.espelhado(() => { tubo(m, '#8d949c', [0.02, R, zt], [0.24, 0.12, zt - 0.05], 0.012, 'fosco'); m.cil('fosco', '#24262a', 0.1, 0.1, 0.05, 0.25, 0.1, zt - 0.05, 0, 0, Math.PI / 2, 10); });
  });
  rodaRaios(raiz, 0.56, 0.36, 0.045, '#c9ced6', '#24262a', 12);
  rodaRaios(raiz, -0.56, 0.36, 0.045, '#c9ced6', '#24262a', 12);
  g.userData.assentos = [{ pos: [0, 0, -0.2 * esc], giro: 0, altura: 0.91 * esc, nome: 'ciclista', motorista: true, pernas: 'abertas', inclina: 0.45 }];
  g.userData.interiorV7 = true;
}
MODELOS_V7.bicicleta = (g, p) => fazerBicicleta(g, p);
MODELOS_V7.bicicleta_infantil = (g, p) => fazerBicicleta(g, { cor: p.cor || '#ec407a' }, { esc: 0.68, rodinhas: true });

// =====================================================================================================
// PERSONAGEM SENTADO (storyboard V7): "assento": "carro" | {"veiculo": "carro", "n": 1 | "nome": "garupa"} |
// {"objeto": "sofa", "n": 0}. V7.3: quem senta é engine/assentos.js (qualquer objeto com lugar, não só veículos).
// =====================================================================================================
// construirCena (V7) chama depois de criar os personagens; devolve atualizar(t) para o fim de atualizarCena.
// A mesma chamada liga a poda da vegetação (engine/vegetacao_v72.js): grama e capim não atravessam o piso dos
// veículos, casas e móveis da cena.
export function prepararAssentosV7(cena, fns) {
  const sentar = prepararSentados(cena, fns);
  const poda = prepararPodaV72(cena, fns);
  return (t) => { sentar?.(t); poda(t); };
}

// ids que este módulo registrou em MODELOS_V7 (o teste confere só os veículos)
export const IDS_VEICULOS_V7 = Object.keys(MODELOS_V7).filter((id) => !ANTES.has(id));
// V7.2: sem faces coplanares piscando (assets/scenery/desempate72.js), só nos modelos V7 deste módulo
for (const id of IDS_VEICULOS_V7) { const m = MODELOS_V7[id]; MODELOS_V7[id] = function (g, p) { const r = m.call(this, g, p); desempatar(g, { fixa: (x) => /^v72_/.test(x.name || '') }); return r; }; }
// V7.3 (engine/assentos.js): ônibus que já trazem gente sentada (só versao 7; nas outras versões não fazem nada)
for (const id of ['onibus', 'onibus_escolar', 'onibus_dois_andares']) {
  const d = SCENERY[id];
  if (!d) continue;
  d.params = { ...(d.params || {}), motorista: [false, 'V7: já vem com motorista sentado ao volante'] };
  if (id === 'onibus') d.params.cobrador = [false, 'V7: já vem com cobrador sentado ao lado da catraca'];
}
