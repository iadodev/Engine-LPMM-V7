// Autoteste do inspetor de cenário vazio (V7.1): engine/inspetor.js medirFundoV7/avisoFundoV7 acusam, só em
// "versao": 7, a cena cujo fundo (parte de cima do quadro, fora do sujeito) está pobre de objetos de cenário.
//   1. cena sintética: parede lisa atrás do personagem → acusa; o mesmo com móveis → não acusa; "versao": 6 → nada;
//      sem "fim" na cena (testes antigos chamam assim) → nada; a medida não mexe na cena.
//   2. cenas de verdade pelo exportador (tools/exportar-cena.mjs --tempos no meio de cada cena, sem navegador, que
//      grava <saída>.fundo-v7.json): o caso vazio (praia virada para o mar e parede de cômodo de perto, detalhe 0.8)
//      é acusado; as demos V7 detalhadas não são; a mesma praia em "versao": 6 não gera medida; custo em ms por cena.
// Roda sozinho (node tests/v7/cenario_vazio.mjs, sai ≠ 0 se falhar) ou por testarCenarioVazioV7().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { inspecionar, medirFundoV7, avisoFundoV7, quemNaFrente, FUNDO_LIMITES } from '../../engine/inspetor.js';
import { prepararStoryboard } from '../../engine/padroes.js';
import { arquivosCitados } from '../../engine/geradores.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// demos que têm de passar (perfil do vídeo final): cômodos detalhados e campo aberto. Fora da lista (o inspetor
// acusa, e com razão): demo-v7-deformar cena 4 (cômodo visto de fora, 38% do quadro só cor de fundo).
const DEMOS = {
  'demo-v7-biblioteca': null, // null = todas as cenas
  'demo-v7-rodada8': null,
  'demo-v7-cano': null,
  // cena 4: guia a 1 m da parede, câmera baixa para a parede; no 7.0 o "detalhe" ali era um cabideiro a 5 cm das
  // costas do guia (o detalhamento da V7.1 deixa 30 cm de folga em volta do assunto; o inspetor acusa, com razão)
  'demo-v7': [1, 2, 3, 5, 6, 7],
  'demo-v7-deformar': [1, 2, 3],
};
const VAZIO = {
  versao: 7, titulo: 'teste: fundo vazio', detalhe: 0.8, ambiente: { fundo: 'campo', horario: 'dia' },
  mundo: { personagens: [{ id: 'guia', preset: 'mundinho', pos: [0, 0] }] },
  cenas: [
    // 1. cenário aberto, detalhe 0.8, câmera de costas para o povoado: só mar/areia atrás
    //    (V7.1: o guia fica na beira d'água olhando o mar — o detalhamento agora enche a faixa de areia vazia que a
    //    câmera virada para a terra via, então o caso vazio de verdade é o mar, onde não entra objeto)
    { dur: 3, ambiente: { fundo: 'praia' }, personagens: [{ id: 'guia', pos: [0, -7] }], camera: { tipo: 'enquadrar', alvo: 'guia', plano: 'geral', angulo: 0 } },
    // 2. cômodo, câmera de perto para uma parede sem nada
    { dur: 3, ambiente: { fundo: 'sala_de_jogos' }, personagens: [{ id: 'guia', pos: [2, 2] }], camera: { tipo: 'chaves', chaves: [{ t: '+0', pos: [2, 1.6, 0.5], olha: [6, 1.4, 0.5] }] } },
    // 3. controle: mesmo projeto, campo com a câmera normal (não pode acusar)
    { dur: 3, ambiente: { fundo: 'campo' }, personagens: [{ id: 'guia', pos: [0, 0] }], camera: { tipo: 'enquadrar', alvo: 'guia', plano: 'geral', angulo: -10 } },
  ],
};

// tempos de cada cena pelo storyboard expandido (a mesma leitura do exportador)
function meios(pasta) {
  const ler = (n, opc) => { const c = path.join(pasta, n); return fs.existsSync(c) ? JSON.parse(fs.readFileSync(c, 'utf8')) : opc; };
  const bruto = ler('storyboard.json');
  const textos = {};
  for (const n of arquivosCitados(bruto)) { const c = path.join(pasta, n); if (fs.existsSync(c)) textos[n] = fs.readFileSync(c, 'utf8'); }
  const arqCanal = path.join(raiz, 'config/canal.json');
  const canal = bruto.creditos === false || !fs.existsSync(arqCanal) ? null : JSON.parse(fs.readFileSync(arqCanal, 'utf8'));
  const { sb } = prepararStoryboard(bruto, { frases: ler('frases.json', []), palavras: ler(bruto.palavras || 'palavras.json', []), canal, lerArquivo: (n) => textos[n] ?? null });
  // início e meio de cada cena, em ordem (como o vídeo): o detalhamento de um cômodo monta no 1º quadro da cena,
  // com o estado deixado pela cena anterior; só o meio fica na medida
  return { sb, tempos: sb.cenas.flatMap((c) => [c.inicio + Math.min(0.4, (c.fim - c.inicio) * 0.15), (c.inicio + c.fim) / 2].map((t) => +t.toFixed(3))) };
}
// exportador em --tempos (rápido: só os instantes pedidos) → medidas por cena (índice global) ou null
function medirProjeto(pasta, tmp) {
  const { sb, tempos } = meios(pasta);
  const saida = path.join(tmp, `${path.basename(pasta)}-${Math.random().toString(36).slice(2, 8)}.json`);
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(raiz, 'tools/exportar-cena.mjs'), pasta, '--tempos', tempos.join(','), '--saida', saida], { cwd: raiz });
    let err = ''; p.stderr.on('data', (d) => { err += d; }); p.stdout.resume();
    p.on('close', (status) => {
      let med = null;
      try { med = JSON.parse(fs.readFileSync(`${saida}.fundo-v7.json`, 'utf8')).cenas; } catch { med = null; }
      resolve({ status, err: err.split('\n').filter(Boolean).slice(-2).join(' '), med, sb });
    });
  });
}

// cena sintética: chão + parede de fundo + personagem (caixa) e, se pedido, móveis encostados na parede
function sintetica({ moveis = false } = {}) {
  const scene = new THREE.Scene();
  const mat = new THREE.MeshBasicMaterial();
  const placa = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); scene.add(m); return m; };
  placa(12, 0.05, 12, 0, -0.025, 0); // chão
  placa(12, 3.2, 0.15, 0, 1.6, -3); // parede de fundo
  const holder = new THREE.Group(); holder.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.7, 0.3), mat)); holder.children[0].position.y = 0.85;
  scene.add(holder);
  if (moveis) {
    [[-2.6, 1.9], [-1.4, 1.0], [1.3, 1.4], [2.5, 2.0], [-0.2, 2.4]].forEach(([x, h], i) => {
      const g = new THREE.Group(); g.userData.scenery = { id: `movel${i}` };
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, h, 0.5), mat); m.position.y = h / 2; g.add(m);
      g.position.set(x, 0, -2.6); scene.add(g);
    });
  }
  const camera = new THREE.PerspectiveCamera(38, 9 / 16, 0.5, 900); camera.position.set(0, 1.5, 6); camera.lookAt(0, 1.3, 0);
  scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
  const ents = { guia: { id: 'guia', tipo: 'personagem', holder, def: { id: 'guia' } } };
  return { scene, camera, ents };
}

export async function testarCenarioVazioV7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  const docAntes = globalThis.document; // o inspetor roda no navegador: aqui só falta a legenda, que não existe
  if (!docAntes) globalThis.document = { getElementById: () => null, querySelectorAll: () => [] };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fundo-v7-'));
  try {
    // 1. cena sintética pelo inspetor (o mesmo caminho do render --conferir)
    const def = { inicio: 0, fim: 4, camera: { tipo: 'fixa' }, personagens: [{ id: 'guia' }] };
    const roda = (versao, o = {}, d = def) => { const s = sintetica(o); return inspecionar({ cena: { def: d, ents: s.ents, ctx: { versao } }, camera: s.camera, scene: s.scene, W: 540, H: 960, t: 2 }); };
    const vazio7 = roda(7);
    const av = vazio7.find((q) => q.tipo === 'fundo_vazio');
    exige(av, `parede lisa atrás do personagem não foi acusada (${vazio7.map((q) => q.msg).join(' | ')})`);
    exige(av && /atrás de "guia" \(só parede\)/.test(av.msg) && /"detalhe"/.test(av.msg) && /ângulo/.test(av.msg), `aviso sem dizer o que fazer: ${av?.msg}`);
    exige(!roda(7, { moveis: true }).some((q) => q.tipo === 'fundo_vazio'), 'parede com 5 móveis foi acusada de fundo vazio');
    exige(!roda(6).some((q) => q.tipo === 'fundo_vazio'), 'versao 6 acusou fundo vazio');
    exige(!roda(7, {}, { inicio: 0, camera: { tipo: 'fixa' } }).some((q) => q.tipo === 'fundo_vazio'), 'cena sem "fim" (chamada antiga) acusou fundo vazio');
    {
      const s = sintetica({ moveis: true });
      const antes = []; s.scene.traverse((o) => antes.push(o.matrixWorld.elements.join(), o.geometry?.boundingBox ? 1 : 0));
      const m = medirFundoV7({ cena: { def, ents: s.ents }, camera: s.camera, scene: s.scene, W: 1080, H: 1920 });
      const depois = []; s.scene.traverse((o) => depois.push(o.matrixWorld.elements.join(), o.geometry?.boundingBox ? 1 : 0));
      exige(antes.join('|') === depois.join('|'), 'medirFundoV7 mexeu na cena (matriz ou caixa da geometria)');
      exige(m.objetos >= 3 && m.cobertura > 0.2, `móveis não contados: ${JSON.stringify(m)}`);
    }
    exige(quemNaFrente({ personagens: [{ id: 'a' }, { id: 'b' }] }, 'b') === 'b' && quemNaFrente({ personagens: [{ id: 'a' }] }, 'x') === 'a' && quemNaFrente({}) === null, 'quemNaFrente errado');
    exige(avisoFundoV7({ regiao: FUNDO_LIMITES.regiao - 0.01, objetos: 0, cobertura: 0, vazio: 0.9 }) === null, 'close (pouca região de fundo) foi acusado');

    // 2. cenas de verdade (exportador sem navegador, em paralelo)
    const proj = path.join(tmp, 'vazio'); fs.mkdirSync(proj);
    fs.writeFileSync(path.join(proj, 'storyboard.json'), JSON.stringify(VAZIO));
    const proj6 = path.join(tmp, 'vazio6'); fs.mkdirSync(proj6);
    fs.writeFileSync(path.join(proj6, 'storyboard.json'), JSON.stringify({ ...VAZIO, versao: 6, cenas: [VAZIO.cenas[0]] }));
    const nomes = Object.keys(DEMOS).filter((n) => fs.existsSync(path.join(raiz, 'projects', n, 'storyboard.json')));
    const pastas = [proj, proj6, ...nomes.map((n) => path.join(raiz, 'projects', n))];
    const res = [];
    for (let i = 0; i < pastas.length; i += 4) res.push(...await Promise.all(pastas.slice(i, i + 4).map((p) => medirProjeto(p, tmp))));
    const [rv, r6, ...rd] = res;
    const ms = [];
    const linha = (m) => `${m.objetos} obj, ${Math.round(m.cobertura * 100)}% coberto, vazio ${Math.round(m.vazio * 100)}%, região ${Math.round(m.regiao * 100)}%`;
    if (rv.status !== 0 || !rv.med) falhas.push(`exportador falhou no caso vazio (${rv.status}): ${rv.err}`);
    else {
      for (const [i, nome] of [[0, 'praia virada para o mar'], [1, 'parede de cômodo de perto']]) {
        const m = rv.med[i]; ms.push(m?.ms ?? 0);
        exige(m && avisoFundoV7(m, { quem: 'guia' }), `caso vazio não acusado: ${nome} (${m ? linha(m) : 'sem medida'})`);
      }
      const c = rv.med[2]; ms.push(c?.ms ?? 0);
      exige(c && !avisoFundoV7(c), `controle (campo com câmera normal) acusado: ${c ? linha(c) : 'sem medida'}`);
    }
    exige(r6.status === 0, `exportador falhou na versao 6 (${r6.status}): ${r6.err}`);
    exige(r6.med === null, 'versao 6 gerou medida de fundo vazio');
    rd.forEach((r, k) => {
      const nome = nomes[k];
      if (r.status !== 0 || !r.med) { falhas.push(`exportador falhou em ${nome} (${r.status}): ${r.err}`); return; }
      const cenas = DEMOS[nome] || r.sb.cenas.map((_, i) => i + 1);
      for (const n of cenas) {
        const m = r.med[n - 1]; ms.push(m?.ms ?? 0);
        if (!m) { falhas.push(`${nome} cena ${n}: sem medida`); continue; }
        const a = avisoFundoV7(m, { quem: quemNaFrente(r.sb.cenas[n - 1], r.sb.narrador) });
        exige(!a, `${nome} cena ${n} (detalhada) acusada: ${linha(m)} — ${a?.msg}`);
      }
    });
    // 3. custo: pequeno por cena
    const max = Math.max(...ms); const media = ms.reduce((s, v) => s + v, 0) / Math.max(1, ms.length);
    exige(max < 40 && media < 10, `fundo vazio caro demais: média ${media.toFixed(1)} ms, máx ${max.toFixed(1)} ms por cena`);
    testarCenarioVazioV7.custo = { cenas: ms.length, mediaMs: +media.toFixed(2), maxMs: +max.toFixed(2) };
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally {
    if (!docAntes) delete globalThis.document;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t0 = Date.now();
  const f = await testarCenarioVazioV7();
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  const c = testarCenarioVazioV7.custo;
  console.log(`cenário vazio da V7: tudo certo (${c.cenas} cenas medidas, ${c.mediaMs} ms em média e ${c.maxMs} ms no máximo por cena; teste ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
