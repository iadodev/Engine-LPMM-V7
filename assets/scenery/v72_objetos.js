// V7.2 — ELETRODOMÉSTICOS E MÓVEIS OCOS. Com "versao": 7 os ids antigos (geladeira, freezer_horizontal, fogao, forno,
// micro_ondas, microondas, maquina_lavar, armario, armario_<estilo>, guarda_roupa, estante_livros, estante_<estilo>,
// comoda, comoda_<estilo>, caixa_papelao) montam estes modelos (kit.js: MODELOS_V7); V1–V6 seguem com os antigos.
// "bau" é novo (vale em qualquer versão).
// Por que: partido ao meio (deformar "partir_ao_meio"/"lascar") um objeto maciço vira um bloco cheio. Aqui cada um tem
// casca com parede de verdade (geladeira 4,5 cm, papelão 5 mm), forro, prateleiras, gavetas e o que vai dentro (comida,
// garrafas, ovos, roupas, livros, louça). A casca é UMA malha fechada (caixa oca aberta de um lado: parede de fora,
// borda e parede de dentro), então o corte vê um anel/U fino e o miolo fica só na espessura da parede.
// Portas e gavetas abrem com "etapa" (0 fechado → 1 aberto), como a geladeira antiga: {"etapa": [["+0.5", 0], ["+1.5", 1]]}.
// Geladeira: "portas": "baixo" | "cima" | "ambas"; a luz de dentro acende quando a porta abre.
// As peças paradas são juntadas aqui mesmo por material (cor por vértice): poucos desenhos por objeto.
// Casas (v72_casas.js) usam os mesmos ids; quem quiser montar direto: MOVEIS_OCOS_V72[id](grupo, params).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { register, MODELOS_V7, SCENERY } from './kit.js';
import { compartilhar } from '../characters/helpers.js';

const DEG = Math.PI / 180;
const cl = (x) => Math.min(1, Math.max(0, x));
const sm = (x) => x * x * (3 - 2 * x);
const rngDe = (s) => { s = ((s >>> 0) || 1) * 2654435761 >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

// ---------- materiais (compartilhados; a cor vem por vértice) ----------
const DEF_MAT = {
  liso: { roughness: 0.42, metalness: 0.05 }, // esmalte de eletrodoméstico, plástico
  fosco: { roughness: 0.88, metalness: 0 },
  metal: { roughness: 0.3, metalness: 0.6 },
  madeira: { roughness: 0.8, metalness: 0 },
  tecido: { roughness: 1, metalness: 0 },
  comida: { roughness: 0.55, metalness: 0 },
  papelao: { roughness: 0.95, metalness: 0 },
};
const MATS = new Map();
export function materialObjetoV72(nome) {
  let m = MATS.get(nome);
  if (!m) {
    m = nome === 'vidro'
      ? new THREE.MeshStandardMaterial({ name: 'vidro', color: '#d6edf7', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })
      : nome === 'espelho'
        ? new THREE.MeshStandardMaterial({ name: 'espelho', color: '#e3eef5', roughness: 0.06, metalness: 0.85, flatShading: true })
        : new THREE.MeshStandardMaterial({ name: `v72_${nome}`, vertexColors: true, color: '#ffffff', flatShading: true, ...DEF_MAT[nome] });
    MATS.set(nome, compartilhar(m));
  }
  return m;
}
// lâmpada de dentro (cada objeto tem a sua: o brilho muda quando a porta abre)
const materialLampada = (cor = '#fff4d2') => new THREE.MeshStandardMaterial({ name: 'lampada', color: '#fffbe8', emissive: cor, emissiveIntensity: 0.15, roughness: 0.4, flatShading: true });

// ---------- geometria fechada (o corte precisa de malhas fechadas, com as faces para fora) ----------
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const matriz = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4()
  .compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz));

// volume com sinal: < 0 = faces para dentro (vira do avesso)
function volumeSinal(pos) {
  let v = 0;
  for (let i = 0; i < pos.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = pos.subarray(i, i + 9);
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}
function inverterFaces(pos) {
  for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; }
}
// geometria solta (posições, 3 por triângulo) a partir de quadriláteros orientados pela normal esperada
function deQuads(quads) {
  const pos = [];
  const e1 = new THREE.Vector3(); const e2 = new THREE.Vector3(); const n = new THREE.Vector3();
  for (const [a, b, c, d, nn] of quads) {
    e1.subVectors(b, a); e2.subVectors(c, a); n.crossVectors(e1, e2);
    const pts = n.dot(nn) < 0 ? [a, d, c, b] : [a, b, c, d];
    pos.push(...pts[0].toArray(), ...pts[1].toArray(), ...pts[2].toArray(), ...pts[0].toArray(), ...pts[2].toArray(), ...pts[3].toArray());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
// caixa oca aberta numa face: parede de fora, borda (moldura) e parede de dentro, tudo numa malha fechada.
// aberto: 'frente' (+z), 'tras' (−z), 'cima' (+y), 'baixo' (−y). t = espessura da parede.
const EIXOS_ABERTO = { frente: [2, 1], tras: [2, -1], cima: [1, 1], baixo: [1, -1] };
function geoCasca(min, max, t, aberto = 'frente') {
  const [k, s] = EIXOS_ABERTO[aberto] || EIXOS_ABERTO.frente;
  const a = [0, 1, 2].filter((x) => x !== k); // os outros dois eixos
  const P = (va, vb, vk) => { const p = [0, 0, 0]; p[a[0]] = va; p[a[1]] = vb; p[k] = vk; return V3(...p); };
  const N = (i, sg) => { const n = [0, 0, 0]; n[i] = sg; return V3(...n); };
  const [a0, a1] = [min[a[0]], max[a[0]]]; const [b0, b1] = [min[a[1]], max[a[1]]];
  const kAberto = s > 0 ? max[k] : min[k]; const kFundo = s > 0 ? min[k] : max[k];
  const kFundoDentro = kFundo + s * t;
  const ia0 = a0 + t; const ia1 = a1 - t; const ib0 = b0 + t; const ib1 = b1 - t;
  const q = [];
  // fora: fundo e as 4 laterais
  q.push([P(a0, b0, kFundo), P(a1, b0, kFundo), P(a1, b1, kFundo), P(a0, b1, kFundo), N(k, -s)]);
  q.push([P(a0, b0, kFundo), P(a0, b1, kFundo), P(a0, b1, kAberto), P(a0, b0, kAberto), N(a[0], -1)]);
  q.push([P(a1, b0, kFundo), P(a1, b1, kFundo), P(a1, b1, kAberto), P(a1, b0, kAberto), N(a[0], 1)]);
  q.push([P(a0, b0, kFundo), P(a1, b0, kFundo), P(a1, b0, kAberto), P(a0, b0, kAberto), N(a[1], -1)]);
  q.push([P(a0, b1, kFundo), P(a1, b1, kFundo), P(a1, b1, kAberto), P(a0, b1, kAberto), N(a[1], 1)]);
  // borda (moldura) no lado aberto
  q.push([P(a0, b0, kAberto), P(a1, b0, kAberto), P(ia1, ib0, kAberto), P(ia0, ib0, kAberto), N(k, s)]);
  q.push([P(a1, b0, kAberto), P(a1, b1, kAberto), P(ia1, ib1, kAberto), P(ia1, ib0, kAberto), N(k, s)]);
  q.push([P(a1, b1, kAberto), P(a0, b1, kAberto), P(ia0, ib1, kAberto), P(ia1, ib1, kAberto), N(k, s)]);
  q.push([P(a0, b1, kAberto), P(a0, b0, kAberto), P(ia0, ib0, kAberto), P(ia0, ib1, kAberto), N(k, s)]);
  // dentro: fundo e as 4 laterais, viradas para o vão
  q.push([P(ia0, ib0, kFundoDentro), P(ia1, ib0, kFundoDentro), P(ia1, ib1, kFundoDentro), P(ia0, ib1, kFundoDentro), N(k, s)]);
  q.push([P(ia0, ib0, kFundoDentro), P(ia0, ib1, kFundoDentro), P(ia0, ib1, kAberto), P(ia0, ib0, kAberto), N(a[0], 1)]);
  q.push([P(ia1, ib0, kFundoDentro), P(ia1, ib1, kFundoDentro), P(ia1, ib1, kAberto), P(ia1, ib0, kAberto), N(a[0], -1)]);
  q.push([P(ia0, ib0, kFundoDentro), P(ia1, ib0, kFundoDentro), P(ia1, ib0, kAberto), P(ia0, ib0, kAberto), N(a[1], 1)]);
  q.push([P(ia0, ib1, kFundoDentro), P(ia1, ib1, kFundoDentro), P(ia1, ib1, kAberto), P(ia0, ib1, kAberto), N(a[1], -1)]);
  const g = deQuads(q);
  // cor por face: as 5 de fora e a borda = fora; as 5 de dentro = dentro (marcadas para pintar depois)
  g.userData.dentroDe = 9 * 6; // a partir deste vértice (9 quads × 2 triângulos × 3) é parede de dentro
  return g;
}

// ---------- montador: junta as peças por material ----------
export class ObraV72 {
  constructor() { this.baldes = new Map(); this.pilha = [new THREE.Matrix4()]; this.miolo = null; }
  // peças feitas dentro de fn ganham este miolo (cor de dentro da parede no corte)
  comMiolo(cor, fn) { const antes = this.miolo; this.miolo = cor; try { fn(); } finally { this.miolo = antes; } }
  get topo() { return this.pilha[this.pilha.length - 1]; }
  com(m, fn) { this.pilha.push(this.topo.clone().multiply(m)); try { fn(); } finally { this.pilha.pop(); } }
  em(x, y, z, ry, fn) { this.com(matriz(x, y, z, 0, ry || 0, 0), fn); }
  // geo qualquer → sem índice, só posição/normal/cor, no espaço do topo da pilha, faces para fora
  // miolo: cor do recheio da parede quando o objeto é cortado (espuma amarela da geladeira); vai numa malha própria
  por(mat, geo, cor, corDentro = null, m = null, miolo = this.miolo) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const nm of Object.keys(g.attributes)) if (nm !== 'position') g.deleteAttribute(nm);
    g.clearGroups();
    const M = m ? this.topo.clone().multiply(m) : this.topo;
    g.applyMatrix4(M);
    const pos = g.attributes.position.array;
    if (volumeSinal(pos) < 0) inverterFaces(pos);
    g.computeVertexNormals();
    const n = g.attributes.position.count; const cor1 = new THREE.Color(cor); const cor2 = new THREE.Color(corDentro || cor);
    const de = geo.userData?.dentroDe ?? n;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) (i < de ? cor1 : cor2).toArray(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const chave = miolo ? `${mat}#${miolo}` : mat;
    if (!this.baldes.has(chave)) this.baldes.set(chave, []);
    this.baldes.get(chave).push(g);
    return g;
  }
  // caixa pelos cantos
  caixa(mat, cor, x0, y0, z0, x1, y1, z1) {
    return this.por(mat, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), cor, null, matriz((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  }
  // bloco com a base em y, centrado em x/z, girado em y
  bloco(mat, cor, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) {
    return this.por(mat, new THREE.BoxGeometry(w, h, d), cor, null, matriz(x, y, z, rx, ry, rz).multiply(matriz(0, h / 2, 0)));
  }
  // cilindro em pé com a base em y
  cil(mat, cor, r, h, x, y, z, seg = 10, rTopo = r, rx = 0, rz = 0) {
    return this.por(mat, new THREE.CylinderGeometry(rTopo, r, h, seg), cor, null, matriz(x, y, z, rx, 0, rz).multiply(matriz(0, h / 2, 0)));
  }
  // cilindro deitado ao longo de x (ou z), centro em (x, y, z)
  cilX(mat, cor, r, comp, x, y, z, seg = 8) { return this.por(mat, new THREE.CylinderGeometry(r, r, comp, seg), cor, null, matriz(x, y, z, 0, 0, Math.PI / 2)); }
  cilZ(mat, cor, r, comp, x, y, z, seg = 8) { return this.por(mat, new THREE.CylinderGeometry(r, r, comp, seg), cor, null, matriz(x, y, z, Math.PI / 2, 0, 0)); }
  bola(mat, cor, r, x, y, z, sx = 1, sy = 1, sz = 1, det = 1, rx = 0, ry = 0, rz = 0) {
    return this.por(mat, new THREE.IcosahedronGeometry(r, det), cor, null, matriz(x, y, z, rx, ry, rz, sx, sy, sz));
  }
  cone(mat, cor, r, h, x, y, z, seg = 8, rx = 0, ry = 0, rz = 0) {
    return this.por(mat, new THREE.ConeGeometry(r, h, seg), cor, null, matriz(x, y, z, rx, ry, rz));
  }
  // caixa oca (casca) pelos cantos, aberta numa face; corDentro pinta o forro
  casca(mat, cor, corDentro, x0, y0, z0, x1, y1, z1, t, aberto = 'frente') {
    return this.por(mat, geoCasca([x0, y0, z0], [x1, y1, z1], t, aberto), cor, corDentro);
  }
  // prisma: polígono no plano XZ ([[x, z], ...]) extrudado de y0 até y0 + h
  prisma(mat, cor, pts, y0, h, furos = []) {
    const forma = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    for (const f of furos) forma.holes.push(new THREE.Path(f.map(([x, z]) => new THREE.Vector2(x, -z))));
    const g = new THREE.ExtrudeGeometry(forma, { depth: h, bevelEnabled: false, curveSegments: 12 });
    return this.por(mat, g, cor, null, matriz(0, y0, 0, -Math.PI / 2, 0, 0));
  }
  // placa no plano XY (frente +z) com furos, espessura d a partir de z0 (painel com janela redonda, moldura)
  placa(mat, cor, pts, z0, d, furos = []) {
    const forma = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const f of furos) forma.holes.push(new THREE.Path(f.map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(forma, { depth: d, bevelEnabled: false, curveSegments: 16 });
    return this.por(mat, g, cor, null, matriz(0, 0, z0));
  }
  // sólido de revolução em torno de y (perfil [[r, y], ...] que começa e termina no eixo = fechado)
  torno(mat, cor, perfil, x, y, z, seg = 16, rx = 0, ry = 0, rz = 0, corDentro = null) {
    const g = new THREE.LatheGeometry(perfil.map(([r, yy]) => new THREE.Vector2(Math.max(0, r), yy)), seg);
    return this.por(mat, g, cor, corDentro, matriz(x, y, z, rx, ry, rz));
  }
  // junta cada material numa malha e põe em "pai"
  montar(pai, nome = 'v72obj') {
    const out = [];
    for (const [chave, geos] of this.baldes) {
      if (!geos.length) continue;
      const [mat, miolo] = chave.split('#');
      const g = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      const m = new THREE.Mesh(g, materialObjetoV72(mat));
      m.name = `${nome}_${mat}${miolo ? '_parede' : ''}`;
      if (miolo) m.userData.corMiolo = `#${miolo}`; // engine/deformar.js: tampa do corte com esta cor
      m.castShadow = mat !== 'vidro'; m.receiveShadow = true;
      if (mat === 'vidro') m.userData.semSombra = true;
      pai.add(m); out.push(m);
    }
    this.baldes.clear();
    return out;
  }
}

// grupo que gira numa dobradiça (porta) ou corre (gaveta); a obra dele monta dentro
function articulado(pai, nome, x, y, z) { const pv = new THREE.Group(); pv.name = nome; pv.position.set(x, y, z); pai.add(pv); return pv; }
function lampada(pai, x, y, z, w, d, cor = '#fff4d2', alcance = 2.2) {
  const mat = materialLampada(cor);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.022, d), mat); m.name = 'lampada'; m.position.set(x, y - 0.011, z);
  m.castShadow = false; m.userData.semSombra = true; pai.add(m);
  const luz = new THREE.PointLight(cor, 0, alcance, 1.5); luz.position.set(x, y - 0.08, z + d); pai.add(luz);
  return { malha: m, luz, set(q, forca = 1.6) { mat.emissiveIntensity = 0.15 + 1.1 * q; luz.intensity = forca * q; } };
}

// ---------- comida, garrafas e coisas de dentro ----------
const C = {
  branco: '#f7f9fa', ovo: '#f3e4cc', leite: '#fafafa', azul: '#1e88e5', vermelho: '#e53935', laranja: '#fb8c00', amarelo: '#fdd835',
  verde: '#43a047', verdeEsc: '#2e7d32', marrom: '#6d4c41', roxo: '#8e24aa', rosa: '#f48fb1', creme: '#fff3c4', tomate: '#e53935',
};
export function garrafa(o, cor, x, y, z, h = 0.3, r = 0.04, tampa = '#eceff1', mat = 'liso') {
  o.cil(mat, cor, r, h * 0.66, x, y, z, 10);
  o.cil(mat, cor, r, h * 0.16, x, y + h * 0.66, z, 10, r * 0.38);
  o.cil(mat, cor, r * 0.38, h * 0.12, x, y + h * 0.82, z, 8);
  o.cil('liso', tampa, r * 0.42, h * 0.06, x, y + h * 0.94, z, 8);
}
function caixaLeite(o, cor, x, y, z, ry = 0) {
  o.em(x, y, z, ry, () => {
    o.bloco('fosco', C.leite, 0, 0, 0, 0.07, 0.17, 0.07);
    o.bloco('fosco', cor, 0, 0.05, 0.0005, 0.071, 0.06, 0.0715);
    o.por('fosco', new THREE.ConeGeometry(0.0495, 0.04, 4, 1), C.leite, null, matriz(0, 0.19, 0, 0, Math.PI / 4, 0));
  });
}
function pote(o, cor, tampa, x, y, z, r, h, seg = 10) { o.cil('liso', cor, r, h, x, y, z, seg); o.cil('liso', tampa, r * 1.04, h * 0.18, x, y + h, z, seg); }
function ovo(o, x, y, z) { o.bola('comida', C.ovo, 0.021, x, y + 0.027, z, 1, 1.3, 1, 1); }
function maca(o, cor, x, y, z, r = 0.034) { o.bola('comida', cor, r, x, y + r * 0.9, z, 1, 0.9, 1, 1); o.cil('comida', C.marrom, 0.003, 0.018, x, y + r * 1.65, z, 4); }
function queijo(o, x, y, z, ry = 0) {
  o.em(x, y, z, ry, () => o.prisma('comida', '#ffca28', [[0, 0], [0.12, -0.035], [0.12, 0.035]], 0, 0.06));
}
// prato com comida em cima (pudim, bolo, frango)
function prato(o, x, y, z, r = 0.09) { o.cil('liso', '#fafafa', r, 0.012, x, y, z, 14, r * 1.08); }
function pudim(o, x, y, z) { prato(o, x, y, z, 0.085); o.cil('comida', '#e0a040', 0.06, 0.05, x, y + 0.012, z, 12, 0.05); o.cil('comida', '#8d4a12', 0.05, 0.01, x, y + 0.062, z, 12, 0.045); }
function melancia(o, x, y, z) {
  // meia melancia deitada (casca verde, polpa vermelha, sementes)
  o.torno('comida', '#2e7d32', [[0, 0], [0.09, 0.01], [0.115, 0.05], [0.11, 0.075], [0, 0.075]], x, y, z, 12);
  o.cil('comida', '#ef5350', 0.1, 0.006, x, y + 0.074, z, 12);
  for (let i = 0; i < 6; i++) { const a = i * 1.05; o.bola('comida', '#212121', 0.006, x + Math.cos(a) * 0.05, y + 0.081, z + Math.sin(a) * 0.05, 1, 0.5, 1.6, 0); }
}
function cenoura(o, x, y, z, ry) { o.em(x, y, z, ry, () => { o.cone('comida', '#ef6c00', 0.016, 0.16, 0, 0.016, 0, 6, 0, 0, Math.PI / 2); o.cone('comida', C.verde, 0.014, 0.04, -0.095, 0.02, 0, 5, 0, 0, Math.PI / 2); }); }
function alface(o, x, y, z, r = 0.065) { o.bola('comida', '#7cb342', r, x, y + r * 0.85, z, 1, 0.85, 1, 1); o.bola('comida', '#9ccc65', r * 0.75, x + r * 0.2, y + r * 1.1, z, 1, 0.8, 1, 0); }
// roupa dobrada (pilha)
function pilhaRoupa(o, x, y, z, w, d, n, cores, r) {
  let yy = y;
  for (let i = 0; i < n; i++) { const h = 0.035 + r() * 0.02; o.bloco('tecido', cores[i % cores.length], x + (r() - 0.5) * 0.02, yy, z, w * (0.92 + r() * 0.08), h, d * (0.9 + r() * 0.1)); yy += h; }
  return yy;
}
// camisa pendurada num cabide no cano (cabide + corpo + mangas)
function camisa(o, cor, x, y, z, comprida = false, larg = 0.42) {
  const h = comprida ? 1.05 : 0.68;
  o.em(x, y, z, Math.PI / 2, () => {
    o.cilX('metal', '#9e9e9e', 0.004, 0.36, 0, -0.045, 0, 5);
    o.cil('metal', '#9e9e9e', 0.004, 0.05, 0, -0.045, 0, 4);
    o.bloco('tecido', cor, 0, -0.07 - h, 0, larg, h, 0.05);
    for (const s of [-1, 1]) o.bloco('tecido', cor, s * larg * 0.56, -0.07 - h * 0.55, 0, 0.08, h * 0.55, 0.04, 0, 0, s * 0.18);
  });
}
// livros numa prateleira, de xa a xb, apoiados em y; devolve até onde foi
function livros(o, xa, xb, y, z, d, hMax, r, cores, enfeites = true) {
  let x = xa;
  while (x < xb - 0.04) {
    const sorte = r();
    if (enfeites && sorte < 0.07 && x < xb - 0.16) { // vaso ou caixinha entre os livros
      if (r() < 0.5) o.torno('liso', cores[Math.floor(r() * cores.length)], [[0, 0], [0.04, 0], [0.05, 0.06], [0.03, 0.13], [0.035, 0.15], [0, 0.15]], x + 0.06, y, z, 10);
      else o.bloco('madeira', '#8d6e63', x + 0.06, y, z, 0.1, 0.07, d * 0.6);
      x += 0.13; continue;
    }
    const w = 0.022 + r() * 0.03; const h = hMax * (0.68 + r() * 0.3); const cor = cores[Math.floor(r() * cores.length)];
    o.bloco('fosco', cor, x + w / 2, y, z, w, h, d * (0.85 + r() * 0.12));
    o.bloco('fosco', '#fffde7', x + w / 2, y + h * 0.12, z + d * 0.02, w * 0.55, h * 0.06, d * 0.88); // faixa da lombada
    x += w + 0.002;
  }
  return x;
}

// ================= GELADEIRA =================
function geladeiraV72(g, p) {
  const cor = p.cor || '#eceff1'; const forro = '#f4f7f9'; const vidroPrat = '#d4e8ef'; const borda = '#ffffff';
  const W = 0.8; const H = 1.8; const zT = -0.35; const zF = 0.29; const t = 0.045; const pe = 0.03;
  const xi = W / 2 - t; const yDiv = 1.2; const r = rngDe(p.seed ?? 7);
  const o = new ObraV72();
  // corpo: casca aberta na frente (parede de 4,5 cm com espuma), pés e grade de baixo
  const ESPUMA = 'f2d27c'; // poliuretano (amarelado) entre a chapa e o forro
  o.comMiolo(ESPUMA, () => o.casca('liso', cor, forro, -W / 2, pe, zT, W / 2, H, zF, t));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.cil('fosco', '#37474f', 0.022, pe, sx * (W / 2 - 0.05), 0, sz > 0 ? zF - 0.06 : zT + 0.05, 8);
  // divisória do freezer (também casca: a espuma dela aparece no corte)
  o.comMiolo(ESPUMA, () => o.caixa('liso', forro, -xi + 0.001, yDiv, zT + t + 0.001, xi - 0.001, yDiv + 0.05, zF - 0.004));
  // condensador atrás (serpentina preta presa em dois suportes)
  for (let i = 0; i < 7; i++) o.cilX('metal', '#263238', 0.006, W - 0.16, 0, 0.35 + i * 0.16, zT - 0.03, 6);
  for (const sx of [-1, 1]) o.caixa('metal', '#263238', sx * (W / 2 - 0.1) - 0.01, 0.3, zT - 0.037, sx * (W / 2 - 0.1) + 0.01, 1.35, zT);
  // prateleiras de vidro com friso na frente
  const yPrat = [0.4, 0.66, 0.92];
  const zP0 = zT + t + 0.002; const zP1 = 0.17;
  for (const y of yPrat) {
    o.caixa('liso', vidroPrat, -xi + 0.001, y - 0.012, zP0, xi - 0.001, y, zP1);
    o.caixa('liso', borda, -xi + 0.001, y - 0.03, zP1, xi - 0.001, y + 0.006, zP1 + 0.012);
    for (const sx of [-1, 1]) o.caixa('liso', '#e3e9ec', sx > 0 ? xi - 0.012 : -xi, y - 0.03, zP0, sx > 0 ? xi : -xi + 0.012, y - 0.012, zP1); // trilhos
  }
  // gavetas de verdura (cascas abertas em cima) com verdura dentro
  const yG = pe + t + 0.002; const hG = 0.4 - 0.03 - yG - 0.004;
  for (const [xa, xb] of [[-xi + 0.004, -0.004], [0.004, xi - 0.004]]) {
    o.casca('liso', '#cfe6ee', '#e7f3f7', xa, yG, zP0 + 0.004, xb, yG + hG, zP1 - 0.004, 0.006, 'cima');
    o.caixa('liso', borda, xa + 0.06, yG + hG - 0.06, zP1 - 0.004, xb - 0.06, yG + hG - 0.035, zP1 + 0.008); // puxador
  }
  const yf = yG + 0.006;
  alface(o, -0.25, yf, -0.12); alface(o, -0.12, yf, 0.0, 0.055);
  cenoura(o, -0.2, yf, 0.08, 0.4); cenoura(o, -0.27, yf + 0.03, 0.05, -0.2);
  for (const [x, z] of [[0.08, -0.14], [0.16, -0.06], [0.1, 0.05], [0.24, -0.15], [0.26, 0.04]]) maca(o, z > 0 ? C.verde : C.tomate, x, yf, z, 0.036);
  o.bola('comida', '#ffb300', 0.04, 0.2, yf + 0.04, 0.1, 1, 0.9, 1.1, 1); // pimentão
  // prateleira 1: leite, suco, queijo, geleia, ovos na caixinha
  let y = yPrat[0];
  caixaLeite(o, C.azul, -0.26, y, -0.18, 0.2);
  caixaLeite(o, C.vermelho, -0.17, y, -0.2, -0.1);
  o.cil('liso', '#ffe0b2', 0.055, 0.17, -0.02, y, -0.17, 12); o.cil('comida', '#ffa726', 0.05, 0.12, -0.02, y + 0.005, -0.17, 12); o.cil('liso', C.laranja, 0.03, 0.03, -0.02, y + 0.17, -0.17, 8); // jarra de suco
  queijo(o, 0.1, y, -0.05, 0.4);
  pote(o, '#c62828', '#fdd835', 0.25, y, -0.2, 0.04, 0.09); pote(o, '#6a1b9a', '#eceff1', 0.27, y, -0.07, 0.035, 0.08);
  o.bloco('fosco', '#fff8e1', -0.02, y, 0.07, 0.24, 0.03, 0.1); // bandeja de ovos
  for (let i = 0; i < 6; i++) ovo(o, -0.12 + (i % 3) * 0.1 - (i % 3 === 2 ? 0.02 : 0), y + 0.03, 0.045 + Math.floor(i / 3) * 0.05);
  // prateleira 2: pudim, panela, iogurtes, manteiga
  y = yPrat[1];
  pudim(o, -0.22, y, -0.1);
  o.cil('metal', '#b0bec5', 0.1, 0.11, 0.06, y, -0.15, 14); o.cil('metal', '#90a4ae', 0.104, 0.012, 0.06, y + 0.11, -0.15, 14); o.cil('metal', '#455a64', 0.012, 0.025, 0.06, y + 0.122, -0.15, 6); // panela com tampa
  for (let i = 0; i < 4; i++) pote(o, ['#f8bbd0', '#fff59d', '#c5e1a5', '#f8bbd0'][i], '#ffffff', 0.22 + (i % 2) * 0.07, y, 0.0 + Math.floor(i / 2) * 0.07, 0.03, 0.065, 8);
  o.bloco('fosco', '#fff59d', -0.1, y, 0.08, 0.11, 0.045, 0.07); // manteiga
  // prateleira 3: melancia, potes de sobra, frutas na tigela
  y = yPrat[2];
  melancia(o, -0.2, y, -0.12);
  o.bloco('liso', '#e1f5fe', 0.12, y, -0.17, 0.2, 0.08, 0.14); o.bloco('liso', '#4fc3f7', 0.12, y + 0.08, -0.17, 0.205, 0.014, 0.145); // pote com tampa
  o.bloco('comida', '#a1887f', 0.12, y + 0.005, -0.17, 0.17, 0.06, 0.11); // a sobra dentro (aparece no corte)
  o.torno('liso', '#fff3e0', [[0, 0], [0.05, 0], [0.085, 0.05], [0.078, 0.052], [0, 0.012]], 0.12, y, 0.06, 12); // tigela
  for (const [dx, dz, c] of [[-0.03, 0, C.laranja], [0.03, 0.01, C.amarelo], [0, -0.03, C.vermelho]]) o.bola('comida', c, 0.03, 0.12 + dx, y + 0.045, 0.06 + dz, 1, 1, 1, 1);
  // freezer: forminhas de gelo, caixas congeladas, pote de sorvete, prateleira aramada
  const yFz = yDiv + 0.05;
  o.caixa('metal', '#cfd8dc', -xi + 0.001, 1.5, zP0, xi - 0.001, 1.508, 0.15);
  for (let i = 0; i < 2; i++) { o.bloco('liso', '#b3e5fc', -0.18 + i * 0.005, yFz + i * 0.03, -0.12, 0.26, 0.03, 0.11); for (let k = 0; k < 4; k++) o.bloco('liso', '#e1f5fe', -0.27 + k * 0.06 + i * 0.005, yFz + i * 0.03 + 0.03, -0.12, 0.045, 0.006, 0.09); }
  o.bloco('fosco', '#1565c0', 0.16, yFz, -0.18, 0.22, 0.07, 0.15, 0.1); o.bloco('fosco', '#c62828', 0.15, yFz + 0.07, -0.18, 0.18, 0.06, 0.13, -0.15);
  o.cil('liso', '#fff8e1', 0.075, 0.12, 0.1, yFz, 0.04, 12); o.cil('liso', '#8d6e63', 0.078, 0.02, 0.1, yFz + 0.12, 0.04, 12); // sorvete
  o.bloco('fosco', '#43a047', -0.18, 1.508, -0.12, 0.2, 0.05, 0.15, 0.2); o.bloco('fosco', '#ffb300', 0.14, 1.508, -0.12, 0.14, 0.1, 0.1);
  // gelo (cristais na parede do freezer)
  for (let i = 0; i < 10; i++) o.bola('liso', '#e8f6fb', 0.012 + r() * 0.01, -xi + 0.004, 1.3 + r() * 0.4, -0.25 + r() * 0.4, 0.5, 1, 1, 0);
  o.montar(g, 'geladeira');
  // luz de dentro (embaixo da divisória)
  const luz = lampada(g, 0, yDiv, -0.05, 0.16, 0.08, '#eaf6ff', 2.4);
  // portas: dobradiça na quina da frente à esquerda; bandejas de porta do lado de dentro
  const portas = [];
  const fazPorta = (nome, y0, y1, bandejas) => {
    const pv = articulado(g, nome, -W / 2, 0, zF + 0.06);
    const op = new ObraV72();
    op.comMiolo(ESPUMA, () => op.caixa('liso', cor, 0, y0, -0.054, W, y1, 0));
    const e = 0.012; const b = 0.04; // borracha de vedação (moldura) e o forro da porta dentro dela
    op.placa('fosco', '#b0bec5', [[e, y0 + e], [W - e, y0 + e], [W - e, y1 - e], [e, y1 - e]], -0.06, 0.006, [[[b, y0 + b], [W - b, y0 + b], [W - b, y1 - b], [b, y1 - b]]]);
    op.caixa('liso', forro, b + 0.001, y0 + b + 0.001, -0.06, W - b - 0.001, y1 - b - 0.001, -0.054);
    const yPx = (y0 + y1) / 2;
    op.caixa('metal', '#90a4ae', W - 0.075, yPx - 0.16, 0.025, W - 0.05, yPx + 0.16, 0.045); // puxador
    for (const s of [-1, 1]) op.caixa('metal', '#90a4ae', W - 0.072, yPx + s * 0.14 - 0.012, 0, W - 0.053, yPx + s * 0.14 + 0.012, 0.025);
    for (const b of bandejas) {
      const zb0 = -0.06 - 0.095; const zb1 = -0.06;
      op.casca('liso', '#e9f2f5', '#f6fafb', 0.07, b.y, zb0, W - 0.07, b.y + 0.1, zb1, 0.006, 'cima');
      op.caixa('liso', '#ffffff', 0.07, b.y + 0.07, zb0 - 0.002, W - 0.07, b.y + 0.1, zb0 + 0.006);
      const yb = b.y + 0.006; const zc = (zb0 + zb1) / 2;
      b.encher(op, yb, zc);
    }
    op.montar(pv, nome);
    portas.push(pv);
    return pv;
  };
  const baixo = fazPorta('porta_baixo', pe, yDiv + 0.015, [
    { y: 0.22, encher: (op, yb, zc) => { garrafa(op, '#2e7d32', 0.16, yb, zc, 0.33, 0.042, '#c62828'); garrafa(op, '#5d4037', 0.27, yb, zc, 0.33, 0.042); garrafa(op, '#e1f5fe', 0.4, yb, zc, 0.3, 0.04, C.azul); op.bloco('fosco', '#fafafa', 0.55, yb, zc, 0.075, 0.24, 0.075); op.bloco('fosco', C.azul, 0.55, yb + 0.07, zc + 0.0005, 0.076, 0.06, 0.0755); } },
    { y: 0.62, encher: (op, yb, zc) => { garrafa(op, C.vermelho, 0.16, yb, zc, 0.2, 0.03, '#fafafa'); garrafa(op, C.amarelo, 0.24, yb, zc, 0.2, 0.03, C.vermelho); pote(op, '#fff8e1', '#1e88e5', 0.36, yb, zc, 0.035, 0.11); pote(op, '#33691e', '#fdd835', 0.46, yb, zc, 0.035, 0.12); garrafa(op, '#ff8f00', 0.58, yb, zc, 0.22, 0.032, '#424242'); } },
    { y: 0.98, encher: (op, yb, zc) => { op.bloco('liso', '#ffffff', 0.4, yb, zc, 0.5, 0.025, 0.07); for (let i = 0; i < 8; i++) ovo(op, 0.19 + i * 0.06, yb + 0.02, zc); } },
  ]);
  const cima = fazPorta('porta_cima', yDiv + 0.025, H, [
    { y: 1.32, encher: (op, yb, zc) => { op.bloco('fosco', '#e1f5fe', 0.25, yb, zc, 0.16, 0.09, 0.07); for (let i = 0; i < 3; i++) op.bloco('fosco', [C.rosa, '#ffcc80', '#a5d6a7'][i], 0.45 + i * 0.08, yb, zc, 0.06, 0.12, 0.06); } },
  ]);
  const qual = p.portas || 'baixo';
  const set = (q) => {
    const a = sm(cl(q)) * 1.8;
    baixo.rotation.y = qual === 'cima' ? 0 : -a;
    cima.rotation.y = qual === 'baixo' ? 0 : -a * 0.95;
    luz.set(qual === 'cima' ? 0 : cl(q * 3));
  };
  // a serpentina fica dentro da pegada da V6 (z -0.35 a 0.455): encosta na parede sem entrar nela
  for (const f of g.children) f.position.z += -0.35 - (zT - 0.037);
  set(p.progress ?? 0);
  g.userData.setProgress = set;
  g.userData.mexem = [...portas, luz.malha];
  g.userData.ocoV72 = true;
}

// ================= FREEZER HORIZONTAL =================
function freezerHorizontalV72(g, p) {
  const cor = p.principal || p.cor || '#eceff1'; const forro = '#e8eef1';
  const W = 1.5; const H = 0.8; const D = 0.72; const t = 0.06; const r = rngDe(11);
  const o = new ObraV72();
  o.casca('fosco', '#37474f', '#455a64', -W / 2 + 0.03, 0, -D / 2 + 0.03, W / 2 - 0.03, 0.07, D / 2 - 0.03, 0.02, 'baixo'); // rodapé (oco)
  o.comMiolo('f2d27c', () => o.casca('liso', cor, forro, -W / 2, 0.07, -D / 2, W / 2, H, D / 2, t, 'cima'));
  for (const s of [-1, 1]) { o.caixa('liso', '#1e88e5', -W / 2, 0.5, s > 0 ? D / 2 : -D / 2 - 0.003, W / 2, 0.6, s > 0 ? D / 2 + 0.003 : -D / 2); o.caixa('liso', '#1e88e5', s > 0 ? W / 2 : -W / 2 - 0.003, 0.5, -D / 2 - 0.003, s > 0 ? W / 2 + 0.003 : -W / 2, 0.6, D / 2 + 0.003); } // faixa azul (por fora)
  for (const s of [-1, 1]) o.caixa('liso', '#cfd8dc', 0, H, s > 0 ? D / 2 - 0.04 : -D / 2, W / 2, H + 0.022, s > 0 ? D / 2 : -D / 2 + 0.04); // trilhos da tampa de cima
  o.caixa('fosco', '#90a4ae', 0.35, 0.12, D / 2, 0.65, 0.2, D / 2 + 0.008); // grade do motor
  o.caixa('liso', '#fafafa', -0.15, 0.52, D / 2 + 0.003, 0.15, 0.58, D / 2 + 0.008); // marca
  // cestos aramados com sorvetes, picolés e congelados
  const yF = 0.07 + t + 0.002; const xi = W / 2 - t; const zi = D / 2 - t;
  o.casca('metal', '#b0bec5', '#cfd8dc', -xi + 0.01, yF + 0.25, -zi + 0.01, -0.02, yF + 0.45, zi - 0.01, 0.008, 'cima');
  const cores = [C.rosa, '#8d6e63', '#fff59d', '#a5d6a7', '#ce93d8', '#ffcc80'];
  for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) { const x = -xi + 0.12 + i * 0.16; const z = -0.12 + k * 0.24; o.cil('liso', cores[(i + k) % 6], 0.065, 0.11, x, yF + 0.258, z, 12); o.cil('liso', '#fafafa', 0.068, 0.015, x, yF + 0.368, z, 12); }
  // embaixo (fundo): caixas de picolé e pacotes
  for (let i = 0; i < 9; i++) { const x = -xi + 0.1 + (i % 5) * 0.27 + r() * 0.03; const z = -0.15 + Math.floor(i / 5) * 0.3; o.bloco('fosco', cores[i % 6], x, yF, z, 0.2, 0.08 + r() * 0.08, 0.16, r() * 0.3 - 0.15); }
  for (let i = 0; i < 6; i++) { const x = 0.1 + i * 0.1; o.bloco('fosco', [C.azul, C.vermelho, C.amarelo][i % 3], x, yF + 0.17, -0.1 + (i % 2) * 0.2, 0.08, 0.03, 0.2, 0, 0.3, 0); }
  for (let i = 0; i < 4; i++) o.bloco('fosco', '#e3f2fd', 0.15 + i * 0.13, yF, 0.2, 0.1, 0.17, 0.1, r() * 0.4);
  o.montar(g, 'freezer');
  // tampas de vidro de correr (moldura + vidro), a de cima corre por cima da outra
  const tampas = [];
  for (const [i, x0, y] of [[0, -W / 2, H], [1, 0, H + 0.022]]) {
    const pv = articulado(g, `tampa_${i}`, x0, y, 0);
    const ot = new ObraV72();
    ot.caixa('liso', '#cfd8dc', 0, 0, -D / 2, W / 2, 0.022, -D / 2 + 0.04); ot.caixa('liso', '#cfd8dc', 0, 0, D / 2 - 0.04, W / 2, 0.022, D / 2);
    ot.caixa('liso', '#cfd8dc', 0, 0, -D / 2 + 0.04, 0.04, 0.022, D / 2 - 0.04); ot.caixa('liso', '#cfd8dc', W / 2 - 0.04, 0, -D / 2 + 0.04, W / 2, 0.022, D / 2 - 0.04);
    ot.caixa('vidro', '#ffffff', 0.041, 0.006, -D / 2 + 0.041, W / 2 - 0.041, 0.014, D / 2 - 0.041);
    ot.caixa('fosco', '#455a64', i ? 0.04 : W / 2 - 0.1, 0.022, -0.1, i ? 0.1 : W / 2 - 0.04, 0.032, 0.1); // pegador
    ot.montar(pv, `tampa_${i}`); tampas.push(pv);
  }
  const set = (q) => { tampas[1].position.x = -sm(cl(q)) * (W / 2 - 0.06); };
  set(p.progress ?? 0);
  g.userData.setProgress = set; g.userData.mexem = tampas; g.userData.ocoV72 = true;
}

// ================= FOGÃO (forno com grades) =================
function bocas(o, y, chamas, acesas, alvo) {
  [[-0.18, -0.15], [0.18, -0.15], [-0.18, 0.13], [0.18, 0.13]].forEach(([x, z], i) => {
    o.cil('metal', '#455a64', 0.07, 0.015, x, y, z, 12); o.cil('metal', '#263238', 0.04, 0.012, x, y + 0.015, z, 10);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; o.bloco('metal', '#212121', x + Math.cos(a) * 0.065, y, z + Math.sin(a) * 0.065, 0.014, 0.04, 0.014); } // pés da grade
    o.caixa('metal', '#212121', x - 0.11, y + 0.04, z - 0.007, x + 0.11, y + 0.052, z + 0.007);
    o.caixa('metal', '#212121', x - 0.007, y + 0.04, z - 0.11, x + 0.007, y + 0.052, z + 0.11);
    if (i < acesas) for (let k = 0; k < 6; k++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.05, 5), materialChama());
      c.position.set(x + Math.cos(k) * 0.05, y + 0.052, z + Math.sin(k) * 0.05); c.userData.semSombra = true; c.castShadow = false;
      alvo.add(c); chamas.push(c);
    }
  });
}
let _chama = null;
const materialChama = () => (_chama ||= compartilhar(new THREE.MeshStandardMaterial({ color: '#42a5f5', emissive: '#42a5f5', emissiveIntensity: 1.5, flatShading: true })));
// forno (cavidade com grades, luz e uma assadeira); devolve a porta (dobradiça embaixo) e a luz
function cavidadeForno(g, o, x0, y0, z0, x1, y1, z1, cor, prefixo, comida = 'frango') {
  const t = 0.035; const forro = '#37474f';
  o.comMiolo('e8dcb0', () => o.casca('metal', cor, forro, x0, y0, z0, x1, y1, z1, t)); // lã de vidro entre as chapas
  const xi0 = x0 + t + 0.002; const xi1 = x1 - t - 0.002; const zi0 = z0 + t + 0.002; const zi1 = z1 - 0.03;
  const hY = y1 - y0 - 2 * t;
  for (const f of [0.3, 0.62]) {
    const y = y0 + t + hY * f;
    for (const s of [-1, 1]) o.caixa('metal', '#90a4ae', s < 0 ? x0 + t : x1 - t - 0.008, y - 0.016, zi0, s < 0 ? x0 + t + 0.008 : x1 - t, y - 0.01, zi1); // trilhos na parede
    // grade: moldura e varetas
    o.caixa('metal', '#cfd8dc', xi0, y - 0.01, zi0, xi1, y, zi0 + 0.01); o.caixa('metal', '#cfd8dc', xi0, y - 0.01, zi1 - 0.01, xi1, y, zi1);
    for (let k = 0; k <= 8; k++) { const x = xi0 + 0.005 + (xi1 - xi0 - 0.01) * k / 8; o.caixa('metal', '#cfd8dc', x - 0.003, y - 0.008, zi0 + 0.01, x + 0.003, y - 0.002, zi1 - 0.01); }
  }
  // assadeira com comida na grade de baixo
  const yA = y0 + t + hY * 0.3; const xc = (x0 + x1) / 2; const zc = (zi0 + zi1) / 2;
  o.casca('metal', '#78909c', '#90a4ae', xc - 0.17, yA, zc - 0.12, xc + 0.17, yA + 0.04, zc + 0.12, 0.006, 'cima');
  if (comida === 'frango') { o.bola('comida', '#c77c2e', 0.09, xc, yA + 0.075, zc, 1.15, 0.72, 0.9, 1); for (const s of [-1, 1]) o.bola('comida', '#b86b22', 0.03, xc + 0.09, yA + 0.05, zc + s * 0.05, 1.6, 0.8, 0.8, 0); for (let i = 0; i < 5; i++) o.bola('comida', ['#ffb74d', '#8bc34a'][i % 2], 0.022, xc - 0.12 + i * 0.05, yA + 0.028, zc + (i % 2 ? 0.08 : -0.08), 1, 0.8, 1, 0); }
  else if (comida === 'bolo') { o.cil('metal', '#78909c', 0.1, 0.06, xc, yA + 0.006, zc, 14); o.cil('comida', '#e2a457', 0.094, 0.07, xc, yA + 0.012, zc, 14, 0.085); }
  else if (comida === 'pizza') { o.cil('comida', '#e9b26b', 0.13, 0.016, xc, yA + 0.006, zc, 16); o.cil('comida', '#e53935', 0.115, 0.006, xc, yA + 0.022, zc, 16); for (let i = 0; i < 7; i++) o.bola('comida', i % 2 ? '#fff59d' : '#b71c1c', 0.016, xc + Math.cos(i) * 0.07, yA + 0.03, zc + Math.sin(i * 1.7) * 0.07, 1, 0.4, 1, 0); }
  const luz = lampada(g, x0 + t + 0.05, y1 - t, z0 + t + 0.05, 0.05, 0.05, '#ffb74d', 1.4);
  // porta: dobradiça embaixo, abre para a frente/baixo; vidro escuro na janela
  const pv = articulado(g, `porta_${prefixo}`, 0, y0, z1);
  const op = new ObraV72();
  const w = x1 - x0; const h = y1 - y0; const xm = (x0 + x1) / 2;
  const mold = [[x0, 0], [x1, 0], [x1, h], [x0, h]]; const jan = [[x0 + 0.08, 0.1], [x1 - 0.08, 0.1], [x1 - 0.08, h - 0.12], [x0 + 0.08, h - 0.12]];
  op.placa('metal', '#263238', mold, 0, 0.035, [jan]);
  op.caixa('vidro', '#ffffff', x0 + 0.081, 0.101, 0.01, x1 - 0.081, h - 0.121, 0.025);
  op.caixa('metal', '#b0bec5', xm - w * 0.36, h - 0.07, 0.07, xm + w * 0.36, h - 0.05, 0.09); // puxador
  for (const s of [-1, 1]) op.caixa('metal', '#b0bec5', xm + s * w * 0.32 - 0.01, h - 0.07, 0.035, xm + s * w * 0.32 + 0.01, h - 0.05, 0.07);
  op.montar(pv, `porta_${prefixo}`);
  return { porta: pv, luz };
}
function fogaoV72(g, p) {
  const W = 0.75; const H = 0.85; const D = 0.65; const branco = '#eceff1';
  const o = new ObraV72();
  const zT = -D / 2; const zF = D / 2 - 0.035; // a porta do forno fica na frente
  // corpo: casca aberta na frente (o forno), tampa de cima e painel de botões por cima da porta
  const yF0 = 0.1; const yF1 = 0.66;
  o.casca('fosco', '#37474f', '#455a64', -W / 2 + 0.02, 0, zT + 0.02, W / 2 - 0.02, yF0 - 0.02, zF - 0.02, 0.012, 'frente'); o.caixa('liso', '#e0e0e0', -W / 2 + 0.02, 0.005, zF - 0.02, W / 2 - 0.02, yF0 - 0.02, zF); // gaveta de baixo
  o.caixa('liso', branco, -W / 2, yF0 - 0.02, zF - 0.02, W / 2, yF0, zF); // friso
  const { porta, luz } = cavidadeForno(g, o, -W / 2, yF0, zT, W / 2, yF1, zF, branco, 'forno', p.comida || 'frango');
  o.casca('liso', branco, '#cfd8dc', -W / 2, yF1, zT, W / 2, H - 0.01, zF, 0.02, 'cima'); // caixa dos queimadores (oca)
  o.caixa('liso', '#e0e0e0', -W / 2, yF1, zF, W / 2, H - 0.01, zF + 0.035); // painel dos botões
  for (let i = 0; i < 4; i++) { o.cilZ('liso', '#263238', 0.022, 0.03, -0.24 + i * 0.16, (yF1 + H) / 2, zF + 0.05, 10); o.caixa('liso', '#fafafa', -0.244 + i * 0.16, (yF1 + H) / 2 + 0.006, zF + 0.065, -0.236 + i * 0.16, (yF1 + H) / 2 + 0.02, zF + 0.066); }
  o.caixa('liso', '#1b1b1b', -W / 2, H - 0.012, zT, W / 2, H, zF + 0.035); // mesa de vidro preta
  o.caixa('liso', branco, -W / 2, H, zT, W / 2, H + 0.14, zT + 0.03); // espelho de trás
  const chamas = [];
  bocas(o, H, chamas, p.acesas ?? 2, g);
  o.montar(g, 'fogao');
  const set = (q) => { porta.rotation.x = sm(cl(q)) * 85 * DEG; luz.set(cl(q * 3), 0.8); };
  set(p.progress ?? 0);
  g.userData.setProgress = set;
  g.userData.update = (t) => chamas.forEach((c, i) => { c.scale.y = 1 + 0.3 * Math.sin(t * 25 + i); });
  g.userData.mexem = [porta, luz.malha, ...chamas];
  g.userData.ocoV72 = true;
}

// ================= FORNO DE PAREDE (no gabinete de madeira) =================
function fornoV72(g, p) {
  const mad = '#a9743f'; const o = new ObraV72();
  const W = 0.8; const D = 0.62;
  // gabinete de baixo: casca de madeira com prateleira e panelas, duas portas
  o.casca('madeira', mad, '#c69c6d', -W / 2, 0, -D / 2, W / 2, 0.8, D / 2 - 0.02, 0.02);
  o.caixa('madeira', '#c69c6d', -W / 2 + 0.021, 0.38, -D / 2 + 0.021, W / 2 - 0.021, 0.4, D / 2 - 0.03);
  o.cil('metal', '#b0bec5', 0.12, 0.13, -0.17, 0.4, -0.05, 14); o.cil('metal', '#90a4ae', 0.1, 0.1, 0.16, 0.4, -0.05, 14); o.cil('metal', '#78909c', 0.105, 0.012, 0.16, 0.5, -0.05, 14);
  o.cil('metal', '#455a64', 0.14, 0.03, 0.0, 0.02, -0.02, 16);
  const yO0 = 0.8; const yO1 = 1.4;
  const { porta, luz } = cavidadeForno(g, o, -0.35, yO0, -0.3, 0.35, yO1, 0.265, '#37474f', 'forno', p.comida || 'bolo');
  o.caixa('liso', '#263238', -0.35, yO1, -0.3, 0.35, yO1 + 0.08, 0.3); // painel
  for (let i = 0; i < 3; i++) o.cilZ('liso', '#b0bec5', 0.018, 0.02, -0.2 + i * 0.2, yO1 + 0.04, 0.31, 10);
  for (const s of [-1, 1]) { // portas do gabinete (fechadas)
    o.caixa('madeira', mad, s < 0 ? -W / 2 : 0.002, 0.01, D / 2 - 0.02, s < 0 ? -0.002 : W / 2, 0.79, D / 2);
    o.caixa('metal', '#5d4037', s * 0.045 - 0.008, 0.55, D / 2, s * 0.045 + 0.008, 0.7, D / 2 + 0.015);
  }
  o.montar(g, 'forno');
  const aceso = p.aceso !== false;
  const set = (q) => { porta.rotation.x = sm(cl(q)) * 85 * DEG; luz.set(aceso ? 1 : cl(q * 3), aceso ? 1.2 : 0.8); };
  set(p.progress ?? 0);
  g.userData.setProgress = set;
  g.userData.mexem = [porta, luz.malha];
  g.userData.ocoV72 = true;
}

// ================= MICRO-ONDAS =================
function microOndasV72(g, p) {
  const W = 0.55; const H = 0.32; const D = 0.38; const branco = p.principal || '#eceff1';
  const o = new ObraV72();
  const zF = D / 2 - 0.03; const xDiv = 0.12; const t = 0.02; const y0 = 0.012;
  o.com(matriz(0, y0, 0), () => {
  o.casca('liso', branco, '#f5f0e1', -W / 2, 0, -D / 2, W / 2, H - y0, zF, t);
  o.caixa('liso', '#cfd8dc', xDiv, t, -D / 2 + t + 0.001, xDiv + 0.015, H - y0 - t, zF); // divisória do painel
  o.caixa('liso', '#263238', xDiv + 0.015, t, zF - 0.012, W / 2 - t, H - y0 - t, zF); // painel
  o.caixa('liso', '#1b5e20', xDiv + 0.04, H - y0 - 0.09, zF, W / 2 - 0.04, H - y0 - 0.05, zF + 0.004); // visor
  for (let i = 0; i < 6; i++) o.caixa('liso', '#90a4ae', xDiv + 0.04 + (i % 2) * 0.05, 0.08 + Math.floor(i / 2) * 0.045, zF, xDiv + 0.075 + (i % 2) * 0.05, 0.11 + Math.floor(i / 2) * 0.045, zF + 0.006);
  });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.cil('fosco', '#212121', 0.014, y0, sx * (W / 2 - 0.05), 0, sz * (D / 2 - 0.06), 6);
  o.montar(g, 'micro');
  // prato que gira com uma tigela de comida
  const xC = (-W / 2 + t + xDiv) / 2;
  const prato = articulado(g, 'prato', xC, y0 + t + 0.012, -0.02);
  const opr = new ObraV72();
  opr.cil('fosco', '#455a64', 0.02, 0.012, 0, -0.012, 0, 8);
  opr.cil('liso', '#f5f5f5', 0.13, 0.008, 0, 0, 0, 18);
  opr.torno('liso', '#ffcc80', [[0, 0], [0.04, 0], [0.065, 0.055], [0.058, 0.057], [0, 0.012]], 0, 0.008, 0, 12);
  opr.cil('comida', '#e57373', 0.055, 0.03, 0, 0.02, 0, 12);
  opr.montar(prato, 'prato');
  const luz = lampada(g, xC, H - t, -0.1, 0.06, 0.04, '#fff59d', 1);
  const Hc = H - y0;
  // porta com vidro (dobradiça na esquerda)
  const pv = articulado(g, 'porta', -W / 2, y0, zF);
  const op = new ObraV72(); const wP = xDiv + W / 2;
  op.placa('liso', '#263238', [[0, 0.003], [wP, 0.003], [wP, Hc - 0.003], [0, Hc - 0.003]], 0, 0.03, [[[0.04, 0.05], [wP - 0.05, 0.05], [wP - 0.05, Hc - 0.05], [0.04, Hc - 0.05]]]);
  op.caixa('vidro', '#ffffff', 0.041, 0.051, 0.01, wP - 0.051, Hc - 0.051, 0.02);
  op.caixa('liso', '#b0bec5', wP - 0.035, 0.06, 0.03, wP - 0.015, Hc - 0.06, 0.045);
  op.montar(pv, 'porta');
  const ligado = p.ligado !== false;
  const set = (q) => { pv.rotation.y = -sm(cl(q)) * 1.7; luz.set(ligado ? 1 : cl(q * 3), 0.7); };
  set(p.progress ?? 0);
  g.userData.setProgress = set;
  if (ligado) g.userData.update = (tt) => { prato.rotation.y = tt * 1.5; };
  g.userData.mexem = [prato, pv, luz.malha];
  g.userData.ocoV72 = true;
}

// ================= MÁQUINA DE LAVAR (tambor) =================
function maquinaLavarV72(g, p) {
  const W = 0.65; const H = 0.85; const D = 0.6; const branco = '#eceff1'; const t = 0.02;
  const r = new THREE.Group(); r.name = 'corpo'; g.add(r);
  const o = new ObraV72();
  const zF = D / 2 - 0.02; const yC = 0.42; const R = 0.2;
  o.casca('liso', branco, '#dfe5e8', -W / 2, 0.02, -D / 2, W / 2, H, zF, t);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.cil('fosco', '#455a64', 0.025, 0.02, sx * (W / 2 - 0.05), 0, sz * (D / 2 - 0.06), 8);
  // painel da frente com o furo redondo da porta (anel de verdade no corte)
  const circ = (cx, cy, rr, n = 24) => Array.from({ length: n }, (_, i) => [cx + Math.cos(-i / n * Math.PI * 2) * rr, cy + Math.sin(-i / n * Math.PI * 2) * rr]);
  o.placa('liso', branco, [[-W / 2, 0.02], [W / 2, 0.02], [W / 2, H - 0.13], [-W / 2, H - 0.13]], zF, 0.02, [circ(0, yC, R + 0.02)]);
  // boca de borracha ligando o painel ao tambor (anel)
  o.torno('fosco', '#546e7a', [[R - 0.004, 0], [R + 0.0195, 0], [R + 0.0195, 0.065], [R - 0.004, 0.065], [R - 0.004, 0]], 0, yC, zF - 0.05, 24, Math.PI / 2, 0, 0);
  // painel de cima: botões, visor e gaveta de sabão
  o.caixa('liso', '#cfd8dc', -W / 2, H - 0.13, zF, W / 2, H - 0.01, zF + 0.02);
  o.cilZ('liso', '#90a4ae', 0.035, 0.03, 0.17, H - 0.07, zF + 0.035, 14);
  o.caixa('liso', '#263238', -0.02, H - 0.1, zF + 0.02, 0.1, H - 0.05, zF + 0.024);
  o.caixa('liso', '#fafafa', -W / 2 + 0.03, H - 0.115, zF + 0.02, -0.06, H - 0.03, zF + 0.03); // frente da gaveta de sabão
  o.caixa('fosco', '#455a64', -0.2, 0.08, -D / 2 + t + 0.002, 0.2, 0.18, -D / 2 + t + 0.15); // motor
  o.cil('fosco', '#455a64', 0.03, 0.12, 0, 0.18, -D / 2 + t + 0.032, 8); // amortecedor
  o.montar(r, 'maquina');
  // tambor: copo torneado (parede inox com fundo), aberto para a frente, com pás e roupas dentro
  const tambor = articulado(r, 'tambor', 0, yC, zF - 0.06);
  const ot = new ObraV72();
  const fundo = -0.42;
  ot.torno('metal', '#b0bec5', [[0, fundo], [R, fundo], [R, 0], [R - 0.012, 0], [R - 0.012, fundo + 0.012], [0, fundo + 0.012]], 0, 0, 0, 20, Math.PI / 2, 0, 0, '#cfd8dc');
  for (let i = 0; i < 3; i++) { const a = i * 2 * Math.PI / 3; ot.com(matriz(0, 0, 0, 0, 0, a), () => ot.caixa('metal', '#90a4ae', -0.02, R - 0.05, fundo + 0.02, 0.02, R - 0.0125, -0.02)); }
  const rr = rngDe(5);
  const cores = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff', '#8e24aa'];
  for (let i = 0; i < 9; i++) { const a = -Math.PI * 0.9 + rr() * Math.PI * 0.8; const dist = 0.05 + rr() * 0.04; ot.bola('tecido', cores[i % cores.length], 0.05 + rr() * 0.015, Math.cos(a) * dist, Math.sin(a) * dist, fundo + 0.08 + rr() * 0.25, 1.3, 0.75, 1, 1, rr(), rr(), rr()); }
  ot.montar(tambor, 'tambor');
  // porta redonda (anel + vidro), dobradiça na esquerda
  const pv = articulado(r, 'porta', -R - 0.04, yC, zF + 0.02);
  const op = new ObraV72();
  op.torno('liso', '#90a4ae', [[R - 0.03, 0], [R + 0.04, 0], [R + 0.04, 0.04], [R - 0.03, 0.04]].concat([[R - 0.03, 0]]), R + 0.04, 0, 0, 24, Math.PI / 2, 0, 0);
  op.torno('vidro', '#ffffff', [[0, -0.03], [R - 0.029, -0.03], [R - 0.029, 0.03], [0, 0.03]], R + 0.04, 0, 0.0, 20, Math.PI / 2, 0, 0);
  op.montar(pv, 'porta');
  const ligada = p.ligada !== false;
  const set = (q) => { pv.rotation.y = -sm(cl(q)) * 1.6; };
  set(p.progress ?? 0);
  g.userData.setProgress = set;
  if (ligada) g.userData.update = (tt) => { tambor.rotation.z = tt * 6; r.position.x = Math.sin(tt * 40) * 0.004; };
  g.userData.mexem = [r, tambor, pv];
  g.userData.ocoV72 = true;
}

// ================= ARMÁRIO / GUARDA-ROUPA =================
// W × H × D; secoes: [{ w, tipo: 'cabide' | 'prateleiras' | 'gavetas' | 'longo' }]; portas: [{ x0, x1, lado (dobradiça −1 esq / 1 dir), espelho }]
function roupeiro(g, p, { W, H, D, cor, forro, secoes, portas, rodape = 0.06, semente = 3 }) {
  const t = 0.018; const zF = D / 2 - 0.02; const r = rngDe(semente);
  const o = new ObraV72();
  o.casca('madeira', cor, forro, -W / 2 + 0.03, 0, -D / 2 + 0.03, W / 2 - 0.03, rodape, zF - 0.03, 0.015, 'baixo'); // rodapé (oco)
  o.casca('madeira', cor, forro, -W / 2, rodape, -D / 2, W / 2, H, zF, t);
  const yi0 = rodape + t; const yi1 = H - t; const zi0 = -D / 2 + t + 0.001; const zi1 = zF - 0.002;
  const larguraIn = W - 2 * t; const soma = secoes.reduce((s, x) => s + x.w, 0);
  let x = -W / 2 + t;
  const cabides = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff', '#8e24aa', '#ff7043', '#26a69a', '#5c6bc0', '#f06292'];
  secoes.forEach((s, i) => {
    const w = larguraIn * s.w / soma - (i < secoes.length - 1 ? t : 0);
    const xa = x + 0.001; const xb = x + w - 0.001;
    // prateleira de cima com caixas/mala
    const yTop = yi1 - 0.3;
    o.caixa('madeira', forro, xa, yTop, zi0, xb, yTop + t, zi1 - 0.01);
    if (r() < 0.6) o.bloco('fosco', ['#8d6e63', '#90caf9', '#ffe082'][i % 3], (xa + xb) / 2, yTop + t, -0.02, Math.min(0.4, w * 0.7), 0.2, D * 0.6);
    else { o.bloco('fosco', '#5d4037', (xa + xb) / 2, yTop + t, -0.04, Math.min(0.5, w * 0.8), 0.24, D * 0.5); }
    if (s.tipo === 'cabide' || s.tipo === 'longo') {
      const yCano = yTop - 0.06;
      o.cilX('metal', '#bdbdbd', 0.012, w - 0.004, (xa + xb) / 2, yCano, 0, 8);
      for (const sx of [xa, xb]) o.caixa('metal', '#9e9e9e', sx === xa ? xa : xb - 0.012, yCano - 0.02, -0.02, sx === xa ? xa + 0.012 : xb, yCano + 0.02, 0.02);
      const n = Math.max(2, Math.floor((w - 0.08) / 0.075));
      for (let k = 0; k < n; k++) camisa(o, cabides[Math.floor(r() * cabides.length)], xa + 0.05 + k * (w - 0.1) / Math.max(1, n - 1), yCano + 0.012, 0, s.tipo === 'longo' && k % 2 === 0, Math.min(0.42, D - 0.16));
      // sapatos embaixo
      for (let k = 0; k < Math.floor(w / 0.16); k++) { const cx = xa + 0.08 + k * 0.16; const cc = ['#212121', '#6d4c41', '#e53935', '#fafafa'][k % 4]; for (const dz of [-0.05, 0.05]) { o.bloco('fosco', cc, cx, yi0, dz + 0.04, 0.07, 0.05, 0.12); o.bloco('fosco', '#424242', cx, yi0, dz + 0.04, 0.072, 0.012, 0.122); } }
    } else if (s.tipo === 'prateleiras') {
      const n = 4; const passo = (yTop - yi0) / n;
      for (let k = 1; k < n; k++) o.caixa('madeira', forro, xa, yi0 + k * passo, zi0, xb, yi0 + k * passo + t, zi1 - 0.01);
      for (let k = 0; k < n; k++) {
        const yb = yi0 + k * passo + (k ? t : 0);
        const nPil = Math.max(1, Math.floor((w - 0.04) / 0.3));
        for (let j = 0; j < nPil; j++) pilhaRoupa(o, xa + (w / nPil) * (j + 0.5), yb, -0.02, Math.min(0.28, w / nPil - 0.04), D * 0.55, 3 + Math.floor(r() * 3), [cabides[(k * 3 + j) % 10], cabides[(k * 3 + j + 4) % 10], '#eceff1'], r);
      }
    }
    if (i < secoes.length - 1) o.caixa('madeira', forro, x + w, yi0, zi0, x + w + t, yi1, zi1); // divisória
    x += w + t;
  });
  o.montar(g, 'roupeiro');
  const pivos = [];
  for (const [i, pt] of portas.entries()) {
    const w = pt.x1 - pt.x0;
    const pv = articulado(g, `porta_${i}`, pt.lado < 0 ? pt.x0 : pt.x1, rodape + 0.004, zF);
    const op = new ObraV72();
    const xs = pt.lado < 0 ? 0 : -w;
    op.caixa('madeira', cor, xs + 0.002, 0, 0, xs + w - 0.002, H - rodape - 0.008, 0.02);
    if (pt.espelho) op.caixa('espelho', '#ffffff', xs + 0.05, 0.25, 0.02, xs + w - 0.05, H - rodape - 0.2, 0.026);
    const xPux = pt.lado < 0 ? xs + w - 0.05 : xs + 0.035;
    op.caixa('metal', '#bdbdbd', xPux, (H - rodape) * 0.45, 0.02, xPux + 0.015, (H - rodape) * 0.45 + 0.2, 0.045);
    op.montar(pv, `porta_${i}`);
    pivos.push([pv, pt.lado]);
  }
  const set = (q) => { for (const [k, [pv, lado]] of pivos.entries()) pv.rotation.y = lado * sm(cl(q * 1.15 - k * 0.05)) * 100 * DEG; };
  set(p.progress ?? 0);
  g.userData.setProgress = set; g.userData.mexem = pivos.map(([pv]) => pv); g.userData.ocoV72 = true;
}
function guardaRoupaV72(g, p) {
  const W = 1.8;
  roupeiro(g, p, { W, H: 2.2, D: 0.6, cor: p.cor || '#efebe9', forro: '#f5efe6', semente: 4,
    secoes: [{ w: 1, tipo: 'cabide' }, { w: 1, tipo: 'prateleiras' }, { w: 1, tipo: 'longo' }],
    portas: [{ x0: -0.9, x1: -0.3, lado: -1 }, { x0: -0.3, x1: 0.3, lado: -1, espelho: true }, { x0: 0.3, x1: 0.9, lado: 1 }] });
}
function armarioV72(g, p) {
  roupeiro(g, p, { W: 1.2, H: 2.0, D: 0.6, cor: p.cor || '#a1887f', forro: '#d7ccc8', semente: 9,
    secoes: [{ w: 1, tipo: 'cabide' }, { w: 0.8, tipo: 'prateleiras' }],
    portas: [{ x0: -0.6, x1: 0, lado: -1 }, { x0: 0, x1: 0.6, lado: 1 }] });
}
const armarioEstilo = (cor, c2) => (g, p) => roupeiro(g, p, { W: 1.2, H: 2.0, D: 0.55, cor: p.cor || cor, forro: c2, semente: 12,
  secoes: [{ w: 1, tipo: 'prateleiras' }, { w: 1, tipo: 'cabide' }],
  portas: [{ x0: -0.6, x1: 0, lado: -1 }, { x0: 0, x1: 0.6, lado: 1 }] });

// ================= ESTANTE =================
function estante(g, p, { W, H, D, cor, c2, n, semente }) {
  const t = 0.022; const r = rngDe(semente);
  const o = new ObraV72();
  o.casca('madeira', cor, c2, -W / 2, 0, -D / 2, W / 2, H, D / 2, t);
  const passo = (H - 2 * t) / n;
  const cores = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#8e24aa', '#fb8c00', '#00897b', '#5d4037', '#eceff1'];
  for (let k = 0; k < n; k++) {
    const y = t + k * passo;
    if (k > 0) o.caixa('madeira', cor, -W / 2 + t + 0.001, y - t, -D / 2 + t + 0.001, W / 2 - t - 0.001, y, D / 2 - 0.004);
    livros(o, -W / 2 + t + 0.01, W / 2 - t - 0.01, y, 0, D - t - 0.06, Math.min(0.32, passo - 0.06), r, cores, true);
  }
  o.montar(g, 'estante');
  g.userData.ocoV72 = true;
}
function estanteLivrosV72(g, p) {
  const n = Math.max(1, Math.round(p.prateleiras ?? 4)); const W = p.largura ?? 1.6;
  estante(g, p, { W, H: n * 0.42, D: 0.35, cor: '#8d5a34', c2: '#a8774c', n, semente: p.seed ?? 1 });
}
const estanteEstilo = (cor, c2) => (g, p) => estante(g, p, { W: 1.0, H: 1.9, D: 0.36, cor: p.cor || cor, c2, n: 4, semente: 21 });

// ================= CÔMODA / GAVETEIRO =================
function gaveteiro(g, p, { W, H, D, cor, frente, n, semente, pe = 0.06 }) {
  const t = 0.02; const zF = D / 2 - 0.02; const r = rngDe(semente);
  const o = new ObraV72();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.bloco('madeira', '#5d4037', sx * (W / 2 - 0.05), 0, sz * (D / 2 - 0.06), 0.04, pe, 0.04);
  o.casca('madeira', cor, '#d7ccc8', -W / 2, pe, -D / 2, W / 2, H, zF, t);
  const hG = (H - pe - 2 * t) / n;
  for (let k = 1; k < n; k++) o.caixa('madeira', '#d7ccc8', -W / 2 + t + 0.001, pe + t + k * hG - 0.006, -D / 2 + t + 0.001, W / 2 - t - 0.001, pe + t + k * hG, zF - 0.002); // travessas
  o.montar(g, 'comoda');
  const gavetas = [];
  const cores = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff', '#8e24aa', '#ff7043', '#90caf9'];
  for (let k = 0; k < n; k++) {
    const y0 = pe + t + k * hG + 0.003; const y1 = y0 + hG - 0.012;
    const gv = articulado(g, `gaveta_${k}`, 0, 0, 0);
    const og = new ObraV72();
    const xa = -W / 2 + t + 0.006; const xb = W / 2 - t - 0.006; const za = -D / 2 + t + 0.02; const zb = zF - 0.004;
    og.casca('madeira', '#e0c9a6', '#f0e2c8', xa, y0, za, xb, y1 - 0.01, zb, 0.012, 'cima');
    og.caixa('madeira', frente, -W / 2 + t * 0.2, y0 - 0.003, zb, W / 2 - t * 0.2, y1 + 0.006, zF + 0.018);
    og.caixa('metal', '#8d6e63', -0.08, (y0 + y1) / 2 - 0.01, zF + 0.018, 0.08, (y0 + y1) / 2 + 0.01, zF + 0.04);
    // dentro: roupas dobradas, meias enroladas
    const yb = y0 + 0.012; const hMax = y1 - 0.02 - yb;
    const nP = Math.max(2, Math.floor((xb - xa) / 0.24));
    for (let j = 0; j < nP; j++) {
      const cx = xa + (xb - xa) * (j + 0.5) / nP;
      if ((j + k) % 3 === 2) { for (let q = 0; q < 4; q++) og.bola('tecido', cores[(q + k) % 8], 0.035, cx - 0.05 + (q % 2) * 0.1, yb + 0.03, -0.06 + Math.floor(q / 2) * 0.1, 1.2, 0.8, 1, 0); }
      else pilhaRoupa(og, cx, yb, -0.01, (xb - xa) / nP - 0.03, (zb - za) * 0.75, Math.max(1, Math.min(3, Math.floor(hMax / 0.05))), [cores[(j + k * 2) % 8], cores[(j + k * 2 + 3) % 8]], r);
    }
    og.montar(gv, `gaveta_${k}`);
    gavetas.push(gv);
  }
  const set = (q) => gavetas.forEach((gv, k) => { gv.position.z = sm(cl(q * 1.4 - (n - 1 - k) * 0.12)) * (D * 0.62); });
  set(p.progress ?? 0);
  g.userData.setProgress = set; g.userData.mexem = gavetas; g.userData.ocoV72 = true;
}
const comodaV72 = (g, p) => gaveteiro(g, p, { W: 1.0, H: 0.9, D: 0.5, cor: p.cor || '#bcaaa4', frente: '#d7ccc8', n: 4, semente: 31, pe: 0.05 });
const comodaEstilo = (cor, frente) => (g, p) => gaveteiro(g, p, { W: 1.0, H: 0.85, D: 0.45, cor: p.cor || cor, frente, n: 3, semente: 33 });

// ================= CAIXA DE PAPELÃO (oca, abas) =================
function caixaPapelaoV72(g, p) {
  const W = 0.5; const D = 0.41; const t = 0.005; const H = 0.354 - 2 * t - 0.001; const cor = p.cor || '#c8a165'; // fechada: topo da fita em 0.354 (como a V6: caixa empilhada encosta)
  const o = new ObraV72();
  o.casca('papelao', cor, '#b48a52', -W / 2, 0, -D / 2, W / 2, H, D / 2, t, 'cima');
  // o que tem dentro: livros, um pote embrulhado e bolinhas de papel
  o.bloco('fosco', '#1e88e5', -0.12, t, -0.06, 0.18, 0.05, 0.24, 0.1); o.bloco('fosco', '#e53935', -0.12, t + 0.05, -0.06, 0.17, 0.04, 0.23, -0.05);
  o.torno('liso', '#fafafa', [[0, 0], [0.06, 0], [0.065, 0.12], [0.04, 0.16], [0, 0.16]], 0.1, t, 0.05, 12);
  const r = rngDe(3);
  for (let i = 0; i < 12; i++) o.bola('papelao', '#eeeeee', 0.03 + r() * 0.015, -0.2 + r() * 0.4, t + 0.03 + r() * 0.08, -0.15 + r() * 0.3, 1, 0.8, 1, 0);
  o.montar(g, 'caixa');
  // abas: dobradiça na borda de cima; fechadas ficam deitadas (as compridas por cima, com fita)
  const abas = [];
  const fazAba = (nome, x, z, w, comp, eixo, sinal, y = H) => {
    const pv = articulado(g, nome, x, y, z);
    const oa = new ObraV72();
    if (eixo === 'x') oa.caixa('papelao', cor, -w / 2, 0, sinal > 0 ? -comp : 0, w / 2, t, sinal > 0 ? 0 : comp); // gira em x (abas da frente/trás)
    else oa.caixa('papelao', cor, sinal > 0 ? -comp : 0, 0, -w / 2, sinal > 0 ? 0 : comp, t, w / 2);
    // fita: a da aba da frente passa por cima da fresta do meio (4 mm) até a de trás
    if (nome.startsWith('aba_z')) oa.caixa('fosco', '#e8d29a', -0.045, t, sinal > 0 ? -comp - 0.004 : 0, 0.045, t + 0.001, sinal > 0 ? 0 : comp);
    oa.montar(pv, nome); abas.push({ pv, eixo, sinal });
  };
  fazAba('aba_x_esq', -W / 2, 0, D - 0.004, W / 2 - 0.003, 'z', -1); // laterais (por baixo)
  fazAba('aba_x_dir', W / 2, 0, D - 0.004, W / 2 - 0.003, 'z', 1);
  fazAba('aba_z_tras', 0, -D / 2, W - 0.004, D / 2 - 0.002, 'x', -1, H + t);
  fazAba('aba_z_frente', 0, D / 2, W - 0.004, D / 2 - 0.002, 'x', 1, H + t);
  const set = (q) => {
    abas.forEach(({ pv, eixo, sinal }, i) => {
      const k = sm(cl(q * 1.6 - (i < 2 ? 0.45 : 0))) * 215 * DEG; // as de cima abrem primeiro
      if (eixo === 'x') pv.rotation.x = sinal * k; else pv.rotation.z = -sinal * k;
    });
  };
  set(p.progress ?? 0);
  g.userData.setProgress = set; g.userData.mexem = abas.map((a) => a.pv); g.userData.ocoV72 = true;
}

// ================= BAÚ (novo) =================
function bauV72(g, p) {
  const W = 0.9; const H = 0.45; const D = 0.5; const t = 0.025; const mad = p.cor || '#8d5a34'; const ferro = '#5d4037';
  const o = new ObraV72(); const r = rngDe(p.seed ?? 8);
  o.casca('madeira', mad, '#a8774c', -W / 2, 0, -D / 2, W / 2, H, D / 2, t, 'cima');
  for (const x of [-0.3, 0.3]) { o.caixa('metal', ferro, x - 0.03, 0, D / 2, x + 0.03, H, D / 2 + 0.008); o.caixa('metal', ferro, x - 0.03, 0, -D / 2 - 0.008, x + 0.03, H, -D / 2); }
  for (const y of [0.1, 0.3]) for (const [xa, xb] of [[-W / 2 + 0.01, -0.33], [-0.27, 0.27], [0.33, W / 2 - 0.01]]) o.caixa('madeira', '#6d4428', xa, y, D / 2, xb, y + 0.012, D / 2 + 0.004); // frisos das tábuas
  for (const s of [-1, 1]) o.caixa('metal', '#424242', s * W / 2 - (s > 0 ? 0 : 0.012), 0.22, -0.06, s * W / 2 + (s > 0 ? 0.012 : 0), 0.26, 0.06); // alças
  const yb = t;
  if (p.conteudo === 'tesouro') {
    const cy = yb + 0.115; const sup = (x, z) => { const k = 1 - (x / 0.39) ** 2 - (z / 0.21) ** 2; return k > 0 ? cy + 0.135 * Math.sqrt(k) : yb; };
    o.bola('metal', '#ffb300', 0.15, 0, cy, 0, 2.6, 0.9, 1.4, 1); // monte de ouro
    for (let i = 0; i < 40; i++) { const x = -0.36 + r() * 0.72; const z = -0.19 + r() * 0.38; o.cil('metal', '#ffc107', 0.03, 0.008, x, Math.max(yb, sup(x, z) - 0.006), z, 8, 0.03, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5); }
    for (let i = 0; i < 5; i++) { const x = -0.25 + i * 0.12; const z = -0.05 + r() * 0.1; o.bola('liso', ['#e53935', '#43a047', '#1e88e5'][i % 3], 0.025, x, sup(x, z) + 0.01, z, 1, 1, 1, 0); }
  } else {
    pilhaRoupa(o, -0.2, yb, 0, 0.36, 0.4, 4, ['#c62828', '#fbc02d', '#5c6bc0', '#eceff1'], r); // cobertores
    o.bola('tecido', '#a1887f', 0.08, 0.2, yb + 0.08, -0.05, 1, 1, 1, 1); o.bola('tecido', '#a1887f', 0.05, 0.2, yb + 0.2, -0.05, 1, 1, 1, 1); // ursinho
    o.bloco('fosco', '#43a047', 0.25, yb, 0.12, 0.2, 0.06, 0.14, 0.3); // jogo
  }
  o.montar(g, 'bau');
  // tampa: casca aberta embaixo (oca), dobradiça atrás
  const pv = articulado(g, 'tampa', 0, H, -D / 2);
  const ot = new ObraV72();
  ot.casca('madeira', mad, '#a8774c', -W / 2, 0, 0, W / 2, 0.12, D, t, 'baixo');
  for (const x of [-0.3, 0.3]) ot.caixa('metal', ferro, x - 0.03, 0.12, 0, x + 0.03, 0.128, D);
  ot.caixa('metal', '#ffb300', -0.04, -0.06, D, 0.04, 0.06, D + 0.012); // fecho
  ot.montar(pv, 'tampa');
  const set = (q) => { pv.rotation.x = -sm(cl(q)) * 105 * DEG; };
  set(p.progress ?? 0);
  g.userData.setProgress = set; g.userData.mexem = [pv]; g.userData.ocoV72 = true;
}

// ---------- registro ----------
export const MOVEIS_OCOS_V72 = {
  geladeira: geladeiraV72, freezer_horizontal: freezerHorizontalV72, fogao: fogaoV72, forno: fornoV72,
  micro_ondas: microOndasV72, microondas: microOndasV72, maquina_lavar: maquinaLavarV72,
  armario: armarioV72, guarda_roupa: guardaRoupaV72, estante_livros: estanteLivrosV72, comoda: comodaV72,
  caixa_papelao: caixaPapelaoV72, bau: bauV72,
  armario_madeira: armarioEstilo('#a8743f', '#c9a27a'), armario_branco: armarioEstilo('#f3f3f0', '#e0e0e0'), armario_preto: armarioEstilo('#3d4248', '#5f6670'),
  estante_madeira: estanteEstilo('#a8743f', '#c9a27a'), estante_branco: estanteEstilo('#f3f3f0', '#e0e0e0'), estante_preto: estanteEstilo('#3d4248', '#5f6670'),
  comoda_madeira: comodaEstilo('#a8743f', '#c9a27a'), comoda_branco: comodaEstilo('#f3f3f0', '#e0e0e0'), comoda_preto: comodaEstilo('#3d4248', '#6d4c41'),
};
// ids que ganham o modelo oco na V7 (os que existem; "bau" é registrado abaixo)
export const IDS_OCOS_V72 = Object.keys(MOVEIS_OCOS_V72);

register('bau', {
  category: 'interior', label: 'Baú', description: 'Baú de madeira com tampa (oco: cobertores e brinquedos dentro; conteudo "tesouro" = moedas de ouro); etapa ABRE a tampa.',
  params: { cor: ['#8d5a34', 'cor da madeira'], conteudo: ['cobertas', 'cobertas | tesouro'], progress: [0, 'tampa aberta 0..1'] },
  variants: { tesouro: { conteudo: 'tesouro' }, aberto: { progress: 1 } },
  make(g, p) { bauV72(g, p); },
});
for (const [id, fn] of Object.entries(MOVEIS_OCOS_V72)) {
  if (id === 'bau') continue;
  MODELOS_V7[id] = function (g, p) { fn(g, p); };
  if (SCENERY[id]) SCENERY[id].ocoV72 = true; // V7.2: objeto oco (partir_ao_meio mostra o vão de dentro)
}
