// V7.2 — DESEMPATE DE FACES COPLANARES (z-fighting). Duas malhas com faces no mesmo plano, viradas para o mesmo lado e
// sobrepostas, "piscam" no vídeo (o depth não sabe qual desenhar). Aqui:
//   paresCoplanares(malhas)  acha esses pares (a auditoria tools/auditar-objetos.mjs usa a mesma conta);
//   desempatar(grupo)        estica a MENOR malha de cada par alguns milímetros para fora no eixo da face (o detalhe
//                            menor ganha: porta na parede, faixa no campo, pilar na laje). Placas sem espessura andam
//                            para o lado que olham. Só mexe em posição/escala da malha (nunca na geometria, que pode
//                            ser compartilhada ou animada).
//   desempatarArquivo(...)   liga o desempate nos ids que um arquivo de cenário registrou, SÓ no caminho V7
//                            (versaoDoCenario() >= 7): V1–V6 seguem idênticos, pixel a pixel.
import * as THREE from 'three';
import { SCENERY, versaoDoCenario } from './kit.js';

const DEPURA = typeof process !== 'undefined' && process.env?.DESEMPATE_DEPURA;
const T1 = new THREE.Vector3(); const T2 = new THREE.Vector3(); const N = new THREE.Vector3();
const V = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
export const visivel = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
export const ladoDuplo = (m) => (Array.isArray(m.material) ? m.material : [m.material]).some((x) => x && x.side === THREE.DoubleSide);
export function triangulos(m, cada) {
  const g = m.geometry; const P = g.attributes.position; if (!P) return;
  const idx = g.index; const n = idx ? idx.count : P.count;
  const ini = g.drawRange?.start || 0; const fim = Math.min(n, ini + (Number.isFinite(g.drawRange?.count) ? g.drawRange.count : n));
  for (let i = ini; i + 2 < fim; i += 3) {
    for (let k = 0; k < 3; k++) V[k].fromBufferAttribute(P, idx ? idx.getX(i + k) : i + k);
    cada(V[0], V[1], V[2], i);
  }
}

// área da interseção de dois triângulos coplanares (2D), por recorte de polígono convexo
function areaPoli(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i]; const r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }
function recortar(sujeito, recorte) {
  let saida = sujeito;
  const s = Math.sign(areaPoli(recorte)) || 1;
  for (let i = 0; i < recorte.length && saida.length; i++) {
    const a = recorte[i]; const b = recorte[(i + 1) % recorte.length];
    const dentro = (p) => s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) > 1e-12;
    const ent = saida; saida = [];
    for (let j = 0; j < ent.length; j++) {
      const P = ent[j]; const Q = ent[(j + 1) % ent.length];
      const dp = dentro(P); const dq = dentro(Q);
      if (dp) saida.push(P);
      if (dp !== dq) {
        const x1 = P[0]; const y1 = P[1]; const x2 = Q[0]; const y2 = Q[1];
        const den = (x1 - x2) * (a[1] - b[1]) - (y1 - y2) * (a[0] - b[0]);
        if (Math.abs(den) < 1e-15) continue;
        const t = ((x1 - a[0]) * (a[1] - b[1]) - (y1 - a[1]) * (a[0] - b[0])) / den;
        saida.push([x1 + t * (x2 - x1), y1 + t * (y2 - y1)]);
      }
    }
  }
  return saida.length >= 3 ? Math.abs(areaPoli(saida)) : 0;
}

// Pares de malhas (não instanciadas) com faces coplanares que se sobrepõem. Coordenadas em mundo (chame
// updateMatrixWorld antes). chaoY: faces viradas para baixo encostadas nele não contam (nunca aparecem).
// → [{ i, j, ar (m²), onde [x,y,z], planos: Map(chave → { n: Vector3 canônica, ar, si, sj }) }] (si/sj: lado que a face olha)
export function paresCoplanares(malhas, { chaoY = -Infinity, maxTri = 400000 } = {}) {
  const baldes = new Map(); let total = 0;
  malhas.forEach((m, mi) => {
    const duplo = ladoDuplo(m); const mw = m.matrixWorld;
    triangulos(m, (a0, b0, c0) => {
      if (total > maxTri) return;
      const a = a0.clone().applyMatrix4(mw); const b = b0.clone().applyMatrix4(mw); const c = c0.clone().applyMatrix4(mw);
      T1.subVectors(b, a); T2.subVectors(c, a); N.crossVectors(T1, T2);
      const ar = N.length() / 2; if (ar < 1e-7) return;
      N.normalize(); let sinal = 1;
      if (N.y < -0.2 && Math.max(a.y, b.y, c.y) < chaoY + (N.y < -0.9 ? 0.01 : 0.15)) return; // fundo (e chanfro de baixo) rente ao chão: não aparece
      // normal canônica (o primeiro componente grande positivo) para juntar faces opostas no mesmo balde
      const ax = Math.abs(N.x) > 0.5 ? 'x' : Math.abs(N.y) > 0.5 ? 'y' : 'z';
      if (N[ax] < 0) { N.negate(); sinal = -1; }
      const d = N.dot(a);
      const k = `${Math.round(N.x * 300)},${Math.round(N.y * 300)},${Math.round(N.z * 300)}`;
      const kd = Math.round(d / 0.0008);
      total++;
      const u = Math.abs(N.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      u.sub(N.clone().multiplyScalar(u.dot(N))).normalize(); const w = new THREE.Vector3().crossVectors(N, u);
      const t = { mi, sinal, duplo, d, n: N.clone(), pts: [a, b, c].map((p) => [p.dot(u), p.dot(w)]), u, w, k, c3: [(a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3] };
      const kk = `${k}|${kd}`; if (!baldes.has(kk)) baldes.set(kk, []); baldes.get(kk).push(t);
    });
  });
  const pares = new Map();
  for (const [kk, proprios] of baldes) {
    const [k, ds] = kk.split('|'); const dn = Number(ds);
    const lista = [...proprios, ...(baldes.get(`${k}|${dn + 1}`) || [])];
    if (lista.length < 2 || lista.length > 3000) continue;
    if (new Set(lista.map((t) => t.mi)).size < 2) continue;
    for (let i = 0; i < proprios.length; i++) {
      const A = lista[i];
      for (let j = i + 1; j < lista.length; j++) {
        const B = lista[j];
        if (A.mi === B.mi || Math.abs(A.d - B.d) > 0.0008) continue;
        if (A.sinal !== B.sinal && !A.duplo && !B.duplo) continue;
        const pb = B.pts.map((q) => { const P3 = B.u.clone().multiplyScalar(q[0]).add(B.w.clone().multiplyScalar(q[1])); return [P3.dot(A.u), P3.dot(A.w)]; });
        const ar = recortar(A.pts, pb);
        if (ar < 1e-6) continue;
        const [X, Y] = A.mi < B.mi ? [A, B] : [B, A];
        const chave = `${X.mi}|${Y.mi}`;
        let pr = pares.get(chave);
        if (!pr) { pr = { i: X.mi, j: Y.mi, ar: 0, onde: A.c3, planos: new Map() }; pares.set(chave, pr); }
        pr.ar += ar;
        const kp = `${A.k}|${Math.round(A.d / 0.002)}`;
        const pl = pr.planos.get(kp) || { n: A.n, ar: 0, si: X.sinal, sj: Y.sinal, d: A.d };
        pl.ar += ar; pr.planos.set(kp, pl);
      }
    }
  }
  return [...pares.values()];
}

// ---------- o conserto ----------
const M1 = new THREE.Matrix4(); const M2 = new THREE.Matrix4(); const PI = new THREE.Matrix4();
function volumeCaixa(m) {
  const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
  const s = g.boundingBox.clone().applyMatrix4(m.matrixWorld).getSize(T1);
  return { vol: Math.max(s.x, 1e-4) * Math.max(s.y, 1e-4) * Math.max(s.z, 1e-4), diag: s.length() };
}
function extensao(m, n) { // mínimo e máximo dos vértices (mundo) projetados em n
  let lo = Infinity; let hi = -Infinity; const P = m.geometry.attributes.position; const p = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { const v = p.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).dot(n); if (v < lo) lo = v; if (v > hi) hi = v; }
  return [lo, hi];
}
// aplica a transformação W (em mundo) à malha: L' = P⁻¹·W·P·L; só aceita se a decomposição (sem cisalhamento) fecha
function aplicarMundo(m, W, exigeExato) {
  const pai = m.parent; pai.updateMatrixWorld(true);
  PI.copy(pai.matrixWorld).invert();
  m.updateMatrix();
  const L2 = M1.copy(PI).multiply(W).multiply(pai.matrixWorld).multiply(m.matrix);
  const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const s = new THREE.Vector3();
  L2.decompose(p, q, s);
  if (exigeExato) {
    M2.compose(p, q, s);
    for (let i = 0; i < 16; i++) if (Math.abs(M2.elements[i] - L2.elements[i]) > 1e-5 * (1 + Math.abs(L2.elements[i]))) return false;
  }
  if (![p.x, p.y, p.z, q.x, q.y, q.z, q.w, s.x, s.y, s.z].every(Number.isFinite)) return false;
  m.position.copy(p); m.quaternion.copy(q); m.scale.copy(s);
  m.updateMatrixWorld(true);
  return true;
}
function eixoParecido(m, n) { // eixo local da malha (em mundo) mais alinhado com n
  let melhor = null; let mv = 0;
  const el = m.matrixWorld.elements;
  for (const k of [0, 4, 8]) {
    const e = new THREE.Vector3(el[k], el[k + 1], el[k + 2]); if (e.lengthSq() < 1e-12) continue; e.normalize();
    const v = Math.abs(e.dot(n)); if (v > mv) { mv = v; melhor = e; }
  }
  return mv > 0.5 ? melhor : null;
}
const esticar = (c, n, k) => { // estica (1 + k) ao longo de n em volta do ponto c
  const S = new THREE.Matrix4().set(
    1 + k * n.x * n.x, k * n.x * n.y, k * n.x * n.z, 0,
    k * n.y * n.x, 1 + k * n.y * n.y, k * n.y * n.z, 0,
    k * n.z * n.x, k * n.z * n.y, 1 + k * n.z * n.z, 0,
    0, 0, 0, 1);
  return new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(S).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
};

// Desempata as faces coplanares de um objeto pronto (grupo do makeScenery). Devolve quantas malhas mexeu.
export function desempatar(obj, { minArea = 2e-4, rodadas = 3, fixa = null } = {}) {
  let total = 0;
  obj.updateMatrixWorld(true);
  // V7.2 otimização: o mesmo objeto montado de novo (cada cena remonta o cenário, carros iguais no trânsito) tem a
  // mesma digital → repete o resultado guardado em vez de refazer a busca de pares (resultado idêntico, bit a bit)
  const digital = CACHE_LIGADO ? digitalDesempate(obj, minArea, rodadas, fixa) : null;
  const chaoY = new THREE.Box3().setFromObject(obj).min.y; // fixo: o que a 1ª rodada esticar para baixo não muda o "chão"
  const guardado = digital && MODO_CACHE !== 'conferir' && cacheDesempate.get(digital);
  if (guardado) { aplicarGuardado(obj, guardado); return guardado.total; }
  const antes = digital ? fotoTransformacoes(obj) : null;
  for (let r = 0; r < rodadas; r++) { const n = rodadaDesempate(obj, minArea, r, chaoY, fixa); if (!n) break; total += n; }
  if (digital) guardarDesempate(digital, obj, antes, total);
  return total;
}

// ---------- cache do desempate (só desempenho: mesma entrada, mesma saída) ----------
// Digital = tudo que a busca e o conserto leem: para cada objeto da árvore (ordem do traverse) visibilidade, matriz
// local/mundo, posição/rotação/escala, se é malha/instanciada, lado dos materiais, fixa(), posições/índices/drawRange
// da geometria e a caixa que ela já tinha; mais a matriz mundo e a visibilidade dos pais de fora e os parâmetros.
// Hash de 128 bits (4 faixas murmur) — funciona no navegador e no Node. Malha com morph/esqueleto: sem cache.
// DESEMPATE_CACHE=0 desliga (medir/conferir); DESEMPATE_CACHE=conferir refaz sempre e compara com o guardado.
// MM_EXPORT_REFERENCIA=1 (teste de saída idêntica) também desliga o cache
const MODO_CACHE = typeof process !== 'undefined' ? (process.env?.DESEMPATE_CACHE ?? (process.env?.MM_EXPORT_REFERENCIA === '1' ? '0' : undefined)) : undefined;
const CACHE_LIGADO = MODO_CACHE !== '0';
const LIMITE_CACHE = 1500;
const cacheDesempate = new Map(); // digital → { total, mudancas: [[indice, p(3), q(4), s(3), matriz(16)]] }
export const estatisticaCacheDesempate = { acertos: 0, faltas: 0, semCache: 0 };
const F64 = new Float64Array(1); const U32 = new Uint32Array(F64.buffer);
class Digital {
  constructor() { this.h = [0x9e3779b1, 0x85ebca77, 0xc2b2ae3d, 0x27d4eb2f]; this.n = 0; }
  u32(x) {
    const h = this.h;
    for (let f = 0; f < 4; f++) {
      let k = Math.imul(x ^ (f * 0x5bd1e995), 0xcc9e2d51); k = (k << 15) | (k >>> 17); k = Math.imul(k, 0x1b873593);
      let v = h[f] ^ k; v = (v << 13) | (v >>> 19); h[f] = (Math.imul(v, 5) + 0xe6546b64) | 0;
    }
    this.n++;
  }
  num(x) { F64[0] = x; this.u32(U32[0]); this.u32(U32[1]); }
  nums(a) { this.u32(a.length); for (let i = 0; i < a.length; i++) this.num(a[i]); }
  array(a) {
    this.u32(a.length);
    if (a instanceof Float64Array) { for (let i = 0; i < a.length; i++) this.num(a[i]); return; }
    if (a.BYTES_PER_ELEMENT === 4) { const u = new Uint32Array(a.buffer, a.byteOffset, a.length); for (let i = 0; i < u.length; i++) this.u32(u[i]); return; }
    for (let i = 0; i < a.length; i++) this.num(a[i]);
  }
  texto(s) { this.u32(s.length); for (let i = 0; i < s.length; i++) this.u32(s.charCodeAt(i)); }
  fim() {
    return this.h.map((v) => { let x = (v ^ this.n) >>> 0; x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0).toString(16).padStart(8, '0'); }).join('');
  }
}
function digitalAtributo(d, a) {
  if (!a) { d.u32(0); return; }
  d.u32(1); d.u32(a.itemSize); d.u32(a.count); d.u32(a.normalized ? 1 : 0);
  if (a.isInterleavedBufferAttribute) { // valores lidos como o three lê (getX/Y/Z)
    d.u32(2);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) d.num(a.getComponent(i, k));
  } else { d.texto(a.array.constructor.name); d.array(a.array); }
}
function digitalDesempate(obj, minArea, rodadas, fixa) {
  const d = new Digital();
  d.num(minArea); d.u32(rodadas); d.u32(fixa ? 1 : 0);
  // fora da árvore: matriz mundo do pai e visibilidade dos ancestrais (visivel() sobe até a raiz)
  d.nums(obj.parent ? obj.parent.matrixWorld.elements : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  let visPais = 1; for (let x = obj.parent; x; x = x.parent) if (!x.visible) visPais = 0;
  d.u32(visPais);
  let ok = true;
  obj.traverse((o) => {
    if (!ok) return;
    if (o.isSkinnedMesh || o.isBatchedMesh || (o.geometry?.morphAttributes && Object.keys(o.geometry.morphAttributes).length)) { ok = false; return; }
    d.u32(o.children.length);
    d.u32((o.isMesh ? 1 : 0) | (o.isInstancedMesh ? 2 : 0) | (o.visible ? 4 : 0) | (o.parent ? 8 : 0)
      | (o.matrixAutoUpdate ? 16 : 0) | (o.matrixWorldAutoUpdate ? 32 : 0) | (fixa && o.isMesh && fixa(o) ? 64 : 0)
      | (o.geometry ? 128 : 0) | (o.boundingBox !== undefined ? 256 : 0));
    d.nums(o.matrix.elements); d.nums(o.matrixWorld.elements);
    d.num(o.position.x); d.num(o.position.y); d.num(o.position.z);
    d.num(o.quaternion.x); d.num(o.quaternion.y); d.num(o.quaternion.z); d.num(o.quaternion.w);
    d.num(o.scale.x); d.num(o.scale.y); d.num(o.scale.z);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    d.u32(mats.length); for (const m of mats) d.u32(m ? 1 + (m.side ?? 0) : 0);
    if (o.boundingBox) { d.u32(1); d.nums(o.boundingBox.min.toArray()); d.nums(o.boundingBox.max.toArray()); } else d.u32(0);
    if (o.isInstancedMesh) { d.u32(o.count); digitalAtributo(d, o.instanceMatrix); }
    const g = o.geometry;
    if (g) {
      digitalAtributo(d, g.attributes?.position); digitalAtributo(d, g.index);
      d.num(g.drawRange?.start ?? 0); d.num(g.drawRange?.count ?? Infinity);
      if (g.boundingBox) { d.u32(1); d.nums(g.boundingBox.min.toArray()); d.nums(g.boundingBox.max.toArray()); } else d.u32(0);
    }
  });
  if (!ok) { estatisticaCacheDesempate.semCache++; return null; }
  return d.fim();
}
function fotoTransformacoes(obj) {
  const foto = [];
  obj.traverse((o) => foto.push([...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray(), ...o.matrix.elements, o.userData?.desempate72 ? 1 : 0]));
  return foto;
}
function guardarDesempate(digital, obj, antes, total) {
  const depois = fotoTransformacoes(obj);
  const mudancas = [];
  depois.forEach((v, i) => { if (v.some((x, k) => !Object.is(x, antes[i][k]))) mudancas.push([i, v]); });
  const novo = { total, mudancas };
  if (MODO_CACHE === 'conferir' && cacheDesempate.has(digital)) {
    const velho = cacheDesempate.get(digital);
    if (JSON.stringify(velho) !== JSON.stringify(novo)) throw new Error(`desempate72: cache divergiu para a digital ${digital}`);
  }
  if (cacheDesempate.size >= LIMITE_CACHE) cacheDesempate.delete(cacheDesempate.keys().next().value);
  cacheDesempate.set(digital, novo);
  estatisticaCacheDesempate.faltas++;
}
function aplicarGuardado(obj, guardado) {
  const porIndice = new Map(guardado.mudancas);
  let i = 0;
  obj.traverse((o) => {
    const v = porIndice.get(i++);
    if (!v) return;
    o.position.set(v[0], v[1], v[2]); o.quaternion.set(v[3], v[4], v[5], v[6]); o.scale.set(v[7], v[8], v[9]);
    o.matrix.fromArray(v, 10);
    if (v[26]) o.userData.desempate72 = true;
  });
  obj.updateMatrixWorld(true);
  estatisticaCacheDesempate.acertos++;
}
function rodadaDesempate(obj, minArea, rodada, chaoY, fixa = null) {
  obj.updateMatrixWorld(true);
  const malhas = [];
  obj.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position && visivel(o) && o.parent) malhas.push(o); });
  if (malhas.length < 2) return 0;
  const pares = paresCoplanares(malhas, { chaoY }).filter((p) => p.ar >= minArea);
  if (!pares.length) return 0;
  // por plano: todas as malhas que disputam aquele plano, da maior para a menor; a maior fica, cada uma das outras
  // sai um degrau a mais (eps, 2·eps…) — assim três peças no mesmo plano não empatam de novo entre si
  const volumes = new Map(); const vol = (m) => { if (!volumes.has(m)) volumes.set(m, volumeCaixa(m)); return volumes.get(m); };
  const porPlano = new Map();
  for (const pr of pares) {
    const A = malhas[pr.i]; const B = malhas[pr.j];
    for (const [k, pl] of pr.planos) {
      if (!porPlano.has(k)) porPlano.set(k, { n: pl.n, d: pl.d, malhas: new Map(), diag: 0, viz: new Map() });
      const P = porPlano.get(k);
      for (const [x, y] of [[A, B], [B, A]]) { if (!P.viz.has(x)) P.viz.set(x, new Set()); P.viz.get(x).add(y); }
      for (const [m, outra, sinal] of [[A, B, pl.si], [B, A, pl.sj]]) {
        const it = P.malhas.get(m) || { sinal, outra, ar: 0 };
        it.ar += pl.ar; P.malhas.set(m, it);
        P.diag = Math.max(P.diag, vol(m).diag);
      }
    }
  }
  const alvo = new Map();
  for (const [k, P] of porPlano) {
    const eps = Math.min(0.01, Math.max(0.003, 0.0015 * P.diag)) * (1 + rodada); // rodada 2+: o que sobrou
    // degrau de cada malha: 1 + o maior degrau das maiores que ela encosta neste plano (faixas lado a lado no
    // gramado ficam todas no degrau 1; só as que se sobrepõem entre si sobem mais)
    const fila = [...P.malhas.entries()].sort((x, y) => vol(y[0]).vol - vol(x[0]).vol);
    const degrau = new Map();
    for (const [m, it] of fila) {
      let nv = -1;
      for (const o of P.viz.get(m) || []) if (degrau.has(o)) nv = Math.max(nv, degrau.get(o));
      degrau.set(m, nv + 1);
      if (nv < 0) continue; // a maior do grupo fica onde está
      if (!alvo.has(m)) alvo.set(m, new Map());
      alvo.get(m).set(k, { n: P.n, d: P.d, sinal: it.sinal, outra: it.outra, eps: eps * (nv + 1), ar: it.ar });
    }
  }
  let mexidas = 0;
  for (const [m, planos] of alvo) {
    if (fixa?.(m)) continue; // fixa: malha que não pode mudar (casca fundida do veículo: assentos e teto medidos)
    let ok = false;
    // maior área primeiro; um plano quase paralelo a outro já tratado (chanfro da caixa arredondada) vai junto com ele
    const feitos = [];
    for (const { n, d, sinal, outra, eps } of [...planos.values()].sort((a, b) => b.ar - a.ar)) {
      if (feitos.some((f) => Math.abs(f.dot(n)) > 0.5)) continue;
      feitos.push(n);
      m.updateMatrixWorld(true);
      const [lo, hi] = extensao(m, n);
      const h = (hi - lo) / 2;
      const cn = (lo + hi) / 2; const dist = Math.abs(d - cn);
      if (h > 0.002 && dist > 0.6 * h) {
        // sólido com a face na borda: estica a partir da face oposta (que fica parada: nada desencosta nem afunda)
        // para a face coplanar sair eps
        const ancora = d > cn ? lo : hi;
        // a ponta que estica não pode descer para dentro do chão (malha fundida de prédio: o piso do térreo fica em 0)
        const yM = (ancora === lo ? hi : lo) * n.y;
        if (Math.abs(n.y) > 0.5 && yM < ancora * n.y && yM < chaoY + 0.011) continue;
        const c = new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld);
        c.addScaledVector(n, ancora - c.dot(n));
        if (aplicarMundo(m, esticar(c, n, eps / Math.abs(d - ancora)), true)) { ok = true; if (DEPURA) console.log('estica', rodada, m.name || m.geometry.type, n.toArray(), d); continue; }
      }
      // face inclinada em relação à malha (chanfro de caixa arredondada): estica no eixo da própria malha mais
      // parecido com a normal, a partir do lado oposto
      if (h > 0.002 && dist > 0.6 * h) {
        const e = eixoParecido(m, n);
        if (e && Math.abs(e.dot(n)) < 0.999) {
          if (e.dot(n) * (d - cn) < 0) e.negate(); // e aponta para o lado da face
          const [elo, ehi] = extensao(m, e);
          if (e.y < -0.5 && -ehi < chaoY + 0.01) continue; // não empurra o fundo para dentro do chão
          const c = new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld);
          c.addScaledVector(e, elo - c.dot(e));
          if (ehi - elo > 0.004 && aplicarMundo(m, esticar(c, e, (2 * eps) / (ehi - elo)), true)) { ok = true; if (DEPURA) console.log('estica-eixo', rodada, m.name || m.geometry.type, e.toArray()); continue; }
        }
      }
      // placa (sem espessura), face no meio de uma malha fundida ou não deu para esticar: anda eps para o lado que a face olha
      let lado = sinal;
      if (ladoDuplo(m)) { const [olo, ohi] = extensao(outra, n); lado = (olo + ohi) / 2 > d ? -1 : 1; }
      // não afunda no chão: quem já encosta no chão anda para cima
      if (n.y * lado < -0.5 && new THREE.Box3().setFromObject(m, true).min.y < chaoY + 0.011) lado = -lado;
      if (DEPURA) console.log('anda', rodada, m.name || m.geometry.type, n.toArray(), d, lado, h, dist);
      ok = aplicarMundo(m, new THREE.Matrix4().makeTranslation(n.x * eps * lado, n.y * eps * lado, n.z * eps * lado), false) || ok;
    }
    if (ok) { m.userData.desempate72 = true; mexidas++; }
  }
  return mexidas;
}

// Liga o desempate (só na V7) nos ids registrados por um arquivo de cenário:
//   const _desempate = marcarIds();   // no começo do arquivo (depois dos imports)
//   desempatarArquivo(_desempate);    // no fim
export const marcarIds = () => new Set(Object.keys(SCENERY));
export function desempatarArquivo(antes, { exceto = [] } = {}) {
  for (const id of Object.keys(SCENERY)) {
    if (antes.has(id) || exceto.includes(id)) continue;
    const def = SCENERY[id]; const make = def.make;
    if (!make || make.desempate72) continue;
    const novo = function (g, p) {
      const r = make.call(this, g, p);
      if (versaoDoCenario() >= 7) desempatar(g);
      return r;
    };
    novo.desempate72 = true;
    def.make = novo;
  }
}
