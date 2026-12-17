// Camada 2D por cima do 3D: textos, setas, ícones, etiquetas (com linha-guia), contadores, gráficos,
// balões de fala, cotas, listas passo a passo, setas curvas, barra de progresso, marca d'água e cartão final.
// Tudo posicionado em função de t (e da câmera, quando ancorado num objeto).

import * as THREE from 'three';
import { clamp, lerp, smooth, popBack, norm3, CURVAS, chaves, naTela } from './util.js';
import { trajeto, resolverPonto } from './cena.js';

const PRETO = '#111';
const fonteSvg = 'font-family="Arial Black, Segoe UI Black, Impact, sans-serif"';
const risco = (d, cor, esp = 18) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${PRETO}" stroke-width="${esp + 14}"/><path d="${d}" stroke="${cor}" stroke-width="${esp}"/></g>`;
const forma = (svg, cor) => svg.replaceAll('COR', cor);
const circ = (inner, cor) => forma(`<circle cx="50" cy="50" r="42" fill="COR" stroke="${PRETO}" stroke-width="7"/>${inner}`, cor);
const letra = (ch, cor, fs = 56) => circ(`<text x="50" y="${50 + fs * 0.34}" font-size="${fs}" font-weight="900" text-anchor="middle" fill="#fff" stroke="${PRETO}" stroke-width="4" paint-order="stroke" ${fonteSvg}>${ch}</text>`, cor);
const C = (d, extra = '') => `<path d="${d}" fill="COR" stroke="${PRETO}" stroke-width="7" stroke-linejoin="round" ${extra}/>`;

export const ICONES = {
  x: (c) => risco('M24 24 L76 76 M76 24 L24 76', c || '#e53935', 20),
  v: (c) => risco('M20 54 L42 76 L82 26', c || '#2fb344', 20),
  alerta: (c) => forma(`${C('M50 8 L94 88 L6 88 Z')}<rect x="45" y="34" width="10" height="30" rx="5" fill="${PRETO}"/><circle cx="50" cy="75" r="6" fill="${PRETO}"/>`, c || '#ffd60a'),
  interrogacao: (c) => letra('?', c || '#ff9800', 62),
  exclamacao: (c) => letra('!', c || '#e53935', 62),
  coracao: (c) => forma(C('M50 86 C10 58 6 30 26 20 C38 14 48 22 50 30 C52 22 62 14 74 20 C94 30 90 58 50 86 Z'), c || '#ec407a'),
  estrela: (c) => forma(`<polygon points="50,6 62,36 94,38 69,58 78,90 50,72 22,90 31,58 6,38 38,36" fill="COR" stroke="${PRETO}" stroke-width="7" stroke-linejoin="round"/>`, c || '#ffd60a'),
  lampada: (c) => forma(`${C('M50 8 C28 8 18 24 18 40 C18 54 30 60 34 72 L66 72 C70 60 82 54 82 40 C82 24 72 8 50 8 Z')}<rect x="36" y="76" width="28" height="8" rx="3" fill="#9aa0a6" stroke="${PRETO}" stroke-width="5"/><rect x="40" y="86" width="20" height="7" rx="3" fill="#9aa0a6" stroke="${PRETO}" stroke-width="5"/>`, c || '#ffe066'),
  relogio: (c) => circ(`<path d="M50 24 L50 52 L68 62" fill="none" stroke="${PRETO}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`, c || '#ffffff'),
  dinheiro: (c) => letra('$', c || '#2fb344'),
  fogo: (c) => forma(`${C('M50 6 C54 24 78 34 78 62 C78 80 66 92 50 92 C34 92 22 80 22 62 C22 48 30 42 34 32 C40 40 42 44 46 44 C46 30 44 18 50 6 Z')}<path d="M50 56 C58 64 62 70 58 78 C56 82 44 82 42 76 C40 68 46 64 50 56 Z" fill="#ffd60a"/>`, c || '#ff6d00'),
  proibido: (c) => forma(`<circle cx="50" cy="50" r="38" fill="none" stroke="${PRETO}" stroke-width="22"/><circle cx="50" cy="50" r="38" fill="none" stroke="COR" stroke-width="12"/><path d="M24 76 L76 24" stroke="${PRETO}" stroke-width="22" stroke-linecap="round"/><path d="M24 76 L76 24" stroke="COR" stroke-width="12" stroke-linecap="round"/>`, c || '#e53935'),
  raio: (c) => forma(`<polygon points="58,4 22,56 46,56 38,96 80,40 54,40" fill="COR" stroke="${PRETO}" stroke-width="7" stroke-linejoin="round"/>`, c || '#ffd60a'),
  gota: (c) => forma(C('M50 6 C62 30 80 46 80 64 C80 82 66 94 50 94 C34 94 20 82 20 64 C20 46 38 30 50 6 Z'), c || '#3fa5e0'),
  floco: (c) => risco('M50 10 L50 90 M15 30 L85 70 M15 70 L85 30 M40 16 L50 26 L60 16 M40 84 L50 74 L60 84', c || '#8fd3ff', 9),
  sol: (c) => forma(`${risco('M50 4 L50 18 M50 82 L50 96 M4 50 L18 50 M82 50 L96 50 M17 17 L27 27 M73 73 L83 83 M17 83 L27 73 M73 27 L83 17', c || '#ffb300', 8)}<circle cx="50" cy="50" r="24" fill="COR" stroke="${PRETO}" stroke-width="7"/>`, c || '#ffd60a'),
  lua: (c) => forma(C('M62 8 C38 12 22 32 22 54 C22 76 40 92 62 92 C74 92 84 86 90 78 C64 80 44 62 44 40 C44 26 50 14 62 8 Z'), c || '#ffe082'),
  nuvem: (c) => forma(C('M26 76 C12 76 6 64 10 54 C14 44 24 42 30 44 C32 28 46 20 58 24 C70 28 74 38 74 44 C86 42 94 52 92 62 C90 72 82 76 74 76 Z'), c || '#ffffff'),
  chuva: (c) => forma(`${C('M26 56 C12 56 6 46 10 38 C14 30 24 28 30 30 C32 16 46 10 58 14 C70 18 74 26 74 32 C86 30 94 38 92 46 C90 54 82 56 74 56 Z')}${risco('M30 68 L24 86 M52 68 L46 86 M74 68 L68 86', '#3fa5e0', 7)}`, c || '#cfd8e3'),
  folha: (c) => forma(`${C('M18 82 C14 40 42 12 88 12 C88 58 60 86 18 82 Z')}${risco('M22 78 L70 30', '#2e7d32', 4)}`, c || '#66bb6a'),
  planta: (c) => forma(`${risco('M50 92 L50 46', '#2e7d32', 8)}${C('M50 52 C30 52 18 40 16 22 C34 22 48 32 50 52 Z')}${C('M50 46 C54 26 68 14 86 14 C84 34 70 46 50 46 Z')}`, c || '#66bb6a'),
  terra: (c) => circ(`<path d="M30 30 C40 24 46 34 40 42 C34 48 40 56 32 62 C24 56 22 40 30 30 Z M58 22 C70 26 80 38 78 50 C70 46 62 52 60 44 C56 36 50 30 58 22 Z M54 66 C62 60 72 64 70 74 C62 82 52 78 54 66 Z" fill="#66bb6a" stroke="${PRETO}" stroke-width="4"/>`, c || '#42a5f5'),
  atomo: (c) => forma(`<g fill="none" stroke="${PRETO}" stroke-width="12"><ellipse cx="50" cy="50" rx="42" ry="16"/><ellipse cx="50" cy="50" rx="42" ry="16" transform="rotate(60 50 50)"/><ellipse cx="50" cy="50" rx="42" ry="16" transform="rotate(120 50 50)"/></g><g fill="none" stroke="COR" stroke-width="6"><ellipse cx="50" cy="50" rx="42" ry="16"/><ellipse cx="50" cy="50" rx="42" ry="16" transform="rotate(60 50 50)"/><ellipse cx="50" cy="50" rx="42" ry="16" transform="rotate(120 50 50)"/></g><circle cx="50" cy="50" r="10" fill="#e53935" stroke="${PRETO}" stroke-width="5"/>`, c || '#42a5f5'),
  olho: (c) => forma(`${C('M6 50 C24 22 76 22 94 50 C76 78 24 78 6 50 Z', '')}<circle cx="50" cy="50" r="17" fill="#5d4037" stroke="${PRETO}" stroke-width="5"/><circle cx="50" cy="50" r="7" fill="${PRETO}"/>`, c || '#ffffff'),
  ima: (c) => forma(`<path d="M20 20 L20 56 A30 30 0 0 0 80 56 L80 20 L62 20 L62 56 A12 12 0 0 1 38 56 L38 20 Z" fill="COR" stroke="${PRETO}" stroke-width="7" stroke-linejoin="round"/><rect x="20" y="14" width="18" height="16" fill="#e0e0e0" stroke="${PRETO}" stroke-width="5"/><rect x="62" y="14" width="18" height="16" fill="#e0e0e0" stroke="${PRETO}" stroke-width="5"/>`, c || '#e53935'),
  bateria: (c) => forma(`<rect x="10" y="28" width="72" height="44" rx="8" fill="#fff" stroke="${PRETO}" stroke-width="7"/><rect x="82" y="40" width="10" height="20" rx="3" fill="${PRETO}"/><rect x="18" y="36" width="40" height="28" rx="4" fill="COR"/>`, c || '#2fb344'),
  wifi: (c) => forma(`${risco('M14 40 C36 18 64 18 86 40 M26 54 C40 40 60 40 74 54 M38 68 C46 60 54 60 62 68', c || '#42a5f5', 9)}<circle cx="50" cy="80" r="8" fill="COR" stroke="${PRETO}" stroke-width="5"/>`, c || '#42a5f5'),
  celular: (c) => forma(`<rect x="28" y="6" width="44" height="88" rx="9" fill="COR" stroke="${PRETO}" stroke-width="7"/><rect x="34" y="16" width="32" height="62" rx="3" fill="#bfe6ff"/><circle cx="50" cy="86" r="3" fill="${PRETO}"/>`, c || '#37474f'),
  casa: (c) => forma(`${C('M50 10 L90 46 L80 46 L80 88 L20 88 L20 46 L10 46 Z')}<rect x="42" y="60" width="16" height="28" fill="#8d6e63" stroke="${PRETO}" stroke-width="5"/>`, c || '#ffcc80'),
  carro: (c) => forma(`${C('M8 64 L14 44 C16 38 22 34 30 34 L66 34 C72 34 78 38 82 44 L92 58 L92 70 L8 70 Z')}<circle cx="28" cy="72" r="11" fill="#333" stroke="${PRETO}" stroke-width="5"/><circle cx="72" cy="72" r="11" fill="#333" stroke="${PRETO}" stroke-width="5"/><path d="M30 40 L46 40 L46 52 L22 52 Z M52 40 L66 40 L76 52 L52 52 Z" fill="#bfe6ff"/>`, c || '#e53935'),
  joinha: (c) => forma(C('M30 46 L44 14 C52 12 56 18 54 28 L52 40 L80 40 C88 40 92 48 88 56 L80 82 C78 88 74 90 68 90 L30 90 Z M8 46 L26 46 L26 90 L8 90 Z'), c || '#ffca28'),
  lixo: (c) => forma(`<rect x="22" y="28" width="56" height="62" rx="6" fill="COR" stroke="${PRETO}" stroke-width="7"/><rect x="14" y="16" width="72" height="12" rx="4" fill="COR" stroke="${PRETO}" stroke-width="7"/>${risco('M38 40 L38 78 M50 40 L50 78 M62 40 L62 78', '#ffffff', 4)}`, c || '#78909c'),
  reciclagem: (c) => risco('M50 12 L70 46 M70 46 L60 40 M70 46 L76 36 M82 66 L42 66 M42 66 L50 58 M42 66 L50 74 M30 70 L18 50 L36 20 M36 20 L38 32 M36 20 L26 26', c || '#2fb344', 9),
  quente: (c) => forma(`<rect x="38" y="8" width="24" height="62" rx="12" fill="#fff" stroke="${PRETO}" stroke-width="7"/><circle cx="50" cy="76" r="17" fill="COR" stroke="${PRETO}" stroke-width="7"/><rect x="45" y="22" width="10" height="50" fill="COR"/>`, c || '#e53935'),
  frio: (c) => forma(`<rect x="38" y="8" width="24" height="62" rx="12" fill="#fff" stroke="${PRETO}" stroke-width="7"/><circle cx="50" cy="76" r="17" fill="COR" stroke="${PRETO}" stroke-width="7"/><rect x="45" y="56" width="10" height="16" fill="COR"/>`, c || '#42a5f5'),
  cadeado: (c) => forma(`<path d="M30 46 L30 32 A20 20 0 0 1 70 32 L70 46" fill="none" stroke="${PRETO}" stroke-width="16"/><path d="M30 46 L30 32 A20 20 0 0 1 70 32 L70 46" fill="none" stroke="#bdbdbd" stroke-width="8"/><rect x="18" y="44" width="64" height="48" rx="8" fill="COR" stroke="${PRETO}" stroke-width="7"/>`, c || '#ffca28'),
  lupa: (c) => forma(`${risco('M62 62 L88 88', '#8d6e63', 12)}<circle cx="42" cy="42" r="30" fill="#e3f2fd" stroke="${PRETO}" stroke-width="7"/><circle cx="42" cy="42" r="22" fill="none" stroke="COR" stroke-width="6"/>`, c || '#42a5f5'),
  engrenagem: (c) => forma(`<path d="M44 6 L56 6 L58 18 L68 22 L78 14 L86 22 L78 32 L82 42 L94 44 L94 56 L82 58 L78 68 L86 78 L78 86 L68 78 L58 82 L56 94 L44 94 L42 82 L32 78 L22 86 L14 78 L22 68 L18 58 L6 56 L6 44 L18 42 L22 32 L14 22 L22 14 L32 22 L42 18 Z" fill="COR" stroke="${PRETO}" stroke-width="6" stroke-linejoin="round"/><circle cx="50" cy="50" r="13" fill="#fff" stroke="${PRETO}" stroke-width="6"/>`, c || '#90a4ae'),
  foguete: (c) => forma(`${C('M50 4 C66 18 70 40 68 64 L32 64 C30 40 34 18 50 4 Z')}<circle cx="50" cy="34" r="9" fill="#bfe6ff" stroke="${PRETO}" stroke-width="5"/>${C('M32 50 L16 72 L32 70 Z M68 50 L84 72 L68 70 Z', '')}<path d="M40 66 L50 94 L60 66 Z" fill="#ff9800" stroke="${PRETO}" stroke-width="5"/>`, c || '#eceff1'),
  musica: (c) => forma(`<path d="M36 74 L36 20 L80 10 L80 64" fill="none" stroke="${PRETO}" stroke-width="10" stroke-linejoin="round"/><ellipse cx="28" cy="76" rx="14" ry="11" fill="COR" stroke="${PRETO}" stroke-width="6"/><ellipse cx="72" cy="66" rx="14" ry="11" fill="COR" stroke="${PRETO}" stroke-width="6"/>`, c || '#ab47bc'),
  nojo: (c) => circ(`<circle cx="36" cy="40" r="6" fill="${PRETO}"/><circle cx="64" cy="40" r="6" fill="${PRETO}"/><path d="M30 68 C38 58 44 74 50 64 C56 54 62 72 70 62" fill="none" stroke="${PRETO}" stroke-width="6" stroke-linecap="round"/>`, c || '#9ccc65'),
  feliz: (c) => circ(`<circle cx="36" cy="40" r="6" fill="${PRETO}"/><circle cx="64" cy="40" r="6" fill="${PRETO}"/><path d="M28 58 C36 76 64 76 72 58" fill="none" stroke="${PRETO}" stroke-width="7" stroke-linecap="round"/>`, c || '#ffd60a'),
  triste: (c) => circ(`<circle cx="36" cy="40" r="6" fill="${PRETO}"/><circle cx="64" cy="40" r="6" fill="${PRETO}"/><path d="M30 72 C38 58 62 58 70 72" fill="none" stroke="${PRETO}" stroke-width="7" stroke-linecap="round"/>`, c || '#90caf9'),
  bacteria: (c) => forma(`<ellipse cx="50" cy="50" rx="34" ry="22" fill="COR" stroke="${PRETO}" stroke-width="7"/>${risco('M16 50 L4 44 M84 50 L96 56 M30 30 L24 18 M70 70 L76 82', '#7cb342', 5)}<circle cx="40" cy="46" r="5" fill="${PRETO}"/><circle cx="58" cy="46" r="5" fill="${PRETO}"/>`, c || '#aed581'),
};
export const ICONES_NOMES = Object.keys(ICONES);

const SETA_SIMPLES = (c) => `<polygon points="4,36 56,36 56,12 96,50 56,88 56,64 4,64" fill="${c}" stroke="${PRETO}" stroke-width="7" stroke-linejoin="round"/>`;
const SETA_DUPLA = (c) => `<g transform="translate(108 0) scale(0.9 1)">${SETA_SIMPLES(c)}</g><g transform="translate(92 100) rotate(180) scale(0.9 1)">${SETA_SIMPLES(c)}</g>`;
const SETA_ROT = { direita: 0, baixo: 90, esquerda: 180, cima: 270, horizontal: 0, vertical: 90 };

const fmt = (v, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
function abreviar(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return `${fmt(v / 1e9, v / 1e9 < 10 ? 1 : 0)} ${a >= 2e9 ? 'bilhões' : 'bilhão'}`;
  if (a >= 1e6) return `${fmt(v / 1e6, v / 1e6 < 10 ? 1 : 0)} ${a >= 2e6 ? 'milhões' : 'milhão'}`;
  if (a >= 1e4) return `${fmt(v / 1e3, 0)} mil`;
  return fmt(v, 0);
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function criarSobreposicoes({ W, H, sb, camera }) {
  const raiz = document.getElementById('camadas');
  const elementosEl = document.getElementById('elementos');
  const textosEl = document.getElementById('textos');
  const svgNS = 'http://www.w3.org/2000/svg';
  const linhas = document.createElementNS(svgNS, 'svg');
  linhas.setAttribute('id', 'linhas');
  linhas.setAttribute('viewBox', `0 0 ${W} ${H}`);
  raiz.insertBefore(linhas, elementosEl);
  const u = H / 1920;

  const V = new THREE.Vector3();
  const projetar = (p) => { V.copy(p).project(camera); return [(V.x * 0.5 + 0.5) * W, (-V.y * 0.5 + 0.5) * H, V.z < 1]; };
  const CAIXA = new THREE.Box3();
  const V2 = new THREE.Vector3();
  const ponto3d = (cena, p, t) => {
    if (Array.isArray(p)) return new THREE.Vector3(...norm3(p, 0));
    // V5: âncora numa PARTE do objeto (centro dela em repouso, acompanhando o objeto e a parte)
    if (p.ancora && p.parte) {
      const pt = cena.ents[p.ancora]?.obj?.userData.partes?.[p.parte];
      if (pt) { pt.obj.updateWorldMatrix(true, false); return pt.obj.localToWorld(pt.centro.clone()); }
    }
    if (p.ancora && !p.desloca) {
      const ent = cena.ents[p.ancora];
      const tr = trajeto(ent, t);
      return new THREE.Vector3(tr.x, tr.y + (ent.baseY || 0) + ent.tamanho[1] * (p.alturaRel ?? 0.5) + (p.y || 0), tr.z);
    }
    return resolverPonto(cena, p, t, new THREE.Vector3());
  };

  // ---------- montagem por cena ----------
  function construir(cena) {
    const def = cena.def;
    cena.textos = (def.textos || []).map((t) => {
      const el = document.createElement('div');
      const estilo = t.estilo || 'destaque';
      el.className = `texto ${estilo}`;
      if (estilo === 'tempo') el.innerHTML = `<svg viewBox="0 0 100 100">${ICONES.relogio('#ffffff')}</svg><span></span>`;
      else el.innerHTML = '<span></span>';
      el.style.display = 'none';
      if (t.cor) el.style.color = t.cor;
      if (t.y !== undefined) el.style.top = `${t.y * 100}%`;
      textosEl.appendChild(el);
      const palavras = String(t.texto).split(/(\s+)/);
      return { el, span: el.querySelector('span'), t, texto: String(t.texto), palavras, de: t.de ?? def.inicio, ate: t.ate ?? def.fim, estilo, ultimo: null };
    });
    cena.elementos = (def.elementos || []).map((e) => {
      if (e.ancora && !cena.ents[e.ancora]) throw new Error(`Elemento com ancora "${e.ancora}" que não existe na cena.`);
      const o = criarElemento(e);
      o.de = e.de ?? def.inicio;
      o.ate = e.ate ?? def.fim;
      return o;
    });
  }

  function criarElemento(e) {
    const el = document.createElement('div');
    el.className = `elemento ${e.tipo}${e.estilo ? ` ${e.estilo}` : ''}`;
    let rot = 0;
    let dirSeta = [0, 0];
    let dupla = false;
    let linha = null;
    const o = { el, e };
    if (e.tipo === 'seta') {
      const dir = e.direcao || 'direita';
      dupla = dir === 'horizontal' || dir === 'vertical';
      const cor = e.cor || '#2f80ed';
      el.innerHTML = dupla ? `<svg viewBox="0 0 200 100">${SETA_DUPLA(cor)}</svg>` : `<svg viewBox="0 0 100 100">${SETA_SIMPLES(cor)}</svg>`;
      rot = SETA_ROT[dir] ?? 0;
      const r = (rot * Math.PI) / 180;
      dirSeta = [Math.cos(r), Math.sin(r)];
    } else if (e.tipo === 'icone') {
      const f = ICONES[e.icone];
      el.innerHTML = `<svg viewBox="0 0 100 100">${f ? f(e.cor) : ''}</svg>`;
    } else if (e.tipo === 'etiqueta') {
      el.innerHTML = `<span class="ponto" style="background:${e.ponto || '#ffd60a'}"></span><span>${esc(e.texto)}</span>`;
      if (e.linha && e.ancora) { linha = document.createElementNS(svgNS, 'g'); linha.innerHTML = '<line class="guia-fundo"/><line class="guia"/><circle class="guia-ponto" r="9"/>'; linhas.appendChild(linha); }
    } else if (e.tipo === 'contador') {
      el.innerHTML = `${e.rotulo ? `<small>${esc(e.rotulo)}</small>` : ''}<b></b>`;
    } else if (e.tipo === 'balao') {
      el.classList.add(e.estilo || 'fala');
      el.innerHTML = `<span>${esc(e.texto)}</span><i class="rabo"></i>`;
    } else if (e.tipo === 'lista') {
      el.innerHTML = `${e.titulo ? `<h4>${esc(e.titulo)}</h4>` : ''}<ol>${(e.itens || []).map((it, i) => `<li><em>${e.marca === 'check' ? '✓' : i + 1}</em><span>${esc(it)}</span></li>`).join('')}</ol>`;
    } else if (e.tipo === 'grafico') {
      el.innerHTML = `${e.titulo ? `<h4>${esc(e.titulo)}</h4>` : ''}<svg viewBox="0 0 400 300"></svg>`;
    } else if (e.tipo === 'cota' || e.tipo === 'seta_curva') {
      linha = document.createElementNS(svgNS, 'g');
      linha.innerHTML = e.tipo === 'cota'
        ? '<line class="cota-fundo"/><line class="cota"/><line class="cota-a"/><line class="cota-b"/>'
        : `<path class="curva-fundo"/><path class="curva" style="stroke:${e.cor || '#ffd60a'}"/><polygon class="ponta" style="fill:${e.cor || '#ffd60a'}"/>`;
      linhas.appendChild(linha);
      if (e.texto) el.innerHTML = `<span>${esc(e.texto)}</span>`;
    } else if (e.tipo === 'janela_rotulo') {
      el.innerHTML = `<span>${esc(e.texto)}</span>`;
    }
    el.style.display = 'none';
    // vinheta (V5, "dentro"): escurece as bordas por baixo das linhas-guia e das etiquetas
    if (e.tipo === 'vinheta') raiz.insertBefore(el, linhas); else elementosEl.appendChild(el);
    Object.assign(o, { rot: rot + (e.rotacao || 0), dirSeta, dupla, linha });
    return o;
  }

  // ---------- V5: rótulos de partes ----------
  // Colunas nas laterais (lado da âncora), entre o topo e a legenda, sem um cobrir o outro. Reserva o lugar de todos os
  // rótulos que ainda vão aparecer na cena (quem entra não empurra quem já está). Função só de t e da câmera.
  let posLeg = null;
  function arrumarRotulos(cena, t) {
    const rots = cena.elementos.filter((o) => o.e.rotulo && o.e.ancora && t < o.ate);
    for (const o of cena.elementos) o.lugar = null;
    if (!rots.length) return;
    // posição base da legenda (o título só a empurra para baixo): fixa no vídeo todo, os rótulos não pulam
    posLeg ??= window.__storyboard?.legendas?.posicaoY ?? 0.68;
    const yMin = H * 0.1;
    const yMax = H * (posLeg - 0.025);
    const gap = 14 * u;
    const lados = [[], []];
    for (const o of rots) {
      const [ax, ay] = projetar(ponto3d(cena, { ancora: o.e.ancora, parte: o.e.parte, alturaRel: o.e.alturaRel }, t));
      if (!o.tam) {
        let f = (o.e.tamanho ?? 1) * 40 * u;
        o.el.style.fontSize = `${f}px`;
        o.el.style.width = 'auto';
        const d0 = o.el.style.display;
        o.el.style.display = 'flex';
        // no máximo 44% da largura: um rótulo da esquerda e um da direita nunca se cruzam
        for (let i = 0; i < 2 && o.el.offsetWidth > W * 0.44; i++) { f *= (W * 0.43) / o.el.offsetWidth; o.el.style.fontSize = `${f}px`; }
        o.fonte = f;
        o.tam = [o.el.offsetWidth, o.el.offsetHeight];
        o.el.style.display = d0;
      }
      o.a2 = [ax, ay];
      lados[ax < W / 2 ? 0 : 1].push(o);
    }
    const altura = (l) => l.reduce((s, o) => s + o.tam[1] + gap, -gap);
    for (const [a, b] of [[lados[0], lados[1]], [lados[1], lados[0]]]) {
      // lado cheio demais: o mais perto do centro troca de lado
      while (altura(a) > yMax - yMin && a.length > b.length + 1) {
        a.sort((p, q) => Math.abs(q.a2[0] - W / 2) - Math.abs(p.a2[0] - W / 2) || String(p.e.parte).localeCompare(String(q.e.parte)));
        b.push(a.pop());
      }
    }
    lados.forEach((l, i) => {
      l.sort((p, q) => p.a2[1] - q.a2[1] || String(p.e.parte).localeCompare(String(q.e.parte)));
      let y = yMin;
      for (const o of l) { const h = o.tam[1]; o.yr = Math.max(clamp(o.a2[1], yMin + h / 2, yMax - h / 2), y + h / 2); y = o.yr + h / 2 + gap; }
      let lim = yMax;
      for (let j = l.length - 1; j >= 0; j--) { const o = l[j]; o.yr = Math.min(o.yr, lim - o.tam[1] / 2); lim = o.yr - o.tam[1] / 2 - gap; }
      for (const o of l) o.lugar = [i === 0 ? W * 0.04 + o.tam[0] / 2 : W * 0.96 - o.tam[0] / 2, o.yr];
    });
  }

  // ---------- gráficos (SVG desenhado de novo a cada quadro em que muda) ----------
  function desenharGrafico(o, k) {
    const e = o.e;
    const dados = e.dados || [];
    const cores = ['#ffd60a', '#2f80ed', '#2fb344', '#e53935', '#ab47bc', '#ff9800'];
    const svg = o.el.querySelector('svg');
    const chave = k.toFixed(3);
    if (o.ultimo === chave) return;
    o.ultimo = chave;
    const max = Math.max(...dados.map((d) => d.valor), 1e-9);
    let s = '';
    if ((e.forma || 'barras') === 'barras') {
      const n = dados.length;
      const bw = 300 / n;
      dados.forEach((d, i) => {
        const kk = clamp(k * (n + 1) - i, 0, 1);
        const h = 200 * (d.valor / max) * CURVAS.elastico(kk);
        const x = 50 + i * bw + bw * 0.15;
        s += `<rect x="${x}" y="${250 - h}" width="${bw * 0.7}" height="${h}" rx="10" fill="${d.cor || cores[i % 6]}" stroke="${PRETO}" stroke-width="6"/>`;
        s += `<text x="${x + bw * 0.35}" y="${242 - h}" font-size="30" text-anchor="middle" class="g-num">${kk > 0.6 ? esc(d.texto ?? fmt(d.valor)) : ''}</text>`;
        s += `<text x="${x + bw * 0.35}" y="288" font-size="26" text-anchor="middle" class="g-rot">${esc(d.rotulo)}</text>`;
      });
      s = `<line x1="40" y1="250" x2="370" y2="250" stroke="${PRETO}" stroke-width="6" stroke-linecap="round"/>${s}`;
    } else if (e.forma === 'pizza') {
      const tot = dados.reduce((a, d) => a + d.valor, 0) || 1;
      let a0 = -Math.PI / 2;
      const lim = -Math.PI / 2 + Math.PI * 2 * smooth(k);
      dados.forEach((d, i) => {
        let a1 = a0 + (Math.PI * 2 * d.valor) / tot;
        const fim = Math.min(a1, lim);
        if (fim > a0) {
          const g = fim - a0 > Math.PI ? 1 : 0;
          const p = (a) => `${200 + Math.cos(a) * 120},${150 + Math.sin(a) * 120}`;
          s += `<path d="M200,150 L${p(a0)} A120,120 0 ${g} 1 ${p(fim)} Z" fill="${d.cor || cores[i % 6]}" stroke="${PRETO}" stroke-width="6" stroke-linejoin="round"/>`;
          if (k > 0.95) { const am = (a0 + a1) / 2; s += `<text x="${200 + Math.cos(am) * 78}" y="${160 + Math.sin(am) * 78}" font-size="26" text-anchor="middle" class="g-num">${esc(d.rotulo)}</text>`; }
        }
        a0 = a1;
      });
    } else {
      const n = dados.length;
      const pts = dados.map((d, i) => [50 + (i * 300) / Math.max(1, n - 1), 250 - 200 * (d.valor / max)]);
      const L = pts.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
      const dstr = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
      s += `<line x1="40" y1="250" x2="370" y2="250" stroke="${PRETO}" stroke-width="6" stroke-linecap="round"/>`;
      s += `<path d="${dstr}" fill="none" stroke="${PRETO}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - k)}"/>`;
      s += `<path d="${dstr}" fill="none" stroke="${e.cor || '#2f80ed'}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - k)}"/>`;
      pts.forEach((p, i) => { if (k * (n - 1) >= i - 0.01) s += `<circle cx="${p[0]}" cy="${p[1]}" r="10" fill="#fff" stroke="${PRETO}" stroke-width="5"/><text x="${p[0]}" y="288" font-size="24" text-anchor="middle" class="g-rot">${esc(dados[i].rotulo)}</text>`; });
    }
    svg.innerHTML = s;
  }

  // ---------- globais: marca d'água, cartão final, barra de progresso ----------
  const cred = sb.creditos;
  let marca = null;
  let cartao = null;
  if (cred?.marca) {
    marca = document.createElement('div');
    marca.className = 'marca';
    marca.textContent = cred.handle;
    raiz.appendChild(marca);
  }
  const DUR = sb.duracao;
  const inicioCartao = cred?.cartaoFinal ? Math.max(0, DUR - (cred.duracaoCartao ?? 2.6)) : Infinity;
  if (cred?.cartaoFinal) {
    cartao = document.createElement('div');
    cartao.className = 'cartao-final';
    cartao.innerHTML = `<span class="avatar">${esc((cred.handle || '@').replace('@', '').slice(0, 1).toUpperCase())}</span><b>${esc(cred.handle)}</b><span class="botao">SEGUIR</span>`;
    cartao.style.display = 'none';
    raiz.appendChild(cartao);
  }
  let barra = null;
  if (sb.progresso) {
    barra = document.createElement('div');
    barra.className = 'progresso';
    const caps = sb.cenas.filter((c) => c.capitulo).map((c) => c.inicio / DUR);
    barra.innerHTML = `<i></i>${caps.map((x) => `<s style="left:${x * 100}%"></s>`).join('')}`;
    raiz.appendChild(barra);
  }

  // ---------- atualização ----------
  function atualizar(t, cena, cenas) {
    for (const c of cenas) {
      if (c === cena) continue;
      for (const x of c.textos) x.el.style.display = 'none';
      for (const x of c.elementos) { x.el.style.display = 'none'; if (x.linha) x.linha.style.display = 'none'; }
    }
    let tituloVisivel = false;
    for (const x of cena.textos) {
      const dentro = t >= x.de && t < x.ate;
      x.el.style.display = dentro ? (x.estilo === 'tempo' ? 'flex' : 'block') : 'none';
      if (!dentro) continue;
      if (['titulo', 'destaque', 'tempo', 'erro', 'acerto', 'dado'].includes(x.estilo)) tituloVisivel = true;
      const anim = x.t.animacao || 'pop';
      const k = clamp((t - x.de) / 0.25, 0, 1);
      const sai = clamp((x.ate - t) / 0.15, 0, 1);
      let txt = x.texto;
      let escala = lerp(0.6, 1, popBack(k));
      let dy = 0;
      if (anim === 'maquina') { txt = x.texto.slice(0, Math.ceil(x.texto.length * clamp((t - x.de) / Math.min(1.6, 0.06 * x.texto.length + 0.2), 0, 1))); escala = 1; }
      else if (anim === 'quica') { escala = 1; dy = -(1 - CURVAS.quica(clamp((t - x.de) / 0.6, 0, 1))) * 220 * u; }
      else if (anim === 'desliza') { escala = 1; dy = 0; x.el.style.translate = `${(1 - CURVAS.freia(k)) * -W * 0.6}px 0`; }
      if (anim === 'palavras') {
        const ks = x.palavras.map((_, i) => clamp((t - x.de - i * 0.09) / 0.22, 0, 1));
        const html = x.palavras.map((w, i) => (w.trim() ? `<span style="display:inline-block;transform:scale(${Math.max(0.001, popBack(ks[i]))});opacity:${ks[i] > 0 ? 1 : 0}">${esc(w)}</span>` : w)).join('');
        if (html !== x.ultimo) { x.span.innerHTML = html; x.ultimo = html; }
        escala = 1;
      } else if (txt !== x.ultimo) { x.span.textContent = txt; x.ultimo = txt; }
      const giro = x.estilo === 'destaque' || x.estilo === 'erro' ? -3 : x.estilo === 'acerto' ? 2 : 0;
      x.el.style.transform = `translateY(${dy}px) rotate(${giro}deg) scale(${escala})`;
      x.el.style.opacity = String(Math.min(anim === 'pop' ? k * 2 : 1, sai));
    }
    // textos da parte de cima visíveis ao mesmo tempo (sem "y" próprio) se empilham na ordem em que entraram
    const topo = cena.textos.filter((x) => t >= x.de && t < x.ate && x.t.y === undefined && ['titulo', 'destaque', 'tempo', 'erro', 'acerto', 'dado'].includes(x.estilo));
    if (topo.length > 1) {
      topo.sort((a, b) => a.de - b.de);
      let base = -Infinity;
      for (const x of topo) {
        x.el.style.top = '';
        let y = x.el.offsetTop;
        if (y < base) { y = base; x.el.style.top = `${y}px`; }
        base = y + x.el.offsetHeight + 10 * u;
      }
    } else for (const x of topo) if (x.el.style.top) x.el.style.top = '';

    arrumarRotulos(cena, t);
    for (const o of cena.elementos) {
      const e = o.e;
      const dentro = t >= o.de && t < o.ate;
      o.el.style.display = dentro ? 'flex' : 'none';
      if (o.linha) o.linha.style.display = dentro ? 'inline' : 'none';
      if (!dentro) continue;
      if (e.tipo === 'vinheta' || e.tipo === 'divisoria') {
        o.el.style.display = 'block';
        const kv = e.chaves ? clamp(chaves(e.chaves, t, true), 0, 1) : Math.min(clamp((t - o.de) / 0.3, 0, 1), clamp((o.ate - t) / 0.2, 0, 1));
        o.el.style.opacity = String(kv * (e.intensidade ?? 1));
        // V5: com "alvo", a vinheta vira holofote: o claro fica em cima do objeto (projeção da caixa dele)
        const ent = e.alvo && cena.ents[e.alvo];
        if (ent && kv > 0) {
          if (e.caixa) { // só as partes principais (caixa no espaço do objeto)
            CAIXA.makeEmpty();
            for (let i = 0; i < 8; i++) CAIXA.expandByPoint(ent.obj.localToWorld(V2.set(e.caixa[0] + (i & 1 ? 0.5 : -0.5) * e.caixa[3], e.caixa[1] + (i & 2 ? 0.5 : -0.5) * e.caixa[4], e.caixa[2] + (i & 4 ? 0.5 : -0.5) * e.caixa[5])));
          } else CAIXA.setFromObject(ent.obj);
          let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
          for (let i = 0; i < 8; i++) {
            const [sx, sy] = projetar(V2.set(i & 1 ? CAIXA.max.x : CAIXA.min.x, i & 2 ? CAIXA.max.y : CAIXA.min.y, i & 4 ? CAIXA.max.z : CAIXA.min.z));
            x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
          }
          const rx = clamp((x1 - x0) * 0.62, W * 0.18, W * 0.9);
          const ry = clamp((y1 - y0) * 0.62, H * 0.1, H * 0.6);
          o.el.style.background = `radial-gradient(ellipse ${rx.toFixed(0)}px ${ry.toFixed(0)}px at ${((x0 + x1) / 2).toFixed(0)}px ${((y0 + y1) / 2).toFixed(0)}px, rgba(4, 10, 28, 0) 55%, rgba(4, 10, 28, .66) 100%)`;
        }
        continue;
      }
      let x = (e.pos ? e.pos[0] : 0.5) * W;
      let y = (e.pos ? e.pos[1] : 0.5) * H;
      let px = null;
      if (e.ancora) {
        const p3 = ponto3d(cena, { ancora: e.ancora, alturaRel: e.alturaRel, y: e.y, parte: e.parte }, t);
        const [ax, ay] = projetar(p3);
        px = [ax, ay];
        x = ax + (e.dx || 0) * W;
        y = ay + (e.dy || 0) * H;
        if (o.lugar) [x, y] = o.lugar;
      }
      const k = clamp((t - o.de) / 0.3, 0, 1);
      const sai = clamp((o.ate - t) / 0.2, 0, 1);
      let escE = popBack(k) * (e.pulsa ? 1 + 0.06 * Math.sin(t * 12) : 1);
      let ox = 0;
      let oy = 0;
      if (e.tipo === 'seta' && e.balanca !== false) { const b = Math.sin(t * 8) * 0.014 * W; ox = o.dirSeta[0] * b; oy = o.dirSeta[1] * b; }
      const larg = (e.tamanho ?? (e.tipo === 'etiqueta' ? 1 : 0.22)) * W;
      if (['etiqueta', 'contador', 'balao', 'cota', 'seta_curva', 'janela_rotulo'].includes(e.tipo)) {
        o.el.style.fontSize = `${o.fonte ?? (e.tamanho ?? 1) * 40 * u}px`;
        o.el.style.width = 'auto';
      } else if (e.tipo === 'lista' || e.tipo === 'grafico') {
        o.el.style.fontSize = `${(e.tamanho ?? 1) * 40 * u}px`;
        o.el.style.width = `${(e.largura ?? (e.tipo === 'grafico' ? 0.7 : 0.78)) * W}px`;
      } else { o.el.style.width = `${larg}px`; o.el.style.height = `${o.dupla ? larg / 2 : larg}px`; }

      if (e.tipo === 'contador') {
        const dur = e.duracao ?? Math.min(2, (o.ate - o.de) * 0.7);
        const kk = CURVAS.freia(clamp((t - o.de) / dur, 0, 1));
        const v = lerp(e.valorDe ?? 0, e.valorAte ?? e.valor ?? 100, kk);
        const s = `${e.prefixo || ''}${e.abreviar ? abreviar(v) : fmt(v, e.casas ?? 0)}${e.unidade ? ` ${e.unidade}` : ''}`;
        const b = o.el.querySelector('b');
        if (b.textContent !== s) b.textContent = s;
        if (e.cor) b.style.color = e.cor;
      }
      if (e.tipo === 'grafico') desenharGrafico(o, clamp((t - o.de) / (e.duracao ?? 1.2), 0, 1));
      if (e.tipo === 'lista') {
        const n = (e.itens || []).length;
        const tempos = e.revela || Array.from({ length: n }, (_, i) => o.de + 0.3 + i * Math.min(1.2, (o.ate - o.de - 0.6) / Math.max(1, n)));
        o.el.querySelectorAll('li').forEach((li, i) => {
          const kk = clamp((t - tempos[i]) / 0.3, 0, 1);
          li.style.opacity = String(kk);
          li.style.transform = `translateX(${(1 - CURVAS.freia(kk)) * -40 * u}px)`;
          li.classList.toggle('feito', e.marca === 'check' && kk >= 1);
        });
      }
      if (e.tipo === 'balao' && px) { x = px[0] + (e.dx ?? 0.12) * W; y = px[1] + (e.dy ?? -0.06) * H; }
      if (sb.versao >= 7 && px && ['etiqueta', 'balao'].includes(e.tipo)) x = naTela(x, o.el.offsetWidth, px[0], W);
      if (o.linha && e.tipo === 'etiqueta' && px) {
        const [l0, l1, pt] = o.linha.children;
        for (const l of [l0, l1]) { l.setAttribute('x1', x); l.setAttribute('y1', y); l.setAttribute('x2', px[0]); l.setAttribute('y2', px[1]); }
        pt.setAttribute('cx', px[0]); pt.setAttribute('cy', px[1]);
        o.linha.style.opacity = String(Math.min(k * 3, sai));
      }
      if (e.tipo === 'cota' || e.tipo === 'seta_curva') {
        const [ax, ay] = projetar(ponto3d(cena, e.a, t));
        const [bx, by] = projetar(ponto3d(cena, e.b, t));
        const kk = smooth(clamp((t - o.de) / 0.6, 0, 1));
        const ex = lerp(ax, bx, kk);
        const ey = lerp(ay, by, kk);
        if (e.tipo === 'cota') {
          const [l0, l1, la, lb] = o.linha.children;
          for (const l of [l0, l1]) { l.setAttribute('x1', ax); l.setAttribute('y1', ay); l.setAttribute('x2', ex); l.setAttribute('y2', ey); }
          const nx = -(by - ay); const ny = bx - ax; const nl = Math.hypot(nx, ny) || 1; const tk = 22 * u;
          for (const [l, cx, cy] of [[la, ax, ay], [lb, ex, ey]]) { l.setAttribute('x1', cx + (nx / nl) * tk); l.setAttribute('y1', cy + (ny / nl) * tk); l.setAttribute('x2', cx - (nx / nl) * tk); l.setAttribute('y2', cy - (ny / nl) * tk); }
          x = (ax + bx) / 2 + (nx / nl) * 50 * u; y = (ay + by) / 2 + (ny / nl) * 50 * u;
        } else {
          const mx = (ax + bx) / 2 - (by - ay) * 0.25; const my = (ay + by) / 2 + (bx - ax) * 0.25;
          const d = `M${ax},${ay} Q${mx},${my} ${bx},${by}`;
          const [f, c, ponta] = o.linha.children;
          for (const p of [f, c]) { p.setAttribute('d', d); const L = p.getTotalLength(); p.style.strokeDasharray = L; p.style.strokeDashoffset = L * (1 - kk); }
          const ang = Math.atan2(by - my, bx - mx);
          const s = 34 * u;
          ponta.setAttribute('points', `${bx},${by} ${bx - Math.cos(ang - 0.5) * s},${by - Math.sin(ang - 0.5) * s} ${bx - Math.cos(ang + 0.5) * s},${by - Math.sin(ang + 0.5) * s}`);
          ponta.style.opacity = kk > 0.95 ? 1 : 0;
          x = mx; y = my;
        }
        o.linha.style.opacity = String(sai);
        if (!e.texto) { o.el.style.display = 'none'; continue; }
        escE = 1;
      }
      o.el.style.left = `${x + ox}px`;
      o.el.style.top = `${y + oy}px`;
      const rotE = ['seta', 'icone'].includes(e.tipo) ? o.rot : 0;
      o.el.style.transform = `translate(-50%, -50%) rotate(${rotE}deg) scale(${Math.max(0.001, escE)})`;
      o.el.style.opacity = String(Math.min(k * 3, sai));
    }

    if (marca) marca.style.opacity = t >= inicioCartao ? '0' : String(cred.opacidade ?? 0.38);
    if (cartao) {
      const dentro = t >= inicioCartao;
      cartao.style.display = dentro ? 'flex' : 'none';
      if (dentro) {
        const k = clamp((t - inicioCartao) / 0.35, 0, 1);
        cartao.style.transform = `translateX(-50%) scale(${Math.max(0.001, popBack(k))})`;
        const clicou = t - inicioCartao > 1.1;
        const botao = cartao.querySelector('.botao');
        const txt = clicou ? 'SEGUINDO ✓' : 'SEGUIR';
        if (botao.textContent !== txt) botao.textContent = txt;
        cartao.classList.toggle('seguindo', clicou);
        botao.style.transform = `scale(${t - inicioCartao > 0.9 && !clicou ? 0.88 : 1})`;
      }
    }
    if (barra) barra.firstChild.style.width = `${(t / DUR) * 100}%`;
    return tituloVisivel;
  }

  return { construir, atualizar, projetar };
}
