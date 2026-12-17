// Autoteste da V7.2 (auditoria dos objetos): roda tools/auditar-objetos.mjs no caminho V7 e não deixa voltar defeito.
// Grave (malha do avesso, NaN, cor indefinida, não monta) = 0 sempre. Os objetos consertados na V7.2 (VIGIADOS:
// avesso, z-fighting, peças soltas, fora do chão) ficam sem achado grave/médio. Uma amostra fixa dos outros (1 em
// cada 20 ids) não pode passar de LIMITE_AMOSTRA achados médios (o número a que se chegou; só pode descer).
// Confere ainda que o desempate de faces (assets/scenery/desempate72.js) não mexe em nada no V1–V6.
// Roda sozinho (node tests/v7/auditoria72.mjs; --completo audita os 1120 objetos, ~50 s, contra LIMITE_TOTAL)
// ou por testarAuditoria72V7(). Rápido: poucos segundos (não conta desenhos).
import { pathToFileURL } from 'node:url';
import { Canvas2D } from '../../tools/canvas2d.mjs';
import { SCENERY, makeScenery } from '../../assets/index.js';
import { definirVersaoCenario, versaoDoCenario } from '../../assets/scenery/kit.js';
import { auditarTodos, PERMITIDOS } from '../../tools/auditar-objetos.mjs';

// consertados na V7.2 (tinham achado grave/médio na primeira auditoria): têm de continuar limpos
const VIGIADOS = [
  'alicerce', 'andaime', 'antena', 'ar_condicionado_por_dentro', 'aviao', 'balanca_precisao', 'balcao_frios',
  'balde', 'balsa', 'banca_jornal', 'bandeja_docinhos', 'barco', 'barreira', 'berco', 'bobina_tesla',
  'botas_seguranca', 'botijao_fogao', 'braco_robotico', 'bulldozer', 'cadeira_balanco', 'cadeira_rodas',
  'caixa_cereal', 'caixa_dagua', 'caixa_engrenagens', 'caixa_mercado', 'caixa_presente', 'calcada', 'cama_hospital',
  'canoa', 'capela_laboratorio', 'carrinho_bebe', 'carrinho_compras', 'carrinho_pipoca', 'casa_corte', 'casa_obra',
  'catraca', 'celular_por_dentro', 'circuito', 'cobra', 'colheitadeira', 'colher_pedreiro', 'computador_por_dentro',
  'container_obra', 'controle_remoto', 'dente_por_dentro', 'elevador', 'empilhadeira', 'engrenagem',
  'eolica_por_dentro', 'escada_rolante', 'escavadeira', 'escorredor_louca', 'estalagmites', 'esteira', 'estomago',
  'estrutura_metalica', 'fabrica_processo', 'ferro_passar', 'fliperama', 'freezer_mercado', 'geladeira_por_dentro',
  'gerador', 'globo_plasma', 'guindaste', 'helicoptero', 'hidreletrica', 'hidreletrica_por_dentro', 'iceberg',
  'intestino', 'janela', 'jarra', 'kit_primeiros_socorros', 'lago', 'lancha', 'liquidificador', 'luminaria_mesa',
  'maquina_industrial', 'maquina_lavar_por_dentro', 'melancia', 'melao', 'mesa_festa', 'mesa_jantar',
  'mesa_pingpong', 'metro', 'metro_por_dentro', 'micro_ondas_por_dentro', 'microscopio', 'monitor', 'motor_4_tempos',
  'motor_combustao', 'motor_eletrico', 'navio', 'oculos_vr', 'orelhao', 'pa_carregadeira', 'pacote_macarrao',
  'painel_solar_por_dentro', 'parede_por_dentro', 'peixe_palhaco', 'pendulo', 'pia_banheiro', 'placa_obra',
  'placa_transito', 'placa_velocidade', 'planta_vaso', 'polia', 'ponte_viga', 'ponto_onibus', 'porta', 'poste_luz',
  'poste_solar', 'pote_biscoito', 'prateleira_industrial', 'prateleira_mercado', 'predio_estrutura',
  'predio_por_dentro', 'pufe', 'quadro_de_luz', 'quiosque', 'rack_tv', 'retroescavadeira', 'rio', 'robo_humanoide',
  'rua_em_corte', 'saco_arroz', 'saco_cimento', 'semaforo_por_dentro', 'serra_circular', 'sistema_solar', 'sofa',
  'suporte_soro', 'tanque', 'tanque_lavar', 'telhado', 'termometro', 'titulo_arco', 'torre_energia',
  'tratamento_agua', 'tratamento_esgoto', 'trator', 'trem', 'trem_bala', 'tunel', 'turbina_eolica', 'tv', 'uva',
  'ventilador', 'vergalhoes', 'viaduto', 'vibroacabadora', 'vidro_trincado',
];
const LIMITE_AMOSTRA = 20; // achados médios na amostra hoje (z-fighting das casas/veículos V7.2, animais, vegetação)
const LIMITE_TOTAL = 430; // achados médios nos 1120 objetos (--completo); na 1ª auditoria eram 1421 (+6 graves)

const amostra = () => Object.keys(SCENERY).sort().filter((id, i) => i % 20 === 7 && !VIGIADOS.includes(id));

export async function testarAuditoria72V7({ completo = false, medir = false } = {}) {
  const falhas = [];
  const semDoc = !globalThis.document;
  if (semDoc) globalThis.document = { createElement: () => new Canvas2D() };
  const t0 = Date.now(); const tempos = {};
  try {
    // exceções com motivo e ids que existem
    for (const [id, p] of Object.entries(PERMITIDOS)) {
      if (!SCENERY[id]) falhas.push(`PERMITIDOS: "${id}" não existe`);
      if (!p.motivo || !p.tipos?.length) falhas.push(`PERMITIDOS: "${id}" sem motivo/tipos`);
    }
    const graves = (r) => r.achados.filter((a) => a.grav === 'grave');
    const medios = (r) => r.achados.filter((a) => a.grav === 'media');
    const lista = (l) => l.slice(0, 4).map((a) => `${a.id} ${a.tipo} (${a.msg.slice(0, 70)})`).join(' | ');
    if (completo) {
      const r = await auditarTodos({ versao: 7, contarDesenhos: false });
      tempos.completo = Date.now() - t0;
      if (graves(r).length) falhas.push(`${graves(r).length} achado(s) grave(s): ${lista(graves(r))}`);
      if (medios(r).length > LIMITE_TOTAL) falhas.push(`${medios(r).length} achados médios (limite ${LIMITE_TOTAL}): ${lista(medios(r))}`);
      if (medir) tempos.medios = medios(r).length;
    } else {
      const ids = VIGIADOS.filter((id) => SCENERY[id]);
      if (ids.length < VIGIADOS.length) falhas.push(`vigiados sumidos: ${VIGIADOS.filter((id) => !SCENERY[id]).join(', ')}`);
      const rv = await auditarTodos({ versao: 7, ids, contarDesenhos: false });
      tempos.vigiados = Date.now() - t0;
      const ruins = rv.achados.filter((a) => a.grav !== 'leve');
      if (ruins.length) falhas.push(`${ruins.length} defeito(s) de volta nos consertados: ${lista(ruins)}`);
      const t1 = Date.now();
      const ra = await auditarTodos({ versao: 7, ids: amostra(), contarDesenhos: false });
      tempos.amostra = Date.now() - t1;
      if (graves(ra).length) falhas.push(`amostra: ${graves(ra).length} achado(s) grave(s): ${lista(graves(ra))}`);
      if (medios(ra).length > LIMITE_AMOSTRA) falhas.push(`amostra: ${medios(ra).length} achados médios (limite ${LIMITE_AMOSTRA}): ${lista(medios(ra))}`);
      if (medir) tempos.medios = medios(ra).length;
    }
    // V1–V6 intactos: o desempate só roda com "versao": 7
    const antes = versaoDoCenario();
    try {
      for (const [v, quer] of [[6, false], [7, true]]) {
        definirVersaoCenario(v);
        for (const id of ['predio_estrutura', 'escada_rolante', 'ponte_viga']) {
          let mexeu = false; makeScenery(id).traverse((m) => { if (m.userData.desempate72) mexeu = true; });
          if (mexeu !== quer) falhas.push(`${id} na V${v}: desempate ${mexeu ? 'rodou' : 'não rodou'} (devia ${quer ? '' : 'não '}rodar)`);
        }
      }
    } finally { definirVersaoCenario(antes); }
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally { if (semDoc) delete globalThis.document; }
  tempos.total = Date.now() - t0;
  return medir ? { falhas, tempos } : falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { falhas, tempos } = await testarAuditoria72V7({ completo: process.argv.includes('--completo'), medir: true });
  console.log(Object.entries(tempos).map(([k, v]) => (k === 'medios' ? `${v} achados médios` : `${k} ${(v / 1000).toFixed(1)} s`)).join(' · '));
  if (falhas.length) { for (const x of falhas) console.log('✗ ' + x); process.exit(1); }
  console.log('auditoria V7.2: tudo certo');
}
