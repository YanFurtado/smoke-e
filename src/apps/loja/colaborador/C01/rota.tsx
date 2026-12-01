import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/*
  C01 · Entrar (PIN), em /loja/colaborador. Pública: quem entra ainda não tem sessão. A moldura da loja deixa
  passar direto (sem topo e sem a pergunta de idade). Com sessão válida, vai para a C02.
*/
const rota: RotaTela = {
  codigo: 'C01',
  app: 'loja',
  caminho: 'colaborador',
  titulo: 'Área do colaborador',
  Componente: lazy(() => import('./Tela')),
}
export default rota
