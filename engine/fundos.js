import { versaoDoCenario } from '../assets/scenery/kit.js';
import { acabamento } from './composicao74.js';
// Céu, chão, decoração e cenários de fundo (sempre existe um: nunca cor sólida).
// Os fundos são montados só quando usados pela primeira vez (carrega rápido).

import * as THREE from 'three';
import { semente, hash } from './util.js';
import { makeScenery, updateScenery } from '../assets/index.js';
import { MUNDOS, OPCOES_MUNDO } from './mundos.js';
import { MUNDOS_V4 } from './mundos_v4.js';
import { registrarInterioresV4 } from './interiores_v4.js';
import { registrarInterioresV5, FUNDOS_V5_NOMES, CHAO_V5 } from './interiores_v5.js';
import { registrarInterioresV7, FUNDOS_V7_NOMES, CHAO_V7 } from './interiores_v7.js';
import './cidade_real.js'; // V7.2: fundo "cidade_real" e cidade/centro/bairro/rua_comercial de verdade na V7
import './favela.js'; // V7.2: fundo "favela" (morro com casas por dentro e moradores); na V7 a "comunidade" também
import { registrarShoppingV7 } from './shopping.js'; // V7.2: shopping completo ("shopping" com "versao": 7)
import { fundirEstatico, instanciar, assetParado, descartar, fundivelComMoveis, fundirComPartesMoveis } from './lotes.js';
import { normalizarCorte, normalizarBuraco, chaveCorte, geometriaChaoCortado, montarCorte, podarCorte, filtrarRotas, ladoCaixa, tipoPovoado, criarPovoado, densidadePovoado, pintarPovoado } from './terreno.js';

export const CEUS = {
  dia: ['#2f86e0', '#bfe3fb'], tarde: ['#4a68b0', '#f6bf94'], nublado: ['#7f90a6', '#d0d9e1'], chuva: ['#4c5e78', '#9fadbd'],
  amanhecer: ['#6d8fd6', '#ffd3a8'], noite: ['#0b1433', '#2a3d6e'], tempestade: ['#2f3a4c', '#6c7a8c'], neblina: ['#b8c3cc', '#e4e8ec'],
};
export const CHAO = {
  grama: '#86c15f', terra: '#8a5f3a', areia: '#e6d3a1', concreto: '#bdbdb7', asfalto: '#3b3d42', madeira: '#b98a56', piso: '#d8d2c4',
  neve: '#f4f8fc', azulejo: '#e8eef2', carpete: '#9c7fb0', lua: '#b9b9c2', fundo_mar: '#d9c48f', plantacao: '#7a5a3a', capim_seco: '#c9b26a',
};
export const FUNDOS_NOMES = ['campo', 'cidade', 'floresta', 'deserto', 'litoral', 'praia', 'parque', 'obra', 'industrial', 'interior', 'apartamento', 'montanhas', 'polar', 'fazenda', 'selva', 'fundo_do_mar', 'espaco', 'lua',
  'sala_de_aula', 'cozinha', 'banheiro', 'quarto', 'laboratorio', 'escritorio', 'recepcao', 'hospital', 'supermercado', 'restaurante', 'fabrica',
  // V4 (só em "versao": 4)
  'centro', 'bairro', 'comunidade', 'rua_comercial', 'escola', 'universidade', 'aeroporto', 'estacao_trem', 'porto', 'plantacao', 'floresta_temperada', 'savana', 'fundo_rio',
  'shopping', 'biblioteca', 'estacao_espacial', 'auditorio',
  // V5 (só em "versao": 5)
  ...FUNDOS_V5_NOMES,
  // V7 (só em "versao": 7)
  ...FUNDOS_V7_NOMES,
  // V7.2 (só em "versao": 7; antes vira "cidade")
  'cidade_real', 'favela'];
export { FUNDOS_V5_NOMES, FUNDOS_V7_NOMES };
export const FUNDOS_V4_NOMES = ['centro', 'bairro', 'comunidade', 'rua_comercial', 'escola', 'universidade', 'aeroporto', 'estacao_trem', 'porto', 'plantacao', 'floresta_temperada', 'savana', 'fundo_rio', 'shopping', 'biblioteca', 'estacao_espacial', 'auditorio'];
export const CHAO_PADRAO = {
  campo: 'grama', floresta: 'grama', cidade: 'concreto', deserto: 'areia', litoral: 'areia', industrial: 'concreto', interior: 'madeira',
  montanhas: 'grama', polar: 'neve', fazenda: 'grama', selva: 'grama', fundo_do_mar: 'fundo_mar', espaco: 'lua', lua: 'lua',
  sala_de_aula: 'piso', cozinha: 'azulejo', banheiro: 'azulejo', quarto: 'madeira', laboratorio: 'piso',
  praia: 'areia', parque: 'grama', obra: 'terra', apartamento: 'madeira', escritorio: 'carpete', recepcao: 'piso', hospital: 'piso', supermercado: 'piso', restaurante: 'madeira', fabrica: 'concreto',
  centro: 'concreto', bairro: 'grama', comunidade: 'concreto', rua_comercial: 'concreto', escola: 'grama', universidade: 'grama', aeroporto: 'grama', estacao_trem: 'concreto', porto: 'concreto',
  plantacao: 'grama', floresta_temperada: 'grama', savana: 'areia', fundo_rio: 'terra', shopping: 'piso', biblioteca: 'madeira', estacao_espacial: 'piso', auditorio: 'piso',
  ...CHAO_V5,
  ...CHAO_V7,
  cidade_real: 'concreto',
  favela: 'concreto',
};
export const HORARIOS = ['dia', 'tarde', 'nublado', 'amanhecer', 'noite'];
export const CLIMAS = ['limpo', 'chuva', 'neve', 'neblina', 'tempestade', 'vento'];
export const INTERNOS = new Set(['interior', 'sala_de_aula', 'cozinha', 'banheiro', 'quarto', 'laboratorio', 'apartamento', 'escritorio', 'recepcao', 'hospital', 'supermercado', 'restaurante', 'fabrica', 'shopping', 'biblioteca', 'estacao_espacial', 'auditorio', ...FUNDOS_V5_NOMES, ...FUNDOS_V7_NOMES]);
export const FUNDOS_V3 = new Set(Object.keys(MUNDOS));

const std = (cor, extra = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness: 1, flatShading: true, fog: false, ...extra });

function texturaChao(leve = false) {
  const c = document.createElement('canvas');
  c.width = c.height = leve ? 256 : 512;
  const g = c.getContext('2d');
  g.fillStyle = '#ececec';
  g.fillRect(0, 0, 512, 512);
  let s = 11;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const S = c.width; const k = S / 512;
  for (let i = 0; i < 380; i++) {
    const x = r() * S; const y = r() * S; const rad = (16 + r() * 54) * k; const v = Math.floor(196 + r() * 60);
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
      gr.addColorStop(0, `rgba(${v},${v},${v},0.6)`);
      gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr;
      g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(90, 90);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = leve ? 2 : 8;
  return t;
}

// textura de janelas para prédios (canvas)
function texJanelas(acesas = 0.2) {
  const cj = document.createElement('canvas');
  cj.width = cj.height = 128;
  const g = cj.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = (x + y * 3) % 5 === 0 || hash(x, y) < acesas ? '#ffe9a8' : '#9fc6e0';
    g.fillRect(x * 32 + 7, y * 32 + 7, 18, 20);
  }
  const t = new THREE.CanvasTexture(cj);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function morros(g, n, raio, escala, cores, rnd, y = -6) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.4;
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 7), std(cores[i % cores.length]));
    m.scale.set(escala[0] * (0.8 + rnd() * 0.5), escala[1] * (0.7 + rnd() * 0.6), escala[2] * (0.8 + rnd() * 0.5));
    m.position.set(Math.cos(a) * raio * (0.9 + rnd() * 0.3), y, Math.sin(a) * raio * (0.9 + rnd() * 0.3));
    g.add(m);
  }
}

function pinheiros(g, n, rIni, rFim, rnd, cores = ['#2f7d46', '#2a6f3f', '#3a8c55'], neve = false) {
  const cone = new THREE.ConeGeometry(1, 3, 6);
  cone.translate(0, 1.5, 0);
  const mesh = new THREE.InstancedMesh(cone, std('#ffffff'), n);
  const m = new THREE.Matrix4();
  const cor = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2; const r = rIni + Math.sqrt(rnd()) * (rFim - rIni); const e = 6 + rnd() * 8;
    m.compose(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), new THREE.Quaternion(), new THREE.Vector3(e * 0.42, e * (0.9 + rnd() * 0.4), e * 0.42));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, cor.set(neve && i % 3 === 0 ? '#e8f1f8' : cores[i % cores.length]));
  }
  g.add(mesh);
}

function copas(g, n, rIni, rFim, rnd, cores, tronco = '#7a5230', alto = 1) {
  const bola = new THREE.IcosahedronGeometry(1, 1);
  const copa = new THREE.InstancedMesh(bola, std('#ffffff'), n);
  const tr = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 1, 5), std(tronco), n);
  const m = new THREE.Matrix4();
  const cor = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2; const r = rIni + Math.sqrt(rnd()) * (rFim - rIni); const e = (6 + rnd() * 9) * alto;
    const x = Math.cos(a) * r; const z = Math.sin(a) * r;
    m.compose(new THREE.Vector3(x, e * 0.9, z), new THREE.Quaternion(), new THREE.Vector3(e * 0.55, e * 0.5, e * 0.55));
    copa.setMatrixAt(i, m);
    copa.setColorAt(i, cor.set(cores[i % cores.length]));
    m.compose(new THREE.Vector3(x, e * 0.275, z), new THREE.Quaternion(), new THREE.Vector3(e * 0.4, e * 0.55, e * 0.4));
    tr.setMatrixAt(i, m);
  }
  g.add(copa, tr);
}

// textura de piso (tábuas ou azulejos) desenhada em canvas
function texturaPiso(tipo, cor) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = cor;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  g.lineWidth = 3;
  if (tipo === 'madeira') { for (let y = 0; y <= 256; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); } for (let i = 0; i < 16; i++) { const y = (i % 8) * 32; const x = (i * 97) % 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); } }
  else { for (let k = 0; k <= 256; k += 64) { g.beginPath(); g.moveTo(0, k); g.lineTo(256, k); g.stroke(); g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 256); g.stroke(); } }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// cômodo em escala real (largura × profundidade × altura), aberto em cima.
// As paredes entre a câmera e o centro somem sozinhas (corte "casa de bonecas"); os móveis presos a uma parede somem junto.
// moveis: [asset, [x,z] | [x,y,z], giro, params, parede ('tras'|'frente'|'esq'|'dir'|null), escala]
function comodo(g, ctx, { L = 11, P = 10, H = 3.4, parede = '#f1e6d0', rodape = '#cdbb9a', piso = '#b98a56', tipoPiso = 'madeira', azulejo = null, janelas = ['esq', 'dir'], moveis = [], extras = null, rotas = null }) {
  if (rotas) ctx.rotas = rotas;
  ctx.dim = { L, P }; // tamanho do cômodo (detalhamento V4); não mexe nas rotas da vida
  const tex = texturaPiso(tipoPiso, piso);
  tex.repeat.set(L / 2, P / 2);
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(L, P), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  chao.rotation.x = -Math.PI / 2;
  chao.position.y = 0.005;
  chao.receiveShadow = true;
  g.add(chao);
  const paredes = {};
  const def = {
    tras: { pos: [0, -P / 2], rot: 0, comp: L, normal: [0, 0, -1] }, frente: { pos: [0, P / 2], rot: Math.PI, comp: L, normal: [0, 0, 1] },
    esq: { pos: [-L / 2, 0], rot: Math.PI / 2, comp: P, normal: [-1, 0, 0] }, dir: { pos: [L / 2, 0], rot: -Math.PI / 2, comp: P, normal: [1, 0, 0] },
  };
  const matParede = new THREE.MeshStandardMaterial({ color: parede, roughness: 0.95 });
  for (const [nome, d] of Object.entries(def)) {
    const w = new THREE.Group();
    w.position.set(d.pos[0], 0, d.pos[1]);
    w.rotation.y = d.rot;
    g.add(w);
    // dentro do grupo: a parede corre em X e o lado de dentro do cômodo fica em +Z
    const m = new THREE.Mesh(new THREE.BoxGeometry(d.comp + 0.2, H, 0.2), matParede);
    m.position.set(0, H / 2, -0.1);
    w.add(m);
    const topo = new THREE.Mesh(new THREE.BoxGeometry(d.comp + 0.2, 0.04, 0.22), std('#6d5c4d'));
    topo.position.set(0, H + 0.02, -0.1);
    w.add(topo);
    const rd = new THREE.Mesh(new THREE.BoxGeometry(d.comp, 0.14, 0.05), std(rodape));
    rd.position.set(0, 0.07, 0.02);
    w.add(rd);
    if(ctx.v7 && versaoDoCenario()>=7) acabamento(w,d.comp,H,azulejo,janelas.includes(nome),ctx.noite);
    if (azulejo) { const az = new THREE.Mesh(new THREE.BoxGeometry(d.comp, H * 0.42, 0.03), new THREE.MeshStandardMaterial({ color: azulejo, roughness: 0.4 })); az.position.set(0, H * 0.21, 0.015); w.add(az); }
    if (janelas.includes(nome)) {
      for (const dx of [-d.comp * 0.22, d.comp * 0.22]) {
        const mold = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.4, 0.06), std('#ffffff'));
        mold.position.set(dx, 1.85, 0.03);
        const vid = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 0.07), new THREE.MeshStandardMaterial({ color: '#bfe6ff', emissive: '#9fd3f2', emissiveIntensity: 0.6, roughness: 0.2 }));
        vid.position.set(dx, 1.85, 0.04);
        w.add(mold, vid);
      }
    }
    w.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; } });
    paredes[nome] = { grupo: w, normal: new THREE.Vector3(...d.normal), ponto: new THREE.Vector3(d.pos[0], 0, d.pos[1]), itens: [] };
  }
  for (const [asset, pos, giro = 0, params = {}, presa = null, escala = 1] of moveis) {
    let o;
    try { o = makeScenery(asset, params); } catch { continue; }
    const p3 = pos.length === 2 ? [pos[0], 0, pos[1]] : pos;
    o.position.set(p3[0], p3[1], p3[2]);
    o.rotation.y = (giro * Math.PI) / 180;
    o.scale.setScalar(escala);
    o.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } });
    o.userData.mantemSombra = true;
    if (ctx.lotes && assetParado(o, { usaEtapa: false, anda: false })) fundirEstatico(o, { chave: `${asset}|${JSON.stringify(params)}` });
    else if (ctx.lotes && ctx.v7 && fundivelComMoveis(o, { anda: false })) fundirComPartesMoveis(o, { chave: `${asset}|${JSON.stringify(params)}` }); // V7.1: móvel animado
    g.add(o);
    // V7: pegada de cada móvel (o detalhamento automático não põe nada em cima)
    if (presa !== 'teto') { o.updateMatrixWorld(true); const bx = new THREE.Box3().setFromObject(o); (ctx.pegadas ||= []).push({ x0: bx.min.x, x1: bx.max.x, z0: bx.min.z, z1: bx.max.z }); }
    if (presa && paredes[presa]) paredes[presa].itens.push(o);
    if (presa === 'teto') (ctx.doTeto ||= []).push(o);
    if (o.userData.update) ctx.animar.push((t) => updateScenery(o, t));
  }
  if (extras) extras(g, paredes, std);
  // teto que só aparece visto de baixo (face para baixo): câmera dentro/na altura do cômodo vê o teto; câmera do alto vê tudo por cima
  const teto = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.4, P + 0.4), new THREE.MeshStandardMaterial({ color: '#fbf8f2', emissive: '#efe9dd', emissiveIntensity: 0.55, roughness: 0.95 }));
  teto.rotation.x = Math.PI / 2;
  teto.position.y = H + 0.04;
  g.add(teto);
  for (const lx of [-L / 4, L / 4]) {
    const l = new THREE.PointLight('#fff1d0', 1.6, Math.max(L, P) * 1.2, 1.6);
    l.position.set(lx, H - 0.2, 0);
    g.add(l);
    const lum = new THREE.Mesh(new THREE.CircleGeometry(0.35, 20), new THREE.MeshStandardMaterial({ color: '#fffbe8', emissive: '#fff3c4', emissiveIntensity: 1.2 }));
    lum.rotation.x = Math.PI / 2;
    lum.position.set(lx, H + 0.02, 0);
    g.add(lum);
  }
  ctx.paredes = Object.values(paredes);
  ctx.interno = true;
  ctx.alturaTeto = H;
}

// peças simples presas à parede (quadros, armários, bancadas): devolvem a malha e registram na parede
function naParede(paredes, nome, malha) { paredes[nome]?.itens.push(malha); return malha; }
function caixa(g, cor, w, h, d, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: cor, roughness: 0.8, flatShading: true })); m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; m.userData.mantemSombra = true; g.add(m); return m; }

// construtores de cada fundo (rodam na primeira vez que o fundo aparece)
const CONSTRUTORES = {
  campo(g) {
    const rnd = semente(33);
    const verdes = ['#74bd62', '#69b258', '#5fa955', '#7ec46a'];
    const geo = new THREE.SphereGeometry(1, 14, 8);
    const pin = new THREE.ConeGeometry(1, 3, 5);
    pin.translate(0, 1.5, 0);
    const lista = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
      const r = 230 + rnd() * 110;
      const [rx, ry, rz] = [70 + rnd() * 70, 26 + rnd() * 26, 60 + rnd() * 60];
      const h = new THREE.Mesh(geo, std(verdes[i % 4]));
      h.scale.set(rx, ry, rz);
      h.position.set(Math.cos(a) * r, -ry * 0.18, Math.sin(a) * r);
      h.rotation.y = rnd() * 6;
      g.add(h);
      for (let k = 0; k < 16; k++) {
        const u = (rnd() - 0.5) * 1.5; const v = (rnd() - 0.5) * 1.5; const q2 = u * u + v * v;
        if (q2 > 0.7) continue;
        const y = ry * Math.sqrt(1 - q2) - ry * 0.18;
        lista.push({ x: h.position.x + u * rx, y: y - 1, z: h.position.z + v * rz, e: 7 + rnd() * 5 });
      }
    }
    const mp = new THREE.InstancedMesh(pin, std('#3a8c55'), lista.length);
    const m = new THREE.Matrix4();
    lista.forEach((p, i) => { m.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion(), new THREE.Vector3(p.e * 0.38, p.e * 0.45, p.e * 0.38)); mp.setMatrixAt(i, m); });
    g.add(mp);
  },
  cidade(g, ctx) {
    const rnd = semente(77);
    const tex = texJanelas(ctx.noite ? 0.45 : 0.1);
    const cores = ['#e8d9bd', '#cfd8e3', '#f0c9b0', '#c9dfc4', '#d9c6e0', '#f2e2a6', '#b9c9d6', '#e6b8b0'];
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2 + rnd() * 0.08; const r = 120 + rnd() * 140;
      const w = 14 + rnd() * 22; const d = 14 + rnd() * 22; const alto = rnd() < 0.18; const hh = alto ? 70 + rnd() * 90 : 18 + rnd() * 40;
      const geo = new THREE.BoxGeometry(w, hh, d);
      const uv = geo.attributes.uv;
      for (let v = 0; v < uv.count; v++) {
        const face = Math.floor(v / 4); const lado = face < 2 ? d : w;
        if (face >= 4) { uv.setXY(v, 0, 0); continue; }
        uv.setXY(v, (uv.getX(v) * lado) / 12, (uv.getY(v) * hh) / 12);
      }
      const b = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: cores[i % cores.length], map: tex, emissiveMap: ctx.noite ? tex : null, emissive: ctx.noite ? '#ffcc66' : '#000', emissiveIntensity: ctx.noite ? 0.5 : 0, roughness: 1, flatShading: true, fog: false }));
      b.position.set(Math.cos(a) * r, hh / 2 - 1, Math.sin(a) * r);
      b.rotation.y = rnd() * 3;
      g.add(b);
      if (rnd() < 0.5) { const topo = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, 3, d * 0.4), std('#8b94a0')); topo.position.set(b.position.x, hh + 0.5, b.position.z); topo.rotation.y = b.rotation.y; g.add(topo); }
    }
    morros(g, 6, 380, [120, 30, 90], ['#8fb59a'], rnd);
  },
  floresta(g) {
    const rnd = semente(78);
    pinheiros(g, 180, 55, 285, rnd);
    copas(g, 180, 55, 285, rnd, ['#4f9d4a', '#5aa84a', '#3f8f46', '#6ab255']);
    morros(g, 4, 330, [130, 40, 100], ['#6fb64a'], rnd, -8);
  },
  deserto(g) {
    const rnd = semente(79);
    const areias = ['#e8c77a', '#dcb866', '#f0d28e'];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rnd() * 0.3;
      const d = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 7), std(areias[i % 3]));
      d.scale.set(90 + rnd() * 90, 18 + rnd() * 26, 70 + rnd() * 60);
      d.position.set(Math.cos(a) * (130 + rnd() * 160), -d.scale.y * 0.3, Math.sin(a) * (130 + rnd() * 160));
      d.rotation.y = rnd() * 3;
      g.add(d);
    }
    for (let i = 0; i < 30; i++) {
      const a = rnd() * Math.PI * 2; const r = 40 + rnd() * 120;
      const c = new THREE.Group(); const hh = 3 + rnd() * 4;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, hh, 7), std('#4f9a55'));
      t.position.y = hh / 2;
      const braco = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.8, 6), std('#4f9a55'));
      braco.position.set(0.9, hh * 0.6, 0);
      braco.rotation.z = 0.5;
      c.add(t, braco);
      c.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      g.add(c);
    }
  },
  litoral(g, ctx) {
    const rnd = semente(80);
    const geo = new THREE.RingGeometry(75, 700, 96, 6);
    const mar = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#3fa5e0', roughness: 0.25, metalness: 0.1, flatShading: true, fog: false }));
    mar.rotation.x = -Math.PI / 2;
    mar.position.y = -0.02;
    g.add(mar);
    // ondas: anéis de espuma que vão e voltam
    const espuma = new THREE.Mesh(new THREE.RingGeometry(74, 76.5, 96, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, fog: false }));
    espuma.rotation.x = -Math.PI / 2;
    espuma.position.y = 0.03;
    g.add(espuma);
    ctx.animar.push((t) => { const k = 1 + 0.012 * Math.sin(t * 1.3); espuma.scale.set(k, k, 1); espuma.material.opacity = 0.5 + 0.35 * Math.sin(t * 1.3 + 1); });
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + rnd() * 0.2; const r = 50 + rnd() * 18;
      const p = new THREE.Group(); const hh = 7 + rnd() * 3;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, hh, 6), std('#a07a52'));
      t.position.y = hh / 2;
      p.add(t);
      for (let k = 0; k < 6; k++) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 3.4), std('#4faa52'));
        f.position.set(Math.sin(k) * 1.4, hh + 0.2, Math.cos(k) * 1.4);
        f.rotation.set(0.5, k, 0);
        p.add(f);
      }
      p.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      g.add(p);
    }
    const ilha = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6), std('#6fb64a'));
    ilha.scale.set(60, 22, 40);
    ilha.position.set(-260, -6, -300);
    g.add(ilha);
  },
  industrial(g) {
    const rnd = semente(81);
    const paredes = ['#b9c4cf', '#c9ced4', '#aab8c6', '#d6d0c2'];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rnd() * 0.1; const r = 90 + rnd() * 150;
      const w = 24 + rnd() * 30; const d = 18 + rnd() * 24; const hh = 8 + rnd() * 10;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), std(paredes[i % 4]));
      b.position.set(Math.cos(a) * r, hh / 2 - 1, Math.sin(a) * r);
      b.rotation.y = rnd() * 3;
      g.add(b);
      const t = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 1.2, d * 0.98), std('#7b8794'));
      t.position.set(b.position.x, hh + 0.2, b.position.z);
      t.rotation.y = b.rotation.y;
      g.add(t);
      if (i % 3 === 0) { const ch = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 40 + rnd() * 20, 8), std('#b0533a')); ch.position.set(b.position.x + 8, 24, b.position.z); g.add(ch); }
      if (i % 4 === 1) { const tq = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 16, 12), std('#d5dae0')); tq.position.set(b.position.x - 22, 7, b.position.z + 10); g.add(tq); }
    }
  },
  montanhas(g) {
    const rnd = semente(82);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rnd() * 0.3; const r = 220 + rnd() * 160;
      const h = 90 + rnd() * 110; const base = 70 + rnd() * 60;
      const m = new THREE.Mesh(new THREE.ConeGeometry(base, h, 7), std(['#7a8c6a', '#6d7f62', '#8a9a78'][i % 3]));
      m.position.set(Math.cos(a) * r, h / 2 - 4, Math.sin(a) * r);
      m.rotation.y = rnd() * 3;
      g.add(m);
      const neve = new THREE.Mesh(new THREE.ConeGeometry(base * 0.32, h * 0.32, 7), std('#f4f8fc'));
      neve.position.set(m.position.x, h - h * 0.16 - 4 + 0.5, m.position.z);
      neve.rotation.y = m.rotation.y;
      g.add(neve);
    }
    pinheiros(g, 160, 50, 200, rnd);
  },
  polar(g) {
    const rnd = semente(83);
    morros(g, 10, 260, [110, 34, 90], ['#eef4fa', '#e2ecf5', '#f7fbff'], rnd, -8);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2; const r = 70 + rnd() * 150; const h = 8 + rnd() * 18;
      const ice = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), std('#bfe3f7', { roughness: 0.4 }));
      ice.scale.set(h * 0.8, h, h * 0.7);
      ice.position.set(Math.cos(a) * r, h * 0.3, Math.sin(a) * r);
      ice.rotation.y = rnd() * 6;
      g.add(ice);
    }
    pinheiros(g, 60, 90, 220, rnd, ['#2f6d4a', '#2a603f'], true);
  },
  fazenda(g) {
    const rnd = semente(84);
    CONSTRUTORES.campo(g);
    // faixas de plantação ao redor
    const cores = ['#c9b24a', '#8fbf4a', '#d9c060', '#6fae45'];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2; const r = 120 + rnd() * 40;
      const f = new THREE.Mesh(new THREE.BoxGeometry(60, 0.6, 26), std(cores[i % 4]));
      f.position.set(Math.cos(a) * r, 0.1, Math.sin(a) * r);
      f.rotation.y = -a;
      g.add(f);
    }
    // celeiro ao longe
    const cel = new THREE.Group();
    const corpo = new THREE.Mesh(new THREE.BoxGeometry(18, 12, 14), std('#b8402c'));
    corpo.position.y = 6;
    const tel = new THREE.Mesh(new THREE.ConeGeometry(13, 7, 4), std('#5d4037'));
    tel.position.y = 15.5; tel.rotation.y = Math.PI / 4; tel.scale.z = 0.8;
    cel.add(corpo, tel);
    cel.position.set(-110, 0, -150);
    cel.rotation.y = 0.5;
    g.add(cel);
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 22, 12), std('#c9ced4'));
    silo.position.set(-90, 11, -160);
    g.add(silo);
  },
  selva(g) {
    const rnd = semente(85);
    copas(g, 320, 45, 260, rnd, ['#2f8f3a', '#3fa047', '#278033', '#4cae4a'], '#6b4a2a', 1.4);
    morros(g, 6, 320, [130, 55, 100], ['#3f9a46', '#358c3e'], rnd, -6);
  },
  fundo_do_mar(g, ctx) {
    const rnd = semente(86);
    const rochas = ['#8a7f6a', '#6f6a5e', '#9a8f78'];
    for (let i = 0; i < 40; i++) {
      const a = rnd() * Math.PI * 2; const r = 30 + rnd() * 160; const s = 3 + rnd() * 10;
      const ro = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), std(rochas[i % 3]));
      ro.scale.set(s, s * 0.6, s);
      ro.position.set(Math.cos(a) * r, s * 0.1, Math.sin(a) * r);
      g.add(ro);
    }
    const algas = [];
    for (let i = 0; i < 90; i++) {
      const a = rnd() * Math.PI * 2; const r = 18 + rnd() * 120; const h = 3 + rnd() * 7;
      const al = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.35, h, 5), std(i % 3 ? '#3f9a5a' : '#c0507a'));
      al.geometry.translate(0, h / 2, 0);
      al.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      g.add(al);
      algas.push(al);
    }
    ctx.animar.push((t) => algas.forEach((al, i) => { al.rotation.z = 0.18 * Math.sin(t * 1.1 + i); al.rotation.x = 0.1 * Math.cos(t * 0.9 + i * 0.7); }));
    // raios de luz vindos da superfície
    for (let i = 0; i < 8; i++) {
      const raio = new THREE.Mesh(new THREE.CylinderGeometry(2, 6, 80, 6, 1, true), new THREE.MeshBasicMaterial({ color: '#cfefff', transparent: true, opacity: 0.08, side: THREE.DoubleSide, fog: false, depthWrite: false }));
      raio.position.set((rnd() - 0.5) * 80, 40, -20 - rnd() * 60);
      raio.rotation.z = (rnd() - 0.5) * 0.4;
      g.add(raio);
    }
  },
  espaco(g, ctx) {
    const rnd = semente(87);
    const N = 1500;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = rnd() * 2 - 1; const a = rnd() * Math.PI * 2; const r = 500;
      pos.set([Math.sqrt(1 - u * u) * Math.cos(a) * r, u * r, Math.sqrt(1 - u * u) * Math.sin(a) * r], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const est = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, fog: false }));
    est.frustumCulled = false;
    g.add(est);
    // nebulosas suaves (manchas de luz com borda esfumada) para o espaço não ficar preto chapado
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const c2 = cv.getContext('2d');
    const gr = c2.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    c2.fillStyle = gr;
    c2.fillRect(0, 0, 128, 128);
    const texNeb = new THREE.CanvasTexture(cv);
    for (const [cor, x, y, z, k] of [['#7e57c2', -300, 60, -380, 420], ['#5c6bc0', 20, 30, -390, 300], ['#1e88e5', 340, -90, -320, 460], ['#ec407a', 140, 240, 380, 380], ['#26c6da', -360, -40, 260, 360]]) {
      const n = new THREE.Sprite(new THREE.SpriteMaterial({ map: texNeb, color: cor, transparent: true, opacity: 0.22, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      n.scale.set(k, k * 0.7, 1);
      n.position.set(x, y, z);
      g.add(n);
    }
    ctx.ceu = 'espaco';
  },
  lua(g, ctx) {
    const rnd = semente(88);
    CONSTRUTORES.espaco(g, ctx);
    morros(g, 10, 220, [80, 16, 70], ['#a9a9b4', '#9a9aa6', '#b4b4be'], rnd, -4);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2; const r = 8 + rnd() * 90; const k = 1 + rnd() * 5;
      const cr = new THREE.Mesh(new THREE.TorusGeometry(k, k * 0.22, 5, 18), std('#8e8e99'));
      cr.rotation.x = Math.PI / 2;
      cr.scale.z = 0.35;
      cr.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
      g.add(cr);
      const fundo = new THREE.Mesh(new THREE.CircleGeometry(k, 18), std('#858590'));
      fundo.rotation.x = -Math.PI / 2;
      fundo.position.set(cr.position.x, 0.01, cr.position.z);
      g.add(fundo);
    }
    const terra = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), std('#3f8fe0', { emissive: '#1a3f80', emissiveIntensity: 0.4 }));
    terra.scale.setScalar(38);
    terra.position.set(40, 52, -300);
    g.add(terra);
    ctx.ceu = 'espaco';
  },
  interior(g, ctx) {
    comodo(g, ctx, {
      parede: '#f1e6d0', piso: '#b98a56', tipoPiso: 'madeira',
      moveis: [
        ['sofa', [0, -4.4], 0, { largura: 2.4 }, 'tras'], ['abajur', [-1.75, -4.6], 0, {}, 'tras'], ['abajur', [1.75, -4.6], 0, {}, 'tras'],
        ['estante_livros', [-3.6, -4.75], 0, { largura: 1.4 }, 'tras'], ['ar_condicionado', [0, -4.9], 0, { altura: 2.75 }, 'tras'], ['tomada', [2.6, 0.3, -4.97], 0, {}, 'tras'],
        ['tv', [5.2, 0], -90, { cor: '#1565c0' }, 'dir'], ['estante_livros', [-5.25, 0.5], 90, {}, 'esq'],
        ['mesa', [3.9, -3.6], 0, { largura: 1.3, profundidade: 0.9 }, 'tras'], ['cadeira', [3.5, -2.9], 180, {}, 'tras'], ['cadeira', [4.3, -2.9], 180, {}, 'tras'],
        ['arbusto', [4.9, -4.55], 0, { flowers: true }, 'tras', 0.45], ['arbusto', [-4.9, -2.8], 0, {}, 'esq', 0.4],
      ],
      extras(g2, paredes) {
        naParede(paredes, 'tras', caixa(g2, '#e57373', 1.0, 0.7, 0.05, -0.75, 1.55, -4.92));
        naParede(paredes, 'tras', caixa(g2, '#64b5f6', 0.7, 0.7, 0.05, 0.75, 1.55, -4.92));
        naParede(paredes, 'tras', caixa(g2, '#ffd54f', 0.7, 0.5, 0.05, 3.9, 1.6, -4.92));
        caixa(g2, '#c9a27e', 3.6, 0.02, 2.4, 0, 0, -2.6);
        caixa(g2, '#8d6e63', 1.2, 0.4, 0.6, 0, 0, -2.8);
        caixa(g2, '#ef5350', 0.25, 0.25, 0.25, 0.3, 0.4, -2.8);
      },
    });
  },
  sala_de_aula(g, ctx) {
    const carteiras = [];
    // duas colunas de cada lado de um corredor central (cabem no quadro vertical; o corredor fica livre para a ação)
    for (const x of [-2.5, -1.15, 1.15, 2.5]) for (const z of [-1.4, 0.2, 1.8, 3.4]) carteiras.push(['carteira', [x, z], 180, {}, null]);
    ctx.rotas = {
      tipo: 'interior',
      assentos: carteiras.map(([, [x, z]], i) => ({ x, z: z + 0.35, giro: Math.PI, altura: 0.48, acao: ['sit', 'sit_type', 'sit', 'sit_talk'][i % 4], idade: i % 3 ? 'crianca' : 'adolescente' })),
      postos: [{ x: 1.6, z: -3.9, giro: 0.4, acao: 'present', perfil: 'professora' }],
    };
    comodo(g, ctx, {
      parede: '#f6efd9', rodape: '#9c7b55', piso: '#d8d2c4', tipoPiso: 'azulejo',
      moveis: [
        ['lousa', [0, -4.88], 0, { largura: 3.4, texto: 'Aula de hoje' }, 'tras'], ['relogio_parede', [0, 3.0, -4.9], 0, { tamanho: 0.42 }, 'tras'],
        ['mesa', [3.4, -3.7], 0, { largura: 1.5, profundidade: 0.8 }, 'tras'], ['cadeira', [3.4, -4.4], 0, {}, 'tras'],
        ['globo_terrestre', [2.95, 0.76, -3.7], 0, { tamanho: 0.4 }, 'tras'], ['livro', [3.8, 0.77, -3.6], 20, {}, 'tras'],
        ['estante_livros', [-3.6, -4.75], 0, { largura: 1.4 }, 'tras'], ['ar_condicionado', [4.4, -4.9], 0, { altura: 2.75 }, 'tras'],
        ['mochila', [-3.55, -0.9], 30, {}, 'esq'], ['mochila', [3.6, 0.8], -20, { cor: '#1e88e5' }, 'dir'],
        ...carteiras,
      ],
      extras(g2, paredes) {
        for (const [x, cor] of [[-4.6, '#81c784'], [4.6, '#ffb74d']]) naParede(paredes, 'tras', caixa(g2, cor, 0.8, 1.0, 0.05, x, 1.4, -4.92));
        naParede(paredes, 'esq', caixa(g2, '#4fc3f7', 0.05, 1.2, 2.2, -5.47, 1.3, -1));
      },
    });
  },
  cozinha(g, ctx) {
    comodo(g, ctx, {
      parede: '#fff6e5', rodape: '#b0b8c0', piso: '#e8eef2', tipoPiso: 'azulejo', azulejo: '#cfe8ec',
      moveis: [
        ['pia', [-2.4, -4.6], 0, { largura: 1.2 }, 'tras'], ['fogao', [-0.2, -4.65], 0, { acesas: 1 }, 'tras'], ['panela', [-0.38, 0.88, -4.8], 0, {}, 'tras'],
        ['geladeira', [4.4, -4.6], 0, {}, 'tras'], ['micro_ondas', [1.8, 0.9, -4.75], 0, { ligado: false }, 'tras'], ['liquidificador', [-4.4, 0.9, -4.75], 0, { ligado: false }, 'tras'],
        ['forno', [3.1, -4.65], 0, { aceso: false }, 'tras'], ['tomada', [-3.6, 1.15, -4.97], 0, {}, 'tras'],
        ['mesa', [-4.3, 0.8], 90, { largura: 1.6, profundidade: 1 }, 'esq'], ['cadeira', [-3.5, 0.4], -90, {}, 'esq'], ['cadeira', [-3.5, 1.3], -90, {}, 'esq'],
        ['armario', [5.05, 1.5], -90, { cor: '#ffffff' }, 'dir'],
      ],
      extras(g2, paredes) {
        for (const [x0, x1] of [[-5.3, -3.0], [-1.8, -0.8], [0.4, 2.5]]) naParede(paredes, 'tras', caixa(g2, '#a9743f', x1 - x0, 0.86, 0.6, (x0 + x1) / 2, 0, -4.65));
        for (const [x0, x1] of [[-5.3, -3.0], [-1.8, -0.8], [0.4, 2.5]]) naParede(paredes, 'tras', caixa(g2, '#eceff1', x1 - x0, 0.04, 0.62, (x0 + x1) / 2, 0.86, -4.65));
        naParede(paredes, 'tras', caixa(g2, '#d7ccc8', 4.4, 0.75, 0.4, -3.1, 1.95, -4.75));
        naParede(paredes, 'tras', caixa(g2, '#d7ccc8', 1.6, 0.75, 0.4, 1.5, 1.95, -4.75));
        caixa(g2, '#ef9a9a', 1.2, 0.02, 0.8, 0.0, 0, -3.6);
      },
    });
  },
  banheiro(g, ctx) {
    comodo(g, ctx, {
      L: 9, P: 8, parede: '#eef6fa', rodape: '#8fb8c8', piso: '#dde7ee', tipoPiso: 'azulejo', azulejo: '#a9d6e5', janelas: ['esq'],
      moveis: [
        ['pia', [-1.9, -3.6], 0, { largura: 1 }, 'tras'], ['vaso_sanitario', [0.0, -3.5], 0, {}, 'tras'],
        ['chuveiro', [2.9, -3.3], 0, { ligado: false }, 'tras'], ['maquina_lavar', [4.15, 0.6], -90, { ligada: false }, 'dir'],
        ['armario', [-3.95, -3.55], 0, { cor: '#eceff1' }, 'tras', 0.8], ['tomada', [-1.1, 1.2, -3.97], 0, {}, 'tras'],
      ],
      extras(g2, paredes) {
        naParede(paredes, 'tras', caixa(g2, '#e3f2fd', 0.9, 0.8, 0.04, -1.9, 1.3, -3.96));
        naParede(paredes, 'tras', caixa(g2, '#b0bec5', 0.9, 0.05, 0.05, 1.1, 1.3, -3.95));
        naParede(paredes, 'tras', caixa(g2, '#f48fb1', 0.5, 0.6, 0.03, 1.1, 0.75, -3.94));
        const vidro = new THREE.MeshStandardMaterial({ color: '#cfe9ff', transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2, 1.6), vidro); box.position.set(2.0, 1, -3.2); g2.add(box); naParede(paredes, 'tras', box);
        caixa(g2, '#b0bec5', 1.8, 0.06, 1.6, 2.9, 0, -3.2);
        caixa(g2, '#80cbc4', 1.2, 0.02, 0.7, -1.4, 0, -2.4);
        caixa(g2, '#4db6ac', 0.3, 0.5, 0.3, -3.2, 0, 1.5);
      },
    });
  },
  quarto(g, ctx) {
    comodo(g, ctx, {
      parede: '#e7ddf3', rodape: '#b9a6cf', piso: '#b98a56', tipoPiso: 'madeira',
      moveis: [
        ['cama', [-1.2, -3.85], 0, {}, 'tras'], ['abajur', [0.65, 0.55, -4.55], 0, { altura: 0.5 }, 'tras'], ['abajur', [-3.05, 0.55, -4.55], 0, { altura: 0.5 }, 'tras'],
        ['armario', [3.7, -4.6], 0, {}, 'tras'], ['estante_livros', [5.25, 0], -90, {}, 'dir'], ['ar_condicionado', [-1.2, -4.9], 0, { altura: 2.8 }, 'tras'],
        ['mesa', [-5.0, 1.0], 90, { largura: 1.4, profundidade: 0.7 }, 'esq'], ['cadeira', [-4.4, 1.0], -90, {}, 'esq'], ['notebook', [-5.0, 0.76, 1.0], 90, {}, 'esq'],
        ['mochila', [2.0, -4.4], 10, { cor: '#e53935' }, 'tras'],
      ],
      extras(g2, paredes) {
        for (const x of [0.65, -3.05]) naParede(paredes, 'tras', caixa(g2, '#8d6e63', 0.5, 0.55, 0.45, x, 0, -4.55));
        caixa(g2, '#ce93d8', 2.6, 0.02, 1.8, 0.2, 0, -1.4);
        naParede(paredes, 'tras', caixa(g2, '#ffd54f', 0.8, 0.6, 0.05, 2.1, 1.8, -4.92));
        naParede(paredes, 'tras', caixa(g2, '#4fc3f7', 0.6, 0.8, 0.05, -4.6, 1.6, -4.92));
      },
    });
  },
  apartamento(g, ctx) {
    // planta aberta: cozinha (esq.), sala (centro) e quarto (dir.), divisórias baixas para a câmera enxergar tudo
    comodo(g, ctx, {
      L: 15, P: 10, H: 3.2, parede: '#f3ead8', rodape: '#c8b38f', piso: '#b98a56', tipoPiso: 'madeira', janelas: ['esq', 'dir', 'tras'],
      moveis: [
        // sala
        ['sofa', [0.3, -4.2], 0, { largura: 2.4, cor: '#5c6bc0' }, 'tras'], ['abajur', [-1.4, -4.4], 0, {}, 'tras'], ['planta_vaso', [1.9, -4.5], 0, { tipo: 'costela' }, 'tras'],
        ['tv', [2.6, -1.2], -90, { cor: '#1565c0', texto: '' }, null], ['ventilador_teto', [0.3, -1.6], 0, { altura: 3.15 }, 'teto'], ['quadro', [0.3, 1.7, -4.96], 0, { tema: 'paisagem' }, 'tras'],
        ['poltrona', [-1.6, -2.0], 50, { cor: '#ef6c00' }, null],
        // cozinha
        ['geladeira', [-6.9, -4.45], 0, {}, 'tras'], ['fogao', [-5.7, -4.55], 0, { acesas: 1 }, 'tras'], ['pia', [-4.4, -4.5], 0, { largura: 1 }, 'tras'], ['micro_ondas', [-3.4, 0.9, -4.65], 0, { ligado: false }, 'tras'],
        ['mesa', [-5.2, -1.2], 0, { largura: 1.3, profundidade: 0.9 }, null], ['cadeira', [-5.6, -0.4], 180, {}, null], ['cadeira', [-4.8, -0.4], 180, {}, null], ['cadeira', [-5.2, -2.0], 0, {}, null],
        ['cesta_frutas', [-5.2, 0.76, -1.2], 0, {}, null], ['liquidificador', [-6.4, 0.9, -4.65], 0, { ligado: false }, 'tras'],
        // quarto
        ['cama', [5.2, -3.95], 0, { cor: '#f48fb1' }, 'tras'], ['armario', [7.0, -1.2], -90, {}, 'dir'], ['abajur', [6.5, 0.55, -4.6], 0, { altura: 0.5 }, 'tras'],
        ['mesa', [4.5, 0.6], 90, { largura: 1.2, profundidade: 0.6 }, null], ['notebook', [4.5, 0.76, 0.6], 90, {}, null], ['cadeira', [5.1, 0.6], -90, {}, null],
        ['cortina', [-7.42, 0, -1.0], 90, { cor: '#ffcc80' }, 'esq'], ['cortina', [7.42, 0, 0.9], -90, { cor: '#b39ddb' }, 'dir'],
      ],
      extras(g2, paredes) {
        for (const x of [-2.6, 3.6]) { caixa(g2, '#efe3cc', 0.14, 1.25, 4.2, x, 0, -2.9); caixa(g2, '#8d7b68', 0.16, 0.05, 4.2, x, 1.25, -2.9); }
        for (const [x0, x1] of [[-7.4, -6.3], [-5.0, -3.0]]) naParede(paredes, 'tras', caixa(g2, '#a9743f', x1 - x0, 0.88, 0.6, (x0 + x1) / 2, 0, -4.55));
        naParede(paredes, 'tras', caixa(g2, '#d7ccc8', 4.4, 0.7, 0.36, -5.2, 1.9, -4.75));
        caixa(g2, '#c9a27e', 3.4, 0.02, 2.4, 0.3, 0, -2.4); caixa(g2, '#8d6e63', 1.1, 0.4, 0.6, 0.3, 0, -2.5);
        caixa(g2, '#b39ddb', 2.2, 0.02, 1.6, 5.2, 0, -2.2);
        caixa(g2, '#8d6e63', 0.5, 0.55, 0.45, 6.5, 0, -4.6);
      },
      rotas: {
        tipo: 'interior',
        assentos: [{ x: -0.3, z: -4.1, giro: 0, altura: 0.45, acao: 'sit_talk' }, { x: -5.2, z: -2.3, giro: 0, altura: 0.47, acao: 'sit_eat' }],
        postos: [{ x: -5.7, z: -3.85, giro: Math.PI, acao: 'stir', item: 'colher' }, { x: 1.2, z: -2.0, giro: -0.4, acao: 'play', idade: 'crianca' }],
      },
    });
  },
  escritorio(g, ctx) {
    const mov = []; const assentos = [];
    for (const x of [-3.9, -2.0, 2.0, 3.9]) for (const z of [-3.2, -0.8, 1.6]) {
      mov.push(['mesa', [x, z], 0, { largura: 1.5, profundidade: 0.75, cor: '#eceff1' }, null], ['computador', [x, 0.76, z - 0.15], 0, {}, null], ['cadeira_escritorio', [x, z + 0.72], 180, {}, null]);
      assentos.push({ x, z: z + 0.72, giro: Math.PI, altura: 0.5, acao: 'sit_type', perfil: null });
    }
    comodo(g, ctx, {
      L: 14, P: 11, H: 3.3, parede: '#eef2f5', rodape: '#90a4ae', piso: '#7986cb', tipoPiso: 'azulejo', janelas: ['esq', 'dir', 'tras'],
      moveis: [
        ...mov, ['lousa', [0, -5.38], 0, { largura: 3, cor: '#f5f7f8', texto: 'Metas 2026 ✓' }, 'tras'], ['planta_vaso', [-6.6, -5], 0, { tipo: 'palmeirinha' }, 'tras'], ['planta_vaso', [6.6, -5], 0, { tipo: 'costela' }, 'tras'],
        ['bebedouro', [6.6, 2.8], -90, {}, 'dir'], ['armario_arquivo', [-6.7, 2.8], 90, {}, 'esq'], ['armario_arquivo', [-6.7, 3.6], 90, {}, 'esq'], ['impressora', [6.4, 0.76, -3.6], -90, {}, 'dir'], ['mesa', [6.4, -3.6], 90, { largura: 1.2, profundidade: 0.7, cor: '#eceff1' }, 'dir'],
      ],
      rotas: { tipo: 'interior', assentos, postos: [{ x: 1.8, z: -4.6, giro: 0.3, acao: 'present', perfil: 'empresaria' }], corredores: [{ pts: [[0, 4], [0, -3.5], [1.2, -3.5]], perfil: 'programadora', n: 1, clip: 'walk', item: 'tablet' }] },
    });
  },
  recepcao(g, ctx) {
    comodo(g, ctx, {
      L: 14, P: 11, H: 4.2, parede: '#e8e2d6', rodape: '#5d4037', piso: '#cfd8dc', tipoPiso: 'azulejo', janelas: ['esq', 'dir'],
      moveis: [
        ['balcao', [0, -3.0], 0, { largura: 3.6, cor: '#5d4037', texto: 'RECEPÇÃO' }, null], ['computador', [0.8, 1.05, -3.15], 180, {}, null],
        ['elevador_porta', [-4.2, -5.42], 0, { andar: 3 }, 'tras'], ['elevador_porta', [4.2, -5.42], 0, { andar: 7 }, 'tras'],
        ['planta_vaso', [-6.6, -5], 0, { tipo: 'palmeirinha' }, 'tras'], ['planta_vaso', [6.6, -5], 0, { tipo: 'palmeirinha' }, 'tras'], ['planta_vaso', [-2.2, -5], 0, { tipo: 'costela' }, 'tras'],
        ['sofa', [-6.3, 1.0], 90, { cor: '#455a64', largura: 2.2 }, 'esq'], ['sofa', [6.3, 1.0], -90, { cor: '#455a64', largura: 2.2 }, 'dir'], ['relogio_parede', [0, 3.1, -5.4], 0, { tamanho: 0.6 }, 'tras'],
        ['catraca', [-1.8, -1.2], 0, {}, null], ['catraca', [1.8, -1.2], 0, {}, null],
      ],
      extras(g2, paredes) { naParede(paredes, 'tras', caixa(g2, '#3e2723', 5.5, 2.6, 0.08, 0, 0.5, -5.44)); caixa(g2, '#8d6e63', 4.2, 0.02, 2.2, 0, 0, 2.6); },
      rotas: { tipo: 'interior', postos: [{ x: 0, z: -3.75, giro: 0, acao: 'type', perfil: 'recepcionista' }, { x: -4.2, z: -4.3, giro: Math.PI, acao: 'phone' }],
        corredores: [{ pts: [[-6, 4.5], [-1.8, 0], [-1.8, -3.6], [-3.6, -4.6]], n: 1, perfil: 'empresario', clip: 'walk' }, { pts: [[6, 4.5], [1.8, 0], [1.8, -3.6], [3.8, -4.6]], n: 1, perfil: 'carteiro' }] },
    });
  },
  hospital(g, ctx) {
    const mov = [];
    for (const x of [-4.5, 0, 4.5]) mov.push(['cama_hospital', [x, -3.6], 0, {}, 'tras'], ['monitor_cardiaco', [x + 1.25, -4.7], 0, { bpm: 70 + x * 3 }, 'tras'], ['suporte_soro', [x - 1.25, -4.2], 0, {}, 'tras']);
    for (const x of [-2.25, 2.25]) mov.push(['cortina_hospital', [x, -3.0], 90, {}, null]);
    comodo(g, ctx, {
      L: 14, P: 10, H: 3.2, parede: '#e8f4f2', rodape: '#80cbc4', piso: '#e0f2f1', tipoPiso: 'azulejo', azulejo: '#b2dfdb', janelas: ['esq', 'dir'],
      moveis: [...mov, ['pia', [-6.6, 1.5], 90, { largura: 0.9 }, 'esq'], ['armario', [6.6, 1.5], -90, { cor: '#eceff1' }, 'dir'], ['cadeira', [-2.8, -2.2], 30, {}, null], ['relogio_parede', [0, 2.6, -4.95], 0, {}, 'tras']],
      extras(g2, paredes) { naParede(paredes, 'tras', caixa(g2, '#e53935', 0.5, 0.5, 0.05, -6.5, 2.2, -4.94)); naParede(paredes, 'tras', caixa(g2, '#ffffff', 0.16, 0.36, 0.06, -6.5, 2.27, -4.92)); naParede(paredes, 'tras', caixa(g2, '#ffffff', 0.36, 0.16, 0.06, -6.5, 2.37, -4.92)); },
      rotas: { tipo: 'interior', assentos: [{ x: 4.5, z: -2.6, giro: 0, altura: 0.62, acao: 'sit_talk' }, { x: -2.8, z: -2.0, giro: 0.5, altura: 0.47, acao: 'sit' }], postos: [{ x: 1.4, z: -2.0, giro: -0.8, acao: 'read_clipboard', perfil: 'medico' }],
        corredores: [{ pts: [[-6, 1.2], [6, 1.2]], perfil: 'enfermeira', n: 1, v: 0.9 }] },
    });
  },
  supermercado(g, ctx) {
    const mov = [];
    for (const x of [-4.4, -1.2, 2.0]) mov.push(['prateleira_mercado', [x, -1.6], 0, { comprimento: 5, seed: Math.round(x * 10) }, null]);
    comodo(g, ctx, {
      L: 15, P: 12, H: 4, parede: '#fff8e1', rodape: '#ffb300', piso: '#eceff1', tipoPiso: 'azulejo', janelas: ['esq'],
      moveis: [
        ...mov, ['freezer_mercado', [-3, -5.55], 0, { comprimento: 6 }, 'tras'], ['freezer_mercado', [3.6, -5.55], 0, { comprimento: 4 }, 'tras'],
        ['caixa_mercado', [5.6, 2.6], 0, {}, null], ['caixa_mercado', [5.6, 0.2], 0, {}, null], ['banca_frutas', [-6.2, 3.0], 90, {}, 'esq'], ['carrinho_compras', [4.0, 4.4], 200, {}, null], ['carrinho_compras', [4.6, 4.6], 200, {}, null],
      ],
      extras(g2, paredes) { naParede(paredes, 'tras', caixa(g2, '#e53935', 6, 0.7, 0.06, 0, 3.0, -5.95)); },
      rotas: { tipo: 'interior', postos: [{ x: 6.35, z: 2.6, giro: -Math.PI / 2, acao: 'type', perfil: 'atendente' }, { x: -2.8, z: -2.4, giro: Math.PI / 2, acao: 'browse' }, { x: 0.4, z: -0.6, giro: -Math.PI / 2, acao: 'browse' }],
        corredores: [{ pts: [[-2.8, 3.5], [-2.8, -4.4]], n: 1, clip: 'carry' }, { pts: [[0.4, -4.4], [0.4, 3.5]], n: 1 }] },
    });
  },
  restaurante(g, ctx) {
    const mov = []; const assentos = [];
    for (const [x, z] of [[-4.2, -2.2], [0, -2.2], [4.2, -2.2], [-4.2, 1.2], [4.2, 1.2]]) {
      mov.push(['mesa_restaurante', [x, z], 0, {}, null], ['cadeira', [x - 0.75, z], 90, {}, null], ['cadeira', [x + 0.75, z], -90, {}, null]);
      assentos.push({ x: x - 0.72, z, giro: Math.PI / 2, altura: 0.47, acao: 'sit_eat' }, { x: x + 0.72, z, giro: -Math.PI / 2, altura: 0.47, acao: 'sit_talk' });
    }
    comodo(g, ctx, {
      L: 14, P: 10, H: 3.4, parede: '#f6e3c8', rodape: '#6d4c41', piso: '#8d6e63', tipoPiso: 'madeira', janelas: ['esq', 'dir'],
      moveis: [...mov, ['balcao', [0, -4.4], 0, { largura: 4.2, cor: '#6d4c41', texto: '' }, 'tras'], ['cafeteira', [1.2, 1.05, -4.5], 0, {}, 'tras'], ['planta_vaso', [-6.5, -4.5], 0, {}, 'tras'], ['planta_vaso', [6.5, -4.5], 0, { tipo: 'palmeirinha' }, 'tras'], ['quadro', [-3.5, 1.8, -4.96], 0, { tema: 'comida' }, 'tras'], ['quadro', [3.5, 1.8, -4.96], 0, { tema: 'paisagem' }, 'tras']],
      extras(g2, paredes) { for (const x of [-4.2, 0, 4.2]) { const l = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.3, 12, 1, true), new THREE.MeshStandardMaterial({ color: '#ffb300', emissive: '#ffcc80', emissiveIntensity: 0.6, side: THREE.DoubleSide })); l.position.set(x, 2.55, -2.2); g2.add(l); caixa(g2, '#3e2723', 0.02, 0.6, 0.02, x, 2.7, -2.2); } },
      rotas: { tipo: 'interior', assentos, postos: [{ x: -0.8, z: -4.95, giro: 0, acao: 'idle', perfil: 'cozinheira' }], corredores: [{ pts: [[-6, -0.5], [6, -0.5]], perfil: 'garcom', n: 1, v: 0.8 }] },
    });
  },
  fabrica(g, ctx) {
    comodo(g, ctx, {
      L: 20, P: 15, H: 6.5, parede: '#cfd8dc', rodape: '#ffb300', piso: '#9ea7ad', tipoPiso: 'azulejo', janelas: ['esq', 'dir', 'tras'],
      moveis: [
        ['esteira', [-3, -3.5], 90, { comprimento: 10 }, null], ['braco_robotico', [-6.5, -4.6], 0, {}, 'tras'], ['braco_robotico', [0.5, -4.6], 0, {}, 'tras'],
        ['maquina_industrial', [6.5, -5.2], 0, {}, 'tras'], ['maquina_industrial', [6.5, -1.5], -90, {}, 'dir'], ['pallet', [-8.4, 3.5], 0, {}, 'esq'], ['pallet', [-8.4, 5.2], 0, {}, 'esq'], ['pallet', [8.4, 5], 0, {}, 'dir'],
        ['caixa_madeira', [-8.2, 0.2, 1.6], 0, {}, 'esq'], ['prateleira_industrial', [9.2, 2], -90, {}, 'dir'],
      ],
      extras(g2) { for (const x of [-1.2, 2.2]) caixa(g2, '#fdd835', 0.12, 0.01, 14, x, 0, 0); caixa(g2, '#fdd835', 20, 0.01, 0.12, 0, 0, 2.6); },
      rotas: { tipo: 'interior', postos: [{ x: -1.3, z: -2.2, giro: -Math.PI / 2, acao: 'read_clipboard', perfil: 'engenheira' }, { x: 5.2, z: -4.4, giro: Math.PI / 2, acao: 'type', perfil: 'mecanico' }, { x: 5.4, z: -1.5, giro: Math.PI / 2, acao: 'drill', perfil: 'eletricista' }],
        faixas: [{ pts: [[-11, 4.2], [11, 4.2]], tipos: ['empilhadeira'], n: 1 }], corredores: [{ pts: [[-9, 1.2], [9, 1.2]], perfil: 'construtor', clip: 'carry', n: 1 }] },
    });
  },
  laboratorio(g, ctx) {
    const k = 1.6;
    comodo(g, ctx, {
      parede: '#f3f7f9', rodape: '#90a4ae', piso: '#e0e4e8', tipoPiso: 'azulejo',
      moveis: [
        ['bequer', [-4.2, 0.92, -4.55], 0, { liquido: '#66bb6a' }, 'tras', k], ['erlenmeyer', [-3.4, 0.92, -4.6], 0, { liquido: '#ab47bc' }, 'tras', k],
        ['tubo_ensaio', [-2.7, 0.92, -4.5], 0, { liquido: '#ffb300' }, 'tras', k], ['tubo_ensaio', [-2.45, 0.92, -4.5], 0, { liquido: '#e53935' }, 'tras', k],
        ['microscopio', [-1.3, 0.92, -4.6], 0, {}, 'tras', 1.3], ['bico_bunsen', [1.2, 0.92, -4.6], 0, {}, 'tras', k], ['bequer', [2.0, 0.92, -4.5], 0, { liquido: '#42a5f5', borbulha: true }, 'tras', k],
        ['erlenmeyer', [2.8, 0.92, -4.6], 0, { liquido: '#26a69a' }, 'tras', k], ['atomo', [4.3, 1.15, -4.4], 0, { tamanho: 0.8 }, 'tras'],
        ['lousa', [-5.38, 0.2], 90, { largura: 3, texto: 'H₂O  ·  E = mc²' }, 'esq'], ['estante_livros', [5.25, -1.2], -90, { largura: 1.6 }, 'dir'],
        ['dna', [5.0, 1.8], 0, { altura: 1.8 }, 'dir'], ['termometro', [-4.9, -3.2], 0, { altura: 1.4 }, 'esq'],
      ],
      rotas: { tipo: 'interior', postos: [{ x: -3.6, z: -3.8, giro: Math.PI, acao: 'stir', perfil: 'cientista' }, { x: 2.2, z: -3.8, giro: Math.PI, acao: 'read_clipboard', perfil: 'medica' }, { x: 4.6, z: -1.2, giro: -2.2, acao: 'type', perfil: 'programadora', item: 'tablet' }], corredores: [{ pts: [[-4.5, 2.5], [4.5, 2.5]], perfil: 'cientista', n: 1, v: 0.8 }] },
      extras(g2, paredes) {
        naParede(paredes, 'tras', caixa(g2, '#eceff1', 10.6, 0.9, 0.8, 0, 0, -4.55));
        naParede(paredes, 'tras', caixa(g2, '#37474f', 10.6, 0.05, 0.82, 0, 0.9, -4.55));
        for (const y of [1.75, 2.35]) naParede(paredes, 'tras', caixa(g2, '#cfd8dc', 7, 0.05, 0.3, -1, y, -4.82));
        const cores = ['#e53935', '#43a047', '#1e88e5', '#fdd835', '#8e24aa', '#fb8c00'];
        for (let i = 0; i < 20; i++) {
          const fr = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 8), new THREE.MeshStandardMaterial({ color: cores[i % 6], roughness: 0.3 }));
          fr.position.set(-4.3 + (i % 10) * 0.72, (i < 10 ? 1.75 : 2.35) + 0.18, -4.8);
          g2.add(fr);
          naParede(paredes, 'tras', fr);
        }
      },
    });
  },

};

registrarInterioresV4(CONSTRUTORES, { comodo, caixa, naParede });
registrarInterioresV5(CONSTRUTORES, { comodo, caixa, naParede });
registrarInterioresV7(CONSTRUTORES, { comodo, caixa, naParede });
registrarShoppingV7(CONSTRUTORES);

// ---------- V5: nuvens em 2 camadas, céu em 3 tons com halo do sol e horizonte distante ----------
// giro FIXO do anel de nuvens: o ângulo é t·giro (função pura de t); velocidade por clima viraria salto na troca de cena
export const GIRO_NUVENS = 0.007; // rad/s ≈ 1,6 m/s a 230 m (a velocidade antiga)
// noite: claro o bastante para a luz fraca da lua (com '#3b4868' as nuvens saíam pretas na folha)
const TOM_NUVEM = { amanhecer: '#ffe2c4', tarde: '#ffd9bd', noite: '#a9b8de', nublado: '#e4e8ee' };
const tomNuvem = (horario, clima) => (clima === 'chuva' || clima === 'tempestade' ? '#9aa4b2' : TOM_NUVEM[horario] || '#ffffff');
const HALO = { amanhecer: 0.9, tarde: 1, dia: 0.35 };
const SEM_HORIZONTE = new Set(['montanhas']); // o relevo do próprio cenário já é maior que o anel
const URBANOS = new Set(['cidade', 'centro', 'rua_comercial', 'comunidade', 'estacao_trem', 'porto', 'industrial', 'obra']);
const TINTA_COLINA = { areia: '#c8b27c', neve: '#dfe8f0', terra: '#8f9a62' };

// anel low poly sem índice (cor chapada por triângulo, MeshBasicMaterial: o Rust desenha igual). Guarda a cor base de cada
// vértice e a névoa (perspectiva aérea: 0 = cor própria, 1 = cor do horizonte do céu); pintarHorizonte mistura as duas.
function malhaAnel(nome, nevoaDe, montar) {
  const pos = []; const cor = []; const nevoa = [];
  const U = new THREE.Vector3(); const V = new THREE.Vector3(); const N = new THREE.Vector3(); const C = new THREE.Color();
  montar((p0, p1, p2, base) => {
    N.crossVectors(U.subVectors(p1, p0), V.subVectors(p2, p0)).normalize();
    const cx = (p0.x + p1.x + p2.x) / 3; const cz = (p0.z + p1.z + p2.z) / 3; const r = Math.hypot(cx, cz);
    if (Math.abs(N.y) > 0.9 ? N.y < 0 : N.x * cx + N.z * cz > 0) N.negate(); // face para cima / para o centro
    // luz de cima + um lado fixo em volta do anel (encosta da esquerda mais clara), vale para qualquer direção da câmera
    C.set(base).multiplyScalar(Math.min(1, 0.62 + 0.3 * N.y + (0.14 * (N.z * cx - N.x * cz)) / r));
    for (const p of [p0, p1, p2]) { pos.push(p.x, p.y, p.z); cor.push(C.r, C.g, C.b); nevoa.push(nevoaDe(p.y)); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cor, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  m.name = nome;
  m.userData = { base: Float32Array.from(cor), nevoa: Float32Array.from(nevoa), tinta: new THREE.Color('#ffffff'), semAO: true }; // semAO: a oclusão de luz do JS (GTAO) a 300–520 m escurecia o anel quase até o preto
  return m;
}

// perfil de serra em volta do anel: alturas de controle interpoladas (cosseno) + ruído por coluna
function serra(rnd, n, nCtrl) {
  const ctrl = Array.from({ length: nCtrl }, () => rnd());
  return (i) => { const u = (i / n) * nCtrl; const a = Math.floor(u); const s = (1 - Math.cos((u - a) * Math.PI)) / 2; return ctrl[a % nCtrl] * (1 - s) + ctrl[(a + 1) % nCtrl] * s; };
}
function faixaAnel(tri, cols, cor) {
  const n = cols.length;
  for (let i = 0; i < n; i++) {
    const A = cols[i]; const B = cols[(i + 1) % n];
    for (let j = 0; j < A.length - 1; j++) { const c = cor(j, A[j + 1].y + B[j + 1].y); tri(A[j], B[j], B[j + 1], c); tri(A[j], B[j + 1], A[j + 1], c); }
  }
}
const pontoAnel = (a, r, y) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);

function criarHorizonte() {
  const grupo = new THREE.Group();
  grupo.name = 'horizonte';
  grupo.visible = false;
  // montanhas distantes (r ≈ 520, 28–100 m, neve nos picos)
  const montanhas = malhaAnel('horizonte:montanhas', (y) => 0.8 - 0.3 * THREE.MathUtils.clamp(y / 100, 0, 1), (tri) => {
    const rnd = semente(52); const n = 144; const alt = serra(rnd, n, 18);
    const cols = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2; const H = 28 + 62 * alt(i) ** 1.4 + rnd() * 10;
      cols.push([pontoAnel(a, 520, -30), pontoAnel(a, 510 - rnd() * 10, H * 0.38), pontoAnel(a, 514 - rnd() * 8, H * 0.74), pontoAnel(a, 520 + (rnd() - 0.5) * 10, H)]);
    }
    faixaAnel(tri, cols, (j, topo2) => (j === 2 && topo2 > 128 ? '#eef3f8' : '#7a8ca2'));
  });
  // colinas médias (r ≈ 330, 8–32 m); a tinta (verde, areia, neve) vem do chão do cenário
  const colinas = malhaAnel('horizonte:colinas', (y) => 0.55 - 0.25 * THREE.MathUtils.clamp(y / 32, 0, 1), (tri) => {
    const rnd = semente(53); const n = 96; const alt = serra(rnd, n, 12);
    const cols = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2; const H = 8 + 20 * alt(i) + rnd() * 4;
      cols.push([pontoAnel(a, 330, -20), pontoAnel(a, 324 - rnd() * 6, H * 0.55), pontoAnel(a, 330 + (rnd() - 0.5) * 8, H)]);
    }
    faixaAnel(tri, cols, () => '#ffffff');
  });
  // silhueta de prédios (cidade): caixas sem fundo nem costas, viradas para o centro
  const predios = malhaAnel('horizonte:predios', (y) => 0.6 - 0.25 * THREE.MathUtils.clamp(y / 80, 0, 1), (tri) => {
    const rnd = semente(54); const cores = ['#8d9bb0', '#9aa6b5', '#7f8ea3', '#a7adbb', '#8f9aa8'];
    for (let a = 0, i = 0; a < Math.PI * 2 - 0.03; i++) {
      const r = 300 + rnd() * 60; const w = 12 + rnd() * 20; const d = 10 + rnd() * 10;
      const h = rnd() < 0.2 ? 50 + rnd() * 35 : 14 + rnd() * 30;
      const ac = a + w / r / 2; const ux = Math.cos(ac); const uz = Math.sin(ac);
      const p = (s, t, y) => new THREE.Vector3(ux * (r + (s * d) / 2) - uz * ((t * w) / 2), y, uz * (r + (s * d) / 2) + ux * ((t * w) / 2));
      const quad = (q0, q1, q2, q3) => { const c = cores[i % cores.length]; tri(q0, q1, q2, c); tri(q0, q2, q3, c); };
      quad(p(-1, -1, -5), p(-1, 1, -5), p(-1, 1, h), p(-1, -1, h)); // frente
      quad(p(-1, -1, -5), p(1, -1, -5), p(1, -1, h), p(-1, -1, h)); // lados
      quad(p(-1, 1, -5), p(1, 1, -5), p(1, 1, h), p(-1, 1, h));
      quad(p(-1, -1, h), p(-1, 1, h), p(1, 1, h), p(1, -1, h)); // telhado
      a += (w / r) * (0.75 + rnd() * 0.5);
    }
  });
  grupo.add(montanhas, colinas, predios);
  return { grupo, montanhas, colinas, predios };
}

// perspectiva aérea: cor = base·tinta·luz do céu, puxada para a cor do horizonte pela névoa de cada vértice
function pintarHorizonte(h, ceu) {
  if (!h.grupo.visible) return;
  const luz = THREE.MathUtils.clamp((0.2126 * ceu.r + 0.7152 * ceu.g + 0.0722 * ceu.b) * 1.4, 0.18, 1);
  for (const m of h.grupo.children) {
    if (!m.visible) continue;
    const { base, nevoa, tinta } = m.userData; const cor = m.geometry.attributes.color; const arr = cor.array;
    for (let i = 0; i < nevoa.length; i++) {
      const k = nevoa[i]; const f = luz * (1 - k);
      arr[i * 3] = base[i * 3] * tinta.r * f + ceu.r * k;
      arr[i * 3 + 1] = base[i * 3 + 1] * tinta.g * f + ceu.g * k;
      arr[i * 3 + 2] = base[i * 3 + 2] * tinta.b * f + ceu.b * k;
    }
    cor.needsUpdate = true;
  }
}

// céu V5: 3 paradas (Bézier horizonte → meio → topo em √h: com meio no ponto médio é o degradê antigo), faixa clara de
// névoa no horizonte e halo do sol. Mesma conta no Rust (rust/src/desenho.rs, SHADER_FUNDO). V1–V4 seguem no material antigo.
const FRAG_CEU_V5 = `uniform vec3 topo; uniform vec3 horizonte; uniform vec3 meio; uniform vec3 solDir; uniform vec3 solCor; uniform float brilhoSol; varying vec3 vDir;
  void main(){ vec3 d = normalize(vDir); float h = clamp(d.y, 0.0, 1.0); float u = sqrt(h);
    vec3 cor = (1.0 - u) * (1.0 - u) * horizonte + 2.0 * u * (1.0 - u) * meio + u * u * topo;
    cor = mix(cor, min(horizonte * 1.15 + 0.03, vec3(1.0)), (1.0 - smoothstep(0.0, 0.08, h)) * 0.6);
    float s = max(dot(d, solDir), 0.0);
    cor += solCor * brilhoSol * (0.35 * pow(s, 6.0) + 0.6 * pow(s, 48.0));
    gl_FragColor = vec4(cor, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const HSL = {};
// meio = ponto médio entre horizonte e topo, um pouco mais claro e menos saturado (dá profundidade sem mexer em CEUS)
function meioCeu(u) { u.meio.value.copy(u.horizonte.value).lerp(u.topo.value, 0.5).getHSL(HSL); u.meio.value.setHSL(HSL.h, HSL.s * 0.82, Math.min(1, HSL.l * 1.06)); }

// ---------- V6.3 raios de sol ----------
// leque de trapézios em volta do disco (r 16): começa em 18 m e vai a 70–135 m, mais largo na ponta. MeshBasicMaterial
// transparente com cor por vértice (o Rust desenha igual, mistura alfa comum e cor ≤ 1): quase branca perto do sol (o halo
// do céu V5 em volta do disco já passa da cor do sol, então só o branco clareia) e na cor do céu na ponta (some sem borda).
// Gira por t (função pura do tempo). 1 desenho, 36 triângulos.
export const GIRO_RAIOS = 0.035; // rad/s
function criarRaios() {
  const rnd = semente(57); const n = 18;
  const pos = []; const ponta = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.3 * (rnd() - 0.5)) / n) * Math.PI * 2;
    const L = (i % 2 ? 70 : 105) + rnd() * 30; const w0 = 0.035 + rnd() * 0.02; const w1 = w0 * (1.6 + rnd() * 0.6);
    const p = (r, da) => [Math.cos(a + da) * r, Math.sin(a + da) * r, 0];
    const [A, B, C, D] = [p(18, -w0), p(18, w0), p(L, w1), p(L, -w1)];
    pos.push(...A, ...D, ...C, ...A, ...C, ...B); // anti-horário visto de +z (lookAt aponta +z para a câmera)
    ponta.push(0, 1, 1, 0, 1, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false, fog: false }));
  m.name = 'raios_sol';
  m.visible = false;
  m.frustumCulled = false;
  m.userData = { ponta: Float32Array.from(ponta), semAO: true };
  return m;
}
// base = branco com um pouco da cor do sol; ponta = céu V5 (mesma conta do FRAG_CEU_V5) na altura do sol, ~8° fora do disco
function pintarRaios(raios, u, horario, v7 = false) {
  const alt = horario === 'dia' ? 260 : 120; const h = alt / Math.hypot(500, alt); const k = Math.sqrt(h);
  const ceu = new THREE.Color().copy(u.horizonte.value).multiplyScalar((1 - k) ** 2)
    .add(new THREE.Color().copy(u.meio?.value || u.horizonte.value).multiplyScalar(2 * k * (1 - k))).add(new THREE.Color().copy(u.topo.value).multiplyScalar(k * k));
  const s = Math.cos(THREE.MathUtils.degToRad(8)); const halo = (u.brilhoSol ? HALO[horario] || 0 : 0) * (0.35 * s ** 6 + 0.6 * s ** 48);
  if (u.solCor) ceu.add(new THREE.Color().copy(u.solCor.value).multiplyScalar(halo));
  ceu.setRGB(Math.min(1, ceu.r), Math.min(1, ceu.g), Math.min(1, ceu.b));
  const base = new THREE.Color(1, 1, 1).lerp(u.solCor ? u.solCor.value : ceu, 0.2);
  // V7: na tarde o halo já é quase branco e os raios sumiam nele. Raio mais quente e saturado que o halo na base, e a ponta
  // um pouco mais clara que o céu (some sem borda, mas o leque continua legível); a opacidade sobe (ver aplicar).
  if (v7 && horario === 'tarde') { base.setRGB(1, 0.86, 0.55); ceu.lerp(new THREE.Color(1, 0.93, 0.78), 0.35); }
  const { ponta } = raios.userData; const arr = raios.geometry.attributes.color.array;
  for (let i = 0; i < ponta.length; i++) {
    const f = ponta[i];
    arr[i * 3] = base.r + (ceu.r - base.r) * f; arr[i * 3 + 1] = base.g + (ceu.g - base.g) * f; arr[i * 3 + 2] = base.b + (ceu.b - base.b) * f;
  }
  raios.geometry.attributes.color.needsUpdate = true;
}

// V6.1: a cópia do material (com plano de corte) recebe o que as animações do cenário mudam no original
function copiarAnimado(o, k) {
  if (o.color) k.color.copy(o.color);
  if (o.emissive) { k.emissive.copy(o.emissive); k.emissiveIntensity = o.emissiveIntensity; }
  k.opacity = o.opacity;
  k.visible = o.visible;
}

export function criarFundos(scene, { lotes = false, maxFundos = 0, texturaLeve = false } = {}) {
  const ctxBase = { animar: [] };
  // céu em degradê
  const domo = new THREE.Mesh(
    new THREE.SphereGeometry(600, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { topo: { value: new THREE.Color() }, horizonte: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 topo; uniform vec3 horizonte; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y, 0.0, 1.0); gl_FragColor = vec4(mix(horizonte, topo, pow(h, 0.5)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }),
  );
  domo.renderOrder = -10;
  domo.frustumCulled = false;
  scene.add(domo);
  const ceuV4 = domo.material;
  let ceuV5 = null;
  let brilhoHalo = 0;

  // sol, lua e estrelas
  const sol = new THREE.Mesh(new THREE.CircleGeometry(16, 24), new THREE.MeshBasicMaterial({ color: '#fff6cf', fog: false, transparent: true, opacity: 0.95 }));
  const lua = new THREE.Mesh(new THREE.CircleGeometry(11, 24), new THREE.MeshBasicMaterial({ color: '#f4f1e1', fog: false }));
  const estrelas = (() => {
    const rnd = semente(4);
    const N = 700;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = 0.15 + rnd() * 0.85; const a = rnd() * Math.PI * 2;
      pos.set([Math.sqrt(1 - u * u) * Math.cos(a) * 560, u * 560, Math.sqrt(1 - u * u) * Math.sin(a) * 560], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, fog: false }));
  })();
  for (const o of [sol, lua, estrelas]) { o.visible = false; o.frustumCulled = false; scene.add(o); }

  // chão com variação de cor
  const chaoMesh = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ color: CHAO.grama, roughness: 1, map: texturaChao(texturaLeve) }));
  chaoMesh.rotation.x = -Math.PI / 2;
  chaoMesh.position.y = -0.04;
  chaoMesh.receiveShadow = true;
  scene.add(chaoMesh);

  // tufos de grama e flores
  const decoracao = new THREE.Group();
  {
    const rnd = semente(5);
    const m = new THREE.Matrix4(); const quat = new THREE.Quaternion(); const euler = new THREE.Euler();
    const pos = new THREE.Vector3(); const esc = new THREE.Vector3(); const cor = new THREE.Color();
    const tufo = new THREE.ConeGeometry(0.09, 0.34, 4);
    tufo.translate(0, 0.17, 0);
    const N = 2600;
    const grama = new THREE.InstancedMesh(tufo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }), N);
    const verdes = ['#68a944', '#78b84e', '#5b9a3d', '#8ac95a'];
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2; const rr = 4 + Math.sqrt(rnd()) * 75;
      pos.set(Math.cos(a) * rr, -0.02, Math.sin(a) * rr);
      euler.set((rnd() - 0.5) * 0.4, rnd() * 6.28, (rnd() - 0.5) * 0.4);
      quat.setFromEuler(euler);
      const k = 0.7 + rnd() * 1.1;
      esc.set(k, k * (0.8 + rnd() * 0.6), k);
      m.compose(pos, quat, esc);
      grama.setMatrixAt(i, m);
      grama.setColorAt(i, cor.set(verdes[i % 4]));
    }
    decoracao.add(grama);
    const NF = 300;
    const flores = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, flatShading: true }), NF);
    const corFlor = ['#ffffff', '#ffd54a', '#f48fb1', '#ff8a65', '#b39ddb'];
    for (let i = 0; i < NF; i++) {
      const a = rnd() * Math.PI * 2; const rr = 5 + Math.sqrt(rnd()) * 70;
      pos.set(Math.cos(a) * rr, 0.3 + rnd() * 0.08, Math.sin(a) * rr);
      m.compose(pos, quat.identity(), esc.set(1, 1, 1));
      flores.setMatrixAt(i, m);
      flores.setColorAt(i, cor.set(corFlor[i % 5]));
    }
    decoracao.add(flores);
    decoracao.traverse((o) => { o.castShadow = false; o.receiveShadow = true; });
    scene.add(decoracao);
  }

  // nuvens fofas (andam devagar)
  const nuvens = new THREE.Group();
  nuvens.name = 'nuvens';
  {
    const rnd = semente(9);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.32, flatShading: true, fog: false });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + rnd() * 0.3; const r = 170 + rnd() * 110;
      const c = new THREE.Group();
      const partes = 5 + Math.floor(rnd() * 3);
      for (let k = 0; k < partes; k++) {
        const b = new THREE.Mesh(geo, mat);
        const raio = 7 + rnd() * 9;
        b.scale.set(raio, raio * (0.6 + rnd() * 0.25), raio * 0.8);
        b.position.set((k - partes / 2) * 9 + rnd() * 4, rnd() * 5, rnd() * 6 - 3);
        c.add(b);
      }
      c.position.set(Math.cos(a) * r, 48 + rnd() * 40, Math.sin(a) * r);
      c.rotation.y = -a + Math.PI / 2;
      nuvens.add(c);
    }
    // V5: formatos novos na camada baixa (alongada, pequena) + camada alta achatada. Outra geometria (mesma forma) para
    // virar outra malha instanciada que liga/desliga com a versão; V1–V4 continuam com as 18 de sempre.
    const geoV5 = new THREE.IcosahedronGeometry(1, 1);
    const v5 = new THREE.Group();
    const rnd5 = semente(10);
    const nuvem = (a, r, y, partes, escala) => {
      const c = new THREE.Group();
      for (let k = 0; k < partes; k++) {
        const b = new THREE.Mesh(geoV5, mat);
        const [sx, sy, sz, passo] = escala();
        b.scale.set(sx, sy, sz);
        b.position.set((k - partes / 2) * passo + rnd5() * 4, rnd5() * 2, rnd5() * 6 - 3);
        c.add(b);
      }
      c.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      c.rotation.y = -a + Math.PI / 2;
      v5.add(c);
    };
    for (let i = 0; i < 6; i++) {
      const alongada = i % 2 === 0;
      const raio = () => (alongada ? 6 + rnd5() * 4 : 4 + rnd5() * 3);
      nuvem(((i + 0.5) / 6) * Math.PI * 2 + rnd5() * 0.3, 180 + rnd5() * 100, 55 + rnd5() * 30, alongada ? 6 : 2 + Math.floor(rnd5() * 2),
        () => { const k = raio(); return alongada ? [k * 1.3, k * 0.45, k * 0.8, k * 1.6] : [k, k * 0.7, k * 0.8, k * 1.2]; });
    }
    // camada alta: mais longe (aparece mais perto do horizonte, como no céu de verdade) e achatada (escala y 0,25)
    const nAlta = texturaLeve ? 6 : 12;
    for (let i = 0; i < nAlta; i++) {
      nuvem((i / nAlta) * Math.PI * 2 + rnd5() * 0.4, 300 + rnd5() * 120, 95 + rnd5() * 30, 3 + Math.floor(rnd5() * 3),
        () => { const k = 14 + rnd5() * 10; return [k * 1.6, k * 0.25, k, k * 1.4]; });
    }
    nuvens.add(v5);
    nuvens.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
    if (lotes) instanciar(nuvens); // 18 nuvens × 5–7 bolhas: 1 desenho em vez de ~110 (+1 da V5)
    nuvens.userData.mat = mat;
    nuvens.userData.v5 = nuvens.children.find((o) => o.isInstancedMesh && o.geometry === geoV5) || v5;
    nuvens.userData.giro = GIRO_NUVENS;
    scene.add(nuvens);
  }

  const horizonte = criarHorizonte();
  scene.add(horizonte.grupo);

  // V6.1 chão em corte: por corte (montado na primeira vez) um chão que para no plano (mesmo material do chão), a face
  // com as camadas e os tufos/flores só do lado que fica. O chão inteiro e a decoração inteira se escondem enquanto isso.
  const cortes = new Map();
  let corteAtual = null;
  const decoracaoInteira = [...decoracao.children];
  function corteDe(c) {
    const k = chaveCorte(c);
    if (!cortes.has(k)) {
      const chao = new THREE.Mesh(geometriaChaoCortado(c), chaoMesh.material);
      chao.name = 'chao:corte';
      chao.rotation.x = -Math.PI / 2;
      chao.position.y = chaoMesh.position.y;
      chao.receiveShadow = true;
      const face = montarCorte(c, { leve: texturaLeve });
      const M = new THREE.Matrix4(); const C = new THREE.Color(); const P = new THREE.Vector3(); const B = new THREE.Box3(); const folga = new THREE.Vector3(0.4, 0.4, 0.4);
      const tufos = decoracaoInteira.map((m) => {
        const fica = [];
        for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); if (ladoCaixa(c, B.setFromCenterAndSize(P.setFromMatrixPosition(M), folga)) === 'fica') fica.push(i); }
        const n = new THREE.InstancedMesh(m.geometry, m.material, fica.length);
        fica.forEach((i, j) => { m.getMatrixAt(i, M); n.setMatrixAt(j, M); if (m.instanceColor) { m.getColorAt(i, C); n.setColorAt(j, C); } });
        n.name = `${m.name || 'decoracao'}:corte`;
        n.castShadow = m.castShadow;
        n.receiveShadow = m.receiveShadow;
        return n;
      });
      for (const o of [chao, face]) { o.visible = false; scene.add(o); }
      for (const o of tufos) { o.visible = false; decoracao.add(o); }
      cortes.set(k, { c, chao, face, tufos });
    }
    return cortes.get(k);
  }

  // V6.2 fundo povoado (um grupo por tipo, montado na primeira vez) e V6.3 raios de sol
  const povoados = {};
  let povoadoAtual = null;
  const raios = criarRaios();
  scene.add(raios);
  let raiosLigados = false;
  let raiosV7 = false;

  // precipitação (chuva = riscos; neve = flocos) — segue a câmera
  const precip = (() => {
    const N = 900;
    const rnd = semente(21);
    const base = Array.from({ length: N }, () => ({ x: (rnd() - 0.5) * 36, z: rnd() * 34 - 2, y0: rnd() * 26, v: 16 + rnd() * 8, f: rnd() * 6 }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    const linhas = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#e3edf7', transparent: true, opacity: 0.5, fog: false }));
    linhas.frustumCulled = false;
    linhas.visible = false;
    scene.add(linhas);
    const gNeve = new THREE.BufferGeometry();
    gNeve.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const flocos = new THREE.Points(gNeve, new THREE.PointsMaterial({ color: '#ffffff', size: 0.16, transparent: true, opacity: 0.9, fog: false }));
    flocos.frustumCulled = false;
    flocos.visible = false;
    scene.add(flocos);
    return { linhas, flocos, base, N };
  })();

  const grupos = {};
  let usoFundo = 0;
  let atual = null;
  let ctxAtual = null;
  let climaAtual = 'limpo';

  // V6: v6 liga os bosques da vegetação (ctx.v6); com corte, o cenário é montado à parte, parado na origem e podado no plano
  function grupo(nome, noite, v3, vegetacao = 1, v4 = false, variacao = 0, v6 = false, corte = null, v7 = false) {
    const m4 = v4 && MUNDOS_V4[nome];
    const usaMundo = m4 || (v3 && MUNDOS[nome]);
    const chave = (m4 ? `${nome}@4#${variacao}` : usaMundo ? `${nome}@3` : nome === 'cidade' && noite ? 'cidade_noite' : nome)
      + `${v6 ? '@6' : ''}${v7 && INTERNOS.has(nome) ? '@7' : ''}${corte ? `|corte${corte.buraco ? `buraco${corte.x0},${corte.z0},${corte.x1},${corte.z1}` : `${corte.eixo}${corte.em}`}` : ''}`;
    if (!grupos[chave]) {
      const g = new THREE.Group();
      g.name = `fundo:${chave}`;
      const ctx = { animar: [], noite, vegetacao, fixo: !!usaMundo, lotes, variacao, v4, v6, v7 };
      OPCOES_MUNDO.lotes = lotes;
      if (m4) MUNDOS_V4[nome](g, ctx);
      else if (usaMundo) MUNDOS[nome](g, ctx);
      else (CONSTRUTORES[nome] || CONSTRUTORES.campo)(g, ctx);
      ctx.seguem = [];
      g.traverse((o) => { if (o.userData.segueCamera) ctx.seguem.push({ o, base: o.position.clone() }); });
      if (corte) { ctx.corte = corte; ctx.copias = podarCorte(g, corte); if (ctx.rotas) ctx.rotas = filtrarRotas(ctx.rotas, corte); }
      g.traverse((o) => { if (!o.userData.mantemSombra && !(o.parent && o.parent.userData.mantemSombra) && !ctx.interno && !ctx.fixo) { o.castShadow = false; o.receiveShadow = false; } });
      g.userData.ctx = ctx;
      g.visible = false;
      scene.add(g);
      grupos[chave] = g;
    }
    return grupos[chave];
  }

  return {
    domo, chaoMesh, nuvens, decoracao,
    // caminhos do cenário atual (para a vida: pessoas, carros, animais)
    rotasAtuais() { return ctxAtual?.rotas || null; },
    dimAtual() { return ctxAtual?.dim || null; },
    pegadasAtuais() { return ctxAtual?.pegadas || null; },
    // 0 = dia, 1 = noite: acende janelas, postes, semáforos
    noite(k) { ctxAtual?.noiteFator?.(k); estrelas.visible = estrelas.visible || k > 0.5; },
    misturarCeu(a, b, k) {
      const A = CEUS[a] || CEUS.dia; const B = CEUS[b] || CEUS.dia;
      const u = domo.material.uniforms;
      u.topo.value.set(A[0]).lerp(new THREE.Color(B[0]), k);
      u.horizonte.value.set(A[1]).lerp(new THREE.Color(B[1]), k);
      if (domo.material === ceuV5) {
        meioCeu(u);
        brilhoHalo = (HALO[a] || 0) * (1 - k) + (HALO[b] || 0) * k;
        const matN = nuvens.userData.mat;
        matN.color.set(tomNuvem(a, climaAtual)).lerp(new THREE.Color(tomNuvem(b, climaAtual)), k);
        matN.emissive.copy(matN.color);
        pintarHorizonte(horizonte, u.horizonte.value);
        if (povoadoAtual) pintarPovoado(povoadoAtual, u.horizonte.value);
        if (raiosLigados) pintarRaios(raios, u, k < 0.5 ? a : b, raiosV7);
      }
      return u.horizonte.value;
    },
    horizonte: horizonte.grupo,
    estrelas, lua, sol,
    // aplica o ambiente da cena; devolve { fundo, chao, clima, horario, interno }
    aplicar(env, a) {
      let { fundo, chao, clima, horario } = a;
      if (fundo === 'praia' && !a.v3) fundo = 'litoral';
      if (fundo === 'parque' && !a.v3) fundo = 'campo';
      if (fundo === 'obra' && !a.v3) fundo = 'campo';
      if (fundo === 'cidade_real' && !a.v7) fundo = 'cidade';
      if (fundo === 'favela' && !a.v7) fundo = 'comunidade';
      if (fundo === 'colinas' || (!CONSTRUTORES[fundo] && !(a.v3 && MUNDOS[fundo]) && !(a.v4 && MUNDOS_V4[fundo]))) fundo = 'campo';
      const interno = INTERNOS.has(fundo);
      const noite = horario === 'noite';
      // V6.1: corte ou buraco (o buraco ganha), só em exterior com chão
      const querCorte = !!a.v6 && !!(a.corte || a.buraco) && !interno && fundo !== 'espaco';
      const normCorte = (...x) => (a.buraco ? normalizarBuraco(a.buraco, ...x) : normalizarCorte(a.corte, ...x));
      const g = grupo(fundo, noite, !!a.v3, a.vegetacao ?? 1, !!a.v4, a.variacao || 0, !!a.v6, querCorte ? normCorte() : null, !!a.v7);
      if (!CHAO[chao]) chao = g.userData.ctx.chao || CHAO_PADRAO[fundo] || 'grama';
      for (const x of Object.values(grupos)) x.visible = x === g;
      // V4: guarda só os últimos cenários usados (os outros são remontados iguais se voltarem)
      g.userData.usado = ++usoFundo;
      if (maxFundos > 0) {
        const lista = Object.entries(grupos).sort((a, b) => b[1].userData.usado - a[1].userData.usado);
        for (const [k, x] of lista.slice(maxFundos)) { descartar(x); delete grupos[k]; }
      }
      atual = g;
      ctxAtual = g.userData.ctx;
      const espaco = fundo === 'espaco' || fundo === 'lua';
      const ceu = espaco ? ['#05060f', '#141a33'] : CEUS[clima === 'chuva' || clima === 'tempestade' || clima === 'neblina' ? clima : horario] || CEUS.dia;
      domo.material = a.v5 ? (ceuV5 ||= new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: ceuV4.vertexShader, fragmentShader: FRAG_CEU_V5,
        uniforms: { topo: { value: new THREE.Color() }, horizonte: { value: new THREE.Color() }, meio: { value: new THREE.Color() }, solDir: { value: new THREE.Vector3(0, 1, 0) }, solCor: { value: sol.material.color }, brilhoSol: { value: 0 } },
      })) : ceuV4;
      domo.material.uniforms.topo.value.set(ceu[0]);
      domo.material.uniforms.horizonte.value.set(ceu[1]);
      domo.visible = !interno;
      const fundoAgua = fundo === 'fundo_do_mar' || fundo === 'fundo_rio';
      if (fundoAgua) { domo.material.uniforms.topo.value.set(fundo === 'fundo_rio' ? '#6f9e5a' : '#1f8fc9'); domo.material.uniforms.horizonte.value.set(fundo === 'fundo_rio' ? '#3e6b3a' : '#0d5f8c'); }
      if (a.v5) meioCeu(domo.material.uniforms);
      brilhoHalo = HALO[horario] || 0;
      climaAtual = clima;
      chaoMesh.material.color.set(interno ? '#d6cdbf' : CHAO[chao]);
      chaoMesh.visible = fundo !== 'espaco';
      // V6.1 chão em corte (a camada de cima, sem "camadas", é o próprio chão do cenário)
      corteAtual = querCorte ? corteDe(normCorte(chao, CHAO[chao])) : null;
      for (const x of cortes.values()) { const ligado = x === corteAtual; x.chao.visible = ligado; x.face.visible = ligado; for (const m of x.tufos) m.visible = ligado; }
      if (corteAtual) chaoMesh.visible = false;
      for (const m of decoracaoInteira) m.visible = !corteAtual;
      nuvens.visible = !interno && !espaco && !fundoAgua && a.nuvens !== false;
      nuvens.userData.v5.visible = !!a.v5;
      const matN = nuvens.userData.mat;
      if (a.v5) { matN.color.set(tomNuvem(horario, clima)); matN.emissive.copy(matN.color); }
      else { matN.color.set(clima === 'tempestade' || clima === 'chuva' ? '#9aa4b2' : '#ffffff'); matN.emissive.set('#ffffff'); }
      matN.emissiveIntensity = noite ? 0.04 : 0.32;
      estrelas.visible = (noite || espaco) && !interno;
      lua.visible = noite && !interno && !espaco;
      sol.visible = (a.sol === true || horario === 'amanhecer' || (a.v5 && horario === 'tarde')) && horario !== 'noite' && clima === 'limpo' && !interno && !espaco && !fundoAgua;
      sol.material.color.set(horario === 'dia' ? '#fff6cf' : '#ffc48a');
      // horizonte distante: V5, exterior, sem relevo próprio; perfil econômico (texturaLeve) só o anel distante
      horizonte.grupo.visible = !!a.v5 && a.horizonte !== false && !interno && !espaco && !fundoAgua && !SEM_HORIZONTE.has(fundo);
      // V7.2: cidade de verdade (ctx.soMontanhas): as ruas vão até a névoa, então o anel fica só com as montanhas
      const soMontanhas = !!g.userData.ctx.soMontanhas;
      horizonte.colinas.visible = !texturaLeve && !URBANOS.has(fundo) && !soMontanhas;
      horizonte.predios.visible = !texturaLeve && URBANOS.has(fundo) && !soMontanhas;
      horizonte.montanhas.scale.y = soMontanhas ? 2.2 : 1; // a cidade tapa o pé da serra: montanhas mais altas atrás dela
      { const mu = horizonte.montanhas.userData; mu.nevoa0 ||= mu.nevoa; mu.nevoa = soMontanhas ? (mu.nevoaCidade ||= mu.nevoa0.map((k) => k * 0.6)) : mu.nevoa0; } // e menos apagadas pela névoa
      horizonte.colinas.userData.tinta.set(TINTA_COLINA[chao] || '#5f9a6a');
      pintarHorizonte(horizonte, domo.material.uniforms.horizonte.value);
      // V6.2 fundo povoado: exterior, tipo pelo cenário; "povoado": false | 0..1 (padrão 1); perfil econômico, metade
      const tipoP = a.v6 && a.povoado !== false && !soMontanhas && !interno && !espaco && !fundoAgua ? tipoPovoado(fundo) : null;
      const densP = tipoP ? THREE.MathUtils.clamp(typeof a.povoado === 'number' ? a.povoado : 1, 0, 1) * (texturaLeve ? 0.5 : 1) : 0;
      if (densP > 0 && !povoados[tipoP]) scene.add((povoados[tipoP] = criarPovoado(tipoP)));
      povoadoAtual = densP > 0 ? povoados[tipoP] : null;
      for (const p of Object.values(povoados)) p.visible = p === povoadoAtual;
      if (povoadoAtual) { densidadePovoado(povoadoAtual, densP); pintarPovoado(povoadoAtual, domo.material.uniforms.horizonte.value); }
      // V6.3 raios de sol: V6, de dia ou à tarde; "raios": false desliga. atualizar só mostra com o disco do sol no céu
      raiosLigados = !!a.v6 && a.raios !== false && (horario === 'dia' || horario === 'tarde');
      raiosV7 = !!a.v7;
      raios.visible = false;
      raios.material.opacity = raiosV7 && horario === 'tarde' ? 0.62 : 0.45; // V7: mais fortes na tarde
      if (raiosLigados) pintarRaios(raios, domo.material.uniforms, horario, raiosV7);
      precip.linhas.visible = clima === 'chuva' || clima === 'tempestade';
      precip.flocos.visible = clima === 'neve';
      return { fundo, chao, clima, horario, interno, espaco, fundoAgua, ceu, semChao: fundo === 'espaco', corte: corteAtual?.c || null, v3: (!!a.v3 && !!MUNDOS[fundo]) || (!!a.v4 && !!MUNDOS_V4[fundo]), fixo: !!g.userData.ctx.fixo };
    },
    // segue a câmera e anima (t = tempo do vídeo)
    atualizar(t, camPos, camLook, a) {
      // o anel de nuvens gira em volta do ponto que a câmera olha: sem módulo, nunca salta
      nuvens.position.set(camLook.x, 0, camLook.z);
      nuvens.rotation.y = t * GIRO_NUVENS;
      domo.position.copy(camPos);
      horizonte.grupo.position.set(camPos.x, 0, camPos.z);
      if (atual && !a.interno && !ctxAtual?.fixo && !ctxAtual?.corte) atual.position.set(camLook.x * 0.9, 0, camLook.z * 0.9);
      else if (atual) atual.position.set(0, 0, 0);
      for (const s of ctxAtual?.seguem || []) s.o.position.copy(s.base).add(camPos);
      for (const f of ctxAtual?.animar || []) f(t);
      for (const [o, k] of ctxAtual?.copias || []) copiarAnimado(o, k); // V6.1: cópias com plano de corte seguem o original
      if (povoadoAtual) povoadoAtual.position.set(camPos.x, 0, camPos.z);
      // casa de bonecas: some a parede entre a câmera e o centro do cômodo (e o que está preso nela)
      for (const o of ctxAtual?.doTeto || []) o.visible = camPos.y < ctxAtual.alturaTeto - 0.05;
      for (const w of ctxAtual?.paredes || []) {
        const fora = w.normal.x * (camPos.x - w.ponto.x) + w.normal.z * (camPos.z - w.ponto.z) > 0.15;
        w.grupo.visible = !fora;
        for (const it of w.itens) it.visible = !fora;
      }
      // sol/lua no céu, atrás da câmera à esquerda (sempre visíveis quando a câmera olha "para frente")
      const dir = new THREE.Vector3().subVectors(camLook, camPos).setY(0).normalize();
      const lado = new THREE.Vector3(dir.z, 0, -dir.x);
      for (const [astro, alt] of [[sol, a.horario === 'dia' ? 260 : 120], [lua, 200]]) {
        if (!astro.visible) continue;
        astro.position.copy(camPos).addScaledVector(dir, 480).addScaledVector(lado, 140).setY(camPos.y + alt);
        astro.lookAt(camPos);
      }
      raios.visible = raiosLigados && sol.visible;
      if (raios.visible) { raios.position.copy(sol.position); raios.lookAt(camPos); raios.rotateZ(t * GIRO_RAIOS); }
      // halo do céu V5 na direção do próprio disco do sol (mesma posição de cima): halo e disco nunca se separam
      if (domo.material === ceuV5) {
        if (sol.visible) ceuV5.uniforms.solDir.value.subVectors(sol.position, camPos).normalize();
        ceuV5.uniforms.brilhoSol.value = sol.visible ? brilhoHalo : 0;
      }
      estrelas.position.copy(camPos);
      if (precip.linhas.visible || precip.flocos.visible) {
        const fr = dir;
        const dl = lado;
        const neve = precip.flocos.visible;
        const arr = (neve ? precip.flocos : precip.linhas).geometry.attributes.position.array;
        precip.base.forEach((b, i) => {
          if (neve) {
            const y = 24 - ((b.y0 + t * b.v * 0.12) % 24);
            const x = camPos.x + dl.x * (b.x + Math.sin(t + b.f) * 0.6) + fr.x * b.z;
            const z = camPos.z + dl.z * (b.x + Math.sin(t + b.f) * 0.6) + fr.z * b.z;
            arr.set([x, y, z], i * 3);
          } else {
            const y = 24 - ((b.y0 + t * b.v) % 24);
            const x = camPos.x + dl.x * b.x + fr.x * b.z;
            const z = camPos.z + dl.z * b.x + fr.z * b.z;
            arr.set([x, y, z, x - 0.08, y - 0.95, z - 0.02], i * 6);
          }
        });
        (neve ? precip.flocos : precip.linhas).geometry.attributes.position.needsUpdate = true;
      }
    },
  };
}
