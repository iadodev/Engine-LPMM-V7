// Autoteste: acessório "colete_salva_vidas" murcho é fino e, com "inflado": true, engorda na frente do peito.
// Roda sozinho (node tests/v7/colete.mjs, sai ≠ 0 se falhar) ou por testarColeteV7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { makePreset } from '../../assets/index.js';

// só as peças do peito (a cabeça também é filha de "chest" e ficaria na frente)
const frente = (acessorios) => {
  const { root, joints } = makePreset('mundinho', { acessorios });
  root.updateMatrixWorld(true);
  const b = new THREE.Box3();
  for (const m of joints.chest.children) if (m.isMesh) b.expandByObject(m);
  return b.max.z;
};

export function testarColeteV7() {
  const falhas = [];
  const sem = frente([]); const murcho = frente(['colete_salva_vidas']); const cheio = frente([{ tipo: 'colete_salva_vidas', inflado: true }]);
  if (!(murcho > sem)) falhas.push('colete murcho não aparece na frente do peito');
  if (!(cheio > murcho + 0.05)) falhas.push('colete inflado não engorda');
  return falhas;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const falhas = testarColeteV7();
  console.log(falhas.length ? `✗ ${falhas.join('\n✗ ')}` : '✓ colete salva-vidas');
  process.exit(falhas.length ? 1 : 0);
}
