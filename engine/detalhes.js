// Detalhamento automático (V4): enriquece a cena com objetos secundários, vegetação rasteira e luz ambiente,
// escolhidos pelo tipo de cenário — sem atrapalhar a explicação.
//
// Regras de composição:
//  - nada perto de quem/o que está na cena (raio de folga por tamanho);
//  - nada no corredor câmera → alvo (em 3 instantes da cena) e nada que fique NA FRENTE do assunto no quadro;
//  - objetos secundários são "LOD": somem quando ficam longe da câmera (e mais cedo se o aparelho estiver lento).
// Intensidade: cena ou vídeo "detalhe": 0 … 1.5 (padrão 0.6 na versão 4) · "detalhe": false desliga.
// Tudo é determinístico (semente pela cena): o mesmo storyboard gera sempre o mesmo resultado.

import * as THREE from 'three';
import { makeScenery, SCENERY } from '../assets/index.js';
import { semente } from './util.js';
import { espalhar, vegetar } from './vegetacao.js';
import { fundirEstatico, assetParado } from './lotes.js';

export const DETALHE_PADRAO = 0.6;
const TEMAS = {
  urbano: { itens: ['lixeira', 'hidrante', 'banco_praca', 'placa_rua', 'bicicletario', 'lixeira_reciclagem', 'parquimetro', 'cone', 'container_lixo', 'planta_vaso'], bioma: 'urbano', n: 9, chao: 20 },
  rural: { itens: ['fardo_feno', 'pilha_madeira', 'carrinho_mao', 'caixa_madeira', 'toco', 'pedregulho', 'seixos'], bioma: 'frutifero', n: 8, chao: 50 },
  floresta: { itens: ['toco', 'pedregulho', 'seixos', 'formigueiro', 'tronco', 'musgo'], bioma: 'temperado', n: 8, chao: 70 },
  tropical: { itens: ['toco', 'pedregulho', 'seixos', 'bananeira', 'folhagem'], bioma: 'tropical', n: 8, chao: 70 },
  praia: { itens: ['concha', 'estrela_mar', 'monte_areia', 'seixos', 'coqueiro'], bioma: 'tropical', n: 7, chao: 10 },
  deserto: { itens: ['pedregulho', 'seixos', 'mandacaru', 'palma_cacto', 'suculenta'], bioma: 'arido', n: 7, chao: 30 },
  polar: { itens: ['pedregulho', 'seixos'], bioma: 'polar', n: 5, chao: 8, cor: '#e3f2fd' },
  obra: { itens: ['cone', 'pilha_tijolos', 'saco_cimento', 'carrinho_mao', 'pilha_madeira', 'vergalhoes', 'placa_seguranca', 'cacamba_entulho'], bioma: null, n: 8, chao: 0 },
  mar: { itens: ['recife_coral', 'concha', 'estrela_mar', 'seixos'], bioma: 'submarino', n: 8, chao: 30 },
  interior: { itens: ['planta_vaso', 'vaso_flores', 'puff', 'lixeira_cozinha', 'luminaria'], bioma: null, n: 4, chao: 0, interno: true },
  espaco: null,
};
const TEMA_DO_FUNDO = {
  cidade: 'urbano', cidade_real: 'urbano', centro: 'urbano', bairro: 'urbano', rua_comercial: 'urbano', comunidade: 'urbano', parque: 'urbano', escola: 'urbano', universidade: 'urbano', aeroporto: 'urbano', estacao_trem: 'urbano', porto: 'urbano', industrial: 'urbano',
  campo: 'rural', fazenda: 'rural', plantacao: 'rural', montanhas: 'floresta', floresta: 'floresta', floresta_temperada: 'floresta', selva: 'tropical', savana: 'deserto',
  praia: 'praia', litoral: 'praia', deserto: 'deserto', polar: 'polar', obra: 'obra', fundo_do_mar: 'mar', fundo_rio: 'mar', espaco: 'espaco', lua: 'espaco',
};
// V7: cada cômodo ganha os objetos dele (inclusive os da biblioteca de objetos criados para vídeos)
const COMODOS_V7 = {
  banheiro: ['cesto_roupa', 'desentupidor', 'balde', 'tapete_banheiro', 'pilha_toalhas', 'papel_higienico', 'planta_vaso', 'lixeira', 'cesto_lixo_banheiro'],
  cozinha: ['lixeira_cozinha', 'vassoura', 'rodo', 'balde', 'planta_vaso', 'caixa_papelao', 'garrafa_agua', 'cesto_lixo_banheiro'],
  lavanderia: ['cesto_roupa', 'balde', 'rodo', 'vassoura', 'caixa_papelao', 'pilha_toalhas', 'escada_dobravel'],
  quarto: ['tapete', 'abajur', 'cesto_roupa', 'puff', 'mochila', 'urso', 'planta_vaso', 'cabideiro', 'pufe', 'luminaria_chao'],
  sala: ['tapete', 'puff', 'planta_vaso', 'vaso_flores', 'luminaria', 'estante_livros', 'abajur', 'cabideiro', 'pufe', 'revisteiro', 'vaso_ceramica', 'luminaria_chao'],
  trabalho: ['planta_vaso', 'lixeira', 'luminaria', 'estante_livros', 'caixa_papelao', 'cabideiro', 'bebedouro', 'arquivo_aco', 'triturador_papel', 'quadro_avisos'],
  escola: ['mochila', 'estante_livros', 'lixeira', 'planta_vaso', 'caixa_papelao', 'vassoura', 'quadro_avisos', 'lixeira_coleta'],
  oficina: ['caixa_madeira', 'caixa_ferramentas', 'balde', 'vassoura', 'caixa_papelao', 'extintor', 'cavalete', 'galao_combustivel', 'pneu', 'maleta_ferramentas'],
  loja: ['planta_vaso', 'lixeira', 'caixa_papelao', 'vassoura', 'extintor', 'vaso_flores', 'lixeira_coleta', 'vaso_jardim'],
  // V7.1: cômodos com os objetos novos da biblioteca (hospital, mercado, padaria, garagem…)
  hospital: ['cadeira_acompanhante', 'cilindro_oxigenio', 'carrinho_remedios', 'desfibrilador', 'andador', 'escadinha_hospital', 'mesa_refeicao_hospital', 'maca_transporte', 'cadeira_coleta', 'lixeira', 'planta_vaso', 'extintor'],
  clinica: ['balanca_medica', 'escadinha_hospital', 'cadeira_acompanhante', 'cilindro_oxigenio', 'cadeira_coleta', 'planta_vaso', 'lixeira', 'cabideiro', 'arquivo_aco', 'bebedouro'],
  laboratorio: ['cilindro_oxigenio', 'cadeira_coleta', 'carrinho_remedios', 'planta_vaso', 'lixeira', 'caixa_papelao', 'arquivo_aco', 'extintor', 'bebedouro'],
  mercado: ['cesta_compras', 'pilha_ofertas', 'placa_oferta', 'carrinho_plataforma', 'freezer_horizontal', 'expositor_doces', 'dispensador_granel', 'caixa_papelao', 'lixeira', 'extintor', 'vassoura'],
  farmacia: ['balanca_medica', 'cesta_compras', 'expositor_doces', 'placa_oferta', 'caixa_papelao', 'planta_vaso', 'lixeira', 'extintor'],
  padaria: ['expositor_paes', 'expositor_doces', 'balcao_frios', 'cesta_compras', 'placa_oferta', 'lixeira_cozinha', 'caixa_papelao', 'vassoura', 'planta_vaso'],
  garagem: ['estante_garagem', 'latas_tinta', 'cortador_grama', 'enrolador_mangueira', 'carrinho_plataforma', 'mesa_pingpong', 'caixa_ferramentas', 'pneu', 'galao_combustivel', 'balde', 'vassoura', 'caixa_papelao'],
  jogos: ['caixa_som', 'mesa_pingpong', 'tapete', 'puff', 'planta_vaso', 'luminaria_chao', 'pufe', 'cooler_bebidas'],
  quarto_crianca: ['caixa_presente', 'baloes_festa', 'tapete', 'cesto_roupa', 'puff', 'mochila', 'urso', 'planta_vaso', 'luminaria_chao'],
};
// V7.1: objetos novos que cada cômodo ganha além da lista dele (cômodos que já existiam)
const MAIS_COMODO_V71 = { lavanderia: ['tanque_lavar'], oficina: ['estante_garagem', 'latas_tinta', 'carrinho_plataforma'] };
// V7.1: o que vem antes no sorteio (para o cenário mostrar os objetos novos) — os 45 da biblioteca da V7.1
const NOVOS_V71 = new Set([
  'arco_baloes', 'baloes_festa', 'bandeirinhas', 'bandeja_docinhos', 'caixa_presente', 'caixa_som', 'cama_elastica', 'carrinho_pipoca', 'chapeu_festa', 'cooler_bebidas', 'mesa_festa', 'pula_pula',
  'andador', 'balanca_medica', 'cadeira_acompanhante', 'cadeira_coleta', 'carrinho_remedios', 'cilindro_oxigenio', 'desfibrilador', 'escadinha_hospital', 'maca_transporte', 'mesa_refeicao_hospital',
  'balanca_mercado', 'balcao_frios', 'carrinho_plataforma', 'cesta_compras', 'dispensador_granel', 'expositor_doces', 'expositor_paes', 'freezer_horizontal', 'pilha_ofertas', 'placa_oferta',
  'mesa_bar_plastico', 'cortador_grama', 'enrolador_mangueira', 'estante_garagem', 'latas_tinta', 'mesa_pingpong', 'piscina_plastico', 'tanque_lavar', 'rede_descanso',
]);
// V7.1: baixos mas de encostar na parede (freezer, carrinho de remédios, desfibrilador…), de frente para dentro
const ENCOSTA_V71 = new Set(['freezer_horizontal', 'carrinho_remedios', 'desfibrilador', 'enrolador_mangueira', 'expositor_doces', 'pilha_ofertas', 'cadeira_acompanhante']);
// V7: os cenários abertos também ganham objetos da biblioteca (só na versão 7; a V6 continua igual)
const EXTRAS_FORA_V7 = {
  urbano: ['lixeira_coleta', 'vaso_jardim', 'bebedouro_passaro'],
  rural: ['regador', 'casinha_cachorro', 'vaso_jardim', 'cavalete', 'churrasqueira'],
  praia: ['guarda_sol', 'cadeira_praia'],
  obra: ['cavalete', 'galao_combustivel', 'pneu', 'maleta_ferramentas', 'escada_dobravel', 'balde'],
};
// V7.1: objetos novos por cenário aberto (boteco na cidade, pipoqueiro no parque, quintal no campo, cooler na praia…)
const EXTRAS_FUNDO_V71 = {
  cidade: ['carrinho_pipoca', 'mesa_bar_plastico'], cidade_real: ['carrinho_pipoca'], centro: ['carrinho_pipoca', 'placa_oferta'], rua_comercial: ['placa_oferta', 'mesa_bar_plastico', 'carrinho_plataforma'],
  bairro: ['mesa_bar_plastico', 'enrolador_mangueira', 'cortador_grama', 'piscina_plastico', 'cama_elastica'], comunidade: ['mesa_bar_plastico', 'caixa_som', 'latas_tinta', 'bandeirinhas'],
  parque: ['carrinho_pipoca', 'baloes_festa', 'cooler_bebidas'], escola: ['carrinho_pipoca', 'bandeirinhas'], universidade: ['carrinho_pipoca', 'mesa_bar_plastico'],
  estacao_trem: ['carrinho_plataforma'], aeroporto: ['carrinho_plataforma'], porto: ['carrinho_plataforma'], industrial: ['carrinho_plataforma', 'latas_tinta'],
  campo: ['cortador_grama', 'enrolador_mangueira', 'piscina_plastico', 'rede_descanso', 'cama_elastica'], fazenda: ['tanque_lavar', 'enrolador_mangueira', 'rede_descanso', 'bandeirinhas'], plantacao: ['enrolador_mangueira'],
  praia: ['cooler_bebidas', 'mesa_bar_plastico', 'caixa_som', 'rede_descanso'], litoral: ['cooler_bebidas', 'mesa_bar_plastico', 'rede_descanso'],
  obra: ['latas_tinta', 'carrinho_plataforma'],
};
const COMODO_DO_FUNDO = {
  banheiro: 'banheiro', cozinha: 'cozinha', restaurante: 'cozinha', lavanderia: 'lavanderia',
  quarto: 'quarto', interior: 'sala', sala_de_estar: 'sala', apartamento: 'sala', estudio: 'sala',
  escritorio: 'trabalho', recepcao: 'trabalho', consultorio: 'clinica', hospital: 'hospital', laboratorio: 'laboratorio',
  sala_de_aula: 'escola', biblioteca: 'escola', auditorio: 'escola', oficina: 'oficina', garagem: 'garagem', fabrica: 'oficina',
  sala_de_jantar: 'sala', sala_de_jogos: 'jogos', quarto_casal: 'quarto', home_office: 'trabalho', consultorio_dentista: 'clinica', mercadinho: 'mercado',
  cozinha_restaurante: 'cozinha', loja_eletronicos: 'loja', sala_de_reuniao: 'trabalho', vestiario: 'banheiro', sala_de_servidores: 'trabalho', atelie_costura: 'loja',
  supermercado: 'mercado', farmacia: 'farmacia', loja_roupas: 'loja', shopping: 'loja', academia: 'loja', salao_beleza: 'loja', museu: 'loja', cinema: 'loja',
  padaria: 'padaria', quarto_crianca: 'quarto_crianca',
};
// V7 (7.1): tema do cenário; "novos" = objetos da biblioteca da V7.1 que entram primeiro no sorteio
export function temaV7(fundo, interno) {
  const base = TEMAS[interno ? 'interior' : TEMA_DO_FUNDO[fundo] || 'rural'];
  if (!base) return base;
  const novosDe = (itens) => itens.filter((id) => NOVOS_V71.has(id));
  if (!interno) {
    const extras = [...new Set([...(EXTRAS_FORA_V7[TEMA_DO_FUNDO[fundo] || 'rural'] || []), ...(EXTRAS_FUNDO_V71[fundo] || [])])].filter((id) => SCENERY[id]);
    if (!extras.length) return base;
    const novos = novosDe(extras);
    return { ...base, itens: [...base.itens, ...extras], novos, n: base.n + (novos.length ? 1 : 0) };
  }
  const comodo = COMODO_DO_FUNDO[fundo] || 'sala';
  const itens = [...new Set([...(COMODOS_V7[comodo] || []), ...(MAIS_COMODO_V71[comodo] || []), 'planta_vaso'])].filter((id) => SCENERY[id]);
  return { ...base, itens, novos: novosDe(itens), n: 9 };
}
const P = new THREE.Vector3();
const distSeg = (px, pz, ax, az, bx, bz) => { const dx = bx - ax; const dz = bz - az; const l2 = dx * dx + dz * dz || 1; const k = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)); return Math.hypot(px - (ax + dx * k), pz - (az + dz * k)); };

// ---- V7.1: ajudantes do detalhamento (só a versão 7 usa) ----
// saco embaralhado: cada objeto sai uma vez antes de repetir; os novos da V7.1 (até 3) vêm primeiro
function sacoDeItens(rnd, tema) {
  const embaralha = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const frente = embaralha(tema.novos || []).slice(0, tema.interno ? 3 : 2);
  let fila = [...frente, ...embaralha(tema.itens.filter((id) => !frente.includes(id)))];
  const tirar = () => { if (!fila.length) fila = embaralha(tema.itens); return fila.shift(); };
  tirar.devolve = (id) => { fila.push(id); };
  return tirar;
}
// pegada (retângulo alinhado aos eixos) do objeto girado em y e posto em (px, pz)
function pegadaGirada(caixa, px, pz, giro) {
  const c = Math.cos(giro); const s = Math.sin(giro); let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
  for (const lx of [caixa.min.x, caixa.max.x]) for (const lz of [caixa.min.z, caixa.max.z]) {
    const wx = px + lx * c + lz * s; const wz = pz - lx * s + lz * c;
    x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); z0 = Math.min(z0, wz); z1 = Math.max(z1, wz);
  }
  return { x0, x1, z0, z1 };
}
const dentroDasParedes = (r, dim) => { const L = (dim.L ?? 10) / 2 - 0.04; const Pp = (dim.P ?? 10) / 2 - 0.04; return r.x0 > -L && r.x1 < L && r.z0 > -Pp && r.z1 < Pp; };
// o cenário montado: malhas altas (móveis, árvores, casas, bancos, carros parados) e as portas (frente livre)
function cenarioMontado(ctx) {
  const g = ctx.scene?.children.find((x) => x.visible && x.name?.startsWith('fundo:'));
  const alvos = []; const portas = []; const aguas = [];
  if (!g) return { alvos, portas, aguas };
  g.updateMatrixWorld(true);
  // lago e rio ficam quase rentes ao chão (o raio de cima não acha): guarda à parte, qualquer toque = água
  g.traverseVisible((o) => { if (/^cenario:(lago|rio)$/.test(o.name)) o.traverse((m) => { if (m.isMesh) aguas.push(m); }); });
  g.traverseVisible((o) => {
    if (o.name === 'cenario:porta') { const p = new THREE.Vector3(0, 0, 0.6).applyMatrix4(o.matrixWorld); portas.push({ x: p.x, z: p.z, r: 0.9 }); }
    if (!o.isMesh) return;
    const geo = o.geometry; if (!geo.boundingBox) geo.computeBoundingBox();
    if (o.isInstancedMesh && geo.boundingBox.max.y - geo.boundingBox.min.y < 0.9) return; // grama, flores, pedrinhas
    alvos.push(o);
  });
  return { alvos, portas, aguas };
}
// raio de cima para baixo em 9 pontos da pegada: bateu em algo acima do chão (e do tapete) = ocupado
const RC = new THREE.Raycaster(); const BAIXO = new THREE.Vector3(0, -1, 0); const ORIG = new THREE.Vector3();
function bate(alvos, caixa, px, pz, giro, dentro, aguas = []) {
  if (!alvos.length && !aguas.length) return false;
  const topo = dentro ? 2.2 : 10; const piso = dentro ? 0.12 : 0.3;
  const c = Math.cos(giro); const s = Math.sin(giro);
  // objeto grande (mesa de pingue-pongue, casa) ganha mais raios para não passar por cima de um poste ou cerca fina
  const passos = (lado) => { const n = Math.min(7, Math.max(3, Math.ceil(lado) + 1)); return Array.from({ length: n }, (_, i) => 0.06 + (0.88 * i) / (n - 1)); };
  const sx = caixa.max.x - caixa.min.x; const sz = caixa.max.z - caixa.min.z;
  for (const u of passos(sx)) for (const w of passos(sz)) {
    const lx = caixa.min.x + sx * u; const lz = caixa.min.z + sz * w;
    RC.set(ORIG.set(px + lx * c + lz * s, topo, pz - lx * s + lz * c), BAIXO); RC.far = topo - piso;
    if (alvos.length && RC.intersectObjects(alvos, false).length) return true;
    if (aguas.length) { RC.far = topo + 0.5; if (RC.intersectObjects(aguas, false).length) return true; }
  }
  return false;
}
// caminhos e lugares da vida (engine/vida.js): calçada, faixa de carro, travessia, corredor, laço do parque, posto, banco, pasto, canteiro
function zonasDaVida(R) {
  const z = [];
  if (!R) return z;
  const linha = (pts, r, fecha = false) => { const l = pts || []; for (let i = 0; i + 1 < l.length + (fecha ? 1 : 0); i++) { const a = l[i]; const b = l[(i + 1) % l.length]; z.push({ seg: [a[0], a[1], b[0], b[1]], r }); } };
  for (const c of R.corredores || []) linha(c.pts, 0.6);
  for (const c of R.calcadas || []) linha(c.pts, (c.larg ?? 2) / 2 + 0.2);
  for (const f of R.faixas || []) linha(f.pts, 1.9);
  for (const t of R.travessias || []) linha([t.a, t.b], (t.larg ?? 2) / 2 + 0.2);
  for (const l of R.lacos || []) linha(l.pts, 1.0, true);
  for (const p of [...(R.postos || []), ...(R.assentos || []), ...(R.conversas || [])]) z.push({ x: p.x, z: p.z, r: 0.8 });
  for (const b of R.bancos || []) z.push({ x: b.x, z: b.z, r: 1.1 });
  for (const f of R.flores || []) z.push({ x: f.x, z: f.z, r: f.r ?? 1 });
  for (const p of R.pastos || []) z.push({ ret: [Math.min(p.x0, p.x1), Math.min(p.z0, p.z1), Math.max(p.x0, p.x1), Math.max(p.z0, p.z1)] });
  // praia: depois da calçada da orla é areia molhada e mar — nada de mesa ou cooler dentro d'água
  if (R.tipo === 'praia') { const orla = Math.min(-10, ...(R.calcadas || []).map((c) => Math.min(...c.pts.map((p) => p[1])))); z.push({ ret: [-1e4, -1e4, 1e4, orla] }); }
  return z;
}
// V7.1: chão que a câmera vê (retângulo [x0, z0, x1, z1]): raios pelos cantos e pelo meio do quadro até y = 0
function chaoNoQuadro(cam, longe) {
  let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
  const o = cam.position; const d = new THREE.Vector3();
  for (const u of [-1, 0, 1]) for (const v of [-1, -0.5, 0, 0.5, 1]) {
    d.set(u, v, 0.5).unproject(cam).sub(o).normalize();
    const t = d.y < -1e-3 ? Math.min(-o.y / d.y, longe) : longe; // acima do horizonte: corta na distância máxima
    const x = o.x + d.x * t; const z = o.z + d.z * t;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  return [x0, z0, x1, z1];
}
// V7.1: casa nova da biblioteca ao fundo de alguns cenários abertos (uma só, longe do assunto, sem cobrir o que já existe)
const CASA_FUNDO_V71 = {
  campo: 'casa_tabuas', fazenda: 'casa_tabuas', plantacao: 'casa_tabuas', comunidade: 'casa_tabuas',
  praia: 'casa_palafita', litoral: 'casa_palafita', obra: 'casa_em_obra', bairro: 'predinho',
};
const naVida = (zs, x, z, r) => zs.some((q) => (q.seg ? distSeg(x, z, ...q.seg) < q.r + r
  : q.ret ? x > q.ret[0] - r && x < q.ret[2] + r && z > q.ret[1] - r && z < q.ret[3] + r
    : Math.hypot(x - q.x, z - q.z) < q.r + r));

// V7 (colisão 7.2): pontos (a cada 0,5 m) do caminho de cada personagem que anda, já com a rota (ent.segs)
function caminhoAndadoV7(ents) {
  const r = [];
  for (const e of ents) {
    if (e.tipo !== 'personagem') continue;
    for (const s of e.segs || []) {
      if (!(s.len > 0.05)) continue;
      const n = Math.max(1, Math.ceil(s.len / 0.5));
      for (let k = 0; k <= n; k++) { const q = s.sp ? s.sp.em(k / n) : [s.a[0] + (s.b[0] - s.a[0]) * (k / n), 0, s.a[2] + (s.b[2] - s.a[2]) * (k / n)]; r.push([q[0], q[2]]); }
    }
  }
  return r;
}

export function criarDetalhes(cena, ctx, intensidade) {
  let atualizar = null; let pronto = false;
  return (t) => {
    if (!pronto) { pronto = true; atualizar = montar(cena, ctx, intensidade); }
    atualizar?.(t);
  };
}

function montar(cena, ctx, intensidade) {
  const fundo = ctx.fundoDe?.(cena.def) || 'campo';
  const interno = ctx.ehInterno?.(fundo);
  const tema = ctx.versao >= 7 ? temaV7(fundo, interno) : TEMAS[interno ? 'interior' : TEMA_DO_FUNDO[fundo] || 'rural'];
  if (!tema || intensidade <= 0) return null;
  const k = intensidade * (ctx.perfil?.detalhe ?? 1);
  const rnd = semente(4242 + Math.round((cena.def.inicio || 0) * 10));
  const grp = new THREE.Group(); grp.name = 'detalhes'; cena.grp.add(grp);

  // ---- composição: zonas proibidas ----
  const ents = Object.values(cena.ents);
  const zonas = ents.map((e) => ({ x: e.pos0[0], z: e.pos0[2], r: Math.max(e.tamanho[0], e.tamanho[2]) / 2 + 1.6 }));
  for (const e of ents) for (const m of e.def.movimentos || []) if (Array.isArray(m.para)) zonas.push({ x: m.para[0], z: m.para.length === 3 ? m.para[2] : m.para[1], r: 1.6 });
  // V7 (engine/caminhos.js, colisão 7.2): nada no caminho de quem anda (a rota já desviou dos móveis)
  const trilhaV7 = ctx.versao >= 7 ? caminhoAndadoV7(ents) : [];
  for (const [x, z] of trilhaV7) zonas.push({ x, z, r: 0.9 });
  const cams = [];
  for (const tt of [cena.def.inicio + 0.05, (cena.def.inicio + cena.def.fim) / 2, cena.def.fim - 0.05]) { try { cams.push(ctx.cameraEm(cena, tt)); } catch { /* sem câmera */ } }
  const corredor = (x, z, folga) => cams.some((c) => distSeg(x, z, c.pos.x, c.pos.z, c.look.x, c.look.z) < folga);
  // V7.1: o mesmo corredor, mas só o que fica antes do alvo (entre a câmera e o assunto)
  const corredorAntes = (x, z, folga) => cams.some((c) => {
    const dx = c.look.x - c.pos.x; const dz = c.look.z - c.pos.z; const k = ((x - c.pos.x) * dx + (z - c.pos.z) * dz) / (dx * dx + dz * dz || 1);
    return k < 0.9 && distSeg(x, z, c.pos.x, c.pos.z, c.look.x, c.look.z) < folga;
  });
  // "não fica na frente do assunto": projeta no quadro do meio da cena
  const cam = new THREE.PerspectiveCamera(cams[1]?.fov ?? 38, ctx.aspecto || 9 / 16, ctx.versao>=7?.015:.5, 900);
  if (cams[1]) { cam.position.copy(cams[1].pos); cam.lookAt(cams[1].look); cam.updateMatrixWorld(); }
  const alvo = cams[1] ? cams[1].look.clone().project(cam) : null;
  const distAlvo = cams[1] ? cams[1].pos.distanceTo(cams[1].look) : 0;
  const tapa = (x, z, h) => {
    if (!cams[1]) return false;
    P.set(x, h * 0.5, z); const d = cams[1].pos.distanceTo(P); if (d > distAlvo) return false;
    P.project(cam); return Math.abs(P.x - alvo.x) < 0.45 && Math.abs(P.y - alvo.y) < 0.55 && P.z < 1;
  };
  const centro = ents.length ? [ents.reduce((s, e) => s + e.pos0[0], 0) / ents.length, ents.reduce((s, e) => s + e.pos0[2], 0) / ents.length] : [0, 0];
  const evitar = [...zonas];
  if(ctx.versao>=7) for(const c of cams) evitar.push({x:c.pos.x,z:c.pos.z,r:3.5});
  for (const c of cams) for (let i = 0; i <= 6; i++) { const u = i / 6; evitar.push({ x: c.pos.x + (c.look.x - c.pos.x) * u, z: c.pos.z + (c.look.z - c.pos.z) * u, r: 1.8 }); }

  // ---- objetos secundários (em anel, fora do caminho) ----
  const secundarios = [];
  const v7 = ctx.versao >= 7;
  const dim = ctx.dimAtual?.();
  const raioMax = tema.interno ? Math.max(2.5, Math.min((dim?.L ?? 10), (dim?.P ?? 10)) / 2 - 0.9) : 24;
  const v7Dentro = v7 && tema.interno && dim;
  // V7.1: cômodo cheio de móveis recusa muito ponto, então sorteia mais pontos (a quantidade final é a mesma)
  const pontos = espalhar(rnd, Math.round(tema.n * k * (v7Dentro ? 3 : 1.6)), { centro, raio: raioMax, raioMin: tema.interno ? 1.8 : 4 }, { evitar, distMin: tema.interno ? 1.6 : 3 });
  let n = 0; const alvoN = Math.round(tema.n * k);
  // V7.1: primeiro os pontos que aparecem no quadro (o vídeo é vertical: o que fica fora do quadro não enche o cenário)
  if (v7 && cams[1]) {
    const noQuadro = (x, z) => { P.set(x, 0.4, z).project(cam); return Math.abs(P.x) < 0.92 && Math.abs(P.y) < 0.92 && P.z < 1 ? 1 : 0; };
    const vis = new Map(pontos.map((p) => [p, noQuadro(p[0], p[1])]));
    pontos.sort((a, b) => vis.get(b) - vis.get(a));
  }
  const ocupados = v7Dentro ? [...(ctx.pegadasAtuais?.() || [])] : [];
  // V7.1: sorteio sem repetir (com os objetos novos da V7.1 na frente) e nada em cima do que o cenário já tem
  // (móvel, árvore, casa, banco, porta) nem nos caminhos da vida (calçada, faixa de carro, corredor, posto, pasto)
  const saco = v7 ? sacoDeItens(rnd, tema) : null;
  const montado = v7 ? cenarioMontado(ctx) : null;
  const vida = v7 ? zonasDaVida(ctx.layoutAtual?.()) : [];
  const colocados = []; // V7.1 (aberto): pegada (círculo) de cada objeto já posto
  // V7: objeto alto (estante, arquivo, luminária…) vai para a parede de trás ou do lado mais perto, de frente para dentro
  const encostar = (x, z, h, cx, forca = false) => {
    if (h < 1.2 && !forca) return { pos: [x, z], giro: null };
    const L = dim.L ?? 10; const Pp = dim.P ?? 10; const prof = (cx.max.z - cx.min.z) / 2 + 0.06;
    // V7.1: a parede de trás vale um pouco mais (é a que aparece no quadro vertical)
    const op = [[Math.abs(z + Pp / 2) * 0.7, [x, -Pp / 2 + prof], 0], [Math.abs(x + L / 2), [-L / 2 + prof, z], Math.PI / 2], [Math.abs(x - L / 2), [L / 2 - prof, z], -Math.PI / 2]];
    op.sort((a, b) => a[0] - b[0]);
    return { pos: op[0][1], giro: op[0][2] };
  };
  // V7.1: silhueta do assunto no quadro (nos 3 instantes da câmera; cada personagem/objeto, onde começa e para onde
  // vai): objeto de detalhe não encosta nela nem logo atrás (no plano fechado, um balde "colado" na mão parece erro)
  const camsQ = v7 ? cams.map((c) => { const q = new THREE.PerspectiveCamera(c.fov ?? 38, ctx.aspecto || 9 / 16, ctx.versao>=7?.015:.5, 900); q.position.copy(c.pos); q.lookAt(c.look); q.updateMatrixWorld(); return q; }) : [];
  const retQuadro = (pts, qc) => {
    let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
    for (const [x, y, z] of pts) { P.set(x, y, z).project(qc); if (P.z >= 1) return null; x0 = Math.min(x0, P.x); x1 = Math.max(x1, P.x); y0 = Math.min(y0, P.y); y1 = Math.max(y1, P.y); }
    return { x0, x1, y0, y1 };
  };
  const caixaPts = (x0, y0, z0, x1, y1, z1) => [[x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0], [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1]];
  const silhuetas = camsQ.map(() => []);
  for (const e of v7 ? ents : []) {
    // personagem: os braços (apontar, acenar) passam da caixa do corpo
    const [w0, hh, d0] = e.tamanho; const w = e.tipo === 'personagem' ? Math.max(w0, 1.7) : w0; const d = e.tipo === 'personagem' ? Math.max(d0, 1.7) : d0;
    const y0 = e.pos0[1] || 0;
    const lugares = [[e.pos0[0], e.pos0[2]]];
    for (const m of e.def.movimentos || []) if (Array.isArray(m.para)) lugares.push([m.para[0], m.para.length === 3 ? m.para[2] : m.para[1]]);
    for (const [ex, ez] of lugares) camsQ.forEach((qc, i) => {
      const r = retQuadro(caixaPts(ex - w / 2, y0, ez - d / 2, ex + w / 2, y0 + hh, ez + d / 2), qc);
      if (r) silhuetas[i].push({ ...r, prof: Math.hypot(ex - qc.position.x, ez - qc.position.z) + Math.max(w, d) / 2 });
    });
  }
  const colaNaSilhueta = (caixa, px, pz, giro, atras = 1.5) => {
    const c = Math.cos(giro); const s = Math.sin(giro); const pts = [];
    for (const lx of [caixa.min.x, caixa.max.x]) for (const lz of [caixa.min.z, caixa.max.z]) for (const ly of [caixa.min.y, caixa.max.y]) pts.push([px + lx * c + lz * s, ly, pz - lx * s + lz * c]);
    const meio = Math.hypot(caixa.max.x - caixa.min.x, caixa.max.z - caixa.min.z) / 2; const m = 0.05;
    return camsQ.some((qc, i) => {
      if (!silhuetas[i].length) return false;
      const r = retQuadro(pts, qc); if (!r) return false;
      // só conta o que está na frente ou até "atras" m atrás do assunto (mais longe já é fundo, que é bom ter atrás dele)
      const prof = Math.hypot(px - qc.position.x, pz - qc.position.z) - meio;
      return silhuetas[i].some((q) => prof < q.prof + atras && r.x0 < q.x1 + m && r.x1 > q.x0 - m && r.y0 < q.y1 + m && r.y1 > q.y0 - m);
    });
  };
  // V7.1: chão ocupado pelo assunto (onde começa e para onde vai), para o que encosta na parede atrás dele
  const pes = [];
  for (const e of ents) {
    const w = Math.max(e.tamanho[0], e.tamanho[2]) / 2;
    for (const [ex, ez] of [[e.pos0[0], e.pos0[2]], ...(e.def.movimentos || []).filter((m) => Array.isArray(m.para)).map((m) => [m.para[0], m.para.length === 3 ? m.para[2] : m.para[1]])]) pes.push({ x0: ex - w, x1: ex + w, z0: ez - w, z1: ez + w });
  }
  for (const [x, z] of trilhaV7) pes.push({ x0: x - 0.45, x1: x + 0.45, z0: z - 0.45, z1: z + 0.45 }); // V7: o caminho também
  // põe um objeto no ponto (x, z); devolve false se não coube ali
  const tentar = (x, z, asset) => {
    let o; try { o = makeScenery(asset, tema.cor && asset === 'pedregulho' ? { cor: tema.cor } : {}); } catch { return false; }
    const caixa = new THREE.Box3().setFromObject(o); const h = caixa.max.y - caixa.min.y;
    // V7.1: o tamanho conta (mesa de bar, piscina e maca precisam de mais folga que um balde); objeto pequeno fica igual
    const raio = v7 ? Math.hypot(caixa.max.x - caixa.min.x, caixa.max.z - caixa.min.z) / 2 : 0;
    const folga = Math.max(0, raio - 0.5);
    // V7.1: no cômodo, o que vai encostar na parede é conferido onde fica de verdade (lá embaixo), não no ponto sorteado
    const vaiEncostar = v7Dentro && (h >= 1.2 || ENCOSTA_V71.has(asset));
    if (!vaiEncostar && (corredor(x, z, 1.6 + folga) || tapa(x, z, h))) return false;
    if (v7 && !vaiEncostar && (folga > 0 && zonas.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + folga))) return false;
    let px = x; let pz = z; let giro = rnd() * Math.PI * 2;
    if (v7Dentro) { // V7: nada em cima dos móveis do cômodo; o que é alto encosta na parede, de frente para dentro
      const enc = encostar(x, z, h, caixa, ENCOSTA_V71.has(asset));
      if (!enc) return false;
      [px, pz] = enc.pos; if (enc.giro !== null) giro = enc.giro;
      const ret = pegadaGirada(caixa, px, pz, giro); // V7.1: pegada exata do objeto já girado
      if (ocupados.some((b) => ret.x0 < b.x1 + 0.15 && ret.x1 > b.x0 - 0.15 && ret.z0 < b.z1 + 0.15 && ret.z1 > b.z0 - 0.15)) return false;
      if (!dentroDasParedes(ret, dim)) return false; // V7.1: nada atravessando a parede
      // V7.1: confere de novo já encostado (só o trecho câmera → assunto: na parede ATRÁS do assunto é fundo, e é bom)
      if (vaiEncostar && (corredorAntes(px, pz, 1.6 + folga) || tapa(px, pz, h))) return false;
      // atrás do assunto pode, mas sem encostar nele (nem onde ele vai parar)
      if (pes.some((b) => ret.x0 < b.x1 + 0.3 && ret.x1 > b.x0 - 0.3 && ret.z0 < b.z1 + 0.3 && ret.z1 > b.z0 - 0.3)) return false;
      if (naVida(vida, px, pz, raio) || montado.portas.some((q) => Math.hypot(px - q.x, pz - q.z) < q.r + raio) || bate(montado.alvos, caixa, px, pz, giro, true, montado.aguas)) return false;
      if (colaNaSilhueta(caixa, px, pz, giro, enc.giro === null ? 1.5 : 0.5)) return false; // encostado na parede é fundo: pode ficar logo atrás
      ocupados.push(ret);
    } else if (v7) { // V7.1 (aberto, e cômodo sem medida): fora dos caminhos, longe dos outros objetos e sem atravessar o cenário
      if (naVida(vida, px, pz, raio) || colocados.some((q) => Math.hypot(px - q.x, pz - q.z) < q.r + raio + 0.2)) return false;
      if (bate(montado.alvos, caixa, px, pz, giro, tema.interno, montado.aguas) || colaNaSilhueta(caixa, px, pz, giro)) return false;
      colocados.push({ x: px, z: pz, r: raio });
    }
    if (ctx.lotes && assetParado(o)) fundirEstatico(o, { chave: `${asset}|det` });
    o.position.set(px, 0, pz); o.rotation.y = giro;
    o.userData.secundario = true;
    grp.add(o); secundarios.push(o); n++;
    return true;
  };
  // V7.1: o que não coube neste ponto volta para o fim do saco e o ponto tenta o próximo (até 3)
  const doSaco = (x, z) => { for (let i = 0; i < 3; i++) { const asset = saco(); if (tentar(x, z, asset)) return true; saco.devolve(asset); } return false; };
  // V7.1: primeiro uns poucos objetos DENTRO do quadro (dos lados e atrás do assunto): no plano fechado do vídeo vertical
  // quase todo o anel fica fora da tela. Pontos sorteados no chão que a câmera do meio da cena vê (semente própria,
  // então o anel abaixo continua o mesmo); as mesmas regras de sempre (corredor, não tapar, móveis, paredes, caminhos).
  if (saco && cams[1]) {
    const L = dim?.L ?? 10; const Pp = dim?.P ?? 10;
    // aberto: até 12 m do assunto (mais longe o objeto fica miúdo no quadro e só polui o horizonte)
    const rq = v7Dentro ? 0 : Math.min(raioMax, 12);
    const lim = v7Dentro ? [-L / 2, -Pp / 2, L / 2, Pp / 2] : [centro[0] - rq, centro[1] - rq, centro[0] + rq, centro[1] + rq];
    const a = chaoNoQuadro(cam, tema.interno ? 30 : 45);
    const area = [Math.max(a[0], lim[0]), Math.max(a[1], lim[1]), Math.min(a[2], lim[2]), Math.min(a[3], lim[3])];
    const noQuadro = (x, z) => { P.set(x, 0.3, z).project(cam); return Math.abs(P.x) < 0.86 && Math.abs(P.y) < 0.86 && P.z < 1; };
    if (area[2] > area[0] && area[3] > area[1]) {
      const rndQ = semente(4343 + Math.round((cena.def.inicio || 0) * 10));
      // folga menor em volta do assunto: o que é alto vai para a parede, e o resto ainda passa pela silhueta no quadro
      const perto = zonas.map((q) => ({ ...q, r: Math.max(0.9, q.r - 0.8) }));
      const noChao = espalhar(rndQ, 12, area, { evitar: perto, distMin: tema.interno ? 1.2 : 2.5, aceita: noQuadro });
      // cômodo: também o pé das paredes que aparecem no quadro (câmera baixa vê pouco chão e muita parede atrás)
      if (v7Dentro) {
        // (perto do assunto pode: quem decide é a pegada dele no chão e a silhueta, dentro de tentar)
        const longe = (x, z) => !noChao.some((p) => Math.hypot(x - p[0], z - p[1]) < 1.2);
        const pe = [];
        for (let i = 1; i < 12; i++) {
          const u = i / 12;
          for (const [x, z] of [[-L / 2 + L * u, -Pp / 2 + 0.6], [-L / 2 + 0.6, -Pp / 2 + Pp * u], [L / 2 - 0.6, -Pp / 2 + Pp * u]]) {
            P.set(x, 0.8, z).project(cam);
            if (Math.abs(P.x) < 0.86 && Math.abs(P.y) < 0.86 && P.z < 1 && longe(x, z)) pe.push([x, z]);
          }
        }
        for (let i = pe.length - 1; i > 0; i--) { const j = Math.floor(rndQ() * (i + 1)); [pe[i], pe[j]] = [pe[j], pe[i]]; }
        noChao.push(...pe.slice(0, 8));
      }
      // nada em primeiro plano: entre a câmera e o assunto o objeto fica enorme e tapa a cena (moita na frente do mascote)
      const atras = (x, z) => cams.every((c) => Math.hypot(x - c.pos.x, z - c.pos.z) >= 0.8 * Math.hypot(c.look.x - c.pos.x, c.look.z - c.pos.z));
      const maxQ = Math.min(alvoN, tema.interno ? 3 : 4);
      for (const [x, z] of noChao) { if (n >= maxQ) break; if (atras(x, z)) doSaco(x, z); }
    }
  }
  for (const [x, z] of pontos) {
    if (n >= alvoN) break;
    if (!saco) { tentar(x, z, tema.itens[Math.floor(rnd() * tema.itens.length)]); continue; }
    doSaco(x, z);
  }
  // ---- V7.1: uma casa nova da biblioteca ao fundo (casa de tábuas no campo, palafita na praia, casa em obra…) ----
  const casaId = v7 && !tema.interno ? CASA_FUNDO_V71[fundo] : null;
  if (casaId && SCENERY[casaId]) {
    const rndC = semente(4444 + Math.round((cena.def.inicio || 0) * 10));
    const cand = espalhar(rndC, 14, { centro, raio: 30, raioMin: 15 }, { evitar, distMin: 4 });
    // primeiro onde aparece na beira do quadro (no meio ela taparia o fundo atrás do assunto)
    const nota = (x, z) => { P.set(x, 2, z).project(cam); const ax = Math.abs(P.x); return !cams[1] || P.z >= 1 || Math.abs(P.y) > 1 ? 0 : ax > 0.3 && ax < 1.05 ? 2 : ax <= 0.3 ? 1 : 0; };
    const notas = new Map(cand.map((p) => [p, nota(p[0], p[1])]));
    cand.sort((p, q) => notas.get(q) - notas.get(p));
    for (const [x, z] of cand) {
      let o; try { o = makeScenery(casaId, {}); } catch { break; }
      const caixa = new THREE.Box3().setFromObject(o); const h = caixa.max.y - caixa.min.y;
      const raio = Math.hypot(caixa.max.x - caixa.min.x, caixa.max.z - caixa.min.z) / 2;
      const giro = Math.atan2(centro[0] - x, centro[1] - z); // de frente para o assunto
      if (corredor(x, z, 1.6 + raio) || tapa(x, z, h) || zonas.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + raio)) continue;
      if (cams.some((c) => Math.hypot(x - c.pos.x, z - c.pos.z) < raio + 4)) continue;
      if (naVida(vida, x, z, raio) || colocados.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + raio + 0.5)) continue;
      if (colaNaSilhueta(caixa, x, z, giro) || bate(montado.alvos, caixa, x, z, giro, false, montado.aguas)) continue;
      if (ctx.lotes && assetParado(o)) fundirEstatico(o, { chave: `${casaId}|det` });
      o.position.set(x, 0, z); o.rotation.y = giro; o.userData.secundario = true;
      grp.add(o); colocados.push({ x, z, r: raio }); // fora do LOD: casa que some e volta com a câmera chama atenção
      ctx.contagemDetalhes = (ctx.contagemDetalhes || 0) + 1;
      break;
    }
  }
  if(v7 && cena.def.objetos?.some(o=>o.asset==='titulo_arco')) {
    for(const c of cams) evitar.push({x:c.look.x,z:c.look.z,r:11});
  }
  // ---- vegetação rasteira do bioma (instanciada) ----
  // V6: em manchas, mais densa perto da câmera, e o vento anda mesmo em cenário sem árvores (animarVeg)
  const v6 = ctx.versao >= 6; const animarVeg = [];
  if (tema.bioma && tema.chao && !ctx.layoutAtual?.()?.semRasteira) { // V7.2: a cidade de verdade é asfalto e calçada (engine/cidade_real.js)
    const r = vegetar(grp, { animar: v6 ? animarVeg : ctx.animarDetalhe || [], v6 }, { bioma: tema.bioma, area: [centro[0] - 26, centro[1] - 30, centro[0] + 26, centro[1] + 12], evitar, densidade: k, arvores: 0, chao: tema.chao, semente: 4300 + Math.round((cena.def.inicio || 0) * 10), ...(v6 && cams[1] ? { foco: [cams[1].pos.x, cams[1].pos.z] } : {}) });
    for (const m of r.malhas) { m.userData.secundario = true; m.castShadow = false; }
  }
  // ---- luz ambiente noturna em cenários urbanos (só se o perfil aguenta) ----
  const luzes = [];
  if (!tema.interno && TEMA_DO_FUNDO[fundo] === 'urbano' && ctx.perfil && ctx.perfil.nome !== 'economico') {
    for (const [x, z] of [[centro[0] - 7, centro[1] - 5], [centro[0] + 8, centro[1] - 6]]) { const l = new THREE.PointLight('#ffd9a0', 0, 18, 1.6); l.position.set(x, 4.2, z); grp.add(l); luzes.push(l); }
  }
  ctx.contagemDetalhes = (ctx.contagemDetalhes || 0) + secundarios.length;

  const limiteBase = 45 * (ctx.perfil?.lodDist ?? 1);
  return (t) => {
    const c = ctx.cameraEm(cena, t).pos;
    const nivel = ctx.nivel?.() ?? 0;
    const lim = nivel >= 1 ? limiteBase * 0.55 : limiteBase;
    for (const o of secundarios) o.visible = o.position.distanceTo(c) < lim;
    const noite = ctx.noiteAtual?.() ?? 0;
    for (const l of luzes) l.intensity = noite > 0.3 && nivel < 3 ? 6 * noite : 0;
    for (const f of animarVeg) f(t);
  };
}
