// V4 — alimentos e bebidas (tamanho real; use "escala" para mostrar grande na explicação) e utensílios de cozinha.
// Feitos por FAMÍLIAS: uma função monta várias frutas, outra vários pacotes etc. Frente para +Z, base em y = 0.

import * as THREE from 'three';
import { register, bx, cyl, ball, mesh, rbox, cylinder, sphere, escalaAuto, versaoDoCenario } from './kit.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const TAU = Math.PI * 2;
// apoia no chão: a parte mais baixa fica em y = 0
const B3 = new THREE.Box3();
export function apoiar(r) { r.updateMatrixWorld(true); B3.setFromObject(r); if (Number.isFinite(B3.min.y)) r.position.y -= B3.min.y; }
const raiz = (g, p) => { const r = new THREE.Group(); r.scale.setScalar(p.escala ?? 1); g.add(r); return r; };
const P = { escala: [1, 'tamanho (1 = real; 5 = cinco vezes maior para aparecer bem)'] };
const PE = (e) => ({ escala: [e, `tamanho (1 = real; padrão ${e}× para a câmera enquadrar)`] });

// ---------- frutas e legumes "redondos" ----------
// [raio, cor, [sx, sy, sz], extras]: cabo, folha, manchas, gomos, coroa, casca
const REDONDOS = {
  maca: [0.045, '#d32f2f', [1, 0.92, 1], { cabo: '#5d4037', folha: '#43a047', desc: 'Maçã vermelha' }],
  maca_verde: [0.045, '#9ccc65', [1, 0.92, 1], { cabo: '#5d4037', folha: '#43a047', desc: 'Maçã verde' }],
  laranja: [0.045, '#fb8c00', [1, 0.95, 1], { cabo: '#33691e', desc: 'Laranja' }],
  limao: [0.032, '#c0ca33', [1, 1.15, 1], { desc: 'Limão' }],
  pera: [0.04, '#cddc39', [1, 1.35, 1], { cabo: '#5d4037', pera: true, desc: 'Pera' }],
  manga: [0.055, '#ffb300', [0.85, 1.25, 0.75], { manchas: '#e53935', desc: 'Manga' }],
  abacate: [0.05, '#33691e', [0.85, 1.3, 0.85], { desc: 'Abacate' }],
  coco: [0.09, '#6d4c41', [1, 1.05, 1], { desc: 'Coco seco' }],
  cereja: [0.012, '#b71c1c', [1, 1, 1], { cabo: '#33691e', desc: 'Cereja' }],
  kiwi: [0.03, '#8d6e63', [1, 0.85, 1.3], { desc: 'Kiwi' }],
  melancia: [0.16, '#2e7d32', [1, 0.95, 1.25], { listras: '#1b5e20', desc: 'Melancia inteira' }],
  melao: [0.1, '#dce775', [1, 0.95, 1.2], { listras: '#c0ca33', desc: 'Melão' }],
  tomate: [0.035, '#e53935', [1, 0.85, 1], { folha: '#2e7d32', desc: 'Tomate' }],
  cebola: [0.04, '#bf8040', [1, 1, 1], { ponta: '#a1887f', desc: 'Cebola' }],
  batata: [0.04, '#c8a165', [1.3, 0.75, 0.9], { manchas: '#8d6e63', desc: 'Batata' }],
  repolho: [0.09, '#9ccc65', [1, 0.9, 1], { folhas: '#7cb342', desc: 'Repolho' }],
  alface: [0.09, '#8bc34a', [1, 0.7, 1], { folhas: '#aed581', desc: 'Alface (cabeça)' }],
  abobora: [0.14, '#ef6c00', [1, 0.75, 1], { gomos: true, cabo: '#5d4037', desc: 'Abóbora' }],
  pimentao: [0.04, '#e53935', [1, 1.1, 1], { cabo: '#2e7d32', gomos: true, desc: 'Pimentão' }],
  beterraba: [0.04, '#880e4f', [1, 1, 1], { folha: '#43a047', ponta: '#880e4f', desc: 'Beterraba' }],
  ovo: [0.022, '#fff3e0', [1, 1.3, 1], { desc: 'Ovo' }],
};
for (const [id, [r0, cor, s, o]] of Object.entries(REDONDOS)) {
  register(id, {
    category: 'alimentos', label: id, description: `${o.desc}.`, params: { ...PE(Math.max(1, Math.min(20, Math.round((0.4 / (2 * r0 * Math.max(...s))) * 2) / 2))), cor: [cor, 'cor'] },
    variants: { real: { escala: 1 }, gigante: { escala: 8 } },
    make(g, p) {
      const r = raiz(g, p); const y = r0 * s[1];
      ball(r, p.cor, r0, 0, y, 0, s, 2);
      if (o.pera) ball(r, p.cor, r0 * 0.65, 0, y + r0 * 0.9, 0, [1, 1.1, 1], 2);
      if (o.listras) for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; mesh(sphere(r0 * 1.005, 10, 8), o.listras, { pos: [0, y, 0], scale: [s[0] * 0.18, s[1], s[2]], rot: [0, a, 0], parent: r }); }
      if (o.gomos) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ball(r, p.cor, r0 * 0.55, Math.cos(a) * r0 * 0.55, y, Math.sin(a) * r0 * 0.55, [1, s[1] * 1.6, 1], 1); }
      if (o.manchas) for (let i = 0; i < 4; i++) ball(r, o.manchas, r0 * 0.25, Math.cos(i * 1.7) * r0 * s[0] * 0.85, y + (i - 1.5) * r0 * 0.3, Math.sin(i * 1.7) * r0 * s[2] * 0.85, [1, 1, 0.4], 0);
      if (o.folhas) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; mesh(sphere(r0 * 0.7, 8, 5), o.folhas, { pos: [Math.cos(a) * r0 * 0.45, y * 0.9, Math.sin(a) * r0 * 0.45], rot: [-0.9, -a, 0], scale: [1, 0.35, 1.2], parent: r }); }
      const topo = y + r0 * s[1] + (o.pera ? r0 * 0.75 : 0);
      if (o.cabo) cyl(r, o.cabo, r0 * 0.07, r0 * 0.09, r0 * 0.45, 0, topo - r0 * 0.1, 0, 5);
      if (o.folha) mesh(new THREE.ConeGeometry(r0 * 0.25, r0 * 0.6, 4), o.folha, { pos: [r0 * 0.2, topo + r0 * 0.05, 0], rot: [0, 0, -1.1], scale: [1, 1, 0.3], parent: r });
      if (o.ponta) mesh(new THREE.ConeGeometry(r0 * 0.2, r0 * 0.5, 5), o.ponta, { pos: [0, topo + r0 * 0.15, 0], parent: r });
    },
  });
}

// ---------- frutas e legumes com forma própria ----------
const especial = (id, desc, make, extra = {}) => { const pad = Object.fromEntries(Object.entries(extra.params || {}).map(([k, v]) => [k, v[0]])); const fz = (g, p) => { const r = raiz(g, p); make(r, p); apoiar(r); }; register(id, { category: 'alimentos', label: id, description: desc, params: { ...PE(escalaAuto(fz, 0.4, pad)), ...(extra.params || {}) }, variants: { real: { escala: 1 }, gigante: { escala: 8 }, ...(extra.variants || {}) }, make: fz }); };
especial('banana', 'Banana (sozinha; use "cacho" para um cacho).', (r, p) => {
  const n = p.cacho ? 5 : 1;
  for (let k = 0; k < n; k++) for (let i = 0; i < 5; i++) { const a = -0.6 + i * 0.3; mesh(cylinder(0.018 - Math.abs(i - 2) * 0.002, 0.018 - Math.abs(i - 2) * 0.002, 0.04, 7), '#fdd835', { pos: [(k - (n - 1) / 2) * 0.04, 0.022 + Math.cos(a) * 0.03 - 0.02 + k * 0.004, Math.sin(a) * 0.08], rot: [a + Math.PI / 2, 0, 0], parent: r }); }
  for (let k = 0; k < n; k++) cyl(r, '#5d4037', 0.006, 0.006, 0.02, (k - (n - 1) / 2) * 0.04, 0.035, 0.1, 4);
}, { params: { cacho: [false, 'cacho com 5 bananas'] }, variants: { cacho: { cacho: true } } });
especial('uva', 'Cacho de uvas.', (r, p) => { let k = 0; for (let y = 0; y < 5; y++) for (let i = 0; i < 5 - y; i++) { const a = (i / (5 - y)) * TAU + y; ball(r, p.cor, 0.011, Math.cos(a) * 0.012 * (5 - y), 0.012 + y * 0.018, Math.sin(a) * 0.012 * (5 - y), [1, 1, 1], 1); k++; } cyl(r, '#5d4037', 0.003, 0.003, 0.03, 0, 0.09, 0, 4); if (versaoDoCenario() >= 7) cyl(r, p.cor, 0.012, 0.056, 0.085, 0, 0.006, 0, 8); /* V7.2: miolo do cacho liga as uvas */ }, { params: { cor: ['#6a1b9a', 'cor (roxa ou verde)'] }, variants: { verde: { cor: '#c5e1a5' } } });
especial('morango', 'Morango.', (r) => { mesh(new THREE.ConeGeometry(0.016, 0.03, 8), '#e53935', { pos: [0, 0.015, 0], rot: [Math.PI, 0, 0], parent: r }); for (let i = 0; i < 5; i++) mesh(new THREE.ConeGeometry(0.006, 0.012, 3), '#2e7d32', { pos: [Math.cos(i) * 0.006, 0.032, Math.sin(i) * 0.006], rot: [0, 0, Math.cos(i)], parent: r }); });
especial('abacaxi', 'Abacaxi com coroa.', (r) => { ball(r, '#f9a825', 0.06, 0, 0.08, 0, [1, 1.35, 1], 1); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; mesh(new THREE.ConeGeometry(0.012, 0.1, 3), '#2e7d32', { pos: [Math.cos(a) * 0.015, 0.2, Math.sin(a) * 0.015], rot: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], parent: r }); } });
especial('cenoura', 'Cenoura com rama.', (r) => { mesh(new THREE.ConeGeometry(0.018, 0.16, 8), '#fb8c00', { pos: [0, 0.018, 0], rot: [Math.PI / 2, 0, 0], parent: r }); for (let i = 0; i < 3; i++) mesh(cylinder(0.003, 0.003, 0.08, 3), '#43a047', { pos: [0, 0.03, -0.11], rot: [Math.PI / 2 + (i - 1) * 0.3, 0, (i - 1) * 0.3], parent: r }); });
especial('milho', 'Espiga de milho.', (r) => { mesh(cylinder(0.02, 0.025, 0.16, 10), '#fdd835', { pos: [0, 0.025, 0], rot: [Math.PI / 2, 0, 0], parent: r }); for (const s of [-1, 1]) mesh(new THREE.ConeGeometry(0.02, 0.15, 4), '#9ccc65', { pos: [s * 0.018, 0.025, -0.01], rot: [Math.PI / 2, 0, s * 0.3], scale: [1, 1, 0.3], parent: r }); });
especial('brocolis', 'Brócolis.', (r) => { cyl(r, '#7cb342', 0.015, 0.02, 0.06, 0, 0, 0, 6); for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; ball(r, '#2e7d32', 0.025, Math.cos(a) * 0.025 * (i ? 1 : 0), 0.08, Math.sin(a) * 0.025 * (i ? 1 : 0), [1, 0.8, 1], 1); } });
especial('pepino', 'Pepino.', (r) => { mesh(new THREE.CapsuleGeometry(0.02, 0.15, 3, 8), '#33691e', { pos: [0, 0.02, 0], rot: [Math.PI / 2, 0, 0], parent: r }); });
especial('berinjela', 'Berinjela.', (r) => { ball(r, '#4a148c', 0.035, 0, 0.035, 0.02, [1, 1, 1.9], 1); cyl(r, '#33691e', 0.015, 0.02, 0.02, 0, 0.03, -0.05, 6); });
especial('melancia_fatia', 'Fatia de melancia.', (r) => { const g = new THREE.CylinderGeometry(0.15, 0.15, 0.03, 12, 1, false, 0, Math.PI / 3); mesh(g, '#e53935', { pos: [0, 0.15, 0], rot: [Math.PI / 2, 0, Math.PI / 3], parent: r }); mesh(new THREE.TorusGeometry(0.15, 0.012, 4, 12, Math.PI / 3), '#2e7d32', { pos: [0, 0.15, 0], rot: [0, 0, Math.PI + Math.PI / 3], parent: r }); for (let i = 0; i < 5; i++) ball(r, '#212121', 0.005, (i - 2) * 0.02, 0.07 + (i % 2) * 0.02, 0.016, [1, 1.5, 0.5], 0); });

// ---------- carnes e pratos ----------
especial('bife', 'Bife.', (r) => { ball(r, '#8d3b2f', 0.07, 0, 0.012, 0, [1.3, 0.18, 1], 1); ball(r, '#f5e6d3', 0.02, 0.07, 0.016, 0, [1, 0.25, 2], 0); });
especial('frango_assado', 'Frango assado.', (r) => { ball(r, '#c8743a', 0.09, 0, 0.07, 0, [1.1, 0.8, 1.3], 1); for (const s of [-1, 1]) { mesh(new THREE.CapsuleGeometry(0.025, 0.06, 2, 6), '#c8743a', { pos: [s * 0.07, 0.06, 0.09], rot: [1.2, 0, s * 0.4], parent: r }); ball(r, '#fafafa', 0.012, s * 0.08, 0.07, 0.14, [1, 1, 1], 0); } });
especial('peixe_assado', 'Peixe assado no prato.', (r) => { cyl(r, '#fafafa', 0.16, 0.13, 0.02, 0, 0, 0, 16); ball(r, '#d7a35d', 0.05, 0, 0.04, 0, [0.8, 0.6, 2.2], 1); mesh(new THREE.ConeGeometry(0.04, 0.06, 4), '#d7a35d', { pos: [0, 0.04, -0.13], rot: [-Math.PI / 2, 0, 0], scale: [0.3, 1, 1], parent: r }); ball(r, '#c0ca33', 0.02, 0.07, 0.03, 0.05, [1, 0.6, 1], 0); });
especial('linguica', 'Linguiça.', (r) => { for (let i = 0; i < 3; i++) mesh(new THREE.CapsuleGeometry(0.015, 0.09, 3, 6), '#a1452a', { pos: [(i - 1) * 0.035, 0.015, 0], rot: [Math.PI / 2, 0, 0], parent: r }); });
especial('pizza', 'Pizza inteira (fatias, queijo, tomate).', (r) => { cyl(r, '#e0a060', 0.16, 0.16, 0.02, 0, 0, 0, 20); cyl(r, '#ffd54f', 0.145, 0.145, 0.006, 0, 0.02, 0, 20); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; cyl(r, '#c62828', 0.02, 0.02, 0.005, Math.cos(a) * 0.08, 0.025, Math.sin(a) * 0.08, 10); } });
especial('hamburguer', 'Hambúrguer.', (r) => { ball(r, '#e0a060', 0.05, 0, 0.06, 0, [1, 0.5, 1], 1); cyl(r, '#5d4037', 0.052, 0.052, 0.018, 0, 0.03, 0, 14); cyl(r, '#ffd54f', 0.054, 0.05, 0.005, 0, 0.048, 0, 4); cyl(r, '#8bc34a', 0.056, 0.056, 0.004, 0, 0.026, 0, 12); cyl(r, '#e0a060', 0.05, 0.048, 0.022, 0, 0.004, 0, 14); });
especial('sanduiche', 'Sanduíche.', (r) => { for (const [y, c] of [[0, '#f5deb3'], [0.012, '#e57373'], [0.02, '#fff176'], [0.028, '#8bc34a'], [0.034, '#f5deb3']]) bx(r, c, 0.1, 0.012, 0.1, 0, y, 0, 0.004); });
especial('prato_feito', 'Prato feito (arroz, feijão, salada e carne).', (r) => { cyl(r, '#fafafa', 0.14, 0.11, 0.02, 0, 0, 0, 18); ball(r, '#fafafa', 0.05, -0.04, 0.025, -0.03, [1, 0.35, 1], 1); ball(r, '#4e342e', 0.045, 0.045, 0.025, -0.03, [1, 0.3, 1], 1); ball(r, '#8d3b2f', 0.035, 0.0, 0.025, 0.06, [1.3, 0.25, 1], 1); ball(r, '#8bc34a', 0.03, 0.07, 0.03, 0.05, [1, 0.5, 1], 1); ball(r, '#e53935', 0.012, 0.06, 0.04, 0.06, [1, 1, 1], 0); });
especial('sopa', 'Prato de sopa.', (r) => { cyl(r, '#fafafa', 0.1, 0.06, 0.05, 0, 0, 0, 16); cyl(r, '#ff9800', 0.09, 0.09, 0.005, 0, 0.042, 0, 16); for (let i = 0; i < 5; i++) ball(r, '#43a047', 0.008, Math.cos(i * 1.3) * 0.05, 0.047, Math.sin(i * 1.3) * 0.05, [1, 0.5, 1], 0); });
especial('salada', 'Tigela de salada.', (r) => { cyl(r, '#eceff1', 0.11, 0.07, 0.06, 0, 0, 0, 16); for (let i = 0; i < 10; i++) ball(r, i % 3 ? '#8bc34a' : '#e53935', 0.02, Math.cos(i * 1.9) * 0.06, 0.065, Math.sin(i * 1.9) * 0.06, [1, 0.6, 1], 0); });
especial('ovo_frito', 'Ovo frito.', (r) => { cyl(r, '#fafafa', 0.06, 0.06, 0.006, 0, 0, 0, 12); ball(r, '#ffb300', 0.02, 0.01, 0.008, 0, [1, 0.6, 1], 1); });
especial('sorvete_casquinha', 'Sorvete de casquinha.', (r, p) => { mesh(new THREE.ConeGeometry(0.03, 0.11, 8), '#e0b070', { pos: [0, 0.055, 0], rot: [Math.PI, 0, 0], parent: r }); ball(r, p.cor, 0.035, 0, 0.12, 0, [1, 1, 1], 1); }, { params: { cor: ['#f48fb1', 'sabor (cor)'] }, variants: { chocolate: { cor: '#6d4c41' }, creme: { cor: '#fff9c4' } } });

// ---------- pães e doces ----------
especial('pao_frances', 'Pão francês.', (r) => { ball(r, '#d7953b', 0.04, 0, 0.03, 0, [1, 0.7, 1.8], 1); bx(r, '#f0c070', 0.01, 0.005, 0.1, 0, 0.055, 0, 0.002); });
especial('pao_forma', 'Pão de forma.', (r) => { bx(r, '#c8843a', 0.11, 0.1, 0.22, 0, 0, 0, 0.03); ball(r, '#c8843a', 0.06, 0, 0.1, 0, [0.95, 0.4, 1.8], 1); });
especial('baguete', 'Baguete.', (r) => { mesh(new THREE.CapsuleGeometry(0.03, 0.45, 3, 8), '#d7953b', { pos: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], parent: r }); });
especial('croissant', 'Croissant.', (r) => { mesh(new THREE.TorusGeometry(0.05, 0.025, 6, 10, Math.PI * 1.2), '#e0a060', { pos: [0, 0.025, 0], rot: [-Math.PI / 2, 0, -0.3], parent: r }); });
especial('bolo', 'Bolo confeitado com cereja.', (r, p) => { cyl(r, '#8d5a3b', 0.12, 0.12, 0.1, 0, 0, 0, 16); cyl(r, p.cor, 0.122, 0.122, 0.025, 0, 0.09, 0, 16); ball(r, '#c62828', 0.015, 0, 0.12, 0, [1, 1, 1], 1); }, { params: { cor: ['#fce4ec', 'cobertura'] } });
especial('rosquinha', 'Rosquinha (donut).', (r, p) => { mesh(new THREE.TorusGeometry(0.035, 0.018, 8, 14), '#e0a060', { pos: [0, 0.02, 0], rot: [Math.PI / 2, 0, 0], parent: r }); mesh(new THREE.TorusGeometry(0.035, 0.016, 8, 14, Math.PI * 2), p.cor, { pos: [0, 0.026, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.6], parent: r }); }, { params: { cor: ['#f06292', 'cobertura'] } });
especial('chocolate', 'Barra de chocolate.', (r) => { bx(r, '#4e342e', 0.08, 0.012, 0.16, 0, 0, 0, 0.003); for (let i = 0; i < 4; i++) bx(r, '#5d4037', 0.07, 0.004, 0.03, 0, 0.012, -0.06 + i * 0.04, 0.002); bx(r, '#c62828', 0.082, 0.014, 0.07, 0, 0, 0.05, 0.003); });

// ---------- bebidas e embalagens ----------
const EMB = {
  garrafa_agua: { desc: 'Garrafa de água', f: (r) => { cyl(r, '#81d4fa', 0.035, 0.035, 0.18, 0, 0, 0, 12); cyl(r, '#81d4fa', 0.012, 0.03, 0.04, 0, 0.18, 0, 12); cyl(r, '#1565c0', 0.013, 0.013, 0.02, 0, 0.22, 0, 10); cyl(r, '#e3f2fd', 0.036, 0.036, 0.05, 0, 0.07, 0, 12); } },
  lata_refri: { desc: 'Lata de refrigerante', cor: '#e53935', f: (r, p) => { cyl(r, p.cor, 0.033, 0.033, 0.12, 0, 0, 0, 14); cyl(r, '#bdbdbd', 0.03, 0.033, 0.01, 0, 0.12, 0, 14); } },
  caixa_suco: { desc: 'Caixinha de suco', cor: '#ff9800', f: (r, p) => { bx(r, p.cor, 0.06, 0.1, 0.04, 0, 0, 0, 0.004); bx(r, '#ffffff', 0.04, 0.03, 0.041, 0, 0.04, 0, 0.002); cyl(r, '#fafafa', 0.003, 0.003, 0.06, 0.02, 0.09, 0, 4); } },
  caixa_leite: { desc: 'Caixa de leite', f: (r) => { bx(r, '#fafafa', 0.07, 0.19, 0.07, 0, 0, 0, 0.004); mesh(new THREE.ConeGeometry(0.05, 0.04, 4), '#fafafa', { pos: [0, 0.21, 0], rot: [0, Math.PI / 4, 0], parent: r }); bx(r, '#1e88e5', 0.071, 0.05, 0.071, 0, 0.06, 0, 0.002); } },
  xicara_cafe: { desc: 'Xícara de café com pires', f: (r) => { cyl(r, '#fafafa', 0.06, 0.06, 0.008, 0, 0, 0, 14); cyl(r, '#fafafa', 0.035, 0.028, 0.055, 0, 0.008, 0, 12); cyl(r, '#4e342e', 0.032, 0.032, 0.004, 0, 0.055, 0, 12); mesh(new THREE.TorusGeometry(0.015, 0.005, 4, 8), '#fafafa', { pos: [0.04, 0.035, 0], parent: r }); } },
  copo_suco: { desc: 'Copo de suco com canudo', cor: '#ffb300', f: (r, p) => { cyl(r, '#e3f2fd', 0.035, 0.03, 0.12, 0, 0, 0, 12); cyl(r, p.cor, 0.032, 0.028, 0.09, 0, 0.005, 0, 12); cyl(r, '#e53935', 0.004, 0.004, 0.15, 0.012, 0.03, 0, 5); } },
  garrafa_suco: { desc: 'Garrafa de vidro de suco', cor: '#7cb342', f: (r, p) => { cyl(r, p.cor, 0.04, 0.04, 0.2, 0, 0, 0, 12); cyl(r, p.cor, 0.015, 0.035, 0.06, 0, 0.2, 0, 12); cyl(r, '#fafafa', 0.016, 0.016, 0.015, 0, 0.26, 0, 10); } },
  caixa_cereal: { desc: 'Caixa de cereal', cor: '#fdd835', f: (r, p) => { bx(r, p.cor, 0.19, 0.28, 0.06, 0, 0, 0, 0.004); ball(r, '#ff7043', 0.04, 0, 0.15, 0.03, [1, 1, 0.3], 1); bx(r, '#e53935', 0.15, 0.04, 0.061, 0, 0.22, 0, 0.002); } },
  lata_conserva: { desc: 'Lata de conserva', cor: '#43a047', f: (r, p) => { cyl(r, '#bdbdbd', 0.04, 0.04, 0.11, 0, 0, 0, 14); cyl(r, p.cor, 0.041, 0.041, 0.07, 0, 0.02, 0, 14); } },
  pacote_biscoito: { desc: 'Pacote de biscoito', cor: '#1e88e5', f: (r, p) => { mesh(new THREE.CapsuleGeometry(0.035, 0.16, 3, 10), p.cor, { pos: [0, 0.035, 0], rot: [Math.PI / 2, 0, 0], parent: r }); bx(r, '#ffd54f', 0.06, 0.03, 0.08, 0, 0.055, 0, 0.004); } },
  pote_iogurte: { desc: 'Pote de iogurte', f: (r) => { cyl(r, '#fafafa', 0.035, 0.03, 0.08, 0, 0, 0, 12); cyl(r, '#f48fb1', 0.036, 0.036, 0.004, 0, 0.08, 0, 12); } },
  caixa_pizza: { desc: 'Caixa de pizza', f: (r) => { bx(r, '#d7b98e', 0.36, 0.045, 0.36, 0, 0, 0, 0.005); ball(r, '#e53935', 0.06, 0, 0.046, 0, [1, 0.05, 1], 1); } },
  saco_arroz: { desc: 'Saco de arroz (5 kg)', f: (r) => { bx(r, '#fafafa', 0.22, 0.32, 0.1, 0, 0, 0, 0.03); bx(r, '#43a047', 0.18, 0.08, 0.101, 0, 0.15, 0, 0.01); } },
  pacote_macarrao: { desc: 'Pacote de macarrão', f: (r) => { bx(r, '#fff176', 0.1, 0.25, 0.04, 0, 0, 0, 0.01); bx(r, '#1565c0', 0.1, 0.06, 0.041, 0, 0.18, 0, 0.004); } },
  garrafa_termica: { desc: 'Garrafa térmica', cor: '#e53935', f: (r, p) => { cyl(r, p.cor, 0.06, 0.06, 0.26, 0, 0, 0, 12); cyl(r, '#212121', 0.045, 0.06, 0.06, 0, 0.26, 0, 12); } },
};
for (const [id, o] of Object.entries(EMB)) { const fz = (g, p) => o.f(raiz(g, p), { cor: o.cor, ...p }); register(id, { category: 'alimentos', label: id, description: `${o.desc}.`, params: { ...PE(escalaAuto(fz, 0.45)), ...(o.cor ? { cor: [o.cor, 'cor da embalagem'] } : {}) }, variants: { real: { escala: 1 }, gigante: { escala: 6 } }, make: fz }); }

// ---------- utensílios de cozinha (categoria interior) ----------
const UT = {
  talheres: ['Garfo, faca e colher', (r) => { for (const [x, c] of [[-0.03, 'garfo'], [0, 'faca'], [0.03, 'colher']]) { bx(r, '#b0bec5', 0.008, 0.004, 0.12, x, 0, 0, 0.002); if (c === 'colher') ball(r, '#b0bec5', 0.012, x, 0.004, 0.07, [1, 0.3, 1.4], 0); if (c === 'garfo') for (let k = -1; k <= 1; k++) bx(r, '#b0bec5', 0.002, 0.003, 0.03, x + k * 0.004, 0, 0.07, 0.001); if (c === 'faca') bx(r, '#cfd8dc', 0.012, 0.003, 0.06, x, 0, 0.07, 0.001); } }],
  prato: ['Prato raso', (r) => { cyl(r, '#fafafa', 0.13, 0.09, 0.022, 0, 0, 0, 18); }],
  jogo_copos: ['Jogo de copos', (r) => { for (let i = 0; i < 4; i++) cyl(r, '#e3f2fd', 0.03, 0.026, 0.1, (i % 2 - 0.5) * 0.08, 0, (Math.floor(i / 2) - 0.5) * 0.08, 10); }],
  tabua_corte: ['Tábua de corte com legumes', (r) => { bx(r, '#c49a5a', 0.4, 0.02, 0.26, 0, 0, 0, 0.01); ball(r, '#fb8c00', 0.02, -0.08, 0.035, 0, [3, 1, 1], 1); ball(r, '#e53935', 0.03, 0.08, 0.04, 0.03, [1, 0.85, 1], 1); }],
  frigideira: ['Frigideira', (r) => { cyl(r, '#37474f', 0.13, 0.11, 0.04, 0, 0, 0, 16); bx(r, '#212121', 0.025, 0.02, 0.18, 0, 0.025, -0.2, 0.008); }],
  chaleira: ['Chaleira', (r) => { ball(r, '#e53935', 0.09, 0, 0.08, 0, [1, 0.85, 1], 1); mesh(new THREE.ConeGeometry(0.015, 0.1, 6), '#e53935', { pos: [0.1, 0.1, 0], rot: [0, 0, -1], parent: r }); mesh(new THREE.TorusGeometry(0.05, 0.008, 4, 10, Math.PI), '#212121', { pos: [0, 0.15, 0], parent: r }); }],
  panela_pressao: ['Panela de pressão', (r) => { cyl(r, '#b0bec5', 0.12, 0.12, 0.16, 0, 0, 0, 16); cyl(r, '#90a4ae', 0.125, 0.125, 0.02, 0, 0.16, 0, 16); cyl(r, '#212121', 0.015, 0.015, 0.04, 0, 0.18, 0, 8); bx(r, '#212121', 0.03, 0.025, 0.14, 0, 0.16, 0.18, 0.01); }],
  torradeira: ['Torradeira', (r) => { bx(r, '#cfd8dc', 0.26, 0.17, 0.14, 0, 0, 0, 0.04); for (const x of [-0.05, 0.05]) bx(r, '#d7953b', 0.03, 0.04, 0.1, x, 0.16, 0, 0.01); }],
  batedeira: ['Batedeira', (r) => { bx(r, '#fafafa', 0.18, 0.04, 0.26, 0, 0, 0, 0.02); bx(r, '#fafafa', 0.08, 0.3, 0.08, 0, 0.04, -0.09, 0.02); bx(r, '#fafafa', 0.1, 0.1, 0.24, 0, 0.3, 0, 0.04); cyl(r, '#b0bec5', 0.09, 0.07, 0.12, 0, 0.04, 0.04, 14); }],
  rolo_massa: ['Rolo de massa', (r) => { mesh(cylinder(0.03, 0.03, 0.3, 10), '#d7b98e', { pos: [0, 0.03, 0], rot: [0, 0, Math.PI / 2], parent: r }); for (const s of [-1, 1]) mesh(cylinder(0.012, 0.012, 0.08, 6), '#a1887f', { pos: [s * 0.19, 0.03, 0], rot: [0, 0, Math.PI / 2], parent: r }); }],
  escorredor: ['Escorredor de louça', (r) => { bx(r, '#b0bec5', 0.4, 0.02, 0.25, 0, 0, 0, 0.01); for (let i = 0; i < 4; i++) cyl(r, '#fafafa', 0.11, 0.11, 0.015, -0.12 + i * 0.08, 0.13, 0, 14).rotation.set(0, 0, Math.PI / 2); }],
  jarra: ['Jarra de suco', (r) => { cyl(r, '#e3f2fd', 0.06, 0.07, 0.2, 0, 0, 0, 14); cyl(r, '#ffb300', 0.058, 0.068, 0.15, 0, 0.005, 0, 14); mesh(new THREE.TorusGeometry(0.04, 0.008, 4, 8, Math.PI), '#e3f2fd', { pos: [versaoDoCenario() >= 7 ? 0.062 : 0.075, 0.1, 0], rot: [0, 0, -Math.PI / 2], parent: r }); }], // V7.2: alça encosta na jarra
  lixeira_cozinha: ['Lixeira de pedal', (r) => { cyl(r, '#b0bec5', 0.13, 0.12, 0.4, 0, 0, 0, 14); cyl(r, '#90a4ae', 0.135, 0.135, 0.03, 0, 0.4, 0, 14); bx(r, '#424242', 0.08, 0.02, 0.06, 0, 0, 0.14, 0.008); }],
};
for (const [id, [desc, f]] of Object.entries(UT)) { const fz = (g, p) => f(raiz(g, p), p); register(id, { category: 'interior', label: id, description: `${desc} (utensílio de cozinha).`, params: { ...PE(escalaAuto(fz, 0.45)) }, variants: { real: { escala: 1 } }, make: fz }); }

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
