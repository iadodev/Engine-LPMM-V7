import { quantidade74 } from './orcamento74.js';
// Vida ambiente (V3): pessoas, veículos e animais de fundo, distribuídos sozinhos pelos caminhos do cenário.
//
// Regras:
//  - Tudo é função pura do tempo (o vídeo pode ser renderizado em qualquer ordem e em paralelo).
//  - Nada passa entre a câmera e quem está explicando: caminhos que cruzam essa faixa ou a área da ação são descartados.
//  - Nível de detalhe (LOD): quem passa perto da câmera vira personagem completo (até um limite);
//    o resto é um figurante leve, desenhado em lote (5 desenhos para a multidão inteira).
//  - Carros seguem as faixas, mantêm distância do carro da frente e param no semáforo vermelho.
//
// Configuração (storyboard ou cena): "vida": { populacao: 0..1, vegetacao: 0..1, detalhe: "baixo|medio|alto", animacao: 0..2, distancia: 0.5..2 }

import * as THREE from 'three';
import { makeScenery, updateScenery, makeCharacter, animate, pessoaAleatoria, gerarPessoa, CLIPS } from '../assets/index.js';
import { semente } from './util.js';
import { fundirPersonagem, fundirAnimado } from './lotes.js';
import { ligarLodAnimal } from '../assets/scenery/v72_animais.js';
import { obstaculosEstaticos, distPegada } from './caminhos.js';

export const VIDA_PADRAO = { populacao: 0.6, vegetacao: 0.7, detalhe: 'medio', animacao: 1, distancia: 1 };
const TAU = Math.PI * 2;
const LIMITE_DETALHADOS = { baixo: 0, medio: 6, alto: 10 };

// ---------- geometria de caminhos ----------
function polilinha(pts, fechada = false) {
  const p = fechada ? [...pts, pts[0]] : pts;
  const acc = [0];
  for (let i = 1; i < p.length; i++) acc.push(acc[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return { p, acc, L: acc[acc.length - 1], fechada };
}
function pontoEm(pl, s) {
  const { p, acc, L } = pl;
  s = ((s % L) + L) % L;
  let i = 1;
  while (i < acc.length - 1 && acc[i] < s) i++;
  const k = (s - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]);
  const dx = p[i][0] - p[i - 1][0]; const dz = p[i][1] - p[i - 1][1];
  return { x: p[i - 1][0] + dx * k, z: p[i - 1][1] + dz * k, yaw: Math.atan2(dx, dz) };
}
export function polilinhaVida(pts, fechada = false) { return polilinha(pts, fechada); }
export function pontoLivreVida(x, z, zonas = [], corredores = [], folga = 0, corredor = 1.3) {
  return !zonas.some((zz) => (x - zz.x) ** 2 + (z - zz.z) ** 2 < (zz.r + folga) ** 2)
    && !corredores.some(([ax, az, bx, bz]) => distSeg(x, z, ax, az, bx, bz) < corredor + folga);
}
// LOD em 3 níveis: completo (perto ou posto de detalhe, até o limite) · leve (figurante instanciado) · fora (>140 m)
export function nivelLOD(dist, { detalhe = false, usados = 0, limite = 6 } = {}) {
  if (dist > 140) return 'fora';
  return (dist < 16 || detalhe) && usados < limite + (detalhe ? 6 : 0) ? 'completo' : 'leve';
}
// Rotina assada casa → ponto → trabalho → casa (função pura do tempo; mesmo desloc = mesma rotina)
export function agendaRotina(pl, desloc = 0, vel = 1.1) {
  const casa = pl.L * 0.02; const ponto = pl.L * 0.5; const trabalho = pl.L * 0.98;
  const seg = []; let t = 0;
  const espera = (s, dur, clip = 'idle') => { seg.push({ t0: t, t1: t + dur, de: s, ate: s, clip }); t += dur; };
  const anda = (de, ate) => { const dur = Math.abs(ate - de) / vel; seg.push({ t0: t, t1: t + dur, de, ate, clip: 'walk' }); t += dur; };
  espera(casa, 4); anda(casa, ponto); espera(ponto, 6, 'browse'); anda(ponto, trabalho); espera(trabalho, 8, 'talk'); anda(trabalho, casa);
  return { seg, ciclo: t, desloc };
}
export function posicaoRotina(pl, agenda, t) {
  const tt = (((t + agenda.desloc) % agenda.ciclo) + agenda.ciclo) % agenda.ciclo;
  const s = agenda.seg.find((x) => tt >= x.t0 && tt < x.t1) || agenda.seg[agenda.seg.length - 1];
  const k = s.t1 > s.t0 ? (tt - s.t0) / (s.t1 - s.t0) : 0;
  const dist = s.de + (s.ate - s.de) * k;
  const q = pontoEm(pl, dist);
  return { x: q.x, z: q.z, yaw: q.yaw + (s.ate < s.de ? Math.PI : 0), andando: s.clip === 'walk', clip: s.clip, s: Math.abs(dist) };
}
// Fila: cada um atrás do outro, avançando um passo de cada vez (e voltando ao fim do ciclo)
export function posicaoFila(base, yaw, indice, t, fase = 0) {
  const ciclo = 9; const f = (((t + fase) % ciclo) + ciclo) % ciclo;
  const avanco = Math.min(1, f / 7) * 0.65;
  const d = 1 + indice * 0.65 - avanco;
  return { x: base.x + Math.sin(yaw) * d, z: base.z + Math.cos(yaw) * d, yaw: yaw + Math.PI, andando: f < 7 && indice === 0, clip: indice % 3 === 2 ? 'phone' : 'idle', s: avanco };
}
// V6: desvio entre pedestres. Função pura das posições e velocidades de todos no MESMO t (sem estado entre quadros):
// cada par que vai se cruzar abre distância lateral (perpendicular ao movimento relativo) de forma suave antes do
// encontro; quem está parado não sai do lugar. Depois, poucas passadas garantem a distância mínima.
// pts: [{ x, z, vx, vz, movel }] → deslocamentos [[dx, dz], ...]
// V7: ponto "fixo" (personagem da cena) não sai do lugar e quem é da vida, parado ou andando, abre para ele;
// "raio" (V7) aumenta a distância mínima do par (mascote grande). Sem esses campos, igual à V6.
export function desviarPedestres(pts, { folga = 0.75, longe = 2.6, minimo = 0.46, passadas = 8, maximo = 0.9 } = {}) {
  const n = pts.length;
  const off = pts.map(() => [0, 0]);
  const m = pts.map((p) => (p.fixo ? 0 : p.movel ? 1 : 0));
  const pesos = (i, j) => (m[i] + m[j] ? [m[i], m[j]] : pts[i].fixo !== pts[j].fixo && (pts[i].fixo || pts[j].fixo) ? [pts[i].fixo ? 0 : 1, pts[j].fixo ? 0 : 1] : null);
  const minPar = (i, j) => (pts[i].raio === undefined && pts[j].raio === undefined ? minimo : Math.max(minimo, (pts[i].raio ?? minimo / 2) + (pts[j].raio ?? minimo / 2)));
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    for (let j = i + 1; j < n; j++) {
      const b = pts[j];
      const pw = pesos(i, j);
      if (!pw) continue;
      const dx = b.x - a.x; const dz = b.z - a.z;
      if (Math.abs(dx) > longe + folga || Math.abs(dz) > longe + folga) continue;
      const ux = b.vx - a.vx; const uz = b.vz - a.vz; const u = Math.hypot(ux, uz);
      let nx; let nz; let lat; let ao = 0;
      if (u < 0.05) { lat = Math.hypot(dx, dz); nx = lat > 1e-6 ? dx / lat : 1; nz = lat > 1e-6 ? dz / lat : 0; } else {
        ao = (dx * ux + dz * uz) / u;
        const px = dx - (ao * ux) / u; const pz = dz - (ao * uz) / u;
        lat = Math.hypot(px, pz);
        if (lat > 1e-4) { nx = px / lat; nz = pz / lat; } else { nx = -uz / u; nz = ux / u; } // de frente: cada um pela sua direita
      }
      const x = (Math.abs(ao) - 0.8) / (longe - 0.8);
      const k = x <= 0 ? 1 : x >= 1 ? 0 : 1 - x * x * (3 - 2 * x);
      const s = Math.max(0, folga + minPar(i, j) - minimo - lat) * k;
      if (!s) continue;
      const w = pw[0] + pw[1];
      off[i][0] -= (nx * s * pw[0]) / w; off[i][1] -= (nz * s * pw[0]) / w;
      off[j][0] += (nx * s * pw[1]) / w; off[j][1] += (nz * s * pw[1]) / w;
    }
  }
  for (const o of off) { const l = Math.hypot(o[0], o[1]); if (l > maximo) { o[0] *= maximo / l; o[1] *= maximo / l; } }
  // garantia: ninguém a menos de `minimo` (empurra pela linha entre os dois, na ordem fixa dos índices)
  for (let r = 0; r < passadas; r++) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pts[j].x + off[j][0] - pts[i].x - off[i][0]; const dz = pts[j].z + off[j][1] - pts[i].z - off[i][1];
        const mn = minPar(i, j);
        if (Math.abs(dx) >= mn || Math.abs(dz) >= mn) continue;
        const d = Math.hypot(dx, dz);
        if (d >= mn) continue;
        if (pts[i].fixo && pts[j].fixo) continue;
        const nx = d > 1e-6 ? dx / d : 1; const nz = d > 1e-6 ? dz / d : 0;
        // dois parados no mesmo lugar (esperando a faixa, fila encostada no vendedor): os dois se afastam
        const pw = pesos(i, j) || [1, 1];
        const mi = pw[0]; const mj = pw[1];
        const s = (mn - d) + 1e-3; const w = mi + mj;
        off[i][0] -= (nx * s * mi) / w; off[i][1] -= (nz * s * mi) / w;
        off[j][0] += (nx * s * mj) / w; off[j][1] += (nz * s * mj) / w;
      }
    }
  }
  return off;
}
// Reação da vida a eventos da cena (V5): confete → aplauso; explosão/tremor → susto/fuga curta
export function reacaoVida(efeitos = [], t) {
  for (const e of efeitos || []) {
    const de = e.de ?? e.em ?? 0;
    if (t < de || t > de + 2.6) continue;
    if (e.tipo === 'confete') return { clip: 'clap', de };
    if (e.tipo === 'explosao' || e.tipo === 'tremor') return { clip: t < de + 0.7 ? 'surprised' : 'scared', de, fugir: true };
  }
  return null;
}
function distSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax; const dz = bz - az;
  const k = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * k, pz - az - dz * k);
}

// ---------- estado do semáforo (carros); pedestres atravessam quando o dos carros está vermelho ----------
export function estadoSemaforo(t, sem = {}) {
  const ciclo = sem.ciclo ?? 16; const verde = sem.verde ?? 8.5; const amarelo = sem.amarelo ?? 1.5;
  const f = (((t + (sem.fase ?? 0)) % ciclo) + ciclo) % ciclo;
  return f < verde ? 'verde' : f < verde + amarelo ? 'amarelo' : 'vermelho';
}

// ---------- figurantes leves (instanciados) ----------
function comCor(geo, cor = '#ffffff') {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(cor);
  const arr = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
let GEO = null;
function geometriasFigurante() {
  if (GEO) return GEO;
  const perna = new THREE.BoxGeometry(0.15, 0.8, 0.17); perna.translate(0, -0.4, 0);
  const sapato = new THREE.BoxGeometry(0.17, 0.1, 0.27); sapato.translate(0, -0.8, 0.05);
  const braco = new THREE.BoxGeometry(0.11, 0.6, 0.13); braco.translate(0, -0.3, 0);
  const mao = new THREE.IcosahedronGeometry(0.065, 0); mao.translate(0, -0.63, 0);
  const tronco = new THREE.BoxGeometry(0.42, 0.62, 0.26); tronco.translate(0, 1.15, 0);
  const cabeca = new THREE.IcosahedronGeometry(0.15, 1); cabeca.scale(1, 1.08, 1); cabeca.translate(0, 1.62, 0);
  const cabelo = new THREE.SphereGeometry(0.158, 10, 6, 0, TAU, 0, Math.PI * 0.55); cabelo.translate(0, 1.64, -0.01);
  GEO = {
    perna: juntarSimples([comCor(perna), comCor(sapato, '#3a3a3a')]),
    braco: juntarSimples([comCor(braco), comCor(mao, '#f0c8a0')]),
    tronco: comCor(tronco), cabeca: comCor(cabeca), cabelo: comCor(cabelo),
  };
  return GEO;
}
function juntarSimples(lista) {
  // junta geometrias não indexadas com position/normal/color
  const total = lista.reduce((s, g) => s + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const nome of ['position', 'normal', 'color']) {
    const arr = new Float32Array(total * 3);
    let o = 0;
    for (const g of lista) { arr.set(g.attributes[nome].array, o); o += g.attributes[nome].array.length; }
    out.setAttribute(nome, new THREE.BufferAttribute(arr, 3));
  }
  return out;
}

class Figurantes {
  constructor(grp, n) {
    const G = geometriasFigurante();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
    this.n = n;
    this.im = {
      tronco: new THREE.InstancedMesh(G.tronco, mat, n), cabeca: new THREE.InstancedMesh(G.cabeca, mat, n), cabelo: new THREE.InstancedMesh(G.cabelo, mat, n),
      perna: new THREE.InstancedMesh(G.perna, mat, n * 2), braco: new THREE.InstancedMesh(G.braco, mat, n * 2),
    };
    for (const im of Object.values(this.im)) { im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.userData.semContorno = true; grp.add(im); }
    this.M = new THREE.Matrix4(); this.P = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.V = new THREE.Vector3(); this.S = new THREE.Vector3(); this.E = new THREE.Euler(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }
  cores(i, c) {
    const C = new THREE.Color();
    this.im.tronco.setColorAt(i, C.set(c.camisa)); this.im.cabeca.setColorAt(i, C.set(c.pele)); this.im.cabelo.setColorAt(i, C.set(c.cabelo));
    this.im.perna.setColorAt(i * 2, C.set(c.calca)); this.im.perna.setColorAt(i * 2 + 1, C.set(c.calca));
    this.im.braco.setColorAt(i * 2, C.set(c.braco)); this.im.braco.setColorAt(i * 2 + 1, C.set(c.braco));
  }
  // pose: { pE, pD, bE, bD (rad, frente negativa), bob, inclina, sentado (0..1) }
  pos(i, x, y, z, yaw, k, pose, visivel = true) {
    const { M, P, Q, V, S, E } = this;
    if (!visivel) { for (const nome of ['tronco', 'cabeca', 'cabelo']) this.im[nome].setMatrixAt(i, this.zero); for (const j of [0, 1]) { this.im.perna.setMatrixAt(i * 2 + j, this.zero); this.im.braco.setMatrixAt(i * 2 + j, this.zero); } return; }
    const sent = pose.sentado || 0;
    M.compose(V.set(x, y + (pose.bob || 0) - sent * 0.42 * k, z), Q.setFromEuler(E.set(0, yaw, 0)), S.set(k, k, k));
    const corpo = P.copy(M).multiply(new THREE.Matrix4().makeRotationX(pose.inclina || 0));
    this.im.tronco.setMatrixAt(i, corpo); this.im.cabeca.setMatrixAt(i, corpo); this.im.cabelo.setMatrixAt(i, corpo);
    const membro = (im, idx, px, py, ang, lado = 0) => {
      const L = new THREE.Matrix4().makeTranslation(px, py, 0).multiply(new THREE.Matrix4().makeRotationFromEuler(E.set(ang, 0, lado)));
      im.setMatrixAt(idx, L.premultiply(M));
    };
    membro(this.im.perna, i * 2, -0.1, 0.86, (pose.pE || 0) - sent * 1.45);
    membro(this.im.perna, i * 2 + 1, 0.1, 0.86, (pose.pD || 0) - sent * 1.45);
    membro(this.im.braco, i * 2, -0.27, 1.43, pose.bE || 0, -0.06);
    membro(this.im.braco, i * 2 + 1, 0.27, 1.43, pose.bD || 0, 0.06);
  }
  fim() { for (const im of Object.values(this.im)) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; } }
}

// pose de caminhada por fase (rad)
function poseAndar(fase, amp = 1) {
  const s = Math.sin(fase);
  return { pE: 0.45 * s * amp, pD: -0.45 * s * amp, bE: -0.35 * s * amp, bD: 0.35 * s * amp, bob: Math.abs(Math.cos(fase)) * 0.035 * amp };
}

// ---------- veículos ----------
const VEICULOS = [
  ['carro_sedan', 6, 9, { color: ['#d9473a', '#3d6fb6', '#f2f2f2', '#2e7d32', '#f9a825', '#455a64'] }],
  ['carro_hatch', 6, 9, { color: ['#ef6c00', '#8e24aa', '#00897b', '#c62828', '#eceff1'] }],
  ['onibus', 1.4, 7, { color: ['#f2c94c', '#e53935', '#1e88e5'] }],
  ['caminhao_bau', 1, 7.5, {}],
  ['moto', 1.6, 10, { cor: ['#e53935', '#212121', '#1565c0'] }],
  ['carro_eletrico', 1.2, 8.5, {}],
  ['ambulancia', 0.25, 10, {}],
  ['trator', 0, 3.5, {}],
  ['empilhadeira', 0, 1.6, {}],
];
// V4: frota maior (só em storyboards versao 4; a V3 continua sorteando da lista acima)
const VEICULOS_V4 = [...VEICULOS,
  ['suv', 3, 9, { cor: ['#455a64', '#eceff1', '#c62828', '#212121'] }], ['picape', 1.6, 9, { cor: ['#c62828', '#b0bec5', '#2e7d32'] }],
  ['minivan', 1.4, 8.5, { cor: ['#90a4ae', '#1e88e5', '#fafafa'] }], ['van_entrega', 1, 8, {}], ['scooter', 1.2, 9.5, { cor: ['#00897b', '#e53935', '#fdd835'] }],
  ['onibus_escolar', 0.4, 7, {}], ['caminhao_lixo', 0.3, 6, {}], ['carro_policia', 0.25, 10, {}], ['esportivo', 0.3, 11, { cor: ['#e53935', '#fdd835'] }]];
const PASTAM = new Set(['vaca', 'cavalo', 'ovelha', 'cabra', 'boi', 'burro', 'zebra', 'lhama', 'camelo', 'veado', 'alce', 'girafa', 'elefante', 'rinoceronte', 'capivara']);
function sortear(rnd, lista) {
  const tot = lista.reduce((s, x) => s + x[1], 0);
  let r = rnd() * tot;
  for (const x of lista) { r -= x[1]; if (r <= 0) return x; }
  return lista[0];
}

// ---------- montagem por cena ----------
export function criarVida(cena, ctx, cfgIn) {
  const cfg = { ...VIDA_PADRAO, ...(cfgIn || {}) };
  let pronto = false;
  let atualizar = null;
  return (t) => {
    if (!pronto) {
      pronto = true;
      const rotas = ctx.layoutAtual?.();
      if (rotas) atualizar = montar(cena, ctx, cfg, rotas);
    }
    if (atualizar) atualizar(t);
  };
}

function montar(cena, ctx, cfg, R) {
  const grp = new THREE.Group();
  grp.name = 'vida';
  cena.grp.add(grp);
  const rnd = semente(1234 + Math.round((cena.def.inicio || 0) * 10));
  const dens = Math.max(0, Math.min(1.5, cfg.populacao));
  const anim = cfg.animacao ?? 1;
  const ini = cena.def.inicio; const fim = cena.def.fim;

  // ----- zonas proibidas: a ação (entidades) e a faixa câmera → alvo -----
  const zonas = [];
  for (const e of Object.values(cena.ents)) {
    const r = Math.max(e.tamanho[0], e.tamanho[2]) / 2 + 1.4 * (cfg.distancia ?? 1);
    zonas.push({ x: e.pos0[0], z: e.pos0[2], r });
    for (const m of e.def.movimentos || []) if (Array.isArray(m.para)) zonas.push({ x: m.para[0], z: m.para.length === 3 ? m.para[2] : m.para[1], r });
  }
  const cams = [];
  for (const tt of [ini + 0.05, (ini + fim) / 2, fim - 0.05]) {
    try { const c = ctx.cameraEm(cena, tt); cams.push(c); } catch { /* câmera sem alvo */ }
  }
  const corredores = cams.map((c) => [c.pos.x, c.pos.z, c.look.x, c.look.z]);
  // corredor: faixa entre a câmera e o alvo. Quem anda precisa ficar fora (1,3 m); quem fica sentado só não pode estar bem na frente (0,45 m)
  const v5 = ctx.versao >= 5;
  // V7 (engine/caminhos.js, colisão 7.2): ninguém da vida fica ou passa dentro de objeto da cena ou do detalhamento
  const obstV7 = ctx.versao >= 7 ? obstaculosEstaticos(cena).filter((o) => o.tipo !== 'cenario') : [];
  const foraV7 = (x, z, r) => !obstV7.some((o) => distPegada(o, x, z) < r);
  const livre = (x, z, folga = 0, corredor = 1.3) => pontoLivreVida(x, z, zonas, corredores, folga, corredor) && (!obstV7.length || foraV7(x, z, 0.3 + folga));
  const distCam = (x, z) => Math.min(...cams.map((c) => Math.hypot(c.pos.x - x, c.pos.z - z)), 999);
  const caminhoLivre = (pl) => { for (let k = 0; k <= 40; k++) { const p = pontoEm(pl, (k / 40) * pl.L * (pl.fechada ? 1 : 0.999)); if (!livre(p.x, p.z)) return false; } return true; };

  const atualizadores = [];
  // ----- pessoas -----
  const pessoas = [];
  const novaPessoa = (papel) => pessoas.push(papel);
  // V4: gente montada por combinação, vestida de acordo com o lugar (praia, escritório, escola, obra…)
  const fundo = ctx.fundoDe?.(cena.def) || '';
  const contexto = { praia: 'praia', litoral: 'praia', escritorio: 'escritorio', recepcao: 'escritorio', sala_de_aula: 'escola', parque: 'esporte', polar: 'frio', montanhas: 'frio' }[fundo] || 'casual';
  const profissaoDoLugar = { obra: 'construtor', hospital: null, fazenda: 'agricultor' }[fundo];
  const cfgPessoa = (i, extra = {}) => {
    const s = Math.floor(rnd() * 100000) + i;
    if (!(ctx.versao >= 4)) return pessoaAleatoria(s, extra);
    const ctxPessoa = fundo === 'parque' && (s % 3) ? 'casual' : contexto;
    return gerarPessoa(s, { ...extra, contexto: ctxPessoa, profissao: extra.profissao || (profissaoDoLugar && s % 2 ? profissaoDoLugar : undefined) });
  };

  // calçadas: andando nos dois sentidos, cada um na sua "faixa" (sem atravessar o outro)
  const calcadas = (R.calcadas || []).map((c) => ({ ...c, pl: polilinha(c.pts) }));
  const nCalcada = Math.round((R.pedestres ?? 26) * dens);
  for (let i = 0; i < nCalcada && calcadas.length; i++) {
    const c = calcadas[i % calcadas.length];
    const sentido = i % 2 ? 1 : -1;
    const lateral = ((i % 6) / 5 - 0.5) * (c.larg ?? 2) * 0.8;
    const desloc = (pts) => pts.map(([x, z], k) => { const a = pts[Math.max(0, k - 1)]; const b = pts[Math.min(pts.length - 1, k + 1)]; const dx = b[0] - a[0]; const dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; return [x + (-dz / l) * lateral * sentido, z + (dx / l) * lateral * sentido]; });
    const pl = polilinha(desloc(c.pts));
    if (!caminhoLivre(pl)) continue;
    const idade = rnd() < 0.12 ? 'idoso' : rnd() < 0.12 ? 'crianca' : 'adulto';
    const v = (idade === 'idoso' ? 0.75 : idade === 'crianca' ? 1.15 : 1.05 + rnd() * 0.35) * anim;
    novaPessoa({ tipo: 'linha', pl, s0: rnd() * pl.L, v: v * sentido, idade, cfg: cfgPessoa(i, { idade }), clip: idade === 'idoso' ? 'walk_slow' : 'walk' });
  }
  // laços (parques): caminhantes, corredores, gente com cachorro
  const lacos = (R.lacos || []).map((c) => ({ ...c, pl: polilinha(c.pts, true) }));
  const nLaco = Math.round((R.caminhantes ?? 10) * dens);
  for (let i = 0; i < nLaco && lacos.length; i++) {
    const l = lacos[i % lacos.length];
    const lateral = ((i % 4) / 3 - 0.5) * 1.2;
    const pl = polilinha(l.pts.map(([x, z]) => { const cx = l.centro?.[0] ?? 0; const cz = l.centro?.[1] ?? 0; const d = Math.hypot(x - cx, z - cz) || 1; return [x + ((x - cx) / d) * lateral, z + ((z - cz) / d) * lateral]; }), true);
    if (!caminhoLivre(pl)) continue;
    const corre = rnd() < 0.25;
    const comCao = !corre && rnd() < 0.3;
    const sentido = rnd() < 0.5 ? 1 : -1;
    novaPessoa({ tipo: 'linha', pl, s0: rnd() * pl.L, v: (corre ? 2.6 : 1.0 + rnd() * 0.3) * sentido * anim, cfg: cfgPessoa(i + 50, { idade: corre ? 'adulto' : undefined }), clip: corre ? 'jog' : comCao ? 'walk_dog' : 'walk', cao: comCao });
  }
  // gente parada conversando (em pares) e sentada nos bancos
  for (const [k, b] of (R.bancos || []).entries()) {
    if (rnd() > 0.55 * dens + 0.15 || !livre(b.x, b.z, 0.3, 0.6)) continue;
    novaPessoa({ tipo: 'sentado', x: b.x, z: b.z, yaw: b.giro ?? 0, altura: b.altura ?? 0.45, cfg: cfgPessoa(k + 200), clip: rnd() < 0.5 ? 'sit_talk' : 'sit', fase: rnd() * 5 });
  }
  for (const [k, p] of (R.conversas || []).entries()) {
    if (rnd() > 0.7 * dens + 0.1) continue;
    for (const lado of [-1, 1]) {
      const x = p.x + lado * 0.55; const z = p.z;
      if (!livre(x, z, 0.3)) continue;
      novaPessoa({ tipo: 'parado', x, z, yaw: lado > 0 ? -Math.PI / 2 : Math.PI / 2, cfg: cfgPessoa(k * 2 + (lado > 0 ? 1 : 0) + 300), clip: lado > 0 ? 'talk' : 'nod', fase: rnd() * 4 });
    }
  }
  // travessia na faixa de pedestres (quando o sinal dos carros fecha)
  for (const [k, tr] of (R.travessias || []).entries()) {
    const n = Math.round(4 * dens);
    for (let i = 0; i < n; i++) {
      const lat = ((i % 4) / 3 - 0.5) * (tr.larg ?? 3) * 0.7;
      const ida = i % 2 === 0;
      const a = ida ? tr.a : tr.b; const b = ida ? tr.b : tr.a;
      const dx = b[0] - a[0]; const dz = b[1] - a[1]; const l = Math.hypot(dx, dz);
      const nx = -dz / l; const nz = dx / l;
      const A = [a[0] + nx * lat - (dx / l) * 1.2, a[1] + nz * lat - (dz / l) * 1.2]; const B = [b[0] + nx * lat + (dx / l) * 1.2, b[1] + nz * lat + (dz / l) * 1.2];
      const pl = polilinha([A, B]);
      if (!caminhoLivre(pl)) continue;
      novaPessoa({ tipo: 'travessia', pl, atraso: rnd() * 1.2, sem: R.semaforo, cfg: cfgPessoa(i + 400 + k * 10) });
    }
  }
  // interiores: assentos (trabalhando, estudando, comendo) e postos (de pé), corredores
  for (const [k, a] of (R.assentos || []).entries()) {
    if (rnd() > Math.min(1, dens + 0.35) || !livre(a.x, a.z, 0.1, 0.45)) continue;
    novaPessoa({ tipo: 'sentado', x: a.x, z: a.z, yaw: a.giro ?? 0, altura: a.altura ?? 0.45, cfg: a.perfil ? pessoaAleatoria(k + 600, { profissao: a.perfil, idade: a.idade }) : cfgPessoa(k + 600, { idade: a.idade }), clip: a.acao || 'sit_type', fase: rnd() * 5, detalhe: true });
  }
  for (const [k, a] of (R.postos || []).entries()) {
    if (!livre(a.x, a.z, 0.1)) continue;
    novaPessoa({ tipo: 'parado', x: a.x, z: a.z, yaw: a.giro ?? 0, cfg: a.perfil ? pessoaAleatoria(k + 700, { profissao: a.perfil }) : cfgPessoa(k + 700), clip: a.acao || 'idle', fase: rnd() * 5, detalhe: true, item: a.item });
  }
  for (const [k, c] of (R.corredores || []).entries()) {
    const pl = polilinha(c.pts, !!c.fechado);
    if (!caminhoLivre(pl)) continue;
    const n = c.n ?? 1;
    for (let i = 0; i < n; i++) novaPessoa({ tipo: 'linha', pl, s0: (i / n) * pl.L + rnd(), v: (c.v ?? 0.9) * anim * (i % 2 && !c.fechado ? -1 : 1), cfg: c.perfil ? pessoaAleatoria(k + 800 + i, { profissao: c.perfil }) : cfgPessoa(k + 800 + i), clip: c.clip || 'walk', detalhe: true, item: c.item });
  }

  // ----- V5: rotinas assadas, filas, vendedor e crianças brincando (só onde é livre) -----
  if (v5 && dens > 0) {
    for (const [k, c] of calcadas.slice(0, 2).entries()) {
      const pl = polilinha(c.pts);
      if (!caminhoLivre(pl) || pl.L < 12) continue;
      const n = Math.max(1, Math.round(3 * dens));
      for (let i = 0; i < n; i++) novaPessoa({ tipo: 'rotina', pl, agenda: agendaRotina(pl, rnd() * 40, (1.0 + rnd() * 0.25) * anim), v: 1.1, cfg: cfgPessoa(k * 10 + i + 900), clip: 'walk', fase: rnd() * 4 });
    }
    const comerciais = (R.postos || []).filter((a) => ['vendedor', 'feirante', 'atendente', 'caixa', 'garcom', 'recepcionista'].includes(a.perfil));
    const basesFila = comerciais.map((a) => ({ x: a.x, z: a.z, yaw: a.giro ?? 0 }));
    if (!comerciais.length && (R.conversas || []).length && R.tipo !== 'interior') {
      const p0 = R.conversas[0];
      if (livre(p0.x + 1.4, p0.z, 0.3)) {
        novaPessoa({ tipo: 'parado', x: p0.x + 1.4, z: p0.z, yaw: -Math.PI / 2, cfg: pessoaAleatoria(950, { profissao: 'vendedor' }), clip: 'talk', fase: rnd() * 4, detalhe: true, vendedor: true });
        basesFila.push({ x: p0.x + 1.4, z: p0.z, yaw: -Math.PI / 2 });
      }
    }
    for (const [k, base] of basesFila.slice(0, 3).entries()) {
      const n = 2 + Math.round(2 * dens);
      for (let i = 0; i < n; i++) {
        const q = posicaoFila(base, base.yaw, i, 0);
        if (!livre(q.x, q.z, 0.15)) continue;
        novaPessoa({ tipo: 'fila', x: q.x, z: q.z, base, yawFila: base.yaw, indice: i, cfg: cfgPessoa(k * 10 + i + 960), clip: 'idle', fase: rnd() * 3 });
      }
    }
    const pontosBrincar = [...(R.flores || []).map((f) => ({ x: f.x, z: f.z })), ...(R.bancos || []).map((b) => ({ x: b.x + 1.6, z: b.z + 1.2 }))];
    for (const [k, spot] of pontosBrincar.slice(0, 2).entries()) {
      const r = 1.3 + rnd() * 0.5;
      if (!livre(spot.x, spot.z, r, 0.8)) continue;
      for (let i = 0; i < 3; i++) novaPessoa({ tipo: 'brincar', x: spot.x, z: spot.z, centro: spot, r, w: (0.7 + rnd() * 0.4) * anim, v: 1.6, cfg: cfgPessoa(k * 10 + i + 980, { idade: 'crianca' }), clip: ['run', 'play', 'hop'][i % 3], fase: (i / 3) * TAU + rnd() });
    }
  }

  // ----- LOD: os mais próximos da câmera viram personagens completos -----
  const teto= LIMITE_DETALHADOS[cfg.detalhe] ?? 6;
  const limite=ctx.versao>=7 && teto ? Math.max(1,Math.floor(Math.min(quantidade74(fim-ini,22000),teto*1.6))) : teto;
  const distPessoa = (p) => {
    if (p.pl) { let m = 999; for (let k = 0; k <= 20; k++) { const q = pontoEm(p.pl, (k / 20) * p.pl.L); m = Math.min(m, distCam(q.x, q.z)); } return m; }
    return distCam(p.x, p.z);
  };
  pessoas.forEach((p) => { p.dist = distPessoa(p); });
  const ordem = [...pessoas].sort((a, b) => a.dist - b.dist);
  let usados = 0;
  for (const p of ordem) {
    p.lod = nivelLOD(p.dist, { detalhe: !!p.detalhe, usados, limite });
    if (p.lod === 'completo') usados++;
  }
  const leves = pessoas.filter((p) => p.lod === 'leve');
  const fig = leves.length ? new Figurantes(grp, leves.length) : null;
  leves.forEach((p, i) => {
    p.idx = i;
    const c = p.cfg;
    fig.cores(i, { camisa: c.top.color, calca: c.bottom.type === 'skirt' ? c.skin : c.bottom.color, pele: c.skin, cabelo: c.hair?.style === 'bald' ? c.skin : c.hair.color, braco: c.top.sleeves === 'long' ? c.top.color : c.skin });
    p.k = c.height || 1;
  });
  for (const p of pessoas.filter((q) => q.lod === 'completo')) {
    p.ch = makeCharacter({ ...p.cfg, ...(p.item ? { held: { R: p.item } } : {}) });
    if (ctx.lotes) fundirPersonagem(p.ch);
    p.ch.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    grp.add(p.ch.root);
  }
  // cachorros de quem passeia
  for (const p of pessoas.filter((q) => q.cao)) {
    p.dog = makeScenery('cachorro', { fase: rnd() * 3, escala: 0.8 + rnd() * 0.4 });
    if (ctx.lotes && ctx.versao >= 6) fundirAnimado(p.dog); // V6.16: 10–30 desenhos → 1–2, mesma imagem
    grp.add(p.dog);
    p.guia = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 4), new THREE.MeshBasicMaterial({ color: '#c62828' }));
    grp.add(p.guia);
  }

  const posPessoa = (p, t) => {
    if (p.tipo === 'linha') { const s = p.s0 + p.v * (t - ini + 30); const q = pontoEm(p.pl, s); return { x: q.x, z: q.z, yaw: q.yaw + (p.v < 0 ? Math.PI : 0), andando: true, s: Math.abs(s) }; }
    if (p.tipo === 'travessia') {
      // espera na calçada com o sinal aberto para os carros; atravessa quando fecha
      const ciclo = p.sem?.ciclo ?? 16; const verde = (p.sem?.verde ?? 8.5) + (p.sem?.amarelo ?? 1.5);
      const f = (((t + (p.sem?.fase ?? 0)) % ciclo) + ciclo) % ciclo;
      const dur = p.pl.L / 1.15;
      const k = Math.max(0, Math.min(1, (f - verde - 0.4 - p.atraso) / dur));
      const nCiclo = Math.floor((t + (p.sem?.fase ?? 0)) / ciclo);
      const ida = nCiclo % 2 === 0; // vai num ciclo, volta no outro
      const q = pontoEm(p.pl, (ida ? k : 1 - k) * p.pl.L * 0.999);
      const andando = k > 0 && k < 1;
      return { x: q.x, z: q.z, yaw: q.yaw + (ida ? 0 : Math.PI), andando, s: k * p.pl.L };
    }
    let q;
    if (p.tipo === 'rotina') q = posicaoRotina(p.pl, p.agenda, t - ini + 30);
    else if (p.tipo === 'fila') q = posicaoFila(p.base, p.yawFila, p.indice, t - ini, p.fase);
    else if (p.tipo === 'brincar') {
      const a = p.fase + (t - ini) * p.w;
      q = { x: p.centro.x + Math.cos(a) * p.r, z: p.centro.z + Math.sin(a) * p.r, yaw: Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI / 2, andando: p.clip === 'run', clip: p.clip, s: Math.abs(t - ini) * p.r * p.w };
    } else q = { x: p.x, z: p.z, yaw: p.yaw, andando: false, s: 0 };
    if (v5 && p.tipo !== 'sentado') {
      const re = reacaoVida(cena.def.efeitos, t);
      if (re) {
        q = { ...q, clip: re.clip, andando: re.fugir && re.clip === 'scared' ? true : q.andando };
        if (re.fugir && re.clip === 'scared') {
          const centro = zonas[0] || { x: 0, z: 0 };
          const dx = q.x - centro.x; const dz = q.z - centro.z; const d = Math.hypot(dx, dz) || 1;
          const passo = Math.min(1.4, Math.max(0, t - re.de - 0.7) * 1.1);
          const nx = q.x + (dx / d) * passo; const nz = q.z + (dz / d) * passo;
          if (livre(nx, nz, 0, 0.6)) { q.x = nx; q.z = nz; q.yaw = Math.atan2(dx, dz); }
        }
      }
    }
    return q;
  };

  // V6: posições de todos no mesmo t com o desvio entre vizinhos (velocidade por diferença finita: puro em t)
  const v6 = ctx.versao >= 6;
  const v7 = ctx.versao >= 7;
  const posicoesEm = (t) => {
    const qs = pessoas.map((p) => (p.lod === 'fora' ? null : posPessoa(p, t)));
    if (!v6) return qs;
    const pts = [];
    qs.forEach((q, i) => {
      if (!q) return;
      const a = posPessoa(pessoas[i], t - 0.05); const b = posPessoa(pessoas[i], t + 0.05);
      let vx = (b.x - a.x) / 0.1; let vz = (b.z - a.z) / 0.1;
      if (Math.hypot(vx, vz) > 8) { vx = 0; vz = 0; } // volta do laço / fim do ciclo: teleporte, não velocidade
      pts.push({ i, x: q.x, z: q.z, vx, vz, movel: pessoas[i].tipo !== 'sentado' && (q.andando || Math.hypot(vx, vz) > 0.05), ...(v7 ? { raio: 0.23 } : {}) });
    });
    // V7: os personagens da cena entram fixos (a vida abre caminho para eles; eles não saem do lugar)
    if (v7 && pts.length) for (const q of cena.personagensEmV7?.(t) || []) pts.push({ i: -1, x: q.x, z: q.z, vx: q.vx, vz: q.vz, movel: true, fixo: true, raio: q.raio });
    desviarPedestres(pts).forEach(([dx, dz], k) => { if (pts[k].i < 0) return; const q = qs[pts[k].i]; qs[pts[k].i] = { ...q, x: q.x + dx, z: q.z + dz, dx, dz }; });
    return qs;
  };
  atualizadores.push((t) => {
    const qs = posicoesEm(t);
    for (const [i, p] of pessoas.entries()) {
      if (p.lod === 'fora') continue;
      const q = qs[i];
      if (p.lod === 'leve') {
        let pose;
        if (p.tipo === 'sentado') pose = { sentado: 1, bE: -0.5, bD: -0.5 + (p.clip === 'sit_talk' ? Math.sin(t * 3 + p.fase) * 0.25 - 0.2 : 0) };
        else if (q.andando) pose = poseAndar((q.s / (0.72 * p.k)) * Math.PI, p.clip === 'jog' ? 1.5 : 1);
        else if (q.clip === 'clap') pose = { bE: -1.15 + Math.sin(t * 9 + (p.fase || 0)) * 0.3, bD: -1.15 - Math.sin(t * 9 + (p.fase || 0)) * 0.3, bob: Math.abs(Math.sin(t * 4.5 + (p.fase || 0))) * 0.03 };
        else if (q.clip === 'scared' || q.clip === 'surprised') pose = { bE: -2.5, bD: -2.5, bob: 0.02 };
        else pose = { bD: p.clip === 'talk' ? -0.4 + Math.sin(t * 2.6 + (p.fase || 0)) * 0.35 : q.clip === 'phone' ? -0.9 : q.clip === 'browse' ? -0.6 : 0, bob: Math.sin(t * 1.3 + (p.fase || 0)) * 0.006 };
        if (p.clip === 'jog' && q.andando) pose.inclina = 0.12;
        fig.pos(p.idx, q.x, 0, q.z, q.yaw, p.k, pose);
      } else {
        p.ch.root.position.set(q.x, p.tipo === 'sentado' ? 0 : 0, q.z);
        p.ch.root.rotation.y = q.yaw;
        let clip = q.clip || p.clip || 'idle';
        let speed = 1;
        if (p.tipo === 'travessia') clip = q.andando ? 'walk' : 'idle';
        if (q.andando && CLIPS[clip]?.metersPerSecond) speed = Math.abs(p.v ?? 1.15) / (CLIPS[clip].metersPerSecond * (p.cfg.height || 1));
        const params = p.tipo === 'sentado' ? { seatHeight: Math.max(0.2, (p.altura ?? 0.45) / (p.cfg.height || 1) - 0.06) } : {};
        animate(p.ch, [[{ clip, start: -(p.fase || 0) - 30, speed, params }]], t);
      }
      if (p.dog) {
        const s = q.s + 1.1;
        const d = pontoEm(p.pl, p.s0 + p.v * (t - ini + 30) + Math.sign(p.v) * 1.1);
        const lado = 0.55;
        const dx = Math.cos(d.yaw + (p.v < 0 ? Math.PI : 0)) * lado; const dz = -Math.sin(d.yaw + (p.v < 0 ? Math.PI : 0)) * lado;
        p.dog.position.set(d.x + dx + (q.dx || 0), 0, d.z + dz + (q.dz || 0));
        p.dog.rotation.y = q.yaw;
        updateScenery(p.dog, t);
        p.dog.userData.andar?.(s * 1.3);
        // guia: da mão até a coleira
        const mao = new THREE.Vector3(q.x + Math.sin(q.yaw) * 0.35 + Math.cos(q.yaw) * 0.2, 0.95, q.z + Math.cos(q.yaw) * 0.35 - Math.sin(q.yaw) * 0.2);
        const col = new THREE.Vector3(p.dog.position.x + Math.sin(q.yaw) * 0.35, 0.45, p.dog.position.z + Math.cos(q.yaw) * 0.35);
        p.guia.position.copy(mao).add(col).multiplyScalar(0.5);
        p.guia.scale.set(1, mao.distanceTo(col), 1);
        p.guia.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), col.clone().sub(mao).normalize());
      }
    }
    fig?.fim();
  });

  // ----- trânsito -----
  const faixas = (R.faixas || []).map((f) => ({ ...f, pl: polilinha(f.pts) }));
  if (faixas.length && dens > 0) {
    const pilotos = [];
    for (const [fi, f] of faixas.entries()) {
      const n = Math.max(1, Math.round((f.n ?? 6) * dens));
      const carros = [];
      for (let i = 0; i < n; i++) {
        const frota = ctx.versao >= 4 ? VEICULOS_V4 : VEICULOS;
        let tipo = sortear(rnd, f.tipos ? frota.filter((v) => f.tipos.includes(v[0])) : frota);
        if (v5 && i === 0 && (!f.tipos || f.tipos.includes('onibus'))) tipo = frota.find((v) => v[0] === 'onibus') || tipo;
        const params = {};
        for (const [k, cores] of Object.entries(tipo[3])) params[k] = cores[Math.floor(rnd() * cores.length)];
        let obj;
        try { obj = makeScenery(tipo[0], params); } catch { continue; }
        const caixa = new THREE.Box3().setFromObject(obj);
        const comp = caixa.max.z - caixa.min.z;
        const rodas = [];
        obj.traverse((o) => { if (o.userData.wheelRadius) rodas.push(o); if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        if (ctx.lotes && ctx.versao >= 6) fundirAnimado(obj); // V6.16 (rodas seguem girando: são ossos)
        grp.add(obj);
        const c = { obj, comp, tipo: tipo[0], v0: tipo[2] * (0.9 + rnd() * 0.2) * anim, s: (i / n) * f.pl.L + rnd() * 3, v: 0, rodas };
        if (tipo[0] === 'moto') { c.piloto = true; pilotos.push(c); }
        carros.push(c);
      }
      f.indice = fi;
      f.carros = carros;
      f.inicial = carros.map((c) => c.s);
    }
    // piloto das motos: figurante sentado
    const figPil = pilotos.length ? new Figurantes(grp, pilotos.length) : null;
    pilotos.forEach((c, i) => { c.idxPiloto = i; figPil.cores(i, { camisa: ['#212121', '#c62828', '#1565c0'][i % 3], calca: '#263238', pele: '#e0ac69', cabelo: '#fafafa', braco: '#212121' }); });

    // simulação em passos fixos desde um instante fixo (determinística); guarda o último estado para não refazer tudo
    const DT = 0.1; const T0 = ini - 40;
    let cache = null;
    const passo = (f, t) => {
      const ordem = [...f.carros].sort((a, b) => a.s - b.s);
      const L = f.pl.L;
      const luz = f.parada != null ? estadoSemaforo(t, R.semaforo) : 'verde';
      for (let i = 0; i < ordem.length; i++) {
        const c = ordem[i];
        const frente = ordem[(i + 1) % ordem.length];
        let gap = frente === c ? 999 : (frente.s - c.s + L) % L - frente.comp / 2 - c.comp / 2;
        let vAlvo = Math.min(c.v0, Math.max(0, (gap - 2) / 1.1));
        if (v5 && String(c.tipo || '').startsWith('onibus')) {
          // ônibus para no ponto (ciclo fixo de 26 s, ~5 s de parada) e segue
          const ponto = f.pontoOnibus ?? L * 0.35;
          const fasePonto = (((t + (f.indice || 0) * 7) % 26) + 26) % 26;
          if (fasePonto < 5) {
            const distP = ((ponto - c.s - c.comp / 2) % L + L) % L;
            if (distP < 30) vAlvo = Math.min(vAlvo, Math.max(0, (distP - 0.8) / 1.2));
          }
        }
        if (f.parada != null && luz !== 'verde') {
          const dist = ((f.parada - c.s - c.comp / 2) % L + L) % L;
          if (dist < 35 && !(luz === 'amarelo' && dist < 6)) vAlvo = Math.min(vAlvo, Math.max(0, (dist - 0.8) / 1.3));
        }
        const acel = vAlvo > c.v ? 2.5 : 6;
        c.v += Math.max(-acel * DT, Math.min(acel * DT, vAlvo - c.v));
        c.dist = (c.dist || 0) + c.v * DT;
        c.s = (c.s + c.v * DT) % L;
      }
    };
    const simular = (t) => {
      const alvo = Math.floor((t - T0) / DT);
      if (!cache || cache.k > alvo) {
        for (const f of faixas) f.carros.forEach((c, i) => { c.s = f.inicial[i]; c.v = c.v0 * 0.8; c.dist = 0; });
        cache = { k: 0 };
      }
      while (cache.k < alvo) { const tt = T0 + cache.k * DT; for (const f of faixas) passo(f, tt); cache.k++; }
    };
    atualizadores.push((t) => {
      simular(t);
      for (const f of faixas) {
        for (const c of f.carros) {
          const q = pontoEm(f.pl, c.s);
          c.obj.position.set(q.x, 0, q.z);
          c.obj.rotation.y = q.yaw;
          for (const r of c.rodas) r.rotation.x = c.dist / r.userData.wheelRadius;
          c.obj.userData.andar?.(c.dist);
          if (c.piloto) figPil.pos(c.idxPiloto, q.x - Math.sin(q.yaw) * 0.15, 0.55, q.z - Math.cos(q.yaw) * 0.15, q.yaw, 1, { sentado: 0.85, bE: -1.1, bD: -1.1, inclina: 0.25 });
        }
      }
      figPil?.fim();
    });
  }

  // ----- animais no pasto: andam devagar, param para pastar -----
  for (const [pi, pasto] of (R.pastos || []).entries()) {
    const lista = pasto.animais || ['vaca', 'cavalo', 'ovelha'];
    const n = Math.round((pasto.n ?? 6) * Math.min(1.2, dens + 0.3));
    for (let i = 0; i < n; i++) {
      const especie = lista[i % lista.length];
      const vel = { vaca: 0.5, cavalo: 0.9, ovelha: 0.45, porco: 0.5, galinha: 0.5, pato: 0.4, cachorro: 1, gato: 0.6, macaco: 0.8, lobo: 0.9, urso: 0.6 }[especie] ?? 0.5;
      let obj;
      try { obj = makeScenery(especie, { fase: rnd() * 5, ...(ctx.versao >= 4 && PASTAM.has(especie) && rnd() < 0.6 ? { comportamento: 'pastar' } : {}) }); } catch { continue; }
      obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      if (ctx.lotes && ctx.versao >= 6 && !obj.userData.animal72) fundirAnimado(obj); // V6.16 (o animal da V7.2 já é 1 desenho)
      if (ctx.versao >= 7 && obj.userData.lodAnimal) ligarLodAnimal(cena, obj); // V7.2: longe da câmera, malha leve
      grp.add(obj);
      // agenda: anda até um ponto, pasta alguns segundos, repete (pré-calculada → função pura)
      const agenda = [];
      let x = pasto.x0 + rnd() * (pasto.x1 - pasto.x0); let z = pasto.z0 + rnd() * (pasto.z1 - pasto.z0);
      let tt = ini - 60;
      let yaw = rnd() * TAU;
      while (tt < fim + 5) {
        const pausa = 2 + rnd() * 6;
        agenda.push({ t0: tt, t1: tt + pausa, a: [x, z], b: [x, z], yaw });
        tt += pausa;
        let nx; let nz; let tentativas = 0;
        do { nx = pasto.x0 + rnd() * (pasto.x1 - pasto.x0); nz = pasto.z0 + rnd() * (pasto.z1 - pasto.z0); tentativas++; } while ((!livre(nx, nz, 1) || Math.hypot(nx - x, nz - z) > 8) && tentativas < 20);
        if (tentativas >= 20) { nx = x; nz = z; }
        const d = Math.hypot(nx - x, nz - z);
        const dur = d / (vel * anim) + 0.01;
        yaw = d > 0.05 ? Math.atan2(nx - x, nz - z) : yaw;
        agenda.push({ t0: tt, t1: tt + dur, a: [x, z], b: [nx, nz], yaw, anda: true });
        tt += dur; x = nx; z = nz;
      }
      // Não cruzar a silhueta nem disputar o fundo de um letreiro.
      if(ctx.versao>=7){
        const titulo=cena.def.objetos?.some(o=>o.asset==='titulo_arco');
        if(agenda.some(seg=>seg.t1>=ini&&seg.t0<=fim&&[seg.a,seg.b].some(([x,z])=>
          cams.some(c=>distSeg(x,z,c.pos.x,c.pos.z,c.look.x,c.look.z)<2 ||
          (titulo && Math.hypot(x-c.look.x,z-c.look.z)<24)))))obj.visible=false;
      }
      let distAcum = 0;
      const distAte = agenda.map((s) => { const d0 = distAcum; if (s.anda) distAcum += Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); return d0; });
      atualizadores.push((t) => {
        let i = agenda.findIndex((s) => t >= s.t0 && t < s.t1);
        if (i < 0) i = agenda.length - 1;
        const s = agenda[i];
        const k = Math.max(0, Math.min(1, (t - s.t0) / (s.t1 - s.t0)));
        obj.position.set(s.a[0] + (s.b[0] - s.a[0]) * k, 0, s.a[1] + (s.b[1] - s.a[1]) * k);
        obj.rotation.y = s.yaw;
        updateScenery(obj, t);
        obj.userData.andar?.(distAte[i] + (s.anda ? Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) * k : 0));
      });
    }
  }

  // ----- pássaros em bando e borboletas (instanciados) -----
  const nAves = Math.round((R.aves ?? 0) * Math.min(1.2, dens + 0.3));
  if (nAves) {
    const asaG = new THREE.BufferGeometry();
    asaG.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0.12, 0, 0, -0.12, 0.55, 0, -0.05]), 3));
    asaG.computeVertexNormals();
    const corpoG = new THREE.ConeGeometry(0.09, 0.45, 5); corpoG.rotateX(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: R.corAves || '#37474f', side: THREE.DoubleSide, flatShading: true });
    const asaE = new THREE.InstancedMesh(asaG, mat, nAves); const asaD = new THREE.InstancedMesh(asaG, mat, nAves); const corpo = new THREE.InstancedMesh(corpoG, mat, nAves);
    for (const m of [asaE, asaD, corpo]) { m.frustumCulled = false; grp.add(m); }
    const bando = Array.from({ length: nAves }, (_, i) => ({ r: (R.raioAves ?? 28) + (rnd() - 0.5) * 6, h: (R.alturaAves ?? 16) + rnd() * 5, f: rnd() * TAU, dx: (rnd() - 0.5) * 4, v: 0.16 + rnd() * 0.03, bat: 7 + rnd() * 3 }));
    const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const S = new THREE.Vector3(1.6, 1.6, 1.6); const E = new THREE.Euler();
    const cx = R.centroAves?.[0] ?? 0; const cz = R.centroAves?.[1] ?? -25;
    atualizadores.push((t) => {
      bando.forEach((b, i) => {
        const a = b.f + t * b.v * anim;
        const x = cx + Math.cos(a) * b.r + b.dx; const z = cz + Math.sin(a) * b.r * 0.6; const y = b.h + Math.sin(t * 0.7 + b.f) * 1.5;
        const yaw = Math.atan2(-Math.sin(a), Math.cos(a) * 0.6);
        Q.setFromEuler(E.set(0, yaw, 0));
        M.compose(V.set(x, y, z), Q, S); corpo.setMatrixAt(i, M);
        const bate = Math.sin(t * b.bat + b.f) * 0.7;
        Q.setFromEuler(E.set(0, yaw, bate)); M.compose(V, Q, S); asaD.setMatrixAt(i, M);
        Q.setFromEuler(E.set(0, yaw + Math.PI, -bate)); M.compose(V, Q, S); asaE.setMatrixAt(i, M);
      });
      for (const m of [asaE, asaD, corpo]) m.instanceMatrix.needsUpdate = true;
    });
  }
  const spots = R.flores || [];
  const nBorb = Math.round((R.borboletas ?? 0) * Math.min(1.2, dens + 0.3));
  if (nBorb && spots.length) {
    const asaG = new THREE.CircleGeometry(0.07, 6); asaG.translate(0.07, 0, 0); asaG.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6, color: '#ffffff' });
    const aE = new THREE.InstancedMesh(asaG, mat, nBorb); const aD = new THREE.InstancedMesh(asaG, mat, nBorb);
    const C = new THREE.Color();
    const cores = ['#ffca28', '#ff7043', '#42a5f5', '#ab47bc', '#ffffff', '#66bb6a'];
    const bs = Array.from({ length: nBorb }, (_, i) => { const s = spots[i % spots.length]; aE.setColorAt(i, C.set(cores[i % 6])); aD.setColorAt(i, C.set(cores[i % 6])); return { x: s.x, z: s.z, r: s.r ?? 1.5, f: rnd() * TAU, w: 0.5 + rnd() * 0.5 }; });
    for (const m of [aE, aD]) { m.frustumCulled = false; grp.add(m); }
    const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const S = new THREE.Vector3(1, 1, 1); const E = new THREE.Euler();
    atualizadores.push((t) => {
      bs.forEach((b, i) => {
        const a = t * b.w * anim + b.f;
        const x = b.x + Math.sin(a) * b.r; const z = b.z + Math.sin(a * 1.7 + 1) * b.r * 0.7; const y = 0.6 + Math.abs(Math.sin(a * 2.3)) * 0.8;
        const yaw = Math.atan2(Math.cos(a), Math.cos(a * 1.7 + 1) * 1.19);
        const bate = 0.2 + Math.abs(Math.sin(t * 16 + b.f)) * 1.1;
        V.set(x, y, z);
        Q.setFromEuler(E.set(0, yaw, bate)); M.compose(V, Q, S); aD.setMatrixAt(i, M);
        Q.setFromEuler(E.set(0, yaw + Math.PI, -bate)); M.compose(V, Q, S); aE.setMatrixAt(i, M);
      });
      aE.instanceMatrix.needsUpdate = true; aD.instanceMatrix.needsUpdate = true;
    });
  }

  // ----- V5: ambiente (folhas ao vento, poças, fumaça) — instanciado e determinístico -----
  const ambienteContagem = { folhas: 0, pocas: 0, fumaca: 0 };
  if (v5 && dens > 0 && R.tipo !== 'interior' && R.tipo !== 'espaco') {
    const spotsAmb = [...(R.flores || []).map((f) => ({ x: f.x, z: f.z })), ...(R.conversas || []), ...(R.bancos || [])].filter((sp) => livre(sp.x, sp.z, 1.2, 0.8));
    if (spotsAmb.length) {
      const nFolhas = Math.round(24 * dens);
      const geoFolha = new THREE.PlaneGeometry(0.11, 0.07);
      const matFolha = new THREE.MeshStandardMaterial({ color: '#8bc34a', side: THREE.DoubleSide, roughness: 0.9 });
      const folhas = new THREE.InstancedMesh(geoFolha, matFolha, nFolhas);
      folhas.frustumCulled = false; grp.add(folhas);
      const dadosFolha = Array.from({ length: nFolhas }, (_, i) => ({ sp: spotsAmb[i % spotsAmb.length], f: rnd() * TAU, r: 0.5 + rnd() * 0.9, w: 0.5 + rnd() * 0.6, h: 0.35 + rnd() * 1.6 }));
      ambienteContagem.folhas = nFolhas;
      const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const S = new THREE.Vector3(1, 1, 1); const E = new THREE.Euler();
      atualizadores.push((t) => {
        dadosFolha.forEach((d, i) => {
          const a = d.f + t * d.w * anim;
          V.set(d.sp.x + Math.sin(a) * d.r + Math.sin(t * 0.23 + d.f) * 0.7, d.h + Math.sin(a * 2.1) * 0.25, d.sp.z + Math.cos(a * 0.83) * d.r * 0.7);
          Q.setFromEuler(E.set(t * 1.7 + d.f, a, t * 1.3));
          M.compose(V, Q, S); folhas.setMatrixAt(i, M);
        });
        folhas.instanceMatrix.needsUpdate = true;
      });
      const matPoca = new THREE.MeshStandardMaterial({ color: '#bcd8e8', roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.82 });
      for (const [k, sp] of spotsAmb.slice(0, 3).entries()) {
        const poca = new THREE.Mesh(new THREE.CircleGeometry(0.55 + (k % 3) * 0.18, 20), matPoca);
        poca.rotation.x = -Math.PI / 2; poca.scale.set(1.5, 0.8, 1);
        poca.position.set(sp.x + 1.1, 0.015, sp.z + 0.7);
        if (!livre(poca.position.x, poca.position.z, 0.6, 0.6)) continue;
        poca.receiveShadow = true; grp.add(poca); ambienteContagem.pocas++;
      }
    }
    const fontes = R.fumaca || (['industrial', 'fabrica'].includes(R.tipo) ? [[-16, -16]] : []);
    for (const [fx, fz] of fontes) {
      if (!livre(fx, fz, 1, 0.6)) continue;
      const nF = 14;
      const fum = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshStandardMaterial({ color: '#cfd8dc', transparent: true, opacity: 0.32, roughness: 1 }), nF);
      fum.frustumCulled = false; grp.add(fum); ambienteContagem.fumaca += nF;
      const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const V = new THREE.Vector3(); const S = new THREE.Vector3(); const E = new THREE.Euler();
      atualizadores.push((t) => {
        for (let i = 0; i < nF; i++) {
          const k = (((t * anim) / 6 + i / nF) % 1 + 1) % 1;
          const esc = 0.5 + k * 2.2;
          V.set(fx + k * 3.2 + Math.sin(t * 0.6 + i) * 0.3, 3 + k * 7, fz + Math.cos(t * 0.5 + i * 1.7) * 0.3);
          Q.setFromEuler(E.set(0, t * 0.2 + i, 0)); S.set(esc, esc * 0.75, esc);
          M.compose(V, Q, S); fum.setMatrixAt(i, M);
        }
        fum.instanceMatrix.needsUpdate = true;
      });
    }
  }

  // ----- máquinas e coisas que se mexem sozinhas no cenário (obra, fábrica) -----
  for (const m of R.maquinas || []) if (m.atualizar) atualizadores.push(m.atualizar);

  const contagem = { pessoas: pessoas.length, completos: pessoas.filter((p) => p.lod === 'completo').length, leves: leves.length, fora: pessoas.filter((p) => p.lod === 'fora').length, rotinas: pessoas.filter((p) => p.tipo === 'rotina').length, filas: pessoas.filter((p) => p.tipo === 'fila').length, criancas: pessoas.filter((p) => p.tipo === 'brincar').length, ambiente: ambienteContagem, veiculos: faixas.reduce((s, f) => s + (f.carros?.length || 0), 0) };
  grp.userData.vida = { zonas, corredores, pessoas: pessoas.map((p) => ({ tipo: p.tipo, lod: p.lod, dist: p.dist })) };
  grp.userData.contagem = contagem;
  // V6 (testes): posições no instante t; cru = sem o desvio
  if (v6) grp.userData.vida.posicoesEm = (t, cru = false) => (cru ? pessoas.map((p) => (p.lod === 'fora' ? null : posPessoa(p, t))) : posicoesEm(t)).map((q, i) => q && { x: q.x, z: q.z, tipo: pessoas[i].tipo });
  return (t) => { for (const f of atualizadores) f(t); };
}
