import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Só para desenvolvimento, teste e captura: a N02 é uma janela que a venda do Cupom fiscal abre (ver index.ts).
const rota: RotaTela = {
  codigo: 'N02',
  app: 'caixa',
  caminho: 'nfce/emitindo',
  titulo: 'Emitindo e autorizada',
  permissao: 'nfce.vender',
  Componente: lazy(() => import('./TelaTeste')),
}
export default rota
