import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

// Fora da moldura do HOST: a pré-visualização ocupa a largura toda (só a barra superior, sem o menu
// lateral), como na prévia H24. A tela desenha a própria BarraSuperior.
const rota: RotaTela = {
  codigo: 'H24',
  app: 'host',
  caminho: 'relatorios/visualizar',
  titulo: 'Pré-visualizar relatório',
  permissao: 'relatorios.ver',
  semMoldura: true,
  Componente: lazy(() => import('./Tela')),
}
export default rota
