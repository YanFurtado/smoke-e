/*
  Um colaborador na Equipe (O06): vendido, pedidos e comissão do período, meta do mês, comissão a pagar e tarefas.
  Tudo vem do donos_equipe; as gravações (meta, pagar comissão, tarefas) são pelas RPCs de escrever.ts, uma por vez
  (trava síncrona), e quem não tem loja.equipe só vê. Resposta perdida: lê a lista de novo antes de afirmar.
*/
import { useId, useState, type FormEvent } from 'react'
import { Avatar } from '@/apps/loja/colaborador/_comum/Avatar'
import { cx, Icone, reais, SimNao } from '@/ui'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import type { ColaboradorEquipe } from '../_comum/dados'
import { respostaIncerta, TEXTO_NAO_CONFERIU, useAcao } from '../_comum/gravacao'
import { avisarMudanca } from '../_comum/mudancas'
import { mensagemDoErro } from '../_comum/useDados'
import { lerDinheiro } from '../O03/demonstrativo'
import { conferirComissao, conferirTarefaNova, formatarPercentual, lerEquipe, percentualDaMeta } from './equipe'
import { excluirTarefa, gravarColaborador, gravarTarefa, pagarComissoesDe } from './escrever'

interface Props {
  /** O colaborador no período escolhido (vendido e pedidos). */
  colaborador: ColaboradorEquipe
  /** O mesmo colaborador no mês, para a meta (a meta é mensal, mesmo com outro período na tela). */
  doMes: ColaboradorEquipe
  posicao: number | null
  /** loja.equipe: só quem tem vê os botões que gravam. */
  podeGravar: boolean
  /** A lista de agora, para conferir uma gravação depois de uma resposta perdida. */
  lista: ColaboradorEquipe[]
  aoEditar: () => void
}

type Mensagem = { tipo: 'ok' | 'erro'; texto: string } | null

const campoMeta = (n: number) => n.toFixed(2).replace('.', ',')

export function CartaoColaborador({ colaborador: c, doMes, posicao, podeGravar, lista, aoEditar }: Props) {
  const id = useId()
  const acao = useAcao()
  const [meta, setMeta] = useState(campoMeta(c.meta_mensal))
  const [metaDoBanco, setMetaDoBanco] = useState(c.meta_mensal)
  const [nova, setNova] = useState('')
  const [pergunta, setPergunta] = useState(false)
  const [mensagem, setMensagem] = useState<Mensagem>(null)

  // a meta que o banco devolveu mudou (recarga, outro aparelho): o campo acompanha
  if (c.meta_mensal !== metaDoBanco) {
    setMetaDoBanco(c.meta_mensal)
    setMeta(campoMeta(c.meta_mensal))
  }

  const pct = percentualDaMeta(doMes.vendido, doMes.meta_mensal)
  const valorMeta = lerDinheiro(meta)
  const metaMudou = valorMeta !== null && Math.round(valorMeta * 100) !== Math.round(c.meta_mensal * 100)
  const dizer = (tipo: 'ok' | 'erro', texto: string) => setMensagem({ tipo, texto })

  async function salvarMeta(e: FormEvent) {
    e.preventDefault()
    if (valorMeta === null) return dizer('erro', 'Informe uma meta maior que zero')
    if (!metaMudou) return
    setMensagem(null)
    // nome e link vão junto: sem o link o banco o refaz a partir do nome
    const r = await acao.rodar(() => gravarColaborador(c.id, { nome: c.nome, loja: c.loja, slug: c.slug, meta_mensal: valorMeta }))
    if (!r) return
    if (r.ok) {
      dizer('ok', `Meta de ${c.nome} atualizada para ${reais(valorMeta)}`)
      return avisarMudanca('equipe')
    }
    if (respostaIncerta(r.erro)) {
      avisarMudanca('equipe')
      return dizer('erro', 'Sem resposta do servidor. Atualizei a lista para você conferir a meta; se não mudou, salve de novo.')
    }
    dizer('erro', mensagemDoErro(r.erro))
  }

  async function pagar() {
    setPergunta(false)
    setMensagem(null)
    const antes = c.comissao_a_pagar
    const r = await acao.rodar(() => pagarComissoesDe(c.id))
    if (!r) return
    if (r.ok) {
      const total = typeof r.valor === 'number' && Number.isFinite(r.valor) ? r.valor : null
      const diferente = total !== null && Math.round(total * 100) !== Math.round(antes * 100)
      dizer('ok', total === null ? `Comissão paga para ${c.nome}` : `Comissão de ${reais(total)} paga para ${c.nome}${diferente ? ` (na tela estava ${reais(antes)})` : ''}`)
      avisarMudanca('comissoes')
      return
    }
    if (!respostaIncerta(r.erro)) return dizer('erro', mensagemDoErro(r.erro))
    let depois: ColaboradorEquipe[] | null = null
    try {
      depois = await lerEquipe('mes')
    } catch {
      depois = null
    }
    const conf = conferirComissao(antes, c.id, depois)
    if (conf === 'paga') {
      dizer('ok', `Comissão paga para ${c.nome} (conferido no banco)`)
      return avisarMudanca('comissoes')
    }
    if (conf === 'nao_gravou') return dizer('erro', 'A conexão falhou e a comissão não foi paga. Pode tentar de novo.')
    dizer('erro', `Sem resposta do servidor. ${TEXTO_NAO_CONFERIU}`)
  }

  async function adicionarTarefa(e: FormEvent) {
    e.preventDefault()
    const texto = nova.trim()
    if (!texto) return dizer('erro', 'Descreva a tarefa')
    setMensagem(null)
    const r = await acao.rodar(() => gravarTarefa(c.id, texto))
    if (!r) return
    if (r.ok) {
      setNova('')
      dizer('ok', `Tarefa enviada para ${c.nome}`)
      return avisarMudanca('equipe')
    }
    if (!respostaIncerta(r.erro)) return dizer('erro', mensagemDoErro(r.erro))
    let depois: ColaboradorEquipe[] | null = null
    try {
      depois = await lerEquipe('mes')
    } catch {
      depois = null
    }
    const conf = conferirTarefaNova(texto, c.id, lista, depois)
    if (conf === 'gravada') {
      setNova('')
      dizer('ok', `Tarefa enviada para ${c.nome} (conferido no banco)`)
      return avisarMudanca('equipe')
    }
    if (conf === 'nao_gravou') return dizer('erro', 'A conexão falhou e a tarefa não foi gravada. Pode adicionar de novo.')
    dizer('erro', `Sem resposta do servidor. ${TEXTO_NAO_CONFERIU}`)
  }

  async function tirarTarefa(tarefaId: string, texto: string) {
    setMensagem(null)
    const r = await acao.rodar(() => excluirTarefa(c.id, tarefaId))
    if (!r) return
    if (r.ok) {
      dizer('ok', `Tarefa excluída: ${texto}`)
      return avisarMudanca('equipe')
    }
    if (respostaIncerta(r.erro)) {
      avisarMudanca('equipe')
      return dizer('erro', 'Sem resposta do servidor. Atualizei a lista para você conferir a tarefa; se continua lá, exclua de novo.')
    }
    dizer('erro', mensagemDoErro(r.erro))
  }

  const devendo = c.comissao_a_pagar > 0
  const rotuloTarefas = `${id}-tarefas`
  return (
    <article aria-labelledby={`${id}-nome`} className={cx('grid content-start gap-4 rounded-[14px] border border-loja-linha bg-loja-cartao p-4 tablet:p-5', !c.ativo && 'opacity-80')}>
      <header className="flex items-center gap-3">
        <Avatar nome={c.nome} cor={c.cor} tamanho={44} />
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-nome`} className="truncate text-[17px] font-semibold leading-tight">
            {c.nome}
          </h2>
          <p className="text-[12.5px] text-loja-apagado">
            Loja {c.loja}
            {!c.ativo && <b className="ml-2 rounded-full bg-loja-campo px-2 py-0.5 text-[11.5px] font-semibold text-loja-secundario">Inativo</b>}
          </p>
        </div>
        {podeGravar && (
          <button
            type="button"
            onClick={aoEditar}
            aria-label={`Editar ${c.nome}`}
            className="grid size-9 shrink-0 place-items-center rounded-full text-loja-secundario transition-colors hover:bg-loja-campo hover:text-loja-texto"
          >
            <Icone nome="lapis" tamanho={18} />
          </button>
        )}
        {posicao && (
          <span aria-label={`${posicao}º lugar em vendas no período`} className={cx('text-[22px] font-bold leading-none', posicao === 1 ? 'text-loja-verde-escuro' : 'text-loja-secundario')}>
            {posicao}º
          </span>
        )}
      </header>

      <dl className="grid grid-cols-3 gap-2">
        <Indicador rotulo="Vendido" valor={reais(c.vendido)} />
        <Indicador rotulo="Pedidos" valor={String(c.pedidos)} />
        <Indicador rotulo="Comissão" valor={`${formatarPercentual(c.comissao_pct)}%`} />
      </dl>

      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-[12.5px]">
          <b className="font-semibold">Meta do mês{pct !== null && ` · ${pct}%`}</b>
          <span className="text-loja-apagado">
            {reais(doMes.vendido)} de {reais(doMes.meta_mensal)}
          </span>
        </div>
        {pct !== null && (
          <div
            role="progressbar"
            aria-label={`Meta do mês de ${c.nome}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, pct)}
            className="h-2 overflow-hidden rounded-full bg-loja-campo"
          >
            <div className="h-full rounded-full bg-loja-verde" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
          </div>
        )}
      </div>

      {podeGravar ? (
        <form onSubmit={salvarMeta} noValidate className="flex items-center justify-between gap-3">
          <label htmlFor={`${id}-meta`} className="text-[14px] text-loja-secundario">
            Meta mensal (R$)
          </label>
          <div className="flex items-center gap-2">
            {metaMudou && (
              <BotaoLoja type="submit" variante="verde" tamanho="compacto" disabled={acao.gravando}>
                Salvar
              </BotaoLoja>
            )}
            <input
              id={`${id}-meta`}
              inputMode="decimal"
              value={meta}
              disabled={acao.gravando}
              onChange={(e) => setMeta(e.target.value)}
              aria-invalid={valorMeta === null ? true : undefined}
              className={cx(
                'h-11 w-28 rounded-controle border-[1.5px] bg-loja-cartao px-3 text-right text-base outline-none tablet:text-[15px]',
                'focus:border-loja-verde-botao focus:shadow-[0_0_0_3px_rgb(52_146_94/0.15)]',
                valorMeta === null ? 'border-loja-erro' : 'border-loja-linha',
              )}
            />
          </div>
        </form>
      ) : (
        <p className="flex justify-between gap-3 text-[14px] text-loja-secundario">
          <span>Meta mensal</span>
          <b className="font-semibold text-loja-texto">{reais(c.meta_mensal)}</b>
        </p>
      )}

      <div className="flex items-center justify-between gap-3 rounded-[10px] bg-loja-campo p-3">
        <span className="min-w-0">
          <b className="block text-[14px] font-semibold leading-snug">Comissão a pagar: {reais(c.comissao_a_pagar)}</b>
          <small className="text-[12px] text-loja-apagado">de pedidos concluídos, de qualquer período</small>
        </span>
        {devendo && podeGravar ? (
          <BotaoLoja variante="amarelo" tamanho="compacto" disabled={acao.gravando} onClick={() => setPergunta(true)} aria-label={`Pagar comissão de ${c.nome}, ${reais(c.comissao_a_pagar)}`}>
            Pagar
          </BotaoLoja>
        ) : (
          !devendo && <span className="rounded-full bg-loja-verde/12 px-2.5 py-1 text-[12px] font-semibold text-loja-verde-escuro">Em dia</span>
        )}
      </div>

      <div>
        <h3 id={rotuloTarefas} className="text-[13px] font-semibold">
          Tarefas
        </h3>
        {c.tarefas.length === 0 ? (
          <p className="mt-2 text-[13px] text-loja-apagado">Sem tarefas.</p>
        ) : (
          <ul aria-labelledby={rotuloTarefas} className="mt-2 grid gap-1.5">
            {c.tarefas.map((t) => (
              <li key={t.id} className="flex items-start gap-2.5 rounded-[10px] bg-loja-campo px-3 py-2.5 text-[14px]">
                <span
                  aria-hidden
                  className={cx('mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-[1.5px]', t.feita ? 'border-loja-verde bg-loja-verde text-white' : 'border-loja-linha-forte bg-loja-cartao')}
                >
                  {t.feita && <Icone nome="ok" tamanho={14} />}
                </span>
                <span className={cx('min-w-0 flex-1', t.feita && 'text-loja-secundario')}>
                  {t.texto}
                  <span className="sr-only">{t.feita ? ' (feita)' : ' (pendente)'}</span>
                </span>
                {podeGravar && (
                  <button
                    type="button"
                    disabled={acao.gravando}
                    onClick={() => void tirarTarefa(t.id, t.texto)}
                    aria-label={`Excluir a tarefa: ${t.texto}`}
                    className="grid size-7 shrink-0 place-items-center rounded-full text-loja-apagado transition-colors hover:bg-loja-cartao hover:text-loja-erro disabled:opacity-50"
                  >
                    <Icone nome="fechar" tamanho={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[12px] text-loja-apagado">O colaborador marca como feita na área dele.</p>
        {podeGravar && (
          <form onSubmit={adicionarTarefa} noValidate className="mt-2 flex gap-2">
            <CampoLoja
              className="flex-1"
              aria-label={`Nova tarefa para ${c.nome}`}
              placeholder={`Nova tarefa para ${c.nome}`}
              value={nova}
              disabled={acao.gravando}
              onChange={(e) => setNova(e.target.value)}
              autoComplete="off"
            />
            <BotaoLoja type="submit" variante="escuro" tamanho="grande" disabled={acao.gravando}>
              Adicionar
            </BotaoLoja>
          </form>
        )}
      </div>

      {mensagem && (
        <p
          role={mensagem.tipo === 'erro' ? 'alert' : 'status'}
          className={cx('rounded-controle px-3.5 py-2.5 text-[13.5px] font-medium', mensagem.tipo === 'erro' ? 'bg-loja-erro/8 text-loja-erro' : 'bg-loja-verde/10 text-loja-verde-escuro')}
        >
          {mensagem.texto}
        </p>
      )}

      <SimNao
        aberta={pergunta}
        titulo="Pagar comissão"
        pergunta={`Pagar a comissão de ${c.nome}?`}
        detalhe={
          <p className="grid gap-1 text-[14px]">
            <b className="text-[16px]">{reais(c.comissao_a_pagar)}</b>
            <span>Todas as comissões a receber de {c.nome} ficam como pagas. Isto não movimenta nenhuma conta do Financeiro.</span>
          </p>
        }
        rotuloSim="Sim, pagar"
        rotuloNao="Voltar"
        aoSim={() => void pagar()}
        aoNao={() => setPergunta(false)}
      />
    </article>
  )
}

function Indicador({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="min-w-0 rounded-[10px] bg-loja-campo px-2.5 py-2">
      <dt className="text-[12px] text-loja-apagado">{rotulo}</dt>
      <dd className="mt-0.5 whitespace-nowrap text-[14.5px] font-bold">{valor}</dd>
    </div>
  )
}
