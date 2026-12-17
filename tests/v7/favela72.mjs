// Autoteste da V7.2 (favela de morro, engine/favela.js), só com "versao": 7.
// Confere: o fundo "favela" monta igual duas vezes (sem Math.random); nada abaixo do chão; casas de perto com cômodos
// (e cópia acesa para a noite); moradores na janela, na laje (varal e pipa) e andando na escadaria; escadas e becos
// com pegadas/obstáculos para os caminhos; poucos desenhos nas câmeras de rua, de beco e no geral (perfil "alto":
// 400 por quadro); "comunidade" só vira a favela nova com ctx.v7 (V1–V6 seguem com o mundo antigo).
// Roda sozinho (node tests/v7/favela72.mjs, sai ≠ 0 se falhar; --medir imprime os desenhos) ou por testarFavela72V7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { Canvas2D } from '../../tools/canvas2d.mjs';

const CTX = (v7 = true) => ({ animar: [], noite: false, vegetacao: 1, fixo: true, lotes: true, variacao: 0, v4: true, v6: true, v7 });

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
function desenhos(g, ctx, pos, olha, { fov = 55, t = 2, noite = 0 } = {}) {
  const cam = new THREE.PerspectiveCamera(fov, 9 / 16, 0.5, 900); cam.position.set(...pos); cam.lookAt(...olha); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  for (const o of ctx.seguem || []) o.o.position.copy(o.base).add(cam.position);
  ctx.noiteFator?.(noite);
  for (const f of ctx.animar) f(t);
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  g.updateMatrixWorld(true);
  let d = 0;
  g.traverseVisible((o) => {
    if (!o.isMesh || !o.layers.test(cam.layers) || (o.isInstancedMesh && !o.count)) return;
    if (o.isInstancedMesh) o.computeBoundingSphere(); else if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (o.isSkinnedMesh) { d++; return; } // personagem fundido: 1 desenho (a esfera da pose de repouso não serve)
    if (fr.intersectsSphere((o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere).clone().applyMatrix4(o.matrixWorld))) d++;
  });
  return d;
}

export async function testarFavela72V7({ medirTudo = false } = {}) {
  const falhas = []; const medidas = {};
  const semDoc = typeof globalThis.document === 'undefined';
  if (semDoc) globalThis.document = { createElement: () => new Canvas2D(), getElementById: () => null, querySelectorAll: () => [] };
  try {
    const F = await import('../../engine/fundos.js');
    const { MUNDOS_V4 } = await import('../../engine/mundos_v4.js');
    if (!F.FUNDOS_NOMES.includes('favela')) falhas.push('"favela" fora de FUNDOS_NOMES');
    if (!MUNDOS_V4.favela) falhas.push('MUNDOS_V4.favela não registrado');

    // ---- montagem determinística ----
    const g = new THREE.Group(); const ctx = CTX();
    const t0 = Date.now(); MUNDOS_V4.favela(g, ctx); medidas.ms = Date.now() - t0;
    ctx.seguem = []; g.traverse((o) => { if (o.userData.segueCamera) ctx.seguem.push({ o, base: o.position.clone() }); });
    const g2 = new THREE.Group(); MUNDOS_V4.favela(g2, CTX());
    if (assinatura(g) !== assinatura(g2)) falhas.push('favela: duas montagens deram geometrias diferentes (aleatório sem semente?)');

    // ---- nada enterrado (caixa no mundo de cada malha fixa) ----
    g.updateMatrixWorld(true);
    let minY = Infinity; let quem = '';
    const caixa = new THREE.Box3();
    g.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      if (o.isInstancedMesh) { o.computeBoundingBox(); caixa.copy(o.boundingBox).applyMatrix4(o.matrixWorld); } else caixa.setFromObject(o);
      if (caixa.min.y < minY) { minY = caixa.min.y; quem = o.name; }
    });
    if (minY < -0.1) falhas.push(`favela: "${quem}" abaixo do chão (y ${minY.toFixed(2)})`);

    // ---- casas, interiores, escadas, caminhos ----
    const fv = ctx.favela || {};
    medidas.casas = fv.casas; medidas.perto = fv.perto;
    if (!(fv.casas >= 200)) falhas.push(`favela: poucas casas (${fv.casas})`);
    if (!(fv.perto >= 20)) falhas.push(`favela: poucas casas de perto com cômodos (${fv.perto})`);
    if (!(fv.escadas?.length >= 3)) falhas.push('favela: sem escadarias');
    let dia = 0; let noite = 0;
    g.traverse((o) => { if (!o.isMesh) return; if (/\|int/.test(o.name)) dia++; if (o.name.startsWith('favela:') && o.material?.toneMapped === false) noite++; });
    if (!dia) falhas.push('favela: casas de perto sem cômodos por dentro');
    if (!noite) falhas.push('favela: cômodos sem cópia acesa para a noite');
    const obst = g.userData.obstaculosV7 || [];
    if (obst.length < 500) falhas.push(`favela: poucos obstáculos para os caminhos (${obst.length})`);
    if ((ctx.pegadas || []).length < 10) falhas.push('favela: escadarias sem pegadas (degraus) para os caminhos');
    const R = ctx.rotas || {};
    if (!(R.calcadas || []).length || !(R.faixas || []).length) falhas.push('favela: sem calçada/faixas na rua de baixo');
    if (!ctx.soMontanhas || ctx.chao !== 'concreto') falhas.push('favela: ctx.soMontanhas/ctx.chao não marcados');

    // ---- gente: janela, laje (varal e pipa), escadaria ----
    const mor = g.userData.moradoresFavela || [];
    const n = (tipo) => mor.filter((m) => m.tipo === tipo).length;
    medidas.moradores = mor.length; medidas.janela = n('janela');
    if (n('janela') < 6) falhas.push(`favela: poucas pessoas na janela (${n('janela')})`);
    if (!mor.some((m) => m.clip === 'pendurar_roupa')) falhas.push('favela: ninguém estendendo roupa na laje');
    if (!mor.some((m) => m.pipa)) falhas.push('favela: nenhuma criança soltando pipa');
    if (!mor.some((m) => m.tipo === 'anda')) falhas.push('favela: ninguém andando nos becos/escadarias');
    if (mor.length > 40) falhas.push(`favela: gente demais (${mor.length}) para o orçamento`);

    // ---- desenhos (o fundo fica com bem menos que os 400 do perfil "alto") ----
    medidas.rua = desenhos(g, ctx, [6, 1.7, 9], [0, 3, -20]);
    medidas.beco = desenhos(g, ctx, [1.0, 1.7, 4.2], [0, 3.2, -10]);
    medidas.escada = desenhos(g, ctx, [0.1, 5.3, -14], [0, 8, -30]);
    medidas.geralNoite = desenhos(g, ctx, [18, 16, 34], [0, 20, -55], { fov: 50, noite: 1 });
    for (const k of ['rua', 'beco', 'escada']) if (medidas[k] > 260) falhas.push(`favela: ${medidas[k]} desenhos na câmera "${k}" (máx. 260 para o fundo)`);
    if (medidas.geralNoite > 300) falhas.push(`favela: ${medidas.geralNoite} desenhos no geral à noite (máx. 300 para o fundo)`);

    // ---- comunidade: favela nova só na V7 ----
    const c7 = CTX(true); MUNDOS_V4.comunidade(new THREE.Group(), c7);
    if (!c7.favela) falhas.push('comunidade: na V7 devia montar a favela nova');
    const c6 = CTX(false); MUNDOS_V4.comunidade(new THREE.Group(), c6);
    if (c6.favela) falhas.push('comunidade: sem V7 devia seguir com o mundo antigo');
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally { if (semDoc) delete globalThis.document; }
  if (medirTudo) return { falhas, medidas };
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const medirTudo = process.argv.includes('--medir');
  const r = await testarFavela72V7({ medirTudo });
  const f = medirTudo ? r.falhas : r;
  if (medirTudo) console.log(r.medidas);
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('favela da V7.2: tudo certo');
}
