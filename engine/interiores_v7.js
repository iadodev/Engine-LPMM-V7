// Cômodos da V7 por TABELA (só em "versao": 7), no mesmo formato da V5 (engine/interiores_v5.js):
// [L, P, H, parede, piso, tipoPiso, móveis [asset, [x,z] ou [x,y,z], giro°, params, parede|'teto'|null], extras, opções]
// opções (V7.1, opcional): { azulejo: cor da faixa de azulejo nas paredes, janelas: paredes com janela (padrão esq e dir) }.
// Regra: móveis encostados nas paredes e virados para dentro, nada no ar, frente do meio livre (autoteste tests/v7/comodos71.mjs).
// Mobiliados com móveis da engine e objetos da biblioteca (assets/biblioteca), já cheios de detalhe.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const fila = (asset, xs, z, giro = 0, params = {}) => xs.map((x) => [asset, [x, z], giro, params, null]);
// V7.1: peças repetidas dos extras numa InstancedMesh só (um desenho para todas). pos = base de cada caixa [x, y, z]
function inst(g, cor, [w, h, d], pos, brilho = 0) {
  const geo = new THREE.BoxGeometry(w, h, d); geo.translate(0, h / 2, 0);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: cor, roughness: 0.7, flatShading: true, ...(brilho ? { emissive: cor, emissiveIntensity: brilho } : {}) }), pos.length);
  const M = new THREE.Matrix4();
  pos.forEach((p, i) => m.setMatrixAt(i, p.isMatrix4 ? p : M.makeTranslation(p[0], p[1], p[2])));
  m.instanceMatrix.needsUpdate = true; m.computeBoundingBox(); m.computeBoundingSphere();
  m.castShadow = true; m.receiveShadow = true; m.userData.mantemSombra = true; g.add(m);
  return m;
}
// racks de servidor parados com a mesma forma do asset "servidor" (0,7 × 2 × 0,9 m, 10 gavetas, LEDs acesos), virados para +z;
// registra a pegada de cada um (o detalhamento automático não põe nada neles)
function racks(g, lista, ctx, presa) {
  const M = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const corpo = lista.map(([x, z]) => M(x, 0, z));
  const gavetas = lista.flatMap(([x, z]) => Array.from({ length: 10 }, (_, i) => M(x, 0.15 + i * 0.18, z + 0.46)));
  const led = (k) => lista.flatMap(([x, z]) => Array.from({ length: 10 }, (_, i) => M(x - 0.25 + k * 0.05, 0.215 + i * 0.18, z + 0.475)));
  for (const m of [inst(g, '#263238', [0.7, 2, 0.9], corpo), inst(g, '#37474f', [0.62, 0.15, 0.02], gavetas),
    inst(g, '#76ff03', [0.03, 0.03, 0.01], led(0), 1), inst(g, '#00e5ff', [0.03, 0.03, 0.01], [...led(1), ...led(2)], 1)]) presa?.(m);
  for (const [x, z] of lista) { (ctx.pegadas ||= []).push({ x0: x - 0.35, x1: x + 0.35, z0: z - 0.45, z1: z + 0.48 });
    (ctx.pecas ||= []).push({ nome: 'rack', onde: 'chao', caixa: new THREE.Box3(new THREE.Vector3(x - 0.35, 0, z - 0.45), new THREE.Vector3(x + 0.35, 2, z + 0.48)) }); }
}
// ---------- V7.1 (rodada 9): kit de peças low poly fundidas ----------
// Caixa, cilindro, esfera e cone com a cor de cada peça nos vértices: o kit vira UMA malha por material (fosco, liso
// e uma por cor que brilha), então dezenas de peças pequenas (rolos de tecido, carretéis, armários, LEDs) custam 1–4
// desenhos. Cada kit vai para um lugar (chão, uma parede ou o teto) para a "casa de bonecas" esconder junto com a
// parede. "objeto" mede a pegada do que ele monta no chão (o detalhamento automático não põe nada em cima).
const DEG = Math.PI / 180;
const _V = new THREE.Vector3(); const _Q = new THREE.Quaternion(); const _E = new THREE.Euler(); const _S = new THREE.Vector3(); const _Y = new THREE.Vector3(0, 1, 0);
class Kit {
  constructor() { this.grupos = new Map(); this.pilha = [new THREE.Matrix4()]; this.medida = null; }
  get M() { return this.pilha[this.pilha.length - 1]; }
  // op: rx/ry/rz (graus), esc [sx,sy,sz], brilho (intensidade da cor emissiva), liso (inox, vidro escuro)
  peca(geo, cor, x, y, z, op = {}) {
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    const L = new THREE.Matrix4().compose(_V.set(x, y, z), _Q.setFromEuler(_E.set((op.rx || 0) * DEG, (op.ry || 0) * DEG, (op.rz || 0) * DEG)), _S.set(...(op.esc || [1, 1, 1])));
    geo.applyMatrix4(L.premultiply(this.M));
    const c = new THREE.Color(cor); const n = geo.attributes.position.count; const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    const k = op.brilho ? `b|${cor}|${op.brilho}` : op.liso ? 'l' : 'f';
    if (!this.grupos.has(k)) this.grupos.set(k, { geos: [], cor, brilho: op.brilho || 0, liso: !!op.liso });
    this.grupos.get(k).geos.push(geo);
    if (this.medida) { geo.computeBoundingBox(); this.medida.union(geo.boundingBox); }
    return this;
  }
  // caixa com a base em y (como caixa() da engine)
  cx(cor, w, h, d, x, y, z, op) { return this.peca(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), cor, x, y, z, op); }
  // cilindro em pé com a base em y (op.r2 = raio de cima, op.lados); op.meio: centro em y (para deitar com rx/rz)
  cil(cor, r, h, x, y, z, op = {}) { const g = new THREE.CylinderGeometry(op.r2 ?? r, r, h, op.lados || 10); if (!op.meio) g.translate(0, h / 2, 0); return this.peca(g, cor, x, y, z, op); }
  esf(cor, r, x, y, z, op = {}) { return this.peca(new THREE.SphereGeometry(r, op.lados || 10, op.aneis || 7), cor, x, y, z, op); }
  // monta o que fn faz num referencial deslocado e girado (graus em torno de y)
  em(x, y, z, giro, fn) {
    this.pilha.push(this.M.clone().multiply(new THREE.Matrix4().compose(_V.set(x, y, z), _Q.setFromAxisAngle(_Y, giro * DEG), _S.set(1, 1, 1))));
    fn(this); this.pilha.pop(); return this;
  }
  // objeto de chão: monta e registra a pegada (caixa no plano xz) em ctx.pegadas
  // nome (opcional): peça que identifica o cômodo; vai para ctx.pecas com a caixa (o autoteste confere que existe e está no lugar)
  objeto(ctx, x, z, giro, fn, nome) {
    const b = this.medir(() => this.em(x, 0, z, giro, fn));
    if (ctx && !b.isEmpty()) (ctx.pegadas ||= []).push({ x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z });
    if (nome && ctx) (ctx.pecas ||= []).push({ nome, onde: 'chao', caixa: b });
    return b;
  }
  // peça com nome presa à parede ou ao teto (não registra pegada no chão)
  marca(ctx, nome, fn) { const b = this.medir(() => fn(this)); (ctx.pecas ||= []).push({ nome, onde: this.onde, caixa: b }); return b; }
  medir(fn) { const ant = this.medida; const b = new THREE.Box3(); this.medida = b; fn(); this.medida = ant; if (ant) ant.union(b); return b; }
  // junta tudo: uma malha por material; prender(malha) liga à parede/teto
  montar(g, nome, prender) {
    const malhas = [];
    for (const [k, gr] of this.grupos) {
      const geo = mergeGeometries(gr.geos, false); if (!geo) continue;
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, flatShading: true, roughness: gr.liso ? 0.32 : 0.78, metalness: gr.liso ? 0.35 : 0,
        ...(gr.brilho ? { emissive: gr.cor, emissiveIntensity: gr.brilho } : {}) });
      const m = new THREE.Mesh(geo, mat); m.name = `kit:${nome}:${k}`;
      m.castShadow = !gr.brilho; m.receiveShadow = true; m.userData.mantemSombra = true; m.userData.kit = nome;
      g.add(m); prender?.(m); malhas.push(m);
    }
    this.grupos.clear(); return malhas;
  }
}
// sorteio determinístico (mesma semente → mesmo cômodo)
function sorteio(n) { let s = n; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
// kits de um cômodo: chão, paredes e teto (o do teto some quando a câmera sobe acima dele)
function kits(g, P, naP, ctx) {
  const k = { chao: new Kit(), tras: new Kit(), esq: new Kit(), dir: new Kit(), teto: new Kit() };
  for (const w of ['chao', 'tras', 'esq', 'dir', 'teto']) k[w].onde = w === 'chao' || w === 'teto' ? w : 'parede';
  k.fechar = (nome) => {
    k.chao.montar(g, `${nome}:chao`);
    for (const w of ['tras', 'esq', 'dir']) k[w].montar(g, `${nome}:${w}`, (m) => naP(P, w, m));
    k.teto.montar(g, `${nome}:teto`, (m) => (ctx.doTeto ||= []).push(m));
  };
  return k;
}
// peças comuns
const PANOS = ['#e53935', '#d81b60', '#8e24aa', '#3949ab', '#1e88e5', '#00acc1', '#43a047', '#c0ca33', '#fdd835', '#fb8c00', '#6d4c41', '#f48fb1', '#80cbc4', '#fff3e0', '#ffab91', '#9575cd'];
// luminária pendente: fio, cúpula e lâmpada acesa (h = pé-direito)
function pendente(k, x, z, h, cor = '#37474f', queda = 0.75) {
  k.cil('#212121', 0.008, queda, x, h - queda, z, { lados: 4 }).cil('#212121', 0.06, 0.03, x, h - 0.03, z, { lados: 8 });
  k.cil(cor, 0.24, 0.22, x, h - queda - 0.2, z, { r2: 0.06, lados: 10 });
  k.esf('#fff3c4', 0.075, x, h - queda - 0.18, z, { brilho: 1.6, lados: 8, aneis: 6 });
}
// luminária de teto retangular (tubular/painel): moldura e difusor aceso
function painelTeto(k, x, z, h, w = 1.2, d = 0.3, cor = '#f5fbff') {
  k.cx('#eceff1', w + 0.06, 0.06, d + 0.06, x, h - 0.06, z).cx(cor, w, 0.012, d, x, h - 0.072, z, { brilho: 1.3 });
}

// ---------- ateliê de costura ----------
// mesa de costura (frente para +z): tampo, gaveta, pés de ferro fundido e pedal; base no chão
function mesaCostura(k, larg = 1.2, tampo = '#c8a27a') {
  k.cx(tampo, larg, 0.05, 0.6, 0, 0.7, 0).cx('#a1784f', 0.34, 0.13, 0.5, -larg / 2 + 0.3, 0.57, 0).cx('#ffd54f', 0.07, 0.03, 0.02, -larg / 2 + 0.3, 0.62, 0.26);
  for (const sx of [-1, 1]) for (const z of [-0.22, 0.22]) k.cx('#263238', 0.05, 0.7, 0.06, sx * (larg / 2 - 0.08), 0, z);
  for (const sx of [-1, 1]) k.cx('#263238', 0.05, 0.05, 0.5, sx * (larg / 2 - 0.08), 0.1, 0);
  k.cx('#37474f', larg - 0.25, 0.03, 0.3, 0, 0.1, 0.02); // pedal
}
// máquina de costura (frente para +z) sobre um tampo na altura y: base, coluna, braço, cabeça, agulha, volante, carretel
function maquinaCostura(k, y, cor = '#f3ede0', friso = '#c62828', pano = '#1e88e5') {
  k.cx(cor, 0.54, 0.07, 0.24, 0, y, 0).cx(cor, 0.13, 0.27, 0.19, 0.2, y + 0.07, 0).cx(cor, 0.52, 0.11, 0.18, 0, y + 0.3, 0).cx(cor, 0.13, 0.22, 0.18, -0.2, y + 0.19, 0);
  k.cx(friso, 0.44, 0.025, 0.006, 0, y + 0.345, 0.092).cx(friso, 0.1, 0.1, 0.006, -0.2, y + 0.24, 0.092);
  k.cil('#90a4ae', 0.008, 0.1, -0.22, y + 0.09, 0.05, { lados: 4 }).cx('#b0bec5', 0.06, 0.015, 0.07, -0.22, y + 0.07, 0.05);
  k.cil('#37474f', 0.09, 0.045, 0.29, y + 0.3, 0, { meio: true, rz: 90, lados: 12 }).cil('#b0bec5', 0.03, 0.05, 0.3, y + 0.3, 0, { meio: true, rz: 90, lados: 8 });
  k.cil('#b0bec5', 0.006, 0.07, 0.08, y + 0.41, 0, { lados: 4 }).cil(friso, 0.028, 0.05, 0.08, y + 0.42, 0, { lados: 8 });
  k.cil('#fff8e1', 0.035, 0.012, -0.06, y + 0.41, 0, { lados: 8 }); // tampa da bobina
  k.cx(pano, 0.5, 0.008, 0.34, -0.14, y, 0.17, { ry: 6 }); // tecido saindo da agulha
}
// overloque (menor, com os quatro cones de linha atrás)
function overloque(k, y, cor = '#eceff1') {
  k.cx(cor, 0.34, 0.2, 0.26, 0, y, 0).cx(cor, 0.24, 0.08, 0.2, 0.02, y + 0.2, -0.02).cx('#37474f', 0.1, 0.06, 0.005, -0.08, y + 0.08, 0.13);
  k.cx('#b0bec5', 0.02, 0.32, 0.02, 0, y + 0.2, -0.12).cx('#b0bec5', 0.3, 0.015, 0.02, 0, y + 0.5, -0.12);
  ['#e53935', '#1e88e5', '#fdd835', '#43a047'].forEach((c, i) => k.cil(c, 0.035, 0.12, -0.12 + i * 0.08, y + 0.2, -0.1, { r2: 0.022, lados: 8 }));
}
// manequim de costura num tripé com rodinhas; "pano" veste um vestido (saia e corpete)
function manequim(k, pano, corpo = '#e8d5b0', fita = true) {
  for (const a of [0, 120, 240]) k.em(0, 0, 0, a, (q) => q.cx('#4e342e', 0.045, 0.035, 0.3, 0, 0.0, 0.15).esf('#212121', 0.028, 0, 0.028, 0.29, { lados: 6, aneis: 4 }));
  k.cil('#5d4037', 0.04, 0.06, 0, 0.03, 0, { lados: 8 }).cil('#8d6e63', 0.018, 0.95, 0, 0.06, 0, { lados: 6 });
  k.esf(corpo, 0.17, 0, 1.0, 0, { esc: [1, 0.75, 0.78] }).cil(corpo, 0.15, 0.24, 0, 1.01, 0, { r2: 0.125, esc: [1, 1, 0.8] });
  k.esf(corpo, 0.17, 0, 1.33, 0, { esc: [1.08, 0.85, 0.75] }).cx(corpo, 0.38, 0.07, 0.19, 0, 1.38, 0);
  k.cil(corpo, 0.05, 0.12, 0, 1.44, 0, { lados: 8 }).esf('#5d4037', 0.05, 0, 1.58, 0, { lados: 8, aneis: 5 });
  if (pano) {
    k.cil(pano, 0.36, 0.64, 0, 0.42, 0, { r2: 0.17, lados: 12 });
    k.cil(pano, 0.162, 0.36, 0, 1.03, 0, { r2: 0.186, lados: 10, esc: [1.07, 1, 0.84] });
    k.cx('#ffffff', 0.34, 0.03, 0.01, 0, 1.03, 0.137); // cinto/costura branca
    for (let i = 0; i < 5; i++) k.esf('#e53935', 0.012, -0.12 + i * 0.06, 1.2 - (i % 2) * 0.05, 0.14, { lados: 5, aneis: 3 }); // alfinetes
  }
  if (fita) for (const sx of [-1, 1]) k.cx('#fdd835', 0.025, 0.42, 0.008, sx * 0.09, 1.08, 0.135); // fita métrica no pescoço
}
// estante de rolos de tecido (encostada na parede, frente para +z): rolos deitados mostrando as pontas coloridas
function estanteTecidos(k, rnd, w = 1.8, h = 2.2, prof = 0.46, niveis = 4) {
  const mad = '#a1784f';
  for (const x of [-w / 2 + 0.025, w / 2 - 0.025]) k.cx(mad, 0.05, h, prof, x, 0, 0);
  k.cx('#8d6e63', w - 0.05, h, 0.02, 0, 0, -prof / 2 + 0.01).cx(mad, w, 0.04, prof, 0, h - 0.04, 0).cx(mad, w - 0.1, 0.08, 0.02, 0, 0, prof / 2 - 0.01);
  const passo = (h - 0.12) / niveis; const r = 0.1; const n = Math.floor((w - 0.12) / (2 * r + 0.012));
  for (let i = 0; i < niveis; i++) {
    const y = 0.08 + i * passo; k.cx(mad, w - 0.05, 0.035, prof, 0, y, 0);
    const linha = (m, y0, dx) => { for (let j = 0; j < m; j++) { const x = -((m - 1) / 2) * (2 * r + 0.012) + j * (2 * r + 0.012) + dx; const cor = PANOS[Math.floor(rnd() * PANOS.length)];
      k.cil(cor, r, prof - 0.06, x, y0, 0.02, { meio: true, rx: 90, lados: 10 }).cil('#efebe9', 0.03, prof - 0.03, x, y0, 0.02, { meio: true, rx: 90, lados: 6 }); } };
    linha(n, y + 0.035 + r, 0);
    if (passo > 0.45) linha(n - 1 - (i % 2), y + 0.035 + r + r * Math.sqrt(3) + 0.004, (i % 2) * (r + 0.006));
  }
}
// porta-linhas de parede: tábua com prateleirinhas e carretéis em degradê (frente para +z, encostado em z = 0)
function portaLinhas(k, w = 1.4, h = 1.0, y0 = 1.25, filas = 6) {
  k.cx('#d7b98e', w, h, 0.03, 0, y0, 0.015).cx('#8d6e63', w + 0.06, 0.04, 0.05, 0, y0 + h, 0.025);
  const n = Math.floor((w - 0.08) / 0.072); const passo = (h - 0.06) / filas;
  for (let f = 0; f < filas; f++) {
    const y = y0 + 0.04 + f * passo; k.cx('#a1784f', w - 0.04, 0.02, 0.08, 0, y, 0.07);
    for (let i = 0; i < n; i++) {
      const x = -((n - 1) / 2) * 0.072 + i * 0.072; const cor = `#${new THREE.Color().setHSL(((i / n) + f * 0.17) % 1, 0.85, f % 3 === 2 ? 0.55 : 0.45).getHexString()}`;
      k.cil('#efe2c6', 0.031, 0.012, x, y + 0.02, 0.075, { lados: 8 }).cil(cor, 0.026, 0.07, x, y + 0.032, 0.075, { lados: 8 }).cil('#efe2c6', 0.031, 0.012, x, y + 0.102, 0.075, { lados: 8 });
    }
  }
}
// quadro de cortiça com moldes de papel, croquis e fita métrica pendurada (frente para +z, em z = 0)
function painelMoldes(k, rnd, w = 1.6, h = 1.0, y0 = 1.25) {
  k.cx('#6d4c41', w + 0.06, h + 0.06, 0.03, 0, y0 - 0.03, 0.015).cx('#c8a27a', w, h, 0.02, 0, y0, 0.035);
  for (let i = 0; i < 7; i++) { const x = -w / 2 + 0.17 + i * (w - 0.3) / 6; const y = y0 + 0.1 + (i % 2) * 0.42 + rnd() * 0.08;
    k.cx(i % 3 === 0 ? '#fff8e1' : '#e8d3a9', 0.2 + rnd() * 0.08, 0.3 + rnd() * 0.1, 0.006, x, y, 0.048, { rz: (rnd() - 0.5) * 16 }).esf('#e53935', 0.012, x, y + 0.3, 0.052, { lados: 5, aneis: 3 }); }
  for (let i = 0; i < 3; i++) { const x = -0.45 + i * 0.45; // croquis: vestido desenhado
    k.cx('#ffffff', 0.26, 0.36, 0.006, x, y0 + 0.56, 0.05).esf('#ffcc80', 0.025, x, y0 + 0.86, 0.054, { lados: 6, aneis: 4 }).cil(PANOS[(i * 5 + 1) % PANOS.length], 0.07, 0.2, x, y0 + 0.62, 0.054, { r2: 0.03, lados: 4, ry: 45, esc: [1, 1, 0.05] }); }
  k.cx('#fdd835', 0.04, 0.7, 0.006, w / 2 - 0.12, y0 + 0.2, 0.05, { rz: 4 }); // fita métrica
}
// mesa de corte: tampo grande, base de corte verde quadriculada, tecido aberto, molde, régua, tesoura, alfineteira e tecidos dobrados embaixo
function mesaCorte(k, rnd, w = 2.0, d = 1.0) {
  const y = 0.86;
  k.cx('#efe6d6', w, 0.05, d, 0, y, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cx('#8d6e63', 0.07, y, 0.07, sx * (w / 2 - 0.07), 0, sz * (d / 2 - 0.07));
  k.cx('#a1887f', w - 0.1, 0.03, d - 0.1, 0, 0.18, 0);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) k.cx(PANOS[Math.floor(rnd() * PANOS.length)], 0.3, 0.07, 0.26, -w / 2 + 0.25 + i * 0.37, 0.21 + j * 0.07, 0.05 + (j % 2) * 0.03);
  const t = y + 0.05;
  k.cx('#2e7d32', 1.3, 0.008, 0.76, -0.1, t, 0);
  for (let i = 0; i <= 6; i++) k.cx('#81c784', 0.008, 0.003, 0.76, -0.75 + i * 0.217, t + 0.008, 0);
  for (let j = 0; j <= 3; j++) k.cx('#81c784', 1.3, 0.003, 0.008, -0.1, t + 0.008, -0.38 + j * 0.253);
  k.cx('#d81b60', 0.85, 0.006, 0.55, -0.2, t + 0.011, 0.02, { ry: 9 }).cx('#fff8e1', 0.34, 0.004, 0.28, -0.25, t + 0.017, 0.0, { ry: -6 });
  k.cx('#cfd8dc', 0.9, 0.01, 0.05, 0.05, t + 0.017, 0.3, { liso: true, ry: -4 });
  // tesoura aberta
  k.em(0.62, t, -0.2, 25, (q) => { q.cx('#b0bec5', 0.24, 0.008, 0.025, 0.1, 0, 0.0, { ry: 10, liso: true }).cx('#b0bec5', 0.24, 0.008, 0.025, 0.1, 0.008, 0.0, { ry: -10, liso: true });
    q.cil('#fb8c00', 0.035, 0.014, -0.05, 0, 0.03, { lados: 8 }).cil('#fb8c00', 0.035, 0.014, -0.05, 0, -0.03, { lados: 8 }); });
  k.esf('#e53935', 0.06, 0.72, t + 0.03, 0.15, { esc: [1, 0.6, 1], lados: 8, aneis: 5 }); // alfineteira
  for (let i = 0; i < 6; i++) k.esf(PANOS[i * 2], 0.01, 0.72 + Math.cos(i) * 0.04, t + 0.06, 0.15 + Math.sin(i) * 0.04, { lados: 4, aneis: 3 });
  k.cil('#1e88e5', 0.03, 0.08, 0.86, t, -0.3, { lados: 8 }).cx('#eceff1', 0.06, 0.012, 0.03, -0.85, t, 0.32); // carretel e giz
}
// arara de roupas (barra ao longo de x local): pés com rodinhas e roupas penduradas de frente
function arara(k, rnd, comp = 1.8) {
  for (const sx of [-1, 1]) { k.cx('#455a64', 0.05, 0.03, 0.5, sx * comp / 2, 0.035, 0).cil('#90a4ae', 0.02, 1.62, sx * comp / 2, 0.065, 0, { lados: 6 });
    for (const sz of [-0.23, 0.23]) k.esf('#212121', 0.035, sx * comp / 2, 0.035, sz, { lados: 6, aneis: 4 }); }
  k.cil('#b0bec5', 0.018, comp + 0.04, 0, 1.68, 0, { meio: true, rz: 90, lados: 6, liso: true });
  const n = Math.floor(comp / 0.17);
  for (let i = 0; i < n; i++) {
    const x = -comp / 2 + 0.17 + i * ((comp - 0.34) / (n - 1)); const cor = PANOS[Math.floor(rnd() * PANOS.length)];
    k.cx('#6d4c41', 0.02, 0.02, 0.38, x, 1.6, 0).cil('#9e9e9e', 0.006, 0.06, x, 1.62, 0, { lados: 4 });
    if (i % 3 === 1) { k.cx(cor, 0.05, 0.3, 0.32, x, 1.3, 0).cil(cor, 0.36, 0.62, x, 0.68, 0, { r2: 0.2, lados: 4, ry: 45, esc: [0.14, 1, 1] }); } // vestido
    else { k.cx(cor, 0.05, 0.6, 0.42, x, 1.0, 0); for (const sz of [-1, 1]) k.cx(cor, 0.05, 0.42, 0.12, x, 1.16, sz * 0.25, { rx: sz * 12 }); // camisa
      k.cx('#ffffff', 0.052, 0.05, 0.1, x, 1.55, 0); }
  }
}
// tábua de passar (comprida em x local)
function tabuaPassar(k) {
  k.cx('#4fc3f7', 1.15, 0.035, 0.36, -0.05, 0.86, 0).cil('#4fc3f7', 0.18, 0.035, 0.52, 0.86, 0, { lados: 12, esc: [1.6, 1, 1] });
  for (let i = 0; i < 6; i++) k.esf('#ffffff', 0.025, -0.5 + i * 0.2, 0.895, (i % 2 ? 0.08 : -0.08), { esc: [1, 0.15, 1], lados: 6, aneis: 3 });
  k.cil('#78909c', 0.016, 1.06, -0.05, 0.43, -0.12, { meio: true, rz: 36, lados: 5 }).cil('#78909c', 0.016, 1.06, -0.05, 0.43, 0.12, { meio: true, rz: -36, lados: 5 });
  k.cx('#9e9e9e', 0.2, 0.02, 0.16, -0.68, 0.86, 0);
}
// cesto de vime com rolos de tecido em pé
function cestoRolos(k, rnd) {
  k.cil('#bc8f5f', 0.27, 0.48, 0, 0, 0, { r2: 0.3, lados: 12 }).cil('#8d6e63', 0.3, 0.04, 0, 0.46, 0, { lados: 12 });
  [[-0.1, -0.08], [0.1, -0.06], [0, 0.11], [-0.13, 0.1], [0.14, 0.1]].forEach(([x, z], i) => k.cil(PANOS[(i * 3 + 2) % PANOS.length], 0.065, 1.0 + rnd() * 0.35, x, 0.05, z, { lados: 8 }));
}
function extrasAtelie(g, P, c, naP, ctx) {
  const rnd = sorteio(91); const k = kits(g, P, naP, ctx);
  // parede de trás: duas estantes de rolos, porta-linhas e painel de moldes
  k.tras.objeto(ctx, -3.1, -3.77, 0, (q) => estanteTecidos(q, rnd), 'estante_tecidos');
  k.tras.objeto(ctx, 3.1, -3.77, 0, (q) => estanteTecidos(q, rnd), 'estante_tecidos');
  k.tras.marca(ctx, 'porta_linhas', (t) => t.em(-1.2, 0, -4, 0, (q) => portaLinhas(q)));
  k.tras.marca(ctx, 'painel_moldes', (t) => t.em(1.05, 0, -4, 0, (q) => painelMoldes(q, rnd)));
  k.tras.objeto(ctx, 1.05, -3.68, 0, (q) => cestoRolos(q, rnd));
  // meio: duas mesas de costura com máquina, mesa de corte e manequins vestidos
  k.chao.objeto(ctx, -1.95, -0.95, 0, (q) => { mesaCostura(q); maquinaCostura(q, 0.75, '#f3ede0', '#c62828', '#1e88e5'); }, 'maquina_costura');
  k.chao.objeto(ctx, 1.95, -0.95, 0, (q) => { mesaCostura(q, 1.2, '#b98a56'); maquinaCostura(q, 0.75, '#26a69a', '#ffd54f', '#f48fb1'); }, 'maquina_costura');
  k.chao.objeto(ctx, 0, -2.75, 0, (q) => mesaCorte(q, rnd), 'mesa_corte');
  k.chao.objeto(ctx, -2.45, -2.45, 20, (q) => manequim(q, '#c62828'), 'manequim');
  k.chao.objeto(ctx, 2.45, -2.4, -20, (q) => manequim(q, '#00897b'), 'manequim');
  k.chao.objeto(ctx, -3.75, 0.95, 60, (q) => manequim(q, '#7e57c2', '#37474f'), 'manequim');
  // parede esquerda: bancada da overloque; direita: arara de roupas e tábua de passar
  k.esq.objeto(ctx, -4.62, -1.9, 90, (q) => { mesaCostura(q, 1.2, '#c8a27a'); overloque(q, 0.75); }, 'overloque');
  k.dir.objeto(ctx, 4.55, -1.55, -90, (q) => arara(q, rnd, 1.9), 'arara');
  k.dir.objeto(ctx, 4.25, 1.25, -90, (q) => tabuaPassar(q), 'tabua_passar');
  // chão: retalhos e linhas soltas perto das mesas
  for (let i = 0; i < 16; i++) { const x = (rnd() < 0.5 ? -1 : 1) * (1.35 + rnd() * 1.6); const z = -2.0 + rnd() * 2.2;
    k.chao.cx(PANOS[Math.floor(rnd() * PANOS.length)], 0.1 + rnd() * 0.1, 0.004, 0.06 + rnd() * 0.08, x, 0.006, z, { ry: rnd() * 180 }); }
  // colcha de retalhos sobre o tapete da frente (chata: a frente do meio continua livre) e cestos de novelos nas laterais
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) k.chao.cx(PANOS[Math.floor(rnd() * PANOS.length)], 0.34, 0.006, 0.31, -0.95 + i * 0.38, 0.021, 1.03 + j * 0.38);
  for (const [x, z] of [[1.75, 1.35], [-1.75, 1.6]]) k.chao.objeto(ctx, x, z, 0, (q) => { q.cil('#bc8f5f', 0.22, 0.2, 0, 0, 0, { r2: 0.25, lados: 10 });
    [[-0.08, -0.06], [0.09, -0.05], [0, 0.09], [-0.1, 0.08], [0.11, 0.08]].forEach(([a, b], i) => q.esf(PANOS[(i * 4 + (x > 0 ? 1 : 3)) % PANOS.length], 0.085, a, 0.22, b, { lados: 8, aneis: 6 }));
    q.cil('#b0bec5', 0.006, 0.3, 0.05, 0.2, 0.02, { lados: 4, rz: 25 }); });
  // teto: pendentes sobre as mesas
  k.teto.marca(ctx, 'pendente', (t) => { for (const [x, z] of [[-1.95, -0.95], [1.95, -0.95], [-0.5, -2.75], [0.5, -2.75]]) pendente(t, x, z, 3.2, '#00897b', 0.85); });
  k.fechar('atelie');
}

// ---------- vestiário ----------
// fileira de armários (lockers) encostada na parede, frente para +z: portas com aletas, número e puxador; "aberto" = índice com a porta aberta
function armarios(k, n, cores, aberto = -1, w = 0.4, h = 1.9, prof = 0.48) {
  const W = n * w; const fz = prof / 2;
  k.cx('#37474f', W, 0.1, prof - 0.06, 0, 0, -0.03).cx('#b0bec5', W + 0.04, 0.05, prof + 0.02, 0, h, 0);
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + w / 2 + i * w; const [corpo, porta] = cores[i % cores.length];
    k.cx(corpo, w - 0.012, h - 0.1, prof - 0.02, x, 0.1, -0.01);
    const folha = (q, x0) => { q.cx(porta, w - 0.05, h - 0.2, 0.016, x0, 0.15, 0);
      for (let v = 0; v < 4; v++) q.cx('#263238', w - 0.18, 0.012, 0.006, x0, h - 0.42 + v * 0.055, 0.009);
      q.cx('#ffffff', 0.1, 0.055, 0.006, x0, h - 0.6, 0.009).cx('#eceff1', 0.026, 0.13, 0.03, x0 + w / 2 - 0.08, 0.9, 0.015, { liso: true }); };
    if (i !== aberto) { k.em(0, 0, fz, 0, (q) => folha(q, x)); continue; }
    // armário aberto: fundo escuro, prateleira, camiseta pendurada e tênis embaixo; porta girada na dobradiça
    k.cx('#263238', w - 0.05, h - 0.2, 0.01, x, 0.15, fz - 0.03).cx('#90a4ae', w - 0.05, 0.02, prof - 0.06, x, 1.55, 0);
    k.cx('#e53935', w - 0.14, 0.45, 0.06, x, 0.95, 0.02).cx('#e53935', w - 0.08, 0.12, 0.06, x, 1.3, 0.02).cil('#b0bec5', 0.008, w - 0.06, x, 1.45, 0.02, { meio: true, rz: 90, lados: 4 });
    k.cx('#fafafa', 0.12, 0.08, 0.22, x - 0.07, 0.15, 0.04).cx('#fafafa', 0.12, 0.08, 0.22, x + 0.07, 0.15, 0.04).cx('#1e88e5', 0.12, 0.03, 0.22, x - 0.07, 0.23, 0.04).cx('#1e88e5', 0.12, 0.03, 0.22, x + 0.07, 0.23, 0.04);
    k.cx('#fdd835', w - 0.1, 0.12, 0.25, x, 1.57, -0.04);
    k.em(x - w / 2 + 0.025, 0, fz, -105, (q) => folha(q, (w - 0.05) / 2));
  }
}
// banco de vestiário (comprido em x local): três ripas de madeira em pés de aço
function bancoVestiario(k, L = 1.8) {
  for (const z of [-0.12, 0, 0.12]) k.cx('#c8a27a', L, 0.035, 0.1, 0, 0.42, z);
  for (const sx of [-1, 1]) { k.cx('#90a4ae', 0.05, 0.42, 0.05, sx * (L / 2 - 0.2), 0, -0.12, { liso: true }).cx('#90a4ae', 0.05, 0.42, 0.05, sx * (L / 2 - 0.2), 0, 0.12, { liso: true }).cx('#90a4ae', 0.05, 0.04, 0.3, sx * (L / 2 - 0.2), 0.08, 0, { liso: true }); }
}
// toalha dobrada (base em y) e par de tênis
function toalha(k, cor, x, y, z, giro = 0) { k.em(x, y, z, giro, (q) => q.cx(cor, 0.34, 0.06, 0.24, 0, 0, 0).cx(cor, 0.34, 0.05, 0.22, 0.0, 0.06, -0.01).cx('#ffffff', 0.34, 0.012, 0.03, 0, 0.04, 0.115)); }
function tenis(k, cor, x, y, z, giro = 0) { k.em(x, y, z, giro, (q) => { for (const sx of [-0.065, 0.065]) q.cx('#fafafa', 0.1, 0.035, 0.27, sx, 0, 0).cx(cor, 0.095, 0.07, 0.2, sx, 0.035, -0.03).cx(cor, 0.09, 0.03, 0.08, sx, 0.035, 0.09); }); }
// placa amarela de "piso molhado" (cavalete)
function placaPisoMolhado(k) {
  for (const s of [1, -1]) { k.cx('#fdd835', 0.32, 0.62, 0.018, 0, 0, s * 0.07, { rx: -s * 12 }); k.cx('#212121', 0.16, 0.16, 0.006, 0, 0.3, s * 0.083, { rx: -s * 12, rz: 45 }); }
}
// cortina de box num trilho (comprida em x local, presa em y = 2.05): pregas alternadas; "aberta" = fração recolhida
function cortina(k, w, cor, aberta = 0.6, lado = 1) {
  k.cil('#b0bec5', 0.012, w, 0, 2.08, 0, { meio: true, rz: 90, lados: 5, liso: true });
  const larg = w * (1 - aberta); const n = Math.max(2, Math.round(larg / 0.09)); const x0 = lado > 0 ? -w / 2 : w / 2 - larg;
  for (let i = 0; i < n; i++) k.cx(cor, larg / n + 0.01, 1.5, 0.015, x0 + (i + 0.5) * larg / n, 0.56, (i % 2) * 0.03).esf('#eceff1', 0.014, x0 + (i + 0.5) * larg / n, 2.07, 0.012, { lados: 4, aneis: 3 });
}
function extrasVestiario(g, P, c, naP, ctx) {
  const k = kits(g, P, naP, ctx);
  const AZ = [['#1565c0', '#1e88e5'], ['#1565c0', '#42a5f5']]; const VD = [['#00796b', '#26a69a'], ['#00796b', '#4db6ac']];
  // armários: fileira na parede de trás (com um aberto) e outra na parede esquerda
  k.tras.objeto(ctx, -2.95, -3.75, 0, (q) => armarios(q, 9, AZ, 3), 'armarios');
  k.esq.objeto(ctx, -4.75, -1.55, 90, (q) => armarios(q, 9, VD, -1), 'armarios');
  // boxes: divisórias, cortinas coloridas, nicho de xampu e piso de box
  k.tras.marca(ctx, 'boxes_chuveiro', (t) => { for (const x of [0, 1.3, 2.6, 3.9]) t.cx('#90a4ae', 0.05, 2.0, 1.2, x, 0, -3.4).cx('#cfd8dc', 0.07, 0.04, 1.22, x, 2.0, -3.4);
    [['#ef5350', 0.65], ['#ffca28', 0.9], ['#66bb6a', 0.55]].forEach(([cor, ab], i) => { const x = 0.65 + i * 1.3; t.em(x, 0, -2.83, 0, (q) => cortina(q, 1.25, cor, ab, i % 2 ? -1 : 1));
      t.cx('#eceff1', 0.4, 0.03, 0.12, x + 0.3, 1.15, -3.94).cil('#e91e63', 0.035, 0.18, x + 0.2, 1.18, -3.93, { lados: 8 }).cil('#29b6f6', 0.03, 0.15, x + 0.3, 1.18, -3.93, { lados: 8 }).cx('#ffffff', 0.08, 0.05, 0.06, x + 0.42, 1.18, -3.93); }); });
  for (const x of [0.65, 1.95, 3.25]) k.chao.cx('#78909c', 0.22, 0.008, 0.22, x, 0.012, -3.4).cx('#546e7a', 0.16, 0.009, 0.012, x, 0.014, -3.4); // ralos dos boxes
  // estrado de madeira na frente dos boxes
  k.chao.objeto(ctx, 1.95, -2.35, 0, (q) => { for (let i = 0; i < 6; i++) q.cx('#b98a56', 3.6, 0.025, 0.09, 0, 0.015, -0.27 + i * 0.11); for (const x of [-1.6, 0, 1.6]) q.cx('#8d6e63', 0.06, 0.015, 0.6, x, 0, 0); });
  // bancos com toalhas, tênis e bolsas
  k.chao.objeto(ctx, -2.9, -2.95, 0, (q) => { bancoVestiario(q, 2.6); toalha(q, '#ffffff', -0.85, 0.455, 0); toalha(q, '#ef5350', -0.85, 0.565, 0, 8); tenis(q, '#e53935', 0.6, 0, 0.35, -10); }, 'banco');
  k.chao.objeto(ctx, -2.2, -1.3, 0, (q) => { bancoVestiario(q, 1.8); toalha(q, '#4fc3f7', 0.55, 0.455, 0, -12); }, 'banco');
  k.chao.objeto(ctx, -3.95, -1.0, 90, (q) => { bancoVestiario(q, 2.0); toalha(q, '#fdd835', 0.6, 0.455, 0); }, 'banco');
  k.chao.objeto(ctx, 2.0, -1.35, 0, (q) => { bancoVestiario(q, 1.8); toalha(q, '#ffffff', -0.5, 0.455, 0); toalha(q, '#ab47bc', 0.55, 0.455, 0, 15); tenis(q, '#1e88e5', -0.4, 0, 0.32, 20); }, 'banco');
  k.chao.objeto(ctx, 1.62, 0.45, -20, (q) => placaPisoMolhado(q), 'placa_piso_molhado');
  // bolsa esportiva e bola de basquete no chão, perto dos bancos
  k.chao.objeto(ctx, -1.65, -0.45, 25, (q) => { q.cil('#1565c0', 0.16, 0.55, 0, 0.16, 0, { meio: true, rz: 90, lados: 10 }).cx('#fdd835', 0.56, 0.04, 0.05, 0, 0.28, 0).cx('#212121', 0.3, 0.02, 0.33, 0, 0.3, 0);
    q.esf('#ef6c00', 0.12, 0.45, 0.12, 0.2, { lados: 10, aneis: 7 }).cx('#212121', 0.245, 0.008, 0.01, 0.45, 0.115, 0.2).cx('#212121', 0.01, 0.245, 0.008, 0.45, 0.0, 0.2); });
  // tapetes de borracha e ralos no corredor
  k.chao.cx('#455a64', 2.4, 0.01, 0.6, -2.4, 0.006, -2.1).cx('#455a64', 1.8, 0.01, 0.5, 2.0, 0.006, -0.85);
  for (let i = 0; i < 8; i++) k.chao.cx('#37474f', 0.02, 0.006, 0.58, -3.45 + i * 0.3, 0.016, -2.1);
  for (const [x, z] of [[0, -0.3], [-1.1, 2.0], [1.1, 2.0]]) k.chao.cx('#90a4ae', 0.3, 0.008, 0.3, x, 0.006, z, { liso: true }).cx('#546e7a', 0.22, 0.009, 0.02, x, 0.008, z).cx('#546e7a', 0.02, 0.009, 0.22, x, 0.008, z);
  // parede direita: secador de mãos e porta-papel entre as pias
  k.dir.em(5, 0, 0.5, -90, (q) => q.cx('#eceff1', 0.3, 0.28, 0.16, 0, 1.05, 0.08).cx('#90a4ae', 0.2, 0.04, 0.12, 0, 1.03, 0.1));
  k.dir.em(5, 0, -1.6, -90, (q) => q.cx('#fafafa', 0.28, 0.36, 0.12, 0, 1.25, 0.06).cx('#b0bec5', 0.2, 0.02, 0.1, 0, 1.24, 0.07));
  // flâmulas e placa do time na parede de trás (acima dos armários)
  ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff'].forEach((cor, i) => k.tras.cil(cor, 0.16, 0.5, -4.4 + i * 0.42, 2.45, -3.985, { meio: true, rx: 0, rz: 180, lados: 3, esc: [1, 1, 0.08] }));
  k.tras.cx('#0d47a1', 1.1, 0.5, 0.04, -1.8, 2.25, -3.98).cx('#ffffff', 0.9, 0.08, 0.01, -1.8, 2.45, -3.955).esf('#fdd835', 0.12, -1.8, 2.4, -3.95, { esc: [1, 1, 0.2], lados: 8 });
  // teto: luminárias tubulares
  for (const [x, z] of [[-2.6, -2.1], [2.0, -2.0], [-1.5, 0.6], [1.5, 0.6]]) painelTeto(k.teto, x, z, 3.2, 1.3, 0.28);
  k.fechar('vestiario');
}

// ---------- cozinha de restaurante ----------
const INOX = '#cfd8dc'; const INOX2 = '#90a4ae';
// coifa industrial de inox (encostada na parede, frente para +z, em z = 0): corpo, aba, grade de filtros, lâmpadas e duto até o teto
function coifa(k, w, H, prof = 1.0, y0 = 2.15) {
  k.cx(INOX, w, 0.5, prof, 0, y0, prof / 2, { liso: true }).cx(INOX2, w + 0.04, 0.06, prof + 0.04, 0, y0 - 0.04, prof / 2 + 0.02, { liso: true });
  for (let i = 0; i < 4; i++) k.cx('#78909c', w - 0.2, 0.018, 0.01, 0, y0 + 0.1 + i * 0.09, prof + 0.003); // grade da frente
  const n = Math.max(2, Math.round(w / 1.2));
  for (let i = 0; i < n; i++) k.cx('#fff8e1', 0.28, 0.012, 0.12, -w / 2 + (i + 0.5) * w / n, y0 - 0.052, prof - 0.18, { brilho: 1.4 });
  k.cx(INOX, 0.7, H - y0 - 0.5, 0.5, 0, y0 + 0.5, 0.27, { liso: true }).cx(INOX2, 0.74, 0.04, 0.54, 0, y0 + 0.5, 0.27, { liso: true });
}
// panela grande de inox com conteúdo (base em y); "cabo" = alças dos dois lados
function caldeirao(k, x, y, z, r, h, conteudo = '#ef6c00') {
  k.cil(INOX, r, h, x, y, z, { lados: 12, liso: true }).cil(conteudo, r - 0.015, 0.01, x, y + h - 0.04, z, { lados: 12 });
  for (const s of [-1, 1]) k.cx(INOX2, 0.06, 0.03, 0.04, x + s * (r + 0.02), y + h - 0.1, z, { liso: true });
}
// concha / escumadeira / espátula penduradas (cabo para cima, presas num gancho em y)
function utensilio(k, tipo, x, y, z) {
  k.cil('#b0bec5', 0.008, 0.3, x, y - 0.3, z, { lados: 4, liso: true }).cil('#455a64', 0.012, 0.02, x, y - 0.02, z, { lados: 5 });
  if (tipo === 0) k.esf(INOX, 0.05, x, y - 0.33, z, { esc: [1, 0.6, 1], lados: 8, aneis: 5, liso: true });
  else if (tipo === 1) k.cx('#263238', 0.08, 0.1, 0.008, x, y - 0.4, z);
  else k.cil(INOX, 0.045, 0.01, x, y - 0.35, z, { meio: true, rx: 90, lados: 10, liso: true });
}
// carrinho de pães (rack de assadeiras com rodinhas, frente para +z)
function rackPaes(k, rnd, w = 0.66, d = 0.5, h = 1.75) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.cx(INOX2, 0.03, h - 0.06, 0.03, sx * (w / 2 - 0.015), 0.06, sz * (d / 2 - 0.015), { liso: true }).esf('#212121', 0.03, sx * (w / 2 - 0.015), 0.03, sz * (d / 2 - 0.015), { lados: 6, aneis: 4 }); }
  k.cx(INOX, w, 0.025, d, 0, h, 0, { liso: true });
  for (let i = 0; i < 6; i++) {
    const y = 0.28 + i * 0.25; k.cx('#78909c', w - 0.06, 0.012, d - 0.02, 0, y, 0, { liso: true });
    const tipo = i % 3;
    for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) {
      const x = -0.22 + a * 0.145 + (rnd() - 0.5) * 0.02; const z = -0.15 + b * 0.15;
      if (tipo === 0) k.esf('#e0a458', 0.055, x, y + 0.04, z, { esc: [1, 0.6, 1.1], lados: 7, aneis: 4 }); // pãozinho
      else if (tipo === 1) k.esf('#d4893b', 0.05, x, y + 0.035, z, { esc: [1.4, 0.55, 0.8], lados: 7, aneis: 4 }); // croissant
      else k.cx(b % 2 ? '#c62828' : '#7cb342', 0.11, 0.03, 0.11, x, y + 0.012, z); // tomate e ervas fatiados
    }
  }
}
// caixote de feira com legumes (base em y)
function caixoteLegumes(k, x, y, z, cor, tipo = 0) {
  k.cx('#a1784f', 0.42, 0.18, 0.3, x, y, z).cx('#c8a27a', 0.44, 0.03, 0.32, x, y + 0.15, z);
  for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) {
    const px = x - 0.15 + a * 0.1; const pz = z - 0.09 + b * 0.09;
    if (tipo === 1) k.cil(cor, 0.025, 0.16, px, y + 0.2, pz, { meio: true, rz: 90, r2: 0.005, lados: 6 }); // cenoura deitada
    else k.esf(cor, tipo === 2 ? 0.06 : 0.048, px, y + 0.2, pz, { lados: 7, aneis: 5 });
  }
}
// carrinho de hortifrúti de dois andares (comprido em x local)
function carrinhoLegumes(k) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cx(INOX2, 0.03, 0.86, 0.03, sx * 0.45, 0.06, sz * 0.26, { liso: true }).esf('#212121', 0.035, sx * 0.45, 0.035, sz * 0.26, { lados: 6, aneis: 4 });
  for (const y of [0.25, 0.86]) k.cx(INOX, 0.96, 0.03, 0.58, 0, y, 0, { liso: true });
  k.cil(INOX2, 0.015, 0.6, 0.5, 1.0, 0, { meio: true, rx: 90, lados: 5, liso: true }).cx(INOX2, 0.03, 0.14, 0.03, 0.5, 0.86, -0.27).cx(INOX2, 0.03, 0.14, 0.03, 0.5, 0.86, 0.27);
  caixoteLegumes(k, -0.24, 0.89, 0, '#e53935'); caixoteLegumes(k, 0.22, 0.89, 0, '#fb8c00', 1);
  caixoteLegumes(k, -0.24, 0.28, 0, '#7cb342', 2); caixoteLegumes(k, 0.22, 0.28, 0, '#d7ccc8');
}
// fogareiro baixo com caldeirão de caldo (base no chão)
function fogareiro(k) {
  k.cx('#263238', 0.62, 0.42, 0.62, 0, 0, 0).cx('#37474f', 0.66, 0.04, 0.66, 0, 0.42, 0);
  k.cil('#ff7043', 0.2, 0.02, 0, 0.46, 0, { lados: 10, brilho: 1.5 });
  caldeirao(k, 0, 0.47, 0, 0.29, 0.5, '#bf6a2a');
  k.cil('#b0bec5', 0.012, 0.6, 0.08, 0.85, 0.05, { lados: 4, rz: -18, liso: true }); // concha dentro
}
// tapete de borracha com furos (base no chão)
function tapeteBorracha(k, x, z, w, d, cor = '#3e2723') {
  k.cx(cor, w, 0.014, d, x, 0.006, z);
  const nx = Math.floor(w / 0.12); const nz = Math.floor(d / 0.12);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.cx('#1b0f0b', 0.05, 0.003, 0.05, x - w / 2 + 0.06 + i * (w - 0.12) / Math.max(1, nx - 1), 0.019, z - d / 2 + 0.06 + j * (d - 0.12) / Math.max(1, nz - 1));
}
function extrasCozinha(g, P, c, naP, ctx) {
  const rnd = sorteio(17); const k = kits(g, P, naP, ctx);
  const zt = -4.5;
  // parede de trás: coifa grande sobre fornos e fogões, inox atrás das bancadas, prateleiras com potes, barra de utensílios, cardápio
  k.tras.marca(ctx, 'coifa', (t) => t.em(-4.07, 0, zt, 0, (q) => coifa(q, 3.8, 3.4, 1.05)));
  k.tras.cx('#b0bec5', 9.8, 0.7, 0.012, -1.1, 0.92, -4.468, { liso: true });
  k.tras.marca(ctx, 'prateleira_potes', (t) => {
    for (const y of [1.65, 2.15]) { t.cx(INOX, 2.2, 0.035, 0.32, -0.3, y, -4.34, { liso: true }); for (const x of [-1.3, 0.7]) t.cx(INOX2, 0.03, 0.12, 0.26, x, y - 0.12, -4.32, { liso: true }); }
    const POTES = ['#e53935', '#fdd835', '#8d6e63', '#7cb342', '#fb8c00', '#fff3e0', '#6d4c41', '#c62828'];
    for (let i = 0; i < 8; i++) { const x = -1.25 + i * 0.27; t.cil('#e1f5fe', 0.075, 0.24, x, 2.185, -4.33, { lados: 8, liso: true }).cil(POTES[i], 0.068, 0.16, x, 2.19, -4.33, { lados: 8 }).cil('#455a64', 0.078, 0.03, x, 2.425, -4.33, { lados: 8 }); }
  });
  for (const x of [-0.5, -0.25]) k.tras.cil('#f4511e', 0.06, 0.14, x, 1.685, -4.33, { lados: 8 }).cil('#2e7d32', 0.035, 0.05, x, 1.825, -4.33, { lados: 6 }); // molhos
  for (let i = 0; i < 4; i++) k.tras.cil('#fafafa', 0.12, 0.018, 0.68, 1.685 + i * 0.02, -4.33, { lados: 12 }); // pratos empilhados
  k.tras.cil(INOX2, 0.01, 1.7, -1.05, 1.5, -4.43, { meio: true, rz: 90, lados: 4, liso: true });
  for (let i = 0; i < 7; i++) utensilio(k.tras, i % 3, -1.8 + i * 0.25, 1.5, -4.42);
  k.tras.em(2.4, 0, zt, 0, (q) => { q.cx('#4e342e', 1.5, 0.85, 0.03, 0, 1.75, 0.015).cx('#263238', 1.38, 0.73, 0.01, 0, 1.81, 0.035);
    q.cx('#fff176', 0.7, 0.05, 0.005, 0, 2.43, 0.045); for (let i = 0; i < 5; i++) q.cx(i % 2 ? '#ffffff' : '#ffcc80', 0.5 + (i % 3) * 0.15, 0.025, 0.005, -0.2, 2.3 - i * 0.1, 0.045).cx('#a5d6a7', 0.12, 0.025, 0.005, 0.5, 2.3 - i * 0.1, 0.045); });
  // meio: utensílios e legumes na ilha, fogareiro com caldeirão, carrinho de pães e carrinho de hortifrúti
  k.chao.cil('#eceff1', 0.15, 0.08, -0.15, 0.9, -1.95, { r2: 0.17, lados: 12, liso: true });
  for (let i = 0; i < 5; i++) k.chao.esf('#e53935', 0.05, -0.2 + (i % 3) * 0.06, 0.97 + Math.floor(i / 3) * 0.04, -1.98 + (i % 2) * 0.07, { lados: 7, aneis: 5 });
  for (let i = 0; i < 3; i++) k.chao.esf('#f3e5ab', 0.045, -0.3 + i * 0.1, 0.945, -1.42, { lados: 7, aneis: 5 }); // cebolas
  for (const x of [-0.97, -0.82]) k.chao.esf('#7cb342', 0.065, x, 0.95, -1.4, { lados: 7, aneis: 5, esc: [1, 0.8, 1] }); // alfaces
  k.chao.objeto(ctx, -2.85, -2.45, 0, (q) => fogareiro(q), 'caldeirao');
  k.chao.objeto(ctx, -2.35, -0.75, 0, (q) => rackPaes(q, rnd), 'rack_paes');
  k.chao.objeto(ctx, 2.35, -0.7, -10, (q) => carrinhoLegumes(q), 'carrinho_legumes');
  k.chao.objeto(ctx, 2.75, 1.5, 0, (q) => { q.cil('#fdd835', 0.2, 0.3, 0, 0.04, 0, { r2: 0.23, lados: 10 }).cil('#4fc3f7', 0.2, 0.02, 0, 0.3, 0, { lados: 10 });
    for (const sx of [-1, 1]) q.esf('#212121', 0.03, sx * 0.17, 0.03, 0.12, { lados: 6, aneis: 4 }); q.cil('#8d6e63', 0.014, 1.2, -0.05, 0.28, -0.05, { lados: 5, rz: 12 }).cx('#eceff1', 0.2, 0.08, 0.1, 0.07, 0.28, -0.05); }); // balde com esfregão
  // chão: tapetes de borracha na frente do fogão e da pia, ralos
  tapeteBorracha(k.chao, -3.8, -3.2, 3.3, 0.7);
  tapeteBorracha(k.chao, 2.3, -3.4, 1.9, 0.6);
  k.chao.cx('#78909c', 0.35, 0.006, 0.35, 0, 0.006, -3.0, { liso: true }).cx('#90a4ae', 2.6, 0.006, 0.16, 0, 0.006, 1.45, { liso: true });
  for (let i = 0; i < 16; i++) k.chao.cx('#455a64', 0.08, 0.004, 0.1, -1.2 + i * 0.16, 0.01, 1.45);
  // parede direita: passa-pratos com lâmpadas de aquecer e trilho de comandas
  k.dir.marca(ctx, 'passa_pratos', (t) => t.em(6, 0, 0, -90, (q) => {
    for (const x of [-1.05, 1.05]) q.cx(INOX2, 0.04, 0.6, 0.04, x, 1.1, 0.7, { liso: true });
    q.cx(INOX, 2.2, 0.04, 0.5, 0, 1.7, 0.55, { liso: true });
    for (const x of [-0.7, 0, 0.7]) q.cx('#424242', 0.5, 0.06, 0.14, x, 1.64, 0.55).cx('#ff8a65', 0.44, 0.01, 0.1, x, 1.635, 0.55, { brilho: 1.6 });
    q.cil(INOX2, 0.01, 2.0, 0, 2.05, 0.05, { meio: true, rz: 90, lados: 4, liso: true });
    for (let i = 0; i < 6; i++) q.cx(i % 3 ? '#ffffff' : '#fff9c4', 0.11, 0.2, 0.004, -0.8 + i * 0.32, 1.86, 0.06, { rz: (i % 2 ? 4 : -3) });
  }));
  // teto: panela de cobre penduradas sobre a ilha e luminárias
  k.teto.marca(ctx, 'panelas_penduradas', (t) => {
    t.cx('#5d4037', 2.2, 0.04, 0.05, 0, 2.38, -1.5).cx('#5d4037', 2.2, 0.04, 0.05, 0, 2.38, -2.0);
    for (const x of [-1.05, 1.05]) for (const z of [-1.5, -2.0]) t.cil('#424242', 0.008, 1.0, x, 2.4, z, { lados: 4 });
    [[-0.85, 0.15, '#c77b47'], [-0.45, 0.11, '#b0bec5'], [-0.05, 0.16, '#c77b47'], [0.35, 0.12, '#c77b47'], [0.75, 0.14, '#b0bec5']].forEach(([x, r, cor], i) => {
      const z = i % 2 ? -2.0 : -1.5; t.cx('#424242', 0.012, 0.08, 0.012, x, 2.3, z).cx(cor, 0.03, 0.22, 0.015, x, 2.08, z, { liso: true }).cil(cor, r, 0.05, x, 2.08 - r, z, { meio: true, rx: 90, lados: 12, liso: true });
    });
  });
  for (const [x, z] of [[-2.6, -3.0], [2.4, -3.0], [-2.6, 0.2], [2.4, 0.2]]) painelTeto(k.teto, x, z, 3.4, 1.4, 0.32);
  k.fechar('cozinha');
}

// ---------- loja de eletrônicos ----------
// TV de parede (frente para +z, base em y): moldura, tela acesa e uma imagem simples (0 montanha, 1 barras, 2 futebol, 3 peixe)
function telaParede(k, x, y, z, w, h, tela, img) {
  k.cx('#212121', w, h, 0.05, x, y, z).cx(tela, w - 0.06, h - 0.06, 0.005, x, y + 0.03, z + 0.026, { brilho: 0.9 });
  const zi = z + 0.031; const yb = y + 0.03; const hh = h - 0.06; const ww = w - 0.06;
  if (img === 0) { k.cil('#43a047', ww * 0.3, hh * 0.55, x - ww * 0.15, yb, zi, { r2: 0.001, lados: 3, esc: [1, 1, 0.02], brilho: 0.9 }).cil('#43a047', ww * 0.24, hh * 0.42, x + ww * 0.22, yb, zi, { r2: 0.001, lados: 3, esc: [1, 1, 0.02], brilho: 0.9 });
    k.esf('#fdd835', hh * 0.11, x + ww * 0.3, yb + hh * 0.75, zi, { esc: [1, 1, 0.1], lados: 8, aneis: 5, brilho: 0.9 }); }
  else if (img === 1) { ['#fdd835', '#43a047', '#e53935', '#ffffff', '#fdd835'].forEach((c, i) => k.cx(c, ww * 0.12, hh * (0.3 + (i * 37 % 5) * 0.12), 0.004, x - ww * 0.32 + i * ww * 0.16, yb + 0.06, zi, { brilho: 0.9 })); }
  else if (img === 2) { k.cx('#43a047', ww, hh * 0.55, 0.004, x, yb, zi, { brilho: 0.9 }).cx('#ffffff', 0.012, hh * 0.55, 0.004, x, yb, zi + 0.002, { brilho: 0.9 }).esf('#ffffff', hh * 0.06, x + ww * 0.18, yb + hh * 0.3, zi + 0.003, { esc: [1, 1, 0.1], lados: 6, aneis: 4, brilho: 0.9 }); }
  else { k.esf('#fb8c00', hh * 0.18, x - ww * 0.05, yb + hh * 0.45, zi, { esc: [1.6, 1, 0.1], lados: 8, aneis: 5, brilho: 0.9 }).cil('#fb8c00', hh * 0.16, hh * 0.25, x + ww * 0.2, yb + hh * 0.33, zi, { r2: 0.001, lados: 3, rz: 90, esc: [1, 1, 0.02], brilho: 0.9 }); }
}
// caixa de produto (base em y): papelão branco com faixa de cor e "foto" do aparelho
function caixaProduto(k, x, y, z, w, h, d, cor, giro = 0, foto = '#263238') {
  k.em(x, y, z, giro, (q) => { q.cx('#fafafa', w, h, d, 0, 0, 0).cx(cor, w + 0.004, h * 0.28, d + 0.004, 0, h * 0.06, 0).cx('#263238', w * 0.55, h * 0.4, 0.004, 0, h * 0.42, d / 2 + 0.002);
    if (foto !== '#263238') q.cx(foto, w * 0.5, h * 0.34, 0.004, 0, h * 0.45, d / 2 + 0.004); });
}
// estante de parede com caixas de produtos (frente para +z, encostada em z = 0)
function estanteProdutos(k, rnd, w, h = 2.3, prof = 0.45, niveis = 5) {
  for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) k.cx('#eceff1', 0.04, h, prof, x, 0, prof / 2);
  k.cx('#cfd8dc', w, h, 0.02, 0, 0, 0.01).cx('#1565c0', w, 0.14, prof + 0.02, 0, h - 0.14, prof / 2 + 0.01);
  const CORES = ['#1e88e5', '#e53935', '#43a047', '#fb8c00', '#8e24aa', '#00acc1', '#fdd835', '#212121'];
  const passo = (h - 0.2) / niveis;
  for (let i = 0; i < niveis; i++) {
    const y = 0.06 + i * passo; k.cx('#eceff1', w - 0.06, 0.03, prof, 0, y, prof / 2).cx('#fdd835', w - 0.06, 0.04, 0.005, 0, y - 0.005, prof + 0.003);
    let x = -w / 2 + 0.08;
    while (x < w / 2 - 0.2) {
      const bw = 0.16 + rnd() * 0.24; const bh = Math.min(passo - 0.08, 0.16 + rnd() * 0.24); if (x + bw > w / 2 - 0.06) break;
      const n = 1 + Math.floor(rnd() * 2); for (let j = 0; j < n && bh * (j + 1) < passo - 0.05; j++) caixaProduto(k, x + bw / 2, y + 0.03 + j * bh, prof / 2 + 0.02, bw, bh, 0.3, CORES[Math.floor(rnd() * CORES.length)]);
      x += bw + 0.03;
    }
  }
}
// celular num suporte de acrílico, tela acesa (base em y, frente para +z)
function celularExposto(k, x, y, z, tela, giro = 0) {
  k.em(x, y, z, giro, (q) => q.cx('#e0f7fa', 0.1, 0.02, 0.1, 0, 0, 0, { liso: true }).cx('#e0f7fa', 0.02, 0.1, 0.02, 0, 0.02, -0.03, { liso: true })
    .cx('#fdd835', 0.06, 0.035, 0.004, 0, 0.0, 0.052)); // etiqueta de preço
}
// ilha de exposição (frente para +z, base no chão): móvel branco com tampo de madeira, faixa azul e luz embaixo
function ilhaExposicao(k, w = 1.7, d = 0.85) {
  k.cx('#fafafa', w, 0.82, d, 0, 0.06, 0).cx('#37474f', w - 0.06, 0.06, d - 0.06, 0, 0, 0).cx('#b98a56', w + 0.04, 0.05, d + 0.04, 0, 0.87, 0);
  k.cx('#1e88e5', w + 0.005, 0.1, d + 0.005, 0, 0.62, 0).cx('#fdd835', 0.22, 0.22, 0.005, 0, 0.3, d / 2 + 0.003);
  k.cx('#b3e5fc', w - 0.1, 0.012, d - 0.1, 0, 0.055, 0, { brilho: 1.0 });
}
// placa de promoção com o sinal de % (base em y, frente para +z)
function placaPorcento(k, x, y, z, s = 1, fundo = '#fdd835', cor = '#e53935', giro = 0) {
  k.em(x, y, z, giro, (q) => { q.cil(fundo, 0.32 * s, 0.025, 0, 0.32 * s, 0, { meio: true, rx: 90, lados: 12 });
    q.cx(cor, 0.05 * s, 0.42 * s, 0.01, 0, 0.11 * s, 0.015, { rz: -35 }).cil(cor, 0.065 * s, 0.01, -0.1 * s, 0.44 * s, 0.015, { meio: true, rx: 90, lados: 10 }).cil(cor, 0.065 * s, 0.01, 0.1 * s, 0.2 * s, 0.015, { meio: true, rx: 90, lados: 10 })
      .cil(fundo, 0.028 * s, 0.012, -0.1 * s, 0.44 * s, 0.017, { meio: true, rx: 90, lados: 8 }).cil(fundo, 0.028 * s, 0.012, 0.1 * s, 0.2 * s, 0.017, { meio: true, rx: 90, lados: 8 }); });
}
function extrasLoja(g, P, c, naP, ctx) {
  const rnd = sorteio(53); const k = kits(g, P, naP, ctx);
  const zt = -5;
  // parede de trás: paredão de TVs acesas em duas fileiras sobre as TVs da estante e letreiro no alto
  const TELAS = ['#1e88e5', '#00acc1', '#8e24aa', '#fb8c00'];
  k.tras.marca(ctx, 'paredao_tvs', (t) => [-4.6, -2.9, -1.2, 0.5].forEach((x, i) => { telaParede(t, x, 1.62, zt + 0.03, 1.4, 0.7, TELAS[i], i); telaParede(t, x, 2.4, zt + 0.03, 1.4, 0.7, TELAS[(i + 2) % 4], (i + 2) % 4); }));
  k.tras.cx('#e53935', 6.9, 0.26, 0.06, -2.05, 3.12, zt + 0.03).cx('#fdd835', 6.9, 0.04, 0.07, -2.05, 3.1, zt + 0.035);
  for (let i = 0; i < 9; i++) k.tras.cx('#ffffff', 0.34, 0.1, 0.01, -5.1 + i * 0.76, 3.2, zt + 0.065); // "letras" do letreiro
  k.tras.cx('#1565c0', 2.7, 0.3, 0.05, 3.2, 2.55, zt + 0.03).cx('#ffffff', 2.3, 0.06, 0.01, 3.2, 2.67, zt + 0.06); // faixa das geladeiras
  // parede esquerda: estantes de caixas de produtos dos dois lados da impressora 3D
  k.esq.objeto(ctx, -6, -2.0, 90, (q) => estanteProdutos(q, rnd, 2.6), 'estante_produtos');
  k.esq.objeto(ctx, -6, 1.9, 90, (q) => estanteProdutos(q, rnd, 2.6), 'estante_produtos');
  // ilhas de exposição com celulares nos suportes, preços e cabos de segurança
  k.chao.objeto(ctx, -2.4, -2.1, 0, (q) => ilhaExposicao(q), 'ilha_exposicao');
  k.chao.objeto(ctx, 0.6, -2.1, 0, (q) => ilhaExposicao(q), 'ilha_exposicao');
  for (const x of [-2.45,-2.28,-1.95,-1.78,.48,.66]) celularExposto(k.chao,x,.92,-1.83);
  for (const [x, z] of [[-3.13, -2.48], [-1.66, -2.48], [-0.12, -2.48], [1.33, -2.48]]) placaPorcento(k.chao, x, 0.92, z, 0.35);
  // meio: pedestal com o celular em destaque, pilha de TVs na caixa e totem de oferta
  k.chao.objeto(ctx, -2.45, -0.4, 0, (q) => { q.cil('#fafafa', 0.32, 0.95, 0, 0, 0, { lados: 12 }).cil('#1e88e5', 0.33, 0.08, 0, 0.75, 0, { lados: 12 }).cil('#e0f7fa', 0.22, 0.3, 0, 0.95, 0, { lados: 12, liso: true, r2: 0.2 });
    q.cx('#212121', 0.12, 0.24, 0.015, 0, 0.98, 0, { rx: -10 }).cx('#ff4081', 0.105, 0.21, 0.004, 0, 0.995, 0.01, { rx: -10, brilho: 1.0 }); }, 'pedestal');
  k.chao.objeto(ctx, 2.15, -0.6, -15, (q) => { for (let i = 2; i >= 0; i--) caixaProduto(q, i * 0.16, 0, 0.2 - i * 0.2, 1.0, 0.75 + i * 0.12, 0.16, TELAS[i], 0, ['#4fc3f7', '#81c784', '#ffb74d'][i]); }, 'tvs_na_caixa');
  k.chao.objeto(ctx, 2.75, 0.35, -25, (q) => { q.cx('#37474f', 0.4, 0.04, 0.3, 0, 0, 0).cx('#fdd835', 0.62, 1.5, 0.04, 0, 0.04, 0); placaPorcento(q, 0, 0.75, 0.025, 0.9, '#e53935', '#ffffff'); });
  // chão: adesivo de oferta e faixa até o caixa
  k.chao.cil('#fdd835', 0.75, 0.006, 0, 0.006, 1.75, { lados: 16 }).cil('#e53935', 0.62, 0.006, 0, 0.008, 1.75, { lados: 16 }).cx('#fdd835', 0.1, 0.006, 0.78, 0, 0.012, 1.75, { ry: -45 })
    .cil('#fdd835', 0.12, 0.006, -0.24, 0.012, 1.51, { lados: 12 }).cil('#fdd835', 0.12, 0.006, 0.24, 0.012, 1.99, { lados: 12 });
  // teto: luminárias e placas de oferta penduradas
  for (const [x, z] of [[-3, -3.2], [0, -3.2], [3, -3.2], [-3, -0.6], [0, -0.6], [3, -0.6]]) painelTeto(k.teto, x, z, 3.4, 1.5, 0.3);
  for (const x of [-1.9, 1.9]) { k.teto.cil('#9e9e9e', 0.005, 0.55, x - 0.25, 2.85, 0.3, { lados: 3 }).cil('#9e9e9e', 0.005, 0.55, x + 0.25, 2.85, 0.3, { lados: 3 }); placaPorcento(k.teto, x, 2.35, 0.3, 0.8); }
  k.fechar('loja');
}

// ---------- sala de reunião ----------
// caneca (base em y), bloco de anotações com caneta e copo d'água
function caneca(k, x, y, z, cor) { k.cil(cor, 0.042, 0.1, x, y, z, { lados: 10 }).cil('#4e342e', 0.036, 0.004, x, y + 0.09, z, { lados: 10 }).cx(cor, 0.015, 0.06, 0.012, x + 0.05, y + 0.02, z); }
function bloco(k, x, y, z, giro = 0) {
  k.em(x, y, z, giro, (q) => { q.cx('#fffde7', 0.2, 0.012, 0.28, 0, 0, 0).cx('#1565c0', 0.2, 0.014, 0.03, 0, 0, -0.125);
    for (let i = 0; i < 5; i++) q.cx('#b0bec5', 0.15, 0.002, 0.006, 0, 0.012, -0.08 + i * 0.04);
    q.cil('#263238', 0.006, 0.15, 0.13, 0.006, 0, { meio: true, rx: 90, lados: 5 }); });
}
// quadro branco de parede (frente para +z, em z = 0): moldura de alumínio, desenho de fluxograma, post-its e bandeja de pincéis
function quadroBranco(k, w = 2.6, h = 1.3, y0 = 0.95) {
  k.cx('#b0bec5', w + 0.06, h + 0.06, 0.03, 0, y0 - 0.03, 0.015, { liso: true }).cx('#ffffff', w, h, 0.012, 0, y0, 0.036);
  const z = 0.045;
  [[-0.85, 0.85, '#1e88e5'], [-0.1, 0.95, '#e53935'], [0.65, 0.7, '#43a047']].forEach(([x, y, c]) => { k.cx(c, 0.42, 0.24, 0.003, x, y0 + y - 0.12, z).cx('#ffffff', 0.36, 0.18, 0.003, x, y0 + y - 0.09, z + 0.001); });
  k.cx('#37474f', 0.33, 0.015, 0.003, -0.47, y0 + 0.85, z).cx('#37474f', 0.33, 0.015, 0.003, 0.28, y0 + 0.78, z, { rz: -12 });
  for (let i = 0; i < 4; i++) k.cx('#37474f', 0.5 - i * 0.1, 0.012, 0.003, -0.75, y0 + 0.45 - i * 0.08, z); // texto
  const POST = ['#fff176', '#f48fb1', '#80deea', '#aed581', '#ffcc80'];
  for (let i = 0; i < 6; i++) k.cx(POST[i % 5], 0.13, 0.13, 0.004, 0.42 + (i % 3) * 0.17, y0 + 0.12 + Math.floor(i / 3) * 0.17, z, { rz: (i % 2 ? 4 : -5) });
  k.cx('#90a4ae', w * 0.6, 0.03, 0.07, -w * 0.15, y0 - 0.06, 0.05, { liso: true });
  ['#e53935', '#1e88e5', '#212121'].forEach((c, i) => k.cil(c, 0.012, 0.13, -0.5 + i * 0.16, y0 - 0.012, 0.06, { meio: true, rz: 90, lados: 6 }));
}
// telão de apresentação (frente para +z, base em y): gráfico de barras subindo e linha de meta
function telao(k, x, y, z, w = 1.9, h = 1.0) {
  k.cx('#212121', w, h, 0.06, x, y, z).cx('#eceff1', w - 0.08, h - 0.08, 0.005, x, y + 0.04, z + 0.031, { brilho: 0.55 });
  const zi = z + 0.036; const cores = ['#1e88e5', '#1e88e5', '#43a047', '#1e88e5', '#43a047', '#fb8c00'];
  cores.forEach((c, i) => k.cx(c, 0.16, 0.14 + i * 0.1, 0.004, x - w / 2 + 0.3 + i * 0.25, y + 0.14, zi, { brilho: 0.7 }));
  k.cx('#e53935', w - 0.3, 0.018, 0.004, x, y + 0.72, zi + 0.001, { brilho: 0.7 }).cx('#37474f', w - 0.3, 0.012, 0.004, x, y + 0.12, zi + 0.001);
  k.cx('#37474f', 0.6, 0.04, 0.004, x - w / 2 + 0.45, y + h - 0.17, zi);
}
// cavalete com bloco de papel (flip chart), frente para +z
function flipChart(k) {
  for (const s of [-1, 1]) k.cx('#78909c', 0.03, 1.85, 0.03, s * 0.3, 0, 0.12, { rz: -s * 3, liso: true });
  k.cx('#78909c', 0.03, 1.6, 0.03, 0, 0, -0.4, { rx: 14, liso: true });
  k.cx('#78909c', 0.7, 0.05, 0.08, 0, 0.92, 0.15, { liso: true });
  k.cx('#fafafa', 0.68, 0.9, 0.02, 0, 0.97, 0.12).cx('#37474f', 0.7, 0.05, 0.04, 0, 1.86, 0.06);
  k.em(0, 0, 0.14, 0, (q) => { q.cx('#e53935', 0.012, 0.3, 0.004, -0.14, 1.32, 0, { rz: -50 }).cx('#e53935', 0.012, 0.25, 0.004, 0.05, 1.37, 0, { rz: 35 }).cx('#e53935', 0.012, 0.3, 0.004, 0.18, 1.34, 0, { rz: -40 });
    q.cx('#1e88e5', 0.4, 0.014, 0.004, 0, 1.68, 0).cx('#37474f', 0.012, 0.42, 0.004, -0.25, 1.15, 0).cx('#37474f', 0.5, 0.012, 0.004, 0, 1.15, 0);
    for (let i = 0; i < 3; i++) q.cx('#43a047', 0.25 - i * 0.05, 0.012, 0.004, -0.08, 1.06 - i * 0.05, 0); });
}
// quadro de parede (frente para +z, em z = 0): moldura e um pôster de formas simples
function poster(k, x, y, w, h, fundo, formas) {
  k.cx('#263238', w + 0.06, h + 0.06, 0.03, x, y - 0.03, 0.015).cx(fundo, w, h, 0.005, x, y, 0.032);
  for (const [c, fx, fy, fw, fh] of formas) k.cx(c, w * fw, h * fh, 0.004, x + w * fx, y + h * fy, 0.036);
}
function extrasReuniao(g, P, c, naP, ctx) {
  const k = kits(g, P, naP, ctx);
  c(g, '#546e7a', 7.0, 0.012, 5.2, 0, 0, -1.0); // carpete
  // parede de trás: painel de ripas de madeira, telão com o gráfico e pôsteres
  k.tras.marca(ctx, 'painel_ripas', (t) => { t.cx('#3e2723', 2.9, 2.45, 0.02, 0, 0.3, -3.99); for (let i = 0; i < 25; i++) t.cx(i % 2 ? '#a1784f' : '#b98a56', 0.07, 2.45, 0.03, -1.38 + i * 0.115, 0.3, -3.965); });
  k.tras.marca(ctx, 'telao', (t) => telao(t, 0, 1.5, -3.91, 2.0, 1.05));
  k.tras.em(0, 0, -4, 0, (q) => { poster(q, -4.25, 1.45, 0.7, 0.95, '#ffcc80', [['#e53935', 0, 0.55, 0.5, 0.3], ['#ffffff', 0, 0.2, 0.6, 0.06], ['#ffffff', 0, 0.1, 0.4, 0.05]]);
    poster(q, 4.4, 1.45, 0.7, 0.95, '#b3e5fc', [['#1565c0', -0.15, 0.15, 0.12, 0.3], ['#1565c0', 0, 0.15, 0.12, 0.5], ['#43a047', 0.15, 0.15, 0.12, 0.7]]);
    q.cx('#fafafa', 1.2, 0.36, 0.03, 2.5, 2.25, 0.015).cx('#1565c0', 0.26, 0.26, 0.01, 2.05, 2.3, 0.035).cx('#37474f', 0.7, 0.07, 0.01, 2.65, 2.4, 0.035).cx('#90a4ae', 0.55, 0.04, 0.01, 2.6, 2.31, 0.035); }); // logo da empresa
  // parede esquerda: quadro branco com fluxograma e post-its
  k.esq.marca(ctx, 'quadro_branco', (t) => t.em(-5, 0, -0.9, 90, (q) => quadroBranco(q, 2.8, 1.3, 0.95)));
  // mesa: blocos, canetas, canecas, copos e um vasinho de suculentas
  for (const [x, z, giro] of [[0, -1.05, 0], [-1.25, -2.0, 180], [0.02, -2.0, 180], [1.42, -1.5, 90]]) bloco(k.chao, x, 0.76, z, giro);
  [[-0.6, -1.0, '#e53935'], [0.45, -1.02, '#1e88e5'], [0.3, -2.02, '#fafafa'], [-1.45, -1.5, '#43a047'], [-0.7, -2.0, '#fdd835']].forEach(([x, z, cor]) => caneca(k.chao, x, 0.76, z, cor));
  k.chao.cx('#eceff1', 0.22, 0.08, 0.12, -0.25, 0.76, -1.85).esf('#66bb6a', 0.04, -0.31, 0.87, -1.85, { lados: 6, aneis: 4 }).esf('#81c784', 0.04, -0.24, 0.88, -1.85, { lados: 6, aneis: 4 }).esf('#4caf50', 0.035, -0.17, 0.86, -1.85, { lados: 6, aneis: 4 });
  // meio: flip chart virado para a mesa
  k.chao.objeto(ctx, 2.45, -0.3, -25, (q) => flipChart(q), 'flip_chart');
  // teto: pendente linear comprido sobre a mesa e painéis
  k.teto.marca(ctx, 'pendente_linear', (t) => { for (const x of [-1.2, 1.2]) t.cil('#9e9e9e', 0.006, 0.5, x, 2.7, -1.5, { lados: 3 });
    t.cx('#eceff1', 2.8, 0.06, 0.14, 0, 2.64, -1.5).cx('#fff8e1', 2.7, 0.01, 0.1, 0, 2.635, -1.5, { brilho: 1.5 }); });
  for (const [x, z] of [[-3, -2.2], [3, -2.2], [-3, 1.2], [3, 1.2]]) painelTeto(k.teto, x, z, 3.2, 0.6, 0.6);
  k.fechar('reuniao');
}

// ---------- sala de servidores ----------
// ar-condicionado de precisão de piso (frente para +z, base no chão): grade, visor aceso, venezianas
function arPrecisao(k, w = 1.1, h = 2.1, d = 0.8) {
  k.cx('#eceff1', w, h, d, 0, 0, 0).cx('#cfd8dc', w + 0.02, 0.08, d + 0.02, 0, 0, 0).cx('#1565c0', w + 0.01, 0.06, d + 0.01, 0, h - 0.18, 0);
  for (let i = 0; i < 9; i++) k.cx('#90a4ae', w - 0.16, 0.04, 0.01, 0, h * 0.52 + i * 0.075, d / 2 + 0.005);
  for (let i = 0; i < 6; i++) k.cx('#78909c', w - 0.16, 0.035, 0.01, 0, 0.18 + i * 0.07, d / 2 + 0.005);
  k.cx('#263238', 0.36, 0.2, 0.01, -w / 2 + 0.3, h * 0.34, d / 2 + 0.005).cx('#00e676', 0.3, 0.07, 0.004, -w / 2 + 0.3, h * 0.34 + 0.1, d / 2 + 0.011, { brilho: 1.2 })
    .cx('#00e5ff', 0.14, 0.04, 0.004, -w / 2 + 0.23, h * 0.34 + 0.04, d / 2 + 0.011, { brilho: 1.2 });
  k.cx('#78909c', 0.12, 0.05, 0.01, w / 2 - 0.2, h * 0.38, d / 2 + 0.005).cx('#43a047', 0.04, 0.04, 0.004, w / 2 - 0.12, h * 0.38 + 0.005, d / 2 + 0.012, { brilho: 1.2 });
}
// carrinho com monitor e teclado (comprido em x local)
function carrinhoTerminal(k) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cx('#37474f', 0.03, 0.9, 0.03, sx * 0.3, 0.06, sz * 0.22).esf('#212121', 0.03, sx * 0.3, 0.03, sz * 0.22, { lados: 6, aneis: 4 });
  k.cx('#455a64', 0.66, 0.03, 0.5, 0, 0.3, 0).cx('#455a64', 0.66, 0.03, 0.5, 0, 0.94, 0);
  k.cx('#212121', 0.08, 0.06, 0.08, 0, 0.97, -0.12).cx('#212121', 0.03, 0.22, 0.03, 0, 1.0, -0.12).cx('#212121', 0.55, 0.36, 0.04, 0, 1.15, -0.12);
  k.cx('#0d1b2a', 0.5, 0.31, 0.004, 0, 1.175, -0.098, { brilho: 0.6 });
  for (let i = 0; i < 5; i++) k.cx('#00e676', 0.12 + (i * 53 % 7) * 0.04, 0.018, 0.004, -0.18 + (i * 53 % 7) * 0.02, 1.43 - i * 0.05, -0.095, { brilho: 1.2 });
  k.cx('#263238', 0.42, 0.02, 0.14, 0, 0.97, 0.1, { rx: 4 }).cx('#37474f', 0.4, 0.004, 0.12, 0, 0.99, 0.1, { rx: 4 });
  k.cx('#1565c0', 0.4, 0.24, 0.3, 0, 0.33, 0).cx('#fafafa', 0.3, 0.06, 0.004, 0, 0.42, 0.152); // caixa de peças embaixo
}
// placa de aviso triangular amarela com raio (frente para +z)
function placaRaio(k, x, y, z, s = 1) {
  k.cil('#fdd835', 0.17 * s, 0.01, x, y, z, { meio: true, rx: -90, lados: 3 }).cil('#212121', 0.13 * s, 0.006, x, y, z + 0.006, { meio: true, rx: -90, lados: 3 }).cil('#fdd835', 0.1 * s, 0.006, x, y, z + 0.009, { meio: true, rx: -90, lados: 3 });
  k.cx('#212121', 0.02 * s, 0.09 * s, 0.004, x - 0.01 * s, y - 0.01 * s, z + 0.013, { rz: -25 }).cx('#212121', 0.02 * s, 0.09 * s, 0.004, x + 0.01 * s, y - 0.09 * s, z + 0.013, { rz: -25 });
}
function extrasServidores(g, P, c, naP, ctx) {
  const rnd = sorteio(29); const k = kits(g, P, naP, ctx);
  const X = [-3.6, -2.75, -1.9, -1.05, -0.2, 0.65];
  // fileira do fundo inteira e as pontas da fileira da frente: racks parados, instanciados (4 desenhos por fileira)
  racks(g, X.map((x) => [x, -3.99]), ctx, (m) => naP(P, 'tras', m));
  racks(g, X.filter((x) => x !== -1.9 && x !== -1.05).map((x) => [x, -1.6]), ctx);
  inst(g, '#fdd835', [5.2, 0.08, 0.3], [-3.99, -1.6].map((z) => [-1.475, 2.45, z])); // eletrocalhas
  inst(g, '#757575', [0.03, 0.67, 0.03], [-3.99, -1.6].flatMap((z) => [-3.8, -1.5, 0.8].map((x) => [x, 2.53, z]))); // tirantes até o teto
  // cabos coloridos dentro das eletrocalhas e faixas de LED no alto dos racks
  for (const z of [-3.99, -1.6]) {
    ['#1e88e5', '#e53935', '#43a047', '#ff9800'].forEach((cor, i) => k.chao.cx(cor, 5.0, 0.045, 0.055, -1.475, 2.53, z - 0.09 + i * 0.06));
    k.chao.cx('#00e5ff', X.length * 0.85 - 0.15, 0.02, 0.02, -1.475, 2.0, z + 0.46, { brilho: 1.4 });
    for (const x of X) ['#1e88e5', '#fdd835', '#e53935'].forEach((cor, i) => k.chao.cx(cor, 0.025, 0.45, 0.025, x - 0.18 + i * 0.05, 2.0, z + 0.05 + i * 0.04)); // cabos rack → eletrocalha
  }
  // piso elevado: placas perfuradas no corredor frio, faixa de luz no chão e uma placa levantada mostrando os cabos
  for (const [x, z] of [...X.map((x) => [x, -2.8]), ...X.filter((x) => x !== -1.05).map((x) => [x, -0.78])]) { k.chao.cx('#78909c', 0.58, 0.008, 0.58, x, 0.008, z); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) k.chao.cx('#37474f', 0.05, 0.004, 0.05, x - 0.2 + i * 0.1, 0.015, z - 0.2 + j * 0.1); }
  for (const z of [-3.45, -1.08]) k.chao.cx('#00e5ff', 4.9, 0.006, 0.03, -1.475, 0.008, z, { brilho: 1.0 });
  k.chao.objeto(ctx, -1.05, -0.78, 0, (q) => { q.cx('#111111', 0.6, 0.008, 0.6, 0, 0.006, 0);
    ['#1e88e5', '#fdd835', '#e53935', '#43a047'].forEach((cor, i) => q.cx(cor, 0.6, 0.03, 0.04, 0, 0.012, -0.2 + i * 0.12, { ry: i * 6 }));
    q.em(0.1, 0, 0.7, 15, (t) => { t.cx('#cfd8dc', 0.6, 0.035, 0.6, 0, 0, 0); for (const sx of [-0.13, 0.13]) t.cil('#455a64', 0.06, 0.03, sx, 0.035, 0, { lados: 8 }); t.cx('#ff7043', 0.36, 0.04, 0.05, 0, 0.065, 0).cx('#ff7043', 0.04, 0.08, 0.05, -0.16, 0.065, 0).cx('#ff7043', 0.04, 0.08, 0.05, 0.16, 0.065, 0); }); }, 'piso_levantado'); // placa tirada e ventosa
  // ar-condicionado de precisão no canto e caixas de servidores novos
  k.tras.objeto(ctx, -4.6, -4.08, 0, (q) => arPrecisao(q), 'ar_precisao');
  k.dir.objeto(ctx, 5.05, -2.75, -90, (q) => arPrecisao(q, 1.4, 2.0, 0.75), 'ar_precisao');
  k.chao.objeto(ctx, -2.75, -0.2, 20, (q) => { for (let i = 0; i < 3; i++) q.cx('#d7ccc8', 0.62, 0.2, 0.5, 0, i * 0.2, (i % 2) * 0.03).cx('#1565c0', 0.3, 0.06, 0.004, 0, i * 0.2 + 0.07, 0.252 + (i % 2) * 0.03);
    for (const x of [0.33, 0.6]) q.cil('#8d6e63', 0.18, 0.03, x, 0.18, 0.1, { meio: true, rz: 90, lados: 10 });
    q.cil('#1e88e5', 0.13, 0.24, 0.465, 0.18, 0.1, { meio: true, rz: 90, lados: 10 }); }); // carretel de cabo
  k.chao.objeto(ctx, 2.45, -0.45, -20, (q) => carrinhoTerminal(q), 'carrinho_terminal');
  // paredes: avisos, termômetro aceso e o letreiro da sala
  k.tras.em(0, 0, -4.5, 0, (q) => { q.cx('#212121', 0.5, 0.26, 0.04, 3.4, 2.0, 0.02).cx('#00e676', 0.36, 0.1, 0.005, 3.4, 2.12, 0.042, { brilho: 1.3 }).cx('#ffab40', 0.2, 0.05, 0.005, 3.35, 2.04, 0.042, { brilho: 1.3 });
    placaRaio(q, 4.5, 2.35, 0.005, 1.3); placaRaio(q, 1.75, 1.55, 0.005, 1);
    q.cx('#0d47a1', 1.5, 0.4, 0.04, 2.05, 2.25, 0.02).cx('#ffffff', 0.25, 0.25, 0.01, 1.5, 2.33, 0.045).cx('#ffffff', 0.8, 0.07, 0.01, 2.25, 2.45, 0.045).cx('#90caf9', 0.6, 0.05, 0.01, 2.15, 2.34, 0.045); });
  k.esq.em(-5.5, 0, 0, 90, (q) => { placaRaio(q, 2.3, 1.75, 0.005, 1.2); q.cil('#e53935', 0.17, 0.012, 1.6, 1.75, 0.006, { meio: true, rx: 90, lados: 14 }).cil('#ffffff', 0.13, 0.012, 1.6, 1.75, 0.009, { meio: true, rx: 90, lados: 14 }).cx('#e53935', 0.26, 0.03, 0.01, 1.6, 1.735, 0.016, { rz: 45 }); });
  // teto: painéis de luz fria
  for (const [x, z] of [[-3.2, -2.8], [-0.4, -2.8], [2.4, -2.8], [-3.2, 0.4], [-0.4, 0.4], [2.4, 0.4]]) painelTeto(k.teto, x, z, 3.2, 1.3, 0.28, '#e3f2fd');
  k.fechar('servidores');
}
const TAB = {
  sala_de_jantar: [10, 8, 3.2, '#fdf3e1', '#a1887f', 'madeira', [['tapete', [0, -1], 0], ['mesa_jantar', [0, -1], 0], ['lustre', [0, -1], 0, { altura: 3.2 }, 'teto'],
    ['cristaleira', [-4.5, -1.2], 90, {}, 'esq'], ['rack', [4.55, -0.8], -90, { principal: '#bcaaa4' }, 'dir'], ['vaso_ceramica', [4.55, 0.5, -1.3], 0], ['fruteira', [4.55, 0.5, -0.2], 0],
    ['quadro', [0, 1.7, -3.9], 0, {}, 'tras'], ['planta_vaso', [-4.3, -3.4], 0], ['luminaria_chao', [4.3, 2.2], 0]]],
  home_office: [9, 8, 3, '#e8eaf6', '#b98a56', 'madeira', [['tapete', [0, -1.6], 0], ['mesa_madeira', [0, -3.0], 0], ['notebook', [-0.35, 0.77, -3.0], 0], ['monitor', [0.4, 0.77, -3.2], 0],
    ['cadeira_escritorio', [0, -2.1], 180], ['estante_madeira', [-4.1, -1.6], 90, {}, 'esq'], ['arquivo_aco', [4.05, -3.1], -90], ['impressora', [4.05, 1.32, -3.1], -90],
    ['quadro_avisos', [2.2, -3.6], 0], ['triturador_papel', [1.15, -3.6], 0], ['luminaria_chao', [-1.6, -3.4], 0], ['pufe', [-2.4, 1.2], 0], ['planta_vaso', [3.9, 2.8], 0]]],
  consultorio_dentista: [10, 8, 3.2, '#e0f7fa', '#e8eef2', 'azulejo', [['cadeira_dentista', [0.6, -1.2], 0], ['banqueta_preto', [1.7, -1.6], 0], ['pia', [4.4, -2.2], -90, {}, 'dir'],
    ['armario_branco', [-4.4, -2.4], 90, {}, 'esq'], ['mesa_branco', [-2.4, -3.3], 0], ['computador', [-2.6, 0.77, -3.4], 0], ['cadeira_preto', [-2.4, -2.4], 180],
    ['cesto_lixo_banheiro', [3.2, -3.5], 0], ['cadeira_branco', [-3.4, 2.4], 90], ['cadeira_branco', [-3.4, 1.6], 90], ['quadro', [1.5, 1.7, -3.9], 0, {}, 'tras'], ['planta_vaso', [4.4, 3.2], 0]]],
  sala_de_jogos: [11, 9, 3.2, '#ede7f6', '#6d4c41', 'madeira', [['tapete', [0, -1], 0], ['mesa_sinuca', [-0.6, -1], 0], ['lustre', [-0.6, -1], 0, { altura: 3.2 }, 'teto'],
    ...fila('fliperama', [-1.4, -0.4], -4.1, 0, {}), ['fliperama', [0.4, -4.1], 0, { principal: '#c62828' }], ['tv', [3.6, -4.2], 0, {}, 'tras'], ['puff', [3.0, -2.4], 0], ['pufe', [4.2, -2.4], 0],
    ['sofa_madeira', [4.3, 1.4], -90, {}, 'dir'], ['estante_madeira', [-5.1, 0.6], 90, {}, 'esq'], ['luminaria_chao', [-5, 3.4], 0], ['quadro', [-3.6, 1.7, -4.4], 0, {}, 'tras']]],
  quarto_casal: [10, 8, 3, '#fce4ec', '#b98a56', 'madeira', [['tapete', [0, -0.6], 0], ['cama_madeira', [0, -2.85], 0], ['criado_mudo_madeira', [-1.15, -3.6], 0], ['criado_mudo_madeira', [1.15, -3.6], 0],
    ['guarda_roupa', [-4.6, -0.5], 90, {}, 'esq'], ['penteadeira', [4.7, -1.2], -90, {}, 'dir'], ['pufe', [3.9, -1.2], 0, { principal: '#f8bbd0' }], ['quadro', [0, 1.9, -3.9], 0, {}, 'tras'],
    ['cesto_roupa', [-4.3, 3], 0], ['luminaria_chao', [-2.2, -3.5], 0], ['planta_vaso', [4.4, 3.2], 0]]],
  mercadinho: [12, 10, 3.4, '#fffde7', '#e8eef2', 'azulejo', [...fila('prateleira_mercado', [-4.2, -1.9, 0.4], -1.2, 0), ...fila('geladeira', [2.6, 3.5, 4.4], -4.5, 0),
    ['balcao', [3.6, 2.8], 0], ['caixa_registradora', [4.5, 1.1, 2.8], 180], ['carrinho_compras', [-0.8, 3], 30], ['caixa_papelao', [5.5, -1.6], 0], ['caixa_papelao', [5.5, -1.6 + 0.45], 20],
    ['caixa_madeira', [2.2, -1.2], 0], ['lixeira_coleta', [-4.6, 4.1], 0], ['vaso_jardim', [5.4, 4.3], 0]],
    (g2, P, c, naP) => { naP(P, 'tras', c(g2, '#e53935', 10, 0.5, 0.12, 0, 2.7, -4.92)); }],
  // V7.1: mais seis cômodos (o 9º item são as opções do cômodo: azulejo, janelas)
  cozinha_restaurante: [12, 9, 3.4, '#fafafa', '#b5654f', 'azulejo', [
    ['forno', [-5.45, -4.13], 0, { aceso: true }, 'tras'], ['forno', [-4.6, -4.13], 0, { aceso: false }, 'tras'], ['fogao', [-3.45, -4.115], 0, { acesas: 3 }],
    ['fogao', [-2.65, -4.115], 0, { acesas: 0 }], ['panela', [-3.53, 0.88, -4.1], 0, { tamanho: 0.4 }], ['panela_pressao', [-2.65, 0.88, -4.14], 0],
    ['mesa', [-0.3, -4.09], 0, { largura: 3.3, profundidade: 0.7, altura: 0.9, cor: '#b0bec5' }], ['frigideira', [-1.5, 0.9, -4.05], 0],
    ['tabua_corte', [-0.6, 0.9, -4.02], 0], ['liquidificador', [0.15, 0.9, -4.12], 0, { ligado: false }], ['batedeira', [0.75, 0.9, -4.1], 0],
    ['porta_temperos', [-0.95, 0.9, -4.3], 0], ['pia', [2.15, -4.13], 0, { largura: 1.4 }], ['lava_loucas', [3.2, -4.14], 0],
    ['escorredor_louca', [3.2, 0.85, -4.15], 0], ['geladeira', [4.35, -4.09], 0, { cor: '#cfd8dc' }, 'tras'],
    ['geladeira', [5.3, -4.09], 0, { cor: '#cfd8dc' }, 'tras'], ['prateleira_mercado', [-5.465, -1.95], 0, { comprimento: 2.6, seed: 7 }, 'esq'],
    ['freezer_mercado', [-5.53, 1.25], 90, { comprimento: 1.6 }, 'esq'], ['caixa_papelao', [-5.6, 2.95], 0], ['caixa_papelao', [-5.6, 0.354, 2.95], 15],
    ['saco_arroz', [-5.75, 3.35], 90], ['saco_arroz', [-5.75, 3.75], 90], ['extintor', [-5.86, 4.2], 90],
    ['balcao', [5.54, 0], -90, { largura: 2.2, cor: '#90a4ae', tampo: '#eceff1', texto: '' }], ['prato', [5.52, 1.1, -0.65], 0], ['prato', [5.52, 1.1, 0], 0],
    ['prato', [5.52, 1.1, 0.65], 0], ['lixeira_cozinha', [5.805, -2.9], -90], ['cesto_lixo_banheiro', [5.815, -3.4], -90],
    ['quadro_avisos', [5.765, 3.7], -90, {}, 'dir'], ['mesa', [0, -1.75], 0, { largura: 2.4, profundidade: 1, altura: 0.9, cor: '#b0bec5' }],
    ['panela', [-0.7, 0.9, -1.75], 0, { tamanho: 0.45, conteudo: '#ffb74d' }], ['jarra', [0.25, 0.9, -2.0], 0], ['talheres', [0.75, 0.9, -1.55], 0],
    ['prato', [0.95, 0.9, -2.0], 0], ['tabua_corte', [0.2, 0.9, -1.55], 0], ['relogio_parede', [4.82, -4.47], 0, { altura: 2.35 }, 'tras'],
    ['chaleira', [-0.9, 1.685, -4.33], 0, { escala: 1.5 }, 'tras'], ['panela', [0.3, 1.685, -4.33], 0, { tamanho: 0.3, conteudo: '#90a4ae' }, 'tras']],
    extrasCozinha, { azulejo: '#b2dfdb', janelas: ['dir'] }],
  loja_eletronicos: [12, 10, 3.4, '#f5f5f5', '#e0e0e0', 'azulejo', [
    ['tv', [-4.6, -4.715], 0, { leve: true, texto: '4K', cor: '#1565c0' }, 'tras'], ['tv', [-2.9, -4.715], 0, { leve: true, texto: 'OFERTA', cor: '#c62828' }, 'tras'],
    ['tv', [-1.2, -4.715], 0, { leve: true, texto: '', cor: '#00897b' }, 'tras'], ['tv', [0.5, -4.715], 0, { leve: true, texto: 'SMART', cor: '#6a1b9a' }, 'tras'],
    ['geladeira', [2.3, -4.59], 0, {}, 'tras'], ['geladeira', [3.2, -4.59], 0, { cor: '#90a4ae' }, 'tras'],
    ['geladeira', [4.1, -4.59], 0, { cor: '#37474f' }, 'tras'], ['camera', [-5.5, -4.87], 0, {}, 'tras'],
    ['maquina_lavar', [5.64, -3.6], -90, { ligada: false }], ['maquina_lavar', [5.64, -2.9], -90, { ligada: false }],
    ['maquina_lavar', [5.64, -2.2], -90, { ligada: false }], ['micro_ondas', [5.64, 0.85, -3.6], -90, { ligado: false }],
    ['micro_ondas', [5.64, 0.85, -2.9], -90, { ligado: false }], ['microondas', [5.64, 0.85, -2.2], -90],
    ['ventilador', [5.7, -1], -90, { cor: '#263238' }, 'dir'], ['aspirador', [5.85, 0.15], -90],
    ['balcao', [5.54, 2.9], -90, { largura: 2, cor: '#1565c0', tampo: '#eceff1', texto: 'CAIXA' }], ['caixa_registradora', [5.5, 1.1, 3.45], -90],
    ['celular', [5.5, 1.1, 2.4], -90, { leve: true, tamanho: 0.2, cor: '#1e88e5' }], ['celular', [5.5, 1.1, 2.15], -90, { leve: true, tamanho: 0.2, cor: '#43a047' }],
    ['extintor', [5.86, 4.55], -90], ['estante_preto', [-5.76, -4], 90, {}, 'esq'], ['impressora_3d', [-5.49, 0], 90, { progress: 0.7 }],
    ['extintor', [-5.86, 3.6], 90], ['carrinho_compras', [-5.3, 4.2], 90],
    ['notebook', [-2.8, 0.92, -2.2], 0, { cor: '#0d47a1' }], ['notebook', [-2, 0.92, -2.2], 0, { cor: '#00838f' }],
    ...[-2.45,-2.28,-1.95,-1.78,.48,.66].map((x,i)=>['celular',[x,.95,-1.83],0,{ tamanho:.15,leve:true,tela:['loja','mapa','video'][i%3] }]),
    ['celular', [-2.95, 0.92, -1.8], 0, { leve: true, tamanho: 0.2 }], ['celular', [-2.7, 0.92, -1.8], 0, { leve: true, tamanho: 0.2, cor: '#d81b60' }],
    ['relogio_inteligente', [-2.1, 0.92, -1.85], 0, { escala: 1 }], ['monitor', [0.4, 0.92, -2.4], 0],
    ['fone_ouvido', [1.05, 0.92, -2.3], 0, { cor: '#e53935' }], ['oculos_vr', [0.95, 0.92, -1.85], 0],
    ['fone_ouvido', [0.3, 0.92, -1.82], 0, { cor: '#212121' }], ['robo_aspirador', [3.2, -1.2], 0], ['tapete', [3.2, -1.2], 0, { cor: '#90a4ae' }]],
    extrasLoja, { janelas: [] }],
  sala_de_reuniao: [10, 8, 3.2, '#eceff1', '#78909c', 'azulejo', [
    ['mesa', [0, -1.5], 0, { largura: 3.2, profundidade: 1.3, cor: '#5d4037' }], ['cadeira_escritorio', [-1, -2.56], 0], ['cadeira_escritorio', [0, -2.56], 0],
    ['cadeira_escritorio', [1, -2.56], 0], ['cadeira_escritorio', [-1, -0.44], 180], ['cadeira_escritorio', [0, -0.44], 180],
    ['cadeira_escritorio', [1, -0.44], 180], ['cadeira_escritorio', [-2.01, -1.5], 90], ['cadeira_escritorio', [2.01, -1.5], -90],
    ['notebook', [-1, 0.76, -1.12], 0, { cor: '#0277bd' }], ['notebook', [1, 0.76, -1.88], 180, { cor: '#2e7d32' }], ['telefone', [0, 0.76, -1.5], 0],
    ['garrafa_agua', [-0.45, 0.76, -1.55], 0], ['jogo_copos', [0.45, 0.76, -1.5], 0], ['caderno', [1, 0.76, -1.1], 0], ['calculadora', [-1, 0.76, -1.85], 0],
    ['tv', [0, -3.715], 0, { texto: 'Metas 2027', cor: '#0277bd' }, 'tras'], ['aparador_preto', [-2.8, -3.75], 0], ['cafeteira', [-3.2, 0.85, -3.75], 0],
    ['garrafa_termica', [-2.75, 0.85, -3.75], 0], ['jogo_copos', [-2.3, 0.85, -3.75], 0], ['relogio_parede', [-2.8, -3.97], 0, { altura: 2.3 }, 'tras'],
    ['planta_vaso', [-4.4, -3.552], 0], ['planta_vaso', [4.4, -3.552], 0], ['estante_preto', [2.5, -3.76], 0, {}, 'tras'],
    ['planta_vaso', [-2.95, -0.15], 0, { tipo: 'costela' }], ['arquivo_aco', [-4.64, -2.85], 90, {}, 'esq'],
    ['lixeira', [-4.61, 2.3], 90], ['cabideiro', [-4.74, 3.3], 90, {}, 'esq'], ['quadro_avisos', [4.765, 0], -90, {}, 'dir'],
    ['ar_condicionado', [4.89, 0], -90, { altura: 2.7 }, 'dir'], ['bebedouro', [4.765, 3.3], -90, {}, 'dir'],
    ['cortina', [4.915, -1.76], -90, { largura: 1.7, altura: 2.6, cor: '#90a4ae' }, 'dir'],
    ['cortina', [4.915, 1.76], -90, { largura: 1.7, altura: 2.6, cor: '#90a4ae' }, 'dir']],
    extrasReuniao, { janelas: ['dir'] }],
  vestiario: [10, 8, 3.2, '#e3f2fd', '#cfd8dc', 'azulejo', [
    ['porta', [-4.93, 1.3], 90, {}, 'esq'], ['quadro_avisos', [4.765, 3.25], -90, {}, 'dir'], ['relogio_parede', [-0.25, -3.97], 0, { altura: 2.55 }, 'tras'],
    ['bebedouro', [-0.65, -3.765], 0, {}, 'tras'], ['chuveiro', [0.65, -3.66], 0, { ligado: false }, 'tras'],
    ['chuveiro', [1.95, -3.66], 0, { ligado: true }, 'tras'], ['chuveiro', [3.25, -3.66], 0, { ligado: false }, 'tras'], ['cesto_roupa', [4.5, -3.702], 0],
    ['bebedouro', [-4.765, 2.4], 90, {}, 'esq'], ['extintor', [-4.86, 3.4], 90],
    ['mochila', [-3.1, 0.455, -2.95], 0, { cor: '#1e88e5' }], ['mochila', [-1.65, 0.455, -1.3], 0, { cor: '#43a047' }], ['garrafa_agua', [-2.3, 0.455, -2.92], 0],
    ['garrafa_agua', [2.55, 0.455, -1.35], 0], ['pilha_toalhas', [-2.75, 0.455, -1.3], 0, { principal: '#ffffff' }], ['mochila', [-3.95, 0.455, -0.75], 90, { cor: '#e53935' }],
    ['espelho', [4.69, -2.4], -90, {}, 'dir'], ['pia_banheiro', [4.69, -1], -90, {}, 'dir'],
    ['pia_banheiro', [4.69, 0], -90, {}, 'dir'], ['toalheiro', [4.925, 1.1], -90], ['cesto_roupa', [4.702, 2.1], -90],
    ['cesto_lixo_banheiro', [4.815, -3.3], -90], ['planta_vaso', [-4.35, 3.3], 0, { tipo: 'palmeirinha' }], ['tapete_banheiro', [-2.1, 2.2], 0],
    ['tapete_banheiro', [2.4, 2.2], 0], ['pilha_toalhas', [-3.95, 0.455, -0.25], 0, { principal: '#26a69a' }]],
    extrasVestiario, { azulejo: '#90caf9', janelas: [] }],
  sala_de_servidores: [11, 9, 3.2, '#cfd8dc', '#9eacb4', 'azulejo', [
    ['servidor', [-1.9, -1.6], 0], ['servidor', [-1.05, -1.6], 0], ['bateria_grande', [1.7, -4.135], 0, {}, 'tras'],
    ['bateria_grande', [2.4, -4.135], 0, {}, 'tras'], ['quadro_luz', [3.4, -4.44], 0, {}, 'tras'], ['armario_preto', [4.5, -4.165], 0, {}, 'tras'],
    ['ar_condicionado', [5.39, -2.3], -90, { altura: 2.6 }, 'dir'], ['ar_condicionado', [5.39, 0.6], -90, { altura: 2.6 }, 'dir'],
    ['arquivo_aco', [5.14, -1.3], -90, {}, 'dir'], ['escada_dobravel', [5.005, -0.4], -90, {}, 'dir'], ['caixa_papelao', [5.235, 1.4], -90],
    ['caixa_papelao', [5.24, 0.354, 1.4], -75], ['extintor', [5.36, 2.2], -90], ['quadro_luz', [-5.44, -3.2], 90, {}, 'esq'], ['extintor', [-5.36, -3.9], 90],
    ['camera', [-5.37, -0.6], 90, {}, 'esq'], ['mesa_preto', [-4.99, 2], 90], ['monitor', [-4.9, 0.77, 1.7], 90], ['monitor', [-4.9, 0.77, 2.35], 90],
    ['roteador', [-5.25, 0.77, 2.6], 90, { tamanho: 0.35 }], ['telefone', [-5.2, 0.77, 1.4], 90], ['cadeira_escritorio', [-4.15, 2], -90],
    ['maleta_ferramentas', [1.5, -1.6], 0], ['caixa_madeira', [1.6, -3], 0], ['lixeira', [-5.11, 3.6], 90], ['quadro_avisos', [-5.265, 0.6], 90, {}, 'esq'],
    ['caixa_ferramentas', [5.315, 3], -90]],
    extrasServidores, { janelas: [] }],
  atelie_costura: [10, 8, 3.2, '#fff8e1', '#b98a56', 'madeira', [
    ['comoda_madeira', [-1.2, -3.74], 0], ['pilha_toalhas', [-1.45, 0.85, -3.72], 0, { principal: '#f48fb1' }], ['vaso_flores', [-0.85, 0.85, -3.72], 0],
    ['quadro', [-3.1, 2.42, -3.977], 0, { tema: 'abstrato', largura: 1.2 }, 'tras'], ['relogio_parede', [1.05, -3.97], 0, { altura: 2.78 }, 'tras'],
    ['planta_vaso', [4.48, -3.5], 0], ['armario_madeira', [-4.665, -3.4], 90, {}, 'esq'], ['cadeira_madeira', [-3.95, -1.9], -90],
    ['banqueta_preto', [-2.85, -0.8], 0, { cor: '#8d6e63' }], ['banqueta_preto', [2.85, -0.8], 0, { cor: '#8d6e63' }], ['espelho', [-4.69, 0.2], 90, {}, 'esq'],
    ['cesto_roupa', [-4.702, 2.1], 90], ['quadro_avisos', [-4.765, 3.2], 90, {}, 'esq'], ['cabideiro', [4.74, 2.6], -90, {}, 'dir'],
    ['luminaria_chao', [4.72, 3.4], -90, {}, 'dir'], ['tapete', [0, 1.6], 0, { cor: '#ffab91' }], ['pufe', [-2.4, 1.2], 0, { principal: '#f48fb1' }],
    ['cesto_roupa', [-2.4, 2], 0], ['ventilador_teto', [0, -0.6], 0, { altura: 3.2 }, 'teto'], ['trena', [0.78, 0.91, -3.1], 0],
    ['caderno', [-0.82, 0.91, -2.5], 0], ['lapis', [-0.82, 0.93, -2.5], 30], ['ferro_passar', [4.25, 0.895, 0.95], -90],
    ['luminaria_mesa', [2.38, 0.75, -1.12], 0], ['garrafa_agua', [-2.4, 0.75, -1.1], 0], ['caixa_papelao', [4.72, 0.12], -90]],
    extrasAtelie],
};
export const FUNDOS_V7_NOMES = Object.keys(TAB);
export const DIM_V7 = Object.fromEntries(Object.entries(TAB).map(([k, v]) => [k, v.slice(0, 3)]));
export const CHAO_V7 = { sala_de_jantar: 'madeira', home_office: 'madeira', consultorio_dentista: 'azulejo', sala_de_jogos: 'madeira', quarto_casal: 'madeira', mercadinho: 'piso',
  cozinha_restaurante: 'azulejo', loja_eletronicos: 'piso', sala_de_reuniao: 'carpete', vestiario: 'azulejo', sala_de_servidores: 'piso', atelie_costura: 'madeira' };
// V7.1: os seis cômodos novos (o detalhamento automático usa o tema de cada um, engine/detalhes.js)
export const COMODOS_V71 = ['cozinha_restaurante', 'loja_eletronicos', 'sala_de_reuniao', 'vestiario', 'sala_de_servidores', 'atelie_costura'];

export function registrarInterioresV7(C, { comodo, caixa, naParede }) {
  for (const [nome, [L, P, H, parede, piso, tipoPiso, moveis, extras, op = {}]] of Object.entries(TAB)) {
    C[nome] = (g, ctx) => comodo(g, ctx, {
      L, P, H, parede, piso, tipoPiso, rodape: '#9e9e9e', janelas: op.janelas || ['esq', 'dir'], azulejo: op.azulejo || null, moveis,
      extras: extras ? (g2, paredes) => extras(g2, paredes, caixa, naParede, ctx) : null,
      rotas: { tipo: 'interior', corredores: [{ pts: [[-L / 2 + 1.5, P / 2 - 1.4], [L / 2 - 1.5, P / 2 - 1.4]], n: 2, clip: 'stroll' }], assentos: [], postos: [] },
    });
  }
}
