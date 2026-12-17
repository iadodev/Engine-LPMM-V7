// Autoteste da V7.2 (animais novos, assets/scenery/v72_animais.js): com "versao": 7 os ids de animal montam o modelo
// de esqueleto rígido (1 desenho por animal); V1–V6 seguem com o antigo, desenhando igual. Confere em cada animal:
// monta sem erro e sem NaN, o mesmo resultado duas vezes (e a malha reaproveitada do cache), no máximo MAX_DESENHOS
// desenhos, nada abaixo do chão em nenhuma pose (andando, pastando, deitado, sentado, bicando) e em vários instantes,
// a animação muda a pose com o tempo e com o passo, o tamanho perto do antigo (cenas não quebram) e a malha leve
// (longe da câmera) com menos triângulos. Monta também um rebanho (30 vacas + 20 galinhas + 10 cães) na V6 e na V7
// e confere o custo em desenhos; com --medir imprime desenhos, triângulos e tempo de montagem.
// Roda sozinho (node tests/v7/animais72.mjs, sai ≠ 0 se falhar) ou por testarAnimais72V7().
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { makeScenery, SCENERY } from '../../assets/index.js';
import { definirVersaoCenario } from '../../assets/scenery/kit.js';
import { IDS_ANIMAIS_V7, PARAMS_NOVOS_V7, PELAGENS_V7 } from '../../assets/scenery/v72_animais.js';
import { construirCena, atualizarCena } from '../../engine/cena.js';
import { expandirV5 } from '../../engine/geradores.js';

const MAX_DESENHOS = 2; // malhas visíveis por animal na V7
const TOL_CHAO = 0.012; // m abaixo do chão tolerados (casco/pata encostando)
const TEMPOS = [0, 0.7, 1.9, 3.3, 5.1, 8.6];
const PASSOS = [0, 0.37, 1.1, 2.45];
const AVES = new Set(['galinha', 'pato', 'passaro', 'pombo']);
const SENTAM = new Set(['cachorro', 'cachorro_raca', 'gato', 'coelho']);
const V = new THREE.Vector3();

function desenhos(g) { let n = 0; g.traverse((o) => { if (o.isMesh && o.visible) n++; }); return n; }
function triangulos(g) { let n = 0; g.traverse((o) => { if (o.isMesh && o.visible) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return n; }
// assinatura da montagem: malhas, vértices e soma ponderada das posições (deformadas pelos ossos, no mundo)
function assinatura(g) {
  g.updateMatrixWorld(true);
  let malhas = 0; let verts = 0; let soma = 0; let nan = false;
  g.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    malhas++;
    const n = o.geometry.attributes.position.count; verts += n;
    if (o.isSkinnedMesh) o.skeleton.update();
    for (let i = 0; i < n; i += 3) {
      o.getVertexPosition(i, V).applyMatrix4(o.matrixWorld);
      if (!Number.isFinite(V.x + V.y + V.z)) nan = true;
      soma += V.x * 1.3 + V.y * 2.7 + V.z * 0.9;
    }
  });
  return { malhas, verts, soma: Math.round(soma * 1e4) / 1e4, nan };
}
function minY(g) {
  g.updateMatrixWorld(true);
  let m = Infinity;
  g.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) { o.getVertexPosition(i, V).applyMatrix4(o.matrixWorld); if (V.y < m) m = V.y; }
  });
  return m;
}
const poseOssos = (g) => { const out = []; g.traverse((o) => { if (o.isSkinnedMesh) { g.updateMatrixWorld(true); o.skeleton.update(); out.push(...o.skeleton.boneMatrices); } }); return out; };
const difere = (a, b) => a.length === b.length && a.some((v, i) => Math.abs(v - b[i]) > 1e-4);
const tamanho = (g) => { g.updateMatrixWorld(true); return new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()); };

// rebanho: 30 vacas + 20 galinhas + 10 cães numa cena de verdade (lotes ligados), V6 × V7
export function medirRebanho(versao) {
  const scene = new THREE.Scene();
  const def = {
    inicio: 0, fim: 3,
    objetos: [
      { id: 'vacas', grupo: { asset: 'vaca', n: 30, area: [-20, -20, 20, 0], pastar: true } },
      { id: 'galinhas', grupo: { asset: 'galinha', n: 20, area: [-6, 2, 6, 8], distancia: 0.5 } },
      { id: 'caes', grupo: { asset: 'cachorro', n: 10, area: [-8, 9, 8, 14], distancia: 1 } },
    ],
    personagens: [],
  };
  { const sb = { cenas: [{ objetos: def.objetos }] }; expandirV5(sb); def.objetos = sb.cenas[0].objetos; } // abre os "grupo"
  definirVersaoCenario(versao);
  const t0 = performance.now();
  const cena = construirCena(def, { scene, versao, visual: {}, lotes: true, cenas: [def], cameraEm: () => ({ pos: new THREE.Vector3(0, 3, 22) }) });
  const ms = performance.now() - t0;
  cena.grp.visible = true;
  atualizarCena(cena, 1.2, []);
  let n = 0; let tri = 0; let animais = 0;
  cena.grp.traverse((o) => {
    if (o.userData.scenery && /^(vaca|galinha|cachorro)$/.test(o.userData.scenery.id)) animais++;
    if (o.isMesh && o.visible) { n++; tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }
  });
  definirVersaoCenario(0);
  return { versao, animais, desenhos: n, triangulos: tri | 0, ms: Math.round(ms) };
}

export async function testarAnimais72V7({ medir = false } = {}) {
  const falhas = [];
  try {
    for (const id of IDS_ANIMAIS_V7) {
      const nome = `animais V7 ${id}`;
      const peixe = /^peixe/.test(id); const ave = AVES.has(id);
      // V6: o make antigo, chamado sem os parâmetros novos, dá a mesma montagem (V1–V6 inalteradas)
      definirVersaoCenario(6);
      const novos = new Set(PARAMS_NOVOS_V7[id] || []);
      const base6 = Object.fromEntries(Object.entries(SCENERY[id].params || {}).filter(([k]) => !novos.has(k)).map(([k, v]) => [k, v[0]]));
      const g6 = makeScenery(id); const r6 = new THREE.Group(); SCENERY[id].make.call(SCENERY[id], r6, base6);
      for (const g of [g6, r6]) { g.userData.update?.(1.3); g.userData.andar?.(0.8); }
      const s6 = assinatura(g6); const s6r = assinatura(r6);
      if (JSON.stringify(s6) !== JSON.stringify(s6r)) falhas.push(`${nome}: a V6 mudou (${JSON.stringify(s6)} ≠ ${JSON.stringify(s6r)})`);
      if (g6.userData.animal72) falhas.push(`${nome}: a V6 montou o modelo novo`);
      const tam6 = tamanho(makeScenery(id));
      // V7
      definirVersaoCenario(7);
      const g = makeScenery(id);
      if (!g.userData.animal72) { falhas.push(`${nome}: não montou o modelo novo`); continue; }
      const d = desenhos(g);
      if (d > MAX_DESENHOS) falhas.push(`${nome}: ${d} desenhos (máx ${MAX_DESENHOS})`);
      const a1 = assinatura(g);
      if (a1.nan) falhas.push(`${nome}: NaN na malha`);
      const g2 = makeScenery(id); const a2 = assinatura(g2);
      if (JSON.stringify(a1) !== JSON.stringify(a2)) falhas.push(`${nome}: muda de uma montagem para outra`);
      const sm1 = g.userData.lodAnimal?.malha; const sm2 = g2.userData.lodAnimal?.malha;
      if (!sm1 || sm1.geometry !== sm2.geometry) falhas.push(`${nome}: a malha não é reaproveitada entre animais iguais`);
      // tamanho perto do antigo (largura, altura e comprimento)
      const tam7 = tamanho(makeScenery(id));
      for (const eixo of ['y', 'z']) {
        const r = tam7[eixo] / Math.max(1e-3, tam6[eixo]);
        if (r < 0.6 || r > 1.6) falhas.push(`${nome}: ${eixo === 'y' ? 'altura' : 'comprimento'} ${tam7[eixo].toFixed(2)} longe da V6 (${tam6[eixo].toFixed(2)})`);
      }
      // malha leve
      const lod = g.userData.lodAnimal;
      const tl = lod.leve().attributes.position.count; const tc = lod.cheia.attributes.position.count;
      if (!(tl < tc)) falhas.push(`${nome}: a malha leve não é mais leve (${tl / 3} ≥ ${tc / 3} triângulos)`);
      // nada abaixo do chão em nenhuma pose
      if (!peixe) {
        const comps = ['normal', ...(ave ? ['bicar'] : ['pastar', 'descansar']), ...(SENTAM.has(id) ? ['sentar'] : [])];
        for (const comportamento of comps) {
          const gc = makeScenery(id, { comportamento, ...(id === 'passaro' ? { voando: false } : {}) });
          let m = Infinity;
          for (const t of TEMPOS) for (const ps of (comportamento === 'normal' || comportamento === 'bicar' ? PASSOS : [0])) {
            gc.userData.update(t); gc.userData.andar?.(ps); m = Math.min(m, minY(gc));
          }
          if (m < -TOL_CHAO) falhas.push(`${nome} (${comportamento}): ${(-m * 100).toFixed(1)} cm abaixo do chão`);
          if (comportamento === 'normal' && m > 0.06) falhas.push(`${nome}: flutuando ${(m * 100).toFixed(1)} cm acima do chão`);
        }
      }
      // a animação muda a pose: com o tempo (respira, olha, rabo) e com o passo (pernas)
      const ga = makeScenery(id, id === 'passaro' ? { voando: false } : {});
      ga.userData.update(0.3); const p0 = poseOssos(ga);
      ga.userData.update(1.7); const p1 = poseOssos(ga);
      if (!difere(p0, p1)) falhas.push(`${nome}: a pose não muda com o tempo`);
      if (!peixe) {
        ga.userData.update(1.7); ga.userData.andar(0.2); const q0 = poseOssos(ga);
        ga.userData.update(1.7); ga.userData.andar(0.6); const q1 = poseOssos(ga);
        if (!difere(q0, q1)) falhas.push(`${nome}: as pernas não mexem ao andar`);
      }
      // pelagens: montam, mudam a cor e cada uma tem a sua malha
      for (const pel of (PELAGENS_V7[id] || []).slice(0, 3)) {
        const gp = makeScenery(id, { pelagem: pel });
        if (desenhos(gp) > MAX_DESENHOS) falhas.push(`${nome} (${pel}): ${desenhos(gp)} desenhos`);
      }
      if (medir) console.log(`${id.padEnd(15)} V6 ${String(desenhos(g6)).padStart(2)} desenhos ${String(triangulos(g6) | 0).padStart(5)} tri | V7 ${d} desenho ${String(triangulos(g) | 0).padStart(5)} tri (leve ${tl / 3}) | ${tam6.toArray().map((v) => v.toFixed(2)).join('×')} → ${tam7.toArray().map((v) => v.toFixed(2)).join('×')}`);
    }
    // ids antigos que a V7 não troca continuam montando
    definirVersaoCenario(7);
    for (const id of ['leao', 'girafa', 'elefante', 'pinguim']) if (SCENERY[id]) makeScenery(id);
    // rebanho: V7 com 1 desenho por animal
    const r6 = medirRebanho(6); const r7 = medirRebanho(7);
    if (r7.animais !== 60) falhas.push(`animais V7: o rebanho de teste montou ${r7.animais} animais (esperado 60)`);
    if (r7.desenhos > 70) falhas.push(`animais V7: rebanho de 60 animais custa ${r7.desenhos} desenhos (máx 70)`);
    if (!(r7.desenhos < r6.desenhos)) falhas.push(`animais V7: rebanho V7 (${r7.desenhos}) não ficou mais barato que a V6 (${r6.desenhos})`);
    if (medir) console.log('rebanho 30 vacas + 20 galinhas + 10 cães:', JSON.stringify(r6), JSON.stringify(r7));
  } catch (e) {
    falhas.push(`animais V7: erro ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally {
    definirVersaoCenario(0);
  }
  return falhas;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const falhas = await testarAnimais72V7({ medir: process.argv.includes('--medir') });
  for (const f of falhas) console.log('✗', f);
  console.log(falhas.length ? `${falhas.length} falha(s)` : 'animais V7: tudo certo.');
  process.exit(falhas.length ? 1 : 0);
}
