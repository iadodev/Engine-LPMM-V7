import { corpos74 } from './orcamento74.js';
// Física determinística leve (V5): esferas e caixas que caem, quicam, rolam, deslizam, tombam, são empurradas e batem.
// "Assada" ao montar a cena: passo fixo de 1/240 s, amostras de posição + quatérnio a 60 Hz em Float32Array; no quadro
// só interpola. O resultado é função pura da DEFINIÇÃO da cena e de t (a cena é montada mais de uma vez: exportador
// em partes, página reaberta, transição): nada de Math.random, relógio ou estado do holder. O integrador usa só
// + − × ÷ e sqrt, para dar o mesmo resultado no Node do exportador e no Chrome do motor JS.
// Limitações (V5): nos pares corpo×corpo a caixa vira a esfera de mesmo volume; caixa×obstáculo testa só os cantos (sem
// aresta×aresta); o obstáculo "fixo" é a caixa do objeto inteiro (a mesa vira um bloco até o tampo).
// V6 (só com "versao": 6; V1–V5 dão os mesmos bytes de antes): caixa×caixa e caixa×obstáculo por eixos separadores
// (SAT) com até 4 pontos de contato, caixa×bola de verdade, contato especulativo (encosta sem flutuar 4 mm), solver
// aquecido pelos impulsos do passo anterior (pilha de pé), "quebrar" em pedaços, personagens como obstáculos que
// andam e física que continua da cena anterior.
// Limitações (V6): pedaços são caixas (cantos chanfrados só no desenho) e não passam para a cena seguinte; o personagem
// é uma caixa do corpo (as mãos só avançam nos clipes "push…"); a física não mexe no personagem.

import * as THREE from 'three';
import { tempoAbs } from './padroes.js';
import { semente } from './util.js';
import { normalizarBuraco } from './terreno.js';

export const PASSO = 1 / 240;
export const HZ = 60;
const SUB = 4; // passos por amostra (240 / 60)
const ITER = 8; // voltas do solver de contatos
const ITER6 = 8; // V6: as mesmas 8 voltas, aquecidas pelos impulsos do passo anterior (com 6 a pilha que cai treme até 3 s)
const FOLGA = 0.004; // m: encostado a menos disso já é contato (o passo seguinte freia sem atravessar)
const AFUNDA = 0.002; // m tolerados antes de empurrar para fora (sem isso a caixa treme parada)
const AFUNDA6 = 0.0005; // V6: com o solver aquecido, a pilha aguenta tolerância menor (5 caixas afundam < 2 mm ao todo)
const CASA2 = 0.02 * 0.02; // V6: contato a menos de 2 cm (no referencial do corpo) do de antes herda os impulsos dele
const LIMIAR_QUIQUE = 0.5; // m/s: chegando mais devagar, não quica (acaba com os pulinhos sem fim)
const SONO_V2 = 0.0025; const SONO_W2 = 0.01; const SONO_PASSOS = 96; // parado assim por 0,4 s: dorme
const AMORTECE_V = 1 - 0.05 * PASSO; const AMORTECE_W = 1 - 0.2 * PASSO; // resistência do ar
const ROLAMENTO = 0.1; // resistência ao rolamento = 0,1 × atrito: a bola para sozinha em poucos segundos
const MAX_S = 60; // cada corpo simula no máximo 60 s depois do "de"
export const MAX_CORPOS = 64; // acima disso o validador avisa
export const ESFERAS = /(^|_)(bola|bolinha|esfera|fruta|laranja|maca|limao|coco|melancia|tomate|cebola|uva|ovo|pneu|planeta)(_|$)/;

const O = new Float64Array(3); // saída de invI
const R = new Float64Array(3); // velocidade relativa no contato

function matriz(b) {
  const { qx: x, qy: y, qz: z, qw: w } = b;
  b.m00 = 1 - 2 * (y * y + z * z); b.m01 = 2 * (x * y - z * w); b.m02 = 2 * (x * z + y * w);
  b.m10 = 2 * (x * y + z * w); b.m11 = 1 - 2 * (x * x + z * z); b.m12 = 2 * (y * z - x * w);
  b.m20 = 2 * (x * z - y * w); b.m21 = 2 * (y * z + x * w); b.m22 = 1 - 2 * (x * x + y * y);
}

function porPose(b, P) {
  b.px = P[0]; b.py = P[1]; b.pz = P[2]; b.qx = P[3]; b.qy = P[4]; b.qz = P[5]; b.qw = P[6];
  matriz(b);
}

// inércia inversa no mundo aplicada a (x,y,z) → O
function invI(b, x, y, z) {
  if (b.esfera) { O[0] = x * b.ix; O[1] = y * b.ix; O[2] = z * b.ix; return; }
  const lx = (b.m00 * x + b.m10 * y + b.m20 * z) * b.ix;
  const ly = (b.m01 * x + b.m11 * y + b.m21 * z) * b.iy;
  const lz = (b.m02 * x + b.m12 * y + b.m22 * z) * b.iz;
  O[0] = b.m00 * lx + b.m01 * ly + b.m02 * lz; O[1] = b.m10 * lx + b.m11 * ly + b.m12 * lz; O[2] = b.m20 * lx + b.m21 * ly + b.m22 * lz;
}

// massa efetiva inversa do contato na direção d
function kEf(c, dx, dy, dz) {
  const a = c.a;
  let x = c.ray * dz - c.raz * dy; let y = c.raz * dx - c.rax * dz; let z = c.rax * dy - c.ray * dx;
  invI(a, x, y, z);
  let k = a.im + x * O[0] + y * O[1] + z * O[2];
  if (c.dinB) {
    const b = c.b;
    x = c.rby * dz - c.rbz * dy; y = c.rbz * dx - c.rbx * dz; z = c.rbx * dy - c.rby * dx;
    invI(b, x, y, z);
    k += b.im + x * O[0] + y * O[1] + z * O[2];
  }
  return k;
}

function vRel(c) {
  const a = c.a; const b = c.b;
  R[0] = a.vx + a.wy * c.raz - a.wz * c.ray; R[1] = a.vy + a.wz * c.rax - a.wx * c.raz; R[2] = a.vz + a.wx * c.ray - a.wy * c.rax;
  if (b) { R[0] -= b.vx + b.wy * c.rbz - b.wz * c.rby; R[1] -= b.vy + b.wz * c.rbx - b.wx * c.rbz; R[2] -= b.vz + b.wx * c.rby - b.wy * c.rbx; }
}

function impulso(c, jx, jy, jz) {
  const a = c.a;
  a.vx += jx * a.im; a.vy += jy * a.im; a.vz += jz * a.im;
  invI(a, c.ray * jz - c.raz * jy, c.raz * jx - c.rax * jz, c.rax * jy - c.ray * jx);
  a.wx += O[0]; a.wy += O[1]; a.wz += O[2];
  if (!c.dinB) return;
  const b = c.b;
  b.vx -= jx * b.im; b.vy -= jy * b.im; b.vz -= jz * b.im;
  invI(b, c.rby * jz - c.rbz * jy, c.rbz * jx - c.rbx * jz, c.rbx * jy - c.rby * jx);
  b.wx -= O[0]; b.wy -= O[1]; b.wz -= O[2];
}

// V6: o contato guarda, para as 3 direções (normal, t1, t2), d, r×d e I⁻¹(r×d) dos dois corpos (G, 45 números).
// O solver só soma e multiplica: nada de inércia no mundo a cada volta (a manifold de 4 pontos custaria 1,6× mais).
function prepara6(c) {
  const G = c.g || (c.g = new Float64Array(45));
  const a = c.a; const b = c.b;
  G[0] = c.nx; G[1] = c.ny; G[2] = c.nz; G[3] = c.t1x; G[4] = c.t1y; G[5] = c.t1z; G[6] = c.t2x; G[7] = c.t2y; G[8] = c.t2z;
  const m = a.im + (c.dinB ? b.im : 0);
  for (let d = 0; d < 9; d += 3) {
    const dx = G[d]; const dy = G[d + 1]; const dz = G[d + 2];
    let x = c.ray * dz - c.raz * dy; let y = c.raz * dx - c.rax * dz; let z = c.rax * dy - c.ray * dx;
    invI(a, x, y, z);
    G[9 + d] = x; G[10 + d] = y; G[11 + d] = z; G[18 + d] = O[0]; G[19 + d] = O[1]; G[20 + d] = O[2];
    let k = m + x * O[0] + y * O[1] + z * O[2];
    if (b) {
      x = c.rby * dz - c.rbz * dy; y = c.rbz * dx - c.rbx * dz; z = c.rbx * dy - c.rby * dx;
      G[27 + d] = x; G[28 + d] = y; G[29 + d] = z;
      if (c.dinB) { invI(b, x, y, z); G[36 + d] = O[0]; G[37 + d] = O[1]; G[38 + d] = O[2]; k += x * O[0] + y * O[1] + z * O[2]; }
    }
    if (d === 0) c.kn = 1 / k; else if (d === 3) c.k1 = 1 / k; else c.k2 = 1 / k;
  }
}

// V6: velocidade relativa no contato na direção d (0 = normal, 3 = t1, 6 = t2)
function vDir(c, d) {
  const G = c.g; const a = c.a; const b = c.b;
  let v = a.vx * G[d] + a.vy * G[d + 1] + a.vz * G[d + 2] + a.wx * G[9 + d] + a.wy * G[10 + d] + a.wz * G[11 + d];
  if (b) v -= b.vx * G[d] + b.vy * G[d + 1] + b.vz * G[d + 2] + b.wx * G[27 + d] + b.wy * G[28 + d] + b.wz * G[29 + d];
  return v;
}

// V6: impulso j na direção d
function aplicar(c, d, j) {
  if (!j) return;
  const G = c.g; const a = c.a; const s = j * a.im;
  a.vx += G[d] * s; a.vy += G[d + 1] * s; a.vz += G[d + 2] * s; a.wx += G[18 + d] * j; a.wy += G[19 + d] * j; a.wz += G[20 + d] * j;
  if (!c.dinB) return;
  const b = c.b; const sb = j * b.im;
  b.vx -= G[d] * sb; b.vy -= G[d + 1] * sb; b.vz -= G[d + 2] * sb; b.wx -= G[36 + d] * j; b.wy -= G[37 + d] * j; b.wz -= G[38 + d] * j;
}

// ---------- V6: caixa × caixa por eixos separadores (SAT) ----------
// 15 eixos (3 faces de A, 3 de B, 9 arestas A×B); o de menor penetração decide. Face: a face de incidência da outra
// caixa é recortada pelos 4 lados da face de referência (até 8 pontos, reduzidos aos 4 dos cantos). Aresta×aresta:
// 1 ponto, o meio entre os pontos mais próximos das duas arestas. Sem trigonometria, ordem fixa.
const EA = new Float64Array(9); const EB = new Float64Array(9); // eixos locais no mundo (colunas da matriz)
const HA = new Float64Array(3); const HB = new Float64Array(3);
const RR = new Float64Array(9); const QQ = new Float64Array(9); // RR[3i+j] = ai·bj; QQ = |RR| + ε (arestas paralelas)
const DA = new Float64Array(3);
const PL = new Float64Array(24); const PL2 = new Float64Array(24); // polígono do recorte (até 8 pontos)
const CT = new Float64Array(32); // contatos achados: x, y, z, separação (negativa = afundou)
const TOL_R = 0.95; const TOL_A = 0.001; // eixo de face ganha empate (senão a pilha troca de eixo e treme)

function eixos(b, E, H) {
  E[0] = b.m00; E[1] = b.m10; E[2] = b.m20; E[3] = b.m01; E[4] = b.m11; E[5] = b.m21; E[6] = b.m02; E[7] = b.m12; E[8] = b.m22;
  H[0] = b.hx; H[1] = b.hy; H[2] = b.hz;
}

// guarda os pontos de src com p·(ax,ay,az) ≤ c (um lado do recorte de Sutherland–Hodgman)
function recorta(src, n, dst, ax, ay, az, c) {
  let m = 0;
  for (let k = 0; k < n; k++) {
    const i = 3 * k; const j = 3 * ((k + 1) % n);
    const d0 = src[i] * ax + src[i + 1] * ay + src[i + 2] * az - c;
    const d1 = src[j] * ax + src[j + 1] * ay + src[j + 2] * az - c;
    if (d0 <= 0) { dst[3 * m] = src[i]; dst[3 * m + 1] = src[i + 1]; dst[3 * m + 2] = src[i + 2]; m++; }
    if ((d0 <= 0) !== (d1 <= 0)) {
      const f = d0 / (d0 - d1);
      dst[3 * m] = src[i] + (src[j] - src[i]) * f; dst[3 * m + 1] = src[i + 1] + (src[j + 1] - src[i + 1]) * f; dst[3 * m + 2] = src[i + 2] + (src[j + 2] - src[i + 2]) * f; m++;
    }
  }
  return m;
}

// face de referência (caixa R, eixo i) contra a caixa I; n vai de R para I → pontos em CT, devolve quantos (≤ 4)
function contatosFace(R, ER, HR, i, nx, ny, nz, I, EI, HI) {
  let j = 0; let mx = -1;
  for (let k = 0; k < 3; k++) { const d = Math.abs(EI[3 * k] * nx + EI[3 * k + 1] * ny + EI[3 * k + 2] * nz); if (d > mx) { mx = d; j = k; } }
  const sj = EI[3 * j] * nx + EI[3 * j + 1] * ny + EI[3 * j + 2] * nz > 0 ? -HI[j] : HI[j]; // face de I virada para R
  const j1 = (j + 1) % 3; const j2 = (j + 2) % 3;
  const cx = I.px + EI[3 * j] * sj; const cy = I.py + EI[3 * j + 1] * sj; const cz = I.pz + EI[3 * j + 2] * sj;
  const ux = EI[3 * j1] * HI[j1]; const uy = EI[3 * j1 + 1] * HI[j1]; const uz = EI[3 * j1 + 2] * HI[j1];
  const vx = EI[3 * j2] * HI[j2]; const vy = EI[3 * j2 + 1] * HI[j2]; const vz = EI[3 * j2 + 2] * HI[j2];
  PL[0] = cx + ux + vx; PL[1] = cy + uy + vy; PL[2] = cz + uz + vz; PL[3] = cx - ux + vx; PL[4] = cy - uy + vy; PL[5] = cz - uz + vz;
  PL[6] = cx - ux - vx; PL[7] = cy - uy - vy; PL[8] = cz - uz - vz; PL[9] = cx + ux - vx; PL[10] = cy + uy - vy; PL[11] = cz + uz - vz;
  const fx = R.px + nx * HR[i]; const fy = R.py + ny * HR[i]; const fz = R.pz + nz * HR[i]; // centro da face de referência
  const i1 = (i + 1) % 3; const i2 = (i + 2) % 3;
  let n = 4; let P = PL; let P2 = PL2;
  for (let q = 0; q < 4; q++) { // lados ±u e ±v da face de referência
    const e = q < 2 ? i1 : i2; const s = q & 1 ? -1 : 1;
    const ax = ER[3 * e] * s; const ay = ER[3 * e + 1] * s; const az = ER[3 * e + 2] * s;
    n = recorta(P, n, P2, ax, ay, az, fx * ax + fy * ay + fz * az + HR[e]);
    if (!n) return 0;
    const x = P; P = P2; P2 = x;
  }
  let m = 0;
  for (let k = 0; k < n; k++) {
    const sep = (P[3 * k] - fx) * nx + (P[3 * k + 1] - fy) * ny + (P[3 * k + 2] - fz) * nz;
    if (sep >= FOLGA) continue;
    CT[4 * m] = P[3 * k] - nx * sep * 0.5; CT[4 * m + 1] = P[3 * k + 1] - ny * sep * 0.5; CT[4 * m + 2] = P[3 * k + 2] - nz * sep * 0.5; CT[4 * m + 3] = sep;
    m++;
  }
  if (m <= 4) return m;
  // mais de 4: fica com os mais afastados nas 4 diagonais da face (cobrem a área de apoio)
  const ux2 = ER[3 * i1]; const uy2 = ER[3 * i1 + 1]; const uz2 = ER[3 * i1 + 2]; const vx2 = ER[3 * i2]; const vy2 = ER[3 * i2 + 1]; const vz2 = ER[3 * i2 + 2];
  const esc = [-1, -1, -1, -1]; const val = [-Infinity, -Infinity, -Infinity, -Infinity];
  for (let k = 0; k < m; k++) {
    const u = CT[4 * k] * ux2 + CT[4 * k + 1] * uy2 + CT[4 * k + 2] * uz2; const v = CT[4 * k] * vx2 + CT[4 * k + 1] * vy2 + CT[4 * k + 2] * vz2;
    const d = [u + v, u - v, -u + v, -u - v];
    for (let q = 0; q < 4; q++) if (d[q] > val[q]) { val[q] = d[q]; esc[q] = k; }
  }
  const fica = esc.filter((k, q) => esc.indexOf(k) === q).sort((x, y) => x - y);
  fica.forEach((k, q) => { for (let z = 0; z < 4; z++) CT[4 * q + z] = CT[4 * k + z]; });
  return fica.length;
}

// caixa a × caixa b → contatos em CT (ponto e separação) e a normal de b para a em O; devolve quantos (0 = longe)
function sat(a, b) {
  eixos(a, EA, HA); eixos(b, EB, HB);
  const dx = b.px - a.px; const dy = b.py - a.py; const dz = b.pz - a.pz;
  for (let i = 0; i < 3; i++) {
    DA[i] = dx * EA[3 * i] + dy * EA[3 * i + 1] + dz * EA[3 * i + 2];
    for (let j = 0; j < 3; j++) {
      const r = EA[3 * i] * EB[3 * j] + EA[3 * i + 1] * EB[3 * j + 1] + EA[3 * i + 2] * EB[3 * j + 2];
      RR[3 * i + j] = r; QQ[3 * i + j] = Math.abs(r) + 1e-9;
    }
  }
  let sA = -Infinity; let ia = 0; let sB = -Infinity; let jb = 0; let sE = -Infinity; let ei = 0; let ej = 0; let ex = 0; let ey = 0; let ez = 0;
  for (let i = 0; i < 3; i++) {
    const s = Math.abs(DA[i]) - (HA[i] + HB[0] * QQ[3 * i] + HB[1] * QQ[3 * i + 1] + HB[2] * QQ[3 * i + 2]);
    if (s > FOLGA) return 0;
    if (s > sA) { sA = s; ia = i; }
  }
  for (let j = 0; j < 3; j++) {
    const s = Math.abs(dx * EB[3 * j] + dy * EB[3 * j + 1] + dz * EB[3 * j + 2]) - (HB[j] + HA[0] * QQ[j] + HA[1] * QQ[3 + j] + HA[2] * QQ[6 + j]);
    if (s > FOLGA) return 0;
    if (s > sB) { sB = s; jb = j; }
  }
  for (let i = 0; i < 3; i++) {
    const i1 = (i + 1) % 3; const i2 = (i + 2) % 3;
    for (let j = 0; j < 3; j++) {
      const j1 = (j + 1) % 3; const j2 = (j + 2) % 3;
      const cx = EA[3 * i + 1] * EB[3 * j + 2] - EA[3 * i + 2] * EB[3 * j + 1];
      const cy = EA[3 * i + 2] * EB[3 * j] - EA[3 * i] * EB[3 * j + 2];
      const cz = EA[3 * i] * EB[3 * j + 1] - EA[3 * i + 1] * EB[3 * j];
      const L = Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (L < 1e-5) continue; // arestas paralelas: esse eixo já é o de uma face
      const dist = DA[i2] * RR[3 * i1 + j] - DA[i1] * RR[3 * i2 + j]; // d·(ai × bj)
      const s = (Math.abs(dist) - (HA[i1] * QQ[3 * i2 + j] + HA[i2] * QQ[3 * i1 + j] + HB[j1] * QQ[3 * i + j2] + HB[j2] * QQ[3 * i + j1])) / L;
      if (s > FOLGA) return 0;
      if (s > sE) { const g = dist < 0 ? -1 / L : 1 / L; sE = s; ei = i; ej = j; ex = cx * g; ey = cy * g; ez = cz * g; }
    }
  }
  let s = sA; let tipo = 0;
  if (sB > TOL_R * s + TOL_A) { s = sB; tipo = 1; }
  if (sE > TOL_R * s + TOL_A) tipo = 2;
  if (tipo === 0) { // face de A: n de A para B; a normal do contato (de b para a) é −n
    const g = DA[ia] < 0 ? -1 : 1;
    const nx = EA[3 * ia] * g; const ny = EA[3 * ia + 1] * g; const nz = EA[3 * ia + 2] * g;
    const m = contatosFace(a, EA, HA, ia, nx, ny, nz, b, EB, HB);
    O[0] = -nx; O[1] = -ny; O[2] = -nz;
    return m;
  }
  if (tipo === 1) { // face de B: n de B para A, que já é a normal do contato
    const g = dx * EB[3 * jb] + dy * EB[3 * jb + 1] + dz * EB[3 * jb + 2] > 0 ? -1 : 1;
    const nx = EB[3 * jb] * g; const ny = EB[3 * jb + 1] * g; const nz = EB[3 * jb + 2] * g;
    const m = contatosFace(b, EB, HB, jb, nx, ny, nz, a, EA, HA);
    O[0] = nx; O[1] = ny; O[2] = nz;
    return m;
  }
  // aresta × aresta: a aresta de A mais avançada para B e a de B mais avançada para A; ponto = meio dos mais próximos
  let pax = a.px; let pay = a.py; let paz = a.pz; let pbx = b.px; let pby = b.py; let pbz = b.pz;
  for (let k = 0; k < 3; k++) {
    if (k !== ei) { const g = EA[3 * k] * ex + EA[3 * k + 1] * ey + EA[3 * k + 2] * ez < 0 ? -HA[k] : HA[k]; pax += EA[3 * k] * g; pay += EA[3 * k + 1] * g; paz += EA[3 * k + 2] * g; }
    if (k !== ej) { const g = EB[3 * k] * ex + EB[3 * k + 1] * ey + EB[3 * k + 2] * ez < 0 ? HB[k] : -HB[k]; pbx += EB[3 * k] * g; pby += EB[3 * k + 1] * g; pbz += EB[3 * k + 2] * g; }
  }
  const ux = EA[3 * ei]; const uy = EA[3 * ei + 1]; const uz = EA[3 * ei + 2]; const vx = EB[3 * ej]; const vy = EB[3 * ej + 1]; const vz = EB[3 * ej + 2];
  const wx = pax - pbx; const wy = pay - pby; const wz = paz - pbz;
  const bb = RR[3 * ei + ej]; const dd = ux * wx + uy * wy + uz * wz; const ee = vx * wx + vy * wy + vz * wz;
  const den = 1 - bb * bb;
  const sa = Math.max(-HA[ei], Math.min(HA[ei], (bb * ee - dd) / den));
  const tb = Math.max(-HB[ej], Math.min(HB[ej], (ee - bb * dd) / den));
  CT[0] = (pax + ux * sa + pbx + vx * tb) * 0.5; CT[1] = (pay + uy * sa + pby + vy * tb) * 0.5; CT[2] = (paz + uz * sa + pbz + vz * tb) * 0.5; CT[3] = sE;
  O[0] = -ex; O[1] = -ey; O[2] = -ez;
  return 1;
}

// ponto P (relativo ao centro de f) dentro da caixa f (ou a menos de FOLGA)? → normal local da face mais perto em O, profundidade
function dentro(f, dx, dy, dz) {
  const lx = f.m00 * dx + f.m10 * dy + f.m20 * dz; const ly = f.m01 * dx + f.m11 * dy + f.m21 * dz; const lz = f.m02 * dx + f.m12 * dy + f.m22 * dz;
  const ex = f.hx - Math.abs(lx); const ey = f.hy - Math.abs(ly); const ez = f.hz - Math.abs(lz);
  if (ex < -FOLGA || ey < -FOLGA || ez < -FOLGA) return null;
  let nl; let p;
  if (ex <= ey && ex <= ez) { nl = 0; p = ex; } else if (ey <= ez) { nl = 1; p = ey; } else { nl = 2; p = ez; }
  const sg = (nl === 0 ? lx : nl === 1 ? ly : lz) < 0 ? -1 : 1;
  // normal no mundo = coluna nl da matriz × sinal
  O[0] = (nl === 0 ? f.m00 : nl === 1 ? f.m01 : f.m02) * sg; O[1] = (nl === 0 ? f.m10 : nl === 1 ? f.m11 : f.m12) * sg; O[2] = (nl === 0 ? f.m20 : nl === 1 ? f.m21 : f.m22) * sg;
  return p;
}

// bola s × caixa c (parada ou não): profundidade (positiva = afundou) e normal de c para s em O; null = longe
function esferaCaixa(s, c, dx, dy, dz) {
  const lx = c.m00 * dx + c.m10 * dy + c.m20 * dz; const ly = c.m01 * dx + c.m11 * dy + c.m21 * dz; const lz = c.m02 * dx + c.m12 * dy + c.m22 * dz;
  const cx = Math.max(-c.hx, Math.min(c.hx, lx)); const cy = Math.max(-c.hy, Math.min(c.hy, ly)); const cz = Math.max(-c.hz, Math.min(c.hz, lz));
  if (cx === lx && cy === ly && cz === lz) return s.r + dentro(c, dx, dy, dz);
  const ox = lx - cx; const oy = ly - cy; const oz = lz - cz; const d2 = ox * ox + oy * oy + oz * oz;
  if (d2 > (s.r + FOLGA) * (s.r + FOLGA)) return null;
  const d = Math.sqrt(d2);
  O[0] = (c.m00 * ox + c.m01 * oy + c.m02 * oz) / d; O[1] = (c.m10 * ox + c.m11 * oy + c.m12 * oz) / d; O[2] = (c.m20 * ox + c.m21 * oy + c.m22 * oz) / d;
  return s.r - d;
}

// ---------- simulação: specs = [{ esfera, meia:[hx,hy,hz], massa, quique, atrito, de, ate, vel, giro (rad/s),
// empurroes:[[t,[dvx,dvy,dvz]]], pose(t) → [px,py,pz,qx,qy,qz,qw] do centro, movel }]; fixos = [{ meia, pose, movel }]
// V6 (versao ≥ 6): quebra: true → some no "ate" (vira fantasma); pai: índice do corpo que quebra e local: [x,y,z]
// (centro do pedaço no referencial dele) → o pedaço nasce no "de" da pose e da velocidade do pai, com vel/giro locais somados.
// Devolve, por corpo, { tA, n, dados, vf }: n amostras a 60 Hz a partir de tA (depois da última, a pose fica parada)
// e vf = [vx,vy,vz,wx,wy,wz] no fim (zeros se dormiu): de onde a cena seguinte continua.
// V6.1 buraco = {x0, z0, x1, z1, profundidade}: dentro do retângulo o chão desce até -profundidade; as paredes são 4 fixos.
export function simular(specs, fixosSpec = [], { gravidade = -9.8, versao = 5, buraco = null } = {}) {
  if (!specs.length) return [];
  const g = gravidade;
  const v6 = versao >= 6;
  const t0 = Math.min(...specs.map((s) => s.de));
  const passoDe = (t) => SUB * Math.max(0, Math.round(((t - t0) / PASSO) / SUB)); // na grade das amostras
  const iv = 1 / PASSO;
  const novo = ([hx, hy, hz], pose, movel) => ({ // meias medidas com piso de 5 mm (objeto chato não zera a inércia)
    esfera: false, hx: Math.max(0.005, hx), hy: Math.max(0.005, hy), hz: Math.max(0.005, hz), r: 0, rb: Math.sqrt(hx * hx + hy * hy + hz * hz), im: 0, ix: 0, iy: 0, iz: 0,
    e: 0, mu: 0, mur: 0, px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0,
    m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0, m20: 0, m21: 0, m22: 1, estado: 3, sono: 0, apoio: 0, anx: 0, any: 0, anz: 0,
    pose, movel: !!movel, ka: 0, kf: 0, emp: [], ie: 0, dados: null, n: 0, escritas: 0, de: 0, vel: null, giro: null,
  });
  if (buraco) {
    const { x0, z0, x1, z1, profundidade: P } = buraco; const E = 2; // paredes de 4 m de espessura, do fundo até o chão
    const parede = (x, z, hx, hz) => ({ meia: [hx, P / 2, hz], pose: () => [x, -P / 2, z, 0, 0, 0, 1], movel: false });
    fixosSpec = [...fixosSpec, parede((x0 + x1) / 2, z0 - E, (x1 - x0) / 2 + 2 * E, E), parede((x0 + x1) / 2, z1 + E, (x1 - x0) / 2 + 2 * E, E), parede(x0 - E, (z0 + z1) / 2, E, (z1 - z0) / 2), parede(x1 + E, (z0 + z1) / 2, E, (z1 - z0) / 2)];
  }
  const piso = buraco ? (x, z) => (x > buraco.x0 && x < buraco.x1 && z > buraco.z0 && z < buraco.z1 ? -buraco.profundidade : 0) : () => 0;
  const fixos = fixosSpec.map((f) => {
    const x = novo(f.meia, f.pose, f.movel);
    porPose(x, f.pose(f.movel ? t0 - PASSO : t0)); // trilha: começa um passo antes para a velocidade do 1º passo
    return x;
  });
  const corpos = specs.map((s) => {
    const b = novo(s.meia, s.pose, s.movel);
    const { hx, hy, hz } = b;
    const m = s.massa ?? 1;
    b.esfera = !!s.esfera;
    b.r = b.esfera ? Math.max(hx, hy, hz) : Math.cbrt((6 / Math.PI) * hx * hy * hz); // caixa nos pares: esfera de mesmo volume
    b.rb = b.esfera ? b.r : b.rb;
    b.im = 1 / m;
    if (b.esfera) b.ix = b.iy = b.iz = 1 / (0.4 * m * b.r * b.r);
    else { b.ix = 3 / (m * (hy * hy + hz * hz)); b.iy = 3 / (m * (hx * hx + hz * hz)); b.iz = 3 / (m * (hx * hx + hy * hy)); }
    b.e = s.quique ?? 0.35; b.mu = s.atrito ?? 0.6; b.mur = ROLAMENTO * b.mu * Math.abs(g);
    b.de = s.de; b.ka = passoDe(s.de); b.kf = Math.max(b.ka, passoDe(Math.min(s.ate ?? Infinity, s.de + (versao>=7 ? Math.floor(16*1024*1024/(28*HZ*specs.length)) : MAX_S))));
    b.emp = (s.empurroes || []).map(([t, v]) => [passoDe(t), v]).sort((x, y) => x[0] - y[0]);
    b.estado = 0;
    b.vel = s.vel || [0, 0, 0]; b.giro = s.giro || [0, 0, 0];
    b.dados = new Float32Array(((b.kf - b.ka) / SUB + 1) * 7);
    porPose(b, s.movel ? s.pose(t0 - PASSO) : s.pose(s.de));
    b.rl = v6 ? b.rb : b.r; // raio da fase larga: na V6 a caixa colide como caixa
    b.herda = v6 && b.movel; // V6: quem vinha andando pelo storyboard entra na física com essa velocidade
    b.temVel = !!s.vel; b.temGiro = !!s.giro;
    b.quebra = v6 && !!s.quebra; b.local = s.local; b.fantasma = v6 && s.pai !== undefined; b.vf = null;
    return b;
  });
  corpos.forEach((b, i) => { b.pai = b.fantasma ? corpos[specs[i].pai] : null; });
  const ordem = corpos.slice();
  const N = Math.max(...corpos.map((b) => b.kf));
  let pool = [];
  let velho = []; // V6: contatos do passo anterior (o solver começa dos impulsos deles: pilha firme em poucas voltas)
  let nc = 0;
  if (v6) for (const b of corpos) { b.mv = []; b.mn = []; }

  const trilha = (x, t) => { // corpo guiado pelo storyboard: amostrado no passo fixo, velocidade por diferença
    const P = x.pose(t);
    x.vx = (P[0] - x.px) * iv; x.vy = (P[1] - x.py) * iv; x.vz = (P[2] - x.pz) * iv;
    const { qx: ox, qy: oy, qz: oz, qw: ow } = x;
    const [, , , nx, ny, nz, nw] = P;
    const s = nw * ow + nx * ox + ny * oy + nz * oz < 0 ? -2 * iv : 2 * iv; // giro = 2·(q_novo·q_velho⁻¹).xyz / dt
    x.wx = (-nw * ox + nx * ow - ny * oz + nz * oy) * s; x.wy = (-nw * oy + nx * oz + ny * ow - nz * ox) * s; x.wz = (-nw * oz - nx * oy + ny * ox + nz * ow) * s;
    porPose(x, P);
  };
  const acordar = (b) => { if (b.estado === 2) { b.estado = 1; b.sono = 0; } };
  const mexendo = (b) => b.vx * b.vx + b.vy * b.vy + b.vz * b.vz > SONO_V2 || b.wx * b.wx + b.wy * b.wy + b.wz * b.wz > SONO_W2;

  function contato(a, b, nx, ny, nz, rax, ray, raz, rbx, rby, rbz, prof, mu, e) {
    const c = pool[nc] || (pool[nc] = { a: null, b: null, dinB: false, nx: 0, ny: 0, nz: 0, rax: 0, ray: 0, raz: 0, rbx: 0, rby: 0, rbz: 0, t1x: 0, t1y: 0, t1z: 0, t2x: 0, t2y: 0, t2z: 0, kn: 0, k1: 0, k2: 0, alvo: 0, mu: 0, jn: 0, j1: 0, j2: 0 });
    nc++;
    c.a = a; c.b = b; c.dinB = !!b && b.estado === 1;
    c.nx = nx; c.ny = ny; c.nz = nz; c.rax = rax; c.ray = ray; c.raz = raz; c.rbx = rbx; c.rby = rby; c.rbz = rbz; c.mu = mu;
    c.jn = 0; c.j1 = 0; c.j2 = 0;
    // tangentes
    let tx; let ty; let tz;
    if (Math.abs(nx) < 0.9) { tx = 0; ty = nz; tz = -ny; } else { tx = -nz; ty = 0; tz = nx; }
    const l = 1 / Math.sqrt(tx * tx + ty * ty + tz * tz);
    tx *= l; ty *= l; tz *= l;
    c.t1x = tx; c.t1y = ty; c.t1z = tz;
    c.t2x = ny * tz - nz * ty; c.t2y = nz * tx - nx * tz; c.t2z = nx * ty - ny * tx;
    // (V6: prepara6 no fim, depois de saber se o contato fica)
    if (!v6) { c.kn = 1 / kEf(c, nx, ny, nz); c.k1 = 1 / kEf(c, tx, ty, tz); c.k2 = 1 / kEf(c, c.t2x, c.t2y, c.t2z); }
    vRel(c);
    const vn = R[0] * nx + R[1] * ny + R[2] * nz;
    if (a.esfera && ny > 0.3 && ny > a.any) { a.apoio = 1; a.anx = nx; a.any = ny; a.anz = nz; }
    if (!v6) {
      c.alvo = vn < -LIMIAR_QUIQUE ? -e * vn : 0;
      // fora do chão (que é projetado direto), afundou além da tolerância: empurra para fora aos poucos (Baumgarte)
      if (b && prof > AFUNDA) c.alvo = Math.max(c.alvo, 0.2 * (prof - AFUNDA) * iv);
      return;
    }
    // V6, ainda com folga: contato especulativo (pode chegar até encostar neste passo; quica só se encostar agora).
    // A menos de AFUNDA6 conta como encostado: senão o canto que a inclinação levantou 0,1 mm deixa a caixa balançar.
    if (prof < -AFUNDA6) c.alvo = vn < -LIMIAR_QUIQUE && -vn * PASSO > -prof ? -e * vn : prof * iv;
    else {
      c.alvo = vn < -LIMIAR_QUIQUE ? -e * vn : 0;
      if (b && prof > AFUNDA6) c.alvo = Math.max(c.alvo, 0.2 * (prof - AFUNDA6) * iv);
    }
    // aquecimento: o mesmo par, quase no mesmo ponto do corpo e com a mesma normal no passo anterior → mesmos impulsos
    const lx = a.m00 * rax + a.m10 * ray + a.m20 * raz; const ly = a.m01 * rax + a.m11 * ray + a.m21 * raz; const lz = a.m02 * rax + a.m12 * ray + a.m22 * raz;
    c.lx = lx; c.ly = ly; c.lz = lz;
    for (const v of a.mv) {
      if (v.b !== b || v.nx * nx + v.ny * ny + v.nz * nz < 0.95) continue;
      const qx = v.lx - lx; const qy = v.ly - ly; const qz = v.lz - lz;
      if (qx * qx + qy * qy + qz * qz < CASA2) { c.jn = v.jn; c.j1 = v.j1; c.j2 = v.j2; break; }
    }
    // ainda com folga, se afastando e sem impulso no passo anterior: não vai encostar neste passo, fica de fora
    if (prof < -AFUNDA6 && vn >= 0 && !c.jn) { nc--; return; }
    prepara6(c);
    a.mn.push(c);
  }

  function chao(a) { // piso: 0, ou -profundidade dentro do buraco (pelo ponto que encosta)
    if (a.esfera) { const y0 = piso(a.px, a.pz); if (a.py - a.r < y0 + FOLGA) contato(a, null, 0, 1, 0, 0, -a.r, 0, 0, 0, 0, a.r - a.py + y0, a.mu, a.e); return; }
    if (a.py - (Math.abs(a.m10) * a.hx + Math.abs(a.m11) * a.hy + Math.abs(a.m12) * a.hz) >= FOLGA) return;
    for (let s = 0; s < 8; s++) {
      const sx = s & 1 ? a.hx : -a.hx; const sy = s & 2 ? a.hy : -a.hy; const sz = s & 4 ? a.hz : -a.hz;
      const oy = a.m10 * sx + a.m11 * sy + a.m12 * sz; const ox = a.m00 * sx + a.m01 * sy + a.m02 * sz; const oz = a.m20 * sx + a.m21 * sy + a.m22 * sz;
      const y0 = piso(a.px + ox, a.pz + oz);
      if (a.py + oy < y0 + FOLGA) contato(a, null, 0, 1, 0, ox, oy, oz, 0, 0, 0, y0 - (a.py + oy), a.mu, a.e);
    }
  }

  // V6: caixa a × caixa b pelos eixos separadores; acorda a se encostou
  function caixas(a, b, mu, e) {
    const m = sat(a, b);
    if (!m) return;
    const nx = O[0]; const ny = O[1]; const nz = O[2];
    acordar(a);
    for (let k = 0; k < m; k++) {
      const x = CT[4 * k]; const y = CT[4 * k + 1]; const z = CT[4 * k + 2];
      contato(a, b, nx, ny, nz, x - a.px, y - a.py, z - a.pz, x - b.px, y - b.py, z - b.pz, -CT[4 * k + 3], mu, e);
    }
  }

  function comFixo(a, f) {
    const dx = a.px - f.px; const dy = a.py - f.py; const dz = a.pz - f.pz;
    const lx = f.m00 * dx + f.m10 * dy + f.m20 * dz; const ly = f.m01 * dx + f.m11 * dy + f.m21 * dz; const lz = f.m02 * dx + f.m12 * dy + f.m22 * dz;
    const lim = a.rb + FOLGA; // longe da caixa do obstáculo (no referencial dela): nada a testar
    if (Math.abs(lx) > f.hx + lim || Math.abs(ly) > f.hy + lim || Math.abs(lz) > f.hz + lim) return;
    if (a.esfera) {
      const p = esferaCaixa(a, f, dx, dy, dz);
      if (p === null) return;
      const nx = O[0]; const ny = O[1]; const nz = O[2];
      acordar(a);
      contato(a, f, nx, ny, nz, -nx * a.r, -ny * a.r, -nz * a.r, dx - nx * a.r, dy - ny * a.r, dz - nz * a.r, p, a.mu, a.e);
      return;
    }
    if (v6) { caixas(a, f, a.mu, a.e); return; }
    // caixa: cantos dela dentro do obstáculo e cantos do obstáculo dentro dela
    for (let s = 0; s < 8; s++) {
      const sx = s & 1 ? a.hx : -a.hx; const sy = s & 2 ? a.hy : -a.hy; const sz = s & 4 ? a.hz : -a.hz;
      const ox = a.m00 * sx + a.m01 * sy + a.m02 * sz; const oy = a.m10 * sx + a.m11 * sy + a.m12 * sz; const oz = a.m20 * sx + a.m21 * sy + a.m22 * sz;
      const p = dentro(f, dx + ox, dy + oy, dz + oz);
      if (p !== null) { acordar(a); contato(a, f, O[0], O[1], O[2], ox, oy, oz, dx + ox, dy + oy, dz + oz, p, a.mu, a.e); }
    }
    for (let s = 0; s < 8; s++) {
      const sx = s & 1 ? f.hx : -f.hx; const sy = s & 2 ? f.hy : -f.hy; const sz = s & 4 ? f.hz : -f.hz;
      const ox = f.m00 * sx + f.m01 * sy + f.m02 * sz; const oy = f.m10 * sx + f.m11 * sy + f.m12 * sz; const oz = f.m20 * sx + f.m21 * sy + f.m22 * sz;
      const p = dentro(a, ox - dx, oy - dy, oz - dz);
      if (p !== null && p > 0) { acordar(a); contato(a, f, -O[0], -O[1], -O[2], ox - dx, oy - dy, oz - dz, ox, oy, oz, p, a.mu, a.e); }
    }
  }

  function par(a, b) { // esfera × esfera (V5: caixa aproximada pela esfera de mesmo volume; V6: caixa é caixa)
    let dx = a.px - b.px; let dy = a.py - b.py; let dz = a.pz - b.pz;
    const rr = a.rl + b.rl;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > (rr + FOLGA) * (rr + FOLGA)) return;
    // quem está parado só acorda se o outro chega mexendo (senão os dois se acordam para sempre)
    if (a.estado === 2 && (b.estado === 1 || b.estado === 0) && mexendo(b)) acordar(a);
    if (b.estado === 2 && (a.estado === 1 || a.estado === 0) && mexendo(a)) acordar(b);
    if (a.estado !== 1) { if (b.estado !== 1) return; const x = a; a = b; b = x; dx = -dx; dy = -dy; dz = -dz; }
    if (v6 && !(a.esfera && b.esfera)) {
      const mu = Math.sqrt(a.mu * b.mu); const e = (a.e + b.e) / 2;
      if (!a.esfera && !b.esfera) { caixas(a, b, mu, e); return; }
      const s = a.esfera ? a : b; const c = a.esfera ? b : a; const g = a.esfera ? 1 : -1; // normal de b para a
      const p = esferaCaixa(s, c, s.px - c.px, s.py - c.py, s.pz - c.pz);
      if (p === null) return;
      const nx = O[0] * g; const ny = O[1] * g; const nz = O[2] * g;
      const x = s.px - O[0] * s.r; const y = s.py - O[1] * s.r; const z = s.pz - O[2] * s.r; // ponto da bola que toca
      contato(a, b, nx, ny, nz, x - a.px, y - a.py, z - a.pz, x - b.px, y - b.py, z - b.pz, p, mu, e);
      return;
    }
    const d = Math.sqrt(d2);
    const nx = d > 1e-9 ? dx / d : 0; const ny = d > 1e-9 ? dy / d : 1; const nz = d > 1e-9 ? dz / d : 0;
    contato(a, b, nx, ny, nz, -nx * a.r, -ny * a.r, -nz * a.r, nx * b.r, ny * b.r, nz * b.r, rr - d, Math.sqrt(a.mu * b.mu), (a.e + b.e) / 2);
  }

  const gravar = (b, k) => {
    const j = (k - b.ka) / SUB; const i = j * 7; const D = b.dados;
    D[i] = b.px; D[i + 1] = b.py; D[i + 2] = b.pz; D[i + 3] = b.qx; D[i + 4] = b.qy; D[i + 5] = b.qz; D[i + 6] = b.qw;
    b.escritas = j + 1;
    if (b.estado === 1) b.n = j + 2; // guarda também a próxima: se dormir antes dela, é a pose de repouso
  };

  for (let k = 0; k <= N; k++) {
    const t = t0 + k * PASSO;
    for (const f of fixos) if (f.movel) trilha(f, t);
    for (const b of corpos) {
      if (b.estado === 0) {
        if (k < b.ka) { if (b.movel) trilha(b, t); continue; }
        if (b.pai) nascer(b, b.pai);
        else {
          porPose(b, b.pose(b.de)); // a física assume da pose do storyboard em "de"
          if (!b.herda || b.temVel) [b.vx, b.vy, b.vz] = b.vel;
          if (!b.herda || b.temGiro) [b.wx, b.wy, b.wz] = b.giro;
        }
        b.estado = 1; b.n = 1;
      }
      if (b.estado === 3) continue;
      while (b.ie < b.emp.length && b.emp[b.ie][0] <= k) { const v = b.emp[b.ie++][1]; b.vx += v[0]; b.vy += v[1]; b.vz += v[2]; acordar(b); }
      if (k % SUB === 0) gravar(b, k);
      if (k >= b.kf) {
        b.estado = 3; b.vf = [b.vx, b.vy, b.vz, b.wx, b.wy, b.wz]; b.fantasma = b.quebra;
        b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
        if (b.quebra) for (const x of corpos) acordar(x); // quem dormia apoiado no que quebrou volta a cair
      }
    }
    if (k === N) break;
    if (k % SUB === 0 && !fixos.some((f) => f.movel) && !corpos.some((b) => b.estado === 0 || b.estado === 1 || (b.estado === 2 && b.ie < b.emp.length))) break; // todos dormindo: o resto é parado

    // gravidade e ar
    for (const b of corpos) {
      b.apoio = 0; b.any = 0;
      if (b.estado !== 1) continue;
      b.vy += g * PASSO;
      b.vx *= AMORTECE_V; b.vy *= AMORTECE_V; b.vz *= AMORTECE_V; b.wx *= AMORTECE_W; b.wy *= AMORTECE_W; b.wz *= AMORTECE_W;
    }
    // contatos: chão, obstáculos e pares (fase larga: ordenado pelo X, varredura)
    nc = 0;
    if (v6) {
      const x = pool; pool = velho; velho = x;
      for (const b of corpos) { const m = b.mv; b.mv = b.mn; b.mn = m; m.length = 0; }
    }
    for (const b of corpos) {
      if (b.estado !== 1 && b.estado !== 2) continue;
      for (const f of fixos) if (b.estado === 1 || (f.movel && mexendo(f))) comFixo(b, f);
      if (b.estado === 1) chao(b);
    }
    for (let i = 1; i < ordem.length; i++) { // inserção: quase ordenado de um passo para o outro
      const x = ordem[i]; const kx = x.px - x.rl;
      let j = i - 1;
      while (j >= 0 && ordem[j].px - ordem[j].rl > kx) { ordem[j + 1] = ordem[j]; j--; }
      ordem[j + 1] = x;
    }
    for (let i = 0; i < ordem.length; i++) {
      const a = ordem[i]; const fim = a.px + a.rl + FOLGA;
      if (a.fantasma) continue; // pedaço que ainda não nasceu e objeto que já quebrou não batem em nada
      for (let j = i + 1; j < ordem.length && ordem[j].px - ordem[j].rl <= fim; j++) {
        const b = ordem[j];
        if (b.fantasma) continue;
        if (a.estado === 1 || b.estado === 1 || (a.estado === 0 && a.movel) || (b.estado === 0 && b.movel)) par(a, b);
      }
    }
    // solver de impulsos sequenciais (atrito de Coulomb e quique); na V6 começa dos impulsos do passo anterior
    if (v6) {
      for (let i = 0; i < nc; i++) { const c = pool[i]; if (c.jn) { aplicar(c, 0, c.jn); aplicar(c, 3, c.j1); aplicar(c, 6, c.j2); } }
      for (let it = 0; it < ITER6; it++) {
        for (let i = 0; i < nc; i++) {
          const c = pool[i];
          let j1 = c.j1 - vDir(c, 3) * c.k1;
          let j2 = c.j2 - vDir(c, 6) * c.k2;
          const lim = c.mu * c.jn;
          const l2 = j1 * j1 + j2 * j2;
          if (l2 > lim * lim) { const s = lim / Math.sqrt(l2); j1 *= s; j2 *= s; }
          aplicar(c, 3, j1 - c.j1); aplicar(c, 6, j2 - c.j2);
          c.j1 = j1; c.j2 = j2;
          const jn = Math.max(0, c.jn + (c.alvo - vDir(c, 0)) * c.kn);
          aplicar(c, 0, jn - c.jn);
          c.jn = jn;
        }
      }
    }
    for (let it = 0; !v6 && it < ITER; it++) { // V5: o solver de antes, byte a byte
      for (let i = 0; i < nc; i++) {
        const c = pool[i];
        vRel(c);
        let j1 = c.j1 - (R[0] * c.t1x + R[1] * c.t1y + R[2] * c.t1z) * c.k1;
        let j2 = c.j2 - (R[0] * c.t2x + R[1] * c.t2y + R[2] * c.t2z) * c.k2;
        const lim = c.mu * c.jn;
        const l2 = j1 * j1 + j2 * j2;
        if (l2 > lim * lim) { const s = lim / Math.sqrt(l2); j1 *= s; j2 *= s; }
        const d1 = j1 - c.j1; const d2 = j2 - c.j2;
        c.j1 = j1; c.j2 = j2;
        impulso(c, d1 * c.t1x + d2 * c.t2x, d1 * c.t1y + d2 * c.t2y, d1 * c.t1z + d2 * c.t2z);
        vRel(c);
        const jn = Math.max(0, c.jn + (c.alvo - (R[0] * c.nx + R[1] * c.ny + R[2] * c.nz)) * c.kn);
        const dn = jn - c.jn;
        c.jn = jn;
        impulso(c, dn * c.nx, dn * c.ny, dn * c.nz);
      }
    }
    // integra, rola, põe para fora do chão e dorme
    for (const b of corpos) {
      if (b.estado !== 1) continue;
      if (b.apoio) { // resistência ao rolamento: a mesma desaceleração na velocidade e no giro (rolando, seguem casados)
        const vn = b.vx * b.anx + b.vy * b.any + b.vz * b.anz; const wn = b.wx * b.anx + b.wy * b.any + b.wz * b.anz;
        const tx = b.vx - vn * b.anx; const ty = b.vy - vn * b.any; const tz = b.vz - vn * b.anz;
        const ux = b.wx - wn * b.anx; const uy = b.wy - wn * b.any; const uz = b.wz - wn * b.anz;
        const d = b.mur * PASSO; const s = Math.sqrt(tx * tx + ty * ty + tz * tz); const sw = Math.sqrt(ux * ux + uy * uy + uz * uz) * b.r;
        const fv = s > d ? 1 - d / s : 0; const fw = sw > d ? 1 - d / sw : 0;
        const fn = wn * (1 - 4 * PASSO); // pião: o giro em volta da normal morre pelo atrito
        b.vx = vn * b.anx + tx * fv; b.vy = vn * b.any + ty * fv; b.vz = vn * b.anz + tz * fv;
        b.wx = fn * b.anx + ux * fw; b.wy = fn * b.any + uy * fw; b.wz = fn * b.anz + uz * fw;
      }
      b.px += b.vx * PASSO; b.py += b.vy * PASSO; b.pz += b.vz * PASSO;
      const { qx, qy, qz, qw, wx, wy, wz } = b; const h = 0.5 * PASSO;
      b.qx += (wx * qw + wy * qz - wz * qy) * h; b.qy += (wy * qw + wz * qx - wx * qz) * h; b.qz += (wz * qw + wx * qy - wy * qx) * h; b.qw -= (wx * qx + wy * qy + wz * qz) * h;
      const l = 1 / Math.sqrt(b.qx * b.qx + b.qy * b.qy + b.qz * b.qz + b.qw * b.qw);
      b.qx *= l; b.qy *= l; b.qz *= l; b.qw *= l;
      matriz(b);
      const baixo = b.esfera ? b.r : Math.abs(b.m10) * b.hx + Math.abs(b.m11) * b.hy + Math.abs(b.m12) * b.hz;
      // chão: projeção exata, nunca atravessa; com buraco, o piso mais fundo sob a caixa (a borda fica com os contatos)
      let y0 = 0;
      if (buraco) {
        const ex = b.esfera ? b.r : Math.abs(b.m00) * b.hx + Math.abs(b.m01) * b.hy + Math.abs(b.m02) * b.hz;
        const ez = b.esfera ? b.r : Math.abs(b.m20) * b.hx + Math.abs(b.m21) * b.hy + Math.abs(b.m22) * b.hz;
        y0 = Math.min(piso(b.px - ex, b.pz - ez), piso(b.px + ex, b.pz - ez), piso(b.px - ex, b.pz + ez), piso(b.px + ex, b.pz + ez), piso(b.px, b.pz));
      }
      if (b.py < baixo + y0) b.py = baixo + y0;
      if (mexendo(b)) b.sono = 0;
      else if (++b.sono >= SONO_PASSOS) { b.estado = 2; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }
    }
  }
  return corpos.map((b) => {
    const n = Math.max(1, Math.min(b.n, b.escritas || 0));
    return { tA: t0 + b.ka * PASSO, n, dados: b.dados.slice(0, n * 7), vf: b.vf || [0, 0, 0, 0, 0, 0] };
  });
}

// V6.10: o pedaço nasce no ponto do pai que acabou de quebrar, com a velocidade dele ali (v + w × r) mais vel/giro locais
function nascer(b, p) {
  const [lx, ly, lz] = b.local;
  const rx = p.m00 * lx + p.m01 * ly + p.m02 * lz; const ry = p.m10 * lx + p.m11 * ly + p.m12 * lz; const rz = p.m20 * lx + p.m21 * ly + p.m22 * lz;
  b.px = p.px + rx; b.py = p.py + ry; b.pz = p.pz + rz; b.qx = p.qx; b.qy = p.qy; b.qz = p.qz; b.qw = p.qw;
  matriz(b);
  const [vx, vy, vz, wx, wy, wz] = p.vf || [0, 0, 0, 0, 0, 0];
  const [ox, oy, oz] = b.vel; const [gx, gy, gz] = b.giro;
  b.vx = vx + wy * rz - wz * ry + p.m00 * ox + p.m01 * oy + p.m02 * oz;
  b.vy = vy + wz * rx - wx * rz + p.m10 * ox + p.m11 * oy + p.m12 * oz;
  b.vz = vz + wx * ry - wy * rx + p.m20 * ox + p.m21 * oy + p.m22 * oz;
  b.wx = wx + p.m00 * gx + p.m01 * gy + p.m02 * gz; b.wy = wy + p.m10 * gx + p.m11 * gy + p.m12 * gz; b.wz = wz + p.m20 * gx + p.m21 * gy + p.m22 * gz;
  b.fantasma = false;
}

// pose interpolada em t (posição em lerp; quatérnio em nlerp pelo caminho curto: a 60 Hz é igual ao slerp a olho
// e dispensa trigonometria). Antes de tA, a primeira amostra; depois da última, a última (parado).
export function amostrar(r, t, out) {
  const u = (t - r.tA) * HZ;
  let j = u > 0 ? Math.floor(u) : 0;
  let f = u > 0 ? u - j : 0;
  if (j >= r.n - 1) { j = r.n - 1; f = 0; }
  const a = r.dados; const i = j * 7; const k = f ? i + 7 : i;
  out[0] = a[i] + (a[k] - a[i]) * f; out[1] = a[i + 1] + (a[k + 1] - a[i + 1]) * f; out[2] = a[i + 2] + (a[k + 2] - a[i + 2]) * f;
  const s = a[i + 3] * a[k + 3] + a[i + 4] * a[k + 4] + a[i + 5] * a[k + 5] + a[i + 6] * a[k + 6] < 0 ? -f : f;
  const x = a[i + 3] * (1 - f) + a[k + 3] * s; const y = a[i + 4] * (1 - f) + a[k + 4] * s; const z = a[i + 5] * (1 - f) + a[k + 5] * s; const w = a[i + 6] * (1 - f) + a[k + 6] * s;
  const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  out[3] = x * l; out[4] = y * l; out[5] = z * l; out[6] = w * l;
  return out;
}

// ---------- V6.10: quebrar em pedaços ----------
// a caixa (meias h) vira n blocos que a enchem: divide sempre o de maior volume, no eixo mais comprido, numa fração
// sorteada pela semente (30–70%). Devolve [{ c: centro relativo ao centro da caixa, h: meias }].
export function dividirCaixa(h, n, rnd) {
  const bs = [{ c: [0, 0, 0], h: h.slice() }];
  while (bs.length < n) {
    let k = 0; let mv = -1;
    bs.forEach((b, i) => { const v = b.h[0] * b.h[1] * b.h[2]; if (v > mv) { mv = v; k = i; } });
    const { c, h: m } = bs[k];
    const e = m[0] >= m[1] && m[0] >= m[2] ? 0 : m[1] >= m[2] ? 1 : 2;
    const a = 2 * m[e] * (0.3 + 0.4 * rnd()); const b = 2 * m[e] - a;
    const c1 = c.slice(); const c2 = c.slice(); const h1 = m.slice(); const h2 = m.slice();
    c1[e] = c[e] - m[e] + a / 2; h1[e] = a / 2;
    c2[e] = c[e] + m[e] - b / 2; h2[e] = b / 2;
    bs.splice(k, 1, { c: c1, h: h1 }, { c: c2, h: h2 });
  }
  return bs;
}

// bloco low-poly: cubo unitário com os 8 cantos chanfrados (faces planas em ±0,5: encosta no chão sem flutuar), 44 triângulos
function geometriaPedaco() {
  const a = 0.5; const b = a - 0.14; const pos = [];
  const tri = (p, q, r) => { // de frente para fora (sólido convexo em volta da origem)
    const ux = q[0] - p[0]; const uy = q[1] - p[1]; const uz = q[2] - p[2]; const vx = r[0] - p[0]; const vy = r[1] - p[1]; const vz = r[2] - p[2];
    const fora = (uy * vz - uz * vy) * (p[0] + q[0] + r[0]) + (uz * vx - ux * vz) * (p[1] + q[1] + r[1]) + (ux * vy - uy * vx) * (p[2] + q[2] + r[2]) > 0;
    pos.push(...p, ...(fora ? q : r), ...(fora ? r : q));
  };
  for (let e = 0; e < 3; e++) {
    for (const s of [-1, 1]) {
      const pt = (u, v) => { const p = [0, 0, 0]; p[e] = s * a; p[(e + 1) % 3] = u; p[(e + 2) % 3] = v; return p; };
      const oct = [pt(b, a), pt(-b, a), pt(-a, b), pt(-a, -b), pt(-b, -a), pt(b, -a), pt(a, -b), pt(a, b)];
      for (let k = 1; k < 7; k++) tri(oct[0], oct[k], oct[k + 1]);
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri([x * b, y * a, z * a], [x * a, y * b, z * a], [x * a, y * a, z * b]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals(); // sem índice: normal por triângulo (facetado)
  return g;
}

// cor de cada pedaço = a cor (material × cor de vértice) com mais área de superfície dentro dele; sem nenhuma, a mais perto
const M4 = new THREE.Matrix4();
const A3 = new THREE.Vector3(); const B3 = new THREE.Vector3(); const C3 = new THREE.Vector3();
const CV = new THREE.Color();
function coresDosPedacos(ent, blocos) {
  ent.holder.updateMatrixWorld(true);
  const inv = ent.holder.matrixWorld.clone().invert();
  const s = ent.escala || 1; const c = ent.centro;
  const malhas = [];
  let total = 0;
  ent.obj.traverseVisible((m) => {
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    const pos = m.geometry?.attributes.position;
    if (!m.isMesh || m.isInstancedMesh || !mat?.color || !pos) return;
    malhas.push([m, mat]); total += Math.floor((m.geometry.index ? m.geometry.index.count : pos.count) / 3);
  });
  const passo = Math.max(1, Math.ceil(total / 20000)); // objeto muito detalhado: amostra os triângulos
  const tris = [];
  for (const [m, mat] of malhas) {
    const g = m.geometry; const pos = g.attributes.position; const col = g.attributes.color; const idx = g.index;
    M4.multiplyMatrices(inv, m.matrixWorld);
    const nt = Math.floor((idx ? idx.count : pos.count) / 3);
    for (let k = 0; k < nt; k += passo) {
      const i0 = idx ? idx.getX(3 * k) : 3 * k; const i1 = idx ? idx.getX(3 * k + 1) : 3 * k + 1; const i2 = idx ? idx.getX(3 * k + 2) : 3 * k + 2;
      A3.fromBufferAttribute(pos, i0).applyMatrix4(M4); B3.fromBufferAttribute(pos, i1).applyMatrix4(M4); C3.fromBufferAttribute(pos, i2).applyMatrix4(M4);
      const ux = B3.x - A3.x; const uy = B3.y - A3.y; const uz = B3.z - A3.z; const vx = C3.x - A3.x; const vy = C3.y - A3.y; const vz = C3.z - A3.z;
      const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
      const cor = mat.color.clone();
      if (col) cor.multiply(CV.setRGB((col.getX(i0) + col.getX(i1) + col.getX(i2)) / 3, (col.getY(i0) + col.getY(i1) + col.getY(i2)) / 3, (col.getZ(i0) + col.getZ(i1) + col.getZ(i2)) / 3));
      tris.push({ x: ((A3.x + B3.x + C3.x) / 3) * s - c.x, y: ((A3.y + B3.y + C3.y) / 3) * s - c.y, z: ((A3.z + B3.z + C3.z) / 3) * s - c.z, a: Math.sqrt(nx * nx + ny * ny + nz * nz), cor, k: cor.getHexString() });
    }
  }
  return blocos.map((b) => {
    const area = new Map(); let perto = null; let dmin = Infinity;
    for (const t of tris) {
      const dx = Math.max(0, Math.abs(t.x - b.c[0]) - b.h[0]); const dy = Math.max(0, Math.abs(t.y - b.c[1]) - b.h[1]); const dz = Math.max(0, Math.abs(t.z - b.c[2]) - b.h[2]);
      const d = dx * dx + dy * dy + dz * dz;
      if (d === 0) { const x = area.get(t.k); if (x) x.a += t.a; else area.set(t.k, { a: t.a, cor: t.cor }); } else if (d < dmin) { dmin = d; perto = t.cor; }
    }
    let melhor = null;
    for (const x of area.values()) if (!melhor || x.a > melhor.a) melhor = x;
    return (melhor ? melhor.cor : perto) || new THREE.Color(0x9e9e9e);
  });
}

// os pedaços de um objeto: uma InstancedMesh (1 desenho) que lê as amostras por t; antes do "em", escondida
function malhaDosPedacos(cena, res, { ent, em, ini, blocos }) {
  const cores = coresDosPedacos(ent, blocos);
  const mesh = new THREE.InstancedMesh(geometriaPedaco(), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), blocos.length);
  mesh.name = `${ent.id}_pedacos`;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cores.forEach((cor, i) => mesh.setColorAt(i, cor));
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.frustumCulled = false; // a esfera envolvente da malha não acompanha os pedaços espalhando
  mesh.visible = false;
  cena.grp.add(mesh);
  const S = new Float64Array(7); const M = new THREE.Matrix4(); const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const e = new THREE.Vector3();
  cena.extras.push((t) => { // escondida, as matrizes também vêm de t (antes do "em", a pose do nascimento): nada fica de outro quadro
    mesh.visible = t >= em;
    blocos.forEach((b, i) => {
      amostrar(res[ini + i], t, S);
      mesh.setMatrixAt(i, M.compose(p.set(S[0], S[1], S[2]), q.set(S[3], S[4], S[5], S[6]), e.set(2 * b.m[0], 2 * b.m[1], 2 * b.m[2])));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return mesh;
}

// ---------- V6.12: física entre cenas ----------
// o objeto da cena i continua o da cena i−1 (mesmo id, asset, params, variante e escala; o de antes com física que
// se mexe, declarada ou herdada, e sem quebrar) se tem "permanece" (num dos dois), "fisica": {"continua": true} ou a
// mesma "pos" declarada (o caso do "mundo"). "fisica": {"continua": false} desliga. "mundo": false na cena corta.
const HERANCA = new WeakMap(); // def da cena → Map(id → { P, vf, fisica }) no fim dela (função pura da definição)
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const dinamica = (o) => !!o.fisica && o.fisica !== 'fixo';
function continua(cenas, i, o) {
  if (i < 1 || cenas[i].mundo === false || !o.id || o.fisica === 'fixo' || o.fisica?.continua === false) return false;
  const a = (cenas[i - 1].objetos || []).find((x) => x.id === o.id);
  if (!a || a.quebrar || a.asset !== o.asset || a.variante !== o.variante || (a.escala || 1) !== (o.escala || 1) || !igual(a.params, o.params)) return false;
  if (!dinamica(a) && !continua(cenas, i - 1, a)) return false;
  return !!(o.permanece || a.permanece || o.fisica?.continua || igual(a.pos, o.pos));
}
function herdar(cena, construir) {
  const { def, ctx } = cena;
  const out = new Map();
  const cenas = ctx.cenas;
  const i = cenas && construir ? cenas.indexOf(def) : -1;
  const pares = i > 0 ? (def.objetos || []).filter((o) => continua(cenas, i, o)) : [];
  if (!pares.length) return out;
  const ant = cenas[i - 1];
  // a cena anterior ainda não foi montada aqui (página nova, exportador em partes): monta só até a física, num
  // palco descartável. Dá os mesmos bytes que a montagem normal, porque a física é função pura da definição.
  if (!HERANCA.has(ant)) construir(ant, { ...ctx, scene: new THREE.Scene(), soFisica: true });
  const fim = HERANCA.get(ant);
  for (const o of pares) if (fim?.has(o.id)) out.set(o.id, fim.get(o.id));
  return out;
}

// ---------- gancho da cena: corpos e obstáculos a partir dos objetos com "fisica" ----------
const AUX = new THREE.Object3D();
const V = new THREE.Vector3();
const EMPURRA = /^push/; // V6.11: empurrando, a caixa do personagem avança até as mãos
const semDe = (id) => [...String(id)].reduce((h, x) => (h * 31 + x.charCodeAt(0)) % 99991, 7);
// construir: o construirCena (vem de cena.js por parâmetro, sem import circular), só para a física entre cenas da V6
export function prepararFisica(cena, poseBase, construir = null) {
  const { def, ents } = cena;
  const v6 = (cena.ctx?.versao ?? 0) >= 6;
  const herdadas = v6 ? herdar(cena, construir) : null;
  const quebra = (o) => v6 && !!o.quebrar;
  const objs = (def.objetos || []).filter((o) => o.fisica || quebra(o) || (v6 && herdadas.has(o.id)));
  if (!objs.some((o) => o.fisica !== 'fixo' || quebra(o))) { if (v6) HERANCA.set(def, new Map()); return null; }
  const T = (v) => tempoAbs(v, def.inicio, def.fim);
  const trilha = (ent) => (t) => { // centro do objeto pela trilha do storyboard em t
    poseBase(cena, ent, t, AUX);
    const q = AUX.quaternion;
    V.copy(ent.centro).applyQuaternion(q).add(AUX.position);
    return [V.x, V.y, V.z, q.x, q.y, q.z, q.w];
  };
  const movel = (ent) => !!(ent.segs.length || ent.def.anim || ent.eventosYaw.length);
  const meia = (ent) => ent.tamanho.map((x) => x / 2);
  const corpo = (o, ent, f, h) => {
    const de = T(f.de ?? def.inicio);
    const s = {
      ent, esfera: f.forma === 'esfera' || (f.forma !== 'caixa' && (ESFERAS.test(o.asset) || o.params?.tipo === 'esfera')),
      meia: meia(ent), massa: f.massa, quique: f.quique, atrito: f.atrito, de: typeof de === 'number' ? Math.max(def.inicio, de) : def.inicio, ate: def.fim,
      vel: f.vel, giro: f.giro && f.giro.map((x) => (x * Math.PI) / 180), empurroes: (f.empurrao || []).map(([t, v]) => [T(t), v]).filter(([t]) => Number.isFinite(t)), pose: trilha(ent), movel: movel(ent),
    };
    // V6.12: continua de onde parou na cena anterior, com a velocidade que tinha
    if (h) Object.assign(s, { de: def.inicio, pose: () => h.P, movel: false, vel: f.vel || h.vf.slice(0, 3), giro: s.giro || h.vf.slice(3) });
    return s;
  };
  const fixos = [];
  const specs = [];
  const quebras = [];
  for (const o of objs) {
    const ent = ents[o.id];
    const em = quebra(o) ? T(o.quebrar.em ?? '+1') : null;
    if (typeof em === 'number' && em < def.fim) { quebras.push({ o, ent, em: Math.max(def.inicio, em) }); continue; }
    if (o.fisica === 'fixo') { fixos.push({ meia: meia(ent), pose: trilha(ent), movel: movel(ent) }); continue; }
    const h = v6 ? herdadas.get(o.id) : null;
    specs.push(corpo(o, ent, o.fisica === true || !o.fisica ? h?.fisica || {} : o.fisica, h));
  }
  // V6.10: quem quebra vira um corpo-pai que some no "em" e N pedaços que nascem dele (até MAX_CORPOS na cena)
  const pecas = [];
  for (const { o, ent, em } of quebras) {
    const q = o.quebrar === true ? {} : o.quebrar;
    const n = Math.min(Math.max(2, Math.round(q.pedacos ?? 12)), ((cena.ctx?.versao>=7)?corpos74(def.fim-def.inicio):MAX_CORPOS) - specs.length - 1);
    const dina = dinamica(o);
    const f = dina ? (o.fisica === true ? {} : o.fisica) : {};
    if (n < 2) { // sem vaga: não quebra
      if (dina) specs.push(corpo(o, ent, f, herdadas.get(o.id)));
      else if (o.fisica === 'fixo') fixos.push({ meia: meia(ent), pose: trilha(ent), movel: movel(ent) });
      continue;
    }
    const pai = corpo(o, ent, f, herdadas.get(o.id));
    if (!dina) Object.assign(pai, { vel: null, giro: null, empurroes: [] }); // parado (ou na trilha) até quebrar
    Object.assign(pai, { de: dina ? Math.min(pai.de, em) : em, ate: em, quebra: true });
    const ip = specs.length;
    specs.push(pai);
    ent.quebraEm = em;
    const rnd = semente(1 + (q.semente ?? semDe(o.id)));
    const blocos = dividirCaixa(pai.meia, n, rnd);
    const vt = 8 * pai.meia[0] * pai.meia[1] * pai.meia[2] || 1;
    const forca = q.forca ?? 1;
    const ini = specs.length;
    for (const b of blocos) {
      const [cx, cy, cz] = b.c; const l = Math.sqrt(cx * cx + cy * cy + cz * cz);
      const k = (forca * (0.6 + 0.6 * rnd())) / (l || 1);
      b.m = b.h.map((x) => x * 0.97); // folga entre os pedaços: nascem sem se sobrepor
      specs.push({
        esfera: false, meia: b.m, massa: Math.max(0.05, ((f.massa ?? 1) * 8 * b.h[0] * b.h[1] * b.h[2]) / vt), quique: 0.15, atrito: 0.8,
        de: em, ate: def.fim, vel: [cx * k, cy * k + forca * 0.5 * rnd(), cz * k], giro: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5].map((x) => x * 4 * forca),
        pose: pai.pose, movel: false, pai: ip, local: b.c,
      });
    }
    pecas.push({ ent, em, ini, blocos });
  }
  // V6.11: personagens são obstáculos que andam (caixa do corpo pela pose do storyboard; a física não mexe neles)
  if (v6 && specs.length) {
    for (const c of def.personagens || []) {
      const ent = ents[c.id];
      if (!ent || c.fisica === false) continue;
      // "virar para a câmera" fica de fora: a câmera ainda não existe na montagem e o corpo é quase simétrico
      const sombra = { ...ent, eventosYaw: ent.eventosYaw.filter((e) => e.alvo !== 'camera') };
      const emp = (ent.camadas || []).flat().filter((sg) => EMPURRA.test(sg.clip || ''));
      const s = ent.escala || 1;
      fixos.push({
        meia: [0.22 * s, 0.62 * s, 0.16 * s], movel: !!(sombra.segs.length || ent.def.anim || sombra.eventosYaw.length || emp.length),
        pose: (t) => {
          poseBase(cena, sombra, t, AUX);
          let fr = 0;
          for (const sg of emp) fr = Math.max(fr, Math.min(1, (t - sg.start) / 0.3, ((sg.end ?? def.fim) - t) / 0.3));
          const q = AUX.quaternion;
          V.set(0, 0.72 * s, 0.22 * s * fr).applyQuaternion(q).add(AUX.position);
          return [V.x, V.y, V.z, q.x, q.y, q.z, q.w];
        },
      });
    }
  }
  const amb = v6 && cena.ctx?.ambienteDe ? cena.ctx.ambienteDe(def) : {};
  const buraco = amb.buraco && !cena.ctx.ehInterno?.(amb.fundo ?? 'campo') && amb.fundo !== 'espaco' ? normalizarBuraco(amb.buraco) : null; // igual ao fundos.js
  const res = simular(specs, fixos, v6 ? { gravidade: def.gravidade, versao: cena.ctx?.versao||6, buraco } : { gravidade: def.gravidade });
  specs.forEach(({ ent, de }, i) => {
    if (!ent) return; // pedaço: desenhado na InstancedMesh do objeto
    const r = res[i]; const h = ent.holder; const S = new Float64Array(7);
    ent.fisica = (t) => {
      if (t < de) return; // antes do "de", o storyboard manda
      amostrar(r, t, S);
      h.quaternion.set(S[3], S[4], S[5], S[6]);
      V.copy(ent.centro).applyQuaternion(h.quaternion);
      h.position.set(S[0] - V.x, S[1] - V.y, S[2] - V.z);
    };
  });
  if (v6) {
    cena.pedacos = cena.ctx.soFisica ? [] : pecas.map((p) => malhaDosPedacos(cena, res, p)); // montagem só da física: sem malha
    const fim = new Map();
    specs.forEach((s, i) => {
      if (!s.ent || s.quebra) return;
      const o = s.ent.def;
      const { massa, quique, atrito } = dinamica(o) && o.fisica !== true ? o.fisica : herdadas.get(o.id)?.fisica || {};
      fim.set(o.id, { P: [...amostrar(res[i], def.fim, new Float64Array(7))], vf: res[i].vf, fisica: { forma: s.esfera ? 'esfera' : 'caixa', massa, quique, atrito } });
    });
    HERANCA.set(def, fim);
  }
  cena.fisica = res;
  return res;
}
