// Um comando só: valida (e corrige o mecânico) → inspetor 3D (confere e conserta) → renderiza → capa → legendas → resumo curto.
//   node tools/video.mjs projects/<nome>            → vídeo final 1080×1920 + capa + legendas.srt
//   node tools/video.mjs projects/<nome> --previa   → só a prévia rápida (480×854)
//   motor padrão: Rust, sem Chrome (tools/render-rust.mjs). --motor js → motor JS/Chrome (reserva).
//                  Sem --motor e com opção que o Rust não sabe (ex.: --corrigir), vai pelo JS sozinho.
//   --detalhes → mostra tudo (avisos, correções, progresso). Sem ele: poucas linhas; o resto vai para render/relatorio.json.
//   opções extras passam para o render (ex.: --corrigir)

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { etapa } from './etapas.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// --motor sai dos argumentos antes de tudo (o valor não pode ser confundido
// com o projeto); sem ele, motor = rust (padrão desde 2026-12-07).
let motor = 'rust';
let motorEscolhido = false;
const args = [];
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--motor' || a.startsWith('--motor=')) {
    motorEscolhido = true;
    motor = a === '--motor' ? process.argv[++i] : a.slice('--motor='.length);
    if (!motor || motor.startsWith('--')) { console.error('--motor pede um valor: --motor rust (padrão) ou --motor js (reserva).'); process.exit(2); }
  } else args.push(a);
}
if (motor !== 'js' && motor !== 'rust') { console.error(`--motor inválido: "${motor}". Use --motor rust (padrão, sem a opção) ou --motor js (reserva).`); process.exit(2); }
const projeto = args.find((a,i) => !a.startsWith('--') && !['--perfil','--qualidade','--trabalhadores','--encoder'].includes(args[i-1]));
if (!projeto) { console.error('Uso: node tools/video.mjs projects/<nome> [--previa] [--detalhes]'); process.exit(1); }
const extras = args.filter((a) => a !== projeto);
// padrão rust: opção que o motor rust ainda não sabe (ex.: --corrigir) cai no JS em vez de parar
if (!motorEscolhido) {
  const { analisarArgs } = await import('./render-rust.mjs');
  try { analisarArgs([projeto, ...extras]); } catch { motor = 'js'; console.log('Opção sem suporte no motor rust: usando o motor js (reserva).'); }
}
const detalhes = extras.includes('--detalhes');
const aoVivo = detalhes || process.stdout.isTTY || process.env.MM_ETAPAS === '1'; // terminal, Render Studio ou pedido explícito
const rodar = (script, a, mostrar = false) => {
  const r = spawnSync(process.execPath, [path.join(raiz, 'tools', script), projeto, ...a], { cwd: raiz, encoding: 'utf8', stdio: mostrar ? ['ignore', 'inherit', 'inherit'] : 'pipe', maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, saida: `${r.stdout || ''}${r.stderr || ''}` };
};
const dir = `${projeto.replace(/\\/g, '/').replace(/\/$/, '')}/render`;
fs.mkdirSync(path.join(raiz, dir), { recursive: true });
const rel = { projeto, quando: new Date().toISOString(), previa: extras.includes('--previa') };
const gravar = () => fs.writeFileSync(path.join(raiz, dir, 'relatorio.json'), JSON.stringify(rel, null, 1));
const limpar = (t) => t.split(/\r?\n/).map((l) => l.replace(/^.*\r/, '').trimEnd()).filter((l) => l && !/^@@etapa /.test(l));
const ate = (l, n) => (l.length > n ? [...l.slice(0, n), `... e mais ${l.length - n} (render/relatorio.json)`] : l);

etapa('validando', 'conferindo o storyboard');
const v = rodar('validar.mjs', ['--corrigir', '--json']);
const jl = limpar(v.saida).reverse().find((l) => l.startsWith('{'));
let val = null;
try { val = JSON.parse(jl); } catch { val = null; }
rel.validacao = val || { ok: v.ok, saida: limpar(v.saida) };
if (!v.ok || (val && !val.ok)) {
  gravar();
  const erros = val?.erros?.length ? val.erros : limpar(v.saida);
  console.log(ate(erros.map((e) => `✗ ${e}`), detalhes ? 999 : 8).join('\n'));
  console.log('Pare: corrija o que está acima (npm run ajuda -- <tópico> explica cada campo).');
  process.exit(1);
}
const corr = val?.correcoes || [];
const sug = val?.avisos || [];
if (detalhes) { for (const c of corr) console.log(`✓ corrigido: ${c}`); for (const a of sug) console.log(`• ${a}`); }
// V7: objetos criados para este vídeo ("objetosNovos") ficam guardados na biblioteca para os próximos
{
  const { guardarNaBiblioteca } = await import('./biblioteca.mjs');
  try {
    const b = await guardarNaBiblioteca(projeto);
    rel.biblioteca = b;
    if (b.novos.length || b.atualizados.length) console.log(`Biblioteca: ${[...b.novos.map((id) => `+ ${id}`), ...b.atualizados.map((id) => `~ ${id}`)].join(', ')} (assets/biblioteca)`);
  } catch (e) { rel.biblioteca = { erro: String(e.message || e) }; }
}

// Etapa 14 da V5 Rust: com --motor rust, depois da mesma validação acima, o
// caminho desvia para tools/render-rust.mjs (exportador sem navegador + exe
// Rust + áudio/legendas/capa reaproveitados), sem Chrome. Folha e inspetor
// rodam lá dentro sem Chrome (tools/folha-rust.mjs).
if (motor === 'rust') {
  const previaRust = extras.includes('--previa');
  rel.motor = 'rust';
  etapa('renderizando', previaRust ? 'prévia (motor rust)' : 'vídeo final (motor rust)');
  const r = rodar('render-rust.mjs', extras, aoVivo);
  rel.render = { ok: r.ok, saida: aoVivo ? undefined : limpar(r.saida) };
  gravar();
  if (!r.ok) { if (!aoVivo) console.log(limpar(r.saida).slice(-6).join('\n')); console.log('O render rust falhou (detalhes em render/relatorio.json).'); process.exit(1); }
  const prontoRust = limpar(r.saida).find((l) => l.startsWith('Pronto:'));
  if (prontoRust && !aoVivo) console.log(prontoRust);
  const fasesRust = limpar(r.saida).find((l) => l.startsWith('fasesSegundos:'));
  if (fasesRust && !aoVivo) console.log(fasesRust);
  const tem = (n) => fs.existsSync(path.join(raiz, dir, n));
  let inspRust = null;
  try { inspRust = JSON.parse(fs.readFileSync(path.join(raiz, dir, 'inspecao.json'), 'utf8')); } catch { inspRust = null; }
  rel.conferencia = {
    ok: !!inspRust,
    suspeitos: (inspRust?.problemas || []).map((p) => `cena ${p.cena} (${Number(p.t).toFixed(1)}s): ${p.msg}`),
    nota: inspRust?.nota,
  };
  gravar();
  const abrirRust = !inspRust ? '' : inspRust.imagensParaAbrir ? ` · abra só ${dir}/folha-problemas.jpg (${inspRust.imagensParaAbrir} imagem(ns))` : ' · inspeção: 0 imagens para abrir';
  console.log(`${previaRust ? 'Prévia' : 'Vídeo'}: ${dir}/${previaRust ? 'previa.mp4' : 'video.mp4'}${!previaRust && tem('capa.png') ? ` · capa: ${dir}/capa.png` : ''}${!previaRust && tem('legendas.srt') ? ` · legendas: ${dir}/legendas.srt` : ''} · motor rust (sem Chrome)`);
  console.log(`Validação ok${corr.length ? ` (${corr.length} correção(ões) automáticas)` : ''}${sug.length ? ` · ${sug.length} sugestão(ões)` : ''}${abrirRust}${rel.conferencia.suspeitos.length ? ` · ${rel.conferencia.suspeitos.length} suspeito(s) em ${dir}/inspecao.json` : ''}`);
  console.log(`Relatório completo: ${dir}/relatorio.json${detalhes ? '' : ' (ou rode com --detalhes)'}`);
  process.exit(0);
}

// V5: o inspetor confere cada cena em 3D, conserta o mecânico (render/storyboard.antes-inspetor.json guarda o anterior)
// e, se consertou algo, confere de novo. Só os quadros suspeitos vão para folha-problemas.jpg.
etapa('validando', 'conferindo os quadros (inspetor)');
const arqInsp = path.join(raiz, dir, 'inspecao.json');
const lerInsp = () => { try { return JSON.parse(fs.readFileSync(arqInsp, 'utf8')); } catch { return null; } };
fs.rmSync(arqInsp, { force: true });
let conf = rodar('render.mjs', ['--conferir', '--corrigir']);
const consertos = (conf.ok && lerInsp()?.corrigidos) || [];
if (consertos.length) { etapa('validando', 'conferindo de novo depois dos consertos'); conf = rodar('render.mjs', ['--conferir']); }
const insp = conf.ok ? lerInsp() : null;
const suspeitos = (conf.saida.match(/^- .*/gm) || []).map((l) => l.slice(2));
rel.conferencia = { ok: conf.ok, suspeitos, consertos, saida: detalhes ? limpar(conf.saida) : undefined };
for (const c of ate(consertos, detalhes ? 999 : 3)) console.log(`✓ inspetor: ${c}`);
for (const s of ate(suspeitos, detalhes ? 999 : 5)) console.log(`! ${s}`);
if (!conf.ok) console.log(`! conferência dos quadros falhou (sem folha): ${limpar(conf.saida).slice(-1)[0] || '?'}`);

const previa = rel.previa;
etapa('renderizando', previa ? 'prévia' : 'vídeo final');
const r = rodar('render.mjs', extras, aoVivo);
rel.render = { ok: r.ok, saida: aoVivo ? undefined : limpar(r.saida) };
if (!r.ok) { gravar(); if (!aoVivo) console.log(limpar(r.saida).slice(-6).join('\n')); console.log('O render falhou (detalhes em render/relatorio.json).'); process.exit(1); }
const pronto = limpar(r.saida).find((l) => l.startsWith('Pronto:'));
const orcamento = limpar(r.saida).find((l) => l.startsWith('Orçamento'));
if (!previa) {
  const sb = JSON.parse(fs.readFileSync(path.join(raiz, projeto, 'storyboard.json'), 'utf8'));
  etapa('finalizando', 'gerando a capa');
  const capa = rodar('render.mjs', ['--capa', String(sb.capa ?? 1.2)]);
  rel.capa = { ok: capa.ok, saida: limpar(capa.saida) };
  if (!capa.ok) { gravar(); console.log(limpar(capa.saida).slice(-4).join('\n')); console.log('A capa falhou (o vídeo foi gerado).'); process.exit(1); }
}
gravar();
if (pronto && !aoVivo) console.log(pronto);
if (orcamento && !aoVivo) console.log(orcamento);
console.log(`${previa ? 'Prévia' : 'Vídeo'}: ${dir}/${previa ? 'previa.mp4' : 'video.mp4'}${previa ? '' : ` · capa: ${dir}/capa.png · legendas: ${dir}/legendas.srt`}`);
const abrir = !insp ? (conf.ok ? ` · folha: ${dir}/folha.jpg` : '') : insp.imagensParaAbrir ? ` · abra só ${dir}/folha-problemas.jpg (${insp.imagensParaAbrir} imagem(ns))` : ' · inspeção: 0 imagens para abrir';
console.log(`Validação ok${corr.length ? ` (${corr.length} correção(ões) automáticas)` : ''}${sug.length ? ` · ${sug.length} sugestão(ões)` : ''}${abrir}${suspeitos.length ? ` · ${suspeitos.length} suspeito(s) acima` : ''}`);
console.log(`Relatório completo: ${dir}/relatorio.json${detalhes ? '' : ' (ou rode com --detalhes)'}`);
