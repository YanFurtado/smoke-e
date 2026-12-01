import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/estoque/movimento?tipo=entrada|saida&local=frente|fundo&produto=<id>. Aberta pelo H06 (Entrada, Saída) e
// pelo H08 (botões do bloco Estoque). Ver exige estoque.ver; lançar sem estoque.entrada/estoque.saida pede a
// senha do supervisor (a RPC devolve senha_supervisor).
const rota: RotaTela = {
  codigo: 'H09',
  app: 'host',
  caminho: 'estoque/movimento',
  titulo: 'Entrada e saída manual',
  permissao: 'estoque.ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
