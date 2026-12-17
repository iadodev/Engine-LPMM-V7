// V5 — objetos "por dentro": cada um tem PARTES com nome (camada casca | estrutura | miolo), um CICLO de
// funcionamento, FLUXOS internos (caminhos em coordenadas do objeto) e um ROTEIRO (ordem de explicar as partes).
// Os verbos do storyboard (dentro, rotulos, destacar, funcionar, fluxo_interno, camadas) usam esses dados.
//
// PD(id, rótulo, descrição, "nome:camada:RÓTULO|...", construir(P, p, g) → ciclo(tc), { fluxos, roteiro, periodo })
//   P.nome = grupo da parte (a geometria entra nele). O ciclo mexe só nos FILHOS das partes, nunca no grupo da parte
//   (o grupo é movido pelo verbo "camadas"). ciclo(tc): tc = tempo de funcionamento em segundos; ciclo(0) = repouso.
//   fluxos: { nome: [material, [[x,y,z], ...], { tam, taxa, fases: [[ini, fim] em s dentro do período] }] }

import * as THREE from 'three';
import { register, bx, cyl, ball, mesh, rbox, matDouble, mat, rng } from './kit.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const TAU = Math.PI * 2;
const sm = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
// 0→1 entre a e b, 1 até c, 1→0 até d (para fases de um ciclo)
const fase = (x, a, b, c, d) => (x < a || x > d ? 0 : x < b ? sm((x - a) / (b - a)) : x <= c ? 1 : 1 - sm((x - c) / (d - c)));
const vidro = (cor, op = 0.55) => new THREE.MeshStandardMaterial({ color: cor, transparent: true, opacity: op, roughness: 0.15, depthWrite: false });
const luz = (cor, i = 1) => new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: i, roughness: 0.4 });
// cano/fio/veia por pontos [x,y,z] (curva suave)
function tubo(pai, cor, pts, r = 0.02, material = null) {
  const curva = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curva, Math.max(8, pts.length * 6), r, 8, false), material || matDouble(cor));
  m.castShadow = true; m.receiveShadow = true;
  pai.add(m);
  return m;
}
// grupo-pivô (para girar/mover um pedaço no ciclo)
function piv(pai, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); pai.add(g); return g; }
// malha de "volume" com a base em y (escala em y = nível)
function nivelMalha(pai, material, w, h, d, x, y, z) {
  const g = piv(pai, x, y, z);
  const m = new THREE.Mesh(rbox(w, h, d, 0.005), material);
  m.position.y = h / 2;
  g.add(m);
  return g;
}

// malha com material (cor ou Material) em pos/rot/escala
function M(pai, geo, material, pos = [0, 0, 0], rot = [0, 0, 0], esc = null) {
  const m = new THREE.Mesh(geo, typeof material === 'string' ? mat(material) : material);
  m.position.set(...pos); m.rotation.set(...rot);
  if (esc) m.scale.set(...esc);
  m.castShadow = true; m.receiveShadow = true;
  pai.add(m);
  return m;
}
// caixa de paredes finas (a casca vira fantasma e o miolo aparece). sem: letras das faces que faltam
// (b base, t topo, f frente, a atrás)
function oca(pai, c, w, h, d, x = 0, y = 0, z = 0, e = 0.02, sem = '') {
  if (!sem.includes('b')) bx(pai, c, w, e, d, x, y, z, 0.004);
  if (!sem.includes('t')) bx(pai, c, w, e, d, x, y + h - e, z, 0.004);
  if (!sem.includes('f')) bx(pai, c, w, h, e, x, y, z + d / 2 - e / 2, 0.004);
  if (!sem.includes('a')) bx(pai, c, w, h, e, x, y, z - d / 2 + e / 2, 0.004);
  for (const s of [-1, 1]) bx(pai, c, e, h, d, x + s * (w / 2 - e / 2), y, z, 0.004);
}
// viga/barra de a até b (seção s × s2)
const EIXO_Y = new THREE.Vector3(0, 1, 0);
function viga(pai, cor, a, b, s = 0.04, s2 = s) {
  const va = new THREE.Vector3(...a);
  const d = new THREE.Vector3(...b).sub(va);
  const m = M(pai, rbox(s, d.length(), s2, Math.min(s, s2) * 0.2), cor);
  m.position.copy(va).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(EIXO_Y, d.normalize());
  return m;
}
// pontos de uma hélice (resistência, mola) e de uma serpentina (geladeira, ar-condicionado)
const helice = (r, y0, y1, voltas, x = 0, z = 0, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * voltas * TAU; return [x + r * Math.cos(a), y0 + ((y1 - y0) * i) / n, z + r * Math.sin(a)]; });
const serpentina = (x0, x1, y0, y1, n, z) => { const p = []; for (let i = 0; i <= n; i++) { const y = y0 + ((y1 - y0) * i) / n; p.push(i % 2 ? [x1, y, z] : [x0, y, z], i % 2 ? [x0, y, z] : [x1, y, z]); } return p; };
// cilindro aberto (paredes de tanque, bacia) com face dupla
const tuboAberto = (pai, cor, r0, r1, h, pos, seg = 20) => M(pai, new THREE.CylinderGeometry(r0, r1, h, seg, 1, true), matDouble(cor), pos);
// seta (haste + ponta) apontando para baixo, com a ponta em y
function seta(pai, cor, x, y, z, tam = 0.25) {
  cyl(pai, cor, tam * 0.12, tam * 0.12, tam * 0.6, x, y + tam * 0.4, z, 8);
  M(pai, new THREE.ConeGeometry(tam * 0.26, tam * 0.4, 10), cor, [x, y + tam * 0.2, z], [Math.PI, 0, 0]);
}

export const PARTES_CAMADAS = ['casca', 'estrutura', 'miolo'];

function PD(id, label, desc, partes, construir, { fluxos = {}, roteiro = '', periodo = 4, params = {}, enterrado = false, foco = '' } = {}) {
  const lista = partes.split('|').map((s) => {
    const [nome, camada, rotulo] = s.split(':');
    return { nome, camada, rotulo: rotulo || nome.replace(/_/g, ' ').toUpperCase() };
  });
  register(id, {
    category: 'pordentro', label, description: desc, params, enterrado,
    partes: lista, fluxos, periodo, roteiro: roteiro ? roteiro.split('>') : lista.map((x) => x.nome), ...(foco ? { foco: foco.split('|') } : {}),
    make(g, p) {
      const P = {};
      for (const pt of lista) { const grp = new THREE.Group(); grp.name = `parte:${pt.nome}`; g.add(grp); P[pt.nome] = grp; }
      const ciclo = construir(P, p, g) || null;
      if (ciclo) ciclo(0);
      // centro de cada parte em repouso (coordenadas da parte): âncora fixa dos rótulos (mesma em todo quadro inicial)
      g.updateMatrixWorld(true);
      const caixa = new THREE.Box3();
      const partesUD = {};
      const usados = [];
      const perto = (v) => usados.reduce((m, u) => Math.min(m, u.distanceTo(v)), Infinity);
      const tam = caixa.setFromObject(g).getSize(new THREE.Vector3()).length();
      for (const pt of lista) {
        caixa.setFromObject(P[pt.nome]);
        let c = caixa.isEmpty() ? new THREE.Vector3() : caixa.getCenter(new THREE.Vector3());
        if (perto(c) < 0.12 * tam) { // partes concêntricas (rede, camadas): âncora na malha mais longe das outras âncoras
          let d0 = perto(c);
          P[pt.nome].traverse((m) => {
            if (!m.isMesh) return;
            const v = caixa.setFromObject(m).getCenter(new THREE.Vector3());
            if (perto(v) > d0) { d0 = perto(v); c = v; }
          });
        }
        usados.push(c);
        partesUD[pt.nome] = { ...pt, obj: P[pt.nome], centro: c };
      }
      g.userData.partes = partesUD;
      if (ciclo) g.userData.ciclo = ciclo;
    },
  });
}

// =====================================================================================================
// CASA
// =====================================================================================================

// Vaso sanitário com caixa acoplada (frente = +Z; caixa atrás). Ciclo de 6 s: aperta → vedante abre → caixa
// esvazia (água desce pelo sifão) → vedante fecha → boia desce e a válvula enche de novo.
PD('descarga', 'Descarga (vaso com caixa acoplada)', 'Vaso sanitário com caixa acoplada por dentro: botão, vedante, boia, válvula de entrada, sifão e selo d\'água (o que acontece quando você dá descarga).',
  'caixa:casca:CAIXA ACOPLADA|botao:casca:BOTÃO|vaso:estrutura:VASO|agua:miolo:ÁGUA|vedante:miolo:VEDANTE|boia:miolo:BOIA|valvula:miolo:VÁLVULA DE ENTRADA|sifao:miolo:SIFÃO|selo:miolo:SELO D\'ÁGUA',
  (P) => {
    const B = '#f4f6f8';
    // caixa: paredes finas (o miolo aparece quando ela vira fantasma)
    bx(P.caixa, B, 0.46, 0.4, 0.03, 0, 0.42, -0.345); bx(P.caixa, B, 0.46, 0.4, 0.03, 0, 0.42, -0.145);
    for (const s of [-1, 1]) bx(P.caixa, B, 0.03, 0.4, 0.2, s * 0.215, 0.42, -0.245);
    bx(P.caixa, B, 0.46, 0.03, 0.2, 0, 0.42, -0.245); bx(P.caixa, B, 0.49, 0.04, 0.23, 0, 0.82, -0.245);
    const botao = piv(P.botao, 0, 0.86, -0.245); cyl(botao, '#cfd8dc', 0.04, 0.04, 0.02, 0, 0, 0, 16);
    // vaso: bacia aberta (vê-se o selo d'água), pé e assento
    const bacia = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.13, 0.3, 20, 1, true), matDouble(B));
    bacia.position.set(0, 0.27, 0.06); bacia.scale.set(1, 1, 1.2); P.vaso.add(bacia);
    bx(P.vaso, B, 0.24, 0.12, 0.34, 0, 0, -0.02, 0.04);
    mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 20), '#ffffff', { pos: [0, 0.43, 0.06], rot: [Math.PI / 2, 0, 0], scale: [1, 1.2, 1], parent: P.vaso });
    bx(P.vaso, B, 0.3, 0.05, 0.12, 0, 0.38, -0.12, 0.02);
    // água da caixa (sobe e desce)
    const agua = nivelMalha(P.agua, vidro('#29b6f6', 0.6), 0.38, 0.3, 0.15, 0, 0.45, -0.245);
    // vedante (dobradiça atrás)
    cyl(P.vedante, '#b0bec5', 0.05, 0.05, 0.03, 0, 0.43, -0.245, 14);
    const ved = piv(P.vedante, 0, 0.465, -0.3); cyl(ved, '#e53935', 0.055, 0.055, 0.02, 0, 0, 0.055, 14);
    // válvula de entrada + cano que vem da parede
    cyl(P.valvula, '#43a047', 0.02, 0.02, 0.32, -0.15, 0.44, -0.245, 10); bx(P.valvula, '#2e7d32', 0.07, 0.05, 0.07, -0.15, 0.74, -0.245, 0.01);
    tubo(P.valvula, '#b0bec5', [[-0.15, 0.44, -0.245], [-0.15, 0.2, -0.26], [-0.15, 0.15, -0.36], [-0.15, 0.15, -0.44]], 0.015);
    // boia no braço (gira com o nível)
    const braco = piv(P.boia, -0.15, 0.76, -0.245); bx(braco, '#455a64', 0.2, 0.012, 0.012, 0.1, -0.006, 0, 0.004); ball(braco, '#ff9800', 0.045, 0.22, -0.01, 0, [1, 1, 1], 1);
    // sifão (S dentro do pé) e selo d'água
    tubo(P.sifao, '#78909c', [[0, 0.2, 0.08], [0, 0.1, 0.0], [0, 0.16, -0.08], [0, 0.27, -0.11], [0, 0.17, -0.15], [0, 0.03, -0.15]], 0.032);
    const selo = new THREE.Mesh(new THREE.CircleGeometry(0.14, 20), vidro('#4fc3f7', 0.75)); selo.rotation.x = -Math.PI / 2; selo.scale.set(1, 1.2, 1); selo.position.set(0, 0.24, 0.06); P.selo.add(selo);
    return (tc) => {
      const c = tc % 6;
      botao.position.y = 0.86 - 0.012 * fase(c, 0, 0.15, 0.3, 0.5);
      ved.rotation.x = -1.1 * fase(c, 0.3, 0.6, 2.2, 2.5);
      const nivel = c < 0.5 ? 1 : c < 2.3 ? 1 - 0.85 * sm((c - 0.5) / 1.8) : c < 2.6 ? 0.15 : Math.min(1, 0.15 + 0.85 * (c - 2.6) / 3.1);
      agua.scale.y = Math.max(0.03, nivel);
      braco.rotation.z = -(1 - nivel) * 0.75;
      selo.position.y = 0.24 + 0.04 * fase(c, 0.6, 1, 2, 2.6);
    };
  },
  {
    periodo: 6, roteiro: 'botao>vedante>agua>sifao>selo>boia>valvula',
    fluxos: {
      descarga: ['agua', [[0, 0.47, -0.245], [0, 0.41, -0.18], [0, 0.39, 0.02], [0, 0.36, 0.17], [0, 0.25, 0.1], [0, 0.2, 0.08], [0, 0.1, 0.0], [0, 0.16, -0.08], [0, 0.27, -0.11], [0, 0.17, -0.15], [0, 0.02, -0.15]], { tam: 0.022, taxa: 60, fases: [[0.5, 2.4]] }],
      enchimento: ['agua', [[-0.15, 0.15, -0.44], [-0.15, 0.15, -0.36], [-0.15, 0.2, -0.26], [-0.15, 0.45, -0.245], [-0.15, 0.73, -0.245], [-0.11, 0.7, -0.22], [-0.1, 0.5, -0.22]], { tam: 0.018, taxa: 40, fases: [[2.6, 5.8]] }],
    },
  });

// Trecho de parede (1,6 × 1,4 m): reboco dos dois lados, tijolos com argamassa, conduíte com fios até a tomada e
// cano de água até a torneira. Ciclo: os fios "pulsam" (corrente) e a água corre.
PD('parede_por_dentro', 'Parede por dentro', 'Trecho de parede de tijolo: reboco, tijolos, argamassa, conduíte com fios até a tomada e cano de água até a torneira.',
  'reboco:casca:REBOCO|tomada:casca:TOMADA|tijolo:estrutura:TIJOLOS|argamassa:estrutura:ARGAMASSA|conduite:miolo:CONDUÍTE|fio:miolo:FIOS|caixinha:miolo:CAIXINHA DE LUZ|cano:miolo:CANO DE ÁGUA',
  (P) => {
    const W = 1.6;
    bx(P.argamassa, '#b9b2a4', W - 0.02, 1.38, 0.12, 0, 0.01, 0, 0.005);
    const cores = ['#c0603a', '#b5552f', '#cc6b44'];
    for (let r = 0; r < 7; r++) {
      const off = r % 2 ? 0.2 : 0;
      for (let i = -1; i < 4; i++) {
        const x0 = Math.max(-W / 2 + i * 0.4 + off, -W / 2 + 0.01);
        const x1 = Math.min(-W / 2 + i * 0.4 + off + 0.38, W / 2 - 0.01);
        if (x1 - x0 > 0.05) bx(P.tijolo, cores[(r + i + 3) % 3], x1 - x0, 0.18, 0.14, (x0 + x1) / 2, 0.01 + r * 0.2, 0, 0.01);
      }
    }
    for (const z of [0.0825, -0.0825]) bx(P.reboco, '#efe2c6', W, 1.4, 0.025, 0, 0, z, 0.005);
    bx(P.tomada, '#ffffff', 0.12, 0.12, 0.012, 0.4, 0.29, 0.1, 0.004);
    for (const dx of [-0.02, 0.02]) M(P.tomada, new THREE.CylinderGeometry(0.009, 0.009, 0.01, 8), '#37474f', [0.4 + dx, 0.35, 0.107], [Math.PI / 2, 0, 0]);
    bx(P.caixinha, '#ff9800', 0.1, 0.1, 0.05, 0.4, 0.3, 0.06, 0.005);
    tubo(P.conduite, null, [[0.4, 1.4, 0.075], [0.4, 0.9, 0.075], [0.4, 0.4, 0.075]], 0.02, vidro('#ff9800', 0.4));
    const fios = ['#e53935', '#1e88e5', '#43a047'].map((c, i) => tubo(P.fio, null, [[0.394 + i * 0.006, 1.42, 0.075], [0.394 + i * 0.006, 0.9, 0.075], [0.394 + i * 0.006, 0.4, 0.075], [0.394 + i * 0.006, 0.36, 0.09]], 0.004, luz(c, 0.2)));
    const cano = [[-0.8, 1.0, 0.07], [-0.35, 1.0, 0.07], [-0.3, 0.95, 0.07], [-0.3, 0.55, 0.07], [-0.3, 0.5, 0.11]];
    tubo(P.cano, '#a1673a', cano, 0.022);
    cyl(P.cano, '#cfd8dc', 0.018, 0.018, 0.05, -0.3, 0.46, 0.12, 10);
    return (tc) => { const k = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin((tc / 2) * TAU)); for (const f of fios) f.material.emissiveIntensity = k; };
  },
  {
    periodo: 4, roteiro: 'reboco>tijolo>argamassa>conduite>fio>cano',
    fluxos: {
      corrente: ['eletricidade', [[0.4, 1.42, 0.075], [0.4, 0.9, 0.075], [0.4, 0.4, 0.075], [0.4, 0.36, 0.09]], { tam: 0.012, taxa: 30 }],
      agua: ['agua', [[-0.8, 1.0, 0.07], [-0.35, 1.0, 0.07], [-0.3, 0.95, 0.07], [-0.3, 0.55, 0.07], [-0.3, 0.5, 0.11], [-0.3, 0.3, 0.13]], { tam: 0.014, taxa: 40, fases: [[0.5, 3.5]] }],
    },
  });

// Tijolo baiano ampliado (0,9 m): por dentro, 8 furos cheios de ar parado (isolante) e paredes finas de argila.
// Ciclo: o sol esquenta a face e o calor atravessa devagar pela argila.
PD('tijolo_por_dentro', 'Tijolo baiano por dentro (ampliado)', 'Tijolo de 8 furos gigante: face, paredes de argila queimada e furos cheios de ar parado, que segura o calor do sol.',
  'face:casca:FACE|paredes:estrutura:PAREDES DE ARGILA|ar:miolo:FUROS COM AR|calor:miolo:CALOR DO SOL',
  (P) => {
    const W = 0.9; const H = 0.6; const D = 0.42;
    const sh = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(W / 2, H), new THREE.Vector2(-W / 2, H)]);
    const ar = [];
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 4; i++) {
        const x = -0.33 + i * 0.22; const y = 0.18 + r * 0.24;
        sh.holes.push(new THREE.Path([new THREE.Vector2(x - 0.08, y - 0.1), new THREE.Vector2(x + 0.08, y - 0.1), new THREE.Vector2(x + 0.08, y + 0.1), new THREE.Vector2(x - 0.08, y + 0.1)]));
        ar.push(M(P.ar, new THREE.BoxGeometry(0.15, 0.19, D - 0.05), vidro('#e3f2fd', 0.35), [x, y, 0]));
      }
    }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: D - 0.02, bevelEnabled: false });
    geo.translate(0, 0, -(D - 0.02) / 2);
    M(P.paredes, geo, '#c8683f');
    for (const s of [1, -1]) bx(P.face, '#d27448', W, H, 0.012, 0, 0, s * (D / 2 - 0.006), 0.003);
    const raios = piv(P.calor, 0, 0, 0);
    for (const x of [-0.25, 0, 0.25]) M(raios, new THREE.ConeGeometry(0.035, 0.1, 8), luz('#ff7043', 0.6), [x, 0.3, D / 2 + 0.12], [-Math.PI / 2, 0, 0]);
    return (tc) => {
      const c = tc % 4;
      raios.position.z = 0.1 - 0.08 * sm(c / 2);
      for (const [i, a] of ar.entries()) a.scale.y = 1 + 0.03 * Math.sin(tc * 3 + i);
    };
  },
  {
    periodo: 4, roteiro: 'face>paredes>ar>calor',
    fluxos: { calor: ['fagulha', [[0, 0.3, 0.33], [0, 0.3, 0.21], [0, 0.3, 0], [0, 0.3, -0.21], [0, 0.3, -0.3]], { tam: 0.014, taxa: 12 }] },
  });

// Grão de areia ampliado: por fora arranhado; por dentro um cristal de quartzo (rede de silício e oxigênio).
PD('grao_areia', 'Grão de areia por dentro (ampliado)', 'Grão de areia gigante: por fora a superfície arranhada; por dentro um cristal de quartzo, com átomos de silício e oxigênio presos numa rede que vibra.',
  'superficie:casca:SUPERFÍCIE|cristal:estrutura:CRISTAL DE QUARTZO|silicio:miolo:SILÍCIO|oxigenio:miolo:OXIGÊNIO|ligacoes:miolo:LIGAÇÕES',
  (P) => {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const sorte = rng(7);
    const fator = new Map();
    const pa = geo.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const k = `${pa.getX(i).toFixed(3)},${pa.getY(i).toFixed(3)},${pa.getZ(i).toFixed(3)}`;
      if (!fator.has(k)) fator.set(k, 0.88 + 0.24 * sorte());
      const f = fator.get(k);
      pa.setXYZ(i, pa.getX(i) * f, pa.getY(i) * f, pa.getZ(i) * f);
    }
    geo.computeVertexNormals();
    const grao = M(P.superficie, geo, matDouble('#dcc28c'), [0, 0, 0], [0.3, 0.5, 0], [0.48, 0.36, 0.42]);
    const cy = -new THREE.Box3().setFromObject(grao).min.y; // apoia no chão
    grao.position.y = cy;
    M(P.cristal, new THREE.CylinderGeometry(0.32, 0.32, 0.5, 6), vidro('#fff3e0', 0.3), [0, cy, 0]);
    const redes = ['silicio', 'oxigenio', 'ligacoes'].map((n) => piv(P[n], 0, cy, 0));
    const [rs, ro, rl] = redes;
    const atomos = [];
    const e = 0.16;
    const si = [];
    for (const x of [-e, e]) for (const y of [-e, e]) for (const z of [-e, e]) si.push([x, y, z]);
    for (const p of si) atomos.push([M(rs, new THREE.SphereGeometry(0.06, 10, 8), '#ffca28', p), p]);
    for (let i = 0; i < si.length; i++) {
      for (let j = i + 1; j < si.length; j++) {
        const [a, b] = [si[i], si[j]];
        if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 2 * e + 0.001) continue;
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        atomos.push([M(ro, new THREE.SphereGeometry(0.045, 8, 6), '#e53935', m), m]);
        viga(rl, '#b0bec5', a, b, 0.018);
      }
    }
    return (tc) => {
      for (const r of redes) r.rotation.y = tc * 0.4;
      for (const [i, [m, p]] of atomos.entries()) m.position.set(p[0] + 0.01 * Math.sin(tc * 9 + i), p[1] + 0.01 * Math.cos(tc * 8 + i * 2), p[2]);
    };
  },
  { periodo: 4, roteiro: 'superficie>cristal>silicio>oxigenio>ligacoes', foco: 'cristal' });

// Molécula de água num suporte (modelo de 0,9 m): oxigênio, dois hidrogênios a 104,5°, ligações e elétrons.
PD('molecula_agua', 'Molécula de água (modelo)', 'Modelo de molécula de água (H₂O) num suporte: oxigênio, dois hidrogênios, ligações, nuvem e elétrons girando; ela vibra.',
  'nuvem:casca:NUVEM DE ELÉTRONS|suporte:estrutura:SUPORTE|ligacao:estrutura:LIGAÇÕES|oxigenio:miolo:OXIGÊNIO|hidrogenio:miolo:HIDROGÊNIO|eletrons:miolo:ELÉTRONS',
  (P) => {
    const Y = 0.62;
    cyl(P.suporte, '#455a64', 0.16, 0.18, 0.03, 0, 0, 0, 20);
    cyl(P.suporte, '#78909c', 0.012, 0.012, Y - 0.2, 0, 0.03, 0, 8);
    M(P.oxigenio, new THREE.SphereGeometry(0.2, 18, 14), '#e53935', [0, Y, 0]);
    const ang = (104.5 / 2) * (Math.PI / 180);
    const bracos = [];
    for (const s of [-1, 1]) {
      const h = piv(P.hidrogenio, 0, Y, 0); const l = piv(P.ligacao, 0, Y, 0);
      M(h, new THREE.SphereGeometry(0.12, 14, 10), '#f5f5f5', [0, -0.32, 0]);
      cyl(l, '#b0bec5', 0.03, 0.03, 0.22, 0, -0.32, 0, 8);
      bracos.push([h, l, s]);
    }
    M(P.nuvem, new THREE.SphereGeometry(1, 20, 14), vidro('#64b5f6', 0.2), [0, Y - 0.08, 0], [0, 0, 0], [0.5, 0.42, 0.3]);
    const orb = [];
    for (let i = 0; i < 4; i++) {
      const o = piv(P.eletrons, 0, Y, 0);
      o.rotation.set(i * 0.8, i * 1.3, 0);
      const g = piv(o, 0, 0, 0);
      M(g, new THREE.SphereGeometry(0.025, 8, 6), luz('#29b6f6', 0.8), [0.28, 0, 0]);
      orb.push(g);
    }
    return (tc) => {
      const a = ang + 0.1 * Math.sin(tc * 5);
      for (const [h, l, s] of bracos) h.rotation.z = l.rotation.z = s * a;
      for (const [i, g] of orb.entries()) g.rotation.y = tc * (2 + i * 0.3);
    };
  },
  { periodo: 2, roteiro: 'oxigenio>hidrogenio>ligacao>eletrons>nuvem' });

// Caixa d'água de 1000 L na laje: a água da rua entra pela boia, sai pelo fundo para a casa e sobra pelo ladrão.
// Ciclo de 8 s: a casa gasta (nível desce), a boia desce e abre a entrada, a caixa enche de novo.
PD('caixa_dagua_por_dentro', 'Caixa d\'água por dentro', 'Caixa d\'água de 1000 litros por dentro: entrada da rua com boia, saída para a casa, ladrão; o nível desce quando a casa gasta e a boia abre para encher.',
  'tampa:casca:TAMPA|tanque:casca:CAIXA|base:estrutura:BASE|agua:miolo:ÁGUA|boia:miolo:BOIA|entrada:miolo:ENTRADA DA RUA|saida:miolo:SAÍDA PARA A CASA|ladrao:miolo:LADRÃO',
  (P) => {
    bx(P.base, '#9e9e9e', 1.6, 0.1, 1.6, 0, 0, 0, 0.01);
    tuboAberto(P.tanque, '#1e88e5', 0.72, 0.62, 0.8, [0, 0.5, 0], 24);
    M(P.tanque, new THREE.CircleGeometry(0.62, 24), matDouble('#1e88e5'), [0, 0.105, 0], [-Math.PI / 2, 0, 0]);
    cyl(P.tampa, '#1565c0', 0.76, 0.74, 0.05, 0, 0.9, 0, 24);
    cyl(P.tampa, '#1565c0', 0.25, 0.76, 0.1, 0, 0.95, 0, 24);
    const nivel = piv(P.agua, 0, 0.11, 0);
    M(nivel, new THREE.CylinderGeometry(0.7, 0.62, 0.7, 24), vidro('#29b6f6', 0.55), [0, 0.35, 0]);
    tubo(P.entrada, '#a1673a', [[-1.0, 0.12, 0.2], [-0.85, 0.12, 0.2], [-0.85, 0.82, 0.2], [-0.6, 0.82, 0.2]], 0.025);
    bx(P.entrada, '#cfd8dc', 0.08, 0.06, 0.06, -0.56, 0.79, 0.2, 0.01);
    const braco = piv(P.boia, -0.54, 0.78, 0.2);
    bx(braco, '#455a64', 0.28, 0.012, 0.012, 0.14, -0.006, 0, 0.004);
    ball(braco, '#fafafa', 0.07, 0.3, 0, 0, [1, 0.8, 1], 1);
    tubo(P.saida, '#a1673a', [[0.3, 0.16, -0.2], [0.75, 0.16, -0.2], [0.95, 0.14, -0.2], [0.95, 0.0, -0.2]], 0.025);
    tubo(P.ladrao, '#bdbdbd', [[0.2, 0.84, 0.5], [0.3, 0.84, 0.8], [0.35, 0.6, 0.85], [0.35, 0.02, 0.85]], 0.02);
    return (tc) => {
      const c = tc % 8;
      const k = c < 1 ? 1 : c < 4 ? 1 - 0.4 * sm((c - 1) / 3) : 0.6 + 0.4 * sm((c - 4) / 3.6);
      nivel.scale.y = k;
      const topo = 0.11 + 0.7 * k - 0.03;
      braco.rotation.z = Math.asin(Math.max(-1, Math.min(1, (topo - 0.78) / 0.3)));
    };
  },
  {
    periodo: 8, roteiro: 'tanque>entrada>boia>agua>saida>ladrao',
    fluxos: {
      entrada: ['agua', [[-1.0, 0.12, 0.2], [-0.85, 0.12, 0.2], [-0.85, 0.82, 0.2], [-0.6, 0.82, 0.2], [-0.5, 0.7, 0.2], [-0.45, 0.4, 0.2]], { tam: 0.022, taxa: 50, fases: [[4, 7.8]] }],
      saida: ['agua', [[0, 0.2, -0.2], [0.3, 0.16, -0.2], [0.75, 0.16, -0.2], [0.95, 0.14, -0.2], [0.95, 0.0, -0.2]], { tam: 0.022, taxa: 50, fases: [[1, 4]] }],
    },
  });

// Chuveiro elétrico (modelo de 1 m com o trecho de parede): a água empurra o diafragma, ele fecha os contatos e a
// resistência esquenta. Ciclo de 6 s: abre → acende → fecha.
PD('chuveiro_eletrico', 'Chuveiro elétrico por dentro', 'Chuveiro elétrico por dentro (modelo com a parede): a água empurra o diafragma, que fecha os contatos; a resistência fica vermelha e esquenta a água.',
  'carcaca:casca:CARCAÇA|crivo:casca:ESPALHADOR|cano:estrutura:CANO|resistencia:miolo:RESISTÊNCIA|diafragma:miolo:DIAFRAGMA|contato:miolo:CONTATOS|fio:miolo:FIOS',
  (P, p, g) => {
    M(g, rbox(0.7, 1.05, 0.04, 0.005), luz('#b3e5fc', 0.3), [0, 0.525, -0.32]); // parede fora das partes: fica inteira (fundo)
    tubo(P.cano, '#cfd8dc', [[0, 0.88, -0.3], [0, 0.88, -0.1], [0, 0.84, 0], [0, 0.73, 0]], 0.02);
    tuboAberto(P.carcaca, '#fafafa', 0.16, 0.16, 0.18, [0, 0.63, 0]);
    cyl(P.carcaca, '#fafafa', 0.16, 0.16, 0.012, 0, 0.72, 0, 20);
    cyl(P.crivo, '#e0e0e0', 0.2, 0.17, 0.06, 0, 0.48, 0, 20);
    const res = tubo(P.resistencia, null, helice(0.07, 0.56, 0.66, 4), 0.008, luz('#ff7043', 0));
    const dia = piv(P.diafragma, 0, 0.68, 0);
    cyl(dia, '#37474f', 0.1, 0.1, 0.012, 0, 0, 0, 18);
    for (const s of [-1, 1]) bx(dia, '#ffb74d', 0.02, 0.012, 0.02, s * 0.05, 0.012, 0, 0.003);
    for (const s of [-1, 1]) bx(P.contato, '#ffb74d', 0.02, 0.012, 0.02, s * 0.05, 0.705, 0, 0.003);
    for (const [s, c] of [[-1, '#e53935'], [1, '#212121']]) tubo(P.fio, c, [[s * 0.04, 0.98, -0.3], [s * 0.05, 0.9, -0.15], [s * 0.05, 0.75, 0], [s * 0.05, 0.712, 0]], 0.007);
    return (tc) => {
      const c = tc % 6;
      dia.position.y = 0.68 + 0.013 * fase(c, 0.4, 0.7, 4.9, 5.2);
      res.material.emissiveIntensity = 2.2 * fase(c, 0.8, 1.3, 4.8, 5.2);
    };
  },
  {
    periodo: 6, roteiro: 'carcaca>diafragma>contato>resistencia>fio>crivo', foco: 'carcaca|crivo|cano',
    fluxos: {
      agua: ['agua', [[0, 0.88, -0.3], [0, 0.88, -0.1], [0, 0.84, 0], [0, 0.7, 0], [0.05, 0.62, 0.03], [0, 0.52, 0], [0, 0.3, 0.02], [0, 0.04, 0.04]], { tam: 0.016, taxa: 70, fases: [[0.3, 5.1]], disp: 0.05 }],
      corrente: ['eletricidade', [[-0.04, 0.98, -0.3], [-0.05, 0.9, -0.15], [-0.05, 0.75, 0], [-0.05, 0.712, 0], [0.05, 0.712, 0], [0.05, 0.9, -0.15], [0.04, 0.98, -0.3]], { tam: 0.01, taxa: 26, fases: [[0.9, 4.9]] }],
    },
  });

// Quadro de luz na parede: o fio da rua chega no disjuntor geral, passa pelo barramento e se divide nos circuitos.
// Ciclo de 8 s: um curto faz o disjuntor 3 desarmar (a corrente daquele circuito para) e depois ele é religado.
PD('quadro_de_luz', 'Quadro de luz (disjuntores) por dentro', 'Quadro de distribuição por dentro: disjuntor geral, barramento, disjuntores de cada circuito, fios e fio terra; um disjuntor desarma no curto e é religado.',
  'porta:casca:PORTA|caixa:casca:CAIXA|geral:miolo:DISJUNTOR GERAL|barramento:miolo:BARRAMENTO|disjuntores:miolo:DISJUNTORES|fios:miolo:FIOS|terra:miolo:FIO TERRA',
  (P, p, g) => {
    M(g, rbox(1.0, 1.9, 0.06, 0.005), luz('#eceff1', 0.3), [0, 0.95, -0.1]);
    oca(P.caixa, '#cfd8dc', 0.6, 0.6, 0.12, 0, 1.0, -0.01, 0.015, 'f');
    bx(P.porta, '#e0e0e0', 0.62, 0.62, 0.015, 0, 0.99, 0.058, 0.006);
    bx(P.porta, '#90a4ae', 0.03, 0.08, 0.02, 0.26, 1.26, 0.07, 0.005);
    bx(P.geral, '#263238', 0.1, 0.12, 0.06, -0.18, 1.4, 0.0, 0.008);
    bx(P.geral, '#d32f2f', 0.03, 0.04, 0.03, -0.18, 1.44, 0.035, 0.004);
    bx(P.barramento, '#ffb74d', 0.45, 0.025, 0.02, 0.04, 1.32, 0.01, 0.004);
    let alav3 = null;
    for (let i = 0; i < 6; i++) {
      const x = -0.19 + i * 0.075;
      bx(P.disjuntores, '#37474f', 0.06, 0.12, 0.06, x, 1.12, 0.0, 0.006);
      const a = piv(P.disjuntores, x, 1.18, 0.035);
      bx(a, '#fafafa', 0.025, 0.04, 0.02, 0, 0, 0, 0.004);
      if (i === 3) alav3 = a;
    }
    const faisca = M(P.disjuntores, new THREE.SphereGeometry(0.03, 8, 6), luz('#ffeb3b', 0), [0.035, 1.1, 0.05]);
    tubo(P.fios, '#e53935', [[-0.2, 1.95, -0.02], [-0.2, 1.6, -0.02], [-0.18, 1.52, 0.0]], 0.01);
    tubo(P.fios, '#e53935', [[-0.18, 1.4, 0.03], [-0.18, 1.35, 0.02], [-0.16, 1.33, 0.02]], 0.007);
    for (let i = 0; i < 6; i++) tubo(P.fios, ['#e53935', '#1e88e5', '#fdd835'][i % 3], [[-0.19 + i * 0.075, 1.12, 0.0], [-0.19 + i * 0.075, 1.04, 0.0], [-0.19 + i * 0.075, 0.95, -0.02], [-0.19 + i * 0.075, 0.6, -0.04]], 0.005);
    bx(P.terra, '#43a047', 0.4, 0.02, 0.02, 0, 1.04, 0.0, 0.004);
    tubo(P.terra, '#43a047', [[0.22, 1.95, -0.02], [0.22, 1.5, -0.02], [0.22, 1.06, 0.0]], 0.006);
    return (tc) => {
      const c = tc % 8;
      alav3.rotation.x = -1.6 * fase(c, 2, 2.15, 5.8, 6.1);
      const f = fase(c, 1.9, 2.0, 2.05, 2.4);
      faisca.material.emissiveIntensity = 4 * f;
      faisca.scale.setScalar(Math.max(0.01, f));
    };
  },
  {
    periodo: 8, roteiro: 'porta>geral>barramento>disjuntores>fios>terra', foco: 'caixa|porta',
    fluxos: {
      entrada: ['eletricidade', [[-0.2, 1.95, -0.02], [-0.2, 1.6, -0.02], [-0.18, 1.45, 0.03], [-0.18, 1.35, 0.03], [0.25, 1.34, 0.03]], { tam: 0.012, taxa: 30 }],
      circuito1: ['eletricidade', [[-0.19, 1.32, 0.03], [-0.19, 1.12, 0.03], [-0.19, 0.95, -0.02], [-0.19, 0.6, -0.04]], { tam: 0.01, taxa: 18 }],
      circuito3: ['eletricidade', [[0.035, 1.32, 0.03], [0.035, 1.12, 0.03], [0.035, 0.95, -0.02], [0.035, 0.6, -0.04]], { tam: 0.01, taxa: 18, fases: [[0, 2], [6.1, 8]] }],
    },
  });

// Geladeira: o compressor aperta o gás, ele esquenta e perde calor na serpentina de trás (condensador), passa pelo
// tubo capilar, se expande no congelador (evaporador) e rouba o calor de dentro.
PD('geladeira_por_dentro', 'Geladeira por dentro', 'Geladeira por dentro: compressor, condensador atrás (gás quente), tubo capilar, evaporador no congelador (gás gelado), isolamento e alimentos.',
  'gabinete:casca:GABINETE|porta:casca:PORTAS|isolamento:estrutura:ISOLAMENTO|compressor:miolo:COMPRESSOR|condensador:miolo:CONDENSADOR|capilar:miolo:TUBO CAPILAR|evaporador:miolo:EVAPORADOR|alimentos:miolo:ALIMENTOS',
  (P) => {
    const W = 0.7; const H = 1.75; const D = 0.65;
    oca(P.gabinete, '#eceff1', W, H, D, 0, 0, 0, 0.02, 'f');
    bx(P.porta, '#f5f5f5', W, 0.48, 0.04, 0, 1.27, D / 2 + 0.02, 0.01);
    bx(P.porta, '#f5f5f5', W, 1.18, 0.04, 0, 0.06, D / 2 + 0.02, 0.01);
    for (const y of [1.35, 0.9]) bx(P.porta, '#90a4ae', 0.03, 0.2, 0.03, 0.29, y, D / 2 + 0.05, 0.006);
    oca(P.isolamento, '#ffe082', W - 0.06, H - 0.1, D - 0.06, 0, 0.04, -0.01, 0.025, 'f');
    bx(P.isolamento, '#ffe082', W - 0.06, 0.04, D - 0.06, 0, 1.2, -0.01, 0.005);
    for (const y of [0.45, 0.8]) M(P.isolamento, new THREE.BoxGeometry(W - 0.12, 0.01, D - 0.12), vidro('#e1f5fe', 0.45), [0, y, 0]);
    ball(P.alimentos, '#e53935', 0.05, -0.15, 0.51, 0.05, [1, 1, 1], 1);
    cyl(P.alimentos, '#43a047', 0.035, 0.035, 0.22, 0.12, 0.46, 0.0, 10);
    bx(P.alimentos, '#fafafa', 0.08, 0.18, 0.08, -0.05, 0.81, -0.05, 0.01);
    bx(P.alimentos, '#ffcc80', 0.18, 0.06, 0.12, 0.1, 0.81, 0.05, 0.01);
    const comp = piv(P.compressor, 0.15, 0.04, -0.44);
    cyl(comp, '#212121', 0.1, 0.11, 0.16, 0, 0, 0, 14);
    ball(comp, '#212121', 0.1, 0, 0.16, 0, [1, 0.6, 1], 1);
    const cond = serpentina(0.28, -0.28, 1.6, 0.3, 8, -0.36); // de cima para baixo, termina em (-0,28; 0,3)
    tubo(P.condensador, '#424242', cond, 0.008);
    tubo(P.condensador, '#424242', [[0.15, 0.2, -0.44], [0.3, 0.3, -0.42], [0.31, 1.6, -0.39], [0.28, 1.6, -0.36]], 0.008);
    tubo(P.evaporador, '#90a4ae', [[0.24, 1.62, -0.26], [0.27, 1.5, -0.3], [0.27, 0.4, -0.42], [0.15, 0.2, -0.44]], 0.008);
    const evap = serpentina(-0.24, 0.24, 1.3, 1.62, 4, -0.26);
    const ev = tubo(P.evaporador, null, evap, 0.009, luz('#81d4fa', 0.3));
    const cap = [[-0.28, 0.3, -0.36], [-0.31, 0.27, -0.33], [-0.31, 1.28, -0.3], [-0.24, 1.3, -0.26]];
    tubo(P.capilar, '#ff8f00', cap, 0.005);
    return (tc) => {
      comp.position.x = 0.15 + 0.004 * Math.sin(tc * 50);
      ev.material.emissiveIntensity = 0.3 + 0.25 * Math.sin(tc * 2);
    };
  },
  {
    periodo: 4, roteiro: 'compressor>condensador>capilar>evaporador>isolamento',
    fluxos: {
      quente: ['fagulha', [[0.15, 0.2, -0.44], [0.3, 0.3, -0.42], [0.31, 1.6, -0.39], ...serpentina(0.28, -0.28, 1.6, 0.3, 8, -0.36)], { tam: 0.012, taxa: 40 }],
      frio: ['oxigenio', [[-0.28, 0.3, -0.36], [-0.31, 0.27, -0.33], [-0.31, 1.28, -0.3], ...serpentina(-0.24, 0.24, 1.3, 1.62, 4, -0.26), [0.27, 1.5, -0.3], [0.27, 0.4, -0.42], [0.15, 0.2, -0.44]], { tam: 0.012, taxa: 40 }],
    },
  });

// Ar-condicionado split (unidade de dentro na parede): o ventilador puxa o ar quente pelo filtro, ele passa pela
// serpentina gelada e sai frio pela aleta; a umidade vira água e sai pelo dreno.
PD('ar_condicionado_por_dentro', 'Ar-condicionado split por dentro', 'Unidade interna do split por dentro: filtro, serpentina gelada, ventilador que gira, aleta que balança e dreno da água.',
  'carcaca:casca:CARCAÇA|filtro:estrutura:FILTRO|serpentina:miolo:SERPENTINA GELADA|ventilador:miolo:VENTILADOR|aleta:miolo:ALETA|dreno:miolo:DRENO',
  (P, p, g) => {
    M(g, rbox(1.2, 2.2, 0.06, 0.005), luz('#fff8e1', 0.3), [0, 1.1, -0.2]);
    oca(P.carcaca, '#fafafa', 0.9, 0.3, 0.22, 0, 1.7, -0.06, 0.015);
    bx(P.filtro, '#b0bec5', 0.84, 0.01, 0.18, 0, 1.96, -0.06, 0.003);
    for (let x = -0.4; x <= 0.401; x += 0.05) bx(P.serpentina, '#90a4ae', 0.005, 0.16, 0.08, x, 1.79, -0.11, 0.002);
    for (const y of [1.82, 1.9]) M(P.serpentina, new THREE.CylinderGeometry(0.008, 0.008, 0.84, 8), luz('#4fc3f7', 0.35), [0, y, -0.11], [0, 0, Math.PI / 2]);
    const ven = piv(P.ventilador, 0, 1.77, 0.0);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; M(ven, new THREE.BoxGeometry(0.8, 0.028, 0.005), '#78909c', [0, Math.sin(a) * 0.045, Math.cos(a) * 0.045], [a, 0, 0]); }
    const al = piv(P.aleta, 0, 1.72, 0.05);
    bx(al, '#eeeeee', 0.8, 0.005, 0.07, 0, 0, 0.035, 0.002);
    tubo(P.dreno, '#eeeeee', [[0.38, 1.71, -0.12], [0.42, 1.65, -0.15], [0.45, 1.0, -0.15], [0.45, 0.1, -0.15]], 0.012);
    return (tc) => { ven.rotation.x = tc * 12; al.rotation.x = 0.5 + 0.35 * Math.sin(tc * 0.8); };
  },
  {
    periodo: 4, roteiro: 'filtro>serpentina>ventilador>aleta>dreno', foco: 'carcaca|aleta',
    fluxos: {
      ar_quente: ['ar', [[0, 2.2, 0.15], [0, 2.02, -0.04], [0, 1.9, -0.06], [0, 1.8, -0.03]], { tam: 0.04, taxa: 18 }],
      ar_frio: ['oxigenio', [[0, 1.76, 0.02], [0, 1.71, 0.08], [0, 1.55, 0.3], [0, 1.32, 0.5]], { tam: 0.02, taxa: 30, disp: 0.18 }],
      dreno: ['agua', [[0.38, 1.71, -0.12], [0.42, 1.65, -0.15], [0.45, 1.0, -0.15], [0.45, 0.1, -0.15]], { tam: 0.01, taxa: 8 }],
    },
  });

// Máquina de lavar (abertura em cima): ciclo de 12 s — enche, agita, esvazia pela bomba e centrifuga.
PD('maquina_lavar_por_dentro', 'Máquina de lavar por dentro', 'Máquina de lavar por dentro: enche de água, o agitador mexe as roupas, a bomba esvazia e o cesto centrifuga.',
  'gabinete:casca:GABINETE|tampa:casca:TAMPA|cesto:estrutura:CESTO|agitador:miolo:AGITADOR|roupas:miolo:ROUPAS|agua:miolo:ÁGUA|motor:miolo:MOTOR|bomba:miolo:BOMBA',
  (P) => {
    oca(P.gabinete, '#f5f5f5', 0.6, 0.9, 0.62, 0, 0, 0, 0.02, 't');
    bx(P.gabinete, '#eceff1', 0.6, 0.12, 0.1, 0, 0.9, -0.26, 0.01);
    bx(P.tampa, '#fafafa', 0.58, 0.02, 0.5, 0, 0.9, 0.05, 0.006);
    tuboAberto(P.cesto, '#90a4ae', 0.27, 0.25, 0.65, [0, 0.47, 0]);
    const cesto = piv(P.cesto, 0, 0, 0);
    tuboAberto(cesto, '#cfd8dc', 0.24, 0.22, 0.6, [0, 0.48, 0]);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; M(cesto, new THREE.BoxGeometry(0.02, 0.55, 0.01), '#b0bec5', [Math.cos(a) * 0.235, 0.48, Math.sin(a) * 0.235], [0, -a, 0]); }
    cyl(cesto, '#cfd8dc', 0.22, 0.22, 0.01, 0, 0.18, 0, 20);
    const agit = piv(P.agitador, 0, 0.18, 0);
    M(agit, new THREE.CylinderGeometry(0.04, 0.09, 0.45, 12), '#eceff1', [0, 0.225, 0]);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; M(agit, new THREE.BoxGeometry(0.16, 0.25, 0.015), '#e0e0e0', [Math.cos(a) * 0.07, 0.12, Math.sin(a) * 0.07], [0, -a, 0]); }
    const roupas = piv(P.roupas, 0, 0, 0);
    const pecas = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ab47bc'].map((c, i) => ball(roupas, c, 0.07, Math.cos(i * 1.26) * 0.15, 0.3 + (i % 3) * 0.1, Math.sin(i * 1.26) * 0.15, [1.2, 0.6, 1], 1));
    const nivel = piv(P.agua, 0, 0.19, 0);
    M(nivel, new THREE.CylinderGeometry(0.235, 0.215, 0.55, 20), vidro('#4fc3f7', 0.45), [0, 0.275, 0]);
    cyl(P.motor, '#455a64', 0.07, 0.07, 0.12, 0.12, 0.03, 0.05, 14);
    const polia = piv(P.motor, 0, 0.12, 0);
    cyl(polia, '#78909c', 0.1, 0.1, 0.02, 0, 0, 0, 16);
    bx(P.bomba, '#607d8b', 0.1, 0.08, 0.08, -0.18, 0.03, 0.15, 0.01);
    tubo(P.bomba, '#9e9e9e', [[-0.18, 0.1, 0.15], [-0.25, 0.12, -0.1], [-0.25, 0.7, -0.32], [-0.25, 0.75, -0.45]], 0.018);
    return (tc) => {
      const c = tc % 12;
      nivel.scale.y = Math.max(0.01, c < 3 ? sm(c / 3) : c < 7 ? 1 : c < 9 ? 1 - sm((c - 7) / 2) : 0);
      const agitar = fase(c, 3, 3.3, 6.7, 7) * 0.9 * Math.sin((c - 3) * 7);
      agit.rotation.y = agitar;
      const giro = c >= 9 ? (c - 9) ** 2 * 6 : 0;
      cesto.rotation.y = giro;
      roupas.rotation.y = agitar * 0.6 + giro;
      const fora = c >= 9 ? 1 + 0.4 * sm((c - 9) / 1.5) : 1;
      for (const [i, p] of pecas.entries()) { p.position.x = Math.cos(i * 1.26) * 0.15 * fora; p.position.z = Math.sin(i * 1.26) * 0.15 * fora; }
      polia.rotation.y = c >= 3 ? tc * 15 : 0;
    };
  },
  {
    periodo: 12, roteiro: 'cesto>agitador>agua>motor>bomba',
    fluxos: {
      entrada: ['agua', [[0.2, 0.98, -0.28], [0.2, 0.86, -0.2], [0.15, 0.75, -0.1], [0.1, 0.35, -0.05]], { tam: 0.016, taxa: 50, fases: [[0, 3]] }],
      saida: ['agua', [[0, 0.2, 0], [-0.1, 0.12, 0.1], [-0.18, 0.08, 0.15], [-0.25, 0.12, -0.1], [-0.25, 0.7, -0.32], [-0.25, 0.75, -0.45], [-0.25, 0.5, -0.6]], { tam: 0.016, taxa: 50, fases: [[7, 11]] }],
    },
  });

// Botijão e fogão: o gás líquido ferve dentro do botijão, sai como gás pelo regulador e pela mangueira, corre no cano
// do fogão e queima no queimador (chama azul).
PD('botijao_fogao', 'Botijão e fogão por dentro', 'Botijão de gás e fogão por dentro: gás líquido no botijão, regulador, mangueira, cano dentro do fogão, queimador e a chama azul.',
  'botijao:casca:BOTIJÃO|liquido:miolo:GÁS LÍQUIDO|regulador:miolo:REGULADOR|mangueira:miolo:MANGUEIRA|fogao:casca:FOGÃO|cano:miolo:CANO DE GÁS|queimador:miolo:QUEIMADOR|chama:miolo:CHAMA',
  (P) => {
    const bxo = -0.55;
    cyl(P.botijao, '#546e7a', 0.17, 0.17, 0.08, bxo, 0, 0, 20);
    tuboAberto(P.botijao, '#78909c', 0.18, 0.18, 0.4, [bxo, 0.28, 0]);
    M(P.botijao, new THREE.SphereGeometry(0.18, 18, 8, 0, TAU, 0, Math.PI / 2), matDouble('#78909c'), [bxo, 0.48, 0], [0, 0, 0], [1, 0.55, 1]);
    M(P.botijao, new THREE.TorusGeometry(0.1, 0.015, 6, 16), '#546e7a', [bxo, 0.62, 0], [Math.PI / 2, 0, 0]);
    M(P.liquido, new THREE.CylinderGeometry(0.17, 0.17, 0.22, 18), vidro('#ffcc80', 0.6), [bxo, 0.2, 0]);
    const bolhas = [0, 1, 2, 3].map((i) => M(P.liquido, new THREE.SphereGeometry(0.018, 8, 6), vidro('#fff3e0', 0.8), [bxo - 0.08 + i * 0.05, 0.12, (i % 2 ? 1 : -1) * 0.05]));
    bx(P.regulador, '#bdbdbd', 0.08, 0.05, 0.06, bxo, 0.58, 0, 0.01);
    cyl(P.regulador, '#e53935', 0.03, 0.03, 0.02, bxo, 0.63, 0, 12);
    tubo(P.mangueira, '#fdd835', [[bxo + 0.05, 0.6, 0], [-0.4, 0.55, 0], [-0.35, 0.2, -0.05], [-0.2, 0.15, -0.2], [-0.08, 0.15, -0.25]], 0.012);
    oca(P.fogao, '#fafafa', 0.5, 0.82, 0.55, 0.15, 0, 0, 0.02, 't');
    bx(P.fogao, '#263238', 0.5, 0.03, 0.55, 0.15, 0.82, 0, 0.005);
    for (const x of [0.03, 0.27]) cyl(P.fogao, '#b0bec5', 0.02, 0.02, 0.03, x, 0.7, 0.28, 10);
    tubo(P.cano, '#ff8f00', [[-0.08, 0.15, -0.25], [0.15, 0.15, -0.22], [0.15, 0.7, -0.15], [0.15, 0.84, 0.0]], 0.01);
    cyl(P.queimador, '#424242', 0.07, 0.07, 0.03, 0.15, 0.85, 0, 16);
    cyl(P.queimador, '#616161', 0.05, 0.06, 0.015, 0.15, 0.88, 0, 16);
    const chamas = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      chamas.push(M(P.chama, new THREE.ConeGeometry(0.012, 0.05, 6), luz('#42a5f5', 1.4), [0.15 + Math.cos(a) * 0.065, 0.92, Math.sin(a) * 0.065]));
    }
    return (tc) => {
      for (const [i, ch] of chamas.entries()) ch.scale.y = 0.85 + 0.3 * Math.abs(Math.sin(tc * 9 + i * 1.7));
      for (const [i, b] of bolhas.entries()) b.position.y = 0.1 + (((tc * 0.12 + i * 0.05) % 0.2));
    };
  },
  {
    periodo: 2, roteiro: 'botijao>liquido>regulador>mangueira>cano>queimador>chama',
    fluxos: { gas: ['gas', [[-0.55, 0.3, 0], [-0.55, 0.58, 0], [-0.5, 0.6, 0], [-0.4, 0.55, 0], [-0.35, 0.2, -0.05], [-0.2, 0.15, -0.2], [-0.08, 0.15, -0.25], [0.15, 0.15, -0.22], [0.15, 0.7, -0.15], [0.15, 0.88, 0.0]], { tam: 0.012, taxa: 30 }] },
  });

// Alicerce (maquete em corte): o peso da casa desce pelos pilares, chega nas sapatas e se espalha no solo.
PD('alicerce', 'Alicerce (fundação) por dentro', 'Fundação em corte: solo, sapatas, pilares, viga baldrame com ferragem e a parede; o peso da casa desce até o chão firme.',
  'solo:casca:SOLO|parede:estrutura:PAREDE|viga:estrutura:VIGA BALDRAME|pilar:estrutura:PILAR|sapata:estrutura:SAPATA|ferragem:miolo:FERRAGEM|carga:miolo:PESO DA CASA',
  (P) => {
    oca(P.solo, '#8d6e63', 1.6, 0.7, 0.8, 0, 0, 0, 0.03, 't');
    bx(P.solo, '#7cb342', 1.6, 0.03, 0.8, 0, 0.68, 0, 0.005);
    for (const x of [-0.5, 0.5]) {
      bx(P.sapata, '#9e9e9e', 0.36, 0.12, 0.36, x, 0.05, 0, 0.01);
      M(P.sapata, new THREE.CylinderGeometry(0.07, 0.25, 0.1, 4), '#9e9e9e', [x, 0.22, 0], [0, Math.PI / 4, 0]);
      bx(P.pilar, '#bdbdbd', 0.1, 1.25, 0.1, x, 0.27, 0, 0.005);
      for (const dx of [-0.03, 0.03]) for (const dz of [-0.03, 0.03]) cyl(P.ferragem, '#6d4c41', 0.006, 0.006, 1.3, x + dx, 0.08, dz, 6);
      for (let y = 0.35; y < 1.5; y += 0.15) M(P.ferragem, new THREE.TorusGeometry(0.042, 0.004, 4, 4), '#6d4c41', [x, y, 0], [Math.PI / 2, 0, Math.PI / 4]);
    }
    bx(P.viga, '#b0b0b0', 1.3, 0.14, 0.12, 0, 0.6, 0, 0.005);
    for (const y of [0.63, 0.71]) for (const z of [-0.035, 0.035]) M(P.ferragem, new THREE.CylinderGeometry(0.006, 0.006, 1.28, 6), '#6d4c41', [0, y, z], [0, 0, Math.PI / 2]);
    bx(P.parede, '#d07a4e', 0.9, 0.78, 0.12, 0, 0.74, 0, 0.005);
    const carga = piv(P.carga, 0, 0, 0);
    for (const x of [-0.5, 0, 0.5]) seta(carga, '#ff5722', x, 1.58, 0.0, 0.26);
    return (tc) => { carga.position.y = -0.06 * sm((tc % 2) / 1.2); };
  },
  {
    periodo: 2, roteiro: 'solo>sapata>pilar>viga>ferragem>carga',
    fluxos: Object.fromEntries([-0.5, 0.5].map((x, i) => [`peso${i + 1}`, ['luz', [[x, 1.55, 0.06], [x, 0.3, 0.06], [x, 0.12, 0.06], [x + 0.2, 0.02, 0.1]], { tam: 0.02, taxa: 20 }]])),
  });

// Telhado em corte: telhas, manta, ripas, caibros e tesouras; a chuva escorre para a calha e desce pelo cano.
PD('telhado_por_dentro', 'Telhado por dentro', 'Telhado em corte sobre duas paredes: telhas, manta, ripas, caibros e tesouras de madeira; a chuva escorre até a calha e desce pelo cano.',
  'telhas:casca:TELHAS|manta:miolo:MANTA|ripas:estrutura:RIPAS|caibros:estrutura:CAIBROS|tesoura:estrutura:TESOURA|calha:miolo:CALHA|parede:estrutura:PAREDE',
  (P) => {
    const A = Math.atan2(0.5, 0.85); const L = Math.hypot(0.5, 0.85);
    for (const z of [-0.7, 0.7]) bx(P.parede, '#e0c9a6', 1.6, 0.6, 0.12, 0, 0, z, 0.005);
    const MAD = '#a1887f';
    for (const x of [-0.7, 0, 0.7]) {
      viga(P.tesoura, MAD, [x, 0.62, -0.85], [x, 0.62, 0.85], 0.05);
      for (const s of [-1, 1]) { viga(P.tesoura, MAD, [x, 0.62, s * 0.85], [x, 1.12, 0], 0.05); viga(P.tesoura, MAD, [x, 0.62, s * 0.32], [x, 1.0, 0], 0.035); }
      viga(P.tesoura, MAD, [x, 0.62, 0], [x, 1.12, 0], 0.045);
    }
    for (const s of [-1, 1]) {
      for (let x = -0.75; x <= 0.76; x += 0.3) viga(P.caibros, '#8d6e63', [x, 0.66, s * 0.85], [x, 1.16, 0], 0.035, 0.03);
      for (let k = 0.12; k < 1; k += 0.2) viga(P.ripas, '#bcaaa4', [-0.8, 1.19 - 0.5 * k, s * 0.85 * k], [0.8, 1.19 - 0.5 * k, s * 0.85 * k], 0.02, 0.025);
      M(P.manta, new THREE.BoxGeometry(1.62, 0.004, L), '#cfd8dc', [0, 0.95, s * 0.425], [s * A, 0, 0]);
      const tel = piv(P.telhas, 0, 0.97, s * 0.43);
      tel.rotation.x = s * A;
      M(tel, new THREE.BoxGeometry(1.66, 0.02, L + 0.04), '#c8553d');
      for (let x = -0.76; x <= 0.77; x += 0.095) M(tel, new THREE.CylinderGeometry(0.03, 0.03, L + 0.04, 6), '#d2694f', [x, 0.012, 0], [Math.PI / 2, 0, 0], [1, 1, 0.6]);
      bx(P.calha, '#b0bec5', 1.7, 0.012, 0.1, 0, 0.62, s * 0.92, 0.003);
      for (const dz of [-0.05, 0.05]) bx(P.calha, '#b0bec5', 1.7, 0.07, 0.008, 0, 0.62, s * 0.92 + dz, 0.002);
    }
    tubo(P.calha, '#b0bec5', [[0.8, 0.63, 0.92], [0.85, 0.56, 0.92], [0.85, 0.02, 0.92]], 0.025);
    const agua = M(P.calha, new THREE.BoxGeometry(1.66, 0.02, 0.08), vidro('#4fc3f7', 0.6), [0, 0.64, 0.92]);
    return (tc) => { agua.scale.y = 0.6 + 0.4 * Math.abs(Math.sin(tc * 1.5)); };
  },
  {
    periodo: 4, roteiro: 'telhas>manta>ripas>caibros>tesoura>calha',
    fluxos: {
      ...Object.fromEntries([-0.5, 0, 0.5].map((x, i) => [`chuva${i + 1}`, ['agua', [[x, 1.22, 0.02], [x, 1.0, 0.43], [x, 0.74, 0.86], [x, 0.66, 0.92]], { tam: 0.014, taxa: 18 }]])),
      calha: ['agua', [[-0.8, 0.65, 0.92], [0.8, 0.65, 0.92], [0.85, 0.56, 0.92], [0.85, 0.02, 0.92]], { tam: 0.016, taxa: 30 }],
    },
  });

// para os outros arquivos de objetos por dentro (v5_pd_*.js)
export { PD, M, oca, viga, helice, serpentina, tuboAberto, seta, tubo, piv, nivelMalha, sm, fase, vidro, luz, TAU };

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
