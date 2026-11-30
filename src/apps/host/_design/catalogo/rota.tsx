import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Catálogo vivo dos componentes do PDV (DS-02). Dono: pdv-design. Abre em /host/catalogo.
const rota: RotaTela = {
  codigo: 'DS-02',
  app: 'host',
  caminho: 'catalogo',
  titulo: 'Catálogo de componentes',
  Componente: lazy(() => import('./Catalogo')),
}
export default rota
