// Recursos didáticos que valem para QUALQUER objeto do cenário (campos opcionais do objeto no storyboard):
//   montagem  [[t, 0..1], ...]  o objeto se monta peça por peça (peças caem de cima, de baixo para cima)
//   explodir  [[t, 0..1], ...]  vista explodida: as peças se afastam do centro e voltam
//   corte     { eixo: "x"|"z"|"y", em: 0, de, ate }  abre o objeto ao meio (mostra o interior)
//   cor       [[t, "#hex"], ...]  muda a cor do objeto inteiro (ex.: água esquentando)
//   matiz     { cor: "#hex", chaves: [[t, 0..1]] }  tinge mantendo as cores originais
//   brilho    [[t, 0..1], ...] (+ brilhoCor)  o objeto acende;  piscar: vezes/s
//   contorno  true | "#cor"  contorno colorido de destaque
//   raiox     true | [[t, 0..1]]  fica translúcido azulado (ver por dentro)
//   rosto     true | { expressao, olha, tamanho, altura }  olhinhos e boca (objeto com personalidade)
//   murchar   [[t, 0..1]]  planta murcha e amarela;  crescer [[t, 0..1]] cresce do chão
//   entrada   "pop" | "cai_do_ceu" | "sobe_do_chao" | "gira" | "icado" (no instante "aparece")
//   saida     "encolhe" | "sobe" | "afunda" | "icado" (no instante "some")
//   "icado" desce/sobe pendurado num cabo de guindaste (o cabo é desenhado em cena.js)

import { versaoDoCenario } from '../assets/scenery/kit.js';
import * as THREE from 'three';
import { clamp, chaves, chavesCor, CURVAS, smooth, popBack } from './util.js';

const V = new THREE.Vector3();
const PT = new THREE.Vector3();
const EIXO_Z = new THREE.Vector3(0, 0, 1);
const ESF = new THREE.Sphere();
let ORDEM_TAMPA = 0;
const B = new THREE.Box3();

// cada objeto que muda material ganha cópias próprias (os materiais do kit são compartilhados)
function materiaisProprios(obj) {
  if (obj.userData._matsProprios) return obj.userData._matsProprios;
  const lista = [];
  obj.traverse((m) => {
    if (!m.isMesh || m.userData.ehContorno || m.userData.ehRosto) return;
    m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
    for (const mt of [].concat(m.material)) {
      mt.userData.cor0 = mt.color ? mt.color.clone() : null;
      mt.userData.emissivo0 = mt.emissive ? mt.emissive.clone() : null;
      mt.userData.emissivoI0 = mt.emissiveIntensity ?? 0;
      mt.userData.opac0 = mt.opacity;
      lista.push(mt);
    }
  });
  obj.userData._matsProprios = lista;
  return lista;
}

// peças do objeto (filhos diretos do grupo do asset), com centro e altura
function pecas(obj) {
  if (obj.userData._pecas) return obj.userData._pecas;
  // mede no espaço local do objeto (sem posição, giro e escala do holder)
  const pai = obj.parent;
  if (pai) pai.updateMatrix();
  const salva = pai ? pai.matrixWorld.clone() : null;
  if (pai) pai.matrixWorld.identity();
  obj.updateMatrixWorld(true);
  const caixa = new THREE.Box3().setFromObject(obj);
  const centro = caixa.getCenter(new THREE.Vector3());
  const alvo = obj.children.length === 1 && obj.children[0].children.length > 1 ? obj.children[0] : obj;
  const lista = alvo.children.map((c) => {
    B.setFromObject(c);
    const cc = B.isEmpty() ? c.position.clone() : B.getCenter(new THREE.Vector3());
    return { o: c, pos0: c.position.clone(), esc0: c.scale.clone(), centro: cc, minY: B.isEmpty() ? 0 : B.min.y, vis0: c.visible };
  });
  lista.sort((a, b) => a.minY - b.minY || a.centro.x - b.centro.x);
  if (pai) { pai.matrixWorld.copy(salva); obj.updateMatrixWorld(true); }
  obj.userData._pecas = { lista, centro, tamanho: caixa.getSize(new THREE.Vector3()), caixa };
  return obj.userData._pecas;
}

const contornoMat = (cor) => new THREE.ShaderMaterial({
  uniforms: { cor: { value: new THREE.Color(cor) }, esp: { value: 0.035 }, alfa: { value: 1 } },
  vertexShader: 'uniform float esp; void main(){ vec3 p = position + normal * esp; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
  fragmentShader: 'uniform vec3 cor; uniform float alfa; void main(){ gl_FragColor = vec4(cor, alfa); }',
  side: THREE.BackSide, transparent: true,
});

export function adicionarContorno(obj, cor = '#ffd60a', esp = 0.035) {
  const mat = contornoMat(cor);
  mat.uniforms.esp.value = esp;
  const novos = [];
  obj.traverse((m) => {
    if (!m.isMesh || m.userData.ehContorno || m.isInstancedMesh) return;
    const c = new THREE.Mesh(m.geometry, mat);
    c.userData.ehContorno = true;
    c.castShadow = false;
    c.receiveShadow = false;
    novos.push([m, c]);
  });
  for (const [m, c] of novos) m.add(c);
  return mat;
}

const EXPR = {
  feliz: { boca: 'sorriso', sobr: 0 }, neutro: { boca: 'reta', sobr: 0 }, triste: { boca: 'triste', sobr: -1 },
  bravo: { boca: 'triste', sobr: 1 }, assustado: { boca: 'o', sobr: -0.6 }, nojo: { boca: 'onda', sobr: 0.6 }, travesso: { boca: 'sorriso', sobr: 0.8 },
};

function criarRosto(obj, cfg) {
  const { tamanho, caixa } = pecas(obj);
  const c = typeof cfg === 'object' ? cfg : {};
  const g = new THREE.Group();
  g.userData.ehRosto = true;
  const L = Math.min(tamanho.x, tamanho.y) * (c.tamanho ?? 0.22);
  const branco = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const preto = new THREE.MeshBasicMaterial({ color: '#141414' });
  const v74=versaoDoCenario()>=7;
  const olhos = [];
  for (const s of [-1, 1]) {
    const o = new THREE.Mesh(new THREE.SphereGeometry(L * 0.5, 14, 10), branco);
    o.position.set(s * L * 0.62, 0, 0);
    o.scale.z = 0.7;
    const p = new THREE.Mesh(new THREE.SphereGeometry(L * 0.26, 10, 8), preto);
    p.position.set(0, 0, L * 0.36);
    o.add(p);
    g.add(o);
    olhos.push({ o, p });
  }
  const sob = olhos.map(({ o }) => { const b = new THREE.Mesh(new THREE.BoxGeometry(L * 0.8, L * 0.12, L * 0.1), preto); b.position.set(o.position.x, L * 0.72, L * 0.25); g.add(b); return b; });
  const boca = new THREE.Mesh(new THREE.TorusGeometry(L * 0.42, L * 0.08, 6, 16, Math.PI), preto);
  boca.position.set(0, -L * 0.85, L * 0.2);
  g.add(boca);
  const centroX = (caixa.min.x + caixa.max.x) / 2;
  const centroZ = (caixa.min.z + caixa.max.z) / 2;
  const pos = obj.getWorldPosition(new THREE.Vector3());
  g.position.set(centroX - pos.x, caixa.min.y - pos.y + tamanho.y * (c.altura ?? 0.6), caixa.max.z - pos.z + L * 0.15 - (centroZ - centroZ));
  g.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.userData.ehRosto = true; } });
  obj.add(g);
  return {
    g,
    atualizar(t, exprNome) {
      const e = EXPR[exprNome || c.expressao] || EXPR.feliz;
      const pisca = (t + (c.fase ?? 0)) % 3.7 < 0.12 ? 0.1 : 1;
      for (const { o } of olhos) o.scale.y = pisca;
      const olha = c.olha || [Math.sin(t * 0.7) * 0.3, 0];
      for (const { p } of olhos) p.position.set(olha[0] * L * 0.2, olha[1] * L * 0.2, L * 0.36);
      sob.forEach((b, i) => { b.rotation.z = (i ? -1 : 1) * e.sobr * (v74 ? -.35 : .35); });
      boca.rotation.z = e.boca === 'triste' ? 0 : Math.PI;
      boca.scale.set(1, e.boca === 'reta' ? 0.15 : e.boca === 'o' ? 1.6 : 1, 1);
      if (e.boca === 'o') boca.rotation.z = Math.PI * 1.5 + Math.sin(t * 8) * 0.1;
    },
  };
}

// prepara os recursos de um objeto e devolve atualizar(t) (ou null se não usa nenhum)
export function prepararDidaticos(ent) {
  const d = ent.def;
  const obj = ent.obj;
  const usa = ['montagem', 'explodir', 'corte', 'cor', 'matiz', 'brilho', 'piscar', 'contorno', 'raiox', 'rosto', 'murchar', 'crescer', 'entrada', 'saida'].some((k) => d[k] !== undefined && d[k] !== false);
  const etapaGenerica = d.etapa && !obj.userData.setProgress;
  if (!usa && !etapaGenerica) return null;

  const montagem = d.montagem || (etapaGenerica ? d.etapa : null);
  const precisaMat = d.cor || d.matiz || d.brilho || d.piscar || d.raiox || d.murchar;
  const mats = precisaMat ? materiaisProprios(obj) : [];
  if (d.raiox) for (const mt of mats) { mt.transparent = true; mt.depthWrite = false; }
  const contorno = d.contorno ? adicionarContorno(obj, typeof d.contorno === 'string' ? d.contorno : '#ffd60a', Math.max(0.02, Math.min(0.08, (ent.tamanho[1] || 1) * 0.012))) : null;
  const rosto = d.rosto ? criarRosto(obj, d.rosto) : null;

  // corte: plano de recorte em coordenadas locais do objeto.
  // O miolo é preenchido com "tampas" (técnica de stencil): cada peça opaca conta as faces cortadas
  // (de trás +1, da frente −1) e uma tampa plana com a cor da peça aparece onde a conta não é zero.
  let plano = null;
  let corteCfg = null;
  const capas = [];
  if (d.corte) {
    corteCfg = typeof d.corte === 'object' ? d.corte : { eixo: 'z' };
    plano = new THREE.Plane();
    materiaisProprios(obj);
    // a oclusão de luz não sabe cortar: o objeto cortado fica fora dela (senão aparece um "fantasma" da parte removida)
    obj.userData.semAO = true;
    const interna = new THREE.Color(corteCfg.corInterna || '#5a3b2a');
    const tingir = (mt) => {
      mt.side = THREE.DoubleSide;
      // o lado de dentro (faces de trás) aparece com outra cor, para o corte ficar evidente
      mt.onBeforeCompile = (sh) => {
        sh.uniforms.corInterna = { value: interna };
        sh.fragmentShader = `uniform vec3 corInterna;\n${sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (!gl_FrontFacing) gl_FragColor.rgb = mix(gl_FragColor.rgb, corInterna, 0.7);')}`;
      };
      mt.customProgramCacheKey = () => 'corte';
    };
    const malhas = [];
    obj.traverse((m) => { if (m.isMesh && !m.userData.ehContorno && !m.userData.ehRosto && !m.userData.ehTampa && !m.userData.ehEscrita) malhas.push(m); });
    for (const m of malhas) {
      const mt = m.material;
      if (Array.isArray(mt)) { for (const x of mt) { x.clippingPlanes = [plano]; x.clipShadows = true; tingir(x); } continue; }
      mt.clippingPlanes = [plano];
      mt.clipShadows = true;
      // só peças fechadas e opacas ganham tampa (superfícies de face dupla, como telhados finos, são abertas)
      const opaca = !mt.transparent && (mt.opacity ?? 1) >= 1 && !m.isInstancedMesh && mt.side === THREE.FrontSide;
      if (corteCfg.tampa === false || !opaca) { tingir(mt); continue; }
      mt.side = THREE.FrontSide;
      const ordem = 10 + (ORDEM_TAMPA++ % 100000) * 2;
      const base = { depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, clippingPlanes: [plano] };
      const atras = new THREE.MeshBasicMaterial({ ...base, side: THREE.BackSide, stencilFail: THREE.IncrementWrapStencilOp, stencilZFail: THREE.IncrementWrapStencilOp, stencilZPass: THREE.IncrementWrapStencilOp });
      const frente = new THREE.MeshBasicMaterial({ ...base, side: THREE.FrontSide, stencilFail: THREE.DecrementWrapStencilOp, stencilZFail: THREE.DecrementWrapStencilOp, stencilZPass: THREE.DecrementWrapStencilOp });
      for (const sm of [atras, frente]) {
        const w = new THREE.Mesh(m.geometry, sm);
        w.renderOrder = ordem;
        w.castShadow = false;
        w.receiveShadow = false;
        w.userData.semAO = true;
        w.userData.ehTampa = true;
        m.add(w);
      }
      const cor = corteCfg.corInterna ? new THREE.Color(corteCfg.corInterna) : mt.userData?.corCorte ? new THREE.Color(mt.userData.corCorte) : (mt.color ? mt.color.clone().multiplyScalar(0.8) : new THREE.Color('#5a3b2a'));
      const cap = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({
        color: cor, roughness: 0.95, side: THREE.DoubleSide,
        stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp,
      }));
      cap.renderOrder = ordem + 1;
      cap.castShadow = false;
      cap.userData.semAO = true;
      cap.userData.ehTampa = true;
      cap.onAfterRender = (renderer) => renderer.clearStencil();
      cap.visible = false;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      capas.push({ cap, m });
    }
  }

  const corDe = (kf, t) => (Array.isArray(kf) ? chaves(kf, t, true) : kf ? 1 : 0);
  return (t) => {
    const P = (montagem || d.explodir) ? pecas(obj) : null;
    if (montagem) {
      const p = clamp(corDe(montagem, t), 0, 1);
      const n = P.lista.length;
      P.lista.forEach((pc, i) => {
        const a = i / n; const b = Math.min(1, (i + 1.6) / n); // em 1 a última peça também já pousou
        const k = clamp((p - a) / Math.max(1e-4, b - a), 0, 1);
        pc.o.visible = pc.vis0 && k > 0;
        pc.o.position.copy(pc.pos0);
        pc.o.position.y += (1 - CURVAS.quica(k)) * Math.max(1.2, P.tamanho.y * 0.5);
      });
    }
    if (d.explodir) {
      const k = smooth(clamp(corDe(d.explodir, t), 0, 1));
      const dist = Math.max(P.tamanho.x, P.tamanho.y, P.tamanho.z) * 0.28;
      P.lista.forEach((pc) => {
        // direção do centro do objeto até a peça (o objeto foi medido parado, sem giro)
        V.subVectors(pc.centro, P.centro);
        if (V.lengthSq() < 1e-6) V.set(0, 1, 0);
        V.normalize().multiplyScalar(dist * k);
        if (!montagem) pc.o.position.copy(pc.pos0);
        pc.o.position.add(V);
      });
    }
    if (plano) {
      const c = corteCfg;
      const abre = c.de !== undefined ? smooth(clamp((t - c.de) / Math.max(0.01, (c.ate ?? c.de + 1) - c.de), 0, 1)) : 1;
      const eixo = c.eixo || 'z';
      const n = new THREE.Vector3(eixo === 'x' ? -1 : 0, eixo === 'y' ? -1 : 0, eixo === 'z' ? -1 : 0);
      const tam = ent.tamanho[{ x: 0, y: 1, z: 2 }[eixo]];
      const off = (c.em ?? 0) + (1 - abre) * tam;
      const pLocal = new THREE.Vector3(eixo === 'x' ? off : 0, eixo === 'y' ? off + ent.tamanho[1] / 2 : 0, eixo === 'z' ? off : 0);
      // o corte segue a posição e o giro do objeto, mas não a rotação de "anim" (para não girar junto)
      const base = new THREE.Matrix4().compose(ent.holder.position, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ent.yawBase ?? ent.holder.rotation.y, 0)), ent.holder.scale);
      const pw = pLocal.applyMatrix4(base);
      const nw = n.transformDirection(base);
      plano.setFromNormalAndCoplanarPoint(nw, pw);
      if (capas.length) {
        const grp = ent.holder.parent;
        for (const { cap, m } of capas) {
          if (!cap.parent && grp) grp.add(cap);
          let vis = abre > 0.001;
          for (let o = m; o && vis; o = o.parent) { if (!o.visible) vis = false; if (o === ent.holder) break; }
          m.updateWorldMatrix(true, false);
          ESF.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
          if (vis && Math.abs(plano.distanceToPoint(ESF.center)) > ESF.radius) vis = false;
          cap.visible = vis;
          if (!vis) continue;
          plano.projectPoint(ESF.center, PT);
          cap.position.copy(PT);
          cap.quaternion.setFromUnitVectors(EIXO_Z, plano.normal);
          cap.scale.setScalar(Math.max(0.01, ESF.radius * 2.2));
        }
      }
    }
    if (mats.length) {
      const cor = d.cor ? chavesCor(d.cor, t) : null;
      const matizK = d.matiz ? clamp(chaves(d.matiz.chaves || [[0, 1]], t, true), 0, 1) : 0;
      const brilho = d.brilho ? clamp(Array.isArray(d.brilho) ? chaves(d.brilho, t, true) : 1, 0, 1) : 0;
      const pisca = d.piscar ? 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * d.piscar) : 1;
      const rx = d.raiox ? clamp(Array.isArray(d.raiox) ? chaves(d.raiox, t, true) : 1, 0, 1) : 0;
      const mu = d.murchar ? clamp(chaves(d.murchar, t, true), 0, 1) : 0;
      for (const mt of mats) {
        if (!mt.color) continue;
        if (cor) mt.color.set(cor); else if (mt.userData.cor0) mt.color.copy(mt.userData.cor0);
        if (matizK) mt.color.lerp(new THREE.Color(d.matiz.cor || '#ff3b30'), matizK * 0.75);
        if (mu) {
          const hsl = {}; mt.color.getHSL(hsl);
          if (hsl.h > 0.17 && hsl.h < 0.45) mt.color.lerp(new THREE.Color(mu > 0.7 ? '#a0772f' : '#d6b83a'), mu);
        }
        if (mt.emissive) {
          const alvoB = (d.brilho || d.piscar) ? brilho * pisca : 0;
          if (alvoB > 0) { mt.emissive.set(d.brilhoCor || mt.color); mt.emissiveIntensity = 0.9 * alvoB; } else if (mt.userData.emissivo0) { mt.emissive.copy(mt.userData.emissivo0); mt.emissiveIntensity = mt.userData.emissivoI0; }
          if (rx) { mt.emissive.lerp(new THREE.Color('#3fa9ff'), rx); mt.emissiveIntensity = Math.max(mt.emissiveIntensity, 0.5 * rx); }
        }
        if (rx) { mt.color.lerp(new THREE.Color('#bfe6ff'), rx * 0.7); mt.opacity = (mt.userData.opac0 ?? 1) * (1 - 0.65 * rx); }
      }
      if (mu) { ent.holder.rotation.z += 0.12 * mu; ent.holder.scale.y *= 1 - 0.18 * mu; }
    }
    if (contorno) contorno.uniforms.alfa.value = 0.75 + 0.25 * Math.sin(t * 6);
    if (rosto) rosto.atualizar(t, Array.isArray(d.expressoes) ? (d.expressoes.filter((e) => e[0] <= t).pop() || [0, null])[1] : null);
  };
}

// fator de escala/posição de entrada e saída (substitui o "pop" padrão quando "entrada"/"saida" existem)
export function entradaSaida(d, t, alturaObj) {
  let vis = true;
  let esc = 1;
  let dy = 0;
  let giro = 0;
  if (d.aparece !== undefined) {
    const tipo = d.entrada || 'pop';
    const dur = tipo === 'icado' ? 0.9 : tipo === 'cai_do_ceu' ? 0.8 : tipo === 'sobe_do_chao' ? 0.6 : 0.4;
    const k = (t - d.aparece) / dur;
    if (k < 0) vis = false;
    else if (k < 1) {
      if (tipo === 'cai_do_ceu') dy = (1 - CURVAS.quica(k)) * Math.max(6, alturaObj * 3);
      else if (tipo === 'icado') dy = (1 - CURVAS.freia(k)) * Math.max(12, alturaObj * 3);
      else if (tipo === 'sobe_do_chao') dy = -(1 - CURVAS.freia(k)) * alturaObj;
      else if (tipo === 'gira') { esc = clamp(popBack(k), 0, 1.25); giro = (1 - k) * Math.PI * 2; } else esc = clamp(popBack(k), 0, 1.25);
    }
  }
  if (d.some !== undefined && t >= d.some) {
    const tipo = d.saida || 'encolhe';
    const k = (t - d.some) / (tipo === 'icado' ? 1.1 : tipo === 'encolhe' ? 0.25 : 0.35);
    if (k >= 1) vis = false;
    else if (tipo === 'sobe') dy += k * k * 8;
    else if (tipo === 'icado') dy += k * k * Math.max(28, alturaObj * 3);
    else if (tipo === 'afunda') dy -= k * alturaObj;
    else esc *= Math.max(0, 1 - k);
  }
  return { vis, esc, dy, giro };
}
