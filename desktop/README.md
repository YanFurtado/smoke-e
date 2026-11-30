# App instalado (Tauri 2, Windows)

Empacota a mesma interface do navegador (build do Vite na raiz do repositório) num app de Windows e acrescenta o que o navegador não alcança:

| O quê | Onde |
|---|---|
| Impressão ESC/POS direta na térmica: fila do Windows em RAW, rede (porta 9100) ou porta COM | `src-tauri/src/impressora.rs`, `src-tauri/src/spooler_windows.rs` |
| Pulso da gaveta ligada na impressora do cupom | `abrir_gaveta` em `impressora.rs` (a regra "só no pagamento em dinheiro" fica no front, em `abrirGavetaSeDinheiro`) |
| Configuração deste aparelho (terminal, impressoras, gaveta) em `%APPDATA%\br.com.smokehouse.gestao\dispositivos.json` | `src-tauri/src/config_local.rs` |
| Janela abrindo direto em `/caixa`; F11 chega à página e abre o menu (não há tela cheia) | `tauri.conf.json`; no front, `bloquearAtalhosDoNavegador()` cancela F5, F3, F7, Ctrl+P etc. do WebView2 sem tirar a tecla da tela |
| Interface carregada do disco: abre sem servidor (offline) | `frontendDist` = `../../dist` |

Comandos chamados pelo front (`src/lib/dispositivos/saida/app.ts` e `config.ts`):

| Comando | Argumentos (JS) | Retorno |
|---|---|---|
| `imprimir_escpos` | `{ destino, dados: number[], titulo? }` | — ou erro em texto |
| `abrir_gaveta` | `{ destino, pino?: 2 \| 5, pulsoMs? }` | — ou erro em texto |
| `listar_impressoras` | — | `string[]` (vazio fora do Windows) |
| `ler_config_local` | — | objeto ou `null` |
| `salvar_config_local` | `{ config }` | — |
| `info_app` | — | `{ versao, plataforma }` |

`destino` = `{ tipo: 'windows', nome }` · `{ tipo: 'rede', endereco }` · `{ tipo: 'serial', porta, baud? }`.

## Situação: escrito, NÃO compilado

No Mac de desenvolvimento não há Rust e o pedido foi não instalar toolchain de sistema. Nada aqui foi compilado nem executado. O front que o app chama foi testado no Vitest com a ponte do Tauri simulada (`src/lib/dispositivos/impressora.test.ts`).

## O que falta para compilar (numa máquina Windows 10/11)

1. **Rust** (rustup, toolchain `stable-x86_64-pc-windows-msvc`) e **Visual Studio Build Tools** com "Desenvolvimento para desktop com C++" (traz o `winspool.lib` do Windows SDK, usado em `spooler_windows.rs`).
2. **WebView2**: já vem no Windows 10/11 atualizado. O instalador NSIS baixa se faltar.
3. Node 20+ e as dependências do front na raiz: `npm ci` (na raiz).
4. CLI do Tauri: `cd desktop && npm install` (instala `@tauri-apps/cli` 2.x).
5. Rodar:
   - desenvolvimento: `cd desktop && npm run dev` (sobe o Vite da raiz na porta 1420 e abre a janela);
   - instalador: `cd desktop && npm run build` → `desktop/src-tauri/target/release/bundle/nsis/*.exe`;
   - testes do Rust: `npm run build` na raiz antes (o `generate_context!` exige a pasta `dist`), depois `cd desktop && npm run testar-rust`.
6. `.env.local` na raiz com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` antes do build (o Vite grava os dois no pacote).

## Pontos para conferir na primeira compilação

- `beforeDevCommand.cwd` / `beforeBuildCommand.cwd` = `".."`: o Tauri resolve a partir da pasta do `package.json` de onde a CLI roda (`desktop/`), então `..` é a raiz. Se a versão da CLI resolver a partir de `src-tauri/`, troque para `"../.."`, ou rode `npm run dev -- --port 1420` na raiz e apague o `beforeDevCommand`.
- `frontendDist` = `"../../dist"` é relativo a `src-tauri/`.
- `serialport` 4.x com `default-features = false` (sem libudev; não faz falta no Windows).
- Rotas do React: a janela abre `/caixa`; o Tauri 2 devolve o `index.html` para caminhos que não são arquivo. Se aparecer página em branco ao recarregar numa rota interna, conferir isso primeiro.
- CSP em `tauri.conf.json` libera `https:` e `wss:` no `connect-src` porque a URL do Supabase vem do `.env`. Dá para fechar no domínio da VPS quando ele estiver fixo.
- `identifier` (`br.com.smokehouse.gestao`) é provisório: troque pelo domínio da Smoke House antes do primeiro instalador (mudar depois troca a pasta de configuração do aparelho).
- Assinatura do instalador (certificado de código) não está configurada: o Windows vai mostrar o aviso do SmartScreen.

## Impressora no Windows

Instale o driver do fabricante (Elgin i9, Epson TM-T20, Bematech MP-4200 TH). A impressora aparece em "Impressoras e scanners" com um nome; esse nome vai em HOST › Configurações › Equipamentos (`ELGIN i9` ou `windows:ELGIN i9`) ou na configuração deste aparelho. Impressora de rede: `rede:192.168.0.50`. Porta COM: `serial:COM3@9600`.

A gaveta é ligada no conector RJ-11 da impressora do cupom; o pulso vai pela mesma impressora (pino 2 na maioria; `pino5` em Equipamentos se a gaveta não abrir).

## Ícones

`src-tauri/icons/` foi gerado a partir de `pdv/design/figcraft/gerador/marca/logo-verde.png` (fundo papel do cupom, raio 22%). O `.ico` tem entradas PNG de 16 a 256 px. Para refazer com a CLI: `npx tauri icon caminho/do/logo-1024.png`.
