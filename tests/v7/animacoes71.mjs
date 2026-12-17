// Autoteste da V7.1 (animações do mascote): dez animações novas do dia a dia no grupo "situacoes"
// (lavar_louca, trocar_lampada, apertar_cano, assoprar_velas, abrir_presente, cochilar_sofa, procurar_chaves,
// passar_roupa, pendurar_roupa, esfregar_maos_frio). Confere que existem e estão integradas, que amostram sem NaN,
// que mexem de verdade, que os pés não deslizam nem afundam/flutuam (no mascote "mundinho"), que os loops fecham
// sem salto e que os clips de uma vez só assentam no fim. O validador aceita todas num storyboard V7.
// Roda sozinho (node tests/v7/animacoes71.mjs, sai ≠ 0 se falhar) ou por testarAnimacoes71V7().
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { CLIPS, CLIP_NAMES, JOINTS, HELD_ITEMS, sampleClip, playClip, makePreset } from '../../assets/index.js';
import { SITUACOES_CLIPS, SITUACOES_V71_CLIPS } from '../../assets/animations/clips_v7.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NOVAS = ['lavar_louca', 'trocar_lampada', 'apertar_cano', 'assoprar_velas', 'abrir_presente', 'cochilar_sofa', 'procurar_chaves', 'passar_roupa', 'pendurar_roupa', 'esfregar_maos_frio'];
const UMA_VEZ = ['assoprar_velas', 'abrir_presente'];
// item na mão que cada uma pede na descrição (precisa existir como item de mão)
const ITENS = { lavar_louca: 'prato', apertar_cano: 'chave_inglesa', abrir_presente: 'pacote' };
// ossos "principais" (o que se vê de longe): braços, tronco, cabeça e pernas
const PRINCIPAIS = ['armL', 'forearmL', 'handL', 'armR', 'forearmR', 'handR', 'spine', 'chest', 'head', 'legL', 'shinL', 'legR', 'shinR'];

const numeros = (pose) => Object.entries(pose).flatMap(([k, v]) => (k === 'face' ? Object.values(v).flat().filter((x) => x !== undefined) : v));
const diferenca = (a, b, chaves) => Math.max(0, ...chaves.map((k) => { const va = a[k] || [0, 0, 0]; const vb = b[k] || [0, 0, 0]; return Math.max(...va.map((x, i) => Math.abs(x - vb[i]))); }));

export async function testarAnimacoes71V7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  try {
    // 1. integração: lista exportada, grupo, nomes, sem repetir as que já existiam
    exige(JSON.stringify(SITUACOES_V71_CLIPS) === JSON.stringify(NOVAS), `SITUACOES_V71_CLIPS: ${SITUACOES_V71_CLIPS?.join(', ')}`);
    exige(SITUACOES_CLIPS.length === 10 && !SITUACOES_CLIPS.some((n) => NOVAS.includes(n)), 'SITUACOES_CLIPS da rodada 8 mudou');
    exige(CLIP_NAMES.length >= 249, `só ${CLIP_NAMES.length} animações (esperava ≥ 249)`);
    for (const n of SITUACOES_CLIPS) exige(CLIPS[n]?.grupo === 'situacoes', `animação da rodada 8 ${n} sumiu ou mudou de grupo`);
    const P = new THREE.Vector3(); const caixaPe = new THREE.Box3();
    const ch = makePreset('mundinho');
    for (const n of NOVAS) {
      const c = CLIPS[n];
      if (!c) { falhas.push(`animação ${n} não existe`); continue; }
      exige(/^[a-z][a-z0-9_]*$/.test(n), `animação ${n}: nome fora do padrão snake_case sem acento`);
      exige(CLIP_NAMES.includes(n), `animação ${n} fora de CLIP_NAMES (catálogo/validador)`);
      exige(c.grupo === 'situacoes' && c.v7 === true, `animação ${n}: grupo "${c.grupo}", v7 ${c.v7}`);
      exige(typeof c.description === 'string' && c.description.length > 40, `animação ${n}: descrição curta`);
      exige(c.duration >= 0.4 && c.duration <= 4, `animação ${n}: duração ${c.duration}s fora de 0,4–4 s`);
      exige(c.loop === !UMA_VEZ.includes(n), `animação ${n}: loop ${c.loop}`);
      exige(Array.isArray(c.affects) && c.affects.length >= 3, `animação ${n}: "affects" vazio`);
      if (ITENS[n]) exige(HELD_ITEMS.includes(ITENS[n]) && c.description.includes(`"${ITENS[n]}"`), `animação ${n}: item "${ITENS[n]}" não citado ou inexistente`);
      const dur = c.duration;

      // 2. amostra sem NaN em vários tempos (inclusive depois do fim) e só com chaves válidas
      const validas = new Set([...JOINTS, 'hipsPos', 'face']); let ruim = null;
      for (let i = 0; i <= 40 && !ruim; i++) {
        const t = (i / 40) * dur * 1.5;
        const pose = sampleClip(n, t);
        const k = Object.keys(pose).find((x) => !validas.has(x));
        if (k) ruim = `chave "${k}"`;
        else if (numeros(pose).some((x) => !Number.isFinite(x))) ruim = `valor não finito em t=${t.toFixed(2)}`;
      }
      exige(!ruim, `animação ${n}: ${ruim}`);

      // 3. mexe de verdade: amplitude das rotações dos ossos principais ao longo do clip
      const amostras = Array.from({ length: 121 }, (_, i) => sampleClip(n, (i / 120) * dur));
      const faixas = [];
      for (const k of PRINCIPAIS) for (let e = 0; e < 3; e++) {
        const v = amostras.map((p) => p[k]?.[e] ?? 0);
        faixas.push(Math.max(...v) - Math.min(...v));
      }
      const maior = Math.max(...faixas); const mexem = faixas.filter((f) => f >= 5).length;
      exige(maior >= 20 && mexem >= 3, `animação ${n}: mexe pouco (maior variação ${maior.toFixed(1)}°, ${mexem} eixos ≥ 5°)`);
      // sem saltos: entre amostras vizinhas (1/240 do clip) nada pula mais de 15°
      let salto = 0;
      for (let i = 1; i <= 240; i++) salto = Math.max(salto, diferenca(sampleClip(n, ((i - 1) / 240) * dur), sampleClip(n, (i / 240) * dur), PRINCIPAIS));
      exige(salto < 15, `animação ${n}: salto de ${salto.toFixed(1)}° entre quadros vizinhos`);

      // 4. loop fecha (fim = começo) ou, se é de uma vez só, assenta no fim
      if (c.loop) {
        const a = sampleClip(n, 0); const b = sampleClip(n, dur * (1 - 1e-5));
        const d = diferenca(a, b, PRINCIPAIS); const dq = Math.max(...[0, 1, 2].map((i) => Math.abs((a.hipsPos?.[i] ?? 0) - (b.hipsPos?.[i] ?? 0))));
        exige(d < 1 && dq < 0.002, `animação ${n}: loop não fecha (${d.toFixed(2)}°, quadril ${(dq * 100).toFixed(2)} cm)`);
      } else {
        const d = diferenca(sampleClip(n, dur * 0.97), sampleClip(n, dur), PRINCIPAIS);
        const d2 = diferenca(sampleClip(n, dur), sampleClip(n, dur * 1.5), PRINCIPAIS);
        exige(d < 2 && d2 < 1e-6, `animação ${n}: não assenta no fim (${d.toFixed(2)}° nos últimos 3%, ${d2.toFixed(2)}° depois do fim)`);
      }

      // 5. pés cravados no mascote: o tornozelo não anda no chão e o pé não afunda nem flutua; quadril não vai de lado
      const ini = {}; let desliza = 0; let baixo = Infinity; let alto = -Infinity; let lado = 0;
      for (let i = 0; i <= 120; i++) {
        const pose = playClip(ch, n, (i / 120) * dur * (c.loop ? 1 : 1.2), { blink: false });
        ch.root.updateMatrixWorld(true);
        lado = Math.max(lado, Math.abs(pose.hipsPos?.[0] ?? 0));
        let menor = Infinity;
        for (const s of ['L', 'R']) {
          ch.joints['foot' + s].getWorldPosition(P);
          if (!ini[s]) ini[s] = P.clone();
          desliza = Math.max(desliza, Math.hypot(P.x - ini[s].x, P.z - ini[s].z));
          caixaPe.setFromObject(ch.joints['foot' + s]); menor = Math.min(menor, caixaPe.min.y);
        }
        baixo = Math.min(baixo, menor); alto = Math.max(alto, menor);
      }
      exige(desliza < 0.02, `animação ${n}: pé desliza ${(desliza * 100).toFixed(1)} cm no chão`);
      exige(baixo > -0.03 && alto < 0.03, `animação ${n}: pé fora do chão (de ${(baixo * 100).toFixed(1)} a ${(alto * 100).toFixed(1)} cm)`);
      exige(lado < 1e-6, `animação ${n}: quadril vai para o lado (${(lado * 100).toFixed(1)} cm)`);
    }

    // 6. o validador aceita as dez num storyboard V7 do mascote (com item na mão e parâmetro do assento)
    const tmp = path.join(raiz, 'projects/_teste_a71_tmp');
    try {
      fs.mkdirSync(tmp, { recursive: true });
      fs.writeFileSync(path.join(tmp, 'frases.json'), JSON.stringify([{ n: 1, texto: 'O Mundinho faz as tarefas da casa.', inicio: 0, fim: 20 }]));
      const acoes = NOVAS.map((clip, i) => ({ clip, de: i * 2, ate: i * 2 + 2, ...(clip === 'cochilar_sofa' ? { params: { seatHeight: 0.4 } } : {}) }));
      fs.writeFileSync(path.join(tmp, 'storyboard.json'), JSON.stringify({ versao: 7, ambiente: { fundo: 'campo' }, cenas: [{ frases: [1], personagens: [{ id: 'm', preset: 'mundinho', pos: [0, 0], overrides: { held: { R: 'prato' } }, acoes }] }] }));
      const r = spawnSync(process.execPath, [path.join(raiz, 'tools/validar.mjs'), 'projects/_teste_a71_tmp', '--json', '--sem-audio'], { cwd: raiz, encoding: 'utf8', maxBuffer: 1 << 24 });
      const linha = (r.stdout || '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
      let res; try { res = JSON.parse(linha); } catch { res = { erro: (r.stderr || r.stdout || '').slice(0, 300) }; }
      if (res.erro) falhas.push(`validar: saída ilegível (${res.erro})`);
      else {
        const ruins = (res.erros || []).filter((e) => NOVAS.some((n) => e.includes(n)) || /animação|parâmetro|item na mão/.test(e));
        exige(!ruins.length, `validar recusou: ${ruins.join(' | ')}`);
      }
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarAnimacoes71V7();
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('animações da V7.1: tudo certo');
}
