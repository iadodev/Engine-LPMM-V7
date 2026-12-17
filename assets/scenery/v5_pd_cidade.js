// V5 — objetos "por dentro" da CIDADE (formato e helpers: v5_por_dentro.js). Frente = +Z, base em y = 0.
import * as THREE from 'three';
import { bx, cyl, ball, rbox, matDouble, rng } from './kit.js';
import { PD, M, oca, tubo, piv, tuboAberto, sm, fase, vidro, luz, TAU } from './v5_por_dentro.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const RX = [0, 0, Math.PI / 2]; // cilindro deitado ao longo de X
const RZ = [Math.PI / 2, 0, 0]; // cilindro deitado ao longo de Z
// carrinho/trem que entra, anda e some no fim do trecho (escala 0 nas pontas: sem "teletransporte" visível)
const vaiVem = (g, c, x0, x1) => { g.position.x = x0 + (x1 - x0) * c; g.scale.setScalar(Math.min(1, c * 10, (1 - c) * 10)); };

// Rua em corte (1,8 × 1,0 m): asfalto, brita e terra; embaixo, os canos e cabos que ninguém vê.
PD('rua_em_corte', 'Rua em corte (o que tem embaixo do asfalto)', 'Trecho de rua cortado: asfalto, brita, terra, calçada, boca de lobo, galeria de chuva, esgoto, cano de água e cabos de internet; um carrinho passa por cima.',
  'asfalto:casca:ASFALTO|calcada:casca:CALÇADA|brita:estrutura:BRITA|terra:estrutura:TERRA|bueiro:miolo:BOCA DE LOBO|chuva:miolo:GALERIA DE CHUVA|esgoto:miolo:ESGOTO|agua:miolo:CANO DE ÁGUA|cabos:miolo:CABOS DE INTERNET',
  (P, p, g) => {
    bx(P.terra, '#8d6e63', 1.8, 0.62, 1.0, 0, 0, 0, 0.005);
    bx(P.brita, '#9e9e9e', 1.3, 0.16, 1.0, -0.25, 0.62, 0, 0.005);
    const s = rng(11);
    for (let i = 0; i < 24; i++) ball(P.brita, '#616161', 0.025, -0.86 + s() * 1.2, 0.65 + s() * 0.1, 0.5, [1, 0.8, 0.6], 0);
    bx(P.asfalto, '#37474f', 1.3, 0.08, 1.0, -0.25, 0.78, 0, 0.005);
    for (let x = -0.75; x < 0.3; x += 0.3) bx(P.asfalto, '#fff59d', 0.16, 0.005, 0.04, x, 0.86, 0, 0.002);
    bx(P.calcada, '#bdbdbd', 0.5, 0.3, 1.0, 0.65, 0.62, 0, 0.005);
    bx(P.calcada, '#9e9e9e', 0.05, 0.08, 1.0, 0.42, 0.84, 0, 0.004);
    M(P.agua, new THREE.CylinderGeometry(0.045, 0.045, 1.8, 12), '#1e88e5', [0, 0.48, 0.25], RX);
    M(P.esgoto, new THREE.CylinderGeometry(0.09, 0.09, 1.8, 14), '#e65100', [0, 0.2, -0.22], RX);
    M(P.chuva, new THREE.CylinderGeometry(0.13, 0.13, 1.8, 16, 1, true), matDouble('#90a4ae'), [0, 0.22, 0.2], RX);
    M(P.cabos, new THREE.CylinderGeometry(0.035, 0.035, 1.0, 10), '#ff9800', [0.65, 0.5, 0], RZ);
    for (let i = 0; i < 4; i++) bx(P.bueiro, '#212121', 0.16, 0.02, 0.025, 0.3, 0.845, 0.1 + i * 0.065, 0.003);
    tuboAberto(P.bueiro, '#757575', 0.07, 0.07, 0.5, [0.3, 0.6, 0.2]);
    // carrinho fora das partes: fica inteiro quando a rua vira fantasma
    const carro = piv(g, 0, 0.86, -0.2);
    bx(carro, '#e53935', 0.3, 0.08, 0.16, 0, 0.03, 0, 0.02);
    bx(carro, '#ffcdd2', 0.15, 0.07, 0.14, -0.02, 0.11, 0, 0.02);
    for (const x of [-0.09, 0.09]) for (const z of [-0.08, 0.08]) M(carro, new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10), '#212121', [x, 0.035, z], RZ);
    return (tc) => vaiVem(carro, (tc % 6) / 6, -0.75, 0.2);
  },
  {
    periodo: 6, roteiro: 'asfalto>brita>terra>calcada>bueiro>chuva>esgoto>agua>cabos',
    fluxos: {
      agua: ['agua', [[-0.9, 0.48, 0.25], [0.9, 0.48, 0.25]], { tam: 0.02, taxa: 40 }],
      esgoto: ['esgoto', [[0.9, 0.2, -0.22], [-0.9, 0.2, -0.22]], { tam: 0.035, taxa: 30 }],
      chuva: ['agua', [[0.3, 1.0, 0.2], [0.3, 0.3, 0.2], [0.15, 0.18, 0.2], [-0.9, 0.16, 0.2]], { tam: 0.025, taxa: 40 }],
      internet: ['dados', [[0.65, 0.5, -0.5], [0.65, 0.5, 0.5]], { tam: 0.02, taxa: 30 }],
    },
  });

// Prédio em corte (4 andares, 2,7 m): bomba leva a água até a caixa no telhado, ela desce pelos canos; o elevador
// sobe e desce puxado pelo cabo do motor lá em cima. Ciclo de 10 s.
PD('predio_por_dentro', 'Prédio por dentro', 'Prédio de 4 andares em corte: fachada, pilares, lajes, bomba, canos, caixa d\'água no telhado, elevador com motor e fios.',
  'fachada:casca:FACHADA|pilar:estrutura:PILARES|laje:estrutura:LAJES|bomba:miolo:BOMBA|canos:miolo:CANOS|caixa:miolo:CAIXA D\'ÁGUA|elevador:miolo:ELEVADOR|motor:miolo:MOTOR DO ELEVADOR|fios:miolo:FIOS',
  (P) => {
    for (let i = 0; i <= 4; i++) bx(P.laje, '#bdbdbd', 1.2, 0.06, 0.9, 0, i * 0.6, 0, 0.004);
    for (const x of [-0.56, 0.56]) for (const z of [-0.41, 0.41]) bx(P.pilar, '#9e9e9e', 0.08, 2.4, 0.08, x, 0, z, 0.004);
    oca(P.fachada, '#ffcc80', 1.24, 2.46, 0.94, 0, 0, 0, 0.02, 'bt');
    for (let a = 0; a < 4; a++) for (const x of [-0.36, 0, 0.36]) bx(P.fachada, '#81d4fa', 0.22, 0.26, 0.012, x, a * 0.6 + 0.2, 0.475, 0.004);
    for (const x of [0.24, 0.52]) bx(P.elevador, '#757575', 0.02, 2.4, 0.02, x, 0.06, -0.15, 0.003);
    const cab = piv(P.elevador, 0.38, 0.06, -0.15);
    bx(cab, '#ffd54f', 0.24, 0.4, 0.28, 0, 0, 0, 0.01);
    bx(cab, '#8d6e63', 0.1, 0.32, 0.01, 0, 0.03, 0.145, 0.003);
    const cabo = M(P.elevador, rbox(0.012, 1, 0.012, 0.002), '#424242', [0.38, 1.4, -0.15]);
    bx(P.motor, '#546e7a', 0.3, 0.16, 0.26, 0.38, 2.46, -0.15, 0.01);
    const polia = piv(P.motor, 0.38, 2.7, -0.15);
    M(polia, new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), '#90a4ae', [0, 0, 0], RZ);
    bx(polia, '#263238', 0.02, 0.12, 0.06, 0, -0.06, 0, 0.003);
    cyl(P.caixa, '#1e88e5', 0.22, 0.2, 0.3, -0.3, 2.46, 0, 16);
    cyl(P.caixa, '#1565c0', 0.23, 0.23, 0.03, -0.3, 2.76, 0, 16);
    bx(P.bomba, '#43a047', 0.18, 0.14, 0.14, -0.4, 0.06, 0.2, 0.02);
    const rotor = piv(P.bomba, -0.4, 0.13, 0.28);
    for (let i = 0; i < 4; i++) M(rotor, rbox(0.1, 0.02, 0.01, 0.003), '#c8e6c9', [0, 0, 0], [0, 0, (i * Math.PI) / 4]);
    tubo(P.canos, '#1976d2', [[-0.4, 0.14, 0.2], [-0.48, 0.2, 0.2], [-0.48, 2.5, 0.2], [-0.32, 2.62, 0.1]], 0.022);
    tubo(P.canos, '#1976d2', [[-0.2, 2.47, -0.1], [-0.2, 2.4, -0.3], [-0.2, 0.36, -0.3]], 0.022);
    for (let a = 0; a < 4; a++) tubo(P.canos, '#1976d2', [[-0.2, a * 0.6 + 0.36, -0.3], [0.05, a * 0.6 + 0.36, -0.3]], 0.016);
    tubo(P.fios, '#fdd835', [[0.55, 0.08, 0.35], [0.55, 2.3, 0.35]], 0.012);
    bx(P.fios, '#78909c', 0.12, 0.16, 0.04, 0.5, 0.2, 0.36, 0.01);
    for (let a = 0; a < 4; a++) tubo(P.fios, '#fdd835', [[0.55, a * 0.6 + 0.5, 0.35], [0.2, a * 0.6 + 0.5, 0.35]], 0.008);
    return (tc) => {
      const c = tc % 10;
      const y = 0.06 + 1.8 * fase(c, 1, 4.5, 6, 9.5);
      cab.position.y = y;
      const L = 2.46 - (y + 0.4);
      cabo.scale.y = Math.max(0.01, L);
      cabo.position.y = y + 0.4 + L / 2;
      polia.rotation.z = (y - 0.06) / 0.07;
      rotor.rotation.z = tc * 8;
    };
  },
  {
    periodo: 10, roteiro: 'fachada>pilar>laje>bomba>canos>caixa>elevador>motor>fios',
    fluxos: {
      sobe: ['agua', [[-0.4, 0.14, 0.2], [-0.48, 0.2, 0.2], [-0.48, 2.5, 0.2], [-0.32, 2.62, 0.1]], { tam: 0.024, taxa: 30 }],
      desce: ['agua', [[-0.2, 2.47, -0.1], [-0.2, 2.4, -0.3], [-0.2, 0.4, -0.3], [0.05, 0.36, -0.3]], { tam: 0.024, taxa: 30 }],
      luz: ['eletricidade', [[0.55, 0.1, 0.35], [0.55, 2.3, 0.35]], { tam: 0.02, taxa: 30 }],
    },
  });

// Semáforo por dentro: a placa controladora conta o tempo e acende cada grupo de LEDs. Ciclo de 10 s:
// verde (0–4,5) → amarelo (4,5–6) → vermelho (6–10).
PD('semaforo_por_dentro', 'Semáforo por dentro', 'Semáforo aberto: caixa, poste, fios, placa controladora (o "relógio") e os LEDs vermelho, amarelo e verde que acendem na vez de cada um.',
  'caixa:casca:CAIXA|poste:estrutura:POSTE|fios:miolo:FIOS|placa:miolo:CONTROLADOR|vermelho:miolo:LED VERMELHO|amarelo:miolo:LED AMARELO|verde:miolo:LED VERDE',
  (P) => {
    cyl(P.poste, '#546e7a', 0.14, 0.16, 0.03, 0, 0, 0, 16);
    tuboAberto(P.poste, '#607d8b', 0.05, 0.05, 1.4, [0, 0.72, 0], 12);
    oca(P.caixa, '#263238', 0.36, 0.9, 0.3, 0, 1.42, 0, 0.02);
    const Y = { vermelho: 2.1, amarelo: 1.85, verde: 1.6 };
    const COR = { vermelho: '#ff1744', amarelo: '#ffc400', verde: '#00e676' };
    const leds = {};
    for (const [n, y] of Object.entries(Y)) {
      bx(P.caixa, '#263238', 0.26, 0.015, 0.1, 0, y + 0.11, 0.2, 0.003);
      bx(P[n], '#37474f', 0.22, 0.22, 0.01, 0, y - 0.11, 0.1, 0.004);
      leds[n] = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 6) * TAU;
        const r = i === 6 ? 0 : 0.06;
        leds[n].push(M(P[n], new THREE.SphereGeometry(0.022, 8, 6), luz(COR[n], 0.1), [Math.cos(a) * r, y + Math.sin(a) * r, 0.115]));
      }
    }
    bx(P.placa, '#2e7d32', 0.24, 0.28, 0.015, 0, 1.47, -0.1, 0.003);
    for (const [x, y] of [[-0.06, 1.62], [0.05, 1.55], [0.06, 1.66]]) bx(P.placa, '#212121', 0.06, 0.05, 0.01, x, y, -0.088, 0.002);
    const pisca = M(P.placa, new THREE.SphereGeometry(0.012, 8, 6), luz('#76ff03', 1), [-0.08, 1.52, -0.085]);
    tubo(P.fios, '#e53935', [[0, 0.04, 0], [0, 1.42, 0], [0, 1.5, -0.09]], 0.01);
    for (const [n, y] of Object.entries(Y)) tubo(P.fios, '#ffb300', [[0.08, 1.7, -0.09], [0.12, y, 0.0], [0.08, y, 0.09]], 0.007);
    return (tc) => {
      const c = tc % 10;
      const vez = c < 4.5 ? 'verde' : c < 6 ? 'amarelo' : 'vermelho';
      for (const [n, lista] of Object.entries(leds)) for (const m of lista) m.material.emissiveIntensity = n === vez ? 1.8 : 0.06;
      pisca.material.emissiveIntensity = Math.floor(tc * 2) % 2 ? 1.5 : 0.1;
    };
  },
  {
    periodo: 10, roteiro: 'caixa>poste>fios>placa>vermelho>amarelo>verde',
    fluxos: {
      energia: ['eletricidade', [[0, 0.06, 0], [0, 1.42, 0], [0, 1.5, -0.09]], { tam: 0.02, taxa: 30 }],
      verde: ['eletricidade', [[0.08, 1.7, -0.09], [0.12, 1.6, 0], [0.08, 1.6, 0.09]], { tam: 0.016, taxa: 25, fases: [[0, 4.5]] }],
      amarelo: ['eletricidade', [[0.08, 1.7, -0.09], [0.12, 1.85, 0], [0.08, 1.85, 0.09]], { tam: 0.016, taxa: 25, fases: [[4.5, 6]] }],
      vermelho: ['eletricidade', [[0.08, 1.7, -0.09], [0.12, 2.1, 0], [0.08, 2.1, 0.09]], { tam: 0.016, taxa: 25, fases: [[6, 10]] }],
    },
  });

// Estação de tratamento de água (2,2 m): captação → floculação (pás juntam a sujeira em flocos) → decantação (os
// flocos afundam) → filtro (carvão, areia, brita) → cloro → reservatório.
PD('tratamento_agua', 'Estação de tratamento de água por dentro', 'Estação de tratamento de água em corte: captação do rio, floculação, decantação, filtro de areia e carvão, cloro e reservatório de água limpa.',
  'paredes:casca:TANQUES|canos:estrutura:CANOS|captacao:miolo:CAPTAÇÃO|floculacao:miolo:FLOCULAÇÃO|decantacao:miolo:DECANTAÇÃO|filtro:miolo:FILTRO|cloro:miolo:CLORO|reservatorio:miolo:RESERVATÓRIO',
  (P) => {
    const X = [-0.65, -0.15, 0.35, 0.85];
    for (const x of X) oca(P.paredes, '#b0bec5', 0.44, 0.6, 0.7, x, 0, 0, 0.02, 't');
    // captação: rio (à esquerda) + bomba
    bx(P.captacao, '#43a047', 0.16, 0.14, 0.16, -1.0, 0, 0.2, 0.02);
    tubo(P.captacao, '#78909c', [[-1.0, 0.14, 0.2], [-0.95, 0.66, 0.2], [-0.72, 0.66, 0.2], [-0.72, 0.5, 0.2]], 0.025);
    // floculação: água barrenta, pás girando com flocos
    M(P.floculacao, rbox(0.4, 0.5, 0.66, 0.004), vidro('#a1887f', 0.5), [X[0], 0.27, 0]);
    const pas = piv(P.floculacao, X[0], 0.3, 0);
    for (const a of [0, Math.PI / 2]) M(pas, rbox(0.025, 0.34, 0.5, 0.004), '#ffb300', [0, 0, 0], [0, 0, a]);
    const s = rng(5);
    for (let i = 0; i < 10; i++) ball(pas, '#6d4c41', 0.018 + 0.012 * s(), (s() - 0.5) * 0.3, (s() - 0.5) * 0.3, (s() - 0.5) * 0.5, [1, 1, 1], 0);
    // decantação: flocos caindo até o lodo
    M(P.decantacao, rbox(0.4, 0.5, 0.66, 0.004), vidro('#bcaaa4', 0.4), [X[1], 0.27, 0]);
    bx(P.decantacao, '#5d4037', 0.4, 0.06, 0.66, X[1], 0.02, 0, 0.004);
    const flocos = [];
    for (let i = 0; i < 9; i++) flocos.push(ball(P.decantacao, '#6d4c41', 0.025, X[1] + (s() - 0.5) * 0.3, 0.4, (s() - 0.5) * 0.5, [1, 1, 1], 0));
    // filtro: brita, areia e carvão, com água por cima
    bx(P.filtro, '#9e9e9e', 0.4, 0.1, 0.66, X[2], 0.02, 0, 0.004);
    bx(P.filtro, '#ffe0b2', 0.4, 0.14, 0.66, X[2], 0.12, 0, 0.004);
    bx(P.filtro, '#424242', 0.4, 0.08, 0.66, X[2], 0.26, 0, 0.004);
    M(P.filtro, rbox(0.4, 0.2, 0.66, 0.004), vidro('#80deea', 0.45), [X[2], 0.45, 0]);
    // cloro: tanquinho apoiado na parede de trás do reservatório, pingando
    bx(P.cloro, '#90a4ae', 0.2, 0.02, 0.14, X[3], 0.6, -0.28, 0.004);
    cyl(P.cloro, '#c0ca33', 0.07, 0.07, 0.16, X[3], 0.62, -0.28, 12);
    tubo(P.cloro, '#9e9d24', [[X[3] + 0.07, 0.68, -0.28], [X[3] + 0.12, 0.68, -0.2], [X[3] + 0.12, 0.52, -0.15]], 0.01);
    const nivel = piv(P.reservatorio, X[3], 0.02, 0);
    M(nivel, rbox(0.4, 0.46, 0.66, 0.004), vidro('#29b6f6', 0.55), [0, 0.23, 0]);
    // canos entre os tanques (por cima das paredes) e a saída para a cidade
    for (let i = 1; i < 3; i++) tubo(P.canos, '#78909c', [[X[i] + 0.15, 0.5, 0.25], [X[i] + 0.15, 0.66, 0.25], [X[i + 1] - 0.15, 0.66, 0.25], [X[i + 1] - 0.15, 0.5, 0.25]], 0.02);
    tubo(P.canos, '#78909c', [[X[0] + 0.15, 0.45, 0.25], [X[1] - 0.15, 0.45, 0.25]], 0.02);
    tubo(P.canos, '#1976d2', [[X[3], 0.06, 0.25], [1.2, 0.06, 0.25]], 0.025);
    return (tc) => {
      pas.rotation.z = tc * 1.2;
      flocos.forEach((f, i) => { f.position.y = 0.48 - ((tc * 0.12 + i / 9) % 1) * 0.4; });
      nivel.scale.y = 0.92 + 0.08 * Math.sin(tc * 0.8);
    };
  },
  {
    periodo: 6, roteiro: 'captacao>floculacao>decantacao>filtro>cloro>reservatorio>canos',
    fluxos: {
      bruta: ['terra', [[-1.0, 0.14, 0.2], [-0.95, 0.66, 0.2], [-0.72, 0.66, 0.2], [-0.72, 0.45, 0.2]], { tam: 0.022, taxa: 30 }],
      limpa: ['agua', [[0.0, 0.5, 0.25], [0.0, 0.66, 0.25], [0.2, 0.66, 0.25], [0.2, 0.5, 0.25], [0.35, 0.3, 0.2], [0.35, 0.05, 0.2], [0.6, 0.66, 0.25], [0.7, 0.5, 0.25]], { tam: 0.02, taxa: 30 }],
      cloro: ['moleculas', [[0.97, 0.62, -0.18], [0.95, 0.2, -0.1]], { tam: 0.015, taxa: 15 }],
      cidade: ['agua', [[0.85, 0.06, 0.25], [1.2, 0.06, 0.25]], { tam: 0.022, taxa: 30 }],
    },
  });

// Estação de tratamento de esgoto (2,2 m): grade segura o lixo, a areia assenta, bactérias comem a sujeira no
// reator (o soprador dá ar a elas), o decantador separa o lodo e a água limpa volta para o rio.
PD('tratamento_esgoto', 'Estação de tratamento de esgoto por dentro', 'Estação de tratamento de esgoto em corte: grade, caixa de areia, reator com bactérias e bolhas de ar, decantador com raspador girando e a água limpa voltando para o rio.',
  'paredes:casca:TANQUES|grade:miolo:GRADE|areia:miolo:CAIXA DE AREIA|reator:miolo:REATOR|bacterias:miolo:BACTÉRIAS|ar:miolo:SOPRADOR DE AR|decantador:miolo:DECANTADOR|rio:miolo:RIO',
  (P) => {
    oca(P.paredes, '#b0bec5', 0.3, 0.5, 0.5, -0.85, 0, 0, 0.02, 't');
    oca(P.paredes, '#b0bec5', 0.34, 0.5, 0.6, -0.5, 0, 0, 0.02, 't');
    oca(P.paredes, '#b0bec5', 0.56, 0.6, 0.7, 0.0, 0, 0, 0.02, 't');
    tuboAberto(P.paredes, '#b0bec5', 0.27, 0.27, 0.5, [0.6, 0.25, 0], 24);
    for (let i = 0; i < 6; i++) bx(P.grade, '#37474f', 0.015, 0.46, 0.015, -0.85, 0.02, -0.2 + i * 0.08, 0.002);
    const s = rng(3);
    for (let i = 0; i < 5; i++) bx(P.grade, ['#e91e63', '#ffeb3b', '#8bc34a', '#03a9f4', '#ff5722'][i], 0.05, 0.05, 0.05, -0.9, 0.12 + s() * 0.25, -0.18 + s() * 0.36, 0.01);
    M(P.areia, rbox(0.3, 0.38, 0.56, 0.004), vidro('#8d6e63', 0.45), [-0.5, 0.21, 0]);
    bx(P.areia, '#e0c08a', 0.3, 0.07, 0.56, -0.5, 0.02, 0, 0.01);
    M(P.reator, rbox(0.52, 0.5, 0.66, 0.004), vidro('#8d6e63', 0.45), [0, 0.27, 0]);
    const bac = piv(P.bacterias, 0, 0, 0);
    const bacs = [];
    for (let i = 0; i < 12; i++) bacs.push([M(bac, new THREE.CapsuleGeometry(0.012, 0.03, 4, 8), '#7cb342', [(s() - 0.5) * 0.42, 0.1 + s() * 0.35, (s() - 0.5) * 0.5], [s() * 3, s() * 3, 0]), s() * TAU]);
    bx(P.ar, '#1565c0', 0.18, 0.14, 0.14, 0.0, 0.62, -0.42, 0.02);
    tubo(P.ar, '#90a4ae', [[0, 0.7, -0.35], [0, 0.7, -0.25], [0, 0.04, -0.25], [0, 0.04, 0.25]], 0.015);
    for (const z of [-0.15, 0.05, 0.22]) cyl(P.ar, '#cfd8dc', 0.05, 0.05, 0.015, 0, 0.03, z, 12);
    M(P.decantador, new THREE.CylinderGeometry(0.25, 0.25, 0.42, 24), vidro('#81d4fa', 0.45), [0.6, 0.23, 0]);
    M(P.decantador, new THREE.ConeGeometry(0.25, 0.1, 24), '#5d4037', [0.6, 0.07, 0], [Math.PI, 0, 0]);
    const rasp = piv(P.decantador, 0.6, 0.1, 0);
    bx(rasp, '#ffb300', 0.48, 0.02, 0.03, 0, 0, 0, 0.003);
    cyl(rasp, '#ffb300', 0.012, 0.012, 0.45, 0, 0, 0, 8);
    bx(P.rio, '#29b6f6', 0.26, 0.04, 0.8, 1.0, 0, 0, 0.01);
    tubo(P.rio, '#78909c', [[0.82, 0.4, 0.1], [0.95, 0.4, 0.1], [0.98, 0.1, 0.1]], 0.02);
    return (tc) => {
      rasp.rotation.y = tc * 0.6;
      bacs.forEach(([m, f], i) => { m.position.y = 0.12 + ((i * 0.031 + 0.02 * Math.sin(tc * 2 + f)) % 0.38); m.rotation.z = tc + f; });
    };
  },
  {
    periodo: 6, roteiro: 'grade>areia>reator>bacterias>ar>decantador>rio',
    fluxos: {
      esgoto: ['esgoto', [[-1.1, 0.35, 0.1], [-0.85, 0.35, 0.1], [-0.5, 0.33, 0.1], [-0.15, 0.33, 0.1]], { tam: 0.03, taxa: 30 }],
      ar: ['bolha', [[0, 0.05, 0], [0, 0.55, 0]], { tam: 0.02, taxa: 40, disp: 0.18 }],
      limpa: ['agua', [[0.2, 0.45, 0.1], [0.45, 0.4, 0.1], [0.6, 0.38, 0], [0.82, 0.4, 0.1], [0.95, 0.4, 0.1], [0.98, 0.06, 0.1]], { tam: 0.022, taxa: 30 }],
    },
  });

// Metrô em corte (2,4 m): túnel sob a rua, trilhos, terceiro trilho (a energia), plataforma e escada rolante.
// Ciclo de 10 s: o trem chega, para, abre as portas e sai.
PD('metro_por_dentro', 'Metrô por dentro (túnel em corte)', 'Túnel do metrô embaixo da rua: terra, túnel, trilhos, terceiro trilho com a energia, plataforma, escada rolante e o trem chegando, parando e saindo.',
  'terra:casca:TERRA|rua:casca:RUA|tunel:estrutura:TÚNEL|trilhos:estrutura:TRILHOS|terceiro:miolo:TERCEIRO TRILHO|trem:miolo:TREM|plataforma:miolo:PLATAFORMA|escada:miolo:ESCADA ROLANTE',
  (P) => {
    oca(P.terra, '#8d6e63', 2.4, 1.3, 1.2, 0, 0, 0, 0.03, 't');
    bx(P.rua, '#455a64', 2.4, 0.06, 1.2, 0, 1.3, 0, 0.005);
    for (let x = -1.0; x < 1.1; x += 0.4) bx(P.rua, '#fff59d', 0.2, 0.005, 0.04, x, 1.36, 0, 0.002);
    M(P.tunel, new THREE.CylinderGeometry(0.55, 0.55, 2.4, 24, 1, true, 0, Math.PI), matDouble('#b0bec5'), [0, 0.1, 0], [0, 0, Math.PI / 2]);
    bx(P.tunel, '#9e9e9e', 2.4, 0.06, 1.1, 0, 0.04, 0, 0.004);
    for (const z of [-0.27, -0.03]) bx(P.trilhos, '#78909c', 2.4, 0.03, 0.025, 0, 0.1, z, 0.003);
    for (let x = -1.1; x <= 1.11; x += 0.2) bx(P.trilhos, '#6d4c41', 0.06, 0.02, 0.4, x, 0.09, -0.15, 0.003);
    bx(P.terceiro, '#fdd835', 2.4, 0.04, 0.05, 0, 0.1, -0.44, 0.004);
    const trem = piv(P.trem, 0, 0.13, -0.15);
    bx(trem, '#eceff1', 1.0, 0.36, 0.42, 0, 0, 0, 0.04);
    bx(trem, '#1e88e5', 1.0, 0.05, 0.425, 0, 0.08, 0, 0.004);
    for (let i = 0; i < 4; i++) bx(trem, '#4fc3f7', 0.14, 0.1, 0.43, -0.36 + i * 0.24, 0.2, 0, 0.004);
    const portas = [];
    for (const x of [-0.24, 0.24]) for (const lado of [-1, 1]) portas.push([bx(trem, '#90a4ae', 0.07, 0.26, 0.012, x + lado * 0.035, 0.03, 0.215, 0.003), x + lado * 0.035, lado]);
    bx(P.plataforma, '#bdbdbd', 1.2, 0.18, 0.36, 0.5, 0.06, 0.3, 0.005);
    bx(P.plataforma, '#fdd835', 1.2, 0.005, 0.04, 0.5, 0.24, 0.14, 0.002);
    // escada rolante: da plataforma até a rua, com degraus andando
    const A = new THREE.Vector3(0.95, 0.24, 0.35);
    const B = new THREE.Vector3(0.55, 1.3, 0.35);
    const d = B.clone().sub(A);
    const meio = A.clone().addScaledVector(d, 0.5);
    const lateral = M(P.escada, rbox(0.04, d.length(), 0.24, 0.004), '#607d8b', [meio.x, meio.y, meio.z]);
    lateral.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    const degraus = [];
    for (let i = 0; i < 9; i++) degraus.push(bx(P.escada, '#cfd8dc', 0.06, 0.02, 0.2, 0, 0, 0, 0.003));
    return (tc) => {
      const c = tc % 10;
      const x = c < 3 ? -0.65 + 0.65 * sm(c / 3) : c < 6 ? 0 : 0.65 * sm((c - 6) / 3);
      trem.position.x = x;
      trem.scale.setScalar(Math.min(1, (c + 0.01) * 4, (10 - c) * 4));
      const ab = fase(c, 3.3, 3.8, 5.3, 5.8) * 0.06;
      for (const [m, x0, lado] of portas) m.position.x = x0 + lado * ab;
      degraus.forEach((m, i) => { const k = ((tc * 0.12 + i / 9) % 1); m.position.copy(A).addScaledVector(d, k); m.position.x -= 0.03; });
    };
  },
  {
    periodo: 10, roteiro: 'rua>terra>tunel>trilhos>terceiro>trem>plataforma>escada',
    fluxos: {
      energia: ['eletricidade', [[-1.2, 0.15, -0.44], [1.2, 0.15, -0.44]], { tam: 0.02, taxa: 30 }],
      pessoas: ['ar', [[0.95, 0.3, 0.35], [0.55, 1.36, 0.35]], { tam: 0.02, taxa: 10 }],
    },
  });

// Hidrelétrica em corte (2 m): a água da represa desce pelo duto forçado, gira a turbina; o eixo gira o gerador e
// a energia sai pela linha de transmissão.
PD('hidreletrica_por_dentro', 'Hidrelétrica por dentro', 'Usina hidrelétrica em corte: represa, barragem, grade, duto forçado, turbina, gerador, rio e linha de transmissão.',
  'barragem:casca:BARRAGEM|represa:estrutura:REPRESA|grade:miolo:GRADE|duto:miolo:DUTO FORÇADO|turbina:miolo:TURBINA|gerador:miolo:GERADOR|rio:miolo:RIO|linha:miolo:LINHA DE TRANSMISSÃO',
  (P) => {
    const forma = new THREE.Shape([new THREE.Vector2(-0.35, 0), new THREE.Vector2(0.3, 0), new THREE.Vector2(-0.12, 1.45), new THREE.Vector2(-0.35, 1.45)]);
    const geo = new THREE.ExtrudeGeometry(forma, { depth: 0.9, bevelEnabled: false });
    geo.translate(0, 0, -0.45);
    M(P.barragem, geo, matDouble('#b0bec5'));
    oca(P.barragem, '#eceff1', 0.5, 0.7, 0.6, 0.55, 0, 0, 0.02, 'b');
    M(P.represa, rbox(0.65, 1.3, 0.9, 0.004), vidro('#1e88e5', 0.5), [-0.68, 0.65, 0]);
    for (let i = 0; i < 6; i++) bx(P.grade, '#37474f', 0.015, 0.25, 0.015, -0.37, 0.78, -0.12 + i * 0.05, 0.002);
    tubo(P.duto, '#607d8b', [[-0.36, 0.9, 0], [-0.2, 0.78, 0], [0.25, 0.28, 0], [0.45, 0.18, 0]], 0.07);
    cyl(P.turbina, '#546e7a', 0.16, 0.16, 0.08, 0.55, 0.12, 0, 20);
    const rotor = piv(P.turbina, 0.55, 0.16, 0);
    for (let i = 0; i < 6; i++) M(rotor, rbox(0.12, 0.05, 0.015, 0.004), '#ffb300', [Math.cos((i / 6) * TAU) * 0.07, 0, Math.sin((i / 6) * TAU) * 0.07], [0.5, -(i / 6) * TAU, 0]);
    const eixo = piv(P.gerador, 0.55, 0.2, 0);
    cyl(eixo, '#90a4ae', 0.025, 0.025, 0.25, 0, 0, 0, 10);
    cyl(P.gerador, '#c62828', 0.15, 0.15, 0.2, 0.55, 0.42, 0, 20);
    const ima = piv(P.gerador, 0.55, 0.44, 0);
    for (let i = 0; i < 4; i++) bx(ima, i % 2 ? '#1565c0' : '#e53935', 0.06, 0.16, 0.04, Math.cos((i / 4) * TAU) * 0.09, 0, Math.sin((i / 4) * TAU) * 0.09, 0.005);
    M(P.rio, rbox(0.4, 0.1, 0.9, 0.004), vidro('#29b6f6', 0.6), [1.0, 0.05, 0]);
    cyl(P.linha, '#757575', 0.02, 0.03, 1.2, 0.95, 0, -0.35, 8);
    bx(P.linha, '#757575', 0.3, 0.03, 0.03, 0.95, 1.18, -0.35, 0.004);
    tubo(P.linha, '#212121', [[0.55, 0.62, 0], [0.7, 0.95, -0.2], [0.85, 1.2, -0.35]], 0.008);
    return (tc) => { rotor.rotation.y = tc * 5; eixo.rotation.y = tc * 5; ima.rotation.y = tc * 5; };
  },
  {
    periodo: 4, roteiro: 'represa>barragem>grade>duto>turbina>gerador>rio>linha',
    fluxos: {
      agua: ['agua', [[-0.85, 0.95, 0], [-0.37, 0.9, 0], [-0.2, 0.78, 0], [0.25, 0.28, 0], [0.5, 0.17, 0], [0.8, 0.08, 0], [1.15, 0.08, 0]], { tam: 0.03, taxa: 50 }],
      energia: ['eletricidade', [[0.55, 0.62, 0], [0.7, 0.95, -0.2], [0.85, 1.2, -0.35], [1.1, 1.2, -0.35]], { tam: 0.02, taxa: 30 }],
    },
  });

// Painel solar por dentro: a luz do sol bate nas células de silício, solta elétrons que andam pelos contatos e fios
// até o inversor, que liga a lâmpada. Ciclo de 6 s: sol (0–4) → nuvem passa (4–5,5) → sol.
PD('painel_solar_por_dentro', 'Painel solar por dentro', 'Placa solar em camadas: vidro, células de silício, contatos, moldura, fios e inversor; a luz vira eletricidade e acende uma lâmpada (quando uma nuvem passa, ela enfraquece).',
  'vidro:casca:VIDRO|moldura:estrutura:MOLDURA|celulas:miolo:CÉLULAS DE SILÍCIO|contatos:miolo:CONTATOS|fios:miolo:FIOS|inversor:miolo:INVERSOR|lampada:miolo:LÂMPADA',
  (P) => {
    const ang = -0.55;
    const placa = (pai) => { const t = piv(pai, 0, 0.75, 0); t.rotation.x = ang; return t; };
    const mo = placa(P.moldura);
    for (const z of [-0.46, 0.46]) bx(mo, '#90a4ae', 1.44, 0.04, 0.04, 0, -0.03, z, 0.004);
    for (const x of [-0.7, 0.7]) bx(mo, '#90a4ae', 0.04, 0.04, 0.96, x, -0.03, 0, 0.004);
    bx(mo, '#eceff1', 1.36, 0.01, 0.88, 0, -0.03, 0, 0.002);
    for (const x of [-0.5, 0.5]) { bx(P.moldura, '#78909c', 0.04, 0.95, 0.04, x, 0, -0.3, 0.004); bx(P.moldura, '#78909c', 0.04, 0.55, 0.04, x, 0, 0.3, 0.004); }
    const ce = placa(P.celulas);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) bx(ce, '#1a237e', 0.2, 0.012, 0.19, -0.55 + i * 0.22, -0.01, -0.33 + j * 0.22, 0.004);
    const co = placa(P.contatos);
    for (let j = 0; j < 4; j++) for (const dz of [-0.05, 0.05]) bx(co, '#e0e0e0', 1.32, 0.004, 0.008, 0, 0.003, -0.33 + j * 0.22 + dz, 0.001);
    const vi = placa(P.vidro);
    M(vi, rbox(1.4, 0.02, 0.92, 0.004), vidro('#e1f5fe', 0.35), [0, 0.03, 0]);
    bx(P.inversor, '#eceff1', 0.24, 0.3, 0.12, 0.85, 0, -0.3, 0.02);
    const led = M(P.inversor, new THREE.SphereGeometry(0.015, 8, 6), luz('#00e676', 1), [0.8, 0.24, -0.235]);
    bx(P.inversor, '#263238', 0.1, 0.05, 0.01, 0.88, 0.18, -0.238, 0.002);
    tubo(P.fios, '#e53935', [[0.66, 0.7, -0.15], [0.78, 0.5, -0.3], [0.85, 0.3, -0.3]], 0.01);
    tubo(P.fios, '#212121', [[0.85, 0.02, -0.24], [0.85, 0.02, 0.4], [-0.85, 0.02, 0.4], [-0.85, 0.6, 0.4]], 0.01);
    cyl(P.lampada, '#546e7a', 0.08, 0.1, 0.02, -0.85, 0, 0.4, 12);
    cyl(P.lampada, '#546e7a', 0.012, 0.012, 0.6, -0.85, 0, 0.4, 8);
    const bulbo = M(P.lampada, new THREE.SphereGeometry(0.07, 14, 10), luz('#fff59d', 1), [-0.85, 0.66, 0.4]);
    return (tc) => {
      const sol = 1 - fase(tc % 6, 4, 4.4, 5.1, 5.5) * 0.85;
      bulbo.material.emissiveIntensity = 0.15 + 1.6 * sol;
      led.material.emissiveIntensity = 0.3 + 1.2 * sol;
    };
  },
  {
    periodo: 6, roteiro: 'vidro>celulas>contatos>moldura>fios>inversor>lampada',
    fluxos: {
      sol: ['luz', [[-0.3, 1.3, 0.35], [-0.1, 0.85, 0.05]], { tam: 0.03, taxa: 30, disp: 0.3, fases: [[0, 4], [5.5, 6]] }],
      eletrons: ['eletricidade', [[-0.6, 0.78, -0.05], [0.66, 0.72, -0.12], [0.78, 0.5, -0.3], [0.85, 0.3, -0.3]], { tam: 0.02, taxa: 30, fases: [[0, 4.2], [5.3, 6]] }],
      casa: ['eletricidade', [[0.85, 0.03, -0.24], [0.85, 0.03, 0.4], [-0.85, 0.03, 0.4], [-0.85, 0.6, 0.4]], { tam: 0.02, taxa: 30, fases: [[0, 4.4], [5.4, 6]] }],
    },
  });

// Torre eólica por dentro (2,8 m): o vento gira as pás; o eixo lento entra na caixa de engrenagens, que faz o eixo
// rápido girar o gerador; os cabos descem pela torre.
PD('eolica_por_dentro', 'Torre eólica (cata-vento de energia) por dentro', 'Aerogerador por dentro: pás, eixo lento, caixa de engrenagens, gerador, nacele, torre oca com cabos e o transformador na base.',
  'nacele:casca:NACELE|torre:estrutura:TORRE|pas:miolo:PÁS|eixo:miolo:EIXO|caixa:miolo:CAIXA DE ENGRENAGENS|gerador:miolo:GERADOR|cabos:miolo:CABOS',
  (P) => {
    bx(P.torre, '#9e9e9e', 1.5, 0.08, 0.8, 0, 0, 0, 0.01);
    tuboAberto(P.torre, '#eceff1', 0.06, 0.1, 1.8, [0, 0.98, 0], 16);
    oca(P.nacele, '#fafafa', 0.7, 0.26, 0.28, 0.02, 1.86, 0, 0.012);
    const Y = 1.99;
    const cubo = piv(P.pas, -0.42, Y, 0);
    M(cubo, new THREE.ConeGeometry(0.07, 0.14, 14), '#eceff1', [-0.05, 0, 0], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 3; i++) {
      const b = piv(cubo, 0, 0, 0);
      b.rotation.x = (i / 3) * TAU;
      M(b, rbox(0.02, 0.75, 0.09, 0.006), '#fafafa', [0, 0.42, 0], [0.25, 0, 0]);
    }
    const lento = piv(P.eixo, -0.42, Y, 0);
    M(lento, new THREE.CylinderGeometry(0.025, 0.025, 0.36, 10), '#78909c', [0.18, 0, 0], [0, 0, Math.PI / 2]);
    bx(P.caixa, '#546e7a', 0.16, 0.2, 0.2, -0.0, Y - 0.1, 0, 0.01);
    const e1 = piv(P.caixa, -0.05, Y, 0.105);
    const e2 = piv(P.caixa, 0.04, Y + 0.02, 0.105);
    const dente = (g, r, n) => { M(g, new THREE.CylinderGeometry(r, r, 0.02, 16), '#ffb300', [0, 0, 0], RZ); for (let i = 0; i < n; i++) M(g, rbox(0.018, 0.018, 0.02, 0.003), '#ffa000', [Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r, 0]); };
    dente(e1, 0.06, 12);
    dente(e2, 0.03, 6);
    const rapido = piv(P.gerador, 0.08, Y + 0.02, 0);
    M(rapido, new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), '#78909c', [0.06, 0, 0], [0, 0, Math.PI / 2]);
    M(P.gerador, new THREE.CylinderGeometry(0.08, 0.08, 0.16, 16), '#c62828', [0.24, Y, 0], [0, 0, Math.PI / 2]);
    tubo(P.cabos, '#212121', [[0.24, Y - 0.08, 0], [0.05, 1.86, 0], [0, 1.6, 0], [0, 0.12, 0], [0.45, 0.1, 0.15]], 0.012);
    bx(P.cabos, '#43a047', 0.2, 0.2, 0.16, 0.5, 0.08, 0.15, 0.01);
    return (tc) => {
      cubo.rotation.x = -tc * 1.2;
      lento.rotation.x = -tc * 1.2;
      e1.rotation.z = tc * 1.2;
      e2.rotation.z = -tc * 2.4;
      rapido.rotation.x = -tc * 6;
    };
  },
  {
    periodo: 4, roteiro: 'pas>nacele>eixo>caixa>gerador>cabos>torre',
    fluxos: {
      vento: ['ar', [[-1.0, 1.99, 0.1], [-0.5, 1.99, 0]], { tam: 0.03, taxa: 30, disp: 0.35 }],
      energia: ['eletricidade', [[0.24, 1.9, 0], [0.05, 1.86, 0], [0, 1.6, 0], [0, 0.14, 0], [0.45, 0.12, 0.15]], { tam: 0.02, taxa: 30 }],
    },
  });

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
