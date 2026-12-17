// Autoteste da V7.3 (engine/assentos.js): todo lugar para sentar tem como sentar sem erro, só com "versao": 7.
// Confere: todo asset sentável do catálogo tem lugares (userData.assentos ou medidos no modelo); numa amostra de ~40
// assets (móveis, veículos, arquibancada) uma pessoa com "assento": {"objeto": id} fica com a bacia na almofada
// (±3 cm), os pés não descem do chão e coxa/canela não atravessam o assento; dois no mesmo lugar dá erro; o ônibus com
// "cobrador": true/"motorista": true traz os dois sentados e o cobrador do storyboard com "idle" senta (não fica em pé);
// quem anda até o lugar ("em") chega na frente dele e senta; clip de sentar perto de uma cadeira encaixa nela; o
// validador recusa "assento" em objeto sem lugar e lugar ocupado; na V6 nada disso existe.
// Roda sozinho (node tests/v7/assentos72.mjs, sai ≠ 0 se falhar) ou por testarAssentos72V7().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { Canvas2D } from '../../tools/canvas2d.mjs';
import { SCENERY } from '../../assets/index.js';
import { definirVersaoCenario } from '../../assets/scenery/kit.js';
import { construirCena, atualizarCena } from '../../engine/cena.js';
import { SENTAVEL, assentosDoAsset, conferirSentados } from '../../engine/assentos.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// amostra: móveis de todo tipo, variações de cor, veículos (carro, ônibus, caminhão, moto, bicicleta) e arquibancada
const AMOSTRA = ['cadeira', 'cadeira_madeira', 'cadeira_branco', 'cadeira_preto', 'cadeira_escritorio', 'cadeira_rodas', 'cadeira_balanco', 'cadeira_praia',
  'sofa', 'sofa_madeira', 'sofa_preto', 'sofa_canto', 'poltrona', 'poltrona_madeira', 'banco', 'banco_madeira', 'banco_praca', 'banqueta', 'banqueta_preto',
  'puff', 'pufe', 'vaso_sanitario', 'cama', 'cama_madeira', 'cama_hospital', 'carteira', 'mesa_jantar', 'mesa_bar_plastico', 'ponto_onibus', 'rede_descanso',
  'balanco', 'arquibancada', 'carro_sedan', 'suv', 'minivan', 'onibus', 'onibus_escolar', 'caminhao_bau', 'moto', 'bicicleta', 'van_entrega'];

function montar(def, versao = 7) {
  const scene = new THREE.Scene();
  const cena = construirCena(def, { scene, versao, visual: {}, lotes: false, cenas: [def], cameraEm: () => null });
  cena.grp.visible = true;
  return { cena, scene, em: (t) => { atualizarCena(cena, t, []); scene.updateMatrixWorld(true); } };
}
const registro = (cena, id) => cena.sentadosV7?.find((r) => r.ent.id === id);

export async function testarAssentos72V7() {
  const falhas = [];
  const semDoc = typeof globalThis.document === 'undefined';
  if (semDoc) globalThis.document = { createElement: () => new Canvas2D(), getElementById: () => null, querySelectorAll: () => [] };
  try {
    // 1) todo asset sentável tem lugar
    for (const id of Object.keys(SCENERY).filter((x) => SENTAVEL.test(x))) {
      const l = assentosDoAsset(id, {});
      if (!l.length) { falhas.push(`"${id}" é sentável e não tem lugar (userData.assentos)`); continue; }
      for (const a of l) if (!(a.pos?.length === 3 && Number.isFinite(a.pes) && a.pos[1] >= a.pes - 1e-6 && typeof a.nome === 'string' && Number.isFinite(a.giro))) falhas.push(`"${id}": lugar mal formado ${JSON.stringify(a)}`);
      if (new Set(l.map((a) => a.nome)).size !== l.length) falhas.push(`"${id}": nomes de lugar repetidos`);
    }
    // 2) amostra: uma pessoa em cada um (adulto e, nos móveis, também uma criança), cenas de 9 assets em grade
    for (let k = 0; k < AMOSTRA.length; k += 9) {
      const ids = AMOSTRA.slice(k, k + 9).filter((id) => SCENERY[id]);
      const objetos = ids.map((id, i) => ({ id: `o${i}`, asset: id, pos: [(i % 3) * 14, Math.floor(i / 3) * 14], ...(id === 'arquibancada' ? { params: { fileiras: 3, largura: 6, torcedores: 2, animacao: 'parada' } } : {}) }));
      const personagens = [];
      ids.forEach((id, i) => {
        const n = assentosDoAsset(id, objetos[i].params || {}).length;
        personagens.push({ id: `p${i}`, preset: 'pessoa', idade: 'adulto', semente: 100 + i, assento: { objeto: `o${i}`, n: 0 }, acoes: [{ clip: i % 2 ? 'sit_talk' : 'idle' }] });
        if (n > 1 && !/^(carro|suv|minivan|onibus|caminhao|moto|bicicleta|van)/.test(id)) personagens.push({ id: `c${i}`, preset: 'pessoa', idade: 'crianca', semente: 200 + i, assento: { objeto: `o${i}`, n: n - 1 }, acoes: [{ clip: 'sit' }] });
      });
      const def = { inicio: 0, fim: 3, objetos, personagens };
      let m;
      try { m = montar(def); } catch (e) { falhas.push(`amostra ${ids.join(', ')}: ${e.message}`); continue; }
      for (const t of [0.4, 2.2]) {
        m.em(t);
        for (const p of personagens) {
          const r = registro(m.cena, p.id);
          const id = ids[Number(p.id.slice(1))];
          if (!r) { falhas.push(`${id}: "${p.id}" não sentou`); continue; }
          if (!(r.peso >= 0.95)) falhas.push(`${id}: "${p.id}" em ${t}s não está sentado (peso ${r.peso?.toFixed(2)})`);
        }
        for (const c of conferirSentados(m.cena)) falhas.push(`${ids[Number(c.personagem.slice(1))]} (${t}s): ${c.msg}`);
      }
    }
    // 3) dois no mesmo lugar: erro claro
    try {
      montar({ inicio: 0, fim: 2, objetos: [{ id: 'cad', asset: 'cadeira', pos: [0, 0] }], personagens: [{ id: 'a', preset: 'pessoa', assento: { objeto: 'cad' } }, { id: 'b', preset: 'pessoa', assento: { objeto: 'cad', n: 0 } }] });
      falhas.push('duas pessoas na mesma cadeira não deram erro');
    } catch (e) { if (!/ocupados|mesmo lugar/.test(e.message)) falhas.push(`dois na mesma cadeira: erro inesperado (${e.message})`); }
    try {
      montar({ inicio: 0, fim: 2, objetos: [{ id: 'arv', asset: 'arvore', pos: [0, 0] }], personagens: [{ id: 'a', preset: 'pessoa', assento: { objeto: 'arv' } }] });
      falhas.push('"assento" numa árvore não deu erro');
    } catch (e) { if (!/lugar para sentar/.test(e.message)) falhas.push(`assento na árvore: erro inesperado (${e.message})`); }
    // 4) ônibus: "cobrador"/"motorista": true trazem os dois; o cobrador do storyboard com "idle" senta (o erro da V7.2)
    {
      const m = montar({ inicio: 0, fim: 3, objetos: [{ id: 'bus', asset: 'onibus', pos: [0, 0], params: { cobrador: true, motorista: true } }, { id: 'bus2', asset: 'onibus', pos: [8, 0] }],
        personagens: [{ id: 'cob', preset: 'pessoa', acoes: [{ clip: 'idle' }], assento: { veiculo: 'bus2', lugar: 'cobrador' } }] });
      m.em(1.5);
      for (const id of ['bus_cobrador', 'bus_motorista', 'cob']) {
        const r = registro(m.cena, id);
        if (!r) { falhas.push(`ônibus: "${id}" não existe ou não sentou`); continue; }
        if (!(r.peso >= 0.95)) falhas.push(`ônibus: "${id}" não está sentado (peso ${r.peso?.toFixed(2)})`);
        const lugar = id === 'bus_motorista' ? 'motorista' : 'cobrador';
        if (r.qual.nome !== lugar) falhas.push(`ônibus: "${id}" sentou em "${r.qual.nome}", não em "${lugar}"`);
      }
      for (const c of conferirSentados(m.cena)) falhas.push(`ônibus: ${c.msg}`);
      if (m.cena.ents.cob?.camadas[0]?.some((s) => s.clip === 'idle' && (s.start ?? -1) < 1.5 && (s.end ?? 9) > 1.5)) falhas.push('ônibus: o "idle" do cobrador continua no corpo de baixo (fica em pé)');
    }
    // 5) anda até a poltrona e senta ("em"); clip de sentar perto da cadeira encaixa nela
    {
      const m = montar({ inicio: 0, fim: 4, objetos: [{ id: 'pol', asset: 'poltrona', pos: [0, 0] }, { id: 'cad', asset: 'cadeira', pos: [5, 0] }],
        personagens: [{ id: 'anda', preset: 'pessoa', idade: 'adulto', pos: [-3, 3], assento: { objeto: 'pol', em: 2 }, acoes: [{ clip: 'sit', de: 2 }] },
          { id: 'perto', preset: 'pessoa', idade: 'adulto', pos: [5, 0.6], acoes: [{ clip: 'sit_read' }] }] });
      m.em(0.3);
      const ra = registro(m.cena, 'anda');
      if (!ra || ra.peso > 0.05) falhas.push(`"em": já estava sentado antes de chegar (peso ${ra?.peso?.toFixed(2)})`);
      m.em(1.95);
      const fr = m.cena.ents.anda.holder.position;
      if (Math.hypot(fr.x, fr.z - 0.75) > 0.5) falhas.push(`"em": não chegou na frente da poltrona (${fr.x.toFixed(2)}, ${fr.z.toFixed(2)})`);
      m.em(3.4);
      if (!(ra?.peso >= 0.95)) falhas.push(`"em": não sentou na poltrona (peso ${ra?.peso?.toFixed(2)})`);
      const rp = registro(m.cena, 'perto');
      if (!rp || rp.v.id !== 'cad' || !(rp.peso >= 0.95)) falhas.push(`clip de sentar perto da cadeira não encaixou (${rp ? `${rp.v.id} peso ${rp.peso?.toFixed(2)}` : 'sem lugar'})`);
      for (const c of conferirSentados(m.cena)) falhas.push(`andar e sentar: ${c.msg}`);
    }
    // 6) V6: nada muda (sem lugares, sem gente automática no ônibus)
    {
      const m = montar({ inicio: 0, fim: 2, objetos: [{ id: 'bus', asset: 'onibus', pos: [0, 0], params: { cobrador: true } }, { id: 'cad', asset: 'cadeira', pos: [5, 0] }],
        personagens: [{ id: 'a', preset: 'pessoa', pos: [5, 0.6], acoes: [{ clip: 'sit' }] }] }, 6);
      m.em(1);
      if (m.cena.sentadosV7 || m.cena.ents.bus_cobrador) falhas.push('V6: o sistema de assentos da V7.3 agiu numa cena V6');
      const p = m.cena.ents.a.holder.position;
      if (Math.abs(p.x - 5) > 1e-6 || Math.abs(p.z - 0.6) > 1e-6) falhas.push(`V6: a pessoa saiu do "pos" (${p.x.toFixed(3)}, ${p.z.toFixed(3)})`);
    }
    // 7) validador: objeto sem lugar, lugar inexistente e lugar ocupado
    {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'assentos72-'));
      try {
        const sb = { versao: 7, cenas: [{ frases: [1], objetos: [{ id: 'arv', asset: 'arvore', pos: [0, 0] }, { id: 'cad', asset: 'cadeira', pos: [2, 0] }, { id: 'bus', asset: 'onibus', pos: [6, 0], params: { cobrador: true } }],
          personagens: [{ id: 'a', preset: 'pessoa', assento: { objeto: 'arv' } }, { id: 'b', preset: 'pessoa', assento: { objeto: 'cad' } }, { id: 'c', preset: 'pessoa', assento: { objeto: 'cad', n: 0 } }, { id: 'd', preset: 'pessoa', assento: { objeto: 'cad', n: 3 } }, { id: 'e', preset: 'pessoa', assento: { veiculo: 'bus', lugar: 'cobrador' } }] }] };
        fs.writeFileSync(path.join(tmp, 'storyboard.json'), JSON.stringify(sb));
        fs.writeFileSync(path.join(tmp, 'frases.json'), JSON.stringify([{ n: 1, texto: 'teste de assentos', inicio: 0, fim: 3 }]));
        fs.writeFileSync(path.join(tmp, 'palavras.json'), JSON.stringify([{ palavra: 'teste', inicio: 0, fim: 1 }]));
        const r = spawnSync(process.execPath, [path.join(raiz, 'tools/validar.mjs'), path.relative(raiz, tmp)], { encoding: 'utf8' });
        const out = `${r.stdout}\n${r.stderr}`;
        if (!/"a" tem "assento" em "arv".*não tem lugar/.test(out)) falhas.push('validar: não recusou "assento" numa árvore');
        if (!/"c" e "b" no mesmo lugar/.test(out)) falhas.push('validar: não recusou dois na mesma cadeira');
        if (!/"d": "cad" não tem esse lugar/.test(out)) falhas.push('validar: não recusou lugar inexistente');
        if (/parâmetro "cobrador" não existe/.test(out)) falhas.push('validar: recusou o parâmetro "cobrador" do ônibus');
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally {
    definirVersaoCenario(0);
    if (semDoc) delete globalThis.document;
  }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t0 = Date.now();
  const f = await testarAssentos72V7();
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log(`assentos da V7.3: tudo certo (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
