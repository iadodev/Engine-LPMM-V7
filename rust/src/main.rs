// Renderizador nativo MundoModelado V5 Rust.
// Etapa 6: desenha um quadro do pacote .mmcena com wgpu headless. Backend
// por sistema (V7, ver desenho::backends_da_plataforma): DX12 no Windows
// (provado na UHD 620 do criador; Vulkan caiu ao abrir la), Metal no Mac,
// Vulkan/GL no Linux, com adaptador de software como ultima reserva.
// Etapa 7: sequencia de quadros no mesmo processo + prova de determinismo
// (hash dos pixels, redesenho fora de ordem).
// Etapa 13: subcomando video — desenha todas as cenas/quadros (ou faixa) e
// escreve RGB24 cru no pipe do ffmpeg do PATH, gerando mp4 (sem audio:
// etapa 14 junta).
//
// Uso:
//   mundomodelado-render conferir <pacote.mmcena>
//   mundomodelado-render desenhar <pacote.mmcena> <cena> <quadro> <saida.bmp> [largura altura] [--sem-2d]
//   mundomodelado-render sequencia <pacote.mmcena> <cena> <quadroInicial> <quantidade> [largura altura] [--sem-2d]
//   mundomodelado-render video <pacote.mmcena> <saida.mp4> [largura altura] [--previa] [--cena N] [--de Q] [--ate Q] [--progresso BASE TOTAL] [--sem-2d]
//     video: sem tamanho, 1080x1920 no final e 540x960 na previa; --de/--ate
//     inclusivos (globais sem --cena, dentro da cena com --cena); previa
//     limita fps a 24 subamostrando, como o render.mjs. Progresso no
//     stderr a cada quadro; --progresso da a base/total globais
//     quando o render-rust divide em partes/faixas.
//   mundomodelado-render desenhar-varios <pacote.mmcena> <largura> <altura> <cena:quadro:saida.bmp>... [--sem-2d]
//     varios quadros no mesmo processo (folha de quadros sem pagar
//     carga+GPU+pipelines por quadro).
//   --sem-2d (desenhar/sequencia/desenhar-varios/video, qualquer posicao):
//     sem camada2d (DOM: legendas/rotulos/marca/passos/escurecido) e sem
//     filtro/transformacao CSS do canvas; 3D+pos do palco e PiP/tela
//     dividida ficam, igual ao canvas 3D que o comparar-motores le do JS.
// Codigo de saida: 0 ok, 1 pacote invalido/ilegivel, desenho falhou ou
// determinismo FAIL, 2 uso errado.

mod desenho;
mod pos;
mod inflate;
mod json;
mod pacote;
mod sha256;
mod video;

use std::process::ExitCode;
use std::time::Instant;

const USO: &str = "uso:\n  mundomodelado-render conferir <pacote.mmcena>\n  mundomodelado-render desenhar <pacote.mmcena> <cena> <quadro> <saida.bmp> [largura altura] [--sem-2d]\n  mundomodelado-render desenhar-varios <pacote.mmcena> <largura> <altura> <cena:quadro:saida.bmp>... [--sem-2d]\n  mundomodelado-render sequencia <pacote.mmcena> <cena> <quadroInicial> <quantidade> [largura altura] [--sem-2d]\n  mundomodelado-render video <pacote.mmcena> <saida.mp4> [largura altura] [--previa] [--cena N] [--de Q] [--ate Q]  [--progresso BASE TOTAL] [--sem-2d] [--encoder auto|qsv|libx264]\n  --sem-2d: sem camada 2D (legendas/rotulos/marca) e sem filtro CSS do canvas; 3D+pos e PiP/tela dividida ficam (comparacao justa com o canvas do JS)\n  --encoder: auto (padrao; final testa h264_qsv e volta p/ libx264 se falhar), qsv ou libx264 forcados";

/// Separa o --sem-2d (qualquer posicao, no maximo um) dos argumentos
/// posicionais de desenhar/sequencia/desenhar-varios. Repetido = uso
/// errado, como as opcoes do video.
fn separar_sem_2d(args: &[String]) -> Result<(Vec<String>, bool), String> {
    let mut resto: Vec<String> = Vec::with_capacity(args.len());
    let mut sem_2d = false;
    for arg in args {
        if arg == "--sem-2d" {
            if sem_2d {
                return Err("opcao repetida '--sem-2d'".to_string());
            }
            sem_2d = true;
        } else {
            resto.push(arg.clone());
        }
    }
    Ok((resto, sem_2d))
}

fn carregar(caminho: &str) -> Result<(pacote::Pacote, usize, f64), String> {
    let inicio = Instant::now();
    let bytes = std::fs::read(caminho).map_err(|e| format!("nao consegui ler {caminho}: {e}"))?;
    let tamanho = bytes.len();
    let pacote = pacote::carregar(bytes).map_err(|e| format!("pacote invalido: {e}"))?;
    Ok((pacote, tamanho, inicio.elapsed().as_secs_f64() * 1000.0))
}

fn conferir(caminho: &str) -> ExitCode {
    let (pacote, tamanho, carga_ms) = match carregar(caminho) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("erro: {e}");
            return ExitCode::from(1);
        }
    };
    println!("pacote: {caminho} ({tamanho} B) projeto={}", pacote.projeto);
    let mut ordenadas: Vec<&pacote::Secao> = pacote.secoes.iter().collect();
    ordenadas.sort_by_key(|s| s.offset);
    for s in ordenadas {
        println!(
            "  secao tipo={} offset={} tamanho={} tamanhoArquivo={} count={}",
            s.tipo, s.offset, s.tamanho, s.tamanho_arquivo, s.count
        );
    }
    println!(
        "geometrias={} materiais={} texturas={}",
        pacote.geometrias.len(),
        pacote.materiais.len(),
        pacote.texturas.len()
    );
    for cena in &pacote.cenas {
        println!(
            "cena {}: nos={} trilhas={} quadros={} fps={} luzes={}",
            cena.indice,
            cena.nos.len(),
            cena.trilhas.len(),
            cena.quadros,
            cena.fps,
            cena.luzes.2
        );
    }
    println!(
        "cenas={} quadrosTotal={} naoExportado={}",
        pacote.cenas.len(),
        pacote.quadros_total(),
        pacote.nao_exportado
    );
    let (matrizes, soma) = pacote.soma_matrizes_mundo();
    println!("matrizesMundo={matrizes} somaMatrizesMundo={soma}");
    // V7.1: sha256 do conteudo logico (ja inflado) de cada secao, para
    // provar que codificacoes diferentes do mesmo pacote leem igual
    let mut por_tipo: Vec<&pacote::Secao> = pacote.secoes.iter().collect();
    por_tipo.sort_by_key(|s| s.tipo);
    for s in por_tipo {
        println!("conteudoSecao tipo={} sha256={}", s.tipo, sha256::hex(&sha256::sha256(&s.dados)));
    }
    println!("cargaMs={carga_ms:.1}");
    ExitCode::SUCCESS
}

fn desenhar(args: &[String]) -> ExitCode {
    let (args, sem_2d) = match separar_sem_2d(args) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("erro: {e}\n{USO}");
            return ExitCode::from(2);
        }
    };
    let (caminho, cena, quadro, saida, largura, altura) = match args.as_slice() {
        [c, cena, quadro, saida] => (c, cena, quadro, saida, 540u32, 960u32),
        [c, cena, quadro, saida, largura, altura] => {
            let (Ok(largura), Ok(altura)) = (largura.parse::<u32>(), altura.parse::<u32>())
            else {
                eprintln!("erro: largura/altura nao sao numeros inteiros\n{USO}");
                return ExitCode::from(2);
            };
            (c, cena, quadro, saida, largura, altura)
        }
        _ => {
            eprintln!("{USO}");
            return ExitCode::from(2);
        }
    };
    let (Ok(cena), Ok(quadro)) = (cena.parse::<usize>(), quadro.parse::<usize>()) else {
        eprintln!("erro: cena/quadro nao sao numeros inteiros >= 0\n{USO}");
        return ExitCode::from(2);
    };
    let (pacote, tamanho, carga_ms) = match carregar(caminho) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("erro: {e}");
            return ExitCode::from(1);
        }
    };
    println!("pacote: {caminho} ({tamanho} B) projeto={} cargaMs={carga_ms:.1}", pacote.projeto);
    let pedido = desenho::Pedido {
        cena,
        quadro,
        largura,
        altura,
        sem_2d,
    };
    match desenho::desenhar(&pacote, &pedido, saida) {
        Ok(relatorio) => {
            print!("{relatorio}");
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("erro: desenho falhou: {e}");
            ExitCode::from(1)
        }
    }
}

fn desenhar_varios(args: &[String]) -> ExitCode {
    let (args, sem_2d) = match separar_sem_2d(args) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("erro: {e}\n{USO}");
            return ExitCode::from(2);
        }
    };
    let (caminho, largura, altura, itens) = match args.as_slice() {
        [c, largura, altura, itens @ ..] if !itens.is_empty() => (c, largura, altura, itens),
        _ => {
            eprintln!("{USO}");
            return ExitCode::from(2);
        }
    };
    let (Ok(largura), Ok(altura)) = (largura.parse::<u32>(), altura.parse::<u32>()) else {
        eprintln!("erro: largura/altura nao sao numeros inteiros\n{USO}");
        return ExitCode::from(2);
    };
    let mut pedidos: Vec<(usize, usize, String)> = Vec::new();
    for item in itens {
        // cena:quadro:saida (a saida pode ter ':' de caminho Windows)
        let mut partes = item.splitn(3, ':');
        let (Some(cena), Some(quadro), Some(saida)) =
            (partes.next(), partes.next(), partes.next())
        else {
            eprintln!("erro: item '{item}' fora do formato cena:quadro:saida.bmp\n{USO}");
            return ExitCode::from(2);
        };
        let (Ok(cena), Ok(quadro)) = (cena.parse::<usize>(), quadro.parse::<usize>()) else {
            eprintln!("erro: item '{item}' com cena/quadro nao inteiros\n{USO}");
            return ExitCode::from(2);
        };
        if saida.is_empty() {
            eprintln!("erro: item '{item}' sem saida\n{USO}");
            return ExitCode::from(2);
        }
        pedidos.push((cena, quadro, saida.to_string()));
    }
    let (pacote, tamanho, carga_ms) = match carregar(caminho) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("erro: {e}");
            return ExitCode::from(1);
        }
    };
    println!("pacote: {caminho} ({tamanho} B) projeto={} cargaMs={carga_ms:.1}", pacote.projeto);
    match desenho::desenhar_varios(&pacote, &pedidos, largura, altura, sem_2d) {
        Ok(relatorio) => {
            print!("{relatorio}");
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("erro: desenhar-varios falhou: {e}");
            ExitCode::from(1)
        }
    }
}

fn sequencia(args: &[String]) -> ExitCode {
    let (args, sem_2d) = match separar_sem_2d(args) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("erro: {e}\n{USO}");
            return ExitCode::from(2);
        }
    };
    let (caminho, cena, inicial, quantidade, largura, altura) = match args.as_slice() {
        [c, cena, inicial, quantidade] => (c, cena, inicial, quantidade, 540u32, 960u32),
        [c, cena, inicial, quantidade, largura, altura] => {
            let (Ok(largura), Ok(altura)) = (largura.parse::<u32>(), altura.parse::<u32>())
            else {
                eprintln!("erro: largura/altura nao sao numeros inteiros\n{USO}");
                return ExitCode::from(2);
            };
            (c, cena, inicial, quantidade, largura, altura)
        }
        _ => {
            eprintln!("{USO}");
            return ExitCode::from(2);
        }
    };
    let (Ok(cena), Ok(inicial), Ok(quantidade)) = (
        cena.parse::<usize>(),
        inicial.parse::<usize>(),
        quantidade.parse::<usize>(),
    ) else {
        eprintln!("erro: cena/quadroInicial/quantidade nao sao numeros inteiros >= 0\n{USO}");
        return ExitCode::from(2);
    };
    let (pacote, tamanho, carga_ms) = match carregar(caminho) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("erro: {e}");
            return ExitCode::from(1);
        }
    };
    println!("pacote: {caminho} ({tamanho} B) projeto={} cargaMs={carga_ms:.1}", pacote.projeto);
    match desenho::sequencia(&pacote, cena, inicial, quantidade, largura, altura, sem_2d) {
        Ok((relatorio, passou)) => {
            print!("{relatorio}");
            if passou {
                ExitCode::SUCCESS
            } else {
                eprintln!("erro: determinismo FAIL (redesenho fora de ordem divergiu)");
                ExitCode::from(1)
            }
        }
        Err(e) => {
            eprintln!("erro: sequencia falhou: {e}");
            ExitCode::from(1)
        }
    }
}

fn video(args: &[String]) -> ExitCode {
    let (caminho, saida, resto) = match args {
        [c, s, resto @ ..] => (c, s, resto),
        _ => {
            eprintln!("{USO}");
            return ExitCode::from(2);
        }
    };
    let mut tamanho: Option<(u32, u32)> = None;
    let mut numeros: Vec<u32> = Vec::new();
    let mut previa = false;
    let mut cena: Option<usize> = None;
    let mut de: Option<usize> = None;
    let mut ate: Option<usize> = None;
    let mut progresso: Option<(usize, usize)> = None;
    let mut sem_2d = false;
    let mut encoder: Option<video::EncoderPedido> = None;
    let mut i = 0;
    while i < resto.len() {
        let arg = resto[i].as_str();
        let valor = |i: &mut usize| -> Option<usize> {
            *i += 1;
            resto.get(*i).and_then(|v| v.parse::<usize>().ok())
        };
        match arg {
            "--previa" if !previa => previa = true,
            "--sem-2d" if !sem_2d => sem_2d = true,
            "--encoder" if encoder.is_none() => {
                i += 1;
                match resto.get(i).and_then(|v| video::EncoderPedido::analisar(v)) {
                    Some(v) => encoder = Some(v),
                    None => {
                        eprintln!("erro: --encoder pede auto, qsv ou libx264\n{USO}");
                        return ExitCode::from(2);
                    }
                }
            }
            "--cena" if cena.is_none() => match valor(&mut i) {
                Some(v) => cena = Some(v),
                None => {
                    eprintln!("erro: --cena pede um numero inteiro >= 0\n{USO}");
                    return ExitCode::from(2);
                }
            },
            "--de" if de.is_none() => match valor(&mut i) {
                Some(v) => de = Some(v),
                None => {
                    eprintln!("erro: --de pede um numero inteiro >= 0\n{USO}");
                    return ExitCode::from(2);
                }
            },
            "--ate" if ate.is_none() => match valor(&mut i) {
                Some(v) => ate = Some(v),
                None => {
                    eprintln!("erro: --ate pede um numero inteiro >= 0\n{USO}");
                    return ExitCode::from(2);
                }
            },
            "--progresso" if progresso.is_none() => {
                let base = valor(&mut i);
                let total = valor(&mut i);
                match (base, total) {
                    (Some(b), Some(t)) if t > 0 => progresso = Some((b, t)),
                    _ => {
                        eprintln!("erro: --progresso pede BASE TOTAL inteiros (total > 0)\n{USO}");
                        return ExitCode::from(2);
                    }
                }
            }
            _ if !arg.starts_with("--") => match arg.parse::<u32>() {
                Ok(n) => numeros.push(n),
                Err(_) => {
                    eprintln!("erro: argumento inesperado '{arg}'\n{USO}");
                    return ExitCode::from(2);
                }
            },
            _ => {
                eprintln!("erro: opcao desconhecida ou repetida '{arg}'\n{USO}");
                return ExitCode::from(2);
            }
        }
        i += 1;
    }
    match numeros.as_slice() {
        [] => {}
        [l, a] => tamanho = Some((*l, *a)),
        _ => {
            eprintln!("erro: tamanho pede largura e altura juntas\n{USO}");
            return ExitCode::from(2);
        }
    }
    let (largura, altura) = tamanho.unwrap_or(if previa { (540, 960) } else { (1080, 1920) });
    let (pacote, tamanho_pacote, carga_ms) = match carregar(caminho) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("erro: {e}");
            return ExitCode::from(1);
        }
    };
    println!("pacote: {caminho} ({tamanho_pacote} B) projeto={} cargaMs={carga_ms:.1}", pacote.projeto);
    let opcoes = video::Opcoes {
        largura,
        altura,
        previa,
        cena,
        de,
        ate,
        progresso_base: progresso.map(|(b, _)| b).unwrap_or(0),
        progresso_total: progresso.map(|(_, t)| t),
        sem_2d,
        encoder: encoder.unwrap_or(video::EncoderPedido::Auto),
    };
    match video::gerar(&pacote, saida, &opcoes) {
        Ok(relatorio) => {
            print!("{relatorio}");
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("erro: video falhou: {e}");
            ExitCode::from(1)
        }
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.as_slice() {
        [] => {
            println!("mundomodelado-render 0.1.0 (V7: video via pipe ffmpeg; backend {:?})", desenho::backends_da_plataforma());
            println!("{USO}");
            ExitCode::SUCCESS
        }
        [c] if c != "conferir" && c != "desenhar" && c != "desenhar-varios" && c != "sequencia" && c != "video" => conferir(c),
        [sub, c] if sub == "conferir" => conferir(c),
        [sub, resto @ ..] if sub == "desenhar" => desenhar(resto),
        [sub, resto @ ..] if sub == "desenhar-varios" => desenhar_varios(resto),
        [sub, resto @ ..] if sub == "sequencia" => sequencia(resto),
        [sub, resto @ ..] if sub == "video" => video(resto),
        _ => {
            eprintln!("{USO}");
            ExitCode::from(2)
        }
    }
}

#[cfg(test)]
mod testes {
    use super::separar_sem_2d;

    fn args(lista: &[&str]) -> Vec<String> {
        lista.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn sem_2d_em_qualquer_posicao_e_ausente() {
        // forma que o comparar-motores usa: no fim
        let (resto, sem) =
            separar_sem_2d(&args(&["p.mmcena", "0", "12", "s.bmp", "540", "960", "--sem-2d"]))
                .unwrap();
        assert!(sem);
        assert_eq!(resto, args(&["p.mmcena", "0", "12", "s.bmp", "540", "960"]));
        // no comeco/meio tambem vale; sem a opcao, nada muda
        let (resto, sem) = separar_sem_2d(&args(&["--sem-2d", "p.mmcena", "0"])).unwrap();
        assert!(sem);
        assert_eq!(resto, args(&["p.mmcena", "0"]));
        let (resto, sem) = separar_sem_2d(&args(&["p.mmcena", "0", "12", "s.bmp"])).unwrap();
        assert!(!sem);
        assert_eq!(resto.len(), 4);
        // repetido e uso errado, nao aceito em silencio
        assert!(separar_sem_2d(&args(&["--sem-2d", "p.mmcena", "--sem-2d"])).is_err());
    }
}
