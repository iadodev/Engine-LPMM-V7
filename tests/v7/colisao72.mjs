// Autoteste V7 dos caminhos: quem anda desvia de mesa, móvel e gente (engine/caminhos.js).
// - andar por cima de uma mesa vira um caminho em volta, com o mesmo começo, fim e horário;
// - "para" dentro da geladeira para na frente dela, virado para ela; "pos" dentro de um móvel é empurrado para fora;
// - quem está sentado não é empurrado nem acusado; dois que se cruzam não se atravessam;
// - o inspetor (colisoesV7) acusa o caminho reto de antes; tudo determinístico; a mesma cena em V6 não muda;
// - na cozinha de verdade (fundo) o caminho contorna a mesa do cenário; o validador avisa "pos" dentro do móvel.
// Roda sozinho (node tests/v7/colisao72.mjs) ou por testarColisao72V7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { construirCena, atualizarCena, trajeto, yawDe } from '../../engine/cena.js';
import { colisoesV7, avisosPosV7, avisoColisaoV7 } from '../../engine/caminhos.js';
import { desviarPedestres } from '../../engine/vida.js';
import { criarFundos } from '../../engine/fundos.js';
import { Canvas2D } from '../../tools/canvas2d.mjs';

const ctxDe = (versao, extra = {}) => ({ scene: new THREE.Scene(), versao, lotes: false, cameraEm: () => ({ pos: new THREE.Vector3(0, 3, 12), look: new THREE.Vector3(0, 1, 0), fov: 40 }), ...extra });
const defBase = () => ({ inicio: 0, fim: 6,
  objetos: [{ id: 'mesa', asset: 'mesa', pos: [0, 0] }, { id: 'gel', asset: 'geladeira', pos: [4, -2] }, { id: 'sofa', asset: 'sofa', pos: [-2, -3.5] }],
  personagens: [
    { id: 'a', preset: 'homem', pos: [-4, 0], movimentos: [{ para: [4, 0], de: 0.5, ate: 3.5 }, { para: [4, -2], de: 3.8, ate: 5 }] },
    { id: 'b', preset: 'mulher', pos: [-3, 3], movimentos: [{ para: [3, -3], de: 0.5, ate: 3.5 }] },
    { id: 'c', preset: 'homem', pos: [0.2, 0.1] },
    { id: 's', preset: 'mulher', pos: [-2, -3.5], acoes: [{ clip: 'sit', de: 0, ate: 6 }] },
  ] });
const TEMPOS = Array.from({ length: 61 }, (_, i) => i / 10);
const montar = (versao, mexe) => { const d = defBase(); mexe?.(d); const c = construirCena(d, ctxDe(versao)); atualizarCena(c, 0.1, []); return c; };
const caminho = (c, id) => TEMPOS.map((t) => { const p = trajeto(c.ents[id], t); return [+p.x.toFixed(4), +p.z.toFixed(4)]; });

export function testarColisao72V7() {
  const falhas = []; const exige = (c, m) => { if (!c) falhas.push(m); };

  // V7: rotas, empurrões e colisões
  const c7 = montar(7);
  exige(c7.caminhosV7 && !c7.caminhosV7.pendente && !c7.caminhosV7.erro, `V7 não calculou os caminhos (${c7.caminhosV7?.erro || 'sem caminhosV7'})`);
  const rel = c7.caminhosV7?.relatorio || {};
  exige(rel.rotas?.some((r) => r.id === 'a'), `"a" não desviou da mesa (${JSON.stringify(rel.rotas)})`);
  const col7 = colisoesV7(c7, TEMPOS, { trajeto });
  exige(col7.length === 0, `V7 ainda atravessa: ${JSON.stringify(col7)}`);
  // mesmo começo e mesmo horário: parado antes de "de", no lugar certo no começo
  const a0 = trajeto(c7.ents.a, 0.4), a1 = trajeto(c7.ents.a, 3.5);
  exige(Math.hypot(a0.x + 4, a0.z) < 0.05, `"a" saiu de outro lugar (${a0.x.toFixed(2)}, ${a0.z.toFixed(2)})`);
  exige(Math.hypot(a1.x - 4, a1.z) < 0.4, `"a" não chegou perto de (4, 0) na hora (${a1.x.toFixed(2)}, ${a1.z.toFixed(2)})`);
  const meio = trajeto(c7.ents.a, 2);
  exige(Math.abs(meio.z) > 0.4, `"a" passou por cima da mesa (z ${meio.z.toFixed(2)})`);
  // fim dentro da geladeira: para na frente dela e olha para ela
  const fimGel = rel.fins?.find((f) => f.id === 'a');
  exige(fimGel && fimGel.objetos?.includes('gel'), `fim dentro da geladeira não foi trazido para fora (${JSON.stringify(rel.fins)})`);
  const pg = trajeto(c7.ents.a, 5.8); const yaw = yawDe(c7, c7.ents.a, 5.8);
  const para = Math.atan2(4 - pg.x, -2 - pg.z); const dy = Math.atan2(Math.sin(yaw - para), Math.cos(yaw - para));
  exige(Math.abs(dy) < 0.35, `"a" na geladeira não olha para ela (yaw ${(yaw * 57.3).toFixed(0)}°, devia ${(para * 57.3).toFixed(0)}°)`);
  // "pos" dentro da mesa: empurrado; sentado no sofá: fica
  exige(rel.empurrados?.some((e) => e.id === 'c'), `"c" de pé dentro da mesa não foi empurrado (${JSON.stringify(rel.empurrados)})`);
  exige(!rel.empurrados?.some((e) => e.id === 's'), '"s" sentada no sofá foi empurrada');
  const ps = trajeto(c7.ents.s, 3); exige(Math.hypot(ps.x + 2, ps.z + 3.5) < 1e-6, '"s" sentada saiu do sofá');
  // dois que se cruzam (a e b) ficam afastados
  let dmin = 9; for (const t of TEMPOS) { const p = trajeto(c7.ents.a, t), q = trajeto(c7.ents.b, t); dmin = Math.min(dmin, Math.hypot(p.x - q.x, p.z - q.z)); }
  exige(dmin > 0.33, `"a" e "b" se atravessam (distância mínima ${dmin.toFixed(2)})`);
  // determinístico
  const d7 = montar(7);
  exige(JSON.stringify(['a', 'b', 'c'].map((id) => caminho(c7, id))) === JSON.stringify(['a', 'b', 'c'].map((id) => caminho(d7, id))), 'caminhos V7 mudam de uma montagem para outra');

  // "desviar": false → caminho reto (como antes) e o inspetor acusa a mesa quando o aviso é ligado
  const reto = montar(7, (d) => { for (const p of d.personagens) p.desviar = false; });
  const pr = trajeto(reto.ents.a, 2);
  exige(Math.abs(pr.z) < 1e-6, `"desviar": false ainda desvia (z ${pr.z.toFixed(2)})`);
  const v6 = montar(6);
  exige(!v6.caminhosV7, 'V6 ganhou caminhosV7');
  const col6 = colisoesV7(v6, TEMPOS, { trajeto });
  exige(col6.some((c) => c.personagem === 'a' && c.objeto === 'mesa'), `o inspetor não acusa "a" atravessando a mesa no caminho reto (${JSON.stringify(col6)})`);
  exige(col6.some((c) => c.personagem === 'c'), '"c" dentro da mesa não acusado no caminho reto');
  exige(!col6.some((c) => c.personagem === 's'), '"s" sentada no sofá acusada');
  const av = avisoColisaoV7(col6[0] || { personagem: 'x', objeto: 'y', tipo: 'objeto', t: 0 });
  exige(av.tipo === 'atravessa_objeto' && av.msg.startsWith('personagem atravessando objeto'), 'aviso do inspetor com texto errado');
  // V6 igual a antes: reta, sem empurrão
  const p6 = trajeto(v6.ents.a, 2), c6 = trajeto(v6.ents.c, 1);
  exige(Math.abs(p6.z) < 1e-6 && Math.abs(c6.x - 0.2) < 1e-6 && Math.abs(c6.z - 0.1) < 1e-6, 'V6 mudou os caminhos');

  // pedestres de fundo: o fixo não se mexe, o móvel abre espaço do tamanho dos dois
  const off = desviarPedestres([{ x: 0, z: 0, fixo: true, raio: 0.24 }, { x: 0.1, z: 0, raio: 0.23 }]);
  exige(Math.hypot(...off[0]) < 1e-9, 'pedestre fixo (personagem) foi mexido');
  exige(Math.hypot(0.1 + off[1][0], off[1][1]) > 0.44, `pedestre não abriu espaço do personagem (${JSON.stringify(off)})`);
  const antes = desviarPedestres([{ x: 0, z: 0, movel: true }, { x: 0.2, z: 0.1, movel: true }]);
  exige(Math.abs(Math.hypot(0.2 + antes[1][0] - antes[0][0], 0.1 + antes[1][1] - antes[0][1]) - 0.46) < 0.05, `desvio V6 de pedestres mudou (${JSON.stringify(antes)})`);

  // cozinha de verdade: a mesa do cenário fica no caminho
  const semDoc = typeof globalThis.document === 'undefined';
  if (semDoc) globalThis.document = { createElement: () => new Canvas2D(), getElementById: () => null, querySelectorAll: () => [] };
  try {
    const scene = new THREE.Scene();
    const f = criarFundos(scene, { lotes: true });
    f.aplicar({ sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight() }, { fundo: 'cozinha', v4: true, v5: true, v6: true, v7: true, horario: 'dia', clima: 'limpo' });
    const ctx = ctxDe(7, { scene, lotes: true, dimAtual: () => f.dimAtual(), pegadasAtuais: () => f.pegadasAtuais(), layoutAtual: () => f.rotasAtuais(), ehInterno: () => true });
    const def = { inicio: 0, fim: 4, personagens: [{ id: 'guia', preset: 'mundinho', pos: [-4.3, -2.8], movimentos: [{ para: [-4.3, 3.8], de: 0.3, ate: 3.5 }] }] };
    const c = construirCena(def, ctx); c.grp.visible = true; atualizarCena(c, 0.05, []);
    const fundo = c.caminhosV7?.fundo;
    exige(fundo?.name?.startsWith('fundo:cozinha'), `caminhos V7 sem o fundo da cozinha (${fundo?.name})`);
    const ts = TEMPOS.filter((t) => t <= 4);
    const col = colisoesV7(c, ts, { fundo, trajeto });
    exige(col.length === 0, `na cozinha ainda atravessa: ${JSON.stringify(col)}`);
    const r = construirCena({ ...def, personagens: [{ ...def.personagens[0], desviar: false }] }, ctx); r.grp.visible = true; atualizarCena(r, 0.05, []);
    const colR = colisoesV7(r, ts, { fundo, trajeto: (e, t) => trajeto(e, t) });
    // "desviar": false não é acusado (escolha do autor); o caminho reto passa pela mesa
    exige(colR.length === 0 && Math.abs(trajeto(r.ents.guia, 1.8).x + 4.3) < 1e-6, '"desviar": false na cozinha mudou o caminho reto');
    c.grp.visible = false; r.grp.visible = false;
  } catch (e) { falhas.push(`cozinha V7: ${e.message}`); } finally { if (semDoc) delete globalThis.document; }

  // validador: "pos" de pé dentro de objeto
  const caixaAsset = (o) => (o.asset === 'mesa' ? { centro: new THREE.Vector3(0, 0.4, 0), tamanho: [1.6, 0.8, 0.9] } : null);
  const cenas = [{ inicio: 0, objetos: [{ id: 'mesa', asset: 'mesa', pos: [0, 0] }], personagens: [{ id: 'c', pos: [0.2, 0.1] }, { id: 'd', pos: [0.1, 0], acoes: [{ clip: 'sit' }] }, { id: 'e', pos: [3, 3] }] }];
  const avisos = avisosPosV7(cenas, { caixaAsset });
  exige(avisos.length === 1 && avisos[0].includes('"c"') && avisos[0].includes('mesa'), `validador não avisou só o "pos" dentro da mesa (${JSON.stringify(avisos)})`);
  // V7.2: casa por dentro (v72_casas.js) — quem anda de fora para a sala entra pelo vão da porta, sem atravessar parede
  {
    const dc = { inicio: 0, fim: 8, objetos: [{ id: 'casa', asset: 'casa_simples', pos: [0, 0], params: { portaAberta: true } }],
      personagens: [{ id: 'a', preset: 'homem', pos: [0, 9], movimentos: [{ para: [0, 0.3, 0], de: 0.5, ate: 7 }] }] };
    const cc = construirCena(dc, ctxDe(7)); atualizarCena(cc, 0.1, []);
    const tt = Array.from({ length: 81 }, (_, i) => i / 10);
    const colc = colisoesV7(cc, tt, { trajeto });
    exige(colc.length === 0, `entrando na casa atravessa: ${JSON.stringify(colc).slice(0, 300)}`);
    const fim = trajeto(cc.ents.a, 7.5);
    exige(Math.hypot(fim.x, fim.z) < 0.4, `não chegou dentro da casa (${fim.x.toFixed(2)}, ${fim.z.toFixed(2)})`);
  }
  return falhas;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = testarColisao72V7();
  console.log(f.length ? f.map((x) => '✗ ' + x).join('\n') : 'colisao72 V7: ok');
  process.exit(f.length ? 1 : 0);
}
