// D21 · Crédito do cliente no caixa (dono: pdv-caixa). O F11 (D11, item "Crédito do cliente") abre a janela:
//
//   import { JanelaCreditoCliente } from '@/apps/caixa/movimentos/D21'
//   <JanelaCreditoCliente aberta={acao === 'credito_cliente'} aoFechar={() => setAcao(null)}
//     clienteInicial={venda.cliente}                       // se a venda já tem cliente (F1), vem preenchido
//     aoConcluir={(movimentoId, cliente, valor) => …} />
//
// A janela acha o caixa aberto do terminal (useSituacaoCaixa do D01). Sem cliente, abre o Identificar
// cliente (D13) na hora; F1 troca o cliente e F2 dentro dele cadastra (D14). Quem não tem
// caixa.credito_cliente digita a senha do administrador na própria janela (autorizar + token).
// Com o caixa fechado mostra "Caixa fechado" e não deixa lançar.
export { JanelaCreditoCliente, type JanelaCreditoClienteProps, type ClienteDoCredito } from './JanelaCreditoCliente'
