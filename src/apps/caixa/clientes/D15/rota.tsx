import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// D15 é uma janela aberta pelo F1 (F4) e pela ficha do HOST; esta rota existe só para teste e captura no
// desenvolvimento (no build de produção ela volta para o caixa). Quem usa importa de './index'.
const rota: RotaTela = {
  codigo: 'D15',
  app: 'caixa',
  caminho: 'dev/historico-cliente',
  titulo: 'Histórico completo do cliente',
  permissao: 'clientes.ver',
  Componente: lazy(() => import('./Demonstracao')),
}
export default rota
