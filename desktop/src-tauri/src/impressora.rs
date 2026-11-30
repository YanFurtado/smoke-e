//! Impressora térmica ESC/POS e gaveta.
//!
//! O front gera os bytes (src/lib/dispositivos/escpos) e manda aqui com o
//! destino físico. Este módulo só entrega os bytes: não monta cupom.
//!
//! Comandos chamados pelo front (src/lib/dispositivos/saida/app.ts):
//! - `imprimir_escpos { destino, dados, titulo }`
//! - `abrir_gaveta { destino, pino, pulsoMs }`
//! - `listar_impressoras`
//!
//! A regra "gaveta só no pagamento em dinheiro" fica no front
//! (`abrirGavetaSeDinheiro`); aqui não há botão nem atalho de gaveta.

use serde::Deserialize;
use std::io::Write;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

/// Mesmo formato de `DestinoFisico` no front (só os tipos que o app alcança).
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(tag = "tipo", rename_all = "lowercase")]
pub enum Destino {
    /// Impressora instalada no Windows, pelo nome que aparece em "Impressoras".
    Windows { nome: String },
    /// "IP" ou "IP:porta" (9100 se omitida).
    Rede { endereco: String },
    /// Porta serial, ex.: COM3.
    Serial { porta: String, baud: Option<u32> },
}

const TEMPO_CONEXAO: Duration = Duration::from_secs(4);
const TEMPO_ESCRITA: Duration = Duration::from_secs(10);

/// Bytes do pulso da gaveta: ESC @, ESC p m t1 t2 (t em unidades de 2 ms).
pub fn comando_gaveta(pino: u8, pulso_ms: u16) -> Vec<u8> {
    let m = if pino == 5 { 1 } else { 0 };
    let t1 = (pulso_ms / 2).clamp(1, 255) as u8;
    vec![0x1B, 0x40, 0x1B, 0x70, m, t1, 250]
}

pub fn enviar(destino: &Destino, titulo: &str, dados: &[u8]) -> Result<(), String> {
    if dados.is_empty() {
        return Err("Nada para imprimir".into());
    }
    match destino {
        Destino::Windows { nome } => enviar_windows(nome, titulo, dados),
        Destino::Rede { endereco } => enviar_rede(endereco, dados),
        Destino::Serial { porta, baud } => enviar_serial(porta, baud.unwrap_or(9600), dados),
    }
}

#[cfg(windows)]
fn enviar_windows(nome: &str, titulo: &str, dados: &[u8]) -> Result<(), String> {
    crate::spooler_windows::imprimir_raw(nome, titulo, dados)
}

#[cfg(not(windows))]
fn enviar_windows(nome: &str, _titulo: &str, _dados: &[u8]) -> Result<(), String> {
    Err(format!("Impressora do Windows \"{nome}\" só existe no Windows"))
}

fn com_porta_padrao(endereco: &str) -> String {
    let e = endereco.trim();
    // "[::1]:9100" ou "10.0.0.9:9100" já trazem a porta; IPv6 puro tem mais de um ":"
    if e.starts_with('[') || e.matches(':').count() == 1 {
        e.to_string()
    } else if e.contains(':') {
        format!("[{e}]:9100")
    } else {
        format!("{e}:9100")
    }
}

fn enviar_rede(endereco: &str, dados: &[u8]) -> Result<(), String> {
    let alvo = com_porta_padrao(endereco);
    let addr = alvo
        .to_socket_addrs()
        .map_err(|e| format!("Endereço da impressora inválido ({alvo}): {e}"))?
        .next()
        .ok_or_else(|| format!("Endereço da impressora inválido ({alvo})"))?;
    let mut s = TcpStream::connect_timeout(&addr, TEMPO_CONEXAO)
        .map_err(|e| format!("A impressora {alvo} não responde: {e}"))?;
    s.set_write_timeout(Some(TEMPO_ESCRITA)).ok();
    s.write_all(dados)
        .map_err(|e| format!("Falha ao enviar para {alvo}: {e}"))?;
    s.flush().ok();
    Ok(())
}

fn enviar_serial(porta: &str, baud: u32, dados: &[u8]) -> Result<(), String> {
    let mut p = serialport::new(porta, baud)
        .timeout(TEMPO_ESCRITA)
        .open()
        .map_err(|e| format!("Porta {porta} não abriu: {e}"))?;
    p.write_all(dados)
        .map_err(|e| format!("Falha ao enviar para {porta}: {e}"))?;
    p.flush().ok();
    Ok(())
}

/// Imprime bytes ESC/POS. Roda fora da thread da janela (E/S bloqueante).
#[tauri::command]
pub async fn imprimir_escpos(
    destino: Destino,
    dados: Vec<u8>,
    titulo: Option<String>,
) -> Result<(), String> {
    let titulo = titulo.unwrap_or_else(|| "Smoke House".into());
    tauri::async_runtime::spawn_blocking(move || enviar(&destino, &titulo, &dados))
        .await
        .map_err(|e| e.to_string())?
}

/// Pulso da gaveta ligada na impressora do cupom.
#[tauri::command]
pub async fn abrir_gaveta(
    destino: Destino,
    pino: Option<u8>,
    pulso_ms: Option<u16>,
) -> Result<(), String> {
    let dados = comando_gaveta(pino.unwrap_or(2), pulso_ms.unwrap_or(50));
    tauri::async_runtime::spawn_blocking(move || enviar(&destino, "Gaveta", &dados))
        .await
        .map_err(|e| e.to_string())?
}

/// Nomes das impressoras instaladas (tela de Equipamentos). Vazio fora do Windows.
#[tauri::command]
pub fn listar_impressoras() -> Vec<String> {
    #[cfg(windows)]
    {
        crate::spooler_windows::listar()
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn gaveta_pino_2_e_5() {
        assert_eq!(comando_gaveta(2, 50), vec![0x1B, 0x40, 0x1B, 0x70, 0, 25, 250]);
        assert_eq!(comando_gaveta(5, 100), vec![0x1B, 0x40, 0x1B, 0x70, 1, 50, 250]);
        assert_eq!(comando_gaveta(2, 0)[5], 1);
        assert_eq!(comando_gaveta(2, 9999)[5], 255);
    }

    #[test]
    fn destino_no_formato_do_front() {
        let w: Destino = serde_json::from_str(r#"{"tipo":"windows","nome":"ELGIN i9"}"#).unwrap();
        assert_eq!(w, Destino::Windows { nome: "ELGIN i9".into() });
        let r: Destino = serde_json::from_str(r#"{"tipo":"rede","endereco":"10.0.0.9"}"#).unwrap();
        assert_eq!(r, Destino::Rede { endereco: "10.0.0.9".into() });
        let s: Destino = serde_json::from_str(r#"{"tipo":"serial","porta":"COM3"}"#).unwrap();
        assert_eq!(s, Destino::Serial { porta: "COM3".into(), baud: None });
        assert!(serde_json::from_str::<Destino>(r#"{"tipo":"webusb","vendorId":1}"#).is_err());
    }

    #[test]
    fn porta_9100_quando_omitida() {
        assert_eq!(com_porta_padrao("10.0.0.9"), "10.0.0.9:9100");
        assert_eq!(com_porta_padrao("10.0.0.9:9101"), "10.0.0.9:9101");
        assert_eq!(com_porta_padrao("fe80::1"), "[fe80::1]:9100");
        assert_eq!(com_porta_padrao("[fe80::1]:9100"), "[fe80::1]:9100");
    }

    #[test]
    fn nada_para_imprimir() {
        assert!(enviar(&Destino::Rede { endereco: "127.0.0.1".into() }, "x", &[]).is_err());
    }
}
