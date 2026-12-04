// D20 · Sangria e Suprimento (dono: pdv-caixa). O F11 (D11, pdv-venda) abre as janelas daqui:
//
//   import { JanelaSangria, JanelaSuprimento } from '@/apps/caixa/movimentos/D20'
//   <JanelaSangria aberta={acao === 'sangria'} aoFechar={() => setAcao(null)} aoConcluir={(id, valor) => …} />
//   <JanelaSuprimento aberta={acao === 'suprimento'} aoFechar={() => setAcao(null)} />
//   (ou <JanelaMovimento tipo="sangria" | "suprimento" … />)
//
// A janela acha sozinha o caixa aberto do terminal (useSituacaoCaixa do D01) e o dinheiro na gaveta.
// Com o caixa fechado ela mostra "Caixa fechado" e não deixa confirmar (o banco também recusa).
// Sem a permissão, pede a senha do supervisor (D09) e repete com o token. A sangria escolhe o destino: Conta do
// banco ou Pagamento a fornecedor (D20b, em ../D20b), que dá baixa na conta a pagar na mesma transação.
export { JanelaMovimento, JanelaSangria, JanelaSuprimento, type JanelaMovimentoProps } from './JanelaMovimento'
export type { TipoMovimento } from './banco'
