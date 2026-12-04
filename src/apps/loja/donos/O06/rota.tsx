import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* O06 · Equipe dos donos (/loja/donos/equipe). Pede loja.painel; gravar pede loja.equipe (a tela esconde os botões, o banco barra). Sem login vai para o O01. */
const rota: RotaTela = {
  codigo: 'O06',
  app: 'loja',
  caminho: 'donos/equipe',
  titulo: 'Donos · Equipe',
  permissao: 'loja.painel',
  Componente: lazy(() => import('./Tela')),
}
export default rota
