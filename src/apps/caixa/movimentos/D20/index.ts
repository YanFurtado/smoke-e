// D20 · Sangria e Suprimento (dono: pdv-caixa). O F11 (D11, pdv-venda) abre as janelas daqui:
//
//   import { JanelaSangria, JanelaSuprimento } from '@/apps/caixa/movimentos/D20'
//   <JanelaSangria aberta={acao === 'sangria'} aoFechar={() => setAcao(null)} aoConcluir={(id, valor) => …} />
//   <JanelaSuprimento aberta={acao === 'suprimento'} aoFechar={() => setAcao(null)} />
//   (ou <JanelaMovimento tipo="sangria" | "suprimento" … />)
//
// A janela acha sozinha o caixa aberto do terminal (useSituacaoCaixa do D01) e o dinheiro na gaveta.
// Com o caixa fechado ela mostra "Caixa fechado" e não deixa confirmar (o banco também recusa).
// Sem a permissão, pede a senha do supervisor (D09) e repete com o token. Sangria para pagar fornecedor
// (D20b) fica para a Onda 2: aqui o destino é sempre Conta do banco.
export { JanelaMovimento, JanelaSangria, JanelaSuprimento, type JanelaMovimentoProps } from './JanelaMovimento'
export type { TipoMovimento } from './banco'
