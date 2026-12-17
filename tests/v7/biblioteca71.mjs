// Autoteste da V7.1 ("mais objetos e casas"): 41 objetos novos na biblioteca (festa, hospital, mercado,
// quintal/garagem) e 4 casas (casa_palafita, casa_tabuas, predinho, casa_em_obra). Confere que existem, montam,
// ficam com a base no chão, têm tamanho plausível, que as variantes pintam a cor e as partes nomeadas aparecem.
// Roda sozinho (node tests/v7/biblioteca71.mjs, sai ≠ 0 se falhar) ou por testarBiblioteca71V7().
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { makeScenery, SCENERY, sceneryBox } from '../../assets/index.js';
import { conferirObjetoNovo } from '../../assets/scenery/objetos_novos.js';
import { BIBLIOTECA } from '../../assets/scenery/v7_biblioteca.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// id → [altura mínima, altura máxima] em metros (proporção real; pega objeto em escala errada)
export const NOVOS_71 = {
  festa: {
    baloes_festa: [1.6, 2.4], arco_baloes: [2.2, 3.0], mesa_festa: [0.9, 1.3], caixa_presente: [0.3, 0.7], chapeu_festa: [0.15, 0.35],
    bandeirinhas: [2.0, 2.6], pula_pula: [2.0, 3.2], caixa_som: [0.6, 1.1], carrinho_pipoca: [1.4, 2.0], bandeja_docinhos: [0.04, 0.15], cooler_bebidas: [0.3, 0.6],
  },
  hospital: {
    maca_transporte: [1.7, 2.3], carrinho_remedios: [0.85, 1.2], cilindro_oxigenio: [1.0, 1.5], balanca_medica: [1.8, 2.2], mesa_refeicao_hospital: [0.9, 1.2],
    cadeira_acompanhante: [0.9, 1.3], andador: [0.75, 1.0], cadeira_coleta: [0.9, 1.3], escadinha_hospital: [0.8, 1.2], desfibrilador: [0.75, 1.1],
  },
  mercado: {
    cesta_compras: [0.3, 0.55], balanca_mercado: [0.3, 0.6], freezer_horizontal: [0.8, 1.0], balcao_frios: [1.1, 1.4], expositor_paes: [1.4, 1.9],
    pilha_ofertas: [0.7, 1.1], carrinho_plataforma: [0.8, 1.1], placa_oferta: [0.8, 1.1], dispensador_granel: [1.5, 2.0], expositor_doces: [1.1, 1.6],
  },
  quintal: {
    tanque_lavar: [1.0, 1.4], enrolador_mangueira: [0.6, 1.0], cortador_grama: [0.8, 1.2], piscina_plastico: [0.5, 0.9], rede_descanso: [1.0, 1.6],
    cama_elastica: [2.0, 2.7], mesa_pingpong: [0.76, 1.0], latas_tinta: [0.35, 0.7], estante_garagem: [1.8, 2.4], mesa_bar_plastico: [0.85, 1.2],
  },
};
export const CASAS_71 = { casa_palafita: [5, 8], casa_tabuas: [4.5, 7], predinho: [9, 12], casa_em_obra: [3, 5] };

const cores = (g) => { const s = new Set(); g.traverse((o) => { if (o.isMesh) s.add(`#${o.material.color.getHexString()}`); }); return s; };
const nomes = (g) => { const m = new Map(); g.traverse((o) => { if (o.isMesh && o.name) m.set(o.name, (m.get(o.name) || 0) + 1); }); return m; };

export async function testarBiblioteca71V7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };
  try {
    const objetos = Object.assign({}, ...Object.values(NOVOS_71));
    const todos = { ...objetos, ...CASAS_71 };
    exige(Object.keys(objetos).length >= 40, `só ${Object.keys(objetos).length} objetos novos (esperava ~40)`);
    exige(Object.keys(CASAS_71).length === 4, 'esperava 4 casas novas');
    // nomes das casas não tomaram o lugar dos assets da engine com nome parecido
    for (const id of ['casa_praia', 'casa_madeira', 'casa_obra']) exige(SCENERY[id] && !SCENERY[id].objetoNovo, `asset da engine ${id} sumiu ou virou objeto da biblioteca`);
    const noModulo = new Set(BIBLIOTECA.map((d) => d.id));
    let tris = 0; let malhas = 0;
    for (const [id, [hMin, hMax]] of Object.entries(todos)) {
      const arq = path.join(raiz, 'assets/biblioteca', `${id}.json`);
      if (!fs.existsSync(arq)) { falhas.push(`falta assets/biblioteca/${id}.json`); continue; }
      const d = JSON.parse(fs.readFileSync(arq, 'utf8'));
      const prob = conferirObjetoNovo(d);
      exige(!prob.length, `${id}: definição com erro (${prob.join('; ')})`);
      exige(d.id === id && /^[a-z][a-z0-9_]+$/.test(id), `${id}: id do arquivo não bate`);
      exige(noModulo.has(id), `${id}: fora do módulo gerado (rode node tools/biblioteca.mjs gerar)`);
      exige(SCENERY[id]?.objetoNovo?.origem === 'biblioteca', `${id}: não virou asset da biblioteca`);
      exige(typeof d.nome === 'string' && d.nome && typeof d.descricao === 'string' && d.descricao.length > 15, `${id}: sem nome ou descrição`);
      if (CASAS_71[id]) exige(d.categoria === 'casas', `${id}: categoria "${d.categoria}" (esperava "casas")`);
      let g;
      try { g = makeScenery(id); } catch (e) { falhas.push(`${id}: não monta (${e.message})`); continue; }
      // base no chão: pela caixa exata (vértices) e pela caixa rápida (a do inspetor e dos testes antigos)
      const bx = sceneryBox(g); const br = new THREE.Box3().setFromObject(g);
      exige(Math.abs(bx.min.y) <= 0.01, `${id}: base fora do chão (min.y ${bx.min.y.toFixed(3)})`);
      exige(br.min.y >= -0.01, `${id}: caixa rápida abaixo do chão (min.y ${br.min.y.toFixed(3)})`);
      const t = bx.getSize(new THREE.Vector3());
      exige(t.y >= hMin && t.y <= hMax, `${id}: altura ${t.y.toFixed(2)} m fora de ${hMin}–${hMax} m`);
      const lado = Math.max(t.x, t.z);
      if (CASAS_71[id]) exige(lado >= 4 && lado <= 12, `${id}: planta de ${t.x.toFixed(1)} × ${t.z.toFixed(1)} m`);
      else exige(lado >= 0.1 && lado <= 4, `${id}: largura ${t.x.toFixed(2)} × ${t.z.toFixed(2)} m fora do plausível`);
      // centrado (nada deslocado longe da origem)
      const c = bx.getCenter(new THREE.Vector3());
      exige(Math.hypot(c.x, c.z) < Math.max(1, lado * 0.35), `${id}: muito fora do centro (${c.x.toFixed(2)}, ${c.z.toFixed(2)})`);
      // malhas, triângulos, NaN
      let m = 0; let tr = 0; let nan = false;
      g.traverse((o) => {
        if (!o.isMesh) return; m++;
        const gg = o.geometry; tr += (gg.index ? gg.index.count : gg.attributes.position.count) / 3;
        if (gg.attributes.position.array.some((x) => !Number.isFinite(x))) nan = true;
      });
      exige(!nan, `${id}: vértice com NaN`);
      exige(m >= 2 && m <= 20, `${id}: ${m} malhas`);
      exige(tr <= 4500, `${id}: ${tr} triângulos (pesado demais)`);
      malhas += m; tris += tr;
      // partes nomeadas: cada nome declarado vira malha(s) com esse nome, na quantidade certa
      const esperado = new Map();
      for (const p of d.pecas) if (p.nome) esperado.set(p.nome, (esperado.get(p.nome) || 0) + (p.repetir?.n || 1));
      const achados = nomes(g);
      for (const [n, q] of esperado) exige(achados.get(n) === q, `${id}: parte "${n}" com ${achados.get(n) || 0} malhas (esperava ${q})`);
      // variantes: montam e pintam a cor do parâmetro
      const base = cores(g);
      for (const [v, params] of Object.entries(d.variantes || {})) {
        let gv;
        try { gv = makeScenery(id, { variant: v }); } catch (e) { falhas.push(`${id}: variante ${v} não monta (${e.message})`); continue; }
        const cv = cores(gv);
        for (const [k, cor] of Object.entries(params)) if (d.pecas.some((p) => p.cor === `$${k}`)) exige(cv.has(cor.toLowerCase()), `${id}: variante ${v} não pintou ${k} = ${cor}`);
        exige([...cv].join() !== [...base].join(), `${id}: variante ${v} igual ao padrão`);
        const bv = sceneryBox(gv);
        exige(Math.abs(bv.min.y) <= 0.01, `${id}: variante ${v} fora do chão`);
      }
      // sempre igual (mesma montagem duas vezes) e peça a peça também monta
      const g2 = makeScenery(id); const b2 = sceneryBox(g2);
      exige(b2.min.distanceTo(bx.min) < 1e-6 && b2.max.distanceTo(bx.max) < 1e-6, `${id}: muda de uma montagem para outra`);
      let sep = 0; makeScenery(id, { pecasSeparadas: true }).traverse((o) => { if (o.isMesh) sep++; });
      exige(sep >= m, `${id}: pecasSeparadas montou menos malhas (${sep} < ${m})`);
    }
    const n = Object.keys(todos).length;
    exige(tris / n <= 2000, `média de ${Math.round(tris / n)} triângulos por objeto novo (os 54 antigos: ~1.400)`);
    exige(malhas / n <= 12, `média de ${(malhas / n).toFixed(1)} malhas por objeto novo`);
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  }
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = await testarBiblioteca71V7();
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('biblioteca V7.1: tudo certo');
}
