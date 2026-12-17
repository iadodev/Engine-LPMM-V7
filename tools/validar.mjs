// Valida o storyboard de um projeto ANTES de renderizar: nomes, tempos, câmera, ritmo, gancho e animação.
//   node tools/validar.mjs projects/<nome>              (erros bloqueiam; avisos são sugestões de qualidade)
//   opções: --corrigir (conserta sozinho o que é mecânico e regrava o storyboard) | --tudo (todos os avisos)
//           --json (saída para máquina) | --sem-audio (não exige o áudio ainda)
// Valida o storyboard JÁ EXPANDIDO (receitas, mundo, tempos pelas frases, câmera automática).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SCENERY, makeScenery, sceneryBox, PRESETS, CLIPS, EXPRESSIONS, GROUPS, JOINTS, SKIES, HELD_ITEMS, HAT_TYPES } from '../assets/index.js';
import { MATERIAIS } from '../engine/fluxos.js';
import { prepararStoryboard, tempoAbs } from '../engine/padroes.js';
import { definirVersaoCenario } from '../assets/scenery/kit.js';
import { revisarRitmo74 } from '../engine/inspetor.js';
import { corpos74 } from '../engine/orcamento74.js';
import { MAX_CORPOS } from '../engine/fisica.js';
import { expandirV5 } from '../engine/geradores.js';
import { formatarCompacto } from './formato.mjs';
import { normalizarPerfil, PERFIS_NOMES } from '../engine/desempenho.js';
import { errosCorte, errosBuraco } from '../engine/terreno.js';
import { RECEITAS } from '../engine/receitas.js';
import { conferirObjetoNovo, registrarObjetoNovo } from '../assets/scenery/objetos_novos.js';
import { FORMAS_V7, TIPOS_DEFORMAR } from '../engine/deformar.js';
import { MARCAS_DA_ENGINE } from '../engine/imagens.js';
import { FUNDOS_NOMES, FUNDOS_V4_NOMES, FUNDOS_V5_NOMES, FUNDOS_V7_NOMES, CHAO, HORARIOS, CLIMAS } from '../engine/fundos.js';
const FUNDOS_VIVOS = new Set(['cidade', 'cidade_real', 'favela', 'fazenda', 'campo', 'floresta', 'selva', 'parque', 'praia', 'litoral', 'obra', 'sala_de_aula', 'laboratorio', 'escritorio', 'recepcao', 'hospital', 'supermercado', 'restaurante', 'fabrica', 'apartamento', 'shopping']);
import { ICONES_NOMES } from '../engine/sobreposicao.js';
import { avisoDeContinuidade } from '../engine/continuidade.js';
import { EFEITOS_NOMES, TRANSICOES } from '../engine/efeitos.js';
import { EFEITOS as SONS } from './som/efeitos.mjs';
import { ESTILOS as ESTILOS_MUSICA } from './som/musica.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const projeto = args.find((a) => !a.startsWith('--'));
if (!projeto) { console.error('Uso: node tools/validar.mjs projects/<nome> [--corrigir] [--tudo] [--json] [--sem-audio]'); process.exit(1); }
const pasta = path.join(raiz, projeto);
const erros = [];
const avisos = [];
const correcoes = [];
const E = (m) => erros.push(m);
const A = (m) => avisos.push(m);
const lerJSON = (a, padrao = null) => { try { return JSON.parse(fs.readFileSync(a, 'utf8')); } catch { return padrao; } };

const sbArq = path.join(pasta, 'storyboard.json');
if (!fs.existsSync(sbArq)) { console.error(`Não achei ${projeto}/storyboard.json`); process.exit(1); }
let bruto;
try { bruto = JSON.parse(fs.readFileSync(sbArq, 'utf8')); } catch (e) { console.error(`storyboard.json não é um JSON válido: ${e.message}`); process.exit(1); }
// V7: objetos criados para o vídeo entram antes do --corrigir (senão o nome novo viraria um asset parecido)
if (bruto.versao >= 7 && Array.isArray(bruto.objetosNovos)) for (const d of bruto.objetosNovos) { try { registrarObjetoNovo(d, 'video'); } catch { /* erro mostrado abaixo */ } }

// ---------- nomes parecidos ("você quis dizer...?") ----------
function dist(a, b) {
  a = String(a).toLowerCase(); b = String(b).toLowerCase();
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const parecido = (nome, opcoes) => {
  let melhor = null; let dm = Infinity;
  for (const o of opcoes) { const x = dist(nome, o) - (String(o).includes(String(nome)) || String(nome).includes(String(o)) ? 1.5 : 0); if (x < dm) { dm = x; melhor = o; } }
  return dm <= Math.max(2, String(nome).length * 0.4) ? melhor : null;
};
const sugestao = (nome, opcoes) => { const p = parecido(nome, opcoes); return p ? ` Você quis dizer "${p}"?` : ''; };

// ---------- --corrigir: consertos mecânicos no storyboard ORIGINAL ----------
const palavrasArq = path.join(pasta, bruto.palavras || 'palavras.json');
const palavras = lerJSON(palavrasArq, []);
const frases = lerJSON(path.join(pasta, 'frases.json'), []);
const canal = bruto.creditos === false ? null : lerJSON(path.join(raiz, 'config', 'canal.json'));
let duracaoAudio = null;
const audioArq = bruto.versao>=7 && bruto.audio===false ? null : bruto.audio ? path.join(pasta, bruto.audio) : (fs.existsSync(path.join(pasta, 'narracao.wav')) ? path.join(pasta, 'narracao.wav') : null);
if (audioArq && fs.existsSync(audioArq)) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', audioArq], { encoding: 'utf8' });
  const d = parseFloat(r.stdout);
  if (Number.isFinite(d)) duracaoAudio = d;
}

// V5: nomes de grupos e ids gerados também valem como alvo (o storyboard curto não lista cada membro)
const lerArquivo = (n) => fs.readFileSync(path.join(pasta, n), 'utf8');
const idsV5 = new Set();
if (bruto.versao >= 5) { try { const t = JSON.parse(JSON.stringify(bruto)); for (const [n, l] of expandirV5(t, { lerArquivo }).grupos) { idsV5.add(n); l.forEach((i) => idsV5.add(i)); } } catch { /* o erro aparece na expansão */ } }

if (args.includes('--corrigir')) {
  const C = (m) => correcoes.push(m);
  const troca = (obj, campo, opcoes, rot) => {
    if (obj?.[campo] === undefined || opcoes.includes(obj[campo])) return;
    const p = parecido(obj[campo], opcoes);
    if (p) { C(`${rot}: "${obj[campo]}" → "${p}"`); obj[campo] = p; }
  };
  const todosItens = (sb) => [...(sb.mundo?.objetos || []).map((o) => ['objeto', o]), ...(sb.mundo?.personagens || []).map((p) => ['personagem', p]),
    ...sb.cenas.flatMap((c) => [...(c.objetos || []).map((o) => ['objeto', o]), ...(c.personagens || []).map((p) => ['personagem', p])])];
  for (const [tipo, x] of todosItens(bruto)) {
    if (tipo === 'objeto') troca(x, 'asset', Object.keys(SCENERY), 'asset');
    else { if (x.preset !== 'pessoa') troca(x, 'preset', Object.keys(PRESETS), 'personagem'); for (const a of x.acoes || []) troca(a, 'clip', Object.keys(CLIPS), 'animação'); }
  }
  for (const c of bruto.cenas || []) {
    for (const f of c.fluxos || []) troca(f, 'material', Object.keys(MATERIAIS), 'material');
    for (const e of c.elementos || []) if (e.tipo === 'icone') troca(e, 'icone', ICONES_NOMES, 'ícone');
    for (const t of c.textos || []) troca(t, 'estilo', ['titulo', 'destaque', 'pergunta', 'rodape', 'tempo', 'erro', 'acerto', 'dado'], 'estilo de texto');
    for (const f of c.efeitos || []) troca(f, 'tipo', EFEITOS_NOMES, 'efeito');
    if (c.transicao) troca(c, 'transicao', TRANSICOES, 'transição');
    for (const r of [].concat(c.receitas || [], c.receita || [])) if (typeof r === 'object') troca(r, 'receita', Object.keys(RECEITAS), 'receita');
    if (c.ambiente) troca(c.ambiente, 'fundo', FUNDOS_NOMES, 'fundo');
    const ids = new Set([...(c.objetos || []), ...(c.personagens || []), ...(c.mundo === false ? [] : [...(bruto.mundo?.objetos || []), ...(bruto.mundo?.personagens || [])])].map((x) => x.id));
    if (c.camera?.alvo && typeof c.camera.alvo === 'string' && !ids.has(c.camera.alvo) && !idsV5.has(c.camera.alvo) && !/[[.]/.test(c.camera.alvo)) {
      const p = parecido(c.camera.alvo, [...ids]);
      if (p) { C(`câmera: alvo "${c.camera.alvo}" → "${p}"`); c.camera.alvo = p; } else { C(`câmera com alvo inexistente "${c.camera.alvo}" removida (a automática assume)`); delete c.camera; }
    }
  }
  if (bruto.ambiente) troca(bruto.ambiente, 'fundo', FUNDOS_NOMES, 'fundo');
  // tempos: buracos/sobreposições pequenas entre cenas com tempo explícito
  const cs = bruto.cenas || [];
  for (let i = 1; i < cs.length; i++) {
    const a = cs[i - 1]; const b = cs[i];
    if (typeof a.fim === 'number' && typeof b.inicio === 'number' && Math.abs(a.fim - b.inicio) > 0.01 && Math.abs(a.fim - b.inicio) < 1.5) { C(`cena ${i + 1}: início ${b.inicio}s → ${a.fim}s (encaixa na anterior)`); b.inicio = a.fim; }
  }
  if (typeof bruto.duracao === 'number' && duracaoAudio && bruto.duracao < duracaoAudio - 0.05) { const nd = +(duracaoAudio + 0.5).toFixed(2); C(`duração ${bruto.duracao}s → ${nd}s (o áudio tem ${duracaoAudio.toFixed(2)}s)`); bruto.duracao = nd; const u = cs[cs.length - 1]; if (u && typeof u.fim === 'number') u.fim = nd; }
  if (correcoes.length) fs.writeFileSync(sbArq, bruto.versao >= 5 ? formatarCompacto(bruto) : JSON.stringify(bruto, null, 1));
}

// ---------- expande e valida ----------
let sb;
let avisosExp = [];
try { ({ sb, avisos: avisosExp } = prepararStoryboard(bruto, { frases, palavras, canal, lerArquivo })); } catch (e) { console.error(`Não consegui montar o storyboard: ${e.message}`); process.exit(1); }
avisosExp.forEach((a) => E(a));

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const vec = (v, n) => Array.isArray(v) && n.includes(v.length) && v.every(num);
const TOL = 0.06;

if (![1, 2, 3, 4, 5, 6, 7].includes(sb.versao)) E('"versao" deve ser de 1 a 7 (ou ser omitida).');
if (bruto.desempenho?.perfil && !normalizarPerfil(bruto.desempenho.perfil)) E(`desempenho.perfil "${bruto.desempenho.perfil}" não existe (${PERFIS_NOMES.join(', ')}, auto).`);
// V7: todo cenário é detalhado (o mínimo é 0.8; menos que isso, ou false, sobe para 0.8)
if (sb.versao >= 7) [bruto, ...(bruto.cenas || [])].forEach((c, i) => {
  if (c.detalhe !== undefined && !(Number(c.detalhe) >= 0.8)) A(`${i ? `cena ${i}` : 'vídeo'}: na V7 o cenário é sempre detalhado ("detalhe": ${JSON.stringify(c.detalhe)} vira 0.8).`);
});
// V7: objetos criados para o vídeo (peças) — vão para a biblioteca quando o vídeo é feito
if (bruto.objetosNovos !== undefined) {
  if (!(sb.versao >= 7)) A('"objetosNovos" é da V7: use "versao": 7 no storyboard (ignorado).');
  else if (!Array.isArray(bruto.objetosNovos)) E('"objetosNovos" deve ser uma lista de objetos ({"id", "nome", "pecas": [...]}). Veja npm run ajuda -- objeto');
  else for (const d of bruto.objetosNovos) {
    for (const p of conferirObjetoNovo(d)) E(`objetosNovos: ${p}`);
    if (d?.id && SCENERY[d.id] && !SCENERY[d.id].objetoNovo) A(`objetosNovos: a engine já tem "${d.id}"; ficou o asset da engine (use outro id para criar um diferente).`);
  }
}
const f = sb.formato;
if (!num(f.largura) || !num(f.altura) || !num(f.fps)) E('"formato" precisa de largura, altura e fps.');
else if (f.largura > f.altura) A('O formato está na horizontal; Shorts/Reels/TikTok são verticais (1080×1920).');
if (!num(sb.duracao) || sb.duracao <= 0) E('"duracao" deve ser um número de segundos > 0.');
else if (sb.duracao > 180) A(`Duração de ${sb.duracao}s: Shorts vão até 3 min, e vídeos longos perdem retenção.`);

if (sb.audio && !(audioArq && fs.existsSync(audioArq))) (args.includes('--sem-audio') ? A : E)(`Áudio "${sb.audio}" não existe. Gere com: node tools/voz.mjs gerar ${projeto}`);
if (duracaoAudio && num(sb.duracao)) {
  if (sb.duracao < duracaoAudio - 0.05) E(`A duração (${sb.duracao}s) é menor que o áudio (${duracaoAudio.toFixed(2)}s): a narração seria cortada. (--corrigir resolve)`);
  else if (sb.duracao > duracaoAudio + 2.5) A(`O vídeo dura ${sb.duracao}s mas o áudio só ${duracaoAudio.toFixed(2)}s: sobram ${(sb.duracao - duracaoAudio).toFixed(1)}s no final.`);
}
if (sb.palavras && !palavras.length) (args.includes('--sem-audio') ? A : E)(`"${sb.palavras}" não existe ou está vazio.`);
if (!palavras.length && !audioArq) A('Sem narração: o vídeo terá só música, efeitos e textos.');
if (palavras.length && num(sb.duracao) && palavras[palavras.length - 1].fim > sb.duracao + TOL) E('A última palavra termina depois do fim do vídeo.');
if (palavras.length && palavras[0].inicio > 1.2) A(`A narração só começa em ${palavras[0].inicio}s: o gancho precisa abrir nos primeiros 1–2 s.`);
if (sb.musica && typeof sb.musica === 'object' && sb.musica.estilo && !ESTILOS_MUSICA[sb.musica.estilo]) E(`musica.estilo "${sb.musica.estilo}" não existe (${Object.keys(ESTILOS_MUSICA).join(', ')}).${sugestao(sb.musica.estilo, Object.keys(ESTILOS_MUSICA))}`);
if (typeof sb.musica === 'string' && !ESTILOS_MUSICA[sb.musica]) E(`musica "${sb.musica}" não existe (${Object.keys(ESTILOS_MUSICA).join(', ')}).`);

const cenas = sb.cenas;
if (!cenas.length) E('Não há "cenas".');
const cache = {};
definirVersaoCenario(sb.versao);
const tem = (asset, k) => { const c = `${k}:${asset}`; if (!(c in cache)) { try { cache[c] = !!makeScenery(asset).userData[k]; } catch { cache[c] = false; } } return cache[c]; };
const scores = [];
const checaAmbiente = (amb, rot) => {
  if (!amb) return;
  if (amb.fundo && FUNDOS_V4_NOMES.includes(amb.fundo) && sb.versao < 4) E(`${rot}: o cenário "${amb.fundo}" é da V4: use "versao": 4 no storyboard.`);
  if (amb.fundo && FUNDOS_V5_NOMES.includes(amb.fundo) && !(sb.versao >= 5)) E(`${rot}: o cenário "${amb.fundo}" é da V5: use "versao": 5 no storyboard.`);
  if (amb.fundo && FUNDOS_V7_NOMES.includes(amb.fundo) && !(sb.versao >= 7)) E(`${rot}: o cenário "${amb.fundo}" é da V7: use "versao": 7 no storyboard.`);
  if (amb.fundo === 'cidade_real' && !(sb.versao >= 7)) E(`${rot}: o cenário "cidade_real" é da V7.2: use "versao": 7 no storyboard.`);
  if (amb.fundo === 'favela' && !(sb.versao >= 7)) E(`${rot}: o cenário "favela" é da V7.2: use "versao": 7 no storyboard.`);
  if (amb.fundo !== undefined && !FUNDOS_NOMES.includes(amb.fundo) && amb.fundo !== 'colinas') E(`${rot}: fundo "${amb.fundo}" não existe (${FUNDOS_NOMES.join(', ')}).${sugestao(amb.fundo, FUNDOS_NOMES)}`);
  if (amb.chao !== undefined && !CHAO[amb.chao]) E(`${rot}: chão "${amb.chao}" não existe (${Object.keys(CHAO).join(', ')}).`);
  if (amb.horario !== undefined && !Array.isArray(amb.horario) && !HORARIOS.includes(amb.horario)) E(`${rot}: horário "${amb.horario}" não existe (${HORARIOS.join(', ')}).`);
  if (amb.horizonte !== undefined && typeof amb.horizonte !== 'boolean') E(`${rot}: "horizonte" deve ser true ou false.`);
  for (const e of errosCorte(amb.corte)) E(`${rot}: ${e}.`);
  for (const e of errosBuraco(amb.buraco)) E(`${rot}: ${e}.`);
  if (amb.corte && amb.buraco) A(`${rot}: "corte" e "buraco" juntos: vale só o buraco.`);
  if (amb.povoado !== undefined && typeof amb.povoado !== 'boolean' && !(Number.isFinite(amb.povoado) && amb.povoado >= 0 && amb.povoado <= 1)) E(`${rot}: "povoado" deve ser true, false ou um número de 0 a 1.`);
  if (amb.raios !== undefined && typeof amb.raios !== 'boolean') E(`${rot}: "raios" deve ser true ou false.`);
  for (const c of ['corte', 'buraco', 'povoado', 'raios']) if (amb[c] !== undefined && !(sb.versao >= 6)) A(`${rot}: "${c}" só funciona com "versao": 6 no storyboard (ignorado).`);
  if (amb.clima !== undefined && !CLIMAS.includes(amb.clima)) E(`${rot}: clima "${amb.clima}" não existe (${CLIMAS.join(', ')}).`);
};
checaAmbiente(sb.ambiente, 'ambiente do vídeo');
const LOCOMOCAO = new Set(['walk', 'run', 'push', 'carry', 'swim', 'climb', 'dance', 'jump', 'pull', 'andar_celular']);
const CAMS = ['enquadrar', 'fixa', 'travelling', 'chaves', 'segue', 'drone', 'revela'];
const PLANOS = ['geral', 'medio', 'close', 'topo', 'detalhe'];
const ESTILOS_T = ['titulo', 'destaque', 'pergunta', 'rodape', 'tempo', 'erro', 'acerto', 'dado'];
const ELEMENTOS = ['seta', 'icone', 'etiqueta', 'contador', 'grafico', 'balao', 'lista', 'cota', 'seta_curva', 'vinheta', 'divisoria'];
const DIRS = ['direita', 'esquerda', 'cima', 'baixo', 'horizontal', 'vertical'];
const ESCRITAS = ['pintura', 'grafite', 'giz', 'placa', 'neon', 'letreiro', 'chao', 'tela'];
const ENTRADAS = ['pop', 'cai_do_ceu', 'sobe_do_chao', 'gira', 'icado'];
const ANIM = ['pos', 'giro', 'gira', 'eixo', 'escala', 'pulsa', 'oscila', 'suave', 'balanca'];
const FISICA = ['de', 'vel', 'giro', 'quique', 'atrito', 'massa', 'forma', 'empurrao', 'continua'];
const maskOk = new Set([...Object.keys(GROUPS), ...JOINTS]);
let nTitulos = 0;
let nElementos = 0;
let nEfeitos = 0;
const marcasErro = [];
const marcasAcerto = [];

cenas.forEach((c, i) => {
  const P = `Cena ${i + 1} (${c.inicio}–${c.fim}s)`;
  if (!num(c.inicio) || !num(c.fim) || c.fim <= c.inicio) { E(`${P}: "inicio" e "fim" inválidos.`); return; }
  if (i === 0 && Math.abs(c.inicio) > TOL) E(`${P}: a primeira cena deve começar em 0.`);
  if (i > 0 && Math.abs(c.inicio - cenas[i - 1].fim) > TOL) E(`${P}: não encaixa com a cena anterior (termina em ${cenas[i - 1].fim}s). (--corrigir resolve)`);
  if (i === cenas.length - 1 && num(sb.duracao) && Math.abs(c.fim - sb.duracao) > TOL) E(`${P}: a última cena deve terminar em ${sb.duracao}s.`);
  const dur = c.fim - c.inicio;
  const maxCorpos=sb.versao>=7?corpos74(dur):MAX_CORPOS;
  if (dur > 7.5) A(`${P}: ${dur.toFixed(1)}s é longa; troque o ângulo/cena a cada 3–6 s.`);
  if (dur < 1.0) A(`${P}: ${dur.toFixed(1)}s é muito curta para ser percebida.`);
  const dentro = (de, ate, rot) => {
    if (!num(de) || !num(ate) || ate <= de) { E(`${P}: ${rot} com "de"/"ate" inválidos.`); return false; }
    if (de < c.inicio - TOL || ate > c.fim + TOL) A(`${P}: ${rot} (${de}–${ate}s) sai do intervalo da cena.`);
    return true;
  };
  const ids = new Set();
  const addId = (id, rot) => { if (!id) E(`${P}: ${rot} sem "id".`); else if (ids.has(id)) E(`${P}: id repetido "${id}".`); else ids.add(id); };
  const objs = c.objetos || [];
  const chars = c.personagens || [];
  // objetos iguais (≥ 3 do mesmo asset e cor) viram um desenho só (instanciados): só os diferentes pesam
  const porTipo = {};
  for (const o of objs) porTipo[`${o.asset}|${o.cor || ''}`] = (porTipo[`${o.asset}|${o.cor || ''}`] || 0) + 1;
  const diferentes = objs.length - Object.values(porTipo).filter((n) => n >= 3).reduce((s, n) => s + n - 1, 0);
  if (diferentes > 40) A(`${P}: ${diferentes} objetos diferentes; muitos objetos diferentes deixam o render lento (repetidos saem quase de graça).`);
  const checaMov = (x) => {
    for (const m of x.movimentos || []) {
      if (!(vec(m.para, [2, 3]) || (Array.isArray(m.caminho) && m.caminho.length))) E(`${P}: movimento de "${x.id}" precisa de "para": [x,z] ou "caminho": [[x,z], ...].`);
      dentro(m.de, m.ate, `movimento de "${x.id}"`);
    }
  };
  for (const o of objs) {
    addId(o.id, 'objeto');
    const def = SCENERY[o.asset];
    if (!def) { E(`${P}: asset "${o.asset}" não existe.${sugestao(o.asset, Object.keys(SCENERY))} (npm run catalogo -- buscar <palavra>)${sb.versao >= 7 ? ` Se a biblioteca não tem, crie o objeto em "objetosNovos" (npm run ajuda -- objeto).` : ''}`); continue; }
    if (o.variante && !def.variants?.[o.variante]) E(`${P}: "${o.asset}" não tem a variante "${o.variante}" (opções: ${Object.keys(def.variants || {}).join(', ') || 'nenhuma'}).`);
    for (const k of Object.keys(o.params || {})) if (!(k in (def.params || {}))) E(`${P}: parâmetro "${k}" não existe em "${o.asset}" (opções: ${Object.keys(def.params || {}).join(', ') || 'nenhum'}).`);
    if (o.pos && !vec(o.pos, [2, 3])) E(`${P}: "pos" de "${o.id}" deve ser [x, z] ou [x, y, z].`);
    if (o.etapa && (!Array.isArray(o.etapa) || o.etapa.some((k) => !vec(k, [2])))) E(`${P}: "etapa" de "${o.id}" deve ser [[tempo, 0..1], ...] (sem etapas próprias, vira montagem peça por peça).`);
    for (const k of ['montagem', 'explodir', 'crescer', 'murchar']) if (o[k] && (!Array.isArray(o[k]) || o[k].some((x) => !vec(x, [2])))) E(`${P}: "${k}" de "${o.id}" deve ser [[tempo, 0..1], ...].`);
    if (o.entrada && !ENTRADAS.includes(o.entrada)) E(`${P}: entrada "${o.entrada}" não existe (${ENTRADAS.join(', ')}).`);
    if (o.opacidade !== undefined && !(num(o.opacidade) && o.opacidade >= 0 && o.opacidade <= 1) && !(Array.isArray(o.opacidade) && o.opacidade.every((k) => Array.isArray(k) && num(k[1]) && k[1] >= 0 && k[1] <= 1))) E(`${P}: "opacidade" de "${o.id}" deve ser 0 a 1.`);
    if (o.anim) for (const k of Object.keys(o.anim)) if (!ANIM.includes(k)) E(`${P}: anim de "${o.id}" tem campo desconhecido "${k}" (${ANIM.join(', ')}).`);
    if (![undefined, true, false, 'fixo'].includes(o.fisica)) {
      const fz = o.fisica; const R = `${P}: "fisica" de "${o.id}"`;
      if (!fz || typeof fz !== 'object' || Array.isArray(fz)) E(`${R} deve ser true, "fixo" ou { de, vel, giro, quique, atrito, massa, forma, empurrao } (npm run ajuda -- fisica).`);
      else {
        for (const k of Object.keys(fz)) if (!FISICA.includes(k)) E(`${R} tem campo desconhecido "${k}" (${FISICA.join(', ')}).${sugestao(k, FISICA)}`);
        if (fz.de !== undefined && !num(fz.de)) E(`${R}: "de" deve ser um tempo ("+0.5" ou segundos).`);
        else if (num(fz.de) && (fz.de < c.inicio - TOL || fz.de >= c.fim)) A(`${R}: "de" (${fz.de}s) fora da cena: a física começa no início dela.`);
        for (const k of ['vel', 'giro']) if (fz[k] !== undefined && !vec(fz[k], [3])) E(`${R}: "${k}" deve ser [x, y, z] (${k === 'vel' ? 'm/s' : 'graus/s'}).`);
        for (const [k, a, b] of [['quique', 0, 1], ['atrito', 0, 2]]) if (fz[k] !== undefined && !(num(fz[k]) && fz[k] >= a && fz[k] <= b)) E(`${R}: "${k}" deve ir de ${a} a ${b}.`);
        if (fz.massa !== undefined && !(num(fz.massa) && fz.massa > 0)) E(`${R}: "massa" deve ser maior que 0.`);
        if (fz.forma !== undefined && !['auto', 'esfera', 'caixa'].includes(fz.forma)) E(`${R}: "forma" deve ser auto, esfera ou caixa.`);
        if (fz.empurrao !== undefined && !(Array.isArray(fz.empurrao) && fz.empurrao.every((x) => Array.isArray(x) && x.length === 2 && num(tempoAbs(x[0], c.inicio, c.fim)) && vec(x[1], [3])))) E(`${R}: "empurrao" deve ser [["+2", [vx, vy, vz]], ...] (tempo e quanto muda a velocidade, em m/s).`);
      }
    }
    if (o.fisica?.continua !== undefined && typeof o.fisica.continua !== 'boolean') E(`${P}: "fisica.continua" de "${o.id}" deve ser true ou false.`);
    if (o.quebrar !== undefined && o.quebrar !== true && o.quebrar !== false) {
      const q = o.quebrar; const R = `${P}: "quebrar" de "${o.id}"`;
      if (!q || typeof q !== 'object' || Array.isArray(q)) E(`${R} deve ser true ou {"em": "+1", "pedacos": 12, "forca": 1}.`);
      else {
        if (q.em !== undefined && !num(tempoAbs(q.em, c.inicio, c.fim))) E(`${R}: "em" deve ser um tempo ("+1" ou segundos).`);
        if (q.pedacos !== undefined && !(Number.isInteger(q.pedacos) && q.pedacos >= 2 && q.pedacos <= maxCorpos)) E(`${R}: "pedacos" deve ser um inteiro de 2 a ${maxCorpos}.`);
        if (q.forca !== undefined && !(num(q.forca) && q.forca >= 0)) E(`${R}: "forca" deve ser 0 ou mais (m/s).`);
        if (q.semente !== undefined && !num(q.semente)) E(`${R}: "semente" deve ser um número.`);
      }
    }
    if (o.quebrar && !(sb.versao >= 6)) A(`${P}: "quebrar" de "${o.id}" é da V6: use "versao": 6 no storyboard.`);
    // V7: torcer / esticar / quebrar a própria malha e rachaduras em PNG
    if ((o.deformar || o.rachadura || o.marca) && !(sb.versao >= 7)) A(`${P}: "deformar"/"rachadura"/"marca" de "${o.id}" são da V7: use "versao": 7 no storyboard (ignorado).`);
    if (o.deformar && sb.versao >= 7) for (const d of [].concat(o.deformar)) {
      const R = `${P}: deformar de "${o.id}"`;
      if (!TIPOS_DEFORMAR.includes(d?.tipo)) { E(`${R}: "tipo" deve ser ${TIPOS_DEFORMAR.join(', ')}.`); continue; }
      if (d.eixo !== undefined && !['x', 'y', 'z'].includes(d.eixo)) E(`${R}: "eixo" deve ser "x", "y" ou "z".`);
      if (d.tipo === 'quebrar') {
        if (d.em === undefined) E(`${R}: quebrar precisa de "em" (quando parte).`);
        if (d.pedacos !== undefined && !(Number.isInteger(d.pedacos) && d.pedacos >= 2 && d.pedacos <= 12)) E(`${R}: "pedacos" deve ser um inteiro de 2 a 12.`);
        if (d.forca !== undefined && !(num(d.forca) && d.forca >= 0)) E(`${R}: "forca" deve ser 0 ou mais.`);
      } else if (d.tipo === 'partir_ao_meio' || d.tipo === 'lascar') { // V7.1
        if (d.em === undefined) E(`${R}: ${d.tipo} precisa de "em" (quando acontece).`);
        else if (!num(tempoAbs(d.em, c.inicio, c.fim))) E(`${R}: "em" deve ser um tempo ("+1" ou segundos).`);
        if (d.tipo === 'partir_ao_meio' && d.eixo !== undefined && !['x', 'z'].includes(d.eixo)) E(`${R}: "eixo" de partir_ao_meio deve ser "x" (esquerda/direita) ou "z" (frente/trás).`);
        if (d.tipo === 'partir_ao_meio' && d.graus !== undefined && !(num(d.graus) && d.graus >= 5 && d.graus <= 100)) E(`${R}: "graus" deve ser de 5 a 100 (quanto cada metade tomba).`);
        if (d.tipo === 'partir_ao_meio' && d.posicao !== undefined && !(num(d.posicao) && Math.abs(d.posicao) <= 0.4)) E(`${R}: "posicao" deve ser de -0.4 a 0.4 (onde corta, a partir do meio).`);
        if (d.tipo === 'lascar' && d.tamanho !== undefined && !(num(d.tamanho) && d.tamanho >= 0.1 && d.tamanho <= 0.6)) E(`${R}: "tamanho" deve ser de 0.1 a 0.6 (fração do objeto).`);
        if (d.tipo === 'lascar' && d.lado !== undefined && !['frente', 'tras', 'direita', 'esquerda', 'cima'].includes(d.lado)) E(`${R}: "lado" deve ser frente, tras, direita, esquerda ou cima.`);
        if (d.tipo === 'lascar' && d.canto !== undefined && !['cima', 'baixo'].includes(d.canto)) E(`${R}: "canto" deve ser "cima" ou "baixo".`);
        if (d.tipo === 'lascar' && d.lateral !== undefined && !['direita', 'esquerda', 'meio'].includes(d.lateral)) E(`${R}: "lateral" deve ser direita, esquerda ou meio.`);
        if (d.forca !== undefined && !(num(d.forca) && d.forca >= 0)) E(`${R}: "forca" deve ser 0 ou mais.`);
      } else if (d.tipo === 'achatar' && d.em !== undefined && d.de === undefined) { // V7.1: pancada de uma vez
        if (!num(tempoAbs(d.em, c.inicio, c.fim))) E(`${R}: "em" deve ser um tempo ("+1" ou segundos).`);
        if (d.altura !== undefined && !(num(d.altura) && d.altura >= 0.03 && d.altura <= 0.9)) E(`${R}: "altura" deve ser de 0.03 a 0.9 (quanto da altura sobra).`);
      } else {
        if (d.de !== undefined || d.ate !== undefined) dentro(d.de ?? c.inicio, d.ate ?? c.fim, `deformar de "${o.id}"`);
        if (d.tipo === 'achatar' && d.altura !== undefined && !(num(d.altura) && d.altura >= 0.03 && d.altura <= 0.9)) E(`${R}: "altura" deve ser de 0.03 a 0.9 (quanto da altura sobra).`);
        if (d.tipo === 'murchar' && d.quanto !== undefined && !(num(d.quanto) && d.quanto > 0 && d.quanto <= 0.9)) E(`${R}: "quanto" deve ser de 0 a 0.9.`);
        if (d.tipo === 'torcer' && d.graus !== undefined && !num(d.graus)) E(`${R}: "graus" deve ser um número.`);
        if (d.tipo === 'esticar' && d.fator !== undefined && !(num(d.fator) && d.fator > 0)) E(`${R}: "fator" deve ser maior que 0 (2 = dobro, 0.5 = metade).`);
        if (d.tipo === 'esticar' && d.ancora !== undefined && !['base', 'centro', 'topo'].includes(d.ancora)) E(`${R}: "ancora" deve ser "base", "centro" ou "topo".`);
        if (d.tipo === 'inflar' && d.fator !== undefined && !(num(d.fator) && d.fator > 0)) E(`${R}: "fator" deve ser maior que 0 (1.5 = incha metade).`);
        if (d.tipo === 'derreter' && d.quanto !== undefined && !(num(d.quanto) && d.quanto > 0 && d.quanto <= 0.95)) E(`${R}: "quanto" deve ser de 0 a 0.95 (0.7 = sobra 30% da altura).`);
        if (d.tipo === 'amassar' && d.forca !== undefined && !(num(d.forca) && d.forca > 0 && d.forca <= 0.9)) E(`${R}: "forca" deve ser de 0 a 0.9.`);
        if (d.tipo === 'entortar' && d.graus !== undefined && !num(d.graus)) E(`${R}: "graus" deve ser um número (negativo dobra para o outro lado).`);
        if (d.tipo === 'entortar' && d.lado !== undefined && !['x', 'y', 'z'].includes(d.lado)) E(`${R}: "lado" deve ser "x", "y" ou "z" (para onde o topo cai).`);
      }
    }
    if (o.rachadura && sb.versao >= 7) for (const r of [].concat(o.rachadura)) {
      const R = `${P}: rachadura de "${o.id}"`;
      if (r.lado !== undefined && !['frente', 'tras', 'direita', 'esquerda', 'cima', 'baixo'].includes(r.lado)) E(`${R}: "lado" deve ser frente, tras, direita, esquerda, cima ou baixo.`);
      if (r.ponto !== undefined && !vec(r.ponto, [2])) E(`${R}: "ponto" deve ser [u, v] (metros a partir do centro da face).`);
      if (r.tamanho !== undefined && !(num(r.tamanho) && r.tamanho > 0)) E(`${R}: "tamanho" deve ser maior que 0 (metros).`);
      const img = r.imagem ?? 'rachadura';
      if (typeof img === 'string' && /\.png$/i.test(img)) { if (!fs.existsSync(path.join(pasta, img))) E(`${R}: imagem "${img}" não existe na pasta do projeto.`); }
      else if (!(Array.isArray(img) || ['rachadura', 'rachadura_teia'].includes(img) || /^rachadura(_teia)?_[1-4]$/.test(img))) E(`${R}: "imagem" deve ser "rachadura", "rachadura_teia" ou um PNG do projeto ("minha.png").`);
      if (r.de !== undefined || r.ate !== undefined) dentro(r.de ?? c.inicio, r.ate ?? c.fim, `rachadura de "${o.id}"`);
    }
    // V7.1: marcas coloridas em PNG coladas na face (queimado, ferrugem, mofo, mancha_agua, sujeira)
    if (o.marca && sb.versao >= 7) for (const r of [].concat(o.marca)) {
      const R = `${P}: marca de "${o.id}"`;
      if (!r || typeof r !== 'object') { E(`${R}: deve ser um objeto {"imagem": "queimado", "lado": "frente", ...}.`); continue; }
      if (r.lado !== undefined && !['frente', 'tras', 'direita', 'esquerda', 'cima', 'baixo'].includes(r.lado)) E(`${R}: "lado" deve ser frente, tras, direita, esquerda, cima ou baixo.`);
      if (r.ponto !== undefined && !vec(r.ponto, [2])) E(`${R}: "ponto" deve ser [u, v] (metros a partir do centro da face).`);
      if (r.tamanho !== undefined && !(num(r.tamanho) && r.tamanho > 0)) E(`${R}: "tamanho" deve ser maior que 0 (metros).`);
      if (r.opacidade !== undefined && !(num(r.opacidade) && r.opacidade >= 0 && r.opacidade <= 1)) E(`${R}: "opacidade" deve ser de 0 a 1.`);
      if (r.estagio !== undefined && !(Number.isInteger(r.estagio) && r.estagio >= 1 && r.estagio <= 4)) E(`${R}: "estagio" deve ser 1, 2, 3 ou 4.`);
      const img = r.imagem ?? 'sujeira';
      if (typeof img === 'string' && /\.png$/i.test(img)) { if (!fs.existsSync(path.join(pasta, img))) E(`${R}: imagem "${img}" não existe na pasta do projeto.`); }
      else if (!(MARCAS_DA_ENGINE.includes(img) || MARCAS_DA_ENGINE.some((m) => img === `${m}_1` || img === `${m}_2` || img === `${m}_3` || img === `${m}_4`))) E(`${R}: "imagem" deve ser ${MARCAS_DA_ENGINE.join(', ')} ou um PNG do projeto ("minha.png").`);
      if (r.de !== undefined || r.ate !== undefined) dentro(r.de ?? c.inicio, r.ate ?? c.fim, `marca de "${o.id}"`);
    }
    checaMov(o);
  }
  const nFisica = objs.filter((o) => o.fisica).length + objs.filter((o) => o.quebrar).reduce((n, o) => n + (o.quebrar.pedacos ?? 12), 0);
  if (nFisica > maxCorpos) (sb.versao>=7?E:A)(`${P}: ${nFisica} objetos com "fisica" (orçamento ${maxCorpos}): a pré-simulação fica lenta; tire ou junte alguns.`);
  if (c.gravidade !== undefined && !(num(c.gravidade) && Math.abs(c.gravidade) <= 50)) E(`${P}: "gravidade" deve ser um número em m/s² (padrão -9.8; 0 = sem peso).`);
  else if (c.gravidade > 0) A(`${P}: "gravidade" positiva faz os objetos caírem para cima (o normal é -9.8).`);
  for (const p of chars) {
    addId(p.id, 'personagem');
    if (p.preset !== 'pessoa' && !PRESETS[p.preset]) { E(`${P}: personagem "${p.preset}" não existe (ou use "pessoa" com idade/genero/profissao).${sugestao(p.preset, Object.keys(PRESETS))}`); continue; }
    if (p.pos && !vec(p.pos, [2, 3])) E(`${P}: "pos" de "${p.id}" deve ser [x, z] ou [x, y, z].`);
    for (const k of ['R', 'L']) if (p.overrides?.held?.[k] && !HELD_ITEMS.includes(p.overrides.held[k])) E(`${P}: item na mão "${p.overrides.held[k]}" não existe (${HELD_ITEMS.join(', ')}).`);
    if (p.overrides?.hat?.type && !HAT_TYPES.includes(p.overrides.hat.type)) E(`${P}: chapéu "${p.overrides.hat.type}" não existe (${HAT_TYPES.join(', ')}).`);
    for (const a of p.acoes || []) {
      const clip = CLIPS[a.clip ?? (a.emocao ? 'emocao' : undefined)];
      if (!clip) { E(`${P}: animação "${a.clip}" não existe.${sugestao(a.clip, Object.keys(CLIPS))}`); continue; }
      dentro(a.de, a.ate, `animação "${a.clip}" de "${p.id}"`);
      for (const k of Object.keys(a.params || {})) if (!(k in (clip.params || {})) && !['mouthOpen', 'mouthWide'].includes(k)) E(`${P}: parâmetro "${k}" não existe na animação "${a.clip}" (opções: ${Object.keys(clip.params || {}).join(', ') || 'nenhum'}).`);
      if (a.emocao && !(CLIPS.emocao.posturas.includes(a.emocao) || a.emocao in EXPRESSIONS)) E(`${P}: emoção "${a.emocao}" não existe (${CLIPS.emocao.posturas.join(', ')}).`);
      if (a.expressao && !(a.expressao in EXPRESSIONS)) E(`${P}: expressão "${a.expressao}" não existe.${sugestao(a.expressao, Object.keys(EXPRESSIONS))}`);
      for (const m of a.mascara || []) if (!maskOk.has(m)) E(`${P}: máscara "${m}" inválida (${Object.keys(GROUPS).join(', ')}).`);
    }
    checaMov(p);
    for (const m of p.movimentos || []) if (m.clip && !LOCOMOCAO.has(m.clip)) A(`${P}: movimento de "${p.id}" com clip "${m.clip}" (locomoção comum: walk, run, push, carry, swim, climb).`);
    for (const sg of [].concat(p.segura || [])) if (sg && !objs.some((o) => o.id === sg.objeto)) E(`${P}: "${p.id}" segura "${sg.objeto}", que não está na cena.`);
  }
  for (const m of c.multidoes || []) if (!num(m.n ?? 16)) E(`${P}: multidão precisa de "n" (número de pessoas).`);
  for (const x of [...chars, ...objs]) for (const v of x.viraPara || []) {
    const ok = v.alvo === 'camera' || typeof v.alvo === 'number' || vec(v.alvo, [2]) || ids.has(v.alvo);
    if (!ok || !num(v.em)) E(`${P}: "viraPara" de "${x.id}" inválido (alvo: "camera", id, [x,z] ou ângulo; precisa de "em").`);
  }
  checaAmbiente(c.ambiente, P);
  for (const fl of c.fluxos || []) {
    if (!MATERIAIS[fl.material]) E(`${P}: fluxo com material "${fl.material}" não existe.${sugestao(fl.material, Object.keys(MATERIAIS))}`);
    if (fl.dentro !== undefined && !ids.has(fl.dentro)) E(`${P}: fluxo com "dentro": "${fl.dentro}", que não é um objeto da cena (use o id do tubo/cano).${sugestao(fl.dentro, [...ids])}`);
    if (fl.caminho && !(Array.isArray(fl.caminho) && fl.caminho.length >= 2 && fl.caminho.every((q) => vec(q, [3])))) E(`${P}: "caminho" do fluxo deve ser uma lista de pontos [x,y,z] (mínimo 2).`);
    for (const pt of [fl.origem, fl.destino]) {
      if (pt && !Array.isArray(pt) && !ids.has(pt.ancora)) E(`${P}: fluxo com ancora "${pt.ancora}" que não existe na cena.${sugestao(pt.ancora, [...ids])}`);
      if (pt && Array.isArray(pt) && !vec(pt, [3])) E(`${P}: ponto de fluxo deve ser [x,y,z].`);
    }
    if (fl.de !== undefined || fl.ate !== undefined) dentro(fl.de ?? c.inicio, fl.ate ?? c.fim, `fluxo de ${fl.material}`);
  }
  for (const r of c.rastros || []) {
    const alvo = [...objs, ...chars].find((x) => x.id === r.seguir);
    if (!alvo) E(`${P}: rastro seguindo "${r.seguir}" que não existe na cena.`);
    else if (!(alvo.movimentos || []).length) E(`${P}: rastro precisa que "${r.seguir}" tenha "movimentos".`);
  }
  for (const es of c.escritas || []) {
    if (!es.texto) E(`${P}: escrita sem "texto".`);
    if (es.estilo && !ESCRITAS.includes(es.estilo)) E(`${P}: estilo de escrita "${es.estilo}" não existe (${ESCRITAS.join(', ')}).`);
    if (es.ancora && !ids.has(es.ancora)) E(`${P}: escrita com ancora "${es.ancora}" que não existe na cena.`);
  }
  for (const s of c.sons || []) if (!SONS[s.som]) E(`${P}: som "${s.som}" não existe.${sugestao(s.som, Object.keys(SONS))}`);

  // densidade de animação (tipos além de câmera e fala)
  {
    const kinds = new Set();
    if ([...objs, ...chars].some((x) => (x.movimentos || []).length) || objs.some((o) => (o.fisica && o.fisica !== 'fixo') || o.quebrar) || (c.multidoes || []).some((m) => ['walk', 'run'].includes(m.acao))) kinds.add('movimento');
    if ((c.fluxos || []).length || (c.rastros || []).length) kinds.add('fluxo');
    if (objs.some((o) => (o.etapa && o.etapa.some((k) => k[1] !== o.etapa[0][1])) || o.aparece !== undefined || o.some !== undefined || o.anim || o.montagem || o.explodir || o.corte || o.crescer || o.murchar || o.cor || o.brilho || o.piscar || o.dentro || o.destacar || o.camadas || o.deformar || o.rachadura || o.marca || Array.isArray(o.opacidade)) || (c.escritas || []).some((e) => e.animacao && e.animacao !== 'aparece')) kinds.add('transformação');
    if (objs.some((o) => (SCENERY[o.asset] && tem(o.asset, 'update')) || (o.funcionar && SCENERY[o.asset]?.partes))) kinds.add('máquina');
    if (chars.some((p) => (p.acoes || []).some((a) => !['talk', 'idle', 'look_around'].includes(a.clip))) || (c.multidoes || []).length) kinds.add('ação');
    // V3: a vida ambiente (pessoas, carros, animais andando sozinhos) conta como movimento de fundo
    if (c.vida && c.vida.populacao !== 0 && FUNDOS_VIVOS.has(c.ambiente?.fundo ?? bruto.ambiente?.fundo)) kinds.add('vida');
    if (Array.isArray(c.ambiente?.horario) || c.ambiente?.ciclo || bruto.ambiente?.ciclo) kinds.add('dia/noite');
    const fala = chars.some((p) => (p.acoes || []).some((a) => a.clip === 'talk'));
    const cam = c.camera || {};
    const camDin = !!(cam.deriva || (cam.aproxima && cam.aproxima !== 1) || ['travelling', 'chaves', 'segue', 'drone', 'revela'].includes(cam.tipo));
    scores.push({ i: i + 1, dur, score: kinds.size + (fala ? 0.5 : 0) + (camDin ? 0.5 : 0), kinds: [...kinds], chars: chars.length + (c.multidoes || []).length, ultima: i === cenas.length - 1, primeira: i === 0 });
  }

  const cam = c.camera;
  if (!cam) A(`${P}: sem câmera e sem nada para enquadrar.`);
  else if (!CAMS.includes(cam.tipo || 'enquadrar')) E(`${P}: câmera "${cam.tipo}" não existe (${CAMS.join(', ')}).`);
  else {
    const tipo = cam.tipo || 'enquadrar';
    if (['enquadrar', 'segue', 'revela'].includes(tipo) && !(cam.alvos ? cam.alvos.some((a) => ids.has(a)) : ids.has(cam.alvo))) E(`${P}: câmera com alvo "${cam.alvo}" que não existe na cena.${sugestao(cam.alvo, [...ids])} (--corrigir resolve)`);
    if (cam.plano && !PLANOS.includes(cam.plano)) E(`${P}: plano "${cam.plano}" inválido (${PLANOS.join(', ')}).`);
    if (tipo === 'fixa' && (!vec(cam.pos, [3]) || !(vec(cam.olha, [2, 3]) || ids.has(cam.olha)))) E(`${P}: câmera fixa precisa de "pos": [x,y,z] e "olha" ([x,y,z] ou id).`);
    if (tipo === 'travelling') for (const k of ['de', 'para']) if (!cam[k] || !vec(cam[k].pos, [3])) E(`${P}: travelling precisa de de/para com "pos".`);
    if (tipo === 'chaves' && !(Array.isArray(cam.chaves) && cam.chaves.length >= 2 && cam.chaves.every((k) => num(k.t) && vec(k.pos, [3])))) E(`${P}: câmera "chaves" precisa de pelo menos 2 { t, pos: [x,y,z], olha }.`);
  }

  for (const t of c.textos || []) {
    if (!t.texto) E(`${P}: texto vazio.`);
    if (t.estilo && !ESTILOS_T.includes(t.estilo)) E(`${P}: estilo de texto "${t.estilo}" não existe (${ESTILOS_T.join(', ')}).${sugestao(t.estilo, ESTILOS_T)}`);
    if (t.texto && t.texto.length > 34 && t.estilo !== 'pergunta') A(`${P}: texto "${t.texto.slice(0, 20)}…" tem ${t.texto.length} caracteres; use no máximo ~30.`);
    dentro(t.de ?? c.inicio, t.ate ?? c.fim, 'texto');
    if (t.estilo === 'erro') marcasErro.push(i);
    if (t.estilo === 'acerto') marcasAcerto.push(i);
  }
  nTitulos += (c.textos || []).filter((t) => ['titulo', 'destaque', 'erro', 'acerto', 'dado'].includes(t.estilo || 'destaque')).length;
  for (const el of c.elementos || []) {
    if (!(el.rotulo && el.parte) && el.tipo !== 'vinheta') nElementos++; // rótulos de partes e vinheta (V5) são o conteúdo da cena "por dentro", não enfeite
    if (!ELEMENTOS.includes(el.tipo)) { E(`${P}: elemento "${el.tipo}" não existe (${ELEMENTOS.join(', ')}).${sugestao(el.tipo, ELEMENTOS)}`); continue; }
    if (el.tipo === 'seta' && el.direcao && !DIRS.includes(el.direcao)) E(`${P}: seta com direcao "${el.direcao}" inválida (${DIRS.join(', ')}).`);
    if (el.tipo === 'icone' && !ICONES_NOMES.includes(el.icone)) E(`${P}: ícone "${el.icone}" não existe.${sugestao(el.icone, ICONES_NOMES)} (${ICONES_NOMES.length} ícones: npm run ajuda -- icones)`);
    if (['etiqueta', 'balao'].includes(el.tipo) && !el.texto) E(`${P}: ${el.tipo} sem "texto".`);
    if (el.tipo === 'grafico' && !(Array.isArray(el.dados) && el.dados.length)) E(`${P}: gráfico precisa de "dados": [{ "rotulo", "valor" }].`);
    if (el.tipo === 'lista' && !(Array.isArray(el.itens) && el.itens.length)) E(`${P}: lista precisa de "itens".`);
    if (['cota', 'seta_curva'].includes(el.tipo) && (!el.a || !el.b)) E(`${P}: ${el.tipo} precisa dos pontos "a" e "b".`);
    if (el.ancora && !ids.has(el.ancora)) E(`${P}: elemento com ancora "${el.ancora}" que não existe na cena.${sugestao(el.ancora, [...ids])}`);
    if (el.tipo === 'balao' && !el.ancora) E(`${P}: balão precisa de "ancora" (quem fala).`);
    if (el.de !== undefined || el.ate !== undefined) dentro(el.de ?? c.inicio, el.ate ?? c.fim, `elemento ${el.tipo}`);
    if (el.tipo === 'icone' && ['x', 'proibido', 'alerta'].includes(el.icone)) marcasErro.push(i);
    if (el.tipo === 'icone' && ['v', 'joinha'].includes(el.icone)) marcasAcerto.push(i);
  }
  for (const fx of c.efeitos || []) {
    nEfeitos++;
    if (!EFEITOS_NOMES.includes(fx.tipo)) E(`${P}: efeito "${fx.tipo}" não existe.${sugestao(fx.tipo, EFEITOS_NOMES)}`);
    else if (fx.tipo === 'explosao') { if (!num(fx.em)) E(`${P}: explosão precisa de "em".`); } else dentro(fx.de, fx.ate, `efeito ${fx.tipo}`);
    if (['lupa', 'janela'].includes(fx.tipo) && fx.camera?.alvo && !ids.has(fx.camera.alvo)) E(`${P}: ${fx.tipo} com câmera em "${fx.camera.alvo}", que não existe na cena.`);
    if (fx.tipo === 'pretoebranco' || fx.tipo === 'rebobinar') marcasErro.push(i);
    if (fx.tipo === 'rebobinar' && !(sb.versao >= 6)) A(`${P}: "rebobinar" é da V6: use "versao": 6 no storyboard.`);
    if (fx.tipo === 'confete') marcasAcerto.push(i);
  }
  if (c.transicao && !TRANSICOES.includes(c.transicao)) E(`${P}: transição "${c.transicao}" não existe (${TRANSICOES.join(', ')}).${sugestao(c.transicao, TRANSICOES)}`);
  if (c.ambiente?.horario) {
    const lista = Array.isArray(c.ambiente.horario) ? c.ambiente.horario.map((x) => (Array.isArray(x) ? x[1] : x)) : [c.ambiente.horario];
    for (const h of lista) if (!(h in SKIES)) E(`${P}: horário "${h}" inválido (${Object.keys(SKIES).join(', ')}). Para mudar durante a cena: "horario": [["inicio","dia"],["+3","noite"]].`);
  }
});

// ---- V7 (colisão 7.2, engine/caminhos.js): personagem de pé com "pos" dentro de um móvel/objeto ----
if (sb.versao >= 7 && cenas.some((c) => (c.personagens || []).some((p) => p.pos))) {
  const C7 = await import('../engine/caminhos.js');
  const fundoDe = (c) => ({ ...(sb.ambiente || {}), ...(c.ambiente || {}) }).fundo;
  const semDoc = typeof globalThis.document === 'undefined';
  if (semDoc) { const { Canvas2D } = await import('./canvas2d.mjs'); globalThis.document = { createElement: () => new Canvas2D(), getElementById: () => null, querySelectorAll: () => [] }; }
  const peg = await C7.pegadasDosFundosV7(cenas.filter((c) => (c.personagens || []).some((p) => p.pos)).map(fundoDe)).catch(() => ({}));
  if (semDoc) delete globalThis.document;
  const caixas = new Map();
  const caixaAsset = (o) => {
    const k = `${o.asset}|${o.variante || ''}|${JSON.stringify(o.params || {})}`;
    if (!caixas.has(k)) { try { const b = sceneryBox(makeScenery(o.asset, { ...(o.variante ? { variant: o.variante } : {}), ...(o.params || {}) })); caixas.set(k, b.isEmpty() ? null : b); } catch { caixas.set(k, null); } }
    const b = caixas.get(k); const s = o.escala || 1;
    return b && { centro: { x: ((b.min.x + b.max.x) / 2) * s, y: ((b.min.y + b.max.y) / 2) * s, z: ((b.min.z + b.max.z) / 2) * s }, tamanho: [(b.max.x - b.min.x) * s, (b.max.y - b.min.y) * s, (b.max.z - b.min.z) * s] };
  };
  for (const a of C7.avisosPosV7(cenas, { caixaAsset, pegadasFundo: (n) => peg[n] || [], fundoDe })) A(a);
}

// ---- V7.3 (engine/assentos.js): "assento" aponta para um objeto com lugar livre ----
if (sb.versao >= 7 && cenas.some((c) => (c.personagens || []).some((p) => p.assento))) {
  const semDoc = typeof globalThis.document === 'undefined';
  if (semDoc) { const { Canvas2D } = await import('./canvas2d.mjs'); globalThis.document = { createElement: () => new Canvas2D(), getElementById: () => null, querySelectorAll: () => [] }; }
  const AS = await import('../engine/assentos.js');
  cenas.forEach((c, i) => {
    const P = `Cena ${i + 1}`; const usados = new Map();
    for (const p of c.personagens || []) {
      const a = p.assento; if (!a) continue;
      const id = typeof a === 'string' ? a : (a.objeto ?? a.veiculo);
      const o = (c.objetos || []).find((x) => x.id === id);
      if (!o) { E(`${P}: "${p.id}" tem "assento" em "${id}", que não é um objeto desta cena.`); continue; }
      const lugares = AS.lugaresDoAssetParaValidar(o);
      if (!lugares.length) { E(`${P}: "${p.id}" tem "assento" em "${id}" (${o.asset}), que não tem lugar para sentar (cadeira, sofá, banco, veículo...).`); continue; }
      let k = AS.indiceDoLugar(lugares, a);
      if (k === -1) { E(`${P}: "${p.id}": "${id}" não tem esse lugar (${lugares.length} lugares: "n" de 0 a ${lugares.length - 1}; nomes ${lugares.slice(0, 6).map((l) => l.nome).join(', ')}${lugares.length > 6 ? '…' : ''}).`); continue; }
      if (k === -2) k = lugares.findIndex((l) => !usados.has(`${id}|${l.nome}`));
      if (k < 0) { E(`${P}: "${p.id}": todos os lugares de "${id}" já estão ocupados.`); continue; }
      const ch = `${id}|${lugares[k].nome}`;
      if (usados.has(ch)) E(`${P}: "${p.id}" e "${usados.get(ch)}" no mesmo lugar de "${id}" (${lugares[k].nome}): use outro "n".`);
      else usados.set(ch, p.id);
    }
    // ônibus com "cobrador"/"motorista": true ocupam o lugar
    for (const o of c.objetos || []) for (const l of ['cobrador', 'motorista']) if (o.params?.[l] && usados.has(`${o.id}|${l}`)) A(`${P}: "${o.id}" já tem "${l}": true e "${usados.get(`${o.id}|${l}`)}" também senta nesse lugar (vale o personagem do storyboard).`);
  });
  if (semDoc) delete globalThis.document;
}

// ---- animação ----
if (scores.length) {
  for (const s of scores.filter((x) => !x.primeira && !x.ultima && x.score < 2)) {
    const msg = `Cena ${s.i}: pouca animação (${s.kinds.join(', ') || 'só câmera/fala'}). Mostre o PROCESSO: fluxo, movimento, montagem/etapa, máquina ou ação (npm run ajuda -- processos).`;
    if (s.score < 1.5 && s.dur > 2.5) E(msg); else A(msg);
  }
  const media = scores.reduce((a, s) => a + s.score, 0) / scores.length;
  if (media < 2.2) E(`Densidade de animação baixa (média ${media.toFixed(1)} por cena; mínimo 2.2): cada cena com pelo menos 2 tipos de animação.`);
  const semPersonagem = scores.filter((s) => !s.chars).length;
  if (semPersonagem > scores.length * 0.5) A(`${semPersonagem} de ${scores.length} cenas sem personagens: ponha ao menos 1 em mais da metade das cenas.`);
}

// ---- continuidade entre cenas (V7) ----
if (sb.versao >= 7) { const av = avisoDeContinuidade(cenas); if (av) avisos.unshift(av); }

// ---- estrutura "tentativa e erro" (erros até a perfeição) ----
if (sb.estrutura === 'tentativa_e_erro') {
  if (!marcasErro.length) E('Estrutura tentativa_e_erro: nenhuma cena mostra o ERRO (texto estilo "erro", ícone x ou preto e branco).');
  if (!marcasAcerto.length) E('Estrutura tentativa_e_erro: nenhuma cena mostra o ACERTO no fim (texto "acerto", ícone v ou confete).');
  else if (marcasErro.length && Math.max(...marcasAcerto) < Math.max(...marcasErro)) E('Estrutura tentativa_e_erro: o acerto precisa vir DEPOIS do último erro.');
  const ult = cenas[cenas.length - 1];
  if (ult && !(ult.textos || []).some((t) => /\?/.test(t.texto))) A('Estrutura tentativa_e_erro: termine com parabéns + uma pergunta fácil de comentar.');
}

// ---- retenção ----
for (const aviso of revisarRitmo74(sb, palavras)) A(aviso);
if (num(sb.duracao)) {
  const maxTitulos = Math.max(3, Math.round(sb.duracao / 12));
  if (nTitulos > maxTitulos) A(`${nTitulos} títulos/destaques na tela: demais (no máximo ~${maxTitulos}). A legenda já mostra o que é falado.`);
  if (nElementos + nEfeitos > Math.max(4, Math.round(sb.duracao / 5))) A(`${nElementos} elementos e ${nEfeitos} efeitos: use só onde o vídeo exigir, senão poluem.`);
}
if (cenas.length && num(sb.duracao)) {
  const media = sb.duracao / cenas.length;
  if (!(sb.versao>=7) && media > 5.5) A(`Ritmo lento: ${media.toFixed(1)}s por cena em média. Mire em 3–5 s por cena.`);
  const primeira = cenas[0];
  const tituloNoGancho = (primeira.objetos || []).some((o) => o.asset === 'titulo_arco' || o.asset === 'titulo_3d');
  if (!(sb.versao>=7) && !tituloNoGancho && !(primeira.textos || []).some((t) => (t.de ?? primeira.inicio) < 3)) A('Gancho: a primeira cena não tem texto na tela nos primeiros 3 s.');
  const ultima = cenas[cenas.length - 1];
  // V7: o painel COMENTE "X" também é chamada para comentar
  if (!(sb.versao>=7 && cenas.slice(ultima.resposta ? -2 : -1).some(c=>/\?/.test(c.nota||'') || c.textos?.some(t=>/\?/.test(t.texto)))) && !(ultima.textos || []).some((t) => /\?|^COMENTE "/.test(t.texto))) A('Final: a última cena não tem a pergunta para comentar (texto com "?").');
  let seguidas = 0;
  const chave = (c) => JSON.stringify([c.tipo, c.alvo, c.plano, c.angulo, c.pos, c.olha, c.de, c.para, c.chaves]);
  for (let i = 1; i < cenas.length; i++) if (cenas[i - 1].camera && cenas[i].camera && chave(cenas[i - 1].camera) === chave(cenas[i].camera)) seguidas++;
  if (seguidas >= 2) A(`${seguidas} cortes seguidos com a mesma câmera: varie ângulo, plano ou alvo.`);
}

// ---------- saída curta (economiza tokens) ----------
// o mesmo aviso em várias cenas vira uma linha só ("Cenas 1–33: ...")
{
  const porMsg = new Map(); const ordem = [];
  for (const av of avisos) {
    const x = /^Cena (\d+)(?: \([^)]*\))?: (.*)$/.exec(av);
    if (!x) { ordem.push({ av }); continue; }
    if (!porMsg.has(x[2])) { porMsg.set(x[2], []); ordem.push({ msg: x[2] }); }
    porMsg.get(x[2]).push(+x[1]);
  }
  const faixas = (ns) => ns.reduce((acc, n) => { const u = acc[acc.length - 1]; if (u && n === u[1] + 1) u[1] = n; else acc.push([n, n]); return acc; }, []).map(([i, j]) => (i === j ? `${i}` : `${i}–${j}`)).join(', ');
  const novos = ordem.map((o) => (o.av ? o.av : porMsg.get(o.msg).length > 1 ? `Cenas ${faixas(porMsg.get(o.msg))}: ${o.msg}` : `Cena ${porMsg.get(o.msg)[0]}: ${o.msg}`));
  avisos.splice(0, avisos.length, ...novos);
}
const MAX_AVISOS = args.includes('--tudo') ? Infinity : 6;
if (args.includes('--json')) console.log(JSON.stringify({ ok: !erros.length, erros, avisos, correcoes, diretor: sb.diretorAplicado || [] }));
else {
  console.log(`${projeto}: ${cenas.length} cenas, ${sb.duracao}s${correcoes.length ? ` · ${correcoes.length} correção(ões) aplicada(s)` : ''}`);
  for (const c of correcoes) console.log(`  ✓ ${c}`);
  // V4: o que o diretor completou (resumido; --tudo lista cena a cena)
  const dir = sb.diretorAplicado || [];
  if (dir.length) { console.log(`  ◆ diretor completou ${dir.length} cena(s)${args.includes('--tudo') ? ':' : ' (--tudo lista)'}`); if (args.includes('--tudo')) for (const d of dir) console.log(`    ${d}`); }
  for (const e of erros) console.log(`  ✗ ${e}`);
  for (const a of avisos.slice(0, MAX_AVISOS)) console.log(`  ! ${a}`);
  if (avisos.length > MAX_AVISOS) console.log(`  … +${avisos.length - MAX_AVISOS} aviso(s) (--tudo mostra todos)`);
  console.log(erros.length ? `${erros.length} erro(s): corrija antes de renderizar.` : `OK${avisos.length ? ` (${avisos.length} aviso(s))` : ''}.`);
}
process.exit(erros.length ? 1 : 0);
