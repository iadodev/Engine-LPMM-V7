// V7.2 — casas e prédios POR DENTRO (só "versao": 7; V1–V6 continuam com os modelos de antes).
//
// O mesmo id ganha um modelo V7 (engine/cena.js passa { v72: true } quando o vídeo é versão 7):
//  - paredes com espessura de verdade e VÃOS reais de porta e janela (moldura, peitoril, folhas de abrir com
//    travessa), vidro transparente (material "vidro": o Rust o desenha com cuidado especial);
//  - por dentro: piso por cômodo, paredes internas com vão de porta, forro/laje, escada nas casas de 2 andares,
//    móveis da biblioteca (sala com sofá e TV, cozinha com geladeira/fogão/mesa, quarto com cama e guarda-roupa,
//    banheiro com vaso, pia e box) e luz (lustre/plafon acesos + uma luz pontual na sala);
//  - prédios com apartamentos/escritórios/quartos de hotel mobiliados atrás das janelas e tetos acesos;
//  - lojas com vitrine de vidro, balcão e prateleiras.
// Desenhos: tudo é juntado aqui mesmo (cor por vértice) em ~6 malhas por casa: casca, telhado, vidro, interior,
// luzes (e a placa da loja). userData:
//  - interior (Group), lodInterior (m): por dentro só é desenhado com a câmera a menos de lodInterior metros
//    (ligarLodV72 roda por quadro, ligado em engine/cena.js); longe, o vidro vira opaco (aceso à noite/tarde);
//  - janelas: [{ i, pos: [x,y,z], normal: [x,0,z], largura, altura, comodo, andar, livre }] (espaço do asset);
//  - "janelaAberta": n (parâmetro) abre as duas folhas da janela n para fora (a câmera passa por ela);
//  - "portaAberta": true abre as portas de fora (folha girada para dentro) — o storyboard V7 já liga isso sozinho
//    quando alguém fica ou anda para dentro da casa (abrirPortasV72), e o ponto no chão sobe para o piso;
//  - portas: [{ pos, normal, largura, aberta }] e pegadasV7: caixas no chão das paredes, folhas e móveis no formato
//    de engine/caminhos.js ({x,z,hx,hz,giro,y0,y1,nome}, espaço do asset); pegadasV72(obj) as põe no mundo.
//    Os móveis são postos deixando passagem de ~0,7 m entre as portas de cada cômodo (passagemLivre).
// Câmera "janela" (storyboard V7): {"tipo":"janela","alvo":"casa1","janela":0,"olha":"mundinho"} vira câmera
// "chaves" que vem do jardim, atravessa a janela aberta e para dentro do cômodo (expandirCameraJanela).

import * as THREE from 'three';
import { SCENERY, rng, makeScenery, definirVersaoCenario, versaoDoCenario } from './kit.js';
import { desempatar } from './desempate72.js';
import { placaTexto } from './texto.js';
import { compartilhar } from '../characters/helpers.js';
import { assentosDoAsset, SENTAVEL } from '../../engine/assentos.js';

const DEG = Math.PI / 180;

// ---------------- materiais (compartilhados; cor por vértice) ----------------
const MAT = {};
function materiais() {
  if (MAT.opaco) return MAT;
  const base = { vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 };
  MAT.opaco = new THREE.MeshStandardMaterial({ ...base, name: 'v72_casca' });
  MAT.interior = new THREE.MeshStandardMaterial({ ...base, name: 'v72_interior' });
  MAT.brilho = new THREE.MeshStandardMaterial({ ...base, name: 'v72_luz', roughness: 0.6, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 1.15 });
  MAT.tela = new THREE.MeshStandardMaterial({ ...base, name: 'v72_tela', roughness: 0.4, emissive: new THREE.Color('#9fc8ff'), emissiveIntensity: 0.55 });
  // vidro de perto: transparente, azulado, liso (o Rust trata o material de nome "vidro")
  MAT.vidro = new THREE.MeshStandardMaterial({ name: 'vidro', color: new THREE.Color('#d4ecf8'), transparent: true, opacity: 0.24, depthWrite: false, roughness: 0.05, metalness: 0.1 });
  // vidro de longe (interior escondido): opaco com tom de céu; à noite/tarde, aceso por dentro
  MAT.vidroDia = new THREE.MeshStandardMaterial({ name: 'janela_longe', color: new THREE.Color('#9cc7e2'), roughness: 0.15, metalness: 0.3, flatShading: true });
  MAT.vidroNoite = new THREE.MeshStandardMaterial({ name: 'janela_acesa', color: new THREE.Color('#e9c98f'), roughness: 0.3, metalness: 0, flatShading: true, emissive: new THREE.Color('#ffc46e'), emissiveIntensity: 0.75 });
  // interior aceso (fim de tarde/noite): um pouco de brilho quente por cima da cor de cada peça
  MAT.interiorNoite = new THREE.MeshStandardMaterial({ ...base, name: 'v72_interior_aceso', emissive: new THREE.Color('#ffcc8c'), emissiveIntensity: 0.1 });
  // interior visto da rua ao entardecer/noite: cor por vértice já "acesa" (luz de lâmpada assada), sem depender de luz
  MAT.interiorLuz = new THREE.MeshBasicMaterial({ vertexColors: true, name: 'v72_interior_lampada', toneMapped: false });
  for (const m of Object.values(MAT)) compartilhar(m);
  return MAT;
}

// ---------------- montador: junta tudo em poucas malhas ----------------
const LIN = new Map();
function lin(c) {
  const k = typeof c === 'string' ? c : `#${new THREE.Color(c).getHexString()}`;
  let v = LIN.get(k);
  if (!v) { const x = new THREE.Color(k); v = [x.r, x.g, x.b]; LIN.set(k, v); }
  return v;
}
// faces da caixa unitária (normal, 4 cantos no sentido anti-horário visto de fora)
const FACES = [
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]]],
  [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
  [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
];
const ORDEM = [0, 1, 2, 0, 2, 3];
const V1 = new THREE.Vector3();
const N3 = new THREE.Matrix3();

export class Montador { // exportado: a favela (engine/favela.js) monta cômodos com ele
  // peg: pegadas no chão (caminhos.js: quem anda desvia das paredes e dos móveis e entra pela porta); portas: vãos de entrada
  constructor() { this.b = new Map(); this.peg = []; this.portas = []; }
  // pegada local: retângulo (centro x,z; meias medidas hx,hz; giro em rad) de y0 a y1; só o que barra quem anda
  // (de 0.25 m a 1.3 m do chão do asset: parede, móvel; não vale tapete, peitoril alto, andar de cima)
  pegar(x, z, hx, hz, giro, y0, y1, nome) {
    if (y1 <= 0.25 || y0 >= 1.3 || hx < 0.02 || hz < 0.02) return;
    this.peg.push({ x: +x.toFixed(3), z: +z.toFixed(3), hx: +hx.toFixed(3), hz: +hz.toFixed(3), giro: +giro.toFixed(4), y0: +y0.toFixed(3), y1: +y1.toFixed(3), nome });
  }
  pegarCaixa(x0, z0, x1, z1, y0, y1, nome) { this.pegar((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 0, y0, y1, nome); }
  // marca/volta: desfaz o que foi posto depois da marca (móvel que fecharia a passagem: tirarSeFechar)
  marca() { const b = new Map(); for (const [k, v] of this.b) b.set(k, v.p.length); return { b, peg: this.peg.length }; }
  volta(m) { for (const [k, v] of this.b) { const n = m.b.get(k) ?? 0; v.p.length = n; v.n.length = n; v.c.length = n; } this.peg.length = m.peg; }
  balde(k) { let b = this.b.get(k); if (!b) { b = { p: [], n: [], c: [] }; this.b.set(k, b); } return b; }
  // caixa alinhada aos eixos [x0,x1]×[y0,y1]×[z0,z1]
  caixa(k, cor, x0, y0, z0, x1, y1, z1) {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    const b = this.balde(k); const [r, g, bl] = lin(cor);
    const sx = x1 - x0; const sy = y1 - y0; const sz = z1 - z0;
    for (const [nn, q] of FACES) for (const i of ORDEM) { const v = q[i]; b.p.push(x0 + v[0] * sx, y0 + v[1] * sy, z0 + v[2] * sz); b.n.push(nn[0], nn[1], nn[2]); b.c.push(r, g, bl); }
  }
  // caixa centrada (w × h × d) transformada pela matriz m (sem escala)
  caixaM(k, cor, w, h, d, m, cx = 0, cy = 0, cz = 0) {
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return;
    const b = this.balde(k); const [r, g, bl] = lin(cor);
    N3.getNormalMatrix(m);
    for (const [nn, q] of FACES) {
      V1.set(nn[0], nn[1], nn[2]).applyMatrix3(N3).normalize();
      const nx = V1.x; const ny = V1.y; const nz = V1.z;
      for (const i of ORDEM) { const v = q[i]; V1.set(cx + (v[0] - 0.5) * w, cy + (v[1] - 0.5) * h, cz + (v[2] - 0.5) * d).applyMatrix4(m); b.p.push(V1.x, V1.y, V1.z); b.n.push(nx, ny, nz); b.c.push(r, g, bl); }
    }
  }
  // caixa de cantos [x0..x1]×[y0..y1]×[z0..z1] no espaço local de m
  caixaL(k, cor, m, x0, y0, z0, x1, y1, z1) { this.caixaM(k, cor, x1 - x0, y1 - y0, z1 - z0, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); }
  // triângulo (duplo = as duas faces)
  tri(k, cor, a, bb, c, duplo = true) {
    const b = this.balde(k); const [r, g, bl] = lin(cor);
    const e1 = new THREE.Vector3(bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]);
    const n = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).cross(e1).multiplyScalar(-1).normalize();
    for (const v of [a, bb, c]) { b.p.push(...v); b.n.push(n.x, n.y, n.z); b.c.push(r, g, bl); }
    if (duplo) for (const v of [a, c, bb]) { b.p.push(...v); b.n.push(-n.x, -n.y, -n.z); b.c.push(r, g, bl); }
  }
  // peças prontas (assado) transformadas por m; balde de cada peça = prefixo + tipo
  pecas(prefixo, lista, m) {
    N3.getNormalMatrix(m);
    for (const pc of lista) {
      const b = this.balde(`${prefixo}|${pc.tipo}`);
      const P = pc.p; const Nn = pc.n; const C = pc.c;
      for (let i = 0; i < P.length; i += 3) {
        V1.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(m); b.p.push(V1.x, V1.y, V1.z);
        V1.set(Nn[i], Nn[i + 1], Nn[i + 2]).applyMatrix3(N3).normalize(); b.n.push(V1.x, V1.y, V1.z);
        b.c.push(C[i], C[i + 1], C[i + 2]);
      }
    }
  }
  // cria as malhas: baldes "grupo|tipo" → mesh no grupo (casca/telhado/interior)
  malhas(grupos) {
    materiais();
    const vidros = [];
    for (const [k, b] of this.b) {
      if (!b.p.length) continue;
      const [grupo, tipo] = k.split('|');
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      if (tipo !== 'vidro') geo.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      const mt = tipo === 'vidro' ? MAT.vidro : tipo === 'brilho' ? MAT.brilho : tipo === 'tela' ? MAT.tela : grupo === 'interior' ? MAT.interior : MAT.opaco;
      const m = new THREE.Mesh(geo, mt);
      m.name = `v72_${grupo}_${tipo}`;
      m.userData.naoFundir = true;
      if (tipo === 'vidro' || tipo === 'brilho' || tipo === 'tela') { m.userData.semSombra = true; m.castShadow = false; m.receiveShadow = tipo !== 'vidro'; }
      if (tipo === 'vidro') { m.renderOrder = 2; if (grupo === 'casca') vidros.push(m); }
      (grupos[grupo] || grupos.casca).add(m);
    }
    return vidros;
  }
}

// ---------------- móveis da biblioteca, assados uma vez (geometria + cor) ----------------
const ASSADOS = new Map();
function assado(id, params = {}) {
  const chave = `${id}|${JSON.stringify(params)}`;
  if (ASSADOS.has(chave)) return ASSADOS.get(chave);
  let r = null;
  // móveis sempre no modelo V7 (v72_objetos.js: geladeira, fogão, guarda-roupa... ocos), seja qual for a versão
  // ligada agora: a casa V7 só aparece em vídeo V7 e a planta (medidas) não pode mudar com o contexto
  const v0 = versaoDoCenario();
  try {
    definirVersaoCenario(7);
    const g = makeScenery(id, params);
    definirVersaoCenario(v0);
    g.updateMatrixWorld(true);
    const pecas = []; const caixa = new THREE.Box3();
    g.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.visible || !o.geometry?.attributes?.position) return;
      const mt = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!mt || mt.map || mt.visible === false) return;
      const em = mt.emissive && mt.emissive.getHex() && (mt.emissiveIntensity ?? 1) > 0.05;
      let tipo = mt.transparent ? (mt.opacity > 0.15 ? 'vidro' : null) : em ? (mt.emissive.r >= mt.emissive.b ? 'brilho' : 'tela') : 'opaco';
      if (!tipo) return;
      // caixa arredondada (300 triângulos) vira caixa reta (12): de longe/da janela não se nota e pesa muito menos
      const pr = o.geometry.parameters;
      const src = o.geometry.type === 'RoundedBoxGeometry' && pr ? caixaReta(pr.width, pr.height, pr.depth) : o.geometry;
      const geo = src.index ? src.toNonIndexed() : src.clone();
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo.applyMatrix4(o.matrixWorld);
      geo.computeBoundingBox(); caixa.union(geo.boundingBox);
      const n = geo.attributes.position.count; const c = new Float32Array(n * 3);
      const cor = mt.color || new THREE.Color('#ffffff');
      for (let i = 0; i < n; i++) { c[i * 3] = cor.r; c[i * 3 + 1] = cor.g; c[i * 3 + 2] = cor.b; }
      pecas.push({ tipo, p: geo.attributes.position.array, n: geo.attributes.normal.array, c });
    });
    if (pecas.length) r = { pecas, caixa };
  } catch { r = null; }
  definirVersaoCenario(v0);
  ASSADOS.set(chave, r);
  return r;
}
const RETAS = new Map();
function caixaReta(w, h, d) {
  const k = `${w}|${h}|${d}`;
  if (!RETAS.has(k)) RETAS.set(k, new THREE.BoxGeometry(w, h, d));
  return RETAS.get(k);
}
const MM = new THREE.Matrix4();
const QQ = new THREE.Quaternion();
const EIXO_Y = new THREE.Vector3(0, 1, 0);
// põe o móvel com a base em y, centro (da caixa) em (x, z), girado (graus) — interior por padrão
export function movel(M, id, x, y, z, giro = 0, params = {}, grupo = 'interior') {
  const a = assado(id, params);
  if (!a) return null;
  const cx = (a.caixa.min.x + a.caixa.max.x) / 2; const cz = (a.caixa.min.z + a.caixa.max.z) / 2;
  const T = new THREE.Matrix4().makeTranslation(-cx, -a.caixa.min.y, -cz);
  MM.compose(new THREE.Vector3(x, y, z), QQ.setFromAxisAngle(EIXO_Y, giro * DEG), new THREE.Vector3(1, 1, 1)).multiply(T);
  M.pecas(grupo, a.pecas, MM);
  const sz = a.caixa.getSize(new THREE.Vector3());
  if (sz.y > 0.2) M.pegar(x, z, sz.x / 2, sz.z / 2, giro * DEG, y, y + sz.y, id); // tapete e capacho não barram ninguém
  // V7.3 (engine/assentos.js): os lugares do móvel vão para a casa (userData.assentos), já no espaço dela
  if (SENTAVEL.test(id)) {
    for (const l of assentosDoAsset(id, params)) {
      const P = new THREE.Vector3(...l.pos).applyMatrix4(MM); const F = new THREE.Vector3(l.pos[0], l.pes, l.pos[2]).applyMatrix4(MM);
      (M.assentos ||= []).push({ ...l, nome: `${id}_${M.assentos.length + 1}`, pos: [P.x, P.y, P.z], pes: F.y, giro: l.giro + giro, ...(l.mexe !== undefined ? { mexe: undefined } : {}) });
    }
  }
  return sz;
}
const tamanho = (id, params = {}) => assado(id, params)?.caixa.getSize(new THREE.Vector3()) || new THREE.Vector3(0.5, 0.5, 0.5);

// ---------------- paredes com vãos ----------------
// Parede de fora: lado frente (+z) | fundo (-z) | leste (+x) | oeste (-x). Base local de cada lado com U × V = W (normal):
const LADOS = {
  frente: { U: [1, 0, 0], W: [0, 0, 1] }, fundo: { U: [-1, 0, 0], W: [0, 0, -1] },
  leste: { U: [0, 0, -1], W: [1, 0, 0] }, oeste: { U: [0, 0, 1], W: [-1, 0, 0] },
};
// giro (rad, em torno de y) que leva o eixo x local para U do lado (pegadas de caminhos.js)
const GIRO_LADO = { frente: 0, leste: Math.PI / 2, fundo: Math.PI, oeste: -Math.PI / 2 };
// matriz do "espaço da parede": origem no centro do vão (u = 0) no plano do meio da parede, y = mundo
function matrizParede(lado, centroMundo) {
  const L = LADOS[lado];
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...L.U), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...L.W));
  m.setPosition(centroMundo[0], 0, centroMundo[2]);
  return m;
}
// paredão de caixas em volta dos vãos. eixo 'x' (frente/fundo: corre em x, plano z = c) ou 'z' (leste/oeste)
function paredeComVaos(M, k, cor, eixo, c, t, A0, A1, Y0, Y1, vaos) {
  const cortes = new Set([A0, A1]);
  for (const v of vaos) { if (v.a1 > A0 && v.a0 < A1) { cortes.add(Math.max(A0, v.a0)); cortes.add(Math.min(A1, v.a1)); } }
  const xs = [...cortes].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const p = xs[i]; const q = xs[i + 1];
    if (q - p < 1e-4) continue;
    const aqui = vaos.filter((v) => v.a0 <= p + 1e-6 && v.a1 >= q - 1e-6).sort((a, b) => a.v0 - b.v0);
    let y = Y0;
    const caixa = (y0, y1, vao = null) => {
      if (y1 - y0 < 1e-4) return;
      if (eixo === 'x') M.caixa(k, cor, p, y0, c - t / 2, q, y1, c + t / 2); else M.caixa(k, cor, c - t / 2, y0, p, c + t / 2, y1, q);
      // pegada só de parede de verdade (a faixa embaixo da soleira de uma porta é degrau: não barra)
      // (embaixo de janela/vitrine conta até o alto do vidro: o peitoril baixo de uma vitrine também barra)
      const ya = vao ? Math.max(y1, vao.v1) : y1;
      if (t >= 0.05 && !(vao && /porta|portao/.test(vao.tipo || 'porta'))) { if (eixo === 'x') M.pegarCaixa(p, c - t / 2, q, c + t / 2, y0, ya, 'parede'); else M.pegarCaixa(c - t / 2, p, c + t / 2, q, y0, ya, 'parede'); }
    };
    for (const v of aqui) { if (v.v0 > y) caixa(y, v.v0, v); y = Math.max(y, v.v1); }
    if (y < Y1) caixa(y, Y1);
  }
}

// janela de duas folhas de abrir (ou porta-janela), no vão de largura w, de v0 a v1, parede de espessura t
function janela(M, lado, centro, w, v0, v1, t, { moldura = '#ffffff', folha = null, aberta = false, veneziana = null, peitoril = true, grupo = 'casca', grade = false } = {}) {
  const m = matrizParede(lado, centro);
  const fo = folha || moldura;
  const kc = `${grupo}|opaco`;
  // forra (dentro do vão, sem tocar a faixa das folhas)
  M.caixaL(kc, moldura, m, -w / 2, v0, -t / 2 - 0.02, -w / 2 + 0.05, v1, t / 2 - 0.06);
  M.caixaL(kc, moldura, m, w / 2 - 0.05, v0, -t / 2 - 0.02, w / 2, v1, t / 2 - 0.06);
  M.caixaL(kc, moldura, m, -w / 2 + 0.05, v1 - 0.05, -t / 2 - 0.02, w / 2 - 0.05, v1, t / 2 - 0.06);
  // guarnição de fora (moldura saliente) e peitoris
  M.caixaL(kc, moldura, m, -w / 2 - 0.09, v0 - (peitoril ? 0 : 0.09), t / 2, -w / 2, v1 + 0.09, t / 2 + 0.03);
  M.caixaL(kc, moldura, m, w / 2, v0 - (peitoril ? 0 : 0.09), t / 2, w / 2 + 0.09, v1 + 0.09, t / 2 + 0.03);
  M.caixaL(kc, moldura, m, -w / 2, v1, t / 2, w / 2, v1 + 0.09, t / 2 + 0.03);
  if (peitoril) {
    M.caixaL(kc, moldura, m, -w / 2 - 0.13, v0 - 0.07, t / 2 - 0.06, w / 2 + 0.13, v0, t / 2 + 0.15);
    M.caixaL(`${grupo === 'casca' ? 'interior' : grupo}|opaco`, moldura, m, -w / 2 - 0.05, v0 - 0.05, -t / 2 - 0.06, w / 2 + 0.05, v0, t / 2 - 0.06);
  } else M.caixaL(kc, moldura, m, -w / 2 - 0.09, v0 - 0.09, t / 2, w / 2 + 0.09, v0, t / 2 + 0.03);
  // folhas (dobradiças no canto de fora do vão); aberta = giradas 90° para fora
  const lw = w / 2; const vm = v0 + (v1 - v0) * 0.56;
  for (const s of [-1, 1]) {
    const mf = m.clone().multiply(new THREE.Matrix4().makeTranslation(s * w / 2, 0, t / 2))
      .multiply(new THREE.Matrix4().makeRotationY(aberta ? -Math.PI / 2 : s < 0 ? 0 : Math.PI));
    const z0 = s < 0 ? -0.05 : 0; const z1 = s < 0 ? 0 : 0.05; const zm = (z0 + z1) / 2;
    M.caixaL(kc, fo, mf, 0, v0, z0, 0.05, v1, z1);
    M.caixaL(kc, fo, mf, lw - 0.03, v0, z0, lw, v1, z1);
    M.caixaL(kc, fo, mf, 0.05, v0, z0, lw - 0.03, v0 + 0.06, z1);
    M.caixaL(kc, fo, mf, 0.05, v1 - 0.06, z0, lw - 0.03, v1, z1);
    M.caixaL(kc, fo, mf, 0.05, vm - 0.025, z0, lw - 0.03, vm + 0.025, z1);
    M.caixaL(`${grupo}|vidro`, '#ffffff', mf, 0.05, v0 + 0.06, zm - 0.006, lw - 0.03, vm - 0.025, zm + 0.006);
    M.caixaL(`${grupo}|vidro`, '#ffffff', mf, 0.05, vm + 0.025, zm - 0.006, lw - 0.03, v1 - 0.06, zm + 0.006);
    if (grade) for (let i = 1; i < 3; i++) M.caixaL(kc, '#37474f', mf, 0.05 + ((lw - 0.08) * i) / 3 - 0.01, v0 + 0.06, z0, 0.05 + ((lw - 0.08) * i) / 3 + 0.01, v1 - 0.06, z1);
  }
  // venezianas abertas, encostadas na parede dos lados
  if (veneziana) for (const s of [-1, 1]) {
    const x0 = s < 0 ? -w / 2 - 0.1 - w * 0.48 : w / 2 + 0.1; const x1 = x0 + w * 0.48;
    M.caixaL(kc, veneziana, m, x0, v0, t / 2, x1, v1, t / 2 + 0.04);
    for (let y = v0 + 0.12; y < v1 - 0.06; y += 0.12) M.caixaL(kc, veneziana, m, x0 + 0.04, y, t / 2 + 0.04, x1 - 0.04, y + 0.03, t / 2 + 0.06);
  }
}

// porta de entrada (folha com almofadas e maçaneta, ou porta de vidro); aberta = folha girada 90° para dentro, encostada
// no batente (quem anda entra pelo vão: caminhos.js). Guarda o vão em M.portas (centro na face de fora, normal, largura).
function porta(M, lado, centro, w, v0, v1, t, { cor = '#7a4a2b', moldura = '#ffffff', vidro = false, grupo = 'casca', degrau = '#cfcfc8', aberta = false } = {}) {
  const m = matrizParede(lado, centro);
  const kc = `${grupo}|opaco`;
  M.caixaL(kc, moldura, m, -w / 2, v0, -t / 2 - 0.02, -w / 2 + 0.05, v1, t / 2 + 0.02);
  M.caixaL(kc, moldura, m, w / 2 - 0.05, v0, -t / 2 - 0.02, w / 2, v1, t / 2 + 0.02);
  M.caixaL(kc, moldura, m, -w / 2, v1 - 0.06, -t / 2 - 0.02, w / 2, v1, t / 2 + 0.02);
  M.caixaL(kc, moldura, m, -w / 2 - 0.09, v0, t / 2 + 0.02, -w / 2, v1 + 0.09, t / 2 + 0.05);
  M.caixaL(kc, moldura, m, w / 2, v0, t / 2 + 0.02, w / 2 + 0.09, v1 + 0.09, t / 2 + 0.05);
  M.caixaL(kc, moldura, m, -w / 2, v1, t / 2 + 0.02, w / 2, v1 + 0.09, t / 2 + 0.05);
  // folha no seu próprio espaço: x de 0 (dobradiça, lado -u do vão) a lw, z de 0 (face de dentro) a 0.06 (face de fora)
  const z0 = t / 2 - 0.12; const lw = w - 0.1;
  const mf = m.clone().multiply(new THREE.Matrix4().makeTranslation(-w / 2 + 0.05, 0, z0));
  if (aberta) mf.multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.005)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)); // gira na dobradiça: folha entra no cômodo, rente ao batente
  if (vidro) {
    for (const x of [0, lw - 0.06]) M.caixaL(kc, cor, mf, x, v0 + 0.01, 0, x + 0.06, v1 - 0.07, 0.06);
    M.caixaL(kc, cor, mf, 0.06, v0 + 0.01, 0, lw - 0.06, v0 + 0.1, 0.06);
    M.caixaL(kc, cor, mf, 0.06, v1 - 0.13, 0, lw - 0.06, v1 - 0.07, 0.06);
    if (w > 1.5) M.caixaL(kc, cor, mf, lw / 2 - 0.03, v0 + 0.1, 0, lw / 2 + 0.03, v1 - 0.13, 0.06);
    M.caixaL(`${grupo}|vidro`, '#ffffff', mf, 0.06, v0 + 0.1, 0.024, lw - 0.06, v1 - 0.13, 0.036);
  } else {
    M.caixaL(kc, cor, mf, 0, v0 + 0.01, 0, lw, v1 - 0.07, 0.06);
    for (const [a, b] of [[v0 + 0.15, v0 + 0.95], [v0 + 1.1, v1 - 0.22]]) M.caixaL(kc, cor, mf, 0.12, a, 0.06, lw - 0.12, b, 0.08);
    M.caixaM(kc, '#d8c36a', 0.05, 0.05, 0.1, mf, lw - 0.12, v0 + 1.0, 0.11);
    M.caixaM(kc, '#d8c36a', 0.05, 0.05, 0.1, mf, lw - 0.12, v0 + 1.0, -0.05);
  }
  if (degrau && v0 > 0.05) M.caixaL(kc, degrau, m, -w / 2 - 0.25, 0, t / 2 + 0.05, w / 2 + 0.25, v0, t / 2 + 0.6);
  // pegada da folha: fechada tapa o vão (ninguém atravessa); aberta, uma tira rente ao batente, para dentro
  const pegM = (u0, u1, w0, w1) => { const v = new THREE.Vector3((u0 + u1) / 2, 0, (w0 + w1) / 2).applyMatrix4(m); M.pegar(v.x, v.z, (u1 - u0) / 2, (w1 - w0) / 2, GIRO_LADO[lado], v0, v1, 'porta'); };
  if (aberta) pegM(-w / 2 + 0.05, -w / 2 + 0.11, z0 - 0.005 - lw, z0 - 0.005); else pegM(-w / 2, w / 2, z0, z0 + 0.06);
  const W3 = LADOS[lado].W;
  M.portas.push({ pos: [+(centro[0] + W3[0] * t / 2).toFixed(3), +v0.toFixed(3), +(centro[2] + W3[2] * t / 2).toFixed(3)], normal: [W3[0], 0, W3[2]], largura: +w.toFixed(3), aberta: !!aberta, lado });
}

// vão de casa em obra: sem esquadria nem vidro, só verga de concreto em cima (e contraverga embaixo da janela)
function vaoObra(M, lado, centro, w, v0, v1, t, ehPorta) {
  const m = matrizParede(lado, centro); const k = 'casca|opaco'; const conc = '#a7a29a';
  M.caixaL(k, conc, m, -w / 2 - 0.2, v1, -t / 2 - 0.004, w / 2 + 0.2, v1 + 0.12, t / 2 + 0.004);
  if (!ehPorta) M.caixaL(k, conc, m, -w / 2 - 0.2, v0 - 0.1, -t / 2 - 0.004, w / 2 + 0.2, v0, t / 2 + 0.004);
}

// vão de porta interna (forra de madeira, sem folha) numa parede interna
function vaoInterno(M, eixo, c, t, a0, a1, y0, y1, cor = '#c49a6c') {
  if (eixo === 'x') {
    M.caixa('interior|opaco', cor, a0, y0, c - t / 2 - 0.02, a0 + 0.05, y1, c + t / 2 + 0.02);
    M.caixa('interior|opaco', cor, a1 - 0.05, y0, c - t / 2 - 0.02, a1, y1, c + t / 2 + 0.02);
    M.caixa('interior|opaco', cor, a0, y1 - 0.05, c - t / 2 - 0.02, a1, y1, c + t / 2 + 0.02);
  } else {
    M.caixa('interior|opaco', cor, c - t / 2 - 0.02, y0, a0, c + t / 2 + 0.02, y1, a0 + 0.05);
    M.caixa('interior|opaco', cor, c - t / 2 - 0.02, y0, a1 - 0.05, c + t / 2 + 0.02, y1, a1);
    M.caixa('interior|opaco', cor, c - t / 2 - 0.02, y1 - 0.05, a0, c + t / 2 + 0.02, y1, a1);
  }
}

// ---------------- mobília por cômodo ----------------
// Cômodo: { tipo, x0, x1, z0, z1, y (piso), H (pé-direito), bloq: { o, l, s, n: [[a0,a1]] } (portas), jan: {…} (janelas) }
// Paredes: o (x = x0, olha +x), l (x = x1, olha -x), s (z = z0, olha +z), n (z = z1, olha -z).
const GIRO_PAREDE = { o: 90, l: -90, s: 0, n: 180 };
class Vagas {
  constructor(c) {
    this.c = c;
    this.livre = {};
    for (const p of ['o', 'l', 's', 'n']) {
      const [a0, a1] = p === 'o' || p === 'l' ? [c.z0, c.z1] : [c.x0, c.x1];
      this.livre[p] = { alto: tirar([[a0 + 0.05, a1 - 0.05]], [...(c.bloq?.[p] || []), ...(c.jan?.[p] || [])]), baixo: tirar([[a0 + 0.05, a1 - 0.05]], c.bloq?.[p] || []) };
    }
    // passagem: porta perto de um canto deixa livre o começo da parede vizinha (quem entra não dá de cara num móvel;
    // caminhos.js precisa de ~0,7 m de folga para o personagem passar)
    const ate = (q) => Math.min(0.7, (q === 'o' || q === 'l' ? c.z1 - c.z0 : c.x1 - c.x0) * 0.25);
    for (const [p, vs] of Object.entries(c.bloq || {})) {
      for (const [a0, a1] of vs) {
        if (!vaoNoComodo(c, p, a0, a1)) continue;
        if (p === 'n' || p === 's') {
          const zc = p === 'n' ? c.z1 : c.z0; const sg = p === 'n' ? -1 : 1;
          if (a0 - c.x0 < 1.1) this.ocupar('o', Math.min(zc, zc + sg * ate('o')), Math.max(zc, zc + sg * ate('o')));
          if (c.x1 - a1 < 1.1) this.ocupar('l', Math.min(zc, zc + sg * ate('l')), Math.max(zc, zc + sg * ate('l')));
        } else {
          const xc = p === 'l' ? c.x1 : c.x0; const sg = p === 'l' ? -1 : 1;
          if (a0 - c.z0 < 1.1) this.ocupar('s', Math.min(xc, xc + sg * ate('s')), Math.max(xc, xc + sg * ate('s')));
          if (c.z1 - a1 < 1.1) this.ocupar('n', Math.min(xc, xc + sg * ate('n')), Math.max(xc, xc + sg * ate('n')));
        }
      }
    }
  }
  ocupar(p, a0, a1) { for (const k of ['alto', 'baixo']) this.livre[p][k] = tirar(this.livre[p][k], [[a0, a1]]); }
  // procura lugar de largura w na parede p (alto = não pode ficar na frente de janela); onde: 'centro'|'inicio'|'fim'
  achar(p, w, alto, onde = 'centro') {
    const ivs = this.livre[p][alto ? 'alto' : 'baixo'].filter(([a, b]) => b - a >= w + 0.04);
    if (!ivs.length) return null;
    const [a, b] = onde === 'centro' ? ivs.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0] : onde === 'inicio' ? ivs[0] : ivs[ivs.length - 1];
    return onde === 'inicio' ? a + 0.02 + w / 2 : onde === 'fim' ? b - 0.02 - w / 2 : (a + b) / 2;
  }
}
function tirar(ivs, cortes) {
  let r = ivs;
  for (const [c0, c1] of cortes) {
    const n = [];
    for (const [a, b] of r) { if (c1 <= a || c0 >= b) n.push([a, b]); else { if (c0 - 0.1 > a) n.push([a, c0 - 0.1]); if (c1 + 0.1 < b) n.push([c1 + 0.1, b]); } }
    r = n;
  }
  return r;
}
// encosta o móvel na parede p, em "pos" (coordenada ao longo da parede); devolve o ponto de frente dele
function encostar(M, vg, p, id, pos, params = {}, folga = 0.03) {
  const c = vg.c; const s = tamanho(id, params);
  const w = s.x; const d = s.z;
  const g = GIRO_PAREDE[p];
  let x; let z;
  if (p === 'o') { x = c.x0 + folga + d / 2; z = pos; } else if (p === 'l') { x = c.x1 - folga - d / 2; z = pos; } else if (p === 's') { z = c.z0 + folga + d / 2; x = pos; } else { z = c.z1 - folga - d / 2; x = pos; }
  movel(M, id, x, c.y, z, g, params);
  vg.ocupar(p, pos - w / 2, pos + w / 2);
  // encostado num canto: a parede vizinha também fica ocupada nesse trecho (nada some dentro do móvel)
  const [rx, rz] = p === 'o' || p === 'l' ? [d / 2, w / 2] : [w / 2, d / 2];
  if (x - rx - c.x0 < 0.15) vg.ocupar('o', z - rz, z + rz);
  if (c.x1 - x - rx < 0.15) vg.ocupar('l', z - rz, z + rz);
  if (z - rz - c.z0 < 0.15) vg.ocupar('s', x - rx, x + rx);
  if (c.z1 - z - rz < 0.15) vg.ocupar('n', x - rx, x + rx);
  return { x, z, d, w };
}
// tenta encostar em várias paredes (ordem de preferência)
function tentar(M, vg, paredes, id, alto, onde = 'centro', params = {}) {
  const s = tamanho(id, params);
  for (const p of paredes) { const pos = vg.achar(p, s.x, alto, onde); if (pos !== null) return { p, ...encostar(M, vg, p, id, pos, params) }; }
  return null;
}
const OPOSTA = { o: 'l', l: 'o', s: 'n', n: 's' };
// o vão [a0, a1] da parede p é deste cômodo? (a parede interna corre a casa toda e tem vãos de outros cômodos)
const vaoNoComodo = (c, p, a0, a1) => ((a0 + a1) / 2 > (p === 'n' || p === 's' ? c.x0 : c.z0) && (a0 + a1) / 2 < (p === 'n' || p === 's' ? c.x1 : c.z1));
// passagem livre no cômodo (caminhos.js: folga de 0,34 m): da frente de cada porta dá para chegar às outras portas e
// ao miolo do cômodo, desviando dos móveis já postos (M.peg). Grade de 10 cm só dentro do cômodo.
const FOLGA = 0.34;
function passagemLivre(M, c) {
  const portas = [];
  for (const [p, vs] of Object.entries(c.bloq || {})) for (const [a0, a1] of vs) {
    if (!vaoNoComodo(c, p, a0, a1)) continue;
    const a = (a0 + a1) / 2;
    portas.push(p === 'n' ? [a, c.z1 - 0.42] : p === 's' ? [a, c.z0 + 0.42] : p === 'o' ? [c.x0 + 0.42, a] : [c.x1 - 0.42, a]);
  }
  if (!portas.length) return true;
  const obs = M.peg.filter((q) => q.nome !== 'parede' && q.nome !== 'porta' && q.y0 < c.y + 1.0 && q.y1 > c.y + 0.25 && q.x > c.x0 - 2 && q.x < c.x1 + 2 && q.z > c.z0 - 2 && q.z < c.z1 + 2)
    .map((q) => ({ ...q, c: Math.cos(q.giro), s: Math.sin(q.giro) }));
  // a folha da porta de fora aberta fica de pé junto à dobradiça, ~1 m para dentro (portas internas são só vãos)
  for (const { p, a } of c.folhas || []) {
    if (p === 'n' || p === 's') obs.push({ x: a, z: p === 'n' ? c.z1 - 0.5 : c.z0 + 0.5, hx: 0.03, hz: 0.5, c: 1, s: 0 });
    else obs.push({ x: p === 'o' ? c.x0 + 0.5 : c.x1 - 0.5, z: a, hx: 0.5, hz: 0.03, c: 1, s: 0 });
  }
  const h = 0.1; const nx = Math.max(1, Math.round((c.x1 - c.x0) / h)); const nz = Math.max(1, Math.round((c.z1 - c.z0) / h));
  const X = (i) => c.x0 + (i + 0.5) * ((c.x1 - c.x0) / nx); const Z = (k) => c.z0 + (k + 0.5) * ((c.z1 - c.z0) / nz);
  const livre = new Uint8Array(nx * nz);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const x = X(i); const z = Z(k);
    const borda = Math.min(x - c.x0, c.x1 - x, z - c.z0, c.z1 - z);
    // perto da parede só vale na frente de uma porta (o corredor de entrada)
    const naPorta = portas.some(([px, pz]) => Math.abs(px - x) + Math.abs(pz - z) < 0.5);
    if (borda < FOLGA && !naPorta) continue;
    let ok = true;
    for (const o of obs) { const dx = x - o.x; const dz = z - o.z; const lx = Math.abs(dx * o.c - dz * o.s) - o.hx; const lz = Math.abs(dx * o.s + dz * o.c) - o.hz; if (Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) + Math.min(Math.max(lx, lz), 0) < FOLGA + 0.08) { ok = false; break; } }
    livre[k * nx + i] = ok ? 1 : 0;
  }
  const cel = ([x, z]) => Math.min(nz - 1, Math.max(0, Math.floor((z - c.z0) / ((c.z1 - c.z0) / nz)))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((x - c.x0) / ((c.x1 - c.x0) / nx))));
  // a porta cai entre células: vale a célula livre mais perto (até 25 cm)
  const perto = (pt) => { let best = -1; let bd = 0.25; const i0 = cel(pt); const pi = i0 % nx; const pk = (i0 - pi) / nx;
    for (let k = Math.max(0, pk - 3); k <= Math.min(nz - 1, pk + 3); k++) for (let i = Math.max(0, pi - 3); i <= Math.min(nx - 1, pi + 3); i++) { const d = Math.hypot(X(i) - pt[0], Z(k) - pt[1]); if (livre[k * nx + i] && d <= bd) { bd = d; best = k * nx + i; } }
    return best; };
  const ini = perto(portas[0]);
  if (ini < 0) return false;
  const vis = new Uint8Array(nx * nz); const fila = [ini]; vis[ini] = 1;
  for (let q = 0; q < fila.length; q++) { const id = fila[q]; const i = id % nx; const k = (id - i) / nx; for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di; const b = k + dk; if (a < 0 || b < 0 || a >= nx || b >= nz) continue; const n = b * nx + a; if (!vis[n] && livre[n]) { vis[n] = 1; fila.push(n); } } }
  // todas as portas e o miolo (algum ponto a 0,6 m ou mais das paredes) alcançados
  if (!portas.every((p) => { const n = perto(p); return n >= 0 && vis[n]; })) return false;
  const m = Math.min(0.6, (c.x1 - c.x0) / 2 - 0.05, (c.z1 - c.z0) / 2 - 0.05);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) if (vis[k * nx + i] && Math.min(X(i) - c.x0, c.x1 - X(i), Z(k) - c.z0, c.z1 - Z(k)) >= m) return true;
  return false;
}
// põe um móvel (fn) e o tira de novo se ele fechar a passagem do cômodo; devolve o que fn devolveu (ou null)
function semFechar(M, vg, c, fn, estrito = false) {
  const mk = M.marca(); const lv = JSON.stringify(vg.livre);
  const antes = estrito || passagemLivre(M, c);
  const r = fn();
  if (r && antes && !passagemLivre(M, c)) { M.volta(mk); vg.livre = JSON.parse(lv); return null; }
  return r;
}
// móvel solto no meio do cômodo (centro x,z; medidas w em x, d em z) longe da frente das portas: a caixa com folga de
// 0,4 m não pode invadir o corredor de 1 m na frente de nenhum vão de porta (caminhos.js: quem entra precisa passar)
function longeDasPortas(c, x, z, w, d, m = 0.4) {
  const a = [x - w / 2 - m, z - d / 2 - m, x + w / 2 + m, z + d / 2 + m];
  for (const [p, vs] of Object.entries(c.bloq || {})) {
    for (const [v0, v1] of vs) {
      if (!vaoNoComodo(c, p, v0, v1)) continue;
      const r = p === 'n' ? [v0, c.z1 - 1.0, v1, c.z1] : p === 's' ? [v0, c.z0, v1, c.z0 + 1.0] : p === 'o' ? [c.x0, v0, c.x0 + 1.0, v1] : [c.x1 - 1.0, v0, c.x1, v1];
      if (a[0] < r[2] && a[2] > r[0] && a[1] < r[3] && a[3] > r[1]) return false;
    }
  }
  return true;
}
// medidas no chão (x, z) de um móvel girado (graus múltiplos de 90)
const chao = (id, giro = 0) => { const t = tamanho(id); return Math.abs(Math.sin(giro * DEG)) > 0.5 ? [t.z, t.x] : [t.x, t.z]; };
const largura = (c, p) => (p === 'o' || p === 'l' ? c.z1 - c.z0 : c.x1 - c.x0);
const fundura = (c, p) => (p === 'o' || p === 'l' ? c.x1 - c.x0 : c.z1 - c.z0);

// luz de teto: plafon aceso (brilho) — ou lustre na sala
function luzTeto(M, c, lustre = false) {
  const cx = (c.x0 + c.x1) / 2; const cz = (c.z0 + c.z1) / 2; const yt = c.y + c.H;
  if (lustre && c.H > 2.5) {
    const s = tamanho('lustre');
    movel(M, 'lustre', cx, yt - s.y, cz);
    M.caixa('interior|brilho', '#fff4d8', cx - 0.07, yt - s.y + 0.1, cz - 0.07, cx + 0.07, yt - s.y + 0.24, cz + 0.07);
    return;
  }
  M.caixa('interior|opaco', '#f4f1ea', cx - 0.3, yt - 0.04, cz - 0.3, cx + 0.3, yt, cz + 0.3);
  M.caixa('interior|brilho', '#fff6e0', cx - 0.24, yt - 0.07, cz - 0.24, cx + 0.24, yt - 0.04, cz + 0.24);
}

export function mobiliar(M, c, r, simples = false) {
  const vg = new Vagas(c);
  const W = c.x1 - c.x0; const D = c.z1 - c.z0;
  if (simples) return mobiliaSimples(M, c, r);
  const pref = c.pref || ['o', 's', 'l', 'n'];
  switch (c.tipo) {
    case 'sala': {
      // TV numa parede, sofá de frente para ela, tapete e mesinha no meio
      let tv = null; let temSofa = false;
      for (const p of pref) {
        if (fundura(c, p) < 2.9 || c.cozinhaJunto) continue;
        const pos = vg.achar(p, tamanho('rack_tv').x, true, 'centro');
        if (pos !== null) { tv = { p, ...encostar(M, vg, p, 'rack_tv', pos) }; break; }
      }
      if (tv) {
        // sofá encostado na parede oposta (ou a 3,2 m da TV); mesinha a 35 cm do sofá. Entre a mesinha e a TV fica
        // uma passagem de 75 cm ou mais (caminhos.js: quem anda cruza a sala por ali); sem espaço, sem mesinha.
        const dist = Math.min(fundura(c, tv.p) - 0.1, 3.2);
        const g = GIRO_PAREDE[OPOSTA[tv.p]];
        const s = tamanho('sofa');
        const ao = (t) => (tv.p === 'o' ? [c.x0 + t, tv.z] : tv.p === 'l' ? [c.x1 - t, tv.z] : tv.p === 's' ? [tv.x, c.z0 + t] : [tv.x, c.z1 - t]); // t: distância da parede da TV
        const [sx0, sz0] = ao(0.03 + dist - s.z / 2);
        // o sofá fica de frente para a TV, mas sai da frente das portas (e da folha aberta): desliza ao longo da parede
        const lat = tv.p === 'o' || tv.p === 'l';
        const [lo, hi] = lat ? [c.z0 + s.x / 2 + 0.05, c.z1 - s.x / 2 - 0.05] : [c.x0 + s.x / 2 + 0.05, c.x1 - s.x / 2 - 0.05];
        let sofa = null;
        for (const dd of [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1.0, -1.0]) {
          const a = (lat ? sz0 : sx0) + dd;
          if (a < lo || a > hi) continue;
          const [sx, sz] = lat ? [sx0, a] : [a, sz0];
          if (!longeDasPortas(c, sx, sz, lat ? s.z : s.x, lat ? s.x : s.z, 0.15)) continue;
          sofa = semFechar(M, vg, c, () => {
            movel(M, 'sofa', sx, c.y, sz, g);
            movel(M, 'almofada', sx + (lat ? 0 : -0.55), c.y + 0.42, sz + (lat ? 0.55 : 0), g);
            return [sx, sz];
          });
          if (sofa) break;
        }
        temSofa = !!sofa;
        if (sofa && fundura(c, tv.p) - 0.03 - dist < 0.8) { const a = lat ? sofa[1] : sofa[0]; vg.ocupar(OPOSTA[tv.p], a - s.x / 2, a + s.x / 2); } // sofá encostado: a parede de trás fica ocupada
        const md = tamanho('mesa_centro').z;
        const tm = 0.03 + dist - s.z - 0.35 - md / 2;
        let [mx, mz] = ao(tm);
        if (sofa) { if (lat) mz = sofa[1]; else mx = sofa[0]; }
        const corTapete = r() < 0.5 ? '#c0392b' : '#5c6bc0';
        if (sofa && tm - md / 2 - (0.03 + tv.d) >= 0.75) {
          semFechar(M, vg, c, () => {
            movel(M, 'tapete', mx, c.y, mz, tv.p === 'o' || tv.p === 'l' ? 90 : 0, { cor: corTapete });
            return movel(M, 'mesa_centro', mx, c.y + 0.02, mz, tv.p === 'o' || tv.p === 'l' ? 90 : 0);
          });
        }
      }
      if (!temSofa) {
        // sem parede livre para a TV (ou sofá sem lugar na frente dela): sofá encostado de frente para a sala e mesinha
        const so = semFechar(M, vg, c, () => tentar(M, vg, pref.filter((p) => p !== tv?.p), 'sofa', false, 'centro'));
        if (so) {
          const md = tamanho('mesa_centro').z; const t = 0.03 + so.d + 0.35 + md / 2;
          const [mx, mz] = so.p === 'o' ? [c.x0 + t, so.z] : so.p === 'l' ? [c.x1 - t, so.z] : so.p === 's' ? [so.x, c.z0 + t] : [so.x, c.z1 - t];
          if (fundura(c, so.p) - t - md / 2 >= 0.8) semFechar(M, vg, c, () => movel(M, 'mesa_centro', mx, c.y + 0.02, mz, so.p === 'o' || so.p === 'l' ? 90 : 0));
        }
      }
      // kitnet: a cozinha é um canto da sala (geladeira, pia e fogão)
      if (c.cozinhaJunto) for (const [id, alto] of [['geladeira', true], ['pia', false], ['fogao', false]]) semFechar(M, vg, c, () => tentar(M, vg, ['l', 's', 'n', 'o'], id, alto, 'inicio'));
      else semFechar(M, vg, c, () => tentar(M, vg, ['s', 'n', 'l', 'o'], 'estante_livros', true, 'centro'));
      semFechar(M, vg, c, () => tentar(M, vg, ['n', 's', 'l', 'o'], 'planta_vaso', false, 'fim'));
      semFechar(M, vg, c, () => tentar(M, vg, ['s', 'o', 'l', 'n'], 'luminaria_chao', false, 'inicio'));
      luzTeto(M, c, true);
      break;
    }
    case 'cozinha': {
      tentar(M, vg, ['l', 's', 'o', 'n'], 'geladeira', true, 'inicio');
      tentar(M, vg, ['l', 's', 'o', 'n'], 'pia', false, 'centro');
      tentar(M, vg, ['l', 's', 'o', 'n'], 'fogao', false, 'centro');
      semFechar(M, vg, c, () => tentar(M, vg, ['s', 'l', 'n', 'o'], 'lixeira_cozinha', false, 'fim'));
      // mesa com cadeiras no meio (se couber)
      const mx = c.mesa?.[0] ?? (c.x0 + c.x1) / 2 - (W > 3 ? 0.3 : 0); const mz = c.mesa?.[1] ?? (c.z0 + c.z1) / 2 + 0.2;
      if (W >= 2.6 && D >= 2.4) {
        // tenta o meio e alguns lugares vizinhos: fica o primeiro que deixa passagem (caminhos.js)
        for (const [dx, dz] of [[0, 0], [0, 0.3], [0, -0.3], [0.3, 0], [-0.3, 0], [0.3, 0.3], [-0.3, 0.3], [0, 0.5], [0, -0.5]]) {
          const ok = semFechar(M, vg, c, () => {
            const x = mx + dx; const z = mz + dz;
            movel(M, 'mesa_madeira', x, c.y, z, 0);
            // cadeiras nas cabeceiras: a mesa fica estreita no sentido da pia e sobra passagem dos dois lados
            const mw = tamanho('mesa_madeira').x;
            for (const [ex, g] of [[-(mw / 2 + 0.2), 90], [mw / 2 + 0.2, -90]]) movel(M, 'cadeira_madeira', x + ex, c.y, z, g);
            return movel(M, 'fruteira', x, c.y + 0.77, z) || true;
          }, true);
          if (ok) break;
        }
      }
      luzTeto(M, c);
      break;
    }
    case 'quarto': case 'quarto2': case 'hotel': {
      // quarto pequeno (kitnet): cama de solteiro no canto
      const peq = c.tipo !== 'quarto2' && Math.min(W, D) < 2.4;
      const pc = peq ? { largura: 0.9 } : {};
      const idc = c.tipo === 'quarto2' ? 'beliche' : 'cama';
      const s = tamanho(idc, pc);
      let cama = null;
      // cabeceira numa parede sem janela (ou embaixo dela, se não houver), longe da frente das portas
      let primeira = null;
      for (const alto of [true, false]) {
        for (const p of ['l', 'o', 's', 'n']) {
          if (cama || fundura(c, p) < s.z + (peq ? 0.08 : 0.7)) continue;
          const pos = vg.achar(p, s.x + 0.1, alto, peq ? 'inicio' : 'centro');
          if (pos === null) continue;
          const [bx, bz] = p === 'o' ? [c.x0 + 0.03 + s.z / 2, pos] : p === 'l' ? [c.x1 - 0.03 - s.z / 2, pos] : p === 's' ? [pos, c.z0 + 0.03 + s.z / 2] : [pos, c.z1 - 0.03 - s.z / 2];
          if (longeDasPortas(c, bx, bz, ...(p === 'o' || p === 'l' ? [s.z, s.x] : [s.x, s.z]).map((v) => v - 0.8))) cama = { p, ...encostar(M, vg, p, idc, pos, pc) };
          else primeira ||= { p, pos };
        }
      }
      if (!cama && primeira) cama = { p: primeira.p, ...encostar(M, vg, primeira.p, idc, primeira.pos, pc) };
      if (cama && c.tipo !== 'quarto2') {
        for (const sg of [-1, 1]) {
          const pos = (cama.p === 'o' || cama.p === 'l' ? cama.z : cama.x) + sg * (s.x / 2 + 0.3);
          const ok = vg.livre[cama.p].baixo.some(([a, b]) => pos - 0.23 >= a && pos + 0.23 <= b);
          if (ok) encostar(M, vg, cama.p, 'criado_mudo', pos);
        }
      }
      if (c.tipo === 'hotel') { tentar(M, vg, cama ? [OPOSTA[cama.p], 's', 'n'] : ['s', 'n'], 'tv', true, 'centro'); tentar(M, vg, ['s', 'n', 'o', 'l'], 'poltrona_madeira', false, 'fim'); }
      else { semFechar(M, vg, c, () => tentar(M, vg, cama ? [OPOSTA[cama.p], 's', 'n', 'o', 'l'] : ['s', 'n'], 'guarda_roupa', true, 'centro')); semFechar(M, vg, c, () => tentar(M, vg, ['s', 'n', 'o', 'l'], 'comoda_madeira', false, 'fim')); }
      if (cama && W > 2.6 && D > 2.6) movel(M, 'tapete', (c.x0 + c.x1) / 2, c.y, (c.z0 + c.z1) / 2, 0, { cor: c.tipo === 'quarto2' ? '#81c784' : '#b39ddb' });
      luzTeto(M, c);
      break;
    }
    case 'banheiro': case 'lavabo': {
      tentar(M, vg, ['s', 'o', 'l', 'n'], 'vaso_sanitario', false, 'inicio');
      tentar(M, vg, ['o', 'l', 's', 'n'], 'pia_banheiro', true, 'centro');
      if (c.tipo === 'banheiro' && W > 1.5 && D > 1.5) {
        // box no canto (x1, z0) com chuveiro e vidro
        const bx0 = c.x1 - 0.9; const bz1 = c.z0 + 0.9;
        movel(M, 'chuveiro', c.x1 - 0.45, c.y, c.z0 + 0.05 + tamanho('chuveiro').z / 2, 0);
        M.caixa('interior|opaco', '#e0f2f1', bx0, c.y, c.z0, c.x1, c.y + 0.06, bz1);
        M.caixa('interior|vidro', '#ffffff', bx0 - 0.01, c.y + 0.06, c.z0, bx0 + 0.01, c.y + 1.95, bz1);
        M.caixa('interior|vidro', '#ffffff', bx0, c.y + 0.06, bz1 - 0.01, c.x1, c.y + 1.95, bz1 + 0.01);
        M.caixa('interior|opaco', '#b0bec5', bx0 - 0.015, c.y + 1.95, c.z0, bx0 + 0.015, c.y + 1.99, bz1 + 0.015);
        M.caixa('interior|opaco', '#b0bec5', bx0, c.y + 1.95, bz1 - 0.015, c.x1, c.y + 1.99, bz1 + 0.015);
        vg.ocupar('l', c.z0, bz1 + 0.1); vg.ocupar('s', bx0 - 0.1, c.x1);
        movel(M, 'tapete_banheiro', bx0 - 0.4, c.y, bz1 + 0.35, 90);
      }
      luzTeto(M, c);
      break;
    }
    case 'escritorio': {
      const n = Math.max(1, Math.floor((W - 0.4) / 1.5));
      for (let i = 0; i < n; i++) {
        const x = c.x0 + 0.2 + (i + 0.5) * ((W - 0.4) / n);
        const z = (c.z0 + c.z1) / 2;
        movel(M, 'escrivaninha_madeira', x, c.y, z, 0);
        movel(M, 'computador', x, c.y + 0.76, z - 0.05, 0);
        movel(M, 'cadeira_escritorio', x, c.y, z + 0.6, 180);
      }
      tentar(M, vg, ['s', 'n'], 'planta_vaso', false, 'fim');
      luzTeto(M, c);
      break;
    }
    case 'hall': case 'portaria': {
      if (c.tipo === 'portaria') tentar(M, vg, ['s', 'o', 'l'], 'balcao', false, 'centro');
      tentar(M, vg, ['o', 'l', 's', 'n'], 'planta_vaso', false, 'inicio');
      if (c.tipo === 'portaria') tentar(M, vg, ['l', 'o', 'n'], 'sofa', false, 'centro');
      luzTeto(M, c);
      break;
    }
    case 'loja': {
      const [ta, tb] = c.cores || ['#e53935', '#1e88e5'];
      tentar(M, vg, ['o', 'l'], 'balcao', false, 'centro');
      const fundo = c.z0 + 0.04;
      for (let x = c.x0 + 0.35; x + 0.6 < c.x1 - 0.3; x += 1.25) {
        M.caixa('interior|opaco', '#8d6e63', x, c.y, fundo, x + 1.15, c.y + 2.0, fundo + 0.4);
        for (let k = 0; k < 4; k++) {
          const y = c.y + 0.25 + k * 0.45;
          M.caixa('interior|opaco', '#d7ccc8', x + 0.04, y - 0.03, fundo + 0.02, x + 1.11, y, fundo + 0.4);
          for (let j = 0; j < 5; j++) { const h = 0.18 + r() * 0.18; M.caixa('interior|opaco', [ta, tb, '#fdd835', '#43a047', '#ff7043', '#ab47bc'][Math.floor(r() * 6)], x + 0.07 + j * 0.21, y, fundo + 0.1, x + 0.24 + j * 0.21, y + h, fundo + 0.32); }
        }
      }
      for (let i = 0; i < 2; i++) { const x = c.x0 + (c.x1 - c.x0) * (0.3 + i * 0.4); M.caixa('interior|opaco', '#f4f1ea', x - 0.5, c.y + c.H - 0.04, (c.z0 + c.z1) / 2 - 0.2, x + 0.5, c.y + c.H, (c.z0 + c.z1) / 2 + 0.2); M.caixa('interior|brilho', '#fff8e8', x - 0.45, c.y + c.H - 0.07, (c.z0 + c.z1) / 2 - 0.15, x + 0.45, c.y + c.H - 0.04, (c.z0 + c.z1) / 2 + 0.15); }
      break;
    }
    case 'garagem': {
      tentar(M, vg, ['s', 'o', 'l'], 'estante_garagem', true, 'centro');
      luzTeto(M, c);
      break;
    }
    default: luzTeto(M, c);
  }
}

// móveis de caixas simples (andares altos dos prédios: o que se vê da rua, com poucos triângulos)
function mobiliaSimples(M, c, r) {
  const k = 'interior|opaco'; const y = c.y;
  const W = c.x1 - c.x0; const D = c.z1 - c.z0;
  const cx = (c.x0 + c.x1) / 2; const cz = (c.z0 + c.z1) / 2;
  const fz = c.fundo ?? c.z0; const sg = fz < cz ? 1 : -1; // parede do fundo do cômodo (longe da janela)
  const zf = (d) => fz + sg * d;
  const cor = ['#7986cb', '#e57373', '#81c784', '#ffb74d', '#a1887f', '#90a4ae'][Math.floor(r() * 6)];
  const zz = (a, b) => [Math.min(zf(a), zf(b)), Math.max(zf(a), zf(b))];
  if (c.tipo === 'sala') {
    let [z0, z1] = zz(0.05, 0.9); M.caixa(k, cor, cx - 0.95, y, z0, cx + 0.95, y + 0.42, z1);
    [z0, z1] = zz(0.05, 0.25); M.caixa(k, cor, cx - 0.95, y + 0.42, z0, cx + 0.95, y + 0.85, z1);
    [z0, z1] = zz(1.6, 1.9); if (D > 2.4) M.caixa(k, '#6d4c41', cx - 0.4, y, z0, cx + 0.4, y + 0.42, z1);
    if (W > 2.6) { [z0, z1] = zz(0.05, 0.4); M.caixa(k, '#8d6e63', c.x0 + 0.1, y, z0, c.x0 + 0.9, y + 1.7, z1); }
  } else if (c.tipo === 'quarto' || c.tipo === 'hotel') {
    let [z0, z1] = zz(0.05, 2.05); M.caixa(k, '#8d6e63', cx - 0.75, y, z0, cx + 0.75, y + 0.35, z1);
    M.caixa(k, '#fafafa', cx - 0.7, y + 0.35, z0 + 0.05, cx + 0.7, y + 0.55, z1 - 0.05);
    [z0, z1] = sg > 0 ? [zf(0.9), zf(1.95)] : [zf(1.95), zf(0.9)]; M.caixa(k, cor, cx - 0.71, y + 0.55, z0, cx + 0.71, y + 0.6, z1);
    [z0, z1] = zz(0.05, 0.15); M.caixa(k, '#6d4c41', cx - 0.75, y, z0, cx + 0.75, y + 1.0, z1);
    if (W > 2.8) { [z0, z1] = zz(0.05, 0.65); M.caixa(k, '#a1887f', c.x1 - 0.95, y, z0, c.x1 - 0.1, y + 2.0, z1); }
  } else if (c.tipo === 'cozinha') {
    let [z0, z1] = zz(0.05, 0.65); M.caixa(k, '#eceff1', c.x0 + 0.1, y, z0, c.x0 + 0.8, y + 1.8, z1);
    M.caixa(k, '#cfd8dc', c.x0 + 0.85, y, z0, Math.min(c.x1 - 0.1, c.x0 + 2.6), y + 0.9, z1);
    [z0, z1] = zz(1.4, 2.2); if (D > 2.6) M.caixa(k, '#a1887f', cx - 0.5, y, z0, cx + 0.5, y + 0.76, z1);
  } else if (c.tipo === 'escritorio') {
    const n = Math.max(1, Math.floor((W - 0.4) / 1.6));
    for (let i = 0; i < n; i++) {
      const x = c.x0 + 0.2 + (i + 0.5) * ((W - 0.4) / n);
      M.caixa(k, '#bcaaa4', x - 0.6, y + 0.72, cz - 0.35, x + 0.6, y + 0.77, cz + 0.35);
      M.caixa(k, '#8d6e63', x - 0.58, y, cz - 0.33, x - 0.52, y + 0.72, cz + 0.33);
      M.caixa(k, '#8d6e63', x + 0.52, y, cz - 0.33, x + 0.58, y + 0.72, cz + 0.33);
      M.caixa(k, '#263238', x - 0.25, y + 0.77, cz - 0.2, x + 0.25, y + 1.1, cz - 0.16);
      M.caixa('interior|tela', '#90caf9', x - 0.22, y + 0.8, cz - 0.16, x + 0.22, y + 1.07, cz - 0.15);
      M.caixa(k, '#37474f', x - 0.22, y, cz + 0.45, x + 0.22, y + 0.48, cz + 0.85);
    }
  }
  M.caixa('interior|brilho', '#fff6e0', cx - 0.3, y + c.H - 0.05, cz - 0.3, cx + 0.3, y + c.H, cz + 0.3);
}

// ---------------- CASA ----------------
// spec: { L, P, andares, cor, cor2, telha, moldura, porta, base, telhado, varanda, garagem, muro, chamine, veneziana,
//         madeira, tijolo, palafita, moderna, neve, janelaAberta, interior, semente }
const TW = 0.18; const TI = 0.1; const PE = 2.8; const LAJE = 0.2; const FL = PE + LAJE; const FORRO = 0.12;
const PISO = { sala: '#c8a27a', quarto: '#b98d62', quarto2: '#c8a27a', cozinha: '#e8e2d4', banheiro: '#dfe9ee', lavabo: '#dfe9ee', hall: '#c8a27a', garagem: '#9e9e9e', escritorio: '#b0bec5', hotel: '#9c7b63', portaria: '#d6d0c4', loja: '#e8e2d4' };
const PAREDE_IN = { sala: '#f6efe2', quarto: '#e8eef7', quarto2: '#f1f8e9', cozinha: '#fffaf0', banheiro: '#e0f2f1', lavabo: '#e0f2f1', hall: '#f6efe2', garagem: '#e0e0e0', escritorio: '#f5f5f5', hotel: '#f3e9dc', portaria: '#efebe9', loja: '#fafafa' };

// planta da casa: cômodos, paredes internas (com vãos), aberturas nas paredes de fora, escada e furos de laje
function plantaCasa(s) {
  const { L, P, andares } = s;
  const b = s.b;
  const xi0 = -L / 2 + TW; const xi1 = L / 2 - TW; const zi0 = -P / 2 + TW; const zi1 = P / 2 - TW;
  const Wi = xi1 - xi0; const Di = zi1 - zi0;
  const com = []; const paredes = []; const ab = []; let escada = null; const furos = [];
  const yA = (k) => b + k * FL;
  const add = (tipo, k, x0, x1, z0, z1, extra = {}) => { const c = { tipo, andar: k, x0, x1, z0, z1, y: yA(k), H: PE, ...extra }; com.push(c); return c; };
  const jan = (lado, k, a, w, h, comodo, extra = {}) => ab.push({ lado, andar: k, a0: a - w / 2, a1: a + w / 2, v0: yA(k) + (extra.peitoril ?? 1.0), v1: yA(k) + (extra.peitoril ?? 1.0) + h, tipo: 'janela', comodo, ...extra });
  const pJ = s.moderna ? 1.0 : 0; // janelas maiores na casa moderna
  const mini = Wi < 4.6 || Di < 4.4;
  if (mini) {
    // kitnet / casinha: sala+cozinha na frente, quarto e banheiro atrás
    const zm = zi0 + Di * 0.45;
    const xb = xi1 - Math.min(1.7, Wi * 0.4);
    add('sala', 0, xi0, xi1, zm + TI / 2, zi1, { cozinhaJunto: true, pref: ['o', 'l'] });
    add('quarto', 0, xi0, xb - TI / 2, zi0, zm - TI / 2);
    add('banheiro', 0, xb + TI / 2, xi1, zi0, zm - TI / 2);
    paredes.push({ andar: 0, eixo: 'x', c: zm, a0: xi0, a1: xi1, vaos: [[xb - 1.15, xb - 0.15], [xb + 0.2, Math.min(xi1 - 0.08, xb + 1.2)]] });
    paredes.push({ andar: 0, eixo: 'z', c: xb, a0: zi0, a1: zm - TI / 2, vaos: [] });
    ab.push({ lado: 'frente', andar: 0, a0: xi1 - 1.35, a1: xi1 - 0.2, v0: b, v1: b + 2.15, tipo: 'porta', comodo: 'sala' });
    jan('frente', 0, xi0 + (xi1 - 1.4 - xi0) / 2, Math.min(1.4, xi1 - 1.6 - xi0), 1.1, 'sala', { livre: true });
    jan('oeste', 0, (zm + zi1) / 2, 1.0, 1.0, 'sala');
    jan('fundo', 0, -(xi0 + xb) / 2, Math.min(1.0, xb - xi0 - 0.6), 1.0, 'quarto');
    jan('fundo', 0, -(xb + xi1) / 2, 0.5, 0.5, 'banheiro', { peitoril: 1.5 });
    return { com, paredes, ab, escada, furos, yTop: yA(0) + PE, xi0, xi1, zi0, zi1 };
  }
  if (andares === 1) {
    const zm = zi1 - Di * 0.52;
    const largo = Wi >= 7.6;
    const xs = xi0 + Wi * (largo ? 0.5 : 0.58);
    const bw = largo ? 1.7 : Math.min(2.2, Wi * 0.38);
    const sala = add('sala', 0, xi0, xs - TI / 2, zm + TI / 2, zi1);
    add('cozinha', 0, xs + TI / 2, xi1, zm + TI / 2, zi1);
    const xq = largo ? xs : xi1 - bw;
    add('quarto', 0, xi0, xq - TI / 2, zi0, zm - TI / 2);
    add('banheiro', 0, xq + TI / 2, largo ? xq + bw : xi1, zi0, zm - TI / 2);
    if (largo) add('quarto2', 0, xq + bw + TI, xi1, zi0, zm - TI / 2);
    // paredes internas: frente/fundo (z = zm), sala|cozinha (x = xs), quarto|banheiro(|quarto2)
    const vz = [[xs - 1.15, xs - 0.15], [xq + 0.25, xq + 1.25]]; // vãos de 1 m: quem anda passa com folga (caminhos.js)
    if (largo) vz.push([xi1 - 1.3, xi1 - 0.3]);
    paredes.push({ andar: 0, eixo: 'x', c: zm, a0: xi0, a1: xi1, vaos: vz });
    paredes.push({ andar: 0, eixo: 'z', c: xs, a0: zm + TI / 2, a1: zi1, vaos: [[zm + 0.25, zm + 1.3]] });
    paredes.push({ andar: 0, eixo: 'z', c: xq, a0: zi0, a1: zm - TI / 2, vaos: [] });
    if (largo) paredes.push({ andar: 0, eixo: 'z', c: xq + bw + TI / 2, a0: zi0, a1: zm - TI / 2, vaos: [] });
    // de fora
    const pw = s.varanda === 'colunas' && L >= 8 ? 1.5 : 1.15;
    ab.push({ lado: 'frente', andar: 0, a0: xs - 0.35 - pw, a1: xs - 0.35, v0: b, v1: b + 2.15, tipo: 'porta', comodo: 'sala' });
    const sw = Math.min(1.6 + pJ, xs - 0.6 - pw - xi0 - 0.5);
    jan('frente', 0, xi0 + 0.25 + sw / 2 + Math.max(0, (xs - 0.6 - pw - xi0 - 0.5 - sw) / 2), sw, 1.2, 'sala', { livre: true, entrada: true });
    jan('frente', 0, (xs + xi1) / 2, Math.min(1.2, xi1 - xs - 0.6), 1.1, 'cozinha', { livre: true });
    jan('oeste', 0, (zm + zi1) / 2, Math.min(1.4, (zi1 - zm) - 0.7), 1.1, 'sala', { livre: !s.garagemOeste });
    jan('leste', 0, -(zm + zi1) / 2 + 0, 1.1, 0.9, 'cozinha', { peitoril: 1.2, livre: !s.garagem });
    jan('oeste', 0, (zi0 + zm) / 2, 1.2, 1.1, 'quarto');
    jan('fundo', 0, -(xi0 + xq) / 2, 1.2, 1.1, 'quarto');
    jan('fundo', 0, -(xq + (largo ? xq + bw : xi1)) / 2, 0.55, 0.5, 'banheiro', { peitoril: 1.55 });
    if (largo) { jan('fundo', 0, -(xq + bw + xi1) / 2, 1.1, 1.1, 'quarto2'); jan('leste', 0, -(zi0 + zm) / 2, 1.1, 1.1, 'quarto2', { livre: !s.garagem }); }
    sala.pref = ['o', 's', 'n', 'l'];
    return { com, paredes, ab, escada, furos, yTop: yA(0) + PE, xi0, xi1, zi0, zi1 };
  }
  // ---- sobrado (2 andares): escada ao longo do fundo, corredor em cima ----
  const Db = Math.min(2.4, Di * 0.36);
  const zm = zi0 + Db + TI / 2;
  const xs = xi0 + Wi * 0.58;
  const xl = xi0 + 1.6; // fim do lavabo/banheiro
  const n = 15; const piso = 0.25; const run = n * piso;
  const xa = Math.min(xl + TI + 0.1, xi1 - run - 0.1);
  const ze = zi0 + 0.95;
  escada = { x0: xa, x1: xa + run, z0: zi0, z1: ze, n, y0: yA(0), alt: FL };
  furos.push({ andar: 1, x0: xa, x1: xa + run, z0: zi0, z1: ze + 0.05 });
  // térreo
  const sala = add('sala', 0, xi0, xs - TI / 2, zm + TI / 2, zi1, { pref: ['o', 'n', 's', 'l'] });
  add('cozinha', 0, xs + TI / 2, xi1, zm + TI / 2, zi1);
  add('lavabo', 0, xi0, xl, zi0, zm - TI / 2);
  add('hall', 0, xl + TI, xi1, zi0, zm - TI / 2, { semMoveis: true });
  paredes.push({ andar: 0, eixo: 'x', c: zm, a0: xi0, a1: xi1, vaos: [[Math.max(xl + 0.25, xs - 2.3), xs - 0.3], [xs + 0.25, Math.min(xi1 - 0.2, xs + 1.3)]] });
  paredes.push({ andar: 0, eixo: 'z', c: xs, a0: zm + TI / 2, a1: zi1, vaos: [[zm + 0.25, zm + 1.3]] });
  paredes.push({ andar: 0, eixo: 'z', c: xl + TI / 2, a0: zi0, a1: zm - TI / 2, vaos: [[ze + 0.1, Math.min(zm - 0.1, ze + 1.1)]] });
  ab.push({ lado: 'frente', andar: 0, a0: xs - 1.55, a1: xs - 0.4, v0: b, v1: b + 2.15, tipo: 'porta', comodo: 'sala' });
  const sw = Math.min(1.6 + pJ, xs - 1.85 - xi0 - 0.4);
  jan('frente', 0, xi0 + 0.2 + sw / 2 + Math.max(0, (xs - 1.85 - xi0 - 0.4 - sw) / 2), sw, 1.2, 'sala', { livre: true, entrada: true });
  jan('frente', 0, (xs + xi1) / 2, Math.min(1.2, xi1 - xs - 0.6), 1.1, 'cozinha', { livre: true });
  jan('oeste', 0, (zm + zi1) / 2, Math.min(1.4, zi1 - zm - 0.8), 1.1, 'sala', { livre: !s.garagemOeste });
  jan('leste', 0, -(zm + zi1) / 2, 1.1, 0.9, 'cozinha', { peitoril: 1.2, livre: !s.garagem });
  jan('fundo', 0, -(xi0 + xl) / 2, 0.5, 0.5, 'lavabo', { peitoril: 1.55 });
  // andar de cima
  const xm = xi0 + Wi * 0.55;
  add('quarto', 1, xi0, xm - TI / 2, zm + TI / 2, zi1);
  add('quarto2', 1, xm + TI / 2, xi1, zm + TI / 2, zi1);
  add('banheiro', 1, xi0, xl, zi0, zm - TI / 2);
  add('hall', 1, xl + TI, xi1, zi0, zm - TI / 2, { semMoveis: true, corrimao: true });
  paredes.push({ andar: 1, eixo: 'x', c: zm, a0: xi0, a1: xi1, vaos: [[Math.max(xl + 0.3, xm - 1.1), Math.max(xl + 1.1, xm - 0.3)], [xm + 0.3, xm + 1.1]] });
  paredes.push({ andar: 1, eixo: 'z', c: xm, a0: zm + TI / 2, a1: zi1, vaos: [] });
  paredes.push({ andar: 1, eixo: 'z', c: xl + TI / 2, a0: zi0, a1: zm - TI / 2, vaos: [[ze + 0.15, Math.min(zm - 0.15, ze + 0.95)]] });
  jan('frente', 1, (xi0 + xm) / 2, Math.min(1.6 + pJ, xm - xi0 - 0.8), 1.2, 'quarto', { livre: true });
  jan('frente', 1, (xm + xi1) / 2, Math.min(1.3 + pJ, xi1 - xm - 0.8), 1.2, 'quarto2', { livre: true });
  jan('oeste', 1, (zm + zi1) / 2, 1.2, 1.1, 'quarto', { livre: true });
  jan('leste', 1, -(zm + zi1) / 2, 1.2, 1.1, 'quarto2', { livre: true });
  jan('fundo', 1, -(xi0 + xl) / 2, 0.5, 0.5, 'banheiro', { peitoril: 1.55 });
  jan('fundo', 1, -(xa + run / 2 + 0.6), 1.4, 1.0, 'hall');
  sala.escada = true;
  return { com, paredes, ab, escada, furos, yTop: yA(1) + PE, xi0, xi1, zi0, zi1 };
}

function casa72(g, s, p) {
  const M = new Montador();
  const r = rng(s.semente ?? 7);
  s.b = (s.palafita || 0) + 0.3;
  s.portaAberta = !!p.portaAberta;
  const pl = plantaCasa(s);
  if (s.semLados?.length) pl.ab = pl.ab.filter((a) => a.tipo === 'porta' || !s.semLados.includes(a.lado));
  const { L, P } = s;
  const y0 = s.palafita || 0; const b = s.b;
  const parede = s.cor; const mold = s.moldura || '#ffffff';
  const yTop = pl.yTop;
  // base (rodapé de fora) e palafitas
  const rod = s.base || '#bdb6a6'; const e = 0.08;
  M.caixa('casca|opaco', rod, -L / 2 - e, y0, P / 2, L / 2 + e, b - 0.04, P / 2 + e);
  M.caixa('casca|opaco', rod, -L / 2 - e, y0, -P / 2 - e, L / 2 + e, b - 0.04, -P / 2);
  M.caixa('casca|opaco', rod, L / 2, y0, -P / 2, L / 2 + e, b - 0.04, P / 2);
  M.caixa('casca|opaco', rod, -L / 2 - e, y0, -P / 2, -L / 2, b - 0.04, P / 2);
  if (s.palafita) {
    for (const x of [-L / 2 + 0.15, 0, L / 2 - 0.15]) for (const z of [-P / 2 + 0.15, P / 2 - 0.15, ...(s.varanda ? [P / 2 + 1.5] : [])]) M.caixa('casca|opaco', '#6d4c41', x - 0.12, 0, z - 0.12, x + 0.12, y0 + (z > P / 2 ? 0 : 0.001), z + 0.12);
    M.caixa('casca|opaco', '#8d6e63', -L / 2, y0 - 0.12, -P / 2, L / 2, y0, P / 2);
  }
  // paredes de fora com os vãos
  const vaos = { frente: [], fundo: [], leste: [], oeste: [] };
  for (const a of pl.ab) vaos[a.lado].push(a);
  const conv = (lado, v) => (lado === 'frente' || lado === 'oeste' ? v : { ...v, a0: -v.a1, a1: -v.a0 });
  // frente/fundo correm em x (fundo: a = -x); leste/oeste correm em z (leste: a = -z)
  paredeComVaos(M, 'casca|opaco', parede, 'x', P / 2 - TW / 2, TW, -L / 2, L / 2, y0, yTop, vaos.frente.map((v) => conv('frente', v)));
  paredeComVaos(M, 'casca|opaco', parede, 'x', -P / 2 + TW / 2, TW, -L / 2, L / 2, y0, yTop, vaos.fundo.map((v) => conv('fundo', v)));
  paredeComVaos(M, 'casca|opaco', parede, 'z', L / 2 - TW / 2, TW, -P / 2 + TW, P / 2 - TW, y0, yTop, vaos.leste.map((v) => conv('leste', v)));
  paredeComVaos(M, 'casca|opaco', parede, 'z', -L / 2 + TW / 2, TW, -P / 2 + TW, P / 2 - TW, y0, yTop, vaos.oeste.map((v) => conv('oeste', v)));
  // faixas de tábua / tijolo / friso entre andares (só na face de fora, saliente)
  // tábuas (madeira) ou juntas de argamassa do tijolo aparente (obra): faixas salientes só na face de fora
  const fx = s.madeira ? { passo: 0.32, alto: 0.03, sai: 0.025, cor: s.cor2 || '#8d6e4a' } : s.obra ? { passo: 0.2, alto: 0.012, sai: 0.008, cor: '#d6b49a' } : null;
  if (fx) for (let y = y0 + (s.obra ? 0.2 : 0.35); y < yTop - (s.obra ? 0.35 : 0.1); y += fx.passo) {
    for (const [lado, eixo] of [['frente', 'x'], ['fundo', 'x'], ['leste', 'z'], ['oeste', 'z']]) {
      const sgn = lado === 'frente' || lado === 'leste' ? 1 : -1;
      const c = (eixo === 'x' ? P / 2 : L / 2) * sgn;
      const vs = vaos[lado].map((v) => conv(lado, v)).filter((v) => y + 0.03 > v.v0 - 0.12 && y < v.v1 + 0.12);
      const A = eixo === 'x' ? L / 2 : P / 2;
      let ivs = [[-A, A]];
      for (const v of vs) ivs = tirar(ivs, [[v.a0 - 0.02, v.a1 + 0.02]]).map(([a0, a1]) => [a0 - 0.1, a1 + 0.1]).map(([a0, a1]) => [Math.max(-A, a0), Math.min(A, a1)]);
      for (const [a0, a1] of ivs) { const e0 = Math.min(c, c + sgn * fx.sai); const e1 = Math.max(c, c + sgn * fx.sai); if (eixo === 'x') M.caixa('casca|opaco', fx.cor, a0, y, e0, a1, y + fx.alto, e1); else M.caixa('casca|opaco', fx.cor, e0, y, a0, e1, y + fx.alto, a1); }
    }
  }
  if (s.andares === 2 && s.faixa) {
    const y = b + FL - LAJE; const t = 0.04;
    M.caixa('casca|opaco', s.faixa, -L / 2 - t, y, P / 2, L / 2 + t, y + 0.18, P / 2 + t);
    M.caixa('casca|opaco', s.faixa, -L / 2 - t, y, -P / 2 - t, L / 2 + t, y + 0.18, -P / 2);
    M.caixa('casca|opaco', s.faixa, L / 2, y, -P / 2, L / 2 + t, y + 0.18, P / 2);
    M.caixa('casca|opaco', s.faixa, -L / 2 - t, y, -P / 2, -L / 2, y + 0.18, P / 2);
  }
  // portas e janelas
  const janelas = [];
  for (const a of pl.ab) {
    const w = a.a1 - a.a0;
    // posição do vão no mundo: frente/oeste a = coordenada; fundo/leste a = -coordenada
    const mundoA = (a.lado === 'fundo' || a.lado === 'leste' ? -1 : 1) * (a.a0 + a.a1) / 2; // fundo/leste: "a" corre ao contrário
    const centro = a.lado === 'frente' ? [mundoA, 0, P / 2 - TW / 2] : a.lado === 'fundo' ? [mundoA, 0, -P / 2 + TW / 2] : a.lado === 'leste' ? [L / 2 - TW / 2, 0, mundoA] : [-L / 2 + TW / 2, 0, mundoA];
    if (s.obra) vaoObra(M, a.lado, centro, w, a.v0, a.v1, TW, a.tipo === 'porta');
    else if (a.tipo === 'porta') porta(M, a.lado, centro, w, a.v0, a.v1, TW, { cor: s.porta || '#7a4a2b', moldura: mold, vidro: s.moderna, degrau: s.palafita ? null : '#cfcfc8', aberta: !!p.portaAberta });
    if (a.tipo !== 'porta') {
      const i = janelas.length;
      if (!s.obra) janela(M, a.lado, centro, w, a.v0, a.v1, TW, { moldura: s.moderna ? '#2b2f34' : mold, aberta: p.janelaAberta === i, veneziana: a.comodo !== 'banheiro' && a.comodo !== 'lavabo' ? s.veneziana : null });
      const W3 = LADOS[a.lado].W;
      janelas.push({ i, pos: [centro[0] + W3[0] * TW / 2, (a.v0 + a.v1) / 2, centro[2] + W3[2] * TW / 2], normal: [W3[0], 0, W3[2]], largura: w, altura: a.v1 - a.v0, comodo: a.comodo, andar: a.andar, lado: a.lado, livre: !!a.livre, entrada: !!a.entrada });
    }
  }
  // por dentro: lajes, pisos, paredes internas, escada, móveis, luz
  if (s.interior !== false) interiorCasa(M, s, pl, r);
  // forro (teto do último andar) e telhado
  M.caixa('interior|opaco', s.obra ? '#b9b4aa' : '#f4f1ea', pl.xi0, yTop, pl.zi0, pl.xi1, yTop + FORRO, pl.zi1);
  telhado(M, s, yTop, r);
  // anexos: varanda, garagem, muro, chaminé
  anexos(M, s, pl, yTop, r);
  const grupos = montarGrupos(g);
  const vidros = M.malhas(grupos);
  g.userData.pegadasV7 = M.peg; g.userData.portas = M.portas; g.userData.assentos = M.assentos; // V7.3
  fechar(g, grupos, vidros, janelas, s.lod ?? 40, pl.com);
  // luz quente (uma por casa; só acesa de perto): no cômodo da janela aberta (onde a câmera entra) ou na sala
  const alvo = pl.com[janelas[p.janelaAberta]?.comodoIdx] || pl.com.find((c) => c.tipo === 'sala');
  if (alvo && s.interior !== false && !s.obra) luzComodo(grupos.interior, alvo, 1.6);
  if (s.obra) g.userData.semLampada = true;
  return g;
}

// luz pontual no meio do cômodo, meio metro abaixo do teto (intensidade ligada/desligada pelo LOD)
function luzComodo(grupo, c, forca) {
  const l = new THREE.PointLight('#ffd49a', forca, Math.max(5, Math.max(c.x1 - c.x0, c.z1 - c.z0) * 1.6), 1.6);
  l.position.set((c.x0 + c.x1) / 2, c.y + (c.H ?? PE) - 0.5, (c.z0 + c.z1) / 2);
  l.userData.v72Luz = forca;
  grupo.add(l);
  return l;
}

function montarGrupos(g) {
  const grupos = { casca: new THREE.Group(), telhado: new THREE.Group(), interior: new THREE.Group() };
  for (const [k, gr] of Object.entries(grupos)) { gr.name = k; g.add(gr); }
  return grupos;
}
function fechar(g, grupos, vidros, janelas, lod, comodos) {
  // cada janela sabe o cômodo atrás dela (ponto 0.4 m para dentro)
  for (const j of janelas) {
    const x = j.pos[0] - j.normal[0] * 0.45; const z = j.pos[2] - j.normal[2] * 0.45;
    const k = comodos.findIndex((c) => c.andar === j.andar && x >= c.x0 - 0.05 && x <= c.x1 + 0.05 && z >= c.z0 - 0.05 && z <= c.z1 + 0.05);
    if (k >= 0) { j.comodoIdx = k; j.comodo = comodos[k].tipo; }
  }
  g.userData.interior = grupos.interior;
  g.userData.telhado = grupos.telhado;
  g.userData.vidrosV72 = vidros;
  g.userData.janelas = janelas;
  g.userData.lodInterior = lod;
  g.userData.comodosV72 = comodos.map((c) => ({ tipo: c.tipo, andar: c.andar, x0: c.x0, x1: c.x1, z0: c.z0, z1: c.z1, y: c.y }));
  g.userData.casaV72 = true;
}

function interiorCasa(M, s, pl, r) {
  const ki = 'interior|opaco';
  const andares = Math.max(1, ...pl.com.map((c) => c.andar + 1));
  for (let k = 0; k < andares; k++) {
    const y = s.b + k * FL;
    // laje / contrapiso do andar (com furo da escada)
    let rets = [[pl.xi0, pl.zi0, pl.xi1, pl.zi1]];
    for (const f of pl.furos.filter((f) => f.andar === k)) rets = rets.flatMap((rt) => menosRet(rt, [f.x0, f.z0, f.x1, f.z1]));
    for (const [x0, z0, x1, z1] of rets) M.caixa(ki, '#d7d2c8', x0, k === 0 ? s.palafita || 0 : y - LAJE, z0, x1, y - 0.001, z1);
    // pisos dos cômodos (finos, por cima da laje)
    for (const c of pl.com.filter((c) => c.andar === k)) {
      let rr = [[c.x0, c.z0, c.x1, c.z1]];
      for (const f of pl.furos.filter((f) => f.andar === k)) rr = rr.flatMap((rt) => menosRet(rt, [f.x0, f.z0, f.x1, f.z1]));
      for (const [x0, z0, x1, z1] of rr) M.caixa(ki, s.obra ? '#a9a39a' : PISO[c.tipo] || '#c8a27a', x0, y - 0.001, z0, x1, y + 0.012, z1);
      // pintura de dentro: placas finas nas paredes de fora do cômodo (cor do cômodo, deixando os vãos); obra: tijolo cru
      if (!s.obra) pintarComodo(M, c, pl, s);
    }
    // paredes internas
    for (const pa of pl.paredes.filter((p) => p.andar === k)) {
      const vs = pa.vaos.map(([a0, a1]) => ({ a0, a1, v0: y, v1: y + 2.1 }));
      paredeComVaos(M, ki, s.obra ? s.cor : '#f3eee4', pa.eixo, pa.c, TI, pa.a0, pa.a1, y, y + PE, vs);
      if (!s.obra) for (const [a0, a1] of pa.vaos) vaoInterno(M, pa.eixo, pa.c, TI, a0, a1, y, y + 2.1);
    }
  }
  // escada (degraus maciços) e guarda-corpo em volta do furo
  if (pl.escada) {
    const e = pl.escada; const h = e.alt / e.n; const pz = (e.x1 - e.x0) / e.n;
    for (let i = 0; i < e.n; i++) M.caixa(ki, i % 2 ? '#b98d62' : '#c49a6c', e.x0 + i * pz, e.y0, e.z0 + 0.02, e.x0 + (i + 1) * pz, e.y0 + (i + 1) * h, e.z1);
    M.pegarCaixa(e.x0, e.z0, e.x1, e.z1 + 0.12, e.y0, e.y0 + e.alt, 'escada');
    // lado aberto da escada: parede lisa clara embaixo dos degraus e longarina escura acompanhando a subida
    for (let i = 0; i < e.n; i++) M.caixa(ki, '#efe8dc', e.x0 + i * pz, e.y0, e.z1, e.x0 + (i + 1) * pz, e.y0 + (i + 0.5) * h, e.z1 + 0.012);
    {
      const ang = Math.atan2(e.alt, e.x1 - e.x0);
      const m = new THREE.Matrix4().makeRotationZ(ang).setPosition((e.x0 + e.x1) / 2, e.y0 + e.alt / 2 - 0.02, e.z1 + 0.03);
      M.caixaM(ki, '#6d4c41', Math.hypot(e.x1 - e.x0, e.alt) - 0.2, 0.26, 0.04, m);
    }
    const yc = e.y0 + e.alt;
    for (let x = e.x0 + 0.05; x <= e.x1; x += 0.55) M.caixa(ki, '#5d4037', x - 0.025, yc, e.z1 + 0.06, x + 0.025, yc + 0.95, e.z1 + 0.11);
    M.caixa(ki, '#5d4037', e.x0, yc + 0.92, e.z1 + 0.04, e.x1, yc + 0.98, e.z1 + 0.13);
    M.caixa(ki, '#5d4037', e.x0 - 0.1, yc, e.z0 + 0.1, e.x0 - 0.05, yc + 0.95, e.z1 + 0.11);
    M.caixa(ki, '#5d4037', e.x0 - 0.11, yc + 0.92, e.z0 + 0.05, e.x0 - 0.04, yc + 0.98, e.z1 + 0.13);
    // corrimão subindo junto da parede do fundo
    const m = new THREE.Matrix4().makeRotationZ(Math.atan2(e.alt, e.x1 - e.x0)).setPosition((e.x0 + e.x1) / 2, e.y0 + e.alt / 2 + 0.9, e.z0 + 0.06);
    M.caixaM(ki, '#5d4037', Math.hypot(e.x1 - e.x0, e.alt), 0.05, 0.05, m);
  }
  if (s.obra) { materialDeObra(M, s, pl, r); return; }
  for (const c of pl.com) { vaosDoComodo(c, pl); if (!c.semMoveis) mobiliar(M, c, r); }
  for (const c of pl.com) if (c.semMoveis) { luzTeto(M, c); if (c.andar === 0 && pl.escada) { tentar(M, new Vagas(c), ['n'], 'planta_vaso', false, 'fim'); } }
}

// casa em obra por dentro: escoras de madeira segurando a laje, tijolos, cimento, balde e carrinho
function materialDeObra(M, s, pl, r) {
  const ki = 'interior|opaco'; const madeira = '#b08a5a';
  for (const c of pl.com) {
    const yt = c.y + PE; const W = c.x1 - c.x0; const D = c.z1 - c.z0;
    // escoras: pontaletes de 8 cm com uma travessa embaixo da laje
    const zs = c.z0 + D * 0.5;
    const xs = W > 2.2 ? [c.x0 + W * 0.3, c.x1 - W * 0.3] : [(c.x0 + c.x1) / 2];
    for (const x of xs) M.caixa(ki, madeira, x - 0.04, c.y + 0.012, zs - 0.04, x + 0.04, yt - 0.08, zs + 0.04);
    M.caixa(ki, madeira, Math.min(...xs) - 0.3, yt - 0.08, zs - 0.05, Math.max(...xs) + 0.3, yt, zs + 0.05);
  }
  const sala = pl.com.find((c) => c.tipo === 'sala') || pl.com[0];
  if (sala) {
    vaosDoComodo(sala, pl); const vg = new Vagas(sala);
    tentar(M, vg, ['o', 's', 'l', 'n'], 'pilha_tijolos', false, 'inicio', { brick: s.cor });
    tentar(M, vg, ['s', 'o', 'l', 'n'], 'saco_cimento', false, 'fim', { count: 4 });
    const x = sala.x1 - 0.7; const z = (sala.z0 + sala.z1) / 2 + 0.2;
    movel(M, 'balde', x, sala.y + 0.012, z);
    movel(M, 'carrinho_mao', (sala.x0 + sala.x1) / 2 - 0.3, sala.y + 0.012, (sala.z0 + sala.z1) / 2 + 0.3, 35 + r() * 10);
  }
}

// portas (bloq) e janelas (jan) de cada parede do cômodo, para os móveis não taparem nenhuma
function vaosDoComodo(c, pl) {
  const bloq = { o: [], l: [], s: [], n: [] }; const jan = { o: [], l: [], s: [], n: [] }; const folhas = [];
  const perto = (a, b) => Math.abs(a - b) < 0.06;
  for (const pa of pl.paredes.filter((p) => p.andar === c.andar)) {
    const lado = pa.eixo === 'x' ? (perto(pa.c, c.z1 + TI / 2) ? 'n' : perto(pa.c, c.z0 - TI / 2) ? 's' : null) : (perto(pa.c, c.x1 + TI / 2) ? 'l' : perto(pa.c, c.x0 - TI / 2) ? 'o' : null);
    if (lado) for (const v of pa.vaos) bloq[lado].push(v);
  }
  for (const a of pl.ab.filter((x) => x.andar === c.andar)) {
    const lado = a.lado === 'frente' && perto(c.z1, pl.zi1) ? 'n' : a.lado === 'fundo' && perto(c.z0, pl.zi0) ? 's' : a.lado === 'leste' && perto(c.x1, pl.xi1) ? 'l' : a.lado === 'oeste' && perto(c.x0, pl.xi0) ? 'o' : null;
    if (!lado) continue;
    const v = a.lado === 'fundo' || a.lado === 'leste' ? [-a.a1, -a.a0] : [a.a0, a.a1];
    (a.tipo === 'porta' ? bloq : jan)[lado].push(v);
    // folha da porta de fora: a dobradiça fica no lado -x local da parede (frente/oeste: começo do vão; fundo/leste: fim)
    if (a.tipo === 'porta') folhas.push({ p: lado, a: a.lado === 'frente' || a.lado === 'oeste' ? v[0] + 0.05 : v[1] - 0.05 });
  }
  c.bloq = bloq; c.jan = jan; c.folhas = folhas;
}

// retângulo menos retângulo → até 4 retângulos [x0,z0,x1,z1]
function menosRet([a0, b0, a1, b1], [c0, d0, c1, d1]) {
  if (c1 <= a0 || c0 >= a1 || d1 <= b0 || d0 >= b1) return [[a0, b0, a1, b1]];
  const r = [];
  if (d0 > b0) r.push([a0, b0, a1, d0]);
  if (d1 < b1) r.push([a0, d1, a1, b1]);
  const zb0 = Math.max(b0, d0); const zb1 = Math.min(b1, d1);
  if (c0 > a0) r.push([a0, zb0, c0, zb1]);
  if (c1 < a1) r.push([c1, zb0, a1, zb1]);
  return r;
}

// cor de dentro: placa fina (1 cm) na face de dentro das paredes de FORA que tocam o cômodo, sem cobrir os vãos;
// as paredes internas ficam com a cor clara padrão
function pintarComodo(M, c, pl, s) {
  const cor = PAREDE_IN[c.tipo] || '#f6efe2'; const k = 'interior|opaco'; const t = 0.01;
  const y0 = c.y + 0.012; const y1 = c.y + PE;
  const vaosDo = (lado) => pl.ab.filter((a) => a.lado === lado && a.andar === c.andar)
    .map((a) => ({ ...(lado === 'fundo' || lado === 'leste' ? { a0: -a.a1, a1: -a.a0 } : { a0: a.a0, a1: a.a1 }), v0: Math.max(y0, a.v0), v1: a.v1 }));
  if (Math.abs(c.z1 - pl.zi1) < 1e-3) paredeComVaos(M, k, cor, 'x', pl.zi1 - t / 2, t, c.x0, c.x1, y0, y1, vaosDo('frente'));
  if (Math.abs(c.z0 - pl.zi0) < 1e-3) paredeComVaos(M, k, cor, 'x', pl.zi0 + t / 2, t, c.x0, c.x1, y0, y1, vaosDo('fundo'));
  if (Math.abs(c.x1 - pl.xi1) < 1e-3) paredeComVaos(M, k, cor, 'z', pl.xi1 - t / 2, t, c.z0, c.z1, y0, y1, vaosDo('leste'));
  if (Math.abs(c.x0 - pl.xi0) < 1e-3) paredeComVaos(M, k, cor, 'z', pl.xi0 + t / 2, t, c.z0, c.z1, y0, y1, vaosDo('oeste'));
  // rodapé escuro nas paredes de fora
  void s;
}

function telhado(M, s, yTop, r) {
  const { L, P } = s; const tel = s.telha || '#c8623a'; const k = 'telhado|opaco'; const kc = 'casca|opaco';
  const over = s.beiral ?? 0.45; const t = 0.12;
  const tipo = s.telhado || 'duas_aguas';
  if (tipo === 'obra') {
    // laje de concreto crua, um pouco maior que a casa, com ferros de espera nos pilares (próximo andar)
    M.caixa(kc, '#b9b4aa', -L / 2 - 0.05, yTop, -P / 2 - 0.05, L / 2 + 0.05, yTop + 0.25, P / 2 + 0.05);
    const yb = yTop + 0.25;
    for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, c]) => [a * (L / 2 - 0.13), c * (P / 2 - 0.13)])) {
      for (const [dx, dz] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]]) M.caixa(k, '#5d4037', x + dx - 0.012, yb, z + dz - 0.012, x + dx + 0.012, yb + 0.85, z + dz + 0.012);
    }
    return;
  }
  if (tipo === 'laje') {
    M.caixa(kc, '#d6d2ca', -L / 2 - 0.05, yTop, -P / 2 - 0.05, L / 2 + 0.05, yTop + 0.25, P / 2 + 0.05);
    const pt = 0.12; const ph = 0.6; const yb = yTop + 0.25;
    M.caixa(kc, s.cor2 || s.cor, -L / 2 - 0.05, yb, P / 2 - pt, L / 2 + 0.05, yb + ph, P / 2 + 0.05);
    M.caixa(kc, s.cor2 || s.cor, -L / 2 - 0.05, yb, -P / 2 - 0.05, L / 2 + 0.05, yb + ph, -P / 2 + pt);
    M.caixa(kc, s.cor2 || s.cor, -L / 2 - 0.05, yb, -P / 2 + pt, -L / 2 + pt, yb + ph, P / 2 - pt);
    M.caixa(kc, s.cor2 || s.cor, L / 2 - pt, yb, -P / 2 + pt, L / 2 + 0.05, yb + ph, P / 2 - pt);
    M.caixa(kc, '#f4f4f1', -L / 2 - 0.08, yb + ph, -P / 2 - 0.08, L / 2 + 0.08, yb + ph + 0.06, -P / 2 + pt);
    M.caixa(kc, '#f4f4f1', -L / 2 - 0.08, yb + ph, P / 2 - pt, L / 2 + 0.08, yb + ph + 0.06, P / 2 + 0.08);
    if (!s.semCaixa) { const cx = L * 0.22; const cz = -P * 0.2; M.caixa(kc, '#9e9e9e', cx - 0.7, yb, cz - 0.7, cx + 0.7, yb + 0.2, cz + 0.7); M.caixa(k, '#4f86c6', cx - 0.6, yb + 0.2, cz - 0.6, cx + 0.6, yb + 1.15, cz + 0.6); M.caixa(k, '#3b6ea8', cx - 0.62, yb + 1.15, cz - 0.62, cx + 0.62, yb + 1.25, cz + 0.62); }
    return;
  }
  if (tipo === 'quatro_aguas') {
    const h = s.alturaTelhado ?? Math.min(2.2, P * 0.3);
    const Lx = L / 2 + over; const Sz = P / 2 + over; const yb = yTop - over * (h / (P / 2)); const yt = yTop + h;
    const rl = Math.max(0.1, (L - P) / 2);
    for (const [a, bb, c] of [
      [[-Lx, yb, Sz], [Lx, yb, Sz], [rl, yt, 0]], [[-Lx, yb, Sz], [rl, yt, 0], [-rl, yt, 0]],
      [[Lx, yb, -Sz], [-Lx, yb, -Sz], [-rl, yt, 0]], [[Lx, yb, -Sz], [-rl, yt, 0], [rl, yt, 0]],
      [[Lx, yb, Sz], [Lx, yb, -Sz], [rl, yt, 0]], [[-Lx, yb, -Sz], [-Lx, yb, Sz], [-rl, yt, 0]],
    ]) M.tri(k, tel, a, bb, c);
    M.caixa(k, tel, -rl - 0.15, yt - 0.06, -0.12, rl + 0.15, yt + 0.06, 0.12);
    // testeira (bordas do beiral) e forro do beiral
    M.caixa(kc, '#f4f1ea', -L / 2, yTop - 0.001, P / 2, L / 2, yTop + 0.06, P / 2 + over * 0.9);
    M.caixa(kc, '#f4f1ea', -L / 2, yTop - 0.001, -P / 2 - over * 0.9, L / 2, yTop + 0.06, -P / 2);
    return;
  }
  // duas águas (cumeeira em x; "chale": íngreme), meia água
  const ridgeZ = s.cumeeira === 'z';
  const A = ridgeZ ? P : L; const S = ridgeZ ? L : P; // A = comprimento da cumeeira, S = vão
  const h = tipo === 'chale' ? S * 0.62 : tipo === 'meia_agua' ? 1.0 : (s.alturaTelhado ?? Math.min(1.9, S * 0.28));
  const ov = tipo === 'chale' ? 0.6 : over;
  const ang = Math.atan2(h, tipo === 'meia_agua' ? S : S / 2);
  const rot = (m) => (ridgeZ ? new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(m) : m);
  if (tipo === 'meia_agua') {
    // alta no fundo, baixa na frente
    const len = (S + 2 * ov) / Math.cos(ang);
    const m = rot(new THREE.Matrix4().makeRotationX(ang).setPosition(0, yTop + h / 2 + t / 2 + 0.02, 0));
    M.caixaM(k, tel, A + ov * 2, t, len, m);
    for (const sx of [-1, 1]) {
      const x = sx * (A / 2 - 0.001);
      const pts = ridgeZ ? null : [[x, yTop, S / 2], [x, yTop, -S / 2], [x, yTop + h + 0.02, -S / 2]];
      if (pts) M.tri(kc, s.cor, ...pts);
    }
    return;
  }
  const len = (S / 2 + ov) / Math.cos(ang);
  // beiral das pontas (cortado do lado colado no vizinho, casas geminadas)
  const ovO = !ridgeZ && s.semLados?.includes('oeste') ? 0 : ov; const ovL = !ridgeZ && s.semLados?.includes('leste') ? 0 : ov;
  const LA = A + ovO + ovL; const dx = (ovL - ovO) / 2;
  for (const sg of [-1, 1]) {
    const m = rot(new THREE.Matrix4().makeRotationX(sg * ang).setPosition(dx, yTop + (h - ov * Math.tan(ang)) / 2 + t / 2 + 0.005, (sg * (S / 2 + ov)) / 2));
    M.caixaM(k, tel, LA, t, len, m);
    if (s.neve) {
      const mn = rot(new THREE.Matrix4().makeRotationX(sg * ang).setPosition(dx, yTop + (h - ov * Math.tan(ang)) / 2 + t + 0.06, (sg * (S / 2 + ov)) / 2));
      M.caixaM(k, '#f5f9fc', LA - 0.1, 0.1, len - 0.2, mn);
    }
  }
  M.caixaM(k, tel, LA + (ovO && ovL ? 0.06 : 0), 0.16, 0.32, rot(new THREE.Matrix4().setPosition(dx, yTop + h + t / 2, 0)));
  // oitões (triângulos da parede) nas pontas da cumeeira
  for (const sx of [-1, 1]) {
    const a = sx * A / 2;
    const tr = ridgeZ ? [[S / 2, yTop, a], [-S / 2, yTop, a], [0, yTop + h, a]] : [[a, yTop, S / 2], [a, yTop, -S / 2], [a, yTop + h, 0]];
    M.tri('casca|opaco', s.cor, ...tr);
    if (tipo === 'chale' || s.oitaoJanela) {
      // janelinha redonda no oitão
      const yj = yTop + h * 0.42;
      if (ridgeZ) M.caixa('casca|opaco', '#ffffff', -0.32, yj - 0.32, a - (sx > 0 ? 0 : 0.04), 0.32, yj + 0.32, a + (sx > 0 ? 0.04 : 0));
      else M.caixa('casca|opaco', '#ffffff', a - (sx > 0 ? 0 : 0.04), yj - 0.32, -0.32, a + (sx > 0 ? 0.04 : 0), yj + 0.32, 0.32);
      if (ridgeZ) M.caixa('casca|opaco', '#9cc7e2', -0.24, yj - 0.24, a - (sx > 0 ? 0 : 0.05), 0.24, yj + 0.24, a + (sx > 0 ? 0.05 : 0));
      else M.caixa('casca|opaco', '#9cc7e2', a - (sx > 0 ? 0 : 0.05), yj - 0.24, -0.24, a + (sx > 0 ? 0.05 : 0), yj + 0.24, 0.24);
    }
  }
  void r;
}

function anexos(M, s, pl, yTop, r) {
  const { L, P } = s; const k = 'casca|opaco'; const b = s.b; const y0 = s.palafita || 0;
  const tel = s.telha || '#c8623a';
  if (s.varanda) {
    const fund = s.varanda === 'deck' ? 1.6 : 2.1;
    const largV = s.varanda === 'simples' ? Math.min(L - 1, 4.2) : L - 0.6;
    const cx = s.varanda === 'simples' ? -L / 2 + 0.3 + largV / 2 : 0;
    const piso = s.palafita ? '#a1887f' : '#d8d2c4';
    M.caixa(k, piso, cx - largV / 2, y0 + (s.palafita ? -0.12 : 0), P / 2 + 0.001, cx + largV / 2, b - 0.02, P / 2 + fund);
    const ycob = b + 2.35;
    const cols = largV > 6 ? [-largV / 2 + 0.25, -largV / 6, largV / 6, largV / 2 - 0.25] : [-largV / 2 + 0.2, largV / 2 - 0.2];
    for (const x of cols) {
      M.pegarCaixa(cx + x - 0.13, P / 2 + fund - 0.33, cx + x + 0.13, P / 2 + fund - 0.07, y0, ycob, 'coluna');
      if (s.varanda === 'colunas') { M.caixa(k, s.moldura || '#ffffff', cx + x - 0.13, b - 0.02, P / 2 + fund - 0.33, cx + x + 0.13, b + 0.08, P / 2 + fund - 0.07); M.caixa(k, s.moldura || '#ffffff', cx + x - 0.09, b + 0.08, P / 2 + fund - 0.29, cx + x + 0.09, ycob, P / 2 + fund - 0.11); }
      else M.caixa(k, '#8d6e63', cx + x - 0.07, b - 0.02, P / 2 + fund - 0.27, cx + x + 0.07, ycob, P / 2 + fund - 0.13);
    }
    // viga e cobertura (inclinada, encostada na parede abaixo do beiral)
    M.caixa(k, s.moldura || '#ffffff', cx - largV / 2, ycob, P / 2 + fund - 0.32, cx + largV / 2, ycob + 0.16, P / 2 + fund - 0.08);
    const ang = Math.atan2(0.3, fund);
    const m = new THREE.Matrix4().makeRotationX(ang).setPosition(cx, ycob + 0.16 + 0.15 + 0.06, P / 2 + fund / 2 + 0.05);
    M.caixaM(k, s.varanda === 'deck' ? tel : tel, largV + 0.3, 0.1, (fund + 0.3) / Math.cos(ang), m);
    // guarda-corpo (palafita / deck) e escada até o chão
    if (s.palafita) {
      for (let x = cx - largV / 2 + 0.1; x <= cx + largV / 2 - 0.05; x += 0.4) M.caixa(k, '#ffffff', x - 0.03, b - 0.02, P / 2 + fund - 0.06, x + 0.03, b + 0.85, P / 2 + fund);
      M.caixa(k, '#ffffff', cx - largV / 2, b + 0.85, P / 2 + fund - 0.08, cx + largV / 2 - 1.0, b + 0.92, P / 2 + fund + 0.01);
      const nd = Math.ceil(b / 0.2); const hx = cx + largV / 2 - 0.5;
      for (let i = 0; i < nd; i++) M.caixa(k, '#a1887f', hx - 0.45, (b * i) / nd, P / 2 + fund + (nd - 1 - i) * 0.25, hx + 0.45, (b * (i + 1)) / nd, P / 2 + fund + (nd - i) * 0.25);
    } else if (s.varanda !== 'simples') {
      M.caixa(k, piso, cx - 0.8, 0, P / 2 + fund, cx + 0.8, b / 2, P / 2 + fund + 0.35);
    }
    if (s.rede) {
      const m2 = new THREE.Matrix4().makeRotationZ(0.08).setPosition(cx + 0.6, b + 0.9, P / 2 + fund * 0.55);
      M.caixaM(k, '#ef5350', 1.6, 0.06, 0.6, m2);
    }
  }
  if (s.garagem) {
    const gw = 3.2; const gd = P * 0.8; const gx = L / 2 + gw / 2; const gh = 2.75;
    M.caixa(k, s.cor, gx - gw / 2 - 0.001, 0, -gd / 2, gx + gw / 2, gh, gd / 2 - 0.01);
    M.pegarCaixa(gx - gw / 2, -gd / 2, gx + gw / 2, gd / 2 + 0.04, 0, gh, 'garagem');
    M.caixa(k, typeof s.garagem === 'string' ? s.garagem : '#9e9e9e', gx - 1.3, 0.02, gd / 2 - 0.01, gx + 1.3, 2.25, gd / 2 + 0.04);
    for (let i = 0; i < 6; i++) M.caixa(k, '#bdbdbd', gx - 1.3, 0.3 + i * 0.33, gd / 2 + 0.04, gx + 1.3, 0.33 + i * 0.33, gd / 2 + 0.06);
    M.caixa(k, '#757575', gx - gw / 2 - 0.1, gh, -gd / 2 - 0.1, gx + gw / 2 + 0.1, gh + 0.15, gd / 2 + 0.1);
    M.caixa(k, '#9e9e9e', gx - 1.4, 0, gd / 2, gx + 1.4, 0.03, gd / 2 + 2.5);
  }
  if (s.muro) {
    const zm = P / 2 + (s.varanda ? 2.9 : 2.4);
    for (const sg of [-1, 1]) M.caixa(k, s.cor, sg > 0 ? 0.85 : -L / 2 - 0.4, 0, zm - 0.09, sg > 0 ? L / 2 + 0.4 : -0.85, 1.0, zm + 0.09);
    for (const sg of [-1, 1]) M.caixa(k, s.cor, sg * (L / 2 + 0.4) - 0.09, 0, -P / 2 + 0.5, sg * (L / 2 + 0.4) + 0.09, 1.0, zm - 0.09);
    for (const sg of [-1, 1]) { M.pegarCaixa(sg > 0 ? 0.85 : -L / 2 - 0.4, zm - 0.09, sg > 0 ? L / 2 + 0.4 : -0.85, zm + 0.09, 0, 1.0, 'muro'); M.pegarCaixa(sg * (L / 2 + 0.4) - 0.09, -P / 2 + 0.5, sg * (L / 2 + 0.4) + 0.09, zm - 0.09, 0, 1.0, 'muro'); }
    M.caixa(k, '#f4f4f1', -L / 2 - 0.45, 1.0, zm - 0.12, -0.85, 1.06, zm + 0.12);
    M.caixa(k, '#f4f4f1', 0.85, 1.0, zm - 0.12, L / 2 + 0.45, 1.06, zm + 0.12);
    if (s.portaAberta) {
      // portão aberto: as duas metades giradas para dentro, rente às pontas do muro
      for (const sg of [-1, 1]) {
        for (let d = 0.02; d < 0.8; d += 0.13) M.caixa(k, '#455a64', sg * 0.8 - 0.015 - sg * 0.04, 0.05, zm - 0.03 - d - 0.03, sg * 0.8 + 0.015 - sg * 0.04, 1.0, zm - 0.03 - d);
        M.caixa(k, '#455a64', sg * 0.8 - 0.015 - sg * 0.04, 0.95, zm - 0.83, sg * 0.8 + 0.015 - sg * 0.04, 1.0, zm - 0.03);
      }
    } else {
      for (let x = -0.78; x < 0.8; x += 0.13) M.caixa(k, '#455a64', x, 0.05, zm - 0.02, x + 0.03, 1.0, zm + 0.02);
      M.caixa(k, '#455a64', -0.8, 0.95, zm - 0.03, 0.8, 1.0, zm + 0.03);
      M.pegarCaixa(-0.85, zm - 0.03, 0.85, zm + 0.03, 0, 1.0, 'portao');
    }
  }
  if (s.obra) {
    // pilares de concreto nos cantos (saem 3 cm da parede) e cinta de amarração no alto
    const conc = '#a7a29a';
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const xa = sx * (L / 2 + 0.03); const xb = sx * (L / 2 - 0.24); const za = sz * (P / 2 + 0.03); const zb = sz * (P / 2 - 0.24);
      M.caixa(k, conc, Math.min(xa, xb), y0, Math.min(za, zb), Math.max(xa, xb), yTop, Math.max(za, zb));
    }
    const yc = yTop - 0.3; const e = 0.02;
    M.caixa(k, conc, -L / 2 - e, yc, P / 2 - 0.01, L / 2 + e, yTop, P / 2 + e);
    M.caixa(k, conc, -L / 2 - e, yc, -P / 2 - e, L / 2 + e, yTop, -P / 2 + 0.01);
    M.caixa(k, conc, L / 2 - 0.01, yc, -P / 2, L / 2 + e, yTop, P / 2);
    M.caixa(k, conc, -L / 2 - e, yc, -P / 2, -L / 2 + 0.01, yTop, P / 2);
    // reboco só no pedaço de baixo da parede oeste (placa fina por cima das juntas, deixando os vãos)
    const vo = pl.ab.filter((a) => a.lado === 'oeste');
    paredeComVaos(M, k, '#d8d2c6', 'z', -L / 2 - 0.0075, 0.015, -P / 2 + 0.06, P / 2 - 0.06, y0 + 0.02, b + 1.6, vo);
    // andaime encostado na parede leste e material na frente
    movel(M, 'andaime', L / 2 + 0.75, 0, 0, 90, { andares: 2, largura: Math.min(4, P - 1) }, 'casca');
    movel(M, 'pilha_tijolos', -L / 2 + 0.9, 0, P / 2 + 1.0, 8, { brick: s.cor }, 'casca');
    movel(M, 'saco_cimento', L / 2 - 1.0, 0, P / 2 + 0.9, -6, { count: 6 }, 'casca');
  }
  if (s.chamine) {
    const cx = L / 2 - 1.1; const cz = -P / 4;
    const h = s.telhado === 'laje' ? 1 : 2.4;
    M.caixa('telhado|opaco', '#b8573b', cx - 0.28, yTop + FORRO, cz - 0.28, cx + 0.28, yTop + h, cz + 0.28);
    M.caixa('telhado|opaco', '#8d3b28', cx - 0.33, yTop + h, cz - 0.33, cx + 0.33, yTop + h + 0.12, cz + 0.33);
  }
  if (s.arCondicionado) movel(M, 'ar_condicionado', L / 2 + 0.13, 2.0 - tamanho('ar_condicionado').y, -P / 4, 90, {}, 'casca');
  if (s.toldo) {
    const ang = 0.35; const m = new THREE.Matrix4().makeRotationX(ang).setPosition(0, b + 2.45, P / 2 + 0.45);
    M.caixaM(k, s.toldo, Math.min(3, L - 0.6), 0.06, 1.0, m);
  }
  void pl; void r;
}

// ---------------- PRÉDIO ----------------
// spec: { L, P, n, cor, cor2, vidro (fachada de vidro), varandas, terreo: 'portaria'|'lojas', uso: 'apto'|'escritorio'|'hotel',
//         marquise, caixa, letreiro, janelaAberta, interior, semente, detalheAndares }
const HA = 3.0; const LP = 0.25;
function predio72(g, s, p) {
  const M = new Montador();
  const r = rng(s.semente ?? 11);
  const { L, P, n } = s;
  const t = 0.25; const b = 0.15;
  const xi0 = -L / 2 + t; const xi1 = L / 2 - t; const zi0 = -P / 2 + t; const zi1 = P / 2 - t;
  const yA = (k) => b + k * HA;
  const yTop = yA(n) - LP; // laje da cobertura começa aqui
  const nf = Math.max(2, Math.round((L - 1) / 3.2)); const cw = (xi1 - xi0) / nf;
  const np = Math.max(2, Math.round((P - 1) / 3.4)); const cp = (zi1 - zi0) / np;
  const zc = 1.15; // meio corredor
  const ab = [];
  const vidro = !!s.vidro;
  const ehLoja = (k) => k === 0 && s.terreo === 'lojas';
  // aberturas
  for (let k = 0; k < n; k++) {
    const y = yA(k);
    for (const [lado, cont, passo, a0] of [['frente', nf, cw, xi0], ['fundo', nf, cw, xi0], ['leste', np, cp, zi0], ['oeste', np, cp, zi0]]) {
      for (let i = 0; i < cont; i++) {
        const ac = a0 + (i + 0.5) * passo;
        const frente = lado === 'frente';
        if (k === 0 && frente && s.terreo !== 'apto') {
          if (ehLoja(k)) ab.push({ lado, andar: k, a0: ac - passo / 2 + 0.25, a1: ac + passo / 2 - 0.25, v0: y + 0.05, v1: y + 2.7, tipo: 'vitrine', i });
          else if (i === Math.floor(nf / 2)) ab.push({ lado, andar: k, a0: ac - Math.min(1.9, passo - 0.6) / 2, a1: ac + Math.min(1.9, passo - 0.6) / 2, v0: y, v1: y + 2.4, tipo: 'portaVidro' });
          else ab.push({ lado, andar: k, a0: ac - (passo - 0.7) / 2, a1: ac + (passo - 0.7) / 2, v0: y + 0.5, v1: y + 2.5, tipo: 'janela', i });
          continue;
        }
        if (vidro) ab.push({ lado, andar: k, a0: ac - passo / 2 + 0.12, a1: ac + passo / 2 - 0.12, v0: y + 0.35, v1: y + 2.6, tipo: 'pano', i });
        else if (s.varandas && frente && k > 0) ab.push({ lado, andar: k, a0: ac - Math.min(2.0, passo - 0.7) / 2, a1: ac + Math.min(2.0, passo - 0.7) / 2, v0: y, v1: y + 2.25, tipo: 'portaJanela', i });
        else { const w = Math.min(1.5, passo - 0.8); ab.push({ lado, andar: k, a0: ac - w / 2, a1: ac + w / 2, v0: y + 0.95, v1: y + 2.3, tipo: 'janela', i }); }
      }
    }
  }
  // paredes de fora (frente/oeste: a = coordenada; fundo/leste: a = -coordenada, como na casa)
  const conv = (lado, v) => (lado === 'frente' || lado === 'oeste' ? v : { ...v, a0: -v.a1, a1: -v.a0 });
  const mundo = (lado, v) => (lado === 'frente' || lado === 'oeste' ? { a0: v.a0, a1: v.a1 } : { a0: -v.a1, a1: -v.a0 });
  // vãos em coordenada de mundo para a parede
  const vm = (lado) => ab.filter((a) => a.lado === lado).map((a) => ({ ...a, ...mundo(lado, a) }));
  const corP = vidro ? (s.cor2 || '#dfe7ee') : s.cor;
  paredeComVaos(M, 'casca|opaco', corP, 'x', P / 2 - t / 2, t, -L / 2, L / 2, 0, yTop, vm('frente'));
  paredeComVaos(M, 'casca|opaco', corP, 'x', -P / 2 + t / 2, t, -L / 2, L / 2, 0, yTop, vm('fundo'));
  paredeComVaos(M, 'casca|opaco', corP, 'z', L / 2 - t / 2, t, -P / 2 + t, P / 2 - t, 0, yTop, vm('leste'));
  paredeComVaos(M, 'casca|opaco', corP, 'z', -L / 2 + t / 2, t, -P / 2 + t, P / 2 - t, 0, yTop, vm('oeste'));
  void conv;
  // faixas de laje por fora (friso) e embasamento
  const friso = vidro ? (s.cor || '#5b8fb9') : (s.cor2 || '#f4f1ea');
  for (let k = 1; k <= n; k++) {
    const y = yA(k) - LP - (vidro ? 0.1 : 0.02);
    const hh = vidro ? 0.45 : 0.16; const e = 0.05;
    M.caixa('casca|opaco', friso, -L / 2 - e, y, P / 2, L / 2 + e, y + hh, P / 2 + e);
    M.caixa('casca|opaco', friso, -L / 2 - e, y, -P / 2 - e, L / 2 + e, y + hh, -P / 2);
    M.caixa('casca|opaco', friso, L / 2, y, -P / 2, L / 2 + e, y + hh, P / 2);
    M.caixa('casca|opaco', friso, -L / 2 - e, y, -P / 2, -L / 2, y + hh, P / 2);
  }
  M.caixa('casca|opaco', '#9e9e9e', -L / 2 - 0.08, 0, -P / 2 - 0.08, L / 2 + 0.08, b - 0.02, -P / 2);
  M.caixa('casca|opaco', '#9e9e9e', -L / 2 - 0.08, 0, P / 2, L / 2 + 0.08, b - 0.02, P / 2 + 0.08);
  M.caixa('casca|opaco', '#9e9e9e', -L / 2 - 0.08, 0, -P / 2, -L / 2, b - 0.02, P / 2);
  M.caixa('casca|opaco', '#9e9e9e', L / 2, 0, -P / 2, L / 2 + 0.08, b - 0.02, P / 2);
  // esquadrias
  const janelas = [];
  for (const a of ab) {
    const w = a.a1 - a.a0; const am = (a.a0 + a.a1) / 2;
    const centro = a.lado === 'frente' ? [am, 0, P / 2 - t / 2] : a.lado === 'fundo' ? [-am, 0, -P / 2 + t / 2] : a.lado === 'leste' ? [L / 2 - t / 2, 0, -am] : [-L / 2 + t / 2, 0, am];
    const W3 = LADOS[a.lado].W;
    if (a.tipo === 'portaVidro') { porta(M, a.lado, centro, w, a.v0, a.v1, t, { cor: '#455a64', moldura: '#455a64', vidro: true, degrau: null, aberta: !!p.portaAberta }); continue; }
    if (a.tipo === 'pano' || a.tipo === 'vitrine') {
      const m = matrizParede(a.lado, centro);
      const kc = 'casca|opaco'; const mc = a.tipo === 'vitrine' ? '#455a64' : (s.caixilho || '#37474f');
      for (const x of [-w / 2, w / 2 - 0.06]) M.caixaL(kc, mc, m, x, a.v0, -0.05, x + 0.06, a.v1, 0.08);
      M.caixaL(kc, mc, m, -w / 2, a.v0, -0.05, w / 2, a.v0 + 0.06, 0.08);
      M.caixaL(kc, mc, m, -w / 2, a.v1 - 0.06, -0.05, w / 2, a.v1, 0.08);
      const nm = Math.max(1, Math.round(w / 1.4));
      for (let j = 1; j < nm; j++) M.caixaL(kc, mc, m, -w / 2 + (w * j) / nm - 0.025, a.v0, -0.03, -w / 2 + (w * j) / nm + 0.025, a.v1, 0.08);
      M.caixaL('casca|vidro', '#ffffff', m, -w / 2 + 0.06, a.v0 + 0.06, 0.01, w / 2 - 0.06, a.v1 - 0.06, 0.025);
      if (a.tipo === 'vitrine') M.caixaL(kc, '#bdbdbd', m, -w / 2 - 0.1, a.v0 - 0.05, t / 2, w / 2 + 0.1, a.v0 + 0.06, t / 2 + 0.12);
    } else {
      const i = janelas.length;
      janela(M, a.lado, centro, w, a.v0, a.v1, t, { moldura: s.moldura || '#ffffff', aberta: p.janelaAberta === i, peitoril: a.tipo !== 'portaJanela' });
      janelas.push({ i, pos: [centro[0] + W3[0] * t / 2, (a.v0 + a.v1) / 2, centro[2] + W3[2] * t / 2], normal: [W3[0], 0, W3[2]], largura: w, altura: a.v1 - a.v0, comodo: null, andar: a.andar, lado: a.lado, livre: a.tipo !== 'portaJanela', entrada: a.andar === Math.min(1, n - 1) && a.tipo !== 'portaJanela' });
    }
    if (a.tipo === 'portaJanela') {
      // sacada: laje em balanço, guarda-corpo de vidro com corrimão
      const m = matrizParede(a.lado, centro); const kc = 'casca|opaco';
      const sw = w + 0.9; const sd = 1.1;
      M.caixaL(kc, '#e0e0e0', m, -sw / 2, a.v0 - 0.18, t / 2, sw / 2, a.v0 - 0.001, t / 2 + sd);
      M.caixaL('casca|vidro', '#ffffff', m, -sw / 2 + 0.04, a.v0, t / 2 + sd - 0.06, sw / 2 - 0.04, a.v0 + 0.95, t / 2 + sd - 0.04);
      for (const sx of [-1, 1]) M.caixaL('casca|vidro', '#ffffff', m, sx * sw / 2 - (sx > 0 ? 0.05 : -0.03), a.v0, t / 2, sx * sw / 2 - (sx > 0 ? 0.03 : -0.05), a.v0 + 0.95, t / 2 + sd - 0.06);
      M.caixaL(kc, '#90a4ae', m, -sw / 2, a.v0 + 0.95, t / 2, sw / 2, a.v0 + 1.0, t / 2 + sd);
      for (const sx of [-1, 1]) M.caixaL(kc, '#90a4ae', m, sx * sw / 2 - (sx > 0 ? 0.05 : 0), a.v0 + 0.95, t / 2, sx * sw / 2 + (sx > 0 ? 0 : 0.05), a.v0 + 1.0, t / 2 + sd);
      if (s.arCondicionado && r() < 0.5) movel(M, 'ar_condicionado', centro[0] + W3[0] * (t / 2 + 0.13), a.v0 + 2.45 - tamanho('ar_condicionado').y + 0.25, centro[2] + W3[2] * (t / 2 + 0.13), { frente: 0, fundo: 180, leste: 90, oeste: -90 }[a.lado], {}, 'casca');
    }
  }
  // por dentro
  const comodos = [];
  if (s.interior !== false) {
    const ki = 'interior|opaco';
    const detalhe = s.detalheAndares ?? 3;
    const usos = s.uso === 'escritorio' ? ['escritorio'] : s.uso === 'hotel' ? ['hotel'] : ['sala', 'quarto', 'cozinha', 'quarto', 'sala'];
    for (let k = 0; k < n; k++) {
      const y = yA(k);
      M.caixa(ki, '#cfcac0', xi0, k === 0 ? 0 : y - LP, zi0, xi1, y - 0.001, zi1); // laje
      M.caixa(ki, '#bdbdbd', -1.6, y, -zc + 0.06, 1.6, y + HA - LP, zc - 0.06); // núcleo (elevador/escada)
      M.caixa(ki, '#9e9e9e', -0.6, y, zc - 0.07, 0.6, y + 2.2, zc - 0.05); // porta do elevador
      // corredor
      M.caixa(ki, '#d7ccc8', xi0, y - 0.001, -zc + 0.05, xi1, y + 0.01, zc - 0.05);
      M.caixa('interior|brilho', '#fff6e0', -3, y + HA - LP - 0.04, -0.15, 3, y + HA - LP, 0.15);
      const linhas = [{ z0: zc, z1: zi1, frente: true }, { z0: zi0, z1: -zc, frente: false }];
      for (const ln of linhas) {
        // parede do corredor
        const ports = [];
        const salas = [];
        if (k === 0 && s.terreo === 'lojas' && ln.frente) {
          for (let i = 0; i < nf; i++) salas.push({ x0: xi0 + i * cw, x1: xi0 + (i + 1) * cw, tipo: 'loja' });
        } else if (k === 0 && ln.frente) {
          salas.push({ x0: xi0, x1: xi1, tipo: 'portaria' });
        } else {
          // cômodos de 1 ou 2 colunas
          let i = 0;
          while (i < nf) { const dois = s.uso !== 'escritorio' && i + 1 < nf && r() < 0.45; const fim = dois ? i + 2 : i + 1; salas.push({ x0: xi0 + i * cw, x1: xi0 + fim * cw, tipo: usos[Math.floor(r() * usos.length)] }); i = fim; }
        }
        for (let j = 0; j < salas.length; j++) {
          const sa = salas[j];
          const x0 = sa.x0 + (j > 0 ? TI / 2 : 0); const x1 = sa.x1 - (j < salas.length - 1 ? TI / 2 : 0);
          if (j > 0) M.caixa(ki, '#f3eee4', sa.x0 - TI / 2, y, ln.z0, sa.x0 + TI / 2, y + HA - LP, ln.z1);
          const z0 = ln.frente ? ln.z0 + TI / 2 : ln.z0; const z1 = ln.frente ? ln.z1 : ln.z1 - TI / 2;
          const c = { tipo: sa.tipo, andar: k, x0, x1, z0, z1, y, H: HA - LP, fundo: ln.frente ? z0 : z1, bloq: {}, jan: {} };
          const lp = ln.frente ? 's' : 'n';
          const pc = (x0 + x1) / 2 + (x1 - x0 > 2.5 ? (x1 - x0) * 0.25 : 0);
          c.bloq[lp] = [[pc - 0.45, pc + 0.45]];
          ports.push([pc - 0.45, pc + 0.45]);
          c.jan[ln.frente ? 'n' : 's'] = [[x0, x1]];
          if (Math.abs(x0 - xi0) < 0.1) c.jan.o = [[z0, z1]];
          if (Math.abs(x1 - xi1) < 0.1) c.jan.l = [[z0, z1]];
          c.cores = [['#e53935', '#1e88e5'], ['#43a047', '#fdd835'], ['#8e24aa', '#ff7043']][Math.floor(r() * 3)];
          M.caixa(ki, PISO[c.tipo] || '#c8a27a', x0, y - 0.001, z0, x1, y + 0.012, z1);
          // cor de dentro (placa na parede do fundo do cômodo, a que se vê da janela)
          const zf = ln.frente ? z0 : z1; const sg = ln.frente ? 1 : -1;
          M.caixa(ki, PAREDE_IN[c.tipo] || '#f6efe2', x0, y + 0.012, Math.min(zf, zf + sg * 0.01), x1, y + HA - LP, Math.max(zf, zf + sg * 0.01));
          const simples = k > detalhe || c.tipo === 'loja' ? c.tipo !== 'loja' : false;
          if (c.tipo === 'portaria') { c.bloq.n = [[(xi0 + xi1) / 2 - 1.2, (xi0 + xi1) / 2 + 1.2]]; mobiliar(M, c, r); }
          else mobiliar(M, c, r, simples);
          comodos.push(c);
        }
        const zw = ln.frente ? ln.z0 : ln.z1;
        paredeComVaos(M, ki, '#f3eee4', 'x', zw, TI, xi0, xi1, y, y + HA - LP, ports.map(([a0, a1]) => ({ a0, a1, v0: y, v1: y + 2.1 })));
      }
      // paredes das pontas do corredor
      M.caixa(ki, '#f3eee4', xi0, y, -zc + 0.05, xi0 + 0.02, y + HA - LP, zc - 0.05);
      M.caixa(ki, '#f3eee4', xi1 - 0.02, y, -zc + 0.05, xi1, y + HA - LP, zc - 0.05);
    }
  }
  // cobertura: laje, platibanda, caixa d'água, casa de máquinas
  const kc = 'casca|opaco'; const kt = 'telhado|opaco';
  M.caixa(kc, '#cfcac0', -L / 2, yTop, -P / 2, L / 2, yTop + LP, P / 2);
  const ph = vidro ? 1.4 : 0.9; const pt = 0.2; const yb = yTop + LP;
  M.caixa(kc, corP, -L / 2, yb, P / 2 - pt, L / 2, yb + ph, P / 2);
  M.caixa(kc, corP, -L / 2, yb, -P / 2, L / 2, yb + ph, -P / 2 + pt);
  M.caixa(kc, corP, -L / 2, yb, -P / 2 + pt, -L / 2 + pt, yb + ph, P / 2 - pt);
  M.caixa(kc, corP, L / 2 - pt, yb, -P / 2 + pt, L / 2, yb + ph, P / 2 - pt);
  M.caixa(kc, friso, -L / 2 - 0.05, yb + ph, -P / 2 - 0.05, L / 2 + 0.05, yb + ph + 0.08, -P / 2 + pt);
  M.caixa(kc, friso, -L / 2 - 0.05, yb + ph, P / 2 - pt, L / 2 + 0.05, yb + ph + 0.08, P / 2 + 0.05);
  M.caixa(kc, friso, -L / 2 - 0.05, yb + ph, -P / 2 + pt, -L / 2 + pt, yb + ph + 0.08, P / 2 - pt);
  M.caixa(kc, friso, L / 2 - pt, yb + ph, -P / 2 + pt, L / 2 + 0.05, yb + ph + 0.08, P / 2 - pt);
  M.caixa(kt, '#bdbdbd', -1.8, yb, -1.4, 1.8, yb + 2.4, 1.4);
  M.caixa(kt, '#4f86c6', -1.6, yb + 2.4, -1.2, 1.6, yb + 3.6, 1.2);
  M.caixa(kt, '#3b6ea8', -1.65, yb + 3.6, -1.25, 1.65, yb + 3.7, 1.25);
  if (s.antena) { M.caixa(kt, '#9e9e9e', L * 0.25 - 0.05, yb, P * 0.2 - 0.05, L * 0.25 + 0.05, yb + s.antena, P * 0.2 + 0.05); M.caixa('telhado|brilho', '#ff5252', L * 0.25 - 0.1, yb + s.antena, P * 0.2 - 0.1, L * 0.25 + 0.1, yb + s.antena + 0.2, P * 0.2 + 0.1); }
  // marquise na entrada / toldos das lojas / letreiro
  if (s.marquise) M.caixa(kc, s.marquise === true ? '#eceff1' : s.marquise, -Math.min(L * 0.4, 4), yA(0) + 2.75, P / 2, Math.min(L * 0.4, 4), yA(0) + 2.95, P / 2 + 2.2);
  if (s.terreo === 'lojas') {
    const cores = s.toldos || ['#e53935', '#1e88e5', '#43a047', '#fb8c00'];
    for (let i = 0; i < nf; i++) {
      const ac = xi0 + (i + 0.5) * cw;
      const m = new THREE.Matrix4().makeRotationX(0.35).setPosition(ac, yA(0) + 2.95, P / 2 + 0.6);
      M.caixaM(kc, cores[i % cores.length], cw - 0.5, 0.07, 1.2, m);
    }
  }
  if (s.letreiro) M.caixa(kc, s.letreiro, -L * 0.35, yA(1) - 0.1, P / 2 + 0.02, L * 0.35, yA(1) + 0.55, P / 2 + 0.2);
  const grupos = montarGrupos(g);
  const vidros = M.malhas(grupos);
  g.userData.pegadasV7 = M.peg; g.userData.portas = M.portas; g.userData.assentos = M.assentos; // V7.3
  fechar(g, grupos, vidros, janelas, s.lod ?? 90, comodos);
  // prédio não tem luz pontual; só no apartamento da janela aberta (a câmera "janela" entra nele)
  const alvo = comodos[janelas[p.janelaAberta]?.comodoIdx];
  if (alvo && s.interior !== false) luzComodo(grupos.interior, alvo, 1.5);
  return g;
}

// ---------------- LOJA ----------------
function loja72(g, s, p) {
  const M = new Montador();
  const r = rng(s.semente ?? 5);
  const { L, P, H } = s; const t = 0.2; const b = 0.12;
  const xi0 = -L / 2 + t; const xi1 = L / 2 - t; const zi0 = -P / 2 + t; const zi1 = P / 2 - t;
  const vit = { lado: 'frente', a0: -L / 2 + 0.45, a1: L / 2 - 1.75, v0: b + 0.35, v1: b + 2.6, tipo: 'vitrine' };
  const pt = { lado: 'frente', a0: L / 2 - 1.55, a1: L / 2 - 0.45, v0: b, v1: b + 2.4, tipo: 'porta' };
  paredeComVaos(M, 'casca|opaco', s.cor, 'x', P / 2 - t / 2, t, -L / 2, L / 2, 0, H, [vit, pt]);
  paredeComVaos(M, 'casca|opaco', s.cor, 'x', -P / 2 + t / 2, t, -L / 2, L / 2, 0, H, []);
  paredeComVaos(M, 'casca|opaco', s.cor, 'z', L / 2 - t / 2, t, -P / 2 + t, P / 2 - t, 0, H, [{ a0: -0.6, a1: 0.6, v0: b + 1.2, v1: b + 2.2, tipo: 'janela' }]);
  paredeComVaos(M, 'casca|opaco', s.cor, 'z', -L / 2 + t / 2, t, -P / 2 + t, P / 2 - t, 0, H, []);
  M.caixa('casca|opaco', '#9e9e9e', -L / 2 - 0.06, 0, P / 2, L / 2 + 0.06, b - 0.02, P / 2 + 0.06);
  // vitrine (vidro grande com caixilho) e porta de vidro
  const m = matrizParede('frente', [(vit.a0 + vit.a1) / 2, 0, P / 2 - t / 2]); const w = vit.a1 - vit.a0;
  for (const x of [-w / 2, w / 2 - 0.06]) M.caixaL('casca|opaco', '#455a64', m, x, vit.v0, -0.05, x + 0.06, vit.v1, 0.08);
  M.caixaL('casca|opaco', '#455a64', m, -w / 2, vit.v0, -0.05, w / 2, vit.v0 + 0.06, 0.08);
  M.caixaL('casca|opaco', '#455a64', m, -w / 2, vit.v1 - 0.06, -0.05, w / 2, vit.v1, 0.08);
  M.caixaL('casca|opaco', '#455a64', m, -0.025, vit.v0, -0.03, 0.025, vit.v1, 0.08);
  M.caixaL('casca|vidro', '#ffffff', m, -w / 2 + 0.06, vit.v0 + 0.06, 0.01, w / 2 - 0.06, vit.v1 - 0.06, 0.025);
  M.caixaL('casca|opaco', '#bdbdbd', m, -w / 2 - 0.1, vit.v0 - 0.05, t / 2, w / 2 + 0.1, vit.v0 + 0.06, t / 2 + 0.12);
  porta(M, 'frente', [(pt.a0 + pt.a1) / 2, 0, P / 2 - t / 2], pt.a1 - pt.a0, pt.v0, pt.v1, t, { cor: '#455a64', moldura: '#455a64', vidro: true, degrau: null, aberta: !!p.portaAberta });
  janela(M, 'leste', [L / 2 - t / 2, 0, 0], 1.2, b + 1.2, b + 2.2, t, { moldura: '#ffffff', grade: true });
  const janelas = [{ i: 0, pos: [L / 2, b + 1.7, 0], normal: [1, 0, 0], largura: 1.2, altura: 1.0, comodo: 'loja', andar: 0, lado: 'leste', livre: true }];
  // por dentro
  const c = { tipo: 'loja', andar: 0, x0: xi0, x1: xi1, z0: zi0, z1: zi1, y: b, H: H - b - 0.15, bloq: { n: [[pt.a0, pt.a1]] }, jan: { n: [[vit.a0, vit.a1]], l: [[-0.6, 0.6]] }, cores: [s.destaque || '#e53935', s.cor2 || '#1e88e5'] };
  if (s.interior !== false) {
    M.caixa('interior|opaco', '#e8e2d4', xi0, 0, zi0, xi1, b + 0.012, zi1);
    M.caixa('interior|opaco', '#fafafa', xi0, H - 0.15, zi0, xi1, H - 0.14, zi1);
    mobiliar(M, c, r);
    // vitrine com produtos expostos
    M.caixa('interior|opaco', '#eceff1', vit.a0 + 0.1, b, zi1 - 0.7, vit.a1 - 0.1, b + 0.5, zi1 - 0.08);
    for (let x = vit.a0 + 0.25; x < vit.a1 - 0.3; x += 0.55) M.caixa('interior|opaco', [s.destaque || '#e53935', '#fdd835', '#43a047', '#1e88e5', '#ff7043'][Math.floor(r() * 5)], x, b + 0.5, zi1 - 0.55, x + 0.35, b + 0.75 + r() * 0.35, zi1 - 0.25);
  }
  M.caixa('casca|opaco', '#e0e0e0', -L / 2, H, -P / 2, L / 2, H + 0.15, P / 2);
  // letreiro, toldo, calçada
  M.caixa('casca|opaco', s.destaque || '#d9473a', -L / 2 - 0.05, H - 0.75, P / 2, L / 2 + 0.05, H + 0.15, P / 2 + 0.2);
  if (s.texto) placaTexto(g, s.texto, L * 0.9, 0.62, { cor: '#ffffff', pos: [0, H - 0.3, P / 2 + 0.215] });
  const ang = 0.32;
  if (s.listras) {
    const n = Math.round((L - 0.2) / 0.5);
    for (let i = 0; i < n; i++) { const mm = new THREE.Matrix4().makeRotationX(ang).setPosition(-L / 2 + 0.1 + (i + 0.5) * ((L - 0.2) / n), b + 2.78, P / 2 + 0.68); M.caixaM('casca|opaco', i % 2 ? '#ffffff' : s.toldo, (L - 0.2) / n, 0.06, 1.4, mm); }
  } else { const mm = new THREE.Matrix4().makeRotationX(ang).setPosition(0, b + 2.78, P / 2 + 0.68); M.caixaM('casca|opaco', s.toldo || s.destaque, L * 0.95, 0.07, 1.4, mm); }
  M.caixa('casca|opaco', '#c9c4b8', -L / 2 - 0.2, 0, P / 2 + 0.06, L / 2 + 0.2, 0.15, P / 2 + 1.6);
  const grupos = montarGrupos(g);
  for (const o of [...g.children]) if (o.isMesh && !grupos[o.name]) grupos.casca.add(o);
  const vidros = M.malhas(grupos);
  g.userData.pegadasV7 = M.peg; g.userData.portas = M.portas; g.userData.assentos = M.assentos; // V7.3
  const l = new THREE.PointLight('#fff1d6', 1.4, Math.max(L, P) * 1.2, 1.6);
  l.position.set(0, H - 0.8, 0); l.userData.v72Luz = 1.4; grupos.interior.add(l);
  fechar(g, grupos, vidros, janelas, s.lod ?? 40, [c]);
  void p;
  return g;
}

// janela fixa de caixilho (galpão/celeiro): moldura no meio da parede, montantes e um vidro só
function caixilho(M, lado, centro, w, v0, v1, cor, passo = 0.8) {
  const m = matrizParede(lado, centro); const kc = 'casca|opaco';
  for (const x of [-w / 2, w / 2 - 0.06]) M.caixaL(kc, cor, m, x, v0, -0.05, x + 0.06, v1, 0.08);
  M.caixaL(kc, cor, m, -w / 2 + 0.06, v0, -0.05, w / 2 - 0.06, v0 + 0.06, 0.08);
  M.caixaL(kc, cor, m, -w / 2 + 0.06, v1 - 0.06, -0.05, w / 2 - 0.06, v1, 0.08);
  const nm = Math.max(1, Math.round(w / passo));
  for (let j = 1; j < nm; j++) M.caixaL(kc, cor, m, -w / 2 + (w * j) / nm - 0.025, v0 + 0.06, -0.03, -w / 2 + (w * j) / nm + 0.025, v1 - 0.06, 0.06);
  M.caixaL('casca|vidro', '#ffffff', m, -w / 2 + 0.06, v0 + 0.06, 0.01, w / 2 - 0.06, v1 - 0.06, 0.025);
}
// centro de um vão no plano do meio da parede (coordenada "a" em mundo: x na frente/fundo, z nos lados)
const centroVao = (lado, a, L, P, t) => (lado === 'frente' ? [a, 0, P / 2 - t / 2] : lado === 'fundo' ? [a, 0, -P / 2 + t / 2] : lado === 'leste' ? [L / 2 - t / 2, 0, a] : [-L / 2 + t / 2, 0, a]);
// paredes de fora com vãos em coordenada de mundo; devolve as janelas no formato de userData.janelas
function cascaRetangular(M, L, P, H, t, cor, ab) {
  const por = (lado) => ab.filter((a) => a.lado === lado);
  paredeComVaos(M, 'casca|opaco', cor, 'x', P / 2 - t / 2, t, -L / 2, L / 2, 0, H, por('frente'));
  paredeComVaos(M, 'casca|opaco', cor, 'x', -P / 2 + t / 2, t, -L / 2, L / 2, 0, H, por('fundo'));
  paredeComVaos(M, 'casca|opaco', cor, 'z', L / 2 - t / 2, t, -P / 2 + t, P / 2 - t, 0, H, por('leste'));
  paredeComVaos(M, 'casca|opaco', cor, 'z', -L / 2 + t / 2, t, -P / 2 + t, P / 2 - t, 0, H, por('oeste'));
}
function janelaDe(i, lado, a, v0, v1, w, L, P, t, extra = {}) {
  const c = centroVao(lado, a, L, P, t); const W3 = LADOS[lado].W;
  return { i, pos: [c[0] + W3[0] * t / 2, (v0 + v1) / 2, c[2] + W3[2] * t / 2], normal: [W3[0], 0, W3[2]], largura: w, altura: v1 - v0, andar: 0, lado, livre: true, entrada: false, ...extra };
}

// ---------------- GALPÃO (24 × 14 m, 6 m de parede) ----------------
function galpao72(g, s, p) {
  const M = new Montador(); const r = rng(s.semente ?? 17);
  const L = 24; const P = 14; const H = 6; const t = 0.25; const b = 0.15;
  const xi0 = -L / 2 + t; const xi1 = L / 2 - t; const zi0 = -P / 2 + t; const zi1 = P / 2 - t;
  const vj0 = 3.9; const vj1 = 5.3; const wj = 2.4;
  const ab = [{ lado: 'frente', a0: -2.5, a1: 2.5, v0: b, v1: b + 4.4, tipo: 'portao' }, { lado: 'frente', a0: 7.0, a1: 8.0, v0: b, v1: b + 2.2, tipo: 'porta' }];
  const jan = (lado, a) => ab.push({ lado, a0: a - wj / 2, a1: a + wj / 2, v0: vj0, v1: vj1, tipo: 'janela', a });
  for (const a of [-9.5, -6, 5.5, 9.5]) jan('frente', a);
  for (const a of [-9.6, -4.8, 0, 4.8, 9.6]) jan('fundo', a);
  for (const a of [-4, 0, 4]) { jan('leste', a); jan('oeste', a); }
  cascaRetangular(M, L, P, H, t, s.wall, ab);
  // rodapé de concreto por fora (placa fina, deixando portão e porta)
  const rod = '#a8a8a2';
  paredeComVaos(M, 'casca|opaco', rod, 'x', P / 2 + 0.02, 0.04, -L / 2 - 0.04, L / 2 + 0.04, 0, 0.6, ab.filter((a) => a.lado === 'frente').map((a) => ({ ...a, v0: 0 })));
  M.caixa('casca|opaco', rod, -L / 2 - 0.04, 0, -P / 2 - 0.04, L / 2 + 0.04, 0.6, -P / 2);
  M.caixa('casca|opaco', rod, -L / 2 - 0.04, 0, -P / 2, -L / 2, 0.6, P / 2);
  M.caixa('casca|opaco', rod, L / 2, 0, -P / 2, L / 2 + 0.04, 0.6, P / 2);
  const janelas = [];
  for (const a of ab) {
    const w = a.a1 - a.a0; const am = (a.a0 + a.a1) / 2; const c = centroVao(a.lado, am, L, P, t);
    if (a.tipo === 'janela') { caixilho(M, a.lado, c, w, a.v0, a.v1, '#2b2f34'); janelas.push(janelaDe(janelas.length, a.lado, am, a.v0, a.v1, w, L, P, t, { comodo: 'galpao', livre: true })); }
    else if (a.tipo === 'porta') porta(M, 'frente', c, w, a.v0, a.v1, t, { cor: '#7b8794', moldura: '#7b8794', degrau: null, aberta: !!p.portaAberta });
    else {
      // portão de enrolar meio aberto: guias, rolo em cima e a parte de cima da cortina descida
      const m = matrizParede('frente', c); const k = 'casca|opaco'; const cz = s.door; const esc = '#8a1f1a';
      for (const sx of [-1, 1]) M.caixaL(k, '#6d7783', m, sx > 0 ? w / 2 - 0.1 : -w / 2, a.v0, -0.02, sx > 0 ? w / 2 : -w / 2 + 0.1, a.v1, 0.1);
      const yc = a.v1 - 1.5;
      M.caixaL(k, cz, m, -w / 2 + 0.1, yc, 0.0, w / 2 - 0.1, a.v1, 0.06);
      for (let y = yc + 0.25; y < a.v1 - 0.1; y += 0.3) M.caixaL(k, esc, m, -w / 2 + 0.1, y, 0.06, w / 2 - 0.1, y + 0.03, 0.08);
      M.caixaL(k, '#8a1f1a', m, -w / 2 + 0.1, yc, 0.06, w / 2 - 0.1, yc + 0.08, 0.1);
      M.caixaL(k, cz, m, -w / 2 - 0.15, a.v1, t / 2, w / 2 + 0.15, a.v1 + 0.5, t / 2 + 0.5);
      janelas.push(janelaDe(janelas.length, 'frente', am, a.v0 + 0.3, yc - 0.2, w, L, P, t, { comodo: 'galpao', livre: true, entrada: true, portao: true }));
      M.portas.push({ pos: [+am.toFixed(3), +a.v0.toFixed(3), P / 2], normal: [0, 0, 1], largura: +w.toFixed(3), aberta: true, lado: 'frente', portao: true });
    }
  }
  // pátio de concreto na frente do portão
  M.caixa('casca|opaco', '#bdbab2', -3.2, 0, P / 2 + 0.04, 3.2, b, P / 2 + 3.2);
  // telhado metálico de duas águas e chaminé da caldeira
  telhado(M, { L, P, cor: s.wall, telha: s.roof, telhado: 'duas_aguas', alturaTelhado: 2.2, beiral: 0.5 }, H, r);
  const chx = L / 2 - 3; const chz = -P / 2 + 2.5;
  M.caixa('telhado|opaco', '#a8523a', chx - 0.45, b, chz - 0.45, chx + 0.45, H + 9, chz + 0.45);
  M.caixa('telhado|opaco', '#2b2f34', chx - 0.52, H + 9, chz - 0.52, chx + 0.52, H + 9.5, chz + 0.52);
  // por dentro
  const ki = 'interior|opaco'; const comodo = { tipo: 'galpao', andar: 0, x0: xi0, x1: xi1, z0: zi0, z1: zi1, y: b, H: H - b };
  M.caixa(ki, '#b0aca4', xi0, 0, zi0, xi1, b, zi1);
  if (s.interior !== false) {
    // faixas amarelas do corredor de circulação
    for (const z of [-0.2, 2.2]) M.caixa(ki, '#f2c94c', xi0 + 0.3, b, z - 0.06, xi1 - 0.3, b + 0.006, z + 0.06);
    // tesouras do telhado (banzo, pernas e pendural)
    const ang = Math.atan2(2.2, P / 2); const per = Math.hypot(P / 2, 2.2) - 0.3;
    for (const x of [-8, -4, 0, 4, 8]) {
      M.caixa(ki, '#5f6a76', x - 0.06, H - 0.2, zi0, x + 0.06, H, zi1);
      for (const sg of [-1, 1]) M.caixaM(ki, '#5f6a76', 0.12, 0.18, per, new THREE.Matrix4().makeRotationX(sg * ang).setPosition(x, H + 1.1 - 0.1, sg * P / 4));
      M.caixa(ki, '#5f6a76', x - 0.05, H, -0.05, x + 0.05, H + 2.05, 0.05);
    }
    // porta-paletes (montantes azuis, longarinas laranja, paletes com caixas): fileira no fundo e no meio
    const rack = (x0, z0, prof) => {
      const larg = 2.7; const nv = 3;
      for (const dx of [0, larg]) for (const dz of [0, prof]) M.caixa(ki, '#1e5aa8', x0 + dx - 0.04, b, z0 + dz - 0.04, x0 + dx + 0.04, b + 4.6, z0 + dz + 0.04);
      for (let k = 0; k < nv; k++) {
        const y = b + 0.15 + k * 1.55;
        for (const dz of [0, prof]) M.caixa(ki, '#f57c00', x0, y, z0 + dz - 0.05, x0 + larg, y + 0.1, z0 + dz + 0.05);
        for (const px of [0.15, 1.4]) {
          if (r() < 0.15) continue;
          M.caixa(ki, '#a1887f', x0 + px, y + 0.1, z0 + 0.05, x0 + px + 1.15, y + 0.24, z0 + prof - 0.05);
          const hh = 0.45 + r() * 0.7;
          M.caixa(ki, r() < 0.5 ? '#c8a27a' : '#b98d62', x0 + px + 0.05, y + 0.24, z0 + 0.1, x0 + px + 1.1, Math.min(y + 0.24 + hh, y + 1.45), z0 + prof - 0.1);
        }
      }
    };
    for (let x = xi0 + 0.4; x < 1.5; x += 2.8) { rack(x, zi0 + 0.3, 1.1); rack(x, 0.6, 1.1); }
    // canto da oficina e do estoque
    movel(M, 'bancada_trabalho', xi1 - 0.4, b, 3.2, -90);
    movel(M, 'estante_garagem', xi1 - 0.25, b, 5.0, -90);
    movel(M, 'empilhadeira', 5.2, b, 2.6, -70);
    for (const [x, z] of [[5.6, -2.0], [7.0, -2.0], [5.6, -3.6]]) movel(M, 'pallet', x, b, z, 0);
    M.caixa(ki, '#5d6670', chx - 1.0, b, chz - 0.9, chx + 1.0, b + 2.2, chz + 0.9); // caldeira
    // luminárias penduradas (calhas acesas)
    for (const x of [-8, -4, 0, 4, 8]) for (const z of [-3, 3]) {
      M.caixa(ki, '#9aa3ad', x - 0.02, H - 1.0, z - 0.02, x + 0.02, H - 0.2, z + 0.02);
      M.caixa(ki, '#6d7783', x - 0.75, H - 1.1, z - 0.15, x + 0.75, H - 1.0, z + 0.15);
      M.caixa('interior|brilho', '#fff6e0', x - 0.7, H - 1.14, z - 0.11, x + 0.7, H - 1.1, z + 0.11);
    }
  }
  const grupos = montarGrupos(g);
  const vidros = M.malhas(grupos);
  g.userData.pegadasV7 = M.peg; g.userData.portas = M.portas; g.userData.assentos = M.assentos; // V7.3
  fechar(g, grupos, vidros, janelas, s.lod ?? 60, [comodo]);
  g.userData.lodPerto = 18;
  if (s.interior !== false) luzComodo(grupos.interior, { ...comodo, x0: -6, x1: 6 }, 2.2);
  void p;
  return g;
}

// ---------------- CELEIRO (8 × 10 m, telhado de duas águas quebradas) ----------------
function celeiro72(g, s, p) {
  const M = new Montador(); const r = rng(s.semente ?? 19);
  const L = 8; const P = 10; const H = 4.4; const t = 0.2; const b = 0.12;
  const xi0 = -L / 2 + t; const xi1 = L / 2 - t; const zi0 = -P / 2 + t; const zi1 = P / 2 - t;
  const ab = [{ lado: 'frente', a0: -1.6, a1: 1.6, v0: b, v1: b + 3.1, tipo: 'portao' }];
  for (const lado of ['leste', 'oeste']) for (const a of [-2.6, 2.4]) ab.push({ lado, a0: a - 0.45, a1: a + 0.45, v0: 1.8, v1: 2.6, tipo: 'janela' });
  cascaRetangular(M, L, P, H, t, s.cor, ab);
  const k = 'casca|opaco'; const bra = '#ffffff';
  // cantos e faixas brancas
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.caixa(k, bra, sx > 0 ? L / 2 - 0.1 : -L / 2 - 0.03, 0, sz > 0 ? P / 2 - 0.1 : -P / 2 - 0.03, sx > 0 ? L / 2 + 0.03 : -L / 2 + 0.1, H, sz > 0 ? P / 2 + 0.03 : -P / 2 + 0.1);
  M.caixa(k, bra, -L / 2 - 0.03, H - 0.12, P / 2, L / 2 + 0.03, H, P / 2 + 0.03);
  M.caixa(k, bra, -L / 2 - 0.03, H - 0.12, -P / 2 - 0.03, L / 2 + 0.03, H, -P / 2);
  const janelas = [];
  for (const a of ab) {
    const w = a.a1 - a.a0; const am = (a.a0 + a.a1) / 2; const c = centroVao(a.lado, am, L, P, t);
    if (a.tipo === 'janela') { janela(M, a.lado, c, w, a.v0, a.v1, t, { moldura: bra }); janelas.push(janelaDe(janelas.length, a.lado, am, a.v0, a.v1, w, L, P, t, { comodo: 'celeiro' })); continue; }
    // portão de correr: as duas folhas abertas para os lados, por fora, no trilho; X branco
    const m = matrizParede('frente', c);
    M.caixaL(k, '#4e342e', m, -w / 2 - 1.9, a.v1 + 0.05, t / 2, w / 2 + 1.9, a.v1 + 0.15, t / 2 + 0.06);
    for (const sx of [-1, 1]) {
      const x0 = sx > 0 ? w / 2 + 0.05 : -w / 2 - 1.65; const x1 = x0 + 1.6; const z0 = t / 2 + 0.06; const z1 = z0 + 0.08;
      M.caixaL(k, '#8d2a1e', m, x0, a.v0, z0, x1, a.v1, z1);
      for (const [y0, y1] of [[a.v0, a.v0 + 0.12], [a.v1 - 0.12, a.v1]]) M.caixaL(k, bra, m, x0, y0, z1, x1, y1, z1 + 0.03);
      for (const xx of [x0, x1 - 0.12]) M.caixaL(k, bra, m, xx, a.v0 + 0.12, z1, xx + 0.12, a.v1 - 0.12, z1 + 0.03);
      const dx = 1.36; const dy = a.v1 - a.v0 - 0.24; const len = Math.hypot(dx, dy); const an = Math.atan2(dy, dx);
      for (const sg of [-1, 1]) {
        const mm = m.clone().multiply(new THREE.Matrix4().makeRotationZ(sg * an).setPosition((x0 + x1) / 2, (a.v0 + a.v1) / 2, z1 + 0.015));
        M.caixaM(k, bra, len - 0.05, 0.1, 0.03, mm);
      }
    }
    janelas.push(janelaDe(janelas.length, 'frente', am, a.v0 + 0.4, a.v1 - 0.3, w, L, P, t, { comodo: 'celeiro', entrada: true, portao: true }));
    M.portas.push({ pos: [+am.toFixed(3), +a.v0.toFixed(3), P / 2], normal: [0, 0, 1], largura: +w.toFixed(3), aberta: true, lado: 'frente', portao: true });
  }
  // telhado de duas águas quebradas (cumeeira em z) e oitões
  const perfil = [[-4.3, H - 0.1], [-3.2, 6.0], [0, 7.2], [3.2, 6.0], [4.3, H - 0.1]];
  const tel = '#5d4037'; const espT = 0.12; const D = P + 0.6;
  for (let i = 0; i < perfil.length - 1; i++) {
    const [ax, ay] = perfil[i]; const [bx, by] = perfil[i + 1];
    const len = Math.hypot(bx - ax, by - ay) + 0.06; const an = Math.atan2(by - ay, bx - ax);
    const nx = -Math.sin(an); const ny = Math.cos(an);
    M.caixaM('telhado|opaco', tel, len, espT, D, new THREE.Matrix4().makeRotationZ(an).setPosition((ax + bx) / 2 + nx * espT / 2, (ay + by) / 2 + ny * espT / 2, 0));
  }
  const yEm = (x) => { const ax = Math.abs(x); return ax >= 3.2 ? H - 0.1 + ((4.3 - ax) / 1.1) * (6.0 - H + 0.1) : 6.0 + ((3.2 - ax) / 3.2) * 1.2; };
  const oitao = [[-L / 2, H], [-L / 2, yEm(L / 2)], [-3.2, 6.0], [0, 7.2], [3.2, 6.0], [L / 2, yEm(L / 2)], [L / 2, H]];
  for (const z of [P / 2, -P / 2]) for (let i = 0; i < oitao.length - 1; i++) M.tri(k, s.cor, [0, H, z], [oitao[i][0], oitao[i][1], z], [oitao[i + 1][0], oitao[i + 1][1], z]);
  // janela do feno no oitão da frente (portinhola fechada)
  M.caixa(k, bra, -0.75, 4.75, P / 2, 0.75, 6.0, P / 2 + 0.06);
  M.caixa(k, '#3e2723', -0.6, 4.85, P / 2 + 0.06, 0.6, 5.9, P / 2 + 0.09);
  // por dentro: chão de tábua, baias, feno, jirau com escada, lampião
  const ki = 'interior|opaco'; const mad = '#8d6e4a';
  M.caixa(ki, '#9c7b55', xi0, 0, zi0, xi1, b, zi1);
  const comodo = { tipo: 'celeiro', andar: 0, x0: xi0, x1: xi1, z0: zi0, z1: zi1, y: b, H: H - b };
  if (s.interior !== false) {
    // baias do lado leste (duas, abertas para o corredor)
    const xb = 1.4;
    for (const z of [-4.8, -2.2, 0.4]) {
      for (const y of [0.45, 0.9, 1.35]) M.caixa(ki, mad, xb, b + y - 0.08, z - 0.03, xi1, b + y, z + 0.03);
      M.caixa(ki, '#6d4c41', xb - 0.06, b, z - 0.06, xb + 0.06, b + 1.5, z + 0.06);
    }
    for (const [z0, z1] of [[-4.8, -3.6], [-2.2, -1.0]]) for (const y of [0.45, 0.9, 1.35]) M.caixa(ki, mad, xb - 0.03, b + y - 0.08, z0, xb + 0.03, b + y, z1);
    // jirau no fundo (lado oeste) com fardos em cima e escada
    const yj = 2.6; const zj = -1.6;
    M.caixa(ki, mad, xi0, yj - 0.15, zi0, xb - 0.1, yj, zj);
    for (const [x, z] of [[xb - 0.25, zj - 0.15], [xi0 + 0.15, zj - 0.15]]) M.caixa(ki, '#6d4c41', x - 0.08, b, z - 0.08, x + 0.08, yj - 0.15, z + 0.08);
    movel(M, 'fardo_feno', -2.65, yj, -3.6, 90); movel(M, 'fardo_feno', -0.5, yj, -3.6, 90);
    movel(M, 'fardo_feno', -2.9, b, 2.4, 0); movel(M, 'fardo_feno', -1.5, b, 2.4, 0);
    const sz = tamanho('fardo_feno'); movel(M, 'fardo_feno', -2.2, b + sz.y, 2.4, 0);
    const ang = Math.atan2(yj - b, 1.2); const len = Math.hypot(yj - b, 1.2);
    for (const x of [-0.2, 0.3]) M.caixaM(ki, '#a1887f', 0.06, len, 0.06, new THREE.Matrix4().makeRotationX(-(Math.PI / 2 - ang)).setPosition(x, b + (yj - b) / 2, zj + 0.6));
    for (let i = 1; i < 8; i++) { const f = i / 8; M.caixa(ki, '#a1887f', -0.2, b + f * (yj - b) - 0.02, zj + 1.2 - f * 1.2 - 0.02, 0.3, b + f * (yj - b) + 0.02, zj + 1.2 - f * 1.2 + 0.02); }
    // linhas (tesouras) e lampião aceso
    for (const z of [-3, 0, 3]) M.caixa(ki, '#4e342e', -L / 2 + 0.05, H - 0.1, z - 0.07, L / 2 - 0.05, H + 0.05, z + 0.07);
    M.caixa(ki, '#2b2f34', -0.02, 3.2, 0.98, 0.02, H - 0.1, 1.02);
    M.caixa('interior|brilho', '#ffd28a', -0.12, 2.95, 0.88, 0.12, 3.2, 1.12);
    movel(M, 'carrinho_mao', 2.6, b, 3.4, 20);
  }
  const grupos = montarGrupos(g);
  const vidros = M.malhas(grupos);
  g.userData.pegadasV7 = M.peg; g.userData.portas = M.portas; g.userData.assentos = M.assentos; // V7.3
  fechar(g, grupos, vidros, janelas, s.lod ?? 40, [comodo]);
  if (s.interior !== false) luzComodo(grupos.interior, comodo, 1.5);
  void p;
  return g;
}

// ---------------- conjuntos (geminadas, comunidade) ----------------
function conjunto(g, unidades, p) {
  // cada unidade é uma casa72 num subgrupo deslocado; janelas e cômodos sobem para o objeto
  const janelas = []; const comodos = []; const interiores = new THREE.Group(); interiores.name = 'interior';
  const vidros = []; let luzAlvo = null; const pegadas = []; const portas = [];
  // paredes coladas no vizinho (mesmo nível): sem janela nesse lado e sem beiral passando por cima do vizinho
  for (const u of unidades) {
    u.spec.semLados = unidades.filter((v) => v !== u && (v.y || 0) === (u.y || 0) && Math.abs(Math.abs(v.x - u.x) - (v.spec.L + u.spec.L) / 2) < 0.3)
      .map((v) => (v.x < u.x ? 'oeste' : 'leste'));
  }
  for (const u of unidades) {
    const sub = new THREE.Group(); sub.position.set(u.x || 0, u.y || 0, u.z || 0); sub.rotation.y = (u.giro || 0) * DEG; g.add(sub);
    const aberta = p.janelaAberta >= 0 ? p.janelaAberta - janelas.length : -1; // índice da janela dentro desta unidade
    casa72(sub, u.spec, { janelaAberta: aberta, portaAberta: p.portaAberta });
    sub.updateMatrix();
    for (const j of sub.userData.janelas) {
      const pos = new THREE.Vector3(...j.pos).applyMatrix4(sub.matrix); const nn = new THREE.Vector3(...j.normal).applyAxisAngle(EIXO_Y, sub.rotation.y);
      janelas.push({ ...j, i: janelas.length, pos: pos.toArray(), normal: [nn.x, 0, nn.z], comodoIdx: j.comodoIdx === undefined ? undefined : j.comodoIdx + comodos.length });
    }
    for (const q of sub.userData.pegadasV7 || []) pegadas.push({ ...q, x: q.x + (u.x || 0), z: q.z + (u.z || 0), y0: q.y0 + (u.y || 0), y1: q.y1 + (u.y || 0) });
    for (const q of sub.userData.portas || []) portas.push({ ...q, pos: [q.pos[0] + (u.x || 0), q.pos[1] + (u.y || 0), q.pos[2] + (u.z || 0)] });
    for (const c of sub.userData.comodosV72) comodos.push({ ...c, x0: c.x0 + (u.x || 0), x1: c.x1 + (u.x || 0), z0: c.z0 + (u.z || 0), z1: c.z1 + (u.z || 0), y: c.y + (u.y || 0) });
    vidros.push(...sub.userData.vidrosV72);
    // interior da unidade vai para o grupo comum (posição mantida)
    const it = sub.userData.interior; sub.remove(it); it.position.copy(sub.position); it.rotation.copy(sub.rotation); interiores.add(it);
    if (aberta >= 0 && aberta < sub.userData.janelas.length) it.traverse((o) => { if (o.isLight) luzAlvo ||= o; });
    for (const k of ['interior', 'telhado', 'vidrosV72', 'janelas', 'lodInterior', 'comodosV72', 'casaV72', 'pegadasV7', 'portas']) delete sub.userData[k];
  }
  // só uma luz pontual no conjunto (o Rust usa até 4 por quadro)
  const luzes = []; interiores.traverse((o) => { if (o.isLight) luzes.push(o); });
  const fica = luzAlvo || luzes[0];
  for (const l of luzes) if (l !== fica) l.parent.remove(l);
  g.add(interiores);
  g.userData.interior = interiores; g.userData.vidrosV72 = vidros; g.userData.janelas = janelas; g.userData.lodInterior = p.lodInterior || 40;
  g.userData.comodosV72 = comodos; g.userData.casaV72 = true;
  // pegadas no chão só do térreo de verdade (unidade apoiada na laje de baixo não barra quem anda embaixo)
  g.userData.pegadasV7 = pegadas.filter((q) => q.y0 < 1.3); g.userData.portas = portas;
  return g;
}

// ---------------- tabela: id → modelo V7 ----------------
const ESTILOS_CASA = {
  terrea: { L: 7, P: 7, andares: 1, telhado: 'duas_aguas' },
  varanda: { L: 8, P: 7, andares: 1, telhado: 'quatro_aguas', varanda: 'colunas' },
  sobrado: { L: 7, P: 7, andares: 2, telhado: 'duas_aguas', faixa: '#f4f1ea' },
  laje: { L: 7, P: 7, andares: 1, telhado: 'laje' },
  garagem: { L: 7, P: 7, andares: 1, telhado: 'meia_agua', garagem: '#9e9e9e' },
  muro: { L: 7, P: 7, andares: 1, telhado: 'duas_aguas', muro: true },
};
const ESTILOS_PREDIO = {
  baixo: { n: 4, L: 10, P: 9 }, medio: { n: 8, L: 11, P: 10 }, alto: { n: 14, L: 12, P: 11 },
  varandas: { n: 8, L: 12, P: 10, varandas: true }, comercial: { n: 6, L: 12, P: 10, terreo: 'lojas', uso: 'escritorio' },
  espelhado: { n: 12, L: 12, P: 12, vidro: true, uso: 'escritorio' },
};
const sem = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 99991, 7);
const casa = (spec) => (g, p) => casa72(g, { semente: 7, ...spec(p), interior: p.interior, lod: p.lodInterior || undefined }, p);
const predio = (spec) => (g, p) => predio72(g, { ...spec(p), interior: p.interior, lod: p.lodInterior || undefined }, p);
const lojaM = (spec) => (g, p) => loja72(g, { ...spec(p), interior: p.interior, lod: p.lodInterior || undefined }, p);

export const MODELOS_V72 = {
  casa_simples: casa((p) => ({ L: 6, P: 7, andares: 1, cor: p.wall, telha: p.roof, porta: p.door, moldura: p.trim, telhado: 'duas_aguas', chamine: p.chimney })),
  casa_colonial: casa((p) => ({ L: 9, P: 7, andares: 1, cor: p.wall, telha: p.roof, moldura: p.trim, veneziana: p.shutter, porta: p.shutter, telhado: 'quatro_aguas', varanda: 'colunas', chamine: true })),
  sobrado: casa((p) => ({ L: 6.6, P: 8, andares: 2, cor: p.wall, telha: p.roof, moldura: p.trim, telhado: 'duas_aguas', garagem: p.garage, faixa: p.trim })),
  casa_moderna: casa((p) => ({ L: 9, P: 7, andares: 2, cor: p.wall, cor2: p.accent, porta: p.wood, telhado: 'laje', moderna: true, garagem: p.wood, semCaixa: true })),
  casa_rural: casa((p) => ({ L: 9, P: 8, andares: 1, cor: p.parede, telha: p.telhado, moldura: '#ffffff', veneziana: '#3f7f5a', telhado: 'duas_aguas', varanda: 'colunas', chamine: true })),
  casa_praia: casa((p) => ({ L: 6, P: 6, andares: 1, cor: p.cor, cor2: '#2a8fbf', madeira: true, telha: '#8d6e63', palafita: 1.3, telhado: 'duas_aguas', varanda: 'deck', rede: true, semente: p.semente })),
  chale: casa((p) => ({ L: 6, P: 6.4, andares: 1, cor: p.cor, cor2: '#5d4037', madeira: true, telha: '#4e342e', telhado: 'chale', cumeeira: 'z', neve: p.neve, chamine: true })),
  casa_madeira: casa((p) => ({ L: 6, P: 6, andares: 1, cor: p.cor, cor2: '#8d6e4a', madeira: true, telha: p.telhado, telhado: 'duas_aguas', varanda: 'simples' })),
  casa_tijolo: casa(() => ({ L: 7, P: 6.4, andares: 1, cor: '#b5653f', telha: '#5d4037', moldura: '#f4f1ea', telhado: 'quatro_aguas', tijolo: true })),
  sobrado_moderno: casa((p) => ({ L: 7.6, P: 6.6, andares: 2, cor: p.cor, cor2: p.detalhe, porta: p.detalhe, telhado: 'laje', moderna: true, garagem: p.detalhe, semCaixa: true })),
  casa_palafita: casa((p) => ({ L: 5.2, P: 5.4, andares: 1, cor: p.principal, cor2: '#90a4ae', madeira: true, telha: '#78909c', palafita: 1.4, telhado: 'duas_aguas', varanda: 'deck', veneziana: '#4fc3f7' })),
  casa_sobrado: casa((p) => ({ L: 9, P: 8, andares: 2, cor: p.principal, telha: '#a1452c', moldura: '#ffffff', telhado: 'quatro_aguas', varanda: 'colunas', chamine: true, faixa: '#ffffff' })),
  casa_tabuas: casa((p) => ({ L: 5.4, P: 5.6, andares: 1, cor: p.principal, cor2: '#5d3a1e', madeira: true, telha: '#6d4c41', telhado: 'duas_aguas', varanda: 'simples', veneziana: '#2e7d32', chamine: true })),
  casa_vila: casa((p) => ({ L: 6.6, P: 6.2, andares: 1, cor: p.principal, telha: '#c0603a', moldura: '#ffffff', telhado: 'duas_aguas', varanda: 'colunas', veneziana: '#43a047' })),
  galpao: (g, p) => galpao72(g, { wall: p.wall, roof: p.roof, door: p.door, interior: p.interior, lod: p.lodInterior || undefined }, p),
  celeiro: (g, p) => celeiro72(g, { cor: p.cor, interior: p.interior, lod: p.lodInterior || undefined }, p),
  casa_em_obra: casa((p) => ({ L: 6, P: 6.4, andares: 1, cor: p.principal, telhado: 'obra', obra: true, semente: 13 })),
  kitnet: casa((p) => ({ L: 4.2, P: 4.4, andares: 1, cor: p.principal, cor2: p.principal, telhado: 'laje', arCondicionado: true, toldo: '#5d4037', moldura: '#455a64' })),
  casa_geminada: (g, p) => {
    const r = rng(p.semente || 3); const n = Math.max(1, Math.min(6, p.n || 3)); const cores = ['#f6b8cf', '#9cc8ef', '#fbe58f', '#a8d8a0', '#f7c08a', '#cdbfe6'];
    const w = 5.2; const un = [];
    for (let i = 0; i < n; i++) un.push({ x: (i - (n - 1) / 2) * w, spec: { L: w, P: 7, andares: r() < 0.4 ? 2 : 1, cor: cores[Math.floor(r() * cores.length)], telha: '#b5532f', telhado: 'duas_aguas', semente: i + 3, interior: p.interior } });
    return conjunto(g, un, p);
  },
  casas_geminadas: (g, p) => conjunto(g, [
    { x: -2.6, spec: { L: 5.2, P: 6.6, andares: 1, cor: p.principal, telha: '#b5532f', telhado: 'duas_aguas', muro: false, semente: 4, interior: p.interior } },
    { x: 2.6, spec: { L: 5.2, P: 6.6, andares: 1, cor: '#c5e1a5', telha: '#b5532f', telhado: 'duas_aguas', semente: 5, interior: p.interior } },
  ], p),
  casa_comunidade: (g, p) => {
    const r = rng(p.semente || 5); const cores = ['#b5653f', '#f6b8cf', '#9cc8ef', '#fbe58f', '#a8d8a0', '#b5653f'];
    const un = [
      { x: -2.7, spec: { L: 5, P: 5.2, andares: 1, cor: cores[Math.floor(r() * 6)], telhado: 'laje', semCaixa: true, semente: 1, interior: p.interior } },
      { x: 2.6, spec: { L: 5.2, P: 5.2, andares: 1, cor: cores[Math.floor(r() * 6)], telhado: 'laje', semente: 2, interior: p.interior } },
    ];
    // andares de cima apoiados na laje de baixo (topo da laje = 0.3 + 2.8 + 0.25), dentro da platibanda
    const topo = 0.3 + PE + 0.25; const n = p.andares ?? 3;
    if (n >= 2) un.push({ x: -2.7, y: topo, z: -0.3, spec: { L: 4.6, P: 4.2, andares: 1, cor: cores[Math.floor(r() * 6)], telhado: 'laje', semCaixa: n >= 3, semente: 3, interior: p.interior } });
    if (n >= 3) un.push({ x: -2.7, y: 2 * topo, z: -0.3, spec: { L: 4.2, P: 3.8, andares: 1, cor: cores[Math.floor(r() * 6)], telhado: 'laje', semente: 6, interior: p.interior } });
    return conjunto(g, un, p);
  },
  predio_apartamentos: predio((p) => ({ L: 14, P: 10, n: p.floors, cor: p.wall, cor2: p.accent, varandas: p.balconies, terreo: 'portaria', marquise: true, semente: 3 })),
  predio_residencial: predio((p) => ({ L: 14, P: 12, n: p.andares, cor: p.cor, cor2: '#f4f1ea', varandas: true, terreo: 'portaria', marquise: true, arCondicionado: true, semente: p.semente })),
  arranha_ceu: predio((p) => ({ L: 16, P: 16, n: Math.max(4, Math.round((p.floors * 4) / HA)), cor: p.glass, cor2: p.band, vidro: true, uso: 'escritorio', terreo: 'portaria', antena: 8, detalheAndares: 2 })),
  torre_vidro: predio((p) => ({ L: 18, P: 18, n: Math.max(4, Math.round(p.altura / HA)), cor: p.cor, cor2: '#dfe7ee', vidro: true, uso: 'escritorio', terreo: 'portaria', detalheAndares: 1, lod: 120 })),
  predio_comercial: predio((p) => ({ L: 16, P: 12, n: p.andares, cor: p.cor, cor2: '#f4f1ea', uso: 'escritorio', terreo: 'lojas', letreiro: p.letreiro })),
  hotel: predio((p) => ({ L: 20, P: 14, n: p.andares, cor: '#efe6d8', cor2: '#c9a27a', uso: 'hotel', terreo: 'portaria', marquise: '#8d6e63', semente: 9 })),
  predinho: predio((p) => ({ L: 8, P: 8, n: 3, cor: p.principal, cor2: '#ffffff', varandas: true, terreo: 'portaria', marquise: true, arCondicionado: true, semente: 5 })),
  loja: lojaM((p) => ({ L: 8, P: 8, H: 4.2, cor: p.wall, destaque: p.sign, toldo: p.awning, listras: true, texto: 'LOJA' })),
};
for (const [e, d] of Object.entries(ESTILOS_CASA)) for (const c of ['azul', 'verde', 'amarela', 'rosa', 'branca', 'laranja', 'lilas', 'bege']) {
  MODELOS_V72[`casa_${e}_${c}`] = (g, p) => { const r = new THREE.Group(); g.add(r); casa72(r, { semente: sem(e + c), ...d, cor: p.cor, telha: '#c8623a', interior: p.interior, lod: p.lodInterior || undefined }, p); r.scale.setScalar(p.escala || 1); copiarUd(g, r); };
}
for (const [e, d] of Object.entries(ESTILOS_PREDIO)) for (const c of ['cinza', 'bege', 'azul', 'terracota', 'branco', 'verde', 'amarelo']) {
  MODELOS_V72[`predio_${e}_${c}`] = (g, p) => { const r = new THREE.Group(); g.add(r); predio72(r, { semente: sem(e + c), terreo: 'portaria', ...d, cor: d.vidro ? '#5b8fb9' : p.cor, cor2: d.vidro ? p.cor : '#f4f1ea', marquise: !d.terreo, interior: p.interior, lod: p.lodInterior || undefined }, p); r.scale.setScalar(p.escala || 1); copiarUd(g, r); };
}
// loja_<tipo>: texto do letreiro vem da descrição do asset; a cor de destaque, do modelo de antes (faixa do letreiro)
const DESTAQUE = new Map();
function destaqueDe(id, p, orig) {
  if (!DESTAQUE.has(id)) {
    let cor = '#c0392b';
    try { const g = new THREE.Group(); orig(g, p); const faixa = g.children[0]?.children?.[1]; if (faixa?.material?.color) cor = `#${faixa.material.color.getHexString()}`; } catch { /* fica o padrão */ }
    DESTAQUE.set(id, cor);
  }
  return DESTAQUE.get(id);
}
function copiarUd(g, r) { for (const k of ['interior', 'telhado', 'vidrosV72', 'lodInterior', 'comodosV72', 'casaV72']) g.userData[k] = r.userData[k]; const k = r.scale.x; g.userData.janelas = (r.userData.janelas || []).map((j) => ({ ...j, pos: j.pos.map((v) => v * k) })); g.userData.comodosV72 = (r.userData.comodosV72 || []).map((c) => ({ ...c, x0: c.x0 * k, x1: c.x1 * k, z0: c.z0 * k, z1: c.z1 * k, y: c.y * k }));
  g.userData.pegadasV7 = (r.userData.pegadasV7 || []).map((q) => ({ ...q, x: q.x * k, z: q.z * k, hx: q.hx * k, hz: q.hz * k, y0: q.y0 * k, y1: q.y1 * k }));
  g.userData.portas = (r.userData.portas || []).map((q) => ({ ...q, pos: q.pos.map((v) => v * k), largura: q.largura * k }));
}

// liga os modelos: o make antigo continua para V1–V6; com { v72: true } (cena V7) monta o modelo novo
function ligar() {
  for (const id of Object.keys(SCENERY)) {
    const def = SCENERY[id];
    if (def.v72) continue;
    let modelo = MODELOS_V72[id];
    if (!modelo && /^loja_/.test(id) && def.familia === 'loja') {
      const orig = def.make;
      const texto = (def.description.match(/letreiro "([^"]+)"/) || [])[1] || id.slice(5).toUpperCase();
      modelo = (g, p) => { const r = new THREE.Group(); g.add(r); loja72(r, { L: 6, P: 6, H: 4.2, cor: p.cor, destaque: destaqueDe(id, { ...p, escala: 1 }, orig), texto, semente: sem(id), interior: p.interior, lod: p.lodInterior || undefined }, p); r.scale.setScalar(p.escala || 1); for (const o of [...r.children]) void o; copiarUd(g, r); };
    }
    if (!modelo) continue;
    const orig = def.make;
    def.make = function make(g, p) { if (!p.v72) return orig.call(this, g, p); const r = modelo(g, p); desempatar(g); return r; }; // V7.2: sem faces coplanares piscando
    def.v72 = true;
    // parâmetros só do modelo V7 (o make antigo os ignora): janela aberta (n), interior (false = só a casca), lodInterior (m; 0 = padrão)
    def.params = { ...(def.params || {}), janelaAberta: -1, portaAberta: false, interior: true, lodInterior: 0 };
  }
}
ligar();

// ---------------- por quadro: interior só de perto (ligado em engine/cena.js) ----------------
const CX = new THREE.Box3();
const camCache = new WeakMap();
function horarioDe(cena) {
  const a = cena.ctx?.ambienteDe ? cena.ctx.ambienteDe(cena.def) : {};
  const h = a.horario;
  return Array.isArray(h) ? h.map((x) => (Array.isArray(x) ? x[1] : x)) : [h || 'dia'];
}
// Três faixas por distância da câmera à caixa do objeto:
//  - perto (< lodPerto, padrão 12 m): interior com luz de verdade (luz pontual do cômodo + sol pela janela);
//  - meio (< lodInterior): de dia o mesmo; ao entardecer/noite o interior vira a cópia "acesa" (cor assada de
//    lâmpada, MeshBasic): da rua se vê o cômodo colorido e quente atrás do vidro, sem gastar luzes;
//  - longe: interior escondido, vidro opaco (aceso ao entardecer/noite).
// A cópia acesa só existe em cena de tarde/noite/amanhecer e usa os mesmos vértices (só a cor muda).
const TINTA_LAMPADA = [1.0, 0.8, 0.56];
function copiaAcesa(m) {
  const g = m.geometry; const n = g.attributes.normal.array; const c = g.attributes.color.array;
  const out = new Float32Array(c.length);
  for (let i = 0; i < c.length; i += 3) {
    const nx = Math.abs(n[i]); const ny = n[i + 1]; const nz = Math.abs(n[i + 2]);
    const f = ny > 0.5 ? 1.0 : ny < -0.5 ? 0.78 : nx > nz ? 0.86 : 0.72; // luz de teto: chão claro, paredes um pouco menos
    for (let k = 0; k < 3; k++) out[i + k] = Math.min(1, c[i + k] * f * TINTA_LAMPADA[k] * 0.95);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', g.attributes.position);
  geo.setAttribute('normal', g.attributes.normal);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(out, 3));
  geo.boundingBox = g.boundingBox; geo.boundingSphere = g.boundingSphere;
  const t = new THREE.Mesh(geo, MAT.interiorLuz);
  t.name = `${m.name}_aceso`; t.userData.naoFundir = true; t.userData.semSombra = true; t.castShadow = false; t.receiveShadow = false;
  t.position.copy(m.position); t.quaternion.copy(m.quaternion); t.scale.copy(m.scale);
  t.visible = false;
  m.parent.add(t);
  return t;
}
export function ligarLodV72(cena, obj) {
  const ud = obj.userData;
  if (!ud.interior) return;
  obj.updateMatrixWorld(true);
  const caixaLocal = new THREE.Box3();
  { const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(); const b = new THREE.Box3().setFromObject(obj); caixaLocal.copy(b.applyMatrix4(inv)); }
  const luzes = []; ud.interior.traverse((o) => { if (o.isLight) luzes.push(o); });
  const noite = horarioDe(cena).some((h) => ['noite', 'tarde', 'amanhecer'].includes(h));
  const internos = []; ud.interior.traverse((o) => { if (o.isMesh && (o.material === MAT.interior || o.material === MAT.interiorNoite)) internos.push(o); });
  for (const m of internos) m.material = noite ? MAT.interiorNoite : MAT.interior;
  const acesos = noite && !ud.semLampada ? internos.map(copiaAcesa) : [];
  const lod = ud.lodInterior ?? 40; const perto = Math.min(ud.lodPerto ?? 12, lod);
  let faixa = -1;
  const aplicar = (d) => {
    const f = d < perto ? 0 : d < lod ? 1 : 2;
    if (f === faixa) return;
    faixa = f;
    ud.interior.visible = f < 2;
    const lampada = f === 1 && acesos.length > 0;
    for (const m of internos) m.visible = !lampada;
    for (const m of acesos) m.visible = lampada;
    for (const v of ud.vidrosV72 || []) v.material = f < 2 ? MAT.vidro : noite ? MAT.vidroNoite : MAT.vidroDia;
    for (const l of luzes) l.intensity = f === 0 ? (l.userData.v72Luz ?? 1.4) * (noite ? 2.2 : 0.8) : 0;
  };
  aplicar(0);
  cena.extras.push((t) => {
    let c = camCache.get(cena);
    if (!c || c.t !== t) { c = { t, pos: cena.ctx.cameraEm(cena, t).pos.clone() }; camCache.set(cena, c); }
    obj.updateMatrixWorld(true);
    aplicar(CX.copy(caixaLocal).applyMatrix4(obj.matrixWorld).distanceToPoint(c.pos));
  });
}

// ---------------- pegadas no chão (engine/caminhos.js) ----------------
// userData.pegadasV7: paredes (com os vãos de porta livres), móveis, escada, colunas, muro… no espaço do asset, no formato
// das pegadas de caminhos.js (centro x,z; meias medidas hx,hz; giro; y0..y1). userData.portas: vãos de entrada
// ({ pos (face de fora, y = soleira), normal, largura, aberta }). pegadasV72(obj) devolve as pegadas no MUNDO, prontas
// para a lista de obstáculos de caminhos.js (cada uma é pequena: não cai no "grandeDemais", então quem anda contorna
// a casa por fora e entra pela porta aberta — "params": {"portaAberta": true}, que a cena V7 liga sozinha quando
// alguém anda para dentro).
export function pegadasV72(obj) {
  const lista = obj?.userData?.pegadasV7;
  if (!lista?.length) return null;
  obj.updateWorldMatrix(true, false);
  const e = obj.matrixWorld.elements;
  const k = Math.hypot(e[0], e[1], e[2]) || 1; const ky = Math.hypot(e[4], e[5], e[6]) || 1;
  const giro = Math.atan2(-e[2], e[0]);
  const v = new THREE.Vector3();
  return lista.map((q) => {
    v.set(q.x, 0, q.z).applyMatrix4(obj.matrixWorld);
    const gq = giro + q.giro;
    return { x: v.x, z: v.z, hx: q.hx * k, hz: q.hz * k, c: Math.cos(gq), s: Math.sin(gq), giro: gq, y0: e[13] + q.y0 * ky, y1: e[13] + q.y1 * ky, tipo: 'cenario', nome: q.nome };
  });
}

// casa/prédio V7 com gente andando para dentro (ou parada lá dentro): porta aberta e pé no piso (y da soleira).
// Usa só a caixa da casa (L × P do modelo, guardada por id+params); devolve quantas casas abriu.
const CAIXAS = new Map();
function caixaV72(o) {
  const chave = `${o.asset}|${o.variante || ''}|${JSON.stringify(o.params || {})}`;
  if (!CAIXAS.has(chave)) {
    let r = null;
    try {
      const g = makeScenery(o.asset, { ...(o.variante ? { variant: o.variante } : {}), ...(o.params || {}), v72: true, interior: false });
      const portas = g.userData.portas || [];
      const com = g.userData.comodosV72 || [];
      if (portas.length && com.length) {
        const x0 = Math.min(...com.map((c) => c.x0)); const x1 = Math.max(...com.map((c) => c.x1));
        const z0 = Math.min(...com.map((c) => c.z0)); const z1 = Math.max(...com.map((c) => c.z1));
        const piso = Math.min(...com.filter((c) => (c.andar ?? 0) === 0).map((c) => c.y));
        r = { x0, x1, z0, z1, piso: Number.isFinite(piso) ? piso : 0 };
      }
    } catch { r = null; }
    CAIXAS.set(chave, r);
  }
  return CAIXAS.get(chave);
}
function abrirPortasV72(c) {
  let n = 0;
  const gente = c.personagens || [];
  if (!gente.length) return n;
  for (let i = 0; i < (c.objetos || []).length; i++) {
    const o = c.objetos[i];
    if (!SCENERY[o.asset]?.v72 || (o.params && o.params.portaAberta === false)) continue;
    const pos = Array.isArray(o.pos) ? (o.pos.length === 3 ? o.pos : [o.pos[0], 0, o.pos[1]]) : null;
    if (!pos || (o.movimentos || []).length) continue;
    const esc = o.escala || 1; const giro = (o.giro || 0) * DEG;
    let cx = null;
    const dentro = (p) => {
      if (!Array.isArray(p) || p.length < 2) return false;
      cx ||= caixaV72(o) || { vazio: true };
      if (cx.vazio) return false;
      const P3 = p.length === 3 ? p : [p[0], 0, p[1]];
      const l = new THREE.Vector3(P3[0] - pos[0], 0, P3[2] - pos[2]).applyAxisAngle(EIXO_Y, -giro).divideScalar(esc);
      return l.x > cx.x0 && l.x < cx.x1 && l.z > cx.z0 && l.z < cx.z1 && (P3[1] || 0) < pos[1] + (cx.piso + 1.5) * esc;
    };
    let abre = false;
    for (const pe of gente) {
      const ptos = [];
      if (Array.isArray(pe.pos)) ptos.push({ dono: pe, k: 'pos' });
      for (const m of pe.movimentos || []) if (Array.isArray(m.para)) ptos.push({ dono: m, k: 'para' });
      for (const { dono, k } of ptos) {
        if (!dentro(dono[k])) continue;
        abre = true;
        // pé no piso do térreo (2 números ou y no chão de fora): [x, piso, z]
        const p = dono[k]; const y = p.length === 3 ? p[1] || 0 : 0;
        if (cx.piso > 0 && cx.piso < 0.6 && y < pos[1] + 0.01) dono[k] = [p[0], +(pos[1] + cx.piso * esc).toFixed(3), p.length === 3 ? p[2] : p[1]];
      }
    }
    if (abre) { c.objetos[i] = { ...o, params: { ...(o.params || {}), portaAberta: true } }; n++; }
  }
  return n;
}

// ---------------- câmera "janela": do jardim, pela janela aberta, para dentro ----------------
// {"tipo":"janela","alvo":"casa1","janela":0 (opcional),"olha":"id"|[x,y,z] (opcional),"de":"+0.3","ate":"-0.5",
//  "fora": 7, "dentro": 2.6, "fov": 50, "fovDentro": 66}  → câmera "chaves" de 2 pontos na reta da janela + "janelaAberta" na casa.
export function expandirCameraJanela(c, avisos = []) {
  abrirPortasV72(c); // V7.2: gente entrando ou dentro de casa → porta aberta e pé no piso
  const cam = c.camera;
  if (!cam || cam.tipo !== 'janela') return avisos;
  const o = (c.objetos || []).find((x) => (cam.alvo ? x.id === cam.alvo : SCENERY[x.asset]?.v72));
  if (!o || !SCENERY[o.asset]?.v72) { avisos.push(`câmera "janela": "${cam.alvo}" não é uma casa/prédio com interior (V7); ficou a câmera automática.`); delete c.camera; return avisos; }
  let g;
  try { g = makeScenery(o.asset, { ...(o.variante ? { variant: o.variante } : {}), ...(o.params || {}), v72: true }); } catch { delete c.camera; return avisos; }
  const js = g.userData.janelas || [];
  const j = Number.isInteger(cam.janela) ? js[cam.janela] : (js.find((x) => x.entrada && x.livre) || js.find((x) => x.comodo === 'sala' && x.livre)
    || js.find((x) => x.livre && ['quarto', 'escritorio', 'hotel', 'cozinha'].includes(x.comodo)) || js.find((x) => x.livre) || js[0]);
  if (!j) { delete c.camera; return avisos; }
  c.objetos[c.objetos.indexOf(o)] = { ...o, params: { ...(o.params || {}), janelaAberta: j.i } }; // cópia: não vaza para outras cenas
  const esc = o.escala || 1; const giro = (o.giro || 0) * DEG;
  const pos = Array.isArray(o.pos) ? (o.pos.length === 3 ? o.pos : [o.pos[0], 0, o.pos[1]]) : [0, 0, 0];
  const mundo = (v) => new THREE.Vector3(...v).multiplyScalar(esc).applyAxisAngle(EIXO_Y, giro).add(new THREE.Vector3(...pos));
  const W = mundo(j.pos);
  const N = new THREE.Vector3(...j.normal).applyAxisAngle(EIXO_Y, giro).normalize();
  // fundo do cômodo: até onde dá para entrar (cômodo da janela, se conhecido)
  let dentro = cam.dentro ?? 2.6;
  const com = (g.userData.comodosV72 || [])[j.comodoIdx];
  if (com && cam.dentro === undefined) {
    const lo = new THREE.Vector3(...j.pos).addScaledVector(new THREE.Vector3(...j.normal), -0.3);
    const prof = Math.abs(j.normal[0]) > 0.5 ? (j.normal[0] > 0 ? lo.x - com.x0 : com.x1 - lo.x) : (j.normal[2] > 0 ? lo.z - com.z0 : com.z1 - lo.z);
    dentro = prof * esc < 3.2 ? 0.6 : Math.max(0.7, Math.min(2.4, prof * esc * 0.4)); // cômodo raso: para logo depois da janela
  }
  // personagem dentro do cômodo: a câmera olha para ele e para a ~2.3 m dele
  let olhaAuto = null;
  if (com && cam.olha === undefined) {
    for (const pe of c.personagens || []) {
      if (!Array.isArray(pe.pos)) continue;
      const P = new THREE.Vector3(...(pe.pos.length === 3 ? pe.pos : [pe.pos[0], 0, pe.pos[1]]));
      const l = P.clone().sub(new THREE.Vector3(...pos)).applyAxisAngle(EIXO_Y, -giro).divideScalar(esc);
      if (l.x < com.x0 - 0.2 || l.x > com.x1 + 0.2 || l.z < com.z0 - 0.2 || l.z > com.z1 + 0.2) continue;
      olhaAuto = [P.x, Math.max(P.y, com.y * esc) + 1.0, P.z].map((v) => +v.toFixed(3));
      const dN = W.clone().sub(P).dot(N);
      if (cam.dentro === undefined) dentro = Math.max(0.5, Math.min(dentro, dN - 2.3));
      break;
    }
  }
  const fora = cam.fora ?? 7;
  const y = W.y + (cam.altura ?? 0);
  const p0 = W.clone().addScaledVector(N, fora).setY(y + 0.6);
  const p1 = W.clone().addScaledVector(N, -dentro).setY(y);
  // sem alvo: olha o meio do cômodo, um pouco para baixo (em cômodo raso, a lente abre no fim)
  let olhaMeio = null;
  if (com) {
    const m = new THREE.Vector3((com.x0 + com.x1) / 2, com.y + 1.0, (com.z0 + com.z1) / 2).multiplyScalar(esc).applyAxisAngle(EIXO_Y, giro).add(new THREE.Vector3(...pos));
    const ate = W.clone().sub(m).dot(N);
    m.addScaledVector(N, -Math.max(0, dentro + 2.2 - ate)); // perto demais: olha mais para o fundo (não para o chão)
    olhaMeio = m.toArray().map((v) => +v.toFixed(3));
  }
  const olha1 = cam.olha ?? olhaAuto ?? olhaMeio ?? W.clone().addScaledVector(N, -dentro - 2.5).setY(y - 0.6).toArray().map((v) => +v.toFixed(3));
  const t0 = typeof cam.de === 'number' ? cam.de : c.inicio + 0.2; // "de"/"ate" já chegam em tempo absoluto
  const t1 = typeof cam.ate === 'number' ? cam.ate : Math.max(t0 + 0.5, c.fim - 0.5);
  const r3 = (v) => v.toArray().map((x) => +x.toFixed(3));
  c.camera = { tipo: 'chaves', fov: cam.fov ?? 50, chaves: [
    { t: +t0.toFixed(3), pos: r3(p0), olha: r3(W.clone().addScaledVector(N, -1.2)) },
    { t: +t1.toFixed(3), pos: r3(p1), olha: olha1, fov: cam.fovDentro ?? 68 },
  ], antiParede: false, _janelaV72: j.i };
  return avisos;
}
