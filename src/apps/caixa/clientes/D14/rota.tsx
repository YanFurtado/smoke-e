import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// D14 é uma janela aberta pelo F2; esta rota existe só para teste e captura no desenvolvimento
// (no build de produção ela volta para o caixa). Quem usa importa de './index'.
const rota: RotaTela = {
  codigo: 'D14',
  app: 'caixa',
  caminho: 'dev/cadastro-rapido',
  titulo: 'Cadastro rápido',
  permissao: 'clientes.editar',
  Componente: lazy(() => import('./Demonstracao')),
}
export default rota
