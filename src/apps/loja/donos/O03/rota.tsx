import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* O03 · Financeiro dos donos (/loja/donos/financeiro). Pede loja.painel; sem login vai para o O01. */
const rota: RotaTela = {
  codigo: 'O03',
  app: 'loja',
  caminho: 'donos/financeiro',
  titulo: 'Donos · Financeiro',
  permissao: 'loja.painel',
  Componente: lazy(() => import('./Tela')),
}
export default rota
