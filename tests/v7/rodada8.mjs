// Autoteste da rodada 8 da V7: mais objetos e casas na biblioteca, seis cômodos novos por tabela, dez animações de
// "situações", quatro deformações novas (derreter, inflar, amassar, entortar) e objetos da biblioteca nos detalhes.
// Roda sozinho (node tests/v7/rodada8.mjs, sai ≠ 0 se falhar) ou por testarRodada8V7().
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { inspecionar } from '../../engine/inspetor.js';
import { makeScenery, SCENERY, CLIPS, sampleClip } from '../../assets/index.js';
import { SITUACOES_CLIPS } from '../../assets/animations/clips_v7.js';
import { FORMAS_V7, prepararDeformacoesV7 } from '../../engine/deformar.js';
import { FUNDOS_V7_NOMES } from '../../engine/interiores_v7.js';
import { FUNDOS_NOMES, INTERNOS, CHAO_PADRAO } from '../../engine/fundos.js';
import { temaV7 } from '../../engine/detalhes.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NOVOS = ['fruteira', 'microondas', 'cristaleira', 'cadeira_dentista', 'mesa_sinuca', 'fliperama', 'penteadeira', 'caixa_registradora'];
const CASAS = ['casa_sobrado', 'casa_vila', 'kitnet', 'casas_geminadas'];
const COMODOS = ['sala_de_jantar', 'home_office', 'consultorio_dentista', 'sala_de_jogos', 'quarto_casal', 'mercadinho'];
const SITUACOES = ['desentupir', 'tampar_nariz', 'espiar_dentro', 'carregar_balde', 'segurar_vazamento', 'tropecar', 'pular_susto', 'escovar_dentes', 'tacada_sinuca', 'jogar_fliperama'];

const caixa = (o) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };
const posicoes = (o) => { const out = []; o.updateMatrixWorld(true); o.traverse((m) => { if (m.isMesh) out.push(...Array.from(m.geometry.attributes.position.array, (x) => +x.toFixed(5))); }); return out.join(','); };
// pilar simples: caixa 0.4 × 2 × 0.4 com a base no chão
function pilar(w = 0.4, h = 2) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshBasicMaterial());
  m.position.y = h / 2; g.add(m);
  new THREE.Scene().add(g); g.updateMatrixWorld(true);
  return g;
}
// monta, aplica em t=0 e t=1 e mede (base = faixa dos 10% de baixo)
function deformado(d, tam = []) {
  const obj = pilar(...tam);
  const b0 = caixa(obj);
  const atual = prepararDeformacoesV7({ obj, escala: 1, id: 'x' }, { deformar: [{ de: 0, ate: 1, ...d }] });
  if (typeof atual !== 'function') return { erro: 'não devolveu atualizar(t)' };
  atual(0); const p0 = posicoes(obj); const c0 = caixa(obj);
  atual(1); const p1 = posicoes(obj); const b1 = caixa(obj);
  // largura da base: só vértices perto do chão
  let baseX = 0; let topoX = -Infinity; const v = new THREE.Vector3();
  obj.updateMatrixWorld(true);
  obj.traverse((m) => {
    if (!m.isMesh) return; const P = m.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); if (v.y < b1.min.y + 0.1 * (b1.max.y - b1.min.y)) baseX = Math.max(baseX, Math.abs(v.x)); }
  });
  // segundo objeto igual: o mesmo t dá as mesmas posições
  const obj2 = pilar();
  const at2 = prepararDeformacoesV7({ obj: obj2, escala: 1, id: 'x' }, { deformar: [{ de: 0, ate: 1, ...d }] });
  at2(0.5); at2(1); const p1b = posicoes(obj2);
  atual(0.3); atual(1); const p1c = posicoes(obj);
  topoX = b1.max.x;
  return { b0, c0, b1, p0, p1, p1b, p1c, baseX, topoX, h0: b0.max.y - b0.min.y, h1: b1.max.y - b1.min.y, w0: b0.max.x - b0.min.x, w1: b1.max.x - b1.min.x, p00: posicoes(pilar()) };
}

export async function testarRodada8V7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  try {
    // 1. biblioteca: 54 objetos, os novos e as casas registram, montam e ficam no chão
    const jsons = fs.readdirSync(path.join(raiz, 'assets/biblioteca')).filter((a) => a.endsWith('.json'));
    exige(jsons.length >= 54, `biblioteca: ${jsons.length} objetos (esperava ao menos os 54 da rodada 8)`); // V7.1 acrescenta mais
    for (const id of [...NOVOS, ...CASAS]) {
      if (!jsons.includes(`${id}.json`)) { falhas.push(`biblioteca: falta ${id}.json`); continue; }
      const d = JSON.parse(fs.readFileSync(path.join(raiz, 'assets/biblioteca', `${id}.json`), 'utf8'));
      exige(SCENERY[id]?.objetoNovo, `biblioteca: ${id} não virou objetoNovo`);
      if (CASAS.includes(id)) exige(d.categoria === 'casas', `biblioteca: ${id} com categoria "${d.categoria}" (esperava "casas")`);
      try {
        const b = caixa(makeScenery(id));
        exige(b.min.y >= -0.01 && b.min.y <= 0.01, `biblioteca: ${id} fora do chão (min.y ${b.min.y.toFixed(3)})`);
        if (CASAS.includes(id)) exige(b.max.y - b.min.y > 3, `biblioteca: casa ${id} baixa demais (${(b.max.y - b.min.y).toFixed(2)} m)`);
      } catch (e) { falhas.push(`biblioteca: ${id} não monta (${e.message})`); }
    }

    // 2. cômodos da V7
    exige(JSON.stringify(FUNDOS_V7_NOMES.slice(0, 6)) === JSON.stringify(COMODOS), `cômodos V7: ${FUNDOS_V7_NOMES.join(', ')}`); // V7.1 acrescenta outros depois
    for (const f of COMODOS) {
      exige(FUNDOS_NOMES.includes(f), `cômodo ${f} fora de FUNDOS_NOMES`);
      exige(INTERNOS.has(f), `cômodo ${f} fora de INTERNOS`);
      exige(CHAO_PADRAO[f], `cômodo ${f} sem CHAO_PADRAO`);
    }
    // os assets dos móveis: lidos da tabela no código-fonte (primeiro item de cada [ 'asset', [...] ] e de fila('asset', ...))
    const fonte = fs.readFileSync(path.join(raiz, 'engine/interiores_v7.js'), 'utf8');
    const corpo = fonte.slice(fonte.indexOf('const TAB'), fonte.indexOf('export const FUNDOS_V7_NOMES'));
    const citados = new Set([...corpo.matchAll(/\[\s*'([a-z0-9_]+)'\s*,\s*\[/g), ...corpo.matchAll(/fila\(\s*'([a-z0-9_]+)'/g)].map((m) => m[1]));
    exige(citados.size >= 30, `cômodos V7: só ${citados.size} assets lidos da tabela`);
    const faltam = [...citados].filter((id) => !SCENERY[id]);
    exige(!faltam.length, `cômodos V7: móveis que não existem: ${faltam.join(', ')}`);
    // o validador recusa um cômodo V7 em "versao": 6 (e aceita em "versao": 7)
    const tmp = path.join(raiz, 'projects/_teste_r8_tmp');
    try {
      fs.mkdirSync(tmp, { recursive: true });
      fs.writeFileSync(path.join(tmp, 'frases.json'), JSON.stringify([{ n: 1, texto: 'A família janta na sala.', inicio: 0, fim: 4 }]));
      const valida = (versao) => {
        fs.writeFileSync(path.join(tmp, 'storyboard.json'), JSON.stringify({ versao, ambiente: { fundo: 'sala_de_jantar' }, cenas: [{ frases: [1] }] }));
        const r = spawnSync(process.execPath, [path.join(raiz, 'tools/validar.mjs'), 'projects/_teste_r8_tmp', '--json', '--sem-audio'], { cwd: raiz, encoding: 'utf8', maxBuffer: 1 << 24 });
        const linha = (r.stdout || '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
        try { return JSON.parse(linha); } catch { return { erro: (r.stderr || r.stdout || '').slice(0, 300) }; }
      };
      const r6 = valida(6); const r7 = valida(7);
      if (r6.erro || r7.erro) falhas.push(`validar: saída ilegível (${r6.erro || r7.erro})`);
      else {
        exige(r6.erros.some((e) => /sala_de_jantar/.test(e) && /V7/.test(e)), `validar: cômodo V7 em "versao": 6 passou (${r6.erros.join(' | ')})`);
        exige(!r7.erros.some((e) => /sala_de_jantar/.test(e) && /V7/.test(e)), `validar: cômodo V7 em "versao": 7 recusado (${r7.erros.join(' | ')})`);
      }
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

    // 3. animações de situações
    exige(JSON.stringify([...SITUACOES_CLIPS].sort()) === JSON.stringify([...SITUACOES].sort()), `SITUACOES_CLIPS: ${SITUACOES_CLIPS.join(', ')}`);
    for (const n of SITUACOES) {
      const c = CLIPS[n];
      if (!c) { falhas.push(`animação ${n} não existe`); continue; }
      exige(c.grupo === 'situacoes' && c.v7 === true, `animação ${n}: grupo "${c.grupo}", v7 ${c.v7}`);
      const dur = c.duration || 1; let ruim = null;
      for (let i = 0; i <= 24 && !ruim; i++) {
        const pose = sampleClip(n, (i / 24) * dur * 1.3);
        for (const [k, v] of Object.entries(pose)) {
          const nums = k === 'face' ? Object.values(v).flat().filter((x) => x !== undefined) : v;
          if (!Array.isArray(nums) || nums.some((x) => !Number.isFinite(x))) { ruim = `${k} em t=${((i / 24) * dur * 1.3).toFixed(2)}`; break; }
        }
      }
      exige(!ruim, `animação ${n}: valor não finito (${ruim})`);
    }
    for (const n of ['levar_choque', 'afundar', 'cair_de_costas', 'ser_lancado', 'soterrado', 'escorregar', 'tonto']) exige(CLIPS[n]?.grupo === 'reacoes', `animação antiga ${n} sumiu ou mudou de grupo`);

    // 4. deformações novas
    for (const f of ['derreter', 'inflar', 'amassar', 'entortar']) exige(FORMAS_V7.includes(f), `FORMAS_V7 sem ${f}`);
    const casos = {
      derreter: [{ tipo: 'derreter' }, (r) => r.h1 < r.h0 * 0.5 && r.baseX > r.w0 / 2 + 0.02, (r) => `altura ${r.h0.toFixed(2)}→${r.h1.toFixed(2)}, meia base ${r.baseX.toFixed(3)}`],
      inflar: [{ tipo: 'inflar', fator: 1.5 }, (r) => r.w1 > r.w0 * 1.2 && Math.abs(r.b1.min.y) < 0.02, (r) => `largura ${r.w0.toFixed(2)}→${r.w1.toFixed(2)}, base em ${r.b1.min.y.toFixed(3)}`],
      amassar: [{ tipo: 'amassar', forca: 0.6 }, (r) => r.h1 / r.h0 > 0.3 && r.h1 / r.h0 < 0.55, (r) => `altura ×${(r.h1 / r.h0).toFixed(3)}`],
      entortar: [{ tipo: 'entortar', graus: 90, lado: 'x' }, (r) => r.topoX > 0.8 && r.h1 < r.h0 * 0.9, (r) => `topo em x ${r.topoX.toFixed(2)}, altura ${r.h0.toFixed(2)}→${r.h1.toFixed(2)}`],
    };
    for (const [nome, [d, ok, msg]] of Object.entries(casos)) {
      const r = deformado(d);
      if (r.erro) { falhas.push(`${nome}: ${r.erro}`); continue; }
      exige(ok(r), `${nome}: ${msg(r)}`);
      exige(r.c0.min.distanceTo(r.b0.min) < 1e-4 && r.c0.max.distanceTo(r.b0.max) < 1e-4, `${nome}: mudou em t=0`);
      exige(r.p0 !== r.p1, `${nome}: o desenho não mudou em t=1`);
      exige(r.p1 === r.p1b && r.p1 === r.p1c, `${nome}: o mesmo t deu posições diferentes`);
    }

    // inflar num cubo largo também deixa a base no chão
    for (const tam of [[1, 1], [2, 4]]) {
      const r = deformado({ tipo: 'inflar', fator: 1.5 }, tam);
      exige(!r.erro && Math.abs(r.b1.min.y) < 0.01, `inflar ${tam.join('x')}: base em ${r.b1?.min.y.toFixed(3)}`);
    }

    // 5. detalhes: abertos ganham objetos da biblioteca; cômodo novo só com assets que existem
    exige(temaV7('praia', false)?.itens.includes('guarda_sol'), `praia sem guarda_sol (${temaV7('praia', false)?.itens})`);
    exige(temaV7('campo', false)?.itens.includes('regador'), `campo sem regador (${temaV7('campo', false)?.itens})`);
    const qc = temaV7('quarto_casal', true);
    exige(qc?.itens.length >= 4 && qc.itens.every((id) => SCENERY[id]), `quarto_casal: tema curto ou com asset inexistente (${qc?.itens})`);

    // 6. inspetor: titulo_arco fica no alto de propósito ("noAr" no asset) e não é acusado de flutuar; outro objeto no ar é
    {
      const scene = new THREE.Scene(); const ents = {};
      for (const [id, asset, y] of [['titulo', 'titulo_arco', 0], ['caixa', 'caixa_madeira', 4.5]]) {
        const holder = new THREE.Group(); holder.add(makeScenery(asset, {})); holder.position.set(id === 'titulo' ? -3 : 3, y, 0);
        scene.add(holder); ents[id] = { id, tipo: 'objeto', holder, def: { id, asset } };
      }
      const camera = new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 200); camera.position.set(0, 3, 14); camera.lookAt(0, 2, 0);
      scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
      const docAntes = globalThis.document; // o inspetor roda no navegador: aqui só falta a legenda, que não existe
      if (!docAntes) globalThis.document = { getElementById: () => null, querySelectorAll: () => [] };
      let P;
      try { P = inspecionar({ cena: { def: { inicio: 0, camera: { tipo: 'fixa' } }, ents, ctx: { versao: 7 } }, camera, scene, W: 540, H: 960, t: 3 }); } finally { if (!docAntes) delete globalThis.document; }
      exige(!P.some((q) => q.tipo === 'flutua' && /titulo/.test(q.msg)), `inspetor acusou titulo_arco de flutuar (${P.map((q) => q.msg).join(' | ')})`);
      exige(P.some((q) => q.tipo === 'flutua' && /caixa/.test(q.msg)), `inspetor não acusou a caixa no ar (${P.map((q) => q.msg).join(' | ')})`);
    }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarRodada8V7();
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('rodada 8 da V7: tudo certo');
}
