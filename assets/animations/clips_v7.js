// Animações da V7: REAÇÕES do personagem às consequências de um erro (comédia física).
// O mascote sofre o que deu errado: leva choque, afunda na água, cai de costas, é lançado longe,
// é coberto de terra. Função pura do tempo, mesmo esqueleto de todos os personagens.
// No storyboard V7, a forma curta { "reacao": "choque", "em": "+1" } junta o clip com rosto,
// partículas e tremor (engine/reacoes.js). O clip sozinho também funciona: { "clip": "levar_choque" }.

import { DIMS } from '../characters/skeleton.js';

export function registrarClipsV7(CLIPS, U) {
  const { R, smooth, clamp01, scalePose, HIP_HEIGHT } = U;
  const TAU = Math.PI * 2;
  const add = (nome, def) => { if (!CLIPS[nome]) CLIPS[nome] = { params: {}, ...def, v7: true, grupo: 'reacoes' }; };
  const TUDO = ['torso', 'head', 'arms', 'legs', 'face'];
  // tremor rápido e sem padrão visível: soma de senos (determinístico)
  const vib = (t, a) => a * (Math.sin(t * 71) * 0.6 + Math.sin(t * 113 + 1.3) * 0.4);

  add('levar_choque', {
    description: 'Levar choque: corpo duro, braços e pernas abertos, tremendo, olhos arregalados e boca aberta. Repete enquanto durar (use com faíscas: "reacao": "choque").',
    loop: true, duration: 1, affects: TUDO,
    pose(ph, t) {
      const v = (a) => vib(t, a);
      return {
        armL: R(-20 + v(10), 0, 70 + v(14)), armR: R(-20 - v(10), 0, -70 - v(14)), forearmL: R(-10 + v(12)), forearmR: R(-10 - v(12)),
        legL: R(v(5), 0, 12 + v(4)), legR: R(-v(5), 0, -12 - v(4)), shinL: R(4), shinR: R(4),
        spine: R(-8 + v(4), v(5), 0), chest: R(-6, 0, v(5)), head: R(-10 + v(8), v(10), v(6)),
        hipsPos: R(v(0.012), 0.04 + Math.abs(v(0.03)), 0),
        face: { mouthOpen: 0.9, mouthWide: 0.9, eyeOpen: 1.45, browRaise: 1.2, smile: -0.1 },
      };
    },
  });

  add('afundar', {
    description: 'Afundar na água: começa assustado, os braços sobem se debatendo e o corpo desce até sobrar a cabeça (cômodo alagado, enchente). Uma vez só.',
    loop: false, duration: 2.4, affects: TUDO, grounded: false,
    pose(ph, t) {
      const k = smooth(clamp01(ph / 0.85));
      const bate = Math.sin(t * 9);
      return {
        armL: R(-150 + 25 * bate, 0, 20 + 10 * bate), armR: R(-150 - 25 * bate, 0, -20 + 10 * bate), forearmL: R(-25 - 20 * bate), forearmR: R(-25 + 20 * bate),
        legL: R(-25 + 20 * bate), legR: R(-25 - 20 * bate), shinL: R(40), shinR: R(40),
        head: R(-14, 0, 6 * bate), chest: R(-6, 0, 0),
        hipsPos: R(0.02 * bate, -(HIP_HEIGHT + 0.12) * k + 0.03 * Math.sin(t * 5), 0),
        face: { mouthOpen: 0.8 - 0.4 * k, eyeOpen: 1.35, browRaise: 1, smile: -0.4 },
      };
    },
  });

  add('cair_de_costas', {
    description: 'Cair de costas, reto no chão, com braços e pernas para cima (escorregou, levou um tranco). Uma vez só.',
    loop: false, duration: 0.9, affects: TUDO, grounded: false,
    pose(ph) {
      const k = smooth(clamp01(ph / 0.7));
      const quica = ph > 0.7 ? Math.sin((ph - 0.7) / 0.3 * Math.PI) * 0.05 : 0;
      return {
        ...scalePose({
          hips: R(-82, 0, 0), legL: R(-60, 0, 10), legR: R(-35, 0, -10), shinL: R(50), shinR: R(30),
          armL: R(-150, 0, 40), armR: R(-150, 0, -40), forearmL: R(-20), forearmR: R(-20), head: R(18, 0, 0),
        }, k),
        hipsPos: R(0, (0.16 - HIP_HEIGHT) * k + quica, -0.25 * k),
        face: { mouthOpen: 0.7, eyeOpen: 1.3, browRaise: 1, smile: -0.3 },
      };
    },
  });

  add('ser_lancado', {
    description: 'Ser lançado longe: sobe em arco girando, braços e pernas abertos, e cai sentado (explosão, mola, cano estourando). Uma vez só.',
    loop: false, duration: 1.6, affects: TUDO, grounded: false,
    params: { altura: 1.6, distancia: 1.4 },
    pose(ph, t, p) {
      const voo = clamp01(ph / 0.8);
      const y = 4 * voo * (1 - voo) * (p.altura ?? 1.6);
      const giro = voo < 1 ? -360 * smooth(voo) : 0;
      const chao = smooth(clamp01((ph - 0.8) / 0.2));
      const aberto = Math.sin(voo * Math.PI);
      return {
        hips: R(giro, 0, 0),
        armL: R(-120 * aberto, 0, 60 * aberto + 20 * chao), armR: R(-120 * aberto, 0, -60 * aberto - 20 * chao), forearmL: R(-20), forearmR: R(-20),
        legL: R(-30 * aberto - 84 * chao, 0, 20 * aberto), legR: R(-30 * aberto - 78 * chao, 0, -20 * aberto), shinL: R(30 * aberto + 10 * chao), shinR: R(30 * aberto + 25 * chao),
        head: R(-10 * aberto, 0, 0),
        hipsPos: R(0, y + (0.12 - HIP_HEIGHT) * chao, -(p.distancia ?? 1.4) * smooth(clamp01(ph / 0.8))),
        face: { mouthOpen: 1, mouthWide: 0.6, eyeOpen: 1.4, browRaise: 1.2, smile: -0.2 },
      };
    },
  });

  add('soterrado', {
    description: 'Ser coberto de terra ou entulho: agacha protegendo a cabeça com os braços, tremendo (desabamento, barranco). Repete enquanto durar (use com terra caindo: "reacao": "soterrado").',
    loop: true, duration: 1, affects: TUDO,
    pose(ph, t) {
      const v = vib(t * 0.5, 3);
      return {
        legL: R(-75, 0, 8), legR: R(-75, 0, -8), shinL: R(120), shinR: R(120),
        spine: R(30 + v, 0, 0), chest: R(20, 0, 0), head: R(25, 0, 0),
        armL: R(-150, -30, 30), armR: R(-150, 30, -30), forearmL: R(-120 + v), forearmR: R(-120 - v),
        face: { eyeOpen: 0.2, mouthOpen: 0.3, smile: -0.6, browTilt: -0.8 },
      };
    },
  });

  add('escorregar', {
    description: 'Escorregar: os pés vão para a frente, os braços giram tentando se equilibrar e o corpo cai sentado (chão molhado, óleo). Uma vez só.',
    loop: false, duration: 1.1, affects: TUDO, grounded: false,
    pose(ph, t) {
      const a = smooth(clamp01(ph / 0.55)); const c = smooth(clamp01((ph - 0.55) / 0.3));
      const gira = Math.sin(t * 14) * (1 - c);
      return {
        legL: R(-40 * a - 44 * c, 0, 8), legR: R(-55 * a - 25 * c, 0, -8), shinL: R(10), shinR: R(20),
        armL: R(-120 + 50 * gira, 0, 50), armR: R(-120 - 50 * gira, 0, -50), forearmL: R(-15), forearmR: R(-15),
        spine: R(-20 * a, 0, 0), head: R(-15 * a + 10 * c, 0, 0),
        hipsPos: R(0, 0.05 * a * (1 - c) + (0.12 - HIP_HEIGHT) * c, 0.15 * a),
        face: { mouthOpen: 0.8, eyeOpen: 1.35, browRaise: 1.1, smile: -0.3 },
      };
    },
  });

  add('tonto', {
    description: 'Ficar tonto depois do tombo: cabeça girando em círculos, corpo balançando, olhos meio fechados. Repete enquanto durar.',
    loop: true, duration: 1.2, affects: ['torso', 'head', 'arms', 'face'],
    pose(ph) {
      const s = Math.sin(ph * TAU); const c = Math.cos(ph * TAU);
      return {
        spine: R(4 * s, 0, 8 * c), chest: R(0, 0, 6 * c), head: R(10 * s, 0, 14 * c),
        armL: R(-10, 0, 20 + 10 * s), armR: R(-10, 0, -20 + 10 * s), forearmL: R(-20), forearmR: R(-20),
        face: { eyeOpen: 0.45, mouthOpen: 0.25, smile: 0.1, look: [s * 0.8, c * 0.8] },
      };
    },
  });

  // ---- V7: situações do dia a dia (rodada 8): desentupir, tampar o nariz, espiar, carregar balde, segurar vazamento,
  // tropeçar, pular de susto, escovar os dentes, tacada de sinuca e jogar fliperama ----
  const sit = (nome, def) => { if (!CLIPS[nome]) CLIPS[nome] = { params: {}, ...def, v7: true, grupo: 'situacoes' }; };
  sit('desentupir', {
    description: 'Desentupir com o desentupidor: as duas mãos no cabo, empurrando para baixo e puxando, corpo acompanhando. Repete (segure "desentupidor").',
    loop: true, duration: 0.8, affects: TUDO,
    pose(ph) {
      const s = Math.sin(ph * TAU); const b = (s + 1) / 2;
      return {
        armL: R(-22 + 10 * s, 0, -14), armR: R(-22 + 10 * s, 0, 14), forearmL: R(-48 - 14 * s), forearmR: R(-48 - 14 * s),
        spine: R(22 + 8 * s, 0, 0), chest: R(6, 0, 0), head: R(6, 0, 0),
        legL: R(-15 - 5 * b, 0, 4), legR: R(-15 - 5 * b, 0, -4), shinL: R(25 + 10 * b), shinR: R(25 + 10 * b),
        face: { browTilt: -0.5, mouthOpen: 0.2 + 0.15 * b, smile: -0.2 },
      };
    },
  });
  sit('tampar_nariz', {
    description: 'Tampar o nariz com uma mão e abanar o cheiro com a outra, com cara de nojo (vazamento de esgoto, lixo). Repete.',
    loop: true, duration: 1.2, affects: TUDO,
    pose(ph) {
      const s = Math.sin(ph * TAU * 2);
      return {
        armR: R(-80, 0, 40), forearmR: R(-88), armL: R(-45, 0, 38), forearmL: R(-95), handL: R(0, 0, -40 * s),
        spine: R(-5, 0, 0), head: R(2, 5 * s, 0),
        face: { eyeOpen: 0.4, smile: -0.6, browTilt: -0.6, mouthOpen: 0.1 },
      };
    },
  });
  sit('espiar_dentro', {
    description: 'Debruçar e espiar dentro de algo (vaso, buraco, caixa, panela), mãos nos joelhos, olhando de um lado para o outro. Repete.',
    loop: true, duration: 2, affects: TUDO,
    pose(ph) {
      const s = Math.sin(ph * TAU);
      return {
        spine: R(36, 0, 0), chest: R(10, 0, 0), head: R(10, 14 * s, 0),
        armL: R(-40, 0, -7), armR: R(-40, 0, 7), forearmL: R(-8), forearmR: R(-8),
        legL: R(-38, 0, 6), legR: R(-38, 0, -6), shinL: R(58), shinR: R(58),
        hipsPos: R(0, 0, -0.05),
        face: { eyeOpen: 1.2, browRaise: 0.6, look: [0.5 * s, -0.8] },
      };
    },
  });
  sit('carregar_balde', {
    description: 'Carregar algo pesado numa mão só (balde, galão, mala): braço esticado para baixo, o outro aberto para equilibrar, corpo inclinado. Repete.',
    loop: true, duration: 1, affects: ['torso', 'head', 'arms', 'face'],
    pose(ph) {
      const s = Math.sin(ph * TAU);
      return {
        armR: R(5, 0, -12), forearmR: R(-5), armL: R(-10, 0, 45 + 5 * s), forearmL: R(-15),
        spine: R(4, 0, 7), chest: R(0, 0, 5), head: R(0, 0, -6),
        face: { smile: -0.2, browTilt: -0.4, mouthOpen: 0.25 },
      };
    },
  });
  sit('segurar_vazamento', {
    description: 'Segurar um vazamento com as duas mãos, empurrando com força e tremendo de esforço (cano furado, porta forçada). Repete.',
    loop: true, duration: 0.5, affects: TUDO,
    pose(ph, t) {
      const v = vib(t * 0.6, 3);
      return {
        armL: R(-85 + v, 0, 8), armR: R(-85 - v, 0, -8), forearmL: R(-15), forearmR: R(-15),
        spine: R(15, 0, 0), head: R(-5 + v * 0.5, 0, 0),
        legL: R(-30, 0, 4), legR: R(12, 0, -4), shinL: R(30), shinR: R(12),
        hipsPos: R(0, 0, -0.05),
        face: { mouthOpen: 0.5, eyeOpen: 1.3, browRaise: 0.8, smile: -0.4 },
      };
    },
  });
  sit('tropecar', {
    description: 'Tropeçar: o pé engancha, o corpo vai para a frente com os braços abertos e se equilibra de novo, aliviado. Uma vez só.',
    loop: false, duration: 1.2, affects: TUDO,
    pose(ph) {
      const e = Math.sin(Math.PI * clamp01(ph / 0.75)); const a = smooth(clamp01(ph / 0.35)) * (1 - smooth(clamp01((ph - 0.5) / 0.4)));
      return {
        legR: R(30 * a, 0, -4), shinR: R(40 * a), legL: R(-45 * e, 0, 4), shinL: R(25 * e),
        spine: R(32 * e, 0, 0), head: R(-18 * e, 0, 0),
        armL: R(-95 * e, 0, 45 * e), armR: R(-95 * e, 0, -45 * e), forearmL: R(-10), forearmR: R(-10),
        hipsPos: R(0, 0, 0.22 * e),
        face: { mouthOpen: 0.8 * e, eyeOpen: 1 + 0.4 * e, browRaise: e, smile: ph > 0.8 ? 0.3 : -0.2 },
      };
    },
  });
  sit('pular_susto', {
    description: 'Pular de susto: dá um pulo com os braços para cima e cai de volta, de olhos arregalados (barulho, bicho, estouro). Uma vez só.',
    loop: false, duration: 0.9, affects: TUDO,
    pose(ph) {
      // agacha rápido, pula com os braços para cima, aterrissa amortecendo e os braços voltam a descer
      const pre = Math.sin(Math.PI * clamp01(ph / 0.14)); const j = Math.sin(Math.PI * clamp01((ph - 0.1) / 0.5));
      const pouso = Math.sin(Math.PI * clamp01((ph - 0.6) / 0.32)); const dobra = 0.6 * pre + pouso;
      const k = smooth(clamp01((ph - 0.04) / 0.14)) * (1 - 0.85 * smooth(clamp01((ph - 0.5) / 0.45)));
      return {
        armL: R(-160 * k, 0, 10 + 30 * k), armR: R(-160 * k, 0, -10 - 30 * k), forearmL: R(-20), forearmR: R(-20),
        legL: R(-40 * j - 30 * dobra, 0, 6), legR: R(-30 * j - 30 * dobra, 0, -6), shinL: R(70 * j + 55 * dobra), shinR: R(55 * j + 55 * dobra),
        spine: R(-10 * k + 12 * dobra, 0, 0), head: R(-12 * k, 0, 0),
        hipsPos: R(0, 0.35 * j, 0), // o chão é ajustado sozinho: só o pulo sobe
        face: { eyeOpen: 1.5, mouthOpen: 1, browRaise: 1.3, smile: -0.2 },
      };
    },
  });
  sit('escovar_dentes', {
    description: 'Escovar os dentes: mão na boca indo de um lado para o outro, boca aberta em sorriso. Repete (segure "escova").',
    loop: true, duration: 0.4, affects: ['torso', 'head', 'arms', 'face'],
    pose(ph) {
      const s = Math.sin(ph * TAU);
      return {
        armR: R(-66, 0, 52 + 5 * s), forearmR: R(-100), handR: R(0, 0, 20 * s), armL: R(-5, 0, 8), forearmL: R(-10),
        head: R(-3, 0, 0),
        face: { mouthOpen: 0.35, mouthWide: 0.8, smile: 0.3, eyeOpen: 0.8 },
      };
    },
  });
  sit('tacada_sinuca', {
    description: 'Tacada de sinuca: debruçado na mesa, mira indo e voltando com o taco e dá a tacada no fim. Uma vez só (segure "taco").',
    loop: false, duration: 2, affects: TUDO,
    pose(ph) {
      const c = ph < 0.75 ? Math.sin((ph / 0.75) * TAU * 1.5) * 0.5 : 0.5 * Math.sin(TAU * 1.5) + smooth((ph - 0.75) / 0.25) * 1.2;
      return {
        spine: R(45, 0, 0), chest: R(10, 0, 0), head: R(-28, 0, 0),
        legL: R(-22, 0, 6), shinL: R(15), legR: R(10, 0, -6), shinR: R(5),
        armL: R(-118, 0, -12), forearmL: R(-12), armR: R(8, 0, 4), forearmR: R(-70 - 28 * c),
        hipsPos: R(0, 0, -0.05),
        face: { browTilt: -0.6, eyeOpen: 0.7, mouthOpen: 0.05 },
      };
    },
  });
  sit('jogar_fliperama', {
    description: 'Jogar fliperama ou videogame em pé: uma mão mexe o joystick, a outra aperta os botões sem parar, corpo balançando. Repete.',
    loop: true, duration: 0.5, affects: TUDO,
    pose(ph) {
      const s = Math.sin(ph * TAU); const b = Math.abs(Math.sin(ph * TAU * 2));
      return {
        armL: R(-38 + 6 * s, 0, 4), forearmL: R(-55 + 8 * s), armR: R(-38, 0, -4), forearmR: R(-55 + 12 * b),
        spine: R(10, 0, 3 * s), head: R(10, 0, -3 * s),
        hipsPos: R(0.015 * s, 0, 0),
        face: { eyeOpen: 1.25, browTilt: -0.4, mouthOpen: 0.2 + 0.2 * b, smile: 0.3 },
      };
    },
  });

  // ---- V7.1: mais situações do dia a dia (animações do mascote): lavar louça, trocar lâmpada, apertar cano,
  // assoprar velas, abrir presente, cochilar no sofá, procurar as chaves, passar roupa, pendurar roupa e
  // esfregar as mãos de frio. Mesmo grupo "situacoes". Os clips em loop usam só a fase (fecham o ciclo
  // sem salto) e nenhum mexe o quadril para os lados: os pés ficam cravados.
  // Joelho que mantém o pé embaixo do quadril: para a coxa a graus à frente, a canela dobra o bastante
  // para o tornozelo não sair do lugar em z (o chão é ajustado sozinho em y).
  const joelho = (a) => { const r = (a * Math.PI) / 180; return a + (Math.asin(Math.min(1, (DIMS.thigh / DIMS.shin) * Math.sin(r))) * 180) / Math.PI; };
  // pernas paradas e levemente dobradas (a = graus da coxa)
  const dobrado = (a, abre = 5) => ({ legL: R(-a, 0, abre), legR: R(-a, 0, -abre), shinL: R(joelho(a)), shinR: R(joelho(a)) });
  // quadros-chave: lista [[fase, pose], ...] em ordem; junta ausente num quadro vale repouso; transição suave
  const quadros = (ph, lista) => {
    let i = 1; while (i < lista.length - 1 && ph > lista[i][0]) i++;
    const [p0, a] = lista[i - 1]; const [p1, b] = lista[i];
    const k = smooth(clamp01((ph - p0) / (p1 - p0 || 1)));
    const out = {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) { const va = a[key] || [0, 0, 0]; const vb = b[key] || [0, 0, 0]; out[key] = va.map((x, j) => x + (vb[j] - x) * k); }
    return out;
  };
  const mistura = (a, b, k) => a.map((x, j) => x + (b[j] - x) * k);
  // janela suave: 0 fora de [a, d], sobe de a até b, fica em 1 até c e desce até d
  const janela = (ph, a, b, c, d) => smooth(clamp01((ph - a) / (b - a))) * (1 - smooth(clamp01((ph - c) / (d - c))));

  sit('lavar_louca', {
    description: 'Lavar louça na pia: a mão direita segura o prato e a esquerda esfrega em círculos, cabeça baixa olhando a pia. Repete (segure "prato"; combina com "pia").',
    loop: true, duration: 1.1, affects: ['torso', 'head', 'arms', 'face'],
    pose(ph) {
      const s = Math.sin(ph * TAU); const c = Math.cos(ph * TAU);
      return {
        armR: R(-36, 0, 12), forearmR: R(-62, 12 * s, 0), handR: R(8 * c, 0, 0),
        armL: R(-40 + 10 * s, -35, -25 + 8 * c), forearmL: R(-60 + 14 * c, 0, 0), handL: R(12 * s, 0, 0),
        spine: R(14, 0, 0), chest: R(4, 4 * s, 0), head: R(20, 0, 0),
        face: { smile: 0.15, eyeOpen: 0.85, look: [0, -0.6], mouthOpen: 0.05 },
      };
    },
  });
  sit('trocar_lampada', {
    description: 'Trocar lâmpada no teto: os dois braços para cima, a mão direita gira a lâmpada (vai girando e volta para pegar de novo), a esquerda firma, cabeça olhando para cima. Repete (combina com "lampada" e "escada_dobravel").',
    loop: true, duration: 1, affects: ['torso', 'head', 'arms', 'face'],
    pose(ph) {
      // gira devagar segurando (0..0.6) e volta rápido para pegar de novo (0.6..1)
      const g = ph < 0.6 ? smooth(ph / 0.6) : 1 - smooth((ph - 0.6) / 0.4);
      return {
        armR: R(-150, 0, 8 - 6 * g), forearmR: R(-16, -35 + 70 * g, 0), handR: R(0, -40 + 80 * g, 10 * g),
        armL: R(-138, 0, -10), forearmL: R(-34), handL: R(-10, 0, 0),
        spine: R(-3, 0, 0), chest: R(-3, 0, 0), head: R(-36, 0, 0),
        face: { look: [0, 0.9], browRaise: 0.5, eyeOpen: 1.05, mouthOpen: 0.1, smile: 0.1, browTilt: -0.2 },
      };
    },
  });
  sit('apertar_cano', {
    description: 'Apertar um cano com a chave inglesa: as duas mãos no cabo, recua um pouco, puxa com força para baixo com o corpo junto e volta para pegar de novo. Repete (segure "chave_inglesa"; combina com canos e "pia").',
    loop: true, duration: 1.2, affects: TUDO,
    pose(ph) {
      // antecipação (sobe um pouco), força para baixo, segura, volta
      const f = ph < 0.12 ? -0.15 * smooth(ph / 0.12) : ph < 0.55 ? -0.15 + 1.15 * smooth((ph - 0.12) / 0.43) : ph < 0.68 ? 1 : 1 - smooth((ph - 0.68) / 0.32);
      return {
        armR: R(-58 + 26 * f, 10, 10), forearmR: R(-78 + 38 * f), handR: R(0, 0, -10 * f),
        armL: R(-52 + 24 * f, -25, -28), forearmL: R(-72 + 32 * f),
        spine: R(18 + 10 * f, 0, 0), chest: R(5 + 4 * f, 0, 0), head: R(12 + 4 * f, 0, 0),
        ...dobrado(16 + 8 * f),
        face: { browTilt: -0.6, smile: -0.4, mouthOpen: 0.15 + 0.35 * Math.max(0, f), eyeOpen: 0.95 - 0.4 * Math.max(0, f), sweat: 0.5 },
      };
    },
  });
  sit('assoprar_velas', {
    description: 'Assoprar as velas do bolo: chega perto, enche o peito, assopra forte inclinado para a frente e volta sorrindo com as mãos juntas. Uma vez só (combina com "bolo" numa mesa).',
    loop: false, duration: 2.4, affects: ['torso', 'head', 'arms', 'face'],
    pose(ph) {
      const chega = janela(ph, 0, 0.15, 0.3, 0.4) * 0.5; // aproxima e recua para puxar o ar
      const enche = janela(ph, 0.15, 0.35, 0.42, 0.5); // puxa o ar: peito sobe, ombros sobem
      const sopra = janela(ph, 0.42, 0.52, 0.72, 0.86); // assopra inclinado
      const feliz = smooth(clamp01((ph - 0.74) / 0.18)); // assenta sorrindo
      const inclina = chega + sopra;
      const mao = (lado) => {
        const z = lado === 'L' ? -1 : 1;
        return mistura([-30 - 10 * enche, 0, z * (6 - 10 * enche)], [-40, z * 22, z * 25], feliz); // no fim: mãos juntas no peito
      };
      return {
        spine: R(-8 * enche + 26 * inclina, 0, 0), chest: R(-8 * enche + 6 * inclina, 0, 0), head: R(-6 * enche - 4 * inclina - 4 * feliz, 0, 0),
        armL: R(...mao('L')), armR: R(...mao('R')), forearmL: R(-22 - 58 * feliz), forearmR: R(-22 - 58 * feliz),
        face: {
          mouthOpen: 0.3 * enche + 0.45 * sopra + 0.35 * feliz, mouthWide: 1 - 0.7 * sopra - 0.2 * enche,
          eyeOpen: 1 + 0.2 * enche - 0.45 * sopra, smile: 0.2 - 0.3 * sopra + 0.7 * feliz, browRaise: 0.4 * enche + 0.4 * feliz,
        },
      };
    },
  });
  sit('abrir_presente', {
    description: 'Abrir um presente: pega a caixa no peito, chacoalha perto da orelha, curioso, puxa a tampa/fita com a outra mão e levanta a caixa comemorando. Uma vez só (segure "pacote" ou "caixa").',
    loop: false, duration: 2.8, affects: ['torso', 'head', 'arms', 'face'],
    pose(ph) {
      const pega = smooth(clamp01(ph / 0.15));
      const orelha = janela(ph, 0.18, 0.28, 0.42, 0.5);
      const chacoalha = orelha * Math.sin(ph * TAU * 16) * 6;
      const abre = janela(ph, 0.5, 0.58, 0.64, 0.72);
      const feliz = smooth(clamp01((ph - 0.68) / 0.14));
      let armR = mistura([0, 0, -4], [-45, 15, 20], pega); let forearmR = mistura([-6, 0, 0], [-85, 0, 0], pega);
      armR = mistura(armR, [-92 + chacoalha, 0, -12], orelha); forearmR = mistura(forearmR, [-118 + chacoalha, 0, 0], orelha);
      armR = mistura(armR, [-150, 0, -16], feliz); forearmR = mistura(forearmR, [-22, 0, 0], feliz);
      let armL = mistura([0, 0, 4], [-45, -15, -20], pega); let forearmL = mistura([-6, 0, 0], [-85, 0, 0], pega);
      armL = mistura(armL, [-62, 0, -18], orelha); forearmL = mistura(forearmL, [-100, 0, 0], orelha);
      armL = mistura(armL, [-112, 0, 22], abre); forearmL = mistura(forearmL, [-30, 0, 0], abre);
      armL = mistura(armL, [-138, 0, 34], feliz); forearmL = mistura(forearmL, [-18, 0, 0], feliz);
      return {
        armR: R(...armR), forearmR: R(...forearmR), armL: R(...armL), forearmL: R(...forearmL),
        spine: R(6 * pega * (1 - feliz) - 6 * feliz, 0, 4 * orelha), chest: R(0, -8 * orelha, 0), head: R(8 * pega * (1 - orelha) * (1 - feliz) - 8 * feliz, -10 * orelha, 14 * orelha),
        face: {
          smile: 0.35 + 0.65 * feliz, eyeOpen: 1 + 0.15 * orelha + 0.3 * abre, browRaise: 0.5 * orelha + 0.6 * abre + 0.5 * feliz,
          mouthOpen: 0.1 + 0.45 * abre + 0.5 * feliz, look: [-0.6 * orelha, 0.2 * feliz],
        },
      };
    },
  });
  sit('cochilar_sofa', {
    description: 'Cochilar sentado (sofá, cadeira, ônibus): a cabeça vai caindo devagar com os olhos fechando, dá um tranco para cima, acorda assustado e começa de novo. Repete (combina com "sofa"; ajuste seatHeight).',
    loop: true, duration: 4, affects: TUDO, grounded: false,
    params: { seatHeight: { default: 0.34, description: 'Altura do assento (m)' } },
    pose(ph, t, p) {
      // d: 0 acordado → 1 cabeça caída; o tranco passa do ponto (-0.25) e volta
      const d = ph < 0.7 ? smooth(ph / 0.7) : ph < 0.76 ? 1 - 1.25 * smooth((ph - 0.7) / 0.06) : -0.25 + 0.25 * smooth((ph - 0.76) / 0.24);
      const susto = Math.max(0, -d) * 4; // 0..1 no tranco
      return {
        legL: R(-90, 0, 6), legR: R(-90, 0, -6), shinL: R(82), shinR: R(82),
        hipsPos: R(0, p.seatHeight + 0.045 - HIP_HEIGHT, 0),
        spine: R(-10 + 6 * d, 0, 0), chest: R(-4 + 8 * d, 0, 0), head: R(4 + 42 * d, 0, 10 * Math.max(0, d)),
        armL: R(-24 - 8 * susto, 0, -6), armR: R(-24 - 8 * susto, 0, 6), forearmL: R(-66 - 14 * susto), forearmR: R(-66 - 14 * susto),
        face: {
          eyeOpen: d >= 0 ? Math.max(0.05, 0.45 - 0.45 * d) : 0.45 + 3 * -d, mouthOpen: 0.3 * Math.max(0, d) + 0.3 * susto,
          browRaise: 1.2 * susto - 0.2 * Math.max(0, d), smile: 0.1 - 0.3 * susto,
        },
      };
    },
  });
  sit('procurar_chaves', {
    description: 'Procurar as chaves nos bolsos: bate nos bolsos da frente, no do peito, nos de trás e abre os braços "cadê?", olhando em volta, preocupado. Repete (no fim, troque por um clip segurando "chave").',
    loop: true, duration: 2.6, affects: ['torso', 'head', 'arms', 'face'],
    pose(ph) {
      const repouso = { armL: R(0, 0, 4), armR: R(0, 0, -4), forearmL: R(-6), forearmR: R(-6), spine: R(2, 0, 0), head: R(4, 0, 0) };
      // mãos: bolsos da frente (na frente da coxa), bolso do peito (mão direita no peito) e bolsos de trás
      const frente = { armL: R(-8, 0, -4), armR: R(-8, 0, 4), forearmL: R(-30), forearmR: R(-30), spine: R(10, 0, 0), head: R(26, 0, 0) };
      const peito = { armL: R(30, 0, -8), armR: R(-25, 45, 25), forearmL: R(-25), forearmR: R(-110), spine: R(4, -10, 0), head: R(22, -10, 0) };
      const tras = { armL: R(30, 0, -8), armR: R(30, 0, 8), forearmL: R(-25), forearmR: R(-25), spine: R(4, 10, 0), head: R(14, 18, 0) };
      const cade = { armL: R(-22, 0, 30), armR: R(-22, 0, -30), forearmL: R(-72), forearmR: R(-72), spine: R(-2, 0, 0), head: R(-4, 0, 0) };
      const corpo = quadros(ph, [[0, repouso], [0.08, frente], [0.26, frente], [0.34, peito], [0.48, peito], [0.56, tras], [0.7, tras], [0.78, cade], [0.92, cade], [1, repouso]]);
      // tapinhas nos bolsos (antebraços) e cabeça olhando em volta no "cadê?"
      const bate = (janela(ph, 0.06, 0.1, 0.24, 0.28) + janela(ph, 0.32, 0.36, 0.46, 0.5) + janela(ph, 0.54, 0.58, 0.68, 0.72)) * Math.sin(ph * TAU * 12) * 10;
      const olha = janela(ph, 0.76, 0.8, 0.9, 0.96) * Math.sin(((ph - 0.76) / 0.2) * TAU) * 28;
      corpo.forearmL = R(corpo.forearmL[0] + bate, 0, 0); corpo.forearmR = R(corpo.forearmR[0] - bate, 0, 0);
      corpo.head = R(corpo.head[0], corpo.head[1] + olha, corpo.head[2]);
      const cadeK = janela(ph, 0.72, 0.78, 0.92, 1);
      return { ...corpo, face: { smile: -0.4, browTilt: -0.7, browRaise: 0.3 + 0.5 * cadeK, mouthOpen: 0.08 + 0.3 * cadeK, eyeOpen: 1.05, look: [olha / 40, -0.5 * (1 - cadeK)] } };
    },
  });
  sit('passar_roupa', {
    description: 'Passar roupa: a mão direita empurra o ferro para a frente e volta, a esquerda alisa o pano na tábua, corpo acompanhando, cabeça baixa. Repete (combina com "ferro_passar").',
    loop: true, duration: 1.2, affects: ['torso', 'head', 'arms', 'face'],
    pose(ph) {
      const s = Math.sin(ph * TAU); const c = Math.cos(ph * TAU);
      return {
        armR: R(-40 - 16 * s, 0, 8), forearmR: R(-48 + 22 * s), handR: R(10 - 10 * s, 0, 0),
        armL: R(-38, 0, -8 + 4 * c), forearmL: R(-46), handL: R(18, 0, 0),
        spine: R(12 + 6 * s, 0, 0), chest: R(2, -4 * s, 0), head: R(22, 0, 0),
        face: { smile: 0.15, eyeOpen: 0.85, look: [0, -0.6] },
      };
    },
  });
  sit('pendurar_roupa', {
    description: 'Pendurar roupa no varal: abaixa até o cesto, pega a peça, levanta, estica os braços até o varal, prende e abaixa de novo. Repete (combina com "varal" e "cesto_roupa").',
    loop: true, duration: 3, affects: TUDO,
    pose(ph) {
      const baixo = { ...dobrado(32), spine: R(52, 0, 0), chest: R(8, 0, 0), head: R(14, 0, 0), armL: R(-62, 0, -10), armR: R(-62, 0, 10), forearmL: R(-12), forearmR: R(-12) };
      const peito = { ...dobrado(4), spine: R(4, 0, 0), head: R(-6, 0, 0), armL: R(-46, 0, -12), armR: R(-46, 0, 12), forearmL: R(-80), forearmR: R(-80) };
      const antes = { ...dobrado(8), spine: R(6, 0, 0), head: R(-12, 0, 0), armL: R(-60, 0, -12), armR: R(-60, 0, 12), forearmL: R(-90), forearmR: R(-90) };
      const varal = { ...dobrado(0), spine: R(-3, 0, 0), chest: R(-3, 0, 0), head: R(-26, 0, 0), armL: R(-148, 0, -10), armR: R(-148, 0, 10), forearmL: R(-16), forearmR: R(-16) };
      const corpo = quadros(ph, [[0, baixo], [0.12, baixo], [0.34, peito], [0.42, antes], [0.54, varal], [0.72, varal], [0.86, peito], [1, baixo]]);
      const prende = janela(ph, 0.56, 0.6, 0.68, 0.72) * Math.sin(ph * TAU * 10) * 10;
      corpo.forearmL = R(corpo.forearmL[0] + prende, 0, 0); corpo.forearmR = R(corpo.forearmR[0] - prende, 0, 0);
      const alto = janela(ph, 0.42, 0.54, 0.72, 0.86);
      return { ...corpo, face: { smile: 0.3, eyeOpen: 1, look: [0, 0.8 * alto - 0.5 * (1 - alto)] } };
    },
  });
  sit('esfregar_maos_frio', {
    description: 'Esfregar as mãos de frio: mãos juntas na frente do peito esfregando rápido, encolhido, e de vez em quando leva as mãos à boca e assopra. Repete (diferente de "tremer_frio", que abraça o corpo).',
    loop: true, duration: 1.8, affects: TUDO,
    pose(ph) {
      const sopra = janela(ph, 0.6, 0.7, 0.88, 0.98);
      const esfrega = Math.sin(ph * TAU * 5) * (1 - sopra) * 12;
      const pula = Math.abs(Math.sin(ph * TAU * 5)) * (1 - sopra);
      return {
        armL: R(-34 - 31 * sopra, -30 - 10 * sopra, -25), armR: R(-34 - 31 * sopra, 30 + 10 * sopra, 25),
        forearmL: R(-95 - 25 * sopra + esfrega), forearmR: R(-95 - 25 * sopra - esfrega), handL: R(0, 0, -8), handR: R(0, 0, 8),
        spine: R(8, 0, 0), chest: R(6, 0, 0), head: R(8 + 10 * sopra, 0, 0),
        ...dobrado(6 + 4 * pula, 4),
        face: { browTilt: -0.6, smile: -0.2, eyeOpen: 0.7 - 0.3 * sopra, mouthOpen: 0.08 + 0.32 * sopra, mouthWide: 1 - 0.6 * sopra },
      };
    },
  });
}

export const REACOES_CLIPS = ['levar_choque', 'afundar', 'cair_de_costas', 'ser_lancado', 'soterrado', 'escorregar', 'tonto'];
export const SITUACOES_CLIPS = ['desentupir', 'tampar_nariz', 'espiar_dentro', 'carregar_balde', 'segurar_vazamento', 'tropecar', 'pular_susto', 'escovar_dentes', 'tacada_sinuca', 'jogar_fliperama'];
// V7.1: mais 10 situações do dia a dia (mesmo grupo "situacoes")
export const SITUACOES_V71_CLIPS = ['lavar_louca', 'trocar_lampada', 'apertar_cano', 'assoprar_velas', 'abrir_presente', 'cochilar_sofa', 'procurar_chaves', 'passar_roupa', 'pendurar_roupa', 'esfregar_maos_frio'];
