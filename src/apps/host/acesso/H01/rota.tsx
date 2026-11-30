import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Porta de entrada do HOST: sem permissão e fora da moldura (sem menu e sem exigir login).
const rota: RotaTela = {
  codigo: 'H01',
  app: 'host',
  caminho: 'entrar',
  titulo: 'Entrar',
  semMoldura: true,
  Componente: lazy(() => import('./Tela')),
}
export default rota
