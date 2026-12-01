import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'D22',
  app: 'caixa',
  caminho: 'fechamento', // /caixa/fechamento (aba Fechamento de caixa do DAV; o caixa só fecha aqui)
  titulo: 'Fechamento de caixa',
  permissao: 'caixa.fechar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
