/*
  Os compromissos do dia escolhido (O07), com "Excluir" (pergunta antes). Sem os compromissos lidos, a lista não diz
  "nenhum compromisso": diz que não leu. Resposta perdida ao excluir: lê o dia de novo antes de afirmar (a RPC não tem
  p_uuid_local, mas excluir de novo é inofensivo; mesmo assim a tela não afirma o que não conferiu).
*/
import { useEffect, useId, useState } from 'react'
import { cx, Icone, SimNao } from '@/ui'
import { Cartao } from '../_comum/pecas'
import { PilulaTipo } from '../_comum/eventos'
import { diaLongo, diaSemanaCurto, horaCurta } from '../_comum/formato'
import { respostaIncerta, TEXTO_NAO_CONFERIU, useAcao } from '../_comum/gravacao'
import { mensagemDoErro } from '../_comum/useDados'
import { conferirExclusao, lerDia, ordenarDoDia, rotuloDaLoja, type Compromisso } from './agenda'
import { excluirCompromisso } from './escrever'

interface Props {
  dia: string
  /** Compromissos do dia; null quando não foram lidos. */
  itens: Compromisso[] | null
  /** Por que não foram lidos (texto do erro), se for o caso. */
  motivo: string | null
  /** Loja do filtro da tela (PNZ, LEM ou ALL), a mesma da leitura. */
  escopo: string
  aoMudar: () => void
}

type Mensagem = { tipo: 'ok' | 'erro'; texto: string } | null

export function DiaSelecionado({ dia, itens, motivo, escopo, aoMudar }: Props) {
  const id = useId()
  const acao = useAcao()
  const [pergunta, setPergunta] = useState<Compromisso | null>(null)
  const [mensagem, setMensagem] = useState<Mensagem>(null)
  const dizer = (tipo: 'ok' | 'erro', texto: string) => setMensagem({ tipo, texto })
  // o aviso é do dia em que aconteceu: outro dia, outra conversa
  useEffect(() => setMensagem(null), [dia])

  async function excluir(c: Compromisso) {
    setPergunta(null)
    setMensagem(null)
    const r = await acao.rodar(() => excluirCompromisso(c.id))
    if (!r) return
    if (r.ok) {
      dizer('ok', `Compromisso excluído: ${c.titulo}`)
      return aoMudar()
    }
    if (!respostaIncerta(r.erro)) return dizer('erro', mensagemDoErro(r.erro))
    const conf = conferirExclusao(c.id, await lerDia(c.data, escopo))
    if (conf === 'excluido') {
      dizer('ok', `Compromisso excluído: ${c.titulo} (conferido no banco)`)
      return aoMudar()
    }
    aoMudar()
    if (conf === 'nao_excluiu') return dizer('erro', 'A conexão falhou e o compromisso não foi excluído. Pode excluir de novo.')
    dizer('erro', `Sem resposta do servidor. ${TEXTO_NAO_CONFERIU}`)
  }

  const lista = itens ? ordenarDoDia(itens) : null
  return (
    <Cartao titulo={diaLongo(dia)} rotuloId={id}>
      {lista === null ? (
        <p className="text-[13.5px] text-loja-apagado">{motivo ? 'Não foi possível ler os compromissos deste dia.' : 'Carregando…'}</p>
      ) : lista.length === 0 ? (
        <p className="text-[13.5px] text-loja-apagado">Nenhum compromisso neste dia.</p>
      ) : (
        <ul aria-labelledby={id} className="grid gap-2">
          {lista.map((c) => (
            <li key={c.id} className="flex items-start gap-3 rounded-[10px] bg-loja-campo px-3.5 py-3">
              <span className="w-12 shrink-0 pt-0.5 text-[14px] font-semibold leading-tight">{horaCurta(c.hora) ?? <span className="text-[12.5px] font-medium text-loja-secundario">Dia todo</span>}</span>
              <span className="min-w-0 flex-1">
                <b className="block text-[14.5px] font-semibold leading-snug">{c.titulo}</b>
                <small className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-loja-apagado">
                  <PilulaTipo tipo={c.tipo} />
                  <span>
                    {diaSemanaCurto(c.data)} · {rotuloDaLoja(c.loja)}
                    {c.responsavel && ` · ${c.responsavel}`}
                  </span>
                </small>
              </span>
              <button
                type="button"
                disabled={acao.gravando}
                onClick={() => setPergunta(c)}
                aria-label={`Excluir compromisso: ${c.titulo}`}
                className={cx('grid size-8 shrink-0 place-items-center rounded-full text-loja-apagado transition-colors hover:bg-loja-cartao hover:text-loja-erro', 'disabled:opacity-50')}
              >
                <Icone nome="fechar" tamanho={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {mensagem && (
        <p
          role={mensagem.tipo === 'erro' ? 'alert' : 'status'}
          className={cx('mt-3 rounded-controle px-3.5 py-2.5 text-[13.5px] font-medium', mensagem.tipo === 'erro' ? 'bg-loja-erro/8 text-loja-erro' : 'bg-loja-verde/10 text-loja-verde-escuro')}
        >
          {mensagem.texto}
        </p>
      )}
      <SimNao
        aberta={pergunta !== null}
        titulo="Excluir compromisso"
        pergunta="Excluir este compromisso?"
        detalhe={
          pergunta && (
            <p className="grid gap-1 text-[14px]">
              <b className="text-[15px]">{pergunta.titulo}</b>
              <span>
                {diaSemanaCurto(pergunta.data)}
                {pergunta.hora ? `, ${horaCurta(pergunta.hora)}` : ', dia todo'} · {rotuloDaLoja(pergunta.loja)}
              </span>
            </p>
          )
        }
        perigo
        rotuloSim="Sim, excluir"
        rotuloNao="Voltar"
        aoSim={() => pergunta && void excluir(pergunta)}
        aoNao={() => setPergunta(null)}
      />
    </Cartao>
  )
}
