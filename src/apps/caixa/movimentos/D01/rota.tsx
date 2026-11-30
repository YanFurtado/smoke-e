import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'D01',
  app: 'caixa',
  caminho: 'abrir', // /caixa/abrir
  titulo: 'Abrir caixa',
  permissao: 'caixa.abrir',
  Componente: lazy(() => import('./Tela')),
}
export default rota
