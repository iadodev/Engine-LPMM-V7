// V3 — casa, escola, tecnologia, natureza miúda e mobília dos interiores (escritório, recepção, hospital,
// supermercado, restaurante, fábrica). Escala real (m). Frente para +Z.

import * as THREE from 'three';
import { register, bx, cyl, ball, mesh, wheel, cylinder, versaoDoCenario } from './kit.js';
import { placaTexto } from './texto.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const TAU = Math.PI * 2;
const cl = (x) => Math.min(1, Math.max(0, x));
const sm = (x) => x * x * (3 - 2 * x);
const brilha = (cor, i = 1) => new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: i });
const vidro = (cor = '#bfe6ff', op = 0.35) => new THREE.MeshStandardMaterial({ color: cor, transparent: true, opacity: op, roughness: 0.05, depthWrite: false });
function m3(parent, geo, cor, pos = [0, 0, 0], rot = [0, 0, 0]) { return mesh(geo, cor, { pos, rot, parent }); }
function rnd(seed) { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

// ================= CASA =================
register('telefone', {
  category: 'interior', label: 'Telefone fixo', description: 'Telefone de mesa com fone e teclado.',
  params: { cor: ['#eceff1', 'cor'] },
  make(g, p) { bx(g, p.cor, 0.22, 0.07, 0.2, 0, 0, 0, 0.03); bx(g, p.cor, 0.24, 0.05, 0.07, 0, 0.08, -0.05, 0.025); for (let i = 0; i < 9; i++) bx(g, '#90a4ae', 0.03, 0.01, 0.025, -0.04 + (i % 3) * 0.04, 0.07, 0.03 + Math.floor(i / 3) * 0.03, 0.005); },
});
register('aspirador', {
  category: 'interior', label: 'Aspirador de pó', description: 'Aspirador de pó vertical (limpeza da casa).',
  params: { cor: ['#7e57c2', 'cor'] },
  make(g, p) { bx(g, p.cor, 0.3, 0.12, 0.22, 0, 0, 0.1, 0.04); cyl(g, '#424242', 0.025, 0.025, 1.0, 0, 0.1, 0, 6); bx(g, p.cor, 0.16, 0.35, 0.14, 0, 0.45, -0.02, 0.05); bx(g, '#212121', 0.18, 0.05, 0.05, 0, 1.08, 0, 0.02); },
});
register('ferro_passar', {
  category: 'interior', label: 'Ferro de passar', description: 'Ferro de passar roupa com vapor (ligado=true solta vapor).',
  params: { cor: ['#26c6da', 'cor'] },
  make(g, p) {
    const base = new THREE.Shape(); base.moveTo(-0.12, -0.07); base.lineTo(0.08, -0.07); base.lineTo(0.15, 0); base.lineTo(0.08, 0.07); base.lineTo(-0.12, 0.07); base.closePath();
    const geo = new THREE.ExtrudeGeometry(base, { depth: 0.04, bevelEnabled: false }); geo.rotateX(Math.PI / 2); geo.translate(0, 0.04, 0); m3(g, geo, '#cfd8dc');
    bx(g, p.cor, 0.22, 0.07, 0.12, -0.01, 0.04, 0, 0.03); bx(g, '#37474f', 0.16, 0.03, 0.04, -0.03, 0.14, 0, 0.01);
    if (versaoDoCenario() >= 7) for (const x of [-0.09, 0.03]) bx(g, '#37474f', 0.025, 0.035, 0.03, x, 0.108, 0, 0.004); // V7.2: a alça tem pés
  },
});
register('ventilador', {
  category: 'interior', label: 'Ventilador de pé', description: 'Ventilador de pé com hélice girando e cabeça oscilando (ligado=true).',
  params: { ligado: [true, 'gira e oscila'], cor: ['#eceff1', 'cor'] },
  make(g, p) {
    cyl(g, p.cor, 0.22, 0.24, 0.05, 0, 0, 0, 16); cyl(g, '#bdbdbd', 0.02, 0.02, 1.1, 0, 0.05, 0, 6);
    const cab = new THREE.Group(); cab.position.y = 1.2; g.add(cab);
    ball(cab, p.cor, 0.08, 0, 0, -0.08, [1, 1, 1.4], 1);
    const v7 = versaoDoCenario() >= 7; // V7.2: hélice encostada no motor e grade na hélice
    const grade = m3(cab, new THREE.TorusGeometry(0.24, 0.008, 4, 24), '#9e9e9e', [0, 0, v7 ? 0.045 : 0.06]); void grade;
    const helice = new THREE.Group(); helice.position.z = v7 ? 0.035 : 0.05; cab.add(helice);
    for (let i = 0; i < 3; i++) { const pa = bx(helice, '#81d4fa', 0.09, 0.2, 0.01, 0, 0.02, 0, 0.01); pa.rotation.z = (i / 3) * TAU; pa.position.set(Math.sin((i / 3) * TAU) * -0.1, Math.cos((i / 3) * TAU) * 0.1, 0); }
    g.userData.update = (t) => { if (!p.ligado) return; helice.rotation.z = t * 25; cab.rotation.y = Math.sin(t * 0.6) * 0.6; };
    g.userData.mexem = [cab, helice]; // V7.1: o resto funde em lote
  },
});
register('luminaria', {
  category: 'interior', label: 'Luminária de mesa', description: 'Luminária articulada de mesa, acesa (estudo, escritório).',
  params: { cor: ['#ffb300', 'cor'], acesa: [true, 'acesa'] },
  make(g, p) {
    cyl(g, p.cor, 0.09, 0.1, 0.03, 0, 0, 0, 12); const b1 = cyl(g, '#424242', 0.012, 0.012, 0.32, 0, 0.03, 0, 6); b1.rotation.z = 0.3; b1.position.set(-0.05, 0.18, 0);
    const b2 = cyl(g, '#424242', 0.012, 0.012, 0.28, 0, 0, 0, 6); b2.rotation.z = -0.9; b2.position.set(0.05, 0.4, 0);
    const cup = m3(g, new THREE.ConeGeometry(0.08, 0.12, 12, 1, true), p.cor, [0.18, 0.45, 0], [0, 0, 2.2]); cup.material = new THREE.MeshStandardMaterial({ color: p.cor, side: THREE.DoubleSide });
    if (p.acesa) { m3(g, new THREE.SphereGeometry(0.03, 8, 6), '#fff8e1', [0.2, 0.42, 0]).material = brilha('#fff3c4', 2); const l = new THREE.PointLight('#ffe9b0', 0.8, 2.5, 1.6); l.position.set(0.22, 0.38, 0); g.add(l); }
  },
});
const PLANTAS = {
  costela: (g, r) => { for (let i = 0; i < 9; i++) { const f = mesh(new THREE.CircleGeometry(0.16, 8), i % 2 ? '#2e7d32' : '#388e3c', { parent: g }); f.position.set(Math.cos(i * 0.7) * 0.15, 0.45 + r() * 0.5, Math.sin(i * 0.7) * 0.15); f.rotation.set(-0.8 + r() * 0.4, i * 0.7, 0); f.scale.set(1, 1.3, 1); } },
  palmeirinha: (g, r) => { for (let i = 0; i < 8; i++) { const f = mesh(new THREE.ConeGeometry(0.07, 0.8, 3), i % 2 ? '#43a047' : '#66bb6a', { parent: g }); f.scale.z = 0.3; f.position.set(0, 0.7, 0); f.rotation.set(0.6 + r() * 0.3, (i / 8) * TAU, 0); f.translateY(0.3); } },
  flor: (g) => { cyl(g, '#558b2f', 0.01, 0.01, 0.4, 0, 0.3, 0, 5); for (let i = 0; i < 6; i++) ball(g, '#f06292', 0.05, Math.cos(i) * 0.06, 0.72, Math.sin(i) * 0.06, [1, 0.5, 1], 0); ball(g, '#fdd835', 0.04, 0, 0.73, 0, [1, 1, 1], 0); },
  cacto: (g) => { cyl(g, '#4f8f3a', 0.09, 0.09, 0.45, 0, 0.3, 0, 8); ball(g, '#4f8f3a', 0.09, 0, 0.75, 0, [1, 0.6, 1], 1); },
  suculenta: (g) => { for (let i = 0; i < 10; i++) { const f = ball(g, i % 2 ? '#81c784' : '#a5d6a7', 0.06, Math.cos(i) * 0.07, 0.34, Math.sin(i) * 0.07, [0.6, 0.4, 1.3], 0); f.rotation.y = i; } },
};
register('planta_vaso', {
  category: 'interior', label: 'Planta em vaso', description: 'Planta decorativa em vaso: costela (costela-de-adão), palmeirinha, flor, cacto, suculenta.',
  params: { tipo: ['costela', 'costela | palmeirinha | flor | cacto | suculenta'], vaso: ['#d7a17a', 'cor do vaso'], escala: [1, 'tamanho'] },
  variants: { palmeirinha: { tipo: 'palmeirinha' }, flor: { tipo: 'flor' }, cacto: { tipo: 'cacto' }, suculenta: { tipo: 'suculenta' } },
  make(g, p) { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); cyl(r, p.vaso, 0.2, 0.15, 0.32, 0, 0, 0, 12); cyl(r, '#5d4037', 0.18, 0.18, 0.02, 0, 0.3, 0, 12); (PLANTAS[p.tipo] || PLANTAS.costela)(r, rnd(p.tipo.length)); },
});
register('cortina', {
  category: 'interior', label: 'Cortina', description: 'Cortina com pregas em trilho (para janelas), balançando de leve.',
  params: { cor: ['#ffcc80', 'cor'], largura: [1.8, 'largura'], altura: [2.4, 'altura'] },
  make(g, p) {
    cyl(g, '#8d6e63', 0.02, 0.02, p.largura + 0.3, 0, 0, 0, 6).rotation.z = Math.PI / 2; g.children[g.children.length - 1].position.set(0, p.altura + 0.05, 0);
    const partes = [];
    for (const s of [-1, 1]) { const lado = new THREE.Group(); lado.position.set(s * p.largura * 0.32, p.altura, 0); g.add(lado); for (let i = 0; i < 4; i++) { const prega = bx(lado, p.cor, 0.12, p.altura - 0.05, 0.05, (i - 1.5) * 0.11, -p.altura + 0.05, (i % 2) * 0.04, 0.02); void prega; } partes.push(lado); }
    g.userData.update = (t) => partes.forEach((l, i) => { l.rotation.x = Math.sin(t * 0.9 + i) * 0.02; });
    g.userData.mexem = partes;
  },
});
const TEMAS = { paisagem: ['#81d4fa', '#66bb6a', '#fff59d'], comida: ['#ffe0b2', '#e53935', '#ffb300'], abstrato: ['#7e57c2', '#26c6da', '#ff7043'], familia: ['#ffe0b2', '#8d6e63', '#64b5f6'] };
register('quadro', {
  category: 'interior', label: 'Quadro', description: 'Quadro de parede com moldura: paisagem, comida, abstrato, familia.',
  params: { tema: ['paisagem', 'paisagem | comida | abstrato | familia'], largura: [0.9, 'largura'], altura: [0.65, 'altura'] },
  make(g, p) {
    const c = TEMAS[p.tema] || TEMAS.paisagem;
    bx(g, '#5d4037', p.largura, p.altura, 0.04, 0, 0, 0, 0.01); bx(g, c[0], p.largura * 0.86, p.altura * 0.84, 0.045, 0, p.altura * 0.08, 0, 0.005);
    if (p.tema === 'paisagem') { ball(g, c[1], p.largura * 0.3, -p.largura * 0.15, p.altura * 0.25, 0.03, [1, 0.5, 0.05], 1); ball(g, c[2], p.largura * 0.07, p.largura * 0.25, p.altura * 0.7, 0.03, [1, 1, 0.2], 0); }
    else if (p.tema === 'comida') { ball(g, c[1], p.largura * 0.15, 0, p.altura * 0.45, 0.03, [1, 1, 0.2], 1); ball(g, c[2], p.largura * 0.1, p.largura * 0.2, p.altura * 0.4, 0.03, [1, 1, 0.2], 0); }
    else for (let i = 0; i < 3; i++) bx(g, c[i], p.largura * 0.2, p.altura * 0.3, 0.05, (i - 1) * p.largura * 0.25, p.altura * (0.2 + i * 0.12), 0.01, 0.01);
  },
});
register('poltrona', {
  category: 'interior', label: 'Poltrona', description: 'Poltrona estofada de um lugar.',
  params: { cor: ['#ef6c00', 'cor'] },
  make(g, p) { bx(g, p.cor, 0.85, 0.42, 0.8, 0, 0, 0, 0.08); bx(g, p.cor, 0.85, 0.5, 0.2, 0, 0.42, -0.3, 0.08); for (const s of [-1, 1]) bx(g, p.cor, 0.16, 0.25, 0.8, s * 0.36, 0.42, 0, 0.06); bx(g, '#fff3e0', 0.52, 0.1, 0.55, 0, 0.42, 0.05, 0.05); },
});
register('cesta_frutas', {
  category: 'interior', label: 'Cesta de frutas', description: 'Cesta de palha com frutas variadas (alimentação saudável).',
  params: {},
  make(g) { cyl(g, '#c8a165', 0.2, 0.14, 0.12, 0, 0, 0, 14); const cores = ['#e53935', '#fb8c00', '#fdd835', '#7cb342', '#8e24aa']; for (let i = 0; i < 7; i++) ball(g, cores[i % 5], 0.055, Math.cos(i * 0.9) * 0.1, 0.16 + (i > 4 ? 0.06 : 0), Math.sin(i * 0.9) * 0.1, [1, 1, 1], 1); bx(g, '#fdd835', 0.22, 0.04, 0.05, 0.02, 0.2, 0, 0.02).rotation.z = 0.3; },
});
register('cafeteira', {
  category: 'interior', label: 'Cafeteira', description: 'Cafeteira elétrica com jarra de café e luz acesa.',
  params: { cor: ['#263238', 'cor'] },
  make(g, p) { bx(g, p.cor, 0.22, 0.34, 0.22, 0, 0, -0.02, 0.03); bx(g, p.cor, 0.22, 0.06, 0.26, 0, 0.34, 0, 0.02); const j = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.14, 12), vidro('#e3f2fd', 0.5)); j.position.set(0, 0.1, 0.06); g.add(j); cyl(g, '#4e342e', 0.07, 0.075, 0.07, 0, 0.04, 0.06, 12); ball(g, '#ff5252', 0.012, 0.08, 0.05, 0.12, [1, 1, 1], 0).material = brilha('#ff1744', 2); },
});

// ================= ESCOLA (material escolar, em escala real; use "escala" para ampliar em close) =================
register('estojo', { category: 'escola', label: 'Estojo', description: 'Estojo escolar de zíper.', params: { cor: ['#ab47bc', 'cor'], escala: [1, 'tamanho'] }, make(g, p) { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); bx(r, p.cor, 0.22, 0.06, 0.08, 0, 0, 0, 0.03); bx(r, '#fdd835', 0.2, 0.01, 0.005, 0, 0.06, 0, 0.002); } });
register('lapis', { category: 'escola', label: 'Lápis', description: 'Lápis amarelo com borracha na ponta (deitado).', params: { cor: ['#fdd835', 'cor'], escala: [1, 'tamanho'] }, make(g, p) { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); const c = cyl(r, p.cor, 0.004, 0.004, 0.16, 0, 0, 0, 6); c.rotation.z = Math.PI / 2; c.position.set(0, 0.004, 0); const ponta = m3(r, new THREE.ConeGeometry(0.004, 0.02, 6), '#e6c28a', [0.09, 0.004, 0], [0, 0, -Math.PI / 2]); void ponta; const b = cyl(r, '#f48fb1', 0.0042, 0.0042, 0.012, 0, 0, 0, 6); b.rotation.z = Math.PI / 2; b.position.set(-0.086, 0.004, 0); } });
register('caneta', { category: 'escola', label: 'Caneta', description: 'Caneta esferográfica com tampa.', params: { cor: ['#1e88e5', 'cor da tinta'], escala: [1, 'tamanho'] }, make(g, p) { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); const c = cyl(r, '#eceff1', 0.004, 0.004, 0.14, 0, 0, 0, 8); c.rotation.z = Math.PI / 2; c.position.set(0, 0.004, 0); const t = cyl(r, p.cor, 0.0048, 0.0048, 0.04, 0, 0, 0, 8); t.rotation.z = Math.PI / 2; t.position.set(0.05, 0.0048, 0); } });
register('borracha', { category: 'escola', label: 'Borracha', description: 'Borracha escolar branca e azul.', params: { escala: [1, 'tamanho'] }, make(g, p) { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); bx(r, '#ffffff', 0.04, 0.012, 0.02, -0.01, 0, 0, 0.003); bx(r, '#1e88e5', 0.02, 0.0125, 0.0205, 0.02, 0, 0, 0.003); } });
register('regua', { category: 'escola', label: 'Régua', description: 'Régua de 30 cm com marcações.', params: { cor: ['#fff59d', 'cor'], escala: [1, 'tamanho'] }, make(g, p) { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); bx(r, p.cor, 0.3, 0.003, 0.035, 0, 0, 0, 0.001); for (let i = 0; i <= 30; i++) bx(r, '#424242', 0.001, 0.0005, i % 5 ? 0.006 : 0.012, -0.145 + i * 0.0097, 0.003, -0.01, 0); } });
register('caderno', { category: 'escola', label: 'Caderno', description: 'Caderno espiral (aberto=true mostra as linhas).', params: { cor: ['#e53935', 'capa'], aberto: [false, 'aberto'], escala: [1, 'tamanho'] }, make(g, p) { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); if (p.aberto) { for (const s of [-1, 1]) { bx(r, '#ffffff', 0.2, 0.01, 0.28, s * 0.105, 0, 0, 0.002); for (let i = 0; i < 9; i++) bx(r, '#90caf9', 0.18, 0.0005, 0.002, s * 0.105, 0.01, -0.11 + i * 0.028, 0); } } else { bx(r, p.cor, 0.2, 0.015, 0.28, 0, 0, 0, 0.004); for (let i = 0; i < 12; i++) ball(r, '#9e9e9e', 0.006, -0.1, 0.012, -0.12 + i * 0.022, [1, 1, 1], 0); } } });
register('calculadora', { category: 'escola', label: 'Calculadora', description: 'Calculadora com visor (texto = número no visor).', params: { texto: ['3,14', 'número no visor'], escala: [1, 'tamanho'] }, make(g, p) { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); bx(r, '#37474f', 0.09, 0.012, 0.15, 0, 0, 0, 0.006); bx(r, '#c5e1a5', 0.075, 0.002, 0.035, 0, 0.012, -0.05, 0.001); placaTexto(r, p.texto, 0.07, 0.03, { cor: '#1b1b1b', pos: [0, 0.0145, -0.05], rot: [-Math.PI / 2, 0, 0] }); for (let i = 0; i < 16; i++) bx(r, i % 4 === 3 ? '#ff9800' : '#cfd8dc', 0.016, 0.004, 0.014, -0.027 + (i % 4) * 0.018, 0.012, -0.012 + Math.floor(i / 4) * 0.02, 0.002); } });

// ================= TECNOLOGIA =================
register('camera', {
  category: 'tecnologia', label: 'Câmera', description: 'Câmera: seguranca (de parede, com LED piscando) ou foto (fotográfica com lente).',
  params: { tipo: ['seguranca', 'seguranca | foto'] }, variants: { foto: { tipo: 'foto' } },
  make(g, p) {
    if (p.tipo === 'foto') { bx(g, '#212121', 0.14, 0.09, 0.07, 0, 0, 0, 0.015); cyl(g, '#424242', 0.035, 0.035, 0.07, 0, 0.045, 0.035, 14).rotation.x = Math.PI / 2; m3(g, new THREE.CircleGeometry(0.028, 14), '#4fc3f7', [0, 0.045, 0.1]); bx(g, '#9e9e9e', 0.03, 0.015, 0.02, 0.04, 0.09, 0, 0.004); return; }
    (versaoDoCenario() >= 7 ? bx(g, '#eceff1', 0.06, 0.3, 0.08, 0, 2.2, -0.09, 0.01) : bx(g, '#eceff1', 0.06, 0.3, 0.06, 0, 2.2, -0.1, 0.01)); /* V7.2: suporte vai até a cabeça (sem passar da parede) */ const cab = new THREE.Group(); cab.position.set(0, 2.45, 0); g.add(cab);
    bx(cab, '#eceff1', 0.12, 0.1, 0.28, 0, -0.05, 0.08, 0.03); m3(cab, new THREE.CircleGeometry(0.035, 12), '#212121', [0, 0, 0.225]);
    const led = ball(cab, '#ff1744', 0.012, 0.04, 0.03, 0.22, [1, 1, 1], 0); led.material = brilha('#ff1744', 2);
    g.userData.update = (t) => { cab.rotation.y = Math.sin(t * 0.4) * 0.6; led.visible = Math.floor(t * 2) % 2 === 0; };
  },
});
register('antena', {
  category: 'tecnologia', label: 'Antena', description: 'Antena de rádio/TV em torre treliçada com luz de aviso piscando e ondas (combine com fluxo "sinal").',
  params: { altura: [12, 'altura (m)'] },
  make(g, p) {
    const n = Math.round(p.altura / 1.5);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; cyl(g, '#e53935', 0.04, 0.04, p.altura, Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, 5); }
    for (let k = 0; k < n; k++) { const y = (k + 0.5) * (p.altura / n); m3(g, new THREE.TorusGeometry(0.5, 0.02, 3, 3), k % 2 ? '#e53935' : '#ffffff', [0, y, 0], [Math.PI / 2, 0, 0]); }
    for (const s of [-1, 1]) bx(g, '#bdbdbd', 1.2, 0.1, 0.05, s * 0.4, p.altura - 1.5, 0, 0.01);
    if (versaoDoCenario() >= 7) cyl(g, '#bdbdbd', 0.04, 0.04, 1.65, 0, p.altura - 1.5, 0, 6); // V7.2: mastro central segura a luz e as barras
    const luz = ball(g, '#ff1744', 0.12, 0, p.altura + 0.1, 0, [1, 1, 1], 1); luz.material = brilha('#ff1744', 1.5);
    g.userData.update = (t) => { luz.material.emissiveIntensity = Math.sin(t * 3) > 0 ? 2.5 : 0.2; };
  },
});
register('placa_eletronica', {
  category: 'tecnologia', label: 'Placa eletrônica', description: 'Placa de circuito (PCB) com chips, trilhas douradas e LEDs piscando.',
  params: { tamanho: [0.4, 'largura (m)'] },
  make(g, p) {
    const k = p.tamanho / 0.4; const r = new THREE.Group(); r.scale.setScalar(k); g.add(r);
    bx(r, '#2e7d32', 0.4, 0.016, 0.28, 0, 0, 0, 0.004);
    for (let i = 0; i < 9; i++) bx(r, '#d4a62a', 0.004, 0.0005, 0.2, -0.17 + i * 0.03, 0.016, 0.02, 0);
    bx(r, '#212121', 0.08, 0.012, 0.08, -0.06, 0.016, -0.02, 0.003); bx(r, '#212121', 0.05, 0.01, 0.03, 0.09, 0.016, 0.06, 0.003); bx(r, '#37474f', 0.06, 0.03, 0.03, 0.12, 0.016, -0.09, 0.003);
    for (let i = 0; i < 8; i++) { bx(r, '#bdbdbd', 0.004, 0.006, 0.01, -0.095 + i * 0.01, 0.016, 0.025, 0); bx(r, '#bdbdbd', 0.004, 0.006, 0.01, -0.095 + i * 0.01, 0.016, -0.065, 0); }
    for (let i = 0; i < 3; i++) cyl(r, ['#1e88e5', '#fdd835', '#8d6e63'][i], 0.008, 0.008, 0.025, 0.05 + i * 0.03, 0.016, -0.03, 8);
    const leds = ['#ff1744', '#00e676', '#2979ff'].map((c, i) => { const l = ball(r, c, 0.006, -0.16 + i * 0.02, 0.022, 0.11, [1, 1, 1], 0); l.material = brilha(c, 2); return l; });
    g.userData.update = (t) => leds.forEach((l, i) => { l.visible = Math.sin(t * (3 + i * 1.7) + i) > -0.2; });
  },
});
register('impressora', {
  category: 'tecnologia', label: 'Impressora', description: 'Impressora de escritório soltando uma folha (etapa 0..1 = folha saindo).',
  params: { progress: [0.6, 'folha saindo 0..1'] },
  make(g, p) {
    bx(g, '#eceff1', 0.45, 0.2, 0.36, 0, 0, 0, 0.03); bx(g, '#b0bec5', 0.38, 0.02, 0.1, 0, 0.2, -0.1, 0.01); bx(g, '#37474f', 0.1, 0.01, 0.06, 0.15, 0.2, 0.1, 0.005);
    const folha = bx(g, '#ffffff', 0.21, 0.004, 0.297, 0, 0.11, 0.1, 0.001);
    const set = (q) => { folha.position.z = 0.03 + sm(cl(q)) * 0.2; };
    set(p.progress); g.userData.setProgress = set;
  },
});

// ================= MOBÍLIA DOS INTERIORES =================
register('cadeira_escritorio', {
  category: 'interior', label: 'Cadeira de escritório', description: 'Cadeira giratória com rodinhas e encosto.',
  params: { cor: ['#263238', 'cor'] },
  make(g, p) {
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; const b = bx(g, '#424242', 0.03, 0.03, 0.3, Math.sin(a) * 0.13, 0.05, Math.cos(a) * 0.13, 0.01); b.rotation.y = a; ball(g, '#212121', 0.03, Math.sin(a) * 0.28, 0.03, Math.cos(a) * 0.28, [1, 1, 1], 0); }
    cyl(g, '#616161', 0.025, 0.025, 0.35, 0, 0.08, 0, 8); bx(g, p.cor, 0.48, 0.07, 0.46, 0, 0.43, 0, 0.03); bx(g, p.cor, 0.44, 0.55, 0.06, 0, 0.52, -0.22, 0.04);
  },
});
register('balcao', {
  category: 'interior', label: 'Balcão', description: 'Balcão de atendimento (recepção, loja, bar) com tampo e letreiro opcional.',
  params: { largura: [3, 'largura'], cor: ['#5d4037', 'cor'], tampo: ['#eceff1', 'cor do tampo'], texto: ['', 'texto na frente'] },
  make(g, p) { bx(g, p.cor, p.largura, 1.05, 0.7, 0, 0, 0, 0.03); bx(g, p.tampo, p.largura + 0.1, 0.05, 0.8, 0, 1.05, 0, 0.01); if (p.texto) placaTexto(g, p.texto, Math.min(2.4, p.largura * 0.7), 0.3, { cor: '#ffd54f', pos: [0, 0.65, 0.36] }); },
});
register('cama_hospital', {
  category: 'interior', label: 'Cama de hospital', description: 'Cama hospitalar com cabeceira elevada, grades e rodinhas.',
  params: { cor: ['#e3f2fd', 'lençol'] },
  make(g, p) {
    for (const [x, z] of [[-0.45, -0.95], [0.45, -0.95], [-0.45, 0.95], [0.45, 0.95]]) { cyl(g, '#9e9e9e', 0.025, 0.025, 0.5, x, 0.06, z, 6); ball(g, '#424242', 0.05, x, 0.05, z, [1, 1, 1], 0); }
    bx(g, '#b0bec5', 1.0, 0.1, 2.05, 0, 0.55, 0, 0.02); bx(g, p.cor, 0.95, 0.14, 1.95, 0, 0.65, 0, 0.05);
    const enc = bx(g, p.cor, 0.95, 0.12, 0.8, 0, 0, 0, 0.05); enc.rotation.x = -0.5; enc.position.set(0, 0.85, -0.65);
    ball(g, '#ffffff', 0.2, 0, 0.98, -0.75, [1.6, 0.5, 1], 1);
    bx(g, '#90a4ae', 1.0, 0.6, 0.05, 0, 0.55, -1.05, 0.02); for (const s of [-1, 1]) bx(g, '#cfd8dc', 0.03, versaoDoCenario() >= 7 ? 0.29 : 0.22, 0.9, s * 0.5, versaoDoCenario() >= 7 ? 0.65 : 0.72, -0.2, 0.01); // V7.2: grade apoiada no estrado
  },
});
register('monitor_cardiaco', {
  category: 'interior', label: 'Monitor cardíaco', description: 'Monitor de sinais vitais com linha do eletrocardiograma andando e número dos batimentos (bpm).',
  params: { bpm: [72, 'batimentos por minuto'] },
  make(g, p) {
    cyl(g, '#9e9e9e', 0.02, 0.02, 1.3, 0, 0, 0, 6); for (let i = 0; i < 4; i++) { const pe = bx(g, '#757575', 0.03, 0.03, 0.3, 0, 0, 0, 0.01); pe.rotation.y = (i / 4) * TAU; pe.position.set(Math.sin((i / 4) * TAU) * 0.12, 0.02, Math.cos((i / 4) * TAU) * 0.12); }
    bx(g, '#37474f', 0.5, 0.36, 0.12, 0, 1.3, 0, 0.03); m3(g, new THREE.PlaneGeometry(0.44, 0.3), '#0b1e12', [0, 1.48, 0.061]);
    placaTexto(g, String(p.bpm), 0.12, 0.08, { cor: '#00e676', pos: [0.15, 1.58, 0.064] });
    // ECG: linha feita de segmentos que acompanham o batimento
    const N = 40; const pos = new Float32Array(N * 3); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const linha = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#00e676' })); linha.position.set(-0.2, 1.45, 0.063); g.add(linha);
    const ecg = (x) => { const f = ((x % 1) + 1) % 1; return f > 0.42 && f < 0.46 ? (f - 0.42) * 2.4 : f > 0.46 && f < 0.5 ? 0.096 - (f - 0.46) * 4.2 : f > 0.5 && f < 0.53 ? -0.072 + (f - 0.5) * 2.4 : f > 0.62 && f < 0.72 ? Math.sin(((f - 0.62) / 0.1) * Math.PI) * 0.02 : 0; };
    g.userData.update = (t) => { const ciclo = p.bpm / 60; for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 0.38; pos.set([x, ecg(t * ciclo - (1 - i / (N - 1)) * 1.5), 0], i * 3); } geo.attributes.position.needsUpdate = true; };
    g.userData.mexem = [linha];
  },
});
register('suporte_soro', {
  category: 'interior', label: 'Suporte de soro', description: 'Suporte com bolsa de soro e mangueira (hospital).',
  params: {},
  make(g) { cyl(g, '#bdbdbd', 0.015, 0.015, 1.9, 0, 0, 0, 6); for (let i = 0; i < 4; i++) { const pe = bx(g, '#9e9e9e', 0.03, 0.03, 0.32, 0, 0, 0, 0.01); pe.rotation.y = (i / 4) * TAU + 0.4; pe.position.set(Math.sin((i / 4) * TAU + 0.4) * 0.14, 0.02, Math.cos((i / 4) * TAU + 0.4) * 0.14); } const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.05), vidro('#e1f5fe', 0.7)); b.position.set(0.12, 1.72, 0); g.add(b); cyl(g, '#e0e0e0', 0.004, 0.004, versaoDoCenario() >= 7 ? 0.92 : 0.9, 0.12, 0.7, 0, 4); if (versaoDoCenario() >= 7) { bx(g, '#bdbdbd', 0.14, 0.015, 0.015, 0.07, 1.86, 0, 0.004); cyl(g, '#bdbdbd', 0.005, 0.005, 0.05, 0.12, 1.82, 0, 4); } } }); // V7.2: braço e gancho seguram a bolsa
register('cortina_hospital', {
  category: 'interior', label: 'Cortina de hospital', description: 'Divisória de cortina em trilho entre leitos.',
  params: { cor: ['#80cbc4', 'cor'], largura: [2.2, 'largura'] },
  make(g, p) { bx(g, '#b0bec5', p.largura, 0.04, 0.04, 0, 2.3, 0, 0.01); for (let i = 0; i < 10; i++) bx(g, p.cor, p.largura / 10, 1.9, 0.05, -p.largura / 2 + (i + 0.5) * (p.largura / 10), 0.3, (i % 2) * 0.05, 0.02); },
});
register('prateleira_mercado', {
  category: 'interior', label: 'Gôndola de supermercado', description: 'Gôndola de dois lados com produtos coloridos (latas, caixas, garrafas).',
  params: { comprimento: [4, 'comprimento (m, ao longo de Z)'], seed: [1, 'variação dos produtos'] },
  make(g, p) {
    const r = rnd(p.seed + 3); const L = p.comprimento;
    bx(g, '#eceff1', 0.9, 1.8, L, 0, 0, 0, 0.02); bx(g, '#ffb300', 0.95, 0.15, L + 0.05, 0, 1.8, 0, 0.02);
    const cores = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#fb8c00', '#8e24aa', '#ffffff', '#795548'];
    for (const s of [-1, 1]) for (let nivel = 0; nivel < 4; nivel++) {
      const y = 0.12 + nivel * 0.42; bx(g, '#cfd8dc', 0.42, 0.03, L, s * 0.25, y, 0, 0.005);
      let z = -L / 2 + 0.1;
      while (z < L / 2 - 0.15) { const tipo = r(); const cor = cores[Math.floor(r() * cores.length)] ?? '#ffffff'; /* semente negativa (fundos.js) sorteia índice < 0: branco, que já era o padrão */ const w = tipo < 0.4 ? 0.1 : 0.18; if (tipo < 0.4) cyl(g, cor, 0.045, 0.045, 0.14, s * 0.3, y + 0.03, z + w / 2, 8); else if (tipo < 0.75) bx(g, cor, 0.25, 0.28, w - 0.02, s * 0.3, y + 0.03, z + w / 2, 0.01); else { cyl(g, cor, 0.04, 0.045, 0.24, s * 0.3, y + 0.03, z + w / 2, 8); cyl(g, '#eceff1', 0.015, 0.015, 0.06, s * 0.3, y + 0.27, z + w / 2, 6); } z += w; }
    }
  },
});
register('carrinho_compras', {
  category: 'interior', label: 'Carrinho de compras', description: 'Carrinho de supermercado com produtos dentro.',
  params: { cheio: [true, 'com produtos'] },
  make(g, p) {
    for (const [x, z] of [[-0.22, -0.3], [0.22, -0.3], [-0.22, 0.3], [0.22, 0.3]]) wheel(g, x, 0.06, z, 0.05, 0.03);
    const v7 = versaoDoCenario() >= 7; // V7.2: chassi nas rodas, cesto em hastes e alça no cesto (nada solto)
    bx(g, '#9e9e9e', 0.5, 0.03, 0.7, 0, v7 ? 0.11 : 0.12, 0, 0.01);
    if (v7) for (const [x, z] of [[-0.25, -0.35], [0.25, -0.35], [-0.25, 0.35], [0.25, 0.35]]) cyl(g, '#9e9e9e', 0.012, 0.012, 0.26, x, 0.14, z, 6);
    const cesto = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.8, 4, 3, 5), new THREE.MeshStandardMaterial({ color: '#b0bec5', wireframe: true })); cesto.position.set(0, 0.62, 0); g.add(cesto);
    cyl(g, '#e53935', 0.02, 0.02, 0.56, 0, 0, 0, 6).rotation.z = Math.PI / 2; g.children[g.children.length - 1].position.set(0, v7 ? 0.86 : 0.95, v7 ? -0.42 : -0.45);
    if (p.cheio) { const cores = ['#e53935', '#fdd835', '#43a047', '#1e88e5', '#fb8c00']; for (let i = 0; i < 6; i++) bx(g, cores[i % 5], 0.15, 0.2, 0.12, -0.15 + (i % 3) * 0.15, 0.42, -0.2 + Math.floor(i / 3) * 0.3, 0.01); }
  },
});
register('caixa_mercado', {
  category: 'interior', label: 'Caixa do mercado', description: 'Caixa de supermercado com esteira andando, tela e registradora.',
  params: {},
  make(g) {
    bx(g, '#eceff1', 0.9, 0.9, 2.2, 0, 0, 0, 0.03);
    const esteira = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.4), new THREE.MeshStandardMaterial({ color: '#212121' })); esteira.rotation.x = -Math.PI / 2; esteira.position.set(0, 0.905, -0.3); g.add(esteira);
    const faixas = []; for (let i = 0; i < 6; i++) { const f = bx(g, '#424242', 0.6, 0.004, 0.03, 0, 0.905, 0, 0); faixas.push(f); }
    bx(g, '#263238', 0.35, 0.25, 0.25, 0.1, 0.9, 0.75, 0.03); m3(g, new THREE.PlaneGeometry(0.3, 0.18), '#4fc3f7', [0.1, 1.27, 0.75], [-0.4, Math.PI, 0]).material = brilha('#4fc3f7', 0.6);
    cyl(g, '#9e9e9e', 0.02, 0.02, 0.5, -0.35, 0.9, 0.9, 6); bx(g, '#e53935', 0.2, 0.2, 0.04, -0.35, 1.45, 0.9, 0.01);
    for (const [x, z, c] of [[0.1, -0.5, '#fdd835'], [-0.15, -0.2, '#43a047']]) bx(g, c, 0.16, 0.12, 0.12, x, 0.91, z, 0.01);
    g.userData.update = (t) => faixas.forEach((f, i) => { f.position.z = -1.0 + (((i / 6) * 1.4 + t * 0.3) % 1.4); });
    g.userData.mexem = faixas;
  },
});
register('freezer_mercado', {
  category: 'interior', label: 'Freezer de supermercado', description: 'Geladeira vertical com portas de vidro, luz fria e produtos.',
  params: { comprimento: [4, 'comprimento (m)'] },
  make(g, p) {
    const L = p.comprimento; bx(g, '#eceff1', L, 2.1, 0.8, 0, 0, 0, 0.03); bx(g, '#1e88e5', L, 0.2, 0.82, 0, 2.0, 0, 0.02);
    const cores = ['#e53935', '#fdd835', '#ffffff', '#43a047', '#8e24aa'];
    for (let n = 0; n < 4; n++) for (let i = 0; i < Math.floor(L / 0.25); i++) bx(g, cores[(i + n) % 5], 0.18, 0.28, 0.3, -L / 2 + 0.15 + i * 0.25, 0.15 + n * 0.45, 0.05, 0.01);
    const v = new THREE.Mesh(new THREE.BoxGeometry(L - 0.1, 1.85, 0.03), new THREE.MeshStandardMaterial({ color: '#e1f5fe', transparent: true, opacity: 0.3, emissive: '#b3e5fc', emissiveIntensity: 0.3, depthWrite: false })); v.position.set(0, 1.05, 0.41); g.add(v);
    for (let i = 1; i < Math.ceil(L / 1); i++) bx(g, '#cfd8dc', 0.04, 1.85, 0.04, -L / 2 + i * (L / Math.ceil(L / 1)), 0.12, 0.42, 0.01);
  },
});
register('banca_frutas', {
  category: 'interior', label: 'Banca de frutas', description: 'Banca de feira/hortifrúti com caixotes de frutas e verduras.',
  params: {},
  make(g) {
    bx(g, '#8d6e63', 2.2, 0.8, 1.0, 0, 0, 0, 0.02);
    const cores = ['#e53935', '#fb8c00', '#fdd835', '#7cb342', '#8e24aa', '#43a047'];
    for (let i = 0; i < 6; i++) { const x = -0.75 + (i % 3) * 0.75; const z = i < 3 ? -0.22 : 0.25; const y = i < 3 ? 0.95 : 0.85; bx(g, '#c8a165', 0.65, 0.15, 0.42, x, y - 0.15, z, 0.01); for (let k = 0; k < 7; k++) ball(g, cores[i], 0.06, x - 0.2 + (k % 4) * 0.13, y + 0.02, z - 0.08 + Math.floor(k / 4) * 0.14, [1, 1, 1], 1); }
  },
});
register('mesa_restaurante', {
  category: 'interior', label: 'Mesa de restaurante', description: 'Mesa com toalha xadrez, pratos com comida, copos e vaso de flor.',
  params: { toalha: ['#e53935', 'cor da toalha'] },
  make(g, p) {
    cyl(g, '#5d4037', 0.06, 0.08, 0.74, 0, 0, 0, 8); cyl(g, '#5d4037', 0.3, 0.32, 0.03, 0, 0, 0, 12);
    bx(g, '#ffffff', 1.0, 0.03, 0.8, 0, 0.74, 0, 0.01); bx(g, p.toalha, 1.04, 0.2, 0.84, 0, 0.58, 0, 0.01);
    for (const s of [-1, 1]) { cyl(g, '#ffffff', 0.13, 0.11, 0.02, s * 0.3, 0.77, 0, 16); ball(g, s > 0 ? '#ffb300' : '#7cb342', 0.07, s * 0.3, 0.8, 0, [1, 0.45, 1], 1); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.12, 10), vidro('#e1f5fe', 0.5)); c.position.set(s * 0.32, 0.83, 0.25 * s); g.add(c); }
    cyl(g, '#4fc3f7', 0.04, 0.035, 0.12, 0, 0.77, 0, 8); ball(g, '#f06292', 0.05, 0, 0.95, 0, [1, 1, 1], 0);
  },
});
register('maquina_industrial', {
  category: 'maquinas', label: 'Máquina industrial', description: 'Prensa industrial com pistão descendo em ciclo, painel com luzes e faixas de segurança.',
  params: { cor: ['#1e88e5', 'cor'], velocidade: [1, 'ciclos por segundo'] },
  make(g, p) {
    bx(g, p.cor, 1.8, 0.8, 1.4, 0, 0, 0, 0.04); for (const s of [-1, 1]) bx(g, p.cor, 0.3, 2.2, 0.4, s * 0.75, 0.8, -0.3, 0.03); bx(g, p.cor, 1.8, 0.5, 0.6, 0, 3.0, -0.3, 0.04);
    const pistao = new THREE.Group(); pistao.position.set(0, 2.9, -0.25); g.add(pistao); cyl(pistao, '#bdbdbd', 0.1, 0.1, 0.9, 0, -0.9, 0, 10); bx(pistao, '#757575', 0.9, 0.2, 0.6, 0, -1.1, 0, 0.02);
    const v7 = versaoDoCenario() >= 7; if (v7) cyl(g, '#78909c', 0.14, 0.14, 0.92, 0, 2.1, -0.25, 12); // V7.2: camisa do pistão presa na viga (a haste não fica solta)
    for (let i = 0; i < 8; i++) bx(g, i % 2 ? '#fdd835' : '#212121', 0.22, 0.12, 0.02, -0.79 + i * 0.225, 0.62, 0.71, 0);
    const px = v7 ? 1.15 : 1.2; bx(g, '#37474f', 0.5, 0.6, 0.15, px, 0.8, 0.4, 0.02); const luzes = ['#00e676', '#ffc400', '#ff1744'].map((c, i) => { const l = ball(g, c, 0.04, px, 1.25 - i * 0.12, 0.49, [1, 1, 0.5], 0); l.material = brilha(c, 1.5); return l; });
    g.userData.update = (t) => { const f = (t * p.velocidade) % 1; pistao.position.y = 2.9 - (f < 0.3 ? sm(f / 0.3) : f < 0.45 ? 1 : 1 - sm((f - 0.45) / 0.55)) * 0.75; luzes[0].visible = f > 0.45; luzes[2].visible = f < 0.45; };
  },
});
register('empilhadeira', {
  category: 'veiculos', label: 'Empilhadeira', description: 'Empilhadeira amarela com garfo e pallet (rodas giram ao mover; etapa 0..1 sobe o garfo).',
  params: { cor: ['#fbc02d', 'cor'], progress: [0.2, 'altura do garfo 0..1'] },
  make(g, p) {
    bx(g, p.cor, 1.1, 0.9, 1.9, 0, 0.25, -0.1, 0.06); bx(g, '#424242', 1.0, 0.5, 0.6, 0, 0.25, -1.0, 0.05);
    for (const [x, z] of [[-0.6, 0.5], [0.6, 0.5], [-0.6, -0.8], [0.6, -0.8]]) wheel(g, x, 0.25, z, 0.25, 0.2);
    for (const s of [-1, 1]) cyl(g, '#424242', 0.04, 0.04, 2.1, s * 0.45, 0.5, -0.4, 6); bx(g, '#424242', 1.0, 0.06, 0.06, 0, 2.6, -0.4, 0.01);
    for (const s of [-1, 1]) { if (versaoDoCenario() >= 7) bx(g, '#37474f', 0.06, 2.5, 0.14, s * 0.4, 0.05, 0.91, 0.01); else bx(g, '#37474f', 0.06, 2.4, 0.08, s * 0.4, 0.15, 0.95, 0.01); } // V7.2: torre presa no corpo
    const garfo = new THREE.Group(); garfo.position.set(0, 0.12, 1.0); g.add(garfo);
    bx(garfo, '#37474f', 0.9, 0.5, 0.06, 0, 0, 0, 0.01); for (const s of [-1, 1]) bx(garfo, '#37474f', 0.1, 0.05, 1.0, s * 0.3, 0, 0.5, 0.01);
    bx(garfo, '#a1887f', 1.0, 0.12, 1.0, 0, 0.05, 0.55, 0.01); bx(garfo, '#c8a165', 0.8, 0.55, 0.8, 0, 0.17, 0.55, 0.02);
    bx(g, '#eceff1', 0.5, 0.08, 0.4, 0, 1.15, -0.4, 0.02);
    const set = (q) => { garfo.position.y = 0.12 + sm(cl(q)) * 1.6; }; set(p.progress); g.userData.setProgress = set;
  },
});
register('pallet', {
  category: 'objetos', label: 'Pallet com caixas', description: 'Pallet de madeira com caixas de papelão empilhadas e filme plástico.',
  params: { pilhas: [2, 'camadas de caixas'] },
  make(g, p) { bx(g, '#a1887f', 1.2, 0.14, 1.0, 0, 0, 0, 0.01); for (let y = 0; y < p.pilhas; y++) for (let i = 0; i < 4; i++) bx(g, (i + y) % 2 ? '#c8a165' : '#bf9a5e', 0.56, 0.4, 0.46, -0.29 + (i % 2) * 0.58, 0.14 + y * 0.42, -0.24 + Math.floor(i / 2) * 0.48, 0.02); } });
register('prateleira_industrial', {
  category: 'objetos', label: 'Porta-pallets', description: 'Estante industrial alta (porta-pallets) com caixas em 3 níveis.',
  params: { comprimento: [5, 'comprimento'] },
  make(g, p) { const L = p.comprimento; for (let i = 0; i <= 2; i++) for (const z of [-0.5, 0.5]) bx(g, '#1565c0', 0.1, 4, 0.1, -L / 2 + (i * L) / 2, 0, z, 0.01); for (let n = 0; n < 3; n++) { bx(g, '#ff6f00', L, 0.1, 0.1, 0, 0.3 + n * 1.3, 0.5, 0.01); bx(g, '#ff6f00', L, 0.1, 0.1, 0, 0.3 + n * 1.3, -0.5, 0.01); for (let i = 0; i < Math.floor(L / 1.2); i++) bx(g, i % 2 ? '#c8a165' : '#bf9a5e', 1.0, 0.8, 0.9, -L / 2 + 0.7 + i * 1.2, 0.4 + n * 1.3, 0, 0.02); } } });
register('armario_arquivo', {
  category: 'interior', label: 'Arquivo de gavetas', description: 'Arquivo de escritório com 4 gavetas (etapa 0..1 abre a gaveta de cima).',
  params: { cor: ['#90a4ae', 'cor'], progress: [0, 'gaveta aberta 0..1'] },
  make(g, p) { bx(g, p.cor, 0.5, 1.35, 0.6, 0, 0, 0, 0.02); const gs = []; for (let i = 0; i < 4; i++) { const gv = new THREE.Group(); gv.position.set(0, 0.05 + i * 0.32, 0); g.add(gv); bx(gv, p.cor, 0.46, 0.28, 0.05, 0, 0, 0.29, 0.01); bx(gv, '#cfd8dc', 0.16, 0.03, 0.03, 0, 0.18, 0.33, 0.01); gs.push(gv); } const set = (q) => { gs[3].position.z = sm(cl(q)) * 0.4; }; set(p.progress); g.userData.setProgress = set; g.userData.mexem = [gs[3]]; } });
register('bebedouro', {
  category: 'interior', label: 'Bebedouro', description: 'Bebedouro com galão de água azul.',
  params: {},
  make(g) { bx(g, '#eceff1', 0.35, 1.0, 0.35, 0, 0, 0, 0.03); const gal = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.45, 14), vidro('#4fc3f7', 0.55)); gal.position.y = 1.25; g.add(gal); bx(g, '#1e88e5', 0.06, 0.04, 0.04, -0.06, 0.75, 0.18, 0.01); bx(g, '#e53935', 0.06, 0.04, 0.04, 0.06, 0.75, 0.18, 0.01); } });
register('elevador_porta', {
  category: 'interior', label: 'Porta de elevador', description: 'Porta de elevador de inox com visor do andar; abre e fecha sozinha em ciclo (ou use etapa).',
  params: { andar: [3, 'número no visor'], ciclo: [6, 'segundos entre aberturas (0 = parada)'], progress: [0, 'abertura 0..1'] },
  make(g, p) {
    bx(g, '#bcaaa4', 1.6, 2.5, 0.1, 0, 0, 0, 0.02); m3(g, new THREE.PlaneGeometry(1.1, 2.1), '#5d4037', [0, 1.05, 0.051]);
    const fol = [-1, 1].map((s) => { const f = bx(g, '#cfd8dc', 0.55, 2.1, 0.04, s * 0.275, 0, 0.07, 0.005); f.material = new THREE.MeshStandardMaterial({ color: '#cfd8dc', metalness: 0.6, roughness: 0.25 }); return f; });
    bx(g, '#212121', 0.3, 0.16, 0.03, 0, 2.2, 0.06, 0.01); placaTexto(g, String(p.andar), 0.2, 0.12, { cor: '#ff5252', pos: [0, 2.28, 0.08] });
    bx(g, '#90a4ae', 0.08, 0.16, 0.03, 0.75, 1.1, 0.06, 0.01);
    const set = (q) => { const k = sm(cl(q)); fol[0].position.x = -0.275 - k * 0.5; fol[1].position.x = 0.275 + k * 0.5; };
    set(p.progress); g.userData.setProgress = set;
    g.userData.update = (t) => { if (!p.ciclo) return; const f = (t % p.ciclo) / p.ciclo; set(f < 0.15 ? f / 0.15 : f < 0.45 ? 1 : f < 0.6 ? 1 - (f - 0.45) / 0.15 : 0); };
    g.userData.mexem = fol;
  },
});
register('catraca', {
  category: 'interior', label: 'Catraca', description: 'Catraca de acesso com braços girando (portaria, metrô).',
  params: {},
  make(g) { bx(g, '#90a4ae', 0.3, 1.0, 0.9, 0, 0, 0, 0.04); bx(g, '#263238', 0.28, 0.02, 0.3, 0, 1.0, 0.2, 0.01); const rot = new THREE.Group(); rot.position.set(0.15, 0.85, 0); g.add(rot); if (versaoDoCenario() >= 7) mesh(cylinder(0.28, 0.28, 0.06, 12), '#90a4ae', { pos: [0.03, 0, 0], rot: [0, 0, Math.PI / 2], parent: rot }); /* V7.2: tambor prende os braços ao corpo */ for (let i = 0; i < 3; i++) { const b = cyl(rot, '#cfd8dc', 0.025, 0.025, 0.5, 0, 0, 0, 6); b.rotation.z = Math.PI / 2; b.position.x = 0.25; const piv = new THREE.Group(); piv.rotation.x = (i / 3) * TAU; rot.add(piv); piv.add(b); } g.userData.update = (t) => { rot.rotation.x = Math.floor(t / 3) * (TAU / 3) + sm(cl((t % 3) / 0.6)) * (TAU / 3); }; g.userData.mexem = [rot]; } });
register('porta', {
  category: 'interior', label: 'Porta', description: 'Porta de madeira com batente e maçaneta (etapa 0..1 abre).',
  params: { cor: ['#8d6e63', 'cor'], progress: [0, 'aberta 0..1'] },
  make(g, p) {
    for (const s of [-1, 1]) bx(g, '#eceff1', 0.08, 2.15, 0.14, s * 0.49, 0, 0, 0.01); bx(g, '#eceff1', 1.06, 0.08, 0.14, 0, 2.1, 0, 0.01);
    const folha = new THREE.Group(); folha.position.set(-0.45, 0, 0); g.add(folha);
    bx(folha, p.cor, 0.9, 2.08, 0.04, 0.45, 0, 0, 0.01); for (const y of [0.4, 1.25]) bx(folha, '#795548', 0.7, 0.6, 0.045, 0.45, y, 0, 0.01); ball(folha, '#ffd54f', 0.035, 0.8, 1.0, 0.05, [1, 1, 1], 0);
    const set = (q) => { folha.rotation.y = -sm(cl(q)) * 1.7; }; set(p.progress); g.userData.setProgress = set;
    g.userData.mexem = [folha];
  },
});

// ================= NATUREZA MIÚDA =================
const FRUTAS = {
  maca: (r) => { ball(r, '#e53935', 0.045, 0, 0.045, 0, [1, 0.95, 1], 2); cyl(r, '#5d4037', 0.004, 0.004, 0.02, 0, 0.085, 0, 5); ball(r, '#43a047', 0.012, 0.012, 0.1, 0, [1.6, 0.4, 0.8], 0); },
  laranja: (r) => { ball(r, '#fb8c00', 0.045, 0, 0.045, 0, [1, 1, 1], 2); ball(r, '#43a047', 0.008, 0, 0.09, 0, [1, 0.5, 1], 0); },
  banana: (r) => { const c = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.09, 0.04, 0), new THREE.Vector3(0, 0.015, 0), new THREE.Vector3(0.09, 0.05, 0)]); mesh(new THREE.TubeGeometry(c, 12, 0.018, 7), '#fdd835', { parent: r }); },
  uva: (r) => { for (let i = 0; i < 14; i++) ball(r, '#7b1fa2', 0.014, Math.cos(i * 2.2) * 0.02 * (1 - i / 16), 0.09 - i * 0.005, Math.sin(i * 2.2) * 0.02 * (1 - i / 16), [1, 1, 1], 1); },
  melancia: (r) => { ball(r, '#2e7d32', 0.14, 0, 0.12, 0, [1.3, 0.85, 1], 2); for (let i = 0; i < 6; i++) ball(r, '#1b5e20', 0.02, Math.cos(i) * 0.14, 0.12, Math.sin(i) * 0.1, [0.4, 4.2, 0.4], 0); },
  morango: (r) => { mesh(new THREE.ConeGeometry(0.02, 0.035, 8), '#e53935', { pos: [0, 0.018, 0], rot: [Math.PI, 0, 0], parent: r }); ball(r, '#43a047', 0.012, 0, 0.037, 0, [1.5, 0.4, 1.5], 0); },
  abacaxi: (r) => { ball(r, '#f9a825', 0.06, 0, 0.08, 0, [1, 1.4, 1], 1); for (let i = 0; i < 7; i++) mesh(new THREE.ConeGeometry(0.012, 0.1, 3), '#558b2f', { pos: [0, 0.2, 0], rot: [0.4, (i / 7) * TAU, 0], parent: r }); },
};
register('fruta', {
  category: 'natureza', label: 'Fruta', description: 'Fruta em escala real: maca, laranja, banana, uva, melancia, morango, abacaxi (use "escala" para ampliar).',
  params: { tipo: ['maca', Object.keys(FRUTAS).join(' | ')], escala: [1, 'tamanho'] },
  variants: Object.fromEntries(Object.keys(FRUTAS).map((f) => [f, { tipo: f }])),
  make(g, p) { const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r); (FRUTAS[p.tipo] || FRUTAS.maca)(r); },
});
register('raizes', {
  category: 'natureza', label: 'Raízes', description: 'Planta com o sistema de raízes à mostra embaixo da terra (corte do solo).',
  params: { profundidade: [1.2, 'profundidade (m)'] },
  make(g, p) {
    const solo = new THREE.Mesh(new THREE.BoxGeometry(1.6, p.profundidade, 0.6), new THREE.MeshStandardMaterial({ color: '#8d6e63', transparent: true, opacity: 0.45, depthWrite: false })); solo.position.y = p.profundidade / 2; g.add(solo);
    const topo = p.profundidade;
    cyl(g, '#558b2f', 0.03, 0.04, 0.5, 0, topo, 0, 6); for (let i = 0; i < 5; i++) mesh(new THREE.ConeGeometry(0.06, 0.25, 3), '#7cb342', { pos: [Math.cos(i) * 0.08, topo + 0.45, Math.sin(i) * 0.08], rot: [0.8, i, 0], parent: g });
    const r = rnd(5);
    const raiz = (x, y, ang, comp, esp, nivel) => { if (nivel > 3 || comp < 0.05) return; const x2 = x + Math.sin(ang) * comp; const y2 = y - Math.cos(ang) * comp; const c = new THREE.LineCurve3(new THREE.Vector3(x, y, 0), new THREE.Vector3(x2, y2, 0)); mesh(new THREE.TubeGeometry(c, 2, esp, 5), '#f5deb3', { parent: g }); for (let k = 0; k < 2; k++) raiz(x2, y2, ang + (r() - 0.5) * 1.3, comp * 0.62, esp * 0.65, nivel + 1); };
    raiz(0, topo, 0, p.profundidade * 0.45, 0.025, 0);
  },
});

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
