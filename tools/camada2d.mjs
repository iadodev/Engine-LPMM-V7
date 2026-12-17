// Camada 2D sem DOM (fecha a lacuna do motor Rust: legendas queimadas,
// rótulos e sobreposições). Réplica de engine/sobreposicao.js +
// engine/legendas.js + engine/efeitos.js + engine/player.css rodando no
// Node: por quadro, devolve a lista de elementos 2D (texto, posição,
// estilo) como primitivas simples p/ o manifesto do pacote .mmcena (campo
// aditivo `camada2d`) e a anotação de efeitos do quadro (campo aditivo
// `efeitos`: filtro/transformação do canvas + câmeras de lupa/janela/tela
// dividida, que o Rust desenha no passe de efeitos):
//
//   { forma: 'imagem',    textura: <hash>, x, y, largura, altura, rotacao, opacidade, papel, texto?, estilo? }
//   { forma: 'retangulo', x, y, largura, altura, raio, rotacao?, cor: [r,g,b,a], opacidade, papel }
//   { forma: 'anel',      x, y, largura, altura, raio, espessura, cor, opacidade, papel }
//   { forma: 'linha',     pontos: [[x,y],...], largura, cor, opacidade, papel }
//   { forma: 'circulo',   x, y, raio, cor, opacidade, papel }
//
// Coordenadas em pixels do quadro exportado (sb.formato); x/y = canto
// superior esquerdo (círculo: centro); rotacao em graus ao redor do centro.
// Escolha simples (documentada em docs/FORMATO-PACOTE-V1.md): o desenho de
// cada elemento (texto com contorno, etiqueta, balão, lista, gráfico,
// ícone/seta SVG, vinheta) é rasterizado aqui com tools/canvas2d.mjs (fonte
// própria do kit) num sprite RGBA deduplicado por hash, que entra no
// registry `texturas`/seção TEXTURAS já existente; o Rust só desenha quads
// texturizados (e retângulos/linhas/círculos com textura branca) por cima
// do 3D, na ordem da lista — a mesma ordem do DOM do player (holofote,
// molduras de lupa/janela, vinheta, linhas-guia, elementos, textos,
// legenda, #fx de flash/fade/círculo/relâmpago, marca/cartão/progresso,
// explosão, confete). Assim o Rust não precisa de fonte nem de layout:
// posição/estilo/escala/opacidade de cada quadro já vêm resolvidos daqui,
// função pura de t (e do tempo visual, nos efeitos de câmera lenta etc.).
//
// Diferenças declaradas vs o DOM: fonte do sistema (canvas2d, registrada em
// fontesTexto), sem letter-spacing, sombra aproximada pelo canvas2d,
// vinheta/holofote/círculo em sprite de 1/4 da resolução (gradiente liso),
// gráfico/lista/contador/legenda "pulo" geram sprite por estado quantizado.

import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { Canvas2D } from './canvas2d.mjs';
import { NUMERO } from '../engine/legendas.js';

const sha = (dados) => createHash('sha256').update(dados).digest('hex');
const r2 = (x) => Math.round(x * 100) / 100 + 0;
const r6 = (x) => Math.round(x * 1e6) / 1e6 + 0;
const PRETO = '#111';
const fmt = (v, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
function abreviar(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return `${fmt(v / 1e9, v / 1e9 < 10 ? 1 : 0)} ${a >= 2e9 ? 'bilhões' : 'bilhão'}`;
  if (a >= 1e6) return `${fmt(v / 1e6, v / 1e6 < 10 ? 1 : 0)} ${a >= 2e6 ? 'milhões' : 'milhão'}`;
  if (a >= 1e4) return `${fmt(v / 1e3, 0)} mil`;
  return fmt(v, 0);
}
const SETA_SIMPLES = (c) => `<polygon points="4,36 56,36 56,12 96,50 56,88 56,64 4,64" fill="${c}" stroke="${PRETO}" stroke-width="7" stroke-linejoin="round"/>`;
const SETA_DUPLA = (c) => `<g transform="translate(108 0) scale(0.9 1)">${SETA_SIMPLES(c)}</g><g transform="translate(92 100) rotate(180) scale(0.9 1)">${SETA_SIMPLES(c)}</g>`;
const SETA_ROT = { direita: 0, baixo: 90, esquerda: 180, cima: 270, horizontal: 0, vertical: 90 };
const EFEITOS_NOMES = ['pretoebranco', 'zoom', 'tremor', 'camera_lenta', 'acelerado', 'congelar', 'holofote', 'explosao', 'confete', 'lupa', 'janela', 'tela_dividida', 'rebobinar'];
// V6 rebobinar: fita VHS igual à de engine/efeitos.js (FAIXAS_VHS, SVG_REBOBINAR, ICONE_REBOBINAR)
const FAIXAS_VHS = [[0.08, 0.31, 46, 0.3], [0.52, 0.47, 18, 0.22], [0.27, 0.73, 30, 0.26], [0.91, 0.59, 10, 0.34]];
const SVG_REBOBINAR = '<polygon points="48,4 48,46 6,25" fill="#fff" stroke="#111" stroke-width="5" stroke-linejoin="round"/><polygon points="94,4 94,46 52,25" fill="#fff" stroke="#111" stroke-width="5" stroke-linejoin="round"/>';
const ICONE_REBOBINAR = { x: 0.5, y: 0.11, largura: 180 };

// Tempo visual da cena (engine/efeitos.js tempoVisualCena): câmera lenta /
// acelerado / congelado / rebobinar mexem na cena e na câmera; áudio,
// legenda, textos e elementos seguem o tempo real. Efeito sem de/ate
// finitos é ignorado aqui (no player viraria NaN e quebraria o quadro
// inteiro); o rebobinar sem "ate" vai até o fim da cena, como no player.
export function tempoVisualEfeitos(def, t) {
  let tv = t;
  for (const f of def.efeitos || []) {
    if (f.tipo === 'rebobinar') {
      const ate = f.ate ?? def.fim;
      if (!Number.isFinite(f.de) || !Number.isFinite(ate) || !(t > f.de)) continue;
      // tv = de − (t − de)·velocidade, nunca antes do início da cena; depois do "ate" segue do ponto rebobinado
      const d = Math.min(t, ate) - f.de;
      tv -= d + Math.min((f.velocidade ?? 3) * d, Math.max(0, tempoVisualEfeitos(def, f.de) - def.inicio));
      continue;
    }
    const vel = f.tipo === 'camera_lenta' ? (f.velocidade ?? 0.35) : f.tipo === 'acelerado' ? (f.velocidade ?? 3) : f.tipo === 'congelar' ? 0 : null;
    if (vel === null || !Number.isFinite(f.de) || !Number.isFinite(f.ate) || t <= f.de) continue;
    tv -= (1 - vel) * (Math.min(t, f.ate) - f.de);
  }
  return tv;
}

// Transição "deslize" (engine/efeitos.js ajustarCamera): ângulo (rad) que
// gira o olhar ao redor do eixo Y na entrada da cena; 0 fora dela.
export function anguloDeslize(def, t, util) {
  const idade = t - def.inicio;
  if (def.transicao !== 'deslize' || idade >= 0.35 || idade < 0) return 0;
  const k = 1 - util.CURVAS.freia(idade / 0.35);
  return k * 0.6 * (def.lado === 'esquerda' ? -1 : 1);
}

export function criarCamada2D({ W, H, sb, palavras, icones, util, projetar, ponto3d, caixaTela, cameraPip, caixaEntidade }) {
  const { clamp, lerp, smooth, popBack, CURVAS, chaves, hash, naTela } = util;
  const u = H / 1920;
  const sprites = new Map(); // hash -> { largura, altura, comprimido }
  const cacheSprite = new Map(); // chave -> { hash, largura, altura }
  const avisos = new Set();

  // ---------- sprites rasterizados (deduplicados por hash dos pixels) ----------
  function sprite(chave, largura, altura, desenhar) {
    const pronto = cacheSprite.get(chave);
    if (pronto) return pronto;
    const w = Math.max(1, Math.ceil(largura));
    const h = Math.max(1, Math.ceil(altura));
    const canvas = new Canvas2D();
    canvas.width = w;
    canvas.height = h;
    desenhar(canvas.getContext('2d'), w, h);
    const pixels = Buffer.from(canvas.pixels.buffer, canvas.pixels.byteOffset, canvas.pixels.byteLength);
    const hash = sha(pixels);
    if (!sprites.has(hash)) {
      sprites.set(hash, { largura: w, altura: h, comprimido: deflateRawSync(pixels, { level: 6 }) });
    }
    const entrada = { hash, largura: w, altura: h };
    cacheSprite.set(chave, entrada);
    return entrada;
  }

  // ---------- texto (medir, quebrar, desenhar com contorno) ----------
  const ctxMedida = new Canvas2D().getContext('2d');
  const fonteCss = (tam, peso = 900) => `${peso} ${tam}px "Arial Black", "Segoe UI Black", Impact, sans-serif`;
  function medir(texto, tam, peso = 900) {
    ctxMedida.font = fonteCss(tam, peso);
    return ctxMedida.measureText(String(texto)).width;
  }
  // quebra em linhas de trechos [{ texto, cor, escala }] respeitando \n e maxLargura
  function quebrar(trechos, maxLargura, tam) {
    const linhas = [[]];
    let larguraLinha = 0;
    const espaco = medir(' ', tam);
    for (const trecho of trechos) {
      const partes = String(trecho.texto).split('\n');
      partes.forEach((parte, pi) => {
        if (pi > 0) { linhas.push([]); larguraLinha = 0; }
        for (const palavra of parte.split(/(\s+)/).filter((p) => p !== '')) {
          if (/^\s+$/.test(palavra)) {
            if (larguraLinha > 0) larguraLinha += espaco;
            continue;
          }
          const wp = medir(palavra, tam);
          if (larguraLinha > 0 && larguraLinha + wp > maxLargura) {
            linhas.push([]);
            larguraLinha = 0;
          }
          linhas[linhas.length - 1].push({ texto: palavra, cor: trecho.cor, escala: trecho.escala });
          larguraLinha += wp + espaco;
        }
      });
    }
    return linhas.filter((l) => l.length);
  }
  const larguraTrechos = (linha, tam) => linha.reduce((s, tr, i) => s + (i ? medir(' ', tam) : 0) + medir(tr.texto, tam), 0);
  function desenharLinhas(ctx, linhas, { x, y, tam, entrelinha = 1.08, cor = '#fff', contorno = null, larguraContorno = 0, alinhamento = 'center', sombra = false, peso = 900 }) {
    ctx.font = fonteCss(tam, peso);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    linhas.forEach((linha, li) => {
      const total = larguraTrechos(linha, tam);
      let cx = alinhamento === 'center' ? x - total / 2 : alinhamento === 'right' ? x - total : x;
      const base = y + li * tam * entrelinha + tam * 0.82;
      for (const tr of linha) {
        const wp = medir(tr.texto, tam);
        ctx.save();
        if (sombra) { ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 7 * u; ctx.shadowOffsetY = 5 * u; }
        if (tr.escala && tr.escala !== 1) {
          ctx.translate(cx + wp / 2, base - tam * 0.35);
          ctx.scale(tr.escala, tr.escala);
          ctx.translate(-(cx + wp / 2), -(base - tam * 0.35));
        }
        if (contorno && larguraContorno > 0) {
          ctx.strokeStyle = contorno;
          ctx.lineWidth = larguraContorno;
          ctx.lineJoin = 'round';
          ctx.strokeText(tr.texto, cx, base);
        }
        ctx.fillStyle = tr.cor || cor;
        ctx.fillText(tr.texto, cx, base);
        ctx.restore();
        cx += wp + medir(' ', tam);
      }
    });
  }
  // sprite de texto simples (com fundo/borda opcionais); devolve também o
  // deslocamento do canto do sprite em relação ao centro do elemento
  function spriteTexto(op) {
    const {
      texto, tam, cor = '#fff', contorno = '#000', larguraContorno = 8 * u,
      maxLargura = W * 0.82, entrelinha = 1.08, fundo = null, borda = null,
      larguraBorda = 6 * u, raio = 0, padding = [0, 0], sombra = true,
      alinhamento = 'center', escalas = null, fundoTrecho = null, peso = 900,
    } = op;
    const trechos = escalas
      ? String(texto).split(/(\s+)/).filter((p) => p !== '').map((p, i) => ({ texto: p, escala: escalas[i] }))
      : [{ texto: String(texto) }];
    const linhas = quebrar(trechos, maxLargura - padding[0] * 2, tam);
    const largTexto = Math.max(1, ...linhas.map((l) => larguraTrechos(l, tam)));
    const altTexto = linhas.length * tam * entrelinha;
    const margem = Math.ceil(larguraContorno / 2 + (sombra ? 12 * u : 2));
    const w = Math.ceil(largTexto + padding[0] * 2 + margem * 2);
    const h = Math.ceil(altTexto + padding[1] * 2 + margem * 2 + (fundo && sombra ? 10 * u : 0));
    const chave = `texto:${JSON.stringify([texto, r2(tam), cor, contorno, r2(larguraContorno), r2(maxLargura), fundo, borda, raio, padding.map(r2), sombra, escalas?.map(r2), fundoTrecho, peso])}`;
    const s = sprite(chave, w, h, (ctx) => {
      if (fundo) {
        if (sombra) {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.roundRect(margem, margem + 10 * u, w - margem * 2, h - margem * 2 - 10 * u, raio);
          ctx.fill();
        }
        ctx.fillStyle = fundo;
        ctx.beginPath();
        ctx.roundRect(margem, margem, w - margem * 2, h - margem * 2 - (sombra ? 10 * u : 0), raio);
        ctx.fill();
        if (borda) {
          ctx.strokeStyle = borda;
          ctx.lineWidth = larguraBorda;
          ctx.stroke();
        }
      }
      if (fundoTrecho) {
        // legenda "caixa": fundo escuro atrás de cada palavra
        linhas.forEach((linha, li) => {
          const total = larguraTrechos(linha, tam);
          let cx = w / 2 - total / 2;
          for (const tr of linha) {
            const wp = medir(tr.texto, tam);
            ctx.fillStyle = fundoTrecho;
            ctx.beginPath();
            ctx.roundRect(cx - tam * 0.25, margem + padding[1] + li * tam * entrelinha, wp + tam * 0.5, tam * entrelinha, tam * 0.2);
            ctx.fill();
            cx += wp + medir(' ', tam);
          }
        });
      }
      desenharLinhas(ctx, linhas, {
        x: alinhamento === 'center' ? w / 2 : margem + padding[0],
        y: margem + padding[1], tam, entrelinha, cor, contorno, larguraContorno, alinhamento,
        sombra: sombra && !fundo, peso,
      });
    });
    return { ...s, dx: -s.largura / 2, dy: -s.altura / 2, largTexto, altTexto, margem };
  }

  // ---------- SVG dos ícones/setas (subconjunto usado em sobreposicao.js) ----------
  function caminhoSvg(ctx, d) {
    const tokens = String(d).match(/[MLHVCSQAZmlhvcsqaz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
    let i = 0;
    let cmd = '';
    let x = 0; let y = 0; let x0 = 0; let y0 = 0; let cxAnt = null; let cyAnt = null;
    const num = () => parseFloat(tokens[i++]);
    const ehCmd = (tk) => /^[MLHVCSQAZmlhvcsqaz]$/.test(tk ?? '');
    ctx.beginPath();
    while (i < tokens.length) {
      if (ehCmd(tokens[i])) cmd = tokens[i++];
      const rel = cmd === cmd.toLowerCase();
      const C = cmd.toUpperCase();
      if (C === 'Z') { ctx.closePath(); x = x0; y = y0; cmd = ''; continue; }
      if (C === 'M' || C === 'L') {
        let nx = num(); let ny = num();
        if (rel) { nx += x; ny += y; }
        if (C === 'M') { ctx.moveTo(nx, ny); x0 = nx; y0 = ny; cmd = rel ? 'l' : 'L'; } else ctx.lineTo(nx, ny);
        x = nx; y = ny; cxAnt = null;
      } else if (C === 'H') {
        let nx = num(); if (rel) nx += x;
        ctx.lineTo(nx, y); x = nx; cxAnt = null;
      } else if (C === 'V') {
        let ny = num(); if (rel) ny += y;
        ctx.lineTo(x, ny); y = ny; cxAnt = null;
      } else if (C === 'C' || C === 'S') {
        let c1x; let c1y;
        if (C === 'C') { c1x = num(); c1y = num(); if (rel) { c1x += x; c1y += y; } } else { c1x = cxAnt === null ? x : 2 * x - cxAnt; c1y = cyAnt === null ? y : 2 * y - cyAnt; }
        let c2x = num(); let c2y = num(); let nx = num(); let ny = num();
        if (rel) { c2x += x; c2y += y; nx += x; ny += y; }
        for (let k = 1; k <= 24; k++) {
          const t = k / 24; const mt = 1 - t;
          ctx.lineTo(
            mt ** 3 * x + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t ** 3 * nx,
            mt ** 3 * y + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t ** 3 * ny,
          );
        }
        cxAnt = c2x; cyAnt = c2y; x = nx; y = ny;
      } else if (C === 'Q') {
        let qx = num(); let qy = num(); let nx = num(); let ny = num();
        if (rel) { qx += x; qy += y; nx += x; ny += y; }
        for (let k = 1; k <= 24; k++) {
          const t = k / 24; const mt = 1 - t;
          ctx.lineTo(mt * mt * x + 2 * mt * t * qx + t * t * nx, mt * mt * y + 2 * mt * t * qy + t * t * ny);
        }
        cxAnt = qx; cyAnt = qy; x = nx; y = ny;
      } else if (C === 'A') {
        let rx = Math.abs(num()); let ry = Math.abs(num());
        const rot = (num() * Math.PI) / 180;
        const grande = num() !== 0; const varre = num() !== 0;
        let nx = num(); let ny = num();
        if (rel) { nx += x; ny += y; }
        // arco elíptico (conversão ponta->centro do SVG), amostrado
        const cosR = Math.cos(rot); const senR = Math.sin(rot);
        const dx = (x - nx) / 2; const dy = (y - ny) / 2;
        const x1 = cosR * dx + senR * dy; const y1 = -senR * dx + cosR * dy;
        const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
        if (lambda > 1) { rx *= Math.sqrt(lambda); ry *= Math.sqrt(lambda); }
        const sinal = grande !== varre ? 1 : -1;
        const co = sinal * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1 || 1)));
        const cxp = (co * rx * y1) / ry; const cyp = (-co * ry * x1) / rx;
        const cx = cosR * cxp - senR * cyp + (x + nx) / 2;
        const cy = senR * cxp + cosR * cyp + (y + ny) / 2;
        const ang = (ux, uy, vx, vy) => {
          const d = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy)) || 1;
          let a = Math.acos(clamp((ux * vx + uy * vy) / d, -1, 1));
          if (ux * vy - uy * vx < 0) a = -a;
          return a;
        };
        const aIni = ang(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry);
        let dA = ang((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry) % (Math.PI * 2);
        if (!varre && dA > 0) dA -= Math.PI * 2;
        if (varre && dA < 0) dA += Math.PI * 2;
        const passos = Math.max(8, Math.ceil(Math.abs(dA) * 16));
        for (let k = 1; k <= passos; k++) {
          const a = aIni + (dA * k) / passos;
          const ex = rx * Math.cos(a); const ey = ry * Math.sin(a);
          ctx.lineTo(cx + cosR * ex - senR * ey, cy + senR * ex + cosR * ey);
        }
        x = nx; y = ny; cxAnt = null;
      } else break;
    }
  }
  const attrsSvg = (s) => Object.fromEntries([...String(s).matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  function desenharSvg(ctx, svg, escala, semSombra = false) {
    const pilha = [[escala, 0, 0, escala, 0, 0]];
    const herdado = [{}]; // fill/stroke do <g> valem para os filhos, como no navegador
    const multiplica = (m, n) => [
      m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
    ];
    const transformDe = (txt) => {
      let m = [1, 0, 0, 1, 0, 0];
      for (const [, fn, args] of String(txt || '').matchAll(/(translate|rotate|scale)\(([^)]*)\)/g)) {
        const v = args.split(/[\s,]+/).filter(Boolean).map(Number);
        if (fn === 'translate') m = multiplica(m, [1, 0, 0, 1, v[0] || 0, v[1] || 0]);
        else if (fn === 'scale') m = multiplica(m, [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]);
        else {
          const a = ((v[0] || 0) * Math.PI) / 180;
          const rot = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
          m = v.length >= 3
            ? multiplica(multiplica(multiplica(m, [1, 0, 0, 1, v[1], v[2]]), rot), [1, 0, 0, 1, -v[1], -v[2]])
            : multiplica(m, rot);
        }
      }
      return m;
    };
    const pintar = (a, desenhaCaminho) => {
      ctx.save();
      ctx.setTransform(...pilha[pilha.length - 1]);
      if (!semSombra) {
        ctx.shadowColor = 'rgba(0,0,0,0.3)';
        ctx.shadowBlur = 6 * u;
        ctx.shadowOffsetY = 6 * u;
      }
      desenhaCaminho();
      const traco = () => {
        if (a.stroke && a.stroke !== 'none') {
          ctx.strokeStyle = a.stroke;
          ctx.lineWidth = parseFloat(a['stroke-width'] || 1);
          ctx.lineCap = a['stroke-linecap'] || 'butt';
          ctx.lineJoin = a['stroke-linejoin'] || 'miter';
          ctx.stroke();
        }
      };
      const enche = () => {
        if (a.fill !== 'none') { ctx.fillStyle = a.fill || '#000'; ctx.fill(); }
      };
      if (a['paint-order'] === 'stroke') { traco(); enche(); } else { enche(); traco(); }
      ctx.restore();
    };
    for (const m of String(svg).matchAll(/<(\/?)(path|circle|rect|polygon|polyline|ellipse|text|g)\b([^>]*?)(\/?)>(?:([^<]*)<\/text>)?/g)) {
      const [, fecha, tag, attrsTxt, autoFecha, textoSvg] = m;
      const proprio = attrsSvg(attrsTxt);
      const a = tag === 'g' ? proprio : { ...herdado[herdado.length - 1], ...proprio };
      if (tag === 'g') {
        if (fecha) { pilha.pop(); herdado.pop(); } else if (!autoFecha) {
          pilha.push(multiplica(pilha[pilha.length - 1], transformDe(a.transform)));
          const { transform, ...estilo } = a;
          herdado.push({ ...herdado[herdado.length - 1], ...estilo });
        }
        continue;
      }
      if (fecha) continue;
      if (tag === 'path') pintar(a, () => caminhoSvg(ctx, a.d || ''));
      else if (tag === 'circle' || tag === 'ellipse') {
        pintar(a, () => {
          ctx.beginPath();
          const rx = parseFloat(a.r ?? a.rx ?? 0); const ry = parseFloat(a.r ?? a.ry ?? 0);
          for (let k = 0; k <= 40; k++) {
            const ang = (k / 40) * Math.PI * 2;
            const px = parseFloat(a.cx || 0) + Math.cos(ang) * rx;
            const py = parseFloat(a.cy || 0) + Math.sin(ang) * ry;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath();
        });
      } else if (tag === 'rect') {
        pintar(a, () => {
          ctx.beginPath();
          ctx.roundRect(parseFloat(a.x || 0), parseFloat(a.y || 0), parseFloat(a.width || 0), parseFloat(a.height || 0), parseFloat(a.rx || 0));
        });
      } else if (tag === 'polygon' || tag === 'polyline') {
        pintar(a, () => {
          const pts = String(a.points || '').trim().split(/[\s,]+/).map(Number);
          ctx.beginPath();
          for (let k = 0; k + 1 < pts.length; k += 2) {
            if (k === 0) ctx.moveTo(pts[k], pts[k + 1]); else ctx.lineTo(pts[k], pts[k + 1]);
          }
          if (tag === 'polygon') ctx.closePath();
        });
      } else if (tag === 'text') {
        ctx.save();
        ctx.setTransform(...pilha[pilha.length - 1]);
        const tam = parseFloat(a['font-size'] || 16);
        ctx.font = fonteCss(tam);
        ctx.textAlign = a['text-anchor'] === 'middle' ? 'center' : 'left';
        ctx.textBaseline = 'alphabetic';
        const tx = parseFloat(a.x || 0); const ty = parseFloat(a.y || 0);
        if (a.stroke && a.stroke !== 'none') {
          ctx.strokeStyle = a.stroke;
          ctx.lineWidth = parseFloat(a['stroke-width'] || 1);
          ctx.lineJoin = 'round';
          ctx.strokeText(textoSvg || '', tx, ty);
        }
        ctx.fillStyle = a.fill || '#000';
        ctx.fillText(textoSvg || '', tx, ty);
        ctx.restore();
      }
    }
  }
  function spriteSvg(chave, svg, vbLargura, vbAltura, largPx, semSombra = false) {
    const escala = largPx / vbLargura;
    const margem = Math.ceil(14 * u);
    const s = sprite(`svg:${chave}:${r2(largPx)}`, largPx + margem * 2, vbAltura * escala + margem * 2, (ctx) => {
      ctx.translate(margem, margem);
      desenharSvg(ctx, svg, escala, semSombra);
    });
    return { ...s, dx: -s.largura / 2, dy: -s.altura / 2 };
  }

  // ---------- peças específicas ----------
  function etiquetaMedida(e, fonte) {
    const tam = fonte ?? (e.tamanho ?? 1) * 40 * u;
    const largTexto = medir(String(e.texto ?? ''), tam);
    const ponto = 0.75 * tam;
    const largura = 12 * u + 22 * u + ponto + 14 * u + largTexto + 34 * u;
    const altura = Math.max(ponto, tam) + 28 * u + 12 * u;
    return { tam, largTexto, ponto, largura, altura };
  }
  function spriteEtiqueta(e, fonte) {
    const m = etiquetaMedida(e, fonte);
    const margem = Math.ceil(12 * u);
    const s = sprite(`etiqueta:${JSON.stringify([e.texto, e.ponto || '#ffd60a', r2(m.tam)])}`,
      m.largura + margem * 2, m.altura + margem * 2, (ctx) => {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.roundRect(margem, margem + 8 * u, m.largura, m.altura, m.altura / 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.roundRect(margem + 3 * u, margem + 3 * u, m.largura - 6 * u, m.altura - 6 * u, m.altura / 2);
        ctx.fill();
        ctx.strokeStyle = PRETO;
        ctx.lineWidth = 6 * u;
        ctx.stroke();
        const cx = margem + 6 * u + 22 * u + m.ponto / 2;
        const cy = margem + m.altura / 2;
        ctx.fillStyle = e.ponto || '#ffd60a';
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(1, (m.ponto - 5 * u) / 2), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = PRETO;
        ctx.lineWidth = 5 * u;
        ctx.stroke();
        ctx.font = fonteCss(m.tam);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = PRETO;
        ctx.fillText(String(e.texto ?? ''), margem + 6 * u + 22 * u + m.ponto + 14 * u, cy + m.tam * 0.35);
      });
    return { ...s, dx: -s.largura / 2, dy: -s.altura / 2 };
  }
  function spritePill(texto, tam) {
    return spriteTexto({
      texto, tam, cor: '#ffd60a', contorno: null, larguraContorno: 0,
      fundo: PRETO, raio: 999, padding: [0.6 * tam, 0.2 * tam], sombra: false,
      maxLargura: W * 0.9,
    });
  }
  function spriteBalao(e, tam) {
    const estilo = e.estilo || 'fala';
    const fundo = estilo === 'grito' ? '#ffd60a' : '#fff';
    const raio = estilo === 'pensamento' ? 2 * tam : estilo === 'grito' ? 0.3 * tam : 1.1 * tam;
    const linhas = quebrar([{ texto: String(e.texto ?? '') }], 640 * u, tam);
    const largTexto = Math.max(1, ...linhas.map((l) => larguraTrechos(l, tam)));
    const largCaixa = largTexto + 1.6 * tam + 12 * u;
    const altCaixa = linhas.length * tam * 1.15 + 0.9 * tam + 12 * u;
    const margem = Math.ceil(12 * u);
    const altRabo = estilo === 'pensamento' ? 38 * u : 28 * u;
    const s = sprite(`balao:${JSON.stringify([e.texto, estilo, r2(tam)])}`,
      largCaixa + margem * 2, altCaixa + altRabo + margem * 2, (ctx) => {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.roundRect(margem, margem + 8 * u, largCaixa, altCaixa, raio);
        ctx.fill();
        // rabo (atrás da caixa, como o ::after do CSS)
        if (estilo === 'pensamento') {
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(margem + 6 * u + (largCaixa - 12 * u) * 0.18 + 19 * u, margem + altCaixa - 6 * u + 44 * u - 19 * u, 16 * u, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = PRETO;
          ctx.lineWidth = 6 * u;
          ctx.stroke();
        } else {
          ctx.fillStyle = PRETO;
          ctx.beginPath();
          const rx = margem + 6 * u + (largCaixa - 12 * u) * 0.18;
          ctx.moveTo(rx, margem + altCaixa - 6 * u);
          ctx.lineTo(rx + 36 * u, margem + altCaixa - 6 * u);
          ctx.lineTo(rx + 18 * u, margem + altCaixa - 6 * u + 34 * u);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = fundo;
        ctx.beginPath();
        ctx.roundRect(margem + 3 * u, margem + 3 * u, largCaixa - 6 * u, altCaixa - 6 * u, raio);
        ctx.fill();
        ctx.strokeStyle = PRETO;
        ctx.lineWidth = 6 * u;
        ctx.stroke();
        desenharLinhas(ctx, linhas, {
          x: margem + largCaixa / 2, y: margem + 6 * u + 0.45 * tam, tam, entrelinha: 1.15,
          cor: PRETO, contorno: null, larguraContorno: 0, sombra: false,
        });
      });
    // centro do elemento = centro da caixa (o rabo fica abaixo, fora da caixa)
    return { ...s, dx: -s.largura / 2, dy: -(margem + altCaixa / 2) };
  }
  function spriteContador(e, tam, textoValor) {
    const linhas = [];
    if (e.rotulo) linhas.push({ texto: String(e.rotulo), tam: 0.8 * tam, cor: '#fff' });
    linhas.push({ texto: textoValor, tam: 2.2 * tam, cor: e.cor || '#ffd60a' });
    const largTexto = Math.max(...linhas.map((l) => medir(l.texto, l.tam)));
    const altTexto = linhas.reduce((s, l) => s + l.tam, 0) + (e.rotulo ? 0.16 * tam : 0);
    const margem = Math.ceil(14 * u);
    const s = sprite(`contador:${JSON.stringify([e.rotulo || '', textoValor, e.cor || '', r2(tam)])}`,
      largTexto + margem * 2, altTexto + margem * 2, (ctx) => {
        let y = margem;
        for (const l of linhas) {
          desenharLinhas(ctx, [[{ texto: l.texto, cor: l.cor }]], {
            x: (largTexto + margem * 2) / 2, y, tam: l.tam, entrelinha: 1,
            cor: l.cor, contorno: PRETO, larguraContorno: 9 * u, sombra: false,
          });
          y += l.tam + (l === linhas[0] && e.rotulo ? 0.16 * tam : 0);
        }
      });
    return { ...s, dx: -s.largura / 2, dy: -s.altura / 2 };
  }
  // lista/gráfico como primitivas (não sprite por estado: a animação
  // mudaria o sprite a cada quadro e inchava o pacote; aqui só os textos
  // são sprites estáticos e o resto é retângulo/linha/círculo/polígono)
  function cartao2d(cx, cy, larg, alt, escala, opacidade, papel) {
    const w = larg * escala;
    const h = alt * escala;
    const x = cx - w / 2;
    const y = cy - h / 2;
    return [
      { forma: 'retangulo', x: r2(x), y: r2(y + 10 * u * escala), largura: r2(w), altura: r2(h), raio: r2(34 * u * escala), cor: [0, 0, 0, 0.25], opacidade: r2(opacidade), papel },
      { forma: 'retangulo', x: r2(x), y: r2(y), largura: r2(w), altura: r2(h), raio: r2(34 * u * escala), cor: [0.07, 0.07, 0.07, 1], opacidade: r2(opacidade), papel },
      { forma: 'retangulo', x: r2(x + 6 * u * escala), y: r2(y + 6 * u * escala), largura: r2(w - 12 * u * escala), altura: r2(h - 12 * u * escala), raio: r2(28 * u * escala), cor: [1, 1, 1, 0.95], opacidade: r2(opacidade), papel },
    ];
  }
  function elementosLista(e, tam, largPx, revelados, cx, cy, escala, opacidade) {
    const pad = [0.7 * tam, 0.5 * tam];
    const itens = (e.itens || []).map((it, i) => {
      const linhas = quebrar([{ texto: String(it) }], largPx - pad[0] * 2 - 2 * tam, 0.95 * tam);
      return { texto: String(it), linhas, altura: Math.max(1.5 * tam, linhas.length * 0.95 * tam * 1.1), kk: revelados[i] ?? 1 };
    });
    const altTitulo = e.titulo ? 1.35 * tam : 0;
    const altConteudo = altTitulo + itens.reduce((soma, it) => soma + it.altura, 0)
      + Math.max(0, itens.length - 1) * 0.3 * tam;
    const alt = altConteudo + pad[1] * 2;
    const out = cartao2d(cx, cy, largPx + 12 * u, alt + 12 * u, escala, opacidade, 'lista');
    const topo = cy - ((alt + 12 * u) * escala) / 2;
    let y = topo + (6 * u + pad[1]) * escala;
    const imagemTexto = (spriteTxt, tx, ty, op) => ({
      forma: 'imagem', textura: spriteTxt.hash,
      x: r2(tx + spriteTxt.dx * escala), y: r2(ty + spriteTxt.dy * escala),
      largura: r2(spriteTxt.largura * escala), altura: r2(spriteTxt.altura * escala),
      rotacao: 0, opacidade: r2(clamp(op, 0, 1)), papel: 'lista',
    });
    if (e.titulo) {
      const s = spriteTexto({
        texto: String(e.titulo), tam: 1.05 * tam, cor: PRETO, contorno: null,
        larguraContorno: 0, sombra: false, maxLargura: largPx,
      });
      out.push({ ...imagemTexto(s, cx, y + (1.05 * tam * escala) / 2, opacidade), texto: String(e.titulo) });
      y += altTitulo * escala;
    }
    itens.forEach((it, i) => {
      const kk = clamp(it.kk, 0, 1);
      const alturaItem = it.altura * escala;
      if (kk > 0) {
        const dx = (1 - CURVAS.freia(kk)) * -40 * u * escala;
        const op = opacidade * kk;
        const marcador = 1.425 * tam + 10 * u;
        const ccx = cx - (largPx * escala) / 2 + (pad[0] + marcador / 2) * escala + dx;
        const ccy = y + alturaItem / 2;
        out.push({
          forma: 'circulo', x: r2(ccx), y: r2(ccy), raio: r2((marcador / 2) * escala),
          cor: [0.07, 0.07, 0.07, 1], opacidade: r2(op), papel: 'lista',
        });
        out.push({
          forma: 'circulo', x: r2(ccx), y: r2(ccy), raio: r2((1.425 * tam / 2) * escala),
          cor: e.marca === 'check' && kk >= 1 ? [0.3, 0.85, 0.4, 1] : [1, 0.84, 0.04, 1],
          opacidade: r2(op), papel: 'lista',
        });
        const sNum = spriteTexto({
          texto: e.marca === 'check' ? '✓' : String(i + 1), tam: 0.85 * tam, cor: PRETO,
          contorno: null, larguraContorno: 0, sombra: false, maxLargura: largPx,
        });
        out.push(imagemTexto(sNum, ccx, ccy, op));
        const sItem = spriteTexto({
          texto: it.texto, tam: 0.95 * tam, cor: PRETO, contorno: null, larguraContorno: 0,
          sombra: false, maxLargura: largPx - pad[0] * 2 - 2 * tam, alinhamento: 'left', entrelinha: 1.1,
        });
        const tx = cx - (largPx * escala) / 2 + (pad[0] + marcador + 0.475 * tam) * escala + dx
          + (sItem.largTexto * escala) / 2;
        out.push({ ...imagemTexto(sItem, tx, ccy, op), texto: it.texto });
      }
      y += alturaItem + 0.3 * tam * escala;
    });
    return out;
  }
  function elementosGrafico(e, tam, largPx, k, cx, cy, escala, opacidade) {
    const pad = 0.4 * tam;
    const altTitulo = e.titulo ? 1.35 * tam : 0;
    const svgW = largPx - pad * 2;
    const svgH = (svgW * 300) / 400;
    const alt = altTitulo + svgH + pad * 2;
    const out = cartao2d(cx, cy, largPx + 12 * u, alt + 12 * u, escala, opacidade, 'grafico');
    const topo = cy - ((alt + 12 * u) * escala) / 2;
    if (e.titulo) {
      const s = spriteTexto({
        texto: String(e.titulo), tam: 1.05 * tam, cor: PRETO, contorno: null,
        larguraContorno: 0, sombra: false, maxLargura: largPx,
      });
      out.push({
        forma: 'imagem', textura: s.hash,
        x: r2(cx + s.dx * escala), y: r2(topo + (6 * u + pad + 0.525 * tam) * escala + s.dy * escala),
        largura: r2(s.largura * escala), altura: r2(s.altura * escala),
        rotacao: 0, opacidade: r2(opacidade), papel: 'grafico', texto: String(e.titulo),
      });
    }
    // coordenadas 400x300 do SVG original -> tela
    const gx = cx - (largPx * escala) / 2 + pad * escala;
    const gy = topo + (6 * u + pad + altTitulo) * escala;
    const esc = (svgW / 400) * escala;
    const P = (x, y) => [r2(gx + x * esc), r2(gy + y * esc)];
    const corHex = (hex) => [1, 3, 5].map((pos) => Math.round((parseInt(hex.slice(pos, pos + 2), 16) / 255) * 100) / 100);
    const textoGrafico = (txt, x, y, tamSvg, cor = PRETO) => {
      const s = spriteTexto({
        texto: String(txt), tam: tamSvg * (svgW / 400), cor, contorno: null,
        larguraContorno: 0, sombra: false, maxLargura: largPx,
      });
      const [tx, ty] = P(x, y);
      out.push({
        forma: 'imagem', textura: s.hash,
        x: r2(tx + s.dx * escala), y: r2(ty - (tamSvg * esc) / 2 + s.dy * escala),
        largura: r2(s.largura * escala), altura: r2(s.altura * escala),
        rotacao: 0, opacidade: r2(opacidade), papel: 'grafico', texto: String(txt),
      });
    };
    const dados = e.dados || [];
    const cores = ['#ffd60a', '#2f80ed', '#2fb344', '#e53935', '#ab47bc', '#ff9800'];
    const max = Math.max(...dados.map((d) => d.valor), 1e-9);
    const forma = e.forma || 'barras';
    if (forma === 'barras') {
      const n = dados.length;
      const bw = 300 / n;
      dados.forEach((d, i) => {
        const kk = clamp(k * (n + 1) - i, 0, 1);
        const bh = 200 * (d.valor / max) * CURVAS.elastico(kk);
        const x = 50 + i * bw + bw * 0.15;
        const [rx, ry] = P(x, 250 - bh);
        out.push({
          forma: 'retangulo', x: rx, y: ry, largura: r2(bw * 0.7 * esc), altura: r2(bh * esc),
          raio: r2(10 * esc), cor: [...corHex(d.cor || cores[i % 6]), 1],
          opacidade: r2(opacidade), papel: 'grafico',
        });
        if (bh > 0) out.push({
          forma: 'anel', x: rx, y: ry, largura: r2(bw * 0.7 * esc), altura: r2(bh * esc),
          raio: r2(10 * esc), espessura: r2(6 * esc), cor: [0.07, 0.07, 0.07, 1],
          opacidade: r2(opacidade), papel: 'grafico',
        });
        if (kk > 0.6) textoGrafico(d.texto ?? fmt(d.valor), x + bw * 0.35, 242 - bh, 30);
        textoGrafico(d.rotulo, x + bw * 0.35, 288, 26, '#333');
      });
      out.push({
        forma: 'linha', pontos: [P(40, 250), P(370, 250)], largura: r2(6 * esc),
        cor: [0.07, 0.07, 0.07, 1], opacidade: r2(opacidade), papel: 'grafico',
      });
    } else if (forma === 'pizza') {
      const tot = dados.reduce((a, d) => a + d.valor, 0) || 1;
      let a0 = -Math.PI / 2;
      const lim = -Math.PI / 2 + Math.PI * 2 * smooth(k);
      dados.forEach((d, i) => {
        const a1 = a0 + (Math.PI * 2 * d.valor) / tot;
        const fim = Math.min(a1, lim);
        if (fim > a0) {
          const pontos = [P(200, 150)];
          for (let j = 0; j <= 24; j++) {
            const a = a0 + ((fim - a0) * j) / 24;
            pontos.push(P(200 + Math.cos(a) * 120, 150 + Math.sin(a) * 120));
          }
          out.push({
            forma: 'poligono', pontos, cor: [...corHex(d.cor || cores[i % 6]), 1],
            opacidade: r2(opacidade), papel: 'grafico',
          });
          out.push({
            forma: 'linha', pontos: [...pontos, pontos[0]], largura: r2(6 * esc),
            cor: [0.07, 0.07, 0.07, 1], opacidade: r2(opacidade), papel: 'grafico',
          });
          if (k > 0.95) {
            const am = (a0 + a1) / 2;
            textoGrafico(d.rotulo, 200 + Math.cos(am) * 78, 160 + Math.sin(am) * 78, 26);
          }
        }
        a0 = a1;
      });
    } else {
      const n = dados.length;
      const pts = dados.map((d, i) => [50 + (i * 300) / Math.max(1, n - 1), 250 - 200 * (d.valor / max)]);
      const L = pts.reduce((acc, pt, i) => acc + (i ? Math.hypot(pt[0] - pts[i - 1][0], pt[1] - pts[i - 1][1]) : 0), 0);
      out.push({
        forma: 'linha', pontos: [P(40, 250), P(370, 250)], largura: r2(6 * esc),
        cor: [0.07, 0.07, 0.07, 1], opacidade: r2(opacidade), papel: 'grafico',
      });
      let resta = L * k;
      const parcial = [P(pts[0][0], pts[0][1])];
      pts.forEach((pt, i) => {
        if (i === 0) return;
        const seg = Math.hypot(pt[0] - pts[i - 1][0], pt[1] - pts[i - 1][1]);
        if (resta >= seg) { parcial.push(P(pt[0], pt[1])); resta -= seg; } else if (resta > 0) {
          const f = resta / seg;
          parcial.push(P(pts[i - 1][0] + (pt[0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pt[1] - pts[i - 1][1]) * f));
          resta = 0;
        }
      });
      if (parcial.length > 1) {
        out.push({
          forma: 'linha', pontos: parcial, largura: r2(16 * esc),
          cor: [0.07, 0.07, 0.07, 1], opacidade: r2(opacidade), papel: 'grafico',
        });
        out.push({
          forma: 'linha', pontos: parcial, largura: r2(8 * esc),
          cor: [...corHex(e.cor || '#2f80ed'), 1], opacidade: r2(opacidade), papel: 'grafico',
        });
      }
      pts.forEach((pt, i) => {
        if (k * (n - 1) >= i - 0.01) {
          const [px, py] = P(pt[0], pt[1]);
          out.push({
            forma: 'circulo', x: px, y: py, raio: r2(12.5 * esc), cor: [0.07, 0.07, 0.07, 1],
            opacidade: r2(opacidade), papel: 'grafico',
          });
          out.push({
            forma: 'circulo', x: px, y: py, raio: r2(7.5 * esc), cor: [1, 1, 1, 1],
            opacidade: r2(opacidade), papel: 'grafico',
          });
          textoGrafico(dados[i].rotulo, pt[0], 288, 24, '#333');
        }
      });
    }
    return out;
  }
  function spriteVinheta(cx, cy, rx, ry, alfaMax, inicio) {
    const w = Math.max(2, Math.round(W / 4));
    const h = Math.max(2, Math.round(H / 4));
    const q = (v) => Math.round(v / 8) * 8;
    const [qcx, qcy, qrx, qry] = [q(cx), q(cy), q(rx), q(ry)];
    return sprite(`vinheta:${[qcx, qcy, qrx, qry, alfaMax, inicio].join(',')}`, w, h, (ctx) => {
      const img = ctx.getImageData(0, 0, w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const px = ((x + 0.5) / w) * W;
          const py = ((y + 0.5) / h) * H;
          const d = Math.hypot((px - qcx) / Math.max(1, qrx), (py - qcy) / Math.max(1, qry));
          const kk = clamp((d - inicio) / Math.max(0.01, 1 - inicio), 0, 1);
          const i = (y * w + x) * 4;
          img.data[i] = 4; img.data[i + 1] = 10; img.data[i + 2] = 28;
          img.data[i + 3] = Math.round(alfaMax * kk * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
    });
  }

  // ---------- legendas (réplica de legendas.js) ----------
  const cfgLeg = sb.legendas || {};
  const legAtiva = cfgLeg.ativo !== false && palavras.length > 0;
  const blocosLeg = [];
  if (legAtiva) {
    const porBloco = cfgLeg.palavrasPorBloco ?? 1;
    const fimDeFrase = /[.!?…]+["”')\]]*$/;
    let atual = [];
    for (const w of palavras) {
      atual.push(w);
      if (fimDeFrase.test(w.palavra) || (/[,;:]$/.test(w.palavra) && atual.length >= 2) || atual.length >= porBloco) {
        blocosLeg.push(atual);
        atual = [];
      }
    }
    if (atual.length) blocosLeg.push(atual);
  }
  const janelasLeg = blocosLeg.map((b, i) => ({
    de: b[0].inicio - 0.04,
    ate: Math.min(b[b.length - 1].fim + 0.35, blocosLeg[i + 1] ? blocosLeg[i + 1][0].inicio - 0.04 : Infinity),
  }));
  const chavesLeg = Object.fromEntries(Object.entries(cfgLeg.chaves || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const corChaveLeg = (w) => {
    const limpa = w.toLowerCase().replace(/[^\p{L}\p{N}%.,]/gu, '').replace(/[.,]+$/, '');
    if (chavesLeg[limpa]) return chavesLeg[limpa];
    if (cfgLeg.destaques && NUMERO.test(limpa)) return cfgLeg.corNumeros || '#ffd60a';
    return null;
  };
  function elementoLegenda(t, tituloVisivel) {
    if (!legAtiva) return null;
    let i = -1;
    for (let k = 0; k < janelasLeg.length; k++) {
      if (t >= janelasLeg[k].de && t < janelasLeg[k].ate) { i = k; break; }
    }
    if (i < 0) return null;
    const ws = blocosLeg[i];
    let ativa = -1;
    for (let k = 0; k < ws.length; k++) if (ws[k].inicio <= t) ativa = k;
    const estilo = cfgLeg.estilo || 'classico';
    const tam = 62 * u * (cfgLeg.tamanho ?? 1);
    const maiusculas = cfgLeg.maiusculas ?? false;
    let escalaAtiva = 1;
    if (estilo === 'pulo' && ativa >= 0) {
      const k = Math.min(1, (t - ws[ativa].inicio) / 0.18);
      escalaAtiva = Math.round((1 + 0.25 * Math.sin(Math.PI * k)) * 50) / 50;
    }
    const trechos = ws.map((w, k) => ({
      texto: maiusculas ? w.palavra.toUpperCase() : w.palavra,
      cor: corChaveLeg(w.palavra)
        || (k === ativa ? (cfgLeg.corDestaque || (estilo === 'karaoke' ? '#ffd60a' : '#fff')) : '#fff'),
      escala: k === ativa ? escalaAtiva : 1,
    }));
    const linhas = quebrar(trechos, W * 0.84, tam);
    const largTexto = Math.max(1, ...linhas.map((l) => larguraTrechos(l, tam)));
    const altTexto = linhas.length * tam * 1.12;
    const margem = Math.ceil(16 * u);
    const s = sprite(`legenda:${JSON.stringify([i, ativa, estilo, escalaAtiva, r2(tam)])}`,
      largTexto + margem * 2, altTexto + margem * 2, (ctx) => {
        if (estilo === 'caixa') {
          linhas.forEach((linha, li) => {
            const total = larguraTrechos(linha, tam);
            let cx = (largTexto + margem * 2) / 2 - total / 2;
            for (const tr of linha) {
              const wp = medir(tr.texto, tam);
              ctx.fillStyle = 'rgba(0,0,0,0.75)';
              ctx.beginPath();
              ctx.roundRect(cx - tam * 0.25, margem + li * tam * 1.12, wp + tam * 0.5, tam * 1.12, tam * 0.2);
              ctx.fill();
              cx += wp + medir(' ', tam);
            }
          });
        }
        desenharLinhas(ctx, linhas, {
          x: (largTexto + margem * 2) / 2, y: margem, tam, entrelinha: 1.12, cor: '#fff',
          contorno: estilo === 'caixa' ? null : '#000',
          larguraContorno: estilo === 'caixa' ? 0 : 9 * u,
          sombra: true,
        });
      });
    const posY = (cfgLeg.posicaoY ?? 0.68) + (tituloVisivel ? 0.05 : 0);
    return {
      forma: 'imagem', textura: s.hash,
      x: r2(W / 2 - s.largura / 2), y: r2(posY * H - margem),
      largura: s.largura, altura: s.altura, rotacao: 0, opacidade: 1,
      papel: 'legenda', texto: ws.map((w) => w.palavra).join(' '), estilo,
    };
  }

  // ---------- globais: marca, cartão final, progresso ----------
  const cred = sb.creditos;
  const inicioCartao = cred?.cartaoFinal ? Math.max(0, sb.duracao - (cred.duracaoCartao ?? 2.6)) : Infinity;
  function elementosGlobais(t) {
    const out = [];
    if (cred?.marca && t < inicioCartao) {
      const s = spriteTexto({
        texto: cred.handle, tam: 30 * u, cor: '#fff', contorno: 'rgba(0,0,0,0.6)',
        larguraContorno: 3 * u, sombra: false, maxLargura: W, peso: 800,
      });
      out.push({
        forma: 'imagem', textura: s.hash, x: r2(W / 2 + s.dx), y: r2(0.79 * H - s.margem),
        largura: s.largura, altura: s.altura, rotacao: 0,
        opacidade: r2(cred.opacidade ?? 0.38), papel: 'marca', texto: cred.handle,
      });
    }
    if (cred?.cartaoFinal && t >= inicioCartao) {
      const clicou = t - inicioCartao > 1.1;
      const botaoTxt = clicou ? 'SEGUINDO ✓' : 'SEGUIR';
      const botaoEscala = t - inicioCartao > 0.9 && !clicou ? 0.88 : 1;
      const tamHandle = 40 * u;
      const tamBotao = 32 * u;
      const largHandle = medir(cred.handle, tamHandle);
      const largBotao = medir(botaoTxt, tamBotao) + 56 * u;
      const larg = 14 * u + 72 * u + 18 * u + largHandle + 18 * u + largBotao + 14 * u;
      const alt = 12 * u + 72 * u + 12 * u;
      const margem = Math.ceil(16 * u);
      const s = sprite(`cartao:${JSON.stringify([cred.handle, botaoTxt, botaoEscala])}`,
        larg + margem * 2, alt + margem * 2, (ctx) => {
          ctx.fillStyle = 'rgba(0,0,0,0.3)';
          ctx.beginPath(); ctx.roundRect(margem, margem + 10 * u, larg, alt, alt / 2); ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.roundRect(margem, margem, larg, alt, alt / 2); ctx.fill();
          const ax = margem + 14 * u + 36 * u;
          const ay = margem + alt / 2;
          const grad = ctx.createLinearGradient(ax - 36 * u, ay - 36 * u, ax + 36 * u, ay + 36 * u);
          grad.addColorStop(0, '#ffb800');
          grad.addColorStop(1, '#ff4fa3');
          ctx.fillStyle = grad;
          ctx.beginPath(); ctx.arc(ax, ay, 36 * u, 0, Math.PI * 2); ctx.fill();
          desenharLinhas(ctx, [[{ texto: (cred.handle || '@').replace('@', '').slice(0, 1).toUpperCase() }]], {
            x: ax, y: ay - 20 * u, tam: 40 * u, entrelinha: 1, cor: '#fff',
            contorno: null, larguraContorno: 0, sombra: false,
          });
          desenharLinhas(ctx, [[{ texto: cred.handle }]], {
            x: margem + 14 * u + 72 * u + 18 * u, y: ay - 20 * u, tam: tamHandle, entrelinha: 1,
            cor: PRETO, contorno: null, larguraContorno: 0, alinhamento: 'left', sombra: false,
          });
          const bx = margem + larg - 14 * u - largBotao;
          const bw = largBotao * botaoEscala;
          const bh = (tamBotao + 24 * u) * botaoEscala;
          ctx.fillStyle = clicou ? '#2a2a2a' : '#2f80ed';
          ctx.beginPath();
          ctx.roundRect(bx + (largBotao - bw) / 2, ay - bh / 2, bw, bh, bh / 2);
          ctx.fill();
          desenharLinhas(ctx, [[{ texto: botaoTxt }]], {
            x: bx + largBotao / 2, y: ay - (tamBotao * botaoEscala) / 2, tam: tamBotao * botaoEscala,
            entrelinha: 1, cor: '#fff', contorno: null, larguraContorno: 0, sombra: false,
          });
        });
      const k = clamp((t - inicioCartao) / 0.35, 0, 1);
      const escala = Math.max(0.001, popBack(k));
      out.push({
        forma: 'imagem', textura: s.hash,
        x: r2(W / 2 - (s.largura * escala) / 2), y: r2(0.046 * H - margem * escala),
        largura: r2(s.largura * escala), altura: r2(s.altura * escala),
        rotacao: 0, opacidade: 1, papel: 'cartao', texto: cred.handle,
      });
    }
    if (sb.progresso) {
      const x0 = 0.06 * W; const larg = 0.88 * W; const y = 0.032 * H; const alt = 12 * u;
      out.push({
        forma: 'retangulo', x: r2(x0), y: r2(y), largura: r2(larg), altura: r2(alt),
        raio: r2(alt / 2), cor: [1, 1, 1, 0.35], opacidade: 1, papel: 'progresso',
      });
      out.push({
        forma: 'retangulo', x: r2(x0), y: r2(y), largura: r2(larg * clamp(t / sb.duracao, 0, 1)),
        altura: r2(alt), raio: r2(alt / 2), cor: [1, 0.84, 0.04, 1], opacidade: 1, papel: 'progresso',
      });
      for (const c of sb.cenas.filter((cc) => cc.capitulo)) {
        out.push({
          forma: 'retangulo', x: r2(x0 + (c.inicio / sb.duracao) * larg), y: r2(y),
          largura: r2(6 * u), altura: r2(alt), raio: 0, cor: [0.07, 0.07, 0.07, 1],
          opacidade: 1, papel: 'progresso',
        });
      }
    }
    return out;
  }

  // ---------- textos da cena ----------
  const ESTILOS_TEXTO = {
    titulo: { topo: 0.06, tam: 58, cor: '#fff', contorno: '#000', larguraContorno: 8 },
    destaque: { topo: 0.16, tam: 64, cor: '#ffd60a', contorno: '#000', larguraContorno: 8 },
    pergunta: { topo: 0.11, tam: 50, cor: '#111', contorno: null, larguraContorno: 0 },
    rodape: { topo: 0.74, tam: 44, cor: '#fff', contorno: '#000', larguraContorno: 8 },
    tempo: { topo: 0.06, tam: 66, cor: '#fff', contorno: '#000', larguraContorno: 8 },
    erro: { topo: 0.125, tam: 70, cor: '#ff3b30', contorno: '#2a0a08', larguraContorno: 10 },
    acerto: { topo: 0.125, tam: 74, cor: '#4cd964', contorno: '#0b2a12', larguraContorno: 10 },
    dado: { topo: 0.125, tam: 66, cor: '#ffb800', contorno: '#2a1a00', larguraContorno: 9 },
  };
  function elementosTextos(cena, t) {
    const def = cena.def;
    const itens = [];
    let tituloVisivel = false;
    for (const tx of def.textos || []) {
      const estilo = tx.estilo || 'destaque';
      const de = tx.de ?? def.inicio;
      const ate = tx.ate ?? def.fim;
      if (!(t >= de && t < ate)) continue;
      if (['titulo', 'destaque', 'tempo', 'erro', 'acerto', 'dado'].includes(estilo)) tituloVisivel = true;
      const cfg = ESTILOS_TEXTO[estilo] || ESTILOS_TEXTO.destaque;
      const anim = tx.animacao || 'pop';
      const k = clamp((t - de) / 0.25, 0, 1);
      const sai = clamp((ate - t) / 0.15, 0, 1);
      let texto = String(tx.texto);
      let escala = lerp(0.6, 1, popBack(k));
      let dy = 0;
      let dx = 0;
      let escalas = null;
      if (anim === 'maquina') {
        texto = texto.slice(0, Math.ceil(texto.length * clamp((t - de) / Math.min(1.6, 0.06 * texto.length + 0.2), 0, 1)));
        escala = 1;
      } else if (anim === 'quica') {
        escala = 1;
        dy = -(1 - CURVAS.quica(clamp((t - de) / 0.6, 0, 1))) * 220 * u;
      } else if (anim === 'desliza') {
        escala = 1;
        dx = (1 - CURVAS.freia(k)) * -W * 0.6;
      } else if (anim === 'palavras') {
        const partes = texto.split(/(\s+)/).filter((p) => p !== '');
        let wi = 0;
        escalas = partes.map((p) => {
          if (!p.trim()) return 1;
          const ks = clamp((t - de - wi * 0.09) / 0.22, 0, 1);
          wi++;
          return Math.max(0.001, Math.round(popBack(ks) * 100) / 100);
        });
        escala = 1;
      }
      const giro = estilo === 'destaque' || estilo === 'erro' ? -3 : estilo === 'acerto' ? 2 : 0;
      const opacidade = Math.min(anim === 'pop' ? k * 2 : 1, sai);
      const tam = cfg.tam * u;
      const s = spriteTexto({
        texto, tam, cor: tx.cor || cfg.cor, contorno: cfg.contorno,
        larguraContorno: cfg.larguraContorno * u,
        maxLargura: W * (estilo === 'pergunta' ? 0.8 : 0.82),
        fundo: estilo === 'pergunta' ? '#ffd60a' : null,
        raio: estilo === 'pergunta' ? 30 * u : 0,
        padding: estilo === 'pergunta' ? [30 * u, 24 * u] : [0, 0],
        sombra: true, escalas,
      });
      const topo = (tx.y !== undefined ? tx.y : cfg.topo) * H;
      const item = {
        tx, estilo, topo, altura: s.altTexto + (estilo === 'pergunta' ? 48 * u : 0),
        elemento: {
          forma: 'imagem', textura: s.hash,
          x: 0, y: 0, // centro calculado abaixo (empilhamento)
          largura: r2(s.largura * escala), altura: r2(s.altura * escala),
          rotacao: giro, opacidade: r2(clamp(opacidade, 0, 1)),
          papel: 'texto', texto: String(tx.texto), estilo,
        },
        cx: W / 2 + dx,
        cy: topo + (s.altTexto + (estilo === 'pergunta' ? 48 * u : 0)) / 2 + dy,
        s, escala,
      };
      if (estilo === 'tempo' && icones?.relogio) {
        const icone = spriteSvg('relogio:#ffffff', icones.relogio('#ffffff'), 100, 100, 78 * u);
        const total = 78 * u + 16 * u + s.largTexto;
        item.icone = {
          forma: 'imagem', textura: icone.hash,
          x: r2(W / 2 - total / 2 + icone.dx * escala + dx),
          y: r2(item.cy + icone.dy * escala),
          largura: r2(icone.largura * escala), altura: r2(icone.altura * escala),
          rotacao: 0, opacidade: item.elemento.opacidade, papel: 'texto', texto: String(tx.texto), estilo,
        };
        item.cx = W / 2 + (78 * u + 16 * u) / 2 + dx;
      }
      itens.push(item);
    }
    // textos do topo visíveis ao mesmo tempo (sem y próprio) empilham na ordem de entrada
    const topoItens = itens.filter((it) => it.tx.y === undefined
      && ['titulo', 'destaque', 'tempo', 'erro', 'acerto', 'dado'].includes(it.estilo));
    if (topoItens.length > 1) {
      topoItens.sort((a, b) => (a.tx.de ?? def.inicio) - (b.tx.de ?? def.inicio));
      let base = -Infinity;
      for (const it of topoItens) {
        let yTopo = it.topo;
        if (yTopo < base) yTopo = base;
        it.cy += yTopo - it.topo;
        if (it.icone) it.icone.y = r2(it.icone.y + (yTopo - it.topo));
        base = yTopo + it.altura + 10 * u;
      }
    }
    const out = [];
    for (const it of itens) {
      if (it.icone) out.push(it.icone);
      it.elemento.x = r2(it.cx + it.s.dx * it.escala);
      it.elemento.y = r2(it.cy + it.s.dy * it.escala);
      out.push(it.elemento);
    }
    return { elementos: out, tituloVisivel };
  }

  // ---------- rótulos de partes (arrumarRotulos do sobreposicao.js) ----------
  function arrumarRotulos(cena, t, elementos) {
    const rots = elementos.filter((o) => o.e.rotulo && o.e.ancora && t < o.ate);
    const lugares = new Map();
    if (!rots.length) return lugares;
    const posLeg = cfgLeg.posicaoY ?? 0.68;
    const yMin = H * 0.1;
    const yMax = H * (posLeg - 0.025);
    const gap = 14 * u;
    const lados = [[], []];
    for (const o of rots) {
      const [ax, ay] = projetar(ponto3d(cena, { ancora: o.e.ancora, parte: o.e.parte, alturaRel: o.e.alturaRel }, t));
      let fonte = (o.e.tamanho ?? 1) * 40 * u;
      let m = etiquetaMedida(o.e, fonte);
      for (let i = 0; i < 2 && m.largura > W * 0.44; i++) {
        fonte *= (W * 0.43) / m.largura;
        m = etiquetaMedida(o.e, fonte);
      }
      o.fonte = fonte;
      o.tam = [m.largura, m.altura];
      o.a2 = [ax, ay];
      lados[ax < W / 2 ? 0 : 1].push(o);
    }
    const altura = (l) => l.reduce((s, o) => s + o.tam[1] + gap, -gap);
    for (const [a, b] of [[lados[0], lados[1]], [lados[1], lados[0]]]) {
      while (altura(a) > yMax - yMin && a.length > b.length + 1) {
        a.sort((p, q) => Math.abs(q.a2[0] - W / 2) - Math.abs(p.a2[0] - W / 2) || String(p.e.parte).localeCompare(String(q.e.parte)));
        b.push(a.pop());
      }
    }
    lados.forEach((l, i) => {
      l.sort((p, q) => p.a2[1] - q.a2[1] || String(p.e.parte).localeCompare(String(q.e.parte)));
      let y = yMin;
      for (const o of l) {
        const h = o.tam[1];
        o.yr = Math.max(clamp(o.a2[1], yMin + h / 2, yMax - h / 2), y + h / 2);
        y = o.yr + h / 2 + gap;
      }
      let lim = yMax;
      for (let j = l.length - 1; j >= 0; j--) {
        const o = l[j];
        o.yr = Math.min(o.yr, lim - o.tam[1] / 2);
        lim = o.yr - o.tam[1] / 2 - gap;
      }
      for (const o of l) {
        lugares.set(o, [i === 0 ? W * 0.04 + o.tam[0] / 2 : W * 0.96 - o.tam[0] / 2, o.yr]);
      }
    });
    return lugares;
  }

  // ---------- elementos da cena ----------
  function elementosCena(cena, t) {
    const def = cena.def;
    const lista = (def.elementos || []).map((e) => ({
      e, de: e.de ?? def.inicio, ate: e.ate ?? def.fim,
    }));
    const lugares = arrumarRotulos(cena, t, lista);
    const vinhetas = [];
    const linhas = [];
    const corpos = [];
    const imagemDe = (s, cx, cy, escala, rotacao, opacidade, papel, extra = {}) => ({
      forma: 'imagem', textura: s.hash,
      x: r2(cx + s.dx * escala), y: r2(cy + s.dy * escala),
      largura: r2(s.largura * escala), altura: r2(s.altura * escala),
      rotacao: r2(rotacao), opacidade: r2(clamp(opacidade, 0, 1)), papel, ...extra,
    });
    for (const o of lista) {
      const e = o.e;
      if (!(t >= o.de && t < o.ate)) continue;
      if (e.tipo === 'vinheta' || e.tipo === 'divisoria') {
        const kv = e.chaves
          ? clamp(chaves(e.chaves, t, true), 0, 1)
          : Math.min(clamp((t - o.de) / 0.3, 0, 1), clamp((o.ate - t) / 0.2, 0, 1));
        const opacidade = kv * (e.intensidade ?? 1);
        if (e.tipo === 'divisoria') {
          vinhetas.push({
            forma: 'retangulo', x: r2(W / 2 - 7 * u), y: r2(0.09 * H),
            largura: r2(14 * u), altura: r2(0.54 * H), raio: r2(7 * u),
            cor: [0.07, 0.07, 0.07, 1], opacidade: r2(opacidade), papel: 'divisoria',
          });
          vinhetas.push({
            forma: 'retangulo', x: r2(W / 2 - 2 * u), y: r2(0.09 * H + 5 * u),
            largura: r2(4 * u), altura: r2(0.54 * H - 10 * u), raio: r2(2 * u),
            cor: [1, 1, 1, 1], opacidade: r2(opacidade), papel: 'divisoria',
          });
          continue;
        }
        let s;
        const caixa = e.alvo && kv > 0 ? caixaTela(cena, e.alvo, e.caixa) : null;
        if (caixa) {
          const [x0, y0, x1, y1] = caixa;
          const rx = clamp((x1 - x0) * 0.62, W * 0.18, W * 0.9);
          const ry = clamp((y1 - y0) * 0.62, H * 0.1, H * 0.6);
          s = spriteVinheta((x0 + x1) / 2, (y0 + y1) / 2, rx, ry, 0.66, 0.55);
        } else {
          s = spriteVinheta(W / 2, H * 0.44, W * 0.64, H * 0.5, 0.74, 0.38);
        }
        vinhetas.push({
          forma: 'imagem', textura: s.hash, x: 0, y: 0, largura: W, altura: H,
          rotacao: 0, opacidade: r2(clamp(opacidade, 0, 1)), papel: 'vinheta',
        });
        continue;
      }
      let x = (e.pos ? e.pos[0] : 0.5) * W;
      let y = (e.pos ? e.pos[1] : 0.5) * H;
      let px = null;
      if (e.ancora) {
        const [ax, ay] = projetar(ponto3d(cena, { ancora: e.ancora, alturaRel: e.alturaRel, y: e.y, parte: e.parte }, t));
        px = [ax, ay];
        x = ax + (e.dx || 0) * W;
        y = ay + (e.dy || 0) * H;
        if (lugares.has(o)) [x, y] = lugares.get(o);
      }
      const k = clamp((t - o.de) / 0.3, 0, 1);
      const sai = clamp((o.ate - t) / 0.2, 0, 1);
      let escE = popBack(k) * (e.pulsa ? 1 + 0.06 * Math.sin(t * 12) : 1);
      let ox = 0;
      let oy = 0;
      const dir = e.direcao || 'direita';
      const dupla = dir === 'horizontal' || dir === 'vertical';
      const rotSeta = (SETA_ROT[dir] ?? 0) + (e.rotacao || 0);
      if (e.tipo === 'seta' && e.balanca !== false) {
        const b = Math.sin(t * 8) * 0.014 * W;
        const r = ((SETA_ROT[dir] ?? 0) * Math.PI) / 180;
        ox = Math.cos(r) * b;
        oy = Math.sin(r) * b;
      }
      const opacidade = Math.min(k * 3, sai);
      const tamFonte = o.fonte ?? (e.tamanho ?? 1) * 40 * u;
      if (e.tipo === 'seta') {
        const larg = (e.tamanho ?? 0.22) * W;
        const corSeta = e.cor || '#2f80ed';
        const s = dupla
          ? spriteSvg(`seta-dupla:${corSeta}`, SETA_DUPLA(corSeta), 200, 100, larg)
          : spriteSvg(`seta:${corSeta}`, SETA_SIMPLES(corSeta), 100, 100, larg);
        corpos.push(imagemDe(s, x + ox, y + oy, Math.max(0.001, escE), rotSeta, opacidade, 'seta'));
      } else if (e.tipo === 'icone') {
        const larg = (e.tamanho ?? 0.22) * W;
        const f = icones?.[e.icone];
        if (!f) { avisos.add(`ícone "${e.icone}" desconhecido na camada 2D`); continue; }
        const s = spriteSvg(`icone:${e.icone}:${e.cor || ''}`, f(e.cor), 100, 100, larg);
        corpos.push(imagemDe(s, x, y, Math.max(0.001, escE), e.rotacao || 0, opacidade, 'icone', { texto: e.icone }));
      } else if (e.tipo === 'etiqueta') {
        const s = spriteEtiqueta(e, o.fonte);
        if (sb.versao >= 7 && px) x = naTela(x, s.largura, px[0], W);
        if (e.linha && px) {
          linhas.push({
            forma: 'linha', pontos: [[r2(x), r2(y)], [r2(px[0]), r2(px[1])]],
            largura: r2(12 * u), cor: [0.07, 0.07, 0.07, 1],
            opacidade: r2(clamp(Math.min(k * 3, sai), 0, 1)), papel: 'guia',
          });
          linhas.push({
            forma: 'linha', pontos: [[r2(x), r2(y)], [r2(px[0]), r2(px[1])]],
            largura: r2(5 * u), cor: [1, 1, 1, 1],
            opacidade: r2(clamp(Math.min(k * 3, sai), 0, 1)), papel: 'guia',
          });
          linhas.push({
            forma: 'circulo', x: r2(px[0]), y: r2(px[1]), raio: r2(9 + 2.5 * u),
            cor: [0.07, 0.07, 0.07, 1], opacidade: r2(clamp(Math.min(k * 3, sai), 0, 1)), papel: 'guia',
          });
          linhas.push({
            forma: 'circulo', x: r2(px[0]), y: r2(px[1]), raio: r2(Math.max(1, 9 - 2.5 * u)),
            cor: [1, 0.84, 0.04, 1], opacidade: r2(clamp(Math.min(k * 3, sai), 0, 1)), papel: 'guia',
          });
        }
        corpos.push(imagemDe(s, x, y, Math.max(0.001, escE), 0, opacidade, 'etiqueta', { texto: String(e.texto ?? '') }));
      } else if (e.tipo === 'contador') {
        const dur = e.duracao ?? Math.min(2, (o.ate - o.de) * 0.7);
        const kk = CURVAS.freia(clamp((t - o.de) / dur, 0, 1));
        const v = lerp(e.valorDe ?? 0, e.valorAte ?? e.valor ?? 100, kk);
        const textoValor = `${e.prefixo || ''}${e.abreviar ? abreviar(v) : fmt(v, e.casas ?? 0)}${e.unidade ? ` ${e.unidade}` : ''}`;
        const s = spriteContador(e, tamFonte, textoValor);
        corpos.push(imagemDe(s, x, y, Math.max(0.001, escE), 0, opacidade, 'contador', { texto: textoValor }));
      } else if (e.tipo === 'balao') {
        if (px) { x = px[0] + (e.dx ?? 0.12) * W; y = px[1] + (e.dy ?? -0.06) * H; }
        const s = spriteBalao(e, tamFonte);
        if (sb.versao >= 7 && px) x = naTela(x, s.largura, px[0], W);
        corpos.push(imagemDe(s, x, y, Math.max(0.001, escE), 0, opacidade, 'balao', { texto: String(e.texto ?? '') }));
      } else if (e.tipo === 'lista') {
        const n = (e.itens || []).length;
        const tempos = e.revela || Array.from({ length: n }, (_, i) => o.de + 0.3 + i * Math.min(1.2, (o.ate - o.de - 0.6) / Math.max(1, n)));
        const revelados = tempos.map((tempo) => clamp((t - tempo) / 0.3, 0, 1));
        corpos.push(...elementosLista(e, tamFonte, (e.largura ?? 0.78) * W, revelados, x, y, Math.max(0.001, escE), opacidade));
      } else if (e.tipo === 'grafico') {
        const kk = clamp((t - o.de) / (e.duracao ?? 1.2), 0, 1);
        corpos.push(...elementosGrafico(e, tamFonte, (e.largura ?? 0.7) * W, kk, x, y, Math.max(0.001, escE), opacidade));
      } else if (e.tipo === 'cota' || e.tipo === 'seta_curva') {
        const [ax, ay] = projetar(ponto3d(cena, e.a, t));
        const [bx, by] = projetar(ponto3d(cena, e.b, t));
        const kk = smooth(clamp((t - o.de) / 0.6, 0, 1));
        const ex = lerp(ax, bx, kk);
        const ey = lerp(ay, by, kk);
        if (e.tipo === 'cota') {
          linhas.push({
            forma: 'linha', pontos: [[r2(ax), r2(ay)], [r2(ex), r2(ey)]],
            largura: r2(12 * u), cor: [0.07, 0.07, 0.07, 1], opacidade: r2(sai), papel: 'cota',
          });
          linhas.push({
            forma: 'linha', pontos: [[r2(ax), r2(ay)], [r2(ex), r2(ey)]],
            largura: r2(6 * u), cor: [1, 0.84, 0.04, 1], opacidade: r2(sai), papel: 'cota',
          });
          const nx = -(by - ay); const ny = bx - ax;
          const nl = Math.hypot(nx, ny) || 1;
          const tk = 22 * u;
          for (const [cx, cy] of [[ax, ay], [ex, ey]]) {
            linhas.push({
              forma: 'linha',
              pontos: [
                [r2(cx + (nx / nl) * tk), r2(cy + (ny / nl) * tk)],
                [r2(cx - (nx / nl) * tk), r2(cy - (ny / nl) * tk)],
              ],
              largura: r2(7 * u), cor: [1, 0.84, 0.04, 1], opacidade: r2(sai), papel: 'cota',
            });
          }
          x = (ax + bx) / 2 + (nx / nl) * 50 * u;
          y = (ay + by) / 2 + (ny / nl) * 50 * u;
        } else {
          const mx = (ax + bx) / 2 - (by - ay) * 0.25;
          const my = (ay + by) / 2 + (bx - ax) * 0.25;
          const pontos = [];
          for (let j = 0; j <= 24; j++) {
            const tt = (j / 24) * kk;
            const mt = 1 - tt;
            pontos.push([
              r2(mt * mt * ax + 2 * mt * tt * mx + tt * tt * bx),
              r2(mt * mt * ay + 2 * mt * tt * my + tt * tt * by),
            ]);
          }
          const corCurva = e.cor || '#ffd60a';
          const rgb = [1, 3, 5].map((p) => parseInt(corCurva.slice(p, p + 2), 16) / 255);
          linhas.push({
            forma: 'linha', pontos, largura: r2(20 * u), cor: [0.07, 0.07, 0.07, 1],
            opacidade: r2(sai), papel: 'seta_curva',
          });
          linhas.push({
            forma: 'linha', pontos, largura: r2(10 * u), cor: [...rgb.map(r2), 1],
            opacidade: r2(sai), papel: 'seta_curva',
          });
          if (kk > 0.95) {
            const ang = Math.atan2(by - my, bx - mx);
            const sp = 34 * u;
            linhas.push({
              forma: 'poligono',
              pontos: [
                [r2(bx), r2(by)],
                [r2(bx - Math.cos(ang - 0.5) * sp), r2(by - Math.sin(ang - 0.5) * sp)],
                [r2(bx - Math.cos(ang + 0.5) * sp), r2(by - Math.sin(ang + 0.5) * sp)],
              ],
              cor: [...rgb.map(r2), 1], opacidade: r2(sai), papel: 'seta_curva',
            });
          }
          x = mx; y = my;
        }
        if (e.texto) {
          escE = 1;
          const s = spritePill(String(e.texto), tamFonte);
          corpos.push(imagemDe(s, x, y, 1, 0, sai, e.tipo, { texto: String(e.texto) }));
        }
      } else if (e.tipo === 'janela_rotulo') {
        const s = spritePill(String(e.texto ?? ''), tamFonte);
        corpos.push(imagemDe(s, x, y, Math.max(0.001, escE), 0, opacidade, 'janela_rotulo', { texto: String(e.texto ?? '') }));
      } else {
        avisos.add(`elemento 2D tipo "${e.tipo}" não replicado na camada 2D do pacote`);
      }
    }
    return { vinhetas, linhas, corpos };
  }

  // ---------- efeitos (réplica de engine/efeitos.js + #fx do player) ----------
  // Overlay (holofote/molduras/#fx/explosão/confete) entra na lista 2D na
  // ordem do DOM; o que mexe no canvas 3D (filtro grayscale/blur,
  // transformação zoom/tremor/giro e as câmeras de lupa/janela/tela
  // dividida) vai na anotação `efeitos` do quadro p/ o passe do Rust.
  function spriteRadial(chave, cx, cy, alfaEm) {
    const w = Math.max(2, Math.round(W / 4));
    const h = Math.max(2, Math.round(H / 4));
    const q = (v) => Math.round(v / 8) * 8;
    const [qcx, qcy] = [q(cx), q(cy)];
    return sprite(`radial:${chave}:${qcx},${qcy}`, w, h, (ctx) => {
      const img = ctx.getImageData(0, 0, w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const px = ((x + 0.5) / w) * W;
          const py = ((y + 0.5) / h) * H;
          const d = Math.hypot(px - qcx, py - qcy);
          const [r, g, b, a] = alfaEm(d);
          const i = (y * w + x) * 4;
          img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b;
          img.data[i + 3] = Math.round(clamp(a, 0, 1) * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
    });
  }
  const corHexArr = (hex) => [1, 3, 5].map((pos) => Math.round((parseInt(hex.slice(pos, pos + 2), 16) / 255) * 100) / 100);
  const escXml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // lupa/janela sem "pos": mesmo teste de lugares do efeitos.js (menos
  // cobre personagens — rosto pesa mais — e o alvo da câmera)
  const CAND_PIP = { lupa: [[0.68, 0.36], [0.32, 0.36], [0.7, 0.6], [0.3, 0.6], [0.5, 0.32]], janela: [[0.5, 0.36], [0.5, 0.62], [0.5, 0.3], [0.5, 0.66]] };
  function posicaoLivrePip(cena, tipo, tam, proporcao) {
    const lista = CAND_PIP[tipo];
    if (!caixaEntidade) return lista[0];
    const alvo = cena.def.camera?.alvo;
    const rets = [];
    for (const e of Object.values(cena.ents || {})) {
      if (!(e.tipo === 'personagem' || e.id === alvo) || !e.holder?.visible) continue;
      const caixa = caixaEntidade(cena, e);
      if (!caixa) continue;
      const [x0, y0, x1, y1] = caixa;
      if (e.tipo === 'personagem') {
        rets.push([x0, y0, x1, y1, 1.5]);
        rets.push([x0, y0, x1, y0 + (y1 - y0) * 0.3, 4]);
      } else rets.push([x0, y0, x1, y1, 1]);
    }
    if (!rets.length) return lista[0];
    const w = tam * W;
    const h = tipo === 'lupa' ? w : w * proporcao;
    let melhor = lista[0];
    let menor = Infinity;
    lista.forEach((c, i) => {
      const ax0 = c[0] * W - w / 2; const ay0 = c[1] * H - h / 2;
      const ax1 = ax0 + w; const ay1 = ay0 + h;
      let custo = i * 0.02 * w * h;
      for (const [x0, y0, x1, y1, peso] of rets) {
        custo += peso * Math.max(0, Math.min(ax1, x1) - Math.max(ax0, x0)) * Math.max(0, Math.min(ay1, y1) - Math.max(ay0, y0));
      }
      if (custo < menor) { menor = custo; melhor = c; }
    });
    return melhor;
  }

  function efeitosEm(cena, t, extra = {}) {
    const def = cena.def;
    const tv = extra.tv ?? t;
    const primeira = !!extra.primeira;
    const antes = []; // holofote + molduras (antes da vinheta no DOM)
    const depois = []; // explosão + confete (depois dos globais no DOM)
    const ativos = (tipo, tempo = t) => (def.efeitos || []).filter((f) => f.tipo === tipo
      && tempo >= (f.de ?? f.em ?? def.inicio)
      && tempo < (f.ate ?? (f.em !== undefined ? f.em + 0.9 : def.fim)));
    for (const f of def.efeitos || []) {
      if (!EFEITOS_NOMES.includes(f.tipo)) avisos.add(`efeito tipo "${f.tipo}" desconhecido na camada 2D`);
    }

    // --- canvas: filtro + transformação (aplicar do efeitos.js) ---
    let cinza = 0;
    let zoom = 1;
    let tx = 0;
    let ty = 0;
    let blur = 0;
    let rot = 0;
    for (const f of def.efeitos || []) {
      const de = f.de ?? f.em;
      const ate = f.ate ?? (f.em !== undefined ? f.em + 0.6 : def.fim);
      if (!(t >= de && t < ate)) continue;
      const k = (t - de) / (ate - de);
      const rampa = smooth(clamp(Math.min((t - de) / 0.25, (ate - t) / 0.25), 0, 1));
      if (f.tipo === 'pretoebranco') { cinza = Math.max(cinza, rampa); zoom *= 1 + ((f.zoom ?? 1.12) - 1) * smooth(k); }
      else if (f.tipo === 'zoom') zoom *= 1 + ((f.para ?? 1.2) - 1) * smooth(k);
      else if (f.tipo === 'tremor') { const a = (f.intensidade ?? 0.5) * 9 * u; tx += Math.sin(t * 61) * a; ty += Math.cos(t * 73) * a; }
      else if (f.tipo === 'congelar') { zoom *= 1 + 0.08 * CURVAS.freia(clamp((t - de) / 0.3, 0, 1)); cinza = Math.max(cinza, 0.35 * rampa); }
      else if (f.tipo === 'explosao') { const kk = (t - de) / 0.6; const a = (1 - kk) * 22 * u; tx += Math.sin(t * 71) * a; ty += Math.cos(t * 83) * a; }
      else if (f.tipo === 'rebobinar') cinza = Math.max(cinza, rampa);
    }
    // --- rebobinar: listras de fita + "◀◀" (primeiro filho da raiz no DOM: antes do holofote) ---
    const rb = ativos('rebobinar')[0];
    if (rb) {
      const idade = t - rb.de;
      const k = smooth(clamp(Math.min(idade / 0.25, ((rb.ate ?? def.fim) - t) / 0.25), 0, 1));
      for (const fx of FAIXAS_VHS) {
        antes.push({
          forma: 'retangulo', x: 0, y: r2((((fx[0] + idade * fx[1]) % 1.2) - 0.1) * H), largura: W, altura: r2(fx[2] * u),
          raio: 0, cor: [1, 1, 1, 1], opacidade: r2(fx[3] * k), papel: 'rebobinar',
        });
      }
      const s = spriteSvg('rebobinar', SVG_REBOBINAR, 100, 50, ICONE_REBOBINAR.largura * u, true);
      antes.push({
        forma: 'imagem', textura: s.hash, x: r2(ICONE_REBOBINAR.x * W + s.dx), y: r2(ICONE_REBOBINAR.y * H + s.dy),
        largura: s.largura, altura: s.altura, rotacao: 0,
        opacidade: r2(k * (Math.floor(idade * 2) % 2 ? 0.45 : 1)), papel: 'rebobinar', texto: '◀◀',
      });
    }
    // --- #fx: transições de entrada + clarões ---
    let fx = null; // { cor: [r,g,b], opacidade } ou { circulo: raio }
    const tr = def.transicao;
    const idade = t - def.inicio;
    if (!primeira) {
      if ((tr === 'flash' || tr === 'fade') && idade < 0.3) {
        fx = { cor: tr === 'flash' ? [1, 1, 1] : [0, 0, 0], opacidade: 1 - idade / 0.3 };
      } else if (tr === 'circulo' && idade < 0.5) {
        fx = { circulo: CURVAS.freia(idade / 0.5) * Math.hypot(W, H) * 0.55, opacidade: 1 };
      } else if (tr === 'deslize' && idade < 0.35) blur = Math.max(blur, (1 - idade / 0.35) * 14 * u);
      else if (tr === 'zoom' && idade < 0.4) { const k = 1 - CURVAS.freia(idade / 0.4); zoom *= 1 + 0.35 * k; blur = Math.max(blur, k * 10 * u); }
      else if (tr === 'giro' && idade < 0.45) { const k = 1 - CURVAS.freia(idade / 0.45); rot += -14 * k; zoom *= 1 + 0.3 * k; blur = Math.max(blur, k * 6 * u); }
      else if (tr === 'desfoque' && idade < 0.5) blur = Math.max(blur, (1 - smooth(idade / 0.5)) * 18 * u);
    }
    for (const f of ativos('congelar')) {
      const kk = (t - f.de) / 0.18;
      if (kk < 1) fx = { cor: [1, 1, 1], opacidade: Math.max(fx?.opacidade || 0, 0.7 * (1 - kk)) };
    }

    // --- holofote ---
    const hs = ativos('holofote');
    if (hs.length) {
      const f = hs[0];
      const [x, y] = f.ancora
        ? projetar(ponto3d(cena, { ancora: f.ancora, alturaRel: f.alturaRel ?? 0.5 }, t))
        : [(f.pos?.[0] ?? 0.5) * W, (f.pos?.[1] ?? 0.45) * H];
      const k = smooth(clamp(Math.min((t - f.de) / 0.35, (f.ate - t) / 0.25), 0, 1));
      const r = (f.raio ?? 0.22) * W;
      const alfa = Math.round(0.72 * k * 50) / 50;
      if (alfa > 0) {
        const s = spriteRadial(`holofote:${Math.round(r / 8) * 8}:${alfa}`, x, y,
          (d) => [0, 0, 0, alfa * clamp((d - r) / (0.35 * r), 0, 1)]);
        antes.push({
          forma: 'imagem', textura: s.hash, x: 0, y: 0, largura: W, altura: H,
          rotacao: 0, opacidade: 1, papel: 'holofote',
        });
      }
    }

    // --- lupa / janela / tela dividida (renderPips roda no tempo visual) ---
    const listaPip = [];
    for (const f of def.efeitos || []) {
      if (!(tv >= f.de && tv < f.ate)) continue;
      if (f.tipo === 'lupa' || f.tipo === 'janela') {
        const tam = f.tamanho ?? (f.tipo === 'lupa' ? 0.42 : 0.5);
        listaPip.push({
          f, cam: f.camera, tam, circ: f.tipo === 'lupa', rotulo: f.rotulo,
          pos: f.pos || posicaoLivrePip(cena, f.tipo, tam, f.proporcao ?? 0.75),
        });
      }
      if (f.tipo === 'tela_dividida') {
        listaPip.push({ f, cam: f.a?.camera || f.a, metade: 0, rotulo: f.rotuloA });
        listaPip.push({ f, cam: f.b?.camera || f.b, metade: 1, rotulo: f.rotuloB });
      }
    }
    const pips = [];
    for (const it of listaPip) {
      const k = smooth(clamp(Math.min((tv - it.f.de) / 0.3, (it.f.ate - tv) / 0.2), 0, 1));
      let w; let h; let cx; let cy;
      if (it.metade !== undefined) { w = W / 2; h = H; cx = it.metade ? W * 0.75 : W * 0.25; cy = H / 2; }
      else {
        w = it.tam * W;
        h = it.circ ? w : w * (it.f.proporcao ?? 0.75);
        cx = it.pos[0] * W; cy = it.pos[1] * H;
      }
      const escala = it.metade !== undefined ? 1 : popBack(k);
      const ws = w * escala;
      const hs2 = h * escala;
      const alfa = it.metade !== undefined ? 1 : Math.min(1, k * 2);
      const cam = cameraPip ? cameraPip(cena, it.cam, tv) : null;
      const pipVisivel = alfa > 0.001 && ws > 0 && hs2 > 0;
      if (!cam) {
        if (pipVisivel) avisos.add('lupa/janela/tela dividida sem câmera PiP no exportador');
      } else if (pipVisivel) {
        pips.push({
          tipo: it.metade !== undefined ? 'metade' : it.circ ? 'lupa' : 'janela',
          x: r2(cx - ws / 2), y: r2(cy - hs2 / 2), largura: r2(ws), altura: r2(hs2),
          alfa: r2(alfa), circulo: !!it.circ,
          camera: {
            posicao: cam.posicao.map(r6), alvo: cam.alvo.map(r6), fov: r6(cam.fov),
          },
        });
      }
      // moldura + rótulo (DOM, por cima do PiP e embaixo da vinheta)
      if (alfa > 0.001 && ws > 0 && hs2 > 0) {
        if (it.metade !== undefined) {
          antes.push({
            forma: 'retangulo', x: r2(cx - ws / 2), y: r2(cy - hs2 / 2),
            largura: r2(6 * u), altura: r2(hs2), raio: 0, cor: [1, 1, 1, 1],
            opacidade: r2(alfa), papel: 'moldura',
          });
        } else {
          const esp = (it.circ ? 14 : 10) * u;
          const raio = it.circ ? Math.min(ws, hs2) / 2 : 18 * u;
          antes.push({ // sombra projetada (0 14u 24u rgba(0,0,0,.35), aproximada)
            forma: 'anel', x: r2(cx - ws / 2), y: r2(cy - hs2 / 2 + 14 * u),
            largura: r2(ws), altura: r2(hs2), raio: r2(raio), espessura: r2(esp),
            cor: [0, 0, 0, 0.35], opacidade: r2(alfa), papel: 'moldura',
          });
          antes.push({ // anel externo preto (box-shadow 0 0 0 5u #111)
            forma: 'anel', x: r2(cx - ws / 2 - 5 * u), y: r2(cy - hs2 / 2 - 5 * u),
            largura: r2(ws + 10 * u), altura: r2(hs2 + 10 * u), raio: r2(raio + 5 * u),
            espessura: r2(5 * u), cor: [0.07, 0.07, 0.07, 1],
            opacidade: r2(alfa), papel: 'moldura',
          });
          antes.push({
            forma: 'anel', x: r2(cx - ws / 2), y: r2(cy - hs2 / 2),
            largura: r2(ws), altura: r2(hs2), raio: r2(raio), espessura: r2(esp),
            cor: [1, 1, 1, 1], opacidade: r2(alfa), papel: 'moldura',
          });
        }
        if (it.rotulo) {
          const s = spritePill(String(it.rotulo), 40 * u);
          const pillAlt = s.altura - 2 * s.margem;
          const cyRot = it.metade !== undefined
            ? cy - hs2 / 2 + 0.18 * hs2 + pillAlt / 2
            : cy + hs2 / 2 + 70 * u - pillAlt / 2;
          antes.push({
            forma: 'imagem', textura: s.hash,
            x: r2(cx + s.dx), y: r2(cyRot + s.dy),
            largura: s.largura, altura: s.altura, rotacao: 0,
            opacidade: r2(alfa), papel: 'moldura', texto: String(it.rotulo),
          });
        }
      }
    }
    const dividida = ativos('tela_dividida').length > 0;

    // --- explosão cartoon (estrela POW) + clarão ---
    for (const f of ativos('explosao')) {
      const [x, y] = f.ancora
        ? projetar(ponto3d(cena, { ancora: f.ancora, alturaRel: 0.5 }, t))
        : [(f.pos?.[0] ?? 0.5) * W, (f.pos?.[1] ?? 0.45) * H];
      const k = clamp((t - f.em) / 0.6, 0, 1);
      const s2 = popBack(clamp(k * 2.2, 0, 1)) * (f.tamanho ?? 0.5) * W;
      if (s2 > 0) {
        const pts = Array.from({ length: 24 }, (_, i) => {
          const a = (i / 24) * Math.PI * 2;
          const rr = i % 2 ? 0.55 : 1;
          return `${50 + Math.cos(a) * 48 * rr},${50 + Math.sin(a) * 48 * rr}`;
        }).join(' ');
        const texto = f.texto ?? 'POW!';
        const svg = `<polygon points="${pts}" fill="#ffd60a" stroke="#111" stroke-width="3" stroke-linejoin="round"/>`
          + `<polygon points="${pts}" fill="#ff6d00" transform="translate(50 50) scale(0.6) translate(-50 -50)"/>`
          + (texto !== '' ? `<text x="50" y="58" font-size="20" text-anchor="middle" fill="#fff" stroke="#111" stroke-width="2.4" paint-order="stroke" font-weight="900">${escXml(texto)}</text>` : '');
        const s = spriteSvg(`explosao:${texto}`, svg, 100, 100, s2, true);
        depois.push({
          forma: 'imagem', textura: s.hash, x: r2(x + s.dx), y: r2(y + s.dy),
          largura: s.largura, altura: s.altura, rotacao: 0,
          opacidade: r2(1 - k * k), papel: 'explosao', texto: String(texto),
        });
      }
      if (k < 0.12) {
        fx = { cor: [1, 1, 1], opacidade: Math.max(fx?.opacidade || 0, 0.8 * (1 - k / 0.12)) };
      }
    }

    // --- confete ---
    const cf = ativos('confete');
    if (cf.length) {
      const f = cf[0];
      const CORES_CONF = ['#ffd60a', '#ff4fa3', '#2fd0ff', '#2fb344', '#ff9800', '#ffffff', '#ab47bc'];
      const idade2 = t - f.de;
      const opacidade = clamp((f.ate - t) / 0.4, 0, 1);
      for (let i = 0; i < 90; i++) {
        const px = hash(i, 1);
        const v = 0.25 + hash(i, 2) * 0.35;
        const g = hash(i, 3) * 6;
        const wPeca = (10 + hash(i, 4) * 14) * u;
        const fase = hash(i, 5) * 10;
        const yy = ((idade2 * v + fase * 0.1) % 1.15) - 0.1;
        const xx = px + Math.sin(idade2 * 2 + g) * 0.03;
        const larg = wPeca * Math.abs(Math.cos(idade2 * 6 + g));
        if (larg < 0.5) continue;
        depois.push({
          forma: 'retangulo', x: r2(xx * W - larg / 2), y: r2(yy * H - wPeca * 0.25),
          largura: r2(larg), altura: r2(wPeca * 0.5), raio: r2(2 * u),
          rotacao: r2(idade2 * 300 + g * 60),
          cor: [...corHexArr(CORES_CONF[i % CORES_CONF.length]), 1],
          opacidade: r2(opacidade), papel: 'confete',
        });
      }
    }

    // --- relâmpago da tempestade (player.js, depois do aplicar) ---
    if (extra.clima === 'tempestade') {
      const fase = t % 5.3;
      if (fase < 0.16 && (fx?.opacidade || 0) < 0.5) {
        fx = { cor: corHexArr('#eef4ff'), opacidade: fase < 0.05 || fase > 0.1 ? 0.55 : 0.15 };
      }
    }
    const fxEls = [];
    if (fx && fx.opacidade > 0.001) {
      if (fx.circulo !== undefined) {
        const r = fx.circulo;
        const s = spriteRadial(`fx-circulo:${Math.round(r / 8) * 8}`, W / 2, H * 0.45,
          (d) => [0, 0, 0, clamp((d - r) / 2, 0, 1)]);
        fxEls.push({
          forma: 'imagem', textura: s.hash, x: 0, y: 0, largura: W, altura: H,
          rotacao: 0, opacidade: r2(fx.opacidade), papel: 'fx',
        });
      } else {
        fxEls.push({
          forma: 'retangulo', x: 0, y: 0, largura: W, altura: H, raio: 0,
          cor: [...fx.cor, 1], opacidade: r2(fx.opacidade), papel: 'fx',
        });
      }
    }

    const canvas = {
      cinza: r6(cinza), blur: r6(blur), zoom: r6(zoom),
      tx: r6(tx), ty: r6(ty), rot: r6(rot),
    };
    const canvasMexe = cinza > 0.001 || blur > 0.05 || Math.abs(zoom - 1) > 0.0001
      || Math.abs(tx) > 0.01 || Math.abs(ty) > 0.01 || Math.abs(rot) > 0.001;
    const anotacao = canvasMexe || pips.length || dividida
      ? { canvas, dividida, pips }
      : null;
    return { antes, fxEls, depois, anotacao };
  }

  // lista completa do quadro, na ordem do DOM do player, + anotacao de
  // efeitos (canvas/PiP) p/ o passe do Rust. extra: { tv, clima, primeira }
  function quadroEm(cena, t, extra = {}) {
    const ef = efeitosEm(cena, t, extra);
    const { vinhetas, linhas, corpos } = elementosCena(cena, t);
    const { elementos: textos, tituloVisivel } = elementosTextos(cena, t);
    const legenda = elementoLegenda(t, tituloVisivel);
    const elementos = [
      ...ef.antes, ...vinhetas, ...linhas, ...corpos, ...textos,
      ...(legenda ? [legenda] : []),
      ...ef.fxEls,
      ...elementosGlobais(t),
      ...ef.depois,
    ].filter((el) => el.opacidade > 0.001 && (el.forma !== 'imagem' || (el.largura > 0 && el.altura > 0)));
    return { elementos, efeitos: ef.anotacao };
  }
  function elementosEm(cena, t, extra = {}) {
    return quadroEm(cena, t, extra).elementos;
  }

  return { elementosEm, quadroEm, sprites, avisos };
}
