//! Fila de impressão do Windows em modo RAW (winspool.drv).
//!
//! Com o driver do fabricante instalado (Elgin, Epson, Bematech), a térmica
//! aparece em "Impressoras" e aceita bytes ESC/POS crus com o tipo de dado
//! "RAW": o driver não redesenha nada, os bytes vão direto para a impressora.
//!
//! Declaração própria das funções (sem a crate `windows`) para não depender da
//! versão que o Tauri usa por dentro.

use std::ffi::c_void;
use std::ptr;

type Handle = *mut c_void;

#[repr(C)]
struct DocInfo1W {
    p_doc_name: *const u16,
    p_output_file: *const u16,
    p_datatype: *const u16,
}

#[repr(C)]
struct PrinterInfo4W {
    p_printer_name: *mut u16,
    p_server_name: *mut u16,
    attributes: u32,
}

const PRINTER_ENUM_LOCAL: u32 = 0x0000_0002;
const PRINTER_ENUM_CONNECTIONS: u32 = 0x0000_0004;

#[link(name = "winspool")]
extern "system" {
    fn OpenPrinterW(p_printer_name: *const u16, ph_printer: *mut Handle, p_default: *const c_void) -> i32;
    fn ClosePrinter(h_printer: Handle) -> i32;
    fn StartDocPrinterW(h_printer: Handle, level: u32, p_doc_info: *const DocInfo1W) -> u32;
    fn EndDocPrinter(h_printer: Handle) -> i32;
    fn StartPagePrinter(h_printer: Handle) -> i32;
    fn EndPagePrinter(h_printer: Handle) -> i32;
    fn WritePrinter(h_printer: Handle, p_buf: *const c_void, cb_buf: u32, pc_written: *mut u32) -> i32;
    fn EnumPrintersW(
        flags: u32,
        name: *const u16,
        level: u32,
        p_printer_enum: *mut u8,
        cb_buf: u32,
        pcb_needed: *mut u32,
        pc_returned: *mut u32,
    ) -> i32;
}

#[link(name = "kernel32")]
extern "system" {
    fn GetLastError() -> u32;
}

fn largo(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe fn de_largo(p: *const u16) -> Option<String> {
    if p.is_null() {
        return None;
    }
    let mut n = 0usize;
    while *p.add(n) != 0 {
        n += 1;
    }
    Some(String::from_utf16_lossy(std::slice::from_raw_parts(p, n)))
}

/// Fecha a impressora ao sair do escopo, mesmo em erro.
struct Aberta(Handle);
impl Drop for Aberta {
    fn drop(&mut self) {
        unsafe {
            ClosePrinter(self.0);
        }
    }
}

pub fn imprimir_raw(nome: &str, titulo: &str, dados: &[u8]) -> Result<(), String> {
    let nome_w = largo(nome);
    let titulo_w = largo(titulo);
    let raw_w = largo("RAW");
    unsafe {
        let mut h: Handle = ptr::null_mut();
        if OpenPrinterW(nome_w.as_ptr(), &mut h, ptr::null()) == 0 {
            return Err(format!(
                "Impressora \"{nome}\" não encontrada no Windows (erro {})",
                GetLastError()
            ));
        }
        let impressora = Aberta(h);
        let doc = DocInfo1W {
            p_doc_name: titulo_w.as_ptr(),
            p_output_file: ptr::null(),
            p_datatype: raw_w.as_ptr(),
        };
        if StartDocPrinterW(impressora.0, 1, &doc) == 0 {
            return Err(format!("A impressora \"{nome}\" recusou o trabalho (erro {})", GetLastError()));
        }
        if StartPagePrinter(impressora.0) == 0 {
            let erro = GetLastError();
            EndDocPrinter(impressora.0);
            return Err(format!("A impressora \"{nome}\" recusou a página (erro {erro})"));
        }
        let mut escritos: u32 = 0;
        let ok = WritePrinter(
            impressora.0,
            dados.as_ptr() as *const c_void,
            dados.len() as u32,
            &mut escritos,
        );
        let erro = GetLastError();
        EndPagePrinter(impressora.0);
        EndDocPrinter(impressora.0);
        if ok == 0 || escritos as usize != dados.len() {
            return Err(format!(
                "Falha ao enviar para \"{nome}\" ({escritos} de {} bytes, erro {erro})",
                dados.len()
            ));
        }
        Ok(())
    }
}

pub fn listar() -> Vec<String> {
    let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
    unsafe {
        let mut precisa: u32 = 0;
        let mut quantas: u32 = 0;
        EnumPrintersW(flags, ptr::null(), 4, ptr::null_mut(), 0, &mut precisa, &mut quantas);
        if precisa == 0 {
            return Vec::new();
        }
        // buffer de u64 para ficar alinhado aos ponteiros de PRINTER_INFO_4W
        let mut buf = vec![0u64; (precisa as usize + 7) / 8];
        if EnumPrintersW(
            flags,
            ptr::null(),
            4,
            buf.as_mut_ptr() as *mut u8,
            (buf.len() * 8) as u32,
            &mut precisa,
            &mut quantas,
        ) == 0
        {
            return Vec::new();
        }
        let infos = std::slice::from_raw_parts(buf.as_ptr() as *const PrinterInfo4W, quantas as usize);
        infos.iter().filter_map(|i| de_largo(i.p_printer_name)).collect()
    }
}
