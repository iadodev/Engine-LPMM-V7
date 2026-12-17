// Autoteste: com "montagem" em 1 a última peça também pousou no lugar; e a legenda não pinta o artigo "um/uma" como número.
// Roda sozinho (node tests/v7/montagem_legenda.mjs, sai ≠ 0 se falhar) ou por testarMontagemLegendaV7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { prepararDidaticos } from '../../engine/didaticos.js';
import { NUMERO } from '../../engine/legendas.js';

export function testarMontagemLegendaV7() {
  const falhas = [];
  const obj = new THREE.Group();
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 1)); m.position.y = i * 0.2; obj.add(m); }
  const atualizar = prepararDidaticos({ def: { montagem: [[0, 0], [1, 1]] }, obj });
  atualizar(1);
  obj.children.forEach((m, i) => { if (!m.visible || Math.abs(m.position.y - i * 0.2) > 1e-6) falhas.push(`montagem em 1: a peça ${i + 1} ficou a ${(m.position.y - i * 0.2).toFixed(2)} m do lugar`); });
  for (const w of ['um', 'uma']) if (NUMERO.test(w)) falhas.push(`"${w}" destacado como número`);
  for (const w of ['3', '12%', 'três', 'vinte']) if (!NUMERO.test(w)) falhas.push(`"${w}" não foi destacado`);
  return falhas;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const falhas = testarMontagemLegendaV7();
  console.log(falhas.length ? `✗ ${falhas.join('\n✗ ')}` : '✓ montagem e números da legenda');
  process.exit(falhas.length ? 1 : 0);
}
