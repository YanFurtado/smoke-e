import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/* C02 · Início da área do colaborador, em /loja/colaborador/inicio. A guarda de sessão é a da Casca (leva à C01). */
const rota: RotaTela = {
  codigo: 'C02',
  app: 'loja',
  caminho: 'colaborador/inicio',
  titulo: 'Início · Área do colaborador',
  Componente: lazy(() => import('./Tela')),
}
export default rota
