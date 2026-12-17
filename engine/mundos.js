// Mundos vivos (V3): cenários em escala real, com ruas, calçadas, prédios, fazendas, parques, praia, obra e espaço profundo.
// Cada construtor monta o cenário fixo (estático) e descreve os CAMINHOS em ctx.rotas, que o sistema de vida
// (engine/vida.js) usa para pôr pessoas, carros e animais andando sem atravessar nada.
// A ação principal acontece perto da origem (0,0), com a câmera do lado +Z olhando para -Z.
//
// ctx.noiteFator(k) é chamado a cada quadro (0 = dia, 1 = noite): acende postes, janelas e semáforos.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeScenery, updateScenery, setProgress, compartilhar } from '../assets/index.js';
import { plantar, GRUPOS, espalhar } from './vegetacao.js';
import { estadoSemaforo } from './vida.js';
import { semente } from './util.js';
import { fundirEstatico, fundirAnimado, assetParado } from './lotes.js';

const TAU = Math.PI * 2;
const cacheMat = new Map();
const mat = (cor, extra = {}) => {
  const k = cor + JSON.stringify(extra);
  if (!cacheMat.has(k)) cacheMat.set(k, compartilhar(new THREE.MeshStandardMaterial({ color: cor, roughness: 0.9, flatShading: true, ...extra })));
  return cacheMat.get(k);
};

// ---------- lote: junta peças estáticas em UMA malha (cores por vértice) ----------
class Lote {
  constructor() { this.partes = []; }
  add(geo, cor, x = 0, y = 0, z = 0, giro = 0) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone());
    if (g.attributes.uv) g.deleteAttribute('uv');
    g.rotateY(giro); g.translate(x, y, z);
    const c = new THREE.Color(cor); const arr = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    this.partes.push(g);
    return this;
  }
  caixa(cor, w, h, d, x, y, z, giro = 0) { return this.add(new THREE.BoxGeometry(w, h, d), cor, x, y + h / 2, z, giro); }
  cil(cor, r, h, x, y, z, lados = 8) { return this.add(new THREE.CylinderGeometry(r, r, h, lados), cor, x, y + h / 2, z); }
  malha(g, { sombra = true, rug = 0.9 } = {}) {
    if (!this.partes.length) return null;
    const m = new THREE.Mesh(mergeGeometries(this.partes), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rug, flatShading: true }));
    m.castShadow = sombra; m.receiveShadow = true; m.userData.mantemSombra = true;
    g.add(m);
    return m;
  }
}

// faixa (estrada, trilha, calçada curva) ao longo de uma polilinha
function fita(pts, largura, y = 0.01) {
  const pos = []; const idx = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0]; const dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l; const nz = dx / l;
    pos.push(pts[i][0] + nx * largura / 2, y, pts[i][1] + nz * largura / 2, pts[i][0] - nx * largura / 2, y, pts[i][1] - nz * largura / 2);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) { g.setIndex(idx.map((v, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]])); g.computeVertexNormals(); }
  return g;
}
function suavizar(pts, n = 8) {
  const curva = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  return curva.getPoints(pts.length * n).map((v) => [v.x, v.z]);
}
const circulo = (cx, cz, r, n = 32) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * TAU) * r, cz + Math.sin((i / n) * TAU) * r]);

// ---------- prédios com janelas que acendem à noite ----------
let texPredio = null;
function texturasPredio() {
  if (texPredio) return texPredio;
  const mk = (noite) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = noite ? '#000000' : '#ffffff'; g.fillRect(0, 0, 256, 256);
    let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const acesa = r() < 0.45;
      if (noite) { g.fillStyle = acesa ? (r() < 0.5 ? '#ffe2a0' : '#fff4d6') : '#000000'; }
      else g.fillStyle = '#7fa7c4';
      g.fillRect(x * 64 + 12, y * 64 + 10, 40, 42);
      if (!noite) { g.fillStyle = '#ffffff'; g.fillRect(x * 64 + 31, y * 64 + 10, 2, 42); g.fillStyle = '#5d86a3'; g.fillRect(x * 64 + 12, y * 64 + 44, 40, 8); }
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  texPredio = { dia: compartilhar(mk(false)), noite: compartilhar(mk(true)) };
  return texPredio;
}
const matsPredio = new Map();
function matPredio(cor) {
  if (!matsPredio.has(cor)) {
    const t = texturasPredio();
    matsPredio.set(cor, compartilhar(new THREE.MeshStandardMaterial({ color: cor, map: t.dia, emissive: '#ffd27a', emissiveMap: t.noite, emissiveIntensity: 0, roughness: 0.95 })));
  }
  return matsPredio.get(cor);
}
// prédio de w×d×h com frente virada para +Z (antes do giro); térreo com loja opcional
function predio(g, lote, { x, z, w, d, h, cor, giro = 0, loja = null }) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  for (let v = 0; v < uv.count; v++) {
    const face = Math.floor(v / 4);
    if (face === 2 || face === 3) { uv.setXY(v, 0.01, 0.01); continue; }
    const lado = face < 2 ? d : w;
    uv.setXY(v, (uv.getX(v) * lado) / 4, (uv.getY(v) * (h - (loja ? 4 : 0))) / 3.2 + (loja ? 0 : 0));
  }
  geo.translate(0, h / 2, 0);
  const m = new THREE.Mesh(geo, matPredio(cor));
  m.position.set(x, 0, z); m.rotation.y = giro;
  m.castShadow = true; m.receiveShadow = true; m.userData.mantemSombra = true;
  g.add(m);
  const c = Math.cos(giro); const s = Math.sin(giro);
  const loc = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  // platibanda e detalhes do telhado
  lote.caixa('#8d8d94', w + 0.3, 0.5, d + 0.3, x, h, z, giro);
  if (w > 9) { const [ax, az] = loc(w * 0.2, -d * 0.2); lote.caixa('#9aa3ad', 2.2, 1.6, 2.2, ax, h + 0.5, az, giro); }
  if (loja) {
    // térreo de loja: faixa escura, vitrine, toldo listrado e letreiro
    const [fx, fz] = loc(0, d / 2 + 0.02);
    lote.caixa('#3b4046', w * 0.98, 3.6, 0.12, fx, 0, fz, giro);
    const [vx, vz] = loc(-w * 0.12, d / 2 + 0.1);
    lote.caixa('#bfe3f2', w * 0.55, 2.4, 0.06, vx, 0.5, vz, giro);
    const [px, pz] = loc(w * 0.3, d / 2 + 0.1);
    lote.caixa('#6d4c41', 1.2, 2.5, 0.06, px, 0, pz, giro);
    for (let i = 0; i < 6; i++) { const [tx, tz] = loc(-w * 0.45 + (i + 0.5) * (w * 0.9) / 6, d / 2 + 0.8); const tg = new THREE.BoxGeometry((w * 0.9) / 6, 0.12, 1.6); tg.rotateX(0.35); lote.add(tg, i % 2 ? '#ffffff' : loja, tx, 3.5, tz, giro); }
    const [lx, lz] = loc(0, d / 2 + 0.15);
    lote.caixa(loja, w * 0.6, 0.7, 0.15, lx, 3.9, lz, giro);
  }
  return m;
}

// ---------- poste de luz (lâmpada com material compartilhado que acende à noite) ----------
const matLampada = compartilhar(new THREE.MeshStandardMaterial({ color: '#fff7df', emissive: '#ffe7a8', emissiveIntensity: 0.15, roughness: 0.4 }));
function poste(lote, g, x, z, giro = 0, h = 6) {
  lote.cil('#5f6b77', 0.08, h, x, 0, z, 6);
  const c = Math.cos(giro); const s = Math.sin(giro);
  const bx = x + s * 0.8; const bz = z + c * 0.8;
  lote.add(new THREE.BoxGeometry(0.08, 0.08, 1.6), '#5f6b77', x + s * 0.8, h - 0.05, z + c * 0.8, giro);
  const l = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.7), matLampada);
  l.position.set(bx + s * 0.6, h - 0.15, bz + c * 0.6); l.rotation.y = giro;
  g.add(l);
}

// ---------- semáforo de carros (3 luzes) e de pedestres ----------
function semaforo(g, lote, x, z, giro, ctx, eixoCarro = true, sem) {
  lote.cil('#37474f', 0.07, 3.1, x, 0, z, 6);
  lote.add(new THREE.BoxGeometry(0.36, 1.0, 0.3), '#263238', x, 3.5, z, giro);
  const c = Math.cos(giro); const s = Math.sin(giro);
  const luzes = {};
  [['vermelho', '#ff3b30', 3.82], ['amarelo', '#ffcc00', 3.5], ['verde', '#34c759', 3.18]].forEach(([nome, cor, y]) => {
    const m = new THREE.MeshStandardMaterial({ color: '#333', emissive: cor, emissiveIntensity: 0.05, roughness: 0.5 });
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.11, 12), m);
    l.position.set(x + s * 0.16, y, z + c * 0.16); l.rotation.y = giro;
    g.add(l);
    luzes[nome] = m;
  });
  ctx.animar.push((t) => {
    const e = estadoSemaforo(t, sem);
    const estado = eixoCarro ? e : e === 'vermelho' ? 'verde' : 'vermelho';
    for (const [nome, m] of Object.entries(luzes)) { const on = nome === estado; m.emissiveIntensity = on ? 2.2 : 0.05; m.color.set(on ? '#ffffff' : '#333333'); }
  });
}

export const OPCOES_MUNDO = { lotes: false };
// V7.2: cenários urbanos que, na V7, usam a cidade de verdade (engine/cidade_real.js preenche: cidade, centro, bairro…)
export const V7_URBANO = {};
function obj(g, asset, params, x, z, giro = 0, y = 0, esc = 1, animado = null) {
  let o;
  try { o = makeScenery(asset, params || {}); } catch { return null; }
  const parado = OPCOES_MUNDO.lotes && assetParado(o, { usaEtapa: false, anda: false, atualiza: !!animado });
  if (parado) fundirEstatico(o, { chave: `${asset}|${JSON.stringify(params || {})}` });
  o.position.set(x, y, z); o.rotation.y = giro; o.scale.setScalar(esc);
  o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  if (OPCOES_MUNDO.lotes && !parado) fundirAnimado(o); // V6: cata-vento, lago, barco… seguem mexendo
  o.userData.mantemSombra = true;
  g.add(o);
  if (animado && o.userData.update) animado.push((t) => updateScenery(o, t));
  return o;
}

function morrosLonge(g, rnd, cores = ['#8cc47a', '#7db86b', '#9ccc87'], raio = 260, n = 9) {
  const geo = new THREE.SphereGeometry(1, 14, 8);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd() * 0.4; const r = raio * (0.9 + rnd() * 0.3);
    const m = new THREE.Mesh(geo, mat(cores[i % cores.length], { fog: true }));
    m.scale.set(60 + rnd() * 60, 22 + rnd() * 26, 50 + rnd() * 50);
    m.position.set(Math.cos(a) * r, -6, Math.sin(a) * r);
    g.add(m);
  }
}

// ======================================================================
export const MUNDOS = {
  // ---------------- CIDADE ----------------
  cidade(g, ctx) {
    if (ctx.v7 && V7_URBANO.cidade) return V7_URBANO.cidade(g, ctx); // V7.2: malha de ruas até a névoa
    const rnd = semente(301);
    const L = new Lote();
    const XMAX = 120;
    // praça clara na frente, calçadas, meio-fio, rua e faixas
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(2 * XMAX, 14), mat('#d9d4c7'));
    piso.rotation.x = -Math.PI / 2; piso.position.set(0, 0.02, 5); piso.receiveShadow = true; g.add(piso);
    L.caixa('#c9c4b8', 2 * XMAX, 0.15, 2.8, 0, 0, -3.2); // calçada de cá
    L.caixa('#c9c4b8', 2 * XMAX, 0.15, 3.0, 0, 0, -12.9); // calçada de lá
    L.caixa('#9e9e9e', 2 * XMAX, 0.17, 0.2, 0, 0, -4.6); L.caixa('#9e9e9e', 2 * XMAX, 0.17, 0.2, 0, 0, -11.4);
    const rua = new THREE.Mesh(new THREE.PlaneGeometry(2 * XMAX, 6.8), mat('#3b3e44', { roughness: 1 }));
    rua.rotation.x = -Math.PI / 2; rua.position.set(0, 0.012, -8); rua.receiveShadow = true; g.add(rua);
    for (let x = -XMAX; x < XMAX; x += 6) if (Math.abs(x - 6.5) > 3) L.caixa('#ffd54f', 3, 0.01, 0.15, x, 0.015, -8);
    for (let i = 0; i < 8; i++) L.caixa('#f5f5f5', 2.4, 0.012, 0.5, 6.5, 0.015, -5.2 - i * 0.82); // faixa de pedestres
    L.caixa('#f5f5f5', 0.3, 0.012, 3.2, 3.6, 0.015, -6.3); L.caixa('#f5f5f5', 0.3, 0.012, 3.2, 9.4, 0.015, -9.7); // linhas de parada
    // canteiros da praça e da calçada
    for (const sx of [-1, 1]) { L.caixa('#9e8f7a', 3.2, 0.45, 1.6, sx * 8.5, 0, 1.5); L.caixa('#6d4c2f', 3, 0.05, 1.4, sx * 8.5, 0.45, 1.5); }
    // prédios do outro lado da rua (frente para a rua)
    const cores = ['#e8d9bd', '#cfd8e3', '#f0c9b0', '#c9dfc4', '#d9c6e0', '#f2e2a6', '#b9c9d6', '#e6b8b0', '#d7ccc8'];
    const toldos = ['#d9473a', '#3d6fb6', '#2e7d32', '#f9a825', '#8e24aa'];
    let x = -XMAX;
    let i = 0;
    while (x < XMAX) {
      const w = 9 + rnd() * 8; const d = 10 + rnd() * 6; const h = 8 + rnd() * 22 + (Math.abs(x) > 30 ? 10 : 0);
      predio(g, L, { x: x + w / 2, z: -14.6 - d / 2, w: w - 0.4, d, h, cor: cores[i % cores.length], loja: rnd() < 0.6 ? toldos[i % toldos.length] : null });
      x += w; i++;
    }
    // segunda fileira mais alta (profundidade)
    x = -XMAX;
    while (x < XMAX) { const w = 14 + rnd() * 10; const h = 30 + rnd() * 45; predio(g, L, { x: x + w / 2, z: -42 - rnd() * 10, w: w - 2, d: 14, h, cor: cores[(i += 3) % cores.length] }); x += w + 4; }
    // lado de cá (atrás da câmera, só nas laterais) para não ficar vazio quando a câmera gira
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) { const w = 12; predio(g, L, { x: sx * (16 + k * w + w / 2), z: 18, w: w - 0.5, d: 10, h: 10 + rnd() * 16, cor: cores[(k + 2) % cores.length], giro: Math.PI, loja: k % 2 ? toldos[k % 5] : null }); }
    // árvores urbanas em canteiros, postes, bancos, lixeiras, hidrante, ponto de ônibus, placas
    const arvores = [];
    for (let ax = -XMAX + 4; ax < XMAX; ax += 9) {
      if (Math.abs(ax - 6.5) > 4 && Math.abs(ax + 14) > 4) { arvores.push([ax, -12.2]); L.caixa('#6d4c2f', 1.3, 0.16, 1.3, ax, 0.01, -12.2); }
      if (Math.abs(ax) > 9 && Math.abs(ax - 6.5) > 4) { arvores.push([ax + 4.5, -3.0]); L.caixa('#6d4c2f', 1.3, 0.16, 1.3, ax + 4.5, 0.01, -3.0); }
    }
    plantar(g, ctx, { especies: GRUPOS.urbanas, pontos: arvores.map(([px, pz]) => [px, pz, 0.62 + rnd() * 0.2, rnd() * TAU]), semente: 11 });
    for (let px = -XMAX + 8; px < XMAX; px += 18) { poste(L, g, px, -11.8, Math.PI); if (Math.abs(px) > 10) poste(L, g, px + 9, -4.2, 0); }
    const bancos = [];
    for (const [bx, bz, gi] of [[-5.5, 7.5, Math.PI], [5.5, 7.5, Math.PI], [-12, -13.6, 0], [18, -13.6, 0], [-30, -3.6, Math.PI], [26, -3.6, Math.PI]]) { obj(g, 'banco', {}, bx, bz, gi, 0.15 * (bz < 0 ? 1 : 0)); bancos.push({ x: bx, z: bz + (gi === 0 ? 0.25 : -0.25), giro: gi, altura: 0.45 + (bz < 0 ? 0.15 : 0) }); }
    for (const [lx, lz] of [[-9.8, -13.8], [12, -13.8], [-3.5, -4.2], [14, -4.2]]) obj(g, 'lixeira', {}, lx, lz, 0, 0.15);
    obj(g, 'hidrante', {}, 2.5, -13.9, 0, 0.15);
    obj(g, 'ponto_onibus', {}, -14, -13.3, 0, 0.15);
    obj(g, 'caixa_correio', {}, 21, -13.9, 0, 0.15);
    obj(g, 'placa_pare', {}, -26, -4.1, 0, 0.15);
    const sem = { ciclo: 16, verde: 8.5, amarelo: 1.5 };
    semaforo(g, L, 9.6, -4.2, -Math.PI / 2, ctx, true, sem);
    semaforo(g, L, 3.4, -11.8, Math.PI / 2, ctx, true, sem);
    semaforo(g, L, 4.9, -4.1, Math.PI, ctx, false, sem);
    semaforo(g, L, 8.1, -11.9, 0, ctx, false, sem);
    L.malha(g);
    // skyline bem longe
    const rL = semente(302);
    for (let k = 0; k < 26; k++) { const a = Math.PI + (k / 25) * Math.PI; const r = 170 + rL() * 60; predio(g, new Lote(), { x: Math.cos(a) * r, z: Math.sin(a) * r * 0.9 - 20, w: 18, d: 18, h: 40 + rL() * 70, cor: cores[k % cores.length], giro: -a - Math.PI / 2 }); }
    ctx.noiteFator = (k) => { for (const m of matsPredio.values()) m.emissiveIntensity = k * 1.3; matLampada.emissiveIntensity = 0.15 + k * 2.5; };
    ctx.chao = 'concreto';
    ctx.rotas = {
      tipo: 'cidade', semaforo: sem,
      calcadas: [{ pts: [[-XMAX, -3.2], [XMAX, -3.2]], larg: 2.2 }, { pts: [[-XMAX, -12.9], [XMAX, -12.9]], larg: 2.4 }],
      pedestres: 26,
      faixas: [{ pts: [[-XMAX - 10, -6.3], [XMAX + 10, -6.3]], parada: XMAX + 10 + 3.4, n: 6 }, { pts: [[XMAX + 10, -9.7], [-XMAX - 10, -9.7]], parada: XMAX + 10 - 9.6, n: 6 }],
      travessias: [{ a: [6.5, -4.0], b: [6.5, -12.0], larg: 2.4 }],
      bancos, conversas: [{ x: -7, z: -12.7 }, { x: 15.5, z: -12.6 }, { x: -24, z: -3.3 }],
      aves: 6, centroAves: [0, -30], raioAves: 26, alturaAves: 24, corAves: '#6d7b8a',
      flores: [{ x: -8.5, z: 1.5, r: 1.2 }, { x: 8.5, z: 1.5, r: 1.2 }], borboletas: 3,
    };
  },

  // ---------------- FAZENDA / CAMPO ----------------
  fazenda(g, ctx) {
    const rnd = semente(401);
    const L = new Lote();
    const estrada = suavizar([[-130, -9], [-60, -11], [-20, -10], [10, -12], [45, -9], [130, -13]], 6);
    const e = new THREE.Mesh(fita(estrada, 4.2, 0.02), mat('#b9905e', { roughness: 1 })); e.receiveShadow = true; g.add(e);
    const trilho = new THREE.Mesh(fita(estrada, 1.4, 0.03), mat('#a47a4b', { roughness: 1 })); g.add(trilho);
    // cercas do pasto
    const pasto = { x0: -46, z0: -42, x1: -14, z1: -17 };
    const ladoCerca = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2.5); for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n; const z = az + ((bz - az) * k) / n; L.caixa('#8d6e4a', 0.14, 1.2, 0.14, x, 0, z); } const gi = Math.atan2(bx - ax, bz - az) + Math.PI / 2; const l = Math.hypot(bx - ax, bz - az); for (const y of [0.45, 0.9]) L.add(new THREE.BoxGeometry(l, 0.09, 0.05), '#a9825a', (ax + bx) / 2, y, (az + bz) / 2, gi); };
    ladoCerca(pasto.x0, pasto.z0, pasto.x1, pasto.z0); ladoCerca(pasto.x1, pasto.z0, pasto.x1, pasto.z1); ladoCerca(pasto.x0, pasto.z1, pasto.x1 - 4, pasto.z1); ladoCerca(pasto.x0, pasto.z0, pasto.x0, pasto.z1);
    // celeiro, silo, casa da fazenda, galinheiro, cata-vento
    obj(g, 'celeiro', {}, -58, -30, 0.5);
    L.cil('#cfd8dc', 3, 14, -68, 0, -22, 14); L.add(new THREE.SphereGeometry(3, 14, 7, 0, TAU, 0, Math.PI / 2), '#b0bec5', -68, 14, -22);
    obj(g, 'casa_rural', {}, 18, -28, -0.2);
    L.caixa('#a1887f', 3, 1.6, 2.2, 8, 0, -21); L.add(new THREE.ConeGeometry(2.4, 1.2, 4), '#8d3b2c', 8, 2.2, -21, Math.PI / 4);
    const cata = obj(g, 'cata_vento', {}, 34, -20, -0.4, 0, 1, ctx.animar);
    // plantações
    for (const [px, pz, tipo] of [[40, -34, 'milho'], [48, -27, 'trigo'], [32, -40, 'soja'], [56, -38, 'milho']]) obj(g, 'plantacao', { tipo, linhas: 6, porLinha: 12 }, px, pz, 0.1);
    // perto da ação (aparece no quadro vertical): fardos de feno, cerca baixa, espantalho, galinhas
    for (const [fx, fz, gi] of [[-4.2, -4.6, 0.3], [-5.4, -3.8, 1.2], [5.2, -5.2, -0.2]]) L.add(new THREE.CylinderGeometry(0.6, 0.6, 1.1, 12).rotateZ(Math.PI / 2), '#e6c35c', fx, 0.6, fz, gi);
    ladoCerca(-10, -14.6, 10, -14.6); ladoCerca(-10, -20.5, 10, -20.5); ladoCerca(-10, -20.5, -10, -14.6); ladoCerca(10, -20.5, 10, -14.6);
    obj(g, 'espantalho', {}, 4.6, -6.8, -0.3);
    obj(g, 'carrinho_mao', {}, -2.6, -5.4, 0.8);
    // lago com patos
    obj(g, 'lago', { raio: 4.5 }, -24, 6, 0, 0, 1, ctx.animar);
    // árvores variadas e chão
    const evitar = [{ x: 0, z: 0, r: 9 }, { x0: -48, z0: -44, x1: -12, z1: -15 }, { x0: -75, z0: -40, x1: -45, z1: -14 }, { x0: 8, z0: -36, x1: 62, z1: -16 }, { x: -24, z: 6, r: 6 }, { x0: -9, z0: 0, x1: 9, z1: 40 }];
    for (const p of estrada) if ((p[0] | 0) % 3 === 0) evitar.push({ x: p[0], z: p[1], r: 3.5 });
    plantar(g, ctx, { especies: GRUPOS.rural, n: Math.round(55 * (ctx.vegetacao ?? 1)), area: [-110, -90, 110, 30], evitar, semente: 21, distMin: 5 });
    plantar(g, ctx, { especies: ['arbusto', 'arbusto_florido', 'flores', 'capim', 'flores'], n: Math.round(90 * (ctx.vegetacao ?? 1)), area: [-40, -16, 40, 18], evitar: [{ x: 0, z: 0, r: 3.5 }, { x: -24, z: 6, r: 5 }], semente: 22, distMin: 1.6, escala: [0.8, 1.3] });
    morrosLonge(g, rnd);
    L.malha(g);
    ctx.chao = 'grama';
    ctx.rotas = {
      tipo: 'rural',
      faixas: [{ pts: estrada.map(([x, z]) => [x, z + 0.6]), tipos: ['trator'], n: 1 }],
      pastos: [{ ...pasto, animais: ['vaca', 'cavalo', 'ovelha', 'vaca'], n: 7 }, { x0: -9, z0: -19.8, x1: 9, z1: -15.4, animais: ['vaca', 'ovelha', 'cavalo'], n: 4 }, { x0: 2, z0: -5.5, x1: 7, z1: -3, animais: ['galinha'], n: 3 }, { x0: -70, z0: -40, x1: -50, z1: -18, animais: ['porco', 'galinha'], n: 4 }, { x0: 4, z0: -19, x1: 14, z1: -15, animais: ['galinha', 'galinha', 'pato'], n: 5 }, { x0: -29, z0: 2, x1: -19, z1: 11, animais: ['pato'], n: 2 }],
      aves: 9, centroAves: [0, -40], raioAves: 34, alturaAves: 20,
      flores: [{ x: 4, z: 3, r: 1.5 }, { x: -5, z: 2, r: 1.5 }, { x: 7, z: -4, r: 2 }, { x: -9, z: -3, r: 2 }], borboletas: 10,
      calcadas: [{ pts: estrada.map(([x, z]) => [x, z - 1.2]), larg: 1 }], pedestres: 2,
    };
  },

  // ---------------- FLORESTA (e selva) ----------------
  floresta(g, ctx, { tropical = false } = {}) {
    const rnd = semente(tropical ? 521 : 501);
    const trilha = suavizar([[-90, -4], [-40, -6], [-12, -3], [0, -5.5], [18, -4], [60, -9], [100, -6]], 6);
    g.add(new THREE.Mesh(fita(trilha, 2, 0.02), mat('#9c7a4f', { roughness: 1 })));
    const evitar = [{ x: 0, z: 1, r: 8.5 }, { x0: -8, z0: 4, x1: 8, z1: 50 }];
    for (const p of trilha) evitar.push({ x: p[0], z: p[1], r: 2.2 });
    const especies = tropical ? [...GRUPOS.tropical, 'mangueira', 'bambu', 'palmeira'] : GRUPOS.floresta;
    const veg = ctx.vegetacao ?? 1;
    plantar(g, ctx, { especies, n: Math.round(150 * veg), area: [-85, -85, 85, 40], evitar, semente: tropical ? 61 : 31, distMin: 3.2, escala: [0.9, 1.4] });
    plantar(g, ctx, { especies: tropical ? ['samambaia', 'arbusto', 'samambaia', 'flores', 'capim'] : ['samambaia', 'arbusto', 'cogumelos', 'tronco_caido', 'pedra', 'flores', 'capim'], n: Math.round(170 * veg), area: [-45, -45, 45, 25], evitar: [{ x: 0, z: 1, r: 3.2 }, ...trilha.filter((_, k) => k % 2 === 0).map((p) => ({ x: p[0], z: p[1], r: 1.3 }))], semente: tropical ? 62 : 32, distMin: 1.3 });
    obj(g, 'rio', { comprimento: 60, largura: 3.2 }, 22, -16, 1.2, 0, 1, ctx.animar);
    morrosLonge(g, rnd, tropical ? ['#3f8f3f', '#4c9a43', '#367f36'] : ['#5f9b55', '#6aa85f', '#4f8a49'], 220);
    ctx.chao = 'grama';
    ctx.rotas = {
      tipo: 'floresta',
      pastos: tropical ? [{ x0: -25, z0: -30, x1: 25, z1: -12, animais: ['macaco', 'sapo', 'tartaruga'], n: 4 }] : [{ x0: -28, z0: -32, x1: 28, z1: -12, animais: ['veado', 'coelho', 'raposa', 'esquilo'], n: 5 }],
      aves: 7, centroAves: [0, -30], raioAves: 22, alturaAves: 22, corAves: tropical ? '#e53935' : '#5d4037',
      flores: [{ x: 4, z: -2, r: 1.5 }, { x: -5, z: -1, r: 1.5 }, { x: 2, z: 5, r: 1.5 }], borboletas: 9,
      calcadas: [{ pts: trilha, larg: 1.2 }], pedestres: 2,
    };
  },
  selva(g, ctx) { MUNDOS.floresta(g, ctx, { tropical: true }); },

  // ---------------- PARQUE ----------------
  parque(g, ctx) {
    const rnd = semente(601);
    const L = new Lote();
    const C = [0, -15];
    const laco = circulo(C[0], C[1], 10, 48);
    g.add(new THREE.Mesh(fita([...laco, laco[0]], 2.6, 0.02), mat('#d7c9a7', { roughness: 1 })));
    g.add(new THREE.Mesh(fita([[0, 4], [0, -5]], 2.4, 0.021), mat('#d7c9a7', { roughness: 1 })));
    // fonte no centro
    L.cil('#b0bec5', 3, 0.6, C[0], 0, C[1], 20); L.cil('#4fc3f7', 2.7, 0.62, C[0], 0, C[1], 20); L.cil('#90a4ae', 0.35, 1.6, C[0], 0, C[1], 8); L.cil('#b0bec5', 1.1, 0.25, C[0], 1.6, C[1], 14);
    const agua = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.8, 10, 1, true), new THREE.MeshStandardMaterial({ color: '#b3e5fc', transparent: true, opacity: 0.6, roughness: 0.1, depthWrite: false }));
    agua.position.set(C[0], 2.7, C[1]); agua.rotation.x = Math.PI; g.add(agua);
    ctx.animar.push((t) => { const k = 1 + 0.08 * Math.sin(t * 6); agua.scale.set(k, 1 + 0.12 * Math.sin(t * 4.3), k); });
    // canteiros de flores
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; L.cil('#6d4c2f', 1.1, 0.25, C[0] + Math.cos(a) * 5.6, 0, C[1] + Math.sin(a) * 5.6, 10); }
    plantar(g, ctx, { especies: ['flores', 'arbusto_florido', 'flores'], pontos: Array.from({ length: 18 }, (_, k) => { const a = (Math.floor(k / 3) / 6) * TAU; return [C[0] + Math.cos(a) * 5.6 + (rnd() - 0.5) * 1.2, C[1] + Math.sin(a) * 5.6 + (rnd() - 0.5) * 1.2, 0.9]; }), semente: 41 });
    // parquinho
    obj(g, 'balanco', {}, -17, -9, 0.4); obj(g, 'escorregador', {}, -20, -15, 0.9); L.caixa('#e6d3a1', 9, 0.03, 10, -18.5, 0, -12);
    // bancos em volta do laço
    const bancos = [];
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.2; const bx = C[0] + Math.cos(a) * 12.4; const bz = C[1] + Math.sin(a) * 12.4; if (bz > -4) continue; const gi = Math.atan2(C[0] - bx, C[1] - bz); obj(g, 'banco', {}, bx, bz, gi); bancos.push({ x: bx + Math.sin(gi) * 0.25, z: bz + Math.cos(gi) * 0.25, giro: gi, altura: 0.45 }); }
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; poste(L, g, C[0] + Math.cos(a) * 11.6, C[1] + Math.sin(a) * 11.6, a + Math.PI / 2, 4.2); }
    const evitar = [{ x: 0, z: 0, r: 7 }, { x: C[0], z: C[1], r: 13.5 }, { x0: -24, z0: -18, x1: -13, z1: -6 }, { x0: -8, z0: 4, x1: 8, z1: 50 }];
    plantar(g, ctx, { especies: [...GRUPOS.urbanas, 'carvalho', 'mangueira', 'palmeira'], n: Math.round(46 * (ctx.vegetacao ?? 1)), area: [-60, -65, 60, 25], evitar, semente: 42, distMin: 5 });
    plantar(g, ctx, { especies: ['arbusto', 'arbusto_florido', 'capim'], n: 40, area: [-40, -45, 40, 15], evitar, semente: 43, distMin: 2 });
    obj(g, 'lixeira', {}, 2.2, -3.2, 0); obj(g, 'lixeira', {}, -2.4, -27, 0);
    // prédios ao longe (parque urbano)
    const cores = ['#e8d9bd', '#cfd8e3', '#f0c9b0', '#c9dfc4', '#d9c6e0'];
    for (let k = 0; k < 14; k++) predio(g, L, { x: -90 + k * 14, z: -80 - rnd() * 10, w: 12, d: 12, h: 18 + rnd() * 30, cor: cores[k % 5] });
    L.malha(g);
    ctx.noiteFator = (k) => { for (const m of matsPredio.values()) m.emissiveIntensity = k * 1.3; matLampada.emissiveIntensity = 0.15 + k * 2.5; };
    ctx.chao = 'grama';
    ctx.rotas = {
      tipo: 'parque',
      lacos: [{ pts: laco, centro: C }], caminhantes: 12, bancos,
      postos: [{ x: -16, z: -11, acao: 'play', idade: 'crianca' }, { x: -19, z: -13, acao: 'play', idade: 'crianca', giro: 1 }, { x: -15.5, z: -14, acao: 'jump', idade: 'crianca', giro: -0.6 }],
      conversas: [{ x: 9, z: -26 }, { x: -10, z: -27 }],
      aves: 7, centroAves: [0, -20], raioAves: 18, alturaAves: 14, corAves: '#78909c',
      flores: [{ x: C[0] + 5.6, z: C[1], r: 2 }, { x: C[0] - 5.6, z: C[1], r: 2 }, { x: C[0], z: C[1] - 5.6, r: 2 }], borboletas: 10,
    };
  },

  // ---------------- PRAIA ----------------
  litoral(g, ctx) {
    const rnd = semente(701);
    const L = new Lote();
    const mar = new THREE.Mesh(new THREE.PlaneGeometry(700, 400, 60, 30), new THREE.MeshStandardMaterial({ color: '#3fa5e0', roughness: 0.25, metalness: 0.1, flatShading: true }));
    mar.rotation.x = -Math.PI / 2; mar.position.set(0, -0.05, -212); g.add(mar);
    const p = mar.geometry.attributes.position; const base = Float32Array.from(p.array);
    ctx.animar.push((t) => { for (let i = 0; i < p.count; i++) { const x = base[i * 3]; const y = base[i * 3 + 1]; p.setZ(i, Math.sin(x * 0.08 + t * 1.2) * 0.25 + Math.sin(y * 0.11 + t * 0.9) * 0.2); } p.needsUpdate = true; mar.geometry.computeVertexNormals(); });
    const espuma = new THREE.Mesh(new THREE.PlaneGeometry(700, 1.6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
    espuma.rotation.x = -Math.PI / 2; espuma.position.set(0, 0.04, -12.4); g.add(espuma);
    ctx.animar.push((t) => { espuma.position.z = -12.4 + Math.sin(t * 0.9) * 0.8; espuma.material.opacity = 0.45 + 0.35 * Math.sin(t * 0.9 + 1); });
    const molhada = new THREE.Mesh(new THREE.PlaneGeometry(700, 4), mat('#cdb784', { roughness: 0.6 })); molhada.rotation.x = -Math.PI / 2; molhada.position.set(0, 0.015, -10.5); g.add(molhada);
    // guarda-sóis e cangas
    const cores = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#fb8c00', '#8e24aa'];
    const perto = [[-3.8, -4.5], [4.2, -5.5], [-2.2, -8.0], [7.5, -3], [-7, -2.5]];
    for (const [ux, uz] of [...perto, ...espalhar(rnd, 16, [-40, -8, 40, 4], { evitar: [{ x: 0, z: 0, r: 6 }, { x0: -6, z0: 2, x1: 6, z1: 30 }, ...perto.map(([x, z]) => ({ x, z, r: 3 }))], distMin: 5 })]) {
      const c = cores[Math.floor(rnd() * cores.length)];
      L.cil('#eeeeee', 0.04, 2.3, ux, 0, uz, 5); L.add(new THREE.ConeGeometry(1.4, 0.6, 10), c, ux, 2.3, uz); L.caixa(cores[Math.floor(rnd() * 6)], 0.9, 0.02, 1.8, ux + 1.2, 0, uz + 0.4, rnd());
    }
    // quiosque
    L.caixa('#a1887f', 4, 2.6, 3, -26, 0, 6); L.add(new THREE.ConeGeometry(3.6, 1.6, 4), '#d7b56d', -26, 3.4, 6, Math.PI / 4);
    // coqueiros ao fundo e nas laterais
    plantar(g, ctx, { especies: ['palmeira', 'palmeira', 'palmeira'], n: 26, area: [-70, -6, 70, 30], evitar: [{ x: 0, z: 0, r: 8 }, { x0: -9, z0: 0, x1: 9, z1: 50 }], semente: 51, distMin: 5, escala: [0.9, 1.3] });
    plantar(g, ctx, { especies: ['capim', 'arbusto'], n: 30, area: [-60, 6, 60, 30], evitar: [{ x0: -9, z0: 0, x1: 9, z1: 50 }], semente: 52, distMin: 2 });
    for (const [bx, bz] of [[-60, -60], [45, -80], [10, -120]]) obj(g, 'barco', { cor: cores[Math.floor(rnd() * 6)] }, bx, bz, rnd() * TAU, 0, 1.5, ctx.animar);
    const ilha = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), mat('#6fb64a')); ilha.scale.set(60, 20, 40); ilha.position.set(-180, -6, -260); g.add(ilha);
    L.malha(g);
    ctx.chao = 'areia';
    ctx.rotas = {
      tipo: 'praia',
      calcadas: [{ pts: [[-120, -10.2], [120, -10.2]], larg: 2.4 }, { pts: [[-120, 8], [120, 8]], larg: 1.6 }], pedestres: 16,
      conversas: [{ x: 14, z: -4 }, { x: -16, z: -2 }, { x: 5.8, z: -7.5 }],
      bancos: [{ x: -3.2, z: -3.6, giro: 0.3, altura: 0.25 }, { x: 4.6, z: -4.6, giro: -0.4, altura: 0.25 }],
      postos: [{ x: -6.5, z: -9.6, giro: 0.8, acao: 'play', idade: 'crianca' }, { x: -5.6, z: -9.9, giro: -1.2, acao: 'jump', idade: 'crianca' }],
      aves: 8, centroAves: [0, -40], raioAves: 26, alturaAves: 12, corAves: '#eceff1',
    };
  },

  // ---------------- OBRA ----------------
  obra(g, ctx) {
    const rnd = semente(801);
    const L = new Lote();
    const terra = new THREE.Mesh(new THREE.CircleGeometry(48, 40), mat('#a67c52', { roughness: 1 })); terra.rotation.x = -Math.PI / 2; terra.position.y = 0.015; terra.receiveShadow = true; g.add(terra);
    const est = obj(g, 'predio_estrutura', { floors: 7, progress: 0.75 }, -6, -22, 0);
    obj(g, 'andaime', { andares: 4, largura: 8 }, -6, -16, 0);
    const guin = obj(g, 'guindaste', { height: 24, jib: 18 }, 14, -30, 0);
    if (guin) ctx.animar.push((t) => setProgress(guin, ((t * 0.02) % 1)));
    obj(g, 'escavadeira', { fase: 0 }, -20, -4, 0.8, 0, 1, ctx.animar);
    obj(g, 'monte', { material: 'terra', raio: 2.2 }, -25, -6, 0);
    const bet = obj(g, 'betoneira', {}, 16, -8, -1.2, 0, 1, ctx.animar);
    for (const [px, pz] of [[6, -10], [8, -12], [-14, -12]]) obj(g, 'pilha_tijolos', {}, px, pz, rnd());
    for (const [px, pz] of [[3, -12], [3.8, -12.5]]) obj(g, 'saco_cimento', {}, px, pz, rnd());
    obj(g, 'carrinho_mao', {}, 5, -6, 0.6);
    for (let k = 0; k < 12; k++) { const a = Math.PI + (k / 11) * Math.PI; obj(g, 'cone', {}, Math.cos(a) * 32, Math.sin(a) * 26 - 4, 0); }
    // tapume com faixa
    for (let x = -46; x < 46; x += 4) L.caixa(Math.floor(x / 4) % 2 ? '#eceff1' : '#cfd8dc', 3.9, 2.2, 0.08, x + 2, 0, -46);
    L.caixa('#ffb300', 92, 0.25, 0.1, 0, 1.6, -45.9);
    obj(g, 'tubo', { comprimento: 6, raio: 0.3, cor: '#ff7043' }, 10, -2, 1.57, 0.3);
    plantar(g, ctx, { especies: GRUPOS.urbanas, n: 16, area: [-80, -80, 80, 20], evitar: [{ x: 0, z: -10, r: 50 }], semente: 71, distMin: 6 });
    const cores = ['#e8d9bd', '#cfd8e3', '#f0c9b0', '#c9dfc4'];
    for (let k = 0; k < 10; k++) predio(g, L, { x: -80 + k * 18, z: -70, w: 15, d: 14, h: 15 + rnd() * 25, cor: cores[k % 4] });
    L.malha(g);
    ctx.noiteFator = (k) => { for (const m of matsPredio.values()) m.emissiveIntensity = k * 1.3; };
    ctx.chao = 'terra';
    ctx.rotas = {
      tipo: 'obra',
      postos: [
        { x: -3, z: -15.6, acao: 'hammer', perfil: 'construtor', giro: Math.PI, item: 'hammer' }, { x: -10, z: -15.4, acao: 'drill', perfil: 'servente', giro: Math.PI },
        { x: -17, z: -7, acao: 'dig', perfil: 'servente', giro: 2.4, item: 'shovel' }, { x: 9, z: -11, acao: 'saw', perfil: 'construtor', giro: -0.6 },
        { x: 12, z: -14, acao: 'read_clipboard', perfil: 'engenheira', giro: 0.3 },
      ],
      corredores: [{ pts: [[6.5, -10.5], [-4, -14.5]], perfil: 'servente', clip: 'carry', n: 1 }],
      aves: 4, centroAves: [0, -30], raioAves: 25, alturaAves: 28,
    };
    if (bet) ctx.animar.push(() => {});
    if (est) est.userData.mantemSombra = true;
  },

  // ---------------- ESPAÇO PROFUNDO ----------------
  espaco(g, ctx) {
    const rnd = semente(901);
    // estrelas em 3 profundidades, por toda a esfera, com cores e tamanhos diferentes
    const camadas = [[2600, 820, 1.4], [1400, 620, 2.2], [500, 420, 3.2]];
    const coresE = ['#ffffff', '#cfe3ff', '#fff2cc', '#ffd6c2', '#d6e4ff'];
    for (const [n, r, tam] of camadas) {
      const pos = new Float32Array(n * 3); const cor = new Float32Array(n * 3); const C = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const u = rnd() * 2 - 1; const a = rnd() * TAU; const s = Math.sqrt(1 - u * u);
        pos.set([s * Math.cos(a) * r, u * r, s * Math.sin(a) * r], i * 3);
        C.set(coresE[Math.floor(rnd() * coresE.length)]).multiplyScalar(0.6 + rnd() * 0.4);
        cor.set([C.r, C.g, C.b], i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(cor, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: tam, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
      pts.frustumCulled = false; pts.userData.segueCamera = true; g.add(pts);
    }
    // nebulosas e galáxias (texturas de canvas)
    const canvas = (desenho) => { const c = document.createElement('canvas'); c.width = c.height = 256; desenho(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const nuvem = canvas((x) => { for (let i = 0; i < 40; i++) { const px = 128 + (rnd() - 0.5) * 140; const py = 128 + (rnd() - 0.5) * 100; const rr = 30 + rnd() * 60; const gr = x.createRadialGradient(px, py, 0, px, py, rr); gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256); } });
    const galaxia = canvas((x) => {
      const gr = x.createRadialGradient(128, 128, 0, 128, 128, 30); gr.addColorStop(0, 'rgba(255,245,220,1)'); gr.addColorStop(1, 'rgba(255,245,220,0)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1600; i++) { const braco = i % 2; const t = rnd() * 3.2; const a = t * 1.9 + braco * Math.PI + (rnd() - 0.5) * 0.5; const rr = 8 + t * 34 + (rnd() - 0.5) * 10; x.fillStyle = `rgba(${200 + rnd() * 55},${200 + rnd() * 55},255,${0.5 - t * 0.12})`; x.fillRect(128 + Math.cos(a) * rr, 128 + Math.sin(a) * rr * 0.55, 1.6, 1.6); }
    });
    const sprite = (tex, cor, x, y, z, k, op = 1, rot = 0) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: cor, transparent: true, opacity: op, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, rotation: rot })); s.scale.set(k, k, 1); s.position.set(x, y, z); s.userData.segueCamera = true; g.add(s); return s; };
    for (const [cor, x, y, z, k] of [['#7e57c2', -380, 80, -420, 520], ['#1e88e5', 420, -120, -380, 560], ['#ec407a', 160, 300, 460, 480], ['#26c6da', -460, -60, 300, 460], ['#ff7043', 60, -360, -300, 420]]) sprite(nuvem, cor, x, y, z, k, 0.55, rnd() * 3);
    for (const [x, y, z, k] of [[-300, 220, -360, 120], [380, 120, 260, 90], [100, -200, 420, 80]]) sprite(galaxia, '#ffffff', x, y, z, k, 0.9, rnd() * 3);
    // planetas distantes
    const planetaLonge = (cor, r, x, y, z, anel = null) => {
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 4), new THREE.MeshStandardMaterial({ color: cor, roughness: 0.9, flatShading: false, fog: false }));
      p.position.set(x, y, z); g.add(p);
      if (anel) { const a = new THREE.Mesh(new THREE.RingGeometry(r * 1.4, r * 2.1, 48), new THREE.MeshStandardMaterial({ color: anel, side: THREE.DoubleSide, transparent: true, opacity: 0.75, fog: false })); a.rotation.x = 1.25; a.position.copy(p.position); g.add(a); }
      ctx.animar.push((t) => { p.rotation.y = t * 0.05; });
    };
    planetaLonge('#d8a46a', 26, -150, 60, -240, '#e8d3a8');
    planetaLonge('#c1502e', 9, 120, -20, -200);
    planetaLonge('#6fa8dc', 14, 200, 90, 120);
    // cinturão de asteroides (instanciado) girando devagar
    const nA = 180; const ast = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#8d8174', roughness: 1, flatShading: true }), nA);
    const dados = Array.from({ length: nA }, () => ({ a: rnd() * TAU, r: 70 + rnd() * 25, y: (rnd() - 0.5) * 8, k: 0.4 + rnd() * 2.2, rot: rnd() * TAU, w: (rnd() - 0.5) * 0.6 }));
    const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const E = new THREE.Euler(); const V = new THREE.Vector3(); const S = new THREE.Vector3();
    g.add(ast);
    ctx.animar.push((t) => { dados.forEach((d, i) => { const a = d.a + t * 0.008; Q.setFromEuler(E.set(d.rot + t * d.w, d.rot * 2 + t * d.w, 0)); M.compose(V.set(Math.cos(a) * d.r, d.y - 15, Math.sin(a) * d.r - 30), Q, S.set(d.k, d.k * 0.8, d.k)); ast.setMatrixAt(i, M); }); ast.instanceMatrix.needsUpdate = true; });
    // cometa com cauda
    const cometa = new THREE.Group();
    cometa.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), new THREE.MeshStandardMaterial({ color: '#e0f7fa', emissive: '#b2ebf2', emissiveIntensity: 0.8 })));
    const cauda = new THREE.Mesh(new THREE.ConeGeometry(3, 28, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#80deea', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    cauda.rotation.z = Math.PI / 2; cauda.position.x = 14; cometa.add(cauda);
    g.add(cometa);
    ctx.animar.push((t) => { const k = ((t * 0.02) % 1); cometa.position.set(-200 + k * 400, 120 - k * 60, -260); cometa.rotation.z = -0.15; });
    // satélites e estação espacial
    obj(g, 'satelite', { tamanho: 4, altura: 18 }, 30, -40, 0.5, 0, 1, ctx.animar);
    obj(g, 'estacao_espacial', {}, -34, -55, 0.3, 26, 1, ctx.animar);
    // poeira espacial perto da câmera (parallax)
    const nP = 400; const pp = new Float32Array(nP * 3);
    for (let i = 0; i < nP; i++) pp.set([(rnd() - 0.5) * 60, (rnd() - 0.5) * 40, (rnd() - 0.5) * 60], i * 3);
    const gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    const poeira = new THREE.Points(gp, new THREE.PointsMaterial({ color: '#b0bec5', size: 0.06, transparent: true, opacity: 0.55, depthWrite: false }));
    poeira.frustumCulled = false; g.add(poeira);
    ctx.animar.push((t) => { poeira.position.set(Math.sin(t * 0.05) * 2, Math.cos(t * 0.04) * 1.5, t * 0.15 % 30); });
    ctx.ceu = 'espaco';
    ctx.rotas = { tipo: 'espaco' };
  },
};
MUNDOS.campo = MUNDOS.fazenda;
MUNDOS.praia = MUNDOS.litoral;
export const MUNDOS_NOMES = Object.keys(MUNDOS);

// V4: ferramentas de montagem reaproveitadas pelos cenários novos (engine/mundos_v4.js)
export { Lote, fita, suavizar, circulo, predio, poste, semaforo, obj, morrosLonge, mat, matsPredio, matLampada };
