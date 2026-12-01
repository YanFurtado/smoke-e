/*
  Listagem de produtos (E04 categoria e resultado da busca): migalhas, título pincelado, quantos produtos
  na loja, ordem, filtros e a grade de cartões (4 por linha no computador e no tablet, 2 no celular).
  Filtros e ordem ficam na URL (filtros.ts). Computador: filtros na coluna da esquerda; tablet e celular:
  botão "Filtrar" abre a folha de baixo.
*/
import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Icone } from '@/ui/Icone'
import { BotaoLoja, TituloPincel } from '@/ui/loja'
import { useTamanho } from '@/ui/useTamanho'
import { CartaoDaVitrine } from '../../_moldura/CartaoDaVitrine'
import { useLojaAtual } from '../../_moldura/contexto'
import type { ProdutoVitrine } from '../../_moldura/produtos'
import { aplicar, chipsAtivos, contarFiltros, facetas as calcularFacetas, FILTRO_VAZIO, gravarFiltro, lerFiltro, ORDENS, type Filtro, type Ordem } from './filtros'
import { ChipsAtivos } from './ChipsAtivos'
import { FolhaFiltros } from './FolhaFiltros'
import { PainelFiltros } from './PainelFiltros'

export interface Migalha {
  rotulo: string
  para?: string
}

export interface ListagemProps {
  migalhas: Migalha[]
  titulo: ReactNode
  /** Linha pequena embaixo do título (ex.: "Mostrando resultados para seda" na busca com erro de digitação). */
  aviso?: ReactNode
  produtos: ProdutoVitrine[]
  carregando: boolean
  erro: string | null
  recarregar: () => void
  /** O que mostrar quando a lista vem vazia do banco (sem filtro nenhum). */
  vazio: ReactNode
}

function Migalhas({ itens }: { itens: Migalha[] }) {
  return (
    <nav aria-label="Você está em" className="text-[13px] leading-5 text-loja-apagado">
      <ol className="flex flex-wrap items-center gap-x-2">
        {itens.map((m, i) => (
          <li key={`${m.rotulo}-${i}`} className="flex items-center gap-x-2">
            {i > 0 && <span aria-hidden>/</span>}
            {m.para ? (
              <Link to={m.para} className="text-loja-secundario hover:text-loja-texto hover:underline">
                {m.rotulo}
              </Link>
            ) : (
              <span aria-current="page">{m.rotulo}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

function SeletorOrdem({ valor, mudar, className }: { valor: Ordem; mudar: (o: Ordem) => void; className?: string }) {
  return (
    <label className={`relative block ${className ?? ''}`}>
      <span className="sr-only">Ordenar por</span>
      <select
        value={valor}
        onChange={(e) => mudar(e.target.value as Ordem)}
        className="h-11 w-full appearance-none rounded-controle border border-loja-linha-forte bg-loja-cartao pl-3.5 pr-10 text-sm text-loja-texto outline-none focus:border-loja-verde-botao"
      >
        {ORDENS.map((o) => (
          <option key={o.chave} value={o.chave}>
            {o.rotulo}
          </option>
        ))}
      </select>
      <Icone nome="seta-baixo" tamanho={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-loja-secundario" />
    </label>
  )
}

export function Listagem({ migalhas, titulo, aviso, produtos, carregando, erro, recarregar, vazio }: ListagemProps) {
  const { loja } = useLojaAtual()
  const computador = useTamanho() === 'computador'
  const [params, setParams] = useSearchParams()
  // tamanho e papel da URL só valem quando o catálogo traz esses campos (E05)
  const filtro = lerFiltro(params, produtos.some((p) => p.tamanho || p.papel))
  const [folhaAberta, setFolhaAberta] = useState(false)

  const mudar = (f: Filtro) => setParams(gravarFiltro(params, f), { replace: false, preventScrollReset: true })
  const base = loja.promo3por2 ? produtos : produtos.map((p) => (p.promo3por2 ? { ...p, promo3por2: false } : p))
  const lista = aplicar(base, filtro)
  const facetas = calcularFacetas(base, filtro)
  const ativos = contarFiltros(filtro)
  const chips = chipsAtivos(filtro, loja.codigo)
  const limpar = () => mudar({ ...FILTRO_VAZIO, ordem: filtro.ordem })
  const n = lista.length

  const painel = (semTitulo?: boolean) => (
    <PainelFiltros
      filtro={filtro}
      facetas={facetas}
      mudar={mudar}
      codigoLoja={loja.codigo}
      promoLigada={loja.promo3por2}
      semTitulo={semTitulo}
      variante={semTitulo ? 'chips' : 'lista'}
    />
  )

  return (
    <div data-tela="E04" className="mx-auto max-w-[1200px] px-4 pb-16 pt-5 tablet:px-8 tablet:pt-7 computador:px-0">
      <Migalhas itens={migalhas} />
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <TituloPincel como="h1" tamanho="categoria">
            {titulo}
          </TituloPincel>
          <p className="mt-1 text-[13px] text-loja-apagado" role="status" aria-live="polite">
            {carregando ? 'Carregando produtos…' : `${n} ${n === 1 ? 'produto' : 'produtos'} na loja ${loja.codigo}`}
          </p>
          {aviso && !carregando && <p className="mt-0.5 text-[13px] text-loja-secundario">{aviso}</p>}
        </div>
        {computador && <SeletorOrdem valor={filtro.ordem} mudar={(o) => mudar({ ...filtro, ordem: o })} className="w-[220px]" />}
      </div>

      {!computador && (
        <div className="mt-4 grid grid-cols-2 gap-3 tablet:flex tablet:justify-between">
          <BotaoLoja
            variante="contorno"
            tamanho="medio"
            onClick={() => setFolhaAberta(true)}
            className="border! border-loja-linha-forte! font-normal tablet:w-[130px]"
            aria-haspopup="dialog"
          >
            <Icone nome="filtro" tamanho={16} />
            Filtrar
            {ativos > 0 && <span className="grid size-5 place-items-center rounded-full bg-loja-verde-botao text-xs font-semibold text-white">{ativos}</span>}
          </BotaoLoja>
          <SeletorOrdem valor={filtro.ordem} mudar={(o) => mudar({ ...filtro, ordem: o })} className="tablet:w-[220px]" />
        </div>
      )}

      <div className="mt-5 computador:mt-6 computador:grid computador:grid-cols-[264px_1fr] computador:items-start computador:gap-8">
        {computador && <aside className="rounded-cartao border border-black/[0.06] bg-loja-cartao p-5">{painel()}</aside>}

        <div>
          <ChipsAtivos chips={chips} aoRemover={(c) => mudar(c.remover(filtro))} aoLimparTudo={limpar} />
          {erro ? (
            <div role="alert" className="grid justify-items-center gap-3 py-12 text-center">
              <p className="text-loja-secundario">{erro} Confira a internet e tente de novo.</p>
              <BotaoLoja variante="verde" onClick={recarregar}>
                Tentar de novo
              </BotaoLoja>
            </div>
          ) : carregando ? (
            <ul aria-busy className="grid grid-cols-2 gap-3 tablet:grid-cols-4 tablet:gap-5 computador:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <li key={i} aria-hidden className="aspect-[3/5] animate-pulse rounded-cartao border border-black/[0.06] bg-loja-cartao" />
              ))}
            </ul>
          ) : n === 0 ? (
            ativos > 0 ? (
              <div className="grid justify-items-center gap-3 rounded-cartao bg-loja-cartao px-4 py-12 text-center">
                <p className="font-semibold">Nenhum produto com esses filtros.</p>
                <BotaoLoja variante="verde" onClick={limpar}>
                  Limpar filtros
                </BotaoLoja>
              </div>
            ) : (
              vazio
            )
          ) : (
            <ul aria-label="Produtos" className="grid grid-cols-2 gap-3 tablet:grid-cols-4 tablet:gap-5">
              {lista.map((p) => (
                <li key={p.id} className="flex">
                  <CartaoDaVitrine produto={p} className="w-full" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {!computador && (
        <FolhaFiltros
          aberta={folhaAberta}
          aoFechar={() => setFolhaAberta(false)}
          titulo="Filtros"
          acaoTopo={
            ativos > 0 ? (
              <BotaoLoja variante="texto" onClick={limpar}>
                Limpar tudo
              </BotaoLoja>
            ) : undefined
          }
          rodape={
            <BotaoLoja variante="verde" tamanho="grande" larguraTotal onClick={() => setFolhaAberta(false)}>
              {`Ver ${n} ${n === 1 ? 'produto' : 'produtos'}`}
            </BotaoLoja>
          }
        >
          {painel(true)}
        </FolhaFiltros>
      )}
    </div>
  )
}
