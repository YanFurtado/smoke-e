import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// H02 Início: índice do HOST (/host).
const rota: RotaTela = {
  codigo: 'H02',
  app: 'host',
  caminho: '',
  titulo: 'Início',
  permissao: 'host.inicio',
  Componente: lazy(() => import('./Tela')),
}
export default rota
