// Autoteste do detalhamento da V7.1: os cenários (só "versao": 7) usam os 41 objetos novos da biblioteca (festa,
// hospital, mercado, quintal) e uma casa nova ao fundo de alguns cenários abertos. Confere: listas só com assets que
// existem, cada cenário de exemplo ganha objeto novo, tudo no chão, dentro das paredes, sem encostar nos móveis do
// cômodo nem em outro detalhe, nada no mar da praia, longe do assunto, e o mesmo storyboard dá sempre o mesmo resultado.
// Roda sozinho (node tests/v7/detalhes71.mjs, sai ≠ 0 se falhar) ou por testarDetalhes71V7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { SCENERY } from '../../assets/index.js';
import { Canvas2D } from '../../tools/canvas2d.mjs';
import { NOVOS_71 } from './biblioteca71.mjs';

const ABERTOS = ['campo', 'praia', 'obra', 'cidade', 'parque', 'bairro'];
const COMODOS = ['mercadinho', 'consultorio_dentista', 'hospital', 'garagem', 'lavanderia', 'padaria', 'farmacia'];

export async function testarDetalhes71V7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  const semDoc = typeof globalThis.document === 'undefined';
  if (semDoc) globalThis.document = { createElement: () => new Canvas2D(), getElementById: () => null, querySelectorAll: () => [] };
  try {
    const { temaV7, criarDetalhes } = await import('../../engine/detalhes.js');
    const { criarFundos, INTERNOS } = await import('../../engine/fundos.js');
    const novos = new Set(Object.values(NOVOS_71).flatMap((g) => Object.keys(g)));

    // 1. listas: só assets que existem e com objeto novo em cada cenário de exemplo
    const usados = new Set();
    for (const [f, dentro] of [...COMODOS.map((f) => [f, true]), ...ABERTOS.map((f) => [f, false])]) {
      const t = temaV7(f, dentro);
      exige(t?.itens.every((id) => SCENERY[id]), `${f}: tema com asset que não existe (${t?.itens})`);
      exige(t?.novos?.length >= 1 && t.novos.every((id) => novos.has(id)), `${f}: tema sem objeto novo da V7.1 (${t?.novos})`);
      for (const id of t?.novos || []) usados.add(id);
    }
    exige(usados.size >= 25, `só ${usados.size} objetos novos usados nos cenários de exemplo`);

    // 2. montagem de verdade num cenário montado (sem navegador)
    const montar = (fundo, versao) => {
      const scene = new THREE.Scene(); const fundos = criarFundos(scene, { lotes: false });
      fundos.aplicar({}, { fundo, clima: 'limpo', horario: 'dia', v3: true, v4: true, v5: true, v6: versao >= 6, v7: versao >= 7 });
      const interno = INTERNOS.has(fundo);
      const cam = interno ? { pos: new THREE.Vector3(2.5, 5, 9), look: new THREE.Vector3(0, 0.9, 0.5), fov: 38 } : { pos: new THREE.Vector3(0, 8, 16), look: new THREE.Vector3(0, 1, -2), fov: 38 };
      const grp = new THREE.Group(); scene.add(grp);
      const def = { inicio: 3, fim: 6, ambiente: { fundo } };
      const cena = { def, grp, ents: { guia: { id: 'guia', tipo: 'personagem', pos0: [0, 0, 1], tamanho: [0.9, 1.72, 0.9], def: { id: 'guia', pos: [0, 1] } } } };
      const ctx = { scene, versao, perfil: null, lotes: false, aspecto: 9 / 16, cameraEm: () => cam, fundoDe: (d) => d.ambiente.fundo, ehInterno: (f) => INTERNOS.has(f),
        dimAtual: () => fundos.dimAtual(), pegadasAtuais: () => fundos.pegadasAtuais(), layoutAtual: () => fundos.rotasAtuais() };
      criarDetalhes(cena, ctx, 1)(4.5);
      const det = grp.children.find((g) => g.name === 'detalhes');
      const objs = (det?.children || []).filter((o) => o.name?.startsWith('cenario:'));
      return { objs, dim: fundos.dimAtual(), pegadas: fundos.pegadasAtuais() || [], rotas: fundos.rotasAtuais(), scene };
    };
    const assinatura = (r) => r.objs.map((o) => `${o.name}@${o.position.x.toFixed(3)},${o.position.z.toFixed(3)},${o.rotation.y.toFixed(3)}`).join(' ');
    for (const fundo of ['mercadinho', 'consultorio_dentista', 'garagem', 'campo', 'praia', 'obra']) {
      const r = montar(fundo, 7);
      exige(r.objs.length >= 3, `${fundo}: só ${r.objs.length} objetos de detalhe`);
      exige(r.objs.some((o) => novos.has(o.name.slice(8))), `${fundo}: nenhum objeto novo da V7.1 (${r.objs.map((o) => o.name.slice(8))})`);
      exige(assinatura(r) === assinatura(montar(fundo, 7)), `${fundo}: dois montagens iguais deram resultados diferentes`);
      const caixas = r.objs.map((o) => { o.updateMatrixWorld(true); return { id: o.name.slice(8), b: new THREE.Box3().setFromObject(o), o }; });
      for (const { id, b, o } of caixas) {
        exige(Math.abs(o.position.y) < 1e-6 && b.min.y > -0.05 && b.min.y < 0.1, `${fundo}: ${id} fora do chão (base ${b.min.y.toFixed(2)})`);
        exige(Math.hypot(o.position.x, o.position.z - 1) > 1.5, `${fundo}: ${id} em cima do personagem`);
        if (r.dim && INTERNOS.has(fundo)) {
          const L = (r.dim.L ?? 10) / 2; const P = (r.dim.P ?? 10) / 2;
          exige(b.min.x > -L - 0.02 && b.max.x < L + 0.02 && b.min.z > -P - 0.02 && b.max.z < P + 0.02, `${fundo}: ${id} atravessa a parede`);
          for (const p of r.pegadas) exige(!(b.min.x < p.x1 - 0.05 && b.max.x > p.x0 + 0.05 && b.min.z < p.z1 - 0.05 && b.max.z > p.z0 + 0.05), `${fundo}: ${id} em cima de um móvel do cômodo`);
        }
        if (r.rotas?.tipo === 'praia' && !id.startsWith('casa_')) exige(o.position.z > -10.2, `${fundo}: ${id} dentro do mar (z ${o.position.z.toFixed(1)})`);
      }
      for (let i = 0; i < caixas.length; i++) for (let j = i + 1; j < caixas.length; j++) {
        const a = caixas[i].b; const c = caixas[j].b; const m = 0.02;
        exige(!(a.min.x < c.max.x - m && a.max.x > c.min.x + m && a.min.z < c.max.z - m && a.max.z > c.min.z + m), `${fundo}: ${caixas[i].id} e ${caixas[j].id} um em cima do outro`);
      }
    }
    // 3. V6 não usa nada da V7.1
    const r6 = montar('campo', 6);
    exige(!r6.objs.some((o) => novos.has(o.name.slice(8)) || /^cenario:casa_(tabuas|palafita|em_obra)$|^cenario:predinho$/.test(o.name)), 'V6 ganhou objeto da V7.1 nos detalhes');
  } catch (e) { falhas.push(`erro: ${e.stack || e.message}`); }
  finally { if (semDoc) delete globalThis.document; }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarDetalhes71V7();
  console.log(f.length ? `✗ ${f.join('\n✗ ')}` : '✓ detalhamento da V7.1 ok');
  process.exit(f.length ? 1 : 0);
}
