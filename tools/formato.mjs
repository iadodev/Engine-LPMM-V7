// Formato compacto do storyboard (V5): chaves do vídeo uma por linha, cada item do "mundo" numa linha,
// cada cena numa linha. Continua sendo JSON comum; fica curto para a IA ler e fácil de comparar.
export function formatarCompacto(sb) {
  const J = (v) => JSON.stringify(v);
  const fim = (i, n) => (i < n - 1 ? ',' : '');
  const ks = Object.keys(sb).filter((k) => sb[k] !== undefined);
  const linhas = ks.map((k, i) => {
    const v = sb[k];
    if (k === 'cenas' && Array.isArray(v)) return ` "cenas": [\n${v.map((c) => `  ${J(c)}`).join(',\n')}\n ]${fim(i, ks.length)}`;
    if (k === 'mundo' && v && typeof v === 'object' && !Array.isArray(v)) {
      const mk = Object.keys(v).filter((p) => v[p] !== undefined);
      const partes = mk.map((p, j) => (Array.isArray(v[p])
        ? `  ${J(p)}: [\n${v[p].map((x) => `   ${J(x)}`).join(',\n')}\n  ]${fim(j, mk.length)}`
        : `  ${J(p)}: ${J(v[p])}${fim(j, mk.length)}`));
      return ` "mundo": {\n${partes.join('\n')}\n }${fim(i, ks.length)}`;
    }
    return ` ${J(k)}: ${J(v)}${fim(i, ks.length)}`;
  });
  return `{\n${linhas.join('\n')}\n}\n`;
}

// Tamanho do vídeo: final no formato cheio; prévia em 480p (lado menor 480, medidas pares por causa do H.264).
export function tamanhoSaida({ largura, altura }, previa) {
  const k = previa ? Math.min(1, 480 / Math.min(largura, altura)) : 1;
  const medida = (n) => (k === 1 ? Math.round(n) : 2 * Math.round((n * k) / 2));
  return { W: medida(largura), H: medida(altura) };
}
