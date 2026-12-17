// V7: objetos criados para um vídeo, quando a biblioteca não tem o que a cena pede.
// A IA descreve o objeto em PEÇAS (JSON, sem código), no storyboard ("objetosNovos": [...]); a engine monta e
// registra como qualquer asset, e `npm run video` guarda o objeto na biblioteca (assets/biblioteca/<id>.json),
// para os próximos vídeos usarem pelo nome. Peças (metros; y = 0 é o chão; frente do objeto para +Z):
//   {"forma": "caixa",    "tam": [l, a, p], "arredondar": 0.02}
//   {"forma": "cilindro", "raio": r, "raioTopo": r1, "altura": h, "lados": 12}     (base em y da pos)
//   {"forma": "cone",     "raio": r, "altura": h, "lados": 12}
//   {"forma": "esfera",   "raio": r, "achatar": [sx, sy, sz]}
//   {"forma": "toro",     "raio": R, "espessura": e, "arco": 360}
//   {"forma": "tubo",     "pontos": [[x,y,z]...], "raio": r}                      (cano/cabo contínuo)
//   {"forma": "placa",    "tam": [l, a]}                                          (plano fino, ex.: espelho, tela)
// Toda peça: "pos": [x,y,z], "giro": [gx,gy,gz] (graus), "cor": "#hex", "brilho": 0..2 (acende),
// "opacidade": 0..1, "metal": 0..1, "nome": "parte" (vira parte nomeada), "repetir": {"n": 4, "passo": [dx,dy,dz], "giro": graus em Y}.
// Definição: {"id", "nome", "categoria", "descricao", "pecas": [...], "cores": {"principal": "#hex"}, "variantes": {"azul": {"principal": "#hex"}}}
// Uma cor "$principal" numa peça usa a cor do parâmetro (troca por variante ou "params": {"principal": ...}).
import * as THREE from 'three';
import { register, SCENERY, mat, rbox, cylinder, sphere, versaoDoCenario } from './kit.js';
import { montarCano } from './cano_geo.js';
import { compartilhar } from '../characters/helpers.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { display,TELAS } from './telas74.js';
import { desempatar } from './desempate72.js';

export const FORMAS = ['caixa', 'cilindro', 'cone', 'esfera', 'toro', 'tubo', 'placa', 'perfil', 'extrusao', 'chanfro', 'tela'];
const DEG = Math.PI / 180;
const ID_OK = /^[a-z][a-z0-9_]{1,40}$/;

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const vec = (v, n) => Array.isArray(v) && v.length === n && v.every(num);

// confere uma definição; devolve a lista de problemas (vazia = ok)
export function conferirObjetoNovo(d) {
  const e = [];
  if (!d || typeof d !== 'object') return ['definição vazia'];
  if (!ID_OK.test(d.id || '')) e.push(`"id" deve ser minúsculo com _ (ex.: "desentupidor"), veio "${d.id}"`);
  if (!Array.isArray(d.pecas) || !d.pecas.length) e.push(`${d.id}: precisa de "pecas" (lista)`);
  if(!Array.isArray(d.pecas))return e;
  let custo=0;
  (d.pecas || []).forEach((p, i) => {
    const P = `${d.id}: peça ${i + 1}`;
    if (!FORMAS.includes(p?.forma)) { e.push(`${P}: "forma" deve ser ${FORMAS.join(', ')}`); return; }
    const pontos=p.pontos?.length||0;
    const lados=p.lados??12;
    if(p.lados!==undefined&&(!Number.isInteger(lados)||lados<3||lados>96))e.push(P+': lados entre 3 e 96');
    if(['perfil','extrusao'].includes(p.forma)&&(!Array.isArray(p.pontos)||pontos<(p.forma==='perfil'?2:3)||!p.pontos.every(a=>vec(a,2))))e.push(P+': informe os pontos [x,y] do contorno');
    if(p.forma==='extrusao'&&!(num(p.profundidade)&&p.profundidade>0))e.push(P+': profundidade positiva');
    if(p.forma==='chanfro'&&!(vec(p.tam,3)&&p.tam.every(v=>v>0)))e.push(P+': informe tam [x,y,z]');
    if(p.forma==='tela'&&!(vec(p.tam,2)&&p.tam.every(v=>v>0)&&TELAS.includes(p.tela)))e.push(P+': use tam [largura,altura] e tela '+TELAS.join(', '));
    if(p.espelhar&&!['x','y','z'].includes(p.espelhar))e.push(P+': espelhar pede x, y ou z');
    const faces=({tela:10000,esfera:lados*lados*2,perfil:pontos*lados*2,tubo:pontos*120,extrusao:pontos*18,caixa:300,chanfro:300})[p.forma]??lados*12;
    custo+=(64+faces)*(p.espelhar?2:1)*(p.repetir?.n??1);
    if (p.pos !== undefined && !vec(p.pos, 3)) e.push(`${P}: "pos" deve ser [x, y, z]`);
    if (p.giro !== undefined && !vec(p.giro, 3)) e.push(`${P}: "giro" deve ser [gx, gy, gz] em graus`);
    if ((p.forma === 'caixa' && !vec(p.tam, 3)) || (p.forma === 'placa' && !vec(p.tam, 2))) e.push(`${P}: "tam" deve ser ${p.forma === 'caixa' ? '[largura, altura, profundidade]' : '[largura, altura]'}`);
    if (['cilindro', 'cone', 'esfera', 'toro', 'tubo'].includes(p.forma) && !(num(p.raio) && p.raio > 0)) e.push(`${P}: "raio" deve ser maior que 0`);
    if (['cilindro', 'cone'].includes(p.forma) && !(num(p.altura) && p.altura > 0)) e.push(`${P}: "altura" deve ser maior que 0`);
    if (p.forma === 'tubo' && !(Array.isArray(p.pontos) && p.pontos.length >= 2 && p.pontos.every((q) => vec(q, 3)))) e.push(`${P}: "pontos" do tubo: lista de [x, y, z] (mínimo 2)`);
    if (p.cor !== undefined && !(typeof p.cor === 'string' && (/^#[0-9a-f]{3,8}$/i.test(p.cor) || /^\$\w+$/.test(p.cor)))) e.push(`${P}: "cor" deve ser "#rrggbb" ou "$principal"`);
    if (p.repetir !== undefined && !(Number.isInteger(p.repetir?.n) && p.repetir.n >= 1 && p.repetir.n <= 40)) e.push(`${P}: "repetir.n" deve ser um inteiro de 1 a 40`);
  });
  if(custo>350000)e.push(d.id+': custo de malha acima do orçamento. Reduza repetições, lados ou subdivida o objeto.');
  return e;
}

// Geometria de cada peça, já com a base em y = 0, guardada por forma + medidas: peças iguais (no mesmo objeto, em
// outros objetos e em outras cópias) usam a MESMA geometria. Nunca é alterada depois de guardada.
const geoPecas = new Map();
const chaveDaGeo = new WeakMap();
function guardada(chave, fazer) {
  let g = geoPecas.get(chave);
  if (!g) { g = compartilhar(fazer()); geoPecas.set(chave, g); chaveDaGeo.set(g, chave); }
  return g;
}

function geometria(p) {
  switch (p.forma) {
    case 'perfil': case 'extrusao': return guardada(JSON.stringify([p.forma,p.pontos,p.lados,p.profundidade,p.chanfro]),()=>{
      const pts=p.pontos.map(a=>new THREE.Vector2(...a));
      if(p.forma==='perfil')return new THREE.LatheGeometry(pts,p.lados??12);
      const b=Math.min(p.profundidade*.25,Math.max(0,p.chanfro||0));
      return new THREE.ExtrudeGeometry(new THREE.Shape(pts),{depth:p.profundidade,bevelEnabled:b>0,bevelSize:b,bevelThickness:b,bevelSegments:1}).translate(0,0,-p.profundidade/2);
    });
    case 'chanfro': case 'caixa': {
      const [w, h, dd] = p.tam;
      const menor = Math.min(w, h, dd);
      const r = Math.min(Math.max(0.001, p.arredondar ?? menor * 0.08), menor / 2 - 1e-4);
      // chanfro de até 1,3 mm e até 10% da menor medida não aparece: caixa reta (12 triângulos em vez de 300), mesmo tamanho
      if (r <= 0.0013 && r <= menor * 0.1) return guardada(`cx:${w}:${h}:${dd}:0`, () => new THREE.BoxGeometry(w, h, dd).translate(0, h / 2, 0));
      return guardada(`cx:${w}:${h}:${dd}:${r}`, () => rbox(w, h, dd, r).clone().translate(0, h / 2, 0));
    }
    case 'placa': return guardada(`pl:${p.tam[0]}:${p.tam[1]}`, () => new THREE.PlaneGeometry(p.tam[0], p.tam[1]).translate(0, p.tam[1] / 2, 0));
    case 'cilindro': { const rt = p.raioTopo ?? p.raio; const n = p.lados ?? 12; return guardada(`ci:${rt}:${p.raio}:${p.altura}:${n}`, () => cylinder(rt, p.raio, p.altura, n).clone().translate(0, p.altura / 2, 0)); }
    case 'cone': { const n = p.lados ?? 12; return guardada(`co:${p.raio}:${p.altura}:${n}`, () => new THREE.ConeGeometry(p.raio, p.altura, n).translate(0, p.altura / 2, 0)); }
    case 'esfera': { const n = p.lados ?? 12; const v = Math.max(6, Math.round(n * 0.7)); return guardada(`es:${p.raio}:${n}:${v}`, () => sphere(p.raio, n, v).clone()); }
    case 'toro': { const e = p.espessura ?? p.raio * 0.2; const n = p.lados ?? 16; const a = p.arco ?? 360; return guardada(`to:${p.raio}:${e}:${n}:${a}`, () => new THREE.TorusGeometry(p.raio, e, 6, n, a * DEG)); }
    default: return null;
  }
}

// Peças sem nome com o mesmo material viram UMA malha (geometria já no espaço do objeto). O resultado também fica
// guardado (mesmas peças nas mesmas posições = mesma geometria), para as cópias do objeto dividirem a memória.
const geoFundidas = new Map();
function inverterFaces(c) {
  if (c.index) { const ix = c.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } return; }
  for (const at of Object.values(c.attributes)) {
    const a = at.array; const n = at.itemSize;
    for (let i = 0; i < at.count; i += 3) for (let j = 0; j < n; j++) { const t = a[(i + 1) * n + j]; a[(i + 1) * n + j] = a[(i + 2) * n + j]; a[(i + 2) * n + j] = t; }
  }
}
const MAX_FUNDIDAS = 2000;
function fundir(lista) {
  const chave = lista.map((x) => `${x.chave}@${x.matriz.elements.map((v) => +v.toFixed(6)).join(',')}`).join(';');
  let g = geoFundidas.get(chave);
  if (g) return g;
  const indexadas = lista.every(({ geo }) => geo.index); // a caixa arredondada não é indexada: aí junta tudo sem índice
  const caixa = new THREE.Box3(); const bb = new THREE.Box3();
  const partes = lista.map(({ geo, matriz }) => {
    if (!geo.boundingBox) geo.computeBoundingBox();
    caixa.union(bb.copy(geo.boundingBox).applyMatrix4(matriz));
    const c = (indexadas || !geo.index ? geo.clone() : geo.toNonIndexed()).applyMatrix4(matriz);
    c.clearGroups();
    if (matriz.determinant() < 0) inverterFaces(c); // espelhada: a face continua virada para fora
    return c;
  });
  g = mergeGeometries(partes, false);
  for (const c of partes) c.dispose();
  if (!g) return null;
  // mesma caixa de antes (a das peças separadas: Box3 de cada peça girada), para o objeto ficar no mesmo lugar
  g.boundingBox = caixa; g.computeBoundingSphere();
  if (geoFundidas.size >= MAX_FUNDIDAS) geoFundidas.clear(); // as malhas que já usam continuam com a delas
  geoFundidas.set(chave, compartilhar(g));
  return g;
}

const matsEspeciais = new Map();
function material(p, cor) {
  const especial = num(p.metal) || (num(p.brilho) && p.brilho > 0) || (num(p.opacidade) && p.opacidade < 1) || p.forma === 'placa';
  if (!especial) return mat(cor); // material compartilhado: junta em lote com o resto do cenário
  const chave = [cor, p.metal, p.brilho, p.opacidade, p.forma === 'placa'].join('|');
  let m = matsEspeciais.get(chave);
  if (m) return m;
  m = mat(cor).clone();
  if (num(p.metal)) { m.metalness = Math.min(1, p.metal); m.roughness = Math.max(0.2, 0.7 - p.metal * 0.4); }
  if (num(p.brilho) && p.brilho > 0) { m.emissive = new THREE.Color(cor); m.emissiveIntensity = Math.min(2, p.brilho); }
  if (num(p.opacidade) && p.opacidade < 1) { m.transparent = true; m.opacity = Math.max(0.05, p.opacidade); m.depthWrite = false; }
  if (p.forma === 'placa') m.side = THREE.DoubleSide;
  matsEspeciais.set(chave, m);
  return m;
}

// monta as peças no grupo g; params = cores ({principal: "#..."})
// Peças com "nome" (partes animáveis), "tubo" e transparentes continuam malhas próprias; o resto é fundido por material
// (menos desenhos). "pecasSeparadas": true nos params monta uma malha por peça, como antes (ex.: montagem peça a peça).
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _ry = new THREE.Matrix4();
export function montarObjetoNovo(g, d, params) {
  const partes = {};
  const porMaterial = new Map(); // material → [{ geo, chave, matriz }]
  for(const p of d.pecas.flatMap(a=>a.espelhar?[a,{...a,refletida:true}]:[a])) {
    const corBruta = p.cor ?? '$principal';
    const cor = corBruta.startsWith('$') ? (params[corBruta.slice(1)] ?? d.cores?.[corBruta.slice(1)] ?? '#b0bec5') : corBruta;
    const rep = p.repetir || { n: 1 };
    const transparente = num(p.opacidade) && p.opacidade < 1;
    const solta = !p.refletida && !['tubo','tela'].includes(p.forma) && !p.nome && !transparente && params.pecasSeparadas !== true;
    for (let k = 0; k < rep.n; k++) {
      const passo = rep.passo || [0, 0, 0];
      const pos = (p.pos || [0, 0, 0]).map((v, i) => v + passo[i] * k);
      if (solta) {
        const mt = material(p, cor);
        const geo = geometria(p);
        _e.set(p.giro ? p.giro[0] * DEG : 0, p.giro ? p.giro[1] * DEG : 0, p.giro ? p.giro[2] * DEG : 0);
        _s.set(...(p.forma === 'esfera' && p.achatar ? p.achatar : [1, 1, 1]));
        _m.compose(_p.set(...pos), _q.setFromEuler(_e), _s);
        const matriz = _ry.makeRotationY((rep.giro || 0) * DEG * k).clone().multiply(_m);
        let lista = porMaterial.get(mt);
        if (!lista) porMaterial.set(mt, (lista = []));
        lista.push({ geo, chave: chaveDaGeo.get(geo), matriz, forma: p.forma });
        continue;
      }
      const alvo = new THREE.Group();
      if(p.refletida)alvo.scale[p.espelhar]=-1;
      alvo.rotation.y = (rep.giro || 0) * DEG * k;
      g.add(alvo);
      if(p.forma==='tela'){
        const a=new THREE.Group();a.position.set(...pos);alvo.add(a);
        if(p.giro)a.rotation.set(...p.giro.map(v=>v*DEG));
        const {animar,m}=display(a,p,p.tam[0],p.tam[1],0,p.tela);
        const antes=g.userData.update;
        g.userData.update=t=>{antes?.(t);animar(t);};
        (g.userData.mexem??=[]).push(m);
        if(p.nome)(partes[p.nome]||=[]).push(a);
        continue;
      }
      if (p.forma === 'tubo') {
        const sub = new THREE.Group(); sub.position.set(...pos); alvo.add(sub);
        montarCano(sub, { pontos: p.pontos, raio: p.raio, cor, conexoes: p.conexoes ?? false }, (c) => material(p, c));
        if (p.nome) (partes[p.nome] ||= []).push(sub);
        continue;
      }
      const m = new THREE.Mesh(geometria(p), material(p, cor));
      m.position.set(...pos);
      if (p.giro) m.rotation.set(p.giro[0] * DEG, p.giro[1] * DEG, p.giro[2] * DEG);
      if (p.forma === 'esfera' && p.achatar) m.scale.set(...p.achatar);
      if (transparente) { m.userData.semSombra = true; m.userData.opacidadePropria = true; }
      m.name = p.nome || p.forma;
      alvo.add(m);
      if (p.nome) (partes[p.nome] ||= []).push(m);
    }
  }
  for (const [mt, lista] of porMaterial) {
    const junta = lista.length > 1 ? fundir(lista) : null;
    if (junta) { const m = new THREE.Mesh(junta, mt); m.name = 'pecas'; g.add(m); continue; }
    for (const { geo, matriz, forma } of lista) { // peça única do material (ou fusão impossível): malha com a geometria guardada
      const m = new THREE.Mesh(geo, mt);
      matriz.decompose(m.position, m.quaternion, m.scale);
      m.name = forma;
      g.add(m);
    }
  }
  g.userData.objetoNovo = d.id;
  return partes;
}

// registra uma definição como asset (sem apagar um asset da engine com o mesmo nome)
export function registrarObjetoNovo(d, origem = 'video') {
  const prob = conferirObjetoNovo(d);
  if (prob.length) throw new Error(`objeto novo inválido: ${prob.join('; ')}`);
  const existente = SCENERY[d.id];
  if (existente && !existente.objetoNovo) return false; // nome de asset da engine: fica o da engine
  const cores = { principal: '#90a4ae', ...(d.cores || {}) };
  register(d.id, {
    category: d.categoria || 'objetos',
    label: d.nome || d.id,
    description: `${d.descricao || d.nome || d.id} (objeto criado para um vídeo, guardado na biblioteca)`,
    params: Object.fromEntries(Object.entries(cores).map(([k, v]) => [k, [v, `cor ${k}`]])),
    variants: d.variantes || {},
    objetoNovo: { origem, definicao: d },
    make(g, p) { montarObjetoNovo(g, d, p); if (versaoDoCenario() >= 7) desempatar(g); }, // V7.2: sem faces coplanares piscando
  });
  return true;
}

export function registrarObjetosNovos(lista, origem = 'video') {
  const feitos = [];
  for (const d of Array.isArray(lista) ? lista : []) if (registrarObjetoNovo(d, origem)) feitos.push(d.id);
  return feitos;
}
