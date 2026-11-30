/*
  Faixa "Você está comprando pelo link de <colaborador>", logo abaixo do topo da loja, em todas as telas
  da loja enquanto a atribuição valer. A moldura da loja (eco-vitrine) põe:
    <FaixaColaborador sigla={siglaDaLoja} />
  Sem atribuição para a loja, não desenha nada. O desenho é o FaixaColaborador de @/ui/loja (promovido
  na junção DS-02); aqui fica só a ligação com a atribuição do link.
*/
import { FaixaColaborador as Faixa } from '@/ui/loja'
import { useColaboradorDoLink } from './atribuicao'

const LOJAS: Record<string, string> = {
  pnz: 'Smoke House PNZ · Petrolina · PE',
  lem: 'Smoke House LEM · Luís Eduardo Magalhães · BA',
}

export function FaixaColaborador({ sigla }: { sigla: string | undefined }) {
  const a = useColaboradorDoLink(sigla)
  if (!a) return null
  return <Faixa nome={a.nome} loja={LOJAS[a.sigla]} />
}
