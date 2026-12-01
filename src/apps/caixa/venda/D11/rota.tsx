import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Só para desenvolvimento, teste e captura: o menu é uma janela que a tela de venda abre pelo F11 ou pelo ☰.
// Fora do `npm run dev` a rota volta para a Venda.
const rota: RotaTela = {
  codigo: 'D11',
  app: 'caixa',
  caminho: 'menu',
  titulo: 'Menu principal',
  permissao: 'caixa.vender',
  Componente: lazy(() => import('./TelaTeste')),
}
export default rota
