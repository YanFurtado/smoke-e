import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/estoque (Frente de loja) e /host/estoque?local=fundo (Fundo de loja). Item Estoque do menu.
const rota: RotaTela = {
  codigo: 'H06',
  app: 'host',
  caminho: 'estoque',
  titulo: 'Estoque',
  permissao: 'estoque.ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
