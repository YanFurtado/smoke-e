import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/estoque/transferencias?de=AAAA-MM-DD&ate=AAAA-MM-DD (aba Transferências do Estoque; abre no dia de hoje).
const rota: RotaTela = {
  codigo: 'H10',
  app: 'host',
  caminho: 'estoque/transferencias',
  titulo: 'Transferências',
  permissao: 'estoque.ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
