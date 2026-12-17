// Mede quanto tempo cada etapa do vídeo leva no motor rust, sem mexer no projeto nem no render/ dele:
//   storyboard (expandir + validar), exportar (fases do exportador, RAM, tamanho do pacote), desenhar (exe Rust,
//   tempo por passe da GPU por quadro) e ffmpeg (juntar as partes). Serve para comparar antes/depois de otimizar.
//
//   node tools/medir-tempo.mjs projects/<nome> [--previa] [--quadros N] [--sem-rust] [--raiz <outro kit>] [--json arq.json]
//     --quadros N   desenha só os N primeiros quadros de cada parte (medida rápida; sem ele, o vídeo todo)
//     --sem-rust    só storyboard + exportação
//     --raiz <kit>  mede outro kit (outra versão) com o mesmo projeto: usa o exportador e o exe de lá
//     --json arq    grava o resultado para comparar depois
// Tudo vai para uma pasta temporária (apagada no fim). Os números variam com a carga da máquina: repita e compare.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const aqui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const valor = (n, p) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : p; };
const flag = (n) => args.includes(`--${n}`);
const comValor = ['quadros', 'raiz', 'json'];
const projetoArg = args.find((a, i) => !a.startsWith('--') && !comValor.includes(args[i - 1]?.replace(/^--/, '')));
if (!projetoArg) { console.error('Uso: node tools/medir-tempo.mjs projects/<nome> [--previa] [--quadros N] [--sem-rust] [--raiz <kit>] [--json arq]'); process.exit(1); }
const raiz = path.resolve(valor('raiz', aqui));
const pasta = path.resolve(aqui, projetoArg);
const previa = flag('previa');
const limiteQuadros = valor('quadros') ? Math.max(1, Number(valor('quadros'))) : null;
const lerJSON = (arq, padrao = null) => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return padrao; } };
const seg = (ms) => Math.round(ms) / 1000;
const resultado = { projeto: path.relative(aqui, pasta).replace(/\\/g, '/'), raiz, previa, quadrosPorParte: limiteQuadros, quando: new Date().toISOString(), etapas: {} };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-medir-tempo-'));

try {
  // 1) storyboard: expandir (padroes.js, como o render-rust) e validar (sem corrigir nada)
  const bruto = lerJSON(path.join(pasta, 'storyboard.json'));
  if (!bruto) throw new Error(`não li ${projetoArg}/storyboard.json`);
  const { prepararStoryboard } = await import(pathToFileURL(path.join(raiz, 'engine', 'padroes.js')).href);
  const { decidirEmPartes, acharExe, concatenarPartes } = await import(pathToFileURL(path.join(raiz, 'tools', 'render-rust.mjs')).href);
  let t0 = performance.now();
  const { sb } = prepararStoryboard(bruto, {
    frases: lerJSON(path.join(pasta, 'frases.json'), []), palavras: lerJSON(path.join(pasta, bruto.palavras || 'palavras.json'), []),
    canal: bruto.creditos === false ? null : lerJSON(path.join(raiz, 'config', 'canal.json')),
    lerArquivo: (n) => { try { return fs.readFileSync(path.join(pasta, n), 'utf8'); } catch { return null; } },
  });
  const expandirMs = performance.now() - t0;
  t0 = performance.now();
  const val = spawnSync(process.execPath, [path.join(raiz, 'tools', 'validar.mjs'), path.relative(raiz, pasta), '--json'], { cwd: raiz, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  resultado.etapas.storyboard = { expandirS: seg(expandirMs), validarS: seg(performance.now() - t0), validarOk: val.status === 0, cenas: sb.cenas.length, duracaoS: sb.duracao };

  // 2) exportar (os mesmos argumentos do render-rust; --expose-gc como lá)
  const emPartes = decidirEmPartes(sb, {});
  const saida = path.join(tmp, emPartes ? 'partes' : 'pacote.mmcena');
  t0 = performance.now();
  const exp = spawnSync(process.execPath, ['--expose-gc', path.join(raiz, 'tools', 'exportar-cena.mjs'), pasta, '--binario', ...(emPartes ? ['--em-partes'] : []), ...(previa ? ['--previa'] : []), '--saida', saida],
    { cwd: raiz, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const exportarS = seg(performance.now() - t0);
  if (exp.status !== 0) throw new Error(`exportador saiu ${exp.status}: ${(exp.stderr || exp.stdout || '').slice(-400)}`);
  const linhaFases = (exp.stdout.match(/fasesExportacaoMs: ([^\n]*)/) || [])[1] || '';
  const fases = Object.fromEntries([...linhaFases.matchAll(/(\w+)=([\d.]+)/g)].map(([, k, v]) => [k, Number(v)]));
  const pacotes = emPartes ? (lerJSON(path.join(saida, 'partes.json'))?.partes || []).map((p) => path.join(saida, p.arquivo)) : [saida];
  const tamanhoMB = pacotes.reduce((s, p) => s + (fs.existsSync(p) ? fs.statSync(p).size : 0), 0) / 1048576;
  resultado.etapas.exportar = {
    paredeS: exportarS, fasesMs: fases, emPartes, pacotes: pacotes.length, tamanhoMB: Math.round(tamanhoMB * 10) / 10,
    ramRssMB: Number((exp.stdout.match(/ramRssMB: (\d+)/) || [])[1] || 0), cacheDesempate: (exp.stdout.match(/cacheDesempate: ([^\n]*)/) || [])[1] || null,
  };

  // 3) desenhar (exe Rust, um processo por parte como o render-rust com 1 trabalhador) e 4) ffmpeg (juntar partes)
  if (!flag('sem-rust')) {
    const { exe } = acharExe(raiz);
    const W = Math.round(sb.formato.largura * (previa ? 0.5 : 1)); const H = Math.round(sb.formato.altura * (previa ? 0.5 : 1));
    const passes = {}; let quadros = 0; let paredeMs = 0; let maiorRssMB = 0;
    const mudos = [];
    for (const [i, pacote] of pacotes.entries()) {
      const mudo = path.join(tmp, `mudo-${String(i).padStart(3, '0')}.mp4`);
      const a = ['video', pacote, mudo, String(W), String(H), ...(previa ? ['--previa'] : []), ...(limiteQuadros ? ['--de', '0', '--ate', String(limiteQuadros - 1)] : []), '--encoder', 'libx264'];
      t0 = performance.now();
      // pico de RAM do exe: lido do /proc enquanto roda (só Linux; 0 nos outros)
      const r = await new Promise((ok) => {
        const filho = spawn(exe, a, { cwd: raiz });
        let texto = '';
        filho.stdout.on('data', (d) => { texto += d; }); filho.stderr.on('data', (d) => { texto += d; });
        const monitor = process.platform === 'win32' ? spawn('powershell.exe', ['-NoProfile', '-Command',
          '$p = Get-Process -Id ' + filho.pid + ' -ErrorAction SilentlyContinue; if ($p) { while (!$p.HasExited) { $p.Refresh(); $p.PeakWorkingSet64; Start-Sleep -Milliseconds 250 } }'
        ], { windowsHide: true }) : null;
        monitor?.stdout.on('data', dados => {
          for (const n of String(dados).trim().split(/\s+/)) if (Number(n)) maiorRssMB = Math.max(maiorRssMB, Number(n) / 1048576);
        });
        const vigia = setInterval(() => {
          try { const m = fs.readFileSync(`/proc/${filho.pid}/status`, 'utf8').match(/VmHWM:\s+(\d+)/); if (m) maiorRssMB = Math.max(maiorRssMB, Number(m[1]) / 1024); } catch { /* fora do Linux */ }
        }, 200);
        filho.on('close', (status) => { clearInterval(vigia); ok({ status, texto }); });
      });
      paredeMs += performance.now() - t0;
      if (r.status !== 0) throw new Error(`exe Rust saiu ${r.status} na parte ${i}: ${r.texto.slice(-400)}`);
      mudos.push(mudo);
      const linha = (r.texto.match(/temposPartesMs media\/quadro gpu ([^\n]*)/) || [])[1] || '';
      const n = Number((linha.match(/quadrosComTimestamp=\d+\/(\d+)/) || [])[1] || 0);
      for (const [, k, v] of linha.matchAll(/(\w+)=([\d.]+)(?=\s|$)/g)) passes[k] = (passes[k] || 0) + Number(v) * n;
      quadros += n;
    }
    const porQuadro = Object.fromEntries(Object.entries(passes).map(([k, v]) => [k, Math.round((v / Math.max(1, quadros)) * 10) / 10]));
    resultado.etapas.desenhar = { paredeS: seg(paredeMs), quadros, msPorQuadro: Math.round(paredeMs / Math.max(1, quadros)), passesMsPorQuadro: porQuadro, exeRamPicoMB: Math.round(maiorRssMB) };
    t0 = performance.now();
    if (mudos.length > 1) concatenarPartes(mudos, path.join(tmp, 'lista-concat.txt'), path.join(tmp, 'mudo.mp4'));
    resultado.etapas.ffmpeg = { juntarPartesS: seg(performance.now() - t0), escritaNoPipeMsPorQuadro: porQuadro.escritaFfmpeg ?? null };
  }
} catch (e) {
  console.error(`medir-tempo: ${e.message}`);
  process.exitCode = 1;
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// resumo
const E = resultado.etapas;
const linhas = [`medir-tempo ${resultado.projeto}${previa ? ' (prévia)' : ''}${limiteQuadros ? ` — ${limiteQuadros} quadros por parte` : ''}${raiz !== aqui ? ` — kit ${raiz}` : ''}`];
if (E.storyboard) linhas.push(`  storyboard  expandir ${E.storyboard.expandirS} s · validar ${E.storyboard.validarS} s (${E.storyboard.cenas} cenas, ${E.storyboard.duracaoS} s de vídeo)`);
if (E.exportar) {
  const f = E.exportar.fasesMs;
  linhas.push(`  exportar    ${E.exportar.paredeS} s (preparar ${seg(f.preparar || 0)} · avaliar ${seg(f.avaliar || 0)} · hash ${seg(f.hash || 0)} · binário ${seg(f.binario || 0)}${f.esperaCompressao ? ` · espera compressão ${seg(f.esperaCompressao)}` : ''}) · RAM ${E.exportar.ramRssMB} MB · ${E.exportar.pacotes} pacote(s) ${E.exportar.tamanhoMB} MB${E.exportar.cacheDesempate ? ` · desempate ${E.exportar.cacheDesempate}` : ''}`);
}
if (E.desenhar) {
  const p = E.desenhar.passesMsPorQuadro;
  const nomes = ['sombra', 'cena', 'gbuffer', 'gtao', 'denoise', 'bloom', 'bokeh', 'saida', 'efeitos', '2d', 'leitura'].filter((k) => p[k] !== undefined);
  linhas.push(`  desenhar    ${E.desenhar.paredeS} s · ${E.desenhar.quadros} quadros · ${E.desenhar.msPorQuadro} ms/quadro · RAM do exe ${E.desenhar.exeRamPicoMB} MB`);
  linhas.push(`              GPU ms/quadro: ${nomes.map((k) => `${k} ${p[k]}`).join(' · ')}${p.somaGpu !== undefined ? ` (soma ${p.somaGpu})` : ''}`);
}
if (E.ffmpeg) linhas.push(`  ffmpeg      juntar partes ${E.ffmpeg.juntarPartesS} s · escrita no pipe ${E.ffmpeg.escritaNoPipeMsPorQuadro ?? '?'} ms/quadro (sobreposta ao desenho)`);
console.log(linhas.join('\n'));
if (valor('json')) fs.writeFileSync(path.resolve(valor('json')), `${JSON.stringify(resultado, null, 1)}\n`);
