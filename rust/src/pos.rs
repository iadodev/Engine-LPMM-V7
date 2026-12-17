// Pos-processamento do palco (engine/palco.js) no motor Rust: MSAA,
// GTAO + denoise de Poisson, bloom (UnrealBloom), bokeh e grao, com a
// saida do palco (ACES 0,88 + sRGB + grade) numa passagem final — a mesma
// ordem do EffectComposer do JS: RenderPass (HDR linear, HalfFloat) ->
// GTAO -> bloom -> bokeh -> OutputPass+grade. Antes o Rust aplicava
// ACES/grade por fragmento em 8 bits e nao tinha pos nenhum (comparacao
// JS x Rust no exemplo-v5: DIFERENTE nas 9 cenas).
//
// Parametros lidos de engine/palco.js (+ engine/desempenho.js e
// engine/player.js p/ quando cada efeito liga):
// - qualidade: perfil manda (economico=basica, equilibrado=media,
//   alto=alta, ultra=maxima); sem perfil vale storyboard.qualidade ou
//   'alta'. basica nao tem composer (sem GTAO/bloom/bokeh/grade);
//   media tem composer sem GTAO/bloom; alta/maxima tem os dois.
// - antisserrilhado: o palco usa MSAA no alvo do composer (samples 2 na
//   media, 4 na alta/maxima) e antialias do canvas na basica (menos no
//   economico, antialias:false). Escolha aqui: MSAA, nao FXAA — FXAA
//   borraria placas/textos e nao e o que o JS faz; MSAA resolve na placa
//   e o fragmento roda 1x por pixel. O x2 da media NAO entra: sem a
//   feature TEXTURE_ADAPTER_SPECIFIC_FORMAT_FEATURES pedida no device,
//   o WebGPU so garante [1, 4] amostras p/ Rgba16Float — conferir a
//   flag MULTISAMPLE_X2 do adaptador nao basta (a UHD 620 anuncia x2
//   com a feature e a criacao da textura caiu na previa, prova
//   2026-12-07). Media usa 4x: a previa e 540x960 sem GTAO/bloom, o
//   fragmento roda 1x/pixel igual e o custo extra e banda do resolve;
//   1x serrilharia placas/textos que o JS media (x2) suaviza.
//   Economico: 1x, como o palco.
// - GTAO (alta: meia resolucao, 10 amostras; maxima: cheia, 16):
//   radius 0,7, distanceExponent 1,4, thickness 1,2, scale 1,1,
//   distanceFallOff 1, screenSpaceRadius false, blendIntensity 0,9.
//   G-buffer (normal de vista + profundidade) redesenhando a cena na
//   resolucao do AO, como o GTAOPass do three (material override:
//   frente apenas, sem blend, profundidade escreve; objetos semAO do
//   manifesto ficam fora, como o palco esconde). Denoise de Poisson do
//   three: 16 amostras, 2 aneis, raio 8, lumaPhi 10, depthPhi 2,
//   normalPhi 3. Ruido do GTAO: quadrado magico 5x5 identico ao three;
//   ruido do denoise: deterministico proprio (o three usa SimplexNoise
//   com a semente do palco — valores diferentes, efeito equivalente).
// - bloom (alta/maxima): resolucao W/fb x H/fb com fb=4 (alta com
//   perfil), 2 (alta sem perfil) ou 1 (maxima); forca 0,14 com perfil
//   ou 0,1 sem; raio 0,5; limiar 1,3 com perfil ou 0,92 sem;
//   smoothWidth 0,01; 5 mips, kernels gaussianos 6/10/14/18/22 e
//   fatores 1/0,8/0,6/0,4/0,2 do UnrealBloomPass do three.
// - bokeh: so com composer e (storyboard.profundidade — visual.
//   profundidade na V4+ ou perfil ultra/ajuste desempenho.profundidade,
//   resolvido pelo exportador) — focus = distancia camera->alvo (o
//   definirFoco do player), aperture 0,0016, maxblur 0,006, 41 taps do
//   BokehShader do three, profundidade redesenhada em resolucao cheia.
// - grao: o palco NUNCA liga grao (nao ha FilmPass nem config no kit).
//   Implementado na saida com intensidade 0 por padrao; so liga se o
//   manifesto trouxer storyboard.grao > 0 (exportador le
//   visual.grao). Semente fixa por quadro (funcao pura de cena/quadro):
//   mesmo quadro, mesmo grao, em qualquer ordem de desenho.
// - grade da saida: saturacao 1,2, contraste 1,08, vinheta 0,18 (palco).
//
// - V7.2 reflexos (SSR, so "versao": 7 no perfil ultra/qualidade maxima;
//   MM_RUST_SSR=0 desliga, p/ medir):
//   reflexo em espaco de tela p/ piso liso, pintura de carro, inox e agua,
//   o mais perto de ray tracing que a CPU (lavapipe) aguenta. O G-buffer do
//   GTAO (resolucao cheia na maxima) guarda no alfa a forca do reflexo e a
//   rugosidade (fs_normal: alfa = degrau 0..7 + 8 se metal, fracao = forca;
//   o GTAO/denoise so leem .rgb, entao V1-V6 nao mudam). Passe fs_ssr em
//   meia resolucao marcha o raio refletido em espaco de vista (24 passos
//   crescentes + 5 de refino binario na profundidade cheia), rejeita
//   acerto em face de costas, borra o acerto pela rugosidade e, se o raio
//   sai da tela, cai na cor do ceu do domo (sem domo: sem reflexo). Peso =
//   forca x Fresnel (Schlick, mais forte rasante). fs_ssr_mistura compoe
//   no HDR em resolucao cheia com a mascara cheia do G-buffer (blend
//   pre-multiplicado: hdr = reflexo*w + hdr*(1-w)), antes do bloom/bokeh.
//   O vidro (desenho.rs) fica fora do G-buffer: o SSR ve o que esta atras.
//
// Declarado: efeito visual e custo na UHD 620 so o PC do criador mede
// (aqui nao ha GPU); domo do ceu nao entra no G-buffer/bokeh (no JS ele
// entra como malha), profundidade do bokeh/GTAO e nearest (o three
// interpola a textura de profundidade empacotada), e na basica o grao
// nao se aplica (sem passagem de saida, como no palco sem composer).

use crate::json::Valor;

// ---------- configuracao (pura, testavel sem GPU) ----------

pub const GTAO_RAIO: f32 = 0.7;
pub const GTAO_EXPOENTE_DISTANCIA: f32 = 1.4;
pub const GTAO_ESPESSURA: f32 = 1.2;
pub const GTAO_ESCALA: f32 = 1.1;
pub const GTAO_QUEDA_DISTANCIA: f32 = 1.0;
pub const GTAO_INTENSIDADE: f32 = 0.9;
pub const DENOISE_LUMA_PHI: f32 = 10.0;
pub const DENOISE_PROFUNDIDADE_PHI: f32 = 2.0;
pub const DENOISE_NORMAL_PHI: f32 = 3.0;
pub const DENOISE_RAIO: f32 = 8.0;
pub const BLOOM_RAIO: f32 = 0.5;
pub const BLOOM_LARGURA_SUAVE: f32 = 0.01;
pub const BOKEH_ABERTURA: f32 = 0.0016;
pub const BOKEH_DESFOQUE_MAX: f32 = 0.006;
// Exposicao ACES padrao do palco (dia); a cena pode trazer outra
// (noite: 0,72 no player) via ParamsQuadro.exposicao.
pub const EXPOSICAO_ACES: f32 = 0.88;

#[derive(Debug, Clone, PartialEq)]
pub struct GtaoCfg {
    pub meia_resolucao: bool,
    pub amostras: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct BloomCfg {
    pub forca: f32,
    pub limiar: f32,
    pub divisor: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ConfigPos {
    pub qualidade: &'static str, // basica | media | alta | maxima
    pub perfil: Option<String>,
    pub amostras_msaa: u32, // so 1 ou 4 (garantidos sem feature especifica)
    pub gtao: Option<GtaoCfg>,
    pub bloom: Option<BloomCfg>,
    pub versao: u32,
    pub reduzir_ao_bruto: bool, // V7 maxima: apenas o alvo de integracao, antes do filtro bilateral
    pub bloom_em_cores: bool, // V7: V1-V6 com bokeh somam so o vermelho do bloom (saida congelada)
    pub bokeh: bool,
    pub grao: f32,
    pub ssr: bool, // V7.2: reflexos em espaco de tela (so V7 + maxima)
}

impl ConfigPos {
    /// Composer do palco: tudo menos basica renderiza HDR + pos.
    pub fn composer(&self) -> bool {
        self.qualidade != "basica"
    }
    pub fn resumo(&self) -> String {
        let gtao = match &self.gtao {
            Some(g) => format!(
                "GTAO {} ({} amostras, raio {}, intensidade {})",
                if self.reduzir_ao_bruto { "meia resolucao, reconstrucao cheia" } else if g.meia_resolucao { "meia resolucao" } else { "resolucao cheia" },
                g.amostras,
                GTAO_RAIO,
                GTAO_INTENSIDADE
            ),
            None => "sem GTAO".to_string(),
        };
        let bloom = match &self.bloom {
            Some(b) => format!(
                "bloom forca {} limiar {} (resolucao /{})",
                b.forca, b.limiar, b.divisor
            ),
            None => "sem bloom".to_string(),
        };
        format!(
            "pos do palco: qualidade {} (perfil {}), MSAA {}x, {gtao}, {bloom}, {}, {}{}",
            self.qualidade,
            self.perfil.as_deref().unwrap_or("nenhum"),
            self.amostras_msaa,
            if self.bokeh { "bokeh ligado" } else { "sem bokeh" },
            if self.grao > 0.0 {
                format!("grao {}", self.grao)
            } else {
                "sem grao".to_string()
            },
            if self.ssr { ", reflexos SSR (V7.2)" } else { "" },
        )
    }
}

/// Le a config do pos do manifesto (storyboard.perfil/qualidade/
/// profundidade/grao, exportados por tools/exportar-cena.mjs; pacote
/// antigo sem os campos novos cai no padrao do player: perfil manda,
/// sem perfil qualidade 'alta', profundidade so no ultra, grao 0).
pub fn config_do_manifesto(manifesto: &Valor) -> ConfigPos {
    let sb = manifesto.get("storyboard");
    let perfil = sb
        .and_then(|s| s.get("perfil"))
        .and_then(|v| v.as_texto())
        .map(|s| s.to_string());
    let qualidade_perfil = match perfil.as_deref() {
        Some("economico") => Some("basica"),
        Some("equilibrado") => Some("media"),
        Some("alto") => Some("alta"),
        Some("ultra") => Some("maxima"),
        _ => None,
    };
    let qualidade_sb = sb
        .and_then(|s| s.get("qualidade"))
        .and_then(|v| v.as_texto())
        .and_then(|q| match q {
            "basica" => Some("basica"),
            "media" => Some("media"),
            "alta" => Some("alta"),
            "maxima" => Some("maxima"),
            _ => None,
        });
    // palco.js: perfil.qualidade vence; sem perfil, a do storyboard/'alta'
    let qualidade = qualidade_perfil.or(qualidade_sb).unwrap_or("alta");
    let antialias = sb
        .and_then(|s| s.get("antialias"))
        .and_then(|v| v.as_bool())
        .unwrap_or(perfil.as_deref() != Some("economico"));
    // palco.js: samples 2 na media, 4 na alta/maxima; basica = antialias
    // do canvas (4x; economico antialias:false = 1x). O 2 da media vira
    // 4 aqui: [1, 4] e o que o WebGPU garante p/ Rgba16Float sem a
    // feature de formatos do adaptador (ver cabecalho).
    let amostras_msaa = if qualidade == "basica" && !antialias { 1 } else { 4 };
    let versao = sb
        .and_then(|s| s.get("versao"))
        .and_then(|v| v.as_numero())
        .unwrap_or(0.0);
    let (gtao, bloom) = if qualidade == "alta" || qualidade == "maxima" {
        let meia = qualidade == "alta";
        let com_perfil = perfil.is_some();
        (
            Some(GtaoCfg {
                meia_resolucao: meia,
                amostras: if meia { 10 } else if versao >= 7.0 { 9 } else { 16 },
            }),
            Some(BloomCfg {
                forca: if com_perfil { 0.14 } else { 0.1 },
                limiar: if com_perfil { 1.3 } else { 0.92 },
                divisor: if !meia {
                    1
                } else if com_perfil {
                    4
                } else {
                    2
                },
            }),
        )
    } else {
        (None, None)
    };
    let profundidade = sb
        .and_then(|s| s.get("profundidade"))
        .and_then(|v| v.as_bool())
        .unwrap_or(perfil.as_deref() == Some("ultra"));
    let grao = sb
        .and_then(|s| s.get("grao"))
        .and_then(|v| v.as_numero())
        .filter(|g| g.is_finite())
        .map(|g| g.clamp(0.0, 1.0) as f32)
        .unwrap_or(0.0);
    // V7.2: SSR so na V7 com qualidade maxima (G-buffer em resolucao
    // cheia); V1-V6 e os outros perfis seguem sem o passe
    let ssr = qualidade == "maxima"
        && versao >= 7.0
        && std::env::var("MM_RUST_SSR").map(|v| v.trim() != "0").unwrap_or(true);
    ConfigPos {
        ssr,
        qualidade,
        perfil,
        amostras_msaa,
        gtao,
        bloom,
        versao: versao as u32,
        reduzir_ao_bruto: versao >= 7.0 && qualidade == "maxima",
        bloom_em_cores: versao >= 7.0,
        // palco.js: o bokeh so existe dentro do composer (nao na basica)
        bokeh: qualidade != "basica" && profundidade,
        grao,
    }
}

/// Tamanho do G-buffer/AO: alta meia resolucao, maxima cheia (palco.js).
pub fn tamanho_gtao(largura: u32, altura: u32, meia: bool) -> (u32, u32) {
    if meia {
        ((largura / 2).max(1), (altura / 2).max(1))
    } else {
        (largura, altura)
    }
}

/// Tamanhos do bloom como o UnrealBloomPass: resolucao = tela/divisor,
/// bright = resolucao/2 e 5 mips comecando no bright, metade a cada um.
pub fn tamanhos_bloom(largura: u32, altura: u32, divisor: u32) -> Vec<(u32, u32)> {
    let arredonda = |v: u32, d: u32| ((v as f64 / d as f64).round() as u32).max(1);
    let (mut w, mut h) = (arredonda(largura, divisor), arredonda(altura, divisor));
    w = arredonda(w, 2);
    h = arredonda(h, 2);
    let mut tamanhos = Vec::new();
    for _ in 0..5 {
        tamanhos.push((w, h));
        w = arredonda(w, 2);
        h = arredonda(h, 2);
    }
    tamanhos
}

/// Coeficientes gaussianos do UnrealBloomPass (sigma = kernel/3, pares
/// de taps fundidos p/ amostragem linear): (peso central, [(desloca, peso)]).
pub fn coeficientes_gaussianos(kernel: usize) -> (f32, Vec<(f32, f32)>) {
    let sigma = kernel as f64 / 3.0;
    let coef: Vec<f64> = (0..kernel)
        .map(|i| 0.39894 * (-0.5 * (i as f64).powi(2) / (sigma * sigma)).exp() / sigma)
        .collect();
    let mut pares = Vec::new();
    let mut i = 1;
    while i < kernel {
        let wa = coef[i];
        let wb = if i + 1 < kernel { coef[i + 1] } else { 0.0 };
        let w = wa + wb;
        pares.push((((i as f64 * wa + (i + 1) as f64 * wb) / w) as f32, w as f32));
        i += 2;
    }
    (coef[0] as f32, pares)
}

/// Amostras do denoise de Poisson do three: 16 pontos, 2 aneis,
/// raio = (i/15)^1 (o define que o GTAOPass monta por padrao).
pub fn amostras_poisson() -> [(f32, f32, f32); 16] {
    let mut amostras = [(0.0f32, 0.0f32, 0.0f32); 16];
    for (i, amostra) in amostras.iter_mut().enumerate() {
        let angulo = 2.0 * std::f32::consts::PI * 2.0 * i as f32 / 16.0;
        *amostra = (angulo.cos(), angulo.sin(), i as f32 / 15.0);
    }
    amostras
}

/// Ruido do GTAO identico ao generateMagicSquareNoise do three (5x5).
pub fn ruido_quadrado_magico() -> Vec<u8> {
    let tamanho = 5i32;
    let total = (tamanho * tamanho) as usize;
    let mut quadrado = vec![0usize; total];
    let mut i = tamanho / 2;
    let mut j = tamanho - 1;
    let mut num = 1usize;
    while num <= total {
        if i == -1 && j == tamanho {
            j = tamanho - 2;
            i = 0;
        } else {
            if j == tamanho {
                j = 0;
            }
            if i < 0 {
                i = tamanho - 1;
            }
        }
        if quadrado[(i * tamanho + j) as usize] != 0 {
            j -= 2;
            i += 1;
            continue;
        }
        quadrado[(i * tamanho + j) as usize] = num;
        num += 1;
        j += 1;
        i -= 1;
    }
    let mut dados = vec![0u8; total * 4];
    for (inx, &valor) in quadrado.iter().enumerate() {
        let angulo = 2.0 * std::f64::consts::PI * valor as f64 / total as f64;
        dados[inx * 4] = ((angulo.cos() * 0.5 + 0.5) * 255.0) as u8;
        dados[inx * 4 + 1] = ((angulo.sin() * 0.5 + 0.5) * 255.0) as u8;
        dados[inx * 4 + 2] = 127;
        dados[inx * 4 + 3] = 255;
    }
    dados
}

/// Ruido do denoise (64x64 RGBA): valor suave deterministico com a mesma
/// semente que o palco poe no Math.random (20261205). O three usa
/// SimplexNoise; os valores diferem, a rotacao das amostras e equivalente.
pub fn ruido_denoise() -> Vec<u8> {
    // LCG do engine/util.js semente(): s = s*16807 % 2147483647
    let mut s: u64 = 20261205;
    let mut aleatorio = move || {
        s = (s * 16807) % 2147483647;
        s as f64 / 2147483647.0
    };
    // grade 8x8 de valores por canal, interpolada com suavidade (wrap)
    let grade: Vec<[f64; 4]> = (0..64)
        .map(|_| [aleatorio(), aleatorio(), aleatorio(), aleatorio()])
        .collect();
    let suave = |t: f64| t * t * (3.0 - 2.0 * t);
    let mut dados = vec![0u8; 64 * 64 * 4];
    for y in 0..64usize {
        for x in 0..64usize {
            let (gx, gy) = (x as f64 / 8.0, y as f64 / 8.0);
            let (x0, y0) = (gx.floor() as usize % 8, gy.floor() as usize % 8);
            let (x1, y1) = ((x0 + 1) % 8, (y0 + 1) % 8);
            let (fx, fy) = (suave(gx.fract()), suave(gy.fract()));
            for canal in 0..4 {
                let topo = grade[y0 * 8 + x0][canal] * (1.0 - fx)
                    + grade[y0 * 8 + x1][canal] * fx;
                let base = grade[y1 * 8 + x0][canal] * (1.0 - fx)
                    + grade[y1 * 8 + x1][canal] * fx;
                let v = topo * (1.0 - fy) + base * fy;
                dados[(y * 64 + x) * 4 + canal] = (v.clamp(0.0, 1.0) * 255.0) as u8;
            }
        }
    }
    dados
}

#[cfg(test)]
/// Profundidade wgpu [0,1] -> viewZ (negativo), inversa da projecao do
/// desenho.rs (z em [0,1], diferente do GL do three). Espelho do shader.
pub fn profundidade_para_view_z(profundidade: f64, near: f64, far: f64) -> f64 {
    -near * far / (profundidade * (near - far) + far)
}

#[cfg(test)]
/// Hash do grao (espelho do shader): pixel + semente do quadro -> [0,1).
pub fn grao_hash(x: u32, y: u32, semente: u32) -> f32 {
    let mut h = x
        .wrapping_mul(374761393)
        .wrapping_add(y.wrapping_mul(668265263))
        .wrapping_add(semente.wrapping_mul(974634211));
    h = (h ^ (h >> 13)).wrapping_mul(1274126177);
    h ^= h >> 16;
    h as f32 / 4294967295.0
}

// ---------- shaders ----------

// Triangulo de tela cheia; uv com origem no canto superior esquerdo
// (convencao wgpu), ao contrario do uv do WebGL/three.
const VS_FS: &str = r#"
struct SaidaFs {
    @builtin(position) clip: vec4<f32>,
    @location(0) uv: vec2<f32>,
};
@vertex
fn vs_fs(@builtin(vertex_index) indice: u32) -> SaidaFs {
    let x = f32(i32(indice & 1u) * 4 - 1);
    let y = f32(i32(indice >> 1u) * 4 - 1);
    var s: SaidaFs;
    s.clip = vec4<f32>(x, y, 0.0, 1.0);
    s.uv = vec2<f32>((x + 1.0) * 0.5, (1.0 - y) * 0.5);
    return s;
}
"#;

// G-buffer do GTAO (normal de vista empacotada) e profundidade do bokeh:
// mesma entrada de vertice/uniformes por desenho do desenho.rs, material
// override como no three (sem corte, sem alfa, frente apenas no pipeline).
const SHADER_CENA_POS: &str = r#"
struct CenaPos {
    view_proj: mat4x4<f32>, // relativa: multiplica (mundo - camera)
    direita: vec4<f32>, // w dos tres vetores: posicao da camera (x, y, z)
    cima: vec4<f32>,
    frente: vec4<f32>,
};
@group(0) @binding(0) var<uniform> c: CenaPos;
struct PorDesenho {
    modelo: mat4x4<f32>,
    cor: vec4<f32>,
    emissivo: vec4<f32>,
    flags: vec4<f32>,
    flags2: vec4<f32>,
    flags3: vec4<f32>,
    plano_corte: vec4<f32>,
    uv_transform: vec4<f32>,
    material_extra: vec4<f32>,
    vento_a: vec4<f32>,
    vento_b: vec4<f32>, // w: V7.2 reflexo pedido (userData.reflexo; < 0 = automatico)
    ponto: vec4<f32>,
};
@group(1) @binding(0) var<uniform> d: PorDesenho;
@group(2) @binding(0) var<storage, read> ossos: array<mat4x4<f32>>;
struct Entrada {
    @location(0) pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) cor_vertice: vec3<f32>,
    @location(3) inst0: vec4<f32>,
    @location(4) inst1: vec4<f32>,
    @location(5) inst2: vec4<f32>,
    @location(6) inst3: vec4<f32>,
    @location(7) cor_instancia: vec3<f32>,
    @location(8) skin_indice: vec4<f32>,
    @location(9) skin_peso: vec4<f32>,
    @location(10) uv: vec2<f32>,
};
struct SaidaCena {
    @builtin(position) clip: vec4<f32>,
    @location(0) normal_mundo: vec3<f32>,
};
// Normal p/ mundo como a normalMatrix do three (inversa-transposta);
// igual ao normal_para_mundo do desenho.rs. Sem isso o G-buffer do
// GTAO inclina a normal sob escala nao uniforme e o AO sai torto.
fn normal_para_mundo(matriz: mat4x4<f32>, normal: vec3<f32>) -> vec3<f32> {
    let a = matriz[0].xyz;
    let b = matriz[1].xyz;
    let c = matriz[2].xyz;
    let bc = cross(b, c);
    let det = dot(a, bc);
    if (det == 0.0) { return (matriz * vec4<f32>(normal, 0.0)).xyz; }
    return (bc * normal.x + cross(c, a) * normal.y + cross(a, b) * normal.z) / det;
}
@vertex
fn vs_cena(e: Entrada) -> SaidaCena {
    let instancia = mat4x4<f32>(e.inst0, e.inst1, e.inst2, e.inst3);
    var pos_local = e.pos;
    var normal_local = e.normal;
    if (d.flags.w > 0.5) {
        let m = ossos[u32(e.skin_indice.x)] * e.skin_peso.x
            + ossos[u32(e.skin_indice.y)] * e.skin_peso.y
            + ossos[u32(e.skin_indice.z)] * e.skin_peso.z
            + ossos[u32(e.skin_indice.w)] * e.skin_peso.w;
        pos_local = (m * vec4<f32>(e.pos, 1.0)).xyz;
        normal_local = (m * vec4<f32>(e.normal, 0.0)).xyz;
    }
    let mundo = d.modelo * instancia * vec4<f32>(pos_local, 1.0);
    var s: SaidaCena;
    s.clip = c.view_proj * vec4<f32>(mundo.xyz - vec3<f32>(c.direita.w, c.cima.w, c.frente.w), 1.0);
    s.normal_mundo = normal_para_mundo(d.modelo * instancia, normal_local);
    return s;
}
// V7.2 forca do reflexo SSR (0..1): pedida (userData.reflexo) ou pela
// rugosidade/metal do material; piso (normal p/ cima) ganha um brilho
// rasante mesmo semi-fosco (madeira encerada, porcelanato).
fn forca_reflexo(n: vec3<f32>) -> f32 {
    if (d.vento_b.w >= 0.0) { return clamp(d.vento_b.w, 0.0, 1.0); }
    if (d.ponto.x > 0.5 || d.emissivo.w < 0.5) { return 0.0; }
    let r = d.material_extra.x;
    let m = d.material_extra.y;
    var f = 0.85 * (1.0 - smoothstep(0.1, 0.5, r));
    f = max(f, m * (1.0 - smoothstep(0.25, 0.65, r)));
    if (n.y > 0.85 && m < 0.5) { f = max(f, 0.45 * (1.0 - smoothstep(0.55, 0.95, r))); }
    return f;
}
@fragment
fn fs_normal(s: SaidaCena) -> @location(0) vec4<f32> {
    // MeshNormalMaterial do three: normal de vista empacotada em [0,1]
    let n = normalize(s.normal_mundo);
    let vista = vec3<f32>(dot(n, c.direita.xyz), dot(n, c.cima.xyz), -dot(n, c.frente.xyz));
    // alfa (so o SSR le): inteiro = degrau de rugosidade 0..7 + 8 se
    // metalico (o reflexo do metal toma a cor dele); fracao = forca 0..0,99
    let degrau = floor(clamp(d.material_extra.x, 0.0, 1.0) * 7.0 + 0.5)
        + select(0.0, 8.0, d.material_extra.y >= 0.5);
    return vec4<f32>(normalize(vista) * 0.5 + 0.5, degrau + min(forca_reflexo(n), 0.99));
}
@fragment
fn fs_profundidade(s: SaidaCena) {
}
"#;

// GTAO: mesma conta do GTAOShader do three (horizontes por fatias),
// adaptada p/ profundidade wgpu [0,1] e uv com y p/ baixo. SAMPLES
// entra como constante gerada (10 na alta, 16 na maxima).
fn shader_gtao(amostras: u32) -> String {
    // fatores de distancia pow((j+1)/PASSOS, expoente): amostras e
    // expoente sao constantes do palco — gerados aqui, sem pow por pixel
    let passos = (amostras + 2) / 3;
    let fatores: Vec<String> = (0..6)
        .map(|j| {
            let v = if j < passos {
                ((j + 1) as f64 / passos as f64).powf(GTAO_EXPOENTE_DISTANCIA as f64)
            } else {
                0.0
            };
            format!("{v:.7}")
        })
        .collect();
    let fatores = fatores.join(", ");
    format!(
        r#"{VS_FS}
struct UniformeGtao {{
    proj: vec4<f32>,       // x: tan(fov/2), y: aspecto, z: near, w: far
    resolucao: vec4<f32>,  // xy: tamanho do AO, zw: 1/tamanho
    params: vec4<f32>,     // x: raio, y: expoente, z: espessura, w: queda
    params2: vec4<f32>,    // x: escala
}};
@group(0) @binding(0) var<uniform> u: UniformeGtao;
@group(0) @binding(1) var t_normal: texture_2d<f32>;
@group(0) @binding(2) var t_profundidade: texture_depth_2d;
@group(0) @binding(3) var t_ruido: texture_2d<f32>;
const AMOSTRAS: i32 = {amostras};
const DIRECOES: i32 = 3;
const PASSOS: i32 = (AMOSTRAS + DIRECOES - 1) / DIRECOES;
const FATORES: array<f32, 6> = array<f32, 6>({fatores});

fn view_z(profundidade: f32) -> f32 {{
    return -u.proj.z * u.proj.w / (profundidade * (u.proj.z - u.proj.w) + u.proj.w);
}}
fn posicao_vista(uv: vec2<f32>, profundidade: f32) -> vec3<f32> {{
    let z = view_z(profundidade);
    let ndc = vec2<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
    return vec3<f32>(ndc.x * u.proj.x * u.proj.y * -z, ndc.y * u.proj.x * -z, z);
}}
fn profundidade_em(uv: vec2<f32>) -> f32 {{
    let tamanho = vec2<i32>(u.resolucao.xy);
    let pixel = clamp(vec2<i32>(uv * u.resolucao.xy), vec2<i32>(0), tamanho - 1);
    return textureLoad(t_profundidade, pixel, 0);
}}
fn uv_da_vista(p: vec3<f32>) -> vec2<f32> {{
    let ndc = vec2<f32>(p.x / (u.proj.x * u.proj.y * -p.z), p.y / (u.proj.x * -p.z));
    return vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
}}

@fragment
fn fs_gtao(s: SaidaFs) -> @location(0) vec4<f32> {{
    let pixel = vec2<i32>(s.uv * u.resolucao.xy);
    let profundidade = textureLoad(t_profundidade, pixel, 0);
    if (profundidade >= 1.0) {{ discard; }}
    let pos_vista = posicao_vista(s.uv, profundidade);
    let normal_vista = normalize(textureLoad(t_normal, pixel, 0).rgb * 2.0 - 1.0);
    let ruido = textureLoad(t_ruido, pixel % 5, 0);
    let aleatorio = ruido.xyz * 2.0 - 1.0;
    let tangente = normalize(vec3<f32>(aleatorio.xy, 0.0));
    let bitangente = vec3<f32>(-tangente.y, tangente.x, 0.0);
    let matriz_kernel = mat3x3<f32>(tangente, bitangente, vec3<f32>(0.0, 0.0, 1.0));
    var ao = 0.0;
    let dir_vista = normalize(-pos_vista);
    let fatores = FATORES;
    // direcoes das 3 fatias: angulos 0, 60, 120 graus constantes
    // (cos/sin por pixel era trabalho repetido identico)
    const COS_DIR: array<f32, 3> = array<f32, 3>(1.0, 0.5, -0.5);
    const SIN_DIR: array<f32, 3> = array<f32, 3>(0.0, 0.8660254, 0.8660254);
    for (var i = 0; i < DIRECOES; i++) {{
        var direcao = vec4<f32>(COS_DIR[i], SIN_DIR[i], 0.0, 0.5 + 0.5 * ruido.w);
        direcao = vec4<f32>(normalize(matriz_kernel * direcao.xyz), direcao.w);
        let fatia_bitangente = normalize(cross(direcao.xyz, dir_vista));
        let fatia_tangente = cross(fatia_bitangente, dir_vista);
        let normal_fatia = normalize(normal_vista - fatia_bitangente * dot(normal_vista, fatia_bitangente));
        let tangente_normal = cross(normal_fatia, fatia_bitangente);
        var cos_horizontes = vec2<f32>(dot(dir_vista, tangente_normal), dot(dir_vista, -tangente_normal));
        for (var j = 0; j < PASSOS; j++) {{
            let desloca = direcao.xyz * u.params.x * direcao.w * fatores[j];
            for (var lado = 0; lado < 2; lado++) {{
                let sinal = select(1.0, -1.0, lado == 1);
                let amostra_vista = pos_vista + desloca * sinal;
                if (amostra_vista.z >= -u.proj.z * 0.5) {{ continue; }}
                let uv_amostra = uv_da_vista(amostra_vista);
                let prof_cena = profundidade_em(uv_amostra);
                let pos_cena = posicao_vista(uv_amostra, prof_cena);
                let delta = pos_cena - pos_vista;
                if (abs(delta.z) < u.params.z && length(delta) > 0.0) {{
                    let cos_h = dot(dir_vista, normalize(delta));
                    let peso = mix(1.0, 2.0 / f32(j + 2), u.params.w);
                    if (lado == 0) {{
                        cos_horizontes.x += max(0.0, (cos_h - cos_horizontes.x) * peso);
                    }} else {{
                        cos_horizontes.y += max(0.0, (cos_h - cos_horizontes.y) * peso);
                    }}
                }}
            }}
        }}
        let cos_limpo = clamp(cos_horizontes, vec2<f32>(-1.0), vec2<f32>(1.0));
        let sin_horizontes = sqrt(1.0 - cos_limpo * cos_limpo);
        let nx = dot(normal_fatia, fatia_tangente);
        let ny = dot(normal_fatia, dir_vista);
        let nxb = 0.5 * (acos(cos_limpo.y) - acos(cos_limpo.x)
            + sin_horizontes.x * cos_limpo.x - sin_horizontes.y * cos_limpo.y);
        let nyb = 0.5 * (2.0 - cos_limpo.x * cos_limpo.x - cos_limpo.y * cos_limpo.y);
        ao += nx * nxb + ny * nyb;
    }}
    ao = pow(clamp(ao / f32(DIRECOES), 0.0, 1.0), u.params2.x);
    // near de 15 mm (V7.4): o erro da profundidade cresce com z2/near e passa
    // de 1 cm aos 50 m; dali em diante o AO e ruido (mar e mata pretos ao
    // longe). Some entre 30 e 70 m; V1-V6 (near maior) nao mudam.
    if (u.proj.z < 0.1) {{ ao = mix(ao, 1.0, smoothstep(30.0, 70.0, -pos_vista.z)); }}
    return vec4<f32>(vec3<f32>(ao), 1.0);
}}
"#
    )
}

// Denoise de Poisson do three (PoissonDenoiseShader), amostras geradas.
fn shader_denoise() -> String {
    let amostras: Vec<String> = amostras_poisson()
        .iter()
        .map(|(x, y, z)| format!("vec3<f32>({x:.7}, {y:.7}, {z:.7})"))
        .collect();
    format!(
        r#"{VS_FS}
struct UniformeDenoise {{
    proj: vec4<f32>,       // x: tan(fov/2), y: aspecto, z: near, w: far
    resolucao: vec4<f32>,  // xy: tamanho do AO
    phis: vec4<f32>,       // x: lumaPhi, y: depthPhi, z: normalPhi, w: raio
}};
@group(0) @binding(0) var<uniform> u: UniformeDenoise;
@group(0) @binding(1) var t_ao: texture_2d<f32>;
@group(0) @binding(2) var t_normal: texture_2d<f32>;
@group(0) @binding(3) var t_profundidade: texture_depth_2d;
@group(0) @binding(4) var t_ruido: texture_2d<f32>;
@group(0) @binding(5) var amostragem: sampler;
const DISCO: array<vec3<f32>, 16> = array<vec3<f32>, 16>({});

fn view_z(profundidade: f32) -> f32 {{
    return -u.proj.z * u.proj.w / (profundidade * (u.proj.z - u.proj.w) + u.proj.w);
}}
fn posicao_vista(uv: vec2<f32>, profundidade: f32) -> vec3<f32> {{
    let z = view_z(profundidade);
    let ndc = vec2<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
    return vec3<f32>(ndc.x * u.proj.x * u.proj.y * -z, ndc.y * u.proj.x * -z, z);
}}
fn pixel_de(uv: vec2<f32>) -> vec2<i32> {{
    let tamanho = vec2<i32>(u.resolucao.xy);
    return clamp(vec2<i32>(uv * u.resolucao.xy), vec2<i32>(0), tamanho - 1);
}}

@fragment
fn fs_denoise(s: SaidaFs) -> @location(0) vec4<f32> {{
    let pixel = pixel_de(s.uv);
    let profundidade = textureLoad(t_profundidade, pixel, 0);
    if (profundidade >= 1.0) {{ discard; }}
    let normal_vista = normalize(textureLoad(t_normal, pixel, 0).rgb * 2.0 - 1.0);
    // AO em R16Float (cinza): .rrr devolve o mesmo vec3 de antes
    let centro = textureSampleLevel(t_ao, amostragem, s.uv, 0.0).rrr;
    let luma_centro = dot(centro, vec3<f32>(0.2125, 0.7154, 0.0721));
    let pos_vista = posicao_vista(s.uv, profundidade);
    let ruido = textureLoad(t_ruido, pixel % 64, 0).x;
    let vetor_ruido = vec2<f32>(sin(ruido * 6.2831853), cos(ruido * 6.2831853));
    // mesma matriz de rotacao do three (colunas (x,-y) e (x,y))
    let rotacao = mat2x2<f32>(vetor_ruido.x, -vetor_ruido.y, vetor_ruido.x, vetor_ruido.y);
    var peso_total = 1.0;
    var denoised = centro;
    for (var i = 0; i < 16; i++) {{
        let amostra = DISCO[i];
        let desloca = rotacao * (amostra.xy * (1.0 + amostra.z * (u.phis.w - 1.0)) / u.resolucao.xy);
        let uv_amostra = s.uv + desloca;
        let pixel_amostra = pixel_de(uv_amostra);
        let cor_amostra = textureSampleLevel(t_ao, amostragem, uv_amostra, 0.0).rrr;
        let prof_amostra = textureLoad(t_profundidade, pixel_amostra, 0);
        let normal_amostra = normalize(textureLoad(t_normal, pixel_amostra, 0).rgb * 2.0 - 1.0);
        let pos_amostra = posicao_vista(uv_amostra, prof_amostra);
        // normalPhi do palco e 3: cubo direto em vez de pow (16x/pixel);
        // outro valor no uniforme volta p/ o pow generico
        let cos_normal = max(dot(normal_vista, normal_amostra), 0.0);
        var sem_normal = cos_normal * cos_normal * cos_normal;
        if (u.phis.z != 3.0) {{ sem_normal = pow(cos_normal, u.phis.z); }}
        let dif_luma = abs(dot(cor_amostra, vec3<f32>(0.2125, 0.7154, 0.0721))
            - luma_centro);
        let sem_luma = max(1.0 - dif_luma / u.phis.x, 0.0);
        let dif_prof = abs(dot(pos_vista - pos_amostra, normal_vista));
        let sem_prof = max(1.0 - dif_prof / u.phis.y, 0.0);
        let peso = sem_luma * sem_prof * sem_normal;
        denoised += peso * cor_amostra;
        peso_total += peso;
    }}
    if (peso_total > 0.0) {{ denoised /= peso_total; }}
    return vec4<f32>(denoised, 1.0);
}}
"#,
        amostras.join(", ")
    )
}

// Mistura do GTAO sobre o HDR (blend multiplicativo no pipeline, como o
// blendMaterial do three: src DstColor, dst Zero).
const SHADER_MISTURA_AO: &str = r#"
struct UniformeMistura { params: vec4<f32> }; // x: intensidade
@group(0) @binding(0) var<uniform> u: UniformeMistura;
@group(0) @binding(1) var t_ao: texture_2d<f32>;
@group(0) @binding(2) var amostragem: sampler;
@fragment
fn fs_mistura_ao(s: SaidaFs) -> @location(0) vec4<f32> {
    let ao = textureSampleLevel(t_ao, amostragem, s.uv, 0.0);
    return vec4<f32>(mix(vec3<f32>(1.0), ao.rrr, u.params.x), ao.a);
}
// soma do bloom no HDR: copia as 3 cores (o AO acima so tem o vermelho)
@fragment
fn fs_copia(s: SaidaFs) -> @location(0) vec4<f32> {
    return textureSampleLevel(t_ao, amostragem, s.uv, 0.0);
}
"#;

// Bloom: high-pass de luminancia, blur gaussiano separavel e composicao
// dos 5 mips (UnrealBloomPass do three).
const SHADER_BLOOM_CLARO: &str = r#"
struct UniformeClaro { params: vec4<f32> }; // x: limiar, y: largura suave
@group(0) @binding(0) var<uniform> u: UniformeClaro;
@group(0) @binding(1) var t_cor: texture_2d<f32>;
@group(0) @binding(2) var amostragem: sampler;
@fragment
fn fs_claro(s: SaidaFs) -> @location(0) vec4<f32> {
    let texel = textureSampleLevel(t_cor, amostragem, s.uv, 0.0);
    let v = dot(texel.rgb, vec3<f32>(0.2126, 0.7152, 0.0722));
    let alfa = smoothstep(u.params.x, u.params.x + u.params.y, v);
    return mix(vec4<f32>(0.0), texel, alfa);
}
"#;

const SHADER_BLOOM_BLUR: &str = r#"
struct UniformeBlur {
    inv_direcao: vec4<f32>, // xy: 1/tamanho do mip, zw: direcao
    centro: vec4<f32>,      // x: peso central, y: pares
    deslocas: array<vec4<f32>, 3>,
    pesos: array<vec4<f32>, 3>,
};
@group(0) @binding(0) var<uniform> u: UniformeBlur;
@group(0) @binding(1) var t_cor: texture_2d<f32>;
@group(0) @binding(2) var amostragem: sampler;
@fragment
fn fs_blur(s: SaidaFs) -> @location(0) vec4<f32> {
    var soma = textureSampleLevel(t_cor, amostragem, s.uv, 0.0).rgb * u.centro.x;
    let pares = i32(u.centro.y);
    for (var i = 0; i < pares; i++) {
        let desloca = u.deslocas[i / 4][i % 4];
        let peso = u.pesos[i / 4][i % 4];
        let uv_desloca = u.inv_direcao.zw * u.inv_direcao.xy * desloca;
        soma += (textureSampleLevel(t_cor, amostragem, s.uv + uv_desloca, 0.0).rgb
            + textureSampleLevel(t_cor, amostragem, s.uv - uv_desloca, 0.0).rgb) * peso;
    }
    return vec4<f32>(soma, 1.0);
}
"#;

const SHADER_BLOOM_COMPOSICAO: &str = r#"
struct UniformeComposicao { params: vec4<f32> }; // x: forca, y: raio
@group(0) @binding(0) var<uniform> u: UniformeComposicao;
@group(0) @binding(1) var t_mip1: texture_2d<f32>;
@group(0) @binding(2) var t_mip2: texture_2d<f32>;
@group(0) @binding(3) var t_mip3: texture_2d<f32>;
@group(0) @binding(4) var t_mip4: texture_2d<f32>;
@group(0) @binding(5) var t_mip5: texture_2d<f32>;
@group(0) @binding(6) var amostragem: sampler;
fn fator(f: f32) -> f32 { return mix(f, 1.2 - f, u.params.y); }
@fragment
fn fs_composicao(s: SaidaFs) -> @location(0) vec4<f32> {
    let bloom = 3.0 * u.params.x * (
        fator(1.0) * textureSampleLevel(t_mip1, amostragem, s.uv, 0.0).rgb
        + fator(0.8) * textureSampleLevel(t_mip2, amostragem, s.uv, 0.0).rgb
        + fator(0.6) * textureSampleLevel(t_mip3, amostragem, s.uv, 0.0).rgb
        + fator(0.4) * textureSampleLevel(t_mip4, amostragem, s.uv, 0.0).rgb
        + fator(0.2) * textureSampleLevel(t_mip5, amostragem, s.uv, 0.0).rgb
    );
    return vec4<f32>(bloom, max(bloom.r, max(bloom.g, bloom.b)));
}
"#;

// Bokeh: 41 taps do BokehShader do three (aneis 1/0,9/0,7/0,4).
fn shader_bokeh() -> String {
    let anel = |escala: f32, pontos: &[(f32, f32)]| -> Vec<String> {
        pontos
            .iter()
            .map(|(x, y)| format!("vec3<f32>({x:.2}, {y:.2}, {escala:.1})"))
            .collect()
    };
    let mut taps = vec!["vec3<f32>(0.0, 0.0, 0.0)".to_string()];
    taps.extend(anel(
        1.0,
        &[
            (0.0, 0.4), (0.15, 0.37), (0.29, 0.29), (-0.37, 0.15),
            (0.4, 0.0), (0.37, -0.15), (0.29, -0.29), (-0.15, -0.37),
            (0.0, -0.4), (-0.15, 0.37), (-0.29, 0.29), (0.37, 0.15),
            (-0.4, 0.0), (-0.37, -0.15), (-0.29, -0.29), (0.15, -0.37),
        ],
    ));
    taps.extend(anel(
        0.9,
        &[
            (0.15, 0.37), (-0.37, 0.15), (0.37, -0.15), (-0.15, -0.37),
            (-0.15, 0.37), (0.37, 0.15), (-0.37, -0.15), (0.15, -0.37),
        ],
    ));
    let cruz = [
        (0.29, 0.29), (0.4, 0.0), (0.29, -0.29), (0.0, -0.4),
        (-0.29, -0.29), (-0.4, 0.0), (-0.29, 0.29), (0.0, 0.4),
    ];
    taps.extend(anel(0.7, &cruz));
    taps.extend(anel(0.4, &cruz));
    format!(
        r#"{VS_FS}
struct UniformeBokeh {{
    params: vec4<f32>, // x: foco, y: abertura, z: desfoque max, w: aspecto
    proj: vec4<f32>,   // x: near, y: far
}};
@group(0) @binding(0) var<uniform> u: UniformeBokeh;
@group(0) @binding(1) var t_cor: texture_2d<f32>;
@group(0) @binding(2) var t_profundidade: texture_depth_2d;
@group(0) @binding(3) var amostragem: sampler;
const TAPS: array<vec3<f32>, 41> = array<vec3<f32>, 41>({});

@fragment
fn fs_bokeh(s: SaidaFs) -> @location(0) vec4<f32> {{
    let tamanho = vec2<f32>(textureDimensions(t_profundidade));
    let pixel = clamp(vec2<i32>(s.uv * tamanho), vec2<i32>(0), vec2<i32>(tamanho) - 1);
    let profundidade = textureLoad(t_profundidade, pixel, 0);
    let view_z = -u.proj.x * u.proj.y / (profundidade * (u.proj.x - u.proj.y) + u.proj.y);
    let fator = u.params.x + view_z;
    let desfoque = clamp(fator * u.params.y, -u.params.z, u.params.z);
    let corrige_aspecto = vec2<f32>(1.0, u.params.w);
    var cor = vec4<f32>(0.0);
    for (var i = 0; i < 41; i++) {{
        let tap = TAPS[i];
        cor += textureSampleLevel(t_cor, amostragem,
            s.uv + tap.xy * corrige_aspecto * desfoque * tap.z, 0.0);
    }}
    cor /= 41.0;
    return vec4<f32>(cor.rgb, 1.0);
}}
"#,
        taps.join(", ")
    )
}

// V7.2 SSR (ver cabecalho): reflexo em meia resolucao + mistura cheia.
const SHADER_SSR: &str = r#"
struct UniformeSsr {
    proj: vec4<f32>,      // x: tan(fov/2), y: aspecto, z: near, w: far
    resolucao: vec4<f32>, // xy: tamanho do G-buffer (cheio), zw: 1/tamanho
    direita: vec4<f32>,   // base da camera no mundo (reflexo do ceu)
    cima: vec4<f32>,
    frente: vec4<f32>,
    topo: vec4<f32>,      // ceu do domo (linear), w: 1 tem ceu
    horizonte: vec4<f32>,
};
@group(0) @binding(0) var<uniform> u: UniformeSsr;
@group(0) @binding(1) var t_cor: texture_2d<f32>;
@group(0) @binding(2) var t_normal: texture_2d<f32>;
@group(0) @binding(3) var t_profundidade: texture_depth_2d;
@group(0) @binding(4) var amostragem: sampler;
const PASSOS: i32 = 24;
const REFINO: i32 = 5;

fn view_z(profundidade: f32) -> f32 {
    return -u.proj.z * u.proj.w / (profundidade * (u.proj.z - u.proj.w) + u.proj.w);
}
fn posicao_vista(uv: vec2<f32>, profundidade: f32) -> vec3<f32> {
    let z = view_z(profundidade);
    let ndc = vec2<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
    return vec3<f32>(ndc.x * u.proj.x * u.proj.y * -z, ndc.y * u.proj.x * -z, z);
}
fn uv_da_vista(p: vec3<f32>) -> vec2<f32> {
    let ndc = vec2<f32>(p.x / (u.proj.x * u.proj.y * -p.z), p.y / (u.proj.x * -p.z));
    return vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
}
fn pixel_de(uv: vec2<f32>) -> vec2<i32> {
    let tamanho = vec2<i32>(u.resolucao.xy);
    return clamp(vec2<i32>(uv * u.resolucao.xy), vec2<i32>(0), tamanho - 1);
}
fn z_cena(uv: vec2<f32>) -> f32 {
    return view_z(textureLoad(t_profundidade, pixel_de(uv), 0));
}
// mesmo degrade do domo (fs_fundo do desenho.rs) + chao escurecido
fn ceu(dir: vec3<f32>) -> vec3<f32> {
    let h = dir.y;
    let alto = mix(u.horizonte.rgb, u.topo.rgb, pow(clamp(h, 0.0, 1.0), 0.5));
    let baixo = u.horizonte.rgb * mix(0.55, 0.3, smoothstep(0.0, 0.5, -h));
    return mix(baixo, alto, smoothstep(-0.04, 0.02, h));
}

@fragment
fn fs_ssr(s: SaidaFs) -> @location(0) vec4<f32> {
    let pixel = pixel_de(s.uv);
    let prof = textureLoad(t_profundidade, pixel, 0);
    if (prof >= 1.0) { return vec4<f32>(0.0); }
    let gb = textureLoad(t_normal, pixel, 0);
    let forca = fract(gb.a);
    if (forca < 0.01) { return vec4<f32>(0.0); }
    let inteiro = floor(gb.a);
    let metalico = inteiro >= 7.5;
    let rugosidade = (inteiro - select(0.0, 8.0, metalico)) / 7.0;
    let p = posicao_vista(s.uv, prof);
    let n = normalize(gb.rgb * 2.0 - 1.0);
    let v = normalize(p);
    let r = normalize(reflect(v, n));
    let cos_v = clamp(dot(-v, n), 0.0, 1.0);
    let fresnel = pow(1.0 - cos_v, 4.0);
    let peso = forca * (0.12 + 0.88 * fresnel);
    // marcha: passo cresce com a distancia (cenas grandes e cômodos)
    let dist = -p.z;
    var passo = max(0.04, dist * 0.035);
    var raio = p + n * (0.01 + dist * 0.002);
    var anterior = raio;
    var acertou = false;
    var i_acerto = 0;
    for (var i = 0; i < PASSOS; i++) {
        anterior = raio;
        raio += r * passo;
        if (raio.z > -u.proj.z) { break; }
        let uv = uv_da_vista(raio);
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { break; }
        let delta = z_cena(uv) - raio.z;
        if (delta > 0.0 && delta < max(0.25, passo * 2.5)) {
            acertou = true;
            i_acerto = i;
            break;
        }
        passo *= 1.15;
    }
    var confianca = 0.0;
    var cor_acerto = vec3<f32>(0.0);
    if (acertou) {
        // refino binario entre o ultimo passo livre e o acerto
        var a = anterior;
        var b = raio;
        for (var k = 0; k < REFINO; k++) {
            let meio = (a + b) * 0.5;
            if (z_cena(uv_da_vista(meio)) - meio.z > 0.0) { b = meio; } else { a = meio; }
        }
        let uv = uv_da_vista(b);
        // face de costas (o raio entrou por tras de um objeto): a cor la
        // e a do outro lado — descarta
        let n_acerto = normalize(textureLoad(t_normal, pixel_de(uv), 0).rgb * 2.0 - 1.0);
        if (dot(n_acerto, r) < 0.25) {
            let borda = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
            confianca = smoothstep(0.0, 0.06, borda)
                * (1.0 - f32(i_acerto) / f32(PASSOS))
                * smoothstep(-0.2, 0.15, -r.z + 0.35);
            // borrao pela rugosidade (4 amostras em volta do acerto)
            let raio_px = (1.0 + rugosidade * 10.0) * u.resolucao.zw;
            cor_acerto = (textureSampleLevel(t_cor, amostragem, uv + vec2<f32>(raio_px.x, raio_px.y * 0.5), 0.0).rgb
                + textureSampleLevel(t_cor, amostragem, uv - vec2<f32>(raio_px.x, raio_px.y * 0.5), 0.0).rgb
                + textureSampleLevel(t_cor, amostragem, uv + vec2<f32>(-raio_px.x * 0.5, raio_px.y), 0.0).rgb
                + textureSampleLevel(t_cor, amostragem, uv + vec2<f32>(raio_px.x * 0.5, -raio_px.y), 0.0).rgb) * 0.25;
        }
    }
    // raio que saiu da tela (ou acerto fraco): ceu do domo, se houver
    let dir_mundo = normalize(u.direita.xyz * r.x + u.cima.xyz * r.y - u.frente.xyz * r.z);
    let tem_ceu = u.topo.w;
    let cobertura = confianca + (1.0 - confianca) * tem_ceu;
    if (cobertura <= 0.001) { return vec4<f32>(0.0); }
    var cor = (cor_acerto * confianca + ceu(dir_mundo) * (1.0 - confianca) * tem_ceu) / cobertura;
    if (metalico) {
        // metal: F0 = albedo — o reflexo toma a cor da propria superficie
        let propria = textureSampleLevel(t_cor, amostragem, s.uv, 0.0).rgb;
        let tinta = propria / max(max(propria.r, max(propria.g, propria.b)), 0.001);
        cor *= mix(vec3<f32>(1.0), tinta, 0.85);
    }
    let w = clamp(peso * cobertura, 0.0, 0.95);
    return vec4<f32>(cor * w, w);
}

@group(0) @binding(5) var t_ssr: texture_2d<f32>;
@fragment
fn fs_ssr_mistura(s: SaidaFs) -> @location(0) vec4<f32> {
    // mascara em resolucao cheia: o reflexo (meia) nao vaza da borda
    let pixel = pixel_de(s.uv);
    if (textureLoad(t_profundidade, pixel, 0) >= 1.0 || fract(textureLoad(t_normal, pixel, 0).a) < 0.01) {
        discard;
    }
    return textureSampleLevel(t_ssr, amostragem, s.uv, 0.0);
}
"#;

// Saida do palco: ACES (exposicao 0,88) -> sRGB -> grade -> grao.
// Mesma conta do OutputPass+GRADE do palco.js (e do shader do desenho.rs).
const SHADER_SAIDA: &str = r#"
struct UniformeSaida {
    params: vec4<f32>, // x: exposicao, y: grade ativa, z: grao, w: largura
    tela: vec4<f32>,   // x: altura
    semente: u32,
};
@group(0) @binding(0) var<uniform> u: UniformeSaida;
@group(0) @binding(1) var t_cor: texture_2d<f32>;
@group(0) @binding(2) var amostragem: sampler;

fn para_srgb(v: vec3<f32>) -> vec3<f32> {
    let baixo = v * 12.92;
    let alto = 1.055 * pow(max(v, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055;
    return select(alto, baixo, v <= vec3<f32>(0.0031308));
}
fn aces(cor: vec3<f32>) -> vec3<f32> {
    var c = cor * (u.params.x / 0.6);
    let entrada = mat3x3<f32>(
        vec3<f32>(0.59719, 0.07600, 0.02840),
        vec3<f32>(0.35458, 0.90834, 0.13383),
        vec3<f32>(0.04823, 0.01566, 0.83777),
    );
    let saida_mat = mat3x3<f32>(
        vec3<f32>(1.60475, -0.10208, -0.00327),
        vec3<f32>(-0.53108, 1.10813, -0.07276),
        vec3<f32>(-0.07367, -0.00605, 1.07602),
    );
    c = entrada * c;
    let a = c * (c + 0.0245786) - 0.000090537;
    let b = c * (0.983729 * c + 0.4329510) + 0.238081;
    c = saida_mat * (a / b);
    return clamp(c, vec3<f32>(0.0), vec3<f32>(1.0));
}
fn grao_hash(p: vec2<u32>, semente: u32) -> f32 {
    var h = p.x * 374761393u + p.y * 668265263u + semente * 974634211u;
    h = (h ^ (h >> 13u)) * 1274126177u;
    h = h ^ (h >> 16u);
    return f32(h) / 4294967295.0;
}

@fragment
fn fs_saida(s: SaidaFs) -> @location(0) vec4<f32> {
    var cor = para_srgb(aces(textureSampleLevel(t_cor, amostragem, s.uv, 0.0).rgb));
    if (u.params.y > 0.5) {
        let l = dot(cor, vec3<f32>(0.2126, 0.7152, 0.0722));
        cor = mix(vec3<f32>(l), cor, 1.2);
        cor = (cor - 0.5) * 1.08 + 0.5;
        let dist = distance(s.uv, vec2<f32>(0.5));
        cor *= 1.0 - 0.18 * smoothstep(0.38, 0.9, dist);
    }
    if (u.params.z > 0.0) {
        let pixel = vec2<u32>(s.uv * vec2<f32>(u.params.w, u.tela.x));
        cor += (grao_hash(pixel, u.semente) - 0.5) * u.params.z;
    }
    return vec4<f32>(cor, 1.0);
}
"#;

// ---------- alvos e passes (GPU) ----------

pub struct ParamsQuadro {
    pub foco: f32, // distancia camera->alvo (definirFoco do player)
    pub near: f32,
    pub far: f32,
    pub fov_graus: f32,
    pub aspecto: f32,
    pub semente_grao: u32, // funcao pura de cena/quadro
    pub exposicao: f32,    // toneMappingExposure da cena (0,88 dia, 0,72 noite)
    // V7.2 SSR: base da camera (direita, cima, frente) e ceu do domo
    // (topo, horizonte; None sem domo) p/ o raio que sai da tela
    pub base_camera: [[f32; 3]; 3],
    pub ceu: Option<([f32; 3], [f32; 3])>,
}

// V7.2 SSR: alvo de meia resolucao, layouts/pipelines e grupos reusados
// (dois layouts: o passe nao pode amostrar o alvo que escreve — o SSR
// le o HDR e escreve o alvo; a mistura le o alvo e escreve o HDR)
struct Ssr {
    alvo: Alvo,
    layout: wgpu::BindGroupLayout,
    layout_mistura: wgpu::BindGroupLayout,
    pipeline: wgpu::RenderPipeline,
    pipeline_mistura: wgpu::RenderPipeline,
    uniforme: Option<(wgpu::Buffer, wgpu::BindGroup)>,
    grupo_mistura: Option<wgpu::BindGroup>,
}

type Alvo = (wgpu::Texture, wgpu::TextureView);

fn criar_alvo(
    device: &wgpu::Device,
    rotulo: &str,
    largura: u32,
    altura: u32,
    formato: wgpu::TextureFormat,
    amostras: u32,
    uso: wgpu::TextureUsages,
) -> Alvo {
    let textura = device.create_texture(&wgpu::TextureDescriptor {
        label: Some(rotulo),
        size: wgpu::Extent3d {
            width: largura.max(1),
            height: altura.max(1),
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: amostras,
        dimension: wgpu::TextureDimension::D2,
        format: formato,
        usage: uso,
        view_formats: &[],
    });
    let vista = textura.create_view(&wgpu::TextureViewDescriptor::default());
    (textura, vista)
}

fn entrada_uniforme(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Buffer {
            ty: wgpu::BufferBindingType::Uniform,
            has_dynamic_offset: false,
            min_binding_size: None,
        },
        count: None,
    }
}

fn entrada_textura(binding: u32, profundidade: bool) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture {
            sample_type: if profundidade {
                wgpu::TextureSampleType::Depth
            } else {
                wgpu::TextureSampleType::Float { filterable: true }
            },
            view_dimension: wgpu::TextureViewDimension::D2,
            multisampled: false,
        },
        count: None,
    }
}

fn entrada_amostragem(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
        count: None,
    }
}

fn layout(
    device: &wgpu::Device,
    rotulo: &str,
    entradas: &[wgpu::BindGroupLayoutEntry],
) -> wgpu::BindGroupLayout {
    device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(rotulo),
        entries: entradas,
    })
}

fn modulo(device: &wgpu::Device, rotulo: &str, fonte: String) -> wgpu::ShaderModule {
    device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some(rotulo),
        source: wgpu::ShaderSource::Wgsl(fonte.into()),
    })
}

fn pipeline_fs(
    device: &wgpu::Device,
    rotulo: &str,
    layout_grupo: &wgpu::BindGroupLayout,
    modulo: &wgpu::ShaderModule,
    entrada_fragmento: &str,
    formato: wgpu::TextureFormat,
    blend: Option<wgpu::BlendState>,
) -> wgpu::RenderPipeline {
    let layout_pipeline = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some(rotulo),
        bind_group_layouts: &[Some(layout_grupo)],
        immediate_size: 0,
    });
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(rotulo),
        layout: Some(&layout_pipeline),
        vertex: wgpu::VertexState {
            module: modulo,
            entry_point: Some("vs_fs"),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            buffers: &[],
        },
        primitive: wgpu::PrimitiveState {
            topology: wgpu::PrimitiveTopology::TriangleList,
            strip_index_format: None,
            front_face: wgpu::FrontFace::Ccw,
            cull_mode: None,
            unclipped_depth: false,
            polygon_mode: wgpu::PolygonMode::Fill,
            conservative: false,
        },
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        fragment: Some(wgpu::FragmentState {
            module: modulo,
            entry_point: Some(entrada_fragmento),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format: formato,
                blend,
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

fn buffer_uniforme(device: &wgpu::Device, queue: &wgpu::Queue, dados: &[u8]) -> wgpu::Buffer {
    let buffer = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("pos-uniforme"),
        size: dados.len() as u64,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    queue.write_buffer(&buffer, 0, dados);
    buffer
}

fn bytes_f32(valores: &[f32]) -> Vec<u8> {
    valores.iter().flat_map(|v| v.to_le_bytes()).collect()
}

fn grupo(
    device: &wgpu::Device,
    layout_grupo: &wgpu::BindGroupLayout,
    entradas: Vec<wgpu::BindGroupEntry<'_>>,
) -> wgpu::BindGroup {
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("pos"),
        layout: layout_grupo,
        entries: &entradas,
    })
}

fn entrada_buffer<'a>(binding: u32, buffer: &'a wgpu::Buffer) -> wgpu::BindGroupEntry<'a> {
    wgpu::BindGroupEntry {
        binding,
        resource: buffer.as_entire_binding(),
    }
}

fn entrada_vista<'a>(binding: u32, vista: &'a wgpu::TextureView) -> wgpu::BindGroupEntry<'a> {
    wgpu::BindGroupEntry {
        binding,
        resource: wgpu::BindingResource::TextureView(vista),
    }
}

fn entrada_sampler<'a>(binding: u32, sampler: &'a wgpu::Sampler) -> wgpu::BindGroupEntry<'a> {
    wgpu::BindGroupEntry {
        binding,
        resource: wgpu::BindingResource::Sampler(sampler),
    }
}

fn passe_fs(
    encoder: &mut wgpu::CommandEncoder,
    rotulo: &str,
    vista: &wgpu::TextureView,
    carregar: wgpu::LoadOp<wgpu::Color>,
    pipeline: &wgpu::RenderPipeline,
    grupo: &wgpu::BindGroup,
) {
    let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some(rotulo),
        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
            view: vista,
            resolve_target: None,
            ops: wgpu::Operations {
                load: carregar,
                store: wgpu::StoreOp::Store,
            },
            depth_slice: None,
        })],
        depth_stencil_attachment: None,
        timestamp_writes: None,
        occlusion_query_set: None,
        multiview_mask: None,
    });
    pass.set_pipeline(pipeline);
    pass.set_bind_group(0, grupo, &[]);
    pass.draw(0..3, 0..1);
}

const LIMPO: wgpu::LoadOp<wgpu::Color> = wgpu::LoadOp::Clear(wgpu::Color {
    r: 0.0,
    g: 0.0,
    b: 0.0,
    a: 1.0,
});

/// Marcos de tempo da GPU por parte do quadro (timestamp queries no
/// encoder, entre passes): o desenho.rs abre o primeiro marco e fecha um
/// segmento por parte (sombra/cena/gtao/bokeh/saida/efeitos/2d/leitura);
/// o aplicar fecha gtao/bloom/bokeh/saida. Sem query set (placa sem
/// TIMESTAMP_QUERY_INSIDE_ENCODERS), fechar so registra o rotulo e o
/// resumo sai declarado sem tempos de GPU. Os segmentos sao na ordem do
/// encoder; rotulo repetido (gbuffer do GTAO + cadeia do GTAO) soma.
pub struct MarcosTempos<'a> {
    query_set: Option<&'a wgpu::QuerySet>,
    proximo: u32,
    pub rotulos: Vec<&'static str>,
}

impl<'a> MarcosTempos<'a> {
    pub fn novo(query_set: Option<&'a wgpu::QuerySet>) -> Self {
        MarcosTempos { query_set, proximo: 0, rotulos: Vec::new() }
    }
    /// Marco inicial do quadro (antes da sombra).
    pub fn iniciar(&mut self, encoder: &mut wgpu::CommandEncoder) {
        if let Some(qs) = self.query_set {
            encoder.write_timestamp(qs, self.proximo);
        }
        self.proximo += 1;
    }
    /// Fecha o segmento `rotulo` (do marco anterior ate aqui).
    pub fn fechar(&mut self, encoder: &mut wgpu::CommandEncoder, rotulo: &'static str) {
        if let Some(qs) = self.query_set {
            encoder.write_timestamp(qs, self.proximo);
        }
        self.proximo += 1;
        self.rotulos.push(rotulo);
    }
    pub fn total_marcos(&self) -> u32 {
        self.proximo
    }
}

/// Fundir a mistura do AO e o aditivo do bloom na passagem de saida:
/// sem bokeh (o bokeh le o HDR ja misturado/somado, entao com ele a
/// cadeia segue a de sempre), a saida amostra HDR + AO + bloom e faz
/// hdr*mix(1,ao,0,9)+bloom antes do ACES — some 2 passes de tela cheia
/// lendo/escrevendo o HDR (1080x1920: 2x33,2 MB de trafego/quadro). O
/// claro do bloom, que lia o HDR pos-mistura, amostra o AO junto e
/// multiplica a amostra (mistura e pontual; diferenca so na interpolacao
/// linear da amostra esparsa do claro e no arredondamento HalfFloat do
/// HDR intermediario que deixa de existir — visual/parametros iguais).
/// Alfa: a saida ignora o alfa do HDR, entao ele nao precisa da mistura.
pub fn fundir_mistura_saida(config: &ConfigPos) -> bool {
    config.composer()
        && !config.bokeh
        && (config.gtao.is_some() || config.bloom.is_some())
}

/// Shader da saida fundida, gerado do SHADER_SAIDA (tom/grade/grao numa
/// fonte so: quem mexer no tom mexe num lugar). Bindings extras: t_ao (2)
/// e t_bloom (3), amostragem vira 4; u.tela.y = intensidade do AO (0 =
/// sem GTAO), u.tela.z = 1 com bloom. Se a ancora sumir (tom mudou), o
/// teste wgsl_do_pos_valido quebra alto em vez de fundir errado.
fn shader_saida_fundida() -> String {
    let fonte = SHADER_SAIDA
        .replace(
            "@group(0) @binding(2) var amostragem: sampler;",
            "@group(0) @binding(2) var t_ao: texture_2d<f32>;\n\
             @group(0) @binding(3) var t_bloom: texture_2d<f32>;\n\
             @group(0) @binding(4) var amostragem: sampler;",
        )
        .replace(
            "    var cor = para_srgb(aces(textureSampleLevel(t_cor, amostragem, s.uv, 0.0).rgb));",
            "    var cor_hdr = textureSampleLevel(t_cor, amostragem, s.uv, 0.0).rgb;\n\
             \x20   if (u.tela.y > 0.0) { cor_hdr *= mix(vec3<f32>(1.0), textureSampleLevel(t_ao, amostragem, s.uv, 0.0).rrr, u.tela.y); }\n\
             \x20   if (u.tela.z > 0.0) { cor_hdr += textureSampleLevel(t_bloom, amostragem, s.uv, 0.0).rgb; }\n\
             \x20   var cor = para_srgb(aces(cor_hdr));",
        );
    debug_assert!(fonte.contains("cor_hdr") && fonte.contains("t_bloom"));
    fonte
}

/// Claro do bloom com a mistura do AO na amostra (ver fundir_mistura_saida):
/// t_ao no binding 3, u.params.z = intensidade do AO.
fn shader_claro_fundido() -> String {
    let fonte = SHADER_BLOOM_CLARO
        .replace(
            "@group(0) @binding(2) var amostragem: sampler;",
            "@group(0) @binding(2) var amostragem: sampler;\n\
             @group(0) @binding(3) var t_ao: texture_2d<f32>;",
        )
        .replace(
            "    let texel = textureSampleLevel(t_cor, amostragem, s.uv, 0.0);",
            "    let texel_bruto = textureSampleLevel(t_cor, amostragem, s.uv, 0.0);\n\
             \x20   let texel = vec4<f32>(texel_bruto.rgb * mix(vec3<f32>(1.0), textureSampleLevel(t_ao, amostragem, s.uv, 0.0).rrr, u.params.z), texel_bruto.a);",
        );
    debug_assert!(fonte.contains("texel_bruto") && fonte.contains("t_ao"));
    fonte
}

pub struct Pos {
    config: ConfigPos,
    largura: u32,
    altura: u32,
    // alvo principal: MSAA (se amostras > 1) resolvendo p/ HDR (composer)
    // ou direto p/ a textura final (basica); profundidade+stencil no mesmo
    // numero de amostras (tampas de corte precisam do stencil)
    _msaa: Option<Alvo>,
    hdr: Option<Alvo>,
    _profundidade: Alvo,
    // GTAO
    gbuffer_normal: Option<Alvo>,
    gbuffer_profundidade: Option<Alvo>,
    tamanho_ao: (u32, u32),
    ao: Option<Alvo>,
    ao_denoise: Option<Alvo>,
    _ruido_gtao: Option<Alvo>,
    _ruido_denoise: Option<Alvo>,
    // bloom
    bloom_claro: Option<Alvo>,
    bloom_horizontal: Vec<Alvo>,
    bloom_vertical: Vec<Alvo>,
    tamanhos_bloom: Vec<(u32, u32)>,
    // bokeh
    bokeh_profundidade: Option<Alvo>,
    bokeh_cor: Option<Alvo>,
    copia_bokeh: bool,
    // layouts/pipelines
    layout_cena: wgpu::BindGroupLayout,
    layout_fs1: wgpu::BindGroupLayout,
    layout_gtao: Option<wgpu::BindGroupLayout>,
    layout_denoise: Option<wgpu::BindGroupLayout>,
    layout_composicao: Option<wgpu::BindGroupLayout>,
    layout_bokeh: Option<wgpu::BindGroupLayout>,
    // fusao mistura/bloom na saida (fundir_mistura_saida): layouts com as
    // texturas extras; None quando a cadeia segue a de sempre
    layout_claro_fundido: Option<wgpu::BindGroupLayout>,
    layout_saida_fundida: Option<wgpu::BindGroupLayout>,
    pipeline_normal: Option<wgpu::RenderPipeline>,
    pipeline_profundidade_bokeh: Option<wgpu::RenderPipeline>,
    pipeline_gtao: Option<wgpu::RenderPipeline>,
    pipeline_denoise: Option<wgpu::RenderPipeline>,
    pipeline_mistura_ao: Option<wgpu::RenderPipeline>,
    pipeline_claro: Option<wgpu::RenderPipeline>,
    pipeline_blur: Option<wgpu::RenderPipeline>,
    pipeline_composicao: Option<wgpu::RenderPipeline>,
    pipeline_aditivo: Option<wgpu::RenderPipeline>,
    pipeline_bokeh: Option<wgpu::RenderPipeline>,
    pipeline_saida: Option<wgpu::RenderPipeline>,
    amostragem_linear: wgpu::Sampler,
    // bind groups estaticos do pos (uniforme+texturas fixos): criados uma
    // vez no primeiro aplicar, reusados entre quadros (antes ~14 buffers
    // + bind groups novos por quadro so no bloom/mistura)
    grupo_mistura_ao: Option<wgpu::BindGroup>,
    grupo_claro: Option<wgpu::BindGroup>,
    grupos_blur: Vec<wgpu::BindGroup>,
    grupo_composicao_bloom: Option<wgpu::BindGroup>,
    grupo_aditivo: Option<wgpu::BindGroup>,
    // uniformes que mudam por quadro (cena/GTAO/denoise/bokeh/saida):
    // buffer + bind group criados uma vez e reescritos com write_buffer
    // (a fila ordena escrita x submit; quadros em voo nao se atropelam).
    // Antes: buffer + bind group novos a cada quadro em cada passe.
    uniforme_cena: Option<(wgpu::Buffer, wgpu::BindGroup)>,
    uniforme_gtao: Option<(wgpu::Buffer, wgpu::BindGroup)>,
    uniforme_denoise: Option<(wgpu::Buffer, wgpu::BindGroup)>,
    uniforme_bokeh: Option<(wgpu::Buffer, wgpu::BindGroup)>,
    uniforme_saida: Option<(wgpu::Buffer, wgpu::BindGroup)>,
    ssr: Option<Ssr>, // V7.2 (so com config.ssr e G-buffer cheio)
}

/// Buffer uniforme reutilizado: na primeira vez cria buffer+grupo com
/// `criar_grupo`; depois so write_buffer dos dados novos.
fn uniforme_reutilizado(
    slot: &mut Option<(wgpu::Buffer, wgpu::BindGroup)>,
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    dados: &[u8],
    criar_grupo: impl FnOnce(&wgpu::Buffer) -> wgpu::BindGroup,
) -> wgpu::BindGroup {
    match slot {
        Some((buffer, grupo)) => {
            queue.write_buffer(buffer, 0, dados);
            grupo.clone()
        }
        None => {
            let buffer = buffer_uniforme(device, queue, dados);
            let grupo = criar_grupo(&buffer);
            let copia = grupo.clone();
            *slot = Some((buffer, grupo));
            copia
        }
    }
}

impl Pos {
    pub fn novo(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        largura: u32,
        altura: u32,
        config: ConfigPos,
        layout_desenho: &wgpu::BindGroupLayout,
        layout_ossos: &wgpu::BindGroupLayout,
    ) -> Self {
        let composer = config.composer();
        let formato_cor = if composer {
            wgpu::TextureFormat::Rgba16Float
        } else {
            wgpu::TextureFormat::Rgba8Unorm
        };
        let uso_alvo = wgpu::TextureUsages::RENDER_ATTACHMENT
            | wgpu::TextureUsages::TEXTURE_BINDING;
        let msaa = if config.amostras_msaa > 1 {
            Some(criar_alvo(
                device,
                "pos-msaa",
                largura,
                altura,
                formato_cor,
                config.amostras_msaa,
                wgpu::TextureUsages::RENDER_ATTACHMENT,
            ))
        } else {
            None
        };
        let hdr = if composer {
            Some(criar_alvo(
                device,
                "pos-hdr",
                largura,
                altura,
                wgpu::TextureFormat::Rgba16Float,
                1,
                uso_alvo,
            ))
        } else {
            None
        };
        let profundidade = criar_alvo(
            device,
            "pos-profundidade",
            largura,
            altura,
            wgpu::TextureFormat::Depth24PlusStencil8,
            config.amostras_msaa,
            wgpu::TextureUsages::RENDER_ATTACHMENT,
        );
        let amostragem_linear = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("pos-linear"),
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            address_mode_w: wgpu::AddressMode::ClampToEdge,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            mipmap_filter: wgpu::MipmapFilterMode::Nearest,
            ..Default::default()
        });
        let layout_cena = layout(
            device,
            "pos-cena",
            &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                // view_proj no vertex, base da camera no fragment
                visibility: wgpu::ShaderStages::VERTEX | wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        );
        let layout_fs1 = layout(
            device,
            "pos-fs1",
            &[entrada_uniforme(0), entrada_textura(1, false), entrada_amostragem(2)],
        );
        // fusao mistura/bloom na saida (sem bokeh): claro amostra o AO
        // junto; saida amostra HDR+AO+bloom (ver fundir_mistura_saida)
        let fundir = fundir_mistura_saida(&config);
        let layout_claro_fundido = if fundir && config.gtao.is_some() {
            Some(layout(
                device,
                "pos-bloom-claro-fundido",
                &[
                    entrada_uniforme(0),
                    entrada_textura(1, false),
                    entrada_amostragem(2),
                    entrada_textura(3, false),
                ],
            ))
        } else {
            None
        };
        let layout_saida_fundida = if fundir {
            Some(layout(
                device,
                "pos-saida-fundida",
                &[
                    entrada_uniforme(0),
                    entrada_textura(1, false),
                    entrada_textura(2, false),
                    entrada_textura(3, false),
                    entrada_amostragem(4),
                ],
            ))
        } else {
            None
        };

        // V7.2 otimização: com G-buffer em resolução cheia (maxima/ultra) e bokeh, a profundidade do bokeh
        // nasce de uma cópia da profundidade do G-buffer + só os desenhos semAO (ver profundidade_bokeh_copiada)
        let copia_bokeh = config.bokeh
            && config.gtao.as_ref().map_or(false, |g| tamanho_gtao(largura, altura, g.meia_resolucao) == (largura, altura))
            && std::env::var("MM_RUST_BOKEH_REDESENHO").as_deref() != Ok("1");
        // ----- GTAO -----
        let (mut gbuffer_normal, mut gbuffer_profundidade) = (None, None);
        let (mut ao, mut ao_denoise) = (None, None);
        let (mut alvo_ruido_gtao, mut alvo_ruido_denoise) = (None, None);
        let (mut layout_gtao, mut layout_denoise) = (None, None);
        let (mut pipeline_normal, mut pipeline_gtao, mut pipeline_denoise) = (None, None, None);
        let mut pipeline_mistura_ao = None;
        let mut tamanho_ao = (largura, altura);
        if let Some(gtao) = &config.gtao {
            tamanho_ao = tamanho_gtao(largura, altura, gtao.meia_resolucao);
            let (aw, ah) = tamanho_ao;
            gbuffer_normal = Some(criar_alvo(
                device, "pos-gbuffer-normal", aw, ah,
                wgpu::TextureFormat::Rgba16Float, 1, uso_alvo,
            ));
            gbuffer_profundidade = Some(criar_alvo(
                device, "pos-gbuffer-profundidade", aw, ah,
                wgpu::TextureFormat::Depth32Float, 1,
                if copia_bokeh { uso_alvo | wgpu::TextureUsages::COPY_SRC } else { uso_alvo },
            ));
            // AO e cinza (vec3(ao), a=1): R16Float guarda o mesmo half
            // com 1/4 do trafego de escrita/leitura (denoise amostra 17x);
            // quem le usa .rrr (mesmo vec3, alfa amostrado segue 1)
            // O shader acessa profundidade e normais pelas UVs do G-buffer.
            // So a integral de horizontes roda na grade menor. O filtro usa
            // geometria cheia e reconstrói por UV com amostragem linear.
            let (iw, ih) = tamanho_gtao(aw, ah, config.reduzir_ao_bruto);
            ao = Some(criar_alvo(
                device, "pos-ao", iw, ih,
                wgpu::TextureFormat::R16Float, 1, uso_alvo,
            ));
            ao_denoise = Some(criar_alvo(
                device, "pos-ao-denoise", aw, ah,
                wgpu::TextureFormat::R16Float, 1, uso_alvo,
            ));
            let subir_ruido = |rotulo: &str, tamanho: u32, dados: &[u8]| {
                let alvo = criar_alvo(
                    device, rotulo, tamanho, tamanho,
                    wgpu::TextureFormat::Rgba8Unorm, 1,
                    wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
                );
                queue.write_texture(
                    wgpu::TexelCopyTextureInfo {
                        texture: &alvo.0,
                        mip_level: 0,
                        origin: wgpu::Origin3d::ZERO,
                        aspect: wgpu::TextureAspect::All,
                    },
                    dados,
                    wgpu::TexelCopyBufferLayout {
                        offset: 0,
                        bytes_per_row: Some(tamanho * 4),
                        rows_per_image: Some(tamanho),
                    },
                    wgpu::Extent3d {
                        width: tamanho,
                        height: tamanho,
                        depth_or_array_layers: 1,
                    },
                );
                alvo
            };
            alvo_ruido_gtao = Some(subir_ruido("pos-ruido-gtao", 5, &ruido_quadrado_magico()));
            alvo_ruido_denoise = Some(subir_ruido("pos-ruido-denoise", 64, &ruido_denoise()));
            layout_gtao = Some(layout(
                device,
                "pos-gtao",
                &[
                    entrada_uniforme(0),
                    entrada_textura(1, false),
                    entrada_textura(2, true),
                    entrada_textura(3, false),
                ],
            ));
            layout_denoise = Some(layout(
                device,
                "pos-denoise",
                &[
                    entrada_uniforme(0),
                    entrada_textura(1, false),
                    entrada_textura(2, false),
                    entrada_textura(3, true),
                    entrada_textura(4, false),
                    entrada_amostragem(5),
                ],
            ));
            let modulo_cena = modulo(device, "pos-cena", SHADER_CENA_POS.to_string());
            pipeline_normal = Some(pipeline_cena(
                device,
                "pos-normal",
                &layout_cena,
                layout_desenho,
                layout_ossos,
                &modulo_cena,
                "fs_normal",
                Some(wgpu::TextureFormat::Rgba16Float),
            ));
            let modulo_gtao = modulo(device, "pos-gtao", shader_gtao(gtao.amostras));
            pipeline_gtao = Some(pipeline_fs(
                device, "pos-gtao", layout_gtao.as_ref().unwrap(), &modulo_gtao,
                "fs_gtao", wgpu::TextureFormat::R16Float, None,
            ));
            let modulo_denoise = modulo(device, "pos-denoise", shader_denoise());
            pipeline_denoise = Some(pipeline_fs(
                device, "pos-denoise", layout_denoise.as_ref().unwrap(), &modulo_denoise,
                "fs_denoise", wgpu::TextureFormat::R16Float, None,
            ));
            let modulo_mistura = modulo(
                device, "pos-mistura-ao", format!("{VS_FS}{SHADER_MISTURA_AO}"),
            );
            // blendMaterial do GTAOPass: src DstColor, dst Zero (multiplica)
            let blend_multiplica = wgpu::BlendState {
                color: wgpu::BlendComponent {
                    src_factor: wgpu::BlendFactor::Dst,
                    dst_factor: wgpu::BlendFactor::Zero,
                    operation: wgpu::BlendOperation::Add,
                },
                alpha: wgpu::BlendComponent {
                    src_factor: wgpu::BlendFactor::DstAlpha,
                    dst_factor: wgpu::BlendFactor::Zero,
                    operation: wgpu::BlendOperation::Add,
                },
            };
            pipeline_mistura_ao = Some(pipeline_fs(
                device, "pos-mistura-ao", &layout_fs1, &modulo_mistura,
                "fs_mistura_ao", wgpu::TextureFormat::Rgba16Float, Some(blend_multiplica),
            ));
        }

        // ----- V7.2 SSR (meia resolucao; precisa do G-buffer cheio) -----
        let ssr = match (&config.gtao, config.ssr) {
            (Some(g), true) if !g.meia_resolucao => {
                let alvo = criar_alvo(
                    device, "pos-ssr", (largura / 2).max(1), (altura / 2).max(1),
                    wgpu::TextureFormat::Rgba16Float, 1, uso_alvo,
                );
                let layout_ssr = layout(
                    device,
                    "pos-ssr",
                    &[
                        entrada_uniforme(0),
                        entrada_textura(1, false),
                        entrada_textura(2, false),
                        entrada_textura(3, true),
                        entrada_amostragem(4),
                    ],
                );
                let layout_mistura = layout(
                    device,
                    "pos-ssr-mistura",
                    &[
                        entrada_uniforme(0),
                        entrada_textura(2, false),
                        entrada_textura(3, true),
                        entrada_amostragem(4),
                        entrada_textura(5, false),
                    ],
                );
                let modulo_ssr = modulo(device, "pos-ssr", format!("{VS_FS}{SHADER_SSR}"));
                let pipeline = pipeline_fs(
                    device, "pos-ssr", &layout_ssr, &modulo_ssr,
                    "fs_ssr", wgpu::TextureFormat::Rgba16Float, None,
                );
                // pre-multiplicado: hdr = reflexo*w + hdr*(1-w); alfa do HDR fica
                let blend_reflexo = wgpu::BlendState {
                    color: wgpu::BlendComponent {
                        src_factor: wgpu::BlendFactor::One,
                        dst_factor: wgpu::BlendFactor::OneMinusSrcAlpha,
                        operation: wgpu::BlendOperation::Add,
                    },
                    alpha: wgpu::BlendComponent {
                        src_factor: wgpu::BlendFactor::Zero,
                        dst_factor: wgpu::BlendFactor::One,
                        operation: wgpu::BlendOperation::Add,
                    },
                };
                let pipeline_mistura = pipeline_fs(
                    device, "pos-ssr-mistura", &layout_mistura, &modulo_ssr,
                    "fs_ssr_mistura", wgpu::TextureFormat::Rgba16Float, Some(blend_reflexo),
                );
                Some(Ssr {
                    alvo, layout: layout_ssr, layout_mistura, pipeline, pipeline_mistura,
                    uniforme: None, grupo_mistura: None,
                })
            }
            _ => None,
        };

        // ----- bloom -----
        let mut bloom_claro = None;
        let mut bloom_horizontal = Vec::new();
        let mut bloom_vertical = Vec::new();
        let mut tamanhos = Vec::new();
        let (mut layout_composicao, mut pipeline_claro, mut pipeline_blur) = (None, None, None);
        let (mut pipeline_composicao, mut pipeline_aditivo) = (None, None);
        if let Some(bloom) = &config.bloom {
            tamanhos = tamanhos_bloom(largura, altura, bloom.divisor);
            bloom_claro = Some(criar_alvo(
                device, "pos-bloom-claro", tamanhos[0].0, tamanhos[0].1,
                wgpu::TextureFormat::Rgba16Float, 1, uso_alvo,
            ));
            for (i, &(w, h)) in tamanhos.iter().enumerate() {
                bloom_horizontal.push(criar_alvo(
                    device, &format!("pos-bloom-h{i}"), w, h,
                    wgpu::TextureFormat::Rgba16Float, 1, uso_alvo,
                ));
                bloom_vertical.push(criar_alvo(
                    device, &format!("pos-bloom-v{i}"), w, h,
                    wgpu::TextureFormat::Rgba16Float, 1, uso_alvo,
                ));
            }
            layout_composicao = Some(layout(
                device,
                "pos-bloom-composicao",
                &[
                    entrada_uniforme(0),
                    entrada_textura(1, false),
                    entrada_textura(2, false),
                    entrada_textura(3, false),
                    entrada_textura(4, false),
                    entrada_textura(5, false),
                    entrada_amostragem(6),
                ],
            ));
            let (fonte_claro, layout_claro) = match &layout_claro_fundido {
                Some(layout_fundido) => (shader_claro_fundido(), layout_fundido),
                None => (SHADER_BLOOM_CLARO.to_string(), &layout_fs1),
            };
            let modulo_claro = modulo(
                device, "pos-bloom-claro", format!("{VS_FS}{fonte_claro}"),
            );
            pipeline_claro = Some(pipeline_fs(
                device, "pos-bloom-claro", layout_claro, &modulo_claro,
                "fs_claro", wgpu::TextureFormat::Rgba16Float, None,
            ));
            let modulo_blur = modulo(
                device, "pos-bloom-blur", format!("{VS_FS}{SHADER_BLOOM_BLUR}"),
            );
            pipeline_blur = Some(pipeline_fs(
                device, "pos-bloom-blur", &layout_fs1, &modulo_blur,
                "fs_blur", wgpu::TextureFormat::Rgba16Float, None,
            ));
            let modulo_composicao = modulo(
                device, "pos-bloom-composicao",
                format!("{VS_FS}{SHADER_BLOOM_COMPOSICAO}"),
            );
            pipeline_composicao = Some(pipeline_fs(
                device, "pos-bloom-composicao", layout_composicao.as_ref().unwrap(),
                &modulo_composicao, "fs_composicao",
                wgpu::TextureFormat::Rgba16Float, None,
            ));
            // blend aditivo do UnrealBloomPass (premultiplicado: One/One)
            let blend_aditivo = wgpu::BlendState {
                color: wgpu::BlendComponent {
                    src_factor: wgpu::BlendFactor::One,
                    dst_factor: wgpu::BlendFactor::One,
                    operation: wgpu::BlendOperation::Add,
                },
                alpha: wgpu::BlendComponent {
                    src_factor: wgpu::BlendFactor::One,
                    dst_factor: wgpu::BlendFactor::One,
                    operation: wgpu::BlendOperation::Add,
                },
            };
            let modulo_copia = modulo(
                device, "pos-bloom-aditivo", format!("{VS_FS}{SHADER_MISTURA_AO}"),
            );
            pipeline_aditivo = Some(pipeline_fs(
                device, "pos-bloom-aditivo", &layout_fs1, &modulo_copia,
                if config.bloom_em_cores { "fs_copia" } else { "fs_mistura_ao" },
                wgpu::TextureFormat::Rgba16Float, Some(blend_aditivo),
            ));
        }

        // ----- bokeh -----
        let (mut bokeh_profundidade, mut bokeh_cor) = (None, None);
        let (mut layout_bokeh, mut pipeline_bokeh, mut pipeline_profundidade_bokeh) =
            (None, None, None);
        if config.bokeh {
            bokeh_profundidade = Some(criar_alvo(
                device, "pos-bokeh-profundidade", largura, altura,
                wgpu::TextureFormat::Depth32Float, 1,
                if copia_bokeh { uso_alvo | wgpu::TextureUsages::COPY_DST } else { uso_alvo },
            ));
            // A ultima leitura de normais e no SSR, antes de escrever a cor
            // do bokeh. Reusar a textura RGBA16F economiza 8 bytes por pixel.
            bokeh_cor = if config.reduzir_ao_bruto && tamanho_ao == (largura, altura) {
                gbuffer_normal.clone()
            } else {
                Some(criar_alvo(
                    device, "pos-bokeh-cor", largura, altura,
                    wgpu::TextureFormat::Rgba16Float, 1, uso_alvo,
                ))
            };
            layout_bokeh = Some(layout(
                device,
                "pos-bokeh",
                &[
                    entrada_uniforme(0),
                    entrada_textura(1, false),
                    entrada_textura(2, true),
                    entrada_amostragem(3),
                ],
            ));
            let modulo_bokeh = modulo(device, "pos-bokeh", shader_bokeh());
            pipeline_bokeh = Some(pipeline_fs(
                device, "pos-bokeh", layout_bokeh.as_ref().unwrap(), &modulo_bokeh,
                "fs_bokeh", wgpu::TextureFormat::Rgba16Float, None,
            ));
            let modulo_cena = modulo(device, "pos-cena", SHADER_CENA_POS.to_string());
            pipeline_profundidade_bokeh = Some(pipeline_cena(
                device,
                "pos-bokeh-profundidade",
                &layout_cena,
                layout_desenho,
                layout_ossos,
                &modulo_cena,
                "fs_profundidade",
                None,
            ));
        }

        // ----- saida (ACES + sRGB + grade + grao; fundida sem bokeh) -----
        let pipeline_saida = if composer {
            let (fonte_saida, layout_saida) = match &layout_saida_fundida {
                Some(layout_fundido) => (shader_saida_fundida(), layout_fundido),
                None => (SHADER_SAIDA.to_string(), &layout_fs1),
            };
            let modulo_saida = modulo(
                device, "pos-saida", format!("{VS_FS}{fonte_saida}"),
            );
            Some(pipeline_fs(
                device, "pos-saida", layout_saida, &modulo_saida,
                "fs_saida", wgpu::TextureFormat::Rgba8Unorm, None,
            ))
        } else {
            None
        };

        Self {
            config,
            largura,
            altura,
            _msaa: msaa,
            hdr,
            _profundidade: profundidade,
            gbuffer_normal,
            gbuffer_profundidade,
            tamanho_ao,
            ao,
            ao_denoise,
            _ruido_gtao: alvo_ruido_gtao,
            _ruido_denoise: alvo_ruido_denoise,
            bloom_claro,
            bloom_horizontal,
            bloom_vertical,
            tamanhos_bloom: tamanhos,
            bokeh_profundidade,
            bokeh_cor,
            copia_bokeh,
            layout_cena,
            layout_fs1,
            layout_gtao,
            layout_denoise,
            layout_composicao,
            layout_bokeh,
            layout_claro_fundido,
            layout_saida_fundida,
            pipeline_normal,
            pipeline_profundidade_bokeh,
            pipeline_gtao,
            pipeline_denoise,
            pipeline_mistura_ao,
            pipeline_claro,
            pipeline_blur,
            pipeline_composicao,
            pipeline_aditivo,
            pipeline_bokeh,
            pipeline_saida,
            amostragem_linear,
            grupo_mistura_ao: None,
            grupo_claro: None,
            grupos_blur: Vec::new(),
            grupo_composicao_bloom: None,
            grupo_aditivo: None,
            uniforme_cena: None,
            uniforme_gtao: None,
            uniforme_denoise: None,
            uniforme_bokeh: None,
            uniforme_saida: None,
            ssr,
        }
    }

    pub fn config(&self) -> &ConfigPos {
        &self.config
    }

    pub fn formato_cor(&self) -> wgpu::TextureFormat {
        if self.config.composer() {
            wgpu::TextureFormat::Rgba16Float
        } else {
            wgpu::TextureFormat::Rgba8Unorm
        }
    }

    /// Anexo de cor do passe principal + alvo de resolve do MSAA.
    pub fn anexo_cor<'a>(
        &'a self,
        vista_final: &'a wgpu::TextureView,
    ) -> (&'a wgpu::TextureView, Option<&'a wgpu::TextureView>) {
        let destino = match &self.hdr {
            Some(hdr) => &hdr.1,
            None => vista_final,
        };
        match &self._msaa {
            Some(msaa) => (&msaa.1, Some(destino)),
            None => (destino, None),
        }
    }

    pub fn vista_profundidade(&self) -> &wgpu::TextureView {
        &self._profundidade.1
    }

    pub fn pipeline_normal(&self) -> Option<&wgpu::RenderPipeline> {
        self.pipeline_normal.as_ref()
    }

    pub fn pipeline_profundidade_bokeh(&self) -> Option<&wgpu::RenderPipeline> {
        self.pipeline_profundidade_bokeh.as_ref()
    }

    pub fn vistas_gbuffer(&self) -> Option<(&wgpu::TextureView, &wgpu::TextureView)> {
        match (&self.gbuffer_normal, &self.gbuffer_profundidade) {
            (Some(normal), Some(profundidade)) => Some((&normal.1, &profundidade.1)),
            _ => None,
        }
    }

    /// V7.2 otimização: (profundidade do G-buffer, profundidade do bokeh) quando a do bokeh pode nascer de uma
    /// cópia da do G-buffer. Os dois passes usam o mesmo vs_cena/estado (Less, clear 1.0, frente, mesmo tamanho):
    /// a profundidade final de cada pixel é o mínimo dos fragmentos, que não depende da ordem; o G-buffer já tem
    /// todos os desenhos menos os semAO, então copiar e desenhar só os semAO por cima dá os mesmos bits.
    /// MM_RUST_BOKEH_REDESENHO=1 volta ao redesenho completo (referência do teste de saída idêntica).
    pub fn profundidade_bokeh_copiada(&self) -> Option<(&wgpu::Texture, &wgpu::Texture)> {
        if !self.copia_bokeh {
            return None;
        }
        match (&self.gbuffer_profundidade, &self.bokeh_profundidade) {
            (Some(g), Some(b)) if self.tamanho_ao == (self.largura, self.altura) => Some((&g.0, &b.0)),
            _ => None,
        }
    }

    pub fn vista_profundidade_bokeh(&self) -> Option<&wgpu::TextureView> {
        self.bokeh_profundidade.as_ref().map(|alvo| &alvo.1)
    }

    /// Grupo 0 dos passes de cena do pos (viewProj relativa + base e posicao da camera).
    pub fn grupo_cena(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        view_proj: &[f32; 16],
        posicao: [f64; 3],
        direita: [f64; 3],
        cima: [f64; 3],
        frente: [f64; 3],
    ) -> wgpu::BindGroup {
        let mut dados: Vec<f32> = view_proj.to_vec();
        for (vetor, w) in [direita, cima, frente].iter().zip(posicao) {
            dados.extend_from_slice(&[vetor[0] as f32, vetor[1] as f32, vetor[2] as f32, w as f32]);
        }
        let layout = self.layout_cena.clone();
        uniforme_reutilizado(
            &mut self.uniforme_cena,
            device,
            queue,
            &bytes_f32(&dados),
            |buffer| grupo(device, &layout, vec![entrada_buffer(0, buffer)]),
        )
    }

    /// Cadeia de tela cheia depois do passe principal (so composer):
    /// GTAO -> denoise -> mistura, bloom, bokeh e saida p/ a textura final.
    /// Os passes de cena (G-buffer/bokeh) rodam antes, no desenho.rs.
    /// Cria (uma vez) os bind groups estaticos da cadeia: mistura do AO e
    /// bloom inteiro tem uniforme/texturas fixos entre quadros.
    fn preparar_grupos_estaticos(&mut self, device: &wgpu::Device, queue: &wgpu::Queue) {
        // fundido: mistura/aditivo nao rodam (a saida faz as duas contas)
        let fundir = fundir_mistura_saida(&self.config);
        if !fundir && self.grupo_mistura_ao.is_none() {
            if let Some(ao_denoise) = &self.ao_denoise {
                let uniforme = buffer_uniforme(
                    device, queue, &bytes_f32(&[GTAO_INTENSIDADE, 0.0, 0.0, 0.0]),
                );
                self.grupo_mistura_ao = Some(grupo(
                    device,
                    &self.layout_fs1,
                    vec![
                        entrada_buffer(0, &uniforme),
                        entrada_vista(1, &ao_denoise.1),
                        entrada_sampler(2, &self.amostragem_linear),
                    ],
                ));
            }
        }
        let Some(bloom) = self.config.bloom.clone() else { return };
        if self.grupo_claro.is_none() {
            if let Some(hdr) = &self.hdr {
                // claro fundido: params.z = intensidade do AO (amostra junto)
                let claro_fundido = self.layout_claro_fundido.is_some();
                let uniforme = buffer_uniforme(
                    device, queue,
                    &bytes_f32(&[
                        bloom.limiar,
                        BLOOM_LARGURA_SUAVE,
                        if claro_fundido { GTAO_INTENSIDADE } else { 0.0 },
                        0.0,
                    ]),
                );
                let mut entradas = vec![
                    entrada_buffer(0, &uniforme),
                    entrada_vista(1, &hdr.1),
                    entrada_sampler(2, &self.amostragem_linear),
                ];
                if claro_fundido {
                    entradas.push(entrada_vista(
                        3,
                        &self.ao_denoise.as_ref().unwrap().1,
                    ));
                }
                self.grupo_claro = Some(grupo(
                    device,
                    self.layout_claro_fundido
                        .as_ref()
                        .unwrap_or(&self.layout_fs1),
                    entradas,
                ));
            }
        }
        if self.grupos_blur.is_empty() && self.bloom_claro.is_some() {
            let kernels = [6usize, 10, 14, 18, 22];
            for i in 0..5 {
                let (centro, pares) = coeficientes_gaussianos(kernels[i]);
                let (mw, mh) = self.tamanhos_bloom[i];
                for (direcao, origem) in [
                    (
                        [1.0f32, 0.0],
                        if i == 0 {
                            self.bloom_claro.as_ref().unwrap().1.clone()
                        } else {
                            self.bloom_vertical[i - 1].1.clone()
                        },
                    ),
                    ([0.0f32, 1.0], self.bloom_horizontal[i].1.clone()),
                ] {
                    let mut dados = vec![
                        1.0 / mw as f32, 1.0 / mh as f32, direcao[0], direcao[1],
                        centro, pares.len() as f32, 0.0, 0.0,
                    ];
                    let mut deslocas = [0.0f32; 12];
                    let mut pesos = [0.0f32; 12];
                    for (j, (desloca, peso)) in pares.iter().enumerate() {
                        deslocas[j] = *desloca;
                        pesos[j] = *peso;
                    }
                    dados.extend_from_slice(&deslocas);
                    dados.extend_from_slice(&pesos);
                    let uniforme = buffer_uniforme(device, queue, &bytes_f32(&dados));
                    self.grupos_blur.push(grupo(
                        device,
                        &self.layout_fs1,
                        vec![
                            entrada_buffer(0, &uniforme),
                            entrada_vista(1, &origem),
                            entrada_sampler(2, &self.amostragem_linear),
                        ],
                    ));
                }
            }
        }
        if self.grupo_composicao_bloom.is_none() && self.bloom_vertical.len() == 5 {
            let uniforme = buffer_uniforme(
                device, queue, &bytes_f32(&[bloom.forca, BLOOM_RAIO, 0.0, 0.0]),
            );
            let mut entradas = vec![entrada_buffer(0, &uniforme)];
            for i in 0..5 {
                entradas.push(entrada_vista(
                    (i + 1) as u32,
                    &self.bloom_vertical[i].1,
                ));
            }
            entradas.push(entrada_sampler(6, &self.amostragem_linear));
            self.grupo_composicao_bloom = Some(grupo(
                device,
                self.layout_composicao.as_ref().unwrap(),
                entradas,
            ));
        }
        if !fundir && self.grupo_aditivo.is_none() && !self.bloom_horizontal.is_empty() {
            let uniforme = buffer_uniforme(
                device, queue, &bytes_f32(&[1.0, 0.0, 0.0, 0.0]),
            );
            self.grupo_aditivo = Some(grupo(
                device,
                &self.layout_fs1,
                vec![
                    entrada_buffer(0, &uniforme),
                    entrada_vista(1, &self.bloom_horizontal[0].1),
                    entrada_sampler(2, &self.amostragem_linear),
                ],
            ));
        }
    }

    pub fn aplicar(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        vista_final: &wgpu::TextureView,
        params: &ParamsQuadro,
        marcos: &mut MarcosTempos,
    ) {
        self.preparar_grupos_estaticos(device, queue);
        let fundir = fundir_mistura_saida(&self.config);
        let Some(hdr) = self.hdr.as_ref().map(|h| h.1.clone()) else {
            // basica: segmentos vazios p/ o resumo por parte nao furar
            for rotulo in ["gtao", "denoise", "bloom", "bokeh", "saida"] {
                marcos.fechar(encoder, rotulo);
            }
            return;
        };
        let tan_meio_fov = (params.fov_graus.to_radians() / 2.0).tan();
        let proj = [tan_meio_fov, params.aspecto, params.near, params.far];

        // ----- GTAO + denoise + mistura multiplicativa -----
        if let (Some(pipeline_gtao), Some(pipeline_denoise), Some(pipeline_mistura)) = (
            self.pipeline_gtao.clone(),
            self.pipeline_denoise.clone(),
            self.pipeline_mistura_ao.clone(),
        ) {
            let (aw, ah) = self.tamanho_ao;
            let layout_gtao = self.layout_gtao.as_ref().unwrap().clone();
            let vista_normal = self.gbuffer_normal.as_ref().unwrap().1.clone();
            let vista_profundidade = self.gbuffer_profundidade.as_ref().unwrap().1.clone();
            let vista_ruido = self._ruido_gtao.as_ref().unwrap().1.clone();
            let grupo_gtao = uniforme_reutilizado(
                &mut self.uniforme_gtao,
                device,
                queue,
                &bytes_f32(&[
                    proj[0], proj[1], proj[2], proj[3],
                    aw as f32, ah as f32, 1.0 / aw as f32, 1.0 / ah as f32,
                    GTAO_RAIO, GTAO_EXPOENTE_DISTANCIA, GTAO_ESPESSURA, GTAO_QUEDA_DISTANCIA,
                    GTAO_ESCALA, 0.0, 0.0, 0.0,
                ]),
                |buffer| grupo(
                    device,
                    &layout_gtao,
                    vec![
                        entrada_buffer(0, buffer),
                        entrada_vista(1, &vista_normal),
                        entrada_vista(2, &vista_profundidade),
                        entrada_vista(3, &vista_ruido),
                    ],
                ),
            );
            // limpa branco: pixel sem geometria (ceu) nao escurece
            passe_fs(
                encoder, "pos-gtao", &self.ao.as_ref().unwrap().1,
                wgpu::LoadOp::Clear(wgpu::Color::WHITE), &pipeline_gtao, &grupo_gtao,
            );
            marcos.fechar(encoder, "gtao"); // so o passe GTAO (sem G-buffer/denoise)
            let layout_denoise = self.layout_denoise.as_ref().unwrap().clone();
            let vista_ao = self.ao.as_ref().unwrap().1.clone();
            let vista_ruido_denoise = self._ruido_denoise.as_ref().unwrap().1.clone();
            let amostragem = self.amostragem_linear.clone();
            let grupo_denoise = uniforme_reutilizado(
                &mut self.uniforme_denoise,
                device,
                queue,
                &bytes_f32(&[
                    proj[0], proj[1], proj[2], proj[3],
                    aw as f32, ah as f32, 0.0, 0.0,
                    DENOISE_LUMA_PHI, DENOISE_PROFUNDIDADE_PHI,
                    DENOISE_NORMAL_PHI, DENOISE_RAIO,
                ]),
                |buffer| grupo(
                    device,
                    &layout_denoise,
                    vec![
                        entrada_buffer(0, buffer),
                        entrada_vista(1, &vista_ao),
                        entrada_vista(2, &vista_normal),
                        entrada_vista(3, &vista_profundidade),
                        entrada_vista(4, &vista_ruido_denoise),
                        entrada_sampler(5, &amostragem),
                    ],
                ),
            );
            passe_fs(
                encoder, "pos-denoise", &self.ao_denoise.as_ref().unwrap().1,
                wgpu::LoadOp::Clear(wgpu::Color::WHITE), &pipeline_denoise, &grupo_denoise,
            );
            marcos.fechar(encoder, "denoise");
            if !fundir {
                passe_fs(
                    encoder, "pos-mistura-ao", &hdr,
                    wgpu::LoadOp::Load, &pipeline_mistura,
                    self.grupo_mistura_ao.as_ref().unwrap(),
                );
            }
        } else {
            marcos.fechar(encoder, "gtao");
            marcos.fechar(encoder, "denoise");
        }
        marcos.fechar(encoder, "gtao"); // mistura do AO (vazia se fundida)

        // ----- V7.2 SSR: reflexo (meia) + mistura no HDR (cheia) -----
        // (o tempo entra no segmento do bloom: nao ha rotulo proprio)
        if let (Some(ssr), Some(vista_normal), Some(vista_profundidade)) = (
            self.ssr.as_mut(),
            self.gbuffer_normal.as_ref().map(|a| a.1.clone()),
            self.gbuffer_profundidade.as_ref().map(|a| a.1.clone()),
        ) {
            let [direita, cima, frente] = params.base_camera;
            let (topo, horizonte, tem_ceu) = match params.ceu {
                Some((t, h)) => (t, h, 1.0),
                None => ([0.0; 3], [0.0; 3], 0.0),
            };
            let dados = bytes_f32(&[
                proj[0], proj[1], proj[2], proj[3],
                self.largura as f32, self.altura as f32,
                1.0 / self.largura as f32, 1.0 / self.altura as f32,
                direita[0], direita[1], direita[2], 0.0,
                cima[0], cima[1], cima[2], 0.0,
                frente[0], frente[1], frente[2], 0.0,
                topo[0], topo[1], topo[2], tem_ceu,
                horizonte[0], horizonte[1], horizonte[2], 0.0,
            ]);
            let layout_ssr = &ssr.layout;
            let vista_ssr = ssr.alvo.1.clone();
            let amostragem = self.amostragem_linear.clone();
            let hdr_ssr = hdr.clone();
            let grupo_ssr = uniforme_reutilizado(
                &mut ssr.uniforme, device, queue, &dados,
                |buffer| grupo(
                    device,
                    layout_ssr,
                    vec![
                        entrada_buffer(0, buffer),
                        entrada_vista(1, &hdr_ssr),
                        entrada_vista(2, &vista_normal),
                        entrada_vista(3, &vista_profundidade),
                        entrada_sampler(4, &amostragem),
                    ],
                ),
            );
            if ssr.grupo_mistura.is_none() {
                let buffer = &ssr.uniforme.as_ref().unwrap().0;
                ssr.grupo_mistura = Some(grupo(
                    device,
                    &ssr.layout_mistura,
                    vec![
                        entrada_buffer(0, buffer),
                        entrada_vista(2, &vista_normal),
                        entrada_vista(3, &vista_profundidade),
                        entrada_sampler(4, &amostragem),
                        entrada_vista(5, &vista_ssr),
                    ],
                ));
            }
            passe_fs(
                encoder, "pos-ssr", &ssr.alvo.1,
                wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT), &ssr.pipeline, &grupo_ssr,
            );
            passe_fs(
                encoder, "pos-ssr-mistura", &hdr,
                wgpu::LoadOp::Load, &ssr.pipeline_mistura, ssr.grupo_mistura.as_ref().unwrap(),
            );
        }

        // ----- bloom -----
        if let (Some(_bloom), Some(pipeline_claro), Some(pipeline_blur)) = (
            &self.config.bloom,
            &self.pipeline_claro,
            &self.pipeline_blur,
        ) {
            passe_fs(
                encoder, "pos-bloom-claro", &self.bloom_claro.as_ref().unwrap().1,
                LIMPO, pipeline_claro, self.grupo_claro.as_ref().unwrap(),
            );
            for i in 0..5 {
                for (passo, destino) in [
                    (0usize, &self.bloom_horizontal[i].1),
                    (1usize, &self.bloom_vertical[i].1),
                ] {
                    passe_fs(
                        encoder, "pos-bloom-blur", destino, LIMPO, pipeline_blur,
                        &self.grupos_blur[i * 2 + passo],
                    );
                }
            }
            passe_fs(
                encoder, "pos-bloom-composicao", &self.bloom_horizontal[0].1,
                LIMPO, self.pipeline_composicao.as_ref().unwrap(),
                self.grupo_composicao_bloom.as_ref().unwrap(),
            );
            if !fundir {
                passe_fs(
                    encoder, "pos-bloom-aditivo", &hdr,
                    wgpu::LoadOp::Load, self.pipeline_aditivo.as_ref().unwrap(),
                    self.grupo_aditivo.as_ref().unwrap(),
                );
            }
        }
        marcos.fechar(encoder, "bloom");

        // ----- bokeh -----
        let mut vista_saida = hdr.clone();
        if let Some(pipeline_bokeh) = self.pipeline_bokeh.clone() {
            let layout_bokeh = self.layout_bokeh.as_ref().unwrap().clone();
            let vista_profundidade_bokeh =
                self.bokeh_profundidade.as_ref().unwrap().1.clone();
            let amostragem = self.amostragem_linear.clone();
            let hdr_bokeh = hdr.clone();
            let grupo_bokeh = uniforme_reutilizado(
                &mut self.uniforme_bokeh,
                device,
                queue,
                &bytes_f32(&[
                    params.foco, BOKEH_ABERTURA, BOKEH_DESFOQUE_MAX, params.aspecto,
                    params.near, params.far, 0.0, 0.0,
                ]),
                |buffer| grupo(
                    device,
                    &layout_bokeh,
                    vec![
                        entrada_buffer(0, buffer),
                        entrada_vista(1, &hdr_bokeh),
                        entrada_vista(2, &vista_profundidade_bokeh),
                        entrada_sampler(3, &amostragem),
                    ],
                ),
            );
            passe_fs(
                encoder, "pos-bokeh", &self.bokeh_cor.as_ref().unwrap().1,
                LIMPO, &pipeline_bokeh, &grupo_bokeh,
            );
            vista_saida = self.bokeh_cor.as_ref().unwrap().1.clone();
        }
        marcos.fechar(encoder, "bokeh");

        // ----- saida do palco (fundida: mistura AO + soma bloom aqui) -----
        if let Some(pipeline_saida) = self.pipeline_saida.clone() {
            let mut dados = bytes_f32(&[
                if params.exposicao > 0.0 { params.exposicao } else { EXPOSICAO_ACES },
                1.0, // grade ativa no composer (media/alta/maxima)
                self.config.grao,
                self.largura as f32,
                self.altura as f32,
                // tela.y/z da saida fundida: intensidade do AO / tem bloom
                if fundir && self.config.gtao.is_some() {
                    GTAO_INTENSIDADE
                } else {
                    0.0
                },
                if fundir && self.config.bloom.is_some() { 1.0 } else { 0.0 },
                0.0,
            ]);
            dados.extend_from_slice(&params.semente_grao.to_le_bytes());
            dados.extend_from_slice(&[0u8; 12]); // alinhamento do uniforme
            let amostragem = self.amostragem_linear.clone();
            let grupo_saida = if fundir {
                let layout = self.layout_saida_fundida.as_ref().unwrap().clone();
                // sem GTAO/bloom, o binding leva o proprio HDR de dummy
                // (tela.y/z = 0, o shader nem amostra)
                let vista_ao = self
                    .ao_denoise
                    .as_ref()
                    .map(|a| a.1.clone())
                    .unwrap_or_else(|| hdr.clone());
                let vista_bloom = self
                    .bloom_horizontal
                    .first()
                    .map(|a| a.1.clone())
                    .unwrap_or_else(|| hdr.clone());
                uniforme_reutilizado(
                    &mut self.uniforme_saida,
                    device,
                    queue,
                    &dados,
                    |buffer| grupo(
                        device,
                        &layout,
                        vec![
                            entrada_buffer(0, buffer),
                            entrada_vista(1, &vista_saida),
                            entrada_vista(2, &vista_ao),
                            entrada_vista(3, &vista_bloom),
                            entrada_sampler(4, &amostragem),
                        ],
                    ),
                )
            } else {
                let layout_fs1 = self.layout_fs1.clone();
                uniforme_reutilizado(
                    &mut self.uniforme_saida,
                    device,
                    queue,
                    &dados,
                    |buffer| grupo(
                        device,
                        &layout_fs1,
                        vec![
                            entrada_buffer(0, buffer),
                            entrada_vista(1, &vista_saida),
                            entrada_sampler(2, &amostragem),
                        ],
                    ),
                )
            };
            passe_fs(
                encoder, "pos-saida", vista_final, LIMPO, &pipeline_saida, &grupo_saida,
            );
        }
        marcos.fechar(encoder, "saida");
    }
}

/// Pipeline de cena do pos (normal do G-buffer / profundidade do bokeh):
/// mesma entrada de vertice do desenho.rs (pos/normal/cor/skin/uv +
/// instancias), material override do three (frente apenas, profundidade
/// testa e escreve, sem blend).
fn pipeline_cena(
    device: &wgpu::Device,
    rotulo: &str,
    layout_cena: &wgpu::BindGroupLayout,
    layout_desenho: &wgpu::BindGroupLayout,
    layout_ossos: &wgpu::BindGroupLayout,
    modulo: &wgpu::ShaderModule,
    entrada_fragmento: &str,
    formato_cor: Option<wgpu::TextureFormat>,
) -> wgpu::RenderPipeline {
    let layout_pipeline = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some(rotulo),
        bind_group_layouts: &[Some(layout_cena), Some(layout_desenho), Some(layout_ossos)],
        immediate_size: 0,
    });
    let atributos_vertice = [
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 0, shader_location: 0 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 12, shader_location: 1 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 24, shader_location: 2 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 36, shader_location: 8 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 52, shader_location: 9 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x2, offset: 68, shader_location: 10 },
    ];
    let atributos_instancia = [
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 0, shader_location: 3 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 16, shader_location: 4 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 32, shader_location: 5 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 48, shader_location: 6 },
        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 64, shader_location: 7 },
    ];
    let alvos: Vec<Option<wgpu::ColorTargetState>> = match formato_cor {
        Some(formato) => vec![Some(wgpu::ColorTargetState {
            format: formato,
            blend: None,
            write_mask: wgpu::ColorWrites::ALL,
        })],
        None => vec![],
    };
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(rotulo),
        layout: Some(&layout_pipeline),
        vertex: wgpu::VertexState {
            module: modulo,
            entry_point: Some("vs_cena"),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            buffers: &[
                Some(wgpu::VertexBufferLayout {
                    array_stride: 76,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &atributos_vertice,
                }),
                Some(wgpu::VertexBufferLayout {
                    array_stride: 76,
                    step_mode: wgpu::VertexStepMode::Instance,
                    attributes: &atributos_instancia,
                }),
            ],
        },
        primitive: wgpu::PrimitiveState {
            topology: wgpu::PrimitiveTopology::TriangleList,
            strip_index_format: None,
            front_face: wgpu::FrontFace::Ccw,
            cull_mode: Some(wgpu::Face::Back),
            unclipped_depth: false,
            polygon_mode: wgpu::PolygonMode::Fill,
            conservative: false,
        },
        depth_stencil: Some(wgpu::DepthStencilState {
            format: wgpu::TextureFormat::Depth32Float,
            depth_write_enabled: Some(true),
            depth_compare: Some(wgpu::CompareFunction::Less),
            stencil: wgpu::StencilState::default(),
            bias: wgpu::DepthBiasState::default(),
        }),
        multisample: wgpu::MultisampleState::default(),
        fragment: Some(wgpu::FragmentState {
            module: modulo,
            entry_point: Some(entrada_fragmento),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            targets: &alvos,
        }),
        multiview_mask: None,
        cache: None,
    })
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::json::analisar;

    fn config(json: &str) -> ConfigPos {
        config_do_manifesto(&analisar(json).unwrap())
    }

    #[test]
    fn config_por_perfil_e_qualidade_como_o_palco() {
        // padrao V4/V5: perfil alto -> alta, GTAO meia, bloom /4 forca 0,14
        let c = config(r#"{"storyboard":{"versao":5,"perfil":"alto"}}"#);
        assert_eq!(c.qualidade, "alta");
        assert_eq!(c.amostras_msaa, 4);
        assert_eq!(c.gtao, Some(GtaoCfg { meia_resolucao: true, amostras: 10 }));
        assert_eq!(c.bloom, Some(BloomCfg { forca: 0.14, limiar: 1.3, divisor: 4 }));
        assert!(!c.bokeh);
        assert_eq!(c.grao, 0.0);
        // ultra -> maxima, GTAO cheio 16, bloom /1, bokeh ligado
        let c = config(r#"{"storyboard":{"versao":5,"perfil":"ultra"}}"#);
        assert_eq!(c.qualidade, "maxima");
        assert_eq!(c.gtao, Some(GtaoCfg { meia_resolucao: false, amostras: 16 }));
        assert_eq!(c.bloom.as_ref().unwrap().divisor, 1);
        assert!(c.bokeh);
        // equilibrado -> media: composer sem GTAO/bloom, MSAA 4 (o 2 do
        // palco nao e garantido no WebGPU sem feature especifica),
        // bokeh so com profundidade
        let c = config(r#"{"storyboard":{"versao":5,"perfil":"equilibrado"}}"#);
        assert_eq!(c.qualidade, "media");
        assert!(c.composer() && c.gtao.is_none() && c.bloom.is_none() && !c.bokeh);
        assert_eq!(c.amostras_msaa, 4);
        let c = config(
            r#"{"storyboard":{"versao":5,"perfil":"equilibrado","profundidade":true}}"#,
        );
        assert!(c.bokeh);
        // economico -> basica sem antialias (palco) e sem composer/bokeh
        let c = config(
            r#"{"storyboard":{"versao":5,"perfil":"economico","profundidade":true}}"#,
        );
        assert_eq!(c.qualidade, "basica");
        assert_eq!(c.amostras_msaa, 1);
        assert!(!c.composer() && !c.bokeh && c.gtao.is_none());
        // sem perfil (V1-V3): qualidade do storyboard ou 'alta'; bloom sem
        // perfil e o da V3 (forca 0,1, limiar 0,92, resolucao /2)
        let c = config(r#"{"storyboard":{"versao":3}}"#);
        assert_eq!(c.qualidade, "alta");
        assert_eq!(c.bloom, Some(BloomCfg { forca: 0.1, limiar: 0.92, divisor: 2 }));
        let c = config(r#"{"storyboard":{"versao":3,"qualidade":"basica"}}"#);
        assert_eq!(c.qualidade, "basica");
        assert_eq!(c.amostras_msaa, 4); // antialias do canvas na basica
        // perfil vence a qualidade do storyboard (criarPalco)
        let c = config(
            r#"{"storyboard":{"versao":5,"perfil":"alto","qualidade":"basica"}}"#,
        );
        assert_eq!(c.qualidade, "alta");
        // grao: so se o manifesto pedir (palco nunca liga), limitado a 1
        assert_eq!(config(r#"{"storyboard":{"grao":0.25}}"#).grao, 0.25);
        assert_eq!(config(r#"{"storyboard":{"grao":9}}"#).grao, 1.0);
        assert_eq!(config(r#"{"storyboard":{"grao":-1}}"#).grao, 0.0);
        // manifesto quebrado/ausente nao entra em panic: padrao alta
        assert_eq!(config(r#"{}"#).qualidade, "alta");
    }

    #[test]
    fn ssr_so_no_v7_ultra() {
        // V7.2: reflexos em espaco de tela so em pacote V7 com qualidade
        // maxima; V1-V6 (e V7 fora do ultra) seguem sem o passe
        if std::env::var("MM_RUST_SSR").as_deref() == Ok("0") {
            return;
        }
        assert!(config(r#"{"storyboard":{"versao":7,"perfil":"ultra"}}"#).ssr);
        assert!(!config(r#"{"storyboard":{"versao":6,"perfil":"ultra"}}"#).ssr);
        // soma do bloom com bokeh: em cores na V7, V1-V6 congeladas
        assert!(config(r#"{"storyboard":{"versao":7,"perfil":"ultra"}}"#).bloom_em_cores);
        assert!(!config(r#"{"storyboard":{"versao":6,"perfil":"ultra"}}"#).bloom_em_cores);
        assert!(SHADER_MISTURA_AO.contains("return textureSampleLevel(t_ao, amostragem, s.uv, 0.0);"));
        assert!(!config(r#"{"storyboard":{"versao":5,"perfil":"ultra"}}"#).ssr);
        assert!(!config(r#"{"storyboard":{"perfil":"ultra"}}"#).ssr);
        assert!(!config(r#"{"storyboard":{"versao":7,"perfil":"alto"}}"#).ssr);
        assert!(!config(r#"{"storyboard":{"versao":7,"qualidade":"alta"}}"#).ssr);
        assert!(config(r#"{"storyboard":{"versao":7,"qualidade":"maxima"}}"#).ssr);
        assert!(!config(r#"{"storyboard":{"versao":6,"perfil":"ultra"}}"#)
            .resumo()
            .contains("SSR"));
    }

    #[test]
    fn ao_v74_reduz_so_integracao() {
        let c = config(r#"{"storyboard":{"versao":7,"perfil":"ultra"}}"#);
        assert!(c.reduzir_ao_bruto);
        assert_eq!(c.gtao.as_ref().unwrap().amostras, 9);
        assert!(!c.gtao.unwrap().meia_resolucao);
        assert!(!config(r#"{"storyboard":{"versao":6,"perfil":"ultra"}}"#).reduzir_ao_bruto);
        assert!(!config(r#"{"storyboard":{"versao":7,"perfil":"alto"}}"#).reduzir_ao_bruto);
    }

    #[test]
    fn amostras_msaa_so_1_ou_4_sem_feature_especifica() {
        // sem TEXTURE_ADAPTER_SPECIFIC_FORMAT_FEATURES no device, o
        // WebGPU so garante [1, 4] p/ Rgba16Float: nenhuma combinacao
        // de perfil/qualidade/antialias pode pedir 2 (previa quebrada
        // na UHD 620, prova 2026-12-07)
        for perfil in ["economico", "equilibrado", "alto", "ultra", "outro"] {
            for qualidade in ["basica", "media", "alta", "maxima", "outra"] {
                for antialias in ["true", "false"] {
                    let c = config(&format!(
                        r#"{{"storyboard":{{"perfil":"{perfil}","qualidade":"{qualidade}","antialias":{antialias}}}}}"#
                    ));
                    assert!(
                        c.amostras_msaa == 1 || c.amostras_msaa == 4,
                        "perfil {perfil} qualidade {qualidade} antialias {antialias}: {}",
                        c.amostras_msaa
                    );
                }
            }
        }
        assert_eq!(config(r#"{}"#).amostras_msaa, 4);
    }

    #[test]
    fn tamanhos_e_coeficientes_do_bloom_e_gtao() {
        assert_eq!(tamanho_gtao(1080, 1920, true), (540, 960));
        assert_eq!(tamanho_gtao(1080, 1920, false), (1080, 1920));
        assert_eq!(tamanho_gtao(1, 1, true), (1, 1));
        // alta com perfil: resolucao 270x480, bright/mips metade a metade
        assert_eq!(
            tamanhos_bloom(1080, 1920, 4),
            vec![(135, 240), (68, 120), (34, 60), (17, 30), (9, 15)]
        );
        assert_eq!(tamanhos_bloom(1080, 1920, 1)[0], (540, 960));
        // gaussiana: pesos somam ~1 (centro + 2x pares)
        for kernel in [6usize, 10, 14, 18, 22] {
            let (centro, pares) = coeficientes_gaussianos(kernel);
            let soma = centro + 2.0 * pares.iter().map(|(_, peso)| peso).sum::<f32>();
            assert!((soma - 1.0).abs() < 0.02, "kernel {kernel}: soma {soma}");
            assert!(pares.iter().all(|(desloca, peso)| *desloca > 0.0 && *peso > 0.0));
        }
        assert_eq!(coeficientes_gaussianos(6).1.len(), 3);
        assert_eq!(coeficientes_gaussianos(22).1.len(), 11);
        // poisson: 16 amostras, raio 0..1, no disco unitario
        let amostras = amostras_poisson();
        assert_eq!(amostras.len(), 16);
        assert_eq!(amostras[0].2, 0.0);
        assert_eq!(amostras[15].2, 1.0);
        assert!(amostras
            .iter()
            .all(|(x, y, _)| (x * x + y * y - 1.0).abs() < 1e-5));
    }

    #[test]
    fn ruidos_deterministicos_e_profundidade() {
        // quadrado magico 5x5 do three: 25 texels, alfa 255, azul 127
        let ruido = ruido_quadrado_magico();
        assert_eq!(ruido.len(), 5 * 5 * 4);
        assert!(ruido.chunks(4).all(|t| t[2] == 127 && t[3] == 255));
        assert_eq!(ruido, ruido_quadrado_magico());
        // denoise: 64x64, mesma semente = mesmo ruido, com variacao
        let denoise = ruido_denoise();
        assert_eq!(denoise.len(), 64 * 64 * 4);
        assert_eq!(denoise, ruido_denoise());
        assert!(denoise.iter().min() < denoise.iter().max());
        // profundidade wgpu: 0 -> -near, 1 -> -far, meio no caminho
        assert!((profundidade_para_view_z(0.0, 0.5, 900.0) + 0.5).abs() < 1e-9);
        assert!((profundidade_para_view_z(1.0, 0.5, 900.0) + 900.0).abs() < 1e-6);
        let meio = profundidade_para_view_z(0.5, 0.5, 900.0);
        assert!(meio < -0.9 && meio > -1.1, "{meio}");
        // grao: deterministico por pixel/semente, em [0,1), muda com a semente
        assert_eq!(grao_hash(10, 20, 7), grao_hash(10, 20, 7));
        assert_ne!(grao_hash(10, 20, 7), grao_hash(10, 20, 8));
        assert!((0..1000).all(|i| {
            let v = grao_hash(i, i * 3, 42);
            (0.0..1.0).contains(&v)
        }));
    }

    #[test]
    fn shaders_do_pos_tem_os_parametros_do_palco() {
        // guarda estrutural sem GPU: os numeros do palco estao no codigo
        let fonte = include_str!("pos.rs");
        for trecho in [
            "GTAO_RAIO: f32 = 0.7",
            "GTAO_INTENSIDADE: f32 = 0.9",
            "BOKEH_ABERTURA: f32 = 0.0016",
            "BOKEH_DESFOQUE_MAX: f32 = 0.006",
            "smoothstep(0.38, 0.9, dist)",
            "array<vec3<f32>, 41>",
        ] {
            assert!(fonte.contains(trecho), "sem {trecho}");
        }
        assert!(shader_gtao(10).contains("AMOSTRAS: i32 = 10"));
        assert!(shader_gtao(16).contains("PASSOS: i32 = (AMOSTRAS + DIRECOES - 1) / DIRECOES"));
        assert!(shader_bokeh().contains("cor /= 41.0"));
        assert!(shader_denoise().contains("array<vec3<f32>, 16>"));
    }

    #[test]
    fn fusao_mistura_saida_so_sem_bokeh() {
        // alta (exemplo-v5): funde mistura AO + aditivo bloom na saida
        assert!(fundir_mistura_saida(&config(
            r#"{"storyboard":{"versao":5,"perfil":"alto"}}"#
        )));
        // ultra tem bokeh (le o HDR misturado): cadeia de sempre
        assert!(!fundir_mistura_saida(&config(
            r#"{"storyboard":{"versao":5,"perfil":"ultra"}}"#
        )));
        // alta com profundidade (bokeh): nao funde
        assert!(!fundir_mistura_saida(&config(
            r#"{"storyboard":{"versao":5,"perfil":"alto","profundidade":true}}"#
        )));
        // media sem GTAO/bloom e basica: nada p/ fundir
        assert!(!fundir_mistura_saida(&config(
            r#"{"storyboard":{"versao":5,"perfil":"equilibrado"}}"#
        )));
        assert!(!fundir_mistura_saida(&config(
            r#"{"storyboard":{"versao":5,"perfil":"economico"}}"#
        )));
        // ancoras dos shaders gerados (tom mudou -> quebra aqui, alto)
        let saida = shader_saida_fundida();
        assert!(saida.contains("@binding(2) var t_ao"), "{saida}");
        assert!(saida.contains("@binding(3) var t_bloom"), "{saida}");
        assert!(saida.contains("cor_hdr *= mix"), "{saida}");
        assert!(saida.contains("cor_hdr += textureSampleLevel(t_bloom"), "{saida}");
        // tom/grade seguem os do SHADER_SAIDA (fonte unica)
        assert!(saida.contains("smoothstep(0.38, 0.9, dist)"), "{saida}");
        let claro = shader_claro_fundido();
        assert!(claro.contains("@binding(3) var t_ao"), "{claro}");
        assert!(claro.contains("texel_bruto.rgb * mix"), "{claro}");
    }

    #[test]
    fn wgsl_do_pos_valido() {
        // parse + validação naga sem GPU (o driver do PC é a prova final)
        let fontes: Vec<(&str, String)> = vec![
            ("cena-pos", SHADER_CENA_POS.to_string()),
            ("gtao-10", shader_gtao(10)),
            ("gtao-16", shader_gtao(16)),
            ("denoise", shader_denoise()),
            ("mistura-ao", format!("{VS_FS}{SHADER_MISTURA_AO}")),
            ("bloom-claro", format!("{VS_FS}{SHADER_BLOOM_CLARO}")),
            ("bloom-blur", format!("{VS_FS}{SHADER_BLOOM_BLUR}")),
            ("bloom-composicao", format!("{VS_FS}{SHADER_BLOOM_COMPOSICAO}")),
            ("bokeh", shader_bokeh()),
            ("saida", format!("{VS_FS}{SHADER_SAIDA}")),
            ("saida-fundida", format!("{VS_FS}{}", shader_saida_fundida())),
            ("bloom-claro-fundido", format!("{VS_FS}{}", shader_claro_fundido())),
            ("ssr", format!("{VS_FS}{SHADER_SSR}")),
        ];
        for (nome, fonte) in fontes {
            let modulo = wgpu::naga::front::wgsl::parse_str(&fonte)
                .unwrap_or_else(|e| panic!("WGSL {nome} não parseia: {e}"));
            wgpu::naga::valid::Validator::new(
                wgpu::naga::valid::ValidationFlags::all(),
                wgpu::naga::valid::Capabilities::all(),
            )
            .validate(&modulo)
            .unwrap_or_else(|e| panic!("WGSL {nome} inválido: {e}"));
        }
    }
}
