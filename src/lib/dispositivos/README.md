# Dispositivos (`src/lib/dispositivos/`)

Dono: `pdv-dispositivos`. Impressora térmica 80 mm, gaveta, leitor de código de barras, app instalado e funcionamento offline. Importe sempre de `@/lib/dispositivos` (impressão, leitor, configuração) ou de `@/lib/dispositivos/offline` (fila, espelho, conexão).

## 1. Imprimir (D10, D22, H16, N03)

Monte um `Documento` uma vez; ele vira bytes ESC/POS (app instalado, WebUSB, Web Serial) ou página HTML de 80 mm (impressão do navegador), com as mesmas linhas.

```ts
import { criarDocumento, imprimir, configAtual, formatar } from '@/lib/dispositivos'

const doc = criarDocumento({ colunas: configAtual().colunas, titulo: 'Recibo 000123' })
  .centro().negrito().linha('SMOKE HOUSE TABACARIA').negrito(false)
  .linha('Loja PNZ · Petrolina-PE')
  .esquerda().separador()
  .colunas('Subtotal', formatar.valor(100))          // esquerda e direita na mesma linha
  .negrito().colunas('TOTAL', formatar.dinheiro(95)).negrito(false)
  .centro().qrcode(urlConsulta, { modulo: 4 })        // QR (NFC-e: correção M, o padrão)
  .codigoBarras('T000482')                            // CODE128 (ou { formato: 'EAN13' })
  .avancar(2).cortar()
  .documento()

const r = await imprimir(doc)                    // impressora do cupom
await imprimir(danfe, { papel: 'danfe' })        // impressora do DANFE (cai na do cupom se não houver)
await imprimir(doc, { vias: 2 })                 // corte entre as vias
// r = { saida: 'app' | 'navegador' | 'webusb' | 'webserial', aviso?: string }
```

Montador: `linha(texto)` (quebra por palavra; `\n` separa), `colunas(esq, dir)`, `separador(ch = '-')`, `esquerda() / centro() / direita()`, `negrito(bool)`, `tamanho(1 | 2)` (2 = dobro, metade das colunas), `normal()`, `codigoBarras(dados, { formato, altura, largura, legenda })`, `qrcode(dados, { modulo, correcao })`, `avancar(n)`, `cortar({ parcial })`. O `Documento` é JSON puro: dá para guardar e reimprimir.

- 48 colunas na bobina de 80 mm (fonte A). Use `configAtual().colunas` (há térmica de 42).
- Acentos: tabela PC850 por padrão (`codificacao` em `ConfigDispositivos`); o que não existe na tabela vira a letra sem acento. Cada caractere ocupa uma coluna (travessão vira hífen, reticências viram "...").
- Falha (impressora desligada, sem papel, nome errado) lança `ErroDispositivo` com mensagem para a tela. Ofereça "Imprimir de novo".
- Pré-visualização na tela: `<Bobina linhas={paraLinhasBobina(doc)} />` (componente do `src/ui`) mostra o mesmo que vai sair na térmica. `comoTexto(doc)` devolve as linhas como texto (teste).

**Datas:** passe a hora gravada pelo servidor (`formatar.dataHora(iso)`, fuso America/Recife). Os modelos nunca usam a hora do aparelho.

**Terminal certo:** imprima o terminal DA VENDA (`venda.terminal`), não o do aparelho que reimprime.

### Modelo pronto do cupom DAV (D10)

```ts
import { montarCupomDav, imprimir } from '@/lib/dispositivos'
await imprimir(montarCupomDav({ loja, numero, finalizadaEm, operador, terminal, cliente, itens, cancelados,
  subtotal, desconto, acrescimo, total, pagamentos, troco, observacao }))
```

Sai igual à bobina do FigCraft (teste em `modelos/cupom-dav.test.ts`). Comprovante de fechamento (D22), recibo (H16) e DANFE (N03) são montados por quem é dono da tela com o mesmo montador. `montarTesteImpressora()` é a página de teste para o botão de Equipamentos.

## 2. Gaveta: só no pagamento em dinheiro

Não existe botão nem função "abrir gaveta". A única entrada é:

```ts
import { abrirGavetaSeDinheiro } from '@/lib/dispositivos'
// logo que a RPC confirmar a venda, imprimindo ou não o cupom (Esc no D10 também abre)
const r = await abrirGavetaSeDinheiro(venda.pagamentos)   // [{ tipo: 'dinheiro', valor: 60 }, { tipo: 'pix', valor: 45 }]
// 'aberta' | 'sem_dinheiro' | 'sem_gaveta' | 'sem_suporte' (navegador sem impressora pareada)
```

`tipo` é o tipo da forma de pagamento (H17: Dinheiro, Crédito, Débito, PIX, Vale, Outro). Abre se houver Dinheiro com valor maior que zero.

## 3. Leitor de código de barras USB

```tsx
import { useLeitorCodigo, focarComTextoSelecionado } from '@/lib/dispositivos'

useLeitorCodigo(({ codigo, restoNoCampo }) => lancarPorCodigo(codigo, restoNoCampo), { ativo: !janelaAberta })

// depois de uma mensagem de erro (Esc): foco na busca com o texto selecionado
focarComTextoSelecionado(refBusca.current)   // a próxima leitura substitui o que estava escrito
```

- Leitura = rajada de 6+ caracteres com menos de 60 ms entre teclas, terminada em Enter (configurável: `intervaloMaxMs`, `tamanhoMin`, `terminadores`).
- Escuta a página toda, na captura: o Enter do leitor não chega à busca (não lança duas vezes). O código digitado pelo leitor sai do campo; o que estava antes ("2*") volta em `restoNoCampo`.
- `ignorar: (el) => boolean` deixa um campo tratar o próprio Enter. `DetectorLeitor` é a versão sem React.

## 4. App instalado e teclas

- `ehAppInstalado()`: true no app (Tauri). No app o F11 abre o menu; no navegador, o botão ☰.
- `bloquearAtalhosDoNavegador()`: chame uma vez na moldura do caixa. No app, cancela as ações do WebView2 em F1–F12, Ctrl+P/F/R… **depois** que os atalhos da tela rodaram (a tela recebe a tecla com `defaultPrevented === false`). No navegador não faz nada.
- Esqueleto do app em `desktop/` (ver `desktop/README.md`).

## 5. Configuração deste aparelho

```ts
import { carregarConfig, aplicarEquipamentosDaLoja, salvarConfig, terminalDoAparelho } from '@/lib/dispositivos'
await carregarConfig()                                   // na moldura, uma vez (app: arquivo; navegador: localStorage)
aplicarEquipamentosDaLoja(configuracoesDaLoja)           // linha de `configuracoes`: impressora_cupom, impressora_danfe, gaveta
await salvarConfig({ terminalId, impressoras: { cupom: { tipo: 'windows', nome: 'ELGIN i9' } } })
terminalDoAparelho()                                     // o app instalado abre direto neste terminal
```

Ordem de força: padrão < loja (HOST) < este aparelho. Texto de HOST › Equipamentos:

| Campo | Valores |
|---|---|
| `impressora_cupom`, `impressora_danfe` | `Nome no Windows` ou `windows:Nome` · `rede:192.168.0.50[:9100]` · `serial:COM3[@9600]` · `sistema` (diálogo do navegador) · vazio = diálogo do navegador |
| `gaveta` | `pino2` (padrão) · `pino5` · `nenhuma` |

No navegador: `parearImpressoraUsb()` (WebUSB) e `parearImpressoraSerial()` (Web Serial) abrem o seletor (precisam de clique) e devolvem o destino para `salvarConfig`. No Windows com driver do fabricante, WebUSB não abre a impressora: use o app ou Web Serial. `listarImpressorasDoWindows()` lista as impressoras no app.

## 6. Offline (`@/lib/dispositivos/offline`)

Regras (01-arquitetura.md): sem servidor o caixa vende só o que estava na frente no último sincronismo e não permite abrir ou fechar caixa, cancelar venda finalizada, troca, devolução, prazo e crédito do cliente.

```ts
import { useConexao, registrarVenda, useFilaVendas, podeOffline, motivoBloqueioOffline,
  salvarCatalogoFrente, lerCatalogoFrente, saldoFrenteOffline, acharPorCodigo } from '@/lib/dispositivos/offline'

const { online, texto } = useConexao()          // texto: 'Servidor conectado' | 'Sem conexão com o servidor' (rodapé)

if (!online && !podeOffline('troca')) avisar(motivoBloqueioOffline('troca'))

const r = await registrarVenda(
  { uuid_local, loja_id, terminal_id, caixa_id, tipo: 'dav', formas: ['dinheiro'], itens: [{ produto_id, quantidade }], payload },
  (envio) => rpc.registrarVendaOffline(envio), // envio = { uuid_local, origem_offline, criada_em_local, hora_servidor_estimada, payload }
)
// r.enviada === true → r.resultado é o retorno da RPC; false → ficou na fila e sobe sozinha

const fila = useFilaVendas({ online, enviar: (e) => rpc.registrarVendaOffline(e), aoEnviar: () => recarregarCaixa() })
```

**RPC pedida ao pdv-banco (ainda não existe):** `finalizar_venda` exige a venda aberta no servidor (`abrir_venda` + itens), o que não dá sem conexão. A fila precisa de `registrar_venda_offline(p_venda jsonb)`: cria e finaliza numa transação, idempotente por `uuid_local` (devolve a mesma venda com `duplicada = true`), com `origem_offline = true` aceitando a frente negativa, datas pelo `agora()` do servidor (guarda `criada_em_local` só como informação) e sem PRAZO, Crédito do cliente e Crédito de troca. Se já houver venda aberta com o mesmo `uuid_local` (passe o mesmo uuid em `abrir_venda(p_uuid_local)`), ela é finalizada com os itens do envio. O `enviar` recebe `origem_offline`: online pode seguir por `finalizar_venda`; na drenagem da fila, `registrar_venda_offline`.

- A venda entra na fila **antes** do envio e só sai quando o servidor confirma. Idempotente por `uuid_local`: mantenha o mesmo uuid enquanto a venda está na tela.
- Payload e itens ficam cifrados (AES-GCM, chave não extraível do aparelho). Os campos de controle (uuid, loja, terminal, situação) ficam claros.
- Venda com `prazo`, `credito_cliente` ou `credito_troca` em `formas` nunca entra na fila: sem servidor, `ErroSemServidor`.
- Erro de regra com o servidor respondendo: a venda não fica guardada e o erro volta para a tela. Venda feita offline e recusada depois fica `bloqueada` com o motivo (`reabilitarNaFila`, `descartarDaFila`, este último com senha do supervisor na tela).
- Espelho da frente: `salvarCatalogoFrente(lojaId, produtos)` sempre que o catálogo chegar; offline, `saldoFrenteOffline(produto, fila)` = frente do sincronismo menos o que está na fila. `acharPorCodigo` aceita cadastro sem zeros (6264 = 006264); inativo não aparece.
- `apagarCacheOffline()` ao sair da sessão (não apaga a fila).
- `estimarHoraServidor()`: hora do servidor pela última sonda (`agora()`), só para exibir ou registrar quando a venda offline aconteceu. O servidor grava a própria hora ao receber.

## 7. Testes

`npx vitest run src/lib/dispositivos`. A fila usa `fake-indexeddb` (dependência de desenvolvimento). Amostras visuais da bobina HTML: `src/lib/dispositivos/amostras/` (capturas em `tests/capturas/DV-02/`).
