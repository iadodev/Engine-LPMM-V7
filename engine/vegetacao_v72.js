import { faixaLivre } from './composicao74.js';
// V7.2 — vegetação que não atravessa o que tem piso. A grama, as flores, o capim e as plantas do chão são instâncias
// (fundos.js, mundos.js, detalhes.js → vegetacao.js plantar) e não sabem dos objetos da cena: um ônibus no campo ficava
// com capim saindo do assoalho. Aqui, a cada cena V7, as instâncias cujo pé cai dentro da pegada no chão de um objeto
// com piso (veículos, casas, prédios, móveis, ruas, plataformas…) somem (matriz minúscula 30 m abaixo do chão: o
// número de instâncias não muda, o vento não divide por zero e o exportador manda só a mudança das matrizes ao Rust).
// Ao trocar de cena as instâncias voltam ao que eram e a nova cena poda as dela.
//  - pegada: caixa orientada (no referencial do objeto) só das partes até 0,9 m do chão (o braço do guindaste ou o
//    tabuleiro da ponte não contam), mais uma folga e o raio da planta;
//  - objeto que anda: a pegada vale para o caminho inteiro da cena (amostrado), assim nada pisca de quadro a quadro;
//  - instâncias que outro código reescreve a cada quadro (gente, partículas) são reconhecidas e deixadas em paz.
// Chamado só na V7 (assets/scenery/v72_veiculos.js prepararAssentosV7 → atualizarCena): V1–V6 iguais. Determinístico.

import * as THREE from 'three';

// instâncias plantadas por vegetacao.js plantar (marcadas sem mexer em userData: o pacote da V1–V6 não muda)
const VEGETACAO = new WeakSet();
export function marcarVegetacao(im) { VEGETACAO.add(im); return im; }
export const ehVegetacaoMarcada = (im) => VEGETACAO.has(im);

// categorias de objeto que têm piso/apoio no chão onde planta não entra
const COM_PISO = new Set(['casas', 'predios', 'veiculos', 'transporte', 'interior', 'obra', 'urbano', 'energia', 'ruas', 'escola', 'maquinas']);
const ALTURA_PE = 0.9; // só o que fica até aqui do chão desenha a pegada (capim alto chega a ~0,86 m)
const FOLGA = 0.12; // m além da pegada
const RAIO_MAX = 1.0; // raio da planta somado à folga, no máximo
const ALTURA_VEG = 1.2; // instância de fora da cena com geometria até esta altura conta como cobertura do chão
const ESCONDE_Y = -30;

const ESTADO = new WeakMap(); // InstancedMesh → { orig, versao, cena, esc, alheio, animada }
const _M = new THREE.Matrix4(); const _I = new THREE.Matrix4(); const _V = new THREE.Vector3(); const _P = new THREE.Vector3();

// caixa [x0, z0, x1, z1] no referencial do holder (sem escala) das partes baixas do objeto
function caixaDoPe(ent) {
  const ud = ent.obj.userData;
  if (Array.isArray(ud.pegadaPiso)) return ud.pegadaPiso;
  ent.holder.updateWorldMatrix(true, true);
  _I.copy(ent.holder.matrixWorld).invert();
  const lim = ALTURA_PE / (ent.escala || 1);
  let x0 = Infinity; let z0 = Infinity; let x1 = -Infinity; let z1 = -Infinity;
  ent.obj.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !(m.visible || m.userData.lote) || m.userData.ehContorno) return;
    const pos = m.geometry?.attributes?.position;
    if (!pos || m.material?.name === 'vidro') return;
    _M.multiplyMatrices(_I, m.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      _V.fromBufferAttribute(pos, i).applyMatrix4(_M);
      if (_V.y > lim || _V.y < -0.5) continue;
      if (_V.x < x0) x0 = _V.x; if (_V.x > x1) x1 = _V.x;
      if (_V.z < z0) z0 = _V.z; if (_V.z > z1) z1 = _V.z;
    }
  });
  return x1 > x0 && z1 > z0 ? [x0, z0, x1, z1] : null;
}

// pegadas (caixas orientadas no chão, coordenadas da cena) dos objetos com piso, ao longo da cena
export function pegadasComPiso(cena, { resolverPonto, yawDe }) {
  const lista = [];
  const { inicio = 0, fim = inicio + 1 } = cena.def;
  for (const ent of Object.values(cena.ents)) {
    if (ent.tipo !== 'objeto' || !ent.obj) continue;
    const ud = ent.obj.userData;
    if (ud.semPoda || ent.def.noAr) continue;
    const temPiso = ud.interiorV7 || ud.lodInterior || ud.pegadaPiso || ud.assentos || COM_PISO.has(ud.scenery?.category);
    if (!temPiso) continue;
    const cx = caixaDoPe(ent);
    if (!cx) continue;
    const s = ent.escala || 1;
    const hx = ((cx[2] - cx[0]) / 2) * s; const hz = ((cx[3] - cx[1]) / 2) * s;
    if (hx * hz < 0.01) continue;
    const meio = [(cx[0] + cx[2]) / 2, 0, (cx[1] + cx[3]) / 2];
    // tempos: parado → um só; andando → a cada 0,1 s (e nos limites de cada trecho)
    const ts = new Set([inicio]);
    if (ent.segs?.length) {
      for (let t = inicio; t <= fim + 1e-6; t += 0.1) ts.add(+t.toFixed(3));
      for (const sg of ent.segs) { ts.add(sg.m.de); ts.add(sg.m.ate); }
    }
    let ult = null;
    for (const t of [...ts].sort((a, b) => a - b)) {
      if (t < inicio - 1e-6 || t > fim + 1e-6) continue;
      resolverPonto(cena, { ancora: ent.id, desloca: meio }, t, _P);
      const yaw = yawDe(cena, ent, t);
      if (_P.y > ALTURA_PE) continue; // no alto: não encosta na grama
      if (ult && Math.hypot(_P.x - ult.x, _P.z - ult.z) < 0.15 && Math.abs(yaw - ult.yaw) < 0.03) continue;
      ult = { x: _P.x, z: _P.z, yaw, hx, hz, c: Math.cos(yaw), s: Math.sin(yaw) };
      lista.push(ult);
    }
  }
  return lista;
}

const dentro = (pegadas, x, z, folga) => {
  for (const p of pegadas) {
    const dx = x - p.x; const dz = z - p.z;
    if (Math.abs(dx) > p.hx + p.hz + folga || Math.abs(dz) > p.hx + p.hz + folga) continue;
    const lx = dx * p.c - dz * p.s; const lz = dx * p.s + dz * p.c;
    if (Math.abs(lx) < p.hx + folga && Math.abs(lz) < p.hz + folga) return true;
  }
  return false;
};

// candidatas: vegetação marcada (em qualquer lugar visível) e, fora dos grupos de cena, instâncias baixas do chão
function candidatas(scene, grpCena) {
  const lista = [];
  const visitar = (o, naCena) => {
    if (!o.visible) return;
    if (o.isInstancedMesh) {
      if (VEGETACAO.has(o)) lista.push(o);
      else if (!naCena && !ESTADO.get(o)?.animada) {
        const g = o.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        if (g.boundingBox.max.y - g.boundingBox.min.y <= ALTURA_VEG && g.boundingBox.min.y > -0.5) lista.push(o);
      }
      return;
    }
    const naCena2 = naCena || o === grpCena || !!o.userData?.ehGrupoCena;
    for (const f of o.children) visitar(f, naCena2);
  };
  // grupos de cena (o da cena atual e os escondidos das outras) só entram pela marca
  for (const f of scene.children) visitar(f, f === grpCena);
  return lista;
}

function podarMalha(im, cena, pegadas, grpInv) {
  let st = ESTADO.get(im);
  const arr = im.instanceMatrix.array;
  if (!st) { st = { orig: arr.slice(), versao: im.instanceMatrix.version, cena: null, esc: null, alheio: 0, animada: false }; ESTADO.set(im, st); }
  else if (im.instanceMatrix.version !== st.versao) {
    // alguém reescreveu as matrizes: adota o novo estado (sem perder o original do que estava escondido por nós)
    st.alheio++;
    if (st.alheio > 2) { st.animada = true; return; }
    const novo = arr.slice();
    if (st.esc) for (let i = 0; i < st.esc.length; i++) if (st.esc[i] && arr[i * 16 + 13] === ESCONDE_Y) novo.set(st.orig.subarray(i * 16, i * 16 + 16), i * 16);
    st.orig = novo; st.versao = im.instanceMatrix.version; st.cena = null;
  }
  if (st.cena === cena) return;
  st.cena = cena;
  const n = Math.min(im.count, arr.length / 16);
  const esc = new Uint8Array(n);
  let algum = false;
  if (pegadas.length) {
    im.updateWorldMatrix(true, false);
    const g = im.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const r0 = g.boundingSphere.radius;
    for (let i = 0; i < n; i++) {
      _M.fromArray(st.orig, i * 16);
      const e = _M.elements;
      const k = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10]));
      if (!(k > 1e-4)) continue;
      _P.set(e[12], e[13], e[14]).applyMatrix4(im.matrixWorld).applyMatrix4(grpInv);
      if (_P.y > 1.0 || _P.y < -1) continue;
      if (dentro(pegadas, _P.x, _P.z, FOLGA + Math.min(RAIO_MAX, r0 * k * 0.5))) { esc[i] = 1; algum = true; }
    }
  }
  const antes = st.esc;
  let igual = !!antes === algum && (!antes || antes.length === n);
  if (igual && antes) for (let i = 0; i < n; i++) if (antes[i] !== esc[i]) { igual = false; break; }
  if (igual) return;
  for (let i = 0; i < n; i++) {
    if (esc[i]) {
      _M.fromArray(st.orig, i * 16);
      _P.setFromMatrixPosition(_M);
      _M.makeScale(1e-3, 1e-3, 1e-3).setPosition(_P.x, ESCONDE_Y, _P.z);
      _M.toArray(arr, i * 16);
    } else arr.set(st.orig.subarray(i * 16, i * 16 + 16), i * 16);
  }
  st.esc = algum ? esc : null;
  im.instanceMatrix.needsUpdate = true;
  im.boundingSphere = null; im.boundingBox = null;
  st.versao = im.instanceMatrix.version;
}

// devolve atualizar(t) para cada quadro da cena (só age com o grupo da cena visível, isto é, a cena no ar)
export function prepararPodaV72(cena, fns) {
  let pegadas = null;
  const grpInv = new THREE.Matrix4();
  return () => {
    const scene = cena.ctx?.scene;
    if (!scene || !cena.grp.visible) return;
    if (!pegadas) {
      pegadas = pegadasComPiso(cena, fns);
      const frente=faixaLivre(cena).map(({x,z,r})=>({x,z,hx:r,hz:r,c:1,s:0}));
      pegadas.comCamera=pegadas.concat(frente);
    }
    cena.grp.updateWorldMatrix(true, false);
    grpInv.copy(cena.grp.matrixWorld).invert();
    for (const im of candidatas(scene, cena.grp)) podarMalha(im, cena, VEGETACAO.has(im)?pegadas.comCamera:pegadas, grpInv);
  };
}
