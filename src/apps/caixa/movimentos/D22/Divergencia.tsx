// Divergência no Fechamento de caixa: forma, valor do sistema, valor contado, diferença, motivo e
// observação. Quem lançou e quando ficam gravados pelo banco (lancar_divergencia) e saem no comprovante.
import { Botao, Campo, CampoSelecao, cx, Marcacao } from '@/ui'
import type { ResumoCaixa } from './banco'
import { nomeDaForma } from './comprovante'
import { filtrarValor, formatarValor, horaLocal, lerValor } from './formato'

export const MOTIVOS = ['Troco dado a mais', 'Troco dado a menos', 'Erro na maquininha', 'Venda lançada na forma errada', 'Outro'] as const

export interface FormDivergencia {
  marcada: boolean
  formaId: string
  contado: string
  motivo: string
  observacao: string
  /** Já gravada no banco do jeito que está na tela. */
  salva: boolean
}

export const DIVERGENCIA_VAZIA: FormDivergencia = { marcada: false, formaId: '', contado: '', motivo: MOTIVOS[0], observacao: '', salva: true }

/** Valor do sistema da forma: dinheiro compara com a gaveta (regra do banco, aqui só para mostrar). */
export function valorDoSistema(r: ResumoCaixa, formaId: string): number | null {
  const f = r.por_forma.find((x) => x.forma_id === formaId)
  if (!f) return null
  return f.tipo === 'dinheiro' ? r.dinheiro_gaveta : f.total
}

export interface DivergenciaProps {
  resumo: ResumoCaixa
  valor: FormDivergencia
  aoMudar: (v: FormDivergencia) => void
  aoLancar: () => void
  erros: { contado?: string; motivo?: string; geral?: string }
  lancando: boolean
  /** Sem a permissão caixa.divergencia a caixa fica desligada. */
  permitido: boolean
  className?: string
}

export function Divergencia({ resumo, valor, aoMudar, aoLancar, erros, lancando, permitido, className }: DivergenciaProps) {
  const mudar = (parte: Partial<FormDivergencia>) => aoMudar({ ...valor, ...parte, salva: false })
  const formaId = valor.formaId || resumo.por_forma[0]?.forma_id || ''
  const sistema = valorDoSistema(resumo, formaId)
  const contado = lerValor(valor.contado)
  const diferenca = sistema != null && contado != null ? Math.round((contado - sistema) * 100) / 100 : null
  const lancada = [...resumo.divergencias].reverse().find((d) => d.forma_id === formaId)

  return (
    <section aria-label="Divergência" className={cx('rounded-cartao border border-linha bg-cartao px-5 py-4 tablet:px-6', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Marcacao
          rotulo="Divergência"
          checked={valor.marcada}
          disabled={!permitido}
          onChange={(e) => aoMudar({ ...valor, marcada: e.target.checked, formaId, salva: valor.salva })}
        />
        {valor.marcada && lancada && (
          <span className="text-meta text-apagado">
            Lançada por {lancada.usuario} às {horaLocal(lancada.criado_em)}
          </span>
        )}
        {!permitido && <span className="text-meta text-apagado">Sem permissão para lançar divergência</span>}
      </div>

      {valor.marcada && (
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 tablet:grid-cols-[1fr_1fr_1fr_auto] tablet:items-start">
          <CampoSelecao
            rotulo="Forma"
            value={formaId}
            onChange={(e) => mudar({ formaId: e.target.value, contado: '' })}
            className="col-span-2 tablet:col-span-1"
          >
            {resumo.por_forma.map((f) => (
              <option key={f.forma_id} value={f.forma_id}>
                {nomeDaForma(f)}
              </option>
            ))}
          </CampoSelecao>
          <Campo rotulo="Sistema" mono readOnly tabIndex={-1} value={sistema != null ? formatarValor(sistema) : ''} />
          <Campo
            rotulo="Valor contado"
            mono
            inputMode="decimal"
            value={valor.contado}
            erro={erros.contado}
            onChange={(e) => mudar({ contado: filtrarValor(e.target.value) })}
            onBlur={() => {
              const v = lerValor(valor.contado)
              if (v != null && formatarValor(v) !== valor.contado) aoMudar({ ...valor, contado: formatarValor(v) })
            }}
          />
          <div className="col-span-2 flex flex-col gap-1 tablet:col-span-1 tablet:min-w-24">
            <span className="text-celula leading-4 text-secundario">Diferença</span>
            <output
              aria-label="Diferença"
              className={cx('flex h-10 items-center font-mono text-corpo', diferenca != null && diferenca < 0 ? 'text-erro' : 'text-tinta')}
            >
              {diferenca == null ? '—' : `${diferenca > 0 ? '+' : ''}${diferenca < 0 ? '-' : ''}${formatarValor(diferenca)}`}
            </output>
          </div>
          <CampoSelecao
            rotulo="Motivo"
            value={valor.motivo}
            erro={erros.motivo}
            onChange={(e) => mudar({ motivo: e.target.value })}
            className="col-span-2 tablet:col-span-1"
          >
            {MOTIVOS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </CampoSelecao>
          <Campo
            rotulo="Observação"
            value={valor.observacao}
            maxLength={200}
            onChange={(e) => mudar({ observacao: e.target.value })}
            className="col-span-2"
          />
          <div className="col-span-2 flex items-end tablet:col-span-1 tablet:h-full tablet:pt-5">
            <Botao onClick={aoLancar} disabled={lancando || valor.salva} larguraTotal>
              {lancando ? 'Lançando' : valor.salva && lancada ? 'Lançada' : 'Lançar divergência'}
            </Botao>
          </div>
          {erros.geral && <p className="col-span-full text-meta text-erro">{erros.geral}</p>}
        </div>
      )}
    </section>
  )
}
