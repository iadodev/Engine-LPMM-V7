// V7 — objetos para vídeos explicativos (estrutura "erro → rebobinar → acerto"):
//   agua_subindo   — água que sobe (enchente, cômodo alagando, caixa d'água enchendo): etapa = nível
//   vidro_trincado — painel de vidro que trinca a partir de um ponto de impacto: etapa = quanto trincou
//   choque_eletrico — faísca/raio azul entre dois pontos, piscando: etapa = intensidade (0 desliga)
//   titulo_arco    — título 3D amarelo em arco, letra por letra ("ENCANAMENTO", "RODAPÉ"): etapa = letras que já entraram
// Regras da V6 mantidas: tudo é função pura do tempo e da etapa; só posição/escala/visibilidade mudam por quadro
// (o exportador do motor Rust grava isso sem shader novo); materiais Standard ou Basic (os dois motores desenham igual).

import * as THREE from 'three';
import { register, mesh, rng } from './kit.js';
import { texturaDe } from '../../engine/imagens.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

// malha com material próprio (o mesh() do kit usa a paleta por cor); semSombra: o makeScenery não liga a sombra
function malha(geo, material, { pos, parent, sombra = false } = {}) {
  const m = new THREE.Mesh(geo, material);
  if (pos) m.position.set(...pos);
  m.castShadow = sombra; m.userData.semSombra = !sombra;
  if (parent) parent.add(m);
  return m;
}
const semSombra = (m) => { m.castShadow = false; m.userData.semSombra = true; return m; };
// junta geometrias não indexadas com position e normal numa só (1 desenho)
function juntarGeo(lista) {
  lista = lista.map((x) => (x.index ? x.toNonIndexed() : x));
  const out = new THREE.BufferGeometry();
  for (const nome of ['position', 'normal']) {
    const arr = new Float32Array(lista.reduce((n, x) => n + x.attributes[nome].array.length, 0));
    let o = 0; for (const x of lista) { arr.set(x.attributes[nome].array, o); o += x.attributes[nome].array.length; }
    out.setAttribute(nome, new THREE.BufferAttribute(arr, 3));
  }
  return out;
}

const TAU = Math.PI * 2;
const cl = (x) => Math.min(1, Math.max(0, x));
const sm = (x) => x * x * (3 - 2 * x);

// ================= ÁGUA QUE SOBE =================
register('agua_subindo', {
  category: 'natureza', label: 'Água subindo (V7)',
  description: 'Volume de água que sobe com a etapa (0 = seco, 1 = cheio até "altura"): enchente, cômodo alagando, caixa ou tanque enchendo. Superfície facetada que balança, bolhas subindo e brilhos. Ponha no lugar do cômodo/tanque; "paredes": true mostra um aquário de vidro em volta.',
  params: {
    largura: [6, 'largura (m, eixo X)'], comprimento: [6, 'comprimento (m, eixo Z)'], altura: [1.5, 'altura da água cheia (m)'],
    progress: [0.5, 'nível 0..1 (anime com "etapa")'], cor: ['#1e88e5', 'cor da água'], opacidade: [0.62, 'transparência (0..1)'],
    bolhas: [true, 'bolhas subindo'], paredes: [false, 'aquário de vidro em volta'], barrenta: [false, 'água de enchente (marrom)'],
  },
  variants: { comodo: {}, enchente: { barrenta: true, opacidade: 0.9 }, aquario: { paredes: true, opacidade: 0.7, largura: 2, comprimento: 1, altura: 1.2, progress: 0.85 }, tanque: { largura: 2, comprimento: 2, altura: 2 } },
  make(g, p) {
    const W = p.largura; const C = p.comprimento; const H = p.altura;
    const cor = p.barrenta ? '#8c7350' : p.cor;
    // enchente: topo mais claro e brilhante para não parecer chão de terra
    const corTopo = new THREE.Color(cor).lerp(new THREE.Color('#ffffff'), p.barrenta ? 0.34 : 0.3);
    const matVol = new THREE.MeshStandardMaterial({ color: cor, transparent: true, opacity: p.opacidade, roughness: 0.15, metalness: 0.05, depthWrite: false });
    const matTopo = new THREE.MeshStandardMaterial({ color: corTopo, transparent: true, opacity: Math.min(1, p.opacidade + 0.2), roughness: 0.1, metalness: 0.1, flatShading: true, depthWrite: false, side: THREE.DoubleSide });
    // volume: caixa de altura 1 com a base em y=0, esticada até o nível
    const vol = malha(new THREE.BoxGeometry(W, 1, C).translate(0, 0.5, 0), matVol, { parent: g });
    // superfície facetada (low poly): vértices com altura sorteada uma vez; o balanço é só posição/rotação
    const segX = Math.max(2, Math.round(W * 2)); const segZ = Math.max(2, Math.round(C * 2));
    const geoT = new THREE.PlaneGeometry(W, C, segX, segZ).rotateX(-Math.PI / 2);
    const r = rng(31); const pos = geoT.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const borda = Math.abs(Math.abs(pos.getX(i)) - W / 2) < 1e-4 || Math.abs(Math.abs(pos.getZ(i)) - C / 2) < 1e-4;
      if (!borda) pos.setY(i, (r() - 0.5) * 0.06);
    }
    geoT.computeVertexNormals();
    const topo = malha(geoT, matTopo, { parent: g });
    // brilhos na superfície (losangos claros que deslizam devagar)
    const matBrilho = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: p.barrenta ? 0.7 : 0.6, depthWrite: false });
    const geoB = new THREE.CircleGeometry(p.barrenta ? 0.2 : 0.09, 4).rotateX(-Math.PI / 2);
    const brilhos = [];
    const nb = Math.min(p.barrenta ? 60 : 14, Math.round(W * C * 0.4) + 3);
    for (let i = 0; i < nb; i++) brilhos.push({ sx: 1 + r() * 1.5, sz: 0.5 + r() * 0.6, x: (r() - 0.5) * W * 0.85, z: (r() - 0.5) * C * 0.85, f: r() * TAU, v: 0.15 + r() * 0.2 });
    const instB = semSombra(new THREE.InstancedMesh(geoB, matBrilho, nb)); instB.frustumCulled = false; g.add(instB);
    // bolhas: sobem do fundo até a superfície e recomeçam (função de t); instanciadas (1 desenho)
    const bolhas = [];
    let instBolhas = null;
    if (p.bolhas && !p.barrenta) {
      const matBolha = new THREE.MeshStandardMaterial({ color: '#e8f7ff', transparent: true, opacity: 0.7, roughness: 0.05, depthWrite: false });
      const n = Math.min(24, Math.round(W * C * 0.8) + 4);
      for (let i = 0; i < n; i++) bolhas.push({ s: 0.025 + r() * 0.04, x: (r() - 0.5) * W * 0.8, z: (r() - 0.5) * C * 0.8, f: r(), v: 0.25 + r() * 0.35, w: r() * TAU });
      instBolhas = semSombra(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), matBolha, n)); instBolhas.frustumCulled = false; g.add(instBolhas);
    }
    const M = new THREE.Matrix4(); const P = new THREE.Vector3(); const Q = new THREE.Quaternion(); const S = new THREE.Vector3(); const UP = new THREE.Vector3(0, 1, 0);
    // paredes de vidro (aquário)
    if (p.paredes) {
      const vidro = new THREE.MeshStandardMaterial({ color: '#eaf7ff', transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
      const borda = '#cfd8dc'; const e = 0.03; const Hc = H * 1.08;
      for (const [w, d, x, z] of [[W + e * 2, e, 0, C / 2 + e / 2], [W + e * 2, e, 0, -C / 2 - e / 2], [e, C, W / 2 + e / 2, 0], [e, C, -W / 2 - e / 2, 0]]) {
        malha(new THREE.BoxGeometry(w, Hc, d), vidro, { pos: [x, Hc / 2, z], parent: g });
      }
      mesh(new THREE.BoxGeometry(W + 0.12, 0.06, C + 0.12), borda, { pos: [0, 0.03, 0], parent: g });
      // aro de cima e quinas: o vidro fica quase invisível, o aro mostra o contorno do aquário
      const aro = juntarGeo([
        new THREE.BoxGeometry(W + 0.1, 0.04, 0.04).translate(0, Hc, C / 2 + e), new THREE.BoxGeometry(W + 0.1, 0.04, 0.04).translate(0, Hc, -C / 2 - e),
        new THREE.BoxGeometry(0.04, 0.04, C + 0.1).translate(W / 2 + e, Hc, 0), new THREE.BoxGeometry(0.04, 0.04, C + 0.1).translate(-W / 2 - e, Hc, 0),
        ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => new THREE.BoxGeometry(0.035, Hc, 0.035).translate(sx * (W / 2 + e), Hc / 2, sz * (C / 2 + e))),
      ]);
      malha(aro, new THREE.MeshStandardMaterial({ color: borda, roughness: 0.5 }), { parent: g, sombra: true });
    }
    let nivel = 0; let tAgora = 0;
    const pose = () => {
      const h = Math.max(0, H * nivel);
      const tem = h > 0.004;
      vol.visible = tem; topo.visible = tem;
      vol.scale.y = Math.max(h, 0.001);
      const onda = Math.sin(tAgora * 1.7) * 0.012;
      topo.position.y = h + onda;
      topo.rotation.x = Math.sin(tAgora * 1.1) * 0.006; topo.rotation.z = Math.sin(tAgora * 0.9 + 1) * 0.006;
      instB.visible = tem;
      brilhos.forEach((x, i) => {
        P.set(x.x + Math.sin(tAgora * x.v + x.f) * 0.25, h + onda + 0.035, x.z + Math.cos(tAgora * x.v * 0.8 + x.f) * 0.2);
        Q.setFromAxisAngle(UP, x.f + tAgora * 0.1); S.set(x.sx, 1, x.sz);
        instB.setMatrixAt(i, M.compose(P, Q, S));
      });
      instB.instanceMatrix.needsUpdate = true;
      if (instBolhas) {
        instBolhas.visible = tem && h > 0.15;
        Q.identity();
        bolhas.forEach((x, i) => {
          const k = (x.f + tAgora * x.v / Math.max(0.3, h)) % 1; // fração da subida
          P.set(x.x + Math.sin(tAgora * 3 + x.w) * 0.04, 0.05 + k * Math.max(0, h - 0.08), x.z + Math.cos(tAgora * 2.6 + x.w) * 0.04);
          S.setScalar(x.s * (0.7 + 0.5 * k));
          instBolhas.setMatrixAt(i, M.compose(P, Q, S));
        });
        instBolhas.instanceMatrix.needsUpdate = true;
      }
    };
    const set = (q) => { nivel = sm(cl(q)); pose(); };
    set(p.progress);
    g.userData.setProgress = set;
    // V7: câmera debaixo d'água (engine/submerso.js) lê o nível e o tamanho daqui
    g.userData.aguaV7 = {
      largura: W, comprimento: C, nivel: () => (topo.visible ? topo.position.y : 0),
      corSubmersa: p.barrenta ? '#5b4a30' : '#1d6fa5', alcance: p.barrenta ? 4 : 6.5,
    };
    g.userData.update = (t) => { tAgora = t; pose(); };
  },
});

// ================= VIDRO TRINCADO =================
register('vidro_trincado', {
  category: 'objetos', label: 'Vidro trincando (V7)',
  description: 'Painel de vidro com moldura que trinca a partir do ponto de impacto: etapa 0 = inteiro, 1 = todo trincado (teia de raios e anéis em PNG que cresce em 4 estágios). Bom para "a janela não aguentou", impacto e pressão.',
  params: {
    largura: [1.6, 'largura do vidro (m)'], altura: [1.2, 'altura do vidro (m)'], progress: [0, 'trinca 0..1 (anime com "etapa")'],
    impacto: [[0.15, 0.1], 'ponto do impacto [x, y] a partir do centro do vidro (m)'], moldura: ['#eceff1', 'cor da moldura'],
    elevacao: [0.9, 'altura da base do vidro (m)'], raios: [9, 'quantas trincas saem do impacto'], semente: [5, 'formato das trincas'],
  },
  variants: { janela: { largura: 1.2, altura: 1.0, elevacao: 1.0 }, vitrine: { largura: 3, altura: 2.2, elevacao: 0.2, raios: 12 } },
  make(g, p) {
    const W = p.largura; const H = p.altura; const y0 = p.elevacao + H / 2;
    const vidro = new THREE.MeshStandardMaterial({ color: '#cfeeff', transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide });
    const pane = malha(new THREE.BoxGeometry(W, H, 0.02), vidro, { pos: [0, y0, 0], parent: g });
        const e = 0.07;
    for (const [w, h, x, y] of [[W + e * 2, e, 0, y0 + H / 2 + e / 2], [W + e * 2, e, 0, y0 - H / 2 - e / 2], [e, H, -W / 2 - e / 2, y0], [e, H, W / 2 + e / 2, y0]]) {
      mesh(new THREE.BoxGeometry(w, h, 0.08), p.moldura, { pos: [x, y, 0], parent: g });
    }
    if (p.elevacao > 0.05) for (const x of [-W / 2 - e / 2, W / 2 + e / 2]) mesh(new THREE.BoxGeometry(e * 0.8, p.elevacao, 0.08), p.moldura, { pos: [x, p.elevacao / 2, 0], parent: g });
    // V7: trinca = imagem PNG (assets/texturas/rachaduras/rachadura_teia_1..4) colada no vidro, centrada no impacto;
    // cresce trocando de estágio. Os traços 3D antigos só ficam como reserva se a imagem não puder ser lida.
    const [ix0, iy0] = p.impacto;
    const estagios = [1, 2, 3, 4].map((k) => texturaDe(`rachadura_teia_${k}`));
    if (estagios.every(Boolean)) {
      const S = 2 * Math.max(W, H); // a imagem cobre 2× o vidro: o impacto pode ficar em qualquer ponto sem sair da imagem
      const geo = new THREE.PlaneGeometry(W, H);
      const uv = geo.attributes.uv; const ps = geo.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (ps.getX(i) - ix0) / S, 0.5 + (ps.getY(i) - iy0) / S);
      const planos = estagios.map((tex, k) => {
        const m = malha(geo, new THREE.MeshBasicMaterial({ map: tex, color: '#ffffff', transparent: true, depthWrite: false, side: THREE.DoubleSide }), { pos: [0, y0, 0.012], parent: g });
        m.name = `trinca_${k + 1}`; m.visible = false; m.renderOrder = 2;
        return m;
      });
      const set = (q) => {
        const k = cl(q);
        const i = k <= 0.02 ? -1 : Math.min(3, Math.floor(k * 4 * 0.9999));
        planos.forEach((m, j) => { m.visible = j === i; });
        vidro.opacity = 0.32 + 0.12 * k;
      };
      set(p.progress);
      g.userData.setProgress = set;
      return;
    }
    // trincas: segmentos finos (caixa com o pivô no começo); cada um cresce na sua janela da etapa
    const matT = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const r = rng(p.semente * 97 + 3);
    const [ix, iy] = p.impacto;
    const segs = []; // { x, y, ang, len, gr, a0, a1 } — viram instâncias de uma malha só (1 desenho)
    const dentro = (x, y) => Math.abs(x) <= W / 2 - 0.01 && Math.abs(y) <= H / 2 - 0.01;
    const add = (x, y, ang, len, a0, a1, gr = 1) => segs.push({ x, y, ang, len, gr, a0, a1 });
    const nR = Math.max(3, Math.round(p.raios));
    const pontasRaio = [];
    for (let k = 0; k < nR; k++) {
      let ang = ((k + r() * 0.6) / nR) * TAU; let x = ix; let y = iy;
      const pontos = [];
      const passos = 4;
      for (let s = 0; s < passos; s++) {
        const len = (0.12 + r() * 0.22) * Math.min(W, H) * 0.9;
        let nx = x + Math.cos(ang) * len; let ny = y + Math.sin(ang) * len;
        if (!dentro(nx, ny)) { // corta na moldura
          const f = Math.min(Math.abs((W / 2 - 0.01 - Math.sign(Math.cos(ang)) * x) / (Math.cos(ang) * len || 1e-6)), Math.abs((H / 2 - 0.01 - Math.sign(Math.sin(ang)) * y) / (Math.sin(ang) * len || 1e-6)), 1);
          nx = x + Math.cos(ang) * len * f; ny = y + Math.sin(ang) * len * f;
        }
        const L = Math.hypot(nx - x, ny - y);
        if (L < 0.01) break;
        const a0 = 0.05 + (s / passos) * 0.55 + r() * 0.05; const a1 = a0 + 0.18;
        add(x, y, Math.atan2(ny - y, nx - x), L, a0, a1, 1.3 - s * 0.2);
        pontos.push([nx, ny]);
        x = nx; y = ny; ang += (r() - 0.5) * 0.7;
        if (!dentro(x + Math.cos(ang) * 0.02, y + Math.sin(ang) * 0.02)) break;
      }
      pontasRaio.push(pontos);
    }
    // anéis: ligam pontos de raios vizinhos (teia), depois dos raios
    for (const nivel of [0, 1]) {
      for (let k = 0; k < nR; k++) {
        const A = pontasRaio[k][nivel]; const B = pontasRaio[(k + 1) % nR][nivel];
        if (!A || !B) continue;
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (L > Math.min(W, H) * 0.6) continue;
        const a0 = 0.55 + nivel * 0.2 + r() * 0.08;
        add(A[0], A[1], Math.atan2(B[1] - A[1], B[0] - A[0]), L, a0, a0 + 0.15, 0.8);
      }
    }
    const trincas = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.012, 0.006).translate(0.5, 0, 0), matT, segs.length);
    semSombra(trincas); trincas.frustumCulled = false; g.add(trincas);
    const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const P = new THREE.Vector3(); const S = new THREE.Vector3(); const Z = new THREE.Vector3(0, 0, 1);
    // marca do impacto (estrelinha clara)
    const marca = malha(new THREE.CircleGeometry(0.035, 6), matT, { pos: [ix, y0 + iy, 0.013], parent: g });
    const set = (q) => {
      const k = cl(q);
      marca.visible = k > 0.01; marca.scale.setScalar(Math.max(0.001, 0.4 + 0.6 * cl(k / 0.1)));
      segs.forEach((sg, i) => {
        const f = cl((k - sg.a0) / (sg.a1 - sg.a0));
        P.set(sg.x, y0 + sg.y, 0.012); Q.setFromAxisAngle(Z, sg.ang); S.set(Math.max(0.0001, sg.len * f), f > 0 ? sg.gr : 0.0001, f > 0 ? 1 : 0.0001);
        trincas.setMatrixAt(i, M.compose(P, Q, S));
      });
      trincas.instanceMatrix.needsUpdate = true;
      trincas.visible = k > 0.04;
      vidro.opacity = 0.32 + 0.12 * k; // fica mais leitoso
    };
    set(p.progress);
    g.userData.setProgress = set;
  },
});

// ================= CHOQUE ELÉTRICO =================
register('choque_eletrico', {
  category: 'energia', label: 'Choque elétrico (V7)',
  description: 'Faísca/raio elétrico azul entre a origem do objeto e um ponto a "comprimento" metros no eixo X, piscando (forma muda 12 vezes por segundo) com brilho nas pontas. Etapa 0 desliga, 1 = forte. Gire o objeto para apontar; use "escala" para mudar o tamanho.',
  params: {
    comprimento: [1.5, 'distância entre as pontas (m, eixo X)'], progress: [1, 'intensidade 0..1 (anime com "etapa")'],
    cor: ['#8fe3ff', 'cor do raio'], raios: [3, 'quantos raios juntos'], hz: [12, 'trocas de forma por segundo'], semente: [11, 'formato'],
  },
  variants: { amarelo: { cor: '#ffe066' }, fraco: { progress: 0.4, raios: 1 } },
  make(g, p) {
    const L = p.comprimento; const nR = Math.max(1, Math.round(p.raios)); const FORMAS = 6; const N = 9;
    const r = rng(p.semente * 131 + 7);
    const matN = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const matC = new THREE.MeshBasicMaterial({ color: p.cor, transparent: true, opacity: 0.55, depthWrite: false });
    const base = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0).toNonIndexed();
    base.deleteAttribute('uv');
    const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const X = new THREE.Vector3(1, 0, 0); const D = new THREE.Vector3();
    // FORMAS grupos pré-montados por raio (só um visível por vez), cada um com 2 malhas fundidas: núcleo branco + halo colorido
    const formas = [];
    for (let k = 0; k < nR; k++) {
      const lista = [];
      for (let f = 0; f < FORMAS; f++) {
        const grp = new THREE.Group(); g.add(grp);
        const partes = [[], []];
        let px = 0; let py = 0; let pz = 0;
        for (let i = 1; i <= N; i++) {
          const x = (i / N) * L; const amp = Math.sin((i / N) * Math.PI) * L * 0.09 * (1 + k * 0.4);
          const y = i === N ? 0 : (r() - 0.5) * 2 * amp; const z = i === N ? 0 : (r() - 0.5) * 2 * amp;
          D.set(x - px, y - py, z - pz); const len = D.length();
          Q.setFromUnitVectors(X, D.normalize());
          [0.012, 0.04].forEach((esp, j) => {
            const e = esp * (k ? 0.7 : 1);
            partes[j].push(base.clone().applyMatrix4(M.compose(new THREE.Vector3(px, py, pz), Q, new THREE.Vector3(len, e, e))));
          });
          px = x; py = y; pz = z;
        }
        [matN, matC].forEach((m, j) => grp.add(semSombra(new THREE.Mesh(juntarGeo(partes[j]), m))));
        lista.push(grp);
      }
      formas.push(lista);
    }
    const matBrilho = new THREE.MeshBasicMaterial({ color: p.cor, transparent: true, opacity: 0.6, depthWrite: false });
    const pontas = [0, L].map((x) => malha(new THREE.IcosahedronGeometry(0.08, 1), matBrilho, { pos: [x, 0, 0], parent: g }));
    let forca = 1; let tAgora = 0;
    const pose = () => {
      const passo = Math.floor(tAgora * p.hz + 1e-6);
      formas.forEach((lista, k) => {
        const liga = forca > 0.01 && (k === 0 || forca > k / (nR + 0.5)) && ((passo + k) % 5 !== 3 || k === 0);
        const qual = (passo * 7 + k * 3) % FORMAS;
        lista.forEach((grp, f) => { grp.visible = liga && f === qual; grp.scale.set(1, 0.6 + 0.4 * forca, 0.6 + 0.4 * forca); });
      });
      const pulso = 0.8 + 0.35 * Math.abs(Math.sin(tAgora * 23));
      for (const b of pontas) { b.visible = forca > 0.01; b.scale.setScalar(Math.max(0.001, forca * pulso)); }
    };
    const set = (q) => { forca = cl(q); pose(); };
    set(p.progress);
    g.userData.setProgress = set;
    g.userData.update = (t) => { tAgora = t; pose(); };
  },
});

// ================= TÍTULO 3D EM ARCO =================
// Cada letra é uma placa com textura de canvas (o exportador do Rust desenha a textura igual). No Node sem canvas, placa lisa.
function placaLetra(letra, w, h, cor, contorno) {
  let mat;
  if (typeof document === 'undefined') {
    mat = new THREE.MeshBasicMaterial({ color: cor });
  } else {
    const c = document.createElement('canvas'); c.width = 128; c.height = Math.round((128 * h) / w);
    const x = c.getContext('2d');
    const s = Math.min(c.height * 0.86, 128 * 1.1);
    x.font = `900 ${s}px "Arial Black", Impact, sans-serif`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineJoin = 'round'; x.lineWidth = s * 0.16; x.strokeStyle = contorno; x.strokeText(letra, 64, c.height / 2);
    x.fillStyle = cor; x.fillText(letra, 64, c.height / 2);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); semSombra(m);
  return m;
}
register('titulo_arco', {
  category: 'objetos', label: 'Título 3D em arco (V7)', noAr: true, // fica no alto de propósito: o inspetor não acusa "flutua"
  description: 'Título 3D amarelo com contorno, curvado em arco, que entra letra por letra com um pulinho (etapa 0 = vazio, 1 = todas as letras) e balança de leve. Use acima do que está sendo explicado ("ENCANAMENTO", "FUNDAÇÃO"). Frente para +Z.',
  params: {
    texto: ['TÍTULO', 'texto (curto, uma linha)'], altura: [0.7, 'altura das letras (m)'], curva: [25, 'abertura do arco em graus (0 = reto)'],
    cor: ['#ffd60a', 'cor das letras'], contorno: ['#3b2a00', 'cor do contorno'], elevacao: [2.2, 'altura do título (m)'], progress: [1, 'letras que já entraram 0..1'],
  },
  variants: { verde: { cor: '#5bd65b', contorno: '#0d3b12' }, vermelho: { cor: '#ff5a4e', contorno: '#4a0b06' }, reto: { curva: 0 } },
  make(g, p) {
    const letras = [...String(p.texto || '').toUpperCase()];
    const h = p.altura; const w = h * 0.78; const passo = w * 0.86;
    const total = Math.max(0, letras.length - 1) * passo;
    const ang = THREE.MathUtils.degToRad(p.curva);
    const R = ang > 0.01 ? total / ang : Infinity;
    const itens = [];
    letras.forEach((ch, i) => {
      if (ch === ' ') { itens.push(null); return; }
      const piv = new THREE.Group(); g.add(piv);
      const s = i * passo - total / 2;
      if (Number.isFinite(R)) { const a = s / R; piv.position.set(Math.sin(a) * R, p.elevacao + (Math.cos(a) - 1) * R, 0); piv.rotation.z = -a; }
      else piv.position.set(s, p.elevacao, 0);
      piv.add(placaLetra(ch, w, h, p.cor, p.contorno));
      itens.push({ piv, i, y: piv.position.y });
    });
    const n = Math.max(1, letras.length);
    let k = 1; let tAgora = 0;
    const pose = () => {
      for (const it of itens) {
        if (!it) continue;
        const a0 = (it.i / n) * 0.85; const f = cl((k - a0) / 0.15);
        const pulo = f < 1 ? Math.sin(f * Math.PI) * 0.35 : 0; // passa um pouco do tamanho e volta
        it.piv.visible = f > 0.001;
        it.piv.scale.setScalar(Math.max(0.001, f + pulo * 0.5));
        it.piv.position.y = it.y + Math.sin(tAgora * 2.2 + it.i * 0.6) * h * 0.04;
      }
    };
    const set = (q) => { k = cl(q); pose(); };
    set(p.progress);
    g.userData.setProgress = set;
    g.userData.update = (t) => { tAgora = t; pose(); };
  },
});

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
