import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'D16',
  app: 'caixa',
  caminho: 'davs', // /caixa/davs (aba DAVs emitidos da moldura)
  titulo: 'DAVs emitidos',
  permissao: 'venda.ver_emitidas',
  Componente: lazy(() => import('./Tela')),
}
export default rota
