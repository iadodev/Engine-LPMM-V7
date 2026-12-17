// Autoteste da otimização "casa por dentro" da V7.1: os 21 objetos animados da categoria interior dizem o que se mexe
// (userData.mexem) e, com lotes e "versao": 7, o resto deles funde em lote (lotes.js, fundirComPartesMoveis); as
// partes que se mexem continuam separadas e funcionando. Confere: menos desenhos, a mesma caixa, a mesma geometria no
// mundo (cada triângulo no mesmo lugar e com a mesma cor, em vários tempos e etapas), cômodos com menos desenhos,
// V6 igual (nada fundido nos animados) e o exportador do Rust com os objetos otimizados.
// Roda sozinho (node tests/v7/otimizacao71.mjs, sai ≠ 0 se falhar) ou por testarOtimizacao71V7().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { makeScenery, SCENERY, sceneryBox } from '../../assets/index.js';
import { fundirComPartesMoveis, fundivelComMoveis, assetParado } from '../../engine/lotes.js';
import { definirVersaoCenario, versaoDoCenario } from '../../assets/scenery/kit.js';
import { IDS_OCOS_V72 } from '../../assets/scenery/v72_objetos.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ANIMADOS = ['geladeira', 'fogao', 'micro_ondas', 'pia', 'maquina_lavar', 'chuveiro', 'caixa_dagua', 'armario', 'ventilador_teto', 'liquidificador',
  'interruptor', 'quadro_luz', 'ventilador', 'cortina', 'monitor_cardiaco', 'caixa_mercado', 'armario_arquivo', 'elevador_porta', 'catraca', 'porta', 'cadeira_balanco', 'bau'];
// parâmetros extras testados (variantes e o que liga/desliga as partes que se mexem)
const EXTRAS = { fogao: [{ acesas: 4 }, { acesas: 0 }], pia: [{ aberta: true }], micro_ondas: [{ ligado: false }], geladeira: [{ variant: 'aberta' }],
  armario: [{ variant: 'aberto' }], porta: [{ progress: 0.5 }], quadro_luz: [{ variant: 'desarmado' }], ventilador: [{ ligado: false }] };
const TEMPOS = [0, 0.37, 1.1, 2.9, 4.4, 7.3];
const ETAPAS = [0, 0.3, 0.75, 1];

const desenhos = (o) => { let n = 0; const v = (x) => { if (!x.visible) return; if (x.isMesh || x.isLine || x.isPoints) n++; x.children.forEach(v); }; v(o); return n; };
const r4 = (x) => (Math.abs(x) < 5e-5 ? 0 : x).toFixed(4);
const _v = new THREE.Vector3(); const _M = new THREE.Matrix4(); const _I = new THREE.Matrix4(); const _N = new THREE.Matrix4(); const _c = new THREE.Color();
// "sopa" de triângulos visíveis no espaço do objeto: vértices (na ordem da face, começando pelo menor), cor efetiva
// (cor do material × cor do vértice) e o resto do material. Fundir só agrupa: a sopa tem que ser a mesma.
export function sopa(obj) {
  obj.updateMatrixWorld(true);
  _I.copy(obj.matrixWorld).invert();
  const out = [];
  const visitar = (o) => {
    if (!o.visible) return;
    if (o.isMesh && o.geometry?.attributes?.position) {
      const g = o.geometry; const P = g.attributes.position; const C = o.material.vertexColors ? g.attributes.color : null;
      const mt = o.material;
      const resto = [mt.type, mt.roughness, mt.metalness, mt.flatShading ? 1 : 0, mt.side, mt.emissive?.getHexString(), (+(mt.emissiveIntensity ?? 0)).toFixed(3), mt.transparent ? 1 : 0, (+mt.opacity).toFixed(3), mt.map ? mt.map.uuid : ''].join('|');
      const n = g.index ? g.index.count : P.count;
      const insts = o.isInstancedMesh ? o.count : 1;
      for (let k = 0; k < insts; k++) {
        _M.multiplyMatrices(_I, o.matrixWorld);
        if (o.isInstancedMesh) { o.getMatrixAt(k, _N); _M.multiply(_N); }
        const inverte = _M.determinant() < 0;
        for (let t = 0; t < n; t += 3) {
          const vs = [0, 1, 2].map((j) => { const i = g.index ? g.index.getX(t + j) : t + j; _v.fromBufferAttribute(P, i).applyMatrix4(_M); return `${r4(_v.x)},${r4(_v.y)},${r4(_v.z)}`; });
          if (inverte) vs.reverse();
          const m = vs.indexOf([...vs].sort()[0]); const rot = [...vs.slice(m), ...vs.slice(0, m)];
          const i0 = g.index ? g.index.getX(t) : t;
          _c.copy(mt.color || _c.setRGB(1, 1, 1)); if (C) _c.multiply(new THREE.Color(C.getX(i0), C.getY(i0), C.getZ(i0)));
          out.push(`${rot.join(' ')}#${_c.r.toFixed(3)},${_c.g.toFixed(3)},${_c.b.toFixed(3)}#${resto}`);
        }
      }
    }
    o.children.forEach(visitar);
  };
  visitar(obj);
  return out.sort();
}
// quantos triângulos sobram de um lado e do outro (o que não bate na string, por arredondamento na 4ª casa, ainda
// pode bater com tolerância de 0,3 mm em algum giro dos três vértices)
function diferenca(a, b) {
  const conta = new Map(); for (const x of a) conta.set(x, (conta.get(x) || 0) + 1);
  const soB = []; for (const x of b) { const c = conta.get(x); if (c) conta.set(x, c - 1); else soB.push(x); }
  const soA = []; for (const [x, c] of conta) for (let i = 0; i < c; i++) soA.push(x);
  const ler = (x) => { const [v, ...resto] = x.split('#'); return { p: v.split(' ').map((q) => q.split(',').map(Number)), resto: resto.join('#') }; };
  const perto = (p, q) => [0, 1, 2].some((r) => [0, 1, 2].every((j) => p[j].every((x, k) => Math.abs(x - q[(j + r) % 3][k]) < 3e-4)));
  const B = soB.map(ler); const usado = new Set(); let sobra = 0;
  for (const x of soA) {
    const A = ler(x);
    const i = B.findIndex((y, k) => !usado.has(k) && y.resto === A.resto && perto(A.p, y.p));
    if (i < 0) sobra++; else usado.add(i);
  }
  return sobra + (B.length - usado.size);
}
const caixaIgual = (a, b) => a.min.distanceTo(b.min) < 1e-5 && a.max.distanceTo(b.max) < 1e-5;
const mexer = (o, t, q) => { if (q !== undefined && o.userData.setProgress) o.userData.setProgress(q); if (o.userData.update) o.userData.update(t); };

export async function testarOtimizacao71V7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  const versaoAntes = versaoDoCenario();
  // partes 1 e 2 medem os modelos V1–V6 (testes anteriores podem deixar o cenário em V7)
  definirVersaoCenario(0);
  try {
    // 1. os animados da categoria interior declaram o que se mexe; os parados não precisam
    const interiorJS = Object.keys(SCENERY).filter((id) => SCENERY[id].category === 'interior' && !SCENERY[id].objetoNovo);
    for (const id of interiorJS) {
      const o = makeScenery(id);
      if (assetParado(o, { anda: false })) continue;
      exige(ANIMADOS.includes(id), `${id}: animado sem estar na lista do teste (declare userData.mexem e acrescente aqui)`);
      exige(fundivelComMoveis(o, { anda: false }), `${id}: animado sem userData.mexem (lista do que se mexe)`);
    }

    // 2. por objeto: menos desenhos, mesma caixa, mesma sopa de triângulos em vários tempos e etapas
    let antes = 0; let depois = 0;
    for (const id of ANIMADOS) {
      for (const params of [{}, ...(EXTRAS[id] || [])]) {
        const nome = `${id}${Object.keys(params).length ? JSON.stringify(params) : ''}`;
        const A = makeScenery(id, params); const B = makeScenery(id, params);
        const cA = sceneryBox(A); const nA = desenhos(A);
        fundirComPartesMoveis(B, { chave: `teste71|${nome}` });
        const nB = desenhos(B);
        if (!Object.keys(params).length) { antes += nA; depois += nB; }
        exige(nB <= nA, `${nome}: fundido tem mais desenhos (${nB} > ${nA})`);
        exige(caixaIgual(cA, sceneryBox(B)), `${nome}: caixa mudou (${cA.min.toArray().map(r4)} ${cA.max.toArray().map(r4)} → ${sceneryBox(B).min.toArray().map(r4)} ${sceneryBox(B).max.toArray().map(r4)})`);
        // as partes que se mexem continuam no objeto e separadas (não viraram lote)
        for (const m of B.userData.mexem) {
          let dentro = false; B.traverse((x) => { if (x === m) dentro = true; });
          exige(dentro && !m.userData.lote, `${nome}: parte que se mexe sumiu ou virou lote`);
        }
        const etapas = A.userData.setProgress ? ETAPAS : [undefined];
        for (const t of TEMPOS) {
          for (const q of etapas) {
            mexer(A, t, q); mexer(B, t, q);
            const d = diferenca(sopa(A), sopa(B));
            if (d) { falhas.push(`${nome}: geometria diferente depois de fundir em t=${t}${q !== undefined ? ` etapa=${q}` : ''} (${d} triângulos)`); break; }
          }
        }
      }
    }
    exige(depois < antes * 0.8, `animados: desenhos ${antes} → ${depois} (esperava cair mais de 20%)`);

    // 3. cômodos (como o player monta, com lotes): V7 com menos desenhos, mesmos triângulos; V6 como antes
    const { Canvas2D } = await import('../../tools/canvas2d.mjs');
    const docAntes = globalThis.document;
    globalThis.document = { createElement: () => new Canvas2D() };
    try {
      const { criarFundos } = await import('../../engine/fundos.js');
      const medir = (v7) => {
        const scene = new THREE.Scene(); const f = criarFundos(scene, { lotes: true }); const r = {};
        for (const n of ['cozinha', 'apartamento', 'banheiro', 'supermercado']) {
          f.aplicar({}, { fundo: n, horario: 'dia', clima: 'limpo', v4: true, v5: true, v6: true, v7 });
          const g = scene.children.find((c) => c.name.startsWith(`fundo:${n}`) && c.visible);
          let d = 0; let tri = 0; let lotesAnimados = 0;
          const vis = (o) => { if (!o.visible) return; if (o.isMesh) { d++; tri += ((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1); } o.children.forEach(vis); };
          vis(g);
          for (const c of g.children) if (c.userData.scenery && c.userData.mexem && c.userData.update) c.traverse((x) => { if (x.userData.lote) lotesAnimados++; });
          r[n] = { d, tri: Math.round(tri), lotesAnimados, nome: g.name };
        }
        return r;
      };
      const v6 = medir(false); const v7 = medir(true);
      for (const n of Object.keys(v6)) {
        exige(v6[n].lotesAnimados === 0 && !v6[n].nome.includes('@7'), `${n}: V6 fundiu objeto animado (${v6[n].lotesAnimados} lotes) ou usou a chave da V7`);
        exige(v7[n].lotesAnimados > 0, `${n}: V7 não fundiu nenhum objeto animado`);
        exige(v7[n].d < v6[n].d, `${n}: V7 com ${v7[n].d} desenhos (V6 ${v6[n].d}); esperava menos`);
        exige(v7[n].tri === v6[n].tri, `${n}: triângulos mudaram (${v6[n].tri} → ${v7[n].tri})`);
      }
    } finally { if (docAntes) globalThis.document = docAntes; else delete globalThis.document; }

    // 4. exportador do Rust: projeto V7 com objetos animados da casa (3 ventiladores iguais viram instância) exporta,
    //    e o mesmo projeto em V6 sai sem lote nos animados
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-otim71-'));
    try {
      const objetos = [['fogao', [-2, 0]], ['maquina_lavar', [0, 0]], ['geladeira', [2, 0], { etapa: [[0, 0], [1, 1]] }], ['cortina', [-2, -2]], ['caixa_mercado', [2, -3]],
        ['ventilador', [-1, 2]], ['ventilador', [0, 2]], ['ventilador', [1, 2]]].map(([asset, pos, extra], i) => ({ id: `o${i}`, asset, pos, ...(extra || {}) }));
      const exportar = (versao) => {
        const pasta = path.join(tmp, `v${versao}`); fs.mkdirSync(pasta);
        fs.writeFileSync(path.join(pasta, 'storyboard.json'), JSON.stringify({ versao, formato: { largura: 270, altura: 480, fps: 4 }, duracao: 1, diretor: false, creditos: false,
          ambiente: { fundo: 'cozinha' }, cenas: [{ duracao: 1, camera: { tipo: 'fixa', pos: [0, 4, 9], olha: [0, 1, 0] }, objetos }] }));
        const saida = path.join(tmp, `v${versao}.mmcena`);
        const r = spawnSync(process.execPath, [path.join(raiz, 'tools/exportar-cena.mjs'), pasta, '--binario', '--saida', saida], { encoding: 'utf8', cwd: raiz });
        if (r.status !== 0) { falhas.push(`exportador V${versao} saiu ${r.status}: ${(r.stderr || r.stdout || '').slice(-300)}`); return null; }
        exige(fs.statSync(saida).size > 1000, `exportador V${versao}: pacote vazio`);
        return JSON.parse(fs.readFileSync(`${saida}.manifesto.json`, 'utf8'));
      };
      const lotesEm = (man) => {
        const nos = man.cenas.flatMap((c) => c.nos);
        // dono = o objeto da cena (fora do grupo do cômodo, que tem os móveis dele)
        const dono = (n) => { let d = null; for (let p = n; p; p = nos[p.pai]) { if (/^fundo:/.test(p.nome)) return null; if (!d && /^cenario:/.test(p.nome)) d = p.nome; } return d; };
        const r = {}; for (const n of nos) if (/^lote/.test(n.nome)) { const d = dono(n); if (d) r[d] = (r[d] || 0) + 1; }
        return { r, inst: nos.filter((n) => n.nome === 'lote_instanciado').length };
      };
      const m7 = exportar(7); const m6 = exportar(6);
      if (m7 && m6) {
        const l7 = lotesEm(m7); const l6 = lotesEm(m6);
        for (const a of ['fogao', 'maquina_lavar', 'geladeira', 'cortina', 'caixa_mercado', 'ventilador']) {
          // V7.2: os móveis ocos já vêm fundidos por material (cor por vértice), sem lote extra
          if (!IDS_OCOS_V72.includes(a)) exige(l7.r[`cenario:${a}`] > 0, `exportador V7: ${a} sem lote (${JSON.stringify(l7.r)})`);
          exige(!l6.r[`cenario:${a}`], `exportador V6: ${a} fundido (${JSON.stringify(l6.r)})`);
        }
        exige(l7.inst > 0, 'exportador V7: os 3 ventiladores iguais não viraram lote instanciado');
      }
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally { definirVersaoCenario(versaoAntes); }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarOtimizacao71V7();
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('otimização da casa por dentro (V7.1): tudo certo');
}
