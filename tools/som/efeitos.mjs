// Biblioteca de efeitos sonoros sintetizados (sem direitos autorais). V3: identidade sonora limpa e divertida.
// Timbres suaves (marimba, sinos, harpa, "pops" de seno) — nada de ondas serrilhadas graves nem ruído cru.
// Cada efeito aceita uma VARIAÇÃO (0, 1, 2): muda levemente notas e tempos para não ficar repetitivo.
// Uso: EFEITOS.erro(1) → Float32Array mono · lista: EFEITOS_NOMES

import { novo, tom, ruido, nota, normalizar, rng } from './sintetizador.mjs';

const E = {};
export const EFEITOS = E;

// ---------- instrumentos ----------
const marimba = (b, t, n, vol = 0.5, dur = 0.05) => { tom(b, t, dur, { freq: nota(n), vol, a: 0.002, d: 0.35, s: 0, r: 0.25, harm: [0, 0.18] }); tom(b, t, 0.02, { freq: nota(n) * 4, vol: vol * 0.12, a: 0.001, d: 0.06, s: 0, r: 0.03 }); };
const sinoSuave = (b, t, n, vol = 0.4, dec = 1.2) => { for (const [k, v] of [[1, 1], [2.0, 0.35], [3.01, 0.15], [4.2, 0.06]]) tom(b, t, 0.03, { freq: nota(n) * k, vol: vol * v, a: 0.003, d: dec / k ** 0.5, s: 0, r: 0.2 }); };
const harpa = (b, t, n, vol = 0.35) => tom(b, t, 0.03, { freq: nota(n), onda: 'triangulo', vol, a: 0.002, d: 0.6, s: 0, r: 0.3, harm: [0.2] });
const brilhos = (b, t0, n, dur, vol = 0.16, semente = 1, base = 2200, faixa = 2400) => { const r = rng(semente); for (let i = 0; i < n; i++) tom(b, t0 + (i / n) * dur + r() * 0.02, 0.02, { freq: base + r() * faixa, vol: vol * (0.6 + r() * 0.4), a: 0.001, d: 0.22, s: 0, r: 0.08 }); };
const sopro = (b, t, dur, { ini = 500, fim = 2500, vol = 0.5, semente = 3 } = {}) => ruido(b, t, dur, { vol, cutIni: ini, cutFim: fim, passaAlta: 180, a: dur * 0.45, d: dur * 0.2, s: 0.5, r: dur * 0.5, semente });
const V = (v, lista) => lista[((v | 0) % lista.length + lista.length) % lista.length];

// ---------- transições e movimento ----------
E.whoosh = (v = 0) => { const b = novo(0.6); sopro(b, 0, 0.36, { ini: V(v, [380, 450, 320]), fim: V(v, [3200, 2800, 3600]), vol: 0.7, semente: 3 + v }); return normalizar(b, 0.55); };
E.whoosh_curto = (v = 0) => { const b = novo(0.32); sopro(b, 0, 0.17, { ini: 900, fim: V(v, [4200, 3800, 4600]), vol: 0.7, semente: 5 + v }); return normalizar(b, 0.4); };
E.transicao = E.whoosh;
E.movimento = (v = 0) => { const b = novo(0.4); sopro(b, 0, 0.22, { ini: 300, fim: V(v, [1400, 1700, 1200]), vol: 0.6, semente: 9 + v }); tom(b, 0.02, 0.15, { freq: V(v, [180, 200, 160]), freqFim: 260, vol: 0.08, a: 0.04, d: 0.08, s: 0.3, r: 0.08 }); return normalizar(b, 0.35); };

// ---------- aparecer / sumir / crescer ----------
E.pop = (v = 0) => { const b = novo(0.2); tom(b, 0, 0.06, { freq: V(v, [720, 820, 650]), freqFim: V(v, [300, 340, 280]), vol: 0.7, a: 0.002, d: 0.05, s: 0.15, r: 0.05 }); return normalizar(b, 0.45); };
E.aparece = (v = 0) => { const b = novo(0.3); tom(b, 0, 0.07, { freq: V(v, [520, 600, 470]), freqFim: V(v, [1250, 1400, 1150]), vol: 0.6, a: 0.003, d: 0.06, s: 0.2, r: 0.06 }); tom(b, 0.05, 0.03, { freq: V(v, [1568, 1760, 1397]), vol: 0.15, a: 0.002, d: 0.15, s: 0, r: 0.05 }); return normalizar(b, 0.42); };
E.desaparece = (v = 0) => { const b = novo(0.35); tom(b, 0, 0.12, { freq: V(v, [1100, 1250, 980]), freqFim: V(v, [420, 470, 380]), vol: 0.5, a: 0.003, d: 0.1, s: 0.2, r: 0.08 }); sopro(b, 0.02, 0.12, { ini: 2500, fim: 900, vol: 0.18, semente: 31 + v }); return normalizar(b, 0.35); };
E.crescimento = (v = 0) => { const b = novo(1.3); tom(b, 0, 0.9, { freq: V(v, [262, 294, 247]), freqFim: V(v, [784, 880, 740]), onda: 'triangulo', vol: 0.25, a: 0.15, d: 0.2, s: 0.7, r: 0.25 }); brilhos(b, 0.2, 10, 0.8, 0.12, 40 + v, 1800, 2600); return normalizar(b, 0.4); };

// ---------- respostas: erro, acerto, descoberta, atenção, destaque, conclusão ----------
// erro: "bô-bôu" de marimba descendo, curto e engraçado, com um "tum" abafado (sem chiado)
E.erro = (v = 0) => {
  const b = novo(0.9);
  const [n1, n2] = V(v, [[76, 72], [74, 69], [77, 73]]);
  marimba(b, 0, n1, 0.5);
  tom(b, 0.17, 0.22, { freq: nota(n2), freqFim: nota(n2 - 1.4), vol: 0.45, a: 0.003, d: 0.2, s: 0.35, r: 0.25, harm: [0, 0.15] });
  tom(b, 0.17, 0.12, { freq: 150, freqFim: 110, vol: 0.25, a: 0.004, d: 0.1, s: 0, r: 0.06 });
  return normalizar(b, 0.5);
};
E.falha = E.erro;
// "não": dois toques graves e abafados (usado no ícone X / proibido)
E.buzz = (v = 0) => { const b = novo(0.5); const n = V(v, [55, 57, 53]); marimba(b, 0, n, 0.55, 0.06); marimba(b, 0.13, n, 0.45, 0.06); tom(b, 0, 0.2, { freq: nota(n - 12), vol: 0.18, a: 0.004, d: 0.15, s: 0, r: 0.1 }); return normalizar(b, 0.45); };
E.nao = E.buzz;
E.acerto = (v = 0) => { const b = novo(1.1); const ns = V(v, [[72, 76, 79], [74, 78, 81], [71, 76, 79]]); ns.forEach((n, i) => marimba(b, i * 0.075, n + 12, 0.45)); sinoSuave(b, 0.22, ns[2] + 12, 0.22, 0.9); brilhos(b, 0.2, 6, 0.4, 0.1, 50 + v); return normalizar(b, 0.55); };
E.sucesso = E.acerto;
E.descoberta = (v = 0) => { const b = novo(1.4); const escala = V(v, [[60, 62, 64, 67, 69, 72, 74, 76], [62, 64, 66, 69, 71, 74, 76, 78], [57, 60, 62, 64, 67, 69, 72, 74]]); escala.forEach((n, i) => harpa(b, i * 0.045, n + 12, 0.25 + i * 0.02)); brilhos(b, 0.35, 10, 0.7, 0.12, 60 + v, 2600, 2600); sinoSuave(b, 0.38, escala[7] + 12, 0.15, 1.0); return normalizar(b, 0.5); };
E.uau = E.descoberta;
E.atencao = (v = 0) => { const b = novo(0.7); const n = V(v, [81, 79, 83]); sinoSuave(b, 0, n, 0.35, 0.5); sinoSuave(b, 0.16, n, 0.25, 0.5); return normalizar(b, 0.3); };
E.destaque = (v = 0) => { const b = novo(0.9); const [a, c] = V(v, [[67, 72], [69, 74], [65, 72]]); marimba(b, 0, a + 12, 0.4); marimba(b, 0.12, c + 12, 0.5); sinoSuave(b, 0.12, c + 24, 0.12, 0.7); return normalizar(b, 0.45); };
E.info = E.destaque;
E.conclusao = (v = 0) => {
  const b = novo(1.8); const base = V(v, [60, 62, 58]);
  [0, 4, 7, 12].forEach((i, k) => marimba(b, k * 0.1, base + i + 12, 0.45));
  for (const i of [0, 4, 7, 12]) tom(b, 0.42, 0.6, { freq: nota(base + i + 12), onda: 'triangulo', vol: 0.09, a: 0.02, d: 0.3, s: 0.5, r: 0.6 });
  sinoSuave(b, 0.42, base + 24, 0.25, 1.3); brilhos(b, 0.45, 12, 0.8, 0.1, 70 + v);
  return normalizar(b, 0.6);
};
E.vitoria = E.conclusao;

// ---------- pequenos ----------
E.clique = (v = 0) => { const b = novo(0.06); ruido(b, 0, 0.006, { vol: 0.6, cutIni: 5000, passaAlta: 800, a: 0.0005, d: 0.004, s: 0.1, r: 0.008, semente: 7 + v }); tom(b, 0, 0.015, { freq: V(v, [1900, 2100, 1750]), vol: 0.4, a: 0.0005, d: 0.012, s: 0, r: 0.01 }); return normalizar(b, 0.4); };
E.tique = (v = 0) => { const b = novo(0.06); tom(b, 0, 0.012, { freq: V(v, [2400, 2600, 2250]), vol: 0.5, a: 0.0005, d: 0.02, s: 0, r: 0.015 }); return normalizar(b, 0.28); };
E.ding = (v = 0) => { const b = novo(1.2); sinoSuave(b, 0, V(v, [88, 86, 90]), 0.45, 0.9); return normalizar(b, 0.45); };
E.notificacao = (v = 0) => { const b = novo(0.7); const [x, y] = V(v, [[81, 88], [79, 86], [83, 88]]); marimba(b, 0, x, 0.4); marimba(b, 0.11, y, 0.4); return normalizar(b, 0.4); };
E.brilho = (v = 0) => { const b = novo(1.0); brilhos(b, 0, 9, 0.5, 0.22, 4 + v, 2000, 2400); return normalizar(b, 0.38); };
E.boing = (v = 0) => { const b = novo(0.6); tom(b, 0, 0.42, { freq: V(v, [190, 170, 210]), freqFim: V(v, [520, 480, 560]), vol: 0.55, a: 0.003, d: 0.1, s: 0.55, r: 0.12, vibrato: 0.1, vibFreq: 16 }); return normalizar(b, 0.45); };
E.surpresa = (v = 0) => { const b = novo(0.7); tom(b, 0, 0.32, { freq: nota(V(v, [64, 62, 65])), freqFim: nota(V(v, [76, 74, 77])), onda: 'triangulo', vol: 0.4, a: 0.01, d: 0.1, s: 0.6, r: 0.18 }); sinoSuave(b, 0.3, V(v, [88, 86, 89]), 0.15, 0.5); return normalizar(b, 0.4); };
E.risada = (v = 0) => { const b = novo(1.0); for (let i = 0; i < 5; i++) marimba(b, i * 0.11, V(v, [79, 81, 77]) - (i % 2) * 3 - i, 0.35); return normalizar(b, 0.38); };
E.bolha = (v = 0) => { const b = novo(0.15); tom(b, 0, 0.05, { freq: V(v, [420, 480, 380]), freqFim: V(v, [1300, 1500, 1200]), vol: 0.45, a: 0.002, d: 0.04, s: 0.3, r: 0.03 }); return normalizar(b, 0.32); };
E.sino = (v = 0) => { const b = novo(2.2); sinoSuave(b, 0, V(v, [72, 74, 70]), 0.6, 1.8); return normalizar(b, 0.5); };
E.dinheiro = (v = 0) => { const b = novo(1.0); ruido(b, 0, 0.015, { vol: 0.5, cutIni: 5000, passaAlta: 1500, semente: 63 + v }); sinoSuave(b, 0.05, V(v, [96, 98, 95]), 0.4, 0.6); sinoSuave(b, 0.13, V(v, [100, 101, 99]), 0.3, 0.6); return normalizar(b, 0.45); };
E.camera = (v = 0) => { const b = novo(0.25); ruido(b, 0, 0.015, { vol: 0.8, cutIni: 6000, passaAlta: 900, a: 0.0005, d: 0.01, s: 0.3, r: 0.02, semente: 61 + v }); ruido(b, 0.07, 0.025, { vol: 0.6, cutIni: 4000, passaAlta: 700, a: 0.0005, d: 0.02, s: 0.3, r: 0.03, semente: 62 + v }); return normalizar(b, 0.4); };

// ---------- impactos (graves e arredondados) ----------
E.impacto = (v = 0) => { const b = novo(0.6); tom(b, 0, 0.3, { freq: V(v, [105, 95, 115]), freqFim: 45, vol: 1, a: 0.002, d: 0.2, s: 0.25, r: 0.2 }); ruido(b, 0, 0.08, { vol: 0.35, cutIni: 1800, cutFim: 300, a: 0.001, d: 0.06, s: 0.2, r: 0.08, semente: 7 + v }); return normalizar(b, 0.75); };
E.boom = (v = 0) => { const b = novo(1.4); tom(b, 0, 0.8, { freq: 68, freqFim: 32, vol: 1, a: 0.004, d: 0.45, s: 0.35, r: 0.5 }); ruido(b, 0, 0.5, { vol: 0.45, cutIni: 1200, cutFim: 120, a: 0.003, d: 0.3, s: 0.25, r: 0.4, semente: 5 + v }); return normalizar(b, 0.75); };
E.explosao = (v = 0) => { const b = novo(1.8); ruido(b, 0, 1.0, { vol: 0.8, cutIni: 3500, cutFim: 150, a: 0.003, d: 0.35, s: 0.35, r: 0.6, semente: 9 + v }); tom(b, 0, 0.7, { freq: 60, freqFim: 28, vol: 0.9, a: 0.003, d: 0.35, s: 0.35, r: 0.45 }); return normalizar(b, 0.8); };
E.martelo = (v = 0) => { const b = novo(0.35); ruido(b, 0, 0.02, { vol: 0.7, cutIni: 4500, passaAlta: 600, a: 0.0005, d: 0.02, s: 0.2, r: 0.03, semente: 11 + v }); tom(b, 0, 0.02, { freq: V(v, [1500, 1650, 1400]), vol: 0.35, a: 0.0005, d: 0.18, s: 0, r: 0.1, harm: [0.4, 0.2] }); tom(b, 0, 0.05, { freq: 140, freqFim: 70, vol: 0.5, a: 0.001, d: 0.08, s: 0, r: 0.05 }); return normalizar(b, 0.5); };
E.passo = (v = 0) => { const b = novo(0.15); ruido(b, 0, 0.035, { vol: 0.8, cutIni: 700, cutFim: 250, a: 0.002, d: 0.03, s: 0.2, r: 0.05, semente: 13 + v }); return normalizar(b, 0.28); };
E.digitacao = (v = 0) => { const b = novo(1.2); const r = rng(6 + v); for (let i = 0; i < 12; i++) ruido(b, i * 0.09 + r() * 0.03, 0.005, { vol: 0.7, cutIni: 4500, passaAlta: 900, a: 0.0005, d: 0.004, s: 0.1, r: 0.01, semente: i + 20 }); return normalizar(b, 0.3); };

// ---------- ambientes em loop (suaves) ----------
E.motor = () => { const b = novo(2); tom(b, 0, 2, { freq: 46, onda: 'triangulo', vol: 0.5, a: 0.05, d: 0.1, s: 1, r: 0.01, vibrato: 0.04, vibFreq: 9 }); tom(b, 0, 2, { freq: 92, vol: 0.15, a: 0.05, d: 0.1, s: 1, r: 0.01, vibrato: 0.04, vibFreq: 9 }); ruido(b, 0, 2, { vol: 0.2, cutIni: 260, a: 0.05, d: 0.1, s: 1, r: 0.01, semente: 15 }); return normalizar(b, 0.4); };
E.agua = () => { const b = novo(2); ruido(b, 0, 2, { vol: 0.4, cutIni: 2000, passaAlta: 300, a: 0.1, d: 0.1, s: 1, r: 0.01, semente: 17 }); const r = rng(8); for (let i = 0; i < 16; i++) tom(b, r() * 1.9, 0.04, { freq: 600 + r() * 800, freqFim: 1100 + r() * 1000, vol: 0.1, a: 0.002, d: 0.04, s: 0, r: 0.02 }); return normalizar(b, 0.38); };
E.chuva = () => { const b = novo(2); ruido(b, 0, 2, { vol: 0.5, cutIni: 4500, passaAlta: 1200, a: 0.1, d: 0.1, s: 1, r: 0.01, semente: 19 }); return normalizar(b, 0.28); };
E.vento = () => { const b = novo(2); ruido(b, 0, 1, { vol: 0.6, cutIni: 280, cutFim: 800, a: 0.4, d: 0.2, s: 0.8, r: 0.4, semente: 21 }); ruido(b, 1, 1, { vol: 0.6, cutIni: 800, cutFim: 320, a: 0.2, d: 0.2, s: 0.8, r: 0.0, semente: 22 }); return normalizar(b, 0.3); };
E.fogo = () => { const b = novo(2); ruido(b, 0, 2, { vol: 0.35, cutIni: 1000, a: 0.1, d: 0.1, s: 1, r: 0.01, semente: 23 }); const r = rng(10); for (let i = 0; i < 20; i++) ruido(b, r() * 1.95, 0.004, { vol: 0.5, cutIni: 5000, passaAlta: 1500, a: 0.0005, d: 0.004, s: 0, r: 0.005, semente: 30 + i }); return normalizar(b, 0.32); };
E.aplausos = () => { const b = novo(2.2); const r = rng(12); for (let i = 0; i < 130; i++) ruido(b, r() * 1.8, 0.01, { vol: 0.45 + r() * 0.4, cutIni: 3000 + r() * 2500, passaAlta: 700, a: 0.0005, d: 0.01, s: 0, r: 0.02, semente: 50 + i }); return normalizar(b, 0.4); };
E.zumbido = () => { const b = novo(2); tom(b, 0, 2, { freq: 120, vol: 0.25, a: 0.05, d: 0.05, s: 1, r: 0.01, vibrato: 0.004, vibFreq: 3 }); tom(b, 0, 2, { freq: 240, vol: 0.08, a: 0.05, d: 0.05, s: 1, r: 0.01 }); const r = rng(14); for (let i = 0; i < 10; i++) ruido(b, r() * 1.9, 0.01, { vol: 0.25, cutIni: 6000, passaAlta: 2500, a: 0.001, d: 0.01, s: 0, r: 0.01, semente: 80 + i }); return normalizar(b, 0.25); };
// V6 rebobinar: fita voltando (assobio que sobe e desce rápido + chiado baixo), em loop enquanto o efeito dura
E.rebobinar = () => { const b = novo(2); tom(b, 0, 2, { freq: 1500, onda: 'triangulo', vol: 0.22, a: 0.05, d: 0.05, s: 1, r: 0.01, vibrato: 0.18, vibFreq: 6 }); for (let i = 0; i < 8; i++) tom(b, i * 0.25, 0.16, { freq: 700, freqFim: 2600, vol: 0.16, a: 0.01, d: 0.1, s: 0.4, r: 0.06 }); ruido(b, 0, 2, { vol: 0.12, cutIni: 3000, passaAlta: 900, a: 0.05, d: 0.05, s: 1, r: 0.01, semente: 25 }); return normalizar(b, 0.3); };
E.relogio = () => { const b = novo(2); for (let i = 0; i < 4; i++) tom(b, i * 0.5, 0.01, { freq: i % 2 ? 2300 : 1800, vol: 0.5, a: 0.0005, d: 0.025, s: 0, r: 0.02 }); return normalizar(b, 0.28); };

// V7.4. Grãos com semente fixa. Nenhuma amostra externa.
for(const [id,base,corte,dur] of [
 ['passo_madeira',146,630,.15],['passo_grama',0,3300,.18],['passo_piso',330,1320,.1],
 ['tecido',0,1800,.32],['porta',93,550,.38],['toque',990,3400,.055],['vidro',1520,4750,.18],
 ['metal',649,2700,.14],['plastico',425,1750,.086],['ziper',0,4150,.37]
])E[id]=(v=0)=>{
  const b=novo(dur+.65), n=id==='ziper'?23:1;
  for(let i=0;i<n;i++){
    const t=dur*i/n;
    ruido(b,t,dur/n,{vol:.28,cutIni:corte,cutFim:corte*.35,passaAlta:id==='tecido'?250:90,a:.002,d:dur*.25/n,s:.25,r:.018,semente:71+v*31+i});
    if(n>1)tom(b,t,.004,{freq:860+i*35,vol:.11,a:.001,d:.009,s:0,r:.005});
  }
  if(base)tom(b,0,dur*.35,{freq:base*(1+v*.027),freqFim:base*(id==='porta'?1.72:.91),vol:.31,a:.002,d:.14,s:.24,r:id==='vidro'?.41:.09});
  if(id==='porta')marimba(b,.31,41,.66);
  if(id==='passo_grama')ruido(b,.062,.124,{cutIni:1500,cutFim:3200,vol:.15,semente:83+v});
  if(id==='vidro')sinoSuave(b,.038,91+v,.11,.42);
  return normalizar(b,.35);
};
E.passaros=()=>{
 const b=novo(6);
 for(const t of [.42,.68,2.8,4.73])tom(b,t,.09,{freq:1450+120*t,freqFim:2800,vol:.2,a:.012,d:.06,s:.2,r:.09});
 return b;
};
E.sala=()=>{
 const b=novo(7);
 ruido(b,0,6.95,{cutIni:580,cutFim:830,a:.35,d:1,s:.62,r:.04,vol:.21,semente:11});
 for(let i=0;i<18;i++)tom(b,i*.37,.18,{freq:135+(i*71)%240,vol:.005,a:.06,d:.09,r:.2});
 return normalizar(b,.21);
};
E.buzina = (v=0) => {
  const b=novo(.65);
  for(const t of [0,.22]) for (const freq of [392,494]) {
    tom(b,t,t ? .3 : .13,{freq:freq+v*4,freqFim:freq-5,onda:'triangulo',vol:.26,a:.015,d:.03,s:.82,r:.065});
  }
  return normalizar(b,.39);
};
export const EFEITOS_NOMES = Object.keys(E);
// efeitos que viram "chão" contínuo (repetem enquanto durar)
export const LOOPS = new Set(['sala','passaros','motor', 'agua', 'chuva', 'vento', 'fogo', 'zumbido', 'relogio', 'rebobinar']);
// grupos para a galeria de sons
export const GRUPOS_SONS = {
  materiais: ['passo_madeira','passo_grama','passo_piso','tecido','porta','toque','vidro','metal','plastico','ziper','sala','passaros'],
  respostas: ['erro', 'acerto', 'descoberta', 'atencao', 'destaque', 'conclusao', 'buzz'],
  aparecer: ['aparece', 'desaparece', 'pop', 'crescimento', 'brilho', 'bolha'],
  transicoes: ['whoosh', 'whoosh_curto', 'movimento', 'rebobinar'],
  pequenos: ['clique', 'tique', 'ding', 'notificacao', 'boing', 'surpresa', 'risada', 'sino', 'dinheiro', 'camera'],
  impactos: ['impacto', 'boom', 'explosao', 'martelo', 'passo', 'digitacao'],
  ambientes: ['buzina', 'motor', 'agua', 'chuva', 'vento', 'fogo', 'aplausos', 'zumbido', 'relogio'],
};
