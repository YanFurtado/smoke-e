// D01 · Abrir caixa (dono: pdv-caixa). O que as outras telas do caixa usam daqui:
//
//   import { useSituacaoCaixa, JanelaAbrirCaixa } from '@/apps/caixa/movimentos/D01'
//
//   const { situacao, info, caixa, ultimoFechado, recarregar } = useSituacaoCaixa()
//     'aberto'       → D02 (venda)            caixa = { id, aberto_em, usuario_nome, fundo_troco … }
//     'fechado'      → D23 (Caixa fechado)    ultimoFechado = { usuarioNome, fechadoEm, automatico … }
//     'sem_caixa'    → D01 (o terminal nunca teve caixa: abre direto o Abrir caixa)
//     'sem_terminal' → aparelho sem terminal: não vende nem abre caixa
//     'carregando' | 'erro'
//   Estado único por terminal (todas as telas veem a mesma coisa), tempo real da tabela caixas,
//   releitura ao voltar a aba e a cada 30 s. recarregarSituacaoCaixa(terminalId) fora de componente.
//
//   <JanelaAbrirCaixa aberta aoFechar={…} aoAbrir={(caixaId) => …} />   a janela sozinha, por cima de qualquer tela
//   caminhoDaTela('D01') = /caixa/abrir                                    a tela inteira (janela sobre CAIXA FECHADO)
export { useSituacaoCaixa, recarregarSituacaoCaixa, type SituacaoCaixa, type EstadoCaixa, type UsoSituacaoCaixa } from './situacao'
export { JanelaAbrirCaixa, type JanelaAbrirCaixaProps } from './JanelaAbrirCaixa'
export type { CaixaFechado, TerminalInfo } from './banco'
