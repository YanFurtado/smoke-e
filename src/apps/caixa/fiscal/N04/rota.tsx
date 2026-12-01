import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'N04',
  app: 'caixa',
  caminho: 'nfce/notas', // /caixa/nfce/notas (aba "Notas emitidas" do Cupom fiscal)
  titulo: 'Notas emitidas',
  permissao: 'nfce.vender',
  Componente: lazy(() => import('./Tela')),
}
export default rota
