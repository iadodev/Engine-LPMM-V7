// Autoteste da V7.2: eletrodomésticos e móveis ocos (assets/scenery/v72_objetos.js), só com "versao": 7.
// Confere: cada id monta no caminho V7 com o modelo oco (e o V1–V6 segue com o modelo antigo), sem NaN, no chão,
// igual nas duas montagens (sem sorteio solto), com poucos desenhos; a etapa abre portas/gavetas/tampas e volta
// ao fechado; o corte (partir_ao_meio/lascar) respeita o vão: tampa só na espessura da parede (área bem menor
// que a do bloco maciço da V6), com a cor de cada peça e a espuma da geladeira; e nenhum material sem cor.
// Roda sozinho (node tests/v7/objetos72.mjs, sai ≠ 0 se falhar) ou por testarObjetos72V7().
import fs from 'node:fs';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { Canvas2D } from '../../tools/canvas2d.mjs';
import { usarLeituraNode } from '../../engine/imagens.js';
import { SCENERY, makeScenery, setProgress } from '../../assets/index.js';
import { definirVersaoCenario, versaoDoCenario } from '../../assets/scenery/kit.js';
import { IDS_OCOS_V72, MOVEIS_OCOS_V72 } from '../../assets/scenery/v72_objetos.js';
import { prepararDeformacoesV7 } from '../../engine/deformar.js';

usarLeituraNode(fs, zlib);
const ABREM = ['geladeira', 'freezer_horizontal', 'fogao', 'forno', 'micro_ondas', 'maquina_lavar', 'guarda_roupa', 'armario', 'comoda', 'caixa_papelao', 'bau'];
const MAX_DESENHOS = 24; // malhas por objeto (fundidas por material)
// cortes: id, deformação, fração máxima da área da tampa em relação à V6 (bloco maciço)
const CORTES = [
  ['geladeira', { tipo: 'partir_ao_meio', em: 0, eixo: 'z' }, 0.4],
  ['geladeira', { tipo: 'partir_ao_meio', em: 0, eixo: 'x' }, 0.4],
  ['guarda_roupa', { tipo: 'partir_ao_meio', em: 0, eixo: 'x' }, 0.5],
  ['freezer_horizontal', { tipo: 'lascar', em: 0, lado: 'frente', canto: 'cima', tamanho: 0.4 }, 0.4],
  ['caixa_papelao', { tipo: 'lascar', em: 0, lado: 'frente', canto: 'cima', tamanho: 0.4 }, 0.3],
];

const montar = (id, v, params = {}) => { definirVersaoCenario(v); const o = makeScenery(id, params); new THREE.Scene().add(o); o.updateMatrixWorld(true); return o; };
const posicoes = (o) => { const out = []; o.updateMatrixWorld(true); o.traverse((m) => { if (m.isMesh && m.visible) { const P = m.geometry.attributes.position; const v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); out.push(+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)); } } }); return out; };
const malhas = (o) => { const out = []; o.traverse((m) => { if (m.isMesh) out.push(m); }); return out; };
// área das tampas do corte projetada no plano do corte (as duas metades)
function areaTampas(o) {
  let area = 0; const mats = [];
  o.traverse((m) => {
    if (!m.isMesh || !m.name.startsWith('tampa_corte_')) return;
    mats.push(m.material);
    const e = m.userData.tampaCorteV71?.eixo ?? 0; const P = m.geometry.attributes.position.array;
    for (let i = 0; i < P.length; i += 9) {
      const a = [P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]]; const b = [P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]];
      area += Math.abs([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]][e]) / 2;
    }
  });
  return { area, mats };
}
function cortar(id, v, d) {
  const o = montar(id, v);
  prepararDeformacoesV7({ obj: o, escala: 1, id }, { deformar: [d] })(0);
  return areaTampas(o);
}

export async function testarObjetos72V7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  const docAntes = globalThis.document; if (!docAntes) globalThis.document = { createElement: () => new Canvas2D() };
  const vAntes = versaoDoCenario();
  const avisos = []; const warnAntes = console.warn; console.warn = (...a) => { avisos.push(a.join(' ')); };
  try {
    exige(SCENERY.bau, 'id "bau" não registrado');
    for (const id of IDS_OCOS_V72) {
      exige(typeof MOVEIS_OCOS_V72[id] === 'function', `${id}: sem construtor em MOVEIS_OCOS_V72`);
      if (!SCENERY[id]) { falhas.push(`${id}: não existe em SCENERY`); continue; }
      const a = montar(id, 7); const b = montar(id, 7);
      exige(a.userData.ocoV72, `${id}: na V7 não usou o modelo oco`);
      if (id !== 'bau') exige(!montar(id, 6).userData.ocoV72, `${id}: na V6 mudou de modelo (tem que seguir igual)`);
      const pa = posicoes(a);
      exige(pa.every(Number.isFinite), `${id}: posição NaN/infinita`);
      exige(pa.join() === posicoes(b).join(), `${id}: duas montagens diferentes (sorteio sem semente)`);
      const cx = new THREE.Box3().setFromObject(a);
      exige(Math.abs(cx.min.y) < 0.01, `${id}: base em y=${cx.min.y.toFixed(3)} (tem que estar no chão)`);
      const ms = malhas(a);
      exige(ms.length <= MAX_DESENHOS, `${id}: ${ms.length} desenhos (máx. ${MAX_DESENHOS})`);
      for (const m of ms) for (const mt of [].concat(m.material)) exige(mt?.color === undefined || mt.color.isColor, `${id}: material sem cor em ${m.name}`);
    }
    for (const id of ABREM) {
      const o = montar(id, 7);
      exige(typeof o.userData.setProgress === 'function', `${id}: sem setProgress (etapa não abre)`);
      if (typeof o.userData.setProgress !== 'function') continue;
      const p0 = posicoes(o).join();
      setProgress(o, 1); const p1 = posicoes(o).join();
      setProgress(o, 0); const pv = posicoes(o).join();
      exige(p0 !== p1, `${id}: etapa 1 não mexeu em nada`);
      exige(p0 === pv, `${id}: etapa 0 não volta ao fechado`);
      exige(Array.isArray(o.userData.mexem) && o.userData.mexem.length, `${id}: sem userData.mexem (o lote fundiria a porta)`);
    }
    // geladeira: "portas" escolhe qual abre
    {
      const o = montar('geladeira', 7, { portas: 'cima' }); setProgress(o, 1);
      const pb = o.getObjectByName('porta_baixo'); const pc = o.getObjectByName('porta_cima');
      exige(pb && pc && Math.abs(pb.rotation.y) < 1e-6 && Math.abs(pc.rotation.y) > 1, 'geladeira: portas "cima" abriu a porta errada');
    }
    for (const [id, d, max] of CORTES) {
      const t7 = cortar(id, 7, d); const t6 = cortar(id, 6, d);
      const nome = `${id} ${d.tipo}${d.eixo ? ` ${d.eixo}` : ''}`;
      exige(t7.area > 0.001, `${nome}: V7 sem tampa no corte`);
      exige(t6.area > 0 && t7.area < t6.area * max, `${nome}: tampa ${t7.area.toFixed(3)} m² (V6 maciça ${t6.area.toFixed(3)}): o vão foi preenchido`);
      exige(t7.mats.some((m) => m.vertexColors || m.color?.getHexString() === 'f2d27c'), `${nome}: tampa sem a cor das peças`);
      if (id === 'geladeira') exige(t7.mats.some((m) => m.color?.getHexString() === 'f2d27c'), `${nome}: sem espuma (amarela) na parede cortada`);
    }
    const semCor = avisos.filter((a) => /color.*undefined|undefined.*color/i.test(a));
    exige(!semCor.length, `aviso de cor indefinida: ${semCor[0]}`);
  } catch (e) { falhas.push(`erro: ${e.stack || e.message}`); } finally {
    console.warn = warnAntes; definirVersaoCenario(vAntes);
    if (!docAntes) delete globalThis.document;
  }
  return falhas;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarObjetos72V7();
  if (f.length) { console.log(`objetos ocos V7.2: ${f.length} falha(s)\n - ${f.join('\n - ')}`); process.exit(1); }
  console.log('objetos ocos V7.2: tudo certo');
}
