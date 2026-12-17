// Resultados do projeto: player do vídeo/prévia, capa e downloads (arquivos reais de projects/<nome>/).
import { el, fmtBytes, fmtData, fmtDur } from './ui.js';

const url = (nome, arq, mtime, baixar = false) => `/api/projetos/${encodeURIComponent(nome)}/arquivo/${arq.split('/').map(encodeURIComponent).join('/')}?v=${Math.round(mtime)}${baixar ? '&baixar=1' : ''}`;

export function desenharResultados(caixa, projeto, { aba, aoTrocarAba, aoAbrirPasta }) {
  caixa.replaceChildren();
  if (!projeto) return;
  const s = Object.fromEntries(projeto.saidas.map((x) => [x.arquivo, x]));
  const video = s['render/video.mp4'];
  const previa = s['render/previa.mp4'];
  const capa = s['render/capa.png'];
  const partes = [];

  if (video || previa) {
    const atual = aba === 'previa' && previa ? 'previa' : video ? 'final' : 'previa';
    const arq = atual === 'final' ? video : previa;
    const abas = el('div', { class: 'abas', role: 'tablist' },
      el('button', { class: 'btn', role: 'tab', type: 'button', 'aria-selected': String(atual === 'final'), disabled: !video, onclick: () => aoTrocarAba('final'), texto: 'Vídeo final' }),
      el('button', { class: 'btn', role: 'tab', type: 'button', 'aria-selected': String(atual === 'previa'), disabled: !previa, onclick: () => aoTrocarAba('previa'), texto: 'Prévia' }));
    const player = el('video', { controls: true, playsinline: true, preload: 'metadata', src: url(projeto.nome, arq.arquivo, arq.mtime), ...(capa && atual === 'final' ? { poster: url(projeto.nome, capa.arquivo, capa.mtime) } : {}) });
    partes.push(el('div', { class: 'resultado-video' }, abas, player,
      el('p', { class: 'dica', texto: `${atual === 'final' ? '1080 × 1920' : '480 × 854'} · ${fmtDur(arq.duracao)} · ${fmtBytes(arq.tamanho)} · gerado em ${fmtData(arq.mtime)}` })));
  } else partes.push(el('p', { class: 'dica', texto: 'Ainda não há vídeo deste projeto. Gere a prévia ou a renderização final.' }));

  const principais = [video, capa, s['render/legendas.srt'], previa].filter(Boolean);
  const auxiliares = projeto.saidas.filter((x) => !principais.includes(x));
  const linha = (x) => el('li', {},
    el('span', { class: 'info' }, x.rotulo, el('small', { texto: `${x.arquivo} · ${fmtBytes(x.tamanho)} · ${fmtData(x.mtime)}` })),
    el('span', { class: 'linha' },
      /\.(mp4|png|jpg|srt|json|txt|md)$/.test(x.arquivo) ? el('a', { class: 'btn btn-fantasma', href: url(projeto.nome, x.arquivo, x.mtime), target: '_blank', rel: 'noopener', texto: 'Abrir' }) : null,
      el('a', { class: 'btn', href: url(projeto.nome, x.arquivo, x.mtime, true), download: '', texto: 'Baixar' })));

  if (principais.length) {
    partes.push(el('div', { class: 'res-topo' },
      capa ? el('img', { class: 'capa', src: url(projeto.nome, capa.arquivo, capa.mtime), alt: 'Capa do vídeo' }) : null,
      el('ul', { class: 'saidas', style: 'flex:1 1 220px' }, principais.map(linha))));
  }
  if (auxiliares.length) partes.push(el('details', {}, el('summary', { class: 'dica', texto: `Arquivos auxiliares (${auxiliares.length})` }), el('ul', { class: 'saidas', style: 'margin-top:8px' }, auxiliares.map(linha))));
  partes.push(el('div', { class: 'linha linha-quebra' },
    el('button', { class: 'btn btn-fantasma', type: 'button', onclick: aoAbrirPasta, texto: 'Abrir pasta do projeto' }),
    el('span', { class: 'dica' }, 'Salvo em ', el('code', { texto: `${projeto.pasta}` }))));
  caixa.append(...partes);
}
