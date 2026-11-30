import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Catálogo vivo da base da Loja (DS-02). Dono: pdv-design. Abre em /loja/catalogo.
const rota: RotaTela = {
  codigo: 'DS-02-loja',
  app: 'loja',
  caminho: 'catalogo',
  titulo: 'Catálogo de componentes da loja',
  semMoldura: true,
  Componente: lazy(() => import('./Catalogo')),
}
export default rota
