import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/*
  O01 · Entrar no painel dos donos (/loja/donos). Sem permissão: é a porta de entrada. A moldura da loja só põe o
  contexto (sem topo e sem a pergunta de idade). Depois do login, as outras telas pedem loja.painel ou loja.pedidos.
*/
const rota: RotaTela = {
  codigo: 'O01',
  app: 'loja',
  caminho: 'donos',
  titulo: 'Painel dos donos · Entrar',
  Componente: lazy(() => import('./Tela')),
}
export default rota
