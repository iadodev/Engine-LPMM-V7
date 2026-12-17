// Cenários da V4 (só em storyboards "versao": 4). Mesmo modelo dos mundos vivos da V3 (engine/mundos.js):
// cada construtor monta o cenário fixo e descreve CAMINHOS em ctx.rotas para a vida (pessoas, carros, animais).
// A ação acontece perto da origem (0,0) com a câmera em +Z olhando para -Z: nada alto é posto nessa faixa.
// ctx.variacao (número) muda sementes, cores e escolhas — duas cidades ou florestas não ficam iguais.

import * as THREE from 'three';
import { makeScenery } from '../assets/index.js';
import { plantar, vegetar, espalhar } from './vegetacao.js';
import { semente } from './util.js';
import { Lote, fita, suavizar, circulo, predio, poste, semaforo, obj, morrosLonge, mat, matsPredio, matLampada, MUNDOS, V7_URBANO } from './mundos.js';

const TAU = Math.PI * 2;
const sem = (ctx, base) => semente(base + Math.round((ctx.variacao || 0) * 97));
const escolhe = (rnd, l) => l[Math.floor(rnd() * l.length)];
const noiteCidade = (ctx) => { ctx.noiteFator = (k) => { for (const m of matsPredio.values()) m.emissiveIntensity = k * 1.3; matLampada.emissiveIntensity = 0.15 + k * 2.5; }; };
function ruaReta(g, L, z, larg = 7, comp = 240, cor = '#3b3e44') {
  const rua = new THREE.Mesh(new THREE.PlaneGeometry(comp, larg), mat(cor, { roughness: 1 })); rua.rotation.x = -Math.PI / 2; rua.position.set(0, 0.012, z); rua.receiveShadow = true; g.add(rua);
  for (let x = -comp / 2; x < comp / 2; x += 6) L.caixa('#ffd54f', 3, 0.01, 0.15, x, 0.015, z);
}
const calcada = (L, z, larg = 2.8, comp = 240) => { L.caixa('#c9c4b8', comp, 0.15, larg, 0, 0, z); };
const lugar = (asset, params) => { try { return makeScenery(asset, params); } catch { return null; } };

export const MUNDOS_V4 = {
  // ---------------- CENTRO URBANO (arranha-céus) ----------------
  centro(g, ctx) {
    if (ctx.v7 && V7_URBANO.centro) return V7_URBANO.centro(g, ctx); // V7.2: cidade de verdade (engine/cidade_real.js)
    MUNDOS.cidade(g, ctx);
    const rnd = sem(ctx, 1101);
    for (let k = 0; k < 9; k++) obj(g, 'torre_vidro', { altura: 70 + rnd() * 90, cor: escolhe(rnd, ['#4f83b8', '#5c7d99', '#3f6f8f', '#6c8fb0']) }, -80 + k * 20 + (rnd() - 0.5) * 6, -70 - rnd() * 15, 0);
    obj(g, 'outdoor', { cor: escolhe(rnd, ['#ffca28', '#e53935', '#43a047']) }, -22, -14.6, 0, 0.15);
    obj(g, 'banca_jornal', {}, 26, -13.6, 0, 0.15);
    obj(g, 'entrada_metro', {}, -34, -2.6, Math.PI, 0.15);
    ctx.rotas.pedestres = 34;
  },

  // ---------------- BAIRRO RESIDENCIAL ----------------
  bairro(g, ctx) {
    if (ctx.v7 && V7_URBANO.bairro) return V7_URBANO.bairro(g, ctx); // V7.2: cidade de verdade (engine/cidade_real.js)
    const rnd = sem(ctx, 1201);
    const L = new Lote();
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(240, 14), mat('#8fc06a', { roughness: 1 })); piso.rotation.x = -Math.PI / 2; piso.position.set(0, 0.01, 5); g.add(piso);
    calcada(L, -3.2, 2.4); calcada(L, -12.4, 2.4);
    L.caixa('#9e9e9e', 240, 0.17, 0.2, 0, 0, -4.5); L.caixa('#9e9e9e', 240, 0.17, 0.2, 0, 0, -11.1);
    ruaReta(g, L, -7.8, 6.4);
    const casas = ['casa_simples', 'casa_colonial', 'sobrado', 'casa_moderna', 'casa_madeira', 'casa_tijolo', 'sobrado_moderno', 'casa_geminada'];
    const cores = ['#f4e3c1', '#cfe3f0', '#f6c9b5', '#d8ecc8', '#f2d6e6', '#fff1a8'];
    for (const [z, giro] of [[-20, 0], [6.5, Math.PI]]) {
      let x = -110;
      while (x < 110) {
        const tipo = escolhe(rnd, casas); const w = tipo === 'casa_geminada' ? 14 : 11;
        if (giro === 0 || Math.abs(x) > 14) {
          const o = obj(g, tipo, tipo === 'casa_geminada' ? { semente: Math.floor(rnd() * 99), n: 3 } : tipo === 'casa_madeira' ? { cor: escolhe(rnd, ['#c49a5a', '#90caf9', '#a5d6a7']) } : {}, x + w / 2, z, giro);
          // cerca baixa e portão na frente
          const zc = giro === 0 ? z + 5.2 : z - 5.2;
          for (let k = 0; k < 9; k++) L.caixa('#fafafa', 0.08, 0.9, 0.08, x + 1 + k * 1.1, 0, zc);
          L.caixa('#fafafa', w - 2, 0.06, 0.05, x + w / 2, 0.75, zc);
        }
        x += w + 1;
      }
    }
    // árvores na calçada, postes, carros estacionados, lixeiras
    const pontos = [];
    for (let x = -100; x < 100; x += 12) { if (Math.abs(x) > 10) pontos.push([x, -2.4, 0.7 + rnd() * 0.25, rnd() * TAU]); pontos.push([x + 6, -13.2, 0.7 + rnd() * 0.25, rnd() * TAU]); }
    plantar(g, ctx, { especies: ['ipe_amarelo', 'ipe_roxo', 'cerejeira', 'mangueira', 'carvalho'], pontos, semente: 1203 });
    for (let x = -96; x < 96; x += 18) { poste(L, g, x, -12.6, Math.PI); if (Math.abs(x) > 12) poste(L, g, x + 9, -3.8, 0); }
    for (let k = 0; k < 7; k++) { const x = -60 + k * 19 + rnd() * 4; if (Math.abs(x) < 10) continue; obj(g, escolhe(rnd, ['carro_sedan', 'carro_hatch', 'suv', 'minivan', 'picape']), { cor: escolhe(rnd, ['#d9473a', '#3d6fb6', '#eceff1', '#455a64', '#2e7d32']), color: escolhe(rnd, ['#d9473a', '#3d6fb6', '#eceff1']) }, x, -10.2, Math.PI / 2); }
    obj(g, 'lixeira_reciclagem', {}, 12, -12.9, 0, 0.15); obj(g, 'caixa_correio', {}, -9, -13.1, 0, 0.15); obj(g, 'hidrante', {}, 4, -13.0, 0, 0.15);
    morrosLonge(g, rnd);
    L.malha(g);
    noiteCidade(ctx);
    ctx.chao = 'grama';
    ctx.rotas = {
      tipo: 'bairro',
      calcadas: [{ pts: [[-110, -3.2], [110, -3.2]], larg: 2 }, { pts: [[-110, -12.4], [110, -12.4]], larg: 2 }], pedestres: 14,
      faixas: [{ pts: [[-130, -6.4], [130, -6.4]], parada: 999, n: 2 }, { pts: [[130, -9.2], [-130, -9.2]], parada: 999, n: 2 }],
      conversas: [{ x: -14, z: -12.5 }, { x: 22, z: -3.2 }], postos: [{ x: -6, z: 2.5, acao: 'play', idade: 'crianca' }, { x: -4.6, z: 3.4, acao: 'hop', idade: 'crianca', giro: 2 }],
      aves: 6, centroAves: [0, -25], raioAves: 20, alturaAves: 18, flores: [{ x: 8, z: 3, r: 1.5 }], borboletas: 4,
    };
  },

  // ---------------- COMUNIDADE (favela) ----------------
  comunidade(g, ctx) {
    const rnd = sem(ctx, 1301);
    const L = new Lote();
    // morro ao fundo com casas em degraus
    const morro = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), mat('#7f9a55', { roughness: 1 })); morro.scale.set(110, 34, 30); morro.position.set(0, -4, -92); g.add(morro);
    for (let fila = 0; fila < 5; fila++) {
      const z = -20 - fila * 6; const y = fila * 3.6;
      for (let x = -46 + (fila % 2) * 6; x < 46; x += 12 + rnd() * 4) {
        if (fila === 0 && Math.abs(x) < 12) continue;
        const c = lugar('casa_comunidade', { semente: Math.floor(rnd() * 999), andares: 2 + Math.floor(rnd() * 2) });
        if (!c) continue; c.position.set(x, y, z); c.rotation.y = (rnd() - 0.5) * 0.3; g.add(c);
        L.caixa('#9e8f7a', 12, y + 0.05, 7, x, 0, z);
      }
    }
    // escadaria e beco
    for (let k = 0; k < 18; k++) L.caixa('#bdbdbd', 2.4, 0.2, 1.2, 14, k * 0.2, -14 - k * 1.1);
    L.caixa('#9e9e9e', 30, 0.12, 6, 0, 0, -8);
    // fiação, laje com caixa d'água, varal, bar e quadra
    for (let k = 0; k < 8; k++) { const x = -28 + k * 8; if (Math.abs(x) < 7) continue; L.cil('#5d4037', 0.12, 7, x, 0, -13.5, 6); L.caixa('#212121', 8, 0.03, 0.03, x + 4, 6.6, -13.5); }
    obj(g, 'quiosque', { cor: '#43a047' }, -12, -9, 0.2);
    obj(g, 'mesa', {}, -10, -6.5, 0); obj(g, 'cadeira', {}, -9, -6.2, -1.2); obj(g, 'cadeira', {}, -11, -6.2, 1.2);
    L.caixa('#4caf50', 14, 0.02, 9, 22, 0, -6); for (const x of [15.5, 28.5]) { L.caixa('#fafafa', 0.08, 2, 0.08, x, 0, -7); L.caixa('#fafafa', 0.08, 2, 0.08, x, 0, -5); L.caixa('#fafafa', 0.08, 0.08, 2, x, 2, -6); }
    plantar(g, ctx, { especies: ['bananeira', 'mangueira', 'coqueiro', 'jaqueira'], pontos: [[-30, -12], [30, -14], [-40, -26, 1.1], [38, -30, 1.1], [-20, 4], [24, 4]], semente: 1303 });
    L.malha(g);
    noiteCidade(ctx);
    ctx.chao = 'concreto';
    ctx.rotas = {
      tipo: 'comunidade',
      corredores: [{ pts: [[14, -2], [14, -14], [14, -33]], n: 2, v: 0.6 }, { pts: [[-14, -8], [14, -8]], n: 2 }],
      postos: [{ x: 20, z: -6, acao: 'kick_ball', idade: 'crianca' }, { x: 24, z: -5, acao: 'play', idade: 'crianca' }, { x: -9.6, z: -7.4, acao: 'sit_talk', giro: Math.PI }],
      conversas: [{ x: -4, z: -7.5 }, { x: 6, z: -9 }],
      aves: 5, centroAves: [0, -30], raioAves: 20, alturaAves: 26, corAves: '#546e7a',
    };
  },

  // ---------------- CENTRO COMERCIAL (rua de lojas) ----------------
  rua_comercial(g, ctx) {
    if (ctx.v7 && V7_URBANO.rua_comercial) return V7_URBANO.rua_comercial(g, ctx); // V7.2: cidade de verdade (engine/cidade_real.js)
    const rnd = sem(ctx, 1401);
    const L = new Lote();
    calcada(L, -3.6, 3.4); calcada(L, -13.4, 3.4);
    ruaReta(g, L, -8.5, 6.4);
    for (let i = 0; i < 8; i++) L.caixa('#f5f5f5', 2.4, 0.012, 0.5, 6, 0.015, -5.8 - i * 0.82);
    for (const [z, giro] of [[-22, 0], [8, Math.PI]]) {
      for (let x = -100; x < 100; x += 17) {
        if (giro !== 0 && Math.abs(x) < 16) continue;
        obj(g, escolhe(rnd, ['predio_comercial', 'predio_comercial', 'loja', 'hotel']), { andares: 3 + Math.floor(rnd() * 4), cor: escolhe(rnd, ['#cfd8dc', '#ffe0b2', '#e1bee7', '#c8e6c9', '#ffccbc']), letreiro: escolhe(rnd, ['#e53935', '#1e88e5', '#43a047', '#ff9800']) }, x + 8, z, giro);
      }
    }
    for (const x of [-18, -6, 12, 26]) obj(g, 'quiosque', { cor: escolhe(rnd, ['#e53935', '#1e88e5', '#fdd835']) }, x, -1.4, 0);
    for (let x = -90; x < 90; x += 15) { poste(L, g, x, -14.8, Math.PI); if (Math.abs(x) > 10) poste(L, g, x + 7, -2.2, 0); }
    obj(g, 'outdoor', { cor: '#ab47bc' }, -30, -16, 0, 0.15); obj(g, 'totem_informativo', {}, 9, -2.6, 0, 0.15); obj(g, 'lixeira_reciclagem', {}, -10, -14.6, 0, 0.15);
    const sem2 = { ciclo: 14, verde: 7, amarelo: 1.5 };
    semaforo(g, L, 9, -5.2, -Math.PI / 2, ctx, true, sem2); semaforo(g, L, 3, -11.8, Math.PI / 2, ctx, true, sem2);
    L.malha(g);
    noiteCidade(ctx);
    ctx.chao = 'concreto';
    ctx.rotas = {
      tipo: 'cidade', semaforo: sem2,
      calcadas: [{ pts: [[-100, -3.6], [100, -3.6]], larg: 3 }, { pts: [[-100, -13.4], [100, -13.4]], larg: 3 }], pedestres: 40,
      faixas: [{ pts: [[-120, -7], [120, -7]], parada: 120 + 3, n: 5 }, { pts: [[120, -10], [-120, -10]], parada: 120 - 9, n: 5 }],
      travessias: [{ a: [6, -5], b: [6, -12], larg: 2.4 }],
      conversas: [{ x: -14, z: -13.4 }, { x: 18, z: -13.2 }, { x: -24, z: -3.4 }],
      aves: 6, centroAves: [0, -30], raioAves: 26, alturaAves: 24, corAves: '#6d7b8a',
    };
  },

  // ---------------- ESCOLA (pátio e quadra) ----------------
  escola(g, ctx) {
    const rnd = sem(ctx, 1501);
    const L = new Lote();
    L.caixa('#d7ccc8', 60, 0.05, 40, 0, 0, -12);
    const p = obj(g, 'predio_comercial', { andares: 2, cor: '#fff1a8', letreiro: '#1e88e5' }, 0, -30, 0);
    if (p) p.scale.set(2, 1, 1);
    // quadra poliesportiva com linhas e traves
    L.caixa('#4caf50', 18, 0.02, 11, -16, 0.05, -12);
    for (const [w, d, x, z] of [[18, 0.1, -16, -6.5], [18, 0.1, -16, -17.5], [0.1, 11, -25, -12], [0.1, 11, -7, -12], [0.1, 11, -16, -12]]) L.caixa('#fafafa', w, 0.01, d, x, 0.075, z);
    for (const x of [-24.6, -7.4]) { L.caixa('#fafafa', 0.1, 2, 0.1, x, 0.05, -13.5); L.caixa('#fafafa', 0.1, 2, 0.1, x, 0.05, -10.5); L.caixa('#fafafa', 0.1, 0.1, 3, x, 2, -12); }
    // mastro com bandeira, bancos, bebedouro, árvores, parquinho
    L.cil('#bdbdbd', 0.06, 8, 8, 0, -20, 6); L.caixa('#43a047', 1.8, 1.2, 0.04, 9, 6.6, -20); L.caixa('#fdd835', 0.9, 0.6, 0.05, 9, 6.9, -20);
    for (const x of [6, 12, 18]) obj(g, 'banco_praca', {}, x, -8, 0);
    obj(g, 'bebedouro_publico', {}, 4, -14, 0); obj(g, 'balanco', {}, 18, -16, 0.3); obj(g, 'escorregador', {}, 22, -12, -0.4);
    plantar(g, ctx, { especies: ['ipe_amarelo', 'mangueira', 'carvalho', 'ipe_rosa'], pontos: [[-28, -26], [28, -26], [26, 2], [-28, 2], [10, -24]], semente: 1503 });
    // muro com portão
    for (let x = -30; x < 30; x += 2) if (Math.abs(x) > 3) L.caixa('#e0e0e0', 2, 1.8, 0.2, x + 1, 0, 8);
    L.malha(g);
    ctx.chao = 'grama';
    ctx.rotas = {
      tipo: 'escola',
      postos: [{ x: -16, z: -12, acao: 'kick_ball', idade: 'crianca' }, { x: -12, z: -10, acao: 'run', idade: 'crianca' }, { x: 18, z: -14.6, acao: 'play', idade: 'crianca' }, { x: 21, z: -11, acao: 'hop', idade: 'crianca' }, { x: 3, z: -22, acao: 'teach', perfil: 'professora' }],
      bancos: [{ x: 6, z: -7.7, giro: 0, altura: 0.45 }, { x: 12, z: -7.7, giro: 0, altura: 0.45 }, { x: 18, z: -7.7, giro: 0, altura: 0.45 }],
      corredores: [{ pts: [[-6, 6], [-2, -26]], n: 3, v: 1.1 }], conversas: [{ x: 14, z: -20 }, { x: -2, z: -6 }],
      aves: 4, centroAves: [0, -30], raioAves: 20, alturaAves: 20, borboletas: 4, flores: [{ x: -4, z: 4, r: 1.5 }],
    };
  },

  // ---------------- UNIVERSIDADE (campus) ----------------
  universidade(g, ctx) {
    const rnd = sem(ctx, 1601);
    const L = new Lote();
    g.add(new THREE.Mesh(fita([[-60, -6], [60, -6]], 3, 0.02), mat('#d7c9a7', { roughness: 1 })));
    g.add(new THREE.Mesh(fita([[0, 6], [0, -30]], 3, 0.021), mat('#d7c9a7', { roughness: 1 })));
    // prédio principal com colunas e escadaria
    L.caixa('#eceff1', 40, 12, 14, 0, 0, -42); L.caixa('#cfd8dc', 42, 1.2, 15, 0, 12, -42);
    for (let x = -12; x <= 12; x += 4) obj(g, 'coluna_classica', { altura: 9 }, x, -33.6, 0, 1.2);
    for (let k = 0; k < 6; k++) L.caixa('#e0e0e0', 30, 0.2, 1, 0, k * 0.2, -32 + k * -0.3);
    L.caixa('#cfd8dc', 30, 3, 0.4, 0, 10.6, -33.3);
    for (const [x, z, a] of [[-38, -18, 0.5], [38, -16, -0.5]]) obj(g, 'predio_comercial', { andares: 4, cor: escolhe(rnd, ['#d7ccc8', '#cfd8dc', '#ffe0b2']), letreiro: '#5d4037' }, x, z, a);
    obj(g, 'bicicletario', {}, 8, -8.5, 0); obj(g, 'estatua', {}, -10, -20, 0); obj(g, 'totem_informativo', {}, 3, -4, 0);
    for (const x of [-8, 10]) obj(g, 'banco_praca', {}, x, -3.8, Math.PI);
    vegetar(g, ctx, { bioma: 'temperado', area: [-70, -70, 70, 10], evitar: [{ x: 0, z: 0, r: 9 }, { x0: -24, z0: -52, x1: 24, z1: -28 }, { x0: -5, z0: -30, x1: 5, z1: 40 }, { x0: -60, z0: -8, x1: 60, z1: -4 }], arvores: 26, chao: 30, semente: 1603 });
    L.malha(g);
    ctx.chao = 'grama';
    ctx.rotas = {
      tipo: 'universidade',
      calcadas: [{ pts: [[-60, -6], [60, -6]], larg: 2.4 }, { pts: [[0, 6], [0, -31]], larg: 2.4 }], pedestres: 18,
      bancos: [{ x: -8, z: -4.1, giro: Math.PI, altura: 0.45 }, { x: 10, z: -4.1, giro: Math.PI, altura: 0.45 }],
      conversas: [{ x: -14, z: -9 }, { x: 16, z: -10 }], postos: [{ x: -16, z: -12, acao: 'sit_floor' }, { x: -15, z: -13.2, acao: 'sit_floor', giro: 2.5 }, { x: 14, z: -24, acao: 'read_book' }],
      aves: 6, centroAves: [0, -30], raioAves: 24, alturaAves: 22, borboletas: 3,
    };
  },

  // ---------------- AEROPORTO ----------------
  aeroporto(g, ctx) {
    const rnd = sem(ctx, 1701);
    const L = new Lote();
    const pista = new THREE.Mesh(new THREE.PlaneGeometry(400, 30), mat('#45484e', { roughness: 1 })); pista.rotation.x = -Math.PI / 2; pista.position.set(0, 0.012, -60); g.add(pista);
    for (let x = -190; x < 190; x += 14) L.caixa('#fafafa', 7, 0.01, 0.5, x, 0.015, -60);
    for (const z of [-46, -74]) L.caixa('#fafafa', 400, 0.01, 0.4, 0, 0.015, z);
    L.caixa('#52555b', 120, 0.02, 30, 0, 0, -22);
    // terminal envidraçado, torre de controle, aviões
    L.caixa('#b0bec5', 16, 9, 70, -62, 0, -20); L.caixa('#90caf9', 0.4, 6, 68, -53.8, 1.5, -20); for (let z = -50; z <= 10; z += 12) L.caixa('#cfd8dc', 3, 4, 20, -45, 0, z);
    L.caixa('#eceff1', 6, 26, 6, 52, 0, -10); L.caixa('#90caf9', 10, 4, 10, 52, 26, -10); L.caixa('#455a64', 11, 0.6, 11, 52, 30, -10);
    obj(g, 'aviao_jato', { faixa: escolhe(rnd, ['#1e88e5', '#e53935', '#43a047']) }, -22, -22, 0.3);
    obj(g, 'aviao_jato', { faixa: escolhe(rnd, ['#fdd835', '#8e24aa']) }, 26, -24, -0.4);
    const voando = lugar('aviao_jato', { faixa: '#ff7043' });
    if (voando) { g.add(voando); ctx.animar.push((t) => { const x = ((t * 22) % 500) - 250; voando.position.set(x, Math.max(0, (x + 60) * 0.18), -60); voando.rotation.set(-Math.min(0.25, Math.max(0, (x + 60) * 0.004)), Math.PI / 2, 0); }); }
    for (const x of [-8, 0, 8]) obj(g, 'van_entrega', { cor: '#fdd835' }, x, -12, Math.PI / 2);
    obj(g, 'caminhao_tanque', {}, 40, -26, -0.8);
    for (let x = -40; x <= 40; x += 10) if (Math.abs(x) > 12) poste(L, g, x, -2, 0, 7);
    L.malha(g);
    morrosLonge(g, rnd);
    noiteCidade(ctx);
    ctx.chao = 'grama';
    ctx.rotas = {
      tipo: 'aeroporto',
      faixas: [{ pts: [[-70, -6], [70, -6]], tipos: ['van_entrega', 'carro_hatch'], n: 2 }],
      corredores: [{ pts: [[-50, 6], [-50, -40]], n: 4, perfil: 'passageiro_mala', item: 'mala' }, { pts: [[-20, -18], [-10, -20]], n: 1, perfil: 'comissaria' }],
      postos: [{ x: -14, z: -14, acao: 'direct_traffic', perfil: 'guarda_transito' }],
      aves: 4, centroAves: [0, -50], raioAves: 40, alturaAves: 30, corAves: '#78909c',
    };
  },

  // ---------------- ESTAÇÃO FERROVIÁRIA ----------------
  estacao_trem(g, ctx) {
    const rnd = sem(ctx, 1801);
    const L = new Lote();
    for (const z of [-10, -16]) { L.caixa('#795548', 200, 0.1, 2.6, 0, 0, z); for (const s of [-0.75, 0.75]) L.caixa('#9e9e9e', 200, 0.12, 0.1, 0, 0.1, z + s); for (let x = -100; x < 100; x += 1.2) L.caixa('#6d4c41', 0.25, 0.08, 2.4, x, 0.02, z); }
    obj(g, 'plataforma_trem', { comprimento: 60 }, 0, -4.5, Math.PI / 2);
    obj(g, 'plataforma_trem', { comprimento: 60 }, 0, -21.5, Math.PI / 2);
    obj(g, 'relogio_rua', {}, 6, -4.5, 0, 1); obj(g, 'totem_informativo', {}, -6, -3.6, 0, 1);
    const trem = lugar(escolhe(rnd, ['trem', 'trem_bala']), {});
    if (trem) { trem.rotation.y = Math.PI / 2; g.add(trem); ctx.animar.push((t) => { const ciclo = t % 40; const x = ciclo < 15 ? -120 + 120 * (1 - (1 - ciclo / 15) ** 2) : ciclo < 25 ? 0 : 120 * ((ciclo - 25) / 15) ** 2; trem.position.set(x, 0.2, -16); }); }
    obj(g, 'metro', {}, -30, -10, Math.PI / 2, 0.2);
    L.caixa('#b0bec5', 80, 9, 12, 0, 0, -36); L.caixa('#90caf9', 78, 4, 0.3, 0, 3, -29.9);
    L.malha(g);
    morrosLonge(g, rnd);
    noiteCidade(ctx);
    ctx.chao = 'concreto';
    ctx.rotas = {
      tipo: 'estacao',
      corredores: [{ pts: [[-25, -3.6], [25, -3.6]], n: 5, perfil: null }, { pts: [[25, -22.4], [-25, -22.4]], n: 3 }],
      postos: [{ x: -3, z: -4.8, acao: 'text', giro: Math.PI }, { x: 3, z: -5, acao: 'check_watch', giro: Math.PI }, { x: 10, z: -4.6, acao: 'wait_tap', giro: Math.PI }, { x: -10, z: -5, acao: 'read_book', giro: Math.PI }],
      aves: 3, centroAves: [0, -30], raioAves: 20, alturaAves: 16, corAves: '#78909c',
    };
  },

  // ---------------- PORTO ----------------
  porto(g, ctx) {
    const rnd = sem(ctx, 1901);
    const L = new Lote();
    const mar = new THREE.Mesh(new THREE.PlaneGeometry(600, 300, 40, 20), new THREE.MeshStandardMaterial({ color: '#2f8fc8', roughness: 0.3, flatShading: true }));
    mar.rotation.x = -Math.PI / 2; mar.position.set(0, -0.6, -170); g.add(mar);
    const pa = mar.geometry.attributes.position; const base = Float32Array.from(pa.array);
    ctx.animar.push((t) => { for (let i = 0; i < pa.count; i++) pa.array[i * 3 + 2] = base[i * 3 + 2] + Math.sin(base[i * 3] * 0.05 + t) * 0.2; pa.needsUpdate = true; });
    L.caixa('#9e9e9e', 200, 1.2, 30, 0, -0.6, -15); L.caixa('#fdd835', 200, 0.02, 0.3, 0, 0.6, -29.6);
    const cores = ['#1e88e5', '#43a047', '#fdd835', '#e53935', '#ff7043', '#8e24aa', '#00897b'];
    for (let x = -60; x < 60; x += 6.4) for (let z = -27; z <= -19; z += 2.7) { if (Math.abs(x) < 14) continue; const n = 1 + Math.floor(rnd() * 3); for (let y = 0; y < n; y++) L.caixa(escolhe(rnd, cores), 6, 2.5, 2.5, x, 0.6 + y * 2.55, z); }
    obj(g, 'navio_cargueiro', { cor: escolhe(rnd, ['#c62828', '#1565c0', '#2e7d32']) }, 0, -46, Math.PI / 2, -1);
    obj(g, 'guindaste', { height: 26, jib: 20 }, -18, -26, 0.4, 0.6);
    obj(g, 'guindaste', { height: 26, jib: 20 }, 20, -26, -0.4, 0.6);
    obj(g, 'empilhadeira', {}, 12, -8, -0.6, 0.6); obj(g, 'container_lixo', {}, -6, -6, 0, 0.6);
    for (let x = -80; x < 80; x += 16) if (Math.abs(x) > 10) poste(L, g, x, -4, 0, 7);
    L.malha(g);
    noiteCidade(ctx);
    ctx.chao = 'concreto';
    ctx.rotas = {
      tipo: 'porto',
      faixas: [{ pts: [[-90, -3], [90, -3]], tipos: ['caminhao_bau', 'empilhadeira'], n: 2 }],
      postos: [{ x: -4, z: -9, acao: 'direct_traffic', perfil: 'guarda_transito' }, { x: 8, z: -12, acao: 'read_clipboard', perfil: 'engenheiro_obra' }],
      corredores: [{ pts: [[-30, -7], [30, -7]], n: 2, perfil: 'operario_fabrica', clip: 'carry' }],
      aves: 10, centroAves: [0, -30], raioAves: 28, alturaAves: 20, corAves: '#eceff1',
    };
  },

  // ---------------- ZONA INDUSTRIAL (V4: a da V3 deixava os galpões a 90 m e o quadro parecia vazio) ----------------
  industrial(g, ctx) {
    const rnd = sem(ctx, 1951);
    const L = new Lote();
    ruaReta(g, L, -6, 7, 240, '#44474d'); calcada(L, -10.8, 2.6);
    // galpões, usina e silos atrás da rua; nada alto na faixa da câmera (|x| < 8, z > -14)
    for (const x of [-60, -30, 0, 30, 60]) obj(g, 'galpao', {}, x + (rnd() - 0.5) * 3, -25 - rnd() * 3, 0);
    obj(g, 'termeletrica', {}, -78, -48, 0.2);
    for (let k = 0; k < 3; k++) obj(g, 'silo', {}, 44 + k * 5.6, -15.5, 0);
    obj(g, 'torre_energia', {}, 72, -30, 0.3); obj(g, 'transformador', {}, 24, -14, 0);
    // chaminés listradas com fumaça subindo
    const fumacas = [];
    const matF = new THREE.MeshStandardMaterial({ color: '#cfd8dc', roughness: 1, transparent: true, opacity: 0.55, depthWrite: false });
    const geoF = new THREE.IcosahedronGeometry(1, 0);
    for (const [x, z, h] of [[-14, -42, 30], [16, -44, 26], [-44, -40, 22]]) {
      const ch = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, h, 10), mat('#b0533a')); ch.position.set(x, h / 2, z); g.add(ch);
      for (const y of [h * 0.7, h * 0.85]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.4, 1.2, 10), mat('#eceff1')); f.position.set(x, y, z); g.add(f); }
      for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(geoF, matF); m.userData.base = [x, h, z, i / 6]; g.add(m); fumacas.push(m); }
    }
    ctx.animar.push((t) => { for (const m of fumacas) { const [x, h, z, f] = m.userData.base; const u = (t * 0.12 + f) % 1; m.position.set(x + u * 6, h + 1 + u * 14, z - u * 2); m.scale.setScalar(1.2 + u * 3.5); } });
    // tubulação suspensa entre os galpões
    const matT = mat('#90a4ae');
    for (const y of [6.5, 7.3]) { const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 82, 8), matT); tb.rotation.z = Math.PI / 2; tb.position.set(0, y, -15.8); g.add(tb); }
    for (let x = -40; x <= 40; x += 10) L.caixa('#607d8b', 0.4, 7.6, 0.4, x, 0, -15.8);
    // contêineres empilhados nas laterais, pallets, empilhadeira e caminhões parados
    const cores = ['#1e88e5', '#43a047', '#fdd835', '#e53935', '#ff7043', '#00897b'];
    for (const x0 of [-62, 62]) for (let i = 0; i < 4; i++) { const n = 1 + Math.floor(rnd() * 3); for (let y = 0; y < n; y++) L.caixa(escolhe(rnd, cores), 2.5, 2.55, 6, x0 + Math.sign(x0) * i * 2.8, y * 2.6, -15.5); }
    obj(g, 'empilhadeira', {}, 11, -13, -0.5); obj(g, 'pallet', {}, 14.5, -13.2, 0); obj(g, 'pallet', {}, -12, -13, 0.3);
    obj(g, 'caminhao_bau', {}, -27, -12.8, Math.PI / 2); obj(g, 'container_obra', {}, 34, -13.5, Math.PI / 2);
    for (let x = -88; x < 90; x += 16) if (Math.abs(x) > 10) poste(L, g, x, -2.2, 0, 7);
    // anel distante de galpões (como na V3)
    for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU + rnd() * 0.1; const r = 90 + rnd() * 70; if (Math.sin(a) > 0.5) continue; const w = 24 + rnd() * 26; const hh = 8 + rnd() * 9; L.caixa(escolhe(rnd, ['#b9c4cf', '#c9ced4', '#aab8c6', '#d6d0c2']), w, hh, 18 + rnd() * 16, Math.cos(a) * r, 0, Math.sin(a) * r); }
    L.malha(g);
    noiteCidade(ctx);
    ctx.chao = 'concreto';
    ctx.rotas = {
      tipo: 'industrial',
      faixas: [{ pts: [[-110, -4.4], [110, -4.4]], tipos: ['caminhao_bau', 'van_entrega'], n: 2 }, { pts: [[110, -7.6], [-110, -7.6]], tipos: ['caminhao_bau', 'picape'], n: 2 }],
      postos: [{ x: 9, z: -11.6, acao: 'read_clipboard', perfil: 'engenheiro_obra' }, { x: -15, z: -12, acao: 'carry', perfil: 'operario_fabrica' }],
      corredores: [{ pts: [[-40, -10.8], [40, -10.8]], n: 3, perfil: 'operario_fabrica' }],
      aves: 4, centroAves: [0, -40], raioAves: 30, alturaAves: 24, corAves: '#424242',
    };
  },

  // ---------------- PLANTAÇÃO ----------------
  plantacao(g, ctx) {
    const rnd = sem(ctx, 2001);
    const L = new Lote();
    const tipos = ['pe_milho', 'cana', 'pe_trigo', 'pe_cafe', 'algodoeiro', 'tomateiro'];
    const cultura = escolhe(rnd, tipos);
    for (const [x0, x1, z0, z1, esp] of [[-80, -6, -70, -8, cultura], [6, 80, -70, -8, escolhe(rnd, tipos)], [-80, 80, 8, 40, escolhe(rnd, tipos)]]) {
      const pts = [];
      for (let z = z0; z < z1; z += esp === 'pe_cafe' ? 2.2 : 1.6) for (let x = x0; x < x1; x += esp === 'pe_cafe' ? 1.6 : 0.9) pts.push([x + (rnd() - 0.5) * 0.2, z, 0.85 + rnd() * 0.3, rnd() * TAU]);
      plantar(g, ctx, { especies: [esp], pontos: pts, semente: 2003, sombra: false });
      L.caixa('#7a5a3a', x1 - x0, 0.03, z1 - z0, (x0 + x1) / 2, 0, (z0 + z1) / 2);
    }
    const estrada = [[-120, -2], [-40, -3], [0, -2.5], [40, -1.5], [120, -3]];
    g.add(new THREE.Mesh(fita(suavizar(estrada, 4), 4, 0.03), mat('#b9905e', { roughness: 1 })));
    obj(g, 'silo', {}, -50, -82, 0); obj(g, 'celeiro', {}, -30, -84, 0.3); obj(g, 'casa_rural', {}, 30, -86, -0.2);
    obj(g, 'espantalho', {}, -8, -12, 0.4);
    morrosLonge(g, rnd);
    L.malha(g);
    ctx.chao = 'grama';
    ctx.rotas = {
      tipo: 'rural',
      faixas: [{ pts: suavizar(estrada, 4).map(([x, z]) => [x, z + 0.6]), tipos: ['trator', 'picape'], n: 2 }],
      postos: [{ x: -10, z: -10, acao: 'plant', perfil: 'agricultora_muda' }, { x: 10, z: -10, acao: 'dig', perfil: 'agricultor_enxada', item: 'enxada' }, { x: 14, z: -14, acao: 'water', perfil: 'agricultor' }],
      aves: 9, centroAves: [0, -40], raioAves: 34, alturaAves: 20, borboletas: 6, flores: [{ x: 4, z: 3, r: 1.5 }],
    };
  },

  // ---------------- FLORESTA TEMPERADA ----------------
  floresta_temperada(g, ctx) {
    const rnd = sem(ctx, 2101);
    const trilha = suavizar([[-90, -4], [-40, -6], [-12, -3], [0, -5.5], [18, -4], [60, -9], [100, -6]], 6);
    g.add(new THREE.Mesh(fita(trilha, 2, 0.02), mat('#9c7a4f', { roughness: 1 })));
    const evitar = [{ x: 0, z: 1, r: 8.5 }, { x0: -8, z0: 4, x1: 8, z1: 50 }, ...trilha.map((p) => ({ x: p[0], z: p[1], r: 2.2 }))];
    vegetar(g, ctx, { bioma: 'temperado', area: [-85, -85, 85, 40], evitar, arvores: Math.round(140 * (ctx.vegetacao ?? 1)), chao: Math.round(160 * (ctx.vegetacao ?? 1)), semente: 2103 + (ctx.variacao || 0) });
    obj(g, 'lago', { raio: 6 }, 22, -18, 0, 0, 1, ctx.animar);
    obj(g, 'chale', { neve: false }, -34, -34, 0.5);
    morrosLonge(g, rnd, ['#6d8f5a', '#7a9a64', '#5f7f4f'], 220);
    ctx.chao = 'grama';
    ctx.rotas = {
      tipo: 'floresta',
      pastos: [{ x0: -28, z0: -32, x1: 28, z1: -12, animais: ['alce', 'raposa', 'coelho', 'esquilo', 'veado'], n: 6 }],
      aves: 7, centroAves: [0, -30], raioAves: 22, alturaAves: 22, corAves: '#5d4037',
      flores: [{ x: 4, z: -2, r: 1.5 }, { x: -5, z: -1, r: 1.5 }], borboletas: 6,
      calcadas: [{ pts: trilha, larg: 1.2 }], pedestres: 2,
    };
  },

  // ---------------- SAVANA ----------------
  savana(g, ctx) {
    const rnd = sem(ctx, 2201);
    vegetar(g, ctx, { bioma: 'savana', area: [-90, -100, 90, 20], evitar: [{ x: 0, z: 0, r: 9 }, { x0: -8, z0: 4, x1: 8, z1: 60 }], arvores: 46, chao: 220, semente: 2203 + (ctx.variacao || 0), escala: [0.9, 1.4] });
    for (let i = 0; i < 6; i++) obj(g, 'formigueiro', {}, (rnd() - 0.5) * 60, -10 - rnd() * 40, 0, 0, 2 + rnd() * 2);
    obj(g, 'lago', { raio: 5 }, -18, -14, 0, 0, 1, ctx.animar);
    morrosLonge(g, rnd, ['#b39b6a', '#a68f5f', '#c2a878'], 240);
    ctx.chao = 'capim_seco';
    ctx.rotas = {
      tipo: 'savana',
      pastos: [{ x0: -40, z0: -40, x1: 40, z1: -14, animais: ['zebra', 'girafa', 'elefante', 'zebra', 'rinoceronte'], n: 8 }, { x0: 12, z0: -24, x1: 30, z1: -12, animais: ['leao'], n: 2 }],
      aves: 6, centroAves: [0, -40], raioAves: 30, alturaAves: 26, corAves: '#4e342e',
    };
  },

  // ---------------- DESERTO (V4) ----------------
  deserto(g, ctx) {
    const rnd = sem(ctx, 2301);
    for (let i = 0; i < 18; i++) { const a = rnd() * TAU; const r = 25 + rnd() * 140; if (Math.sin(a) > 0.6 && r < 50) continue; obj(g, 'duna', { cor: escolhe(rnd, ['#e6c98f', '#dcb878', '#efd6a0']) }, Math.cos(a) * r, Math.sin(a) * r - 20, rnd() * TAU, 0, 1 + rnd() * 2); }
    vegetar(g, ctx, { bioma: 'arido', area: [-40, -45, 40, 12], evitar: [{ x: 0, z: 0, r: 6 }, { x0: -6, z0: 4, x1: 6, z1: 50 }], arvores: 22, chao: 70, semente: 2303 });
    obj(g, 'lago', { raio: 4 }, 24, -22, 0, 0, 1, ctx.animar);
    plantar(g, ctx, { especies: ['coqueiro', 'palmeira'], pontos: [[19, -24], [28, -18], [26, -27], [21, -17]], semente: 2304 });
    obj(g, 'canion', {}, -60, -90, 0.3, 0, 1.5);
    ctx.chao = 'areia';
    ctx.rotas = { tipo: 'deserto', pastos: [{ x0: -30, z0: -36, x1: 10, z1: -14, animais: ['camelo'], n: 3 }], aves: 3, centroAves: [0, -40], raioAves: 30, alturaAves: 30, corAves: '#4e342e' };
  },

  // ---------------- MONTANHAS (V4) ----------------
  montanhas(g, ctx) {
    const rnd = sem(ctx, 2401);
    for (let i = 0; i < 9; i++) { const a = Math.PI + 0.2 + (i / 8) * (Math.PI - 0.4); obj(g, 'montanha_neve', {}, Math.cos(a) * (120 + rnd() * 40), Math.sin(a) * (110 + rnd() * 30) - 10, rnd() * TAU, 0, 2.6 + rnd() * 1.4); }
    vegetar(g, ctx, { bioma: 'temperado', area: [-80, -70, 80, 30], evitar: [{ x: 0, z: 0, r: 9 }, { x0: -8, z0: 4, x1: 8, z1: 50 }], arvores: 60, chao: 80, semente: 2403 });
    obj(g, 'lago', { raio: 8 }, -20, -26, 0, 0, 1, ctx.animar);
    for (let i = 0; i < 8; i++) obj(g, 'pedregulho', {}, (rnd() - 0.5) * 50, -8 - rnd() * 30, rnd() * 6, 0, 0.6 + rnd());
    ctx.chao = 'grama';
    ctx.rotas = { tipo: 'montanha', pastos: [{ x0: -30, z0: -30, x1: 30, z1: -12, animais: ['cabra', 'lhama', 'alce'], n: 5 }], aves: 5, centroAves: [0, -40], raioAves: 30, alturaAves: 34, corAves: '#4e342e' };
  },

  // ---------------- REGIÃO POLAR (V4) ----------------
  polar(g, ctx) {
    const rnd = sem(ctx, 2501);
    const mar = new THREE.Mesh(new THREE.PlaneGeometry(600, 260), new THREE.MeshStandardMaterial({ color: '#1f6fa8', roughness: 0.2 })); mar.rotation.x = -Math.PI / 2; mar.position.set(0, -0.3, -170); g.add(mar);
    for (let i = 0; i < 10; i++) obj(g, 'iceberg', {}, (rnd() - 0.5) * 200, -70 - rnd() * 100, rnd() * TAU, 0, 1 + rnd() * 2, ctx.animar);
    for (let i = 0; i < 12; i++) obj(g, 'pedregulho', { cor: '#e3f2fd' }, (rnd() - 0.5) * 80, -10 - rnd() * 30, rnd() * 6, 0, 0.6 + rnd());
    // iglu
    const iglu = new THREE.Mesh(new THREE.SphereGeometry(2.2, 14, 8, 0, TAU, 0, Math.PI / 2), mat('#f4f8fc')); iglu.position.set(-14, 0, -12); g.add(iglu);
    vegetar(g, ctx, { bioma: 'polar', area: [-90, -60, 90, 20], evitar: [{ x: 0, z: 0, r: 10 }, { x0: -8, z0: 4, x1: 8, z1: 50 }, { x0: -80, z0: -60, x1: 80, z1: -45 }], arvores: 16, chao: 30, semente: 2503 });
    ctx.chao = 'neve';
    ctx.rotas = { tipo: 'polar', pastos: [{ x0: -6, z0: -30, x1: 26, z1: -12, animais: ['pinguim', 'pinguim', 'pinguim', 'foca'], n: 10 }, { x0: -40, z0: -40, x1: -20, z1: -24, animais: ['urso_polar'], n: 1 }], aves: 6, centroAves: [0, -40], raioAves: 30, alturaAves: 20, corAves: '#eceff1' };
  },

  // ---------------- FUNDO DO MAR (V4) e FUNDO DO RIO ----------------
  fundo_do_mar(g, ctx) {
    const rnd = sem(ctx, 2601);
    for (let i = 0; i < 14; i++) { const a = rnd() * TAU; const r = 10 + rnd() * 60; if (Math.sin(a) > 0.5 && r < 25) continue; obj(g, 'recife_coral', {}, Math.cos(a) * r, Math.sin(a) * r - 10, rnd() * TAU, 0, 1 + rnd() * 1.5); }
    vegetar(g, ctx, { bioma: 'submarino', area: [-60, -70, 60, 10], evitar: [{ x: 0, z: 0, r: 7 }, { x0: -6, z0: 3, x1: 6, z1: 40 }], arvores: 40, chao: 30, semente: 2603 });
    for (let i = 0; i < 10; i++) obj(g, escolhe(rnd, ['estrela_mar', 'concha', 'seixos']), {}, (rnd() - 0.5) * 30, -6 - rnd() * 20, rnd() * 6);
    const peixes = ['peixe_palhaco', 'peixe_tropical', 'peixe', 'tartaruga_marinha', 'arraia', 'agua_viva', 'polvo'];
    for (let i = 0; i < 14; i++) { const o = lugar(escolhe(rnd, peixes), { altura: 1 + rnd() * 5, fase: rnd() * 10, cor: escolhe(rnd, ['#1e88e5', '#fdd835', '#e53935', '#8e24aa']) }); if (!o) continue; const cx = (rnd() - 0.5) * 40; const cz = -12 - rnd() * 30; const rr = 3 + rnd() * 8; const v = 0.15 + rnd() * 0.2; const f = rnd() * TAU; g.add(o); ctx.animar.push((t) => { const a = f + t * v; o.position.set(cx + Math.cos(a) * rr, 0, cz + Math.sin(a) * rr); o.rotation.y = -a; o.userData.update?.(t); }); }
    for (let i = 0; i < 8; i++) { const raio = new THREE.Mesh(new THREE.CylinderGeometry(2, 6, 80, 6, 1, true), new THREE.MeshBasicMaterial({ color: '#cfefff', transparent: true, opacity: 0.08, side: THREE.DoubleSide, fog: false, depthWrite: false })); raio.position.set((rnd() - 0.5) * 80, 40, -20 - rnd() * 60); raio.rotation.z = (rnd() - 0.5) * 0.4; g.add(raio); }
    ctx.chao = 'fundo_mar';
    ctx.rotas = { tipo: 'mar' };
  },
  fundo_rio(g, ctx) {
    const rnd = sem(ctx, 2701);
    for (let i = 0; i < 30; i++) obj(g, escolhe(rnd, ['seixos', 'pedregulho', 'seixos']), { cor: '#8d8d7a', semente: i }, (rnd() - 0.5) * 70, -4 - rnd() * 50, rnd() * 6, 0, 0.5 + rnd());
    vegetar(g, ctx, { bioma: 'aquatico', area: [-50, -60, 50, 10], evitar: [{ x: 0, z: 0, r: 7 }, { x0: -6, z0: 3, x1: 6, z1: 40 }], arvores: 20, chao: 40, semente: 2703 });
    plantar(g, ctx, { especies: ['alga_marinha', 'taboa'], n: 40, area: [-40, -50, 40, 0], evitar: [{ x: 0, z: 0, r: 7 }], semente: 2704 });
    const bichos = ['peixe_tropical', 'peixe', 'peixe', 'tartaruga_marinha'];
    for (let i = 0; i < 10; i++) { const o = lugar(escolhe(rnd, bichos), { altura: 0.6 + rnd() * 2.5, fase: rnd() * 10, cor: escolhe(rnd, ['#9e9e9e', '#8d6e63', '#ffb300', '#607d8b']) }); if (!o) continue; const z = -8 - rnd() * 25; const v = (rnd() < 0.5 ? -1 : 1) * (0.8 + rnd()); const x0 = (rnd() - 0.5) * 60; g.add(o); ctx.animar.push((t) => { const x = ((x0 + t * v + 60) % 120 + 120) % 120 - 60; o.position.set(x, 0, z); o.rotation.y = v > 0 ? Math.PI / 2 : -Math.PI / 2; o.userData.update?.(t); }); }
    const jac = lugar('jacare', { comportamento: 'descansar' }); if (jac) { jac.position.set(-12, 0, -14); jac.rotation.y = 0.6; g.add(jac); }
    for (let i = 0; i < 6; i++) { const raio = new THREE.Mesh(new THREE.CylinderGeometry(2, 5, 60, 6, 1, true), new THREE.MeshBasicMaterial({ color: '#e8f5c8', transparent: true, opacity: 0.07, side: THREE.DoubleSide, fog: false, depthWrite: false })); raio.position.set((rnd() - 0.5) * 60, 30, -15 - rnd() * 40); g.add(raio); }
    ctx.chao = 'terra';
    ctx.rotas = { tipo: 'rio' };
  },
};
export const MUNDOS_V4_NOMES = Object.keys(MUNDOS_V4);
