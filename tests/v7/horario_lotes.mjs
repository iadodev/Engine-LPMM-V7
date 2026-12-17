// Autoteste da V7: (1) o exportador do Rust aplica o horário dinâmico por quadro e a cena fixa seguinte volta ao normal
// (a V6 segue com o primeiro horário); (2) a malha fundida continua legível depois de ir para a placa de vídeo (a poda da
// vegetação lê a mesma geometria na segunda cena e derrubava o motor JS).
// Roda sozinho (node tests/v7/horario_lotes.mjs, sai ≠ 0 se falhar) ou por testarHorarioLotesV7().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { fundirEstatico } from '../../engine/lotes.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function testarHorarioLotesV7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-horario-'));
  try {
    for (const versao of [6, 7]) {
      const cena = (inicio, horario) => ({ inicio, fim: inicio + 2, ambiente: { horario }, objetos: [{ id: 'cx', asset: 'caixa_madeira', pos: [0, 0] }], camera: { plano: 'geral', alvo: 'cx' } });
      fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify({ versao, fps: 4, duracao: 4, formato: '9:16', diretor: false, detalhe: 0, ambiente: { fundo: 'campo' }, cenas: [cena(0, [['inicio', 'dia'], ['+1', 'noite']]), cena(2, 'dia')] }));
      const saida = path.join(dir, 'p.json');
      const r = spawnSync(process.execPath, [path.join(raiz, 'tools/exportar-cena.mjs'), dir, '--trilhas', '--saida', saida], { cwd: raiz, encoding: 'utf8' });
      if (r.status !== 0) { falhas.push(`V${versao}: exportar-cena saiu ${r.status}: ${(r.stderr || '').slice(-300)}`); continue; }
      const [a, b] = JSON.parse(fs.readFileSync(saida, 'utf8')).trilhas;
      const sol = (tr, q) => tr.luzes[q].find((l) => l.tipo === 'DirectionalLight').intensidade;
      const fim = a.luzes.length - 1;
      if (versao === 6) {
        exige(!a.ambienteDinamico && sol(a, 0) === sol(a, fim), 'V6: a saída mudou com horário em lista');
        continue;
      }
      const q = a.ambienteDinamico?.quadros;
      exige(q?.length === a.luzes.length, 'V7: sem ambiente por quadro');
      exige(q?.[0][0] === 0.32 && q?.[0][1] === 0.88 && q?.[fim][0] === 0.07 && q?.[fim][1] === 0.72, `V7: ambiente não foi do dia para a noite (${q?.[0]} → ${q?.[fim]})`);
      exige(sol(a, fim) < sol(a, 0), 'V7: o sol não escureceu');
      exige(!b.ambienteDinamico && sol(b, 0) === sol(a, 0) && b.base.ambiente.exposicao === 0.88, 'V7: a cena fixa herdou a noite da anterior');
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  const raizObj = new THREE.Group();
  for (const x of [0, 2]) { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.position.x = x; raizObj.add(m); }
  fundirEstatico(raizObj);
  const lote = raizObj.children.find((o) => o.userData.lote);
  for (const at of [...Object.values(lote.geometry.attributes), lote.geometry.index]) at.onUploadCallback(); // o que o WebGL faz ao enviar
  raizObj.updateMatrixWorld(true);
  const raio = new THREE.Raycaster(new THREE.Vector3(2, 0, 5), new THREE.Vector3(0, 0, -1));
  try { exige(raio.intersectObject(lote).length > 0, 'raio não acha a malha fundida depois do envio'); } catch (e) { falhas.push(`malha fundida ilegível depois do envio: ${e.message}`); }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = testarHorarioLotesV7();
  console.log(f.length ? `Falhou:\n- ${f.join('\n- ')}` : 'Horário dinâmico e lotes V7: tudo certo');
  process.exit(f.length ? 1 : 0);
}
