// V7.2 — favela de morro (fundo "favela"; na V7 o fundo "comunidade" também vira esta). V1–V6: "comunidade" de antes.
//
// Morro em degraus (fileiras): cada fileira k tem um beco de concreto na frente (nível yF(k)) e as casas atrás,
// encostadas no arrimo que sobe até a fileira de cima (S metros). Escadarias cortam as fileiras entre as casas
// (a principal sobe reta em x = 0, no eixo da rua transversal da cidade). Embaixo, a rua asfaltada (avenida em X,
// z = 4,85) com calçadas, postes e fios; do outro lado, a cidade (quadras, prédios baratos com janelas acesas à noite).
// Em volta e acima, o morro de verdade (mato e árvores) e, no horizonte, as montanhas (ctx.soMontanhas).
// Casas: tijolo baiano aparente ou reboco pintado (por andar), pilares e vigas de concreto, 1–4 andares, laje com
// platibanda, ferro de espera, caixa d'água, antena, varal com roupa; ou telhado de fibrocimento/cerâmica; puxadinho.
// LOD: perto da origem (|x| ≤ 30 m, fileiras 0–4 e a subida da escadaria principal) as casas têm vãos de verdade
// (janela de correr com vidro, veneziana aberta, porta), cômodos com piso, paredes e móveis (assets/scenery/v72_casas.js:
// Montador + mobiliar) acesos à noite; longe, caixas com textura de fachada (janelas acesas à noite).
// Gente: moradores na janela (debruçados no peitoril), na laje (estendendo roupa), crianças soltando pipa, gente na porta,
// no bar e subindo/descendo a escadaria (personagens de verdade, 1 desenho cada, animados por ctx.animar).
// Caminhos: g.userData.obstaculosV7 (paredes das casas em tiras finas, arrimos, mureta, postes) para engine/caminhos.js;
// ctx.rotas (calçadas, trânsito na avenida) para engine/vida.js. Tudo determinístico (semente fixa).

import * as THREE from 'three';
import { makeCharacter, animate, gerarPessoa, CLIPS, compartilhar } from '../assets/index.js';
import { placaTexto } from '../assets/scenery/texto.js';
import { Montador, mobiliar, movel } from '../assets/scenery/v72_casas.js';
import { Malha } from './cidade_real.js';
import { fundirPersonagem } from './lotes.js';
import { semente, hash } from './util.js';
import { V7_URBANO, matLampada } from './mundos.js';
import { MUNDOS_V4 } from './mundos_v4.js';

const TAU = Math.PI * 2;
// ---------------- medidas ----------------
const ZF = -1.85; // frente da fileira 0 (fim da calçada do lado do morro)
const Z_AV = 4.85; const LARG_AV = 7; const CALC = 3.2; // avenida (asfalto z 1,35–8,35) e calçadas
const Z_CID = Z_AV + LARG_AV / 2 + CALC; // 11,55: começo das quadras da cidade
const D = 9.6; // fundura de cada fileira (beco + casas)
const S = 3.5; // desnível entre fileiras
const NF = 12; // fileiras
const XF = 100; // meia largura da favela
const BECO = 2.3;
const FL = 3.0; // andar (piso a piso)
const TP = 0.15; // parede
const LJ = 0.15; // laje
const Y0 = 0.03; // calçada / piso da fileira 0
const XE = 520; // morro até aqui (a névoa some com o resto)
const UMAX = NF + 26;
const TILE = 48; // m: ladrilho de junção (corte por câmera)
export const FAVELA = { ZF, Z_AV, LARG_AV, CALC, D, S, NF, XF, BECO, FL };

const yF = (k) => Y0 + k * S; // piso (beco) da fileira k
const B_CURVA = 0.0011; const X_RETO = 24; const CURVA_MAX = 60;
const curva = (x) => { const a = Math.max(0, Math.abs(x) - X_RETO); return Math.min(CURVA_MAX, B_CURVA * a * a); };
const dCurva = (x) => { const a = Math.max(0, Math.abs(x) - X_RETO); return B_CURVA * a * a >= CURVA_MAX ? 0 : Math.sign(x) * 2 * B_CURVA * a; };
// z da linha u (u = k: frente da fileira k; u = k + 1: arrimo de trás). A fileira 0 começa reta (rua) e curva até u = 1
const zU = (x, u) => ZF - u * D - curva(x) * Math.min(1, Math.max(0, u));
const giroEm = (x, u) => (u >= 1 ? Math.atan2(dCurva(x), 1) : 0); // frente (+z local) virada morro abaixo
// altura do morro natural (fora da favela)
const hNat = (u) => (u <= NF ? Y0 + S * u : Y0 + S * NF + 52 * (1 - Math.exp(-(u - NF) / 5)) - (u > UMAX - 4 ? (u - UMAX + 4) * 9 : 0));
const fLat = (x) => { const a = Math.abs(x) - XF - 6; if (a <= 0) return 1; const k = Math.min(1, a / 220); return 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(Math.PI * k)); };
function ruido(x, z) { // ruído de valor suave (0..1)
  const xi = Math.floor(x); const zi = Math.floor(z); const fx = x - xi; const fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx); const sz = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi, 7); const b = hash(xi + 1, zi, 7); const c = hash(xi, zi + 1, 7); const d = hash(xi + 1, zi + 1, 7);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
// distância (em x/u) até o retângulo da favela: máscara do ruído do terreno (perto dela o chão casa certinho)
function alturaMorro(x, u) {
  const base = Y0 + (hNat(u) - Y0) * fLat(x);
  const dx = Math.max(0, Math.abs(x) - XF); const du = Math.max(0, u - NF) * D;
  const mask = Math.min(1, Math.hypot(dx, du) / 14) * Math.min(1, u / 2);
  const n = (ruido(x / 38, u * D / 38) - 0.5) * 9 + (ruido(x / 11, u * D / 11) - 0.5) * 2.2;
  return Math.max(Y0, base + n * mask);
}

// ---------------- texturas ----------------
const lcg = (s0) => { let s = s0; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
function tela(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, rep = true) { const t = new THREE.CanvasTexture(c); if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return compartilhar(t); }
const hex = (r, g, b) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
// tijolo baiano aparente: 1 m × 1 m, 5 fiadas, bloco de 29 cm, argamassa escorrida
function texTijolo() {
  const c = tela(256, 256); const g = c.getContext('2d'); const r = lcg(4511);
  g.fillStyle = '#a59888'; g.fillRect(0, 0, 256, 256);
  const fh = 256 / 5; const bw = 256 / 3.5;
  for (let f = 0; f < 5; f++) {
    const off = f % 2 ? bw / 2 : 0;
    for (let x = -bw; x < 256 + bw; x += bw) {
      const v = r();
      g.fillStyle = hex(172 + v * 34, 86 + v * 24 + r() * 8, 56 + v * 16);
      const x0 = x + off + 2; const y0 = f * fh + 2;
      g.fillRect(x0, y0, bw - 4, fh - 4);
      g.fillStyle = 'rgba(90,40,20,0.18)'; g.fillRect(x0, y0 + fh - 9, bw - 4, 5); // sombra de baixo
      g.fillStyle = 'rgba(255,220,180,0.12)'; g.fillRect(x0, y0, bw - 4, 4);
      if (r() < 0.25) { g.fillStyle = 'rgba(175,165,150,0.7)'; g.fillRect(x0 + r() * (bw - 20), y0 + fh - 12, 6 + r() * 14, 5 + r() * 4); } // argamassa
    }
  }
  return tex(c);
}
// reboco: 4 m × 4 m, quase branco com manchas (a cor vem da cor por vértice: tinta)
function texReboco() {
  const c = tela(256, 256); const g = c.getContext('2d'); const r = lcg(9133);
  g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) { const v = r(); g.fillStyle = `rgba(${v < 0.5 ? '120,110,95' : '255,255,250'},${0.04 + r() * 0.07})`; const s = 4 + r() * 26; g.beginPath(); g.arc(r() * 256, r() * 256, s, 0, TAU); g.fill(); }
  for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(90,80,70,0.08)'; const x = r() * 256; g.fillRect(x, r() * 256, 2 + r() * 3, 20 + r() * 60); } // escorrido
  return tex(c);
}
// fachada de longe: 6 m × 6 m (2 × 2 módulos de 3 m), janela por módulo; noite: só janelas acesas
function texLonge(tijolo, noite) {
  const c = tela(256, 256); const g = c.getContext('2d'); const r = lcg(tijolo ? 771 : 313);
  if (noite) { g.fillStyle = '#000000'; g.fillRect(0, 0, 256, 256); } else if (tijolo) {
    g.fillStyle = '#c8734a'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 8.5) { g.fillStyle = 'rgba(120,90,70,0.55)'; g.fillRect(0, y, 256, 1.6); }
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '150,70,40' : '220,140,100'},0.25)`; g.fillRect(r() * 256, r() * 256, 10 + r() * 30, 4 + r() * 10); }
  } else { g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(110,100,90,0.07)'; g.beginPath(); g.arc(r() * 256, r() * 256, 6 + r() * 18, 0, TAU); g.fill(); } }
  const PX = 128 / 3; // px por metro
  for (let my = 0; my < 2; my++) for (let mx = 0; mx < 2; mx++) {
    const x0 = mx * 128; const yb = (my + 1) * 128; // base do módulo (canvas desce)
    const larg = (0.9 + r() * 0.6) * PX; const alt = 1.15 * PX; const xa = x0 + 64 - larg / 2; const ya = yb - 2.15 * PX;
    const tipo = r();
    if (noite) { if (r() < 0.5) { g.fillStyle = r() < 0.6 ? '#ffd890' : '#fff0cc'; g.fillRect(xa + 2, ya + 2, larg - 4, alt - 4); } continue; }
    g.fillStyle = '#e6e2d8'; g.fillRect(xa - 4, ya - 4, larg + 8, alt + 8); // moldura
    if (tipo < 0.4) { g.fillStyle = '#2c2f35'; g.fillRect(xa, ya, larg, alt); g.fillStyle = '#4a5560'; g.fillRect(xa, ya, larg / 2, alt); } // aberta / escuro
    else if (tipo < 0.7) { g.fillStyle = '#7fa3bd'; g.fillRect(xa, ya, larg, alt); g.fillStyle = '#a7c4d8'; g.fillRect(xa, ya, larg, alt * 0.25); g.fillStyle = '#d8d8d8'; g.fillRect(xa + larg / 2 - 1, ya, 3, alt); }
    else { g.fillStyle = ['#7a4a2b', '#2e6b8a', '#3f7d4a', '#a33a2a'][Math.floor(r() * 4)]; g.fillRect(xa, ya, larg, alt); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = ya + 4; y < ya + alt; y += 7) g.fillRect(xa, y, larg, 2); }
    g.fillStyle = '#cfc9bd'; g.fillRect(xa - 6, ya + alt + 2, larg + 12, 5); // peitoril
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, yb - 6, 256, 6); // viga
  }
  const t = tex(c); return t;
}
// grafite: 4 painéis (2 × 2) de 3 m × 1,5 m sobre concreto
function texGrafite() {
  const c = tela(512, 256); const g = c.getContext('2d'); const r = lcg(2024);
  g.fillStyle = '#b8b2a6'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(80,75,70,${0.05 + r() * 0.08})`; g.beginPath(); g.arc(r() * 512, r() * 256, 3 + r() * 14, 0, TAU); g.fill(); }
  const palavras = ['PAZ', 'CRIA', 'AMOR', 'FÉ'];
  const cores = [['#ff3d7f', '#ffd400'], ['#00c2ff', '#7c4dff'], ['#ffea00', '#ff6d00'], ['#00e676', '#2962ff']];
  palavras.forEach((p, i) => {
    const x0 = (i % 2) * 256; const y0 = Math.floor(i / 2) * 128;
    const [c1, c2] = cores[i];
    // nuvem de fundo
    g.fillStyle = c2; for (let k = 0; k < 7; k++) { g.beginPath(); g.arc(x0 + 40 + k * 30, y0 + 64 + Math.sin(k * 1.7) * 14, 30 + r() * 10, 0, TAU); g.fill(); }
    g.font = '900 70px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 9; g.strokeStyle = '#1b1b1b'; g.strokeText(p, x0 + 128, y0 + 66);
    g.fillStyle = c1; g.fillText(p, x0 + 128, y0 + 66);
    g.fillStyle = '#ffffff'; g.fillRect(x0 + 40, y0 + 36, 10, 4); g.fillRect(x0 + 200, y0 + 90, 14, 4);
    g.fillStyle = c1; for (let k = 0; k < 5; k++) g.fillRect(x0 + 60 + r() * 140, y0 + 92, 3, 10 + r() * 22); // escorrido
  });
  return tex(c, false);
}

// ---------------- materiais (compartilhados) ----------------
let MT = null;
function materiais() {
  if (MT) return MT;
  const vc = (extra = {}) => compartilhar(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true, ...extra }));
  MT = {
    tijolo: vc({ map: texTijolo(), name: 'favela_tijolo' }),
    reboco: vc({ map: texReboco(), name: 'favela_reboco' }),
    base: vc({ name: 'favela_base' }),
    asfalto: vc({ roughness: 1, name: 'favela_asfalto' }),
    telha: vc({ roughness: 0.8, name: 'favela_telha' }),
    terreno: vc({ roughness: 1, name: 'favela_terreno' }),
    fio: vc({ roughness: 0.6, name: 'favela_fio' }),
    grafite: vc({ map: texGrafite(), roughness: 0.9, name: 'favela_grafite' }),
    longeTij: vc({ map: texLonge(true, false), emissive: new THREE.Color('#ffcf87'), emissiveMap: texLonge(true, true), emissiveIntensity: 0, name: 'favela_longe_tijolo' }),
    longeReb: vc({ map: texLonge(false, false), emissive: new THREE.Color('#ffcf87'), emissiveMap: texLonge(false, true), emissiveIntensity: 0, name: 'favela_longe_reboco' }),
    // vidro de perto: transparente (o Rust trata o material de nome "vidro")
    vidro: compartilhar(new THREE.MeshStandardMaterial({ name: 'vidro', color: new THREE.Color('#d4ecf8'), transparent: true, opacity: 0.24, depthWrite: false, roughness: 0.05, metalness: 0.1 })),
    int: vc({ roughness: 0.85, emissive: new THREE.Color('#ffe2b8'), emissiveIntensity: 0.16, name: 'favela_interior' }),
    // por dentro, de noite: cor já "acesa" (luz de lâmpada assada), sem depender de luz
    intNoite: compartilhar(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, name: 'favela_interior_aceso' })),
    luz: vc({ roughness: 0.6, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 1.15, name: 'favela_luz' }),
    tela: vc({ roughness: 0.4, emissive: new THREE.Color('#9fc8ff'), emissiveIntensity: 0.55, name: 'favela_tela' }),
    caixa: compartilhar(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, name: 'favela_caixa' })),
    pano: compartilhar(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide, name: 'favela_pano' })),
    pipa: compartilhar(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, side: THREE.DoubleSide, name: 'favela_pipa' })),
    linha: compartilhar(new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.6, name: 'favela_linha' })),
    poste: compartilhar(new THREE.MeshStandardMaterial({ color: '#a9a59c', roughness: 0.85, flatShading: true, name: 'favela_poste' })),
    copa: compartilhar(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true, name: 'favela_copa' })),
    tronco: compartilhar(new THREE.MeshStandardMaterial({ color: '#6b4a32', roughness: 0.95, flatShading: true, name: 'favela_tronco' })),
  };
  return MT;
}
const COM_UV = new Set(['tijolo', 'reboco', 'grafite', 'longeTij', 'longeReb']);
const SEM_SOMBRA = new Set(['vidro', 'luz', 'tela', 'fio', 'intNoite', 'int', 'asfalto', 'terreno', 'lampada']);

// ---------------- junção por ladrilho e material ----------------
class Juntas {
  constructor() { this.m = new Map(); }
  malha(tile, nome) {
    const k = `${tile}|${nome}`;
    let b = this.m.get(k);
    if (!b) { b = { tile, nome, malha: new Malha(COM_UV.has(nome)) }; this.m.set(k, b); }
    return b.malha;
  }
  // Montador (espaço local) → baldes do mundo pela matriz; mapa(grupo, tipo) → nome do material (ou null)
  montador(M, mat4, tile, mapa) {
    const N3 = new THREE.Matrix3().getNormalMatrix(mat4); const v = new THREE.Vector3();
    for (const [k, b] of M.b) {
      if (!b.p.length) continue;
      const [grupo, tipo] = k.split('|');
      const nome = mapa(grupo, tipo); if (!nome) continue;
      const ml = this.malha(tile, nome);
      for (let i = 0; i < b.p.length; i += 3) {
        v.set(b.p[i], b.p[i + 1], b.p[i + 2]).applyMatrix4(mat4); ml.p.push(v.x, v.y, v.z);
        v.set(b.n[i], b.n[i + 1], b.n[i + 2]).applyMatrix3(N3).normalize(); ml.n.push(v.x, v.y, v.z);
        ml.c.push(b.c[i], b.c[i + 1], b.c[i + 2]);
      }
    }
  }
  // malhas finais em g; devolve { tile: { nome: mesh } }
  fechar(g) {
    const mats = materiais(); const por = {};
    for (const b of this.m.values()) {
      if (b.malha.vazia) continue;
      const geo = b.malha.geometria();
      const mt = b.nome === 'lampada' ? matLampada : mats[b.nome];
      const m = new THREE.Mesh(geo, mt);
      m.name = `favela:${b.tile}|${b.nome}`;
      const sombra = !SEM_SOMBRA.has(b.nome);
      m.castShadow = sombra && !String(b.tile).startsWith('C'); m.receiveShadow = b.nome !== 'vidro' && b.nome !== 'intNoite';
      m.userData.mantemSombra = true;
      if (b.nome === 'vidro') m.renderOrder = 2;
      g.add(m);
      (por[b.tile] ||= {})[b.nome] = m;
    }
    return por;
  }
}
// cópia "acesa" do interior (luz de teto assada na cor; MeshBasic): o chão claro, paredes um pouco menos
const TINTA = [1, 0.8, 0.56];
function acesa(ml) {
  const out = new Malha(false); out.p = ml.p; out.n = ml.n; out.c = new Array(ml.c.length);
  for (let i = 0; i < ml.c.length; i += 3) {
    const nx = Math.abs(ml.n[i]); const ny = ml.n[i + 1]; const nz = Math.abs(ml.n[i + 2]);
    const f = ny > 0.5 ? 1.0 : ny < -0.5 ? 0.78 : nx > nz ? 0.86 : 0.74;
    for (let k = 0; k < 3; k++) out.c[i + k] = Math.min(1, ml.c[i + k] * f * TINTA[k] * 0.9);
  }
  return out;
}

// ---------------- casa: referencial local (frente em z = 0, +z para fora; fundo em z = -d; x de -w/2 a w/2) ----------------
function quadro(h) {
  const c = Math.cos(h.g); const s = Math.sin(h.g);
  return (lx, lz) => [h.F[0] + lx * c + lz * s, h.F[1] - lx * s + lz * c];
}
// caixa local [x0,x1]×[y0,y1]×[z0,z1] (y do mundo) → malha; sc = metros por repetição da textura (0 = sem uv)
function caixaL(J, h, nome, cor, x0, y0, z0, x1, y1, z1, { sc = 0, yb = 0, topo = true, kTopo = null, uvF = null } = {}) {
  if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
  const [cx, cz] = h.P((x0 + x1) / 2, (z0 + z1) / 2);
  const uvFace = uvF ? (f, s2, y) => uvF(f, s2, y, x0, x1, z0, z1) : sc ? (f, s2, y) => {
    const u = f === 0 ? x0 + s2 : f === 1 ? s2 - z1 : f === 2 ? s2 - x1 : z0 + s2;
    return [u / sc, (y - yb) / sc];
  } : null;
  J.malha(h.tile, nome).caixa(cor, cx, y0, cz, x1 - x0, y1 - y0, z1 - z0, h.g, { topo, kTopo, uvFace });
}
// parede em x (frente/fundo): [xa,xb] × [ya,yb] × [z0,z1] menos os vãos [{a0,a1,v0,v1}]
function paredeX(J, h, nome, cor, z0, z1, xa, xb, ya, yb, vaos, op = {}) {
  const cortes = new Set([xa, xb]);
  for (const v of vaos) if (v.a1 > xa && v.a0 < xb) { cortes.add(Math.max(xa, v.a0)); cortes.add(Math.min(xb, v.a1)); }
  const xs = [...cortes].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const p = xs[i]; const q = xs[i + 1]; if (q - p < 1e-4) continue;
    const aqui = vaos.filter((v) => v.a0 <= p + 1e-6 && v.a1 >= q - 1e-6 && v.v1 > ya && v.v0 < yb).sort((a, b) => a.v0 - b.v0);
    let y = ya;
    for (const v of aqui) { if (v.v0 > y + 1e-4) caixaL(J, h, nome, cor, p, y, z0, q, v.v0, z1, op); y = Math.max(y, v.v1); }
    if (y < yb - 1e-4) caixaL(J, h, nome, cor, p, y, z0, q, yb, z1, op);
  }
}
// folha girada (veneziana aberta, porta entreaberta): dobradiça (hx, hz) local, direção (dx, dz), comprimento L
function folha(J, h, cor, hx, hz, dx, dz, L, y0, y1, esp = 0.03) {
  const th = Math.atan2(-dz, dx);
  const [cx, cz] = h.P(hx + (dx * L) / 2, hz + (dz * L) / 2);
  J.malha(h.tile, 'base').caixa(cor, cx, y0, cz, L, y1 - y0, esp, h.g + th);
}

const TINTAS = ['#e9c46a', '#f4a261', '#8ecae6', '#90be6d', '#f28482', '#cdb4db', '#ffd6a5', '#b5e48c', '#f6bd60', '#84a59d', '#e5989b', '#a8dadc', '#ffb4a2', '#f1faee', '#ffe066', '#ff9f68', '#7bdff2', '#c3e88d'];
const PORTAS = ['#5b6770', '#2f5d8a', '#8a2f2f', '#2f6b4a', '#6d4c41', '#37474f', '#9e9e9e', '#1565c0'];
const PISOS = ['#d9c7a8', '#c9b79a', '#bfc6cc', '#d8cbb8', '#c4a27c', '#e0d6c2'];
const PAREDES_IN = ['#f3d9a4', '#bfe0c0', '#f2c1bd', '#bcd7f0', '#f6e7a8', '#dcc6ec', '#f9d3b4', '#a9dccf'];
const ROUPAS = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff', '#fb8c00', '#8e24aa', '#00acc1', '#f06292', '#3949ab', '#212121', '#ffeb3b', '#a1887f'];

// ---------------- montagem ----------------
export function montarFavela(g, ctx) {
  const mats = materiais();
  const rnd = semente(72041);
  const J = new Juntas();
  const obst = []; // pegadas (caminhos.js)
  const pegadas = []; // retângulos ocupados (fundos/detalhes)
  const inst = { caixas: [], antenas: [], roupas: [], postes: [], arvores: [], pipas: [] };
  const moradores = []; // personagens animados
  const tileDe = (x, k) => `${Math.floor(x / TILE)},${k < 5 ? 0 : 1}`;
  const peg = (x, z, hx, hz, giro, y0, y1, nome) => obst.push({ x, z, hx, hz, c: Math.cos(giro), s: Math.sin(giro), giro, y0, y1, tipo: 'cenario', nome });
  // tira fina ao longo de a→b (parede, arrimo, mureta) em pedaços de até 6 m
  const tira = (ax, az, bx, bz, y0, y1, nome, esp = 0.1) => {
    const L = Math.hypot(bx - ax, bz - az); const n = Math.max(1, Math.ceil(L / 4.8));
    const giro = Math.atan2(-(bz - az), bx - ax);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; peg(ax + (bx - ax) * t, az + (bz - az) * t, L / n / 2, esp, giro, y0, y1, nome); }
  };
  const Mrua = new Montador(); // assets assados no mundo (mesas do bar, motos, plantas…)
  const cadeiras = []; // cadeiras de praia e coolers nas lajes

  // ---- escadarias (por fileira) ----
  const escadas = []; // { k, x, larg }
  for (let k = 0; k < NF - 1; k++) {
    const xs = [];
    if (k <= 7) xs.push(0);
    const extras = 3 + Math.floor(rnd() * 2);
    for (let t = 0; t < 30 && xs.length < extras + (k <= 7 ? 1 : 0); t++) {
      const x = -XF + 10 + rnd() * (2 * XF - 20);
      if (xs.every((q) => Math.abs(q - x) > 16)) xs.push(+x.toFixed(2));
    }
    for (const x of xs) escadas.push({ k, x, larg: x === 0 ? 1.9 : 1.5 });
  }
  const escadasDa = (k) => escadas.filter((e) => e.k === k);

  // ---- terreno das fileiras: piso (beco), arrimo e mureta ----
  for (let k = 0; k < NF; k++) {
    const y = yF(k);
    const passo = 4;
    for (let x = -XF; x < XF - 1e-6; x += passo) {
      const x1 = Math.min(XF, x + passo); const tl = tileDe(x, k);
      const cor = k === 0 ? '#b9b4aa' : ['#a9a397', '#b3ab9d', '#a39d92'][k % 3];
      J.malha(tl, 'base').quad([x, y, zU(x, k)], [x1, y, zU(x1, k)], [x1, y, zU(x1, k + 1)], [x, y, zU(x, k + 1)], cor, [0, 1, 0]);
    }
    if (k === 0) continue;
    // arrimo em u = k (de yF(k-1) a yF(k)), aberto nas escadarias da fileira de baixo; mureta de 0,9 m em cima
    const vaos = escadasDa(k - 1).map((e) => [e.x - e.larg / 2 - 0.1, e.x + e.larg / 2 + 0.1]).sort((a, b) => a[0] - b[0]);
    const trechos = []; let a = -XF;
    for (const [v0, v1] of vaos) { if (v0 > a) trechos.push([a, v0]); a = Math.max(a, v1); }
    if (a < XF) trechos.push([a, XF]);
    for (const [t0, t1] of trechos) {
      const n = Math.max(1, Math.ceil((t1 - t0) / 4));
      for (let i = 0; i < n; i++) {
        const xa = t0 + ((t1 - t0) * i) / n; const xb = t0 + ((t1 - t0) * (i + 1)) / n; const tl = tileDe(xa, k);
        const za = zU(xa, k); const zb = zU(xb, k);
        const nd = [dCurva((xa + xb) / 2), 0, 1];
        const uvs = [[xa / 4, (yF(k - 1) - Y0) / 4], [xb / 4, (yF(k - 1) - Y0) / 4], [xb / 4, (y - Y0) / 4], [xa / 4, (y - Y0) / 4]];
        J.malha(tl, 'reboco').quad([xa, yF(k - 1), za], [xb, yF(k - 1), zb], [xb, y, zb], [xa, y, za], '#b8b0a3', nd, uvs);
        // mureta (0,15 × 0,9) logo atrás da borda, no piso da fileira k
        const gm = giroEm((xa + xb) / 2, k + 0.01); const xm = (xa + xb) / 2; const zm = (za + zb) / 2 - 0.09;
        J.malha(tl, 'reboco').caixa('#c9c1b3', xm, y, zm, Math.hypot(xb - xa, zb - za), 0.9, 0.16, gm, { uvFace: (f, s2, yy) => [(xa + s2) / 4, (yy - Y0) / 4] });
        tira(xa, za - 0.08, xb, zb - 0.08, yF(k - 1), y + 0.9, 'arrimo');
      }
    }
  }
  // paredes das pontas (|x| = XF): o morro natural sobe em rampa, a fileira é plana — triângulo de arrimo
  for (const sx of [-1, 1]) for (let k = 0; k < NF; k++) {
    const x = sx * XF; const tl = tileDe(x - sx, k);
    J.malha(tl, 'reboco').triN([x, yF(k), zU(x, k)], [x, yF(k), zU(x, k + 1)], [x, yF(k + 1), zU(x, k + 1)], '#b8b0a3', [-sx, 0, 0]);
    tira(x, zU(x, k), x, zU(x, k + 1), yF(k), yF(k + 1), 'arrimo');
  }

  // ---- escadarias: degraus de concreto entre as casas, corrimão, grafite ----
  for (const e of escadas) {
    const k = e.k; const uF = k === 0 ? 0 : k + BECO / D;
    const h = { F: [e.x, zU(e.x, uF)], g: giroEm(e.x, uF), tile: tileDe(e.x, k) }; h.P = quadro(h);
    const L = k === 0 ? D + curva(e.x) : (1 - BECO / D) * D;
    const n = 20; const rr = S / n; const tt = L / n; const W = e.larg / 2;
    for (let i = 0; i < n; i++) {
      const cor = i % 2 ? '#c2bbaf' : '#bab3a6';
      caixaL(J, h, 'base', cor, -W, yF(k), -(i + 1) * tt, W, yF(k) + (i + 1) * rr, -i * tt + (i === 0 ? 0 : 0));
    }
    // corrimão (cano) num lado
    const lado = hash(e.x, k) < 0.5 ? -1 : 1; const xc = lado * (W - 0.12);
    const a0 = h.P(xc, -0.2); const a1 = h.P(xc, -L + 0.2);
    const p0 = [a0[0], yF(k) + rr + 0.9, a0[1]]; const p1 = [a1[0], yF(k + 1) + 0.9, a1[1]];
    J.malha(h.tile, 'fio').fio(p0, p1, 0.025, '#6f7378');
    for (let i = 0; i <= 4; i++) { const t = i / 4; const q = h.P(xc, -0.2 - (L - 0.4) * t); const yb = yF(k) + Math.ceil((0.2 + (L - 0.4) * t) / tt) * rr; J.malha(h.tile, 'fio').fio([q[0], yb, q[1]], [q[0], p0[1] + (p1[1] - p0[1]) * t, q[1]], 0.02, '#6f7378'); }
    pegadas.push({ x0: e.x - W, x1: e.x + W, z0: zU(e.x, uF) - L, z1: zU(e.x, uF) });
  }

  // ---- casas ----
  const casas = [];
  for (let k = 0; k < NF; k++) {
    const uF = k === 0 ? 0 : k + BECO / D;
    const vaos = escadasDa(k).map((e) => [e.x - e.larg / 2 - 0.08, e.x + e.larg / 2 + 0.08]).sort((a, b) => a[0] - b[0]);
    const livres = []; let a = -XF + 0.1;
    for (const [v0, v1] of vaos) { if (v0 > a + 0.5) livres.push([a, v0]); a = Math.max(a, v1); }
    if (a < XF - 0.6) livres.push([a, XF - 0.1]);
    for (const [l0, l1] of livres) {
      let x = l0;
      while (x < l1 - 0.5) {
        let w = 3.4 + rnd() * 3.6; if (x + w > l1 - 2.8) w = l1 - x; // a última casa do trecho fica com o resto
        const xa = x; const xb = x + w; x = xb;
        const xc = (xa + xb) / 2;
        const g0 = k === 0 ? 0 : giroEm(xc, uF);
        const larg = (xb - xa) * Math.hypot(1, k === 0 ? 0 : dCurva(xc));
        const curvo = Math.abs(xc) > X_RETO && k > 0;
        const folga = 0.1 + (curvo ? 7 * 2 * B_CURVA * (xb - xa) : 0);
        const wl = larg - folga;
        if (wl < 2.2) continue;
        const loja = k === 0 && Math.abs(xc) < 30;
        const recuo = loja || k === 0 ? 0 : rnd() < 0.5 ? 0 : rnd() * 0.6;
        const fundo = k === 0 ? D + curva(Math.abs(xa) < Math.abs(xb) ? xa : xb) : (1 - BECO / D) * D;
        const d = fundo - recuo - 0.06;
        const fN = [Math.sin(g0), Math.cos(g0)];
        const zf = zU(xc, uF);
        const F = [xc - fN[0] * recuo, zf - fN[1] * recuo];
        const r = rnd();
        let n = r < 0.14 ? 1 : r < 0.52 ? 2 : r < 0.84 ? 3 : 4;
        if (k === 0) n = Math.max(2, n);
        const perto = (k <= 4 && Math.abs(xc) <= 26) || (k <= 8 && Math.abs(xc) <= 9);
        casas.push({ k, xa, xb, xc, w: wl, d, F, g: g0, n, base: yF(k), loja, perto, tile: tileDe(xc, k), sem: Math.floor(rnd() * 1e9) });
      }
    }
  }
  const nomesLoja = [['BAR DO ZÉ', 'bar'], ['MERCADINHO', 'mercado'], ['BARBEARIA', 'barbearia'], ['AÇAÍ', 'acai'], ['LANCHES', 'bar'], ['MERCEARIA', 'mercado'], ['SALÃO', 'barbearia']];
  let iLoja = 0;
  const lojas = [];
  const janelasPessoa = []; // janelas que recebem um morador
  const lajes = []; // lajes livres (gente, varal, pipa)
  const portas = []; // portas (gente parada)

  for (const h of casas) {
    const r = semente(h.sem);
    h.P = quadro(h);
    const w = h.w; const W = w / 2; const d = h.d; const b = h.base;
    const pintada = r() < 0.45; const tinta = TINTAS[Math.floor(r() * TINTAS.length)];
    const nReb = pintada ? (r() < 0.5 ? h.n : 1 + Math.floor(r() * h.n)) : 0; // andares rebocados (de baixo para cima)
    const corTij = ['#ffffff', '#f6ebe2', '#fff3ea', '#efe2d6'][Math.floor(r() * 4)];
    const cinza = '#bdb7ad';
    const acab = (i) => (i < nReb ? 'reboco' : 'tijolo');
    const corDe = (i) => (i < nReb ? tinta : corTij);
    const topo = r() < 0.62 ? 'laje' : r() < 0.6 ? 'fibro' : 'ceramica';
    const puxadinho = topo === 'laje' && h.n < 4 && d > 4.5 && r() < 0.35;
    const yTopo = b + h.n * FL;
    h.yTopo = yTopo;
    if (h.loja) { h.lojaInfo = nomesLoja[iLoja % nomesLoja.length]; iLoja++; }
    // vãos da frente por andar (local x, y do mundo)
    const vaosFrente = []; const janelas = [];
    for (let i = 0; i < h.n; i++) {
      const y0 = b + i * FL;
      if (i === 0 && h.loja) { const lw = Math.min(w - 1.0, 2.6 + r() * 0.8); const a0 = -lw / 2 + (r() - 0.5) * Math.max(0, w - lw - 1.2) * 0.5; vaosFrente.push({ a0, a1: a0 + lw, v0: y0, v1: y0 + 2.5, tipo: 'loja', andar: 0 }); continue; }
      const nj = w > 5.4 ? 2 : 1;
      const slots = nj === 2 ? [-W + w * 0.27, W - w * 0.27] : [(r() - 0.5) * (w - 2.0) * 0.5];
      if (i === 0) { // porta + janela
        const pw = 0.85; const lado = r() < 0.5 ? -1 : 1;
        const px = lado * Math.max(0, W - 0.55 - pw / 2 - (w > 4 ? r() * 0.6 : 0));
        vaosFrente.push({ a0: px - pw / 2, a1: px + pw / 2, v0: y0, v1: y0 + 2.1, tipo: 'porta', andar: 0 });
        if (w > 3.4) { const jw = Math.min(1.3, W - 0.4 - 0.25 - (Math.abs(px) - pw / 2 > 0 ? 0 : 0) - 0.2); const jx = -lado * Math.max(0.2, W - 0.45 - jw / 2 - 0.3); if (jw > 0.7 && Math.abs(jx - px) > (jw + pw) / 2 + 0.3) vaosFrente.push({ a0: jx - jw / 2, a1: jx + jw / 2, v0: y0 + 1.0, v1: y0 + 2.15, tipo: r() < 0.55 ? 'correr' : 'veneziana', andar: 0, grade: r() < 0.6 }); }
        continue;
      }
      for (const sx of slots) { const jw = Math.min(1.5, 0.9 + r() * 0.6, w * 0.4); vaosFrente.push({ a0: sx - jw / 2, a1: sx + jw / 2, v0: y0 + 1.0, v1: y0 + 2.2, tipo: r() < 0.5 ? 'correr' : 'veneziana', andar: i, grade: r() < 0.15 }); }
    }
    for (const v of vaosFrente) if (v.tipo !== 'porta' && v.tipo !== 'loja') janelas.push(v);
    h.janelas = janelas;
    // ---- corpo: andares (paredes, pilares, lajes) ----
    for (let i = 0; i < h.n; i++) {
      const y0 = b + i * FL; const y1 = b + (i + 1) * FL - LJ;
      const nome = h.perto ? acab(i) : null; const cor = corDe(i);
      const sc = acab(i) === 'tijolo' ? 1 : 4;
      if (h.perto) {
        const vs = vaosFrente.filter((v) => v.andar === i);
        paredeX(J, h, nome, cor, -TP, 0, -W, W, y0, y1, vs, { sc, yb: b });
        caixaL(J, h, nome, cor, -W, y0, -d + TP, -W + TP, y1, -TP, { sc, yb: b });
        caixaL(J, h, nome, cor, W - TP, y0, -d + TP, W, y1, -TP, { sc, yb: b });
        caixaL(J, h, nome, cor, -W, y0, -d, W, y1, -d + TP, { sc, yb: b });
      } else {
        // longe: uma caixa por andar com textura de janelas (módulos de 3 m que cabem na largura)
        const nm = acab(i) === 'tijolo' ? 'longeTij' : 'longeReb';
        const mx = Math.max(1, Math.round(w / 3)); const mz = Math.max(1, Math.round(d / 3));
        const off = (h.sem % 4) * 0.5;
        caixaL(J, h, nm, cor, -W, y0, -d, W, y1, 0, { topo: false, uvF: (f, s2, y, x0, x1, z0, z1) => {
          const L = f % 2 === 0 ? x1 - x0 : z1 - z0; const m = f % 2 === 0 ? mx : mz;
          return [off + (s2 / L) * m * 0.5, (y - b) / 6];
        } });
      }
      // pilares de concreto nos cantos (casa de tijolo)
      if (acab(i) === 'tijolo') for (const [px, pz] of [[-W, 0], [W, 0], [-W, -d], [W, -d]]) {
        const x0 = px < 0 ? -W - 0.03 : W - 0.19; const z0 = pz < 0 ? -d - 0.03 : -0.19;
        caixaL(J, h, 'reboco', cinza, x0, y0, z0, x0 + 0.22, y1, z0 + 0.22, { sc: 4, yb: b, topo: false });
      }
      // laje / viga (faixa de 3 cm para fora)
      const corL = i + 1 <= nReb ? tinta : cinza;
      caixaL(J, h, 'reboco', corL, -W - 0.03, y1, -d - 0.03, W + 0.03, y1 + LJ, 0.03, { sc: 4, yb: b, topo: !(i === h.n - 1 && topo === 'laje') });
    }
    // topo
    const pegaTopo = (y) => peg(...h.P(0, -d / 2), W, d / 2, h.g, y, y + 0.05, 'laje');
    if (topo === 'laje') {
      const ml = J.malha(h.tile, 'base');
      const c1 = h.P(-W - 0.03, 0.03); const c2 = h.P(W + 0.03, 0.03); const c3 = h.P(W + 0.03, -d - 0.03); const c4 = h.P(-W - 0.03, -d - 0.03);
      ml.quad([c1[0], yTopo, c1[1]], [c2[0], yTopo, c2[1]], [c3[0], yTopo, c3[1]], [c4[0], yTopo, c4[1]], ['#a8a39a', '#b1aba1', '#9f9a91'][h.sem % 3], [0, 1, 0]);
      // platibanda (na frente e nos lados) ou ferro de espera
      const plat = r() < 0.6; const hp = 0.45 + r() * 0.55;
      const nm = h.perto ? acab(h.n - 1) : 'reboco'; const cor = h.perto ? corDe(h.n - 1) : (acab(h.n - 1) === 'tijolo' ? '#c8734a' : tinta);
      const scP = nm === 'tijolo' ? 1 : 4;
      if (plat) {
        caixaL(J, h, nm, cor, -W, yTopo, -0.12, W, yTopo + hp, 0, { sc: scP, yb: b, kTopo: '#bdb7ad' });
        caixaL(J, h, nm, cor, -W, yTopo, -d, -W + 0.12, yTopo + hp, -0.12, { sc: scP, yb: b, kTopo: '#bdb7ad' });
        caixaL(J, h, nm, cor, W - 0.12, yTopo, -d, W, yTopo + hp, -0.12, { sc: scP, yb: b, kTopo: '#bdb7ad' });
      } else {
        for (const [px, pz] of [[-W + 0.08, -0.08], [W - 0.08, -0.08], [-W + 0.08, -d + 0.08], [W - 0.08, -d + 0.08]]) {
          const hf = 0.7 + r() * 0.6;
          for (const [ox, oz] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) caixaL(J, h, 'base', '#7a3f22', px + ox - 0.008, yTopo, pz + oz - 0.008, px + ox + 0.008, yTopo + hf + ox, pz + oz + 0.008);
        }
      }
      let zLivre0 = -d + 0.15;
      if (puxadinho) { // meio andar no fundo (tijolo), telhado de fibrocimento
        const zp = -d * 0.5; const y1 = yTopo + 2.5;
        if (h.perto) {
          caixaL(J, h, 'tijolo', corTij, -W + 0.12, yTopo, zp - TP, W - 0.12, y1, zp, { sc: 1, yb: b });
          caixaL(J, h, 'tijolo', corTij, -W + 0.12, yTopo, -d + 0.02, -W + 0.12 + TP, y1, zp - TP, { sc: 1, yb: b });
          caixaL(J, h, 'tijolo', corTij, W - 0.12 - TP, yTopo, -d + 0.02, W - 0.12, y1, zp - TP, { sc: 1, yb: b });
          // porta do puxadinho (folha fechada) na parede da frente
          caixaL(J, h, 'base', PORTAS[h.sem % PORTAS.length], -0.4, yTopo, zp + 0.005, 0.4, yTopo + 2.0, zp + 0.04);
        } else caixaL(J, h, 'longeTij', corTij, -W + 0.12, yTopo, -d + 0.02, W - 0.12, y1, zp, { topo: false, uvF: (f, s2, y, x0, x1, z0, z1) => [(s2 / (f % 2 === 0 ? x1 - x0 : z1 - z0)) * Math.max(1, Math.round((f % 2 === 0 ? x1 - x0 : z1 - z0) / 3)) * 0.5, (y - b) / 6] });
        telhado(J, h, 'fibro', -W + 0.02, W - 0.02, -d - 0.12, zp + 0.25, y1, 0.35, [-W + 0.12, W - 0.12, -d + 0.02, zp], '#c8734a');
        zLivre0 = zp + 0.1;
      }
      // laje livre: varal, caixa d'água, antena, plantas, gente
      const laje = { h, y: yTopo, x0: -W + 0.3, x1: W - 0.3, z0: zLivre0 + 0.15, z1: -0.4, plat };
      lajes.push(laje);
      if (!puxadinho && r() < 0.85) { const p = h.P(W - 0.85, -d + 0.85); inst.caixas.push([p[0], yTopo, p[1], 0.85 + r() * 0.2]); laje.x1 = W - 1.6; }
      else if (puxadinho && -0.4 - zLivre0 > 2.2 && r() < 0.8) { const p = h.P(W - 0.85, zLivre0 + 0.8); inst.caixas.push([p[0], yTopo, p[1], 0.8 + r() * 0.15]); laje.x1 = W - 1.6; }
      if (r() < 0.45) { const p = h.P(-W + 0.4, -0.5); inst.antenas.push([p[0], yTopo, p[1], h.g + Math.PI * (0.8 + r() * 0.4)]); }
      if (r() < 0.55 && laje.x1 - laje.x0 > 1.6 && laje.z1 - laje.z0 > 1.2) { varal(J, h, laje, r, inst); laje.varal = true; }
      if (h.perto && r() < 0.5) { const px = laje.x0 + 0.2; const pz = laje.z1 - 0.1; vasos(J, h, px, yTopo, pz, r); }
      if (h.perto && !laje.varal) {
        const lw = laje.x1 - laje.x0; const ld = laje.z1 - laje.z0;
        if (lw > 2.4 && ld > 2.4 && r() < 0.3) { // piscininha de plástico
          const [cx, cz] = h.P((laje.x0 + laje.x1) / 2, (laje.z0 + laje.z1) / 2); const rp = Math.min(1.0, lw / 2 - 0.3, ld / 2 - 0.3);
          cilindro(J.malha(h.tile, 'base'), cx, yTopo, cz, rp, 0.42, '#2f8fd8', '#8fd3f4'); laje.ocupada = true;
        } else if (lw > 1.6 && ld > 1.5 && r() < 0.6) {
          const p1 = h.P(laje.x1 - 0.45, laje.z0 + 0.5); const gi = (h.g * 180) / Math.PI + 160 + r() * 40;
          cadeiras.push([p1[0], yTopo, p1[1], gi]);
          if (r() < 0.6) { const p2 = h.P(laje.x1 - 1.1, laje.z0 + 0.45); cadeiras.push([p2[0], yTopo, p2[1], gi - 20, 'cooler']); }
        }
      }
      pegaTopo(yTopo);
    } else {
      telhado(J, h, topo, -W - 0.15, W + 0.15, -d - 0.15, 0.3, yTopo, topo === 'fibro' ? 0.5 : 1.0, [-W, W, -d, 0], acab(h.n - 1) === 'tijolo' ? '#c8734a' : tinta);
      if (r() < 0.4) { const p = h.P(W - 0.4, 0.025); inst.antenas.push([p[0], yTopo - 0.55, p[1], h.g + Math.PI * (0.8 + r() * 0.4)]); } // no alto da fachada
    }
    // obstáculos: as quatro paredes em tiras finas (caminhos.js ignora caixa grande: casa = 4 tiras)
    const yb2 = yTopo + 0.9;
    const qA = h.P(-W, 0); const qB = h.P(W, 0); const qC = h.P(W, -d); const qD = h.P(-W, -d);
    tira(qA[0], qA[1], qB[0], qB[1], b, yb2, 'casa'); tira(qB[0], qB[1], qC[0], qC[1], b, yb2, 'casa');
    tira(qC[0], qC[1], qD[0], qD[1], b, yb2, 'casa'); tira(qD[0], qD[1], qA[0], qA[1], b, yb2, 'casa');
    pegadas.push({ x0: Math.min(qA[0], qB[0], qC[0], qD[0]), x1: Math.max(qA[0], qB[0], qC[0], qD[0]), z0: Math.min(qA[1], qB[1], qC[1], qD[1]), z1: Math.max(qA[1], qB[1], qC[1], qD[1]) });
    if (!h.perto) continue;

    // ---- de perto: vãos (porta, janelas, loja) e por dentro ----
    for (const v of vaosFrente) {
      const y0 = v.v0; const y1 = v.v1;
      if (v.tipo === 'porta') {
        const cor = PORTAS[(h.sem >> 3) % PORTAS.length];
        caixaL(J, h, 'base', '#d9d4c8', v.a0 - 0.06, y0, -0.02, v.a0, y1 + 0.06, 0.03); caixaL(J, h, 'base', '#d9d4c8', v.a1, y0, -0.02, v.a1 + 0.06, y1 + 0.06, 0.03);
        caixaL(J, h, 'base', '#d9d4c8', v.a0, y1, -0.02, v.a1, y1 + 0.06, 0.03);
        if (r() < 0.25) folha(J, h, cor, v.a0 + 0.02, -0.08, Math.cos(-1.25), Math.sin(-1.25), v.a1 - v.a0 - 0.04, y0 + 0.02, y1 - 0.02, 0.04); // entreaberta
        else caixaL(J, h, 'base', cor, v.a0, y0 + 0.01, -0.1, v.a1, y1, -0.06);
        portas.push({ h, x: (v.a0 + v.a1) / 2, y: y0 });
        continue;
      }
      if (v.tipo === 'loja') { lojas.push({ h, v }); continue; }
      // janela: peitoril, moldura
      const mold = ['#f2f2f2', '#d7d7d7', '#c9c0b0', '#8d6e63'][h.sem % 4];
      caixaL(J, h, 'base', '#d6d0c4', v.a0 - 0.07, y0 - 0.05, -TP + 0.02, v.a1 + 0.07, y0 + 0.02, 0.07);
      caixaL(J, h, 'base', mold, v.a0 - 0.06, y0 + 0.02, -0.01, v.a0, y1 + 0.06, 0.04); caixaL(J, h, 'base', mold, v.a1, y0 + 0.02, -0.01, v.a1 + 0.06, y1 + 0.06, 0.04);
      caixaL(J, h, 'base', mold, v.a0, y1, -0.01, v.a1, y1 + 0.06, 0.04);
      const wj = v.a1 - v.a0; const mid = (v.a0 + v.a1) / 2;
      if (v.tipo === 'correr') { // duas folhas de vidro, uma corrida por cima da outra (metade aberta)
        const al = '#cfd4d8';
        caixaL(J, h, 'vidro', '#ffffff', v.a0 + 0.03, y0 + 0.05, -0.095, mid + 0.04, y1 - 0.03, -0.085);
        caixaL(J, h, 'vidro', '#ffffff', v.a0 + 0.12, y0 + 0.05, -0.065, mid + 0.13, y1 - 0.03, -0.055);
        for (const [x0, z0] of [[v.a0 + 0.0, -0.1], [mid + 0.02, -0.1], [v.a0 + 0.09, -0.07], [mid + 0.11, -0.07]]) caixaL(J, h, 'base', al, x0, y0 + 0.02, z0, x0 + 0.035, y1, z0 + 0.025);
        caixaL(J, h, 'base', al, v.a0, y0 + 0.02, -0.11, v.a1, y0 + 0.05, -0.045); caixaL(J, h, 'base', al, v.a0, y1 - 0.03, -0.11, v.a1, y1, -0.045);
      } else { // veneziana: duas folhas abertas para fora, encostadas na parede
        const cor = ['#7a4a2b', '#2e6b8a', '#3f7d4a', '#a33a2a', '#f2f2f2', '#c9a227'][(h.sem >> 5) % 6];
        const ang = (160 + r() * 14) * (Math.PI / 180); const L = wj / 2 - 0.02;
        folha(J, h, cor, v.a0 - 0.02, 0.06, Math.cos(ang), Math.sin(ang), L, y0 + 0.04, y1 - 0.02);
        folha(J, h, cor, v.a1 + 0.02, 0.06, -Math.cos(ang), Math.sin(ang), L, y0 + 0.04, y1 - 0.02);
        if (v.andar >= 1 || r() < 0.3) janelasPessoa.push({ h, v });
      }
      if (v.grade) for (let x = v.a0 + 0.1; x < v.a1 - 0.05; x += 0.12) caixaL(J, h, 'base', '#3b3f44', x - 0.01, y0 + 0.02, -0.04, x + 0.01, y1, -0.02);
    }
    // por dentro
    interior(J, h, vaosFrente, r, Math.abs(h.xc) <= 10 && h.k <= 2);
    if (h.loja) {
      const v = vaosFrente.find((q) => q.tipo === 'loja');
      // porta de enrolar recolhida e guias
      caixaL(J, h, 'base', '#9ea4a8', v.a0 - 0.08, v.v1, 0.0, v.a1 + 0.08, v.v1 + 0.38, 0.34);
      caixaL(J, h, 'base', '#8d9397', v.a0 - 0.07, v.v0, -0.02, v.a0, v.v1, 0.06); caixaL(J, h, 'base', '#8d9397', v.a1, v.v0, -0.02, v.a1 + 0.07, v.v1, 0.06);
      const [px, pz] = h.P((v.a0 + v.a1) / 2, 0.36);
      const pl = placaTexto(g, h.lojaInfo[0], Math.min(3.2, w - 0.4), 0.62, { cor: '#ffffff', fundo: ['#c62828', '#1565c0', '#2e7d32', '#6a1b9a', '#ef6c00'][iLoja % 5], pos: [px, v.v1 + 0.95, pz], rot: [0, h.g, 0] });
      pl.name = 'favela_placa'; h.placa = pl;
    }
  }

  // ---- lojas: balcão, prateleiras, produtos; bar com mesas na calçada ----
  for (const { h, v } of lojas) {
    const M = new Montador(); const r = semente(h.sem + 5);
    const tipo = h.lojaInfo[1]; const y = h.base; const z0 = -h.d + TP; const W = h.w / 2 - TP;
    if (tipo === 'bar' || tipo === 'mercado' || tipo === 'acai') {
      movel(M, 'balcao', 0, y, z0 + 1.9, 180);
      movel(M, tipo === 'mercado' ? 'prateleira_mercado' : 'geladeira', -W + 0.5, y, z0 + 0.45, 0);
      movel(M, 'prateleira_mercado', W - 0.7, y, z0 + 0.35, 0);
      if (tipo !== 'acai') movel(M, 'freezer_horizontal', W - 0.6, y, -1.2, 90);
    } else {
      movel(M, 'espelho', 0, y + 1.0, z0 + 0.06, 0);
      movel(M, 'cadeira_escritorio', -0.6, y, z0 + 1.0, 180); movel(M, 'cadeira_escritorio', 0.8, y, z0 + 1.0, 180);
      movel(M, 'sofa', W - 0.5, y, -1.6, -90);
    }
    const mat4 = matrizCasa(h);
    J.montador(M, mat4, h.tile, (gr, ti) => (ti === 'vidro' ? 'vidro' : ti === 'brilho' ? 'luz' : ti === 'tela' ? 'tela' : 'int'));
    if (tipo === 'bar') { // mesas de plástico na calçada e um cooler
      for (const [ox, oz] of [[-1.2, 1.3], [1.4, 1.5]]) {
        const [x, z] = h.P((v.a0 + v.a1) / 2 + ox, oz);
        movel(Mrua, 'mesa_bar_plastico', x, Y0, z, 0, {}, 'rua');
        pegadas.push({ x0: x - 0.9, x1: x + 0.9, z0: z - 0.9, z1: z + 0.9 }); peg(x, z, 0.75, 0.75, 0, Y0, 0.8, 'mesa');
      }
      const [cx, cz] = h.P(v.a1 + 0.5, 0.5); movel(Mrua, 'cooler_bebidas', cx, Y0, cz, 10, {}, 'rua');
      h.bar = true;
    }
  }

  // ---- calçadas, rua e cidade ----
  cidade(J, ctx, inst, obst, rnd);
  // motos estacionadas e plantas na calçada do morro
  for (const [x, z, gi] of [[-9.5, 0.92, 80], [-8.4, 0.92, 75], [12.6, 0.92, 100], [21.5, 0.92, 85]]) { movel(Mrua, 'moto', x, Y0, z, gi, {}, 'rua'); peg(x, z, 1.0, 0.3, (gi * Math.PI) / 180 - Math.PI / 2, Y0, 1.0, 'moto'); pegadas.push({ x0: x - 1.1, x1: x + 1.1, z0: z - 0.5, z1: z + 0.5 }); }
  for (const e of escadas.filter((q) => q.k <= 4 && Math.abs(q.x) < 40)) {
    const uF = e.k === 0 ? 0 : e.k + BECO / D; const zf = zU(e.x, uF);
    const x = e.x + e.larg / 2 + 0.45; if (e.k > 0) movel(Mrua, hash(e.x, e.k) < 0.5 ? 'planta_vaso' : 'vaso_jardim', x, yF(e.k), zf + 0.45, 0, {}, 'rua');
  }
  for (const [x, u] of [[-XF - 4, 1.5], [-XF - 6, 3.4], [XF + 5, 2.2], [XF + 4, 5.5], [-XF - 5, 7.1]]) movel(Mrua, 'bananeira', x, alturaMorro(x, u) - 0.05, zU(x, u), hash(x, u) * 360, {}, 'rua');
  for (const [x, y, z, gi, id] of cadeiras) movel(Mrua, id === 'cooler' ? 'cooler_bebidas' : 'cadeira_praia', x, y, z, gi, {}, 'rua');
  J.montador(Mrua, new THREE.Matrix4(), '0,0', (gr, ti) => (ti === 'vidro' ? 'vidro' : ti === 'brilho' ? 'luz' : ti === 'tela' ? 'tela' : 'base'));

  // ---- postes e fios (gatos) ----
  postesEFios(J, casas, escadas, inst, obst, rnd);
  // ---- grafite nos arrimos e nas escadarias ----
  grafites(J, escadas, casas);
  // ---- morro natural e árvores ----
  morro(J, inst, rnd);

  const por = J.fechar(g);
  // interior aceso (noite): cópia MeshBasic de cada malha de interior
  const interiores = [];
  for (const [tile, ms] of Object.entries(por)) {
    if (!ms.int) continue;
    const ml = J.m.get(`${tile}|int`).malha;
    const ac = acesa(ml); const m = new THREE.Mesh(ac.geometria(), mats.intNoite);
    m.name = `favela:${tile}|intNoite`; m.visible = false; m.castShadow = false; m.receiveShadow = false;
    g.add(m);
    const bs = ms.int.geometry.boundingSphere;
    interiores.push({ dia: [ms.int, ms.luz, ms.tela].filter(Boolean), noite: m, centro: bs.center.clone(), raio: bs.radius });
  }

  // ---- instanciados: caixas d'água, antenas, roupas, postes, árvores ----
  instanciados(g, inst, mats);
  // ---- gente ----
  const anima = moradoresFavela(g, { janelasPessoa, lajes, portas, lojas, escadas, inst, rnd, mats, obst });

  // ---- noite e LOD do interior pela câmera ----
  const sonda = new THREE.Object3D(); sonda.name = 'favela_sonda'; sonda.userData.segueCamera = true; g.add(sonda);
  let kNoite = 0;
  const aplicar = () => {
    const cam = sonda.position;
    for (const it of interiores) {
      const perto = cam.distanceTo(it.centro) - it.raio < 70;
      const aceso = kNoite > 0.35;
      for (const m of it.dia) m.visible = perto && !aceso;
      it.noite.visible = perto && aceso;
    }
  };
  ctx.noiteFator = (k) => { kNoite = k; mats.longeTij.emissiveIntensity = k * 1.25; mats.longeReb.emissiveIntensity = k * 1.25; matLampada.emissiveIntensity = 0.15 + k * 2.5; aplicar(); };
  ctx.animar.push((t) => { aplicar(); anima(t); });
  aplicar(); anima(0); // pipas e linhas já no lugar antes do primeiro quadro

  ctx.chao = 'concreto';
  ctx.soMontanhas = true;
  ctx.pegadas = [...(ctx.pegadas || []), ...pegadas];
  ctx.favela = { casas: casas.length, escadas, perto: casas.filter((c) => c.perto).length, moradores: g.userData.moradoresFavela?.length || 0 };
  g.userData.obstaculosV7 = obst;

  // ---- caminhos da vida (só na rua: os becos são da gente da própria favela) ----
  const XV = 300;
  const hb = lojas.find((q) => q.h.bar); const barX = hb ? [hb.h.xc - hb.h.w / 2 - 2.5, hb.h.xc + hb.h.w / 2 + 2.5] : null;
  ctx.rotas = {
    tipo: 'cidade',
    calcadas: [
      ...(barX ? [{ pts: [[-XV, -0.2], [barX[0], -0.2]], larg: 1.4 }, { pts: [[barX[1], -0.2], [XV, -0.2]], larg: 1.4 }] : [{ pts: [[-XV, -0.2], [XV, -0.2]], larg: 1.4 }]),
      { pts: [[-XV, Z_AV + LARG_AV / 2 + CALC * 0.55], [XV, Z_AV + LARG_AV / 2 + CALC * 0.55]], larg: CALC * 0.6 },
    ],
    pedestres: 22,
    faixas: [
      { pts: [[-XV, Z_AV + LARG_AV / 4], [XV, Z_AV + LARG_AV / 4]], n: 5, tipos: ['moto', 'carro_hatch', 'carro_sedan', 'moto', 'picape', 'van_entrega', 'onibus'] },
      { pts: [[XV, Z_AV - LARG_AV / 4], [-XV, Z_AV - LARG_AV / 4]], n: 5, tipos: ['moto', 'carro_hatch', 'moto', 'carro_sedan', 'scooter', 'van_entrega'] },
    ],
    travessias: [], bancos: [], postos: [], corredores: [],
    conversas: [{ x: 24, z: 10.2 }, { x: -30, z: 10.0 }],
    aves: 6, centroAves: [0, -60], raioAves: 40, alturaAves: 40, corAves: '#4a4f57',
    semRasteira: true,
    // o detalhamento automático não põe nada no morro nem na rua (o chão aqui é escada, beco e asfalto)
    pastos: [
      { x0: -XE, x1: XE, z0: zU(0, UMAX), z1: Z_AV + LARG_AV / 2 + 0.2, animais: [], n: 0 },
    ],
  };
  return g;
}

// matriz local da casa → mundo
function matrizCasa(h) {
  return new THREE.Matrix4().compose(new THREE.Vector3(h.F[0], 0, h.F[1]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h.g), new THREE.Vector3(1, 1, 1));
}

// telhado de uma água (cai para o fundo): chapa de x0..x1, z0 (fundo) .. z1 (frente), sobe hm na frente
function telhado(J, h, tipo, x0, x1, z0, z1, y, hm, [xa, xb, za, zb], corOitao) {
  const cor = tipo === 'fibro' ? '#a3a8a8' : '#b5562f';
  const ml = J.malha(h.tile, 'telha');
  const yf = y + hm; const yb = y + 0.12;
  const P = (x, z, yy) => { const q = h.P(x, z); return [q[0], yy, q[1]]; };
  const yAt = (z) => yb + ((z - z0) / (z1 - z0)) * (yf - yb);
  // ondas: faixas alternando tom (fibrocimento) / capas (cerâmica)
  const nf = Math.max(2, Math.round((x1 - x0) / (tipo === 'fibro' ? 0.6 : 0.3)));
  const nUp = [0, z1 - z0, -(yf - yb)]; const lenN = Math.hypot(nUp[1], nUp[2]);
  const nd = (() => { const c = Math.cos(h.g); const s = Math.sin(h.g); const nl = [0, (z1 - z0) / lenN, (-(yf - yb)) / lenN]; return [nl[2] * s, nl[1], nl[2] * c]; })();
  for (let i = 0; i < nf; i++) {
    const a = x0 + ((x1 - x0) * i) / nf; const b2 = x0 + ((x1 - x0) * (i + 1)) / nf;
    const k = i % 2 ? (tipo === 'fibro' ? '#9a9f9f' : '#a84d29') : cor;
    ml.quad(P(a, z0, yAt(z0) + 0.04), P(b2, z0, yAt(z0) + 0.04), P(b2, z1, yAt(z1) + 0.04), P(a, z1, yAt(z1) + 0.04), k, nd);
  }
  // por baixo e borda da frente
  ml.quad(P(x0, z0, yAt(z0)), P(x1, z0, yAt(z0)), P(x1, z1, yAt(z1)), P(x0, z1, yAt(z1)), '#7c7f80', [-nd[0], -nd[1], -nd[2]]);
  const fN = [Math.sin(h.g), 0, Math.cos(h.g)];
  ml.quad(P(x0, z1, yAt(z1)), P(x1, z1, yAt(z1)), P(x1, z1, yAt(z1) + 0.04), P(x0, z1, yAt(z1) + 0.04), '#6d7070', fN);
  ml.quad(P(x0, z0, yAt(z0)), P(x1, z0, yAt(z0)), P(x1, z0, yAt(z0) + 0.04), P(x0, z0, yAt(z0) + 0.04), '#6d7070', [-fN[0], 0, -fN[2]]);
  // oitões (triângulo + faixa) nos lados, no plano da parede
  for (const [xx, sg] of [[xa, -1], [xb, 1]]) {
    const n = [Math.cos(h.g) * sg, 0, -Math.sin(h.g) * sg];
    const y0 = y; const ya = yAt(za) - 0.005; const yb2 = yAt(zb) - 0.005;
    J.malha(h.tile, 'base').quad(P(xx, za, y0), P(xx, zb, y0), P(xx, zb, yb2), P(xx, za, ya), corOitao, n);
  }
  // frente e fundo abaixo da chapa (parede baixa)
  J.malha(h.tile, 'base').quad(P(xa, zb, y), P(xb, zb, y), P(xb, zb, yAt(zb) - 0.005), P(xa, zb, yAt(zb) - 0.005), corOitao, fN);
  J.malha(h.tile, 'base').quad(P(xa, za, y), P(xb, za, y), P(xb, za, yAt(za) - 0.005), P(xa, za, yAt(za) - 0.005), corOitao, [-fN[0], 0, -fN[2]]);
}

// cilindro (16 lados) com tampa: piscininha, balde
function cilindro(ml, cx, y, cz, r, h, cor, corTopo) {
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU; const a1 = ((i + 1) / n) * TAU;
    const p0 = [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r]; const p1 = [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r];
    const am = (a0 + a1) / 2;
    ml.quad(p0, p1, [p1[0], y + h, p1[2]], [p0[0], y + h, p0[2]], cor, [Math.cos(am), 0, Math.sin(am)]);
    ml.triN([cx, y + h - 0.06, cz], [p0[0], y + h - 0.06, p0[2]], [p1[0], y + h - 0.06, p1[2]], corTopo, [0, 1, 0]);
  }
  for (let i = 0; i < n; i++) { // borda grossa (anel de cima)
    const a0 = (i / n) * TAU; const a1 = ((i + 1) / n) * TAU; const r2 = r - 0.08;
    ml.quad([cx + Math.cos(a0) * r, y + h, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y + h, cz + Math.sin(a1) * r], [cx + Math.cos(a1) * r2, y + h, cz + Math.sin(a1) * r2], [cx + Math.cos(a0) * r2, y + h, cz + Math.sin(a0) * r2], cor, [0, 1, 0]);
    ml.quad([cx + Math.cos(a0) * r2, y + h, cz + Math.sin(a0) * r2], [cx + Math.cos(a1) * r2, y + h, cz + Math.sin(a1) * r2], [cx + Math.cos(a1) * r2, y + h - 0.06, cz + Math.sin(a1) * r2], [cx + Math.cos(a0) * r2, y + h - 0.06, cz + Math.sin(a0) * r2], cor, [-Math.cos((a0 + a1) / 2), 0, -Math.sin((a0 + a1) / 2)]);
  }
}
// varal na laje: dois postes de cano, 3 linhas e roupas (instanciadas)
function varal(J, h, laje, r, inst) {
  const y = laje.y; const za = laje.z0 + 0.25; const zb = laje.z1 - 0.15;
  const xa = laje.x0 + 0.3; const xb = laje.x1 - 0.1;
  const z = (za + zb) / 2;
  const P = (x, zz, yy) => { const q = h.P(x, zz); return [q[0], yy, q[1]]; };
  for (const x of [xa, xb]) { J.malha(h.tile, 'fio').fio(P(x, z, y), P(x, z, y + 1.85), 0.025, '#8d9296'); J.malha(h.tile, 'fio').fio(P(x, z - 0.6, y + 1.8), P(x, z + 0.6, y + 1.8), 0.02, '#8d9296'); }
  for (const dz of [-0.5, 0, 0.5]) {
    const a = P(xa, z + dz, y + 1.78); const b = P(xb, z + dz, y + 1.78);
    const n = 6; let ant = a;
    for (let i = 1; i <= n; i++) { const t = i / n; const q = [a[0] + (b[0] - a[0]) * t, a[1] - 0.12 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; J.malha(h.tile, 'fio').fio(ant, q, 0.006, '#eeeeee'); ant = q; }
    // roupas penduradas
    let x = xa + 0.25;
    while (x < xb - 0.3) {
      const tipo = r(); const wr = tipo < 0.45 ? 0.5 : tipo < 0.7 ? 0.38 : tipo < 0.9 ? 0.6 : 1.1; const hr = tipo < 0.45 ? 0.6 : tipo < 0.7 ? 0.9 : tipo < 0.9 ? 0.85 : 1.1;
      if (x + wr > xb - 0.1) break;
      if (r() < 0.8) {
        const t = (x + wr / 2 - xa) / (xb - xa); const yl = y + 1.78 - 0.12 * 4 * t * (1 - t);
        const q = h.P(x + wr / 2, z + dz);
        inst.roupas.push({ x: q[0], y: yl - hr / 2 - 0.01, z: q[1], w: wr, h: hr, g: h.g, cor: ROUPAS[Math.floor(r() * ROUPAS.length)], fase: r() * TAU });
      }
      x += wr + 0.08 + r() * 0.25;
    }
  }
  laje.varalZ = z; laje.varalX = [xa, xb];
}
// latas com planta (lata de tinta e vaso)
function vasos(J, h, x, y, z, r) {
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const px = x + i * 0.42; const [cx, cz] = h.P(px, z);
    J.malha(h.tile, 'base').caixa(i % 2 ? '#9e9e9e' : '#c0c4c8', cx, y, cz, 0.26, 0.32, 0.26, h.g);
    J.malha(h.tile, 'base').caixa(['#3f8f3a', '#4caf50', '#2e7d32'][i % 3], cx, y + 0.32, cz, 0.34, 0.28 + r() * 0.2, 0.34, h.g + 0.6);
  }
}

// ---------------- interior da casa (de perto) ----------------
function interior(J, h, vaos, r, cheio) {
  const M = new Montador();
  const W = h.w / 2; const d = h.d; const b = h.base;
  const ki = 'interior|opaco';
  const corParede = PAREDES_IN[h.sem % PAREDES_IN.length];
  for (let i = 0; i < h.n; i++) {
    const y = b + i * FL + (i === 0 ? 0 : 0);
    const yt = b + (i + 1) * FL - LJ;
    const x0 = -W + TP; const x1 = W - TP; const z0 = -d + TP; const z1 = -TP;
    const loja = i === 0 && h.loja;
    // piso, forro, paredes de dentro (fundo e lados, 2 cm)
    M.caixa(ki, loja ? '#d7d2c8' : PISOS[(h.sem + i) % PISOS.length], x0, y, z0, x1, y + 0.02, z1);
    M.caixa(ki, '#f4f2ee', x0, yt - 0.02, z0, x1, yt, z1);
    const cp = loja ? '#eee8dc' : i % 2 ? PAREDES_IN[(h.sem + 3) % PAREDES_IN.length] : corParede;
    M.caixa(ki, cp, x0, y + 0.02, z0, x1, yt - 0.02, z0 + 0.02);
    M.caixa(ki, cp, x0, y + 0.02, z0 + 0.02, x0 + 0.02, yt - 0.02, z1);
    M.caixa(ki, cp, x1 - 0.02, y + 0.02, z0 + 0.02, x1, yt - 0.02, z1);
    if (loja) { M.caixa('interior|brilho', '#fff6e0', -0.6, yt - 0.06, (z0 + z1) / 2 - 0.08, 0.6, yt - 0.02, (z0 + z1) / 2 + 0.08); continue; }
    // cômodos: um (casa estreita) ou dois lado a lado (parede com porta no fundo)
    const dois = x1 - x0 > 4.6;
    const xm = dois ? x0 + (x1 - x0) * (0.45 + r() * 0.1) : x1;
    const tipos = i === 0 ? ['sala', 'cozinha'] : r() < 0.5 ? ['quarto', 'quarto2'] : ['quarto', 'sala'];
    const meus = vaos.filter((v) => v.andar === i);
    const cs = dois ? [[x0, xm - 0.05], [xm + 0.05, x1]] : [[x0, x1]];
    cs.forEach(([a0, a1], j) => {
      const c = { tipo: tipos[j], andar: i, x0: a0 + 0.02, x1: a1 - 0.02, z0: z0 + 0.02, z1, y: y + 0.02, H: yt - y - 0.04, bloq: { o: [], l: [], s: [], n: [] }, jan: { o: [], l: [], s: [], n: [] }, folhas: [] };
      for (const v of meus) {
        const span = [Math.max(c.x0, v.a0 - 0.1), Math.min(c.x1, v.a1 + 0.1)];
        if (span[1] <= span[0]) continue;
        // porta e janela com morador: nada na frente; janela comum: móvel baixo pode
        if (v.tipo === 'porta' || v.tipo === 'veneziana') c.bloq.n.push([span[0], span[1]]); else c.jan.n.push(span);
        if (v.tipo === 'veneziana') c.reserva = [...(c.reserva || []), span];
      }
      if (dois) { const zp = [z0 + 0.4, z0 + 1.3]; (j === 0 ? c.bloq.l : c.bloq.o).push(zp); }
      try { mobiliar(M, c, r, !cheio); } catch { /* cômodo apertado: fica vazio */ }
      // espaço da janela com morador: tira o que caiu na frente (pegadas do montador) — mobiliar já respeita bloq
    });
    if (dois) { // parede entre os cômodos, com vão de porta perto do fundo
      M.caixa(ki, '#f1ece2', xm - 0.05, y + 0.02, z0 + 0.02, xm + 0.05, yt - 0.02, z0 + 0.4);
      M.caixa(ki, '#f1ece2', xm - 0.05, y + 0.02, z0 + 1.3, xm + 0.05, yt - 0.02, z1);
      M.caixa(ki, '#f1ece2', xm - 0.05, y + 2.1, z0 + 0.4, xm + 0.05, yt - 0.02, z0 + 1.3);
    }
  }
  J.montador(M, matrizCasa(h), h.tile, (gr, ti) => (ti === 'vidro' ? 'vidro' : ti === 'brilho' ? 'luz' : ti === 'tela' ? 'tela' : 'int'));
}

// ---------------- rua e cidade (do outro lado da avenida) ----------------
function cidade(J, ctx, inst, obst, rnd) {
  const tc = (x) => `C${Math.floor(x / 160)}`;
  const zA0 = Z_AV - LARG_AV / 2; const zA1 = Z_AV + LARG_AV / 2;
  const X = 600;
  const PX = 64; const PZ = 56; const LR = 8; const CR = 3;
  const linhasZ = []; for (let i = -9; i <= 9; i++) linhasZ.push(i * PX); // ruas que entram na cidade (x = 0: em frente à escadaria)
  const linhasX = []; for (let j = 1; j <= 9; j++) linhasX.push(Z_CID - CR + j * PZ);
  // avenida: asfalto, faixa dupla amarela (aberta na faixa de pedestre), calçada e meio-fio do lado do morro
  for (let x = -X; x < X; x += 40) {
    const x1 = x + 40; const t = tc(x);
    J.malha(t, 'asfalto').chao('#3d3f42', x, zA0, x1, zA1, 0.01);
    for (const [a, b] of [[x, Math.min(x1, -3.6)], [Math.max(x, 3.6), x1]]) if (b > a) {
      J.malha(t, 'base').chao('#e6b422', a, Z_AV - 0.16, b, Z_AV - 0.06, 0.02);
      J.malha(t, 'base').chao('#e6b422', a, Z_AV + 0.06, b, Z_AV + 0.16, 0.02);
    }
    J.malha(t, 'base').chao('#bfbab1', x, ZF, x1, zA0 - 0.12, Y0);
    J.malha(t, 'base').caixa('#d6d2ca', (x + x1) / 2, 0, zA0 - 0.06, 40, 0.06, 0.12, 0);
  }
  // faixa de pedestre no pé da escadaria principal
  for (let i = -5; i <= 5; i++) J.malha('C0', 'base').chao('#eeeeee', i * 0.6 - 0.22, zA0 + 0.35, i * 0.6 + 0.22, zA1 - 0.35, 0.02);
  // ruas da cidade: em z (x = 64 i) e em x (z = linhasX), em pedaços entre os cruzamentos (asfalto não se sobrepõe)
  const zFim = linhasX[linhasX.length - 1] + PZ;
  for (const x of linhasZ) J.malha(tc(x), 'asfalto').chao('#45474a', x - LR / 2, zA1, x + LR / 2, zFim, 0.011);
  for (const z of linhasX) for (let a = 0; a < linhasZ.length - 1; a++) J.malha(tc(linhasZ[a]), 'asfalto').chao('#45474a', linhasZ[a] + LR / 2, z - LR / 2, linhasZ[a + 1] - LR / 2, z + LR / 2, 0.011);
  const zLin = [zA1, ...linhasX, zFim];
  for (let a = 0; a < linhasZ.length - 1; a++) for (let bq = 0; bq < zLin.length - 1; bq++) {
    const q = { x0: linhasZ[a] + LR / 2, x1: linhasZ[a + 1] - LR / 2, z0: bq === 0 ? zA1 : zLin[bq] + LR / 2, z1: zLin[bq + 1] - LR / 2 };
    const t = tc((q.x0 + q.x1) / 2);
    const cf = bq === 0 ? CALC : CR; // calçada da frente (a da avenida é mais larga)
    // calçada da quadra em anel (frente, fundo e lados, sem sobrepor) + meio-fio na avenida
    J.malha(t, 'base').chao('#c4bfb5', q.x0, q.z0, q.x1, q.z0 + cf, Y0);
    J.malha(t, 'base').chao('#c4bfb5', q.x0, q.z1 - CR, q.x1, q.z1, Y0);
    J.malha(t, 'base').chao('#c4bfb5', q.x0, q.z0 + cf, q.x0 + CR, q.z1 - CR, Y0);
    J.malha(t, 'base').chao('#c4bfb5', q.x1 - CR, q.z0 + cf, q.x1, q.z1 - CR, Y0);
    if (bq === 0) J.malha(t, 'base').caixa('#d6d2ca', (q.x0 + q.x1) / 2, 0, q.z0 + 0.06, q.x1 - q.x0, 0.06, 0.12, 0);
    // prédios: grade de lotes no miolo
    const L = { x0: q.x0 + CR, x1: q.x1 - CR, z0: q.z0 + cf, z1: q.z1 - CR };
    const dist = Math.hypot((L.x0 + L.x1) / 2, (L.z0 + L.z1) / 2);
    if (dist > 560) continue;
    const nx = Math.max(2, Math.round((L.x1 - L.x0) / (10 + rnd() * 8))); const nz = Math.max(2, Math.round((L.z1 - L.z0) / (14 + rnd() * 8)));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = L.x0 + ((L.x1 - L.x0) * i) / nx + 0.15; const x1 = L.x0 + ((L.x1 - L.x0) * (i + 1)) / nx - 0.15;
      const z0 = L.z0 + ((L.z1 - L.z0) * j) / nz + 0.15; const z1 = L.z0 + ((L.z1 - L.z0) * (j + 1)) / nz - 0.15;
      const perto = bq === 0;
      let andares = perto ? 2 + Math.floor(rnd() * 3) : Math.round(3 + rnd() * (dist < 200 ? 9 : 14));
      if (!perto && rnd() < 0.08) andares += 14;
      const hh = andares * 3; const cor = ['#efe3c8', '#d6e0ea', '#f2cdb8', '#d4e6cc', '#e2d3ea', '#f4e7b0', '#c9d6e2', '#ecc3bb', '#e0d6cf', '#f6f1e6'][Math.floor(rnd() * 10)];
      const nm = rnd() < 0.2 ? 'longeTij' : 'longeReb';
      const mx = Math.max(1, Math.round((x1 - x0) / 3)); const mz = Math.max(1, Math.round((z1 - z0) / 3));
      J.malha(t, nm).caixa(cor, (x0 + x1) / 2, Y0, (z0 + z1) / 2, x1 - x0, hh, z1 - z0, 0, { topo: false, uvFace: (f, s2, y) => { const Lf = f % 2 === 0 ? x1 - x0 : z1 - z0; const m = f % 2 === 0 ? mx : mz; return [(s2 / Lf) * m * 0.5, (y - Y0) / 6]; } });
      J.malha(t, 'base').chao(['#8f8b84', '#9c978f', '#7f7b75'][Math.floor(rnd() * 3)], x0, z0, x1, z1, Y0 + hh);
      if (perto && j === 0 && Math.abs((x0 + x1) / 2) < 140) { // toldo das lojas da avenida
        const tw = x1 - x0 - 0.6; const corT = ['#d9473a', '#3d6fb6', '#2e7d32', '#f9a825', '#8e24aa', '#00897b'][Math.floor(rnd() * 6)];
        J.malha(t, 'base').caixa(corT, (x0 + x1) / 2, 2.6, z0 - 0.6, tw, 0.12, 1.2, 0);
      }
    }
  }
  // postes da avenida do lado da cidade (os da favela entram em postesEFios)
  for (let x = -278; x <= 278; x += 32) {
    if (linhasZ.some((q) => Math.abs(q - x) < LR / 2 + 1)) continue;
    inst.postes.push({ x, z: zA1 + 0.45, y: Y0, h: 8.5, giro: Math.PI, lampada: true, rua: true, cidade: true });
    obst.push({ x, z: zA1 + 0.45, hx: 0.16, hz: 0.16, c: 1, s: 0, giro: 0, y0: 0, y1: 8, tipo: 'cenario', nome: 'poste' });
  }
}

// ---------------- postes e fios ----------------
function postesEFios(J, casas, escadas, inst, obst, rnd) {
  const zP = 0.95; // postes da calçada do morro
  const postes = [];
  for (let x = -284; x <= 284; x += 30) {
    const p = { x, z: zP, y: Y0, h: 9, giro: 0, lampada: true, rua: true, topo: [x, Y0 + 8.6, zP] };
    inst.postes.push(p); postes.push(p);
    obst.push({ x, z: zP, hx: 0.16, hz: 0.16, c: 1, s: 0, giro: 0, y0: 0, y1: 8, tipo: 'cenario', nome: 'poste' });
  }
  // postes nos becos, ao lado das escadarias (fileiras 1..6)
  for (const e of escadas) {
    if (e.k < 1 || e.k > 9 || Math.abs(e.x) > 80) continue;
    const uF = e.k + 0.045; const x = e.x + (hash(e.x, 0) < 0.5 ? -1 : 1) * (e.larg / 2 + 0.6);
    const z = zU(x, uF);
    const p = { x, z, y: yF(e.k), h: 7.5, giro: giroEm(x, uF), lampada: true, topo: [x, yF(e.k) + 7.2, z] };
    inst.postes.push(p); postes.push(p);
    obst.push({ x, z, hx: 0.15, hz: 0.15, c: 1, s: 0, giro: 0, y0: yF(e.k), y1: yF(e.k) + 7, tipo: 'cenario', nome: 'poste' });
  }
  const fio = (a, b, sag, tile, cor = '#1d1f22', r = 0.011) => {
    const n = Math.max(3, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 3));
    let ant = a;
    for (let i = 1; i <= n; i++) { const t = i / n; const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; J.malha(tile, 'fio').fio(ant, q, r, cor); ant = q; }
  };
  const tl = (x) => `${Math.floor(x / TILE)},0`;
  // entre postes da rua: 4 fios em alturas diferentes
  const rua = postes.filter((p) => p.rua).sort((a, b) => a.x - b.x);
  for (let i = 0; i < rua.length - 1; i++) {
    const a = rua[i]; const b = rua[i + 1];
    for (const [dy, dz, sag] of [[0, -0.5, 0.9], [0, 0.5, 1.0], [-0.9, -0.3, 1.3], [-1.4, 0.2, 1.6]]) fio([a.x, a.topo[1] + dy, a.z + dz], [b.x, b.topo[1] + dy, b.z + dz], sag, tl(a.x));
  }
  // gatos: de cada poste a várias casas por perto (fachada, no alto do 1º/2º andar)
  for (const p of postes) {
    if (Math.abs(p.x) > 90) continue;
    const viz = casas.filter((h) => Math.abs(h.xc - p.x) < 16 && (p.rua ? h.k === 0 : Math.abs(h.base - p.y) < 0.5));
    const n = p.rua ? 9 : 6;
    for (let i = 0; i < n && viz.length; i++) {
      const h = viz[Math.floor(rnd() * viz.length)];
      const yA = Math.min(h.yTopo - 0.5, h.base + FL * Math.min(h.n, 2) - 0.6);
      if (yA < p.y + 2.5) continue;
      const q = h.P((rnd() - 0.5) * (h.w - 0.8), 0.06);
      fio([p.topo[0] + (rnd() - 0.5) * 0.4, p.topo[1] - 0.4 - rnd() * 1.2, p.topo[2] + (rnd() - 0.5) * 0.3], [q[0], yA, q[1]], 0.3 + rnd() * 0.7, tl(p.x), rnd() < 0.85 ? '#1d1f22' : '#5a3d2a', 0.008);
    }
    // emaranhado no alto do poste
    J.malha(tl(p.x), 'fio').caixa('#1b1c1e', p.topo[0], p.topo[1] - 1.6, p.topo[2], 0.5, 0.5, 0.45, rnd() * TAU);
  }
  // fios subindo o morro: de poste a poste de becos próximos (fileiras seguidas)
  const becos = postes.filter((p) => !p.rua);
  for (const p of becos) {
    const alvo = [...rua, ...becos].filter((q) => q !== p && q.y < p.y - 1 && q.y > p.y - S * 1.5 - 0.1 && Math.abs(q.x - p.x) < 24).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
    if (!alvo) continue;
    const livre = [0, -1.0].every((dy) => fioLivre([p.topo[0], p.topo[1] + dy, p.topo[2]], [alvo.topo[0], alvo.topo[1] + dy, alvo.topo[2]], 0.8, casas));
    if (!livre) continue;
    for (const dy of [0, -0.5, -1.0]) fio([p.topo[0], p.topo[1] + dy, p.topo[2]], [alvo.topo[0], alvo.topo[1] + dy, alvo.topo[2]], 0.8, tl(p.x));
  }
}

// o fio (catenária a→b) passa por cima de todas as casas? (folga de 1,3 m sobre a laje/telhado)
function fioLivre(a, b, sag, casas) {
  for (let i = 1; i < 12; i++) {
    const t = i / 12; const x = a[0] + (b[0] - a[0]) * t; const z = a[2] + (b[2] - a[2]) * t; const y = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t);
    for (const h of casas) {
      if (Math.abs(h.xc - x) > h.w / 2 + 1 || h.yTopo + 1.3 < y) continue;
      const c = Math.cos(h.g); const sn = Math.sin(h.g); const dx = x - h.F[0]; const dz = z - h.F[1];
      const lx = dx * c - dz * sn; const lz = dx * sn + dz * c;
      if (Math.abs(lx) < h.w / 2 + 0.3 && lz < 0.3 && lz > -h.d - 0.3) return false;
    }
  }
  return true;
}

// ---------------- grafite (painéis em cima do concreto) ----------------
function grafites(J, escadas, casas) {
  // painéis 2 m × 1 m na parede do lado das casas vizinhas das escadarias (quem sobe vê)
  let i = 0;
  for (const e of escadas) {
    if (e.k > 7 || Math.abs(e.x) > 45) continue;
    for (const h of casas) {
      if (h.k !== e.k) continue;
      const esq = Math.abs(h.xb - (e.x - e.larg / 2 - 0.08)) < 0.02; const dir = Math.abs(h.xa - (e.x + e.larg / 2 + 0.08)) < 0.02;
      if (!esq && !dir) continue;
      if (hash(h.sem, 11) < 0.35) continue;
      const sx = esq ? 1 : -1; const lx = sx * (h.w / 2 + 0.012);
      const u0 = (i % 2) * 0.5; const v0 = i % 4 < 2 ? 0.5 : 0;
      const za = -2.25; const zb = -0.25; const y0 = h.base + 1.15; const y1 = y0 + 1.0;
      const P = (z, y) => { const q = h.P(lx, z); return [q[0], y, q[1]]; };
      const n = [Math.cos(h.g) * sx, 0, -Math.sin(h.g) * sx];
      // u corre de frente para trás olhando a parede de fora
      const uvs = esq ? [[u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v0 + 0.5], [u0, v0 + 0.5]] : [[u0 + 0.5, v0], [u0, v0], [u0, v0 + 0.5], [u0 + 0.5, v0 + 0.5]];
      J.malha(h.tile, 'grafite').quad(P(zb, y0), P(za, y0), P(za, y1), P(zb, y1), '#ffffff', n, uvs);
      i++;
    }
  }
}

// ---------------- morro natural (mato) e árvores ----------------
function morro(J, inst, rnd) {
  const xs = [];
  for (let x = -XE; x < -XF - 40; x += 20) xs.push(x);
  for (let x = Math.max(-XE, -XF - 40); x < -XF; x += 8) xs.push(x);
  for (let x = -XF; x <= XF + 1e-6; x += 8) xs.push(+x.toFixed(3));
  for (let x = XF + 8; x < XF + 40; x += 8) xs.push(x);
  for (let x = XF + 40; x <= XE; x += 20) xs.push(x);
  if (xs[xs.length - 1] < XE) xs.push(XE);
  const us = [];
  for (let u = 0; u < NF + 8; u += 0.5) us.push(u);
  for (let u = NF + 8; u <= UMAX; u += 1) us.push(u);
  const H = (x, u) => alturaMorro(x, u);
  const P = (x, u) => [x, H(x, u), zU(x, u)];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < us.length - 1; j++) {
    const xa = xs[i]; const xb = xs[i + 1]; const ua = us[j]; const ub = us[j + 1];
    if (xa >= -XF - 1e-6 && xb <= XF + 1e-6 && ub <= NF + 1e-6) continue; // dentro da favela
    const xm = (xa + xb) / 2; const um = (ua + ub) / 2;
    const v = ruido(xm / 25, um * 2.3);
    const borda = Math.max(0, Math.abs(xm) - XF) < 8 && um < NF + 1;
    const cor = borda ? (v < 0.5 ? '#8f6342' : '#6f7f42') : v < 0.33 ? '#4d7a33' : v < 0.66 ? '#5a863b' : '#679244';
    const t = `M${Math.floor(xm / 200)}`;
    const a = P(xa, ua); const b = P(xb, ua); const c = P(xb, ub); const d = P(xa, ub);
    J.malha(t, 'terreno').quad(a, b, c, d, cor, [0, 1, 0]);
    // árvores: mais no alto e nos lados (mata), nada encostado na favela
    const dx = Math.max(0, Math.abs(xm) - XF); const du = Math.max(0, um - NF) * D;
    const longe = Math.hypot(dx, du);
    if (longe < 6) continue;
    const area = Math.abs((xb - xa) * (ub - ua) * D);
    const dens = (longe < 20 ? 0.002 : 0.0045) * (0.4 + ruido(xm / 60, um / 3) * 1.2);
    let nArv = area * dens; while (nArv > 0) { if (nArv < 1 && rnd() > nArv) break; nArv -= 1;
      const x = xa + rnd() * (xb - xa); const u = ua + rnd() * (ub - ua);
      if (x >= -XF - 4 && x <= XF + 4 && u <= NF + 0.6) continue;
      const hh = H(x, u); // enterra um pouco no barranco, nunca abaixo do chão plano
      inst.arvores.push([x, Math.max(Math.min(hh, 0), hh - 0.3), zU(x, u), 2.2 + rnd() * 2.8, rnd()]);
    }
  }
}

// ---------------- instanciados ----------------
function instanciados(g, inst, mats) {
  const M4 = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const SC = new THREE.Vector3(); const Y = new THREE.Vector3(0, 1, 0);
  const C = new THREE.Color();
  const im = (geo, mat, n, nome, sombra = true) => { const m = new THREE.InstancedMesh(geo, mat, n); m.name = `favela:${nome}`; m.castShadow = sombra; m.receiveShadow = true; m.userData.mantemSombra = true; g.add(m); return m; };
  // caixas d'água (corpo + tampa), azuis
  if (inst.caixas.length) {
    const corpo = new THREE.CylinderGeometry(0.62, 0.52, 0.78, 14); corpo.translate(0, 0.39, 0);
    const tampa = new THREE.CylinderGeometry(0.66, 0.66, 0.1, 14); tampa.translate(0, 0.83, 0);
    const a = im(corpo, mats.caixa, inst.caixas.length, 'caixas'); const b = im(tampa, mats.caixa, inst.caixas.length, 'caixas_tampa');
    inst.caixas.forEach(([x, y, z, k], i) => {
      M4.compose(V.set(x, y, z), Q.identity(), SC.set(k, k, k)); a.setMatrixAt(i, M4); b.setMatrixAt(i, M4);
      a.setColorAt(i, C.set(i % 7 === 3 ? '#d9d9d4' : '#2f6db5')); b.setColorAt(i, C.set(i % 7 === 3 ? '#cfcfca' : '#3b7cc4'));
    });
  }
  // antenas parabólicas (prato + braço)
  if (inst.antenas.length) {
    const prato = new THREE.SphereGeometry(0.42, 12, 4, 0, TAU, 0, 0.75); prato.rotateX(Math.PI / 2 - 0.5); prato.translate(0, 0.75, 0.05);
    const haste = new THREE.CylinderGeometry(0.025, 0.025, 0.75, 5); haste.translate(0, 0.375, 0);
    const a = im(prato, compartilhar(new THREE.MeshStandardMaterial({ color: '#e4e4e0', roughness: 0.5, side: THREE.DoubleSide, name: 'favela_antena' })), inst.antenas.length, 'antenas');
    const b = im(haste, mats.poste, inst.antenas.length, 'antenas_haste');
    inst.antenas.forEach(([x, y, z, gi], i) => { M4.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, gi), SC.set(1, 1, 1)); a.setMatrixAt(i, M4); b.setMatrixAt(i, M4); });
  }
  // roupas no varal (placas finas, coloridas)
  if (inst.roupas.length) {
    const geo = new THREE.BoxGeometry(1, 1, 0.02);
    const a = im(geo, mats.pano, inst.roupas.length, 'roupas');
    inst.roupas.forEach((q, i) => { M4.compose(V.set(q.x, q.y, q.z), Q.setFromAxisAngle(Y, q.g), SC.set(q.w, q.h, 1)); a.setMatrixAt(i, M4); a.setColorAt(i, C.set(q.cor)); });
  }
  // postes de concreto (fuste + cruzeta), braço e luminária
  if (inst.postes.length) {
    const fuste = new THREE.CylinderGeometry(0.1, 0.16, 1, 6); fuste.translate(0, 0.5, 0);
    const a = im(fuste, mats.poste, inst.postes.length, 'postes');
    const cruz = new THREE.BoxGeometry(1.8, 0.12, 0.12); cruz.translate(0, -0.7, 0);
    const b = im(cruz, mats.poste, inst.postes.length, 'postes_cruzeta');
    const lum = new THREE.BoxGeometry(0.32, 0.12, 0.55); lum.translate(0, -0.1, 1.55);
    const braco = new THREE.BoxGeometry(0.06, 0.06, 1.5); braco.translate(0, 0, 0.8);
    const c = im(lum, matLampada, inst.postes.length, 'luminarias', false);
    const dd = im(braco, mats.poste, inst.postes.length, 'postes_braco');
    inst.postes.forEach((p, i) => {
      M4.compose(V.set(p.x, p.y, p.z), Q.identity(), SC.set(1, p.h, 1)); a.setMatrixAt(i, M4);
      M4.compose(V.set(p.x, p.y + p.h, p.z), Q.setFromAxisAngle(Y, p.giro), SC.set(1, 1, 1)); b.setMatrixAt(i, M4);
      M4.compose(V.set(p.x, p.y + p.h - 1.1, p.z), Q.setFromAxisAngle(Y, p.rua && p.z > 0 && p.z < 2 ? 0 : p.giro), SC.set(1, 1, 1)); c.setMatrixAt(i, M4); dd.setMatrixAt(i, M4);
    });
  }
  // árvores (tronco + copa)
  if (inst.arvores.length) {
    const tronco = new THREE.CylinderGeometry(0.18, 0.28, 1, 5); tronco.translate(0, 0.5, 0);
    const copa = new THREE.IcosahedronGeometry(1, 0);
    const a = im(tronco, mats.tronco, inst.arvores.length, 'troncos', false); const b = im(copa, mats.copa, inst.arvores.length, 'copas', false);
    inst.arvores.forEach(([x, y, z, r, v], i) => {
      M4.compose(V.set(x, y, z), Q.identity(), SC.set(r * 0.35, r * 1.1, r * 0.35)); a.setMatrixAt(i, M4);
      M4.compose(V.set(x, y + r * 1.35, z), Q.setFromAxisAngle(Y, v * TAU), SC.set(r, r * (0.8 + v * 0.3), r)); b.setMatrixAt(i, M4);
      b.setColorAt(i, C.set(['#3f7a35', '#4b8a3c', '#2f6a30', '#5c9442', '#376f2e'][Math.floor(v * 5)]));
    });
  }
}

// ---------------- moradores (personagens de verdade, animados aqui) ----------------
function pessoa(seed, op = {}) {
  const cfg = gerarPessoa(seed, { contexto: 'casual', ...op });
  const ch = makeCharacter(cfg);
  fundirPersonagem(ch);
  ch.cfgFavela = cfg;
  return ch;
}
function moradoresFavela(g, { janelasPessoa, lajes, portas, lojas, escadas, inst, rnd, mats, obst }) {
  const lista = []; // { ch, clip, fase, speed, params, pos?(t) }
  const raiz = new THREE.Group(); raiz.name = 'favela_moradores'; g.add(raiz);
  let seed = 9100;
  const LIM = 34;
  const add = (ch, holder, clip, extra = {}) => { holder.add(ch.root); raiz.add(holder); lista.push({ ch, holder, clip, fase: rnd() * 10, speed: 1, params: {}, ...extra }); };
  const perto = (h) => Math.abs(h.xc) < 26 && h.k <= 5;
  // 1) na janela, debruçados no peitoril
  const js = janelasPessoa.filter((j) => perto(j.h)).sort((a, b) => (Math.abs(a.h.xc) + a.h.k * 4) - (Math.abs(b.h.xc) + b.h.k * 4));
  let nj = 0;
  for (const { h, v } of js) {
    if (nj >= 14 || lista.length >= LIM) break;
    if (hash(h.sem, v.andar) > 0.75 && nj > 3) continue;
    const ch = pessoa(seed++, { idade: rnd() < 0.2 ? 'idoso' : rnd() < 0.2 ? 'adolescente' : 'adulto' });
    const holder = new THREE.Group();
    const x = (v.a0 + v.a1) / 2 + (rnd() - 0.5) * 0.15; const [px, pz] = h.P(x, -TP - 0.34);
    holder.position.set(px, v.v0 - 1.0 + 0.02, pz); holder.rotation.y = h.g;
    ch.root.rotation.x = 0.26 + rnd() * 0.08;
    const clips = v.andar === 0 ? ['arms_crossed', 'talk', 'arms_crossed'] : ['arms_crossed', 'look_down', 'arms_crossed', 'phone', 'wave', 'look_around', 'talk'];
    add(ch, holder, clips[nj % clips.length], { tipo: 'janela' });
    nj++;
  }
  // 2) na laje: estendendo roupa, crianças com pipa, gente sentada
  const ls = lajes.filter((l) => perto(l.h) && l.x1 - l.x0 > 1.4 && l.z1 - l.z0 > 1.3).sort((a, b) => (Math.abs(a.h.xc) + a.h.k * 3) - (Math.abs(b.h.xc) + b.h.k * 3));
  let nr = 0; let np = 0;
  for (const l of ls) {
    if (lista.length >= LIM) break;
    const h = l.h;
    if (l.varal && nr < 4) {
      const ch = pessoa(seed++, { genero: rnd() < 0.7 ? 'f' : 'm', idade: 'adulto' });
      const holder = new THREE.Group(); const [px, pz] = h.P((l.varalX[0] + l.varalX[1]) / 2 + 0.3, l.varalZ + 0.75);
      holder.position.set(px, l.y, pz); holder.rotation.y = h.g + Math.PI;
      add(ch, holder, 'pendurar_roupa', { tipo: 'laje' }); nr++;
      continue;
    }
    if (np < 6 && !l.varal && !l.ocupada) {
      const kid = pessoa(seed++, { idade: rnd() < 0.7 ? 'crianca' : 'adolescente' });
      const holder = new THREE.Group(); const [px, pz] = h.P((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
      const pipa = { cor: ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#8e24aa', '#ff7043'][np % 6], dir: h.g + (rnd() - 0.5) * 0.9, dist: 14 + rnd() * 8, alt: 11 + rnd() * 6, fase: rnd() * TAU };
      holder.position.set(px, l.y, pz); holder.rotation.y = pipa.dir; // de frente para a pipa
      add(kid, holder, 'apontar_cima', { tipo: 'pipa', pipa });
      np++;
    }
  }
  // 3) na porta: parado, de braço cruzado, no telefone, conversando
  const ps = portas.filter((p) => perto(p.h) && !p.h.loja).sort((a, b) => (Math.abs(a.h.xc) + a.h.k * 5) - (Math.abs(b.h.xc) + b.h.k * 5));
  let nd = 0;
  for (const p of ps) {
    if (nd >= 5 || lista.length >= LIM) break;
    if (hash(p.h.sem, 3) < 0.4) continue;
    const ch = pessoa(seed++);
    const holder = new THREE.Group(); const [px, pz] = p.h.P(p.x, 0.45);
    holder.position.set(px, p.y, pz); holder.rotation.y = p.h.g + (rnd() - 0.5) * 0.6;
    add(ch, holder, ['arms_crossed', 'phone', 'talk', 'lean_wall', 'look_around'][nd % 5], { tipo: 'porta' }); nd++;
    obst.push({ x: px, z: pz, hx: 0.25, hz: 0.25, c: 1, s: 0, giro: 0, y0: p.y, y1: p.y + 1.7, tipo: 'cenario', nome: 'morador' });
  }
  // 4) no bar: sentados na mesa de plástico e um no balcão
  for (const { h, v } of lojas) {
    if (!h.bar || lista.length >= LIM) continue;
    for (const [ox, oz, gi] of [[-1.2 - 0.66, 1.3, Math.PI / 2], [-1.2 + 0.66, 1.3, -Math.PI / 2], [1.4, 1.5 - 0.66, 0]]) {
      const ch = pessoa(seed++, { idade: 'adulto' });
      const holder = new THREE.Group(); const [px, pz] = h.P((v.a0 + v.a1) / 2 + ox, oz);
      holder.position.set(px, Y0, pz); holder.rotation.y = h.g + gi;
      add(ch, holder, rnd() < 0.5 ? 'sit_talk' : 'sit_relaxed', { tipo: 'bar', params: { seatHeight: Math.max(0.2, 0.45 / (ch.cfgFavela?.height || 1) - 0.06) } });
    }
    const ch = pessoa(seed++, { profissao: undefined, idade: 'adulto', genero: 'm' });
    const holder = new THREE.Group(); const [px, pz] = h.P((v.a0 + v.a1) / 2 - 0.4, -h.d + TP + 1.0);
    holder.position.set(px, h.base, pz); holder.rotation.y = h.g;
    add(ch, holder, 'talk', { tipo: 'balcao' });
    break;
  }
  // 5) subindo e descendo a escadaria principal (vai e volta) e andando nos becos
  const principal = escadas.filter((e) => e.x === 0).sort((a, b) => a.k - b.k);
  const caminhoSobe = [];
  for (const e of principal.slice(0, 4)) {
    const k = e.k; const uF = k === 0 ? 0 : k + BECO / D; const z0 = zU(0, uF); const z1 = zU(0, k + 1);
    const L = z0 - z1; const tt = L / 20; const rr = S / 20;
    if (k === 0) caminhoSobe.push([0.35, Y0, 0.4]);
    caminhoSobe.push([0.35, yF(k), z0 + 0.05], [0.35, yF(k) + rr * 1.1, z0 - tt * 0.5], [0.35, yF(k + 1) + rr * 0.15, z1 + tt * 0.5], [0.35, yF(k + 1), z1 - 0.1]);
  }
  const caminhos = [
    { pts: caminhoSobe, v: 0.5, fase: 0.0, lado: 0.35 },
    { pts: caminhoSobe.map(([x, y, z]) => [-0.4, y, z]), v: 0.45, fase: 0.55, lado: -0.4 },
  ];
  for (const k of [1, 2]) { // pelo beco, de uma escada a outra
    const z = zU(0, k + 0.11);
    caminhos.push({ pts: [[-18, yF(k), zU(-18, k + 0.12)], [-6, yF(k), z], [6, yF(k), z], [18, yF(k), zU(18, k + 0.12)]], v: 1.0, fase: k * 0.3 });
  }
  for (const c of caminhos) {
    if (lista.length >= LIM + 4) break;
    const segs = []; let L = 0;
    for (let i = 0; i < c.pts.length - 1; i++) { const a = c.pts[i]; const b = c.pts[i + 1]; const l = Math.hypot(b[0] - a[0], b[2] - a[2]); segs.push({ a, b, l, L0: L, escada: Math.abs(b[1] - a[1]) > 0.3 }); L += l; }
    const ch = pessoa(seed++, { idade: rnd() < 0.15 ? 'crianca' : 'adulto' });
    const holder = new THREE.Group();
    add(ch, holder, 'walk', { tipo: 'anda', segs, L, v: c.v, fase0: c.fase });
  }
  g.userData.moradoresFavela = lista;
  // pipas (instanciadas) e linhas
  const kids = lista.filter((q) => q.tipo === 'pipa');
  let pipas = null; let linhas = null;
  if (kids.length) {
    const geo = new THREE.BufferGeometry();
    const P = [0, 0.45, 0, -0.32, 0, 0, 0, -0.5, 0, 0, 0.45, 0, 0, -0.5, 0, 0.32, 0, 0, 0, -0.5, 0, -0.04, -1.4, 0, 0.04, -1.4, 0];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.computeVertexNormals();
    pipas = new THREE.InstancedMesh(geo, mats.pipa, kids.length); pipas.name = 'favela:pipas'; pipas.frustumCulled = false;
    const lg = new THREE.CylinderGeometry(0.008, 0.008, 1, 3); lg.translate(0, 0.5, 0);
    linhas = new THREE.InstancedMesh(lg, mats.linha, kids.length); linhas.name = 'favela:linhas_pipa'; linhas.frustumCulled = false; linhas.castShadow = false;
    kids.forEach((q, i) => pipas.setColorAt(i, new THREE.Color(q.pipa.cor)));
    g.add(pipas); g.add(linhas);
  }
  const M4 = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const SC = new THREE.Vector3(1, 1, 1); const UP = new THREE.Vector3(0, 1, 0);
  const mao = new THREE.Vector3(); const dir = new THREE.Vector3(); const E = new THREE.Euler();
  return (t) => {
    for (const q of lista) {
      let clip = q.clip; let speed = q.speed;
      if (q.tipo === 'anda') {
        // vai e volta: s em [0, L], parado 1,2 s em cada ponta
        const per = (q.L / q.v + 1.2) * 2; const f = (((t / per + q.fase0) % 1) + 1) % 1;
        const ida = per / 2; const tt = f * per;
        let s; let volta = false; let parado = false;
        if (tt < ida - 1.2) s = (tt / (ida - 1.2)) * q.L; else if (tt < ida) { s = q.L; parado = true; } else if (tt < per - 1.2) { s = q.L - ((tt - ida) / (ida - 1.2)) * q.L; volta = true; } else { s = 0; parado = true; volta = true; }
        let sg = q.segs[q.segs.length - 1];
        for (const x of q.segs) if (s <= x.L0 + x.l + 1e-6) { sg = x; break; }
        const u = sg.l > 0 ? Math.min(1, Math.max(0, (s - sg.L0) / sg.l)) : 0;
        const x = sg.a[0] + (sg.b[0] - sg.a[0]) * u; const y = sg.a[1] + (sg.b[1] - sg.a[1]) * u; const z = sg.a[2] + (sg.b[2] - sg.a[2]) * u;
        q.holder.position.set(x, y, z);
        let yaw = Math.atan2(sg.b[0] - sg.a[0], sg.b[2] - sg.a[2]); if (volta) yaw += Math.PI;
        q.holder.rotation.y = yaw;
        clip = parado ? 'idle' : sg.escada ? 'stairs' : 'walk';
        const mps = CLIPS[clip]?.metersPerSecond; const hgt = q.ch.cfgFavela?.height || 1;
        speed = parado || !mps ? 1 : q.v / (mps * hgt);
      }
      animate(q.ch, [[{ clip, start: -(q.fase || 0) - 30, speed, params: q.params }]], t);
    }
    if (pipas) {
      kids.forEach((q, i) => {
        const p = q.pipa; const hp = q.holder.position;
        const kx = hp.x + Math.sin(p.dir) * p.dist + Math.sin(t * 0.7 + p.fase) * 1.6; const kz = hp.z + Math.cos(p.dir) * p.dist + Math.cos(t * 0.5 + p.fase) * 1.0;
        const ky = hp.y + p.alt + Math.sin(t * 1.1 + p.fase * 2) * 0.9;
        E.set(0.35 + Math.sin(t * 1.7 + p.fase) * 0.12, p.dir + Math.PI, Math.sin(t * 1.3 + p.fase) * 0.35, 'YXZ');
        M4.compose(V.set(kx, ky, kz), Q.setFromEuler(E), SC.set(1, 1, 1)); pipas.setMatrixAt(i, M4);
        q.ch.root.updateMatrixWorld(true);
        const j = q.ch.joints?.handR; if (j) j.getWorldPosition(mao); else mao.set(hp.x, hp.y + 1.2, hp.z);
        dir.set(kx - mao.x, ky - 0.5 - mao.y, kz - mao.z); const L = dir.length();
        M4.compose(mao, Q.setFromUnitVectors(UP, dir.normalize()), SC.set(1, L, 1)); linhas.setMatrixAt(i, M4);
      });
      pipas.instanceMatrix.needsUpdate = true; linhas.instanceMatrix.needsUpdate = true;
    }
  };
}

// ---------------- ligação ----------------
MUNDOS_V4.favela = (g, ctx) => montarFavela(g, ctx);
// V7: "comunidade" vira a favela nova; V1–V6 continuam com a comunidade de antes (engine/mundos_v4.js)
const comunidadeAntiga = MUNDOS_V4.comunidade;
MUNDOS_V4.comunidade = (g, ctx) => (ctx.v7 ? montarFavela(g, ctx) : comunidadeAntiga(g, ctx));
V7_URBANO.comunidade = (g, ctx) => montarFavela(g, ctx);
