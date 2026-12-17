// Autoteste das otimizações de desempenho da V7.2 (exportador e motor Rust mais rápidos, MESMA saída).
// Cada otimização tem um caminho de referência (o jeito antigo), ligado por variável de ambiente:
//   MM_EXPORT_REFERENCIA=1      → exportador sem cache do desempate e com a compressão síncrona de antes
//   MM_RUST_BOKEH_REDESENHO=1   → motor Rust redesenha a profundidade do bokeh inteira (sem copiar a do G-buffer)
// O teste monta um projeto pequeno (V6 e V7, cenário que passa pelo desempate repetido entre cenas, perfil ultra),
// exporta com e sem as otimizações (pacote único e em partes) e exige os MESMOS bytes; com o executável do Rust
// compilado, desenha quadros com e sem a cópia da profundidade e exige os mesmos pixels.
// Roda sozinho (node tests/v7/otimiza72.mjs, sai ≠ 0 se falhar) ou por testarOtimiza72V7().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// 3 cenas curtas: a casa e o carro se repetem (o desempate da 2ª/3ª vez sai do cache), fundo campo (terreno semAO)
function storyboard(versao) {
  const cena = (objetos, x) => ({ duracao: 1, camera: { tipo: 'fixa', pos: [x, 3.5, 9], olha: [0, 1, 0] }, objetos });
  return {
    versao, formato: { largura: 216, altura: 384, fps: 4 }, duracao: 3, diretor: false, creditos: false,
    ambiente: { fundo: 'campo', horario: 'tarde' }, desempenho: { perfil: 'ultra' },
    cenas: [
      cena([{ id: 'casa', asset: 'casa_simples', pos: [-1.5, -3] }, { id: 'carro', asset: 'carro_sedan', pos: [2, 0] }, { id: 'banco', asset: 'banco', pos: [0, 2] }], -1),
      cena([{ id: 'casa', asset: 'casa_simples', pos: [-1.5, -3] }, { id: 'carro', asset: 'carro_sedan', pos: [2, 0] }, { id: 'poste', asset: 'poste_luz', pos: [1, 2] }], 0),
      cena([{ id: 'casa', asset: 'casa_simples', pos: [0, -3] }, { id: 'carro', asset: 'carro_sedan', pos: [-2, 0] }, { id: 'mesa', asset: 'mesa', pos: [1, 1] }], 1),
    ],
  };
}

const lerTudo = (alvo) => {
  if (!fs.existsSync(alvo)) return null;
  if (!fs.statSync(alvo).isDirectory()) return { pacote: fs.readFileSync(alvo) };
  const r = {};
  for (const n of fs.readdirSync(alvo).sort()) {
    r[n] = fs.readFileSync(path.join(alvo, n));
    // .fundo-v7.json leva o tempo da medida ("ms"): o resto tem que ser igual
    if (n.endsWith('.fundo-v7.json')) r[n] = Buffer.from(JSON.stringify(JSON.parse(r[n]), (k, v) => (k === 'ms' ? undefined : v)));
  }
  return r;
};

export async function testarOtimiza72V7() {
  const falhas = [];
  const exige = (c, m) => { if (!c) falhas.push(m); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-otimiza72-'));
  try {
    const exportar = (pasta, saida, emPartes, referencia) => {
      const env = { ...process.env };
      delete env.DESEMPATE_CACHE;
      if (referencia) env.MM_EXPORT_REFERENCIA = '1'; else delete env.MM_EXPORT_REFERENCIA;
      const r = spawnSync(process.execPath, [path.join(raiz, 'tools/exportar-cena.mjs'), pasta, '--binario', ...(emPartes ? ['--em-partes'] : []), '--saida', saida],
        { encoding: 'utf8', cwd: raiz, env, maxBuffer: 64 * 1024 * 1024 });
      if (r.status !== 0) { falhas.push(`exportador (${path.basename(saida)}) saiu ${r.status}: ${(r.stderr || r.stdout || '').slice(-300)}`); return null; }
      return r.stdout || '';
    };
    const compararSaidas = (a, b, rotulo) => {
      const A = lerTudo(a); const B = lerTudo(b);
      if (!A || !B) { falhas.push(`${rotulo}: saída não gerada`); return; }
      const nomes = [...new Set([...Object.keys(A), ...Object.keys(B)])].sort();
      const dif = nomes.filter((n) => !A[n] || !B[n] || !A[n].equals(B[n]));
      exige(Object.keys(A).length > 0, `${rotulo}: nada exportado`);
      exige(!dif.length, `${rotulo}: otimizado ≠ referência em ${dif.join(', ')}`);
    };
    let pacoteRust = null;
    for (const versao of [6, 7]) {
      const pasta = path.join(tmp, `v${versao}`); fs.mkdirSync(pasta);
      fs.writeFileSync(path.join(pasta, 'storyboard.json'), JSON.stringify(storyboard(versao)));
      // pacote único
      const unico = path.join(tmp, `v${versao}-otimizado.mmcena`); const unicoRef = path.join(tmp, `v${versao}-referencia.mmcena`);
      const log = exportar(pasta, unico, false, false); exportar(pasta, unicoRef, false, true);
      compararSaidas(unico, unicoRef, `V${versao} pacote único`);
      if (fs.existsSync(`${unico}.manifesto.json`) && fs.existsSync(`${unicoRef}.manifesto.json`)) {
        exige(fs.readFileSync(`${unico}.manifesto.json`).equals(fs.readFileSync(`${unicoRef}.manifesto.json`)), `V${versao} pacote único: manifesto.json difere`);
      }
      if (versao === 7 && log !== null) {
        const m = log.match(/cacheDesempate: acertos=(\d+)/);
        exige(m && Number(m[1]) > 0, `V7: o cache do desempate não foi usado (${m ? m[0] : 'sem linha cacheDesempate'}) — o teste não exercita a otimização`);
        pacoteRust = unicoRef;
      }
      // em partes (compressão da parte anterior sobreposta à avaliação da seguinte)
      const partes = path.join(tmp, `v${versao}-partes`); const partesRef = path.join(tmp, `v${versao}-partes-ref`);
      exportar(pasta, partes, true, false); exportar(pasta, partesRef, true, true);
      compararSaidas(partes, partesRef, `V${versao} em partes`);
    }

    // motor Rust: profundidade do bokeh copiada do G-buffer (perfil ultra = GTAO em resolução cheia) = redesenho
    const { acharExe } = await import('../../tools/render-rust.mjs');
    let exe = null;
    try { exe = acharExe(raiz).exe; } catch { exe = null; }
    if (exe && pacoteRust && fs.existsSync(pacoteRust)) {
      const desenhar = (rotulo, redesenho) => {
        const env = { ...process.env };
        if (redesenho) env.MM_RUST_BOKEH_REDESENHO = '1'; else delete env.MM_RUST_BOKEH_REDESENHO;
        const quadros = [[0, 1], [1, 2], [2, 3]].map(([c, q]) => `${c}:${q}:${path.join(tmp, `${rotulo}-${c}-${q}.bmp`)}`);
        const r = spawnSync(exe, ['desenhar-varios', pacoteRust, '216', '384', ...quadros], { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
        if (r.status !== 0) { falhas.push(`Rust (${rotulo}) saiu ${r.status}: ${(r.stderr || r.stdout || '').slice(-300)}`); return null; }
        return quadros.map((q) => q.split(':').slice(2).join(':'));
      };
      const a = desenhar('otimizado', false); const b = desenhar('referencia', true);
      if (a && b) {
        a.forEach((arq, i) => {
          const A = fs.existsSync(arq) ? fs.readFileSync(arq) : null; const B = fs.existsSync(b[i]) ? fs.readFileSync(b[i]) : null;
          exige(A && B && A.length > 1000, `Rust: quadro ${path.basename(arq)} não gerado`);
          exige(A && B && A.equals(B), `Rust: quadro ${path.basename(arq)} com a cópia da profundidade do bokeh ≠ redesenho (pixels diferentes)`);
        });
      }
    }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally { if (!process.env.OTIMIZA72_MANTER) fs.rmSync(tmp, { recursive: true, force: true }); else console.log(tmp); }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarOtimiza72V7();
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('otimizações de desempenho da V7.2 (mesma saída): tudo certo');
}
