// Canvas 2D de verdade em Node, sem navegador e sem dependência (etapa 11).
//
// Por quê: placas/escritas/fundos do kit desenham a textura num <canvas>.
// O exportador usava um canvas mudo (aceitava as chamadas, não guardava
// pixel), então o texto não atravessava para o pacote .mmcena. Este módulo
// é o subconjunto de Canvas2D que o kit realmente usa (medido por grep em
// engine/ + assets/): fillRect/clearRect, caminho (moveTo/lineTo/rect/
// roundRect/arc/closePath) + fill/stroke/clip, save/restore, transformações
// (translate/rotate/scale/setTransform), gradiente radial/linear,
// globalAlpha, globalCompositeOperation (source-over/destination-out),
// sombra (shadowColor/shadowBlur, o brilho do neon) e texto
// (fillText/strokeText/measureText).
//
// Texto: fonte TrueType REAL do sistema, lida aqui (cmap/glyf/hmtx, glifos
// simples e compostos — acentos são compostos). As fontes pedidas pelo kit
// (Montserrat ExtraBold, Arial Black, Comic Sans...) não existem nesta
// máquina; usa-se a sans pesada que existe (Noto Sans Black/ExtraBold/Bold
// aqui; Arial Bold no Windows), pelo peso pedido. Qual arquivo foi usado
// (nome + sha256) fica registrado em `fontesUsadas()` e vai para o
// manifesto do pacote — substituição declarada, nunca silenciosa. Sem
// nenhuma fonte conhecida no sistema, fillText lança erro claro (não
// inventa letra). Emoji fora da fonte vira .notdef, como num sistema sem
// fonte de emoji; declarado no relatório da etapa.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';

// ---------- fonte TrueType ----------

// candidatos por peso (900/800/700/400), na ordem: o que existir primeiro.
// Inclui caminhos de Linux e Windows p/ o exportador rodar no PC do criador.
const CANDIDATAS = {
  900: [
    '/usr/share/fonts/truetype/noto/NotoSans-Black.ttf',
    'C:\\Windows\\Fonts\\ariblk.ttf', // Arial Black
    '/usr/share/fonts/truetype/noto/NotoSans-ExtraBold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  ],
  800: [
    '/usr/share/fonts/truetype/noto/NotoSans-ExtraBold.ttf',
    '/usr/share/fonts/truetype/noto/NotoSans-Black.ttf',
    'C:\\Windows\\Fonts\\arialbd.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  ],
  700: [
    '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    'C:\\Windows\\Fonts\\arialbd.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  ],
  400: [
    '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    'C:\\Windows\\Fonts\\arial.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  ],
};

class FonteTTF {
  constructor(caminho) {
    this.caminho = caminho;
    this.nome = basename(caminho);
    const buf = readFileSync(caminho);
    this.sha256 = createHash('sha256').update(buf).digest('hex');
    this.buf = buf;
    const u16 = (p) => buf.readUInt16BE(p);
    const i16 = (p) => buf.readInt16BE(p);
    const u32 = (p) => buf.readUInt32BE(p);
    this.tabelas = {};
    const n = u16(4);
    for (let i = 0; i < n; i++) {
      const p = 12 + i * 16;
      this.tabelas[buf.toString('latin1', p, p + 4)] = { offset: u32(p + 8), tamanho: u32(p + 12) };
    }
    for (const t of ['cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp']) {
      if (!this.tabelas[t]) throw new Error(`fonte ${this.nome} sem tabela ${t} (não é TrueType glyf)`);
    }
    this.unidadesEm = u16(this.tabelas.head.offset + 18);
    this.locaLongo = i16(this.tabelas.head.offset + 50) === 1;
    this.numGlifos = u16(this.tabelas.maxp.offset + 4);
    this.numMetricas = u16(this.tabelas.hhea.offset + 34);
    this.ascendente = i16(this.tabelas.hhea.offset + 4) / this.unidadesEm;
    this.descendente = i16(this.tabelas.hhea.offset + 6) / this.unidadesEm;
    this.cmap = this.#lerCmap();
    this.cacheGlifo = new Map();
    this.cacheCaractere = new Map(); // etapa 12: cp -> {glifo, avanco}
    this.semGlifo = 0; // caracteres que caíram no .notdef
  }

  #lerCmap() {
    const buf = this.buf;
    const base = this.tabelas.cmap.offset;
    const n = buf.readUInt16BE(base + 2);
    let melhor = null;
    for (let i = 0; i < n; i++) {
      const plataforma = buf.readUInt16BE(base + 4 + i * 8);
      const codificacao = buf.readUInt16BE(base + 6 + i * 8);
      const offset = buf.readUInt32BE(base + 8 + i * 8);
      const formato = buf.readUInt16BE(base + offset);
      const nota = (plataforma === 3 && codificacao === 10 ? 4 : plataforma === 0 ? 3 : plataforma === 3 && codificacao === 1 ? 2 : 1)
        + (formato === 12 ? 0.5 : formato === 4 ? 0.25 : 0);
      if ((formato === 4 || formato === 12) && (!melhor || nota > melhor.nota)) {
        melhor = { nota, formato, p: base + offset };
      }
    }
    if (!melhor) throw new Error(`fonte ${this.nome} sem cmap formato 4/12`);
    return melhor;
  }

  glifoDoCaractere(cp) {
    const buf = this.buf;
    const { formato, p } = this.cmap;
    if (formato === 12) {
      const grupos = buf.readUInt32BE(p + 12);
      let lo = 0;
      let hi = grupos - 1;
      while (lo <= hi) {
        const meio = (lo + hi) >> 1;
        const g = p + 16 + meio * 12;
        const ini = buf.readUInt32BE(g);
        const fim = buf.readUInt32BE(g + 4);
        if (cp < ini) hi = meio - 1;
        else if (cp > fim) lo = meio + 1;
        else return buf.readUInt32BE(g + 8) + (cp - ini);
      }
      return 0;
    }
    // formato 4 (BMP)
    if (cp > 0xffff) return 0;
    const segCount = buf.readUInt16BE(p + 6) / 2;
    const fimCod = p + 14;
    const iniCod = fimCod + 2 * segCount + 2;
    const delta = iniCod + 2 * segCount;
    const faixa = delta + 2 * segCount;
    for (let i = 0; i < segCount; i++) {
      if (cp <= buf.readUInt16BE(fimCod + i * 2)) {
        const ini = buf.readUInt16BE(iniCod + i * 2);
        if (cp < ini) return 0;
        const d = buf.readInt16BE(delta + i * 2);
        const ro = buf.readUInt16BE(faixa + i * 2);
        if (ro === 0) return (cp + d) & 0xffff;
        const pos = faixa + i * 2 + ro + (cp - ini) * 2;
        const g = buf.readUInt16BE(pos);
        return g === 0 ? 0 : (g + d) & 0xffff;
      }
    }
    return 0;
  }

  // glifo + avanço de um caractere, com cache (measureText e o desenho
  // pedem os dois p/ cada letra, quadro a quadro nas escritas animadas)
  caractere(cp) {
    let entrada = this.cacheCaractere.get(cp);
    if (!entrada) {
      const glifo = this.glifoDoCaractere(cp);
      entrada = { glifo, avanco: this.avanco(glifo) };
      this.cacheCaractere.set(cp, entrada);
    }
    return entrada;
  }

  avanco(glifo) {
    const i = Math.min(glifo, this.numMetricas - 1);
    return this.buf.readUInt16BE(this.tabelas.hmtx.offset + i * 4) / this.unidadesEm;
  }

  #offsetGlifo(glifo) {
    const loca = this.tabelas.loca.offset;
    const a = this.locaLongo ? this.buf.readUInt32BE(loca + glifo * 4) : this.buf.readUInt16BE(loca + glifo * 2) * 2;
    const b = this.locaLongo ? this.buf.readUInt32BE(loca + (glifo + 1) * 4) : this.buf.readUInt16BE(loca + (glifo + 1) * 2) * 2;
    return a === b ? -1 : this.tabelas.glyf.offset + a;
  }

  // contornos do glifo em unidades de em (y p/ cima), curvas já achatadas
  contornos(glifo) {
    if (this.cacheGlifo.has(glifo)) return this.cacheGlifo.get(glifo);
    const resultado = this.#contornos(glifo, 0);
    this.cacheGlifo.set(glifo, resultado);
    return resultado;
  }

  #contornos(glifo, profundidade) {
    const buf = this.buf;
    const p = this.#offsetGlifo(glifo);
    if (p < 0 || profundidade > 4) return [];
    const numContornos = buf.readInt16BE(p);
    if (numContornos < 0) {
      // composto (acentos): soma os componentes com deslocamento/escala
      const out = [];
      let q = p + 10;
      for (;;) {
        const flags = buf.readUInt16BE(q);
        const componente = buf.readUInt16BE(q + 2);
        q += 4;
        let dx = 0;
        let dy = 0;
        if (flags & 0x0001) {
          dx = buf.readInt16BE(q); dy = buf.readInt16BE(q + 2); q += 4;
        } else {
          dx = buf.readInt8(q); dy = buf.readInt8(q + 1); q += 2;
        }
        if (!(flags & 0x0002)) { dx = 0; dy = 0; } // casamento de pontos: não usado nas fontes da lista
        let sx = 1; let sy = 1; let s01 = 0; let s10 = 0;
        const f2 = () => { const v = buf.readInt16BE(q) / 16384; q += 2; return v; };
        if (flags & 0x0008) { sx = f2(); sy = sx; }
        else if (flags & 0x0040) { sx = f2(); sy = f2(); }
        else if (flags & 0x0080) { sx = f2(); s01 = f2(); s10 = f2(); sy = f2(); }
        const em = this.unidadesEm;
        for (const contorno of this.#contornos(componente, profundidade + 1)) {
          out.push(contorno.map(([x, y]) => [
            (x * em * sx + y * em * s01 + dx) / em,
            (x * em * s10 + y * em * sy + dy) / em,
          ]));
        }
        if (!(flags & 0x0020)) break;
      }
      return out;
    }
    const fins = [];
    for (let i = 0; i < numContornos; i++) fins.push(buf.readUInt16BE(p + 10 + i * 2));
    const totalPontos = numContornos ? fins[numContornos - 1] + 1 : 0;
    let q = p + 10 + numContornos * 2;
    q += 2 + buf.readUInt16BE(q); // instruções
    const flags = [];
    while (flags.length < totalPontos) {
      const f = buf[q++];
      flags.push(f);
      if (f & 0x08) {
        const repete = buf[q++];
        for (let i = 0; i < repete; i++) flags.push(f);
      }
    }
    const xs = [];
    let x = 0;
    for (let i = 0; i < totalPontos; i++) {
      const f = flags[i];
      if (f & 0x02) { const d = buf[q++]; x += (f & 0x10) ? d : -d; }
      else if (!(f & 0x10)) { x += buf.readInt16BE(q); q += 2; }
      xs.push(x);
    }
    const ys = [];
    let y = 0;
    for (let i = 0; i < totalPontos; i++) {
      const f = flags[i];
      if (f & 0x04) { const d = buf[q++]; y += (f & 0x20) ? d : -d; }
      else if (!(f & 0x20)) { y += buf.readInt16BE(q); q += 2; }
      ys.push(y);
    }
    const em = this.unidadesEm;
    const out = [];
    let inicio = 0;
    for (const fim of fins) {
      const pontos = [];
      for (let i = inicio; i <= fim; i++) pontos.push([xs[i] / em, ys[i] / em, !!(flags[i] & 0x01)]);
      out.push(achatarContorno(pontos));
      inicio = fim + 1;
    }
    return out;
  }
}

// contorno TrueType (quadráticas, pontos fora da curva) -> polígono
function achatarContorno(pontos) {
  if (!pontos.length) return [];
  const n = pontos.length;
  const meio = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, true];
  // ponto inicial sobre a curva (real ou implícito)
  let atual;
  let indice;
  if (pontos[0][2]) { atual = pontos[0]; indice = 1; }
  else if (pontos[n - 1][2]) { atual = pontos[n - 1]; indice = 0; }
  else { atual = meio(pontos[n - 1], pontos[0]); indice = 0; }
  const poligono = [[atual[0], atual[1]]];
  let controle = null;
  for (let k = 0; k < n; k++) {
    const p = pontos[(indice + k) % n];
    if (p[2]) {
      if (controle) curvaQuadratica(poligono, atual, controle, p);
      else poligono.push([p[0], p[1]]);
      atual = p;
      controle = null;
    } else if (controle) {
      const implicito = meio(controle, p);
      curvaQuadratica(poligono, atual, controle, implicito);
      atual = implicito;
      controle = p;
    } else {
      controle = p;
    }
  }
  if (controle) curvaQuadratica(poligono, atual, controle, poligono[0]);
  return poligono;
}

function curvaQuadratica(poligono, a, c, b) {
  const passos = 12;
  for (let i = 1; i <= passos; i++) {
    const t = i / passos;
    const u = 1 - t;
    poligono.push([
      u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
    ]);
  }
}

const fontesCarregadas = new Map(); // peso -> FonteTTF | null
function fonteParaPeso(peso) {
  const chave = peso >= 900 ? 900 : peso >= 800 ? 800 : peso >= 600 ? 700 : 400;
  if (!fontesCarregadas.has(chave)) {
    let fonte = null;
    for (const caminho of CANDIDATAS[chave]) {
      if (existsSync(caminho)) { fonte = new FonteTTF(caminho); break; }
    }
    fontesCarregadas.set(chave, fonte);
  }
  return fontesCarregadas.get(chave);
}

// o que foi usado de verdade (p/ manifesto/relatório; nada escondido)
export function fontesUsadas() {
  return [...fontesCarregadas.entries()]
    .filter(([, f]) => f)
    .map(([peso, f]) => ({ peso, arquivo: f.nome, sha256: f.sha256, caracteresSemGlifo: f.semGlifo }));
}

// ---------- cor ----------

const CORES_NOME = {
  black: [0, 0, 0, 1], white: [255, 255, 255, 1], red: [255, 0, 0, 1],
  green: [0, 128, 0, 1], blue: [0, 0, 255, 1], yellow: [255, 255, 0, 1],
  transparent: [0, 0, 0, 0], gray: [128, 128, 128, 1], grey: [128, 128, 128, 1],
};

// etapa 12: cache de cor analisada (a mesma string volta milhares de vezes
// nos risquinhos de giz/placas). Quem recebe não altera o array.
const cacheCor = new Map();
function analisarCor(valor) {
  if (typeof valor !== 'string') return null; // gradiente/objeto
  const emCache = cacheCor.get(valor);
  if (emCache) return emCache;
  const cor = analisarCorSemCache(valor);
  if (cacheCor.size >= 4096) cacheCor.clear();
  cacheCor.set(valor, cor);
  return cor;
}
function analisarCorSemCache(valor) {
  const s = valor.trim().toLowerCase();
  if (CORES_NOME[s]) return CORES_NOME[s];
  const hex = s.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length === 6) h += 'ff';
    if (h.length === 8) {
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16), parseInt(h.slice(6, 8), 16) / 255];
    }
  }
  const rgb = s.match(/^rgba?\(([^)]+)\)$/);
  if (rgb) {
    const partes = rgb[1].split(',').map((p) => parseFloat(p));
    if (partes.length >= 3) return [partes[0], partes[1], partes[2], partes[3] ?? 1];
  }
  throw new Error(`canvas2d: cor não suportada "${valor}"`);
}

class Gradiente {
  constructor(tipo, coords) {
    this.tipo = tipo;
    this.coords = coords;
    this.paradas = [];
  }
  addColorStop(posicao, cor) {
    this.paradas.push([posicao, analisarCor(cor)]);
    this.paradas.sort((a, b) => a[0] - b[0]);
  }
  corEm(x, y) {
    return this.corEmPara(x, y, [0, 0, 0, 0]);
  }
  // etapa 12: mesma conta de corEm, sem alocar array por pixel (o #compor
  // chama isto por pixel do gradiente; valores idênticos, pixel igual)
  corEmPara(x, y, saida) {
    const c = this.coords;
    let t;
    if (this.tipo === 'radial') {
      const [x0, y0, r0, x1, y1, r1] = c;
      // aproximação usual (centros iguais no uso do kit): distância ao centro
      const d = Math.hypot(x - x1, y - y1);
      t = r1 === r0 ? (d <= r0 ? 0 : 1) : (d - r0) / (r1 - r0);
      void x0; void y0;
    } else {
      const [x0, y0, x1, y1] = c;
      const dx = x1 - x0;
      const dy = y1 - y0;
      t = dx * dx + dy * dy === 0 ? 0 : ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy);
    }
    t = Math.min(1, Math.max(0, t));
    const paradas = this.paradas;
    if (!paradas.length) { saida[0] = 0; saida[1] = 0; saida[2] = 0; saida[3] = 0; return saida; }
    if (t <= paradas[0][0]) {
      const c0 = paradas[0][1];
      saida[0] = c0[0]; saida[1] = c0[1]; saida[2] = c0[2]; saida[3] = c0[3];
      return saida;
    }
    for (let i = 1; i < paradas.length; i++) {
      if (t <= paradas[i][0]) {
        const [p0, c0] = paradas[i - 1];
        const [p1, c1] = paradas[i];
        const k = p1 === p0 ? 0 : (t - p0) / (p1 - p0);
        for (let j = 0; j < 4; j++) saida[j] = c0[j] + (c1[j] - c0[j]) * k;
        return saida;
      }
    }
    const cN = paradas[paradas.length - 1][1];
    saida[0] = cN[0]; saida[1] = cN[1]; saida[2] = cN[2]; saida[3] = cN[3];
    return saida;
  }
}

// ---------- rasterização ----------

const LITTLE_ENDIAN = new Uint32Array(new Uint8Array([1, 0, 0, 0]).buffer)[0] === 1;

// cobertura (0..1) de polígonos por varredura: 4 sub-linhas por pixel,
// cobertura em x analítica no trecho. Regra nonzero (a do canvas/fonte).
// Etapa 12 (pixel idêntico, só menos trabalho): arestas ativas por sub-linha
// (antes: todas as arestas em todas as sub-linhas — texto de placa tem
// milhares de arestas), trecho interior cheio sem min/max por pixel e
// retângulo alinhado aos eixos calculado direto. A ordem das somas em cov
// não muda: sub-linha a sub-linha, cruzamentos ordenados por x (empate pela
// ordem original da aresta, como o sort estável de antes).
function cobertura(poligonos, largura, altura) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  const arestas = [];
  for (const poligono of poligonos) {
    for (let i = 0; i < poligono.length; i++) {
      const [x1, y1] = poligono[i];
      const [x2, y2] = poligono[(i + 1) % poligono.length];
      if (x1 < minX) minX = x1;
      if (x1 > maxX) maxX = x1;
      if (y1 < minY) minY = y1;
      if (y1 > maxY) maxY = y1;
      if (y1 !== y2) arestas.push([x1, y1, x2, y2, arestas.length, Math.min(y1, y2), Math.max(y1, y2)]);
    }
  }
  const x0 = Math.max(0, Math.floor(minX));
  const y0 = Math.max(0, Math.floor(minY));
  const x1 = Math.min(largura, Math.ceil(maxX));
  const y1 = Math.min(altura, Math.ceil(maxY));
  if (x1 <= x0 || y1 <= y0 || !arestas.length) return null;
  const w = x1 - x0;
  const h = y1 - y0;
  const cov = new Float32Array(w * h);
  const SUB = 4;

  // retângulo alinhado (fillRect/clearRect/clip/rect): um polígono de 4
  // cantos (5 com fechamento) com x em {minX,maxX} e y em {minY,maxY}
  if (poligonos.length === 1 && (poligonos[0].length === 4 || poligonos[0].length === 5)
    && minX < maxX && minY < maxY
    && poligonos[0].every(([px, py], i, p) => (px === minX || px === maxX) && (py === minY || py === maxY)
      && (px === p[(i + 1) % p.length][0] || py === p[(i + 1) % p.length][1]))) {
    const xa = Math.max(x0, minX);
    const xb = Math.min(x1, maxX);
    // valor da coluna por nº de sub-linhas dentro (0..4), somando sobre/SUB
    // em Float32 como a varredura geral somaria
    const porContagem = [null];
    for (let c = 1; c <= SUB; c++) {
      const linha = new Float32Array(w);
      for (let px = Math.floor(xa); px < Math.ceil(xb); px++) {
        const sobre = Math.min(xb, px + 1) - Math.max(xa, px);
        if (sobre > 0) for (let s = 0; s < c; s++) linha[px - x0] += sobre / SUB;
      }
      porContagem.push(linha);
    }
    for (let linha = y0; linha < y1; linha++) {
      let dentro = 0;
      for (let s = 0; s < SUB; s++) {
        const y = linha + (s + 0.5) / SUB;
        if (minY <= y && y < maxY) dentro++;
      }
      if (dentro) cov.set(porContagem[dentro], (linha - y0) * w);
    }
    // cheia: cobertura 1 em toda a caixa (quem compoe/limpa nao precisa
    // varrer cov pixel a pixel p/ achar os trechos cheios)
    const cheia = minX <= x0 && maxX >= x1 && minY <= y0 && maxY >= y1;
    return { x0, y0, w, h, cov, cheia };
  }

  // arestas ordenadas pelo y mínimo; ativa = minY <= y < maxY (a mesma
  // condição de cruzamento de antes)
  const ordenadas = [...arestas].sort((a, b) => a[5] - b[5]);
  let proxima = 0;
  const ativas = [];
  // cruzamentos reaproveitados entre sub-linhas (antes: array novo +
  // filter novo a cada sub-linha; valores e ordem de soma identicos)
  const cruzamentos = [];
  const poolCruzamentos = [];
  for (let linha = y0; linha < y1; linha++) {
    for (let s = 0; s < SUB; s++) {
      const y = linha + (s + 0.5) / SUB;
      while (proxima < ordenadas.length && ordenadas[proxima][5] <= y) {
        ativas.push(ordenadas[proxima++]);
      }
      if (ativas.length) {
        let vivas = 0;
        for (let i = 0; i < ativas.length; i++) {
          if (ativas[i][6] > y) ativas[vivas++] = ativas[i];
        }
        ativas.length = vivas;
      }
      if (!ativas.length) continue;
      cruzamentos.length = 0;
      for (const [ex1, ey1, ex2, ey2, ordem] of ativas) {
        let cruzamento = poolCruzamentos[cruzamentos.length];
        if (!cruzamento) {
          cruzamento = [0, 0, 0];
          poolCruzamentos.push(cruzamento);
        }
        cruzamento[0] = ex1 + ((y - ey1) / (ey2 - ey1)) * (ex2 - ex1);
        cruzamento[1] = ey2 > ey1 ? 1 : -1;
        cruzamento[2] = ordem;
        cruzamentos.push(cruzamento);
      }
      cruzamentos.sort((a, b) => (a[0] - b[0]) || (a[2] - b[2]));
      let enrolamento = 0;
      for (let i = 0; i < cruzamentos.length - 1; i++) {
        enrolamento += cruzamentos[i][1];
        if (enrolamento === 0) continue;
        const xa = Math.max(x0, cruzamentos[i][0]);
        const xb = Math.min(x1, cruzamentos[i + 1][0]);
        if (xb <= xa) continue;
        const base = (linha - y0) * w - x0;
        const primeiro = Math.floor(xa);
        const ultimo = Math.ceil(xb) - 1;
        // bordas com a conta de antes; interior cheio (sobre = 1 exato)
        // em laco proprio, somando 1/SUB por pixel como antes
        const iniCheio = Math.max(primeiro, Math.floor(xa) + 1);
        const fimCheio = Math.min(ultimo, Math.ceil(xb) - 2);
        for (let px = primeiro; px <= ultimo; px++) {
          if (px >= iniCheio && px <= fimCheio) {
            for (; px <= fimCheio; px++) cov[base + px] += 1 / SUB;
            px--;
            continue;
          }
          const sobre = Math.min(xb, px + 1) - Math.max(xa, px);
          if (sobre > 0) cov[base + px] += sobre / SUB;
        }
      }
    }
  }
  return { x0, y0, w, h, cov };
}

// contorno de traço (stroke) de uma polilinha: desloca dos dois lados,
// junção em bisel, ponta redonda quando pedido
function poligonoDeTraco(brutos, larguraTraco, fechado, pontaRedonda) {
  const metade = larguraTraco / 2;
  // ponto repetido não tem direção e viraria um espinho no traço
  const igual = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
  const pontos = brutos.filter((p, i) => i === 0 || !igual(p, brutos[i - 1]));
  if (fechado && pontos.length > 1 && igual(pontos[0], pontos[pontos.length - 1])) pontos.pop();
  const n = pontos.length;
  if (n < 2) return [];
  const esquerda = [];
  const direita = [];
  const normal = (a, b) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const tam = Math.hypot(dx, dy) || 1;
    return [-dy / tam, dx / tam];
  };
  for (let i = 0; i < n; i++) {
    const anterior = pontos[fechado ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const proximo = pontos[fechado ? (i + 1) % n : Math.min(n - 1, i + 1)];
    // nas pontas do traço aberto só existe um lado: usa a direção dele nos dois
    const semAntes = !fechado && i === 0; const semDepois = !fechado && i === n - 1;
    const n1 = semAntes ? normal(pontos[i], proximo) : normal(anterior, pontos[i]);
    const n2 = semDepois ? n1 : normal(pontos[i], proximo);
    let mx = n1[0] + n2[0];
    let my = n1[1] + n2[1];
    const tam = Math.hypot(mx, my);
    if (tam < 1e-6) { mx = n2[0]; my = n2[1]; } else { mx /= tam; my /= tam; }
    const cos = Math.max(0.35, mx * n2[0] + my * n2[1]);
    const d = metade / cos;
    esquerda.push([pontos[i][0] + mx * d, pontos[i][1] + my * d]);
    direita.push([pontos[i][0] - mx * d, pontos[i][1] - my * d]);
  }
  // traço fechado é um anel: duas voltas (num polígono só, ficava uma fresta entre o último ponto e o primeiro)
  if (fechado) return [esquerda, direita.reverse()];
  const poligono = [...esquerda];
  if (!fechado && pontaRedonda) {
    const centro = pontos[n - 1];
    const [nx, ny] = normal(pontos[n - 2], centro);
    for (let i = 1; i < 8; i++) {
      const a = (i / 8) * Math.PI;
      // o arco passa pela frente da ponta (antes virava para dentro e a ponta saía mordida)
      poligono.push([centro[0] + (nx * Math.cos(a) + ny * Math.sin(a)) * metade,
        centro[1] + (ny * Math.cos(a) - nx * Math.sin(a)) * metade]);
    }
  }
  poligono.push(...direita.reverse());
  if (!fechado && pontaRedonda) {
    const centro = pontos[0];
    const [nx, ny] = normal(centro, pontos[1]);
    for (let i = 1; i < 8; i++) {
      const a = (i / 8) * Math.PI;
      poligono.push([centro[0] + (-nx * Math.cos(a) - ny * Math.sin(a)) * metade,
        centro[1] + (-ny * Math.cos(a) + nx * Math.sin(a)) * metade]);
    }
  }
  return [poligono];
}

// ---------- contexto 2D ----------

const ESTADO_PADRAO = () => ({
  fillStyle: '#000000', strokeStyle: '#000000', font: '10px sans-serif',
  textAlign: 'start', textBaseline: 'alphabetic', lineWidth: 1,
  lineJoin: 'miter', lineCap: 'butt', globalAlpha: 1,
  globalCompositeOperation: 'source-over',
  shadowColor: 'rgba(0, 0, 0, 0)', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
  transformacao: [1, 0, 0, 1, 0, 0], mascaraRecorte: null,
});

export class Contexto2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.estado = ESTADO_PADRAO();
    this.pilha = [];
    this.caminho = []; // subcaminhos em coordenadas de dispositivo
    this.atual = null;
  }

  // propriedades de estilo delegam p/ o estado (save/restore)
  get fillStyle() { return this.estado.fillStyle; }
  set fillStyle(v) { this.estado.fillStyle = v; }
  get strokeStyle() { return this.estado.strokeStyle; }
  set strokeStyle(v) { this.estado.strokeStyle = v; }
  get font() { return this.estado.font; }
  set font(v) { this.estado.font = v; }
  get textAlign() { return this.estado.textAlign; }
  set textAlign(v) { this.estado.textAlign = v; }
  get textBaseline() { return this.estado.textBaseline; }
  set textBaseline(v) { this.estado.textBaseline = v; }
  get lineWidth() { return this.estado.lineWidth; }
  set lineWidth(v) { this.estado.lineWidth = v; }
  get lineJoin() { return this.estado.lineJoin; }
  set lineJoin(v) { this.estado.lineJoin = v; }
  get lineCap() { return this.estado.lineCap; }
  set lineCap(v) { this.estado.lineCap = v; }
  get globalAlpha() { return this.estado.globalAlpha; }
  set globalAlpha(v) { this.estado.globalAlpha = v; }
  get globalCompositeOperation() { return this.estado.globalCompositeOperation; }
  set globalCompositeOperation(v) { this.estado.globalCompositeOperation = v; }
  get shadowColor() { return this.estado.shadowColor; }
  set shadowColor(v) { this.estado.shadowColor = v; }
  get shadowBlur() { return this.estado.shadowBlur; }
  set shadowBlur(v) { this.estado.shadowBlur = v; }
  get shadowOffsetX() { return this.estado.shadowOffsetX; }
  set shadowOffsetX(v) { this.estado.shadowOffsetX = v; }
  get shadowOffsetY() { return this.estado.shadowOffsetY; }
  set shadowOffsetY(v) { this.estado.shadowOffsetY = v; }

  save() {
    this.pilha.push({ ...this.estado, transformacao: [...this.estado.transformacao] });
  }
  restore() {
    if (this.pilha.length) this.estado = this.pilha.pop();
  }
  #aplicar(m) {
    const [a, b, c, d, e, f] = this.estado.transformacao;
    this.estado.transformacao = [
      a * m[0] + c * m[1], b * m[0] + d * m[1],
      a * m[2] + c * m[3], b * m[2] + d * m[3],
      a * m[4] + c * m[5] + e, b * m[4] + d * m[5] + f,
    ];
  }
  translate(x, y) { this.#aplicar([1, 0, 0, 1, x, y]); }
  rotate(angulo) {
    const cos = Math.cos(angulo);
    const sen = Math.sin(angulo);
    this.#aplicar([cos, sen, -sen, cos, 0, 0]);
  }
  scale(x, y) { this.#aplicar([x, 0, 0, y, 0, 0]); }
  transform(a, b, c, d, e, f) { this.#aplicar([a, b, c, d, e, f]); }
  setTransform(a, b, c, d, e, f) { this.estado.transformacao = [a, b, c, d, e, f]; }
  resetTransform() { this.estado.transformacao = [1, 0, 0, 1, 0, 0]; }

  #ponto(x, y) {
    const [a, b, c, d, e, f] = this.estado.transformacao;
    return [a * x + c * y + e, b * x + d * y + f];
  }
  #escalaMedia() {
    const [a, b, c, d] = this.estado.transformacao;
    return Math.sqrt(Math.abs(a * d - b * c)) || 1;
  }

  beginPath() { this.caminho = []; this.atual = null; }
  moveTo(x, y) {
    this.atual = [this.#ponto(x, y)];
    this.caminho.push(this.atual);
  }
  lineTo(x, y) {
    if (!this.atual) { this.moveTo(x, y); return; }
    this.atual.push(this.#ponto(x, y));
  }
  closePath() {
    if (this.atual && this.atual.length > 1) this.atual.push([...this.atual[0]]);
  }
  rect(x, y, w, h) {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }
  roundRect(x, y, w, h, raio = 0) {
    const r = Math.min(Array.isArray(raio) ? raio[0] : raio, w / 2, h / 2);
    const passos = 8;
    const canto = (cx, cy, ini) => {
      for (let i = 0; i <= passos; i++) {
        const a = ini + (i / passos) * (Math.PI / 2);
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (!this.atual) this.moveTo(px, py); else this.lineTo(px, py);
      }
    };
    this.moveTo(x + r, y);
    this.lineTo(x + w - r, y);
    canto(x + w - r, y + r, -Math.PI / 2);
    this.lineTo(x + w, y + h - r);
    canto(x + w - r, y + h - r, 0);
    this.lineTo(x + r, y + h);
    canto(x + r, y + h - r, Math.PI / 2);
    this.lineTo(x, y + r);
    canto(x + r, y + r, Math.PI);
    this.closePath();
  }
  arc(x, y, raio, ini, fim, antiHorario = false) {
    const passos = Math.max(8, Math.ceil(Math.abs(fim - ini) * 16));
    for (let i = 0; i <= passos; i++) {
      const a = ini + ((fim - ini) * i) / passos * (antiHorario ? -1 : 1);
      const px = x + Math.cos(a) * raio;
      const py = y + Math.sin(a) * raio;
      if (i === 0 && !this.atual) this.moveTo(px, py); else this.lineTo(px, py);
    }
  }

  clip() {
    const { largura, altura } = this.canvas;
    const mascara = new Uint8Array(largura * altura).fill(255);
    const cob = cobertura(this.caminho, largura, altura);
    const anterior = this.estado.mascaraRecorte;
    if (cob) {
      for (let y = 0; y < cob.h; y++) {
        for (let x = 0; x < cob.w; x++) {
          mascara[(cob.y0 + y) * largura + (cob.x0 + x)] = Math.round(cob.cov[y * cob.w + x] * 255);
        }
      }
      // fora da caixa do caminho = recortado
      for (let y = 0; y < altura; y++) {
        for (let x = 0; x < largura; x++) {
          if (x < cob.x0 || x >= cob.x0 + cob.w || y < cob.y0 || y >= cob.y0 + cob.h) {
            mascara[y * largura + x] = 0;
          }
        }
      }
    } else {
      mascara.fill(0);
    }
    if (anterior) {
      for (let i = 0; i < mascara.length; i++) mascara[i] = Math.round((mascara[i] * anterior[i]) / 255);
    }
    this.estado.mascaraRecorte = mascara;
  }

  // compõe cobertura com cor (fixa ou gradiente) sobre os pixels do canvas
  // (etapa 12: mesma conta por pixel, sem alocar; cor opaca com cobertura
  // cheia escreve direto — sa=outA=1 exatos, o resultado é o mesmo)
  #compor(cob, corOuGradiente, operacao) {
    if (!cob) return;
    this.canvas.versao++;
    const { largura, pixels } = this.canvas;
    const mascara = this.estado.mascaraRecorte;
    const alfaGlobal = this.estado.globalAlpha;
    const corFixa = corOuGradiente instanceof Gradiente ? null : analisarCor(corOuGradiente);
    const corGradiente = [0, 0, 0, 0];
    const opacaCheia = corFixa && operacao !== 'destination-out' && !mascara
      && corFixa[3] === 1 && alfaGlobal === 1
      && Number.isInteger(corFixa[0]) && Number.isInteger(corFixa[1]) && Number.isInteger(corFixa[2]);
    // trecho opaco cheio: fill de u32 (RGBA little-endian) escreve o
    // mesmo pixel que as 4 atribuicoes, sem laco por pixel no interior
    const pixels32 = opacaCheia && LITTLE_ENDIAN && pixels.byteOffset % 4 === 0
      ? new Uint32Array(pixels.buffer, pixels.byteOffset, pixels.length / 4) : null;
    const valor32 = opacaCheia
      ? (corFixa[0] | (corFixa[1] << 8) | (corFixa[2] << 16) | (255 << 24)) >>> 0 : 0;
    // gradiente linear alinhado a um eixo: a cor so depende de y (dx=0)
    // ou so de x (dy=0) — mesma conta de corEmPara, calculada 1x por
    // linha/coluna em vez de 1x por pixel (fundo em degrade)
    const gradEixo = !corFixa && corOuGradiente.tipo === 'linear'
      ? (corOuGradiente.coords[2] === corOuGradiente.coords[0] ? 'y'
        : corOuGradiente.coords[3] === corOuGradiente.coords[1] ? 'x' : null)
      : null;
    const corColuna = gradEixo === 'x' ? new Array(cob.w).fill(null) : null;
    if (pixels32 && cob.cheia) {
      for (let y = 0; y < cob.h; y++) {
        const inicio = (cob.y0 + y) * largura + cob.x0;
        pixels32.fill(valor32, inicio, inicio + cob.w);
      }
      return;
    }
    for (let y = 0; y < cob.h; y++) {
      const py = cob.y0 + y;
      const baseCov = y * cob.w;
      const basePix = (py * largura + cob.x0) * 4;
      const corLinha = gradEixo === 'y'
        ? corOuGradiente.corEmPara(cob.x0 + 0.5, py + 0.5, [0, 0, 0, 0]) : null;
      for (let x = 0; x < cob.w; x++) {
        if (pixels32 && cob.cov[baseCov + x] >= 1) {
          let fim = x + 1;
          while (fim < cob.w && cob.cov[baseCov + fim] >= 1) fim++;
          pixels32.fill(valor32, basePix / 4 + x, basePix / 4 + fim);
          x = fim - 1;
          continue;
        }
        let c = cob.cov[baseCov + x];
        if (c <= 0) continue;
        const px = cob.x0 + x;
        if (mascara) c *= mascara[py * largura + px] / 255;
        if (c <= 0) continue;
        const i = basePix + x * 4;
        if (opacaCheia && c >= 1) {
          pixels[i] = corFixa[0];
          pixels[i + 1] = corFixa[1];
          pixels[i + 2] = corFixa[2];
          pixels[i + 3] = 255;
          continue;
        }
        let cor = corFixa || corLinha;
        if (!cor && corColuna) {
          cor = corColuna[x]
            || (corColuna[x] = corOuGradiente.corEmPara(px + 0.5, py + 0.5, [0, 0, 0, 0]));
        }
        if (!cor) cor = corOuGradiente.corEmPara(px + 0.5, py + 0.5, corGradiente);
        const sa = Math.min(1, c * cor[3] * alfaGlobal);
        if (sa <= 0) continue;
        if (operacao === 'destination-out') {
          pixels[i + 3] = Math.round(pixels[i + 3] * (1 - sa));
          continue;
        }
        const da = pixels[i + 3] / 255;
        const outA = sa + da * (1 - sa);
        if (outA <= 0) { pixels[i + 3] = 0; continue; }
        for (let k = 0; k < 3; k++) {
          pixels[i + k] = Math.round((cor[k] * sa + pixels[i + k] * da * (1 - sa)) / outA);
        }
        pixels[i + 3] = Math.round(outA * 255);
      }
    }
  }

  #comSombra(cob, desenhar) {
    const desfoque = this.estado.shadowBlur;
    const corSombra = analisarCor(this.estado.shadowColor);
    if (desfoque > 0 && corSombra && corSombra[3] > 0 && cob) {
      // sombra = cobertura desfocada (caixa, 2 passadas) na cor da sombra
      const raio = Math.max(1, Math.round(desfoque / 2));
      const borrada = desfocar(cob, raio, this.canvas.largura, this.canvas.altura,
        this.estado.shadowOffsetX, this.estado.shadowOffsetY);
      const alfa = this.estado.globalAlpha;
      this.estado.globalAlpha = alfa;
      this.#compor(borrada, this.estado.shadowColor, 'source-over');
    }
    desenhar();
  }

  fill() {
    const cob = cobertura(this.caminho, this.canvas.largura, this.canvas.altura);
    this.#comSombra(cob, () => this.#compor(cob, this.estado.fillStyle, this.estado.globalCompositeOperation));
  }
  stroke() {
    const larguraTraco = this.estado.lineWidth * this.#escalaMedia();
    const poligonos = [];
    for (const sub of this.caminho) {
      const fechado = sub.length > 2
        && sub[0][0] === sub[sub.length - 1][0] && sub[0][1] === sub[sub.length - 1][1];
      poligonos.push(...poligonoDeTraco(fechado ? sub.slice(0, -1) : sub, larguraTraco,
        fechado, this.estado.lineCap === 'round' || this.estado.lineJoin === 'round'));
    }
    const cob = cobertura(poligonos, this.canvas.largura, this.canvas.altura);
    this.#comSombra(cob, () => this.#compor(cob, this.estado.strokeStyle, this.estado.globalCompositeOperation));
  }
  fillRect(x, y, w, h) {
    const poligono = [this.#ponto(x, y), this.#ponto(x + w, y), this.#ponto(x + w, y + h), this.#ponto(x, y + h)];
    const cob = cobertura([poligono], this.canvas.largura, this.canvas.altura);
    this.#comSombra(cob, () => this.#compor(cob, this.estado.fillStyle, this.estado.globalCompositeOperation));
  }
  strokeRect(x, y, w, h) {
    const salvo = this.caminho;
    this.beginPath();
    this.rect(x, y, w, h);
    this.stroke();
    this.caminho = salvo;
  }
  clearRect(x, y, w, h) {
    const poligono = [this.#ponto(x, y), this.#ponto(x + w, y), this.#ponto(x + w, y + h), this.#ponto(x, y + h)];
    const cob = cobertura([poligono], this.canvas.largura, this.canvas.altura);
    if (!cob) return;
    this.canvas.versao++;
    const { largura, pixels } = this.canvas;
    const mascara = this.estado.mascaraRecorte;
    if (!mascara && cob.cheia) {
      for (let yy = 0; yy < cob.h; yy++) {
        const inicio = ((cob.y0 + yy) * largura + cob.x0) * 4;
        pixels.fill(0, inicio, inicio + cob.w * 4);
      }
      return;
    }
    for (let yy = 0; yy < cob.h; yy++) {
      const py = cob.y0 + yy;
      const baseCov = yy * cob.w;
      const basePix = (py * largura + cob.x0) * 4;
      for (let xx = 0; xx < cob.w; xx++) {
        if (!mascara && cob.cov[baseCov + xx] >= 1) {
          let fim = xx + 1;
          while (fim < cob.w && cob.cov[baseCov + fim] >= 1) fim++;
          pixels.fill(0, basePix + xx * 4, basePix + fim * 4);
          xx = fim - 1;
          continue;
        }
        let c = cob.cov[baseCov + xx];
        const px = cob.x0 + xx;
        if (mascara) c *= mascara[py * largura + px] / 255;
        const i = basePix + xx * 4;
        if (c === 0 && pixels[i + 3] > 0) continue; // alfa * 1: nada muda
        if (c >= 1) { // alfa vira 0 (clamp) e o rgb zera, como abaixo
          pixels[i] = 0; pixels[i + 1] = 0; pixels[i + 2] = 0; pixels[i + 3] = 0;
          continue;
        }
        pixels[i + 3] = Math.round(pixels[i + 3] * (1 - c));
        if (pixels[i + 3] === 0) { pixels[i] = 0; pixels[i + 1] = 0; pixels[i + 2] = 0; }
      }
    }
  }

  createLinearGradient(x0, y0, x1, y1) {
    const [ax, ay] = this.#ponto(x0, y0);
    const [bx, by] = this.#ponto(x1, y1);
    return new Gradiente('linear', [ax, ay, bx, by]);
  }
  createRadialGradient(x0, y0, r0, x1, y1, r1) {
    const [ax, ay] = this.#ponto(x0, y0);
    const [bx, by] = this.#ponto(x1, y1);
    const escala = this.#escalaMedia();
    return new Gradiente('radial', [ax, ay, r0 * escala, bx, by, r1 * escala]);
  }
  createPattern() { return null; }

  getImageData(x, y, w, h) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let yy = 0; yy < h; yy++) {
      const sy = y + yy;
      if (sy < 0 || sy >= this.canvas.altura) continue;
      // trecho horizontal dentro do canvas copia de uma vez (mesmos bytes)
      const xx0 = Math.max(0, -x);
      const xx1 = Math.min(w, this.canvas.largura - x);
      if (xx1 <= xx0) continue;
      const si = (sy * this.canvas.largura + x + xx0) * 4;
      data.set(this.canvas.pixels.subarray(si, si + (xx1 - xx0) * 4), (yy * w + xx0) * 4);
    }
    return { data, width: w, height: h };
  }
  putImageData(imagem, dx, dy) {
    this.canvas.versao++;
    for (let yy = 0; yy < imagem.height; yy++) {
      const py = dy + yy;
      if (py < 0 || py >= this.canvas.altura) continue;
      const xx0 = Math.max(0, -dx);
      const xx1 = Math.min(imagem.width, this.canvas.largura - dx);
      if (xx1 <= xx0) continue;
      const si = (yy * imagem.width + xx0) * 4;
      this.canvas.pixels.set(
        imagem.data.subarray(si, si + (xx1 - xx0) * 4),
        (py * this.canvas.largura + dx + xx0) * 4,
      );
    }
  }
  drawImage(fonte, dx, dy, dw, dh) {
    if (!fonte || !fonte.pixels) return;
    this.canvas.versao++;
    const larguraDestino = dw ?? fonte.largura;
    const alturaDestino = dh ?? fonte.altura;
    for (let yy = 0; yy < alturaDestino; yy++) {
      for (let xx = 0; xx < larguraDestino; xx++) {
        const sx = Math.floor((xx / larguraDestino) * fonte.largura);
        const sy = Math.floor((yy / alturaDestino) * fonte.altura);
        const [px, py] = this.#ponto(dx + xx, dy + yy).map(Math.floor);
        if (px < 0 || py < 0 || px >= this.canvas.largura || py >= this.canvas.altura) continue;
        const si = (sy * fonte.largura + sx) * 4;
        this.canvas.pixels.set(fonte.pixels.subarray(si, si + 4), (py * this.canvas.largura + px) * 4);
      }
    }
  }

  // ---------- texto ----------
  #fonteAtual() {
    const casamento = String(this.estado.font).match(/(\d+(?:\.\d+)?)px/);
    const tamanho = casamento ? parseFloat(casamento[1]) : 10;
    const pesoCasamento = String(this.estado.font).match(/^\s*(?:italic\s+|oblique\s+)?(\d{3}|bold|bolder|normal)\b/);
    let peso = 400;
    if (pesoCasamento) {
      peso = pesoCasamento[1] === 'bold' || pesoCasamento[1] === 'bolder' ? 700
        : pesoCasamento[1] === 'normal' ? 400 : parseInt(pesoCasamento[1], 10);
    } else if (/black|extrabold|heavy/i.test(this.estado.font)) peso = 900;
    else if (/bold/i.test(this.estado.font)) peso = 700;
    const fonte = fonteParaPeso(peso);
    if (!fonte) {
      throw new Error('canvas2d: nenhuma fonte TrueType conhecida neste sistema '
        + `(${CANDIDATAS[400].join(', ')}) — texto não desenhado, nada inventado`);
    }
    return { fonte, tamanho };
  }

  measureText(texto) {
    const { fonte, tamanho } = this.#fonteAtual();
    let largura = 0;
    for (const caractere of String(texto)) {
      largura += fonte.caractere(caractere.codePointAt(0)).avanco;
    }
    return { width: largura * tamanho };
  }

  #poligonosTexto(texto, x, y) {
    const { fonte, tamanho } = this.#fonteAtual();
    const larguraTexto = this.measureText(texto).width;
    let inicioX = x;
    if (this.estado.textAlign === 'center') inicioX = x - larguraTexto / 2;
    else if (this.estado.textAlign === 'right' || this.estado.textAlign === 'end') inicioX = x - larguraTexto;
    let baseY = y;
    if (this.estado.textBaseline === 'middle') baseY = y + ((fonte.ascendente + fonte.descendente) / 2) * tamanho; // meio da caixa ascendente/descendente
    else if (this.estado.textBaseline === 'top') baseY = y + fonte.ascendente * tamanho;
    else if (this.estado.textBaseline === 'bottom') baseY = y + fonte.descendente * tamanho;
    const poligonos = [];
    let cursor = inicioX;
    for (const caractere of String(texto)) {
      const { glifo, avanco } = fonte.caractere(caractere.codePointAt(0));
      if (glifo === 0 && caractere !== ' ' && caractere.codePointAt(0) !== 0) fonte.semGlifo++;
      for (const contorno of fonte.contornos(glifo)) {
        poligonos.push(contorno.map(([gx, gy]) => this.#ponto(cursor + gx * tamanho, baseY - gy * tamanho)));
      }
      cursor += avanco * tamanho;
    }
    return poligonos;
  }

  fillText(texto, x, y) {
    const poligonos = this.#poligonosTexto(texto, x, y);
    const cob = cobertura(poligonos, this.canvas.largura, this.canvas.altura);
    this.#comSombra(cob, () => this.#compor(cob, this.estado.fillStyle, this.estado.globalCompositeOperation));
  }
  strokeText(texto, x, y) {
    const poligonos = this.#poligonosTexto(texto, x, y);
    const larguraTraco = this.estado.lineWidth * this.#escalaMedia();
    const tracos = [];
    for (const poligono of poligonos) tracos.push(...poligonoDeTraco(poligono, larguraTraco, true, true));
    const cob = cobertura(tracos, this.canvas.largura, this.canvas.altura);
    this.#comSombra(cob, () => this.#compor(cob, this.estado.strokeStyle, this.estado.globalCompositeOperation));
  }
}

// desfoque de caixa (2 passadas) da cobertura, p/ sombra/brilho
function desfocar(cob, raio, larguraCanvas, alturaCanvas, deslocaX, deslocaY) {
  const x0 = Math.max(0, cob.x0 - raio + Math.round(deslocaX));
  const y0 = Math.max(0, cob.y0 - raio + Math.round(deslocaY));
  const x1 = Math.min(larguraCanvas, cob.x0 + cob.w + raio + Math.round(deslocaX));
  const y1 = Math.min(alturaCanvas, cob.y0 + cob.h + raio + Math.round(deslocaY));
  if (x1 <= x0 || y1 <= y0) return null;
  const w = x1 - x0;
  const h = y1 - y0;
  let atual = new Float32Array(w * h);
  for (let y = 0; y < cob.h; y++) {
    for (let x = 0; x < cob.w; x++) {
      const px = cob.x0 + x + Math.round(deslocaX) - x0;
      const py = cob.y0 + y + Math.round(deslocaY) - y0;
      if (px >= 0 && py >= 0 && px < w && py < h) atual[py * w + px] = cob.cov[y * cob.w + x];
    }
  }
  for (let passada = 0; passada < 2; passada++) {
    const horizontal = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      let soma = 0;
      for (let x = -raio; x <= raio; x++) soma += atual[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        horizontal[y * w + x] = soma / (2 * raio + 1);
        soma += atual[y * w + Math.min(w - 1, x + raio + 1)] - atual[y * w + Math.max(0, x - raio)];
      }
    }
    const vertical = new Float32Array(w * h);
    for (let x = 0; x < w; x++) {
      let soma = 0;
      for (let y = -raio; y <= raio; y++) soma += horizontal[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        vertical[y * w + x] = soma / (2 * raio + 1);
        soma += horizontal[Math.min(h - 1, y + raio + 1) * w + x] - horizontal[Math.max(0, y - raio) * w + x];
      }
    }
    atual = vertical;
  }
  return { x0, y0, w, h, cov: atual };
}

export class Canvas2D {
  #largura = 300;
  #altura = 150;
  constructor() {
    this.pixels = new Uint8ClampedArray(this.#largura * this.#altura * 4);
    this.contexto = new Contexto2D(this);
    this.style = {};
    this.versao = 0; // sobe a cada desenho (cache de hash no exportador)
  }
  get largura() { return this.#largura; }
  get altura() { return this.#altura; }
  get width() { return this.#largura; }
  set width(v) {
    this.#largura = Math.max(1, Math.round(v) || 1);
    this.#reiniciar();
  }
  get height() { return this.#altura; }
  set height(v) {
    this.#altura = Math.max(1, Math.round(v) || 1);
    this.#reiniciar();
  }
  #reiniciar() {
    // como no navegador: mudar o tamanho apaga o desenho e o estado
    this.pixels = new Uint8ClampedArray(this.#largura * this.#altura * 4);
    this.contexto = new Contexto2D(this);
    this.versao++;
  }
  getContext(modo) {
    return modo === '2d' ? this.contexto : null;
  }
  toDataURL() { return ''; }
}
