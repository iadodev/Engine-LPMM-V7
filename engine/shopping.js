// V7.2 — shopping completo (fundo "shopping" com "versao": 7; V4–V6 continuam com o shopping antigo de interiores_v4.js).
//
// Planta (metros; x ao longo da galeria, z de um lado ao outro, y para cima; tudo parado na origem, interno):
//  - Térreo (y 0), piso 1 (y 5,5) e piso 2 (y 11) em volta de um vão central (x −30..30, z −3,2..3,2) com claraboia em
//    abóbada de vidro (cobertura em 16,5). Lojas de 8,5 m de frente (x −34..34) dos dois lados (frente em z ±6,5,
//    fundo em ±18): vitrine de vidro, porta aberta, letreiro e por dentro mobiliadas e cheias (roupa com manequins
//    e araras, calçados, eletrônicos com TVs e celulares, livraria, brinquedos, farmácia, ótica, esportes, cosméticos,
//    agência de banco). Nomes inventados (nenhuma marca de verdade).
//  - Escadas rolantes em tesoura no vão (térreo → ponte do piso 1 → ponte do piso 2), com degraus andando,
//    balaústre de vidro e corrimão; dois elevadores panorâmicos de vidro subindo e descendo; pontes; guarda-corpo de
//    vidro em todo o vão; piso polido com reflexo (material com userData.reflexo: SSR do Rust no perfil ultra).
//  - Âncoras no térreo: BRASILEIRANAS (x −56..−34; loja de departamentos com letreiro vermelho e letras brancas,
//    caixas com esteira, corredores de gôndolas com doces, brinquedos, casa, eletrônicos e placas de oferta) e a
//    praça de alimentação (x 34..56; 10 balcões com cardápio aceso, mesas, cadeiras, bandejas, lixeiras e claraboia).
//    Supermercado (lado sul, x 8,5..34: carrinhos, gôndolas, hortifrúti, freezers, caixas) e cinema (saguão no lado
//    sul, x −17..8,5, com bilheteria, bomboniere, cartazes e telas de horário; sala atrás, z −38..−18, com
//    arquibancada de poltronas com porta-copo, telão animado, feixe do projetor e luz baixa).
//  - Corredor: quiosques, floreiras, bancos, totem com mapa, caixa eletrônico, placas de sanitário e de direção.
// Desenho: tudo que é parado vira UMA malha por material e por zona (cor por vértice); os letreiros, cardápios,
// cartazes e telas usam um atlas só (uma textura); peças repetidas (produtos, roupas, garrafas, frutas, cadeiras,
// mesas, poltronas, bancos, manequins) são InstancedMesh. Zonas de dentro de loja somem longe da câmera e a sala
// do cinema só aparece com a câmera dentro dela (sonda que segue a câmera, como na favela).
// Gente: a vida (engine/vida.js) anda e senta no térreo (ctx.rotas: corredores, assentos, postos); no piso 1 e 2,
// nas escadas rolantes e na sala do cinema a gente é daqui (figurantes instanciados + alguns personagens completos).
// Assentos: toda cadeira, poltrona e banco tem userData.assentos na convenção de engine/assentos.js ({ nome, pos =
// superfície sob o quadril, giro em graus, pes = y do chão, tipo, borda }) na malha dela e g.userData.assentos com todos.
// Caminhos: g.userData.obstaculosV7 (paredes, balcões, mesas, gôndolas, colunas...) do térreo para engine/caminhos.js.
// Tudo determinístico (semente fixa, nada de Math.random).

import * as THREE from 'three';
import { makeCharacter, animate, gerarPessoa, CLIPS, compartilhar } from '../assets/index.js';
import { Montador, movel } from '../assets/scenery/v72_casas.js';
import { fundirPersonagem } from './lotes.js';
import { semente, hash } from './util.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
// ---------------- medidas ----------------
const PE = 5.5; // piso a piso
const NIV = [0, PE, 2 * PE];
const LJ = 0.35; // laje
const FORRO = PE - LJ; // 5,15: fundo da laje de cima (teto)
const TETO = 3 * PE; // 16,5: cobertura
const XG = 34; // lojas de x −34 a 34
const BAY = 8.5;
const ZC = 6.5; // frente das lojas
const ZV = 3.2; // vão central (pisos de cima)
const XV = 30;
const ZF = 18; // fundo das lojas (parede com porta do estoque)
const XA = 56; // âncoras
const VIT = 3.4; const FAIXA = 4.4; // vitrine até 3,4; letreiro 3,4–4,4
const ANG = 30 * DEG; // escada rolante
const RUN = PE / Math.tan(ANG); // 9,53 m
// cinema
const CX0 = -15; const CX1 = 5; const CZ0 = -38; const CZ1 = -18; const C_TETO = 9.5; // sala do cinema (atrás do saguão)
const FILAS = 11; const F_PROF = 1.1; const F_DEG = 0.42; const F_Z0 = -31; // arquibancada: fila 0 em z −31..−29,9
// praça de alimentação
const P_TETO = 9.5;
export const SHOPPING = { PE, NIV, XG, BAY, ZC, ZV, XV, ZF, XA, FORRO, TETO, cinema: { x0: CX0, x1: CX1, z0: CZ0, z1: CZ1 } };

// ---------------- materiais ----------------
let MT = null;
function materiais(atlas) {
  if (MT) return MT;
  const vc = (o) => compartilhar(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, ...o }));
  const piso = vc({ name: 'shopping_piso', roughness: 0.34, metalness: 0.02 });
  piso.userData.reflexo = 0.55; // V7.2: piso polido reflete (SSR do Rust)
  const metal = vc({ name: 'shopping_metal', roughness: 0.3, metalness: 0.65 });
  metal.userData.reflexo = 0.3;
  MT = {
    estrutura: vc({ name: 'shopping_estrutura', roughness: 0.92 }),
    opaco: vc({ name: 'shopping_opaco' }),
    piso,
    metal,
    // vidro: transparente (o Rust trata o material de nome "vidro")
    vidro: compartilhar(new THREE.MeshStandardMaterial({ name: 'vidro', color: new THREE.Color('#d8eef8'), transparent: true, opacity: 0.2, depthWrite: false, roughness: 0.04, metalness: 0.1 })),
    // luz: cor por vértice já "acesa" (luminárias, neon, LED, céu da claraboia)
    luz: compartilhar(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, name: 'shopping_luz' })),
    // letreiros, cardápios, cartazes e telas: um atlas só
    placa: compartilhar(new THREE.MeshBasicMaterial({ map: atlas, toneMapped: false, name: 'shopping_placa' })),
    // feixe do projetor
    feixe: compartilhar(new THREE.MeshBasicMaterial({ color: '#cfe4ff', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, name: 'shopping_feixe' })),
  };
  return MT;
}
const COR = new Map();
const lin = (c) => { let x = COR.get(c); if (!x) { x = new THREE.Color(c); COR.set(c, x); } return x; };
const SEM_SOMBRA = new Set(['estrutura', 'piso', 'vidro', 'luz', 'placa', 'feixe']);

// ---------------- construtor de malhas (baldes por zona e material) ----------------
const _a = new THREE.Vector3(); const _b = new THREE.Vector3(); const _n = new THREE.Vector3(); const _v = new THREE.Vector3();
const BR = [0, 0];
class Obra {
  constructor() { this.m = new Map(); this.zona = 'rua0'; }
  balde(mat) {
    const k = `${this.zona}|${mat}`;
    let b = this.m.get(k);
    if (!b) { b = { zona: this.zona, mat, p: [], n: [], c: [], uv: mat === 'placa' ? [] : null }; this.m.set(k, b); }
    return b;
  }
  tri(mat, cor, a, b, c, ua = BR, ub = BR, uc = BR) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _n.crossVectors(_a, _b); const l = _n.length(); if (l < 1e-10) return; _n.multiplyScalar(1 / l);
    const B = this.balde(mat); const C = lin(cor);
    for (const v of [a, b, c]) { B.p.push(v[0], v[1], v[2]); B.n.push(_n.x, _n.y, _n.z); B.c.push(C.r, C.g, C.b); }
    if (B.uv) B.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  }
  // quadrilátero a-b-c-d; nd = normal desejada (a ordem se corrige sozinha); uvs = [[u,v] × 4]
  quad(mat, cor, a, b, c, d, nd = null, uvs = null) {
    if (nd) {
      _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _n.crossVectors(_a, _b);
      if (_n.x * nd[0] + _n.y * nd[1] + _n.z * nd[2] < 0) { [b, d] = [d, b]; if (uvs) uvs = [uvs[0], uvs[3], uvs[2], uvs[1]]; }
    }
    const u = uvs || [BR, BR, BR, BR];
    this.tri(mat, cor, a, b, c, u[0], u[1], u[2]); this.tri(mat, cor, a, c, d, u[0], u[2], u[3]);
  }
  // caixa alinhada [x0,x1]×[y0,y1]×[z0,z1]; sem = faces que não precisam ('b' baixo, 't' topo, 'w' x−, 'e' x+, 'n' z−, 's' z+)
  box(mat, cor, x0, y0, z0, x1, y1, z1, sem = '', corTopo = null) {
    if (x1 - x0 < 1e-5 || y1 - y0 < 1e-5 || z1 - z0 < 1e-5) return;
    if (!sem.includes('t')) this.quad(mat, corTopo || cor, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
    if (!sem.includes('b')) this.quad(mat, cor, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    if (!sem.includes('w')) this.quad(mat, cor, [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0]);
    if (!sem.includes('e')) this.quad(mat, cor, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);
    if (!sem.includes('n')) this.quad(mat, cor, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
    if (!sem.includes('s')) this.quad(mat, cor, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  }
  // caixa w×h×d de base em y0, centro (cx, cz), girada em y (rad)
  boxG(mat, cor, cx, y0, cz, w, h, d, giro = 0, sem = '') {
    if (!giro) { this.box(mat, cor, cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, sem); return; }
    this.boxM(mat, cor, new THREE.Matrix4().makeRotationY(giro).setPosition(cx, y0, cz), -w / 2, 0, -d / 2, w / 2, h, d / 2, sem);
  }
  // caixa [x0..x1]×[y0..y1]×[z0..z1] no espaço local de m (sem escala negativa)
  boxM(mat, cor, m, x0, y0, z0, x1, y1, z1, sem = '') {
    const P = (x, y, z) => { _v.set(x, y, z).applyMatrix4(m); return [_v.x, _v.y, _v.z]; };
    const N3 = new THREE.Matrix3().getNormalMatrix(m);
    const N = (x, y, z) => { _v.set(x, y, z).applyMatrix3(N3).normalize(); return [_v.x, _v.y, _v.z]; };
    if (!sem.includes('t')) this.quad(mat, cor, P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), N(0, 1, 0));
    if (!sem.includes('b')) this.quad(mat, cor, P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), N(0, -1, 0));
    if (!sem.includes('w')) this.quad(mat, cor, P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1), N(-1, 0, 0));
    if (!sem.includes('e')) this.quad(mat, cor, P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1), N(1, 0, 0));
    if (!sem.includes('n')) this.quad(mat, cor, P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), N(0, 0, -1));
    if (!sem.includes('s')) this.quad(mat, cor, P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), N(0, 0, 1));
  }
  // cilindro em pé (prisma de n lados), base em y0; r2 = raio de cima
  cil(mat, cor, cx, y0, cz, r, h, n = 10, r2 = r, tampas = true) {
    const y1 = y0 + h;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU; const a1 = ((i + 1) / n) * TAU; const am = (a0 + a1) / 2;
      const p = (a, rr, y) => [cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr];
      this.quad(mat, cor, p(a0, r, y0), p(a1, r, y0), p(a1, r2, y1), p(a0, r2, y1), [Math.cos(am), (r - r2) / h, Math.sin(am)]);
      if (tampas) {
        if (r2 > 1e-4) this.tri(mat, cor, [cx, y1, cz], p(a1, r2, y1), p(a0, r2, y1));
        if (r > 1e-4) this.tri(mat, cor, [cx, y0, cz], p(a0, r, y0), p(a1, r, y0));
      }
    }
  }
  // chão / teto (retângulo horizontal); cima = true → normal para cima
  plano(mat, cor, x0, z0, x1, z1, y, cima = true) { this.quad(mat, cor, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, cima ? 1 : -1, 0]); }
  // placa (atlas) de w×h com centro c, virada para dir ('n' z−, 's' z+, 'e' x+, 'w' x−, 'b' para baixo)
  placa(reg, cx, cy, cz, w, h, dir) {
    if (!reg) return;
    const [u0, v0, u1, v1] = reg;
    const uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    let a; let b; let c; let d; let nd;
    if (dir === 's') { a = [cx - w / 2, cy - h / 2, cz]; b = [cx + w / 2, cy - h / 2, cz]; c = [cx + w / 2, cy + h / 2, cz]; d = [cx - w / 2, cy + h / 2, cz]; nd = [0, 0, 1]; }
    else if (dir === 'n') { a = [cx + w / 2, cy - h / 2, cz]; b = [cx - w / 2, cy - h / 2, cz]; c = [cx - w / 2, cy + h / 2, cz]; d = [cx + w / 2, cy + h / 2, cz]; nd = [0, 0, -1]; }
    else if (dir === 'e') { a = [cx, cy - h / 2, cz + w / 2]; b = [cx, cy - h / 2, cz - w / 2]; c = [cx, cy + h / 2, cz - w / 2]; d = [cx, cy + h / 2, cz + w / 2]; nd = [1, 0, 0]; }
    else if (dir === 'w') { a = [cx, cy - h / 2, cz - w / 2]; b = [cx, cy - h / 2, cz + w / 2]; c = [cx, cy + h / 2, cz + w / 2]; d = [cx, cy + h / 2, cz - w / 2]; nd = [-1, 0, 0]; }
    else { a = [cx - w / 2, cy, cz - h / 2]; b = [cx + w / 2, cy, cz - h / 2]; c = [cx + w / 2, cy, cz + h / 2]; d = [cx - w / 2, cy, cz + h / 2]; nd = [0, -1, 0]; }
    // sem troca de ordem: a, b, c, d já estão anti-horários vistos de nd (e os uv acompanham)
    this.tri('placa', '#ffffff', a, b, c, uvs[0], uvs[1], uvs[2]); this.tri('placa', '#ffffff', a, c, d, uvs[0], uvs[2], uvs[3]);
    void nd;
  }
  // peças assadas de um Montador (móveis da biblioteca) → baldes (vidro, brilho → luz, tela → luz, resto → opaco)
  montador(M) {
    for (const [k, b] of M.b) {
      if (!b.p.length) continue;
      const tipo = k.split('|')[1];
      const mat = tipo === 'vidro' ? 'vidro' : tipo === 'brilho' || tipo === 'tela' ? 'luz' : 'opaco';
      const B = this.balde(mat);
      for (let i = 0; i < b.p.length; i++) { B.p.push(b.p[i]); B.n.push(b.n[i]); B.c.push(b.c[i]); }
    }
    M.b.clear();
  }
  // malhas finais em g: { zona: { mat: mesh } }
  fechar(g, mats) {
    const por = {};
    for (const b of this.m.values()) {
      if (!b.p.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
      if (b.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mats[b.mat]);
      m.name = `shopping:${b.zona}|${b.mat}`;
      m.castShadow = !SEM_SOMBRA.has(b.mat); m.receiveShadow = b.mat !== 'vidro' && b.mat !== 'luz' && b.mat !== 'feixe';
      m.userData.mantemSombra = true;
      if (b.mat === 'vidro' || b.mat === 'feixe') m.renderOrder = 2;
      g.add(m);
      (por[b.zona] ||= {})[b.mat] = m;
    }
    return por;
  }
}
// geometria de uma peça repetida (InstancedMesh): desenha com uma Obra na origem e junta os materiais pedidos
function geoPeca(fn, mat = 'opaco') {
  const o = new Obra(); o.zona = 'peca'; fn(o);
  const b = o.m.get(`peca|${mat}`);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b ? b.p : [], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b ? b.n : [], 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(b ? b.c : [], 3));
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return geo;
}

// ---------------- atlas (letreiros, cardápios, cartazes, telas) ----------------
const lcg = (s0) => { let s = s0; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
class Atlas {
  constructor(W = 2048, H = 2048) {
    this.W = W; this.H = H;
    this.c = document.createElement('canvas'); this.c.width = W; this.c.height = H;
    this.g = this.c.getContext('2d');
    this.g.fillStyle = '#808080'; this.g.fillRect(0, 0, W, H);
    this.x = 0; this.y = 0; this.lh = 0; this.r = new Map();
  }
  // reserva w×h px (prateleiras) e desenha com fn(g, w, h); devolve [u0, v0, u1, v1]
  reg(nome, w, h, fn) {
    if (this.r.has(nome)) return this.r.get(nome);
    w = Math.round(w); h = Math.round(h);
    if (this.x + w > this.W) { this.x = 0; this.y += this.lh + 2; this.lh = 0; }
    if (this.y + h > this.H) { this.cheio = (this.cheio || 0) + 1; return null; } // sem espaço: a placa some (o teste acusa)
    const x = this.x; const y = this.y;
    this.x += w + 2; this.lh = Math.max(this.lh, h);
    const g = this.g;
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    fn(g, w, h);
    g.restore();
    // meio texel para dentro (sem sangrar o vizinho)
    const uv = [(x + 0.5) / this.W, 1 - (y + h - 0.5) / this.H, (x + w - 0.5) / this.W, 1 - (y + 0.5) / this.H];
    this.r.set(nome, uv);
    return uv;
  }
  textura() {
    const t = new THREE.CanvasTexture(this.c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true;
    return compartilhar(t);
  }
}
// texto centrado que cabe em (w × h): peso 900/800/700
function texto(g, t, cx, cy, w, h, cor = '#ffffff', peso = 900, { contorno = null, inclina = 0, esq = false } = {}) {
  const linhas = String(t).split('\n');
  let s = h / (linhas.length * 1.18);
  g.font = `${peso} ${s}px "Arial Black", sans-serif`;
  const larg = Math.max(...linhas.map((l) => g.measureText(l).width));
  if (larg > w) { s *= w / larg; g.font = `${peso} ${s}px "Arial Black", sans-serif`; }
  g.textAlign = esq ? 'left' : 'center'; g.textBaseline = 'middle';
  linhas.forEach((l, i) => {
    const y = cy + (i - (linhas.length - 1) / 2) * s * 1.15;
    g.save(); g.translate(cx, y); if (inclina) g.transform(1, 0, -inclina, 1, 0, 0);
    if (contorno) { g.lineWidth = Math.max(2, s * 0.12); g.strokeStyle = contorno; g.strokeText(l, 0, 0); }
    g.fillStyle = cor; g.fillText(l, 0, 0);
    g.restore();
  });
}
function retRedondo(g, x, y, w, h, r, cor) { g.fillStyle = cor; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
function estrela(g, cx, cy, r, cor) {
  g.fillStyle = cor; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.45 : r; const x = cx + Math.cos(a) * rr; const y = cy + Math.sin(a) * rr; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
  g.closePath(); g.fill();
}

// ---------------- lojas (nomes inventados) ----------------
// [nome, tipo, fundo do letreiro, cor das letras]
const LOJAS_N0 = [
  ['VESTE BEM', 'roupa', '#1b1b1f', '#ffffff'], ['PASSO CERTO', 'calcado', '#7a1f1f', '#ffd54f'], ['MEGATEC', 'eletronico', '#0d47a1', '#ffffff'],
  ['PÁGINA VIVA', 'livraria', '#2e7d32', '#fff8e1'], ['PLANETA BRINQUEDO', 'brinquedo', '#fdd835', '#d32f2f'], ['FARMAVIDA', 'farmacia', '#ffffff', '#00897b'],
  ['ÓTICA OLHAR', 'otica', '#263238', '#80deea'], ['ARENA ESPORTES', 'esporte', '#ff6f00', '#ffffff'],
];
const LOJAS_S0 = [['BELLA ESSÊNCIA', 'cosmetico', '#f8bbd0', '#880e4f'], ['BANCO CRUZEIRO', 'banco', '#0d3b8c', '#ffd400']]; // baias 2–4 cinema, 5–7 mercado
const LOJAS_CIMA = [
  ['URBANA', 'roupa', '#212121', '#ff4081'], ['KIDS FELIZ', 'brinquedo', '#29b6f6', '#ffffff'], ['CASA & LAR', 'casa', '#8d6e63', '#fff3e0'], ['TIC-TAC RELÓGIOS', 'otica', '#37474f', '#ffd54f'],
  ['GAMES ZONE', 'eletronico', '#311b92', '#76ff03'], ['AROMA PERFUMES', 'cosmetico', '#4a148c', '#f3e5f5'], ['BRILHO JOIAS', 'otica', '#1a1a1a', '#ffd700'], ['SURF RADICAL', 'esporte', '#00acc1', '#ffffff'],
  ['BOLSAS & CIA', 'calcado', '#5d4037', '#ffe0b2'], ['PAPELARIA RISCO', 'livraria', '#ff7043', '#ffffff'], ['PET AUAU', 'brinquedo', '#43a047', '#ffffff'], ['MODA SOL', 'roupa', '#ffb300', '#3e2723'],
  ['CELULAR JÁ', 'eletronico', '#e53935', '#ffffff'], ['DOCE MEL', 'doces', '#6d4c41', '#ffcc80'], ['TÊNIS PRO', 'calcado', '#111111', '#00e5ff'], ['MALHA FINA', 'roupa', '#eceff1', '#37474f'],
  ['LAR DOCE LAR', 'casa', '#a1887f', '#ffffff'], ['NERD BOOKS', 'livraria', '#1565c0', '#ffeb3b'], ['BEBÊ FOFO', 'brinquedo', '#f48fb1', '#ffffff'], ['FITNESS MAX', 'esporte', '#212121', '#c6ff00'],
  ['ELEGANCE', 'roupa', '#3e2723', '#d7ccc8'], ['SMART CASE', 'eletronico', '#00897b', '#ffffff'], ['PELE BELA', 'cosmetico', '#ffccbc', '#bf360c'], ['CHOCO LOVE', 'doces', '#4e342e', '#ff80ab'],
  ['VISÃO TOTAL', 'otica', '#0277bd', '#ffffff'], ['PÉ DE VALSA', 'calcado', '#880e4f', '#ffffff'], ['JEANS & CO', 'roupa', '#1a237e', '#ffffff'], ['CANTINHO GEEK', 'brinquedo', '#263238', '#ff9100'],
  ['MESA POSTA', 'casa', '#558b2f', '#ffffff'], ['BOLA CHEIA', 'esporte', '#2e7d32', '#ffffff'], ['LIVRO ABERTO', 'livraria', '#6a1b9a', '#ffffff'], ['ÁGUA DE CHEIRO', 'cosmetico', '#80cbc4', '#004d40'],
];
// praça de alimentação: [nome, tipo, fundo, letras, itens do cardápio [nome, preço, desenho]]
const COMIDAS = [
  ['BURGÃO', 'burger', '#d32f2f', '#ffeb3b', [['X-BURGÃO', '24,90', 'burger'], ['BATATA', '12,90', 'batata'], ['COMBO', '34,90', 'combo']]],
  ['PIZZA DA NONNA', 'pizza', '#1b5e20', '#ffffff', [['CALABRESA', '19,90', 'pizza'], ['MUÇARELA', '17,90', 'pizza2'], ['REFRI', '7,90', 'copo']]],
  ['SUSHI KAZU', 'japones', '#111111', '#ff5252', [['COMBO 16', '39,90', 'sushi'], ['TEMAKI', '24,90', 'temaki'], ['YAKISOBA', '29,90', 'yakisoba']]],
  ['PASTEL DA FEIRA', 'pastel', '#ffca28', '#b71c1c', [['CARNE', '11,90', 'pastel'], ['QUEIJO', '10,90', 'pastel'], ['CALDO DE CANA', '8,90', 'copo']]],
  ['AÇAÍ TROPICAL', 'acai', '#4a148c', '#c6ff00', [['AÇAÍ 300ML', '16,90', 'acai'], ['AÇAÍ 500ML', '22,90', 'acai'], ['VITAMINA', '12,90', 'copo']]],
  ['CAFÉ GRÃO', 'cafe', '#4e342e', '#ffe0b2', [['EXPRESSO', '6,90', 'cafe'], ['CAPUCCINO', '11,90', 'cafe'], ['PÃO DE QUEIJO', '7,90', 'pao']]],
  ['FRANGO DOURADO', 'frango', '#ef6c00', '#ffffff', [['BALDE', '36,90', 'frango'], ['COXINHA', '8,90', 'coxinha'], ['COMBO', '29,90', 'combo']]],
  ['SABOR CASEIRO', 'pf', '#33691e', '#fff59d', [['PF DO DIA', '27,90', 'pf'], ['FEIJOADA', '34,90', 'feijoada'], ['SUCO', '8,90', 'copo']]],
  ['TAPIOCA & CIA', 'tapioca', '#00838f', '#ffffff', [['TAPIOCA', '14,90', 'tapioca'], ['CUSCUZ', '15,90', 'pf'], ['SUCO', '8,90', 'copo']]],
  ['GELATO POLAR', 'sorvete', '#29b6f6', '#ffffff', [['CASQUINHA', '9,90', 'sorvete'], ['SUNDAE', '14,90', 'sundae'], ['MILK SHAKE', '18,90', 'copo']]],
];
const FILMES = [
  ['O ÚLTIMO\nPLANETA', '#0d1b4c', '#ff9800', 'planeta'], ['CORRIDA\nMALUCA 3', '#b71c1c', '#ffeb3b', 'carro'], ['DINOS AO\nATAQUE', '#1b5e20', '#cddc39', 'dino'],
  ['AMOR NA\nPAULISTA', '#ad1457', '#ffffff', 'coracao'], ['O MISTÉRIO\nDO FAROL', '#263238', '#ffd54f', 'farol'], ['A TURMA\nDO MUNDINHO', '#0277bd', '#ffffff', 'mundinho'],
];

// ---------------- desenhos do atlas ----------------
let ATLAS = null;
function atlasShopping() {
  if (ATLAS) return ATLAS;
  const A = new Atlas(2048, 3072);
  A.tex = A.textura();
  ATLAS = A;
  return A;
}
// letreiro de loja (6:1)
function regLoja(A, nome, fundo, cor, tipo) {
  return A.reg(`loja:${nome}`, 384, 64, (g, w, h) => {
    g.fillStyle = fundo; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, 0, w, h * 0.45);
    const icone = { farmacia: 'cruz', banco: 'moeda', otica: 'oculos', livraria: 'livro', brinquedo: 'estrela', esporte: 'bola', eletronico: 'raio', doces: 'coracao', cosmetico: 'flor', casa: 'casa', calcado: 'estrela', roupa: null }[tipo];
    if (icone) { desenho(g, icone, h * 0.62, h * 0.5, h * 0.36, cor); texto(g, nome, w * 0.56, h * 0.53, w * 0.8, h * 0.62, cor, 900); }
    else texto(g, nome, w / 2, h * 0.53, w * 0.9, h * 0.64, cor, 900);
  });
}
// ícones simples
function desenho(g, tipo, cx, cy, r, cor) {
  g.save(); g.fillStyle = cor; g.strokeStyle = cor;
  if (tipo === 'cruz') { g.fillRect(cx - r * 0.3, cy - r, r * 0.6, r * 2); g.fillRect(cx - r, cy - r * 0.3, r * 2, r * 0.6); }
  else if (tipo === 'estrela') estrela(g, cx, cy, r, cor);
  else if (tipo === 'coracao') { g.beginPath(); g.arc(cx - r * 0.45, cy - r * 0.25, r * 0.5, 0, TAU); g.arc(cx + r * 0.45, cy - r * 0.25, r * 0.5, 0, TAU); g.fill(); g.beginPath(); g.moveTo(cx - r * 0.92, cy - r * 0.05); g.lineTo(cx + r * 0.92, cy - r * 0.05); g.lineTo(cx, cy + r); g.closePath(); g.fill(); }
  else if (tipo === 'bola') { g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill(); g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(cx, cy, r * 0.35, 0, TAU); g.fill(); }
  else if (tipo === 'moeda') { g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill(); g.fillStyle = 'rgba(0,0,0,0.3)'; texto(g, '$', cx, cy, r * 1.4, r * 1.5, 'rgba(0,0,0,0.35)', 900); }
  else if (tipo === 'oculos') { g.lineWidth = r * 0.22; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * r * 0.55, cy, r * 0.42, 0, TAU); g.stroke(); } g.fillRect(cx - r * 0.15, cy - r * 0.1, r * 0.3, r * 0.15); }
  else if (tipo === 'livro') { g.fillRect(cx - r, cy - r * 0.7, r * 0.92, r * 1.4); g.fillRect(cx + r * 0.08, cy - r * 0.7, r * 0.92, r * 1.4); }
  else if (tipo === 'raio') { g.beginPath(); g.moveTo(cx + r * 0.2, cy - r); g.lineTo(cx - r * 0.6, cy + r * 0.15); g.lineTo(cx - r * 0.05, cy + r * 0.15); g.lineTo(cx - r * 0.3, cy + r); g.lineTo(cx + r * 0.6, cy - r * 0.2); g.lineTo(cx + r * 0.05, cy - r * 0.2); g.closePath(); g.fill(); }
  else if (tipo === 'flor') { for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; g.beginPath(); g.arc(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.42, 0, TAU); g.fill(); } }
  else if (tipo === 'casa') { g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx, cy - r); g.lineTo(cx + r, cy); g.closePath(); g.fill(); g.fillRect(cx - r * 0.7, cy, r * 1.4, r * 0.9); }
  g.restore();
}
// comida desenhada (cardápio)
function prato(g, tipo, cx, cy, r) {
  const c = (cor, x, y, rr) => { g.fillStyle = cor; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill(); };
  const ret = (cor, x, y, w, h, rr = 0) => retRedondo(g, x - w / 2, y - h / 2, w, h, rr, cor);
  switch (tipo) {
    case 'burger': ret('#e0a040', cx, cy - r * 0.35, r * 1.7, r * 0.6, r * 0.3); ret('#6d3b1e', cx, cy, r * 1.7, r * 0.3, 4); ret('#7cb342', cx, cy + r * 0.2, r * 1.8, r * 0.14, 3); ret('#e0a040', cx, cy + r * 0.45, r * 1.6, r * 0.35, r * 0.15); break;
    case 'batata': ret('#d32f2f', cx, cy + r * 0.3, r * 1.1, r * 1.0, 6); for (let i = -3; i <= 3; i++) ret('#ffca28', cx + i * r * 0.14, cy - r * 0.35, r * 0.12, r * 0.8, 2); break;
    case 'combo': prato(g, 'burger', cx - r * 0.4, cy, r * 0.7); prato(g, 'copo', cx + r * 0.6, cy, r * 0.6); break;
    case 'pizza': case 'pizza2': c('#e0a040', cx, cy, r); c(tipo === 'pizza' ? '#e65100' : '#fff59d', cx, cy, r * 0.85); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; c(tipo === 'pizza' ? '#b71c1c' : '#ffffff', cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.15); } break;
    case 'copo': ret('#eeeeee', cx, cy + r * 0.1, r * 0.8, r * 1.4, 4); ret('#e53935', cx, cy + r * 0.1, r * 0.82, r * 0.4, 2); ret('#ffffff', cx + r * 0.15, cy - r * 0.8, r * 0.08, r * 0.6, 2); break;
    case 'sushi': for (let i = -1; i <= 1; i++) { c('#212121', cx + i * r * 0.62, cy, r * 0.32); c('#ffffff', cx + i * r * 0.62, cy, r * 0.24); c('#ff7043', cx + i * r * 0.62, cy, r * 0.12); } break;
    case 'temaki': g.fillStyle = '#263238'; g.beginPath(); g.moveTo(cx - r * 0.7, cy - r * 0.6); g.lineTo(cx + r * 0.7, cy - r * 0.6); g.lineTo(cx, cy + r); g.closePath(); g.fill(); c('#ff7043', cx, cy - r * 0.6, r * 0.55); break;
    case 'yakisoba': c('#ffffff', cx, cy, r); for (let i = 0; i < 7; i++) ret('#e6b85c', cx, cy - r * 0.5 + i * r * 0.16, r * 1.3, r * 0.08, 3); c('#43a047', cx - r * 0.3, cy, r * 0.15); c('#e53935', cx + r * 0.3, cy + r * 0.2, r * 0.15); break;
    case 'pastel': g.fillStyle = '#f5c26b'; g.beginPath(); g.ellipse?.(cx, cy, r, r * 0.55, 0, 0, TAU); if (!g.ellipse) g.rect(cx - r, cy - r * 0.5, r * 2, r); g.fill(); break;
    case 'acai': ret('#7b1fa2', cx, cy + r * 0.2, r * 1.2, r * 1.2, r * 0.3); c('#4a148c', cx, cy - r * 0.3, r * 0.6); c('#fff176', cx - r * 0.25, cy - r * 0.5, r * 0.18); c('#ef5350', cx + r * 0.2, cy - r * 0.45, r * 0.16); break;
    case 'cafe': ret('#ffffff', cx, cy + r * 0.2, r * 1.2, r * 0.9, 8); c('#6d4c41', cx, cy - r * 0.2, r * 0.5); break;
    case 'pao': for (let i = -1; i <= 1; i++) c('#f6c453', cx + i * r * 0.6, cy + (i ? r * 0.15 : -r * 0.1), r * 0.38); break;
    case 'frango': ret('#d84315', cx, cy + r * 0.3, r * 1.3, r * 1.0, 6); for (let i = -1; i <= 1; i++) c('#ffa726', cx + i * r * 0.4, cy - r * 0.35, r * 0.35); break;
    case 'coxinha': g.fillStyle = '#e09a3c'; g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx + r * 0.75, cy + r * 0.7); g.lineTo(cx - r * 0.75, cy + r * 0.7); g.closePath(); g.fill(); c('#e09a3c', cx, cy + r * 0.45, r * 0.6); break;
    case 'pf': case 'feijoada': c('#ffffff', cx, cy, r); c(tipo === 'pf' ? '#fff8e1' : '#3e2723', cx - r * 0.35, cy - r * 0.2, r * 0.38); c(tipo === 'pf' ? '#4e342e' : '#5d4037', cx + r * 0.3, cy - r * 0.25, r * 0.36); c('#8d6e63', cx, cy + r * 0.4, r * 0.32); c('#66bb6a', cx + r * 0.45, cy + r * 0.3, r * 0.2); break;
    case 'tapioca': c('#fffde7', cx, cy, r); ret('#ffcc80', cx, cy, r * 1.5, r * 0.25, 4); break;
    case 'sorvete': g.fillStyle = '#d7a65a'; g.beginPath(); g.moveTo(cx - r * 0.45, cy - r * 0.1); g.lineTo(cx + r * 0.45, cy - r * 0.1); g.lineTo(cx, cy + r); g.closePath(); g.fill(); c('#f48fb1', cx, cy - r * 0.35, r * 0.5); break;
    case 'sundae': ret('#eeeeee', cx, cy + r * 0.35, r * 1.1, r * 0.7, 6); c('#ffffff', cx, cy - r * 0.15, r * 0.55); c('#5d4037', cx, cy - r * 0.35, r * 0.35); c('#e53935', cx, cy - r * 0.75, r * 0.12); break;
    default: c('#ffcc80', cx, cy, r);
  }
}
function regCardapio(A, [nome, , fundo, cor, itens]) {
  return A.reg(`menu:${nome}`, 384, 176, (g, w, h) => {
    g.fillStyle = '#1d1d1d'; g.fillRect(0, 0, w, h);
    g.fillStyle = fundo; g.fillRect(0, 0, w, h * 0.27);
    texto(g, nome, w / 2, h * 0.14, w * 0.9, h * 0.2, cor, 900);
    itens.forEach(([item, preco, des], i) => {
      const cx = (w / 3) * (i + 0.5);
      retRedondo(g, cx - w / 6 + 6, h * 0.31, w / 3 - 12, h * 0.66, 10, '#fafafa');
      prato(g, des, cx, h * 0.53, h * 0.15);
      texto(g, item, cx, h * 0.78, w / 3 - 20, h * 0.08, '#212121', 800);
      retRedondo(g, cx - 34, h * 0.84, 68, h * 0.1, 6, fundo);
      texto(g, `R$ ${preco}`, cx, h * 0.89, 60, h * 0.08, cor, 900);
    });
  });
}
function regCartaz(A, [titulo, fundo, cor, motivo], i) {
  return A.reg(`cartaz:${i}`, 160, 240, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, fundo); gr.addColorStop(1, '#000000'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const c = (col, x, y, r) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    const r = lcg(31 + i * 7);
    for (let k = 0; k < 30; k++) c('rgba(255,255,255,0.55)', r() * w, r() * h * 0.6, 0.6 + r() * 1.2);
    if (motivo === 'planeta') { c('#ff9800', w * 0.5, h * 0.38, w * 0.3); c('#ffb74d', w * 0.42, h * 0.33, w * 0.12); g.strokeStyle = '#ffe0b2'; g.lineWidth = 5; g.beginPath(); g.ellipse?.(w * 0.5, h * 0.38, w * 0.45, w * 0.1, -0.3, 0, TAU); g.stroke(); }
    else if (motivo === 'carro') { retRedondo(g, w * 0.12, h * 0.42, w * 0.76, h * 0.12, 10, '#ffeb3b'); retRedondo(g, w * 0.3, h * 0.34, w * 0.4, h * 0.1, 8, '#fdd835'); c('#212121', w * 0.28, h * 0.55, w * 0.09); c('#212121', w * 0.72, h * 0.55, w * 0.09); for (let k = 0; k < 4; k++) retRedondo(g, w * 0.02, h * (0.43 + k * 0.03), w * 0.08, 3, 1, '#ffffff'); }
    else if (motivo === 'dino') { g.fillStyle = '#7cb342'; g.beginPath(); g.moveTo(w * 0.15, h * 0.6); g.lineTo(w * 0.45, h * 0.3); g.lineTo(w * 0.6, h * 0.22); g.lineTo(w * 0.82, h * 0.26); g.lineTo(w * 0.7, h * 0.36); g.lineTo(w * 0.62, h * 0.58); g.closePath(); g.fill(); c('#ffffff', w * 0.72, h * 0.25, 5); c('#000000', w * 0.73, h * 0.25, 2.5); }
    else if (motivo === 'coracao') desenho(g, 'coracao', w * 0.5, h * 0.36, w * 0.3, '#ff4081');
    else if (motivo === 'farol') { g.fillStyle = '#eceff1'; g.beginPath(); g.moveTo(w * 0.42, h * 0.62); g.lineTo(w * 0.47, h * 0.22); g.lineTo(w * 0.53, h * 0.22); g.lineTo(w * 0.58, h * 0.62); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,235,59,0.5)'; g.beginPath(); g.moveTo(w * 0.5, h * 0.2); g.lineTo(w * 1.1, h * 0.05); g.lineTo(w * 1.1, h * 0.3); g.closePath(); g.fill(); c('#ffeb3b', w * 0.5, h * 0.2, 6); }
    else if (motivo === 'mundinho') { c('#43a047', w * 0.5, h * 0.38, w * 0.3); c('#1e88e5', w * 0.42, h * 0.32, w * 0.12); c('#1e88e5', w * 0.6, h * 0.46, w * 0.1); c('#ffffff', w * 0.42, h * 0.36, 6); c('#ffffff', w * 0.58, h * 0.36, 6); c('#000000', w * 0.42, h * 0.36, 3); c('#000000', w * 0.58, h * 0.36, 3); g.strokeStyle = '#000000'; g.lineWidth = 3; g.beginPath(); g.arc(w * 0.5, h * 0.42, 12, 0.2, Math.PI - 0.2); g.stroke(); }
    texto(g, titulo, w / 2, h * 0.8, w * 0.9, h * 0.2, cor, 900, { contorno: '#000000' });
    texto(g, 'EM CARTAZ', w / 2, h * 0.95, w * 0.5, h * 0.04, '#ffffff', 700);
  });
}
// cena do telão (3 planos que se alternam)
function regTelao(A, k) {
  return A.reg(`telao:${k}`, 384, 168, (g, w, h) => {
    const c = (col, x, y, r) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    if (k === 0) { // espaço: planeta e estrelas
      g.fillStyle = '#050a24'; g.fillRect(0, 0, w, h); const r = lcg(77); for (let i = 0; i < 90; i++) c('#ffffff', r() * w, r() * h, 0.6 + r() * 1.3);
      c('#ff9800', w * 0.68, h * 0.55, h * 0.36); c('#ffcc80', w * 0.62, h * 0.45, h * 0.12); g.strokeStyle = 'rgba(255,224,178,0.8)'; g.lineWidth = 4; g.beginPath(); g.ellipse?.(w * 0.68, h * 0.55, h * 0.6, h * 0.12, -0.25, 0, TAU); g.stroke();
    } else if (k === 1) { // deserto ao pôr do sol
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ff6f00'); gr.addColorStop(0.6, '#ffcc80'); gr.addColorStop(0.61, '#d7a65a'); gr.addColorStop(1, '#a1683a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      c('#fff59d', w * 0.3, h * 0.5, h * 0.17); g.fillStyle = '#6d4c41'; g.beginPath(); g.moveTo(0, h * 0.62); g.lineTo(w * 0.2, h * 0.45); g.lineTo(w * 0.35, h * 0.62); g.closePath(); g.fill(); g.beginPath(); g.moveTo(w * 0.55, h * 0.62); g.lineTo(w * 0.8, h * 0.38); g.lineTo(w, h * 0.62); g.closePath(); g.fill();
    } else { // cidade à noite
      g.fillStyle = '#0d1b3d'; g.fillRect(0, 0, w, h); const r = lcg(55);
      for (let x = 0; x < w; x += 28) { const hh = h * (0.3 + r() * 0.5); g.fillStyle = '#1a237e'; g.fillRect(x, h - hh, 24, hh); for (let y = h - hh + 6; y < h - 6; y += 10) for (let xx = x + 3; xx < x + 22; xx += 7) if (r() < 0.5) { g.fillStyle = '#ffe082'; g.fillRect(xx, y, 4, 5); } }
      c('#fffde7', w * 0.85, h * 0.18, h * 0.1);
    }
  });
}
function regHorarios(A) {
  return A.reg('horarios', 384, 192, (g, w, h) => {
    g.fillStyle = '#0b0f1a'; g.fillRect(0, 0, w, h);
    texto(g, 'SESSÕES DE HOJE', w / 2, h * 0.09, w * 0.8, h * 0.11, '#ffd54f', 900);
    FILMES.slice(0, 5).forEach(([t], i) => {
      const y = h * (0.26 + i * 0.16);
      retRedondo(g, 8, y - h * 0.065, 46, h * 0.13, 5, '#1565c0'); texto(g, `${i + 1}`, 31, y, 30, h * 0.1, '#ffffff', 900);
      texto(g, t.replace('\n', ' '), 64, y, w * 0.44, h * 0.08, '#ffffff', 800, { esq: true });
      texto(g, ['14:00  16:30  19:10', '13:20  15:40  18:00', '14:50  17:20  21:30', '16:00  18:40  21:10', '15:10  19:30  22:00'][i], w * 0.79, y, w * 0.38, h * 0.08, '#80deea', 700);
    });
  });
}
function regPromo(A, t, fundo = '#ffeb3b', cor = '#d50000') {
  return A.reg(`promo:${t}`, 192, 96, (g, w, h) => {
    g.fillStyle = fundo; g.fillRect(0, 0, w, h);
    g.strokeStyle = cor; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10);
    texto(g, t, w / 2, h / 2, w * 0.86, h * 0.7, cor, 900, { inclina: 0.12 });
  });
}
function regFaixa(A, t, fundo, cor, w = 384, h = 64) {
  return A.reg(`faixa:${t}:${fundo}`, w, h, (g, W, H) => { g.fillStyle = fundo; g.fillRect(0, 0, W, H); texto(g, t, W / 2, H * 0.53, W * 0.9, H * 0.66, cor, 900); });
}
// BRASILEIRANAS: letreiro vermelho, letras brancas inclinadas, faixa amarela e estrela (logo próprio, inventado)
function regBrasileiranas(A) {
  return A.reg('brasileiranas', 1024, 160, (g, w, h) => {
    g.fillStyle = '#d50f1f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff2a3a'; g.fillRect(0, 0, w, h * 0.42);
    // faixa amarela em curva embaixo
    g.fillStyle = '#ffd400'; g.beginPath(); g.moveTo(w * 0.06, h * 0.86); g.lineTo(w * 0.94, h * 0.76); g.lineTo(w * 0.94, h * 0.84); g.lineTo(w * 0.06, h * 0.93); g.closePath(); g.fill();
    estrela(g, w * 0.075, h * 0.45, h * 0.3, '#ffffff');
    estrela(g, w * 0.075, h * 0.45, h * 0.14, '#ffd400');
    texto(g, 'BRASILEIRANAS', w * 0.53, h * 0.46, w * 0.82, h * 0.72, '#ffffff', 900, { inclina: 0.18, contorno: '#9b0010' });
  });
}
function regSanitario(A) {
  return A.reg('sanitarios', 256, 96, (g, w, h) => {
    g.fillStyle = '#0d47a1'; g.fillRect(0, 0, w, h);
    const boneco = (cx, saia) => { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, h * 0.22, h * 0.09, 0, TAU); g.fill(); if (saia) { g.beginPath(); g.moveTo(cx - h * 0.14, h * 0.66); g.lineTo(cx + h * 0.14, h * 0.66); g.lineTo(cx + h * 0.06, h * 0.34); g.lineTo(cx - h * 0.06, h * 0.34); g.closePath(); g.fill(); } else g.fillRect(cx - h * 0.08, h * 0.34, h * 0.16, h * 0.32); g.fillRect(cx - h * 0.06, h * 0.64, h * 0.05, h * 0.22); g.fillRect(cx + h * 0.01, h * 0.64, h * 0.05, h * 0.22); };
    boneco(w * 0.12, false); boneco(w * 0.25, true);
    texto(g, 'SANITÁRIOS\nFRALDÁRIO', w * 0.66, h * 0.5, w * 0.6, h * 0.72, '#ffffff', 900);
  });
}
function regMapa(A) {
  return A.reg('mapa', 160, 320, (g, w, h) => {
    g.fillStyle = '#eceff1'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0d47a1'; g.fillRect(0, 0, w, h * 0.12); texto(g, 'MAPA DO\nSHOPPING', w / 2, h * 0.06, w * 0.8, h * 0.1, '#ffffff', 900);
    const cores = ['#ef9a9a', '#90caf9', '#a5d6a7', '#ffe082', '#ce93d8', '#80cbc4', '#ffab91', '#b0bec5'];
    for (let i = 0; i < 8; i++) { g.fillStyle = cores[i]; g.fillRect(w * 0.08, h * (0.16 + i * 0.085), w * 0.34, h * 0.075); g.fillStyle = cores[(i + 3) % 8]; g.fillRect(w * 0.58, h * (0.16 + i * 0.085), w * 0.34, h * 0.075); }
    g.fillStyle = '#d50f1f'; g.fillRect(w * 0.08, h * 0.86, w * 0.84, h * 0.06); texto(g, 'BRASILEIRANAS', w / 2, h * 0.89, w * 0.7, h * 0.04, '#ffffff', 900);
    g.fillStyle = '#e53935'; g.beginPath(); g.arc(w * 0.5, h * 0.5, 7, 0, TAU); g.fill();
    texto(g, 'VOCÊ ESTÁ AQUI', w / 2, h * 0.96, w * 0.8, h * 0.04, '#212121', 800);
  });
}
function regTV(A, k) {
  return A.reg(`tv:${k}`, 128, 72, (g, w, h) => {
    const c = (col, x, y, r) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    if (k === 0) { g.fillStyle = '#2e7d32'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.strokeRect(6, 6, w - 12, h - 12); g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w / 2, h - 6); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, 10, 0, TAU); g.stroke(); c('#ffffff', w * 0.62, h * 0.4, 3); }
    else if (k === 1) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#4fc3f7'); gr.addColorStop(1, '#e1f5fe'); g.fillStyle = gr; g.fillRect(0, 0, w, h); c('#fff176', w * 0.8, h * 0.25, 9); g.fillStyle = '#66bb6a'; g.beginPath(); g.moveTo(0, h); g.lineTo(w * 0.35, h * 0.45); g.lineTo(w * 0.7, h); g.closePath(); g.fill(); g.fillStyle = '#43a047'; g.beginPath(); g.moveTo(w * 0.4, h); g.lineTo(w * 0.75, h * 0.55); g.lineTo(w, h); g.closePath(); g.fill(); }
    else if (k === 2) { g.fillStyle = '#ff7043'; g.fillRect(0, 0, w, h); c('#ffee58', w * 0.35, h * 0.5, 18); c('#000000', w * 0.3, h * 0.45, 3); c('#000000', w * 0.4, h * 0.45, 3); c('#42a5f5', w * 0.68, h * 0.55, 14); c('#000000', w * 0.65, h * 0.5, 2.5); c('#000000', w * 0.72, h * 0.5, 2.5); }
    else { g.fillStyle = '#0d47a1'; g.fillRect(0, 0, w, h); texto(g, 'MEGATEC\n4K ULTRA', w / 2, h / 2, w * 0.8, h * 0.6, '#ffffff', 900); }
  });
}
// céu da claraboia: degradê (cor por vértice); nuvens chatas

// ---------------- peças repetidas (InstancedMesh) ----------------
// cada peça: geometria com cor por vértice (a cor da instância multiplica); base em y 0, frente +Z
function geoEsfera() {
  const g = new THREE.IcosahedronGeometry(0.5, 0); g.translate(0, 0.5, 0);
  const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3));
  g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
let GP = null;
function geometriasPecas() {
  if (GP) return GP;
  GP = {
    cx: geoPeca((o) => o.box('opaco', '#ffffff', -0.5, 0, -0.5, 0.5, 1, 0.5, 'b')),
    gar: geoPeca((o) => { o.cil('opaco', '#ffffff', 0, 0, 0, 0.5, 0.72, 6, 0.42, false); o.cil('opaco', '#ffffff', 0, 0.72, 0, 0.42, 0.28, 5, 0.16, false); octogono(o, 'opaco', '#ffffff', 0, 1.0, 0, 0.16, true); }),
    esf: geoEsfera(),
    // manequim branco num pedestal (1,8 m)
    manequim: geoPeca((o) => {
      o.cil('opaco', '#3a3a3a', 0, 0, 0, 0.22, 0.03, 10);
      o.box('opaco', '#bfbfbf', -0.015, 0.03, -0.015, 0.015, 0.25, 0.015);
      o.box('opaco', '#f2f0ec', -0.17, 0.25, -0.07, -0.03, 0.95, 0.07); o.box('opaco', '#f2f0ec', 0.03, 0.25, -0.07, 0.17, 0.95, 0.07);
      o.box('opaco', '#f2f0ec', -0.19, 0.95, -0.11, 0.19, 1.5, 0.11); o.box('opaco', '#f2f0ec', -0.05, 1.5, -0.05, 0.05, 1.58, 0.05);
      o.cil('opaco', '#f2f0ec', 0, 1.58, 0, 0.1, 0.22, 8, 0.09);
      o.box('opaco', '#f2f0ec', -0.27, 0.95, -0.05, -0.2, 1.46, 0.05); o.box('opaco', '#f2f0ec', 0.2, 0.95, -0.05, 0.27, 1.46, 0.05);
    }),
    // cadeira da praça (assento 0,46; a cor da instância pinta o plástico)
    cadeira: geoPeca((o) => {
      for (const [x, z] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) o.box('opaco', '#5a5a5a', x - 0.015, 0, z - 0.015, x + 0.015, 0.43, z + 0.015);
      o.box('opaco', '#ffffff', -0.22, 0.43, -0.21, 0.22, 0.46, 0.21);
      o.box('opaco', '#5a5a5a', -0.19, 0.46, -0.2, -0.17, 0.82, -0.18); o.box('opaco', '#5a5a5a', 0.17, 0.46, -0.2, 0.19, 0.82, -0.18);
      o.box('opaco', '#ffffff', -0.22, 0.6, -0.23, 0.22, 0.86, -0.2);
    }),
    // mesa quadrada da praça (tampo 0,8 × 0,8 a 0,74)
    mesa: geoPeca((o) => {
      o.box('opaco', '#3c3c3c', -0.25, 0, -0.25, 0.25, 0.03, 0.25); o.cil('opaco', '#5a5a5a', 0, 0.03, 0, 0.04, 0.68, 8);
      o.box('opaco', '#f4f1ea', -0.4, 0.71, -0.4, 0.4, 0.74, 0.4);
    }),
    // banco do corredor (madeira e metal, 1,8 m, com encosto; assento 0,45)
    banco: geoPeca((o) => {
      for (const x of [-0.75, 0.75]) { o.box('opaco', '#6e7378', x - 0.03, 0, -0.25, x + 0.03, 0.42, 0.22); o.box('opaco', '#6e7378', x - 0.03, 0.42, -0.25, x + 0.03, 0.85, -0.21); }
      for (let i = 0; i < 4; i++) o.box('opaco', '#a8734a', -0.9, 0.42, 0.18 - i * 0.11, 0.9, 0.45, 0.27 - i * 0.11 - 0.02);
      for (let i = 0; i < 3; i++) o.box('opaco', '#a8734a', -0.9, 0.52 + i * 0.11, -0.27, 0.9, 0.61 + i * 0.11, -0.24);
    }),
    // poltrona do cinema (0,6 de largura, assento 0,45, encosto alto, braço com porta-copo)
    poltrona: geoPeca((o) => {
      o.box('opaco', '#1d1d1f', -0.29, 0, -0.32, 0.29, 0.3, 0.18);
      o.box('opaco', '#a3162a', -0.25, 0.3, -0.24, 0.25, 0.45, 0.25);
      o.box('opaco', '#a3162a', -0.26, 0.38, -0.36, 0.26, 1.08, -0.22);
      o.box('opaco', '#8b1023', -0.24, 0.95, -0.35, 0.24, 1.1, -0.24);
      for (const x of [-0.3, 0.3]) { o.box('opaco', '#1d1d1f', x - 0.03, 0.3, -0.3, x + 0.03, 0.66, 0.2); o.cil('opaco', '#2b2b2e', x, 0.62, 0.16, 0.045, 0.06, 8); o.cil('opaco', '#0a0a0a', x, 0.66, 0.16, 0.035, 0.005, 8); }
    }),
    // cadeira de espera estofada (banco, ótica)
    estofada: geoPeca((o) => {
      o.box('opaco', '#2c2c2c', -0.25, 0, -0.25, 0.25, 0.3, 0.22);
      o.box('opaco', '#ffffff', -0.27, 0.3, -0.25, 0.27, 0.46, 0.27);
      o.box('opaco', '#ffffff', -0.27, 0.46, -0.3, 0.27, 0.95, -0.17);
    }),
    // pufe (loja de calçados)
    pufe: geoPeca((o) => { o.cil('opaco', '#ffffff', 0, 0, 0, 0.3, 0.44, 12); }),
    // carrinho de compras (aramado)
    carrinho: geoPeca((o) => {
      for (const [x, z] of [[-0.22, -0.32], [0.22, -0.32], [-0.22, 0.38], [0.22, 0.38]]) o.cil('opaco', '#202020', x, 0, z, 0.05, 0.1, 6);
      o.box('opaco', '#8d9399', -0.24, 0.1, -0.36, 0.24, 0.14, 0.42);
      o.box('opaco', '#b0b6bc', -0.25, 0.45, -0.38, 0.25, 0.5, 0.45); o.box('opaco', '#b0b6bc', -0.27, 0.5, -0.4, -0.24, 0.95, 0.47);
      o.box('opaco', '#b0b6bc', 0.24, 0.5, -0.4, 0.27, 0.95, 0.47); o.box('opaco', '#b0b6bc', -0.27, 0.5, 0.44, 0.27, 0.95, 0.47); o.box('opaco', '#b0b6bc', -0.27, 0.5, -0.4, 0.27, 0.95, -0.37);
      o.box('opaco', '#8d9399', -0.02, 0.14, -0.4, 0.02, 0.5, -0.36); o.box('opaco', '#d32f2f', -0.28, 1.0, -0.5, 0.28, 1.04, -0.46);
      o.box('opaco', '#8d9399', -0.27, 0.95, -0.5, -0.24, 1.0, -0.4); o.box('opaco', '#8d9399', 0.24, 0.95, -0.5, 0.27, 1.0, -0.4);
    }),
    // degrau de escada rolante (pisada 0,4 × 1,0 e espelho de 0,23)
    degrau: geoPeca((o) => { o.box('opaco', '#5d6166', -0.5, -0.05, -0.2, 0.5, 0, 0.2, '', '#8a9096'); o.box('opaco', '#3e4246', -0.5, -0.28, 0.17, 0.5, -0.05, 0.2); o.box('opaco', '#ffd400', -0.5, -0.004, 0.17, 0.5, 0.002, 0.2); }),
  };
  return GP;
}
// lugares de cada peça (local; pos = superfície sob o quadril)
const LUGAR = {
  cadeira: { y: 0.46, z: -0.03, tipo: 'cadeira', borda: 0.23 },
  banco: { y: 0.45, z: 0.0, tipo: 'banco', borda: 0.26, n: [-0.55, 0, 0.55] },
  poltrona: { y: 0.45, z: -0.02, tipo: 'poltrona', borda: 0.26 },
  estofada: { y: 0.46, z: 0.0, tipo: 'cadeira', borda: 0.26 },
  pufe: { y: 0.44, z: 0.0, tipo: 'pufe', borda: 0.28 },
};
class Pecas {
  constructor() { this.t = new Map(); }
  // tipo@grupo; giro em rad; escala sx, sy, sz; cor opcional
  add(tipo, x, y, z, giro = 0, sx = 1, sy = 1, sz = 1, cor = null, grupo = 'geral') {
    const k = `${tipo}@${grupo}`;
    let l = this.t.get(k); if (!l) { l = []; this.t.set(k, l); }
    l.push([x, y, z, giro, sx, sy, sz, cor]);
    return l.length - 1;
  }
  // malhas: { 'tipo@grupo': InstancedMesh }; assentos vão para userData.assentos da malha e para a lista geral
  fechar(g, mats, todos) {
    const G = geometriasPecas(); const out = {};
    const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const S = new THREE.Vector3(); const Y = new THREE.Vector3(0, 1, 0); const C = new THREE.Color();
    for (const [k, l] of this.t) {
      const [tipo, grupo] = k.split('@');
      const im = new THREE.InstancedMesh(G[tipo], mats.opaco, l.length);
      im.name = `shopping:${tipo}@${grupo}`;
      const lugares = [];
      l.forEach(([x, y, z, giro, sx, sy, sz, cor], i) => {
        M.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, giro), S.set(sx, sy, sz)); im.setMatrixAt(i, M);
        im.setColorAt(i, C.set(cor || '#ffffff'));
        const L = LUGAR[tipo];
        if (L) for (const dx of L.n || [0]) {
          const c = Math.cos(giro); const s = Math.sin(giro);
          const lx = dx * sx; const lz = L.z;
          lugares.push({ nome: `${tipo}${lugares.length + 1}`, pos: [x + c * lx + s * lz, y + L.y * sy, z - s * lx + c * lz], giro: giro / DEG, pes: y, tipo: L.tipo, borda: L.borda, instancia: i });
        }
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingBox(); im.computeBoundingSphere();
      const sombra = ['cadeira', 'mesa', 'banco', 'manequim', 'carrinho', 'pufe', 'estofada'].includes(tipo);
      im.castShadow = sombra; im.receiveShadow = true; im.userData.mantemSombra = true;
      if (lugares.length) { im.userData.assentos = lugares; todos.push(...lugares); }
      g.add(im);
      out[k] = im;
    }
    return out;
  }
}

// ---------------- figurantes daqui (pisos de cima, escadas rolantes, sala do cinema) ----------------
// boneco simples instanciado: tronco, cabeça, cabelo, coxas, canelas e braços (6 malhas para todos)
let GF = null;
function geometriasBoneco() {
  if (GF) return GF;
  const cor = (geo, c = '#ffffff') => { const g = geo.index ? geo.toNonIndexed() : geo; const n = g.attributes.position.count; const C = new THREE.Color(c); const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([C.r, C.g, C.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const junta = (lista) => { const total = lista.reduce((s, g) => s + g.attributes.position.count, 0); const out = new THREE.BufferGeometry(); for (const nome of ['position', 'normal', 'color']) { const arr = new Float32Array(total * 3); let o = 0; for (const g of lista) { arr.set(g.attributes[nome].array, o); o += g.attributes[nome].array.length; } out.setAttribute(nome, new THREE.BufferAttribute(arr, 3)); } out.computeBoundingSphere(); return out; };
  const B = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
  const tronco = B(0.4, 0.6, 0.24, 0, 1.17, 0); const quadril = B(0.36, 0.14, 0.22, 0, 0.86, 0);
  const cabeca = new THREE.IcosahedronGeometry(0.135, 1); cabeca.scale(1, 1.1, 1.05); cabeca.translate(0, 1.64, 0.01);
  const pescoco = B(0.09, 0.1, 0.09, 0, 1.5, 0);
  const cabelo = new THREE.SphereGeometry(0.145, 8, 4, 0, TAU, 0, Math.PI * 0.55); cabelo.translate(0, 1.67, -0.01);
  const coxa = B(0.15, 0.44, 0.16, 0, -0.22, 0); // pende do quadril
  const canela = B(0.12, 0.38, 0.13, 0, -0.19, 0); const sapato = B(0.13, 0.08, 0.24, 0, -0.38, 0.05);
  const braco = B(0.1, 0.56, 0.12, 0, -0.28, 0); const mao = new THREE.IcosahedronGeometry(0.055, 0); mao.translate(0, -0.6, 0);
  GF = {
    tronco: junta([cor(tronco), cor(quadril, '#d8d8d8')]), cabeca: junta([cor(cabeca), cor(pescoco)]), cabelo: cor(cabelo),
    coxa: cor(coxa), canela: junta([cor(canela), cor(sapato, '#2a2a2a')]), braco: junta([cor(braco), cor(mao, '#e8c4a0')]),
  };
  return GF;
}
const PELES = ['#f1d0b0', '#e0b48e', '#c68e63', '#a26a43', '#7b4a2c', '#5b3420'];
const CABELOS = ['#1d1612', '#3b2a1e', '#6b4a2b', '#a87b4f', '#d8c08a', '#7a7a7a', '#2a1a10'];
const ROUPAS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#ffffff', '#212121', '#90a4ae', '#f06292', '#00897b', '#5d4037', '#3949ab', '#c0ca33'];
const CALCAS = ['#1a237e', '#263238', '#3e2723', '#455a64', '#212121', '#5d4037', '#283593', '#c5b49a'];
class Bonecos {
  constructor(g, n, mat) {
    const G = geometriasBoneco(); this.n = n; this.usados = 0;
    this.im = {};
    for (const [k, rep] of [['tronco', 1], ['cabeca', 1], ['cabelo', 1], ['coxa', 2], ['canela', 2], ['braco', 2]]) {
      const im = new THREE.InstancedMesh(G[k], mat, n * rep); im.name = `shopping:gente_${k}`; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.userData.mantemSombra = true;
      g.add(im); this.im[k] = im;
    }
    this.M = new THREE.Matrix4(); this.L = new THREE.Matrix4(); this.R = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.V = new THREE.Vector3(); this.S = new THREE.Vector3(); this.E = new THREE.Euler(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) this.some(i);
  }
  novo(seed) {
    const i = this.usados++;
    const r = lcg(seed * 7 + 13); r();
    const C = new THREE.Color(); const im = this.im;
    const pele = PELES[Math.floor(r() * PELES.length)];
    im.tronco.setColorAt(i, C.set(ROUPAS[Math.floor(r() * ROUPAS.length)])); im.cabeca.setColorAt(i, C.set(pele)); im.cabelo.setColorAt(i, C.set(CABELOS[Math.floor(r() * CABELOS.length)]));
    const calca = CALCAS[Math.floor(r() * CALCAS.length)]; const manga = r() < 0.5 ? pele : ROUPAS[Math.floor(r() * ROUPAS.length)];
    for (const j of [0, 1]) { im.coxa.setColorAt(i * 2 + j, C.set(calca)); im.canela.setColorAt(i * 2 + j, C.set(r() < 0.3 ? pele : calca)); im.braco.setColorAt(i * 2 + j, C.set(manga)); }
    this.escala = this.escala || []; this.escala[i] = 0.92 + r() * 0.14;
    return i;
  }
  some(i) { for (const k of ['tronco', 'cabeca', 'cabelo']) this.im[k].setMatrixAt(i, this.zero); for (const j of [0, 1]) for (const k of ['coxa', 'canela', 'braco']) this.im[k].setMatrixAt(i * 2 + j, this.zero); }
  // pose: { fase (andar), amp, sentado, bracoE, bracoD, inclina }; (x, y, z) = pés (de pé) ou chão sob o quadril (sentado: quadril em y + alt)
  pos(i, x, y, z, yaw, pose = {}) {
    const { M, L, R, Q, V, S, E, im } = this; const k = this.escala[i] || 1;
    const sent = pose.sentado || 0; const alt = pose.alt ?? 0.45;
    const sw = pose.amp ? Math.sin(pose.fase || 0) * 0.45 * pose.amp : 0;
    const bob = pose.amp ? Math.abs(Math.cos(pose.fase || 0)) * 0.03 * pose.amp : 0;
    // sentado: quadril (0,86 no boneco) desce até a altura do assento + 0,06
    const dy = sent ? (alt + 0.06) - 0.86 * k : bob;
    M.compose(V.set(x, y + dy, z), Q.setFromEuler(E.set(0, yaw, 0)), S.set(k, k, k));
    const corpo = L.copy(M).multiply(R.makeRotationX(pose.inclina || 0));
    im.tronco.setMatrixAt(i, corpo); im.cabeca.setMatrixAt(i, corpo); im.cabelo.setMatrixAt(i, corpo);
    for (const j of [0, 1]) {
      const lado = j ? 1 : -1;
      // coxa: do quadril; sentado = horizontal para a frente
      const ang = sent ? -Math.PI / 2 : lado * sw;
      const cx = new THREE.Matrix4().makeTranslation(lado * 0.095, 0.86, 0).multiply(R.makeRotationX(ang));
      im.coxa.setMatrixAt(i * 2 + j, cx.clone().premultiply(M));
      // canela: do joelho (fim da coxa); sentado = vertical (pés no chão), andando = um pouco dobrada para trás
      const joelho = new THREE.Vector3(0, -0.44, 0).applyMatrix4(cx);
      const angC = sent ? 0 : lado * sw - Math.max(0, -lado * sw) * 0.6;
      const cc = new THREE.Matrix4().makeTranslation(joelho.x, joelho.y, joelho.z).multiply(R.makeRotationX(angC));
      im.canela.setMatrixAt(i * 2 + j, cc.premultiply(M));
      const angB = sent ? -(pose.bracos ?? 0.5) : (pose.braco?.[j] ?? -lado * sw * 0.8);
      const cb = new THREE.Matrix4().makeTranslation(lado * 0.255, 1.45, 0).multiply(R.makeRotationFromEuler(E.set(angB, 0, lado * 0.06)));
      im.braco.setMatrixAt(i * 2 + j, cb.premultiply(M));
    }
  }
  fim() { for (const im of Object.values(this.im)) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; } }
}

// ---------------- montagem ----------------
// S: { O (Obra), P (Pecas), A (atlas), rnd, obst, R (rotas da vida), zonas: { nome: { c: [x,y,z], r, sala? } }, gente: [...] }
const ob = (S, x0, z0, x1, z1, y1 = 1.2, nome = 'shopping') => {
  if (x1 < x0) [x0, x1] = [x1, x0]; if (z1 < z0) [z0, z1] = [z1, z0];
  S.obst.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, c: 1, s: 0, giro: 0, y0: 0, y1, tipo: 'cenario', nome });
};
// zona com centro e raio (LOD pela distância da câmera)
function zona(S, nome, c, r = 6, extra = {}) { S.O.zona = nome; if (!S.zonas[nome]) S.zonas[nome] = { c: new THREE.Vector3(...c), r, ...extra }; }

// pisos, lajes, colunas, forros, cobertura, claraboia e paredes externas
function estrutura(S) {
  const { O } = S;
  zona(S, 'base', [0, 0, 0], 999);
  const TILE = ['#e9e4da', '#dcd6ca'];
  // piso do térreo: corredor em xadrez grande (1,2 m), com faixa escura junto às vitrines
  const ladrilhos = (x0, x1, z0, z1, y, a = TILE, t = 1.2) => {
    for (let x = x0; x < x1 - 1e-6; x += t) for (let z = z0; z < z1 - 1e-6; z += t) {
      const xx = Math.min(x1, x + t); const zz = Math.min(z1, z + t);
      O.plano('piso', a[(Math.round((x - x0) / t) + Math.round((z - z0) / t)) % 2], x, z, xx, zz, y);
    }
  };
  ladrilhos(-XG, XG, -ZC + 0.6, ZC - 0.6, 0);
  O.plano('piso', '#7d7468', -XG, -ZC, XG, -ZC + 0.6, 0); O.plano('piso', '#7d7468', -XG, ZC - 0.6, XG, ZC, 0);
  // pisos de cima: galerias (3,2..6,5), ligações nas pontas (|x| 30..34) e pontes
  const pontes = [[1, 15.5, 19.5], [1, -24, -20], [2, 2, 6], [2, -24, -20]];
  for (const n of [1, 2]) {
    const y = NIV[n];
    for (const s of [-1, 1]) {
      O.plano('piso', '#7d7468', -XG, s > 0 ? ZC - 0.5 : -ZC, XG, s > 0 ? ZC : -ZC + 0.5, y);
      ladrilhos(-XV, XV, s > 0 ? ZV : -ZC + 0.5, s > 0 ? ZC - 0.5 : -ZV, y, ['#ece7dd', '#e0dace'], 1.1);
      // laje da galeria (sem topo: o piso é o plano acima), com a borda do vão
      O.box('estrutura', '#f3f1ec', -XV, y - LJ, s > 0 ? ZV : -ZC, XV, y, s > 0 ? ZC : -ZV, 't');
      // faixa de acabamento na borda do vão (metal escovado)
      O.box('metal', '#c9cdd2', -XV, y - LJ - 0.02, s > 0 ? ZV - 0.02 : -ZV - 0.0, XV, y - 0.02, s > 0 ? ZV : -ZV + 0.02, 't');
    }
    for (const x0 of [-XG, XV]) {
      ladrilhos(x0, x0 + 4, -ZC + 0.5, ZC - 0.5, y, ['#ece7dd', '#e0dace'], 1.1);
      O.box('estrutura', '#f3f1ec', x0, y - LJ, -ZC, x0 + 4, y, ZC, 't');
    }
    for (const [nn, a, b] of pontes) if (nn === n) {
      ladrilhos(a, b, -ZV, ZV, y, ['#ece7dd', '#e0dace'], 1.0);
      O.box('estrutura', '#f3f1ec', a, y - LJ, -ZV, b, y, ZV, 't');
      O.box('metal', '#c9cdd2', a - 0.02, y - LJ - 0.02, -ZV, b + 0.02, y - 0.02, ZV, 't');
    }
  }
  S.pontes = pontes;
  // lajes das lojas (y − LJ..y) e cobertura: fundo = forro das lojas de baixo
  for (const n of [1, 2, 3]) {
    const y = n === 3 ? TETO : NIV[n];
    for (const s of [-1, 1]) O.box('estrutura', '#f3f1ec', -XG, y - LJ, s > 0 ? ZC : -ZF, XG, y, s > 0 ? ZF : -ZC, n === 3 ? '' : 't');
    if (n === 3) {
      for (const s of [-1, 1]) O.box('estrutura', '#f3f1ec', -XV, TETO - LJ, s > 0 ? ZV : -ZC, XV, TETO, s > 0 ? ZC : -ZV);
      for (const x0 of [-XG, XV]) O.box('estrutura', '#f3f1ec', x0, TETO - LJ, -ZC, x0 + 4, TETO, ZC);
    }
  }
  // luminárias redondas sob as galerias e ligações (forro de cada piso)
  for (const n of [1, 2, 3]) {
    const y = (n === 3 ? TETO : NIV[n]) - LJ - 0.006;
    for (let x = -32.5; x <= 32.6; x += 2.5) for (const z of [-4.85, 4.85]) octogono(O, 'luz', '#fff6dc', x, y, z, 0.16, false);
  }
  // colunas redondas na borda do vão
  for (let n = 0; n < 3; n++) for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) {
    O.cil('estrutura', '#eceae5', i * BAY, NIV[n], s * 3.95, 0.32, PE - LJ, 14, 0.32, false);
    if (n === 0) ob(S, i * BAY - 0.35, s * 3.95 - 0.35, i * BAY + 0.35, s * 3.95 + 0.35, 5, 'coluna');
  }
  // claraboia em abóbada sobre o vão + céu
  claraboia(S, -XV, XV, -ZV, ZV, TETO, 1.7);
  // paredes nas pontas dos pisos de cima (x = ±34): painel com propaganda
  for (const s of [-1, 1]) {
    const x = s * XG;
    O.box('estrutura', '#e7e2d8', s > 0 ? x : x - 0.25, FORRO, -ZC, s > 0 ? x + 0.25 : x, TETO - LJ, ZC);
  }
}
// octógono plano (luminária, base de pilar); baixo = face para baixo
function octogono(O, mat, cor, cx, y, cz, r, cima = true) {
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * TAU; const a1 = ((i + 1) / 8) * TAU;
    const p0 = [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r]; const p1 = [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r];
    if (cima) O.tri(mat, cor, [cx, y, cz], p1, p0); else O.tri(mat, cor, [cx, y, cz], p0, p1);
  }
}
// abóbada de vidro com arcos de metal e céu por cima (x0..x1 ao longo, z0..z1 de lado, base y, flecha f)
function claraboia(S, x0, x1, z0, z1, y, f, ceu = true) {
  const { O } = S; const N = 10; const zc = (z0 + z1) / 2; const rz = (z1 - z0) / 2;
  const P = (k) => { const a = Math.PI * (k / N); return [zc - Math.cos(a) * rz, y + Math.sin(a) * f]; };
  for (let k = 0; k < N; k++) {
    const [za, ya] = P(k); const [zb, yb] = P(k + 1);
    O.quad('vidro', '#ffffff', [x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb], [0, -1, 0]);
  }
  // arcos a cada ~3 m e terças
  for (let x = x0; x <= x1 + 1e-6; x += (x1 - x0) / Math.round((x1 - x0) / 3)) {
    for (let k = 0; k < N; k++) {
      const [za, ya] = P(k); const [zb, yb] = P(k + 1);
      const m = new THREE.Matrix4().makeRotationX(-Math.atan2(yb - ya, zb - za)).setPosition(x, ya, za);
      O.boxM('metal', '#e4e7ea', m, -0.06, -0.14, 0, 0.06, 0, Math.hypot(zb - za, yb - ya), 't');
    }
  }
  for (let k = 0; k <= N; k += 2) { const [z, yy] = P(k); O.box('metal', '#e4e7ea', x0, yy - 0.1, z - 0.05, x1, yy, z + 0.05, 't'); }
  // tímpanos (pontas em meia-lua)
  for (const x of [x0, x1]) for (let k = 0; k < N; k++) {
    const [za, ya] = P(k); const [zb, yb] = P(k + 1);
    O.tri('vidro', '#ffffff', [x, y, zc], [x, ya, za], [x, yb, zb]);
  }
  if (ceu) {
    // céu: degradê azul visto de baixo (só pela claraboia)
    const yc = y + f + 1.2; const nz = 6;
    for (let k = 0; k < nz; k++) {
      const za = z0 - 1 + ((z1 - z0 + 2) * k) / nz; const zb = z0 - 1 + ((z1 - z0 + 2) * (k + 1)) / nz;
      const t = Math.abs((za + zb) / 2 - zc) / (rz + 1);
      const cor = `#${new THREE.Color('#7fb6ea').lerp(new THREE.Color('#d7ecfb'), t).getHexString()}`;
      O.quad('luz', cor, [x0 - 1, yc, za], [x1 + 1, yc, za], [x1 + 1, yc, zb], [x0 - 1, yc, zb], [0, -1, 0]);
    }
    // nuvens chatas
    const r = lcg(Math.round(x0 * 13 + 777));
    for (let i = 0; i < Math.round((x1 - x0) / 6); i++) {
      const cx = x0 + r() * (x1 - x0); const cz = z0 + r() * (z1 - z0);
      for (let j = 0; j < 3; j++) octogono(O, 'luz', '#ffffff', cx + (j - 1) * 0.9, yc - 0.02, cz + (r() - 0.5) * 0.4, 0.6 + r() * 0.5, false);
    }
  }
}

// ---------------- lojas ----------------
// baia: x0 (canto oeste), s (+1 lojas em z > 0, frente virada para −z), y (piso), n (nível), i (baia 0..7)
function baia(S, x0, s, y) {
  const { O, P } = S;
  const V = (v) => s * (ZC + v);
  const L = {
    x0, s, y, U: (u) => x0 + u, V,
    yawC: s > 0 ? Math.PI : 0, // de frente para o corredor
    bx: (mat, cor, u0, y0, v0, u1, y1, v1, sem = '', topo = null) => { const za = V(v0); const zb = V(v1); O.box(mat, cor, x0 + u0, y + y0, Math.min(za, zb), x0 + u1, y + y1, Math.max(za, zb), sem, topo); },
    p: (tipo, u, yy, v, giro = 0, sx = 1, sy = 1, sz = 1, cor = null, grupo = 'geral') => P.add(tipo, x0 + u, y + yy, V(v), (s > 0 ? Math.PI : 0) + giro, sx, sy, sz, cor, grupo),
    // caixa de produto alinhada (du ao longo de x, dv ao longo de z)
    cx: (u, yy, v, du, h, dv, cor) => P.add('cx', x0 + u, y + yy, V(v), 0, du, h, dv, cor),
    placa: (reg, u, yy, v, w, h, dir) => O.placa(reg, x0 + u, y + yy, V(v), w, h, dir),
    dirC: s > 0 ? 'n' : 's', dirF: s > 0 ? 's' : 'n',
  };
  return L;
}
const COR_PISO = { roupa: '#d9d2c5', calcado: '#b89a7a', eletronico: '#cfd6dc', livraria: '#a77b52', brinquedo: '#cfe8f5', farmacia: '#f2f2ee', otica: '#e2e2de', esporte: '#5f6a72', cosmetico: '#f3e3e6', banco: '#c9cbcf', casa: '#c8ad8a', doces: '#e8d5c0' };
const COR_PAREDE = { roupa: '#f1ece4', calcado: '#efe3d3', eletronico: '#e8edf2', livraria: '#e9dcc6', brinquedo: '#fff3c4', farmacia: '#ffffff', otica: '#f4f4f2', esporte: '#2d3439', cosmetico: '#fbeef1', banco: '#eef1f6', casa: '#f2e8da', doces: '#f6e5d8' };
const PALETA = {
  vivo: ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#f06292', '#7cb342', '#3949ab'],
  roupa: ['#212121', '#eceff1', '#1a237e', '#b71c1c', '#795548', '#9e9e9e', '#f8bbd0', '#2e7d32', '#ffcc80', '#5c6bc0', '#c62828', '#00695c'],
  livro: ['#7b1f1f', '#1f3b73', '#2f5d2f', '#c9a227', '#3a3a3a', '#8e5b3a', '#e8e1cf', '#5e3a6e', '#b84d2e', '#2c6e7a'],
  remedio: ['#ffffff', '#e3f2fd', '#fff3e0', '#e8f5e9', '#fce4ec', '#1976d2', '#e53935', '#43a047', '#fbc02d'],
  cosm: ['#f8bbd0', '#ce93d8', '#ffffff', '#ffd54f', '#80cbc4', '#ef9a9a', '#b39ddb', '#212121'],
  casa: ['#d7ccc8', '#a1887f', '#ffffff', '#90a4ae', '#ffe0b2', '#80cbc4', '#bcaaa4'],
  doce: ['#5d4037', '#8d6e63', '#f48fb1', '#ffcc80', '#d32f2f', '#ffffff', '#4e342e'],
};
const pick = (r, l) => l[Math.floor(r() * l.length) % l.length];

// estante na parede lateral (lado 0: u ≈ 0; lado 1: u ≈ 8,5), de v0 a v1, com produtos
function estanteLado(S, L, lado, v0, v1, tipo, cor = '#f4f2ee', alt = 2.3) {
  const r = S.rnd; const prof = 0.45;
  const ua = lado ? BAY - 0.1 - prof : 0.1; const ub = ua + prof;
  L.bx('opaco', cor, lado ? ub - 0.04 : ua, 0, v0, lado ? ub : ua + 0.04, alt, v1);
  L.bx('opaco', '#8b8f94', ua, 0, v0, ub, 0.1, v1);
  for (const yy of [0.1, 0.55, 1.0, 1.45, 1.9].slice(0, alt > 2 ? 5 : 4)) {
    L.bx('opaco', cor, ua, yy, v0, ub, yy + 0.03, v1);
    produtos(S, L, lado ? ua + 0.03 : ua + 0.06, lado ? ub - 0.06 : ub - 0.03, v0 + 0.05, v1 - 0.05, yy + 0.03, tipo, r);
  }
}
// produtos numa prateleira (u0..u1 = fundo, v0..v1 = comprimento) a partir de yy
function produtos(S, L, u0, u1, v0, v1, yy, tipo, r) {
  const du = u1 - u0; const uc = (u0 + u1) / 2;
  let v = v0;
  while (v < v1 - 0.05) {
    let w; let h; let d = du * 0.9; let cor;
    if (tipo === 'livro') { w = 0.035 + r() * 0.03; h = 0.2 + r() * 0.1; d = Math.min(du, 0.2); cor = pick(r, PALETA.livro); }
    else if (tipo === 'sapato') { w = 0.3; h = 0.11 + r() * 0.04; d = Math.min(du, 0.22); cor = pick(r, PALETA.roupa); }
    else if (tipo === 'dobrada') { w = 0.36; h = 0.1 + Math.floor(r() * 4) * 0.06; cor = pick(r, PALETA.roupa); }
    else if (tipo === 'remedio') { w = 0.07 + r() * 0.06; h = 0.08 + r() * 0.1; cor = pick(r, PALETA.remedio); }
    else if (tipo === 'oculos') { w = 0.15; h = 0.05; d = 0.06; cor = r() < 0.5 ? '#111111' : pick(r, ['#5d4037', '#b0bec5', '#c62828', '#283593']); }
    else if (tipo === 'casa') { w = 0.2 + r() * 0.2; h = 0.12 + r() * 0.25; cor = pick(r, PALETA.casa); }
    else if (tipo === 'doce') { w = 0.12 + r() * 0.12; h = 0.06 + r() * 0.12; cor = pick(r, PALETA.doce); }
    else if (tipo === 'garrafa') { w = 0.07 + r() * 0.03; h = 0.16 + r() * 0.12; cor = pick(r, PALETA.cosm); }
    else { w = 0.18 + r() * 0.16; h = 0.14 + r() * 0.22; cor = pick(r, PALETA.vivo); }
    if (v + w > v1) break;
    h = Math.min(h, 0.4);
    if (tipo === 'garrafa') { for (const k of [-0.25, 0.25]) L.p('gar', uc + k * du * 0.8, yy, v + w / 2, 0, w, h, w, cor); }
    else if (tipo === 'brinquedo' && r() < 0.3) L.p('esf', uc, yy, v + w / 2, 0, Math.min(w, du * 0.8), Math.min(w, du * 0.8), Math.min(w, du * 0.8), cor);
    else if (tipo === 'remedio' || tipo === 'oculos') { for (const k of tipo === 'oculos' ? [0] : [-0.25, 0.25]) L.cx(uc + k * du * 0.8, yy, v + w / 2, tipo === 'oculos' ? d : du * 0.4, h, w * 0.92, cor); }
    else L.cx(uc, yy, v + w / 2, d, h, w * (tipo === 'livro' ? 0.96 : 0.92), cor);
    v += w + (tipo === 'livro' ? 0.002 : tipo === 'oculos' ? 0.08 : 0.025);
    if (tipo === 'livro' && r() < 0.04) v += 0.12;
  }
}
// arara (cabideiro) ao longo de u, com roupas penduradas
function arara(S, L, u0, u1, v, paleta = PALETA.roupa) {
  const r = S.rnd;
  for (const u of [u0, u1]) { L.bx('metal', '#b8bcc0', u - 0.02, 0, v - 0.25, u + 0.02, 0.03, v + 0.25); L.bx('metal', '#b8bcc0', u - 0.015, 0.03, v - 0.015, u + 0.015, 1.5, v + 0.015); }
  L.bx('metal', '#b8bcc0', u0, 1.48, v - 0.015, u1, 1.51, v + 0.015);
  const cor0 = pick(r, paleta);
  for (let u = u0 + 0.12; u < u1 - 0.1; u += 0.07 + r() * 0.03) {
    const longo = r() < 0.35;
    L.cx(u, longo ? 0.45 : 0.75, v, 0.035, longo ? 1.0 : 0.7, 0.46, r() < 0.4 ? cor0 : pick(r, paleta));
  }
}
// balcão de caixa (de frente para o corredor) com registradora
function balcao(S, L, u0, u1, v, cor = '#ffffff') {
  L.bx('opaco', cor, u0, 0, v, u1, 1.0, v + 0.6, '', '#4a4a4a');
  L.bx('opaco', '#2b2b2b', (u0 + u1) / 2 - 0.2, 1.0, v + 0.1, (u0 + u1) / 2 + 0.2, 1.12, v + 0.45);
  L.bx('luz', '#9fd3ff', (u0 + u1) / 2 - 0.16, 1.14, v + 0.18, (u0 + u1) / 2 + 0.16, 1.3, v + 0.2);
  L.bx('opaco', '#2b2b2b', (u0 + u1) / 2 - 0.18, 1.12, v + 0.2, (u0 + u1) / 2 + 0.18, 1.14, v + 0.32);
}
// mesa/ilha expositora
function ilha(S, L, u0, u1, v0, v1, h = 0.85, cor = '#ffffff', tampo = '#d8d2c8') { L.bx('opaco', cor, u0 + 0.05, 0, v0 + 0.05, u1 - 0.05, h - 0.04, v1 - 0.05); L.bx('opaco', tampo, u0, h - 0.04, v0, u1, h, v1); }

// uma loja (casca, vitrine, letreiro, por dentro conforme o tipo)
function loja(S, L, [nome, tipo, fundo, letra], n, chave) {
  const { O } = S; const r = S.rnd; const y = L.y;
  const zc = [L.U(4.25), y + 1.5, L.V(5.5)];
  // ---- casca (zona base): piso, vitrine, letreiro, fundo ----
  O.zona = 'base';
  L.bx('piso', COR_PISO[tipo] || '#d9d2c5', 0.1, 0, 0, BAY - 0.1, 0.004, ZF - ZC, 'b');
  // vitrine: vidro dos dois lados da porta (u 2,95..5,55), montantes, rodapé e travessa
  for (const [a, b] of [[0.1, 2.95], [5.55, BAY - 0.1]]) {
    L.bx('vidro', '#ffffff', a, 0.12, -0.02, b, VIT - 0.08, 0.0);
    L.bx('metal', '#9aa0a6', a, 0, -0.06, b, 0.12, 0.04);
  }
  for (const u of [0.1, 1.55, 2.95, 5.55, 7.0, BAY - 0.1]) L.bx('metal', '#9aa0a6', u - 0.035, 0, -0.06, u + 0.035, VIT, 0.04);
  L.bx('metal', '#9aa0a6', 0.1, VIT - 0.08, -0.06, BAY - 0.1, VIT, 0.04);
  // letreiro (caixa saliente na cor da loja) e testeira até o forro
  L.bx('opaco', fundo, 0.25, VIT, -0.16, BAY - 0.25, FAIXA, 0.0);
  L.placa(regLoja(S.A, nome, fundo, letra, tipo), 4.25, (VIT + FAIXA) / 2, -0.165, 6.0, 1.0, L.dirC);
  L.bx('estrutura', '#ebe7df', 0.1, VIT, 0.0, BAY - 0.1, FORRO, 0.15);
  // fundo da loja (porta do estoque) e luminárias
  L.bx('opaco', COR_PAREDE[tipo] || '#f1ece4', 0.1, 0, ZF - ZC - 0.2, BAY - 0.1, FORRO, ZF - ZC);
  L.bx('opaco', '#6f6a64', 6.4, 0, ZF - ZC - 0.24, 7.5, 2.15, ZF - ZC - 0.2);
  L.bx('opaco', '#3f3b37', 7.3, 1.0, ZF - ZC - 0.27, 7.36, 1.06, ZF - ZC - 0.24);
  for (const u of [2.2, 6.3]) for (const v of [2.0, 5.0, 8.0, 10.6]) L.bx('luz', '#fffaf0', u - 0.6, FORRO - 0.012, v - 0.12, u + 0.6, FORRO - 0.002, v + 0.12, 't');
  // logo da loja no fundo
  if (tipo !== 'eletronico') L.placa(regLoja(S.A, nome, fundo, letra, tipo), 3.0, 2.75, ZF - ZC - 0.205, 3.6, 0.6, L.dirC);
  // ---- por dentro (zona da loja: some longe) ----
  zona(S, chave, zc, 6.5);
  const parede = COR_PAREDE[tipo] || '#f1ece4';
  const pos = []; // lugares de gente de pé (vendedor, cliente) [u, v, giro, papel]
  const yawC = 0; const yawF = Math.PI;
  switch (tipo) {
    case 'roupa': case 'esporte': {
      const esp = tipo === 'esporte';
      L.bx('opaco', '#d6d0c6', 0.3, 0, 0.35, 2.7, 0.12, 1.6); L.bx('opaco', '#d6d0c6', 5.8, 0, 0.35, 8.2, 0.12, 1.6);
      for (const u of [1.0, 2.0, 6.5, 7.5]) { L.p('manequim', u, 0.12, 0.95, 0, 1, 1, 1, '#ffffff'); roupaManequim(S, L, u, 0.12, 0.95, r); }
      for (const v of [3.4, 5.8]) { arara(S, L, 0.9, 3.2, v, esp ? PALETA.vivo : PALETA.roupa); arara(S, L, 5.3, 7.6, v, esp ? PALETA.vivo : PALETA.roupa); }
      estanteLado(S, L, 0, 1.8, 10.6, esp ? 'sapato' : 'dobrada', parede);
      if (esp) { for (let k = 0; k < 3; k++) { const v = 2.4 + k * 2.6; L.bx('opaco', '#263238', 7.3, 0, v, 8.3, 0.6, v + 1.0); for (let q = 0; q < 9; q++) L.p('esf', 7.45 + (q % 3) * 0.3, 0.6 - 0.05 * (q % 2), v + 0.2 + Math.floor(q / 3) * 0.3, 0, 0.24, 0.24, 0.24, pick(r, ['#ffffff', '#ff6f00', '#fdd835', '#1e88e5'])); } }
      else estanteLado(S, L, 1, 1.8, 7.6, 'dobrada', parede);
      if (!esp) { L.bx('luz', '#e8eef2', 7.6, 0.3, 8.6, 8.38, 2.2, 10.4); L.p('manequim', 4.25, 0, 8.2, 0, 1, 1, 1); roupaManequim(S, L, 4.25, 0, 8.2, r); }
      balcao(S, L, 5.2, 7.0, 9.2, esp ? '#263238' : '#ffffff');
      pos.push([6.1, 10.2, yawC, 'vendedor'], [2.0, 4.6, Math.PI / 2, 'cliente'], [6.3, 7.0, -0.8, 'cliente']);
      break;
    }
    case 'calcado': {
      estanteLado(S, L, 0, 1.4, 10.6, 'sapato', '#5d4037'); estanteLado(S, L, 1, 1.4, 10.6, 'sapato', '#5d4037');
      for (const u of [1.2, 7.3]) { L.bx('opaco', '#5d4037', u - 0.5, 0, 0.5, u + 0.5, 0.7, 1.3); for (let q = 0; q < 3; q++) L.cx(u - 0.3 + q * 0.3, 0.7, 0.9, 0.12, 0.11, 0.28, pick(r, PALETA.roupa)); }
      for (const [u, v, g] of [[3.0, 4.0, Math.PI / 2], [5.5, 4.0, -Math.PI / 2], [3.0, 6.2, Math.PI / 2], [5.5, 6.2, -Math.PI / 2]]) L.p('pufe', u, 0, v, g, 1, 1, 1, '#8d6e63');
      ilha(S, L, 3.6, 4.9, 3.6, 6.6, 0.5, '#4e342e', '#6d4c41');
      for (let q = 0; q < 8; q++) L.cx(3.9 + (q % 2) * 0.6, 0.5, 3.9 + Math.floor(q / 2) * 0.7, 0.14, 0.12, 0.3, pick(r, PALETA.roupa));
      L.bx('luz', '#e8eef2', 3.8, 0.3, ZF - ZC - 0.23, 4.7, 2.0, ZF - ZC - 0.21);
      balcao(S, L, 5.6, 7.2, 8.6, '#5d4037');
      pos.push([6.4, 9.6, yawC, 'vendedor'], [4.25, 5.2, 0.3, 'vendedor'], [2.4, 7.5, Math.PI / 2, 'cliente']);
      S.assentosVida.push(...[[3.0, 4.0, Math.PI / 2], [5.5, 6.2, -Math.PI / 2]].map(([u, v, g]) => ({ x: L.U(u), z: L.V(v), giro: g + L.yawC, altura: 0.44, acao: 'sit', y })));
      break;
    }
    case 'eletronico': {
      for (const [k, u] of [[0, 1.6], [1, 4.25], [2, 6.9]]) { L.bx('opaco', '#111111', u - 1.05, 1.35, ZF - ZC - 0.26, u + 1.05, 2.55, ZF - ZC - 0.2); L.placa(regTV(S.A, k), u, 1.95, ZF - ZC - 0.265, 1.96, 1.1, L.dirC); }
      for (let q = 0; q < 4; q++) {
        const v = 2.4 + q * 2.0; const ladoU = [0.12, BAY - 0.12];
        for (const [j, u] of ladoU.entries()) { const uu = j ? u - 0.06 : u + 0.06; L.bx('opaco', '#111111', Math.min(u, uu), 1.4, v - 0.62, Math.max(u, uu), 2.15, v + 0.62); L.placa(regTV(S.A, (q + j) % 4), uu + (j ? -0.005 : 0.005), 1.775, v, 1.16, 0.65, j ? 'w' : 'e'); }
      }
      for (const [a, b] of [[1.1, 3.3], [5.2, 7.4]]) for (const v0 of [2.6, 5.4]) {
        ilha(S, L, a, b, v0, v0 + 1.1, 0.9, '#eceff1', '#ffffff');
        for (let q = 0; q < 6; q++) { const u = a + 0.25 + (q % 3) * ((b - a - 0.5) / 2); const v = v0 + 0.3 + Math.floor(q / 3) * 0.5; L.cx(u, 0.9, v, 0.09, 0.012, 0.17, '#1c1c1e'); L.bx('luz', pick(r, ['#64b5f6', '#81c784', '#ffb74d', '#e57373']), u - 0.038, 0.913, v - 0.072, u + 0.038, 0.916, v + 0.072, 'b'); }
      }
      balcao(S, L, 5.4, 7.2, 8.8, '#0d47a1');
      pos.push([6.3, 9.8, yawC, 'vendedor'], [2.2, 3.1, 0, 'cliente'], [6.3, 6.0, Math.PI, 'cliente'], [4.25, 4.4, 0.4, 'vendedor']);
      break;
    }
    case 'livraria': {
      estanteLado(S, L, 0, 1.0, 10.8, 'livro', '#6d4c41'); estanteLado(S, L, 1, 1.0, 7.6, 'livro', '#6d4c41');
      for (const [a, b, v0] of [[1.3, 3.1, 2.4], [5.4, 7.2, 2.4], [1.3, 3.1, 5.0]]) {
        ilha(S, L, a, b, v0, v0 + 1.2, 0.8, '#5d4037', '#8d6e63');
        for (let q = 0; q < 6; q++) { const st = 1 + Math.floor(r() * 4); for (let k = 0; k < st; k++) L.cx(a + 0.3 + (q % 3) * ((b - a - 0.6) / 2), 0.8 + k * 0.035, v0 + 0.32 + Math.floor(q / 3) * 0.56, 0.17, 0.033, 0.24, pick(r, PALETA.livro)); }
      }
      for (const [u, v, g] of [[6.0, 6.0, Math.PI * 0.75], [7.4, 6.6, -Math.PI * 0.6]]) L.p('estofada', u, 0, v, g, 1, 1, 1, '#2e7d32');
      L.bx('opaco', '#8d6e63', 6.45, 0, 6.75, 6.95, 0.45, 7.25);
      balcao(S, L, 2.0, 3.8, 9.0, '#5d4037');
      pos.push([2.9, 10.0, yawC, 'vendedor'], [1.0, 3.6, -Math.PI / 2, 'cliente'], [7.6, 3.0, Math.PI / 2, 'cliente']);
      S.assentosVida.push({ x: L.U(6.0), z: L.V(6.0), giro: Math.PI * 0.75 + L.yawC, altura: 0.46, acao: 'sit_read', y });
      break;
    }
    case 'brinquedo': {
      estanteLado(S, L, 0, 1.4, 10.6, 'brinquedo', '#ffffff'); estanteLado(S, L, 1, 1.4, 7.8, 'brinquedo', '#ffffff');
      for (const [u, v] of [[2.0, 3.2], [6.5, 3.2], [2.0, 6.4]]) { L.bx('opaco', pick(r, ['#e53935', '#1e88e5', '#fdd835']), u - 0.7, 0, v - 0.5, u + 0.7, 0.55, v + 0.5); for (let q = 0; q < 14; q++) L.p('esf', u - 0.55 + (q % 5) * 0.27, 0.48 + Math.floor(q / 5) * 0.05, v - 0.35 + (Math.floor(q / 5) % 3) * 0.33, 0, 0.26, 0.26, 0.26, pick(r, PALETA.vivo)); }
      // urso gigante
      const [ub, vb] = [6.6, 6.6];
      L.p('esf', ub, 0, vb, 0, 0.9, 0.85, 0.8, '#a1683a'); L.p('esf', ub, 0.75, vb, 0, 0.62, 0.6, 0.58, '#a1683a'); L.p('esf', ub - 0.24, 1.25, vb, 0, 0.2, 0.2, 0.15, '#8d5a2f'); L.p('esf', ub + 0.24, 1.25, vb, 0, 0.2, 0.2, 0.15, '#8d5a2f');
      L.p('esf', ub, 0.93, vb - 0.27, 0, 0.22, 0.18, 0.18, '#e0b48e');
      balcao(S, L, 4.0, 5.6, 9.2, '#fdd835');
      pos.push([4.8, 10.2, yawC, 'vendedor'], [3.6, 4.6, 0.6, 'cliente']);
      break;
    }
    case 'farmacia': {
      estanteLado(S, L, 0, 1.2, 8.0, 'remedio', '#ffffff'); estanteLado(S, L, 1, 1.2, 8.0, 'remedio', '#ffffff');
      for (const u of [2.5, 6.0]) { L.bx('opaco', '#ffffff', u - 0.3, 0, 2.0, u + 0.3, 1.55, 6.8); for (const yy of [0.1, 0.55, 1.0]) for (const sd of [-1, 1]) produtos(S, L, sd < 0 ? u - 0.3 : u, sd < 0 ? u : u + 0.3, 2.05, 6.75, yy, 'remedio', r); L.bx('opaco', '#ffffff', u - 0.3, 1.55, 2.0, u + 0.3, 1.58, 6.8); }
      L.bx('opaco', '#ffffff', 0.6, 0, 8.6, 7.9, 1.0, 9.2, '', '#00897b');
      for (const u of [2.0, 4.25, 6.5]) { L.bx('opaco', '#2b2b2b', u - 0.18, 1.0, 8.75, u + 0.18, 1.1, 9.05); }
      estanteLado(S, L, 0, 9.6, 11.0, 'remedio', '#ffffff'); estanteLado(S, L, 1, 9.6, 11.0, 'remedio', '#ffffff');
      L.placa(regFaixa(S.A, 'FARMÁCIA', '#00897b', '#ffffff', 256, 48), 4.25, 2.7, 9.0, 2.4, 0.45, L.dirC);
      L.bx('opaco', '#00897b', 3.05, 2.45, 8.98, 5.45, 2.95, 9.0);
      pos.push([2.0, 9.8, yawC, 'atendente'], [6.5, 9.8, yawC, 'vendedor'], [4.25, 8.1, Math.PI, 'cliente']);
      break;
    }
    case 'otica': {
      for (const lado of [0, 1]) {
        const u = lado ? BAY - 0.14 : 0.14;
        L.bx('opaco', '#ffffff', lado ? u - 0.06 : u - 0.04, 0.9, 1.5, lado ? u + 0.04 : u + 0.06, 2.4, 8.5);
        for (let k = 0; k < 6; k++) produtos(S, L, lado ? u - 0.12 : u + 0.06, lado ? u - 0.06 : u + 0.12, 1.6, 8.4, 1.0 + k * 0.22, 'oculos', r);
        for (let k = 0; k < 6; k++) L.bx('opaco', '#ffffff', lado ? u - 0.14 : u + 0.06, 0.98 + k * 0.22, 1.5, lado ? u - 0.06 : u + 0.14, 1.0 + k * 0.22, 8.5);
      }
      ilha(S, L, 3.4, 5.1, 2.4, 3.6, 1.0, '#eceff1', '#ffffff');
      for (let q = 0; q < 8; q++) L.cx(3.6 + (q % 4) * 0.42, 1.0, 2.75 + Math.floor(q / 4) * 0.5, 0.06, 0.05, 0.15, '#111111');
      for (const u of [2.2, 6.3]) { ilha(S, L, u - 0.6, u + 0.6, 6.6, 7.4, 0.75, '#ffffff', '#cfd8dc'); L.p('estofada', u, 0, 6.15, Math.PI, 1, 1, 1, '#37474f'); L.p('estofada', u, 0, 7.85, 0, 1, 1, 1, '#37474f'); L.bx('luz', '#e3eef5', u - 0.12, 0.75, 6.9, u + 0.12, 1.1, 6.95); }
      balcao(S, L, 5.6, 7.3, 9.6, '#263238');
      pos.push([6.4, 10.5, yawC, 'vendedor']);
      S.assentosVida.push({ x: L.U(2.2), z: L.V(6.15), giro: L.yawC + Math.PI, altura: 0.46, acao: 'sit_talk', y }, { x: L.U(2.2), z: L.V(7.85), giro: L.yawC, altura: 0.46, acao: 'sit_talk', y, perfil: 'vendedor' });
      break;
    }
    case 'cosmetico': {
      estanteLado(S, L, 0, 1.4, 10.6, 'garrafa', '#ffffff'); estanteLado(S, L, 1, 1.4, 8.0, 'garrafa', '#ffffff');
      for (const [u, v] of [[2.3, 3.2], [6.2, 3.2], [2.3, 6.4], [6.2, 6.4]]) {
        L.bx('opaco', '#f8bbd0', u - 0.6, 0, v - 0.45, u + 0.6, 0.9, v + 0.45, '', '#ffffff');
        for (let q = 0; q < 10; q++) L.p('gar', u - 0.45 + (q % 5) * 0.22, 0.9, v - 0.2 + Math.floor(q / 5) * 0.4, 0, 0.07, 0.16 + r() * 0.08, 0.07, pick(r, PALETA.cosm));
      }
      L.bx('luz', '#fff0f5', 7.6, 0.4, 8.8, 8.38, 2.2, 10.4);
      balcao(S, L, 3.4, 5.1, 9.2, '#f8bbd0');
      pos.push([4.25, 10.2, yawC, 'vendedor'], [3.4, 3.2, -Math.PI / 2, 'cliente'], [5.2, 6.4, Math.PI / 2, 'cliente']);
      break;
    }
    case 'banco': {
      // caixas eletrônicos na parede esquerda
      for (const v of [1.6, 2.7, 3.8]) caixaEletronico(S, L.U(0.1), y, L.V(v), L.s > 0 ? 1 : 1, 'e');
      // guichês com cadeira do funcionário e do cliente
      for (const u of [1.8, 4.25, 6.7]) {
        L.bx('opaco', '#eceff1', u - 0.85, 0, 7.6, u + 0.85, 1.05, 8.3, '', '#0d3b8c');
        L.bx('vidro', '#ffffff', u - 0.85, 1.05, 7.93, u + 0.85, 1.7, 7.95);
        L.bx('opaco', '#1c1c1e', u - 0.25, 1.05, 8.05, u + 0.25, 1.4, 8.1); L.bx('luz', '#90caf9', u - 0.22, 1.08, 8.04, u + 0.22, 1.37, 8.05);
        L.p('estofada', u, 0, 8.9, 0, 1, 1, 1, '#0d3b8c'); L.p('estofada', u, 0, 7.0, Math.PI, 1, 1, 1, '#90a4ae');
        S.assentosVida.push({ x: L.U(u), z: L.V(8.9), giro: L.yawC, altura: 0.46, acao: 'sit_type', perfil: 'recepcionista', y });
        if (u < 4) S.assentosVida.push({ x: L.U(u), z: L.V(7.0), giro: L.yawC + Math.PI, altura: 0.46, acao: 'sit_talk', y });
      }
      // espera
      for (let k = 0; k < 4; k++) L.p('estofada', 7.7, 0, 2.2 + k * 0.62, -Math.PI / 2 * (L.s > 0 ? -1 : 1), 1, 1, 1, '#90a4ae');
      S.assentosVida.push({ x: L.U(7.7), z: L.V(2.84), giro: L.yawC + (L.s > 0 ? Math.PI / 2 : -Math.PI / 2), altura: 0.46, acao: 'sit_phone', y });
      L.placa(regFaixa(S.A, 'SENHA 042  GUICHÊ 2', '#111111', '#ff5252', 256, 48), 4.25, 2.6, 6.0, 1.6, 0.3, L.dirC);
      L.bx('opaco', '#111111', 3.43, 2.43, 6.02, 5.07, 2.77, 6.1);
      break;
    }
    case 'casa': {
      estanteLado(S, L, 0, 1.4, 10.6, 'casa', '#d7ccc8'); estanteLado(S, L, 1, 1.4, 8.0, 'casa', '#d7ccc8');
      for (const [a, b, v0] of [[1.4, 3.2, 2.8], [5.3, 7.1, 2.8], [1.4, 3.2, 5.8], [5.3, 7.1, 5.8]]) {
        ilha(S, L, a, b, v0, v0 + 1.1, 0.75, '#8d6e63', '#bcaaa4');
        L.p('gar', a + 0.4, 0.75, v0 + 0.5, 0, 0.18, 0.35, 0.18, pick(r, PALETA.casa));
        L.p('esf', b - 0.5, 0.75, v0 + 0.55, 0, 0.3, 0.2, 0.3, pick(r, PALETA.casa)); L.cx((a + b) / 2, 0.75, v0 + 0.55, 0.3, 0.04, 0.3, '#ffffff');
      }
      balcao(S, L, 5.6, 7.3, 9.2, '#8d6e63');
      pos.push([6.4, 10.2, yawC, 'vendedor'], [4.25, 4.2, 0.2, 'cliente']);
      break;
    }
    case 'doces': {
      estanteLado(S, L, 0, 1.4, 10.6, 'doce', '#5d4037'); estanteLado(S, L, 1, 1.4, 8.0, 'doce', '#5d4037');
      L.bx('opaco', '#4e342e', 1.5, 0, 5.4, 7.0, 1.0, 6.1, '', '#d7ccc8'); L.bx('vidro', '#ffffff', 1.5, 1.0, 5.4, 7.0, 1.3, 5.42);
      for (let q = 0; q < 22; q++) L.cx(1.7 + (q % 11) * 0.48, 1.0, 5.6 + Math.floor(q / 11) * 0.3, 0.3, 0.06, 0.2, pick(r, PALETA.doce));
      pos.push([4.25, 6.8, yawC, 'vendedor'], [3.0, 4.6, Math.PI, 'cliente']);
      break;
    }
  }
  return pos;
}
// roupa no manequim (blusa e calça/saia), cores do sorteio
function roupaManequim(S, L, u, yy, v, r) {
  const c = pick(r, PALETA.roupa);
  L.cx(u, yy + 0.93, v, 0.44, 0.6, 0.26, c);
  L.cx(u, yy + 0.24, v, 0.38, 0.72, 0.18, r() < 0.5 ? pick(r, ['#1a237e', '#212121', '#795548', '#eceff1']) : c);
}
// caixa eletrônico (x, y, z na parede; dir = para onde a tela olha)
function caixaEletronico(S, x, y, z, _s, dir) {
  const { O } = S; const dx = dir === 'e' ? 1 : dir === 'w' ? -1 : 0; const dz = dir === 's' ? 1 : dir === 'n' ? -1 : 0;
  const bx = (a, y0, b, c, y1, d, cor, mat = 'opaco') => { // a..c ao longo da parede, b..d para fora
    if (dx) O.box(mat, cor, Math.min(x + dx * b, x + dx * d), y + y0, z + a, Math.max(x + dx * b, x + dx * d), y + y1, z + c);
    else O.box(mat, cor, x + a, y + y0, Math.min(z + dz * b, z + dz * d), x + c, y + y1, Math.max(z + dz * b, z + dz * d));
  };
  bx(-0.38, 0, 0, 0.38, 1.85, 0.55, '#37474f'); bx(-0.4, 1.85, 0, 0.4, 2.05, 0.6, '#0d3b8c');
  bx(-0.36, 0.95, 0.55, 0.36, 1.0, 0.75, '#263238'); bx(-0.2, 1.2, 0.552, 0.2, 1.5, 0.555, '#4fc3f7', 'luz');
  bx(-0.22, 1.05, 0.55, -0.05, 1.12, 0.62, '#9e9e9e');
}

// todas as baias (três pisos, dois lados) e divisórias
function lojas(S) {
  const { O } = S;
  for (let n = 0; n < 3; n++) for (const s of [1, -1]) {
    const y = NIV[n];
    O.zona = 'base';
    for (let k = 0; k <= 8; k++) {
      if (n === 0 && s < 0 && [3, 4, 6, 7].includes(k)) continue; // saguão do cinema e supermercado são vãos inteiros
      const x = -XG + k * BAY;
      O.box('estrutura', '#e9e5de', x - 0.1, y, s > 0 ? ZC : -ZF, x + 0.1, y + FORRO, s > 0 ? ZF : -ZC);
      // pilastra revestida na frente
      O.box('metal', '#cfd3d7', x - 0.17, y, s > 0 ? ZC - 0.08 : -ZC - 0.12, x + 0.17, y + FORRO, s > 0 ? ZC + 0.12 : -ZC + 0.08);
    }
    for (let i = 0; i < 8; i++) {
      const x0 = -XG + i * BAY;
      let info = null;
      if (n === 0) info = s > 0 ? LOJAS_N0[i] : LOJAS_S0[i] || null;
      else info = LOJAS_CIMA[(n - 1) * 16 + (s > 0 ? 0 : 8) + i];
      if (!info) continue;
      const L = baia(S, x0, s, y);
      const pos = loja(S, L, info, n, `L${n}${s > 0 ? 'n' : 's'}${i}`);
      for (const [u, v, g, papel] of pos) {
        const x = L.U(u); const z = L.V(v); const yaw = L.yawC + g;
        if (n === 0) {
          if (papel === 'cliente') S.R.postos.push({ x, z, giro: yaw, acao: S.rnd() < 0.5 ? 'browse' : 'look_down' });
          else S.postosLoja.push({ x, z, giro: yaw, acao: S.rnd() < 0.5 ? 'idle' : 'arms_crossed', perfil: papel === 'atendente' ? 'atendente' : 'vendedor' });
        } else S.parados.push({ x, y, z, yaw, papel });
      }
      // obstáculos do térreo: vitrines (dos dois lados da porta) e o interior como um todo menos o corredor da porta
      if (n === 0) {
        ob(S, x0, s * ZC - 0.1, x0 + 2.95, s * ZC + 0.1, 3.4, 'vitrine'); ob(S, x0 + 5.55, s * ZC - 0.1, x0 + BAY, s * ZC + 0.1, 3.4, 'vitrine');
      }
    }
  }
}

// ---------------- saguão do cinema (térreo, lado sul, x −17..8,5) ----------------
function regCine(A) {
  return A.reg('cine', 768, 96, (g, w, h) => {
    g.fillStyle = '#120a24'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { g.fillStyle = i % 2 ? '#ffd54f' : '#ffffff'; g.beginPath(); g.arc(14 + i * ((w - 28) / 25), 8, 3, 0, TAU); g.fill(); g.beginPath(); g.arc(14 + i * ((w - 28) / 25), h - 8, 3, 0, TAU); g.fill(); }
    estrela(g, w * 0.12, h / 2, h * 0.32, '#ffd54f'); estrela(g, w * 0.88, h / 2, h * 0.32, '#ffd54f');
    texto(g, 'CINE ESTRELA', w / 2, h * 0.52, w * 0.66, h * 0.66, '#ffd54f', 900, { contorno: '#7a1f00' });
  });
}
function regCombo(A) {
  return A.reg('combo', 384, 160, (g, w, h) => {
    g.fillStyle = '#b71c1c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#b71c1c'; g.fillRect(i * (w / 12), 0, w / 12, h * 0.12); }
    const pip = (cx, cy, k) => { g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(cx - 24 * k, cy - 20 * k); g.lineTo(cx + 24 * k, cy - 20 * k); g.lineTo(cx + 17 * k, cy + 34 * k); g.lineTo(cx - 17 * k, cy + 34 * k); g.closePath(); g.fill(); g.fillStyle = '#d50000'; g.fillRect(cx - 6 * k, cy - 20 * k, 12 * k, 54 * k); for (let j = 0; j < 7; j++) { g.fillStyle = '#fff59d'; g.beginPath(); g.arc(cx - 20 * k + j * 6.7 * k, cy - 24 * k - (j % 2) * 6 * k, 8 * k, 0, TAU); g.fill(); } };
    pip(w * 0.16, h * 0.55, 1.2); pip(w * 0.84, h * 0.55, 1.2);
    texto(g, 'COMBO PIPOCA\n+ REFRI', w / 2, h * 0.45, w * 0.55, h * 0.5, '#ffffff', 900);
    texto(g, 'R$ 39,90', w / 2, h * 0.84, w * 0.4, h * 0.2, '#ffeb3b', 900);
  });
}
function saguaoCinema(S) {
  const { O, A } = S; const x0 = -17; const x1 = 8.5; const z0 = -ZF; const z1 = -ZC;
  zona(S, 'base', [0, 0, 0], 999);
  // piso: carpete escuro com estrelas perto do balcão, porcelanato na entrada
  for (let x = x0; x < x1 - 1e-6; x += 1.0) for (let z = z0; z < z1 - 2.5; z += 1.0) O.plano('opaco', (Math.round(x) + Math.round(z)) % 2 ? '#2a2350' : '#241d47', x, z, Math.min(x1, x + 1), Math.min(z1 - 2.5, z + 1), 0.004);
  O.plano('piso', '#3a3340', x0, z1 - 2.5, x1, z1, 0.0);
  // forro escuro com pontinhos de luz
  O.plano('opaco', '#17142a', x0, z0, x1, z1, FORRO - 0.012, false);
  const r = lcg(4242);
  for (let i = 0; i < 140; i++) octogono(O, 'luz', '#fff3c4', x0 + 0.3 + r() * (x1 - x0 - 0.6), FORRO - 0.016, z0 + 0.3 + r() * (z1 - z0 - 0.6), 0.03 + r() * 0.025, false);
  // fachada aberta: letreiro largo
  O.box('opaco', '#120a24', x0 + 0.2, VIT + 0.2, z1 - 0.02, x1 - 0.2, FORRO, z1 + 0.18);
  O.placa(regCine(A), (x0 + x1) / 2, (VIT + 0.2 + FORRO) / 2, z1 + 0.185, 12.8, 1.6, 's');
  for (let x = x0 + 0.6; x < x1 - 0.4; x += 0.8) octogono(O, 'luz', '#ffe082', x, VIT + 0.19, z1 + 0.08, 0.05, false);
  // parede do fundo (z −18) com a entrada do corredor da sala (x 5..7)
  O.box('opaco', '#2b1d3a', x0, 0, z0 - 0.2, 5, FORRO, z0); O.box('opaco', '#2b1d3a', 7, 0, z0 - 0.2, x1, FORRO, z0); O.box('opaco', '#2b1d3a', 5, 3.0, z0 - 0.2, 7, FORRO, z0);
  O.box('metal', '#c9a227', 4.9, 0, z0 - 0.22, 5.0, 3.1, z0 + 0.02); O.box('metal', '#c9a227', 7.0, 0, z0 - 0.22, 7.1, 3.1, z0 + 0.02); O.box('metal', '#c9a227', 4.9, 3.0, z0 - 0.22, 7.1, 3.1, z0 + 0.02);
  O.placa(regFaixa(A, 'SALA 1', '#111111', '#ffd54f', 192, 48), 6, 3.45, z0 + 0.005, 1.6, 0.4, 's');
  // bilheteria (x −16..−9): balcão, vidro, telas de horário
  zona(S, 'saguao', [-4, 1.5, -12], 13);
  const bil = [-16.2, -9.4];
  O.box('opaco', '#3b1f5c', bil[0], 0, -16.0, bil[1], 1.1, -15.6, '', '#c9a227');
  O.box('vidro', '#ffffff', bil[0], 1.1, -15.82, bil[1], 2.5, -15.8);
  for (let x = bil[0]; x <= bil[1] + 1e-6; x += (bil[1] - bil[0]) / 3) O.box('metal', '#c9a227', x - 0.03, 1.1, -15.86, x + 0.03, 2.55, -15.76);
  O.box('opaco', '#3b1f5c', bil[0], 2.5, -16.0, bil[1], 2.75, -15.6);
  O.placa(regFaixa(A, 'BILHETERIA', '#3b1f5c', '#ffd54f', 256, 48), (bil[0] + bil[1]) / 2, 2.625, -15.595, 2.6, 0.22, 's');
  for (const x of [-15.1, -12.8, -10.5]) { O.box('opaco', '#1c1c1e', x - 0.22, 1.1, -15.98, x + 0.22, 1.42, -15.9); O.box('luz', '#90caf9', x - 0.2, 1.12, -15.9, x + 0.2, 1.4, -15.89); }
  O.box('opaco', '#0b0f1a', -14.95, 2.65, z0, -10.65, 4.85, z0 + 0.03);
  O.placa(regHorarios(A), -12.8, 3.75, z0 + 0.035, 4.0, 2.0, 's');
  ob(S, bil[0], -16.0, bil[1], -15.6, 1.1, 'bilheteria');
  // filas com pedestal e fita
  for (const x of [-15.6, -13.3, -11.0, -9.9]) { O.cil('metal', '#c9a227', x, 0, -12.6, 0.18, 0.04, 10); O.cil('metal', '#c9a227', x, 0.04, -12.6, 0.035, 0.96, 8); }
  O.box('opaco', '#b71c1c', -15.6, 0.86, -12.62, -9.9, 0.92, -12.58);
  ob(S, -15.8, -12.8, -9.7, -12.4, 1, 'fita');
  // bomboniere (x −5..3): balcão de vidro, pipoqueira, doces, painel
  const bb = [-5.2, 3.0];
  O.box('opaco', '#b71c1c', bb[0], 0, -16.0, bb[1], 0.95, -15.6, '', '#ffffff');
  O.box('vidro', '#ffffff', bb[0] + 0.1, 0.25, -15.6, bb[1] - 0.1, 0.9, -15.58);
  for (let i = 0; i < 26; i++) S.P.add('cx', bb[0] + 0.35 + (i % 13) * 0.6, 0.3 + Math.floor(i / 13) * 0.3, -15.8, 0, 0.4, 0.14, 0.25, pick(r, PALETA.doce));
  O.box('opaco', '#eceff1', bb[0], 0, z0 + 0.0, bb[1], 0.95, z0 + 0.6, '', '#9e9e9e');
  // pipoqueiras (caixa de vidro com pipoca)
  for (const x of [-4.3, -2.7]) { O.box('opaco', '#b71c1c', x - 0.5, 0.95, z0 + 0.05, x + 0.5, 1.1, z0 + 0.55); O.box('vidro', '#ffffff', x - 0.5, 1.1, z0 + 0.05, x + 0.5, 1.9, z0 + 0.55); O.box('opaco', '#fff59d', x - 0.46, 1.1, z0 + 0.09, x + 0.46, 1.42, z0 + 0.51); O.box('opaco', '#b71c1c', x - 0.52, 1.9, z0 + 0.03, x + 0.52, 2.05, z0 + 0.57); }
  // máquinas de refri e copos
  for (let i = 0; i < 4; i++) { const x = -0.6 + i * 0.45; O.box('opaco', '#263238', x - 0.2, 0.95, z0 + 0.1, x + 0.2, 1.6, z0 + 0.55); O.box('luz', pick(r, ['#e53935', '#fb8c00', '#43a047', '#1e88e5']), x - 0.16, 1.4, z0 + 0.55, x + 0.16, 1.55, z0 + 0.551); }
  for (let i = 0; i < 6; i++) S.P.add('gar', 1.4 + (i % 3) * 0.3, 0.95, z0 + 0.25 + Math.floor(i / 3) * 0.2, 0, 0.12, 0.22, 0.12, i % 2 ? '#b71c1c' : '#ffffff');
  O.box('opaco', '#111111', -5.1, 2.65, z0, 3.1, 4.35, z0 + 0.03);
  O.placa(regCombo(A), -3.2, 3.5, z0 + 0.035, 3.6, 1.5, 's'); O.placa(regCombo(A), 1.2, 3.5, z0 + 0.035, 3.6, 1.5, 's');
  O.placa(regFaixa(A, 'BOMBONIERE', '#b71c1c', '#ffffff', 256, 48), -1.1, 4.68, z0 + 0.005, 2.6, 0.48, 's');
  ob(S, bb[0], -16.0, bb[1], -15.6, 1, 'bomboniere'); ob(S, bb[0], z0, bb[1], z0 + 0.6, 1, 'bomboniere');
  // cartazes iluminados na parede oeste e totens de papelão
  FILMES.forEach((f, i) => {
    const z = -16.2 + i * 1.5; if (z > z1 - 1.0) return;
    O.box('opaco', '#111111', x0 + 0.1, 1.15, z - 0.58, x0 + 0.18, 2.85, z + 0.58);
    O.placa(regCartaz(A, f, i), x0 + 0.185, 2.0, z, 1.0, 1.5, 'e');
  });
  for (const [x, z, i] of [[6.5, -9.2, 0], [-7.0, -8.6, 2]]) {
    O.box('opaco', '#111111', x - 0.5, 0, z - 0.25, x + 0.5, 0.05, z + 0.25);
    O.box('opaco', '#222222', x - 0.5, 0.05, z - 0.03, x + 0.5, 1.95, z + 0.0);
    O.placa(regCartaz(A, FILMES[i], i), x, 1.0, z + 0.005, 1.0, 1.5, 's');
    ob(S, x - 0.5, z - 0.25, x + 0.5, z + 0.25, 2, 'totem');
  }
  // sofás de espera junto à parede leste
  for (let k = 0; k < 4; k++) S.P.add('estofada', 8.1, 0, -15.6 + k * 0.62, -Math.PI / 2, 1, 1, 1, '#4a148c');
  ob(S, 7.75, -16, 8.4, -13.4, 1, 'sofa');
  S.assentosVida.push({ x: 8.1, z: -14.98, giro: -Math.PI / 2, altura: 0.46, acao: 'sit_phone', y: 0 }, { x: 8.1, z: -13.74, giro: -Math.PI / 2, altura: 0.46, acao: 'sit_talk', y: 0 });
  // funcionários (filas: bilheteria e bomboniere vêm primeiro na lista de postos)
  S.postosFila.push({ x: -12.8, z: -16.4, giro: 0, acao: 'idle', perfil: 'atendente' });
  S.postosFila.push({ x: -1.1, z: -16.4, giro: 0, acao: 'idle', perfil: 'atendente' });
  S.postosLoja.push({ x: -15.1, z: -16.4, giro: 0, acao: 'type_stand', perfil: 'atendente' }, { x: 1.5, z: -16.4, giro: 0, acao: 'idle', perfil: 'atendente' });
}

// ---------------- supermercado (térreo, lado sul, x 8,5..34) ----------------
function supermercado(S) {
  const { O, A } = S; const x0 = 8.5; const x1 = XG; const z0 = -ZF; const z1 = -ZC; const r = S.rnd;
  zona(S, 'base', [0, 0, 0], 999);
  O.plano('piso', '#e4e6e3', x0 + 0.1, z0, x1, z1, 0.004);
  // vitrine com entrada (x 11..15) e saída (x 29..32)
  const vaos = [[x0 + 0.1, 11], [15, 29], [32, x1]];
  for (const [a, b] of vaos) { O.box('vidro', '#ffffff', a, 0.12, z1 - 0.02, b, VIT - 0.08, z1); O.box('metal', '#9aa0a6', a, 0, z1 - 0.06, b, 0.12, z1 + 0.04); }
  for (let x = x0 + 0.1; x <= x1 + 1e-6; x += (x1 - x0 - 0.1) / 12) { if ((x > 11.05 && x < 14.95) || (x > 29.05 && x < 31.95)) continue; O.box('metal', '#9aa0a6', x - 0.035, 0, z1 - 0.06, x + 0.035, VIT, z1 + 0.04); }
  for (const x of [11, 15, 29, 32]) O.box('metal', '#9aa0a6', x - 0.035, 0, z1 - 0.06, x + 0.035, VIT, z1 + 0.04);
  O.box('metal', '#9aa0a6', x0 + 0.1, VIT - 0.08, z1 - 0.06, x1, VIT, z1 + 0.04);
  O.box('opaco', '#2e7d32', x0 + 0.3, VIT, z1 - 0.0, x1 - 0.3, FAIXA, z1 + 0.16);
  O.placa(regFaixa(A, 'SUPERMERCADO BOM PREÇO', '#2e7d32', '#fff176', 768, 64), (x0 + x1) / 2, (VIT + FAIXA) / 2, z1 + 0.165, 12.0, 1.0, 's');
  O.box('estrutura', '#ebe7df', x0 + 0.1, VIT, z1 - 0.15, x1, FORRO, z1);
  for (let k = 0; k < 2; k++) ob(S, vaos[k + 1][0] - (k ? 0 : 0), z1 - 0.1, vaos[k + 1][1], z1 + 0.1, 3.4, 'vitrine');
  ob(S, x0, z1 - 0.1, 11, z1 + 0.1, 3.4, 'vitrine');
  // fundo e luz
  O.box('opaco', '#f1f4ef', x0 + 0.1, 0, z0, x1, FORRO, z0 + 0.2);
  for (let x = 10.5; x < 33; x += 3.0) for (const z of [-16, -13.2, -10.4, -7.8]) O.box('luz', '#fbfff4', x - 0.7, FORRO - 0.012, z - 0.12, x + 0.7, FORRO - 0.002, z + 0.12, 't');
  zona(S, 'mercado', [21, 1.5, -12], 12);
  // freezers no fundo (portas de vidro acesas)
  for (let x = 15.5; x < 33.4; x += 1.2) {
    O.box('opaco', '#eceff1', x, 0, z0 + 0.2, x + 1.18, 2.2, z0 + 1.0);
    O.box('luz', '#d9f1ff', x + 0.05, 0.25, z0 + 1.0, x + 1.13, 1.95, z0 + 1.004);
    for (let k = 0; k < 4; k++) S.P.add('cx', x + 0.59, 0.3 + k * 0.42, z0 + 0.8, 0, 0.9, 0.3, 0.3, pick(r, ['#1565c0', '#e53935', '#fdd835', '#ffffff', '#43a047']));
  }
  ob(S, 15.5, z0, 33.5, z0 + 1.0, 2.2, 'freezer');
  O.placa(regFaixa(A, 'FRIOS E CONGELADOS', '#1565c0', '#ffffff', 384, 48), 24.5, 2.65, z0 + 0.205, 4.0, 0.5, 's');
  // gôndolas (ao longo de z)
  for (let k = 0; k < 6; k++) {
    const x = 17.2 + k * 2.6; const za = -15.8; const zb = -10.8;
    O.box('opaco', '#e0e0e0', x - 0.45, 0, za, x + 0.45, 0.1, zb); O.box('opaco', '#f5f5f5', x - 0.04, 0, za, x + 0.04, 1.8, zb);
    for (const yy of [0.1, 0.55, 1.0, 1.45]) for (const sd of [-1, 1]) {
      O.box('opaco', '#f5f5f5', sd < 0 ? x - 0.45 : x + 0.04, yy, za, sd < 0 ? x - 0.04 : x + 0.45, yy + 0.03, zb);
      for (let z = za + 0.06; z < zb - 0.2;) { const w = 0.12 + r() * 0.16; const h = 0.12 + r() * 0.25; const cor = pick(r, PALETA.vivo); if (k % 3 === 1) S.P.add('gar', x + sd * 0.25, yy + 0.03, z + w / 2, 0, 0.1, h + 0.05, 0.1, cor); else S.P.add('cx', x + sd * 0.25, yy + 0.03, z + w / 2, 0, 0.34, h, w * 0.9, cor); z += w + 0.03; }
    }
    O.placa(regPromo(A, ['OFERTA!', 'R$ 4,99', 'LEVE 3\nPAGUE 2', 'PREÇO BAIXO', 'SÓ HOJE', 'R$ 9,90'][k]), x, 2.0, zb + 0.01, 0.8, 0.4, 's');
    O.box('opaco', '#ffeb3b', x - 0.42, 1.79, zb - 0.01, x + 0.42, 2.21, zb + 0.005);
    ob(S, x - 0.45, za, x + 0.45, zb, 1.8, 'gondola');
  }
  // hortifrúti (bancas inclinadas com frutas)
  const frutas = [['#ff9800', 0.09], ['#e53935', 0.085], ['#fdd835', 0.1], ['#7cb342', 0.16], ['#c62828', 0.07], ['#8bc34a', 0.08], ['#6a1b9a', 0.06], ['#ffb300', 0.09]];
  for (let k = 0; k < 3; k++) {
    const za = -16.2 + k * 2.4; const zb = za + 1.5;
    O.box('opaco', '#8d6e63', 9.6, 0, za, 13.8, 0.8, zb);
    for (let c = 0; c < 4; c++) {
      const [cor, rf] = frutas[(k * 4 + c) % frutas.length]; const xa = 9.7 + c * 1.02;
      O.box('opaco', '#a1887f', xa, 0.8, za + 0.05, xa + 0.98, 0.86, zb - 0.05);
      for (let i = 0; i < 18; i++) S.P.add('esf', xa + 0.12 + (i % 6) * 0.15, 0.84 + Math.floor(i / 6) * 0.02, za + 0.2 + Math.floor(i / 6) * 0.42 + (i % 2) * 0.06, 0, rf * 2, rf * (cor === '#fdd835' ? 1.4 : 2), rf * 2, cor);
    }
    ob(S, 9.6, za, 13.8, zb, 0.9, 'banca');
  }
  O.placa(regFaixa(A, 'HORTIFRÚTI', '#43a047', '#ffffff', 256, 48), 11.7, 3.4, -11.4, 2.4, 0.45, 's');
  O.box('opaco', '#43a047', 10.5, 3.15, -11.42, 12.9, 3.65, -11.41);
  // caixas (esteira ao longo de z) perto da frente
  for (const x of [17.5, 20.5, 23.5, 26.5]) {
    O.box('opaco', '#eceff1', x - 0.35, 0, -9.6, x + 0.35, 0.9, -7.6, '', '#424242');
    O.box('opaco', '#1a1a1a', x - 0.3, 0.9, -9.5, x + 0.3, 0.93, -8.3);
    O.box('opaco', '#2b2b2b', x - 0.2, 0.9, -8.1, x + 0.2, 1.05, -7.75); O.box('luz', '#81d4fa', x - 0.17, 1.08, -7.95, x + 0.17, 1.3, -7.93);
    O.cil('metal', '#9e9e9e', x + 0.3, 0.9, -9.5, 0.03, 1.5, 6); O.box('luz', '#ffeb3b', x + 0.15, 2.4, -9.6, x + 0.45, 2.7, -9.4);
    ob(S, x - 0.35, -9.6, x + 0.35, -7.6, 1, 'caixa');
    S.postosLoja.push({ x: x + 0.85, z: -8.4, giro: -Math.PI / 2, acao: 'type_stand', perfil: 'caixa' });
  }
  // carrinhos na entrada
  for (let k = 0; k < 5; k++) S.P.add('carrinho', 9.3 + k * 0.0, 0, -8.6 + k * 0.38, Math.PI, 1, 1, 1);
  ob(S, 8.9, -9.2, 9.7, -6.9, 1, 'carrinhos');
  S.R.postos.push({ x: 20, z: -12.8, giro: Math.PI / 2, acao: 'browse' }, { x: 24.9, z: -14.0, giro: -Math.PI / 2, acao: 'look_down' }, { x: 14.4, z: -14.0, giro: -Math.PI / 2, acao: 'browse' });
}

// ---------------- BRASILEIRANAS (âncora, térreo, x −56..−34) ----------------
function brasileiranas(S) {
  const { O, A } = S; const x0 = -XA; const x1 = -XG; const z0 = -ZF; const z1 = ZF; const r = S.rnd;
  zona(S, 'base', [0, 0, 0], 999);
  // piso branco com caminho vermelho no meio
  for (let x = x0; x < x1 - 1e-6; x += 1.5) for (let z = z0; z < z1 - 1e-6; z += 1.5) {
    const meio = Math.abs(z + 0.75) < 2.2;
    O.plano('piso', meio ? ((Math.round(x / 1.5) % 2) ? '#c62828' : '#d32f2f') : ((Math.round(x / 1.5) + Math.round(z / 1.5)) % 2 ? '#f4f2ee' : '#e9e6e0'), x, z, Math.min(x1, x + 1.5), Math.min(z1, z + 1.5), 0.002);
  }
  // paredes (norte, sul, oeste) e forro com laje
  O.box('opaco', '#f5f5f5', x0 - 0.2, 0, z1, x1, FORRO, z1 + 0.2); O.box('opaco', '#f5f5f5', x0 - 0.2, 0, z0 - 0.2, x1, FORRO, z0);
  O.box('opaco', '#f5f5f5', x0 - 0.2, 0, z0, x0, FORRO, z1);
  O.box('opaco', '#d50f1f', x0, 2.6, z0, x0 + 0.02, 3.0, z1); O.box('opaco', '#d50f1f', x0, 2.6, z1 - 0.02, x1, 3.0, z1); O.box('opaco', '#d50f1f', x0, 2.6, z0, x1, 3.0, z0 + 0.02);
  O.box('estrutura', '#f3f1ec', x0 - 0.2, FORRO, z0 - 0.2, x1, FORRO + LJ, z1 + 0.2);
  for (let x = x0 + 1.5; x < x1 - 0.5; x += 3) for (let z = z0 + 1.5; z < z1; z += 3) O.box('luz', '#ffffff', x - 0.9, FORRO - 0.012, z - 0.1, x + 0.9, FORRO - 0.002, z + 0.1, 't');
  // fachada: portal vermelho e letreiro BRASILEIRANAS (letras brancas) sobre a entrada larga
  O.box('opaco', '#d50f1f', x1 - 0.05, 3.15, -ZC - 0.3, x1 + 0.25, FORRO, ZC + 0.3);
  O.placa(regBrasileiranas(A), x1 + 0.255, 4.15, 0, 11.2, 1.75, 'e');
  for (const z of [-ZC, ZC]) O.box('opaco', '#d50f1f', x1 - 0.05, 0, z - 0.3, x1 + 0.25, 3.15, z + 0.3);
  O.box('opaco', '#ffd400', x1 + 0.25, 3.15, -ZC - 0.3, x1 + 0.27, 3.27, ZC + 0.3);
  // letreiro de dentro (para quem está lá dentro olhando a saída)
  O.placa(regBrasileiranas(A), x1 - 0.055, 4.15, 0, 7.0, 1.1, 'w');
  // antenas antifurto na entrada
  for (const z of [-4.5, -1.5, 1.5, 4.5]) { O.box('vidro', '#ffffff', x1 - 1.2, 0, z - 0.3, x1 - 1.15, 1.6, z + 0.3); O.box('opaco', '#9e9e9e', x1 - 1.25, 0, z - 0.32, x1 - 1.1, 0.06, z + 0.32); ob(S, x1 - 1.25, z - 0.32, x1 - 1.1, z + 0.32, 1.6, 'antena'); }
  zona(S, 'brasileiranas', [-45, 1.5, 0], 18);
  // caixas: esteira ao longo de x, perto da entrada (dos dois lados do caminho)
  const caixas = [-15.6, -12.6, -9.6, 9.6, 12.6, 15.6];
  for (const [k, zc] of caixas.entries()) {
    const xa = -40.8; const xb = -37.2;
    O.box('opaco', '#eeeeee', xa, 0, zc - 0.42, xb, 0.88, zc + 0.42, '', '#d50f1f');
    O.box('opaco', '#1a1a1a', xa + 0.1, 0.88, zc - 0.32, xa + 2.2, 0.91, zc + 0.32);
    O.box('metal', '#b0b6bc', xa + 2.2, 0.88, zc - 0.36, xa + 2.28, 0.98, zc + 0.36);
    O.box('opaco', '#2b2b2b', xb - 0.7, 0.88, zc + 0.05, xb - 0.3, 1.03, zc + 0.38); O.box('luz', '#81d4fa', xb - 0.66, 1.05, zc + 0.34, xb - 0.34, 1.27, zc + 0.36);
    O.cil('metal', '#9e9e9e', xa + 0.1, 0.88, zc + 0.35, 0.03, 1.5, 6);
    O.box('opaco', '#d50f1f', xa - 0.1, 2.38, zc + 0.2, xa + 0.3, 2.78, zc + 0.5);
    O.box('luz', '#ffffff', xa - 0.12, 2.48, zc + 0.24, xa - 0.1, 2.68, zc + 0.46);
    // expositor de doces no começo da fila
    O.box('opaco', '#d50f1f', xa - 1.1, 0, zc - 0.5, xa - 0.5, 1.3, zc - 0.05);
    for (let i = 0; i < 12; i++) S.P.add('cx', xa - 1.0 + (i % 3) * 0.18, 0.15 + Math.floor(i / 3) * 0.3, zc - 0.12, 0, 0.14, 0.12, 0.12, pick(r, PALETA.doce));
    ob(S, xa, zc - 0.42, xb, zc + 0.42, 1, 'caixa'); ob(S, xa - 1.1, zc - 0.5, xa - 0.5, zc - 0.05, 1.3, 'expositor');
    if (k % 2 === 0 || k === 3) S.postosLoja.push({ x: xb - 0.5, z: zc + 0.8, giro: Math.PI, acao: 'type_stand', perfil: 'caixa' });
  }
  // gôndolas ao longo de x (fundo da loja), com seções
  const secoes = [['DOCES', 'doce'], ['BRINQUEDOS', 'brinquedo'], ['CASA', 'casa'], ['BELEZA', 'garrafa'], ['ELETRÔNICOS', 'caixa']];
  const promos = ['OFERTA!', 'R$ 9,99', 'LEVE 3\nPAGUE 2', 'PREÇO BAIXO', 'SÓ HOJE', '50% OFF', 'R$ 19,90', 'QUEIMA\nTOTAL', 'R$ 4,99', 'APROVEITE'];
  const zs = [-15.4, -12.6, -9.8, -7.0, -4.2, 4.2, 7.0, 9.8, 12.6, 15.4];
  zs.forEach((zc, k) => {
    const xa = -53.8; const xb = -43.4; const sec = secoes[Math.floor(k / 2) % secoes.length];
    O.box('opaco', '#e0e0e0', xa, 0, zc - 0.5, xb, 0.1, zc + 0.5); O.box('opaco', '#d50f1f', xa, 0.1, zc - 0.04, xb, 1.7, zc + 0.04);
    for (const yy of [0.1, 0.55, 1.0, 1.45]) for (const sd of [-1, 1]) {
      O.box('opaco', '#fafafa', xa, yy, sd < 0 ? zc - 0.5 : zc + 0.04, xb, yy + 0.03, sd < 0 ? zc - 0.04 : zc + 0.5);
      const L = { cx: (u, y, v, du, h, dv, cor) => S.P.add('cx', u, y, v, 0, du, h, dv, cor), p: (t, u, y, v, g, a, b, c, cor) => S.P.add(t, u, y, v, g, a, b, c, cor) };
      // produtos ao longo de x (troca u↔x, v↔z)
      let x = xa + 0.05;
      while (x < xb - 0.2) {
        const w = 0.16 + r() * 0.2; const h = Math.min(0.4, 0.1 + r() * 0.28); const z = zc + sd * 0.27;
        const tipo = sec[1];
        if (tipo === 'garrafa') S.P.add('gar', x + w / 2, yy + 0.03, z, 0, 0.09, h, 0.09, pick(r, PALETA.cosm));
        else if (tipo === 'brinquedo' && r() < 0.35) S.P.add('esf', x + w / 2, yy + 0.03, z, 0, 0.26, 0.26, 0.26, pick(r, PALETA.vivo));
        else S.P.add('cx', x + w / 2, yy + 0.03, z, 0, w * 0.9, h, 0.36, pick(r, tipo === 'casa' ? PALETA.casa : tipo === 'doce' ? PALETA.doce : PALETA.vivo));
        x += w + 0.03; void L;
      }
    }
    // ponta de gôndola com oferta (para quem vem da entrada)
    O.box('opaco', '#ffd400', xb, 0, zc - 0.5, xb + 0.5, 1.2, zc + 0.5);
    for (let i = 0; i < 6; i++) S.P.add('cx', xb + 0.25, 1.2 + Math.floor(i / 3) * 0.22, zc - 0.3 + (i % 3) * 0.3, 0, 0.32, 0.2, 0.26, pick(r, PALETA.vivo));
    O.box('opaco', '#ffffff', xb + 0.22, 1.64, zc - 0.03, xb + 0.28, 2.0, zc + 0.03);
    O.placa(regPromo(A, promos[k]), xb + 0.505, 0.65, zc, 0.9, 0.45, 'e');
    O.box('opaco', '#d50f1f', xb + 0.22, 2.0, zc - 0.42, xb + 0.28, 2.42, zc + 0.42);
    O.placa(regPromo(A, promos[(k + 3) % promos.length], '#d50f1f', '#ffffff'), xb + 0.285, 2.21, zc, 0.8, 0.4, 'e');
    O.placa(regPromo(A, promos[(k + 3) % promos.length], '#d50f1f', '#ffffff'), xb + 0.215, 2.21, zc, 0.8, 0.4, 'w');
    ob(S, xa, zc - 0.5, xb + 0.5, zc + 0.5, 1.7, 'gondola');
    // placa da seção pendurada sobre o corredor
    if (k % 2 === 0) {
      const zp = zc + (zc > 0 ? 1.4 : 1.4);
      O.box('metal', '#9e9e9e', -48.6 - 0.01, 3.6, zp - 0.01, -48.6 + 0.01, FORRO, zp + 0.01);
      O.box('opaco', '#d50f1f', -48.62, 3.15, zp - 1.2, -48.58, 3.65, zp + 1.2);
      O.placa(regFaixa(A, sec[0], '#d50f1f', '#ffffff', 256, 48), -48.575, 3.4, zp, 2.3, 0.44, 'e');
      O.placa(regFaixa(A, sec[0], '#d50f1f', '#ffffff', 256, 48), -48.625, 3.4, zp, 2.3, 0.44, 'w');
    }
  });
  // parede de TVs (eletrônicos) no fundo
  for (let k = 0; k < 6; k++) { const z = -13 + k * 5.2; if (Math.abs(z) < 3) continue; O.box('opaco', '#111111', x0, 1.3, z - 0.95, x0 + 0.08, 2.5, z + 0.95); O.placa(regTV(A, k % 4), x0 + 0.085, 1.9, z, 1.84, 1.04, 'e'); }
  // vitrine de entrada com ilha de ofertas no caminho e carrinhos
  O.box('opaco', '#ffd400', -46.5, 0, -1.2, -44.5, 0.8, 1.2); for (let i = 0; i < 12; i++) S.P.add('cx', -46.2 + (i % 4) * 0.47, 0.8, -0.85 + Math.floor(i / 4) * 0.6, 0, 0.38, 0.3, 0.45, pick(r, PALETA.vivo));
  O.box('opaco', '#ffffff', -45.53, 0.8, -0.03, -45.47, 1.6, 0.03); O.placa(regPromo(A, 'MEGA\nOFERTA', '#d50f1f', '#ffffff'), -45.5, 2.0, 0, 1.4, 0.7, 'e');
  O.box('opaco', '#d50f1f', -45.53, 1.6, -0.72, -45.47, 2.4, 0.72);
  ob(S, -46.5, -1.2, -44.5, 1.2, 1, 'ilha');
  for (let k = 0; k < 6; k++) S.P.add('carrinho', -35.6 - k * 0.38, 0, -5.6, -Math.PI / 2, 1, 1, 1);
  ob(S, -37.9, -6.0, -35.1, -5.2, 1, 'carrinhos');
  // caminhos e clientes
  S.R.postos.push({ x: -50, z: -11.2, giro: Math.PI, acao: 'browse' }, { x: -47, z: 8.4, giro: 0, acao: 'browse' }, { x: -52, z: 5.6, giro: Math.PI, acao: 'look_down' }, { x: -44.8, z: 11.2, giro: 0, acao: 'browse' });
  S.R.corredores.push({ pts: [[-35.5, 1.6], [-43.4, 1.6]], n: 1, v: 0.8 }, { pts: [[-42.2, -2.4], [-55, -2.4]], n: 1, v: 0.7, clip: 'push_cart' }, { pts: [[-55, 2.4], [-47.4, 2.4]], n: 1, v: 0.75 });
}

// ---------------- praça de alimentação (x 34..56, pé-direito 9,5, claraboia) ----------------
function pracaAlimentacao(S) {
  const { O, A } = S; const x0 = XG; const x1 = XA; const z0 = -ZF; const z1 = ZF; const r = S.rnd; const H = P_TETO;
  zona(S, 'base', [0, 0, 0], 999);
  for (let x = x0; x < x1 - 1e-6; x += 1.0) for (let z = z0; z < z1 - 1e-6; z += 1.0) O.plano('piso', (Math.round(x) + Math.round(z)) % 2 ? '#d9b99b' : '#cfa987', x, z, Math.min(x1, x + 1), Math.min(z1, z + 1), 0.002);
  // paredes e forro com abertura da claraboia (x 38..52, z −10..10)
  O.box('opaco', '#f2ece2', x0, 0, z1, x1 + 0.2, H, z1 + 0.2); O.box('opaco', '#f2ece2', x0, 0, z0 - 0.2, x1 + 0.2, H, z0); O.box('opaco', '#f2ece2', x1, 0, z0, x1 + 0.2, H, z1);
  for (const s of [-1, 1]) O.box('opaco', '#f2ece2', x0, FORRO, s > 0 ? ZC : -ZF, x0 + 0.2, H, s > 0 ? ZF : -ZC);
  O.box('opaco', '#e0d6c6', x0 + 0.2, 4.6, z1 - 0.02, x1, 4.9, z1); O.box('opaco', '#e0d6c6', x0 + 0.2, 4.6, z0, x1, 4.9, z0 + 0.02);
  const cl = [38, 52, -10, 10];
  O.box('estrutura', '#f3f1ec', x0, H, z0 - 0.2, x1 + 0.2, H + 0.35, cl[2]); O.box('estrutura', '#f3f1ec', x0, H, cl[3], x1 + 0.2, H + 0.35, z1 + 0.2);
  O.box('estrutura', '#f3f1ec', x0, H, cl[2], cl[0], H + 0.35, cl[3]); O.box('estrutura', '#f3f1ec', cl[1], H, cl[2], x1 + 0.2, H + 0.35, cl[3]);
  claraboia(S, cl[0], cl[1], cl[2], cl[3], H + 0.35, 1.8);
  for (let x = 36; x < 55; x += 3) for (const z of [-14, 14]) octogono(O, 'luz', '#fff6dc', x, H - 0.006, z, 0.3, false);
  // pendentes grandes (luminárias) sobre as mesas
  for (const x of [39, 45]) for (const z of [-13.5, 13.5]) { O.box('metal', '#555555', x - 0.01, 5.5, z - 0.01, x + 0.01, H, z + 0.01); O.cil('opaco', '#ff7043', x, 5.0, z, 0.55, 0.5, 12, 0.15, true); octogono(O, 'luz', '#fff3c4', x, 4.995, z, 0.5, false); }
  // letreiro grande no alto da parede da entrada
  O.box('opaco', '#ff7043', x0 + 0.25, 6.1, -5.2, x0 + 0.4, 7.9, 5.2);
  O.placa(regFaixa(A, 'PRAÇA DE ALIMENTAÇÃO', '#ff7043', '#ffffff', 640, 96), x0 + 0.405, 7.0, 0, 10.0, 1.5, 'e');
  // sanitários (porta na parede sul)
  O.box('opaco', '#6d6d6d', 39.0, 0, z0, 41.6, 2.4, z0 + 0.05); O.box('metal', '#9e9e9e', 38.9, 0, z0, 39.0, 2.5, z0 + 0.1); O.box('metal', '#9e9e9e', 41.6, 0, z0, 41.7, 2.5, z0 + 0.1); O.box('metal', '#9e9e9e', 38.9, 2.4, z0, 41.7, 2.5, z0 + 0.1);
  O.box('opaco', '#0d47a1', 38.9, 2.7, z0, 41.7, 3.6, z0 + 0.04);
  O.placa(regSanitario(A), 40.3, 3.15, z0 + 0.045, 2.6, 0.85, 's');
  // balcões: 8 na parede leste (4,5 m cada) e 2 na parede norte
  zona(S, 'praca', [45, 2, 0], 16);
  const lojasP = [];
  for (let i = 0; i < 8; i++) lojasP.push({ c: COMIDAS[i], dir: 'w', a: z0 + i * 4.5, b: z0 + (i + 1) * 4.5 });
  lojasP.push({ c: COMIDAS[8], dir: 'n', a: 40.0, b: 45.8 }, { c: COMIDAS[9], dir: 'n', a: 45.8, b: 51.6 });
  lojasP.forEach(({ c, dir, a, b }, k) => balcaoComida(S, c, dir, a, b, k));
  // mesas, cadeiras, bandejas e lanches
  zona(S, 'praca_mesas', [42.5, 1, 0], 14);
  const cores = ['#ff7043', '#26a69a', '#ffca28'];
  let nm = 0;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 13; j++) {
    const x = 37.0 + i * 2.3; const z = -15.6 + j * 2.4;
    if (Math.abs(z) < 1.3 || z > 12.5) continue;
    nm++;
    S.P.add('mesa', x, 0, z, 0, 1, 1, 1, '#ffffff');
    const cor = cores[(i + j) % 3];
    const lugares = [[x, z - 0.62, 0], [x, z + 0.62, Math.PI], [x - 0.62, z, Math.PI / 2], [x + 0.62, z, -Math.PI / 2]];
    for (const [k, [cx, cz, g]] of lugares.entries()) {
      S.P.add('cadeira', cx, 0, cz, g, 1, 1, 1, cor);
      if (r() < 0.62) S.cadeirasPraca.push({ x: cx - Math.sin(g) * 0.03, z: cz - Math.cos(g) * 0.03, giro: g, k });
    }
    ob(S, x - 0.95, z - 0.95, x + 0.95, z + 0.95, 0.9, 'mesa');
    // bandeja com lanche e copo em parte das mesas
    if (r() < 0.55) {
      const sgn = r() < 0.5 ? -1 : 1;
      S.P.add('cx', x, 0.74, z + sgn * 0.17, 0, 0.42, 0.015, 0.3, pick(r, ['#c62828', '#1565c0', '#2e7d32', '#ef6c00']));
      S.P.add('esf', x - 0.08, 0.755, z + sgn * 0.17, 0, 0.14, 0.08, 0.14, pick(r, ['#e0a040', '#ffcc80', '#c62828', '#fff59d']));
      S.P.add('gar', x + 0.12, 0.755, z + sgn * 0.12, 0, 0.08, 0.17, 0.08, pick(r, ['#ffffff', '#e53935', '#fdd835']));
      if (r() < 0.5) S.P.add('cx', x + 0.1, 0.755, z + sgn * 0.24, 0, 0.09, 0.1, 0.06, '#d32f2f');
    }
  }
  S.mesasPraca = nm;
  // lixeiras com aparador de bandeja e floreiras
  for (const z of [-9, -3.5, 3.5, 9]) {
    O.box('opaco', '#5d4037', 50.4, 0, z - 0.5, 51.0, 1.0, z + 0.5, '', '#8d6e63');
    O.box('opaco', '#1a1a1a', 50.395, 0.55, z - 0.3, 50.4, 0.75, z + 0.3);
    for (let k = 0; k < 4; k++) S.P.add('cx', 50.7, 1.0 + k * 0.025, z, 0, 0.32, 0.02, 0.44, '#c62828');
    ob(S, 50.4, z - 0.5, 51.0, z + 0.5, 1, 'lixeira');
  }
  for (const [x, z] of [[35.2, -16.8], [35.2, 16.8], [49.8, 13.8], [49.8, -16.8]]) { vaso(S, x, 0, z, 0.55, 1.6); ob(S, x - 0.6, z - 0.6, x + 0.6, z + 0.6, 1, 'vaso'); }
}
// um balcão de comida: dir 'w' (parede leste, de frente para −x; a..b em z) ou 'n' (parede norte, de frente para −z; a..b em x)
function balcaoComida(S, [nome, tipo, fundo, letra, itens], dir, a, b, k) {
  const { O, A } = S; const r = S.rnd;
  // coordenadas: u ao longo da parede (a..b), d profundidade a partir da parede (0 = parede)
  const W = dir === 'w' ? XA : ZF;
  const bx = (mat, cor, u0, y0, d0, u1, y1, d1, topo) => {
    if (dir === 'w') O.box(mat, cor, W - d1, y0, u0, W - d0, y1, u1, '', topo);
    else O.box(mat, cor, u0, y0, W - d1, u1, y1, W - d0, '', topo);
  };
  const pt = (u, d) => (dir === 'w' ? [W - d, u] : [u, W - d]);
  const P3 = (u, y, d) => { const [x, z] = pt(u, d); return [x, y, z]; };
  const yawFrente = dir === 'w' ? -Math.PI / 2 : Math.PI;
  const D = 3.5; // profundidade do quiosque
  // divisórias laterais
  for (const u of [a, b]) bx('opaco', '#e8e0d4', u - 0.07, 0, 0, u + 0.07, 4.25, D);
  // fundo colorido, bancada do fundo com equipamentos
  bx('opaco', fundo, a + 0.07, 0, 0, b - 0.07, 4.25, 0.05);
  bx('metal', '#c9cdd2', a + 0.15, 0, 0.05, b - 0.15, 0.92, 0.75);
  const eq = { burger: ['#2b2b2b', '#c9cdd2'], pizza: ['#6d4c41', '#3e2723'], japones: ['#eceff1', '#90a4ae'], pastel: ['#c9cdd2', '#ffca28'], acai: ['#4a148c', '#eceff1'], cafe: ['#212121', '#8d6e63'], frango: ['#ef6c00', '#2b2b2b'], pf: ['#c9cdd2', '#9e9e9e'], tapioca: ['#c9cdd2', '#eceff1'], sorvete: ['#eceff1', '#29b6f6'] }[tipo] || ['#c9cdd2', '#9e9e9e'];
  const n = Math.floor((b - a - 0.5) / 1.0);
  for (let i = 0; i < n; i++) { const u = a + 0.45 + i * ((b - a - 0.9) / Math.max(1, n - 1)); bx('opaco', eq[i % 2], u - 0.35, 0.92, 0.1, u + 0.35, 0.92 + 0.35 + (i % 2) * 0.25, 0.65); }
  if (tipo === 'pizza') { const [x, z] = pt((a + b) / 2, 0.45); O.cil('opaco', '#bf5b33', x, 0.92, z, 0.55, 0.7, 12, 0.18); O.box('luz', '#ff9800', ...(dir === 'w' ? [x - 0.56, 1.0, z - 0.25, x - 0.55, 1.25, z + 0.25] : [x - 0.25, 1.0, z - 0.56, x + 0.25, 1.25, z - 0.55])); }
  // cardápio aceso
  const um = (a + b) / 2; const face = dir === 'w' ? 'w' : 'n';
  bx('opaco', '#111111', um - 1.85, 1.95, 0.06, um + 1.85, 3.65, 0.12);
  O.placa(regCardapio(A, [nome, tipo, fundo, letra, itens]), ...P3(um, 2.8, 0.125), 3.6, 1.65, face);
  // balcão da frente com vidro e testeira com o nome
  bx('opaco', fundo, a + 0.07, 0, D - 0.4, b - 0.07, 1.05, D, '#f5f5f5');
  bx('vidro', '#ffffff', a + 0.3, 1.05, D - 0.25, b - 0.3, 1.5, D - 0.23);
  bx('opaco', fundo, a, 3.35, D - 0.15, b, 4.25, D + 0.1);
  const [sx, sz] = pt((a + b) / 2, D + 0.105);
  O.placa(regLoja(A, nome, fundo, letra, null), sx, 3.8, sz, Math.min(4.6, b - a - 0.3), 0.75, face);
  // bandejas e copos no balcão
  for (let i = 0; i < 3; i++) { const [x, z] = pt(a + 0.6 + i * 0.5, D - 0.2); S.P.add('gar', x, 1.05, z, 0, 0.09, 0.18, 0.09, pick(r, ['#ffffff', '#e53935', '#fdd835'])); }
  const [tx, tz] = pt(b - 0.7, D - 0.2); S.P.add('cx', tx, 1.05, tz, dir === 'w' ? Math.PI / 2 : 0, 0.42, 0.06, 0.3, '#c62828');
  // obstáculo (o quiosque todo) e atendentes
  const [ox0, oz0] = pt(a, 0); const [ox1, oz1] = pt(b, D);
  ob(S, ox0, oz0, ox1, oz1, 2, 'balcao');
  const [px, pz] = pt((a + b) / 2, D - 0.75);
  const posto = { x: px, z: pz, giro: yawFrente, acao: 'idle', perfil: 'atendente' };
  if (k === 0) S.postosFila.splice(1, 0, posto); else S.postosLoja.push(posto);
  if (k === 3 || k === 6) { const [qx, qz] = pt(a + 0.9, 0.95); S.postosLoja.push({ x: qx, z: qz, giro: yawFrente + Math.PI, acao: 'look_down', perfil: 'atendente' }); }
}
// vaso grande com planta (copas de esfera)
function vaso(S, x, y, z, rv, h) {
  const { O } = S;
  O.cil('opaco', '#e0d6c6', x, y, z, rv, 0.7, 10, rv * 1.1); O.cil('opaco', '#4e342e', x, y + 0.68, z, rv * 1.05, 0.02, 10);
  const r = lcg(Math.round((x * 31 + z * 17) * 10) + 99);
  for (let i = 0; i < 6; i++) { const a = r() * TAU; const d = rv * 0.4 * r(); S.P.add('esf', x + Math.cos(a) * d, y + 0.6 + r() * h * 0.5, z + Math.sin(a) * d, r() * TAU, 0.6 + r() * 0.4, 0.5 + r() * 0.3, 0.6 + r() * 0.4, pick(r, ['#2e7d32', '#388e3c', '#43a047', '#1b5e20'])); }
}

// ---------------- vão central: guarda-corpos, escadas rolantes, elevadores ----------------
// guarda-corpo de vidro ao longo de x (z fixo) ou de z (x fixo), de a a b, no nível y
function guardaCorpo(S, eixo, fixo, a, b, y) {
  const { O } = S; if (b - a < 0.05) return;
  const box = (mat, cor, a0, y0, b0, a1, y1, b1) => (eixo === 'x' ? O.box(mat, cor, a0, y0, fixo + b0, a1, y1, fixo + b1) : O.box(mat, cor, fixo + b0, y0, a0, fixo + b1, y1, a1));
  box('metal', '#aeb4ba', a, y, -0.04, b, y + 0.07, 0.04);
  box('vidro', '#ffffff', a, y + 0.07, -0.012, b, y + 1.02, 0.012);
  box('metal', '#9aa1a8', a, y + 1.02, -0.035, b, y + 1.08, 0.035);
  const n = Math.max(1, Math.round((b - a) / 1.6));
  for (let k = 0; k <= n; k++) { const c = a + ((b - a) * k) / n; box('metal', '#aeb4ba', Math.max(a, c - 0.025), y + 0.07, -0.03, Math.min(b, c + 0.025), y + 1.02, 0.03); }
}
// tira de intervalos [a, b] menos os buracos
function menos(a, b, buracos) {
  let l = [[a, b]];
  for (const [p, q] of buracos) l = l.flatMap(([u, v]) => (q <= u || p >= v ? [[u, v]] : [[u, p], [q, v]].filter(([m, n]) => n - m > 0.05)));
  return l;
}
function guardaCorpos(S) {
  const elev = [-12.7, -11.3];
  for (const n of [1, 2]) {
    const y = NIV[n];
    const pontes = S.pontes.filter(([nn]) => nn === n).map(([, a, b]) => [a, b]);
    for (const s of [-1, 1]) for (const [a, b] of menos(-XV, XV, [...pontes, elev])) guardaCorpo(S, 'x', s * (ZV + 0.04), a, b, y);
    for (const s of [-1, 1]) guardaCorpo(S, 'z', s * (XV + 0.04), -ZV, ZV, y);
    for (const [a, b] of pontes) {
      // pontes: guarda-corpo dos dois lados, menos onde chegam escadas rolantes
      const abertoA = n === 1 && a === 15.5 ? [[-3.0, -0.3], [0.3, 3.0]] : [];
      const abertoB = n === 2 && b === 6 ? [[0.25, 3.0]] : [];
      for (const [p, q] of menos(-ZV, ZV, abertoA)) guardaCorpo(S, 'z', a - 0.04, p, q, y);
      for (const [p, q] of menos(-ZV, ZV, abertoB)) guardaCorpo(S, 'z', b + 0.04, p, q, y);
    }
  }
}
// polígono (x, y) extrudado em z (za..zb): tampas + laterais
function prisma(O, mat, cor, pts0, za, zb) {
  const area = pts0.reduce((s, [x, y], i) => { const [x2, y2] = pts0[(i + 1) % pts0.length]; return s + x * y2 - x2 * y; }, 0);
  const pts = area < 0 ? pts0.slice().reverse() : pts0; // anti-horário visto de +z
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []);
  for (const [i0, j0, k0] of tris) {
    let [i, j, k] = [i0, j0, k0];
    const [ax, ay] = pts[i]; const [bx, by] = pts[j]; const [cx, cy] = pts[k];
    if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0) [j, k] = [k, j];
    O.tri(mat, cor, [pts[i][0], pts[i][1], zb], [pts[j][0], pts[j][1], zb], [pts[k][0], pts[k][1], zb]);
    O.tri(mat, cor, [pts[i][0], pts[i][1], za], [pts[k][0], pts[k][1], za], [pts[j][0], pts[j][1], za]);
  }
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]; const [x1, y1] = pts[(i + 1) % pts.length];
    O.quad(mat, cor, [x0, y0, za], [x1, y1, za], [x1, y1, zb], [x0, y0, zb], [y1 - y0, -(x1 - x0), 0]);
  }
}
const TG = Math.tan(ANG);
// escada rolante dupla: base em (xb, y0) subindo no sentido d (±1 em x), centro em zc; apoio = chão embaixo
function escadaRolante(S, xb, y0, d, zc, apoio, nome) {
  const { O } = S; const y1 = y0 + PE; const R = RUN; const xt = xb + d * R;
  const X = (q) => xb + d * q;
  const perfil = (t) => {
    // no térreo (apoio) o corpo abaixo dos degraus nasce no piso, sem afundar nele
    if (apoio && t < 0) return [[-t / TG, y0], [R, y1 + t], [R + 1.2, y1 + t], [R + 1.2, y1 - LJ], [R, y1 - 1.0], [1.0 / TG, y0]].map(([q, y]) => [X(q), y]);
    const ybase = apoio ? y0 + Math.min(0, t) - 0.02 : y0 - LJ;
    const qG = apoio ? (ybase - y0 + 1.0) / TG : 0;
    const p = [[-1.2, ybase], [-1.2, y0 + t], [0, y0 + t], [R, y1 + t], [R + 1.2, y1 + t], [R + 1.2, y1 - LJ], [R, y1 - 1.0], [qG, apoio ? ybase : y0 - 1.0]];
    if (!apoio) p.push([-1.2 + 0.001, y0 - 1.0]);
    return p.map(([q, y]) => [X(q), y]);
  };
  // faixas laterais e divisória (metal, topo no nível do rodapé) e o corpo debaixo dos degraus
  const zs = [zc - 1.35, zc - 1.22, zc - 0.1, zc + 0.1, zc + 1.22, zc + 1.35];
  prisma(O, 'metal', '#c3c8cd', perfil(0.12), zs[0], zs[1]); prisma(O, 'metal', '#c3c8cd', perfil(0.12), zs[2], zs[3]); prisma(O, 'metal', '#c3c8cd', perfil(0.12), zs[4], zs[5]);
  prisma(O, 'metal', '#9aa1a8', perfil(-0.32), zs[1], zs[4]);
  // balaústres de vidro e corrimão preto (4 linhas)
  const seg = [[-1.2, 0, 0], [0, R, 1], [R, R + 1.2, 0]];
  const yq = (q) => (q <= 0 ? y0 : q >= R ? y1 : y0 + q * TG);
  for (const zz of [zc - 1.285, zc - 0.05, zc + 0.05, zc + 1.285]) {
    for (const [qa, qb] of seg) {
      O.quad('vidro', '#ffffff', [X(qa), yq(qa) + 0.14, zz], [X(qb), yq(qb) + 0.14, zz], [X(qb), yq(qb) + 1.0, zz], [X(qa), yq(qa) + 1.0, zz], [0, 0, 1]);
      O.quad('vidro', '#ffffff', [X(qa), yq(qa) + 0.14, zz], [X(qa), yq(qa) + 1.0, zz], [X(qb), yq(qb) + 1.0, zz], [X(qb), yq(qb) + 0.14, zz], [0, 0, -1]);
      const L = Math.hypot((qb - qa), yq(qb) - yq(qa));
      const m = new THREE.Matrix4().makeRotationY(d > 0 ? Math.PI / 2 : -Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(0, 0, 0));
      const inc = Math.atan2(yq(qb) - yq(qa), qb - qa);
      const M = new THREE.Matrix4().makeTranslation(X(qa), yq(qa) + 1.0, zz).multiply(m).multiply(new THREE.Matrix4().makeRotationX(-inc));
      O.boxM('opaco', '#151515', M, -0.04, 0, 0, 0.04, 0.1, L);
    }
    // curva do corrimão nas pontas (meio disco simplificado)
    for (const q of [-1.2, R + 1.2]) O.box('opaco', '#151515', Math.min(X(q), X(q) - d * 0.0) - 0.06, yq(q) + 0.55, zz - 0.04, Math.max(X(q), X(q)) + 0.06, yq(q) + 1.1, zz + 0.04);
  }
  // pentes (chapas) nas pontas
  for (const [qa, qb, yy] of [[-1.2, -0.3, y0], [R + 0.3, R + 1.2, y1]]) O.box('metal', '#d9dde1', Math.min(X(qa), X(qb)), yy, zs[1], Math.max(X(qa), X(qb)), yy + 0.035, zs[4]);
  // degraus (instâncias andando)
  const lanes = [{ z: zc - 0.66, sobe: true }, { z: zc + 0.66, sobe: false }];
  const Ltot = 1.2 + R / Math.cos(ANG) + 1.2; const Li = R / Math.cos(ANG);
  const ponto = (s) => { // s ao longo do caminho → (x, y)
    if (s < 1.2) return [X(s - 1.2), y0];
    if (s < 1.2 + Li) { const q = (s - 1.2) * Math.cos(ANG); return [X(q), y0 + q * TG]; }
    return [X(R + (s - 1.2 - Li)), y1];
  };
  const N = Math.floor(Ltot / 0.4);
  const giro = d > 0 ? -Math.PI / 2 : Math.PI / 2;
  const ids = lanes.map((l) => Array.from({ length: N }, () => S.P.add('degrau', 0, 0, l.z, giro, 1, 1, 1, null, 'escada')));
  S.escadas.push({ nome, lanes, ids, Ltot, N, ponto, giro, y0, y1, X, d, xb, xt });
  if (apoio) ob(S, Math.min(X(-1.4), X(3.6)), zc - 1.35, Math.max(X(-1.4), X(3.6)), zc + 1.35, 2.2, 'escada');
}
// elevador panorâmico (poço de vidro octogonal e cabine que sobe e desce)
function elevador(S, x, z, frente) {
  const { O } = S; const rP = 1.15;
  const ang = (i) => (i / 8) * TAU + TAU / 16;
  for (let i = 0; i < 8; i++) {
    const a0 = ang(i); const a1 = ang(i + 1);
    const p0 = [x + Math.cos(a0) * rP, z + Math.sin(a0) * rP]; const p1 = [x + Math.cos(a1) * rP, z + Math.sin(a1) * rP];
    const am = (a0 + a1) / 2; const porta = Math.cos(am) * 0 + Math.sin(am) * frente > 0.9; // face da porta (virada para a galeria)
    for (let n = 0; n < 3; n++) {
      const ya = NIV[n] + (n === 0 ? 0 : 0); const yb = n === 2 ? TETO - 0.6 : NIV[n + 1];
      if (porta) { O.quad('vidro', '#ffffff', [p0[0], ya + 2.4, p0[1]], [p1[0], ya + 2.4, p1[1]], [p1[0], yb, p1[1]], [p0[0], yb, p0[1]], [Math.cos(am), 0, Math.sin(am)]); O.box('metal', '#9aa1a8', Math.min(p0[0], p1[0]), ya + 2.35, Math.min(p0[1], p1[1]) - 0.03, Math.max(p0[0], p1[0]), ya + 2.45, Math.max(p0[1], p1[1]) + 0.03); }
      else O.quad('vidro', '#ffffff', [p0[0], ya, p0[1]], [p1[0], ya, p1[1]], [p1[0], yb, p1[1]], [p0[0], yb, p0[1]], [Math.cos(am), 0, Math.sin(am)]);
    }
    O.box('metal', '#aeb4ba', p0[0] - 0.04, 0, p0[1] - 0.04, p0[0] + 0.04, TETO - 0.6, p0[1] + 0.04);
  }
  for (const yy of [NIV[1] - LJ, NIV[2] - LJ, TETO - 0.6]) for (let i = 0; i < 8; i++) {
    const a0 = ang(i); const a1 = ang(i + 1);
    const p0 = [x + Math.cos(a0) * (rP + 0.04), z + Math.sin(a0) * (rP + 0.04)]; const p1 = [x + Math.cos(a1) * (rP + 0.04), z + Math.sin(a1) * (rP + 0.04)];
    O.quad('metal', '#aeb4ba', [p0[0], yy, p0[1]], [p1[0], yy, p1[1]], [p1[0], yy + 0.35, p1[1]], [p0[0], yy + 0.35, p0[1]], [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)]);
  }
  O.cil('metal', '#9aa1a8', x, TETO - 0.6, z, rP + 0.05, 0.45, 8);
  O.cil('metal', '#9aa1a8', x, 0, z, rP + 0.05, 0.03, 8);
  ob(S, x - rP, z - rP, x + rP, z + rP, 3, 'elevador');
  // cabine (malha própria: anda em y)
  const o = new Obra(); o.zona = 'cab'; const rc = 0.95;
  o.cil('metal', '#b9bec4', 0, 0, 0, rc, 0.12, 8); o.cil('metal', '#b9bec4', 0, 2.38, 0, rc, 0.14, 8); octogono(o, 'luz', '#fff6dc', 0, 2.375, 0, 0.6, false);
  o.cil('vidro', '#ffffff', 0, 0.12, 0, rc - 0.02, 2.26, 8, rc - 0.02, false);
  for (let i = 0; i < 8; i++) { const a = ang(i); o.box('metal', '#aeb4ba', Math.cos(a) * (rc - 0.03) - 0.03, 0.12, Math.sin(a) * (rc - 0.03) - 0.03, Math.cos(a) * (rc - 0.03) + 0.03, 2.38, Math.sin(a) * (rc - 0.03) + 0.03); }
  o.cil('metal', '#d9dde1', 0, 0.95, 0, rc - 0.08, 0.04, 8, rc - 0.08, false);
  const grp = new THREE.Group(); grp.name = 'shopping:elevador'; grp.position.set(x, 0, z);
  o.fechar(grp, S.mats);
  S.g.add(grp);
  S.elevadores.push({ grp, x, z, fase: S.elevadores.length * 15 });
}
// posição da cabine no tempo (ciclo de 32 s: térreo, 1º, 2º, volta)
function alturaCabine(t, fase) {
  const T = 32; const f = ((((t + fase) % T) + T) % T);
  const seg = [[0, 6, 0, 0], [6, 10, 0, 1], [10, 15, 1, 1], [15, 19, 1, 2], [19, 24, 2, 2], [24, 32, 2, 0]];
  for (const [a, b, n0, n1] of seg) if (f < b) { const k = (f - a) / (b - a); const e = k * k * (3 - 2 * k); return NIV[n0] + (NIV[n1] - NIV[n0]) * e; }
  return 0;
}

// ---------------- corredor: quiosques, floreiras, bancos, totem, placas ----------------
function regSetas(A, linhas, nome) {
  return A.reg(`setas:${nome}`, 256, 128, (g, w, h) => {
    g.fillStyle = '#0d3b66'; g.fillRect(0, 0, w, h);
    linhas.forEach(([t, seta], i) => {
      const y = (h / linhas.length) * (i + 0.5);
      if (i) { g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(8, (h / linhas.length) * i - 1, w - 16, 2); }
      texto(g, t, w * 0.44, y, w * 0.66, (h / linhas.length) * 0.5, '#ffffff', 800);
      g.fillStyle = '#ffd400'; g.save(); g.translate(w * 0.88, y); g.rotate(seta);
      g.beginPath(); g.moveTo(14, 0); g.lineTo(-2, -12); g.lineTo(-2, -5); g.lineTo(-14, -5); g.lineTo(-14, 5); g.lineTo(-2, 5); g.lineTo(-2, 12); g.closePath(); g.fill(); g.restore();
    });
  });
}
function regPropaganda(A, k) {
  return A.reg(`propaganda:${k}`, 384, 192, (g, w, h) => {
    if (k === 0) {
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff6f00'); gr.addColorStop(1, '#ffca28'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff59d'; g.beginPath(); g.arc(w * 0.82, h * 0.3, h * 0.2, 0, TAU); g.fill();
      texto(g, 'LIQUIDA\nVERÃO', w * 0.38, h * 0.42, w * 0.6, h * 0.62, '#ffffff', 900, { contorno: '#bf360c', inclina: 0.1 });
      texto(g, 'ATÉ 70% OFF', w * 0.38, h * 0.86, w * 0.5, h * 0.16, '#3e2723', 900);
    } else if (k === 1) {
      g.fillStyle = '#d50f1f'; g.fillRect(0, 0, w, h); estrela(g, w * 0.15, h * 0.5, h * 0.3, '#ffd400');
      texto(g, 'BRASILEIRANAS', w * 0.58, h * 0.38, w * 0.72, h * 0.3, '#ffffff', 900, { inclina: 0.18 });
      texto(g, 'TUDO PRA VOCÊ\nNO TÉRREO', w * 0.58, h * 0.74, w * 0.6, h * 0.32, '#ffd400', 800);
    } else {
      g.fillStyle = '#0d1b4c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { g.fillStyle = '#ffffff'; g.fillRect((i * 97) % w, (i * 53) % h, 2, 2); }
      texto(g, 'SHOPPING\nHORIZONTE', w / 2, h * 0.45, w * 0.8, h * 0.66, '#ffd54f', 900);
      texto(g, 'SEU DIA COMPLETO', w / 2, h * 0.88, w * 0.6, h * 0.12, '#ffffff', 700);
    }
  });
}
function corredor(S) {
  const { O, A } = S; const r = S.rnd;
  zona(S, 'base', [0, 0, 0], 999);
  // quiosques
  for (const [x, nome, cor, letra] of [[-21, 'CAPAS & CABOS', '#00897b', '#ffffff'], [25, 'CHURROS DA VILA', '#d84315', '#fff3e0']]) {
    O.box('opaco', cor, x - 1.5, 0, -0.8, x + 1.5, 1.0, 0.8, '', '#f5f5f5');
    O.box('opaco', '#eeeeee', x - 0.6, 1.0, -0.25, x + 0.6, 1.9, 0.25);
    for (const [px, pz] of [[-1.4, -0.7], [1.4, -0.7], [-1.4, 0.7], [1.4, 0.7]]) O.box('metal', '#9aa1a8', x + px - 0.03, 1.0, pz - 0.03, x + px + 0.03, 2.45, pz + 0.03);
    O.box('opaco', cor, x - 1.6, 2.45, -0.9, x + 1.6, 2.6, 0.9); O.box('opaco', cor, x - 1.3, 2.6, -0.05, x + 1.3, 3.15, 0.05);
    O.placa(regLoja(A, nome, cor, letra, null), x, 2.875, 0.055, 2.5, 0.42, 's'); O.placa(regLoja(A, nome, cor, letra, null), x, 2.875, -0.055, 2.5, 0.42, 'n');
    for (let i = 0; i < 10; i++) S.P.add('cx', x - 1.3 + (i % 5) * 0.65, 1.0, (i < 5 ? -0.55 : 0.55), 0, 0.12, 0.03, 0.2, pick(r, PALETA.vivo));
    ob(S, x - 1.6, -0.9, x + 1.6, 0.9, 1.2, 'quiosque');
    S.postosLoja.push({ x, z: 0.55, giro: 0, acao: 'idle', perfil: 'vendedor' });
  }
  // floreiras com bancos nas pontas (os bancos olham para fora, em x)
  for (const x of [-3, 18.5, -29]) {
    O.box('opaco', '#d7ccc8', x - 1.2, 0, -0.5, x + 1.2, 0.55, 0.5, '', '#8d6e63'); O.box('opaco', '#4e342e', x - 1.15, 0.5, -0.45, x + 1.15, 0.54, 0.45);
    for (let i = 0; i < 7; i++) S.P.add('esf', x - 0.95 + i * 0.32, 0.45, (i % 2 ? 0.12 : -0.12), r() * TAU, 0.5 + r() * 0.2, 0.45 + r() * 0.5, 0.45, pick(r, ['#2e7d32', '#388e3c', '#558b2f', '#1b5e20']));
    for (let i = 0; i < 4; i++) S.P.add('esf', x - 0.8 + i * 0.5, 0.5, (i % 2 ? -0.3 : 0.3), 0, 0.14, 0.12, 0.14, pick(r, ['#e91e63', '#ffeb3b', '#ff5722', '#ffffff']));
    ob(S, x - 1.2, -0.5, x + 1.2, 0.5, 0.6, 'floreira');
    for (const sd of [-1, 1]) {
      const bx = x + sd * 2.0;
      S.P.add('banco', bx, 0, 0, sd > 0 ? Math.PI / 2 : -Math.PI / 2, 1, 1, 1, '#ffffff');
      ob(S, bx - 0.3, -0.95, bx + 0.3, 0.95, 0.9, 'banco');
      S.assentosVida.push({ x: bx, z: -0.55, giro: sd > 0 ? Math.PI / 2 : -Math.PI / 2, altura: 0.45, acao: r() < 0.5 ? 'sit_phone' : 'sit', y: 0 });
      if (r() < 0.6) S.assentosVida.push({ x: bx, z: 0.55, giro: sd > 0 ? Math.PI / 2 : -Math.PI / 2, altura: 0.45, acao: 'sit_talk', y: 0 });
    }
  }
  // totem com mapa
  for (const [x, z, dir] of [[-7.2, 0, 'e'], [31.5, 0, 'w']]) {
    O.box('opaco', '#0d3b66', x - 0.12, 0, z - 0.45, x + 0.12, 2.05, z + 0.45);
    O.placa(regMapa(A), x + (dir === 'e' ? 0.125 : -0.125), 1.15, z, 0.72, 1.44, dir);
    O.placa(regMapa(A), x + (dir === 'e' ? -0.125 : 0.125), 1.15, z, 0.72, 1.44, dir === 'e' ? 'w' : 'e');
    ob(S, x - 0.15, z - 0.5, x + 0.15, z + 0.5, 2, 'totem');
  }
  // caixas eletrônicos 24h encostados na pilastra entre o banco e o saguão do cinema
  O.box('opaco', '#0d3b8c', -19.1, 0, -6.34, -17.2, 2.45, -6.3); O.placa(regFaixa(A, '24 HORAS', '#0d3b8c', '#ffd400', 192, 48), -18.15, 2.25, -6.295, 1.6, 0.36, 's');
  for (const x of [-18.65, -17.7]) caixaEletronico(S, x, 0, -6.3, 1, 's');
  ob(S, -19.1, -6.3, -17.2, -5.7, 2, 'atm');
  // placas de direção penduradas na laje da galeria
  const pl = [[-20, 4.9, [['BRASILEIRANAS', Math.PI], ['SANITÁRIOS', 0], ['PRAÇA ALIMENTAÇÃO', 0]]], [12, -4.9, [['CINEMA', Math.PI], ['SUPERMERCADO', 0], ['SANITÁRIOS', 0]]]];
  for (const [x, z, linhas] of pl) {
    O.box('metal', '#9aa1a8', x - 0.01, 4.2, z - 0.01, x + 0.01, FORRO, z + 0.01);
    O.box('opaco', '#0d3b66', x - 0.02, 3.35, z - 0.8, x + 0.02, 4.2, z + 0.8);
    O.placa(regSetas(A, linhas, `${x}`), x + 0.025, 3.775, z, 1.56, 0.78, 'e');
    O.placa(regSetas(A, linhas.map(([t, a]) => [t, Math.PI - a]), `${x}b`), x - 0.025, 3.775, z, 1.56, 0.78, 'w');
  }
  // vasos nas galerias de cima, entre as colunas
  for (const n of [1, 2]) for (const s of [-1, 1]) for (let k = -3; k < 3; k++) {
    const x = (k + 0.5) * BAY; if (Math.abs(x + 12) < 1.5) continue;
    vaso(S, x, NIV[n], s * 3.75, 0.32, 1.1);
  }
  // propaganda nas pontas dos pisos de cima e banners com o nome do shopping
  for (const n of [1, 2]) {
    O.placa(regPropaganda(A, n === 1 ? 0 : 2), XG - 0.005, NIV[n] + 2.6, 0, 7.2, 3.6, 'w');
    O.placa(regPropaganda(A, n === 1 ? 1 : 0), -XG + 0.005, NIV[n] + 2.6, 0, 7.2, 3.6, 'e');
  }
}

// ---------------- sala do cinema (x −15..5, z −38..−18, teto 9,5) ----------------
function salaCinema(S) {
  const { O, A } = S;
  zona(S, 'sala', [-5, 3, -28], 14, { sala: true });
  const tecido = '#2a2030'; const carpete = '#3a1f2b';
  // piso da frente e degraus (fileiras de poltronas no meio, corredores com meio degrau nas laterais)
  O.plano('opaco', carpete, CX0, CZ0, CX1, F_Z0, 0.002);
  const AL = 1.3; // largura dos corredores laterais
  for (let i = 0; i < FILAS; i++) {
    const za = F_Z0 + i * F_PROF; const zb = i === FILAS - 1 ? CZ1 - 0.2 : za + F_PROF; const zm = za + F_PROF / 2;
    const y = (i + 1) * F_DEG; const y0 = i * F_DEG;
    // bloco das poltronas
    O.plano('opaco', carpete, CX0 + AL, za, CX1 - AL, zb, y);
    O.quad('opaco', '#2a1520', [CX0 + AL, y0, za], [CX1 - AL, y0, za], [CX1 - AL, y, za], [CX0 + AL, y, za], [0, 0, -1]);
    // corredores: dois meios degraus por fila, com luz de degrau
    for (const [xa, xb] of [[CX0, CX0 + AL], [CX1 - AL, CX1]]) {
      O.plano('opaco', '#4a2a36', xa, za, xb, zm, y0 + F_DEG / 2); O.plano('opaco', '#4a2a36', xa, zm, xb, zb, y);
      O.quad('opaco', '#2a1520', [xa, y0, za], [xb, y0, za], [xb, y0 + F_DEG / 2, za], [xa, y0 + F_DEG / 2, za], [0, 0, -1]);
      O.quad('opaco', '#2a1520', [xa, y0 + F_DEG / 2, zm], [xb, y0 + F_DEG / 2, zm], [xb, y, zm], [xa, y, zm], [0, 0, -1]);
      for (const [zz, yy] of [[za, y0 + F_DEG / 2], [zm, y]]) O.box('luz', '#ffb74d', xa + 0.1, yy - 0.06, zz - 0.012, xb - 0.1, yy - 0.035, zz - 0.002, 'b');
      // degrau lateral do bloco (entre o meio degrau e o bloco)
      const xl = xa === CX0 ? CX0 + AL : CX1 - AL; const nl = xa === CX0 ? [-1, 0, 0] : [1, 0, 0];
      O.quad('opaco', '#2a1520', [xl, y0 + F_DEG / 2, za], [xl, y0 + F_DEG / 2, zm], [xl, y, zm], [xl, y, za], nl);
    }
    // poltronas da fila (de frente para a tela, −z)
    for (let k = 0; ; k++) {
      const x = CX0 + AL + 0.36 + k * 0.62; if (x > CX1 - AL - 0.3) break;
      S.P.add('poltrona', x, y, za + 0.62, Math.PI, 1, 1, 1, null, 'sala');
      S.lugaresSala.push({ x, y, z: za + 0.62, fila: i, k });
    }
  }
  // paredes, teto, painéis acústicos e arandelas
  O.box('opaco', tecido, CX0 - 0.2, 0, CZ0, CX0, C_TETO, CZ1 - 0.2);
  O.box('opaco', tecido, CX1, 0, CZ0, CX1 + 0.2, C_TETO, -36.4); O.box('opaco', tecido, CX1, 2.3, -36.4, CX1 + 0.2, C_TETO, -34.8); O.box('opaco', tecido, CX1, 0, -34.8, CX1 + 0.2, C_TETO, CZ1 - 0.2);
  O.box('opaco', '#111014', CX0 - 0.2, 0, CZ0 - 0.2, CX1 + 0.2, C_TETO, CZ0);
  O.box('opaco', '#1d1622', CX0 - 0.2, C_TETO, CZ0 - 0.2, CX1 + 0.2, C_TETO + 0.3, CZ1 - 0.2);
  O.box('opaco', tecido, CX0 - 0.2, FORRO, CZ1 - 0.2, CX1 + 0.2, C_TETO, CZ1); // parede do fundo acima do saguão
  for (let z = CZ0 + 2; z < CZ1 - 1; z += 3.2) for (const [x, sd] of [[CX0 + 0.005, 1], [CX1 - 0.005, -1]]) {
    if (sd < 0 && z > -37 && z < -34) continue;
    const yb = Math.max(0, ((z + 0.5 - F_Z0) / F_PROF) * F_DEG) + 1.2;
    O.box('opaco', '#3b2a44', sd > 0 ? x : x - 0.08, yb, z - 1.3, sd > 0 ? x + 0.08 : x, yb + 3.6, z + 1.3);
    O.box('luz', '#ffab66', sd > 0 ? x + 0.08 : x - 0.1, yb + 3.9, z - 0.15, sd > 0 ? x + 0.1 : x - 0.08, yb + 4.15, z + 0.15);
  }
  for (let x = CX0 + 2; x < CX1; x += 4) for (let z = CZ0 + 3; z < CZ1; z += 4) octogono(O, 'luz', '#3a2c1c', x, C_TETO - 0.005, z, 0.18, false);
  // tela (moldura preta, três cenas que se alternam), palco e caixas de som
  O.box('opaco', '#050505', -12.6, 1.0, CZ0, 2.6, 7.8, CZ0 + 0.12);
  O.box('opaco', '#1a1418', CX0, 0, CZ0, CX1, 0.6, CZ0 + 0.9);
  for (const x of [-13.6, 3.6]) O.box('opaco', '#0d0d0d', x - 0.5, 0.6, CZ0, x + 0.5, 2.0, CZ0 + 0.6);
  for (let k = 0; k < 3; k++) { O.zona = `tela${k}`; S.zonas[`tela${k}`] = { c: new THREE.Vector3(-5, 4.4, CZ0), r: 14, sala: true, tela: k }; O.placa(regTelao(A, k), -5, 4.4, CZ0 + 0.125, 14.0, 6.12, 's'); }
  // cometa que cruza a cena do espaço
  O.zona = 'cometa'; S.zonas.cometa = { c: new THREE.Vector3(-5, 4.4, CZ0), r: 14, sala: true, tela: 0 };
  O.tri('luz', '#fff9c4', [0, 0, 0], [-1.6, 0.12, 0], [-1.6, -0.12, 0]); O.quad('luz', '#ffffff', [0.14, 0, 0], [0, 0.1, 0], [-0.1, 0, 0], [0, -0.1, 0], [0, 0, 1]);
  // projetor e feixe
  O.zona = 'sala';
  const yp = 7.6; const zp = CZ1 - 0.205;
  O.box('luz', '#fffde7', -5.4, yp - 0.25, zp - 0.01, -4.6, yp + 0.25, zp);
  O.zona = 'feixe';
  S.zonas.feixe = { c: new THREE.Vector3(-5, 5, -28), r: 14, sala: true };
  const cs = [[-12, 1.34], [2, 1.34], [2, 7.46], [-12, 7.46]];
  for (let i = 0; i < 4; i++) { const [xa, ya] = cs[i]; const [xb, yb] = cs[(i + 1) % 4]; O.tri('feixe', '#ffffff', [-5, yp, zp - 0.02], [xa, ya, CZ0 + 0.2], [xb, yb, CZ0 + 0.2]); }
  // corredor de entrada (saguão → porta da sala)
  O.zona = 'sala';
  O.plano('opaco', carpete, CX1 + 0.2, -36.6, 7, CZ1 - 0.2, 0.002);
  O.box('opaco', tecido, 7, 0, -36.8, 7.2, 3.2, CZ1 - 0.2); O.box('opaco', tecido, CX1, 0, -36.8, 7.2, 3.2, -36.6);
  O.box('opaco', '#1d1622', CX1, 3.0, -36.8, 7.2, 3.2, CZ1 - 0.2);
  for (let z = -35; z < -19; z += 2.5) octogono(O, 'luz', '#ffcc80', 6.1, 2.995, z, 0.12, false);
}

// ---------------- gente daqui ----------------
function genteShopping(S) {
  const { g, rnd } = S;
  const mat = compartilhar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true, name: 'shopping_gente' }));
  const B = new Bonecos(g, 120, mat);
  const grpSala = new THREE.Group(); grpSala.name = 'shopping:sala_gente'; g.add(grpSala);
  // plateia na sala escura: o mesmo material, só mais apagado (fica na penumbra do telão)
  const matSala = compartilhar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, color: '#a2a2a8', name: 'shopping_gente_sala' }));
  const BS = new Bonecos(grpSala, 190, matSala);
  const ativos = []; // { i, f(t) → [x, y, z, yaw, pose] }
  // andando nas galerias (vai e volta)
  let seed = 500;
  for (const n of [1, 2]) for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
    const i = B.novo(seed++); const v = 0.95 + rnd() * 0.35; const xa = -32 + rnd() * 6; const xb = 26 + rnd() * 6; const L = xb - xa; const f0 = rnd();
    const z = s * (4.55 + rnd() * 0.7);
    ativos.push({ i, B, f: (t) => { const per = (2 * L) / v; const q = (((t / per + f0) % 1) + 1) % 1; const ida = q < 0.5; const x = ida ? xa + q * 2 * L : xb - (q - 0.5) * 2 * L; return [x, NIV[n], z, ida ? Math.PI / 2 : -Math.PI / 2, { fase: (t * v) / 0.36, amp: 1 }]; } });
  }
  // atravessando as pontes
  for (const [n, a, b] of S.pontes) {
    const i = B.novo(seed++); const x = (a + b) / 2 + (rnd() - 0.5); const f0 = rnd();
    ativos.push({ i, B, f: (t) => { const per = 9; const q = (((t / per + f0) % 1) + 1) % 1; const ida = q < 0.5; const z = ida ? -4.6 + q * 2 * 9.2 : 4.6 - (q - 0.5) * 2 * 9.2; return [x, NIV[n], z, ida ? 0 : Math.PI, { fase: t * 1.1 / 0.36, amp: 1 }]; } });
  }
  // debruçados no guarda-corpo
  for (const n of [1, 2]) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const x = -27 + k * 19 + rnd() * 5; if (Math.abs(x + 12) < 1.5 || S.pontes.some(([nn, a, b]) => nn === n && x > a - 0.6 && x < b + 0.6)) continue;
    const i = B.novo(seed++);
    ativos.push({ i, B, f: () => [x, NIV[n], s * 3.62, s > 0 ? Math.PI : 0, { braco: [-1.25, -1.25], inclina: 0.12 }] });
  }
  // nas lojas de cima (vendedores e clientes parados)
  for (const p of S.parados) {
    if (rnd() < 0.35) continue;
    const i = B.novo(seed++); const cli = p.papel === 'cliente';
    ativos.push({ i, B, f: (t) => [p.x, p.y, p.z, p.yaw, { braco: cli ? [-0.5 + Math.sin(t * 0.7 + i) * 0.1, -0.15] : [-0.1, -0.1] }] });
  }
  // nas escadas rolantes (em pé no degrau)
  for (const E of S.escadas) for (const [li, lane] of E.lanes.entries()) for (let k = 0; k < 3; k++) {
    const i = B.novo(seed++); const s0 = (E.Ltot / 3) * k + rnd() * 1.5;
    ativos.push({ i, B, f: (t) => { const v = 0.5; let s = ((s0 + (lane.sobe ? 1 : -1) * t * v) % E.Ltot + E.Ltot) % E.Ltot; s = Math.min(E.Ltot - 0.6, Math.max(0.6, s)); const [x, y] = E.ponto(s); const yaw = (E.d > 0) === lane.sobe ? Math.PI / 2 : -Math.PI / 2; return [x, y + 0.03, lane.z, yaw, { braco: [-0.2, li ? -0.4 : -0.2] }]; } });
  }
  // nos elevadores
  for (const E of S.elevadores) for (let k = 0; k < 2; k++) {
    const i = B.novo(seed++); const ox = (k ? 0.35 : -0.3); const oz = (k ? -0.25 : 0.3);
    ativos.push({ i, B, f: (t) => [E.x + ox, alturaCabine(t, E.fase) + 0.12, E.z + oz, k ? 0.5 : -2.4, { braco: [-0.1, -0.1] }] });
  }
  // plateia do cinema: alguns personagens completos no meio e bonecos no resto
  const completos = [];
  const lug = S.lugaresSala;
  const centro = lug.filter((l) => l.fila >= 2 && l.fila <= 7 && l.k >= 9 && l.k <= 17);
  const escolhidos = new Set();
  for (let q = 0; q < centro.length && completos.length < 10; q++) if (lcg(q * 31 + 7)() < 0.32) { escolhidos.add(centro[q]); completos.push(centro[q]); }
  for (const l of lug) {
    if (escolhidos.has(l) || lcg(Math.round(l.x * 10) * 977 + l.fila * 131 + 3)() > 0.55) continue;
    const i = BS.novo(seed++);
    const pose = { sentado: 1, alt: 0.45, bracos: 0.55 + lcg(i)() * 0.2 };
    ativos.push({ i, B: BS, f: () => [l.x, l.y, l.z + 0.07, Math.PI, pose] });
    if (lcg(i * 3 + 1)() < 0.25) S.P.add('cx', l.x + 0.12, l.y + 0.55, l.z - 0.22, 0, 0.12, 0.16, 0.1, '#c62828', 'sala');
  }
  const chars = [];
  for (const [q, l] of completos.entries()) {
    const cfg = gerarPessoa(9300 + q, { contexto: 'casual' });
    const ch = makeCharacter(cfg); fundirPersonagem(ch);
    const holder = new THREE.Group(); holder.position.set(l.x, l.y, l.z + 0.05); holder.rotation.y = Math.PI; holder.add(ch.root); grpSala.add(holder);
    chars.push({ ch, clip: q % 3 === 0 ? 'sit_eat' : 'watch_tv', fase: q * 1.7, params: { seatHeight: Math.max(0.2, 0.45 / (cfg.height || 1) - 0.06) } });
  }
  const anima = (t) => {
    for (const a of ativos) { const [x, y, z, yaw, pose] = a.f(t); a.B.pos(a.i, x, y, z, yaw, pose); }
    B.fim(); BS.fim();
    for (const c of chars) animate(c.ch, [[{ clip: c.clip, start: -c.fase - 30, speed: 1, params: c.params }]], t);
  };
  return { anima, grpSala, B, BS, chars, n: B.usados + BS.usados + chars.length };
}

// ---------------- montagem geral ----------------
export function montarShopping(g, ctx = {}) {
  const A = atlasShopping(); const mats = materiais(A.tex);
  const S = {
    g, mats, A, O: new Obra(), P: new Pecas(), rnd: semente(7272), obst: [], zonas: {},
    R: { tipo: 'interior', corredores: [], assentos: [], postos: [], conversas: [], bancos: [], semRasteira: true },
    postosFila: [], postosLoja: [], assentosVida: [], cadeirasPraca: [], parados: [], lugaresSala: [], escadas: [], elevadores: [], pontes: [],
  };
  estrutura(S);
  lojas(S);
  saguaoCinema(S);
  supermercado(S);
  brasileiranas(S);
  pracaAlimentacao(S);
  S.O.zona = 'base';
  guardaCorpos(S);
  escadaRolante(S, 15.5 - RUN, 0, 1, -1.6, true, 'E1');
  escadaRolante(S, 15.5, NIV[1], -1, 1.6, false, 'E2');
  elevador(S, -12, 2.05, 1); elevador(S, -12, -2.05, -1);
  corredor(S);
  salaCinema(S);
  A.tex.needsUpdate = true;
  // malhas: estáticas por zona e material + instâncias
  const por = S.O.fechar(g, mats);
  for (const [nome, ms] of Object.entries(por)) if (nome !== 'base') for (const m of Object.values(ms)) { m.castShadow = false; }
  const assentos = [];
  const inst = S.P.fechar(g, mats, assentos);
  g.userData.assentos = assentos;
  // degraus: andam
  const M4 = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const UM = new THREE.Vector3(1, 1, 1); const ZERO = new THREE.Vector3(0, 0, 0); const Y = new THREE.Vector3(0, 1, 0); const ESC = new THREE.Vector3();
  const degraus = inst['degrau@escada'];
  const moverDegraus = (t) => {
    for (const E of S.escadas) for (const [li, lane] of E.lanes.entries()) for (let k = 0; k < E.N; k++) {
      const s = ((k * (E.Ltot / E.N) + (lane.sobe ? 1 : -1) * t * 0.5) % E.Ltot + E.Ltot) % E.Ltot;
      const [x, y] = E.ponto(s);
      const some = s < 0.25 || s > E.Ltot - 0.25;
      // perto do patamar de baixo o espelho encolhe (degrau achatado, como na escada de verdade): nada abaixo do piso
      const sy = Math.min(1, Math.max(0.1, (y - E.y0 + 0.03) / 0.28));
      M4.compose(V.set(x, y + 0.03, lane.z), Q.setFromAxisAngle(Y, E.giro), some ? ZERO : sy < 1 ? ESC.set(1, sy, 1) : UM);
      degraus.setMatrixAt(E.ids[li][k], M4);
    }
    degraus.instanceMatrix.needsUpdate = true;
  };
  moverDegraus(0);
  // gente daqui
  const G = genteShopping(S);
  // LOD pela câmera: lojas longe somem; a sala do cinema só com a câmera dentro dela
  const sonda = new THREE.Object3D(); sonda.name = 'shopping_sonda'; sonda.userData.segueCamera = true; g.add(sonda);
  const salaInst = Object.entries(inst).filter(([k]) => k.endsWith('@sala')).map(([, m]) => m);
  const geralInst = Object.entries(inst).filter(([k]) => !k.endsWith('@sala')).map(([, m]) => m);
  let tAtual = 0;
  const aplicar = () => {
    const c = sonda.position;
    const dentro = c.x > CX0 - 0.3 && c.x < 7.3 && c.z > CZ0 - 0.3 && c.z < CZ1 - 0.15 && c.y < C_TETO;
    const tela = Math.floor(tAtual / 5) % 3;
    for (const [nome, z] of Object.entries(S.zonas)) {
      const ms = por[nome]; if (!ms || z.r >= 999) continue;
      let vis;
      if (z.sala) vis = dentro && (z.tela === undefined || z.tela === tela);
      else vis = !dentro && c.distanceTo(z.c) - z.r < 42;
      for (const m of Object.values(ms)) m.visible = vis;
    }
    for (const m of salaInst) m.visible = dentro;
    G.grpSala.visible = dentro;
    for (const m of geralInst) m.visible = !dentro;
    for (const k of ['tronco', 'cabeca', 'cabelo', 'coxa', 'canela', 'braco']) G.B.im[k].visible = !dentro;
    for (const E of S.elevadores) E.grp.visible = !dentro;
    const cometa = por.cometa?.luz;
    if (cometa) { const f = (tAtual % 5) / 5; cometa.position.set(-11.5 + f * 12, 6.2 - f * 2.4, CZ0 + 0.135 + 0.002); }
  };
  if (por.cometa?.luz) por.cometa.luz.frustumCulled = false;
  ctx.animar ||= [];
  ctx.animar.push((t) => {
    tAtual = t;
    moverDegraus(t);
    for (const E of S.elevadores) E.grp.position.y = alturaCabine(t, E.fase);
    G.anima(t);
    aplicar();
  });
  tAtual = 0; for (const E of S.elevadores) E.grp.position.y = alturaCabine(0, E.fase); G.anima(0); aplicar();

  // vida no térreo: corredores em trechos curtos (a faixa da câmera descarta só o trecho que ela cruza)
  const R = S.R;
  const trechos = (z, cortes) => { for (let k = 0; k < cortes.length - 1; k += 2) { const a = cortes[k]; const b = cortes[k + 1]; for (let x = a; x < b - 1; x += 8) R.corredores.push({ pts: [[x, z], [Math.min(b, x + 8), z]], n: 1, v: 0.95 + ((x * 7 + z * 3) % 5) * 0.06 }); } };
  for (const s of [-1, 1]) trechos(s * 4.9, [-33, 33]);
  trechos(1.9, [-33, -13.6, -10.4, 33]);
  trechos(-1.9, [-33, -13.6, -10.4, 4.0, 12.2, 33]);
  R.corredores.push(
    { pts: [[34, 1.0], [42, 1.0]], n: 1 }, { pts: [[42, -1.0], [49.5, -1.0]], n: 1 }, { pts: [[49.7, -16], [49.7, -8]], n: 1 }, { pts: [[49.7, -6], [49.7, 4]], n: 1 }, { pts: [[49.7, 6], [49.7, 13]], n: 1 },
    { pts: [[-8.6, -7.6], [-8.6, -14]], n: 1, v: 0.8 }, { pts: [[4.0, -7.6], [4.0, -14]], n: 1, v: 0.8 },
    { pts: [[14.6, -5.6], [14.6, -16.5]], n: 1, v: 0.7, clip: 'push_cart' }, { pts: [[15.6, -10.2], [32.5, -10.2]], n: 1, v: 0.7, clip: 'push_cart' },
  );
  R.postos = [...S.postosFila, ...S.postosLoja, ...R.postos];
  // assentos: parte das cadeiras da praça (bem distribuídas) + lojas, bancos e saguão
  const praca = S.cadeirasPraca.filter((_, k) => k % 2 === 0).slice(0, 64).map((c, k) => ({ x: c.x, z: c.z, giro: c.giro, altura: 0.46, acao: ['sit_eat', 'sit_talk', 'sit_eat', 'sit_phone'][k % 4] }));
  R.assentos = [...praca, ...S.assentosVida.filter((a) => (a.y ?? 0) === 0).map(({ y, ...a }) => a)];
  R.conversas = [{ x: -16.5, z: 2.9 }, { x: 29.5, z: -3.0 }, { x: 40.5, z: 0.2 }];
  R.pastos = [{ x0: -XA - 1, x1: XA + 1, z0: CZ0 - 1, z1: ZF + 1, animais: [], n: 0 }];
  ctx.rotas = R;
  ctx.interno = true;
  ctx.pegadas = [...(ctx.pegadas || []), { x0: -XA - 1, x1: XA + 1, z0: CZ0 - 1, z1: ZF + 1 }];
  g.userData.obstaculosV7 = S.obst;
  ctx.shopping = { lojas: 8 + 2 + 32, mesas: S.mesasPraca, assentos: assentos.length, gente: G.n, zonas: Object.keys(S.zonas).length };
  ctx.shopping.atlas = { regioes: A.r.size, cheio: A.cheio || 0, y: A.y + A.lh };
  g.userData.shopping = ctx.shopping;
  return g;
}

// liga o shopping novo ao fundo "shopping" (só storyboards "versao": 7; antes disso, o shopping antigo)
export function registrarShoppingV7(C) {
  const antigo = C.shopping;
  C.shopping = (g, ctx) => (ctx && ctx.v7 ? montarShopping(g, ctx) : antigo(g, ctx));
}
