// V3 — objetos do mundo: rua, zona rural, parque, obra, espaço, animais novos e árvores por espécie.
// Escala real (metros). Frente para +Z. Coisas que se mexem têm update(t); etapas têm setProgress.

import * as THREE from 'three';
import { register, bx, cyl, ball, mesh, cylinder, gableRoof, versaoDoCenario } from './kit.js';
import { placaTexto } from './texto.js';
import { quadrupede } from './animais.js';
import { geometriasEspecie } from '../../engine/vegetacao.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const TAU = Math.PI * 2;
const cl = (x) => Math.min(1, Math.max(0, x));
const brilha = (cor, i = 1) => new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: i });
function m3(parent, geo, cor, pos = [0, 0, 0], rot = [0, 0, 0]) { const m = mesh(geo, cor, { pos, rot, parent }); return m; }

// ================= RUA =================
register('ponto_onibus', {
  category: 'objetos', label: 'Ponto de ônibus', description: 'Abrigo de ônibus com teto, banco, vidro lateral e placa com o número da linha.',
  params: { linha: ['101', 'número da linha'], cor: ['#1e88e5', 'cor da placa'] },
  make(g, p) {
    bx(g, '#cfd8dc', 3.2, 0.08, 1.4, 0, 2.5, 0, 0.03);
    for (const x of [-1.5, 1.5]) cyl(g, '#78909c', 0.05, 0.05, 2.5, x, 0, -0.55, 8);
    const vidro = new THREE.Mesh(new THREE.BoxGeometry(3, 1.8, 0.04), new THREE.MeshStandardMaterial({ color: '#b3e5fc', transparent: true, opacity: 0.35, depthWrite: false }));
    vidro.position.set(0, 1.4, -0.6); g.add(vidro);
    bx(g, '#a1887f', 2.6, 0.06, 0.4, 0, 0.45, -0.35, 0.02); for (const x of [-1.1, 1.1]) bx(g, '#607d8b', 0.06, 0.45, 0.3, x, 0, -0.35, 0.01);
    cyl(g, '#78909c', 0.04, 0.04, 2.8, 1.75, 0, 0.5, 6);
    placaTexto(g, p.linha, 0.5, 0.5, { fundo: p.cor, pos: [1.75, 2.6, 0.53] });
    placaTexto(g, 'ÔNIBUS', 2.4, 0.3, { cor: '#ffffff', fundo: '#37474f', pos: [0, 2.37, 0.71] });
  },
});
register('caixa_correio', {
  category: 'objetos', label: 'Caixa de correio', description: 'Caixa de correio de rua (amarela, com abertura para cartas).',
  params: { cor: ['#fdd835', 'cor'] },
  make(g, p) { cyl(g, '#546e7a', 0.06, 0.06, 0.6, 0, 0, 0, 8); bx(g, p.cor, 0.5, 0.7, 0.45, 0, 0.6, 0, 0.08); bx(g, '#263238', 0.3, 0.04, 0.02, 0, 1.08, 0.23, 0.01); ball(g, p.cor, 0.25, 0, 1.3, 0, [1, 0.5, 0.9], 1); },
});
const PLACAS = { pare: ['#d32f2f', 'PARE', 'oct'], preferencia: ['#ffffff', '', 'tri'], velocidade: ['#ffffff', '40', 'circ'], pedestre: ['#fdd835', '🚶', 'losango'], escola: ['#fdd835', 'ESCOLA', 'losango'], proibido: ['#ffffff', 'E', 'circ'] };
register('placa_transito', {
  category: 'objetos', label: 'Placa de trânsito', description: 'Placa em poste: pare, preferencia, velocidade (texto = limite), pedestre, escola, proibido (estacionar).',
  params: { tipo: ['velocidade', 'pare | preferencia | velocidade | pedestre | escola | proibido'], texto: ['', 'texto da placa (ex.: 60)'] },
  variants: { pare: { tipo: 'pare' }, pedestre: { tipo: 'pedestre' }, escola: { tipo: 'escola' } },
  make(g, p) {
    const [cor, txt, forma] = PLACAS[p.tipo] || PLACAS.velocidade;
    cyl(g, '#9e9e9e', 0.04, 0.04, 2.4, 0, 0, 0, 6);
    const borda = p.tipo === 'velocidade' || p.tipo === 'proibido' ? '#d32f2f' : p.tipo === 'preferencia' ? '#d32f2f' : '#212121';
    const geo = forma === 'oct' ? new THREE.CircleGeometry(0.38, 8) : forma === 'tri' ? new THREE.CircleGeometry(0.42, 3) : forma === 'losango' ? new THREE.CircleGeometry(0.42, 4) : new THREE.CircleGeometry(0.36, 24);
    const fundo = m3(g, geo.clone(), borda, [0, 2.65, 0.05], [0, 0, forma === 'tri' ? -Math.PI / 2 : forma === 'oct' ? Math.PI / 8 : 0]);
    const miolo = m3(g, geo.clone().scale(0.82, 0.82, 1), cor, [0, 2.65, 0.06], fundo.rotation.toArray().slice(0, 3));
    if (p.tipo === 'proibido') { m3(g, new THREE.CircleGeometry(0.3, 20), '#1565c0', [0, 2.65, 0.065]); bx(g, '#d32f2f', 0.06, 0.62, 0.01, 0, 2.34, 0.07, 0).rotation.z = 0.78; }
    placaTexto(g, p.texto || txt, 0.5, 0.3, { cor: p.tipo === 'pare' ? '#ffffff' : '#111111', pos: [0, 2.65, 0.075] });
    void miolo;
  },
});
register('faixa_pedestre', {
  category: 'ruas', label: 'Faixa de pedestres', description: 'Listras brancas no chão para atravessar a rua.',
  params: { largura: [3, 'largura (m)'], comprimento: [7, 'travessia (m)'] },
  make(g, p) { const n = Math.round(p.comprimento / 0.8); for (let i = 0; i < n; i++) bx(g, '#f5f5f5', p.largura, 0.012, 0.45, 0, 0.005, -p.comprimento / 2 + 0.4 + i * 0.8, 0); },
});
register('bicicletario', {
  category: 'objetos', label: 'Bicicletário', description: 'Suporte de bicicletas em arcos (5 vagas).',
  params: {},
  make(g) { for (let i = 0; i < 5; i++) { const a = mesh(new THREE.TorusGeometry(0.35, 0.025, 6, 16, Math.PI), '#90a4ae', { pos: [(i - 2) * 0.55, 0, 0], parent: g }); a.rotation.y = Math.PI / 2; } bx(g, '#78909c', 2.6, 0.04, 0.08, 0, 0, 0, 0.01); },
});
register('banca_jornal', {
  category: 'objetos', label: 'Banca de jornal', description: 'Banca de revistas com toldo e revistas coloridas.',
  params: { cor: ['#2e7d32', 'cor'] },
  make(g, p) {
    bx(g, p.cor, 2.4, 2.3, 1.6, 0, 0, 0, 0.05); bx(g, '#eceff1', 2.7, 0.12, 2.0, 0, 2.3, 0.15, 0.03);
    const cores = ['#e53935', '#1e88e5', '#fdd835', '#8e24aa', '#43a047', '#fb8c00'];
    for (let i = 0; i < 12; i++) bx(g, cores[i % 6], 0.26, 0.34, 0.02, -0.9 + (i % 6) * 0.36, 0.7 + Math.floor(i / 6) * 0.5, 0.81, 0.01);
    placaTexto(g, 'REVISTAS', 2.2, 0.35, { cor: '#ffffff', fundo: '#c62828', pos: [0, 2.0, versaoDoCenario() >= 7 ? 0.806 : 0.82] }); // V7.2: placa colada na banca
  },
});

// ================= RURAL =================
register('celeiro', {
  category: 'casas', label: 'Celeiro', description: 'Celeiro vermelho com telhado de duas águas quebradas, portão em X e janela do feno.',
  params: { cor: ['#b83b2b', 'cor das paredes'] },
  make(g, p) {
    bx(g, p.cor, 8, 4.4, 10, 0, 0, 0, 0.05);
    const tri = new THREE.Shape(); tri.moveTo(-4.3, 0); tri.lineTo(-3.2, 1.6); tri.lineTo(0, 2.8); tri.lineTo(3.2, 1.6); tri.lineTo(4.3, 0); tri.closePath();
    const front = new THREE.ExtrudeGeometry(tri, { depth: 10.4, bevelEnabled: false }); front.translate(0, 4.4, -5.2);
    m3(g, front, '#5d4037');
    const emp = new THREE.Shape(); emp.moveTo(-4, 0); emp.lineTo(-3, 1.45); emp.lineTo(0, 2.55); emp.lineTo(3, 1.45); emp.lineTo(4, 0); emp.closePath();
    const e1 = new THREE.ExtrudeGeometry(emp, { depth: 0.1, bevelEnabled: false }); e1.translate(0, 4.4, 4.95); m3(g, e1, p.cor);
    bx(g, '#ffffff', 3.2, 3.2, 0.08, 0, 0, 5.02, 0.02); bx(g, '#8d2a1e', 3, 3, 0.1, 0, 0.1, 5.04, 0.02);
    for (const s of [-1, 1]) bx(g, '#ffffff', 0.14, 4.2, 0.06, 0, -0.5, 5.12, 0.01).rotation.z = s * 0.82;
    bx(g, '#ffffff', 1.4, 1.2, 0.08, 0, 5.1, 5.02, 0.02); bx(g, '#3e2723', 1.2, 1.0, 0.1, 0, 5.2, 5.04, 0.02);
    for (const y of [0.02, 4.38]) bx(g, '#ffffff', 8.1, 0.12, 0.08, 0, y, 5.02, 0.01);
  },
});
register('casa_rural', {
  category: 'casas', label: 'Casa de fazenda', description: 'Casa de fazenda branca com varanda, telhado de telha e chaminé.',
  params: { parede: ['#f5efe0', 'parede'], telhado: ['#b5532f', 'telhado'] },
  make(g, p) {
    bx(g, p.parede, 9, 3.2, 7, 0, 0, 0, 0.04);
    gableRoof(g, { roof: p.telhado, wall: p.parede, l: 9, s: 7, h: 2.2, y: 3.2, over: 0.6 });
    bx(g, '#8d6e63', 9.6, 0.15, 2.4, 0, 0, 4.6, 0.02);
    for (const x of [-4.4, -1.5, 1.5, 4.4]) cyl(g, '#ffffff', 0.08, 0.08, 2.9, x, 0.15, 5.6, 8);
    bx(g, p.telhado, 10, 0.12, 2.8, 0, 3.05, 4.7, 0.02);
    bx(g, '#6d4c41', 1.1, 2.2, 0.08, 0, 0, 3.52, 0.02);
    for (const x of [-3, 3]) { bx(g, '#ffffff', 1.4, 1.2, 0.06, x, 1.2, 3.52, 0.02); bx(g, '#90caf9', 1.2, 1.0, 0.07, x, 1.3, 3.53, 0.01); bx(g, '#2e7d32', 0.4, 1.2, 0.05, x - 0.9, 1.2, 3.55, 0.01); bx(g, '#2e7d32', 0.4, 1.2, 0.05, x + 0.9, 1.2, 3.55, 0.01); }
    bx(g, '#8d6e63', 0.8, 1.6, 0.8, 2.6, 4.2, -1, 0.03);
  },
});
register('cata_vento', {
  category: 'natureza', label: 'Cata-vento', description: 'Cata-vento de fazenda (bomba d’água) com pás girando ao vento.',
  params: { velocidade: [1.2, 'voltas por segundo'] },
  make(g, p) {
    for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) { const perna = cyl(g, '#9e9e9e', 0.05, 0.05, 8.2, x * 0.55, 0, z * 0.55, 6); perna.rotation.set(-z * 0.09, 0, x * 0.09); }
    bx(g, '#757575', 0.5, 0.5, 0.5, 0, 7.9, 0, 0.03);
    const rotor = new THREE.Group(); rotor.position.set(0, 8.15, 0.4); g.add(rotor);
    for (let i = 0; i < 12; i++) { const pa = new THREE.Group(); pa.rotation.z = (i / 12) * TAU; rotor.add(pa); bx(pa, i % 2 ? '#eceff1' : '#cfd8dc', 0.28, 1.4, 0.03, 0, 0.3, 0, 0.01).rotation.y = 0.4; }
    const v7 = versaoDoCenario() >= 7; // V7.2: leme e rotor presos na caixa (ficavam soltos no ar)
    const cauda = v7 ? bx(g, '#e53935', 0.04, 0.9, 1.7, 0, 7.8, -1.05, 0.02) : bx(g, '#e53935', 0.04, 0.9, 1.4, 0, 7.8, -1.2, 0.02);
    if (v7) mesh(cylinder(0.1, 0.1, 0.22, 10), '#757575', { pos: [0, 8.15, 0.32], rot: [Math.PI / 2, 0, 0], parent: g });
    void cauda;
    g.userData.update = (t) => { rotor.rotation.z = -t * p.velocidade * TAU * 0.3; };
  },
});
register('silo', {
  category: 'casas', label: 'Silo', description: 'Silo de grãos metálico com cúpula e escada.',
  params: { altura: [10, 'altura (m)'] },
  make(g, p) { cyl(g, '#cfd8dc', 2.4, 2.4, p.altura, 0, 0, 0, 18); ball(g, '#b0bec5', 2.45, 0, p.altura, 0, [1, 0.55, 1], 2); for (let y = 1; y < p.altura; y += 1.5) cyl(g, '#90a4ae', 2.45, 2.45, 0.08, 0, y, 0, 18); bx(g, '#78909c', 0.4, p.altura, 0.08, 0, 0, 2.42, 0.01); },
});
register('fardo_feno', {
  category: 'natureza', label: 'Fardo de feno', description: 'Fardo de feno redondo (fazenda, colheita).',
  params: { tipo: ['redondo', 'redondo | quadrado'] },
  make(g, p) { if (p.tipo === 'quadrado') bx(g, '#e2bf5a', 1.1, 0.5, 0.6, 0, 0, 0, 0.04); else { const c = cyl(g, '#e6c35c', 0.65, 0.65, 1.1, 0, 0.65, -0.55, 14); c.rotation.x = Math.PI / 2; c.position.set(0, 0.65, 0); for (const s of [-1, 1]) cyl(g, '#d4a73a', 0.5, 0.5, 0.02, 0, 0.65, 0, 14).position.set(0, 0.65, s * 0.56); } },
});
register('espantalho', {
  category: 'natureza', label: 'Espantalho', description: 'Espantalho de chapéu de palha e camisa xadrez balançando ao vento.',
  params: {},
  make(g) {
    const corpo = new THREE.Group(); g.add(corpo);
    cyl(corpo, '#8d6e63', 0.05, 0.05, 1.9, 0, 0, 0, 6); bx(corpo, '#8d6e63', 1.5, 0.08, 0.08, 0, 1.45, 0, 0.01);
    bx(corpo, '#c62828', 0.6, 0.65, 0.3, 0, 1.0, 0, 0.06); bx(corpo, '#c62828', 1.4, 0.22, 0.24, 0, 1.38, 0, 0.05);
    ball(corpo, '#e6c35c', 0.2, 0, 1.85, 0, [1, 1.1, 1], 1); cyl(corpo, '#e0b84f', 0.38, 0.38, 0.03, 0, 1.97, 0, 14); cyl(corpo, '#e0b84f', 0.15, 0.18, 0.18, 0, 1.98, 0, 10);
    for (const s of [-1, 1]) ball(corpo, '#212121', 0.025, s * 0.07, 1.9, 0.18, [1, 1, 1], 0);
    g.userData.update = (t) => { corpo.rotation.z = Math.sin(t * 1.2) * 0.04; };
  },
});

// ================= PARQUE =================
register('balanco', {
  category: 'objetos', label: 'Balanço', description: 'Balanço de parquinho com dois assentos que vão e voltam.',
  params: { balanca: [true, 'assentos balançando'] },
  make(g, p) {
    for (const s of [-1, 1]) for (const z of [-0.7, 0.7]) { const perna = cyl(g, '#e53935', 0.05, 0.05, 2.6, s * 1.6, 0, z * 0.45, 6); perna.rotation.x = -z * 0.27; }
    const trave = cyl(g, '#e53935', 0.06, 0.06, 3.4, 0, 2.45, 0, 8); trave.rotation.z = Math.PI / 2; trave.position.set(0, 2.5, 0);
    const assentos = [];
    for (const x of [-0.75, 0.75]) { const piv = new THREE.Group(); piv.position.set(x, 2.5, 0); g.add(piv); for (const dx of [-0.22, 0.22]) cyl(piv, '#9e9e9e', 0.008, 0.008, 1.95, dx, -1.95, 0, 4); bx(piv, '#1e88e5', 0.55, 0.05, 0.25, 0, -2.0, 0, 0.02); assentos.push(piv); }
    g.userData.update = (t) => { if (!p.balanca) return; assentos.forEach((a, i) => { a.rotation.x = Math.sin(t * 2.2 + i * 1.7) * 0.45; }); };
    g.userData.mexem = assentos; // V7.3 (engine/assentos.js): quem senta no balanço vai junto com o assento
  },
});
register('escorregador', {
  category: 'objetos', label: 'Escorregador', description: 'Escorregador de parquinho com escada e rampa colorida.',
  params: {},
  make(g) {
    bx(g, '#fdd835', 1.0, 0.08, 1.0, 0, 1.6, 0, 0.02);
    for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) cyl(g, '#43a047', 0.05, 0.05, 2.4, x, 0, z, 6);
    for (let i = 0; i < 5; i++) bx(g, '#43a047', 0.8, 0.05, 0.12, 0, 0.3 + i * 0.3, -0.75 - i * 0.02, 0.01);
    const rampa = bx(g, '#e53935', 0.8, 0.06, 2.6, 0, 0, 0, 0.02); rampa.rotation.x = 0.62; rampa.position.set(0, 0.85, 1.55);
    for (const s of [-1, 1]) { const b = bx(g, '#c62828', 0.06, 0.18, 2.6, s * 0.42, 0, 0, 0.01); b.rotation.x = 0.62; b.position.set(s * 0.42, 0.95, 1.55); }
  },
});
register('gangorra', {
  category: 'objetos', label: 'Gangorra', description: 'Gangorra de parquinho subindo e descendo.',
  params: {},
  make(g) {
    bx(g, '#5d4037', 0.3, 0.5, 0.3, 0, 0, 0, 0.03);
    const piv = new THREE.Group(); piv.position.y = 0.55; g.add(piv);
    bx(piv, '#1e88e5', 3.2, 0.08, 0.3, 0, -0.04, 0, 0.02); for (const s of [-1, 1]) cyl(piv, '#fdd835', 0.03, 0.03, 0.35, s * 1.35, 0, 0, 6);
    g.userData.update = (t) => { piv.rotation.z = Math.sin(t * 1.6) * 0.28; };
  },
});
register('fonte', {
  category: 'objetos', label: 'Fonte', description: 'Fonte de praça com jato d’água subindo e caindo.',
  params: { raio: [2.5, 'raio da bacia'] },
  make(g, p) {
    cyl(g, '#b0bec5', p.raio, p.raio + 0.1, 0.55, 0, 0, 0, 24); cyl(g, '#4fc3f7', p.raio - 0.15, p.raio - 0.15, 0.03, 0, 0.5, 0, 24);
    cyl(g, '#90a4ae', 0.25, 0.32, 1.4, 0, 0, 0, 10); cyl(g, '#b0bec5', 0.8, 0.9, 0.18, 0, 1.4, 0, 16);
    const jato = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.6, 12, 1, true), new THREE.MeshStandardMaterial({ color: '#b3e5fc', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    jato.rotation.x = Math.PI; jato.position.y = 2.4; g.add(jato);
    g.userData.update = (t) => { jato.scale.set(1 + 0.06 * Math.sin(t * 7), 1 + 0.1 * Math.sin(t * 4), 1 + 0.06 * Math.sin(t * 7)); };
  },
});

// ================= OBRA =================
register('andaime', {
  category: 'obra', label: 'Andaime', description: 'Andaime metálico com pranchas e guarda-corpo (encostado em prédios em obra).',
  params: { andares: [3, 'andares (2 m cada)'], largura: [6, 'largura (m)'] },
  make(g, p) {
    const n = Math.max(2, Math.round(p.largura / 2));
    for (let i = 0; i <= n; i++) for (const z of [0, 1.1]) cyl(g, '#78909c', 0.03, 0.03, p.andares * 2 + 1, -p.largura / 2 + (i * p.largura) / n, 0, z, 6);
    for (let a = 1; a <= p.andares; a++) {
      bx(g, '#a1887f', p.largura, 0.05, versaoDoCenario() >= 7 ? 1.1 : 1.0, 0, a * 2, 0.55, 0.01); // V7.2: prancha até os tubos (não flutua)
      bx(g, '#ff9800', p.largura, 0.04, 0.04, 0, a * 2 + 1, 1.1, 0.01);
      for (let i = 0; i < n; i++) { const d = bx(g, '#90a4ae', 0.03, 2.8, 0.03, -p.largura / 2 + ((i + 0.5) * p.largura) / n, a * 2 - 2, 0, 0); d.rotation.z = (i % 2 ? 1 : -1) * 0.8; d.position.y = a * 2 - 1; }
    }
  },
});
register('caixa_ferramentas', {
  category: 'obra', label: 'Caixa de ferramentas', description: 'Caixa de ferramentas aberta com martelo, chave inglesa e chave de fenda.',
  params: { cor: ['#e53935', 'cor'] },
  make(g, p) {
    bx(g, p.cor, 0.5, 0.22, 0.25, 0, 0, 0, 0.02); bx(g, '#9e9e9e', 0.06, 0.08, 0.02, 0, 0.22, 0, 0.01);
    cyl(g, '#8d6e63', 0.015, 0.015, 0.3, -0.12, 0.2, 0, 6).rotation.z = 1.2; bx(g, '#607d8b', 0.1, 0.05, 0.05, -0.02, 0.3, 0, 0.01);
    bx(g, '#9e9e9e', 0.25, 0.03, 0.04, 0.1, 0.24, 0.05, 0.01).rotation.z = -0.3;
  },
});
register('furadeira', {
  category: 'obra', label: 'Furadeira', description: 'Furadeira elétrica com broca girando (ligada=true).',
  params: { ligada: [true, 'broca girando'], cor: ['#fbc02d', 'cor'] },
  make(g, p) {
    bx(g, p.cor, 0.08, 0.2, 0.08, 0, 0, 0, 0.02); bx(g, p.cor, 0.09, 0.1, 0.24, 0, 0.18, 0.06, 0.03); bx(g, '#212121', 0.1, 0.06, 0.08, 0, 0, 0, 0.02);
    const broca = cyl(g, '#bdbdbd', 0.008, 0.008, 0.12, 0, 0.23, 0.18, 6); broca.rotation.x = Math.PI / 2; broca.position.set(0, 0.23, 0.24);
    g.userData.update = (t) => { if (p.ligada) broca.rotation.y = t * 40; };
  },
});
register('viga_metalica', {
  category: 'obra', label: 'Viga metálica (I)', description: 'Viga de aço em perfil I (estrutura metálica).',
  params: { comprimento: [6, 'comprimento (m)'], cor: ['#c62828', 'cor (zarcão)'] },
  make(g, p) { for (const y of [0, 0.38]) bx(g, p.cor, 0.22, 0.04, p.comprimento, 0, y, 0, 0.005); bx(g, p.cor, 0.03, 0.38, p.comprimento, 0, 0.02, 0, 0.005); },
});
register('estrutura_metalica', {
  category: 'obra', label: 'Estrutura metálica', description: 'Esqueleto de aço (pilares, vigas e contraventamentos em X) de um galpão ou prédio.',
  params: { andares: [2, 'andares (4 m)'], vaos: [3, 'vãos (5 m)'], cor: ['#546e7a', 'cor'] },
  make(g, p) {
    const W = p.vaos * 5; const D = 5;
    for (let i = 0; i <= p.vaos; i++) for (const z of [-D / 2, D / 2]) bx(g, p.cor, 0.25, p.andares * 4, 0.25, -W / 2 + i * 5, 0, z, 0.01);
    for (let a = 1; a <= p.andares; a++) { for (const z of [-D / 2, D / 2]) bx(g, p.cor, W, 0.3, 0.2, 0, a * 4 - 0.3, z, 0.01); for (let i = 0; i <= p.vaos; i++) bx(g, p.cor, 0.2, 0.3, D, -W / 2 + i * 5, a * 4 - 0.3, 0, 0.01); }
    for (let i = 0; i < p.vaos; i++) for (const s of [-1, 1]) { const d = bx(g, '#90a4ae', 0.06, 6.2, 0.06, 0, 0, 0, 0); d.position.set(-W / 2 + i * 5 + 2.5, 2, -D / 2); d.rotation.z = s * 0.9; }
  },
});
register('tubulacao', {
  category: 'obra', label: 'Tubulação', description: 'Rede de canos com curvas, registros e conexões (água, gás, esgoto).',
  params: { cor: ['#1e88e5', 'cor dos canos'], raio: [0.12, 'raio do cano'] },
  make(g, p) {
    const r = p.raio;
    const cano = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map((v) => new THREE.Vector3(...v)), false, 'catmullrom', 0.05); m3(g, new THREE.TubeGeometry(c, 40, r, 10), p.cor); };
    cano([[-3, 0.3, 0], [0, 0.3, 0], [0.5, 0.3, 0], [0.5, 1.5, 0], [0.5, 2.2, 0]]); cano([[0.5, 1.2, 0], [2.5, 1.2, 0], [2.5, 1.2, -1.5]]); cano([[-3, 0.3, 0], [-3, 0.3, -1.6]]);
    for (const [x, y, z] of [[0.5, 0.3, 0], [0.5, 1.2, 0], [2.5, 1.2, 0], [-3, 0.3, 0]]) ball(g, '#90a4ae', r * 1.5, x, y, z, [1, 1, 1], 1);
    for (const [x, y] of [[-1.5, 0.3], [1.5, 1.2]]) { cyl(g, '#e53935', r * 1.3, r * 1.3, r * 2.4, x, y - r * 1.2, 0, 10).rotation.z = Math.PI / 2; cyl(g, '#c62828', 0.02, 0.02, 0.3, x, y, 0, 6); mesh(new THREE.TorusGeometry(0.12, 0.02, 4, 10), '#c62828', { pos: [x, y + 0.32, 0], rot: [Math.PI / 2, 0, 0], parent: g }); }
  },
});
register('bobina_cabo', {
  category: 'obra', label: 'Bobina de cabo (fiação)', description: 'Carretel de cabo elétrico com fio desenrolado (fiação, energia).',
  params: { cor: ['#212121', 'cor do cabo'] },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = 0.6; c.rotation.x = Math.PI / 2; g.add(c);
    cyl(c, '#a1887f', 0.6, 0.6, 0.06, 0, -0.4, 0, 18); cyl(c, '#a1887f', 0.6, 0.6, 0.06, 0, 0.34, 0, 18); cyl(c, p.cor, 0.42, 0.42, 0.68, 0, -0.34, 0, 18);
    const curva = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.95, 0.2), new THREE.Vector3(0.8, 0.3, 0.6), new THREE.Vector3(1.8, 0.05, 0.3), new THREE.Vector3(3, 0.05, 0.9)]);
    m3(g, new THREE.TubeGeometry(curva, 30, 0.03, 6), p.cor);
  },
});

// ================= ESPAÇO =================
register('estacao_espacial', {
  category: 'espaco', label: 'Estação espacial', description: 'Estação espacial com módulos, braço e painéis solares dourados, girando devagar (fica no ar).',
  params: { altura: [6, 'altura do centro'], tamanho: [1, 'escala'] },
  make(g, p) {
    const r = new THREE.Group(); r.position.y = p.altura; r.scale.setScalar(p.tamanho * 3); g.add(r);
    const mod = (x, cor = '#eceff1', L = 1.6) => { const c = cyl(r, cor, 0.32, 0.32, L, 0, 0, 0, 14); c.rotation.z = Math.PI / 2; c.position.set(x, 0, 0); };
    mod(0); mod(1.7, '#cfd8dc'); mod(-1.7, '#e0e0e0'); ball(r, '#b0bec5', 0.42, 0, 0, 0, [1, 1, 1], 2);
    const tr = bx(r, '#90a4ae', 0.12, 0.12, 7, 0, -0.06, 0, 0.01); void tr;
    for (const s of [-1, 1]) for (const k of [-1, 1]) { const pn = bx(r, '#c9a227', 1.5, 0.03, 0.9, k * 0.9, 0, s * 3.1, 0.01); pn.material = new THREE.MeshStandardMaterial({ color: '#d4a62a', metalness: 0.6, roughness: 0.3, emissive: '#3a2a00', emissiveIntensity: 0.3 }); }
    bx(r, '#90a4ae', 0.08, 1.2, 0.08, 1.7, 0.3, 0, 0.01); ball(r, '#ffffff', 0.12, 1.7, 0.95, 0, [1, 1, 1], 1);
    for (let i = 0; i < 6; i++) ball(r, '#81d4fa', 0.05, -1.7 + i * 0.12, 0.3, 0.2, [1, 1, 1], 0);
    g.userData.update = (t) => { r.rotation.y = t * 0.08; r.rotation.x = Math.sin(t * 0.2) * 0.05; };
  },
});
register('cometa', {
  category: 'espaco', label: 'Cometa', description: 'Cometa de gelo com cauda brilhante (aponta a cauda para -X).',
  params: { tamanho: [1.5, 'tamanho do núcleo'], altura: [8, 'altura'] },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c);
    const nuc = new THREE.Mesh(new THREE.IcosahedronGeometry(p.tamanho, 1), new THREE.MeshStandardMaterial({ color: '#e0f7fa', emissive: '#b2ebf2', emissiveIntensity: 0.7, flatShading: true })); c.add(nuc);
    for (const [r, l, op] of [[1.4, 10, 0.35], [0.9, 16, 0.2]]) { const cauda = new THREE.Mesh(new THREE.ConeGeometry(p.tamanho * r, p.tamanho * l, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#80deea', transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); cauda.rotation.z = -Math.PI / 2; cauda.position.x = -p.tamanho * l * 0.5; c.add(cauda); }
    g.userData.update = (t) => { nuc.rotation.y = t * 0.5; };
  },
});
register('telescopio', {
  category: 'espaco', label: 'Telescópio', description: 'Telescópio em tripé apontando para o céu (astronomia).',
  params: { cor: ['#eceff1', 'cor do tubo'] },
  make(g, p) {
    for (let i = 0; i < 3; i++) { const perna = cyl(g, '#424242', 0.025, 0.025, 1.25, 0, 0, 0, 6); perna.rotation.set(Math.cos((i / 3) * TAU) * 0.3, 0, Math.sin((i / 3) * TAU) * 0.3); }
    const tubo = new THREE.Group(); tubo.position.y = 1.2; tubo.rotation.x = -0.7; g.add(tubo);
    const t = cyl(tubo, p.cor, 0.12, 0.1, 1.3, 0, -0.4, 0, 14); void t; cyl(tubo, '#212121', 0.13, 0.13, 0.12, 0, 0.85, 0, 14); cyl(tubo, '#424242', 0.03, 0.03, 0.25, 0, -0.55, 0.1, 6);
  },
});

// ================= ANIMAIS NOVOS =================
const NOVOS = {
  veado: { L: 1.2, H: 0.5, W: 0.38, perna: 0.85, cor: '#a1693c', barriga: '#efd9b8', manchas: ['#f3e2c6', '#f3e2c6'], cabeca: [0.24, 0.26, 0.4], focinho: { cor: '#3e2a1e', tam: [0.12, 0.1, 0.06] }, orelhas: 'pontuda', chifres: '#d7c09a', cauda: 'curta', corCauda: '#ffffff', pescoco: 0.5, pescocoAng: 0.35, pernaGrossa: 0.12, desc: 'Veado com chifres (floresta)' },
  coelho: { L: 0.38, H: 0.24, W: 0.24, perna: 0.1, cor: '#d7ccc8', barriga: '#ffffff', cabeca: [0.2, 0.2, 0.2], focinho: { cor: '#ffffff', tam: [0.08, 0.06, 0.04] }, orelhas: 'pontuda', cauda: 'curta', corCauda: '#ffffff', pescoco: 0.02, pescocoAng: 0.1, pernaGrossa: 0.28, passo: 0.4, desc: 'Coelho de orelhas compridas' },
  raposa: { L: 0.75, H: 0.28, W: 0.24, perna: 0.32, cor: '#e8743b', barriga: '#ffffff', corPerna: '#3e2723', cabeca: [0.24, 0.22, 0.26], focinho: { cor: '#ffffff', tam: [0.1, 0.08, 0.14] }, orelhas: 'pontuda', corOrelha: '#3e2723', cauda: 'peluda', corCauda: '#e8743b', pescoco: 0.08, desc: 'Raposa laranja de cauda peluda' },
  esquilo: { L: 0.26, H: 0.16, W: 0.14, perna: 0.08, cor: '#a0522d', barriga: '#f5deb3', cabeca: [0.14, 0.14, 0.14], focinho: { cor: '#f5deb3', tam: [0.06, 0.05, 0.04] }, orelhas: 'pontuda', cauda: 'peluda', corCauda: '#8b4513', pescoco: 0.02, pescocoAng: 0.2, pernaGrossa: 0.3, passo: 0.25, desc: 'Esquilo de cauda grande' },
  capivara: { L: 1.1, H: 0.5, W: 0.5, perna: 0.25, cor: '#8d6748', cabeca: [0.34, 0.32, 0.44], focinho: { cor: '#6d4c3a', tam: [0.28, 0.22, 0.1] }, orelhas: 'redonda', cauda: 'curta', pescoco: 0.04, pescocoAng: 0.15, pernaGrossa: 0.22, desc: 'Capivara (o maior roedor do mundo)' },
  onca: { L: 1.5, H: 0.5, W: 0.45, perna: 0.5, cor: '#e9a93b', manchas: ['#3e2723', '#3e2723', '#3e2723', '#3e2723'], barriga: '#fff3d6', cabeca: [0.36, 0.32, 0.34], focinho: { cor: '#fff3d6', tam: [0.16, 0.12, 0.1] }, orelhas: 'redonda', cauda: 'fina', pescoco: 0.1, desc: 'Onça-pintada (Pantanal, Amazônia)' },
};
for (const [id, o] of Object.entries(NOVOS)) {
  register(id, {
    category: 'animais', label: id, description: `${o.desc}. Anda sozinho ao se mover (patas), mexe a cabeça e o rabo.`,
    params: { escala: [1, 'tamanho'], fase: [0, 'desencontra o balanço'] }, variants: { filhote: { escala: 0.55 }, grande: { escala: 1.3 } },
    make(g, p) {
      quadrupede(g, o, p);
      if (id === 'coelho') { const cab = g.children[0]; for (const s of [-1, 1]) ball(cab, '#d7ccc8', 0.045, s * 0.05, 0.5, 0.24, [0.6, 3, 0.5], 1); }
    },
  });
}
// cachorros de raças diferentes (mesma família do cachorro)
const RACAS = {
  vira_lata: { cor: '#c98b4e', barriga: '#f1d6b0', corOrelha: '#7a4e2a', orelhas: 'caida', L: 0.75, H: 0.32, perna: 0.32 },
  dalmata: { cor: '#ffffff', manchas: ['#212121', '#212121', '#212121', '#212121'], corOrelha: '#212121', orelhas: 'caida', L: 0.85, H: 0.34, perna: 0.42 },
  salsicha: { cor: '#8d4a24', barriga: '#b9733f', corOrelha: '#5d2f15', orelhas: 'caida', L: 0.9, H: 0.24, perna: 0.13, W: 0.22 },
  pastor: { cor: '#c48a45', manchas: ['#2b1d14', '#2b1d14'], corOrelha: '#2b1d14', orelhas: 'pontuda', L: 0.95, H: 0.4, perna: 0.45, corCabeca: '#c48a45' },
  husky: { cor: '#9e9e9e', barriga: '#ffffff', corOrelha: '#757575', orelhas: 'pontuda', L: 0.85, H: 0.36, perna: 0.4, corCauda: '#e0e0e0' },
  poodle: { cor: '#f5f5f5', la: true, orelhas: 'caida', corOrelha: '#e0e0e0', L: 0.5, H: 0.26, perna: 0.3, W: 0.22 },
  buldogue: { cor: '#e0c9a6', barriga: '#ffffff', orelhas: 'redonda', L: 0.6, H: 0.32, perna: 0.18, W: 0.36, pescoco: 0.02 },
  // V4
  golden: { cor: '#e0a85a', barriga: '#f3d29b', corOrelha: '#c98b4e', orelhas: 'caida', L: 0.9, H: 0.36, perna: 0.42, corCauda: '#f3d29b' },
  chihuahua: { cor: '#d7b98e', orelhas: 'pontuda', corOrelha: '#c49a6c', L: 0.38, H: 0.18, perna: 0.18, W: 0.15 },
  beagle: { cor: '#ffffff', manchas: ['#8d4a24', '#212121', '#8d4a24'], corOrelha: '#8d4a24', orelhas: 'caida', L: 0.7, H: 0.3, perna: 0.3, corCabeca: '#c98b4e' },
  labrador_preto: { cor: '#212121', orelhas: 'caida', corOrelha: '#1b1b1b', L: 0.9, H: 0.36, perna: 0.42 },
  pug: { cor: '#e0c9a6', orelhas: 'redonda', corOrelha: '#3e2723', L: 0.5, H: 0.28, perna: 0.2, W: 0.3, pescoco: 0.02 },
};
register('cachorro_raca', {
  category: 'animais', label: 'Cachorro (raças)', description: 'Cachorro de raça: vira_lata, dalmata, salsicha, pastor, husky, poodle, buldogue, golden, chihuahua, beagle, labrador_preto, pug. Anda sozinho ao se mover e abana o rabo.',
  params: { raca: ['dalmata', Object.keys(RACAS).join(' | ')], escala: [1, 'tamanho'], fase: [0, 'desencontra o balanço'] },
  variants: Object.fromEntries(Object.keys(RACAS).map((r) => [r, { raca: r }])),
  make(g, p) {
    const r = RACAS[p.raca] || RACAS.vira_lata;
    const base = { L: 0.75, H: 0.32, W: 0.28, perna: 0.32, cabeca: [0.3, 0.28, 0.3], focinho: { cor: r.barriga || r.cor, tam: [0.16, 0.12, 0.14] }, cauda: 'fina', pescoco: 0.12, abana: 9 };
    quadrupede(g, { ...base, ...r, W: r.W ?? Math.max(0.2, (r.L ?? 0.75) * 0.36), cabeca: [0.3 * (r.L ?? 0.75) / 0.75 + 0.05, 0.28 * (r.H ?? 0.32) / 0.32, 0.3], pescoco: r.pescoco ?? 0.12 }, p);
  },
});

// ================= ÁRVORES POR ESPÉCIE (mesmas da vegetação automática) =================
register('arvore', {
  category: 'arvores', label: 'Árvore (espécie)', description: 'Árvore pela espécie: carvalho, mangueira, ipe_amarelo, ipe_roxo, ipe_rosa, pinheiro, araucaria, palmeira, eucalipto, salgueiro, bambu, arbusto_florido, cacto. Balança ao vento.',
  params: { especie: ['ipe_amarelo', 'espécie'], variacao: [0, 'forma 0..2'], escala: [1, 'tamanho'] },
  variants: { carvalho: { especie: 'carvalho' }, mangueira: { especie: 'mangueira' }, ipe_roxo: { especie: 'ipe_roxo' }, ipe_rosa: { especie: 'ipe_rosa' }, araucaria: { especie: 'araucaria' }, palmeira: { especie: 'palmeira' }, eucalipto: { especie: 'eucalipto' }, salgueiro: { especie: 'salgueiro' }, bambu: { especie: 'bambu' }, cacto: { especie: 'cacto' }, pinheiro: { especie: 'pinheiro' } },
  make(g, p) {
    const { tronco, copa } = geometriasEspecie(p.especie, p.variacao);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    const r = new THREE.Group(); r.scale.setScalar(p.escala); g.add(r);
    if (tronco) r.add(new THREE.Mesh(tronco, mat));
    const c = copa ? new THREE.Mesh(copa, mat) : null;
    if (c) r.add(c);
    g.userData.update = (t) => { r.rotation.z = Math.sin(t * 1.4 + p.variacao) * 0.012; r.rotation.x = Math.cos(t * 1.1) * 0.008; };
  },
});

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
