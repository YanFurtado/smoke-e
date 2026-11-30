import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Só para desenvolvimento, teste e captura: a busca é uma janela que a tela de venda (D04) abre.
// Fora do `npm run dev` a rota volta para a Venda.
const rota: RotaTela = {
  codigo: 'D03',
  app: 'caixa',
  caminho: 'busca',
  titulo: 'Busca de produto',
  permissao: 'caixa.vender',
  Componente: lazy(() => import('./TelaTeste')),
}
export default rota
