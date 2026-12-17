// Diretor de cenas (V4): regras LOCAIS (sem IA) que leem a fala de cada cena e completam o que o storyboard não definiu.
//   - assunto → objetos do catálogo (o principal entra "pop" no instante em que a palavra é dita)
//   - composição → posições livres ao redor de quem está em cena, sem sobrepor ninguém
//   - verbos → gestos do narrador sincronizados com a palavra (camada por cima da fala: não duplica clips)
//   - emoção da frase → expressão do rosto (sem perder a sincronia labial) e postura do corpo
//   - câmera → plano e ângulo pelo papel da cena (abertura, explicação, detalhe, conclusão)
//   - transições → contínua no mesmo cenário, zoom quando o cenário muda; nunca cena vazia
// O que foi escrito à mão sempre vence. Desligue com "diretor": false (vídeo ou cena).

import * as THREE from 'three';
import { SCENERY, CLIPS, PRESETS, makeScenery, sceneryBox } from '../assets/index.js';
import { DIM_V5 } from './interiores_v5.js';
import { DIM_V7 } from './interiores_v7.js';

// tamanho real de cada objeto (medido uma vez e guardado)
const TAM = new Map();
function tamanhoAsset(id) {
  if (!TAM.has(id)) { let m = 1; try { const s = sceneryBox(makeScenery(id)).getSize(new THREE.Vector3()); m = Math.max(s.x, s.y, s.z); } catch { /* sem tamanho */ } TAM.set(id, m); }
  return TAM.get(id);
}

const sem = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// palavras que coincidem com nomes de objetos mas quase nunca querem dizer o objeto
const IGNORAR = new Set(['forma', 'tubo', 'monte', 'porta', 'quadro', 'chave', 'caixa', 'mesa', 'banco', 'tanque', 'pilha', 'planta', 'nuvem', 'fruta', 'chao', 'rua', 'casa', 'agua', 'luz', 'sol', 'lua', 'raizes', 'osso', 'mola', 'cone', 'prato', 'copo', 'celula', 'poca', 'toco', 'pao']);
// sinônimos e formas comuns na fala → asset
export const SINONIMOS = {
  sangue: 'vaso_sanguineo', veia: 'vaso_sanguineo', arteria: 'vaso_sanguineo', coracao: 'coracao', pulmoes: 'pulmao', cerebro: 'cerebro', estomago: 'estomago', intestino: 'intestino', dente: 'dente', dentes: 'dente', olho: 'olho', olhos: 'olho', esqueleto: 'esqueleto', musculo: 'musculo_braco', musculos: 'musculo_braco', neuronio: 'neuronio', neuronios: 'neuronio', dna: 'dna', celulas: 'celula', bacteria: 'placa_petri', bacterias: 'placa_petri',
  planeta: 'planeta', planetas: 'planeta', foguete: 'foguete', satelite: 'satelite', cometa: 'cometa', asteroide: 'asteroide', meteoro: 'meteoro', telescopio: 'telescopio',
  chuva: 'nuvem_chuva', nuvens: 'nuvem', vulcao: 'vulcao', cachoeira: 'cachoeira', geiser: 'geiser', cristal: 'aglomerado_cristais', cristais: 'aglomerado_cristais', iceberg: 'iceberg', gelo: 'iceberg', montanha: 'montanha_neve', arco: 'arco_iris', 'arco-iris': 'arco_iris',
  maca: 'maca', macas: 'maca', banana: 'banana', bananas: 'banana', laranja: 'laranja', uva: 'uva', uvas: 'uva', morango: 'morango', melancia: 'melancia', abacaxi: 'abacaxi', tomate: 'tomate', cenoura: 'cenoura', batata: 'batata', milho: 'milho', ovo: 'ovo', ovos: 'ovo',
  leite: 'caixa_leite', cafe: 'xicara_cafe', suco: 'copo_suco', refrigerante: 'lata_refri', pizza: 'pizza', hamburguer: 'hamburguer', sanduiche: 'sanduiche', sorvete: 'sorvete_casquinha', chocolate: 'chocolate', bolo: 'bolo', arroz: 'saco_arroz', macarrao: 'pacote_macarrao', cereal: 'caixa_cereal', biscoito: 'pacote_biscoito',
  celular: 'celular', computador: 'computador', notebook: 'notebook', internet: 'roteador', wifi: 'roteador', robo: 'robo_humanoide', robos: 'robo_humanoide', chip: 'chip', processador: 'chip', bateria: 'bateria_grande', pilhas: 'bateria_grande', motor: 'motor_combustao', engrenagem: 'caixa_engrenagens', engrenagens: 'caixa_engrenagens', lampada: 'lampada_led', servidor: 'rack_servidores', servidores: 'rack_servidores', drone: 'drone', turbina: 'turbina_jato',
  tijolo: 'tijolo', tijolos: 'pilha_tijolos', cimento: 'saco_cimento', concreto: 'betoneira', predio: 'predio_residencial', ponte: 'ponte_arco', guindaste: 'guindaste', escavadeira: 'escavadeira', andaime: 'andaime', viga: 'viga_concreto', pilar: 'pilar', telhado: 'telhado', janela: 'janela',
  carro: 'carro_sedan', carros: 'carro_sedan', onibus: 'onibus', bicicleta: 'bicicleta', moto: 'moto', aviao: 'aviao', navio: 'navio_cargueiro', barco: 'barco', trem: 'trem', caminhao: 'caminhao_bau', helicoptero: 'helicoptero', submarino: 'submarino', patinete: 'patinete', skate: 'skate', balao: 'balao',
  cachorro: 'cachorro', cachorros: 'cachorro', gato: 'gato', gatos: 'gato', vaca: 'vaca', vacas: 'vaca', galinha: 'galinha', porco: 'porco', cavalo: 'cavalo', peixe: 'peixe', peixes: 'peixe', abelha: 'abelha', abelhas: 'abelha', borboleta: 'borboleta', formiga: 'formiga', formigas: 'formiga', tubarao: 'tubarao', baleia: 'baleia', golfinho: 'golfinho', leao: 'leao', elefante: 'elefante', girafa: 'girafa', macaco: 'macaco', tartaruga: 'tartaruga', sapo: 'sapo', cobra: 'cobra', pinguim: 'pinguim', coruja: 'coruja', mosquito: 'mosquito', aranha: 'aranha', polvo: 'polvo', joaninha: 'joaninha', minhoca: 'minhoca', zebra: 'zebra', camelo: 'camelo', panda: 'panda', jacare: 'jacare', dinossauro: 'dinossauro_rex',
  pao: 'pao_frances', paes: 'pao_frances', trigo: 'pe_trigo', moinho: 'cata_vento', fermento: 'placa_petri', levedura: 'placa_petri', farinha: 'saco_arroz', forno: 'forno', padaria: 'pao_forma',
  arvore: 'arvore', arvores: 'arvore', flor: 'flor', flores: 'flor', girassol: 'girassol', cacto: 'cacto', semente: 'pe_milho', sementes: 'pe_milho', horta: 'horta', coqueiro: 'coqueiro', bananeira: 'bananeira',
  microscopio: 'microscopio', ima: 'ima', termometro: 'termometro', bequer: 'bequer', atomo: 'atomo', molecula: 'molecula', moleculas: 'molecula', circuito: 'circuito', alavanca: 'alavanca', polia: 'polia', prisma: 'prisma', balanca: 'balanca',
  extintor: 'extintor', martelo: 'martelo', capacete: 'capacete_seguranca', geladeira: 'geladeira', fogao: 'fogao', microondas: 'micro_ondas', 'micro-ondas': 'micro_ondas', televisao: 'tv', sofa: 'sofa', cama: 'cama', chuveiro: 'chuveiro', painel: 'painel_solar', 'painel solar': 'painel_solar', 'energia solar': 'painel_solar', 'turbina eolica': 'turbina_eolica', 'energia eolica': 'turbina_eolica', 'caixa d agua': 'caixa_dagua',
};
// verbos → gesto do narrador (camada por cima da fala)
const VERBOS = [
  [['olha', 'olhe', 'veja', 'repare', 'observe'], 'point', ['armR', 'head']], [['mostra', 'mostrar', 'aqui esta', 'apresento'], 'present', ['arms', 'torso']],
  [['pensa', 'pense', 'imagine', 'imagina'], 'think', ['arms']], [['explica', 'explicar', 'funciona assim', 'o segredo'], 'explain', ['arms']],
  [['come', 'comer', 'comendo'], 'eat', ['armR']], [['bebe', 'beber', 'bebendo', 'tomar'], 'drink', ['armR']], [['le', 'ler', 'lendo', 'leitura'], 'read_book', ['arms', 'head']],
  [['digita', 'digitar', 'programar'], 'type_stand', ['arms']], [['liga', 'ligar', 'telefona'], 'phone', ['armR', 'head']], [['celular', 'mensagem', 'redes sociais'], 'text', ['arms', 'head']],
  [['foto', 'fotografar', 'selfie'], 'selfie', ['armR', 'head']], [['comemora', 'comemorar', 'parabens', 'conseguiu', 'deu certo', 'funcionou'], 'cheer', null],
  [['aplaude', 'aplausos', 'palmas'], 'clap', ['arms']], [['tchau', 'ola', 'oi', 'acena'], 'wave', ['armR']], [['cuidado', 'pare', 'atencao'], 'stop_sign', ['armR']],
  [['pula', 'pular', 'salta'], 'jump_high', null], [['danca', 'dancar'], 'dance', null], [['medir', 'mede', 'metros', 'tamanho'], 'measure', ['arms']],
  [['boceja', 'sono'], 'yawn', ['armR', 'head']], [['frio', 'congelando'], 'shiver', ['arms', 'torso']], [['coça', 'coca a cabeca', 'confuso'], 'scratch_head', ['armR']],
  [['espera', 'esperar', 'atrasado'], 'check_watch', ['armL', 'head']], [['joinha', 'beleza', 'certinho', 'perfeito'], 'thumbs_up', ['armR']],
];
// emoção da frase → expressão (rosto) e postura (corpo)
const EMOCOES = [
  [['parabens', 'conseguiu', 'deu certo', 'funcionou', 'vitoria', 'perfeito'], 'excited', 'empolgado'],
  [['erro', 'errado', 'errou', 'problema', 'cuidado', 'perigo', 'risco'], 'worried', 'preocupado'],
  [['nojo', 'nojento', 'fedor', 'fede', 'cheiro ruim', 'podre'], 'disgusted', 'nojo'],
  [['medo', 'assustador', 'assusta', 'terrivel'], 'scared', 'medo'],
  [['triste', 'morreu', 'perdeu', 'acabou', 'infelizmente'], 'sad', 'triste'],
  [['raiva', 'irritado', 'bravo', 'absurdo'], 'angry', 'raiva'],
  [['ufa', 'finalmente', 'aliviado', 'alivio'], 'relieved', 'alivio'],
  [['uau', 'incrivel', 'impressionante', 'surpreendente', 'acredita', 'nossa'], 'surprised', 'surpreso'],
  [['mentira', 'golpe', 'desconfie', 'duvido', 'mito'], 'suspicious', 'desconfiado'],
  [['atencao', 'foco', 'concentra', 'calcule', 'calcular'], 'focused', 'concentrado'],
  [['cansado', 'exausto', 'sono'], 'tired', 'sono'],
  [['hmm', 'talvez', 'nao sei', 'duvida'], 'doubtful', 'duvida'],
  [['por que', 'sera que', 'como sera', 'voce sabia', 'curioso', 'curiosidade'], 'curious', 'curioso'],
];
const VAGAS = [[0.2, -1.6], [2.4, -0.8], [-2.4, -0.8], [3.6, -3.4], [-3.6, -3.4], [0, -4.5]];

function indiceObjetos() {
  const idx = new Map();
  for (const id of Object.keys(SCENERY)) {
    if (IGNORAR.has(id)) continue;
    idx.set(id.replace(/_/g, ' '), id);
  }
  for (const [k, v] of Object.entries(SINONIMOS)) if (SCENERY[v]) idx.set(k, v);
  return idx;
}
let IDX = null;
const temPalavra = (t, p) => new RegExp(`(^|[^a-z])${p.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}([^a-z]|$)`).test(t);

// devolve [{ asset, termo, pos (índice no texto) }] na ordem em que aparecem, sem repetir
export function objetosDoTexto(texto) {
  IDX ||= indiceObjetos();
  const t = sem(texto);
  const achados = [];
  for (const [termo, asset] of IDX) {
    if (termo.length < 3) continue;
    const m = new RegExp(`(^|[^a-z])${termo.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}([^a-z]|$)`).exec(t);
    if (m) achados.push({ asset, termo, pos: m.index + m[1].length, multi: termo.includes(' ') });
  }
  achados.sort((a, b) => a.pos - b.pos || (b.multi - a.multi));
  const vistos = new Set(); const out = [];
  for (const a of achados) { if (vistos.has(a.asset) || out.some((o) => o.pos <= a.pos && o.pos + o.termo.length > a.pos)) continue; vistos.add(a.asset); out.push(a); }
  return out;
}
export function emocaoDoTexto(texto) {
  const t = sem(texto);
  for (const [ps, expr, post] of EMOCOES) if (ps.some((p) => temPalavra(t, p))) return { expressao: expr, postura: post };
  if (/\?/.test(texto)) return { expressao: 'curious', postura: 'curioso' };
  return null;
}

// instante em que um termo é falado dentro da cena (palavras com tempo) — ou uma fração da cena
export function instanteDe(termo, c, palavras) {
  const alvo = sem(termo).split(' ')[0];
  const w = palavras.find((x) => x.inicio >= c.inicio - 0.05 && x.inicio < c.fim && sem(x.palavra).replace(/[^a-z-]/g, '').startsWith(alvo.slice(0, Math.max(3, alvo.length - 1))));
  return w ? w.inicio : null;
}


// V5: "por dentro / como funciona / camada / partes" na fala
const TERMOS_POR_DENTRO = ['por dentro', 'como funciona', 'como e que funciona', 'funcionamento', 'camada', 'camadas', 'partes', 'pecas', 'miolo', 'dentro dele', 'dentro dela', 'dentro disso', 'interior dele', 'interior dela', 'corte transversal', 'vista explodida'];
export function intencaoPorDentro(texto) {
  const t = sem(texto);
  return TERMOS_POR_DENTRO.some((x) => temPalavra(t, x));
}
const VARIANTE_POR_DENTRO = {
  coracao: 'coracao_por_dentro', pulmao: 'pulmao_por_dentro', dente: 'dente_por_dentro', olho: 'olho_por_dentro', celula: 'celula_por_dentro',
  osso: 'osso_por_dentro', pele: 'pele_por_dentro', neuronio: 'neuronio_por_dentro', motor_combustao: 'motor_4_tempos', caixa_dagua: 'caixa_dagua_por_dentro',
  painel_solar: 'painel_solar_por_dentro', micro_ondas: 'micro_ondas_por_dentro', celular: 'celular_por_dentro', computador: 'computador_por_dentro',
  bicicleta: 'bicicleta_por_dentro', carro_sedan: 'carro_por_dentro', predio_residencial: 'predio_por_dentro', telhado: 'telhado_por_dentro',
  chuveiro: 'chuveiro_eletrico', geladeira: 'geladeira_por_dentro', maquina_lavar: 'maquina_lavar_por_dentro', ar_condicionado: 'ar_condicionado_por_dentro',
  parede: 'parede_por_dentro', tijolo: 'tijolo_por_dentro', molecula: 'molecula_agua', rua: 'rua_em_corte', metro: 'metro_por_dentro',
  hidreletrica: 'hidreletrica_por_dentro', turbina_eolica: 'eolica_por_dentro', turbina_jato: 'turbina_aviao',
};
export function variantePorDentro(asset) {
  if (SCENERY[asset]?.partes) return asset;
  const v = VARIANTE_POR_DENTRO[asset] || `${asset}_por_dentro`;
  return SCENERY[v]?.partes ? v : null;
}
// "elenco" do canal (config/canal.json ou storyboard): personagens fixos que reaparecem iguais.
// Formato: { "principal": "mundinho", "especialista": "cientista", "curiosos": ["aluno", "aluna"] }
export function normalizarElenco(elenco) {
  if (!elenco) return null;
  if (Array.isArray(elenco)) return { principal: elenco[0] || null, especialista: elenco[1] || null, curiosos: elenco.slice(2) };
  const curiosos = elenco.curiosos || elenco.curioso || [];
  return {
    principal: elenco.principal || elenco.narrador || elenco.apresentador || null,
    especialista: elenco.especialista || elenco.tecnico || null,
    curiosos: Array.isArray(curiosos) ? curiosos : [curiosos],
  };
}

export function aplicarDiretor(sb, { textoDaCena, palavras = [], mundo = {}, elenco = null }) {
  const rel = [];
  const narrador = sb.narrador;
  const temNoMundo = (id) => (mundo.personagens || []).some((p) => p.id === id);
  let fundoAnterior = null;
  sb.cenas.forEach((c, i) => {
    if (c.diretor === false) return;
    const texto = textoDaCena(c);
    const dur = c.fim - c.inicio;
    const notas = [];
    const fundo = c.ambiente?.fundo ?? sb.ambiente?.fundo ?? 'campo';
    if (i > 0 && !c.transicao && !sb.ritmo) c.transicao = fundo === fundoAnterior ? 'continua' : 'zoom';
    fundoAnterior = fundo;
    const desliza = c.transicao === 'continua' || (sb.ritmo === 'continuo' && i > 0);
    const nar = narrador && (temNoMundo(narrador) || (c.personagens || []).some((p) => p.id === narrador)) ? narrador : (c.personagens || [])[0]?.id;
    const narDef = nar ? ((c.personagens || []).find((x) => x.id === nar && x.pos) || (mundo.personagens || []).find((x) => x.id === nar)) : null;
    const v5 = sb.versao >= 5;
    const elencoNorm = v5 ? normalizarElenco(sb.elenco || elenco) : null;
    const porDentro = v5 && texto && intencaoPorDentro(texto);
    const querCamadas = v5 && texto && /camada/.test(sem(texto));
    // ---- 1. objetos do assunto (só se a cena não tem objetos próprios nem receita) ----
    const semObjetos = !(c.objetos || []).length && !(c.receitas || c.receita);
    if (semObjetos && texto) {
      let achados = objetosDoTexto(texto).slice(0, 2);
      if (porDentro) { // prefere a variante com partes; o objeto principal é o que abre
        const comPartes = achados.map((a) => ({ ...a, asset: variantePorDentro(a.asset) })).filter((a) => a.asset);
        if (comPartes.length) achados = comPartes.slice(0, 1);
      }
      if (v5) { // V5: o objeto citado já está no "mundo" → usa ele (abre por dentro se a fala pedir), sem criar uma cópia
        const doMundo = (asset) => (mundo.objetos || []).find((o) => o.asset === asset);
        const ja = achados.filter((a) => doMundo(a.asset));
        if (ja.length) {
          achados = achados.filter((a) => !doMundo(a.asset));
          const o = doMundo(ja[0].asset);
          if (porDentro && SCENERY[o.asset]?.partes) {
            (c.objetos ||= []).push({ id: o.id, dentro: true, rotulos: true, destacar: true, funcionar: true, fluxo_interno: true, ...(querCamadas ? { camadas: true } : {}) });
            c.foco ||= o.id; notas.push(`por dentro (${o.asset})`);
          }
        }
      }
      const ocupadas = [...(c.personagens || []), ...(mundo.personagens || []), ...(mundo.objetos || [])].map((e) => e.pos || [0, 0]);
      // composição: com narrador, os objetos ficam ao lado dele (os dois cabem no quadro vertical); sem narrador, no centro
      let vagas = VAGAS;
      if (narDef) {
        const np = narDef.pos || [0, 0]; const nx = np[0]; const nz = np.length === 3 ? np[2] : np[1]; const g = ((narDef.giro || 0) * Math.PI) / 180;
        vagas = [[1.15, 0.35], [-1.15, 0.35], [0.8, 1.1], [-0.8, 1.1]].map(([lx, lz]) => [+(nx + lx * Math.cos(g) + lz * Math.sin(g)).toFixed(2), +(nz - lx * Math.sin(g) + lz * Math.cos(g)).toFixed(2)]);
      }
      achados.forEach((a, k) => {
        const tam = tamanhoAsset(a.asset);
        if (tam > 9) return; // prédio, navio, montanha: não cabe ao lado de quem explica (o cenário mostra)
        let lista = vagas;
        if (tam > 2.2 && narDef) { const np = narDef.pos || [0, 0]; const nx = np[0]; const nz = np.length === 3 ? np[2] : np[1]; lista = [[nx + 2.6 + tam * 0.2, nz - 2.8 - tam * 0.2], [nx - 2.6 - tam * 0.2, nz - 2.8 - tam * 0.2]]; }
        const vaga = lista.find((v) => ocupadas.every((p) => Math.hypot(p[0] - v[0], (p.length === 3 ? p[2] : p[1]) - v[1]) > 0.9 + tam * 0.3));
        if (!vaga) return;
        ocupadas.push(vaga);
        const t = instanteDe(a.termo, c, palavras);
        const aparece = t !== null ? Math.max(c.inicio, t - 0.15) : c.inicio + Math.min(0.6, dur * 0.15) + k * 0.4;
        const abre = porDentro && !k && SCENERY[a.asset]?.partes
          ? { dentro: true, rotulos: true, destacar: true, funcionar: true, fluxo_interno: true, ...(querCamadas ? { camadas: true } : {}) } : {};
        (c.objetos ||= []).push({ id: `dir_${a.asset}`, asset: a.asset, pos: vaga, giro: k ? (vaga[0] > 0 ? -25 : 25) : 0, aparece, entrada: k ? 'cai_do_ceu' : 'pop', ...(Object.keys(abre).length ? abre : { anim: { oscila: { amp: 0.04, freq: 0.5 } } }) });
        if (Object.keys(abre).length) { c.foco = `dir_${a.asset}`; notas.push('por dentro'); }
        if (!k && !c.foco && !narDef) c.foco = `dir_${a.asset}`;
        notas.push(`${a.asset}${t !== null ? ` @${t.toFixed(1)}s` : ''}`);
      });
    }
    // V5: objeto já escrito à mão + fala "por dentro" → liga os verbos (só os que faltam)
    if (porDentro && !semObjetos) {
      const o = (c.objetos || []).find((x) => SCENERY[x.asset]?.partes);
      if (o && !['dentro', 'rotulos', 'destacar', 'funcionar', 'fluxo_interno', 'camadas'].some((k) => o[k] !== undefined)) {
        Object.assign(o, { dentro: true, rotulos: true, destacar: true, funcionar: true, fluxo_interno: true, ...(querCamadas ? { camadas: true } : {}) });
        c.foco ||= o.id; notas.push(`por dentro (${o.asset})`);
      }
    }
    // V5: elenco fixo — especialista em fala técnica/por dentro; curioso em pergunta (um por cena, alternando)
    if (elencoNorm && texto && nar) {
      const jaTemPreset = (preset) => [...(c.personagens || []), ...(mundo.personagens || [])].some((x) => x.preset === preset);
      const posLivre = (x, z) => ![...(c.personagens || []), ...(mundo.personagens || []), ...(c.objetos || [])].some((e) => { const p = e.pos || [0, 0]; return Math.hypot(p[0] - x, (p.length === 3 ? p[2] : p[1]) - z) < 1.1; });
      const t = sem(texto);
      const tecnico = porDentro || /(cientista|especialista|engenheiro|engenheira|medico|medica|tecnico|tecnica|experimento|laboratorio)/.test(t);
      if (tecnico && elencoNorm.especialista && PRESETS[elencoNorm.especialista] && !jaTemPreset(elencoNorm.especialista) && posLivre(-2.3, 0.6)) {
        (c.personagens ||= []).push({ id: 'elenco_especialista', preset: elencoNorm.especialista, pos: [-2.3, 0.6], giro: 25, acoes: [{ clip: 'explain', de: c.inicio, ate: c.fim }] });
        notas.push(`elenco especialista ${elencoNorm.especialista}`);
      } else if (/(\?|por que|sera que|como sera|curioso|curiosidade|duvida)/.test(t) && elencoNorm.curiosos.length) {
        const preset = elencoNorm.curiosos[i % elencoNorm.curiosos.length];
        if (PRESETS[preset] && !jaTemPreset(preset) && posLivre(-2.3, 0.6)) {
          (c.personagens ||= []).push({ id: 'elenco_curioso', preset, pos: [-2.3, 0.6], giro: 25, acoes: [{ emocao: 'curioso', de: c.inicio, ate: c.fim }] });
          notas.push(`elenco curioso ${preset}`);
        }
      }
    }
    // ---- 2. gestos e emoção do narrador ----
    if (nar && texto) {
      let p = (c.personagens || []).find((x) => x.id === nar);
      if (!p) { const base = (mundo.personagens || []).find((x) => x.id === nar); p = { id: nar, ...(base?.acoes ? { acoes: JSON.parse(JSON.stringify(base.acoes)) } : {}) }; (c.personagens ||= []).push(p); }
      const t = sem(texto);
      // vira para a câmera quando ela termina de chegar (na transição contínua ela ainda está deslizando no início)
      if (!(sb.versao>=7 && (c.camera?.ombro || c.camera?.preservarGiro || p.olhaPara || (p.giro!==undefined && ['fixa','chaves','travelling'].includes(c.camera?.tipo)))) &&
        !(p.viraPara || []).length && !(p.movimentos || []).length) p.viraPara = [{ em: +(c.inicio + (desliza ? 0.95 : 0.02)).toFixed(2), alvo: 'camera' }];
      const reage = (p.acoes || []).some((a) => a.reacao); // V7: a reação manda no corpo e no rosto
      const jaTem = reage || (p.acoes || []).some((a) => (a.camada || 0) >= 2);
      if (!jaTem) {
        let usados = 0;
        for (const [ps, clip, mascara] of VERBOS) {
          const termo = ps.find((x) => temNoTexto(t, x));
          if (!termo || !CLIPS[clip] || usados >= 2) continue;
          const t0 = instanteDe(termo, c, palavras) ?? c.inicio + dur * (0.25 + usados * 0.35);
          const t1 = Math.min(c.fim, t0 + Math.min(2.4, Math.max(1.2, CLIPS[clip].duration * (CLIPS[clip].loop ? 2 : 1.6))));
          (p.acoes ||= []).push({ clip, de: +t0.toFixed(2), ate: +t1.toFixed(2), camada: 2, ...(mascara ? { mascara } : {}), suavizacao: 0.35 });
          notas.push(`gesto ${clip}`); usados++;
        }
      }
      const emo = emocaoDoTexto(texto);
      if (emo && !reage && !(p.acoes || []).some((a) => a.expressao || a.emocao)) {
        (p.acoes ||= []).push({ emocao: emo.postura, de: c.inicio, ate: c.fim, camada: 3, intensidade: 0.55, mascara: ['head', 'face', 'chest'] });
        notas.push(`emoção ${emo.postura}`);
      }
    }
    // ---- 2b. V7: o objeto do problema no lugar real dele (água subindo no banheiro, choque na sala...) ----
    if (sb.versao >= 7 && c.lugar !== false && !c._fundoMao) {
      const lugar = (c.objetos || []).map((o) => LUGAR_DO_OBJETO7(o)).find(Boolean);
      const atual = c.ambiente?.fundo ?? sb.ambiente?.fundo;
      if (lugar && atual !== lugar && !INTERNOS7.has(atual) && !(c.receitas || []).length) {
        c.ambiente = { ...(c.ambiente || {}), fundo: lugar };
        notas.push(`lugar ${lugar}`);
      }
    }
    // ---- 2c. V7: dentro de um cômodo, a água sem tamanho enche o cômodo inteiro (até o teto, se a etapa chegar a 1)
    //          e tomada, interruptor, quadro de luz, quadro e relógio ficam presos na parede do fundo ----
    if (sb.versao >= 7 && c.lugar !== false) {
      const dim = DIM_COMODO7[c.ambiente?.fundo ?? sb.ambiente?.fundo];
      if (dim) {
        const [L, P, H] = dim;
        for (const o of c.objetos || []) {
          if (o.asset === 'agua_subindo' && (o.variante === 'comodo' || semTamanho7(o))) {
            o.params = { ...(o.params || {}), largura: +(L - 0.1).toFixed(2), comprimento: +(P - 0.1).toFixed(2), altura: o.params?.altura ?? H };
            o.pos = [0, 0];
            o._comodo7 = true;
            notas.push('água enche o cômodo');
          } else if (PAREDE7[o.asset] !== undefined && Array.isArray(o.pos)) {
            const z = o.pos.length === 3 ? o.pos[2] : o.pos[1];
            const x = o.pos[0];
            const naParede = Math.abs(z + P / 2) < 0.35 || Math.abs(Math.abs(x) - L / 2) < 0.35;
            if (!naParede) {
              const zp = +(-P / 2 + PAREDE7[o.asset]).toFixed(3);
              const xp = +Math.max(-L / 2 + 0.6, Math.min(L / 2 - 0.6, x)).toFixed(3);
              o.pos = o.pos.length === 3 ? [xp, o.pos[1], zp] : [xp, zp];
              o.giro = 0;
              notas.push(`${o.id} na parede`);
            }
          }
        }
      }
    }
    // ---- 3. câmera (só se não foi definida) ----
    if (!c.camera) {
      const comObj = (c.objetos || []).some((o) => String(o.id).startsWith('dir_'));
      const alvo = c.foco || nar || (c.objetos || [])[0]?.id;
      // V7: a cena com um objeto principal e o narrador enquadra os dois juntos, de perto (o personagem grande,
      // o objeto do lado), girando a câmera para os dois caberem; a abertura continua aberta
      const principal7 = sb.versao >= 7 && i > 0 ? (c.objetos || []).find((o) => !o._mundo && !String(o.id).startsWith('dir_') && !ehLugar7(o)) : null;
      const temNar7 = nar && (c.personagens || []).some((p) => p.id === nar);
      if (principal7 && !c.foco && temNar7 && principal7.id) {
        c.camera = { tipo: 'enquadrar', alvos: [principal7.id, nar], plano: 'medio', anguloAuto: true, angulo: [12, -12][i % 2], elevacao: 9, deriva: 5, aproxima: 0.95 };
        notas.push('câmera V7 dupla');
      } else if (alvo) {
        const papel = i === 0 ? 'abertura' : i === sb.cenas.length - 1 ? 'conclusao' : comObj ? 'detalhe' : 'explicacao';
        const PL = { abertura: { plano: 'geral', elevacao: 14, deriva: -10, aproxima: 0.88 }, conclusao: { plano: 'medio', elevacao: 8, deriva: 8, aproxima: 0.9 }, detalhe: { plano: 'geral', elevacao: 10, deriva: -6, aproxima: 0.9 }, explicacao: { plano: i % 3 === 2 ? 'close' : 'medio', elevacao: 7, deriva: 8, aproxima: 0.92 } }[papel];
        c.camera = { tipo: 'enquadrar', alvo, angulo: (comObj ? [10, -10, 12, -12] : [16, -20, 22, -14, 18, -24])[i % (comObj ? 4 : 6)], ...PL };
        notas.push(`câmera ${papel}`);
      }
    }
    // ---- 5. nunca cena vazia ----
    const vazia = !(c.objetos || []).length && !(c.personagens || []).length && !(c.receitas || c.receita) && (c.mundo === false || !((mundo.personagens || []).length || (mundo.objetos || []).length));
    if (vazia) {
      const ator = (elencoNorm?.principal && PRESETS[elencoNorm.principal]) ? elencoNorm.principal : PRESETS.mundinho ? 'mundinho' : Object.keys(PRESETS)[0];
      c.personagens = [{ id: 'dir_ator', preset: ator, pos: [0, 0], viraPara: [{ em: c.inicio, alvo: 'camera' }], acoes: [{ clip: 'explain', de: c.inicio, ate: c.fim }] }];
      notas.push('ator para não ficar vazia');
    }
    if (notas.length) rel.push(`cena ${i + 1}: ${notas.join(', ')}`);
  });
  return rel;
}
// V7: objetos que são o próprio lugar (não são o "objeto da frase" para enquadrar junto)
const GRANDES7 = new Set(['chao', 'rua_reta', 'calcada', 'rua', 'piso', 'gramado']);
const ehLugar7 = (o) => o._comodo7 || GRANDES7.has(o.asset) || (o.asset === 'agua_subindo' && (o.variante === 'enchente' || (o.params?.largura ?? 0) > 4 || (o.params?.comprimento ?? 0) > 4));
// água sem tamanho escrito: é o cômodo alagando (vai para o banheiro e enche o cômodo)
const semTamanho7 = (o) => o.params?.largura == null && o.params?.comprimento == null && !['aquario', 'tanque', 'enchente'].includes(o.variante);
// V7: cômodos [largura X, profundidade Z, altura], centrados na origem (engine/fundos.js e interiores_v5.js)
const DIM_COMODO7 = {
  interior: [11, 10, 3.4], sala_de_aula: [11, 10, 3.4], cozinha: [11, 10, 3.4], quarto: [11, 10, 3.4], laboratorio: [11, 10, 3.4],
  banheiro: [9, 8, 3.4], apartamento: [15, 10, 3.2], escritorio: [14, 11, 3.3], ...DIM_V5, ...DIM_V7,
};
// objetos de parede e a distância da origem deles até a parede (m)
const PAREDE7 = { tomada: 0.03, interruptor: 0.03, quadro_luz: 0.08, quadro: 0.04, relogio_parede: 0.05 };
// V7: onde cada objeto de problema acontece de verdade (só troca um cenário aberto; um interior escolhido fica)
const INTERNOS7 = new Set(['interior', 'cozinha', 'banheiro', 'quarto', 'sala_de_estar', 'apartamento', 'escritorio', 'lavanderia', 'garagem', 'oficina', 'laboratorio', 'sala_de_aula', 'sala_de_jantar', 'home_office', 'consultorio_dentista', 'sala_de_jogos', 'quarto_casal', 'mercadinho', 'cozinha_restaurante', 'loja_eletronicos', 'sala_de_reuniao', 'vestiario', 'sala_de_servidores', 'atelie_costura']);
function LUGAR_DO_OBJETO7(o) {
  if (o.asset === 'agua_subindo') return ehLugar7(o) ? null : 'banheiro';
  if (o.asset === 'choque_eletrico') return 'sala_de_estar';
  if (o.asset === 'vidro_trincado') return 'sala_de_estar';
  return null;
}
function temNoTexto(t, termo) { return temPalavra(t, termo); }
