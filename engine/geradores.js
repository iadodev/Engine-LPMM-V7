import { quantidade74 } from './orcamento74.js';
// V5 — geradores, membros, rótulos em lote, grupos e câmera curta (JS puro: Node e navegador).
// Roda no começo de prepararStoryboard, só com "versao": 5. Tudo vira objetos/personagens/escritas comuns,
// então o resto do motor não muda.
//   gerar:   {"gerar":"grade","nome":"casas","n":68,"linhas":2,"origem":[0,-9],"passo":[5,18],"assets":["casa_simples","sobrado"],"virar":"rua"}
//            formas: grade | fileira | circulo | espalhar | ao_longo | pilha | prateleira  ·  "variar": {"campo": [lista] | {"de":100,"passo":7}}
//   membros: "casas" (todos) · "casas[3]" (o 4º, conta do zero) · "casas[0..9]" · "casas[-1]" · "casas.primeira" · "casas.ultima"
//   rótulos: {"rotulos":"casas","textos":"arquivo:nomes.txt" | ["Ana","Bia"] | "Casa {n}"}   (na lista "escritas")
//   grupos:  cena "grupos": [{"grupo":"moradores","andar":[6,0],"alternar":true}, {"grupo":"moradores","acao":"ir_para","alvo":"casas","formacao":"cada_um_na_sua"}]
//   câmera:  "geral:casas" | "medio:guia" | "segue:guia" | "sobrevoo:bairro" | "revela:casa" | "entra:motor"
//   animais em grupo (objetos): {"grupo":{"asset":"vaca","n":6,"area":[-8,-6,8,2],"nome":"rebanho"}} → bando/rebanho com fase variada

import { semente } from './util.js';

export const FORMAS = ['grade', 'fileira', 'circulo', 'espalhar', 'ao_longo', 'pilha', 'prateleira'];
export const FORMACOES = ['fila', 'roda', 'espalhar', 'cada_um_na_sua'];
export const CAMERAS_CURTAS = ['geral', 'medio', 'close', 'detalhe', 'topo', 'segue', 'sobrevoo', 'revela', 'entra'];
const DO_GERADOR = new Set(['gerar', 'id', 'nome', 'n', 'linhas', 'colunas', 'ordem', 'origem', 'passo', 'zigue', 'centro', 'raio', 'angulo', 'area', 'distancia', 'sorteio', 'pontos', 'base', 'assets', 'presets', 'variar', 'ids', 'virar']);
const DO_GRUPO = new Set(['grupo', 'alvo', 'desloca', 'andar', 'alternar', 'ir_para', 'formacao', 'acao', 'clip', 'emocao', 'de', 'ate', 'atraso', 'sorteio', 'curva']);
const PARTES = ['objetos', 'personagens'];

const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const lista = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const r3 = (x) => Math.round(x * 1000) / 1000;
const RAD = Math.PI / 180;
const molde = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
const giroNorm = (g) => { const x = r3(((g % 360) + 540) % 360 - 180); return x === -180 ? 180 : x; };

// posições de cada membro: { pos: [x,z] ou [x,y,z], giro? }
function posicoes(g, n, avisos) {
  const o = g.origem || g.pos || [0, 0];
  const out = [];
  if (g.gerar === 'grade') {
    const linhas = g.linhas || (g.colunas ? Math.ceil(n / g.colunas) : 1);
    const colunas = g.colunas || Math.ceil(n / linhas);
    const [dx, dz] = g.passo || [4, 4];
    for (let i = 0; i < n; i++) {
      const porLinha = g.ordem === 'linhas';
      const col = porLinha ? i % colunas : Math.floor(i / linhas);
      const lin = porLinha ? Math.floor(i / colunas) : i % linhas;
      out.push({ pos: [r3(o[0] + col * dx), r3(o[1] + lin * dz)] });
    }
    if ((g.virar === 'rua' || g.virar === 'para_rua') && linhas > 1) { // cada fileira olha para o meio da grade (a rua entre elas)
      const meio = o[1] + ((linhas - 1) * dz) / 2;
      for (const p of out) if (p.pos[1] !== meio) p.giro = p.pos[1] < meio ? 0 : 180;
    }
  } else if (g.gerar === 'fileira') {
    const [dx, dz] = g.passo || [3, 0];
    const [zx, zz] = g.zigue || [0, 0];
    for (let i = 0; i < n; i++) out.push({ pos: [r3(o[0] + i * dx + (i % 2) * zx), r3(o[1] + i * dz + (i % 2) * zz)] });
  } else if (g.gerar === 'circulo') {
    const c = g.centro || o;
    const r = g.raio ?? Math.max(3, n * 0.8);
    for (let i = 0; i < n; i++) {
      const a = (g.angulo || 0) + (360 * i) / n;
      const p = { pos: [r3(c[0] + Math.sin(a * RAD) * r), r3(c[1] + Math.cos(a * RAD) * r)] };
      if (g.virar === 'centro') p.giro = giroNorm(a + 180);
      else if (g.virar === 'fora') p.giro = giroNorm(a);
      out.push(p);
    }
  } else if (g.gerar === 'espalhar') {
    const [x0, z0, x1, z1] = g.area || [-10, -10, 10, 10];
    const dmin = g.distancia ?? 2.5;
    const rnd = semente(Math.max(1, Math.round((g.sorteio ?? 1) * 7919)));
    for (let i = 0; i < n; i++) {
      let p;
      for (let k = 0; k < 40; k++) { // sorteia sem encostar; se não couber, aceita o último sorteio
        p = [r3(x0 + rnd() * (x1 - x0)), r3(z0 + rnd() * (z1 - z0))];
        if (out.every((q) => Math.hypot(q.pos[0] - p[0], q.pos[1] - p[1]) >= dmin)) break;
      }
      const m = { pos: p };
      if (g.virar === 'sortear') m.giro = Math.round(rnd() * 24) * 15 - 180;
      out.push(m);
    }
  } else if (g.gerar === 'ao_longo') {
    const pts = g.pontos || [];
    if (pts.length < 2) { avisos.push(`gerar "${g.nome}": "ao_longo" precisa de "pontos" com 2 ou mais [x, z].`); return out; }
    const segs = pts.slice(1).map((b, k) => { const a = pts[k]; return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
    const total = segs.reduce((s, x) => s + x.len, 0);
    for (let i = 0; i < n; i++) {
      let d = n === 1 ? 0 : (total * i) / (n - 1);
      let s = segs[0];
      for (s of segs) { if (d <= s.len || s === segs[segs.length - 1]) break; d -= s.len; }
      const u = s.len ? Math.min(1, d / s.len) : 0;
      const p = { pos: [r3(s.a[0] + (s.b[0] - s.a[0]) * u), r3(s.a[1] + (s.b[1] - s.a[1]) * u)] };
      if (g.virar === 'caminho') p.giro = giroNorm(Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1]) / RAD);
      out.push(p);
    }
  } else if (g.gerar === 'pilha') {
    const dy = g.passo ?? 1;
    for (let i = 0; i < n; i++) out.push({ pos: [o[0], r3((g.base || 0) + i * dy), o[1]] });
  } else if (g.gerar === 'prateleira') {
    const colunas = g.colunas || n;
    const [dx, dy] = g.passo || [1, 1];
    for (let i = 0; i < n; i++) out.push({ pos: [r3(o[0] + (i % colunas) * dx), r3((g.base || 0) + Math.floor(i / colunas) * dy), o[1]] });
  }
  return out;
}

function gerar(g, avisos, usados) {
  if (!FORMAS.includes(g.gerar)) { avisos.push(`gerar: forma "${g.gerar}" não existe. Use: ${FORMAS.join(', ')}.`); return []; }
  const nome = g.nome || g.id || g.asset || g.preset || g.gerar;
  let n = g.n ?? (g.linhas && g.colunas ? g.linhas * g.colunas : undefined);
  if (!(n > 0)) { avisos.push(`gerar "${nome}": falta "n" (quantos).`); return []; }
  n = Math.min(2000, Math.round(n));
  const base = {};
  for (const [k, v] of Object.entries(g)) if (!DO_GERADOR.has(k)) base[k] = v;
  const P = posicoes(g, n, avisos);
  const ids = [];
  const membros = P.map((p, i) => {
    const vars = { n: i + 1, i, nome };
    const m = { id: molde(g.ids ?? '{nome}_{n}', vars), ...clone(base) };
    if (g.assets?.length) m.asset = g.assets[i % g.assets.length];
    if (g.presets?.length) m.preset = g.presets[i % g.presets.length];
    m.pos = p.pos;
    if (p.giro !== undefined) m.giro = p.giro;
    for (const [k, v] of Object.entries(g.variar || {})) {
      if (Array.isArray(v)) m[k] = clone(v[i % v.length]);
      else if (v && typeof v === 'object' && 'passo' in v) m[k] = r3((v.de ?? 0) + v.passo * i);
    }
    // gente gerada nunca sai igual: semente diferente para cada um (começa na "semente" do gerador)
    if (m.preset === 'pessoa' && !('semente' in (g.variar || {}))) m.semente = (g.semente ?? 100) + i * 7;
    if (usados.has(m.id)) avisos.push(`gerar "${nome}": o id "${m.id}" já existe (use "ids" diferente).`);
    usados.add(m.id);
    ids.push(m.id);
    return m;
  });
  return { nome, ids, membros };
}

// "casas" | "casas[3]" | "casas[0..9]" | "casas[-1]" | "casas.ultima" | ["a","b"] → ids
function criarSeletor(grupos) {
  const membros = (sel) => {
    if (Array.isArray(sel)) return sel.flatMap(membros);
    const s = String(sel);
    if (grupos.has(s)) return grupos.get(s);
    const m = s.match(/^(.+?)(?:\[(-?\d+)(?:\.\.(-?\d+))?\]|\.(primeir[ao]|ultim[ao]))$/);
    if (!m || !grupos.has(m[1])) return [s];
    const g = grupos.get(m[1]);
    if (m[4]) return [m[4].startsWith('prim') ? g[0] : g[g.length - 1]];
    const idx = (k) => (k < 0 ? g.length + k : k);
    const a = idx(+m[2]);
    const b = m[3] !== undefined ? idx(+m[3]) : a;
    return g.slice(Math.max(0, a), b + 1);
  };
  return membros;
}

const ehSeletor = (s, grupos) => typeof s === 'string' && (grupos.has(s) || (/[[.]/.test(s) && grupos.has(s.replace(/(\[.*\]|\.\w+)$/, ''))));

// arquivos de texto citados ("arquivo:nomes.txt"): o player busca antes; o Node lê da pasta do projeto
export function arquivosCitados(sb) {
  if (!(sb?.versao >= 5)) return [];
  const out = new Set();
  const ver = (es) => { for (const e of es || []) if (typeof e?.textos === 'string' && e.textos.startsWith('arquivo:')) out.add(e.textos.slice(8).trim()); };
  ver(sb.mundo?.escritas);
  for (const c of sb.cenas || []) ver(c.escritas);
  return [...out];
}
export const arquivoSeguro = (n) => /^[\w\-. /]+$/.test(n) && !n.split('/').includes('..') && !n.startsWith('/');


// animais em grupo: {"grupo":{"asset":"vaca","n":6,"area":[x0,z0,x1,z1]}} (ou "assets":[...], "pos"/"centro"+"raio")
// vira N objetos espalhados (semente fixa), cada um com fase/escala/giro próprios; o nome vira grupo (câmera "geral:rebanho").
function grupoAnimais(item, avisos, usados,limite) {
  const g = item.grupo || {};
  const assets = lista(g.assets || g.asset);
  const nome = g.nome || item.nome || item.id || (assets[0] ? `${assets[0]}s` : 'animais');
  const pedido=Math.max(0,Math.round(g.n??6));
  const n = Math.min(limite,pedido);
  if(pedido>limite) avisos.push('Grupo '+nome+': couberam '+limite+' de '+pedido+' animais. Divida o rebanho em planos.');
  if (!assets.length || !n) { avisos.push(`grupo "${nome}": falta "asset" ou "n" (ex.: {"grupo":{"asset":"vaca","n":6,"area":[-8,-6,8,2]}}).`); return { nome, ids: [], membros: [] }; }
  const centro = g.centro || g.pos || item.pos || [0, 0];
  const area = g.area || [centro[0] - (g.raio ?? 6), centro[1] - (g.raio ?? 4), centro[0] + (g.raio ?? 6), centro[1] + (g.raio ?? 4)];
  const rnd = semente(Math.max(1, Math.round((g.sorteio ?? 7) * 7919)));
  const dmin = g.distancia ?? 1.8;
  const pts = [];
  for (let i = 0; i < n; i++) {
    let pt;
    for (let k = 0; k < 40; k++) {
      pt = [r3(area[0] + rnd() * (area[2] - area[0])), r3(area[1] + rnd() * (area[3] - area[1]))];
      if (pts.every((q) => Math.hypot(q[0] - pt[0], q[1] - pt[1]) >= dmin)) break;
    }
    pts.push(pt);
  }
  const ids = [];
  const membros = pts.map((pos, i) => {
    const id = molde(g.ids ?? '{nome}_{n}', { n: i + 1, i, nome });
    if (usados.has(id)) avisos.push(`grupo "${nome}": o id "${id}" já existe (use "ids" diferente).`);
    usados.add(id); ids.push(id);
    const params = { ...(g.params || {}), fase: r3((g.fase ?? 0) + i * 0.83 + rnd() * 0.4), escala: r3((g.escala ?? g.params?.escala ?? 1) * (0.9 + rnd() * 0.2)) };
    if (g.comportamento) params.comportamento = Array.isArray(g.comportamento) ? g.comportamento[i % g.comportamento.length] : g.comportamento;
    else if (g.pastar) params.comportamento = i % 2 ? 'pastar' : 'normal';
    const { grupo, nome: _n, ...resto } = item;
    return { ...clone(resto), id, asset: assets[i % assets.length], pos, giro: Math.round(rnd() * 24) * 15 - 180, params };
  });
  return { nome, ids, membros };
}

export function expandirV5(sb, { lerArquivo = null, avisos = [] } = {}) {
  const grupos = new Map();
  const usados = new Set();
  const pos = new Map(); // id → { pos, giro, parte }
  const mundo = sb.mundo || {};
  for (const parte of PARTES) for (const x of mundo[parte] || []) if (x.id && !x.gerar) usados.add(x.id);
  for (const c of sb.cenas || []) for (const parte of PARTES) for (const x of c[parte] || []) if (x.id && !x.gerar) usados.add(x.id);

  const abrir = (lst, parte, duracao=6) => lista(lst).flatMap((x) => {
    if (x?.grupo && typeof x.grupo === 'object') {
      const g = grupoAnimais(x, avisos, usados,sb.versao>=7?quantidade74(duracao,1800):200);
      if (grupos.has(g.nome)) avisos.push(`grupo: o nome "${g.nome}" aparece duas vezes.`);
      grupos.set(g.nome, g.ids);
      for (const m of g.membros) pos.set(m.id, { pos: m.pos, giro: m.giro || 0, parte });
      return g.membros;
    }
    if (!x || !x.gerar) { if (x?.id && x.pos) pos.set(x.id, { pos: x.pos, giro: x.giro || 0, parte }); return [x]; }
    const g = gerar(x, avisos, usados);
    if (!g.ids) return [];
    if (grupos.has(g.nome)) avisos.push(`gerar: o nome "${g.nome}" aparece duas vezes.`);
    grupos.set(g.nome, g.ids);
    for (const m of g.membros) pos.set(m.id, { pos: m.pos, giro: m.giro || 0, parte });
    return g.membros;
  });
  const gruposSolto = (dono) => {
    const extras = [...lista(dono.gruposAnimais).map((g) => ({ grupo: g })), ...(dono.grupo && typeof dono.grupo === 'object' ? [{ grupo: dono.grupo }] : [])];
    if (extras.length) dono.objetos = [...(dono.objetos || []), ...extras];
    delete dono.gruposAnimais; if (dono.grupo && typeof dono.grupo === 'object') delete dono.grupo;
  };
  gruposSolto(mundo);
  for (const c of sb.cenas || []) gruposSolto(c);
  for (const parte of PARTES) if (mundo[parte]) mundo[parte] = abrir(mundo[parte], parte);
  for (const c of sb.cenas || []) for (const parte of PARTES) if (c[parte]) c[parte] = abrir(c[parte], parte, c.dur || (c.fim-c.inicio) || 6);
  const membros = criarSeletor(grupos);
  const um = (sel) => (ehSeletor(sel, grupos) ? membros(sel)[0] ?? sel : sel);

  const lerLinhas = (nome) => {
    if (!arquivoSeguro(nome)) { avisos.push(`rótulos: "${nome}" não é um nome de arquivo aceito (só arquivos da pasta do projeto).`); return []; }
    let txt = null;
    try { txt = lerArquivo ? lerArquivo(nome) : null; } catch { txt = null; }
    if (txt == null) { avisos.push(`rótulos: não achei o arquivo "${nome}" na pasta do projeto.`); return []; }
    return String(txt).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  };
  const rotulos = (es) => lista(es).flatMap((e) => {
    if (!e || e.rotulos === undefined) { if (e?.ancora) e.ancora = um(e.ancora); return [e]; }
    const alvo = membros(e.rotulos);
    let textos = e.textos ?? e.texto ?? '{n}';
    if (typeof textos === 'string' && textos.startsWith('arquivo:')) textos = lerLinhas(textos.slice(8).trim());
    if (Array.isArray(textos) && textos.length > alvo.length) avisos.push(`rótulos "${e.rotulos}": ${textos.length} textos para ${alvo.length} itens (sobraram ${textos.length - alvo.length}).`);
    const resto = {};
    for (const [k, v] of Object.entries(e)) if (!['rotulos', 'textos', 'texto', 'ids'].includes(k)) resto[k] = v;
    return alvo.flatMap((id, i) => {
      const v = { n: i + 1, i, id };
      const t = Array.isArray(textos) ? textos[i] : molde(textos, v);
      if (t === undefined || t === '') return [];
      return [{ id: molde(e.ids ?? 'tag_{id}', v), texto: String(t), ancora: id, estilo: 'placa', face: 'frente', ...clone(resto) }];
    });
  });
  if (mundo.escritas) mundo.escritas = rotulos(mundo.escritas);

  const centroDe = (ids) => {
    const ps = ids.map((id) => pos.get(id)?.pos).filter(Boolean);
    if (!ps.length) return null;
    const xs = ps.map((p) => p[0]); const zs = ps.map((p) => p[p.length - 1]);
    return { c: [r3((Math.min(...xs) + Math.max(...xs)) / 2), r3((Math.min(...zs) + Math.max(...zs)) / 2)], ext: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) };
  };

  for (const c of sb.cenas || []) {
    // itens da cena com id de grupo ("casas[0..9]") viram um ajuste para cada membro
    for (const parte of PARTES) if (c[parte]) c[parte] = c[parte].flatMap((x) => (x?.id && ehSeletor(x.id, grupos) ? membros(x.id).map((id) => ({ ...clone(x), id })) : [x]));
    if (c.oculta !== undefined) c.oculta = lista(c.oculta).flatMap((s) => (ehSeletor(s, grupos) ? membros(s) : [s]));
    if (c.escritas) c.escritas = rotulos(c.escritas);
    for (const g of lista(c.grupos)) grupo(c, g);
    delete c.grupos;
    if (typeof c.camera === 'string') { const cam = cameraCurta(c.camera); if (cam) c.camera = cam; else delete c.camera; }
    else if (c.camera?.alvo && ehSeletor(c.camera.alvo, grupos)) {
      const ids = membros(c.camera.alvo);
      if (ids.length > 1 && (c.camera.tipo || 'enquadrar') === 'enquadrar') c.camera.alvos = ids; else c.camera.alvo = ids[0];
    }
  }

  function cameraCurta(s) {
    const m = String(s).match(/^\s*(\w+)\s*:\s*(.+?)\s*$/);
    if (!m || !CAMERAS_CURTAS.includes(m[1])) { avisos.push(`câmera "${s}": use ${CAMERAS_CURTAS.map((k) => `"${k}:alvo"`).join(', ')}.`); return null; }
    const [, tipo, sel] = m;
    const ids = membros(sel);
    const varios = ids.length > 1;
    if (tipo === 'segue') return { tipo: 'segue', alvo: ids[0] };
    if (tipo === 'sobrevoo') {
      if (!varios) return { tipo: 'drone', alvo: ids[0] };
      const b = centroDe(ids);
      return b ? { tipo: 'drone', centro: b.c, raio: r3(Math.max(28, b.ext * 0.75)), altura: r3(Math.max(22, b.ext * 0.55)) } : { tipo: 'drone', alvo: ids[0] };
    }
    if (tipo === 'revela') return { tipo: 'revela', alvo: ids[0] };
    // "entra": aproxima até quase encostar (a etapa "por dentro" abre o objeto)
    const cam = tipo === 'entra' ? { alvo: sel, plano: 'medio', aproxima: 0.4 } : { alvo: sel, plano: tipo };
    if (varios) cam.alvos = ids; else cam.alvo = ids[0];
    return cam;
  }

  function grupo(c, g) {
    const ids = membros(g.grupo);
    if (!ids.length) { avisos.push(`grupos: "${g.grupo}" não tem ninguém.`); return; }
    const extra = {};
    for (const [k, v] of Object.entries(g)) if (!DO_GRUPO.has(k)) extra[k] = v;
    // duas formas: {"ir_para":"casas"} ou {"acao":"ir_para","alvo":"casas"} (idem "andar")
    const irPara = g.ir_para ?? (g.acao === 'ir_para' ? g.alvo : undefined);
    const andar = g.andar ?? (g.acao === 'andar' ? g.desloca ?? g.alvo : undefined);
    const alvoIds = irPara !== undefined && !Array.isArray(irPara) ? membros(irPara) : [];
    const alvoPt = Array.isArray(irPara) ? irPara : alvoIds.length === 1 ? pos.get(alvoIds[0])?.pos : alvoIds.length ? centroDe(alvoIds)?.c : null;
    if (irPara !== undefined && !alvoPt) { avisos.push(`grupos: não sei onde fica "${irPara}".`); return; }
    const formacao = g.formacao || (alvoIds.length > 1 ? 'cada_um_na_sua' : 'espalhar');
    const meio = centroDe(ids)?.c || [0, 0];
    const rnd = semente(Math.max(1, Math.round((g.sorteio ?? 3) * 7919)));
    const de0 = g.de ?? (g.atraso ? '+0' : undefined);
    const soma = (t, d) => (!d ? t : typeof t === 'number' ? r3(t + d) : typeof t === 'string' && /^\+/.test(t) ? `+${r3(parseFloat(t) + d)}` : t);
    ids.forEach((id, i) => {
      const parte = pos.get(id)?.parte || 'personagens';
      const lst = (c[parte] ||= []);
      let it = lst.find((x) => x.id === id);
      if (!it) { it = { id }; lst.push(it); }
      Object.assign(it, clone(extra));
      const de = soma(de0, (g.atraso || 0) * i);
      const tempo = (o) => { if (de !== undefined) o.de = de; if (g.ate !== undefined) o.ate = g.ate; return o; };
      const p0 = it.pos || pos.get(id)?.pos || [0, 0];
      const x0 = p0[0]; const z0 = p0[p0.length - 1];
      let para = null;
      if (andar !== undefined) {
        const [dx, dz] = Array.isArray(andar) ? andar : [andar, 0];
        const s = g.alternar && i % 2 ? -1 : 1;
        para = [r3(x0 + dx * s), r3(z0 + dz * s)];
      } else if (alvoPt) {
        if (formacao === 'cada_um_na_sua' && alvoIds.length > 1) {
          const a = pos.get(alvoIds[i % alvoIds.length]);
          const gr = (a?.giro || 0) * RAD; // para na frente do alvo (a frente é para onde ele olha)
          para = a ? [r3(a.pos[0] + Math.sin(gr) * 2.2), r3(a.pos[a.pos.length - 1] + Math.cos(gr) * 2.2)] : alvoPt;
        } else if (formacao === 'fila') {
          const vx = alvoPt[0] - meio[0]; const vz = alvoPt[1] - meio[1]; const L = Math.hypot(vx, vz) || 1;
          para = [r3(alvoPt[0] - (vx / L) * (1.4 + i * 1.1)), r3(alvoPt[1] - (vz / L) * (1.4 + i * 1.1))];
        } else if (formacao === 'roda') {
          const r = Math.max(1.6, ids.length * 0.32); const a = (360 * i * RAD) / ids.length;
          para = [r3(alvoPt[0] + Math.sin(a) * r), r3(alvoPt[1] + Math.cos(a) * r)];
        } else {
          const r = Math.max(2, Math.sqrt(ids.length) * 1.2) * Math.sqrt(rnd()); const a = rnd() * 2 * Math.PI;
          para = [r3(alvoPt[0] + Math.sin(a) * r), r3(alvoPt[1] + Math.cos(a) * r)];
        }
      }
      if (para) { const mv = tempo({ para }); if (g.curva) mv.curva = g.curva; (it.movimentos ||= []).push(mv); }
      const clip = ['ir_para', 'andar'].includes(g.acao) ? g.clip : g.acao ?? g.clip;
      if (clip || g.emocao) {
        const a = {};
        if (clip) a.clip = clip;
        if (g.emocao) a.emocao = g.emocao;
        (it.acoes ||= []).push(tempo(a));
      }
    });
  }

  sb.mundo = mundo;
  return { grupos, avisos };
}
