// V5 — famílias paramétricas: UM construtor por família e uma TABELA de membros (estilo × cor, tipo × material...).
// Cada membro vira um asset com nome próprio (casa_varanda_azul, loja_padaria, carro_suv_preto, rocha_alta_granito...)
// e guarda "familia" para o catálogo/RESUMO listar por família, sem despejar centenas de nomes.
// + 28 animais novos pela mesma família de quadrúpedes da V3.

import * as THREE from 'three';
import { register, bx, cyl, ball, mesh, tris, wheel, win, rng } from './kit.js';
import { placaTexto } from './texto.js';
import { quadrupede } from './animais.js';
import { apoiar } from './v4_alimentos.js';

const NOMES_COR = { azul: 'azul', verde: 'verde', amarela: 'amarela', rosa: 'rosa', branca: 'branca', laranja: 'laranja', lilas: 'lilás', bege: 'bege' };
const leg = (s) => s.replace(/_/g, ' ');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// registra os membros de uma família; "cor" (e "escala") podem ser trocados no storyboard como qualquer parâmetro
function familia(nome, categoria, membros, construir, descFamilia) {
  for (const [id, m] of Object.entries(membros)) {
    register(id, {
      category: categoria, familia: nome, label: cap(leg(id)),
      description: `${m.desc || cap(leg(id))}. Família "${nome}": ${descFamilia}`,
      params: { cor: [m.cor, 'cor principal'], escala: [1, 'tamanho'] },
      make(g, p) {
        const r = new THREE.Group(); g.add(r);
        construir(r, { ...m, cor: p.cor });
        r.scale.setScalar(p.escala); apoiar(r);
      },
    });
  }
}

// ---------------- CASA ----------------
const CORES_CASA = { azul: '#9cc8ef', verde: '#a8d8a0', amarela: '#fbe58f', rosa: '#f6b8cf', branca: '#f4f1ea', laranja: '#f7c08a', lilas: '#cdbfe6', bege: '#ead9b8' };
const ESTILOS_CASA = {
  terrea: { L: 7, P: 7, andares: 1, telhado: 'duas_aguas', desc: 'Casa térrea de telhado de duas águas' },
  varanda: { L: 8, P: 7, andares: 1, telhado: 'quatro_aguas', varanda: true, desc: 'Casa com varanda na frente' },
  sobrado: { L: 7, P: 7, andares: 2, telhado: 'duas_aguas', desc: 'Sobrado de dois andares' },
  laje: { L: 7, P: 7, andares: 1, telhado: 'laje', desc: 'Casa de laje com caixa d\'água' },
  garagem: { L: 7, P: 7, andares: 1, telhado: 'meia_agua', garagem: true, desc: 'Casa com garagem do lado' },
  muro: { L: 7, P: 7, andares: 1, telhado: 'duas_aguas', muro: true, desc: 'Casa com muro baixo e portão' },
};
function casa(g, o) {
  const { L, P, andares } = o; const H = andares * 2.8; const y0 = 0.2;
  const telha = o.telha || '#c8623a';
  bx(g, '#a7a39b', L + 0.3, y0, P + 0.3);
  bx(g, o.cor, L, H, P, 0, y0, 0);
  const f = new THREE.Group(); f.position.set(0, 0, P / 2); g.add(f);
  bx(f, '#7a4a2b', 0.95, 2.1, 0.08, -L * 0.22, y0, 0.02);
  for (let a = 0; a < andares; a++) for (const x of a === 0 ? [L * 0.2] : [-L * 0.22, L * 0.2]) win(f, 1.2, 1.0, x, y0 + a * 2.8 + 1.55);
  const s = new THREE.Group(); s.position.set(L / 2, 0, 0); s.rotation.y = Math.PI / 2; g.add(s);
  for (let a = 0; a < andares; a++) win(s, 1.0, 1.0, 0, y0 + a * 2.8 + 1.55);
  const yt = y0 + H; const rh = 1.6;
  if (o.telhado === 'duas_aguas' || o.telhado === 'meia_agua') {
    const meia = o.telhado === 'meia_agua';
    const lados = meia ? [1] : [-1, 1];
    const prof = meia ? P + 0.6 : P / 2 + 0.3;
    const ang = Math.atan2(meia ? rh * 0.6 : rh, prof);
    const comp = Math.hypot(prof, meia ? rh * 0.6 : rh);
    for (const sg of lados) mesh(new THREE.BoxGeometry(L + 0.5, 0.14, comp), telha, { pos: [0, yt + (meia ? rh * 0.3 : rh / 2), meia ? 0 : sg * prof / 2], rot: [sg * ang, 0, 0], parent: g });
    if (!meia) for (const x of [-L / 2, L / 2]) tris(g, o.cor, [[[x, yt, P / 2], [x, yt, -P / 2], [x, yt + rh, 0]]]);
    else for (const x of [-L / 2, L / 2]) tris(g, o.cor, [[[x, yt, P / 2], [x, yt, -P / 2], [x, yt + rh * 0.6, -P / 2]]]);
  } else if (o.telhado === 'quatro_aguas') {
    mesh(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4), telha, { pos: [0, yt + rh / 2, 0], rot: [0, Math.PI / 4, 0], scale: [L + 0.8, rh, P + 0.8], parent: g });
  } else {
    bx(g, '#bdbdbd', L + 0.3, 0.25, P + 0.3, 0, yt, 0);
    bx(g, '#5b8fd1', 1.3, 1.0, 1.3, L * 0.25, yt + 0.25, -P * 0.2);
  }
  if (o.varanda) {
    bx(g, '#c9c4b8', L * 0.9, 0.18, 2, 0, 0, P / 2 + 1);
    for (const x of [-L * 0.42, L * 0.42]) cyl(g, '#f5f5f5', 0.1, 0.1, 2.6, x, 0.18, P / 2 + 1.8);
    bx(g, telha, L * 0.95, 0.14, 2.3, 0, 2.78, P / 2 + 1.1);
  }
  if (o.garagem) {
    bx(g, o.cor, 3.2, 2.7, P * 0.8, L / 2 + 1.6, y0, 0);
    bx(g, '#9e9e9e', 2.6, 2.2, 0.06, L / 2 + 1.6, y0, P * 0.4 + 0.03);
    bx(g, '#757575', 3.4, 0.15, P * 0.8 + 0.2, L / 2 + 1.6, y0 + 2.7, 0);
  }
  if (o.muro) {
    for (const sg of [-1, 1]) bx(g, o.cor, L / 2 - 0.8, 1.0, 0.18, sg * (L / 4 + 0.4), 0, P / 2 + 2.5);
    bx(g, '#455a64', 1.5, 0.9, 0.05, 0, 0.05, P / 2 + 2.5);
  }
}
const membrosCasa = {};
for (const [e, d] of Object.entries(ESTILOS_CASA)) for (const [c, hex] of Object.entries(CORES_CASA)) membrosCasa[`casa_${e}_${c}`] = { ...d, cor: hex, desc: `${d.desc}, ${NOMES_COR[c]}` };
familia('casa', 'casas', membrosCasa, casa, 'casa_<estilo>_<cor> · estilos terrea, varanda, sobrado, laje, garagem, muro · cores azul, verde, amarela, rosa, branca, laranja, lilas, bege.');

// ---------------- PRÉDIO ----------------
const CORES_PREDIO = { cinza: '#b0b5bb', bege: '#e6d5b8', azul: '#8fb3d9', terracota: '#d08b6a', branco: '#f2f2ee', verde: '#9fc9a8', amarelo: '#f1d98a' };
const ESTILOS_PREDIO = {
  baixo: { n: 4, L: 10, P: 9, desc: 'Prédio baixo de 4 andares' },
  medio: { n: 8, L: 11, P: 10, desc: 'Prédio de 8 andares' },
  alto: { n: 14, L: 12, P: 11, desc: 'Prédio alto de 14 andares' },
  varandas: { n: 8, L: 12, P: 10, varandas: true, desc: 'Prédio residencial com varandas' },
  comercial: { n: 6, L: 12, P: 10, comercial: true, desc: 'Prédio com lojas no térreo' },
  espelhado: { n: 12, L: 12, P: 12, vidro: true, desc: 'Prédio de escritórios espelhado' },
};
function predio(g, o) {
  const { n, L, P } = o; const ha = 3; const H = n * ha;
  bx(g, o.vidro ? '#7fa7c9' : o.cor, L, H, P);
  const vid = o.vidro ? '#cfe3f3' : '#9fc3e6';
  for (let a = o.comercial ? 1 : 0; a < n; a++) {
    const y = a * ha + 0.9;
    bx(g, vid, L * 0.86, 1.3, 0.06, 0, y, P / 2 + 0.01, 0.01);
    bx(g, vid, 0.06, 1.3, P * 0.86, L / 2 + 0.01, y, 0, 0.01);
    if (o.vidro) bx(g, o.cor, L + 0.06, 0.25, P + 0.06, 0, a * ha + 2.7, 0, 0.01);
    if (o.varandas && a > 0) { bx(g, '#e0e0e0', L * 0.8, 0.14, 1.1, 0, a * ha, P / 2 + 0.55); bx(g, '#b3e5fc', L * 0.8, 0.9, 0.05, 0, a * ha + 0.14, P / 2 + 1.08, 0.01); }
  }
  if (o.comercial) {
    bx(g, '#b3e5fc', L * 0.9, 2.4, 0.06, 0, 0, P / 2 + 0.02, 0.01);
    for (const [k, c] of ['#e53935', '#1e88e5', '#43a047'].entries()) bx(g, c, L * 0.28, 0.5, 1.2, (k - 1) * L * 0.31, 2.5, P / 2 + 0.6);
  }
  bx(g, '#5b8fd1', 2.2, 1.6, 2.2, -L * 0.25, H, -P * 0.2);
  cyl(g, '#9e9e9e', 0.05, 0.05, 3, L * 0.3, H, P * 0.2);
}
const membrosPredio = {};
for (const [e, d] of Object.entries(ESTILOS_PREDIO)) for (const [c, hex] of Object.entries(CORES_PREDIO)) membrosPredio[`predio_${e}_${c}`] = { ...d, cor: hex, desc: `${d.desc}, ${c}` };
familia('predio', 'predios', membrosPredio, predio, 'predio_<estilo>_<cor> · estilos baixo, medio, alto, varandas, comercial, espelhado · cores cinza, bege, azul, terracota, branco, verde, amarelo.');

// ---------------- LOJA (fachada com letreiro) ----------------
const LOJAS = {
  padaria: ['PADARIA', '#f3d9a4', '#c0392b'], farmacia: ['FARMÁCIA', '#e8f5e9', '#2e7d32'], mercadinho: ['MERCADINHO', '#fff3c4', '#e53935'],
  acougue: ['AÇOUGUE', '#fbe9e7', '#b71c1c'], papelaria: ['PAPELARIA', '#e3f2fd', '#1565c0'], lanchonete: ['LANCHONETE', '#fff8e1', '#ef6c00'],
  pizzaria: ['PIZZARIA', '#fff3e0', '#2e7d32'], salao_beleza: ['SALÃO', '#fce4ec', '#ad1457'], barbearia: ['BARBEARIA', '#eceff1', '#263238'],
  oficina: ['OFICINA', '#cfd8dc', '#f9a825'], sorveteria: ['SORVETERIA', '#e0f7fa', '#ec407a'], floricultura: ['FLORES', '#f1f8e9', '#7cb342'],
  livraria: ['LIVRARIA', '#efebe9', '#5d4037'], bazar: ['BAZAR', '#fff9c4', '#8e24aa'], pet_shop: ['PET SHOP', '#e1f5fe', '#0277bd'],
  otica: ['ÓTICA', '#ede7f6', '#4527a0'], academia: ['ACADEMIA', '#263238', '#ffd600'], banco: ['BANCO', '#e8eaf6', '#283593'],
  loterica: ['LOTÉRICA', '#e3f2fd', '#1e88e5'], bar: ['BAR', '#fff3e0', '#6d4c41'], acaiteria: ['AÇAÍ', '#f3e5f5', '#6a1b9a'],
  hortifruti: ['HORTIFRUTI', '#f1f8e9', '#558b2f'], roupas: ['MODA', '#fafafa', '#d81b60'], sapataria: ['CALÇADOS', '#efebe9', '#4e342e'],
  joalheria: ['JOIAS', '#fffde7', '#b8860b'], brinquedos: ['BRINQUEDOS', '#e1f5fe', '#ff7043'], celulares: ['CELULARES', '#eceff1', '#0091ea'],
  informatica: ['INFORMÁTICA', '#e8eaf6', '#3949ab'], eletro: ['ELETRO', '#eceff1', '#c62828'], construcao: ['MATERIAL DE CONSTRUÇÃO', '#fff8e1', '#e65100'],
  lavanderia: ['LAVANDERIA', '#e0f7fa', '#00838f'], chaveiro: ['CHAVEIRO', '#fffde7', '#f57f17'], costura: ['COSTURA', '#fce4ec', '#880e4f'],
  doceria: ['DOCES', '#fce4ec', '#f06292'], cafeteria: ['CAFÉ', '#efebe9', '#6d4c41'], restaurante: ['RESTAURANTE', '#fff3e0', '#bf360c'],
  hamburgueria: ['BURGER', '#fff8e1', '#d84315'], pastelaria: ['PASTEL', '#fffde7', '#f9a825'], borracharia: ['BORRACHARIA', '#cfd8dc', '#212121'],
  clinica: ['CLÍNICA', '#e0f2f1', '#00897b'], dentista: ['DENTISTA', '#e0f7fa', '#0097a7'], imobiliaria: ['IMOBILIÁRIA', '#eceff1', '#37474f'],
  autoescola: ['AUTOESCOLA', '#fffde7', '#fbc02d'], idiomas: ['IDIOMAS', '#e8eaf6', '#3f51b5'], correios: ['CORREIOS', '#fff8e1', '#1565c0'],
};
function loja(g, o) {
  const L = 6; const H = 4.2; const P = 6;
  bx(g, o.cor, L, H, P);
  bx(g, o.destaque, L + 0.1, 0.9, 0.2, 0, H - 0.2, P / 2 + 0.05);
  placaTexto(g, o.texto, L * 0.9, 0.65, { cor: '#ffffff', pos: [0, H + 0.25, P / 2 + 0.17] });
  bx(g, '#b3e5fc', 2.6, 2.3, 0.06, -1.2, 0.15, P / 2 + 0.02, 0.01);
  bx(g, '#455a64', 1.1, 2.4, 0.07, 1.8, 0.15, P / 2 + 0.03, 0.01);
  const r = rng(o.texto.length * 7 + 3);
  for (let k = 0; k < 5; k++) bx(g, ['#e53935', '#fdd835', '#43a047', '#1e88e5', '#ff7043', '#ab47bc'][Math.floor(r() * 6)], 0.35, 0.3 + r() * 0.4, 0.3, -2.2 + k * 0.5, 0.9, P / 2 - 0.3);
  bx(g, '#9e9e9e', 2.8, 0.9, 0.5, -1.2, 0, P / 2 - 0.3);
  const t = mesh(new THREE.BoxGeometry(L * 0.95, 0.08, 1.4), o.destaque, { pos: [0, 2.85, P / 2 + 0.6], rot: [0.3, 0, 0], parent: g });
  t.castShadow = true;
  bx(g, '#c9c4b8', L + 0.4, 0.15, 1.6, 0, 0, P / 2 + 0.8);
}
const membrosLoja = {};
for (const [id, [texto, cor, destaque]] of Object.entries(LOJAS)) membrosLoja[`loja_${id}`] = { texto, cor, destaque, desc: `Loja de rua: ${leg(id)} (letreiro "${texto}", vitrine e toldo)` };
familia('loja', 'predios', membrosLoja, loja, `loja_<tipo> · ${Object.keys(LOJAS).join(', ')}.`);

// ---------------- CARRO ----------------
const CORES_CARRO = { vermelho: '#d63c33', azul: '#2f6fbf', preto: '#2b2d31', branco: '#f2f2f2', prata: '#b8bec6', verde: '#2e8b57' };
const TIPOS_CARRO = {
  compacto: { comp: 3.7, larg: 1.7, base: 0.65, cab: [0.75, 1.9, -0.1], desc: 'Carro compacto (hatch pequeno)' },
  sedan: { comp: 4.6, larg: 1.8, base: 0.6, cab: [0.7, 2.3, -0.1], desc: 'Carro sedã com porta-malas' },
  suv: { comp: 4.5, larg: 1.9, base: 0.85, cab: [0.85, 2.7, -0.3], desc: 'SUV alto' },
  picape: { comp: 5.2, larg: 1.9, base: 0.8, cab: [0.85, 1.9, 0.9], cacamba: true, desc: 'Picape com caçamba' },
  perua: { comp: 4.7, larg: 1.8, base: 0.62, cab: [0.72, 3.0, -0.45], desc: 'Perua (station wagon)' },
  minivan: { comp: 4.9, larg: 1.9, base: 0.8, cab: [1.05, 3.6, -0.3], desc: 'Minivan de família' },
  jipe: { comp: 4.0, larg: 1.85, base: 0.9, cab: [0.85, 2.3, -0.5], estepe: true, desc: 'Jipe com estepe atrás' },
  conversivel: { comp: 4.3, larg: 1.8, base: 0.55, cab: [0.0, 1.6, -0.3], aberto: true, desc: 'Carro conversível sem capota' },
};
function carro(g, o) {
  const { comp, larg, base } = o; const r = 0.34; const y = r * 0.9;
  const [hc, cc, zc] = o.cab;
  bx(g, o.cor, larg, base, comp, 0, y, 0, 0.12);
  if (o.aberto) {
    bx(g, '#a7d3f2', larg * 0.9, 0.45, 0.06, 0, y + base, 0.55, 0.01);
    for (const x of [-0.42, 0.42]) bx(g, '#5d4037', 0.6, 0.5, 0.6, x * larg, y + base - 0.15, -0.3);
  } else {
    bx(g, o.cor, larg * 0.88, hc, cc, 0, y + base, zc, 0.1);
    bx(g, '#a7d3f2', larg * 0.9, hc * 0.62, cc * 0.92, 0, y + base + hc * 0.18, zc, 0.04);
    // para-brisa e vidro de trás: a placa de cima só aparece nas laterais
    for (const s of [-1, 1]) bx(g, '#a7d3f2', larg * 0.74, hc * 0.62, 0.04, 0, y + base + hc * 0.18, zc + s * cc / 2, 0.01);
  }
  if (o.cacamba) for (const [w, d, x, z] of [[larg, 0.08, 0, -comp / 2 + 0.05], [0.08, 1.7, -larg / 2 + 0.04, -comp / 2 + 0.9], [0.08, 1.7, larg / 2 - 0.04, -comp / 2 + 0.9]]) bx(g, o.cor, w, 0.45, d, x, y + base, z, 0.02);
  if (o.estepe) { const e = wheel(g, 0, y + base * 0.7, -comp / 2 - 0.15, r * 0.95, 0.22); e.rotation.y = Math.PI / 2; e.userData.wheelRadius = 0; }
  for (const sx of [-1, 1]) {
    bx(g, '#fff8d6', 0.3, 0.14, 0.05, sx * larg * 0.32, y + base * 0.55, comp / 2 + 0.01, 0.02);
    bx(g, '#d32f2f', 0.3, 0.14, 0.05, sx * larg * 0.32, y + base * 0.55, -comp / 2 - 0.01, 0.02);
    for (const sz of [-1, 1]) wheel(g, sx * (larg / 2 - 0.08), r, sz * comp * 0.32, r, 0.24);
  }
  bx(g, '#37474f', larg * 0.5, 0.18, 0.06, 0, y + 0.1, comp / 2 + 0.02, 0.02);
}
const membrosCarro = {};
for (const [t, d] of Object.entries(TIPOS_CARRO)) for (const [c, hex] of Object.entries(CORES_CARRO)) membrosCarro[`carro_${t}_${c}`] = { ...d, cor: hex, desc: `${d.desc}, ${c}. Rodas giram ao andar` };
familia('carro', 'veiculos', membrosCarro, carro, 'carro_<tipo>_<cor> · tipos compacto, sedan, suv, picape, perua, minivan, jipe, conversivel · cores vermelho, azul, preto, branco, prata, verde.');

// ---------------- MÓVEL ----------------
const ESTILOS_MOVEL = { madeira: ['#a8743f', '#6d4c41', '#c9a27a'], branco: ['#f3f3f0', '#bdbdbd', '#90caf9'], preto: ['#3d4248', '#1f2226', '#9e9e9e'] };
const pernas = (g, c, w, d, h, t = 0.06) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, c, t, h, t, sx * (w / 2 - t), 0, sz * (d / 2 - t), 0.01); };
const MOVEIS = {
  mesa: [(g, c1, c2) => { pernas(g, c2, 1.4, 0.8, 0.72); bx(g, c1, 1.5, 0.05, 0.9, 0, 0.72, 0, 0.02); }, 'Mesa de quatro lugares'],
  cadeira: [(g, c1, c2) => { pernas(g, c2, 0.42, 0.42, 0.45, 0.04); bx(g, c1, 0.46, 0.05, 0.46, 0, 0.45, 0, 0.02); bx(g, c1, 0.46, 0.5, 0.05, 0, 0.5, -0.21, 0.02); }, 'Cadeira'],
  banco: [(g, c1, c2) => { for (const x of [-0.5, 0.5]) bx(g, c2, 0.06, 0.42, 0.3, x, 0, 0, 0.01); bx(g, c1, 1.3, 0.05, 0.35, 0, 0.42, 0, 0.02); }, 'Banco comprido'],
  estante: [(g, c1, c2, c3) => { bx(g, c1, 1.0, 1.9, 0.04, 0, 0, -0.16, 0.01); for (const x of [-0.48, 0.48]) bx(g, c1, 0.04, 1.9, 0.36, x, 0, 0, 0.01); for (let k = 0; k < 5; k++) bx(g, c2, 0.96, 0.04, 0.34, 0, 0.08 + k * 0.45, 0, 0.01); for (let k = 0; k < 4; k++) { for (let b = 0; b < 6; b++) bx(g, ['#e53935', '#1e88e5', '#fdd835', '#43a047', c3][(b + k) % 5], 0.1, 0.28, 0.22, -0.36 + b * 0.13, 0.12 + k * 0.45 + 0.02, 0.05, 0.01); } }, 'Estante com livros'],
  armario: [(g, c1, c2) => { bx(g, c1, 1.2, 2.0, 0.55); bx(g, c2, 0.02, 1.9, 0.02, 0, 0.05, 0.28); for (const x of [-0.08, 0.08]) bx(g, c2, 0.03, 0.25, 0.04, x, 1.0, 0.29); }, 'Armário de duas portas'],
  comoda: [(g, c1, c2) => { bx(g, c1, 1.0, 0.85, 0.45); for (let k = 0; k < 3; k++) { bx(g, c2, 0.92, 0.02, 0.02, 0, 0.27 + k * 0.27, 0.23); bx(g, c2, 0.16, 0.03, 0.04, 0, 0.14 + k * 0.27, 0.24); } }, 'Cômoda de gavetas'],
  criado_mudo: [(g, c1, c2) => { bx(g, c1, 0.45, 0.5, 0.4); bx(g, c2, 0.12, 0.03, 0.04, 0, 0.35, 0.21); bx(g, c2, 0.4, 0.02, 0.02, 0, 0.25, 0.2); }, 'Criado-mudo com gaveta'],
  escrivaninha: [(g, c1, c2) => { bx(g, c1, 0.4, 0.72, 0.55, 0.45, 0, 0); for (const x of [-0.58]) bx(g, c2, 0.05, 0.72, 0.5, x, 0, 0); bx(g, c1, 1.25, 0.04, 0.6, 0, 0.72, 0); }, 'Escrivaninha com gaveteiro'],
  rack: [(g, c1, c2) => { bx(g, c1, 1.8, 0.5, 0.42); for (const x of [-0.6, 0, 0.6]) bx(g, c2, 0.5, 0.3, 0.04, x, 0.1, 0.2); }, 'Rack de sala'],
  sofa: [(g, c1, c2, c3) => { bx(g, c2, 2.0, 0.25, 0.85, 0, 0.05); bx(g, c3, 1.7, 0.18, 0.7, 0, 0.3, 0.05); bx(g, c3, 2.0, 0.5, 0.2, 0, 0.3, -0.33); for (const x of [-0.92, 0.92]) bx(g, c3, 0.18, 0.35, 0.85, x, 0.3, 0); pernas(g, c1, 1.9, 0.75, 0.06, 0.05); }, 'Sofá de três lugares'],
  poltrona: [(g, c1, c2, c3) => { bx(g, c2, 0.85, 0.25, 0.8, 0, 0.08); bx(g, c3, 0.6, 0.18, 0.65, 0, 0.33, 0.05); bx(g, c3, 0.85, 0.55, 0.18, 0, 0.33, -0.31); for (const x of [-0.36, 0.36]) bx(g, c3, 0.14, 0.32, 0.8, x, 0.33, 0); pernas(g, c1, 0.8, 0.75, 0.08, 0.05); }, 'Poltrona'],
  cama: [(g, c1, c2, c3) => { bx(g, c1, 1.5, 0.35, 2.0); bx(g, '#fafafa', 1.4, 0.2, 1.9, 0, 0.35, 0); bx(g, c3, 1.42, 0.08, 1.2, 0, 0.53, 0.35, 0.02); bx(g, '#ffffff', 0.5, 0.12, 0.35, -0.35, 0.55, -0.7); bx(g, '#ffffff', 0.5, 0.12, 0.35, 0.35, 0.55, -0.7); bx(g, c2, 1.5, 0.9, 0.08, 0, 0, -1.0); }, 'Cama de casal arrumada'],
  aparador: [(g, c1, c2) => { pernas(g, c2, 1.2, 0.35, 0.8, 0.04); bx(g, c1, 1.25, 0.05, 0.38, 0, 0.8, 0); }, 'Aparador estreito'],
  sapateira: [(g, c1, c2, c3) => { bx(g, c1, 0.9, 1.0, 0.32); for (let k = 0; k < 3; k++) for (const x of [-0.2, 0.2]) bx(g, [c3, '#212121', '#e53935'][k], 0.14, 0.1, 0.25, x, 0.08 + k * 0.32, 0.18, 0.02); }, 'Sapateira com sapatos'],
  banqueta: [(g, c1, c2) => { pernas(g, c2, 0.36, 0.36, 0.72, 0.035); bx(g, c1, 0.4, 0.05, 0.4, 0, 0.72, 0, 0.02); }, 'Banqueta alta de balcão'],
};
const membrosMovel = {};
for (const [t, [fn, desc]] of Object.entries(MOVEIS)) for (const [e, [c1, c2, c3]] of Object.entries(ESTILOS_MOVEL)) membrosMovel[`${t}_${e}`] = { tipo: t, cor: c1, c2, c3, desc: `${desc} (${e})` };
familia('movel', 'interior', membrosMovel, (g, o) => MOVEIS[o.tipo][0](g, o.cor, o.c2, o.c3), `<movel>_<estilo> · móveis ${Object.keys(MOVEIS).join(', ')} · estilos madeira, branco, preto.`);

// ---------------- ROCHA ----------------
const TIPOS_ROCHA = { granito: ['#9a9a9a', '#e6e6e6'], arenito: ['#d7a86e', '#b98950'], basalto: ['#45484c', '#2f3134'], calcario: ['#e6ddc6', '#cbbf9f'], marmore: ['#f3f3f1', '#b9bdc2'], ardosia: ['#5d6f7a', '#46545c'], laterita: ['#b45a34', '#8a3f22'] };
const FORMAS_ROCHA = { redonda: [1.1, 0.85, 1.0], alta: [0.7, 1.7, 0.7], chata: [1.5, 0.45, 1.2], pontuda: [0.8, 1.5, 0.8], rachada: [1.2, 0.9, 1.0], pilha: [0.9, 0.6, 0.9] };
function pedra(g, cor, s, semente, x = 0, y = 0, z = 0, ponta = 0) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const h = Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719 + semente) * 43758.5453; // mesmo vértice → mesmo deslocamento (sem rachar)
    const k = 0.78 + 0.32 * (h - Math.floor(h));
    v.multiplyScalar(k);
    if (ponta && v.y > 0) { v.x *= 1 - v.y * ponta; v.z *= 1 - v.y * ponta; }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return mesh(geo, cor, { pos: [x, y, z], scale: s, parent: g });
}
function rocha(g, o) {
  const [sx, sy, sz] = FORMAS_ROCHA[o.forma]; const sem = o.forma.length * 13 + o.cor.charCodeAt(2);
  if (o.forma === 'pilha') { pedra(g, o.cor, [1.1, 0.55, 1.0], sem, 0, 0.5, 0); pedra(g, o.c2, [0.75, 0.42, 0.7], sem + 1, 0.15, 1.3, 0.05); pedra(g, o.cor, [0.45, 0.3, 0.45], sem + 2, -0.05, 1.85, 0); return; }
  if (o.forma === 'rachada') { pedra(g, o.cor, [sx * 0.55, sy, sz], sem, -0.62, sy, 0); pedra(g, o.c2, [sx * 0.5, sy * 0.95, sz], sem + 5, 0.62, sy * 0.95, 0.05); return; }
  pedra(g, o.cor, [sx, sy, sz], sem, 0, sy, 0, o.forma === 'pontuda' ? 0.55 : 0);
  if (o.forma !== 'alta') ball(g, o.c2, 0.25, sx * 0.55, sy * 0.4, sz * 0.5, [1, 0.6, 1], 0);
}
const membrosRocha = {};
for (const [f] of Object.entries(FORMAS_ROCHA)) for (const [t, [c1, c2]] of Object.entries(TIPOS_ROCHA)) membrosRocha[`rocha_${f}_${t}`] = { forma: f, cor: c1, c2, desc: `Rocha ${f} de ${t}` };
familia('rocha', 'natureza', membrosRocha, rocha, 'rocha_<forma>_<tipo> · formas redonda, alta, chata, pontuda, rachada, pilha · tipos granito, arenito, basalto, calcario, marmore, ardosia, laterita.');

// ---------------- 28 ANIMAIS (família dos quadrúpedes) ----------------
const ANIMAIS = {
  tatu: { L: 0.6, H: 0.28, W: 0.36, perna: 0.12, cor: '#9e8a74', listras: '#7d6a55', orelhas: 'pontuda', cauda: 'fina', desc: 'Tatu (cerrado, cava buracos)' },
  quati: { L: 0.55, H: 0.26, W: 0.22, perna: 0.22, cor: '#a0663a', barriga: '#e0c09a', focinho: { cor: '#4e342e', tam: [0.06, 0.06, 0.16] }, orelhas: 'redonda', cauda: 'peluda', desc: 'Quati de focinho comprido' },
  cutia: { L: 0.5, H: 0.28, W: 0.22, perna: 0.24, cor: '#c98b4e', orelhas: 'redonda', cauda: 'curta', desc: 'Cutia (roedor da mata)' },
  paca: { L: 0.6, H: 0.32, W: 0.28, perna: 0.2, cor: '#7a4e2e', manchas: ['#f5f0e6', '#f5f0e6', '#f5f0e6'], orelhas: 'redonda', cauda: 'curta', desc: 'Paca de pintas brancas' },
  gamba: { L: 0.45, H: 0.22, W: 0.2, perna: 0.14, cor: '#4a4a4a', barriga: '#e8e8e8', corCabeca: '#efefef', orelhas: 'redonda', cauda: 'fina', desc: 'Gambá (marsupial brasileiro)' },
  bufalo: { L: 2.0, H: 0.9, W: 0.85, perna: 0.7, cor: '#2e2e2e', chifres: '#d7ccc8', orelhas: 'vaca', cauda: 'tufo', pescoco: 0.2, pescocoAng: 0.8, pernaGrossa: 0.17, desc: 'Búfalo (Marajó)' },
  bisao: { L: 2.1, H: 1.1, W: 0.9, perna: 0.65, cor: '#5d4037', juba: '#3e2723', chifres: '#212121', orelhas: 'vaca', cauda: 'tufo', pernaGrossa: 0.18, desc: 'Bisão de juba' },
  guepardo: { L: 1.2, H: 0.36, W: 0.28, perna: 0.62, cor: '#e8b86a', barriga: '#f5e6c8', manchas: ['#2b2b2b', '#2b2b2b', '#2b2b2b'], orelhas: 'redonda', cauda: 'fina', desc: 'Guepardo (o mais rápido em terra)' },
  hiena: { L: 1.1, H: 0.5, W: 0.4, perna: 0.55, cor: '#b59a6c', manchas: ['#4e3b26', '#4e3b26'], orelhas: 'redonda', cauda: 'peluda', desc: 'Hiena pintada' },
  leopardo: { L: 1.3, H: 0.45, W: 0.36, perna: 0.5, cor: '#e0b25a', barriga: '#f7e7c4', manchas: ['#3e2723', '#3e2723', '#3e2723'], orelhas: 'redonda', cauda: 'fina', desc: 'Leopardo' },
  lince: { L: 0.9, H: 0.4, W: 0.3, perna: 0.45, cor: '#c9a77c', orelhas: 'pontuda', cauda: 'curta', desc: 'Lince de orelhas pontudas' },
  rena: { L: 1.6, H: 0.7, W: 0.55, perna: 0.75, cor: '#8d6e63', barriga: '#e0d5c8', galhada: '#d7ccc8', orelhas: 'pontuda', cauda: 'curta', pescoco: 0.3, pescocoAng: 0.9, desc: 'Rena com galhada (frio, Natal)' },
  iaque: { L: 1.9, H: 0.95, W: 0.85, perna: 0.55, cor: '#3e2723', la: true, chifres: '#eeeeee', orelhas: 'vaca', cauda: 'tufo', desc: 'Iaque peludo das montanhas' },
  alpaca: { L: 1.0, H: 0.6, W: 0.45, perna: 0.65, cor: '#efe0c8', la: true, orelhas: 'pontuda', cauda: 'curta', pescoco: 0.55, pescocoAng: 1.3, desc: 'Alpaca de lã' },
  cervo_pantanal: { L: 1.6, H: 0.7, W: 0.5, perna: 0.85, cor: '#b5651d', corPerna: '#3e2723', galhada: '#e0d0b0', orelhas: 'pontuda', cauda: 'curta', pescoco: 0.3, pescocoAng: 0.9, desc: 'Cervo-do-pantanal' },
  antilope: { L: 1.3, H: 0.55, W: 0.4, perna: 0.8, cor: '#c8915a', barriga: '#ffffff', chifres: '#3e2723', orelhas: 'pontuda', cauda: 'fina', desc: 'Antílope da savana' },
  gnu: { L: 1.8, H: 0.85, W: 0.6, perna: 0.8, cor: '#5f6670', juba: '#2b2b2b', chifres: '#2b2b2b', orelhas: 'vaca', cauda: 'tufo', desc: 'Gnu (migração na savana)' },
  suricato: { L: 0.3, H: 0.14, W: 0.12, perna: 0.12, cor: '#c9a77c', listras: '#8d6e4e', orelhas: 'redonda', cauda: 'fina', desc: 'Suricato' },
  furao: { L: 0.45, H: 0.14, W: 0.13, perna: 0.1, cor: '#e8dcc8', corCabeca: '#8d6e4e', orelhas: 'redonda', cauda: 'peluda', desc: 'Furão' },
  castor: { L: 0.7, H: 0.32, W: 0.35, perna: 0.14, cor: '#6d4c41', orelhas: 'redonda', cauda: 'curta', desc: 'Castor (constrói represas)' },
  lontra: { L: 0.8, H: 0.22, W: 0.2, perna: 0.14, cor: '#5d4037', barriga: '#bcaaa4', orelhas: 'redonda', cauda: 'fina', desc: 'Lontra de rio' },
  texugo: { L: 0.7, H: 0.28, W: 0.32, perna: 0.15, cor: '#9e9e9e', corCabeca: '#f5f5f5', orelhas: 'redonda', cauda: 'curta', desc: 'Texugo' },
  ourico: { L: 0.3, H: 0.16, W: 0.2, perna: 0.06, cor: '#6d5240', la: true, orelhas: 'redonda', cauda: 'curta', desc: 'Ouriço' },
  hamster: { L: 0.14, H: 0.1, W: 0.1, perna: 0.03, cor: '#e0a85a', barriga: '#ffffff', orelhas: 'redonda', cauda: 'curta', desc: 'Hamster' },
  rato: { L: 0.2, H: 0.08, W: 0.07, perna: 0.04, cor: '#9e9e9e', orelhas: 'redonda', cauda: 'fina', desc: 'Rato' },
  porco_espinho: { L: 0.6, H: 0.3, W: 0.35, perna: 0.14, cor: '#3e2723', la: true, orelhas: 'redonda', cauda: 'curta', desc: 'Porco-espinho' },
  touro: { L: 2.0, H: 0.95, W: 0.85, perna: 0.75, cor: '#2b2b2b', chifres: '#f1e3c6', focinho: { cor: '#5d4037', tam: [0.36, 0.2, 0.14] }, orelhas: 'vaca', cauda: 'tufo', pernaGrossa: 0.18, desc: 'Touro' },
  jaguatirica: { L: 0.9, H: 0.32, W: 0.26, perna: 0.38, cor: '#d9a55c', manchas: ['#3e2723', '#3e2723', '#3e2723'], orelhas: 'redonda', cauda: 'fina', desc: 'Jaguatirica (felino brasileiro)' },
};
for (const [id, a] of Object.entries(ANIMAIS)) {
  const o = { pescoco: 0.1, ...a, cabeca: a.cabeca || [a.W * 0.95, a.H * 0.74, a.L * 0.34] };
  o.focinho ||= { cor: a.barriga || a.cor, tam: [o.cabeca[0] * 0.5, o.cabeca[1] * 0.42, o.cabeca[2] * 0.45] };
  register(id, {
    category: 'animais', familia: 'quadrupede', label: cap(leg(id)), description: `${a.desc}. Anda sozinho ao se mover (patas), mexe a cabeça e o rabo.`,
    params: { escala: [1, 'tamanho'], fase: [0, 'desencontra o balanço de vários animais iguais'], comportamento: ['normal', 'normal | pastar (come no chão) | descansar (deitado)'] },
    variants: { filhote: { escala: 0.55 }, grande: { escala: 1.4 }, pastando: { comportamento: 'pastar' }, deitado: { comportamento: 'descansar' } },
    make(g, p) { quadrupede(g, o, p); },
  });
}
