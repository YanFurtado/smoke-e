import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// D13 é uma janela aberta pela venda (F1); esta rota existe só para teste e captura no desenvolvimento
// (no build de produção ela volta para o caixa). Quem usa importa de './index'.
const rota: RotaTela = {
  codigo: 'D13',
  app: 'caixa',
  caminho: 'dev/identificar-cliente',
  titulo: 'Identificar cliente',
  permissao: 'clientes.ver',
  Componente: lazy(() => import('./Demonstracao')),
}
export default rota
