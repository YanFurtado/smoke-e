import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* O07 · Agenda dos donos (/loja/donos/agenda). Pede loja.painel (ler e gravar compromissos pedem só ela). Sem login vai para o O01. */
const rota: RotaTela = {
  codigo: 'O07',
  app: 'loja',
  caminho: 'donos/agenda',
  titulo: 'Donos · Agenda',
  permissao: 'loja.painel',
  Componente: lazy(() => import('./Tela')),
}
export default rota
