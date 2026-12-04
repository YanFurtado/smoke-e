/*
  Filtros de loja e período do painel (O02, O03, O04, O06). Ficam na URL (?loja=pnz&periodo=semana): um link
  compartilhado abre igual e as abas levam o filtro junto. Valores iguais aos do banco:
  loja PNZ, LEM ou ALL (duas lojas); período hoje, semana (7 dias), mes (este mês) ou ano (este ano).
*/
import { useCallback, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSessao } from '@/lib/sessao'
import { cx } from '@/ui'

export type LojaFiltro = 'ALL' | 'PNZ' | 'LEM'
export type PeriodoFiltro = 'hoje' | 'semana' | 'mes' | 'ano'

export const LOJAS_FILTRO: { valor: LojaFiltro; rotulo: string }[] = [
  { valor: 'ALL', rotulo: 'Duas lojas' },
  { valor: 'PNZ', rotulo: 'PNZ' },
  { valor: 'LEM', rotulo: 'LEM' },
]

export const PERIODOS: { valor: PeriodoFiltro; rotulo: string; texto: string }[] = [
  { valor: 'hoje', rotulo: 'Hoje', texto: 'hoje' },
  { valor: 'semana', rotulo: '7 dias', texto: 'últimos 7 dias' },
  { valor: 'mes', rotulo: 'Este mês', texto: 'este mês' },
  { valor: 'ano', rotulo: 'Este ano', texto: 'este ano' },
]

/** Parâmetros da URL que as abas carregam de uma tela para a outra. */
export const PARAMETROS_FILTRO = ['loja', 'periodo'] as const

export function lojaDaUrl(valor: string | null): LojaFiltro {
  const v = (valor ?? '').toUpperCase()
  return v === 'PNZ' || v === 'LEM' ? v : 'ALL'
}

export function periodoDaUrl(valor: string | null): PeriodoFiltro {
  return valor === 'hoje' || valor === 'semana' || valor === 'ano' ? valor : 'mes'
}

/**
 * Telas de uma loja só (Ajustes): "Duas lojas" vira a primeira loja que a pessoa enxerga; uma loja da URL que ela não
 * enxerga também. Sem nenhuma loja, null.
 */
export function lojaEscolhida(loja: LojaFiltro, visiveis: string[]): string | null {
  if (loja !== 'ALL' && visiveis.includes(loja)) return loja
  return visiveis[0] ?? null
}

export function nomeDaLoja(loja: LojaFiltro): string {
  return loja === 'ALL' ? 'Duas lojas' : `Loja ${loja}`
}

export function textoDoPeriodo(periodo: PeriodoFiltro): string {
  return PERIODOS.find((p) => p.valor === periodo)?.texto ?? 'este mês'
}

export interface UsoFiltros {
  loja: LojaFiltro
  periodo: PeriodoFiltro
  definirLoja: (l: LojaFiltro) => void
  definirPeriodo: (p: PeriodoFiltro) => void
  /** Só loja e período, para montar o link de outra aba. */
  busca: string
}

/**
 * Parâmetros da URL com uma função de troca que nunca desfaz a troca anterior: o setSearchParams do roteador monta
 * o novo valor a partir do render em que foi criado, então duas trocas seguidas (ou um temporizador de busca que
 * dispara depois de um clique) apagariam uma à outra. Aqui o valor mais recente fica numa referência.
 */
export function useParametrosUrl(): { params: URLSearchParams; mudar: (chave: string, valor: string | null) => void } {
  const [params, setParams] = useSearchParams()
  const ultimo = useRef(params)
  ultimo.current = params
  const mudar = useCallback(
    (chave: string, valor: string | null) => {
      const novo = new URLSearchParams(ultimo.current)
      if (valor) novo.set(chave, valor)
      else novo.delete(chave)
      ultimo.current = novo
      setParams(novo, { replace: true })
    },
    [setParams],
  )
  return { params, mudar }
}

export function useFiltros(): UsoFiltros {
  const { params, mudar } = useParametrosUrl()
  const loja = lojaDaUrl(params.get('loja'))
  const periodo = periodoDaUrl(params.get('periodo'))

  return useMemo(() => {
    const resto = new URLSearchParams()
    if (loja !== 'ALL') resto.set('loja', loja.toLowerCase())
    if (periodo !== 'mes') resto.set('periodo', periodo)
    const texto = resto.toString()
    return {
      loja,
      periodo,
      definirLoja: (l) => mudar('loja', l === 'ALL' ? null : l.toLowerCase()),
      definirPeriodo: (p) => mudar('periodo', p === 'mes' ? null : p),
      busca: texto ? `?${texto}` : '',
    }
  }, [loja, periodo, mudar])
}

function Segmentos<T extends string>({
  rotulo,
  opcoes,
  valor,
  aoEscolher,
}: {
  rotulo: string
  opcoes: { valor: T; rotulo: string }[]
  valor: T
  aoEscolher: (v: T) => void
}) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex max-w-full rounded-full border border-loja-linha bg-loja-cartao p-1">
      {opcoes.map((o) => {
        const ativo = o.valor === valor
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={ativo}
            onClick={() => aoEscolher(o.valor)}
            className={cx(
              'h-9 whitespace-nowrap rounded-full px-3.5 text-[14px] transition-colors duration-150 ease-padrao tablet:px-4',
              ativo ? 'bg-loja-preto font-semibold text-white' : 'text-loja-secundario hover:text-loja-texto',
            )}
          >
            {o.rotulo}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Barra de filtros: loja (só para quem vê as duas) e, se pedido, o período.
 * `umaLoja`: sem "Duas lojas", para as telas que mexem numa loja por vez (Ajustes).
 */
export function FiltrosDonos({ periodo = true, umaLoja, className }: { periodo?: boolean; umaLoja?: boolean; className?: string }) {
  const { sessao } = useSessao()
  const f = useFiltros()
  const verLojas = (sessao?.lojas.length ?? 2) > 1
  if (!verLojas && !periodo) return null
  const visiveis = (sessao?.lojas ?? []).map((l) => l.sigla)
  const opcoes = umaLoja ? LOJAS_FILTRO.filter((o) => o.valor !== 'ALL' && visiveis.includes(o.valor)) : LOJAS_FILTRO
  const lojaAtual = umaLoja ? ((lojaEscolhida(f.loja, visiveis) ?? f.loja) as LojaFiltro) : f.loja
  return (
    <div className={cx('flex flex-wrap gap-3', className)}>
      {verLojas && <Segmentos rotulo="Loja" opcoes={opcoes} valor={lojaAtual} aoEscolher={f.definirLoja} />}
      {periodo && <Segmentos rotulo="Período" opcoes={PERIODOS} valor={f.periodo} aoEscolher={f.definirPeriodo} />}
    </div>
  )
}
