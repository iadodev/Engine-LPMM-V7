// V5 — objetos "por dentro": CORPO HUMANO (modelos ampliados em suportes; formato e helpers: v5_por_dentro.js).
import * as THREE from 'three';
import { bx, cyl, ball, rbox, matDouble, rng, versaoDoCenario } from './kit.js';
import { PD, M, viga, tubo, piv, helice, fase, vidro, luz, TAU } from './v5_por_dentro.js';
import { marcarIds, desempatarArquivo } from './desempate72.js';

const _desempate72 = marcarIds(); // V7.2: faces coplanares destes ids saem alguns mm (só na V7; desempate72.js)

const RX = [0, 0, Math.PI / 2];
// suporte de modelo de anatomia (base + haste até a altura y)
function suporte(g, y, x = 0, z = 0) {
  cyl(g, '#78909c', 0.2, 0.22, 0.04, x, 0, z, 20);
  cyl(g, '#90a4ae', 0.02, 0.02, y - 0.04, x, 0.04, z, 8);
}
// malha "orgânica": esfera achatada
const bola = (pai, cor, pos, esc, rot = [0, 0, 0], seg = 18) => M(pai, new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), cor, pos, rot, esc);
const pulso = (c, a, b) => fase(c, a, a + (b - a) * 0.3, a + (b - a) * 0.5, b);

// Coração (modelo de 0,9 m): sangue azul entra do corpo no lado direito e vai para o pulmão; sangue vermelho volta do
// pulmão no lado esquerdo e sai pela aorta. Batida de 1 s: átrios apertam, depois os ventrículos.
PD('coracao_por_dentro', 'Coração por dentro', 'Coração em corte: músculo, átrios, ventrículos, septo, válvulas, veia cava, artéria pulmonar, veias pulmonares e aorta; ele bate e o sangue passa pelas quatro câmaras.',
  'musculo:casca:MÚSCULO|vasos:estrutura:VASOS|septo:estrutura:SEPTO|atrio_d:miolo:ÁTRIO DIREITO|ventriculo_d:miolo:VENTRÍCULO DIREITO|atrio_e:miolo:ÁTRIO ESQUERDO|ventriculo_e:miolo:VENTRÍCULO ESQUERDO|valvulas:miolo:VÁLVULAS',
  (P, p, g) => {
    suporte(g, 0.42);
    const musc = bola(P.musculo, matDouble('#c62828'), [0, 0.74, 0], [0.33, 0.38, 0.27], [0, 0, 0.3]);
    const cam = (parte, cor, pos, esc) => { const h = piv(parte, ...pos); bola(h, cor, [0, 0, 0], esc); return h; };
    const ad = cam(P.atrio_d, '#5c6bc0', [-0.15, 0.9, 0.02], [0.1, 0.09, 0.09]);
    const vd = cam(P.ventriculo_d, '#3949ab', [-0.1, 0.64, 0.04], [0.11, 0.16, 0.1]);
    const ae = cam(P.atrio_e, '#ef5350', [0.15, 0.92, -0.04], [0.1, 0.08, 0.09]);
    const ve = cam(P.ventriculo_e, '#d32f2f', [0.1, 0.6, -0.02], [0.12, 0.18, 0.11]);
    M(P.septo, rbox(0.03, 0.5, 0.18, 0.01), '#8e2424', [0.0, 0.72, 0.0], [0, 0, 0.25]);
    const valv = [[-0.13, 0.78, 0.03], [0.12, 0.78, -0.03], [-0.05, 0.82, 0.08], [0.05, 0.84, 0.0]].map((p) => {
      const h = piv(P.valvulas, ...p);
      M(h, rbox(0.08, 0.008, 0.06, 0.003), '#fff59d', [0, 0, 0.03]);
      return h;
    });
    tubo(P.vasos, '#3949ab', [[-0.2, 1.22, 0], [-0.19, 1.0, 0], [-0.16, 0.93, 0.02]], 0.04);
    tubo(P.vasos, '#3949ab', [[-0.18, 0.4, 0.0], [-0.17, 0.55, 0.0], [-0.15, 0.84, 0.02]], 0.035);
    tubo(P.vasos, '#5c6bc0', [[-0.05, 0.82, 0.1], [-0.02, 1.05, 0.1], [0.15, 1.12, 0.05], [0.3, 1.05, 0]], 0.035);
    tubo(P.vasos, '#e57373', [[0.34, 0.96, -0.06], [0.16, 0.92, -0.05]], 0.03);
    tubo(P.vasos, '#d32f2f', [[0.05, 0.84, 0], [0.05, 1.1, 0], [0.0, 1.2, -0.05], [-0.12, 1.16, -0.1], [-0.15, 0.95, -0.15]], 0.045);
    return (tc) => {
      const c = tc % 1;
      const ka = 1 - 0.16 * pulso(c, 0, 0.3);
      const kv = 1 - 0.2 * pulso(c, 0.15, 0.6);
      ad.scale.setScalar(ka); ae.scale.setScalar(ka);
      vd.scale.setScalar(kv); ve.scale.setScalar(kv);
      musc.scale.set(0.33 * (0.96 + 0.04 * kv), 0.38 * (0.96 + 0.04 * kv), 0.27);
      // tricúspide e mitral abrem enquanto os átrios apertam; pulmonar e aórtica quando os ventrículos apertam
      valv.forEach((h, i) => { h.rotation.x = (i < 2 ? pulso(c, 0, 0.35) : pulso(c, 0.2, 0.6)) * 1.1; });
    };
  },
  {
    periodo: 1, roteiro: 'musculo>atrio_d>ventriculo_d>atrio_e>ventriculo_e>valvulas>septo>vasos',
    fluxos: {
      azul: ['sangue_venoso', [[-0.2, 1.22, 0], [-0.19, 1.0, 0], [-0.15, 0.9, 0.03], [-0.1, 0.66, 0.05], [-0.05, 0.82, 0.1], [-0.02, 1.05, 0.1], [0.15, 1.12, 0.05], [0.3, 1.05, 0]], { tam: 0.03, taxa: 30 }],
      vermelho: ['celulas', [[0.34, 0.96, -0.06], [0.16, 0.92, -0.05], [0.12, 0.62, -0.02], [0.05, 0.84, 0], [0.05, 1.1, 0], [0.0, 1.2, -0.05], [-0.12, 1.16, -0.1], [-0.15, 0.95, -0.15]], { tam: 0.03, taxa: 30 }],
    },
  });

// Pulmões (modelo de 1,3 m): o ar desce pela traqueia, se divide nos brônquios e chega aos alvéolos, onde o oxigênio
// passa para o sangue dos capilares e o gás carbônico sai. Respiração de 4 s: puxa (0–2) e solta (2–4).
PD('pulmao_por_dentro', 'Pulmões por dentro', 'Pulmões em corte: traqueia, brônquios que se dividem, alvéolos (cachinhos de bolhas), capilares e o diafragma que desce para puxar o ar.',
  'pleura:casca:PULMÕES|traqueia:estrutura:TRAQUEIA|bronquios:estrutura:BRÔNQUIOS|alveolos:miolo:ALVÉOLOS|capilares:miolo:CAPILARES|diafragma:miolo:DIAFRAGMA',
  (P, p, g) => {
    suporte(g, 0.3);
    const lobos = [-1, 1].map((s) => bola(P.pleura, matDouble('#f48fb1'), [s * 0.22, 0.72, 0], [0.18, 0.32, 0.15], [0, 0, -s * 0.12]));
    tubo(P.traqueia, '#eceff1', [[0, 1.3, 0], [0, 0.96, 0]], 0.035);
    for (let y = 1.0; y < 1.28; y += 0.05) M(P.traqueia, new THREE.TorusGeometry(0.037, 0.008, 6, 16), '#cfd8dc', [0, y, 0], [Math.PI / 2, 0, 0]);
    const pontas = [];
    for (const s of [-1, 1]) {
      tubo(P.bronquios, '#eceff1', [[0, 0.96, 0], [s * 0.12, 0.88, 0], [s * 0.2, 0.82, 0]], 0.025);
      for (const [dx, dy] of [[-0.06, 0.1], [0.07, -0.02], [0.0, -0.18]]) {
        const ponta = [s * 0.2 + s * dx, 0.82 + dy - 0.06, 0.02];
        tubo(P.bronquios, '#eceff1', [[s * 0.2, 0.82, 0], [s * 0.2 + s * dx * 0.6, 0.82 + dy * 0.6 - 0.02, 0.01], ponta], 0.013);
        pontas.push(ponta);
      }
    }
    const cachos = pontas.map((pt, i) => {
      const h = piv(P.alveolos, ...pt);
      for (let k = 0; k < 6; k++) ball(h, '#f8bbd0', 0.028, Math.cos(k) * 0.035, Math.sin(k * 1.7) * 0.035, Math.sin(k) * 0.03, [1, 1, 1], 1);
      if (i === 1) for (let k = 0; k < 5; k++) tubo(P.capilares, k % 2 ? '#e53935' : '#3949ab', [[pt[0] - 0.06, pt[1] - 0.05 + k * 0.025, pt[2] + 0.03], [pt[0], pt[1] - 0.04 + k * 0.025, pt[2] + 0.06], [pt[0] + 0.06, pt[1] - 0.05 + k * 0.025, pt[2] + 0.03]], 0.004);
      return h;
    });
    const dia = piv(P.diafragma, 0, 0.36, 0);
    M(dia, new THREE.SphereGeometry(0.42, 24, 8, 0, TAU, 0, 0.9), matDouble('#bf360c'), [0, -0.3, 0], [0, 0, 0], [1, 0.75, 0.6]);
    return (tc) => {
      const k = 0.5 - 0.5 * Math.cos((tc / 4) * TAU);
      lobos.forEach((m, i) => m.scale.set(0.18 * (1 + 0.07 * k), 0.32 * (1 + 0.05 * k), 0.15 * (1 + 0.07 * k)));
      for (const h of cachos) h.scale.setScalar(1 + 0.22 * k);
      dia.position.y = 0.36 - 0.06 * k;
    };
  },
  {
    periodo: 4, roteiro: 'pleura>traqueia>bronquios>alveolos>capilares>diafragma',
    fluxos: {
      entra: ['oxigenio', [[0, 1.32, 0], [0, 0.96, 0], [-0.12, 0.88, 0], [-0.2, 0.82, 0], [-0.2, 0.58, 0.02]], { tam: 0.022, taxa: 30, fases: [[0, 2]] }],
      sai: ['co2', [[0.2, 0.58, 0.02], [0.2, 0.82, 0], [0.12, 0.88, 0], [0, 0.96, 0], [0, 1.32, 0]], { tam: 0.022, taxa: 30, fases: [[2, 4]] }],
    },
  });

// Sistema digestório (tronco de 1,4 m num suporte): a comida desce pelo esôfago, o estômago mexe e mistura, o fígado e
// o pâncreas ajudam, o intestino delgado absorve e o grosso tira a água.
const DELG = (() => { const p = []; for (let i = 0; i <= 6; i++) { const y = 0.76 - i * 0.035; p.push([i % 2 ? 0.1 : -0.1, y, 0.06], [i % 2 ? -0.1 : 0.1, y - 0.015, 0.06]); } return p; })();
PD('digestorio', 'Sistema digestório por dentro', 'Tronco em corte com o caminho da comida: esôfago, estômago que mexe, fígado, pâncreas, intestino delgado enrolado e intestino grosso.',
  'corpo:casca:CORPO|esofago:miolo:ESÔFAGO|estomago:miolo:ESTÔMAGO|figado:estrutura:FÍGADO|pancreas:miolo:PÂNCREAS|delgado:miolo:INTESTINO DELGADO|grosso:miolo:INTESTINO GROSSO',
  (P, p, g) => {
    suporte(g, 0.38);
    bola(P.corpo, matDouble('#ffcc80'), [0, 0.86, 0], [0.28, 0.5, 0.16], [0, 0, 0], 24);
    tubo(P.esofago, '#f06292', [[0, 1.34, -0.02], [0, 1.1, -0.03], [0.06, 0.98, 0]], 0.025);
    const est = piv(P.estomago, 0.1, 0.92, 0.02);
    bola(est, '#ec407a', [0, 0, 0], [0.13, 0.09, 0.07], [0, 0, -0.5]);
    bola(P.figado, '#6d4c41', [-0.1, 0.98, 0.03], [0.17, 0.08, 0.09], [0, 0, 0.25]);
    bola(P.pancreas, '#ffcc80', [0.03, 0.83, -0.04], [0.12, 0.025, 0.03], [0, 0, 0.2]);
    tubo(P.delgado, '#f48fb1', DELG, 0.018);
    tubo(P.grosso, '#d7a86e', [[-0.1, 0.5, 0.05], [-0.18, 0.55, 0.04], [-0.18, 0.8, 0.04], [0.18, 0.82, 0.04], [0.18, 0.55, 0.04], [0.05, 0.47, 0.04], [0.02, 0.42, 0.02]], 0.035);
    const s = rng(9);
    const bolinhas = Array.from({ length: 5 }, () => ball(est, '#8d6e63', 0.015, (s() - 0.5) * 0.12, (s() - 0.5) * 0.06, 0.02, [1, 1, 1], 0));
    return (tc) => {
      est.scale.set(1 + 0.08 * Math.sin(tc * 3), 1 - 0.06 * Math.sin(tc * 3), 1);
      bolinhas.forEach((b, i) => { b.position.x = 0.05 * Math.sin(tc * 2 + i * 1.3); b.position.y = 0.03 * Math.cos(tc * 2.4 + i); });
    };
  },
  {
    periodo: 4, roteiro: 'corpo>esofago>estomago>figado>pancreas>delgado>grosso',
    fluxos: {
      comida: ['comida', [[0, 1.36, -0.02], [0, 1.1, -0.03], [0.06, 0.98, 0], [0.12, 0.9, 0.03], [0.04, 0.84, 0.05], ...DELG, [-0.1, 0.5, 0.05]], { tam: 0.02, taxa: 20 }],
      fezes: ['terra', [[-0.18, 0.55, 0.04], [-0.18, 0.8, 0.04], [0.18, 0.82, 0.04], [0.18, 0.55, 0.04], [0.05, 0.47, 0.04], [0.02, 0.4, 0.02]], { tam: 0.022, taxa: 12 }],
    },
  });

// Neurônio (modelo de 1,6 m): o sinal entra pelos dendritos, corre pelo axônio pulando entre as capas de mielina e,
// no terminal, solta mensageiros químicos na sinapse para o próximo neurônio. Ciclo de 2 s.
PD('neuronio_por_dentro', 'Neurônio por dentro', 'Neurônio gigante: membrana, núcleo, dendritos, axônio com bainha de mielina, impulso elétrico correndo, terminais e a sinapse com o próximo neurônio.',
  'membrana:casca:MEMBRANA|mielina:casca:BAINHA DE MIELINA|dendritos:estrutura:DENDRITOS|axonio:estrutura:AXÔNIO|nucleo:miolo:NÚCLEO|impulso:miolo:IMPULSO ELÉTRICO|terminais:miolo:TERMINAIS|sinapse:miolo:SINAPSE',
  (P, p, g) => {
    const Y = 0.55;
    for (const x of [-0.55, 0.3]) { bx(g, '#78909c', 0.2, 0.03, 0.2, x, 0, 0, 0.01); cyl(g, '#90a4ae', 0.015, 0.015, Y - 0.08, x, 0.03, 0, 8); }
    bola(P.membrana, matDouble('#ba68c8'), [-0.55, Y, 0], [0.15, 0.13, 0.13]);
    bola(P.nucleo, '#4a148c', [-0.56, Y, 0.02], [0.06, 0.055, 0.055]);
    ball(P.nucleo, '#e1bee7', 0.018, -0.55, Y + 0.01, 0.07, [1, 1, 1], 1);
    const s = rng(4);
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * 0.55 + (i / 5) * Math.PI * 0.9;
      const p1 = [-0.55 + Math.cos(a) * 0.14, Y + Math.sin(a) * 0.13, (s() - 0.5) * 0.08];
      const p2 = [-0.55 + Math.cos(a) * 0.3, Y + Math.sin(a) * 0.26, (s() - 0.5) * 0.15];
      tubo(P.dendritos, '#ce93d8', [p1, p2], 0.016);
      for (const d of [-0.4, 0.4]) tubo(P.dendritos, '#ce93d8', [p2, [p2[0] + Math.cos(a + d) * 0.1, p2[1] + Math.sin(a + d) * 0.1, p2[2]]], 0.008);
    }
    M(P.axonio, new THREE.CylinderGeometry(0.018, 0.018, 0.95, 10), '#ce93d8', [0.05, Y, 0], RX);
    for (let i = 0; i < 5; i++) M(P.mielina, new THREE.CapsuleGeometry(0.045, 0.1, 4, 12), '#fff9c4', [-0.3 + i * 0.16, Y, 0], RX);
    const term = [];
    for (const dy of [-0.07, 0, 0.07]) {
      tubo(P.terminais, '#ce93d8', [[0.52, Y, 0], [0.6, Y + dy, 0], [0.66, Y + dy * 1.3, 0]], 0.01);
      bola(P.terminais, '#ab47bc', [0.68, Y + dy * 1.3, 0], [0.03, 0.03, 0.03]);
      for (let k = 0; k < 3; k++) term.push(ball(P.terminais, '#ffeb3b', 0.008, 0.68, Y + dy * 1.3, 0, [1, 1, 1], 0));
    }
    tubo(P.sinapse, '#81d4fa', [[0.73, Y - 0.12, 0], [0.74, Y, 0], [0.73, Y + 0.12, 0], [0.85, Y + 0.2, 0]], 0.02);
    const imp = M(P.impulso, new THREE.SphereGeometry(0.04, 12, 10), luz('#ffeb3b', 2), [-0.42, Y, 0.0]);
    return (tc) => {
      const c = (tc % 2) / 2;
      // pula de nodo em nodo (entre as capas de mielina): avanço em degraus suavizados
      const nodo = c * 6; const k = Math.floor(nodo) + Math.min(1, (nodo % 1) * 3);
      imp.position.x = -0.42 + (k / 6) * 0.95;
      imp.scale.setScalar(c > 0.97 ? 0.01 : 1);
      term.forEach((m, i) => { const f = (c * 3 + i * 0.37) % 1; m.position.x = 0.68 + f * 0.05; m.position.z = 0.012 * Math.sin(i * 2.1); });
    };
  },
  {
    periodo: 2, roteiro: 'dendritos>membrana>nucleo>axonio>mielina>impulso>terminais>sinapse',
    fluxos: {
      sinal: ['eletricidade', [[-0.8, 0.75, 0], [-0.6, 0.6, 0], [-0.42, 0.55, 0], [0.52, 0.55, 0]], { tam: 0.02, taxa: 25 }],
      mensageiros: ['moleculas', [[0.69, 0.55, 0], [0.74, 0.55, 0]], { tam: 0.012, taxa: 25, disp: 0.04 }],
    },
  });

// Olho (modelo de 0,8 m): a luz atravessa a córnea e a pupila, o cristalino foca a imagem (de cabeça para baixo) na
// retina e o nervo óptico leva o sinal para o cérebro. A pupila abre e fecha.
PD('olho_por_dentro', 'Olho por dentro', 'Olho em corte: esclera, córnea, íris com a pupila que abre e fecha, cristalino (a lente), humor vítreo, retina e nervo óptico; a luz entra e a imagem forma na retina.',
  'esclera:casca:ESCLERA|cornea:casca:CÓRNEA|iris:estrutura:ÍRIS|vitreo:estrutura:HUMOR VÍTREO|cristalino:miolo:CRISTALINO|retina:miolo:RETINA|nervo:miolo:NERVO ÓPTICO',
  (P, p, g) => {
    const Y = 0.62;
    suporte(g, Y - 0.36);
    M(g, new THREE.TorusGeometry(0.2, 0.02, 8, 24), '#90a4ae', [0, Y - 0.34, 0], [Math.PI / 2, 0, 0]);
    M(P.esclera, new THREE.SphereGeometry(0.4, 32, 22), matDouble('#fafafa'), [0, Y, 0]);
    M(P.cornea, new THREE.SphereGeometry(0.2, 24, 12, 0, TAU, 0, 0.9), vidro('#e1f5fe', 0.4), [0, Y, 0.24], [Math.PI / 2, 0, 0]);
    M(P.iris, new THREE.RingGeometry(0.06, 0.16, 32), matDouble('#6d4c41'), [0, Y, 0.37]);
    const pupila = M(P.iris, new THREE.CircleGeometry(0.075, 24), matDouble('#000000'), [0, Y, 0.372]);
    M(P.vitreo, new THREE.SphereGeometry(0.37, 24, 16), vidro('#e1f5fe', 0.18), [0, Y, 0]);
    M(P.cristalino, new THREE.SphereGeometry(1, 20, 14), vidro('#fff59d', 0.65), [0, Y, 0.3], [0, 0, 0], [0.13, 0.13, 0.055]);
    M(P.retina, new THREE.SphereGeometry(0.38, 28, 18, Math.PI, Math.PI), matDouble('#ef5350'), [0, Y, 0]);
    tubo(P.nervo, '#ffcc80', [[0, Y, -0.36], [0.04, Y - 0.04, -0.55], [0.1, Y - 0.1, -0.7]], 0.06);
    return (tc) => { pupila.scale.setScalar(0.8 + 0.4 * (0.5 + 0.5 * Math.sin((tc / 4) * TAU))); };
  },
  {
    periodo: 4, roteiro: 'esclera>cornea>iris>cristalino>vitreo>retina>nervo',
    fluxos: {
      luz_cima: ['luz', [[0, 0.8, 0.66], [0, 0.66, 0.4], [0, 0.62, 0.3], [0, 0.5, -0.36]], { tam: 0.025, taxa: 25 }],
      luz_baixo: ['luz', [[0, 0.44, 0.66], [0, 0.58, 0.4], [0, 0.62, 0.3], [0, 0.74, -0.36]], { tam: 0.025, taxa: 25 }],
      nervo: ['eletricidade', [[0, 0.62, -0.36], [0.04, 0.58, -0.55], [0.1, 0.52, -0.72]], { tam: 0.02, taxa: 20 }],
    },
  });

// Dente (molar de 1,1 m na gengiva e no osso): esmalte por fora, dentina, polpa com nervo e vasos, raízes no osso.
PD('dente_por_dentro', 'Dente por dentro', 'Dente molar em corte: esmalte, dentina, polpa com nervo e vasos de sangue, raízes, gengiva e osso da mandíbula.',
  'esmalte:casca:ESMALTE|gengiva:casca:GENGIVA|dentina:estrutura:DENTINA|osso:estrutura:OSSO|polpa:miolo:POLPA|nervo:miolo:NERVO|vasos:miolo:VASOS DE SANGUE',
  (P) => {
    // V7.2: o perfil vem de cima para baixo, o que deixa as faces do torno para dentro (avesso); na V7 inverte a ordem
    const torno = (pts) => new THREE.LatheGeometry((versaoDoCenario() >= 7 ? [...pts].reverse() : pts).map(([r, y]) => new THREE.Vector2(r, y)), 28);
    bx(P.osso, '#efebe9', 0.9, 0.52, 0.55, 0, 0, 0, 0.02);
    M(P.gengiva, rbox(0.9, 0.16, 0.55, 0.06), '#f48fb1', [0, 0.58, 0]);
    M(P.esmalte, torno([[0, 1.1], [0.16, 1.08], [0.21, 1.12], [0.27, 1.0], [0.28, 0.82], [0.23, 0.66], [0, 0.66]]), '#fafafa');
    M(P.dentina, torno([[0, 1.02], [0.2, 0.98], [0.23, 0.82], [0.2, 0.62], [0.17, 0.56], [0, 0.56]]), '#fff59d');
    for (const s of [-1, 1]) viga(P.dentina, '#fff59d', [s * 0.1, 0.6, 0], [s * 0.15, 0.12, 0], 0.13, 0.15);
    M(P.polpa, torno([[0, 0.9], [0.1, 0.88], [0.13, 0.76], [0.09, 0.62], [0, 0.62]]), '#e57373');
    for (const s of [-1, 1]) viga(P.polpa, '#e57373', [s * 0.07, 0.64, 0], [s * 0.14, 0.14, 0], 0.035);
    const nervo = [];
    for (const s of [-1, 1]) {
      nervo.push(tubo(P.nervo, null, [[s * 0.03, 0.82, 0.02], [s * 0.09, 0.5, 0.02], [s * 0.15, 0.12, 0.02], [s * 0.2, 0.02, 0.02]], 0.008, luz('#ffd54f', 0.3)));
      tubo(P.vasos, '#e53935', [[s * 0.02, 0.84, -0.02], [s * 0.08, 0.5, -0.02], [s * 0.14, 0.12, -0.02], [s * 0.2, 0.02, -0.02]], 0.008);
      tubo(P.vasos, '#3949ab', [[s * 0.05, 0.8, 0.0], [s * 0.1, 0.5, 0.0], [s * 0.16, 0.12, 0.0], [s * 0.22, 0.02, 0.0]], 0.007);
    }
    return (tc) => { for (const m of nervo) m.material.emissiveIntensity = 0.3 + 0.9 * (0.5 + 0.5 * Math.sin(tc * 3)); };
  },
  {
    periodo: 2, roteiro: 'esmalte>dentina>polpa>nervo>vasos>gengiva>osso',
    fluxos: {
      sangue: ['celulas', [[0.2, 0.02, -0.02], [0.14, 0.12, -0.02], [0.08, 0.5, -0.02], [0.02, 0.84, -0.02]], { tam: 0.015, taxa: 20 }],
      sinal: ['eletricidade', [[-0.03, 0.82, 0.02], [-0.09, 0.5, 0.02], [-0.15, 0.12, 0.02], [-0.2, 0.02, 0.02]], { tam: 0.015, taxa: 20 }],
    },
  });

// Célula animal (modelo de 1 m): membrana, citoplasma, núcleo, mitocôndrias (a "usina"), retículo, complexo de Golgi
// (os "correios"), ribossomos e lisossomos; vesículas saem do Golgi até a membrana.
PD('celula_por_dentro', 'Célula por dentro', 'Célula animal gigante em corte: membrana, citoplasma, núcleo, mitocôndrias, retículo endoplasmático, complexo de Golgi, ribossomos e lisossomos; ela pega oxigênio e açúcar e solta gás carbônico.',
  'membrana:casca:MEMBRANA|citoplasma:estrutura:CITOPLASMA|nucleo:miolo:NÚCLEO|mitocondrias:miolo:MITOCÔNDRIAS|reticulo:miolo:RETÍCULO|golgi:miolo:COMPLEXO DE GOLGI|ribossomos:miolo:RIBOSSOMOS|lisossomos:miolo:LISOSSOMOS',
  (P, p, g) => {
    const Y = 0.62;
    suporte(g, Y - 0.38);
    M(P.membrana, new THREE.SphereGeometry(0.45, 32, 22), matDouble('#81c784'), [0, Y, 0], [0, 0, 0], [1, 0.85, 1]);
    M(P.citoplasma, new THREE.SphereGeometry(0.43, 24, 16), vidro('#e8f5e9', 0.25), [0, Y, 0], [0, 0, 0], [1, 0.85, 1]);
    bola(P.nucleo, '#7e57c2', [-0.05, Y + 0.03, 0], [0.13, 0.12, 0.12]);
    bola(P.nucleo, '#311b92', [-0.02, Y + 0.05, 0.08], [0.04, 0.04, 0.04]);
    const mitos = [[0.22, Y + 0.12, 0.1], [0.2, Y - 0.15, -0.05], [-0.25, Y - 0.12, 0.08]].map((pos, i) => {
      const h = piv(P.mitocondrias, ...pos);
      h.rotation.z = i * 1.1;
      M(h, new THREE.CapsuleGeometry(0.04, 0.1, 6, 12), '#ff7043', [0, 0, 0], RX);
      for (let k = 0; k < 4; k++) bx(h, '#ffccbc', 0.006, 0.05, 0.05, -0.05 + k * 0.033, -0.025, 0, 0.002);
      return h;
    });
    for (let i = 0; i < 4; i++) tubo(P.reticulo, '#4fc3f7', helice(0.18 + i * 0.025, Y - 0.06, Y + 0.1, 0.3, -0.05, 0, 16).map(([x, y, z]) => [x, y + 0.02 * Math.sin(i + x * 30), z]), 0.008);
    const s = rng(13);
    for (let i = 0; i < 30; i++) { const a = s() * TAU; const r = 0.17 + s() * 0.07; ball(P.ribossomos, '#283593', 0.008, -0.05 + Math.cos(a) * r, Y - 0.06 + s() * 0.16, Math.sin(a) * r, [1, 1, 1], 0); }
    for (let i = 0; i < 4; i++) M(P.golgi, new THREE.TorusGeometry(0.08 - i * 0.008, 0.009, 6, 18, Math.PI), '#ffca28', [0.12, Y + 0.18 - i * 0.025, -0.12], [0, 0.6, 0]);
    const ves = [0, 1, 2].map(() => ball(P.golgi, '#ffe082', 0.016, 0.12, Y + 0.2, -0.12, [1, 1, 1], 1));
    for (const pos of [[0.05, Y - 0.25, 0.15], [-0.2, Y + 0.2, -0.1]]) ball(P.lisossomos, '#ab47bc', 0.03, ...pos, [1, 1, 1], 1);
    return (tc) => {
      mitos.forEach((h, i) => { h.rotation.y = 0.3 * Math.sin(tc * 0.8 + i); });
      ves.forEach((v, i) => { const k = ((tc / 4) + i / 3) % 1; v.position.set(0.12 + k * 0.22, Y + 0.2 + k * 0.1, -0.12 + k * 0.05); });
    };
  },
  {
    periodo: 4, roteiro: 'membrana>citoplasma>nucleo>mitocondrias>reticulo>ribossomos>golgi>lisossomos',
    fluxos: {
      oxigenio: ['oxigenio', [[-0.6, 0.9, 0.1], [-0.35, 0.75, 0.1], [0.2, 0.74, 0.1]], { tam: 0.02, taxa: 15 }],
      acucar: ['comida', [[-0.6, 0.4, 0.1], [-0.35, 0.5, 0.1], [0.2, 0.47, -0.05]], { tam: 0.02, taxa: 12 }],
      co2: ['co2', [[0.22, 0.74, 0.1], [0.4, 0.85, 0.1], [0.6, 0.9, 0.1]], { tam: 0.02, taxa: 15 }],
    },
  });

// Osso longo (fêmur de 1,5 m deitado em dois apoios): periósteo, osso compacto, osso esponjoso nas pontas com a
// medula vermelha que faz o sangue, medula amarela no meio, cartilagem e vasos.
PD('osso_por_dentro', 'Osso por dentro', 'Osso longo em corte: periósteo, osso compacto, cartilagem nas pontas, osso esponjoso com medula vermelha (onde nasce o sangue), medula amarela e vasos.',
  'periosteo:casca:PERIÓSTEO|compacto:estrutura:OSSO COMPACTO|cartilagem:estrutura:CARTILAGEM|esponjoso:miolo:OSSO ESPONJOSO|medula_vermelha:miolo:MEDULA VERMELHA|medula_amarela:miolo:MEDULA AMARELA|vasos:miolo:VASOS',
  (P, p, g) => {
    const Y = 0.42;
    for (const x of [-0.35, 0.35]) { bx(g, '#78909c', 0.16, 0.03, 0.3, x, 0, 0, 0.01); cyl(g, '#90a4ae', 0.02, 0.02, Y - 0.15, x, 0.03, 0, 8); }
    M(P.periosteo, new THREE.CylinderGeometry(0.13, 0.13, 0.95, 24), matDouble('#f5f5dc'), [0, Y, 0], RX);
    for (const s of [-1, 1]) bola(P.periosteo, matDouble('#f5f5dc'), [s * 0.6, Y, 0], [0.21, 0.19, 0.19]);
    M(P.compacto, new THREE.CylinderGeometry(0.12, 0.12, 0.95, 24, 1, true), matDouble('#e0d6c0'), [0, Y, 0], RX);
    for (const s of [-1, 1]) M(P.cartilagem, new THREE.SphereGeometry(0.19, 20, 12, s > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI), matDouble('#b3e5fc'), [s * 0.62, Y, 0], [0, 0, 0], [0.6, 1, 1]);
    M(P.medula_amarela, new THREE.CylinderGeometry(0.075, 0.075, 0.9, 16), '#ffd54f', [0, Y, 0], RX);
    const s = rng(21);
    const vermelhas = [];
    for (const lado of [-1, 1]) {
      for (let i = 0; i < 14; i++) {
        const a = [lado * 0.6 + (s() - 0.5) * 0.24, Y + (s() - 0.5) * 0.24, (s() - 0.5) * 0.24];
        const b = [a[0] + (s() - 0.5) * 0.12, a[1] + (s() - 0.5) * 0.12, a[2] + (s() - 0.5) * 0.12];
        viga(P.esponjoso, '#ffe0b2', a, b, 0.012);
      }
      for (let i = 0; i < 10; i++) vermelhas.push(ball(P.medula_vermelha, '#e53935', 0.016, lado * 0.6 + (s() - 0.5) * 0.2, Y + (s() - 0.5) * 0.2, (s() - 0.5) * 0.2, [1, 1, 1], 0));
    }
    tubo(P.vasos, '#e53935', [[-0.7, Y + 0.02, 0.05], [-0.3, Y + 0.03, 0.05], [0.3, Y + 0.03, 0.05], [0.7, Y + 0.02, 0.05]], 0.01);
    tubo(P.vasos, '#3949ab', [[-0.7, Y - 0.02, 0.05], [-0.3, Y - 0.03, 0.05], [0.3, Y - 0.03, 0.05], [0.7, Y - 0.02, 0.05]], 0.01);
    return (tc) => { vermelhas.forEach((m, i) => m.scale.setScalar(0.016 * (0.8 + 0.3 * (0.5 + 0.5 * Math.sin(tc * 3 + i))))); };
  },
  {
    periodo: 2, roteiro: 'periosteo>compacto>cartilagem>esponjoso>medula_vermelha>medula_amarela>vasos',
    fluxos: {
      celulas: ['celulas', [[-0.62, 0.45, 0.05], [-0.3, 0.45, 0.05], [0.3, 0.45, 0.05], [0.62, 0.45, 0.05]], { tam: 0.016, taxa: 20 }],
    },
  });

// Pele em corte (bloco de 1,2 m): epiderme, derme com pelos, glândulas de suor e de óleo, vasos e nervos, gordura
// embaixo. O suor sobe pelo canal e sai na superfície.
PD('pele_por_dentro', 'Pele por dentro', 'Pele em corte: epiderme, derme, gordura, pelos com a raiz, glândula sebácea, glândula de suor, vasos de sangue e nervo com sensor de toque.',
  'epiderme:casca:EPIDERME|derme:estrutura:DERME|hipoderme:estrutura:GORDURA|pelo:miolo:PELO|sebacea:miolo:GLÂNDULA SEBÁCEA|suor:miolo:GLÂNDULA DE SUOR|vasos:miolo:VASOS DE SANGUE|nervo:miolo:NERVO',
  (P) => {
    bx(P.hipoderme, '#fff59d', 1.2, 0.3, 0.8, 0, 0, 0, 0.01);
    const s = rng(17);
    for (let i = 0; i < 12; i++) ball(P.hipoderme, '#fff176', 0.06, -0.5 + s() * 1.0, 0.08 + s() * 0.16, 0.36, [1, 0.8, 0.5], 1);
    M(P.derme, rbox(1.2, 0.38, 0.8, 0.01), vidro('#f8bbd0', 0.6), [0, 0.49, 0]);
    bx(P.epiderme, '#ffccbc', 1.2, 0.1, 0.8, 0, 0.68, 0, 0.01);
    const pelos = [];
    for (const [x, z] of [[-0.35, 0.1], [0.05, -0.15], [0.35, 0.15]]) {
      ball(P.pelo, '#5d4037', 0.04, x - 0.05, 0.36, z, [1, 1.3, 1], 1);
      viga(P.pelo, '#8d6e63', [x - 0.05, 0.34, z], [x + 0.01, 0.72, z], 0.05);
      const h = piv(P.pelo, x + 0.01, 0.72, z);
      viga(h, '#3e2723', [0, 0, 0], [0.12, 0.3, 0], 0.016);
      pelos.push(h);
      for (const dz of [-0.04, 0.04]) ball(P.sebacea, '#ffee58', 0.03, x + 0.04, 0.52, z + dz, [1, 1, 1], 1);
    }
    tubo(P.suor, '#4fc3f7', helice(0.04, 0.33, 0.42, 3, -0.15, 0.25, 30), 0.012);
    tubo(P.suor, '#4fc3f7', [[-0.15, 0.42, 0.25], [-0.13, 0.55, 0.25], [-0.16, 0.68, 0.25], [-0.15, 0.79, 0.25]], 0.01);
    tubo(P.vasos, '#e53935', [[-0.6, 0.38, -0.25], [-0.2, 0.42, -0.25], [0.1, 0.6, -0.2], [0.3, 0.42, -0.25], [0.6, 0.38, -0.25]], 0.018);
    tubo(P.vasos, '#3949ab', [[-0.6, 0.34, -0.3], [-0.2, 0.38, -0.3], [0.12, 0.56, -0.28], [0.3, 0.38, -0.3], [0.6, 0.34, -0.3]], 0.018);
    const sensor = bola(P.nervo, luz('#ffd54f', 0.3), [0.25, 0.6, 0.0], [0.04, 0.03, 0.04]);
    tubo(P.nervo, '#ffd54f', [[0.25, 0.58, 0], [0.3, 0.45, 0.05], [0.45, 0.33, 0.1], [0.6, 0.3, 0.1]], 0.012);
    return (tc) => {
      pelos.forEach((h, i) => { h.rotation.z = 0.08 * Math.sin(tc * 2 + i); });
      sensor.material.emissiveIntensity = 0.3 + 0.9 * (0.5 + 0.5 * Math.sin(tc * 4));
    };
  },
  {
    periodo: 4, roteiro: 'epiderme>derme>hipoderme>pelo>sebacea>suor>vasos>nervo',
    fluxos: {
      suor: ['agua', [[-0.15, 0.4, 0.25], [-0.13, 0.55, 0.25], [-0.16, 0.68, 0.25], [-0.15, 0.85, 0.25]], { tam: 0.018, taxa: 12 }],
      sangue: ['celulas', [[-0.6, 0.38, -0.25], [-0.2, 0.42, -0.25], [0.1, 0.6, -0.2], [0.3, 0.42, -0.25], [0.6, 0.38, -0.25]], { tam: 0.015, taxa: 20 }],
      toque: ['eletricidade', [[0.25, 0.58, 0], [0.3, 0.45, 0.05], [0.45, 0.33, 0.1], [0.6, 0.3, 0.1]], { tam: 0.015, taxa: 15 }],
    },
  });

desempatarArquivo(_desempate72); // V7.2: sem z-fighting na V7 (V1–V6 iguais)
