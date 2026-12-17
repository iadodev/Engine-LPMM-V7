// Gera as imagens PNG das marcas da V7.1 (assets/texturas/marcas/), sempre iguais (semente fixa).
// Cada família tem 4 estágios: o estágio N cobre tudo o que o N-1 cobria e um pouco mais (a marca "cresce" trocando
// de imagem). Ao contrário das rachaduras (linhas brancas tingidas pela "cor"), as marcas já vêm COLORIDAS, com fundo
// transparente e borda irregular: a cor do objeto aparece por baixo nas bordas.
//   queimado_1..4      miolo carbonizado preto, anel marrom e borda alaranjada (fogo, curto, ferro de passar)
//   ferrugem_1..4      manchas laranja e marrom com pontos escuros (metal, cano, portão, carro)
//   mofo_1..4          colônias de pontinhos verde-acinzentados (parede úmida, teto, pão, banheiro)
//   mancha_agua_1..4   mancha clara com contorno mais escuro (infiltração, vazamento, teto, chão)
//   sujeira_1..4       borrões marrom-acinzentados e respingos (chão, parede, roupa, carro)
// Você pode trocar por PNGs seus (mesmo nome) ou usar um arquivo do projeto com "imagem": "minha.png".
// Uso: node tools/gerar-marcas.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pasta = path.join(raiz, 'assets/texturas/marcas');
const N = 512;
export const FAMILIAS_MARCAS = ['queimado', 'ferrugem', 'mofo', 'mancha_agua', 'sujeira'];

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(rgba) {
  const bloco = (tipo, dados) => { const t = Buffer.from(tipo, 'ascii'); const n = Buffer.alloc(4); n.writeUInt32BE(dados.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([t, dados]))); return Buffer.concat([n, t, dados, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
  const cru = Buffer.alloc(N * (N * 4 + 1));
  for (let y = 0; y < N; y++) Buffer.from(rgba.buffer, y * N * 4, N * 4).copy(cru, y * (N * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', ihdr), bloco('IDAT', zlib.deflateSync(cru, { level: 9 })), bloco('IEND', Buffer.alloc(0))]);
}

// ruído de valor suave e determinístico (0..1), em oitavas
const h2 = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sm = (t) => t * t * (3 - 2 * t);
function ruido(x, y, s) {
  const xi = Math.floor(x); const yi = Math.floor(y); const fx = sm(x - xi); const fy = sm(y - yi);
  const a = h2(xi, yi, s); const b = h2(xi + 1, yi, s); const c = h2(xi, yi + 1, s); const d = h2(xi + 1, yi + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (x, y, s, oit = 4) => { let v = 0; let a = 0.5; let f = 1; let t = 0; for (let o = 0; o < oit; o++) { v += a * ruido(x * f, y * f, s + o * 17); t += a; a *= 0.5; f *= 2.03; } return v / t; };
const cl = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// distância "torta" ao centro (0 no meio, ~1 na borda do quadro): a forma da marca, igual em todos os estágios
function distTorta(px, py, s, forca = 0.35, escala = 3) {
  const u = px / N - 0.5; const v = py / N - 0.5;
  const r = Math.hypot(u, v) * 2;
  const n = fbm(u * escala + 7, v * escala + 3, s) - 0.5;
  return r + n * forca * 2;
}

// RAIOS: o estágio k mostra o que tem distância torta < RAIO[k] (crescente: o estágio N contém o N-1)
const RAIOS = [0.3, 0.48, 0.66, 0.82];
// borda suave de largura w (em unidades de distância)
const dentro = (d, r, w = 0.05) => cl((r - d) / w);

// cada família devolve [r, g, b, a] (0..255) de um pixel no estágio k (0..3)
const FAMILIAS = {
  queimado(px, py, k) {
    const d = distTorta(px, py, 11, 0.4, 3.2);
    const R = RAIOS[k];
    const a = dentro(d, R, 0.07);
    if (a <= 0) return null;
    const p = cl(d / R); // 0 no miolo, 1 na borda
    const grao = fbm(px / 9, py / 9, 23, 3);
    const negro = hex('#141010'); const marrom = hex('#4a2c1a'); const laranja = hex('#a8582a');
    let c = p < 0.55 ? mix(negro, marrom, sm(cl(p / 0.55))) : mix(marrom, laranja, sm(cl((p - 0.55) / 0.45)));
    c = mix(c, negro, cl((grao - 0.55) * 2.5) * (1 - p)); // carvão em placas no miolo
    const alfa = a * (0.75 + 0.25 * (1 - p)) * (0.85 + 0.15 * grao);
    return [...c, alfa * 255];
  },
  ferrugem(px, py, k) {
    const d = distTorta(px, py, 31, 0.55, 2.6);
    const manchas = fbm(px / 40, py / 40, 37, 4);
    const R = RAIOS[k] * (0.85 + 0.3 * manchas);
    const a = dentro(d, R, 0.08) * cl((manchas - 0.28) * 3);
    if (a <= 0) return null;
    const fino = fbm(px / 6, py / 6, 41, 3);
    let c = mix(hex('#b5541e'), hex('#7a3412'), cl(fino * 1.4 - 0.2));
    if (fino > 0.68) c = mix(c, hex('#3b1b0c'), cl((fino - 0.68) * 5)); // pontos escuros
    if (manchas > 0.62) c = mix(c, hex('#d08a3c'), cl((manchas - 0.62) * 4) * 0.6); // laranja claro (pó)
    return [...c, a * (0.7 + 0.3 * fino) * 255];
  },
  mofo(px, py, k) {
    const d = distTorta(px, py, 51, 0.5, 2.4);
    const R = RAIOS[k];
    const area = dentro(d, R, 0.12);
    if (area <= 0) return null;
    // colônias: pontinhos redondos espalhados (células de 16 px, um ponto por célula com tamanho variado)
    let pont = 0;
    const cx = Math.floor(px / 16); const cy = Math.floor(py / 16);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = cx + i; const gy = cy + j;
      const ox = (gx + h2(gx, gy, 61)) * 16; const oy = (gy + h2(gx, gy, 67)) * 16;
      const r = 2 + h2(gx, gy, 71) * 7;
      pont = Math.max(pont, cl((r - Math.hypot(px - ox, py - oy)) / 1.5));
    }
    const veu = fbm(px / 25, py / 25, 73, 3);
    const nevoa = 0.28 * cl((veu - 0.35) * 2.5); // halo verde fraco entre os pontos
    const a = area * Math.max(pont * 0.9, nevoa);
    if (a <= 0.01) return null;
    const c = mix(hex('#5d6b3c'), hex('#2f3a24'), cl(veu * 1.3 - 0.15));
    return [...mix(c, hex('#8f9a6a'), (1 - pont) * 0.5), a * 255];
  },
  mancha_agua(px, py, k) {
    const d = distTorta(px, py, 81, 0.3, 2.2);
    const R = RAIOS[k];
    const a0 = dentro(d, R, 0.025);
    if (a0 <= 0) return null;
    // contorno (marca da água que secou) mais escuro, miolo claro e quase transparente; anéis dos estágios anteriores
    const borda = cl(1 - (R - d) / 0.06);
    let aneis = 0;
    for (let q = 0; q < k; q++) aneis = Math.max(aneis, 0.55 * cl(1 - Math.abs(d - RAIOS[q]) / 0.025));
    const veu = fbm(px / 30, py / 30, 89, 3);
    const c = mix(hex('#b9a985'), hex('#7d6a48'), Math.max(borda, aneis));
    const alfa = a0 * (0.22 + 0.12 * veu + 0.5 * borda + 0.4 * aneis);
    return [...c, Math.min(1, alfa) * 255];
  },
  sujeira(px, py, k) {
    const d = distTorta(px, py, 91, 0.6, 3.5);
    const bor = fbm(px / 22, py / 22, 97, 4);
    const R = RAIOS[k] * (0.8 + 0.4 * bor);
    let a = dentro(d, R, 0.15) * cl((bor - 0.3) * 2.2) * 0.75;
    // respingos fora do borrão principal (aparecem a partir do estágio 2)
    if (k >= 1) {
      const cx = Math.floor(px / 24); const cy = Math.floor(py / 24);
      const ox = (cx + h2(cx, cy, 101)) * 24; const oy = (cy + h2(cx, cy, 103)) * 24;
      const ddd = distTorta(ox, oy, 91, 0.6, 3.5);
      if (h2(cx, cy, 107) < 0.35 && ddd < RAIOS[k] + 0.12 && ddd > RAIOS[1] - 0.25) a = Math.max(a, 0.8 * cl((1 + h2(cx, cy, 109) * 4 - Math.hypot(px - ox, py - oy)) / 1.2));
    }
    if (a <= 0.01) return null;
    const fino = fbm(px / 5, py / 5, 113, 2);
    const c = mix(hex('#6b5a45'), hex('#3d342a'), cl(fino * 1.5 - 0.25));
    return [...c, a * (0.75 + 0.25 * fino) * 255];
  },
};

export function gerarMarca(familia, k) {
  const f = FAMILIAS[familia];
  const rgba = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const p = f(x + 0.5, y + 0.5, k);
    if (!p) continue;
    const i = (y * N + x) * 4;
    rgba[i] = Math.round(cl(p[0] / 255) * 255); rgba[i + 1] = Math.round(cl(p[1] / 255) * 255); rgba[i + 2] = Math.round(cl(p[2] / 255) * 255);
    rgba[i + 3] = Math.round(cl(p[3] / 255) * 255);
  }
  // borda do quadro sempre transparente (o decalque não mostra uma linha reta)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const m = Math.min(x, y, N - 1 - x, N - 1 - y);
    if (m < 32) rgba[(y * N + x) * 4 + 3] = Math.round(rgba[(y * N + x) * 4 + 3] * sm(m / 32));
  }
  return rgba;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(pasta, { recursive: true });
  for (const fam of FAMILIAS_MARCAS) for (let k = 0; k < 4; k++) {
    fs.writeFileSync(path.join(pasta, `${fam}_${k + 1}.png`), png(gerarMarca(fam, k)));
  }
  console.log(`marcas: ${FAMILIAS_MARCAS.length} famílias × 4 estágios em ${path.relative(raiz, pasta)}`);
}
