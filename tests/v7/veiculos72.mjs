// Autoteste da V7.2 (veículos por dentro, assets/scenery/v72_veiculos.js): com "versao": 7 os ids de veículo montam o
// modelo novo; V1–V6 seguem com o antigo. Confere em cada modelo: monta sem erro e sem NaN, apoiado no chão, vidro
// transparente chamado "vidro" (fechados), piso fechado (raios de cima não chegam ao chão), rodas que giram, assentos válidos com almofada debaixo e cabeça cabendo sob
// o teto, custo em desenhos e o mesmo resultado duas vezes. Monta também uma cena V7 com o mascote sentado no carro
// que anda ("assento") e confere que ele vai junto, sentado no banco, e que o capim debaixo de um ônibus é podado.
// Roda sozinho (node tests/v7/veiculos72.mjs, sai ≠ 0 se falhar) ou por testarVeiculos72V7().
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { makeScenery, SCENERY } from '../../assets/index.js';
import { MODELOS_V7, definirVersaoCenario } from '../../assets/scenery/kit.js';
import { IDS_VEICULOS_V7 } from '../../assets/scenery/v72_veiculos.js';
import { construirCena, atualizarCena } from '../../engine/cena.js';
import { marcarVegetacao } from '../../engine/vegetacao_v72.js';

const ABERTOS = /^(moto|scooter|bicicleta|bicicleta_infantil|conversivel|carro_conversivel_\w+)$/;
const MAX_DESENHOS = 20; // malhas visíveis por veículo (antes de fundir; a cena funde as que não mexem)
const CABECA = 1.28; // topo da cabeça acima da almofada, sentado (mascote com boné; medido pelo clip "sit")

function medir(g) {
  g.updateMatrixWorld(true);
  let malhas = 0; let nan = false; let vidro = null; const sol = []; let rodas = 0; let soma = 0;
  g.traverse((o) => {
    if (o.userData.wheelRadius) rodas++;
    if (!o.isMesh || !o.visible) return;
    malhas++;
    if (o.material.name === 'vidro') vidro = o.material;
    const a = o.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i++) { if (!Number.isFinite(a[i])) { nan = true; break; } soma += a[i] * ((i % 7) + 1); }
  });
  const caixa = new THREE.Box3().setFromObject(g);
  return { malhas, nan, vidro, rodas, caixa, soma, sol };
}

export function testarVeiculos72V7() {
  const falhas = [];
  const ids = [...new Set([...IDS_VEICULOS_V7, 'taxi', 'van', 'jipe', 'carro_perua'])];
  if (ids.length < 70) falhas.push(`veículos V7: só ${ids.length} ids com modelo novo (esperado ≥ 70)`);
  for (const id of ['carro_sedan', 'carro_hatch', 'suv', 'picape', 'carro_policia', 'viatura', 'ambulancia', 'onibus', 'caminhao_bau', 'moto', 'bicicleta', 'carro_sedan_azul']) {
    if (!MODELOS_V7[id]) falhas.push(`veículos V7: "${id}" sem modelo V7`);
  }
  const rc = new THREE.Raycaster();
  const pisosVistos = new Set();
  try {
    // V1–V6: o make antigo (sem interior)
    definirVersaoCenario(6);
    for (const id of ['carro_sedan', 'onibus', 'moto']) {
      const g = makeScenery(id);
      if (g.userData.interiorV7 || g.userData.assentos) falhas.push(`veículos V7: "${id}" mudou fora da V7`);
    }
    definirVersaoCenario(7);
    for (const id of ids) {
      let g;
      try { g = makeScenery(id, id === 'carro_policia' ? { sirene: true } : {}); } catch (e) { falhas.push(`veículos V7: "${id}" não monta: ${e.message}`); continue; }
      const m = medir(g);
      const nome = `veículos V7: "${id}"`;
      if (!g.userData.interiorV7) falhas.push(`${nome} não usou o modelo V7`);
      if (m.nan) falhas.push(`${nome} tem vértice NaN`);
      if (m.caixa.min.y < -0.03 || m.caixa.min.y > 0.03) falhas.push(`${nome} não está apoiado no chão (y mín ${m.caixa.min.y.toFixed(3)})`);
      if (m.malhas > MAX_DESENHOS) falhas.push(`${nome} com ${m.malhas} malhas (máx ${MAX_DESENHOS})`);
      if (m.rodas < 2) falhas.push(`${nome} com ${m.rodas} rodas que giram`);
      if (!ABERTOS.test(id)) {
        if (!m.vidro) falhas.push(`${nome} sem material "vidro"`);
        else if (!m.vidro.transparent || m.vidro.opacity > 0.4 || m.vidro.depthWrite) falhas.push(`${nome}: vidro não é transparente (opacity ${m.vidro.opacity})`);
      }
      // assentos: almofada debaixo do quadril, cabeça sob o teto
      const assentos = g.userData.assentos;
      if (!assentos?.length) { falhas.push(`${nome} sem userData.assentos`); continue; }
      const solidas = []; g.traverse((o) => { if (o.isMesh && o.material.name !== 'vidro') solidas.push(o); });
      for (const a of assentos) {
        if (!Array.isArray(a.pos) || a.pos.length !== 3 || !(a.altura > 0.2) || typeof a.nome !== 'string') { falhas.push(`${nome}: assento mal formado ${JSON.stringify(a)}`); continue; }
        const ya = a.pos[1] + a.altura;
        rc.set(new THREE.Vector3(a.pos[0], ya + 0.25, a.pos[2] + 0.06), new THREE.Vector3(0, -1, 0)); rc.far = 1;
        const baixo = rc.intersectObjects(solidas, false)[0];
        if (!baixo || Math.abs(baixo.point.y - ya) > 0.05) falhas.push(`${nome}: assento "${a.nome}" sem almofada na altura ${ya.toFixed(2)} (achou ${baixo ? baixo.point.y.toFixed(2) : 'nada'})`);
        if (ABERTOS.test(id)) continue;
        rc.set(new THREE.Vector3(a.pos[0], ya + 0.9, a.pos[2] - 0.05), new THREE.Vector3(0, 1, 0)); rc.far = 2;
        const cima = rc.intersectObjects(solidas, false)[0];
        if (cima && cima.distance + 0.9 < CABECA + 0.02) falhas.push(`${nome}: cabeça de quem senta em "${a.nome}" bate no teto (folga ${(cima.distance + 0.9 - CABECA).toFixed(2)})`);
      }
      // piso fechado: raios para baixo numa grade sobre a cabine (entre os assentos) sempre batem em algo acima do chão
      const forma = JSON.stringify([assentos, m.caixa.min.toArray().map((v) => v.toFixed(2)), m.caixa.max.toArray().map((v) => v.toFixed(2))]);
      if (!ABERTOS.test(id) && !pisosVistos.has(forma)) { // as variações de cor têm o mesmo piso
        pisosVistos.add(forma);
        const xs = assentos.map((a) => Math.abs(a.pos[0])); const zs = assentos.map((a) => a.pos[2]);
        const xm = Math.max(...xs) + 0.2; const y0 = Math.min(...assentos.map((a) => a.pos[1] + a.altura)) + 0.6;
        let buracos = 0; let exemplo = null;
        for (let z = Math.min(...zs) - 0.35; z <= Math.max(...zs) + 0.35; z += 0.1) {
          for (let x = -xm; x <= xm + 1e-6; x += 0.1) {
            rc.set(new THREE.Vector3(x, y0, z), new THREE.Vector3(0, -1, 0)); rc.far = y0 + 1;
            const h = rc.intersectObjects(solidas, false)[0];
            if (!h || h.point.y < 0.06) { buracos++; exemplo ||= [x, z].map((v) => v.toFixed(2)).join(', '); }
          }
        }
        if (buracos) falhas.push(`${nome}: piso com ${buracos} furo(s) por onde se vê o chão (ex.: x, z = ${exemplo})`);
      }
      // determinístico
      if (medir(makeScenery(id, id === 'carro_policia' ? { sirene: true } : {})).soma !== m.soma) falhas.push(`${nome} muda de uma montagem para outra`);
    }
    // cena V7: mascote sentado no carro que anda
    const scene = new THREE.Scene();
    const def = {
      inicio: 0, fim: 3,
      objetos: [{ id: 'carro', asset: 'carro_sedan', pos: [0, 0], movimentos: [{ de: 0.5, ate: 2.5, para: [0, 6] }] }],
      personagens: [{ id: 'guia', preset: 'mundinho', pos: [3, 3], assento: 'carro' }, { id: 'amigo', preset: 'mundinho', pos: [3, 4], assento: { veiculo: 'carro', nome: 'passageiro' } }],
    };
    const cena = construirCena(def, { scene, versao: 7, visual: {}, lotes: false, cenas: [def], cameraEm: () => null });
    const carro = cena.ents.carro; const guia = cena.ents.guia;
    const P = new THREE.Vector3(); const C = new THREE.Vector3();
    for (const t of [0.2, 1.5, 2.9]) {
      atualizarCena(cena, t, []);
      scene.updateMatrixWorld(true);
      guia.ch.joints.hips.getWorldPosition(P);
      const banco = carro.obj.userData.assentos[0];
      carro.obj.localToWorld(C.set(banco.pos[0], banco.pos[1] + banco.altura, banco.pos[2]));
      if (Math.hypot(P.x - C.x, P.z - C.z) > 0.15 || Math.abs(P.y - (C.y + 0.045)) > 0.06) falhas.push(`veículos V7: em ${t}s o quadril do mascote (${P.toArray().map((v) => v.toFixed(2))}) não está no banco do motorista (${C.toArray().map((v) => v.toFixed(2))})`);
    }
    if (carro.holder.position.z < 5) falhas.push('veículos V7: o carro da cena de teste não andou');
    // poda: capim plantado debaixo de um ônibus parado some (fica bem abaixo do chão); o de fora continua
    {
      const sc = new THREE.Scene();
      const capim = marcarVegetacao(new THREE.InstancedMesh(new THREE.ConeGeometry(0.05, 0.4, 4), new THREE.MeshBasicMaterial(), 3));
      [[0, 0], [0.8, 3.5], [6, 6]].forEach(([x, z], i) => capim.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.2, z)));
      sc.add(capim);
      const d = { inicio: 0, fim: 2, objetos: [{ id: 'bus', asset: 'onibus', pos: [0, 0] }], personagens: [] };
      const cn = construirCena(d, { scene: sc, versao: 7, visual: {}, lotes: false, cenas: [d], cameraEm: () => null });
      cn.grp.visible = true;
      atualizarCena(cn, 1, []);
      const y = (i) => { const M = new THREE.Matrix4(); capim.getMatrixAt(i, M); return new THREE.Vector3().setFromMatrixPosition(M).y; };
      if (y(0) > -1 || y(1) > -1) falhas.push(`veículos V7: capim debaixo do ônibus não foi podado (y ${y(0).toFixed(2)}, ${y(1).toFixed(2)})`);
      if (Math.abs(y(2) - 0.2) > 1e-6) falhas.push('veículos V7: a poda tirou capim fora do ônibus');
    }
  } catch (e) {
    falhas.push(`veículos V7: erro ${e.stack?.split('\n').slice(0, 3).join(' | ')}`);
  } finally {
    definirVersaoCenario(0);
  }
  return falhas;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const f = testarVeiculos72V7();
  for (const x of f) console.log('✗', x);
  console.log(f.length ? `${f.length} falha(s)` : `veículos V7 ok (${Object.keys(SCENERY).length} assets no catálogo)`);
  process.exit(f.length ? 1 : 0);
}
