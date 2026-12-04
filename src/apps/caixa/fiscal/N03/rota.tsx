import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /caixa/nfce/danfe?nfce=<id>: o DANFE da nota na tela e na impressora. A N04 abre a mesma tela por dentro (reimprimir) e a N02 imprime
// pelo encaixe (index.ts); o endereço serve para abrir direto e para as capturas.
const rota: RotaTela = {
  codigo: 'N03',
  app: 'caixa',
  caminho: 'nfce/danfe',
  titulo: 'DANFE NFC-e',
  permissao: 'venda.ver_emitidas',
  Componente: lazy(() => import('./Tela')),
}
export default rota
