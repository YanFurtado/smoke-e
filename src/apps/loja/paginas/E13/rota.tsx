import { lazy } from 'react'
import type { RotaTela } from '@/app/tipos'

/*
  /loja/<sigla>/ajuda/<página>: entrega, trocas, pagamento, promocoes, privacidade, termos, sobre.
  Sem página, abre a lista das páginas de ajuda. Guias ficam no E14 (/loja/<sigla>/guias).
*/
const rota: RotaTela = {
  codigo: 'E13',
  app: 'loja',
  caminho: ':sigla/ajuda/:pagina?',
  titulo: 'Páginas institucionais',
  Componente: lazy(() => import('./Tela')),
}
export default rota
