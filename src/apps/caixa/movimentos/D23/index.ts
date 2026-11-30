// D23 · Caixa fechado (dono: pdv-caixa). Para a moldura do caixa mostrar no lugar da venda quando
// useSituacaoCaixa() (do D01) diz 'fechado':
//
//   import { CaixaFechado } from '@/apps/caixa/movimentos/D23'
//   situacao === 'fechado' ? <CaixaFechado /> : <Outlet />
//
// Ou navegar até caminhoDaTela('D23') = /caixa/fechado. O botão Abrir caixa leva ao D01 (/caixa/abrir).
export { default as CaixaFechado } from './Tela'
