// Inflate (DEFLATE cru, RFC 1951) escrito a mao, sem crate nova (etapa 11:
// pixels das texturas de canvas vao comprimidos na secao TEXTURAS do
// pacote, deflate do zlib do Node no exportador). Erro vira Err com
// mensagem, nunca panic: fluxo truncado, bloco reservado, codigo invalido
// ou saida maior que o esperado sao recusados.
//
// V7.1 (rust71): decodificador rapido. O antigo lia 1 bit por vez e
// decodificava Huffman bit a bit (~90-290 MB/s de saida; 0,73 s para
// inflar as secoes da previa do demo-v7-rodada8, ~90% da carga do
// pacote). Agora: buffer de 64 bits recarregado 8 bytes por vez, tabela
// rapida de 10 bits por arvore (codigo mais longo cai no caminho canonico
// por comprimento) e copia de repeticao por bloco. A saida e byte a byte a
// mesma (os testes comparam com o decodificador antigo, guardado em
// `referencia` so para teste, e com o zlib do Node quando ha node); as
// mesmas entradas invalidas sao recusadas.

type Resultado<T> = Result<T, String>;

/// Bits da tabela rapida (codigos de ate 10 bits saem num acesso so).
const RAPIDO: u32 = 10;

/// Leitor de bits LSB-primeiro com buffer de 64 bits. Bytes depois do fim
/// entram como zero (pos continua contando); `excedeu` diz se algum bit
/// de verdade consumido veio de depois do fim (= fluxo truncado).
struct Bits<'a> {
    dados: &'a [u8],
    pos: usize,
    buf: u64,
    n: u32,
}

impl<'a> Bits<'a> {
    fn novo(dados: &'a [u8]) -> Self {
        Self { dados, pos: 0, buf: 0, n: 0 }
    }

    /// Garante pelo menos 56 bits no buffer.
    #[inline(always)]
    fn encher(&mut self) {
        if self.n > 56 {
            return;
        }
        if self.pos + 8 <= self.dados.len() {
            let mut b = [0u8; 8];
            b.copy_from_slice(&self.dados[self.pos..self.pos + 8]);
            // bits acima de n+8k sao dos proximos bytes; o proximo
            // encher grava os mesmos bits no mesmo lugar (OR idempotente)
            self.buf |= u64::from_le_bytes(b) << self.n;
            self.pos += ((63 - self.n) >> 3) as usize;
            self.n |= 56;
        } else {
            while self.n <= 56 {
                let byte = if self.pos < self.dados.len() { self.dados[self.pos] } else { 0 };
                self.buf |= (byte as u64) << self.n;
                self.pos += 1;
                self.n += 8;
            }
        }
    }

    #[inline(always)]
    fn olhar(&self, k: u32) -> u32 {
        (self.buf & ((1u64 << k) - 1)) as u32
    }

    #[inline(always)]
    fn consumir(&mut self, k: u32) {
        self.buf >>= k;
        self.n -= k;
    }

    /// Le k bits (k <= 32).
    #[inline(always)]
    fn bits(&mut self, k: u32) -> u32 {
        self.encher();
        let v = self.olhar(k);
        self.consumir(k);
        v
    }

    /// Algum bit consumido veio de depois do fim dos dados?
    #[inline(always)]
    fn excedeu(&self) -> bool {
        self.pos > self.dados.len() && (self.pos - self.dados.len()) * 8 > self.n as usize
    }

    fn conferir(&self) -> Resultado<()> {
        if self.excedeu() {
            Err("deflate truncado".to_string())
        } else {
            Ok(())
        }
    }

    /// Descarta o resto do byte e volta o cursor para o primeiro byte
    /// inteiro nao lido (bloco guardado le bytes direto dos dados).
    fn alinhar_byte(&mut self) -> Resultado<()> {
        let resto = self.n % 8;
        self.consumir(resto);
        let consumido = self.pos * 8 - self.n as usize;
        if consumido > self.dados.len() * 8 {
            return Err("deflate truncado".to_string());
        }
        self.pos = consumido / 8;
        self.buf = 0;
        self.n = 0;
        Ok(())
    }
}

/// Arvore de Huffman canonica com tabela rapida (indexada pelos proximos
/// RAPIDO bits, ja na ordem do fluxo) + caminho canonico para codigos
/// mais longos. Entrada da tabela: (comprimento << 9) | simbolo; 0 = vai
/// para o caminho longo (codigo longo ou padrao sem codigo).
struct Huffman {
    rapida: Vec<u16>,
    primeiro_codigo: [u32; 16],
    maximo: [u32; 17],
    primeiro_simbolo: [u16; 16],
    tamanhos: Vec<u8>,
    valores: Vec<u16>,
}

fn inverter(v: u32, bits: u32) -> u32 {
    v.reverse_bits() >> (32 - bits)
}

impl Huffman {
    fn nova(comprimentos: &[u8]) -> Resultado<Self> {
        let mut contagens = [0u16; 16];
        for &c in comprimentos {
            if c > 15 {
                return Err("deflate: comprimento de codigo > 15".to_string());
            }
            contagens[c as usize] += 1;
        }
        contagens[0] = 0;
        // mesmas regras do decodificador antigo: supercompleto e vazio
        // recusados, incompleto aceito (padrao sem codigo da erro ao ler)
        let mut esquerda = 1i32;
        for len in 1..16 {
            esquerda <<= 1;
            esquerda -= contagens[len] as i32;
            if esquerda < 0 {
                return Err("deflate: codigo de Huffman supercompleto".to_string());
            }
        }
        let total: usize = contagens.iter().map(|&c| c as usize).sum();
        if total == 0 {
            return Err("deflate: codigo de Huffman vazio".to_string());
        }
        let mut proximo = [0u32; 16];
        let mut primeiro_codigo = [0u32; 16];
        let mut primeiro_simbolo = [0u16; 16];
        let mut maximo = [0u32; 17];
        let mut codigo = 0u32;
        let mut k = 0u16;
        for len in 1..16 {
            proximo[len] = codigo;
            primeiro_codigo[len] = codigo;
            primeiro_simbolo[len] = k;
            codigo += contagens[len] as u32;
            maximo[len] = codigo << (16 - len);
            codigo <<= 1;
            k += contagens[len];
        }
        maximo[16] = 0x10000;
        let mut rapida = vec![0u16; 1 << RAPIDO];
        let mut tamanhos = vec![0u8; total];
        let mut valores = vec![0u16; total];
        for (simbolo, &c) in comprimentos.iter().enumerate() {
            if c == 0 {
                continue;
            }
            let len = c as usize;
            let indice = (proximo[len] - primeiro_codigo[len]) as usize + primeiro_simbolo[len] as usize;
            tamanhos[indice] = c;
            valores[indice] = simbolo as u16;
            if c as u32 <= RAPIDO {
                let mut j = inverter(proximo[len], c as u32) as usize;
                let entrada = ((c as u16) << 9) | simbolo as u16;
                while j < rapida.len() {
                    rapida[j] = entrada;
                    j += 1 << c;
                }
            }
            proximo[len] += 1;
        }
        Ok(Self { rapida, primeiro_codigo, maximo, primeiro_simbolo, tamanhos, valores })
    }

    /// Decodifica um simbolo (o leitor precisa ter >= 15 bits: encher antes).
    #[inline(always)]
    fn decodificar(&self, leitor: &mut Bits) -> Resultado<u16> {
        let entrada = self.rapida[leitor.olhar(RAPIDO) as usize];
        if entrada != 0 {
            leitor.consumir((entrada >> 9) as u32);
            return Ok(entrada & 0x1ff);
        }
        self.decodificar_longo(leitor)
    }

    #[cold]
    fn decodificar_longo(&self, leitor: &mut Bits) -> Resultado<u16> {
        let k = inverter(leitor.olhar(16), 16);
        let mut s = RAPIDO as usize + 1;
        while s < 16 && k >= self.maximo[s] {
            s += 1;
        }
        if s >= 16 {
            return Err("deflate: codigo de Huffman invalido".to_string());
        }
        let indice = (k >> (16 - s)) as i64 - self.primeiro_codigo[s] as i64
            + self.primeiro_simbolo[s] as i64;
        if indice < 0 || indice as usize >= self.tamanhos.len() || self.tamanhos[indice as usize] as usize != s {
            return Err("deflate: codigo de Huffman invalido".to_string());
        }
        leitor.consumir(s as u32);
        Ok(self.valores[indice as usize])
    }
}

const COMPRIMENTO_BASE: [u16; 29] = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115,
    131, 163, 195, 227, 258,
];
const COMPRIMENTO_EXTRA: [u8; 29] = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DISTANCIA_BASE: [u16; 30] = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
    2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DISTANCIA_EXTRA: [u8; 30] = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
    13,
];
const ORDEM_COMPRIMENTOS: [usize; 19] = [
    16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
];

fn saida_maior() -> String {
    "deflate: saida maior que o esperado".to_string()
}

/// Bloco com Huffman (fixo ou dinamico). `o` = bytes ja escritos em saida.
fn bloco_comprimido(
    leitor: &mut Bits,
    literal: &Huffman,
    distancia: &Huffman,
    saida: &mut [u8],
    o: &mut usize,
) -> Resultado<()> {
    let esperado = saida.len();
    let mut pos = *o;
    loop {
        // 56 bits cobrem literal (15) + extra (5) + distancia (15) + extra (13)
        leitor.encher();
        let simbolo = literal.decodificar(leitor)?;
        if simbolo < 256 {
            if pos >= esperado {
                *o = pos;
                return Err(saida_maior());
            }
            saida[pos] = simbolo as u8;
            pos += 1;
            if leitor.excedeu() {
                *o = pos;
                return Err("deflate truncado".to_string());
            }
            continue;
        }
        if simbolo == 256 {
            *o = pos;
            return leitor.conferir();
        }
        let i = (simbolo - 257) as usize;
        if i >= COMPRIMENTO_BASE.len() {
            *o = pos;
            return Err("deflate: simbolo de comprimento invalido".to_string());
        }
        let extra = COMPRIMENTO_EXTRA[i] as u32;
        let comprimento = COMPRIMENTO_BASE[i] as usize + leitor.olhar(extra) as usize;
        leitor.consumir(extra);
        let simbolo_dist = distancia.decodificar(leitor)? as usize;
        if simbolo_dist >= DISTANCIA_BASE.len() {
            *o = pos;
            return Err("deflate: simbolo de distancia invalido".to_string());
        }
        let extra = DISTANCIA_EXTRA[simbolo_dist] as u32;
        let dist = DISTANCIA_BASE[simbolo_dist] as usize + leitor.olhar(extra) as usize;
        leitor.consumir(extra);
        if leitor.excedeu() {
            *o = pos;
            return Err("deflate truncado".to_string());
        }
        if dist > pos {
            *o = pos;
            return Err("deflate: distancia maior que a saida ate aqui".to_string());
        }
        if pos + comprimento > esperado {
            *o = pos;
            return Err(saida_maior());
        }
        let inicio = pos - dist;
        if dist >= comprimento {
            saida.copy_within(inicio..inicio + comprimento, pos);
        } else if dist == 1 {
            let b = saida[inicio];
            saida[pos..pos + comprimento].fill(b);
        } else {
            // sobreposto: repete o padrao de `dist` bytes (copia em
            // pedacos de ate dist, que nao se sobrepoem entre si)
            let mut feito = 0;
            while feito < comprimento {
                let pedaco = dist.min(comprimento - feito);
                saida.copy_within(inicio + feito..inicio + feito + pedaco, pos + feito);
                feito += pedaco;
            }
        }
        pos += comprimento;
    }
}

/// Descomprime deflate cru esperando exatamente `esperado` bytes.
pub fn descomprimir(dados: &[u8], esperado: usize) -> Resultado<Vec<u8>> {
    let mut leitor = Bits::novo(dados);
    let mut saida = vec![0u8; esperado];
    let mut o = 0usize;
    // arvores fixas montadas uma vez por chamada (so se houver bloco fixo)
    let mut fixas: Option<(Huffman, Huffman)> = None;
    if dados.is_empty() {
        return Err("deflate truncado".to_string());
    }
    loop {
        let ultimo = leitor.bits(1);
        let tipo = leitor.bits(2);
        leitor.conferir()?;
        match tipo {
            0 => {
                // bloco guardado (sem compressao)
                leitor.alinhar_byte()?;
                let p = leitor.pos;
                if p + 4 > dados.len() {
                    return Err("deflate truncado (bloco guardado)".to_string());
                }
                let tamanho = u16::from_le_bytes([dados[p], dados[p + 1]]);
                let complemento = u16::from_le_bytes([dados[p + 2], dados[p + 3]]);
                if tamanho != !complemento {
                    return Err("deflate: bloco guardado com complemento errado".to_string());
                }
                let tamanho = tamanho as usize;
                if p + 4 + tamanho > dados.len() {
                    return Err("deflate truncado (dados do bloco guardado)".to_string());
                }
                if o + tamanho > esperado {
                    return Err(saida_maior());
                }
                saida[o..o + tamanho].copy_from_slice(&dados[p + 4..p + 4 + tamanho]);
                o += tamanho;
                leitor.pos = p + 4 + tamanho;
            }
            1 => {
                // Huffman fixo
                if fixas.is_none() {
                    let mut comprimentos_literal = [0u8; 288];
                    comprimentos_literal[0..144].fill(8);
                    comprimentos_literal[144..256].fill(9);
                    comprimentos_literal[256..280].fill(7);
                    comprimentos_literal[280..288].fill(8);
                    fixas = Some((Huffman::nova(&comprimentos_literal)?, Huffman::nova(&[5u8; 30])?));
                }
                let (literal, distancia) = fixas.as_ref().unwrap();
                bloco_comprimido(&mut leitor, literal, distancia, &mut saida, &mut o)?;
            }
            2 => {
                // Huffman dinamico
                let hlit = leitor.bits(5) as usize + 257;
                let hdist = leitor.bits(5) as usize + 1;
                let hclen = leitor.bits(4) as usize + 4;
                leitor.conferir()?;
                if hlit > 288 || hdist > 32 {
                    return Err("deflate: HLIT/HDIST absurdos".to_string());
                }
                let mut comprimentos_codigo = [0u8; 19];
                for &indice in ORDEM_COMPRIMENTOS.iter().take(hclen) {
                    comprimentos_codigo[indice] = leitor.bits(3) as u8;
                }
                leitor.conferir()?;
                let codigo = Huffman::nova(&comprimentos_codigo)?;
                let total = hlit + hdist;
                let mut comprimentos = vec![0u8; total];
                let mut i = 0usize;
                while i < total {
                    leitor.encher();
                    let simbolo = codigo.decodificar(&mut leitor)?;
                    match simbolo {
                        0..=15 => {
                            comprimentos[i] = simbolo as u8;
                            i += 1;
                        }
                        16 => {
                            if i == 0 {
                                return Err("deflate: repeticao sem comprimento anterior".to_string());
                            }
                            let anterior = comprimentos[i - 1];
                            let repete = 3 + leitor.bits(2) as usize;
                            if i + repete > total {
                                return Err("deflate: repeticao passa do total".to_string());
                            }
                            comprimentos[i..i + repete].fill(anterior);
                            i += repete;
                        }
                        17 => {
                            let repete = 3 + leitor.bits(3) as usize;
                            if i + repete > total {
                                return Err("deflate: repeticao de zeros passa do total".to_string());
                            }
                            i += repete;
                        }
                        18 => {
                            let repete = 11 + leitor.bits(7) as usize;
                            if i + repete > total {
                                return Err("deflate: repeticao de zeros passa do total".to_string());
                            }
                            i += repete;
                        }
                        _ => return Err("deflate: simbolo de comprimento de codigo invalido".to_string()),
                    }
                    leitor.conferir()?;
                }
                if comprimentos[256] == 0 {
                    return Err("deflate: sem codigo de fim de bloco".to_string());
                }
                let literal = Huffman::nova(&comprimentos[..hlit])?;
                let distancia = Huffman::nova(&comprimentos[hlit..])?;
                bloco_comprimido(&mut leitor, &literal, &distancia, &mut saida, &mut o)?;
            }
            _ => return Err("deflate: tipo de bloco reservado".to_string()),
        }
        if ultimo == 1 {
            break;
        }
    }
    if o != esperado {
        return Err(format!("deflate: saida com {o} B, esperado {esperado} B"));
    }
    Ok(saida)
}

/// Decodificador antigo (bit a bit), guardado so para os testes
/// compararem a saida e as recusas com o novo.
#[cfg(test)]
mod referencia {
    type Resultado<T> = Result<T, String>;

    struct LeitorBits<'a> {
        dados: &'a [u8],
        pos: usize, // byte atual
        bit: u32,   // bit atual dentro do byte (0..8)
    }

    impl<'a> LeitorBits<'a> {
        fn novo(dados: &'a [u8]) -> Self {
            Self { dados, pos: 0, bit: 0 }
        }
        fn bits(&mut self, n: u32) -> Resultado<u32> {
            let mut valor = 0u32;
            for i in 0..n {
                if self.pos >= self.dados.len() {
                    return Err("deflate truncado".to_string());
                }
                let b = (self.dados[self.pos] >> self.bit) & 1;
                valor |= (b as u32) << i;
                self.bit += 1;
                if self.bit == 8 {
                    self.bit = 0;
                    self.pos += 1;
                }
            }
            Ok(valor)
        }
        fn alinhar_byte(&mut self) {
            if self.bit != 0 {
                self.bit = 0;
                self.pos += 1;
            }
        }
    }

    /// Tabela canonica de Huffman: contagem por comprimento + simbolos ordenados.
    struct Huffman {
        contagens: [u16; 16],
        simbolos: Vec<u16>,
    }

    impl Huffman {
        fn nova(comprimentos: &[u8]) -> Resultado<Self> {
            let mut contagens = [0u16; 16];
            for &c in comprimentos {
                if c > 15 {
                    return Err("deflate: comprimento de codigo > 15".to_string());
                }
                contagens[c as usize] += 1;
            }
            contagens[0] = 0;
            // codigo supercompleto/incompleto (exceto o caso de 1 simbolo so)
            let mut esquerda = 1i32;
            for len in 1..16 {
                esquerda <<= 1;
                esquerda -= contagens[len] as i32;
                if esquerda < 0 {
                    return Err("deflate: codigo de Huffman supercompleto".to_string());
                }
            }
            let total: usize = contagens.iter().map(|&c| c as usize).sum();
            if total == 0 {
                return Err("deflate: codigo de Huffman vazio".to_string());
            }
            let mut deslocamentos = [0usize; 16];
            for len in 1..15 {
                deslocamentos[len + 1] = deslocamentos[len] + contagens[len] as usize;
            }
            let mut simbolos = vec![0u16; total];
            for (simbolo, &c) in comprimentos.iter().enumerate() {
                if c != 0 {
                    simbolos[deslocamentos[c as usize]] = simbolo as u16;
                    deslocamentos[c as usize] += 1;
                }
            }
            Ok(Self { contagens, simbolos })
        }

        fn decodificar(&self, leitor: &mut LeitorBits) -> Resultado<u16> {
            let mut codigo = 0i32;
            let mut primeiro = 0i32;
            let mut indice = 0i32;
            for len in 1..16 {
                codigo |= leitor.bits(1)? as i32;
                let contagem = self.contagens[len] as i32;
                if codigo - primeiro < contagem {
                    return Ok(self.simbolos[(indice + (codigo - primeiro)) as usize]);
                }
                indice += contagem;
                primeiro = (primeiro + contagem) << 1;
                codigo <<= 1;
            }
            Err("deflate: codigo de Huffman invalido".to_string())
        }
    }

    const COMPRIMENTO_BASE: [usize; 29] = [
        3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115,
        131, 163, 195, 227, 258,
    ];
    const COMPRIMENTO_EXTRA: [u32; 29] = [
        0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
    ];
    const DISTANCIA_BASE: [usize; 30] = [
        1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
        2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
    ];
    const DISTANCIA_EXTRA: [u32; 30] = [
        0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
        13,
    ];
    const ORDEM_COMPRIMENTOS: [usize; 19] = [
        16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
    ];

    fn bloco_comprimido(
        leitor: &mut LeitorBits,
        literal: &Huffman,
        distancia: &Huffman,
        saida: &mut Vec<u8>,
        esperado: usize,
    ) -> Resultado<()> {
        loop {
            let simbolo = literal.decodificar(leitor)?;
            match simbolo {
                0..=255 => {
                    saida.push(simbolo as u8);
                    if saida.len() > esperado {
                        return Err("deflate: saida maior que o esperado".to_string());
                    }
                }
                256 => return Ok(()),
                257..=285 => {
                    let i = (simbolo - 257) as usize;
                    if i >= COMPRIMENTO_BASE.len() {
                        return Err("deflate: simbolo de comprimento invalido".to_string());
                    }
                    let comprimento =
                        COMPRIMENTO_BASE[i] + leitor.bits(COMPRIMENTO_EXTRA[i])? as usize;
                    let simbolo_dist = distancia.decodificar(leitor)? as usize;
                    if simbolo_dist >= DISTANCIA_BASE.len() {
                        return Err("deflate: simbolo de distancia invalido".to_string());
                    }
                    let dist = DISTANCIA_BASE[simbolo_dist]
                        + leitor.bits(DISTANCIA_EXTRA[simbolo_dist])? as usize;
                    if dist > saida.len() {
                        return Err("deflate: distancia maior que a saida ate aqui".to_string());
                    }
                    if saida.len() + comprimento > esperado {
                        return Err("deflate: saida maior que o esperado".to_string());
                    }
                    let inicio = saida.len() - dist;
                    for k in 0..comprimento {
                        let b = saida[inicio + k];
                        saida.push(b);
                    }
                }
                _ => return Err("deflate: simbolo literal invalido".to_string()),
            }
        }
    }

    /// Descomprime deflate cru esperando exatamente `esperado` bytes.
    pub fn descomprimir(dados: &[u8], esperado: usize) -> Resultado<Vec<u8>> {
        let mut leitor = LeitorBits::novo(dados);
        let mut saida: Vec<u8> = Vec::with_capacity(esperado);
        loop {
            let ultimo = leitor.bits(1)?;
            let tipo = leitor.bits(2)?;
            match tipo {
                0 => {
                    // bloco guardado (sem compressao)
                    leitor.alinhar_byte();
                    if leitor.pos + 4 > dados.len() {
                        return Err("deflate truncado (bloco guardado)".to_string());
                    }
                    let tamanho = u16::from_le_bytes([dados[leitor.pos], dados[leitor.pos + 1]]);
                    let complemento =
                        u16::from_le_bytes([dados[leitor.pos + 2], dados[leitor.pos + 3]]);
                    if tamanho != !complemento {
                        return Err("deflate: bloco guardado com complemento errado".to_string());
                    }
                    leitor.pos += 4;
                    let tamanho = tamanho as usize;
                    if leitor.pos + tamanho > dados.len() {
                        return Err("deflate truncado (dados do bloco guardado)".to_string());
                    }
                    if saida.len() + tamanho > esperado {
                        return Err("deflate: saida maior que o esperado".to_string());
                    }
                    saida.extend_from_slice(&dados[leitor.pos..leitor.pos + tamanho]);
                    leitor.pos += tamanho;
                }
                1 => {
                    // Huffman fixo
                    let mut comprimentos_literal = [0u8; 288];
                    comprimentos_literal[0..144].fill(8);
                    comprimentos_literal[144..256].fill(9);
                    comprimentos_literal[256..280].fill(7);
                    comprimentos_literal[280..288].fill(8);
                    let literal = Huffman::nova(&comprimentos_literal)?;
                    let distancia = Huffman::nova(&[5u8; 30])?;
                    bloco_comprimido(&mut leitor, &literal, &distancia, &mut saida, esperado)?;
                }
                2 => {
                    // Huffman dinamico
                    let hlit = leitor.bits(5)? as usize + 257;
                    let hdist = leitor.bits(5)? as usize + 1;
                    let hclen = leitor.bits(4)? as usize + 4;
                    if hlit > 288 || hdist > 32 {
                        return Err("deflate: HLIT/HDIST absurdos".to_string());
                    }
                    let mut comprimentos_codigo = [0u8; 19];
                    for &indice in ORDEM_COMPRIMENTOS.iter().take(hclen) {
                        comprimentos_codigo[indice] = leitor.bits(3)? as u8;
                    }
                    let codigo = Huffman::nova(&comprimentos_codigo)?;
                    let total = hlit + hdist;
                    let mut comprimentos = vec![0u8; total];
                    let mut i = 0usize;
                    while i < total {
                        let simbolo = codigo.decodificar(&mut leitor)?;
                        match simbolo {
                            0..=15 => {
                                comprimentos[i] = simbolo as u8;
                                i += 1;
                            }
                            16 => {
                                if i == 0 {
                                    return Err("deflate: repeticao sem comprimento anterior".to_string());
                                }
                                let anterior = comprimentos[i - 1];
                                let repete = 3 + leitor.bits(2)? as usize;
                                if i + repete > total {
                                    return Err("deflate: repeticao passa do total".to_string());
                                }
                                for _ in 0..repete {
                                    comprimentos[i] = anterior;
                                    i += 1;
                                }
                            }
                            17 => {
                                let repete = 3 + leitor.bits(3)? as usize;
                                if i + repete > total {
                                    return Err("deflate: repeticao de zeros passa do total".to_string());
                                }
                                i += repete;
                            }
                            18 => {
                                let repete = 11 + leitor.bits(7)? as usize;
                                if i + repete > total {
                                    return Err("deflate: repeticao de zeros passa do total".to_string());
                                }
                                i += repete;
                            }
                            _ => return Err("deflate: simbolo de comprimento de codigo invalido".to_string()),
                        }
                    }
                    if comprimentos[256] == 0 {
                        return Err("deflate: sem codigo de fim de bloco".to_string());
                    }
                    let literal = Huffman::nova(&comprimentos[..hlit])?;
                    let distancia = Huffman::nova(&comprimentos[hlit..])?;
                    bloco_comprimido(&mut leitor, &literal, &distancia, &mut saida, esperado)?;
                }
                _ => return Err("deflate: tipo de bloco reservado".to_string()),
            }
            if ultimo == 1 {
                break;
            }
        }
        if saida.len() != esperado {
            return Err(format!(
                "deflate: saida com {} B, esperado {esperado} B",
                saida.len()
            ));
        }
        Ok(saida)
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn bloco_guardado_e_truncado() {
        // ultimo=1, tipo=00, alinha, LEN=3, NLEN, "abc"
        let dados = [0b0000_0001u8, 3, 0, !3, 0xff, b'a', b'b', b'c'];
        assert_eq!(descomprimir(&dados, 3).unwrap(), b"abc");
        assert!(descomprimir(&dados, 4).is_err());
        assert!(descomprimir(&dados[..5], 3).is_err());
        assert!(descomprimir(&[], 0).is_err());
    }

    #[test]
    fn deflate_do_zlib() {
        // vetores gerados pelo zlib do Node (deflateRawSync nivel 9, o mesmo
        // caminho do exportador) e conferidos na etapa 11
        let dados: [u8; 10] = [0x2b, 0xc8, 0x49, 0x4c, 0x4e, 0x54, 0x28, 0x40, 0x90, 0x00];
        assert_eq!(descomprimir(&dados, 17).unwrap(), b"placa placa placa");
        // texto com acento repetido (Huffman dinamico + copias longas)
        let dados2: [u8; 36] = [
            0x3b, 0xdc, 0xe8, 0x1e, 0xea, 0xa8, 0x10, 0xe6, 0x19, 0xe6, 0xa8, 0x70, 0x18, 0x2b,
            0xd3, 0xd0, 0xc8, 0xd8, 0xc4, 0xd4, 0xcc, 0xdc, 0xc2, 0xd2, 0xe0, 0xf0, 0xa8, 0xd2,
            0x51, 0xa5, 0xa3, 0x4a, 0x89, 0x57, 0x0a, 0x00,
        ];
        let esperado = "ÁGUA VIVA ÁGUA VIVA ÁGUA VIVA 1234567890".repeat(20);
        assert_eq!(descomprimir(&dados2, esperado.len()).unwrap(), esperado.as_bytes());
        // corrompido nao vira panic
        let mut quebrado = dados2;
        quebrado[5] ^= 0xff;
        let _ = descomprimir(&quebrado, esperado.len());
    }

    // ---------- rust71: o decodificador rapido contra o antigo ----------

    /// Escritor de bits LSB-primeiro (para montar fluxos de teste).
    struct Escritor {
        bytes: Vec<u8>,
        acc: u64,
        n: u32,
    }
    impl Escritor {
        fn novo() -> Self {
            Self { bytes: Vec::new(), acc: 0, n: 0 }
        }
        fn bits(&mut self, v: u32, k: u32) {
            self.acc |= (v as u64) << self.n;
            self.n += k;
            while self.n >= 8 {
                self.bytes.push(self.acc as u8);
                self.acc >>= 8;
                self.n -= 8;
            }
        }
        /// codigo de Huffman vai do bit mais alto para o mais baixo
        fn codigo(&mut self, c: u32, k: u32) {
            self.bits(inverter(c, k), k);
        }
        fn alinhar(&mut self) {
            if self.n > 0 {
                self.bits(0, 8 - self.n);
            }
        }
        fn fim(mut self) -> Vec<u8> {
            self.alinhar();
            self.bytes
        }
    }

    fn literal_fixo(e: &mut Escritor, v: u32) {
        match v {
            0..=143 => e.codigo(0x30 + v, 8),
            144..=255 => e.codigo(0x190 + v - 144, 9),
            256..=279 => e.codigo(v - 256, 7),
            _ => e.codigo(0xc0 + v - 280, 8),
        }
    }

    /// Bloco de Huffman fixo com casamentos gulosos (inclusive sobrepostos,
    /// dist 1 e distancias longas) — exercita todo o caminho de copia.
    fn bloco_fixo(e: &mut Escritor, dados: &[u8], antes: &[u8], ultimo: bool) {
        e.bits(ultimo as u32, 1);
        e.bits(1, 2);
        let mut janela: Vec<u8> = antes.to_vec();
        let mut i = 0;
        while i < dados.len() {
            // procura o maior casamento (ate 258) olhando poucas distancias
            let mut melhor = (0usize, 0usize);
            let base = janela.len();
            for &dist in &[1usize, 2, 3, 4, 7, 13, 64, 300, 1000, 5000, 20000, 32768] {
                if dist > base + i {
                    continue;
                }
                let mut len = 0;
                while len < 258 && i + len < dados.len() {
                    let pos = base + i + len - dist;
                    let b = if pos < base { janela[pos] } else { dados[pos - base] };
                    if b != dados[i + len] {
                        break;
                    }
                    len += 1;
                }
                if len >= 3 && len > melhor.0 {
                    melhor = (len, dist);
                }
            }
            if melhor.0 >= 3 {
                let (len, dist) = melhor;
                let li = COMPRIMENTO_BASE.iter().rposition(|&b| b as usize <= len).unwrap();
                let li = if len == 258 { 28 } else { li.min(27) };
                literal_fixo(e, 257 + li as u32);
                e.bits((len - COMPRIMENTO_BASE[li] as usize) as u32, COMPRIMENTO_EXTRA[li] as u32);
                let di = DISTANCIA_BASE.iter().rposition(|&b| b as usize <= dist).unwrap();
                e.codigo(di as u32, 5);
                e.bits((dist - DISTANCIA_BASE[di] as usize) as u32, DISTANCIA_EXTRA[di] as u32);
                i += len;
            } else {
                literal_fixo(e, dados[i] as u32);
                i += 1;
            }
        }
        literal_fixo(e, 256);
        let _ = &mut janela;
    }

    fn bloco_guardado(e: &mut Escritor, dados: &[u8], ultimo: bool) {
        e.bits(ultimo as u32, 1);
        e.bits(0, 2);
        e.alinhar();
        e.bits(dados.len() as u32, 16);
        e.bits(!(dados.len() as u32) & 0xffff, 16);
        for &b in dados {
            e.bits(b as u32, 8);
        }
    }

    /// Dados de teste deterministas: floats de geometria, texto, corridas,
    /// ruido e trechos repetidos de longe.
    fn dados_teste(semente: u32, n: usize) -> Vec<u8> {
        let mut s = semente.wrapping_mul(2654435761) | 1;
        let mut r = move || {
            s ^= s << 13;
            s ^= s >> 17;
            s ^= s << 5;
            s
        };
        let mut v = Vec::with_capacity(n);
        while v.len() < n {
            match r() % 5 {
                0 => {
                    for k in 0..(r() % 200) {
                        v.extend_from_slice(&((k as f32) * 0.125 + (r() % 7) as f32).to_le_bytes());
                    }
                }
                1 => v.extend_from_slice("ÁGUA viva, placa placa; ".repeat((r() % 9) as usize + 1).as_bytes()),
                2 => {
                    let b = r() as u8;
                    for _ in 0..(r() % 700) {
                        v.push(b);
                    }
                }
                3 => {
                    for _ in 0..(r() % 300) {
                        v.push(r() as u8);
                    }
                }
                _ => {
                    if v.len() > 10 {
                        let ini = (r() as usize) % v.len();
                        let len = ((r() as usize) % 600).min(v.len() - ini);
                        let pedaco = v[ini..ini + len].to_vec();
                        v.extend_from_slice(&pedaco);
                    }
                }
            }
        }
        v.truncate(n);
        v
    }

    /// Fluxo com varios blocos (fixo/guardado alternados) para `dados`.
    fn fluxo_teste(dados: &[u8], semente: usize) -> Vec<u8> {
        let mut e = Escritor::novo();
        let tamanho_bloco = 997 + semente * 3131 % 40000;
        let pedacos: Vec<&[u8]> = if dados.is_empty() { vec![&dados[..]] } else { dados.chunks(tamanho_bloco).collect() };
        let mut feito = 0;
        for (k, p) in pedacos.iter().enumerate() {
            let ultimo = k + 1 == pedacos.len();
            if (k + semente) % 4 == 3 && p.len() <= 65535 {
                bloco_guardado(&mut e, p, ultimo);
            } else {
                bloco_fixo(&mut e, p, &dados[..feito], ultimo);
            }
            feito += p.len();
        }
        e.fim()
    }

    #[test]
    fn rapido_igual_ao_antigo_em_fluxos_gerados() {
        for (semente, n) in [(1u32, 0usize), (2, 1), (3, 100), (4, 5000), (5, 70000), (6, 300000)] {
            let dados = dados_teste(semente, n);
            let fluxo = fluxo_teste(&dados, semente as usize);
            let antigo = referencia::descomprimir(&fluxo, dados.len()).expect("antigo leu");
            assert_eq!(antigo, dados, "o encoder de teste esta errado (semente {semente})");
            assert_eq!(descomprimir(&fluxo, dados.len()).expect("novo leu"), dados, "semente {semente}");
            // esperado errado: os dois recusam
            assert!(descomprimir(&fluxo, dados.len() + 1).is_err());
            if !dados.is_empty() {
                assert!(descomprimir(&fluxo, dados.len() - 1).is_err());
            }
        }
    }

    /// Mesma resposta (ok + mesmos bytes, ou recusa) que o antigo para
    /// fluxos cortados e com bits trocados; nunca panic.
    fn mesma_resposta(fluxo: &[u8], esperado: usize) {
        let novo = descomprimir(fluxo, esperado);
        let antigo = referencia::descomprimir(fluxo, esperado);
        match (&novo, &antigo) {
            (Ok(a), Ok(b)) => assert_eq!(a, b),
            (Err(_), Err(_)) => {}
            _ => panic!("novo {:?} x antigo {:?} (fluxo de {} B)", novo.as_ref().map(|v| v.len()), antigo.as_ref().map(|v| v.len()), fluxo.len()),
        }
    }

    #[test]
    fn rapido_recusa_igual_ao_antigo() {
        let mut fluxos: Vec<(Vec<u8>, usize)> = Vec::new();
        for semente in 1..5u32 {
            let dados = dados_teste(semente + 10, 3000 + semente as usize * 500);
            fluxos.push((fluxo_teste(&dados, semente as usize), dados.len()));
        }
        fluxos.push((vec![0x2b, 0xc8, 0x49, 0x4c, 0x4e, 0x54, 0x28, 0x40, 0x90, 0x00], 17));
        fluxos.push((
            vec![
                0x3b, 0xdc, 0xe8, 0x1e, 0xea, 0xa8, 0x10, 0xe6, 0x19, 0xe6, 0xa8, 0x70, 0x18, 0x2b,
                0xd3, 0xd0, 0xc8, 0xd8, 0xc4, 0xd4, 0xcc, 0xdc, 0xc2, 0xd2, 0xe0, 0xf0, 0xa8, 0xd2,
                0x51, 0xa5, 0xa3, 0x4a, 0x89, 0x57, 0x0a, 0x00,
            ],
            800,
        ));
        let mut s = 12345u32;
        for (fluxo, esperado) in &fluxos {
            for corte in 0..fluxo.len().min(400) {
                mesma_resposta(&fluxo[..corte], *esperado);
            }
            for _ in 0..1500 {
                s ^= s << 13;
                s ^= s >> 17;
                s ^= s << 5;
                let mut f = fluxo.clone();
                let bit = (s as usize) % (f.len() * 8);
                f[bit / 8] ^= 1 << (bit % 8);
                mesma_resposta(&f, *esperado);
            }
        }
    }

    /// Diferencial com o zlib de verdade (o do exportador): niveis 0-9,
    /// estrategias, tamanhos de 0 a 3 MB. Sem node no PATH, pula avisando.
    #[test]
    fn rapido_igual_ao_zlib_do_node() {
        let script = r#"
const zlib = require('zlib');
const partes = []; let s = 7;
const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; };
const gerar = (n, tipo) => { const b = Buffer.alloc(n); const f = new Float32Array(b.buffer, b.byteOffset, Math.floor(n / 4));
  for (let i = 0; i < n; i++) b[i] = tipo === 0 ? r() & 255 : tipo === 1 ? (i % 251) ^ (i >> 9) : 65 + (r() % 4);
  if (tipo === 3) for (let i = 0; i < f.length; i++) f[i] = Math.round(Math.sin(i * 0.01) * 1000) / 1000;
  return b; };
const casos = [];
for (const [n, tipo] of [[0, 0], [1, 1], [10, 2], [1000, 0], [65536, 1], [70000, 2], [300000, 3], [3000000, 3], [1000000, 0]])
  for (const level of [0, 1, 6, 9]) for (const strategy of [0, 1, 2, 3, 4]) casos.push([n, tipo, level, strategy]);
const cab = Buffer.alloc(4); cab.writeUInt32LE(casos.length); partes.push(cab);
for (const [n, tipo, level, strategy] of casos) { const d = gerar(n, tipo); const c = zlib.deflateRawSync(d, { level, strategy });
  const h = Buffer.alloc(8); h.writeUInt32LE(d.length, 0); h.writeUInt32LE(c.length, 4); partes.push(h, d, c); }
process.stdout.write(Buffer.concat(partes));
"#;
        let saida = match std::process::Command::new("node").arg("-e").arg(script).output() {
            Ok(s) if s.status.success() => s.stdout,
            _ => {
                eprintln!("aviso: node nao encontrado; diferencial com o zlib pulado");
                return;
            }
        };
        let le = |p: usize| u32::from_le_bytes(saida[p..p + 4].try_into().unwrap()) as usize;
        let casos = le(0);
        let mut p = 4;
        for caso in 0..casos {
            let (nd, nc) = (le(p), le(p + 4));
            p += 8;
            let dados = &saida[p..p + nd];
            let comp = &saida[p + nd..p + nd + nc];
            p += nd + nc;
            assert_eq!(descomprimir(comp, nd).unwrap_or_else(|e| panic!("caso {caso}: {e}")), dados, "caso {caso}");
            if nd < 400_000 {
                assert_eq!(referencia::descomprimir(comp, nd).unwrap(), dados, "antigo, caso {caso}");
            }
        }
        assert_eq!(p, saida.len());
    }
}
