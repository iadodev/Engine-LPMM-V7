// Peças da V4: cabelos, chapéus, roupas, calçados, acessórios e itens de mão novos.
// Tudo é opcional: um personagem antigo (sem os campos novos) sai exatamente igual.
//
// Campos novos do makeCharacter:
//   hair.style:   + afro, buzz, mohawk, braids, bob, pigtails, spiky, long_curly, side_part, top_knot, dreads
//   hat.type:     + boina, chapeu_sol, capacete_moto, touca_cirurgica, viseira, cowboy, bandana, capacete_bike, chapeu_coco, tiara, fone, coroa
//   top.type:     camiseta (padrão) | camisa | polo | regata | jaleco | terno | moletom | casaco | vestido | macacao | uniforme
//   top.detail:   cor de detalhe (gola, lapela, bolso)   top.tie: cor da gravata (terno/camisa)
//   bottom.type:  + saia_longa
//   calcado:      tenis | bota | salto | sandalia | chinelo | social   (cor continua em "shoes")
//   acessorios:   [ 'mochila', 'mochila_escolar', 'bolsa', 'pochete', 'colete_refletivo', 'avental', 'gravata', 'cracha',
//                   'estetoscopio', 'relogio', 'cachecol', 'mascara', 'oculos_sol', 'oculos_protecao', 'luvas',
//                   'cinto_ferramentas', 'cinto', 'bolsa_entrega', 'colar', 'brincos', 'pulseira',
//                   'colete_salva_vidas' ]  (ou { tipo, cor }; colete de avião cheio: { tipo: 'colete_salva_vidas', inflado: true })

import { mochila, grupo } from '../scenery/produtos74.js';
import * as THREE from 'three';
import { DIMS, headSurface } from './skeleton.js';
import { rbox, sphere, cylinder, torus, shell, mesh, ico } from './helpers.js';

const H = DIMS.head;
const cone = (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg);

export const HAIR_STYLES_V4 = ['afro', 'buzz', 'mohawk', 'braids', 'bob', 'pigtails', 'spiky', 'long_curly', 'side_part', 'top_knot', 'dreads'];
// chapéus que não cobrem o cabelo (o cabelo continua inteiro por baixo)
export const HAT_NAO_COBRE = ['fone', 'tiara', 'viseira', 'coroa'];
export const HAT_TYPES_V4 = ['boina', 'chapeu_sol', 'capacete_moto', 'touca_cirurgica', 'viseira', 'cowboy', 'bandana', 'capacete_bike', 'chapeu_coco', 'tiara', 'fone', 'coroa'];
export const TOP_TYPES = ['camiseta', 'camisa', 'polo', 'regata', 'jaleco', 'terno', 'moletom', 'casaco', 'vestido', 'macacao', 'uniforme'];
export const SHOE_TYPES = ['tenis', 'bota', 'salto', 'sandalia', 'chinelo', 'social'];
export const ACCESSORIES = ['mochila', 'mochila_escolar', 'bolsa', 'pochete', 'colete_refletivo', 'colete_salva_vidas', 'avental', 'gravata', 'cracha', 'estetoscopio', 'relogio', 'cachecol', 'mascara',
  'oculos_sol', 'oculos_protecao', 'luvas', 'cinto_ferramentas', 'cinto', 'bolsa_entrega', 'colar', 'brincos', 'pulseira'];
export const HELD_ITEMS_V4 = ['caixa', 'sacola', 'prato', 'bandeja', 'vassoura', 'chave_inglesa', 'serrote', 'furadeira', 'pacote', 'camera_foto', 'binoculo', 'mapa', 'garrafa', 'copo',
  'sorvete', 'raquete', 'enxada', 'balde', 'esfregao', 'lanterna', 'extintor', 'apito', 'notebook', 'pasta', 'vara_pesca', 'violao', 'tesoura', 'seringa', 'termometro',
  'frigideira', 'espatula', 'maca', 'pao', 'jornal', 'caneta', 'leitor', 'tijolo', 'trena', 'pipeta', 'muda', 'cesta', 'cafe', 'pincel_quadro', 'controle', 'mangueira'];

// ---------- cabelos ----------
function casca(parent, color, { esc = 1.07, tilt = -0.55, theta = 1.75, covered = false }) {
  const g = new THREE.Group();
  g.position.set(0, H.cy, 0);
  g.rotation.x = covered ? -0.3 : tilt;
  g.scale.set(H.rx * esc, H.ry * esc, H.rz * esc);
  parent.add(g);
  mesh(covered ? shell(1.25, 0.9, Math.PI, Math.PI) : shell(0, theta), color, { parent: g });
  return g;
}
// devolve true se tratou o estilo
export function addHairV4(parent, style, color, hat = 'none') {
  if (!HAIR_STYLES_V4.includes(style)) return false;
  const covered = hat && hat !== 'none';
  const cy = H.cy;
  switch (style) {
    case 'buzz': casca(parent, color, { esc: 1.03, tilt: -0.45, theta: 1.6, covered }); break;
    case 'afro': {
      if (covered) { casca(parent, color, { covered: true, esc: 1.2 }); break; }
      casca(parent, color, { esc: 1.1, tilt: -0.6, theta: 1.85 });
      // volume arredondado: bolhas sobre o alto, as laterais e a nuca (a testa e o rosto ficam livres)
      for (let i = 0; i < 22; i++) {
        const u = i / 21; const th = Math.acos(1 - u * 1.35); const ph = i * 2.39996;
        const x = Math.sin(th) * Math.cos(ph); const y = Math.cos(th); const z = Math.sin(th) * Math.sin(ph);
        if (z > 0.35 && y < 0.75) continue;
        mesh(sphere(0.13, 7, 5), color, { pos: [x * H.rx * 1.12, cy + 0.03 + y * H.ry * 1.12, z * H.rz * 1.12 - 0.03], parent });
      }
      break;
    }
    case 'mohawk':
      casca(parent, color, { esc: 1.02, tilt: -0.4, theta: 1.5, covered });
      if (!covered) for (let i = 0; i < 6; i++) {
        const a = -0.35 + i * 0.38;
        mesh(rbox(0.06, 0.13, 0.09, 0.02), color, { pos: [0, cy + H.ry * 1.05 * Math.cos(a), -H.rz * 1.05 * Math.sin(a)], rot: [-a, 0, 0], parent });
      }
      break;
    case 'braids':
      casca(parent, color, { covered });
      for (const sx of [1, -1]) for (let k = 0; k < 6; k++) mesh(sphere(0.042 - k * 0.003, 6, 5), color, { pos: [sx * 0.15, 0.2 - k * 0.075, -0.18 - k * 0.012], parent });
      break;
    case 'bob':
      casca(parent, color, { covered, esc: 1.09 });
      mesh(rbox(0.44, 0.3, 0.1, 0.04), color, { pos: [0, 0.18, -0.17], parent });
      for (const sx of [1, -1]) mesh(rbox(0.07, 0.3, 0.26, 0.03), color, { pos: [sx * 0.24, 0.2, -0.04], parent });
      break;
    case 'pigtails':
      casca(parent, color, { covered });
      for (const sx of [1, -1]) { mesh(sphere(0.07, 8, 6), color, { pos: [sx * 0.27, 0.33, -0.06], parent }); mesh(cone(0.06, 0.22, 7), color, { pos: [sx * 0.3, 0.2, -0.08], rot: [Math.PI, 0, sx * 0.3], parent }); mesh(sphere(0.025), '#ff6b81', { pos: [sx * 0.25, 0.36, -0.04], parent }); }
      break;
    case 'spiky':
      casca(parent, color, { covered });
      if (!covered) for (let i = 0; i < 9; i++) { const a = -0.2 + (i % 5) * 0.35; const s = i < 5 ? 0 : (i % 2 ? 1 : -1) * 0.12; mesh(cone(0.05, 0.14, 5), color, { pos: [s, cy + H.ry * 1.02 * Math.cos(a), -H.rz * 1.02 * Math.sin(a)], rot: [-a - 0.3, 0, s * 2], parent }); }
      break;
    case 'long_curly': {
      if (covered) { casca(parent, color, { covered: true }); } else {
        const dirs = [[0, 1, 0], [0.5, 0.85, 0.1], [-0.5, 0.85, 0.1], [0.85, 0.5, -0.1], [-0.85, 0.5, -0.1], [0, 0.6, -0.8], [0.55, 0.55, -0.65], [-0.55, 0.55, -0.65], [0, 0.85, 0.45]];
        for (const [x, y, z] of dirs) mesh(sphere(0.1), color, { pos: [x * H.rx, cy + y * H.ry, z * H.rz], parent });
      }
      for (let k = 0; k < 8; k++) mesh(sphere(0.085, 7, 5), color, { pos: [((k % 3) - 1) * 0.13, 0.12 - Math.floor(k / 3) * 0.12, -0.2], parent });
      for (const sx of [1, -1]) mesh(sphere(0.08, 7, 5), color, { pos: [sx * 0.24, 0.12, -0.06], parent });
      break;
    }
    case 'side_part':
      casca(parent, color, { covered });
      if (!covered) { const s = headSurface(0.06, 0.37, 0.015); mesh(rbox(0.3, 0.05, 0.06, 0.02), color, { pos: s.pos, rot: [s.pitch, 0, -0.25], parent }); }
      break;
    case 'top_knot':
      casca(parent, color, { covered });
      if (!covered) mesh(sphere(0.09, 8, 6), color, { pos: [0, cy + H.ry + 0.06, -0.02], parent });
      break;
    case 'dreads':
      casca(parent, color, { covered });
      for (let k = 0; k < 12; k++) {
        const a = Math.PI * 0.35 + (k / 11) * Math.PI * 1.3;
        mesh(cylinder(0.022, 0.02, 0.34, 5), color, { pos: [Math.cos(a) * 0.22, 0.14, -Math.abs(Math.sin(a)) * 0.2 - 0.02], parent });
      }
      break;
    default: return false;
  }
  return true;
}

// ---------- chapéus ----------
export function addHatV4(parent, type, color) {
  if (!HAT_TYPES_V4.includes(type)) return false;
  const g = new THREE.Group();
  g.position.set(0, H.cy, 0);
  g.rotation.x = -0.3;
  parent.add(g);
  const M = (geo, cor, o = {}) => mesh(geo, cor, { ...o, parent: g });
  switch (type) {
    case 'boina': M(sphere(0.27, 12, 6), color, { pos: [0.02, H.ry * 0.86, 0], scale: [1.12, 0.32, 1.08], rot: [0, 0, -0.18] }); M(cylinder(0.015, 0.015, 0.04, 5), color, { pos: [0.02, H.ry * 0.98, 0] }); break;
    case 'chapeu_sol': M(cylinder(0.5, 0.5, 0.02, 18), color, { pos: [0, H.ry * 0.62, 0] }); M(cylinder(0.2, 0.23, 0.17, 14), color, { pos: [0, H.ry * 0.62 + 0.09, 0] }); M(cylinder(0.232, 0.232, 0.045, 14), '#e57373', { pos: [0, H.ry * 0.62 + 0.03, 0] }); break;
    case 'capacete_moto': M(shell(0, 1.75, 0, Math.PI * 2, 14, 8), color, { scale: [H.rx * 1.25, H.ry * 1.25, H.rz * 1.25] }); M(rbox(0.36, 0.06, 0.1, 0.02), '#263238', { pos: [0, H.ry * 0.72, H.rz * 0.95], rot: [-0.5, 0, 0] }); break;
    case 'touca_cirurgica': M(shell(0, 1.45, 0, Math.PI * 2, 12, 6), color, { scale: [H.rx * 1.08, H.ry * 1.1, H.rz * 1.08] }); break;
    case 'viseira': M(torus(H.rx * 1.02, 0.025, Math.PI * 2, 4, 16), color, { pos: [0, H.ry * 0.55, 0], rot: [Math.PI / 2, 0, 0], scale: [1, H.rz / H.rx, 1] }); M(rbox(0.28, 0.02, 0.15, 0.008), color, { pos: [0, H.ry * 0.55, H.rz * 1.05 + 0.04], rot: [0.12, 0, 0] }); break;
    case 'cowboy': M(cylinder(0.42, 0.42, 0.025, 16), color, { pos: [0, H.ry * 0.66, 0], scale: [1, 1, 0.85] }); for (const s of [-1, 1]) M(rbox(0.12, 0.02, 0.5, 0.008), color, { pos: [s * 0.36, H.ry * 0.66 + 0.05, 0], rot: [0, 0, s * 0.6] }); M(cylinder(0.19, 0.22, 0.2, 12), color, { pos: [0, H.ry * 0.66 + 0.1, 0] }); M(cylinder(0.225, 0.225, 0.035, 12), '#4e342e', { pos: [0, H.ry * 0.66 + 0.03, 0] }); break;
    case 'bandana': M(shell(0, 1.3, 0, Math.PI * 2, 12, 6), color, { scale: [H.rx * 1.07, H.ry * 1.08, H.rz * 1.07] }); M(sphere(0.05), color, { pos: [0, H.ry * 0.3, -H.rz * 1.05] }); M(rbox(0.05, 0.14, 0.02, 0.01), color, { pos: [0.03, H.ry * 0.12, -H.rz * 1.06], rot: [0.2, 0, 0.3] }); break;
    case 'capacete_bike': M(shell(0, 1.4, 0, Math.PI * 2, 12, 6), color, { scale: [H.rx * 1.16, H.ry * 1.2, H.rz * 1.22] }); for (const x of [-0.08, 0, 0.08]) M(rbox(0.03, 0.02, 0.32, 0.008), '#212121', { pos: [x, H.ry * 1.18, -0.02] }); M(rbox(0.26, 0.02, 0.08, 0.008), color, { pos: [0, H.ry * 0.58, H.rz * 1.15], rot: [0.25, 0, 0] }); break;
    case 'chapeu_coco': M(shell(0, Math.PI / 2, 0, Math.PI * 2, 12, 6), color, { pos: [0, H.ry * 0.55, 0], scale: [0.25, 0.26, 0.25] }); M(cylinder(0.31, 0.31, 0.02, 14), color, { pos: [0, H.ry * 0.55, 0] }); break;
    case 'tiara': M(torus(H.rx * 1.04, 0.018, Math.PI, 4, 12), color, { pos: [0, 0.03, 0.04], rot: [0, Math.PI / 2, 0], scale: [H.rz / H.rx, H.ry / H.rx, 1] }); break;
    case 'fone': M(torus(H.rx * 1.12, 0.022, Math.PI, 4, 12), color, { pos: [0, 0, 0], rot: [0, Math.PI / 2, 0], scale: [1, H.ry / H.rx * 1.05, 1] }); for (const s of [-1, 1]) M(cylinder(0.07, 0.07, 0.05, 10), color, { pos: [s * H.rx * 1.08, -0.02, 0], rot: [0, 0, Math.PI / 2] }); break;
    case 'coroa': M(cylinder(0.17, 0.17, 0.08, 10, 1), color || '#ffca28', { pos: [0, H.ry * 0.95, 0] }); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; M(cone(0.035, 0.09, 4), color || '#ffca28', { pos: [Math.cos(a) * 0.15, H.ry * 0.95 + 0.08, Math.sin(a) * 0.15] }); } break;
    default: return false;
  }
  return true;
}

// ---------- roupas (por cima do corpo base) ----------
export function vestirTopo(c, joints) {
  const t = c.top.type;
  if (!t || t === 'camiseta') return;
  const w = c.build; const cor = c.top.color; const det = c.top.detail || '#ffffff';
  const ch = joints.chest; const sp = joints.spine; const hp = joints.hips;
  const frente = (parent, geo, color, x, y, z, rot) => mesh(geo, color, { pos: [x, y, z], rot, parent });
  if (t === 'camisa' || t === 'polo' || t === 'uniforme') {
    for (const s of [-1, 1]) frente(ch, rbox(0.1, 0.05, 0.03, 0.01), det, s * 0.05, 0.3, 0.12, [0.3, 0, s * 0.5]);
    if (t !== 'polo') for (let k = 0; k < 3; k++) frente(ch, sphere(0.012, 5, 4), det, 0, 0.24 - k * 0.08, 0.135);
    if (t === 'uniforme') { frente(ch, rbox(0.1, 0.08, 0.02, 0.008), det, 0.12 * w, 0.2, 0.13); frente(ch, rbox(0.05, 0.05, 0.02, 0.008), '#ffd54f', -0.12 * w, 0.22, 0.13); }
  }
  if (t === 'jaleco' || t === 'terno' || t === 'casaco') {
    const comp = t === 'jaleco' ? 0.48 : t === 'casaco' ? 0.26 : 0.18;
    // abas que descem do quadril (balançam com o corpo, não com as pernas)
    for (const s of [-1, 1]) frente(hp, rbox(0.19 * w, comp, 0.25, 0.03), cor, s * 0.095 * w, 0.1 - comp / 2, 0.005);
    frente(hp, rbox(0.37 * w, comp, 0.04, 0.02), cor, 0, 0.1 - comp / 2, -0.115);
    for (const s of [-1, 1]) frente(ch, rbox(0.06, 0.24, 0.02, 0.01), t === 'jaleco' ? '#eceff1' : det, s * 0.07, 0.17, 0.135, [0, 0, s * 0.35]);
    if (t === 'terno') { frente(ch, rbox(0.09, 0.2, 0.02, 0.008), '#ffffff', 0, 0.2, 0.128); if (c.top.tie !== false) frente(ch, rbox(0.045, 0.2, 0.025, 0.01), c.top.tie || '#c62828', 0, 0.19, 0.14); }
    if (t === 'jaleco') frente(ch, rbox(0.09, 0.07, 0.02, 0.008), '#e3f2fd', 0.12 * w, 0.12, 0.135);
    if (t === 'casaco') frente(ch, rbox(0.015, 0.3, 0.02, 0.006), det, 0, 0.14, 0.135);
  }
  if (t === 'moletom') {
    frente(ch, sphere(0.13, 8, 6), cor, 0, 0.31, -0.12, undefined).scale.set(1.3, 0.6, 0.8);
    frente(sp, rbox(0.22 * w, 0.09, 0.03, 0.02), cor, 0, 0.06, 0.12);
  }
  if (t === 'vestido') mesh(cylinder(0.2 * w, 0.3 * w, 0.3, 10), cor, { pos: [0, -0.09, 0], parent: hp });
  if (t === 'macacao') {
    const cb = c.bottom.color;
    frente(ch, rbox(0.24 * w, 0.2, 0.03, 0.02), cb, 0, 0.08, 0.13);
    for (const s of [-1, 1]) frente(ch, rbox(0.04, 0.3, 0.27, 0.01), cb, s * 0.1 * w, 0.17, 0);
    frente(sp, rbox(0.37 * w, 0.24, 0.24, 0.05), cb, 0, 0.09, 0);
  }
}

// calçado: substitui a malha do pé (devolve true se tratou)
export function calcar(c, footJoint) {
  const tipo = c.calcado;
  if (!tipo || !SHOE_TYPES.includes(tipo)) return false;
  const w = c.build; const cor = c.shoes;
  const M = (geo, color, pos, rot) => mesh(geo, color, { pos, rot, parent: footJoint });
  switch (tipo) {
    case 'tenis': M(rbox(0.14 * w, 0.09, 0.25, 0.045), cor, [0, -0.04, 0.05]); M(rbox(0.145 * w, 0.035, 0.26, 0.015), '#fafafa', [0, -0.085, 0.05]); M(rbox(0.06, 0.012, 0.08, 0.004), '#fafafa', [0, -0.0, 0.1]); break;
    case 'bota': M(rbox(0.15 * w, 0.11, 0.26, 0.045), cor, [0, -0.045, 0.05]); M(rbox(0.135 * w, 0.18, 0.15, 0.04), cor, [0, 0.07, 0.0]); M(rbox(0.155 * w, 0.03, 0.27, 0.01), '#3e2723', [0, -0.09, 0.05]); break;
    case 'salto': M(rbox(0.12 * w, 0.07, 0.23, 0.035), cor, [0, -0.035, 0.06]); M(rbox(0.04, 0.07, 0.04, 0.01), cor, [0, -0.07, -0.05]); break;
    case 'sandalia': M(rbox(0.13 * w, 0.07, 0.24, 0.035), c.skin, [0, -0.03, 0.05]); M(rbox(0.14 * w, 0.025, 0.26, 0.01), cor, [0, -0.08, 0.05]); for (const z of [0.0, 0.1]) M(rbox(0.142 * w, 0.02, 0.025, 0.005), cor, [0, -0.02, z]); break;
    case 'chinelo': M(rbox(0.13 * w, 0.07, 0.24, 0.035), c.skin, [0, -0.03, 0.05]); M(rbox(0.14 * w, 0.02, 0.26, 0.008), cor, [0, -0.085, 0.05]); M(rbox(0.02, 0.025, 0.1, 0.005), cor, [0, -0.01, 0.1], [0, 0.3, 0]); break;
    case 'social': M(rbox(0.14 * w, 0.1, 0.26, 0.04), cor, [0, -0.045, 0.055]); M(rbox(0.145 * w, 0.02, 0.27, 0.006), '#111111', [0, -0.09, 0.055]); break;
    default: return false;
  }
  return true;
}

// ---------- acessórios ----------
export function addAcessorios(c, joints, head) {
  for (const a0 of c.acessorios || []) {
    const a = typeof a0 === 'string' ? { tipo: a0 } : a0;
    const w = c.build;
    const ch = joints.chest; const hp = joints.hips;
    const M = (parent, geo, cor, pos, rot, scale) => mesh(geo, cor, { pos, rot, scale, parent });
    switch (a.tipo) {
      case 'mochila': case 'mochila_escolar': {
        const cor = a.cor || (a.tipo === 'mochila' ? '#455a64' : '#e53935');
        const s = a.tipo === 'mochila' ? 1 : 0.85;
        if (c.v74) {
          const bolsa=grupo(ch,0,-.064,-.216);
          bolsa.rotation.y=Math.PI;bolsa.scale.set(.91*w*s,.85*s,.86);
          mochila(bolsa,{cor});
          for (const x of [-.11,.11]) M(ch,rbox(.04,.32,.03,.01),'#263238',[x*w,.15,.13]);
          break;
        }
        M(ch, rbox(0.32 * w * s, 0.36 * s, 0.16, 0.05), cor, [0, 0.12, -0.2]);
        M(ch, rbox(0.24 * w * s, 0.14 * s, 0.06, 0.03), a.tipo === 'mochila' ? '#37474f' : '#ffeb3b', [0, 0.02, -0.29]);
        for (const x of [-0.11, 0.11]) M(ch, rbox(0.04, 0.32, 0.03, 0.01), '#263238', [x * w, 0.15, 0.13]);
        break;
      }
      case 'bolsa_entrega': M(ch, rbox(0.42 * w, 0.42, 0.34, 0.04), a.cor || '#e53935', [0, 0.16, -0.3]); M(ch, rbox(0.3, 0.12, 0.02, 0.01), '#ffffff', [0, 0.2, -0.475]); for (const x of [-0.12, 0.12]) M(ch, rbox(0.04, 0.32, 0.03, 0.01), '#212121', [x * w, 0.15, 0.13]); break;
      case 'bolsa': M(ch, rbox(0.035, 0.5, 0.03, 0.01), '#4e342e', [0.02, 0.12, 0.135], [0, 0, 0.75]); M(hp, rbox(0.08, 0.2, 0.24, 0.04), a.cor || '#8d6e63', [0.24 * w, 0.0, 0.0]); break;
      case 'pochete': M(hp, rbox(0.2, 0.09, 0.08, 0.03), a.cor || '#212121', [0, 0.06, 0.14]); M(hp, rbox(0.36 * w, 0.025, 0.24, 0.01), '#212121', [0, 0.08, 0]); break;
      case 'colete_refletivo': {
        const cor = a.cor || '#ff9800';
        M(ch, rbox(0.45 * w, 0.31, 0.275, 0.06), cor, [0, 0.12, 0]);
        M(joints.spine, rbox(0.38 * w, 0.2, 0.245, 0.05), cor, [0, 0.1, 0]);
        for (const y of [0.06, 0.18]) M(ch, rbox(0.455 * w, 0.03, 0.28, 0.01), '#e0e0e0', [0, y, 0]);
        break;
      }
      case 'colete_salva_vidas': { // de avião: duas abas no peito e gola; { tipo, inflado: true } enche
        const cor = a.cor || '#fdd835'; const e = a.inflado ? 0.13 : 0.03; const z = 0.135 + e / 2; const y = a.inflado ? 0.11 : 0.09;
        for (const s of [-1, 1]) M(ch, rbox(0.165 * w, 0.34, e, Math.min(0.06, e * 0.45)), cor, [s * 0.1 * w, y, z]);
        for (const s of [-1, 1]) M(ch, rbox(0.1 * w, a.inflado ? 0.1 : 0.03, 0.3, a.inflado ? 0.045 : 0.012), cor, [s * 0.13 * w, 0.29, 0.02]);
        M(ch, rbox(0.34 * w, 0.12, a.inflado ? 0.12 : 0.03, a.inflado ? 0.05 : 0.012), cor, [0, 0.27, a.inflado ? -0.18 : -0.145]);
        M(joints.spine, rbox(0.4 * w, 0.035, 0.265, 0.01), '#263238', [0, 0.12, 0]);
        M(ch, rbox(0.05, 0.035, 0.012, 0.004), '#eceff1', [0.1 * w, 0.19, z + e / 2 + 0.004]);
        M(ch, cylinder(0.006, 0.006, 0.13, 5), '#b71c1c', [-0.07 * w, -0.1, z + e / 2]);
        M(ch, rbox(0.05, 0.04, 0.025, 0.008), '#e53935', [-0.07 * w, -0.175, z + e / 2]);
        break;
      }
      case 'avental': M(ch, rbox(0.3 * w, 0.24, 0.02, 0.01), a.cor || '#fafafa', [0, 0.1, 0.135]); M(hp, rbox(0.32 * w, 0.42, 0.02, 0.01), a.cor || '#fafafa', [0, -0.1, 0.125]); for (const s of [-1, 1]) M(ch, rbox(0.02, 0.12, 0.02, 0.005), a.cor || '#fafafa', [s * 0.1, 0.27, 0.13], [0, 0, s * 0.3]); break;
      case 'gravata': M(ch, rbox(0.045, 0.22, 0.025, 0.01), a.cor || '#c62828', [0, 0.17, 0.14]); M(ch, rbox(0.05, 0.04, 0.03, 0.01), a.cor || '#c62828', [0, 0.29, 0.135]); break;
      case 'cracha': M(ch, rbox(0.07, 0.09, 0.01, 0.004), '#ffffff', [-0.11 * w, 0.17, 0.14]); M(ch, rbox(0.05, 0.015, 0.012, 0.003), a.cor || '#1e88e5', [-0.11 * w, 0.2, 0.146]); M(ch, rbox(0.012, 0.16, 0.01, 0.003), a.cor || '#1e88e5', [-0.07 * w, 0.27, 0.135], [0, 0, -0.4]); break;
      case 'estetoscopio': M(joints.neck, torus(0.075, 0.012, Math.PI * 2, 4, 12), '#37474f', [0, 0.0, 0.01], [Math.PI / 2 + 0.3, 0, 0]); for (const s of [-1, 1]) M(ch, cylinder(0.01, 0.01, 0.18, 5), '#37474f', [s * 0.05, 0.22, 0.14]); M(ch, cylinder(0.03, 0.03, 0.015, 10), '#b0bec5', [0.05, 0.12, 0.145], [Math.PI / 2, 0, 0]); break;
      case 'relogio': M(joints.forearmL, rbox(0.11, 0.035, 0.11, 0.015), '#212121', [0, -0.22, 0]); M(joints.forearmL, rbox(0.05, 0.012, 0.05, 0.005), a.cor || '#90caf9', [0.05, -0.22, 0], [0, 0, Math.PI / 2]); break;
      case 'pulseira': M(joints.forearmR, torus(0.055, 0.01, Math.PI * 2, 4, 10), a.cor || '#ffca28', [0, -0.22, 0], [Math.PI / 2, 0, 0]); break;
      case 'cachecol': M(joints.neck, torus(0.075, 0.035, Math.PI * 2, 6, 12), a.cor || '#e53935', [0, 0.02, 0], [Math.PI / 2, 0, 0]); M(ch, rbox(0.08, 0.22, 0.03, 0.01), a.cor || '#e53935', [0.06, 0.22, 0.14], [0, 0, 0.1]); break;
      case 'colar': M(joints.neck, torus(0.085, 0.008, Math.PI * 2, 4, 14), a.cor || '#ffd54f', [0, -0.02, 0.02], [Math.PI / 2 + 0.35, 0, 0]); break;
      case 'brincos': for (const s of [-1, 1]) M(head, sphere(0.02, 6, 4), a.cor || '#ffd54f', [s * H.rx * 0.99, H.cy - 0.08, 0]); break;
      case 'mascara': { const s = headSurface(0, 0.12, 0.01); M(head, rbox(0.28, 0.13, 0.06, 0.03), a.cor || '#b3e5fc', s.pos, [s.pitch, 0, 0]); for (const sx of [-1, 1]) M(head, rbox(0.015, 0.015, 0.2, 0.005), '#eceff1', [sx * 0.2, 0.14, -0.02], [0, sx * 0.4, 0]); break; }
      case 'oculos_sol': for (const sx of [1, -1]) { const s = headSurface(sx * 0.1, 0.24, 0.012); M(head, sphere(0.058, 10, 6), '#1a1a1a', s.pos, [s.pitch, s.yaw, 0], [1, 0.75, 0.25]); } M(head, rbox(0.06, 0.012, 0.012, 0.004), '#1a1a1a', headSurface(0, 0.25, 0.015).pos); break;
      case 'oculos_protecao': { const s = headSurface(0, 0.24, 0.018); M(head, rbox(0.3, 0.09, 0.05, 0.03), '#b3e5fc', s.pos, [s.pitch, 0, 0]); M(head, torus(H.rx * 1.01, 0.012, Math.PI * 2, 4, 16), '#37474f', [0, 0.24, 0], [Math.PI / 2, 0, 0], [1, H.rz / H.rx, 1]); break; }
      case 'luvas': for (const s of ['L', 'R']) M(joints['hand' + s], sphere(0.062), a.cor || '#fdd835', [0, -0.035, 0]); break;
      case 'cinto': M(hp, rbox(0.36 * w, 0.04, 0.24, 0.01), a.cor || '#3e2723', [0, 0.1, 0]); M(hp, rbox(0.05, 0.04, 0.02, 0.005), '#ffd54f', [0, 0.1, 0.12]); break;
      case 'cinto_ferramentas':
        M(hp, rbox(0.37 * w, 0.05, 0.245, 0.01), '#6d4c41', [0, 0.1, 0]);
        for (const s of [-1, 1]) M(hp, rbox(0.08, 0.12, 0.07, 0.02), '#8d6e63', [s * 0.15 * w, 0.03, 0.1]);
        M(hp, rbox(0.02, 0.14, 0.02, 0.005), '#9e9e9e', [0.17 * w, 0.1, 0.12]); M(hp, rbox(0.05, 0.03, 0.03, 0.01), '#616161', [-0.15 * w, 0.12, 0.13]);
        break;
      default: break;
    }
  }
}

// ---------- itens de mão novos (grupo no ponto de pegada; "frente" = +Z da mão) ----------
export function addHeldV4(handJoint, kind) {
  if (!HELD_ITEMS_V4.includes(kind)) return false;
  const g = new THREE.Object3D();
  g.position.set(0, -0.05, 0.02);
  handJoint.add(g);
  const M = (geo, cor, o = {}) => mesh(geo, cor, { ...o, parent: g });
  const madeira = '#8d6e63'; const aco = '#90a4ae';
  switch (kind) {
    case 'caixa': M(rbox(0.32, 0.24, 0.26, 0.02), '#c8a165', { pos: [0, -0.08, 0.14] }); M(rbox(0.33, 0.03, 0.06, 0.005), '#a1887f', { pos: [0, 0.04, 0.14] }); break;
    case 'pacote': M(rbox(0.22, 0.16, 0.18, 0.02), '#d7b98e', { pos: [0, -0.06, 0.1] }); M(rbox(0.225, 0.02, 0.185, 0.004), '#5d4037', { pos: [0, -0.06, 0.1] }); break;
    case 'sacola': M(rbox(0.22, 0.26, 0.12, 0.02), '#f5f5f5', { pos: [0, -0.2, 0] }); M(torus(0.05, 0.008, Math.PI, 4, 8), '#bdbdbd', { pos: [0, -0.05, 0] }); M(sphere(0.05), '#e53935', { pos: [0.03, -0.06, 0.02] }); M(cylinder(0.02, 0.02, 0.12, 6), '#43a047', { pos: [-0.05, -0.05, 0] }); break;
    case 'prato': M(cylinder(0.12, 0.09, 0.02, 14), '#fafafa', { pos: [0, 0, 0.12] }); M(sphere(0.06, 8, 5), '#ffb74d', { pos: [0, 0.02, 0.12], scale: [1, 0.4, 1] }); break;
    case 'bandeja': M(cylinder(0.18, 0.18, 0.015, 16), aco, { pos: [0, 0.02, 0.15] }); M(cylinder(0.035, 0.03, 0.1, 8), '#e3f2fd', { pos: [0.06, 0.08, 0.13] }); M(cylinder(0.035, 0.03, 0.1, 8), '#e3f2fd', { pos: [-0.05, 0.08, 0.18] }); break;
    case 'vassoura': M(cylinder(0.015, 0.015, 1.2, 6), madeira, { pos: [0, -0.25, 0] }); M(rbox(0.3, 0.14, 0.06, 0.02), '#ffcc80', { pos: [0, -0.9, 0] }); break;
    case 'esfregao': M(cylinder(0.015, 0.015, 1.2, 6), '#1e88e5', { pos: [0, -0.25, 0] }); M(sphere(0.12, 8, 5), '#eceff1', { pos: [0, -0.88, 0], scale: [1, 0.5, 1] }); break;
    case 'enxada': M(cylinder(0.016, 0.016, 1.2, 6), madeira, { pos: [0, -0.25, 0] }); M(rbox(0.2, 0.14, 0.02, 0.01), aco, { pos: [0, -0.84, 0.07], rot: [0.3, 0, 0] }); break;
    case 'mangueira': M(torus(0.12, 0.025, Math.PI * 2, 6, 14), '#43a047', { pos: [0, -0.15, 0.05] }); M(cylinder(0.02, 0.025, 0.12, 6), '#ffb300', { pos: [0, 0.0, 0.12], rot: [1.2, 0, 0] }); break;
    case 'chave_inglesa': M(rbox(0.035, 0.24, 0.015, 0.006), aco, { pos: [0, -0.1, 0.02] }); M(torus(0.035, 0.014, Math.PI * 1.4, 4, 8), aco, { pos: [0, -0.23, 0.02] }); break;
    case 'serrote': M(rbox(0.04, 0.12, 0.04, 0.01), '#e53935', { pos: [0, -0.02, 0.02] }); M(rbox(0.012, 0.42, 0.1, 0.004), aco, { pos: [0, -0.3, 0.06] }); break;
    case 'furadeira': M(rbox(0.06, 0.14, 0.06, 0.02), '#fdd835', { pos: [0, -0.04, 0.02] }); M(rbox(0.08, 0.08, 0.2, 0.02), '#fdd835', { pos: [0, 0.04, 0.09] }); M(cylinder(0.008, 0.008, 0.12, 5), aco, { pos: [0, 0.04, 0.24], rot: [Math.PI / 2, 0, 0] }); break;
    case 'camera_foto': M(rbox(0.16, 0.1, 0.07, 0.02), '#263238', { pos: [0, 0, 0.08] }); M(cylinder(0.035, 0.035, 0.06, 10), '#455a64', { pos: [0, 0, 0.14], rot: [Math.PI / 2, 0, 0] }); break;
    case 'binoculo': for (const x of [-0.04, 0.04]) M(cylinder(0.03, 0.035, 0.13, 8), '#212121', { pos: [x, 0, 0.08], rot: [Math.PI / 2, 0, 0] }); break;
    case 'mapa': M(rbox(0.34, 0.24, 0.005, 0.002), '#fff3e0', { pos: [0, 0, 0.12], rot: [0.4, 0, 0] }); M(rbox(0.1, 0.06, 0.006, 0.002), '#81c784', { pos: [-0.06, 0.02, 0.123], rot: [0.4, 0, 0] }); M(rbox(0.08, 0.04, 0.006, 0.002), '#64b5f6', { pos: [0.08, -0.04, 0.123], rot: [0.4, 0, 0] }); break;
    case 'garrafa': M(cylinder(0.035, 0.035, 0.2, 10), '#81d4fa', { pos: [0, 0.02, 0.04] }); M(cylinder(0.015, 0.03, 0.05, 8), '#81d4fa', { pos: [0, 0.14, 0.04] }); M(cylinder(0.016, 0.016, 0.02, 8), '#1565c0', { pos: [0, 0.17, 0.04] }); break;
    case 'copo': M(cylinder(0.04, 0.032, 0.11, 10), '#eceff1', { pos: [0, 0.0, 0.06] }); M(cylinder(0.037, 0.037, 0.005, 10), '#ff7043', { pos: [0, 0.04, 0.06] }); break;
    case 'cafe': M(cylinder(0.042, 0.036, 0.12, 10), '#fafafa', { pos: [0, 0.0, 0.06] }); M(cylinder(0.044, 0.044, 0.02, 10), '#6d4c41', { pos: [0, 0.065, 0.06] }); M(rbox(0.09, 0.04, 0.09, 0.01), '#a1887f', { pos: [0, -0.005, 0.06] }); break;
    case 'sorvete': M(cone(0.035, 0.12, 8), '#e0b070', { pos: [0, 0.02, 0.04], rot: [Math.PI, 0, 0] }); M(sphere(0.045), '#f48fb1', { pos: [0, 0.1, 0.04] }); break;
    case 'raquete': M(cylinder(0.015, 0.015, 0.2, 6), '#212121', { pos: [0, 0.05, 0] }); M(torus(0.1, 0.012, Math.PI * 2, 4, 14), '#e53935', { pos: [0, 0.26, 0], scale: [1, 1.25, 1] }); break;
    case 'balde': M(cylinder(0.12, 0.1, 0.2, 12), '#1e88e5', { pos: [0, -0.22, 0] }); M(torus(0.12, 0.008, Math.PI, 4, 10), aco, { pos: [0, -0.1, 0] }); break;
    case 'lanterna': M(cylinder(0.025, 0.025, 0.16, 8), '#424242', { pos: [0, 0, 0.06], rot: [Math.PI / 2, 0, 0] }); M(cylinder(0.04, 0.03, 0.05, 10), '#fff59d', { pos: [0, 0, 0.16], rot: [Math.PI / 2, 0, 0] }); break;
    case 'extintor': M(cylinder(0.07, 0.07, 0.36, 10), '#d32f2f', { pos: [0, -0.22, 0.02] }); M(cylinder(0.02, 0.02, 0.06, 6), '#212121', { pos: [0, -0.02, 0.02] }); M(cylinder(0.01, 0.012, 0.16, 5), '#212121', { pos: [0.06, -0.06, 0.04], rot: [0, 0, 0.6] }); break;
    case 'apito': M(cylinder(0.018, 0.018, 0.05, 8), '#fdd835', { pos: [0, 0.0, 0.05], rot: [Math.PI / 2, 0, 0] }); break;
    case 'notebook': M(rbox(0.32, 0.02, 0.22, 0.008), '#455a64', { pos: [0, -0.02, 0.14] }); M(rbox(0.32, 0.2, 0.012, 0.006), '#455a64', { pos: [0, 0.08, 0.03], rot: [-0.3, 0, 0] }); M(rbox(0.29, 0.17, 0.004, 0.002), '#90caf9', { pos: [0, 0.08, 0.04], rot: [-0.3, 0, 0] }); break;
    case 'pasta': M(rbox(0.34, 0.24, 0.07, 0.02), '#4e342e', { pos: [0, -0.18, 0] }); M(torus(0.04, 0.01, Math.PI, 4, 8), '#3e2723', { pos: [0, -0.05, 0] }); break;
    case 'vara_pesca': M(cylinder(0.008, 0.016, 1.4, 6), madeira, { pos: [0, 0.45, 0.25], rot: [0.6, 0, 0] }); M(cylinder(0.03, 0.03, 0.04, 8), '#424242', { pos: [0, -0.02, 0.04], rot: [0, 0, Math.PI / 2] }); break;
    case 'violao': M(sphere(0.18, 10, 6), '#d7953b', { pos: [0.05, -0.15, 0.12], scale: [1, 1.15, 0.45] }); M(rbox(0.05, 0.42, 0.025, 0.008), '#5d4037', { pos: [-0.12, 0.12, 0.12], rot: [0, 0, 0.6] }); M(cylinder(0.05, 0.05, 0.01, 10), '#3e2723', { pos: [0.05, -0.12, 0.2], rot: [Math.PI / 2, 0, 0] }); break;
    case 'tesoura': for (const s of [-1, 1]) M(rbox(0.012, 0.14, 0.006, 0.003), aco, { pos: [s * 0.015, 0.06, 0.04], rot: [0, 0, s * 0.15] }); M(torus(0.025, 0.008, Math.PI * 2, 4, 8), '#e53935', { pos: [0, -0.03, 0.04] }); break;
    case 'seringa': M(cylinder(0.015, 0.015, 0.12, 8), '#e3f2fd', { pos: [0, 0.03, 0.04] }); M(cylinder(0.003, 0.003, 0.05, 4), aco, { pos: [0, 0.11, 0.04] }); break;
    case 'termometro': M(cylinder(0.008, 0.008, 0.14, 6), '#eceff1', { pos: [0, 0.04, 0.04] }); M(sphere(0.014), '#e53935', { pos: [0, -0.03, 0.04] }); break;
    case 'frigideira': M(cylinder(0.14, 0.12, 0.04, 14), '#37474f', { pos: [0, 0.0, 0.3] }); M(rbox(0.03, 0.025, 0.2, 0.008), '#212121', { pos: [0, 0.0, 0.08] }); break;
    case 'espatula': M(rbox(0.02, 0.02, 0.22, 0.006), '#212121', { pos: [0, 0.0, 0.1] }); M(rbox(0.08, 0.008, 0.09, 0.003), aco, { pos: [0, 0.0, 0.25] }); break;
    case 'maca': M(sphere(0.045, 8, 6), '#e53935', { pos: [0, 0.02, 0.06] }); M(cylinder(0.004, 0.004, 0.03, 4), '#5d4037', { pos: [0, 0.07, 0.06] }); break;
    case 'pao': M(sphere(0.06, 8, 5), '#e0a060', { pos: [0, 0.0, 0.08], scale: [1.6, 0.7, 0.8] }); break;
    case 'jornal': M(rbox(0.24, 0.32, 0.01, 0.004), '#eeeeee', { pos: [0, 0.02, 0.1], rot: [0.3, 0, 0] }); M(rbox(0.18, 0.04, 0.012, 0.003), '#424242', { pos: [0, 0.14, 0.104], rot: [0.3, 0, 0] }); break;
    case 'caneta': M(cylinder(0.007, 0.007, 0.13, 6), '#1565c0', { pos: [0, 0.0, 0.03], rot: [1.1, 0, 0] }); break;
    case 'pincel_quadro': M(cylinder(0.012, 0.012, 0.13, 6), '#ffffff', { pos: [0, 0.0, 0.03], rot: [1.1, 0, 0] }); M(cylinder(0.013, 0.013, 0.03, 6), '#1e88e5', { pos: [0, 0.03, 0.08], rot: [1.1, 0, 0] }); break;
    case 'leitor': M(rbox(0.05, 0.12, 0.05, 0.015), '#212121', { pos: [0, -0.02, 0.03] }); M(rbox(0.08, 0.06, 0.08, 0.02), '#212121', { pos: [0, 0.06, 0.08] }); M(rbox(0.06, 0.008, 0.02, 0.002), '#ff1744', { pos: [0, 0.06, 0.125] }); break;
    case 'controle': M(rbox(0.05, 0.16, 0.025, 0.012), '#263238', { pos: [0, 0.0, 0.05], rot: [0.5, 0, 0] }); M(sphere(0.008), '#e53935', { pos: [0, 0.05, 0.075] }); break;
    case 'tijolo': M(rbox(0.2, 0.06, 0.1, 0.008), '#b8573b', { pos: [0, -0.02, 0.08] }); break;
    case 'trena': M(rbox(0.08, 0.08, 0.04, 0.02), '#fdd835', { pos: [0, 0, 0.04] }); M(rbox(0.02, 0.005, 0.3, 0.002), '#fff59d', { pos: [0, -0.03, 0.2] }); break;
    case 'pipeta': M(cylinder(0.006, 0.012, 0.16, 6), '#e3f2fd', { pos: [0, 0.03, 0.03] }); M(sphere(0.014), '#ef5350', { pos: [0, 0.12, 0.03] }); break;
    case 'muda': M(cylinder(0.05, 0.04, 0.08, 8), '#8d6e63', { pos: [0, -0.02, 0.08] }); M(sphere(0.05, 6, 4), '#66bb6a', { pos: [0, 0.07, 0.08], scale: [1, 1.2, 1] }); break;
    case 'cesta': M(cylinder(0.14, 0.1, 0.14, 10), '#c49a5a', { pos: [0, -0.22, 0] }); M(torus(0.13, 0.01, Math.PI, 4, 10), '#a1887f', { pos: [0, -0.1, 0] }); M(sphere(0.05), '#e53935', { pos: [0.04, -0.13, 0] }); M(sphere(0.05), '#ffb300', { pos: [-0.04, -0.13, 0.03] }); break;
    default: g.removeFromParent(); return false;
  }
  return true;
}
