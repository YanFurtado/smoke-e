import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Sem permissão: é a porta de entrada do HOST (a moldura mostra esta tela sem menu e sem exigir login).
const rota: RotaTela = {
  codigo: 'H01',
  app: 'host',
  caminho: 'entrar',
  titulo: 'Entrar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
