import { liberarAtrio } from './composicao74.js';
// Câmera: posição, alvo e fov em função de t.
// Tipos: enquadrar (padrão) | fixa | travelling | chaves | segue | drone | revela
// Extras em qualquer tipo: "balanco" (câmera na mão, 0..1), "antiParede": false (desliga o desvio automático).
// Transição "continua" na cena: a câmera desliza da posição final da cena anterior até a nova.

import * as THREE from 'three';
import { trajeto, centro, yawDe } from './cena.js';
import { DEG, clamp, lerp, smooth, norm3, spline } from './util.js';
import { normalizarBuraco } from './terreno.js';

// V6.1 buraco da cena (null sem buraco); câmera debaixo da rua fora do buraco = dentro da terra
function buracoDa(cena) {
  const ctx = cena.ctx;
  if (!((ctx?.versao ?? 0) >= 6) || !ctx.ambienteDe) return null;
  const a = ctx.ambienteDe(cena.def);
  return a.buraco && a.fundo !== 'espaco' && !ctx.ehInterno?.(a.fundo ?? 'campo') ? normalizarBuraco(a.buraco) : null;
}
const naColuna = (b, p) => p.x > b.x0 + 0.3 && p.x < b.x1 - 0.3 && p.z > b.z0 + 0.3 && p.z < b.z1 - 0.3;

const ray = new THREE.Raycaster();
const V = new THREE.Vector3();
const P = new THREE.Vector3();
const CX = new THREE.Box3();

function obstaculos(cena, alvoId) {
  cena._obst ||= {};
  if (cena._obst[alvoId]) return cena._obst[alvoId];
  const lista = [];
  lista.holders = [];
  for (const ent of Object.values(cena.ents)) {
    if (ent.tipo !== 'objeto' || ent.id === alvoId) continue;
    if (Math.max(...ent.tamanho) < 1.5) continue;
    lista.holders.push(ent.holder);
    ent.holder.traverse((m) => { if (m.isMesh && !m.userData.ehContorno && !m.userData.ehEscrita && !(m.material?.transparent && m.material.opacity < 0.9)) lista.push(m); });
  }
  cena._obst[alvoId] = lista;
  return lista;
}

// se algo grande fica entre o alvo e a câmera (câmera dentro de parede = tela cinza), aproxima a câmera
function desviar(cena, alvoId, pos, look) {
  const lista = obstaculos(cena, alvoId);
  if (!lista.length) return pos;
  V.subVectors(pos, look);
  const dist = V.length();
  if (dist < 0.5) return pos;
  ray.set(look, V.normalize());
  ray.far = dist;
  ray.near = 0.3;
  for (const h of lista.holders) h.updateMatrixWorld(true);
  let d = Infinity;
  for (const m of lista) {
    // malha fundida (lote) não guarda mais os vértices depois de ir à placa de vídeo: usa a caixa dela (sempre, para dar o mesmo quadro)
    if (m.userData.lote) {
      if (ray.ray.intersectBox(CX.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld), P)) { const dd = P.distanceTo(look); if (dd >= ray.near && dd <= ray.far) d = Math.min(d, dd); }
    } else { const h = ray.intersectObject(m, false)[0]; if (h) d = Math.min(d, h.distance); }
  }
  if (d === Infinity) return pos;
  return look.clone().addScaledVector(V, Math.max(0.6, d - 0.35));
}

// V5: vários alvos ("geral:casas") = uma caixa que abraça todos
function grupoEnt(cena, ids, t) {
  const box = new THREE.Box3();
  for (const id of ids) {
    const e = cena.ents[id];
    if (!e) continue;
    const p = trajeto(e, t);
    const [sx, sy, sz] = e.tamanho;
    box.expandByPoint(V.set(p.x - sx / 2, p.y, p.z - sz / 2)).expandByPoint(V.set(p.x + sx / 2, p.y + sy, p.z + sz / 2));
  }
  if (box.isEmpty()) return null;
  const s = box.getSize(new THREE.Vector3());
  const m = box.getCenter(new THREE.Vector3());
  return { tipo: 'objeto', tamanho: [s.x, s.y, s.z], baseY: 0, yaw0: 0, _p: { x: m.x, y: box.min.y, z: m.z } };
}

// V7: distância para a caixa (sx, sy, sz, girada por yaw) caber na tela vista de (ang, elev), com folga.
// Mede cada canto na direção da câmera: o que está mais perto da câmera ocupa mais (perspectiva).
function distCaixa({ sx, sy, sz, yaw }, ang, elev, fovV, fovH, folga) {
  const tH = Math.tan(fovH / 2); const tV = Math.tan(fovV / 2);
  const ce = Math.cos(elev); const se = Math.sin(elev);
  const dir = [Math.sin(ang) * ce, se, Math.cos(ang) * ce]; // do alvo para a câmera
  const dirX = [Math.cos(ang), 0, -Math.sin(ang)];
  const dirY = [-Math.sin(ang) * se, ce, -Math.cos(ang) * se];
  const cy = Math.cos(yaw); const sy0 = Math.sin(yaw);
  let d = 0.5;
  for (const ix of [-1, 1]) for (const iy of [-1, 1]) for (const iz of [-1, 1]) {
    const lx = (ix * sx) / 2; const lz = (iz * sz) / 2;
    const o = [lx * cy + lz * sy0, (iy * sy) / 2, -lx * sy0 + lz * cy];
    const x = o[0] * dirX[0] + o[2] * dirX[2];
    const y = o[0] * dirY[0] + o[1] * dirY[1] + o[2] * dirY[2];
    const z = o[0] * dir[0] + o[1] * dir[1] + o[2] * dir[2];
    d = Math.max(d, (Math.abs(x) * folga) / tH + z, (Math.abs(y) * folga) / tV + z);
  }
  return d;
}

function enquadrar(cena, c, t, prog, aspecto) {
  const ent = c.alvos ? grupoEnt(cena, c.alvos, t) : cena.ents[c.alvo];
  if (!ent) throw new Error(`Câmera: alvo "${c.alvo}" não existe na cena de ${cena.def.inicio}s.`);
  const fov0 = c.fov || 38;
  const plano = c.plano || 'medio';
  const p = ent._p || trajeto(ent, t);
  let cy;
  let R;
  let dx = 0;
  let dz = 0;
  const v7 = (cena.ctx?.versao ?? 0) >= 7;
  let caixa7 = null; // V7: objeto/grupo enquadrado pelo tamanho que ele ocupa NA TELA (não pela maior medida)
  if (ent.tipo === 'personagem') {
    const s = ent.escala;
    // V7: plano médio e close mais perto (o personagem ocupa ~metade da altura da tela no vertical)
    const tab = v7 ? { geral: [0.95, 1.5], medio: [1.15, 0.6], close: [1.45, 0.36], topo: [0.9, 1.5], detalhe: [1.55, 0.26] } : { geral: [0.95, 1.5], medio: [1.25, 0.85], close: [1.5, 0.45], topo: [0.9, 1.5], detalhe: [1.55, 0.3] };
    const [a, b] = tab[plano] || tab.medio;
    cy = p.y + s * a;
    R = s * b;
  } else {
    let [sx, sy, sz] = ent.tamanho;
    cy = p.y + (ent.baseY || 0) + sy / 2;
    if (c.caixa && !c.alvos) { // V5: enquadra só as partes principais ([cx, cy, cz, sx, sy, sz] do objeto, sem escala)
      const e = ent.escala || 1;
      const [qx, qy, qz] = c.caixa;
      [sx, sy, sz] = c.caixa.slice(3).map((v) => v * e);
      cy = p.y + qy * e;
      const yaw = ent.yaw0 || 0;
      dx = (qx * Math.cos(yaw) + qz * Math.sin(yaw)) * e;
      dz = (-qx * Math.sin(yaw) + qz * Math.cos(yaw)) * e;
    }
    const m = Math.max(sx, sy, sz) / 2;
    R = m * ({ geral: 1.15, medio: 0.8, close: 0.5, topo: 1.2, detalhe: 0.32 }[plano] || 0.9);
    if (v7) caixa7 = { sx, sy, sz, yaw: c.alvos ? 0 : (ent.yaw0 || 0) };
  }
  const off = ent.obj?.userData.offsetAncora?.(); // parte móvel (ex.: foguete subindo): a câmera acompanha
  if (off) cy += off[1] * (ent.escala || 1);
  const fovV = fov0 * DEG;
  const fovH = 2 * Math.atan(Math.tan(fovV / 2) * aspecto);
  let dist = R / Math.tan(Math.min(fovV, fovH) / 2);
  const [ap0, ap1] = Array.isArray(c.aproxima) ? c.aproxima : [1, c.aproxima ?? 1]; // V5: [início, fim]
  const yawBase = c.seguirGiro ? yawDe(cena, ent, t) : ent.yaw0;
  let angGraus = c.angulo || 0;
  const elev = (c.elevacao ?? (plano === 'topo' ? 70 : plano === 'close' || plano === 'detalhe' ? 5 : plano === 'medio' ? 10 : 16)) * DEG;
  if (caixa7) {
    const folga = { geral: 1.18, medio: 1.04, close: 0.86, topo: 1.18, detalhe: 0.78 }[plano] || 1.04;
    const medir = (angRad) => distCaixa(caixa7, angRad, elev, fovV, fovH, folga);
    // V7 "anguloAuto": gira a câmera (±45°) até o grupo ocupar mais a tela, sem um alvo esconder o outro
    if (c.anguloAuto && c.alvos?.length >= 2) {
      const cs = c.alvos.map((id) => cena.ents[id]).filter(Boolean).map((e) => ({ p: trajeto(e, cena.def.inicio ?? t), l: Math.max(e.tamanho[0], e.tamanho[2]) / 2 }));
      let melhor = null;
      for (let da = -45; da <= 45; da += 5) {
        const a0 = (angGraus + da) * DEG + yawBase;
        const rx = Math.cos(a0); const rz = -Math.sin(a0);
        let ok = true;
        for (let i = 0; i < cs.length && ok; i++) for (let j = i + 1; j < cs.length; j++) {
          const sep = Math.abs((cs[i].p.x - cs[j].p.x) * rx + (cs[i].p.z - cs[j].p.z) * rz);
          if (sep < 0.55 * Math.min(cs[i].l + cs[j].l, 2 * Math.min(cs[i].l, cs[j].l) + 0.6)) { ok = false; break; }
        }
        const d = medir(a0) * (1 + Math.abs(da) / 400); // empate: fica perto do ângulo pedido
        if (ok && (!melhor || d < melhor.d)) melhor = { d, da };
      }
      if (melhor) angGraus += melhor.da;
    }
    dist = medir((angGraus + (c.deriva || 0) * prog) * DEG + yawBase);
  }
  dist *= lerp(ap0, ap1, smooth(prog));
  const ang = (angGraus + (c.deriva || 0) * prog) * DEG + yawBase;
  const look = new THREE.Vector3(p.x + dx, cy, p.z + dz);
  if (c.olhaDesloca) look.add(new THREE.Vector3(...c.olhaDesloca));
  // V5: "subir" (fração da altura da tela) põe o objeto acima da legenda sem mudar o tamanho dele
  if (c.subir) look.y -= c.subir * 2 * dist * Math.tan(fovV / 2);
  const pos = new THREE.Vector3(
    look.x + Math.sin(ang) * Math.cos(elev) * dist,
    look.y + Math.sin(elev) * dist,
    look.z + Math.cos(ang) * Math.cos(elev) * dist,
  );
  // V6.1: alvo dentro do buraco: sobe o ângulo até a linha de visão passar pela boca dele (sem atravessar a rua)
  const bur = look.y < 0 ? buracoDa(cena) : null;
  if (bur && naColuna(bur, look)) {
    const boca = (e) => { const k = (-look.y * Math.cos(e)) / Math.sin(e); return naColuna(bur, { x: look.x + Math.sin(ang) * k, z: look.z + Math.cos(ang) * k }); };
    let e = Math.max(elev, 2 * DEG);
    while (e < 88 * DEG && !boca(e)) e += 2 * DEG;
    pos.set(look.x + Math.sin(ang) * Math.cos(e) * dist, look.y + Math.sin(e) * dist, look.z + Math.cos(ang) * Math.cos(e) * dist);
  }
  pos.y = Math.max(pos.y, bur && naColuna(bur, pos) ? -bur.profundidade + 0.4 : 0.4); // dentro do buraco pode descer
  return { pos, look, fov: fov0 };
}

function camBase(cena, t, aspecto) {
  const c = cena.def.camera || (Object.keys(cena.ents).length ? { tipo: 'enquadrar', alvo: Object.keys(cena.ents)[0], plano: 'geral' } : { tipo: 'fixa', pos: [0, 3.2, 12], olha: [0, 1.4, 0] });
  const dur = Math.max(0.01, cena.def.fim - cena.def.inicio);
  const prog = clamp((t - cena.def.inicio) / dur, 0, 1);
  const fov0 = c.fov || 38;
  const alvoOlhar = (a) => (Array.isArray(a) ? new THREE.Vector3(...norm3(a, 0)) : centro(cena, a, t));
  const tipo = c.tipo || 'enquadrar';

  if (tipo === 'fixa') return { pos: new THREE.Vector3(...norm3(c.pos, 0)), look: alvoOlhar(c.olha), fov: fov0, livre: true };
  if (tipo === 'travelling') {
    const k = c.easing === 'linear' ? prog : smooth(prog);
    const pa = new THREE.Vector3(...norm3(c.de.pos, 0));
    const pb = new THREE.Vector3(...norm3(c.para.pos, 0));
    const la = alvoOlhar(c.de.olha);
    const lb = alvoOlhar(c.para.olha ?? c.de.olha);
    return { pos: pa.lerp(pb, k), look: la.lerp(lb, k), fov: lerp(c.de.fov || fov0, c.para.fov || fov0, k), livre: true };
  }
  if (tipo === 'chaves') {
    const ks = c.chaves;
    cena._spl ||= spline(ks.map((k) => k.pos));
    let i = 0;
    while (i < ks.length - 1 && t > ks[i + 1].t) i++;
    const j = Math.min(ks.length - 1, i + 1);
    const k = j === i ? 0 : smooth(clamp((t - ks[i].t) / Math.max(1e-4, ks[j].t - ks[i].t), 0, 1));
    const u = (i + k) / Math.max(1, ks.length - 1);
    const pos = new THREE.Vector3(...cena._spl.em(t <= ks[0].t ? 0 : t >= ks[ks.length - 1].t ? 1 : u));
    const look = alvoOlhar(ks[i].olha ?? c.olha).lerp(alvoOlhar(ks[j].olha ?? ks[i].olha ?? c.olha), k);
    return { pos, look, fov: lerp(ks[i].fov || fov0, ks[j].fov || ks[i].fov || fov0, k), livre: true };
  }
  if (tipo === 'segue') {
    const ent = cena.ents[c.alvo];
    if (!ent) throw new Error(`Câmera "segue": alvo "${c.alvo}" não existe na cena.`);
    const atraso = c.atraso ?? 0.4;
    const pa = trajeto(ent, t - atraso);
    const yaw = yawDe(cena, ent, t - atraso) + (c.angulo ?? 180) * DEG;
    // sem "distancia": calcula pelo tamanho do alvo e pelo campo de visão (no quadro vertical a largura é o que aperta)
    const [sx, sy, sz] = ent.tamanho;
    const fv = (c.fov || 38) * DEG;
    const fh = 2 * Math.atan(Math.tan(fv / 2) * aspecto);
    const comp = Math.max(sx, sz);
    const dist = c.distancia ?? Math.max(5, Math.max((comp * 0.42) / Math.tan(fh / 2), (sy * 0.6) / Math.tan(fv / 2)) + comp / 2);
    const alt = c.altura ?? Math.max(2, sy * 1.1);
    const p = trajeto(ent, t);
    const look = new THREE.Vector3(p.x, p.y + (ent.baseY || 0) + sy * 0.5, p.z);
    const pos = new THREE.Vector3(pa.x + Math.sin(yaw) * dist, pa.y + alt, pa.z + Math.cos(yaw) * dist);
    return { pos, look, fov: fov0 };
  }
  if (tipo === 'drone') {
    const look = c.alvo ? centro(cena, c.alvo, t) : new THREE.Vector3(...norm3(c.centro || [0, 0], 0));
    const raio = c.raio ?? 28;
    const ang = ((c.angulo ?? 30) + (c.graus ?? 70) * smooth(prog)) * DEG;
    const alt = lerp(c.altura ?? 22, c.alturaFim ?? (c.altura ?? 22) * 0.7, smooth(prog));
    return { pos: new THREE.Vector3(look.x + Math.sin(ang) * raio, look.y + alt, look.z + Math.cos(ang) * raio), look, fov: fov0 };
  }
  if (tipo === 'revela') {
    // grua: começa baixinho e perto, sobe e se afasta revelando o cenário
    const k = smooth(prog);
    const r = enquadrar(cena, { ...c, plano: c.plano || 'geral', elevacao: lerp(c.elevacaoIni ?? 2, c.elevacao ?? 26, k) }, t, 0, aspecto);
    r.pos.lerp(r.look, (1 - k) * 0.55);
    return r;
  }
  return enquadrar(cena, { ...c, alvo: c.alvo ?? Object.keys(cena.ents)[0] }, t, prog, aspecto);
}

export function criarCameraEm({ aspecto, cenaAnterior, posicionar }) {
  const cameraEm = (cena, t) => {
    const c = cena.def.camera || {};
    let r = camBase(cena, t, aspecto);
    if (!r.livre && c.antiParede !== false && cena.def.camera?.alvo && !c.alvos) {
      const p = desviar(cena, c.alvo, r.pos, r.look);
      const bur = p.y < 0.4 && p !== r.pos ? buracoDa(cena) : null;
      if (!bur || naColuna(bur, p)) r.pos = p; // V6.1: não desvia para dentro da terra em volta do buraco
    }
    if (cena.ctx?.versao >= 7 && c.antiParede !== false) liberarAtrio(r,cena.def.ambiente?.fundo || cena.ctx.ambienteDe?.(cena.def)?.fundo);
    // Plano livre: manter direção e movimento escritos. Recuar apenas o
    // necessário para os alvos explícitos caberem com margem nas laterais.
    if (r.livre && cena.ctx?.versao>=7 && c.proteger?.length) {
      const frente=r.look.clone().sub(r.pos).normalize();
      const direita=frente.clone().cross(new THREE.Vector3(0,1,0)).normalize();
      const cima=direita.clone().cross(frente);
      const tan=Math.tan(r.fov*DEG/2)*.9;
      let recuo=0;
      for (const id of c.proteger) {
        const e=cena.ents[id];if(!e)continue;
        const p=trajeto(e,t), [w,h,d]=e.tamanho;
        const a=new THREE.Vector3(p.x,p.y+(e.baseY||0)+h/2,p.z).sub(r.pos);
        const z=a.dot(frente)-d*.25;
        recuo=Math.max(recuo,(Math.abs(a.dot(direita))+w*.51)/(tan*aspecto)-z,
          (Math.abs(a.dot(cima))+h*.5)/tan-z);
      }
      r.pos.addScaledVector(frente,-recuo);
    }
    // câmera na mão
    const b = c.balanco ?? 0;
    if (b) {
      r.pos.x += Math.sin(t * 1.3) * 0.06 * b + Math.sin(t * 3.1) * 0.02 * b;
      r.pos.y += Math.sin(t * 1.7 + 1) * 0.05 * b;
      r.look.x += Math.sin(t * 0.9 + 2) * 0.08 * b;
    }
    // transição contínua: desliza da câmera final da cena anterior
    if (cena.def.transicao === 'continua') {
      const dur = cena.def.transicaoDur ?? 0.9;
      const k = (t - cena.def.inicio) / dur;
      // a cena anterior só é montada quando a transição precisa dela (antes: sempre, e ela montava a anterior dela)
      const ant = k < 1 ? cenaAnterior(cena) : null;
      if (ant) {
        posicionar?.(ant, ant.def.fim - 0.001);
        const a = cameraEm(ant, ant.def.fim - 0.001);
        const s = smooth(clamp(k, 0, 1));
        r = { pos: a.pos.clone().lerp(r.pos, s), look: a.look.clone().lerp(r.look, s), fov: lerp(a.fov, r.fov, s) };
      }
    }
    return r;
  };
  return cameraEm;
}
