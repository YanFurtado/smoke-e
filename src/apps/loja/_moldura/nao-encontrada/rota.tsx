import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/*
  Qualquer endereço da loja que nenhuma tela atende. Com a sigla de uma loja (/loja/pnz/xyz) aparece com o
  topo e o rodapé; sem loja válida a moldura manda para a E02. É a rota de menor prioridade ('*'), então
  nunca ganha de uma tela de verdade.
*/
const rota: RotaTela = {
  codigo: 'LOJA-404',
  app: 'loja',
  caminho: '*',
  titulo: 'Página não encontrada',
  Componente: lazy(() => import('./Tela')),
}
export default rota
