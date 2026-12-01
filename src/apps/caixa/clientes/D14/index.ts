// D14 · Cadastro rápido (F2). Aberto pelo F2 do F1 (D13) ou pela venda:
//
//   <CadastroRapido
//     aberta={f2}
//     textoInicial={textoDaBuscaDoF1}                    // CPF/CNPJ, telefone ou nome já no campo certo
//     aoSalvar={async (c) => { await definirClienteVenda({ p_venda_id, p_cliente_id: c.id }); fechar() }}
//     aoFechar={fechar}                                  // Esc ou ×, sem gravar
//   />
//
// A janela grava com cadastrar_cliente (loja da sessão). Se aoSalvar lançar ErroRpc, a mensagem aparece na
// janela e Enter tenta usar o mesmo cliente de novo, sem cadastrar outra vez.
export { CadastroRapido, type CadastroRapidoProps, type ClienteCadastrado } from './CadastroRapido'
