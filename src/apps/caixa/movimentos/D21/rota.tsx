import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Só para desenvolvimento, teste e captura: Crédito do cliente é uma janela que o F11 (D11) abre por cima da
// venda (ver index.ts). Fora do `npm run dev` a rota volta para a Venda.
const rota: RotaTela = {
  codigo: 'D21',
  app: 'caixa',
  caminho: 'credito',
  titulo: 'Crédito do cliente no caixa',
  permissao: 'caixa.vender',
  Componente: lazy(() => import('./TelaTeste')),
}
export default rota
