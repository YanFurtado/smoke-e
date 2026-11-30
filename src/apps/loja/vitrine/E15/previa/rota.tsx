import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* Só para teste e captura do E15: /loja/previa/E15/<sigla> mostra a faixa do colaborador gravada. */
const rota: RotaTela = {
  codigo: 'E15-previa',
  app: 'loja',
  caminho: 'previa/E15/:sigla',
  titulo: 'Link do colaborador (prévia da faixa)',
  Componente: lazy(() => import('./Previa')),
}
export default rota
