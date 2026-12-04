// Conferência do caixa escolhido: sistema × informado × diferença por forma de pagamento (tudo do resumo_caixa),
// as divergências em vigor e os botões Comprovante e Desfazer divergência.
import { Botao, cx, reais } from '@/ui'
import type { ResumoCaixa } from '@/lib/rpc'
import { dataBr, dataCurtaHora, diaLocal, hora, terminal } from './formato'
import { divergenciasAtivas, linhasConferencia, podeDesfazer, textoDiferenca, totalConferido } from './regras'

const sem = (n: number) => reais(n, { simbolo: false })

/** "Caixa de Ana · aberto às 08:02 · 24/11/2026" */
export function cabecalhoDoCaixa(r: ResumoCaixa): string {
  return `Caixa de ${r.caixa_de} · aberto às ${hora(r.aberto_em)} · ${dataBr(r.aberto_em)}`
}

/** "Terminal 02 · fechado às 13:10 pelo DAV" */
export function subtituloDoCaixa(r: ResumoCaixa, hoje: string): string {
  const t = terminal(r.terminal.numero)
  if (!r.fechado_em) return diaLocal(r.aberto_em) < hoje ? `${t} · sem fechamento registrado` : `${t} · caixa aberto`
  const outroDia = diaLocal(r.fechado_em) !== diaLocal(r.aberto_em)
  const quando = outroDia ? `em ${dataCurtaHora(r.fechado_em).replace(' ', ' às ')}` : `às ${hora(r.fechado_em)}`
  return r.fechado_automaticamente ? `${t} · fechado sozinho ${quando}` : `${t} · fechado ${quando} pelo DAV`
}

export interface ConferenciaProps {
  resumo: ResumoCaixa
  /** Dia de hoje do servidor. */
  hoje: string
  imprimindo: boolean
  aoComprovante: () => void
  aoDesfazer: () => void
}

export function Conferencia({ resumo: r, hoje, imprimindo, aoComprovante, aoDesfazer }: ConferenciaProps) {
  const linhas = linhasConferencia(r)
  const divs = divergenciasAtivas(r)
  const temForaDoTotal = linhas.some((l) => l.foraDoTotal)
  const conferido = totalConferido(r)

  return (
    <section aria-label="Conferência do caixa" className="flex min-w-0 flex-col rounded-cartao border border-linha bg-cartao px-4 pb-5 pt-5 tablet:px-5">
      <h2 className="text-destaque font-normal">{cabecalhoDoCaixa(r)}</h2>
      <p className="mt-0.5 text-celula text-apagado">{subtituloDoCaixa(r, hoje)}</p>

      <table className="mt-4 w-full border-collapse text-celula" aria-label="Conferência por forma de pagamento">
        <thead>
          <tr className="text-meta font-normal text-apagado">
            <th scope="col" className="h-8 pr-1.5 text-left font-normal">
              Forma
            </th>
            <th scope="col" className="h-8 px-1.5 text-right font-normal">
              Sistema
            </th>
            <th scope="col" className="h-8 px-1.5 text-right font-normal">
              Informado
            </th>
            <th scope="col" className="h-8 pl-1.5 text-right font-normal">
              Diferença
            </th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave} className="border-t border-linha">
              <th scope="row" className="h-9 pr-1.5 text-left text-celula font-normal text-tinta">
                {l.rotulo}
              </th>
              <td className="h-9 px-1.5 text-right font-mono text-tinta">{l.sistema == null ? <span className="text-apagado">—</span> : sem(l.sistema)}</td>
              <td className="h-9 px-1.5 text-right font-mono text-tinta">{l.informado == null ? <span className="text-apagado">—</span> : sem(l.informado)}</td>
              <td className={cx('h-9 pl-1.5 text-right font-mono', l.diferenca == null ? 'text-apagado' : l.diferenca < 0 ? 'text-erro' : l.diferenca > 0 ? 'text-aviso' : 'text-apagado')}>
                {l.diferenca == null ? '—' : textoDiferenca(l.diferenca)}
              </td>
            </tr>
          ))}
          {r.devolucoes > 0 && (
            <tr className="border-t border-linha">
              <th scope="row" className="h-9 pr-1.5 text-left text-celula font-normal text-tinta">
                Devoluções
              </th>
              <td className="h-9 px-1.5 text-right font-mono text-tinta">{sem(-r.devolucoes)}</td>
              <td className="h-9 px-1.5" />
              <td className="h-9 pl-1.5" />
            </tr>
          )}
          <tr className="border-t border-linha">
            <th scope="row" className="h-10 pr-1.5 text-left text-celula font-medium text-tinta">
              Total recebido
            </th>
            <td className="h-10 px-1.5 text-right font-mono font-medium text-tinta">{sem(r.total_recebido)}</td>
            <td className="h-10 px-1.5" />
            <td className="h-10 pl-1.5" />
          </tr>
          {conferido && (
            <tr className="border-t border-linha">
              <th scope="row" className="h-10 pr-1.5 text-left text-celula font-medium text-tinta">
                Total conferido
              </th>
              <td className="h-10 px-1.5 text-right font-mono font-medium text-tinta">{conferido.esperado == null ? <span className="text-apagado">—</span> : sem(conferido.esperado)}</td>
              <td className="h-10 px-1.5 text-right font-mono font-medium text-tinta">{conferido.informado == null ? <span className="text-apagado">—</span> : sem(conferido.informado)}</td>
              <td className={cx('h-10 pl-1.5 text-right font-mono font-medium', conferido.diferenca == null ? 'text-apagado' : conferido.diferenca < 0 ? 'text-erro' : conferido.diferenca > 0 ? 'text-aviso' : 'text-apagado')}>
                {conferido.diferenca == null ? '—' : textoDiferenca(conferido.diferenca)}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {temForaDoTotal && <p className="mt-1 text-meta text-apagado">PRAZO e Crédito do cliente não entram no total recebido</p>}

      {divs.length > 0 && (
        <ul aria-label="Divergências" className="mt-4 flex flex-col gap-2">
          {divs.map((d) => {
            const hojeSim = podeDesfazer(d, hoje)
            return (
              <li key={d.id} className="relative overflow-hidden rounded-controle border border-aviso/35 bg-aviso/5 py-3 pl-4 pr-4">
                <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-aviso" />
                <p className="text-corpo text-tinta">
                  Divergência em {d.forma} · {d.diferenca < 0 ? '−' : d.diferenca > 0 ? '+' : ''}
                  {reais(Math.abs(d.diferenca))}
                </p>
                <p className="mt-0.5 text-celula text-secundario">Motivo: {d.motivo}</p>
                {d.observacao && <p className="text-celula text-secundario">{d.observacao}</p>}
                <p className="mt-0.5 text-meta text-apagado">
                  {hojeSim
                    ? `Lançada por ${d.usuario} às ${hora(d.criado_em)} · desfazer até 23:59 de hoje`
                    : `Lançada por ${d.usuario} em ${dataCurtaHora(d.criado_em).replace(' ', ' às ')} · só se desfaz no dia em que foi lançada`}
                </p>
              </li>
            )
          })}
        </ul>
      )}

      <div className={cx('mt-4 grid gap-2', divs.length > 0 && 'tablet:grid-cols-2')}>
        <Botao icone="impressora" onClick={aoComprovante} disabled={imprimindo} larguraTotal>
          {imprimindo ? 'Abrindo a impressão' : 'Comprovante'}
        </Botao>
        {divs.length > 0 && (
          <Botao variante="perigo" icone="voltar" onClick={aoDesfazer} disabled={divs.every((d) => !podeDesfazer(d, hoje))} larguraTotal>
            Desfazer divergência
          </Botao>
        )}
      </div>
    </section>
  )
}
