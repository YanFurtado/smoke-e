import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// H17 Formas de pagamento (HOST › Cadastros).
const rota: RotaTela = {
  codigo: 'H17',
  app: 'host',
  caminho: 'formas-de-pagamento',
  titulo: 'Formas de pagamento',
  permissao: 'config.formas_pagamento',
  Componente: lazy(() => import('./Tela')),
}
export default rota
