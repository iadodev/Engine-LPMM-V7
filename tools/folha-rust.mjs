// Folha de quadros + inspetor no motor Rust, sem Chrome (fecha a lacuna do
// --motor rust, que pulava folha/folha-problemas/inspetor).
//
// Reaproveita o fluxo JS (tools/render.mjs --conferir) onde dá sem navegador:
// - mesmos tempos por cena (início + meio), mesmo tamanho de folha
//   (270x480 por cena, até 6 colunas, número da cena desenhado pelo ffmpeg);
// - quadros desenhados pelo exe Rust (`desenhar-varios`, BMP 270x480 —
//   o tamanho final do ladrilho; antes 540x960 reduzido pelo ffmpeg) em
//   vez de screenshot do Chrome, um processo por pacote (antes um por
//   quadro, cada um pagando carga+GPU+pipelines: folha de 21-39 s no
//   exemplo-v5), com ate `trabalhadores` lotes em paralelo;
//   ladrilhamento com o mesmo filtro do ffmpeg;
// - medições de pixel iguais às do render.mjs (tela uniforme/escura) e
//   cena parada por diferença de pixels entre os dois tempos;
// - texto/elemento fora da área segura e por cima da legenda: conferidos
//   na camada 2D do manifesto do pacote (cenas[].camada2d), que é a mesma
//   lista que o Rust desenha — sem precisar do DOM;
// - objeto citado na fala e ausente: mesma regra do inspetor JS
//   (engine/inspetor.js citadosAusentes + diretor.objetosDoTexto), com os
//   assets da cena vindos do storyboard expandido.
// A V7 traz recorte, costas e apoio por amostragem no quadro do meio.
// A câmera dentro de objeto ainda depende da cena 3D no navegador.
// Aqui o deslocamento da câmera conta como movimento.
//
// Saídas (iguais às do fluxo JS): render/folha.jpg,
// render/folha-problemas.jpg (só se há suspeitos) e render/inspecao.json.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

export const FOLHA_LARGURA = 270;
export const FOLHA_ALTURA = 480;

// tempos conferidos por cena (os mesmos do render.mjs --conferir)
export function temposDaCena(cena) {
  return [cena.inicio + Math.min(0.4, (cena.fim - cena.inicio) * 0.15), (cena.inicio + cena.fim) / 2];
}

// BMP 24 bits (o que o exe Rust escreve) -> pixels RGBA de cima p/ baixo
export function lerBmp(buf) {
  if (buf.length < 54 || buf.toString('latin1', 0, 2) !== 'BM') throw new Error('não é um BMP');
  const inicio = buf.readUInt32LE(10);
  const largura = buf.readInt32LE(18);
  const alturaBruta = buf.readInt32LE(22);
  const bpp = buf.readUInt16LE(28);
  if (bpp !== 24 || largura <= 0 || alturaBruta === 0) throw new Error(`BMP inesperado (${largura}x${alturaBruta}, ${bpp} bpp)`);
  const altura = Math.abs(alturaBruta);
  const deBaixo = alturaBruta > 0;
  const linhaBytes = Math.ceil((largura * 3) / 4) * 4;
  const pixels = new Uint8ClampedArray(largura * altura * 4);
  for (let y = 0; y < altura; y++) {
    const linha = deBaixo ? altura - 1 - y : y;
    const base = inicio + linha * linhaBytes;
    for (let x = 0; x < largura; x++) {
      const i = base + x * 3;
      const o = (y * largura + x) * 4;
      pixels[o] = buf[i + 2];
      pixels[o + 1] = buf[i + 1];
      pixels[o + 2] = buf[i];
      pixels[o + 3] = 255;
    }
  }
  return { largura, altura, pixels };
}

// medições do quadro (mesma conta do MEDIR do render.mjs: miniatura 36x64)
export function medirQuadro({ largura, altura, pixels }) {
  const mw = 36;
  const mh = 64;
  let s = 0;
  let s2 = 0;
  let n = 0;
  const hist = new Map();
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const px = Math.min(largura - 1, Math.floor(((x + 0.5) / mw) * largura));
      const py = Math.min(altura - 1, Math.floor(((y + 0.5) / mh) * altura));
      const i = (py * largura + px) * 4;
      const l = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      s += l;
      s2 += l * l;
      n++;
      const k = `${pixels[i] >> 4}-${pixels[i + 1] >> 4}-${pixels[i + 2] >> 4}`;
      hist.set(k, (hist.get(k) || 0) + 1);
    }
  }
  const media = s / n;
  const desvio = Math.sqrt(Math.max(0, s2 / n - media * media));
  const dominante = Math.max(...hist.values()) / n;
  return { media, desvio, dominante };
}

// fração de pixels que mudaram entre dois quadros (miniatura 72x128, como
// o movimento do inspetor JS; aqui sem congelar a câmera — declarado)
export function movimentoQuadros(a, b) {
  const mw = 72;
  const mh = 128;
  const mini = ({ largura, altura, pixels }) => {
    const l = new Float32Array(mw * mh);
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const px = Math.min(largura - 1, Math.floor(((x + 0.5) / mw) * largura));
        const py = Math.min(altura - 1, Math.floor(((y + 0.5) / mh) * altura));
        const i = (py * largura + px) * 4;
        l[y * mw + x] = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      }
    }
    return l;
  };
  const la = mini(a);
  const lb = mini(b);
  let mudou = 0;
  for (let i = 0; i < la.length; i++) if (Math.abs(la[i] - lb[i]) > 14) mudou++;
  return mudou / la.length;
}

const PAPEIS_TEXTO_ELEMENTO = new Set([
  'texto', 'etiqueta', 'contador', 'balao', 'lista', 'grafico',
  'seta', 'icone', 'cota', 'seta_curva', 'janela_rotulo',
]);

// caixa de um elemento 2D (imagem/retângulo têm x/y/largura/altura;
// linha/polígono têm pontos; círculo tem centro+raio)
export function caixaElemento2d(el) {
  if (el.forma === 'circulo') {
    return { x0: el.x - el.raio, y0: el.y - el.raio, x1: el.x + el.raio, y1: el.y + el.raio };
  }
  if (Array.isArray(el.pontos) && el.pontos.length) {
    const xs = el.pontos.map((p) => p[0]);
    const ys = el.pontos.map((p) => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  if (typeof el.x === 'number' && typeof el.largura === 'number') {
    return { x0: el.x, y0: el.y, x1: el.x + el.largura, y1: el.y + el.altura };
  }
  return null;
}

// achados da camada 2D de um quadro: fora da área segura + sobre a legenda
// (mesmas regras/mensagens do render.mjs e do inspetor JS)
export function achadosCamada2d(elementos, W, H) {
  const achados = [];
  const caixas = elementos
    .filter((el) => PAPEIS_TEXTO_ELEMENTO.has(el.papel) && el.opacidade >= 0.05)
    .map((el) => ({ el, caixa: caixaElemento2d(el) }))
    .filter((x) => x.caixa && x.caixa.x1 > x.caixa.x0);
  const fora = caixas.filter(({ caixa }) => caixa.y0 < H * 0.055 || caixa.y1 > H * 0.84).length;
  if (fora) {
    achados.push({
      tipo: 'fora',
      msg: `${fora} texto(s)/elemento(s) fora da área segura (topo 6% / base 16%) → tire o "pos" do texto ou encurte.`,
    });
  }
  const legenda = elementos.find((el) => el.papel === 'legenda');
  const caixaLegenda = legenda && caixaElemento2d(legenda);
  if (caixaLegenda) {
    for (const { el, caixa } of caixas) {
      const larguraCaixa = caixa.x1 - caixa.x0;
      const alturaCaixa = caixa.y1 - caixa.y0;
      if (larguraCaixa > W * 0.9 && alturaCaixa > H * 0.5) continue;
      const sob = Math.min(caixa.y1, caixaLegenda.y1) - Math.max(caixa.y0, caixaLegenda.y0);
      const lado = Math.min(caixa.x1, caixaLegenda.x1) - Math.max(caixa.x0, caixaLegenda.x0);
      if (sob > Math.min(alturaCaixa * 0.3, H * 0.02) && lado > 4) {
        const txt = String(el.texto || el.papel).replace(/\s+/g, ' ').trim().slice(0, 28);
        achados.push({
          tipo: 'legenda',
          msg: `${el.papel === 'texto' ? 'texto' : 'elemento'} "${txt}" cobre a legenda → tire o "y"/"pos" (ou "y": 0.2).`,
        });
      }
    }
  }
  return achados;
}

const semAcento = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// objeto citado na fala e ausente da cena (regra do inspetor JS; assets da
// cena vêm do storyboard expandido — cenário/vida não contam, como lá)
export async function achadosCitados(cena, palavras) {
  const txt = palavras
    .filter((p) => p.inicio >= cena.inicio - 0.05 && p.inicio < cena.fim)
    .map((p) => p.palavra)
    .join(' ') || cena.nota || '';
  if (!txt || (cena.objetos || []).length) return [];
  const { objetosDoTexto } = await import('../engine/diretor.js');
  const tem = [
    ...(cena.objetos || []),
    ...(cena.personagens || []),
  ].map((o) => String(o.asset || o.preset || ''));
  const achados = [];
  for (const a of objetosDoTexto(txt).slice(0, 2)) {
    const raiz = semAcento(a.termo).split(' ')[0].slice(0, 5);
    if (tem.some((x) => x === a.asset || semAcento(x).includes(raiz))) continue;
    achados.push({
      tipo: 'citado',
      msg: `a fala cita "${a.termo}" e não há ${a.asset} na cena → {"id": "${a.asset}", "asset": "${a.asset}"} (ou uma receita).`,
    });
  }
  return achados;
}

// agrupa os quadros da folha por pacote (em partes: um lote por parte;
// pacote unico: um lote so) preservando a ordem dos trabalhos
export function agruparLotesFolha(trabalhos) {
  const lotes = new Map();
  for (const t of trabalhos) {
    if (!lotes.has(t.pacoteCena)) lotes.set(t.pacoteCena, []);
    lotes.get(t.pacoteCena).push(t);
  }
  return [...lotes.entries()].map(([pacoteCena, itens]) => ({ pacoteCena, itens }));
}

export function argsDesenharVarios(pacoteCena, itens) {
  return ['desenhar-varios', pacoteCena, String(FOLHA_LARGURA), String(FOLHA_ALTURA),
    ...itens.map((t) => `${t.cenaLocal}:${t.quadro}:${t.bmp}`)];
}

// roda um lote no exe; exe antigo sem desenhar-varios (uso, codigo 2)
// cai p/ um `desenhar` por quadro, no tamanho da folha
export function rodarLoteFolha(exe, lote) {
  return new Promise((resolve, reject) => {
    const filho = spawn(exe, argsDesenharVarios(lote.pacoteCena, lote.itens),
      { encoding: 'utf8' });
    let saida = '';
    filho.stdout?.on('data', (d) => { saida += d; });
    filho.stderr?.on('data', (d) => { saida += d; });
    filho.on('error', reject);
    filho.on('close', (status) => {
      if (status === 0) { resolve(); return; }
      if (status === 2 && /uso:|desenhar-varios/.test(saida)) {
        for (const t of lote.itens) {
          const r = spawnSync(exe, ['desenhar', lote.pacoteCena, String(t.cenaLocal),
            String(t.quadro), t.bmp, String(FOLHA_LARGURA), String(FOLHA_ALTURA)],
          { encoding: 'utf8' });
          if (r.status !== 0) {
            reject(new Error(`o exe rust falhou ao desenhar o quadro da folha (cena ${t.i + 1}, código ${r.status ?? '?'}): ${(r.stderr || r.stdout || '').split('\n').filter(Boolean).slice(-2).join(' ')}`));
            return;
          }
        }
        resolve();
        return;
      }
      reject(new Error(`o exe rust falhou ao desenhar a folha (código ${status ?? '?'}): ${saida.split('\n').filter(Boolean).slice(-2).join(' ')}`));
    });
  });
}

// gera folha.jpg + folha-problemas.jpg + inspecao.json desenhando os
// quadros com o exe Rust. quadroDoTempo(sb, t) -> { cena, quadro }.
export async function gerarFolhaEInspecao({
  sb, palavras, exe, pacote, saidaDir, quadroDoTempo, resolverPacote, trabalhadores = 1,
}) {
  const W = sb.formato.largura;
  const H = sb.formato.altura;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'folha-rust-'));
  const achados = [];
  const anotar = (i, t, arq, a) => {
    if (!achados.some((q) => q.cena === i && q.msg === a.msg)) {
      achados.push({ cena: i, t: +t.toFixed(2), ...a, arq });
    }
  };
  // pacote único ou em partes: resolverPacote(cena) -> { pacote, cenaLocal }
  const resolver = resolverPacote || ((ci) => ({ pacote, cenaLocal: ci }));
  // V7.1: fundo vazio medido pelo exportador no quadro do meio (<pacote>.fundo-v7.json; engine/inspetor.js)
  const insp7 = sb.versao >= 7 ? await import('../engine/inspetor.js') : null;
  const fundosV7 = new Map();
  const fundoV7De = (arqPacote) => {
    if (!fundosV7.has(arqPacote)) {
      let f = null;
      try { f = JSON.parse(fs.readFileSync(`${arqPacote}.fundo-v7.json`, 'utf8')); } catch { f = null; }
      fundosV7.set(arqPacote, f);
    }
    return fundosV7.get(arqPacote);
  };
  const manifestos = new Map();
  const manifestoDe = (arqPacote) => {
    if (!manifestos.has(arqPacote)) {
      let m = null;
      try { m = JSON.parse(fs.readFileSync(`${arqPacote}.manifesto.json`, 'utf8')); } catch { m = null; }
      manifestos.set(arqPacote, m);
    }
    return manifestos.get(arqPacote);
  };
  const rodarFfmpeg = (args) => {
    const r = spawnSync('ffmpeg', args, { encoding: 'utf8' });
    if (r.status !== 0) {
      throw new Error(`ffmpeg falhou na folha: ${(r.stderr || '').split('\n').filter(Boolean).slice(-3).join(' ')}`);
    }
  };
  try {
    // 1) coleta os quadros e desenha em lotes por pacote (paralelo ate
    // `trabalhadores`); 2) analisa os BMPs na ordem das cenas
    const trabalhos = [];
    for (const [i, cena] of sb.cenas.entries()) {
      for (const [j, t] of temposDaCena(cena).entries()) {
        const { cena: ci, quadro } = quadroDoTempo(sb, t);
        const { pacote: pacoteCena, cenaLocal } = resolver(ci);
        trabalhos.push({
          i, j, t, quadro, pacoteCena, cenaLocal,
          bmp: path.join(tmp, `cena${String(i + 1).padStart(2, '0')}_${j === 0 ? 'inicio' : 'meio'}.bmp`),
        });
      }
    }
    const lotes = agruparLotesFolha(trabalhos);
    let proximoLote = 0;
    const rodarTrabalhador = async () => {
      while (proximoLote < lotes.length) {
        const lote = lotes[proximoLote++];
        await rodarLoteFolha(exe, lote);
      }
    };
    await Promise.all(Array.from(
      { length: Math.max(1, Math.min(trabalhadores, lotes.length)) },
      () => rodarTrabalhador(),
    ));
    let n = 0;
    for (const [i, cena] of sb.cenas.entries()) {
      const tempos = temposDaCena(cena);
      const arqs = [];
      const quadrosBmp = [];
      for (const [j, t] of tempos.entries()) {
        const trabalho = trabalhos.find((x) => x.i === i && x.j === j);
        const { bmp, quadro, pacoteCena, cenaLocal } = trabalho;
        arqs.push(bmp);
        const quadroBmp = lerBmp(fs.readFileSync(bmp));
        quadrosBmp.push(quadroBmp);
        const m = medirQuadro(quadroBmp);
        const amb = { ...(sb.ambiente || {}), ...(cena.ambiente || {}) };
        const vazio = amb.fundo === 'espaco' ? m.desvio < 3 : m.desvio < 7 || m.dominante > 0.72;
        if (vazio) anotar(i, t, bmp, { tipo: 'vazio', msg: 'tela quase uniforme (câmera dentro de objeto ou nada na frente) → mude "angulo"/"plano" da câmera ou use "geral:<alvo>".' });
        else if (m.media < 38 && amb.horario !== 'noite' && amb.fundo !== 'espaco') anotar(i, t, bmp, { tipo: 'escuro', msg: 'imagem muito escura → "horario": "tarde" ou "luzes" na cena.' });
        const camada = manifestoDe(pacoteCena)?.cenas?.[cenaLocal]?.camada2d;
        const estadoIdx = camada?.quadros?.[quadro];
        const elementos = estadoIdx === null || estadoIdx === undefined ? [] : camada.estados[estadoIdx] || [];
        for (const a of achadosCamada2d(elementos, W, H)) anotar(i, t, bmp, a);
        if (j === tempos.length - 1) fs.copyFileSync(bmp, path.join(tmp, `f${String(n++).padStart(3, '0')}.bmp`));
      }
      for (const a of await achadosCitados(cena, palavras)) anotar(i, tempos[1], arqs[1], a);
      if (insp7) {
        const meio = trabalhos.find((x) => x.i === i && x.j === tempos.length - 1);
        const a = insp7.avisoFundoV7(fundoV7De(meio?.pacoteCena)?.cenas?.[i], { quem: insp7.quemNaFrente(cena, sb.narrador) });
        if (a) anotar(i, tempos[1], arqs[1], a);
        for(const c of fundoV7De(meio?.pacoteCena)?.cenas?.[i]?.geometria || [])anotar(i,tempos[1],arqs[1],c);
        for (const c of insp7.avisosColisaoV7?.(fundoV7De(meio?.pacoteCena)?.cenas?.[i]) || []) anotar(i, tempos[1], arqs[1], c); // V7: personagem atravessando objeto
      }
      const mudou = movimentoQuadros(quadrosBmp[0], quadrosBmp[1]);
      if (mudou < 0.001) {
        anotar(i, tempos[1], arqs[1], {
          tipo: 'parada',
          msg: `nada se mexe na cena (${(mudou * 100).toFixed(2)}% da imagem muda) → use uma receita, fluxo, ação, "funcionar" ou movimento.`,
        });
      }
    }
    // mesmo ladrilhamento do render.mjs (fonte do sistema p/ o drawtext)
    const fonte = ['C:/Windows/Fonts/arial.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf', '/Library/Fonts/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find((f) => fs.existsSync(f));
    const fontArg = fonte ? `fontfile='${fonte.replace(':', '\\:')}':` : '';
    const ladrilhar = (entrada, qtd, rotulo, saida) => {
      const cols = Math.min(6, qtd);
      rodarFfmpeg(['-y', '-loglevel', 'error', '-framerate', '1', '-i', entrada, '-vf',
        `scale=${FOLHA_LARGURA}:${FOLHA_ALTURA},drawtext=${fontArg}text='${rotulo}':x=8:y=8:fontsize=30:fontcolor=yellow:box=1:boxcolor=black@0.7,tile=${cols}x${Math.ceil(qtd / cols)}:padding=4:color=black`,
        '-frames:v', '1', '-q:v', '4', saida]);
    };
    const folha = path.join(saidaDir, 'folha.jpg');
    ladrilhar(path.join(tmp, 'f%03d.bmp'), n, '%{eif\\:n+1\\:d}', folha);
    const arqsP = [...new Set(achados.map((a) => a.arq))];
    const folhaProblemas = path.join(saidaDir, 'folha-problemas.jpg');
    fs.rmSync(folhaProblemas, { force: true });
    for (const [k, a] of arqsP.entries()) {
      const ci = achados.find((x) => x.arq === a).cena;
      rodarFfmpeg(['-y', '-loglevel', 'error', '-i', a, '-vf',
        `scale=${FOLHA_LARGURA}:${FOLHA_ALTURA},drawtext=${fontArg}text='cena ${ci + 1}':x=8:y=8:fontsize=30:fontcolor=yellow:box=1:boxcolor=black@0.7`,
        path.join(tmp, `p${String(k).padStart(3, '0')}.png`)]);
    }
    if (arqsP.length) ladrilhar(path.join(tmp, 'p%03d.png'), arqsP.length, '', folhaProblemas);
    const inspecao = {
      quando: new Date().toISOString(),
      motor: 'rust',
      cenas: sb.cenas.length,
      quadros: sb.cenas.length * 2,
      imagensParaAbrir: arqsP.length,
      problemas: achados.map(({ arq, ...a }) => ({ ...a, cena: a.cena + 1 })),
      corrigidos: [],
      nota: 'inspetor sem Chrome: vazio/escuro/fora da área segura/legenda coberta/parada/citado/fundo vazio e personagem atravessando objeto (V7); principal cortado, costas e apoio por amostragem na V7. Câmera dentro de objeto só no inspetor JS',
    };
    fs.writeFileSync(path.join(saidaDir, 'inspecao.json'), JSON.stringify(inspecao, null, 1));
    return { folha, folhaProblemas: arqsP.length ? folhaProblemas : null, achados, imagensParaAbrir: arqsP.length };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
