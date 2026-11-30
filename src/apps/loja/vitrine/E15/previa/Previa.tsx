/*
  Só para teste e captura do E15 (README: "rota própria só para teste e captura"): a faixa do colaborador
  no lugar onde a moldura vai pôr, em cima de um espaço reservado da vitrine (E03, do eco-vitrine).
  Em produção não desenha nada.
*/
import { useParams } from 'react-router-dom'
import { TituloPincel } from '@/ui/loja'
import { useColaboradorDoLink } from '../atribuicao'
import { FaixaColaborador } from '../FaixaColaborador'

export default function PreviaLinkColaborador() {
  const { sigla = 'pnz' } = useParams()
  const a = useColaboradorDoLink(sigla)
  if (!import.meta.env.DEV) return null
  return (
    <div className="loja min-h-dvh" data-tela="E15-previa">
      <FaixaColaborador sigla={sigla} />
      <div className="loja-escuro bg-loja-preto px-4 py-14 text-center tablet:py-20">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-loja-amarelo">Vitrine da loja · E03 (eco-vitrine)</p>
        <TituloPincel como="p" tamanho="pagina" claro className="mt-3">
          Do jeito que você <em>imagina.</em>
        </TituloPincel>
        <p className="mx-auto mt-3 max-w-[520px] text-[15px] leading-6 text-[#e7e7e2]">
          {a
            ? `Escolha seus produtos: ${a.nome} recebe o pedido e acompanha até a retirada ou a entrega`
            : 'Sem atribuição: a vitrine abre como sempre'}
        </p>
      </div>
    </div>
  )
}
