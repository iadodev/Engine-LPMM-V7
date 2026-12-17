// Autoteste da V7.1 (cômodos novos): seis cômodos por tabela em engine/interiores_v7.js, só com "versao": 7.
// Monta cada cômodo de verdade (criarFundos, canvas sem navegador) e confere: existem e montam, o validador recusa
// "versao" < 7, tudo dentro das paredes e abaixo do teto, nada flutuando (inspetor + raio curto até o apoio), nada
// atravessando outro móvel, frente do meio livre para o narrador e a ação, e um mínimo de objetos.
// Rodada 9: confere também as peças que identificam cada cômodo (kits fundidos dos extras, ctx.pecas): existem, na
// quantidade mínima, dentro das paredes, no chão/na parede/no teto, fora do meio livre; e o custo em desenhos.
// Roda sozinho (node tests/v7/comodos71.mjs, sai ≠ 0 se falhar; --medir imprime desenhos e triângulos) ou por
// testarComodos71V7().
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { Canvas2D } from '../../tools/canvas2d.mjs';
import { inspecionar } from '../../engine/inspetor.js';
import { SCENERY } from '../../assets/index.js';
import { FUNDOS_V7_NOMES, COMODOS_V71, DIM_V7, registrarInterioresV7 } from '../../engine/interiores_v7.js';
import { FUNDOS_NOMES, FUNDOS_V5_NOMES, INTERNOS, CHAO_PADRAO, criarFundos } from '../../engine/fundos.js';
import { temaV7 } from '../../engine/detalhes.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NOVOS = ['cozinha_restaurante', 'loja_eletronicos', 'sala_de_reuniao', 'vestiario', 'sala_de_servidores', 'atelie_costura'];
const ANTIGOS = ['sala_de_jantar', 'home_office', 'consultorio_dentista', 'sala_de_jogos', 'quarto_casal', 'mercadinho'];
const MIN_MOVEIS = 25; // objetos por cômodo (sem contar paredes, piso e extras)
const MIN_ASSETS = 12; // assets diferentes por cômodo
const TOL = 0.02;
const MAX_DESENHOS = 220; // por cômodo, com os lotes ligados (o nível "alto" aguenta 400 por quadro)
// peças que identificam cada cômodo: nome → quantidade mínima (kits dos extras) e assets que precisam estar na tabela
const ASSINATURA = {
  cozinha_restaurante: { pecas: { coifa: 1, prateleira_potes: 1, caldeirao: 1, rack_paes: 1, carrinho_legumes: 1, passa_pratos: 1, panelas_penduradas: 1 }, assets: { fogao: 2, forno: 2, pia: 1, geladeira: 2 } },
  loja_eletronicos: { pecas: { paredao_tvs: 1, estante_produtos: 2, ilha_exposicao: 2, pedestal: 1, tvs_na_caixa: 1 }, assets: { tv: 4, notebook: 2, celular: 2 } },
  sala_de_reuniao: { pecas: { painel_ripas: 1, telao: 1, quadro_branco: 1, flip_chart: 1, pendente_linear: 1 }, assets: { mesa: 1, cadeira_escritorio: 8, tv: 1, planta_vaso: 2 } },
  vestiario: { pecas: { armarios: 2, banco: 4, boxes_chuveiro: 1, placa_piso_molhado: 1 }, assets: { chuveiro: 3, pia_banheiro: 2, espelho: 1 } },
  sala_de_servidores: { pecas: { rack: 10, ar_precisao: 2, carrinho_terminal: 1, piso_levantado: 1 }, assets: { servidor: 2, bateria_grande: 2, ar_condicionado: 2 } },
  atelie_costura: { pecas: { maquina_costura: 2, overloque: 1, manequim: 3, estante_tecidos: 2, porta_linhas: 1, painel_moldes: 1, mesa_corte: 1, arara: 1, tabua_passar: 1, pendente: 1 }, assets: {} },
};

// tabela de cada cômodo (lida pelo próprio registrador, com um comodo() de mentira que só guarda as opções)
function tabelas() {
  const C = {}; const t = {};
  registrarInterioresV7(C, { comodo: (g, ctx, op) => { t[ctx.nome] = op; }, caixa: () => null, naParede: () => null });
  for (const n of NOVOS) C[n]?.(null, { nome: n });
  return t;
}
const caixaDe = (o) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };
const RC = new THREE.Raycaster();
const tocaParede = (b, L, P) => Math.min(Math.abs(b.min.x + L / 2), Math.abs(b.max.x - L / 2), Math.abs(b.min.z + P / 2), Math.abs(b.max.z - P / 2)) < 0.08;

export function medirComodo(g) {
  let malhas = 0; let tri = 0;
  g.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    const geo = m.geometry; const n = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    malhas += Array.isArray(m.material) ? m.material.length : 1; tri += n * (m.isInstancedMesh ? m.count : 1);
  });
  return { malhas, tri: Math.round(tri) };
}

export async function testarComodos71V7({ medir = false } = {}) {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  const medidas = {};
  const semDoc = typeof globalThis.document === 'undefined';
  if (semDoc) globalThis.document = { createElement: () => new Canvas2D(), getElementById: () => null, querySelectorAll: () => [] };
  try {
    // 1. nomes, registro e tema do detalhamento
    exige(JSON.stringify(COMODOS_V71) === JSON.stringify(NOVOS), `COMODOS_V71: ${COMODOS_V71}`);
    exige(JSON.stringify(FUNDOS_V7_NOMES) === JSON.stringify([...ANTIGOS, ...NOVOS]), `FUNDOS_V7_NOMES: ${FUNDOS_V7_NOMES}`);
    exige(new Set(FUNDOS_NOMES).size === FUNDOS_NOMES.length, 'FUNDOS_NOMES com nome repetido');
    for (const f of NOVOS) {
      exige(/^[a-z0-9_]+$/.test(f), `nome ${f} não é snake_case sem acento`);
      exige(FUNDOS_NOMES.includes(f) && INTERNOS.has(f) && CHAO_PADRAO[f] && DIM_V7[f], `${f}: fora de FUNDOS_NOMES/INTERNOS/CHAO_PADRAO/DIM_V7`);
      exige(!FUNDOS_V5_NOMES.includes(f), `${f}: também é nome da V5`);
      const tema = temaV7(f, true);
      exige(tema?.itens.length >= 4 && tema.itens.every((id) => SCENERY[id]), `${f}: tema do detalhamento curto ou com asset inexistente (${tema?.itens})`);
    }

    // 2. tabela: assets existem, quantidade mínima
    const tab = tabelas();
    for (const f of NOVOS) {
      const op = tab[f];
      if (!op) { falhas.push(`${f}: não registrado`); continue; }
      const faltam = op.moveis.filter((m) => !SCENERY[m[0]]).map((m) => m[0]);
      exige(!faltam.length, `${f}: assets que não existem: ${faltam.join(', ')}`);
      exige(op.moveis.length >= MIN_MOVEIS, `${f}: só ${op.moveis.length} objetos (mínimo ${MIN_MOVEIS})`);
      const dif = new Set(op.moveis.map((m) => m[0])).size;
      exige(dif >= MIN_ASSETS, `${f}: só ${dif} assets diferentes (mínimo ${MIN_ASSETS})`);
      for (const [a, n] of Object.entries(ASSINATURA[f].assets)) { const tem = op.moveis.filter((m) => m[0] === a).length; exige(tem >= n, `${f}: ${tem}× ${a} na tabela (mínimo ${n})`); }
    }

    // 3. monta de verdade e confere a geometria
    const scene = new THREE.Scene();
    const fundos = criarFundos(scene, { lotes: false });
    for (const f of NOVOS) {
      const op = tab[f]; if (!op) continue;
      const { L, P, H, moveis } = op;
      let g;
      try {
        const r = fundos.aplicar({}, { fundo: f, clima: 'limpo', horario: 'dia', v4: true, v5: true, v6: true, v7: true });
        exige(r.fundo === f && r.interno, `${f}: aplicar devolveu ${r.fundo} (interno ${r.interno})`);
        g = scene.children.find((x) => x.name.startsWith(`fundo:${f}`) && x.visible);
      } catch (e) { falhas.push(`${f}: não monta (${e.message})`); continue; }
      if (!g) { falhas.push(`${f}: grupo do cenário não encontrado`); continue; }
      g.updateMatrixWorld(true);
      // móveis = filhos depois do piso e das 4 paredes, na ordem da tabela
      const objs = g.children.slice(5, 5 + moveis.length);
      const posOk = objs.length === moveis.length && objs.every((o, i) => { const p = moveis[i][1]; const p3 = p.length === 2 ? [p[0], 0, p[1]] : p; return o.position.distanceTo(new THREE.Vector3(...p3)) < 1e-6; });
      if (!posOk) { falhas.push(`${f}: móveis montados não batem com a tabela (${objs.length}/${moveis.length})`); continue; }
      const bxs = objs.map(caixaDe);
      const nome = (i) => `${f}: ${moveis[i][0]}#${i}`;
      bxs.forEach((b, i) => {
        const presa = moveis[i][4];
        if (b.min.x < -L / 2 - TOL || b.max.x > L / 2 + TOL || b.min.z < -P / 2 - TOL || b.max.z > P / 2 + TOL) falhas.push(`${nome(i)} atravessa a parede (x ${b.min.x.toFixed(2)}…${b.max.x.toFixed(2)}, z ${b.min.z.toFixed(2)}…${b.max.z.toFixed(2)})`);
        if (b.max.y > H + TOL) falhas.push(`${nome(i)} passa do teto (${b.max.y.toFixed(2)} > ${H})`);
        if (b.min.y < -0.1) falhas.push(`${nome(i)} enfiado ${(-b.min.y).toFixed(2)} m no chão`);
        // apoio: em cima de algo (raio curto para baixo), preso na parede encostado nela, ou pendurado no teto
        if (presa === 'teto') exige(b.max.y > H - 0.08, `${nome(i)} preso no teto mas não chega nele (topo ${b.max.y.toFixed(2)})`);
        else if (b.min.y > 0.03) {
          const c = b.getCenter(new THREE.Vector3());
          RC.set(new THREE.Vector3(c.x, b.min.y + 0.02, c.z), new THREE.Vector3(0, -1, 0)); RC.far = 0.08;
          const outros = g.children.filter((x) => x !== objs[i]);
          const apoio = RC.intersectObjects(outros, true).length > 0;
          if (!apoio && !(presa && tocaParede(b, L, P))) falhas.push(`${nome(i)} flutua (base em ${b.min.y.toFixed(2)} m sem apoio)`);
        }
        // um móvel não entra no outro (o que está em cima de outro fica de fora: base bem mais alta)
        for (let j = i + 1; j < bxs.length; j++) {
          const c = bxs[j]; if (Math.abs(b.min.y - c.min.y) > 0.3) continue;
          const I = b.clone().intersect(c); if (I.isEmpty()) continue; const s = I.getSize(new THREE.Vector3());
          if (s.x > 0.03 && s.y > 0.03 && s.z > 0.03) falhas.push(`${nome(i)} entra em ${moveis[j][0]}#${j} (${s.x.toFixed(2)}×${s.y.toFixed(2)}×${s.z.toFixed(2)} m)`);
        }
        // frente do meio livre (narrador e ação); tapete pode
        if (b.max.y - b.min.y > 0.05 && b.min.y < 0.05 && b.max.x > -1.3 && b.min.x < 1.3 && b.max.z > 0.4 && b.min.z < P / 2 - 1.0) falhas.push(`${nome(i)} ocupa a área livre da frente`);
      });
      // peças dos extras que ocupam chão (ex.: racks instanciados) registram a pegada e não entram nos móveis
      const peg = g.userData.ctx.pegadas || []; const extrasPeg = peg.slice(moveis.filter((m) => m[4] !== 'teto').length);
      for (const e of extrasPeg) {
        bxs.forEach((b, i) => {
          if (b.min.y > 0.05 || b.max.y - b.min.y < 0.05) return;
          const ix = Math.min(b.max.x, e.x1) - Math.max(b.min.x, e.x0); const iz = Math.min(b.max.z, e.z1) - Math.max(b.min.z, e.z0);
          if (ix > 0.03 && iz > 0.03) falhas.push(`${nome(i)} entra numa peça dos extras (x ${e.x0.toFixed(2)}…${e.x1.toFixed(2)}, z ${e.z0.toFixed(2)}…${e.z1.toFixed(2)})`);
        });
      }
      // peças que identificam o cômodo (kits dos extras): existem, no lugar certo e fora do meio livre
      const pecas = g.userData.ctx.pecas || [];
      for (const [nomeP, n] of Object.entries(ASSINATURA[f].pecas)) { const tem = pecas.filter((p) => p.nome === nomeP).length; exige(tem >= n, `${f}: ${tem}× ${nomeP} (mínimo ${n})`); }
      for (const { nome: nomeP, onde, caixa: b } of pecas) {
        const q = `${f}: peça ${nomeP}`;
        if (b.isEmpty() || b.max.y - b.min.y < 0.01) { falhas.push(`${q} vazia`); continue; }
        if (b.min.x < -L / 2 - TOL || b.max.x > L / 2 + TOL || b.min.z < -P / 2 - TOL || b.max.z > P / 2 + TOL || b.max.y > H + TOL) falhas.push(`${q} sai do cômodo (x ${b.min.x.toFixed(2)}…${b.max.x.toFixed(2)}, z ${b.min.z.toFixed(2)}…${b.max.z.toFixed(2)}, topo ${b.max.y.toFixed(2)})`);
        if (onde === 'chao') exige(Math.abs(b.min.y) < 0.03, `${q} não apoia no chão (base em ${b.min.y.toFixed(2)} m)`);
        if (onde === 'parede') exige(tocaParede(b, L, P), `${q} não encosta na parede`);
        if (onde === 'teto') exige(b.max.y > H - 0.08, `${q} não chega no teto (topo ${b.max.y.toFixed(2)})`);
        if (onde === 'chao' && b.max.y > 0.05 && b.max.x > -1.3 && b.min.x < 1.3 && b.max.z > 0.4 && b.min.z < P / 2 - 1.0) falhas.push(`${q} ocupa a área livre da frente`);
      }
      // tudo o que os kits montaram fica dentro das paredes e abaixo do teto
      g.traverse((m) => { if (!m.isMesh || !m.name.startsWith('kit:')) return; const b = caixaDe(m);
        if (b.min.x < -L / 2 - TOL || b.max.x > L / 2 + TOL || b.min.z < -P / 2 - TOL || b.max.z > P / 2 + TOL || b.max.y > H + TOL || b.min.y < -0.03) falhas.push(`${f}: ${m.name} sai do cômodo`); });
      // inspetor da engine (o mesmo do render --conferir): nada flutuando nem enfiado no chão
      const ents = {};
      objs.forEach((o, i) => { const id = `${moveis[i][0]}_${i}`; ents[id] = { id, tipo: 'objeto', holder: o, def: { id, asset: moveis[i][0] } }; });
      const camera = new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 200); camera.position.set(0, 2.2, P / 2 - 0.5); camera.lookAt(0, 1, -P / 4);
      scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
      const prob = inspecionar({ cena: { def: { inicio: 0, camera: { tipo: 'fixa' } }, ents, ctx: { versao: 7 } }, camera, scene, W: 540, H: 960, t: 3 });
      for (const q of prob) if (q.tipo === 'flutua' || q.tipo === 'atravessa') falhas.push(`${f}: inspetor: ${q.msg}`);
      medidas[f] = { L, P, H, objetos: moveis.length, assets: new Set(moveis.map((m) => m[0])).size, ...medirComodo(g) };
    }
    // custo com os lotes ligados (como o player monta): desenhos e triângulos do cômodo
    if (medir) {
      const s2 = new THREE.Scene(); const f2 = criarFundos(s2, { lotes: true });
      for (const f of [...ANTIGOS, ...NOVOS]) {
        f2.aplicar({}, { fundo: f, clima: 'limpo', horario: 'dia', v4: true, v5: true, v6: true, v7: true });
        const g = s2.children.find((x) => x.name.startsWith(`fundo:${f}`) && x.visible);
        (medidas[f] ||= {}).lotes = medirComodo(g);
      }
    }
    // custo: cada cômodo novo cabe no orçamento de desenhos com os lotes ligados
    {
      const s3 = new THREE.Scene(); const f3 = criarFundos(s3, { lotes: true });
      for (const f of NOVOS) {
        f3.aplicar({}, { fundo: f, clima: 'limpo', horario: 'dia', v4: true, v5: true, v6: true, v7: true });
        const g = s3.children.find((x) => x.name.startsWith(`fundo:${f}`) && x.visible);
        const { malhas } = medirComodo(g); exige(malhas <= MAX_DESENHOS, `${f}: ${malhas} desenhos com lotes (máximo ${MAX_DESENHOS})`);
      }
    }

    // 4. validador: cômodo V7.1 em "versao": 6 é recusado; em "versao": 7 passa
    const tmp = path.join(raiz, 'projects/_teste_c71_tmp');
    try {
      fs.mkdirSync(tmp, { recursive: true });
      fs.writeFileSync(path.join(tmp, 'frases.json'), JSON.stringify(NOVOS.map((_, i) => ({ n: i + 1, texto: 'Olha só este lugar.', inicio: i * 3, fim: i * 3 + 2.8 }))));
      const valida = (versao) => {
        fs.writeFileSync(path.join(tmp, 'storyboard.json'), JSON.stringify({ versao, cenas: NOVOS.map((f, i) => ({ frases: [i + 1], ambiente: { fundo: f } })) }));
        const r = spawnSync(process.execPath, [path.join(raiz, 'tools/validar.mjs'), 'projects/_teste_c71_tmp', '--json', '--sem-audio'], { cwd: raiz, encoding: 'utf8', maxBuffer: 1 << 24 });
        const linha = (r.stdout || '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
        try { return JSON.parse(linha); } catch { return { erro: (r.stderr || r.stdout || '').slice(0, 300) }; }
      };
      for (const v of [5, 6, 7]) {
        const r = valida(v);
        if (r.erro) { falhas.push(`validar (versao ${v}): saída ilegível (${r.erro})`); continue; }
        for (const f of NOVOS) {
          const recusa = r.erros.some((e) => e.includes(`"${f}"`) && /V7/.test(e));
          if (v < 7) exige(recusa, `validar: "${f}" em "versao": ${v} passou`);
          else exige(!recusa && !r.erros.some((e) => e.includes(`"${f}"`)), `validar: "${f}" em "versao": 7 recusado (${r.erros.join(' | ')})`);
        }
      }
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally { if (semDoc) delete globalThis.document; }
  if (medir) return { falhas, medidas };
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const medir = process.argv.includes('--medir');
  const r = await testarComodos71V7({ medir });
  const f = medir ? r.falhas : r;
  if (medir) for (const [k, m] of Object.entries(r.medidas)) console.log(`${k.padEnd(22)} ${m.objetos ?? '-'} objetos, ${m.assets ?? '-'} assets · sem lotes ${m.malhas ?? '-'} desenhos / ${m.tri ?? '-'} tri · com lotes ${m.lotes.malhas} desenhos / ${m.lotes.tri} tri`);
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('cômodos da V7.1: tudo certo');
}
