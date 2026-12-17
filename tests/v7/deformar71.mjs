// Autoteste da V7.1: deformações novas (achatar, murchar, partir_ao_meio, lascar) e marcas coloridas em PNG
// (queimado, ferrugem, mofo, mancha_agua, sujeira). Roda sozinho (node tests/v7/deformar71.mjs, sai ≠ 0 se falhar)
// ou por testarDeformar71V7().
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { FORMAS_V7, QUEBRAS_V7, TIPOS_DEFORMAR, prepararDeformacoesV7 } from '../../engine/deformar.js';
import { Canvas2D } from '../../tools/canvas2d.mjs';
import { MARCAS_DA_ENGINE, estagiosDe, imagem, imagensDoStoryboard, usarLeituraNode } from '../../engine/imagens.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
usarLeituraNode(fs, zlib);

const caixa = (o) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };
const posicoes = (o) => { const out = []; o.updateMatrixWorld(true); o.traverse((m) => { if (m.isMesh && m.visible) { const P = m.geometry.attributes.position; const v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); out.push(+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)); } } }); return out.join(','); };
function pilar(w = 0.6, h = 2) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w, 2, 4, 2), new THREE.MeshStandardMaterial());
  m.position.y = h / 2; g.add(m);
  new THREE.Scene().add(g); g.updateMatrixWorld(true);
  return g;
}
const montar = (o, obj = pilar()) => ({ obj, at: prepararDeformacoesV7({ obj, escala: 1, id: 'teste' }, o) });
// V7.1: tampas de miolo do corte (partir_ao_meio/lascar): malhas "tampa_corte_*" presas ao pedaço
const tampasDe = (g) => { const out = []; g.traverse((m) => { if (m.isMesh && m.name.startsWith('tampa_corte_')) out.push(m); }); return out; };
// área da tampa projetada no plano do corte (não muda com o relevo da fratura)
const areaPlano = (m) => {
  const P = m.geometry.attributes.position.array; const k = m.userData.tampaCorteV71.eixo; let a = 0;
  for (let i = 0; i < P.length; i += 9) {
    const e1 = [P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]]; const e2 = [P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]];
    a += Math.abs([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]][k]) / 2;
  }
  return a;
};
const verticesMundo = (m) => { m.updateWorldMatrix(true, false); const P = m.geometry.attributes.position; const v = new THREE.Vector3(); return Array.from({ length: P.count }, (_, i) => v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).clone()); };

export async function testarDeformar71V7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  const docAntes = globalThis.document; // texturas viram canvas (como no exportador)
  if (!docAntes) globalThis.document = { createElement: (t) => { if (t !== 'canvas') throw new Error(t); return new Canvas2D(); } };
  try {
    exige(['achatar', 'murchar'].every((t) => FORMAS_V7.includes(t)), `FORMAS_V7 sem achatar/murchar: ${FORMAS_V7.join(', ')}`);
    exige(['quebrar', 'partir_ao_meio', 'lascar'].every((t) => QUEBRAS_V7.includes(t)), `QUEBRAS_V7: ${QUEBRAS_V7.join(', ')}`);
    exige(TIPOS_DEFORMAR.length === FORMAS_V7.length + QUEBRAS_V7.length, 'TIPOS_DEFORMAR incompleto');

    // achatar (pancada): em t=em nada mudou; logo depois fica com ~altura; base no chão; alarga
    {
      const { obj, at } = montar({ deformar: [{ tipo: 'achatar', em: 1, altura: 0.2 }] });
      const b0 = caixa(obj); at(0.9); const bA = caixa(obj);
      exige(Math.abs((bA.max.y - bA.min.y) - (b0.max.y - b0.min.y)) < 1e-3, 'achatar: mudou antes do "em"');
      at(1 + 0.18 * 1.75); const bM = caixa(obj); // logo após a pancada (passa um tico do alvo e volta)
      at(3); const b1 = caixa(obj); const h1 = b1.max.y - b1.min.y;
      exige(Math.abs(h1 - 0.4) < 0.02, `achatar: altura final ${h1.toFixed(3)} (esperava 0.4 = 20% de 2 m)`);
      exige(bM.max.y - bM.min.y < h1 - 0.01, `achatar: a pancada não passa do alvo (sem o quique): ${(bM.max.y - bM.min.y).toFixed(3)}`);
      exige(Math.abs(b1.min.y) < 1e-3, `achatar: saiu do chão (min.y ${b1.min.y.toFixed(3)})`);
      exige(b1.max.x - b1.min.x > (b0.max.x - b0.min.x) * 1.4, `achatar: não alargou (${(b1.max.x - b1.min.x).toFixed(2)} m)`);
      const p1 = posicoes(obj); at(1.5); at(3); exige(p1 === posicoes(obj), 'achatar: o mesmo t deu posições diferentes');
      // com de/ate também funciona (achata devagar)
      const m2 = montar({ deformar: [{ tipo: 'achatar', de: 0, ate: 1, altura: 0.5 }] }); m2.at(1);
      const h2 = caixa(m2.obj).max.y; exige(Math.abs(h2 - 1) < 0.02, `achatar de/ate: altura ${h2.toFixed(3)} (esperava 1)`);
    }
    // murchar: encolhe, base no chão, topo desce mais que a largura
    {
      const { obj, at } = montar({ deformar: [{ tipo: 'murchar', de: 0, ate: 1, quanto: 0.6 }] });
      const b0 = caixa(obj); at(0); const p0 = posicoes(obj); at(1); const b1 = caixa(obj);
      const fh = (b1.max.y - b1.min.y) / (b0.max.y - b0.min.y); const fw = (b1.max.x - b1.min.x) / (b0.max.x - b0.min.x);
      exige(fh < 0.75 && fh > 0.3, `murchar: altura virou ${(fh * 100).toFixed(0)}%`);
      exige(fw < 0.95, `murchar: largura não encolheu (${(fw * 100).toFixed(0)}%)`);
      exige(Math.abs(b1.min.y) < 1e-3, `murchar: saiu do chão (${b1.min.y.toFixed(3)})`);
      at(0); exige(posicoes(obj) === p0, 'murchar: voltar a t=0 não devolve a forma original');
      let nan = false; obj.traverse((m) => { if (m.isMesh) for (const x of m.geometry.attributes.position.array) if (!Number.isFinite(x)) nan = true; });
      exige(!nan, 'murchar: vértice NaN');
    }
    // partir_ao_meio: 2 metades; antes do "em" iguais ao original; depois cada uma tomba para o seu lado e fica no chão
    {
      const { obj, at } = montar({ deformar: [{ tipo: 'partir_ao_meio', em: 1, eixo: 'x', graus: 85 }] });
      const metades = obj.children.filter((c) => c.name.startsWith('pedaco_'));
      exige(metades.length === 2, `partir_ao_meio: ${metades.length} pedaços (esperava 2)`);
      at(0.5); const bA = caixa(obj);
      exige(Math.abs(bA.max.y - 2) < 1e-3 && Math.abs(bA.max.x - 0.3) < 1e-3, 'partir_ao_meio: mudou antes do "em"');
      at(4);
      if (metades.length === 2) {
        const [e, d] = metades.map((m) => caixa(m)).sort((a, b) => a.min.x - b.min.x);
        exige(e.max.x < 0.1 && d.min.x > -0.1, `partir_ao_meio: metades não foram para lados opostos (${e.max.x.toFixed(2)}, ${d.min.x.toFixed(2)})`);
        exige(e.max.y < 0.8 && d.max.y < 0.8, `partir_ao_meio: metades não tombaram (alturas ${e.max.y.toFixed(2)}, ${d.max.y.toFixed(2)})`);
        exige(e.min.y > -0.05 && d.min.y > -0.05, `partir_ao_meio: metade entrou no chão (${e.min.y.toFixed(3)}, ${d.min.y.toFixed(3)})`);
      }
      // tampas: cada metade fecha o corte com miolo sólido (área = seção 0,6 × 2 m), no plano do corte, escondidas até o "em"
      if (metades.length === 2) {
        const tps = metades.map(tampasDe);
        exige(tps.every((l) => l.length >= 1), `partir_ao_meio: metade sem tampa (${tps.map((l) => l.length).join(', ')})`);
        const todas = tps.flat();
        exige(todas.every((m) => m.material.isMeshStandardMaterial && !m.material.map && m.material.side === THREE.DoubleSide), 'partir_ao_meio: tampa com material fora do padrão (o Rust desenha MeshStandardMaterial)');
        exige(todas.every((m) => metades.includes(m.parent)), 'partir_ao_meio: tampa não é filha da metade');
        at(0.5);
        exige(todas.every((m) => !m.visible), 'partir_ao_meio: tampa visível antes do "em"');
        for (const [i, l] of tps.entries()) {
          const area = l.reduce((a, m) => a + areaPlano(m), 0);
          exige(Math.abs(area - 1.2) < 0.06, `partir_ao_meio: tampa da metade ${i} com área ${area.toFixed(3)} (esperava 1,2 m²)`);
          const plano = l[0].userData.tampaCorteV71.plano;
          const longe = Math.max(...l.flatMap(verticesMundo).map((v) => Math.abs(v.x - plano)));
          exige(Math.abs(plano) < 0.05 && longe < 0.075, `partir_ao_meio: tampa fora do plano do corte (plano x=${plano.toFixed(3)}, até ${longe.toFixed(3)} dele)`);
        }
        const ini = tps.map((l) => verticesMundo(l[0])[0]);
        at(4);
        exige(todas.every((m) => m.visible), 'partir_ao_meio: tampa escondida depois do "em"');
        tps.forEach((l, i) => {
          const b = caixa(metades[i]).expandByScalar(1e-3); const vs = l.flatMap(verticesMundo);
          exige(vs.every((v) => b.containsPoint(v)), `partir_ao_meio: tampa da metade ${i} saiu da metade`);
          exige(verticesMundo(l[0])[0].distanceTo(ini[i]) > 0.3, `partir_ao_meio: tampa da metade ${i} não acompanhou a metade`);
          const n = new THREE.Vector3(...l[0].geometry.attributes.normal.array.slice(0, 3)).transformDirection(l[0].matrixWorld);
          exige(Math.abs(n.y) > 0.8, `partir_ao_meio: tampa da metade ${i} não girou com ela (normal ${n.toArray().map((x) => x.toFixed(2))})`);
        });
      }
      const p = posicoes(obj); at(2); at(4); exige(p === posicoes(obj), 'partir_ao_meio: o mesmo t deu posições diferentes');
      const z = montar({ deformar: [{ tipo: 'partir_ao_meio', em: 0, eixo: 'z' }] }); z.at(3);
      const bz = z.obj.children.filter((c) => c.name.startsWith('pedaco_')).map((m) => caixa(m));
      exige(bz.length === 2 && bz.every((b) => b.max.y < 0.8), 'partir_ao_meio eixo z: metades não tombaram');
    }
    // lascar: 2 pedaços; o maior fica parado; a lasca sai e pousa no chão
    {
      const { obj, at } = montar({ deformar: [{ tipo: 'lascar', em: 1, lado: 'frente', canto: 'cima', tamanho: 0.3 }] });
      const pecas = obj.children.filter((c) => c.name.startsWith('pedaco_'));
      exige(pecas.length === 2, `lascar: ${pecas.length} pedaços (esperava 2)`);
      if (pecas.length === 2) {
        const tri = (g) => { let n = 0; g.traverse((m) => { if (m.isMesh) n += m.geometry.attributes.position.count / 3; }); return n; };
        const [lasca, resto] = pecas.sort((a, b) => tri(a) - tri(b));
        // tampas: a lasca e o buraco que ela deixa são sólidos (3 faces de corte: x=0,12, y=1,4, z=0,12)
        const tl = tampasDe(lasca); const tr = tampasDe(resto);
        exige(tl.length >= 3 && tr.length >= 3, `lascar: tampas ${tl.length}/${tr.length} (esperava 3 faces de corte em cada pedaço)`);
        const planos = [0.12, 1.4, 0.12];
        for (const [nome, l] of [['lasca', tl], ['resto', tr]]) {
          const area = l.reduce((a, m) => a + areaPlano(m), 0);
          exige(Math.abs(area - 0.2484) < 0.015, `lascar: tampas do ${nome} com área ${area.toFixed(4)} (esperava 0,2484 m²)`);
          for (const m of l) {
            const { eixo, plano } = m.userData.tampaCorteV71;
            exige(Math.abs(plano - planos[eixo]) < 1e-3, `lascar: tampa do ${nome} no plano errado (eixo ${eixo}, ${plano.toFixed(3)})`);
          }
        }
        at(0);
        exige([...tl, ...tr].every((m) => !m.visible), 'lascar: tampa visível antes do "em"');
        for (const m of [...tl, ...tr]) { // no plano, a menos do áspero (±0,014) e do miolo erguido para fora (0,018)
          const { eixo, plano } = m.userData.tampaCorteV71; const fora = Math.max(...verticesMundo(m).map((v) => Math.abs(v.getComponent(eixo) - plano)));
          exige(fora < 0.04, `lascar: tampa ${m.name} longe do plano do corte (${fora.toFixed(3)})`);
        }
        const tr0 = tr.flatMap(verticesMundo);
        at(0); const r0 = caixa(resto); const l0 = caixa(lasca);
        exige(l0.min.y > 1.2 && l0.max.z > 0.29, `lascar: a lasca não está no canto de cima da frente (y ${l0.min.y.toFixed(2)}, z ${l0.max.z.toFixed(2)})`);
        at(5); const r1 = caixa(resto); const l1 = caixa(lasca);
        exige(r0.min.distanceTo(r1.min) < 1e-4 && r0.max.distanceTo(r1.max) < 1e-4, 'lascar: o resto do objeto se mexeu');
        exige(l1.min.y > -0.05 && l1.min.y < 0.1, `lascar: a lasca não pousou no chão (min.y ${l1.min.y.toFixed(3)})`);
        exige(l1.max.z > 0.4, `lascar: a lasca não saiu para a frente (max.z ${l1.max.z.toFixed(2)})`);
        exige([...tl, ...tr].every((m) => m.visible), 'lascar: tampa escondida depois do "em"');
        const bl = l1.clone().expandByScalar(1e-3);
        exige(tl.flatMap(verticesMundo).every((v) => bl.containsPoint(v)), 'lascar: a tampa não foi junto com a lasca');
        exige(tr.flatMap(verticesMundo).every((v, i) => v.distanceTo(tr0[i]) < 1e-5), 'lascar: a tampa do buraco saiu do lugar');
      }
      // quebrar (V7.0) não ganha tampa: fica igual à V7.0
      {
        const q = montar({ deformar: [{ tipo: 'quebrar', em: 0, pedacos: 4 }] }); q.at(2);
        exige(tampasDe(q.obj).length === 0, 'quebrar: ganhou tampa de corte (deveria ficar igual à V7.0)');
      }
    }

    // marcas: 5 famílias × 4 estágios, PNG coloridos legíveis, estágio N cobre o N-1
    exige(JSON.stringify(MARCAS_DA_ENGINE) === JSON.stringify(['queimado', 'ferrugem', 'mofo', 'mancha_agua', 'sujeira']), `MARCAS_DA_ENGINE: ${MARCAS_DA_ENGINE.join(', ')}`);
    for (const fam of MARCAS_DA_ENGINE) {
      const nomes = estagiosDe(fam);
      exige(nomes.length === 4, `marca ${fam}: ${nomes.length} estágios`);
      let antes = 0; let cobre = true; let anterior = null;
      for (const n of nomes) {
        const arq = path.join(raiz, 'assets/texturas/marcas', `${n}.png`);
        if (!fs.existsSync(arq)) { falhas.push(`marca ${fam}: falta ${n}.png`); continue; }
        const img = imagem(n);
        if (!img) { falhas.push(`marca ${n}: não lê`); continue; }
        let opacos = 0; let cor = false;
        for (let i = 0; i < img.rgba.length; i += 4) {
          if (img.rgba[i + 3] > 20) { opacos++; if (Math.abs(img.rgba[i] - img.rgba[i + 2]) > 12) cor = true; }
          if (anterior && anterior[i + 3] > 60 && img.rgba[i + 3] < 8) cobre = false;
        }
        exige(opacos > antes, `marca ${n}: não cresceu (${opacos} px)`);
        exige(cor, `marca ${n}: sem cor (deveria vir colorida)`);
        let borda = 0; for (let x = 0; x < img.largura; x++) borda = Math.max(borda, img.rgba[x * 4 + 3], img.rgba[((img.altura - 1) * img.largura + x) * 4 + 3]);
        exige(borda < 10, `marca ${n}: encosta na borda da imagem (alfa ${borda})`);
        antes = opacos; anterior = img.rgba;
      }
      exige(cobre, `marca ${fam}: um estágio não cobre o anterior`);
    }
    // a marca vira decalque visível; sem de/ate fica parada no último estágio; com de/ate cresce
    {
      const { obj, at } = montar({ marca: [{ imagem: 'queimado', lado: 'frente', tamanho: 0.5 }, { imagem: 'ferrugem', lado: 'direita', de: 1, ate: 2 }] });
      const dec = []; obj.traverse((m) => { if (m.isMesh && m.userData.rachaduraV7) dec.push(m); });
      exige(dec.length === 8, `marca: ${dec.length} decalques (esperava 2 marcas × 4 estágios)`);
      at(0);
      const vis = (pref) => dec.filter((m) => m.visible && m.name.startsWith(pref)).map((m) => m.name);
      exige(JSON.stringify(vis('marca_queimado')) === '["marca_queimado_4"]', `marca parada: ${vis('marca_queimado').join(',')}`);
      exige(vis('marca_ferrugem').length === 0, 'marca com "de": apareceu antes da hora');
      at(1.5); const meio = vis('marca_ferrugem')[0]; at(2.5); const fim = vis('marca_ferrugem')[0];
      exige(meio && fim && meio !== fim && fim === 'marca_ferrugem_4', `marca crescendo: ${meio} → ${fim}`);
      exige(dec.every((m) => m.material.color.getHexString() === 'ffffff'), 'marca: a cor padrão deveria ser branca (o PNG já é colorido)');
      const e = montar({ marca: { imagem: 'mofo', estagio: 2, opacidade: 0.5 } }); e.at(0);
      const mf = []; e.obj.traverse((m) => { if (m.isMesh && m.userData.rachaduraV7 && m.visible) mf.push(m); });
      exige(mf.length === 1 && mf[0].name === 'marca_mofo_2' && Math.abs(mf[0].material.opacity - 0.5) < 1e-6, 'marca: "estagio"/"opacidade" não funcionaram');
      const nomes = imagensDoStoryboard({ cenas: [{ objetos: [{ marca: { imagem: 'mancha_agua' } }] }] });
      exige(['mancha_agua_1', 'mancha_agua_4'].every((n) => nomes.includes(n)), 'imagensDoStoryboard: não lista a marca');
      // marca + quebrar: o decalque vai junto com o pedaço
      const q = montar({ marca: { imagem: 'sujeira', lado: 'frente' }, deformar: { tipo: 'partir_ao_meio', em: 0 } }); q.at(2);
      let dentroDoPedaco = 0; q.obj.traverse((m) => { if (m.isMesh && m.userData.rachaduraV7) { let p = m.parent; while (p && !p.name.startsWith('pedaco_')) p = p.parent; if (p) dentroDoPedaco++; } });
      exige(dentroDoPedaco === 4, `marca + partir_ao_meio: ${dentroDoPedaco} decalques presos à metade (esperava 4)`);
    }

    // validador: aceita o certo e recusa o errado (só V7)
    const tmp = path.join(raiz, 'projects/_teste_d71_tmp');
    try {
      fs.mkdirSync(tmp, { recursive: true });
      fs.writeFileSync(path.join(tmp, 'frases.json'), JSON.stringify([{ n: 1, texto: 'A caixa quebra no meio.', inicio: 0, fim: 4 }]));
      const valida = (versao, objeto) => {
        fs.writeFileSync(path.join(tmp, 'storyboard.json'), JSON.stringify({ versao, ambiente: { fundo: 'campo' }, cenas: [{ frases: [1], objetos: [{ id: 'cx', asset: 'caixa_papelao', pos: [0, 0, 0], ...objeto }] }] }));
        const r = spawnSync(process.execPath, [path.join(raiz, 'tools/validar.mjs'), 'projects/_teste_d71_tmp', '--json', '--sem-audio'], { cwd: raiz, encoding: 'utf8', maxBuffer: 1 << 24 });
        const linha = (r.stdout || '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
        try { return JSON.parse(linha); } catch { return { erros: [`saída ilegível: ${(r.stderr || r.stdout || '').slice(0, 200)}`], avisos: [] }; }
      };
      const bons = { deformar: [{ tipo: 'achatar', em: '+1' }, { tipo: 'murchar', de: '+0.5', ate: '+3' }, { tipo: 'lascar', em: '+2', lado: 'cima', tamanho: 0.2 }], marca: [{ imagem: 'queimado' }, { imagem: 'mofo', estagio: 3, opacidade: 0.8 }] };
      const r7 = valida(7, bons);
      const meus = (r) => (r.erros || []).filter((e) => /deformar|marca/.test(e));
      exige(!meus(r7).length, `validar: recusou o certo (${meus(r7).join(' | ')})`);
      const r7b = valida(7, { deformar: [{ tipo: 'partir_ao_meio' }, { tipo: 'lascar', em: 1, tamanho: 2 }], marca: [{ imagem: 'lodo' }, { imagem: 'mofo', estagio: 7 }] });
      exige(meus(r7b).length >= 4, `validar: aceitou o errado (${meus(r7b).join(' | ') || 'nenhum erro'})`);
      const r6 = valida(6, bons);
      exige((r6.avisos || []).concat(r6.erros || []).some((e) => /marca/.test(e) && /V7/.test(e)), 'validar: marca em "versao": 6 sem aviso');
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } catch (e) { falhas.push(`erro: ${e.stack || e.message}`); } finally { if (!docAntes) delete globalThis.document; }
  return falhas;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarDeformar71V7();
  if (f.length) { console.log(`deformar/marcas V7.1: ${f.length} falha(s)\n - ${f.join('\n - ')}`); process.exit(1); }
  console.log('deformar/marcas V7.1: tudo certo');
}
