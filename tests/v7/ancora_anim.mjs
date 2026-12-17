// Autoteste da V7: o que fica preso num objeto (etiqueta, balão, fluxo, câmera) acompanha o "anim.pos" dele, e o rótulo
// não é cortado pela lateral da tela. Na V6 o ponto continua parado, como sempre foi.
// Roda sozinho (node tests/v7/ancora_anim.mjs, sai ≠ 0 se falhar) ou por testarAncoraAnimV7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { construirCena, atualizarCena, resolverPonto, centro } from '../../engine/cena.js';
import { naTela } from '../../engine/util.js';

export function testarAncoraAnimV7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  for (const versao of [6, 7]) {
    const def = { inicio: 0, fim: 4, objetos: [{ id: 'cx', asset: 'caixa_madeira', pos: [0, 0, 0], anim: { pos: [[0, [0, 0, 0]], [2, [6, 1, -4]]] } }] };
    const cena = construirCena(def, { scene: new THREE.Scene(), versao, lotes: false, cameraEm: () => ({ pos: new THREE.Vector3(0, 3, 12), look: new THREE.Vector3(0, 1, 0), fov: 38 }) });
    for (const t of [0, 0.7, 2, 3]) {
      atualizarCena(cena, t, []);
      const real = cena.ents.cx.holder.position;
      const ponto = resolverPonto(cena, { ancora: 'cx' }, t, new THREE.Vector3());
      if (versao === 7) exige(ponto.distanceTo(real) < 1e-6, `âncora longe do objeto em t=${t}`);
      else exige(ponto.length() < 1e-6, 'a V6 mudou de comportamento');
    }
    if (versao === 7) exige(Math.abs(centro(cena, 'cx', 3).x - 6) < 1e-6, 'câmera não acha o objeto animado');
  }
  // tela de 1000 px, rótulo de 300: inteiro com o objeto dentro; sai junto, sem pulo, com o objeto fora
  exige(naTela(500, 300, 500, 1000) === 500, 'mexeu em rótulo que já cabia');
  exige(naTela(990, 300, 990, 1000) === 830 && naTela(10, 300, 10, 1000) === 170, 'rótulo cortado na lateral');
  exige(naTela(-400, 300, -400, 1000) === -230 && Math.abs(naTela(1001, 300, 1001, 1000) - naTela(999, 300, 999, 1000)) < 3, 'rótulo pula quando o objeto sai');
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = testarAncoraAnimV7();
  console.log(f.length ? `Falhou:\n- ${f.join('\n- ')}` : 'Âncora com anim V7: tudo certo');
  process.exit(f.length ? 1 : 0);
}
