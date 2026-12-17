// Casa por dentro, transporte, tecnologia e energia.

import * as THREE from 'three';
import { register, bx, cyl, ball, mesh, wheel, rbox, cylinder, sphere, mat, versaoDoCenario } from './kit.js';
import { montarCano } from './cano_geo.js';
import { placaTexto } from './texto.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const TAU = Math.PI * 2;
const cl = (x) => Math.min(1, Math.max(0, x));
const sm = (x) => x * x * (3 - 2 * x);
const vidro = (cor = '#bfe6ff', op = 0.4) => new THREE.MeshStandardMaterial({ color: cor, transparent: true, opacity: op, roughness: 0.05, depthWrite: false });
const brilha = (cor, i = 1) => new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: i });
function m3(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], esc = [1, 1, 1]) { const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); m.scale.set(...esc); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; }
function porta(parent, w, h, x, y, z, cor, lado = 1) { const pv = new THREE.Group(); pv.position.set(x + (w / 2) * lado * -1, y, z); parent.add(pv); bx(pv, cor, w, h, 0.05, (w / 2) * lado, 0, 0.025, 0.02); return pv; }

// ================= CASA POR DENTRO =================
register('geladeira', {
  category: 'interior', label: 'Geladeira', description: 'Geladeira duplex; etapa 0..1 ABRE a porta de baixo (mostra prateleiras com comida e luz).',
  params: { cor: ['#eceff1', 'cor'], progress: [0, 'porta aberta 0..1'] }, variants: { aberta: { progress: 1 }, vermelha: { cor: '#e53935' } },
  make(g, p) {
    bx(g, '#cfd8dc', 0.8, 1.8, 0.7, 0, 0, 0, 0.04);
    bx(g, '#f5f7f8', 0.72, 1.15, 0.05, 0, 0.08, 0.31, 0.01);
    for (let i = 0; i < 3; i++) bx(g, '#b0bec5', 0.7, 0.02, 0.55, 0, 0.35 + i * 0.32, 0.02, 0.005);
    ball(g, '#e53935', 0.06, -0.15, 0.42, 0.1, [1, 1, 1], 1); ball(g, '#ff9800', 0.06, 0.05, 0.42, 0.12, [1, 1, 1], 1); bx(g, '#ffffff', 0.1, 0.22, 0.1, 0.2, 0.69, 0.05, 0.02); bx(g, '#81c784', 0.22, 0.08, 0.15, -0.1, 0.69, 0.05, 0.03);
    const luz = new THREE.PointLight('#e3f2fd', 0, 2.5, 1.5); luz.position.set(0, 1.1, 0.2); g.add(luz);
    const pb = porta(g, 0.8, 1.18, 0, 0.02, 0.35, p.cor);
    bx(pb, '#90a4ae', 0.04, 0.4, 0.05, 0.68, 0.5, 0.08, 0.01);
    const pc = porta(g, 0.8, 0.58, 0, 1.22, 0.35, p.cor);
    bx(pc, '#90a4ae', 0.04, 0.25, 0.05, 0.68, 0.15, 0.08, 0.01);
    const set = (q) => { pb.rotation.y = -sm(cl(q)) * 1.8; luz.intensity = 2 * cl(q); };
    set(p.progress);
    g.userData.setProgress = set;
    g.userData.mexem = [pb]; // V7.1: o resto funde em lote (o que a etapa mexe fica de fora)
  },
});
register('fogao', {
  category: 'interior', label: 'Fogão', description: 'Fogão de 4 bocas; "acesas" = quantas bocas com chama azul tremulando.',
  params: { acesas: [2, 'bocas acesas 0..4'] }, variants: { desligado: { acesas: 0 }, tudo: { acesas: 4 } },
  make(g, p) {
    bx(g, '#eceff1', 0.75, 0.85, 0.65, 0, 0, 0, 0.03);
    bx(g, '#263238', 0.73, 0.03, 0.63, 0, 0.85, 0, 0.01);
    bx(g, '#37474f', 0.6, 0.4, 0.03, 0, 0.25, 0.325, 0.02);
    const chamas = [];
    [[-0.18, -0.15], [0.18, -0.15], [-0.18, 0.15], [0.18, 0.15]].forEach(([x, z], i) => {
      m3(g, new THREE.TorusGeometry(0.08, 0.015, 4, 14), new THREE.MeshStandardMaterial({ color: '#90a4ae' }), [x, 0.89, z], [Math.PI / 2, 0, 0]);
      if (i < p.acesas) for (let k = 0; k < 6; k++) { const c = m3(g, new THREE.ConeGeometry(0.02, 0.07, 5), brilha('#42a5f5', 1.5), [x + Math.cos(k) * 0.07, 0.92, z + Math.sin(k) * 0.07]); chamas.push(c); }
    });
    for (let i = 0; i < 4; i++) cyl(g, '#263238', 0.025, 0.025, 0.03, -0.24 + i * 0.16, 0.72, 0.33, 8).rotation.x = Math.PI / 2;
    g.userData.update = (t) => chamas.forEach((c, i) => { c.scale.y = 1 + 0.3 * Math.sin(t * 25 + i); });
    g.userData.mexem = chamas;
  },
});
register('forno', {
  category: 'interior', label: 'Forno', description: 'Forno de parede com porta de vidro e luz laranja dentro (aceso=true).',
  params: { aceso: [true, 'luz e calor dentro'] }, variants: { apagado: { aceso: false } },
  make(g, p) {
    bx(g, '#37474f', 0.7, 0.6, 0.6, 0, 0.8, 0, 0.03);
    m3(g, new THREE.PlaneGeometry(0.5, 0.35), p.aceso ? brilha('#ff9800', 0.8) : new THREE.MeshStandardMaterial({ color: '#111' }), [0, 1.08, 0.305]);
    bx(g, '#90a4ae', 0.45, 0.03, 0.04, 0, 1.3, 0.32, 0.01);
    bx(g, '#a9743f', 0.8, 0.8, 0.62, 0, 0, 0, 0.02);
  },
});
register('micro_ondas', {
  category: 'interior', label: 'Micro-ondas', description: 'Micro-ondas com prato girando e luz dentro (ligado=true).',
  params: { ligado: [true, 'girando com luz'] }, variants: { desligado: { ligado: false } },
  make(g, p) {
    bx(g, '#eceff1', 0.55, 0.32, 0.38, 0, 0, 0, 0.03);
    const janela = m3(g, new THREE.BoxGeometry(0.36, 0.24, 0.01), p.ligado ? brilha('#fff59d', 0.5) : new THREE.MeshStandardMaterial({ color: '#263238' }), [-0.06, 0.16, 0.19]); janela.material.transparent = true; janela.material.opacity = 0.7;
    bx(g, '#263238', 0.1, 0.24, 0.02, 0.2, 0.04, 0.19, 0.01);
    const prato = new THREE.Group(); prato.position.set(-0.06, 0.05, 0); g.add(prato);
    cyl(prato, '#ffffff', 0.14, 0.14, 0.01, 0, 0, 0, 16); bx(prato, '#e53935', 0.08, 0.05, 0.08, 0.05, 0.01, 0, 0.02);
    if (p.ligado) g.userData.update = (t) => { prato.rotation.y = t * 1.5; };
    g.userData.mexem = [prato];
  },
});
register('pia', {
  category: 'interior', label: 'Pia com torneira', description: 'Pia de cozinha/banheiro com torneira; "aberta": true mostra a água caindo (junte fluxo agua).',
  params: { aberta: [false, 'água saindo'], largura: [1.2, 'largura do balcão'] }, variants: { aberta: { aberta: true } },
  make(g, p) {
    bx(g, '#a9743f', p.largura, 0.85, 0.6, 0, 0, 0, 0.02);
    bx(g, '#eceff1', p.largura + 0.04, 0.04, 0.62, 0, 0.85, 0, 0.01);
    bx(g, '#b0bec5', 0.5, 0.02, 0.36, 0, 0.88, 0.02, 0.005);
    cyl(g, '#b0bec5', 0.02, 0.025, 0.3, 0, 0.89, -0.22, 8);
    const bico = mesh(cylinder(0.018, 0.018, 0.2, 8), '#b0bec5', { pos: [0, 1.18, -0.13], rot: [Math.PI / 2, 0, 0], parent: g }); void bico;
    const agua = m3(g, new THREE.CylinderGeometry(0.015, 0.02, 0.26, 8), vidro('#4fc3f7', 0.75), [0, 1.04, -0.04]);
    agua.visible = p.aberta;
    g.userData.update = (t) => { agua.scale.x = agua.scale.z = 1 + 0.15 * Math.sin(t * 30); };
    g.userData.mexem = [agua];
  },
});
register('maquina_lavar', {
  category: 'interior', label: 'Máquina de lavar', description: 'Máquina de lavar de porta frontal; tambor com roupas girando e treme (ligada=true).',
  params: { ligada: [true, 'girando'] }, variants: { desligada: { ligada: false } },
  make(g, p) {
    const r = new THREE.Group(); g.add(r);
    bx(r, '#eceff1', 0.65, 0.85, 0.6, 0, 0, 0, 0.04);
    m3(r, new THREE.TorusGeometry(0.22, 0.04, 6, 20), new THREE.MeshStandardMaterial({ color: '#90a4ae' }), [0, 0.42, 0.31]);
    m3(r, new THREE.CircleGeometry(0.22, 20), vidro('#b3e5fc', 0.5), [0, 0.42, 0.315]);
    const tambor = new THREE.Group(); tambor.position.set(0, 0.42, 0.18); r.add(tambor);
    ['#e53935', '#1e88e5', '#fdd835', '#43a047'].forEach((c, i) => ball(tambor, c, 0.07, Math.cos(i * 1.6) * 0.12, Math.sin(i * 1.6) * 0.12, 0, [1.2, 0.8, 0.8], 1));
    bx(r, '#cfd8dc', 0.63, 0.12, 0.05, 0, 0.73, 0.29, 0.01);
    if (p.ligada) g.userData.update = (t) => { tambor.rotation.z = t * 6; r.position.x = Math.sin(t * 40) * 0.004; };
    g.userData.mexem = [r, tambor];
  },
});
register('chuveiro', {
  category: 'interior', label: 'Chuveiro', description: 'Chuveiro de parede (cano e ducha); "ligado": true com água caindo.',
  params: { ligado: [true, 'água caindo'], altura: [2.1, 'altura'] }, variants: { desligado: { ligado: false } },
  make(g, p) {
    cyl(g, '#b0bec5', 0.02, 0.02, p.altura, 0, 0, -0.3, 8);
    const braco = mesh(cylinder(0.02, 0.02, 0.35, 8), '#b0bec5', { pos: [0, p.altura, -0.13], rot: [Math.PI / 2, 0, 0], parent: g }); void braco;
    cyl(g, '#cfd8dc', 0.14, 0.08, 0.08, 0, p.altura - 0.08, 0.05, 12);
    const N = 30; const gotas = new THREE.InstancedMesh(new THREE.BoxGeometry(0.015, 0.12, 0.015), new THREE.MeshBasicMaterial({ color: '#81d4fa' }), N); g.add(gotas); gotas.visible = p.ligado;
    const m = new THREE.Matrix4();
    g.userData.update = (t) => { for (let i = 0; i < N; i++) { const f = (t * 1.8 + i / N) % 1; const a = i * 2.4; m.makeTranslation(Math.cos(a) * 0.08 * (1 + f), (p.altura - 0.1) * (1 - f), 0.05 + Math.sin(a) * 0.08 * (1 + f)); gotas.setMatrixAt(i, m); } gotas.instanceMatrix.needsUpdate = true; };
    g.userData.mexem = [gotas];
  },
});
register('vaso_sanitario', {
  category: 'interior', label: 'Vaso sanitário', description: 'Vaso sanitário com caixa acoplada (descarga).',
  params: {}, variants: {},
  make(g) {
    cyl(g, '#fafafa', 0.17, 0.12, 0.38, 0, 0, 0.05, 12);
    m3(g, new THREE.TorusGeometry(0.17, 0.035, 6, 16), new THREE.MeshStandardMaterial({ color: '#fafafa' }), [0, 0.4, 0.08], [Math.PI / 2, 0, 0], [1, 1.25, 1]);
    bx(g, '#fafafa', 0.42, 0.38, 0.18, 0, 0.38, -0.2, 0.03);
    bx(g, '#b0bec5', 0.06, 0.02, 0.04, 0.12, 0.72, -0.12, 0.005);
  },
});
register('caixa_dagua', {
  category: 'interior', label: "Caixa d'água", description: "Caixa d'água azul; use opacidade para ver o nível (etapa 0..1) e tubos de entrada/saída.",
  params: { capacidade: [1, 'tamanho relativo'], progress: [0.7, 'nível da água 0..1'] }, variants: { vazia: { progress: 0.05 } },
  make(g, p) {
    const k = p.capacidade;
    m3(g, new THREE.CylinderGeometry(0.6 * k, 0.5 * k, 0.9 * k, 16, 1, true), vidro('#1e88e5', 0.45), [0, 0.45 * k, 0]);
    cyl(g, '#1565c0', 0.65 * k, 0.65 * k, 0.08 * k, 0, 0.9 * k, 0, 16);
    const agua = m3(g, new THREE.CylinderGeometry(0.56 * k, 0.48 * k, 1, 16), new THREE.MeshStandardMaterial({ color: '#4fc3f7', transparent: true, opacity: 0.75 }), [0, 0, 0]);
    const set = (q) => { const h = Math.max(0.001, 0.85 * k * cl(q)); agua.scale.y = h; agua.position.y = h / 2 + 0.01; };
    set(p.progress);
    g.userData.setProgress = set;
    g.userData.mexem = [agua];
  },
});
register('sofa', {
  category: 'interior', label: 'Sofá', description: 'Sofá de 3 lugares com almofadas.',
  params: { cor: ['#5c6bc0', 'cor'], largura: [2, 'largura'] }, variants: { vermelho: { cor: '#c62828' }, verde: { cor: '#2e7d32' } },
  make(g, p) {
    bx(g, p.cor, p.largura, 0.42, 0.85, 0, 0, 0, 0.08);
    bx(g, p.cor, p.largura, 0.5, 0.22, 0, 0.42, -0.32, 0.08);
    for (const s of [-1, 1]) bx(g, p.cor, 0.22, 0.32, 0.85, s * (p.largura / 2 - 0.11), 0.42, 0, 0.08);
    for (let i = 0; i < 3; i++) bx(g, '#e8eaf6', (p.largura - 0.5) / 3 - 0.04, 0.12, 0.6, -p.largura / 3 + 0.25 + i * ((p.largura - 0.5) / 3) - 0.25 + 0.25, 0.42, 0.06, 0.05);
  },
});
register('tv', {
  category: 'interior', label: 'TV', description: 'TV de tela plana no rack; a tela mostra "texto" e "cor" (brilha).',
  params: { texto: ['', 'texto na tela'], cor: ['#1565c0', 'cor da tela'], tamanho: [1.3, 'largura da tela'] }, variants: { jornal: { texto: 'URGENTE', cor: '#c62828' }, desligada: { cor: '#111111' } },
  make(g, p) {
    const W = p.tamanho; const H = W * 0.58;
    bx(g, '#6d4c41', W * 1.2, 0.5, 0.45, 0, 0, 0, 0.03);
    bx(g, '#263238', 0.2, 0.08, 0.15, 0, 0.5, 0, 0.02);
    bx(g, '#1a1a1a', W + 0.06, H + 0.06, 0.06, 0, 0.6, 0, 0.02);
    const tela = m3(g, new THREE.PlaneGeometry(W, H), brilha(p.cor, 0.6), [0, 0.63 + H / 2, 0.035]); void tela;
    if (p.texto) placaTexto(g, p.texto, W * 0.9, H * 0.5, { cor: '#ffffff', emissivo: true, pos: [0, 0.63 + H / 2, 0.04] });
  },
});
register('cama', {
  category: 'interior', label: 'Cama', description: 'Cama de casal com travesseiros e coberta.',
  params: { cor: ['#90caf9', 'cor da coberta'], largura: [1.6, 'largura'] }, variants: { solteiro: { largura: 0.9 }, rosa: { cor: '#f48fb1' } },
  make(g, p) {
    bx(g, '#8d6e63', p.largura + 0.1, 0.35, 2.1, 0, 0, 0, 0.03);
    bx(g, '#8d6e63', p.largura + 0.1, 0.9, 0.08, 0, 0, -1.05, 0.03);
    bx(g, '#ffffff', p.largura, 0.18, 2, 0, 0.35, 0, 0.05);
    bx(g, p.cor, p.largura + 0.04, 0.08, 1.35, 0, 0.5, 0.32, 0.04);
    for (const s of p.largura > 1.2 ? [-1, 1] : [0]) bx(g, '#fafafa', 0.55, 0.14, 0.35, s * p.largura * 0.25, 0.52, -0.75, 0.06);
  },
});
register('armario', {
  category: 'interior', label: 'Armário', description: 'Guarda-roupa de duas portas (etapa abre as portas).',
  params: { cor: ['#a1887f', 'cor'], progress: [0, 'portas abertas 0..1'] }, variants: { aberto: { progress: 1 }, branco: { cor: '#eceff1' } },
  make(g, p) {
    bx(g, '#6d4c41', 1.2, 2, 0.6, 0, 0, 0, 0.03);
    ['#e53935', '#1e88e5', '#fdd835', '#43a047'].forEach((c, i) => bx(g, c, 0.2, 0.8, 0.4, -0.4 + i * 0.27, 0.9, 0, 0.03));
    const ps = [-1, 1].map((s) => { const pv = porta(g, 0.6, 1.96, s * 0.3, 0.02, 0.3, p.cor, s > 0 ? -1 : 1); return { pv, s }; });
    const set = (q) => ps.forEach(({ pv, s }) => { pv.rotation.y = s * sm(cl(q)) * 1.6; });
    set(p.progress);
    g.userData.setProgress = set;
    g.userData.mexem = ps.map(({ pv }) => pv);
  },
});
register('abajur', {
  category: 'interior', label: 'Abajur', description: 'Abajur de mesa/chão aceso (luz quente).',
  params: { altura: [1.5, 'altura'], aceso: [true, 'luz acesa'] }, variants: { mesa: { altura: 0.5 } },
  make(g, p) {
    cyl(g, '#5d4037', 0.15, 0.18, 0.04, 0, 0, 0, 12); cyl(g, '#5d4037', 0.02, 0.02, p.altura * 0.8, 0, 0.04, 0, 6);
    m3(g, new THREE.CylinderGeometry(0.12, 0.22, 0.25, 12, 1, true), new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffcc80', emissiveIntensity: p.aceso ? 0.6 : 0, side: THREE.DoubleSide }), [0, p.altura * 0.86, 0]);
    if (p.aceso) { const l = new THREE.PointLight('#ffcc80', 2, 4, 1.5); l.position.y = p.altura * 0.8; g.add(l); }
  },
});
register('ventilador_teto', {
  category: 'interior', label: 'Ventilador de teto', description: 'Ventilador de teto girando (fica pendurado na altura dada).',
  params: { altura: [2.7, 'altura'], velocidade: [300, 'graus/s'] }, variants: { rapido: { velocidade: 900 } },
  make(g, p) {
    cyl(g, '#eceff1', 0.02, 0.02, 0.35, 0, p.altura - 0.35, 0, 6);
    const pas = new THREE.Group(); pas.position.y = p.altura - 0.4; g.add(pas);
    cyl(pas, '#eceff1', 0.1, 0.12, 0.12, 0, -0.06, 0, 10);
    for (let i = 0; i < 4; i++) { const pv = new THREE.Group(); pv.rotation.y = (i * TAU) / 4; pas.add(pv); bx(pv, '#a1887f', 0.55, 0.015, 0.12, 0.35, -0.02, 0, 0.005); }
    g.userData.update = (t) => { pas.rotation.y = (t * p.velocidade * Math.PI) / 180; };
    g.userData.mexem = [pas];
  },
});
register('ar_condicionado', {
  category: 'interior', label: 'Ar-condicionado', description: 'Ar-condicionado split na parede (use fluxo "ar" saindo da aleta).',
  params: { altura: [2.2, 'altura na parede'] }, variants: {},
  make(g, p) { bx(g, '#fafafa', 0.9, 0.3, 0.22, 0, p.altura, 0, 0.06); bx(g, '#cfd8dc', 0.8, 0.03, 0.05, 0, p.altura + 0.04, 0.1, 0.01); m3(g, new THREE.SphereGeometry(0.012, 6, 4), brilha('#4caf50', 2), [0.35, p.altura + 0.2, 0.115]); },
});
register('panela', {
  category: 'interior', label: 'Panela', description: 'Panela com comida/água (use fluxos vapor/bolha para ferver).',
  params: { cor: ['#90a4ae', 'cor'], conteudo: ['#ff7043', 'cor do conteúdo'], tamanho: [0.35, 'diâmetro'] }, variants: { sopa: { conteudo: '#ffb74d' }, agua: { conteudo: '#4fc3f7' } },
  make(g, p) {
    const R = p.tamanho / 2;
    m3(g, new THREE.CylinderGeometry(R, R * 0.92, R * 1.2, 16, 1, true), new THREE.MeshStandardMaterial({ color: p.cor, metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide }), [0, R * 0.6, 0]);
    cyl(g, p.cor, R * 0.92, R * 0.92, 0.01, 0, 0, 0, 16); cyl(g, p.conteudo, R * 0.95, R * 0.95, 0.02, 0, R * 0.95, 0, 16);
    for (const s of [-1, 1]) bx(g, '#263238', R * 0.5, 0.03, 0.05, s * R * 1.2, R * 1.05, 0, 0.01);
  },
});
register('liquidificador', {
  category: 'interior', label: 'Liquidificador', description: 'Liquidificador batendo (lâmina e conteúdo girando).',
  params: { conteudo: ['#ef5350', 'cor do suco'], ligado: [true, 'batendo'] }, variants: { verde: { conteudo: '#66bb6a' } },
  make(g, p) {
    bx(g, '#37474f', 0.25, 0.18, 0.25, 0, 0, 0, 0.04);
    m3(g, new THREE.CylinderGeometry(0.11, 0.08, 0.35, 12, 1, true), vidro(), [0, 0.36, 0]);
    const suco = new THREE.Group(); suco.position.y = 0.3; g.add(suco);
    m3(suco, new THREE.CylinderGeometry(0.1, 0.075, 0.22, 12), new THREE.MeshStandardMaterial({ color: p.conteudo }), [0, 0, 0]);
    bx(suco, '#ffffff', 0.04, 0.2, 0.03, 0.05, -0.1, 0, 0.01);
    cyl(g, '#263238', 0.12, 0.12, 0.04, 0, 0.53, 0, 12);
    if (p.ligado) g.userData.update = (t) => { suco.rotation.y = t * 12; g.position.x = Math.sin(t * 50) * 0.003; };
    g.userData.mexem = [suco];
  },
});
register('tomada', {
  category: 'interior', label: 'Tomada', description: 'Tomada de parede (padrão brasileiro de 3 pinos), grande para ver de perto.',
  params: { tamanho: [0.3, 'largura'], altura: [0.4, 'altura na parede'] }, variants: { grande: { tamanho: 1 } },
  make(g, p) { const k = p.tamanho; bx(g, '#fafafa', k, k * 1.2, 0.04, 0, p.altura, 0, 0.02); m3(g, new THREE.CircleGeometry(k * 0.3, 20), new THREE.MeshStandardMaterial({ color: '#eceff1' }), [0, p.altura + k * 0.6, 0.041]); for (const [x, y] of [[-0.1, 0.05], [0.1, 0.05], [0, -0.1]]) m3(g, new THREE.CircleGeometry(k * 0.04, 10), new THREE.MeshBasicMaterial({ color: '#263238' }), [x * k, p.altura + k * 0.6 + y * k, 0.043]); },
});
register('interruptor', {
  category: 'interior', label: 'Interruptor', description: 'Interruptor de luz; etapa 0 desligado → 1 ligado (tecla vira).',
  params: { altura: [1.1, 'altura na parede'], progress: [1, 'ligado 0..1'] }, variants: { desligado: { progress: 0 } },
  make(g, p) {
    bx(g, '#fafafa', 0.12, 0.18, 0.02, 0, p.altura, 0, 0.01);
    const tecla = new THREE.Group(); tecla.position.set(0, p.altura + 0.09, 0.02); g.add(tecla); bx(tecla, '#eceff1', 0.05, 0.08, 0.02, 0, -0.04, 0, 0.005);
    const set = (q) => { tecla.rotation.x = (cl(q) - 0.5) * 0.5; };
    set(p.progress); g.userData.setProgress = set;
    g.userData.mexem = [tecla];
  },
});
register('quadro_luz', {
  category: 'interior', label: 'Quadro de luz', description: 'Quadro de disjuntores aberto (energia da casa); etapa desarma (0) / arma (1) os disjuntores.',
  params: { altura: [1.5, 'altura na parede'], progress: [1, 'ligados 0..1'] }, variants: { desarmado: { progress: 0 } },
  make(g, p) {
    bx(g, '#b0bec5', 0.5, 0.6, 0.12, 0, p.altura - 0.3, 0, 0.02);
    bx(g, '#eceff1', 0.44, 0.54, 0.02, 0, p.altura - 0.27, 0.06, 0.01);
    const teclas = []; for (let i = 0; i < 8; i++) { const t = bx(g, '#263238', 0.04, 0.08, 0.04, -0.15 + (i % 4) * 0.1, p.altura - 0.15 - Math.floor(i / 4) * 0.2, 0.07, 0.005); teclas.push(t); }
    const set = (q) => teclas.forEach((t, i) => { t.material = t.material.clone(); t.material.color.set((i / 8) < cl(q) ? '#43a047' : '#e53935'); });
    set(p.progress); g.userData.setProgress = set;
    g.userData.mexem = teclas;
  },
});
register('casa_corte', {
  category: 'interior', label: 'Casa em corte (casa de bonecas)', description: 'Casa aberta na frente com 4 cômodos (sala, cozinha, quarto, banheiro), escada, canos azuis e fios amarelos à mostra. Ótima para "por dentro da casa".',
  params: { canos: [true, 'mostra canos de água'], fios: [true, 'mostra fios elétricos'], canoReal: [false, 'canos e fios contínuos com curvas (a V7 liga sozinha)'] }, variants: { limpa: { canos: false, fios: false } },
  make(g, p) {
    const W = 8; const D = 5; const H = 3;
    bx(g, '#bdbdbd', W, 0.2, D, 0, 0, 0, 0.02);
    bx(g, '#f1e6d0', W, H * 2, 0.2, 0, 0.2, -D / 2, 0.02);
    for (const s of [-1, 1]) bx(g, '#f1e6d0', 0.2, H * 2, D, s * W / 2, 0.2, 0, 0.02);
    bx(g, '#d7ccc8', W, 0.2, D, 0, H + 0.2, 0, 0.02);
    bx(g, '#f1e6d0', 0.15, H, D, 0, 0.2, 0, 0.02); bx(g, '#f1e6d0', 0.15, H, D, 0, H + 0.4, 0, 0.02);
    const tel = new THREE.Group(); tel.position.y = H * 2 + 0.2; g.add(tel);
    const sh = new THREE.Shape([new THREE.Vector2(-W / 2 - 0.3, 0), new THREE.Vector2(W / 2 + 0.3, 0), new THREE.Vector2(0, 2.2)]);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: D + 0.4, bevelEnabled: false }); geo.translate(0, 0, -D / 2 - 0.2);
    mesh(geo, '#c8593a', { parent: tel });
    // pisos dos cômodos
    bx(g, '#b98a56', W / 2 - 0.2, 0.02, D - 0.2, -W / 4, 0.2, 0, 0.005);
    bx(g, '#cfe8ec', W / 2 - 0.2, 0.02, D - 0.2, W / 4, 0.2, 0, 0.005);
    bx(g, '#9c7fb0', W / 2 - 0.2, 0.02, D - 0.2, -W / 4, H + 0.4, 0, 0.005);
    bx(g, '#a9d6e5', W / 2 - 0.2, 0.02, D - 0.2, W / 4, H + 0.4, 0, 0.005);
    // móveis simples
    bx(g, '#5c6bc0', 1.8, 0.45, 0.8, -W / 4, 0.22, -1.2, 0.06); bx(g, '#263238', 1.1, 0.65, 0.05, -W / 4, 1.0, -D / 2 + 0.15, 0.01);
    bx(g, '#eceff1', 0.8, 1.6, 0.6, W / 4 + 1.2, 0.22, -1.6, 0.03); bx(g, '#a9743f', 1.6, 0.85, 0.6, W / 4 - 0.4, 0.22, -1.8, 0.02);
    bx(g, '#90caf9', 1.6, 0.5, 2, -W / 4, H + 0.42, -1.0, 0.05);
    cyl(g, '#fafafa', 0.17, 0.12, 0.4, W / 4 - 0.8, H + 0.42, -1.6, 10); bx(g, '#fafafa', 0.9, 0.5, 0.6, W / 4 + 0.9, H + 0.42, -1.8, 0.05);
    for (let i = 0; i < 8; i++) bx(g, '#8d6e63', 1, 0.15, 0.35, 0.6, 0.2 + i * (H / 8), D / 2 - 0.4 - i * 0.35, 0.01);
    const tubo = p.canoReal ? (pts, cor, r) => montarCano(g, { pontos: pts, raio: r, cor, conexoes: r >= 0.04 }, mat) : (pts, cor, r) => { for (let i = 1; i < pts.length; i++) { const a = new THREE.Vector3(...pts[i - 1]); const b = new THREE.Vector3(...pts[i]); const d = b.clone().sub(a); const m = mesh(cylinder(r, r, d.length(), 6), cor, { parent: g }); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); } };
    if (p.canos) { tubo([[W / 2 - 0.3, H * 2 + 0.6, -D / 2 + 0.2], [W / 2 - 0.3, 0.4, -D / 2 + 0.2], [W / 4 - 0.4, 0.4, -D / 2 + 0.2], [W / 4 - 0.4, 1.0, -D / 2 + 0.2]], '#1e88e5', 0.05); tubo([[W / 2 - 0.3, H + 0.6, -D / 2 + 0.2], [W / 4 + 0.9, H + 0.6, -D / 2 + 0.2]], '#1e88e5', 0.05); }
    if (p.fios) { tubo([[-W / 2 + 0.3, H * 2 + 0.1, -D / 2 + 0.15], [-W / 2 + 0.3, 1.2, -D / 2 + 0.15], [-W / 4, 1.2, -D / 2 + 0.15]], '#fdd835', 0.025); tubo([[-W / 2 + 0.3, H * 2, -D / 2 + 0.15], [W / 4, H * 2, -D / 2 + 0.15]], '#fdd835', 0.025); }
  },
});

// ================= TRANSPORTE =================
function veiculoBase(g, { L, W, H, cor, rodas = 4, raio = 0.35, cabine = null, janelas = '#9fd3f2' }) {
  bx(g, cor, W, H, L, 0, raio * 0.9, 0, 0.12);
  if (cabine) bx(g, cabine.cor || cor, W * 0.92, cabine.h, cabine.L, 0, raio * 0.9 + H, cabine.z, 0.12);
  if (cabine) bx(g, janelas, W * 0.94, cabine.h * 0.6, cabine.L * 0.85, 0, raio * 0.9 + H + cabine.h * 0.2, cabine.z, 0.05);
  const zs = rodas === 4 ? [L * 0.33, -L * 0.33] : rodas === 6 ? [L * 0.36, -L * 0.2, -L * 0.38] : [L * 0.4, 0.05, -L * 0.4];
  for (const z of zs) for (const s of [-1, 1]) wheel(g, s * (W / 2 - 0.05), raio, z, raio, 0.25);
}
register('trem', {
  category: 'transporte', label: 'Trem', description: 'Trem de passageiros: locomotiva + vagões (rodas giram ao mover; ande em linha reta sobre "trilho").',
  params: { vagoes: [2, 'quantos vagões'], cor: ['#c62828', 'cor'] }, variants: { azul: { cor: '#1565c0' }, longo: { vagoes: 4 } },
  make(g, p) {
    const L = 7;
    for (let i = 0; i <= p.vagoes; i++) {
      const v = new THREE.Group(); v.position.z = -i * (L + 0.6); g.add(v);
      veiculoBase(v, { L, W: 2.8, H: 2.6, cor: i ? '#eceff1' : p.cor, raio: 0.45, rodas: 4 });
      bx(v, p.cor, 2.84, 0.3, L, 0, 1.6, 0, 0.02);
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) bx(v, '#9fd3f2', 0.05, 0.8, 1.1, s * 1.41, 1.9, L * 0.35 - k * 1.65, 0.02);
      if (!i) { bx(v, '#263238', 2.4, 1, 0.1, 0, 2.2, L / 2 + 0.02, 0.05); ball(v, '#fff59d', 0.18, 0, 1.0, L / 2 + 0.05, [1, 1, 0.4], 1); }
    }
  },
});
register('trilho', {
  category: 'transporte', label: 'Trilho', description: 'Trecho de trilho de trem (dormentes e duas barras).',
  params: { comprimento: [30, 'comprimento'] }, variants: { curto: { comprimento: 12 } },
  make(g, p) { for (let z = -p.comprimento / 2; z <= p.comprimento / 2; z += 0.7) bx(g, '#6d4c41', 2.6, 0.12, 0.25, 0, 0, z, 0.01); for (const s of [-1, 1]) bx(g, '#90a4ae', 0.1, 0.12, p.comprimento, s * 0.72, 0.12, 0, 0.01); },
});
register('metro', {
  category: 'transporte', label: 'Metrô', description: 'Vagão de metrô prateado com faixa e portas (para túnel/estação use "tunel").',
  params: { vagoes: [1, 'vagões'], faixa: ['#1e88e5', 'cor da faixa'] }, variants: { vermelho: { faixa: '#e53935' } },
  make(g, p) {
    for (let i = 0; i < p.vagoes; i++) {
      const v = new THREE.Group(); v.position.z = -i * 9.4; g.add(v);
      veiculoBase(v, { L: 9, W: 2.8, H: 2.6, cor: '#cfd8dc', raio: 0.4 });
      bx(v, p.faixa, 2.84, 0.25, 9, 0, 1.3, 0, 0.02);
      for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { bx(v, '#9fd3f2', 0.05, 0.9, 1.6, s * 1.41, 1.9, 3 - k * 3, 0.02); bx(v, '#90a4ae', 0.05, 1.9, 0.9, s * 1.42, 0.5, 1.5 - k * 3, 0.02); }
      bx(v, '#263238', 2.4, 1, 0.1, 0, 2, 4.52, 0.05);
    }
  },
});
register('tunel', {
  category: 'transporte', label: 'Túnel', description: 'Túnel em arco (metrô/trem) com luzes no teto; o interior fica ao longo de Z.',
  params: { comprimento: [24, 'comprimento'], largura: [6, 'largura'] }, variants: {},
  make(g, p) {
    const R = p.largura / 2;
    m3(g, new THREE.CylinderGeometry(R, R, p.comprimento, 16, 1, true, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: '#9e9e9e', side: THREE.DoubleSide, flatShading: true }), [0, 0, 0], [-Math.PI / 2, 0, 0]);
    bx(g, '#757575', p.largura, 0.1, p.comprimento, 0, 0, 0, 0.01);
    for (let z = -p.comprimento / 2 + 2; z < p.comprimento / 2; z += 4) m3(g, new THREE.BoxGeometry(0.6, 0.08, 0.3), brilha('#fff8e1', 1.2), [0, R - 0.1, z]);
  },
});
register('aviao', {
  category: 'transporte', label: 'Avião', description: 'Avião de passageiros cartoon (turbinas giram). Para voar use movimentos com y (pos [x,y,z]) ou "anim".',
  params: { cor: ['#ffffff', 'cor'], faixa: ['#1e88e5', 'cor da faixa'], altura: [0, 'altura (0 = no chão, trem de pouso)'] }, variants: { voando: { altura: 12 }, vermelho: { faixa: '#e53935' } },
  make(g, p) {
    const r = new THREE.Group(); r.position.y = p.altura + 1.3; g.add(r);
    m3(r, new THREE.CapsuleGeometry(1, 9, 6, 14), new THREE.MeshStandardMaterial({ color: p.cor, flatShading: true }), [0, 0, 0], [Math.PI / 2, 0, 0]);
    bx(r, p.faixa, 2.04, 0.2, 9, 0, -0.1, 0, 0.02);
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) ball(r, '#1a237e', 0.12, s * 0.98, 0.3, 3.5 - i * 0.8, [0.3, 1, 1], 0);
    for (const s of [-1, 1]) { bx(r, p.cor, 6, 0.2, 2, s * 3.5, -0.3, 0.5, 0.05); const tu = new THREE.Group(); tu.position.set(s * 2.6, -0.8, 1.2); r.add(tu); cyl(tu, '#90a4ae', 0.4, 0.4, 1.4, 0, -0.7, 0, 12).rotation.x = Math.PI / 2; const h = new THREE.Group(); h.position.z = 0.7; tu.add(h); for (let k = 0; k < 4; k++) bx(h, '#263238', 0.08, 0.6, 0.04, 0, -0.3, 0, 0.01).rotation.z = (k * Math.PI) / 4; r.userData[`h${s}`] = h; }
    bx(r, p.cor, 0.2, 2, 1.4, 0, 0.6, -5.2, 0.05); bx(r, p.faixa, 0.22, 1, 1, 0, 1.4, -5.3, 0.02);
    bx(r, p.cor, 3.4, 0.15, 1, 0, 0, -5.2, 0.03);
    if (p.altura < 1) for (const z of [3, -0.5]) for (const s of (z > 0 ? [0] : [-1, 1])) { cyl(g, '#455a64', 0.05, 0.05, 0.6, s * 1.4, 0.3, z, 6); wheel(g, s * 1.4, 0.3, z, 0.3, 0.2); }
    g.userData.update = (t) => { for (const s of [-1, 1]) r.userData[`h${s}`].rotation.z = t * 25; };
  },
});
register('helicoptero', {
  category: 'transporte', label: 'Helicóptero', description: 'Helicóptero com hélice principal e de cauda girando (fica no ar na altura dada).',
  params: { cor: ['#e53935', 'cor'], altura: [6, 'altura'] }, variants: { pousado: { altura: 0 }, amarelo: { cor: '#fdd835' } },
  make(g, p) {
    const r = new THREE.Group(); r.position.y = p.altura; g.add(r);
    ball(r, p.cor, 1, 0, 1.3, 0.4, [1.1, 1, 1.6], 1); ball(r, '#9fd3f2', 1, 0, 1.45, 1.4, [0.8, 0.6, 0.6], 1);
    cyl(r, p.cor, 0.15, 0.3, 4, 0, 1.4, -2, 8).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) bx(r, '#455a64', 0.1, 0.08, 3, s * 0.8, 0, 0.3, 0.02);
    const rot = new THREE.Group(); rot.position.y = 2.4; r.add(rot); cyl(r, '#455a64', 0.08, 0.08, 0.3, 0, 2.2, 0.3, 6);
    for (let i = 0; i < 3; i++) { const pv = new THREE.Group(); pv.rotation.y = (i * TAU) / 3; rot.add(pv); bx(pv, '#263238', 0.3, 0.05, 4.2, 0, 0, 2.1, 0.01); }
    const cau = new THREE.Group(); cau.position.set(0.25, 1.6, -4); r.add(cau); for (let i = 0; i < 2; i++) bx(cau, '#263238', 0.04, 1.2, 0.15, 0, -0.6, 0, 0.01).rotation.x = i * Math.PI / 2;
    g.userData.update = (t) => { rot.rotation.y = t * 20; cau.rotation.x = t * 30; if (p.altura > 0) r.position.y = p.altura + Math.sin(t * 1.5) * 0.15; };
  },
});
register('navio', {
  category: 'transporte', label: 'Navio', description: 'Navio cargueiro com contêineres coloridos e chaminé (balança na água).',
  params: { conteineres: [true, 'com carga'] }, variants: { vazio: { conteineres: false } },
  make(g, p) {
    const r = new THREE.Group(); g.add(r);
    const sh = new THREE.Shape([new THREE.Vector2(-2.5, 0), new THREE.Vector2(2.5, 0), new THREE.Vector2(3, 2.5), new THREE.Vector2(-3, 2.5)]);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 20, bevelEnabled: false }); geo.translate(0, 0, -10);
    mesh(geo, '#c62828', { parent: r }); bx(r, '#263238', 6.02, 0.6, 20, 0, 1.9, 0, 0.02);
    bx(r, '#eceff1', 4.5, 3, 3.5, 0, 2.5, -7.5, 0.05); bx(r, '#9fd3f2', 4.55, 0.6, 3.55, 0, 4.4, -7.5, 0.02);
    cyl(r, '#fdd835', 0.6, 0.7, 2.5, 0, 5.5, -8, 10);
    if (p.conteineres) { const cs = ['#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#e53935']; for (let i = 0; i < 12; i++) bx(r, cs[i % 5], 2.4, 1.2, 4.5, (i % 2 ? 1.25 : -1.25), 2.5 + Math.floor(i / 8) * 1.2, 6.5 - (Math.floor(i / 2) % 4) * 4.7, 0.03); }
    g.userData.update = (t) => { r.rotation.z = Math.sin(t * 0.7) * 0.03; r.position.y = Math.sin(t * 0.9) * 0.1; };
  },
});
register('barco', {
  category: 'transporte', label: 'Barco', description: 'Barco pequeno (pesca/passeio) balançando na água.',
  params: { cor: ['#1e88e5', 'cor'] }, variants: { vermelho: { cor: '#e53935' }, vela: { cor: '#ffffff' } },
  make(g, p) {
    const r = new THREE.Group(); g.add(r);
    const sh = new THREE.Shape([new THREE.Vector2(-0.8, 0), new THREE.Vector2(0.8, 0), new THREE.Vector2(1.1, 0.7), new THREE.Vector2(-1.1, 0.7)]);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 4, bevelEnabled: false }); geo.translate(0, 0, -2);
    mesh(geo, p.cor, { parent: r }); bx(r, '#a1887f', 2.1, 0.05, 3.8, 0, 0.6, 0, 0.01);
    if (p.cor === '#ffffff') { cyl(r, '#8d6e63', 0.05, 0.05, 3.5, 0, 0.6, 0.3, 6); const v = m3(r, new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.9, 0.35), new THREE.Vector3(0, 4, 0.35), new THREE.Vector3(0, 0.9, 2)]), new THREE.MeshStandardMaterial({ color: '#fafafa', side: THREE.DoubleSide })); v.geometry.computeVertexNormals(); }
    else bx(r, '#eceff1', 1.4, 0.9, 1.2, 0, 0.6, -0.6, 0.05);
    g.userData.update = (t) => { r.rotation.z = Math.sin(t * 1.1) * 0.06; r.rotation.x = Math.sin(t * 0.8) * 0.03; };
  },
});
register('submarino', {
  category: 'transporte', label: 'Submarino', description: 'Submarino amarelo com hélice girando (nada na altura dada).',
  params: { altura: [2, 'altura'], cor: ['#fdd835', 'cor'] }, variants: { cinza: { cor: '#78909c' } },
  make(g, p) {
    const r = new THREE.Group(); r.position.y = p.altura; g.add(r);
    m3(r, new THREE.CapsuleGeometry(1, 4, 6, 14), new THREE.MeshStandardMaterial({ color: p.cor, flatShading: true }), [0, 0, 0], [Math.PI / 2, 0, 0]);
    bx(r, p.cor, 0.8, 1, 1.4, 0, 0.8, 0.5, 0.2); cyl(r, '#90a4ae', 0.06, 0.06, 0.8, 0.2, 1.8, 0.8, 6);
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) ball(r, '#4fc3f7', 0.22, s * 0.95, 0.1, 1.3 - i * 1.1, [0.3, 1, 1], 1);
    if (versaoDoCenario() >= 7) mesh(cylinder(0.12, 0.12, 0.35, 8), '#78909c', { pos: [0, 0, -2.95], rot: [Math.PI / 2, 0, 0], parent: r }); // V7.2: eixo liga a hélice ao casco
    const h = new THREE.Group(); h.position.z = -3.1; r.add(h); for (let k = 0; k < 3; k++) { const pv = new THREE.Group(); pv.rotation.z = (k * TAU) / 3; h.add(pv); bx(pv, '#78909c', 0.12, 0.6, 0.06, 0, 0, 0, 0.01); }
    g.userData.update = (t) => { h.rotation.z = t * 10; r.position.y = p.altura + Math.sin(t) * 0.1; };
  },
});
register('bicicleta', {
  category: 'transporte', label: 'Bicicleta', description: 'Bicicleta (rodas giram ao mover). Combine com personagem "sit" em cima.',
  params: { cor: ['#e53935', 'cor do quadro'] }, variants: { azul: { cor: '#1e88e5' } },
  make(g, p) {
    for (const z of [0.55, -0.55]) { const w = new THREE.Group(); w.position.set(0, 0.35, z); w.userData.wheelRadius = 0.35; g.add(w); m3(w, new THREE.TorusGeometry(0.33, 0.03, 6, 20), new THREE.MeshStandardMaterial({ color: '#212121' }), [0, 0, 0], [0, Math.PI / 2, 0]); for (let k = 0; k < 4; k++) bx(w, '#b0bec5', 0.01, 0.64, 0.01, 0, -0.32, 0, 0.002).rotation.x = (k * Math.PI) / 4; }
    const barra = (a, b) => { const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)); const m = mesh(cylinder(0.025, 0.025, d.length(), 6), p.cor, { parent: g }); m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); };
    barra([0, 0.35, -0.55], [0, 0.4, 0]); barra([0, 0.4, 0], [0, 0.75, -0.15]); barra([0, 0.75, -0.15], [0, 0.35, -0.55]); barra([0, 0.75, -0.15], [0, 0.8, 0.45]); barra([0, 0.8, 0.45], [0, 0.35, 0.55]); barra([0, 0.4, 0], [0, 0.8, 0.45]);
    bx(g, '#263238', 0.15, 0.05, 0.25, 0, 0.82, -0.18, 0.02); bx(g, '#263238', 0.5, 0.03, 0.03, 0, 0.98, 0.4, 0.01);
  },
});
register('moto', {
  category: 'transporte', label: 'Moto', description: 'Motocicleta (rodas giram ao mover).',
  params: { cor: ['#e53935', 'cor'] }, variants: { preta: { cor: '#263238' }, entrega: { cor: '#fdd835' } },
  make(g, p) {
    for (const z of [0.7, -0.7]) wheel(g, 0, 0.32, z, 0.32, 0.15);
    bx(g, p.cor, 0.35, 0.35, 1.1, 0, 0.45, 0, 0.12); bx(g, '#263238', 0.3, 0.12, 0.6, 0, 0.8, -0.2, 0.05);
    bx(g, '#90a4ae', 0.2, 0.25, 0.5, 0, 0.3, 0, 0.04); bx(g, '#263238', 0.6, 0.04, 0.04, 0, 1.0, 0.55, 0.01); ball(g, '#fff59d', 0.08, 0, 0.8, 0.75, [1, 1, 0.5], 1);
  },
});
for (const [id, cor, faixa, label, extra] of [['ambulancia', '#ffffff', '#e53935', 'Ambulância (sirene piscando)', 'sirene'], ['viatura', '#ffffff', '#1e3a8a', 'Viatura de polícia (sirene piscando)', 'sirene'], ['caminhao_bombeiro', '#c62828', '#fdd835', 'Caminhão de bombeiro com escada', 'escada'], ['caminhao_bau', '#eceff1', '#1e88e5', 'Caminhão baú de entregas', null]]) {
  register(id, {
    category: 'transporte', label, description: `${label}. Rodas giram ao mover.`,
    params: { sirene: [extra === 'sirene', 'luzes piscando'] }, variants: {},
    make(g, p) {
      const L = id === 'viatura' ? 4.5 : id === 'ambulancia' ? 5.5 : 7.5;
      veiculoBase(g, { L, W: 2.2, H: id === 'viatura' ? 0.7 : 2, cor, raio: 0.42, cabine: id === 'viatura' ? { L: 2.2, h: 0.7, z: -0.2 } : null });
      if (id !== 'viatura') { bx(g, cor, 2.15, 1.3, 1.8, 0, 0.42, L / 2 - 0.4, 0.12); bx(g, '#9fd3f2', 2.17, 0.6, 1.2, 0, 1.2, L / 2 - 0.3, 0.05); }
      bx(g, faixa, 2.24, 0.25, L, 0, 1.0, 0, 0.02);
      if (id === 'ambulancia') for (const s of [-1, 1]) { bx(g, '#e53935', 0.02, 0.6, 0.2, s * 1.11, 1.8, -0.5, 0.005); bx(g, '#e53935', 0.02, 0.2, 0.6, s * 1.11, 1.8, -0.5, 0.005); }
      if (extra === 'escada') { bx(g, '#b0bec5', 0.6, 0.15, L * 0.9, 0, 2.5, -0.3, 0.02); for (let i = 0; i < 10; i++) bx(g, '#eceff1', 0.6, 0.05, 0.06, 0, 2.62, -L * 0.4 + i * L * 0.09, 0.005); }
      if (p.sirene) {
        const y = id === 'viatura' ? 0.42 * 0.9 + 1.42 : 2.85;
        const ls = [['#e53935', -0.3], ['#1e88e5', 0.3]].map(([c, x]) => m3(g, new THREE.BoxGeometry(0.4, 0.15, 0.25), brilha(c, 0.4), [x, y, id === 'viatura' ? -0.2 : L / 2 - 0.6]));
        g.userData.update = (t) => ls.forEach((l, i) => { l.material.emissiveIntensity = (Math.floor(t * 6) + i) % 2 ? 2 : 0.1; });
      }
    },
  });
}
register('trator', {
  category: 'transporte', label: 'Trator', description: 'Trator agrícola verde com rodas traseiras grandes (rodas giram ao mover).',
  params: { cor: ['#43a047', 'cor'] }, variants: { vermelho: { cor: '#e53935' } },
  make(g, p) {
    bx(g, p.cor, 1.2, 1, 2.2, 0, 0.6, 0.4, 0.1); bx(g, p.cor, 1.5, 1.4, 1.2, 0, 0.6, -0.9, 0.1);
    bx(g, '#9fd3f2', 1.52, 0.8, 1.0, 0, 1.6, -0.9, 0.05); bx(g, '#263238', 1.6, 0.1, 1.3, 0, 2.4, -0.9, 0.03);
    cyl(g, '#455a64', 0.08, 0.08, 0.8, 0.3, 1.6, 1.0, 6);
    for (const s of [-1, 1]) { wheel(g, s * 0.9, 0.85, -1.0, 0.85, 0.5); wheel(g, s * 0.75, 0.45, 1.1, 0.45, 0.3); }
  },
});
register('colheitadeira', {
  category: 'transporte', label: 'Colheitadeira', description: 'Colheitadeira de grãos com o molinete girando na frente (rodas giram ao mover).',
  params: { cor: ['#fbc02d', 'cor'] }, variants: { verde: { cor: '#43a047' } },
  make(g, p) {
    bx(g, p.cor, 3, 2.5, 5, 0, 0.8, -0.5, 0.15); bx(g, '#9fd3f2', 2, 1, 1.6, 0, 3.3, 1.2, 0.05); bx(g, p.cor, 2.1, 0.2, 1.7, 0, 4.3, 1.2, 0.05);
    for (const s of [-1, 1]) { wheel(g, s * 1.5, 0.9, 0.8, 0.9, 0.6); wheel(g, s * 1.3, 0.55, -2.4, 0.55, 0.4); }
    bx(g, '#9e9e9e', 6, 0.5, 1.2, 0, 0.3, 3.0, 0.05);
    const mol = new THREE.Group(); mol.position.set(0, 1.2, 3.2); g.add(mol);
    cyl(mol, '#e53935', 0.08, 0.08, 5.8, 0, -2.9, 0, 8).rotation.z = Math.PI / 2;
    const c0 = mol.children[0]; c0.position.set(0, 0, 0);
    const v7 = versaoDoCenario() >= 7; // V7.2: plataforma presa no corpo, molinete em braços e pás em discos (nada solto)
    for (let i = 0; i < 6; i++) { const pv = new THREE.Group(); pv.rotation.x = (i * TAU) / 6; mol.add(pv); bx(pv, '#e53935', 5.6, 0.05, 0.08, 0, 0.6, 0, 0.01);}
    if (v7) for (const x of [-2.5, 2.5]) mesh(cylinder(0.66, 0.66, 0.04, 12), '#c62828', { pos: [x, 0, 0], rot: [0, 0, Math.PI / 2], parent: mol }); // discos seguram as pás
    if (v7) { bx(g, '#757575', 1.4, 0.6, 0.6, 0, 0.5, 2.15, 0.04); for (const s of [-1, 1]) bx(g, '#9e9e9e', 0.1, 0.6, 0.12, s * 2.95, 0.72, 3.2, 0.02); }
    cyl(g, '#9e9e9e', 0.25, 0.25, 3.5, 1.6, 3, -1.5, 8).rotation.z = -0.6;
    g.userData.update = (t) => { mol.rotation.x = -t * 2.5; };
  },
});
register('elevador', {
  category: 'transporte', label: 'Elevador (poço em corte)', description: 'Poço de elevador aberto na frente com cabos, contrapeso e cabine; etapa 0..1 sobe a cabine do térreo ao último andar.',
  params: { andares: [4, 'andares'], progress: [0, 'posição da cabine 0..1'] }, variants: { alto: { andares: 8 } },
  make(g, p) {
    const A = 3; const H = p.andares * A;
    bx(g, '#cfd8dc', 3, H + 1, 0.2, 0, 0, -1.3, 0.02); for (const s of [-1, 1]) bx(g, '#cfd8dc', 0.2, H + 1, 2.6, s * 1.5, 0, 0, 0.02);
    for (let i = 0; i <= p.andares; i++) bx(g, '#90a4ae', 3, 0.12, 0.3, 0, i * A, 1.2, 0.01);
    bx(g, '#607d8b', 3.2, 0.6, 2.8, 0, H + 0.6, 0, 0.05);
    const roda = new THREE.Group(); roda.position.set(0, H + 1.4, 0); g.add(roda); m3(roda, new THREE.CylinderGeometry(0.5, 0.5, 0.2, 14), new THREE.MeshStandardMaterial({ color: '#455a64' }), [0, 0, 0], [0, 0, Math.PI / 2]);
    const cab = new THREE.Group(); g.add(cab);
    bx(cab, '#fdd835', 2.2, 2.4, 2.2, 0, 0, 0, 0.05); bx(cab, '#fff8e1', 2.0, 2.2, 0.05, 0, 0.1, 1.08, 0.01);
    const cont = new THREE.Group(); g.add(cont); bx(cont, '#455a64', 0.5, 1.2, 0.4, 0, 0, -1.0, 0.02);
    const caboC = bx(g, '#263238', 0.04, 1, 0.04, 0, 0, 0, 0.005); const caboP = bx(g, '#263238', 0.04, 1, 0.04, 0, 0, -1.0, 0.005);
    const set = (q) => { const y = cl(q) * (H - A) + 0.12; cab.position.y = y; const yc = H - y - 1.2; cont.position.y = Math.max(0.1, yc); const lc = H + 1.4 - (y + 2.4); caboC.scale.y = Math.max(0.01, lc); caboC.position.y = y + 2.4 + lc / 2; const lp = H + 1.4 - (cont.position.y + 1.2); caboP.scale.y = Math.max(0.01, lp); caboP.position.y = cont.position.y + 1.2 + lp / 2; roda.rotation.x = q * 8; };
    set(p.progress);
    g.userData.setProgress = set;
  },
});
register('escada_rolante', {
  category: 'transporte', label: 'Escada rolante', description: 'Escada rolante com degraus andando sozinhos (shopping, metrô).',
  params: { altura: [4, 'desnível (m)'], velocidade: [0.5, 'velocidade'] }, variants: { descendo: { velocidade: -0.5 } },
  make(g, p) {
    const L = p.altura / Math.tan(0.52); const n = Math.round(L * 2.2);
    const hyp = Math.hypot(L, p.altura); const ang = Math.atan2(p.altura, L);
    for (const s of [-1, 1]) { const lat = mesh(rbox(0.1, 1, hyp + 1.2, 0.02), '#b0bec5', { pos: [s * 0.6, p.altura / 2 + 0.5, 0], parent: g }); lat.rotation.x = ang; const cor = mesh(rbox(0.14, 0.08, hyp + 1.2, 0.02), '#263238', { pos: [s * 0.6, p.altura / 2 + 1.05, 0], parent: g }); cor.rotation.x = ang; }
    const degraus = Array.from({ length: n }, () => bx(g, '#78909c', 1.1, 0.12, 0.42, 0, 0, 0, 0.01));
    g.userData.update = (t) => degraus.forEach((d, i) => { const f = ((((t * p.velocidade * 0.15 + i / n) % 1) + 1) % 1); d.position.set(0, f * p.altura + 0.05, L / 2 - f * L); });
  },
});

// ================= TECNOLOGIA =================
register('celular', {
  category: 'tecnologia', label: 'Celular gigante', description: 'Celular (grande, para mostrar a tela) com "texto" e cor de tela; fica de pé.',
  params: { texto: ['', 'texto na tela'], cor: ['#1565c0', 'cor da tela'], tamanho: [1.5, 'altura (m)'] }, variants: { notificacao: { texto: '1 nova\nmensagem', cor: '#2e7d32' } },
  make(g, p) {
    const H = p.tamanho; const W = H * 0.5;
    bx(g, '#263238', W, H, 0.08, 0, 0, 0, 0.06);
    m3(g, new THREE.PlaneGeometry(W * 0.88, H * 0.86), brilha(p.cor, 0.6), [0, H / 2, 0.042]);
    bx(g, '#111', W * 0.25, 0.03, 0.01, 0, H * 0.95, 0.045, 0.005);
    if (p.texto) placaTexto(g, p.texto, W * 0.8, H * 0.35, { cor: '#ffffff', emissivo: true, pos: [0, H / 2, 0.046] });
  },
});
register('notebook', {
  category: 'tecnologia', label: 'Notebook', description: 'Notebook aberto sobre a mesa; tela com "texto"/cor; etapa abre a tampa.',
  params: { texto: ['', 'texto na tela'], cor: ['#0d47a1', 'cor da tela'], progress: [1, 'aberto 0..1'] }, variants: { codigo: { texto: '</>', cor: '#1b1b1b' } },
  make(g, p) {
    bx(g, '#b0bec5', 0.6, 0.03, 0.42, 0, 0, 0, 0.01); bx(g, '#455a64', 0.5, 0.005, 0.22, 0, 0.03, 0.05, 0.002);
    const tampa = new THREE.Group(); tampa.position.set(0, 0.03, -0.21); g.add(tampa);
    bx(tampa, '#b0bec5', 0.6, 0.4, 0.02, 0, 0, 0, 0.01);
    m3(tampa, new THREE.PlaneGeometry(0.54, 0.34), brilha(p.cor, 0.6), [0, 0.2, 0.011]);
    if (p.texto) placaTexto(tampa, p.texto, 0.5, 0.2, { cor: '#ffffff', emissivo: true, pos: [0, 0.2, 0.013] });
    const set = (q) => { tampa.rotation.x = -(1 - sm(cl(q))) * 1.45 - 0.25 + 0.25; tampa.rotation.x = 0.25 - sm(cl(q)) * 0.25 - (1 - sm(cl(q))) * 1.35; };
    set(p.progress); g.userData.setProgress = set;
  },
});
register('computador', {
  category: 'tecnologia', label: 'Computador de mesa', description: 'Monitor + teclado + gabinete (tela com "texto").',
  params: { texto: ['', 'texto na tela'], cor: ['#1565c0', 'cor da tela'] }, variants: {},
  make(g, p) {
    bx(g, '#263238', 0.08, 0.3, 0.15, 0, 0, -0.1, 0.02); bx(g, '#263238', 0.75, 0.45, 0.05, 0, 0.3, -0.1, 0.02);
    m3(g, new THREE.PlaneGeometry(0.68, 0.38), brilha(p.cor, 0.6), [0, 0.525, -0.072]);
    if (p.texto) placaTexto(g, p.texto, 0.6, 0.2, { cor: '#ffffff', emissivo: true, pos: [0, 0.525, -0.07] });
    bx(g, '#eceff1', 0.5, 0.025, 0.16, 0, 0, 0.2, 0.01); bx(g, '#37474f', 0.22, 0.48, 0.45, 0.55, 0, -0.05, 0.02);
  },
});
register('servidor', {
  category: 'tecnologia', label: 'Servidor / data center', description: 'Rack de servidores com luzinhas piscando (internet, nuvem, dados).',
  params: { racks: [1, 'quantos racks lado a lado'] }, variants: { datacenter: { racks: 4 } },
  make(g, p) {
    const leds = [];
    for (let r = 0; r < p.racks; r++) {
      const x = (r - (p.racks - 1) / 2) * 0.75;
      bx(g, '#263238', 0.7, 2, 0.9, x, 0, 0, 0.02);
      for (let i = 0; i < 10; i++) { bx(g, '#37474f', 0.62, 0.15, 0.02, x, 0.15 + i * 0.18, 0.45, 0.005); for (let k = 0; k < 3; k++) leds.push(m3(g, new THREE.BoxGeometry(0.03, 0.03, 0.01), brilha(k === 0 ? '#76ff03' : '#00e5ff', 1), [x - 0.25 + k * 0.05, 0.22 + i * 0.18, 0.462])); }
    }
    g.userData.update = (t) => leds.forEach((l, i) => { l.visible = Math.sin(t * (5 + (i % 7)) + i * 1.7) > -0.2; });
  },
});
register('torre_celular', {
  category: 'tecnologia', label: 'Torre de celular', description: 'Torre de antenas de celular (junte fluxo "sinal" saindo do topo).',
  params: { altura: [18, 'altura'] }, variants: { baixa: { altura: 10 } },
  make(g, p) {
    const H = p.altura;
    for (let i = 0; i < 3; i++) { const a = (i * TAU) / 3; const m = mesh(cylinder(0.06, 0.1, H, 5), '#b0bec5', { pos: [Math.cos(a) * 0.5, H / 2, Math.sin(a) * 0.5], rot: [Math.sin(a) * 0.025, 0, -Math.cos(a) * 0.025], parent: g }); void m; }
    for (let y = 1; y < H; y += 1.5) m3(g, new THREE.TorusGeometry(0.5 - (y / H) * 0.2, 0.02, 4, 3), new THREE.MeshStandardMaterial({ color: '#90a4ae' }), [0, y, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 3; i++) { const a = (i * TAU) / 3 + 0.5; bx(g, '#eceff1', 0.25, 1.2, 0.1, Math.cos(a) * 0.55, H - 1.6, Math.sin(a) * 0.55, 0.02); }
    m3(g, new THREE.SphereGeometry(0.12, 8, 6), brilha('#e53935', 1.5), [0, H + 0.1, 0]);
  },
});
register('roteador', {
  category: 'tecnologia', label: 'Roteador Wi-Fi', description: 'Roteador com antenas e luzes (junte fluxo "sinal").',
  params: { tamanho: [0.5, 'largura'] }, variants: { grande: { tamanho: 1.5 } },
  make(g, p) { const k = p.tamanho / 0.5; bx(g, '#eceff1', 0.5 * k, 0.08 * k, 0.32 * k, 0, 0, 0, 0.03); for (const s of [-1, 1]) { const a = mesh(cylinder(0.015 * k, 0.015 * k, 0.35 * k, 6), '#263238', { pos: [s * 0.2 * k, 0.24 * k, -0.12 * k], rot: [0, 0, s * 0.2], parent: g }); void a; } for (let i = 0; i < 4; i++) m3(g, new THREE.BoxGeometry(0.03 * k, 0.015 * k, 0.01), brilha('#76ff03', 1.5), [-0.12 * k + i * 0.08 * k, 0.05 * k, 0.162 * k]); },
});
register('drone', {
  category: 'tecnologia', label: 'Drone', description: 'Drone quadricóptero com hélices girando (fica no ar).',
  params: { altura: [3, 'altura'], cor: ['#eceff1', 'cor'] }, variants: { preto: { cor: '#263238' } },
  make(g, p) {
    const r = new THREE.Group(); r.position.y = p.altura; g.add(r);
    bx(r, p.cor, 0.35, 0.12, 0.35, 0, -0.06, 0, 0.04); ball(r, '#263238', 0.06, 0, -0.08, 0.18, [1, 1, 1], 1);
    const hs = [];
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { bx(r, '#455a64', 0.04, 0.03, 0.35, x * 0.16, 0, z * 0.16, 0.01).rotation.y = x * z * 0.785; const h = new THREE.Group(); h.position.set(x * 0.3, 0.06, z * 0.3); r.add(h); cyl(h, '#263238', 0.03, 0.03, 0.04, 0, -0.03, 0, 6); bx(h, '#90a4ae', 0.36, 0.01, 0.04, 0, 0.01, 0, 0.005); hs.push(h); }
    g.userData.update = (t) => { hs.forEach((h, i) => { h.rotation.y = t * 40 * (i % 2 ? 1 : -1); }); r.position.y = p.altura + Math.sin(t * 2) * 0.08; };
  },
});
register('braco_robotico', {
  category: 'tecnologia', label: 'Braço robótico', description: 'Braço robótico industrial que pega e solta em ciclo (fábrica, automação).',
  params: { ciclo: [4, 'segundos por movimento'], cor: ['#ff9800', 'cor'] }, variants: { azul: { cor: '#1e88e5' } },
  make(g, p) {
    cyl(g, '#455a64', 0.4, 0.5, 0.3, 0, 0, 0, 12);
    const base = new THREE.Group(); base.position.y = 0.3; g.add(base);
    cyl(base, p.cor, 0.25, 0.3, 0.3, 0, 0, 0, 10);
    const o1 = new THREE.Group(); o1.position.y = 0.35; base.add(o1); bx(o1, p.cor, 0.2, 1.2, 0.2, 0, 0, 0, 0.05);
    const o2 = new THREE.Group(); o2.position.y = 1.2; o1.add(o2); ball(o2, '#455a64', 0.14, 0, 0, 0, [1, 1, 1], 1); bx(o2, p.cor, 0.16, 1.0, 0.16, 0, 0, 0, 0.05);
    const o3 = new THREE.Group(); o3.position.y = 1.0; o2.add(o3); bx(o3, '#455a64', 0.25, 0.1, 0.1, 0, 0, 0, 0.02);
    const dedos = [-1, 1].map((s) => { const d = bx(o3, '#90a4ae', 0.04, 0.2, 0.06, s * 0.1, -0.2, 0, 0.01); return { d, s }; });
    const fechado = versaoDoCenario() >= 7 ? 0.055 : 0.06; // V7.2: fechado, o dedo ficava no plano da lateral do braço (piscava)
    g.userData.update = (t) => { const f = (t / p.ciclo) % 1; base.rotation.y = Math.sin(f * TAU) * 1.2; o1.rotation.x = 0.4 + Math.sin(f * TAU * 2) * 0.25; o2.rotation.x = 1.2 + Math.cos(f * TAU * 2) * 0.3; dedos.forEach(({ d, s }) => { d.position.x = s * (fechado + 0.05 * (Math.sin(f * TAU * 2) > 0 ? 1 : 0)); }); };
  },
});
register('impressora_3d', {
  category: 'tecnologia', label: 'Impressora 3D', description: 'Impressora 3D; etapa 0..1 imprime a peça camada por camada (o bico anda).',
  params: { progress: [0.6, 'impressão 0..1'], cor: ['#ff4081', 'cor da peça'] }, variants: { pronta: { progress: 1 } },
  make(g, p) {
    bx(g, '#263238', 0.9, 0.1, 0.9, 0, 0, 0, 0.02); for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) bx(g, '#37474f', 0.06, 1.1, 0.06, x, 0, z, 0.01); bx(g, '#37474f', 0.9, 0.06, 0.9, 0, 1.1, 0, 0.02);
    bx(g, '#455a64', 0.6, 0.02, 0.6, 0, 0.1, 0, 0.005);
    const peca = new THREE.Group(); peca.position.y = 0.12; g.add(peca);
    const pm = m3(peca, new THREE.CylinderGeometry(0.15, 0.2, 1, 10), new THREE.MeshStandardMaterial({ color: p.cor, flatShading: true }), [0, 0, 0]);
    const bico = new THREE.Group(); g.add(bico); bx(bico, '#ff9800', 0.12, 0.12, 0.12, 0, 0, 0, 0.02); m3(bico, new THREE.ConeGeometry(0.03, 0.06, 6), new THREE.MeshStandardMaterial({ color: '#b0bec5' }), [0, -0.03, 0], [Math.PI, 0, 0]);
    let prog = p.progress;
    const set = (q) => { prog = cl(q); const h = Math.max(0.001, 0.4 * prog); pm.scale.y = h; pm.position.y = h / 2; bico.position.y = 0.12 + h + 0.08; };
    set(p.progress);
    g.userData.setProgress = set;
    g.userData.update = (t) => { if (prog > 0 && prog < 1) { bico.position.x = Math.cos(t * 6) * 0.15; bico.position.z = Math.sin(t * 6) * 0.15; } };
  },
});
register('robo', {
  category: 'tecnologia', label: 'Robô', description: 'Robozinho fofo de tela-rosto, antena e braços que acenam (mascote de tecnologia/IA).',
  params: { cor: ['#90caf9', 'cor'], tamanho: [1.2, 'altura'] }, variants: { laranja: { cor: '#ffb74d' } },
  make(g, p) {
    const r = new THREE.Group(); r.scale.setScalar(p.tamanho / 1.2); g.add(r);
    bx(r, p.cor, 0.5, 0.55, 0.4, 0, 0.25, 0, 0.1); for (const s of [-1, 1]) bx(r, '#607d8b', 0.12, 0.25, 0.12, s * 0.14, 0, 0, 0.04);
    bx(r, p.cor, 0.55, 0.42, 0.45, 0, 0.82, 0, 0.12); bx(r, '#1a237e', 0.42, 0.26, 0.02, 0, 0.9, 0.23, 0.06);
    const olhos = [-1, 1].map((s) => m3(r, new THREE.SphereGeometry(0.04, 8, 6), brilha('#00e5ff', 2), [s * 0.09, 1.03, 0.25]));
    cyl(r, '#607d8b', 0.015, 0.015, 0.18, 0, 1.24, 0, 5); m3(r, new THREE.SphereGeometry(0.05, 8, 6), brilha('#ff4081', 1.5), [0, 1.44, 0]);
    const bra = [-1, 1].map((s) => { const b = new THREE.Group(); b.position.set(s * 0.3, 0.72, 0); r.add(b); bx(b, '#607d8b', 0.09, 0.4, 0.09, 0, -0.4, 0, 0.03); ball(b, p.cor, 0.07, 0, -0.42, 0, [1, 1, 1], 1); return { b, s }; });
    g.userData.update = (t) => { bra[1].b.rotation.z = -2.4 + Math.sin(t * 6) * 0.4; bra[0].b.rotation.z = 0.1; olhos.forEach((o) => { o.scale.y = (t % 3) < 0.12 ? 0.1 : 1; }); r.position.y = Math.abs(Math.sin(t * 3)) * 0.03; };
  },
});

// ================= ENERGIA =================
register('turbina_eolica', {
  category: 'energia', label: 'Turbina eólica', description: 'Cata-vento gerador de energia com pás girando (vento → eletricidade).',
  params: { altura: [20, 'altura da torre'], velocidade: [60, 'graus/s'] }, variants: { pequena: { altura: 10 }, rapida: { velocidade: 150 } },
  make(g, p) {
    const H = p.altura;
    cyl(g, '#fafafa', H * 0.02, H * 0.04, H, 0, 0, 0, 12);
    bx(g, '#fafafa', H * 0.06, H * 0.05, H * 0.14, 0, H - H * 0.025, 0, 0.1);
    const rotor = new THREE.Group(); rotor.position.set(0, H + H * 0.0, H * 0.08); g.add(rotor);
    ball(rotor, '#eceff1', H * 0.03, 0, 0, 0.1, [1, 1, 1.4], 1);
    for (let i = 0; i < 3; i++) { const pv = new THREE.Group(); pv.rotation.z = (i * TAU) / 3; rotor.add(pv); bx(pv, '#fafafa', H * 0.035, H * 0.45, H * 0.012, 0, 0, 0, 0.05); }
    g.userData.update = (t) => { rotor.rotation.z = (-t * p.velocidade * Math.PI) / 180; };
  },
});
register('painel_solar', {
  category: 'energia', label: 'Painel solar', description: 'Painel solar inclinado (luz → eletricidade). Vários lado a lado com "linhas".',
  params: { linhas: [1, 'quantidade de painéis'], inclinacao: [25, 'graus'] }, variants: { fazenda: { linhas: 4 } },
  make(g, p) {
    for (let i = 0; i < p.linhas; i++) {
      const pv = new THREE.Group(); pv.position.set((i - (p.linhas - 1) / 2) * 2.3, 0.9, 0); pv.rotation.x = (p.inclinacao * Math.PI) / 180; g.add(pv);
      bx(pv, '#cfd8dc', 2.1, 0.06, 1.4, 0, 0, 0, 0.02);
      for (let a = 0; a < 6; a++) for (let b = 0; b < 4; b++) bx(pv, '#1a3a8a', 0.32, 0.02, 0.32, -0.87 + a * 0.35, 0.06, -0.52 + b * 0.35, 0.005);
      cyl(g, '#90a4ae', 0.05, 0.05, 0.9, pv.position.x, 0, 0, 6);
    }
  },
});
register('hidreletrica', {
  category: 'energia', label: 'Hidrelétrica', description: 'Barragem com represa atrás, tubo e turbina; a água desce pelas comportas (animada). Junte fluxos "agua" e "eletricidade".',
  params: { largura: [20, 'largura da barragem'] }, variants: {},
  make(g, p) {
    const W = p.largura;
    const sh = new THREE.Shape([new THREE.Vector2(-3, 0), new THREE.Vector2(3, 0), new THREE.Vector2(0.8, 10), new THREE.Vector2(-0.8, 10)]);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false }); geo.translate(0, 0, -W / 2); geo.rotateY(Math.PI / 2);
    mesh(geo, '#bdbdbd', { parent: g });
    const rep = m3(g, new THREE.BoxGeometry(W, 9, 30), new THREE.MeshStandardMaterial({ color: '#3f8fc9', roughness: 0.2 }), [0, 4.5, -18]); void rep;
    const agua = [];
    for (let i = 0; i < 3; i++) { const a = m3(g, new THREE.BoxGeometry(2, 0.3, 4), new THREE.MeshStandardMaterial({ color: '#4fc3f7', transparent: true, opacity: 0.85 }), [(i - 1) * 5, 1, 3], [0.6, 0, 0]); agua.push(a); }
    bx(g, '#eceff1', 8, 3, 4, 0, 0, 6, 0.05); bx(g, '#455a64', 8.2, 0.4, 4.2, 0, 3, 6, 0.05);
    m3(g, new THREE.BoxGeometry(W * 1.5, 0.1, 14), new THREE.MeshStandardMaterial({ color: '#3f8fc9', roughness: 0.2 }), [0, 0.05, 14]);
    g.userData.update = (t) => agua.forEach((a, i) => { a.scale.x = 1 + 0.1 * Math.sin(t * 8 + i); });
  },
});
register('termeletrica', {
  category: 'energia', label: 'Termelétrica / usina', description: 'Usina com chaminés e torre de resfriamento (junte fluxo fumaca/vapor nos topos).',
  params: { nuclear: [false, 'torre de resfriamento grande (usina nuclear)'] }, variants: { nuclear: { nuclear: true } },
  make(g, p) {
    bx(g, '#b0bec5', 10, 6, 7, 0, 0, 0, 0.1); bx(g, '#78909c', 10.2, 0.5, 7.2, 0, 6, 0, 0.05);
    for (const x of [-3, 0]) cyl(g, '#c0503a', 0.7, 0.9, 16, x, 0, -1.5, 10);
    const R = p.nuclear ? 6 : 4;
    const pts = []; for (let i = 0; i <= 10; i++) { const y = (i / 10) * R * 2.6; pts.push(new THREE.Vector2(R * (0.65 + 0.35 * Math.pow((i / 10 - 0.65) / 0.65, 2)), y)); }
    m3(g, new THREE.LatheGeometry(pts, 20), new THREE.MeshStandardMaterial({ color: '#e0e0e0', flatShading: true, side: THREE.DoubleSide }), [11 + R, 0, 0]);
  },
});
register('torre_energia', {
  category: 'energia', label: 'Torre de alta tensão', description: 'Torre de transmissão de energia com isoladores (ligue torres com "tubo" fino como fio e fluxo "eletricidade").',
  params: { altura: [16, 'altura'] }, variants: { baixa: { altura: 9 } },
  make(g, p) {
    const H = p.altura;
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const m = mesh(cylinder(0.06, 0.08, H, 5), '#90a4ae', { pos: [x * 0.8, H / 2, z * 0.8], rot: [-z * 0.05, 0, x * 0.05], parent: g }); void m; }
    for (let y = 1.5; y < H; y += 2) bx(g, '#90a4ae', 2 - (y / H) * 1.1, 0.06, 0.06, 0, y, 0.8 - (y / H) * 0.45, 0.01);
    for (const y of [H * 0.75, H * 0.9]) {
      bx(g, '#90a4ae', 5, 0.15, 0.15, 0, y, 0, 0.02); for (const s of [-2.3, 2.3]) cyl(g, '#4fc3f7', 0.08, 0.08, 0.5, s, y - 0.5, 0, 6);
      // V7.2: travessas até as pernas (a cruzeta ficava solta no meio da torre)
      if (versaoDoCenario() >= 7) { const off = 0.8 - (y + 0.075 - H / 2) * 0.05; for (const s of [-1, 1]) bx(g, '#90a4ae', 0.12, 0.15, 2 * off + 0.12, s * off, y, 0, 0.02); }
    }
  },
});
register('transformador', {
  category: 'energia', label: 'Transformador', description: 'Transformador de poste (cilindro cinza com isoladores).',
  params: { altura: [7, 'altura do poste'] }, variants: {},
  make(g, p) { cyl(g, '#9e9e9e', 0.15, 0.2, p.altura, 0, 0, 0, 8); bx(g, '#607d8b', 1.6, 0.12, 0.12, 0, p.altura - 0.5, 0, 0.02); cyl(g, '#78909c', 0.35, 0.35, 0.9, 0, p.altura - 2, 0.4, 12); for (const x of [-0.6, 0, 0.6]) cyl(g, '#4fc3f7', 0.05, 0.05, 0.3, x, p.altura - 0.4, 0, 6); },
});
register('carro_eletrico', {
  category: 'energia', label: 'Carro elétrico', description: 'Carro elétrico com cabo ligado ao carregador (luz de carga pisca). Rodas giram ao mover.',
  params: { cor: ['#00acc1', 'cor'], carregando: [true, 'cabo ligado ao carregador'] }, variants: { branco: { cor: '#fafafa' } },
  make(g, p) {
    veiculoBase(g, { L: 4.2, W: 2, H: 0.7, cor: p.cor, raio: 0.36, cabine: { L: 2.2, h: 0.65, z: -0.2 } });
    let led = null;
    if (p.carregando) {
      bx(g, '#eceff1', 0.5, 1.6, 0.35, 2, 0, -1.5, 0.05); led = m3(g, new THREE.BoxGeometry(0.25, 0.08, 0.02), brilha('#76ff03', 1), [2, 1.3, -1.32]);
      const cabo = new THREE.CatmullRomCurve3([new THREE.Vector3(2, 1, -1.32), new THREE.Vector3(1.6, 0.3, -1.2), new THREE.Vector3(1.05, 0.8, -1.3)]);
      m3(g, new THREE.TubeGeometry(cabo, 20, 0.03, 5), new THREE.MeshStandardMaterial({ color: '#263238' }));
    }
    if (led) g.userData.update = (t) => { led.material.emissiveIntensity = 0.5 + Math.abs(Math.sin(t * 2)) * 1.5; };
  },
});
register('posto_combustivel', {
  category: 'energia', label: 'Posto de combustível', description: 'Posto com cobertura, duas bombas e placa de preço.',
  params: { preco: ['R$ 6,19', 'texto da placa'] }, variants: {},
  make(g, p) {
    for (const x of [-3, 3]) bx(g, '#eceff1', 0.3, 4.5, 0.3, x, 0, 0, 0.02);
    bx(g, '#e53935', 9, 0.6, 5, 0, 4.5, 0, 0.05); bx(g, '#fafafa', 9.05, 0.15, 5.05, 0, 4.6, 0, 0.02);
    for (const x of [-1.5, 1.5]) { bx(g, '#eceff1', 0.6, 1.5, 0.4, x, 0.2, 0, 0.05); bx(g, '#263238', 0.4, 0.25, 0.02, x, 1.2, 0.21, 0.01); bx(g, '#bdbdbd', 1.2, 0.2, 0.8, x, 0, 0, 0.02); }
    bx(g, '#e53935', 1.6, 2.2, 0.2, 6, 2.5, 1, 0.05); cyl(g, '#9e9e9e', 0.1, 0.1, 2.5, 6, 0, 1, 6);
    placaTexto(g, p.preco, 1.4, 0.6, { cor: '#ffffff', fundo: '#1b1b1b', pos: [6, 3.4, 1.11] });
  },
});

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
