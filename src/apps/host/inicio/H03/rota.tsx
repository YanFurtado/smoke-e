import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// H03 Caixas (RT-01): /host/caixas. Só leitura: caixas do dia e os abertos, conferência por forma,
// comprovante (abre direto a impressão) e desfazer divergência no mesmo dia.
const rota: RotaTela = {
  codigo: 'H03',
  app: 'host',
  caminho: 'caixas',
  titulo: 'Caixas',
  permissao: 'host.caixas',
  Componente: lazy(() => import('./Tela')),
}
export default rota
