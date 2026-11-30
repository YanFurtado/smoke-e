import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/*
  E02 · Escolha da loja, no índice da loja (/loja). Com uma loja já escolhida neste navegador, vai direto
  para o início dela; /loja?trocar=1 (a pílula "Comprando em" do topo) mostra a escolha mesmo assim.
*/
const rota: RotaTela = {
  codigo: 'E02',
  app: 'loja',
  caminho: '',
  titulo: 'Escolha da loja',
  Componente: lazy(() => import('./Tela')),
}
export default rota
