// V3 — anatomia refeita: coração anatômico (átrios, ventrículos, aorta, tronco pulmonar, cavas, coronárias,
// câmaras ocas e válvulas para o corte), pulmões com árvore brônquica e diafragma, cérebro com giros e lobos,
// estômago em J com peristaltismo, intestinos, esqueleto, osso, músculo do braço, neurônio e célula.
// Mantém os nomes e parâmetros antigos (os vídeos da V2 continuam funcionando, só que mais bonitos).
// Convenção: vista de frente (anterior) virada para +Z; o lado ESQUERDO do corpo fica no +X da tela.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { register, ball, cyl, bx, mesh, versaoDoCenario } from './kit.js';

const TAU = Math.PI * 2;
const cl = (x) => Math.min(1, Math.max(0, x));
const sm = (x) => x * x * (3 - 2 * x);
const brilha = (cor, i = 1) => new THREE.MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: i });

// ---------- utilitários de geometria ----------
// inverte a malha (normais para dentro): usada como CAVIDADE dentro de um sólido → no corte aparece oca
function inverter(geo) {
  const g = geo.index ? geo : geo;
  if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } g.index.needsUpdate = true; }
  const n = g.attributes.normal; for (let i = 0; i < n.array.length; i++) n.array[i] *= -1;
  return g;
}
function elipsoide(r, pos, esc, seg = [28, 18]) { const g = new THREE.SphereGeometry(r, seg[0], seg[1]); g.scale(...esc); g.translate(...pos); return g; }
function corVert(geo, cor) { const c = new THREE.Color(cor); const n = geo.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; }
// junta sólido + cavidades (já invertidas) numa malha só, com cores por vértice
function solido(partes, corCorte, extra = {}) {
  const geos = partes.map(([geo, cor]) => { const g = geo.index ? geo : geo; if (g.attributes.uv) g.deleteAttribute('uv'); return corVert(g, cor); });
  const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, ...extra }));
  m.material.userData.corCorte = corCorte;
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
// tubo com raio variável ao longo da curva (vasos, estômago, intestino)
function tuboVar(curva, raioFn, seg = 64, lados = 14) {
  const pts = curva.getSpacedPoints(seg); const fr = curva.computeFrenetFrames(seg, false);
  const pos = []; const idx = [];
  for (let i = 0; i <= seg; i++) { const r = raioFn(i / seg); for (let j = 0; j <= lados; j++) { const a = (j / lados) * TAU; const n = fr.normals[i].clone().multiplyScalar(Math.cos(a)).add(fr.binormals[i].clone().multiplyScalar(Math.sin(a))); pos.push(pts[i].x + n.x * r, pts[i].y + n.y * r, pts[i].z + n.z * r); } }
  // V7.2: a ordem antiga (a, b, a+1) deixa as faces para dentro (tubo do avesso); na V7 vira para fora
  const fora = versaoDoCenario() >= 7;
  for (let i = 0; i < seg; i++) for (let j = 0; j < lados; j++) { const a = i * (lados + 1) + j; const b = a + lados + 1; if (fora) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const vaso = (parent, cor, pts, r, op = {}) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))); const m = new THREE.Mesh(tuboVar(c, typeof r === 'function' ? r : () => r, 40, 12), new THREE.MeshStandardMaterial({ color: cor, roughness: 0.45, side: THREE.DoubleSide, ...op })); m.castShadow = true; parent.add(m); return m; };

// =====================================================================================
// CORAÇÃO
// =====================================================================================
register('coracao', {
  category: 'corpo', label: 'Coração', description: 'Coração anatômico que BATE (átrios e depois ventrículos), com aorta e seus ramos, tronco pulmonar, veias cavas, veias pulmonares e coronárias. Com "corte" mostra as 4 câmaras (sangue azul à direita, vermelho à esquerda) e as válvulas. "rostinho": true põe olhos.',
  params: { tamanho: [1, 'tamanho (m)'], bpm: [72, 'batidas por minuto'], altura: [1.2, 'altura do centro'], rostinho: [false, 'olhinhos cartoon'] },
  variants: { acelerado: { bpm: 140 }, grande: { tamanho: 2 }, cartoon: { rostinho: true } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; c.scale.setScalar(p.tamanho * 0.62); g.add(c);
    const MIO = '#c43c3c'; const MIO2 = '#b23434'; const AZUL = '#4a5fc1'; const VERM = '#e53935';
    // --- ventrículos: gota inclinada com o ápice para a esquerda do corpo (+X), duas cavidades e o septo no meio
    const perfil = []; for (let i = 0; i <= 24; i++) { const t = i / 24; const y = -0.95 + t * 1.45; const r = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62) * 0.58 * (1 - Math.pow(Math.max(0, t - 0.75) / 0.25, 2) * 0.35); perfil.push(new THREE.Vector2(Math.max(0.001, r), y)); }
    const casca = new THREE.LatheGeometry(perfil, 30); casca.scale(1.05, 1, 0.82);
    const vd = inverter(elipsoide(1, [-0.2, 0.02, 0.12], [0.2, 0.46, 0.17]));
    const ve = inverter(elipsoide(1, [0.13, -0.08, -0.04], [0.17, 0.5, 0.17]));
    const vent = solido([[casca, MIO], [vd, AZUL], [ve, VERM]], '#a33030');
    const ventG = new THREE.Group(); ventG.rotation.z = 0.42; ventG.position.set(0.05, -0.12, 0); ventG.add(vent); c.add(ventG);
    // sulco interventricular com a coronária descendente anterior e a veia
    vaso(ventG, '#d32f2f', [[-0.05, 0.45, 0.47], [0.02, 0.1, 0.49], [0.08, -0.35, 0.42], [0.1, -0.8, 0.18]], 0.022);
    vaso(ventG, '#3949ab', [[-0.1, 0.42, 0.45], [-0.04, 0.05, 0.48], [0.02, -0.4, 0.4]], 0.014);
    vaso(ventG, '#d32f2f', [[-0.1, 0.48, 0.42], [-0.45, 0.35, 0.25], [-0.55, 0.0, 0.0]], 0.018);
    // --- átrios (cada um com sua cavidade) e aurículas
    const atrio = (pos, esc, corCav, cor) => { const s = elipsoide(1, pos, esc); const cav = inverter(elipsoide(1, pos, esc.map((v) => v * 0.72))); return solido([[s, cor], [cav, corCav]], '#9e2b2b'); };
    const ad = atrio([-0.33, 0.52, 0.04], [0.27, 0.3, 0.26], AZUL, MIO2);
    const ae = atrio([0.24, 0.52, -0.14], [0.26, 0.25, 0.24], VERM, MIO2);
    const atriosG = new THREE.Group(); atriosG.add(ad, ae); c.add(atriosG);
    const aur = (pos, rot) => { const m = mesh(new THREE.ConeGeometry(0.11, 0.24, 7), MIO2, { pos, rot, parent: atriosG }); m.scale.z = 0.55; return m; };
    aur([-0.28, 0.66, 0.26], [0.6, 0, 0.9]); aur([0.36, 0.66, 0.08], [0.5, 0, -1.1]);
    // --- válvulas (visíveis no corte): tricúspide, mitral, aórtica e pulmonar
    for (const [x, y, z, r] of [[-0.26, 0.3, 0.06, 0.13], [0.2, 0.32, -0.08, 0.12]]) for (let i = 0; i < 3; i++) { const v = mesh(new THREE.ConeGeometry(r * 0.55, r * 1.1, 4, 1, true), '#fff8e1', { pos: [x + Math.cos((i / 3) * TAU) * r * 0.4, y, z + Math.sin((i / 3) * TAU) * r * 0.4], rot: [Math.PI, 0, 0], parent: c }); v.material = new THREE.MeshStandardMaterial({ color: '#fff3e0', side: THREE.DoubleSide }); }
    // --- grandes vasos
    const aorta = vaso(c, VERM, [[0.02, 0.35, 0.02], [0.0, 0.78, 0.06], [0.08, 1.08, -0.02], [0.32, 1.12, -0.18], [0.46, 0.86, -0.32], [0.46, 0.3, -0.38], [0.44, -0.4, -0.38]], (t) => 0.13 - t * 0.03);
    for (const [x, z, inc] of [[0.06, 0.0, -0.25], [0.2, -0.08, 0], [0.32, -0.16, 0.2]]) vaso(c, VERM, [[x, 1.08, z], [x + inc * 0.4, 1.38, z], [x + inc * 0.8, 1.62, z]], 0.045);
    const pulm = vaso(c, AZUL, [[-0.12, 0.3, 0.32], [-0.08, 0.62, 0.3], [0.02, 0.86, 0.14]], 0.11);
    vaso(c, AZUL, [[0.02, 0.86, 0.14], [0.3, 0.86, 0.0], [0.62, 0.78, -0.1]], 0.075);
    vaso(c, AZUL, [[0.02, 0.86, 0.14], [-0.2, 0.84, -0.05], [-0.62, 0.74, -0.16]], 0.075);
    vaso(c, '#3f51b5', [[-0.42, 1.36, -0.02], [-0.41, 1.0, 0.0], [-0.38, 0.66, 0.04]], 0.1);
    vaso(c, '#3f51b5', [[-0.36, 0.34, -0.02], [-0.37, -0.1, -0.08], [-0.36, -0.55, -0.12]], 0.11);
    for (const s of [-1, 1]) for (const dy of [0.04, -0.12]) vaso(c, '#ef5350', [[0.24 + 0.15, 0.56 + dy, -0.3], [0.5, 0.56 + dy, -0.34 + s * 0.06], [0.72, 0.54 + dy, -0.28 + s * 0.12]], 0.045);
    void pulm;
    if (p.rostinho) for (const s of [-1, 1]) { ball(c, '#ffffff', 0.08, s * 0.16 - 0.05, 0.05, 0.5, [1, 1, 0.6], 1); ball(c, '#111111', 0.04, s * 0.16 - 0.05, 0.05, 0.55, [1, 1, 0.5], 1); }
    // --- batimento: átrios contraem primeiro, depois os ventrículos (e a aorta pulsa)
    g.userData.update = (t) => {
      const f = ((t * p.bpm) / 60) % 1;
      const atr = f < 0.14 ? Math.sin((f / 0.14) * Math.PI) : 0;
      const ven = f > 0.16 && f < 0.5 ? Math.sin(((f - 0.16) / 0.34) * Math.PI) : 0;
      atriosG.scale.setScalar(1 - 0.09 * atr);
      ventG.scale.set(1 - 0.08 * ven, 1 - 0.05 * ven, 1 - 0.08 * ven);
      ventG.rotation.y = 0.04 * ven;
      aorta.scale.set(1 + 0.03 * ven, 1, 1 + 0.03 * ven);
    };
  },
});

// =====================================================================================
// PULMÕES (lobos, traqueia com anéis, árvore brônquica, diafragma)
// =====================================================================================
register('pulmao', {
  category: 'corpo', label: 'Pulmões', description: 'Pulmões que RESPIRAM: lobos (3 à direita, 2 à esquerda com a curva do coração), traqueia com anéis, brônquios ramificados (visíveis com "bronquios": true, pulmão translúcido) e diafragma que desce ao inspirar.',
  params: { tamanho: [1.2, 'altura (m)'], respiracoes: [15, 'por minuto'], altura: [1.2, 'altura do centro'], bronquios: [false, 'mostra a árvore brônquica'], diafragma: [false, 'mostra o diafragma'] },
  variants: { ofegante: { respiracoes: 40 }, bronquios: { bronquios: true } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; c.scale.setScalar(p.tamanho * 0.55); g.add(c);
    const op = p.bronquios ? { transparent: true, opacity: 0.45, depthWrite: false } : {};
    const lado = (s) => {
      const l = new THREE.Group(); l.position.x = s * 0.4; c.add(l);
      const geo = new THREE.SphereGeometry(1, 44, 30); const pos = geo.attributes.position; const cores = new Float32Array(pos.count * 3); const base = new THREE.Color('#f48fb1');
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i); let y = pos.getY(i); let z = pos.getZ(i);
        const estreita = y > 0 ? 1 - 0.5 * y * y : 1;
        x *= 0.42 * estreita; z *= 0.36 * estreita; y *= 0.85;
        if (y < -0.55) y = -0.55 + (y + 0.55) * 0.25;
        if (x * s < 0) x *= 0.5; // face do meio (mediastino) mais reta
        if (s > 0 && x < 0 && y < 0.15 && y > -0.55 && z > 0) { x *= 0.45; } // incisura do coração no pulmão esquerdo
        const mosq = 0.9 + 0.1 * Math.sin(x * 40) * Math.sin(y * 37) * Math.sin(z * 43);
        pos.setXYZ(i, x, y, z); cores.set([base.r * mosq, base.g * mosq, base.b * mosq], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cores, 3)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, ...op })); m.castShadow = true; l.add(m);
      // fissuras entre os lobos (3 à direita, 2 à esquerda)
      const fiss = s < 0 ? [[0.12, 0.5], [-0.22, -0.25]] : [[-0.02, 0.45]];
      for (const [y, inc] of fiss) { const f = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.01, 4, 30, Math.PI * 0.9), new THREE.MeshStandardMaterial({ color: '#ad1457' })); f.position.set(0, y, 0); f.rotation.set(0, Math.PI / 2, inc); f.scale.set(0.95, 0.85, 1); l.add(f); }
      return l;
    };
    const lados = [lado(-1), lado(1)];
    // traqueia com anéis e brônquios
    vaso(c, '#f8bbd0', [[0, 1.25, 0.02], [0, 0.95, 0.02], [0, 0.62, 0.02]], 0.07);
    for (let i = 0; i < 7; i++) mesh(new THREE.TorusGeometry(0.075, 0.014, 4, 16), '#fce4ec', { pos: [0, 0.68 + i * 0.08, 0.02], rot: [Math.PI / 2, 0, 0], parent: c });
    const ramo = (x, y, ang, comp, r, nivel) => { if (nivel > (p.bronquios ? 4 : 1)) return; const x2 = x + Math.sin(ang) * comp; const y2 = y - Math.cos(ang) * comp; vaso(c, nivel < 2 ? '#f8bbd0' : '#f06292', [[x, y, 0.02], [x2, y2, 0.02 + (nivel % 2 ? 0.03 : -0.03)]], r); ramo(x2, y2, ang - 0.45, comp * 0.68, r * 0.7, nivel + 1); ramo(x2, y2, ang + 0.45, comp * 0.68, r * 0.7, nivel + 1); };
    for (const s of [-1, 1]) ramo(0, 0.62, s * 0.85, 0.32, 0.05, 0);
    // diafragma (cúpula que desce ao inspirar)
    let dia = null;
    if (p.diafragma) { dia = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 14, 0, TAU, 0, Math.PI * 0.4), new THREE.MeshStandardMaterial({ color: '#d84a4a', roughness: 0.75, side: THREE.DoubleSide })); dia.scale.set(0.95, 0.32, 0.6); dia.position.y = -0.82; c.add(dia); }
    g.userData.update = (t) => {
      const r = 0.5 - 0.5 * Math.cos((t * p.respiracoes * TAU) / 60);
      lados.forEach((l) => l.scale.set(1 + 0.1 * r, 1 + 0.07 * r, 1 + 0.1 * r));
      if (dia) dia.position.y = -0.82 - 0.12 * r;
    };
  },
});

// =====================================================================================
// CÉREBRO (giros e sulcos, dois hemisférios, lobos coloridos, cerebelo, tronco)
// =====================================================================================
const LOBOS = { frontal: '#64b5f6', parietal: '#ffd54f', temporal: '#81c784', occipital: '#e57373' };
register('cerebro', {
  category: 'corpo', label: 'Cérebro', description: 'Cérebro com giros e sulcos, dois hemisférios, cerebelo e tronco encefálico. "lobos": true colore frontal (azul), parietal (amarelo), temporal (verde) e occipital (vermelho). "pensando": true faz sinapses piscarem.',
  params: { tamanho: [1, 'tamanho'], pensando: [false, 'pisca luzinhas'], lobos: [false, 'colore os lobos'], altura: [1.3, 'altura do centro'] },
  variants: { pensando: { pensando: true }, lobos: { lobos: true } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; c.scale.setScalar(p.tamanho * 0.5); g.add(c);
    const rosa = new THREE.Color('#f4a6b8'); const C = new THREE.Color();
    for (const s of [-1, 1]) {
      const geo = new THREE.SphereGeometry(1, 72, 48); const pos = geo.attributes.position; const cores = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i); let y = pos.getY(i); let z = pos.getZ(i);
        const giro = 0.05 * Math.sin(x * 9 + Math.sin(y * 7) * 2) * Math.sin(z * 8 + Math.cos(x * 6) * 2) + 0.03 * Math.sin(y * 14 + z * 5);
        const k = 1 + giro;
        x *= k; y *= k; z *= k;
        if (x * -s > 0) x *= 0.25; // achata a face do meio (fissura longitudinal)
        if (y < -0.35) { y = -0.35 + (y + 0.35) * 0.5; }
        pos.setXYZ(i, x * 0.48 + s * 0.5, y * 0.62, z * 0.88);
        let cor = rosa;
        if (p.lobos) { const zz = z; const yy = y; cor = zz > 0.25 ? C.set(LOBOS.frontal) : zz < -0.55 ? C.set(LOBOS.occipital) : yy < -0.05 && zz > -0.45 ? C.set(LOBOS.temporal) : C.set(LOBOS.parietal); }
        const sombra = 0.82 + giro * 3.2;
        cores.set([cor.r * sombra, cor.g * sombra, cor.b * sombra], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cores, 3)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })); m.material.userData.corCorte = '#f8d7df'; m.castShadow = true; c.add(m);
    }
    // cerebelo com folhas e tronco
    const ceb = new THREE.SphereGeometry(1, 40, 24); const cp = ceb.attributes.position; for (let i = 0; i < cp.count; i++) { const y = cp.getY(i); cp.setXYZ(i, cp.getX(i) * 0.62, (y + 0.04 * Math.sin(y * 40)) * 0.3, cp.getZ(i) * 0.38); } ceb.computeVertexNormals();
    const cm = new THREE.Mesh(ceb, new THREE.MeshStandardMaterial({ color: p.lobos ? '#ba68c8' : '#e891a8', roughness: 0.7 })); cm.position.set(0, -0.48, -0.55); c.add(cm);
    vaso(c, p.lobos ? '#9575cd' : '#e57399', [[0, -0.25, -0.2], [0, -0.7, -0.28], [0, -1.05, -0.3]], (t) => 0.16 - t * 0.04);
    const luzes = Array.from({ length: 10 }, (_, i) => { const b = ball(c, '#fff59d', 0.05, Math.cos(i * 2.3) * 0.7, 0.25 + Math.sin(i * 1.7) * 0.25, Math.sin(i * 2.3) * 0.7, [1, 1, 1], 0); b.material = brilha('#fff59d', 2.5); b.visible = false; return b; });
    if (p.pensando) g.userData.update = (t) => luzes.forEach((b, i) => { b.visible = Math.sin(t * 7 + i * 1.7) > 0.55; });
  },
});

// =====================================================================================
// ESTÔMAGO (em J, com esôfago, duodeno, suco gástrico e ondas de contração)
// =====================================================================================
register('estomago', {
  category: 'corpo', label: 'Estômago', description: 'Estômago em J com esôfago e duodeno; ondas de contração (peristaltismo) passam por ele. No corte, aparece oco com o suco gástrico amarelo e as pregas.',
  params: { tamanho: [1, 'tamanho'], altura: [1.1, 'altura do centro'] }, variants: { grande: { tamanho: 2 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; c.scale.setScalar(p.tamanho * 0.5); g.add(c);
    const curva = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.35, 1.0, 0), new THREE.Vector3(-0.3, 0.55, 0), new THREE.Vector3(-0.05, 0.25, 0.02), new THREE.Vector3(0.05, -0.25, 0.05), new THREE.Vector3(0.35, -0.55, 0.05), new THREE.Vector3(0.75, -0.4, 0.02), new THREE.Vector3(0.95, -0.15, 0)]);
    const raio = (u, onda = 0) => (u < 0.18 ? 0.09 : u > 0.86 ? 0.1 : 0.12 + 0.36 * Math.sin(((u - 0.18) / 0.68) * Math.PI) * (u < 0.5 ? 1 : 0.8)) * (1 + onda);
    const casca = tuboVar(curva, (u) => raio(u), 80, 22);
    const cav = inverter(tuboVar(curva, (u) => raio(u) * 0.78, 80, 22));
    const est = solido([[casca, '#f48fb1'], [cav, '#e57373']], '#d9667f');
    c.add(est);
    const suco = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 10, 0, TAU, Math.PI * 0.5, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: '#ffeb3b', transparent: true, opacity: 0.75 })); suco.position.set(0.12, -0.25, 0.04); suco.scale.set(1, 0.7, 0.8); c.add(suco);
    const pos0 = Float32Array.from(casca.attributes.position.array);
    g.userData.update = (t) => {
      const pos = est.geometry.attributes.position; const nCasca = casca.attributes.position.count;
      for (let i = 0; i < nCasca; i++) { const u = Math.floor(i / 23) / 80; const onda = 0.06 * Math.max(0, Math.sin((u * 3 - t * 0.8) * TAU)); const x = pos0[i * 3]; const y = pos0[i * 3 + 1]; const z = pos0[i * 3 + 2]; const pc = curva.getPointAt(Math.min(1, u)); pos.setXYZ(i, pc.x + (x - pc.x) * (1 - onda), pc.y + (y - pc.y) * (1 - onda), pc.z + (z - pc.z) * (1 - onda)); }
      pos.needsUpdate = true;
    };
  },
});

// =====================================================================================
// INTESTINOS (delgado enrolado, grosso em moldura com haustros, apêndice)
// =====================================================================================
register('intestino', {
  category: 'corpo', label: 'Intestinos', description: 'Intestino delgado enrolado no meio e intestino grosso em volta (com as "gominhos" haustros) e o apêndice. Ondas de contração fazem o alimento andar (combine com fluxo "terra" em "caminho").',
  params: { tamanho: [1, 'tamanho'], altura: [1, 'altura do centro'] },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; c.scale.setScalar(p.tamanho * 0.55); g.add(c);
    const grosso = new THREE.CatmullRomCurve3([[-0.62, -0.7, 0], [-0.7, -0.2, 0.02], [-0.66, 0.45, 0.02], [-0.3, 0.62, 0.05], [0.3, 0.6, 0.05], [0.68, 0.45, 0.02], [0.7, -0.2, 0.02], [0.4, -0.65, 0.05], [0.1, -0.85, 0.1]].map((v) => new THREE.Vector3(...v)));
    c.add(new THREE.Mesh(tuboVar(grosso, (u) => 0.13 * (1 + 0.14 * Math.abs(Math.sin(u * 60))), 160, 14), new THREE.MeshStandardMaterial({ color: '#d7a08c', roughness: 0.6 })));
    vaso(c, '#d7a08c', [[-0.62, -0.72, 0], [-0.58, -0.86, 0.04], [-0.55, -0.95, 0.06]], 0.035);
    const pts = [];
    for (let j = 0; j < 6; j++) { const y = 0.32 - j * 0.15; const ida = j % 2 === 0; for (let i = 0; i <= 8; i++) { const u = ida ? i / 8 : 1 - i / 8; const x = -0.42 + u * 0.84; pts.push(new THREE.Vector3(x + Math.sin(i * 1.9 + j) * 0.05, y + Math.sin(i * 2.7 + j * 1.3) * 0.045, 0.1 + Math.cos(i * 1.7 + j) * 0.09)); } }
    const delgado = new THREE.Mesh(tuboVar(new THREE.CatmullRomCurve3(pts), () => 0.058, 400, 10), new THREE.MeshStandardMaterial({ color: '#f4a6a6', roughness: 0.55 }));
    c.add(delgado);
    g.userData.update = (t) => { delgado.scale.set(1 + 0.02 * Math.sin(t * 2.2), 1, 1 + 0.02 * Math.cos(t * 2.2)); };
  },
});

// =====================================================================================
// ESQUELETO, OSSO E MÚSCULO
// =====================================================================================
const OSSO = '#f3ead2';
function ossoLongo(parent, a, b, r) {
  const A = new THREE.Vector3(...a); const B = new THREE.Vector3(...b); const d = B.clone().sub(A); const L = d.length();
  const grp = new THREE.Group(); grp.position.copy(A); grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); parent.add(grp);
  cyl(grp, OSSO, r * 0.7, r * 0.7, L, 0, 0, 0, 8); for (const y of [0, L]) ball(grp, OSSO, r * 1.25, 0, y, 0, [1.2, 0.9, 1], 1);
  return grp;
}
register('esqueleto', {
  category: 'corpo', label: 'Esqueleto', description: 'Esqueleto humano cartoon (1,7 m): crânio, coluna com vértebras, costelas, esterno, bacia, braços, mãos, pernas e pés. Balança de leve.',
  params: { altura: [1.7, 'altura (m)'] }, variants: { pequeno: { altura: 1.1 } },
  make(g, p) {
    const r = new THREE.Group(); r.scale.setScalar(p.altura / 1.7); g.add(r);
    // crânio e mandíbula
    ball(r, OSSO, 0.12, 0, 1.58, 0, [0.92, 1.05, 1.08], 2); bx(r, OSSO, 0.15, 0.07, 0.12, 0, 1.43, 0.03, 0.03);
    for (const s of [-1, 1]) ball(r, '#3e2723', 0.03, s * 0.045, 1.6, 0.105, [1.1, 1, 0.5], 1);
    ball(r, '#3e2723', 0.015, 0, 1.54, 0.12, [1, 1.3, 0.5], 0);
    for (let i = 0; i < 6; i++) bx(r, '#ffffff', 0.016, 0.02, 0.01, -0.04 + i * 0.016, 1.49, 0.108, 0.003);
    // coluna (24 vértebras) e bacia
    for (let i = 0; i < 24; i++) { const y = 1.36 - i * 0.033; bx(r, OSSO, 0.05 + i * 0.0015, 0.024, 0.05, 0, y, -0.04 + Math.sin(i * 0.25) * 0.02, 0.008); }
    const bacia = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.045, 8, 18), new THREE.MeshStandardMaterial({ color: OSSO, roughness: 0.6 })); bacia.rotation.x = 1.25; bacia.position.set(0, 0.92, 0); bacia.scale.set(1.25, 1, 0.8); r.add(bacia);
    for (const s of [-1, 1]) ball(r, OSSO, 0.09, s * 0.12, 0.98, -0.01, [0.7, 1, 0.45], 1);
    // costelas e esterno
    for (let i = 0; i < 10; i++) { const y = 1.3 - i * 0.045; const raio = 0.11 + Math.sin(((i + 1) / 11) * Math.PI) * 0.06; const cost = new THREE.Mesh(new THREE.TorusGeometry(raio, 0.011, 4, 20, Math.PI * 1.75), new THREE.MeshStandardMaterial({ color: OSSO })); cost.rotation.set(Math.PI / 2 + 0.25, 0, Math.PI * 1.37); cost.position.set(0, y, 0.0); cost.scale.set(1.25, 1, 1); r.add(cost); }
    bx(r, OSSO, 0.04, 0.26, 0.02, 0, 1.06, 0.14, 0.01);
    // ombros, braços, mãos
    for (const s of [-1, 1]) {
      ossoLongo(r, [0, 1.33, 0.05], [s * 0.19, 1.34, 0], 0.014);
      ossoLongo(r, [s * 0.2, 1.31, 0], [s * 0.24, 1.02, 0.01], 0.022);
      ossoLongo(r, [s * 0.24, 1.0, 0.01], [s * 0.27, 0.76, 0.04], 0.016); ossoLongo(r, [s * 0.255, 1.0, -0.01], [s * 0.29, 0.76, 0.02], 0.013);
      for (let k = 0; k < 4; k++) ossoLongo(r, [s * (0.27 + k * 0.012), 0.73, 0.04], [s * (0.27 + k * 0.016), 0.64, 0.05], 0.006);
      // pernas e pés
      ossoLongo(r, [s * 0.1, 0.9, 0], [s * 0.1, 0.48, 0.01], 0.028); ball(r, OSSO, 0.03, s * 0.1, 0.47, 0.05, [1, 1, 0.6], 1);
      ossoLongo(r, [s * 0.1, 0.45, 0.01], [s * 0.1, 0.07, -0.01], 0.022); ossoLongo(r, [s * 0.13, 0.45, -0.01], [s * 0.13, 0.08, -0.02], 0.012);
      bx(r, OSSO, 0.07, 0.04, 0.2, s * 0.1, 0.0, 0.05, 0.015);
    }
    g.userData.update = (t) => { r.rotation.z = Math.sin(t * 1.1) * 0.012; };
  },
});
register('osso', {
  category: 'corpo', label: 'Osso (fêmur)', description: 'Osso longo (fêmur) gigante. No corte mostra o osso compacto, o esponjoso nas pontas e a medula (amarela no meio, vermelha nas pontas).',
  params: { tamanho: [1.5, 'comprimento (m)'] },
  make(g, p) {
    const r = new THREE.Group(); r.scale.setScalar(p.tamanho); r.position.y = 0.14 * p.tamanho; r.rotation.z = Math.PI / 2; r.position.x = 0.5 * p.tamanho; g.add(r);
    const perfil = []; for (let i = 0; i <= 30; i++) { const t = i / 30; const y = t; const rr = 0.055 + 0.07 * Math.pow(Math.abs(t - 0.5) * 2, 6) + 0.012 * Math.sin(t * Math.PI); perfil.push(new THREE.Vector2(rr, y)); }
    const ext = new THREE.LatheGeometry(perfil, 20); ext.translate(0, -0.5, 0);
    const canal = inverter(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 14, 1));
    const solidoOsso = solido([[ext, OSSO], [canal, '#f9d77e']], '#efe3c2'); r.add(solidoOsso);
    const medula = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.6, 14), new THREE.MeshStandardMaterial({ color: '#f9d77e' })); r.add(medula);
    for (const y of [-0.42, 0.42]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), new THREE.MeshStandardMaterial({ color: '#e57373', roughness: 0.9 })); e.position.y = y; e.scale.set(1, 0.6, 1); r.add(e); }
    ball(r, OSSO, 0.08, 0.05, 0.52, 0, [1, 1, 1], 2);
  },
});
register('musculo_braco', {
  category: 'corpo', label: 'Músculo do braço', description: 'Braço em corte com úmero, rádio e ulna, BÍCEPS (vermelho) e tríceps; o bíceps encolhe e engorda quando o antebraço dobra (etapa 0..1 ou update automático).',
  params: { tamanho: [1.4, 'comprimento (m)'], automatico: [true, 'dobra e estica sozinho'], progress: [0, 'dobra 0..1'] },
  make(g, p) {
    const r = new THREE.Group(); r.scale.setScalar(p.tamanho); r.position.set(0, 0.7 * p.tamanho, 0); g.add(r);
    ossoLongo(r, [-0.5, 0, 0], [0, 0, 0], 0.03); ball(r, OSSO, 0.06, -0.52, 0, 0, [1, 1, 1], 1);
    const ante = new THREE.Group(); r.add(ante);
    ossoLongo(ante, [0, 0, 0.01], [0.45, 0, 0.02], 0.02); ossoLongo(ante, [0, -0.02, -0.02], [0.45, -0.02, -0.02], 0.016);
    for (let k = 0; k < 4; k++) ossoLongo(ante, [0.47, 0, -0.03 + k * 0.02], [0.58, 0.01, -0.035 + k * 0.023], 0.008);
    const fuso = (cor) => { const pf = []; for (let i = 0; i <= 16; i++) { const t = i / 16; pf.push(new THREE.Vector2(Math.max(0.002, Math.sin(t * Math.PI) ** 0.8), t - 0.5)); } const geo = new THREE.LatheGeometry(pf, 18); geo.rotateZ(Math.PI / 2); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55 })); m.castShadow = true; r.add(m); return m; };
    const bic = fuso('#e53935'); const tri = fuso('#c62828'); tri.position.set(-0.26, -0.055, -0.01); tri.scale.set(0.42, 0.05, 0.06);
    const pele = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.5, 6, 14), new THREE.MeshStandardMaterial({ color: '#f3c9a8', transparent: true, opacity: 0.22, depthWrite: false })); pele.rotation.z = Math.PI / 2; pele.position.set(-0.25, 0.01, 0); r.add(pele);
    const tendao = vaso(r, '#fff3e0', [[0, 0.03, 0], [0.04, 0.02, 0], [0.07, 0.0, 0]], 0.01);
    const set = (q) => {
      const k = sm(cl(q));
      ante.rotation.z = k * 1.9;
      bic.position.set(-0.25 + 0.04 * k, 0.055 + 0.02 * k, 0.01); bic.scale.set(0.44 - 0.1 * k, 0.05 + 0.03 * k, 0.055 + 0.025 * k);
      tri.scale.set(0.44 + 0.03 * k, 0.05 - 0.012 * k, 0.06 - 0.008 * k);
      tendao.rotation.z = k * 0.9;
    };
    set(p.progress); g.userData.setProgress = set;
    if (p.automatico) g.userData.update = (t) => set(0.5 - 0.5 * Math.cos(t * 1.6));
  },
});

// =====================================================================================
// NEURÔNIO (dendritos ramificados, núcleo, axônio com bainha de mielina, terminais e impulso)
// =====================================================================================
register('neuronio', {
  category: 'corpo', label: 'Neurônio', description: 'Neurônio com corpo celular e núcleo, dendritos ramificados, axônio com bainha de mielina (nódulos de Ranvier) e terminais. Um impulso de luz corre pelo axônio sozinho.',
  params: { comprimento: [4, 'comprimento do axônio'], altura: [1.7, 'altura'], impulso: [true, 'luz correndo'] }, variants: { longo: { comprimento: 7 } },
  make(g, p) {
    const c = new THREE.Group(); c.position.y = p.altura; g.add(c);
    const soma = new THREE.SphereGeometry(0.38, 24, 16); const sp = soma.attributes.position; for (let i = 0; i < sp.count; i++) { const k = 1 + 0.12 * Math.sin(sp.getX(i) * 9) * Math.cos(sp.getY(i) * 7); sp.setXYZ(i, sp.getX(i) * k, sp.getY(i) * k * 0.9, sp.getZ(i) * k); } soma.computeVertexNormals();
    c.add(new THREE.Mesh(soma, new THREE.MeshStandardMaterial({ color: '#ba68c8', roughness: 0.5 })));
    ball(c, '#6a1b9a', 0.15, 0.02, 0.04, 0.12, [1, 1, 1], 2); ball(c, '#311b92', 0.05, 0.05, 0.08, 0.24, [1, 1, 1], 1);
    const dend = (x, y, z, ang, incl, comp, r, nivel) => { if (nivel > 3) return; const x2 = x + Math.cos(ang) * comp; const y2 = y + Math.sin(ang) * comp; const z2 = z + incl * comp; vaso(c, '#ce93d8', [[x, y, z], [(x + x2) / 2, (y + y2) / 2 + 0.03, (z + z2) / 2], [x2, y2, z2]], (t) => r * (1 - t * 0.4)); for (const d of [-0.5, 0.5]) dend(x2, y2, z2, ang + d, incl * 0.6 - d * 0.3, comp * 0.62, r * 0.6, nivel + 1); };
    for (let i = 0; i < 6; i++) { const a = Math.PI * 0.55 + (i / 5) * Math.PI * 0.9; dend(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0, a, (i % 2 ? 0.3 : -0.3), 0.55, 0.05, 0); }
    // axônio com bainha de mielina
    vaso(c, '#ce93d8', [[0.3, 0, 0], [p.comprimento * 0.5, 0.05, 0], [p.comprimento + 0.3, 0, 0]], 0.035);
    const n = Math.max(3, Math.round(p.comprimento / 0.7));
    for (let i = 0; i < n; i++) { const x = 0.55 + ((i + 0.5) * (p.comprimento - 0.3)) / n; const b = cyl(c, '#fff3e0', 0.085, 0.085, (p.comprimento / n) * 0.78, 0, 0, 0, 14); b.rotation.z = Math.PI / 2; b.position.set(x, 0.02, 0); }
    for (let i = 0; i < 5; i++) { const a = -0.8 + i * 0.4; const x0 = p.comprimento + 0.3; vaso(c, '#ce93d8', [[x0, 0, 0], [x0 + Math.cos(a) * 0.35, Math.sin(a) * 0.35, (i - 2) * 0.05]], 0.02); ball(c, '#ab47bc', 0.06, x0 + Math.cos(a) * 0.38, Math.sin(a) * 0.38, (i - 2) * 0.05, [1, 1, 1], 1); }
    const luz = ball(c, '#ffee58', 0.11, 0, 0, 0, [1.6, 1, 1], 1); luz.material = brilha('#ffee58', 3);
    g.userData.update = (t) => { if (!p.impulso) { luz.visible = false; return; } const f = (t * 0.6) % 1; luz.position.set(0.3 + f * p.comprimento, 0.02, 0); luz.visible = f < 0.95; };
  },
});

// =====================================================================================
// CÉLULA (em corte: membrana, núcleo com nucléolo, mitocôndrias, retículo, Golgi, ribossomos; vegetal: parede e cloroplastos)
// =====================================================================================
register('celula', {
  category: 'corpo', label: 'Célula', description: 'Célula em corte (metade aberta): membrana, citoplasma, núcleo com nucléolo e poros, mitocôndrias com cristas, retículo, complexo de Golgi, ribossomos e lisossomos. tipo "vegetal": parede celular, cloroplastos e vacúolo grande.',
  params: { tipo: ['animal', 'animal | vegetal'], tamanho: [2, 'diâmetro'] }, variants: { vegetal: { tipo: 'vegetal' } },
  make(g, p) {
    const R = p.tamanho / 2; const veg = p.tipo === 'vegetal';
    const c = new THREE.Group(); c.position.y = R * 0.55; g.add(c);
    // metade de trás (membrana) + chão do corte (citoplasma)
    const membrana = veg ? new THREE.BoxGeometry(R * 2, R * 1.1, R * 1.4, 2, 2, 2) : new THREE.SphereGeometry(R, 32, 18, Math.PI, Math.PI);
    const mm = new THREE.Mesh(membrana, new THREE.MeshStandardMaterial({ color: veg ? '#9ccc65' : '#f48fb1', roughness: 0.4, side: THREE.DoubleSide, transparent: veg, opacity: veg ? 0.6 : 1 }));
    if (!veg) mm.scale.set(1, 0.55, 1);
    c.add(mm);
    if (veg) { const parede = new THREE.Mesh(new THREE.BoxGeometry(R * 2.12, R * 1.22, R * 1.52), new THREE.MeshStandardMaterial({ color: '#558b2f', wireframe: false, transparent: true, opacity: 0.25, depthWrite: false })); c.add(parede); }
    const cito = new THREE.Mesh(veg ? new THREE.PlaneGeometry(R * 1.95, R * 1.05) : new THREE.CircleGeometry(R * 0.99, 40), new THREE.MeshStandardMaterial({ color: veg ? '#dcedc8' : '#fce4ec', roughness: 0.8, side: THREE.DoubleSide }));
    if (!veg) cito.scale.set(1, 0.55, 1);
    c.add(cito);
    const z0 = 0.01 * R;
    // núcleo com nucléolo e poros
    const nuc = new THREE.Mesh(new THREE.SphereGeometry(R * 0.3, 24, 14, 0, TAU, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#9575cd', roughness: 0.5 })); nuc.position.set(-R * 0.15, R * 0.02, z0); nuc.scale.set(1, 0.85, 0.5); c.add(nuc);
    ball(c, '#4527a0', R * 0.1, -R * 0.12, R * 0.05, R * 0.1, [1, 1, 0.6], 1);
    for (let i = 0; i < 8; i++) ball(c, '#ede7f6', R * 0.02, -R * 0.15 + Math.cos(i * 0.8) * R * 0.3, R * 0.02 + Math.sin(i * 0.8) * R * 0.25, R * 0.05, [1, 1, 0.5], 0);
    // mitocôndrias com cristas
    const mito = (x, y, a) => { const m = new THREE.Group(); m.position.set(x, y, z0 + R * 0.03); m.rotation.z = a; c.add(m); ball(m, '#ff7043', 1, 0, 0, 0, [R * 0.14, R * 0.065, R * 0.06], 2); for (let k = 0; k < 4; k++) bx(m, '#ffccbc', R * 0.012, R * 0.07, R * 0.03, -R * 0.08 + k * R * 0.05, -R * 0.035, R * 0.035, 0.002); };
    [[R * 0.45, R * 0.2, 0.3], [R * 0.35, -R * 0.25, -0.5], [-R * 0.55, -R * 0.25, 0.9], [R * 0.05, R * 0.35, -0.2]].forEach(([x, y, a]) => mito(x, y, a));
    // retículo endoplasmático (fitas onduladas) e Golgi (discos curvos empilhados)
    for (let k = 0; k < 4; k++) { const pts = []; for (let i = 0; i <= 20; i++) { const a = -0.9 + (i / 20) * 1.8; pts.push(new THREE.Vector3(-R * 0.15 + Math.cos(a) * R * (0.38 + k * 0.05), R * 0.02 + Math.sin(a) * R * (0.34 + k * 0.05), z0 + R * 0.02 + Math.sin(i) * R * 0.01)); } const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, R * 0.012, 5), new THREE.MeshStandardMaterial({ color: '#4fc3f7' })); c.add(t); }
    for (let k = 0; k < 4; k++) { const d = new THREE.Mesh(new THREE.TorusGeometry(R * (0.12 - k * 0.012), R * 0.014, 5, 16, Math.PI * 0.8), new THREE.MeshStandardMaterial({ color: '#ffd54f' })); d.position.set(R * 0.5 + k * R * 0.025, -R * 0.02, z0 + R * 0.03); d.rotation.z = 2.4; c.add(d); }
    // ribossomos e lisossomos
    for (let i = 0; i < 40; i++) { const a = i * 2.4; const rr = R * (0.4 + (i % 7) * 0.07); ball(c, '#5d4037', R * 0.012, Math.cos(a) * rr * 0.9, Math.sin(a) * rr * 0.5, z0 + R * 0.02, [1, 1, 1], 0); }
    for (const [x, y] of [[-R * 0.6, R * 0.2], [R * 0.2, -R * 0.38]]) ball(c, '#a1887f', R * 0.05, x, y, z0 + R * 0.03, [1, 1, 0.6], 1);
    if (veg) {
      const vac = new THREE.Mesh(new THREE.SphereGeometry(R * 0.35, 20, 12, 0, TAU, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#b3e5fc', transparent: true, opacity: 0.7 })); vac.position.set(R * 0.3, R * 0.05, z0); vac.scale.set(1.2, 0.8, 0.4); c.add(vac);
      for (let i = 0; i < 8; i++) { const cp = new THREE.Group(); cp.position.set(-R * 0.8 + (i % 4) * R * 0.5, i < 4 ? R * 0.4 : -R * 0.4, z0 + R * 0.03); c.add(cp); ball(cp, '#2e7d32', 1, 0, 0, 0, [R * 0.1, R * 0.05, R * 0.04], 1); for (let k = 0; k < 3; k++) cyl(cp, '#81c784', R * 0.02, R * 0.02, R * 0.03, -R * 0.05 + k * R * 0.05, -R * 0.015, R * 0.02, 8).rotation.x = Math.PI / 2; }
    }
  },
});
