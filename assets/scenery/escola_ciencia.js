// Escola, ciência/laboratório, corpo humano e espaço.
// Objetos que "acontecem" têm update(t) (giram, batem, piscam) ou setProgress (etapa: nível, abertura, carga...).

import * as THREE from 'three';
import { register, bx, cyl, ball, mesh, rbox, sphere, cylinder, rng, versaoDoCenario } from './kit.js';
import { placaTexto } from './texto.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const TAU = Math.PI * 2;
const cl = (x) => Math.min(1, Math.max(0, x));
const sm = (x) => x * x * (3 - 2 * x);
const vidro = (cor = '#dff3ff', op = 0.35) => new THREE.MeshStandardMaterial({ color: cor, transparent: true, opacity: op, roughness: 0.05, metalness: 0.1, depthWrite: false });
const brilha = (cor, i = 1) => new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: i, roughness: 0.5 });
function m3(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], esc = [1, 1, 1]) { const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); m.scale.set(...esc); m.castShadow = true; parent.add(m); return m; }

// ================= ESCOLA =================
register('lousa', {
  category: 'escola', label: 'Lousa', description: 'Lousa verde de parede com moldura e texto escrito a giz ("texto"; \\n quebra linha). Para escrever animado use "escritas" com estilo giz.',
  params: { texto: ['', 'texto escrito'], largura: [4, 'largura (m)'], cor: ['#2f5d46', 'cor do quadro'] },
  variants: { branca: { cor: '#f5f7f8' }, preta: { cor: '#263238' } },
  make(g, p) {
    const W = p.largura; const H = W * 0.45;
    bx(g, '#a9743f', W + 0.2, H + 0.2, 0.08, 0, 0.9, 0, 0.02);
    bx(g, p.cor, W, H, 0.1, 0, 1.0, 0.01, 0.01);
    bx(g, '#a9743f', W, 0.06, 0.18, 0, 0.88, 0.08, 0.01);
    for (let i = 0; i < 3; i++) bx(g, ['#ffffff', '#ffeb3b', '#ff8a80'][i], 0.1, 0.03, 0.03, -W * 0.3 + i * 0.15, 0.94, 0.1, 0.005);
    if (p.texto) placaTexto(g, p.texto, W * 0.9, H * 0.85, { cor: p.cor === '#f5f7f8' ? '#1e3a5f' : '#f4f4ee', fonte: '700 {s}px "Comic Sans MS", "Segoe Print", cursive', pos: [0, 1.0 + H / 2, 0.065] });
  },
});
register('carteira', {
  category: 'escola', label: 'Carteira', description: 'Carteira escolar (mesa + cadeira juntas).',
  params: { cor: ['#3d6fb6', 'cor do assento'] }, variants: { verde: { cor: '#43a047' } },
  make(g, p) {
    bx(g, '#e0c08a', 0.7, 0.04, 0.5, 0, 0.72, 0.15, 0.01);
    for (const [x, z] of [[-0.3, -0.05], [0.3, -0.05], [-0.3, 0.35], [0.3, 0.35]]) cyl(g, '#7b8794', 0.02, 0.02, 0.72, x, 0, z, 5);
    bx(g, p.cor, 0.45, 0.04, 0.42, 0, 0.44, -0.35, 0.01);
    bx(g, p.cor, 0.45, 0.4, 0.04, 0, 0.46, -0.56, 0.01);
    for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, -0.52], [0.2, -0.52]]) cyl(g, '#7b8794', 0.018, 0.018, 0.44, x, 0, z, 5);
  },
});
register('mesa', {
  category: 'interior', label: 'Mesa', description: 'Mesa de madeira (cozinha, escritório, professor).',
  params: { largura: [1.6, 'largura'], profundidade: [0.9, 'profundidade'], altura: [0.76, 'altura'], cor: ['#a9743f', 'cor'] },
  variants: { branca: { cor: '#f1f1ee' }, grande: { largura: 2.6 } },
  make(g, p) {
    bx(g, p.cor, p.largura, 0.06, p.profundidade, 0, p.altura - 0.06, 0, 0.02);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, p.cor, 0.07, p.altura - 0.06, 0.07, sx * (p.largura / 2 - 0.08), 0, sz * (p.profundidade / 2 - 0.08), 0.01);
  },
});
register('cadeira', {
  category: 'interior', label: 'Cadeira', description: 'Cadeira simples (encosto atrás, frente +Z).',
  params: { cor: ['#a9743f', 'cor'] }, variants: { vermelha: { cor: '#d9473a' } },
  make(g, p) {
    bx(g, p.cor, 0.45, 0.05, 0.45, 0, 0.44, 0, 0.01);
    bx(g, p.cor, 0.45, 0.45, 0.05, 0, 0.49, -0.2, 0.01);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, p.cor, 0.04, 0.44, 0.04, sx * 0.19, 0, sz * 0.19, 0.01);
  },
});
register('estante_livros', {
  category: 'escola', label: 'Estante de livros', description: 'Estante com prateleiras de livros coloridos.',
  params: { largura: [1.6, 'largura'], prateleiras: [4, 'prateleiras'], seed: [1, 'variação'] },
  variants: { baixa: { prateleiras: 2 } },
  make(g, p) {
    const r = rng(p.seed); const H = p.prateleiras * 0.42;
    bx(g, '#8d5a34', p.largura, H, 0.35, 0, 0, -0.02, 0.02);
    const cores = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00897b'];
    for (let i = 0; i < p.prateleiras; i++) {
      bx(g, '#6d4428', p.largura - 0.04, 0.03, 0.34, 0, i * 0.42 + 0.03, 0.02, 0.005);
      let x = -p.largura / 2 + 0.06;
      while (x < p.largura / 2 - 0.12) { const w = 0.05 + r() * 0.05; const h = 0.25 + r() * 0.1; bx(g, cores[Math.floor(r() * cores.length)], w, h, 0.25, x + w / 2, i * 0.42 + 0.06, 0.05, 0.005); x += w + 0.01; }
    }
  },
});
register('livro', {
  category: 'escola', label: 'Livro', description: 'Livro aberto sobre a mesa ou chão (abre com etapa).',
  params: { cor: ['#c0392b', 'cor da capa'], progress: [1, 'aberto 0..1'] }, variants: { azul: { cor: '#1e88e5' }, fechado: { progress: 0 } },
  make(g, p) {
    const lados = [-1, 1].map((s) => { const pv = new THREE.Group(); g.add(pv); bx(pv, p.cor, 0.3, 0.02, 0.4, s * 0.15, 0, 0, 0.005); bx(pv, '#fffaf0', 0.28, 0.03, 0.38, s * 0.15, 0.015, 0, 0.003); return { pv, s }; });
    const set = (q) => lados.forEach(({ pv, s }) => { pv.rotation.z = s > 0 ? -(1 - sm(cl(q))) * Math.PI * 0.98 : 0; });
    set(p.progress);
    g.userData.setProgress = set;
  },
});
register('globo_terrestre', {
  category: 'escola', label: 'Globo terrestre', description: 'Globo da Terra em suporte, girando devagar.',
  params: { tamanho: [0.6, 'diâmetro'], velocidade: [20, 'graus/s'] }, variants: { grande: { tamanho: 1.5 } },
  make(g, p) {
    const T = p.tamanho;
    cyl(g, '#8d5a34', T * 0.35, T * 0.4, T * 0.08, 0, 0, 0, 10);
    cyl(g, '#8d5a34', T * 0.03, T * 0.03, T * 0.4, 0, T * 0.08, 0, 6);
    const eixo = new THREE.Group(); eixo.position.y = T * 0.48 + T * 0.5; eixo.rotation.z = 0.4; g.add(eixo);
    const terra = new THREE.Group(); eixo.add(terra);
    ball(terra, '#2f86e0', T * 0.5, 0, 0, 0, [1, 1, 1], 2);
    const r = rng(3);
    for (let i = 0; i < 9; i++) { const a = r() * TAU; const b = (r() - 0.5) * 2.2; ball(terra, '#5fae4e', T * (0.12 + r() * 0.1), Math.cos(a) * Math.cos(b) * T * 0.47, Math.sin(b) * T * 0.42, Math.sin(a) * Math.cos(b) * T * 0.47, [1, 0.6, 1], 1); }
    mesh(new THREE.TorusGeometry(T * 0.56, T * 0.02, 4, 24, Math.PI * 1.3), '#c9a227', { rot: [0, 0, Math.PI * 0.85], parent: eixo });
    g.userData.update = (t) => { terra.rotation.y = (t * p.velocidade * Math.PI) / 180; };
  },
});
register('mochila', {
  category: 'escola', label: 'Mochila', description: 'Mochila escolar.',
  params: { cor: ['#e53935', 'cor'] }, variants: { azul: { cor: '#1e88e5' }, amarela: { cor: '#fdd835' } },
  make(g, p) { bx(g, p.cor, 0.36, 0.45, 0.2, 0, 0, 0, 0.07); bx(g, p.cor, 0.28, 0.2, 0.08, 0, 0.05, 0.12, 0.04); bx(g, '#263238', 0.3, 0.03, 0.04, 0, 0.4, 0, 0.01); },
});
register('relogio_parede', {
  category: 'escola', label: 'Relógio de parede', description: 'Relógio redondo com ponteiros andando ("acelera" faz o tempo passar rápido).',
  params: { tamanho: [0.5, 'diâmetro'], acelera: [60, 'quantas vezes mais rápido que o real'], altura: [2.2, 'altura na parede'] },
  variants: { rapido: { acelera: 3600 } },
  make(g, p) {
    const T = p.tamanho;
    const f = new THREE.Group(); f.position.set(0, p.altura, 0); g.add(f);
    m3(f, new THREE.CylinderGeometry(T / 2, T / 2, 0.06, 24), new THREE.MeshStandardMaterial({ color: '#ffffff' }), [0, 0, 0], [Math.PI / 2, 0, 0]);
    m3(f, new THREE.TorusGeometry(T / 2, 0.025, 6, 24), new THREE.MeshStandardMaterial({ color: '#263238' }));
    for (let i = 0; i < 12; i++) bx(f, '#263238', 0.015, 0.04, 0.01, Math.sin((i / 12) * TAU) * T * 0.4, Math.cos((i / 12) * TAU) * T * 0.4 - 0.02, 0.035, 0.002);
    const hora = new THREE.Group(); hora.position.z = 0.04; f.add(hora); bx(hora, '#263238', 0.025, T * 0.25, 0.01, 0, 0, 0, 0.004);
    const min = new THREE.Group(); min.position.z = 0.045; f.add(min); bx(min, '#e53935', 0.015, T * 0.38, 0.01, 0, 0, 0, 0.004);
    g.userData.update = (t) => { const s = t * p.acelera; min.rotation.z = -((s / 3600) % 1) * TAU; hora.rotation.z = -((s / 43200) % 1) * TAU - 1; };
  },
});

// ================= CIÊNCIA / LABORATÓRIO =================
function recipiente(g, p, forma) {
  const R = p.tamanho * 0.5; const H = p.tamanho * (forma === 'tubo' ? 2.8 : 1.3);
  let casca;
  let liq;
  if (forma === 'erlenmeyer') {
    casca = m3(g, new THREE.CylinderGeometry(R * 0.35, R, H, 16, 1, true), vidro(), [0, H / 2, 0]);
    liq = m3(g, new THREE.CylinderGeometry(R * 0.6, R * 0.97, 1, 16), new THREE.MeshStandardMaterial({ color: p.liquido, transparent: true, opacity: 0.8 }), [0, 0, 0]);
  } else {
    const r = forma === 'tubo' ? R * 0.35 : R;
    casca = m3(g, new THREE.CylinderGeometry(r, r, H, 16, 1, true), vidro(), [0, H / 2, 0]);
    m3(g, new THREE.CircleGeometry(r, 16), vidro(), [0, 0.005, 0], [-Math.PI / 2, 0, 0]);
    liq = m3(g, new THREE.CylinderGeometry(r * 0.95, r * 0.95, 1, 16), new THREE.MeshStandardMaterial({ color: p.liquido, transparent: true, opacity: 0.8 }), [0, 0, 0]);
  }
  void casca;
  const set = (q) => { const h = Math.max(0.001, H * 0.92 * cl(q)); liq.scale.y = h; liq.position.y = h / 2 + 0.005; liq.visible = q > 0.005; };
  set(p.nivel);
  g.userData.setProgress = set;
  if (p.borbulha) {
    const bs = Array.from({ length: 6 }, (_, i) => ball(g, '#ffffff', R * 0.08, (i % 3 - 1) * R * 0.3, 0, (i % 2 - 0.5) * R * 0.3, [1, 1, 1], 0));
    g.userData.update = (t) => bs.forEach((b, i) => { const f = (t * 0.8 + i / 6) % 1; b.position.y = f * H * 0.9 * p.nivel; b.visible = p.nivel > 0.1; });
  }
}
for (const [id, label] of [['bequer', 'Béquer'], ['erlenmeyer', 'Erlenmeyer'], ['tubo_ensaio', 'Tubo de ensaio']]) {
  register(id, {
    category: 'ciencia', label, description: `${label} de vidro com líquido; etapa = nível 0..1 (enchendo/esvaziando). "borbulha": true faz bolhas.`,
    params: { tamanho: [0.3, 'tamanho (m)'], liquido: ['#42a5f5', 'cor do líquido'], nivel: [0.6, 'nível 0..1'], borbulha: [false, 'bolhinhas subindo'] },
    variants: { verde: { liquido: '#66bb6a' }, roxo: { liquido: '#ab47bc', borbulha: true }, gigante: { tamanho: 1.2 } },
    make(g, p) { recipiente(g, p, id === 'tubo_ensaio' ? 'tubo' : id === 'erlenmeyer' ? 'erlenmeyer' : 'bequer'); },
  });
}
register('microscopio', {
  category: 'ciencia', label: 'Microscópio', description: 'Microscópio de laboratório.',
  params: { tamanho: [0.5, 'altura (m)'] }, variants: { grande: { tamanho: 1.4 } },
  make(g, p) {
    const k = p.tamanho / 0.5; const r = new THREE.Group(); r.scale.setScalar(k); g.add(r);
    bx(r, '#eceff1', 0.25, 0.04, 0.3, 0, 0, 0, 0.02);
    if (versaoDoCenario() >= 7) bx(r, '#eceff1', 0.06, 0.32, 0.12, 0, 0.04, -0.07, 0.02); // V7.2: braço encosta na platina e no tubo
    else bx(r, '#eceff1', 0.06, 0.32, 0.06, 0, 0.04, -0.1, 0.02);
    bx(r, '#263238', 0.18, 0.02, 0.16, 0, 0.16, 0.03, 0.005);
    const tubo = m3(r, new THREE.CylinderGeometry(0.035, 0.03, 0.26, 10), new THREE.MeshStandardMaterial({ color: '#eceff1' }), [0, 0.34, 0.02], [0.35, 0, 0]);
    void tubo;
    cyl(r, '#263238', 0.03, 0.03, 0.06, 0, 0.45, -0.02, 8);
    cyl(r, '#90a4ae', 0.02, 0.025, 0.07, 0, 0.17, 0.03, 8);
  },
});
register('bico_bunsen', {
  category: 'ciencia', label: 'Bico de Bunsen', description: 'Queimador de laboratório com chama azul que tremula (acesa=false apaga).',
  params: { acesa: [true, 'chama acesa'] }, variants: { apagado: { acesa: false } },
  make(g, p) {
    cyl(g, '#546e7a', 0.08, 0.1, 0.03, 0, 0, 0, 10); cyl(g, '#90a4ae', 0.025, 0.03, 0.2, 0, 0.03, 0, 8);
    const ch = m3(g, new THREE.ConeGeometry(0.035, 0.16, 8), brilha('#42a5f5', 1.4), [0, 0.31, 0]);
    ch.material.transparent = true; ch.material.opacity = 0.85; ch.visible = p.acesa;
    g.userData.update = (t) => { ch.scale.set(1, 1 + Math.sin(t * 20) * 0.12, 1); };
  },
});
register('ima', {
  category: 'ciencia', label: 'Ímã', description: 'Ímã em ferradura vermelho com pontas prateadas (combine com fluxos para linhas de força).',
  params: { tamanho: [0.6, 'altura (m)'] }, variants: { grande: { tamanho: 1.5 } },
  make(g, p) {
    const k = p.tamanho / 0.6; const r = new THREE.Group(); r.scale.setScalar(k); r.position.y = 0.3 * k; g.add(r);
    m3(r, new THREE.TorusGeometry(0.18, 0.07, 8, 16, Math.PI), new THREE.MeshStandardMaterial({ color: '#e53935', flatShading: true }), [0, 0.05, 0], [0, 0, 0]);
    for (const s of [-1, 1]) { bx(r, '#e53935', 0.14, 0.2, 0.14, s * 0.18, -0.15, 0, 0.02); bx(r, '#cfd8dc', 0.145, 0.08, 0.145, s * 0.18, -0.23, 0, 0.02); }
  },
});
register('pilha', {
  category: 'ciencia', label: 'Pilha / bateria', description: 'Pilha grande com polos + e − (energia, circuito).',
  params: { tamanho: [0.6, 'altura (m)'], cor: ['#ffb300', 'cor'] }, variants: { verde: { cor: '#43a047' } },
  make(g, p) {
    const T = p.tamanho;
    cyl(g, '#263238', T * 0.22, T * 0.22, T * 0.55, 0, 0, 0, 16);
    cyl(g, p.cor, T * 0.225, T * 0.225, T * 0.4, 0, T * 0.55, 0, 16);
    cyl(g, '#b0bec5', T * 0.07, T * 0.07, T * 0.06, 0, T * 0.95, 0, 10);
    placaTexto(g, '+', T * 0.2, T * 0.2, { cor: '#263238', pos: [0, T * 0.78, T * 0.23] });
  },
});
register('lampada', {
  category: 'ciencia', label: 'Lâmpada', description: 'Lâmpada incandescente que ACENDE com etapa/progress (0 apagada, 1 acesa).',
  params: { tamanho: [0.4, 'altura (m)'], progress: [1, 'brilho 0..1'], cor: ['#ffe066', 'cor da luz'] },
  variants: { apagada: { progress: 0 } },
  make(g, p) {
    const T = p.tamanho;
    cyl(g, '#9aa3ad', T * 0.14, T * 0.12, T * 0.25, 0, 0, 0, 10);
    const bulbo = m3(g, new THREE.SphereGeometry(T * 0.3, 14, 10), new THREE.MeshStandardMaterial({ color: '#fffbe6', transparent: true, opacity: 0.6, emissive: p.cor, emissiveIntensity: 0 }), [0, T * 0.52, 0]);
    const fil = m3(g, new THREE.TorusGeometry(T * 0.06, T * 0.01, 4, 10, Math.PI), brilha(p.cor, 0), [0, T * 0.45, 0]);
    const luz = new THREE.PointLight(p.cor, 0, T * 12, 1.5); luz.position.y = T * 0.52; g.add(luz);
    const set = (q) => { const k = cl(q); bulbo.material.emissiveIntensity = 1.6 * k; bulbo.material.opacity = 0.6 + 0.35 * k; fil.material.emissiveIntensity = 2 * k; luz.intensity = 3 * k; };
    set(p.progress);
    g.userData.setProgress = set;
  },
});
register('circuito', {
  category: 'ciencia', label: 'Circuito elétrico', description: 'Pilha + fios + interruptor + lâmpada numa base. etapa: 0 desligado → 1 ligado (lâmpada acende). Use fluxo "eletricidade" com caminho pelos fios.',
  params: { progress: [1, 'ligado 0..1'] }, variants: { desligado: { progress: 0 } },
  make(g, p) {
    bx(g, '#a9743f', 2, 0.06, 1.2, 0, 0, 0, 0.02);
    cyl(g, '#263238', 0.1, 0.1, versaoDoCenario() >= 7 ? 0.42 : 0.32, -0.6, 0.06, 0.2, 12).rotation.z = Math.PI / 2; // V7.2: pilha encosta nos fios
    const pil = g.children[g.children.length - 1]; pil.position.set(-0.6, 0.16, 0.2);
    const fio = (a, b) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = d.length(); const m = mesh(cylinder(0.015, 0.015, L, 5), '#e53935', { parent: g }); m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); };
    fio([-0.4, 0.16, 0.2], [0.6, 0.12, 0.2]); fio([0.6, 0.12, 0.2], [0.6, 0.12, -0.3]); fio([0.6, 0.12, -0.3], [0.15, 0.12, -0.3]); fio([-0.15, 0.12, -0.3], [-0.8, 0.12, -0.3]); fio([-0.8, 0.12, -0.3], [-0.8, 0.16, 0.2]);
    bx(g, '#455a64', 0.3, 0.04, 0.12, 0, 0.06, -0.3, 0.01);
    const alav = new THREE.Group(); alav.position.set(-0.13, 0.12, -0.3); g.add(alav); bx(alav, '#b0bec5', 0.3, 0.02, 0.03, 0.15, 0, 0, 0.005);
    const lg = new THREE.Group(); lg.position.set(0.6, 0.06, 0.2); g.add(lg);
    cyl(lg, '#9aa3ad', 0.05, 0.05, 0.08, 0, 0, 0, 8);
    const bulbo = m3(lg, new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshStandardMaterial({ color: '#fffbe6', transparent: true, opacity: 0.7, emissive: '#ffe066', emissiveIntensity: 0 }), [0, 0.17, 0]);
    const luz = new THREE.PointLight('#ffe066', 0, 5, 1.5); luz.position.set(0, 0.17, 0); lg.add(luz);
    const set = (q) => { const k = cl(q); alav.rotation.z = (1 - k) * 0.6; bulbo.material.emissiveIntensity = 2 * k; luz.intensity = 3 * k; };
    set(p.progress);
    g.userData.setProgress = set;
  },
});
register('alavanca', {
  category: 'ciencia', label: 'Alavanca', description: 'Gangorra/alavanca sobre apoio triangular. etapa: -1..1 vira para um lado ou outro (0 = equilíbrio, use [[t,0],[t2,1]]).',
  params: { comprimento: [4, 'comprimento'], progress: [0, 'inclinação 0..1 (para baixo do lado direito)'] }, variants: { inclinada: { progress: 1 } },
  make(g, p) {
    mesh(new THREE.ConeGeometry(0.35, 0.6, 3), '#8d6e63', { pos: [0, 0.3, 0], parent: g });
    const barra = new THREE.Group(); barra.position.y = 0.62; g.add(barra);
    bx(barra, '#a9743f', p.comprimento, 0.08, 0.3, 0, -0.04, 0, 0.02);
    const set = (q) => { barra.rotation.z = -(cl(q) * 2 - 1) * 0.25 - 0.25 + 0.25 * 2 * (1 - 0.5); barra.rotation.z = -0.28 * (cl(q) * 2 - 1); };
    set(p.progress + 0.5);
    g.userData.setProgress = (q) => set(q * 0.5 + 0.5);
  },
});
register('polia', {
  category: 'ciencia', label: 'Polia', description: 'Polia num suporte com corda e peso. etapa 0..1 sobe o peso (a roda gira).',
  params: { altura: [3, 'altura do suporte'], progress: [0, 'peso subindo 0..1'] }, variants: { erguido: { progress: 1 } },
  make(g, p) {
    const H = p.altura;
    for (const s of [-1, 1]) bx(g, '#795548', 0.1, H, 0.1, s * 0.5, 0, 0, 0.02);
    bx(g, '#795548', 1.1, 0.1, 0.12, 0, H, 0, 0.02);
    const roda = new THREE.Group(); roda.position.set(0, H - 0.3, 0); g.add(roda);
    m3(roda, new THREE.CylinderGeometry(0.25, 0.25, 0.08, 16), new THREE.MeshStandardMaterial({ color: '#9aa3ad', flatShading: true }), [0, 0, 0], [Math.PI / 2, 0, 0]);
    const v7 = versaoDoCenario() >= 7; // V7.2: suporte da roda preso na trave; peso apoiado no chão
    bx(roda, '#455a64', 0.04, v7 ? 0.5 : 0.4, 0.09, 0, -0.2, 0, 0.01);
    const corda1 = bx(g, '#d7b27a', 0.025, 1, 0.025, -0.25, 0, 0, 0.005);
    const corda2 = bx(g, '#d7b27a', 0.025, 1, 0.025, 0.25, 0, 0, 0.005);
    const peso = new THREE.Group(); g.add(peso); bx(peso, '#455a64', 0.35, 0.35, 0.35, 0, 0, 0, 0.04);
    const set = (q) => { const y = (v7 ? 0 : 0.05) + cl(q) * (H - 1.2); peso.position.set(0.25, y, 0); const L2 = Math.max(0.01, H - 0.3 - y - 0.35); corda2.scale.y = L2; corda2.position.y = y + 0.35 + L2 / 2; corda1.scale.y = H - 0.6; corda1.position.y = 0.3 + (H - 0.6) / 2; roda.rotation.z = -cl(q) * 6; };
    set(p.progress);
    g.userData.setProgress = set;
  },
});
register('plano_inclinado', {
  category: 'ciencia', label: 'Plano inclinado', description: 'Rampa de madeira (física: rampa, atrito). Coloque uma caixa/bola com "anim pos" descendo.',
  params: { comprimento: [4, 'comprimento'], angulo: [25, 'graus'] }, variants: { ingreme: { angulo: 40 } },
  make(g, p) {
    const a = (p.angulo * Math.PI) / 180; const L = p.comprimento; const h = Math.sin(a) * L; const b = Math.cos(a) * L;
    const sh = new THREE.Shape([new THREE.Vector2(-b / 2, 0), new THREE.Vector2(b / 2, 0), new THREE.Vector2(-b / 2, h)]);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }); geo.translate(0, 0, -0.5);
    mesh(geo, '#c49a6c', { parent: g });
  },
});
register('pendulo', {
  category: 'ciencia', label: 'Pêndulo', description: 'Pêndulo balançando num suporte (período ajustável).',
  params: { comprimento: [1.5, 'comprimento do fio'], amplitude: [30, 'graus'], periodo: [2, 'segundos por ida e volta'] }, variants: { longo: { comprimento: 3, periodo: 3.4 } },
  make(g, p) {
    const H = p.comprimento + 0.6;
    bx(g, '#795548', 0.8, 0.06, 0.4, 0, 0, 0, 0.02); bx(g, '#795548', 0.06, H, 0.06, -0.3, 0, 0, 0.01); bx(g, '#795548', 0.5, 0.06, 0.06, -0.08, H - 0.06, 0, 0.01);
    const piv = new THREE.Group(); piv.position.set(0.1, H - 0.06, 0); g.add(piv);
    bx(piv, '#9e9e9e', 0.012, p.comprimento, 0.012, 0, -p.comprimento, 0, 0.003);
    ball(piv, '#e53935', 0.12, 0, -p.comprimento, 0, [1, 1, 1], 1);
    g.userData.update = (t) => { piv.rotation.z = Math.sin((t / p.periodo) * TAU) * (p.amplitude * Math.PI) / 180; };
  },
});
register('mola', {
  category: 'ciencia', label: 'Mola', description: 'Mola que comprime/estica com etapa (0 = esticada, 1 = comprimida) ou oscila sozinha ("oscila": true).',
  params: { altura: [1, 'altura esticada'], progress: [0, 'compressão 0..1'], oscila: [false, 'quica sozinha'] }, variants: { oscilando: { oscila: true } },
  make(g, p) {
    const pts = []; for (let i = 0; i <= 120; i++) { const a = i / 120; pts.push(new THREE.Vector3(Math.cos(a * TAU * 8) * 0.15, a, Math.sin(a * TAU * 8) * 0.15)); }
    const mola = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.02, 5), '#90a4ae', { parent: g });
    const peso = new THREE.Group(); g.add(peso); bx(peso, '#e53935', 0.4, 0.2, 0.4, 0, 0, 0, 0.03);
    const set = (q) => { const h = p.altura * (1 - 0.6 * cl(q)); mola.scale.y = h; peso.position.y = h; };
    set(p.progress);
    g.userData.setProgress = set;
    if (p.oscila) g.userData.update = (t) => set(0.5 + 0.5 * Math.sin(t * 4));
  },
});
register('balanca', {
  category: 'ciencia', label: 'Balança de pratos', description: 'Balança de dois pratos. etapa 0..1 pende para a direita (0.5 = equilíbrio).',
  params: { progress: [0.5, 'inclinação 0..1'] }, variants: { pesada_direita: { progress: 1 } },
  make(g, p) {
    cyl(g, '#c9a227', 0.25, 0.3, 0.08, 0, 0, 0, 12); cyl(g, '#c9a227', 0.04, 0.04, 1.2, 0, 0.08, 0, 8);
    const braco = new THREE.Group(); braco.position.y = 1.28; g.add(braco); bx(braco, '#c9a227', 1.4, 0.05, 0.05, 0, -0.025, 0, 0.01);
    const pratos = [-1, 1].map((s) => { const pr = new THREE.Group(); braco.add(pr); pr.position.x = s * 0.68; bx(pr, '#9e9e9e', 0.01, 0.5, 0.01, 0, -0.5, 0, 0.002); cyl(pr, '#c9a227', 0.22, 0.18, 0.05, 0, -0.55, 0, 14); return pr; });
    const set = (q) => { braco.rotation.z = -(cl(q) - 0.5) * 0.5; pratos.forEach((pr) => { pr.rotation.z = -braco.rotation.z; }); };
    set(p.progress);
    g.userData.setProgress = set;
  },
});
register('prisma', {
  category: 'ciencia', label: 'Prisma', description: 'Prisma de vidro (luz → arco-íris). Junte fluxos "luz" entrando e o asset arco_iris saindo.',
  params: { tamanho: [0.6, 'tamanho'] }, variants: { grande: { tamanho: 1.5 } },
  make(g, p) { m3(g, new THREE.CylinderGeometry(p.tamanho * 0.5, p.tamanho * 0.5, p.tamanho, 3), vidro('#e1f5fe', 0.5), [0, p.tamanho / 2, 0], [0, 0, 0]); },
});
register('termometro', {
  category: 'ciencia', label: 'Termômetro', description: 'Termômetro grande de pé; etapa 0..1 sobe o vermelho (esfriar/esquentar). Combine com texto "60 °C".',
  params: { altura: [1.6, 'altura (m)'], progress: [0.4, 'temperatura 0..1'], cor: ['#e53935', 'cor do líquido'] },
  variants: { quente: { progress: 0.95 }, frio: { progress: 0.1, cor: '#42a5f5' } },
  make(g, p) {
    const H = p.altura;
    m3(g, new THREE.CapsuleGeometry(H * 0.06, H * 0.8, 6, 12), vidro('#ffffff', 0.55), [0, H * 0.55, 0]);
    ball(g, p.cor, H * 0.1, 0, H * 0.1, 0, [1, 1, 1], 1);
    const col = bx(g, p.cor, H * 0.05, 1, H * 0.05, 0, H * 0.12, 0, 0.005);
    for (let i = 0; i < 8; i++) bx(g, '#455a64', H * 0.05, 0.012, 0.01, H * 0.09, H * (0.25 + i * 0.09), H * 0.04, 0.002);
    const set = (q) => { col.scale.y = Math.max(0.01, H * 0.78 * cl(q)); };
    set(p.progress);
    g.userData.setProgress = set;
  },
});
const CORES_ATOMO = { H: '#ffffff', O: '#e53935', C: '#424242', N: '#1e88e5', Na: '#ab47bc', Cl: '#43a047', S: '#fdd835', P: '#ff9800', Fe: '#8d6e63', Ca: '#b0bec5' };
register('atomo', {
  category: 'ciencia', label: 'Átomo', description: 'Átomo: núcleo (prótons e nêutrons) com elétrons girando em órbitas.',
  params: { tamanho: [1.5, 'diâmetro (m)'], eletrons: [3, 'quantos elétrons'], altura: [1.5, 'altura do centro'] }, variants: { grande: { tamanho: 3, eletrons: 6 } },
  make(g, p) {
    const T = p.tamanho / 2;
    const c = new THREE.Group(); c.position.y = Math.max(p.altura, T * 1.12); g.add(c);
    for (let i = 0; i < 8; i++) ball(c, i % 2 ? '#e53935' : '#90a4ae', T * 0.12, Math.cos(i * 2.4) * T * 0.1, Math.sin(i * 1.7) * T * 0.1, Math.sin(i * 2.4) * T * 0.1, [1, 1, 1], 1);
    const orbs = [];
    for (let i = 0; i < p.eletrons; i++) {
      const o = new THREE.Group(); o.rotation.set((i * Math.PI) / p.eletrons, 0, i * 0.8); c.add(o);
      const anel = m3(o, new THREE.TorusGeometry(T, 0.012, 4, 40), new THREE.MeshBasicMaterial({ color: '#90caf9', transparent: true, opacity: 0.6 })); void anel;
      const e = ball(o, '#42a5f5', T * 0.07, T, 0, 0, [1, 1, 1], 1); e.material = brilha('#42a5f5', 0.8);
      orbs.push({ e, f: i * 1.3, v: 2 + i * 0.3 });
    }
    g.userData.update = (t) => orbs.forEach(({ e, f, v }) => { e.position.set(Math.cos(t * v + f) * T, Math.sin(t * v + f) * T, 0); });
  },
});
register('molecula', {
  category: 'ciencia', label: 'Molécula', description: 'Molécula de bolinhas e ligações pela fórmula: H2O, CO2, O2, CH4, NaCl, NH3, H2, N2. Gira devagar.',
  params: { formula: ['H2O', 'H2O | CO2 | O2 | CH4 | NaCl | NH3 | H2 | N2'], tamanho: [1, 'tamanho'], altura: [1.2, 'altura do centro'] },
  variants: { co2: { formula: 'CO2' }, metano: { formula: 'CH4' }, sal: { formula: 'NaCl' }, oxigenio: { formula: 'O2' } },
  make(g, p) {
    const k = p.tamanho; const c = new THREE.Group(); c.position.y = p.altura; g.add(c);
    const L = {
      H2O: [['O', [0, 0, 0]], ['H', [-0.75, -0.55, 0]], ['H', [0.75, -0.55, 0]]], CO2: [['C', [0, 0, 0]], ['O', [-1, 0, 0]], ['O', [1, 0, 0]]],
      O2: [['O', [-0.5, 0, 0]], ['O', [0.5, 0, 0]]], N2: [['N', [-0.5, 0, 0]], ['N', [0.5, 0, 0]]], H2: [['H', [-0.35, 0, 0]], ['H', [0.35, 0, 0]]],
      CH4: [['C', [0, 0, 0]], ['H', [0, 0.95, 0]], ['H', [0.9, -0.32, 0]], ['H', [-0.45, -0.32, 0.78]], ['H', [-0.45, -0.32, -0.78]]],
      NH3: [['N', [0, 0.1, 0]], ['H', [0.85, -0.35, 0]], ['H', [-0.42, -0.35, 0.74]], ['H', [-0.42, -0.35, -0.74]]], NaCl: [['Na', [-0.55, 0, 0]], ['Cl', [0.55, 0, 0]]],
    }[p.formula] || [['O', [0, 0, 0]]];
    const raio = (el) => (el === 'H' ? 0.28 : el === 'Cl' || el === 'Na' ? 0.5 : 0.42);
    for (const [el, pos] of L) ball(c, CORES_ATOMO[el] || '#bdbdbd', raio(el) * k, pos[0] * k, pos[1] * k, pos[2] * k, [1, 1, 1], 2);
    for (let i = 1; i < L.length; i++) { const a = new THREE.Vector3(...L[0][1]).multiplyScalar(k); const b = new THREE.Vector3(...L[i][1]).multiplyScalar(k); const d = b.clone().sub(a); const m = mesh(cylinder(0.07 * k, 0.07 * k, d.length(), 6), '#cfd8dc', { parent: c }); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); }
    g.userData.update = (t) => { c.rotation.y = t * 0.6; };
  },
});
register('cristal', {
  category: 'ciencia', label: 'Cristal', description: 'Cristal brilhante (minerais, sal, açúcar, quartzo).',
  params: { tamanho: [0.8, 'altura'], cor: ['#b388ff', 'cor'] }, variants: { azul: { cor: '#80d8ff' }, sal: { cor: '#ffffff' } },
  make(g, p) { for (let i = 0; i < 5; i++) { const h = p.tamanho * (0.6 + (i % 3) * 0.25); const m = m3(g, new THREE.CylinderGeometry(0, h * 0.18, h, 6), new THREE.MeshStandardMaterial({ color: p.cor, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.85, flatShading: true }), [Math.cos(i * 1.3) * h * 0.15, h / 2, Math.sin(i * 1.3) * h * 0.15], [Math.cos(i) * 0.3, 0, Math.sin(i) * 0.3]); void m; } },
});
register('dna', {
  category: 'ciencia', label: 'DNA', description: 'Dupla hélice de DNA girando.',
  params: { altura: [3, 'altura'] }, variants: { grande: { altura: 6 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = 0.2; g.add(c);
    const n = Math.round(p.altura * 7); const cores = ['#e53935', '#43a047', '#1e88e5', '#fdd835'];
    for (let i = 0; i < n; i++) {
      const a = i * 0.5; const y = (i / n) * p.altura; const R = 0.45;
      for (const s of [0, Math.PI]) ball(c, s ? '#7e57c2' : '#26c6da', 0.07, Math.cos(a + s) * R, y, Math.sin(a + s) * R, [1, 1, 1], 1);
      const m = mesh(cylinder(0.025, 0.025, R * 2, 5), cores[i % 4], { pos: [0, y, 0], rot: [0, -a, Math.PI / 2], parent: c }); void m;
    }
    g.userData.update = (t) => { c.rotation.y = t * 0.8; };
  },
});

// ================= CORPO HUMANO =================
function orgao(parent, cor, pos, esc, det = 2) { return ball(parent, cor, 1, pos[0], pos[1], pos[2], esc, det); }
register('coracao', {
  category: 'corpo', label: 'Coração', description: 'Coração cartoon que BATE (ritmo em bpm), com artérias.',
  params: { tamanho: [1, 'tamanho (m)'], bpm: [72, 'batidas por minuto'], altura: [1.2, 'altura do centro'] }, variants: { acelerado: { bpm: 140 }, grande: { tamanho: 2 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c);
    const k = p.tamanho * 0.5;
    orgao(c, '#e53935', [-0.28 * k, 0.15 * k, 0], [0.42 * k, 0.45 * k, 0.4 * k]);
    orgao(c, '#e53935', [0.28 * k, 0.15 * k, 0], [0.42 * k, 0.45 * k, 0.4 * k]);
    m3(c, new THREE.ConeGeometry(0.58 * k, 0.9 * k, 12), new THREE.MeshStandardMaterial({ color: '#e53935', flatShading: true }), [0, -0.3 * k, 0], [Math.PI, 0, 0]);
    cyl(c, '#1e88e5', 0.1 * k, 0.12 * k, 0.4 * k, -0.15 * k, 0.4 * k, -0.05 * k, 8);
    m3(c, new THREE.TorusGeometry(0.2 * k, 0.07 * k, 6, 12, Math.PI), new THREE.MeshStandardMaterial({ color: '#c62828' }), [0.12 * k, 0.6 * k, 0], [0, 0, 0]);
    olhosOrg(c, 0.16 * k, 0.15 * k, 0.4 * k, 0.07 * k);
    g.userData.update = (t) => { const f = (t * p.bpm) / 60; const b = Math.pow(Math.max(0, Math.sin(f * TAU)), 8) + 0.5 * Math.pow(Math.max(0, Math.sin(f * TAU - 0.9)), 8); c.scale.setScalar(1 + 0.08 * b); };
  },
});
function olhosOrg(c, x, y, z, r) { for (const s of [-1, 1]) { ball(c, '#ffffff', r, s * x, y, z, [1, 1, 0.6], 1); ball(c, '#111', r * 0.5, s * x, y, z + r * 0.5, [1, 1, 0.5], 1); } }
register('pulmao', {
  category: 'corpo', label: 'Pulmões', description: 'Par de pulmões com traqueia que RESPIRAM (enchem e esvaziam).',
  params: { tamanho: [1.2, 'altura (m)'], respiracoes: [15, 'por minuto'], altura: [1.2, 'altura do centro'] }, variants: { ofegante: { respiracoes: 40 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c); const k = p.tamanho * 0.5;
    const lados = [-1, 1].map((s) => { const l = new THREE.Group(); l.position.x = s * 0.32 * k; c.add(l); orgao(l, '#f48fb1', [0, -0.1 * k, 0], [0.3 * k, 0.6 * k, 0.28 * k]); return l; });
    cyl(c, '#f8bbd0', 0.07 * k, 0.07 * k, 0.55 * k, 0, 0.2 * k, 0, 8);
    for (const s of [-1, 1]) { const b = mesh(cylinder(0.05 * k, 0.05 * k, 0.35 * k, 6), '#f8bbd0', { pos: [s * 0.13 * k, 0.12 * k, 0], rot: [0, 0, s * 0.9], parent: c }); void b; }
    g.userData.update = (t) => { const r = 0.5 + 0.5 * Math.sin((t * p.respiracoes * TAU) / 60); lados.forEach((l) => l.scale.set(1 + 0.12 * r, 1 + 0.06 * r, 1 + 0.12 * r)); };
  },
});
register('cerebro', {
  category: 'corpo', label: 'Cérebro', description: 'Cérebro rosado com dobras; "pensando": true faz pulsos de luz (sinapses).',
  params: { tamanho: [1, 'tamanho'], pensando: [false, 'pisca luzinhas'], altura: [1.3, 'altura do centro'] }, variants: { pensando: { pensando: true } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c); const k = p.tamanho * 0.5;
    const r = rng(5);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) orgao(c, i % 2 ? '#f48fb1' : '#f06292', [s * (0.25 + r() * 0.15) * k, (r() - 0.3) * 0.5 * k, (r() - 0.5) * 0.9 * k], [0.25 * k, 0.22 * k, 0.28 * k], 1);
    orgao(c, '#ec407a', [0, -0.35 * k, -0.35 * k], [0.25 * k, 0.15 * k, 0.2 * k], 1);
    const luzes = Array.from({ length: 6 }, (_, i) => { const b = ball(c, '#fff59d', 0.05 * k, Math.cos(i * 2) * 0.4 * k, 0.3 * k, Math.sin(i * 2) * 0.4 * k, [1, 1, 1], 0); b.material = brilha('#fff59d', 2); b.visible = false; return b; });
    if (p.pensando) g.userData.update = (t) => luzes.forEach((b, i) => { b.visible = Math.sin(t * 7 + i * 1.7) > 0.6; });
  },
});
register('estomago', {
  category: 'corpo', label: 'Estômago', description: 'Estômago em J com suco gástrico (use corte/opacidade para ver por dentro; ele se contrai).',
  params: { tamanho: [1, 'tamanho'], altura: [1.1, 'altura do centro'] }, variants: { grande: { tamanho: 2 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c); const k = p.tamanho * 0.5;
    orgao(c, '#f48fb1', [0, 0, 0], [0.5 * k, 0.4 * k, 0.32 * k]);
    orgao(c, '#f48fb1', [0.45 * k, -0.25 * k, 0], [0.25 * k, 0.2 * k, 0.22 * k]);
    cyl(c, '#f8bbd0', 0.09 * k, 0.09 * k, 0.5 * k, -0.25 * k, 0.25 * k, 0, 8);
    orgao(c, '#ffeb3b', [0, -0.12 * k, 0], [0.4 * k, 0.15 * k, 0.25 * k], 1);
    g.userData.update = (t) => { c.scale.set(1 + 0.04 * Math.sin(t * 2), 1 - 0.03 * Math.sin(t * 2), 1); };
  },
});
register('dente', {
  category: 'corpo', label: 'Dente', description: 'Dente molar grande com raízes (use corte para mostrar esmalte, dentina e polpa; "carie": true).',
  params: { tamanho: [1, 'altura'], carie: [false, 'mancha de cárie'] }, variants: { carie: { carie: true } },
  make(g, p) {
    const k = p.tamanho;
    bx(g, '#fafafa', 0.6 * k, 0.45 * k, 0.55 * k, 0, 0.45 * k, 0, 0.15 * k);
    for (const s of [-1, 1]) m3(g, new THREE.ConeGeometry(0.13 * k, 0.5 * k, 8), new THREE.MeshStandardMaterial({ color: '#f3e5c8' }), [s * 0.15 * k, 0.25 * k, 0], [Math.PI, 0, 0]);
    orgao(g, '#ef9a9a', [0, 0.62 * k, 0], [0.12 * k, 0.1 * k, 0.1 * k], 1);
    if (p.carie) orgao(g, '#4e342e', [0.15 * k, 0.88 * k, 0.12 * k], [0.12 * k, 0.04 * k, 0.12 * k], 1);
  },
});
register('olho', {
  category: 'corpo', label: 'Olho', description: 'Globo ocular gigante (íris, pupila que dilata com etapa 0..1).',
  params: { tamanho: [1, 'diâmetro'], cor: ['#4e7d3a', 'cor da íris'], progress: [0.4, 'pupila 0..1'], altura: [1.2, 'altura do centro'] }, variants: { azul: { cor: '#1e88e5' }, castanho: { cor: '#6d4c41' } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c); const R = p.tamanho / 2;
    orgao(c, '#ffffff', [0, 0, 0], [R, R, R], 2);
    for (let i = 0; i < 4; i++) { const v = mesh(cylinder(0.008, 0.008, R * 0.8, 4), '#e57373', { pos: [Math.cos(i * 1.6) * R * 0.5, Math.sin(i * 1.6) * R * 0.5, -R * 0.6], rot: [Math.PI / 2, 0, i], parent: c }); void v; }
    const iris = m3(c, new THREE.CircleGeometry(R * 0.45, 20), new THREE.MeshStandardMaterial({ color: p.cor }), [0, 0, R * 0.99]);
    const pup = m3(c, new THREE.CircleGeometry(R * 0.2, 20), new THREE.MeshBasicMaterial({ color: '#111' }), [0, 0, R * 1.0]);
    void iris;
    const set = (q) => pup.scale.setScalar(0.5 + cl(q) * 1.6);
    set(p.progress);
    g.userData.setProgress = set;
  },
});
register('celula', {
  category: 'corpo', label: 'Célula', description: 'Célula em corte (membrana, núcleo, organelas). tipo: animal | vegetal (parede verde e cloroplastos).',
  params: { tipo: ['animal', 'animal | vegetal'], tamanho: [2, 'diâmetro'] }, variants: { vegetal: { tipo: 'vegetal' } },
  make(g, p) {
    const R = p.tamanho / 2; const veg = p.tipo === 'vegetal';
    const corpo = veg ? m3(g, new THREE.BoxGeometry(R * 2, R * 0.6, R * 1.5), new THREE.MeshStandardMaterial({ color: '#c5e1a5', transparent: true, opacity: 0.55, depthWrite: false }), [0, R * 0.3, 0])
      : m3(g, new THREE.SphereGeometry(R, 20, 10), new THREE.MeshStandardMaterial({ color: '#f8bbd0', transparent: true, opacity: 0.45, depthWrite: false }), [0, R * 0.35, 0], [0, 0, 0], [1, 0.35, 1]);
    void corpo;
    if (veg) bx(g, '#558b2f', R * 2.1, R * 0.05, R * 1.6, 0, 0, 0, 0.02);
    orgao(g, '#7e57c2', [R * 0.2, R * 0.3, 0], [R * 0.3, R * 0.2, R * 0.3]);
    orgao(g, '#4527a0', [R * 0.2, R * 0.36, 0], [R * 0.12, R * 0.1, R * 0.12], 1);
    const r = rng(2);
    for (let i = 0; i < 6; i++) orgao(g, '#ff7043', [(r() - 0.5) * R * 1.2, R * 0.25, (r() - 0.5) * R], [R * 0.14, R * 0.06, R * 0.08], 1);
    if (veg) for (let i = 0; i < 8; i++) orgao(g, '#2e7d32', [(r() - 0.5) * R * 1.5, R * 0.3, (r() - 0.5) * R * 1.1], [R * 0.1, R * 0.05, R * 0.07], 1);
  },
});
register('neuronio', {
  category: 'corpo', label: 'Neurônio', description: 'Neurônio com dendritos e axônio; use fluxo "eletricidade" pelo axônio para o impulso nervoso.',
  params: { comprimento: [4, 'comprimento do axônio'], altura: [1.2, 'altura'] }, variants: { longo: { comprimento: 7 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c);
    orgao(c, '#ba68c8', [0, 0, 0], [0.4, 0.35, 0.4]);
    orgao(c, '#6a1b9a', [0, 0.05, 0.1], [0.14, 0.14, 0.14], 1);
    for (let i = 0; i < 6; i++) { const d = mesh(cylinder(0.02, 0.06, 0.9, 5), '#ce93d8', { pos: [-Math.cos(i * 1.05) * 0.5, Math.sin(i * 1.05) * 0.5, 0], rot: [0, 0, i * 1.05 + Math.PI / 2], parent: c }); void d; }
    const ax = mesh(cylinder(0.06, 0.06, p.comprimento, 8), '#ce93d8', { pos: [p.comprimento / 2 + 0.3, 0, 0], rot: [0, 0, Math.PI / 2], parent: c }); void ax;
    for (let i = 1; i < 5; i++) orgao(c, '#fff3e0', [0.3 + (i * p.comprimento) / 5, 0, 0], [0.18, 0.12, 0.12], 1);
    for (let i = 0; i < 3; i++) orgao(c, '#ab47bc', [p.comprimento + 0.4, (i - 1) * 0.2, 0], [0.1, 0.1, 0.1], 1);
  },
});
register('vaso_sanguineo', {
  category: 'corpo', label: 'Vaso sanguíneo', description: 'Veia/artéria transparente; use fluxo "celulas" com "caminho" igual aos pontos para o sangue correr.',
  params: { pontos: [[[-3, 1, 0], [0, 1.4, 0], [3, 1, 0]], 'pontos [x,y,z]'], raio: [0.35, 'raio'], cor: ['#e57373', 'cor'] }, variants: { veia: { cor: '#7986cb' } },
  make(g, p) {
    const curva = new THREE.CatmullRomCurve3(p.pontos.map((q) => new THREE.Vector3(...q)));
    m3(g, new THREE.TubeGeometry(curva, 40, p.raio, 12), new THREE.MeshStandardMaterial({ color: p.cor, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
  },
});
register('corpo_humano', {
  category: 'corpo', label: 'Corpo humano (translúcido)', description: 'Silhueta humana transparente com órgãos visíveis (cérebro, pulmões, coração, estômago, intestino). O coração bate.',
  params: { altura: [1.8, 'altura (m)'] }, variants: { gigante: { altura: 4 } },
  make(g, p) {
    const k = p.altura / 1.8;
    const pele = new THREE.MeshStandardMaterial({ color: '#90caf9', transparent: true, opacity: 0.25, depthWrite: false, roughness: 0.3 });
    const partes = [[[0, 1.62, 0], [0.13, 0.15, 0.14]], [[0, 1.25, 0], [0.22, 0.28, 0.13]], [[0, 0.92, 0], [0.19, 0.14, 0.12]], [[-0.1, 0.45, 0], [0.07, 0.42, 0.07]], [[0.1, 0.45, 0], [0.07, 0.42, 0.07]], [[-0.3, 1.1, 0], [0.05, 0.34, 0.05]], [[0.3, 1.1, 0], [0.05, 0.34, 0.05]]];
    for (const [pos, esc] of partes) m3(g, new THREE.SphereGeometry(1, 14, 10), pele, pos.map((v) => v * k), [0, 0, 0], esc.map((v) => v * k));
    orgao(g, '#f48fb1', [0, 1.66 * k, 0], [0.09 * k, 0.07 * k, 0.1 * k], 1);
    for (const s of [-1, 1]) orgao(g, '#f48fb1', [s * 0.08 * k, 1.3 * k, 0], [0.07 * k, 0.13 * k, 0.06 * k], 1);
    const cor = orgao(g, '#e53935', [0.03 * k, 1.27 * k, 0.04 * k], [0.05 * k, 0.06 * k, 0.05 * k], 1);
    orgao(g, '#ffab91', [0.05 * k, 1.08 * k, 0.02 * k], [0.08 * k, 0.05 * k, 0.05 * k], 1);
    orgao(g, '#a1887f', [-0.07 * k, 1.1 * k, 0.02 * k], [0.08 * k, 0.05 * k, 0.05 * k], 1);
    for (let i = 0; i < 6; i++) orgao(g, '#ffcc80', [Math.cos(i * 2.1) * 0.08 * k, (0.92 + Math.sin(i * 1.3) * 0.05) * k, 0.02 * k], [0.04 * k, 0.03 * k, 0.04 * k], 1);
    g.userData.update = (t) => { const b = Math.pow(Math.max(0, Math.sin(t * 7.5)), 8); cor.scale.set(0.05 * k * (1 + 0.2 * b), 0.06 * k * (1 + 0.2 * b), 0.05 * k * (1 + 0.2 * b)); };
  },
});

// ================= ESPAÇO =================
const PLANETAS = {
  terra: { cor: '#2f86e0', manchas: '#5fae4e', r: 1 }, marte: { cor: '#c1440e', manchas: '#8a2f0a', r: 0.55 }, jupiter: { cor: '#d8b08c', faixas: ['#b07a50', '#efd9c0'], r: 2.5 },
  saturno: { cor: '#e3c78f', faixas: ['#c9a86a'], aneis: true, r: 2.1 }, venus: { cor: '#e6b36a', r: 0.95 }, mercurio: { cor: '#9e9e9e', manchas: '#7a7a7a', r: 0.4 },
  urano: { cor: '#8fe0e6', r: 1.5 }, netuno: { cor: '#3f5fe0', r: 1.45 }, lua: { cor: '#c9c9c9', manchas: '#9a9a9a', r: 0.3 }, plutao: { cor: '#c8b29a', r: 0.25 },
};
function planeta(parent, nome, raio) {
  const o = PLANETAS[nome] || PLANETAS.terra;
  const p = new THREE.Group(); parent.add(p);
  ball(p, o.cor, raio, 0, 0, 0, [1, 1, 1], 2);
  const r = rng(nome.length * 7);
  if (o.manchas) for (let i = 0; i < 8; i++) { const a = r() * TAU; const b = (r() - 0.5) * 2.4; ball(p, o.manchas, raio * (0.2 + r() * 0.15), Math.cos(a) * Math.cos(b) * raio * 0.93, Math.sin(b) * raio * 0.85, Math.sin(a) * Math.cos(b) * raio * 0.93, [1, 0.55, 1], 1); }
  if (o.faixas) o.faixas.forEach((c, i) => { for (const s of [-1, 1]) m3(p, new THREE.CylinderGeometry(raio * 1.005, raio * 1.005, raio * 0.12, 24, 1, true), new THREE.MeshStandardMaterial({ color: c }), [0, s * raio * (0.2 + i * 0.3), 0], [0, 0, 0], [Math.cos(Math.asin(0.2 + i * 0.3)), 1, Math.cos(Math.asin(0.2 + i * 0.3))]); });
  if (o.aneis) m3(p, new THREE.RingGeometry(raio * 1.3, raio * 2.1, 40), new THREE.MeshStandardMaterial({ color: '#d9c08f', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), [0, 0, 0], [-Math.PI / 2 + 0.4, 0, 0]);
  if (nome === 'terra') for (let i = 0; i < 4; i++) ball(p, '#ffffff', raio * 0.2, Math.cos(i * 1.7) * raio * 0.98, Math.sin(i * 2.3) * raio * 0.4, Math.sin(i * 1.7) * raio * 0.98, [1, 0.3, 1.3], 1);
  return p;
}
register('planeta', {
  category: 'espaco', label: 'Planeta', description: 'Planeta girando: terra, marte, jupiter, saturno (anéis), venus, mercurio, urano, netuno, lua, plutao.',
  params: { nome: ['terra', 'qual planeta'], tamanho: [2, 'diâmetro (m)'], altura: [2, 'altura do centro'], velocidade: [15, 'graus/s'] },
  variants: Object.fromEntries(Object.keys(PLANETAS).map((n) => [n, { nome: n }])),
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; c.rotation.z = 0.4; g.add(c);
    const pl = planeta(c, p.nome, p.tamanho / 2);
    g.userData.update = (t) => { pl.rotation.y = (t * p.velocidade * Math.PI) / 180; };
  },
});
register('sol', {
  category: 'espaco', label: 'Sol', description: 'Sol brilhante com coroa pulsando (ilumina ao redor).',
  params: { tamanho: [4, 'diâmetro'], altura: [3, 'altura do centro'], luz: [true, 'ilumina a cena'] }, variants: { pequeno: { tamanho: 1.5 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c);
    const s = m3(c, new THREE.IcosahedronGeometry(p.tamanho / 2, 2), new THREE.MeshStandardMaterial({ color: '#ffd54f', emissive: '#ffb300', emissiveIntensity: 1.6, flatShading: true }));
    const coroa = m3(c, new THREE.IcosahedronGeometry(p.tamanho * 0.62, 1), new THREE.MeshBasicMaterial({ color: '#ffe082', transparent: true, opacity: 0.25, depthWrite: false }));
    if (p.luz) { const l = new THREE.PointLight('#fff1c4', 6, p.tamanho * 12, 1.2); c.add(l); }
    g.userData.update = (t) => { s.rotation.y = t * 0.2; coroa.scale.setScalar(1 + 0.06 * Math.sin(t * 3)); };
  },
});
register('sistema_solar', {
  category: 'espaco', label: 'Sistema solar', description: 'Sol no centro e planetas orbitando (escala cartoon, não real). "velocidade" acelera as órbitas.',
  params: { raio: [14, 'raio da órbita mais distante (m)'], velocidade: [1, 'velocidade das órbitas'], altura: [2, 'altura do plano das órbitas'] }, variants: { rapido: { velocidade: 3 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c);
    m3(c, new THREE.IcosahedronGeometry(1.6, 2), new THREE.MeshStandardMaterial({ color: '#ffd54f', emissive: '#ffb300', emissiveIntensity: 1.6, flatShading: true }));
    c.add(new THREE.PointLight('#fff1c4', 8, p.raio * 3, 1));
    const nomes = ['mercurio', 'venus', 'terra', 'marte', 'jupiter', 'saturno', 'urano', 'netuno'];
    const orb = nomes.map((n, i) => {
      const R = 3 + (i / (nomes.length - 1)) * (p.raio - 3);
      const anel = m3(c, new THREE.RingGeometry(R - 0.02, R + 0.02, 64), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.25, side: THREE.DoubleSide }), [0, 0, 0], [-Math.PI / 2, 0, 0]); void anel;
      const pg = new THREE.Group(); c.add(pg);
      const pl = planeta(pg, n, Math.max(0.25, PLANETAS[n].r * 0.35));
      return { pg, pl, R, v: 1.2 / Math.sqrt(R), f: i * 1.3 };
    });
    g.userData.update = (t) => orb.forEach(({ pg, pl, R, v, f }) => { const a = f + t * v * p.velocidade; pg.position.set(Math.cos(a) * R, 0, Math.sin(a) * R); pl.rotation.y = t; });
  },
});
register('foguete', {
  category: 'espaco', label: 'Foguete', description: 'Foguete cartoon com janela e aletas. etapa 0..1 = decolagem (sobe com chama). Junte fluxos fogo/fumaca na base.',
  params: { altura: [6, 'altura do foguete (m)'], progress: [0, 'decolagem 0..1'], subida: [40, 'quantos metros sobe'], cor: ['#eceff1', 'cor'] },
  variants: { vermelho: { cor: '#e53935' }, decolando: { progress: 0.5 } },
  make(g, p) {
    const H = p.altura; const r = new THREE.Group(); g.add(r);
    bx(g, '#78909c', H * 0.5, H * 0.3, H * 0.5, 0, 0, 0, 0.05);
    const base = H * 0.3 + H * 0.16;
    cyl(r, p.cor, H * 0.11, H * 0.12, H * 0.62, 0, H * 0.12, 0, 14);
    m3(r, new THREE.ConeGeometry(H * 0.11, H * 0.26, 14), new THREE.MeshStandardMaterial({ color: '#e53935', flatShading: true }), [0, H * 0.87, 0]);
    m3(r, new THREE.CircleGeometry(H * 0.05, 14), new THREE.MeshStandardMaterial({ color: '#4fc3f7', emissive: '#4fc3f7', emissiveIntensity: 0.3 }), [0, H * 0.58, H * 0.115]);
    for (let i = 0; i < 4; i++) { const pv = new THREE.Group(); pv.rotation.y = (i * TAU) / 4; r.add(pv); bx(pv, '#e53935', 0.04 * H, H * 0.22, H * 0.12, 0, H * 0.04, H * 0.15, 0.01); }
    cyl(r, '#546e7a', H * 0.08, H * 0.06, H * 0.1, 0, H * 0.04, 0, 12);
    const chama = m3(r, new THREE.ConeGeometry(H * 0.08, H * 0.35, 10), new THREE.MeshStandardMaterial({ color: '#ffb300', emissive: '#ff6d00', emissiveIntensity: 1.5, transparent: true, opacity: 0.9 }), [0, -H * 0.13, 0], [Math.PI, 0, 0]);
    let prog = p.progress;
    const set = (q) => { prog = q; r.position.y = base + Math.pow(cl(q), 2) * p.subida; chama.visible = q > 0.02; };
    set(p.progress);
    g.userData.setProgress = set;
    g.userData.offsetAncora = () => [0, Math.pow(cl(prog), 2) * p.subida, 0];
    g.userData.update = (t) => { chama.scale.set(1, 1 + 0.2 * Math.sin(t * 30), 1); r.position.x = prog > 0.02 && prog < 0.15 ? Math.sin(t * 60) * 0.03 : 0; };
  },
});
register('satelite', {
  category: 'espaco', label: 'Satélite', description: 'Satélite com painéis solares e antena, girando devagar (fica no ar).',
  params: { tamanho: [2, 'largura com painéis'], altura: [4, 'altura no ar'] }, variants: { grande: { tamanho: 5 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; c.scale.setScalar(p.tamanho / 2); g.add(c);
    bx(c, '#ffd54f', 0.5, 0.6, 0.5, 0, -0.3, 0, 0.03);
    for (const s of [-1, 1]) { bx(c, '#1a237e', 0.9, 0.02, 0.5, s * 0.75, 0, 0, 0.01); bx(c, '#9e9e9e', 0.25, 0.03, 0.03, s * 0.3, 0, 0, 0.005); }
    m3(c, new THREE.ConeGeometry(0.2, 0.15, 12, 1, true), new THREE.MeshStandardMaterial({ color: '#eceff1', side: THREE.DoubleSide }), [0, 0.42, 0], [Math.PI, 0, 0]);
    g.userData.update = (t) => { c.rotation.y = t * 0.3; c.position.y = p.altura + Math.sin(t) * 0.1; };
  },
});
register('asteroide', {
  category: 'espaco', label: 'Asteroide', description: 'Asteroide/meteoro rochoso girando (fica no ar; use movimentos/anim para cair).',
  params: { tamanho: [2, 'tamanho'], altura: [3, 'altura'], seed: [2, 'variação'] }, variants: { pequeno: { tamanho: 0.6 } },
  make(g, p) {
    const r = rng(p.seed); const geo = new THREE.IcosahedronGeometry(p.tamanho / 2, 1); const pos = geo.attributes.position;
    const ks = new Map(); for (let i = 0; i < pos.count; i++) { const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`; if (!ks.has(key)) ks.set(key, 0.75 + r() * 0.4); const k = ks.get(key); pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k); }
    geo.computeVertexNormals();
    const m = m3(g, geo, new THREE.MeshStandardMaterial({ color: '#7d6e62', flatShading: true }), [0, p.altura, 0]);
    for (let i = 0; i < 4; i++) ball(m, '#5d4f45', p.tamanho * 0.1, Math.cos(i * 1.7) * p.tamanho * 0.42, Math.sin(i * 2.1) * p.tamanho * 0.3, Math.sin(i * 1.7) * p.tamanho * 0.38, [1, 0.4, 1], 0);
    g.userData.update = (t) => { m.rotation.set(t * 0.4, t * 0.3, 0); };
  },
});

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
