// Padrões inteligentes: transforma um storyboard CURTO no storyboard completo que o motor desenha.
// É JS puro (sem Three.js): o player (navegador), o validador e o render (Node) usam a mesma expansão.
//
// O que ele preenche sozinho (tudo opcional; um storyboard antigo, todo explícito, passa quase intacto):
//  - "duracao" pelo fim da última palavra (+0,6 s); "formato" 1080×1920×30.
//  - tempos das cenas pelas frases ("frases": [3, 4] ou "frase": 3), por "dur" ou pelo vizinho.
//  - tempos relativos em qualquer campo de tempo: "+1.2" (do início da cena), "-0.5" (antes do fim),
//    "50%" (meio da cena), "inicio", "fim".
//  - "mundo": objetos/personagens/fluxos declarados uma vez e presentes em todas as cenas.
//  - "receita"/"receitas": uma linha vira objetos + fluxos + ações + câmera (engine/receitas.js).
//  - "narrador": o personagem fala (talk sincronizado) e vira para a câmera nas cenas em que aparece.
//  - câmera automática quando a cena não tem "camera" (varia plano, ângulo e alvo a cada corte).
//  - "capitulo": true → flash; "ritmo": "continuo" → câmera desliza entre cenas sem corte seco.
//  - créditos do canal (marca d'água e cartão final) a partir de config/canal.json.

import { expandirReacoes } from './reacoes.js';
import { aplicarEstiloV7 } from './estilo_v7.js';
import { ajustarFluxosNoCano } from './fluxo_cano.js';
import { expandirCameraJanela } from '../assets/scenery/v72_casas.js';
import { registrarObjetoNovo } from '../assets/scenery/objetos_novos.js';
import { aplicarContexto } from './contexto.js';
import { aplicarDiretor, normalizarElenco } from './diretor.js';
import { VIDA_PADRAO } from './vida.js';
import { RECEITAS } from './receitas.js';
import { expandirV5 } from './geradores.js';
import { expandirPorDentro, marcarCamerasManuais } from './por_dentro_sb.js';
const DETALHE_PADRAO = 0.6; // igual a engine/detalhes.js (aqui sem Three.js)
const DETALHE_V7 = 1; const DETALHE_MIN_V7 = 0.8; // V7: todo cenário é detalhado

const TEMPO = new Set(['de', 'ate', 'em', 'aparece', 'some', 'inicio', 'fim', 'solta', 'pega']);
const CHAVES_T = new Set(['etapa', 'giro', 'escala', 'cor', 'brilho', 'opacidade', 'pos', 'valor', 'nivel', 'crescer', 'murchar', 'explodir', 'montagem', 'raiox', 'intensidade', 'chaves', 'expressoes', 'dentro', 'funcionar', 'camadas', 'destacar']);
const GRANDES = new Set(['chao', 'rua_reta', 'cruzamento', 'campo_futebol', 'ponte_viga', 'arranha_ceu', 'cerca', 'muro']);

const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const lista = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);

// "+1.2" | "-0.5" | "50%" | "inicio" | "fim" | número → segundos absolutos
export function tempoAbs(v, ini, fim) {
  if (num(v)) return v;
  if (typeof v !== 'string') return v;
  const s = v.trim();
  if (s === 'inicio') return ini;
  if (s === 'fim') return fim;
  if (/^[+-]?\d+(\.\d+)?%$/.test(s)) return ini + (fim - ini) * (parseFloat(s) / 100);
  if (/^\+\d*(\.\d+)?$/.test(s) || /^\+\d+(\.\d+)?$/.test(s)) return +(ini + parseFloat(s.slice(1))).toFixed(4);
  if (/^-\d+(\.\d+)?$/.test(s)) return +(fim - parseFloat(s.slice(1))).toFixed(4);
  return v;
}

// percorre um pedaço do storyboard convertendo campos de tempo
function resolverTempos(no, ini, fim, chave = '') {
  if (Array.isArray(no)) {
    // keyframes [[t, v], ...] ou [{ t, ... }]
    if (CHAVES_T.has(chave) && no.length && Array.isArray(no[0]) && no[0].length === 2) {
      for (const k of no) k[0] = tempoAbs(k[0], ini, fim);
      return no;
    }
    for (let i = 0; i < no.length; i++) no[i] = resolverTempos(no[i], ini, fim, chave === 'chaves' ? 'chave' : '');
    return no;
  }
  if (no && typeof no === 'object') {
    for (const [k, v] of Object.entries(no)) {
      if (TEMPO.has(k) || (chave === 'chave' && k === 't')) no[k] = tempoAbs(v, ini, fim);
      else no[k] = resolverTempos(v, ini, fim, k);
    }
  }
  return no;
}

// tempos das cenas: explícitos, por frase, por "dur" ou distribuídos
function tempoDasCenas(cenas, frases, duracao) {
  const fr = (n) => frases.find((f) => f.n === n) || frases[n - 1];
  const ini = cenas.map((c, i) => {
    if (num(c.inicio)) return c.inicio;
    if (i === 0) return 0;
    const ns = lista(c.frases ?? c.frase);
    if (ns.length && frases.length) {
      const f = fr(ns[0]);
      if (f) return Math.max(0, +(f.inicio - 0.08).toFixed(3));
    }
    return null;
  });
  // "dur" encadeado
  for (let i = 0; i < cenas.length; i++) {
    if (ini[i] === null && i > 0 && ini[i - 1] !== null && num(cenas[i - 1].dur)) ini[i] = +(ini[i - 1] + cenas[i - 1].dur).toFixed(3);
  }
  // buracos: distribui entre vizinhos conhecidos
  for (let i = 0; i < cenas.length; i++) {
    if (ini[i] !== null) continue;
    let j = i;
    while (j < cenas.length && ini[j] === null) j++;
    const a = ini[i - 1];
    const b = j < cenas.length ? ini[j] : (num(cenas[i - 1]?.fim) ? cenas[i - 1].fim : duracao);
    const passo = (b - a) / (j - i + 1);
    for (let k = i; k < j; k++) ini[k] = +(a + passo * (k - i + 1)).toFixed(3);
  }
  cenas.forEach((c, i) => {
    c.inicio = ini[i];
    if (!num(c.fim)) {
      if (i + 1 < cenas.length) c.fim = ini[i + 1];
      else c.fim = duracao;
    }
  });
  cenas[cenas.length - 1].fim = duracao;
}

// junta mundo + cena: itens com o mesmo id na cena completam/sobrescrevem o do mundo
function juntar(base, daCena, ocultos) {
  const out = [];
  const porId = new Map(daCena.filter((x) => x.id).map((x) => [x.id, x]));
  for (const b of base) {
    if (ocultos.has(b.id)) continue;
    const s = porId.get(b.id);
    if (s) { porId.delete(b.id); out.push({ ...clone(b), ...s, _mundo: true }); } else out.push({ ...clone(b), _mundo: true });
  }
  for (const s of daCena) if (!s.id || porId.has(s.id)) out.push(s);
  return out;
}

// versão "parada" de um item que continua nas cenas seguintes: mesma aparência, no lugar e no estado em que terminou
function congelar(o) {
  const f = {};
  for (const k of ['id', 'asset', 'preset', 'params', 'variante', 'giro', 'escala', 'cor', 'contorno', 'toon', 'overrides', 'config', 'brilho', 'opacidade', 'permanece']) if (o[k] !== undefined) f[k] = clone(o[k]);
  let pos = o.pos || [0, 0];
  for (const m of o.movimentos || []) if (Array.isArray(m.para)) pos = m.para;
  f.pos = clone(pos);
  if (Array.isArray(o.etapa) && o.etapa.length) f.etapa = [[0, o.etapa[o.etapa.length - 1][1]]];
  else if (typeof o.etapa === 'number') f.etapa = o.etapa;
  if (o.rosto) f.rosto = typeof o.rosto === 'object' ? { expressao: o.rosto.expressao, fase: o.rosto.fase, olhos: o.rosto.olhos } : o.rosto;
  return f;
}

const sobrepoe = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;

// câmera automática: varia plano, ângulo e alvo a cada corte (determinístico pelo número da cena)
const PADRAO_CAM = [
  { plano: 'geral', angulo: 18, elevacao: 14, deriva: -12, aproxima: 0.9 },
  { plano: 'medio', angulo: -24, elevacao: 9, deriva: 10, aproxima: 0.9 },
  { plano: 'close', angulo: 14, elevacao: 6, deriva: -8, aproxima: 0.94 },
  { plano: 'geral', angulo: -34, elevacao: 22, deriva: 14, aproxima: 0.86 },
  { plano: 'medio', angulo: 32, elevacao: 12, deriva: -10, aproxima: 0.9 },
];
function cameraAuto(c, i, narrador) {
  const objs = (c.objetos || []).filter((o) => !GRANDES.has(o.asset));
  const temNarr = narrador && (c.personagens || []).some((p) => p.id === narrador);
  const foco = c.foco || (objs.find((o) => !o._mundo) || objs[0])?.id;
  let alvo = foco;
  if (temNarr && (!foco || (i % 2 === 1 && !c.foco))) alvo = narrador;
  if (!alvo) alvo = (c.personagens || [])[0]?.id || (c.objetos || [])[0]?.id;
  if (!alvo) return { tipo: 'fixa', pos: [0, 3.2, 12], olha: [0, 1.4, 0] };
  const p = { ...PADRAO_CAM[i % PADRAO_CAM.length] };
  if (alvo === narrador) {
    p.plano = i % 4 === 1 ? 'close' : 'medio';
    p.angulo = [10, -14, 18, -8][i % 4];
    p.elevacao = 6;
  }
  return { tipo: 'enquadrar', alvo, ...p };
}

// fala do narrador: talk sincronizado com as palavras da cena + vira para a câmera
function aplicarNarrador(c, narrador, palavras) {
  const p = (c.personagens || []).find((x) => x.id === narrador);
  if (!p || c.narrador === false) return;
  const acoes = (p.acoes ||= []);
  if (acoes.some((a) => a.clip === 'talk')) return;
  const ws = palavras.filter((w) => w.inicio < c.fim && w.fim > c.inicio);
  if (!ws.length) return;
  const de = Math.max(c.inicio, ws[0].inicio - 0.05);
  const ate = Math.min(c.fim, ws[ws.length - 1].fim + 0.15);
  const ocupado = acoes.some((a) => (a.camada || 0) === 0 && sobrepoe(a.de ?? c.inicio, a.ate ?? c.fim, de, ate))
    || (p.movimentos || []).some((m) => sobrepoe(m.de, m.ate, de, ate));
  acoes.push(ocupado
    ? { clip: 'talk', de, ate, fala: true, camada: 1, mascara: ['head', 'face'] }
    : { clip: 'talk', de, ate, fala: true });
  if (!(p.viraPara || []).some((v) => v.em >= c.inicio - 0.01 && v.em < c.fim) && !(p.movimentos || []).some((m) => sobrepoe(m.de, m.ate, c.inicio, c.fim))) {
    (p.viraPara ||= []).push({ em: c.inicio, alvo: 'camera' });
  }
}

// receitas: cada uma devolve um pedaço de cena { objetos, personagens, fluxos, ... }
const PARTES = ['objetos', 'personagens', 'fluxos', 'rastros', 'elementos', 'textos', 'escritas', 'efeitos', 'sons', 'luzes', 'graficos', 'contadores', 'baloes'];
function expandirReceitas(c, avisos, rec) {
  const rs = [...lista(c.receita), ...lista(c.receitas)].map((r) => (typeof r === 'string' ? { receita: r } : r));
  delete c.receita; delete c.receitas;
  rs.forEach((r, k) => {
    const nome = typeof r === 'string' ? r : r.receita;
    const def = rec[nome];
    if (!def) { avisos.push(`Cena ${c.inicio}s: receita "${nome}" não existe (veja: npm run ajuda -- receitas).`); return; }
    const params = { ...Object.fromEntries(Object.entries(def.params || {}).map(([n, v]) => [n, v[0]])), ...(typeof r === 'object' ? r : {}) };
    const id = params.id || (k ? `${nome}${k + 1}` : nome);
    params.id = id;
    const ctx = { inicio: c.inicio, fim: c.fim, dur: c.fim - c.inicio, id, cena: c, rel: (x) => c.inicio + (c.fim - c.inicio) * x };
    const frag = def.gerar(params, ctx) || {};
    for (const parte of PARTES) {
      if (!frag[parte]) continue;
      const lista = (c[parte] ||= []);
      for (const item of frag[parte]) {
        // mesmo id já na cena: completa o item (listas como "acoes" são somadas)
        const ex = item.id && (parte === 'objetos' || parte === 'personagens') ? lista.find((x) => x.id === item.id) : null;
        if (!ex) { lista.push(item); continue; }
        for (const [k, v] of Object.entries(item)) ex[k] = Array.isArray(v) && Array.isArray(ex[k]) && ['acoes', 'movimentos', 'viraPara', 'olhaPara'].includes(k) ? [...ex[k], ...v] : v;
      }
    }
    if (frag.camera && !c.camera) c.camera = frag.camera;
    if (frag.ambiente) c.ambiente = { ...frag.ambiente, ...(c.ambiente || {}) };
    if (frag.foco && !c.foco) c.foco = frag.foco;
    if (frag.mergulho && !c.mergulho) c.mergulho = frag.mergulho;
    if (frag.comparar && !c.comparar) c.comparar = frag.comparar;
  });
}

export function prepararStoryboard(entrada, { frases = [], palavras = [], canal = null, receitas = RECEITAS, lerArquivo = null } = {}) {
  const sb = clone(entrada);
  const avisos = [];
  sb.versao ??= 2;
  sb.formato = { largura: 1080, altura: 1920, fps: 30, ...(sb.formato || {}) };
  sb.ambiente ||= {};
  sb.legendas = { destaques: sb.versao >= 2, ...(sb.legendas || {}) };
  sb.cenas ||= [];
  // V7: objetos que a biblioteca não tinha, descritos em peças no próprio storyboard (viram assets comuns)
  if (sb.versao >= 7 && Array.isArray(sb.objetosNovos)) {
    for (const d of sb.objetosNovos) { try { registrarObjetoNovo(d, 'video'); } catch { /* o validador mostra o erro de cada peça */ } }
  }
  // V5: geradores, membros, rótulos em lote, grupos e câmera curta viram itens comuns (engine/geradores.js)
  if (sb.versao >= 5) expandirV5(sb, { lerArquivo, avisos });
  if (!frases.length && palavras.length) frases = frasesDePalavras(palavras);
  // V5: cena sem tempo nenhum pega a próxima frase (a 1ª cena, a frase 1; depois, a seguinte à última usada)
  if (sb.versao >= 5 && frases.length) {
    let ult = 0;
    for (const c of sb.cenas) {
      const ns = lista(c.frases ?? c.frase);
      if (!ns.length && !num(c.inicio) && !num(c.fim) && !num(c.dur) && ult < frases.length) c.frases = [ult + 1];
      const usadas = lista(c.frases ?? c.frase).filter(num);
      if (usadas.length) ult = Math.max(...usadas);
    }
  }
  if (!num(sb.duracao)) {
    const fimFala = palavras.length ? palavras[palavras.length - 1].fim : frases.length ? frases[frases.length - 1].fim : 0;
    const somaDur = sb.cenas.reduce((s, c) => s + (num(c.dur) ? c.dur : 0), 0);
    sb.duracao = +(Math.max(fimFala ? fimFala + 0.6 : 0, somaDur, ...sb.cenas.map((c) => (num(c.fim) ? c.fim : 0))) || 5).toFixed(2);
  }
  if (!sb.cenas.length) sb.cenas.push({});
  tempoDasCenas(sb.cenas, frases, sb.duracao);
  // V7: cenário escolhido à mão na cena não é trocado pelo "lugar do objeto" do diretor
  if (sb.versao >= 7) for (const c of sb.cenas) if (c.ambiente?.fundo) c._fundoMao = true;
  // V3: lê a fala/nota de cada cena e escolhe cenário, horário e (se vazia) um protagonista
  if (sb.versao >= 3 && sb.contexto !== false) {
    const fr = (n) => frases.find((f) => f.n === n) || frases[n - 1];
    const textoDaCena = (c) => {
      const ns = lista(c.frases ?? c.frase);
      const falas = ns.length ? ns.map((n) => fr(n)?.texto) : palavras.filter((w) => w.inicio >= c.inicio && w.inicio < c.fim).map((w) => w.palavra);
      return [c.contexto, c.nota, ...falas, ...(c.textos || []).map((t) => t.texto)].filter(Boolean).join(' ');
    };
    sb.contextoAplicado = aplicarContexto(sb, textoDaCena);
  }

  const mundo = sb.mundo || {};
  resolverTempos(mundo, 0, sb.duracao);
  // V5: elenco fixo do canal (config/canal.json) ou do storyboard; o principal vira narrador se ninguém foi escolhido
  const elenco = sb.versao >= 5 ? normalizarElenco(sb.elenco || canal?.elenco) : null;
  if (elenco?.principal && !sb.narrador) {
    const fixo = (mundo.personagens || []).find((x) => x.preset === elenco.principal || x.id === elenco.principal);
    if (fixo) sb.narrador = fixo.id;
  }
  const narrador = sb.narrador;
  // V4: diretor de cenas (regras locais): objetos do assunto, gestos, emoção, câmera, transições, cena nunca vazia
  const comDiretor = sb.versao >= 4 && sb.diretor !== false;
  if (comDiretor) {
    const fr = (n) => frases.find((f) => f.n === n) || frases[n - 1];
    const textoDaCena = (c) => { const ns = lista(c.frases ?? c.frase); const falas = ns.length ? ns.map((n) => fr(n)?.texto) : palavras.filter((w) => w.inicio >= c.inicio && w.inicio < c.fim).map((w) => w.palavra); return [c.nota, ...falas].filter(Boolean).join(' '); };
    sb.cenas.forEach((c) => expandirReceitas(c, avisos, receitas));
    if (sb.versao >= 5) marcarCamerasManuais(sb);
    sb.diretorAplicado = aplicarDiretor(sb, { textoDaCena, palavras, mundo, elenco });
  }
  for (const c of sb.cenas) delete c._fundoMao;

  let fixos = []; // itens com "permanece": true das cenas anteriores
  sb.cenas.forEach((c, i) => {
    expandirReceitas(c, avisos, receitas);
    if (sb.versao >= 5 && !comDiretor && c.camera) c._camMao = true;
    resolverTempos(c, c.inicio, c.fim);
    if (c.mundo === false) fixos = [];
    else if (fixos.length) {
      const ocultos = new Set(lista(c.oculta));
      for (const parte of ['objetos', 'personagens']) {
        const base = fixos.filter((f) => f.parte === parte && !ocultos.has(f.item.id)).map((f) => f.item);
        if (base.length) c[parte] = juntar(base, c[parte] || [], ocultos);
      }
    }
    if (c.mundo !== false) {
      const ocultos = new Set(lista(c.oculta));
      for (const parte of ['objetos', 'personagens']) {
        const base = mundo[parte] || [];
        if (base.length) c[parte] = juntar(base, c[parte] || [], ocultos);
      }
      for (const parte of ['fluxos', 'escritas', 'luzes']) {
        if (mundo[parte]?.length) c[parte] = [...clone(mundo[parte]), ...(c[parte] || [])];
      }
    }
    // V5: verbos "por dentro" (rótulos na palavra, fluxos internos, mergulho da câmera, passos, escala)
    if (sb.versao >= 5) expandirPorDentro(c, { palavras, avisos });
    // V7: reações do personagem (choque, afundar, cair, lancado, soterrado, escorregar) viram clip + partículas + tremor + som
    if (sb.versao >= 7) avisos.push(...expandirReacoes(c));
    // V7: fluxo que corre num cano fica dentro do cano (gotas e dispersão no raio do cano; tubo opaco vira corte)
    if (sb.versao >= 7) avisos.push(...ajustarFluxosNoCano(c));
    // V7.2: câmera "janela" (do jardim, pela janela aberta, para dentro da casa) vira câmera "chaves"
    if (sb.versao >= 7) expandirCameraJanela(c, avisos);
    // padrões de entidades
    for (const p of c.personagens || []) for (const a of p.acoes || []) { a.de ??= c.inicio; a.ate ??= c.fim; }
    for (const e of [...(c.objetos || []), ...(c.personagens || [])]) {
      for (const m of e.movimentos || []) { m.de ??= c.inicio; m.ate ??= c.fim; }
    }
    if (narrador) aplicarNarrador(c, narrador, palavras);
    if (!c.camera) {
      const cam = cameraAuto(c, i, narrador);
      if (cam) c.camera = cam;
    }
    // V3: vida ambiente ligada por padrão (desligue com "vida": false no vídeo ou na cena)
    if ((sb.versao >= 3 && sb.vida !== false) || (sb.vida && sb.vida !== false) || (c.vida && c.vida !== false)) {
      if (c.vida !== false) c.vida = { ...VIDA_PADRAO, ...(typeof sb.vida === 'object' ? sb.vida : {}), ...(typeof c.vida === 'object' ? c.vida : {}) };
    }
    if (c.vida === false) delete c.vida;
    // V4: detalhamento automático (número 0..1.5; false desliga). A cena vence o vídeo.
    if (sb.versao >= 7) { // V7: todo cenário é detalhado (padrão 1, mínimo 0.8)
      const d = c.detalhe ?? sb.detalhe ?? DETALHE_V7;
      c.detalhe = Math.min(1.5, Math.max(DETALHE_MIN_V7, Number(d) || 0));
    } else if (sb.versao >= 4) { const d = c.detalhe ?? sb.detalhe ?? DETALHE_PADRAO; if (d === false || !(Number(d) > 0)) delete c.detalhe; else c.detalhe = Math.min(1.5, Number(d)); }
    if (c.capitulo && !c.transicao) c.transicao = 'flash';
    if (sb.ritmo === 'continuo' && !c.transicao && i > 0) c.transicao = 'continua';
    // "continua" só faz sentido dentro do mesmo cenário: entre mundos diferentes a câmera atravessaria tudo
    if (c.transicao === 'continua' && i > 0) {
      const ant = sb.cenas[i - 1];
      const fundo = (x) => x.ambiente?.fundo ?? sb.ambiente?.fundo ?? 'campo';
      if (c.mundo === false || ant.mundo === false || fundo(c) !== fundo(ant)) c.transicao = 'zoom';
    }
    for (const parte of ['objetos', 'personagens']) {
      for (const o of c[parte] || []) {
        if (!o.permanece || !o.id) continue;
        fixos = fixos.filter((f) => f.item.id !== o.id);
        fixos.push({ parte, item: congelar(o) });
      }
    }
    for (const o of c.objetos || []) delete o._mundo;
    for (const p of c.personagens || []) delete p._mundo;
  });

  // V7: palavra-chave da legenda pelo sentido, chamada "comente", setas de força e rótulos em pílula
  // sem voz ainda: as palavras saem do texto das frases (só para achar os termos da legenda)
  if (sb.versao >= 7) aplicarEstiloV7(sb, { palavras: palavras.length ? palavras : frases.flatMap((f) => String(f.texto || '').split(/\s+/).filter(Boolean).map((palavra) => ({ palavra }))) });

  // créditos do canal (marca d'água discreta + cartão final "seguir")
  const handle = sb.creditos?.handle || canal?.handle || (canal?.nome ? `@${String(canal.nome).replace(/\s+/g, '')}` : null);
  if (handle && sb.creditos !== false) {
    sb.creditos = { handle, marca: true, cartaoFinal: true, ...(typeof sb.creditos === 'object' ? sb.creditos : {}) };
  } else if (sb.creditos === false) sb.creditos = null;

  delete sb.mundo;
  return { sb, avisos };
}

// agrupa palavras em frases (o mesmo critério de tools/voz/gerar.mjs)
export function frasesDePalavras(palavras) {
  const frases = [];
  let atual = [];
  for (const w of palavras) {
    atual.push(w);
    if (/[.!?…]+["”')\]]*$/.test(w.palavra)) { frases.push(atual); atual = []; }
  }
  if (atual.length) frases.push(atual);
  return frases.map((ws, i) => ({ n: i + 1, texto: ws.map((w) => w.palavra).join(' '), inicio: ws[0].inicio, fim: ws[ws.length - 1].fim }));
}
