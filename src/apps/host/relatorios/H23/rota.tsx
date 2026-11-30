import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

const rota: RotaTela = {
  codigo: 'H23',
  app: 'host',
  caminho: 'relatorios',
  titulo: 'Relatórios',
  permissao: 'relatorios.ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
