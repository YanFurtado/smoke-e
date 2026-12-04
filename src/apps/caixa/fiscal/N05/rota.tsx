import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /caixa/nfce/contingencia: a fila de contingência pelo endereço (a N04 abre por "Transmitir agora" e pelo aviso de prazo; a N02 abre a janela).
const rota: RotaTela = {
  codigo: 'N05',
  app: 'caixa',
  caminho: 'nfce/contingencia',
  titulo: 'Fila de contingência',
  permissao: 'venda.ver_emitidas',
  Componente: lazy(() => import('./Tela')),
}
export default rota
