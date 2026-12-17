// Autoteste da V7: carro da família (carro_<tipo>_<cor>) mostra vidro na frente, atrás e dos lados.
// O para-brisa já ficou escondido dentro da cabine: um raio em cada direção tem que bater primeiro no vidro.
// Roda sozinho (node tests/v7/carro_vidros.mjs, sai ≠ 0 se falhar) ou por testarCarroVidrosV7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { makeScenery } from '../../assets/scenery/index.js';

const VIDRO = 0xa7d3f2;

export function testarCarroVidrosV7() {
  const falhas = [];
  // altura e centro (z) do vidro de cada cabine
  for (const [tipo, y, z] of [['compacto', 1.28, -0.1], ['sedan', 1.2, -0.1], ['suv', 1.5, -0.3], ['picape', 1.65, 0.9], ['perua', 1.25, -0.45], ['minivan', 1.55, -0.3], ['jipe', 1.55, -0.5]]) {
    const obj = makeScenery(`carro_${tipo}_vermelho`);
    obj.updateMatrixWorld(true);
    for (const [lado, dir] of [['da frente', [0, 0, 1]], ['de trás', [0, 0, -1]], ['do lado', [1, 0, 0]]]) {
      const d = new THREE.Vector3(...dir);
      const raio = new THREE.Raycaster(new THREE.Vector3(0.1 * (1 - dir[0]), y, z).addScaledVector(d, 10), d.clone().negate());
      const cor = raio.intersectObject(obj, true)[0]?.object.material.color.getHex();
      if (cor !== VIDRO) falhas.push(`carro_${tipo}: sem vidro ${lado}`);
    }
  }
  return falhas;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const falhas = testarCarroVidrosV7();
  console.log(falhas.length ? `✗ ${falhas.join('\n✗ ')}` : '✓ vidros dos carros da família');
  process.exit(falhas.length ? 1 : 0);
}
