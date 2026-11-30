// Sem janela de console no Windows (só no build de produção).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    smoke_house_gestao_lib::run()
}
