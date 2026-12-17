// V7.2 — AUDITORIA DE TODOS OS OBJETOS (cenário + assets/biblioteca). Monta cada id pelo caminho V7 (o mesmo que a
// cena "versao": 7 usa) e confere sozinho, sem navegador:
//   nan        vértice NaN/infinito                                   (grave)
//   degenerada malha vazia, achatada em tudo ou de escala 0             (media)
//   avesso     malha fechada com as faces para dentro, ou normais ao contrário das faces (grave/media)
//   espelho    escala negativa sem fundir: o Rust desenha do avesso   (media)
//   cor        "THREE.Material: parameter 'color' has value of undefined" ao montar (grave)
//   chao       objeto que não encosta em y = 0 (flutua) ou afunda     (media)
//   solta      peça sem nada que a segure (caixas que não se tocam até o chão) (media/leve)
//   zfight     faces coplanares viradas para o mesmo lado em malhas diferentes (pisca) (media/leve)
//   tamanho    peças maiores que o tamanho declarado (largura/altura/comprimento) ou absurdas (media)
//   desenhos   muitas malhas (desenhos) mesmo depois de fundir        (media/leve)
// Uso: node tools/auditar-objetos.mjs [--v6] [--id a,b] [--busca texto] [--json saida.json] [--todos] [--limite N]
//   (sem --todos o relatório lista só os 60 piores e o resumo por tipo; sai 0 sempre: é um relatório).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { paresCoplanares, triangulos, ladoDuplo, visivel } from '../assets/scenery/desempate72.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GRAV = { grave: 3, media: 2, leve: 1 };
// objetos feitos para ficar no ar (ou presos na parede/teto): não acusa "chao"/"solta" do conjunto
export const NO_AR = /(^|_)(nuvem|nuvens|sol|lua|estrela|estrelas|passaro|passaros|aviao|helicoptero|balao|baloes|drone|satelite|foguete_voando|ventilador_teto|lustre|luminaria_teto|lampada_teto|pendente|placa_rua|semaforo_suspenso|chuva|neve|raio|relampago|arco_iris|fumaca|vapor|bolhas|particulas|texto|titulo|seta|icone|balao_fala|choque_eletrico|ondas|onda|espaco|galaxia|planeta|cometa|asteroide|meteoro|orbita|atomo|molecula|celula|virus|bacteria|dna|neuronio|coracao_|pulmao|estomago|cerebro|olho|dente|osso|esqueleto|sangue|globulo|camada|corte_|bandeirinhas|varal|cortina|quadro|relogio_parede|tomada|interruptor|prateleira_parede|espelho|tv_parede|ar_condicionado|chuveiro|janela|vidro_trincado|nota_musical|coracoes|zzz|exclamacao|interrogacao|lampada|ideia)(_|$)/;
const EPS_CHAO = 0.03;

function prepararAmbiente() {
  if (!globalThis.document) {
    globalThis.document = { createElement: (t) => { if (t !== 'canvas') throw new Error(t); return new CanvasNode(); } };
  }
}
let CanvasNode;

// ---------- geometria em mundo (a conta de faces coplanares mora em assets/scenery/desempate72.js) ----------
const T1 = new THREE.Vector3(); const T2 = new THREE.Vector3(); const N = new THREE.Vector3();
const transparente = (m) => (Array.isArray(m.material) ? m.material : [m.material]).some((x) => x && (x.transparent || x.opacity < 1));

// ---------- auditoria de um objeto ----------
// Exceções de propósito (id → tipos de achado aceitos + motivo). Só para o que o desenho QUER assim;
// defeito de verdade se conserta no objeto, não aqui.
const NADA_VOA = 'nada ou voa: fica no ar de propósito (a cena põe na altura)';
export const PERMITIDOS = {
  ...Object.fromEntries(['abelha', 'aguia', 'beija_flor', 'borboleta', 'gaivota', 'libelula', 'morcego', 'mosquito', 'vagalume',
    'baleia', 'golfinho', 'orca', 'tubarao', 'peixe', 'peixe_palhaco', 'peixe_tropical', 'arraia', 'cavalo_marinho', 'agua_viva', 'polvo', 'tartaruga_marinha',
  ].map((id) => [id, { tipos: ['chao'], motivo: NADA_VOA }])),
  submarino: { tipos: ['chao'], motivo: 'navega na altura dada (param altura)' },
  dirigivel: { tipos: ['chao'], motivo: NADA_VOA },
  helice: { tipos: ['chao'], motivo: 'peça avulsa centrada no eixo (vai presa num barco/avião)' },
  camera: { tipos: ['chao'], motivo: 'câmera de segurança presa na parede, a 2,2 m' },
  lousa: { tipos: ['chao'], motivo: 'quadro de parede (a 0,9 m do chão)' },
  campo_futebol: { tipos: ['chao'], motivo: 'base de grama de 30 cm enterrada de propósito' },
  chao: { tipos: ['chao'], motivo: 'placa de chão com espessura abaixo de y = 0' },
  cratera: { tipos: ['chao'], motivo: 'o buraco desce abaixo do chão' },
  entrada_metro: { tipos: ['chao'], motivo: 'a escada desce para o subsolo' },
  cachoeira: { tipos: ['tamanho'], motivo: 'largura é a da queda d\'água; o paredão é 6 m mais largo por desenho' },
};
const permitido = (a) => PERMITIDOS[a.id]?.tipos.includes(a.tipo);

const _V = new THREE.Vector3();
function caixaExata(g, mw) {
  const b = new THREE.Box3(); const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) b.expandByPoint(_V.fromBufferAttribute(pos, i).applyMatrix4(mw));
  return b;
}

export function auditarObjeto(obj, { id = obj.name, def = {}, avisos = [], params = {}, fundir = null } = {}) {
  const achados = [];
  const acha = (tipo, grav, msg, extra = {}) => achados.push({ id, tipo, grav, msg, ...extra });
  obj.updateMatrixWorld(true);
  const malhas = [];
  obj.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && o.geometry?.attributes?.position && visivel(o)) malhas.push(o); });
  for (const a of avisos) acha('cor', 'grave', `aviso ao montar: ${a.slice(0, 120)}`);
  if (!malhas.length) { acha('degenerada', 'media', 'nenhuma malha visível'); return { achados, desenhos: 0, desenhosFundido: 0 }; }

  // caixas em mundo (instâncias: uma caixa por instância)
  const pecas = [];
  const M4 = new THREE.Matrix4(); const caixaTot = new THREE.Box3();
  for (const m of malhas) {
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const arr = g.attributes.position.array;
    let nan = false; for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) { nan = true; break; }
    if (nan) { acha('nan', 'grave', `malha "${m.name || m.parent?.name || '?'}" com vértice NaN`); continue; }
    if (![...m.matrixWorld.elements].every(Number.isFinite)) { acha('nan', 'grave', `malha "${m.name || '?'}" com posição/escala NaN`); continue; }
    const n = m.isInstancedMesh ? m.count : 1;
    for (let k = 0; k < n; k++) {
      const mw = m.isInstancedMesh ? M4.multiplyMatrices(m.matrixWorld, new THREE.Matrix4().fromArray(m.instanceMatrix.array, k * 16)) : m.matrixWorld;
      // caixa exata pelos vértices quando a malha gira (a caixa da geometria girada incha e esconde/inventa folgas)
      const gira = Math.abs(mw.elements[1]) + Math.abs(mw.elements[2]) + Math.abs(mw.elements[4]) + Math.abs(mw.elements[6]) + Math.abs(mw.elements[8]) + Math.abs(mw.elements[9]) > 1e-6;
      const cx = gira && g.attributes.position.count <= 6000 ? caixaExata(g, mw) : g.boundingBox.clone().applyMatrix4(mw);
      if (cx.isEmpty() || ![cx.min.x, cx.min.y, cx.min.z, cx.max.x, cx.max.y, cx.max.z].every(Number.isFinite)) continue;
      pecas.push({ m, caixa: cx, inst: m.isInstancedMesh });
      caixaTot.union(cx);
    }
  }
  if (!pecas.length) return { achados, desenhos: malhas.length, desenhosFundido: malhas.length };
  const tam = caixaTot.getSize(new THREE.Vector3()); const diag = tam.length();

  // degenerada / escala
  for (const m of malhas) {
    const det = m.matrixWorld.determinant();
    // escala 0 num objeto animado = peça escondida até a hora dela (ex.: carrinho que passa); só é defeito em objeto parado
    if (Math.abs(det) < 1e-12) { if (!obj.userData.update && !obj.userData.setProgress && !obj.userData.ciclo) acha('degenerada', 'media', `malha "${m.name || '?'}" com escala 0 (some)`); continue; }
    const s = m.geometry.boundingBox.getSize(new THREE.Vector3());
    if (s.x + s.y + s.z < 1e-6) acha('degenerada', 'media', `malha "${m.name || '?'}" sem tamanho`);
    if (det < 0 && !ladoDuplo(m) && !m.userData.lote) acha('espelho', 'media', `malha "${m.name || m.parent?.name || '?'}" com escala negativa (o Rust desenha do avesso se não fundir)`);
  }

  // avesso: volume com sinal (malha fechada) e normais contra o sentido das faces
  for (const m of malhas) {
    if (m.isInstancedMesh || ladoDuplo(m)) continue;
    let vol = 0; let area = 0; let concorda = 0; let discorda = 0; let degen = 0; let tris = 0;
    const Nm = m.geometry.attributes.normal; const idx = m.geometry.index;
    triangulos(m, (a, b, c, i) => {
      tris++;
      T1.subVectors(b, a); T2.subVectors(c, a); N.crossVectors(T1, T2);
      const ar = N.length() / 2; area += ar;
      if (ar < 1e-10) { degen++; return; }
      vol += a.dot(N.clone().set(b.y * c.z - b.z * c.y, b.z * c.x - b.x * c.z, b.x * c.y - b.y * c.x)) / 6;
      if (Nm) {
        const j = idx ? idx.getX(i) : i;
        const d = N.x * Nm.getX(j) + N.y * Nm.getY(j) + N.z * Nm.getZ(j);
        if (d > 1e-9) concorda += ar; else if (d < -1e-9) discorda += ar;
      }
    });
    if (tris && degen === tris) { acha('degenerada', 'media', `malha "${m.name || '?'}" só com triângulos sem área`); continue; }
    const bb = m.geometry.boundingBox.getSize(new THREE.Vector3());
    const volCaixa = bb.x * bb.y * bb.z;
    if (vol < -0.05 * volCaixa && volCaixa > 1e-9) acha('avesso', 'grave', `malha "${m.name || m.parent?.name || '?'}" com as faces para dentro (vê-se o avesso)`);
    else if (discorda > 0.6 * (concorda + discorda) && discorda > 1e-6) acha('avesso', 'media', `malha "${m.name || '?'}" com normais ao contrário das faces (luz invertida)`);
  }

  // chão: o conjunto encosta em y = 0?
  const noAr = def.noAr || NO_AR.test(id) || def.category === 'espaco' || def.category === 'corpo' || def.category === 'pordentro';
  const minY = caixaTot.min.y;
  if (!noAr && minY > EPS_CHAO && minY < 50) acha('chao', minY > 0.15 ? 'media' : 'leve', `não encosta no chão: base a ${minY.toFixed(3)} m`, { valor: minY });
  if (minY < -0.05 && !def.enterrado) acha('chao', minY < -0.3 ? 'media' : 'leve', `afunda ${(-minY).toFixed(3)} m abaixo do chão`, { valor: minY });

  // soltas: agrupa peças cujas caixas se tocam; grupo que não chega ao chão por nenhum caminho está solto
  if (!noAr && pecas.length > 1 && pecas.length < 4000) {
    const tol = Math.max(0.004, diag * 0.002);
    // vidro também segura (tampa sobre o copo de vidro); um grupo SÓ de transparentes (fumaça, brilho) não é acusado.
    // placa fina (adesivo, tela, texto) a menos de 1,2 cm da face em que está colada conta como encostada.
    const solidas = pecas.filter((p) => !p.inst && p.caixa.getSize(T1).length() > 0.01);
    for (const p of solidas) { const s3 = p.caixa.getSize(T1); p.fina = Math.min(s3.x, s3.y, s3.z) < 0.003; p.transp = transparente(p.m); }
    const n = solidas.length; const pai = Array.from({ length: n }, (_, i) => i);
    const ach = (i) => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
    const ordem = solidas.map((p, i) => i).sort((a, b) => solidas[a].caixa.min.x - solidas[b].caixa.min.x);
    for (let a = 0; a < n; a++) {
      const A = solidas[ordem[a]].caixa; const fa = solidas[ordem[a]].fina;
      for (let b = a + 1; b < n; b++) {
        const B = solidas[ordem[b]].caixa;
        if (B.min.x > A.max.x + tol + 0.012) break;
        const t = fa || solidas[ordem[b]].fina ? tol + 0.008 : tol;
        if (B.min.x <= A.max.x + t && B.min.y <= A.max.y + t && B.max.y >= A.min.y - t && B.min.z <= A.max.z + t && B.max.z >= A.min.z - t) pai[ach(ordem[a])] = ach(ordem[b]);
      }
    }
    const grupos = new Map();
    solidas.forEach((p, i) => { const r = ach(i); if (!grupos.has(r)) grupos.set(r, { caixa: new THREE.Box3(), nomes: [], n: 0, opacas: 0 }); const G = grupos.get(r); G.caixa.union(p.caixa); G.n++; if (!p.transp) G.opacas++; if (G.nomes.length < 3) G.nomes.push(p.m.name || p.m.parent?.name || ''); });
    for (const G of grupos.values()) {
      if (!G.opacas) continue; // só vidro/fumaça/brilho
      if (G.caixa.min.y <= minY + EPS_CHAO || Math.abs(G.caixa.min.y) <= EPS_CHAO) continue; // apoiado no chão (ou na base do objeto)
      const s = G.caixa.getSize(T1); const v = s.x * s.y * s.z; const vt = tam.x * tam.y * tam.z || 1;
      const vao = G.caixa.min.y - minY;
      // o vão até o que está abaixo dela (a peça mais alta debaixo, na mesma projeção)
      let apoio = minY;
      for (const p of solidas) { const c = p.caixa; if (c.max.y <= G.caixa.min.y + tol && c.max.x > G.caixa.min.x && c.min.x < G.caixa.max.x && c.max.z > G.caixa.min.z && c.min.z < G.caixa.max.z) apoio = Math.max(apoio, c.max.y); }
      const folga = G.caixa.min.y - apoio;
      if (folga < tol) continue; // encostada em algo (só não se tocam nas caixas por arredondamento)
      const grande = v / vt > 0.02 || s.length() > diag * 0.25;
      acha('solta', grande && folga > 0.03 ? 'media' : 'leve', `peça solta (${G.n} malha${G.n > 1 ? 's' : ''}${G.nomes.filter(Boolean).length ? ` "${G.nomes.filter(Boolean).join('", "')}"` : ''}) ${folga.toFixed(3)} m acima do que está embaixo (base ${vao.toFixed(2)} m; caixa ${G.caixa.min.toArray().map((v) => v.toFixed(2)).join(',')} a ${G.caixa.max.toArray().map((v) => v.toFixed(2)).join(',')})`, { valor: folga });
    }
  }

  // z-fighting: faces coplanares, viradas para o mesmo lado, em malhas diferentes, que se sobrepõem
  // (a mesma conta que o desempate da V7 usa: assets/scenery/desempate72.js)
  {
    const malhasZ = malhas.filter((m) => !m.isInstancedMesh);
    for (const { i, j, ar, onde } of paresCoplanares(malhasZ, { chaoY: caixaTot.min.y })) {
      if (ar < 2e-4) continue; // menos de 2 cm² não aparece
      const nm = (m) => m.name || m.parent?.name || `${m.geometry.type}`;
      acha('zfight', ar > 0.005 ? 'media' : 'leve', `faces coplanares (pisca): "${nm(malhasZ[i])}" e "${nm(malhasZ[j])}" em ${(ar * 1e4).toFixed(0)} cm² (perto de ${onde.map((v) => v.toFixed(2)).join(', ')})`, { valor: ar });
    }
  }

  // tamanho declarado
  for (const [k, eixo] of [['largura', 'x'], ['altura', 'y'], ['comprimento', 'z'], ['profundidade', 'z']]) {
    const v = params[k];
    if (typeof v !== 'number' || !(v > 0)) continue;
    // largura = o lado horizontal menor (rio, rua e túnel são compridos); comprimento = o maior
    const med = eixo === 'y' ? tam.y : k === 'largura' ? Math.min(tam.x, tam.z) : Math.max(tam.x, tam.z);
    if (med > v * 2.2 + 1.5) acha('tamanho', 'media', `${k} declarada ${v} m mas o objeto mede ${med.toFixed(2)} m`);
  }
  if (diag > 400 && !/terreno|mundo|cidade|fundo|ceu|oceano|mar|estrada|rua|rio/.test(id)) acha('tamanho', 'media', `enorme: ${tam.x.toFixed(0)}×${tam.y.toFixed(0)}×${tam.z.toFixed(0)} m`);

  // desenhos: cru e depois de fundir (a cena funde o que não se mexe)
  const desenhos = malhas.length;
  let desenhosFundido = desenhos;
  if (fundir) { try { desenhosFundido = fundir(obj); } catch { /* fica o cru */ } }
  if (!fundir) { /* sem fundir não dá para julgar o custo */ } else if (desenhosFundido > 400) acha('desenhos', 'grave', `${desenhosFundido} desenhos depois de fundir (cru ${desenhos})`, { valor: desenhosFundido });
  else if (desenhosFundido > 120) acha('desenhos', 'media', `${desenhosFundido} desenhos depois de fundir (cru ${desenhos})`, { valor: desenhosFundido });
  else if (desenhosFundido > 60) acha('desenhos', 'leve', `${desenhosFundido} desenhos depois de fundir (cru ${desenhos})`, { valor: desenhosFundido });
  return { achados, desenhos, desenhosFundido };
}

// ---------- todos os ids ----------
export async function auditarTodos({ versao = 7, ids = null, busca = null, aoMontar = null, contarDesenhos = true } = {}) {
  ({ Canvas2D: CanvasNode } = await import('./canvas2d.mjs'));
  prepararAmbiente();
  const { usarLeituraNode } = await import('../engine/imagens.js');
  usarLeituraNode(fs, zlib);
  const { SCENERY, makeScenery } = await import('../assets/index.js');
  const { definirVersaoCenario, versaoDoCenario } = await import('../assets/scenery/kit.js');
  const { fundirEstatico, fundirComPartesMoveis, fundivelComMoveis, assetParado } = await import('../engine/lotes.js');
  const versaoAntes = versaoDoCenario();
  definirVersaoCenario(versao);
  const todos = Object.keys(SCENERY).filter((id) => (!ids || ids.includes(id)) && (!busca || id.includes(busca)));
  const avisosOrig = console.warn; let avisos = [];
  console.warn = (...a) => { avisos.push(a.map(String).join(' ')); };
  const resultado = { versao, objetos: 0, achados: [], permitidos: [], desenhos: {}, erros: [] };
  try {
    for (const id of todos) {
      const def = SCENERY[id];
      avisos = [];
      let obj;
      const params = { ...(versao >= 7 && def.v72 ? { v72: true } : {}) };
      try { obj = makeScenery(id, params); } catch (e) { resultado.achados.push({ id, tipo: 'monta', grav: 'grave', msg: `não monta: ${e.message.slice(0, 140)}` }); continue; }
      if (aoMontar) aoMontar(id, obj);
      // como na cena: o quadro 0 já chama update(t) (escada rolante espalha os degraus, etc.); auditar o estado cru
      // de montagem acusava peças empilhadas que nunca aparecem assim
      try { obj.userData.update?.(0); } catch { /* update que precisa de cena: fica o estado de montagem */ }
      const p = obj.userData.scenery?.params || {};
      const fundir = (o) => {
        if (assetParado(o, { usaEtapa: false, anda: false, atualiza: true })) fundirEstatico(o, {});
        else if (fundivelComMoveis(o, { anda: false })) fundirComPartesMoveis(o, {});
        let n = 0; o.traverse((m) => { if ((m.isMesh || m.isInstancedMesh) && visivel(m)) n++; }); return n;
      };
      const ruins = () => [...new Set(avisos.filter((a) => /THREE\.|undefined|NaN/.test(a)))];
      const antes = ruins();
      const r = auditarObjeto(obj, { id, def, avisos: antes, params: p, fundir: contarDesenhos ? fundir : null }); // sem contar: mais rápido (teste)
      // avisos que só aparecem ao fundir (material novo do lote) também contam
      for (const a of ruins()) if (!antes.includes(a)) r.achados.push({ id, tipo: 'cor', grav: 'grave', msg: `aviso ao fundir: ${a.slice(0, 120)}` });
      resultado.objetos++;
      resultado.desenhos[id] = [r.desenhos, r.desenhosFundido];
      for (const a of r.achados) (permitido(a) ? resultado.permitidos : resultado.achados).push(a);
    }
  } finally { console.warn = avisosOrig; definirVersaoCenario(versaoAntes); }
  return resultado;
}

export function ordenar(achados) {
  return [...achados].sort((a, b) => (GRAV[b.grav] - GRAV[a.grav]) || ((b.valor || 0) - (a.valor || 0)) || a.id.localeCompare(b.id));
}
export function resumo(achados) {
  const r = {};
  for (const a of achados) { r[a.tipo] ||= { grave: 0, media: 0, leve: 0 }; r[a.tipo][a.grav]++; }
  return r;
}

// ---------- linha de comando ----------
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
  const tem = (k) => process.argv.includes(k);
  const t0 = Date.now();
  const r = await auditarTodos({ versao: tem('--v6') ? 6 : 7, ids: arg('--id')?.split(','), busca: arg('--busca') });
  const ord = ordenar(r.achados);
  const lim = tem('--todos') ? Infinity : Number(arg('--limite') || 60);
  console.log(`Auditoria de objetos (caminho V${r.versao}): ${r.objetos} objetos, ${ord.length} achados em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const rs = resumo(ord);
  for (const [t, c] of Object.entries(rs).sort((a, b) => (b[1].grave * 1e6 + b[1].media * 1e3 + b[1].leve) - (a[1].grave * 1e6 + a[1].media * 1e3 + a[1].leve))) console.log(`  ${t.padEnd(11)} grave ${String(c.grave).padStart(4)}  média ${String(c.media).padStart(4)}  leve ${String(c.leve).padStart(4)}`);
  const porId = new Set(ord.filter((a) => a.grav !== 'leve').map((a) => a.id));
  console.log(`  objetos com achado grave/médio: ${porId.size}` + (r.permitidos.length ? `  (${r.permitidos.length} aceitos de propósito: PERMITIDOS)` : ''));
  console.log('');
  for (const a of ord.slice(0, lim)) console.log(`[${a.grav.padEnd(5)}] ${a.id}: ${a.tipo} — ${a.msg}`);
  if (ord.length > lim) console.log(`… mais ${ord.length - lim} (use --todos ou --json)`);
  const top = Object.entries(r.desenhos).sort((a, b) => b[1][1] - a[1][1]).slice(0, 8);
  console.log(`\nMais desenhos (fundido/cru): ${top.map(([id, [c, f]]) => `${id} ${f}/${c}`).join(', ')}`);
  const out = arg('--json');
  if (out) fs.writeFileSync(path.resolve(out), JSON.stringify({ versao: r.versao, objetos: r.objetos, resumo: rs, achados: ord, permitidos: r.permitidos, desenhos: r.desenhos }, null, 1));
}
