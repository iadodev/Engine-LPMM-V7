import { vertices74 } from './orcamento74.js';
// V7: torcer, esticar e quebrar QUALQUER objeto, e rachaduras em PNG coladas na superfície. Tudo função pura de t.
//
//   "deformar": [
//     { "tipo": "torcer",  "de": "+0.5", "ate": "+2", "graus": 180, "eixo": "y" },          // gira mais quanto mais alto
//     { "tipo": "esticar", "de": "+0.5", "ate": "+1.5", "fator": 1.8, "eixo": "y" },        // estica (e afina) a partir da base
//     { "tipo": "quebrar", "em": "+2", "pedacos": 5, "forca": 1 },                           // parte o próprio objeto em pedaços
//     { "tipo": "derreter", "de": "+0.5", "ate": "+3", "quanto": 0.7 },                     // o topo desce, a base escorre e espalha
//     { "tipo": "inflar",   "de": "+0.5", "ate": "+2", "fator": 1.5 },                      // incha arredondando (balão), base no chão
//     { "tipo": "amassar",  "de": "+1",   "ate": "+1.3", "forca": 0.6 },                    // achata de cima e fica com amassados
//     { "tipo": "entortar", "de": "+0.5", "ate": "+2", "graus": 90, "lado": "x" }           // dobra como um cano/poste entortando
//   ],
//   "rachadura": { "imagem": "rachadura", "lado": "frente", "ponto": [0, 0.4], "tamanho": 0.8, "de": "+1", "ate": "+2" }
//
// V7.1:
//     { "tipo": "achatar",  "em": "+1", "altura": 0.15 }                                     // algo caiu em cima: achata de uma vez e alarga
//     { "tipo": "murchar",  "de": "+0.5", "ate": "+3", "quanto": 0.6 }                       // esvazia: encolhe, o topo cai e enruga
//     { "tipo": "partir_ao_meio", "em": "+1", "eixo": "x", "graus": 80 }                     // racha em duas metades que tombam para os lados
//     { "tipo": "lascar",   "em": "+1", "lado": "frente", "canto": "cima", "tamanho": 0.3 }  // um pedaço do canto sai voando, o resto fica
//   "marca": { "imagem": "queimado", "lado": "frente", "ponto": [0, 0.2], "tamanho": 0.9, "de": "+1", "ate": "+3" }
//     marcas coloridas em PNG (queimado, ferrugem, mofo, mancha_agua, sujeira), coladas como a rachadura; sem de/ate
//     (ou com "estagio": 1..4) a marca já está lá desde o começo. "opacidade": 0..1.
//
// torcer/esticar mexem nos vértices do objeto (cópia das geometrias; partes compridas ganham mais divisões para a
// torção sair em espiral); o exportador do Rust já leva geometria que muda por quadro. quebrar divide o objeto em
// N blocos (cada triângulo vai para o bloco onde está) que voam, giram e param no chão. rachadura projeta a imagem
// PNG na superfície (decalque: segue a forma da face, não atravessa o objeto) e cresce trocando de estágio.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { texturaDe, estagiosDe } from './imagens.js';

const DEG = Math.PI / 180;
const cl = (x) => Math.min(1, Math.max(0, x));
const suave = (x) => x * x * (3 - 2 * x);
const EIXO = { x: 0, y: 1, z: 2 };
export const FORMAS_V7 = ['torcer', 'esticar', 'derreter', 'inflar', 'amassar', 'entortar', 'achatar', 'murchar'];
// V7.1: tipos que separam a malha em pedaços (um por objeto: o primeiro da lista vale)
export const QUEBRAS_V7 = ['quebrar', 'partir_ao_meio', 'lascar'];
export const TIPOS_DEFORMAR = [...FORMAS_V7, ...QUEBRAS_V7];
// "ruído" de amassado/escorrido: função só da posição (vértices repetidos andam juntos, a malha não racha)
const ondula = (x, y, z) => Math.sin(x * 13.1 + y * 7.7 + 1.3) * Math.sin(z * 11.3 + y * 5.1 + 0.7);
const LADOS = { frente: [0, 0, 1], tras: [0, 0, -1], direita: [1, 0, 0], esquerda: [-1, 0, 0], cima: [0, 1, 0], baixo: [0, -1, 0] };


function rng(s) { s = (s >>> 0) || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const semDe = (id) => [...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 99991, 7);
const progresso = (d, t) => {
  if (d.tipo === 'achatar' && d.de === undefined && d.em !== undefined) { // pancada: rápido, passa um tico e volta
    const x = (t - d.em) / Math.max(1e-6, d.duracao ?? 0.18);
    if (x <= 0) return 0;
    if (x < 1) return x * x;
    const y = Math.min(1, (x - 1) / 1.5);
    return 1 + 0.12 * Math.sin(Math.PI * y) * (1 - y);
  }
  const de = d.de ?? 0; const ate = d.ate ?? de + 1;
  return suave(cl((t - de) / Math.max(1e-6, ate - de)));
};

// malhas do objeto com a matriz até a raiz do objeto (espaço do objeto)
function malhasDo(obj, semDecalques = false) {
  obj.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const lista = [];
  obj.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.geometry?.attributes?.position) return;
    if (semDecalques && m.userData.rachaduraV7) return; // a rachadura acompanha o pedaço inteira, não é partida
    lista.push({ mesh: m, rel: new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld) });
  });
  return lista;
}

// divide triângulos com aresta comprida (medida no espaço do objeto): sempre no meio da aresta, então vizinhos
// dividem a aresta comum igual (sem rachar a malha). eixo 0..2 mede só nesse eixo (torção vira espiral);
// eixo -1 mede o comprimento todo (pedaços menores na quebra). Grupos (várias cores) são mantidos.
function subdividir(geo, rel, eixo, limite, orcamento) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const nomes = Object.keys(g.attributes);
  const P = g.attributes.position; const n = P.count;
  const tmp = new THREE.Vector3();
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { tmp.fromBufferAttribute(P, i).applyMatrix4(rel); pos[i * 3] = tmp.x; pos[i * 3 + 1] = tmp.y; pos[i * 3 + 2] = tmp.z; }
  const lerV = (nome, i) => { const a = g.attributes[nome]; return Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k]); };
  const saida = Object.fromEntries(nomes.map((nm) => [nm, []]));
  let feitos = 0;
  const empilha = (v) => { for (const nm of nomes) saida[nm].push(...v[nm]); };
  const meio = (a, b) => { const v = { p: a.p.map((x, k) => (x + b.p[k]) / 2) }; for (const nm of nomes) v[nm] = a[nm].map((x, k) => (x + b[nm][k]) / 2); return v; };
  const med = eixo >= 0 ? (a, b) => Math.abs(a.p[eixo] - b.p[eixo]) : (a, b) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]);
  const tri = (a, b, c, prof) => {
    const ea = med(a, b); const eb = med(b, c); const ec = med(c, a);
    const m = Math.max(ea, eb, ec);
    if (m <= limite || prof > 12 || feitos > orcamento) { empilha(a); empilha(b); empilha(c); feitos += 3; return; }
    if (m === ea) { const x = meio(a, b); tri(a, x, c, prof + 1); tri(x, b, c, prof + 1); }
    else if (m === eb) { const x = meio(b, c); tri(a, b, x, prof + 1); tri(a, x, c, prof + 1); }
    else { const x = meio(c, a); tri(a, b, x, prof + 1); tri(x, b, c, prof + 1); }
  };
  const v = (j) => { const o = { p: [pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]] }; for (const nm of nomes) o[nm] = lerV(nm, j); return o; };
  const faixas = g.groups?.length ? g.groups.map((gr) => ({ ...gr, count: Math.min(gr.count, n - gr.start) })) : [{ start: 0, count: n, materialIndex: 0 }];
  const grupos = [];
  for (const f of faixas) {
    const ini = feitos;
    for (let i = f.start; i + 2 < f.start + f.count; i += 3) tri(v(i), v(i + 1), v(i + 2), 0);
    grupos.push({ start: ini, count: feitos - ini, materialIndex: f.materialIndex ?? 0 });
  }
  const out = new THREE.BufferGeometry();
  for (const nm of nomes) {
    const a = g.attributes[nm];
    out.setAttribute(nm, new THREE.BufferAttribute(new (a.array.constructor)(saida[nm]), a.itemSize, a.normalized));
  }
  if (g.groups?.length) for (const gr of grupos) out.addGroup(gr.start, gr.count, gr.materialIndex);
  return out;
}

// V7.2: quantos vértices a subdivisão (lado <= limite) deve gerar, com folga
function estimarDivisao(geo, rel, limite) {
  const P = geo.attributes.position; const idx = geo.index; const n = idx ? idx.count : P.count;
  const A = new THREE.Vector3(); const B = new THREE.Vector3(); const C = new THREE.Vector3();
  let tot = 0;
  for (let i = 0; i + 2 < n; i += 3) {
    const at = (j) => (idx ? idx.getX(i + j) : i + j);
    A.fromBufferAttribute(P, at(0)).applyMatrix4(rel); B.fromBufferAttribute(P, at(1)).applyMatrix4(rel); C.fromBufferAttribute(P, at(2)).applyMatrix4(rel);
    const per = A.distanceTo(B) + B.distanceTo(C) + C.distanceTo(A);
    const area = B.clone().sub(A).cross(C.clone().sub(A)).length() / 2;
    tot += 3 * Math.max(1, (4 * area) / (limite * limite) + (2 * per) / limite);
  }
  return Math.ceil(tot * 1.5);
}

function caixaDe(itens, campo = 'base') {
  const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
  for (const it of itens) {
    const b = it[campo];
    for (let i = 0; i < b.length; i += 3) for (let k = 0; k < 3; k++) { if (b[i + k] < min[k]) min[k] = b[i + k]; if (b[i + k] > max[k]) max[k] = b[i + k]; }
  }
  return { min, max, tam: max.map((v, k) => Math.max(1e-6, v - min[k])), centro: max.map((v, k) => (v + min[k]) / 2) };
}

// ---------- torcer / esticar ----------
function prepararForma(obj, lista, verba) {
  const torce = lista.filter((d) => d.tipo === 'torcer');
  const malhas = malhasDo(obj);
  if (!malhas.length) return null;
  // caixa do objeto antes de dividir (para o limite das divisões)
  const caixa0 = new THREE.Box3();
  for (const { mesh, rel } of malhas) { mesh.geometry.computeBoundingBox(); caixa0.union(mesh.geometry.boundingBox.clone().applyMatrix4(rel)); }
  let orcamento = verba;
  const itens = malhas.map(({ mesh, rel }) => {
    let geo = mesh.geometry;
    const dobra = lista.find((d) => d.tipo === 'entortar');
    const mole = lista.some((d) => ['derreter', 'inflar', 'amassar', 'achatar', 'murchar'].includes(d.tipo));
    if (torce.length) {
      const e = EIXO[torce[0].eixo || 'y'] ?? 1;
      const alto = caixa0.max.getComponent(e) - caixa0.min.getComponent(e);
      geo = subdividir(geo, rel, e, alto / 16, Math.max(0, orcamento / malhas.length));
    } else if (dobra) { // V7: dobrar precisa de divisões ao longo do comprimento
      const e = EIXO[dobra.eixo || 'y'] ?? 1;
      const alto = caixa0.max.getComponent(e) - caixa0.min.getComponent(e);
      geo = subdividir(geo, rel, e, alto / 20, Math.max(0, orcamento / malhas.length));
    } else if (mole) { // V7: derreter/inflar/amassar: divisões em todas as direções (a forma curva sem quinas)
      const t0 = caixa0.getSize(new THREE.Vector3());
      geo = subdividir(geo, rel, -1, Math.max(t0.x, t0.y, t0.z) / (lista.some((d) => d.tipo === 'inflar') ? 18 : 10), Math.max(0, orcamento / malhas.length)); // inflar curva as faces: malha mais fina para adesivos e tampas não afundarem
    } else geo = geo.clone();
    orcamento -= geo.attributes.position.count;
    mesh.geometry = geo;
    mesh.frustumCulled = false;
    const P = geo.attributes.position; const base = new Float32Array(P.count * 3); const v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(rel); base[i * 3] = v.x; base[i * 3 + 1] = v.y; base[i * 3 + 2] = v.z; }
    return { mesh, inv: new THREE.Matrix4().copy(rel).invert(), base };
  });
  const cx = caixaDe(itens);
  let ultimo = null;
  const v = new THREE.Vector3();
  return (t) => {
    const ks = lista.map((d) => progresso(d, t));
    const chave = ks.map((k) => k.toFixed(5)).join('|');
    if (chave === ultimo) return;
    ultimo = chave;
    for (const it of itens) {
      const P = it.mesh.geometry.attributes.position; const b = it.base;
      for (let i = 0; i < P.count; i++) {
        let p = [b[i * 3], b[i * 3 + 1], b[i * 3 + 2]];
        lista.forEach((d, j) => {
          const k = ks[j];
          if (k <= 0) return;
          const e = EIXO[d.eixo || 'y'] ?? 1; const u = (e + 1) % 3; const w = (e + 2) % 3;
          if (d.tipo === 'torcer') {
            let h = (p[e] - cx.min[e]) / cx.tam[e];
            if (d.centro) h -= 0.5;
            const a = (d.graus ?? 180) * DEG * k * h;
            const du = p[u] - cx.centro[u]; const dw = p[w] - cx.centro[w];
            const c = Math.cos(a); const s = Math.sin(a);
            // sentido anti-horário visto de cima (y), igual ao "giro" dos objetos
            p[u] = cx.centro[u] + du * c + dw * s; p[w] = cx.centro[w] - du * s + dw * c;
          } else if (d.tipo === 'esticar') {
            const f = Math.max(0.05, 1 + ((d.fator ?? 1.6) - 1) * k);
            const ancora = d.ancora === 'centro' ? cx.centro[e] : d.ancora === 'topo' ? cx.max[e] : cx.min[e];
            p[e] = ancora + (p[e] - ancora) * f;
            const g = d.volume === false ? 1 : 1 / Math.sqrt(f);
            p[u] = cx.centro[u] + (p[u] - cx.centro[u]) * g; p[w] = cx.centro[w] + (p[w] - cx.centro[w]) * g;
          } else if (d.tipo === 'derreter') {
            // o topo desce e arredonda (os "ombros" caem mais que o meio), o corpo amolece e a base escorre numa poça
            // larga de contorno ondulado. Tudo suave (função só da posição original): sem pontas nem rasgos.
            const h = cl((b[i * 3 + e] - cx.min[e]) / cx.tam[e]);
            const q = Math.min(0.95, d.quanto ?? 0.7) * k;
            const du = p[u] - cx.centro[u]; const dw = p[w] - cx.centro[w];
            const rMax = Math.max(1e-6, Math.max(cx.tam[u], cx.tam[w]) / 2);
            const rn = cl(Math.hypot(du, dw) / rMax);
            const ang = Math.atan2(dw, du);
            const lobo = 0.5 + 0.5 * Math.sin(ang * 3 + 0.8) * Math.cos(ang * 2 - 0.4); // poça com bordas irregulares
            const baixo = (1 - h) * (1 - h);
            const abre = 1 + (d.espalhar ?? 0.8) * q * (0.25 + 0.75 * lobo) * (0.35 * (1 - h) + 1.3 * baixo * baixo) + 0.18 * q * Math.sin(Math.PI * h);
            p[u] = cx.centro[u] + du * abre; p[w] = cx.centro[w] + dw * abre;
            const ombro = 0.22 * q * rn * rn * h * (0.7 + 0.3 * lobo);
            p[e] = cx.min[e] + Math.max(0, (p[e] - cx.min[e]) * (1 - q) - cx.tam[e] * ombro);
          } else if (d.tipo === 'inflar') {
            // incha arredondando como um balão: o meio das faces estufa e as quinas recolhem (forma de travesseiro);
            // a base continua no chão (encosta achatada), a não ser com "ancora": "centro"
            const f = 1 + ((d.fator ?? 1.5) - 1) * k;
            const a = Math.min(1, 2 * (d.arredondar ?? 0.35) * k);
            const meia = cx.tam.map((x) => Math.max(1e-6, x / 2));
            const dd = [p[0] - cx.centro[0], p[1] - cx.centro[1], p[2] - cx.centro[2]];
            const nn = dd.map((x, c) => x / meia[c]);
            // "raio" na forma de caixa: igual para tudo que está no mesmo raio a partir do centro (adesivos, tampas e
            // detalhes colados na face incham junto com ela, sem afundar); em objeto já redondo não muda nada
            const ell = Math.min(Math.hypot(...nn), Math.hypot(...nn) / Math.max(1e-6, Math.abs(nn[0]), Math.abs(nn[1]), Math.abs(nn[2])));
            const bojo = f * (1 + a * (1.15 / Math.max(ell, 0.55) - 1));
            for (let c = 0; c < 3; c++) p[c] = cx.centro[c] + dd[c] * bojo;
            if (d.ancora !== 'centro') {
              const s1 = f * (1 + a * 0.15); // quanto o meio da face de baixo desceu
              p[e] = Math.max(cx.min[e], p[e] + (s1 - 1) * (cx.centro[e] - cx.min[e]));
            }
          } else if (d.tipo === 'amassar') {
            // achata de cima para baixo, alarga um pouco e fica cheio de amassados (dobras do tamanho do objeto,
            // deslocamento em metros e não proporcional à distância: partes vizinhas andam juntas, nada rasga)
            const f = Math.max(0.1, 1 - Math.min(0.9, d.forca ?? 0.6) * k);
            const S = Math.max(cx.tam[0], cx.tam[1], cx.tam[2]);
            const nx = (b[i * 3] - cx.min[0]) / S * 1.1; const ny = (b[i * 3 + 1] - cx.min[1]) / S * 1.1; const nz = (b[i * 3 + 2] - cx.min[2]) / S * 1.1;
            const h = cl((b[i * 3 + e] - cx.min[e]) / cx.tam[e]);
            p[e] = cx.min[e] + (p[e] - cx.min[e]) * f;
            const g = 1 + (1 / Math.sqrt(f) - 1) * 0.6 * (0.6 + 0.4 * Math.sin(Math.PI * h)); // barriga no meio
            const du = p[u] - cx.centro[u]; const dw = p[w] - cx.centro[w];
            const r = Math.hypot(du, dw);
            const sanf = Math.sin(h * Math.PI * 4 + 0.6 * ondula(nx, 0, nz)); // sanfona (dobras em anel, tortas)
            const amass = k * S * (0.045 * sanf + 0.035 * ondula(nx, ny, nz));
            const fr = r > 1e-6 ? Math.max(0, r * g - amass) / r : g;
            p[u] = cx.centro[u] + du * fr; p[w] = cx.centro[w] + dw * fr;
            p[e] = Math.max(cx.min[e], p[e] + k * cx.tam[e] * f * 0.03 * ondula(nz, nx, ny) * h);
          } else if (d.tipo === 'achatar') {
            // V7.1: pancada de cima: fica com "altura" da altura (padrão 15%), alarga para guardar o volume, a borda
            // de baixo estufa um pouco para fora e o topo fica quase plano (o que estava em cima afunda junto)
            const alvo = Math.min(0.9, Math.max(0.03, d.altura ?? 0.15));
            const f = Math.max(0.02, 1 - (1 - alvo) * k);
            const h = cl((b[i * 3 + e] - cx.min[e]) / cx.tam[e]);
            p[e] = cx.min[e] + (p[e] - cx.min[e]) * f;
            const g = 1 + (Math.min(2.2, 1 / Math.sqrt(f)) - 1) * Math.min(1, k) * (d.alargar ?? 1) * (0.85 + 0.3 * Math.sin(Math.PI * Math.min(1, h * 1.4)));
            p[u] = cx.centro[u] + (p[u] - cx.centro[u]) * g; p[w] = cx.centro[w] + (p[w] - cx.centro[w]) * g;
          } else if (d.tipo === 'murchar') {
            // V7.1: esvazia como balão/bola murchando: encolhe por igual, o topo cede mais que a base (que fica no chão),
            // os lados afundam em rugas verticais. Função só da posição original: nada rasga.
            const q = Math.min(0.9, d.quanto ?? 0.6) * k;
            const h = cl((b[i * 3 + e] - cx.min[e]) / cx.tam[e]);
            const S = Math.max(cx.tam[0], cx.tam[1], cx.tam[2]);
            const du0 = b[i * 3 + u] - cx.centro[u]; const dw0 = b[i * 3 + w] - cx.centro[w];
            const ang = Math.atan2(dw0, du0);
            const ruga = 0.5 + 0.5 * Math.sin(ang * 7 + 1.7 * ondula(du0 / S, h, dw0 / S)); // 7 rugas tortas em volta
            const encolhe = 1 - q * (0.35 + 0.25 * h) - q * 0.22 * ruga * Math.sin(Math.PI * Math.min(1, h * 1.15));
            p[u] = cx.centro[u] + (p[u] - cx.centro[u]) * encolhe; p[w] = cx.centro[w] + (p[w] - cx.centro[w]) * encolhe;
            const cai = 1 - q * (0.45 + 0.2 * h * h); // o topo desce mais
            p[e] = cx.min[e] + (p[e] - cx.min[e]) * cai;
          } else if (d.tipo === 'entortar') {
            // dobra em arco a partir da base: o topo cai para o lado ("lado": "x" ou "z"; graus negativos = outro lado)
            const th = (d.graus ?? 90) * DEG * k;
            if (Math.abs(th) > 1e-4) {
              const lado = EIXO[d.lado || (e === 0 ? 'y' : 'x')] ?? u;
              const comp = cx.tam[e]; const R0 = comp / th;
              const a = ((p[e] - cx.min[e]) / comp) * th;
              let x = p[lado] - cx.centro[lado];
              // objeto largo numa dobra fechada: o lado de dentro não pode passar do centro do arco (a malha viraria do avesso)
              const Ra = Math.abs(R0); const sg = Math.sign(R0); const xx = x * sg;
              if (xx > 0.7 * Ra) x = sg * (0.7 * Ra + 0.25 * Ra * Math.tanh((xx - 0.7 * Ra) / (0.25 * Ra)));
              p[e] = cx.min[e] + (R0 - x) * Math.sin(a);
              p[lado] = cx.centro[lado] + R0 - (R0 - x) * Math.cos(a);
            }
          }
        });
        v.set(p[0], p[1], p[2]).applyMatrix4(it.inv);
        P.setXYZ(i, v.x, v.y, v.z);
      }
      P.needsUpdate = true;
      if (it.mesh.geometry.attributes.normal) it.mesh.geometry.computeVertexNormals();
      it.mesh.geometry.computeBoundingBox(); it.mesh.geometry.computeBoundingSphere(); // caixa certa para câmera e sombra
    }
  };
}

// ---------- quebrar ----------
function dividirCaixa(cx, n, r) {
  const bs = [{ min: cx.min.slice(), max: cx.max.slice() }];
  while (bs.length < n) {
    let k = 0; let mv = -1;
    bs.forEach((b, i) => { const v = (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]) * (b.max[2] - b.min[2]); if (v > mv) { mv = v; k = i; } });
    const b = bs[k]; const t = [0, 1, 2].map((i) => b.max[i] - b.min[i]);
    const e = t[0] >= t[1] && t[0] >= t[2] ? 0 : t[1] >= t[2] ? 1 : 2;
    const corte = b.min[e] + t[e] * (0.32 + 0.36 * r());
    const a = { min: b.min.slice(), max: b.max.slice() }; const c = { min: b.min.slice(), max: b.max.slice() };
    a.max[e] = corte; c.min[e] = corte;
    bs.splice(k, 1, a, c);
  }
  return bs;
}

// ---------- V7.1: corte de verdade + tampas de "miolo" (partir_ao_meio e lascar) ----------
// Antes os triângulos iam inteiros para o bloco do centro e a face cortada ficava aberta (caixa oca de papel).
// Agora: (1) cada triângulo que atravessa o corte é cortado exatamente nele; (2) em cada plano de corte nasce uma
// tampa sólida (a seção do objeto naquele plano, triangulada) com a cor do material um pouco mais escura, uma para
// cada lado, presa ao pedaço (vai junto quando ele voa/tomba). "quebrar" (V7.0) não passa por aqui.
// Um corte é { k (eixo), c (posição), s (±1), h (relevo opcional) }: "dentro" (pedaço 0) ⇔ s·(p[k] − c − h) < 0.
const EIXOS_UW = [[1, 2], [2, 0], [0, 1]]; // (u, w) do plano de cada eixo, com u × w = eixo (giro positivo)
const valorCorte = (ct, p) => ct.s * (p[ct.k] - ct.c - (ct.h ? ct.h(p[ct.u], p[ct.w]) : 0));
const antes3 = (a, b) => a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] < b[1] : a[2] < b[2];
// ponto do corte na aresta A–B: calculado sempre na mesma ordem (vizinhos que dividem a aresta dão o mesmo ponto)
function pontoCorte(A, B, vA, vB) {
  if (antes3(B, A)) { [A, B] = [B, A]; [vA, vB] = [vB, vA]; }
  const t = vA / (vA - vB);
  return { t, p: [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t] };
}
function interpVert(X, Y, vX, vY) {
  const sw = antes3(Y.p, X.p);
  const A = sw ? Y : X; const B = sw ? X : Y;
  const { t, p } = pontoCorte(A.p, B.p, sw ? vY : vX, sw ? vX : vY);
  const a = A.a.map((arr, i) => {
    const o = arr.map((x, k) => x + (B.a[i][k] - x) * t);
    if (A.nor === i) { const l = Math.hypot(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; }
    return o;
  });
  return { p, a, nor: A.nor };
}

// corta os triângulos de cada malha nos cortes: os de dentro de todos vão para o lado 0, o resto para o lado 1
function cortarItens(itens, cortes) {
  for (const it of itens) {
    const g = it.geo; const nomes = Object.keys(g.attributes).filter((nm) => nm !== 'position');
    const nor = nomes.indexOf('normal');
    const P = it.base; const nTri = P.length / 9;
    const vert = (j) => ({ p: [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]], a: nomes.map((nm) => { const at = g.attributes[nm]; return Array.from(at.array.subarray(j * at.itemSize, (j + 1) * at.itemSize)); }), nor });
    const saida = []; // { v: [3 vértices], m, lado }
    const processa = (v, m, j) => {
      if (j === cortes.length) { saida.push({ v, m, lado: 0 }); return; }
      const vs = v.map((x) => valorCorte(cortes[j], x.p));
      const neg = vs.map((x) => x < 0); const nNeg = neg.filter(Boolean).length;
      if (nNeg === 3) { processa(v, m, j + 1); return; }
      if (nNeg === 0) { saida.push({ v, m, lado: 1 }); return; }
      const i = nNeg === 1 ? neg.indexOf(true) : neg.indexOf(false);
      const a = (i + 1) % 3; const b = (i + 2) % 3;
      const L = v[i]; const A = v[a]; const B = v[b];
      const Pp = interpVert(L, A, vs[i], vs[a]); const Q = interpVert(L, B, vs[i], vs[b]);
      const sozinho = [L, Pp, Q]; const par = [[Pp, A, B], [Pp, B, Q]];
      if (nNeg === 1) { processa(sozinho, m, j + 1); for (const t of par) saida.push({ v: t, m, lado: 1 }); }
      else { saida.push({ v: sozinho, m, lado: 1 }); for (const t of par) processa(t, m, j + 1); }
    };
    for (let t = 0; t < nTri; t++) processa([vert(t * 3), vert(t * 3 + 1), vert(t * 3 + 2)], it.matTri[t] ?? 0, 0);
    const out = new THREE.BufferGeometry();
    const pos = new Float32Array(saida.length * 9);
    saida.forEach((tr, q) => tr.v.forEach((x, j) => pos.set(x.p, q * 9 + j * 3)));
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    nomes.forEach((nm, i) => {
      const at = g.attributes[nm]; const s = at.itemSize; const arr = new (at.array.constructor)(saida.length * 3 * s);
      saida.forEach((tr, q) => tr.v.forEach((x, j) => arr.set(x.a[i], (q * 3 + j) * s)));
      out.setAttribute(nm, new THREE.BufferAttribute(arr, s, at.normalized));
    });
    it.base0 = it.base; // a seção das tampas sai da malha inteira (antes do corte)
    it.cor0 = g.attributes.color && g.attributes.color.itemSize >= 3 ? { arr: g.attributes.color.array, n: g.attributes.color.itemSize } : null; // V7.2: cor por vértice (objetos juntados por material)
    it.geo = out; it.base = pos;
    it.matTri = Uint8Array.from(saida, (tr) => tr.m);
    it.ladoTri = Uint8Array.from(saida, (tr) => tr.lado);
  }
}

// seção da malha no corte: segmentos orientados (o sólido fica à esquerda em (u, w)) encadeados em laços fechados
function secaoDoCorte(base, ct, q, limite, cores = null) {
  const segs = []; const chave = (p) => `${Math.round(p[0] / q)},${Math.round(p[1] / q)},${Math.round(p[2] / q)}`;
  const nTri = base.length / 9; const V = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let t = 0; t < nTri; t++) {
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) V[j][k] = base[t * 9 + j * 3 + k];
    const vs = V.map((p) => valorCorte(ct, p));
    const neg = vs.map((x) => x < 0); const nNeg = neg.filter(Boolean).length;
    if (nNeg === 0 || nNeg === 3) continue;
    const i = nNeg === 1 ? neg.indexOf(true) : neg.indexOf(false); const a = (i + 1) % 3; const b = (i + 2) % 3;
    let P = pontoCorte(V[i], V[a], vs[i], vs[a]).p; let Q = pontoCorte(V[i], V[b], vs[i], vs[b]).p;
    // normal do triângulo (pela ordem dos vértices) projetada no plano aponta para fora do sólido
    const e1 = [0, 1, 2].map((k) => V[1][k] - V[0][k]); const e2 = [0, 1, 2].map((k) => V[2][k] - V[0][k]);
    const N = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const du = Q[ct.u] - P[ct.u]; const dw = Q[ct.w] - P[ct.w];
    if (dw * N[ct.u] - du * N[ct.w] < 0) [P, Q] = [Q, P];
    const ka = chave(P); const kb = chave(Q);
    if (ka === kb) continue;
    let cor = null; // V7.2: cor média do triângulo cortado (o miolo de cada peça sai da cor dela)
    if (cores) { const { arr, n } = cores; cor = [0, 1, 2].map((c) => (arr[(t * 3) * n + c] + arr[(t * 3 + 1) * n + c] + arr[(t * 3 + 2) * n + c]) / 3); }
    segs.push({ P, Q, ka, kb, usado: false, cor });
  }
  const porInicio = new Map();
  segs.forEach((s, i) => { if (!porInicio.has(s.ka)) porInicio.set(s.ka, []); porInicio.get(s.ka).push(i); });
  const lacos = []; const perto = Math.max(q * 40, limite * 0.04) ** 2; // malha com junção em T (relevo da racha) deixa frestas miúdas
  const d2 = (A, B) => (A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2;
  for (const s0 of segs) {
    if (s0.usado) continue;
    s0.usado = true; const pts = [s0.P]; let atual = s0; let fechou = false; const daCor = [s0];
    for (let passo = 0; passo < segs.length; passo++) {
      if (atual.kb === s0.ka) { fechou = true; break; }
      let prox = (porInicio.get(atual.kb) || []).map((i) => segs[i]).find((s) => !s.usado);
      if (!prox) { // costura de malha com vértices quase iguais: procura o começo mais perto
        let dm = perto;
        for (const s of segs) { if (s.usado) continue; const dd = d2(s.P, atual.Q); if (dd < dm) { dm = dd; prox = s; } }
        const d0 = d2(s0.P, atual.Q);
        if (d0 < perto && (!prox || d0 <= dm) && pts.length > 2) { fechou = true; break; }
      }
      if (!prox) break;
      prox.usado = true; pts.push(prox.P); atual = prox; daCor.push(prox);
    }
    if (!fechou || pts.length < 3) continue; // borda aberta (folha fina): não tem miolo
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const A = pts[i]; const B = pts[(i + 1) % pts.length]; area += A[ct.u] * B[ct.w] - B[ct.u] * A[ct.w]; }
    let cor = null;
    if (cores) { // média ponderada pelo comprimento dos segmentos
      const acc = [0, 0, 0]; let peso = 0;
      for (const sg of daCor) { const L = Math.sqrt(d2(sg.P, sg.Q)) + 1e-9; for (let c = 0; c < 3; c++) acc[c] += sg.cor[c] * L; peso += L; }
      cor = acc.map((x) => x / peso);
    }
    lacos.push({ pts, area: area / 2, cor });
  }
  return lacos;
}

const dentroPoligono = (x, y, pts, ct) => {
  let d = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][ct.u]; const yi = pts[i][ct.w]; const xj = pts[j][ct.u]; const yj = pts[j][ct.w];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d;
  }
  return d;
};

// tampa de um corte para uma malha: triângulos {u, w, e} já recortados pelos outros cortes e subdivididos
function tampaDoCorte(base, ct, outros, q, limite, relevo, cores = null) {
  let lacos = secaoDoCorte(base, ct, q, limite, cores);
  if (!lacos.length) return null;
  if (lacos.reduce((s, l) => s + l.area, 0) < 0) lacos = lacos.map((l) => ({ pts: l.pts.slice().reverse(), area: -l.area, cor: l.cor })); // malha virada
  const fora = lacos.filter((l) => l.area > q * q * 100).sort((a, b) => b.area - a.area);
  const furos = lacos.filter((l) => l.area < -q * q * 100);
  if (!fora.length) return null;
  const vs = []; const tris = []; const contorno = new Set();
  const ar = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const meusFuros = fora.map(() => []);
  for (const f of furos) {
    // V7.2: o dono é o menor contorno MAIOR que o furo que contém a maioria dos pontos dele (objeto oco juntado
    // por material: uma prateleira encostada na parede de dentro não pode "roubar" o vão da casca)
    const amostra = [0, 1, 2, 3, 4].map((j) => f.pts[Math.floor(j * f.pts.length / 5)]);
    let dono = -1;
    for (let i = fora.length - 1; i >= 0; i--) {
      if (fora[i].area <= -f.area) continue;
      if (amostra.filter((p) => dentroPoligono(p[ct.u], p[ct.w], fora[i].pts, ct)).length >= 3) { dono = i; break; }
    }
    if (dono >= 0) meusFuros[dono].push(f);
  }
  fora.forEach((l, i) => {
    const aneis = [l.pts, ...meusFuros[i].map((f) => f.pts)];
    const ini = vs.length;
    for (const pts of aneis) {
      const a0 = vs.length;
      for (const p of pts) vs.push({ u: p[ct.u], w: p[ct.w], e: p[ct.k], borda: true, linhas: [] });
      for (let j = 0; j < pts.length; j++) contorno.add(ar(a0 + j, a0 + (j + 1) % pts.length));
    }
    const v2 = (pts) => pts.map((p) => new THREE.Vector2(p[ct.u], p[ct.w]));
    const faces = THREE.ShapeUtils.triangulateShape(v2(aneis[0]), aneis.slice(1).map(v2));
    for (const f of faces) { const tr = [ini + f[0], ini + f[1], ini + f[2]]; tr.cor = l.cor; tris.push(tr); }
  });
  // recorta pelos outros cortes (lascar: a tampa de um plano só vai até onde a lasca vai), em (u, w)
  let lista = tris;
  for (const o of outros) {
    const eu = o.k === ct.u; // o eixo do outro corte é o u ou o w deste plano
    const val = (v) => o.s * ((eu ? v.u : v.w) - o.c);
    const nova = [];
    for (const tri of lista) {
      const ys = tri.map((i) => val(vs[i]));
      const poli = [];
      for (let j = 0; j < 3; j++) {
        const a = tri[j]; const b = tri[(j + 1) % 3]; const ya = ys[j]; const yb = ys[(j + 1) % 3];
        if (ya < 0) poli.push(a);
        if ((ya < 0) !== (yb < 0)) {
          const t = ya / (ya - yb); const A = vs[a]; const B = vs[b];
          const novo = { u: A.u + (B.u - A.u) * t, w: A.w + (B.w - A.w) * t, e: A.e + (B.e - A.e) * t, borda: true, linhas: [o] };
          if (eu) novo.u = o.c; else novo.w = o.c;
          vs.push(novo); poli.push(vs.length - 1);
        }
      }
      for (let j = 1; j + 1 < poli.length; j++) { const nt = [poli[0], poli[j], poli[j + 1]]; nt.cor = tri.cor; nova.push(nt); }
    }
    lista = nova;
  }
  // subdivide (meio da aresta, sem rachar) e dá relevo de fratura aos vértices de dentro
  const meios = new Map();
  const meio = (a, b) => {
    const kk = ar(a, b);
    if (meios.has(kk)) return meios.get(kk);
    const A = vs[a]; const B = vs[b];
    const linhas = A.linhas.filter((l) => B.linhas.includes(l));
    const v = { u: (A.u + B.u) / 2, w: (A.w + B.w) / 2, e: (A.e + B.e) / 2, borda: contorno.has(kk) || linhas.length > 0, linhas };
    vs.push(v); const i = vs.length - 1;
    if (contorno.has(kk)) { contorno.add(ar(a, i)); contorno.add(ar(i, b)); }
    meios.set(kk, i); return i;
  };
  const finais = [];
  const parte = (t, prof) => {
    const L = [0, 1, 2].map((j) => { const A = vs[t[j]]; const B = vs[t[(j + 1) % 3]]; return Math.hypot(A.u - B.u, A.w - B.w); });
    const m = Math.max(...L);
    if (m <= limite || prof > 10) { finais.push(t); return; }
    const j = L.indexOf(m); const a = t[j]; const b = t[(j + 1) % 3]; const c = t[(j + 2) % 3];
    const x = meio(a, b);
    const t1 = [a, x, c]; const t2 = [x, b, c]; t1.cor = t.cor; t2.cor = t.cor;
    parte(t1, prof + 1); parte(t2, prof + 1);
  };
  for (const t of lista) parte(t, 0);
  for (const v of vs) if (!v.borda) v.e = relevo(v.u, v.w);
  let area = 0;
  for (const t of finais) { const [A, B, C] = t.map((i) => vs[i]); area += Math.abs((B.u - A.u) * (C.w - A.w) - (C.u - A.u) * (B.w - A.w)) / 2; }
  // contorno de fora e furos em (u, w): para saber se esta tampa fica escondida dentro de outra maior
  const aneisUW = fora.map((l, i) => ({ fora: l.pts.map((p) => [p[ct.u], p[ct.w]]), furos: meusFuros[i].map((f) => f.pts.map((p) => [p[ct.u], p[ct.w]])) }));
  const comCor = finais.some((t) => t.cor);
  return finais.length ? { vs, tris: finais, area, aneisUW, cores: comCor ? finais.map((t) => t.cor || [0.7, 0.7, 0.7]) : null } : null;
}

// ponto (u, w) dentro de um polígono [[u, w], ...]
const dentro2 = (x, y, pts) => {
  let d = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]; const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d;
  }
  return d;
};
// a tampa "a" fica inteira dentro da tampa "b" (no mesmo plano): então nem é desenhada (sem brigar no z)
const tampaDentro = (a, b) => a.aneisUW.every((an) => an.fora.every(([x, y]) => b.aneisUW.some((bn) => dentro2(x, y, bn.fora) && !bn.furos.some((f) => dentro2(x, y, f)))));
// V7.2: alguma ponta do contorno de "a" cai no miolo de "b" (fora dos furos) ou a menos de "tol" da borda dele
function tampasEncostam(a, b, tol) {
  const t2 = tol * tol;
  const pertoBorda = (x, y, pts) => { for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [x1, y1] = pts[j]; const [x2, y2] = pts[i]; const dx = x2 - x1; const dy = y2 - y1; const L = dx * dx + dy * dy || 1e-12; const k = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L)); const ex = x1 + dx * k - x; const ey = y1 + dy * k - y; if (ex * ex + ey * ey < t2) return true; } return false; };
  for (const an of a.aneisUW) {
    const passo = Math.max(1, Math.floor(an.fora.length / 24));
    for (let i = 0; i < an.fora.length; i += passo) {
      const [x, y] = an.fora[i];
      for (const bn of b.aneisUW) {
        if (dentro2(x, y, bn.fora) && !bn.furos.some((f) => dentro2(x, y, f))) return true;
        if (pertoBorda(x, y, bn.fora) || bn.furos.some((f) => pertoBorda(x, y, f))) return true;
      }
    }
  }
  return false;
}
const caixaUW = (tp) => { const c = [Infinity, Infinity, -Infinity, -Infinity]; for (const an of tp.aneisUW) for (const [x, y] of an.fora) { c[0] = Math.min(c[0], x); c[1] = Math.min(c[1], y); c[2] = Math.max(c[2], x); c[3] = Math.max(c[3], y); } return c; };

// geometria da tampa virada para "normal" (±1 no eixo do corte), afundada "afunda" para dentro do pedaço; o miolo
// (vértices longe da borda) sobe "ergue" para fora do pedaço: assim o áspero nunca deixa aparecer, furando a tampa,
// a ponta das paredes de malhas de dentro (que foram cortadas lisas no plano). A borda fica colada na parede de fora.
function geoDaTampa(tp, ct, normal, afunda, ergue, escalaUV) {
  const pos = new Float32Array(tp.tris.length * 9); const nor = new Float32Array(tp.tris.length * 9); const uv = new Float32Array(tp.tris.length * 6);
  const P = (v) => { const p = [0, 0, 0]; p[ct.k] = v.e + normal * ((v.borda ? 0 : ergue) - afunda); p[ct.u] = v.u; p[ct.w] = v.w; return p; };
  const n = new THREE.Vector3(); const e1 = new THREE.Vector3(); const e2 = new THREE.Vector3();
  tp.tris.forEach((t, q) => {
    let [A, B, C] = t.map((i) => P(tp.vs[i]));
    e1.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); e2.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]); n.crossVectors(e1, e2);
    if (n.getComponent(ct.k) * normal < 0) { [B, C] = [C, B]; n.negate(); }
    n.normalize();
    [A, B, C].forEach((p, j) => { pos.set(p, q * 9 + j * 3); nor.set([n.x, n.y, n.z], q * 9 + j * 3); uv.set([p[ct.u] * escalaUV, p[ct.w] * escalaUV], q * 6 + j * 2); });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (tp.cores) { // V7.2: miolo de cada peça com a cor dela (malha juntada por material com cor por vértice)
    const cor = new Float32Array(tp.tris.length * 9); const c = new THREE.Color();
    tp.tris.forEach((_, q) => { escurecerMiolo(c.setRGB(...tp.cores[q])); for (let j = 0; j < 3; j++) c.toArray(cor, q * 9 + j * 3); });
    g.setAttribute('color', new THREE.BufferAttribute(cor, 3));
  }
  return g;
}
const escurecerMiolo = (cor) => { const hsl = {}; cor.getHSL(hsl); return cor.setHSL(hsl.h, hsl.s * 0.8, Math.max(0.08, hsl.l * (hsl.l > 0.8 ? 0.86 : 0.8))); };

// cor do miolo: a do material, um pouco mais escura e menos saturada (madeira → madeira por dentro)
function materialMiolo(mat, cache) {
  if (cache.has(mat)) return cache.get(mat);
  let m = null;
  if (mat && !(mat.transparent && (mat.opacity ?? 1) < 0.99) && mat.visible !== false) {
    const vc = !!mat.vertexColors; // V7.2: a cor vem por vértice (geoDaTampa já escurece)
    const cor = vc ? new THREE.Color('#ffffff') : escurecerMiolo(mat.color ? mat.color.clone() : new THREE.Color('#bdb6aa'));
    m = new THREE.MeshStandardMaterial({ color: cor, vertexColors: vc, roughness: Math.min(1, Math.max(0.75, mat.roughness ?? 0.9)), metalness: 0, side: THREE.DoubleSide, flatShading: true });
    m.name = 'miolo';
  }
  cache.set(mat, m);
  return m;
}

// V7.2: recheio com cor própria (malha com userData.corMiolo), sem escurecer
function materialRecheio(cor, cache) {
  const k = `recheio:${cor}`;
  if (!cache.has(k)) { const m = new THREE.MeshStandardMaterial({ color: cor, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, flatShading: true }); m.name = 'miolo'; cache.set(k, m); }
  return cache.get(k);
}

function prepararQuebra(obj, d, id, escala, decalques) {
  const malhas = malhasDo(obj, true);
  if (!malhas.length) return null;
  const r = rng(1 + (d.semente ?? semDe(id)) * 7919);
  // divide os triângulos grandes antes de separar, para os pedaços terem forma de pedaço (não de lasca)
  const caixa0 = new THREE.Box3();
  for (const { mesh, rel } of malhas) { mesh.geometry.computeBoundingBox(); caixa0.union(mesh.geometry.boundingBox.clone().applyMatrix4(rel)); }
  const t0 = caixa0.getSize(new THREE.Vector3());
  const limite = Math.max(t0.x, t0.y, t0.z) / (d.tipo === 'lascar' ? 14 : d.tipo === 'partir_ao_meio' ? 12 : 7); // V7.1: corte mais limpo
  const itens = malhas.map(({ mesh, rel }) => {
    // V7.2: objeto oco tem malhas de poucas faces grandes (casca): orçamento pela estimativa, senão a divisão para
    // no meio e deixa junção em T (o contorno do corte não fecha e a tampa enche o vão)
    const orc = obj.userData.ocoV72 ? Math.min(40000, Math.max(3000, 60000 / malhas.length, estimarDivisao(mesh.geometry, rel, limite))) : Math.max(3000, 60000 / malhas.length);
    const g = subdividir(mesh.geometry, rel, -1, limite, orc);
    g.applyMatrix4(rel);
    // cor (material) de cada triângulo, quando a malha tem grupos
    const nTri = g.attributes.position.count / 3; const matTri = new Uint8Array(nTri);
    for (const gr of g.groups) for (let t = gr.start / 3; t < (gr.start + gr.count) / 3 && t < nTri; t++) matTri[t] = gr.materialIndex;
    return { mesh, geo: g, base: g.attributes.position.array, matTri };
  });
  const cx = caixaDe(itens);
  const n = Math.max(2, Math.min(12, Math.round(d.pedacos ?? 5)));
  let blocos;
  let eParte = 0;
  if (d.tipo === 'partir_ao_meio') {
    // V7.1: duas metades cortadas num plano (eixo "x": esquerda/direita; "z": frente/trás), um tico fora do meio
    eParte = EIXO[d.eixo || 'x'] ?? 0; if (eParte === 1) eParte = 0;
    const corte = cx.centro[eParte] + cx.tam[eParte] * Math.max(-0.4, Math.min(0.4, d.posicao ?? (r() - 0.5) * 0.08));
    const a = { min: cx.min.slice(), max: cx.max.slice() }; const c = { min: cx.min.slice(), max: cx.max.slice() };
    a.max[eParte] = corte; c.min[eParte] = corte;
    blocos = [a, c];
  } else if (d.tipo === 'lascar') {
    // V7.1: só um pedaço do canto (na face "lado", em cima ou embaixo, à direita/esquerda/meio) sai; o resto fica
    const f = Math.max(0.1, Math.min(0.6, d.tamanho ?? 0.3));
    const face = LADOS[d.lado || 'frente'] || LADOS.frente;
    const lasca = { min: cx.min.slice(), max: cx.max.slice() };
    for (let k = 0; k < 3; k++) {
      const L = cx.tam[k] * f;
      let lado = face[k];
      if (k === 1 && !lado) lado = d.canto === 'baixo' ? -1 : 1;
      if (k !== 1 && !lado) { const ld = d.lateral ?? 'direita'; lado = ld === 'meio' ? 0 : (ld === 'esquerda' ? -1 : 1) * (k === 0 ? 1 : (face[0] > 0 ? -1 : 1)); }
      if (lado > 0) lasca.min[k] = cx.max[k] - L;
      else if (lado < 0) lasca.max[k] = cx.min[k] + L;
      else { lasca.min[k] = cx.centro[k] - L / 2; lasca.max[k] = cx.centro[k] + L / 2; }
    }
    blocos = [lasca, { min: cx.min.slice(), max: cx.max.slice() }];
  } else blocos = dividirCaixa(cx, n, r);
  // V7.1: partir_ao_meio e lascar cortam de verdade (quebrar segue igual à V7.0: triângulo inteiro pelo centro)
  const maxDim = Math.max(...cx.tam); const qCh = maxDim * 2e-6; const fol = maxDim * 3.7e-6; // folga: o plano não cai em cima de vértice
  const rT = rng(7 + (d.semente ?? semDe(id)) * 104729); // sorteio próprio (não muda o voo dos pedaços)
  let cortes = null;
  if (d.tipo === 'partir_ao_meio') {
    // a racha não é serrada: o plano ganha um zigue-zague (rede grossa sorteada, linear entre os nós → facetado)
    const [u, w] = EIXOS_UW[eParte];
    const passo = Math.max(cx.tam[u], cx.tam[w]) / 5;
    const nu = Math.max(1, Math.round(cx.tam[u] / passo)); const nw = Math.max(1, Math.round(cx.tam[w] / passo));
    const nos = Array.from({ length: (nu + 1) * (nw + 1) }, () => rT() * 2 - 1);
    const amp = Math.min(0.1 * cx.tam[eParte], 0.05 * maxDim) * (d.irregular ?? (obj.userData.ocoV72 ? 0.4 : 1)); // V7.2: oco (parede fina) racha mais reto
    const h = (pu, pw) => {
      const x = Math.min(nu, Math.max(0, (pu - cx.min[u]) / cx.tam[u] * nu)); const y = Math.min(nw, Math.max(0, (pw - cx.min[w]) / cx.tam[w] * nw));
      const i = Math.min(nu - 1, Math.floor(x)); const j = Math.min(nw - 1, Math.floor(y)); const fx = x - i; const fy = y - j;
      const N = (a, b) => nos[b * (nu + 1) + a];
      return amp * ((N(i, j) * (1 - fx) + N(i + 1, j) * fx) * (1 - fy) + (N(i, j + 1) * (1 - fx) + N(i + 1, j + 1) * fx) * fy);
    };
    cortes = [{ k: eParte, u, w, c: blocos[0].max[eParte] + fol, s: 1, h, amp }];
  } else if (d.tipo === 'lascar') {
    cortes = [];
    for (let k = 0; k < 3; k++) {
      const [u, w] = EIXOS_UW[k];
      if (blocos[0].min[k] > cx.min[k] + maxDim * 1e-4) cortes.push({ k, u, w, c: blocos[0].min[k] + fol, s: -1, h: null, amp: 0 });
      if (blocos[0].max[k] < cx.max[k] - maxDim * 1e-4) cortes.push({ k, u, w, c: blocos[0].max[k] + fol, s: 1, h: null, amp: 0 });
    }
  }
  if (cortes?.length) cortarItens(itens, cortes);
  const qual = (x, y, z) => {
    let melhor = 0; let dist = Infinity;
    blocos.forEach((b, i) => {
      const dx = Math.max(b.min[0] - x, 0, x - b.max[0]); const dy = Math.max(b.min[1] - y, 0, y - b.max[1]); const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
      const q = dx * dx + dy * dy + dz * dz;
      if (q < dist) { dist = q; melhor = i; }
    });
    return melhor;
  };
  const dupla = new Map();
  const matDupla = (m) => {
    if (Array.isArray(m)) return m.map(matDupla);
    if (!dupla.has(m)) { const c = m.clone(); c.side = THREE.DoubleSide; dupla.set(m, c); }
    return dupla.get(m);
  };
  // triângulos de cada malha separados por bloco
  const porBloco = blocos.map(() => []);
  for (const it of itens) {
    const P = it.base; const nTri = P.length / 9;
    const lados = blocos.map(() => []);
    for (let t = 0; t < nTri; t++) {
      const o = t * 9;
      if (it.ladoTri) { lados[it.ladoTri[t]].push(t); continue; }
      lados[qual((P[o] + P[o + 3] + P[o + 6]) / 3, (P[o + 1] + P[o + 4] + P[o + 7]) / 3, (P[o + 2] + P[o + 5] + P[o + 8]) / 3)].push(t);
    }
    lados.forEach((tris, i) => { if (tris.length) porBloco[i].push({ it, tris }); });
  }
  // tira as malhas originais e monta os pedaços (grupos com o pivô no centro de cada um)
  for (const it of itens) it.mesh.parent?.remove(it.mesh);
  const pedacos = [];
  porBloco.forEach((partes, i) => {
    if (!partes.length) return;
    const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
    for (const { it, tris } of partes) for (const t of tris) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) { const x = it.base[t * 9 + v * 3 + k]; if (x < min[k]) min[k] = x; if (x > max[k]) max[k] = x; }
    const c = min.map((x, k) => (x + max[k]) / 2);
    const grupo = new THREE.Group(); grupo.name = `pedaco_${i}`;
    grupo.position.set(c[0], c[1], c[2]);
    for (const { it, tris: soltos } of partes) {
      const multi = Array.isArray(it.mesh.material);
      const tris = multi ? soltos.slice().sort((a, b) => it.matTri[a] - it.matTri[b]) : soltos;
      const g = new THREE.BufferGeometry();
      if (multi) {
        let ini = 0;
        for (let j = 1; j <= tris.length; j++) {
          if (j === tris.length || it.matTri[tris[j]] !== it.matTri[tris[ini]]) { g.addGroup(ini * 3, (j - ini) * 3, it.matTri[tris[ini]]); ini = j; }
        }
      }
      for (const [nm, a] of Object.entries(it.geo.attributes)) {
        const s = a.itemSize; const arr = new (a.array.constructor)(tris.length * 3 * s);
        tris.forEach((t, j) => arr.set(a.array.subarray(t * 3 * s, (t + 1) * 3 * s), j * 3 * s));
        if (nm === 'position') for (let q = 0; q < arr.length; q += 3) { arr[q] -= c[0]; arr[q + 1] -= c[1]; arr[q + 2] -= c[2]; }
        g.setAttribute(nm, new THREE.BufferAttribute(arr, s, a.normalized));
      }
      const m = new THREE.Mesh(g, matDupla(it.mesh.material));
      m.castShadow = it.mesh.castShadow; m.receiveShadow = it.mesh.receiveShadow;
      grupo.add(m);
    }
    obj.add(grupo);
    pedacos.push({ grupo, c, meia: max.map((x, k) => (x - min[k]) / 2), bloco: blocos[i] });
  });
  // V7.1: tampas de miolo em cada plano de corte, uma para cada lado, presas ao pedaço (aparecem no "em")
  const tampas = [];
  if (cortes?.length) {
    const cache = new Map();
    const p0 = pedacos.find((pd) => pd.bloco === blocos[0]); const p1 = pedacos.find((pd) => pd.bloco === blocos[1]);
    cortes.forEach((ct, ci) => {
      const outros = cortes.filter((o) => o.k !== ct.k);
      // relevo de fratura de dentro da tampa: o zigue-zague da racha + um áspero miúdo (mesmo nas duas metades)
      const aspero = ct.amp ? ct.amp * 0.12 : limite * 0.1;
      const relevo = (pu, pw) => {
        const x = Math.sin(pu * 127.1 / maxDim + pw * 311.7 / maxDim + ci * 1.7 + 0.31) * 43758.5453;
        return ct.c + (ct.h ? ct.h(pu, pw) : 0) + aspero * ((x - Math.floor(x)) * 2 - 1);
      };
      const feitas = [];
      for (const it of itens) {
        const mats = Array.isArray(it.mesh.material) ? it.mesh.material : [it.mesh.material];
        const corFixa = it.mesh.userData.corMiolo; // V7.2: recheio da parede (espuma da geladeira) com cor própria
        const vc = !corFixa && mats.some((m) => m?.vertexColors) && it.cor0;
        const tp = tampaDoCorte(it.base0, ct, outros, qCh, limite * 1.5, relevo, vc ? it.cor0 : null); // facetas largas (pedaço, não papel amassado)
        if (!tp) continue;
        // material: o mais comum entre os triângulos da malha (malha com várias cores)
        let mi = 0;
        if (mats.length > 1) { const cont = new Map(); for (const m of it.matTri) cont.set(m, (cont.get(m) || 0) + 1); mi = [...cont.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]; }
        const mat = corFixa ? materialRecheio(corFixa, cache) : materialMiolo(mats[mi] ?? mats[0], cache);
        if (mat) feitas.push({ tp, mat, it, fixa: !!corFixa });
      }
      // tampas de malhas que se sobrepõem: a que fica inteira dentro de uma maior some (já está coberta); as que só
      // encostam numa maior afundam um tico (sem brigar no z); as soltas (porta, pé de mesa) ficam no plano
      feitas.sort((a, b) => b.tp.area - a.tp.area);
      const vale = [];
      for (const f of feitas) {
        if (vale.some((v) => tampaDentro(f.tp, v.tp))) continue;
        const c = caixaUW(f.tp); const fol2 = maxDim * 0.01;
        // V7.2: encosta de verdade (contorno perto do miolo da outra), não só a caixa: num objeto oco a caixa da casca
        // cobre tudo o que está dentro do vão (comida, prateleira), e isso não pode herdar a cor da parede
        const encosta = vale.filter((v) => { const o = caixaUW(v.tp); return o[0] < c[2] + fol2 && c[0] < o[2] + fol2 && o[1] < c[3] + fol2 && c[1] < o[3] + fol2 && tampasEncostam(f.tp, v.tp, fol2); });
        f.rank = encosta.length;
        if (encosta.length && !f.tp.cores && !encosta[0].tp.cores && !f.fixa && !encosta[0].fixa) f.mat = encosta[0].mat; // colada numa maior (porta na geladeira): mesmo miolo, lê como um bloco só
        vale.push(f);
      }
      const ergue = aspero + maxDim * 0.002;
      vale.forEach(({ tp, mat, it, rank }) => {
        const afunda = Math.min(0.012, 0.0012 * rank) * maxDim;
        [[p0, ct.s], [p1, -ct.s]].forEach(([pd, normal], lado) => {
          if (!pd) return;
          const g = geoDaTampa(tp, ct, normal, afunda, ergue, 1 / maxDim);
          g.translate(-pd.c[0], -pd.c[1], -pd.c[2]);
          const m = new THREE.Mesh(g, mat);
          m.name = `tampa_corte_${ci}_${lado}`; m.userData.tampaCorteV71 = { eixo: ct.k, plano: ct.c, lado };
          m.castShadow = it.mesh.castShadow; m.receiveShadow = it.mesh.receiveShadow; m.visible = false;
          pd.grupo.add(m); tampas.push(m);
        });
      });
    });
  }
  // decalques (rachaduras) vão junto do pedaço onde estão
  for (const dc of decalques || []) {
    const p = dc.ponto; const pd = pedacos.find((x) => p.every((v, k) => v >= x.bloco.min[k] - 1e-4 && v <= x.bloco.max[k] + 1e-4)) || pedacos[0];
    dc.mesh.parent?.remove(dc.mesh);
    dc.mesh.position.set(-pd.c[0], -pd.c[1], -pd.c[2]);
    pd.grupo.add(dc.mesh);
  }
  // voo de cada pedaço: para fora do centro + para cima, girando; para no chão (base do objeto)
  const forca = d.forca ?? 1; const g = 9.8 / escala; const chao = cx.min[1];
  const Q = new THREE.Quaternion(); const V = new THREE.Vector3();
  for (const pd of pedacos) {
    let dx = pd.c[0] - cx.centro[0]; let dz = pd.c[2] - cx.centro[2];
    const L = Math.hypot(dx, dz);
    if (L < 1e-4) { const a = r() * Math.PI * 2; dx = Math.cos(a); dz = Math.sin(a); } else { dx /= L; dz /= L; }
    const alto = (pd.c[1] - cx.min[1]) / cx.tam[1];
    // a câmera costuma estar na frente (+z): os pedaços voam mais para os lados e para trás do que para ela
    if (dz > 0) dz *= 0.35;
    if (d.tipo === 'lascar') { const fc = LADOS[d.lado || 'frente'] || LADOS.frente; if (fc[0] || fc[2]) { dx = dx * 0.4 + fc[0] * 0.8; dz = dz * 0.4 + fc[2] * 0.35; } }
    pd.v = [dx * forca * (0.6 + 0.7 * r()) / escala, forca * (0.6 + alto * 1.2 + 0.6 * r()) / escala, dz * forca * (0.6 + 0.7 * r()) / escala];
    pd.eixo = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    pd.w = forca * (2 + r() * 4);
    // pouso: primeiro instante em que o canto mais baixo do pedaço (girado) toca o chão descendo
    const cantos = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) cantos.push(new THREE.Vector3(sx * pd.meia[0], sy * pd.meia[1], sz * pd.meia[2]));
    const baixo = (dt) => { Q.setFromAxisAngle(pd.eixo, pd.w * dt); return Math.min(...cantos.map((k) => V.copy(k).applyQuaternion(Q).y)); };
    pd.pouso = null;
    for (let dt = 1 / 240; dt < 8; dt += 1 / 240) {
      const y = pd.c[1] + pd.v[1] * dt - 0.5 * g * dt * dt;
      if (pd.v[1] - g * dt < 0 && y + baixo(dt) <= chao) { pd.pouso = { dt, y: chao - baixo(dt) }; break; }
    }
  }
  const em = d.em ?? 0;
  if (d.tipo === 'partir_ao_meio') {
    // cada metade tomba para fora girando na quina de baixo de fora (como um tronco rachado que se abre)
    const graus = Math.max(5, Math.min(100, d.graus ?? 85)) * DEG; const dur = Math.max(0.15, d.duracao ?? 0.7);
    const abre = (d.abertura ?? 0.04) * cx.tam[eParte];
    const eixoGiro = eParte === 0 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    for (const pd of pedacos) {
      const lado = pd.c[eParte] < cx.centro[eParte] ? -1 : 1;
      pd.lado = lado;
      pd.pivo = [0, 0, 0]; pd.pivo[1] = chao; pd.pivo[eParte] = lado < 0 ? cx.min[eParte] : cx.max[eParte];
      pd.pivo[eParte === 0 ? 2 : 0] = pd.c[eParte === 0 ? 2 : 0];
      pd.sinal = eParte === 0 ? -lado : lado; // topo para fora
    }
    const R = new THREE.Vector3();
    return (t) => {
      const x = cl((t - em) / dur);
      const a = graus * x * x; // cai acelerando (gravidade)
      const fim = (t - em) / dur;
      const quique = fim > 1 ? 0.05 * graus * Math.sin(Math.min(1, (fim - 1) / 0.35) * Math.PI) * Math.max(0, 1 - (fim - 1) / 0.35) : 0;
      const sep = abre * Math.min(1, Math.max(0, t - em) / 0.12);
      for (const m of tampas) m.visible = t >= em;
      for (const pd of pedacos) {
        Q.setFromAxisAngle(eixoGiro, pd.sinal * (a - quique));
        R.set(pd.c[0] - pd.pivo[0], pd.c[1] - pd.pivo[1], pd.c[2] - pd.pivo[2]).applyQuaternion(Q);
        pd.grupo.position.set(pd.pivo[0] + R.x, pd.pivo[1] + R.y, pd.pivo[2] + R.z);
        pd.grupo.position.setComponent(eParte, pd.grupo.position.getComponent(eParte) + pd.lado * sep);
        pd.grupo.quaternion.copy(Q);
      }
    };
  }
  const voam = d.tipo === 'lascar' ? pedacos.filter((pd) => pd.bloco === blocos[0]) : pedacos;
  return (t) => {
    const dt0 = Math.max(0, t - em);
    for (const m of tampas) m.visible = t >= em;
    for (const pd of voam) {
      const dt = pd.pouso ? Math.min(dt0, pd.pouso.dt) : dt0;
      const y = pd.pouso && dt0 >= pd.pouso.dt ? pd.pouso.y : pd.c[1] + pd.v[1] * dt - 0.5 * g * dt * dt;
      pd.grupo.position.set(pd.c[0] + pd.v[0] * dt, y, pd.c[2] + pd.v[2] * dt);
      pd.grupo.quaternion.setFromAxisAngle(pd.eixo, pd.w * dt);
    }
  };
}

// ---------- rachadura (decalque PNG) ----------
function prepararRachaduras(obj, lista, escala) {
  const malhas = malhasDo(obj);
  if (!malhas.length) return { atualizar: null, decalques: [] };
  const caixa = new THREE.Box3();
  for (const { mesh, rel } of malhas) { mesh.geometry.computeBoundingBox(); caixa.union(mesh.geometry.boundingBox.clone().applyMatrix4(rel)); }
  const centro = caixa.getCenter(new THREE.Vector3()); const tam = caixa.getSize(new THREE.Vector3());
  const invObj = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const ray = new THREE.Raycaster();
  const decalques = []; const estados = [];
  for (const rc of lista) {
    const n = new THREE.Vector3(...(LADOS[rc.lado || 'frente'] || LADOS.frente));
    const up = Math.abs(n.y) > 0.5 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    const tg = new THREE.Vector3().crossVectors(up, n).normalize();
    const [pu, pv] = rc.ponto || [0, 0];
    const alvo = centro.clone().addScaledVector(tg, pu).addScaledVector(up, pv);
    const origem = alvo.clone().addScaledVector(n, tam.length() + 1);
    const mw = obj.matrixWorld;
    ray.set(origem.clone().applyMatrix4(mw), n.clone().negate().transformDirection(mw));
    const hit = ray.intersectObjects(malhas.map((x) => x.mesh), false)[0];
    if (!hit) continue;
    const faceTam = [tam.x, tam.y, tam.z].filter((_, k) => Math.abs(n.getComponent(k)) < 0.5);
    const S = rc.tamanho ?? Math.max(0.2, Math.min(...faceTam) * 0.8);
    const nMundo = n.clone().transformDirection(mw);
    const proj = new THREE.Object3D(); proj.position.copy(hit.point);
    proj.up.copy(up.clone().transformDirection(mw));
    proj.lookAt(hit.point.clone().add(nMundo));
    proj.rotateZ((rc.giro || 0) * DEG);
    const ws = escala;
    const tamanho = new THREE.Vector3(S * ws, S * ws, Math.min(S, 0.4) * ws);
    const geos = [];
    for (const { mesh } of malhas) {
      const g = new DecalGeometry(mesh, hit.point, proj.rotation, tamanho);
      if (g.attributes.position.count) geos.push(g);
    }
    if (!geos.length) continue;
    // junta, passa para o espaço do objeto e afasta um tico da superfície (não briga com a face)
    const pos = []; const nor = []; const uv = [];
    for (const g of geos) {
      const gp = g.attributes.position.array; const gn = g.attributes.normal.array; const gu = g.attributes.uv.array;
      if (!rc.marcaV71) { pos.push(...gp); nor.push(...gn); uv.push(...gu); continue; }
      // V7.1 (só marcas): fora as faces quase de lado para o projetor, que esticariam a imagem em riscos
      for (let i = 0; i + 8 < gp.length; i += 9) {
        const nx = gn[i] + gn[i + 3] + gn[i + 6]; const ny = gn[i + 1] + gn[i + 4] + gn[i + 7]; const nz = gn[i + 2] + gn[i + 5] + gn[i + 8];
        const l = Math.hypot(nx, ny, nz) || 1;
        if ((nx * nMundo.x + ny * nMundo.y + nz * nMundo.z) / l < 0.4) continue;
        pos.push(...gp.subarray(i, i + 9)); nor.push(...gn.subarray(i, i + 9)); uv.push(...gu.subarray((i / 3) * 2, (i / 3) * 2 + 6));
      }
    }
    if (!pos.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.applyMatrix4(invObj);
    const P = geo.attributes.position; const N = geo.attributes.normal;
    const afasta = 0.004 / escala;
    for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * afasta, P.getY(i) + N.getY(i) * afasta, P.getZ(i) + N.getZ(i) * afasta);
    const nomes = estagiosDe(rc.imagem ?? 'rachadura');
    const cor = rc.cor ?? (rc.marcaV71 || String(rc.imagem).startsWith('rachadura_teia') ? '#ffffff' : '#2a2522');
    const malhasEst = nomes.map((nome) => {
      const tex = texturaDe(nome);
      if (!tex) return null;
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, color: cor, transparent: true, opacity: Math.min(1, Math.max(0, rc.opacidade ?? 1)), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      m.name = `${rc.marcaV71 ? 'marca' : 'rachadura'}_${nome}`; m.userData.rachaduraV7 = true; m.castShadow = false; m.receiveShadow = false; m.renderOrder = 2; m.visible = false;
      const grupo = new THREE.Group(); grupo.add(m); obj.add(grupo);
      decalques.push({ mesh: grupo, ponto: hit.point.clone().applyMatrix4(invObj).toArray() });
      return m;
    }).filter(Boolean);
    if (malhasEst.length) estados.push({ rc, malhas: malhasEst });
  }
  const atualizar = (t) => {
    for (const { rc, malhas: ms } of estados) {
      let i;
      if (rc.marcaV71 && (rc.estagio !== undefined || (rc.de === undefined && rc.ate === undefined))) {
        i = Math.min(ms.length - 1, Math.max(0, Math.round(rc.estagio ?? ms.length) - 1)); // marca parada (já estava lá)
      } else {
        const de = rc.de ?? 0; const ate = rc.ate ?? de + 0.8;
        const k = t < de ? -1 : cl((t - de) / Math.max(1e-6, ate - de));
        i = k < 0 ? -1 : Math.min(ms.length - 1, Math.floor(k * ms.length * 0.9999));
      }
      ms.forEach((m, j) => { m.visible = j === i; });
    }
  };
  return { atualizar, decalques };
}

// monta tudo para uma entidade de objeto; devolve atualizar(t) ou null
export function prepararDeformacoesV7(ent, o, verba=vertices74(4,30,1)) {
  const lista = Array.isArray(o.deformar) ? o.deformar : o.deformar ? [o.deformar] : [];
  // V7.1: "marca" (queimado, ferrugem, mofo, mancha_agua, sujeira) usa o mesmo decalque da rachadura, com PNG colorido
  const rachas = [...[].concat(o.rachadura || []), ...[].concat(o.marca || []).map((m) => ({ ...m, imagem: m.imagem ?? 'sujeira', marcaV71: true }))];
  if (!lista.length && !rachas.length) return null;
  const obj = ent.obj; const s = ent.escala || 1;
  const passos = [];
  const forma = lista.filter((d) => FORMAS_V7.includes(d.tipo));
  const quebra = lista.find((d) => QUEBRAS_V7.includes(d.tipo)); // quebrar, partir_ao_meio ou lascar (V7.1)
  const { atualizar: rach, decalques } = rachas.length ? prepararRachaduras(obj, rachas, s) : { atualizar: null, decalques: [] };
  if (forma.length) { const f = prepararForma(obj, forma, verba); if (f) passos.push(f); }
  if (quebra) { const q = prepararQuebra(obj, quebra, ent.id, s, decalques); if (q) passos.push(q); }
  if (rach) passos.push(rach);
  return passos.length ? (t) => { for (const p of passos) p(t); } : null;
}
