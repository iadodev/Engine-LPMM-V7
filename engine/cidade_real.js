// V7.2 — CIDADE DE VERDADE (só "versao": 7; V1–V6 seguem com os cenários de antes).
//
// Uma malha de ruas contínua que vai até a névoa: quarteirões com calçada e meio-fio (rampas nas faixas de pedestre),
// avenidas de 4 faixas e ruas de 2, cruzamentos com faixa de pedestre, linha de parada e semáforos (carro e pedestre),
// placas, bueiros e tampas de poço, postes de concreto dos DOIS lados com luminária e fiação pendurada (catenária)
// de poste a poste, árvores em canteiros da calçada e prédios por todos os quarteirões (mais simples quanto mais longe).
//
//  - fundo novo "cidade_real": praça com bancos, bar de esquina (mesas na calçada, toldo, letreiro), mercado com
//    fachada e estacionamento, padaria, farmácia, quadra poliesportiva cercada, ponto de ônibus, carros parados;
//    a vida (pessoas, carros) usa as calçadas, faixas e travessias daqui (ctx.rotas). Montanhas: o anel do horizonte.
//  - cidade, centro, bairro e rua_comercial na V7 usam a mesma malha de ruas (perfis), no mesmo lugar de antes:
//    a rua principal corre em X na frente da origem e a câmera fica do lado +Z.
// A malha (ruas, lotes) é pensada para ser reaproveitada (planoCidade / quarteiroes): a favela vem depois.
//
// Desempenho: postes, luminárias, árvores e tampas são instanciados; todo o resto parado é juntado por material em
// ladrilhos de 120 m (cor por vértice), então cada ladrilho custa poucos desenhos e o que sai do quadro é cortado.
// Longe (> RAIO_DETALHE) os prédios são caixas texturizadas sem enfeite; fios, faixas pintadas e árvores param antes.

import * as THREE from 'three';
import { makeScenery, compartilhar } from '../assets/index.js';
import { placaTexto } from '../assets/scenery/texto.js';
import { plantar } from './vegetacao.js';
import { estadoSemaforo } from './vida.js';
import { semente } from './util.js';
import { V7_URBANO, matLampada, matsPredio } from './mundos.js';
import { MUNDOS_V4 } from './mundos_v4.js';

const TAU = Math.PI * 2;
const LADRILHO = 120; // m: lado do ladrilho de junção (corte por câmera)
const Y_ASFALTO = 0.01; // topo do asfalto
const Y_PINTURA = 0.02; // faixas pintadas (1 cm acima do asfalto)
const Y_CALCADA = 0.03; // topo da calçada (quem anda fica a 3 cm: não afunda)
const H_GUIA = 0.15; // meio-fio (guia) acima do chão
const R_ESQUINA = 2.2; // raio da esquina do quarteirão

// ---------------- perfis ----------------
// zAv/largAv/calcAv: avenida principal em X (centro em z, largura do asfalto, calçada); passoX/passoZ: tamanho da quadra
export const PERFIS_CIDADE = {
  real: { zAv: -13, largAv: 17, canteiro: 3, calcAv: 4, xRua: 24, passoX: 72, passoZ: 60, largRua: 8.5, calcRua: 3, avZ: -1, alturas: [7, 34], alto: 0.12, especiais: true, lotes: 'misto', chao: 'concreto', semente: 7201 },
  cidade: { zAv: -8, largAv: 7.2, calcAv: 3, xRua: 32, passoX: 70, passoZ: 58, largRua: 8, calcRua: 3, avZ: -1, alturas: [9, 40], alto: 0.18, especiais: false, praca: true, lotes: 'predios', chao: 'concreto', semente: 7202 },
  centro: { zAv: -8, largAv: 7.2, calcAv: 3, xRua: 32, passoX: 70, passoZ: 58, largRua: 9, calcRua: 3.5, avZ: -1, alturas: [24, 70], alto: 0.4, torres: true, especiais: false, praca: true, lotes: 'predios', chao: 'concreto', semente: 7203 },
  bairro: { zAv: -7.8, largAv: 6.6, calcAv: 2.6, xRua: 30, passoX: 66, passoZ: 54, largRua: 7, calcRua: 2.6, avZ: null, alturas: [3, 7], alto: 0.05, especiais: false, lotes: 'casas', chao: 'concreto', semente: 7204 },
  comercial: { zAv: -8.5, largAv: 6.6, calcAv: 3.4, xRua: 30, passoX: 64, passoZ: 56, largRua: 8, calcRua: 3, avZ: -1, alturas: [6, 18], alto: 0.05, especiais: false, lojas: true, lotes: 'predios', chao: 'concreto', semente: 7205 },
};
const EXT = 640; // ruas e quarteirões até aqui (a névoa some com tudo antes de ~520 m)
const RAIO_DETALHE = 300; // prédios com enfeite, pintura de rua e árvores
const RAIO_POSTE = 380;
const RAIO_FIO = 300;

// ---------------- malha acumulada (sem índice, normal chapada, cor por vértice, uv opcional) ----------------
const _a = new THREE.Vector3(); const _b = new THREE.Vector3(); const _n = new THREE.Vector3();
const COR = new Map();
const cor = (c) => { let x = COR.get(c); if (!x) { x = new THREE.Color(c); COR.set(c, x); } return x; };
const BRANCO_UV = [0.004, 0.004]; // texel liso (parede sem janela) da textura de fachada
export class Malha {
  constructor(uv = false) { this.p = []; this.n = []; this.c = []; this.uv = uv ? [] : null; }
  // triângulo a-b-c (anti-horário visto da frente)
  tri(a, b, c, k, ua = BRANCO_UV, ub = BRANCO_UV, uc = BRANCO_UV) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _n.crossVectors(_a, _b); const l = _n.length(); if (l < 1e-9) return; _n.multiplyScalar(1 / l);
    const C = cor(k);
    for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(_n.x, _n.y, _n.z); this.c.push(C.r, C.g, C.b); }
    if (this.uv) this.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  }
  // triângulo com a normal desejada (a ordem é corrigida sozinha)
  triN(a, b, c, k, nd) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _n.crossVectors(_a, _b);
    if (_n.x * nd[0] + _n.y * nd[1] + _n.z * nd[2] < 0) this.tri(a, c, b, k); else this.tri(a, b, c, k);
  }
  // quadrilátero; nd = normal desejada (a ordem é corrigida sozinha)
  quad(a, b, c, d, k, nd = null, uvs = null) {
    if (nd) {
      _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _n.crossVectors(_a, _b);
      if (_n.x * nd[0] + _n.y * nd[1] + _n.z * nd[2] < 0) { [b, d] = [d, b]; if (uvs) uvs = [uvs[0], uvs[3], uvs[2], uvs[1]]; }
    }
    const u = uvs || [BRANCO_UV, BRANCO_UV, BRANCO_UV, BRANCO_UV];
    this.tri(a, b, c, k, u[0], u[1], u[2]); this.tri(a, c, d, k, u[0], u[2], u[3]);
  }
  // caixa w×h×d com base em y0, centro (x,z), girada; topo opcional, sem fundo. uvFace(face, s, y) → [u,v] (fachada)
  caixa(k, x, y0, z, w, h, d, giro = 0, { topo = true, kTopo = null, uvFace = null, kLado = null } = {}) {
    const c = Math.cos(giro); const s = Math.sin(giro);
    const P = (lx, y, lz) => [x + lx * c + lz * s, y, z - lx * s + lz * c];
    const W = w / 2; const D = d / 2; const y1 = y0 + h;
    const faces = [
      [[-W, D], [W, D], [0, 1], w], [[W, D], [W, -D], [1, 0], d], [[W, -D], [-W, -D], [0, -1], w], [[-W, -D], [-W, D], [-1, 0], d],
    ];
    faces.forEach(([p0, p1, nl, L], i) => {
      const nd = [nl[0] * c + nl[1] * s, 0, -nl[0] * s + nl[1] * c];
      const a = P(p0[0], y0, p0[1]); const b = P(p1[0], y0, p1[1]); const cc = P(p1[0], y1, p1[1]); const dd = P(p0[0], y1, p0[1]);
      const uvs = uvFace ? [uvFace(i, 0, y0, L), uvFace(i, L, y0, L), uvFace(i, L, y1, L), uvFace(i, 0, y1, L)] : null;
      this.quad(a, b, cc, dd, kLado ? kLado(i) : k, nd, uvs);
    });
    if (topo) this.quad(P(-W, y1, D), P(W, y1, D), P(W, y1, -D), P(-W, y1, -D), kTopo || k, [0, 1, 0]);
  }
  // retângulo plano horizontal (x0,z0)-(x1,z1) na altura y
  chao(k, x0, z0, x1, z1, y) { this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], k, [0, 1, 0]); }
  // prisma fino entre dois pontos (fio, cano): seção triangular de raio r
  fio(a, b, r, k) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = Math.abs(_a.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const e1 = new THREE.Vector3().crossVectors(_a, u).normalize(); const e2 = new THREE.Vector3().crossVectors(_a, e1);
    const off = [0, 1, 2].map((i) => { const t = (i / 3) * TAU; return [e1.x * Math.cos(t) * r + e2.x * Math.sin(t) * r, e1.y * Math.cos(t) * r + e2.y * Math.sin(t) * r, e1.z * Math.cos(t) * r + e2.z * Math.sin(t) * r]; });
    for (let i = 0; i < 3; i++) {
      const o0 = off[i]; const o1 = off[(i + 1) % 3];
      const nd = [(o0[0] + o1[0]), (o0[1] + o1[1]), (o0[2] + o1[2])];
      this.quad([a[0] + o0[0], a[1] + o0[1], a[2] + o0[2]], [b[0] + o0[0], b[1] + o0[1], b[2] + o0[2]], [b[0] + o1[0], b[1] + o1[1], b[2] + o1[2]], [a[0] + o1[0], a[1] + o1[1], a[2] + o1[2]], k, nd);
    }
  }
  get vazia() { return this.p.length === 0; }
  geometria() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------- materiais (compartilhados) ----------------
let MATS = null;
function texFachada(noite, torre = false) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = noite ? '#000000' : '#ffffff'; g.fillRect(0, 0, 256, 256);
  let s = torre ? 91 : 17; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  // 2 × 2 módulos de 3 m (a textura repete a cada 6 m); janela 1,7 × 1,55 m com caixilho e peitoril
  for (let my = 0; my < 2; my++) for (let mx = 0; mx < 2; mx++) {
    const x0 = mx * 128; const y0 = my * 128;
    if (torre) {
      if (noite) { g.fillStyle = r() < 0.5 ? '#fff1c8' : '#000000'; g.fillRect(x0 + 4, y0 + 14, 120, 92); continue; }
      g.fillStyle = '#6f93b3'; g.fillRect(x0 + 2, y0 + 14, 124, 92);
      g.fillStyle = '#8fb3d0'; g.fillRect(x0 + 2, y0 + 14, 124, 20);
      g.fillStyle = '#e8eef2'; g.fillRect(x0 + 62, y0 + 14, 4, 92);
      continue;
    }
    if (noite) { if (r() < 0.45) { g.fillStyle = r() < 0.5 ? '#ffe2a0' : '#fff4d6'; g.fillRect(x0 + 30, y0 + 28, 68, 62); } continue; }
    g.fillStyle = '#8a8f96'; g.fillRect(x0 + 26, y0 + 24, 76, 70); // caixilho
    g.fillStyle = '#7fa7c4'; g.fillRect(x0 + 30, y0 + 28, 68, 62); // vidro
    g.fillStyle = '#a9c8de'; g.fillRect(x0 + 30, y0 + 28, 68, 14); // reflexo
    g.fillStyle = '#e9e9e9'; g.fillRect(x0 + 62, y0 + 28, 4, 62); // montante
    g.fillStyle = '#d0d0d0'; g.fillRect(x0 + 22, y0 + 94, 84, 6); // peitoril
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return compartilhar(t);
}
function materiais() {
  if (MATS) return MATS;
  const vc = (extra = {}) => compartilhar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true, ...extra }));
  MATS = {
    asfalto: vc({ roughness: 1 }),
    base: vc(), // calçada, meio-fio, pintura, enfeites (cor por vértice)
    fio: vc({ roughness: 0.6 }),
    fachada: compartilhar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: texFachada(false), emissive: new THREE.Color('#ffd27a'), emissiveMap: texFachada(true), emissiveIntensity: 0 })),
    torre: compartilhar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2, map: texFachada(false, true), emissive: new THREE.Color('#ffe7b0'), emissiveMap: texFachada(true, true), emissiveIntensity: 0 })),
    vidroLoja: compartilhar(new THREE.MeshStandardMaterial({ name: 'janela_longe', color: '#7fa6bf', roughness: 0.15, metalness: 0.3, flatShading: true, emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: 0 })),
    luzVerm: [], luzAmar: [], luzVerde: [], pedVerm: [], pedVerde: [],
  };
  // semáforos: um material por cor e por eixo (X = avenida, Z = rua que cruza); juntados, seguem acendendo
  for (let e = 0; e < 2; e++) {
    MATS.luzVerm.push(compartilhar(new THREE.MeshStandardMaterial({ color: '#3a1d1d', emissive: '#ff3b30', emissiveIntensity: 0.05, roughness: 0.5 })));
    MATS.luzAmar.push(compartilhar(new THREE.MeshStandardMaterial({ color: '#3a331d', emissive: '#ffcc00', emissiveIntensity: 0.05, roughness: 0.5 })));
    MATS.luzVerde.push(compartilhar(new THREE.MeshStandardMaterial({ color: '#1d3a24', emissive: '#34c759', emissiveIntensity: 0.05, roughness: 0.5 })));
    MATS.pedVerm.push(compartilhar(new THREE.MeshStandardMaterial({ color: '#3a1d1d', emissive: '#ff4d2e', emissiveIntensity: 0.05, roughness: 0.5 })));
    MATS.pedVerde.push(compartilhar(new THREE.MeshStandardMaterial({ color: '#1d3a2a', emissive: '#e8fff0', emissiveIntensity: 0.05, roughness: 0.5 })));
  }
  return MATS;
}

// ---------------- junção por ladrilho e material ----------------
// baldes[chave] = { malha, mat } (a malha própria) ou { geos: [...], mat } (peças de assets)
function assinatura(mt) {
  return [mt.type, mt.roughness, mt.metalness, mt.flatShading ? 1 : 0, mt.side, mt.fog ? 1 : 0, mt.emissive?.getHexString(), +(mt.emissiveIntensity ?? 0).toFixed(3), mt.toneMapped ? 1 : 0, mt.depthWrite ? 1 : 0].join('|');
}
const MATS_COR = new Map();
function materialCor(fonte, sig) {
  let m = MATS_COR.get(sig);
  if (!m) { m = fonte.clone(); m.color.setRGB(1, 1, 1); m.vertexColors = true; m.userData = { lote: true }; compartilhar(m); MATS_COR.set(sig, m); }
  return m;
}
class Juntador {
  constructor() { this.baldes = new Map(); this.soltos = []; this.idsMat = new Map(); }
  // id estável por material (ordem de chegada), para o nome da malha não depender do uuid aleatório
  idMat(m) { let i = this.idsMat.get(m); if (i === undefined) { i = this.idsMat.size; this.idsMat.set(m, i); } return i; }
  chaveLadrilho(x, z) { return `${Math.floor(x / LADRILHO)},${Math.floor(z / LADRILHO)}`; }
  // malha própria do ladrilho (x,z) para o material
  malha(x, z, nomeMat, mat, uv = false) {
    const k = `${this.chaveLadrilho(x, z)}|${nomeMat}`;
    let b = this.baldes.get(k);
    if (!b) { b = { malha: new Malha(uv), geos: [], mat, uv }; this.baldes.set(k, b); }
    return b.malha;
  }
  // absorve um asset já posicionado (obj sem pai): as malhas paradas vão para os baldes; o resto fica solto
  absorver(obj, dinamicos = null) {
    obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (o.isLight) { o.visible = false; return; }
      if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
      let vis = true; for (let p = o.parent; p; p = p.parent) if (!p.visible) vis = false;
      if (!vis) return;
      if (o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material)) { this.soltos.push(o); return; }
      const mt = o.material;
      const temMapa = !!(mt.map || mt.emissiveMap);
      const ehVC = !!mt.vertexColors && !!o.geometry.attributes.color;
      const assar = !ehVC && !temMapa && !mt.transparent && !(dinamicos && dinamicos.has(mt)) && (mt.isMeshStandardMaterial || mt.isMeshLambertMaterial || mt.isMeshPhongMaterial);
      const mat = assar ? materialCor(mt, assinatura(mt)) : mt;
      const g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', g0.attributes.position.clone());
      if (g0.attributes.normal) g.setAttribute('normal', g0.attributes.normal.clone()); else { g.computeVertexNormals(); }
      if (temMapa && g0.attributes.uv) g.setAttribute('uv', g0.attributes.uv.clone());
      const n = g.attributes.position.count;
      if (ehVC) g.setAttribute('color', g0.attributes.color.clone());
      else if (assar) { const c = mt.color; const arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); }
      g.applyMatrix4(o.matrixWorld);
      if (o.matrixWorld.determinant() < 0) { const p = g.attributes.position.array; const nn = g.attributes.normal.array; for (let i = 0; i < p.length; i += 9) for (const a of [p, nn]) for (let q = 0; q < 3; q++) { const t = a[i + 3 + q]; a[i + 3 + q] = a[i + 6 + q]; a[i + 6 + q] = t; } }
      g.computeBoundingBox();
      const cx = (g.boundingBox.min.x + g.boundingBox.max.x) / 2; const cz = (g.boundingBox.min.z + g.boundingBox.max.z) / 2;
      const attrs = Object.keys(g.attributes).sort().join(',');
      const k = `${this.chaveLadrilho(cx, cz)}|m${this.idMat(mat)}|${attrs}`;
      let b = this.baldes.get(k);
      if (!b) { b = { malha: null, geos: [], mat }; this.baldes.set(k, b); }
      b.geos.push(g);
      g0.dispose();
    });
  }
  // monta as malhas finais em g
  fechar(g, sombra = true) {
    for (const [k, b] of this.baldes) {
      const geos = [...b.geos];
      if (b.malha && !b.malha.vazia) geos.push(b.malha.geometria());
      if (!geos.length) continue;
      const geo = geos.length === 1 ? geos[0] : juntarGeos(geos);
      if (!geo) continue;
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, b.mat);
      m.name = `cidade:${k}`;
      m.castShadow = sombra && b.mat !== MATS.asfalto && b.mat !== MATS.fio; m.receiveShadow = true; m.userData.mantemSombra = true;
      g.add(m);
    }
    for (const o of this.soltos) { o.parent?.remove(o); g.add(o); }
  }
}
function juntarGeos(geos) {
  const nomes = Object.keys(geos[0].attributes);
  const tot = geos.reduce((s, x) => s + x.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const nm of nomes) {
    const it = geos[0].attributes[nm].itemSize; const arr = new Float32Array(tot * it); let o = 0;
    for (const x of geos) { const a = x.attributes[nm]; if (!a) return null; arr.set(a.array, o); o += a.array.length; }
    out.setAttribute(nm, new THREE.BufferAttribute(arr, it));
  }
  for (const x of geos) x.dispose();
  return out;
}

// ---------------- plano: ruas e quarteirões ----------------
// ruasX: correm em X (centro em z), ruasZ: correm em Z (centro em x). larg = asfalto; calc = calçada de cada lado
export function planoCidade(perfil) {
  const P = typeof perfil === 'string' ? PERFIS_CIDADE[perfil] : perfil;
  const ruasX = []; const ruasZ = [];
  for (let j = -Math.ceil(EXT / P.passoZ); j <= Math.ceil(EXT / P.passoZ); j++) {
    const z = P.zAv + j * P.passoZ; if (Math.abs(z) > EXT) continue;
    ruasX.push(j === 0 ? { z, larg: P.largAv, calc: P.calcAv, av: P.largAv >= 12, principal: true, faixas: P.largAv >= 12 ? 4 : 2, canteiro: P.canteiro || 0 } : { z, larg: P.largRua, calc: P.calcRua, av: false, faixas: 2 });
  }
  for (let i = -Math.ceil(EXT / P.passoX); i <= Math.ceil(EXT / P.passoX); i++) {
    const x = P.xRua + i * P.passoX; if (Math.abs(x) > EXT) continue;
    const av = P.avZ != null && i === P.avZ;
    ruasZ.push(av ? { x, larg: 14, calc: 4, av: true, faixas: 4 } : { x, larg: P.largRua, calc: P.calcRua, av: false, faixas: 2 });
  }
  // quarteirões: retângulo entre os meios-fios de ruas vizinhas
  const quarteiroes = [];
  for (let a = 0; a < ruasZ.length - 1; a++) for (let b = 0; b < ruasX.length - 1; b++) {
    const L = ruasZ[a]; const R = ruasZ[a + 1]; const S = ruasX[b]; const N = ruasX[b + 1];
    const q = { x0: L.x + L.larg / 2, x1: R.x - R.larg / 2, z0: S.z + S.larg / 2, z1: N.z - N.larg / 2, cal: { o: L.calc, l: R.calc, s: S.calc, n: N.calc }, ruas: { o: L, l: R, s: S, n: N } };
    q.lote = { x0: q.x0 + q.cal.o, x1: q.x1 - q.cal.l, z0: q.z0 + q.cal.s, z1: q.z1 - q.cal.n };
    q.cx = (q.x0 + q.x1) / 2; q.cz = (q.z0 + q.z1) / 2;
    q.dist = Math.hypot(q.cx, q.cz);
    quarteiroes.push(q);
  }
  return { P, ruasX, ruasZ, quarteiroes, ext: EXT };
}

// contorno do quarteirão com esquinas arredondadas (anti-horário visto de cima): [[x,z], ...]
function contorno(q, r = R_ESQUINA, passo = 2) {
  const pts = [];
  const lado = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az); const n = Math.max(1, Math.ceil(L / passo)); for (let k = 0; k < n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]); };
  const arco = (cx, cz, a0) => { for (let k = 0; k < 5; k++) { const a = a0 + (k / 5) * (Math.PI / 2); pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
  // de cima, x para a direita e z para baixo: sentido x0z0 → x1z0 → x1z1 → x0z1
  lado(q.x0 + r, q.z0, q.x1 - r, q.z0); arco(q.x1 - r, q.z0 + r, -Math.PI / 2);
  lado(q.x1, q.z0 + r, q.x1, q.z1 - r); arco(q.x1 - r, q.z1 - r, 0);
  lado(q.x1 - r, q.z1, q.x0 + r, q.z1); arco(q.x0 + r, q.z1 - r, Math.PI / 2);
  lado(q.x0, q.z1 - r, q.x0, q.z0 + r); arco(q.x0 + r, q.z0 + r, Math.PI);
  return pts;
}

// ---------------- prédios baratos (uma malha de fachada por ladrilho) ----------------
const CORES_PREDIO = ['#efe3c8', '#d6e0ea', '#f2cdb8', '#d4e6cc', '#e2d3ea', '#f4e7b0', '#c9d6e2', '#ecc3bb', '#e0d6cf', '#f6f1e6', '#cfe4e8', '#e8cfa8'];
const TOLDOS = ['#d9473a', '#3d6fb6', '#2e7d32', '#f9a825', '#8e24aa', '#00897b', '#e65100'];
// prédio de frente para `giro` (frente = +Z local), base em (x, y0, z): w de frente, d de fundo, n andares
function predioBarato(J, x, z, w, d, n, giro, rnd, { y0 = Y_CALCADA, loja = null, enfeite = true, torre = false, corPredio = null } = {}) {
  const M = J.malha(x, z, torre ? 'torre' : 'fachada', torre ? MATS.torre : MATS.fachada, true);
  const B = J.malha(x, z, 'base', MATS.base);
  const k = corPredio || CORES_PREDIO[Math.floor(rnd() * CORES_PREDIO.length)];
  const hT = loja ? 4 : 3; const h = hT + n * 3; const mod = torre ? 4 : 6;
  const c = Math.cos(giro); const s = Math.sin(giro);
  const L = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  // corpo: janelas da altura hT para cima (o térreo e o topo usam o texel liso)
  const uvFace = (face, sa, y) => (y < y0 + hT - 0.01 ? BRANCO_UV : [sa / mod, (y - y0 - hT) / mod + (torre ? 0 : 0.02)]);
  M.caixa(k, x, y0 + hT, z, w, h - hT, d, giro, { uvFace, kTopo: '#9a9aa0' });
  // térreo (sem janela): parede de base
  M.caixa(loja ? '#4a4f55' : k, x, y0, z, w, hT, d, giro, { topo: false, kLado: (i) => (i === 0 && loja ? '#4a4f55' : k) });
  if (loja) {
    // vitrine escura, porta, toldo inclinado e letreiro na frente (+Z local)
    const [vx, vz] = L(-w * 0.1, d / 2 + 0.05); B.caixa('#9ec4d6', vx, y0 + 0.4, vz, w * 0.62, 2.4, 0.08, giro);
    const [px, pz] = L(w * 0.33, d / 2 + 0.05); B.caixa('#5d4037', px, y0, pz, 1.1, 2.5, 0.08, giro);
    const nt = Math.max(3, Math.round(w / 1.4));
    for (let i = 0; i < nt; i++) { const [ax, az] = L(-w * 0.46 + (i + 0.5) * ((w * 0.92) / nt), d / 2 + 0.72); B.caixa(i % 2 ? '#fafafa' : loja, ax, y0 + 3.05, az, (w * 0.92) / nt, 0.1, 1.45, giro); }
    const [lx, lz] = L(0, d / 2 + 0.12); B.caixa(loja, lx, y0 + 3.3, lz, w * 0.7, 0.6, 0.14, giro);
  }
  // platibanda e telhado
  B.caixa('#8f9095', x, y0 + h, z, w + 0.25, 0.45, d + 0.25, giro, { kTopo: '#a9a9ae' });
  if (enfeite) {
    if (w > 7 && rnd() < 0.85) { const [ax, az] = L((rnd() - 0.5) * w * 0.4, -d * 0.2); B.caixa('#5b8fb9', ax, y0 + h + 0.45, az, 2.2, 1.6, 1.6, giro, { kTopo: '#4d7ea6' }); B.caixa('#7a7d82', ax, y0 + h + 0.45, az, 2.4, 0.25, 1.8, giro); }
    if (rnd() < 0.6) { const [ax, az] = L(w * 0.25, d * 0.15); B.caixa('#d7d9db', ax, y0 + h + 0.45, az, 0.9, 0.6, 0.7, giro); }
    if (n >= 3 && rnd() < 0.5) { // varandas na frente
      for (let a = 1; a < n; a++) { const [bx, bz] = L(0, d / 2 + 0.55); B.caixa('#f1f1f1', bx, y0 + hT + a * 3 - 0.05, bz, w * 0.8, 0.12, 1.1, giro, { kTopo: '#dcdcdc' }); B.caixa('#c7d2d9', bx, y0 + hT + a * 3 + 0.07, bz + 0, w * 0.8, 0.9, 0.06, giro); }
    }
  }
  return { x, z, w, d, h: h + 0.45, giro };
}
// casa térrea/sobrado barata (bairro): parede com janelas, telhado de 4 águas, porta
function casaBarata(J, x, z, w, d, andares, giro, rnd, y0 = Y_CALCADA) {
  const M = J.malha(x, z, 'fachada', MATS.fachada, true); const B = J.malha(x, z, 'base', MATS.base);
  const k = ['#f4e3c1', '#cfe3f0', '#f6c9b5', '#d8ecc8', '#f2d6e6', '#fff1a8', '#e7d2b5'][Math.floor(rnd() * 7)];
  const h = andares * 3; const c = Math.cos(giro); const s = Math.sin(giro);
  const L = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  M.caixa(k, x, y0, z, w, h, d, giro, { uvFace: (f, sa, y) => [sa / 6 + 0.25, (y - y0) / 6 - 0.04], topo: false });
  const [px, pz] = L(-w * 0.25, d / 2 + 0.04); B.caixa('#7a4a2b', px, y0, pz, 1.0, 2.2, 0.06, giro);
  // telhado de 4 águas (pirâmide alongada) em telha
  const t = ['#b5532f', '#a1452c', '#8d3b2c', '#c8623a'][Math.floor(rnd() * 4)];
  const yb = y0 + h; const yt = yb + Math.min(w, d) * 0.32; const o = 0.4;
  const A = L(-w / 2 - o, d / 2 + o); const Bq = L(w / 2 + o, d / 2 + o); const C = L(w / 2 + o, -d / 2 - o); const D = L(-w / 2 - o, -d / 2 - o);
  const r1 = L(-Math.max(0, w / 2 - d / 2), 0); const r2 = L(Math.max(0, w / 2 - d / 2), 0);
  const p3 = (p, y) => [p[0], y, p[1]];
  B.quad(p3(A, yb), p3(Bq, yb), p3(r2, yt), p3(r1, yt), t, [s, 1, c]);
  B.quad(p3(C, yb), p3(D, yb), p3(r1, yt), p3(r2, yt), t, [-s, 1, -c]);
  B.triN(p3(Bq, yb), p3(C, yb), p3(r2, yt), t, [c, 1, -s]); B.triN(p3(D, yb), p3(A, yb), p3(r1, yt), t, [-c, 1, s]);
  B.quad(p3(A, yb), p3(Bq, yb), p3(C, yb), p3(D, yb), '#6d4c41', [0, -1, 0]);
  return { x, z, w, d, h: yt - y0, giro };
}

// ---------------- ruas: asfalto, calçadas, meio-fio, pintura ----------------
function montarRuas(J, plano, inst, extras) {
  const { ruasX, ruasZ, quarteiroes } = plano;
  const M = (x, z) => J.malha(x, z, 'asfalto', MATS.asfalto);
  const B = (x, z) => J.malha(x, z, 'base', MATS.base);
  const ASF = '#3d4046'; const ASF2 = '#383b41';
  // asfalto: ruas em X inteiras; ruas em Z só entre as ruas em X (sem sobrepor: nada de briga de profundidade)
  for (const r of ruasX) for (let x = -EXT; x < EXT; x += LADRILHO / 2) M(x + 1, r.z).chao(ASF, x, r.z - r.larg / 2, Math.min(EXT, x + LADRILHO / 2), r.z + r.larg / 2, Y_ASFALTO);
  for (const r of ruasZ) for (let b = 0; b < ruasX.length - 1; b++) {
    const z0 = ruasX[b].z + ruasX[b].larg / 2; const z1 = ruasX[b + 1].z - ruasX[b + 1].larg / 2;
    M(r.x, (z0 + z1) / 2).chao(ASF2, r.x - r.larg / 2, z0, r.x + r.larg / 2, z1, Y_ASFALTO);
  }
  // Recapes, cortes de manutenção e juntas junto às quadras próximas.
  for(const r of ruasX) if(Math.abs(r.z)<90) for(let x=-92,i=0;x<92;x+=8,i++){
    const z=r.z+(i%2?1:-1)*r.larg*.27, m=M(x,z);
    m.chao(i%3?'#47494c':'#32363c',x,z-.54,x+1.2+i%3,z+.54,.013);
    if(i%3===0){
      m.chao('#252831',x+.2,z-.32,x+.86,z+.32,.015);
      for(let k=0;k<6;k++)m.chao('#63676b',x+.24,z-.27+.1*k,x+.82,z-.23+.1*k,.017);
    }
  }
  // cruzamentos e faixas de pedestre (onde ficam as rampas do meio-fio)
  const rampas = [];
  const travessias = [];
  const perto = (x, z, R) => Math.hypot(x, z) < R;
  const BR = '#f2f2ee'; const AM = '#f4c430';
  for (const rx of ruasX) for (const rz of ruasZ) {
    const cx = rz.x; const cz = rx.z;
    if (!perto(cx, cz, RAIO_DETALHE + 40)) continue;
    const P = B(cx, cz);
    // faixa de pedestre: 4 m além do meio-fio da rua que cruza, 3 m de largura, listras de 0,5 m
    const zebra = (eixo, sinal) => {
      if (eixo === 'x') { // atravessa a rua em X (anda em Z), no braço da rua em X
        const xc = cx + sinal * (rz.larg / 2 + R_ESQUINA + 2.0);
        for (let z = cz - rx.larg / 2 + 0.5; z < cz + rx.larg / 2 - 0.4; z += 1) P.chao(BR, xc - 1.5, z, xc + 1.5, z + 0.5, Y_PINTURA);
        rampas.push([xc, cz - rx.larg / 2, 1.7], [xc, cz + rx.larg / 2, 1.7]);
        // linha de parada antes da faixa (meia pista de quem chega)
        const xp = xc + sinal * 2.6; const meia = sinal > 0 ? [cz - rx.larg / 2 + 0.3, cz - 0.15] : [cz + 0.15, cz + rx.larg / 2 - 0.3];
        P.chao(BR, xp - 0.2, meia[0], xp + 0.2, meia[1], Y_PINTURA);
        return { a: [xc, cz - rx.larg / 2 - 1.2], b: [xc, cz + rx.larg / 2 + 1.2], larg: 3 };
      }
      const zc = cz + sinal * (rx.larg / 2 + R_ESQUINA + 2.0);
      for (let x = cx - rz.larg / 2 + 0.5; x < cx + rz.larg / 2 - 0.4; x += 1) P.chao(BR, x, zc - 1.5, x + 0.5, zc + 1.5, Y_PINTURA);
      rampas.push([cx - rz.larg / 2, zc, 1.7], [cx + rz.larg / 2, zc, 1.7]);
      const zp = zc + sinal * 2.6; const meia = sinal > 0 ? [cx + 0.15, cx + rz.larg / 2 - 0.3] : [cx - rz.larg / 2 + 0.3, cx - 0.15];
      P.chao(BR, meia[0], zp - 0.2, meia[1], zp + 0.2, Y_PINTURA);
      return { a: [cx - rz.larg / 2 - 1.2, zc], b: [cx + rz.larg / 2 + 1.2, zc], larg: 3 };
    };
    const t = [zebra('x', -1), zebra('x', 1), zebra('z', -1), zebra('z', 1)];
    if (rx.principal) travessias.push({ x: cx, z: cz, t });
    // tampas de poço de visita no meio do cruzamento
    inst.tampas.push([cx + 1.3, cz - 0.8]);
  }
  // pintura de faixas (até RAIO_DETALHE): avenida = faixa dupla amarela + tracejado branco; rua = tracejado amarelo
  const naCruz = (eixo, v, r) => (eixo === 'x' ? ruasZ : ruasX).some((o) => Math.abs(v - (eixo === 'x' ? o.x : o.z)) < o.larg / 2 + R_ESQUINA + 4.2);
  const pintar = (eixo, rua, c0) => {
    const ini = -RAIO_DETALHE; const fim = RAIO_DETALHE;
    for (let v = ini; v < fim; v += 9) {
      const m = v + 1.5; if (naCruz(eixo, m, rua) || naCruz(eixo, v, rua) || naCruz(eixo, v + 3, rua)) continue;
      const P = eixo === 'x' ? B(m, c0) : B(c0, m);
      const traco = (off, kk, comp = 3, larg = 0.13) => (eixo === 'x' ? P.chao(kk, v, c0 + off - larg / 2, v + comp, c0 + off + larg / 2, Y_PINTURA) : P.chao(kk, c0 + off - larg / 2, v, c0 + off + larg / 2, v + comp, Y_PINTURA));
      if (rua.canteiro) {
        const c = rua.canteiro / 2;
        for (const sg of [-1, 1]) { traco(sg * (c + 0.3), AM, 9, 0.12); traco(sg * (c + 3.55), BR); traco(sg * (rua.larg / 2 - 0.35), BR, 9, 0.12); }
      } else if (rua.faixas >= 4) {
        traco(-0.16, AM, 9, 0.12); traco(0.16, AM, 9, 0.12); traco(-rua.larg / 4 - 0.05, BR); traco(rua.larg / 4 + 0.05, BR);
        traco(-rua.larg / 2 + 0.35, BR, 9, 0.12); traco(rua.larg / 2 - 0.35, BR, 9, 0.12);
      } else traco(0, AM);
    }
  };
  for (const r of ruasX) if (Math.abs(r.z) < RAIO_DETALHE) pintar('x', r, r.z);
  for (const r of ruasZ) if (Math.abs(r.x) < RAIO_DETALHE) pintar('z', r, r.x);
  // quarteirões: laje da calçada (topo em Y_CALCADA, sai da terra) e meio-fio com rampas
  const naRampa = (x, z) => rampas.some(([rx, rz, rr]) => Math.abs(x - rx) < rr && Math.abs(z - rz) < rr);
  for (const q of quarteiroes) {
    const pts = contorno(q, R_ESQUINA, q.dist < RAIO_DETALHE ? 2 : 1e9);
    const P = B(q.cx, q.cz);
    const kc = extras.corCalcada(q);
    // topo: leque a partir do centro (o contorno é convexo)
    const c = [q.cx, Y_CALCADA, q.cz];
    for (let i = 0; i < pts.length; i++) { const a = pts[i]; const b = pts[(i + 1) % pts.length]; P.tri(c, [b[0], Y_CALCADA, b[1]], [a[0], Y_CALCADA, a[1]], kc); }
    // meio-fio: faixa de 0,18 m na borda, 0,15 m de altura, com rampa (sem guia) na frente das faixas de pedestre
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]; const b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0]; const dz = b[1] - a[1]; const l = Math.hypot(dx, dz); if (l < 1e-6) continue;
      const nx = dz / l; const nz = -dx / l; // normal para fora (contorno anti-horário de cima com z para baixo)
      const mx = (a[0] + b[0]) / 2; const mz = (a[1] + b[1]) / 2;
      const fora = (mx - q.cx) * nx + (mz - q.cz) * nz > 0 ? 1 : -1;
      const ox = nx * fora; const oz = nz * fora; const ix = -ox * 0.18; const iz = -oz * 0.18;
      if (q.dist < RAIO_DETALHE + 60 && naRampa(mx, mz)) { P.quad([a[0], Y_ASFALTO, a[1]], [b[0], Y_ASFALTO, b[1]], [b[0] + ix * 4, Y_CALCADA, b[1] + iz * 4], [a[0] + ix * 4, Y_CALCADA, a[1] + iz * 4], '#c9c6bd', [0, 1, 0]); continue; }
      const kg = '#a9a9a6';
      P.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], H_GUIA, b[1]], [a[0], H_GUIA, a[1]], kg, [ox, 0, oz]);
      P.quad([a[0], H_GUIA, a[1]], [b[0], H_GUIA, b[1]], [b[0] + ix, H_GUIA, b[1] + iz], [a[0] + ix, H_GUIA, a[1] + iz], '#bdbdb9', [0, 1, 0]);
      P.quad([a[0] + ix, H_GUIA, a[1] + iz], [b[0] + ix, H_GUIA, b[1] + iz], [b[0] + ix, Y_CALCADA, b[1] + iz], [a[0] + ix, Y_CALCADA, a[1] + iz], kg, [-ox, 0, -oz]);
    }
  }
  // canteiro central das avenidas: ilha comprida com meio-fio e grama, que para antes das faixas de pedestre
  const canteiros = [];
  for (const r of ruasX) {
    if (!r.canteiro) continue;
    for (let i = 0; i < ruasZ.length - 1; i++) {
      const a = ruasZ[i]; const b = ruasZ[i + 1];
      const x0 = a.x + a.larg / 2 + R_ESQUINA + 5.2; const x1 = b.x - b.larg / 2 - R_ESQUINA - 5.2; if (x1 - x0 < 4) continue;
      const q = { x0, x1, z0: r.z - r.canteiro / 2, z1: r.z + r.canteiro / 2, cx: (x0 + x1) / 2, cz: r.z };
      q.dist = Math.hypot(q.cx, q.cz);
      const pts = contorno(q, 0.9, q.dist < RAIO_DETALHE ? 3 : 1e9);
      const P = B(q.cx, q.cz);
      const c = [q.cx, Y_CALCADA + 0.06, q.cz];
      for (let k = 0; k < pts.length; k++) { const p0 = pts[k]; const p1 = pts[(k + 1) % pts.length]; P.tri(c, [p1[0], Y_CALCADA + 0.06, p1[1]], [p0[0], Y_CALCADA + 0.06, p0[1]], '#6fa14a'); }
      for (let k = 0; k < pts.length; k++) {
        const p0 = pts[k]; const p1 = pts[(k + 1) % pts.length];
        const dx = p1[0] - p0[0]; const dz = p1[1] - p0[1]; const l = Math.hypot(dx, dz); if (l < 1e-6) continue;
        let ox = dz / l; let oz = -dx / l; if (((p0[0] + p1[0]) / 2 - q.cx) * ox + ((p0[1] + p1[1]) / 2 - q.cz) * oz < 0) { ox = -ox; oz = -oz; }
        const ix = -ox * 0.18; const iz = -oz * 0.18; const H = H_GUIA + 0.05;
        P.quad([p0[0], 0, p0[1]], [p1[0], 0, p1[1]], [p1[0], H, p1[1]], [p0[0], H, p0[1]], '#b4b3ae', [ox, 0, oz]);
        P.quad([p0[0], H, p0[1]], [p1[0], H, p1[1]], [p1[0] + ix, H, p1[1] + iz], [p0[0] + ix, H, p0[1] + iz], '#c8c7c1', [0, 1, 0]);
        P.quad([p0[0] + ix, H, p0[1] + iz], [p1[0] + ix, H, p1[1] + iz], [p1[0] + ix, Y_CALCADA + 0.06, p1[1] + iz], [p0[0] + ix, Y_CALCADA + 0.06, p0[1] + iz], '#b4b3ae', [-ox, 0, -oz]);
      }
      canteiros.push(q);
    }
  }
  return { rampas, travessias, canteiros };
}

// ---------------- postes, luminárias, fios, árvores na calçada ----------------
function geoPoste() {
  const M = new Malha();
  // poste de concreto (seção octogonal afinando) 9 m, cruzeta com 3 isoladores, braço da luminária para a rua (+X)
  const seg = 8; const h = 9; const r0 = 0.16; const r1 = 0.1;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * TAU; const a1 = ((i + 1) / seg) * TAU;
    M.quad([Math.cos(a0) * r0, 0, Math.sin(a0) * r0], [Math.cos(a1) * r0, 0, Math.sin(a1) * r0], [Math.cos(a1) * r1, h, Math.sin(a1) * r1], [Math.cos(a0) * r1, h, Math.sin(a0) * r1], '#b9b8b0', [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)]);
  }
  M.caixa('#a8a7a0', 0, h, 0, 0.22, 0.06, 0.22, 0);
  M.caixa('#8d7a5f', 0, 8.3, 0, 2.0, 0.12, 0.12, 0); // cruzeta (madeira)
  for (const x of [-0.85, 0, 0.85]) { if (x === 0) continue; M.caixa('#e9e4d8', x, 8.42, 0, 0.09, 0.16, 0.09, 0); }
  M.caixa('#e9e4d8', 0.12, 8.42, 0, 0.09, 0.16, 0.09, 0);
  M.caixa('#6f6f6f', -0.13, 6.0, 0, 0.1, 0.16, 0.1, 0); // abraçadeira do cabo de telefone
  // braço curvo da luminária (3 trechos) e corpo da luminária
  const br = [[0, 7.0], [0.7, 7.35], [1.5, 7.55], [2.1, 7.6]];
  for (let i = 0; i < br.length - 1; i++) M.fio([br[i][0], br[i][1], 0], [br[i + 1][0], br[i + 1][1], 0], 0.05, '#7d858c');
  M.caixa('#5d656d', 2.3, 7.48, 0, 0.7, 0.16, 0.32, 0);
  return M.geometria();
}
// poste de canteiro central: aço, 10 m, dois braços (um para cada pista)
function geoPosteDuplo() {
  const M = new Malha();
  for (let i = 0; i < 8; i++) { const a0 = (i / 8) * TAU; const a1 = ((i + 1) / 8) * TAU; M.quad([Math.cos(a0) * 0.13, 0, Math.sin(a0) * 0.13], [Math.cos(a1) * 0.13, 0, Math.sin(a1) * 0.13], [Math.cos(a1) * 0.08, 9.6, Math.sin(a1) * 0.08], [Math.cos(a0) * 0.08, 9.6, Math.sin(a0) * 0.08], '#8e979e', [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)]); }
  M.caixa('#7d858c', 0, 0, 0, 0.42, 0.5, 0.42, 0);
  for (const sx of [-1, 1]) { const br = [[0, 9.4], [sx * 0.8, 9.75], [sx * 1.7, 9.9]]; for (let i = 0; i < 2; i++) M.fio([br[i][0], br[i][1], 0], [br[i + 1][0], br[i + 1][1], 0], 0.055, '#8e979e'); M.caixa('#5d656d', sx * 1.95, 9.78, 0, 0.75, 0.16, 0.34, 0); }
  return M.geometria();
}
function geoLuminariaDupla() { const M = new Malha(); for (const sx of [-1, 1]) M.caixa('#fff7df', sx * 1.95, 9.72, 0, 0.64, 0.07, 0.28, 0); return M.geometria(); }
function geoLuminaria() { const M = new Malha(); M.caixa('#fff7df', 2.3, 7.42, 0, 0.6, 0.07, 0.26, 0); return M.geometria(); }
function geoTampa() { const g = new THREE.CylinderGeometry(0.4, 0.4, 0.012, 12); g.translate(0, Y_PINTURA - 0.004, 0); return g; }
function geoCanteiro() { const M = new Malha(); M.caixa('#8b8b86', 0, Y_CALCADA, 0, 1.3, 0.08, 1.3, 0, { kTopo: '#6b4f33' }); M.chao('#5a4129', -0.55, -0.55, 0.55, 0.55, Y_CALCADA + 0.081); return M.geometria(); }

function montarPostes(J, plano, inst, evitar) {
  const { ruasX, ruasZ } = plano;
  const fiosPor = []; // linhas de postes: [{pts:[{x,z,nx,nz}]}]
  const livre = (x, z) => !evitar.some((e) => (e.r ? Math.hypot(x - e.x, z - e.z) < e.r : x > e.x0 && x < e.x1 && z > e.z0 && z < e.z1));
  const linha = (eixo, rua) => {
    const c0 = eixo === 'x' ? rua.z : rua.x; const cruz = eixo === 'x' ? ruasZ : ruasX; const passo = 30;
    for (const lado of [-1, 1]) {
      const pts = [];
      const off = rua.larg / 2 + 0.45; const desloc = lado > 0 ? passo / 2 : 0;
      for (let v = -RAIO_POSTE + desloc; v <= RAIO_POSTE; v += passo) {
        let u = v;
        // longe do cruzamento (faixa, esquina) e do que pediu espaço
        const o = cruz.find((k) => Math.abs(u - (eixo === 'x' ? k.x : k.z)) < k.larg / 2 + R_ESQUINA + 5.5);
        if (o) { const oc = eixo === 'x' ? o.x : o.z; u = oc + Math.sign(u - oc || 1) * (o.larg / 2 + R_ESQUINA + 5.6); if (Math.abs(u - v) > passo * 0.45) continue; }
        const x = eixo === 'x' ? u : c0 + lado * off; const z = eixo === 'x' ? c0 + lado * off : u;
        if (Math.hypot(x, z) > RAIO_POSTE || !livre(x, z)) { if (pts.length) { fiosPor.push(pts.splice(0)); } continue; }
        pts.push({ x, z, nx: eixo === 'x' ? 0 : -lado, nz: eixo === 'x' ? -lado : 0 });
      }
      if (pts.length) fiosPor.push(pts);
    }
  };
  for (const r of ruasX) if (Math.abs(r.z) < RAIO_POSTE) linha('x', r);
  for (const r of ruasZ) if (Math.abs(r.x) < RAIO_POSTE) linha('z', r);
  // fios: 3 condutores da cruzeta + cabo de telefone a 6 m, flecha (catenária) de ~2,5% do vão
  for (const pts of fiosPor) {
    for (const p of pts) inst.postes.push(p);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]; const b = pts[i + 1];
      const vao = Math.hypot(b.x - a.x, b.z - a.z);
      if (vao > 48 || Math.hypot((a.x + b.x) / 2, (a.z + b.z) / 2) > RAIO_FIO) continue;
      const F = J.malha((a.x + b.x) / 2, (a.z + b.z) / 2, 'fio', MATS.fio);
      const flecha = 0.025 * vao + 0.15;
      for (const [d, y, r, k] of [[-0.85, 8.5, 0.022, '#2c2c2c'], [0.12, 8.5, 0.022, '#2c2c2c'], [0.85, 8.5, 0.022, '#2c2c2c'], [-0.18, 6.05, 0.03, '#1f1f1f']]) {
        const A = [a.x + a.nx * d, y, a.z + a.nz * d]; const Bp = [b.x + b.nx * d, y, b.z + b.nz * d];
        const N = 6; let ant = A;
        for (let s = 1; s <= N; s++) {
          const t = s / N; const q = [A[0] + (Bp[0] - A[0]) * t, A[1] + (Bp[1] - A[1]) * t - 4 * flecha * t * (1 - t) * (y < 7 ? 1.25 : 1), A[2] + (Bp[2] - A[2]) * t];
          F.fio(ant, q, r, k); ant = q;
        }
      }
    }
  }
}

// ---------------- semáforos (cruzamento principal) e placas ----------------
function montarSemaforos(g, J, plano, ctx, sem) {
  const P = plano.P; const rx = plano.ruasX.find((r) => r.principal); const rz = plano.ruasZ.find((r) => Math.abs(r.x - P.xRua) < 1);
  if (!rx || !rz) return;
  const cx = rz.x; const cz = rx.z;
  const luzes = new Malha(); const caixas = J.malha(cx, cz, 'base', MATS.base);
  const lampadas = [[], [], [], [], [], [], [], [], [], []]; // malhas por material (eixo×cor)
  const ML = () => new Malha();
  for (let i = 0; i < lampadas.length; i++) lampadas[i] = ML();
  const idx = { verm: 0, amar: 1, verde: 2, pverm: 3, pverde: 4 };
  // cabeça de 3 luzes virada para (fx,fz), na altura y, no ponto (x,z)
  const cabeca = (x, y, z, fx, fz, eixo, ped = false) => {
    const giro = Math.atan2(fx, fz);
    if (ped) {
      caixas.caixa('#263238', x, y, z, 0.32, 0.62, 0.22, giro);
      for (const [nome, dy] of [['pverm', 0.45], ['pverde', 0.15]]) lampadas[idx[nome] + eixo * 5].caixa('#ffffff', x + fx * 0.12, y + dy - 0.1, z + fz * 0.12, 0.22, 0.2, 0.02, giro);
      return;
    }
    caixas.caixa('#263238', x, y, z, 0.38, 1.05, 0.28, giro);
    caixas.caixa('#1c2429', x + fx * 0.02, y - 0.05, z + fz * 0.02, 0.6, 1.15, 0.04, giro); // anteparo
    for (const [nome, dy] of [['verm', 0.83], ['amar', 0.52], ['verde', 0.21]]) {
      const yy = y + dy - 0.1;
      lampadas[idx[nome] + eixo * 5].caixa('#ffffff', x + fx * 0.15, yy, z + fz * 0.15, 0.22, 0.2, 0.02, giro);
      caixas.caixa('#11161a', x + fx * 0.2, yy + 0.2, z + fz * 0.2, 0.26, 0.03, 0.12, giro); // pala
    }
  };
  // um poste em cada esquina: carro que chega pela direita (mão inglesa não: mão brasileira) + pedestre
  const R = R_ESQUINA + 0.4;
  const esquinas = [
    { sx: -1, sz: 1, eixo: 0, f: [-1, 0] }, // quem vem de -X (anda +X) do lado +z: semáforo no canto antes do cruzamento, virado para -X
    { sx: 1, sz: -1, eixo: 0, f: [1, 0] },
    { sx: 1, sz: 1, eixo: 1, f: [0, 1] }, // quem vem de +Z (anda -Z) do lado +x
    { sx: -1, sz: -1, eixo: 1, f: [0, -1] },
  ];
  for (const e of esquinas) {
    const x = cx + e.sx * (rz.larg / 2 + R * 0.7); const z = cz + e.sz * (rx.larg / 2 + R * 0.7);
    caixas.caixa('#37474f', x, Y_CALCADA, z, 0.16, 5.9, 0.16, 0, { kTopo: '#37474f' });
    // braço por cima da pista (avenida larga): cabeça no fim do braço e outra no poste
    const larg = e.eixo === 0 ? rx.larg : rz.larg;
    const dirBr = e.eixo === 0 ? [0, -e.sz] : [-e.sx, 0];
    const comp = Math.min(larg * 0.45, 5.5);
    caixas.caixa('#37474f', x + dirBr[0] * comp / 2, 5.7, z + dirBr[1] * comp / 2, e.eixo === 0 ? 0.12 : comp, 0.12, e.eixo === 0 ? comp : 0.12, 0);
    cabeca(x + dirBr[0] * (comp - 0.3), 4.5, z + dirBr[1] * (comp - 0.3), e.f[0], e.f[1], e.eixo);
    cabeca(x + e.f[0] * 0.25, 2.5, z + e.f[1] * 0.25, e.f[0], e.f[1], e.eixo);
    // pedestre: um para cada faixa da esquina (virados para o outro lado da rua)
    cabeca(x - e.sx * 0.0, 2.2, z - e.sz * 0.25 * 0 + 0.0 - e.sz * 0.2, 0, -e.sz, 0, true); // atravessa a rua em X (anda em Z): eixo X
    cabeca(x - e.sx * 0.2, 2.2, z, -e.sx, 0, 1, true);
  }
  const mats = [MATS.luzVerm[0], MATS.luzAmar[0], MATS.luzVerde[0], MATS.pedVerm[0], MATS.pedVerde[0], MATS.luzVerm[1], MATS.luzAmar[1], MATS.luzVerde[1], MATS.pedVerm[1], MATS.pedVerde[1]];
  lampadas.forEach((m, i) => { if (m.vazia) return; const me = new THREE.Mesh(m.geometria(), mats[i]); me.name = 'cidade:semaforo'; g.add(me); });
  void luzes;
  // eixo 0 (avenida, ruas em X): estado do semáforo da vida; eixo 1: o contrário. Pedestre: anda quando o carro do eixo que ele cruza está vermelho
  ctx.animar.push((t) => {
    const e0 = estadoSemaforo(t, sem); const e1 = e0 === 'vermelho' ? 'verde' : 'vermelho';
    [e0, e1].forEach((e, k) => {
      MATS.luzVerm[k].emissiveIntensity = e === 'vermelho' ? 2.4 : 0.05;
      MATS.luzAmar[k].emissiveIntensity = e === 'amarelo' ? 2.4 : 0.05;
      MATS.luzVerde[k].emissiveIntensity = e === 'verde' ? 2.4 : 0.05;
      const anda = e === 'vermelho';
      MATS.pedVerde[k].emissiveIntensity = anda ? 2.0 : 0.05;
      MATS.pedVerm[k].emissiveIntensity = anda ? 0.05 : 2.0;
    });
  });
}

// ---------------- assets da biblioteca, juntados ----------------
function por(J, id, params, x, z, giro = 0, y = Y_CALCADA, esc = 1) {
  let o;
  try { o = makeScenery(id, params || {}); } catch { return null; }
  o.position.set(x, y, z); o.rotation.y = giro; o.scale.setScalar(esc);
  if (o.userData.interior && params?.interior === false) o.userData.interior.visible = false;
  J.absorver(o);
  return o;
}

// ---------------- lugares especiais (cidade_real) ----------------
function letreiro(g, texto, w, h, x, y, z, giro, cor, fundo) {
  const m = placaTexto(g, texto, w, h, { cor, fundo, pos: [x, y, z], rot: [0, giro, 0] });
  m.name = `cidade:letreiro:${texto}`;
  return m;
}
// bar de esquina: casa de 2 andares com toldo, letreiro, mesas de plástico na calçada, freezer, balcão aberto
function bar(g, J, x0, z0, rnd) {
  // frente para -Z (avenida) e lado para +X (rua): canto em (x0, z0) = esquina do lote
  const w = 9; const d = 8; const x = x0 - w / 2; const z = z0 + d / 2;
  const B = J.malha(x, z, 'base', MATS.base);
  const F = J.malha(x, z, 'fachada', MATS.fachada, true);
  const parede = '#f6d365'; const y0 = Y_CALCADA;
  // térreo aberto (portas de enrolar levantadas): paredes laterais/fundo, pilar de canto, laje e andar de cima com janelas
  B.caixa(parede, x, y0, z + d / 2 - 0.1, w, 3.4, 0.2, 0); // fundo
  B.caixa(parede, x - w / 2 + 0.1, y0, z, 0.2, 3.4, d, 0); // lado oeste
  B.caixa('#e9c24f', x0 - 0.2, y0, z0 + 0.2, 0.4, 3.4, 0.4, 0); // pilar da esquina
  B.caixa(parede, x0 - 0.1, y0, z + 1.5, 0.2, 3.4, d - 3, 0); // lado da rua (com vão perto da esquina)
  B.caixa('#c9b79c', x, y0, z, w - 0.2, 0.02, d - 0.2, 0, { kTopo: '#b9a27f' }); // piso (cerâmica)
  B.caixa('#d7d2c8', x, y0 + 3.4, z, w, 0.25, d, 0);
  F.caixa('#f3e2b3', x, y0 + 3.65, z, w, 3.0, d, 0, { uvFace: (f, sa, y) => [sa / 6 + 0.25, (y - y0 - 3.65) / 6 + 0.02], kTopo: '#9a9aa0' });
  B.caixa('#8f9095', x, y0 + 6.65, z, w + 0.25, 0.4, d + 0.25, 0);
  B.caixa('#5b8fb9', x + 1.5, y0 + 7.05, z + 1.5, 1.8, 1.3, 1.5, 0, { kTopo: '#4d7ea6' }); // caixa d'água
  // balcão em L, prateleira de garrafas e porta de enrolar recolhida
  B.caixa('#8d5a3b', x + 0.5, y0, z + 1.2, 5.5, 1.05, 0.6, 0, { kTopo: '#5d4037' });
  B.caixa('#8d5a3b', x - 2.6, y0, z + 2.4, 0.6, 1.05, 2.6, 0, { kTopo: '#5d4037' });
  B.caixa('#6d4c41', x + 0.5, y0 + 1.3, z + 3.7, 6, 0.08, 0.35, 0); B.caixa('#6d4c41', x + 0.5, y0 + 1.9, z + 3.7, 6, 0.08, 0.35, 0);
  for (let i = 0; i < 14; i++) B.caixa(['#2e7d32', '#6d4c41', '#c62828', '#f9a825', '#1565c0'][i % 5], x - 2.3 + i * 0.4, y0 + 1.38 + (i % 2) * 0.6, z + 3.75, 0.1, 0.42, 0.1, 0);
  B.caixa('#9e9e9e', x, y0 + 3.1, z - d / 2 + 0.15, w - 0.4, 0.3, 0.3, 0); // rolo da porta de enrolar
  // toldo verde e branco na frente e no lado
  const nt = 8;
  for (let i = 0; i < nt; i++) {
    const tg = new THREE.BoxGeometry(w / nt, 0.08, 1.9); tg.rotateX(-0.28); tg.translate(x - w / 2 + (i + 0.5) * (w / nt), y0 + 2.95, z0 - 0.85);
    const o = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ color: i % 2 ? '#fafafa' : '#2e7d32', flatShading: true })); J.absorver(o);
  }
  // letreiro aceso "BAR DO ZÉ" na frente e placa de cerveja no lado
  letreiro(g, 'BAR DO ZÉ', 5.2, 0.9, x, y0 + 4.05, z0 - 0.17, Math.PI, '#fff8e1', '#b71c1c');
  B.caixa('#7f0000', x, y0 + 3.58, z0 - 0.08, 5.4, 1.05, 0.12, 0);
  letreiro(g, 'GELADA', 1.8, 0.6, x0 + 0.11, y0 + 2.6, z + 1.6, Math.PI / 2, '#ffffff', '#f9a825');
  // freezer de sorvete e engradados
  por(J, 'cooler_bebidas', {}, x - 3.4, z - 2.6, 0.4);
  for (let k = 0; k < 3; k++) B.caixa(k % 2 ? '#e53935' : '#fbc02d', x0 - 1.0, y0 + k * 0.32, z + 3.2, 0.5, 0.3, 0.35, 0);
  // mesas de plástico na calçada (frente e lado)
  const mesas = [[x - 2.6, z0 - 2.0, 0.2], [x + 0.6, z0 - 2.1, -0.3], [x0 + 1.4, z0 + 1.0, 0.5], [x0 + 1.5, z + 1.9, -0.2]];
  for (const [mx, mz, gi] of mesas) por(J, 'mesa_bar_plastico', {}, mx, mz, gi);
  void rnd;
  return { caixa: { x0: x0 - w, x1: x0, z0, z1: z0 + d }, mesas };
}
// mercado: galpão com fachada, letreiro, entrada de vidro, carrinhos e estacionamento pintado na frente
function mercado(g, J, x0, x1, zF, zT, rnd) {
  // fachada para +Z em zF (z do estacionamento à frente vai até zT)
  const w = x1 - x0; const d = 22; const x = (x0 + x1) / 2; const z = zF - d / 2; const y0 = Y_CALCADA; const H = 8;
  const B = J.malha(x, z, 'base', MATS.base);
  B.caixa('#eceff1', x, y0, z, w, H, d, 0, { kTopo: '#b0bec5' });
  B.caixa('#c62828', x, y0 + H - 2.4, zF + 0.08, w + 0.4, 2.4, 0.3, 0, { kTopo: '#b71c1c' }); // faixa vermelha
  B.caixa('#1e88e5', x, y0 + 3.2, zF + 0.25, w * 0.62, 0.25, 0.5, 0); // marquise azul
  B.caixa('#cfd8dc', x, y0 + 3.45, zF + 1.6, w * 0.62, 0.2, 3.2, 0, { kTopo: '#b0bec5' });
  for (const sx of [-1, 1]) B.caixa('#90a4ae', x + sx * w * 0.3, y0, zF + 3.0, 0.25, 3.45, 0.25, 0);
  const vidro = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 2.8, 0.1), MATS.vidroLoja); vidro.position.set(x, y0 + 1.4, zF + 0.06); J.absorver(vidro);
  B.caixa('#455a64', x, y0, zF + 0.1, 0.1, 2.85, 0.14, 0); B.caixa('#455a64', x - w * 0.14, y0, zF + 0.1, 0.1, 2.85, 0.14, 0); B.caixa('#455a64', x + w * 0.14, y0, zF + 0.1, 0.1, 2.85, 0.14, 0);
  letreiro(g, 'SUPERMERCADO', w * 0.58, 1.6, x, y0 + H - 1.2, zF + 0.25, 0, '#ffffff', null);
  // telhado em arco raso (galpão) com platibanda
  for (const sx of [-1, 1]) B.caixa('#cfd8dc', x + sx * (w / 2 - 0.15), y0 + H, z, 0.3, 0.6, d, 0);
  for (let k = 0; k < 5; k++) B.caixa('#b0bec5', x - w * 0.3 + k * w * 0.15, y0 + H, z - 2, 2, 0.9, 2, 0); // ar-condicionado
  // estacionamento: asfalto, vagas (linhas brancas), vaga de idoso/PCD, carrinhos, carros parados
  const A = J.malha(x, (zF + zT) / 2, 'asfalto', MATS.asfalto);
  A.caixa('#45484e', x, Y_CALCADA - 0.02, (zF + zT) / 2 + 0.3, w, 0.04, zT - zF - 0.6, 0);
  const yP = Y_CALCADA + 0.021;
  const vagas = []; const nV = Math.floor((w - 2) / 2.6);
  for (let i = 0; i <= nV; i++) { const vx = x0 + 1 + i * 2.6; B.chao('#f2f2ee', vx - 0.06, zF + 4.6, vx + 0.06, zF + 9.6, yP); if (i < nV) vagas.push([vx + 1.3, zF + 7.1]); }
  B.chao('#f2f2ee', x0 + 1, zF + 9.55, x0 + 1 + nV * 2.6, zF + 9.67, yP);
  B.chao('#1e5fbf', vagas[0][0] - 1.15, zF + 4.7, vagas[0][0] + 1.15, zF + 9.5, yP); // vaga PCD
  B.chao('#f2f2ee', x - 0.8, zF + 1.0, x + 0.8, zF + 3.0, yP); // faixa na frente da porta
  const carros = ['carro_sedan', 'suv', 'carro_hatch', 'picape', 'carro_perua'];
  const coresC = ['#c62828', '#eceff1', '#37474f', '#1565c0', '#9e9e9e', '#2e7d32'];
  [2, 4, 5, 8].forEach((k, i) => { if (k < vagas.length) por(J, carros[i % carros.length], { cor: coresC[(i * 2) % coresC.length], color: coresC[(i * 2) % coresC.length] }, vagas[k][0], vagas[k][1], rnd() < 0.5 ? 0 : Math.PI, Y_CALCADA + 0.02); });
  for (let k = 0; k < 3; k++) por(J, 'carrinho_compras', {}, x + w * 0.22 + k * 0.55, zF + 2.2, Math.PI / 2 + 0.05);
  return { caixa: { x0, x1, z0: zF - d, z1: zF }, vagas };
}
// quadra poliesportiva cercada (futsal/basquete), arquibancada pequena e refletores
function quadra(g, J, cx, cz, rnd) {
  const W = 20; const Lq = 34; const y = Y_CALCADA; const M = 2.5; // quadra 20 × 34 (ao longo de X) + margem
  const B = J.malha(cx, cz, 'base', MATS.base);
  B.caixa('#2f7d5a', cx, y, cz, Lq + 2 * M, 0.06, W + 2 * M, 0, { kTopo: '#3c8f6a' }); // piso de cimento verde
  B.caixa('#2f6fa8', cx, y + 0.06, cz, Lq, 0.005, W, 0, { kTopo: '#3a7fbd' }); // campo azul
  const yl = y + 0.07; const BR = '#f4f4f4'; const lg = 0.09;
  const ret = (x0, z0, x1, z1) => { B.chao(BR, x0, z0, x1, z0 + lg, yl); B.chao(BR, x0, z1 - lg, x1, z1, yl); B.chao(BR, x0, z0, x0 + lg, z1, yl); B.chao(BR, x1 - lg, z0, x1, z1, yl); };
  ret(cx - Lq / 2, cz - W / 2, cx + Lq / 2, cz + W / 2);
  B.chao(BR, cx - lg / 2, cz - W / 2, cx + lg / 2, cz + W / 2, yl);
  for (let k = 0; k < 24; k++) { const a0 = (k / 24) * TAU; const a1 = ((k + 1) / 24) * TAU; const r0 = 3; const r1 = 3 - lg; B.quad([cx + Math.cos(a0) * r0, yl, cz + Math.sin(a0) * r0], [cx + Math.cos(a1) * r0, yl, cz + Math.sin(a1) * r0], [cx + Math.cos(a1) * r1, yl, cz + Math.sin(a1) * r1], [cx + Math.cos(a0) * r1, yl, cz + Math.sin(a0) * r1], BR, [0, 1, 0]); }
  for (const s of [-1, 1]) {
    ret(s < 0 ? cx - Lq / 2 : cx + Lq / 2 - 6, cz - 4, s < 0 ? cx - Lq / 2 + 6 : cx + Lq / 2, cz + 4); // área
    // trave de futsal (3 × 2 m) com rede e tabela de basquete atrás
    const gx = cx + s * (Lq / 2); const ny = y + 0.06;
    for (const sz of [-1, 1]) B.caixa('#fafafa', gx, ny, cz + sz * 1.5, 0.1, 2, 0.1, 0);
    B.caixa('#fafafa', gx, ny + 2, cz, 0.1, 0.1, 3.1, 0);
    B.caixa('#dfe6ea', gx + s * 0.6, ny, cz, 0.04, 2, 3.0, 0); B.caixa('#dfe6ea', gx + s * 0.3, ny + 2, cz, 0.6, 0.03, 3.0, 0);
    const tx = gx + s * 1.4; B.caixa('#455a64', tx, ny, cz, 0.16, 3.6, 0.16, 0);
    B.caixa('#455a64', tx - s * 0.5, ny + 3.4, cz, 1.0, 0.12, 0.12, 0);
    B.caixa('#fafafa', tx - s * 1.05, ny + 2.95, cz, 0.06, 1.05, 1.8, 0); B.caixa('#e53935', tx - s * 1.08, ny + 3.1, cz, 0.02, 0.45, 0.59, 0);
    // aro (anel) laranja
    for (let k = 0; k < 10; k++) { const a0 = (k / 10) * TAU; const a1 = ((k + 1) / 10) * TAU; const ax = tx - s * 1.35; B.fio([ax + Math.cos(a0) * 0.23, ny + 3.05, cz + Math.sin(a0) * 0.23], [ax + Math.cos(a1) * 0.23, ny + 3.05, cz + Math.sin(a1) * 0.23], 0.02, '#ff6d00'); }
  }
  // alambrado: postes a cada 3 m, tela (faixas finas) e travessa em cima
  const X0 = cx - Lq / 2 - M; const X1 = cx + Lq / 2 + M; const Z0 = cz - W / 2 - M; const Z1 = cz + W / 2 + M; const H = 4.0;
  const tela = (ax, az, bx, bz, portao = null) => {
    const L = Math.hypot(bx - ax, bz - az); const n = Math.ceil(L / 3);
    for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n; const z = az + ((bz - az) * k) / n; B.caixa('#607d8b', x, y, z, 0.09, H, 0.09, 0); }
    for (const yy of [0.15, H / 2, H - 0.05]) B.fio([ax, y + yy, az], [bx, y + yy, bz], 0.035, '#607d8b');
    // tela: losangos aproximados por fios finos verticais e horizontais (cinza claro)
    for (let k = 1; k < Math.ceil(L / 0.6); k++) { const t = (k * 0.6) / L; const x = ax + (bx - ax) * t; const z = az + (bz - az) * t; if (portao && Math.abs(x - portao[0]) < 1.4 && Math.abs(z - portao[1]) < 1.4) continue; B.fio([x, y + 0.15, z], [x, y + H - 0.05, z], 0.008, '#b0bec5'); }
    for (let yy = 0.6; yy < H - 0.1; yy += 0.6) B.fio([ax, y + yy, az], [bx, y + yy, bz], 0.008, '#b0bec5');
  };
  tela(X0, Z1, X1, Z1, [cx, Z1]); tela(X0, Z0, X1, Z0); tela(X0, Z0, X0, Z1); tela(X1, Z0, X1, Z1);
  // arquibancada de 3 degraus no lado de trás e 4 refletores
  for (let k = 0; k < 3; k++) B.caixa('#9e9e9e', cx, y, Z0 - 1.2 - k * 0.8, 16, 0.45 * (k + 1), 0.8, 0, { kTopo: '#bdbdbd' });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const px = sx < 0 ? X0 - 0.6 : X1 + 0.6; const pz = sz < 0 ? Z0 - 0.6 : Z1 + 0.6; B.caixa('#78909c', px, y, pz, 0.2, 10, 0.2, 0); B.caixa('#cfd8dc', px - sx * 0.3, y + 9.6, pz - sz * 0.3, 1.2, 0.7, 0.3, Math.atan2(-sx, -sz)); }
  void rnd;
  return { caixa: { x0: X0 - 1, x1: X1 + 1, z0: Z0 - 3.8, z1: Z1 + 1 }, centro: [cx, cz], portao: [cx, Z1] };
}
// praça: piso de pedra portuguesa, canteiros com grama e flores, bancos, coreto/chafariz, banca e orelhão
function praca(g, J, ctx, x0, z0, x1, z1, livre, rnd) {
  const B = J.malha((x0 + x1) / 2, (z0 + z1) / 2, 'base', MATS.base);
  const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2;
  // piso claro com faixas onduladas escuras (pedra portuguesa) — pintura na laje (1 cm acima)
  B.chao('#e8e2d2', x0, z0, x1, z1, Y_CALCADA + 0.008);
  // ondas contínuas (o desenho do calçadão): faixa de 0,3 m seguindo um seno, em trechos de 0,5 m emendados
  const yO = Y_CALCADA + 0.012;
  for (let k = 0; k < 6; k++) {
    const zz = z0 + 2 + k * ((z1 - z0 - 4) / 5); const onda = (x) => zz + Math.sin(x * 0.35 + k) * 0.9;
    for (let x = x0 + 0.4; x < x1 - 0.4; x += 0.5) { const xb = Math.min(x + 0.5, x1 - 0.4); B.quad([x, yO, onda(x)], [xb, yO, onda(xb)], [xb, yO, onda(xb) + 0.3], [x, yO, onda(x) + 0.3], '#5f5a52', [0, 1, 0]); }
  }
  // canteiros (mureta 0,35 m + terra + grama), fora do corredor da câmera (livre)
  const canteiros = [];
  for (const [ax, az, w, d] of [[x0 + 5, cz - 6, 8, 5], [x0 + 5, cz + 6, 8, 5], [x1 - 5, cz + 7, 7, 5], [cx - 9, z1 - 4, 8, 4], [cx + 9, z1 - 4, 8, 4]]) {
    if (!livre(ax, az, Math.max(w, d) / 2 + 1)) continue;
    B.caixa('#b8ad99', ax, Y_CALCADA, az, w, 0.38, d, 0, { kTopo: '#c9bfab' });
    B.caixa('#5b8f3c', ax, Y_CALCADA + 0.38, az, w - 0.4, 0.02, d - 0.4, 0, { kTopo: '#5e9a3e' });
    canteiros.push([ax, az, w, d]);
  }
  // chafariz no centro do lado de trás
  const fx = x0 + (x1 - x0) * 0.32; const fz = z1 - (z1 - z0) * 0.42;
  if (livre(fx, fz, 4.5)) {
    for (let k = 0; k < 16; k++) { const a0 = (k / 16) * TAU; const a1 = ((k + 1) / 16) * TAU; B.caixa('#b0bec5', fx + Math.cos((a0 + a1) / 2) * 3, Y_CALCADA, fz + Math.sin((a0 + a1) / 2) * 3, 1.25, 0.55, 0.3, -(a0 + a1) / 2 + Math.PI / 2); }
    const agua = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.85, 0.05, 20), new THREE.MeshStandardMaterial({ color: '#4fa9d8', roughness: 0.1, metalness: 0.1 })); agua.position.set(fx, Y_CALCADA + 0.42, fz); J.absorver(agua);
    B.caixa('#90a4ae', fx, Y_CALCADA, fz, 0.6, 1.8, 0.6, 0); B.caixa('#b0bec5', fx, Y_CALCADA + 1.8, fz, 1.4, 0.2, 1.4, 0);
  }
  // bancos virados para dentro e postes baixos
  const bancos = [];
  for (const [bx, bz, gi] of [[x0 + 10.5, cz - 6, -Math.PI / 2], [x0 + 10.5, cz + 6, -Math.PI / 2], [x1 - 10, cz + 7, Math.PI / 2], [cx - 9, z1 - 7, Math.PI], [cx + 9, z1 - 7, Math.PI], [fx + 5.5, fz, -Math.PI / 2], [fx - 5.5, fz, Math.PI / 2]]) {
    if (!livre(bx, bz, 1.2)) continue;
    por(J, 'banco_praca', {}, bx, bz, gi);
    bancos.push({ x: bx + Math.sin(gi) * 0.18, z: bz + Math.cos(gi) * 0.18, giro: gi, altura: 0.47 });
  }
  return { canteiros, bancos, chafariz: [fx, fz] };
}

// ---------------- montagem ----------------
export function montarCidadeReal(g, ctx, nomePerfil = 'real') {
  const P = PERFIS_CIDADE[nomePerfil] || PERFIS_CIDADE.real;
  const rnd = semente(P.semente + Math.round((ctx.variacao || 0) * 97));
  materiais();
  const plano = planoCidade(P);
  const J = new Juntador();
  const inst = { postes: [], tampas: [], arvores: [], canteiros: [] };
  const vivos = new THREE.Group(); vivos.name = 'cidade:vivos'; g.add(vivos);
  const rAv = plano.ruasX.find((r) => r.principal); const rRua = plano.ruasZ.find((r) => Math.abs(r.x - P.xRua) < 1);
  const qPerto = plano.quarteiroes.find((q) => q.z0 <= rAv.z + rAv.larg / 2 + 0.1 && q.z0 >= rAv.z && q.x0 < 0 && q.x1 > 0); // quarteirão da origem
  const qFrente = plano.quarteiroes.find((q) => q.z1 <= rAv.z - rAv.larg / 2 + 0.1 && q.z1 >= rAv.z - rAv.larg / 2 - 0.1 && q.x0 < 0 && q.x1 > 0);
  const qFrenteL = plano.quarteiroes.find((q) => qFrente && Math.abs(q.z1 - qFrente.z1) < 0.1 && Math.abs(q.x0 - (rRua.x + rRua.larg / 2)) < 0.1);
  const qPertoL = plano.quarteiroes.find((q) => qPerto && Math.abs(q.z0 - qPerto.z0) < 0.1 && Math.abs(q.x0 - (rRua.x + rRua.larg / 2)) < 0.1);
  // reservas (nada de prédio genérico aqui) e espaços livres de poste/árvore
  const reservas = []; const evitarPoste = []; const pegadas = []; const livres = []; // livres: chão sem enfeite do detalhamento
  // corredor da câmera (+Z da origem): nada alto
  const corredor = { x0: -6, x1: 6, z0: -4, z1: 60 };
  const livreCorredor = (x, z, r = 0) => !(x > corredor.x0 - r && x < corredor.x1 + r && z > corredor.z0 - r && z < corredor.z1 + r);
  const rotasExtra = { bancos: [], postos: [], conversas: [], corredores: [] };

  // ---- especiais (cidade_real) ----
  let barInfo = null; let pontoOnibus = null;
  if (P.especiais && qPerto && qFrente) {
    const L = qPerto.lote;
    // bar na esquina do quarteirão da origem (lado da rua que cruza, de frente para a avenida)
    barInfo = bar(g, J, L.x1, L.z0, rnd);
    reservas.push({ x0: L.x1 - 9.5, x1: L.x1 + 0.5, z0: L.z0 - 0.5, z1: L.z0 + 8.5 });
    evitarPoste.push({ x0: L.x1 - 10, x1: qPerto.x1 + 0.5, z0: qPerto.z0 - 0.5, z1: L.z0 + 9 });
    pegadas.push({ x0: L.x1 - 9, x1: L.x1, z0: L.z0, z1: L.z0 + 8 });
    rotasExtra.postos.push({ x: L.x1 - 3.8, z: L.z0 + 2.2, giro: Math.PI, acao: 'idle', perfil: 'garcom' });
    rotasExtra.conversas.push({ x: L.x1 + 1.6, z: L.z0 + 4.5 });
    // praça na frente da origem (o resto do quarteirão), prédios só no fundo
    const pr = praca(g, J, ctx, L.x0 + 14, L.z0, L.x1 - 10, L.z0 + 34, (x, z, r) => livreCorredor(x, z, r), rnd);
    reservas.push({ x0: L.x0 + 13.5, x1: L.x1 - 9.5, z0: L.z0 - 0.5, z1: L.z0 + 34.5 });
    rotasExtra.bancos.push(...pr.bancos);
    rotasExtra.corredores.push({ pts: [[L.x0 + 15, L.z0 + 16], [L.x1 - 12, L.z0 + 16]], n: 2 });
    for (const [ax, az, w, d] of pr.canteiros) inst.arvores.push([ax, az, 0.75 + rnd() * 0.2]);
    // banca de jornal e orelhão na calçada da praça
    por(J, 'banca_jornal', {}, L.x0 + 17, L.z0 + 1.8, 0);
    por(J, 'orelhao', {}, L.x0 + 22, L.z0 + 0.9, 0);
    // ponto de ônibus na calçada da avenida (lado da praça), banco virado para a rua
    const px = L.x0 + 9; pontoOnibus = [px, qPerto.z0 + 2.0];
    por(J, 'ponto_onibus', {}, px, qPerto.z0 + 2.2, Math.PI);
    evitarPoste.push({ x: px, z: qPerto.z0 + 2, r: 5 });
    rotasExtra.bancos.push({ x: px, z: qPerto.z0 + 2.5, giro: Math.PI, altura: 0.47 });
    // lado de lá da avenida: mercado com estacionamento, padaria, farmácia e um predinho
    const F = qFrente.lote;
    const mx1 = Math.min(F.x0 + 34, F.x1 - 24);
    const m = mercado(g, J, F.x0, mx1, F.z1 - 20, F.z1, rnd);
    reservas.push({ x0: F.x0 - 0.5, x1: mx1 + 0.5, z0: F.z1 - 43, z1: F.z1 + 0.5 });
    livres.push({ x0: F.x0, x1: mx1, z0: F.z1 - 43, z1: F.z1 }); // estacionamento
    pegadas.push(m.caixa);
    rotasExtra.corredores.push({ pts: [[F.x0 + 6, F.z1 - 18.5], [mx1 - 6, F.z1 - 18.5]], n: 2, v: 0.7 });
    // entrada de carros do estacionamento: guia rebaixada (rampa)
    const lojas = [['loja_padaria', '#f3d9b1'], ['loja_farmacia', '#e8f5e9'], ['loja_mercadinho', '#fff3e0']];
    let lx = mx1 + 4;
    for (const [id, c] of lojas) {
      if (lx + 6.4 > F.x1 - 1) break;
      por(J, id, { v72: true, interior: true, cor: c }, lx + 3.2, F.z1 - 4.8, 0);
      reservas.push({ x0: lx - 0.2, x1: lx + 6.6, z0: F.z1 - 9, z1: F.z1 + 0.5 });
      pegadas.push({ x0: lx, x1: lx + 6.4, z0: F.z1 - 7.8, z1: F.z1 - 0.2 });
      lx += 7.2;
    }
    // quadra do outro lado da rua que cruza (atrás da esquina da frente)
    if (qFrenteL) {
      const Q = qFrenteL.lote; const qx = Q.x0 + 26; const qz = Q.z1 - 18;
      const qd = quadra(g, J, qx, qz, rnd);
      reservas.push(qd.caixa); pegadas.push(qd.caixa); livres.push(qd.caixa);
      rotasExtra.postos.push({ x: qx - 6, z: qz + 2, acao: 'kick_ball', idade: 'crianca', giro: 1.2 }, { x: qx + 4, z: qz - 3, acao: 'play', idade: 'crianca', giro: -2 }, { x: qx + 9, z: qz + 1, acao: 'jump', idade: 'crianca', giro: -1.4 });
    }
    // carros parados na rua que cruza (junto ao meio-fio, de frente para a avenida)
    const coresC = ['#d9473a', '#3d6fb6', '#eceff1', '#455a64', '#f9a825'];
    const carrosP = ['carro_hatch', 'carro_sedan', 'suv', 'carro_hatch'];
    [[rRua.x + rRua.larg / 2 - 1.15, rAv.z + rAv.larg / 2 + 14], [rRua.x + rRua.larg / 2 - 1.15, rAv.z + rAv.larg / 2 + 20], [rRua.x - rRua.larg / 2 + 1.15, rAv.z - rAv.larg / 2 - 16], [rRua.x - rRua.larg / 2 + 1.15, rAv.z - rAv.larg / 2 - 28]].forEach(([x, z], i) => por(J, carrosP[i], { cor: coresC[i], color: coresC[i] }, x, z, x > rRua.x ? Math.PI : 0, Y_ASFALTO));
  } else if (P.praca && qPerto) {
    const L = qPerto.lote;
    const pr = praca(g, J, ctx, Math.max(L.x0, -24), L.z0, Math.min(L.x1, 24), L.z0 + 24, (x, z, r) => livreCorredor(x, z, r), rnd);
    reservas.push({ x0: Math.max(L.x0, -24) - 0.5, x1: Math.min(L.x1, 24) + 0.5, z0: L.z0 - 0.5, z1: L.z0 + 24.5 });
    rotasExtra.bancos.push(...pr.bancos);
    for (const [ax, az] of pr.canteiros) inst.arvores.push([ax, az, 0.75 + rnd() * 0.2]);
    por(J, 'ponto_onibus', {}, -14, qPerto.z0 + 1.6, Math.PI);
    pontoOnibus = [-14, qPerto.z0 + 1.6];
    evitarPoste.push({ x: -14, z: qPerto.z0 + 1.6, r: 5 });
  } else if (qPerto) {
    // bairro: quintal livre na frente da origem
    reservas.push({ x0: -10, x1: 10, z0: qPerto.lote.z0 - 0.5, z1: qPerto.lote.z0 + 22 });
  }
  reservas.push(corredor);

  // ---- ruas ----
  const corCalcada = (q) => (P.lotes === 'casas' ? '#cfcac0' : '#cdc8be');
  const { travessias, canteiros: ilhas } = montarRuas(J, plano, inst, { corCalcada });
  // canteiro central: postes duplos a cada 30 m e árvores entre eles (só até RAIO_POSTE / RAIO_DETALHE)
  inst.postesDuplos = [];
  for (const q of ilhas) {
    for (let x = q.x0 + 4; x < q.x1 - 3; x += 15) {
      if (Math.abs(x) > RAIO_POSTE) continue;
      const k = Math.round((x - q.x0 - 4) / 15);
      if (k % 2 === 0) inst.postesDuplos.push({ x, z: q.cz });
      else if (Math.abs(x) < RAIO_DETALHE && Math.abs(x) > 45) inst.arvores.push([x, q.cz, 0.55 + rnd() * 0.12]); // perto da ação o canteiro fica livre (a câmera olha ao longo dele)
    }
  }
  // ---- prédios por quarteirão ----
  const sobrepoe = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
  const ocupados = [];
  const alturaEm = (x, z) => { const d = Math.hypot(x, z); const [h0, h1] = P.alturas; const ruido = 0.5 + 0.5 * Math.sin(x * 0.013 + 1.3) * Math.cos(z * 0.017 - 0.4); const k = (d < 60 ? 0.55 : 1) * (0.35 + 0.65 * ruido); return h0 + (h1 - h0) * k * (rnd() < P.alto ? 1.6 : 1); };
  for (const q of plano.quarteiroes) {
    const L = q.lote; if (L.x1 - L.x0 < 6 || L.z1 - L.z0 < 6) continue;
    const longe = q.dist > RAIO_DETALHE; const casas = P.lotes === 'casas';
    const prof = casas ? 9 : longe ? 14 : 11 + rnd() * 5;
    // bairro: o miolo do quarteirão é gramado (quintais), 2 cm acima da laje da calçada (sem disputar profundidade)
    if (casas) J.malha((L.x0 + L.x1) / 2, (L.z0 + L.z1) / 2, 'base', MATS.base).caixa('#5f8f45', (L.x0 + L.x1) / 2, Y_CALCADA, (L.z0 + L.z1) / 2, L.x1 - L.x0, 0.02, L.z1 - L.z0, 0, { kTopo: longe ? '#7da35e' : '#6e9c4f' });
    // lado = [eixo, posição da frente, sentido (giro), de, até]
    const lados = [
      { giro: Math.PI, frente: L.z0, de: L.x0, ate: L.x1, eixo: 'x' }, // frente para -Z
      { giro: 0, frente: L.z1, de: L.x0, ate: L.x1, eixo: 'x' }, // frente para +Z
      { giro: -Math.PI / 2, frente: L.x0, de: L.z0 + prof, ate: L.z1 - prof, eixo: 'z' }, // frente para -X
      { giro: Math.PI / 2, frente: L.x1, de: L.z0 + prof, ate: L.z1 - prof, eixo: 'z' }, // frente para +X
    ];
    for (const ld of lados) {
      let u = ld.de;
      while (u < ld.ate - 4) {
        const w = Math.min(ld.ate - u, casas ? 8 + rnd() * 4 : longe ? 16 + rnd() * 14 : 8 + rnd() * 9);
        if (w < 5) break;
        const d = Math.min(prof, (ld.eixo === 'x' ? (L.z1 - L.z0) : (L.x1 - L.x0)) / 2 - 0.3);
        const recuo = casas ? 3.5 : 0;
        let cx; let cz;
        if (ld.eixo === 'x') { cx = u + w / 2; cz = ld.giro === Math.PI ? ld.frente + recuo + d / 2 : ld.frente - recuo - d / 2; } else { cz = u + w / 2; cx = ld.giro === -Math.PI / 2 ? ld.frente + recuo + d / 2 : ld.frente - recuo - d / 2; }
        const ret = ld.eixo === 'x' ? { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 } : { x0: cx - d / 2, x1: cx + d / 2, z0: cz - w / 2, z1: cz + w / 2 };
        const gap = casas ? 2 + rnd() * 2 : rnd() < 0.15 ? 1.5 + rnd() * 3 : 0;
        if (!reservas.some((r) => sobrepoe(r, ret)) && !ocupados.some((r) => sobrepoe(r, { x0: ret.x0 + 0.05, x1: ret.x1 - 0.05, z0: ret.z0 + 0.05, z1: ret.z1 - 0.05 }))) {
          const wF = w - (casas ? 0 : 0.2);
          if (casas) {
            casaBarata(J, cx, cz, wF - 1, d, rnd() < 0.35 ? 2 : 1, ld.giro, rnd);
            // muro baixo na frente (com vão do portão)
            const B = J.malha(cx, cz, 'base', MATS.base); const c = Math.cos(ld.giro); const s = Math.sin(ld.giro);
            const Lc = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
            const [m1x, m1z] = Lc(wF * 0.14, d / 2 + recuo - 0.3); B.caixa('#efe9dc', m1x, Y_CALCADA, m1z, wF * 0.7, 0.9, 0.15, ld.giro);
            const [m2x, m2z] = Lc(-wF * 0.45, d / 2 + recuo - 0.3); B.caixa('#efe9dc', m2x, Y_CALCADA, m2z, wF * 0.1, 0.9, 0.15, ld.giro);
            if (!longe && rnd() < 0.5) { const [ax, az] = Lc(wF * 0.3, d / 2 + 1.7); inst.arvores.push([ax, az, 0.5 + rnd() * 0.15]); }
          } else {
            let n = Math.max(1, Math.round((alturaEm(cx, cz) - 3) / 3));
            const torre = P.torres && !longe && rnd() < 0.35 && q.dist > 50;
            if (torre) n = Math.round(n * 1.6);
            const loja = (!longe && (P.lojas || rnd() < 0.45)) ? TOLDOS[Math.floor(rnd() * TOLDOS.length)] : null;
            predioBarato(J, cx, cz, wF, d, n, ld.giro, rnd, { loja, enfeite: !longe, torre });
          }
          ocupados.push(ret);
          if (q.dist < 160) pegadas.push(ret);
        }
        u += w + gap;
      }
    }
    // árvores no meio da quadra (quintais) e na calçada
    if (!longe && !casas && rnd() < 0.6) {
      const ax = q.cx + (rnd() - 0.5) * 6; const az = q.cz + (rnd() - 0.5) * 6; const ret = { x0: ax - 3, x1: ax + 3, z0: az - 3, z1: az + 3 };
      if (!reservas.some((r) => sobrepoe(r, ret)) && !ocupados.some((r) => sobrepoe(r, ret))) inst.arvores.push([ax, az, 0.9]); // não na quadra, praça ou mercado
    }
  }

  // ---- postes, fios, semáforos, árvores na calçada, placas e bueiros ----
  for (const r of reservas) if (r !== corredor) evitarPoste.push({ x0: r.x0 - 1, x1: r.x1 + 1, z0: r.z0 - 1, z1: r.z1 + 1 });
  montarPostes(J, plano, inst, evitarPoste);
  const sem = { ciclo: 18, verde: 9, amarelo: 1.6 };
  montarSemaforos(g, J, plano, ctx, sem);
  // árvores na calçada: no meio do vão dos postes, a 1,4 m do meio-fio (canteiro quadrado), só até RAIO_DETALHE
  const livreArv = (x, z) => !evitarPoste.some((e) => (e.r ? Math.hypot(x - e.x, z - e.z) < e.r : x > e.x0 && x < e.x1 && z > e.z0 && z < e.z1)) && !travessias.some((t) => Math.hypot(x - t.x, z - t.z) < 22);
  const arvRua = (eixo, rua) => {
    const c0 = eixo === 'x' ? rua.z : rua.x; const cruz = eixo === 'x' ? plano.ruasZ : plano.ruasX;
    for (const lado of [-1, 1]) for (let v = -RAIO_DETALHE + (lado > 0 ? 0 : 15) + 7.5; v < RAIO_DETALHE; v += 30) {
      if (cruz.some((k) => Math.abs(v - (eixo === 'x' ? k.x : k.z)) < k.larg / 2 + R_ESQUINA + 7)) continue;
      if (P.lotes === 'casas' && rnd() < 0.3) continue;
      const off = rua.larg / 2 + 1.25; const x = eixo === 'x' ? v : c0 + lado * off; const z = eixo === 'x' ? c0 + lado * off : v;
      if (Math.hypot(x, z) > RAIO_DETALHE || !livreArv(x, z) || !livreCorredor(x, z, 1)) continue;
      inst.canteiros.push([x, z]); inst.arvores.push([x, z, 0.62 + rnd() * 0.16]);
    }
  };
  for (const r of plano.ruasX) if (Math.abs(r.z) < RAIO_DETALHE) arvRua('x', r);
  for (const r of plano.ruasZ) if (Math.abs(r.x) < RAIO_DETALHE) arvRua('z', r);
  // placas e bueiros perto do centro
  const B0 = (x, z) => J.malha(x, z, 'base', MATS.base);
  for (const rz of plano.ruasZ) {
    if (Math.abs(rz.x) > 170) continue;
    for (const rx of plano.ruasX) {
      if (Math.abs(rx.z) > 130) continue;
      const cx = rz.x; const cz = rx.z;
      const principal = rx.principal && Math.abs(rz.x - P.xRua) < 1;
      // placa com o nome da rua numa esquina; PARE para quem vem da rua menor
      por(J, 'placa_rua', {}, cx - rz.larg / 2 - 1.0, cz + rx.larg / 2 + 1.0, Math.PI / 4);
      if (!principal) {
        const menorX = rx.larg >= rz.larg; // a rua em Z para
        if (menorX) { por(J, 'placa_transito', { tipo: 'pare' }, cx + rz.larg / 2 + 0.9, cz + rx.larg / 2 + 1.1, 0); por(J, 'placa_transito', { tipo: 'pare' }, cx - rz.larg / 2 - 0.9, cz - rx.larg / 2 - 1.1, Math.PI); }
      }
      // bueiro junto ao meio-fio antes de cada faixa (tampa de ferro ao nível do asfalto)
      for (const [bx, bz] of [[cx + rz.larg / 2 - 0.35, cz + rx.larg / 2 + R_ESQUINA + 6], [cx - rz.larg / 2 + 0.35, cz - rx.larg / 2 - R_ESQUINA - 6]]) { const b = B0(bx, bz); b.caixa('#3a3a38', bx, 0, bz, 0.5, Y_ASFALTO + 0.006, 0.9, 0, { kTopo: '#2b2b29' }); for (let k = 0; k < 4; k++) b.chao('#1a1a19', bx - 0.18, bz - 0.36 + k * 0.2, bx + 0.18, bz - 0.3 + k * 0.2, Y_ASFALTO + 0.008); }
    }
  }
  for (const rx of plano.ruasX) if (rx.principal) for (const sx of [-1, 1]) por(J, 'placa_transito', { tipo: 'velocidade', texto: '50' }, sx * 62 + 3, rx.z + sx * (rx.larg / 2 + 0.8), sx > 0 ? 0 : Math.PI);
  // hidrante e lixeiras perto da origem
  if (qPerto) { por(J, 'hidrante', {}, 9.5, qPerto.z0 + 0.8, 0); por(J, 'lixeira', {}, -8.5, qPerto.z0 + 0.9, 0); }
  if (qFrente) por(J, 'lixeira', {}, 4, qFrente.z1 - 0.9, 0);

  // ---- instanciados: postes, luminárias, tampas, canteiros; árvores pela vegetação ----
  const Mx = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const S = new THREE.Vector3(1, 1, 1); const T = new THREE.Vector3(); const Y = new THREE.Vector3(0, 1, 0);
  const instanciado = (geo, mat, lista, f, nome, sombra = true) => {
    if (!lista.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, lista.length);
    lista.forEach((it, i) => { im.setMatrixAt(i, f(it)); });
    im.name = `cidade:${nome}`; im.castShadow = sombra; im.receiveShadow = true; im.userData.mantemSombra = true;
    im.computeBoundingSphere(); g.add(im); return im;
  };
  const mPoste = (p) => Mx.compose(T.set(p.x, Y_CALCADA, p.z), Q.setFromAxisAngle(Y, Math.atan2(-p.nz, p.nx)), S);
  instanciado(geoPoste(), MATS.base, inst.postes, mPoste, 'postes');
  instanciado(geoLuminaria(), matLampada, inst.postes, mPoste, 'luminarias', false);
  const mDuplo = (p) => Mx.compose(T.set(p.x, Y_CALCADA + 0.06, p.z), Q.setFromAxisAngle(Y, Math.PI / 2), S);
  instanciado(geoPosteDuplo(), MATS.base, inst.postesDuplos, mDuplo, 'postes_canteiro');
  instanciado(geoLuminariaDupla(), matLampada, inst.postesDuplos, mDuplo, 'luminarias_canteiro', false);
  instanciado(geoTampa(), compartilhar(new THREE.MeshStandardMaterial({ color: '#4a4a48', roughness: 0.7, metalness: 0.3 })), inst.tampas, ([x, z]) => Mx.compose(T.set(x, 0, z), Q.identity(), S), 'tampas', false);
  instanciado(geoCanteiro(), MATS.base, inst.canteiros, ([x, z]) => Mx.compose(T.set(x, 0, z), Q.identity(), S), 'canteiros', false);
  if (inst.arvores.length) plantar(g, ctx, { especies: ['ipe_amarelo', 'ipe_roxo', 'mangueira', 'ipe_rosa', 'carvalho'], pontos: inst.arvores.map(([x, z, k]) => [x, z, k, rnd() * TAU]), semente: P.semente + 3 });

  J.fechar(g);
  // noite: janelas, postes, vidro das lojas
  ctx.noiteFator = (k) => { MATS.fachada.emissiveIntensity = k * 1.25; MATS.torre.emissiveIntensity = k * 1.1; MATS.vidroLoja.emissiveIntensity = k * 0.9; for (const m of matsPredio.values()) m.emissiveIntensity = k * 1.3; matLampada.emissiveIntensity = 0.15 + k * 2.5; };
  ctx.chao = P.chao;
  ctx.soMontanhas = true; // o anel do horizonte só com as montanhas (prédios e colinas do anel cairiam em cima das ruas)
  ctx.pegadas = [...(ctx.pegadas || []), ...pegadas];
  ctx.cidade = { perfil: nomePerfil, plano, bar: barInfo, pontoOnibus };

  // ---- caminhos da vida ----
  const XV = 300; // trânsito e calçadas até aqui (os carros voltam ao começo da faixa longe, na névoa)
  const zA = rAv.z; const hA = rAv.larg / 2;
  const faixas = [];
  const xParE = rRua.x - rRua.larg / 2 - R_ESQUINA - 2.0 - 1.5 - 1.2; // linha de parada de quem vai +X
  const xParW = rRua.x + rRua.larg / 2 + R_ESQUINA + 2.0 + 1.5 + 1.2;
  if (rAv.faixas >= 4) {
    const cc = (rAv.canteiro || 0) / 2;
    for (const [off0, n] of [[1.75, 5], [5.25, 3]]) {
      const off = off0 + cc;
      faixas.push({ pts: [[-XV, zA + off], [XV, zA + off]], parada: xParE + XV, n });
      faixas.push({ pts: [[XV, zA - off], [-XV, zA - off]], parada: XV - xParW, n });
    }
  } else {
    faixas.push({ pts: [[-XV, zA + hA / 2], [XV, zA + hA / 2]], parada: xParE + XV, n: 6 });
    faixas.push({ pts: [[XV, zA - hA / 2], [-XV, zA - hA / 2]], parada: XV - xParW, n: 6 });
  }
  // ruas paralelas (em X): mão dupla, sem semáforo (preferencial: as ruas em Z têm PARE e não têm trânsito)
  for (const r of plano.ruasX) if (!r.principal && Math.abs(r.z) < 140) {
    faixas.push({ pts: [[-XV, r.z + r.larg / 4], [XV, r.z + r.larg / 4]], n: 2, tipos: ['carro_sedan', 'carro_hatch', 'suv', 'moto', 'picape', 'minivan', 'van_entrega'] });
    faixas.push({ pts: [[XV, r.z - r.larg / 4], [-XV, r.z - r.larg / 4]], n: 2, tipos: ['carro_sedan', 'carro_hatch', 'suv', 'moto', 'picape', 'minivan', 'carro_eletrico'] });
  }
  const calcadas = [
    { pts: [[-XV, zA + hA + rAv.calc * 0.55], [XV, zA + hA + rAv.calc * 0.55]], larg: rAv.calc * 0.6 },
    { pts: [[-XV, zA - hA - rAv.calc * 0.55], [XV, zA - hA - rAv.calc * 0.55]], larg: rAv.calc * 0.6 },
    { pts: [[rRua.x - rRua.larg / 2 - rRua.calc * 0.55, zA - 140], [rRua.x - rRua.larg / 2 - rRua.calc * 0.55, zA + 140]], larg: rRua.calc * 0.6 },
    { pts: [[rRua.x + rRua.larg / 2 + rRua.calc * 0.55, zA - 140], [rRua.x + rRua.larg / 2 + rRua.calc * 0.55, zA + 140]], larg: rRua.calc * 0.6 },
  ];
  const tPrincipal = travessias.find((t) => Math.abs(t.x - rRua.x) < 1);
  ctx.rotas = {
    tipo: 'cidade', semaforo: sem,
    calcadas, pedestres: P.lotes === 'casas' ? 16 : 32,
    faixas,
    travessias: tPrincipal ? [tPrincipal.t[0], tPrincipal.t[2]] : [],
    bancos: rotasExtra.bancos, postos: rotasExtra.postos, corredores: rotasExtra.corredores,
    conversas: [...rotasExtra.conversas, { x: -16, z: rAv.z + hA + 2 }, { x: 40, z: rAv.z - hA - 2.2 }],
    aves: 6, centroAves: [0, -40], raioAves: 30, alturaAves: 26, corAves: '#6d7b8a',
  };
  // o detalhamento automático (engine/detalhes.js) não enxerga chão rente (quadra, estacionamento, asfalto): esses
  // retângulos entram como "pastos" sem bicho (n: 0), que ele já evita e a vida não povoa
  const PERTO = 110;
  for (const r of plano.ruasX) if (Math.abs(r.z) < PERTO) livres.push({ x0: -PERTO, x1: PERTO, z0: r.z - r.larg / 2, z1: r.z + r.larg / 2 });
  for (const r of plano.ruasZ) if (Math.abs(r.x) < PERTO) livres.push({ x0: r.x - r.larg / 2, x1: r.x + r.larg / 2, z0: -PERTO, z1: PERTO });
  ctx.rotas.semRasteira = true; // nem capim do detalhamento: aqui o chão é asfalto e calçada (o verde vem dos canteiros)
  ctx.rotas.pastos = livres.map((q) => ({ x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1, animais: [], n: 0 }));
  if (pontoOnibus) for (const f of faixas) if (f.pts[0][0] < f.pts[1][0] && Math.abs(f.pts[0][1] - zA - (rAv.faixas >= 4 ? 5.25 + (rAv.canteiro || 0) / 2 : hA / 2)) < 0.1) f.pontoOnibus = pontoOnibus[0] + XV;
  return g;
}

// ---------------- ligação: fundo novo e cenários urbanos na V7 ----------------
MUNDOS_V4.cidade_real = (g, ctx) => montarCidadeReal(g, ctx, ctx.v7 ? 'real' : 'real');
V7_URBANO.cidade = (g, ctx) => montarCidadeReal(g, ctx, 'cidade');
V7_URBANO.centro = (g, ctx) => montarCidadeReal(g, ctx, 'centro');
V7_URBANO.bairro = (g, ctx) => montarCidadeReal(g, ctx, 'bairro');
V7_URBANO.rua_comercial = (g, ctx) => montarCidadeReal(g, ctx, 'comercial');
