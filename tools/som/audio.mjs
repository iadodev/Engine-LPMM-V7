// Áudio final do vídeo: narração + música procedural (abaixa sozinha quando a voz fala) + efeitos sonoros
// automáticos (lidos do storyboard) + sons manuais; volume final normalizado para as plataformas (-14 LUFS).
//
// storyboard: "musica": { "estilo": "alegre|curiosidade|epico|calmo|tenso", "volume": 0.25 } | "alegre" | false
//             "sons": { "auto": true, "volume": 1 } | false     cena: "sons": [{ "som": "ding", "em": 3.2, "volume": 0.6 }]
// Padrão: ligados em storyboards novos (versao 2); os antigos (versao 1) só tocam a narração, como antes.

import {sonorizar,inserir,espaco} from './espaco74.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SR, novo, gravarWav } from './sintetizador.mjs';
import { EFEITOS, LOOPS } from './efeitos.mjs';
import { gerarMusica, ESTILOS } from './musica.mjs';

const MAQUINAS = new Set(['escavadeira', 'betoneira', 'caminhao_cacamba', 'rolo_compressor', 'vibroacabadora', 'espargidor', 'trator', 'colheitadeira', 'fabrica_processo', 'misturador', 'esteira', 'carro_sedan', 'carro_hatch', 'onibus', 'moto', 'helicoptero', 'aviao', 'trem', 'metro', 'navio', 'barco', 'submarino', 'braco_robotico', 'impressora_3d', 'drone', 'liquidificador', 'maquina_lavar', 'ambulancia', 'viatura', 'caminhao_bombeiro', 'caminhao_bau', 'carro_eletrico']);
const TRANS = new Set(['flash', 'zoom', 'deslize', 'giro', 'circulo', 'desfoque']);
const ICONE_SOM = { x: 'buzz', v: 'acerto', alerta: 'atencao', estrela: 'brilho', coracao: 'brilho', lampada: 'descoberta', dinheiro: 'dinheiro', relogio: 'relogio', raio: 'zumbido', fogo: 'fogo', proibido: 'buzz', joinha: 'ding', nojo: 'erro', feliz: 'ding', triste: 'erro' };

function hashStr(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

// lista de sons {som, em, ate?, vol} a partir do storyboard expandido
export function cuesAutomaticos(sb) {
  const c = [];
  const add = (som, em, vol = 0.5, ate, pos) => { if (EFEITOS[som] && Number.isFinite(em)) c.push({ som, em: Math.max(0, em), vol, ate,...pos }); };
  sb.cenas.forEach((cena, i) => {
    const ini = cena.inicio;
    const fim = cena.fim;
    if(sb.versao>=7)sonorizar(sb,cena,add);
    if (i > 0 && TRANS.has(cena.transicao)) add('whoosh', ini - 0.12, 0.45);
    if (i > 0 && cena.transicao === 'continua') add('whoosh_curto', ini, 0.22);
    let motor = false;
    for (const o of cena.objetos || []) {
      if (o.aparece !== undefined && o.aparece >= ini - 0.01 && o.aparece < fim) {
        if (o.entrada === 'icado') add('impacto', o.aparece + 0.75, 0.3);
        else if (o.entrada === 'cai_do_ceu') { add('whoosh_curto', o.aparece, 0.35); add('boing', o.aparece + 0.42, 0.35); }
        else if (o.entrada === 'sobe_do_chao') add('whoosh_curto', o.aparece, 0.35);
        else add('aparece', o.aparece, 0.45);
      }
      if (o.some !== undefined && o.some >= ini && o.some < fim) add('desaparece', o.some, 0.3);
      if (o.crescer) add('crescimento', Array.isArray(o.crescer) ? Math.max(ini, o.crescer[0][0]) : ini, 0.3);
      if (!motor && MAQUINAS.has(o.asset) && ((o.movimentos || []).length || ['escavadeira', 'betoneira', 'misturador', 'esteira', 'fabrica_processo', 'braco_robotico', 'helicoptero', 'drone', 'liquidificador', 'maquina_lavar'].includes(o.asset))) { add('motor', ini, 0.16, fim); motor = true; }
      if (o.explodir) add('whoosh', (Array.isArray(o.explodir) ? o.explodir[0][0] : ini) + 0.1, 0.35);
      if (o.montagem) add('martelo', (Array.isArray(o.montagem) ? o.montagem[0][0] : ini) + 0.2, 0.3);
    }
    for (const e of cena.elementos || []) {
      const de = e.de ?? ini;
      if (e.tipo === 'icone') add(ICONE_SOM[e.icone] || 'pop', de, e.icone === 'x' ? 0.5 : 0.45, ICONE_SOM[e.icone] && LOOPS.has(ICONE_SOM[e.icone]) ? Math.min(fim, de + 1.5) : undefined);
      else if (e.tipo === 'seta' || e.tipo === 'cota' || e.tipo === 'seta_curva') add('whoosh_curto', de, 0.25);
      else if (e.tipo === 'etiqueta' || e.tipo === 'balao') add('pop', de, 0.32);
      else if (e.tipo === 'contador') { const d = e.duracao ?? Math.min(2, ((e.ate ?? fim) - de) * 0.7); for (let k = 0; k < 10; k++) add('tique', de + d * (1 - (1 - k / 10) ** 2), 0.25); add('ding', de + d, 0.3); }
      else if (e.tipo === 'lista') { const n = (e.itens || []).length; const tempos = e.revela || Array.from({ length: n }, (_, k) => de + 0.3 + k * Math.min(1.2, ((e.ate ?? fim) - de - 0.6) / Math.max(1, n))); tempos.forEach((t) => add('clique', t, 0.4)); }
      else if (e.tipo === 'grafico') { add('whoosh_curto', de, 0.3); for (let k = 0; k < (e.dados || []).length; k++) add('tique', de + 0.2 + k * 0.25, 0.25); }
    }
    for (const t of cena.textos || []) {
      const de = t.de ?? ini;
      const som = { titulo: 'whoosh_curto', destaque: 'destaque', erro: 'erro', acerto: 'acerto', dado: 'destaque', tempo: 'relogio', pergunta: 'atencao' }[t.estilo || 'destaque'];
      if (som) add(som, de, som === 'erro' ? 0.45 : som === 'acerto' ? 0.5 : 0.35, som === 'relogio' ? Math.min(t.ate ?? fim, de + 2) : undefined);
    }
    for (const f of cena.efeitos || []) {
      const de = f.de ?? f.em ?? ini;
      const som = { tremor: 'impacto', explosao: 'explosao', congelar: 'camera', confete: 'aplausos', pretoebranco: 'boom', holofote: 'whoosh', lupa: 'descoberta', janela: 'descoberta', tela_dividida: 'whoosh_curto' }[f.tipo];
      if (som) add(som, de, som === 'boom' ? 0.3 : som === 'explosao' ? 0.6 : som === 'descoberta' ? 0.4 : 0.45);
      if (f.tipo === 'confete') add('conclusao', de, 0.45);
      if (f.tipo === 'rebobinar') add('rebobinar', de, 0.4, f.ate ?? fim);
    }
    for (const p of cena.personagens || []) {
      for (const a of p.acoes || []) {
        const de = a.de ?? ini;
        const ate = Math.min(a.ate ?? fim, fim);
        const v = a.velocidade || 1;
        if (a.clip === 'hammer') for (let t = de + 0.65 / v; t < ate; t += 0.9 / v) add('martelo', t, 0.35);
        else if (a.clip === 'clap') for (let t = de + 0.2; t < ate; t += 0.45 / v) add('clique', t, 0.35);
        else if (a.clip === 'type') add('digitacao', de, 0.3);
        else if (a.clip === 'jump') for (let t = de + 0.3; t < ate; t += 1 / v) add('boing', t, 0.3);
        else if (a.clip === 'fall') { add('surpresa', de, 0.35); add('impacto', de + 0.5, 0.45); }
        else if (a.clip === 'laugh') add('risada', de, 0.3);
        else if (a.clip === 'surprised' || a.clip === 'scared') add('surpresa', de, 0.35);
        else if (a.clip === 'dig') for (let t = de + 0.45; t < ate; t += 1.6 / v) add('passo', t, 0.55);
        else if (a.clip === 'phone') add('notificacao', de, 0.35);
        else if (a.clip === 'water') add('agua', de, 0.2, ate);
      }
      const alvoCam = cena.camera?.alvo === p.id;
      if (!(sb.versao>=7) && alvoCam) for (const m of p.movimentos || []) { const passo = (m.clip || 'walk') === 'run' ? 0.3 : 0.52; for (let t = m.de + 0.1; t < m.ate; t += passo) add('passo', t, 0.22); }
    }
    for (const f of cena.fluxos || []) {
      const de = Math.max(ini, f.de ?? ini);
      const ate = Math.min(fim, f.ate ?? fim);
      const som = { agua: 'agua', bolha: 'agua', fogo: 'fogo', eletricidade: 'zumbido', chuva: 'chuva' }[f.material];
      if (som && ate > de) add(som, de, som === 'zumbido' ? 0.12 : 0.18, ate);
    }
    const amb = { ...(sb.ambiente || {}), ...(cena.ambiente || {}) };
    // V5: som ambiente por cenário (só LOOPS, bem baixinho, sem brigar com a narração)
    if ((sb.versao ?? 0) >= 5 && sb.versao<7 && sb.vida !== false && cena.vida !== false) {
      const fundoAmb = amb.fundo || '';
      const loopAmb = { cidade: 'motor', cidade_real: 'motor', bairro: 'motor', centro: 'motor', rua_comercial: 'motor', comunidade: 'motor', fabrica: 'motor', industrial: 'zumbido', oficina: 'zumbido', praia: 'agua', litoral: 'agua', fundo_rio: 'agua', fundo_do_mar: 'agua', floresta: 'vento', selva: 'vento', parque: 'vento', fazenda: 'vento', campo: 'vento', montanhas: 'vento', deserto: 'vento', polar: 'vento' }[fundoAmb];
      if (loopAmb && LOOPS.has(loopAmb)) add(loopAmb, ini, loopAmb === 'motor' ? 0.05 : 0.07, fim);
    }
    if (amb.clima === 'chuva' || amb.clima === 'tempestade') add('chuva', ini, 0.25, fim);
    if (amb.clima === 'vento' || amb.clima === 'neve') add('vento', ini, 0.2, fim);
    if (amb.clima === 'tempestade') add('boom', ini + 0.6, 0.3);
    for (const s of cena.sons || []) add(s.som, s.em ?? s.de ?? ini, s.volume ?? 0.6, s.ate, sb.versao>=7 ? { ...espaco(cena,s,s.em??ini), ...(s.pan!==undefined?{pan:s.pan}:{}) } : undefined);
  });
  for (const s of Array.isArray(sb.sons) ? sb.sons : []) add(s.som, s.em ?? s.de ?? 0, s.volume ?? 0.6, s.ate);
  if (sb.creditos?.cartaoFinal) { const t0 = Math.max(0, sb.duracao - (sb.creditos.duracaoCartao ?? 2.6)); add('pop', t0, 0.35); add('clique', t0 + 1.05, 0.5); add('notificacao', t0 + 1.12, 0.35); }
  // tira repetidos (mesmo som no mesmo instante, p. ex. objetos do "mundo" repetidos em várias cenas)
  const vistos = new Set();
  return c.filter((x) => { const k = `${x.som}|${Math.round(x.em * 20)}`; if (vistos.has(k)) return false; vistos.add(k); return true; }).sort((a, b) => a.em - b.em);
}

function colocar(L, R, buf, em, vol, ate) {
  const i0 = Math.round(em * SR);
  const fimI = ate !== undefined ? Math.round(ate * SR) : i0 + buf.length;
  const fade = Math.round(0.03 * SR);
  for (let j = i0, k = 0; j < fimI && j < L.length; j++, k++) {
    if (j < 0) continue;
    const s = buf[k % buf.length];
    let g = vol;
    if (ate !== undefined) { const pos = j - i0; if (pos < fade) g *= pos / fade; if (fimI - j < fade) g *= (fimI - j) / fade; const kk = k % buf.length; if (kk < fade) g *= 0.5 + 0.5 * (kk / fade); }
    L[j] += s * g;
    R[j] += s * g;
  }
}

export async function prepararAudio({ pasta, sb, palavras = [], de = 0, saidaDir }) {
  const narr = sb.versao>=7 && sb.audio===false ? null : sb.audio ? path.join(pasta, sb.audio) : (fs.existsSync(path.join(pasta, 'narracao.wav')) ? path.join(pasta, 'narracao.wav') : null);
  const temNarr = narr && fs.existsSync(narr);
  const novoSb = (sb.versao ?? 2) >= 2;
  let cfgM = sb.musica === undefined ? (novoSb ? { estilo: 'alegre' } : null) : sb.musica;
  if (typeof cfgM === 'string') cfgM = { estilo: cfgM };
  let cfgS = sb.sons === undefined || Array.isArray(sb.sons) ? (novoSb ? { auto: true } : null) : sb.sons;
  if (cfgS === true) cfgS = { auto: true };
  if (!cfgM && !cfgS) return temNarr ? { arquivo: narr, resumo: 'narração', inicio: de } : null;

  const dur = sb.duracao;
  const L = novo(dur + 0.5);
  const R = novo(dur + 0.5);
  const partes = [];
  const v74=sb.versao>=7;
  if (cfgM) {
    const capitulos = sb.cenas.filter((c, i) => i > 0 && (c.capitulo || c.transicao === 'flash')).map((c) => c.inicio);
    const m = gerarMusica(dur, { estilo: cfgM.estilo, semente: cfgM.semente ?? hashStr(sb.titulo || 'video'), capitulos, bpm: cfgM.bpm });
    // abaixa a música enquanto a voz fala (sabemos exatamente quando, pelas palavras)
    const vol = cfgM.volume ?? (temNarr ? 0.28 : 0.6);
    const duck = cfgM.abaixa ?? (temNarr ? 0.4 : 1);
    let g = 1;
    let w = 0;
    const atk = 1 - Math.exp(-1 / (0.08 * SR));
    const rel = 1 - Math.exp(-1 / (0.4 * SR));
    for (let i = 0; i < L.length && i < m.L.length; i++) {
      const t = i / SR;
      while (w < palavras.length && palavras[w].fim + 0.15 < t) w++;
      const fala = w < palavras.length && palavras[w].inicio - 0.05 <= t;
      const alvo = fala ? duck : 1;
      g += (alvo - g) * (alvo < g ? atk : rel);
      L[i] += m.L[i] * vol * g;
      R[i] += m.R[i] * vol * g;
    }
    partes.push(`música ${ESTILOS[cfgM.estilo] ? cfgM.estilo : 'alegre'}`);
  }
  let nSons = 0;
  if (cfgS) {
    const lista = [...(cfgS.auto !== false ? cuesAutomaticos(sb) : []), ...(Array.isArray(sb.sons) && cfgS.auto === false ? sb.sons.map((s) => ({ som: s.som, em: s.em ?? s.de, vol: s.volume ?? 0.6, ate: s.ate })) : [])];
    if(v74)fs.writeFileSync(path.join(saidaDir,'sons.json'),JSON.stringify(lista,null,1));
    const cache = {};
    const vezes = {};
    const k = cfgS.volume ?? 1;
    // efeitos não brigam com a voz: durante a fala ficam mais baixos
    const falando = (t) => palavras.some((w) => t >= w.inicio - 0.1 && t <= w.fim + 0.1);
    for (const c of lista) {
      if (!EFEITOS[c.som]) continue;
      const v = LOOPS.has(c.som) ? 0 : (vezes[c.som] = (vezes[c.som] ?? -1) + 1) % 3; // variação 0,1,2 para não repetir igual
      const chave = `${c.som}:${v}`;
      cache[chave] ||= EFEITOS[c.som](v);
      const duck = temNarr && falando(c.em) ? 0.55 : 1;
      if(v74){
        const b=cache[chave],inicio=Math.round(c.em*SR);
        const fim=LOOPS.has(c.som)&&c.ate!==undefined?Math.round(c.ate*SR):inicio+b.length;
        inserir(L,R,b,inicio,fim,c.vol*k*(temNarr ? .74 : 1)*duck,c);
      }else colocar(L, R, cache[chave], c.em, c.vol * k * (temNarr ? 0.8 : 1) * duck, LOOPS.has(c.som) ? (c.ate ?? c.em + cache[chave].length / SR) : undefined);
      nSons++;
    }
    partes.push(`${nSons} efeitos`);
  }
  if(v74){
    // A curva é contínua nas emendas e só afeta a trilha, nunca a voz.
    for(const c of sb.cenas) {
      const pausa=c.pausaSom ?? (c.batida==='erro' ? .34 : 0);
      if(!(pausa>0))continue;
      const a=c.inicio, b=Math.min(c.fim,a+pausa);
      for(let i=Math.max(0,Math.floor((a-.045)*SR));i<Math.min(L.length,(b+.075)*SR);i++){
        const t=i/SR,g=Math.min(1,Math.max(0,(a-t)/.045,(t-b)/.075));
        L[i]*=g;R[i]*=g;
      }
    }
  }
  const dir = path.join(saidaDir, 'cache');
  fs.mkdirSync(dir, { recursive: true });
  const trilha = path.join(dir, 'trilha.wav');
  gravarWav(trilha, L, R);
  const saida = path.join(dir, 'audio.wav');
  const entradas = temNarr ? ['-i', narr, '-i', trilha] : ['-i', trilha];
  const filtro = temNarr
    ? '[0:a]aformat=channel_layouts=stereo,aresample=44100[v];[v][1:a]amix=inputs=2:normalize=0:duration=longest,loudnorm=I=-14:TP=-1.5:LRA=11'
    : 'loudnorm=I=-14:TP=-1.5:LRA=11';
  let mix = filtro;
  if (v74) {
    // Reserva para picos da compressão AAC. Analisa a mistura real, incluindo as pausas.
    mix = filtro.replace('TP=-1.5','TP=-2.2');
    const analise = spawnSync('ffmpeg', ['-hide_banner','-nostats', ...entradas, '-filter_complex', mix+':print_format=json','-f','null','-'], {encoding:'utf8'});
    const dados = analise.stderr?.match(/\{\s*"input_i"[^}]+\}/)?.[0];
    if (dados) {
      const m=JSON.parse(dados);
      if ([m.input_i,m.input_tp,m.input_lra,m.input_thresh,m.target_offset].every(x=>Number.isFinite(+x))) {
        mix += ':measured_I='+m.input_i+':measured_TP='+m.input_tp+':measured_LRA='+m.input_lra+':measured_thresh='+m.input_thresh+':offset='+m.target_offset+':linear=true';
      }
    }
  }
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...entradas, '-filter_complex', mix, '-ar', '44100', '-ac', '2', saida], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`mixagem do áudio falhou: ${(r.stderr || '').split('\n').slice(-3).join(' ')}`);
  return { arquivo: saida, resumo: [temNarr ? 'narração' : null, ...partes, '-14 LUFS'].filter(Boolean).join(' + '), inicio: de };
}
