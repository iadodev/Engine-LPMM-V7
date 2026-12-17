// Autoteste da V7.1 Rust (rust71): carregador do pacote mais rápido no Rust (inflate com tabela + seções e sha256 em
// paralelo) sem mudar nada do que é desenhado. Prova: o mesmo pacote regravado com cada seção crua (sem inflate
// nenhum) e em deflate com outros níveis/estratégias do zlib dá exatamente a mesma leitura no Rust (`conferir`:
// registries, cenas, quadros, matrizes mundo somadas) que o pacote do exportador; com placa de vídeo, o mesmo quadro
// desenhado do pacote cru e do comprimido sai com os mesmos bytes.
// Sem o executável do motor rust (rust/target/release ou MM_RENDER_RUST), pula com aviso.
// Roda sozinho (node tests/v7/rust71.mjs, sai ≠ 0 se falhar) ou por testarRust71V7().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { acharExe } from '../../tools/render-rust.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURE = 'tests/fixtures-rust/texto'; // tem as 5 seções (texturas e camada 2D inclusas) e exporta em ~1 s

// lê cabeçalho + tabela do .mmcena v1 (docs/FORMATO-PACOTE-V1.md) e devolve o conteúdo lógico de cada seção
function lerPacote(buf) {
  if (buf.toString('latin1', 0, 8) !== 'MMCENA\0\0') throw new Error('não é .mmcena');
  const n = buf.readUInt32LE(20);
  const secoes = [];
  for (let i = 0; i < n; i++) {
    const p = 96 + i * 32;
    const tipo = buf.readUInt32LE(p); const desc = buf.readUInt32LE(p + 4);
    const offset = Number(buf.readBigUInt64LE(p + 8)); const tam = Number(buf.readBigUInt64LE(p + 16));
    const count = buf.readBigUInt64LE(p + 24);
    const bruto = buf.subarray(offset, offset + tam);
    secoes.push({ tipo, count, comprimida: desc !== 0, dados: desc ? zlib.inflateRawSync(bruto) : Buffer.from(bruto) });
  }
  return secoes;
}

// regrava o pacote com outra codificação por seção (mesmo conteúdo lógico); comprimir(dados) → Buffer ou null (crua)
function regravar(secoes, comprimir) {
  const manifesto = JSON.parse(secoes.find((s) => s.tipo === 1).dados.toString('utf8'));
  const logicas = secoes.filter((s) => s.tipo !== 1).map((s) => {
    const c = comprimir(s.dados);
    return { ...s, arquivo: c && c.length < s.dados.length ? c : s.dados, desc: c && c.length < s.dados.length ? s.dados.length : 0 };
  });
  manifesto.secoes = manifesto.secoes.map((e) => {
    const s = logicas.find((x) => x.tipo === e.tipo);
    if (!s) return e;
    const { codificacao, tamanhoArquivo, ...resto } = e;
    return s.desc ? { ...resto, codificacao: 'deflate-cru', tamanhoArquivo: s.arquivo.length } : resto;
  });
  const mBuf = Buffer.from(`${JSON.stringify(manifesto)}\n`, 'utf8');
  const mc = comprimir(mBuf);
  const todas = [
    { tipo: 1, count: 1n, arquivo: mc && mc.length < mBuf.length ? mc : mBuf, desc: mc && mc.length < mBuf.length ? mBuf.length : 0 },
    ...logicas,
  ];
  const al8 = (x) => Math.ceil(x / 8) * 8;
  let cursor = al8(96 + todas.length * 32);
  for (const s of todas) { s.offset = cursor; cursor = al8(cursor + s.arquivo.length); }
  const ultima = todas[todas.length - 1];
  const buf = Buffer.alloc(ultima.offset + ultima.arquivo.length);
  buf.write('MMCENA\0\0', 0, 'latin1');
  buf.writeUInt32LE(1, 8); buf.writeUInt32LE(96, 12);
  buf.writeUInt32LE(todas.some((s) => s.desc) ? 1 : 0, 16);
  buf.writeUInt32LE(todas.length, 20);
  buf.writeBigUInt64LE(BigInt(todas[0].offset), 24); buf.writeBigUInt64LE(BigInt(todas[0].arquivo.length), 32);
  todas.forEach((s, i) => {
    const p = 96 + i * 32;
    buf.writeUInt32LE(s.tipo, p); buf.writeUInt32LE(s.desc, p + 4);
    buf.writeBigUInt64LE(BigInt(s.offset), p + 8); buf.writeBigUInt64LE(BigInt(s.arquivo.length), p + 16);
    buf.writeBigUInt64LE(BigInt(s.count), p + 24);
    s.arquivo.copy(buf, s.offset);
  });
  createHash('sha256').update(buf.subarray(96)).digest().copy(buf, 48);
  return buf;
}

// leitura do Rust sem o que depende da codificação (caminho, offsets/tamanho no arquivo, tempo)
// (o manifesto regravado anota outro tamanho no arquivo, então o sha do conteúdo dele fica de fora)
const leituraRust = (saida) => saida.split('\n').filter((l) => l && !/^pacote:|^\s*secao |^cargaMs=|^conteudoSecao tipo=1 /.test(l)).join('\n');
const shaSecoesRust = (saida) => Object.fromEntries([...saida.matchAll(/^conteudoSecao tipo=(\d+) sha256=([0-9a-f]{64})$/gm)].map((m) => [Number(m[1]), m[2]]));
// tamanho lógico das seções de dados (o manifesto muda de tamanho: ele anota o tamanho de cada seção no arquivo)
const tamanhosRust = (saida) => [...saida.matchAll(/secao tipo=(\d+) offset=\d+ tamanho=(\d+)/g)].filter((m) => m[1] !== '1').map((m) => `${m[1]}:${m[2]}`).sort().join(' ');

export async function testarRust71V7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  let exe;
  try { exe = acharExe(raiz).exe; } catch {
    console.log('  aviso rust71: sem o executável do motor rust (compile com COMPILAR-RUST); teste pulado');
    return falhas;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-rust71-'));
  try {
    const original = path.join(dir, 'original.mmcena');
    const exp = spawnSync(process.execPath, [path.join(raiz, 'tools/exportar-cena.mjs'), FIXTURE, '--binario', '--saida', original], { cwd: raiz, encoding: 'utf8' });
    if (exp.status !== 0) { falhas.push(`exportar-cena saiu ${exp.status}: ${(exp.stderr || exp.stdout || '').slice(-300)}`); return falhas; }
    const secoes = lerPacote(fs.readFileSync(original));
    exige(secoes.filter((s) => s.comprimida).length >= 4, `pacote do exportador com poucas seções comprimidas (${secoes.filter((s) => s.comprimida).length})`);
    const conferir = (arq) => spawnSync(exe, ['conferir', arq], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const base = conferir(original);
    if (base.status !== 0) { falhas.push(`conferir no pacote do exportador saiu ${base.status}: ${(base.stderr || '').slice(-300)}`); return falhas; }
    exige(/somaMatrizesMundo=[0-9a-f]{64}/.test(base.stdout), 'conferir sem somaMatrizesMundo');
    // conteúdo de cada seção inflado pelo Rust = inflado pelo zlib do Node, byte a byte (sha256)
    const shaRust = shaSecoesRust(base.stdout);
    for (const sec of secoes) {
      const shaNode = createHash('sha256').update(sec.dados).digest('hex');
      exige(shaRust[sec.tipo] === shaNode, `seção ${sec.tipo}: conteúdo inflado pelo Rust difere do zlib do Node (${shaRust[sec.tipo]?.slice(0, 12)} x ${shaNode.slice(0, 12)})`);
    }
    const { Z_FIXED, Z_HUFFMAN_ONLY, Z_RLE, Z_FILTERED } = zlib.constants;
    const variantes = {
      crua: () => null, // nada passa pelo inflate: é a leitura de referência
      nivel1: (d) => zlib.deflateRawSync(d, { level: 1 }),
      nivel9: (d) => zlib.deflateRawSync(d, { level: 9 }),
      fixo: (d) => zlib.deflateRawSync(d, { strategy: Z_FIXED }),
      soHuffman: (d) => zlib.deflateRawSync(d, { strategy: Z_HUFFMAN_ONLY }),
      rle: (d) => zlib.deflateRawSync(d, { strategy: Z_RLE }),
      filtrado: (d) => zlib.deflateRawSync(d, { level: 7, strategy: Z_FILTERED, memLevel: 3, windowBits: 10 }),
    };
    for (const [nome, comprimir] of Object.entries(variantes)) {
      const arq = path.join(dir, `${nome}.mmcena`);
      fs.writeFileSync(arq, regravar(secoes, comprimir));
      const r = conferir(arq);
      if (r.status !== 0) { falhas.push(`pacote ${nome}: conferir saiu ${r.status}: ${(r.stderr || '').trim().slice(-200)}`); continue; }
      exige(leituraRust(r.stdout) === leituraRust(base.stdout), `pacote ${nome}: leitura do Rust diferente da do pacote do exportador`);
      exige(tamanhosRust(r.stdout) === tamanhosRust(base.stdout), `pacote ${nome}: tamanho lógico das seções diferente (${tamanhosRust(r.stdout)} x ${tamanhosRust(base.stdout)})`);
    }
    // pacote corrompido continua recusado (sha256 conferido em paralelo agora)
    {
      const ruim = fs.readFileSync(original); ruim[ruim.length - 3] ^= 0xff;
      const arq = path.join(dir, 'corrompido.mmcena'); fs.writeFileSync(arq, ruim);
      const r = conferir(arq);
      exige(r.status === 1 && /sha256/.test(r.stderr), `pacote corrompido não foi recusado pelo sha256 (saiu ${r.status}: ${(r.stderr || '').trim()})`);
    }
    // com placa de vídeo: o mesmo quadro do pacote cru e do comprimido sai byte a byte igual
    {
      const bmp = (arq, saida) => spawnSync(exe, ['desenhar', arq, '0', '0', saida, '270', '480'], { encoding: 'utf8' });
      const a = bmp(original, path.join(dir, 'a.bmp'));
      if (a.status !== 0 && /placa de video|adapter/i.test(`${a.stderr}`)) console.log('  aviso rust71: sem placa de vídeo aqui; comparação de quadro desenhado pulada (a leitura do pacote foi comparada)');
      else {
        const b = bmp(path.join(dir, 'crua.mmcena'), path.join(dir, 'b.bmp'));
        exige(a.status === 0 && b.status === 0, `desenhar falhou (${a.status}/${b.status}): ${(a.stderr || b.stderr || '').trim().slice(-200)}`);
        if (a.status === 0 && b.status === 0) exige(fs.readFileSync(path.join(dir, 'a.bmp')).equals(fs.readFileSync(path.join(dir, 'b.bmp'))), 'quadro do pacote comprimido difere do pacote cru');
      }
    }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarRust71V7();
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('V7.1 rust (carregador rápido): tudo certo');
}
