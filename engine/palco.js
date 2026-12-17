// Palco: renderer, cena, câmera, luz e pós-processamento por nível de qualidade.
//   basica  → sem pós (mais rápido)
//   media   → antisserrilhado + correção de cor (bom para prévia e para máquinas sem placa de vídeo)
//   alta    → + oclusão de luz em meia resolução + brilho (padrão)
//   maxima  → oclusão em resolução cheia (o visual original, mais lento)

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { setupEnvironment } from '../assets/index.js';
import { semente } from './util.js';

export const QUALIDADES = ['basica', 'media', 'alta', 'maxima'];

const GRADE = {
  uniforms: { tDiffuse: { value: null }, contraste: { value: 1.08 }, saturacao: { value: 1.2 }, vinheta: { value: 0.18 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contraste; uniform float saturacao; uniform float vinheta; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 col = c.rgb; float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturacao); col = (col - 0.5) * contraste + 0.5;
      float d = distance(vUv, vec2(0.5)); col *= 1.0 - vinheta * smoothstep(0.38, 0.9, d);
      gl_FragColor = vec4(col, c.a); }`,
};

// V6.14: mapa de ambiente do céu para o vidro refletir (só no JS; o Rust não tem env map e usa o tom de céu por
// vértice do vidro). Esfera com o gradiente zênite → horizonte → chão, tirada da cor do horizonte (scene.background)
// e refeita no MESMO alvo PMREM quando o céu muda: a textura entregue ao material nunca troca de objeto.
// Criada só no primeiro pedido; a cor do horizonte vai em degraus de 1/64 (horário dinâmico não refaz todo quadro).
const CEU_V6 = { escala: 0.8, chao: new THREE.Color('#4a4f57') };
function criarMapaCeuV6(renderer, pmrem) {
  let alvoCubo = null; let camCubo = null; let cenaCeu = null; let cores = null; let alvoPmrem = null; let chave = '';
  const H = new THREE.Color(); const Z = new THREE.Color(); const C = new THREE.Color(); const hsl = {};
  const montar = () => {
    alvoCubo = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType });
    camCubo = new THREE.CubeCamera(0.1, 10, alvoCubo);
    const geo = new THREE.SphereGeometry(5, 24, 16);
    cores = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
    geo.setAttribute('color', cores);
    cenaCeu = new THREE.Scene();
    cenaCeu.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, toneMapped: false })));
  };
  const gerar = (horizonte) => {
    const q = (v) => Math.round(v * 64) / 64;
    const k = horizonte?.isColor ? `${q(horizonte.r)}|${q(horizonte.g)}|${q(horizonte.b)}` : 'padrao';
    if (k === chave) return;
    chave = k;
    if (horizonte?.isColor) H.setRGB(q(horizonte.r), q(horizonte.g), q(horizonte.b)); else H.set('#bfe3fb');
    // zênite: o mesmo matiz, mais saturado e mais escuro (dia #bfe3fb → ~#2f8ee0; noite #2a3d6e → ~#0f1c45)
    H.getHSL(hsl);
    Z.setHSL(hsl.h, Math.min(1, hsl.s * 1.35), hsl.l * 0.6);
    const pos = cenaCeu.children[0].geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 5;
      if (y >= 0) C.copy(H).lerp(Z, Math.pow(y, 0.6)); else C.copy(H).lerp(CEU_V6.chao, Math.min(1, -y * 5)).multiplyScalar(0.6);
      C.multiplyScalar(CEU_V6.escala);
      cores.setXYZ(i, C.r, C.g, C.b);
    }
    cores.needsUpdate = true;
    camCubo.update(renderer, cenaCeu);
    alvoPmrem = pmrem.fromCubemap(alvoCubo.texture, alvoPmrem);
  };
  return {
    textura: () => { if (!cenaCeu) { montar(); gerar(null); } return alvoPmrem.texture; },
    acompanhar: (fundo) => { if (cenaCeu) gerar(fundo); },
  };
}

// perfil (V4, opcional): { qualidade, sombraMapa, sombraSuave, antialias, profundidade } — ver engine/desempenho.js.
// Sem perfil, o palco é exatamente o da V3.
// V4: saída (tom + sRGB) e correção de cor numa passagem só — a mesma conta, uma tela inteira a menos por quadro
function saidaComGrade() {
  const p = new OutputPass();
  Object.assign(p.uniforms, { contraste: { value: GRADE.uniforms.contraste.value }, saturacao: { value: GRADE.uniforms.saturacao.value }, vinheta: { value: GRADE.uniforms.vinheta.value } });
  p.material.uniforms = p.uniforms;
  let fs = OutputShader.fragmentShader.replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform float contraste; uniform float saturacao; uniform float vinheta;');
  const i = fs.lastIndexOf('}');
  fs = `${fs.slice(0, i)}
    vec3 col = gl_FragColor.rgb; float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, saturacao); col = (col - 0.5) * contraste + 0.5;
    float dv = distance(vUv, vec2(0.5)); col *= 1.0 - vinheta * smoothstep(0.38, 0.9, dv);
    gl_FragColor.rgb = col;
  ${fs.slice(i)}`;
  p.material.fragmentShader = fs;
  return p;
}

export function criarPalco({ versao, canvas, W, H, qualidade = 'alta', ambiente = 'dia', perfil = null, profundidade = false }) {
  if (perfil?.qualidade) qualidade = perfil.qualidade;
  if (!['basica', 'media', 'alta', 'maxima'].includes(qualidade)) qualidade = 'alta';
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: qualidade === 'basica' && perfil?.antialias !== false, preserveDrawingBuffer: true, stencil: true });
  } catch (e) {
    throw new Error(`Não foi possível iniciar o WebGL (${e.message}). Ative a aceleração de hardware do navegador.`);
  }
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = perfil?.sombraSuave ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.88;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, W / H, versao >= 7 ? .015 : .5, 900);
  const env = setupEnvironment(scene, { time: ambiente, area: 30, fogFar: 420 });
  scene.add(env.sun.target);
  env.sun.shadow.bias = -0.0004;
  env.sun.shadow.normalBias = 0.04;
  if (qualidade === 'basica' || qualidade === 'media') env.sun.shadow.mapSize.set(1536, 1536);
  if (perfil?.sombraMapa) env.sun.shadow.mapSize.set(perfil.sombraMapa, perfil.sombraMapa);
  if (perfil?.sombraSuave) env.sun.shadow.radius = 3;

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.32;
  // V6.14: o vidro V6 (assets/scenery/buildings.js) pede o mapa do céu daqui; V1–V5 nunca pedem e nada é criado
  const ceuV6 = criarMapaCeuV6(renderer, pmrem);
  scene.userData.mapaCeuV6 = ceuV6.textura;

  let composer = null;
  const passes = {};
  if (qualidade !== 'basica') {
    const alvo = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: qualidade === 'media' ? 2 : 4, stencilBuffer: true });
    composer = new EffectComposer(renderer, alvo);
    composer.setPixelRatio(1);
    composer.setSize(W, H);
    composer.addPass(new RenderPass(scene, camera));
    if (qualidade === 'alta' || qualidade === 'maxima') {
      const meia = qualidade === 'alta';
      // V5: o ruído do GTAO nasce do Math.random → com semente, duas execuções dão o mesmo quadro (mesmo hash)
      const aleatorio = Math.random;
      Math.random = semente(20261205);
      let gtao;
      try { gtao = new GTAOPass(scene, camera, meia ? W / 2 : W, meia ? H / 2 : H); } finally { Math.random = aleatorio; }
      gtao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: meia ? 10 : 16, distanceFallOff: 1, screenSpaceRadius: false });
      gtao.blendIntensity = 0.9;
      if (meia) { const set = gtao.setSize.bind(gtao); gtao.setSize = (w, h) => set(w / 2, h / 2); }
      // tampas de corte, contadores de stencil e camadas 2D não entram na oclusão de luz
      const esconde = gtao._overrideVisibility.bind(gtao);
      gtao._overrideVisibility = () => {
        esconde();
        scene.traverse((o) => { if (o.userData.semAO && o.visible) { o.visible = false; gtao._visibilityCache.push(o); } });
      };
      composer.addPass(gtao);
      passes.gtao = gtao;
      // V4 (perfil alto): brilho calculado em 1/4 da tela — o brilho é suave e quase não muda, mas custa ~4× menos
      const fb = perfil && meia ? 4 : meia ? 2 : 1;
      // V4: limiar 1,3 — só o que realmente emite luz brilha (na V3, 0,92 deixava interiores claros "lavados")
      passes.bloom = new UnrealBloomPass(new THREE.Vector2(W / fb, H / fb), perfil ? 0.14 : 0.1, 0.5, perfil ? 1.3 : 0.92);
      composer.addPass(passes.bloom);
    }
    // V4: profundidade de campo (fundo levemente desfocado, foco no alvo da câmera) — perfil ultra ou visual.profundidade
    if (profundidade || perfil?.profundidade) { passes.dof = new BokehPass(scene, camera, { focus: 10, aperture: 0.0016, maxblur: 0.006 }); composer.addPass(passes.dof); }
    if (perfil) composer.addPass(saidaComGrade());
    else { composer.addPass(new OutputPass()); composer.addPass(new ShaderPass(GRADE)); }
  }

  const sombra0 = env.sun.shadow.mapSize.x;
  let semComposer = false;
  const palco = {
    renderer, scene, camera, env, composer, qualidade, passes, perfil,
    render() {
      ceuV6.acompanhar(scene.background);
      if (composer && !semComposer) composer.render();
      else renderer.render(scene, camera);
    },
    // gerenciador adaptativo (engine/desempenho.js): 0 = tudo; níveis maiores reduzem sombras, pós e resolução
    definirFoco(dist) { if (passes.dof) passes.dof.uniforms.focus.value = dist; },
    aplicarNivel(n) {
      if (passes.dof) passes.dof.enabled = n < 2;
      const mapa = n >= 3 ? Math.min(sombra0, 1024) : sombra0;
      if (env.sun.shadow.mapSize.x !== mapa) { env.sun.shadow.mapSize.set(mapa, mapa); env.sun.shadow.map?.dispose(); env.sun.shadow.map = null; }
      if (passes.gtao) passes.gtao.enabled = n < 4;
      if (passes.bloom) passes.bloom.enabled = n < 4;
      semComposer = n >= 6;
      const escala = n >= 6 ? 0.6 : n >= 5 ? 0.75 : 1;
      if (renderer.getPixelRatio() !== escala) { renderer.setPixelRatio(escala); renderer.setSize(W, H, false); composer?.setPixelRatio(escala); composer?.setSize(W, H); }
    },
  };
  return palco;
}
