//! Configuração deste aparelho: `dispositivos.json` na pasta de configuração do app
//! (no Windows, %APPDATA%\br.com.smokehouse.gestao\dispositivos.json).
//!
//! O conteúdo é o `ConfigDispositivos` do front (src/lib/dispositivos/config.ts):
//! terminal deste aparelho, impressoras do cupom e do DANFE, gaveta, colunas.
//! Aqui ele é guardado como JSON opaco: quem conhece o formato é o front.

use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const ARQUIVO: &str = "dispositivos.json";

fn caminho(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|d| d.join(ARQUIVO))
        .map_err(|e| format!("Pasta de configuração do app indisponível: {e}"))
}

/// `null` quando o aparelho ainda não foi configurado.
#[tauri::command]
pub fn ler_config_local(app: AppHandle) -> Result<serde_json::Value, String> {
    let arquivo = caminho(&app)?;
    match std::fs::read_to_string(&arquivo) {
        Ok(texto) => serde_json::from_str(&texto)
            .map_err(|e| format!("{} com formato inválido: {e}", arquivo.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(serde_json::Value::Null),
        Err(e) => Err(format!("Não foi possível ler {}: {e}", arquivo.display())),
    }
}

/// Grava em arquivo temporário e troca, para não deixar meio arquivo se o PC desligar.
#[tauri::command]
pub fn salvar_config_local(app: AppHandle, config: serde_json::Value) -> Result<(), String> {
    if !config.is_object() {
        return Err("Configuração inválida".into());
    }
    let arquivo = caminho(&app)?;
    if let Some(pasta) = arquivo.parent() {
        std::fs::create_dir_all(pasta).map_err(|e| format!("Não foi possível criar {}: {e}", pasta.display()))?;
    }
    let temporario = arquivo.with_extension("json.tmp");
    let texto = serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?;
    std::fs::write(&temporario, texto).map_err(|e| format!("Não foi possível gravar {}: {e}", temporario.display()))?;
    std::fs::rename(&temporario, &arquivo).map_err(|e| format!("Não foi possível gravar {}: {e}", arquivo.display()))?;
    Ok(())
}
