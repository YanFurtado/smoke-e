import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// /host/estoque/produtos/novo (cadastro novo) e /host/estoque/produtos/<id> (edição), dentro de Estoque.
// Ver exige estoque.ver; sem produtos.editar a tela abre só para leitura (o banco barra a gravação).
const rota: RotaTela = {
  codigo: 'H08',
  app: 'host',
  caminho: 'estoque/produtos/:id', // igual a CAMINHO_H08 em caminho.ts (sem importar, para não fazer ciclo com o roteador)
  titulo: 'Cadastro de produto',
  permissao: 'estoque.ver',
  Componente: lazy(() => import('./Tela')),
}
export default rota
