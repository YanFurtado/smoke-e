import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// H21 Fornecedores (HOST › Cadastros).
const rota: RotaTela = {
  codigo: 'H21',
  app: 'host',
  caminho: 'fornecedores',
  titulo: 'Fornecedores',
  permissao: 'fornecedores.editar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
