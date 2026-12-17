// V4 — cidade e urbanismo: casas de vários estilos, prédios, pontes, viaduto, passarela, calçada, ciclovia,
// mobiliário urbano e sinalização; e peças de construção (tijolo, bloco, viga, pilar, telha, janela…).
// Metros, frente para +Z, base em y = 0. "semente"/"cor" variam fachadas para nenhuma rua ficar repetida.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { register, PAL, bx, cyl, ball, mesh, rbox, cylinder, sphere, win, winLite, door, facade, gableRoof, hipRoof, tris, rng, versaoDoCenario } from './kit.js';
import { compartilhar } from '../characters/helpers.js';
import { marcarVidro, vidroV6, tomCeuV6 } from './buildings.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const TAU = Math.PI * 2;
const ultimo = (g) => g.children[g.children.length - 1]; // winLite põe a moldura e depois o vidro
const CORES_CASA = ['#f4e3c1', '#cfe3f0', '#f6c9b5', '#d8ecc8', '#f2d6e6', '#fff1a8', '#e0d4f2', '#f0f0e8'];
const pegaCor = (p, lista) => p.cor || lista[Math.floor(rng(p.semente || 1)() * lista.length)];

// ================= CASAS =================
register('casa_praia', {
  category: 'casas', label: 'Casa de praia', description: 'Casa de praia de madeira sobre palafitas, com varanda e rede.',
  params: { cor: ['#4fc3f7', 'cor das paredes'], semente: [1, 'variação'] },
  make(g, p) {
    for (const x of [-3, 0, 3]) for (const z of [-2, 2]) cyl(g, PAL.woodDark, 0.12, 0.12, 1.2, x, 0, z, 6);
    bx(g, PAL.wood, 7, 0.2, 6, 0, 1.2, 0.5, 0.03);
    bx(g, p.cor, 5.6, 2.6, 4, 0, 1.4, -0.5, 0.04);
    const f = facade(g, 'front', 5.6, 4); f.position.y = 1.4; f.position.z = 1.5;
    door(f, 0.9, 2.0, 0); win(f, 1.1, 0.9, -1.8, 1.7, { shutter: '#ffffff' }); win(f, 1.1, 0.9, 1.8, 1.7, { shutter: '#ffffff' });
    gableRoof(g, { roof: '#e0c068', wall: p.cor, l: 6.4, s: 4.6, h: 1.6, y: 4.0, over: 0.5 });
    for (let x = -3.4; x <= 3.41; x += 0.68) bx(g, '#fafafa', 0.06, 0.8, 0.06, x, 1.4, 3.4, 0.01);
    bx(g, '#fafafa', 7, 0.06, 0.08, 0, 2.2, 3.4, 0.01);
    for (let i = 0; i < 4; i++) bx(g, PAL.wood, 1, 0.08, 0.3, 0, i * 0.3, 4.0 + i * 0.32, 0.01);
    mesh(new THREE.TorusGeometry(0.8, 0.12, 4, 10, Math.PI), '#e57373', { pos: [2.2, 2.6, 2.6], rot: [0, 0, Math.PI], scale: [1, 0.6, 1], parent: g });
  },
});
register('chale', {
  category: 'casas', label: 'Chalé', description: 'Chalé de montanha em "A" com chaminé (frio, serra, inverno).',
  params: { cor: ['#8d6e63', 'cor da madeira'], neve: [false, 'neve no telhado'] },
  variants: { neve: { neve: true } },
  make(g, p) {
    const l = 6; const s = 6; const h = 5.2;
    bx(g, '#9e9e9e', l + 0.4, 0.4, s + 0.4, 0, 0, 0, 0.05);
    bx(g, p.cor, l, 1.2, s, 0, 0.4, 0, 0.04);
    gableRoof(g, { roof: p.neve ? '#f4f8fc' : '#5d4037', wall: p.cor, l: l + 0.2, s, h, y: 1.6, over: 0.6, t: 0.2 });
    const f = facade(g, 'front', l, s); f.position.y = 0.4;
    door(f, 1, 2.0, 0, '#5d4037');
    marcarVidro(tris(f, '#bfe6ff', [[[-1.6, 1.4, 0.06], [1.6, 1.4, 0.06], [0, 4.2, 0.06]]]));
    bx(g, '#6d4c41', 0.6, 2.2, 0.6, 1.6, 4.2, -1, 0.04);
  },
});
register('casa_geminada', {
  category: 'casas', label: 'Casas geminadas', description: 'Fileira de 3 casas geminadas coloridas (bairro residencial).',
  params: { semente: [3, 'variação de cores'], n: [3, 'quantas casas (2–5)'] },
  make(g, p) {
    const r = rng(p.semente); const n = Math.max(2, Math.min(5, p.n)); const w = 4.4;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * w; const cor = CORES_CASA[Math.floor(r() * CORES_CASA.length)]; const h = 5.6 + (i % 2) * 0.4;
      bx(g, cor, w - 0.05, h, 6, x, 0, 0, 0.04);
      const f = facade(g, 'front', w, 6); f.position.x = x;
      door(f, 0.9, 2.1, -1, ['#5d4037', '#1565c0', '#2e7d32', '#c62828'][i % 4]);
      win(f, 1, 1, 1, 1.6, { shutter: '#ffffff' }); win(f, 1, 1, -0.9, 4.2); win(f, 1, 1, 1, 4.2);
      bx(g, '#9e9e9e', w - 0.05, 0.2, 6.2, x, h, 0, 0.03);
      bx(g, '#757575', 0.7, 0.9, 0.7, x + 1, h + 0.2, -1.5, 0.04);
    }
  },
});
register('casa_madeira', {
  category: 'casas', label: 'Casa de madeira', description: 'Casa simples de tábuas com varandinha (campo, sítio, cidade pequena).',
  params: { cor: ['#c49a5a', 'cor da madeira'], telhado: ['#8d3b2c', 'cor do telhado'] },
  variants: { azul: { cor: '#90caf9' }, verde: { cor: '#a5d6a7' } },
  make(g, p) {
    bx(g, p.cor, 6, 2.8, 5, 0, 0.3, 0, 0.03);
    for (let y = 0.6; y < 3; y += 0.35) bx(g, '#8d6e63', 6.04, 0.03, 5.04, 0, 0.3 + y, 0, 0.005);
    for (const x of [-2, 2]) for (const z of [-2, 2]) cyl(g, '#6d4c41', 0.1, 0.1, 0.3, x, 0, z, 6);
    const f = facade(g, 'front', 6, 5); f.position.y = 0.3;
    door(f, 0.9, 2.0, 0.8, '#5d4037'); win(f, 1, 0.9, -1.5, 1.6, { shutter: '#2e7d32' });
    gableRoof(g, { roof: p.telhado, wall: p.cor, l: 6.4, s: 5, h: 1.8, y: 3.1, over: 0.5 });
    bx(g, PAL.wood, 6, 0.12, 1.6, 0, 0.3, 3.3, 0.02);
    for (const x of [-2.8, 2.8]) cyl(g, '#6d4c41', 0.07, 0.07, 2.6, x, 0.4, 4, 6);
  },
});
register('casa_comunidade', {
  category: 'casas', label: 'Casas da comunidade', description: 'Casas de tijolo e reboco colorido empilhadas, com laje, caixa d\'água e varal (favela/comunidade).',
  params: { semente: [5, 'variação'], andares: [3, 'andares (2–4)'] },
  make(g, p) {
    const r = rng(p.semente); const cores = ['#ffcc80', '#90caf9', '#f48fb1', '#a5d6a7', '#fff59d', '#ce93d8', '#b8573b', '#b8573b'];
    let y = 0; const nA = Math.max(2, Math.min(4, p.andares));
    for (let a = 0; a < nA; a++) {
      const n = 3 - (a === nA - 1 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const w = 3.2 + r() * 1.2; const x = (i - (n - 1) / 2) * 3.9 + (r() - 0.5) * 0.6 + a * 0.3; const cor = cores[Math.floor(r() * cores.length)]; const h = 2.7;
        bx(g, cor, w, h, 3.6, x, y, -a * 0.3, 0.03);
        const f = facade(g, 'front', w, 3.6); f.position.set(x, y, 1.8 - a * 0.3);
        if (cor === '#b8573b') for (let k = 0; k < 6; k++) bx(f, '#a14a30', w, 0.03, 0.02, 0, 0.3 + k * 0.4, 0.01, 0.005);
        winLite(f, 0.8, 0.8, -w * 0.25, 1.7, '#fafafa', '#90caf9'); marcarVidro(ultimo(f));
        if (a === 0 && i === 1) door(f, 0.8, 2.0, w * 0.2, '#1565c0'); else winLite(f, 0.6, 0.9, w * 0.25, 1.5, '#fafafa', '#64b5f6');
        if (a === nA - 1 || i === n - 1) { cyl(g, '#1e88e5', 0.45, 0.45, 0.8, x + w * 0.25, y + h, -a * 0.3, 10); cyl(g, '#1565c0', 0.47, 0.47, 0.06, x + w * 0.25, y + h + 0.8, -a * 0.3, 10); }
      }
      bx(g, '#bdbdbd', 3.9 * n + 0.4, 0.12, 3.8, 0.3 * a, y + 2.7, -a * 0.3, 0.02);
      y += 2.82;
    }
    for (let i = 0; i < 2; i++) { bx(g, '#9e9e9e', 0.06, 1.4, 0.06, -4 + i * 2.6, y, 0.6, 0.01); }
    bx(g, '#757575', 2.6, 0.02, 0.02, -2.7, y + 1.3, 0.6, 0.005);
    for (let k = 0; k < 4; k++) bx(g, ['#e53935', '#fdd835', '#43a047', '#1e88e5'][k], 0.35, 0.5, 0.02, -3.6 + k * 0.6, y + 0.8, 0.6, 0.005);
    for (let k = 0; k < 8; k++) bx(g, '#9e9e9e', 1.2, 0.18, 0.4, 4.6, k * 0.35, 1.2 - k * 0.38, 0.02);
  },
});
register('sobrado_moderno', {
  category: 'casas', label: 'Sobrado moderno', description: 'Casa moderna de dois andares, telhado plano, vidros grandes e garagem.',
  params: { cor: ['#eceff1', 'cor principal'], detalhe: ['#5d4037', 'cor da madeira/detalhes'] },
  variants: { cinza: { cor: '#b0bec5' }, bege: { cor: '#e8dcc6' } },
  make(g, p) {
    bx(g, p.cor, 8, 3, 6, 0, 0, 0, 0.04); bx(g, p.cor, 6, 3, 6, -1, 3, -0.4, 0.04);
    bx(g, '#455a64', 8.6, 0.25, 6.6, 0, 3, 0, 0.03); bx(g, '#455a64', 6.6, 0.25, 6.8, -1, 6, -0.4, 0.03);
    const f = facade(g, 'front', 8, 6);
    marcarVidro(bx(f, '#90caf9', 3.6, 2.3, 0.06, -1.5, 0.3, 0.04, 0.02)); bx(f, p.detalhe, 2.4, 2.6, 0.08, 2.6, 0, 0.05, 0.02);
    const f2 = facade(g, 'front', 6, 6.8); f2.position.set(-1, 3, -0.4 + 0);
    marcarVidro(bx(f2, '#90caf9', 4.4, 2, 0.06, -0.3, 0.5, 0.04, 0.02));
    bx(g, p.detalhe, 1.6, 2.6, 0.12, 2.9, 3.2, 2.6, 0.02);
    for (let x = -3.4; x <= 3.4; x += 0.85) bx(g, '#455a64', 0.05, 1, 0.05, x, 3.25, 3.0, 0.01);
    bx(g, '#455a64', 7.2, 0.05, 0.06, 0, 4.25, 3.0, 0.01);
  },
});
register('casa_tijolo', {
  category: 'casas', label: 'Casa de tijolo aparente', description: 'Casa de tijolinho à vista com telhado de quatro águas.',
  params: { telhado: ['#5d4037', 'cor do telhado'] },
  make(g, p) {
    bx(g, PAL.brick, 7, 3, 6, 0, 0, 0, 0.03);
    for (let y = 0.25; y < 3; y += 0.25) for (const [sd, w] of [['front', 7], ['back', 7]]) { const f = facade(g, sd, 7, 6); bx(f, '#a14a30', w, 0.025, 0.02, 0, y, 0.005, 0.003); }
    const f = facade(g, 'front', 7, 6); door(f, 1, 2.1, 0, '#3e2723'); win(f, 1.2, 1, -2.2, 1.6, { frame: '#fafafa' }); win(f, 1.2, 1, 2.2, 1.6, { frame: '#fafafa' });
    hipRoof(g, p.telhado, { l: 7, s: 6, h: 1.8, y: 3, over: 0.5 });
  },
});

// ================= PRÉDIOS =================
function predioJanelas(g, { w, d, h, cor, andar = 3, jan = '#90caf9', moldura = '#fafafa', varanda = false, semente = 1 }) {
  bx(g, cor, w, h, d, 0, 0, 0, 0.05);
  const r = rng(semente);
  for (const [lado, L] of [['front', w], ['back', w], ['east', d], ['west', d]]) {
    const f = facade(g, lado, w, d);
    const nx = Math.max(1, Math.floor(L / 2.4));
    for (let a = 1; a * andar + 1 < h; a++) for (let i = 0; i < nx; i++) {
      const x = (i - (nx - 1) / 2) * (L / nx); const y = a * andar - 0.6;
      const acesa = r() < 0.12; // janela acesa (amarela) não é vidro de céu
      winLite(f, 1.1, 1.3, x, y + 1.3, moldura, acesa ? '#ffe9a8' : jan);
      if (!acesa) marcarVidro(ultimo(f));
      if (varanda && lado === 'front') { bx(f, '#eceff1', 1.8, 0.12, 0.9, x, y - 0.1, 0.45, 0.02); bx(f, '#90a4ae', 1.8, 0.8, 0.05, x, y, 0.88, 0.01); }
    }
  }
}
register('predio_residencial', {
  category: 'predios', label: 'Prédio residencial', description: 'Prédio de apartamentos com varandas (8 andares), térreo com portaria.',
  params: { andares: [8, 'número de andares'], cor: ['#f2e2a6', 'cor da fachada'], semente: [2, 'luzes acesas'] },
  variants: { rosa: { cor: '#f6c9b5' }, azul: { cor: '#cfe3f0' }, alto: { andares: 14 } },
  make(g, p) { const h = p.andares * 3 + 1; predioJanelas(g, { w: 14, d: 12, h, cor: p.cor, varanda: true, semente: p.semente }); const f = facade(g, 'front', 14, 12); marcarVidro(bx(f, '#90caf9', 4, 2.4, 0.08, 0, 0, 0.06, 0.02)); bx(f, '#455a64', 5, 0.25, 1.4, 0, 2.6, 0.7, 0.03); bx(g, '#455a64', 14.4, 0.4, 12.4, 0, h, 0, 0.04); },
});
register('torre_vidro', {
  category: 'predios', label: 'Torre de vidro', description: 'Arranha-céu espelhado (centro financeiro), 40 andares.',
  params: { altura: [120, 'altura em metros'], cor: ['#4f83b8', 'cor do vidro'] },
  make(g, p) {
    const h = p.altura; const m = new THREE.MeshStandardMaterial({ color: p.cor, roughness: 0.15, metalness: 0.6, flatShading: true });
    const torre = marcarVidro(new THREE.Mesh(rbox(18, h, 18, 0.3), m)); torre.position.y = h / 2; g.add(torre);
    for (let y = 4; y < h; y += 4) bx(g, '#cfd8dc', 18.1, 0.25, 18.1, 0, y, 0, 0.02);
    for (const x of [-9, 0, 9]) for (const z of [-9, 9]) bx(g, '#b0bec5', 0.3, h, 0.3, x, 0, z, 0.02);
    bx(g, '#eceff1', 12, 6, 12, 0, h, 0, 0.1); cyl(g, '#b0bec5', 0.15, 0.15, 12, 0, h + 6, 0, 6); ball(g, '#e53935', 0.4, 0, h + 18, 0, [1, 1, 1], 1);
    bx(g, '#263238', 20, 5, 20, 0, 0, 0, 0.1);
  },
});
register('predio_comercial', {
  category: 'predios', label: 'Prédio comercial', description: 'Prédio de escritórios com lojas no térreo e letreiro.',
  params: { andares: [6, 'andares'], cor: ['#cfd8dc', 'cor'], letreiro: ['#e53935', 'cor do letreiro'] },
  make(g, p) { const h = p.andares * 3.4 + 1; predioJanelas(g, { w: 16, d: 12, h, cor: p.cor, andar: 3.4, jan: '#81d4fa', moldura: '#607d8b' }); const f = facade(g, 'front', 16, 12); for (const x of [-5, 0, 5]) { marcarVidro(bx(f, '#b3e5fc', 4.2, 2.8, 0.08, x, 0.1, 0.06, 0.02)); bx(f, ['#e53935', '#43a047', '#1e88e5'][(x / 5 + 1) | 0], 4.6, 0.6, 0.3, x, 3.1, 0.2, 0.04); } bx(f, p.letreiro, 8, 1.4, 0.3, 0, h - 2, 0.2, 0.05); },
});
register('hotel', {
  category: 'predios', label: 'Hotel', description: 'Hotel com marquise, porta giratória e bandeiras (turismo, viagem).',
  params: { andares: [10, 'andares'] },
  make(g, p) { const h = p.andares * 3 + 1; predioJanelas(g, { w: 20, d: 14, h, cor: '#efebe9', moldura: '#8d6e63', jan: '#90caf9' }); const f = facade(g, 'front', 20, 14); bx(f, '#5d4037', 8, 0.3, 3, 0, 3.2, 1.5, 0.05); for (const x of [-3.5, 3.5]) cyl(f, '#bdbdbd', 0.1, 0.1, 3.2, x, 0, 2.8, 6); bx(f, '#ffd54f', 6, 0.8, 0.2, 0, h - 1.5, 0.1, 0.05); for (const [x, c] of [[-8, '#e53935'], [-6, '#1e88e5'], [6, '#43a047'], [8, '#fdd835']]) { cyl(f, '#9e9e9e', 0.05, 0.05, 6, x, 0, 2, 5); bx(f, c, 1.2, 0.8, 0.02, x + 0.6, 5.1, 2, 0.01); } },
});

// ================= PONTES, VIADUTO, TÚNEL =================
register('ponte_arco', {
  category: 'predios', label: 'Ponte em arco', description: 'Ponte com arco metálico e pendurais (sobre rio). Tabuleiro a 6 m.',
  params: { comprimento: [40, 'vão (m)'], cor: ['#e53935', 'cor do arco'] },
  make(g, p) { const L = p.comprimento; bx(g, '#9e9e9e', 10, 0.8, L, 0, 6, 0, 0.1); bx(g, '#424242', 7, 0.05, L, 0, 6.8, 0, 0.01); for (const s of [-1, 1]) { const arco = new THREE.TorusGeometry(L / 2, 0.35, 6, 24, Math.PI); mesh(arco, p.cor, { pos: [s * 4.6, 6.8, 0], rot: [0, Math.PI / 2, 0], scale: [1, 0.45, 1], parent: g }); for (let k = 1; k < 10; k++) { const z = -L / 2 + (k * L) / 10; const y = Math.sqrt(Math.max(0, 1 - (2 * z / L) ** 2)) * L / 2 * 0.45; if (y > 0.4) cyl(g, '#eceff1', 0.05, 0.05, y, s * 4.6, 6.8, z, 4); } } for (const z of [-L / 2, L / 2]) bx(g, '#bdbdbd', 10, 6, 2, 0, 0, z, 0.1); },
});
register('ponte_estaiada', {
  category: 'predios', label: 'Ponte estaiada', description: 'Ponte estaiada com mastro alto e cabos em leque (cartão-postal da cidade).',
  params: { comprimento: [60, 'comprimento (m)'] },
  make(g, p) { const L = p.comprimento; bx(g, '#bdbdbd', 12, 1, L, 0, 8, 0, 0.1); bx(g, '#424242', 9, 0.05, L, 0, 9, 0, 0.01); bx(g, '#eceff1', 2, 40, 2, 0, 0, 0, 0.2); for (let k = 1; k <= 7; k++) for (const s of [-1, 1]) { const z = s * k * (L / 16); const a = new THREE.Vector3(0, 9, z); const b = new THREE.Vector3(0, 38 - k * 2, 0); const len = a.distanceTo(b); const c = mesh(cylinder(0.06, 0.06, len, 4), '#fafafa', { parent: g }); c.position.copy(a).add(b).multiplyScalar(0.5); c.lookAt(b); c.rotateX(Math.PI / 2); } for (const z of [-L / 2, L / 2]) bx(g, '#9e9e9e', 12, 8, 2, 0, 0, z, 0.1); },
});
register('passarela', {
  category: 'predios', label: 'Passarela', description: 'Passarela de pedestres sobre a avenida, com escadas e grade.',
  params: { vao: [20, 'vão (m)'] },
  make(g, p) { const L = p.vao; bx(g, '#90a4ae', 3, 0.4, L, 0, 6, 0, 0.05); for (const s of [-1, 1]) { bx(g, '#455a64', 0.08, 1.1, L, s * 1.45, 6.4, 0, 0.01); for (let z = -L / 2; z <= L / 2; z += 1) bx(g, '#455a64', 0.06, 1.1, 0.06, s * 1.45, 6.4, z, 0.01); } for (const s of [-1, 1]) { for (let k = 0; k < 20; k++) bx(g, '#b0bec5', 3, 0.3, 0.5, 0, k * 0.3, s * (L / 2 + 0.5 + (19 - k) * 0.5), 0.02); bx(g, '#78909c', 0.6, 6, 0.6, 0, 0, s * (L / 2 - 1), 0.05); } },
});
register('viaduto', {
  category: 'predios', label: 'Viaduto', description: 'Viaduto de concreto com pilares e mureta (trânsito por cima de outra via).',
  params: { comprimento: [50, 'comprimento (m)'], altura: [7, 'altura do tabuleiro (m)'] },
  make(g, p) { const L = p.comprimento; const h = p.altura; bx(g, '#bdbdbd', 12, 1.2, L, 0, h, 0, 0.1); bx(g, '#3b3d42', 11, 0.04, L, 0, h + 1.2, 0, 0.01); for (const s of [-1, 1]) bx(g, '#cfd8dc', 0.4, 0.9, L, s * 5.8, h + 1.2, 0, 0.05); for (let z = -L / 2 + 6; z < L / 2; z += 12) { bx(g, '#9e9e9e', 2, h, 2, 0, 0, z, 0.1); bx(g, '#9e9e9e', 9, 0.8, 2, 0, h - 0.8, z, 0.1); } for (let z = -L / 2; z < L / 2; z += 4) bx(g, '#fdd835', 0.15, 0.01, 2, 0, h + 1.24, z, 0.005); },
});

// ================= RUAS =================
register('calcada', {
  category: 'ruas', label: 'Calçada', description: 'Trecho de calçada com meio-fio e piso tátil (acessibilidade).',
  params: { comprimento: [12, 'comprimento (m)'], largura: [3, 'largura (m)'] },
  make(g, p) { bx(g, '#cfcfc8', p.largura, 0.18, p.comprimento, 0, 0, 0, 0.02); bx(g, '#b4b4ae', 0.2, 0.2, p.comprimento, p.largura / 2, 0, 0, 0.02); bx(g, '#fdd835', 0.4, 0.01, p.comprimento, -p.largura * 0.2, 0.18, 0, 0.003); for (let z = -p.comprimento / 2; z < p.comprimento / 2; z += 1) bx(g, '#bdbdb7', p.largura - 0.05, 0.005, 0.02, 0, 0.18, z, 0.001); },
});
register('ciclovia', {
  category: 'ruas', label: 'Ciclovia', description: 'Trecho de ciclovia vermelha com faixas e desenho de bicicleta.',
  params: { comprimento: [16, 'comprimento (m)'] },
  make(g, p) { const L = p.comprimento; bx(g, '#c62828', 2.6, 0.06, L, 0, 0, 0, 0.01); for (const s of [-1, 1]) bx(g, '#fafafa', 0.1, 0.01, L, s * 1.2, 0.06, 0, 0.003); for (let z = -L / 2 + 1; z < L / 2; z += 2) bx(g, '#fafafa', 0.06, 0.01, 1, 0, 0.06, z, 0.003); for (const s of [-1, 1]) mesh(new THREE.TorusGeometry(0.25, 0.04, 4, 12), '#fafafa', { pos: [s * 0.4, 0.07, -2], rot: [-Math.PI / 2, 0, 0], parent: g }); },
});
register('estacionamento', {
  category: 'ruas', label: 'Estacionamento', description: 'Vagas de estacionamento pintadas (com vaga para pessoa com deficiência).',
  params: { vagas: [6, 'número de vagas'] },
  make(g, p) { const n = p.vagas; bx(g, '#3b3d42', n * 2.6 + 0.4, 0.04, 5.6, 0, 0, 0, 0.01); for (let i = 0; i <= n; i++) bx(g, '#fafafa', 0.12, 0.01, 5, -n * 1.3 + i * 2.6, 0.04, 0, 0.003); bx(g, '#1e88e5', 2.4, 0.012, 5, -n * 1.3 + 1.3, 0.04, 0, 0.003); },
});

// ================= MOBILIÁRIO URBANO E SINALIZAÇÃO =================
const OBJ = (id, label, desc, make, params = {}, variants) => register(id, { category: 'urbano', label, description: desc, params, variants, make });
OBJ('poste_duplo', 'Poste duplo', 'Poste com duas luminárias (avenida). Acende à noite com "brilho".', (g) => { cyl(g, '#546e7a', 0.12, 0.16, 8, 0, 0, 0, 8); for (const s of [-1, 1]) { bx(g, '#546e7a', 2, 0.12, 0.12, s * 1, 7.9, 0, 0.03); bx(g, '#fff8e1', 0.7, 0.18, 0.35, s * 2, 7.8, 0, 0.05); } });
OBJ('poste_solar', 'Poste solar', 'Poste com painel solar e luz de LED (energia limpa).', (g) => { const v7 = versaoDoCenario() >= 7; cyl(g, '#90a4ae', 0.08, 0.1, v7 ? 6.26 : 6, 0, 0, 0, 8); // V7.2: poste segura o painel e a luminária encosta no braço
 const p = mesh(rbox(1.4, 0.06, 0.9, 0.02), '#1a237e', { pos: [0, 6.3, 0], rot: [-0.4, 0, 0], parent: g }); bx(g, '#fff8e1', 0.5, 0.12, 0.3, 0.6, v7 ? 5.63 : 5.6, 0, 0.03); bx(g, '#90a4ae', 0.8, 0.08, 0.08, 0.3, 5.75, 0, 0.02); return p; });
OBJ('outdoor', 'Outdoor', 'Painel de propaganda grande (texto pelo storyboard com "escritas").', (g, p) => { for (const x of [-2.5, 2.5]) bx(g, '#616161', 0.3, 4, 0.3, x, 0, 0, 0.03); bx(g, '#eceff1', 9, 3, 0.25, 0, 4, 0, 0.05); bx(g, p.cor, 8.6, 2.6, 0.27, 0, 4.2, 0, 0.03); }, { cor: ['#ffca28', 'cor do anúncio'] });
OBJ('placa_rua', 'Placa de rua', 'Placa azul com o nome da rua.', (g) => { cyl(g, '#78909c', 0.04, 0.04, 2.8, 0, 0, 0, 6); bx(g, '#1565c0', 1.2, 0.35, 0.04, 0.4, 2.6, 0, 0.02); bx(g, '#fafafa', 1.1, 0.04, 0.045, 0.4, 2.7, 0, 0.005); });
OBJ('placa_velocidade', 'Placa de velocidade', 'Placa de velocidade máxima (círculo vermelho).', (g, p) => { cyl(g, '#78909c', 0.04, 0.04, 2.4, 0, 0, 0, 6); mesh(cylinder(0.32, 0.32, 0.04, 20), '#e53935', { pos: [0, 2.5, 0], rot: [Math.PI / 2, 0, 0], parent: g }); mesh(cylinder(0.25, 0.25, 0.045, 20), '#fafafa', { pos: [0, 2.5, 0.002], rot: [Math.PI / 2, 0, 0], parent: g }); });
OBJ('lixeira_reciclagem', 'Lixeiras de reciclagem', 'Conjunto de 4 lixeiras coloridas (papel, plástico, vidro, metal).', (g) => { for (const [i, c] of ['#1e88e5', '#e53935', '#43a047', '#fdd835'].entries()) { cyl(g, c, 0.25, 0.22, 0.8, -1.2 + i * 0.8, 0, 0, 12); cyl(g, c, 0.27, 0.27, 0.06, -1.2 + i * 0.8, 0.8, 0, 12); } bx(g, '#9e9e9e', 3.2, 0.06, 0.1, 0, 0.5, -0.25, 0.01); });
OBJ('banco_praca', 'Banco de praça', 'Banco de madeira com encosto e pés de ferro.', (g) => { for (const x of [-0.8, 0.8]) { bx(g, '#37474f', 0.08, 0.45, 0.5, x, 0, 0, 0.02); bx(g, '#37474f', 0.08, 0.5, 0.08, x, 0.45, -0.22, 0.02); } for (let i = 0; i < 4; i++) bx(g, PAL.wood, 1.9, 0.04, 0.1, 0, 0.45, -0.18 + i * 0.12, 0.01); for (let i = 0; i < 3; i++) bx(g, PAL.wood, 1.9, 0.1, 0.04, 0, 0.6 + i * 0.13, -0.25, 0.01); });
OBJ('semaforo_pedestre', 'Semáforo de pedestre', 'Semáforo de pedestre (bonequinho vermelho/verde). "aberto": true acende o verde.', (g, p) => { cyl(g, '#424242', 0.06, 0.06, 2.6, 0, 0, 0, 6); bx(g, '#212121', 0.35, 0.7, 0.25, 0, 2.6, 0, 0.04); bx(g, p.aberto ? '#333' : '#e53935', 0.25, 0.25, 0.03, 0, 3.0, 0.13, 0.02); bx(g, p.aberto ? '#00e676' : '#333', 0.25, 0.25, 0.03, 0, 2.68, 0.13, 0.02); }, { aberto: [false, 'verde aceso'] });
OBJ('orelhao', 'Orelhão', 'Telefone público (orelhão).', (g) => { const v7 = versaoDoCenario() >= 7; cyl(g, '#9e9e9e', 0.06, 0.06, v7 ? 1.9 : 1.8, 0, 0, 0, 6); // V7.2: poste chega na cúpula e o aparelho fica preso nele
 const c = mesh(new THREE.SphereGeometry(0.6, 12, 8, 0, TAU, 0, Math.PI * 0.6), '#fdd835', { pos: [0, 2.2, 0.15], scale: [1, 1, 0.9], rot: [0.3, 0, 0], parent: g }); bx(g, '#455a64', 0.25, 0.4, 0.15, 0, 1.4, v7 ? 0.13 : 0.15, 0.03); return c; });
OBJ('relogio_rua', 'Relógio de rua', 'Relógio de praça com termômetro.', (g) => { cyl(g, '#37474f', 0.1, 0.12, 3.2, 0, 0, 0, 8); for (const s of [-1, 1]) { mesh(cylinder(0.45, 0.45, 0.12, 20), '#fafafa', { pos: [0, 3.6, s * 0.08], rot: [Math.PI / 2, 0, 0], parent: g }); bx(g, '#212121', 0.04, 0.3, 0.02, 0, 3.65, s * 0.15, 0.005); bx(g, '#212121', 0.2, 0.04, 0.02, 0.08, 3.6, s * 0.15, 0.005); } });
OBJ('parquimetro', 'Parquímetro', 'Parquímetro / totem de pagamento de estacionamento.', (g) => { cyl(g, '#546e7a', 0.05, 0.05, 1, 0, 0, 0, 6); bx(g, '#1e88e5', 0.3, 0.45, 0.2, 0, 1, 0, 0.04); bx(g, '#b3e5fc', 0.2, 0.12, 0.02, 0, 1.25, 0.1, 0.01); });
OBJ('quiosque', 'Quiosque', 'Quiosque de praça/praia com balcão e toldo.', (g, p) => { bx(g, '#eceff1', 2.6, 1.1, 2.6, 0, 0, 0, 0.04); bx(g, PAL.wood, 2.8, 0.08, 2.8, 0, 1.1, 0, 0.02); for (const x of [-1.2, 1.2]) for (const z of [-1.2, 1.2]) cyl(g, '#9e9e9e', 0.05, 0.05, 1.3, x, 1.1, z, 6); mesh(new THREE.ConeGeometry(2.4, 0.9, 4), p.cor, { pos: [0, 2.85, 0], rot: [0, Math.PI / 4, 0], parent: g }); }, { cor: ['#e53935', 'cor do toldo'] });
OBJ('estatua', 'Estátua', 'Estátua sobre pedestal (praça, história).', (g) => { bx(g, '#bdbdbd', 1.6, 1.4, 1.6, 0, 0, 0, 0.05); ball(g, '#9e9e9e', 0.35, 0, 2.9, 0, [1, 1.1, 1], 1); bx(g, '#9e9e9e', 0.7, 1.2, 0.45, 0, 1.4, 0, 0.1); for (const s of [-1, 1]) bx(g, '#9e9e9e', 0.2, 0.75, 0.2, s * 0.45, 1.9, 0, 0.05); bx(g, '#9e9e9e', 0.2, 1.0, 0.2, 0.55, 2.35, 0.2, 0.05).rotation.set(-0.6, 0, -0.3); });
OBJ('coreto', 'Coreto', 'Coreto de praça (música, festas).', (g) => { cyl(g, '#eceff1', 3, 3, 0.8, 0, 0, 0, 8); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; cyl(g, '#fafafa', 0.08, 0.08, 2.6, Math.cos(a) * 2.7, 0.8, Math.sin(a) * 2.7, 6); } mesh(new THREE.ConeGeometry(3.4, 1.6, 8), '#c62828', { pos: [0, 4.2, 0], parent: g }); });
OBJ('entrada_metro', 'Entrada do metrô', 'Entrada de estação de metrô com escada e placa "M".', (g) => { bx(g, '#455a64', 3.4, 0.1, 5, 0, 2.6, 0, 0.03); for (const x of [-1.6, 1.6]) bx(g, '#455a64', 0.1, 2.6, 5, x, 0, 0, 0.02); bx(g, '#1b1b1f', 3, 0.02, 4.4, 0, 0, -0.2, 0.005); for (let k = 0; k < 8; k++) bx(g, k % 2 ? '#8e8e8e' : '#a5a5a5', 3, 0.04, 0.5, 0, 0.02 - k * 0.03, 2 - k * 0.5, 0.005); cyl(g, '#455a64', 0.06, 0.06, 3.2, 2, 0, 2.6, 6); bx(g, '#e53935', 0.8, 0.8, 0.1, 2, 3.2, 2.6, 0.05); bx(g, '#fafafa', 0.5, 0.5, 0.11, 2, 3.35, 2.6, 0.02); });
OBJ('plataforma_trem', 'Plataforma de trem', 'Plataforma de estação com cobertura, bancos e faixa amarela.', (g, p) => { const L = p.comprimento; bx(g, '#bdbdbd', 4, 1, L, 0, 0, 0, 0.03); bx(g, '#fdd835', 0.4, 0.01, L, 1.7, 1, 0, 0.003); for (let z = -L / 2 + 3; z < L / 2; z += 6) { cyl(g, '#546e7a', 0.1, 0.1, 3, -1, 1, z, 6); bx(g, '#607d8b', 0.4, 0.45, 1.6, -1.5, 1, z + 1.5, 0.03); } bx(g, '#78909c', 4.6, 0.15, L, 0, 4, 0, 0.03); }, { comprimento: [30, 'comprimento (m)'] });
OBJ('totem_informativo', 'Totem informativo', 'Totem com mapa da cidade (turismo, orientação).', (g) => { bx(g, '#263238', 0.8, 2, 0.2, 0, 0, 0, 0.04); bx(g, '#e3f2fd', 0.65, 1.2, 0.21, 0, 0.6, 0, 0.02); bx(g, '#43a047', 0.2, 0.15, 0.215, -0.1, 1.1, 0, 0.01); bx(g, '#1e88e5', 0.3, 0.05, 0.215, 0.1, 0.8, 0, 0.01); });
OBJ('container_lixo', 'Contêiner de lixo', 'Contêiner de lixo com rodinhas (coleta).', (g) => { bx(g, '#2e7d32', 1.4, 1.1, 1, 0, 0.15, 0, 0.05); bx(g, '#1b5e20', 1.45, 0.08, 1.05, 0, 1.25, 0, 0.02); for (const x of [-0.55, 0.55]) for (const z of [-0.4, 0.4]) ball(g, '#212121', 0.08, x, 0.08, z, [1, 1, 1], 0); });
OBJ('bebedouro_publico', 'Bebedouro público', 'Bebedouro de praça/parque.', (g) => { cyl(g, '#90a4ae', 0.15, 0.18, 0.9, 0, 0, 0, 10); cyl(g, '#b0bec5', 0.3, 0.25, 0.12, 0, 0.9, 0, 12); cyl(g, '#eceff1', 0.03, 0.03, 0.1, 0.1, 1.0, 0, 5); });

// ================= CONSTRUÇÃO (peças) =================
const PECA = (id, label, desc, make, params = {}) => register(id, { category: 'obra', label, description: desc, params, make });
PECA('tijolo', 'Tijolo', 'Tijolo cerâmico de 8 furos (0,19 × 0,09 × 0,19 m). Use "escala" para mostrar grande.', (g, p) => { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); bx(r, PAL.brick, 0.19, 0.19, 0.09, 0, 0, 0, 0.01); for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) bx(r, '#7a3424', 0.03, 0.03, 0.092, -0.06 + i * 0.04, 0.05 + k * 0.08, 0, 0.003); }, { escala: [1, 'tamanho'] });
PECA('bloco_concreto', 'Bloco de concreto', 'Bloco de concreto vazado (0,39 × 0,19 × 0,14 m).', (g, p) => { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); bx(r, '#9e9e9e', 0.39, 0.19, 0.14, 0, 0, 0, 0.01); for (const x of [-0.09, 0.09]) bx(r, '#616161', 0.12, 0.192, 0.07, x, 0, 0, 0.005); }, { escala: [1, 'tamanho'] });
PECA('viga_concreto', 'Viga de concreto', 'Viga de concreto armado com ferragem aparecendo nas pontas.', (g, p) => { bx(g, '#bdbdbd', 0.25, 0.5, p.comprimento, 0, 0, 0, 0.02); for (const x of [-0.08, 0.08]) for (const y of [0.08, 0.42]) cyl(g, '#8d6e63', 0.008, 0.008, 0.3, x, y, p.comprimento / 2, 4).rotation.set(Math.PI / 2, 0, 0); }, { comprimento: [4, 'comprimento (m)'] });
PECA('pilar', 'Pilar / coluna', 'Pilar de concreto (estrutura que segura a laje).', (g, p) => { bx(g, '#bdbdbd', 0.3, p.altura, 0.3, 0, 0, 0, 0.02); bx(g, '#9e9e9e', 0.6, 0.3, 0.6, 0, 0, 0, 0.02); }, { altura: [3, 'altura (m)'] });
PECA('coluna_classica', 'Coluna clássica', 'Coluna grega/romana com capitel (história, arquitetura).', (g, p) => { cyl(g, '#eceff1', 0.4, 0.45, p.altura, 0, 0.3, 0, 16); bx(g, '#e0e0e0', 1.1, 0.3, 1.1, 0, 0, 0, 0.03); bx(g, '#e0e0e0', 1.1, 0.35, 1.1, 0, p.altura + 0.3, 0, 0.03); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; bx(g, '#d6d6d6', 0.05, p.altura, 0.05, Math.cos(a) * 0.43, 0.3, Math.sin(a) * 0.43, 0.01); } }, { altura: [4, 'altura (m)'] });
PECA('telha', 'Telha', 'Telha cerâmica (capa e canal).', (g, p) => { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.45, 10, 1, false, 0, Math.PI), '#c0603a', { pos: [0, 0.01, 0], rot: [Math.PI / 2, 0, Math.PI], parent: r }); }, { escala: [3, 'tamanho (1 = real)'] });
PECA('telhado', 'Telhado (peça)', 'Telhado de duas águas solto (para montar casas por etapas).', (g, p) => { gableRoof(g, { roof: p.cor, wall: '#f4e3c1', l: p.largura, s: p.profundidade, h: 1.6, y: 0.05, over: 0.4 }); }, { cor: ['#c0603a', 'cor das telhas'], largura: [7, 'largura (m)'], profundidade: [6, 'profundidade (m)'] });
PECA('janela', 'Janela', 'Janela de correr com moldura (para fachadas e cortes).', (g, p) => { const L = p.largura; const A = p.altura; for (const y of [0, A + 0.06]) bx(g, '#fafafa', L + 0.12, 0.06, 0.1, 0, y, 0, 0.01); for (const x of [-L / 2 - 0.03, L / 2 + 0.03]) bx(g, '#fafafa', 0.06, A + 0.12, 0.1, x, 0, 0, 0.01); bx(g, PAL.glass, L / 2, A, 0.03, -L / 4, 0.06, 0.02, 0.005); bx(g, PAL.glass, L / 2, A, 0.03, L / 4, 0.06, -0.02, 0.005); bx(g, '#fafafa', 0.05, A, 0.08, 0, 0.06, 0, 0.01); }, { largura: [1.2, 'largura (m)'], altura: [1, 'altura (m)'] });
PECA('retroescavadeira', 'Retroescavadeira', 'Retroescavadeira amarela (pá na frente, braço atrás).', (g) => { bx(g, '#fbc02d', 2.2, 1.0, 4, 0, 0.6, 0, 0.1); bx(g, '#fbc02d', 1.8, 1.3, 1.6, 0, 1.6, -0.5, 0.1); bx(g, '#90caf9', 1.6, 0.9, 1.4, 0, 1.75, -0.5, 0.05); bx(g, '#616161', 2.4, 0.8, 0.5, 0, 0.3, 2.6, 0.05); if (versaoDoCenario() >= 7) for (const s of [-1, 1]) bx(g, '#f9a825', 0.18, 0.22, 0.48, s * 0.8, 0.75, 2.17, 0.03); /* V7.2: braços prendem a pá */ for (const z of [-1.3, 1.2]) for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(s * 1.15, z < 0 ? 0.6 : 0.45, z); g.add(w); mesh(cylinder(z < 0 ? 0.6 : 0.45, z < 0 ? 0.6 : 0.45, 0.4, 12), '#212121', { rot: [0, 0, Math.PI / 2], parent: w }); } bx(g, '#fbc02d', 0.3, 0.3, 2.4, 0, 1.6, -2.6, 0.05).rotation.set(-0.5, 0, 0); bx(g, '#616161', 0.6, 0.5, 0.5, 0, 0.7, -3.6, 0.05); });
PECA('bulldozer', 'Trator de esteira', 'Trator de esteira com lâmina (terraplenagem).', (g) => { for (const s of [-1, 1]) bx(g, '#424242', 0.7, 0.9, 4, s * 1.1, 0, 0, 0.3); bx(g, '#fbc02d', 1.8, 1.0, 3.2, 0, 0.8, -0.2, 0.1); bx(g, '#fbc02d', 1.4, 1.2, 1.4, 0, 1.8, -0.8, 0.1); bx(g, '#90caf9', 1.3, 0.8, 1.3, 0, 2.0, -0.8, 0.05); bx(g, '#757575', 3.4, 1.2, 0.3, 0, 0.1, 2.4, 0.05); if (versaoDoCenario() >= 7) for (const s of [-1, 1]) bx(g, '#616161', 0.18, 0.22, 0.62, s * 1.1, 0.55, 2.0, 0.03); }); // V7.2: braços prendem a lâmina
PECA('pa_carregadeira', 'Pá carregadeira', 'Pá carregadeira com caçamba grande na frente.', (g) => { bx(g, '#fbc02d', 2.2, 1.2, 4.4, 0, 0.8, 0, 0.1); bx(g, '#fbc02d', 1.8, 1.4, 1.5, 0, 2, -0.9, 0.1); bx(g, '#90caf9', 1.6, 1, 1.3, 0, 2.2, -0.9, 0.05); for (const z of [-1.4, 1.4]) for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(s * 1.2, 0.75, z); g.add(w); mesh(cylinder(0.75, 0.75, 0.5, 12), '#212121', { rot: [0, 0, Math.PI / 2], parent: w }); } bx(g, '#757575', 2.8, 1.1, 1, 0, 0.3, 3.1, 0.1); if (versaoDoCenario() >= 7) for (const s of [-1, 1]) bx(g, '#f9a825', 0.2, 0.25, 0.72, s * 0.85, 0.95, 2.4, 0.04); }); // V7.2: braços prendem a caçamba
PECA('caminhao_betoneira', 'Caminhão betoneira', 'Caminhão betoneira (concreto pronto) com tambor inclinado.', (g) => { bx(g, '#eceff1', 2.4, 1.4, 2, 0, 0.9, 3, 0.15); bx(g, '#90caf9', 2.2, 0.7, 0.1, 0, 1.6, 4.0, 0.03); bx(g, '#424242', 2.3, 0.4, 7, 0, 0.6, 0, 0.05); mesh(cylinder(1.1, 0.7, 4, 12), '#f57c00', { pos: [0, 2.2, -1], rot: [Math.PI / 2 - 0.25, 0, 0], parent: g }); for (const z of [3, -1, -2.6]) for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(s * 1.1, 0.5, z); g.add(w); mesh(cylinder(0.5, 0.5, 0.35, 12), '#212121', { rot: [0, 0, Math.PI / 2], parent: w }); } });
PECA('cacamba_entulho', 'Caçamba de entulho', 'Caçamba estacionária com entulho (obra, reforma).', (g) => { bx(g, '#ff9800', 1.8, 1.2, 3.4, 0, 0, 0, 0.05); bx(g, '#bdbdbd', 1.6, 0.4, 3.0, 0, 1.0, 0, 0.1); for (let i = 0; i < 6; i++) bx(g, ['#b8573b', '#9e9e9e', '#a1887f'][i % 3], 0.5, 0.3, 0.4, (i % 2 - 0.5) * 0.6, 1.3, -1 + i * 0.4, 0.05); });
PECA('container_obra', 'Contêiner de obra', 'Contêiner-escritório do canteiro de obras.', (g) => { bx(g, '#eceff1', 2.4, 2.6, 6, 0, 0, 0, 0.05); const f = facade(g, 'east', 2.4, 6); door(f, 0.9, 2, -1.5, '#90a4ae'); winLite(f, 1.2, 0.8, 1.2, 1.7); for (let z = -2.8; z <= 2.8; z += 0.4) bx(g, '#cfd8dc', 2.42, 2.6, 0.05, 0, 0, z, 0.005); });
PECA('tapume', 'Tapume', 'Tapume de obra (cerca de chapas).', (g, p) => { const L = p.comprimento; for (let x = -L / 2; x < L / 2; x += 1.1) bx(g, '#2e7d32', 1.08, 2.2, 0.04, x + 0.55, 0, 0, 0.01); for (let x = -L / 2; x <= L / 2; x += 2.2) cyl(g, PAL.woodDark, 0.05, 0.05, 2.3, x, 0, -0.1, 5); bx(g, '#fafafa', 2.4, 0.6, 0.05, 0, 1.4, 0.03, 0.01); }, { comprimento: [8, 'comprimento (m)'] });
PECA('pilha_madeira', 'Pilha de madeira', 'Pilha de tábuas e caibros.', (g) => { for (let k = 0; k < 5; k++) for (let i = 0; i < 5 - (k % 2); i++) bx(g, k % 2 ? '#c49a5a' : '#b38750', 0.2, 0.1, 3, -0.45 + i * 0.22 + (k % 2) * 0.11, k * 0.1, 0, 0.01); });
PECA('vergalhoes', 'Vergalhões', 'Feixe de vergalhões de aço (ferragem da obra).', (g) => { const v7 = versaoDoCenario() >= 7; for (let i = 0; i < 12; i++) { const b = cyl(g, '#8d6e63', 0.012, 0.012, 6, (i % 4 - 1.5) * (v7 ? 0.026 : 0.04), 0.05 + Math.floor(i / 4) * 0.04, 0, 5); b.rotation.set(Math.PI / 2, 0, 0); if (v7) b.position.y = 0.062 + Math.floor(i / 4) * 0.023; } // V7.2: feixe deitado nos caibros (girava no meio e flutuava a 3 m)
 for (const z of [-2, 0, 2]) bx(g, '#5d4037', 0.3, 0.05, 0.1, 0, 0, z, 0.01); });
PECA('placa_obra', 'Placa de obra', 'Placa de identificação da obra.', (g, p) => { for (const x of [-1.2, 1.2]) cyl(g, PAL.woodDark, 0.06, 0.06, 2.6, x, 0, 0, 6); bx(g, '#fafafa', 3, 1.6, 0.06, 0, 1.6, 0, 0.02); bx(g, p.cor, 3, 0.4, 0.07, 0, 2.8, 0, 0.02); }, { cor: ['#1565c0', 'cor da faixa'] });

// ================= V6.14 + V6.15: VIDRO E CONE DE LUZ À NOITE (só "versao": 6) =================
// Ligação em engine/cena.js (3 linhas, todas só com ctx.versao >= 6):
//   construirCena, logo depois de makeScenery:   prepararObjetoV6(obj, ctx)
//   construirCena, antes de instanciarLotes:     cena.luzV6 = iluminacaoV6(cena, ctx)
//   atualizarCena, no fim (depois das luzes):    cena.luzV6?.(t)
// Postes (tabela), faróis (peças #fff6c8 na frente dos veículos) e holofotes (luzes "holofote" da cena) ganham um
// cone transparente e uma mancha clara no chão. Por tipo de luz: UMA malha instanciada de cones e UMA de manchas
// (≤ 2 desenhos a mais), só à noite; de dia ficam invisíveis (0 desenhos). MeshBasicMaterial transparente sem
// escrever profundidade: o Rust desenha igual (sem aditivo, que ele não tem). Cada cone são 3 cones encaixados
// (2 no econômico), cada mancha 3 discos: o miolo fica mais claro sem textura nem shader.
const POSTES_V6 = { // pontos de luz no espaço do asset (embaixo da luminária)
  poste_luz: (p) => [[0, p.height - 0.26, 1.1]],
  poste_duplo: () => [[-2, 7.8, 0], [2, 7.8, 0]],
  poste_solar: () => [[0.6, 5.58, 0]],
};
const LUZ_V6 = {
  poste: { cor: '#ffe2a0', abertura: 34, alfa: 0.085, alfaChao: 0.16 },
  farol: { cor: '#fff2c4', abertura: 15, alfa: 0.07, alfaChao: 0.13, alcance: 9 },
  holofote: { cor: '#fff1c4', alfa: 0.075, alfaChao: 0.15 },
};
const COR_FAROL = new THREE.Color('#fff6c8').getHex();
const lampadas = new WeakMap(); // objeto → [{ tipo, pos, dir }] (espaço do objeto), anotado antes de os lotes juntarem as peças

// fase 1, por objeto (antes dos lotes): vidro V6 e onde ficam as lâmpadas
export function prepararObjetoV6(obj, ctx = {}) {
  vidroV6(obj, ctx.scene?.userData.mapaCeuV6?.() ?? null);
  const info = obj.userData.scenery || {};
  const lista = (POSTES_V6[info.id]?.(info.params) || []).map((p) => ({ tipo: 'poste', pos: new THREE.Vector3(...p), dir: new THREE.Vector3(0, -1, 0) }));
  if (info.category === 'veiculos' || info.category === 'transporte') {
    obj.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
    const caixa = new THREE.Box3().setFromObject(obj).applyMatrix4(inv);
    obj.traverse((m) => {
      if (!m.isMesh || Array.isArray(m.material) || m.material.color?.getHex() !== COR_FAROL) return;
      const p = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld).applyMatrix4(inv);
      if (p.z > caixa.max.z * 0.8 && p.y < caixa.min.y + (caixa.max.y - caixa.min.y) * 0.6) lista.push({ tipo: 'farol', pos: p, dir: new THREE.Vector3(0, -0.11, 1).normalize() });
    });
  }
  if (lista.length) lampadas.set(obj, lista);
}

// cone com o ápice na origem abrindo para −Y (raio e comprimento 1 na camada de fora) e disco virado para cima
function geoLuz(camadas, disco) {
  const g = [];
  for (let i = 0; i < camadas; i++) {
    const k = [1, 0.62, 0.36][i];
    if (disco) g.push(new THREE.CircleGeometry(k, 28).rotateX(-Math.PI / 2));
    else { const c = new THREE.ConeGeometry(k, [1, 0.72, 0.46][i], 18, 1, true); c.translate(0, -c.parameters.height / 2, 0); g.push(c); }
  }
  for (const x of g) x.deleteAttribute('uv');
  return mergeGeometries(g, false);
}
const geosLuz = new Map();
const geoLuzCache = (camadas, disco) => { const k = `${camadas}|${disco}`; if (!geosLuz.has(k)) geosLuz.set(k, compartilhar(geoLuz(camadas, disco))); return geosLuz.get(k); };

// fase 2, por cena (depois dos lotes, antes das instâncias): tom de céu no vidro e os cones.
// Devolve atualizar(t) (ou null sem luz nenhuma), chamado no fim de atualizarCena: lê só o estado do quadro.
export function iluminacaoV6(cena, ctx = {}) {
  const fontes = { poste: [], farol: [], holofote: [] };
  for (const ent of Object.values(cena.ents || {})) {
    if (ent.tipo !== 'objeto') continue;
    tomCeuV6(ent.obj, { trocar: !ent.didatico && !ent.porDentro });
    for (const L of lampadas.get(ent.obj) || []) fontes[L.tipo].push({ ...L, obj: ent.obj });
  }
  for (const z of cena.luzes || []) if (z.l.tipo === 'holofote') fontes.holofote.push({ luz: z.luz, cor: z.l.cor });
  const camadas = ctx.perfil?.nome === 'economico' ? 2 : 3;
  const grupos = [];
  for (const [tipo, lista] of Object.entries(fontes)) {
    if (!lista.length) continue;
    const def = LUZ_V6[tipo];
    const malha = (disco) => {
      const mt = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: disco ? THREE.FrontSide : camadas > 2 ? THREE.DoubleSide : THREE.FrontSide });
      const im = new THREE.InstancedMesh(geoLuzCache(camadas, disco), mt, lista.length);
      im.name = `luzV6_${tipo}_${disco ? 'chao' : 'cone'}`;
      im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.visible = false;
      im.userData.semAO = true; // fora da oclusão de luz (GTAO)
      lista.forEach((f, i) => im.setColorAt(i, new THREE.Color(f.cor || def.cor)));
      cena.grp.add(im);
      return im;
    };
    grupos.push({ tipo, def, lista, cone: malha(false), chao: malha(true) });
  }
  if (!grupos.length) return null;

  const inv = new THREE.Matrix4(); const W = new THREE.Matrix4(); const M = new THREE.Matrix4(); const Z = new THREE.Matrix4().makeScale(0, 0, 0);
  const A = new THREE.Vector3(); const D = new THREE.Vector3(); const P = new THREE.Vector3(); const S = new THREE.Vector3();
  const Q = new THREE.Quaternion(); const Qy = new THREE.Quaternion(); const BAIXO = new THREE.Vector3(0, -1, 0); const CIMA = new THREE.Vector3(0, 1, 0);
  const visivel = (o) => { for (let x = o; x && x !== cena.grp; x = x.parent) if (!x.visible) return false; return true; };
  const CHAO = 0.03;
  return () => {
    const noite = Math.min(1, Math.max(0, ctx.noiteAtual?.() ?? 0));
    const k = Math.min(1, Math.max(0, (noite - 0.15) / 0.6)); const kk = k * k * (3 - 2 * k);
    for (const g of grupos) { g.cone.visible = g.chao.visible = kk > 0.01; g.cone.material.opacity = g.def.alfa * kk; g.chao.material.opacity = g.def.alfaChao * kk; }
    if (kk <= 0.01) return;
    cena.grp.updateWorldMatrix(true, false);
    inv.copy(cena.grp.matrixWorld).invert();
    for (const g of grupos) {
      g.lista.forEach((f, i) => {
        let comp; let raio; let ligada = true;
        if (g.tipo === 'holofote') {
          A.copy(f.luz.position); D.copy(f.luz.target.position).sub(A);
          comp = Math.min(D.length(), f.luz.distance || 30); D.normalize();
          raio = comp * Math.tan(f.luz.angle);
          ligada = f.luz.intensity > 0.05 && comp > 0.05 && visivel(f.luz);
        } else {
          f.obj.updateWorldMatrix(true, false);
          W.multiplyMatrices(inv, f.obj.matrixWorld);
          A.copy(f.pos).applyMatrix4(W); D.copy(f.dir).transformDirection(W);
          const esc = S.setFromMatrixScale(W).x;
          comp = g.tipo === 'poste' ? Math.max(0.5, (A.y - CHAO) / Math.max(0.2, -D.y)) : g.def.alcance * esc;
          raio = comp * Math.tan((g.def.abertura * Math.PI) / 180);
          ligada = esc > 0.05 && visivel(f.obj);
        }
        if (!ligada) { g.cone.setMatrixAt(i, Z); g.chao.setMatrixAt(i, Z); return; }
        g.cone.setMatrixAt(i, M.compose(A, Q.setFromUnitVectors(BAIXO, D), S.set(raio, comp, raio)));
        // mancha onde o eixo do cone toca o chão (alongada quando o cone vem inclinado, como o farol)
        const tChao = D.y < -0.08 ? (A.y - CHAO) / -D.y : Infinity;
        if (tChao > comp * 1.05) { g.chao.setMatrixAt(i, Z); return; }
        P.copy(D).multiplyScalar(tChao).add(A); P.y = CHAO;
        const r = (raio * tChao) / comp * 1.1;
        Qy.setFromAxisAngle(CIMA, Math.atan2(D.x, D.z));
        g.chao.setMatrixAt(i, M.compose(P, Qy, S.set(r, 1, Math.min(r / Math.max(0.3, -D.y), comp))));
      });
      g.cone.instanceMatrix.needsUpdate = true; g.chao.instanceMatrix.needsUpdate = true;
    }
  };
}

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
