// D13 · Identificar cliente (F1). A venda (D04, N01) e Formas de pagamento abrem esta janela pela tecla F1:
//
//   <IdentificarCliente
//     aberta={f1}
//     clienteAtual={venda.cliente}                        // troca "Vender sem cliente" por "Tirar cliente da venda"
//     aoEscolher={async (c) => { await definirClienteVenda({ p_venda_id, p_cliente_id: c?.id ?? null }); fechar() }}
//     aoFechar={fechar}                                   // Esc ou ×
//     aoCadastrar={(texto) => abrirCadastroRapido(texto)} // F2: o D14 recebe o que foi digitado
//     aoVerHistorico={(c) => abrirHistorico(c.id)}        // F4 (D15), opcional
//   />
//
// Se aoEscolher lançar ErroRpc, a mensagem aparece na janela e ela fica aberta.
export { IdentificarCliente, type ClienteEscolhido, type IdentificarClienteProps } from './IdentificarCliente'
