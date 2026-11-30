import { Link } from 'react-router-dom'
import { classesBotaoLoja, TituloPincel } from '@/ui/loja'
import { caminhoLoja } from '../caminhos'
import { useLojaAtual } from '../contexto'
import { STICKERS } from '../marca'

export default function PaginaNaoEncontrada() {
  const { sigla, loja } = useLojaAtual()
  return (
    <section className="mx-auto grid max-w-[560px] justify-items-center gap-4 px-4 py-16 text-center tablet:py-24">
      <img src={STICKERS.fumaca} alt="" className="w-28" />
      <TituloPincel como="h1" tamanho="pagina">
        Essa página <em>sumiu</em> na fumaça
      </TituloPincel>
      <p className="text-loja-secundario">
        O endereço pode ter mudado ou o produto saiu do site. Volte para o início da loja {loja.codigo} ou use a busca no topo.
      </p>
      <Link to={caminhoLoja.inicio(sigla)} className={classesBotaoLoja({ variante: 'verde', tamanho: 'grande' })}>
        Ir para o início
      </Link>
    </section>
  )
}
