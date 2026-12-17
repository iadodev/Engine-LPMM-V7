// Autoteste da V7.2 (cidade de verdade, engine/cidade_real.js), só com "versao": 7.
// Confere: o fundo "cidade_real" monta igual duas vezes (sem Math.random); as ruas vão até a névoa (asfalto até ±600 m,
// nenhuma rua acabando no meio do mapa); quarteirão nenhum invade rua; postes dos dois lados com fios entre eles;
// semáforo, faixas de carro com parada, calçadas e travessias para a vida; nada enterrado; cidade/centro/bairro/
// rua_comercial só viram a cidade nova com ctx.v7 (V1–V6 seguem com o mundo antigo) e poucos desenhos numa câmera na rua.
// Roda sozinho (node tests/v7/cidade72.mjs, sai ≠ 0 se falhar; --medir imprime os desenhos) ou por testarCidade72V7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { Canvas2D } from '../../tools/canvas2d.mjs';

const CTX = (v7 = true) => ({ animar: [], noite: false, vegetacao: 1, fixo: true, lotes: true, variacao: 0, v4: true, v6: true, v7 });

// assinatura da geometria (contagem de vértices + soma das posições) — o mesmo fundo tem de sair igual
function assinatura(g) {
  let n = 0; let s = 0;
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position; n += p.count;
    for (let i = 0; i < p.count; i += 7) s += p.getX(i) * 0.37 + p.getY(i) * 1.3 + p.getZ(i) * 0.11;
    if (o.isInstancedMesh) { const a = o.instanceMatrix.array; for (let i = 12; i < a.length; i += 16) s += a[i] * 0.5 + a[i + 2] * 0.25; }
  });
  return `${n}:${s.toFixed(2)}`;
}

// desenhos que uma câmera vê (malha visível com a esfera no frustum, como o three faz)
function desenhos(g, pos, olha, fov = 55) {
  const cam = new THREE.PerspectiveCamera(fov, 9 / 16, 0.5, 900); cam.position.set(...pos); cam.lookAt(...olha); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  g.updateMatrixWorld(true);
  let d = 0;
  g.traverseVisible((o) => {
    if (!o.isMesh || (o.isInstancedMesh && !o.count)) return;
    if (o.isInstancedMesh) o.computeBoundingSphere(); else if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (fr.intersectsSphere((o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere).clone().applyMatrix4(o.matrixWorld))) d++;
  });
  return d;
}

export async function testarCidade72V7({ medirTudo = false } = {}) {
  const falhas = []; const medidas = {};
  const semDoc = typeof globalThis.document === 'undefined';
  if (semDoc) globalThis.document = { createElement: () => new Canvas2D(), getElementById: () => null, querySelectorAll: () => [] };
  try {
    const F = await import('../../engine/fundos.js');
    const { MUNDOS_V4 } = await import('../../engine/mundos_v4.js');
    const { MUNDOS, V7_URBANO } = await import('../../engine/mundos.js');
    const { planoCidade, PERFIS_CIDADE } = await import('../../engine/cidade_real.js');
    if (!F.FUNDOS_NOMES.includes('cidade_real')) falhas.push('"cidade_real" fora de FUNDOS_NOMES');
    if (!MUNDOS_V4.cidade_real) falhas.push('MUNDOS_V4.cidade_real não registrado');
    for (const n of ['cidade', 'centro', 'bairro', 'rua_comercial']) if (!V7_URBANO[n]) falhas.push(`V7_URBANO.${n} não registrado`);

    // ---- plano: ruas contínuas até a névoa, quarteirões fora das ruas ----
    for (const nome of Object.keys(PERFIS_CIDADE)) {
      const p = planoCidade(nome);
      if (!(p.ext >= 600)) falhas.push(`${nome}: malha de ruas só até ${p.ext} m`);
      if (p.ruasX.length < 8 || p.ruasZ.length < 8) falhas.push(`${nome}: poucas ruas (${p.ruasX.length}×${p.ruasZ.length})`);
      if (!p.ruasX.some((r) => r.principal)) falhas.push(`${nome}: sem avenida principal`);
      const ruas = [...p.ruasX.map((r) => ({ x0: -p.ext, x1: p.ext, z0: r.z - r.larg / 2, z1: r.z + r.larg / 2 })), ...p.ruasZ.map((r) => ({ x0: r.x - r.larg / 2, x1: r.x + r.larg / 2, z0: -p.ext, z1: p.ext }))];
      const invade = p.quarteiroes.filter((q) => ruas.some((r) => q.x0 < r.x1 - 0.01 && q.x1 > r.x0 + 0.01 && q.z0 < r.z1 - 0.01 && q.z1 > r.z0 + 0.01));
      if (invade.length) falhas.push(`${nome}: ${invade.length} quarteirão(ões) em cima da rua`);
      const bad = p.quarteiroes.filter((q) => !(q.lote.x0 >= q.x0 && q.lote.x1 <= q.x1 && q.lote.z0 >= q.z0 && q.lote.z1 <= q.z1));
      if (bad.length) falhas.push(`${nome}: lote fora do quarteirão (calçada)`);
    }

    // ---- fundo montado ----
    const g = new THREE.Group(); const ctx = CTX();
    const t0 = Date.now(); MUNDOS_V4.cidade_real(g, ctx); medidas.ms = Date.now() - t0;
    const g2 = new THREE.Group(); MUNDOS_V4.cidade_real(g2, CTX());
    if (assinatura(g) !== assinatura(g2)) falhas.push('cidade_real: duas montagens deram geometrias diferentes (aleatório sem semente?)');
    const nomes = (x) => { const a = []; x.traverse((o) => { if (o.isMesh) a.push(o.name); }); return a.join('\n'); };
    if (nomes(g) !== nomes(g2)) falhas.push('cidade_real: nomes das malhas mudam entre montagens (pacote não reproduzível)');
    const caixa = new THREE.Box3().setFromObject(g);
    if (caixa.min.x > -590 || caixa.max.x < 590 || caixa.min.z > -560 || caixa.max.z < 560) falhas.push(`cidade_real: cidade pequena demais (${caixa.min.x.toFixed(0)}…${caixa.max.x.toFixed(0)})`);
    if (caixa.min.y < -0.1) falhas.push(`cidade_real: algo abaixo do chão (y ${caixa.min.y.toFixed(2)})`);
    // asfalto até a névoa nas duas pontas da avenida
    let asfX0 = 0; let asfX1 = 0; let fios = 0;
    g.traverse((o) => {
      if (!o.isMesh) return;
      if (/\|asfalto$/.test(o.name)) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; asfX0 = Math.min(asfX0, b.min.x); asfX1 = Math.max(asfX1, b.max.x); }
      if (/\|fio$/.test(o.name)) fios += o.geometry.attributes.position.count;
    });
    if (asfX0 > -600 || asfX1 < 600) falhas.push(`cidade_real: asfalto só de ${asfX0.toFixed(0)} a ${asfX1.toFixed(0)} m (devia ir até a névoa)`);
    if (fios < 2000) falhas.push(`cidade_real: poucos fios entre os postes (${fios} vértices)`);
    // postes dos dois lados da avenida, perto da ação
    const av = ctx.cidade?.plano?.ruasX.find((r) => r.principal);
    const postes = g.getObjectByName('cidade:postes');
    if (!postes?.isInstancedMesh || postes.count < 60) falhas.push(`cidade_real: poucos postes (${postes?.count ?? 0})`);
    else if (av) {
      const M = new THREE.Matrix4(); const P = new THREE.Vector3(); let norte = 0; let sul = 0; let noAsfalto = 0;
      for (let i = 0; i < postes.count; i++) {
        postes.getMatrixAt(i, M); P.setFromMatrixPosition(M);
        if (Math.abs(P.x) < 150 && P.z > av.z + av.larg / 2 && P.z < av.z + av.larg / 2 + av.calc) sul++;
        if (Math.abs(P.x) < 150 && P.z < av.z - av.larg / 2 && P.z > av.z - av.larg / 2 - av.calc) norte++;
        for (const r of ctx.cidade.plano.ruasX) if (Math.abs(P.z - r.z) < r.larg / 2 - 0.05) noAsfalto++;
      }
      if (norte < 4 || sul < 4) falhas.push(`cidade_real: postes só de um lado da avenida (${norte}/${sul})`);
      if (noAsfalto) falhas.push(`cidade_real: ${noAsfalto} poste(s) no meio da rua`);
    }
    // vida: faixas com parada no semáforo, calçadas, travessias; horizonte só com montanhas
    const R = ctx.rotas || {};
    if (!R.semaforo || !(R.faixas || []).some((f) => f.parada > 0)) falhas.push('cidade_real: sem semáforo/parada para os carros');
    if ((R.calcadas || []).length < 4 || !(R.travessias || []).length) falhas.push('cidade_real: sem calçadas/travessias para os pedestres');
    if (!ctx.soMontanhas || ctx.chao !== 'concreto') falhas.push('cidade_real: ctx.soMontanhas/ctx.chao não marcados');
    if (!ctx.cidade?.bar) falhas.push('cidade_real: bar da esquina não montado');

    // ---- desenhos numa câmera de rua (perfil "alto": 400 por quadro; o fundo fica com bem menos) ----
    medidas.avenida = desenhos(g, [-3, 1.7, -13], [-200, 7, -13.6]);
    medidas.esquina = desenhos(g, [0, 1.8, 9], [0, 1.5, -10], 50);
    medidas.drone = desenhos(g, [75, 58, 105], [-10, 4, -120]);
    for (const k of ['avenida', 'esquina']) if (medidas[k] > 180) falhas.push(`cidade_real: ${medidas[k]} desenhos na câmera "${k}" (máx. 180 para o fundo)`);
    if (medidas.drone > 230) falhas.push(`cidade_real: ${medidas.drone} desenhos no drone (máx. 230 para o fundo)`);

    // ---- cenários urbanos: cidade nova só na V7 ----
    const roteiros = [['cidade', MUNDOS.cidade], ['centro', MUNDOS_V4.centro], ['bairro', MUNDOS_V4.bairro], ['rua_comercial', MUNDOS_V4.rua_comercial]];
    for (const [nome, fn] of roteiros) {
      const c7 = CTX(true); fn(new THREE.Group(), c7);
      if (!c7.cidade || !c7.soMontanhas) falhas.push(`${nome}: na V7 devia montar a cidade de verdade`);
      const c6 = CTX(false); fn(new THREE.Group(), c6);
      if (c6.cidade || c6.soMontanhas) falhas.push(`${nome}: sem V7 devia seguir com o mundo antigo`);
    }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally { if (semDoc) delete globalThis.document; }
  if (medirTudo) return { falhas, medidas };
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const medirTudo = process.argv.includes('--medir');
  const r = await testarCidade72V7({ medirTudo });
  const f = medirTudo ? r.falhas : r;
  if (medirTudo) console.log(r.medidas);
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('cidade de verdade da V7.2: tudo certo');
}
