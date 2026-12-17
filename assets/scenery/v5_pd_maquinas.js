// V5 — objetos "por dentro": MÁQUINAS (formato e helpers: v5_por_dentro.js). Frente = +Z, base em y = 0.
import * as THREE from 'three';
import { bx, cyl, rbox, matDouble } from './kit.js';
import { PD, M, oca, viga, tubo, piv, tuboAberto, fase, vidro, luz, TAU } from './v5_por_dentro.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const RX = [0, 0, Math.PI / 2]; // cilindro deitado ao longo de X
const RZ = [Math.PI / 2, 0, 0]; // cilindro deitado ao longo de Z
// peça inclinada para trás (celular, controle em pé num suporte): cada parte ganha um pivô com a mesma inclinação;
// inc() leva um ponto da peça para o objeto (para os fluxos)
const inclinada = (a, y0) => ({
  piv: (pai) => { const t = piv(pai, 0, y0, 0); t.rotation.x = a; return t; },
  inc: (x, y, z) => [x, +(y0 + y * Math.cos(a) - z * Math.sin(a)).toFixed(3), +(y * Math.sin(a) + z * Math.cos(a)).toFixed(3)],
});
// hélice de ventoinha: n pás num pivô que gira no eixo dado
function ventoinha(pai, pos, eixo, r, n = 7, cor = '#90a4ae') {
  const p = piv(pai, ...pos);
  const g = piv(p);
  if (eixo === 'x') g.rotation.z = Math.PI / 2; else if (eixo === 'z') g.rotation.x = Math.PI / 2;
  const h = piv(g);
  cyl(h, '#455a64', r * 0.3, r * 0.3, r * 0.25, 0, -r * 0.12, 0, 12);
  for (let i = 0; i < n; i++) M(h, rbox(r * 0.75, 0.006, r * 0.32, 0.002), cor, [Math.cos((i / n) * TAU) * r * 0.55, 0, Math.sin((i / n) * TAU) * r * 0.55], [0.4, -(i / n) * TAU, 0]);
  return h; // gire h.rotation.y
}

// Motor 4 tempos (1 cilindro, 1,3 m): admissão → compressão → explosão → escape (1 s cada; ciclo de 4 s = 2 voltas)
PD('motor_4_tempos', 'Motor 4 tempos por dentro', 'Motor a combustão de um cilindro em corte: válvula de admissão, vela, pistão, biela e virabrequim; mostra admissão, compressão, explosão e escape.',
  'bloco:casca:BLOCO|cilindro:estrutura:CILINDRO|pistao:miolo:PISTÃO|biela:miolo:BIELA|virabrequim:miolo:VIRABREQUIM|admissao:miolo:VÁLVULA DE ADMISSÃO|escape:miolo:VÁLVULA DE ESCAPE|vela:miolo:VELA|explosao:miolo:CÂMARA',
  (P, p, g) => {
    bx(g, '#607d8b', 0.6, 0.04, 0.42, 0, 0, 0, 0.006);
    oca(P.bloco, '#90a4ae', 0.5, 1.2, 0.36, 0, 0.04, 0, 0.02);
    tuboAberto(P.cilindro, '#cfd8dc', 0.125, 0.125, 0.5, [0, 0.86, 0], 24);
    bx(P.cilindro, '#b0bec5', 0.3, 0.1, 0.3, 0, 1.11, 0, 0.006);
    const R = 0.12; const L = 0.42; const C = 0.35;
    const pist = piv(P.pistao, 0, 0.89, 0);
    cyl(pist, '#eceff1', 0.115, 0.115, 0.16, 0, -0.06, 0, 20);
    for (const y of [0.06, 0.08]) cyl(pist, '#455a64', 0.118, 0.118, 0.01, 0, y, 0, 20);
    const biela = M(P.biela, rbox(0.035, L, 0.03, 0.006), '#78909c');
    M(P.virabrequim, new THREE.CylinderGeometry(0.03, 0.03, 0.38, 10), '#90a4ae', [0, C, 0], RZ);
    const vb = piv(P.virabrequim, 0, C, 0);
    M(vb, rbox(0.08, 0.2, 0.04, 0.008), '#546e7a', [0, 0.06, 0.045]);
    bx(vb, '#455a64', 0.22, 0.08, 0.04, 0, -0.13, 0.045, 0.01);
    M(vb, new THREE.CylinderGeometry(0.025, 0.025, 0.1, 10), '#cfd8dc', [0, R, 0], RZ);
    const valvula = (parte, x) => { const v = piv(parte, x, 1.12, 0); cyl(v, '#bdbdbd', 0.008, 0.008, 0.16, 0, 0, 0, 8); cyl(v, '#bdbdbd', 0.035, 0.035, 0.012, 0, -0.012, 0, 14); return v; };
    const va = valvula(P.admissao, -0.055);
    const ve = valvula(P.escape, 0.055);
    tubo(P.admissao, '#8d6e63', [[-0.45, 1.32, 0], [-0.2, 1.3, 0], [-0.07, 1.18, 0]], 0.03);
    tubo(P.escape, '#6d4c41', [[0.07, 1.18, 0], [0.2, 1.3, 0], [0.45, 1.32, 0]], 0.03);
    cyl(P.vela, '#eceff1', 0.018, 0.018, 0.13, 0, 1.12, 0.07, 10);
    cyl(P.vela, '#8d6e63', 0.022, 0.022, 0.04, 0, 1.25, 0.07, 10);
    const faisca = M(P.vela, new THREE.SphereGeometry(0.025, 10, 8), luz('#fff59d', 3), [0, 1.1, 0.07]);
    const cam = (cor, em) => M(P.explosao, new THREE.CylinderGeometry(0.11, 0.11, 1, 20), new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: em, transparent: true, opacity: 0.6, depthWrite: false }));
    const mistura = cam('#a5d6a7', 0.2); const fogo = cam('#ff7043', 1.6); const fumaca = cam('#9e9e9e', 0);
    return (tc) => {
      const th = tc * Math.PI;
      const px = R * Math.sin(th); const py = C + R * Math.cos(th);
      const ypin = py + Math.sqrt(L * L - px * px);
      pist.position.y = ypin;
      vb.rotation.z = -th;
      biela.position.set(px / 2, (py + ypin) / 2, 0);
      biela.rotation.z = Math.atan2(px, ypin - py);
      const c = tc % 4;
      va.position.y = 1.12 - 0.04 * fase(c, 0, 0.15, 0.85, 1);
      ve.position.y = 1.12 - 0.04 * fase(c, 3, 3.15, 3.85, 4);
      faisca.visible = c > 1.92 && c < 2.15;
      const topo = ypin + 0.1; const h = Math.max(0.01, 1.11 - topo);
      for (const m of [mistura, fogo, fumaca]) { m.position.y = topo + h / 2; m.scale.y = h; }
      mistura.visible = c < 2; fogo.visible = c >= 2 && c < 2.7; fumaca.visible = c >= 2.7;
    };
  },
  {
    periodo: 4, roteiro: 'bloco>cilindro>pistao>biela>virabrequim>admissao>vela>explosao>escape',
    fluxos: {
      mistura: ['gas', [[-0.45, 1.32, 0], [-0.2, 1.3, 0], [-0.07, 1.16, 0], [-0.03, 0.95, 0]], { tam: 0.022, taxa: 40, fases: [[0, 1]] }],
      escape: ['fumaca', [[0.03, 1.0, 0], [0.07, 1.16, 0], [0.2, 1.3, 0], [0.5, 1.33, 0]], { tam: 0.03, taxa: 40, fases: [[3, 4]] }],
    },
  });

// Carro por dentro (1,9 m, anda para +X): motor, câmbio, rodas, freios, tanque, escapamento, bateria e bancos.
PD('carro_por_dentro', 'Carro por dentro', 'Carro em corte: lataria, motor com pistões, câmbio, rodas girando, freios a disco, tanque de combustível, escapamento, bateria e bancos.',
  'lataria:casca:LATARIA|bancos:estrutura:BANCOS|rodas:estrutura:RODAS|motor:miolo:MOTOR|cambio:miolo:CÂMBIO|tanque:miolo:TANQUE|escapamento:miolo:ESCAPAMENTO|bateria:miolo:BATERIA|freios:miolo:FREIOS',
  (P) => {
    M(P.lataria, rbox(1.9, 0.3, 0.82, 0.06), '#e53935', [0, 0.31, 0]);
    M(P.lataria, rbox(0.95, 0.28, 0.76, 0.06), '#e53935', [-0.12, 0.6, 0]);
    bx(P.lataria, '#81d4fa', 0.8, 0.18, 0.77, -0.12, 0.5, 0, 0.02);
    for (const z of [-0.28, 0.28]) M(P.lataria, new THREE.SphereGeometry(0.045, 10, 8), luz('#fff59d', 0.6), [0.95, 0.35, z]);
    const rodas = [];
    for (const x of [-0.62, 0.62]) for (const z of [-0.4, 0.4]) {
      const r = piv(P.rodas, x, 0.15, z);
      M(r, new THREE.CylinderGeometry(0.15, 0.15, 0.1, 18), '#212121', [0, 0, 0], RZ);
      M(r, new THREE.CylinderGeometry(0.085, 0.085, 0.105, 12), '#bdbdbd', [0, 0, 0], RZ);
      bx(r, '#757575', 0.03, 0.15, 0.108, 0, -0.075, 0, 0.004);
      rodas.push(r);
      M(P.freios, new THREE.CylinderGeometry(0.07, 0.07, 0.015, 14), '#b71c1c', [x, 0.15, z - Math.sign(z) * 0.07], RZ);
      bx(P.freios, '#ffb300', 0.05, 0.06, 0.03, x + 0.05, 0.17, z - Math.sign(z) * 0.07, 0.006);
    }
    for (const z of [-0.18, 0.18]) { bx(P.bancos, '#5d4037', 0.22, 0.08, 0.26, 0.05, 0.3, z, 0.02); bx(P.bancos, '#5d4037', 0.06, 0.3, 0.26, -0.06, 0.3, z, 0.02); }
    bx(P.bancos, '#5d4037', 0.22, 0.08, 0.66, -0.42, 0.3, 0, 0.02);
    bx(P.bancos, '#5d4037', 0.06, 0.3, 0.66, -0.53, 0.3, 0, 0.02);
    bx(P.motor, '#455a64', 0.3, 0.22, 0.36, 0.62, 0.18, 0, 0.02);
    const pistoes = [];
    for (let i = 0; i < 4; i++) pistoes.push(cyl(P.motor, '#cfd8dc', 0.03, 0.03, 0.06, 0.62, 0.4, -0.12 + i * 0.08, 10));
    bx(P.cambio, '#78909c', 0.16, 0.16, 0.2, 0.38, 0.12, 0, 0.02);
    M(P.cambio, new THREE.CylinderGeometry(0.02, 0.02, 0.76, 8), '#90a4ae', [0.62, 0.15, 0], RZ);
    bx(P.tanque, '#fbc02d', 0.3, 0.14, 0.5, -0.6, 0.12, 0, 0.03);
    bx(P.bateria, '#263238', 0.14, 0.12, 0.1, 0.82, 0.3, 0.27, 0.01);
    for (const [dx, c] of [[-0.03, '#e53935'], [0.03, '#212121']]) cyl(P.bateria, c, 0.012, 0.012, 0.03, 0.82 + dx, 0.42, 0.27, 8);
    tubo(P.escapamento, '#757575', [[0.55, 0.18, -0.22], [0.3, 0.1, -0.25], [-0.85, 0.1, -0.25], [-0.98, 0.12, -0.25]], 0.025);
    bx(P.escapamento, '#616161', 0.26, 0.08, 0.1, -0.7, 0.06, -0.25, 0.02);
    return (tc) => {
      for (const r of rodas) r.rotation.z = -tc * 8;
      pistoes.forEach((m, i) => { m.position.y = 0.43 + 0.025 * Math.sin(tc * 18 + (i % 2 ? Math.PI : 0)); });
    };
  },
  {
    periodo: 2, roteiro: 'lataria>motor>cambio>rodas>freios>tanque>escapamento>bateria>bancos',
    fluxos: {
      combustivel: ['gas', [[-0.6, 0.2, 0.15], [-0.2, 0.08, 0.2], [0.4, 0.08, 0.2], [0.6, 0.3, 0.1]], { tam: 0.02, taxa: 30 }],
      fumaca: ['fumaca', [[0.55, 0.18, -0.22], [0.3, 0.1, -0.25], [-0.85, 0.1, -0.25], [-1.15, 0.14, -0.25]], { tam: 0.03, taxa: 30 }],
      energia: ['eletricidade', [[0.82, 0.44, 0.27], [0.7, 0.46, 0.1], [0.62, 0.44, 0]], { tam: 0.018, taxa: 25 }],
    },
  });

// Bicicleta por dentro (1,4 m): pneu e câmara de ar, quadro, coroa com pedal, corrente andando, catraca, rolamentos
// no cubo e o freio. Ciclo contínuo (pedalando).
PD('bicicleta_por_dentro', 'Bicicleta por dentro', 'Bicicleta por dentro: pneus com câmara de ar, quadro, coroa e pedais, corrente, catraca, rolamentos (bolinhas) no cubo da roda e o cabo do freio.',
  'pneus:casca:PNEUS|quadro:estrutura:QUADRO|camara:miolo:CÂMARA DE AR|coroa:miolo:COROA E PEDAL|corrente:miolo:CORRENTE|catraca:miolo:CATRACA|rolamentos:miolo:ROLAMENTOS|freio:miolo:FREIO',
  (P) => {
    const RY = 0.345;
    const raios = [];
    for (const x of [-0.5, 0.5]) {
      M(P.pneus, new THREE.TorusGeometry(0.31, 0.035, 8, 36), '#212121', [x, RY, 0]);
      M(P.camara, new THREE.TorusGeometry(0.31, 0.024, 8, 36), '#e53935', [x, RY, 0]);
      M(P.quadro, new THREE.TorusGeometry(0.28, 0.01, 6, 36), '#bdbdbd', [x, RY, 0]);
      const r = piv(P.quadro, x, RY, 0);
      for (let i = 0; i < 12; i++) M(r, rbox(0.004, 0.27, 0.004, 0.001), '#e0e0e0', [Math.cos((i / 12) * TAU) * 0.14, Math.sin((i / 12) * TAU) * 0.14, 0], [0, 0, (i / 12) * TAU - Math.PI / 2]);
      raios.push(r);
      M(P.quadro, new THREE.CylinderGeometry(0.035, 0.035, 0.08, 12), '#90a4ae', [x, RY, 0], RZ);
    }
    const [Rr, BB, S, H1, H2, F] = [[-0.5, RY, 0], [-0.05, 0.3, 0], [-0.17, 0.78, 0], [0.33, 0.8, 0], [0.37, 0.68, 0], [0.5, RY, 0]];
    for (const [a, b] of [[BB, S], [S, H1], [BB, H2], [Rr, S], [Rr, BB], [H2, F], [H1, H2]]) viga(P.quadro, '#1e88e5', a, b, 0.035);
    viga(P.quadro, '#424242', S, [-0.2, 0.88, 0], 0.025);
    bx(P.quadro, '#212121', 0.2, 0.04, 0.09, -0.21, 0.88, 0, 0.02);
    viga(P.quadro, '#424242', H1, [0.31, 0.93, 0], 0.025);
    M(P.quadro, new THREE.CylinderGeometry(0.015, 0.015, 0.5, 8), '#424242', [0.31, 0.93, 0], RZ);
    const coroa = piv(P.coroa, -0.05, 0.3, 0.06);
    M(coroa, new THREE.CylinderGeometry(0.1, 0.1, 0.012, 24), '#9e9e9e', [0, 0, 0], RZ);
    for (let i = 0; i < 20; i++) M(coroa, rbox(0.014, 0.014, 0.012, 0.002), '#757575', [Math.cos((i / 20) * TAU) * 0.104, Math.sin((i / 20) * TAU) * 0.104, 0]);
    for (const [s, z] of [[1, 0.02], [-1, -0.14]]) { bx(coroa, '#616161', 0.025, 0.17, 0.015, 0, s > 0 ? 0 : -0.17, z, 0.005); bx(coroa, '#212121', 0.09, 0.025, 0.06, 0, s > 0 ? 0.16 : -0.18, z + s * 0.03, 0.006); }
    const cat = piv(P.catraca, -0.5, RY, 0.06);
    M(cat, new THREE.CylinderGeometry(0.045, 0.045, 0.012, 16), '#9e9e9e', [0, 0, 0], RZ);
    for (let i = 0; i < 9; i++) M(cat, rbox(0.01, 0.01, 0.012, 0.002), '#757575', [Math.cos((i / 9) * TAU) * 0.048, Math.sin((i / 9) * TAU) * 0.048, 0]);
    // corrente: elos andando numa volta fechada (catraca → coroa por cima, de volta por baixo)
    const volta = [];
    const arco = (cx, cy, r, a0, a1) => { for (let i = 0; i <= 8; i++) { const a = a0 + ((a1 - a0) * i) / 8; volta.push(new THREE.Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a))); } };
    arco(-0.05, 0.3, 0.105, Math.PI / 2, -Math.PI / 2);
    arco(-0.5, RY, 0.05, -Math.PI / 2, -Math.PI * 1.5);
    volta.push(volta[0].clone());
    const acum = [0];
    for (let i = 1; i < volta.length; i++) acum.push(acum[i - 1] + volta[i].distanceTo(volta[i - 1]));
    const total = acum[acum.length - 1];
    const em = (s) => { s = ((s % total) + total) % total; let i = 1; while (acum[i] < s) i++; const k = (s - acum[i - 1]) / (acum[i] - acum[i - 1] || 1); return volta[i - 1].clone().lerp(volta[i], k); };
    const elos = Array.from({ length: 40 }, () => M(P.corrente, rbox(0.018, 0.012, 0.012, 0.002), '#424242'));
    const rol = piv(P.rolamentos, 0.5, RY, 0.045);
    for (let i = 0; i < 8; i++) M(rol, new THREE.SphereGeometry(0.011, 8, 6), '#eceff1', [Math.cos((i / 8) * TAU) * 0.024, Math.sin((i / 8) * TAU) * 0.024, 0]);
    for (const z of [-0.03, 0.03]) bx(P.freio, '#212121', 0.05, 0.02, 0.015, -0.5, RY + 0.28, z, 0.004);
    tubo(P.freio, '#757575', [[0.2, 0.93, 0.08], [0.3, 0.86, 0.04], [0.05, 0.82, 0.03], [-0.35, 0.72, 0.03], [-0.5, 0.66, 0.0]], 0.006);
    return (tc) => {
      const w = 2;
      coroa.rotation.z = -tc * w;
      cat.rotation.z = -tc * w * (0.1 / 0.045);
      for (const r of raios) r.rotation.z = -tc * w * (0.1 / 0.045);
      rol.rotation.z = tc * 1.5;
      // na volta, s cresce de cima da coroa para baixo: a corrente anda para trás por baixo e para a frente por cima
      elos.forEach((m, i) => { const p = em((i / elos.length) * total - tc * w * 0.1); m.position.set(p.x, p.y, 0.06); });
    };
  },
  { periodo: 4, roteiro: 'quadro>pneus>camara>coroa>corrente>catraca>rolamentos>freio' });

// Celular por dentro (modelo de 1 m em pé num suporte): tela, carcaça, bateria, placa, processador, câmera,
// antena, alto-falante e motor de vibrar.
const CEL = inclinada(-0.12, 0.04);
PD('celular_por_dentro', 'Celular por dentro', 'Celular gigante por dentro: tela, carcaça, bateria, placa, processador, câmera, antena, alto-falante e o motorzinho de vibrar.',
  'tela:casca:TELA|carcaca:estrutura:CARCAÇA|bateria:miolo:BATERIA|placa:miolo:PLACA|processador:miolo:PROCESSADOR|camera:miolo:CÂMERA|antena:miolo:ANTENA|alto_falante:miolo:ALTO-FALANTE|vibra:miolo:MOTOR DE VIBRAR',
  (P, p, g) => {
    bx(g, '#90a4ae', 0.55, 0.04, 0.3, 0, 0, -0.02, 0.01);
    viga(g, '#90a4ae', [0, 0.04, -0.17], [0, 0.6, -0.1], 0.04, 0.2);
    const [t, c, b, pl, pr, ca, an, af, vi] = ['tela', 'carcaca', 'bateria', 'placa', 'processador', 'camera', 'antena', 'alto_falante', 'vibra'].map((n) => CEL.piv(P[n]));
    oca(c, '#455a64', 0.48, 0.96, 0.07, 0, 0, 0, 0.012, 'f');
    bx(t, '#0d47a1', 0.46, 0.94, 0.012, 0, 0.01, 0.03, 0.02);
    const s = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) s.push(M(t, rbox(0.07, 0.07, 0.004, 0.015), luz(['#ff7043', '#66bb6a', '#29b6f6', '#ffca28'][(i + j) % 4], 0.6), [-0.16 + i * 0.105, 0.82 - j * 0.12, 0.038]));
    bx(b, '#37474f', 0.36, 0.42, 0.024, 0, 0.06, -0.005, 0.01);
    bx(b, '#ffeb3b', 0.36, 0.05, 0.025, 0, 0.3, -0.005, 0.004);
    bx(pl, '#2e7d32', 0.42, 0.34, 0.008, 0, 0.54, -0.01, 0.006);
    for (const [x, y] of [[-0.14, 0.6], [0.13, 0.78], [0.14, 0.58], [-0.12, 0.8]]) bx(pl, '#212121', 0.05, 0.035, 0.008, x, y, -0.002, 0.002);
    bx(pr, '#212121', 0.09, 0.09, 0.012, 0, 0.64, 0.0, 0.004);
    const chip = M(pr, rbox(0.05, 0.05, 0.004, 0.002), luz('#40c4ff', 0.6), [0, 0.685, 0.008]);
    M(ca, new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16), '#212121', [-0.15, 0.88, -0.03], RZ);
    M(ca, new THREE.CylinderGeometry(0.02, 0.02, 0.032, 16), luz('#1e88e5', 0.4), [-0.15, 0.88, -0.03], RZ);
    for (const y of [0.935, 0.02]) bx(an, '#ffb300', 0.42, 0.012, 0.006, 0, y, -0.02, 0.002);
    bx(af, '#616161', 0.12, 0.04, 0.02, 0.1, 0.02, 0.0, 0.006);
    const membrana = M(af, new THREE.CylinderGeometry(0.014, 0.014, 0.006, 12), '#bdbdbd', [0.1, 0.04, 0.012], RZ);
    cyl(vi, '#78909c', 0.018, 0.018, 0.05, 0.17, 0.4, 0.0, 10);
    const peso = piv(vi, 0.17, 0.455, 0);
    bx(peso, '#ffb300', 0.03, 0.015, 0.012, 0.01, 0, 0, 0.003);
    return (tc) => {
      chip.material.emissiveIntensity = 0.5 + 0.6 * (0.5 + 0.5 * Math.sin(tc * 6));
      peso.rotation.y = tc * 20;
      membrana.position.z = 0.012 + 0.004 * Math.sin(tc * 40);
      s.forEach((m, i) => { m.material.emissiveIntensity = 0.4 + 0.4 * (Math.floor(tc * 2 + i * 0.37) % 2); });
    };
  },
  {
    periodo: 4, roteiro: 'tela>carcaca>bateria>placa>processador>camera>antena>alto_falante>vibra',
    fluxos: {
      energia: ['eletricidade', [CEL.inc(0, 0.2, 0.02), CEL.inc(0.05, 0.45, 0.02), CEL.inc(0, 0.62, 0.02)], { tam: 0.015, taxa: 25 }],
      sinal: ['sinal', [CEL.inc(0, 0.94, -0.02), CEL.inc(0, 1.15, 0.05)], { tam: 0.03, taxa: 8 }],
    },
  });

// Computador (gabinete de 0,95 m, frente = +X, lateral de vidro = +Z): placa-mãe, processador com cooler, memória,
// placa de vídeo, HD, fonte, ventoinhas e cabos.
PD('computador_por_dentro', 'Computador por dentro (gabinete)', 'Gabinete de computador aberto: placa-mãe, processador com cooler, memória RAM, placa de vídeo, HD girando, fonte, ventoinhas e cabos; o ar frio entra pela frente e sai quente por trás.',
  'gabinete:casca:GABINETE|placa:estrutura:PLACA-MÃE|processador:miolo:PROCESSADOR|memoria:miolo:MEMÓRIA RAM|video:miolo:PLACA DE VÍDEO|disco:miolo:HD|fonte:miolo:FONTE|ventoinhas:miolo:VENTOINHAS|cabos:miolo:CABOS',
  (P, p, g) => {
    for (const x of [-0.2, 0.2]) for (const z of [-0.16, 0.16]) cyl(g, '#212121', 0.025, 0.025, 0.03, x, 0, z, 8);
    oca(P.gabinete, '#263238', 0.5, 0.95, 0.42, 0, 0.03, 0, 0.015);
    bx(P.placa, '#1b5e20', 0.42, 0.62, 0.01, 0, 0.3, -0.19, 0.004);
    for (let i = 0; i < 3; i++) bx(P.placa, '#212121', 0.3, 0.015, 0.012, -0.02, 0.42 - i * 0.08, -0.183, 0.002);
    bx(P.processador, '#9e9e9e', 0.07, 0.07, 0.01, -0.02, 0.69, -0.18, 0.003);
    const cpu = M(P.processador, rbox(0.04, 0.04, 0.004, 0.002), luz('#ff7043', 0.3), [-0.02, 0.725, -0.174]);
    for (let i = 0; i < 8; i++) bx(P.processador, '#b0bec5', 0.14, 0.13, 0.006, -0.02, 0.66, -0.16 + i * 0.012, 0.002);
    const fcpu = ventoinha(P.processador, [-0.02, 0.725, -0.06], 'z', 0.07);
    for (let i = 0; i < 2; i++) { bx(P.memoria, '#1565c0', 0.012, 0.2, 0.05, 0.12 + i * 0.03, 0.6, -0.16, 0.002); bx(P.memoria, '#ffb300', 0.013, 0.01, 0.05, 0.12 + i * 0.03, 0.6, -0.16, 0.001); }
    bx(P.video, '#37474f', 0.32, 0.05, 0.15, -0.02, 0.4, -0.1, 0.006);
    const fv = [ventoinha(P.video, [-0.1, 0.395, -0.1], 'y', 0.055), ventoinha(P.video, [0.06, 0.395, -0.1], 'y', 0.055)];
    bx(P.disco, '#455a64', 0.16, 0.025, 0.22, 0.14, 0.05, 0.08, 0.006);
    const prato = piv(P.disco, 0.14, 0.08, 0.06);
    M(prato, new THREE.CylinderGeometry(0.065, 0.065, 0.006, 24), '#eceff1');
    bx(prato, '#9e9e9e', 0.012, 0.008, 0.06, 0, 0, 0.03, 0.002);
    const braco = piv(P.disco, 0.2, 0.085, 0.15);
    bx(braco, '#ffb300', 0.012, 0.006, 0.08, 0, 0, -0.04, 0.002);
    bx(P.fonte, '#424242', 0.22, 0.14, 0.3, -0.12, 0.05, 0.0, 0.01);
    const ffonte = ventoinha(P.fonte, [-0.12, 0.195, 0.0], 'y', 0.07);
    const ftras = ventoinha(P.ventoinhas, [-0.23, 0.72, 0.0], 'x', 0.08);
    const ffrente = ventoinha(P.ventoinhas, [0.23, 0.5, 0.0], 'x', 0.08);
    for (const [cor, dz] of [['#e53935', 0], ['#fdd835', 0.02], ['#212121', 0.04]]) tubo(P.cabos, cor, [[-0.05, 0.19, 0.05 + dz], [0.05, 0.3, 0.0 + dz], [0.15, 0.4, -0.15], [0.18, 0.5, -0.18]], 0.008);
    return (tc) => {
      for (const h of [fcpu, ...fv, ffonte]) h.rotation.y = tc * 14;
      ftras.rotation.y = tc * 10; ffrente.rotation.y = -tc * 10;
      prato.rotation.y = tc * 30;
      braco.rotation.y = 0.3 * Math.sin(tc * 3);
      cpu.material.emissiveIntensity = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(tc * 4));
    };
  },
  {
    periodo: 4, roteiro: 'gabinete>placa>processador>memoria>video>disco>fonte>ventoinhas>cabos',
    fluxos: {
      ar: ['ar', [[0.4, 0.5, 0], [0.1, 0.55, 0], [-0.1, 0.7, 0], [-0.38, 0.72, 0]], { tam: 0.025, taxa: 25, disp: 0.06 }],
      energia: ['eletricidade', [[-0.05, 0.19, 0.05], [0.05, 0.3, 0.0], [0.15, 0.4, -0.15], [0.18, 0.5, -0.18]], { tam: 0.015, taxa: 25 }],
      dados: ['dados', [[0.14, 0.09, 0.08], [0.14, 0.3, -0.12], [0.13, 0.6, -0.14], [-0.02, 0.69, -0.15]], { tam: 0.015, taxa: 25 }],
    },
  });

// Micro-ondas por dentro (0,9 m): o magnetron faz as ondas, a guia leva até a câmara, o prato gira e as moléculas de
// água da comida chacoalham e esquentam.
PD('micro_ondas_por_dentro', 'Micro-ondas por dentro', 'Micro-ondas aberto: carcaça, porta com grade, câmara, magnetron, guia de ondas, prato giratório, transformador e ventilador; as moléculas de água da comida chacoalham.',
  'carcaca:casca:CARCAÇA|porta:casca:PORTA|cavidade:estrutura:CÂMARA|magnetron:miolo:MAGNETRON|guia:miolo:GUIA DE ONDAS|prato:miolo:PRATO GIRATÓRIO|transformador:miolo:TRANSFORMADOR|ventilador:miolo:VENTILADOR',
  (P, p, g) => {
    for (const x of [-0.38, 0.38]) for (const z of [-0.24, 0.24]) cyl(g, '#212121', 0.025, 0.025, 0.03, x, 0, z, 8);
    oca(P.carcaca, '#eceff1', 0.9, 0.52, 0.6, 0, 0.03, 0, 0.015, 'f');
    bx(P.porta, '#263238', 0.62, 0.48, 0.02, -0.13, 0.05, 0.3, 0.01);
    M(P.porta, rbox(0.48, 0.34, 0.022, 0.006), vidro('#90a4ae', 0.5), [-0.13, 0.29, 0.3]);
    bx(P.porta, '#37474f', 0.24, 0.48, 0.02, 0.32, 0.05, 0.3, 0.01);
    M(P.porta, rbox(0.16, 0.05, 0.022, 0.004), luz('#76ff03', 0.8), [0.32, 0.45, 0.3]);
    for (let i = 0; i < 6; i++) bx(P.porta, '#90a4ae', 0.05, 0.035, 0.024, 0.29 + (i % 2) * 0.07, 0.3 - Math.floor(i / 2) * 0.06, 0.3, 0.006);
    oca(P.cavidade, '#fafafa', 0.58, 0.42, 0.5, -0.13, 0.06, -0.02, 0.01, 'f');
    const prato = piv(P.prato, -0.13, 0.08, -0.02);
    M(prato, new THREE.CylinderGeometry(0.2, 0.2, 0.01, 24), vidro('#e0f7fa', 0.6), [0, 0, 0]);
    tuboAberto(prato, '#ffb74d', 0.07, 0.06, 0.13, [0.08, 0.07, 0], 16);
    M(prato, new THREE.CylinderGeometry(0.065, 0.06, 0.1, 16), vidro('#8d6e63', 0.7), [0.08, 0.06, 0]);
    const mol = [];
    for (let i = 0; i < 6; i++) mol.push(M(prato, new THREE.SphereGeometry(0.012, 8, 6), '#29b6f6', [0.08 + Math.cos(i) * 0.03, 0.1, Math.sin(i * 2) * 0.03]));
    cyl(P.magnetron, '#b0bec5', 0.06, 0.06, 0.1, 0.32, 0.26, -0.1, 16);
    for (let i = 0; i < 5; i++) bx(P.magnetron, '#90a4ae', 0.15, 0.006, 0.15, 0.32, 0.27 + i * 0.02, -0.1, 0.002);
    const antena = M(P.magnetron, new THREE.SphereGeometry(0.025, 10, 8), luz('#ff7043', 0.6), [0.32, 0.39, -0.1]);
    bx(P.guia, '#90a4ae', 0.24, 0.05, 0.12, 0.17, 0.4, -0.1, 0.006);
    bx(P.transformador, '#5d4037', 0.12, 0.12, 0.12, 0.32, 0.04, 0.08, 0.01);
    cyl(P.transformador, '#e65100', 0.05, 0.05, 0.06, 0.32, 0.07, 0.08, 14);
    const fan = ventoinha(P.ventilador, [0.32, 0.16, -0.2], 'z', 0.07);
    return (tc) => {
      prato.rotation.y = tc * 0.8;
      fan.rotation.y = tc * 12;
      antena.material.emissiveIntensity = 0.6 + 0.8 * (0.5 + 0.5 * Math.sin(tc * 10));
      mol.forEach((m, i) => { m.position.y = 0.1 + 0.012 * Math.sin(tc * 30 + i * 2); m.position.x = 0.08 + Math.cos(i) * 0.03 + 0.008 * Math.cos(tc * 27 + i); });
    };
  },
  {
    periodo: 4, roteiro: 'carcaca>porta>magnetron>guia>cavidade>prato>transformador>ventilador',
    fluxos: {
      ondas: ['sinal', [[0.32, 0.4, -0.1], [0.15, 0.43, -0.1], [0.0, 0.42, -0.05], [-0.1, 0.2, 0]], { tam: 0.03, taxa: 15, disp: 0.04 }],
      calor: ['calor', [[-0.1, 0.2, 0], [-0.1, 0.42, 0]], { tam: 0.025, taxa: 12, disp: 0.05 }],
    },
  });

// Controle remoto (modelo de 1 m apoiado num suporte): o botão encosta a borracha de carbono nos contatos, o chip
// manda o código e o LED infravermelho pisca. Ciclo de 3 s: aperta (0,5–1,2 s).
const CTL = inclinada(-0.35, 0.05);
PD('controle_remoto', 'Controle remoto por dentro', 'Controle remoto gigante por dentro: carcaça, botões de borracha, contatos de carbono, placa, chip, pilhas e o LED infravermelho que pisca o código quando você aperta.',
  'carcaca:casca:CARCAÇA|botoes:estrutura:BOTÕES|contatos:miolo:CONTATOS|placa:miolo:PLACA|chip:miolo:CHIP|pilhas:miolo:PILHAS|led:miolo:LED INFRAVERMELHO',
  (P, p, g) => {
    bx(g, '#90a4ae', 0.4, 0.04, 0.7, 0, 0, -0.15, 0.01);
    viga(g, '#90a4ae', [0, 0.04, -0.5], [0, 0.58, -0.27], 0.04, 0.16);
    const [c, bt, ct, pl, ch, pi, ld] = ['carcaca', 'botoes', 'contatos', 'placa', 'chip', 'pilhas', 'led'].map((n) => CTL.piv(P[n]));
    oca(c, '#263238', 0.26, 1.0, 0.09, 0, 0, 0, 0.012);
    bx(pl, '#2e7d32', 0.22, 0.9, 0.008, 0, 0.05, 0.005, 0.004);
    let alvo = null;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) {
      const x = -0.07 + i * 0.07; const y = 0.2 + j * 0.1;
      const b = piv(bt, x, y, 0.048);
      M(b, new THREE.CylinderGeometry(0.022, 0.022, 0.02, 14), j === 4 && i === 1 ? '#e53935' : '#78909c', [0, 0, 0], RZ);
      if (j === 3 && i === 1) alvo = b;
      M(ct, new THREE.CylinderGeometry(0.014, 0.014, 0.004, 12), '#212121', [x, y, 0.012], RZ);
    }
    bx(ch, '#212121', 0.06, 0.06, 0.01, 0, 0.72, 0.01, 0.003);
    for (let i = 0; i < 3; i++) bx(ch, '#ffb300', 0.003, 0.25, 0.002, -0.05 + i * 0.05, 0.47, 0.012, 0.001);
    for (const x of [-0.05, 0.05]) { M(pi, new THREE.CylinderGeometry(0.03, 0.03, 0.26, 14), '#ffb300', [x, 0.2, -0.028]); M(pi, new THREE.CylinderGeometry(0.031, 0.031, 0.05, 14), '#212121', [x, 0.09, -0.028]); }
    const led = M(ld, new THREE.SphereGeometry(0.025, 12, 10), luz('#ff5252', 0.1), [0, 1.01, 0.0]);
    cyl(ld, '#bdbdbd', 0.012, 0.012, 0.03, 0, 0.97, 0, 8);
    return (tc) => {
      const c3 = tc % 3;
      const k = fase(c3, 0.5, 0.6, 1.1, 1.2);
      alvo.position.z = 0.048 - 0.016 * k;
      led.material.emissiveIntensity = k > 0.5 && Math.floor(tc * 14) % 2 ? 2.5 : 0.1;
    };
  },
  {
    periodo: 3, roteiro: 'carcaca>botoes>contatos>placa>chip>pilhas>led',
    fluxos: {
      energia: ['eletricidade', [CTL.inc(0, 0.33, -0.01), CTL.inc(0.04, 0.5, 0.012), CTL.inc(0, 0.72, 0.015)], { tam: 0.015, taxa: 20 }],
      sinal: ['sinal', [CTL.inc(0, 1.03, 0), CTL.inc(0, 1.2, 0.12)], { tam: 0.03, taxa: 12, fases: [[0.55, 1.2]] }],
    },
  });

// Turbina de avião (turbofan, 1,8 m, o ar entra por -X): ventilador, compressor, câmara de combustão, turbina e
// bocal; quase todo o ar passa por fora do núcleo (o "bypass") e empurra o avião.
PD('turbina_aviao', 'Turbina de avião por dentro', 'Motor a jato (turbofan) em corte: carenagem, ventilador gigante, compressor, câmara de combustão com fogo, turbina, eixo e bocal; o ar entra frio e sai quente e rápido.',
  'carenagem:casca:CARENAGEM|nucleo:estrutura:NÚCLEO|fan:miolo:VENTILADOR|compressor:miolo:COMPRESSOR|combustao:miolo:CÂMARA DE COMBUSTÃO|turbina:miolo:TURBINA|eixo:miolo:EIXO|bocal:estrutura:BOCAL',
  (P, p, g) => {
    const Y = 0.62;
    bx(g, '#78909c', 0.3, 0.04, 0.4, 0, 0, 0, 0.006);
    bx(g, '#90a4ae', 0.12, Y - 0.4, 0.08, 0, 0.04, 0, 0.006);
    M(P.carenagem, new THREE.CylinderGeometry(0.4, 0.36, 1.0, 32, 1, true), matDouble('#eceff1'), [-0.35, Y, 0], RX);
    M(P.carenagem, new THREE.TorusGeometry(0.4, 0.03, 8, 32), '#cfd8dc', [-0.85, Y, 0], [0, Math.PI / 2, 0]);
    M(P.nucleo, new THREE.CylinderGeometry(0.21, 0.24, 1.1, 24, 1, true), matDouble('#b0bec5'), [0.15, Y, 0], RX);
    M(P.bocal, new THREE.CylinderGeometry(0.24, 0.17, 0.25, 24, 1, true), matDouble('#9e9e9e'), [0.82, Y, 0], RX);
    M(P.bocal, new THREE.ConeGeometry(0.09, 0.3, 16), '#757575', [0.9, Y, 0], [0, 0, -Math.PI / 2]);
    const rotores = [];
    const estagio = (parte, x, r, n, cor, w) => {
      const h = piv(parte, x, Y, 0);
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU; M(h, rbox(0.015, r, w, 0.003), cor, [0, Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55], [a, 0, 0.5]); }
      rotores.push(h);
      return h;
    };
    const fan = estagio(P.fan, -0.72, 0.36, 16, '#78909c', 0.08);
    M(fan, new THREE.ConeGeometry(0.1, 0.2, 18), '#eceff1', [-0.1, 0, 0], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 4; i++) estagio(P.compressor, -0.45 + i * 0.09, 0.18, 14, '#90a4ae', 0.04);
    M(P.combustao, new THREE.CylinderGeometry(0.17, 0.17, 0.24, 20, 1, true), matDouble('#ff8a65'), [0.12, Y, 0], RX);
    const chama = M(P.combustao, new THREE.CylinderGeometry(0.13, 0.1, 0.22, 18), luz('#ff7043', 1.8), [0.12, Y, 0], RX);
    for (let i = 0; i < 2; i++) estagio(P.turbina, 0.36 + i * 0.1, 0.19, 14, '#ffb300', 0.05);
    const eixo = M(P.eixo, new THREE.CylinderGeometry(0.03, 0.03, 1.3, 10), '#546e7a', [-0.1, Y, 0], RX);
    return (tc) => {
      rotores.forEach((h, i) => { h.rotation.x = tc * (i === 0 ? 5 : 9); });
      eixo.rotation.y = tc * 9;
      chama.scale.set(1, 1 + 0.08 * Math.sin(tc * 31), 1 + 0.08 * Math.sin(tc * 23));
    };
  },
  {
    periodo: 2, roteiro: 'carenagem>fan>compressor>combustao>turbina>eixo>bocal>nucleo',
    fluxos: {
      bypass: ['ar', [[-1.15, 0.92, 0], [-0.7, 0.92, 0], [0.1, 0.9, 0], [0.7, 0.86, 0], [1.1, 0.84, 0]], { tam: 0.03, taxa: 40, disp: 0.05 }],
      nucleo: ['ar', [[-1.15, 0.62, 0.1], [-0.7, 0.62, 0.12], [-0.3, 0.62, 0.1], [0.0, 0.62, 0.1]], { tam: 0.025, taxa: 30 }],
      fogo: ['fogo', [[0.02, 0.62, 0.08], [0.25, 0.62, 0.08]], { tam: 0.03, taxa: 30 }],
      jato: ['fumaca', [[0.35, 0.62, 0.08], [0.9, 0.62, 0.05], [1.3, 0.62, 0]], { tam: 0.035, taxa: 35 }],
    },
  });

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
