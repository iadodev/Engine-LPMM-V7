// Cria o esqueleto do storyboard a partir da narração (economiza tokens: tempos e frases já vêm prontos).
//   node tools/esboco.mjs projects/<nome> [--estrutura tentativa_e_erro|corrente_de_erros] [--comente PALAVRA] [--fundo campo|auto] [--narrador mundinho] [--musica alegre] [--forcar]
//   opções extras: (padrão "versao": 7, já preenchido: cenário, objetos citados, câmera curta e receita por_dentro)
//                  --v6 (sem os extras V7) · --v5 (sem os extras V6) · --v4 / --v3 / --v2 (esqueleto vazio) · --fundo auto (sem fundo fixo)
//                  --titulo-tela "TEXTO" (gancho da 1ª cena) · --pergunta "TEXTO?" (última cena) · --audio narracao.wav
// Uma cena por frase (frases curtas são juntadas), cada cena com "frases": [n] e "nota" (o texto falado),
// "mundo" com o narrador, gancho na 1ª cena e pergunta na última. Depois é só preencher objetos e ações.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { objetosDoTexto, intencaoPorDentro, variantePorDentro } from '../engine/diretor.js';
import { inferirCenario } from '../engine/contexto.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const valor = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const COM_VALOR = ['estrutura', 'fundo', 'narrador', 'musica', 'titulo-tela', 'pergunta', 'audio', 'comente'];
const projeto = args.find((a, i) => !a.startsWith('--') && !COM_VALOR.includes(args[i - 1]?.replace(/^--/, '')));
if (!projeto) { console.error('Uso: node tools/esboco.mjs projects/<nome> [--estrutura tentativa_e_erro] [--fundo campo] [--narrador mundinho]'); process.exit(1); }
const pasta = path.join(raiz, projeto);
const lerJSON = (a, p = null) => { try { return JSON.parse(fs.readFileSync(a, 'utf8')); } catch { return p; } };
const destino = path.join(pasta, 'storyboard.json');
if (fs.existsSync(destino) && !args.includes('--forcar')) { console.error('Já existe storyboard.json (use --forcar para sobrescrever).'); process.exit(1); }

let frases = lerJSON(path.join(pasta, 'frases.json'), []);
const canal = lerJSON(path.join(raiz, 'config', 'canal.json'), {});
if (!frases.length) {
  // sem voz ainda: estima pelo texto (≈ 2,8 palavras/s incluindo pausas)
  const txt = fs.existsSync(path.join(pasta, 'narracao.txt')) ? fs.readFileSync(path.join(pasta, 'narracao.txt'), 'utf8') : '';
  let t = 0;
  frases = txt.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean).map((texto, i) => { const d = texto.split(/\s+/).length / 2.8; const f = { n: i + 1, texto, inicio: +t.toFixed(2), fim: +(t + d).toFixed(2) }; t += d; return f; });
  if (!frases.length) { console.error('Não achei frases.json nem narracao.txt neste projeto.'); process.exit(1); }
  fs.writeFileSync(path.join(pasta, 'frases.json'), JSON.stringify(frases, null, 1));
  console.log('Sem voz ainda: tempos estimados pelo texto (frases.json provisório; a voz gera o definitivo).');
}

// Mantenha a consequência no mesmo plano, até o próximo problema.
const grupos = [];
for (const f of frases) {
  const g = grupos[grupos.length - 1];
  if (g && (f.fim - g[0].inicio) < 6.8 && !/^(mas |só que |até que |de repente )/i.test(f.texto) && (g[g.length - 1].fim - g[0].inicio) < 4.5) g.push(f); else grupos.push([f]);
}
const narrador = valor('narrador') || canal.elenco?.principal || canal.protagonista || 'mundinho';
const estrutura = valor('estrutura');
// V7 "corrente_de_erros": cada frase é uma batida. Abre com a tentativa ingênua, depois alterna
// problema ("Mas... e lá se vai...") com solução ("Então você... Esse é o [termo]"), e fecha com parabéns + comente.
const ehProblema = (t) => /\b(mas|só que|so que|lá se vai|la se vai|problema|quebr|desab|vaz|alag|inund|enchent|arrast|trinc|rach|choque|explod|estour|caiu|cai\b|afund|escorreg)/i.test(t);
const papelCorrente = (i, n, texto) => i === 0 ? 'tentativa ingênua (gancho: "Se você quer X...")'
  : i === n - 1 ? 'fecho: "Parabéns, você construiu X." + comente a palavra-chave'
    : ehProblema(texto) ? 'problema: mostre a consequência no lugar real, com a reação do mascote'
      : /é por isso que|e por isso que/i.test(texto) ? 'é por isso que: mostre onde a pessoa já viu isso na rua'
        : 'solução: mostre a peça entrando e diga o nome técnico ("Esse é o...")';
// reação do mascote pela fala do problema (o agente pode trocar)
const reacaoDaFala = (t) => {
  const s = t.toLowerCase();
  if (/choque|eletric|elétric|fio|tomada|volts|curto/.test(s)) return 'choque';
  if (/desab|soterr|barranco|deslizament|terra (cai|desce)|entulho/.test(s)) return 'soterrado';
  if (/explod|estour|pressão|pressao|voa|lança|lanca/.test(s)) return 'lancado';
  if (/escorreg|molhad|liso|lodo/.test(s)) return 'escorregar';
  if (/água|agua|alag|inund|enche|afoga|vaz|enchente/.test(s)) return 'afundar';
  if (/cai|caiu|tomb|despenc|quebr|racha|trinc/.test(s)) return 'cair';
  return null;
};
const papeis = (i, n, texto = '') => {
  if (estrutura === 'corrente_de_erros') return papelCorrente(i, n, texto);
  if (estrutura !== 'tentativa_e_erro') return undefined;
  const k = i / Math.max(1, n - 1);
  return k < 0.12 ? 'tentativa' : k < 0.35 ? 'consequencia (mostre o erro: ícone x, preto e branco, murchar...)' : k < 0.5 ? 'por que deu errado' : k < 0.6 ? 'nova tentativa → erro de novo' : k < 0.85 ? 'jeito certo, passo a passo' : 'resultado + parabéns + pergunta';
};
const fundo = valor('fundo') || canal.fundo || 'campo';
const tituloTela = (valor('titulo-tela') || '').trim();
const pergunta = (valor('pergunta') || '').trim();
const audio = valor('audio');
const comente = (valor('comente') || '').trim(); // V7: palavra do pedido de comentário (COMENTE "X")
// sem --titulo-tela/--pergunta ficam os lembretes para o agente preencher; com elas, entra o texto dado (vazio = sem texto)
const lembretes = !args.includes('--titulo-tela') && !args.includes('--pergunta');
const gancho = lembretes ? 'GANCHO EM POUCAS PALAVRAS' : tituloTela;
const perguntaFinal = lembretes ? 'PERGUNTA PARA COMENTAR?' : pergunta;
const versao = args.includes('--v2') ? 2 : args.includes('--v3') ? 3 : args.includes('--v4') ? 4 : args.includes('--v5') ? 5 : args.includes('--v6') ? 6 : 7; // V7 por padrão (V6 + raios de sol na tarde, perfil econômico na arquibancada), já preenchido
const sb = {
  versao,
  titulo: path.basename(pasta),
  ...(estrutura ? { estrutura } : {}),
  narrador: 'guia',
  ritmo: 'continuo',
  ...(audio ? { audio } : {}),
  musica: { estilo: valor('musica') || canal.musica || 'alegre' },
  ambiente: fundo === 'auto' ? {} : { fundo },
  mundo: { objetos: [], personagens: [{ id: 'guia', preset: narrador, pos: [2, 2] }] },
  cenas: grupos.map((g, i) => {
    const c = { frases: g.map((f) => f.n), nota: g.map((f) => f.texto).join(' ') };
    const papel = papeis(i, grupos.length, c.nota);
    if (papel) c.papel = papel;
    if (versao >= 7 && !papel) c.papel = i===0 ? 'problema visível desde o primeiro instante' : i===grupos.length-1 ? 'resultado, escolha e retorno ao gancho' : i===Math.ceil(grupos.length*.6) ? 'surpresa ligada à tentativa anterior' : 'mude a ação no plano e mostre a consequência';
    // V7 corrente de erros: o mascote sofre a consequência de cada problema; o fecho pede o comentário
    if (versao >= 7 && estrutura === 'corrente_de_erros') {
      const r = i > 0 && i < grupos.length - 1 && ehProblema(c.nota) ? reacaoDaFala(c.nota) : null;
      if (r) c.personagens = [{ id: 'guia', acoes: [{ reacao: r, em: '+0.6' }] }];
      if (i === grupos.length - 1 && comente) c.comente = comente;
    }
    const textos = [];
    if (i === 0 && gancho) textos.push({ texto: gancho, estilo: 'titulo' });
    if (i === grupos.length - 1 && perguntaFinal) textos.push({ texto: perguntaFinal, estilo: 'pergunta' });
    if (textos.length) c.textos = textos;
    c.objetos = [];
    if (versao >= 5) {
      // V5 já preenchido a partir da fala (a "nota" fica intacta): cenário, objetos citados,
      // câmera curta e receita por_dentro quando a fala pede "por dentro / como funciona".
      const texto = c.nota;
      const inf = inferirCenario(texto, { v5: true });
      if (inf.fundo && (fundo === 'auto' || inf.fundo !== fundo)) c.ambiente = { fundo: inf.fundo, ...(inf.horario ? { horario: inf.horario } : {}) };
      else if (inf.horario) c.ambiente = { horario: inf.horario };
      const citados = objetosDoTexto(texto).slice(0, 2);
      const porDentro = intencaoPorDentro(texto) ? citados.map((o) => variantePorDentro(o.asset)).find(Boolean) : null;
      if (porDentro) {
        c.receitas = [{ receita: 'por_dentro', asset: porDentro }];
        c.camera = 'entra:guia';
        delete c.camera; // a receita já mergulha a câmera
      } else if (citados.length) {
        c.objetos = citados.map((o, k) => ({ id: `obj_${o.asset}`, asset: o.asset, pos: k === 0 ? [0, 0] : [-2.4, -0.6] }));
        c.camera = `medio:${c.objetos[0].id}`;
      } else {
        c.camera = 'medio:guia';
      }
    }
    return c;
  }),
};
fs.writeFileSync(destino, JSON.stringify(sb, null, 1));
console.log(`Esboço V${versao}: ${sb.cenas.length} cenas para ${frases.length} frases → ${path.relative(raiz, destino)}.${versao >= 5 ? ' Cenário, objetos citados, câmera e receita por_dentro já preenchidos; confira e ajuste (a "nota" mostra a fala).' : ' Preencha objetos/receitas/ações de cada cena (a "nota" mostra a fala).'}`);
