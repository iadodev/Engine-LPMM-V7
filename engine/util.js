// Funções pequenas usadas por todo o motor (sem dependências: rodam no navegador e no Node).

export const DEG = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (x) => x * x * (3 - 2 * x);
export const dif = (a) => Math.atan2(Math.sin(a), Math.cos(a)); // menor diferença angular
export const norm3 = (p, y = 0) => (p.length === 2 ? [p[0], y, p[1]] : [p[0], p[1], p[2]]);

// curvas de velocidade (0..1 → 0..1)
export const CURVAS = {
  linear: (x) => x,
  suave: smooth,
  acelera: (x) => x * x,
  freia: (x) => 1 - (1 - x) * (1 - x),
  quica: (x) => { // cai e quica duas vezes
    const n = 7.5625; const d = 2.75;
    if (x < 1 / d) return n * x * x;
    if (x < 2 / d) { x -= 1.5 / d; return n * x * x + 0.75; }
    if (x < 2.5 / d) { x -= 2.25 / d; return n * x * x + 0.9375; }
    x -= 2.625 / d; return n * x * x + 0.984375;
  },
  elastico: (x) => (x === 0 || x === 1 ? x : 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};
export const curva = (nome) => CURVAS[nome] || CURVAS.linear;
export const popBack = (x) => { const c = 1.70158; const k = x - 1; return 1 + (c + 1) * k * k * k + c * k * k; };

// V7: rótulo (largura "larg") preso num objeto não é cortado pela lateral da tela; quando o objeto (em ax) sai, o rótulo sai
// junto, sem pulo
export function naTela(x, larg, ax, W) {
  const m = W * 0.02 + larg / 2;
  return Math.max(m - Math.max(0, -ax), Math.min(W - m + Math.max(0, ax - W), x));
}

// keyframes [[t, valor], ...] → valor no instante t (valor número)
export function chaves(ks, t, suave = false) {
  if (!ks.length) return 0;
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i][0]) {
      const [t0, v0] = ks[i - 1];
      const [t1, v1] = ks[i];
      const k = (t - t0) / Math.max(1e-6, t1 - t0);
      return lerp(v0, v1, suave ? smooth(k) : k);
    }
  }
  return ks[ks.length - 1][1];
}

// keyframes de vetores [[t, [x,y,z]], ...]
export function chavesVec(ks, t, suave = true) {
  if (t <= ks[0][0]) return ks[0][1].slice();
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i][0]) {
      const [t0, a] = ks[i - 1];
      const [t1, b] = ks[i];
      let k = (t - t0) / Math.max(1e-6, t1 - t0);
      if (suave) k = smooth(k);
      return a.map((v, j) => lerp(v, b[j] ?? v, k));
    }
  }
  return ks[ks.length - 1][1].slice();
}

// cor hexadecimal → [r,g,b] 0..1 e de volta
export const hexRgb = (h) => { const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
export const rgbHex = (c) => `#${c.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`;
export function chavesCor(ks, t) {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i][0]) {
      const k = smooth((t - ks[i - 1][0]) / Math.max(1e-6, ks[i][0] - ks[i - 1][0]));
      const a = hexRgb(ks[i - 1][1]);
      const b = hexRgb(ks[i][1]);
      return rgbHex(a.map((v, j) => lerp(v, b[j], k)));
    }
  }
  return ks[ks.length - 1][1];
}

// aleatório com semente (reprodutível)
export function semente(n) { let s = n; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
// número pseudo-aleatório determinístico 0..1 a partir de inteiros
export const hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return x - Math.floor(x); };

// Catmull-Rom por pontos [[x,y,z]|[x,z]]: devolve { em(u) → [x,y,z], comprimento }
export function spline(pontos) {
  const P = pontos.map((p) => norm3(p, 0));
  if (P.length === 1) return { em: () => P[0].slice(), comprimento: 0 };
  const at = (i) => P[clamp(i, 0, P.length - 1)];
  const seg = (i, u) => {
    const p0 = at(i - 1); const p1 = at(i); const p2 = at(i + 1); const p3 = at(i + 2);
    const u2 = u * u; const u3 = u2 * u;
    return [0, 1, 2].map((j) => 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u3));
  };
  // tabela de comprimento (velocidade constante ao longo da curva)
  const N = (P.length - 1) * 24;
  const tab = [{ s: 0, i: 0, u: 0 }];
  let prev = P[0];
  let s = 0;
  for (let k = 1; k <= N; k++) {
    const g = (k / N) * (P.length - 1);
    const i = Math.min(P.length - 2, Math.floor(g));
    const u = g - i;
    const q = seg(i, u);
    s += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
    tab.push({ s, i, u });
    prev = q;
  }
  const total = s || 1e-6;
  return {
    comprimento: s,
    em(f) {
      const alvo = clamp(f, 0, 1) * total;
      let lo = 0; let hi = tab.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m].s < alvo) lo = m; else hi = m; }
      const a = tab[lo]; const b = tab[hi];
      const k = (alvo - a.s) / Math.max(1e-9, b.s - a.s);
      const ga = a.i + a.u; const gb = b.i + b.u;
      const g = lerp(ga, gb, k);
      const i = Math.min(P.length - 2, Math.floor(g));
      return seg(i, g - i);
    },
  };
}
