// Ajudantes para descrever peças da biblioteca (assets/biblioteca/<id>.json) com medidas reais: pelo CENTRO (caixa),
// pelos dois PONTOS (cilindro/cone) ou pela NORMAL (painel). Saem no formato da biblioteca (base na "pos", "giro" em graus XYZ).
import * as THREE from 'three';

export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
export const f = (x) => +(+x).toFixed(4);
export const V = (a) => new THREE.Vector3(...a);
export const EXTRAS = ['brilho', 'opacidade', 'metal', 'nome', 'repetir', 'arredondar', 'lados'];
export const extra = (p, o) => { for (const k of EXTRAS) if (o[k] !== undefined) p[k] = o[k]; return p; };
export const giroDe = (q) => { const e = new THREE.Euler().setFromQuaternion(q, 'XYZ'); return [e.x, e.y, e.z].map((v) => f(v * R2D)); };
export const comGiro = (p, q) => { const g = giroDe(q); if (g.some((v) => Math.abs(v) > 1e-3)) p.giro = g; return p; };
export const qEuler = (g = [0, 0, 0]) => new THREE.Quaternion().setFromEuler(new THREE.Euler(g[0] * D2R, g[1] * D2R, g[2] * D2R, 'XYZ'));

// caixa pelo centro c, tamanho [l, a, p]; o.giro (graus) ou o.q (quaternion)
export function cx(c, tam, cor, o = {}) {
  const q = o.q || qEuler(o.giro);
  const off = new THREE.Vector3(0, tam[1] / 2, 0).applyQuaternion(q);
  return extra(comGiro({ forma: 'caixa', tam: tam.map(f), pos: [c[0] - off.x, c[1] - off.y, c[2] - off.z].map(f), cor }, q), o);
}
// cilindro de a (raio) até b (raioTopo)
export function cil(a, b, raio, raioTopo, cor, o = {}) {
  const d = V(b).sub(V(a)); const h = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  const p = { forma: 'cilindro', raio: f(raio), altura: f(h), pos: a.map(f), cor };
  if (raioTopo !== undefined && raioTopo !== raio) p.raioTopo = f(raioTopo);
  return extra(comGiro(p, q), o);
}
// cone: base em a, ponta em b
export function cone(a, b, raio, cor, o = {}) {
  const d = V(b).sub(V(a)); const h = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return extra(comGiro({ forma: 'cone', raio: f(raio), altura: f(h), pos: a.map(f), cor }, q), o);
}
export const esf = (c, raio, cor, o = {}) => { const p = { forma: 'esfera', raio: f(raio), pos: c.map(f), cor }; if (o.achatar) p.achatar = o.achatar.map(f); if (o.giro) p.giro = o.giro; return extra(p, o); };
export const toro = (c, raio, esp, cor, o = {}) => { const p = { forma: 'toro', raio: f(raio), espessura: f(esp), pos: c.map(f), cor }; if (o.giro) p.giro = o.giro; if (o.arco) p.arco = o.arco; return extra(p, o); };
export const tubo = (pontos, raio, cor, o = {}) => extra({ forma: 'tubo', pontos: pontos.map((q) => q.map(f)), raio: f(raio), cor }, o);
// placa fina deitada numa superfície: pt = ponto da superfície, normal = para fora; largura ao longo da horizontal da superfície
export function painel(pt, normal, w, h, esp, cor, o = {}) {
  const n = V(normal).normalize();
  const x = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0));
  if (x.length() < 1e-3) x.set(1, 0, 0);
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, n);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, n, z));
  const base = V(pt).sub(n.clone().multiplyScalar(esp / 2));
  return extra(comGiro({ forma: 'caixa', tam: [w, esp, h].map(f), pos: [base.x, base.y, base.z].map(f), cor }, q), o);
}
// barra (asa, estabilizador): caixa que sai de "raiz" na direção "dir" por "comp"; [comp, esp, corda]
export function barra(raiz, dir, comp, esp, corda, cor, o = {}) {
  const d = V(dir).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d);
  const c = V(raiz).add(d.clone().multiplyScalar(comp / 2));
  return cx([c.x, c.y, c.z], [comp, esp, corda], cor, { ...o, q });
}
export const soma = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
