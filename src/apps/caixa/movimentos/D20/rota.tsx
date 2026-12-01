import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Só para desenvolvimento, teste e captura: Sangria e Suprimento são janelas que o F11 (D11) abre por cima
// da venda (ver index.ts). Fora do `npm run dev` a rota volta para a Venda.
const rota: RotaTela = {
  codigo: 'D20',
  app: 'caixa',
  caminho: 'movimento',
  titulo: 'Sangria e suprimento',
  permissao: 'caixa.vender',
  Componente: lazy(() => import('./TelaTeste')),
}
export default rota
