// Parcelas da baixa (somente leitura): vencimento, atraso, valor, multa, juros, total hoje e como fica cada uma
// depois do pagamento. Computador: grade completa; tablet: venda e parcela juntas; celular: cartões.
import { Situacao, cx, reais, useTamanho } from '@/ui'
import type { ParcelaSimulada } from '@/lib/rpc'
import { data, diaMes, dias, numeroVenda, tipoVenda, type Parcela } from '../H14/regras'
import { comoFica, totalDaParcela } from './regras'

export interface LinhaBaixa {
  parcela: Parcela
  /** O que o banco simulou para esta parcela (null enquanto a simulação não chegou). */
  sim: ParcelaSimulada | null
}

const v = (n: number) => reais(n, { simbolo: false })

export function Parcelas({ linhas }: { linhas: LinhaBaixa[] }) {
  const tamanho = useTamanho()

  if (tamanho === 'celular') {
    return (
      <ul aria-label="Parcelas da baixa" className="flex flex-col rounded-cartao border border-linha bg-cartao px-4">
        {linhas.map(({ parcela: p, sim }, n) => {
          const atraso = p.dias_atraso > 0
          const fica = sim ? comoFica(sim, reais) : null
          return (
            <li key={p.titulo_id} className={cx('flex items-start gap-3 py-3', n > 0 && 'border-t border-linha')}>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-corpo font-medium text-tinta">
                  Parcela {p.parcela} de {p.total_parcelas} · {tipoVenda(p.venda_tipo)} {numeroVenda(p.venda_numero)}
                </span>
                <span className={cx('text-meta', atraso ? 'text-erro' : 'text-apagado')}>
                  {atraso ? `Venc. ${diaMes(p.vencimento)} · ${dias(p.dias_atraso)} de atraso` : `Venc. ${data(p.vencimento)}`}
                </span>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                <span className="font-mono text-corpo font-medium">{reais(sim ? totalDaParcela(sim) : p.total_hoje)}</span>
                {fica && <Situacao tom={fica.tom} className="text-meta">{fica.curto}</Situacao>}
              </div>
            </li>
          )
        })}
      </ul>
    )
  }

  const comp = tamanho === 'computador'
  const grade = comp
    ? 'minmax(64px,0.8fr) minmax(52px,0.6fr) minmax(88px,1fr) minmax(56px,0.7fr) minmax(64px,0.8fr) minmax(56px,0.7fr) minmax(56px,0.7fr) minmax(72px,0.9fr) minmax(190px,2.2fr)'
    : 'minmax(142px,1.5fr) minmax(84px,0.9fr) minmax(52px,0.6fr) minmax(56px,0.7fr) minmax(44px,0.5fr) minmax(44px,0.5fr) minmax(64px,0.8fr) minmax(212px,2.2fr)'
  const titulos = comp
    ? ['Venda', 'Parcela', 'Vencimento', 'Atraso', 'Valor', 'Multa 2%', 'Juros 1% a.m.', 'Total hoje', 'Como fica']
    : ['Parcela', 'Vencimento', 'Atraso', 'Valor', 'Multa', 'Juros', 'Total hoje', 'Como fica']
  const direita = new Set(['Valor', 'Multa 2%', 'Multa', 'Juros 1% a.m.', 'Juros', 'Total hoje'])

  return (
    <div role="table" aria-label="Parcelas da baixa" className="overflow-hidden rounded-cartao border border-linha bg-cartao">
      <div role="row" className="grid h-9 items-center gap-x-3 border-b border-linha px-4" style={{ gridTemplateColumns: grade }}>
        {titulos.map((t) => (
          <div key={t} role="columnheader" className={cx('truncate text-meta text-apagado', direita.has(t) && 'text-right')}>
            {t}
          </div>
        ))}
      </div>
      <div role="rowgroup" className="px-1 py-1">
        {linhas.map(({ parcela: p, sim }, n) => {
          const atraso = p.dias_atraso > 0
          const fica = sim ? comoFica(sim, reais) : null
          return (
            <div
              key={p.titulo_id}
              role="row"
              style={{ gridTemplateColumns: grade }}
              className={cx(
                'relative grid min-h-11 items-center gap-x-3 px-3 text-celula',
                n > 0 && "before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-linha before:content-['']",
              )}
            >
              {comp ? (
                <>
                  <div role="cell" className="font-mono text-tinta">
                    {numeroVenda(p.venda_numero)}
                  </div>
                  <div role="cell" className="text-secundario">
                    {p.parcela} de {p.total_parcelas}
                  </div>
                </>
              ) : (
                <div role="cell" className="truncate text-secundario">
                  {p.parcela} de {p.total_parcelas} · {tipoVenda(p.venda_tipo)} {numeroVenda(p.venda_numero)}
                </div>
              )}
              <div role="cell" className="font-mono text-secundario">
                {data(p.vencimento)}
              </div>
              <div role="cell" className={atraso ? 'text-erro' : 'text-secundario'}>
                {atraso ? dias(p.dias_atraso) : '—'}
              </div>
              <div role="cell" className="text-right font-mono text-tinta">
                {sim ? v(sim.principal) : '…'}
              </div>
              <div role="cell" className="text-right font-mono text-tinta">
                {sim ? v(sim.multa) : '…'}
              </div>
              <div role="cell" className="text-right font-mono text-tinta">
                {sim ? v(sim.juros) : '…'}
              </div>
              <div role="cell" className="text-right font-mono text-tinta">
                {v(sim ? totalDaParcela(sim) : p.total_hoje)}
              </div>
              <div role="cell">{fica ? <Situacao tom={fica.tom}>{fica.rotulo}</Situacao> : <span className="text-apagado">…</span>}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
