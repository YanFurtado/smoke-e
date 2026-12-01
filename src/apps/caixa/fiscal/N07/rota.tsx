import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Só para desenvolvimento, teste e captura: a N07 é uma janela que a venda do Cupom fiscal abre (ver index.ts).
const rota: RotaTela = {
  codigo: 'N07',
  app: 'caixa',
  caminho: 'nfce/rejeicao',
  titulo: 'Rejeição da SEFAZ',
  permissao: 'nfce.vender',
  Componente: lazy(() => import('./TelaTeste')),
}
export default rota
