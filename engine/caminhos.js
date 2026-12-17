// Caminhos (V7): quem anda desvia de mesas, móveis, objetos da cena, objetos do detalhamento e dos outros
// personagens. Só "versao" ≥ 7 (V1–V6 iguais). Tudo determinístico: grade fixa, ordem fixa, nenhum sorteio.
//  - pegada: caixa orientada no chão (centro, meias medidas, giro, alturas) de cada coisa sólida (móvel do cômodo,
//    peça do cenário, objeto da cena, objeto do detalhamento) ou círculo (personagem parado);
//  - "para" dentro de um móvel → o fim vai para o lugar livre mais perto, do lado de quem chega ("anda até a mesa"
//    para ao lado da mesa e vira para ela);
//  - linha reta bloqueada → A* numa grade do chão, puxada em linha reta onde dá e arredondada nas curvas:
//    mesmo começo, mesmo fim e mesmos tempos ("de"/"ate"), sempre virado para onde anda;
//  - dois andando que se cruzam: cada um abre um pouco para o seu lado no instante do encontro;
//  - "pos" (de pé) enfiado num móvel/objeto → empurrado para fora.
// Sentado (sit…, drive, lie_down, sleep) não é empurrado do sofá/cadeira/carro; "desviar": false no personagem
// ou no movimento desliga tudo para ele.
// Quem chama (engine/cena.js) monta a cena, e na primeira atualização completa (cenário já aplicado) chama
// rotearCenaV7; o inspetor usa colisoesV7 ("personagem atravessando objeto").

import * as THREE from 'three';

// meio corpo (escala 1): o que conta como "atravessar" (inspetor, empurrar o "pos")
export const RAIO_CORPO = 0.22;
// folga de quem anda até a pegada (centro do corpo): desvia com o ombro livre
export const RAIO_ROTA = 0.34;
// clips em que o personagem está sentado/deitado/dirigindo (fica DENTRO do assento de propósito)
export const SENTA = /^(sit|sentad|drive|lie|sleep|deitad|dormi|ride|pedal|swim|nadar)/;
// voam ou ficam no alto: nunca são obstáculo no chão
const VOA = /aviao|balao|helicoptero|drone|nuvem|passaro|pipa|foguete|satelite|planeta|abelha|borboleta|morcego|ovni|dirigivel|meteoro|asteroide|bolha|estrela|gaivota|pombo|aguia|nave|paraquedas|zepelim|fantasma|mosquito|mosca|^sol$|^lua$/;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- pegadas ----------
// distância com sinal do ponto (x, z) à pegada (negativa dentro)
export function distPegada(o, x, z) {
  const dx = x - o.x; const dz = z - o.z;
  if (o.circ) return Math.hypot(dx, dz) - o.hx;
  const lx = dx * o.c - dz * o.s; const lz = dx * o.s + dz * o.c;
  const qx = Math.abs(lx) - o.hx; const qz = Math.abs(lz) - o.hz;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
}
const pegada = (x, z, hx, hz, giro, y0, y1, extra) => ({ x, z, hx, hz, c: Math.cos(giro), s: Math.sin(giro), giro, y0, y1, ...extra });

// caixa das malhas de "o" no referencial dele → pegada orientada no mundo (giro tirado da matriz do objeto)
const _I = new THREE.Matrix4(); const _M = new THREE.Matrix4(); const _B = new THREE.Box3(); const _BB = new THREE.Box3();
const _V = new THREE.Vector3(); const _S = new THREE.Vector3();
function pegadaDaMatriz(box, M, extra) {
  const e = M.elements;
  const sx = Math.hypot(e[0], e[1], e[2]); const sy = Math.hypot(e[4], e[5], e[6]); const sz = Math.hypot(e[8], e[9], e[10]);
  box.getCenter(_V).applyMatrix4(M); box.getSize(_S);
  if (!sx || !sz || Math.abs(e[1]) > 0.15 * sx || Math.abs(e[9]) > 0.15 * sz) { // inclinado: caixa do mundo, sem giro
    _BB.copy(box).applyMatrix4(M);
    return pegada((_BB.min.x + _BB.max.x) / 2, (_BB.min.z + _BB.max.z) / 2, (_BB.max.x - _BB.min.x) / 2, (_BB.max.z - _BB.min.z) / 2, 0, _BB.min.y, _BB.max.y, extra);
  }
  return pegada(_V.x, _V.z, (_S.x * sx) / 2, (_S.z * sz) / 2, Math.atan2(-e[2], e[0]), _V.y - (_S.y * sy) / 2, _V.y + (_S.y * sy) / 2, extra);
}
export function pegadaDeObjeto(o, extra = {}) {
  o.updateWorldMatrix(true, true);
  _I.copy(o.matrixWorld).invert();
  _B.makeEmpty();
  // peças fundidas em lote ficam invisíveis no lugar e o lote as desenha: contam (igual ao inspetor)
  const andar = (m) => {
    if (!(m.visible || m.userData.lote) || m.userData.ehContorno) return;
    if (m.isMesh && m.geometry?.attributes?.position) {
      if (m.isInstancedMesh) { if (!m.boundingBox) m.computeBoundingBox(); _BB.copy(m.boundingBox); } else { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); _BB.copy(m.geometry.boundingBox); }
      if (!_BB.isEmpty()) _B.union(_BB.applyMatrix4(_M.multiplyMatrices(_I, m.matrixWorld)));
    }
    for (const f of m.children) andar(f);
  };
  andar(o);
  return _B.isEmpty() ? null : pegadaDaMatriz(_B, o.matrixWorld, extra);
}
// sólido no chão? (tapete, rua e piso não; prateleira de parede e luminária do teto também não)
const solida = (p) => p && p.y1 > 0.25 && p.y0 < 1.3 && p.hx * p.hz > 4e-4 && Math.max(p.hx, p.hz) < 20;

// peças do cenário montado (grupo "fundo:…"): móveis do cômodo (e os kits fundidos), bancos, árvores, postes…
export function obstaculosDoFundo(g) {
  if (!g) return [];
  if (g.userData.obstaculosV7) return g.userData.obstaculosV7;
  const lista = [];
  const interno = !!g.userData.ctx?.dim;
  g.updateMatrixWorld(true);
  const add = (p) => { if (solida(p)) lista.push(p); };
  const M = new THREE.Matrix4(); const box = new THREE.Box3();
  const visitar = (o, dentroMovel) => {
    if (o.isLight || o.isCamera || o.isPoints || o.isLine) return;
    const nome = /^cenario:/.test(o.name) ? o.name.slice(8) : null;
    if (nome) { add(pegadaDeObjeto(o, { tipo: 'cenario', nome })); return; }
    if (o.isInstancedMesh) {
      if (!(o.userData.mantemSombra || dentroMovel) || o.count > 4000) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.copy(o.geometry.boundingBox);
      if (box.max.y - box.min.y < 0.25) return; // grama, flores, pedrinhas
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); const p = pegadaDaMatriz(box, M, { tipo: 'cenario', nome: 'peca' }); if (p.hx < 4 && p.hz < 4) add(p); }
      return;
    }
    if (o.isMesh) {
      if (!(o.userData.mantemSombra || dentroMovel)) return;
      const p = pegadaDeObjeto(o, { tipo: 'cenario', nome: 'peca' });
      // fora de casa, malha fundida grande junta coisas espalhadas (a caixa dela cobriria chão livre)
      if (p && (interno || (p.hx < 1.6 && p.hz < 1.6))) add(p);
      return;
    }
    for (const f of o.children) visitar(f, dentroMovel || !!o.userData.mantemSombra);
  };
  for (const f of g.children) visitar(f, false);
  g.userData.obstaculosV7 = lista;
  return lista;
}
// paredes do cômodo (retângulo [x0, z0, x1, z1]) ou null
export function limitesDoFundo(g) {
  const d = g?.userData.ctx?.dim;
  return d ? [-(d.L ?? 10) / 2, -(d.P ?? 10) / 2, (d.L ?? 10) / 2, (d.P ?? 10) / 2] : null;
}
const distLimite = (lim, x, z) => (lim ? Math.min(x - lim[0], lim[2] - x, z - lim[1], lim[3] - z) : Infinity);

// objeto parado da cena (storyboard) → pegada (null se anda, voa, cai com física, fica no alto ou é chato)
export function pegadaDeEnt(e, segurados = new Set()) {
  const d = e.def;
  if (e.tipo !== 'objeto' || segurados.has(d.id) || (d.movimentos || []).length || (d.fisica && d.fisica !== 'fixo') || d.quebrar) return null;
  if (d.anim?.pos || d.anim?.gira || d.anim?.oscila || d.noAr || VOA.test(d.asset || '') || d.desviar === false) return null;
  const c = Math.cos(e.yaw0); const sn = Math.sin(e.yaw0);
  const cx = e.centro?.x ?? 0; const cz = e.centro?.z ?? 0; const cy = e.centro?.y ?? e.tamanho[1] / 2;
  const y0 = e.pos0[1] + cy - e.tamanho[1] / 2;
  const p = pegada(e.pos0[0] + cx * c + cz * sn, e.pos0[2] - cx * sn + cz * c, e.tamanho[0] / 2, e.tamanho[2] / 2, e.yaw0, y0, y0 + e.tamanho[1],
    { tipo: 'objeto', nome: d.id, asset: d.asset, de: d.aparece ?? -Infinity, ate: d.some ?? Infinity });
  return solida(p) ? p : null;
}

// ---------- consultas ----------
function folgaEm(obs, x, z, rs, lim, rLim) {
  let m = Infinity;
  for (let i = 0; i < obs.length; i++) { const d = distPegada(obs[i], x, z) - rs[i]; if (d < m) m = d; }
  if (lim) m = Math.min(m, distLimite(lim, x, z) - rLim);
  return m;
}
function linhaLivre(ax, az, bx, bz, obs, rs, lim, rLim, folga = 0) {
  const L = Math.hypot(bx - ax, bz - az); const n = Math.max(1, Math.ceil(L / 0.05));
  for (let k = 0; k <= n; k++) { const u = k / n; if (folgaEm(obs, ax + (bx - ax) * u, az + (bz - az) * u, rs, lim, rLim) < folga) return false; }
  return true;
}
// lugar livre mais perto de (bx, bz), do lado de quem chega de (ax, az); null se não achar em 3 m
function pontoLivre(bx, bz, ax, az, obs, rs, lim, rLim) {
  let melhor = null;
  for (let d = 0.05, achou = 0; d <= 3 && achou < 3; d += 0.05) {
    const n = Math.max(12, Math.round((2 * Math.PI * d) / 0.05));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2; const x = bx + Math.sin(a) * d; const z = bz + Math.cos(a) * d;
      if (folgaEm(obs, x, z, rs, lim, rLim) < 0) continue;
      const nota = d + 0.35 * Math.hypot(x - ax, z - az);
      if (!melhor || nota < melhor[2] - 1e-9) melhor = [x, z, nota];
    }
    if (melhor) achou++; // mais dois anéis para o lado de quem chega poder ganhar
  }
  return melhor ? [melhor[0], melhor[1]] : null;
}

// fila de prioridade (heap binário) para o A*
class Heap {
  constructor() { this.k = []; this.v = []; }
  get n() { return this.k.length; }
  push(v, k) { const K = this.k; const V = this.v; let i = K.length; K.push(k); V.push(v); while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() {
    const K = this.k; const V = this.v; const top = V[0]; const k = K.pop(); const v = V.pop();
    if (K.length) {
      let i = 0; const n = K.length;
      for (;;) { const l = 2 * i + 1; const r = l + 1; let m = i; let km = k; if (l < n && K[l] < km) { m = l; km = K[l]; } if (r < n && K[r] < km) { m = r; } if (m === i) break; K[i] = K[m]; V[i] = V[m]; i = m; }
      K[i] = k; V[i] = v;
    }
    return top;
  }
}

// A* na grade do chão (8 vizinhos, sem cortar quina), com custo maior colado nos móveis; devolve pontos [x, z]
function aEstrela(ax, az, bx, bz, obs, rs, lim, rLim, area) {
  let [x0, z0, x1, z1] = area;
  let cel = 0.12;
  while (((x1 - x0) / cel + 1) * ((z1 - z0) / cel + 1) > 70000) cel *= 1.25;
  const nx = Math.max(2, Math.ceil((x1 - x0) / cel) + 1); const nz = Math.max(2, Math.ceil((z1 - z0) / cel) + 1);
  const folga = new Float32Array(nx * nz);
  const perto = obs.map((o, i) => i).filter((i) => { const o = obs[i]; const r = Math.hypot(o.hx, o.hz) + rs[i] + 1; return o.x > x0 - r && o.x < x1 + r && o.z > z0 - r && o.z < z1 + r; });
  const obsP = perto.map((i) => obs[i]); const rsP = perto.map((i) => rs[i]);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) folga[j * nx + i] = folgaEm(obsP, x0 + i * cel, z0 + j * cel, rsP, lim, rLim);
  const celDe = (x, z) => [clamp(Math.round((x - x0) / cel), 0, nx - 1), clamp(Math.round((z - z0) / cel), 0, nz - 1)];
  // começo/fim colados num móvel: sai pela célula livre mais perto (busca em largura)
  const livreMaisPerto = (ci, cj) => {
    if (folga[cj * nx + ci] >= 0) return cj * nx + ci;
    const visto = new Uint8Array(nx * nz); const fila = [cj * nx + ci]; visto[fila[0]] = 1;
    for (let h = 0; h < fila.length && h < 4000; h++) {
      const id = fila[h]; if (folga[id] >= 0) return id;
      const i = id % nx; const j = (id - i) / nx;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di; const b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= nz) continue; const q = b * nx + a; if (!visto[q]) { visto[q] = 1; fila.push(q); } }
    }
    return -1;
  };
  const ini = livreMaisPerto(...celDe(ax, az)); const fim = livreMaisPerto(...celDe(bx, bz));
  if (ini < 0 || fim < 0) return null;
  const fi = fim % nx; const fj = (fim - fi) / nx;
  const g = new Float32Array(nx * nz).fill(Infinity); const de = new Int32Array(nx * nz).fill(-1); const fechado = new Uint8Array(nx * nz);
  const h = (i, j) => { const dx = Math.abs(i - fi); const dz = Math.abs(j - fj); return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * cel; };
  const heap = new Heap(); g[ini] = 0; heap.push(ini, h(ini % nx, (ini - (ini % nx)) / nx));
  const VIZ = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.n) {
    const id = heap.pop(); if (fechado[id]) continue; fechado[id] = 1;
    if (id === fim) break;
    const i = id % nx; const j = (id - i) / nx;
    for (const [di, dj, c] of VIZ) {
      const a = i + di; const b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const q = b * nx + a; if (fechado[q] || folga[q] < 0) continue;
      if (di && dj && (folga[j * nx + a] < 0 || folga[b * nx + i] < 0)) continue;
      // colado no móvel custa mais (até 2,5×): o caminho passa com folga quando há espaço
      const custo = c * cel * (1 + 1.5 * clamp((0.3 - folga[q]) / 0.3, 0, 1));
      const ng = g[id] + custo;
      if (ng < g[q] - 1e-9) { g[q] = ng; de[q] = id; heap.push(q, ng + h(a, b)); }
    }
  }
  if (!fechado[fim]) return null;
  const cel2 = []; for (let id = fim; id >= 0; id = de[id]) cel2.push(id);
  cel2.reverse();
  return [[ax, az], ...cel2.map((id) => { const i = id % nx; return [x0 + i * cel, z0 + ((id - i) / nx) * cel]; }), [bx, bz]];
}
// puxa o caminho em linha reta onde a visão é livre (com um pouco mais de folga, se der)
function puxar(pts, obs, rs, lim, rLim) {
  const r = [pts[0]]; let i = 0;
  while (i < pts.length - 1) {
    const longe = (folga) => { let j = pts.length - 1; for (; j > i + 1; j--) if (linhaLivre(pts[i][0], pts[i][1], pts[j][0], pts[j][1], obs, rs, lim, rLim, folga)) break; return j; };
    let j = longe(0.06);
    if (j === i + 1) j = longe(0);
    r.push(pts[j]); i = j;
  }
  return r;
}
// arredonda as quinas (Chaikin) enquanto continuar livre; sempre com o começo e o fim exatos
function arredondar(pts, obs, rs, lim, rLim) {
  let melhor = pts;
  let cur = pts;
  for (let it = 0; it < 4 && cur.length > 2; it++) {
    const n = [cur[0]];
    for (let k = 0; k < cur.length - 1; k++) {
      const a = cur[k]; const b = cur[k + 1];
      const q = [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]; const r = [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75];
      if (k > 0) n.push(q);
      if (k < cur.length - 2) n.push(r);
    }
    n.push(cur[cur.length - 1]);
    let ok = true;
    for (let k = 0; k < n.length - 1 && ok; k++) ok = linhaLivre(n[k][0], n[k][1], n[k + 1][0], n[k + 1][1], obs, rs, lim, rLim, 0);
    if (!ok) break;
    melhor = cur = n;
  }
  return melhor;
}
// polilinha [x, y, z] com parâmetro de comprimento (o mesmo formato do spline de engine/util.js: em(f), comprimento)
export function polilinhaSp(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  const L = cum[cum.length - 1];
  return {
    comprimento: L, pts, rota: true,
    em(f) {
      const s = clamp(f, 0, 1) * L;
      let lo = 0; let hi = pts.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m; else hi = m; }
      const d = cum[hi] - cum[lo]; const u = d > 1e-9 ? (s - cum[lo]) / d : 0; const a = pts[lo]; const b = pts[hi];
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    },
  };
}

// ---------- a cena inteira ----------
const sentadoEm = (def, t) => !!def.assento || (def.acoes || []).some((a) => SENTA.test(a.clip || '') && (a.de ?? -Infinity) <= t + 1e-3 && t < (a.ate ?? Infinity));
const vaiSentar = (def, t) => (def.acoes || []).some((a) => SENTA.test(a.clip || '') && Math.abs((a.de ?? -Infinity) - t) < 1.2);
const grandeDemais = (o) => !o.circ && o.hx > 2.5 && o.hz > 2.5; // casa, palco, arquibancada: entra/sobe de propósito

// V7.2 (assets/scenery/v72_casas.js): userData.pegadasV7 = [{x,z,hx,hz,giro,y0,y1,nome}] no espaço do modelo; aqui vão
// para o mundo com a posição e o giro iniciais da entidade (o holder pode ainda não estar no lugar)
const _MH = new THREE.Matrix4(); const _MO = new THREE.Matrix4(); const _P = new THREE.Vector3(); const _Q = new THREE.Quaternion(); const _EY = new THREE.Vector3(0, 1, 0);
function pegadasPorDentro(e) {
  let alvo = null;
  e.holder?.traverse?.((o) => { if (!alvo && o.userData?.pegadasV7?.length) alvo = o; });
  if (!alvo) return null;
  e.holder.updateWorldMatrix(true, true);
  _MO.copy(e.holder.matrixWorld).invert().multiply(alvo.matrixWorld); // modelo → holder
  _MH.compose(_P.set(e.pos0[0], e.pos0[1], e.pos0[2]), _Q.setFromAxisAngle(_EY, e.yaw0), e.holder.scale).multiply(_MO); // → mundo
  const m = _MH.elements; const k = Math.hypot(m[0], m[1], m[2]) || 1; const ky = Math.hypot(m[4], m[5], m[6]) || 1;
  const giro = Math.atan2(-m[2], m[0]);
  return alvo.userData.pegadasV7.map((q) => {
    _P.set(q.x, 0, q.z).applyMatrix4(_MH);
    return pegada(_P.x, _P.z, q.hx * k, q.hz * k, giro + (q.giro || 0), m[13] + q.y0 * ky, m[13] + q.y1 * ky, { tipo: 'objeto', nome: q.nome || 'casa' });
  }).filter(solida);
}

// pegadas fixas da cena: cenário (grupo do fundo) + objetos parados do storyboard + objetos do detalhamento
export function obstaculosEstaticos(cena, fundo = null) {
  const segurados = new Set((cena.def.personagens || []).flatMap((c) => [].concat(c.segura || []).map((s) => s?.objeto)));
  const lista = [...obstaculosDoFundo(fundo)];
  for (const e of Object.values(cena.ents)) {
    const p = pegadaDeEnt(e, segurados); if (!p) continue;
    const pv = pegadasPorDentro(e); // V7.2: casa/prédio por dentro dá paredes, móveis e o vão da porta no lugar da caixa
    if (pv) lista.push(...pv.map((q) => ({ ...q, de: p.de, ate: p.ate }))); else lista.push(p);
  }
  const det = cena.grp?.children.find((o) => o.name === 'detalhes');
  if (det) for (const o of det.children) if (o.userData.secundario && !o.isInstancedMesh) { const p = pegadaDeObjeto(o, { tipo: 'detalhe', nome: o.userData.asset || o.name || 'detalhe' }); if (solida(p)) lista.push(p); }
  return lista;
}

// raios do personagem (escala da altura)
const raiosDe = (ent) => { const s = ent.escala || 1; return { corpo: RAIO_CORPO * s, rota: RAIO_ROTA * s }; };
const alto = (p) => Math.abs(p[1] || 0) > 0.3;

// calcula as rotas de todos os personagens da cena. op: { fundo, refazer(ent), trajeto(ent, t) }
// Grava em cada personagem ent.rotasV7 (por movimento: { b, sp, olha }) e, se empurrado, ent.pos0.
export function rotearCenaV7(cena, { fundo = null, refazer, trajeto }) {
  const estat = obstaculosEstaticos(cena, fundo);
  const lim = limitesDoFundo(fundo);
  const chars = Object.values(cena.ents).filter((e) => e.tipo === 'personagem' && e.def.desviar !== false);
  const ini = cena.def.inicio ?? 0; const fim = cena.def.fim ?? ini + 5;
  const ativo = (o, de, ate) => (o.de ?? -Infinity) < ate && (o.ate ?? Infinity) > de;
  const rel = { empurrados: [], fins: [], rotas: [], desvios: [] };

  // 1) "pos" de pé enfiado num móvel/objeto: empurra para o lugar livre mais perto
  const todos = Object.values(cena.ents);
  const meio = lim ? [(lim[0] + lim[2]) / 2, (lim[1] + lim[3]) / 2] : [todos.reduce((a, e) => a + e.pos0[0], 0) / todos.length, todos.reduce((a, e) => a + e.pos0[2], 0) / todos.length];
  for (const C of chars) {
    const r = raiosDe(C); const p = C.pos0;
    if (alto(p) || sentadoEm(C.def, ini)) continue;
    const obs = estat.filter((o) => ativo(o, ini, ini + 0.1) && !grandeDemais(o) && !(o.y1 <= (p[1] || 0) + 0.05));
    const dentro = obs.filter((o) => distPegada(o, p[0], p[2]) < r.corpo);
    if (!dentro.length) continue;
    // sai pela frente do móvel: o lado virado para o meio do cômodo (ou da cena), nunca a fresta entre ele e a parede
    const q = pontoLivre(p[0], p[2], meio[0], meio[1], obs, obs.map(() => r.rota), lim, r.rota);
    if (!q) continue;
    rel.empurrados.push({ id: C.def.id, de: [p[0], p[2]], para: q, objetos: dentro.map((o) => o.nome) });
    C.pos0 = [q[0], p[1], q[1]];
    refazer(C);
  }

  // personagem parado em [de, ate] vira obstáculo (círculo) para os outros
  const paradoEm = (D, de, ate) => {
    const a = trajeto(D, de); const b = trajeto(D, (de + ate) / 2); const c = trajeto(D, ate);
    if (Math.hypot(b.x - a.x, b.z - a.z) > 0.05 || Math.hypot(c.x - a.x, c.z - a.z) > 0.05) return null;
    return { x: a.x, z: a.z, hx: raiosDe(D).corpo, hz: 0, circ: true, c: 1, s: 0, y0: 0, y1: 1.7, tipo: 'personagem', nome: D.def.id };
  };

  // 2) cada movimento em linha reta: fim livre e desvio dos obstáculos
  for (const C of chars) {
    const r = raiosDe(C);
    C.rotasV7 = [];
    for (let i = 0; i < C.segs.length; i++) {
      const sg = C.segs[i]; const m = sg.m;
      if (sg.sp || sg.altura || m.desviar === false || alto(sg.a) || alto(sg.b) || sg.len < 0.05) continue;
      const [ax, , az] = sg.a; let [bx, by, bz] = sg.b;
      const outros = chars.filter((D) => D !== C).map((D) => paradoEm(D, m.de, m.ate)).filter(Boolean);
      const obs = [...estat.filter((o) => ativo(o, m.de, m.ate) && !(o.y1 <= (sg.a[1] || 0) + 0.05)), ...outros];
      // fim dentro de algo (e não vai sentar ali, nem entrar numa casa/palco): lugar livre na frente, do lado de quem chega
      const senta = vaiSentar(C.def, m.ate);
      let olha = null;
      const noFim = obs.filter((o) => distPegada(o, bx, bz) < r.corpo && !grandeDemais(o));
      if (noFim.length && !senta) {
        const rsF = obs.map(() => r.rota);
        const q = pontoLivre(bx, bz, ax, az, obs, rsF, lim, Math.min(r.rota, Math.max(0.05, distLimite(lim, bx, bz))));
        if (q) {
          rel.fins.push({ id: C.def.id, de: [bx, bz], para: q, objetos: noFim.map((o) => o.nome) });
          olha = Math.atan2(bx - q[0], bz - q[1]); // chegou: vira para o que foi buscar
          bx = q[0]; bz = q[1];
        }
      }
      // folga de cada pegada neste trecho: quem começa/termina colado num móvel sai/chega rente a ele;
      // quem está dentro (sentado no sofá, dentro da casa) ignora aquela pegada
      const rs = obs.map((o) => {
        const da = distPegada(o, ax, az); const db = distPegada(o, bx, bz);
        if (da < r.corpo * 0.5 || db < r.corpo * 0.5) return -Infinity;
        return Math.min(r.rota, Math.max(r.corpo * 0.5, Math.min(da, db) - 0.01));
      });
      const obsT = obs.filter((o, k) => rs[k] > -Infinity); const rsT = rs.filter((x) => x > -Infinity);
      const rLim = lim ? Math.max(0.05, Math.min(r.rota, distLimite(lim, ax, az) - 0.01, distLimite(lim, bx, bz) - 0.01)) : 0;
      (C.trechosV7 ||= [])[i] = { obs: obsT, rs: rsT.map((x) => Math.min(x, r.corpo)), rLim: Math.min(rLim, 0.05) }; // para o desvio do passo 3
      let pts = null;
      if (!linhaLivre(ax, az, bx, bz, obsT, rsT, lim, rLim, 0)) {
        const L = Math.hypot(bx - ax, bz - az);
        for (const marg of [3, 7]) {
          const area = lim ? lim.slice() : [Math.min(ax, bx) - marg - L * 0.2, Math.min(az, bz) - marg - L * 0.2, Math.max(ax, bx) + marg + L * 0.2, Math.max(az, bz) + marg + L * 0.2];
          const bruto = aEstrela(ax, az, bx, bz, obsT, rsT, lim, rLim, area);
          if (bruto) { pts = arredondar(puxar(bruto, obsT, rsT, lim, rLim), obsT, rsT, lim, rLim); break; }
          if (lim) break;
        }
        if (pts) rel.rotas.push({ id: C.def.id, de: m.de, pontos: pts.length });
      }
      if (!pts && !olha) continue;
      const y0 = sg.a[1]; const y1 = by;
      const p3 = (pts || [[ax, az], [bx, bz]]).map(([x, z], k, l) => [x, y0 + (y1 - y0) * (k / Math.max(1, l.length - 1)), z]);
      C.rotasV7[i] = { b: [bx, by, bz], sp: pts ? polilinhaSp(p3) : null, olha };
      refazer(C);
    }
  }

  // 3) dois andando que se cruzam (ou um andando onde o outro chega): cada um abre para o seu lado no encontro
  const movendo = (C, t) => C.segs.some((s) => s.len > 0.05 && s.m.de < t && t < s.m.ate);
  for (let passada = 0; passada < 3; passada++) {
    let mexeu = false;
    for (let i = 0; i < chars.length; i++) {
      for (let j = i + 1; j < chars.length; j++) {
        const A = chars[i]; const Bc = chars[j];
        const lim2 = raiosDe(A).corpo + raiosDe(Bc).corpo + 0.22;
        // pior instante de cada encontro
        let pior = null;
        for (let t = ini; t <= fim + 1e-6; t += 0.05) {
          const ma = movendo(A, t); const mb = movendo(Bc, t);
          if (!ma && !mb) continue;
          if (sentadoEm(A.def, t) || sentadoEm(Bc.def, t)) continue;
          const pa = trajeto(A, t); const pb = trajeto(Bc, t);
          const d = Math.hypot(pa.x - pb.x, pa.z - pb.z);
          if (d < lim2 && (!pior || d < pior.d)) pior = { t, d, ma, mb, pa, pb };
        }
        if (!pior) continue;
        const quem = [pior.ma && A, pior.mb && Bc].filter(Boolean);
        const falta = (lim2 + 0.05 - pior.d) / quem.length;
        for (const E of quem) {
          const outro = E === A ? pior.pb : pior.pa; const eu = E === A ? pior.pa : pior.pb;
          if (desviarNoTempo(E, pior.t, falta, outro, eu, { refazer, trajeto, estat, lim })) { mexeu = true; rel.desvios.push({ id: E.def.id, t: +pior.t.toFixed(2), m: +falta.toFixed(2) }); }
        }
      }
    }
    if (!mexeu) break;
  }
  return rel;
}

// abre o caminho de E para o lado (longe de "outro") em volta do instante tc, sem mudar começo, fim e tempos
function desviarNoTempo(E, tc, amp, outro, eu, { refazer, trajeto, estat, lim }) {
  const i = E.segs.findIndex((s) => s.len > 0.05 && s.m.de < tc && tc < s.m.ate);
  if (i < 0) return false;
  const sg = E.segs[i]; const m = sg.m; const dur = m.ate - m.de;
  // polilinha atual do trecho (reta, rota ou caminho curvo), densa
  const base = [];
  const n0 = Math.max(8, Math.ceil(sg.len / 0.08));
  for (let k = 0; k <= n0; k++) base.push(sg.sp ? sg.sp.em(k / n0) : [sg.a[0] + (sg.b[0] - sg.a[0]) * (k / n0), sg.a[1] + (sg.b[1] - sg.a[1]) * (k / n0), sg.a[2] + (sg.b[2] - sg.a[2]) * (k / n0)]);
  // instante em que passa por cada ponto (inverso da curva de velocidade)
  const inv = (f) => { let lo = 0; let hi = 1; for (let it = 0; it < 24; it++) { const md = (lo + hi) / 2; if (sg.ease(md) < f) lo = md; else hi = md; } return m.de + ((lo + hi) / 2) * dur; };
  const a = trajeto(E, Math.max(m.de, tc - 0.06)); const b = trajeto(E, Math.min(m.ate, tc + 0.06));
  let dx = b.x - a.x; let dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  let nx = -dz; let nz = dx; // perpendicular; o lado é o que se afasta do outro (de frente: cada um pela sua direita)
  const lado = (eu.x - outro.x) * nx + (eu.z - outro.z) * nz;
  if (lado < -0.02 || (Math.abs(lado) <= 0.02 && (nx * dz - nz * dx) > 0)) { nx = -nx; nz = -nz; }
  const vel = sg.len / Math.max(0.05, dur);
  const w = clamp(Math.max(1.4, amp * 5) / Math.max(0.3, vel), 0.35, dur / 2);
  const wl = Math.min(w, tc - m.de); const wr = Math.min(w, m.ate - tc);
  const peso = (t) => { const x = t < tc ? (tc - t) / Math.max(1e-3, wl) : (t - tc) / Math.max(1e-3, wr); return x >= 1 ? 0 : Math.cos((x * Math.PI) / 2) ** 2; };
  // obstáculos do trecho (passo 2); no desvio basta não entrar no corpo
  const tr = E.trechosV7?.[i];
  const obs = tr ? tr.obs : estat; const rs = tr ? tr.rs : obs.map(() => raiosDe(E).corpo); const rLim = tr ? tr.rLim : 0.05;
  for (const sinal of [1, -1]) {
    const pts = base.map((p, k) => { const w2 = peso(inv(k / n0)) * amp * sinal; return [p[0] + nx * w2, p[1], p[2] + nz * w2]; });
    let ok = true;
    for (let k = 0; k < pts.length - 1 && ok; k++) ok = linhaLivre(pts[k][0], pts[k][2], pts[k + 1][0], pts[k + 1][2], obs, rs, lim, rLim, -0.02);
    if (!ok) continue;
    const ant = E.rotasV7?.[i] || {};
    (E.rotasV7 ||= [])[i] = { ...ant, b: sg.b.slice(), sp: polilinhaSp(pts), olha: ant.olha ?? null };
    refazer(E);
    return true;
  }
  return false;
}

// ---------- conferência (inspetor): personagem atravessando objeto ----------
// tempos: instantes a conferir; trajeto(ent, t) da cena. Devolve [{ personagem, objeto, t, fundo }]
// Não conta: sentado (sit…, drive, lie_down…) dentro do assento, objeto segurado, objeto que anda/voa,
// personagem no alto (em cima de algo), casa/palco grandes (entra de propósito).
export function colisoesV7(cena, tempos, { fundo = null, trajeto } = {}) {
  const estat = obstaculosEstaticos(cena, fundo).filter((o) => !grandeDemais(o));
  const chars = Object.values(cena.ents).filter((e) => e.tipo === 'personagem' && e.holder?.visible !== false);
  const achou = new Map();
  // o assento de quem senta/deita na cena (sofá, cama, cadeira) é dele: chegar, sentar e levantar ali não é atravessar
  const assentos = chars.map((C) => (C.def.acoes || []).filter((a) => SENTA.test(a.clip || '')).map((a) => trajeto(C, Math.max(a.de ?? 0, cena.def.inicio ?? 0) + 1e-3)));
  const ehAssento = (k, o) => assentos[k].some((q) => distPegada(o, q.x, q.z) < 0.05);
  for (const t of tempos) {
    const pos = chars.map((C) => trajeto(C, t));
    chars.forEach((C, k) => {
      const p = pos[k]; const r = raiosDe(C).corpo * 0.8;
      if (alto([0, p.y]) || sentadoEm(C.def, t) || C.def.desviar === false) return;
      for (const o of estat) {
        if ((o.de ?? -Infinity) > t || (o.ate ?? Infinity) <= t || o.y1 <= (p.y || 0) + 0.05) continue;
        const d = distPegada(o, p.x, p.z);
        if (d >= r || ehAssento(k, o)) continue;
        const chave = `${C.def.id}|${o.nome}`;
        if (!achou.has(chave)) achou.set(chave, { personagem: C.def.id, objeto: o.nome, tipo: o.tipo, t: +t.toFixed(2), entra: +(r - d).toFixed(2) });
      }
      for (let j = k + 1; j < chars.length; j++) {
        const D = chars[j]; const q = pos[j];
        if (sentadoEm(D.def, t) || alto([0, q.y]) || D.def.desviar === false) continue;
        const d = Math.hypot(p.x - q.x, p.z - q.z);
        if (d >= (raiosDe(C).corpo + raiosDe(D).corpo) * 0.75) continue;
        const chave = `${C.def.id}|${D.def.id}`;
        if (!achou.has(chave)) achou.set(chave, { personagem: C.def.id, objeto: D.def.id, tipo: 'personagem', t: +t.toFixed(2) });
      }
    });
  }
  return [...achou.values()];
}
// problema do inspetor a partir de um achado
export function avisoColisaoV7(c) {
  const o = c.tipo === 'personagem' ? `o personagem "${c.objeto}"` : c.tipo === 'objeto' ? `"${c.objeto}"` : `o móvel/peça do cenário "${c.objeto}"`;
  return { tipo: 'atravessa_objeto', t: c.t, msg: `personagem atravessando objeto: "${c.personagem}" atravessa ${o} → mude "para"/"pos" ou o lugar do objeto (na V7 quem anda desvia sozinho; "desviar": false desliga).` };
}

// ---------- validador: "pos" de pé dentro de um móvel/objeto (sem montar a cena) ----------
// cenas: storyboard expandido; caixaAsset(o) → { centro: Vector3, tamanho: [x,y,z] } do objeto já escalado (ou null);
// pegadasFundo(nome) → pegadas do cenário (ou []). Devolve textos de aviso.
export function avisosPosV7(cenas, { caixaAsset, pegadasFundo = () => [], fundoDe = (c) => c.ambiente?.fundo }) {
  const avisos = [];
  cenas.forEach((c, i) => {
    const objs = [];
    const segurados = new Set((c.personagens || []).flatMap((p) => [].concat(p.segura || []).map((s) => s?.objeto)));
    for (const o of c.objetos || []) {
      const cx = caixaAsset(o); if (!cx) continue;
      const pos = o.pos || [0, 0]; const p3 = pos.length === 3 ? pos : [pos[0], 0, pos[1]];
      const e = { tipo: 'objeto', def: o, escala: o.escala || 1, yaw0: ((o.giro || 0) * Math.PI) / 180, pos0: p3, centro: cx.centro, tamanho: cx.tamanho };
      const p = pegadaDeEnt(e, segurados); if (p && !grandeDemais(p)) objs.push(p);
    }
    const fundo = fundoDe(c);
    if ((c.personagens || []).some((p) => p.pos)) for (const p of pegadasFundo(fundo) || []) if (solida(p) && !grandeDemais(p)) objs.push(p);
    for (const p of c.personagens || []) {
      if (!p.pos || p.desviar === false || sentadoEm(p, c.inicio ?? 0)) continue;
      const p3 = p.pos.length === 3 ? p.pos : [p.pos[0], 0, p.pos[1]];
      if (alto(p3)) continue;
      const dentro = objs.filter((o) => (o.de ?? -Infinity) <= (c.inicio ?? 0) && distPegada(o, p3[0], p3[2]) < RAIO_CORPO && !(o.y1 <= p3[1] + 0.05));
      if (dentro.length) avisos.push(`cena ${i + 1} (${c.inicio ?? 0}s): "${p.id}" está de pé dentro de ${dentro.map((o) => `"${o.nome}"`).join(', ')} → mude "pos" (na V7 ele é empurrado para fora sozinho).`);
    }
  });
  return avisos;
}
// pegadas dos móveis dos cômodos citados (monta cada cômodo fora da tela; só o validador usa, em Node, com um
// "document" de mentira já posto por ele). Cenário aberto não entra (a vida e as rotas do mundo cuidam dele).
export async function pegadasDosFundosV7(nomes) {
  const F = await import('./fundos.js');
  const lista = [...new Set(nomes.filter((n) => n && F.INTERNOS.has(n)))];
  const r = {};
  if (!lista.length) return r;
  const scene = new THREE.Scene();
  const env = { sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight() };
  const f = F.criarFundos(scene, { lotes: false });
  for (const fundo of lista) {
    try { f.aplicar(env, { fundo, v3: true, v4: true, v5: true, v6: true, v7: true, horario: 'dia', clima: 'limpo' }); r[fundo] = obstaculosDoFundo(scene.children.find((o) => o.visible && o.name?.startsWith('fundo:'))); } catch { r[fundo] = []; }
  }
  return r;
}
