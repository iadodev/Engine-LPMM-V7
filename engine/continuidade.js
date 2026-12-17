// V7: continuidade entre cenas vizinhas no mesmo lugar. O erro que mais reprova vídeo é coisa que some, ou volta
// para outro lugar, de um quadro para o outro. Só avisa (tools/validar.mjs); não muda o desenho.
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const ponto = (p = [0, 0]) => (p.length >= 3 ? p : [p[0], 0, p[1]]);
const longe = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const familia = (id) => String(id).replace(/[_\d]+$/, '') || String(id);

// onde o item está no começo ou no fim da cena
function posicao(o, noFim) {
  const ks = o.anim?.pos;
  if (Array.isArray(ks) && ks.length) return ponto(ks[noFim ? ks.length - 1 : 0][1]);
  return ponto(o.pos);
}
// gente e coisas que passeiam (peixe, carro) entram e saem à vontade: só conta o que fica parado na cena
const itens = (c) => (c.objetos || []).filter((o) => o.id && !o.movimentos?.length && !String(o.id).startsWith('dir_'));
const lugar = (c) => JSON.stringify([c.ambiente?.fundo, c.ambiente?.corte, c.ambiente?.buraco]);

// → [{ de, para, some: [famílias], salta: [famílias] }] (de/para = número da cena, a partir de 1)
export function saltosDeContinuidade(cenas) {
  const out = [];
  for (let i = 1; i < cenas.length; i++) {
    const A = cenas[i - 1]; const B = cenas[i];
    if (B.transicao === 'corte' || lugar(A) !== lugar(B)) continue;
    const a = itens(A); const b = new Map(itens(B).map((o) => [o.id, o]));
    if (a.filter((o) => b.has(o.id)).length < 3) continue; // quase nada em comum: é outro cenário
    // cena que rebobina até o fim termina como começou
    const volta = (A.efeitos || []).some((e) => e.tipo === 'rebobinar' && (e.ate ?? A.fim) >= A.fim - 0.05);
    const some = new Set(); const salta = new Set();
    for (const o of a) {
      if (!volta && num(o.some) && o.some <= A.fim) continue; // saiu de cena sozinho
      if (volta && num(o.aparece) && o.aparece > A.inicio) continue;
      const fim = posicao(o, !volta); const par = b.get(o.id);
      if (!par) { if (longe(fim, posicao(o, false)) < 10) some.add(familia(o.id)); continue; } // andou 10 ou mais: já foi embora
      if (!(num(par.aparece) && par.aparece > B.inicio) && longe(fim, posicao(par, false)) > 1.5) salta.add(familia(o.id));
    }
    if (some.size || salta.size) out.push({ de: i, para: i + 1, some: [...some], salta: [...salta] });
  }
  return out;
}

export function avisoDeContinuidade(cenas, max = 5) {
  const peso = (x) => x.some.length + 2 * x.salta.length; // os piores cortes primeiro
  const s = saltosDeContinuidade(cenas).sort((x, y) => peso(y) - peso(x) || x.de - y.de);
  if (!s.length) return null;
  const nomes = (l) => l.slice(0, 4).join(', ') + (l.length > 4 ? '…' : '');
  const txt = s.slice(0, max).map((x) => `${x.de}→${x.para} ${[x.some.length && `some ${nomes(x.some)}`, x.salta.length && `muda de lugar ${nomes(x.salta)}`].filter(Boolean).join('; ')}`);
  return `Continuidade no corte: ${txt.join(' | ')}${s.length > max ? ` | +${s.length - max}` : ''}. Mostre a saída ("some" com "saida", ou movimento), repita o objeto na cena seguinte ou use "transicao": "corte".`;
}
