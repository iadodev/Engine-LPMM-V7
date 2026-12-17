// Carregador do pacote .mmcena v1 (etapa 5): le e valida, ainda sem
// desenhar. Formato em docs/FORMATO-PACOTE-V1.md. Toda entrada invalida
// vira Err com mensagem clara (sem panic): arquivo truncado, magic errado,
// versao desconhecida, sha256 divergente, secao fora do arquivo/sobreposta,
// manifesto quebrado ou offset fora da secao.
//
// O pacote guarda os bytes inteiros e os descritores tipados do manifesto;
// os dados volumosos (geometria, instancias, trilhas) ficam nos bytes e sao
// lidos por offset relativo a secao, como no formato. A etapa 6 (wgpu)
// consome daqui.

// Varios campos tipados ainda nao sao lidos (etapa 5 so carrega/valida);
// quem consome e o renderizador da etapa 6.
#![allow(dead_code)]

use crate::json::{analisar, Valor};
use crate::sha256::{hex, sha256, Sha256};

pub const TIPO_MANIFESTO: u32 = 1;
pub const TIPO_GEOMETRIA: u32 = 2;
pub const TIPO_INSTANCIAS: u32 = 3;
pub const TIPO_TRILHAS: u32 = 4;
pub const TIPO_TEXTURAS: u32 = 5; // etapa 11 (aditiva; pacote antigo nao tem)

#[derive(Debug, Clone)]
pub struct Secao {
    pub tipo: u32,
    pub offset: usize,         // no arquivo
    pub tamanho: usize,        // conteudo logico (descomprimido)
    pub tamanho_arquivo: usize, // bytes no arquivo (etapa 12: deflate cru)
    pub count: u64,
    pub dados: Vec<u8>,        // conteudo logico; o arquivo cru e descartado
}

#[derive(Debug, Clone)]
pub struct Atributo {
    pub nome: String,
    pub item_size: usize,
    pub count: usize,
    pub tipo_original: String,
    pub codificacao: String,
    pub offset: usize,
    pub tamanho: usize,
}

#[derive(Debug, Clone)]
pub struct Geometria {
    pub hash: String,
    pub tipo: String,
    pub vertices: usize,
    pub atributos: Vec<Atributo>,
    pub indice: Option<(usize, usize, usize)>, // offset, tamanho, count (u32)
}

/// Textura de canvas (etapa 11): pixels RGBA8 em deflate cru na secao
/// TEXTURAS, referenciada pelo hash dos pixels no material (pixelsHash).
#[derive(Debug, Clone)]
pub struct Textura {
    pub hash: String,
    pub largura: usize,
    pub altura: usize,
    pub offset: usize, // relativo a secao TEXTURAS
    pub tamanho: usize, // comprimido
    pub tamanho_descomprimido: usize,
}

#[derive(Debug, Clone)]
pub struct Material {
    pub hash: String,
    pub tipo: String,
    pub descricao: Valor, // descricao completa do manifesto (etapa 6 usa)
}

#[derive(Debug, Clone)]
pub struct Instancias {
    pub count: usize,
    pub matrizes_offset: usize,
    pub matrizes_tamanho: usize,
    pub cores_offset: Option<usize>,
    pub cores_tamanho: usize,
}

#[derive(Debug, Clone)]
pub struct No {
    pub pai: i64,
    pub nome: String,
    pub tipo: String,
    pub visivel: bool,
    pub geometria: Option<usize>,
    pub materiais: Option<Vec<usize>>,
    pub instancias: Option<Instancias>,
    pub camadas: u32, // mask de desenho (three Layers); 1 = camada padrao
    pub render_order: i64, // etapa 10: tampas de corte vem depois das pecas
    pub projeta_sombra: bool, // castShadow (etapa 11)
    pub recebe_sombra: bool, // receiveShadow (etapa 11)
    pub ossos: Vec<usize>, // SkinnedMesh: indices dos nos-osso (vazio = nao e)
    pub matriz_ligacao: Option<[f64; 16]>,
    pub ossos_inversas: Option<Vec<[f64; 16]>>, // None = identidade
}

#[derive(Debug, Clone)]
pub struct EventoInstancias {
    pub ordem: usize,
    pub instancias: Instancias,
}

#[derive(Debug, Clone, Default)]
pub struct TrilhaNo {
    pub no: usize,
    pub inicio_ordem: usize,
    pub matriz_local: Option<(usize, usize)>, // offset, quadros (16xf64/quadro)
    pub visibilidade: Option<(usize, usize)>, // offset, quadros (u8/quadro)
    // castShadow por quadro (u8): o por_dentro liga/desliga a sombra da
    // casca fantasma conforme a opacidade (a > 0,6); sem a trilha o
    // Rust usava o castShadow da base e a casca projetava sombra cheia
    // no chao (exemplo-v5: regiao -15 niveis, 12,8% > 8). Pacote antigo
    // sem o campo = None (vale o da base, como antes).
    pub projeta_sombra: Option<(usize, usize)>,
    pub materiais: Option<(usize, usize, usize)>, // offset contagens u16, offset indices u32, quadros
    pub geometrias: Option<(usize, usize)>,  // offset, quadros (i32/quadro)
    pub instancias_eventos: Vec<EventoInstancias>,
}

#[derive(Debug, Clone)]
pub struct Cena {
    pub indice: i64,
    pub fps: f64,
    pub quadros: usize,
    pub nos: Vec<No>,
    pub trilhas: Vec<TrilhaNo>,
    pub trilha_por_no: Vec<Option<usize>>, // etapa 12: indice em trilhas por no
    pub matrizes_locais_base_offset: usize,
    pub camera: (usize, usize),     // offset, quadros (7xf64)
    pub luzes: (usize, usize, usize), // offset, quadros, por quadro (16xf64 cada)
    pub luzes_tipos: Vec<String>,
    pub fundo_nevoa: (usize, usize), // offset, quadros (8xf64)
}

#[derive(Debug)]
pub struct Pacote {
    pub secoes: Vec<Secao>,
    pub manifesto: Valor,
    pub projeto: String,
    pub geometrias: Vec<Geometria>,
    pub materiais: Vec<Material>,
    pub texturas: Vec<Textura>,
    pub cenas: Vec<Cena>,
    pub nao_exportado: usize,
}

type Resultado<T> = Result<T, String>;

fn u32le(b: &[u8], pos: usize) -> Resultado<u32> {
    b.get(pos..pos + 4)
        .map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
        .ok_or_else(|| format!("leitura u32 fora do arquivo na posicao {pos}"))
}
fn u64le(b: &[u8], pos: usize) -> Resultado<u64> {
    b.get(pos..pos + 8)
        .map(|s| u64::from_le_bytes([s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]]))
        .ok_or_else(|| format!("leitura u64 fora do arquivo na posicao {pos}"))
}
fn usize_de(v: u64, rotulo: &str) -> Resultado<usize> {
    usize::try_from(v).map_err(|_| format!("{rotulo}: valor {v} nao cabe em usize"))
}

/// offset+tamanho dentro de um limite, com aritmetica conferida.
fn dentro(offset: usize, tamanho: usize, limite: usize, rotulo: &str) -> Resultado<()> {
    match offset.checked_add(tamanho) {
        Some(fim) if fim <= limite => Ok(()),
        _ => Err(format!(
            "{rotulo}: offset {offset} + tamanho {tamanho} fora do limite {limite}"
        )),
    }
}

fn campo<'a>(v: &'a Valor, chave: &str, rotulo: &str) -> Resultado<&'a Valor> {
    v.get(chave)
        .ok_or_else(|| format!("manifesto: {rotulo} sem campo '{chave}'"))
}
fn campo_usize(v: &Valor, chave: &str, rotulo: &str) -> Resultado<usize> {
    campo(v, chave, rotulo)?
        .as_usize()
        .ok_or_else(|| format!("manifesto: {rotulo}.{chave} nao e inteiro >= 0"))
}
fn campo_texto(v: &Valor, chave: &str, rotulo: &str) -> Resultado<String> {
    Ok(campo(v, chave, rotulo)?
        .as_texto()
        .ok_or_else(|| format!("manifesto: {rotulo}.{chave} nao e texto"))?
        .to_string())
}
fn campo_lista<'a>(v: &'a Valor, chave: &str, rotulo: &str) -> Resultado<&'a [Valor]> {
    campo(v, chave, rotulo)?
        .as_lista()
        .ok_or_else(|| format!("manifesto: {rotulo}.{chave} nao e lista"))
}

impl Pacote {
    pub fn secao(&self, tipo: u32) -> &Secao {
        // presenca validada na carga
        self.secoes.iter().find(|s| s.tipo == tipo).expect("secao validada")
    }
    pub fn dados_secao(&self, tipo: u32) -> &[u8] {
        &self.secao(tipo).dados
    }
    pub fn quadros_total(&self) -> usize {
        self.cenas.iter().map(|c| c.quadros).sum()
    }

    fn f64_trilhas(&self, offset: usize) -> f64 {
        let dados = self.dados_secao(TIPO_TRILHAS);
        f64::from_le_bytes([
            dados[offset], dados[offset + 1], dados[offset + 2], dados[offset + 3],
            dados[offset + 4], dados[offset + 5], dados[offset + 6], dados[offset + 7],
        ])
    }
    fn matriz_trilhas(&self, offset: usize) -> [f64; 16] {
        let mut m = [0f64; 16];
        for (i, v) in m.iter_mut().enumerate() {
            *v = self.f64_trilhas(offset + i * 8);
        }
        m
    }

    /// Matrizes mundo de todos os nos de uma cena num quadro (ordem da cena),
    /// compostas das locais + hierarquia, coluna-maior como o three.
    pub fn matrizes_mundo(&self, cena: &Cena, ordem: usize) -> Vec<[f64; 16]> {
        // etapa 12: sem HashMap nem Vec da base por quadro (era alocacao
        // obvia por quadro); mesma conta, soma identica
        let mut mundo: Vec<[f64; 16]> = Vec::with_capacity(cena.nos.len());
        for (i, no) in cena.nos.iter().enumerate() {
            let mut local = self.matriz_trilhas(cena.matrizes_locais_base_offset + i * 128);
            if let Some(t) = cena.trilha_por_no.get(i).copied().flatten().map(|ti| &cena.trilhas[ti]) {
                if let Some((offset, _quadros)) = t.matriz_local {
                    if ordem >= t.inicio_ordem {
                        local = self.matriz_trilhas(offset + (ordem - t.inicio_ordem) * 128);
                    }
                }
            }
            let m = if no.pai < 0 {
                local
            } else {
                multiplicar(&mundo[no.pai as usize], &local)
            };
            mundo.push(m);
        }
        mundo
    }

    /// Soma de conferencia deterministica: sha256 dos bits f64 (LE) de todas
    /// as matrizes mundo, na ordem cena -> quadro -> no -> componente.
    /// O conferidor JS (tools/conferir-pacote.mjs) imprime a mesma soma.
    pub fn soma_matrizes_mundo(&self) -> (usize, String) {
        let mut h = Sha256::new();
        let mut total = 0usize;
        for cena in &self.cenas {
            for ordem in 0..cena.quadros {
                for m in self.matrizes_mundo(cena, ordem) {
                    for v in m {
                        h.update(&v.to_le_bytes());
                    }
                    total += 1;
                }
            }
        }
        (total, hex(&h.finalize()))
    }

    pub fn camera_quadro(&self, cena: &Cena, ordem: usize) -> [f64; 7] {
        let mut out = [0f64; 7];
        for (i, v) in out.iter_mut().enumerate() {
            *v = self.f64_trilhas(cena.camera.0 + ordem * 56 + i * 8);
        }
        out
    }
}

pub fn multiplicar(a: &[f64; 16], b: &[f64; 16]) -> [f64; 16] {
    // coluna-maior, mesma ordem de operacoes do conferidor JS
    let mut c = [0f64; 16];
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

/// Tabela de secoes: valida cada entrada (mesmas regras e mensagens de
/// antes) e depois infla as secoes comprimidas em paralelo.
fn ler_secoes(bytes: &[u8], tam_cabecalho: usize, n_secoes: usize, flags: u32) -> Resultado<Vec<Secao>> {
    let tabela_tamanho = n_secoes
        .checked_mul(32)
        .ok_or("numero de secoes absurdo")?;
    dentro(tam_cabecalho, tabela_tamanho, bytes.len(), "tabela de secoes")?;
    // (tipo, offset, tamanho_arquivo, count, tamanho_descomprimido)
    let mut entradas: Vec<(u32, usize, usize, u64, usize)> = Vec::new();
    for i in 0..n_secoes {
        let p = tam_cabecalho + i * 32;
        let tipo = u32le(bytes, p)?;
        // etapa 12: reservado = tamanho descomprimido (0 = secao crua, como
        // no pacote antigo); flags bit0 liga a compressao por secao
        let tamanho_descomprimido = u32le(bytes, p + 4)? as usize;
        let offset = usize_de(u64le(bytes, p + 8)?, "offset de secao")?;
        let tamanho_arquivo = usize_de(u64le(bytes, p + 16)?, "tamanho de secao")?;
        let count = u64le(bytes, p + 24)?;
        if offset % 8 != 0 {
            return Err(format!("secao tipo {tipo} desalinhada (offset {offset})"));
        }
        dentro(offset, tamanho_arquivo, bytes.len(), &format!("secao tipo {tipo}"))?;
        if entradas.iter().any(|e| e.0 == tipo) {
            return Err(format!("secao tipo {tipo} duplicada"));
        }
        if tamanho_descomprimido != 0 && flags & 1 == 0 {
            return Err(format!("secao tipo {tipo} comprimida sem flags bit0"));
        }
        // guarda contra tamanho absurdo antes de alocar (pacote legitimo:
        // cidade geometria 7,4 MB de 0,71 MB, razao ~10x)
        if tamanho_descomprimido > 256 * 1024 * 1024
            || tamanho_descomprimido > tamanho_arquivo.saturating_mul(100).max(1024 * 1024)
        {
            return Err(format!(
                "secao tipo {tipo}: tamanho descomprimido {tamanho_descomprimido} absurdo p/ {tamanho_arquivo} B no arquivo"
            ));
        }
        entradas.push((tipo, offset, tamanho_arquivo, count, tamanho_descomprimido));
    }
    let dados: Vec<Resultado<Vec<u8>>> = std::thread::scope(|escopo| {
        let tarefas: Vec<_> = entradas
            .iter()
            .map(|&(tipo, offset, tamanho_arquivo, _, tamanho_descomprimido)| {
                let bruto = &bytes[offset..offset + tamanho_arquivo];
                escopo.spawn(move || {
                    if tamanho_descomprimido != 0 {
                        crate::inflate::descomprimir(bruto, tamanho_descomprimido)
                            .map_err(|e| format!("secao tipo {tipo}: {e}"))
                    } else {
                        Ok(bruto.to_vec())
                    }
                })
            })
            .collect();
        tarefas
            .into_iter()
            .map(|t| t.join().unwrap_or_else(|_| Err("inflate: thread falhou".to_string())))
            .collect()
    });
    let mut secoes: Vec<Secao> = Vec::with_capacity(entradas.len());
    for ((tipo, offset, tamanho_arquivo, count, _), dados) in entradas.into_iter().zip(dados) {
        let dados = dados?;
        let tamanho = dados.len();
        secoes.push(Secao { tipo, offset, tamanho, tamanho_arquivo, count, dados });
    }
    Ok(secoes)
}

pub fn carregar(bytes: Vec<u8>) -> Resultado<Pacote> {
    // ---------- cabecalho ----------
    if bytes.len() < 96 {
        return Err(format!(
            "arquivo truncado: {} B, menor que o cabecalho de 96 B",
            bytes.len()
        ));
    }
    if &bytes[0..8] != b"MMCENA\0\0" {
        return Err("magic nao e MMCENA: nao e um pacote .mmcena".to_string());
    }
    let versao = u32le(&bytes, 8)?;
    if versao != 1 {
        return Err(format!("versao do formato {versao} desconhecida (esperado 1)"));
    }
    let tam_cabecalho = usize_de(u32le(&bytes, 12)? as u64, "tamanho do cabecalho")?;
    if tam_cabecalho != 96 {
        return Err(format!("tamanho do cabecalho {tam_cabecalho} != 96"));
    }
    let flags = u32le(&bytes, 16)?;
    if flags & !1 != 0 {
        return Err(format!("flags do cabecalho desconhecidas: {flags}"));
    }
    let n_secoes = usize_de(u32le(&bytes, 20)? as u64, "numero de secoes")?;
    let manifesto_offset = usize_de(u64le(&bytes, 24)?, "offset do manifesto")?;
    let manifesto_tamanho = usize_de(u64le(&bytes, 32)?, "tamanho do manifesto")?;
    let sha_cabecalho = &bytes[48..80];
    // V7.1 (rust71): o sha256 do conteudo roda numa thread enquanto a
    // tabela e lida e as secoes sao infladas (cada secao comprimida na sua
    // thread). Resultado e erros iguais aos de antes: sha divergente ganha
    // de qualquer outro erro da tabela/secoes, como quando era conferido
    // primeiro; entre as secoes vale o primeiro erro na ordem da tabela.
    let (sha_bate, secoes) = std::thread::scope(|escopo| {
        let conferencia = escopo.spawn(|| sha256(&bytes[tam_cabecalho..]));
        let secoes = ler_secoes(&bytes, tam_cabecalho, n_secoes, flags);
        let sha_bate = conferencia.join().map(|sha| sha.as_slice() == sha_cabecalho).unwrap_or(false);
        (sha_bate, secoes)
    });
    if !sha_bate {
        return Err("sha256 do cabecalho nao bate com o conteudo (arquivo corrompido ou truncado)".to_string());
    }
    let secoes = secoes?;
    for tipo in [TIPO_MANIFESTO, TIPO_GEOMETRIA, TIPO_INSTANCIAS, TIPO_TRILHAS] {
        if !secoes.iter().any(|s| s.tipo == tipo) {
            return Err(format!("secao tipo {tipo} ausente"));
        }
    }
    let mut ordenadas: Vec<&Secao> = secoes.iter().collect();
    ordenadas.sort_by_key(|s| s.offset);
    for par in ordenadas.windows(2) {
        if par[1].offset < par[0].offset + par[0].tamanho_arquivo {
            return Err(format!(
                "secoes {} e {} se sobrepoem",
                par[0].tipo, par[1].tipo
            ));
        }
    }
    let sec = |tipo: u32| secoes.iter().find(|s| s.tipo == tipo).expect("validado");
    if sec(TIPO_MANIFESTO).offset != manifesto_offset
        || sec(TIPO_MANIFESTO).tamanho_arquivo != manifesto_tamanho
    {
        return Err("offset/tamanho do manifesto no cabecalho != tabela de secoes".to_string());
    }

    // ---------- manifesto ----------
    let manifesto_bytes = &sec(TIPO_MANIFESTO).dados;
    let manifesto_texto = std::str::from_utf8(manifesto_bytes)
        .map_err(|_| "manifesto nao e UTF-8 valido".to_string())?;
    let manifesto = analisar(manifesto_texto).map_err(|e| format!("manifesto: {e}"))?;
    if campo_texto(&manifesto, "formato", "raiz")? != "mundomodelado-pacote-cena-binario" {
        return Err("formato do manifesto inesperado".to_string());
    }
    if campo_usize(&manifesto, "versaoFormato", "raiz")? != 1 {
        return Err("versaoFormato do manifesto != 1".to_string());
    }
    if campo_texto(&manifesto, "endianness", "raiz")? != "little" {
        return Err("endianness do manifesto != little".to_string());
    }
    let projeto = campo_texto(&manifesto, "projeto", "raiz")?;
    for s in campo_lista(&manifesto, "secoes", "raiz")? {
        if let Some(tamanho) = s.get("tamanho") {
            let tipo = campo_usize(s, "tipo", "secoes")? as u32;
            let tamanho = tamanho.as_usize().ok_or("manifesto: secoes.tamanho invalido")?;
            let Some(secao) = secoes.iter().find(|x| x.tipo == tipo) else {
                return Err(format!("secao tipo {tipo} no manifesto sem entrada na tabela"));
            };
            if secao.tamanho != tamanho {
                return Err(format!(
                    "tamanho da secao tipo {tipo} no manifesto ({tamanho}) != conteudo ({})",
                    secao.tamanho
                ));
            }
            if let Some(tamanho_arquivo) = s.get("tamanhoArquivo") {
                let tamanho_arquivo = tamanho_arquivo
                    .as_usize()
                    .ok_or("manifesto: secoes.tamanhoArquivo invalido")?;
                if secao.tamanho_arquivo != tamanho_arquivo
                    || s.get("codificacao").and_then(|v| v.as_texto()) != Some("deflate-cru")
                {
                    return Err(format!(
                        "secao tipo {tipo}: tamanhoArquivo/codificacao do manifesto nao batem com a tabela"
                    ));
                }
            }
        }
    }
    let tam_geo = sec(TIPO_GEOMETRIA).tamanho;
    let tam_inst = sec(TIPO_INSTANCIAS).tamanho;
    let tam_trilhas = sec(TIPO_TRILHAS).tamanho;

    // ---------- registry de geometrias ----------
    let mut geometrias = Vec::new();
    for (gi, g) in campo_lista(&manifesto, "geometrias", "raiz")?.iter().enumerate() {
        let rotulo = format!("geometrias[{gi}]");
        let mut atributos = Vec::new();
        let attrs = campo(g, "atributos", &rotulo)?;
        let pares = match attrs {
            Valor::Objeto(pares) => pares,
            _ => return Err(format!("manifesto: {rotulo}.atributos nao e objeto")),
        };
        for (nome, a) in pares {
            let r = format!("{rotulo}.atributos.{nome}");
            let codificacao = campo_texto(a, "codificacao", &r)?;
            if !matches!(codificacao.as_str(), "cru" | "normal-i8" | "cor-u8") {
                return Err(format!("manifesto: {r} codificacao desconhecida '{codificacao}'"));
            }
            let offset = campo_usize(a, "offset", &r)?;
            let tamanho = campo_usize(a, "tamanho", &r)?;
            dentro(offset, tamanho, tam_geo, &r)?;
            let item_size = campo_usize(a, "itemSize", &r)?;
            let count = campo_usize(a, "count", &r)?;
            if codificacao != "cru" && tamanho != count * item_size {
                return Err(format!("manifesto: {r} tamanho quantizado errado"));
            }
            atributos.push(Atributo {
                nome: nome.clone(),
                item_size,
                count,
                tipo_original: campo_texto(a, "tipoOriginal", &r)?,
                codificacao,
                offset,
                tamanho,
            });
        }
        let indice = match campo(g, "indice", &rotulo)? {
            Valor::Nulo => None,
            ind => {
                let offset = campo_usize(ind, "offset", &rotulo)?;
                let tamanho = campo_usize(ind, "tamanho", &rotulo)?;
                let count = campo_usize(ind, "count", &rotulo)?;
                dentro(offset, tamanho, tam_geo, &format!("{rotulo}.indice"))?;
                if tamanho != count * 4 {
                    return Err(format!("manifesto: {rotulo}.indice u32 com tamanho errado"));
                }
                Some((offset, tamanho, count))
            }
        };
        geometrias.push(Geometria {
            hash: campo_texto(g, "hash", &rotulo)?,
            tipo: campo_texto(g, "tipo", &rotulo)?,
            vertices: campo_usize(g, "vertices", &rotulo)?,
            atributos,
            indice,
        });
    }
    if sec(TIPO_GEOMETRIA).count != geometrias.len() as u64 {
        return Err("count da secao GEOMETRIA != registry do manifesto".to_string());
    }

    // ---------- registry de materiais ----------
    let mut materiais = Vec::new();
    for (mi, m) in campo_lista(&manifesto, "materiais", "raiz")?.iter().enumerate() {
        let rotulo = format!("materiais[{mi}]");
        materiais.push(Material {
            hash: campo_texto(m, "hash", &rotulo)?,
            tipo: campo_texto(m, "tipo", &rotulo)?,
            descricao: m.clone(),
        });
    }

    // ---------- registry de texturas (etapa 11, aditivo) ----------
    let mut texturas = Vec::new();
    if let Some(lista) = manifesto.get("texturas") {
        let lista = lista
            .as_lista()
            .ok_or("manifesto: texturas nao e lista")?;
        let secao_texturas = secoes.iter().find(|x| x.tipo == TIPO_TEXTURAS);
        if !lista.is_empty() && secao_texturas.is_none() {
            return Err("manifesto: texturas sem secao TEXTURAS".to_string());
        }
        let tam_texturas = secao_texturas.map(|x| x.tamanho).unwrap_or(0);
        for (ti, t) in lista.iter().enumerate() {
            let rotulo = format!("texturas[{ti}]");
            let largura = campo_usize(t, "largura", &rotulo)?;
            let altura = campo_usize(t, "altura", &rotulo)?;
            let offset = campo_usize(t, "offset", &rotulo)?;
            let tamanho = campo_usize(t, "tamanho", &rotulo)?;
            let tamanho_descomprimido = campo_usize(t, "tamanhoDescomprimido", &rotulo)?;
            if campo_texto(t, "formato", &rotulo)? != "RGBA8"
                || campo_texto(t, "codificacao", &rotulo)? != "deflate-cru"
            {
                return Err(format!("manifesto: {rotulo} formato/codificacao nao suportados"));
            }
            if largura == 0 || altura == 0 || largura > 8192 || altura > 8192 {
                return Err(format!("manifesto: {rotulo} tamanho {largura}x{altura} absurdo"));
            }
            if tamanho_descomprimido != largura * altura * 4 {
                return Err(format!("manifesto: {rotulo} tamanhoDescomprimido != largura*altura*4"));
            }
            dentro(offset, tamanho, tam_texturas, &rotulo)?;
            texturas.push(Textura {
                hash: campo_texto(t, "hash", &rotulo)?,
                largura,
                altura,
                offset,
                tamanho,
                tamanho_descomprimido,
            });
        }
        if let Some(secao) = secao_texturas {
            if secao.count != texturas.len() as u64 {
                return Err("count da secao TEXTURAS != registry do manifesto".to_string());
            }
        }
    }

    // ---------- cenas ----------
    let ler_instancias = |v: &Valor, rotulo: &str| -> Resultado<Instancias> {
        let matrizes_offset = campo_usize(v, "matrizesOffset", rotulo)?;
        let matrizes_tamanho = campo_usize(v, "matrizesTamanho", rotulo)?;
        dentro(matrizes_offset, matrizes_tamanho, tam_inst, rotulo)?;
        let (cores_offset, cores_tamanho) = match campo(v, "coresOffset", rotulo)? {
            Valor::Nulo => (None, 0),
            c => {
                let offset = c
                    .as_usize()
                    .ok_or_else(|| format!("manifesto: {rotulo}.coresOffset invalido"))?;
                let tamanho = campo_usize(v, "coresTamanho", rotulo)?;
                dentro(offset, tamanho, tam_inst, rotulo)?;
                (Some(offset), tamanho)
            }
        };
        Ok(Instancias {
            count: campo_usize(v, "count", rotulo)?,
            matrizes_offset,
            matrizes_tamanho,
            cores_offset,
            cores_tamanho,
        })
    };

    let dados_trilhas = &sec(TIPO_TRILHAS).dados;
    let mut cenas = Vec::new();
    for (ci, c) in campo_lista(&manifesto, "cenas", "raiz")?.iter().enumerate() {
        let rotulo = format!("cenas[{ci}]");
        let quadros = campo_lista(c, "tempos", &rotulo)?.len();
        let cena_info = campo(c, "cena", &rotulo)?;
        let indice = campo(cena_info, "indice", &rotulo)?
            .as_i64()
            .ok_or_else(|| format!("manifesto: {rotulo}.cena.indice invalido"))?;
        let fps = campo(c, "fps", &rotulo)?
            .as_numero()
            .ok_or_else(|| format!("manifesto: {rotulo}.fps invalido"))?;

        let mut nos = Vec::new();
        for (ni, n) in campo_lista(c, "nos", &rotulo)?.iter().enumerate() {
            let r = format!("{rotulo}.nos[{ni}]");
            let pai = campo(n, "pai", &r)?
                .as_i64()
                .ok_or_else(|| format!("manifesto: {r}.pai invalido"))?;
            if pai >= ni as i64 {
                return Err(format!("manifesto: {r}.pai {pai} nao vem antes na hierarquia"));
            }
            let geometria = match campo(n, "geometriaIndice", &r)? {
                Valor::Nulo => None,
                v => {
                    let idx = v
                        .as_usize()
                        .ok_or_else(|| format!("manifesto: {r}.geometriaIndice invalido"))?;
                    if idx >= geometrias.len() {
                        return Err(format!("manifesto: {r}.geometriaIndice {idx} fora do registry"));
                    }
                    Some(idx)
                }
            };
            let materiais_no = match campo(n, "materiaisIndices", &r)? {
                Valor::Nulo => None,
                v => {
                    let lista = v
                        .as_lista()
                        .ok_or_else(|| format!("manifesto: {r}.materiaisIndices nao e lista"))?;
                    let mut indices = Vec::new();
                    for item in lista {
                        let idx = item
                            .as_usize()
                            .ok_or_else(|| format!("manifesto: {r}.materiaisIndices invalido"))?;
                        if idx >= materiais.len() {
                            return Err(format!("manifesto: {r} material {idx} fora do registry"));
                        }
                        indices.push(idx);
                    }
                    Some(indices)
                }
            };
            let instancias = match campo(n, "instancias", &r)? {
                Valor::Nulo => None,
                v => Some(ler_instancias(v, &r)?),
            };
            // campos aditivos da etapa 8 (pacote antigo nao tem: padrao vale)
            let camadas = match n.get("camadas") {
                None => 1u32,
                Some(v) => v
                    .as_usize()
                    .and_then(|x| u32::try_from(x).ok())
                    .ok_or_else(|| format!("manifesto: {r}.camadas invalido"))?,
            };
            let ossos = match n.get("ossos") {
                None => Vec::new(),
                Some(v) => {
                    let lista = v
                        .as_lista()
                        .ok_or_else(|| format!("manifesto: {r}.ossos nao e lista"))?;
                    let mut out = Vec::with_capacity(lista.len());
                    for item in lista {
                        out.push(
                            item.as_usize()
                                .ok_or_else(|| format!("manifesto: {r}.ossos invalido"))?,
                        );
                    }
                    out
                }
            };
            let matriz_de = |v: &Valor, rotulo: &str| -> Resultado<[f64; 16]> {
                let lista = v
                    .as_lista()
                    .filter(|l| l.len() == 16)
                    .ok_or_else(|| format!("manifesto: {rotulo} nao e matriz 4x4"))?;
                let mut m = [0f64; 16];
                for (i, item) in lista.iter().enumerate() {
                    m[i] = item
                        .as_numero()
                        .ok_or_else(|| format!("manifesto: {rotulo} com nao-numero"))?;
                }
                Ok(m)
            };
            let matriz_ligacao = match n.get("matrizLigacao") {
                None | Some(Valor::Nulo) => None,
                Some(v) => Some(matriz_de(v, &format!("{r}.matrizLigacao"))?),
            };
            let ossos_inversas = match n.get("ossosInversas") {
                None | Some(Valor::Nulo) => None,
                Some(v) => {
                    let lista = v
                        .as_lista()
                        .filter(|l| l.len() == ossos.len() * 16)
                        .ok_or_else(|| {
                            format!("manifesto: {r}.ossosInversas nao casa com ossos")
                        })?;
                    let mut out = Vec::with_capacity(ossos.len());
                    for parte in lista.chunks(16) {
                        let mut m = [0f64; 16];
                        for (i, item) in parte.iter().enumerate() {
                            m[i] = item.as_numero().ok_or_else(|| {
                                format!("manifesto: {r}.ossosInversas com nao-numero")
                            })?;
                        }
                        out.push(m);
                    }
                    Some(out)
                }
            };
            // etapa 10: renderOrder (ausente = 0, como no three)
            let render_order = match n.get("renderOrder") {
                None => 0i64,
                Some(v) => v
                    .as_i64()
                    .ok_or_else(|| format!("manifesto: {r}.renderOrder invalido"))?,
            };
            let projeta_sombra = n
                .get("castShadow")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let recebe_sombra = n
                .get("receiveShadow")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            nos.push(No {
                pai,
                nome: campo_texto(n, "nome", &r)?,
                tipo: campo_texto(n, "tipo", &r)?,
                visivel: campo(n, "visivel", &r)?
                    .as_bool()
                    .ok_or_else(|| format!("manifesto: {r}.visivel nao e bool"))?,
                geometria,
                materiais: materiais_no,
                instancias,
                camadas,
                render_order,
                projeta_sombra,
                recebe_sombra,
                ossos,
                matriz_ligacao,
                ossos_inversas,
            });
        }

        for (i, no) in nos.iter().enumerate() {
            for osso in &no.ossos {
                if *osso >= nos.len() {
                    return Err(format!(
                        "manifesto: {rotulo}.nos[{i}].ossos {osso} fora dos nos da cena"
                    ));
                }
            }
        }
        let base = campo(c, "matrizesLocaisBase", &rotulo)?;
        let base_offset = campo_usize(base, "offset", &rotulo)?;
        let base_qtd = campo_usize(base, "quantidade", &rotulo)?;
        if base_qtd != nos.len() {
            return Err(format!("manifesto: {rotulo}.matrizesLocaisBase.quantidade != nos"));
        }
        dentro(base_offset, nos.len() * 128, tam_trilhas, &format!("{rotulo}.matrizesLocaisBase"))?;

        let mut trilhas = Vec::new();
        for (ti, t) in campo_lista(c, "trilhasNos", &rotulo)?.iter().enumerate() {
            let r = format!("{rotulo}.trilhasNos[{ti}]");
            let no = campo_usize(t, "no", &r)?;
            if no >= nos.len() {
                return Err(format!("manifesto: {r}.no {no} fora dos nos da cena"));
            }
            let inicio_ordem = campo_usize(t, "inicioOrdem", &r)?;
            let descritor = |chave: &str, bytes_por_quadro: usize| -> Resultado<Option<(usize, usize)>> {
                match campo(t, chave, &r)? {
                    Valor::Nulo => Ok(None),
                    v => {
                        let offset = campo_usize(v, "offset", &r)?;
                        let q = campo_usize(v, "quadros", &r)?;
                        dentro(offset, q * bytes_por_quadro, tam_trilhas, &format!("{r}.{chave}"))?;
                        Ok(Some((offset, q)))
                    }
                }
            };
            let matriz_local = descritor("matrizLocal", 128)?;
            let visibilidade = descritor("visibilidade", 1)?;
            // campo novo: pacote antigo nao tem a chave (nao e erro)
            let projeta_sombra = match t.get("projetaSombra") {
                None | Some(Valor::Nulo) => None,
                Some(v) => {
                    let offset = campo_usize(v, "offset", &r)?;
                    let q = campo_usize(v, "quadros", &r)?;
                    dentro(offset, q, tam_trilhas, &format!("{r}.projetaSombra"))?;
                    Some((offset, q))
                }
            };
            let geometrias_trilha = descritor("geometrias", 4)?;
            if let Some((offset, q)) = geometrias_trilha {
                for i in 0..q {
                    let p = offset + i * 4;
                    let idx = i32::from_le_bytes([
                        dados_trilhas[p], dados_trilhas[p + 1], dados_trilhas[p + 2], dados_trilhas[p + 3],
                    ]);
                    if idx >= geometrias.len() as i32 {
                        return Err(format!("manifesto: {r}.geometrias indice {idx} fora do registry"));
                    }
                }
            }
            let materiais_trilha = match campo(t, "materiais", &r)? {
                Valor::Nulo => None,
                v => {
                    let offset_contagens = campo_usize(v, "offsetContagens", &r)?;
                    let offset_indices = campo_usize(v, "offsetIndices", &r)?;
                    let q = campo_usize(v, "quadros", &r)?;
                    dentro(offset_contagens, q * 2, tam_trilhas, &format!("{r}.materiais.contagens"))?;
                    let mut total_indices = 0usize;
                    for i in 0..q {
                        let p = offset_contagens + i * 2;
                        let contagem = u16::from_le_bytes([dados_trilhas[p], dados_trilhas[p + 1]]);
                        if contagem != 65535 {
                            total_indices += contagem as usize;
                        }
                    }
                    dentro(offset_indices, total_indices * 4, tam_trilhas, &format!("{r}.materiais.indices"))?;
                    for i in 0..total_indices {
                        let idx = u32le(dados_trilhas, offset_indices + i * 4)? as usize;
                        if idx >= materiais.len() {
                            return Err(format!("manifesto: {r}.materiais indice {idx} fora do registry"));
                        }
                    }
                    Some((offset_contagens, offset_indices, q))
                }
            };
            let mut instancias_eventos = Vec::new();
            for ev in campo_lista(t, "instanciasEventos", &r)? {
                instancias_eventos.push(EventoInstancias {
                    ordem: campo_usize(ev, "ordem", &r)?,
                    instancias: ler_instancias(ev, &r)?,
                });
            }
            trilhas.push(TrilhaNo {
                no,
                inicio_ordem,
                matriz_local,
                visibilidade,
                projeta_sombra,
                materiais: materiais_trilha,
                geometrias: geometrias_trilha,
                instancias_eventos,
            });
        }

        let camera_v = campo(c, "camera", &rotulo)?;
        let camera = (
            campo_usize(camera_v, "offset", &rotulo)?,
            campo_usize(camera_v, "quadros", &rotulo)?,
        );
        dentro(camera.0, camera.1 * 56, tam_trilhas, &format!("{rotulo}.camera"))?;
        if camera.1 != quadros {
            return Err(format!("manifesto: {rotulo}.camera.quadros != quadros da cena"));
        }
        let luzes_v = campo(c, "luzes", &rotulo)?;
        let luzes = (
            campo_usize(luzes_v, "offset", &rotulo)?,
            campo_usize(luzes_v, "quadros", &rotulo)?,
            campo_usize(luzes_v, "porQuadro", &rotulo)?,
        );
        dentro(luzes.0, luzes.1 * luzes.2 * 128, tam_trilhas, &format!("{rotulo}.luzes"))?;
        if luzes.1 != quadros {
            return Err(format!("manifesto: {rotulo}.luzes.quadros != quadros da cena"));
        }
        let luzes_tipos = campo_lista(luzes_v, "tipos", &rotulo)?
            .iter()
            .map(|t| t.as_texto().unwrap_or("").to_string())
            .collect();
        let fundo_v = campo(c, "fundoNevoa", &rotulo)?;
        let fundo_nevoa = (
            campo_usize(fundo_v, "offset", &rotulo)?,
            campo_usize(fundo_v, "quadros", &rotulo)?,
        );
        dentro(fundo_nevoa.0, fundo_nevoa.1 * 64, tam_trilhas, &format!("{rotulo}.fundoNevoa"))?;
        if fundo_nevoa.1 != quadros {
            return Err(format!("manifesto: {rotulo}.fundoNevoa.quadros != quadros da cena"));
        }

        let mut trilha_por_no = vec![None; nos.len()];
        for (ti, t) in trilhas.iter().enumerate() {
            trilha_por_no[t.no] = Some(ti);
        }
        cenas.push(Cena {
            indice,
            fps,
            quadros,
            nos,
            trilhas,
            trilha_por_no,
            matrizes_locais_base_offset: base_offset,
            camera,
            luzes,
            luzes_tipos,
            fundo_nevoa,
        });
    }

    let nao_exportado = campo_lista(&manifesto, "naoExportado", "raiz")?.len();

    Ok(Pacote {
        secoes,
        manifesto,
        projeto,
        geometrias,
        materiais,
        texturas,
        cenas,
        nao_exportado,
    })
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn invalidos_sem_panic() {
        // truncado
        assert!(carregar(vec![]).unwrap_err().contains("truncado"));
        assert!(carregar(vec![0u8; 50]).unwrap_err().contains("truncado"));
        // magic errado (tamanho ok)
        let mut b = vec![0u8; 200];
        b[0..8].copy_from_slice(b"XXXXXX\0\0");
        assert!(carregar(b).unwrap_err().contains("magic"));
        // magic certo, resto zero: versao 0 desconhecida
        let mut b = vec![0u8; 200];
        b[0..8].copy_from_slice(b"MMCENA\0\0");
        assert!(carregar(b).unwrap_err().contains("versao"));
    }


    #[test]
    fn pacote_cru_e_comprimido_carregam() {
        // etapa 12: mesmo conteudo logico, cru (flags 0, pacote antigo) e
        // em deflate cru (flags bit0 + tamanho descomprimido no reservado;
        // aqui bloco guardado do deflate, o inflate de verdade e testado
        // em inflate.rs com vetores do zlib)
        let manifesto = br#"{"formato":"mundomodelado-pacote-cena-binario","versaoFormato":1,"endianness":"little","projeto":"teste","secoes":[],"geometrias":[],"materiais":[],"cenas":[],"naoExportado":[]}"#;
        let montar = |comprimir: bool| -> Vec<u8> {
            let secoes: [(u32, &[u8]); 4] = [
                (TIPO_MANIFESTO, manifesto),
                (TIPO_GEOMETRIA, b""),
                (TIPO_INSTANCIAS, b""),
                (TIPO_TRILHAS, b""),
            ];
            let guardado = |dados: &[u8]| -> Vec<u8> {
                let mut out = vec![1u8];
                out.extend_from_slice(&(dados.len() as u16).to_le_bytes());
                out.extend_from_slice(&(!(dados.len() as u16)).to_le_bytes());
                out.extend_from_slice(dados);
                out
            };
            let mut buf = vec![0u8; 96 + secoes.len() * 32];
            buf[0..8].copy_from_slice(b"MMCENA\0\0");
            buf[8..12].copy_from_slice(&1u32.to_le_bytes());
            buf[12..16].copy_from_slice(&96u32.to_le_bytes());
            buf[16..20].copy_from_slice(&(if comprimir { 1u32 } else { 0 }).to_le_bytes());
            buf[20..24].copy_from_slice(&(secoes.len() as u32).to_le_bytes());
            for (i, (tipo, dados)) in secoes.iter().enumerate() {
                while buf.len() % 8 != 0 { buf.push(0); }
                let offset = buf.len();
                let arquivo = if comprimir && !dados.is_empty() { guardado(dados) } else { dados.to_vec() };
                let reservado = if comprimir && !dados.is_empty() { dados.len() as u32 } else { 0 };
                buf.extend_from_slice(&arquivo);
                let p = 96 + i * 32;
                buf[p..p + 4].copy_from_slice(&tipo.to_le_bytes());
                buf[p + 4..p + 8].copy_from_slice(&reservado.to_le_bytes());
                buf[p + 8..p + 16].copy_from_slice(&(offset as u64).to_le_bytes());
                buf[p + 16..p + 24].copy_from_slice(&(arquivo.len() as u64).to_le_bytes());
                if *tipo == TIPO_MANIFESTO {
                    buf[24..32].copy_from_slice(&(offset as u64).to_le_bytes());
                    buf[32..40].copy_from_slice(&(arquivo.len() as u64).to_le_bytes());
                }
            }
            let sha = sha256(&buf[96..]);
            buf[48..80].copy_from_slice(&sha);
            buf
        };
        for comprimir in [false, true] {
            let pacote = carregar(montar(comprimir)).unwrap();
            assert_eq!(pacote.projeto, "teste");
            assert_eq!(pacote.dados_secao(TIPO_MANIFESTO), manifesto);
        }
        // flags desconhecidas recusam sem panic
        let mut quebrado = montar(false);
        quebrado[16] = 2;
        let sha = sha256(&quebrado[96..]);
        quebrado[48..80].copy_from_slice(&sha);
        assert!(carregar(quebrado).unwrap_err().contains("flags"));
    }

    #[test]
    fn multiplicar_identidade() {
        let id = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0];
        let mut m = id;
        m[12] = 3.0;
        m[13] = -2.0;
        assert_eq!(multiplicar(&id, &m), m);
        assert_eq!(multiplicar(&m, &id), m);
    }
}
