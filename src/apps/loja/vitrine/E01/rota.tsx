import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/*
  E01 · Confirmação de idade. A moldura mostra esta tela no lugar de qualquer tela da vitrine enquanto o
  18+ não for confirmado (a URL não muda). A rota própria (/loja/idade) serve para link direto, teste e captura.
*/
const rota: RotaTela = {
  codigo: 'E01',
  app: 'loja',
  caminho: 'idade',
  titulo: 'Confirmação de idade',
  Componente: lazy(() => import('./Tela')),
}
export default rota
