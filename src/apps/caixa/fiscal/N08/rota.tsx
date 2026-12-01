import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Só para desenvolvimento, teste e captura: a N08 é uma janela que abre por cima das Notas emitidas, do Cupom fiscal
// e do menu ⋯ dos DAVs emitidos (ver index.ts).
const rota: RotaTela = {
  codigo: 'N08',
  app: 'caixa',
  caminho: 'nfce/importar',
  titulo: 'Importar DAV no NFC-e',
  permissao: 'nfce.vender',
  Componente: lazy(() => import('./TelaTeste')),
}
export default rota
