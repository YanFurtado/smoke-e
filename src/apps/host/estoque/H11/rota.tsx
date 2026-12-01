import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/estoque/rastrear?produto=<id>[&local=frente|fundo][&de=AAAA-MM-DD&ate=AAAA-MM-DD][&filtro=frente|fundo].
// Aberta pelo cadastro do produto (H08, "Ver tudo o que movimentou o estoque"). O banco exige estoque.rastrear.
const rota: RotaTela = {
  codigo: 'H11',
  app: 'host',
  caminho: 'estoque/rastrear',
  titulo: 'Rastrear produto',
  permissao: 'estoque.rastrear',
  Componente: lazy(() => import('./Tela')),
}
export default rota
