// Autoteste da V7: continuidade. O aviso acha objeto que some ou muda de lugar no corte (e cala nos casos certos),
// personagem obedece "aparece"/"some" só na V7, "icado" desce no cabo e pousa, o ícone herda o estilo do <g> e o traço tem ponta redonda de verdade.
// Roda sozinho (node tests/v7/continuidade.mjs, sai ≠ 0 se falhar) ou por testarContinuidadeV7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { saltosDeContinuidade, avisoDeContinuidade } from '../../engine/continuidade.js';
import { construirCena, atualizarCena } from '../../engine/cena.js';
import { entradaSaida } from '../../engine/didaticos.js';
import { criarCamada2D } from '../../tools/camada2d.mjs';
import { Canvas2D } from '../../tools/canvas2d.mjs';
import { clamp, lerp, smooth, popBack, CURVAS, chaves, hash } from '../../engine/util.js';

export function testarContinuidadeV7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  const base = ['a', 'b', 'c'].map((id) => ({ id, asset: 'caixa_madeira', pos: [0, 0] }));
  const par = (o1, o2, extra = {}, extraA = {}) => saltosDeContinuidade([{ inicio: 0, fim: 2, objetos: [...base, ...o1], ...extraA }, { inicio: 2, fim: 4, objetos: [...base, ...o2], ...extra }]);
  const muro = { id: 'muro1', asset: 'muro', pos: [0, 0, 0] };
  exige(par([muro], [])[0]?.some[0] === 'muro', 'não avisou objeto que some no corte');
  exige(!par([{ ...muro, some: 1.5 }], []).length, 'avisou objeto que já tinha saído com "some"');
  exige(!par([muro], [], { transicao: 'corte' }).length, 'avisou num corte seco');
  exige(!par([muro], [], { ambiente: { fundo: 'praia' } }).length, 'avisou em troca de cenário');
  exige(par([{ ...muro, anim: { pos: [[0, [0, 0, 0]], [2, [5, 0, 0]]] } }], [muro])[0]?.salta[0] === 'muro', 'não avisou objeto que muda de lugar');
  exige(!par([{ ...muro, anim: { pos: [[0, [0, 0, 0]], [2, [5, 0, 0]]] } }], [muro], {}, { efeitos: [{ tipo: 'rebobinar', de: 1, ate: 2 }] }).length, 'avisou depois de rebobinar');
  exige(avisoDeContinuidade([{ inicio: 0, fim: 2, objetos: base }, { inicio: 2, fim: 4, objetos: base }]) === null, 'avisou cena igual');

  for (const versao of [6, 7]) {
    const def = { inicio: 0, fim: 4, objetos: [{ id: 'viga', asset: 'caixa_madeira', pos: [0, 0, 0], aparece: 1, entrada: 'icado' }], personagens: [{ id: 'p', preset: 'mundinho', pos: [0, 0, 0], aparece: 2, some: 3 }] };
    const cena = construirCena(def, { scene: new THREE.Scene(), versao, lotes: false, cameraEm: () => ({ pos: new THREE.Vector3(0, 3, 12), look: new THREE.Vector3(0, 1, 0), fov: 38 }) });
    const ve = (t) => { atualizarCena(cena, t, []); return cena.ents.p.holder.visible; };
    if (versao === 7) exige(!ve(1) && ve(2.6) && !ve(3.5), 'personagem ignora "aparece"/"some" na V7');
    else exige(ve(1) && ve(2.6) && ve(3.5), 'a V6 mudou de comportamento');
  }
  const alto = entradaSaida({ aparece: 1, entrada: 'icado' }, 1.1, 1); const pousou = entradaSaida({ aparece: 1, entrada: 'icado' }, 2, 1);
  exige(alto.vis && alto.dy > 5 && pousou.dy === 0, '"icado" não desce até pousar');

  const W = 270; const H = 480; const P = '<path d="M20 54 L42 76 L82 26"';
  const icones = { grupo: () => `<g fill="none" stroke-linecap="round" stroke="#f00" stroke-width="20">${P}/></g>`, direto: () => `${P} fill="none" stroke-linecap="round" stroke="#f00" stroke-width="20"/>` };
  const c2 = criarCamada2D({ W, H, sb: { cenas: [], duracao: 4, formato: { largura: W, altura: H, fps: 30 } }, palavras: [], icones, util: { clamp, lerp, smooth, popBack, CURVAS, chaves, hash }, projetar: () => [0, 0], ponto3d: () => null });
  const textura = (icone) => c2.quadroEm({ def: { inicio: 0, fim: 4, elementos: [{ tipo: 'icone', icone, pos: [0.5, 0.5], de: 0, ate: 4 }] }, ents: {} }, 2, { tv: 2 }).elementos.find((e) => e.papel === 'icone')?.textura;
  exige(textura('grupo') && textura('grupo') === textura('direto'), 'ícone não herda fill/stroke do <g> na camada 2D');
  // ponta redonda do traço: sobra meia largura para fora nos dois lados, sem mordida
  const tela = new Canvas2D(); tela.width = 60; tela.height = 20;
  const ctx = tela.getContext('2d');
  ctx.strokeStyle = '#000'; ctx.lineWidth = 10; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(15, 10); ctx.lineTo(45, 10); ctx.stroke();
  const alfa = (x, y) => tela.pixels[(y * 60 + x) * 4 + 3];
  exige(alfa(12, 10) > 200 && alfa(47, 10) > 200 && alfa(16, 10) > 200 && alfa(8, 10) === 0 && alfa(10, 5) === 0, 'ponta redonda do traço sai errada');
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = testarContinuidadeV7();
  console.log(f.length ? `Falhou:\n- ${f.join('\n- ')}` : 'Continuidade V7: tudo certo');
  process.exit(f.length ? 1 : 0);
}
