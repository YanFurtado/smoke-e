import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* O08 · Ajustes dos donos (/loja/donos/ajustes). Pede loja.painel (ler e gravar as regras da loja pedem só ela e a loja visível). Sem login vai para o O01. */
const rota: RotaTela = {
  codigo: 'O08',
  app: 'loja',
  caminho: 'donos/ajustes',
  titulo: 'Donos · Ajustes',
  permissao: 'loja.painel',
  Componente: lazy(() => import('./Tela')),
}
export default rota
