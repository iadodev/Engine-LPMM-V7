// Horário dinâmico (dia e noite): a mesma conta no player e no exportador do Rust (tools/exportar-cena.mjs).
// "horario": "dia" (fixo) | ["dia", "tarde", "noite"] (espalhados pela cena) | [["inicio","dia"], ["+3","noite"]] (tempos)
// "ciclo": true no ambiente do vídeo → amanhecer → dia → tarde → noite ao longo do vídeo inteiro
import * as THREE from 'three';
import { SKIES } from '../assets/index.js';
import { clamp } from './util.js';

const ORDEM_CICLO = ['amanhecer', 'dia', 'dia', 'tarde', 'noite'];

function tempoRel(v, ini, fim) {
  if (typeof v === 'number') return v;
  if (v === 'inicio') return ini;
  if (v === 'fim') return fim;
  if (/^[+-]/.test(v)) return (v.startsWith('-') ? fim : ini) + Number(v);
  if (/%$/.test(v)) return ini + ((fim - ini) * parseFloat(v)) / 100;
  return Number(v) || ini;
}

// amb = ambiente do vídeo + da cena; def = cena (inicio, fim); duracao = do vídeo
export function horarioEm(amb, def, t, duracao) {
  if (amb.ciclo) {
    const lista = Array.isArray(amb.ciclo) ? amb.ciclo : ORDEM_CICLO;
    const x = clamp(t / duracao, 0, 1) * (lista.length - 1);
    const i = Math.min(lista.length - 2, Math.floor(x));
    return { a: lista[i], b: lista[i + 1], k: x - i, dinamico: true };
  }
  const h = amb.horario;
  if (!Array.isArray(h)) return { a: h || 'dia', b: h || 'dia', k: 0, dinamico: false };
  const ini = def.inicio; const fim = def.fim;
  const chaves = h.map((x, i) => (Array.isArray(x) ? [tempoRel(x[0], ini, fim), x[1]] : [ini + ((fim - ini) * i) / Math.max(1, h.length - 1), x]));
  if (t <= chaves[0][0]) return { a: chaves[0][1], b: chaves[0][1], k: 0, dinamico: true };
  for (let i = 1; i < chaves.length; i++) if (t <= chaves[i][0]) { const k = (t - chaves[i - 1][0]) / Math.max(1e-3, chaves[i][0] - chaves[i - 1][0]); return { a: chaves[i - 1][1], b: chaves[i][1], k: k * k * (3 - 2 * k), dinamico: true }; }
  const u = chaves[chaves.length - 1][1];
  return { a: u, b: u, k: 0, dinamico: true };
}

export const ELEV = { dia: 1, nublado: 1, tarde: 0.42, amanhecer: 0.34, noite: 0.75 };
const C1 = new THREE.Color(); const C2 = new THREE.Color();

// pinta a mistura h no céu, na névoa e nas luzes; devolve o que cada motor aplica do jeito dele
export function aplicarHorario(h, { scene, env, fundos, ambInfo }) {
  const A = SKIES[h.a] || SKIES.dia; const B = SKIES[h.b] || SKIES.dia; const k = h.k;
  const noiteK = (h.a === 'noite' ? 1 - k : 0) + (h.b === 'noite' ? k : 0);
  const horiz = fundos.misturarCeu(h.a, h.b, k);
  if (!ambInfo.interno && !ambInfo.espaco && !ambInfo.fundoAgua) { scene.fog.color.copy(horiz); scene.background = horiz.clone(); }
  env.hemi.groundColor.copy(C1.set(A.ground).lerp(C2.set(B.ground), k));
  env.hemi.intensity = (A.hemi + (B.hemi - A.hemi) * k) * 0.8;
  env.sun.color.copy(C1.set(A.sun).lerp(C2.set(B.sun), k));
  env.sun.intensity = A.sunI + (B.sunI - A.sunI) * k;
  if (ambInfo.clima === 'chuva' || ambInfo.clima === 'tempestade') env.sun.intensity *= 0.45;
  fundos.noite(noiteK);
  if (!ambInfo.interno && !ambInfo.espaco) {
    fundos.estrelas.visible = noiteK > 0.25;
    fundos.estrelas.material.transparent = true; fundos.estrelas.material.opacity = clamp((noiteK - 0.25) / 0.5, 0, 1);
    fundos.lua.visible = noiteK > 0.45;
    fundos.sol.visible = noiteK < 0.5 && ambInfo.clima === 'limpo' && (h.a === 'tarde' || h.b === 'tarde' || h.a === 'amanhecer' || h.b === 'amanhecer');
    fundos.nuvens.userData.mat.emissiveIntensity = 0.32 + (0.04 - 0.32) * noiteK;
  }
  return {
    noiteK,
    elevSol: (ELEV[h.a] ?? 1) + ((ELEV[h.b] ?? 1) - (ELEV[h.a] ?? 1)) * k,
    intensidadeAmbiente: ambInfo.fundoAgua ? 0.22 : 0.32 + (0.07 - 0.32) * noiteK,
    exposicao: 0.88 + (0.72 - 0.88) * noiteK,
  };
}
