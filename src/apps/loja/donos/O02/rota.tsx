import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* O02 · Visão geral dos donos (/loja/donos/visao-geral). Pede loja.painel; sem login vai para o O01. */
const rota: RotaTela = {
  codigo: 'O02',
  app: 'loja',
  caminho: 'donos/visao-geral',
  titulo: 'Donos · Visão geral',
  permissao: 'loja.painel',
  Componente: lazy(() => import('./Tela')),
}
export default rota
