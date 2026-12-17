// Lotes (V4): menos chamadas de desenho sem mudar a imagem.
//
//  - fundirEstatico(raiz): junta as peças PARADAS de um objeto em poucas malhas (uma por tipo de material),
//    guardando a cor de cada peça nos vértices. Um prédio de 150 peças vira 1–3 desenhos.
//  - fundirPersonagem(ch): o mesmo, junta por junta do esqueleto (o rosto e as partes móveis ficam de fora).
//  - instanciar(grupo): peças iguais (mesma geometria e material) viram UMA malha instanciada (nuvens, cercas…).
//  - descartar(obj): libera da memória o que não é compartilhado (cenas que saíram de perto do tempo atual).
//
// Regra de ouro: só funde o que não se mexe sozinho. Assets com update/etapas/rodas/andar, objetos com recursos
// didáticos (montagem, explodir, corte, cor, brilho, raio-X, rosto…) e materiais transparentes ou com textura
// ficam como estão. A cor por vértice reproduz exatamente a cor do material (mesmo espaço de cor linear).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMPARTILHADOS, compartilhar, podarCacheGeo } from '../assets/characters/helpers.js';

const INV = new THREE.Matrix4();
const M = new THREE.Matrix4();

// ---------- compartilhamento (o que nunca é descartado) ----------
export const marcarCompartilhado = compartilhar;
const compartilhado = (x) => COMPARTILHADOS.has(x);

// ---------- assinatura do material (tudo menos a cor) ----------
function assinatura(mt) {
  return [mt.type, mt.roughness, mt.metalness, mt.flatShading ? 1 : 0, mt.side, mt.fog ? 1 : 0, mt.emissive?.getHexString(), +(mt.emissiveIntensity ?? 0).toFixed(3),
    mt.envMapIntensity ?? 1, mt.depthWrite ? 1 : 0, mt.depthTest ? 1 : 0, mt.toneMapped ? 1 : 0, mt.wireframe ? 1 : 0].join('|');
}
const matsCor = new Map();
function materialPorVertice(fonte, sig) {
  let m = matsCor.get(sig);
  if (!m) {
    m = fonte.clone();
    m.color.setRGB(1, 1, 1);
    m.vertexColors = true;
    m.userData = { lote: true };
    compartilhar(m);
    matsCor.set(sig, m);
  }
  return m;
}

const fundivel = (o) => o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.visible && !Array.isArray(o.material)
  && (o.material.isMeshStandardMaterial || o.material.isMeshLambertMaterial || o.material.isMeshPhongMaterial)
  && !o.material.map && !o.material.transparent && o.material.opacity === 1 && !o.material.vertexColors
  && !(o.material.clippingPlanes && o.material.clippingPlanes.length) && !o.material.userData?.dinamico
  && !o.userData.ehContorno && !o.userData.ehRosto && !o.userData.semAO && !o.userData.naoFundir && !o.userData.wheelRadius
  && o.renderOrder === 0 && !o.morphTargetInfluences && o.geometry?.attributes?.position;

// geometria pronta para juntar: posição + normal + cor, no espaço da raiz (indexada quando o grupo todo é indexado)
function preparar(o, inv, indexado) {
  M.multiplyMatrices(inv, o.matrixWorld);
  let g = indexado ? o.geometry.clone() : (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  g.morphAttributes = {};
  g.clearGroups();
  g.applyMatrix4(M);
  // espelhado (escala negativa): inverte a ordem dos vértices para a face continuar virada para fora
  if (M.determinant() < 0) {
    if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
    else {
      const p = g.attributes.position.array; const n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i += 9) for (const a of [p, n]) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
    }
  }
  const c = o.material.color; const n = g.attributes.position.count; const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

// depois de enviada à placa de vídeo, a cor em JavaScript não é mais necessária (economiza memória). Posição, normal,
// índice e ossos ficam: a poda da vegetação, os assentos e o inspetor leem a malha nas cenas seguintes.
function liberarArray() { this.array = null; }

// cache de geometrias já fundidas (mesmo asset com os mesmos parâmetros → mesma geometria, sem refazer a conta)
const cacheFusao = new Map();

// Junta as malhas paradas de `raiz` (exceto as de `excluir`, um Set de Object3D cujos descendentes ficam de fora).
// `parada(o)`: não desce em nós que param a busca (ex.: outra junta do esqueleto). Devolve quantas malhas sumiram.
export function fundirEstatico(raiz, { excluir = null, parada = null, chave = null, minimo = 2 } = {}) {
  raiz.updateMatrixWorld(true);
  const grupos = new Map();
  const visitar = (o) => {
    for (const f of o.children) {
      if (excluir?.has(f) || (parada && parada(f))) continue;
      if (f.userData.naoFundir === 'arvore') continue;
      if (fundivel(f)) {
        const k = `${assinatura(f.material)}|${f.castShadow ? 1 : 0}${f.receiveShadow ? 1 : 0}${f.frustumCulled ? 1 : 0}`;
        let gr = grupos.get(k);
        if (!gr) { gr = { malhas: [], material: f.material, sombra: f.castShadow, recebe: f.receiveShadow, culling: f.frustumCulled }; grupos.set(k, gr); }
        gr.malhas.push(f);
      }
      if (f.visible) visitar(f);
    }
  };
  visitar(raiz);
  let removidas = 0;
  INV.copy(raiz.matrixWorld).invert();
  let gi = 0;
  for (const [k, gr] of grupos) {
    if (gr.malhas.length < minimo) continue;
    const ck = chave ? `${chave}#${gi}#${k}#${gr.malhas.length}` : null;
    gi++;
    let geo = ck ? cacheFusao.get(ck) : null;
    if (!geo) {
      const indexado = gr.malhas.every((o) => o.geometry.index);
      geo = mergeGeometries(gr.malhas.map((o) => preparar(o, INV, indexado)), false);
      if (!geo) continue;
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      geo.userData.lote = true;
      geo.attributes.color.onUpload(liberarArray);
      if (ck) { marcarCompartilhado(geo); cacheFusao.set(ck, geo); }
    }
    const m = new THREE.Mesh(geo, materialPorVertice(gr.material, k.split('|').slice(0, -1).join('|')));
    m.name = 'lote';
    m.castShadow = gr.sombra; m.receiveShadow = gr.recebe; m.frustumCulled = gr.culling;
    m.userData.lote = true;
    raiz.add(m);
    for (const o of gr.malhas) o.parent.remove(o);
    removidas += gr.malhas.length - 1;
  }
  return removidas;
}

// Personagem (V5): o corpo inteiro vira UMA malha com esqueleto rígido (uma por tipo de material, em geral 1–2).
// Cada peça (tronco, braço, olho, boca…) é o próprio "osso": a cada quadro a malha copia a posição de cada peça
// original, e peça escondida (boca aberta/fechada, lágrima, rubor) encolhe a zero. As peças originais continuam
// no lugar (animação, rosto e "segura" mexem nelas), só não são mais desenhadas. 31 desenhos → 1–2 por personagem.
const pecaRigida = (o) => o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material)
  && (o.material.isMeshStandardMaterial || o.material.isMeshLambertMaterial || o.material.isMeshPhongMaterial)
  && !o.material.map && !o.material.transparent && o.material.opacity === 1
  && !(o.material.clippingPlanes && o.material.clippingPlanes.length) && !o.material.userData?.dinamico
  && !o.userData.ehContorno && !o.userData.semAO && o.renderOrder === 0 && !o.morphTargetInfluences && o.geometry?.attributes?.position
  && (!o.material.vertexColors || o.geometry.attributes.color);
const ZERO16 = new Float32Array(16);
const cacheCorpo = new Map();
const ESC = new THREE.Vector3();
const POS = new THREE.Vector3();
const ROT = new THREE.Quaternion();

function pecaComOsso(o, i, indexado) {
  let g = indexado ? o.geometry.clone() : (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  g.morphAttributes = {};
  g.clearGroups();
  const n = g.attributes.position.count;
  if (!g.attributes.color || !o.material.vertexColors) {
    const c = o.material.color; const arr = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) { arr[v * 3] = c.r; arr[v * 3 + 1] = c.g; arr[v * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  o.matrixWorld.decompose(POS, ROT, ESC);
  // o esqueleto gira a normal pela matriz da peça (sem a inversa transposta): peça achatada (rubor, boca) pré-corrige
  if (Math.abs(ESC.x - ESC.y) > 1e-4 || Math.abs(ESC.y - ESC.z) > 1e-4) {
    const nr = g.attributes.normal; const k = [1 / (ESC.x * ESC.x), 1 / (ESC.y * ESC.y), 1 / (ESC.z * ESC.z)];
    for (let v = 0; v < n; v++) { const x = nr.getX(v) * k[0]; const y = nr.getY(v) * k[1]; const z = nr.getZ(v) * k[2]; const l = Math.hypot(x, y, z) || 1; nr.setXYZ(v, x / l, y / l, z / l); }
  }
  // espelhada (escala negativa): inverte a ordem dos vértices para a face continuar virada para fora
  if (o.matrixWorld.determinant() < 0) {
    if (g.index) { const ix = g.index.array; for (let a = 0; a < ix.length; a += 3) { const t = ix[a + 1]; ix[a + 1] = ix[a + 2]; ix[a + 2] = t; } }
    else for (const nome of ['position', 'normal', 'color']) { const a = g.attributes[nome].array; for (let v = 0; v < a.length; v += 9) for (let k = 0; k < 3; k++) { const t = a[v + 3 + k]; a[v + 3 + k] = a[v + 6 + k]; a[v + 6 + k] = t; } }
  }
  const si = new Uint16Array(n * 4); const sw = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) { si[v * 4] = i; sw[v * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}

export function fundirPersonagem(ch) {
  const raiz = ch.root;
  raiz.updateMatrixWorld(true);
  INV.copy(raiz.matrixWorld).invert();
  const grupos = new Map();
  raiz.traverse((o) => {
    if (!pecaRigida(o)) return;
    const k = `${assinatura(o.material)}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
    if (!grupos.has(k)) grupos.set(k, { pecas: [], material: o.material });
    grupos.get(k).pecas.push(o);
  });
  let n = 0;
  for (const gr of grupos.values()) {
    const { pecas } = gr;
    if (pecas.length < 2) continue;
    // a malha só depende das peças (geometria, cor, espelho, achatamento): o mesmo personagem em outra cena reaproveita
    const ck = pecas.map((o) => { o.matrixWorld.decompose(POS, ROT, ESC); return `${o.geometry.uuid}:${o.material.vertexColors ? 'v' : o.material.color.getHexString()}:${o.matrixWorld.determinant() < 0 ? 1 : 0}:${ESC.x.toFixed(3)},${ESC.y.toFixed(3)},${ESC.z.toFixed(3)}`; }).join('|');
    let geo = cacheCorpo.get(ck);
    if (!geo) {
      const indexado = pecas.every((o) => o.geometry.index);
      geo = mergeGeometries(pecas.map((o, i) => pecaComOsso(o, i, indexado)), false);
      if (!geo) continue;
      geo.attributes.color.onUpload(liberarArray);
      marcarCompartilhado(geo);
      cacheCorpo.set(ck, geo);
    }
    // caixa da pose de montagem (no espaço da raiz) + folga para braços e pulos: o corte por visão usa só ela
    const caixa = new THREE.Box3();
    for (const o of pecas) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); caixa.union(new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(M.multiplyMatrices(INV, o.matrixWorld))); }
    const esfera = caixa.getBoundingSphere(new THREE.Sphere());
    esfera.radius += 0.5 * Math.max(0.5, caixa.max.y - caixa.min.y);
    const sm = new THREE.SkinnedMesh(geo, materialPorVertice(gr.material, assinatura(gr.material)));
    sm.name = 'corpo';
    sm.userData.lote = true;
    sm.castShadow = pecas[0].castShadow; sm.receiveShadow = pecas[0].receiveShadow;
    sm.boundingSphere = esfera;
    const sk = new THREE.Skeleton(pecas, pecas.map(() => new THREE.Matrix4()));
    sk.update = function () {
      const bm = this.boneMatrices;
      for (let i = 0; i < pecas.length; i++) {
        let vis = true;
        for (let p = pecas[i]; p && p !== raiz; p = p.parent) if (!p.visible) { vis = false; break; }
        if (vis) pecas[i].matrixWorld.toArray(bm, i * 16); else bm.set(ZERO16, i * 16);
      }
      if (this.boneTexture) this.boneTexture.needsUpdate = true;
    };
    raiz.add(sm);
    sm.bind(sk, new THREE.Matrix4());
    for (const o of pecas) o.layers.disableAll(); // a original não é mais desenhada (nem na sombra); continua mexendo
    n += pecas.length - 1;
  }
  ch.fundido = true;
  return n;
}

// V6: objeto animado (bicho, veículo, cata-vento): o mesmo esqueleto rígido do corpo. 10–30 desenhos → 1–2, imagem igual.
// O material fundido é uma cópia: update que muda cor/brilho (pisca-pisca, LED, lava) congelaria. Roda o update
// em 3 instantes (é função pura de t) e o material que muda vira `dinamico` (fica fora da fusão, como no estático).
export function fundirAnimado(obj) {
  const up = obj.userData.update;
  if (up) {
    const mats = new Set();
    obj.traverse((o) => { if (o.isMesh && !Array.isArray(o.material)) mats.add(o.material); });
    const foto = (m) => `${m.color?.getHexString()}|${m.emissive?.getHexString()}|${m.emissiveIntensity}|${m.opacity}|${m.visible}`;
    const antes = new Map([...mats].map((m) => [m, foto(m)]));
    for (const t of [0.37, 1.91, 7.3]) { up(t); for (const m of mats) if (foto(m) !== antes.get(m)) m.userData.dinamico = true; }
    up(0);
  }
  return fundirPersonagem({ root: obj });
}

// Peças iguais (mesma geometria + material, sem filhos) dentro de `grupo` → uma InstancedMesh por par.
export function instanciar(grupo, { minimo = 4 } = {}) {
  grupo.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(grupo.matrixWorld).invert();
  const pares = new Map();
  grupo.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.children.length || Array.isArray(o.material) || !o.visible) return;
    const k = `${o.geometry.uuid}|${o.material.uuid}|${o.castShadow}|${o.receiveShadow}`;
    if (!pares.has(k)) pares.set(k, []);
    pares.get(k).push(o);
  });
  let n = 0;
  for (const lista of pares.values()) {
    if (lista.length < minimo) continue;
    const im = new THREE.InstancedMesh(lista[0].geometry, lista[0].material, lista.length);
    lista.forEach((o, i) => { im.setMatrixAt(i, M.multiplyMatrices(inv, o.matrixWorld)); });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = lista[0].castShadow; im.receiveShadow = lista[0].receiveShadow;
    im.computeBoundingSphere();
    grupo.add(im);
    for (const o of lista) o.parent.remove(o);
    n += lista.length - 1;
  }
  return n;
}

// V5: a mesma peça fundida (mesma geometria + material) em vários objetos da cena (156 casas de 4 modelos) → UMA
// malha instanciada por peça. O lote original continua no objeto, invisível (câmera, medidas e "anti-parede" usam ele);
// a cada quadro, sincronizarInstancias copia a posição de cada lote visível (entrada, movimentos e escala continuam valendo).
export function instanciarLotes(grp, holders, { minimo = 3 } = {}) {
  const pares = new Map();
  for (const h of holders) {
    h.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.userData.lote || !o.visible) return;
      const k = `${o.geometry.uuid}|${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${o.frustumCulled}`;
      if (!pares.has(k)) pares.set(k, []);
      pares.get(k).push(o);
    });
  }
  const grupos = [];
  for (const lista of pares.values()) {
    if (lista.length < minimo) continue;
    const im = new THREE.InstancedMesh(lista[0].geometry, lista[0].material, lista.length);
    im.name = 'lote_instanciado';
    im.userData.lote = true;
    im.castShadow = lista[0].castShadow; im.receiveShadow = lista[0].receiveShadow; im.frustumCulled = lista[0].frustumCulled;
    for (const o of lista) o.visible = false;
    grp.add(im);
    grupos.push({ im, lista });
  }
  return grupos;
}

// `vistas` (opcional): Frustums da câmera e da sombra do sol. Instância fora de todas não vai para a placa de vídeo
// (é o mesmo corte que o motor fazia peça por peça, então a imagem não muda).
const ESF = new THREE.Sphere();
export function sincronizarInstancias(grupos, grp, vistas = null) {
  if (!grupos?.length) return;
  grp.updateWorldMatrix(true, false);
  INV.copy(grp.matrixWorld).invert();
  for (const { im, lista } of grupos) {
    let n = 0;
    const corta = vistas && im.frustumCulled;
    if (corta && !im.geometry.boundingSphere) im.geometry.computeBoundingSphere();
    for (const o of lista) {
      let vis = true;
      for (let p = o.parent; p && p !== grp; p = p.parent) if (!p.visible) { vis = false; break; }
      if (!vis) continue;
      o.updateWorldMatrix(true, false);
      if (corta && !vistas.some((f) => f.intersectsSphere(ESF.copy(im.geometry.boundingSphere).applyMatrix4(o.matrixWorld)))) continue;
      im.setMatrixAt(n++, M.multiplyMatrices(INV, o.matrixWorld));
    }
    im.count = n; // os escondidos ficam de fora (os visíveis vão para a frente, sempre na mesma ordem)
    im.visible = n > 0;
    im.instanceMatrix.needsUpdate = true;
    if (n) im.computeBoundingSphere();
  }
}

// Libera geometrias, materiais e texturas que não são compartilhados (caches do kit ficam).
export function descartar(raiz) {
  const geos = new Set(); const mats = new Set();
  raiz.traverse((o) => {
    if (o.isInstancedMesh) o.dispose(); // libera o buffer das instâncias na placa de vídeo
    if (o.isSkinnedMesh && o.userData.lote) o.skeleton.dispose(); // textura dos ossos do corpo juntado
    if (o.geometry && !compartilhado(o.geometry)) geos.add(o.geometry);
    for (const m of [].concat(o.material || [])) if (m && !compartilhado(m)) mats.add(m);
  });
  for (const g of geos) g.dispose();
  for (const m of mats) {
    for (const k of ['map', 'alphaMap', 'emissiveMap', 'normalMap', 'gradientMap']) if (m[k] && !compartilhado(m[k])) m[k].dispose();
    m.dispose();
  }
  raiz.removeFromParent();
  return { geometrias: geos.size, materiais: mats.size };
}

// Depois de liberar cenas/cenários: tira do cache de peças o que ninguém mais usa (chamado pelo player).
export function podarCaches(scene) {
  const emUso = new Set();
  scene.traverse((o) => { if (o.geometry) emUso.add(o.geometry); });
  for (const [k, g] of cacheCorpo) if (!emUso.has(g)) { cacheCorpo.delete(k); g.dispose(); } // corpos de quem saiu de cena
  return podarCacheGeo(emUso);
}

// Assets sem nada dinâmico (pode fundir com segurança). Opções dizem o que o chamador realmente vai usar:
//   usaEtapa: alguém chama setProgress?  anda: alguém chama rollWheels/andar com distância?  atualiza: alguém chama update(t)?
export function assetParado(obj, { usaEtapa = true, anda = true, atualiza = true } = {}) {
  if ((atualiza && obj.userData.update) || (usaEtapa && obj.userData.setProgress) || (anda && obj.userData.andar) || obj.userData.offsetAncora) return false;
  let din = false;
  obj.traverse((o) => { if ((anda && o.userData.wheelRadius) || o.userData.dinamico) din = true; });
  return !din;
}

// V7.1: asset animado que diz o que se mexe (`userData.mexem`: os grupos/malhas que update/setProgress giram, movem,
// escalam ou repintam) também junta em lote: o resto do objeto funde como um asset parado e cada nó da lista funde o
// que leva dentro (corpo rígido, o lote vai junto com ele). Malha que troca de material/visibilidade entra na lista
// ela mesma (não tem filhos para fundir). Mesma imagem: só as peças que não mudam entre si são juntadas.
export function fundivelComMoveis(obj, { anda = true } = {}) {
  if (!Array.isArray(obj.userData.mexem) || (anda && obj.userData.andar) || obj.userData.offsetAncora) return false;
  let din = false;
  obj.traverse((o) => { if ((anda && o.userData.wheelRadius) || o.userData.dinamico) din = true; });
  return !din;
}
export function fundirComPartesMoveis(raiz, { chave = null } = {}) {
  const mexem = raiz.userData.mexem.filter(Boolean);
  raiz.updateMatrixWorld(true);
  let n = fundirMantendoCaixa(raiz, new Set(mexem), chave && `${chave}|fixo`);
  mexem.forEach((m, i) => {
    // nó girado em ângulo "torto" (ex.: porta já aberta): a caixa do lote giraria maior que a das peças; fica como está
    if (!alinhado(M.copy(raiz.matrixWorld).invert().multiply(m.matrixWorld))) return;
    n += fundirMantendoCaixa(m, new Set(mexem.filter((x) => x !== m)), chave && `${chave}|mexe${i}`);
  });
  return n;
}
// rotação só de múltiplos de 90° (cada eixo vai para um eixo): a caixa alinhada gira sem crescer
function alinhado(m) {
  const e = m.elements;
  for (let c = 0; c < 3; c++) {
    const v = [e[c * 4], e[c * 4 + 1], e[c * 4 + 2]]; const l = Math.hypot(...v) || 1;
    if (v.filter((x) => Math.abs(x / l) > 1e-6).length > 1) return false;
  }
  return true;
}
// funde como fundirEstatico e devolve aos lotes novos a caixa das peças que entraram neles (Box3 de cada peça como
// o setFromObject mede), para sceneryBox, pegadas e enquadramento medirem o objeto igual a antes de fundir
const CX = new THREE.Box3();
function fundirMantendoCaixa(raiz, excluir, chave) {
  raiz.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(raiz.matrixWorld).invert();
  const pecas = [];
  const visitar = (o) => { for (const f of o.children) { if (excluir.has(f)) continue; if (f.isMesh && !f.isInstancedMesh && f.geometry) pecas.push(f); visitar(f); } };
  visitar(raiz);
  const caixas = pecas.map((f) => { if (!f.geometry.boundingBox) f.geometry.computeBoundingBox(); return CX.copy(f.geometry.boundingBox).applyMatrix4(M.multiplyMatrices(inv, f.matrixWorld)).clone(); });
  const antes = new Set(raiz.children);
  const n = fundirEstatico(raiz, { excluir, chave });
  if (!n) return 0;
  const caixa = new THREE.Box3();
  pecas.forEach((f, i) => { if (!f.parent) caixa.union(caixas[i]); }); // as que saíram foram para os lotes
  for (const f of raiz.children) if (!antes.has(f) && f.userData.lote) f.geometry.boundingBox = caixa.clone();
  return n;
}
