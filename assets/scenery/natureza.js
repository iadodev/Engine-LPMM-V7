// Natureza e terreno: montanha, rio, lago, cachoeira, vulcão, caverna, rochas, nuvem de chuva, arco-íris,
// plantações e horta que crescem (etapa), flores que abrem, compostagem em camadas.

import * as THREE from 'three';
import { register, bx, cyl, ball, mesh, rng, tris, versaoDoCenario } from './kit.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const cl = (x) => Math.min(1, Math.max(0, x));
const sm = (x) => x * x * (3 - 2 * x);

// água com "listras" andando (rio, cachoeira)
function aguaAnimada(parent, w, L, { cor = '#3fa5e0', vertical = false, vel = 1, y = 0.03 } = {}) {
  const base = new THREE.Mesh(new THREE.PlaneGeometry(w, L), new THREE.MeshStandardMaterial({ color: cor, roughness: 0.2, metalness: 0.1, flatShading: true }));
  if (vertical) base.rotation.set(0, 0, 0); else base.rotation.x = -Math.PI / 2;
  base.position.y = y;
  base.receiveShadow = true;
  parent.add(base);
  const n = Math.max(6, Math.round(L * 1.2));
  const traco = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.01, 1), new THREE.MeshBasicMaterial({ color: '#d6f0ff', transparent: true, opacity: 0.7 }), n);
  parent.add(traco);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  if (vertical) q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  return (t) => {
    for (let i = 0; i < n; i++) {
      const f = (((t * 0.35 * vel + i / n) % 1) + 1) % 1;
      const x = (((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 - 0.5) * w * 0.8;
      const s = lerp(-L / 2, L / 2, f);
      const pos = vertical ? new THREE.Vector3(x, L / 2 - f * L, 0.02) : new THREE.Vector3(x, y + 0.01, s);
      m.compose(pos, q, new THREE.Vector3(w * 0.12, 1, 0.35));
      traco.setMatrixAt(i, m);
    }
    traco.instanceMatrix.needsUpdate = true;
  };
}

register('montanha', {
  category: 'natureza', label: 'Montanha', description: 'Montanha low-poly com pico nevado.',
  params: { altura: [12, 'altura (m)'], neve: [true, 'pico com neve'], cor: ['#7a8c6a', 'cor'], seed: [1, 'variação'] },
  variants: { rochosa: { cor: '#8d8172' }, baixa: { altura: 6, neve: false, cor: '#6fae55' } },
  make(g, p) {
    const r = rng(p.seed);
    const geo = new THREE.ConeGeometry(p.altura * 0.8, p.altura, 7, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) < p.altura / 2 - 0.01 && pos.getY(i) > -p.altura / 2 + 0.01) { pos.setX(i, pos.getX(i) * (0.85 + r() * 0.3)); pos.setZ(i, pos.getZ(i) * (0.85 + r() * 0.3)); }
    geo.computeVertexNormals();
    mesh(geo, p.cor, { pos: [0, p.altura / 2, 0], parent: g });
    if (p.neve) mesh(new THREE.ConeGeometry(p.altura * 0.27, p.altura * 0.34, 7), '#f4f8fc', { pos: [0, p.altura * 0.84, 0], parent: g });
  },
});

register('rio', {
  category: 'natureza', label: 'Rio', description: 'Trecho de rio com água correndo (listras andam) e margens.',
  params: { comprimento: [20, 'comprimento (m)'], largura: [4, 'largura (m)'], velocidade: [1, 'velocidade da água'], cor: ['#3fa5e0', 'cor da água'] },
  variants: { largo: { largura: 8 }, sujo: { cor: '#7a6a3a' } },
  make(g, p) {
    for (const s of [-1, 1]) bx(g, '#8a6a42', 0.8, 0.12, p.comprimento, s * (p.largura / 2 + 0.3), -0.02, 0, 0.04);
    const up = aguaAnimada(g, p.largura, p.comprimento, { cor: p.cor, vel: p.velocidade });
    g.userData.update = up;
  },
});

register('lago', {
  category: 'natureza', label: 'Lago', description: 'Lago redondo com margem de areia e ondinhas.',
  params: { raio: [5, 'raio (m)'], cor: ['#4aa3e0', 'cor da água'] },
  variants: { pequeno: { raio: 2.5 }, verde: { cor: '#4fa38a' } },
  make(g, p) {
    mesh(new THREE.CylinderGeometry(p.raio + 0.8, p.raio + 1, 0.06, 28), '#e6d3a1', { pos: [0, 0.01, 0], parent: g });
    const agua = mesh(new THREE.CylinderGeometry(p.raio, p.raio, 0.05, 28), p.cor, { pos: [0, 0.04, 0], parent: g });
    agua.material = agua.material.clone(); agua.material.roughness = 0.15;
    const aneis = [0, 1, 2].map(() => { const a = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 32), new THREE.MeshBasicMaterial({ color: '#d6f0ff', transparent: true, opacity: 0.6 })); a.rotation.x = -Math.PI / 2; a.position.y = 0.075; g.add(a); return a; });
    g.userData.update = (t) => aneis.forEach((a, i) => { const f = ((t * 0.25 + i / 3) % 1); a.scale.setScalar(0.3 + f * p.raio * 0.8); a.material.opacity = 0.6 * (1 - f); });
  },
});

register('cachoeira', {
  category: 'natureza', label: 'Cachoeira', description: 'Paredão de pedra com água caindo (animada) e espuma embaixo. Junte "fluxos" agua/vapor para mais efeito.',
  params: { altura: [8, 'altura (m)'], largura: [3, 'largura da queda'] },
  variants: { alta: { altura: 14 } },
  make(g, p) {
    bx(g, '#8d8172', p.largura + 6, p.altura, 4, 0, 0, -2, 0.3);
    bx(g, '#6fae55', p.largura + 6.4, 0.4, 4.4, 0, p.altura, -2, 0.1);
    const frente = new THREE.Group(); frente.position.set(0, p.altura / 2, 0.06); g.add(frente);
    const up = aguaAnimada(frente, p.largura, p.altura, { vertical: true, vel: 2.2 });
    const lago = mesh(new THREE.CylinderGeometry(p.largura, p.largura * 1.1, 0.06, 20), '#4aa3e0', { pos: [0, 0.03, 1.6], parent: g });
    void lago;
    const espuma = [];
    for (let i = 0; i < 7; i++) espuma.push(ball(g, '#ffffff', 0.35, (i - 3) * p.largura * 0.14, 0.2, 0.5, [1, 0.7, 1], 1));
    g.userData.update = (t) => { up(t); espuma.forEach((e, i) => { const k = 1 + 0.25 * Math.sin(t * 6 + i); e.scale.set(0.35 * k, 0.25 * k, 0.35 * k); }); };
  },
});

register('vulcao', {
  category: 'natureza', label: 'Vulcão', description: 'Vulcão com cratera. etapa 0 = calmo, 0.3 = brilho de lava, 1 = lava escorrendo pelas encostas. Junte fluxos fumaca/fogo/fagulha no topo.',
  params: { altura: [10, 'altura (m)'], progress: [0, 'erupção 0..1'] },
  variants: { erupcao: { progress: 1 } },
  make(g, p) {
    const H = p.altura;
    mesh(new THREE.CylinderGeometry(H * 0.18, H * 0.8, H, 9, 1, true), '#6d5a4a', { pos: [0, H / 2, 0], parent: g });
    mesh(new THREE.CylinderGeometry(H * 0.17, H * 0.17, 0.2, 9), '#3a2a20', { pos: [0, H - 0.3, 0], parent: g });
    const lavaTopo = mesh(new THREE.CylinderGeometry(H * 0.16, H * 0.16, 0.1, 9), '#ff6d00', { pos: [0, H - 0.2, 0], parent: g });
    lavaTopo.material = new THREE.MeshStandardMaterial({ color: '#ff6d00', emissive: '#ff3d00', emissiveIntensity: 1.2 });
    const rios = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      const rio = new THREE.Mesh(new THREE.BoxGeometry(H * 0.08, 0.08, 1), new THREE.MeshStandardMaterial({ color: '#ff6d00', emissive: '#ff3d00', emissiveIntensity: 1 }));
      const grp = new THREE.Group(); grp.rotation.y = a; g.add(grp);
      grp.add(rio);
      rios.push(rio);
    }
    const set = (q) => {
      lavaTopo.visible = q > 0.15;
      lavaTopo.material.emissiveIntensity = 0.6 + q;
      rios.forEach((r) => {
        const k = cl((q - 0.35) / 0.65);
        r.visible = k > 0.01;
        const L = Math.hypot(H * 0.62, H) * k;
        r.scale.z = Math.max(0.001, L);
        const ang = Math.atan2(H * 0.62, H);
        r.rotation.x = -(Math.PI / 2 - ang);
        r.position.set(0, H - Math.cos(ang) * L / 2 - 0.1, H * 0.17 + Math.sin(ang) * L / 2 + 0.05);
      });
    };
    set(p.progress);
    g.userData.setProgress = set;
    g.userData.update = (t) => { lavaTopo.material.emissiveIntensity = 0.8 + 0.4 * Math.sin(t * 5); };
  },
});

register('caverna', {
  category: 'natureza', label: 'Caverna', description: 'Morro de pedra com a boca da caverna escura (frente +Z).',
  params: { tamanho: [6, 'largura (m)'] }, variants: { grande: { tamanho: 10 } },
  make(g, p) {
    const T = p.tamanho;
    mesh(new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2), '#8d8172', { pos: [0, 0, -T * 0.1], scale: [T * 0.6, T * 0.6, T * 0.5], parent: g });
    const boca = mesh(new THREE.CircleGeometry(T * 0.2, 10), '#111111', { pos: [0, T * 0.25, T * 0.4], parent: g });
    boca.scale.y = 1.2;
    for (let i = 0; i < 5; i++) mesh(new THREE.ConeGeometry(T * 0.03, T * 0.12, 4), '#a49a8a', { pos: [(i - 2) * T * 0.07, T * 0.36, T * 0.4], rot: [Math.PI, 0, 0], parent: g });
  },
});

register('rocha', {
  category: 'natureza', label: 'Rocha', description: 'Pedra/rochedo low-poly (varie com seed).',
  params: { tamanho: [1.5, 'tamanho (m)'], cor: ['#8e9196', 'cor'], seed: [1, 'variação'] },
  variants: { grande: { tamanho: 4 }, areia: { cor: '#c9a66b' } },
  make(g, p) {
    const r = rng(p.seed);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const pos = geo.attributes.position;
    const ks = new Map(); for (let i = 0; i < pos.count; i++) { const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`; if (!ks.has(key)) ks.set(key, 0.8 + r() * 0.35); const k = ks.get(key); pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.7, pos.getZ(i) * k); }
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.translate(0, -geo.boundingBox.min.y, 0);
    mesh(geo, p.cor, { pos: [0, 0, 0], scale: [p.tamanho, p.tamanho, p.tamanho], parent: g });
  },
});

register('iceberg', {
  category: 'natureza', label: 'Iceberg', description: 'Iceberg (mostre a parte de baixo com corte/opacidade!) flutuando na água.',
  params: { tamanho: [5, 'tamanho (m)'] }, variants: { pequeno: { tamanho: 2 } },
  make(g, p) {
    const T = p.tamanho;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const y0 = versaoDoCenario() >= 7 ? T * 0.425 + 0.02 : T * 0.5; // V7.2: o gelo encosta na água (flutuava acima dela)
    const gelo = mesh(geo, '#cfefff', { pos: [0, y0, 0], scale: [T * 0.6, T * 0.5, T * 0.5], parent: g });
    gelo.material = new THREE.MeshStandardMaterial({ color: '#cfefff', roughness: 0.3, flatShading: true });
    mesh(new THREE.CylinderGeometry(T * 1.2, T * 1.2, 0.05, 24), '#3f8fc9', { pos: [0, 0.02, 0], parent: g });
    g.userData.update = (t) => { gelo.position.y = y0 + Math.sin(t * 0.8) * 0.06; };
  },
});

register('nuvem_chuva', {
  category: 'natureza', label: 'Nuvem de chuva', description: 'Nuvem cinza com chuva caindo (e raio piscando, se trovoada).',
  params: { altura: [6, 'altura da nuvem'], largura: [4, 'largura'], chovendo: [true, 'chuva caindo'], trovoada: [false, 'raio piscando'] },
  variants: { trovoada: { trovoada: true }, branca: { chovendo: false } },
  make(g, p) {
    const W = p.largura;
    const cor = p.chovendo ? '#9aa4b2' : '#ffffff';
    for (let i = 0; i < 6; i++) ball(g, cor, W * (0.18 + (i % 3) * 0.04), (i - 2.5) * W * 0.16, p.altura + (i % 2) * W * 0.08, (i % 3 - 1) * W * 0.08, [1, 0.75, 0.9], 1);
    const N = 60;
    const gotas = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.35, 0.03), new THREE.MeshBasicMaterial({ color: '#8fd0f7' }), N);
    gotas.visible = p.chovendo;
    g.add(gotas);
    const raio = mesh(new THREE.BoxGeometry(0.15, p.altura * 0.8, 0.05), '#fff59d', { pos: [W * 0.1, p.altura * 0.5, 0], rot: [0, 0, 0.15], parent: g });
    raio.material = new THREE.MeshBasicMaterial({ color: '#fff59d' });
    raio.visible = false;
    const m = new THREE.Matrix4();
    g.userData.update = (t) => {
      for (let i = 0; i < N; i++) {
        const f = ((t * 1.4 + i / N * 3) % 1);
        const x = (((Math.sin(i * 12.98) * 43758.5) % 1 + 1) % 1 - 0.5) * W * 0.9;
        const z = (((Math.sin(i * 78.23) * 43758.5) % 1 + 1) % 1 - 0.5) * W * 0.4;
        m.makeTranslation(x, Math.max(0.2, p.altura * (1 - f) - 0.2), z);
        gotas.setMatrixAt(i, m);
      }
      gotas.instanceMatrix.needsUpdate = true;
      raio.visible = p.trovoada && (t % 2.3) < 0.12;
    };
  },
});

register('arco_iris', {
  category: 'natureza', label: 'Arco-íris', description: 'Arco-íris (fica de pé, de frente para +Z).',
  params: { raio: [8, 'raio (m)'] }, variants: { pequeno: { raio: 3 } },
  make(g, p) {
    ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#5e35b1'].forEach((c, i) => {
      const a = new THREE.Mesh(new THREE.TorusGeometry(p.raio - i * p.raio * 0.045, p.raio * 0.024, 4, 40, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85 }));
      g.add(a);
    });
  },
});

// plantas que crescem (etapa/progress 0..1)
function planta(parent, tipo, k, x, z, r) {
  if (k <= 0.01) return;
  const s = sm(cl(k));
  if (tipo === 'milho') { cyl(parent, '#7cb342', 0.03, 0.04, 1.8 * s, x, 0, z, 5); for (let i = 0; i < 4; i++) { const f = bx(parent, '#8bc34a', 0.05, 0.02, 0.5 * s, x, 0.4 * s + i * 0.35 * s, z, 0.01); f.rotation.set(0.6, i * 1.6, 0); } if (k > 0.75) ball(parent, '#fdd835', 0.07, x + 0.06, 1.1 * s, z, [1, 2.2, 1], 0); }
  else if (tipo === 'trigo') { for (let i = 0; i < 3; i++) { cyl(parent, '#c0ca33', 0.012, 0.012, 1.0 * s, x + (i - 1) * 0.05, 0, z, 4); if (k > 0.6) ball(parent, '#e0b84a', 0.035, x + (i - 1) * 0.05, 1.0 * s, z, [1, 2.5, 1], 0); } }
  else if (tipo === 'tomate') { ball(parent, '#43a047', 0.25 * s + 0.02, x, 0.35 * s, z, [1, 1.3, 1], 1); cyl(parent, '#558b2f', 0.02, 0.02, 0.6 * s, x, 0, z, 4); if (k > 0.7) for (let i = 0; i < 4; i++) ball(parent, '#e53935', 0.06 * cl((k - 0.7) / 0.3) + 0.01, x + Math.cos(i * 1.6 + r) * 0.17, 0.3 + i * 0.07, z + Math.sin(i * 1.6 + r) * 0.17, [1, 1, 1], 1); }
  else if (tipo === 'alface') { for (let i = 0; i < 5; i++) ball(parent, i % 2 ? '#7cb342' : '#9ccc65', 0.14 * s + 0.01, x + Math.cos(i * 1.3) * 0.08 * s, 0.1 * s, z + Math.sin(i * 1.3) * 0.08 * s, [1, 0.6, 1], 1); }
  else { ball(parent, '#558b2f', 0.22 * s + 0.02, x, 0.25 * s, z, [1, 0.8, 1], 1); }
}

for (const [id, desc, tipoPadrao] of [['plantacao', 'Plantação em fileiras que CRESCE com etapa/progress (milho, trigo, soja).', 'milho'], ['horta', 'Horta em canteiro de tijolos que cresce com etapa (tomate, alface, folhas).', 'tomate']]) {
  register(id, {
    category: 'natureza', label: id, description: desc,
    params: { tipo: [tipoPadrao, id === 'horta' ? 'tomate | alface | folha' : 'milho | trigo | soja'], linhas: [id === 'horta' ? 2 : 4, 'fileiras'], porLinha: [id === 'horta' ? 4 : 8, 'plantas por fileira'], progress: [1, 'crescimento 0..1'], murcha: [0, '0..1 plantas amareladas'] },
    variants: id === 'horta' ? { alface: { tipo: 'alface' }, semente: { progress: 0.1 } } : { trigo: { tipo: 'trigo' }, soja: { tipo: 'soja' }, broto: { progress: 0.25 } },
    make(g, p) {
      const esp = id === 'horta' ? 0.55 : 0.8;
      const Lx = (p.porLinha - 1) * esp;
      const Lz = (p.linhas - 1) * (esp * 1.4);
      if (id === 'horta') {
        for (const s of [-1, 1]) { bx(g, '#c0503a', Lx + 1, 0.3, 0.12, 0, 0, s * (Lz / 2 + 0.45), 0.03); bx(g, '#c0503a', 0.12, 0.3, Lz + 1, s * (Lx / 2 + 0.5), 0, 0, 0.03); }
        bx(g, '#5d3f2a', Lx + 0.9, 0.26, Lz + 0.8, 0, 0, 0, 0.02);
      } else bx(g, '#7a5a3a', Lx + 1.2, 0.08, Lz + 1.4, 0, 0, 0, 0.02);
      const plantas = new THREE.Group();
      plantas.position.y = id === 'horta' ? 0.26 : 0.08;
      g.add(plantas);
      const set = (q) => {
        while (plantas.children.length) plantas.remove(plantas.children[0]);
        const tipo = p.tipo === 'soja' ? 'folha' : p.tipo;
        for (let i = 0; i < p.linhas; i++) for (let j = 0; j < p.porLinha; j++) planta(plantas, tipo, q - ((i + j) % 3) * 0.04, -Lx / 2 + j * esp, -Lz / 2 + i * esp * 1.4, i + j);
        plantas.traverse((m) => { if (m.isMesh) { m.castShadow = true; } });
      };
      set(p.progress);
      g.userData.setProgress = set;
    },
  });
}

register('flor', {
  category: 'natureza', label: 'Flor', description: 'Flor que se abre com etapa/progress (0 = botão fechado, 1 = aberta).',
  params: { cor: ['#ff6b81', 'cor das pétalas'], altura: [0.6, 'altura (m)'], progress: [1, 'abertura 0..1'] },
  variants: { amarela: { cor: '#fdd835' }, roxa: { cor: '#9c27b0' }, botao: { progress: 0 } },
  make(g, p) {
    cyl(g, '#43a047', 0.02, 0.025, p.altura, 0, 0, 0, 5);
    bx(g, '#66bb6a', 0.18, 0.02, 0.08, 0.08, p.altura * 0.4, 0, 0.01).rotation.z = 0.4;
    const topo = new THREE.Group(); topo.position.y = p.altura; g.add(topo);
    ball(topo, '#fdd835', 0.06, 0, 0, 0, [1, 0.7, 1], 1);
    const petalas = Array.from({ length: 6 }, (_, i) => { const pv = new THREE.Group(); pv.rotation.y = (i / 6) * TAU; topo.add(pv); const m = ball(pv, p.cor, 1, 0, 0.02, 0.1, [0.07, 0.02, 0.11], 1); return { pv, m }; });
    const set = (q) => petalas.forEach(({ pv }) => { pv.rotation.x = lerp(-1.4, -0.15, sm(cl(q))); });
    set(p.progress);
    g.userData.setProgress = set;
    g.userData.update = (t) => { topo.rotation.z = Math.sin(t * 1.2) * 0.06; };
  },
});

register('girassol', {
  category: 'natureza', label: 'Girassol', description: 'Girassol alto que balança ao vento.',
  params: { altura: [1.8, 'altura (m)'] }, variants: { baixo: { altura: 1 } },
  make(g, p) {
    cyl(g, '#558b2f', 0.035, 0.045, p.altura, 0, 0, 0, 6);
    for (const s of [-1, 1]) bx(g, '#7cb342', 0.3, 0.02, 0.14, s * 0.15, p.altura * (0.4 + s * 0.08), 0, 0.01);
    const topo = new THREE.Group(); topo.position.set(0, p.altura, 0.05); g.add(topo);
    for (let i = 0; i < 14; i++) { const pv = new THREE.Group(); pv.rotation.z = (i / 14) * TAU; topo.add(pv); ball(pv, '#fdd835', 1, 0, 0.2, 0.01, [0.05, 0.12, 0.015], 0); }
    ball(topo, '#5d4037', 1, 0, 0, 0.03, [0.15, 0.15, 0.05], 1);
    g.userData.update = (t) => { topo.rotation.x = 0.2 + Math.sin(t * 0.9) * 0.08; topo.rotation.y = Math.sin(t * 0.6) * 0.1; };
  },
});

register('cogumelo', {
  category: 'natureza', label: 'Cogumelo', description: 'Cogumelo de chapéu vermelho com bolinhas (ou marrom).',
  params: { tamanho: [0.5, 'altura (m)'], cor: ['#e53935', 'cor do chapéu'] }, variants: { marrom: { cor: '#8d6e63' }, grande: { tamanho: 1.5 } },
  make(g, p) {
    const T = p.tamanho;
    cyl(g, '#fff3e0', T * 0.12, T * 0.16, T * 0.6, 0, 0, 0, 8);
    mesh(new THREE.SphereGeometry(T * 0.4, 12, 6, 0, TAU, 0, Math.PI / 2), p.cor, { pos: [0, T * 0.55, 0], parent: g });
    if (p.cor === '#e53935') for (let i = 0; i < 6; i++) ball(g, '#ffffff', T * 0.05, Math.cos(i) * T * 0.25, T * 0.82 - (i % 2) * T * 0.08, Math.sin(i) * T * 0.25, [1, 0.5, 1], 0);
  },
});

register('tronco', {
  category: 'natureza', label: 'Tronco', description: 'Tronco de árvore cortado deitado (ou toco em pé com "toco": true).',
  params: { comprimento: [2, 'comprimento'], raio: [0.3, 'raio'], toco: [false, 'toco em pé'] }, variants: { toco: { toco: true } },
  make(g, p) {
    const t = mesh(new THREE.CylinderGeometry(p.raio, p.raio * 1.05, p.toco ? p.raio * 1.6 : p.comprimento, 9), '#7a5230', { parent: g });
    if (p.toco) t.position.y = p.raio * 0.8; else { t.rotation.z = Math.PI / 2; t.position.y = p.raio; }
    const anel = mesh(new THREE.CircleGeometry(p.raio * 0.95, 9), '#d7b27a', { parent: g });
    if (p.toco) { anel.rotation.x = -Math.PI / 2; anel.position.y = p.raio * 1.6 + 0.005; } else { anel.rotation.y = Math.PI / 2; anel.position.set(p.comprimento / 2 + 0.005, p.raio, 0); }
  },
});

register('pilha_compostagem', {
  category: 'natureza', label: 'Pilha de compostagem', description: 'Pilha de composto em CAMADAS (galhos, folhas verdes, terra, restos) que cresce com etapa; use "corte" para ver por dentro e "termometro" ao lado.',
  params: { largura: [3, 'largura (m)'], progress: [1, 'quantas camadas 0..1'], pronta: [0, '0..1 vira composto escuro'] },
  variants: { inicio: { progress: 0.25 }, pronta: { pronta: 1 } },
  make(g, p) {
    const W = p.largura;
    const cores = ['#8d6e63', '#7cb342', '#5d4037', '#ff8f00', '#8d6e63', '#9ccc65', '#4e342e', '#a1887f'];
    const camadas = cores.map((c, i) => {
      const h = 0.22;
      const k = 1 - i * 0.1;
      const m = mesh(new THREE.CylinderGeometry(W / 2 * (k - 0.06), W / 2 * k, h, 14), c, { pos: [0, i * h + h / 2, 0], scale: [1, 1, 0.8], parent: g });
      m.material = m.material.clone();
      m.userData.cor0 = new THREE.Color(c);
      return m;
    });
    const set = (q) => camadas.forEach((m, i) => { m.visible = q * camadas.length > i - 0.01; });
    const escurece = (q) => camadas.forEach((m) => m.material.color.copy(m.userData.cor0).lerp(new THREE.Color('#2e2318'), q));
    set(p.progress);
    escurece(p.pronta);
    g.userData.setProgress = set;
  },
});

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
