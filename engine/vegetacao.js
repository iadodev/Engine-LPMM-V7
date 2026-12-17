// Vegetação inteligente: espécies variadas montadas em geometria única e desenhadas por instâncias
// (uma árvore ou cem custam quase o mesmo). Tudo balança com o vento num shader (função pura do tempo).
//
//   plantar(grupo, ctx, { especies: ['carvalho', 'ipe_amarelo'], n: 40, area: [x0, z0, x1, z1] | { raio, centro }, evitar: [...], semente })
//   evitar: [{ x, z, r }] (círculos) ou [{ x0, z0, x1, z1 }] (retângulos)
// ctx.animar recebe a função que avança o vento; ctx.vento (0..1) controla a força.
// V6 (ctx.v6): rajadas pelo clima (definirVento), bosques e clareiras, variação por instância.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { semente } from './util.js';
import { compartilhar } from '../assets/characters/helpers.js';
import { registrarEspeciesV4, BIOMAS } from './especies_v4.js';
import { marcarVegetacao } from './vegetacao_v72.js'; // V7.2: a poda tira o que fica debaixo de veículos e casas
export { BIOMAS };

const TAU = Math.PI * 2;
const COR = new THREE.Color();

// ---------- peças ----------
function pintar(geo, cor) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  COR.set(cor);
  for (let i = 0; i < n; i++) arr.set([COR.r, COR.g, COR.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}
function cilindro(r0, r1, h, x, y, z, rx = 0, rz = 0, lados = 6) {
  const g = new THREE.CylinderGeometry(r1, r0, h, lados, 1);
  g.translate(0, h / 2, 0);
  g.rotateX(rx); g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}
function bolha(r, x, y, z, sx = 1, sy = 1, sz = 1, det = 1) {
  const g = new THREE.IcosahedronGeometry(r, det);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}
function cone(r, h, x, y, z, lados = 7) {
  const g = new THREE.ConeGeometry(r, h, lados, 1);
  g.translate(x, y + h / 2, z);
  return g;
}
const juntar = (lista) => mergeGeometries(lista.map((p) => pintar(p[0], p[1])), false);

// ---------- espécies (tamanho real, em metros) ----------
// cada uma devolve { tronco: [[geo, cor]...], copa: [[geo, cor]...], altura }
const ESPECIES = {
  carvalho(r) {
    const h = 2.4 + r() * 0.8;
    const tronco = [[cilindro(0.3, 0.2, h, 0, 0, 0), '#7a5230'], [cilindro(0.12, 0.07, 1.4, 0, h * 0.7, 0, 0, 0.8), '#7a5230'], [cilindro(0.12, 0.07, 1.3, 0, h * 0.75, 0, 0.3, -0.9), '#7a5230']];
    const copa = [];
    const verdes = ['#4f9a3f', '#5daa47', '#478c3a'];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + r(); const d = i === 0 ? 0 : 1.1 + r() * 0.5;
      copa.push([bolha(1.1 + r() * 0.5, Math.cos(a) * d, h + 0.9 + r() * 0.8 + (i === 0 ? 0.6 : 0), Math.sin(a) * d), verdes[i % 3]]);
    }
    return { tronco, copa, altura: h + 2.6 };
  },
  mangueira(r) {
    const h = 1.8 + r() * 0.5;
    const tronco = [[cilindro(0.32, 0.24, h, 0, 0, 0), '#5d4030']];
    const copa = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + r(); const d = i < 2 ? 0.3 : 1.4 + r() * 0.5;
      copa.push([bolha(1.2 + r() * 0.4, Math.cos(a) * d, h + 1.2 + r() * 1.1, Math.sin(a) * d, 1, 0.85, 1), i % 2 ? '#2f6f2e' : '#3b7f36']);
    }
    for (let i = 0; i < 8; i++) { const a = r() * TAU; copa.push([bolha(0.13, Math.cos(a) * 2.1, h + 0.9 + r() * 1.2, Math.sin(a) * 2.1, 1, 1.3, 1, 0), i % 2 ? '#f4a020' : '#e65100']); }
    return { tronco, copa, altura: h + 3 };
  },
  ipe_amarelo(r) { return ESPECIES._ipe(r, ['#ffd23f', '#ffc107', '#ffe066']); },
  ipe_roxo(r) { return ESPECIES._ipe(r, ['#c86dd7', '#b05cc4', '#e091e8']); },
  ipe_rosa(r) { return ESPECIES._ipe(r, ['#f48fb1', '#f06292', '#f8bbd0']); },
  _ipe(r, cores) {
    const h = 3 + r() * 0.8;
    const tronco = [[cilindro(0.2, 0.13, h, 0, 0, 0, 0.05, 0.08), '#6b4f3a'], [cilindro(0.09, 0.05, 1.6, 0, h * 0.8, 0, 0, 0.9), '#6b4f3a'], [cilindro(0.09, 0.05, 1.5, 0, h * 0.85, 0, 0, -0.85), '#6b4f3a']];
    const copa = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + r(); const d = 0.4 + r() * 1.6;
      copa.push([bolha(0.7 + r() * 0.35, Math.cos(a) * d, h + 0.6 + r() * 0.9, Math.sin(a) * d, 1.2, 0.7, 1.2), cores[i % 3]]);
    }
    return { tronco, copa, altura: h + 2 };
  },
  pinheiro(r) {
    const h = 1.2 + r() * 0.4;
    const tronco = [[cilindro(0.22, 0.14, h + 1, 0, 0, 0), '#6b4a2e']];
    const copa = [];
    const n = 4 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) copa.push([cone(1.7 - i * 0.3, 1.9, 0, h + i * 1.05, 0), i % 2 ? '#2f7d46' : '#2a6f3f']);
    return { tronco, copa, altura: h + n * 1.05 + 1 };
  },
  araucaria(r) {
    const h = 7 + r() * 2;
    const tronco = [[cilindro(0.26, 0.16, h, 0, 0, 0, 0, 0, 7), '#5b4636']];
    const copa = [];
    for (let i = 0; i < 9; i++) {
      const th = (i / 9) * TAU + (i % 3) * 0.2; const d = 1.2 + (i % 2) * 0.6; const y = h - 0.4 - (i % 3) * 0.5; const inc = 1.25;
      const galho = cilindro(0.08, 0.05, d, 0, y, 0, 0, inc); galho.rotateY(th);
      const ga = new THREE.CylinderGeometry(0.75, 0.9, 0.5, 7); ga.translate(-Math.sin(inc) * d, y + Math.cos(inc) * d + 0.15, 0); ga.rotateY(th);
      tronco.push([galho, '#5b4636']);
      copa.push([ga, i % 2 ? '#2e6b3a' : '#3a7d45']);
    }
    copa.push([new THREE.CylinderGeometry(0.9, 1.1, 0.5, 7).translate(0, h + 0.6, 0), '#356f3e']);
    return { tronco, copa, altura: h + 1 };
  },
  palmeira(r) {
    const h = 5 + r() * 1.5; const tronco = []; const copa = [];
    let x = 0; let y = 0; const curva = 0.35 + r() * 0.3;
    for (let i = 0; i < 6; i++) { const seg = h / 6; const g = cilindro(0.19 - i * 0.012, 0.17 - i * 0.012, seg, x, y, 0, 0, -0.06 * curva * i); tronco.push([g, i % 2 ? '#9c7a52' : '#8a6a46']); x += Math.sin(0.06 * curva * i) * seg; y += seg * 0.99; }
    for (let i = 0; i < 8; i++) {
      const g = new THREE.ConeGeometry(0.34, 2.8, 4, 1); g.scale(1, 1, 0.18); g.translate(0, 1.4, 0); g.rotateX(1.95 + r() * 0.3); g.rotateY((i / 8) * TAU); g.translate(x, y, 0);
      copa.push([g, i % 2 ? '#3f9a40' : '#58b04a']);
    }
    for (let i = 0; i < 3; i++) copa.push([bolha(0.16, x + Math.cos(i * 2.1) * 0.25, y - 0.25, Math.sin(i * 2.1) * 0.25, 1, 1, 1, 0), '#7a5a2a']);
    return { tronco, copa, altura: y + 1.5 };
  },
  eucalipto(r) {
    const h = 6 + r() * 2;
    const tronco = [[cilindro(0.2, 0.1, h, 0, 0, 0, 0.03, -0.04), '#d8cdb8'], [cilindro(0.06, 0.04, 2, 0, h * 0.6, 0, 0, 0.7), '#cfc3ab']];
    const copa = [];
    for (let i = 0; i < 6; i++) { const a = r() * TAU; const d = 0.3 + r() * 0.9; copa.push([bolha(0.7 + r() * 0.3, Math.cos(a) * d, h * 0.65 + i * 0.55, Math.sin(a) * d, 0.9, 1.5, 0.9), i % 2 ? '#7fa58a' : '#6c9878']); }
    return { tronco, copa, altura: h + 1.5 };
  },
  salgueiro(r) {
    const h = 2.6 + r() * 0.5;
    const tronco = [[cilindro(0.3, 0.2, h, 0, 0, 0, 0.08, 0), '#6d5a45']];
    const copa = [[bolha(1.9, 0, h + 1.2, 0, 1.1, 0.7, 1.1), '#8bbf5a']];
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; const g = cone(0.45, 2.6, 0, 0, 0, 5); g.rotateX(Math.PI); g.translate(Math.cos(a) * 1.9, h + 2.2, Math.sin(a) * 1.9); copa.push([g, i % 2 ? '#9ccc65' : '#7cb342']); }
    return { tronco, copa, altura: h + 2.4 };
  },
  bambu(r) {
    const tronco = []; const copa = [];
    for (let i = 0; i < 9; i++) {
      const a = r() * TAU; const d = r() * 0.5; const h = 4 + r() * 2.5;
      const inc = (r() - 0.5) * 0.15;
      tronco.push([cilindro(0.06, 0.05, h, Math.cos(a) * d, 0, Math.sin(a) * d, inc, inc, 5), i % 2 ? '#8bc34a' : '#7cb342']);
      for (let k = 0; k < 3; k++) { const g = new THREE.ConeGeometry(0.12, 0.9, 3); g.scale(1, 1, 0.3); g.rotateZ(1.2 + k * 0.4); g.rotateY(r() * TAU); g.translate(Math.cos(a) * d, h * (0.6 + k * 0.15), Math.sin(a) * d); copa.push([g, '#689f38']); }
    }
    return { tronco, copa, altura: 6.5 };
  },
  arbusto(r) {
    const copa = [];
    for (let i = 0; i < 5; i++) { const a = r() * TAU; const d = i ? 0.35 + r() * 0.2 : 0; copa.push([bolha(0.45 + r() * 0.2, Math.cos(a) * d, 0.4 + r() * 0.2, Math.sin(a) * d), i % 2 ? '#4e9a3c' : '#5aaa45']); }
    return { tronco: [], copa, altura: 1 };
  },
  arbusto_florido(r) {
    const b = ESPECIES.arbusto(r);
    const cores = ['#f06292', '#ffffff', '#ffd54f', '#ba68c8'][Math.floor(r() * 4)];
    for (let i = 0; i < 12; i++) { const a = r() * TAU; const e = r() * 1.2; b.copa.push([bolha(0.08, Math.cos(a) * 0.55 * Math.cos(e), 0.5 + Math.sin(e) * 0.45, Math.sin(a) * 0.55 * Math.cos(e), 1, 1, 1, 0), cores]); }
    return b;
  },
  samambaia(r) {
    const copa = [];
    for (let i = 0; i < 9; i++) { const g = new THREE.ConeGeometry(0.16, 1.1, 3); g.scale(1, 1, 0.25); g.translate(0, 0.55, 0); g.rotateX(0.9 + r() * 0.4); g.rotateY((i / 9) * TAU); copa.push([g, i % 2 ? '#3d8b37' : '#4caf50']); }
    return { tronco: [], copa, altura: 0.8 };
  },
  cacto(r) {
    const h = 2.4 + r() * 1.2;
    const copa = [[cilindro(0.26, 0.24, h, 0, 0, 0, 0, 0, 8), '#4f8f3a'], [bolha(0.24, 0, h, 0, 1, 0.6, 1), '#4f8f3a']];
    for (const s of [-1, 1]) { const y = h * (0.35 + r() * 0.2); copa.push([cilindro(0.15, 0.15, 0.45, s * 0.2, y, 0, 0, -s * 1.57, 7), '#4a8636'], [cilindro(0.15, 0.14, 0.8, s * 0.62, y - 0.05, 0, 0, 0, 7), '#4a8636'], [bolha(0.14, s * 0.62, y + 0.75, 0, 1, 0.6, 1), '#4a8636']); }
    return { tronco: [], copa, altura: h };
  },
  cacto_redondo(r) {
    const copa = [[bolha(0.4, 0, 0.35, 0, 1, 0.9, 1), '#5a9a45']];
    for (let i = 0; i < 4; i++) copa.push([bolha(0.06, Math.cos(i * 1.6) * 0.15, 0.7, Math.sin(i * 1.6) * 0.15, 1, 1, 1, 0), '#f06292']);
    return { tronco: [], copa, altura: 0.8 };
  },
  flores(r) {
    const copa = []; const tronco = [];
    const cor = ['#e53935', '#fdd835', '#ffffff', '#8e24aa', '#fb8c00', '#ec407a'][Math.floor(r() * 6)];
    for (let i = 0; i < 6; i++) {
      const a = r() * TAU; const d = r() * 0.35; const h = 0.3 + r() * 0.25;
      tronco.push([cilindro(0.012, 0.01, h, Math.cos(a) * d, 0, Math.sin(a) * d, 0, 0, 3), '#558b2f']);
      copa.push([bolha(0.07, Math.cos(a) * d, h, Math.sin(a) * d, 1, 0.5, 1, 0), cor], [bolha(0.03, Math.cos(a) * d, h + 0.03, Math.sin(a) * d, 1, 1, 1, 0), '#fff176']);
    }
    return { tronco, copa, altura: 0.6 };
  },
  capim(r) {
    const copa = [];
    for (let i = 0; i < 7; i++) { const g = cone(0.05, 0.6 + r() * 0.5, 0, 0, 0, 3); g.rotateZ((r() - 0.5) * 0.5); g.rotateX((r() - 0.5) * 0.5); g.translate((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3); copa.push([g, i % 2 ? '#9ccc65' : '#7cb342']); }
    return { tronco: [], copa, altura: 0.9 };
  },
  cogumelos(r) {
    const tronco = []; const copa = [];
    for (let i = 0; i < 3; i++) { const x = (r() - 0.5) * 0.4; const z = (r() - 0.5) * 0.4; const h = 0.1 + r() * 0.12; tronco.push([cilindro(0.03, 0.025, h, x, 0, z, 0, 0, 5), '#f5f0e6']); const c = new THREE.SphereGeometry(0.08, 7, 4, 0, TAU, 0, Math.PI / 2); c.translate(x, h, z); copa.push([c, i % 2 ? '#e53935' : '#c0703a']); }
    return { tronco, copa, altura: 0.25 };
  },
  tronco_caido(r) {
    const g = cilindro(0.25, 0.22, 2.4 + r(), 0, 0, 0, 0, Math.PI / 2, 7); g.translate(1.2, 0.22, 0);
    return { tronco: [[g, '#6d4c33']], copa: [[bolha(0.2, -0.1, 0.25, 0, 1, 1, 1, 0), '#8bc34a']], altura: 0.5 };
  },
  pedra(r) {
    return { tronco: [], copa: [[bolha(0.4 + r() * 0.4, 0, 0.15, 0, 1.3, 0.7, 1, 0), r() < 0.5 ? '#9e9e9e' : '#8d8d8d']], altura: 0.5 };
  },
};
export const ESPECIES_NOMES_V3 = Object.keys(ESPECIES).filter((k) => !k.startsWith('_'));
// V4: espécies novas (as antigas não mudam)
registrarEspeciesV4(ESPECIES, { cilindro, bolha, cone });
export const ESPECIES_NOMES = Object.keys(ESPECIES).filter((k) => !k.startsWith('_'));
export const ESPECIES_V4 = ESPECIES_NOMES.filter((k) => !ESPECIES_NOMES_V3.includes(k));
export const GRUPOS = {
  arvores: ['carvalho', 'mangueira', 'ipe_amarelo', 'ipe_roxo', 'ipe_rosa', 'pinheiro', 'araucaria', 'eucalipto', 'salgueiro', 'palmeira'],
  urbanas: ['ipe_amarelo', 'ipe_roxo', 'carvalho', 'mangueira', 'ipe_rosa'],
  floresta: ['carvalho', 'mangueira', 'eucalipto', 'pinheiro', 'araucaria', 'salgueiro', 'ipe_amarelo', 'bambu'],
  rural: ['carvalho', 'mangueira', 'ipe_amarelo', 'eucalipto', 'salgueiro', 'araucaria'],
  tropical: ['palmeira', 'mangueira', 'bambu', 'ipe_rosa'],
  chao: ['arbusto', 'arbusto_florido', 'samambaia', 'flores', 'capim', 'cogumelos', 'pedra'],
  deserto: ['cacto', 'cacto_redondo', 'pedra', 'capim'],
};

// cada espécie tem 3 variações de forma (geometria) para não repetir; cada instância ainda varia escala, giro e cor
const cacheGeo = new Map();
export function geometriasEspecie(nome, variacao = 0) { return geometrias(ESPECIES[nome] ? nome : 'carvalho', Math.max(0, Math.min(2, Math.round(variacao)))); }
function geometrias(nome, variacao) {
  const chave = `${nome}:${variacao}`;
  if (!cacheGeo.has(chave)) {
    const r = semente(97 + variacao * 31 + nome.length * 7);
    const e = ESPECIES[nome](r);
    cacheGeo.set(chave, { tronco: e.tronco.length ? compartilhar(juntar(e.tronco)) : null, copa: e.copa.length ? compartilhar(juntar(e.copa)) : null, frutos: e.frutos?.length ? compartilhar(juntar(e.frutos)) : null, altura: e.altura });
  }
  return cacheGeo.get(chave);
}

// material com vento: dobra mais em cima (altura²), fase pela posição da instância
const uniformesVento = { uTempo: { value: 0 }, uVento: { value: 0.35 } };
function materialVento(rugosidade = 0.95, rigido = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rugosidade, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTempo = uniformesVento.uTempo;
    sh.uniforms.uVento = uniformesVento.uVento;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTempo; uniform float uVento;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 base = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
      #else
        vec3 base = vec3(0.0);
      #endif
      float hh = max(position.y, 0.0);
      float fase = base.x * 0.31 + base.z * 0.23;
      float k = uVento * ${rigido ? '0.004' : '0.012'} * hh * hh;
      transformed.x += (sin(uTempo * 1.7 + fase) + 0.4 * sin(uTempo * 3.9 + fase * 2.0)) * k;
      transformed.z += cos(uTempo * 1.3 + fase) * k * 0.6;`);
  };
  m.customProgramCacheKey = () => `vento${rigido}`;
  return compartilhar(m);
}
let matTronco = null; let matCopa = null;

// ---------- V6: vento com rajadas ----------
// Frentes de rajada (onda longa no espaço) atravessam o campo na direção do vento e cada planta ainda balança
// fora de fase pela posição. Só senos/cossenos da posição de MUNDO da planta e de t, vezes altura² do vértice:
// sem textura nem ruído, para o Rust (WGSL) repetir igual. Devolve o deslocamento em metros no MUNDO,
// somado depois da matriz da instância. ventoV6() abaixo é o espelho em JS (testes e exportador).
const GLSL_VENTO_V6 = `
uniform float uTempo;      // t do vídeo (s)
uniform float uVentoForca; // força pelo clima (FORCA_VENTO_V6)
uniform vec2 uVentoDir;    // direção unitária (x, z) para onde o vento sopra
uniform float uRajadaVel;  // velocidade das frentes de rajada (m/s)
uniform float uRajadaComp; // distância entre duas frentes (m)
uniform float uRigidez;    // por material: tronco 0.004, copa 0.012
vec3 ventoV6(vec3 base, float hh) {
  vec2 lado = vec2(-uVentoDir.y, uVentoDir.x);
  float s = dot(base.xz, uVentoDir);
  float l = dot(base.xz, lado);
  float onda = 0.5 + 0.5 * sin(6.2831853 * (s - uRajadaVel * uTempo) / uRajadaComp + 1.2 * sin(0.05 * l));
  float rajada = onda * onda;
  float fase = 0.31 * base.x + 0.23 * base.z;
  float balanco = sin(1.8 * uTempo + fase) + 0.4 * sin(4.1 * uTempo + 2.0 * fase);
  float k = uVentoForca * uRigidez * hh * hh;
  vec2 d = uVentoDir * (k * (0.3 + rajada + 0.4 * balanco)) + lado * (k * 0.3 * cos(1.3 * uTempo + fase));
  return vec3(d.x, 0.0, d.y);
}`;
// calmo → tempestade; "nublado" é o horário nublado com clima limpo
export const FORCA_VENTO_V6 = { limpo: 0.3, neblina: 0.2, neve: 0.45, nublado: 0.55, chuva: 0.8, vento: 1.1, tempestade: 1.4 };
export const uniformesVentoV6 = {
  uTempo: uniformesVento.uTempo, // o mesmo relógio do vento antigo
  uVentoForca: { value: FORCA_VENTO_V6.limpo },
  uVentoDir: { value: new THREE.Vector2(Math.cos(0.35), Math.sin(0.35)) },
  uRajadaVel: { value: 7 }, // fixa: mudar a velocidade no meio do vídeo faria as frentes saltarem
  uRajadaComp: { value: 34 },
};
export const RIGIDEZ_V6 = { tronco: 0.004, copa: 0.012 };
// espelho exato do GLSL: [dx, dz] em metros para a planta em (bx, bz), vértice na altura hh, no tempo t
export function ventoV6(bx, bz, hh, t, rigidez = RIGIDEZ_V6.copa, u = uniformesVentoV6) {
  const dx = u.uVentoDir.value.x; const dz = u.uVentoDir.value.y;
  const s = bx * dx + bz * dz; const l = -bx * dz + bz * dx;
  const onda = 0.5 + 0.5 * Math.sin((6.2831853 * (s - u.uRajadaVel.value * t)) / u.uRajadaComp.value + 1.2 * Math.sin(0.05 * l));
  const rajada = onda * onda;
  const fase = 0.31 * bx + 0.23 * bz;
  const balanco = Math.sin(1.8 * t + fase) + 0.4 * Math.sin(4.1 * t + 2.0 * fase);
  const k = u.uVentoForca.value * rigidez * hh * hh;
  const a = k * (0.3 + rajada + 0.4 * balanco); const b = k * 0.3 * Math.cos(1.3 * t + fase);
  return [dx * a - dz * b, dz * a + dx * b];
}
function materialVentoV6(rugosidade, rigido) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rugosidade, flatShading: true });
  const uRigidez = { value: rigido ? RIGIDEZ_V6.tronco : RIGIDEZ_V6.copa };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniformesVentoV6, { uRigidez });
    // deslocamento do mundo levado ao espaço da instância: M⁻¹·d = Mᵀ·d / escala² (instância = giro em y + escala)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${GLSL_VENTO_V6}`).replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        mat3 mi = mat3(instanceMatrix);
        transformed += transpose(mi) * ventoV6((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, max(position.y, 0.0)) / dot(mi[0], mi[0]);
      #else
        transformed += ventoV6(modelMatrix[3].xyz, max(position.y, 0.0));
      #endif`);
  };
  m.customProgramCacheKey = () => `ventoV6${rigido}`;
  m.userData.vento = { formula: 'v6', uRigidez: uRigidez.value }; // para o exportador/Rust
  return compartilhar(m);
}
let matTroncoV6 = null; let matCopaV6 = null;

// ---------- V6: bosques e clareiras ----------
// densidade 0..1 por soma de 3 senos planos (direção e fase pela semente): manchas de ~20–45 m
export function densidadeBosque(x, z, s = 1) {
  let v = 0;
  for (let i = 0; i < 3; i++) {
    const a = s * 2.39996 + i * 2.1; const f = [0.16, 0.11, 0.07][i];
    v += Math.sin(f * (x * Math.cos(a) + z * Math.sin(a)) + s * 1.7 + i * 1.3);
  }
  const u = Math.max(0, Math.min(1, (v / 3 + 0.15) / 0.5));
  return u * u * (3 - 2 * u);
}
// chance de aceitar um ponto: árvores quase somem na clareira; rasteira (foco dado) fica mais rala longe do foco
function chanceV6(x, z, s, foco) {
  const d = densidadeBosque(x, z, s);
  if (!foco) return 0.06 + 0.94 * d;
  const u = Math.max(0, Math.min(1, (Math.hypot(x - foco[0], z - foco[1]) - 12) / 33));
  return (0.35 + 0.65 * d) * (1 - 0.75 * u * u * (3 - 2 * u));
}

// espalha pontos numa área evitando zonas (círculos/retângulos) e mantendo distância mínima
// aceita(x, z) opcional: filtro extra (V6, bosques); sem ele o sorteio é o mesmo de sempre
export function espalhar(rnd, n, area, { evitar = [], distMin = 1.5, tentativas = 30, aceita = null } = {}) {
  const pts = [];
  const dentroEvitar = (x, z) => evitar.some((e) => (e.r !== undefined ? (x - e.x) ** 2 + (z - e.z) ** 2 < e.r * e.r : x > e.x0 && x < e.x1 && z > e.z0 && z < e.z1));
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < tentativas; k++) {
      let x; let z;
      if (Array.isArray(area)) { x = area[0] + rnd() * (area[2] - area[0]); z = area[1] + rnd() * (area[3] - area[1]); }
      else { const a = rnd() * TAU; const rr = (area.raioMin ?? 0) + Math.sqrt(rnd()) * (area.raio - (area.raioMin ?? 0)); x = (area.centro?.[0] ?? 0) + Math.cos(a) * rr; z = (area.centro?.[1] ?? 0) + Math.sin(a) * rr; }
      if (aceita && !aceita(x, z)) continue;
      if (dentroEvitar(x, z)) continue;
      if (pts.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < distMin * distMin)) continue;
      pts.push([x, z]);
      break;
    }
  }
  return pts;
}

// planta instâncias. pontos opcionais ([[x,z] | [x,z,escala,giro]]); sem pontos, espalha n na área.
// V6 (ctx.v6): sem pontos, espalha em bosques e clareiras; rasteira mais densa perto do foco [x, z]
// (onde a câmera olha); cada instância varia escala, matiz e giro; vento com rajadas.
export function plantar(g, ctx, { especies = GRUPOS.arvores, n = 20, area = [-30, -30, 30, 30], evitar = [], semente: s = 1, pontos = null, escala = [0.8, 1.25], distMin = 2.2, sombra = true, foco = [0, 0] }) {
  matTronco ||= materialVento(1, true);
  matCopa ||= materialVento(0.9);
  const v6 = !!ctx.v6;
  if (v6) { matTroncoV6 ||= materialVentoV6(1, true); matCopaV6 ||= materialVentoV6(0.9, false); }
  const rnd = semente(s);
  const rasteira = v6 && especies.every((e) => geometriasEspecie(e).altura < 1.5);
  let pts = pontos || espalhar(rnd, n, area, { evitar, distMin, ...(v6 ? { tentativas: 60, aceita: (x, z) => rnd() < chanceV6(x, z, s, rasteira ? foco : null) } : {}) });
  // V6, perfil leve (ctx.vegetacao < 1, ex.: econômico 0,55): o que fica a mais de 30 m do foco rareia na mesma proporção
  const veg = ctx.vegetacao ?? 1;
  if (v6 && !pontos && veg < 1) pts = pts.filter(([x, z]) => Math.hypot(x - foco[0], z - foco[1]) < 30 || rnd() < veg);
  const porTipo = new Map();
  pts.forEach((p, i) => {
    const nome = especies[Math.floor(rnd() * especies.length)];
    const v = Math.floor(rnd() * 3);
    const chave = `${nome}:${v}`;
    if (!porTipo.has(chave)) porTipo.set(chave, { nome, v, itens: [] });
    const it = { x: p[0], z: p[1], k: p[2] ?? escala[0] + rnd() * (escala[1] - escala[0]), giro: p[3] ?? rnd() * TAU, tom: 0.85 + rnd() * 0.3 };
    // V6: maiores no miolo do bosque, menores na borda; matiz −1..1 (mais amarelado ↔ mais azulado)
    if (v6) { it.matiz = rnd() * 2 - 1; if (!pontos) it.k *= 0.8 + 0.4 * densidadeBosque(p[0], p[1], s); }
    porTipo.get(chave).itens.push(it);
  });
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const pos = new THREE.Vector3(); const esc = new THREE.Vector3(); const c = new THREE.Color();
  const malhas = [];
  const [mT, mC] = v6 ? [matTroncoV6, matCopaV6] : [matTronco, matCopa];
  for (const { nome, v, itens } of porTipo.values()) {
    const geo = geometrias(nome, v);
    for (const [parte, mat] of [['tronco', mT], ['copa', mC], ['frutos', mC]]) {
      if (!geo[parte]) continue;
      const im = new THREE.InstancedMesh(geo[parte], mat, itens.length);
      itens.forEach((it, i) => {
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, it.giro);
        m.compose(pos.set(it.x, 0, it.z), q, esc.set(it.k, it.k * (0.92 + (it.tom - 0.85) * 0.5), it.k));
        im.setMatrixAt(i, m);
        im.setColorAt(i, v6 ? c.setRGB(it.tom * (1 + 0.1 * it.matiz), it.tom * (1 + 0.03 * it.matiz), it.tom * (1 - 0.1 * it.matiz)) : c.setScalar(it.tom));
      });
      im.castShadow = sombra && geo.altura > 1.2;
      im.receiveShadow = true;
      im.userData.mantemSombra = true;
      im.computeBoundingSphere();
      marcarVegetacao(im);
      g.add(im);
      malhas.push(im);
    }
  }
  if (!ctx.ventoRegistrado) {
    ctx.ventoRegistrado = true;
    ctx.animar.push((t) => { uniformesVento.uTempo.value = t; });
  }
  return { malhas, pontos: pts };
}

// força do vento global (o player liga em clima "vento"/"tempestade")
// V6: amb = { clima, horario } da cena dá a força das rajadas (FORCA_VENTO_V6); sem amb, só forte/fraco
export function definirVento(forte, amb = null) {
  uniformesVento.uVento.value = forte ? 1.2 : 0.35;
  const chave = amb && (amb.clima === 'limpo' && amb.horario === 'nublado' ? 'nublado' : amb.clima);
  uniformesVentoV6.uVentoForca.value = FORCA_VENTO_V6[chave] ?? (forte ? FORCA_VENTO_V6.vento : FORCA_VENTO_V6.limpo);
}

// V4: vegetação por BIOMA, em bosques (grupos) e não em grade — fica natural e deixa clareiras.
//   vegetar(g, ctx, { bioma: 'tropical', area, evitar, densidade: 0..2, semente, arvores: n, chao: n, foco: [x, z] (V6) })
export function vegetar(g, ctx, { bioma = 'temperado', area = [-40, -40, 40, 40], evitar = [], densidade = 1, semente: s = 7, arvores = 30, chao = 60, escala = [0.8, 1.3], foco = [0, 0] } = {}) {
  const B = BIOMAS[bioma] || BIOMAS.temperado;
  const rnd = semente(s);
  const nA = Math.round(arvores * densidade); const nC = Math.round(chao * densidade);
  // centros de bosque; as árvores nascem perto deles (distribuição em manchas)
  const centros = espalhar(rnd, Math.max(2, Math.round(nA / 6)), area, { evitar, distMin: 6 });
  const dentro = (x, z) => x > area[0] && x < area[2] && z > area[1] && z < area[3];
  const evita = (x, z) => evitar.some((e) => (e.r !== undefined ? (x - e.x) ** 2 + (z - e.z) ** 2 < e.r * e.r : x > e.x0 && x < e.x1 && z > e.z0 && z < e.z1));
  const ptsA = [];
  for (let i = 0; i < nA * 3 && ptsA.length < nA; i++) {
    const c = centros[i % centros.length]; if (!c) break;
    const a = rnd() * Math.PI * 2; const d = Math.sqrt(rnd()) * 7;
    const x = c[0] + Math.cos(a) * d; const z = c[1] + Math.sin(a) * d;
    if (!dentro(x, z) || evita(x, z) || ptsA.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < 6.5)) continue;
    ptsA.push([x, z, escala[0] + rnd() * (escala[1] - escala[0]), rnd() * Math.PI * 2]);
  }
  const r1 = ptsA.length ? plantar(g, ctx, { especies: B.arvores, pontos: ptsA, semente: s + 1 }) : { malhas: [] };
  const r2 = nC ? plantar(g, ctx, { especies: B.chao, n: nC, area, evitar, semente: s + 2, distMin: 1.2, escala: [0.7, 1.3], sombra: false, foco }) : { malhas: [] };
  return { malhas: [...r1.malhas, ...r2.malhas], arvores: ptsA.length };
}
