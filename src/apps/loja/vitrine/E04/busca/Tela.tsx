/*
  Resultado da busca: /loja/<sigla>/busca?q=<texto>. Mesma busca das sugestões (E06, ../../E06/busca.ts):
  nome, marca e categoria sem acento, sinônimos e tolerância a erro de digitação, sobre o catálogo da loja (em
  cache, o mesmo das sugestões). Quem grava as "Buscas recentes" é a busca digitada (campo do topo e sugestões),
  não esta página: abrir um link de busca não entra na lista. Sem resultado: sugestões de busca (como no site de hoje).
*/
import { Link, useSearchParams } from 'react-router-dom'
import { caminhoLoja } from '../../../_moldura/caminhos'
import { useLojaAtual } from '../../../_moldura/contexto'
import { STICKERS } from '../../../_moldura/marca'
import { BUSCAS_POPULARES } from '../../E06/busca'
import { useBuscaNoCatalogo } from '../../E06/catalogo'
import { Listagem } from '../Listagem'

export { BUSCAS_POPULARES }

function SemResultado({ texto }: { texto: string }) {
  const { sigla } = useLojaAtual()
  return (
    <div className="grid justify-items-center gap-3 rounded-cartao bg-loja-cartao px-4 py-10 text-center">
      <img src={STICKERS.fumaca} alt="" className="w-24" />
      <p className="font-semibold">{texto ? `Não encontramos “${texto}”.` : 'Digite no campo de busca o que você procura.'}</p>
      <p className="max-w-md text-sm text-loja-secundario">
        Confira a grafia ou tente um termo mais simples. Também dá para perguntar no WhatsApp da loja.
      </p>
      <ul aria-label="Buscas mais comuns" className="mt-1 flex flex-wrap justify-center gap-2">
        {BUSCAS_POPULARES.map((b) => (
          <li key={b}>
            <Link to={caminhoLoja.busca(sigla, b)} className="inline-flex h-9 items-center rounded-full border border-loja-linha-forte px-3.5 text-[13px] hover:border-loja-texto">
              {b}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Resultado({ texto }: { texto: string }) {
  const { loja, sigla } = useLojaAtual()
  const catalogo = useBuscaNoCatalogo(loja, texto)
  const resultado = catalogo.resultado
  return (
    <Listagem
      migalhas={[{ rotulo: 'Início', para: caminhoLoja.inicio(sigla) }, { rotulo: 'Busca' }]}
      titulo={
        <>
          Resultado para <em>{texto}</em>
        </>
      }
      aviso={
        resultado?.corrigido && (
          <>
            Mostrando resultados para <Link to={caminhoLoja.busca(sigla, resultado.corrigido)} className="font-bold text-loja-verde-escuro underline">{resultado.corrigido}</Link>
          </>
        )
      }
      produtos={resultado?.produtos ?? []}
      carregando={catalogo.carregando}
      erro={catalogo.erro}
      recarregar={catalogo.recarregar}
      vazio={<SemResultado texto={texto} />}
    />
  )
}

export default function ResultadoDaBusca() {
  const [params] = useSearchParams()
  const texto = (params.get('q') ?? '').trim()
  if (!texto)
    return (
      <div data-tela="E04" className="mx-auto max-w-[1200px] px-4 py-10 tablet:px-8 computador:px-0">
        <SemResultado texto="" />
      </div>
    )
  return <Resultado key={texto} texto={texto} />
}
