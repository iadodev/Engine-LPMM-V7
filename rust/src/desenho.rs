// Renderizador wgpu headless (etapa 6: um quadro provado no PC do criador;
// etapa 7: sequencia de quadros no mesmo processo + prova de determinismo
// por hash dos pixels). Sem janela. Backend por sistema (V7): DX12 no
// Windows (provado na UHD 620 do criador; Vulkan caiu ao abrir la), Metal
// no Mac, Vulkan/GL no Linux; MM_RUST_BACKEND força um. Sem placa, cai no
// adaptador de software (ex.: lavapipe no Linux).
// Placa, texturas de alvo/leitura, pipelines e geometrias sao abertos uma
// vez e reaproveitados entre quadros; por quadro so nascem buffers pequenos
// dinamicos (uniformes/ossos/2D). Fatia velocidade: leitura de volta com 3
// buffers em rodizio (submete ate 3 quadros antes de colher o mais velho —
// a fila da GPU executa em ordem, entao a copia do quadro N termina antes
// de o N+1 sobrescrever os alvos; CPU prepara o proximo enquanto a GPU
// desenha e o ffmpeg codifica), instancia identidade/instancias reais e
// bind groups de textura/2D cacheados (estatico nao reenvia p/ GPU).
//
// Desenho v1 honesto e declarado (nada some escondido; a saida conta):
// - desenha: Mesh/SkinnedMesh com geometria do registry (position f32,
//   normal quantizada i8 ou crua, cor de vertice quando vertexColors),
//   matrizes mundo do carregador, instancias (matriz+cor por instancia),
//   camera/fundo/nevoa do quadro, luzes do pacote no modo fisico do
//   three 0.187 (difuso Lambert = albedo/pi x irradiancia: sol +
//   hemisferio + ambiente + ate 4 pontuais com distancia/decay do
//   three; especular GGX do MeshStandardMaterial com roughness/
//   metalness; ambiente RoomEnvironment aproximado por direcao da
//   normal x environmentIntensity exportado — sem PMREM aqui, a
//   aproximacao e declarada na saida), cor do material x cor de
//   vertice/instancia, emissivo, transparencia com blend, side
//   (front/back/double), profundidade. Antes o difuso nao dividia por
//   pi: HDR ~3,14x forte demais, imagem lavada e bloom (limiar 1,3)
//   somando branco em tudo.
// - etapa 8: SkinnedMesh com skinning de verdade (ossos = pecas originais do
//   personagem fundido; peca escondida zera o osso, como no three) e camadas
//   de desenho respeitadas (peca original fundida nao desenha duas vezes).
// - etapa 9: flatShading de verdade (normal da faceta por derivadas da
//   posicao mundo, como no three; antes a normal suave do vertice era usada
//   em silencio — e o visual facetado e a cara do kit). Contado em notas.
// - etapa 10: corte didatico de verdade. O plano (equacao exportada no
//   material) descarta no shader o lado normal.p+constante < 0, como o
//   three; as tampas de stencil (contadores frente/tras + tampa plana,
//   renderOrder proprio) rodam em passes proprios com stencil limpo por
//   tampa — antes o plano era ignorado e contador/tampa desenhavam como
//   malha opaca branca. Contado em notas. depthTest/colorWrite do material
//   tambem passaram a valer (eram ignorados).
// - etapa 11: textura de canvas de verdade (pixels da secao TEXTURAS,
//   deflate proprio, mipmaps na CPU, repeat/offset/flipY, mapa difuso e
//   emissivo), ACES 0,88 + grade do palco (saturacao/contraste/vinheta) no
//   shader, ceu do domo em degrade (uniforms topo/horizonte) e sombra
//   direcional (mapa de profundidade do sol + PCF 3x3, bias/normalBias do
//   pacote). Contado em notas/simplificados.
// - declara e conta o que pula ou simplifica: Points/LineSegments/outros
//   tipos, ShaderMaterial que nao e o domo (GLSL nao exportado), material
//   sem cor, SkinnedMesh sem ossos exportados (pose base), mapas alem de
//   difuso/emissivo e onBeforeCompile (desenha sem ele).
// - pos do palco (rust/src/pos.rs): MSAA 4x, HDR linear HalfFloat como o
//   composer do JS, GTAO+denoise, bloom, bokeh e saida ACES+grade em
//   passagem final (antes: ACES/grade por fragmento em 8 bits, sem pos).
//   Na basica (sem composer no palco) a saida segue por fragmento, sem
//   grade, resolvendo o MSAA direto p/ a textura final.
// - camada 2D + legendas queimadas: elementos por quadro do manifesto
//   (cenas[].camada2d, tools/camada2d.mjs) desenhados por cima do 3D num
//   passe proprio — quad texturizado com o sprite rasterizado no
//   exportador (secao TEXTURAS) e retangulo/linha/circulo/poligono com
//   textura branca; sem profundidade, blend alfa, na ordem da lista (a do
//   DOM do player). Pacote antigo sem camada2d desenha so o 3D.
// - efeitos (engine/efeitos.js): anotacao por quadro (cenas[].efeitos) —
//   lupa/janela/tela dividida redesenham a cena de outra camera num alvo
//   proprio e compoem o quad (mascara circular na lupa); filtro/
//   transformacao do canvas (pretoebranco/zoom/tremor/giro/blur) compoe o
//   3D+PiP de um alvo intermediario. Sem efeito no quadro, o caminho e o
//   de antes (3D direto na saida). Overlay (holofote/moldura/flash/
//   explosao/confete) vem na camada2d. Tempo visual (lenta/acelerado/
//   congelado) e deslize ja vem aplicados na amostragem do exportador.
// - --sem-2d (Pedido.sem_2d, comparacao justa com o JS): o comparar-motores
//   le so o canvas 3D do player (drawImage do #tela). Nesse canvas entram o
//   3D com o pos do palco e o PiP/tela dividida (renderPips desenha no
//   mesmo canvas), mas NAO entram o DOM (camada2d: legendas/rotulos/marca/
//   passos/escurecido do destacar/holofote/moldura/flash/confete) nem o
//   filtro/transformacao CSS do canvas (cinza/blur/zoom/tremor/giro: CSS
//   nao muda os pixels do canvas). Entao sem_2d desliga camada2d + canvas
//   CSS e MANTEM 3D+pos+PiP/dividida: os dois lados medem a mesma coisa.
// - transparente ordenado como o three: grupo (opaco, tampa de stencil,
//   transparente), renderOrder e distancia a camera (transparente de tras
//   p/ frente; opaco de frente p/ tras), desempate pela ordem dos nos.
// - V7.2 vidro (so "versao": 7; convencao em fn vidro_do_material):
//   transparente de verdade, nao esconde o que esta atras e nunca some.
//   Fresnel de Schlick (F0 do ior, 0,04 no vidro comum: de frente quase
//   so transparencia, rasante vira espelho), reflexo do ceu do domo pela
//   direcao refletida (sem domo: cor de fundo), brilho GGX do sol e das
//   pontuais, tinta pela cor do material. Saida pre-multiplicada (blend
//   One/OneMinusSrcAlpha): cor = corpo*base*(1-F) + ceu*F + brilho,
//   alfa = 1-(1-F)(1-base) — o que esta atras passa com (1-alfa). Nao
//   escreve profundidade (painel fino dupla face nao briga), nao projeta
//   sombra (o sol entra no comodo) e fica fora do G-buffer (GTAO/SSR do
//   pos.rs enxergam o que esta atras). Ordem de tras p/ frente: a mesma
//   dos transparentes (ordenar_desenhos). MeshPhysicalMaterial passa a
//   desenhar (como Standard); com transmission > 0 na V7 vira este vidro.
// Saida BMP 24 bits escrita a mao (sem crate nova: so wgpu/pollster).

use crate::json::Valor;
use crate::pos::{config_do_manifesto, ConfigPos, MarcosTempos, ParamsQuadro, Pos};
use crate::pacote::{
    multiplicar, Cena, Geometria, Instancias, Pacote, TIPO_GEOMETRIA, TIPO_INSTANCIAS,
    TIPO_TEXTURAS, TIPO_TRILHAS,
};
use std::collections::HashMap;
use std::time::Instant;

type Resultado<T> = Result<T, String>;

const ALINHAMENTO_UNIFORME: usize = 256;
const TAMANHO_UNIFORME: usize = 64 + 16 * 11; // modelo+cor+emissivo+flags+flags2+flags3+planoCorte+uvTransform+materialExtra+vento(2)+ponto
// V6.17: Points desenham este quadrado (2 triangulos, canto em [-0,5; 0,5])
// expandido na tela pelo vs_ponto; chave fora do registry de geometrias.
const GEO_QUADRADO_PONTO: usize = usize::MAX;
const MAX_PONTUAIS: usize = 4;

/// Intensidade do ambiente (scene.environmentIntensity do player) e
/// exposicao ACES (renderer.toneMappingExposure) da cena, do manifesto
/// (cenas[].ambiente.intensidadeAmbiente/exposicao, exportados por
/// tools/exportar-cena.mjs replicando engine/player.js: noite 0,07/0,72,
/// fundo de agua 0,22/0,88, resto 0,32/0,88). Pacote antigo sem os
/// campos: deriva do horario (noite ou nao), como o player estatico.
fn ambiente_da_cena(cena_manifesto: &Valor) -> (f64, f64) {
    let ambiente = cena_manifesto.get("ambiente");
    let noite = ambiente
        .and_then(|a| a.get("horario"))
        .and_then(|h| h.as_texto())
        == Some("noite");
    let numero_positivo = |chave: &str| {
        ambiente
            .and_then(|a| a.get(chave))
            .and_then(|v| v.as_numero())
            .filter(|v| v.is_finite() && *v >= 0.0)
    };
    (
        numero_positivo("intensidadeAmbiente").unwrap_or(if noite { 0.07 } else { 0.32 }),
        numero_positivo("exposicao")
            .filter(|v| *v > 0.0)
            .unwrap_or(if noite { 0.72 } else { 0.88 }),
    )
}

/// V7: [intensidadeAmbiente, exposicao, chao rgb] do quadro
/// (cenas[].ambienteDinamico, so em cena com horario em lista ou ciclo).
fn ambiente_dinamico_quadro(cena_manifesto: &Valor, ordem: usize) -> Option<[f64; 5]> {
    let quadro = cena_manifesto
        .get("ambienteDinamico")?
        .get("quadros")?
        .as_lista()?
        .get(ordem)?
        .as_lista()?;
    let mut valores = [0.0; 5];
    for (i, v) in valores.iter_mut().enumerate() {
        *v = quadro.get(i)?.as_numero().filter(|n| n.is_finite() && *n >= 0.0)?;
    }
    Some(valores)
}

// ---------- leitura de dados do pacote ----------

fn f32le(dados: &[u8], pos: usize) -> f32 {
    f32::from_le_bytes([dados[pos], dados[pos + 1], dados[pos + 2], dados[pos + 3]])
}
fn f64le(dados: &[u8], pos: usize) -> f64 {
    f64::from_le_bytes([
        dados[pos], dados[pos + 1], dados[pos + 2], dados[pos + 3],
        dados[pos + 4], dados[pos + 5], dados[pos + 6], dados[pos + 7],
    ])
}

struct EstadoNo<'a> {
    visivel: bool,
    projeta_sombra: bool, // castShadow do quadro (trilha ou base)
    geometria: Option<usize>,
    // etapa 12: emprestado da base quando nao ha trilha de material
    // (antes clonava o Vec de todo no, todo quadro)
    materiais: Option<std::borrow::Cow<'a, [usize]>>,
    instancias: Option<Instancias>,
}

fn estado_no<'a>(
    pacote: &Pacote,
    cena: &'a Cena,
    indice: usize,
    ordem: usize,
    prefixo_materiais: Option<&[u32]>,
) -> EstadoNo<'a> {
    let no = &cena.nos[indice];
    let mut estado = EstadoNo {
        visivel: no.visivel,
        projeta_sombra: no.projeta_sombra,
        geometria: no.geometria,
        materiais: no.materiais.as_deref().map(std::borrow::Cow::Borrowed),
        instancias: no.instancias.clone(),
    };
    let trilhas = pacote.dados_secao(TIPO_TRILHAS);
    if let Some(t) = cena.trilha_por_no.get(indice).copied().flatten().map(|ti| &cena.trilhas[ti]) {
        if ordem >= t.inicio_ordem {
            let k = ordem - t.inicio_ordem;
            if let Some((offset, quadros)) = t.visibilidade {
                if k < quadros {
                    estado.visivel = trilhas[offset + k] != 0;
                }
            }
            if let Some((offset, quadros)) = t.projeta_sombra {
                if k < quadros {
                    estado.projeta_sombra = trilhas[offset + k] != 0;
                }
            }
            if let Some((offset, quadros)) = t.geometrias {
                if k < quadros {
                    let idx = i32::from_le_bytes([
                        trilhas[offset + k * 4],
                        trilhas[offset + k * 4 + 1],
                        trilhas[offset + k * 4 + 2],
                        trilhas[offset + k * 4 + 3],
                    ]);
                    estado.geometria = if idx < 0 { None } else { Some(idx as usize) };
                }
            }
            if let Some((offset_contagens, offset_indices, quadros)) = t.materiais {
                if k < quadros {
                    // contagens u16 por quadro; indices u32 achatados na ordem
                    // inicio = soma das contagens anteriores (65535 =
                    // sem material, nao soma); prefixo precomputado uma
                    // vez por no (sem ele era O(quadros) por quadro)
                    let p = offset_contagens + k * 2;
                    let contagem_k = u16::from_le_bytes([trilhas[p], trilhas[p + 1]]);
                    let inicio = match prefixo_materiais {
                        Some(prefixo) => prefixo[k] as usize,
                        None => {
                            let mut soma = 0usize;
                            for q in 0..k {
                                let pq = offset_contagens + q * 2;
                                let contagem =
                                    u16::from_le_bytes([trilhas[pq], trilhas[pq + 1]]);
                                if contagem != 65535 {
                                    soma += contagem as usize;
                                }
                            }
                            soma
                        }
                    };
                    estado.materiais = if contagem_k == 65535 {
                        None
                    } else {
                        Some(std::borrow::Cow::Owned(
                            (0..contagem_k as usize)
                                .map(|j| {
                                    let p = offset_indices + (inicio + j) * 4;
                                    u32::from_le_bytes([
                                        trilhas[p], trilhas[p + 1], trilhas[p + 2], trilhas[p + 3],
                                    ]) as usize
                                })
                                .collect(),
                        ))
                    };
                }
            }
            for evento in &t.instancias_eventos {
                if evento.ordem <= ordem {
                    estado.instancias = Some(evento.instancias.clone());
                }
            }
        }
    }
    estado
}

fn fundo_nevoa_quadro(pacote: &Pacote, cena: &Cena, ordem: usize) -> [f64; 8] {
    let trilhas = pacote.dados_secao(TIPO_TRILHAS);
    let mut out = [f64::NAN; 8];
    for (i, v) in out.iter_mut().enumerate() {
        *v = f64le(trilhas, cena.fundo_nevoa.0 + ordem * 64 + i * 8);
    }
    out
}

fn luzes_quadro(pacote: &Pacote, cena: &Cena, ordem: usize) -> Vec<[f64; 16]> {
    let trilhas = pacote.dados_secao(TIPO_TRILHAS);
    (0..cena.luzes.2)
        .map(|l| {
            let mut out = [f64::NAN; 16];
            for (i, v) in out.iter_mut().enumerate() {
                *v = f64le(trilhas, cena.luzes.0 + (ordem * cena.luzes.2 + l) * 128 + i * 8);
            }
            out
        })
        .collect()
}

fn numero(v: Option<&Valor>) -> Option<f64> {
    v.and_then(|x| x.as_numero())
}
fn lista3(v: Option<&Valor>) -> Option<[f64; 3]> {
    let lista = v?.as_lista()?;
    if lista.len() < 3 {
        return None;
    }
    Some([
        lista[0].as_numero()?,
        lista[1].as_numero()?,
        lista[2].as_numero()?,
    ])
}
/// V6.1 buraco: 4 planos verticais com clipIntersection (normal ±x / ±z, lado
/// cortado n.p + c < 0) viram [x0, z0, x1, z1]; outro formato devolve None.
fn retangulo_buraco(planos: &[Valor]) -> Option<[f64; 4]> {
    if planos.len() != 4 {
        return None;
    }
    let (mut x0, mut z0, mut x1, mut z1) = (None, None, None, None);
    for p in planos {
        let [nx, ny, nz, c] = lista4(Some(p))?;
        match (nx.round() as i64, ny.abs() < 1e-9, nz.round() as i64) {
            (-1, true, 0) => x0 = Some(c),
            (1, true, 0) => x1 = Some(-c),
            (0, true, -1) => z0 = Some(c),
            (0, true, 1) => z1 = Some(-c),
            _ => return None,
        }
    }
    Some([x0?, z0?, x1?, z1?])
}

fn lista4(v: Option<&Valor>) -> Option<[f64; 4]> {
    let lista = v?.as_lista()?;
    if lista.len() < 4 {
        return None;
    }
    Some([
        lista[0].as_numero()?,
        lista[1].as_numero()?,
        lista[2].as_numero()?,
        lista[3].as_numero()?,
    ])
}

/// Lado mantido do plano de corte do three: normal.p + constante >= 0.
/// (O descarte em si e no shader; esta e a mesma conta, p/ teste.)
#[cfg(test)]
fn dentro_do_corte(plano: [f64; 4], ponto: [f64; 3]) -> bool {
    plano[0] * ponto[0] + plano[1] * ponto[1] + plano[2] * ponto[2] + plano[3] >= 0.0
}

/// Constantes de stencil do three -> wgpu (etapa 10, tampas de corte).
fn stencil_func_wgpu(v: i64) -> Option<wgpu::CompareFunction> {
    use wgpu::CompareFunction::*;
    Some(match v {
        512 => Never,
        513 => Less,
        514 => Equal,
        515 => LessEqual,
        516 => Greater,
        517 => NotEqual,
        518 => GreaterEqual,
        519 => Always,
        _ => return None,
    })
}

fn stencil_op_wgpu(v: i64) -> Option<wgpu::StencilOperation> {
    use wgpu::StencilOperation::*;
    Some(match v {
        0 => Zero,
        7680 => Keep,
        7681 => Replace,
        7682 => IncrementClamp,
        7683 => DecrementClamp,
        34055 => IncrementWrap,
        34056 => DecrementWrap,
        5386 => Invert,
        _ => return None,
    })
}

// ---------- geometria -> vertices intercalados ----------

struct MalhaGpu {
    vertices: wgpu::Buffer,
    indices: Option<wgpu::Buffer>,
}

fn atributo<'a>(geo: &'a Geometria, nome: &str) -> Option<&'a crate::pacote::Atributo> {
    geo.atributos.iter().find(|a| a.nome == nome)
}

/// Le um atributo vec3 como f32 (position cru f32; normal i8/127 ou cru;
/// cor u8/255 ou cru). Ausente -> None.
fn atributo_vec3(pacote: &Pacote, geo: &Geometria, nome: &str) -> Option<Vec<[f32; 3]>> {
    let a = atributo(geo, nome)?;
    if a.item_size < 3 {
        return None;
    }
    let dados = pacote.dados_secao(TIPO_GEOMETRIA);
    let mut out = Vec::with_capacity(a.count);
    for i in 0..a.count {
        let mut v = [0f32; 3];
        for (c, componente) in v.iter_mut().enumerate() {
            *componente = match a.codificacao.as_str() {
                "normal-i8" => dados[a.offset + i * a.item_size + c] as i8 as f32 / 127.0,
                "cor-u8" => dados[a.offset + i * a.item_size + c] as f32 / 255.0,
                _ => f32le(dados, a.offset + (i * a.item_size + c) * 4),
            };
        }
        out.push(v);
    }
    Some(out)
}

/// Le atributo vec4 cru de qualquer tipo numerico (skinIndex/skinWeight).
fn atributo_vec4(pacote: &Pacote, geo: &Geometria, nome: &str) -> Option<Vec<[f32; 4]>> {
    let a = atributo(geo, nome)?;
    if a.item_size < 4 {
        return None;
    }
    let dados = pacote.dados_secao(TIPO_GEOMETRIA);
    let bytes_item = match a.tipo_original.as_str() {
        "Float32Array" | "Uint32Array" | "Int32Array" => 4,
        "Uint16Array" | "Int16Array" => 2,
        "Uint8Array" | "Int8Array" | "Uint8ClampedArray" => 1,
        "Float64Array" => 8,
        _ => return None,
    };
    let mut out = Vec::with_capacity(a.count);
    for i in 0..a.count {
        let mut v = [0f32; 4];
        for (c, componente) in v.iter_mut().enumerate() {
            let pos = a.offset + (i * a.item_size + c) * bytes_item;
            *componente = match a.tipo_original.as_str() {
                "Float32Array" => f32le(dados, pos),
                "Float64Array" => f64le(dados, pos) as f32,
                "Uint32Array" => u32::from_le_bytes([dados[pos], dados[pos+1], dados[pos+2], dados[pos+3]]) as f32,
                "Int32Array" => i32::from_le_bytes([dados[pos], dados[pos+1], dados[pos+2], dados[pos+3]]) as f32,
                "Uint16Array" => u16::from_le_bytes([dados[pos], dados[pos+1]]) as f32,
                "Int16Array" => i16::from_le_bytes([dados[pos], dados[pos+1]]) as f32,
                "Int8Array" => dados[pos] as i8 as f32,
                _ => dados[pos] as f32,
            };
        }
        out.push(v);
    }
    Some(out)
}

/// Le atributo vec2 cru f32 (uv). Ausente -> None.
fn atributo_vec2(pacote: &Pacote, geo: &Geometria, nome: &str) -> Option<Vec<[f32; 2]>> {
    let a = atributo(geo, nome)?;
    if a.item_size < 2 || a.tipo_original != "Float32Array" {
        return None;
    }
    let dados = pacote.dados_secao(TIPO_GEOMETRIA);
    let mut out = Vec::with_capacity(a.count);
    for i in 0..a.count {
        out.push([
            f32le(dados, a.offset + (i * a.item_size) * 4),
            f32le(dados, a.offset + (i * a.item_size + 1) * 4),
        ]);
    }
    Some(out)
}

fn bytes_f32(valores: &[f32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(valores.len() * 4);
    for v in valores {
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

/// Ceu do domo V5 (uniforms meio, solDir, solCor, brilhoSol de fundos.js).
type CeuV5 = ([f64; 3], [f64; 3], [f64; 3], f64);

/// 3 vec4 finais do uniforme Fundo (meio, sol, sol_cor); sem o ceu V5,
/// meio.w = 0 e o SHADER_FUNDO faz o degrade antigo.
fn uniforme_ceu_v5(v5: &Option<CeuV5>) -> [f32; 12] {
    match v5 {
        Some((meio, sol, cor, brilho)) => [
            meio[0] as f32, meio[1] as f32, meio[2] as f32, 1.0,
            sol[0] as f32, sol[1] as f32, sol[2] as f32, *brilho as f32,
            cor[0] as f32, cor[1] as f32, cor[2] as f32, 0.0,
        ],
        None => [0.0; 12],
    }
}

fn criar_buffer(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    rotulo: &str,
    dados: &[u8],
    uso: wgpu::BufferUsages,
) -> wgpu::Buffer {
    let buffer = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some(rotulo),
        size: dados.len().max(4) as u64,
        usage: uso | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    if !dados.is_empty() {
        queue.write_buffer(&buffer, 0, dados);
    }
    buffer
}

/// Buffer de tamanho fixo reutilizado entre quadros: cria na primeira
/// vez, depois so write_buffer (a fila ordena escrita x submit, entao
/// quadros em voo nao se atropelam). Antes cada quadro criava buffer +
/// bind group novos p/ global/fundo/sombra/ossos/2D.
fn buffer_reutilizado(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    slot: &mut Option<wgpu::Buffer>,
    rotulo: &str,
    dados: &[u8],
    uso: wgpu::BufferUsages,
) -> wgpu::Buffer {
    match slot {
        Some(buffer) => {
            queue.write_buffer(buffer, 0, dados);
            buffer.clone()
        }
        None => {
            let buffer = criar_buffer(device, queue, rotulo, dados, uso);
            *slot = Some(buffer.clone());
            buffer
        }
    }
}

/// Idem p/ tamanho variavel (uniformes por desenho, vertices 2D): o
/// buffer so cresce (capacidade dobrada); devolve (buffer, recriou) p/
/// quem tem bind group apontando p/ ele saber que precisa refazer.
fn buffer_reutilizado_cresce(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    slot: &mut Option<(wgpu::Buffer, usize)>,
    rotulo: &str,
    dados: &[u8],
    uso: wgpu::BufferUsages,
) -> (wgpu::Buffer, bool) {
    let cabe = matches!(slot, Some((_, capacidade)) if *capacidade >= dados.len());
    if cabe {
        let buffer = slot.as_ref().unwrap().0.clone();
        if !dados.is_empty() {
            queue.write_buffer(&buffer, 0, dados);
        }
        return (buffer, false);
    }
    let capacidade = dados.len().max(4).next_power_of_two();
    let buffer = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some(rotulo),
        size: capacidade as u64,
        usage: uso | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    if !dados.is_empty() {
        queue.write_buffer(&buffer, 0, dados);
    }
    *slot = Some((buffer.clone(), capacidade));
    (buffer, true)
}

/// V6.18: [uTempo, uVentoForca, dirX, dirZ, uRajadaVel, uRajadaComp] do
/// quadro (cenas[].vento.quadros do exportador, so formula "v6"). None =
/// pacote sem vento V6 (antigo, V3-V5 ou cena sem planta): desenha parado.
fn vento_do_quadro(cena_manifesto: &Valor, ordem: usize) -> Option<[f64; 6]> {
    let vento = cena_manifesto.get("vento")?;
    if vento.get("formula").and_then(|f| f.as_texto()) != Some("v6") {
        return None;
    }
    let q = vento.get("quadros")?.as_lista()?.get(ordem)?.as_lista()?;
    let mut v = [0.0; 6];
    for (k, x) in v.iter_mut().enumerate() {
        *x = q.get(k)?.as_numero()?;
    }
    Some(v)
}

/// V6.18: os 2 vec4 de vento do PorDesenho. vento_a = (uRigidez, uTempo,
/// uVentoForca, uRajadaVel), vento_b = (dirX, dirZ, uRajadaComp, 0);
/// rigidez 0 (material sem vento ou quadro sem vento) = vs nao mexe.
fn uniforme_vento(rigidez: f64, quadro: Option<[f64; 6]>) -> [f32; 8] {
    match quadro {
        Some([t, forca, dx, dz, vel, comp]) if rigidez > 0.0 && comp > 0.0 => {
            [rigidez, t, forca, vel, dx, dz, comp, 0.0].map(|v| v as f32)
        }
        _ => [0.0; 8],
    }
}

/// V6.17: o quadrado do ponto no layout de vertice do pipeline principal
/// (posicao 3, normal 3, cor 3, skinIndex 4, skinWeight 4, uv 2), anti-
/// horario visto de frente; vs_ponto usa posicao.xy como canto.
fn vertices_quadrado_ponto() -> Vec<f32> {
    let mut v = Vec::with_capacity(6 * 19);
    for (x, y) in [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)] {
        v.extend_from_slice(&[x, y, 0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 1.0]);
        v.extend_from_slice(&[0.0; 8]);
        v.extend_from_slice(&[x + 0.5, y + 0.5]);
    }
    v
}

/// V6.17: uma instancia por ponto (matriz de translacao + cor), no
/// layout de instancias do pipeline (16 + 3 floats).
fn instancias_de_pontos(posicoes: &[[f32; 3]], cores: Option<&[[f32; 3]]>) -> Vec<f32> {
    let mut v = Vec::with_capacity(posicoes.len() * 19);
    for (k, p) in posicoes.iter().enumerate() {
        v.extend_from_slice(&[1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, p[0], p[1], p[2], 1.0]);
        v.extend_from_slice(cores.and_then(|c| c.get(k)).unwrap_or(&[1.0, 1.0, 1.0]));
    }
    v
}

fn subir_geometria(
    pacote: &Pacote,
    geo: &Geometria,
    device: &wgpu::Device,
    queue: &wgpu::Queue,
) -> Resultado<MalhaGpu> {
    let uvs = atributo_vec2(pacote, geo, "uv");
    let posicoes = atributo_vec3(pacote, geo, "position")
        .ok_or_else(|| format!("geometria {} sem position vec3", geo.hash))?;
    let normais = atributo_vec3(pacote, geo, "normal");
    let cores = atributo_vec3(pacote, geo, "color");
    let skin_indice = atributo_vec4(pacote, geo, "skinIndex");
    let skin_peso = atributo_vec4(pacote, geo, "skinWeight");
    let mut intercalado: Vec<f32> = Vec::with_capacity(posicoes.len() * 19);
    for (i, p) in posicoes.iter().enumerate() {
        intercalado.extend_from_slice(p);
        intercalado.extend_from_slice(
            normais
                .as_ref()
                .and_then(|n| n.get(i))
                .unwrap_or(&[0.0, 1.0, 0.0]),
        );
        intercalado.extend_from_slice(
            cores
                .as_ref()
                .and_then(|c| c.get(i))
                .unwrap_or(&[1.0, 1.0, 1.0]),
        );
        intercalado.extend_from_slice(
            skin_indice
                .as_ref()
                .and_then(|c| c.get(i))
                .unwrap_or(&[0.0, 0.0, 0.0, 0.0]),
        );
        intercalado.extend_from_slice(
            skin_peso
                .as_ref()
                .and_then(|c| c.get(i))
                .unwrap_or(&[0.0, 0.0, 0.0, 0.0]),
        );
        intercalado.extend_from_slice(
            uvs.as_ref().and_then(|c| c.get(i)).unwrap_or(&[0.0, 0.0]),
        );
    }
    let vertices = criar_buffer(
        device,
        queue,
        "vertices",
        &bytes_f32(&intercalado),
        wgpu::BufferUsages::VERTEX,
    );
    let indices = match geo.indice {
        Some((offset, tamanho, count)) => {
            let dados = pacote.dados_secao(TIPO_GEOMETRIA);
            let buffer = criar_buffer(
                device,
                queue,
                "indices",
                &dados[offset..offset + tamanho],
                wgpu::BufferUsages::INDEX,
            );
            let _ = count;
            Some(buffer)
        }
        None => None,
    };
    Ok(MalhaGpu { vertices, indices })
}

// ---------- matrizes ----------

fn multiplicar32(a: &[f32; 16], b: &[f32; 16]) -> [f32; 16] {
    let mut c = [0f32; 16];
    for col in 0..4 {
        for lin in 0..4 {
            c[col * 4 + lin] = a[lin] * b[col * 4]
                + a[4 + lin] * b[col * 4 + 1]
                + a[8 + lin] * b[col * 4 + 2]
                + a[12 + lin] * b[col * 4 + 3];
        }
    }
    c
}

const IDENTIDADE64: [f64; 16] = [
    1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0,
    0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0,
];

/// Matriz de osso do skinning: mundo da peca x inversa x ligacao;
/// peca escondida zera (some), como no skeleton.update() do kit.
fn matriz_osso(
    mundo_peca: &[f64; 16],
    inversa: &[f64; 16],
    ligacao: &[f64; 16],
    visivel: bool,
) -> [f64; 16] {
    if visivel {
        multiplicar(mundo_peca, &multiplicar(inversa, ligacao))
    } else {
        [0.0; 16]
    }
}

fn normalizar3(v: [f64; 3]) -> [f64; 3] {
    let n = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if n == 0.0 || !n.is_finite() {
        [0.0, 1.0, 0.0]
    } else {
        [v[0] / n, v[1] / n, v[2] / n]
    }
}

/// viewProj com a camera na origem: o shader recebe "mundo - camera_pos". Com o
/// cenario longe da origem (x=3000) e o near de 0,015 da V7, o erro de f32 de
/// z e w na matriz comum vira centimetros de profundidade (bone e cabelo
/// remendados); relativo a camera, o erro some (o three faz igual: modelView).
fn view_proj_relativa(camera: [f64; 7], aspecto: f64, near: f64, far: f64) -> [f32; 16] {
    let c = camera;
    view_proj([0.0, 0.0, 0.0, c[3] - c[0], c[4] - c[1], c[5] - c[2], c[6]], aspecto, near, far)
}

/// viewProj coluna-maior estilo wgpu (z em [0,1]), camera three (olha p/ alvo).
fn view_proj(camera: [f64; 7], aspecto: f64, near: f64, far: f64) -> [f32; 16] {
    let pos = [camera[0], camera[1], camera[2]];
    let alvo = [camera[3], camera[4], camera[5]];
    let fov_rad = camera[6].to_radians();
    let frente = normalizar3([alvo[0] - pos[0], alvo[1] - pos[1], alvo[2] - pos[2]]);
    // direita = normalizar(cross(frente, cima(0,1,0)))
    let direita = if frente[1].abs() > 0.999 {
        [1.0, 0.0, 0.0]
    } else {
        normalizar3([-frente[2], 0.0, frente[0]])
    };
    let cima = [
        direita[1] * frente[2] - direita[2] * frente[1],
        direita[2] * frente[0] - direita[0] * frente[2],
        direita[0] * frente[1] - direita[1] * frente[0],
    ];
    let ponto = |a: [f64; 3]| a[0] * pos[0] + a[1] * pos[1] + a[2] * pos[2];
    let view = [
        direita[0], cima[0], -frente[0], 0.0,
        direita[1], cima[1], -frente[1], 0.0,
        direita[2], cima[2], -frente[2], 0.0,
        -ponto(direita), -ponto(cima), ponto(frente), 1.0,
    ];
    let f = 1.0 / (fov_rad / 2.0).tan();
    let proj = [
        f / aspecto, 0.0, 0.0, 0.0,
        0.0, f, 0.0, 0.0,
        0.0, 0.0, far / (near - far), -1.0,
        0.0, 0.0, near * far / (near - far), 0.0,
    ];
    let view32: [f32; 16] = view.map(|v| v as f32);
    let proj32: [f32; 16] = proj.map(|v| v as f32);
    multiplicar32(&proj32, &view32)
}

/// Base ortonormal da camera (direita, cima, frente), como no view_proj.
fn base_camera(pos: [f64; 3], alvo: [f64; 3]) -> ([f64; 3], [f64; 3], [f64; 3]) {
    let frente = normalizar3([alvo[0] - pos[0], alvo[1] - pos[1], alvo[2] - pos[2]]);
    let direita = if frente[1].abs() > 0.999 {
        [1.0, 0.0, 0.0]
    } else {
        normalizar3([-frente[2], 0.0, frente[0]])
    };
    let cima = [
        direita[1] * frente[2] - direita[2] * frente[1],
        direita[2] * frente[0] - direita[0] * frente[2],
        direita[0] * frente[1] - direita[1] * frente[0],
    ];
    (direita, cima, frente)
}

/// viewProj ortografico da camera de sombra do sol (etapa 11): olha de
/// `pos` p/ `alvo`, caixa left/right/top/bottom + near/far do pacote
/// (mesmos numeros que o exportador poe em env.sun.shadow.camera).
fn view_proj_sombra(
    pos: [f64; 3],
    alvo: [f64; 3],
    caixa: [f64; 6], // left, right, top, bottom, near, far
) -> [f32; 16] {
    let (direita, cima, frente) = base_camera(pos, alvo);
    let ponto = |a: [f64; 3]| a[0] * pos[0] + a[1] * pos[1] + a[2] * pos[2];
    let view = [
        direita[0], cima[0], -frente[0], 0.0,
        direita[1], cima[1], -frente[1], 0.0,
        direita[2], cima[2], -frente[2], 0.0,
        -ponto(direita), -ponto(cima), ponto(frente), 1.0,
    ];
    let (l, r, t, b, perto, longe) = (caixa[0], caixa[1], caixa[2], caixa[3], caixa[4], caixa[5]);
    // ortografico wgpu (z em [0,1]), como o three projeta p/ o mapa
    let proj = [
        2.0 / (r - l), 0.0, 0.0, 0.0,
        0.0, 2.0 / (t - b), 0.0, 0.0,
        0.0, 0.0, 1.0 / (perto - longe), 0.0,
        -(r + l) / (r - l), -(t + b) / (t - b), perto / (perto - longe), 1.0,
    ];
    let view32: [f32; 16] = view.map(|v| v as f32);
    let proj32: [f32; 16] = proj.map(|v| v as f32);
    multiplicar32(&proj32, &view32)
}

// ---------- corte por frustum + assinatura da sombra ----------
// O three corta por frustum (frustumCulled, padrao ligado) na cena, no
// G-buffer do GTAO e no mapa de sombra; o Rust desenhava tudo em todo
// passe. Caixa local da geometria (posicoes do pacote, cacheada) ->
// uniao das instancias -> mundo; esfera da caixa contra os 6 planos do
// viewProj. Conservador: so corta quem esta inteiro fora (imagem igual).
// SkinnedMesh e frustumCulled=false do manifesto nunca cortam.

#[derive(Clone, Copy, Debug, PartialEq)]
struct Caixa {
    min: [f64; 3],
    max: [f64; 3],
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Esfera {
    centro: [f64; 3],
    raio: f64,
}

fn caixa_transformada(caixa: &Caixa, m: &[f64; 16]) -> Caixa {
    let mut min = [f64::INFINITY; 3];
    let mut max = [f64::NEG_INFINITY; 3];
    for bits in 0..8 {
        let canto = [
            if bits & 1 == 0 { caixa.min[0] } else { caixa.max[0] },
            if bits & 2 == 0 { caixa.min[1] } else { caixa.max[1] },
            if bits & 4 == 0 { caixa.min[2] } else { caixa.max[2] },
        ];
        for lin in 0..3 {
            let v = m[lin] * canto[0]
                + m[4 + lin] * canto[1]
                + m[8 + lin] * canto[2]
                + m[12 + lin];
            min[lin] = min[lin].min(v);
            max[lin] = max[lin].max(v);
        }
    }
    Caixa { min, max }
}

fn unir_caixas(a: Caixa, b: Caixa) -> Caixa {
    Caixa {
        min: [a.min[0].min(b.min[0]), a.min[1].min(b.min[1]), a.min[2].min(b.min[2])],
        max: [a.max[0].max(b.max[0]), a.max[1].max(b.max[1]), a.max[2].max(b.max[2])],
    }
}

fn esfera_da_caixa(caixa: &Caixa) -> Option<Esfera> {
    let centro = [
        (caixa.min[0] + caixa.max[0]) / 2.0,
        (caixa.min[1] + caixa.max[1]) / 2.0,
        (caixa.min[2] + caixa.max[2]) / 2.0,
    ];
    let metade = [
        (caixa.max[0] - caixa.min[0]) / 2.0,
        (caixa.max[1] - caixa.min[1]) / 2.0,
        (caixa.max[2] - caixa.min[2]) / 2.0,
    ];
    let raio = (metade[0] * metade[0] + metade[1] * metade[1] + metade[2] * metade[2]).sqrt();
    if centro.iter().all(|v| v.is_finite()) && raio.is_finite() {
        Some(Esfera { centro, raio })
    } else {
        None
    }
}

/// 6 planos do frustum (a,b,c,d normalizados, dentro = a.x+b.y+c.z+d>=0)
/// do viewProj coluna-maior com clip wgpu (-w<=x,y<=w, 0<=z<=w).
fn planos_frustum(vp: &[f32; 16]) -> [[f64; 4]; 6] {
    let linha = |i: usize| [vp[i] as f64, vp[4 + i] as f64, vp[8 + i] as f64, vp[12 + i] as f64];
    let (r0, r1, r2, r3) = (linha(0), linha(1), linha(2), linha(3));
    let soma = |a: [f64; 4], b: [f64; 4], sinal: f64| {
        let plano = [a[0] + sinal * b[0], a[1] + sinal * b[1], a[2] + sinal * b[2], a[3] + sinal * b[3]];
        let n = (plano[0] * plano[0] + plano[1] * plano[1] + plano[2] * plano[2]).sqrt();
        if n > 0.0 && n.is_finite() {
            [plano[0] / n, plano[1] / n, plano[2] / n, plano[3] / n]
        } else {
            [0.0, 0.0, 0.0, f64::INFINITY] // plano invalido: nunca corta
        }
    };
    [
        soma(r3, r0, 1.0),  // esquerda
        soma(r3, r0, -1.0), // direita
        soma(r3, r1, 1.0),  // baixo
        soma(r3, r1, -1.0), // cima
        soma(r2, [0.0; 4], 1.0), // perto (z>=0)
        soma(r3, r2, -1.0), // longe
    ]
}

fn esfera_fora_frustum(esfera: &Esfera, planos: &[[f64; 4]; 6]) -> bool {
    planos.iter().any(|plano| {
        plano[0] * esfera.centro[0]
            + plano[1] * esfera.centro[1]
            + plano[2] * esfera.centro[2]
            + plano[3]
            < -esfera.raio
    })
}

/// Mistura barata p/ a assinatura do mapa de sombra (splitmix64).
fn misturar_assinatura(h: u64, valor: u64) -> u64 {
    let mut z = h.wrapping_add(valor).wrapping_add(0x9e37_79b9_7f4a_7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

/// ACES do three na CPU (so p/ a cor de limpeza quando nao ha domo).
fn aces_cpu(cor: [f64; 3], exposicao: f64) -> [f64; 3] {
    let c = [
        cor[0] * exposicao / 0.6,
        cor[1] * exposicao / 0.6,
        cor[2] * exposicao / 0.6,
    ];
    // matrizes transpostas do chunk do three (coluna-maior no GLSL)
    let entrada = [
        0.59719 * c[0] + 0.35458 * c[1] + 0.04823 * c[2],
        0.07600 * c[0] + 0.90834 * c[1] + 0.01566 * c[2],
        0.02840 * c[0] + 0.13383 * c[1] + 0.83777 * c[2],
    ];
    let ajuste = entrada.map(|v| {
        (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)
    });
    [
        (1.60475 * ajuste[0] - 0.53108 * ajuste[1] - 0.07367 * ajuste[2]).clamp(0.0, 1.0),
        (-0.10208 * ajuste[0] + 1.10813 * ajuste[1] - 0.00605 * ajuste[2]).clamp(0.0, 1.0),
        (-0.00327 * ajuste[0] - 0.07276 * ajuste[1] + 1.07602 * ajuste[2]).clamp(0.0, 1.0),
    ]
}

fn linear_para_srgb(v: f64) -> f64 {
    let v = v.clamp(0.0, 1.0);
    if v <= 0.0031308 {
        v * 12.92
    } else {
        1.055 * v.powf(1.0 / 2.4) - 0.055
    }
}

/// V7.2 vidro: decide se o material (no no) vira vidro e devolve
/// (base, ior) — base = opacidade de frente (quanto o vidro tinge, a
/// transparencia vem do resto). So vale em pacote "versao": 7 (quem chama
/// confere). Convencao (JS -> tools/exportar-cena.mjs -> aqui):
/// 1. material com nome "vidro" ou "vidro_<algo>"/"vidro-<algo>" (o
///    "vidroV6" opaco das fachadas sem interior fica de fora);
/// 2. material.userData.vidro = true ou {opacidade, ior} (desc.vidro);
/// 3. Mesh com userData.vidro (no.userData.vidro), ou Mesh de nome
///    "vidro..." com material transparente;
/// 4. MeshPhysicalMaterial com transmission > 0 (o three refrata; aqui
///    vira vidro com base = 1 - 0,92 x transmission);
/// 5. automatico: o vidro do kit — MeshStandard transparente, opacity
///    <= 0,6, roughness <= 0,15, depthWrite false e sem mapa.
/// Base: vidro.opacidade, senao opacity (transparente < 1), senao 0,15;
/// limitada a [0,04; 0,85] (nunca some, nunca vira parede).
fn vidro_do_material(tipo: &str, desc: &Valor, no_vidro: bool, no_nome: &str) -> Option<(f64, f64)> {
    let transparente = desc.get("transparent").and_then(|v| v.as_bool()).unwrap_or(false);
    let opacidade = numero(desc.get("opacity")).unwrap_or(1.0);
    let transmissao = numero(desc.get("transmission")).unwrap_or(0.0).clamp(0.0, 1.0);
    let nome = desc.get("nome").and_then(|v| v.as_texto()).unwrap_or("").to_lowercase();
    let nome_no = no_nome.to_lowercase();
    let pedido = desc.get("vidro");
    let por_nome = nome == "vidro"
        || nome.starts_with("vidro_")
        || nome.starts_with("vidro-")
        || nome.starts_with("vidro ");
    let por_no = no_vidro
        || (transparente && nome_no.starts_with("vidro") && !nome_no.starts_with("vidrov6"));
    let fisico = tipo == "MeshPhysicalMaterial" && transmissao > 0.0;
    let automatico = tipo == "MeshStandardMaterial"
        && transparente
        && opacidade <= 0.6
        && numero(desc.get("roughness")).unwrap_or(1.0) <= 0.15
        && desc.get("depthWrite").and_then(|v| v.as_bool()) == Some(false)
        && desc.get("map").is_none();
    let pedido_ok = pedido.map(|v| v.as_bool() != Some(false)).unwrap_or(false);
    if !(por_nome || pedido_ok || por_no || fisico || automatico) {
        return None;
    }
    let base = pedido
        .and_then(|v| numero(v.get("opacidade")))
        .unwrap_or_else(|| {
            let opaca = if transparente && opacidade < 1.0 { opacidade } else { 1.0 };
            if transmissao > 0.0 {
                (1.0 - 0.92 * transmissao) * opaca
            } else if opaca < 1.0 {
                opaca
            } else {
                0.15
            }
        })
        .clamp(0.04, 0.85);
    let ior = pedido
        .and_then(|v| numero(v.get("ior")))
        .or_else(|| numero(desc.get("ior")))
        .unwrap_or(1.5)
        .clamp(1.0, 2.5);
    Some((base, ior))
}

/// V7.2 vidro no uniforme: ponto.w = ior*100 (inteiro) + base (fracao).
fn codificar_vidro(base: f64, ior: f64) -> f32 {
    ((ior * 100.0).round() + base.clamp(0.04, 0.85)) as f32
}

// ---------- shader ----------

const SHADER: &str = r#"
struct Global {
    view_proj: mat4x4<f32>,  // relativa: multiplica (mundo - camera_pos)
    luz_dir: vec4<f32>,      // xyz: direcao PARA a luz, w: intensidade
    luz_cor: vec4<f32>,
    ceu: vec4<f32>,          // hemisferio: cor do ceu * intensidade
    chao: vec4<f32>,         // hemisferio: cor do chao * intensidade
    nevoa_cor: vec4<f32>,    // rgb, w: near (negativo = sem nevoa)
    nevoa_extra: vec4<f32>,  // x: far
    camera_pos: vec4<f32>,
    sombra_vp: mat4x4<f32>,  // etapa 11: mundo -> clip da camera do sol
    sombra_extra: vec4<f32>, // x: ativa, y: bias, z: normalBias, w: texel (1/mapa)
    tela: vec4<f32>,         // x/y: largura/altura, z: exposicao, w: modo (0 linear p/ pos, 1 direto basica)
    ambiente: vec4<f32>,     // x: environmentIntensity, y: n. de pontuais
    pontos_pos: array<vec4<f32>, 4>, // xyz: posicao mundo, w: distancia (cutoff, 0 = sem)
    pontos_cor: array<vec4<f32>, 4>, // rgb: cor*intensidade, w: decay
    ceu_topo: vec4<f32>,      // V7.2 vidro: topo do domo (linear), w: forca do reflexo
    ceu_horizonte: vec4<f32>, // V7.2 vidro: horizonte do domo (ou fundo)
};
@group(0) @binding(0) var<uniform> g: Global;
@group(0) @binding(1) var mapa_sombra: texture_depth_2d;
@group(0) @binding(2) var amost_sombra: sampler_comparison;

struct PorDesenho {
    modelo: mat4x4<f32>,
    cor: vec4<f32>,       // rgb material, a opacidade
    emissivo: vec4<f32>,  // rgb emissivo*intensidade, w: 1 usa luz, 0 basico
    flags: vec4<f32>,     // x: vertexColors, y: fog, z: cor de instancia, w: skinning
    flags2: vec4<f32>,    // x: flatShading, y: corte (1 plano, 2 buraco), z: tem mapa, w: tem mapa emissivo
    flags3: vec4<f32>,    // x: alphaTest, y: toneMapped (ACES), z: recebe sombra, w: flipY do mapa
    plano_corte: vec4<f32>, // plano: xyz normal (mundo), w constante; buraco: x0, z0, x1, z1
    uv_transform: vec4<f32>, // xy: repeat, zw: offset (mapa difuso)
    material_extra: vec4<f32>, // x: roughness, y: metalness, z: envMapIntensity, w: side
    vento_a: vec4<f32>,      // V6.18 x: uRigidez (0 = sem vento), y: uTempo, z: uVentoForca, w: uRajadaVel
    vento_b: vec4<f32>,      // V6.18 xy: uVentoDir, z: uRajadaComp
    ponto: vec4<f32>,        // V6.17 x: 1 = Points, y: size (px), z: sizeAttenuation; w: V7.2 vidro (ior*100 inteiro + base)
};
@group(1) @binding(0) var<uniform> d: PorDesenho;
@group(2) @binding(0) var<storage, read> ossos: array<mat4x4<f32>>;
@group(3) @binding(0) var textura_mapa: texture_2d<f32>;
@group(3) @binding(1) var textura_emissivo: texture_2d<f32>;
@group(3) @binding(2) var amost_textura: sampler;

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
struct Saida {
    @builtin(position) clip: vec4<f32>,
    @location(0) normal_mundo: vec3<f32>,
    @location(1) cor: vec3<f32>,
    @location(2) pos_mundo: vec3<f32>,
    @location(3) uv: vec2<f32>,
    @location(4) pos_rel: vec3<f32>, // mundo - camera: derivadas sem erro de f32 longe da origem
};

// Normal p/ mundo como a normalMatrix do three: inversa-transposta da
// parte 3x3 (coatores/determinante). Multiplicar a normal direto pela
// matriz inclina errado sob escala nao uniforme. Determinante zero
// (matriz degenerada) volta p/ a transformacao direta, sem NaN novo.
fn normal_para_mundo(matriz: mat4x4<f32>, normal: vec3<f32>) -> vec3<f32> {
    let a = matriz[0].xyz;
    let b = matriz[1].xyz;
    let c = matriz[2].xyz;
    let bc = cross(b, c);
    let det = dot(a, bc);
    if (det == 0.0) { return (matriz * vec4<f32>(normal, 0.0)).xyz; }
    return (bc * normal.x + cross(c, a) * normal.y + cross(a, b) * normal.z) / det;
}

// V6.18 vento V6 das plantas: copia de GLSL_VENTO_V6 (engine/vegetacao.js,
// ventoV6). Deslocamento em metros no MUNDO para a planta com origem
// `base` (mundo) e vertice na altura hh. Para trocar a formula, troque
// esta funcao, GLSL_VENTO_V6 e ventoV6 (JS) juntos.
fn vento_v6(base: vec3<f32>, hh: f32) -> vec3<f32> {
    let t = d.vento_a.y;
    let dir = d.vento_b.xy;
    let lado = vec2<f32>(-dir.y, dir.x);
    let s = dot(base.xz, dir);
    let l = dot(base.xz, lado);
    let onda = 0.5 + 0.5 * sin(6.2831853 * (s - d.vento_a.w * t) / d.vento_b.z + 1.2 * sin(0.05 * l));
    let rajada = onda * onda;
    let fase = 0.31 * base.x + 0.23 * base.z;
    let balanco = sin(1.8 * t + fase) + 0.4 * sin(4.1 * t + 2.0 * fase);
    let k = d.vento_a.z * d.vento_a.x * hh * hh;
    let dv = dir * (k * (0.3 + rajada + 0.4 * balanco)) + lado * (k * 0.3 * cos(1.3 * t + fase));
    return vec3<f32>(dv.x, 0.0, dv.y);
}

// V6.17 Points do three (estrelas, neve): quadrado de `size` px voltado
// p/ a tela em volta do centro (gl_PointSize); sizeAttenuation divide
// por -z de vista (scale = altura/2). Centro fora do volume de corte
// some inteiro, como o ponto do GL. e.pos.xy = canto em [-0,5; 0,5].
fn vs_ponto(e: Entrada) -> Saida {
    let instancia = mat4x4<f32>(e.inst0, e.inst1, e.inst2, e.inst3);
    let centro = d.modelo * instancia * vec4<f32>(0.0, 0.0, 0.0, 1.0);
    var clip = g.view_proj * vec4<f32>(centro.xyz - g.camera_pos.xyz, 1.0);
    var s: Saida;
    if (clip.w <= 0.0 || abs(clip.x) > clip.w || abs(clip.y) > clip.w || clip.z < 0.0 || clip.z > clip.w) {
        s.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    } else {
        var lado = d.ponto.y;
        if (d.ponto.z > 0.5) { lado = lado * g.tela.y * 0.5 / clip.w; }
        clip.x += e.pos.x * lado * 2.0 / g.tela.x * clip.w;
        clip.y += e.pos.y * lado * 2.0 / g.tela.y * clip.w;
        s.clip = clip;
    }
    s.normal_mundo = vec3<f32>(0.0, 1.0, 0.0);
    var cor = d.cor.rgb;
    if (d.flags.z > 0.5) { cor = cor * e.cor_instancia; }
    s.cor = cor;
    s.pos_mundo = centro.xyz;
    s.pos_rel = centro.xyz - g.camera_pos.xyz;
    s.uv = vec2<f32>(0.0);
    return s;
}

@vertex
fn vs(e: Entrada) -> Saida {
    if (d.ponto.x > 0.5) { return vs_ponto(e); }
    let instancia = mat4x4<f32>(e.inst0, e.inst1, e.inst2, e.inst3);
    var pos_local = e.pos;
    var normal_local = e.normal;
    if (d.vento_a.x > 0.0) {
        // como o GLSL: mundo -> espaco da instancia (giro em y + escala):
        // M^-1 d = M^T d / escala^2; sem instancia, identidade = d direto
        let mi = mat3x3<f32>(instancia[0].xyz, instancia[1].xyz, instancia[2].xyz);
        let base = (d.modelo * instancia * vec4<f32>(0.0, 0.0, 0.0, 1.0)).xyz;
        pos_local += transpose(mi) * vento_v6(base, max(e.pos.y, 0.0)) / dot(mi[0], mi[0]);
    }
    if (d.flags.w > 0.5) {
        // skinning: soma ponderada das matrizes de osso (mundo da peca
        // original x inversa x ligacao, montadas na CPU; modelo = identidade)
        let m = ossos[u32(e.skin_indice.x)] * e.skin_peso.x
            + ossos[u32(e.skin_indice.y)] * e.skin_peso.y
            + ossos[u32(e.skin_indice.z)] * e.skin_peso.z
            + ossos[u32(e.skin_indice.w)] * e.skin_peso.w;
        pos_local = (m * vec4<f32>(e.pos, 1.0)).xyz;
        normal_local = (m * vec4<f32>(e.normal, 0.0)).xyz;
    }
    let mundo = d.modelo * instancia * vec4<f32>(pos_local, 1.0);
    var s: Saida;
    s.clip = g.view_proj * vec4<f32>(mundo.xyz - g.camera_pos.xyz, 1.0);
    s.normal_mundo = normal_para_mundo(d.modelo * instancia, normal_local);
    var cor = d.cor.rgb;
    if (d.flags.x > 0.5) { cor = cor * e.cor_vertice; }
    if (d.flags.z > 0.5) { cor = cor * e.cor_instancia; }
    s.cor = cor;
    s.pos_mundo = mundo.xyz;
    s.pos_rel = mundo.xyz - g.camera_pos.xyz;
    s.uv = e.uv;
    return s;
}

fn para_srgb(v: vec3<f32>) -> vec3<f32> {
    let baixo = v * 12.92;
    let alto = 1.055 * pow(max(v, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055;
    return select(alto, baixo, v <= vec3<f32>(0.0031308));
}

// ACES filmico do three (tonemapping_pars_fragment), exposicao do palco
fn aces(cor: vec3<f32>) -> vec3<f32> {
    var c = cor * (g.tela.z / 0.6);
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
    c = a / b;
    c = saida_mat * c;
    return clamp(c, vec3<f32>(0.0), vec3<f32>(1.0));
}

// saida: no composer (media/alta/maxima) o fragmento escreve linear HDR
// e o pos (pos.rs) faz ACES+sRGB+grade, como o OutputPass do palco —
// inclusive p/ material toneMapped=false, que no JS tambem passa pelo
// OutputPass. Na basica (sem composer) e direto: ACES se toneMapped,
// sRGB, sem grade. pos_tela fica p/ nao mudar a chamada.
fn saida_palco(cor_linear: vec3<f32>, tone_mapped: bool, pos_tela: vec2<f32>) -> vec3<f32> {
    if (g.tela.w < 0.5) { return cor_linear; }
    var cor = cor_linear;
    if (tone_mapped) { cor = aces(cor); }
    return para_srgb(cor);
}

// sombra direcional (etapa 11): PCF do three 0.187 no perfil alto —
// 5 amostras em disco de Vogel (raio 1 texel, shadowRadius padrao)
// giradas pelo interleaved gradient noise do pixel. O 3x3 antigo
// espalhava a borda p/ os cantos e engrossava a penumbra. pos_tela e
// a coordenada de framebuffer wgpu (y p/ baixo); o gl_FragCoord do
// three tem y p/ cima, dai a inversao antes do ruido.
fn fator_sombra(pos_mundo: vec3<f32>, n: vec3<f32>, pos_tela: vec2<f32>) -> f32 {
    if (g.sombra_extra.x < 0.5) { return 1.0; }
    let pos = pos_mundo + n * g.sombra_extra.z;
    let clip = g.sombra_vp * vec4<f32>(pos, 1.0);
    if (clip.w <= 0.0) { return 1.0; }
    let ndc = clip.xyz / clip.w;
    var uv = ndc.xy * 0.5 + 0.5;
    uv.y = 1.0 - uv.y;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || ndc.z < 0.0 || ndc.z > 1.0) {
        return 1.0; // fora do frustum do sol: sem sombra (como o three)
    }
    let profundidade = ndc.z + g.sombra_extra.y;
    let frag_gl = vec2<f32>(pos_tela.x, g.tela.y - pos_tela.y);
    let ruido = fract(52.9829189 * fract(dot(frag_gl, vec2<f32>(0.06711056, 0.00583715))));
    let phi = ruido * 6.283185307179586;
    // disco de Vogel girado por phi: offsets constantes rodados com um
    // cos/sin so (antes 5 cos + 5 sin por fragmento; mesma conta —
    // cos(theta+phi)/sin(theta+phi) expandidos, y invertido do wgpu)
    const VOGEL: array<vec2<f32>, 5> = array<vec2<f32>, 5>(
        vec2<f32>(0.3162278, 0.0000000),
        vec2<f32>(-0.4038736, 0.3699813),
        vec2<f32>(0.0618193, -0.7043993),
        vec2<f32>(0.5090565, 0.6639740),
        vec2<f32>(-0.9341812, -0.1652435),
    );
    let c = cos(phi);
    let s = sin(phi);
    var soma = 0.0;
    for (var i = 0; i < 5; i++) {
        let v = VOGEL[i];
        let desloca = vec2<f32>(v.x * c - v.y * s, -(v.x * s + v.y * c)) * g.sombra_extra.w;
        soma += textureSampleCompare(mapa_sombra, amost_sombra, uv + desloca, profundidade);
    }
    return soma * 0.2;
}

// Ambiente RoomEnvironment aproximado (sem PMREM): envColor difuso do
// PMREM e E/pi da sala do three 0.187, que depende do azimute — o
// painel emissivo forte fica em +z. A rampa so em y (1,45..1,70) punha
// 1,575 em toda parede lateral: na prova, parede lateral da cidade
// saia +15..+20 niveis clara no Rust e a frontal batia. Ajuste
// quadratico de E/pi calculado da geometria da sala (raycast analitico
// das paredes/caixas/paineis + luz pontual, 60 mil direcoes): eixos
// cima 1,655, baixo 0,536, +x 0,870, -x 0,699, +z 1,693, -z 0,656;
// o polinomio abaixo reproduz os eixos a +-0,1 (RMS 0,046 na esfera).
fn ambiente_aprox(dir: vec3<f32>) -> vec3<f32> {
    // dir ja vem unitaria dos dois usos (normal e reflexo normalizados)
    let d = dir;
    let valor = 1.0576
        + 0.0853 * d.x + 0.5592 * d.y + 0.5185 * d.z
        + 0.0542 * d.x * d.y - 0.0938 * d.x * d.z + 0.2849 * d.y * d.z
        - 0.1847 * (d.x * d.x - d.z * d.z)
        - 0.0057 * (3.0 * d.y * d.y - 1.0);
    return vec3<f32>(max(valor, 0.0));
}

// Especular GGX do MeshStandardMaterial (lights_physical_pars_fragment
// do three 0.187): F_Schlick, V_GGX_SmithCorrelated, D_GGX. cor_luz ja
// vem com intensidade/atenuacao/sombra; o dotNL entra aqui, como no
// RE_Direct_Physical (irradiance = dotNL * cor).
fn especular_ggx(
    n: vec3<f32>, vista: vec3<f32>, luz_dir: vec3<f32>, cor_luz: vec3<f32>,
    rugosidade: f32, metal: f32, albedo: vec3<f32>,
) -> vec3<f32> {
    let dot_nl = clamp(dot(n, luz_dir), 0.0, 1.0);
    if (dot_nl <= 0.0) { return vec3<f32>(0.0); }
    let dot_nv = clamp(dot(n, vista), 0.0, 1.0);
    let meio = normalize(luz_dir + vista);
    let dot_nh = clamp(dot(n, meio), 0.0, 1.0);
    let dot_vh = clamp(dot(vista, meio), 0.0, 1.0);
    let f0 = mix(vec3<f32>(0.04), albedo, metal);
    let f = f0 + (vec3<f32>(1.0) - f0)
        * exp2((-5.55473 * dot_vh - 6.98316) * dot_vh);
    let alfa = rugosidade * rugosidade;
    let a2 = alfa * alfa;
    let gv = dot_nl * sqrt(a2 + (1.0 - a2) * dot_nv * dot_nv);
    let gl = dot_nv * sqrt(a2 + (1.0 - a2) * dot_nl * dot_nl);
    let v = 0.5 / max(gv + gl, 1e-6);
    let d_denom = dot_nh * dot_nh * (a2 - 1.0) + 1.0;
    let d = 0.3183098861837907 * a2 / (d_denom * d_denom);
    return cor_luz * dot_nl * f * (v * d);
}

// V7.2 vidro: ceu refletido (mesmo degrade do domo; abaixo do horizonte
// o chao refletido, horizonte escurecido) — o env map do JS sem PMREM.
// Sem domo (interior/espaco, ceu_topo.w < 1): o comodo refletido vem do
// hemisferio (teto claro em cima, chao escuro embaixo) puxado p/ o fundo.
fn ceu_refletido(dir: vec3<f32>) -> vec3<f32> {
    let h = dir.y;
    let chao = mix(g.ceu_horizonte.rgb * 0.5, g.chao.rgb * 0.35, smoothstep(0.0, 0.5, -h));
    if (g.ceu_topo.w < 0.99) {
        let sala = mix(g.chao.rgb * 0.3, g.ceu.rgb * 0.45, smoothstep(-0.6, 0.8, h));
        return mix(sala, g.ceu_horizonte.rgb * 0.8, 0.35);
    }
    let alto = mix(g.ceu_horizonte.rgb, g.ceu_topo.rgb, pow(clamp(h, 0.0, 1.0), 0.5));
    return mix(chao, alto, smoothstep(-0.04, 0.02, h));
}

@fragment
fn fs(s: Saida, @builtin(front_facing) frente: bool) -> @location(0) vec4<f32> {
    // corte didatico (etapa 10): mantem o lado normal.p + constante >= 0
    if (d.flags2.y > 1.5) {
        // V6.1 buraco: descarta o que esta dentro do retangulo XZ (x0, z0, x1, z1)
        if (s.pos_mundo.x > d.plano_corte.x && s.pos_mundo.x < d.plano_corte.z && s.pos_mundo.z > d.plano_corte.y && s.pos_mundo.z < d.plano_corte.w) {
            discard;
        }
    } else if (d.flags2.y > 0.5 && dot(s.pos_mundo, d.plano_corte.xyz) + d.plano_corte.w < 0.0) {
        discard;
    }
    var cor = s.cor;
    var alfa = d.cor.a;
    if (d.flags2.z > 0.5) {
        // textura de canvas (etapa 11): repeat/offset do three + flipY
        var uv = s.uv * d.uv_transform.xy + d.uv_transform.zw;
        if (d.flags3.w > 0.5) { uv.y = 1.0 - uv.y; }
        let texel = textureSample(textura_mapa, amost_textura, uv);
        cor = cor * texel.rgb;
        alfa = alfa * texel.a;
    }
    if (alfa < d.flags3.x) { discard; }
    var emissivo = d.emissivo.rgb;
    if (d.flags2.w > 0.5) {
        var uv = s.uv * d.uv_transform.xy + d.uv_transform.zw;
        if (d.flags3.w > 0.5) { uv.y = 1.0 - uv.y; }
        emissivo = emissivo * textureSample(textura_emissivo, amost_textura, uv).rgb;
    }
    if (d.emissivo.w > 0.5) {
        let vista = normalize(g.camera_pos.xyz - s.pos_mundo);
        var n = normalize(s.normal_mundo);
        // side do three 0.187: BackSide (1) nega a normal no vertice
        // (FLIP_SIDED); DoubleSide (2) nega so na face de tras, e so na
        // normal suave — a flat vem das derivadas ja virada p/ o
        // observador (normal_fragment_begin nao aplica faceDirection
        // no ramo FLAT_SHADED). O offset de sombra usa a normal suave
        // com o flip do BackSide, sem flat nem DoubleSide
        // (shadowWorldNormal = transformedNormal).
        if (d.material_extra.w > 0.5 && d.material_extra.w < 1.5) { n = -n; }
        let n_sombra = n;
        if (d.flags2.x > 0.5) {
            // flatShading (etapa 9): normal da faceta por derivadas,
            // orientada p/ o observador como o cross(dFdx, dFdy) do
            // three em espaco de vista. Derivada degenerada = suave.
            let faceta = cross(dpdx(s.pos_rel), dpdy(s.pos_rel));
            let tam = length(faceta);
            if (tam > 0.0) {
                var nf = faceta / tam;
                if (dot(nf, vista) < 0.0) { nf = -nf; }
                n = nf;
            }
        } else if (d.material_extra.w > 1.5 && !frente) {
            n = -n;
        }
        // Modo fisico do three 0.187 (MeshStandardMaterial): o difuso e
        // Lambert, albedo * RECIPROCAL_PI * irradiancia (BRDF_Lambert).
        // Sem o /pi o HDR saia 3,14x forte demais (imagem lavada).
        let rugosidade = clamp(d.material_extra.x, 0.045, 1.0);
        let metal = clamp(d.material_extra.y, 0.0, 1.0);
        let difuso = cor * (1.0 - metal);
        var irradiancia = mix(g.chao.rgb, g.ceu.rgb, n.y * 0.5 + 0.5);
        var especular = vec3<f32>(0.0);
        // sol (direcional): irradiancia = cor*intensidade*dotNL*sombra
        let dot_sol = max(dot(n, g.luz_dir.xyz), 0.0);
        var sombra = 1.0;
        // PCF (5 amostras Vogel) so com o sol de frente: de costas o
        // difuso zera e o GGX retorna 0, a sombra nao entra em nada
        if (d.flags3.z > 0.5 && dot_sol > 0.0) {
            sombra = fator_sombra(s.pos_mundo, n_sombra, s.clip.xy);
        }
        let cor_sol = g.luz_cor.rgb * g.luz_dir.w * sombra;
        irradiancia += cor_sol * dot_sol;
        especular += especular_ggx(n, vista, g.luz_dir.xyz, cor_sol, rugosidade, metal, cor);
        // pontuais: atenuacao do three (getDistanceAttenuation)
        for (var i = 0; i < 4; i++) {
            if (f32(i) >= g.ambiente.y) { break; }
            let vetor = g.pontos_pos[i].xyz - s.pos_mundo;
            let dist = length(vetor);
            if (dist <= 0.0) { continue; }
            let luz_dir = vetor / dist;
            // decay do three e 2 (padrao fisico): quadrado direto em
            // vez de pow por pontual/fragmento; outro decay usa o pow
            var atenuacao = 1.0 / max(dist * dist, 0.01);
            if (g.pontos_cor[i].w != 2.0) {
                atenuacao = 1.0 / max(pow(dist, g.pontos_cor[i].w), 0.01);
            }
            let corte = g.pontos_pos[i].w;
            if (corte > 0.0) {
                let razao = dist / corte;
                let razao2 = razao * razao;
                let q = clamp(1.0 - razao2 * razao2, 0.0, 1.0);
                atenuacao *= q * q;
            }
            let cor_ponto = g.pontos_cor[i].rgb * atenuacao;
            irradiancia += cor_ponto * max(dot(n, luz_dir), 0.0);
            especular += especular_ggx(n, vista, luz_dir, cor_ponto, rugosidade, metal, cor);
        }
        // ambiente (IBL difuso): no three, getIBLIrradiance devolve
        // PI * envColor * intensidade e o BRDF_Lambert divide por PI —
        // sobra envColor * environmentIntensity * envMapIntensity.
        let intensidade_ambiente = g.ambiente.x * d.material_extra.z;
        let ambiente_difuso = ambiente_aprox(n) * intensidade_ambiente;
        // IBL especular aproximado (sem PMREM/LUT): reflexo do ambiente
        // pesado pelo F0 e pela rugosidade, como o RE_IndirectSpecular.
        let reflexo = reflect(-vista, n);
        let f0 = mix(vec3<f32>(0.04), cor, metal);
        let especular_ambiente = ambiente_aprox(reflexo) * intensidade_ambiente
            * (f0 * (1.0 - rugosidade * 0.75) + vec3<f32>(0.01 * (1.0 - rugosidade)));
        if (d.ponto.w > 0.0) {
            // V7.2 vidro (ver cabecalho): saida pre-multiplicada
            let ior = floor(d.ponto.w) * 0.01;
            let base = fract(d.ponto.w);
            let raiz_f0 = (ior - 1.0) / (ior + 1.0);
            // F0 fisico (0,04 no ior 1,5) com piso de 0,08: o vidro do kit
            // e de desenho e precisa se ler como vidro mesmo de frente
            let f0 = clamp(raiz_f0 * raiz_f0 * 2.0, 0.08, 0.3);
            let dot_nv = clamp(abs(dot(n, vista)), 0.0, 1.0);
            let fresnel = f0 + (1.0 - f0) * pow(1.0 - dot_nv, 5.0);
            // tinta: vidro nao espalha luz como parede (sem o sol direto no
            // corpo, senao vira vidro leitoso); so o ambiente com a cor
            let hemisferio = mix(g.chao.rgb, g.ceu.rgb, n.y * 0.5 + 0.5);
            let corpo = cor * (hemisferio * 0.3183098861837907 + ambiente_difuso) * 0.85 + emissivo;
            // faixas de brilho do vidro de desenho (reflexo estilizado): so
            // em painel plano (a normal suave nao varia), andam com a vista
            let n_suave = normalize(s.normal_mundo);
            let plano = 1.0 - smoothstep(0.0, 0.08, length(fwidth(n_suave)));
            let u_faixa = dot(reflexo, vec3<f32>(0.45, 0.75, 0.3)) * 1.6
                + dot(s.pos_mundo, vec3<f32>(0.55, 0.45, 0.5)) * 0.8;
            let f_faixa = fract(u_faixa);
            let faixa = (1.0 - smoothstep(0.0, 0.07, abs(f_faixa - 0.3))) * 0.8
                + (1.0 - smoothstep(0.0, 0.03, abs(f_faixa - 0.43))) * 0.55;
            let brilho_faixa = faixa * plano * 0.22 * (1.0 - fresnel);
            let ceu_vidro = ceu_refletido(reflexo) * g.ceu_topo.w;
            let luz_ceu = max(dot(g.ceu_horizonte.rgb, vec3<f32>(0.333)), 0.05);
            var rgb = corpo * base * (1.0 - fresnel) + ceu_vidro * fresnel + especular
                + vec3<f32>(luz_ceu) * brilho_faixa;
            let a = clamp(1.0 - (1.0 - fresnel) * (1.0 - base) * (1.0 - brilho_faixa), 0.0, 0.98);
            if (d.flags.y > 0.5 && g.nevoa_cor.w >= 0.0) {
                let dist = distance(s.pos_mundo, g.camera_pos.xyz);
                let fator = smoothstep(g.nevoa_cor.w, max(g.nevoa_extra.x, g.nevoa_cor.w + 0.001), dist);
                rgb = mix(rgb, g.nevoa_cor.rgb * a, fator);
            }
            if (g.tela.w < 0.5) { return vec4<f32>(rgb, a); }
            // basica (saida direta): tom no valor nao multiplicado
            return vec4<f32>(saida_palco(rgb / max(a, 0.001), d.flags3.y > 0.5, s.clip.xy) * a, a);
        }
        cor = difuso * (irradiancia * 0.3183098861837907 + ambiente_difuso)
            + especular + especular_ambiente + emissivo;
    } else {
        cor = cor + emissivo;
    }
    if (d.flags.y > 0.5 && g.nevoa_cor.w >= 0.0) {
        // fog_fragment do three: smoothstep(near, far, profundidade)
        let dist = distance(s.pos_mundo, g.camera_pos.xyz);
        let fator = smoothstep(g.nevoa_cor.w, max(g.nevoa_extra.x, g.nevoa_cor.w + 0.001), dist);
        cor = mix(cor, g.nevoa_cor.rgb, fator);
    }
    return vec4<f32>(saida_palco(cor, d.flags3.y > 0.5, s.clip.xy), alfa);
}
"#;

// Ceu do domo (etapa 11): degrade horizonte -> topo por direcao do raio,
// mesma conta do ShaderMaterial de fundos.js (h = clamp(dir.y), pow 0,5),
// com a saida do palco (ACES + sRGB + grade). Ceu V5 (uniforms meio/solDir/
// solCor/brilhoSol, FRAG_CEU_V5 de fundos.js): 3 paradas, faixa de nevoa e
// halo do sol; sem eles (V1-V4) meio.w = 0 e a conta e a antiga.
const SHADER_FUNDO: &str = r#"
struct Fundo {
    direita: vec4<f32>,   // xyz: direita da camera, w: aspecto
    cima: vec4<f32>,      // xyz: cima da camera, w: tan(fov/2)
    frente: vec4<f32>,    // xyz: frente da camera
    topo: vec4<f32>,
    horizonte: vec4<f32>,
    tela: vec4<f32>,      // x/y: largura/altura, z: exposicao, w: modo (0 linear, 1 direto)
    meio: vec4<f32>,      // ceu V5: xyz meio, w: 1 liga
    sol: vec4<f32>,       // ceu V5: xyz direcao do sol, w: brilho do halo
    sol_cor: vec4<f32>,   // ceu V5: xyz cor do halo
};
@group(0) @binding(0) var<uniform> f: Fundo;

struct SaidaFundo {
    @builtin(position) clip: vec4<f32>,
    @location(0) ndc: vec2<f32>,
};

@vertex
fn vs_fundo(@builtin(vertex_index) indice: u32) -> SaidaFundo {
    var s: SaidaFundo;
    let x = f32(i32(indice & 1u) * 4 - 1);
    let y = f32(i32(indice >> 1u) * 4 - 1);
    s.clip = vec4<f32>(x, y, 1.0, 1.0);
    s.ndc = vec2<f32>(x, y);
    return s;
}

fn para_srgb(v: vec3<f32>) -> vec3<f32> {
    let baixo = v * 12.92;
    let alto = 1.055 * pow(max(v, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055;
    return select(alto, baixo, v <= vec3<f32>(0.0031308));
}

fn aces(cor: vec3<f32>) -> vec3<f32> {
    var c = cor * (f.tela.z / 0.6);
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

@fragment
fn fs_fundo(s: SaidaFundo) -> @location(0) vec4<f32> {
    let dir = normalize(
        f.frente.xyz
        + f.direita.xyz * (s.ndc.x * f.cima.w * f.direita.w)
        + f.cima.xyz * (s.ndc.y * f.cima.w)
    );
    let h = clamp(dir.y, 0.0, 1.0);
    var cor = mix(f.horizonte.rgb, f.topo.rgb, pow(h, 0.5));
    if (f.meio.w > 0.5) {
        let u = sqrt(h);
        cor = (1.0 - u) * (1.0 - u) * f.horizonte.rgb + 2.0 * u * (1.0 - u) * f.meio.rgb + u * u * f.topo.rgb;
        cor = mix(cor, min(f.horizonte.rgb * 1.15 + vec3<f32>(0.03), vec3<f32>(1.0)), (1.0 - smoothstep(0.0, 0.08, h)) * 0.6);
        let s = max(dot(dir, f.sol.xyz), 0.0);
        cor += f.sol_cor.rgb * f.sol.w * (0.35 * pow(s, 6.0) + 0.6 * pow(s, 48.0));
    }
    if (f.tela.w > 0.5) { cor = para_srgb(aces(cor)); }
    return vec4<f32>(cor, 1.0);
}
"#;

// Passe de sombra (etapa 11): profundidade do ponto de vista do sol.
// Reaproveita modelo/instancias/ossos do desenho; descarta o lado cortado
// (como o material de profundidade do three com clipping local).
const SHADER_SOMBRA: &str = r#"
struct SombraGlobal {
    view_proj: mat4x4<f32>,
};
@group(0) @binding(0) var<uniform> g: SombraGlobal;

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
struct Saida {
    @builtin(position) clip: vec4<f32>,
    @location(0) pos_mundo: vec3<f32>,
};

@vertex
fn vs_sombra(e: Entrada) -> Saida {
    let instancia = mat4x4<f32>(e.inst0, e.inst1, e.inst2, e.inst3);
    var pos_local = e.pos;
    if (d.flags.w > 0.5) {
        let m = ossos[u32(e.skin_indice.x)] * e.skin_peso.x
            + ossos[u32(e.skin_indice.y)] * e.skin_peso.y
            + ossos[u32(e.skin_indice.z)] * e.skin_peso.z
            + ossos[u32(e.skin_indice.w)] * e.skin_peso.w;
        pos_local = (m * vec4<f32>(e.pos, 1.0)).xyz;
    }
    let mundo = d.modelo * instancia * vec4<f32>(pos_local, 1.0);
    var s: Saida;
    s.clip = g.view_proj * mundo;
    s.pos_mundo = mundo.xyz;
    return s;
}

@fragment
fn fs_sombra(s: Saida) {
    if (d.flags2.y > 1.5) {
        // V6.1 buraco: descarta o que esta dentro do retangulo XZ (x0, z0, x1, z1)
        if (s.pos_mundo.x > d.plano_corte.x && s.pos_mundo.x < d.plano_corte.z && s.pos_mundo.z > d.plano_corte.y && s.pos_mundo.z < d.plano_corte.w) {
            discard;
        }
    } else if (d.flags2.y > 0.5 && dot(s.pos_mundo, d.plano_corte.xyz) + d.plano_corte.w < 0.0) {
        discard;
    }
}
"#;

// Camada 2D (legendas/rotulos/textos): quad texturizado por cima do 3D.
// Vertice: posicao NDC (2), uv (2), cor RGBA (4). A textura vem do layout
// de textura existente (binding 0 = sprite, 1 = branca, 2 = amostragem);
// sprite amostrado cru (Rgba8Unorm, sem conversao sRGB) p/ compor igual ao
// DOM sobre o quadro ja em sRGB.
const SHADER_2D: &str = r#"
@group(0) @binding(0) var textura_sprite: texture_2d<f32>;
@group(0) @binding(1) var textura_branca_2d: texture_2d<f32>;
@group(0) @binding(2) var amostragem_2d: sampler;

struct Entrada2d {
    @location(0) pos: vec2<f32>,
    @location(1) uv: vec2<f32>,
    @location(2) cor: vec4<f32>,
};
struct Saida2d {
    @builtin(position) clip: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) cor: vec4<f32>,
};

@vertex
fn vs_2d(e: Entrada2d) -> Saida2d {
    var s: Saida2d;
    s.clip = vec4<f32>(e.pos, 0.0, 1.0);
    s.uv = e.uv;
    s.cor = e.cor;
    return s;
}

@fragment
fn fs_2d(s: Saida2d) -> @location(0) vec4<f32> {
    return textureSample(textura_sprite, amostragem_2d, s.uv) * s.cor;
}
"#;


// Composicao de efeitos (engine/efeitos.js): quad de lupa/janela/tela
// dividida (modo 0: amostra o alvo do PiP, mascara circular da lupa como
// o PIP_FS do JS) e filtro/transformacao do canvas (modo 1: desfaz
// translate/rotate/scale do CSS ao redor do centro, blur gaussiano,
// grayscale+contrast do filter; fora do canvas = preto do palco).
// Grupo 0 = layout de textura existente; grupo 1 = uniforme (layout fundo).
const SHADER_EFEITOS: &str = r#"
@group(0) @binding(0) var textura_efeito: texture_2d<f32>;
@group(0) @binding(1) var textura_branca_efeito: texture_2d<f32>;
@group(0) @binding(2) var amostragem_efeito: sampler;

struct Efeitos {
    params: vec4<f32>,    // x: cinza, y: blur px, z: alfa, w: circulo
    transform: vec4<f32>, // x: zoom, y: rot rad, z: tx px, w: ty px
    tela: vec4<f32>,      // x/y: largura/altura da saida, z: modo, w: exposicao ACES
};
@group(1) @binding(0) var<uniform> ef: Efeitos;

struct EntradaEf {
    @location(0) pos: vec2<f32>,
    @location(1) uv: vec2<f32>,
    @location(2) cor: vec4<f32>,
};
struct SaidaEf {
    @builtin(position) clip: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) cor: vec4<f32>,
};

@vertex
fn vs_efeitos(e: EntradaEf) -> SaidaEf {
    var s: SaidaEf;
    s.clip = vec4<f32>(e.pos, 0.0, 1.0);
    s.uv = e.uv;
    s.cor = e.cor;
    return s;
}

fn para_srgb_ef(v: vec3<f32>) -> vec3<f32> {
    let baixo = v * 12.92;
    let alto = 1.055 * pow(max(v, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055;
    return select(alto, baixo, v <= vec3<f32>(0.0031308));
}

fn aces_ef(cor: vec3<f32>) -> vec3<f32> {
    var c = cor * (ef.tela.w / 0.6);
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

fn amostra_canvas(px: vec2<f32>) -> vec4<f32> {
    if (px.x < 0.0 || px.y < 0.0 || px.x > ef.tela.x || px.y > ef.tela.y) {
        return vec4<f32>(0.0, 0.0, 0.0, 1.0);
    }
    return textureSample(textura_efeito, amostragem_efeito, px / ef.tela.xy);
}

@fragment
fn fs_efeitos(s: SaidaEf) -> @location(0) vec4<f32> {
    if (ef.tela.z < 0.5 || ef.tela.z > 1.5) {
        // PiP: alfa do quad x mascara circular da lupa (PIP_FS do JS);
        // modo 2 = alvo HDR linear do composer: ACES+sRGB aqui (o PiP do
        // JS nao passa pelo composer/grade, so pelo tonemapping do quad)
        var c = textureSample(textura_efeito, amostragem_efeito, s.uv);
        if (ef.tela.z > 1.5) { c = vec4<f32>(para_srgb_ef(aces_ef(c.rgb)), c.a); }
        c *= s.cor;
        if (ef.params.w > 0.5) {
            let d = distance(s.uv, vec2<f32>(0.5));
            c.a *= 1.0 - smoothstep(0.49, 0.5, d);
        }
        return c;
    }
    // canvas: pixel de saida -> pixel do canvas (inverso do CSS)
    let centro = ef.tela.xy * 0.5;
    var p = s.clip.xy - centro - ef.transform.zw;
    let cos_r = cos(-ef.transform.y);
    let sen_r = sin(-ef.transform.y);
    p = vec2<f32>(p.x * cos_r - p.y * sen_r, p.x * sen_r + p.y * cos_r);
    p = p / max(ef.transform.x, 0.0001) + centro;
    var cor = vec4<f32>(0.0);
    if (ef.params.y > 0.05) {
        // blur(px) do CSS: gaussiana sigma=px; grade 9x9 com passo sigma/2
        let sigma = ef.params.y;
        var soma_pesos = 0.0;
        for (var dy = -4; dy <= 4; dy++) {
            for (var dx = -4; dx <= 4; dx++) {
                let desloca = vec2<f32>(f32(dx), f32(dy)) * (sigma * 0.5);
                let peso = exp(-dot(desloca, desloca) / (2.0 * sigma * sigma));
                cor += amostra_canvas(p + desloca) * peso;
                soma_pesos += peso;
            }
        }
        cor /= soma_pesos;
    } else {
        cor = amostra_canvas(p);
    }
    if (ef.params.x > 0.001) {
        // grayscale(a) + contrast(1+0.15a) do filter CSS, nesta ordem
        let a = ef.params.x;
        let m = mat3x3<f32>(
            vec3<f32>(0.2126 + 0.7874 * (1.0 - a), 0.2126 - 0.2126 * (1.0 - a), 0.2126 - 0.2126 * (1.0 - a)),
            vec3<f32>(0.7152 - 0.7152 * (1.0 - a), 0.7152 + 0.2848 * (1.0 - a), 0.7152 - 0.7152 * (1.0 - a)),
            vec3<f32>(0.0722 - 0.0722 * (1.0 - a), 0.0722 - 0.0722 * (1.0 - a), 0.0722 + 0.9278 * (1.0 - a)),
        );
        cor = vec4<f32>(m * cor.rgb, cor.a);
        cor = vec4<f32>((cor.rgb - 0.5) * (1.0 + 0.15 * a) + 0.5, cor.a);
    }
    return vec4<f32>(cor.rgb, 1.0);
}
"#;

// Ordenacao de desenho como o three (painterSortStable/reversePainterSortStable):
// grupo (0 opaco, 1 tampa de stencil, 2 transparente), groupOrder (o
// renderOrder do Group ancestral mais perto), renderOrder e, no opaco,
// o material; por fim a profundidade do centro da geometria ao longo
// da frente da camera (o z de clip do three, monotono nela) —
// transparente de tras p/ frente (longe primeiro, p/ o blend compor
// certo), opaco de frente p/ tras; tampa mantem a ordem dos nos.
// Desempate final: ordem original (estavel).
fn ordenar_desenhos(chaves: &[(u8, i64, i64, usize, f64)], ordem: &mut [usize]) {
    ordem.sort_by(|&a, &b| {
        let (ga, gga, ra, ma, da) = chaves[a];
        let (gb, ggb, rb, mb, db) = chaves[b];
        ga.cmp(&gb)
            .then_with(|| gga.cmp(&ggb))
            .then_with(|| ra.cmp(&rb))
            .then_with(|| match ga {
                0 => ma.cmp(&mb),
                _ => std::cmp::Ordering::Equal,
            })
            .then_with(|| match ga {
                2 => db.total_cmp(&da),
                0 => da.total_cmp(&db),
                _ => std::cmp::Ordering::Equal,
            })
            .then_with(|| a.cmp(&b))
    });
}

/// semAO efetivo por no: o palco esconde o objeto com userData.semAO
/// no G-buffer do GTAO, e esconder um Group esconde a subarvore toda.
/// O manifesto marca o grupo (ex.: cenario:descarga) e os descendentes
/// vem sem a marca — herdar dos ancestrais, senao vaso/caixa/pecas
/// entram no G-buffer do Rust e ocluem o chao em volta. Pais vem
/// antes dos filhos na lista de nos (mesma ordem do visivel_efetivo);
/// pai fora da lista ou depois do filho nao herda (nunca panic).
fn sem_ao_efetivo(proprios: &[bool], pais: &[i64]) -> Vec<bool> {
    let mut efetivo = vec![false; proprios.len()];
    for i in 0..proprios.len() {
        let pai = pais.get(i).copied().unwrap_or(-1);
        let herdado = pai >= 0 && (pai as usize) < i && efetivo[pai as usize];
        efetivo[i] = proprios[i] || herdado;
    }
    efetivo
}

// ---------- camada 2D do manifesto (cenas[].camada2d) ----------

struct Elemento2d {
    textura: Option<String>, // hash do sprite; None = textura branca
    vertices: Vec<[f32; 8]>, // pos NDC(2) + uv(2) + cor RGBA(4)
}

fn cor_elemento_2d(el: &Valor, opacidade: f64) -> [f32; 4] {
    let cor = el.get("cor").and_then(|c| c.as_lista());
    let componente = |i: usize, padrao: f64| {
        cor.and_then(|c| c.get(i))
            .and_then(|v| v.as_numero())
            .unwrap_or(padrao)
    };
    [
        componente(0, 1.0) as f32,
        componente(1, 1.0) as f32,
        componente(2, 1.0) as f32,
        (componente(3, 1.0) * opacidade) as f32,
    ]
}

/// Elementos 2D do quadro (ordem) ja virados em triangulos NDC no tamanho
/// de saida. Pacote antigo sem camada2d (ou quadro sem elementos) = vazio.
/// Elemento malformado e pulado (nunca panic): o conferidor JS valida o
/// formato; aqui so nao desenha o que nao da p/ ler.
/// Indice do estado 2D deduplicado do quadro (chave do cache de
/// elementos: estados repetem entre quadros, ex. legenda parada).
fn estado_2d(cena_manifesto: &Valor, ordem: usize) -> Option<usize> {
    cena_manifesto
        .get("camada2d")?
        .get("quadros")?
        .as_lista()?
        .get(ordem)?
        .as_usize()
}

fn elementos_2d(
    cena_manifesto: &Valor,
    ordem: usize,
    largura_saida: u32,
    altura_saida: u32,
) -> Vec<Elemento2d> {
    let Some(camada) = cena_manifesto.get("camada2d") else {
        return Vec::new();
    };
    let larg_ref = numero(camada.get("largura")).unwrap_or(1080.0);
    let alt_ref = numero(camada.get("altura")).unwrap_or(1920.0);
    if larg_ref <= 0.0 || alt_ref <= 0.0 {
        return Vec::new();
    }
    let sx = largura_saida as f64 / larg_ref;
    let sy = altura_saida as f64 / alt_ref;
    let Some(quadros) = camada.get("quadros").and_then(|q| q.as_lista()) else {
        return Vec::new();
    };
    let Some(Some(estado_idx)) = quadros.get(ordem).map(|q| q.as_usize()) else {
        return Vec::new();
    };
    let Some(estado) = camada
        .get("estados")
        .and_then(|e| e.as_lista())
        .and_then(|estados| estados.get(estado_idx))
        .and_then(|e| e.as_lista())
    else {
        return Vec::new();
    };
    // pixel (referencia) -> NDC da saida
    let ndc = |x: f64, y: f64| -> [f32; 2] {
        [
            ((x * sx) / largura_saida as f64 * 2.0 - 1.0) as f32,
            (1.0 - (y * sy) / altura_saida as f64 * 2.0) as f32,
        ]
    };
    let vertice = |x: f64, y: f64, uv: [f32; 2], cor: [f32; 4]| -> [f32; 8] {
        let p = ndc(x, y);
        [p[0], p[1], uv[0], uv[1], cor[0], cor[1], cor[2], cor[3]]
    };
    // leque de triangulos a partir do centro (retangulo arredondado/circulo/poligono)
    let leque = |pontos: &[[f64; 2]], cor: [f32; 4], vertices: &mut Vec<[f32; 8]>| {
        if pontos.len() < 3 {
            return;
        }
        let centro = [
            pontos.iter().map(|p| p[0]).sum::<f64>() / pontos.len() as f64,
            pontos.iter().map(|p| p[1]).sum::<f64>() / pontos.len() as f64,
        ];
        for i in 0..pontos.len() {
            let a = pontos[i];
            let b = pontos[(i + 1) % pontos.len()];
            vertices.push(vertice(centro[0], centro[1], [0.5, 0.5], cor));
            vertices.push(vertice(a[0], a[1], [0.5, 0.5], cor));
            vertices.push(vertice(b[0], b[1], [0.5, 0.5], cor));
        }
    };
    let circulo = |cx: f64, cy: f64, raio: f64, cor: [f32; 4], vertices: &mut Vec<[f32; 8]>| {
        let pontos: Vec<[f64; 2]> = (0..24)
            .map(|i| {
                let a = i as f64 / 24.0 * std::f64::consts::TAU;
                [cx + a.cos() * raio, cy + a.sin() * raio]
            })
            .collect();
        leque(&pontos, cor, vertices);
    };

    // contorno de retangulo arredondado (28 pontos, mesma ordem sempre:
    // o anel casa contorno de fora com o de dentro ponto a ponto)
    let pontos_retangulo = |x: f64, y: f64, larg: f64, alt: f64, raio: f64| -> Vec<[f64; 2]> {
        let raio = raio.clamp(0.0, (larg / 2.0).min(alt / 2.0));
        let mut pontos = Vec::new();
        for (ccx, ccy, ini) in [
            (x + larg - raio, y + raio, -std::f64::consts::FRAC_PI_2),
            (x + larg - raio, y + alt - raio, 0.0),
            (x + raio, y + alt - raio, std::f64::consts::FRAC_PI_2),
            (x + raio, y + raio, std::f64::consts::PI),
        ] {
            for i in 0..=6 {
                let a = ini + i as f64 / 6.0 * std::f64::consts::FRAC_PI_2;
                pontos.push([ccx + a.cos() * raio, ccy + a.sin() * raio]);
            }
        }
        pontos
    };

    let mut saida = Vec::new();
    for el in estado {
        let Some(forma) = el.get("forma").and_then(|f| f.as_texto()) else {
            continue;
        };
        let opacidade = numero(el.get("opacidade")).unwrap_or(1.0).clamp(0.0, 1.0);
        if opacidade <= 0.0 {
            continue;
        }
        let mut vertices: Vec<[f32; 8]> = Vec::new();
        let mut textura: Option<String> = None;
        match forma {
            "imagem" => {
                let (Some(x), Some(y), Some(larg), Some(alt)) = (
                    numero(el.get("x")),
                    numero(el.get("y")),
                    numero(el.get("largura")),
                    numero(el.get("altura")),
                ) else {
                    continue;
                };
                if larg <= 0.0 || alt <= 0.0 {
                    continue;
                }
                textura = el
                    .get("textura")
                    .and_then(|t| t.as_texto())
                    .map(|t| t.to_string());
                let rot = numero(el.get("rotacao")).unwrap_or(0.0).to_radians();
                let (cx, cy) = (x + larg / 2.0, y + alt / 2.0);
                let (cos, sen) = (rot.cos(), rot.sin());
                let canto = |dx: f64, dy: f64| {
                    [
                        cx + dx * cos - dy * sen,
                        cy + dx * sen + dy * cos,
                    ]
                };
                let cor = [1.0, 1.0, 1.0, opacidade as f32];
                let cantos = [
                    (canto(-larg / 2.0, -alt / 2.0), [0.0, 0.0]),
                    (canto(larg / 2.0, -alt / 2.0), [1.0, 0.0]),
                    (canto(larg / 2.0, alt / 2.0), [1.0, 1.0]),
                    (canto(-larg / 2.0, alt / 2.0), [0.0, 1.0]),
                ];
                for i in [0usize, 1, 2, 0, 2, 3] {
                    let (p, uv) = cantos[i];
                    vertices.push(vertice(p[0], p[1], uv, cor));
                }
            }
            "retangulo" => {
                let (Some(x), Some(y), Some(larg), Some(alt)) = (
                    numero(el.get("x")),
                    numero(el.get("y")),
                    numero(el.get("largura")),
                    numero(el.get("altura")),
                ) else {
                    continue;
                };
                if larg <= 0.0 || alt <= 0.0 {
                    continue;
                }
                let raio = numero(el.get("raio")).unwrap_or(0.0);
                let cor = cor_elemento_2d(el, opacidade);
                let mut pontos = if raio <= 0.5 {
                    vec![[x, y], [x + larg, y], [x + larg, y + alt], [x, y + alt]]
                } else {
                    pontos_retangulo(x, y, larg, alt, raio)
                };
                // rotacao ao redor do centro (pecas do confete)
                let rot = numero(el.get("rotacao")).unwrap_or(0.0).to_radians();
                if rot != 0.0 {
                    let (cx, cy) = (x + larg / 2.0, y + alt / 2.0);
                    let (cos, sen) = (rot.cos(), rot.sin());
                    for ponto in &mut pontos {
                        let (dx, dy) = (ponto[0] - cx, ponto[1] - cy);
                        *ponto = [cx + dx * cos - dy * sen, cy + dx * sen + dy * cos];
                    }
                }
                leque(&pontos, cor, &mut vertices);
            }
            "anel" => {
                // moldura de lupa/janela e contorno de barra de grafico:
                // faixa entre o contorno de fora e o de dentro (espessura)
                let (Some(x), Some(y), Some(larg), Some(alt)) = (
                    numero(el.get("x")),
                    numero(el.get("y")),
                    numero(el.get("largura")),
                    numero(el.get("altura")),
                ) else {
                    continue;
                };
                if larg <= 0.0 || alt <= 0.0 {
                    continue;
                }
                let raio = numero(el.get("raio")).unwrap_or(0.0);
                let espessura = numero(el.get("espessura"))
                    .unwrap_or(1.0)
                    .clamp(0.5, (larg / 2.0).min(alt / 2.0));
                let cor = cor_elemento_2d(el, opacidade);
                let fora = pontos_retangulo(x, y, larg, alt, raio);
                let dentro = pontos_retangulo(
                    x + espessura,
                    y + espessura,
                    larg - espessura * 2.0,
                    alt - espessura * 2.0,
                    (raio - espessura).max(0.0),
                );
                for i in 0..fora.len() {
                    let j = (i + 1) % fora.len();
                    for ponto in [fora[i], fora[j], dentro[j], fora[i], dentro[j], dentro[i]] {
                        vertices.push(vertice(ponto[0], ponto[1], [0.5, 0.5], cor));
                    }
                }
            }
            "circulo" => {
                let (Some(x), Some(y), Some(raio)) = (
                    numero(el.get("x")),
                    numero(el.get("y")),
                    numero(el.get("raio")),
                ) else {
                    continue;
                };
                if raio <= 0.0 {
                    continue;
                }
                circulo(x, y, raio, cor_elemento_2d(el, opacidade), &mut vertices);
            }
            "linha" | "poligono" => {
                let Some(lista) = el.get("pontos").and_then(|p| p.as_lista()) else {
                    continue;
                };
                let pontos: Vec<[f64; 2]> = lista
                    .iter()
                    .filter_map(|p| {
                        let par = p.as_lista()?;
                        Some([
                            par.first().and_then(|v| v.as_numero())?,
                            par.get(1).and_then(|v| v.as_numero())?,
                        ])
                    })
                    .collect();
                let cor = cor_elemento_2d(el, opacidade);
                if forma == "poligono" {
                    leque(&pontos, cor, &mut vertices);
                } else {
                    let largura = numero(el.get("largura")).unwrap_or(1.0).max(0.5);
                    for par in pontos.windows(2) {
                        let (a, b) = (par[0], par[1]);
                        let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
                        let comp = (dx * dx + dy * dy).sqrt();
                        if comp <= 0.0 {
                            continue;
                        }
                        let (nx, ny) = (-dy / comp * largura / 2.0, dx / comp * largura / 2.0);
                        leque(
                            &[
                                [a[0] + nx, a[1] + ny],
                                [b[0] + nx, b[1] + ny],
                                [b[0] - nx, b[1] - ny],
                                [a[0] - nx, a[1] - ny],
                            ],
                            cor,
                            &mut vertices,
                        );
                    }
                    // pontas redondas nas juntas/extremos (lineCap round do DOM)
                    for p in &pontos {
                        circulo(p[0], p[1], largura / 2.0, cor, &mut vertices);
                    }
                }
            }
            _ => continue,
        }
        if !vertices.is_empty() {
            saida.push(Elemento2d { textura, vertices });
        }
    }
    saida
}


// ---------- efeitos do quadro (cenas[].efeitos, engine/efeitos.js) ----------
//
// Anotacao por quadro do exportador: filtro/transformacao do canvas
// (pretoebranco/zoom/tremor/giro/blur das transicoes) e cameras de
// lupa/janela/tela dividida. Overlay (holofote/moldura/flash/explosao/
// confete) ja vem na camada2d, na ordem do DOM. Pacote antigo sem
// `efeitos` = nenhum efeito (caminho de desenho identico ao de antes).

#[derive(Clone, Copy, Default)]
struct CanvasEfeito {
    cinza: f64,
    blur: f64, // px da saida
    zoom: f64,
    tx: f64, // px da saida
    ty: f64,
    rot: f64, // graus
}

impl CanvasEfeito {
    /// Canvas sem filtro/transformacao CSS (zoom 1: o Default daria 0).
    fn neutro() -> Self {
        CanvasEfeito { zoom: 1.0, ..Default::default() }
    }
    fn mexe(&self) -> bool {
        self.cinza > 0.001
            || self.blur > 0.05
            || (self.zoom - 1.0).abs() > 0.0001
            || self.tx.abs() > 0.01
            || self.ty.abs() > 0.01
            || self.rot.abs() > 0.001
    }
}

struct PipQuadro {
    x: f64, // px da saida, canto superior esquerdo do quad
    y: f64,
    largura: f64,
    altura: f64,
    alfa: f64,
    circulo: bool,
    camera: [f64; 7], // posicao(3), alvo(3), fov
}

struct EfeitosQuadro {
    canvas: CanvasEfeito,
    dividida: bool,
    pips: Vec<PipQuadro>,
}

/// Anotacao de efeitos do quadro ja escalada p/ a saida. Elemento
/// malformado e pulado (nunca panic), como na camada 2D.
fn efeitos_quadro(
    cena_manifesto: &Valor,
    ordem: usize,
    largura_saida: u32,
    altura_saida: u32,
) -> Option<EfeitosQuadro> {
    let efeitos = cena_manifesto.get("efeitos")?;
    let larg_ref = numero(efeitos.get("largura")).unwrap_or(1080.0);
    let alt_ref = numero(efeitos.get("altura")).unwrap_or(1920.0);
    if larg_ref <= 0.0 || alt_ref <= 0.0 {
        return None;
    }
    let sx = largura_saida as f64 / larg_ref;
    let sy = altura_saida as f64 / alt_ref;
    let quadros = efeitos.get("quadros").and_then(|q| q.as_lista())?;
    let estado_idx = quadros.get(ordem).and_then(|q| q.as_usize())?;
    let estado = efeitos
        .get("estados")
        .and_then(|e| e.as_lista())
        .and_then(|estados| estados.get(estado_idx))?;
    let c = estado.get("canvas");
    let canvas = CanvasEfeito {
        cinza: numero(c.and_then(|v| v.get("cinza"))).unwrap_or(0.0),
        blur: numero(c.and_then(|v| v.get("blur"))).unwrap_or(0.0) * sy,
        zoom: numero(c.and_then(|v| v.get("zoom"))).unwrap_or(1.0),
        tx: numero(c.and_then(|v| v.get("tx"))).unwrap_or(0.0) * sx,
        ty: numero(c.and_then(|v| v.get("ty"))).unwrap_or(0.0) * sy,
        rot: numero(c.and_then(|v| v.get("rot"))).unwrap_or(0.0),
    };
    let dividida = estado.get("dividida").and_then(|v| v.as_bool()).unwrap_or(false);
    let mut pips = Vec::new();
    if let Some(lista) = estado.get("pips").and_then(|p| p.as_lista()) {
        for pip in lista {
            let (Some(x), Some(y), Some(largura), Some(altura)) = (
                numero(pip.get("x")),
                numero(pip.get("y")),
                numero(pip.get("largura")),
                numero(pip.get("altura")),
            ) else {
                continue;
            };
            if largura <= 0.0 || altura <= 0.0 {
                continue;
            }
            let cam = pip.get("camera");
            let posicao = lista3(cam.and_then(|v| v.get("posicao")));
            let alvo = lista3(cam.and_then(|v| v.get("alvo")));
            let fov = numero(cam.and_then(|v| v.get("fov")));
            let (Some(posicao), Some(alvo), Some(fov)) = (posicao, alvo, fov) else {
                continue;
            };
            pips.push(PipQuadro {
                x: x * sx,
                y: y * sy,
                largura: largura * sx,
                altura: altura * sy,
                alfa: numero(pip.get("alfa")).unwrap_or(1.0).clamp(0.0, 1.0),
                circulo: pip.get("circulo").and_then(|v| v.as_bool()).unwrap_or(false),
                camera: [posicao[0], posicao[1], posicao[2], alvo[0], alvo[1], alvo[2], fov],
            });
        }
    }
    if !canvas.mexe() && !dividida && pips.is_empty() {
        return None;
    }
    Some(EfeitosQuadro { canvas, dividida, pips })
}

/// --sem-2d nos efeitos: sai o filtro/transformacao CSS do canvas (no JS
/// ele e CSS sobre o #tela e nao entra nos pixels lidos da comparacao);
/// PiP/tela dividida ficam (o renderPips do JS desenha no proprio canvas
/// 3D, entao eles ESTAO no lado JS). So canvas, sem PiP/dividida: nenhum
/// efeito sobra e o caminho volta a ser o 3D direto.
fn efeitos_sem_2d(efeitos: Option<EfeitosQuadro>, sem_2d: bool) -> Option<EfeitosQuadro> {
    if !sem_2d {
        return efeitos;
    }
    let mut efeitos = efeitos?;
    efeitos.canvas = CanvasEfeito::neutro();
    if !efeitos.dividida && efeitos.pips.is_empty() {
        None
    } else {
        Some(efeitos)
    }
}

// ---------- desenho ----------

struct Desenho {
    geo: usize,
    inicio: u32, // em indices (ou vertices sem indice)
    quantidade: u32,
    instancias: wgpu::Buffer,
    total_instancias: u32,
    uniforme_offset: u32,
    transparente: bool,
    vidro: bool, // V7.2: blend pre-multiplicado (fn vidro_do_material)
    lado: i64, // side do three: 0 front, 1 back, 2 double
    profundidade_escreve: bool,
    profundidade_testa: bool,
    escreve_cor: bool,
    // etapa 10: (func, fail, zfail, zpass, referencia) do three, se stencilWrite
    stencil: Option<(i64, i64, i64, i64, u32)>,
    render_order: i64,
    grupo_render_order: i64, // groupOrder do three (Group ancestral)
    material_indice: usize,  // desempate do opaco como o material.id
    distancia: f64, // profundidade do centro da geometria (ordenacao three)
    grupo_ossos: Option<wgpu::BindGroup>,
    grupo_textura: wgpu::BindGroup, // etapa 11: mapa + mapa emissivo + amostragem
    projeta_sombra: bool,           // etapa 11: entra no passe de sombra
    sem_ao: bool,                   // userData.semAO: fora do G-buffer do GTAO (palco)
    esfera_mundo: Option<Esfera>,   // None = nunca corta (skinned/frustumCulled=false)
    visivel_camera: bool,           // frustum da camera principal (cena/G-buffer/bokeh)
    sombra_visivel: bool,           // frustum do sol (so projetores)
    assinatura_sombra: u64,         // o que o passe de sombra le deste desenho
}


/// Liga os bind groups por-desenho que o pipeline espera.
/// Passe principal (layout desenho-v1): 0 global (ligado fora), 1 desenho,
/// 2 ossos, 3 textura. Passe de sombra (layout sombra-sol): 0 sombra (fora),
/// 1 desenho, 2 ossos — sem textura. Todo draw de desenho passa por aqui:
/// esquecer o grupo 3 no passe principal derrubou a prova das etapas 9-11
/// no PC (Validation Error, codigo 101, nenhuma imagem).
fn ligar_grupos_desenho(
    pass: &mut wgpu::RenderPass<'_>,
    grupo_desenho: &wgpu::BindGroup,
    desenho: &Desenho,
    grupo_ossos_vazio: &wgpu::BindGroup,
    com_textura: bool,
) {
    pass.set_bind_group(1, grupo_desenho, &[desenho.uniforme_offset]);
    pass.set_bind_group(
        2,
        desenho.grupo_ossos.as_ref().unwrap_or(grupo_ossos_vazio),
        &[],
    );
    if com_textura {
        pass.set_bind_group(3, &desenho.grupo_textura, &[]);
    }
}

#[derive(Default)]
pub struct Contagem {
    /// true nos quadros cujo detalhe ninguem le (so o ultimo da leva e
    /// reportado): pular/simplificar/notar viram no-op e nao montam as
    /// listas de motivos a cada quadro. Numeros seguem contados.
    sem_detalhe: bool,
    pub desenhados: usize,
    pub instancias_desenhadas: usize,
    pub triangulos: u64,
    pub pulados: Vec<(String, usize)>,
    pub simplificados: Vec<(String, usize)>,
    pub notas: Vec<(String, usize)>,
}

impl Contagem {
    fn somar(lista: &mut Vec<(String, usize)>, motivo: &str) {
        if let Some(item) = lista.iter_mut().find(|(m, _)| m == motivo) {
            item.1 += 1;
        } else {
            lista.push((motivo.to_string(), 1));
        }
    }
    fn pular(&mut self, motivo: &str) {
        if !self.sem_detalhe {
            Self::somar(&mut self.pulados, motivo);
        }
    }
    fn simplificar(&mut self, motivo: &str) {
        if !self.sem_detalhe {
            Self::somar(&mut self.simplificados, motivo);
        }
    }
    fn notar(&mut self, motivo: &str) {
        if !self.sem_detalhe {
            Self::somar(&mut self.notas, motivo);
        }
    }
    fn resumo(&self) -> String {
        let mut out = format!(
            "nosDesenhados={} instanciasDesenhadas={} triangulos={}\n",
            self.desenhados, self.instancias_desenhadas, self.triangulos
        );
        for (motivo, n) in &self.pulados {
            out.push_str(&format!("pulados[{motivo}]={n}\n"));
        }
        for (motivo, n) in &self.simplificados {
            out.push_str(&format!("simplificados[{motivo}]={n}\n"));
        }
        for (motivo, n) in &self.notas {
            out.push_str(&format!("notas[{motivo}]={n}\n"));
        }
        out
    }
}

pub struct Pedido {
    pub cena: usize,
    pub quadro: usize,
    pub largura: u32,
    pub altura: u32,
    /// --sem-2d: sem camada2d e sem filtro CSS do canvas (comparacao
    /// justa com o canvas 3D do JS); PiP/tela dividida continuam.
    pub sem_2d: bool,
}

fn validar(pacote: &Pacote, pedido: &Pedido) -> Resultado<()> {
    let cena = pacote.cenas.get(pedido.cena).ok_or_else(|| {
        format!("cena {} nao existe (pacote tem {})", pedido.cena, pacote.cenas.len())
    })?;
    if pedido.quadro >= cena.quadros {
        return Err(format!(
            "quadro {} fora da cena {} (0..{})",
            pedido.quadro,
            pedido.cena,
            cena.quadros - 1
        ));
    }
    if pedido.largura == 0 || pedido.altura == 0 || pedido.largura > 4096 || pedido.altura > 4096 {
        return Err(format!("tamanho {}x{} invalido", pedido.largura, pedido.altura));
    }
    Ok(())
}

pub fn desenhar(pacote: &Pacote, pedido: &Pedido, saida: &str) -> Resultado<String> {
    validar(pacote, pedido)?;
    pollster::block_on(desenhar_async(pacote, pedido, saida))
}

async fn desenhar_async(pacote: &Pacote, pedido: &Pedido, saida: &str) -> Resultado<String> {
    let inicio_total = Instant::now();
    let mut renderizador =
        Renderizador::novo(pedido.largura, pedido.altura, config_do_manifesto(&pacote.manifesto)).await?;
    let quadro = renderizador.quadro(pacote, pedido).await?;
    escrever_bmp(saida, pedido.largura, pedido.altura, &quadro.pixels)?;
    let mut relatorio = String::new();
    relatorio.push_str(&renderizador.linha_placa());
    relatorio.push_str(&format!(
        "cena={} quadro={} tamanho={}x{} sem2d={}\n",
        pedido.cena, pedido.quadro, pedido.largura, pedido.altura, pedido.sem_2d
    ));
    relatorio.push_str(&quadro.contagem.resumo());
    relatorio.push_str("declarado: normal sem matriz normal completa; pos do palco em notas\n");
    relatorio.push_str(&format!("desenhoLeituraMs={:.2}\n", quadro.desenho_ms));
    relatorio.push_str(&format!("totalMs={:.2}\n", inicio_total.elapsed().as_secs_f64() * 1000.0));
    relatorio.push_str(&format!("saida: {saida}\n"));
    Ok(relatorio)
}

/// Sequencia de quadros no mesmo processo + prova de determinismo:
/// hash sha256 dos pixels RGBA de cada quadro; ao fim redesenha ultimo,
/// primeiro e meio (fora de ordem) e confere hash igual. Devolve
/// (relatorio, passou). Salva BMP so do primeiro/meio/ultimo quadro.
pub fn sequencia(
    pacote: &Pacote,
    cena_indice: usize,
    quadro_inicial: usize,
    quantidade: usize,
    largura: u32,
    altura: u32,
    sem_2d: bool,
) -> Resultado<(String, bool)> {
    if quantidade == 0 {
        return Err("quantidade de quadros deve ser >= 1".to_string());
    }
    let ultimo = quadro_inicial
        .checked_add(quantidade - 1)
        .ok_or("intervalo de quadros grande demais")?;
    for quadro in [quadro_inicial, ultimo] {
        validar(pacote, &Pedido { cena: cena_indice, quadro, largura, altura, sem_2d })?;
    }
    pollster::block_on(sequencia_async(
        pacote, cena_indice, quadro_inicial, quantidade, largura, altura, sem_2d,
    ))
}

async fn sequencia_async(
    pacote: &Pacote,
    cena_indice: usize,
    quadro_inicial: usize,
    quantidade: usize,
    largura: u32,
    altura: u32,
    sem_2d: bool,
) -> Resultado<(String, bool)> {
    let inicio_total = Instant::now();
    let mut renderizador =
        Renderizador::novo(largura, altura, config_do_manifesto(&pacote.manifesto)).await?;
    let meio = quadro_inicial + quantidade / 2;
    let ultimo = quadro_inicial + quantidade - 1;
    let amostras = [quadro_inicial, meio, ultimo];
    let mut hashes: Vec<String> = Vec::with_capacity(quantidade);
    let mut tempos: Vec<f64> = Vec::with_capacity(quantidade);
    let mut salvos: Vec<String> = Vec::new();
    let mut triangulos = 0u64;
    let mut contagem_ultimo = String::new();
    for i in 0..quantidade {
        let quadro = quadro_inicial + i;
        let pedido = Pedido { cena: cena_indice, quadro, largura, altura, sem_2d };
        let desenhado = renderizador.quadro(pacote, &pedido).await?;
        triangulos = desenhado.contagem.triangulos;
        if i + 1 == quantidade {
            contagem_ultimo = desenhado.contagem.resumo();
        }
        tempos.push(desenhado.desenho_ms);
        hashes.push(crate::sha256::hex(&crate::sha256::sha256(&desenhado.pixels)));
        if amostras.contains(&quadro) && !salvos.iter().any(|n| n.contains(&format!("quadro{quadro:03}"))) {
            let nome = format!("sequencia-cena{cena_indice}-quadro{quadro:03}.bmp");
            escrever_bmp(&nome, largura, altura, &desenhado.pixels)?;
            salvos.push(nome);
        }
    }
    // redesenho fora de ordem: ultimo, primeiro, meio
    let mut prova: Vec<String> = Vec::new();
    let mut passou = true;
    let mut vistos: Vec<usize> = Vec::new();
    for quadro in [ultimo, quadro_inicial, meio] {
        if vistos.contains(&quadro) {
            continue;
        }
        vistos.push(quadro);
        let pedido = Pedido { cena: cena_indice, quadro, largura, altura, sem_2d };
        let desenhado = renderizador.quadro(pacote, &pedido).await?;
        let hash = crate::sha256::hex(&crate::sha256::sha256(&desenhado.pixels));
        let original = &hashes[quadro - quadro_inicial];
        let igual = &hash == original;
        passou &= igual;
        prova.push(format!(
            "redesenho quadro={quadro} hash={} {}",
            &hash[..16],
            if igual { "IGUAL" } else { "DIFERENTE" }
        ));
    }
    let soma: f64 = tempos.iter().sum();
    let media = soma / tempos.len() as f64;
    let minimo = tempos.iter().cloned().fold(f64::INFINITY, f64::min);
    let maximo = tempos.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    // quadros vizinhos com hash igual denunciariam quadro congelado
    let vizinhos_iguais = hashes.windows(2).filter(|p| p[0] == p[1]).count();
    let mut relatorio = String::new();
    relatorio.push_str(&renderizador.linha_placa());
    relatorio.push_str(&format!(
        "sequencia cena={cena_indice} quadros={quadro_inicial}..={ultimo} quantidade={quantidade} tamanho={largura}x{altura} sem2d={sem_2d}\n"
    ));
    relatorio.push_str(&format!("triangulosPorQuadro(ultimo)={triangulos}\n"));
    relatorio.push_str(&contagem_ultimo);
    relatorio.push_str(&format!(
        "desenhoLeituraMs media={media:.2} min={minimo:.2} max={maximo:.2}\n"
    ));
    relatorio.push_str(&format!("hashPrimeiro={}\n", hashes[0]));
    relatorio.push_str(&format!("hashMeio={}\n", hashes[meio - quadro_inicial]));
    relatorio.push_str(&format!("hashUltimo={}\n", hashes[quantidade - 1]));
    relatorio.push_str(&format!("vizinhosComHashIgual={vizinhos_iguais}\n"));
    for linha in &prova {
        relatorio.push_str(linha);
        relatorio.push('\n');
    }
    relatorio.push_str(&format!(
        "determinismo={}\n",
        if passou { "PASS" } else { "FAIL" }
    ));
    for nome in &salvos {
        relatorio.push_str(&format!("amostra: {nome}\n"));
    }
    relatorio.push_str(&format!(
        "totalMs={:.2}\n",
        inicio_total.elapsed().as_secs_f64() * 1000.0
    ));
    Ok((relatorio, passou))
}

/// Desenha varios quadros (cena, quadro, saida.bmp) no mesmo processo/
/// Renderizador (folha de quadros: antes era 1 processo por quadro, cada
/// um pagando carga do pacote + abertura da GPU + compilacao de pipelines).
pub fn desenhar_varios(
    pacote: &Pacote,
    pedidos: &[(usize, usize, String)],
    largura: u32,
    altura: u32,
    sem_2d: bool,
) -> Resultado<String> {
    if pedidos.is_empty() {
        return Err("nenhum quadro pedido".to_string());
    }
    for (cena, quadro, _) in pedidos {
        validar(pacote, &Pedido { cena: *cena, quadro: *quadro, largura, altura, sem_2d })?;
    }
    pollster::block_on(desenhar_varios_async(pacote, pedidos, largura, altura, sem_2d))
}

async fn desenhar_varios_async(
    pacote: &Pacote,
    pedidos: &[(usize, usize, String)],
    largura: u32,
    altura: u32,
    sem_2d: bool,
) -> Resultado<String> {
    let inicio_total = Instant::now();
    let mut renderizador =
        Renderizador::novo(largura, altura, config_do_manifesto(&pacote.manifesto)).await?;
    for (cena, quadro, saida) in pedidos {
        let pedido = Pedido { cena: *cena, quadro: *quadro, largura, altura, sem_2d };
        let desenhado = renderizador.quadro(pacote, &pedido).await?;
        escrever_bmp(saida, largura, altura, &desenhado.pixels)?;
    }
    Ok(format!(
        "{}quadros={} tamanho={}x{} sem2d={}\ntotalMs={:.2}\n",
        renderizador.linha_placa(),
        pedidos.len(),
        largura,
        altura,
        sem_2d,
        inicio_total.elapsed().as_secs_f64() * 1000.0
    ))
}

/// Tempo de GPU por parte do quadro (ms), via timestamp queries entre
/// passes (MarcosTempos): sombra, cena (passe principal + MSAA), GTAO
/// (G-buffer + GTAO + denoise + mistura, quando nao fundida; gbuffer e
/// denoise sao subpartes do gtao, p/ medir onde o custo mora), bloom
/// (claro+blur+composicao+aditivo, quando nao fundido), bokeh
/// (profundidade + passe), saida (ACES/grade, com mistura/bloom
/// fundidos sem bokeh), efeitos (PiP/dividida/canvas), 2D e leitura
/// (copia textura->buffer). Soma = tempo de GPU do quadro (sem espera
/// da fila: marco a marco dentro do mesmo submit).
#[derive(Clone, Copy, Default, Debug, PartialEq)]
pub struct TemposPartes {
    pub sombra: f64,
    pub cena: f64,
    pub gtao: f64,     // total: gbuffer + passe GTAO + denoise + mistura
    pub gbuffer: f64,  // subparte do gtao (redesenho normal/profundidade)
    pub denoise: f64,  // subparte do gtao (Poisson)
    pub bloom: f64,
    pub bokeh: f64,
    pub saida: f64,
    pub efeitos: f64,
    pub camada2d: f64,
    pub leitura: f64,
}

impl TemposPartes {
    pub fn soma(&self) -> f64 {
        self.sombra
            + self.cena
            + self.gtao
            + self.bloom
            + self.bokeh
            + self.saida
            + self.efeitos
            + self.camada2d
            + self.leitura
    }
    fn somar(&mut self, outro: &TemposPartes) {
        self.sombra += outro.sombra;
        self.cena += outro.cena;
        self.gtao += outro.gtao;
        self.gbuffer += outro.gbuffer;
        self.denoise += outro.denoise;
        self.bloom += outro.bloom;
        self.bokeh += outro.bokeh;
        self.saida += outro.saida;
        self.efeitos += outro.efeitos;
        self.camada2d += outro.camada2d;
        self.leitura += outro.leitura;
    }
    fn dividir(&mut self, n: f64) {
        self.sombra /= n;
        self.cena /= n;
        self.gtao /= n;
        self.gbuffer /= n;
        self.denoise /= n;
        self.bloom /= n;
        self.bokeh /= n;
        self.saida /= n;
        self.efeitos /= n;
        self.camada2d /= n;
        self.leitura /= n;
    }
}

/// Agrega os marcos crus (ticks) nos segmentos rotulados, em ms.
/// None se faltar marco, algum for zero ou a sequencia nao for
/// monotonica (timestamp invalido nao vira numero inventado).
pub fn agregar_tempos_partes(
    rotulos: &[&str],
    marcos: &[u64],
    periodo_ns: f32,
) -> Option<TemposPartes> {
    if rotulos.is_empty() || marcos.len() < rotulos.len() + 1 || !(periodo_ns > 0.0) {
        return None;
    }
    let usados = &marcos[..rotulos.len() + 1];
    if usados.iter().any(|&t| t == 0)
        || usados.windows(2).any(|par| par[1] < par[0])
    {
        return None;
    }
    let mut partes = TemposPartes::default();
    for (i, rotulo) in rotulos.iter().enumerate() {
        let ms = (usados[i + 1] - usados[i]) as f64 * periodo_ns as f64 / 1e6;
        match *rotulo {
            "sombra" => partes.sombra += ms,
            "cena" => partes.cena += ms,
            "gtao" => partes.gtao += ms,
            "gbuffer" => {
                partes.gtao += ms;
                partes.gbuffer += ms;
            }
            "denoise" => {
                partes.gtao += ms;
                partes.denoise += ms;
            }
            "bloom" => partes.bloom += ms,
            "bokeh" => partes.bokeh += ms,
            "saida" => partes.saida += ms,
            "efeitos" => partes.efeitos += ms,
            "2d" => partes.camada2d += ms,
            "leitura" => partes.leitura += ms,
            _ => return None,
        }
    }
    Some(partes)
}

/// Marcos por quadro: inicio + 12 segmentos (sombra/cena/gbuffer/
/// bokeh/gtao/denoise/gtao/bloom/bokeh/saida/efeitos/2d/leitura) = 13;
/// folga p/ crescer.
pub const MAX_MARCOS_TEMPO: u32 = 16;

/// Resumo de uma leva de quadros desenhados em sequencia (etapa 13).
pub struct ResumoQuadros {
    pub linha_placa: String,
    pub contagem_ultimo: String,
    pub triangulos_ultimo: u64,
    pub tempos_ms: Vec<f64>,   // latencia desenho+leitura por quadro
    pub preparos_ms: Vec<f64>, // CPU preparando o quadro (antes do submit)
    /// Media de GPU por parte (so quadros com timestamp valido).
    pub partes_media: TemposPartes,
    pub quadros_com_timestamp: usize,
    /// Media da copia CPU dos pixels na colheita (buffer mapeado -> Vec).
    pub copia_cpu_ms_media: f64,
    /// Cache do mapa de sombra na leva: hit = passe pulado (mapa igual).
    pub sombra_cache_hit: usize,
    pub sombra_cache_miss: usize,
    /// Desenhos cortados por frustum somados na leva (camera / sol).
    pub cortados_camera: usize,
    pub cortados_sombra: usize,
}

/// Quantos quadros podem estar submetidos sem colher (rodizio de leitura).
pub const QUADROS_EM_VOO: usize = 3;

fn tamanho_fila(v7: bool, bytes_linha: u32, altura: u32) -> usize {
    if v7 && u64::from(bytes_linha) * u64::from(altura) >= 7 * 1024 * 1024 {
        2
    } else {
        QUADROS_EM_VOO
    }
}
#[test]
fn fila_v74_depende_do_custo_da_copia() {
    assert_eq!(tamanho_fila(true, 2048, 854), 3);
    assert_eq!(tamanho_fila(true, 4352, 1920), 2);
    assert_eq!(tamanho_fila(false, 4608, 1920), 3);
}

/// Desenha os pedidos (cena, quadro) em ordem no mesmo Renderizador e
/// entrega cada quadro ao destino (ex.: pipe do ffmpeg), com ate
/// QUADROS_EM_VOO quadros submetidos antes de colher o mais velho: a CPU
/// prepara o proximo enquanto a GPU desenha o atual. Se o destino
/// devolver erro, para de desenhar e propaga o erro (colhendo e
/// descartando os em voo p/ nao deixar leitura pendente). Sem GPU, falha
/// antes do primeiro quadro, sem chamar o destino.
pub fn desenhar_quadros<F>(
    pacote: &Pacote,
    pedidos: &[(usize, usize)],
    largura: u32,
    altura: u32,
    sem_2d: bool,
    destino: &mut F,
) -> Resultado<ResumoQuadros>
where
    F: FnMut(Quadro) -> Resultado<()>,
{
    if pedidos.is_empty() {
        return Err("nenhum quadro pedido".to_string());
    }
    for &(cena, quadro) in pedidos {
        validar(pacote, &Pedido { cena, quadro, largura, altura, sem_2d })?;
    }
    pollster::block_on(desenhar_quadros_async(
        pacote, pedidos, largura, altura, sem_2d, destino,
    ))
}

async fn desenhar_quadros_async<F>(
    pacote: &Pacote,
    pedidos: &[(usize, usize)],
    largura: u32,
    altura: u32,
    sem_2d: bool,
    destino: &mut F,
) -> Resultado<ResumoQuadros>
where
    F: FnMut(Quadro) -> Resultado<()>,
{
    let mut renderizador =
        Renderizador::novo(largura, altura, config_do_manifesto(&pacote.manifesto)).await?;
    let mut tempos_ms: Vec<f64> = Vec::with_capacity(pedidos.len());
    let mut preparos_ms: Vec<f64> = Vec::with_capacity(pedidos.len());
    let mut partes_soma = TemposPartes::default();
    let mut quadros_com_timestamp = 0usize;
    let mut copia_cpu_ms_soma = 0.0f64;
    let mut contagem_ultimo = String::new();
    let mut triangulos_ultimo = 0u64;
    let mut em_voo: std::collections::VecDeque<QuadroPendente> =
        std::collections::VecDeque::new();
    // entrega o mais velho; erro de colheita/destino descarta os demais
    macro_rules! entregar {
        () => {
            match em_voo.pop_front() {
                Some(pendente) => {
                    let desenhado = match renderizador.colher(pendente) {
                        Ok(q) => q,
                        Err(e) => {
                            renderizador.descartar(&mut em_voo);
                            return Err(e);
                        }
                    };
                    tempos_ms.push(desenhado.desenho_ms);
                    preparos_ms.push(desenhado.preparo_ms);
                    if let Some(partes) = &desenhado.partes {
                        partes_soma.somar(partes);
                        quadros_com_timestamp += 1;
                    }
                    copia_cpu_ms_soma += desenhado.copia_ms;
                    triangulos_ultimo = desenhado.contagem.triangulos;
                    if tempos_ms.len() == pedidos.len() {
                        contagem_ultimo = desenhado.contagem.resumo();
                    }
                    if let Err(e) = destino(desenhado) {
                        renderizador.descartar(&mut em_voo);
                        return Err(e);
                    }
                }
                None => {}
            }
        };
    }
    for (indice, &(cena, quadro)) in pedidos.iter().enumerate() {
        let pedido = Pedido { cena, quadro, largura, altura, sem_2d };
        // detalhe da contagem so no ultimo (e o unico reportado)
        let detalhar = indice + 1 == pedidos.len();
        match renderizador.submeter(pacote, &pedido, detalhar).await {
            Ok(pendente) => em_voo.push_back(pendente),
            Err(e) => {
                renderizador.descartar(&mut em_voo);
                return Err(e);
            }
        }
        if em_voo.len() >= renderizador.leituras.len() {
            entregar!();
        }
    }
    while !em_voo.is_empty() {
        entregar!();
    }
    let mut partes_media = partes_soma;
    if quadros_com_timestamp > 0 {
        partes_media.dividir(quadros_com_timestamp as f64);
    }
    Ok(ResumoQuadros {
        linha_placa: renderizador.linha_placa(),
        contagem_ultimo,
        triangulos_ultimo,
        copia_cpu_ms_media: copia_cpu_ms_soma / pedidos.len().max(1) as f64,
        tempos_ms,
        preparos_ms,
        partes_media,
        quadros_com_timestamp,
        sombra_cache_hit: renderizador.sombra_cache_hits,
        sombra_cache_miss: renderizador.sombra_cache_misses,
        cortados_camera: renderizador.cortados_camera,
        cortados_sombra: renderizador.cortados_sombra,
    })
}

pub struct Quadro {
    pub pixels: Vec<u8>,
    pub contagem: Contagem,
    pub desenho_ms: f64, // submit -> pixels na CPU (latencia)
    pub preparo_ms: f64, // CPU montando o quadro antes do submit
    pub partes: Option<TemposPartes>, // GPU por parte (timestamp query)
    pub copia_ms: f64,   // CPU copiando os pixels do buffer mapeado
}

/// Quadro submetido a GPU aguardando a leitura de volta (rodizio).
struct QuadroPendente {
    contagem: Contagem,
    preparo_ms: f64,
    inicio_desenho: Instant,
    largura: u32,
    altura: u32,
    slot: usize,
    submissao: wgpu::SubmissionIndex,
    rx: std::sync::mpsc::Receiver<Result<(), wgpu::BufferAsyncError>>,
    rotulos_tempos: Vec<&'static str>, // segmentos dos marcos, em ordem
    rx_tempos: Option<std::sync::mpsc::Receiver<Result<(), wgpu::BufferAsyncError>>>,
}

struct Renderizador {
    device: wgpu::Device,
    queue: wgpu::Queue,
    info: wgpu::AdapterInfo,
    layout_global: wgpu::BindGroupLayout,
    layout_desenho: wgpu::BindGroupLayout,
    layout_ossos: wgpu::BindGroupLayout,
    layout_textura: wgpu::BindGroupLayout,
    layout_fundo: wgpu::BindGroupLayout,
    layout_sombra: wgpu::BindGroupLayout,
    grupo_ossos_vazio: wgpu::BindGroup,
    layout_pipeline: wgpu::PipelineLayout,
    layout_pipeline_fundo: wgpu::PipelineLayout,
    layout_pipeline_sombra: wgpu::PipelineLayout,
    layout_pipeline_2d: wgpu::PipelineLayout,
    layout_pipeline_efeitos: wgpu::PipelineLayout,
    modulo: wgpu::ShaderModule,
    modulo_fundo: wgpu::ShaderModule,
    modulo_sombra: wgpu::ShaderModule,
    modulo_2d: wgpu::ShaderModule,
    modulo_efeitos: wgpu::ShaderModule,
    vista_branca: wgpu::TextureView, // textura dummy 1x1 (sem mapa)
    amost_sombra: wgpu::Sampler,
    texturas: HashMap<String, wgpu::TextureView>,
    amostragens: HashMap<(i64, i64, u16), wgpu::Sampler>,
    // mapa de sombra do sol (criado no tamanho do pacote, reaproveitado)
    sombra_mapa: Option<(u32, wgpu::Texture, wgpu::TextureView)>,
    textura: wgpu::Texture,
    vista: wgpu::TextureView,
    pos: Pos, // pos do palco: MSAA/HDR/profundidade/GTAO/bloom/bokeh/saida
    leituras: Vec<wgpu::Buffer>, // rodizio de leitura (QUADROS_EM_VOO)
    proxima_leitura: usize,
    bytes_por_linha: u32,
    // tempos por parte: query set de timestamps + por slot do rodizio
    // (resolve QUERY_RESOLVE|COPY_SRC, leitura MAP_READ|COPY_DST — o
    // wgpu nao aceita QUERY_RESOLVE num buffer mapeavel); None/vazio se
    // a placa nao tem a feature
    tempos_query_set: Option<wgpu::QuerySet>,
    tempos_buffers: Vec<(wgpu::Buffer, wgpu::Buffer)>,
    periodo_timestamp_ns: f32,
    instancia_unica: wgpu::Buffer, // identidade compartilhada (estatica)
    // instancias reais ja subidas: (matrizes off/tam, cores off/tam)
    buffers_instancias:
        HashMap<(usize, usize, Option<usize>, usize), (wgpu::Buffer, u32, bool)>,
    // V6.17 pontos por (cena, no): (geometria, buffer, pontos, tem cor);
    // a neve troca de geometria todo quadro e reescreve so o do no
    buffers_pontos: HashMap<(usize, usize), (usize, wgpu::Buffer, u32, bool)>,
    grupos_textura: HashMap<String, wgpu::BindGroup>,
    grupos_2d: HashMap<String, wgpu::BindGroup>,
    prefixos_materiais: HashMap<(usize, usize), Vec<u32>>,
    sem_ao_cenas: HashMap<usize, std::rc::Rc<Vec<bool>>>,
    malhas: HashMap<usize, MalhaGpu>,
    // (transparente, lado, escreveProfundidade, testaProfundidade, escreveCor,
    //  stencilFunc/Fail/ZFail/ZPass do three; func 0 = sem stencil)
    //  + V7.2 vidro (blend pre-multiplicado)
    pipelines: HashMap<(bool, i64, bool, bool, bool, i64, i64, i64, i64, bool), wgpu::RenderPipeline>,
    // V7.2 por cena: (no com userData.vidro, userData.reflexo ou -1) — so V7
    vidro_nos_cenas: HashMap<usize, std::rc::Rc<Vec<(bool, f32)>>>,
    pipelines_sombra: HashMap<i64, wgpu::RenderPipeline>, // por lado (invertido, como o three)
    pipeline_fundo: Option<wgpu::RenderPipeline>,
    pipeline_2d: Option<wgpu::RenderPipeline>,
    pipeline_efeitos: Option<wgpu::RenderPipeline>,
    // alvo intermediario do canvas (so quando filtro/transformacao mexe)
    textura_canvas: Option<(wgpu::Texture, wgpu::TextureView)>,
    // buffers/bind groups reutilizados entre quadros (write_buffer na
    // fila; ver buffer_reutilizado) — antes novos a cada quadro
    buffer_global: Option<wgpu::Buffer>,
    grupo_global: Option<(u32, wgpu::BindGroup)>, // por tamanho do mapa de sombra
    buffer_uniformes: Option<(wgpu::Buffer, usize)>,
    grupo_desenho: Option<wgpu::BindGroup>,
    buffer_fundo: Option<wgpu::Buffer>,
    grupo_fundo: Option<wgpu::BindGroup>,
    buffer_sombra: Option<wgpu::Buffer>,
    grupo_sombra: Option<wgpu::BindGroup>,
    buffer_2d: Option<(wgpu::Buffer, usize)>,
    buffers_ossos: HashMap<usize, (wgpu::Buffer, wgpu::BindGroup)>, // por no
    // elementos 2D por estado deduplicado do manifesto (cena, estado,
    // largura, altura): remontar vertices a cada quadro era trabalho
    // repetido quando a legenda/rotulo nao mudava
    elementos_2d_cache:
        HashMap<(usize, usize, u32, u32), std::rc::Rc<Vec<Elemento2d>>>,
    // corte por frustum: caixa local por geometria e uniao por conjunto
    // de instancias (offset/tamanho/geo), frustumCulled por cena
    caixas_geometria: HashMap<usize, Option<Caixa>>,
    caixas_instancias: HashMap<(usize, usize, usize), Option<Caixa>>,
    frustum_cenas: HashMap<usize, std::rc::Rc<Vec<bool>>>,
    // cache do mapa de sombra: assinatura do ultimo mapa desenhado
    // (None = mapa invalido/dummy); contadores da leva p/ o resumo
    sombra_cache: Option<u64>,
    sombra_cache_hits: usize,
    sombra_cache_misses: usize,
    cortados_camera: usize,
    cortados_sombra: usize,
    msaa_nota: Option<String>, // MSAA 4x da media declarado (palco pede 2x)
}

/// V7: escolhe o backend do wgpu pela plataforma (ou por MM_RUST_BACKEND).
pub fn backends_da_plataforma() -> wgpu::Backends {
    if let Ok(v) = std::env::var("MM_RUST_BACKEND") {
        match v.trim().to_ascii_lowercase().as_str() {
            "dx12" => return wgpu::Backends::DX12,
            "vulkan" | "vk" => return wgpu::Backends::VULKAN,
            "gl" | "opengl" => return wgpu::Backends::GL,
            "metal" => return wgpu::Backends::METAL,
            _ => {}
        }
    }
    if cfg!(target_os = "windows") {
        wgpu::Backends::DX12
    } else if cfg!(target_os = "macos") {
        wgpu::Backends::METAL
    } else {
        wgpu::Backends::VULKAN | wgpu::Backends::GL
    }
}

impl Renderizador {
    async fn novo(largura: u32, altura: u32, config_pos: ConfigPos) -> Resultado<Self> {
        // V7: backend por plataforma. Windows continua DX12 (provado na UHD 620);
        // Linux usa Vulkan (com lavapipe, sem placa, tambem desenha) e GL de reserva;
        // macOS usa Metal. MM_RUST_BACKEND=dx12|vulkan|gl|metal forca um.
        let backends = backends_da_plataforma();
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
            backends,
            flags: wgpu::InstanceFlags::default(),
            memory_budget_thresholds: wgpu::MemoryBudgetThresholds::default(),
            backend_options: wgpu::BackendOptions::default(),
            display: None,
        });
        let pedir = |fallback: bool| {
            instance.request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::HighPerformance,
                compatible_surface: None,
                force_fallback_adapter: fallback,
                ..Default::default()
            })
        };
        let adapter = match pedir(false).await {
            Ok(a) => a,
            // sem placa: tenta o adaptador de software (lavapipe/WARP)
            Err(_) => pedir(true)
                .await
                .map_err(|e| format!("sem placa de video utilizavel ({backends:?}): {e}"))?,
        };
        let info = adapter.get_info();
        // MSAA: a config so pede 1 ou 4 (garantidos p/ Rgba16Float sem
        // TEXTURE_ADAPTER_SPECIFIC_FORMAT_FEATURES no device). Conferir
        // a flag MULTISAMPLE_X2 do adaptador nao autoriza o 2x — foi o
        // que quebrou a previa na UHD 620. Media declara o 4x no lugar
        // do 2x do palco.
        debug_assert!(config_pos.amostras_msaa == 1 || config_pos.amostras_msaa == 4);
        let msaa_nota = if config_pos.qualidade == "media" {
            Some("MSAA 4x na media (palco pede 2x, nao garantido no WebGPU)".to_string())
        } else {
            None
        };
        // tempos por parte: timestamp query no encoder, so se a placa
        // tiver (sem ela o resumo declara e o desenho segue igual)
        let features_tempos = wgpu::Features::TIMESTAMP_QUERY
            | wgpu::Features::TIMESTAMP_QUERY_INSIDE_ENCODERS;
        let tem_tempos = adapter.features().contains(features_tempos);
        let (device, queue) = adapter
            .request_device(&wgpu::DeviceDescriptor {
                label: Some("mundomodelado-render"),
                required_features: if tem_tempos {
                    features_tempos
                } else {
                    wgpu::Features::empty()
                },
                ..Default::default()
            })
            .await
            .map_err(|e| format!("nao abriu o aparelho de video: {e}"))?;

        let entrada_uniforme = |binding: u32, visibilidade: wgpu::ShaderStages, dinamico: bool, minimo: Option<u64>| {
            wgpu::BindGroupLayoutEntry {
                binding,
                visibility: visibilidade,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: dinamico,
                    min_binding_size: minimo.and_then(wgpu::BufferSize::new),
                },
                count: None,
            }
        };
        let layout_global = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("global"),
            entries: &[
                entrada_uniforme(0, wgpu::ShaderStages::VERTEX | wgpu::ShaderStages::FRAGMENT, false, None),
                // etapa 11: mapa de sombra do sol + amostragem de comparacao
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Depth,
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Comparison),
                    count: None,
                },
            ],
        });
        let layout_desenho = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("por-desenho"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX | wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: true,
                    min_binding_size: wgpu::BufferSize::new(TAMANHO_UNIFORME as u64),
                },
                count: None,
            }],
        });
        let layout_ossos = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("ossos"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Storage { read_only: true },
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let buffer_ossos_vazio = criar_buffer(
            &device, &queue, "ossos-vazio", &[0u8; 64], wgpu::BufferUsages::STORAGE,
        );
        let grupo_ossos_vazio = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("ossos-vazio"),
            layout: &layout_ossos,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: buffer_ossos_vazio.as_entire_binding(),
            }],
        });
        // etapa 11: textura do material (mapa + mapa emissivo + amostragem)
        let layout_textura = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("textura"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });
        let layout_fundo = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("fundo"),
            entries: &[entrada_uniforme(0, wgpu::ShaderStages::FRAGMENT, false, None)],
        });
        let layout_sombra = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("sombra"),
            entries: &[entrada_uniforme(0, wgpu::ShaderStages::VERTEX, false, None)],
        });
        let layout_pipeline = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("desenho-v1"),
            bind_group_layouts: &[
                Some(&layout_global),
                Some(&layout_desenho),
                Some(&layout_ossos),
                Some(&layout_textura),
            ],
            immediate_size: 0,
        });
        let layout_pipeline_fundo = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("fundo-ceu"),
            bind_group_layouts: &[Some(&layout_fundo)],
            immediate_size: 0,
        });
        let layout_pipeline_sombra = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("sombra-sol"),
            bind_group_layouts: &[
                Some(&layout_sombra),
                Some(&layout_desenho),
                Some(&layout_ossos),
            ],
            immediate_size: 0,
        });
        // camada 2D: so o grupo de textura (sprite + branca + amostragem)
        let layout_pipeline_2d = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("camada-2d"),
            bind_group_layouts: &[Some(&layout_textura)],
            immediate_size: 0,
        });
        // efeitos: textura amostrada + uniforme (layout do fundo serve)
        let layout_pipeline_efeitos = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("efeitos"),
            bind_group_layouts: &[Some(&layout_textura), Some(&layout_fundo)],
            immediate_size: 0,
        });
        let modulo = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("desenho-v1"),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let modulo_fundo = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("fundo-ceu"),
            source: wgpu::ShaderSource::Wgsl(SHADER_FUNDO.into()),
        });
        let modulo_sombra = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("sombra-sol"),
            source: wgpu::ShaderSource::Wgsl(SHADER_SOMBRA.into()),
        });
        let modulo_2d = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("camada-2d"),
            source: wgpu::ShaderSource::Wgsl(SHADER_2D.into()),
        });
        let modulo_efeitos = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("efeitos"),
            source: wgpu::ShaderSource::Wgsl(SHADER_EFEITOS.into()),
        });
        // textura dummy branca 1x1 p/ desenho sem mapa
        let textura_branca = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("branca"),
            size: wgpu::Extent3d { width: 1, height: 1, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8UnormSrgb,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture: &textura_branca,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            &[255, 255, 255, 255],
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(4), rows_per_image: Some(1) },
            wgpu::Extent3d { width: 1, height: 1, depth_or_array_layers: 1 },
        );
        let vista_branca = textura_branca.create_view(&wgpu::TextureViewDescriptor::default());
        let amost_sombra = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("sombra"),
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            address_mode_w: wgpu::AddressMode::ClampToEdge,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            mipmap_filter: wgpu::MipmapFilterMode::Nearest,
            compare: Some(wgpu::CompareFunction::LessEqual),
            ..Default::default()
        });


        // ----- alvo + profundidade + leitura -----
        let textura = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("quadro"),
            size: wgpu::Extent3d {
                width: largura,
                height: altura,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let vista = textura.create_view(&wgpu::TextureViewDescriptor::default());
        // pos do palco (pos.rs): alvo MSAA/HDR, profundidade+stencil no
        // mesmo numero de amostras e a cadeia GTAO/bloom/bokeh/saida
        let pos = Pos::novo(
            &device,
            &queue,
            largura,
            altura,
            config_pos,
            &layout_desenho,
            &layout_ossos,
        );
        let bytes_por_linha = (largura * 4).div_ceil(256) * 256;
        // Dois quadros UHD/HD mantêm CPU e GPU sobrepostas. Evite a terceira
        // cópia alinhada se ela custaria pelo menos 7 MiB na V7.
        let fila = tamanho_fila(pos.config().versao >= 7, bytes_por_linha, altura);
        let leituras: Vec<wgpu::Buffer> = (0..fila)
            .map(|_| {
                device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("leitura"),
                    size: (bytes_por_linha * altura) as u64,
                    usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
                    mapped_at_creation: false,
                })
            })
            .collect();
        let tempos_query_set = if tem_tempos {
            Some(device.create_query_set(&wgpu::QuerySetDescriptor {
                label: Some("tempos-partes"),
                ty: wgpu::QueryType::Timestamp,
                count: MAX_MARCOS_TEMPO,
            }))
        } else {
            None
        };
        let tempos_buffers: Vec<(wgpu::Buffer, wgpu::Buffer)> = if tem_tempos {
            (0..fila)
                .map(|_| {
                    let tamanho = (MAX_MARCOS_TEMPO * 8) as u64;
                    (
                        device.create_buffer(&wgpu::BufferDescriptor {
                            label: Some("tempos-partes-resolve"),
                            size: tamanho,
                            usage: wgpu::BufferUsages::QUERY_RESOLVE
                                | wgpu::BufferUsages::COPY_SRC,
                            mapped_at_creation: false,
                        }),
                        device.create_buffer(&wgpu::BufferDescriptor {
                            label: Some("tempos-partes-leitura"),
                            size: tamanho,
                            usage: wgpu::BufferUsages::COPY_DST
                                | wgpu::BufferUsages::MAP_READ,
                            mapped_at_creation: false,
                        }),
                    )
                })
                .collect()
        } else {
            Vec::new()
        };
        let periodo_timestamp_ns = queue.get_timestamp_period();
        let identidade: [f32; 19] = [
            1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0,
            1.0, 1.0, 1.0,
        ];
        let instancia_unica = criar_buffer(
            &device, &queue, "instancia-unica", &bytes_f32(&identidade),
            wgpu::BufferUsages::VERTEX,
        );

        Ok(Self {
            device,
            queue,
            info,
            layout_global,
            layout_desenho,
            layout_ossos,
            layout_textura,
            layout_fundo,
            layout_sombra,
            grupo_ossos_vazio,
            layout_pipeline,
            layout_pipeline_fundo,
            layout_pipeline_sombra,
            layout_pipeline_2d,
            layout_pipeline_efeitos,
            modulo,
            modulo_fundo,
            modulo_sombra,
            modulo_2d,
            modulo_efeitos,
            vista_branca,
            amost_sombra,
            texturas: HashMap::new(),
            amostragens: HashMap::new(),
            sombra_mapa: None,
            textura,
            vista,
            pos,
            leituras,
            proxima_leitura: 0,
            bytes_por_linha,
            tempos_query_set,
            tempos_buffers,
            periodo_timestamp_ns,
            instancia_unica,
            buffers_instancias: HashMap::new(),
            buffers_pontos: HashMap::new(),
            grupos_textura: HashMap::new(),
            grupos_2d: HashMap::new(),
            prefixos_materiais: HashMap::new(),
            sem_ao_cenas: HashMap::new(),
            vidro_nos_cenas: HashMap::new(),
            malhas: HashMap::new(),
            pipelines: HashMap::new(),
            pipelines_sombra: HashMap::new(),
            pipeline_fundo: None,
            pipeline_2d: None,
            pipeline_efeitos: None,
            textura_canvas: None,
            buffer_global: None,
            grupo_global: None,
            buffer_uniformes: None,
            grupo_desenho: None,
            buffer_fundo: None,
            grupo_fundo: None,
            buffer_sombra: None,
            grupo_sombra: None,
            buffer_2d: None,
            buffers_ossos: HashMap::new(),
            elementos_2d_cache: HashMap::new(),
            caixas_geometria: HashMap::new(),
            caixas_instancias: HashMap::new(),
            frustum_cenas: HashMap::new(),
            sombra_cache: None,
            sombra_cache_hits: 0,
            sombra_cache_misses: 0,
            cortados_camera: 0,
            cortados_sombra: 0,
            msaa_nota,
        })
    }

    /// Amostragem por wrap do three (1000 repeat, 1001 clamp, 1002 espelho)
    /// e anisotropia exportada da textura (placas de canvas vem com 8;
    /// sem ela o texto minificado borra diferente do JS).
    fn amostragem(&mut self, wrap_s: i64, wrap_t: i64, anisotropia: u16) -> wgpu::Sampler {
        let anisotropia = anisotropia.clamp(1, 16);
        if let Some(amostragem) = self.amostragens.get(&(wrap_s, wrap_t, anisotropia)) {
            return amostragem.clone();
        }
        let modo = |v: i64| match v {
            1000 => wgpu::AddressMode::Repeat,
            1002 => wgpu::AddressMode::MirrorRepeat,
            _ => wgpu::AddressMode::ClampToEdge,
        };
        let amostragem = self.device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("textura"),
            address_mode_u: modo(wrap_s),
            address_mode_v: modo(wrap_t),
            address_mode_w: wgpu::AddressMode::ClampToEdge,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            mipmap_filter: wgpu::MipmapFilterMode::Linear,
            anisotropy_clamp: anisotropia,
            ..Default::default()
        });
        self.amostragens
            .insert((wrap_s, wrap_t, anisotropia), amostragem.clone());
        amostragem
    }

    /// Sobe a textura de canvas do pacote (etapa 11): descompacta o deflate,
    /// confere o hash dos pixels e gera mipmaps na CPU (media 2x2 dos bytes;
    /// o three gera na GPU — diferenca declarada, so no minificado).
    /// Cache por hash+colorSpace entre quadros.
    fn vista_textura(
        &mut self,
        pacote: &Pacote,
        hash: &str,
        srgb: bool,
    ) -> Resultado<wgpu::TextureView> {
        let chave = format!("{hash}|{}", if srgb { "srgb" } else { "linear" });
        if let Some(vista) = self.texturas.get(&chave) {
            return Ok(vista.clone());
        }
        let textura = pacote
            .texturas
            .iter()
            .find(|t| t.hash == hash)
            .ok_or_else(|| format!("textura {hash} nao esta no registry do pacote"))?;
        let dados = pacote.dados_secao(TIPO_TEXTURAS);
        let comprimido = &dados[textura.offset..textura.offset + textura.tamanho];
        let pixels = crate::inflate::descomprimir(comprimido, textura.tamanho_descomprimido)
            .map_err(|e| format!("textura {}: {e}", &hash[..8.min(hash.len())]))?;
        if crate::sha256::hex(&crate::sha256::sha256(&pixels)) != hash {
            return Err(format!("textura {}: hash dos pixels nao bate", &hash[..8.min(hash.len())]));
        }
        let (largura, altura) = (textura.largura as u32, textura.altura as u32);
        let niveis = niveis_mipmap(largura, altura);
        let gpu = self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("textura-canvas"),
            size: wgpu::Extent3d { width: largura, height: altura, depth_or_array_layers: 1 },
            mip_level_count: niveis,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: if srgb {
                wgpu::TextureFormat::Rgba8UnormSrgb
            } else {
                wgpu::TextureFormat::Rgba8Unorm
            },
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        let mut nivel_pixels = pixels;
        let (mut w, mut h) = (largura, altura);
        for nivel in 0..niveis {
            self.queue.write_texture(
                wgpu::TexelCopyTextureInfo {
                    texture: &gpu,
                    mip_level: nivel,
                    origin: wgpu::Origin3d::ZERO,
                    aspect: wgpu::TextureAspect::All,
                },
                &nivel_pixels,
                wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(w * 4),
                    rows_per_image: Some(h),
                },
                wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
            );
            if nivel + 1 < niveis {
                nivel_pixels = reduzir_mipmap(&nivel_pixels, w, h);
                w = (w / 2).max(1);
                h = (h / 2).max(1);
            }
        }
        let vista = gpu.create_view(&wgpu::TextureViewDescriptor::default());
        self.texturas.insert(chave, vista.clone());
        Ok(vista)
    }

    fn linha_placa(&self) -> String {
        let nota = match &self.msaa_nota {
            Some(nota) => format!(" | {nota}"),
            None => String::new(),
        };
        format!(
            "placa: {} | backend: {:?} | driver: {} {}{nota}\n",
            self.info.name, self.info.backend, self.info.driver, self.info.driver_info
        )
    }

    /// V6.17: instancias de um no Points (1 por ponto: translacao + cor de
    /// vertice), subidas de novo so quando a geometria do no muda.
    fn instancias_pontos(&mut self, pacote: &Pacote, cena: usize, no: usize, geo_indice: usize) -> (wgpu::Buffer, u32, bool) {
        if let Some((geo, buffer, total, tem_cor)) = self.buffers_pontos.get(&(cena, no)) {
            if *geo == geo_indice {
                return (buffer.clone(), *total, *tem_cor);
            }
        }
        let geo = &pacote.geometrias[geo_indice];
        let posicoes = atributo_vec3(pacote, geo, "position").unwrap_or_default();
        let cores = atributo_vec3(pacote, geo, "color");
        let dados = instancias_de_pontos(&posicoes, cores.as_deref());
        let buffer = criar_buffer(&self.device, &self.queue, "pontos", &bytes_f32(&dados), wgpu::BufferUsages::VERTEX);
        let saida = (buffer.clone(), posicoes.len() as u32, cores.is_some());
        self.buffers_pontos.insert((cena, no), (geo_indice, buffer, saida.1, saida.2));
        saida
    }

    /// Caixa local da geometria (posicoes f32 do pacote), cacheada.
    /// None (sem position f32 ou nao-finito) = nunca corta.
    fn caixa_geometria(&mut self, pacote: &Pacote, geo_indice: usize) -> Option<Caixa> {
        if let Some(caixa) = self.caixas_geometria.get(&geo_indice) {
            return *caixa;
        }
        let geo = &pacote.geometrias[geo_indice];
        let caixa = atributo(geo, "position").and_then(|a| {
            if a.item_size < 3
                || a.tipo_original != "Float32Array"
                || a.codificacao == "normal-i8"
                || a.codificacao == "cor-u8"
                || a.count == 0
            {
                return None;
            }
            let dados = pacote.dados_secao(TIPO_GEOMETRIA);
            let mut min = [f64::INFINITY; 3];
            let mut max = [f64::NEG_INFINITY; 3];
            for i in 0..a.count {
                for c in 0..3 {
                    let v = f32le(dados, a.offset + (i * a.item_size + c) * 4) as f64;
                    if !v.is_finite() {
                        return None;
                    }
                    min[c] = min[c].min(v);
                    max[c] = max[c].max(v);
                }
            }
            Some(Caixa { min, max })
        });
        self.caixas_geometria.insert(geo_indice, caixa);
        caixa
    }

    /// Caixa local (pre-modelo) da uniao das instancias, cacheada pelo
    /// conjunto (offset/tamanho na secao + geometria).
    fn caixa_instancias(
        &mut self,
        pacote: &Pacote,
        geo_indice: usize,
        caixa_geo: Caixa,
        inst: &crate::pacote::Instancias,
    ) -> Option<Caixa> {
        let chave = (inst.matrizes_offset, inst.matrizes_tamanho, geo_indice);
        if let Some(caixa) = self.caixas_instancias.get(&chave) {
            return *caixa;
        }
        let dados = pacote.dados_secao(TIPO_INSTANCIAS);
        let matrizes = &dados[inst.matrizes_offset..inst.matrizes_offset + inst.matrizes_tamanho];
        let mut uniao: Option<Caixa> = None;
        for k in 0..inst.count {
            let mut m = [0f64; 16];
            for (c, valor) in m.iter_mut().enumerate() {
                *valor = f32le(matrizes, (k * 16 + c) * 4) as f64;
            }
            if !m.iter().all(|v| v.is_finite()) {
                self.caixas_instancias.insert(chave, None);
                return None;
            }
            let caixa = caixa_transformada(&caixa_geo, &m);
            uniao = Some(match uniao {
                Some(atual) => unir_caixas(atual, caixa),
                None => caixa,
            });
        }
        self.caixas_instancias.insert(chave, uniao);
        uniao
    }

    /// Prefixo de contagens de material do no (soma das anteriores,
    /// 65535 fora), precomputado uma vez: estado_no era O(quadros) por
    /// quadro nos nos com trilha de material.
    fn prefixo_materiais(
        &mut self,
        pacote: &Pacote,
        cena: &Cena,
        cena_indice: usize,
        no_indice: usize,
    ) -> Option<&[u32]> {
        let trilha = cena
            .trilha_por_no
            .get(no_indice)
            .copied()
            .flatten()
            .map(|ti| &cena.trilhas[ti])?;
        let (offset_contagens, _, quadros) = trilha.materiais?;
        let chave = (cena_indice, no_indice);
        if !self.prefixos_materiais.contains_key(&chave) {
            let trilhas = pacote.dados_secao(TIPO_TRILHAS);
            let mut prefixo = Vec::with_capacity(quadros);
            let mut soma = 0u32;
            for q in 0..quadros {
                prefixo.push(soma);
                let pos = offset_contagens + q * 2;
                let contagem = u16::from_le_bytes([trilhas[pos], trilhas[pos + 1]]);
                if contagem != 65535 {
                    soma += contagem as u32;
                }
            }
            self.prefixos_materiais.insert(chave, prefixo);
        }
        self.prefixos_materiais.get(&chave).map(|v| v.as_slice())
    }

    async fn quadro(&mut self, pacote: &Pacote, pedido: &Pedido) -> Resultado<Quadro> {
        let pendente = self.submeter(pacote, pedido, true).await?;
        self.colher(pendente)
    }

    /// Colhe um quadro submetido: espera a GPU, copia os pixels do buffer
    /// de leitura do slot e desmapeia p/ o slot voltar ao rodizio.
    fn colher(&mut self, pendente: QuadroPendente) -> Resultado<Quadro> {
        // espera so a submissao deste quadro (as seguintes seguem na GPU)
        let _ = self.device.poll(wgpu::PollType::Wait {
            submission_index: Some(pendente.submissao.clone()),
            timeout: None,
        });
        pendente
            .rx
            .recv()
            .map_err(|_| "leitura de volta nao respondeu".to_string())?
            .map_err(|e| format!("leitura de volta falhou: {e}"))?;
        let buffer = &self.leituras[pendente.slot];
        let fatia = buffer.slice(..);
        let dados = fatia
            .get_mapped_range()
            .map_err(|e| format!("nao consegui ler os pixels: {e}"))?;
        let inicio_copia = Instant::now();
        let mut pixels =
            Vec::with_capacity((pendente.largura * pendente.altura * 4) as usize);
        for linha in 0..pendente.altura as usize {
            let inicio = linha * self.bytes_por_linha as usize;
            pixels.extend_from_slice(
                &dados[inicio..inicio + pendente.largura as usize * 4],
            );
        }
        let copia_ms = inicio_copia.elapsed().as_secs_f64() * 1000.0;
        drop(dados);
        buffer.unmap();
        // tempos por parte do slot (resolve+mapa pedidos no submit;
        // falha aqui vira "sem timestamp", nunca quebra o quadro)
        let partes = self.ler_tempos_partes(
            pendente.slot,
            &pendente.rotulos_tempos,
            pendente.rx_tempos,
        );
        Ok(Quadro {
            pixels,
            contagem: pendente.contagem,
            desenho_ms: pendente.inicio_desenho.elapsed().as_secs_f64() * 1000.0,
            preparo_ms: pendente.preparo_ms,
            partes,
            copia_ms,
        })
    }

    /// Le os timestamps resolvidos do slot e agrega por parte. O mapa
    /// foi pedido no submit (junto do da leitura) e a submissao do
    /// quadro ja foi esperada no colher; qualquer falha devolve None
    /// (declarado), sem esperar a fila inteira (pipeline intacto).
    fn ler_tempos_partes(
        &self,
        slot: usize,
        rotulos: &[&'static str],
        rx: Option<std::sync::mpsc::Receiver<Result<(), wgpu::BufferAsyncError>>>,
    ) -> Option<TemposPartes> {
        let buffer = &self.tempos_buffers.get(slot)?.1;
        rx?.recv().ok()?.ok()?;
        let dados = buffer.slice(..).get_mapped_range().ok()?;
        let marcos: Vec<u64> = dados
            .chunks_exact(8)
            .map(|b| u64::from_le_bytes(b.try_into().unwrap()))
            .collect();
        drop(dados);
        buffer.unmap();
        agregar_tempos_partes(rotulos, &marcos, self.periodo_timestamp_ns)
    }

    /// Descarta quadros em voo apos erro (colhe e joga fora, sem propagar).
    fn descartar(&mut self, em_voo: &mut std::collections::VecDeque<QuadroPendente>) {
        while let Some(pendente) = em_voo.pop_front() {
            let _ = self.colher(pendente);
        }
    }

    async fn submeter(
        &mut self,
        pacote: &Pacote,
        pedido: &Pedido,
        detalhar_contagem: bool,
    ) -> Resultado<QuadroPendente> {
        let inicio_preparo = Instant::now();
        // ----- cena do manifesto (cameraBase/fundoBase/luzesBase/grupos) -----
        let cena = &pacote.cenas[pedido.cena];
        let cena_manifesto = pacote
            .manifesto
            .get("cenas")
            .and_then(|c| c.as_lista())
            .and_then(|lista| lista.get(pedido.cena))
            .ok_or("manifesto sem a cena pedida")?;
        let camera_base = cena_manifesto.get("cameraBase");
        let near = numero(camera_base.and_then(|c| c.get("near"))).unwrap_or(0.5);
        let far = numero(camera_base.and_then(|c| c.get("far"))).unwrap_or(900.0);
        let camera = pacote.camera_quadro(cena, pedido.quadro);
        let fundo_nevoa = fundo_nevoa_quadro(pacote, cena, pedido.quadro);
        let fundo_base = lista3(cena_manifesto.get("fundoBase")).unwrap_or([0.0, 0.0, 0.0]);
        let fundo = if fundo_nevoa[0].is_finite() {
            [fundo_nevoa[0], fundo_nevoa[1], fundo_nevoa[2]]
        } else {
            fundo_base
        };
        let nevoa = if fundo_nevoa[3].is_finite() && fundo_nevoa[6].is_finite() {
            Some(([fundo_nevoa[3], fundo_nevoa[4], fundo_nevoa[5]], fundo_nevoa[6], fundo_nevoa[7]))
        } else {
            None
        };

        // ----- luzes do quadro -----
        let mut luz_dir = [0.0f64, 1.0, 0.0];
        let mut luz_cor = [1.0f64, 1.0, 1.0];
        let mut luz_intensidade = 0.0f64;
        // etapa 11: posicao/alvo/caixa de sombra do sol (trilha de luzes)
        let mut sol: Option<([f64; 3], [f64; 3], [f64; 6])> = None;
        let mut ceu = [0.0f64; 3];
        let mut chao = [0.0f64; 3];
        // pontuais (posicao, distancia, cor*intensidade, decay) e contagens
        // declaradas: spot e pontual alem do teto nao somem em silencio
        let mut pontuais: Vec<([f64; 3], f64, [f64; 3], f64)> = Vec::new();
        let mut pontuais_fora = 0usize;
        let mut spots_fora = 0usize;
        let (mut intensidade_ambiente, mut exposicao) = ambiente_da_cena(cena_manifesto);
        // V7, horario dinamico: valores do quadro no lugar dos da cena
        let ambiente_quadro = ambiente_dinamico_quadro(cena_manifesto, pedido.quadro);
        if let Some(a) = ambiente_quadro {
            (intensidade_ambiente, exposicao) = (a[0], a[1]);
        }
        let luzes_base = cena_manifesto
            .get("luzesBase")
            .and_then(|l| l.as_lista())
            .unwrap_or(&[]);
        for (i, luz) in luzes_quadro(pacote, cena, pedido.quadro).iter().enumerate() {
            let tipo = cena.luzes_tipos.get(i).map(|s| s.as_str()).unwrap_or("");
            let cor = [luz[0], luz[1], luz[2]];
            let intensidade = if luz[3].is_finite() { luz[3] } else { 0.0 };
            match tipo {
                "DirectionalLight" => {
                    let pos = [luz[4], luz[5], luz[6]];
                    let alvo = [luz[7], luz[8], luz[9]];
                    luz_dir = normalizar3([pos[0] - alvo[0], pos[1] - alvo[1], pos[2] - alvo[2]]);
                    luz_cor = cor;
                    luz_intensidade = intensidade;
                    let caixa = [luz[10], luz[11], luz[12], luz[13], luz[14], luz[15]];
                    if caixa.iter().all(|v| v.is_finite()) && intensidade > 0.0 {
                        sol = Some((pos, alvo, caixa));
                    }
                }
                "HemisphereLight" => {
                    ceu = [cor[0] * intensidade, cor[1] * intensidade, cor[2] * intensidade];
                    let cor_chao = luzes_base
                        .iter()
                        .find(|l| l.get("tipo").and_then(|t| t.as_texto()) == Some("HemisphereLight"))
                        .and_then(|l| lista3(l.get("corChao")))
                        .unwrap_or(cor);
                    let cor_chao = ambiente_quadro.map_or(cor_chao, |a| [a[2], a[3], a[4]]);
                    chao = [
                        cor_chao[0] * intensidade,
                        cor_chao[1] * intensidade,
                        cor_chao[2] * intensidade,
                    ];
                }
                "AmbientLight" => {
                    // irradiancia constante: entra no hemisferio (ceu e chao)
                    for k in 0..3 {
                        ceu[k] += cor[k] * intensidade;
                        chao[k] += cor[k] * intensidade;
                    }
                }
                "PointLight" => {
                    if intensidade > 0.0 {
                        if pontuais.len() < MAX_PONTUAIS {
                            // distancia/decay nao vao na trilha: luzesBase
                            // na mesma ordem da trilha (guardado pelo tipo)
                            let base = luzes_base.get(i).filter(|l| {
                                l.get("tipo").and_then(|t| t.as_texto()) == Some("PointLight")
                            });
                            let distancia =
                                numero(base.and_then(|l| l.get("distancia"))).unwrap_or(0.0);
                            let decay =
                                numero(base.and_then(|l| l.get("decay"))).unwrap_or(2.0);
                            pontuais.push((
                                [luz[4], luz[5], luz[6]],
                                distancia,
                                [
                                    cor[0] * intensidade,
                                    cor[1] * intensidade,
                                    cor[2] * intensidade,
                                ],
                                decay,
                            ));
                        } else {
                            pontuais_fora += 1;
                        }
                    }
                }
                "SpotLight" => {
                    if intensidade > 0.0 {
                        spots_fora += 1;
                    }
                }
                _ => {}
            }
        }
        // bias/normalBias/tamanho do mapa: luzesBase (palco.js/exportador)
        let sombra_base = luzes_base
            .iter()
            .find(|l| l.get("tipo").and_then(|t| t.as_texto()) == Some("DirectionalLight"))
            .and_then(|l| l.get("sombra"));
        let sombra_bias = numero(sombra_base.and_then(|v| v.get("bias"))).unwrap_or(-0.0004);
        let sombra_normal_bias =
            numero(sombra_base.and_then(|v| v.get("normalBias"))).unwrap_or(0.04);
        let sombra_mapa_tamanho = sombra_base
            .and_then(|v| v.get("mapa"))
            .and_then(|v| v.as_lista())
            .and_then(|lista| lista.first())
            .and_then(|v| v.as_usize())
            .unwrap_or(2048)
            // palco/perfil: 1024 economico, 1536 equilibrado/basica-media
            // sem perfil, 2048 alto, 4096 ultra (antes cortava em 2048)
            .clamp(512, 4096) as u32;
        // No ultra V7 ajuste o atlas ao destino. Arredonde para blocos de
        // 256 com margem de 1,4 texel por pixel do maior eixo. A projeção,
        // o filtro e o conjunto de sombras continuam os mesmos.
        let sombra_mapa_tamanho = if self.pos.config().versao >= 7 && self.pos.config().qualidade == "maxima" {
            let lado = pedido.largura.max(pedido.altura) as u32;
            let alvo = ((lado * 7 + 1279) / 1280 * 256).clamp(2048, 4096);
            sombra_mapa_tamanho.min(alvo)
        } else {
            sombra_mapa_tamanho
        };
        if luz_intensidade == 0.0 && ceu == [0.0; 3] && pontuais.is_empty() {
            // sem luz no pacote: sol+hemisferio do palco (dia) p/ nao sair
            // preto — valores ja no modo fisico (o shader divide por pi)
            luz_dir = normalizar3([-0.5, 1.0, 0.7]);
            luz_intensidade = 2.2;
            ceu = [0.88, 0.88, 0.88];
            chao = [0.24, 0.31, 0.16];
        }

        // ----- montar lista de desenhos -----
        let mundo = pacote.matrizes_mundo(cena, pedido.quadro);
        let mut contagem = Contagem::default();
        contagem.sem_detalhe = !detalhar_contagem;
        if !contagem.sem_detalhe {
            contagem.notar(&self.pos.config().resumo());
            contagem.notar(&format!(
                "luz fisica do three (difuso/pi, GGX, {} pontuais, ambiente RoomEnvironment aproximado x{intensidade_ambiente}, exposicao {exposicao})",
                pontuais.len()
            ));
        }
        if pontuais_fora > 0 && !contagem.sem_detalhe {
            contagem.simplificar(&format!(
                "{pontuais_fora} luz(es) pontual(is) alem das {MAX_PONTUAIS} primeiras nao aplicadas"
            ));
        }
        if spots_fora > 0 && !contagem.sem_detalhe {
            contagem.simplificar(&format!(
                "{spots_fora} SpotLight(s) nao aplicadas (cone nao exportado p/ o desenho)"
            ));
        }
        if self.pos.config().grao > 0.0 && !self.pos.config().composer() {
            contagem.notar("grao pedido mas sem composer (basica): nao aplicado, como no palco");
        }
        // semAO do palco: tampas/contadores/cascas fora do G-buffer do GTAO
        // (estatico por cena: cacheado, nao reler o manifesto por quadro).
        // A marca costuma estar no Group: herda p/ a subarvore toda,
        // como esconder o grupo no JS (ver sem_ao_efetivo).
        let sem_ao = match self.sem_ao_cenas.get(&pedido.cena) {
            Some(v) => v.clone(),
            None => {
                let proprios = cena_manifesto
                    .get("nos")
                    .and_then(|n| n.as_lista())
                    .map(|nos| {
                        nos.iter()
                            .map(|no| {
                                no.get("userData")
                                    .and_then(|u| u.get("semAO"))
                                    .and_then(|v| v.as_bool())
                                    .unwrap_or(false)
                            })
                            .collect::<Vec<bool>>()
                    })
                    .unwrap_or_default();
                let pais: Vec<i64> = cena.nos.iter().map(|no| no.pai).collect();
                let v = std::rc::Rc::new(sem_ao_efetivo(&proprios, &pais));
                self.sem_ao_cenas.insert(pedido.cena, v.clone());
                v
            }
        };
        // frustumCulled=false do manifesto: nunca corta (estatico por cena)
        let cortavel = match self.frustum_cenas.get(&pedido.cena) {
            Some(v) => v.clone(),
            None => {
                let v = std::rc::Rc::new(
                    cena_manifesto
                        .get("nos")
                        .and_then(|n| n.as_lista())
                        .map(|nos| {
                            nos.iter()
                                .map(|no| {
                                    no.get("frustumCulled")
                                        .and_then(|v| v.as_bool())
                                        != Some(false)
                                })
                                .collect::<Vec<bool>>()
                        })
                        .unwrap_or_default(),
                );
                self.frustum_cenas.insert(pedido.cena, v.clone());
                v
            }
        };
        let mut visivel_efetivo = vec![false; cena.nos.len()];
        // groupOrder do three: renderOrder do Group ancestral mais
        // perto (um Group interno sobrescreve o externo; Mesh no
        // caminho nao muda nada)
        let mut grupo_render_order = vec![0i64; cena.nos.len()];
        let mut estados: Vec<EstadoNo> = Vec::with_capacity(cena.nos.len());
        for i in 0..cena.nos.len() {
            let prefixo = self.prefixo_materiais(pacote, cena, pedido.cena, i);
            let estado = estado_no(pacote, cena, i, pedido.quadro, prefixo);
            let pai = cena.nos[i].pai;
            let pai_visivel = pai < 0 || visivel_efetivo[pai as usize];
            visivel_efetivo[i] = estado.visivel && pai_visivel;
            grupo_render_order[i] = if pai < 0 {
                0
            } else if cena.nos[pai as usize].tipo == "Group" {
                cena.nos[pai as usize].render_order
            } else {
                grupo_render_order[pai as usize]
            };
            estados.push(estado);
        }
        // frente da camera p/ a profundidade de ordenacao (z de clip)
        let frente_camera = normalizar3([
            camera[3] - camera[0],
            camera[4] - camera[1],
            camera[5] - camera[2],
        ]);

        // V7.2 vidro/reflexo: so pacote "versao": 7 (V1-V6 desenham igual)
        let v7 = pacote
            .manifesto
            .get("storyboard")
            .and_then(|s| s.get("versao"))
            .and_then(|v| v.as_numero())
            .unwrap_or(0.0)
            >= 7.0;
        let vidro_nos = if v7 {
            match self.vidro_nos_cenas.get(&pedido.cena) {
                Some(v) => v.clone(),
                None => {
                    let v = std::rc::Rc::new(
                        cena_manifesto
                            .get("nos")
                            .and_then(|n| n.as_lista())
                            .map(|nos| {
                                nos.iter()
                                    .map(|no| {
                                        let ud = no.get("userData");
                                        let vidro = ud
                                            .and_then(|u| u.get("vidro"))
                                            .map(|v| v.as_bool() != Some(false))
                                            .unwrap_or(false);
                                        let reflexo = numero(ud.and_then(|u| u.get("reflexo")))
                                            .map(|r| r.clamp(0.0, 1.0) as f32)
                                            .unwrap_or(-1.0);
                                        (vidro, reflexo)
                                    })
                                    .collect::<Vec<(bool, f32)>>()
                            })
                            .unwrap_or_default(),
                    );
                    self.vidro_nos_cenas.insert(pedido.cena, v.clone());
                    v
                }
            }
        } else {
            std::rc::Rc::new(Vec::new())
        };
        let vento_quadro = vento_do_quadro(cena_manifesto, pedido.quadro);
        let mut desenhos: Vec<Desenho> = Vec::new();
        let mut uniformes: Vec<u8> = Vec::new();
        let mut ceu_domo: Option<([f64; 3], [f64; 3], Option<CeuV5>)> = None; // (topo, horizonte, V5)

        for (i, no) in cena.nos.iter().enumerate() {
            let estado = &estados[i];
            let Some(geo_indice) = estado.geometria else {
                continue; // grupo/objeto sem geometria: nao e desenho nem pulo
            };
            if no.camadas & 1 == 0 {
                contagem.pular("fora das camadas de desenho (peca original fundida no corpo)");
                continue;
            }
            if !visivel_efetivo[i] {
                contagem.pular("invisivel neste quadro (ou pai invisivel)");
                continue;
            }
            let ponto = no.tipo == "Points";
            if no.tipo != "Mesh" && no.tipo != "SkinnedMesh" && !ponto {
                if !contagem.sem_detalhe {
                    contagem.pular(&format!("tipo {} nao desenhado nesta fatia", no.tipo));
                }
                continue;
            }
            let Some(materiais) = &estado.materiais else {
                contagem.pular("sem material neste quadro");
                continue;
            };
            if materiais.is_empty() {
                contagem.pular("lista de materiais vazia");
                continue;
            }
            // faixas: grupos do manifesto se houver material por grupo
            let geo_manifesto = pacote
                .manifesto
                .get("geometrias")
                .and_then(|g| g.as_lista())
                .and_then(|lista| lista.get(geo_indice));
            let grupos = geo_manifesto
                .and_then(|g| g.get("grupos"))
                .and_then(|g| g.as_lista())
                .unwrap_or(&[]);
            let geo = &pacote.geometrias[geo_indice];
            let total = geo
                .indice
                .map(|(_, _, count)| count)
                .unwrap_or(geo.vertices);
            let faixas: Vec<(u32, u32, usize)> = if ponto {
                vec![(0, 6, materiais[0])] // quadrado instanciado, 1 instancia por ponto
            } else if materiais.len() > 1 && !grupos.is_empty() {
                grupos
                    .iter()
                    .filter_map(|grupo| {
                        let start = grupo.get("start")?.as_usize()? as u32;
                        let count = grupo.get("count")?.as_usize()? as u32;
                        let mi = grupo.get("materialIndex")?.as_usize()?;
                        let material = *materiais.get(mi)?;
                        Some((start, count, material))
                    })
                    .collect()
            } else {
                vec![(0, total as u32, materiais[0])]
            };

            let instancias_chave = match &estado.instancias {
                Some(inst) if inst.count > 0 => (inst.matrizes_offset, inst.matrizes_tamanho),
                _ => (usize::MAX, 0),
            };
            // instancias (ou identidade unica): dado estatico do pacote,
            // buffer subido uma vez e reusado entre quadros (antes nascia
            // um buffer + write_buffer por no, todo quadro)
            let (buffer_instancias, total_instancias, tem_cor_instancia) = if ponto {
                self.instancias_pontos(pacote, pedido.cena, i, geo_indice)
            } else { match &estado.instancias {
                Some(inst) if inst.count > 0 => {
                    let chave = (
                        inst.matrizes_offset,
                        inst.matrizes_tamanho,
                        inst.cores_offset,
                        inst.cores_tamanho,
                    );
                    match self.buffers_instancias.get(&chave) {
                        Some((buffer, total, tem_cor)) => (buffer.clone(), *total, *tem_cor),
                        None => {
                            let dados = pacote.dados_secao(TIPO_INSTANCIAS);
                            let matrizes = &dados[inst.matrizes_offset
                                ..inst.matrizes_offset + inst.matrizes_tamanho];
                            let mut intercalado: Vec<f32> =
                                Vec::with_capacity(inst.count * 19);
                            for k in 0..inst.count {
                                for c in 0..16 {
                                    intercalado.push(f32le(matrizes, (k * 16 + c) * 4));
                                }
                                let cor = match inst.cores_offset {
                                    Some(offset) => {
                                        let cores =
                                            &dados[offset..offset + inst.cores_tamanho];
                                        [
                                            f32le(cores, (k * 3) * 4),
                                            f32le(cores, (k * 3 + 1) * 4),
                                            f32le(cores, (k * 3 + 2) * 4),
                                        ]
                                    }
                                    None => [1.0, 1.0, 1.0],
                                };
                                intercalado.extend_from_slice(&cor);
                            }
                            let buffer = criar_buffer(
                                &self.device, &self.queue, "instancias",
                                &bytes_f32(&intercalado), wgpu::BufferUsages::VERTEX,
                            );
                            let entrada =
                                (buffer, inst.count as u32, inst.cores_offset.is_some());
                            let saida = (entrada.0.clone(), entrada.1, entrada.2);
                            self.buffers_instancias.insert(chave, entrada);
                            saida
                        }
                    }
                }
                _ => (self.instancia_unica.clone(), 1, false),
            } };

            // skinning (etapa 8): matriz de osso = mundo da peca original x
            // inversa x ligacao; peca escondida (ou pai) zera o osso, igual
            // ao skeleton.update() do kit. Modelo vira identidade (a matriz
            // do no se cancela, como no bindMode attached do three).
            let tem_skin = atributo(geo, "skinIndex").is_some()
                && atributo(geo, "skinWeight").is_some();
            let mut ossos_assinatura = 0u64;
            let (usa_skinning, grupo_ossos) =
                if no.tipo == "SkinnedMesh" && !no.ossos.is_empty() && tem_skin {
                    let ligacao = no.matriz_ligacao.unwrap_or(IDENTIDADE64);
                    let mut dados: Vec<f32> = Vec::with_capacity(no.ossos.len() * 16);
                    for (k, osso) in no.ossos.iter().enumerate() {
                        let inversa = no
                            .ossos_inversas
                            .as_ref()
                            .and_then(|lista| lista.get(k).copied())
                            .unwrap_or(IDENTIDADE64);
                        let m = matriz_osso(
                            &mundo[*osso], &inversa, &ligacao, visivel_efetivo[*osso],
                        );
                        dados.extend(m.iter().map(|v| *v as f32));
                    }
                    for valor in &dados {
                        ossos_assinatura =
                            misturar_assinatura(ossos_assinatura, valor.to_bits() as u64);
                    }
                    let dados_bytes = bytes_f32(&dados);
                    // o indice do no e por cena: na troca de cena o mesmo i pode ser outro
                    // SkinnedMesh com mais ossos -> buffer menor e recriado (antes estourava)
                    let grupo = match self.buffers_ossos.get(&i) {
                        Some((buffer, grupo)) if buffer.size() >= dados_bytes.len() as u64 => {
                            self.queue.write_buffer(buffer, 0, &dados_bytes);
                            grupo.clone()
                        }
                        _ => {
                            let buffer = criar_buffer(
                                &self.device, &self.queue, "ossos",
                                &dados_bytes, wgpu::BufferUsages::STORAGE,
                            );
                            let grupo = self.device.create_bind_group(
                                &wgpu::BindGroupDescriptor {
                                    label: Some("ossos"),
                                    layout: &self.layout_ossos,
                                    entries: &[wgpu::BindGroupEntry {
                                        binding: 0,
                                        resource: buffer.as_entire_binding(),
                                    }],
                                },
                            );
                            self.buffers_ossos.insert(i, (buffer, grupo.clone()));
                            grupo
                        }
                    };
                    contagem.notar("skinning aplicado (ossos do pacote)");
                    (true, Some(grupo))
                } else {
                    if no.tipo == "SkinnedMesh" {
                        contagem.simplificar(
                            "SkinnedMesh sem ossos/skin exportados (pose base)",
                        );
                    }
                    (false, None)
                };

            // esfera no mundo p/ corte por frustum; skinned (ossos movem
            // os vertices) e frustumCulled=false nunca cortam
            let esfera_no = if usa_skinning || ponto || !cortavel.get(i).copied().unwrap_or(true) {
                None
            } else {
                self.caixa_geometria(pacote, geo_indice).and_then(|caixa_geo| {
                    let caixa_local = match &estado.instancias {
                        Some(inst) if inst.count > 0 => {
                            self.caixa_instancias(pacote, geo_indice, caixa_geo, inst)?
                        }
                        _ => caixa_geo,
                    };
                    esfera_da_caixa(&caixa_transformada(&caixa_local, &mundo[i]))
                })
            };
            let mut desenhou_no = false;
            for (inicio, quantidade, material_indice) in faixas {
                let material = &pacote.materiais[material_indice];
                let descricao = &material.descricao;
                if material.tipo == "ShaderMaterial" {
                    // etapa 11: o domo do ceu (uniforms topo/horizonte) vira
                    // degrade de fundo; outro ShaderMaterial segue pulado
                    let uniforms = descricao.get("uniforms");
                    let topo = lista3(uniforms.and_then(|u| u.get("topo")));
                    let horizonte = lista3(uniforms.and_then(|u| u.get("horizonte")));
                    if let (Some(topo), Some(horizonte)) = (topo, horizonte) {
                        let uniforme = |nome: &str| uniforms.and_then(|u| u.get(nome));
                        let v5 = match (lista3(uniforme("meio")), lista3(uniforme("solDir")), lista3(uniforme("solCor"))) {
                            (Some(meio), Some(sol), Some(cor)) => {
                                Some((meio, sol, cor, uniforme("brilhoSol").and_then(|v| v.as_numero()).unwrap_or(0.0)))
                            }
                            _ => None,
                        };
                        ceu_domo = Some((topo, horizonte, v5));
                        contagem.notar("ceu em degrade do domo (topo/horizonte)");
                    } else {
                        contagem.pular("ShaderMaterial (GLSL nao exportado)");
                    }
                    continue;
                }
                // V7.2: MeshPhysicalMaterial desenha como Standard (transmission vira vidro na V7)
                let fisico = material.tipo == "MeshPhysicalMaterial";
                if material.tipo != "MeshStandardMaterial" && material.tipo != "MeshBasicMaterial"
                    && !fisico
                    && !(ponto && material.tipo == "PointsMaterial")
                {
                    if !contagem.sem_detalhe {
                        contagem.pular(&format!(
                            "material {} nao desenhado nesta fatia",
                            material.tipo
                        ));
                    }
                    continue;
                }
                let Some(cor) = lista3(descricao.get("color")) else {
                    contagem.pular("material sem cor");
                    continue;
                };
                // etapa 11: mapa difuso/emissivo de canvas com pixels no pacote
                // (hash, srgb) do mapa/emissivo: a vista e o bind group
                // sao cacheados por essa chave (estatico entre quadros)
                let mut mapa_info: Option<(String, bool)> = None;
                let mut emissivo_info: Option<(String, bool)> = None;
                let mut uv_repeat = [1.0f64, 1.0];
                let mut uv_offset = [0.0f64, 0.0];
                let mut flip_y = true;
                let mut wrap = (1001i64, 1001i64);
                // um sampler p/ mapa+emissivo: vale a maior anisotropia
                let mut anisotropia = 1u16;
                for (campo, destino) in [("map", 0), ("emissiveMap", 1)] {
                    let Some(desc_textura) = descricao.get(campo) else { continue };
                    if let Some(a) = numero(desc_textura.get("anisotropy")) {
                        if a.is_finite() && a > 1.0 {
                            anisotropia = anisotropia.max((a.round() as u16).clamp(1, 16));
                        }
                    }
                    let hash = desc_textura.get("pixelsHash").and_then(|v| v.as_texto());
                    match hash {
                        Some(hash) => {
                            let srgb = desc_textura
                                .get("colorSpace")
                                .and_then(|v| v.as_texto())
                                == Some("srgb");
                            if destino == 0 {
                                mapa_info = Some((hash.to_string(), srgb));
                                contagem.notar("textura de canvas aplicada (mapa difuso)");
                            } else {
                                emissivo_info = Some((hash.to_string(), srgb));
                                contagem.notar("textura de canvas aplicada (mapa emissivo)");
                            }
                            if destino == 0 || mapa_info.is_none() {
                                if let Some(r) = desc_textura.get("repeat").and_then(|v| v.as_lista()) {
                                    uv_repeat = [
                                        r.first().and_then(|v| v.as_numero()).unwrap_or(1.0),
                                        r.get(1).and_then(|v| v.as_numero()).unwrap_or(1.0),
                                    ];
                                }
                                if let Some(o) = desc_textura.get("offset").and_then(|v| v.as_lista()) {
                                    uv_offset = [
                                        o.first().and_then(|v| v.as_numero()).unwrap_or(0.0),
                                        o.get(1).and_then(|v| v.as_numero()).unwrap_or(0.0),
                                    ];
                                }
                                flip_y = desc_textura
                                    .get("flipY")
                                    .and_then(|v| v.as_bool())
                                    .unwrap_or(true);
                                wrap = (
                                    desc_textura.get("wrapS").and_then(|v| v.as_i64()).unwrap_or(1001),
                                    desc_textura.get("wrapT").and_then(|v| v.as_i64()).unwrap_or(1001),
                                );
                            }
                        }
                        None => contagem.simplificar(
                            "textura sem pixels no pacote (desenha sem mapa)",
                        ),
                    }
                }
                for campo in ["alphaMap", "roughnessMap", "metalnessMap", "aoMap", "bumpMap", "normalMap", "lightMap"] {
                    if descricao.get(campo).is_some() {
                        contagem.simplificar("mapa alem de difuso/emissivo nao aplicado");
                    }
                }
                let alpha_test = numero(descricao.get("alphaTest")).unwrap_or(0.0);
                let tone_mapped = descricao
                    .get("toneMapped")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                // V6.18: vento V6 (uRigidez do material + uniforms do quadro);
                // outro onBeforeCompile (vento V3-V5 incluso) segue sem ele
                let vento_params = uniforme_vento(numero(descricao.get("vento")).unwrap_or(0.0), vento_quadro);
                if vento_params[0] > 0.0 {
                    contagem.notar("vento V6 das plantas aplicado (fn vento_v6)");
                } else if descricao.get("onBeforeCompileHash").is_some() {
                    contagem.simplificar("onBeforeCompile nao exportado (desenha sem ele)");
                }
                if ponto {
                    contagem.notar("Points como quadrados voltados p/ a tela (estrelas/neve)");
                }
                let opacidade = numero(descricao.get("opacity")).unwrap_or(1.0);
                let (no_vidro, no_reflexo) = vidro_nos.get(i).copied().unwrap_or((false, -1.0));
                let vidro = if v7 && !ponto {
                    vidro_do_material(&material.tipo, descricao, no_vidro, &no.nome)
                } else {
                    None
                };
                if vidro.is_some() {
                    contagem.notar("vidro V7.2 (Fresnel + reflexo do ceu + brilho do sol, pre-multiplicado)");
                }
                let transparente = vidro.is_some()
                    || descricao
                        .get("transparent")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                if transparente {
                    contagem.notar("transparente com blend, ordenado por renderOrder/distancia");
                }
                let emissivo = lista3(descricao.get("emissive")).unwrap_or([0.0; 3]);
                let emissivo_intensidade = numero(descricao.get("emissiveIntensity")).unwrap_or(1.0);
                let usa_luz = material.tipo == "MeshStandardMaterial" || fisico;
                let vertex_colors = descricao
                    .get("vertexColors")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let fog = descricao.get("fog").and_then(|v| v.as_bool()).unwrap_or(false);
                let flat = descricao
                    .get("flatShading")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                if flat && usa_luz {
                    contagem.notar("flatShading aplicado (normal da faceta)");
                }
                // o quadrado do ponto nao tem lado de tras (gl_POINTS nao corta)
                let lado = if ponto { 2 } else { descricao.get("side").and_then(|v| v.as_i64()).unwrap_or(0) };
                // vidro nao escreve profundidade: painel fino dupla face nao
                // briga e o que esta atras (ja desenhado) continua visivel
                let profundidade_escreve = vidro.is_none()
                    && descricao
                        .get("depthWrite")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(true);
                let profundidade_testa = descricao
                    .get("depthTest")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                let escreve_cor = descricao
                    .get("colorWrite")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);
                // etapa 10: plano de corte (equacao no material) e stencil
                // das tampas. Pacote antigo so tinha a contagem: declarado.
                let planos = descricao
                    .get("planosCorte")
                    .and_then(|v| v.as_lista())
                    .unwrap_or(&[]);
                // V6.1 buraco: 4 planos com clipIntersection viram o retangulo XZ
                let buraco = if descricao.get("clipIntersection").and_then(|v| v.as_bool()).unwrap_or(false) {
                    retangulo_buraco(planos)
                } else {
                    None
                };
                let plano_corte = buraco.or_else(|| planos.first().and_then(|p| lista4(Some(p))));
                if buraco.is_some() {
                    contagem.notar("buraco aplicado (descarte no shader)");
                } else if plano_corte.is_some() {
                    contagem.notar("plano de corte aplicado (descarte no shader)");
                    if planos.len() > 1 {
                        contagem.simplificar(
                            "planos de corte extras alem do primeiro nao aplicados",
                        );
                    }
                } else if descricao.get("planosDeCorte").is_some() {
                    contagem.simplificar(
                        "plano de corte sem equacao no pacote (desenha sem cortar)",
                    );
                }
                let stencil = if descricao
                    .get("stencilWrite")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false)
                {
                    let campo = |nome: &str| {
                        descricao.get(nome).and_then(|v| v.as_i64())
                    };
                    match (
                        campo("stencilFunc"),
                        campo("stencilFail"),
                        campo("stencilZFail"),
                        campo("stencilZPass"),
                        campo("stencilRef"),
                    ) {
                        (Some(f), Some(a), Some(b), Some(c), Some(r))
                            if stencil_func_wgpu(f).is_some()
                                && [a, b, c].iter().all(|o| stencil_op_wgpu(*o).is_some()) =>
                        {
                            if escreve_cor {
                                contagem.notar("tampa de corte por stencil");
                            } else {
                                contagem.notar("contador de stencil de tampa de corte");
                            }
                            if transparente {
                                contagem.simplificar(
                                    "stencil transparente desenhado junto das tampas",
                                );
                            }
                            Some((f, a, b, c, r as u32))
                        }
                        _ => {
                            contagem.pular("stencilWrite com valores nao reconhecidos");
                            continue;
                        }
                    }
                } else {
                    None
                };

                let offset = uniformes.len();
                let modelo: [f32; 16] = if usa_skinning {
                    [
                        1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0,
                        0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0,
                    ]
                } else {
                    mundo[i].map(|v| v as f32)
                };
                let mut bloco: Vec<f32> = Vec::with_capacity(TAMANHO_UNIFORME / 4);
                bloco.extend_from_slice(&modelo);
                bloco.extend_from_slice(&[cor[0] as f32, cor[1] as f32, cor[2] as f32, opacidade as f32]);
                bloco.extend_from_slice(&[
                    (emissivo[0] * emissivo_intensidade) as f32,
                    (emissivo[1] * emissivo_intensidade) as f32,
                    (emissivo[2] * emissivo_intensidade) as f32,
                    if usa_luz { 1.0 } else { 0.0 },
                ]);
                bloco.extend_from_slice(&[
                    if vertex_colors { 1.0 } else { 0.0 },
                    if fog { 1.0 } else { 0.0 },
                    if tem_cor_instancia && (!ponto || vertex_colors) { 1.0 } else { 0.0 },
                    if usa_skinning { 1.0 } else { 0.0 },
                ]);
                bloco.extend_from_slice(&[
                    if flat { 1.0 } else { 0.0 },
                    if buraco.is_some() { 2.0 } else if plano_corte.is_some() { 1.0 } else { 0.0 },
                    if mapa_info.is_some() { 1.0 } else { 0.0 },
                    if emissivo_info.is_some() { 1.0 } else { 0.0 },
                ]);
                bloco.extend_from_slice(&[
                    alpha_test as f32,
                    if tone_mapped { 1.0 } else { 0.0 },
                    if no.recebe_sombra && usa_luz { 1.0 } else { 0.0 },
                    if flip_y { 1.0 } else { 0.0 },
                ]);
                let plano = plano_corte.unwrap_or([0.0; 4]);
                bloco.extend_from_slice(&[
                    plano[0] as f32,
                    plano[1] as f32,
                    plano[2] as f32,
                    plano[3] as f32,
                ]);
                bloco.extend_from_slice(&[
                    uv_repeat[0] as f32,
                    uv_repeat[1] as f32,
                    uv_offset[0] as f32,
                    uv_offset[1] as f32,
                ]);
                // roughness/metalness/envMapIntensity/side do material
                // (padroes do three se o manifesto nao trouxer)
                let mut rugosidade = numero(descricao.get("roughness")).unwrap_or(1.0);
                let mut metal = numero(descricao.get("metalness")).unwrap_or(0.0);
                if vidro.is_some() {
                    // vidro: liso (brilho do sol pequeno e forte) e nao metalico
                    rugosidade = rugosidade.clamp(0.045, 0.35);
                    metal = 0.0;
                }
                bloco.extend_from_slice(&[
                    rugosidade as f32,
                    metal as f32,
                    numero(descricao.get("envMapIntensity")).unwrap_or(1.0) as f32,
                    lado as f32,
                ]);
                // V7.2 reflexo SSR pedido (vento_b.w, so o G-buffer le):
                // userData.reflexo do material/no; -1 = automatico. V1-V6: 0
                // como antes (o SSR nem existe la).
                let mut vento_params = vento_params;
                if v7 {
                    let do_material = numero(descricao.get("reflexo")).map(|r| r.clamp(0.0, 1.0) as f32);
                    vento_params[7] = if no_reflexo >= 0.0 { no_reflexo } else { do_material.unwrap_or(-1.0) };
                }
                bloco.extend_from_slice(&vento_params);
                bloco.extend_from_slice(&[
                    if ponto { 1.0 } else { 0.0 },
                    numero(descricao.get("size")).unwrap_or(1.0) as f32,
                    if descricao.get("sizeAttenuation").and_then(|v| v.as_bool()).unwrap_or(true) { 1.0 } else { 0.0 },
                    vidro.map(|(base, ior)| codificar_vidro(base, ior)).unwrap_or(0.0),
                ]);
                uniformes.extend_from_slice(&bytes_f32(&bloco));
                uniformes.resize(offset + ALINHAMENTO_UNIFORME, 0);

                let chave_grupo = format!(
                    "{:?}|{:?}|{}|{}|{}",
                    mapa_info, emissivo_info, wrap.0, wrap.1, anisotropia
                );
                let grupo_textura =
                    match self.grupos_textura.get(&chave_grupo) {
                        Some(grupo) => grupo.clone(),
                        None => {
                            let vista_mapa = match &mapa_info {
                                Some((hash, srgb)) => {
                                    Some(self.vista_textura(pacote, hash, *srgb)?)
                                }
                                None => None,
                            };
                            let vista_emissivo = match &emissivo_info {
                                Some((hash, srgb)) => {
                                    Some(self.vista_textura(pacote, hash, *srgb)?)
                                }
                                None => None,
                            };
                            let amostragem = self.amostragem(wrap.0, wrap.1, anisotropia);
                            let grupo = self.device.create_bind_group(
                                &wgpu::BindGroupDescriptor {
                                    label: Some("textura"),
                                    layout: &self.layout_textura,
                                    entries: &[
                                        wgpu::BindGroupEntry {
                                            binding: 0,
                                            resource: wgpu::BindingResource::TextureView(
                                                vista_mapa
                                                    .as_ref()
                                                    .unwrap_or(&self.vista_branca),
                                            ),
                                        },
                                        wgpu::BindGroupEntry {
                                            binding: 1,
                                            resource: wgpu::BindingResource::TextureView(
                                                vista_emissivo
                                                    .as_ref()
                                                    .unwrap_or(&self.vista_branca),
                                            ),
                                        },
                                        wgpu::BindGroupEntry {
                                            binding: 2,
                                            resource: wgpu::BindingResource::Sampler(
                                                &amostragem,
                                            ),
                                        },
                                    ],
                                },
                            );
                            self.grupos_textura.insert(chave_grupo, grupo.clone());
                            grupo
                        }
                    };
                if estado.projeta_sombra && escreve_cor && stencil.is_none() {
                    contagem.notar("projeta sombra no mapa do sol");
                }
                if no.recebe_sombra && usa_luz {
                    contagem.notar("recebe sombra do sol");
                }
                contagem.triangulos += (quantidade as u64 / 3) * total_instancias as u64;
                // assinatura do que o passe de sombra le: geometria/faixa,
                // instancias, lado, modelo (ou ossos) e plano de corte.
                // Cor/opacidade nao entram (o shader de sombra ignora).
                let mut assinatura_sombra = 0u64;
                for valor in [
                    geo_indice as u64,
                    inicio as u64,
                    quantidade as u64,
                    total_instancias as u64,
                    instancias_chave.0 as u64,
                    instancias_chave.1 as u64,
                    lado as u64,
                    ossos_assinatura,
                ] {
                    assinatura_sombra = misturar_assinatura(assinatura_sombra, valor);
                }
                for valor in &modelo {
                    assinatura_sombra =
                        misturar_assinatura(assinatura_sombra, valor.to_bits() as u64);
                }
                for valor in &plano {
                    assinatura_sombra = misturar_assinatura(assinatura_sombra, valor.to_bits());
                }
                desenhos.push(Desenho {
                    geo: if ponto { GEO_QUADRADO_PONTO } else { geo_indice },
                    inicio,
                    quantidade,
                    instancias: buffer_instancias.clone(),
                    total_instancias,
                    uniforme_offset: offset as u32,
                    transparente,
                    vidro: vidro.is_some(),
                    lado,
                    profundidade_escreve,
                    profundidade_testa,
                    escreve_cor,
                    stencil,
                    render_order: no.render_order,
                    grupo_render_order: grupo_render_order[i],
                    material_indice,
                    distancia: {
                        // three ordena pelo z de clip do centro da
                        // bounding sphere da geometria: profundidade ao
                        // longo da frente da camera, nao distancia
                        // euclidiana a origem do no. Sem esfera
                        // (skinned/frustumCulled=false), origem do no.
                        let centro = esfera_no
                            .map(|e| e.centro)
                            .unwrap_or([mundo[i][12], mundo[i][13], mundo[i][14]]);
                        (centro[0] - camera[0]) * frente_camera[0]
                            + (centro[1] - camera[1]) * frente_camera[1]
                            + (centro[2] - camera[2]) * frente_camera[2]
                    },
                    grupo_ossos: grupo_ossos.clone(),
                    grupo_textura,
                    // ponto fora da sombra e do G-buffer (o shader de la nao expande o quadrado)
                    // vidro (V7.2): sem sombra (o sol entra) e fora do G-buffer
                    projeta_sombra: estado.projeta_sombra && escreve_cor && stencil.is_none() && !ponto && vidro.is_none(),
                    sem_ao: ponto || vidro.is_some() || sem_ao.get(i).copied().unwrap_or(false),
                    esfera_mundo: esfera_no,
                    visivel_camera: true,
                    sombra_visivel: true,
                    assinatura_sombra,
                });
                desenhou_no = true;
            }
            if desenhou_no {
                contagem.desenhados += 1;
                contagem.instancias_desenhadas += total_instancias as usize;
            }
        }
        // Ordem de desenho (etapa 10): opacos, tampas de stencil, transparentes
        // — dentro de cada grupo, groupOrder/renderOrder/profundidade como o
        // three. Cada tampa (contadores + tampa plana) ganha passe proprio
        // com stencil limpo, espelhando o clearStencil apos cada tampa.
        let grupo_de = |d: &Desenho| -> u8 {
            if d.stencil.is_some() {
                1
            } else if d.transparente {
                2
            } else {
                0
            }
        };
        let mut ordem: Vec<usize> = (0..desenhos.len()).collect();
        let chaves_ordem: Vec<(u8, i64, i64, usize, f64)> = desenhos
            .iter()
            .map(|d| {
                (
                    grupo_de(d),
                    d.grupo_render_order,
                    d.render_order,
                    d.material_indice,
                    d.distancia,
                )
            })
            .collect();
        ordenar_desenhos(&chaves_ordem, &mut ordem);
        // passes: (inicio, fim) em `ordem`; tampa fecha o passe dela
        let mut passes: Vec<(usize, usize)> = Vec::new();
        let mut inicio_passe = 0usize;
        for (pos, &i) in ordem.iter().enumerate() {
            let d = &desenhos[i];
            let fecha = match ordem.get(pos + 1) {
                None => true,
                Some(&prox) => {
                    grupo_de(&desenhos[prox]) != grupo_de(d)
                        || (grupo_de(d) == 1 && d.escreve_cor)
                }
            };
            if fecha {
                passes.push((inicio_passe, pos + 1));
                inicio_passe = pos + 1;
            }
        }
        if passes.is_empty() {
            passes.push((0, 0)); // passe vazio so p/ limpar cor/profundidade
        }

        // ----- geometrias usadas -----
        for desenho in &desenhos {
            if !self.malhas.contains_key(&desenho.geo) {
                let malha = if desenho.geo == GEO_QUADRADO_PONTO {
                    MalhaGpu {
                        vertices: criar_buffer(&self.device, &self.queue, "quadrado-ponto", &bytes_f32(&vertices_quadrado_ponto()), wgpu::BufferUsages::VERTEX),
                        indices: None,
                    }
                } else {
                    subir_geometria(pacote, &pacote.geometrias[desenho.geo], &self.device, &self.queue)?
                };
                self.malhas.insert(desenho.geo, malha);
            }
        }

        // ----- uniformes -----
        let aspecto = pedido.largura as f64 / pedido.altura as f64;
        let vp = view_proj(camera, aspecto, near, far); // corte por frustum (mundo)
        let vp_rel = view_proj_relativa(camera, aspecto, near, far);
        let mut global: Vec<f32> = Vec::new();
        global.extend_from_slice(&vp_rel);
        global.extend_from_slice(&[
            luz_dir[0] as f32, luz_dir[1] as f32, luz_dir[2] as f32, luz_intensidade as f32,
        ]);
        global.extend_from_slice(&[luz_cor[0] as f32, luz_cor[1] as f32, luz_cor[2] as f32, 1.0]);
        global.extend_from_slice(&[ceu[0] as f32, ceu[1] as f32, ceu[2] as f32, 1.0]);
        global.extend_from_slice(&[chao[0] as f32, chao[1] as f32, chao[2] as f32, 1.0]);
        match nevoa {
            Some((cor, perto, longe)) => {
                global.extend_from_slice(&[cor[0] as f32, cor[1] as f32, cor[2] as f32, perto as f32]);
                global.extend_from_slice(&[longe as f32, 0.0, 0.0, 0.0]);
            }
            None => {
                global.extend_from_slice(&[0.0, 0.0, 0.0, -1.0]);
                global.extend_from_slice(&[0.0, 0.0, 0.0, 0.0]);
            }
        }
        global.extend_from_slice(&[camera[0] as f32, camera[1] as f32, camera[2] as f32, 1.0]);
        // corte por frustum da camera (cena/G-buffer/bokeh; PiP testa o
        // frustum dele no passe) e do sol (projetores)
        let planos_camera = planos_frustum(&vp);
        let mut cortados_camera_quadro = 0usize;
        for desenho in desenhos.iter_mut() {
            desenho.visivel_camera = match &desenho.esfera_mundo {
                Some(esfera) => !esfera_fora_frustum(esfera, &planos_camera),
                None => true,
            };
            if !desenho.visivel_camera {
                cortados_camera_quadro += 1;
            }
        }
        self.cortados_camera += cortados_camera_quadro;
        // etapa 11: sombra do sol (ativa so com sol + projetor dentro do
        // frustum dele; sem projetor visivel o mapa seria so o clear e o
        // PCF devolveria 1 em tudo — ativa=0 da o mesmo pixel sem PCF)
        let sombra_vp = match sol {
            Some((pos, alvo, caixa)) => view_proj_sombra(pos, alvo, caixa),
            None => [0.0f32; 16],
        };
        let planos_sombra = planos_frustum(&sombra_vp);
        let mut cortados_sombra_quadro = 0usize;
        for desenho in desenhos.iter_mut() {
            desenho.sombra_visivel = match &desenho.esfera_mundo {
                Some(esfera) => !esfera_fora_frustum(esfera, &planos_sombra),
                None => true,
            };
            if desenho.projeta_sombra && !desenho.sombra_visivel {
                cortados_sombra_quadro += 1;
            }
        }
        self.cortados_sombra += cortados_sombra_quadro;
        if !contagem.sem_detalhe
            && (cortados_camera_quadro > 0 || cortados_sombra_quadro > 0)
        {
            contagem.notar(&format!(
                "frustum: {cortados_camera_quadro} desenhos fora da camera, {cortados_sombra_quadro} projetores fora do sol"
            ));
        }
        let tem_projetor = desenhos
            .iter()
            .any(|d| d.projeta_sombra && d.sombra_visivel);
        let sombra_ativa = sol.is_some() && tem_projetor;
        global.extend_from_slice(&sombra_vp);
        global.extend_from_slice(&[
            if sombra_ativa { 1.0 } else { 0.0 },
            sombra_bias as f32,
            sombra_normal_bias as f32,
            1.0 / sombra_mapa_tamanho as f32,
        ]);
        // exposicao do palco/player (ACES 0,88 dia, 0,72 noite) + modo de saida do pos
        let modo_saida = if self.pos.config().composer() { 0.0 } else { 1.0 };
        global.extend_from_slice(&[pedido.largura as f32, pedido.altura as f32, exposicao as f32, modo_saida]);
        // ambiente (environmentIntensity + n. de pontuais) e pontuais
        global.extend_from_slice(&[
            intensidade_ambiente as f32,
            pontuais.len() as f32,
            0.0,
            0.0,
        ]);
        for i in 0..MAX_PONTUAIS {
            let (pos, distancia, _, _) =
                pontuais.get(i).copied().unwrap_or(([0.0; 3], 0.0, [0.0; 3], 2.0));
            global.extend_from_slice(&[
                pos[0] as f32,
                pos[1] as f32,
                pos[2] as f32,
                distancia as f32,
            ]);
        }
        for i in 0..MAX_PONTUAIS {
            let (_, _, cor, decay) =
                pontuais.get(i).copied().unwrap_or(([0.0; 3], 0.0, [0.0; 3], 2.0));
            global.extend_from_slice(&[cor[0] as f32, cor[1] as f32, cor[2] as f32, decay as f32]);
        }
        // V7.2 vidro/SSR: ceu do domo (sem domo — interior, espaco — o
        // fundo da cena, reflexo mais fraco)
        let (ceu_topo, ceu_horizonte, forca_ceu) = match &ceu_domo {
            Some((topo, horizonte, _)) => (*topo, *horizonte, 1.0),
            None => (fundo, fundo, 0.6),
        };
        global.extend_from_slice(&[ceu_topo[0] as f32, ceu_topo[1] as f32, ceu_topo[2] as f32, forca_ceu as f32]);
        global.extend_from_slice(&[ceu_horizonte[0] as f32, ceu_horizonte[1] as f32, ceu_horizonte[2] as f32, 1.0]);
        let ceu_para_ssr = ceu_domo
            .as_ref()
            .map(|(topo, horizonte, _)| (topo.map(|x| x as f32), horizonte.map(|x| x as f32)));
        if sombra_ativa {
            contagem.notar("sombra direcional ativa (mapa do sol + PCF Vogel 5)");
        }
        // mapa de sombra no tamanho do pacote (dummy 16x16 se inativa, so
        // p/ o bind group existir; o shader nao amostra com ativa=0)
        let tamanho_mapa = if sombra_ativa { sombra_mapa_tamanho } else { 16 };
        let precisa_criar = match &self.sombra_mapa {
            Some((tamanho, _, _)) => *tamanho != tamanho_mapa,
            None => true,
        };
        if precisa_criar {
            let textura = self.device.create_texture(&wgpu::TextureDescriptor {
                label: Some("mapa-sombra"),
                size: wgpu::Extent3d {
                    width: tamanho_mapa,
                    height: tamanho_mapa,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Depth32Float,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT
                    | wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            });
            let vista = textura.create_view(&wgpu::TextureViewDescriptor::default());
            self.sombra_mapa = Some((tamanho_mapa, textura, vista));
        }
        if precisa_criar || !sombra_ativa {
            self.sombra_cache = None; // mapa novo ou dummy: cache invalido
        }
        // cache do mapa: mesma assinatura (cena, tamanho, viewProj do sol
        // e projetores visiveis na ordem) = mapa identico, passe pulado.
        // A fila executa em ordem, entao quadros em voo nao se atropelam.
        let sombra_cache_hit = if sombra_ativa {
            let mut assinatura = misturar_assinatura(0, pedido.cena as u64);
            assinatura = misturar_assinatura(assinatura, tamanho_mapa as u64);
            for valor in &sombra_vp {
                assinatura = misturar_assinatura(assinatura, valor.to_bits() as u64);
            }
            for desenho in desenhos
                .iter()
                .filter(|d| d.projeta_sombra && d.sombra_visivel)
            {
                assinatura = misturar_assinatura(assinatura, desenho.assinatura_sombra);
            }
            if self.sombra_cache == Some(assinatura) {
                self.sombra_cache_hits += 1;
                true
            } else {
                self.sombra_cache_misses += 1;
                self.sombra_cache = Some(assinatura);
                false
            }
        } else {
            false
        };
        if sombra_cache_hit && !contagem.sem_detalhe {
            contagem.notar("mapa de sombra reaproveitado (cache, passe pulado)");
        }
        let vista_sombra = self.sombra_mapa.as_ref().unwrap().2.clone();
        let buffer_global = buffer_reutilizado(
            &self.device, &self.queue, &mut self.buffer_global,
            "global", &bytes_f32(&global), wgpu::BufferUsages::UNIFORM,
        );
        let (buffer_uniformes, uniformes_recriou) = buffer_reutilizado_cresce(
            &self.device, &self.queue, &mut self.buffer_uniformes,
            "por-desenho", &uniformes, wgpu::BufferUsages::UNIFORM,
        );
        if uniformes_recriou {
            self.grupo_desenho = None;
        }

        let grupo_global = match &self.grupo_global {
            Some((tamanho, grupo)) if *tamanho == tamanho_mapa => grupo.clone(),
            _ => {
                let grupo = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("global"),
                    layout: &self.layout_global,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: buffer_global.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: wgpu::BindingResource::TextureView(&vista_sombra),
                        },
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: wgpu::BindingResource::Sampler(&self.amost_sombra),
                        },
                    ],
                });
                self.grupo_global = Some((tamanho_mapa, grupo.clone()));
                grupo
            }
        };
        // ceu do domo (etapa 11): uniforme do degrade de fundo
        let grupo_fundo = ceu_domo.and_then(|(topo, horizonte, v5)| {
            let (direita, cima, frente) =
                base_camera([camera[0], camera[1], camera[2]], [camera[3], camera[4], camera[5]]);
            let tan_meio_fov = (camera[6].to_radians() / 2.0).tan();
            let mut dados: Vec<f32> = Vec::new();
            dados.extend_from_slice(&[direita[0] as f32, direita[1] as f32, direita[2] as f32, aspecto as f32]);
            dados.extend_from_slice(&[cima[0] as f32, cima[1] as f32, cima[2] as f32, tan_meio_fov as f32]);
            dados.extend_from_slice(&[frente[0] as f32, frente[1] as f32, frente[2] as f32, 1.0]);
            dados.extend_from_slice(&[topo[0] as f32, topo[1] as f32, topo[2] as f32, 1.0]);
            dados.extend_from_slice(&[horizonte[0] as f32, horizonte[1] as f32, horizonte[2] as f32, 1.0]);
            dados.extend_from_slice(&[pedido.largura as f32, pedido.altura as f32, exposicao as f32, modo_saida]);
            dados.extend_from_slice(&uniforme_ceu_v5(&v5));
            let buffer = buffer_reutilizado(
                &self.device, &self.queue, &mut self.buffer_fundo,
                "fundo", &bytes_f32(&dados), wgpu::BufferUsages::UNIFORM,
            );
            if self.grupo_fundo.is_none() {
                self.grupo_fundo = Some(self.device.create_bind_group(
                    &wgpu::BindGroupDescriptor {
                        label: Some("fundo"),
                        layout: &self.layout_fundo,
                        entries: &[wgpu::BindGroupEntry {
                            binding: 0,
                            resource: buffer.as_entire_binding(),
                        }],
                    },
                ));
            }
            self.grupo_fundo.clone()
        });
        // uniforme do passe de sombra (viewProj do sol)
        let grupo_sombra = if sombra_ativa && !sombra_cache_hit {
            let buffer = buffer_reutilizado(
                &self.device, &self.queue, &mut self.buffer_sombra,
                "sombra", &bytes_f32(&sombra_vp), wgpu::BufferUsages::UNIFORM,
            );
            if self.grupo_sombra.is_none() {
                self.grupo_sombra = Some(self.device.create_bind_group(
                    &wgpu::BindGroupDescriptor {
                        label: Some("sombra"),
                        layout: &self.layout_sombra,
                        entries: &[wgpu::BindGroupEntry {
                            binding: 0,
                            resource: buffer.as_entire_binding(),
                        }],
                    },
                ));
            }
            self.grupo_sombra.clone()
        } else {
            None
        };
        if self.grupo_desenho.is_none() {
            self.grupo_desenho = Some(self.device.create_bind_group(
                &wgpu::BindGroupDescriptor {
                    label: Some("por-desenho"),
                    layout: &self.layout_desenho,
                    entries: &[wgpu::BindGroupEntry {
                        binding: 0,
                        resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding {
                            buffer: &buffer_uniformes,
                            offset: 0,
                            size: wgpu::BufferSize::new(TAMANHO_UNIFORME as u64),
                        }),
                    }],
                },
            ));
        }
        let grupo_desenho = self.grupo_desenho.as_ref().unwrap().clone();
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

        let chave_de = |d: &Desenho| {
            let (f, a, b, c) = d
                .stencil
                .map(|(f, a, b, c, _)| (f, a, b, c))
                .unwrap_or((0, 0, 0, 0));
            (
                d.transparente,
                d.lado,
                d.profundidade_escreve,
                d.profundidade_testa,
                d.escreve_cor,
                f,
                a,
                b,
                c,
                d.vidro,
            )
        };
        for desenho in &desenhos {
            let chave = chave_de(desenho);
            if self.pipelines.contains_key(&chave) {
                continue;
            }
            let (transparente, lado, escreve, testa, escreve_cor, sf, sa, sb, sc, vidro) = chave;
            // stencil das tampas de corte: mesma operacao nas duas faces; quem
            // limita a face e o cull pelo `side` do material, como no three
            let stencil = if sf != 0 {
                let face = wgpu::StencilFaceState {
                    compare: stencil_func_wgpu(sf).unwrap_or(wgpu::CompareFunction::Always),
                    fail_op: stencil_op_wgpu(sa).unwrap_or(wgpu::StencilOperation::Keep),
                    depth_fail_op: stencil_op_wgpu(sb).unwrap_or(wgpu::StencilOperation::Keep),
                    pass_op: stencil_op_wgpu(sc).unwrap_or(wgpu::StencilOperation::Keep),
                };
                wgpu::StencilState {
                    front: face,
                    back: face,
                    read_mask: 0xff,
                    write_mask: 0xff,
                }
            } else {
                wgpu::StencilState::default()
            };
            let pipeline = self.device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some("desenho-v1"),
                layout: Some(&self.layout_pipeline),
                vertex: wgpu::VertexState {
                    module: &self.modulo,
                    entry_point: Some("vs"),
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
                    cull_mode: match lado {
                        1 => Some(wgpu::Face::Front),
                        2 => None,
                        _ => Some(wgpu::Face::Back),
                    },
                    unclipped_depth: false,
                    polygon_mode: wgpu::PolygonMode::Fill,
                    conservative: false,
                },
                depth_stencil: Some(wgpu::DepthStencilState {
                    format: wgpu::TextureFormat::Depth24PlusStencil8,
                    depth_write_enabled: Some(escreve),
                    depth_compare: Some(if testa {
                        wgpu::CompareFunction::Less
                    } else {
                        wgpu::CompareFunction::Always
                    }),
                    stencil,
                    bias: wgpu::DepthBiasState::default(),
                }),
                multisample: wgpu::MultisampleState {
                    count: self.pos.config().amostras_msaa,
                    mask: !0,
                    alpha_to_coverage_enabled: false,
                },
                fragment: Some(wgpu::FragmentState {
                    module: &self.modulo,
                    entry_point: Some("fs"),
                    compilation_options: wgpu::PipelineCompilationOptions::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format: self.pos.formato_cor(),
                        blend: if vidro {
                            Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING)
                        } else if transparente {
                            Some(wgpu::BlendState::ALPHA_BLENDING)
                        } else {
                            None
                        },
                        write_mask: if escreve_cor {
                            wgpu::ColorWrites::ALL
                        } else {
                            wgpu::ColorWrites::empty()
                        },
                    })],
                }),
                multiview_mask: None,
                cache: None,
            });
            self.pipelines.insert(chave, pipeline);
        }

        // pipelines do passe de sombra (lado invertido, como o three) e do ceu
        if sombra_ativa && !sombra_cache_hit {
            for desenho in desenhos
                .iter()
                .filter(|d| d.projeta_sombra && d.sombra_visivel)
            {
                if self.pipelines_sombra.contains_key(&desenho.lado) {
                    continue;
                }
                let pipeline = self.device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("sombra-sol"),
                    layout: Some(&self.layout_pipeline_sombra),
                    vertex: wgpu::VertexState {
                        module: &self.modulo_sombra,
                        entry_point: Some("vs_sombra"),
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
                        // shadowSide do three: lado invertido do material
                        cull_mode: match desenho.lado {
                            1 => Some(wgpu::Face::Back),
                            2 => None,
                            _ => Some(wgpu::Face::Front),
                        },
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
                        module: &self.modulo_sombra,
                        entry_point: Some("fs_sombra"),
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                        targets: &[],
                    }),
                    multiview_mask: None,
                    cache: None,
                });
                self.pipelines_sombra.insert(desenho.lado, pipeline);
            }
        }
        if grupo_fundo.is_some() && self.pipeline_fundo.is_none() {
            self.pipeline_fundo = Some(self.device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some("fundo-ceu"),
                layout: Some(&self.layout_pipeline_fundo),
                vertex: wgpu::VertexState {
                    module: &self.modulo_fundo,
                    entry_point: Some("vs_fundo"),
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
                depth_stencil: Some(wgpu::DepthStencilState {
                    format: wgpu::TextureFormat::Depth24PlusStencil8,
                    depth_write_enabled: Some(false),
                    depth_compare: Some(wgpu::CompareFunction::Always),
                    stencil: wgpu::StencilState::default(),
                    bias: wgpu::DepthBiasState::default(),
                }),
                multisample: wgpu::MultisampleState {
                    count: self.pos.config().amostras_msaa,
                    mask: !0,
                    alpha_to_coverage_enabled: false,
                },
                fragment: Some(wgpu::FragmentState {
                    module: &self.modulo_fundo,
                    entry_point: Some("fs_fundo"),
                    compilation_options: wgpu::PipelineCompilationOptions::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format: self.pos.formato_cor(),
                        blend: None,
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                multiview_mask: None,
                cache: None,
            }));
        }

        // ----- camada 2D do quadro (legendas/rotulos/textos por cima) -----
        // --sem-2d: camada2d e DOM no player e nao entra no canvas 3D que
        // a comparacao le do JS; fora daqui tambem (ver cabecalho).
        if pedido.sem_2d {
            contagem.notar("--sem-2d: camada 2D e filtro CSS do canvas fora; PiP/dividida ficam");
        }
        let elementos2d: std::rc::Rc<Vec<Elemento2d>> = if pedido.sem_2d {
            std::rc::Rc::new(Vec::new())
        } else {
            match estado_2d(cena_manifesto, pedido.quadro) {
                Some(estado) => {
                    let chave = (pedido.cena, estado, pedido.largura, pedido.altura);
                    match self.elementos_2d_cache.get(&chave) {
                        Some(elementos) => elementos.clone(),
                        None => {
                            let elementos = std::rc::Rc::new(elementos_2d(
                                cena_manifesto,
                                pedido.quadro,
                                pedido.largura,
                                pedido.altura,
                            ));
                            self.elementos_2d_cache
                                .insert(chave, elementos.clone());
                            elementos
                        }
                    }
                }
                None => std::rc::Rc::new(Vec::new()),
            }
        };
        let mut grupos_2d: Vec<wgpu::BindGroup> = Vec::new();
        let mut faixas_2d: Vec<(u32, u32)> = Vec::new(); // (inicio, quantidade) em vertices
        let mut buffer_2d: Option<wgpu::Buffer> = None;
        if !elementos2d.is_empty() {
            for _ in elementos2d.iter() {
                contagem.notar("elemento da camada 2D desenhado por cima (legenda/rotulo/texto)");
            }
            let mut vertices: Vec<f32> = Vec::new();
            for elemento in elementos2d.iter() {
                let chave_sprite = elemento.textura.clone().unwrap_or_default();
                let grupo = match self.grupos_2d.get(&chave_sprite) {
                    Some(grupo) => grupo.clone(),
                    None => {
                        let vista_sprite = match &elemento.textura {
                            Some(hash) => self.vista_textura(pacote, hash, false)?,
                            None => self.vista_branca.clone(),
                        };
                        let amostragem_2d = self.amostragem(1001, 1001, 1);
                        let grupo = self.device.create_bind_group(
                            &wgpu::BindGroupDescriptor {
                                label: Some("camada-2d"),
                                layout: &self.layout_textura,
                                entries: &[
                                    wgpu::BindGroupEntry {
                                        binding: 0,
                                        resource: wgpu::BindingResource::TextureView(
                                            &vista_sprite,
                                        ),
                                    },
                                    wgpu::BindGroupEntry {
                                        binding: 1,
                                        resource: wgpu::BindingResource::TextureView(
                                            &self.vista_branca,
                                        ),
                                    },
                                    wgpu::BindGroupEntry {
                                        binding: 2,
                                        resource: wgpu::BindingResource::Sampler(
                                            &amostragem_2d,
                                        ),
                                    },
                                ],
                            },
                        );
                        self.grupos_2d.insert(chave_sprite, grupo.clone());
                        grupo
                    }
                };
                grupos_2d.push(grupo);
                faixas_2d.push(((vertices.len() / 8) as u32, elemento.vertices.len() as u32));
                for v in &elemento.vertices {
                    vertices.extend_from_slice(v);
                }
            }
            buffer_2d = Some(
                buffer_reutilizado_cresce(
                    &self.device,
                    &self.queue,
                    &mut self.buffer_2d,
                    "camada-2d",
                    &bytes_f32(&vertices),
                    wgpu::BufferUsages::VERTEX,
                )
                .0,
            );
            if self.pipeline_2d.is_none() {
                let atributos_2d = [
                    wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x2, offset: 0, shader_location: 0 },
                    wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x2, offset: 8, shader_location: 1 },
                    wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 16, shader_location: 2 },
                ];
                self.pipeline_2d = Some(self.device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("camada-2d"),
                    layout: Some(&self.layout_pipeline_2d),
                    vertex: wgpu::VertexState {
                        module: &self.modulo_2d,
                        entry_point: Some("vs_2d"),
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                        buffers: &[Some(wgpu::VertexBufferLayout {
                            array_stride: 32,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &atributos_2d,
                        })],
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
                        module: &self.modulo_2d,
                        entry_point: Some("fs_2d"),
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: wgpu::TextureFormat::Rgba8Unorm,
                            blend: Some(wgpu::BlendState::ALPHA_BLENDING),
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                    }),
                    multiview_mask: None,
                    cache: None,
                }));
            }
        }

        // ----- efeitos do quadro (lupa/janela/dividida + canvas) -----
        // Prepara alvos de PiP e a composicao; os passes rodam depois do
        // pos e antes da camada 2D (a ordem do player: canvas 3D+PiP com
        // filtro/transformacao CSS, DOM por cima). Sem efeito, nada nasce.
        let efeitos = efeitos_sem_2d(
            efeitos_quadro(cena_manifesto, pedido.quadro, pedido.largura, pedido.altura),
            pedido.sem_2d,
        );
        let canvas_mexe = efeitos.as_ref().map(|e| e.canvas.mexe()).unwrap_or(false);
        let dividida = efeitos.as_ref().map(|e| e.dividida).unwrap_or(false);
        struct PipGpu {
            _textura_msaa: Option<wgpu::Texture>,
            vista_cor: wgpu::TextureView,
            vista_resolve: Option<wgpu::TextureView>,
            _textura_amostra: wgpu::Texture,
            _vista_amostra: wgpu::TextureView,
            _profundidade: wgpu::Texture,
            vista_profundidade: wgpu::TextureView,
            grupo_global: wgpu::BindGroup,
            grupo_fundo: Option<wgpu::BindGroup>,
            planos: [[f64; 4]; 6], // frustum da camera do PiP
        }
        let mut pips_gpu: Vec<PipGpu> = Vec::new();
        let mut grupos_efeitos: Vec<wgpu::BindGroup> = Vec::new();
        let mut faixas_efeitos: Vec<(u32, u32)> = Vec::new();
        let mut buffer_efeitos: Option<wgpu::Buffer> = None;
        if let Some(efeitos) = &efeitos {
            contagem.notar("efeito do player desenhado (lupa/janela/dividida/canvas)");
            if self.pipeline_efeitos.is_none() {
                let atributos_ef = [
                    wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x2, offset: 0, shader_location: 0 },
                    wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x2, offset: 8, shader_location: 1 },
                    wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 16, shader_location: 2 },
                ];
                self.pipeline_efeitos = Some(self.device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("efeitos"),
                    layout: Some(&self.layout_pipeline_efeitos),
                    vertex: wgpu::VertexState {
                        module: &self.modulo_efeitos,
                        entry_point: Some("vs_efeitos"),
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                        buffers: &[Some(wgpu::VertexBufferLayout {
                            array_stride: 32,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &atributos_ef,
                        })],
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
                        module: &self.modulo_efeitos,
                        entry_point: Some("fs_efeitos"),
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: wgpu::TextureFormat::Rgba8Unorm,
                            blend: Some(wgpu::BlendState::ALPHA_BLENDING),
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                    }),
                    multiview_mask: None,
                    cache: None,
                }));
            }
            if canvas_mexe && self.textura_canvas.is_none() {
                let textura = self.device.create_texture(&wgpu::TextureDescriptor {
                    label: Some("canvas-efeitos"),
                    size: wgpu::Extent3d {
                        width: pedido.largura,
                        height: pedido.altura,
                        depth_or_array_layers: 1,
                    },
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format: wgpu::TextureFormat::Rgba8Unorm,
                    usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
                    view_formats: &[],
                });
                let vista = textura.create_view(&wgpu::TextureViewDescriptor::default());
                self.textura_canvas = Some((textura, vista));
            }
            let amostragem_ef = self.amostragem(1001, 1001, 1);
            let mut vertices_ef: Vec<f32> = Vec::new();
            let quad_ef = |x: f64, y: f64, larg: f64, alt: f64, alfa: f32,
                               vertices: &mut Vec<f32>| {
                let ndc = |px: f64, py: f64| -> [f32; 2] {
                    [
                        (px / pedido.largura as f64 * 2.0 - 1.0) as f32,
                        (1.0 - py / pedido.altura as f64 * 2.0) as f32,
                    ]
                };
                let cantos = [
                    (ndc(x, y), [0.0f32, 0.0]),
                    (ndc(x + larg, y), [1.0, 0.0]),
                    (ndc(x + larg, y + alt), [1.0, 1.0]),
                    (ndc(x, y + alt), [0.0, 1.0]),
                ];
                for i in [0usize, 1, 2, 0, 2, 3] {
                    let (p, uv) = cantos[i];
                    vertices.extend_from_slice(&[p[0], p[1], uv[0], uv[1], 1.0, 1.0, 1.0, alfa]);
                }
            };
            // composicao usa 2 grupos: textura (0) + uniforme (1); os pares
            // ficam intercalados em grupos_efeitos, na ordem das faixas
            let grupo_composicao = |device: &wgpu::Device,
                                    vista: &wgpu::TextureView,
                                    vista_branca: &wgpu::TextureView,
                                    amostragem: &wgpu::Sampler,
                                    layout_textura: &wgpu::BindGroupLayout|
             -> wgpu::BindGroup {
                device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("efeitos-textura"),
                    layout: layout_textura,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: wgpu::BindingResource::TextureView(vista),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: wgpu::BindingResource::TextureView(vista_branca),
                        },
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: wgpu::BindingResource::Sampler(amostragem),
                        },
                    ],
                })
            };
            let mut uniformes_ef: Vec<wgpu::BindGroup> = Vec::new();
            let empurrar_composicao = |vista: &wgpu::TextureView,
                                           dados: [f32; 12],
                                           grupos: &mut Vec<wgpu::BindGroup>,
                                           uniformes: &mut Vec<wgpu::BindGroup>| {
                grupos.push(grupo_composicao(
                    &self.device,
                    vista,
                    &self.vista_branca,
                    &amostragem_ef,
                    &self.layout_textura,
                ));
                let buffer = criar_buffer(
                    &self.device,
                    &self.queue,
                    "efeitos-uniforme",
                    &bytes_f32(&dados),
                    wgpu::BufferUsages::UNIFORM,
                );
                uniformes.push(self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("efeitos-uniforme"),
                    layout: &self.layout_fundo,
                    entries: &[wgpu::BindGroupEntry {
                        binding: 0,
                        resource: buffer.as_entire_binding(),
                    }],
                }));
            };
            for pip in &efeitos.pips {
                // alvo do PiP no formato/amostras do passe principal (o
                // pipeline de desenho manda); resolve p/ textura amostrada
                let rw = ((pip.largura * 0.9).round() as u32).clamp(1, 1024);
                let rh = ((pip.altura * 0.9).round() as u32).clamp(1, 1024);
                let amostras = self.pos.config().amostras_msaa;
                let formato = self.pos.formato_cor();
                let textura_amostra = self.device.create_texture(&wgpu::TextureDescriptor {
                    label: Some("pip-amostra"),
                    size: wgpu::Extent3d { width: rw, height: rh, depth_or_array_layers: 1 },
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format: formato,
                    usage: wgpu::TextureUsages::TEXTURE_BINDING
                        | wgpu::TextureUsages::RENDER_ATTACHMENT,
                    view_formats: &[],
                });
                let vista_amostra =
                    textura_amostra.create_view(&wgpu::TextureViewDescriptor::default());
                let (textura_msaa, vista_cor, vista_resolve) = if amostras > 1 {
                    let textura = self.device.create_texture(&wgpu::TextureDescriptor {
                        label: Some("pip-msaa"),
                        size: wgpu::Extent3d { width: rw, height: rh, depth_or_array_layers: 1 },
                        mip_level_count: 1,
                        sample_count: amostras,
                        dimension: wgpu::TextureDimension::D2,
                        format: formato,
                        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
                        view_formats: &[],
                    });
                    let vista = textura.create_view(&wgpu::TextureViewDescriptor::default());
                    (Some(textura), vista, Some(vista_amostra.clone()))
                } else {
                    (None, vista_amostra.clone(), None)
                };
                let profundidade = self.device.create_texture(&wgpu::TextureDescriptor {
                    label: Some("pip-profundidade"),
                    size: wgpu::Extent3d { width: rw, height: rh, depth_or_array_layers: 1 },
                    mip_level_count: 1,
                    sample_count: amostras,
                    dimension: wgpu::TextureDimension::D2,
                    format: wgpu::TextureFormat::Depth24PlusStencil8,
                    usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
                    view_formats: &[],
                });
                let vista_profundidade =
                    profundidade.create_view(&wgpu::TextureViewDescriptor::default());
                // global do PiP: mesma luz/sombra, outra camera (near/far
                // do renderPips do JS: 0,3/900)
                let mut global_pip = global.clone();
                let vp_pip = view_proj(pip.camera, rw as f64 / rh as f64, 0.3, 900.0);
                global_pip[..16].copy_from_slice(&view_proj_relativa(pip.camera, rw as f64 / rh as f64, 0.3, 900.0));
                global_pip[40] = pip.camera[0] as f32;
                global_pip[41] = pip.camera[1] as f32;
                global_pip[42] = pip.camera[2] as f32;
                let buffer_global_pip = criar_buffer(
                    &self.device,
                    &self.queue,
                    "global-pip",
                    &bytes_f32(&global_pip),
                    wgpu::BufferUsages::UNIFORM,
                );
                let grupo_global = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("global-pip"),
                    layout: &self.layout_global,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: buffer_global_pip.as_entire_binding(),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: wgpu::BindingResource::TextureView(&vista_sombra),
                        },
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: wgpu::BindingResource::Sampler(&self.amost_sombra),
                        },
                    ],
                });
                let grupo_fundo = ceu_domo.map(|(topo, horizonte, v5)| {
                    let (direita, cima, frente) = base_camera(
                        [pip.camera[0], pip.camera[1], pip.camera[2]],
                        [pip.camera[3], pip.camera[4], pip.camera[5]],
                    );
                    let tan_meio_fov = (pip.camera[6].to_radians() / 2.0).tan();
                    let mut dados: Vec<f32> = Vec::new();
                    dados.extend_from_slice(&[
                        direita[0] as f32, direita[1] as f32, direita[2] as f32,
                        rw as f32 / rh as f32,
                    ]);
                    dados.extend_from_slice(&[
                        cima[0] as f32, cima[1] as f32, cima[2] as f32,
                        tan_meio_fov as f32,
                    ]);
                    dados.extend_from_slice(&[frente[0] as f32, frente[1] as f32, frente[2] as f32, 1.0]);
                    dados.extend_from_slice(&[topo[0] as f32, topo[1] as f32, topo[2] as f32, 1.0]);
                    dados.extend_from_slice(&[
                        horizonte[0] as f32, horizonte[1] as f32, horizonte[2] as f32, 1.0,
                    ]);
                    dados.extend_from_slice(&[rw as f32, rh as f32, exposicao as f32, modo_saida]);
                    dados.extend_from_slice(&uniforme_ceu_v5(&v5));
                    let buffer = criar_buffer(
                        &self.device,
                        &self.queue,
                        "fundo-pip",
                        &bytes_f32(&dados),
                        wgpu::BufferUsages::UNIFORM,
                    );
                    self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                        label: Some("fundo-pip"),
                        layout: &self.layout_fundo,
                        entries: &[wgpu::BindGroupEntry {
                            binding: 0,
                            resource: buffer.as_entire_binding(),
                        }],
                    })
                });
                faixas_efeitos.push(((vertices_ef.len() / 8) as u32, 6));
                quad_ef(pip.x, pip.y, pip.largura, pip.altura, 1.0, &mut vertices_ef);
                let modo_pip = if self.pos.config().composer() { 2.0 } else { 0.0 };
                empurrar_composicao(
                    &vista_amostra,
                    [
                        0.0, 0.0, pip.alfa as f32, if pip.circulo { 1.0 } else { 0.0 },
                        1.0, 0.0, 0.0, 0.0,
                        pedido.largura as f32, pedido.altura as f32, modo_pip, exposicao as f32,
                    ],
                    &mut grupos_efeitos,
                    &mut uniformes_ef,
                );
                let planos_pip = planos_frustum(&vp_pip);
                pips_gpu.push(PipGpu {
                    _textura_msaa: textura_msaa,
                    vista_cor,
                    vista_resolve,
                    _textura_amostra: textura_amostra,
                    _vista_amostra: vista_amostra,
                    _profundidade: profundidade,
                    vista_profundidade,
                    grupo_global,
                    grupo_fundo,
                    planos: planos_pip,
                });
            }
            if canvas_mexe {
                let vista_canvas = self.textura_canvas.as_ref().unwrap().1.clone();
                faixas_efeitos.push(((vertices_ef.len() / 8) as u32, 6));
                quad_ef(
                    0.0,
                    0.0,
                    pedido.largura as f64,
                    pedido.altura as f64,
                    1.0,
                    &mut vertices_ef,
                );
                let c = efeitos.canvas;
                empurrar_composicao(
                    &vista_canvas,
                    [
                        c.cinza as f32, c.blur as f32, 1.0, 0.0,
                        c.zoom as f32, c.rot.to_radians() as f32, c.tx as f32, c.ty as f32,
                        pedido.largura as f32, pedido.altura as f32, 1.0, exposicao as f32,
                    ],
                    &mut grupos_efeitos,
                    &mut uniformes_ef,
                );
            }
            // pares (textura, uniforme) na ordem das faixas
            grupos_efeitos = grupos_efeitos
                .into_iter()
                .zip(uniformes_ef)
                .flat_map(|(textura, uniforme)| [textura, uniforme])
                .collect();
            if !vertices_ef.is_empty() {
                buffer_efeitos = Some(criar_buffer(
                    &self.device,
                    &self.queue,
                    "efeitos-vertices",
                    &bytes_f32(&vertices_ef),
                    wgpu::BufferUsages::VERTEX,
                ));
            }
        }

        let inicio_desenho = Instant::now();
        let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some("desenho-v1"),
        });
        // tempos por parte (timestamp query entre passes; sem a feature
        // na placa, os marcos so registram os rotulos)
        let mut marcos = MarcosTempos::novo(self.tempos_query_set.as_ref());
        marcos.iniciar(&mut encoder);
        // passe de sombra do sol (etapa 11): profundidade dos projetores
        if let Some(grupo_sombra) = &grupo_sombra {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("sombra-sol"),
                color_attachments: &[],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &vista_sombra,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            pass.set_bind_group(0, grupo_sombra, &[]);
            let (mut ultimo_lado, mut ultima_geo) = (None, None);
            for desenho in desenhos
                .iter()
                .filter(|d| d.projeta_sombra && d.sombra_visivel)
            {
                if ultimo_lado != Some(desenho.lado) {
                    pass.set_pipeline(&self.pipelines_sombra[&desenho.lado]);
                    ultimo_lado = Some(desenho.lado);
                }
                ligar_grupos_desenho(
                    &mut pass,
                    &grupo_desenho,
                    desenho,
                    &self.grupo_ossos_vazio,
                    false,
                );
                let malha = &self.malhas[&desenho.geo];
                let mesma_geo = ultima_geo == Some(desenho.geo);
                if !mesma_geo {
                    pass.set_vertex_buffer(0, malha.vertices.slice(..));
                    ultima_geo = Some(desenho.geo);
                }
                pass.set_vertex_buffer(1, desenho.instancias.slice(..));
                match &malha.indices {
                    Some(indices) => {
                        if !mesma_geo {
                            pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                        }
                        pass.draw_indexed(
                            desenho.inicio..desenho.inicio + desenho.quantidade,
                            0,
                            0..desenho.total_instancias,
                        );
                    }
                    None => {
                        pass.draw(
                            desenho.inicio..desenho.inicio + desenho.quantidade,
                            0..desenho.total_instancias,
                        );
                    }
                }
            }
        }
        marcos.fechar(&mut encoder, "sombra");
        let (vista_cor, vista_resolve) = self.pos.anexo_cor(&self.vista);
        for (numero_passe, (inicio, fim)) in passes.iter().enumerate() {
            let primeiro = numero_passe == 0;
            let ultimo = numero_passe + 1 == passes.len();
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("desenho-v1"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: vista_cor,
                    // resolve do MSAA so no ultimo passe (tampas de stencil
                    // tem passes proprios; resolver a cada um e desperdicio)
                    resolve_target: if ultimo { vista_resolve } else { None },
                    ops: wgpu::Operations {
                        load: if primeiro {
                            // fundo sem domo: linear no composer (o pos faz
                            // ACES/grade depois); na basica, ACES+sRGB direto
                            let limpo = if self.pos.config().composer() {
                                fundo
                            } else {
                                aces_cpu(fundo, exposicao).map(linear_para_srgb)
                            };
                            wgpu::LoadOp::Clear(wgpu::Color {
                                r: limpo[0],
                                g: limpo[1],
                                b: limpo[2],
                                a: 1.0,
                            })
                        } else {
                            wgpu::LoadOp::Load
                        },
                        // ultimo passe com resolve: a copia resolvida e a
                        // que o pos le; guardar o MSAA seria escrita morta
                        store: if ultimo && vista_resolve.is_some() {
                            wgpu::StoreOp::Discard
                        } else {
                            wgpu::StoreOp::Store
                        },
                    },
                    depth_slice: None,
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: self.pos.vista_profundidade(),
                    depth_ops: Some(wgpu::Operations {
                        load: if primeiro {
                            wgpu::LoadOp::Clear(1.0)
                        } else {
                            wgpu::LoadOp::Load
                        },
                        // ninguem le a profundidade principal depois (GTAO
                        // e bokeh tem a sua; proximo quadro limpa)
                        store: if ultimo {
                            wgpu::StoreOp::Discard
                        } else {
                            wgpu::StoreOp::Store
                        },
                    }),
                    // stencil limpo a cada passe: cada tampa conta do zero,
                    // como o clearStencil apos cada tampa no three
                    stencil_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(0),
                        store: if ultimo {
                            wgpu::StoreOp::Discard
                        } else {
                            wgpu::StoreOp::Store
                        },
                    }),
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            pass.set_bind_group(0, &grupo_global, &[]);
            if primeiro {
                if let (Some(grupo_fundo), Some(pipeline_fundo)) =
                    (&grupo_fundo, &self.pipeline_fundo)
                {
                    pass.set_pipeline(pipeline_fundo);
                    pass.set_bind_group(0, grupo_fundo, &[]);
                    pass.draw(0..3, 0..1);
                    pass.set_bind_group(0, &grupo_global, &[]);
                }
            }
            let (mut ultima_chave, mut ultima_geo) = (None, None);
            for &i in &ordem[*inicio..*fim] {
                let desenho = &desenhos[i];
                if !desenho.visivel_camera {
                    continue; // fora do frustum (como o three)
                }
                let chave = chave_de(desenho);
                if ultima_chave != Some(chave) {
                    pass.set_pipeline(&self.pipelines[&chave]);
                    ultima_chave = Some(chave);
                }
                if let Some((_, _, _, _, referencia)) = desenho.stencil {
                    pass.set_stencil_reference(referencia);
                }
                ligar_grupos_desenho(
                    &mut pass,
                    &grupo_desenho,
                    desenho,
                    &self.grupo_ossos_vazio,
                    true,
                );
                let malha = &self.malhas[&desenho.geo];
                let mesma_geo = ultima_geo == Some(desenho.geo);
                if !mesma_geo {
                    pass.set_vertex_buffer(0, malha.vertices.slice(..));
                    ultima_geo = Some(desenho.geo);
                }
                pass.set_vertex_buffer(1, desenho.instancias.slice(..));
                match &malha.indices {
                    Some(indices) => {
                        if !mesma_geo {
                            pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                        }
                        pass.draw_indexed(
                            desenho.inicio..desenho.inicio + desenho.quantidade,
                            0,
                            0..desenho.total_instancias,
                        );
                    }
                    None => {
                        pass.draw(
                            desenho.inicio..desenho.inicio + desenho.quantidade,
                            0..desenho.total_instancias,
                        );
                    }
                }
            }
        }
        marcos.fechar(&mut encoder, "cena");
        // ----- pos do palco: G-buffer do GTAO + profundidade do bokeh -----
        // Redesenha a cena com material override, como o GTAOPass/
        // BokehPass do three (frente apenas, sem blend); semAO fica fora
        // do GTAO. Depois a cadeia de tela cheia (pos.rs) escreve a
        // textura final; na basica nada disto roda (sem composer).
        let tem_pos_cena = self.pos.pipeline_normal().is_some()
            || self.pos.pipeline_profundidade_bokeh().is_some();
        if tem_pos_cena {
            let (direita, cima, frente) =
                base_camera([camera[0], camera[1], camera[2]], [camera[3], camera[4], camera[5]]);
            let grupo_cena_pos =
                self.pos.grupo_cena(&self.device, &self.queue, &vp_rel, [camera[0], camera[1], camera[2]], direita, cima, frente);
            if let (Some(pipeline), Some((vista_normal, vista_profundidade))) =
                (self.pos.pipeline_normal(), self.pos.vistas_gbuffer())
            {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("pos-gbuffer"),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: vista_normal,
                        resolve_target: None,
                        ops: wgpu::Operations {
                            // 0x7777ff, o clear do GTAOPass do three
                            load: wgpu::LoadOp::Clear(wgpu::Color {
                                r: 0x77 as f64 / 255.0,
                                g: 0x77 as f64 / 255.0,
                                b: 1.0,
                                a: 1.0,
                            }),
                            store: wgpu::StoreOp::Store,
                        },
                        depth_slice: None,
                    })],
                    depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                        view: vista_profundidade,
                        depth_ops: Some(wgpu::Operations {
                            load: wgpu::LoadOp::Clear(1.0),
                            store: wgpu::StoreOp::Store,
                        }),
                        stencil_ops: None,
                    }),
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                pass.set_pipeline(pipeline);
                pass.set_bind_group(0, &grupo_cena_pos, &[]);
                let mut ultima_geo = None;
                for desenho in desenhos
                    .iter()
                    .filter(|d| !d.sem_ao && d.visivel_camera)
                {
                ligar_grupos_desenho(
                    &mut pass,
                    &grupo_desenho,
                    desenho,
                    &self.grupo_ossos_vazio,
                    false,
                );
                    let malha = &self.malhas[&desenho.geo];
                    let mesma_geo = ultima_geo == Some(desenho.geo);
                    if !mesma_geo {
                        pass.set_vertex_buffer(0, malha.vertices.slice(..));
                        ultima_geo = Some(desenho.geo);
                    }
                    pass.set_vertex_buffer(1, desenho.instancias.slice(..));
                    match &malha.indices {
                        Some(indices) => {
                            if !mesma_geo {
                                pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                            }
                            pass.draw_indexed(
                                desenho.inicio..desenho.inicio + desenho.quantidade,
                                0,
                                0..desenho.total_instancias,
                            );
                        }
                        None => {
                            pass.draw(
                                desenho.inicio..desenho.inicio + desenho.quantidade,
                                0..desenho.total_instancias,
                            );
                        }
                    }
                }
            }
            marcos.fechar(&mut encoder, "gbuffer"); // redesenho normal/prof. (subparte do gtao)
            // V7.2 otimizacao: G-buffer cheio -> copia a profundidade dele e
            // desenha so os semAO por cima (mesmos bits; ver Pos::profundidade_bokeh_copiada)
            let copia_bokeh = self.pos.profundidade_bokeh_copiada().map(|(origem, destino)| {
                encoder.copy_texture_to_texture(
                    origem.as_image_copy(),
                    destino.as_image_copy(),
                    origem.size(),
                );
            });
            let so_sem_ao = copia_bokeh.is_some();
            let tem_desenho_bokeh =
                !so_sem_ao || desenhos.iter().any(|d| d.sem_ao && d.visivel_camera);
            if let (Some(pipeline), Some(vista_profundidade), true) = (
                self.pos.pipeline_profundidade_bokeh(),
                self.pos.vista_profundidade_bokeh(),
                tem_desenho_bokeh,
            ) {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("pos-bokeh-profundidade"),
                    color_attachments: &[],
                    depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                        view: vista_profundidade,
                        depth_ops: Some(wgpu::Operations {
                            load: if so_sem_ao { wgpu::LoadOp::Load } else { wgpu::LoadOp::Clear(1.0) },
                            store: wgpu::StoreOp::Store,
                        }),
                        stencil_ops: None,
                    }),
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                pass.set_pipeline(pipeline);
                pass.set_bind_group(0, &grupo_cena_pos, &[]);
                let mut ultima_geo = None;
                for desenho in desenhos.iter().filter(|d| d.visivel_camera && (!so_sem_ao || d.sem_ao)) {
                ligar_grupos_desenho(
                    &mut pass,
                    &grupo_desenho,
                    desenho,
                    &self.grupo_ossos_vazio,
                    false,
                );
                    let malha = &self.malhas[&desenho.geo];
                    let mesma_geo = ultima_geo == Some(desenho.geo);
                    if !mesma_geo {
                        pass.set_vertex_buffer(0, malha.vertices.slice(..));
                        ultima_geo = Some(desenho.geo);
                    }
                    pass.set_vertex_buffer(1, desenho.instancias.slice(..));
                    match &malha.indices {
                        Some(indices) => {
                            if !mesma_geo {
                                pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                            }
                            pass.draw_indexed(
                                desenho.inicio..desenho.inicio + desenho.quantidade,
                                0,
                                0..desenho.total_instancias,
                            );
                        }
                        None => {
                            pass.draw(
                                desenho.inicio..desenho.inicio + desenho.quantidade,
                                0..desenho.total_instancias,
                            );
                        }
                    }
                }
            }
        }
        if !tem_pos_cena {
            marcos.fechar(&mut encoder, "gbuffer"); // sem G-buffer: vazio
        }
        marcos.fechar(&mut encoder, "bokeh"); // profundidade (soma c/ o passe)
        // cadeia de tela cheia do pos (GTAO/bloom/bokeh/saida); foco =
        // distancia camera->alvo, como o definirFoco do player; semente
        // do grao = quadro global (funcao pura de cena/quadro)
        let quadro_global: usize = pacote.cenas[..pedido.cena]
            .iter()
            .map(|c| c.quadros)
            .sum::<usize>()
            + pedido.quadro;
        self.pos.aplicar(
            &self.device,
            &self.queue,
            &mut encoder,
            &self.vista,
            &ParamsQuadro {
                foco: ((camera[0] - camera[3]).powi(2)
                    + (camera[1] - camera[4]).powi(2)
                    + (camera[2] - camera[5]).powi(2))
                .sqrt() as f32,
                near: near as f32,
                far: far as f32,
                fov_graus: camera[6] as f32,
                aspecto: aspecto as f32,
                semente_grao: quadro_global as u32,
                exposicao: exposicao as f32,
                base_camera: {
                    let (direita, cima, frente) = base_camera(
                        [camera[0], camera[1], camera[2]],
                        [camera[3], camera[4], camera[5]],
                    );
                    [direita, cima, frente].map(|v| v.map(|x| x as f32))
                },
                ceu: ceu_para_ssr,
            },
            &mut marcos,
        );
        // passes de efeitos (lupa/janela/dividida + filtro/transformacao
        // do canvas): depois do pos, antes da camada 2D — o canvas do
        // player ja vem com 3D+PiP e o CSS mexe nele inteiro; o DOM (2D)
        // fica por cima sem transformacao
        if dividida {
            // tela dividida: o player nao desenha a camera principal
            // (clear) e as metades cobrem a tela; aqui limpa p/ preto
            let _pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("efeitos-dividida-limpa"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &self.vista,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                    depth_slice: None,
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
        }
        for pip in &pips_gpu {
            for (numero_passe, (inicio, fim)) in passes.iter().enumerate() {
                let primeiro = numero_passe == 0;
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("efeitos-pip"),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &pip.vista_cor,
                        resolve_target: pip.vista_resolve.as_ref(),
                        ops: wgpu::Operations {
                            load: if primeiro {
                                let limpo = if self.pos.config().composer() {
                                    fundo
                                } else {
                                    aces_cpu(fundo, exposicao).map(linear_para_srgb)
                                };
                                wgpu::LoadOp::Clear(wgpu::Color {
                                    r: limpo[0],
                                    g: limpo[1],
                                    b: limpo[2],
                                    a: 1.0,
                                })
                            } else {
                                wgpu::LoadOp::Load
                            },
                            store: wgpu::StoreOp::Store,
                        },
                        depth_slice: None,
                    })],
                    depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                        view: &pip.vista_profundidade,
                        depth_ops: Some(wgpu::Operations {
                            load: if primeiro {
                                wgpu::LoadOp::Clear(1.0)
                            } else {
                                wgpu::LoadOp::Load
                            },
                            store: wgpu::StoreOp::Store,
                        }),
                        stencil_ops: Some(wgpu::Operations {
                            load: wgpu::LoadOp::Clear(0),
                            store: wgpu::StoreOp::Store,
                        }),
                    }),
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                pass.set_bind_group(0, &pip.grupo_global, &[]);
                if primeiro {
                    if let (Some(grupo_fundo), Some(pipeline_fundo)) =
                        (&pip.grupo_fundo, &self.pipeline_fundo)
                    {
                        pass.set_pipeline(pipeline_fundo);
                        pass.set_bind_group(0, grupo_fundo, &[]);
                        pass.draw(0..3, 0..1);
                        pass.set_bind_group(0, &pip.grupo_global, &[]);
                    }
                }
                let (mut ultima_chave, mut ultima_geo) = (None, None);
                for &i in &ordem[*inicio..*fim] {
                    let desenho = &desenhos[i];
                    if let Some(esfera) = &desenho.esfera_mundo {
                        if esfera_fora_frustum(esfera, &pip.planos) {
                            continue;
                        }
                    }
                    let chave = chave_de(desenho);
                    if ultima_chave != Some(chave) {
                        pass.set_pipeline(&self.pipelines[&chave]);
                        ultima_chave = Some(chave);
                    }
                    if let Some((_, _, _, _, referencia)) = desenho.stencil {
                        pass.set_stencil_reference(referencia);
                    }
                    ligar_grupos_desenho(
                        &mut pass,
                        &grupo_desenho,
                        desenho,
                        &self.grupo_ossos_vazio,
                        true,
                    );
                    let malha = &self.malhas[&desenho.geo];
                    let mesma_geo = ultima_geo == Some(desenho.geo);
                    if !mesma_geo {
                        pass.set_vertex_buffer(0, malha.vertices.slice(..));
                        ultima_geo = Some(desenho.geo);
                    }
                    pass.set_vertex_buffer(1, desenho.instancias.slice(..));
                    match &malha.indices {
                        Some(indices) => {
                            if !mesma_geo {
                                pass.set_index_buffer(indices.slice(..), wgpu::IndexFormat::Uint32);
                            }
                            pass.draw_indexed(
                                desenho.inicio..desenho.inicio + desenho.quantidade,
                                0,
                                0..desenho.total_instancias,
                            );
                        }
                        None => {
                            pass.draw(
                                desenho.inicio..desenho.inicio + desenho.quantidade,
                                0..desenho.total_instancias,
                            );
                        }
                    }
                }
            }
        }
        if let (Some(buffer_efeitos), Some(pipeline_efeitos)) =
            (&buffer_efeitos, &self.pipeline_efeitos)
        {
            // composicao dos PiPs sobre o canvas
            let n_pips = pips_gpu.len();
            if n_pips > 0 {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("efeitos-composicao-pip"),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &self.vista,
                        resolve_target: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Load,
                            store: wgpu::StoreOp::Store,
                        },
                        depth_slice: None,
                    })],
                    depth_stencil_attachment: None,
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                pass.set_pipeline(pipeline_efeitos);
                pass.set_vertex_buffer(0, buffer_efeitos.slice(..));
                for (i, (inicio, quantidade)) in faixas_efeitos[..n_pips].iter().enumerate() {
                    pass.set_bind_group(0, &grupos_efeitos[i * 2], &[]);
                    pass.set_bind_group(1, &grupos_efeitos[i * 2 + 1], &[]);
                    pass.draw(*inicio..*inicio + *quantidade, 0..1);
                }
            }
            if canvas_mexe {
                // copia o canvas (3D+PiP) e compoe de volta com o filtro/
                // transformacao do CSS
                if let Some((textura_canvas, _)) = &self.textura_canvas {
                    encoder.copy_texture_to_texture(
                        wgpu::TexelCopyTextureInfo {
                            texture: &self.textura,
                            mip_level: 0,
                            origin: wgpu::Origin3d::ZERO,
                            aspect: wgpu::TextureAspect::All,
                        },
                        wgpu::TexelCopyTextureInfo {
                            texture: textura_canvas,
                            mip_level: 0,
                            origin: wgpu::Origin3d::ZERO,
                            aspect: wgpu::TextureAspect::All,
                        },
                        wgpu::Extent3d {
                            width: pedido.largura,
                            height: pedido.altura,
                            depth_or_array_layers: 1,
                        },
                    );
                }
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("efeitos-composicao-canvas"),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &self.vista,
                        resolve_target: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Load,
                            store: wgpu::StoreOp::Store,
                        },
                        depth_slice: None,
                    })],
                    depth_stencil_attachment: None,
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                pass.set_pipeline(pipeline_efeitos);
                pass.set_vertex_buffer(0, buffer_efeitos.slice(..));
                let (inicio, quantidade) = faixas_efeitos[n_pips];
                pass.set_bind_group(0, &grupos_efeitos[n_pips * 2], &[]);
                pass.set_bind_group(1, &grupos_efeitos[n_pips * 2 + 1], &[]);
                pass.draw(inicio..inicio + quantidade, 0..1);
            }
        }
        marcos.fechar(&mut encoder, "efeitos");
        // passe da camada 2D: por cima de tudo, sem profundidade, na ordem
        // da lista do manifesto (a ordem do DOM do player)
        if let (Some(buffer_2d), Some(pipeline_2d)) = (&buffer_2d, &self.pipeline_2d) {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("camada-2d"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &self.vista,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Load,
                        store: wgpu::StoreOp::Store,
                    },
                    depth_slice: None,
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            pass.set_pipeline(pipeline_2d);
            pass.set_vertex_buffer(0, buffer_2d.slice(..));
            for (grupo, (inicio, quantidade)) in grupos_2d.iter().zip(faixas_2d.iter()) {
                pass.set_bind_group(0, grupo, &[]);
                pass.draw(*inicio..*inicio + *quantidade, 0..1);
            }
        }
        marcos.fechar(&mut encoder, "2d");
        // leitura de volta no slot do rodizio: submete e pede o mapa sem
        // esperar (quem espera e o colher, ate QUADROS_EM_VOO depois)
        let slot = self.proxima_leitura;
        self.proxima_leitura = (slot + 1) % self.leituras.len();
        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo {
                texture: &self.textura,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::TexelCopyBufferInfo {
                buffer: &self.leituras[slot],
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(self.bytes_por_linha),
                    rows_per_image: Some(pedido.altura),
                },
            },
            wgpu::Extent3d {
                width: pedido.largura,
                height: pedido.altura,
                depth_or_array_layers: 1,
            },
        );
        marcos.fechar(&mut encoder, "leitura");
        // resolve dos timestamps no buffer do slot (mesmo rodizio) +
        // copia p/ o buffer mapeavel do mesmo slot
        if let (Some(query_set), Some((resolve, leitura_tempos))) = (
            &self.tempos_query_set,
            self.tempos_buffers.get(slot),
        ) {
            encoder.resolve_query_set(
                query_set,
                0..marcos.total_marcos(),
                resolve,
                0,
            );
            encoder.copy_buffer_to_buffer(
                resolve,
                0,
                leitura_tempos,
                0,
                (marcos.total_marcos() * 8) as u64,
            );
        }
        let preparo_ms = inicio_preparo.elapsed().as_secs_f64() * 1000.0;
        let submissao = self.queue.submit([encoder.finish()]);
        let (tx, rx) = std::sync::mpsc::channel();
        self.leituras[slot]
            .slice(..)
            .map_async(wgpu::MapMode::Read, move |r| {
                let _ = tx.send(r);
            });
        let rx_tempos = self.tempos_buffers.get(slot).map(|(_, leitura_tempos)| {
            let (tx, rx) = std::sync::mpsc::channel();
            leitura_tempos
                .slice(..)
                .map_async(wgpu::MapMode::Read, move |r| {
                    let _ = tx.send(r);
                });
            rx
        });
        // avanca a fila sem bloquear: callbacks de mapa dos quadros
        // anteriores disparam e a GPU nao fica esperando a CPU
        let _ = self.device.poll(wgpu::PollType::Poll);
        Ok(QuadroPendente {
            contagem,
            preparo_ms,
            inicio_desenho,
            largura: pedido.largura,
            altura: pedido.altura,
            slot,
            submissao,
            rx,
            rotulos_tempos: marcos.rotulos,
            rx_tempos,
        })
    }
}

fn niveis_mipmap(largura: u32, altura: u32) -> u32 {
    let maior = largura.max(altura).max(1);
    32 - maior.leading_zeros()
}

/// Reduz RGBA8 pela metade (media 2x2 com borda replicada).
fn reduzir_mipmap(pixels: &[u8], largura: u32, altura: u32) -> Vec<u8> {
    let (w, h) = (largura as usize, altura as usize);
    let (nw, nh) = ((w / 2).max(1), (h / 2).max(1));
    let mut out = vec![0u8; nw * nh * 4];
    for y in 0..nh {
        for x in 0..nw {
            for canal in 0..4 {
                let mut soma = 0u32;
                for dy in 0..2 {
                    for dx in 0..2 {
                        let sx = (x * 2 + dx).min(w - 1);
                        let sy = (y * 2 + dy).min(h - 1);
                        soma += pixels[(sy * w + sx) * 4 + canal] as u32;
                    }
                }
                out[(y * nw + x) * 4 + canal] = ((soma + 2) / 4) as u8;
            }
        }
    }
    out
}

/// BMP 24 bits (BGR, linhas de baixo p/ cima, padding de 4 bytes).
fn escrever_bmp(caminho: &str, largura: u32, altura: u32, rgba: &[u8]) -> Resultado<()> {
    let linha_bytes = (largura as usize * 3).div_ceil(4) * 4;
    let tamanho_imagem = linha_bytes * altura as usize;
    let tamanho_arquivo = 54 + tamanho_imagem;
    let mut out: Vec<u8> = Vec::with_capacity(tamanho_arquivo);
    out.extend_from_slice(b"BM");
    out.extend_from_slice(&(tamanho_arquivo as u32).to_le_bytes());
    out.extend_from_slice(&[0, 0, 0, 0]);
    out.extend_from_slice(&54u32.to_le_bytes());
    out.extend_from_slice(&40u32.to_le_bytes());
    out.extend_from_slice(&(largura as i32).to_le_bytes());
    out.extend_from_slice(&(altura as i32).to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&24u16.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&(tamanho_imagem as u32).to_le_bytes());
    out.extend_from_slice(&2835i32.to_le_bytes());
    out.extend_from_slice(&2835i32.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    for linha in (0..altura as usize).rev() {
        let mut escritos = 0usize;
        for coluna in 0..largura as usize {
            let p = (linha * largura as usize + coluna) * 4;
            out.extend_from_slice(&[rgba[p + 2], rgba[p + 1], rgba[p]]);
            escritos += 3;
        }
        while escritos < linha_bytes {
            out.push(0);
            escritos += 1;
        }
    }
    std::fs::write(caminho, &out).map_err(|e| format!("nao consegui gravar {caminho}: {e}"))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn convencao_do_vidro_v72() {
        let d = |j: &str| crate::json::analisar(j).unwrap();
        let std = "MeshStandardMaterial";
        // nome do material
        assert!(vidro_do_material(std, &d(r#"{"nome":"vidro"}"#), false, "").is_some());
        assert!(vidro_do_material(std, &d(r#"{"nome":"vidro_lado"}"#), false, "").is_some());
        // vidroV6 opaco das fachadas e material comum ficam de fora
        assert!(vidro_do_material(std, &d(r#"{"nome":"vidroV6"}"#), false, "").is_none());
        assert!(vidro_do_material(std, &d(r#"{"nome":"parede"}"#), false, "").is_none());
        // userData.vidro no material, com opacidade/ior
        let (base, ior) = vidro_do_material(
            std, &d(r#"{"vidro":{"opacidade":0.3,"ior":1.33}}"#), false, "").unwrap();
        assert!((base - 0.3).abs() < 1e-9 && (ior - 1.33).abs() < 1e-9);
        assert!(vidro_do_material(std, &d(r#"{"vidro":false}"#), false, "").is_none());
        // Mesh: userData.vidro ou nome "vidro*" com material transparente
        assert!(vidro_do_material(std, &d(r#"{}"#), true, "").is_some());
        assert!(vidro_do_material(std, &d(r#"{"transparent":true,"opacity":0.4}"#), false, "vidro_porta").is_some());
        assert!(vidro_do_material(std, &d(r#"{}"#), false, "vidro_porta").is_none());
        // MeshPhysicalMaterial com transmission
        let (base, _) = vidro_do_material(
            "MeshPhysicalMaterial", &d(r#"{"transmission":1,"ior":1.5}"#), false, "").unwrap();
        assert!((base - 0.08).abs() < 1e-9);
        // automatico (vidro do kit) e o limite da base
        let kit = r#"{"transparent":true,"opacity":0.3,"roughness":0.05,"depthWrite":false}"#;
        assert!(vidro_do_material(std, &d(kit), false, "").is_some());
        let (base, _) = vidro_do_material(std, &d(r#"{"vidro":{"opacidade":0}}"#), false, "").unwrap();
        assert_eq!(base, 0.04);
        // codificacao no uniforme: inteiro = ior*100, fracao = base
        let w = codificar_vidro(0.22, 1.5);
        assert_eq!(w.floor(), 150.0);
        assert!((w.fract() - 0.22).abs() < 1e-4);
    }

    #[test]
    fn buraco_vira_retangulo() {
        // mesmos 4 planos que engine/terreno.js (planosCorte) manda para x 1..5, z -3..1
        let planos = crate::json::analisar("[[-1,0,0,1],[1,0,0,-5],[0,0,-1,-3],[0,0,1,-1]]").unwrap();
        assert_eq!(retangulo_buraco(planos.as_lista().unwrap()), Some([1.0, -3.0, 5.0, 1.0]));
        let torto = crate::json::analisar("[[-1,0,0,1],[1,0,0,-5],[0,0,-1,-3],[0.7,0,0.7,-1]]").unwrap();
        assert_eq!(retangulo_buraco(torto.as_lista().unwrap()), None);
        let um = crate::json::analisar("[[0,0,1,-2]]").unwrap();
        assert_eq!(retangulo_buraco(um.as_lista().unwrap()), None);
    }

    #[test]
    fn bmp_cabecalho_e_padding() {
        let caminho = std::env::temp_dir().join("mm-teste-bmp.bmp");
        let pixels = vec![255u8, 0, 0, 255, 0, 255, 0, 255]; // 2x1
        escrever_bmp(caminho.to_str().unwrap(), 2, 1, &pixels).unwrap();
        let dados = std::fs::read(&caminho).unwrap();
        assert_eq!(&dados[0..2], b"BM");
        assert_eq!(dados.len(), 54 + 8); // linha 6 B + 2 padding
        assert_eq!(&dados[54..60], &[0, 0, 255, 0, 255, 0]); // BGR
        let _ = std::fs::remove_file(caminho);
    }

    #[test]
    fn tempos_partes_agrega_segmentos_e_recusa_invalido() {
        // periodo 1000 ns/tick: 1 tick = 0,001 ms... usa ticks grandes
        let rotulos = [
            "sombra", "cena", "gbuffer", "bokeh", "gtao", "denoise",
            "gtao", "bloom", "bokeh", "saida", "efeitos", "2d", "leitura",
        ];
        // marcos (ticks de 1 us): segmentos 1,10,2,1,3,2,0,2,1,2,0,1,2 ms
        let marcos = [
            1_000_000, 1_001_000, 1_011_000, 1_013_000, 1_014_000,
            1_017_000, 1_019_000, 1_019_000, 1_021_000, 1_022_000,
            1_024_000, 1_024_000, 1_025_000, 1_027_000,
        ];
        let partes = agregar_tempos_partes(&rotulos, &marcos, 1000.0).unwrap();
        assert_eq!(partes.sombra, 1.0);
        assert_eq!(partes.cena, 10.0);
        assert_eq!(partes.gtao, 7.0); // gbuffer + passe + denoise somam
        assert_eq!(partes.gbuffer, 2.0); // subparte, fora da soma
        assert_eq!(partes.denoise, 2.0);
        assert_eq!(partes.bokeh, 2.0); // profundidade + passe somam
        assert_eq!(partes.bloom, 2.0);
        assert_eq!(partes.saida, 2.0);
        assert_eq!(partes.efeitos, 0.0);
        assert_eq!(partes.camada2d, 1.0);
        assert_eq!(partes.leitura, 2.0);
        assert_eq!(partes.soma(), 27.0);
        // invalido nao vira numero: zero, nao monotonico, faltando marco
        assert!(agregar_tempos_partes(&rotulos, &[0; 14], 1000.0).is_none());
        let mut torto = marcos;
        torto[5] = torto[4] - 1;
        assert!(agregar_tempos_partes(&rotulos, &torto, 1000.0).is_none());
        assert!(agregar_tempos_partes(&rotulos, &marcos[..5], 1000.0).is_none());
        assert!(agregar_tempos_partes(&["desconhecido"], &[1, 2], 1000.0).is_none());
        assert!(agregar_tempos_partes(&rotulos, &marcos, 0.0).is_none());
    }

    #[test]
    fn matriz_osso_visivel_e_escondida() {
        // peca transladada (1,2,3): osso = mundo (inversa/ligacao identidade)
        let mut mundo = IDENTIDADE64;
        mundo[12] = 1.0;
        mundo[13] = 2.0;
        mundo[14] = 3.0;
        assert_eq!(
            matriz_osso(&mundo, &IDENTIDADE64, &IDENTIDADE64, true),
            mundo
        );
        // peca escondida: matriz zero (vertices colapsam, some da tela)
        assert_eq!(
            matriz_osso(&mundo, &IDENTIDADE64, &IDENTIDADE64, false),
            [0.0; 16]
        );
    }

    #[test]
    fn corte_e_stencil_do_three() {
        // corte eixo z em z=0 (normal -z): mantem z <= 0, descarta a frente
        let plano = [0.0, 0.0, -1.0, 0.0];
        assert!(dentro_do_corte(plano, [0.0, 0.0, -0.5]));
        assert!(dentro_do_corte(plano, [0.0, 0.0, 0.0]));
        assert!(!dentro_do_corte(plano, [0.0, 0.0, 0.5]));
        // constantes das tampas de didaticos.js
        assert_eq!(
            stencil_func_wgpu(519),
            Some(wgpu::CompareFunction::Always)
        );
        assert_eq!(
            stencil_func_wgpu(517),
            Some(wgpu::CompareFunction::NotEqual)
        );
        assert_eq!(
            stencil_op_wgpu(34055),
            Some(wgpu::StencilOperation::IncrementWrap)
        );
        assert_eq!(
            stencil_op_wgpu(34056),
            Some(wgpu::StencilOperation::DecrementWrap)
        );
        assert_eq!(
            stencil_op_wgpu(7681),
            Some(wgpu::StencilOperation::Replace)
        );
        assert_eq!(stencil_func_wgpu(999), None);
        assert_eq!(stencil_op_wgpu(999), None);
    }

    #[test]
    fn aces_e_sombra_e_mipmap() {
        // ACES: preto fica preto, cinza medio escurece (exposicao 0,88),
        // branco estourado satura sem passar de 1
        assert_eq!(aces_cpu([0.0, 0.0, 0.0], 0.88), [0.0, 0.0, 0.0]);
        let medio = aces_cpu([0.5, 0.5, 0.5], 0.88);
        assert!(medio[0] > 0.3 && medio[0] < 0.65, "{medio:?}");
        assert!((medio[0] - medio[1]).abs() < 0.01);
        let estourado = aces_cpu([8.0, 8.0, 8.0], 0.88);
        assert!(estourado.iter().all(|v| *v <= 1.0 && *v > 0.9));
        // camera de sombra: alvo no centro do mapa, z entre near/far
        let vp = view_proj_sombra(
            [7.0, 17.0, 10.2],
            [0.0, 1.6, -1.0],
            [-14.0, 14.0, 14.0, -14.0, 1.0, 70.0],
        );
        let aplica = |p: [f32; 3]| {
            let mut clip = [0f32; 4];
            for lin in 0..4 {
                clip[lin] = vp[lin] * p[0] + vp[4 + lin] * p[1] + vp[8 + lin] * p[2] + vp[12 + lin];
            }
            [clip[0] / clip[3], clip[1] / clip[3], clip[2] / clip[3]]
        };
        let centro = aplica([0.0, 1.6, -1.0]);
        assert!(centro[0].abs() < 1e-4 && centro[1].abs() < 1e-4, "{centro:?}");
        assert!(centro[2] > 0.0 && centro[2] < 1.0);
        // mipmap: niveis e media 2x2
        assert_eq!(niveis_mipmap(512, 512), 10);
        assert_eq!(niveis_mipmap(2070, 256), 12);
        assert_eq!(niveis_mipmap(1, 1), 1);
        let pixels = vec![
            0, 0, 0, 255, 100, 0, 0, 255, //
            200, 0, 0, 255, 255, 0, 0, 255,
        ];
        assert_eq!(reduzir_mipmap(&pixels, 2, 2), vec![139, 0, 0, 255]);
    }

    #[test]
    fn view_proj_ponto_a_frente() {
        // camera na origem olhando p/ -z... aqui alvo (0,0,-10), fov 90
        let vp = view_proj([0.0, 0.0, 0.0, 0.0, 0.0, -10.0, 90.0], 1.0, 0.5, 100.0);
        let aplica = |p: [f32; 3]| {
            let mut clip = [0f32; 4];
            for lin in 0..4 {
                clip[lin] = vp[lin] * p[0] + vp[4 + lin] * p[1] + vp[8 + lin] * p[2] + vp[12 + lin];
            }
            [clip[0] / clip[3], clip[1] / clip[3], clip[2] / clip[3]]
        };
        let centro = aplica([0.0, 0.0, -10.0]);
        assert!(centro[0].abs() < 1e-5 && centro[1].abs() < 1e-5);
        assert!(centro[2] > 0.0 && centro[2] < 1.0);
        let direita = aplica([10.0, 0.0, -10.0]);
        assert!((direita[0] - 1.0).abs() < 1e-4);
        let cima = aplica([0.0, 10.0, -10.0]);
        assert!((cima[1] - 1.0).abs() < 1e-4);
    }

    #[test]
    fn profundidade_longe_da_origem() {
        // dois pontos a 2 mm um do outro, a 3 m da camera, em x=3000 e near
        // 0,015: pela matriz relativa a profundidade guarda a ordem
        let camera = [3000.3, 12.7, 5.1, 3000.0, 12.1, 2.0, 38.0];
        let vp = view_proj_relativa(camera, 0.5625, 0.015, 900.0);
        let z = |p: [f64; 3]| {
            let r = [0, 1, 2].map(|i| p[i] as f32 - camera[i] as f32);
            let linha = |l: usize| vp[l] * r[0] + vp[4 + l] * r[1] + vp[8 + l] * r[2] + vp[12 + l];
            linha(2) / linha(3)
        };
        for k in 0..200 {
            let x = 2999.5 + k as f64 * 0.005;
            assert!(z([x, 12.2, 2.002]) < z([x, 12.2, 2.0]), "x={x}");
        }
    }

    #[test]
    fn ordenacao_transparente_como_o_three() {
        // (grupo, groupOrder, renderOrder, material, profundidade):
        // opaco frente->tras, tampa na ordem dos nos, transparente
        // tras->frente; groupOrder/renderOrder mandam dentro do grupo
        // mesmo contra a profundidade, material desempata o opaco
        let chaves = vec![
            (2u8, 0i64, 0i64, 0usize, 5.0f64), // 0 transparente perto
            (0, 0, 0, 0, 9.0),                  // 1 opaco longe
            (2, 0, 0, 0, 20.0),                 // 2 transparente longe
            (0, 0, 0, 0, 3.0),                  // 3 opaco perto
            (1, 0, 1, 0, 1.0),                  // 4 tampa
            (2, 0, -1, 0, 1.0),                 // 5 transparente renderOrder menor
            (0, 0, 2, 0, 1.0),                  // 6 opaco renderOrder maior
            (2, 0, 0, 0, 20.0),                 // 7 transparente longe (empate com o 2)
            (0, 0, 0, 1, 1.0),                  // 8 opaco material maior, mais perto
            (2, -1, 9, 0, 1.0),                 // 9 transparente groupOrder menor
        ];
        let mut ordem: Vec<usize> = (0..chaves.len()).collect();
        ordenar_desenhos(&chaves, &mut ordem);
        assert_eq!(ordem, vec![3, 1, 8, 6, 4, 9, 5, 2, 7, 0]);
    }

    #[test]
    fn sem_ao_herda_do_grupo() {
        // grupo semAO (1) com filho (2) e neto (3); irmao (4) fora;
        // marca propria (5) vale so p/ si e descendentes
        let proprios = vec![false, true, false, false, false, true, false];
        let pais = vec![-1, 0, 1, 2, 0, 4, 5];
        assert_eq!(
            sem_ao_efetivo(&proprios, &pais),
            vec![false, true, true, true, false, true, true]
        );
        // pai invalido/depois do filho: nao herda, sem panic
        assert_eq!(sem_ao_efetivo(&[false, false], &[1, 9]), vec![false, false]);
        assert!(sem_ao_efetivo(&[], &[]).is_empty());
    }

    #[test]
    fn elementos_2d_do_manifesto() {
        let cena = crate::json::analisar(
            r#"{"camada2d":{"largura":1080,"altura":1920,
              "estados":[[{"forma":"imagem","textura":"abc","x":0,"y":0,"largura":1080,"altura":1920,"rotacao":0,"opacidade":1,"papel":"legenda","texto":"oi"},
                          {"forma":"retangulo","x":540,"y":960,"largura":108,"altura":192,"raio":10,"cor":[1,0,0,0.5],"opacidade":0.5,"papel":"progresso"},
                          {"forma":"linha","pontos":[[0,0],[1080,1920]],"largura":10,"cor":[1,1,1,1],"opacidade":1,"papel":"guia"},
                          {"forma":"desconhecida","x":0,"y":0}],
                         []],
              "quadros":[0,null,1]}}"#,
        )
        .unwrap();
        let elementos = elementos_2d(&cena, 0, 540, 960);
        assert_eq!(elementos.len(), 3); // forma desconhecida pulada, sem panic
        assert_eq!(elementos[0].textura.as_deref(), Some("abc"));
        assert_eq!(elementos[0].vertices.len(), 6);
        // quad de tela cheia: primeiro vertice no canto superior esquerdo
        assert_eq!(elementos[0].vertices[0][0], -1.0);
        assert_eq!(elementos[0].vertices[0][1], 1.0);
        assert_eq!(elementos[0].vertices[0][2], 0.0); // uv
        // retangulo: alfa = cor.a * opacidade
        assert!((elementos[1].vertices[0][7] - 0.25).abs() < 1e-6);
        assert!(elementos[1].textura.is_none());
        // linha: segmento + pontas redondas
        assert!(elementos[2].vertices.len() > 12);
        // quadro sem elementos e pacote antigo sem camada2d: vazio
        assert!(elementos_2d(&cena, 1, 540, 960).is_empty());
        assert!(elementos_2d(&cena, 2, 540, 960).is_empty());
        let antiga = crate::json::analisar(r#"{"cena":{}}"#).unwrap();
        assert!(elementos_2d(&antiga, 0, 540, 960).is_empty());
    }

    #[test]
    fn todo_draw_liga_os_grupos_do_pipeline() {
        // Guarda estrutural sem GPU (falha das etapas 9-11 no PC): o shader
        // principal usa @group(3) e o layout desenho-v1 tem 4 grupos, entao
        // o passe principal TEM de ligar o grupo 3; o de sombra usa so 0..2.
        let fonte = include_str!("desenho.rs");
        assert!(fonte.contains("@group(3) @binding(0) var textura_mapa"));
        // um unico lugar liga o grupo 3: dentro de ligar_grupos_desenho,
        // atras do com_textura
        assert_eq!(fonte.matches(concat!("pass.set_bind_group", "(3")).count(), 1);
        let ini = fonte.find("fn ligar_grupos_desenho").unwrap();
        let fim = fonte[ini..].find("\n}\n").unwrap() + ini;
        let corpo = &fonte[ini..fim];
        for grupo in ["set_bind_group(1", "set_bind_group(\n        2,", "set_bind_group(3"] {
            assert!(corpo.contains(grupo), "helper sem {grupo}");
        }
        assert!(corpo.contains("if com_textura"));
        // os passes de desenho chamam o helper: sombra, G-buffer do GTAO
        // e profundidade do bokeh sem textura; principal com textura
        assert_eq!(fonte.matches("\n                ligar_grupos_desenho(").count(), 4);
        assert_eq!(
            fonte
                .matches("&self.grupo_ossos_vazio,\n                    false,")
                .count(),
            3
        );
        assert!(fonte.contains("&self.grupo_ossos_vazio,\n                    true,"));
        // passe de PiP (lupa/janela/dividida) tambem passa pelo helper,
        // com textura, um nivel de indentacao a mais
        assert_eq!(fonte.matches("\n                    ligar_grupos_desenho(").count(), 1);
    }

    #[test]
    fn efeitos_do_manifesto_e_anel() {
        let cena = crate::json::analisar(
            r#"{"camada2d":{"largura":1080,"altura":1920,
                 "estados":[[{"forma":"anel","x":100,"y":200,"largura":400,"altura":400,"raio":200,"espessura":14,"cor":[1,1,1,1],"opacidade":1,"papel":"moldura"},
                             {"forma":"retangulo","x":500,"y":900,"largura":20,"altura":10,"raio":2,"rotacao":90,"cor":[1,0,0,1],"opacidade":1,"papel":"confete"}]],
                 "quadros":[0]},
               "efeitos":{"largura":1080,"altura":1920,
                 "estados":[{"canvas":{"cinza":0.5,"blur":4,"zoom":1.2,"tx":10,"ty":-20,"rot":-3},
                             "dividida":true,
                             "pips":[{"tipo":"lupa","x":100,"y":200,"largura":400,"altura":400,"alfa":0.8,"circulo":true,
                                      "camera":{"posicao":[0,2,8],"alvo":[0,1,0],"fov":38}},
                                     {"tipo":"janela","x":0,"y":0,"largura":0,"altura":10,"alfa":1,"circulo":false,
                                      "camera":{"posicao":[0,2,8],"alvo":[0,1,0],"fov":38}}]}],
                 "quadros":[0,null]}}"#,
        )
        .unwrap();
        let elementos = elementos_2d(&cena, 0, 540, 960);
        assert_eq!(elementos.len(), 2);
        // anel: 28 pontos de contorno x 6 vertices da faixa
        assert_eq!(elementos[0].vertices.len(), 28 * 6);
        // retangulo girado 90 graus: largura/altura trocam no NDC
        let xs: Vec<f32> = elementos[1].vertices.iter().map(|v| v[0]).collect();
        let ys: Vec<f32> = elementos[1].vertices.iter().map(|v| v[1]).collect();
        let larg_ndc = xs.iter().cloned().fold(f32::MIN, f32::max)
            - xs.iter().cloned().fold(f32::MAX, f32::min);
        let alt_ndc = ys.iter().cloned().fold(f32::MIN, f32::max)
            - ys.iter().cloned().fold(f32::MAX, f32::min);
        assert!(alt_ndc > larg_ndc, "{larg_ndc} {alt_ndc}");
        // efeitos escalados p/ a saida (metade): tx/blur/pip pela metade
        let efeitos = efeitos_quadro(&cena, 0, 540, 960).unwrap();
        assert!(efeitos.canvas.mexe());
        assert_eq!(efeitos.canvas.tx, 5.0);
        assert_eq!(efeitos.canvas.blur, 2.0);
        assert!(efeitos.dividida);
        assert_eq!(efeitos.pips.len(), 1); // pip de largura 0 pulado
        assert_eq!(efeitos.pips[0].largura, 200.0);
        assert!(efeitos.pips[0].circulo);
        assert_eq!(efeitos.pips[0].camera[6], 38.0);
        // quadro sem efeitos e pacote antigo: None
        assert!(efeitos_quadro(&cena, 1, 540, 960).is_none());
        let antiga = crate::json::analisar(r#"{"cena":{}}"#).unwrap();
        assert!(efeitos_quadro(&antiga, 0, 540, 960).is_none());
    }

    #[test]
    fn sem_2d_tira_canvas_css_e_mantem_pip_dividida() {
        // mesmo manifesto do teste de efeitos: canvas mexendo + dividida + 1 PiP
        let cena = crate::json::analisar(
            r#"{"efeitos":{"largura":1080,"altura":1920,
                 "estados":[{"canvas":{"cinza":0.5,"blur":4,"zoom":1.2,"tx":10,"ty":-20,"rot":-3},
                             "dividida":true,
                             "pips":[{"tipo":"lupa","x":100,"y":200,"largura":400,"altura":400,"alfa":0.8,"circulo":true,
                                      "camera":{"posicao":[0,2,8],"alvo":[0,1,0],"fov":38}}]},
                            {"canvas":{"cinza":0.5,"zoom":1.2},"dividida":false,"pips":[]}],
                 "quadros":[0,1]}}"#,
        )
        .unwrap();
        // sem a opcao: nada muda
        let efeitos = efeitos_sem_2d(efeitos_quadro(&cena, 0, 540, 960), false).unwrap();
        assert!(efeitos.canvas.mexe());
        // com --sem-2d: filtro CSS fora, PiP/dividida ficam (estao no canvas do JS)
        let efeitos = efeitos_sem_2d(efeitos_quadro(&cena, 0, 540, 960), true).unwrap();
        assert!(!efeitos.canvas.mexe());
        assert_eq!(efeitos.canvas.zoom, 1.0);
        assert!(efeitos.dividida);
        assert_eq!(efeitos.pips.len(), 1);
        // so filtro CSS, sem PiP/dividida: nenhum efeito sobra
        assert!(efeitos_sem_2d(efeitos_quadro(&cena, 1, 540, 960), true).is_none());
        assert!(efeitos_sem_2d(efeitos_quadro(&cena, 1, 540, 960), false).is_some());
        // pacote antigo sem efeitos: continua None dos dois jeitos
        assert!(efeitos_sem_2d(None, true).is_none());
    }

    #[test]
    fn ambiente_dinamico_por_quadro() {
        let cena = crate::json::analisar(
            r#"{"ambienteDinamico":{"quadros":[[0.32,0.88,0.1,0.2,0.3],[0.07,0.72,0,0,0],[0.07]]}}"#,
        )
        .unwrap();
        assert_eq!(ambiente_dinamico_quadro(&cena, 0), Some([0.32, 0.88, 0.1, 0.2, 0.3]));
        assert_eq!(ambiente_dinamico_quadro(&cena, 1), Some([0.07, 0.72, 0.0, 0.0, 0.0]));
        assert_eq!(ambiente_dinamico_quadro(&cena, 2), None); // incompleto
        assert_eq!(ambiente_dinamico_quadro(&cena, 3), None);
        let fixo = crate::json::analisar("{}").unwrap();
        assert_eq!(ambiente_dinamico_quadro(&fixo, 0), None);
    }

    #[test]
    fn ambiente_e_exposicao_da_cena() {
        let cena = |json: &str| crate::json::analisar(json).unwrap();
        // exportador novo: valores do player vêm no manifesto
        assert_eq!(
            ambiente_da_cena(&cena(
                r#"{"ambiente":{"horario":"noite","intensidadeAmbiente":0.07,"exposicao":0.72}}"#
            )),
            (0.07, 0.72)
        );
        assert_eq!(
            ambiente_da_cena(&cena(
                r#"{"ambiente":{"horario":"dia","intensidadeAmbiente":0.22,"exposicao":0.88}}"#
            )),
            (0.22, 0.88)
        );
        // pacote antigo sem os campos: deriva do horário, como o player
        assert_eq!(
            ambiente_da_cena(&cena(r#"{"ambiente":{"horario":"noite"}}"#)),
            (0.07, 0.72)
        );
        assert_eq!(
            ambiente_da_cena(&cena(r#"{"ambiente":{"horario":"dia"}}"#)),
            (0.32, 0.88)
        );
        assert_eq!(ambiente_da_cena(&cena(r#"{}"#)), (0.32, 0.88));
        // valor quebrado não entra: volta ao padrão do horário
        assert_eq!(
            ambiente_da_cena(&cena(
                r#"{"ambiente":{"horario":"noite","intensidadeAmbiente":-1,"exposicao":0}}"#
            )),
            (0.07, 0.72)
        );
    }

    #[test]
    fn luz_fisica_e_wgsl_valido() {
        // guarda da imagem lavada: difuso Lambert divide por pi e o
        // ambiente aproximado entra com a intensidade exportada
        assert!(SHADER.contains("irradiancia * 0.3183098861837907"));
        assert!(SHADER.contains("ambiente_aprox(n) * intensidade_ambiente"));
        // ambiente direcional E/pi da RoomEnvironment (painel +z forte,
        // lateral fraca; ver ambiente_aprox) — nao voltar p/ rampa so em y
        assert!(SHADER.contains("0.5185 * d.z"));
        assert!(SHADER.contains("- 0.1847 * (d.x * d.x - d.z * d.z)"));
        // normal inversa-transposta, side/flat do three e PCF Vogel
        assert!(SHADER.contains("fn normal_para_mundo"));
        assert!(SHADER.contains("@builtin(front_facing)"));
        // disco de Vogel (angulo aureo 2,3999632...) precomputado:
        // offsets constantes girados com um cos/sin so
        assert!(SHADER.contains("const VOGEL"));
        assert!(SHADER.contains("-0.9341812"));
        assert!(SHADER.contains("pontos_pos: array<vec4<f32>, 4>"));
        assert!(SHADER.contains("material_extra: vec4<f32>"));
        for (nome, fonte) in [
            ("principal", SHADER),
            ("fundo", SHADER_FUNDO),
            ("sombra", SHADER_SOMBRA),
            ("2d", SHADER_2D),
            ("efeitos", SHADER_EFEITOS),
        ] {
            let modulo = wgpu::naga::front::wgsl::parse_str(fonte)
                .unwrap_or_else(|e| panic!("WGSL {nome} não parseia: {e}"));
            wgpu::naga::valid::Validator::new(
                wgpu::naga::valid::ValidationFlags::all(),
                wgpu::naga::valid::Capabilities::all(),
            )
            .validate(&modulo)
            .unwrap_or_else(|e| panic!("WGSL {nome} inválido: {e}"));
        }
    }

    #[test]
    fn ceu_v5_so_liga_com_os_uniforms_novos() {
        // V1-V4 (sem meio/solDir/solCor): meio.w = 0, o shader faz o degrade antigo
        assert_eq!(uniforme_ceu_v5(&None), [0.0; 12]);
        let v5 = uniforme_ceu_v5(&Some(([0.5, 0.6, 0.7], [0.0, 0.6, 0.8], [1.0, 0.5, 0.2], 0.9)));
        assert_eq!((v5[3], v5[7], v5[8]), (1.0, 0.9, 1.0));
        assert!(SHADER_FUNDO.contains("if (f.meio.w > 0.5)"));
        assert!(SHADER_FUNDO.contains("var cor = mix(f.horizonte.rgb, f.topo.rgb, pow(h, 0.5));"));
    }

    #[test]
    fn frustum_corta_so_quem_esta_inteiro_fora() {
        // camera em (0,0,10) olhando a origem, fov 38, retrato 1080x1920
        let vp = view_proj([0.0, 0.0, 10.0, 0.0, 0.0, 0.0, 38.0], 1080.0 / 1920.0, 0.5, 900.0);
        let planos = planos_frustum(&vp);
        let esfera = |centro, raio| Esfera { centro, raio };
        assert!(!esfera_fora_frustum(&esfera([0.0, 0.0, 0.0], 1.0), &planos));
        assert!(esfera_fora_frustum(&esfera([100.0, 0.0, 0.0], 1.0), &planos));
        assert!(esfera_fora_frustum(&esfera([0.0, 100.0, 0.0], 1.0), &planos));
        assert!(esfera_fora_frustum(&esfera([0.0, 0.0, 20.0], 1.0), &planos)); // atras
        assert!(esfera_fora_frustum(&esfera([0.0, 0.0, -2000.0], 1.0), &planos)); // alem do far
        // encostando na borda: raio grande alcanca o frustum, nao corta
        assert!(!esfera_fora_frustum(&esfera([10.0, 0.0, 0.0], 20.0), &planos));
        // caixa transformada (escala 2 + translacao) e uniao
        let caixa = Caixa { min: [-1.0, -1.0, -1.0], max: [1.0, 1.0, 1.0] };
        let mut m = IDENTIDADE64;
        m[0] = 2.0;
        m[12] = 10.0;
        let movida = caixa_transformada(&caixa, &m);
        assert_eq!(movida.min, [8.0, -1.0, -1.0]);
        assert_eq!(movida.max, [12.0, 1.0, 1.0]);
        let uniao = unir_caixas(caixa, movida);
        assert_eq!(uniao.min, [-1.0, -1.0, -1.0]);
        assert_eq!(uniao.max, [12.0, 1.0, 1.0]);
        let esfera_uniao = esfera_da_caixa(&uniao).unwrap();
        assert!((esfera_uniao.centro[0] - 5.5).abs() < 1e-9);
        assert!(esfera_da_caixa(&Caixa {
            min: [f64::NAN, 0.0, 0.0],
            max: [1.0, 1.0, 1.0],
        })
        .is_none());
        // assinatura: deterministica e sensivel a cada entrada
        let a = misturar_assinatura(misturar_assinatura(0, 7), 42);
        assert_eq!(a, misturar_assinatura(misturar_assinatura(0, 7), 42));
        assert_ne!(a, misturar_assinatura(misturar_assinatura(0, 7), 43));
        assert_ne!(a, misturar_assinatura(misturar_assinatura(0, 8), 42));
        // PCF so com sol de frente (guarda estrutural do shader)
        assert!(SHADER.contains("dot_sol > 0.0"));
    }

    // V6.18: espelho em f64 de fn vento_v6 (WGSL), conferido contra ventoV6()
    // de engine/vegetacao.js (valores gerados no Node com os uniforms padrao)
    fn vento_v6_ref(u: [f64; 8], base: [f64; 3], hh: f64) -> [f64; 2] {
        let [rig, t, forca, vel, dx, dz, comp, _] = u;
        let (s, l) = (base[0] * dx + base[2] * dz, -base[0] * dz + base[2] * dx);
        let onda = 0.5 + 0.5 * (6.2831853 * (s - vel * t) / comp + 1.2 * (0.05 * l).sin()).sin();
        let fase = 0.31 * base[0] + 0.23 * base[2];
        let balanco = (1.8 * t + fase).sin() + 0.4 * (4.1 * t + 2.0 * fase).sin();
        let k = forca * rig * hh * hh;
        let (a, b) = (k * (0.3 + onda * onda + 0.4 * balanco), k * 0.3 * (1.3 * t + fase).cos());
        [dx * a - dz * b, dz * a + dx * b]
    }

    #[test]
    fn vento_v6_igual_ao_js_e_so_com_formula_v6() {
        let dir = [0.35f64.cos(), 0.35f64.sin()];
        let quadro = |t: f64| Some([t, 0.3, dir[0], dir[1], 7.0, 34.0]);
        let u = uniforme_vento(0.012, quadro(1.7)).map(|v| v as f64);
        assert_eq!((u[0] as f32, u[1] as f32, u[6]), (0.012, 1.7, 34.0));
        let d = vento_v6_ref(u, [3.0, 0.0, -5.0], 2.0);
        assert!((d[0] - 0.0070572536071636886).abs() < 1e-7 && (d[1] - 0.0007042288185913673).abs() < 1e-7, "{d:?}");
        let u2 = uniforme_vento(0.004, quadro(9.25)).map(|v| v as f64);
        let d2 = vento_v6_ref(u2, [-12.5, 0.0, 40.0], 0.8);
        assert!((d2[0] - 0.0007567991416040113).abs() < 1e-7 && (d2[1] - 0.000293711613714084).abs() < 1e-7, "{d2:?}");
        // sem rigidez ou sem quadro: parado
        assert_eq!(uniforme_vento(0.0, quadro(1.0)), [0.0; 8]);
        assert_eq!(uniforme_vento(0.012, None), [0.0; 8]);
        // manifesto: so a formula v6 liga; quadro curto = sem vento
        let cena = crate::json::analisar(r#"{"vento":{"formula":"v6","quadros":[[1,0.3,1,0,7,34],[2,0.3]]}}"#).unwrap();
        assert_eq!(vento_do_quadro(&cena, 0), Some([1.0, 0.3, 1.0, 0.0, 7.0, 34.0]));
        assert_eq!(vento_do_quadro(&cena, 1), None);
        let antigo = crate::json::analisar(r#"{"vento":{"quadros":[[1,0.3,1,0,7,34]]}}"#).unwrap();
        assert_eq!(vento_do_quadro(&antigo, 0), None);
        // a mesma formula no shader (trocar a formula = trocar os dois)
        assert!(SHADER.contains("fn vento_v6(base: vec3<f32>, hh: f32)"));
        assert!(SHADER.contains("let onda = 0.5 + 0.5 * sin(6.2831853 * (s - d.vento_a.w * t) / d.vento_b.z + 1.2 * sin(0.05 * l));"));
        assert!(SHADER.contains("transpose(mi) * vento_v6(base, max(e.pos.y, 0.0)) / dot(mi[0], mi[0])"));
        assert!(TAMANHO_UNIFORME <= ALINHAMENTO_UNIFORME);
    }

    #[test]
    fn pontos_viram_quadrados_instanciados() {
        let v = vertices_quadrado_ponto();
        assert_eq!(v.len(), 6 * 19);
        // cantos em [-0,5; 0,5], uv em [0; 1]
        for q in v.chunks(19) {
            assert!(q[0].abs() == 0.5 && q[1].abs() == 0.5 && q[2] == 0.0);
            assert_eq!((q[17], q[18]), (q[0] + 0.5, q[1] + 0.5));
        }
        // uma instancia por ponto: translacao na coluna 4 + cor (branca sem cor)
        let inst = instancias_de_pontos(&[[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]], Some(&[[0.5, 0.25, 1.0]]));
        assert_eq!(inst.len(), 2 * 19);
        assert_eq!(&inst[12..19], &[1.0, 2.0, 3.0, 1.0, 0.5, 0.25, 1.0]);
        assert_eq!(&inst[19 + 12..], &[4.0, 5.0, 6.0, 1.0, 1.0, 1.0, 1.0]);
        assert!(SHADER.contains("if (d.ponto.x > 0.5) { return vs_ponto(e); }"));
    }
}
