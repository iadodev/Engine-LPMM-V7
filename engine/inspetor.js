// V5 inspetor: confere o quadro que renderAt(t) acabou de desenhar pela GEOMETRIA (projeção 3D e caixas), sem a IA
// precisar abrir imagem. Usado pelo `render --conferir` (e pelo `video`). Cada problema: { tipo, msg, conserto? };
// o conserto é mecânico e só o `--corrigir` o aplica no storyboard (tools/render.mjs).
//   principal   o objeto principal fora do quadro ou cortado (plano geral)
//   costas      quem fala fora do quadro ou de costas/de lado para a câmera
//   legenda     texto/elemento por cima da legenda que está aparecendo
//   flutua      objeto no ar sem nada embaixo, do lado ou em cima (parede, teto, mesa contam como apoio)
//   atravessa   objeto enfiado no chão
//   camera      câmera dentro de um objeto
//   parada      nada se mexe na cena (mesma câmera em dois instantes → imagem quase igual)
//   citado      a fala cita um objeto que o kit tem e ele não está na cena
//   fundo_vazio V7.1, só "versao" ≥ 7: fundo do quadro do meio pobre de objetos de cenário (medirFundoV7, no fim)
//   atravessa_objeto V7 (colisão 7.2): personagem atravessando objeto (corpo dentro de um móvel, peça do cenário,
//               objeto da cena/do detalhamento ou de outro personagem; sentado no assento, objeto na mão e
//               personagem no alto não contam). Motor rust: a cena inteira no quadro do meio (medirFundoV7 → colisoes)
//   sentado    V7.3: personagem sentado com a bacia fora do assento, pé abaixo do chão ou perna atravessando (engine/assentos.js)

import * as THREE from 'three';
import { SCENERY, makeScenery, sceneryBox } from '../assets/index.js';
import { objetosDoTexto } from './diretor.js';
import { normalizarBuraco } from './terreno.js';
import { colisoesV7, avisoColisaoV7 } from './caminhos.js';
import { conferirSentados, avisoSentado } from './assentos.js';

const VOA = /aviao|balao|helicoptero|drone|nuvem|passaro|pipa|foguete|satelite|planeta|abelha|borboleta|morcego|ovni|dirigivel|meteoro|asteroide|bolha|estrela|gaivota|pombo|aguia|nave|paraquedas|zepelim|fantasma|mosquito|mosca|^sol$|^lua$/;
const B = new THREE.Box3();
const V = new THREE.Vector3();
const RC = new THREE.Raycaster();
const visivel = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
const dentroDe = (o, raiz) => { for (let p = o; p; p = p.parent) if (p === raiz) return true; return false; };
// caixa só do que está visível (Box3.setFromObject cai em algumas malhas fundidas; instâncias contam inteiras)
const BB = new THREE.Box3();
// local: caixa no referencial do próprio objeto (girado, a caixa do mundo incha e o "cortado" erra)
const INV = new THREE.Matrix4(); const MM = new THREE.Matrix4();
function caixa(obj, box = B, local = false) {
  box.makeEmpty();
  obj.updateWorldMatrix(true, true);
  if (local) INV.copy(obj.matrixWorld).invert();
  // peças instanciadas (lotes) ficam invisíveis no lugar original e são desenhadas pelo lote: contam como visíveis
  const andar = (m) => { if (m.visible || m.userData.lote) { medir(m); for (const f of m.children) andar(f); } };
  const medir = (m) => {
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    try {
      if (m.isInstancedMesh) { if (!m.boundingBox) m.computeBoundingBox(); BB.copy(m.boundingBox); } else { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); BB.copy(m.geometry.boundingBox); }
      if (!BB.isEmpty()) box.union(BB.applyMatrix4(local ? MM.multiplyMatrices(INV, m.matrixWorld) : m.matrixWorld));
    } catch { /* malha sem caixa: ignora */ }
  };
  andar(obj);
  return box;
}
const curto = (s) => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length > 28 ? `${x.slice(0, 27)}…` : x; };

// caixa 3D → retângulo na tela (só os cantos na frente da câmera)
function naTela(box, camera, W, H, mat = null) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let frente = 0;
  for (let i = 0; i < 8; i++) {
    V.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    if (mat) V.applyMatrix4(mat);
    if (V.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near) continue;
    frente++;
    V.project(camera);
    const x = ((V.x + 1) / 2) * W; const y = ((1 - V.y) / 2) * H;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return frente ? { x0, y0, x1, y1, frente } : null;
}

// algo encosta no objeto (chão/mesa embaixo, parede do lado, teto em cima)? Raios curtos contra o resto da cena.
function apoiado(ent, box, scene) {
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const raios = [
    [new THREE.Vector3(c.x, box.min.y + 0.05, c.z), new THREE.Vector3(0, -1, 0), 0.35],
    [new THREE.Vector3(c.x, box.max.y - 0.05, c.z), new THREE.Vector3(0, 1, 0), 0.35],
    [c, new THREE.Vector3(1, 0, 0), s.x / 2 + 0.2], [c, new THREE.Vector3(-1, 0, 0), s.x / 2 + 0.2],
    [c, new THREE.Vector3(0, 0, 1), s.z / 2 + 0.2], [c, new THREE.Vector3(0, 0, -1), s.z / 2 + 0.2],
  ];
  const alvos = [];
  scene.traverseVisible((m) => { if (m.isMesh && !dentroDe(m, ent.holder)) alvos.push(m); });
  const hits = [];
  for (const [o, d, far] of raios) {
    RC.set(o, d); RC.far = far;
    for (const m of alvos) {
      hits.length = 0;
      try { m.raycast(RC, hits); } catch { continue; } // malha especial sem raio: ignora
      if (hits.length) return true;
    }
  }
  return false;
}

const TAM = new Map();
function tamanhoAsset(a) {
  if (!TAM.has(a)) { try { const s = sceneryBox(makeScenery(a)).getSize(new THREE.Vector3()); TAM.set(a, Math.max(s.x, s.y, s.z)); } catch { TAM.set(a, 0); } }
  return TAM.get(a);
}

export function inspecionar({ cena, camera, scene, W, H, t, geometria=false }) {
  const P = [];
  const d = cena.def;
  const ents = Object.values(cena.ents).filter((e) => visivel(e.holder));
  const cam = d.camera && typeof d.camera === 'object' && !Array.isArray(d.camera) ? d.camera : null;
  // V6.1: dentro do buraco o chão é o fundo dele
  const buraco = (cena.ctx?.versao ?? 0) >= 6 && cena.ctx.ambienteDe ? normalizarBuraco(cena.ctx.ambienteDe(d).buraco) : null;
  const pisoEm = (b) => { const x = (b.min.x + b.max.x) / 2; const z = (b.min.z + b.max.z) / 2; return buraco && x > buraco.x0 && x < buraco.x1 && z > buraco.z0 && z < buraco.z1 ? -buraco.profundidade : 0; };

  // transição contínua: a câmera ainda desliza da cena anterior, o enquadramento não vale
  const deslizando = d.transicao === 'continua' && t - d.inicio < (d.transicaoDur ?? 0.9);

  // 1. principal no quadro e inteiro
  const idP = d.foco || (typeof cam?.alvo === 'string' ? cam.alvo : null) || (!d.camera ? Object.keys(cena.ents)[0] : null);
  const pe = cena.ents[idP] || cena.ents[cam?.alvos?.[0]];
  if(cena.ctx?.versao>=7 && pe && !deslizando && visivel(pe.holder) && !cam?.ombro) {
    const centro=caixa(pe.holder).getCenter(new THREE.Vector3());
    const dir=centro.clone().sub(camera.position), d=dir.length();
    const alvos=[];
    scene.traverseVisible(m=>{
      if(m.isMesh && !dentroDe(m,pe.holder) && !m.material?.transparent && !m.isSkinnedMesh && !m.isInstancedMesh) alvos.push(m);
    });
    RC.set(camera.position,dir.normalize());RC.far=d;
    const hits=RC.intersectObjects(alvos,false);
    if(hits.length && hits[0].distance < d*.82)P.push({tipo:'oculto',msg:'Algo entre a câmera e "'+pe.id+'" cobre o centro do assunto. Confira o ângulo.'});
  }
  if (pe && visivel(pe.holder) && !deslizando) {
    caixa(pe.holder, B, true);
    const s = B.isEmpty() ? null : naTela(B, camera, W, H, pe.holder.matrixWorld);
    const conserto = { tipo: 'camera_geral', alvo: idP };
    if (!s) P.push({ tipo: 'principal', msg: `"${idP}" (principal) está atrás da câmera → "camera": "geral:${idP}".`, conserto });
    else {
      const w = s.x1 - s.x0; const h = s.y1 - s.y0;
      const ix = Math.max(0, Math.min(s.x1, W) - Math.max(s.x0, 0)); const iy = Math.max(0, Math.min(s.y1, H) - Math.max(s.y0, 0));
      if(cena.ctx?.versao>=7 && Math.max(ix/W,iy/H)<.13)P.push({tipo:'pequeno',msg:'"'+pe.id+'" ocupa menos de 13% do quadro. Aproxime a câmera.'});
      const frac = (ix * iy) / Math.max(1, w * h);
      const cx = (s.x0 + s.x1) / 2; const cy = (s.y0 + s.y1) / 2;
      const perto = ['close', 'detalhe', 'medio'].includes(cam?.plano) || s.frente < 8 || (w > W * 0.98 && h > H * 0.9);
      if (cx < 0 || cx > W || cy < 0 || cy > H || frac < 0.08) P.push({ tipo: 'principal', msg: `"${idP}" (principal) está fora do quadro → "camera": "geral:${idP}".`, conserto });
      else if (pe.tipo === 'objeto' && !perto && frac < 0.7) P.push({ tipo: 'principal', msg: `"${idP}" (principal) aparece cortado (${Math.round(frac * 100)}% no quadro) → "camera": "geral:${idP}".`, conserto });
    }
  }

  // 2. quem fala: no quadro e de frente
  for (const e of ents) {
    if (e.tipo !== 'personagem' || !e.camadas?.some((c) => c.some((sg) => sg.fala && sg.start <= t && t < sg.end))) continue;
    const cabeca = (e.ch.joints?.head || e.holder).getWorldPosition(new THREE.Vector3());
    const pv = cabeca.clone().applyMatrix4(camera.matrixWorldInverse);
    const pt = cabeca.clone().project(camera);
    const x = ((pt.x + 1) / 2) * W; const y = ((1 - pt.y) / 2) * H;
    if (pv.z > -camera.near || x < 0 || x > W || y < 0 || y > H) {
      // câmera escrita à mão mirando outra coisa = narração em off (escolha); só acusa câmera automática ou que mira quem fala
      const mira = !d.camera || cam?.alvo === e.id || d.foco === e.id || (typeof d.camera === 'string' && d.camera.endsWith(`:${e.id}`));
      if (mira && !deslizando && !P.some((q) => q.conserto?.alvo === e.id)) P.push({ tipo: 'costas', msg: `"${e.id}" fala fora do quadro → "camera": "medio:${e.id}".`, conserto: { tipo: 'camera_medio', alvo: e.id } });
      continue;
    }
    const frente = e.holder.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const praCam = camera.position.clone().sub(cabeca).setY(0).normalize();
    const dot = frente.dot(praCam);
    if (dot < 0.26 && !(cena.ctx?.versao>=7 && cam?.ombro)) {
      const giro = Math.round((Math.atan2(praCam.x, praCam.z) * 180) / Math.PI / 5) * 5;
      const cd = d.camera; // câmera "enquadrar" nele com angulo: o angulo é relativo ao giro, então o conserto é o angulo
      if (cd && typeof cd === 'object' && (cd.tipo || 'enquadrar') === 'enquadrar' && cd.alvo === e.id && Math.abs(cd.angulo || 0) > 60) P.push({ tipo: 'costas', msg: `"${e.id}" fala de costas: a câmera está atrás dele ("angulo": ${cd.angulo}) → tire o "angulo".`, conserto: { tipo: 'camera_frente', alvo: e.id } });
      else P.push({ tipo: 'costas', msg: `"${e.id}" fala ${dot < -0.3 ? 'de costas' : 'de lado'} para a câmera → "giro": ${giro} (ou "olhaPara": "camera").`, conserto: { tipo: 'giro', alvo: e.id, giro } });
    }
  }

  // 3. texto por cima da legenda (só quando a legenda está na tela)
  const leg = !geometria && document.getElementById('legenda');
  if (leg && leg.style.visibility === 'visible' && leg.textContent.trim()) {
    const rl = leg.getBoundingClientRect();
    for (const el of document.querySelectorAll('.texto, .elemento')) {
      if (el.classList.contains('vinheta') || el.classList.contains('divisoria') || getComputedStyle(el).display === 'none' || Number(getComputedStyle(el).opacity) < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || (r.width > W * 0.9 && r.height > H * 0.5)) continue;
      const sob = Math.min(r.bottom, rl.bottom) - Math.max(r.top, rl.top);
      const lado = Math.min(r.right, rl.right) - Math.max(r.left, rl.left);
      if (sob > Math.min(r.height * 0.3, H * 0.02) && lado > 4) {
        const txt = curto(el.textContent);
        P.push({ tipo: 'legenda', msg: `${el.classList.contains('texto') ? 'texto' : 'elemento'} "${txt}" cobre a legenda → tire o "y"/"pos" (ou "y": 0.2).`, conserto: { tipo: 'texto_alto', texto: el.textContent.trim() } });
      }
    }
  }

  // 4–5. flutuando, atravessando o chão, câmera dentro de objeto
  for (const e of ents) {
    caixa(e.holder);
    if (B.isEmpty()) continue;
    const s = B.getSize(new THREE.Vector3());
    const dd = e.def;
    const especial = dd.dentro || dd.raiox || dd.corte || dd.explodir || dd.camadas || dd.lupa;
    if (!especial && Math.max(s.x, s.y, s.z) > 0.4 && B.clone().expandByScalar(-0.03 * Math.max(s.x, s.y, s.z)).containsPoint(camera.position)) {
      P.push({ tipo: 'camera', msg: `câmera dentro de "${e.id}" → afaste: "camera": "geral:${idP || e.id}" ou mude "angulo".`, conserto: { tipo: 'camera_angulo', alvo: idP || e.id } });
    }
    // V7: "noAr": true no asset (ex.: titulo_arco) ou no objeto do storyboard = fica no alto de propósito
    if (e.tipo !== 'objeto' || VOA.test(dd.asset) || SCENERY[dd.asset]?.noAr || dd.noAr || t < (dd.aparece ?? -Infinity) + 1.2) continue;
    if (cena.segurados?.some((sg) => sg.obj === e && sg.de <= t && t < sg.ate)) continue;
    if ((dd.movimentos || []).some((m) => m.de <= t && t < (m.ate ?? Infinity))) continue;
    if (B.min.y < pisoEm(B) - 0.35 && !SCENERY[dd.asset]?.enterrado && !dd.enterrado) P.push({ tipo: 'atravessa', msg: `"${e.id}" está enfiado ${(pisoEm(B) - B.min.y).toFixed(1)} m no chão → use "pos": [x, z].`, conserto: { tipo: 'chao', alvo: e.id } });
    else if (B.min.y > pisoEm(B) + 0.25 && !apoiado(e, B, scene)) P.push({ tipo: 'flutua', msg: `"${e.id}" flutua ${(B.min.y - pisoEm(B)).toFixed(1)} m acima do chão sem apoio → use "pos": [x, z].`, conserto: { tipo: 'chao', alvo: e.id } });
  }

  if(geometria) return P;
  // 6b. V7 (colisão 7.2): personagem atravessando objeto neste quadro
  if ((cena.ctx?.versao ?? 0) >= 7 && cena.caminhosV7) {
    for (const c of colisoesV7(cena, [t], { fundo: fundoVisivel(scene), trajeto: cena.caminhosV7.trajeto })) P.push(avisoColisaoV7(c));
  }
  // 6c. V7.3 (engine/assentos.js): sentado fora do assento (bacia longe da almofada, pé abaixo do chão, perna atravessando)
  if ((cena.ctx?.versao ?? 0) >= 7) for (const c of conferirSentados(cena)) P.push(avisoSentado(c));

  // 6. V7.1: fundo vazio (só "versao" ≥ 7 e só no quadro do meio da cena; o do início pode ser transição)
  if ((cena.ctx?.versao ?? 0) >= 7 && !deslizando && Number.isFinite(d.fim) && t >= d.inicio + (d.fim - d.inicio) * 0.3) {
    const quem = ents.find((e) => e.tipo === 'personagem')?.id || null;
    const a = avisoFundoV7(medirFundoV7({ cena, camera, scene, W, H }), { quem });
    if (a) P.push(a);
  }
  return P;
}

// cena parada: mesma câmera (a do instante A) em dois instantes; fração dos pixels que mudaram
const mini = (canvas) => {
  const c = document.createElement('canvas'); c.width = 72; c.height = 128;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, 72, 128);
  const d = g.getImageData(0, 0, 72, 128).data; const l = new Float32Array(72 * 128);
  for (let i = 0; i < l.length; i++) l[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
  return l;
};
export function movimento({ renderAt, camera, palco }, tA, tB) {
  // nuvens andando sozinhas não contam como "algo acontecendo"
  const semNuvens = () => { const n = palco.scene?.getObjectByName('nuvens'); if (n) n.visible = false; palco.render(); };
  renderAt(tA); semNuvens();
  const p = camera.position.clone(); const q = camera.quaternion.clone(); const fov = camera.fov;
  const a = mini(palco.renderer.domElement);
  renderAt(tB);
  camera.position.copy(p); camera.quaternion.copy(q); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  semNuvens();
  const b = mini(palco.renderer.domElement);
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 14) n++;
  return n / a.length;
}

// a fala da cena cita um objeto do kit que não está nela (prédio, montanha: o cenário mostra, não conta)
export function citadosAusentes(cena, palavras, scene) {
  const d = cena.def;
  const txt = palavras.filter((p) => p.inicio >= d.inicio - 0.05 && p.inicio < d.fim).map((p) => p.palavra).join(' ') || d.nota || '';
  // como o diretor: cena com objetos próprios foi escolha de quem escreveu; só acusa cena sem nenhum
  if (!txt || (d.objetos || []).length) return [];
  const tem = Object.values(cena.ents).map((e) => String(e.def.asset || e.def.preset || ''));
  scene?.traverseVisible((o) => { if (o.userData.scenery) tem.push(o.userData.scenery.id); }); // vida e cenário (carros da rua...)
  const sem = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const P = [];
  for (const a of objetosDoTexto(txt).slice(0, 2)) { // os 2 primeiros, como o diretor
    const raiz = sem(a.termo).split(' ')[0].slice(0, 5);
    if (tem.some((x) => x === a.asset || sem(x).includes(raiz)) || tamanhoAsset(a.asset) > 9) continue;
    P.push({ tipo: 'citado', msg: `a fala cita "${a.termo}" e não há ${a.asset} na cena → {"id": "${a.asset}", "asset": "${a.asset}"} (ou uma receita).` });
  }
  return P;
}

// ---------- V7.1: fundo vazio (só "versao" ≥ 7) ----------
// Regra do criador: todo cenário tem que estar detalhado. Mede, pela GEOMETRIA da câmera do meio da cena (sem
// imagem, sem navegador), quanto do fundo do quadro 9:16 tem objetos de cenário — tudo o que NÃO é do storyboard
// (personagens e objetos da cena são o sujeito): móveis do cômodo, detalhes automáticos, vida, casas, árvores.
// Superfícies lisas (céu, chão, paredes, teto, terreno enorme) não contam como detalhe.
//   1. cada objeto de cenário visível vira um retângulo na tela (caixa 3D projetada, cortada no plano "near");
//   2. grade FUNDO_GX × FUNDO_GY sobre o quadro; a "região do fundo" é a parte de cima (FUNDO_TOPO do quadro)
//      fora do sujeito;
//   3. medidas: cobertura (fração da região com algum objeto), objetos distintos no fundo (≥ 2 células da região;
//      instâncias de um mesmo lote contam 1) e quantos estão atrás do sujeito, e o maior retângulo vazio da região
//      (fração do quadro);
//   4. o que preenche o vazio (parede, chão, céu) sai de um raio pelo centro do maior vazio contra as superfícies
//      lisas — só para o aviso dizer "só parede"/"só céu".
// Limites (FUNDO_LIMITES, calibrados nas demos V7): acusa quando há < 3 objetos E < 15% do fundo coberto, ou quando
// um retângulo vazio ocupa ≥ 35% do quadro com < 30% do fundo coberto; não acusa close (< 35% de região sobrando).
// Custo: uma passada pelas malhas visíveis dentro do campo de visão (caixa da geometria, sem gravar nada na cena) +
// grade 18×32: ~0,5–10 ms por cena (medido em tests/v7/cenario_vazio.mjs). Não altera a cena: o pacote do motor
// Rust sai byte a byte igual.
export const FUNDO_GX = 18;
export const FUNDO_GY = 32;
export const FUNDO_TOPO = 0.62;       // região do fundo = 62% de cima do quadro (embaixo é chão e legenda)
export const FUNDO_LIMITES = { regiao: 0.35, objetos: 3, cobertura: 0.15, vazio: 0.35, coberturaBuraco: 0.3 };

const CX = new THREE.Box3();
const CY = new THREE.Box3();
const VV = new THREE.Vector3();
const CANTOS = Array.from({ length: 8 }, () => new THREE.Vector3());
const ARESTAS = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const MI = new THREE.Matrix4();
const MP = new THREE.Matrix4();
const FR = new THREE.Frustum();
// caixa da geometria sem gravar nada nela (geometry.boundingBox só é lido se já existir)
const CAIXA_GEO = new WeakMap();
function caixaGeo(geo) {
  if (geo.boundingBox) return geo.boundingBox;
  let b = CAIXA_GEO.get(geo);
  if (!b) {
    b = new THREE.Box3();
    const p = geo.attributes?.position;
    if (p?.array) b.setFromBufferAttribute(p);
    CAIXA_GEO.set(geo, b);
  }
  return b;
}
// caixa de mundo → retângulo na tela em pixels [x0, y0, x1, y1, dist] (arestas cortadas no plano near); null se atrás
function retTela(box, camera, W, H) {
  const near = camera.near;
  const vis = camera.matrixWorldInverse;
  for (let i = 0; i < 8; i++) CANTOS[i].set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(vis);
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let dist = Infinity; let n = 0;
  const ponto = (v) => {
    VV.copy(v).applyMatrix4(camera.projectionMatrix);
    const x = ((VV.x + 1) / 2) * W; const y = ((1 - VV.y) / 2) * H;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    n++;
  };
  for (let i = 0; i < 8; i++) if (CANTOS[i].z <= -near) { ponto(CANTOS[i]); dist = Math.min(dist, -CANTOS[i].z); }
  if (n === 8) return [x0, y0, x1, y1, dist];
  if (!n) return null;
  for (const [a, b] of ARESTAS) {
    const A = CANTOS[a]; const Bv = CANTOS[b];
    if ((A.z <= -near) === (Bv.z <= -near)) continue;
    const k = (-near - A.z) / (Bv.z - A.z);
    ponto(new THREE.Vector3(A.x + (Bv.x - A.x) * k, A.y + (Bv.y - A.y) * k, -near));
  }
  return [x0, y0, x1, y1, near];
}
// superfície lisa: céu/chão/terreno enormes, ou placa fina e grande (parede, piso, teto)
function liso(s, cenario) {
  const max = Math.max(s.x, s.y, s.z); const min = Math.min(s.x, s.y, s.z);
  if (max > (cenario ? 80 : 40)) return true;
  return max >= 2.5 && min / max < 0.06 && !cenario;
}
function maiorRetVazio(vazia, gx, gy) { // vazia[y*gx+x] → maior retângulo só de células vazias (em células)
  const h = new Array(gx).fill(0); let melhor = { a: 0, x0: 0, x1: 0, y0: 0, y1: 0 };
  for (let y = 0; y < gy; y++) {
    for (let x = 0; x < gx; x++) h[x] = vazia[y * gx + x] ? h[x] + 1 : 0;
    const pilha = [];
    for (let x = 0; x <= gx; x++) {
      const hx = x < gx ? h[x] : 0; let ini = x;
      while (pilha.length && pilha[pilha.length - 1][1] >= hx) {
        const [px, ph] = pilha.pop();
        const a = ph * (x - px);
        if (a > melhor.a) melhor = { a, x0: px, x1: x - 1, y0: y - ph + 1, y1: y };
        ini = px;
      }
      pilha.push([ini, hx]);
    }
  }
  return melhor;
}

export function medirFundoV7({ cena, camera, scene, W = 1080, H = 1920, listar = false }) {
  const t0 = performance.now();
  camera.updateMatrixWorld();
  FR.setFromProjectionMatrix(MP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const sujeitos = new Set(Object.values(cena.ents || {}).map((e) => e.holder).filter(Boolean));
  // raiz do objeto: o ancestral marcado como asset de cenário (makeScenery) ou detalhe automático; sem marca, a malha
  const raizDe = (m) => { for (let p = m; p && p !== scene; p = p.parent) if (p.userData.scenery || p.userData.secundario) return p; return m; };
  const objetos = new Map(); // chave → { caixa, cenario, grupo }
  const lisas = [];
  const retSuj = []; let distSujeito = Infinity;
  const juntar = (chave, box, cenario, grupo = chave) => {
    let o = objetos.get(chave);
    if (!o) { o = { caixa: new THREE.Box3(), cenario, grupo }; objetos.set(chave, o); }
    o.caixa.union(box);
  };
  // peças de malha (sem o corpo fundido, que é a pose de montagem: as peças originais seguem visíveis e no lugar)
  const pecasDe = (raiz, f) => {
    const andar = (m) => {
      if (!(m.visible || m.userData.lote)) return;
      if (m.isMesh && !m.isInstancedMesh && !m.isSkinnedMesh && m.geometry?.attributes?.position) f(m);
      for (const c of m.children) andar(c);
    };
    andar(raiz);
  };
  // malha sem marca de asset: vira parte do ancestral mais alto que ainda cabe em 6 m (móvel de caixas, gente da
  // "vida"); assim um cômodo inteiro não vira um objeto só e uma pessoa não vira dez
  const soltos = []; const uniao = new Map();
  const container = (p) => !p || p === scene || p === cena.grp || p.name === 'vida' || p.name === 'detalhes' || p.name?.startsWith('fundo:');
  const visitar = (o) => {
    if (sujeitos.has(o)) { // sujeito (personagem/objeto do storyboard): as peças dele saem da região do fundo
      pecasDe(o, (m) => {
        CY.copy(caixaGeo(m.geometry)).applyMatrix4(m.matrixWorld);
        const r = CY.isEmpty() ? null : retTela(CY, camera, W, H);
        if (r) { retSuj.push(r); distSujeito = Math.min(distSujeito, r[4]); }
      });
      return;
    }
    if (o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position && o.name !== 'lote_instanciado') {
      if (o.isInstancedMesh) { // vegetação/peças instanciadas: cada instância cobre o seu pedaço; contam como 1 objeto
        const n = Math.min(o.count, 400); const g = caixaGeo(o.geometry);
        for (let i = 0; i < n; i++) {
          o.getMatrixAt(i, MI); MI.premultiply(o.matrixWorld);
          CX.copy(g).applyMatrix4(MI);
          if (!CX.isEmpty() && FR.intersectsBox(CX)) juntar(`${o.uuid}#${i}`, CX, true, o);
        }
      } else {
        CX.copy(caixaGeo(o.geometry)).applyMatrix4(o.matrixWorld);
        if (!CX.isEmpty() && FR.intersectsBox(CX)) {
          const r = raizDe(o);
          if (r !== o) juntar(r, CX, true);
          else {
            const s = CX.getSize(VV);
            if (liso(s, false)) lisas.push({ caixa: CX.clone(), s: s.clone() });
            else {
              const cadeia = [];
              for (let p = o.parent; !container(p); p = p.parent) {
                cadeia.push(p);
                let u = uniao.get(p); if (!u) { u = new THREE.Box3(); uniao.set(p, u); }
                u.union(CX);
              }
              soltos.push({ m: o, caixa: CX.clone(), cadeia });
            }
          }
        }
      }
    }
    for (const f of o.children) if (f.visible || f.userData.lote) visitar(f);
  };
  for (const f of scene.children) if (f.visible) visitar(f);
  const cabe = (b) => { const t = b.getSize(VV); return Math.max(t.x, t.y, t.z) <= 6; };
  for (const { m, caixa: b, cadeia } of soltos) {
    let k = m;
    for (const p of cadeia) if (cabe(uniao.get(p))) k = p; else break;
    juntar(k, b, false);
  }

  // grade: o sujeito sai da região do fundo (FUNDO_TOPO de cima); cada objeto marca as células que cobre
  const GX = FUNDO_GX; const GY = FUNDO_GY; const topo = Math.round(GY * FUNDO_TOPO); const NR = GX * topo;
  const cel = (r, f) => { // células cujo centro cai no retângulo (só as da região de cima)
    const cx0 = Math.max(0, Math.ceil((r[0] / W) * GX - 0.5)); const cx1 = Math.min(GX - 1, Math.floor((r[2] / W) * GX - 0.5));
    const cy0 = Math.max(0, Math.ceil((r[1] / H) * GY - 0.5)); const cy1 = Math.min(topo - 1, Math.floor((r[3] / H) * GY - 0.5));
    for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) f(y * GX + x);
  };
  const suj = new Uint8Array(NR); const cob = new Uint8Array(NR);
  for (const r of retSuj) cel(r, (i) => { suj[i] = 1; });
  const noFundo = new Map(); // grupo → células próprias na região
  const atras = new Set();
  for (const o of objetos.values()) {
    const s = o.caixa.getSize(VV);
    if (liso(s, o.cenario)) { lisas.push({ caixa: o.caixa, s: s.clone() }); continue; }
    const r = retTela(o.caixa, camera, W, H);
    if (!r || r[2] <= 0 || r[0] >= W || r[3] <= 0 || r[1] >= H) continue;
    let n = 0;
    cel(r, (i) => { if (!suj[i]) { cob[i] = 1; n++; } });
    if (!n) continue;
    noFundo.set(o.grupo, (noFundo.get(o.grupo) || 0) + n);
    if (r[4] > distSujeito) atras.add(o.grupo);
  }
  let regiao = 0; let coberta = 0; const vazia = new Uint8Array(NR);
  for (let i = 0; i < NR; i++) {
    if (suj[i]) continue;
    regiao++;
    if (cob[i]) coberta++; else vazia[i] = 1;
  }
  const contam = [...noFundo].filter(([, n]) => n >= 2).map(([g]) => g); // objeto aparece no fundo: ≥ 2 células
  const mv = maiorRetVazio(vazia, GX, topo);
  // o que há no maior vazio: raio pelo centro dele contra as superfícies lisas
  const interno = !!cena.ctx?.ehInterno?.(cena.ctx.fundoDe?.(cena.def));
  let fundo = null;
  if (mv.a) {
    const nx = (((mv.x0 + mv.x1 + 1) / 2) / GX) * 2 - 1; const ny = 1 - (((mv.y0 + mv.y1 + 1) / 2) / GY) * 2;
    RC.setFromCamera({ x: nx, y: ny }, camera);
    let melhor = Infinity;
    for (const l of lisas) {
      if (Math.max(l.s.x, l.s.y, l.s.z) > 80) continue; // céu/terreno: decide pela direção do raio
      const p = RC.ray.intersectBox(l.caixa, VV);
      if (!p) continue;
      const d = p.distanceTo(RC.ray.origin);
      if (d >= melhor) continue;
      melhor = d; fundo = l.s.y < Math.min(l.s.x, l.s.z) ? (p.y > camera.position.y ? 'teto' : 'chão') : 'parede';
    }
    if (!fundo) fundo = interno ? 'cor de fundo' : RC.ray.direction.y > 0.02 ? 'céu' : 'chão'; // cômodo visto de fora
  }
  const nomeDe = (g) => (typeof g === 'object' ? (g.userData?.scenery?.id || g.name || (g.isInstancedMesh ? 'instancias' : g.geometry?.type) || '?') : '?');
  const medida = {
    cobertura: regiao ? coberta / regiao : 1, // fração da região do fundo com objeto
    objetos: contam.length,                   // objetos distintos no fundo
    atras: contam.filter((g) => atras.has(g)).length,
    vazio: mv.a / (GX * GY),                  // maior retângulo vazio da região, em fração do quadro
    fundo,                                    // o que aparece nesse vazio: parede, chão, teto ou céu
    regiao: regiao / NR,                      // quanto da parte de cima não é o sujeito (close: pouco)
    interno,
    perfilDetalhe: cena.ctx?.perfil?.detalhe ?? 1, // prévia do motor rust: perfil "equilibrado" = 70% do detalhe
    ms: performance.now() - t0,
    ...(listar ? { itens: contam.map((g) => `${nomeDe(g)}:${noFundo.get(g)}`) } : {}), // nome:células, para depurar
  };
  // V7 (colisão 7.2): o motor rust não roda o inspetor por quadro; aqui confere a cena inteira (a cada 0,1 s)
  if (cena.caminhosV7) medida.colisoes = colisoesDaCenaV7(cena, scene);
  if (cena.sentadosV7?.length) medida.assentos = conferirSentados(cena).map((c) => ({ personagem: c.personagem, tipo: c.tipo, msg: c.msg })); // V7.3
  return medida;
}

// ---------- V7 (colisão 7.2): personagem atravessando objeto ----------
const fundoVisivel = (scene) => scene?.children.find((o) => o.visible && o.name?.startsWith('fundo:')) || null;
export function colisoesDaCenaV7(cena, scene, passo = 0.1) {
  const ini = cena.def.inicio ?? 0; const fim = cena.def.fim ?? ini;
  const tempos = []; for (let t = ini; t <= fim + 1e-6; t += passo) tempos.push(t);
  return colisoesV7(cena, tempos, { fundo: fundoVisivel(scene), trajeto: cena.caminhosV7.trajeto });
}
// avisos do relatório (motor rust): os achados que o exportador gravou com as medidas do fundo
export function avisosColisaoV7(m) { return [...(m?.colisoes || []).map(avisoColisaoV7), ...(m?.assentos || []).map(avisoSentado)]; }

// quem está na frente do fundo, para o aviso: o narrador se está na cena, senão o primeiro personagem
export function quemNaFrente(def, narrador = null) {
  const ids = (def?.personagens || []).map((p) => p?.id).filter(Boolean);
  return narrador && ids.includes(narrador) ? narrador : ids[0] || null;
}

// problema (ou null) a partir das medidas. Fundo vazio = poucos objetos E pouca cobertura, ou um buraco grande liso.
// Close (o sujeito toma quase toda a parte de cima) não é acusado: quase não sobra fundo.
export function avisoFundoV7(m, { quem = null } = {}) {
  const L = FUNDO_LIMITES;
  if (!m || m.regiao < L.regiao) return null;
  const pobre = m.objetos < L.objetos && m.cobertura < L.cobertura;
  const buraco = m.vazio >= L.vazio && m.cobertura < L.coberturaBuraco;
  if (!pobre && !buraco) return null;
  const onde = quem ? `atrás de "${quem}"` : 'no fundo';
  const so = m.fundo ? ` (só ${m.fundo})` : '';
  const por = m.interno ? 'ponha objetos do cômodo atrás' : 'vire a câmera para onde há árvores/casas ou ponha objetos do cenário atrás';
  const previa = m.perfilDetalhe < 1 ? ` (esta prévia tem ${Math.round(m.perfilDetalhe * 100)}% do detalhe do vídeo final)` : '';
  return {
    tipo: 'fundo_vazio',
    msg: `fundo vazio ${onde}${so}: ${m.objetos} objeto(s) de cenário, ${Math.round(m.cobertura * 100)}% do fundo coberto${previa} → aumente "detalhe" (até 1.5), mude o ângulo da câmera ou ${por}.`,
    medidas: { cobertura: +m.cobertura.toFixed(3), objetos: m.objetos, atras: m.atras, vazio: +m.vazio.toFixed(3), fundo: m.fundo },
  };
}

// Riscos editoriais para revisão humana. Nenhuma hipótese impede o render.
export function revisarRitmo74(sb, palavras = []) {
  const cenas = sb.cenas || [], avisos = [];
  if (!(sb.versao >= 7) || !cenas.length) return avisos;
  const texto = c => c.nota || palavras.filter(p=>p.inicio>=c.inicio && p.inicio<c.fim).map(p=>p.palavra).join(' ');
  const inicio = texto(cenas[0]);
  if (/^(ol[aá]|oi[, !]|bem.vind|fala galera|no v[ií]deo de hoje|hoje (eu|a gente|vamos))/i.test(inicio))
    avisos.push('Cena 1: gancho tardio. Mostre a tentativa ou o risco no primeiro segundo.');
  cenas.forEach((c,i)=>{
    const marcar = msg=>avisos.push('Cena '+(i+1)+': '+msg);
    const eventos = [c.inicio,c.fim];
    const intervalo = (a,b) => {
      if (!Number.isFinite(a) || !Number.isFinite(b)) return;
      eventos.push(a,b);
      if (b>a) for (let t=Math.max(c.inicio,a)+2;t<Math.min(c.fim,b);t+=2) eventos.push(t);
    };
    let gesto=false, deslocamento=false, mecanismo=false;
    for (const p of [...(c.objetos||[]),...(c.personagens||[])]) {
      for(const m of p.movimentos||[]) { intervalo(m.de,m.ate); deslocamento=true; }
      for(const a of p.acoes||[]) if(a.reacao || (a.clip && !/^(idle|talk)$/.test(a.clip))){
        intervalo(a.de??a.em,a.ate??a.em); gesto=true;
      }
      for (const k of ['aparece','some']) if(Number.isFinite(p[k])) eventos.push(p[k]);
      for(const seq of [p.etapa,...Object.values(p.anim||{})]) if(Array.isArray(seq)&&seq.length){
        mecanismo=true;
        for(const v of seq) eventos.push(v?.t??v?.[0]);
      }
      if(p.deformar||p.fisica||p.params?.tela) mecanismo=true;
    }
    const tempos=eventos.filter(t=>Number.isFinite(t)&&t>=c.inicio&&t<=c.fim).sort((a,b)=>a-b);
    const j=tempos.findIndex((t,j)=>j && t-tempos[j-1]>4.5);
    if (j>0 && !c.fluxos?.length && !mecanismo)
      marcar('De '+tempos[j-1].toFixed(1)+' a '+tempos[j].toFixed(1)+' s sem mudança programada no assunto. Confira o plano.');
    const acao=texto(c).match(/\b(abre|abriu|fecha|fechou|desmonta|montou|puxa|aperta|pressiona|corre|anda|caminha|caiu|pula)\b/i);
    if (acao && !gesto && !deslocamento && !mecanismo && !c.fluxos?.length)
      marcar('A fala diz “'+acao[0]+'”. Confira se a ação aparece. Não encontrei movimento correspondente.');
  });
  const fim = cenas.slice(-Math.max(1,Math.ceil(cenas.length*.22)));
  const volta = fim.map(texto).join(' ').toLowerCase();
  const promessa = sb.promessa || cenas[0].promessa;
  if (promessa && !fim.some(c=>c.resposta) && !volta.includes(String(promessa).toLowerCase()))
    avisos.push('Final: confira a promessa “'+promessa+'”. Mostre a resposta no desfecho.');
  else if (!promessa && /até o (fim|final)|no final|já vai descobrir/i.test(inicio) && !fim.some(c=>c.resposta) && !/por isso|porque|descobr|era|funcion|consegu/.test(volta))
    avisos.push('Final: a abertura prometeu uma revelação. Confira se ela aparece.');
  if (/^(curt[ae]|coment[ae]|sig[au]|é isso)/i.test(texto(cenas.at(-1))) && !fim.some(c=>c.resposta))
    avisos.push('Final: chamada genérica. Mostre o resultado e ofereça uma escolha ligada ao problema.');
  return avisos;
}
