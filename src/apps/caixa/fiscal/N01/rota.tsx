import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /caixa/nfce: a venda no Cupom fiscal. É a D04 em modo NFC-e (o modo vem do endereço), só para quem tem nfce.vender.
const rota: RotaTela = {
  codigo: 'N01',
  app: 'caixa',
  caminho: 'nfce',
  titulo: 'Venda no cupom fiscal',
  permissao: 'nfce.vender',
  Componente: lazy(() => import('./Tela')),
}
export default rota
