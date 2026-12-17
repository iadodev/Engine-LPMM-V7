// V7: imagens PNG usadas como textura (rachaduras e o que o projeto trouxer). As imagens são lidas UMA vez antes do
// render (player: fetch; Node: leitura síncrona do arquivo) e viram CanvasTexture, que o exportador do Rust já leva.
//   nome sem ".png" → assets/texturas/rachaduras/<nome>.png (as que vêm com a engine)
//   nome com ".png" → arquivo do projeto (projects/<nome>/<arquivo>.png)
import * as THREE from 'three';
import { decodificarPNG, lerBlocosPNG, montarRGBA } from './png.js';

const PASTA_ENGINE = new URL('../assets/texturas/rachaduras/', import.meta.url);
const PASTA_MARCAS = new URL('../assets/texturas/marcas/', import.meta.url);
export const RACHADURAS_DA_ENGINE = ['rachadura', 'rachadura_teia'];
// V7.1: marcas coloridas (tools/gerar-marcas.mjs), coladas como as rachaduras: "marca": {"imagem": "queimado", ...}
export const MARCAS_DA_ENGINE = ['queimado', 'ferrugem', 'mofo', 'mancha_agua', 'sujeira'];
const FAMILIAS = [...RACHADURAS_DA_ENGINE, ...MARCAS_DA_ENGINE];
const ehMarca = (nome) => MARCAS_DA_ENGINE.some((m) => nome === m || new RegExp(`^${m}_[1-4]$`).test(nome));
const ESTAGIOS = 4;
const imagens = new Map(); // nome → { largura, altura, rgba }
const texturas = new Map(); // nome|cor → CanvasTexture
let pastaProjeto = null;

export function definirPastaProjeto(url) { pastaProjeto = url; }
const urlDe = (nome) => (/\.png$/i.test(nome) ? (pastaProjeto ? new URL(nome, pastaProjeto) : null) : new URL(`${nome}.png`, ehMarca(nome) ? PASTA_MARCAS : PASTA_ENGINE));

// uma família da engine ("rachadura") vira os 4 estágios; um arquivo do projeto é um estágio só
export function estagiosDe(nome) {
  if (Array.isArray(nome)) return nome;
  return FAMILIAS.includes(nome) ? Array.from({ length: ESTAGIOS }, (_, i) => `${nome}_${i + 1}`) : [nome];
}

// nomes de imagem citados num storyboard já preparado (rachaduras dos objetos + as da engine usadas por assets)
export function imagensDoStoryboard(sb) {
  const nomes = new Set(RACHADURAS_DA_ENGINE.flatMap((n) => estagiosDe(n)));
  for (const c of sb.cenas || []) for (const o of c.objetos || []) {
    for (const r of [].concat(o.rachadura || [])) for (const n of estagiosDe(r.imagem ?? 'rachadura')) nomes.add(n);
    for (const r of [].concat(o.marca || [])) for (const n of estagiosDe(r.imagem ?? 'sujeira')) nomes.add(n); // V7.1
  }
  return [...nomes];
}

// Node: leitura síncrona (process.getBuiltinModule existe no Node 22+; antes disso o exportador passa fs/zlib)
let lerSync = null;
export function usarLeituraNode(fs, zlib) { lerSync = (url) => decodificarPNG(fs.readFileSync(url), (b) => zlib.inflateSync(b)); }
function leitorNode() {
  if (lerSync) return lerSync;
  const pegar = globalThis.process?.getBuiltinModule;
  if (typeof pegar === 'function') usarLeituraNode(pegar('node:fs'), pegar('node:zlib'));
  return lerSync;
}

// navegador: busca e descomprime antes do primeiro quadro
export async function carregarImagens(nomes) {
  await Promise.all(nomes.filter((n) => !imagens.has(n)).map(async (n) => {
    const url = urlDe(n);
    if (!url) return;
    try {
      const r = await fetch(url);
      if (!r.ok) return;
      const info = lerBlocosPNG(new Uint8Array(await r.arrayBuffer()));
      const ds = new Blob([info.zlib]).stream().pipeThrough(new DecompressionStream('deflate'));
      imagens.set(n, montarRGBA(info, new Uint8Array(await new Response(ds).arrayBuffer())));
    } catch (e) { console.warn(`imagem ${n}: ${e.message}`); }
  }));
}

export function imagem(nome) {
  if (imagens.has(nome)) return imagens.get(nome);
  const ler = leitorNode();
  const url = urlDe(nome);
  if (ler && url) {
    try { imagens.set(nome, ler(url)); } catch (e) { imagens.set(nome, null); console.warn(`imagem ${nome}: ${e.message}`); }
    return imagens.get(nome);
  }
  return null;
}

// textura da imagem (pixels num canvas, como as outras texturas da engine); null se a imagem não existe
export function texturaDe(nome) {
  if (texturas.has(nome)) return texturas.get(nome);
  const img = imagem(nome);
  let tex = null;
  if (img && globalThis.document?.createElement) {
    const cv = document.createElement('canvas'); cv.width = img.largura; cv.height = img.altura;
    const g = cv.getContext('2d');
    const dados = g.createImageData ? g.createImageData(img.largura, img.altura) : { data: new Uint8ClampedArray(img.rgba.length), width: img.largura, height: img.altura };
    dados.data.set(img.rgba);
    g.putImageData(dados, 0, 0);
    tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  if (tex) texturas.set(nome, tex); // sem canvas ainda (Node antes do shim): tenta de novo na próxima vez
  return tex;
}
