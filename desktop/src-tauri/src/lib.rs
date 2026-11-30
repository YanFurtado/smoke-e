//! Smoke House Gestão, app instalado (Windows).
//!
//! Empacota a mesma interface do navegador (o build do Vite na raiz do
//! repositório) e acrescenta o que o navegador não alcança:
//! - impressão ESC/POS direta na térmica (fila do Windows em RAW, rede 9100 ou COM);
//! - pulso da gaveta ligada na impressora;
//! - arquivo de configuração deste aparelho (terminal, impressoras, gaveta).
//!
//! A janela abre direto em /caixa; o terminal vem de `dispositivos.json`
//! (ver config_local.rs). Não há atalho de tela cheia: o F11 chega à página e
//! abre o menu do caixa.

mod config_local;
mod impressora;
#[cfg(windows)]
mod spooler_windows;

use serde::Serialize;

#[derive(Serialize)]
struct InfoApp {
    versao: String,
    plataforma: &'static str,
}

#[tauri::command]
fn info_app(app: tauri::AppHandle) -> InfoApp {
    InfoApp {
        versao: app.package_info().version.to_string(),
        plataforma: std::env::consts::OS,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            impressora::imprimir_escpos,
            impressora::abrir_gaveta,
            impressora::listar_impressoras,
            config_local::ler_config_local,
            config_local::salvar_config_local,
            info_app,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Smoke House Gestão");
}
