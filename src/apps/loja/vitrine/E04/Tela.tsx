/*
  E04 · Categoria (prévias: smokehouse-ecommerce/design/figcraft/previas/E04_*): /loja/<sigla>/categoria/<slug>.
  O slug é o nome da categoria do banco sem acento (sedas, tattoo-supply). Dois slugs especiais, usados pela
  E03 e pelo topo: "ofertas" (produtos no 3 por 2) e "mais-vendidos" (destaque do cadastro).
  Produtos: lojaCatalogo() da loja da URL, filtrado pela categoria (disponível na Frente de loja, P6).
*/
import { Link, useParams } from 'react-router-dom'
import { classesBotaoLoja, TituloPincel } from '@/ui/loja'
import { caminhoLoja } from '../../_moldura/caminhos'
import { useLojaAtual, type CategoriaVitrine } from '../../_moldura/contexto'
import { useCatalogo } from '../../_moldura/produtos'
import { Listagem } from './Listagem'

export const SLUG_OFERTAS = 'ofertas'
export const SLUG_MAIS_VENDIDOS = 'mais-vendidos'

function Vazio({ texto }: { texto: string }) {
  const { loja, sigla } = useLojaAtual()
  return (
    <div className="grid justify-items-center gap-3 rounded-cartao bg-loja-cartao px-4 py-12 text-center">
      <p className="font-semibold">{texto}</p>
      <p className="max-w-md text-sm text-loja-secundario">Fale com a loja {loja.codigo} pelo WhatsApp: a equipe confere se chega na semana.</p>
      <Link to={caminhoLoja.inicio(sigla)} className="text-sm font-semibold text-loja-verde-escuro hover:underline">
        Voltar para o início
      </Link>
    </div>
  )
}

function ListaDaCategoria({ categoria }: { categoria: CategoriaVitrine }) {
  const { loja, sigla } = useLojaAtual()
  const estado = useCatalogo(loja, { p_categoria_id: categoria.id })
  return (
    <Listagem
      migalhas={[{ rotulo: 'Início', para: caminhoLoja.inicio(sigla) }, { rotulo: categoria.nome }]}
      titulo={categoria.nome}
      {...estado}
      vazio={<Vazio texto={`Ainda não há ${categoria.nome.toLowerCase()} no site da loja ${loja.codigo}.`} />}
    />
  )
}

function ListaEspecial({ tipo }: { tipo: 'ofertas' | 'mais-vendidos' }) {
  const { loja, sigla } = useLojaAtual()
  const estado = useCatalogo(loja)
  const produtos = estado.produtos.filter((p) => (tipo === 'ofertas' ? p.promo3por2 && loja.promo3por2 : p.destaque))
  const rotulo = tipo === 'ofertas' ? 'Ofertas' : 'Mais vendidos'
  return (
    <Listagem
      migalhas={[{ rotulo: 'Início', para: caminhoLoja.inicio(sigla) }, { rotulo }]}
      titulo={
        tipo === 'ofertas' ? (
          <>
            Ofertas da <em>semana</em>
          </>
        ) : (
          <>
            Mais <em>vendidos</em>
          </>
        )
      }
      {...estado}
      produtos={produtos}
      vazio={<Vazio texto={tipo === 'ofertas' ? 'Sem ofertas nesta semana.' : 'Ainda não há produtos em destaque.'} />}
    />
  )
}

function CategoriaNaoEncontrada() {
  const { sigla, categorias } = useLojaAtual()
  return (
    <section data-tela="E04" className="mx-auto grid max-w-[640px] justify-items-center gap-4 px-4 py-16 text-center">
      <TituloPincel como="h1" tamanho="pagina">
        Categoria não <em>encontrada</em>
      </TituloPincel>
      <p className="text-loja-secundario">Essa categoria não existe ou saiu do site. Escolha uma destas:</p>
      <ul className="flex flex-wrap justify-center gap-2">
        {categorias.map((c) => (
          <li key={c.id}>
            <Link to={caminhoLoja.categoria(sigla, c.slug)} className="inline-flex h-10 items-center rounded-full border border-loja-linha-forte bg-loja-cartao px-4 text-sm hover:border-loja-texto">
              {c.nome}
            </Link>
          </li>
        ))}
      </ul>
      <Link to={caminhoLoja.inicio(sigla)} className={classesBotaoLoja({ variante: 'verde' })}>
        Ir para o início
      </Link>
    </section>
  )
}

export default function Categoria() {
  const { categoria: slug = '' } = useParams()
  const { categorias, categoriasCarregando } = useLojaAtual()
  if (slug === SLUG_OFERTAS || slug === SLUG_MAIS_VENDIDOS) return <ListaEspecial key={slug} tipo={slug} />
  if (categoriasCarregando) return <div data-tela="E04" className="min-h-[60vh]" aria-busy />
  const categoria = categorias.find((c) => c.slug === slug.toLowerCase())
  if (!categoria) return <CategoriaNaoEncontrada />
  return <ListaDaCategoria key={categoria.id} categoria={categoria} />
}
