// Aba Compras a prazo da H14: cada compra por mês, com produtos, quantidades e valores e a situação de cada
// parcela (compra cancelada aparece marcada). Tudo do extrato_cliente.
import { Situacao, cx, reais, useTamanho } from '@/ui'
import { comprasPorMes, data, diaMes, num, numeroVenda, situacaoParcela, tipoVenda, type Compra } from './regras'

const v = (n: number) => reais(n, { simbolo: false })

export function AbaCompras({ compras }: { compras: Compra[] | null }) {
  const celular = useTamanho() === 'celular'
  if (!compras) return <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">Carregando compras</p>
  if (compras.length === 0) return <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">Nenhuma compra a prazo</p>
  return (
    <div className="flex flex-col gap-3">
      {comprasPorMes(compras).map((g) => (
        <section key={g.mes} aria-label={g.mes} className="flex flex-col gap-3">
          <h2 className="pt-1 text-celula text-secundario">{g.mes}</h2>
          {g.compras.map((c) => (celular ? <CartaoCelular key={c.venda_id} c={c} /> : <CartaoCompra key={c.venda_id} c={c} />))}
        </section>
      ))}
    </div>
  )
}

function CartaoCompra({ c }: { c: Compra }) {
  const parcelas = c.parcelas ?? []
  return (
    <article aria-label={`${tipoVenda(c.tipo)} ${numeroVenda(c.numero)}`} className="rounded-cartao border border-linha bg-cartao px-5 py-4">
      <header className={cx('grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-6 border-b border-linha pb-3', c.cancelada && 'text-apagado')}>
        <div className="flex min-w-0 items-baseline justify-between gap-4">
          <div className="flex min-w-0 items-baseline gap-3">
            <span className={cx('shrink-0 font-mono text-corpo', c.cancelada ? 'text-apagado' : 'text-tinta')}>
              {tipoVenda(c.tipo)} <span className="font-medium">{numeroVenda(c.numero)}</span>
            </span>
            <span className="truncate text-celula text-secundario">
              Compra de {data(c.data)} · {parcelas.length} {parcelas.length === 1 ? 'parcela' : 'parcelas'}
            </span>
          </div>
          {c.cancelada ? (
            <Situacao tom="erro">Compra cancelada</Situacao>
          ) : (
            <span className="shrink-0 font-mono text-corpo font-medium text-tinta">{reais(c.total)}</span>
          )}
        </div>
        <span />
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-6 pt-3">
        <ul className="flex flex-col gap-2 border-r border-linha pr-5">
          {(c.produtos ?? []).map((p, i) => (
            <li key={i} className={cx('flex items-baseline gap-3 text-celula', c.cancelada ? 'text-apagado' : 'text-tinta')}>
              <span className="w-8 shrink-0 font-mono text-apagado">{num(p.quantidade)} ×</span>
              <span className="min-w-0 flex-1 truncate">{p.descricao}</span>
              <span className="shrink-0 font-mono">{v(num(p.total))}</span>
            </li>
          ))}
        </ul>
        <ul className="flex flex-col gap-2">
          {parcelas.map((p) => {
            const s = situacaoParcela(p.situacao, num(p.dias_atraso), c.cancelada)
            return (
              <li key={p.titulo_id} className="grid grid-cols-[96px_88px_minmax(64px,1fr)_minmax(0,1.2fr)] whitespace-nowrap items-baseline gap-3 text-celula">
                <span className="text-secundario">
                  Parcela {p.parcela} de {p.total_parcelas}
                </span>
                <span className="font-mono text-secundario">{data(p.vencimento)}</span>
                <span className="font-mono text-tinta">{v(num(p.valor))}</span>
                <span className="justify-self-end">
                  <Situacao tom={s.tom}>{s.rotulo}</Situacao>
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    </article>
  )
}

function CartaoCelular({ c }: { c: Compra }) {
  return (
    <article aria-label={`${tipoVenda(c.tipo)} ${numeroVenda(c.numero)}`} className="rounded-cartao border border-linha bg-cartao px-4 py-3.5">
      <header className={cx('flex items-baseline justify-between gap-3', c.cancelada ? 'text-apagado' : 'text-tinta')}>
        <span className="text-corpo">
          {tipoVenda(c.tipo)} {numeroVenda(c.numero)} · {data(c.data)}
        </span>
        <span className="font-mono text-corpo">{reais(c.total)}</span>
      </header>
      <ul className="mt-2.5 flex flex-col gap-2 border-b border-linha pb-3">
        {(c.produtos ?? []).map((p, i) => (
          <li key={i} className="flex items-start justify-between gap-3">
            <span className="flex min-w-0 flex-col">
              <span className={cx('text-celula', c.cancelada ? 'text-apagado' : 'text-tinta')}>{p.descricao}</span>
              <span className="font-mono text-meta text-apagado">
                {num(p.quantidade)} × {v(num(p.preco_unitario))}
              </span>
            </span>
            <span className="shrink-0 font-mono text-celula">{v(num(p.total))}</span>
          </li>
        ))}
      </ul>
      <ul className="mt-2.5 flex flex-col gap-2">
        {(c.parcelas ?? []).map((p) => {
          const s = situacaoParcela(p.situacao, num(p.dias_atraso), c.cancelada)
          return (
            <li key={p.titulo_id} className="flex items-center justify-between gap-3">
              <span className="font-mono text-celula text-secundario">
                {p.parcela} de {p.total_parcelas} · {diaMes(p.vencimento)}
              </span>
              <Situacao tom={s.tom}>{s.rotulo}</Situacao>
            </li>
          )
        })}
      </ul>
    </article>
  )
}
