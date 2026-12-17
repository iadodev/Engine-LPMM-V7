// Autoteste da V7.2 (casas e prédios por dentro, assets/scenery/v72_casas.js), só com "versao": 7.
// Confere: os ids antigos ganham modelo V7 (V1–V6 seguem com o make antigo), vidro "vidro" transparente, janelas em
// userData com vão de verdade (raio de fora bate no vidro; janela aberta deixa o raio entrar no cômodo), cômodos e
// móveis por dentro, escada no sobrado, poucos desenhos, base no chão, repetível, LOD do interior e a câmera "janela".
// Roda sozinho (node tests/v7/casas72.mjs, sai ≠ 0 se falhar; --medir imprime desenhos e triângulos) ou por
// testarCasas72V7().
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { SCENERY, makeScenery } from '../../assets/index.js';
import { MODELOS_V72, ligarLodV72, expandirCameraJanela, pegadasV72 } from '../../assets/scenery/v72_casas.js';
import { distPegada, RAIO_ROTA } from '../../engine/caminhos.js';
import { prepararStoryboard } from '../../engine/padroes.js';

const CASAS = ['casa_simples', 'casa_colonial', 'sobrado', 'casa_moderna', 'casa_rural', 'casa_praia', 'chale', 'casa_madeira', 'casa_tijolo',
  'sobrado_moderno', 'casa_palafita', 'casa_sobrado', 'casa_tabuas', 'casa_vila', 'kitnet', 'casa_terrea_azul', 'casa_varanda_verde',
  'casa_sobrado_rosa', 'casa_laje_branca', 'casa_garagem_bege', 'casa_muro_lilas', 'loja', 'loja_padaria', 'casa_em_obra', 'galpao', 'celeiro'];
const SEM_VIDRO = new Set(['casa_em_obra']); // obra: vão sem esquadria
const CONJUNTOS = ['casa_geminada', 'casas_geminadas', 'casa_comunidade'];
const PREDIOS = ['predinho', 'predio_apartamentos', 'predio_residencial', 'predio_comercial', 'hotel', 'predio_baixo_cinza', 'predio_varandas_azul', 'predio_espelhado_verde'];
const MAX_DESENHOS = { casa: 8, conjunto: 30, predio: 8 };

function medir(g) {
  let malhas = 0; let tri = 0; let luzes = 0; const vidros = [];
  g.traverse((o) => {
    if (o.isLight) luzes++;
    if (!o.isMesh) return;
    malhas++;
    tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    if (o.material?.name === 'vidro') vidros.push(o);
  });
  return { malhas, tri: Math.round(tri), luzes, vidros };
}
function assinatura(g) {
  let h = 0;
  g.traverse((o) => { if (o.isMesh) { const a = o.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 97) h = (h * 31 + Math.round(a[i] * 1000)) | 0; h = (h + a.length) | 0; } });
  return h;
}
// de fora (canto da grade), andando com a folga de caminhos.js (RAIO_ROTA): quais cômodos do térreo dá para alcançar
function alcance(g) {
  g.updateMatrixWorld(true);
  const obs = (pegadasV72(g) || []).filter((p) => p.y1 > 0.25 && p.y0 < 1.3);
  const b = new THREE.Box3().setFromObject(g); const inv = g.matrixWorld.clone().invert();
  const h = 0.08; const x0 = b.min.x - 1.5; const z0 = b.min.z - 1.5;
  const nx = Math.ceil((b.max.x - b.min.x + 3) / h); const nz = Math.ceil((b.max.z - b.min.z + 3) / h);
  const livre = (i, k) => obs.every((o) => distPegada(o, x0 + i * h, z0 + k * h) >= RAIO_ROTA);
  const vis = new Uint8Array(nx * nz); const fila = [0]; vis[0] = 1;
  for (let q = 0; q < fila.length; q++) {
    const id = fila[q]; const i = id % nx; const k = (id - i) / nx;
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di; const c = k + dk; if (a < 0 || c < 0 || a >= nx || c >= nz) continue; const n = c * nx + a; if (vis[n]) continue; vis[n] = livre(a, c) ? 1 : 2; if (vis[n] === 1) fila.push(n); }
  }
  const v = new THREE.Vector3(); const r = [];
  for (const c of (g.userData.comodosV72 || []).filter((c) => (c.andar ?? 0) === 0)) {
    let ok = false;
    for (let k = 0; k < nz && !ok; k++) for (let i = 0; i < nx && !ok; i++) { if (vis[k * nx + i] !== 1) continue; v.set(x0 + i * h, 0, z0 + k * h).applyMatrix4(inv); ok = v.x > c.x0 + 0.15 && v.x < c.x1 - 0.15 && v.z > c.z0 + 0.15 && v.z < c.z1 - 0.15; }
    r.push([c.tipo, ok]);
  }
  return r;
}
function primeiroToque(g, de, dir) {
  g.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(new THREE.Vector3(...de), new THREE.Vector3(...dir).normalize(), 0, 30);
  const alvos = []; g.traverse((o) => { if (o.isMesh && o.visible) alvos.push(o); });
  return rc.intersectObjects(alvos, false)[0] || null;
}

export async function testarCasas72V7({ medirTudo = false } = {}) {
  const falhas = []; const medidas = {};
  try {
    for (const id of [...CASAS, ...CONJUNTOS, ...PREDIOS]) {
      const def = SCENERY[id];
      if (!def) { falhas.push(`${id}: não existe`); continue; }
      if (!def.v72) { falhas.push(`${id}: sem modelo V7.2`); continue; }
      // V1–V6: o make antigo, sem nada da V7.2
      const velho = makeScenery(id);
      if (velho.userData.casaV72 || medir(velho).vidros.length) falhas.push(`${id}: o modelo antigo (V1–V6) mudou`);
      const g = makeScenery(id, { v72: true });
      const m = medir(g); medidas[id] = m;
      const tipo = CONJUNTOS.includes(id) ? 'conjunto' : PREDIOS.includes(id) ? 'predio' : 'casa';
      if (m.malhas > MAX_DESENHOS[tipo]) falhas.push(`${id}: ${m.malhas} desenhos (máx. ${MAX_DESENHOS[tipo]})`);
      if (!m.vidros.length && !SEM_VIDRO.has(id)) falhas.push(`${id}: sem vidro "vidro"`);
      for (const v of m.vidros) {
        const mt = v.material;
        if (!mt.transparent || mt.depthWrite || mt.opacity < 0.2 || mt.opacity > 0.4 || mt.roughness > 0.2) { falhas.push(`${id}: vidro fora do padrão (transparente, ~0.24, sem depthWrite, liso)`); break; }
      }
      if (m.luzes > (tipo === 'casa' ? 1 : 2)) falhas.push(`${id}: ${m.luzes} luzes pontuais (o Rust usa até 4 por quadro)`);
      const ud = g.userData;
      if (!ud.interior?.isObject3D || !(ud.lodInterior > 0)) falhas.push(`${id}: sem userData.interior/lodInterior`);
      if (!Array.isArray(ud.janelas) || !ud.janelas.length) falhas.push(`${id}: sem userData.janelas`);
      if (!medir(ud.interior).tri) falhas.push(`${id}: interior vazio`);
      const caixa = new THREE.Box3().setFromObject(g);
      if (Math.abs(caixa.min.y) > 0.01) falhas.push(`${id}: base fora do chão (y mínimo ${caixa.min.y.toFixed(3)})`);
      if (assinatura(makeScenery(id, { v72: true })) !== assinatura(g)) falhas.push(`${id}: não é repetível`);
      for (const j of ud.janelas || []) {
        const n = j.normal; const len = Math.hypot(n[0], n[1], n[2]);
        if (Math.abs(len - 1) > 1e-3 || Math.abs(n[1]) > 1e-6) { falhas.push(`${id}: janela ${j.i} com normal inválida`); break; }
      }
    }
    // vão de verdade: de fora, pelo meio da janela, o raio bate no vidro; aberta, entra até o interior
    for (const id of ['casa_simples', 'casa_sobrado', 'predinho', 'kitnet']) {
      const g = makeScenery(id, { v72: true });
      const j = g.userData.janelas.find((x) => x.livre) || g.userData.janelas[0];
      const P = j.pos.map((v, k) => v + j.normal[k] * 1.5);
      const meio = [P[0] + 0.25 * (j.normal[2] ? 1 : 0), P[1] - j.altura * 0.25, P[2] + 0.25 * (j.normal[0] ? 1 : 0)];
      const dir = j.normal.map((v) => -v);
      const h = primeiroToque(g, meio, dir);
      if (!h || h.object.material?.name !== 'vidro') falhas.push(`${id}: raio pela janela ${j.i} não bate no vidro (${h?.object.name ?? 'nada'})`);
      const ab = makeScenery(id, { v72: true, janelaAberta: j.i });
      const h2 = primeiroToque(ab, meio, dir);
      if (h2 && h2.distance < 1.5 + 0.4) falhas.push(`${id}: janela ${j.i} aberta não deixa ver o cômodo (${h2.object.name})`);
      // parede cheia ao lado da janela (fora do vão): bate na casca
      const lado = [P[0] - (j.largura / 2 + 0.25) * (j.normal[2] ? Math.sign(j.normal[2]) : 0), P[1], P[2] + (j.largura / 2 + 0.25) * (j.normal[0] ? Math.sign(j.normal[0]) : 0)];
      const h3 = primeiroToque(g, lado, dir);
      if (!h3 || h3.object.name !== 'v72_casca_opaco') falhas.push(`${id}: parede ao lado da janela ${j.i} não é sólida (${h3?.object.name ?? 'nada'})`);
    }
    // toda janela tem vidro no vão (moldura alinhada com o buraco da parede, em todos os lados)
    for (const id of ['casa_simples', 'casa_sobrado', 'casa_colonial', 'casa_geminada', 'casa_comunidade', 'predinho', 'kitnet']) {
      const g = makeScenery(id, { v72: true });
      const ruins = [];
      for (const j of g.userData.janelas) {
        const t = [j.normal[2], 0, -j.normal[0]];
        const de = [0, 1, 2].map((k) => j.pos[k] + j.normal[k] * 1.5 + t[k] * j.largura * 0.25 - (k === 1 ? j.altura * 0.25 : 0));
        const h = primeiroToque(g, de, j.normal.map((v) => -v));
        if (!h || h.object.material?.name !== 'vidro') ruins.push(`${j.i}(${j.lado})`);
      }
      if (ruins.length) falhas.push(`${id}: janelas sem vidro no vão: ${ruins.join(', ')}`);
    }
    // caminhos.js: paredes, móveis e escada viram pegadas pequenas; porta aberta deixa entrar e chegar a todo cômodo do
    // térreo (portas internas de 1 m, passagem entre a TV e a mesinha); porta fechada não deixa entrar
    for (const id of ['casa_simples', 'sobrado', 'casa_colonial', 'kitnet', 'casa_muro_lilas', 'predinho', 'galpao', 'celeiro', 'loja']) {
      const g = makeScenery(id, { v72: true, portaAberta: true });
      g.position.set(3, 0, -2); g.rotation.y = 0.5;
      const ud = g.userData;
      if (!ud.pegadasV7?.length || !ud.portas?.length) { falhas.push(`${id}: sem userData.pegadasV7/portas`); continue; }
      const pw = pegadasV72(g);
      if (pw.some((p) => !(p.hx > 0 && p.hz > 0 && Math.min(p.hx, p.hz) < 2.5 && Math.max(p.hx, p.hz) < 20 && Number.isFinite(p.x + p.z + p.c + p.s)))) falhas.push(`${id}: pegada inválida ou grande demais (caminhos.js a ignoraria)`);
      if (!['galpao', 'celeiro', 'loja', 'predinho'].includes(id) && !pw.some((p) => p.nome === 'sofa')) falhas.push(`${id}: sofá sem pegada`);
      const fora = alcance(g).filter(([, ok]) => !ok).map(([t]) => t);
      if (fora.length) falhas.push(`${id}: com a porta aberta, quem anda não chega em ${fora.join(', ')}`);
      if (!['galpao', 'celeiro'].includes(id)) {
        const f = makeScenery(id, { v72: true }); f.position.copy(g.position); f.rotation.copy(g.rotation);
        if (alcance(f).some(([, ok]) => ok)) falhas.push(`${id}: com a porta fechada, quem anda entra assim mesmo`);
      }
    }
    // gente andando para dentro da casa: a cena V7 abre a porta e põe o pé no piso do térreo (0,3 m)
    {
      const sb = { versao: 7, cenas: [{ dur: 4, objetos: [{ id: 'c1', asset: 'casa_simples', pos: [0, 0] }, { id: 'c2', asset: 'casa_vila', pos: [14, 0] }],
        personagens: [{ id: 'a', preset: 'mundinho', pos: [0, 7], movimentos: [{ para: [-1.5, 1.8] }] }] }] };
      const { sb: s } = prepararStoryboard(sb, {});
      const c = s.cenas[0];
      if (c.objetos.find((o) => o.id === 'c1').params?.portaAberta !== true) falhas.push('porta automática: andar para dentro deveria abrir a porta');
      if (c.objetos.find((o) => o.id === 'c2').params?.portaAberta) falhas.push('porta automática: abriu a porta de uma casa onde ninguém entra');
      const para = c.personagens[0].movimentos[0].para;
      if (para.length !== 3 || Math.abs(para[1] - 0.3) > 1e-6) falhas.push(`porta automática: o fim dentro de casa deveria ficar no piso (${JSON.stringify(para)})`);
    }
    // casa em obra: vão aberto (o raio entra no cômodo), sem luz pontual nem cópia acesa, laje com ferros de espera
    {
      const g = makeScenery('casa_em_obra', { v72: true });
      const j = g.userData.janelas.find((x) => x.livre) || g.userData.janelas[0];
      const de = j.pos.map((v, k) => v + j.normal[k] * 1.5);
      const h = primeiroToque(g, de, j.normal.map((v) => -v));
      if (h && h.distance < 1.5 + 0.4) falhas.push(`casa_em_obra: janela ${j.i} deveria ser um vão aberto (${h.object.name})`);
      if (!g.userData.semLampada || medir(g).luzes) falhas.push('casa_em_obra: obra não tem lâmpada');
    }
    // luz pontual vai para o cômodo da janela aberta (onde a câmera "janela" entra)
    for (const id of ['casa_sobrado', 'predinho']) {
      const g = makeScenery(id, { v72: true }); const js = g.userData.janelas;
      const j = js.find((x) => x.comodo && x.comodo !== 'sala' && x.comodoIdx !== undefined);
      const ab = makeScenery(id, { v72: true, janelaAberta: j.i });
      const c = ab.userData.comodosV72[j.comodoIdx]; let luz = null; ab.traverse((o) => { if (o.isLight) luz = o; });
      if (!luz || luz.position.x < c.x0 || luz.position.x > c.x1 || luz.position.z < c.z0 || luz.position.z > c.z1) falhas.push(`${id}: luz não está no cômodo da janela aberta ${j.i}`);
    }
    // cômodos: casa térrea com sala/cozinha/quarto/banheiro; sobrado com 2 andares e escada (degraus subindo)
    const tipos = (id) => new Set(makeScenery(id, { v72: true }).userData.comodosV72.map((c) => `${c.tipo}@${c.andar}`));
    for (const k of ['sala@0', 'cozinha@0', 'quarto@0', 'banheiro@0']) if (!tipos('casa_simples').has(k)) falhas.push(`casa_simples: falta ${k}`);
    for (const k of ['sala@0', 'cozinha@0', 'quarto@1', 'quarto2@1', 'banheiro@1']) if (!tipos('casa_sobrado').has(k)) falhas.push(`casa_sobrado: falta ${k}`);
    {
      const g = makeScenery('casa_sobrado', { v72: true }); g.updateMatrixWorld(true);
      const it = []; g.userData.interior.traverse((o) => { if (o.isMesh) it.push(o); });
      const alturas = [];
      for (const x of [-2.0, -0.5, 0.8]) {
        const rc = new THREE.Raycaster(new THREE.Vector3(x, 3.28, -3.4), new THREE.Vector3(0, -1, 0), 0, 4);
        const h = rc.intersectObjects(it, false)[0]; alturas.push(h ? h.point.y : -1);
      }
      if (!(alturas[0] < alturas[1] && alturas[1] < alturas[2] && alturas[0] > 0.4)) falhas.push(`casa_sobrado: escada não sobe (${alturas.map((v) => v.toFixed(2)).join(' → ')})`);
    }
    // LOD: perto mostra o interior com vidro transparente; longe esconde e troca o vidro (aceso à noite)
    for (const horario of ['dia', 'noite']) {
      const g = makeScenery('casa_simples', { v72: true });
      const raiz = new THREE.Group(); raiz.add(g);
      let cam = new THREE.Vector3(0, 2, 12);
      const cena = { extras: [], def: {}, ctx: { cameraEm: () => ({ pos: cam }), ambienteDe: () => ({ horario }) } };
      ligarLodV72(cena, g);
      if (cena.extras.length !== 1) { falhas.push('LOD: ligarLodV72 não registrou o gancho por quadro'); break; }
      cena.extras[0](0);
      if (!g.userData.interior.visible || g.userData.vidrosV72[0].material.name !== 'vidro') falhas.push(`LOD ${horario}: perto deveria mostrar o interior`);
      const acesos = []; g.userData.interior.traverse((o) => { if (o.isMesh && o.material.name === 'v72_interior_lampada') acesos.push(o); });
      if (horario === 'dia' && acesos.length) falhas.push('LOD dia: não deveria ter cópia acesa do interior');
      if (horario === 'noite') {
        if (!acesos.length) falhas.push('LOD noite: falta a cópia acesa do interior');
        else {
          if (acesos.some((o) => o.visible)) falhas.push('LOD noite: de perto o interior acende com a luz de verdade (cópia escondida)');
          cam = new THREE.Vector3(0, 2, 25); cena.extras[0](0.5);
          if (!g.userData.interior.visible || !acesos.every((o) => o.visible)) falhas.push('LOD noite: a 20 m o interior deveria aparecer aceso');
        }
      }
      cam = new THREE.Vector3(0, 2, 120); cena.extras[0](1);
      const mv = g.userData.vidrosV72[0].material;
      if (g.userData.interior.visible) falhas.push(`LOD ${horario}: longe deveria esconder o interior`);
      if (mv.transparent || mv.name.startsWith('vidro')) falhas.push(`LOD ${horario}: vidro de longe deveria ser opaco e sem o nome "vidro"`);
      if (horario === 'noite' && !(mv.emissiveIntensity > 0.3)) falhas.push('LOD noite: janela de longe deveria ficar acesa');
      let luz = null; g.traverse((o) => { if (o.isLight) luz = o; });
      if (luz && luz.intensity !== 0) falhas.push(`LOD ${horario}: luz pontual acesa com a casa longe`);
    }
    // câmera "janela": vira "chaves" de fora para dentro, abre a janela e não vaza para outra cena
    {
      const sb = { versao: 7, cenas: [
        { dur: 3, objetos: [{ id: 'c1', asset: 'casa_simples', pos: [2, -1], giro: 30 }], personagens: [], camera: { tipo: 'janela', alvo: 'c1' } },
        { dur: 3, objetos: [{ id: 'c1', asset: 'casa_simples', pos: [2, -1], giro: 30 }], personagens: [] },
      ] };
      const { sb: s } = prepararStoryboard(sb, {});
      const c = s.cenas[0]; const cam = c.camera;
      if (cam?.tipo !== 'chaves' || cam.chaves?.length !== 2) falhas.push(`câmera janela: esperava "chaves" com 2 pontos (${JSON.stringify(cam)?.slice(0, 80)})`);
      else {
        const o = c.objetos.find((x) => x.id === 'c1');
        if (o.params?.janelaAberta !== cam._janelaV72) falhas.push('câmera janela: a janela não ficou aberta');
        if (s.cenas[1].objetos.find((x) => x.id === 'c1').params?.janelaAberta !== undefined) falhas.push('câmera janela: a janela aberta vazou para outra cena');
        const g = makeScenery('casa_simples', { v72: true });
        const caixa = new THREE.Box3().setFromObject(g);
        const local = (p) => new THREE.Vector3(p[0] - 2, p[1], p[2] + 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), -30 * Math.PI / 180);
        if (caixa.containsPoint(local(cam.chaves[0].pos))) falhas.push('câmera janela: deveria começar fora da casa');
        if (!caixa.containsPoint(local(cam.chaves[1].pos))) falhas.push('câmera janela: deveria terminar dentro da casa');
        if (!(cam.chaves[0].t < cam.chaves[1].t)) falhas.push('câmera janela: tempos fora de ordem');
      }
      const ruim = { inicio: 0, fim: 3, objetos: [{ id: 'x', asset: 'arvore' }], camera: { tipo: 'janela', alvo: 'x' } };
      const av = expandirCameraJanela(ruim, []);
      if (ruim.camera || !av.length) falhas.push('câmera janela: alvo sem interior deveria avisar e cair na câmera automática');
    }
    if (Object.keys(MODELOS_V72).length < 25) falhas.push('poucos modelos V7.2');
  } catch (e) {
    falhas.push(`erro: ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  }
  if (medirTudo) return { falhas, medidas };
  return falhas;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const medirTudo = process.argv.includes('--medir');
  const r = await testarCasas72V7({ medirTudo });
  const f = medirTudo ? r.falhas : r;
  if (medirTudo) for (const [k, m] of Object.entries(r.medidas)) console.log(`${k.padEnd(24)} ${m.malhas} desenhos · ${m.tri} tri · ${m.luzes} luz`);
  if (f.length) { for (const x of f) console.log('✗ ' + x); process.exit(1); }
  console.log('casas por dentro da V7.2: tudo certo');
}
