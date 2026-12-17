// Autoteste da V7.2 (vidro e reflexos do motor rust): a convenção de material que o exportador e o Rust combinam.
// Confere: o exportador leva transmission/ior/thickness (MeshPhysicalMaterial) e userData.vidro/reflexo só com
// "versao": 7; o Rust reconhece o vidro só na V7 (fn vidro_do_material, blend pré-multiplicado, sem sombra) e o SSR
// só na V7 + ultra; e, de ponta a ponta, um projeto V7 mínimo com uma peça "vidro" sai no pacote como o Rust espera
// (nó de nome "vidro", material transparente com a opacidade da peça e sem escrita de profundidade).
// Roda sozinho (node tests/v7/vidro72.mjs, sai ≠ 0 se falhar) ou por testarVidro72V7().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8');

// projeto mínimo: uma caixa de vidro (opacidade 0,2) num piso, uma cena de 2 s
function projetoMinimo(versao) {
  return {
    versao, titulo: 'teste vidro', musica: 'calmo', ambiente: { fundo: 'campo', horario: 'dia' },
    objetosNovos: [{
      id: 't72_teste_vidro', nome: 'Teste vidro', categoria: 'casas', descricao: 'autoteste V7.2', cores: { principal: '#cccccc' },
      pecas: [
        { forma: 'caixa', tam: [2, 0.1, 2], pos: [0, 0, 0], cor: '#555555' },
        { forma: 'caixa', tam: [1.6, 1.2, 0.04], pos: [0, 0.1, 0], cor: '#aaddff', opacidade: 0.2, nome: 'vidro' },
      ],
    }],
    cenas: [{ frases: [1], diretor: false, vida: false, objetos: [{ id: 'v', asset: 't72_teste_vidro', pos: [0, 0] }], camera: { alvo: 'v', plano: 'geral' } }],
  };
}

function exportar(versao, falhas) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-vidro72-'));
  try {
    fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(projetoMinimo(versao)));
    fs.writeFileSync(path.join(dir, 'frases.json'), JSON.stringify([{ n: 1, texto: 'Vidro.', inicio: 0, fim: 2 }]));
    fs.writeFileSync(path.join(dir, 'palavras.json'), JSON.stringify([{ palavra: 'Vidro.', inicio: 0.1, fim: 1.9 }]));
    const saida = path.join(dir, 'pacote.json');
    const r = spawnSync(process.execPath, [path.join(raiz, 'tools/exportar-cena.mjs'), dir, '--tempos', '1', '--saida', saida], { encoding: 'utf8', timeout: 120000 });
    if (r.status !== 0 || !fs.existsSync(saida)) { falhas.push(`exportar V${versao} falhou: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-2).join(' | ')}`); return null; }
    return JSON.parse(fs.readFileSync(saida, 'utf8'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

export async function testarVidro72V7() {
  const falhas = [];
  try {
    // 1) exportador: chaves do MeshPhysicalMaterial e userData do vidro só na V7
    const exp = ler('tools/exportar-cena.mjs');
    const chaves = exp.match(/const CHAVES_ESCALAR = \[([\s\S]*?)\];/)?.[1] || '';
    for (const k of ['transmission', 'ior', 'thickness']) if (!chaves.includes(`'${k}'`)) falhas.push(`exportador: CHAVES_ESCALAR sem '${k}'`);
    if (!/const udVidroV7 = \(mat\) => \(sb\.versao >= 7/.test(exp)) falhas.push('exportador: userData.vidro/reflexo não está preso a "versao" >= 7');
    if (!/desc\.vidro = /.test(exp) || !/desc\.reflexo = /.test(exp)) falhas.push('exportador: material sem desc.vidro/desc.reflexo');

    // 2) Rust: vidro e SSR presos à V7 (V1–V6 desenham igual)
    const des = ler('rust/src/desenho.rs');
    if (!des.includes('fn vidro_do_material(')) falhas.push('rust: falta fn vidro_do_material');
    if (!/let vidro = if v7 && /.test(des)) falhas.push('rust: vidro não depende de v7');
    if (!des.includes('PREMULTIPLIED_ALPHA_BLENDING')) falhas.push('rust: vidro sem blend pré-multiplicado');
    if (!des.includes('"vidrov6"')) falhas.push('rust: o vidroV6 opaco das fachadas deixou de ser excluído');
    const pos = ler('rust/src/pos.rs');
    if (!pos.includes('SHADER_SSR')) falhas.push('rust: falta o SHADER_SSR');
    if (!/let ssr = qualidade == "maxima"[\s\S]{0,240}versao[\s\S]{0,80}>= 7/.test(pos)) falhas.push('rust: SSR não está preso a qualidade maxima + "versao" 7');
    if (!pos.includes('MM_RUST_SSR')) falhas.push('rust: SSR sem o desligamento MM_RUST_SSR=0');

    // 3) ponta a ponta: peça "vidro" sai como o Rust espera
    const p = exportar(7, falhas);
    if (p) {
      if (p.storyboard?.versao !== 7) falhas.push(`pacote V7 com storyboard.versao ${p.storyboard?.versao}`);
      const a = p.amostras?.[0];
      const no = a?.nos?.find((n) => n.nome === 'vidro');
      if (!no) falhas.push('pacote V7 sem o nó "vidro"');
      else {
        const m = a.materiais?.find((x) => x.hash === no.materiais?.[0]);
        if (!m) falhas.push('nó "vidro" sem material no pacote');
        else {
          if (!m.transparent) falhas.push('material do vidro não é transparente');
          if (Math.abs((m.opacity ?? 1) - 0.2) > 1e-6) falhas.push(`opacidade do vidro ${m.opacity} (esperado 0,2)`);
          if (m.depthWrite !== false) falhas.push('vidro escrevendo profundidade');
        }
      }
    }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarVidro72V7();
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('vidro da V7.2: tudo certo');
}
