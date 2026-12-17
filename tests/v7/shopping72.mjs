// Autoteste da V7.2 (shopping completo, engine/shopping.js), só com "versao": 7.
// Confere: o fundo "shopping" monta igual duas vezes (sem Math.random); nada abaixo do chão; lojas, praça de alimentação,
// Brasileiranas, supermercado e cinema presentes; toda malha de assento (cadeira, banco, poltrona, estofado, pufe) com
// userData.assentos no formato novo (com "pes"); atlas de placas sem estouro; caminhos/obstáculos para a vida; poucos
// desenhos no átrio, na praça, na Brasileiranas e no cinema (perfil "alto": 400 por quadro); o fundo "shopping" só vira
// o shopping novo com v7 (V1–V6 seguem com o shopping antigo).
// Roda sozinho (node tests/v7/shopping72.mjs, sai ≠ 0 se falhar; --medir imprime os desenhos) ou por testarShopping72V7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { Canvas2D } from '../../tools/canvas2d.mjs';

const CTX = (v7 = true) => ({ animar: [], noite: false, vegetacao: 1, fixo: false, lotes: true, variacao: 0, v4: true, v6: true, v7 });

// assinatura da geometria estática (contagem de vértices + soma das posições)
function assinatura(g) {
  let n = 0; let s = 0;
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    const p = o.geometry.attributes.position; n += p.count;
    for (let i = 0; i < p.count; i += 7) s += p.getX(i) * 0.37 + p.getY(i) * 1.3 + p.getZ(i) * 0.11;
    if (o.isInstancedMesh) { const a = o.instanceMatrix.array; for (let i = 12; i < a.length; i += 16) s += a[i] * 0.5 + a[i + 2] * 0.25; }
  });
  return `${n}:${s.toFixed(2)}`;
}

// põe a "sonda" do fundo na câmera (como fundos.atualizar faz), roda a animação e conta os desenhos no frustum
function desenhos(g, ctx, pos, olha, { fov = 55, t = 2 } = {}) {
  const cam = new THREE.PerspectiveCamera(fov, 9 / 16, 0.3, 900); cam.position.set(...pos); cam.lookAt(...olha); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  for (const o of ctx.seguem || []) o.o.position.copy(o.base).add(cam.position);
  for (const f of ctx.animar) f(t);
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  g.updateMatrixWorld(true);
  let d = 0;
  g.traverseVisible((o) => {
    if (!o.isMesh || !o.layers.test(cam.layers) || (o.isInstancedMesh && !o.count)) return;
    if (o.isInstancedMesh) o.computeBoundingSphere(); else if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (o.isSkinnedMesh) { d++; return; } // personagem fundido: 1 desenho
    if (fr.intersectsSphere((o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere).clone().applyMatrix4(o.matrixWorld))) d++;
  });
  return d;
}

// câmeras de referência (as mesmas das fotos da V7.2)
const CAMERAS = {
  atrio: [[-8, 8.5, 0], [14, 3, 0]],
  galeria: [[-22, 2.2, 4.6], [8, 4.5, -1.5]],
  praca: [[36, 4.2, -15], [46, 0.8, 0]],
  brasileiranas: [[-36, 1.8, -1.5], [-50, 1.5, -6]],
  fachada: [[-18, 2, 2.5], [-40, 2.8, -0.5]],
  cinema: [[4.4, 6.3, -19.6], [-5, 3.5, -37]],
};
const MAX_DESENHOS = 300; // só o fundo; o resto dos 400 fica para personagens, vida e efeitos

export async function testarShopping72V7({ medirTudo = false } = {}) {
  const falhas = []; const medidas = {};
  const semDoc = typeof globalThis.document === 'undefined';
  if (semDoc) globalThis.document = { createElement: () => new Canvas2D(), getElementById: () => null, querySelectorAll: () => [] };
  try {
    const F = await import('../../engine/fundos.js');
    const { montarShopping } = await import('../../engine/shopping.js');
    if (!F.INTERNOS.has('shopping')) falhas.push('"shopping" fora de INTERNOS');

    // ---- montagem determinística ----
    const g = new THREE.Group(); const ctx = CTX();
    const t0 = Date.now(); montarShopping(g, ctx); medidas.ms = Date.now() - t0;
    ctx.seguem = []; g.traverse((o) => { if (o.userData.segueCamera) ctx.seguem.push({ o, base: o.position.clone() }); });
    const g2 = new THREE.Group(); montarShopping(g2, CTX());
    if (assinatura(g) !== assinatura(g2)) falhas.push('shopping: duas montagens deram geometrias diferentes (aleatório sem semente?)');

    // ---- nada enterrado ----
    g.updateMatrixWorld(true);
    let minY = Infinity; let quem = '';
    const caixa = new THREE.Box3();
    g.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      if (o.isInstancedMesh) { if (!o.count) return; o.computeBoundingBox(); caixa.copy(o.boundingBox).applyMatrix4(o.matrixWorld); } else caixa.setFromObject(o);
      if (caixa.min.y < minY) { minY = caixa.min.y; quem = o.name; }
    });
    if (minY < -0.1) falhas.push(`shopping: "${quem}" abaixo do chão (y ${minY.toFixed(2)})`);

    // ---- conteúdo ----
    const sh = ctx.shopping || {};
    Object.assign(medidas, { lojas: sh.lojas, mesas: sh.mesas, assentos: sh.assentos, gente: sh.gente, zonas: sh.zonas });
    if (!(sh.lojas >= 30)) falhas.push(`shopping: poucas lojas (${sh.lojas})`);
    if (!(sh.mesas >= 20)) falhas.push(`shopping: poucas mesas na praça de alimentação (${sh.mesas})`);
    if (!(sh.gente >= 150)) falhas.push(`shopping: pouca gente (${sh.gente})`);
    if (!sh.atlas || sh.atlas.cheio) falhas.push(`shopping: atlas de placas estourou (${sh.atlas?.cheio} placas sem lugar)`);
    const nomes = new Set(); g.traverse((o) => { if (o.isMesh) nomes.add(o.name); });
    for (const z of ['praca', 'brasileiranas', 'mercado', 'saguao', 'sala']) {
      if (![...nomes].some((n) => n.startsWith(`shopping:${z}`))) falhas.push(`shopping: falta a zona "${z}"`);
    }

    // ---- assentos (convenção de engine/assentos.js) ----
    const TIPOS = /^shopping:(cadeira|banco|poltrona|estofada|pufe)@/;
    let malhas = 0; let sem = 0; let ruins = 0;
    g.traverse((o) => {
      if (!o.isInstancedMesh || !TIPOS.test(o.name) || !o.count) return;
      malhas++;
      const a = o.userData.assentos;
      if (!a?.length) { sem++; return; }
      for (const s of a) if (!Array.isArray(s.pos) || s.pos.length !== 3 || typeof s.pes !== 'number' || typeof s.giro !== 'number' || !(s.pos[1] > s.pes)) ruins++;
    });
    medidas.malhasAssento = malhas;
    if (!malhas) falhas.push('shopping: nenhuma malha de assento');
    if (sem) falhas.push(`shopping: ${sem} malhas de assento sem userData.assentos`);
    if (ruins) falhas.push(`shopping: ${ruins} assentos fora do formato {pos, giro, pes}`);
    if (!(g.userData.assentos?.length >= 300)) falhas.push(`shopping: g.userData.assentos curto (${g.userData.assentos?.length})`);

    // ---- caminhos para a vida ----
    const R = ctx.rotas || {};
    if (!ctx.interno) falhas.push('shopping: ctx.interno não marcado');
    if (!((R.corredores || []).length >= 20)) falhas.push('shopping: poucos corredores para a vida');
    if (!((R.assentos || []).length >= 40)) falhas.push('shopping: poucos assentos para a vida');
    if (!((R.postos || []).length >= 20)) falhas.push('shopping: poucos postos (balcões/caixas) para a vida');
    if (!((g.userData.obstaculosV7 || []).length >= 100)) falhas.push('shopping: poucos obstáculos para os caminhos');

    // ---- desenhos ----
    for (const [k, [p, o]] of Object.entries(CAMERAS)) {
      medidas[k] = desenhos(g, ctx, p, o);
      if (medidas[k] > MAX_DESENHOS) falhas.push(`shopping: ${medidas[k]} desenhos na câmera "${k}" (máx. ${MAX_DESENHOS} para o fundo)`);
    }

    // ---- registro: "shopping" novo só na V7 ----
    const scene = new THREE.Scene();
    const fundos = F.criarFundos(scene, { lotes: true });
    const usa = (v7) => {
      fundos.aplicar({}, { fundo: 'shopping', clima: 'limpo', horario: 'dia', v3: true, v4: true, v5: true, v6: true, v7 });
      const gg = scene.children.find((x) => x.name.startsWith('fundo:shopping') && x.visible);
      let novo = false; gg?.traverse((o) => { if (o.name?.startsWith('shopping:')) novo = true; });
      return { gg, novo };
    };
    const a7 = usa(true); const a6 = usa(false);
    if (!a7.gg || !a7.novo) falhas.push('shopping: com v7 o fundo devia montar o shopping novo');
    if (!a6.gg || a6.novo) falhas.push('shopping: sem v7 devia seguir com o shopping antigo');
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally { if (semDoc) delete globalThis.document; }
  if (medirTudo) return { falhas, medidas };
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const medirTudo = process.argv.includes('--medir');
  const r = await testarShopping72V7({ medirTudo });
  const f = medirTudo ? r.falhas : r;
  if (medirTudo) console.log(r.medidas);
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('shopping da V7.2: tudo certo');
}
