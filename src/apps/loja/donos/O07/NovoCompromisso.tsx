/*
  Novo compromisso (O07): título, data, horário (opcional), tipo, loja e responsável (opcional), por salvar_evento_agenda.
  A RPC não tem p_uuid_local, então: um envio por vez (trava síncrona); o dia é lido antes de enviar; e, se a resposta se
  perder, o dia é lido de novo e comparado (agenda.ts) antes de dizer que gravou ou que não gravou. Sem conferir, o botão
  vira "Conferir de novo" e não deixa repetir às cegas.
*/
import { useEffect, useId, useState, type FormEvent } from 'react'
import { cx } from '@/ui'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import { TIPOS_EVENTO } from '../_comum/eventos'
import { diaMes } from '../_comum/formato'
import { respostaIncerta, TEXTO_NAO_CONFERIU, useTrava } from '../_comum/gravacao'
import { Cartao, SelecaoLoja } from '../_comum/pecas'
import { mensagemDoErro } from '../_comum/useDados'
import { conferirNovo, diaValido, horaValida, lerDia, rotuloDaLoja, type Compromisso, type DadosCompromisso } from './agenda'
import { gravarCompromisso } from './escrever'

interface Props {
  /** O dia escolhido no calendário: a data do formulário acompanha. */
  diaEscolhido: string | null
  /** Loja do filtro (PNZ, LEM ou ALL): a loja do formulário começa nela. */
  lojaInicial: string
  /** As lojas que quem grava pode escolher. */
  opcoesLoja: { valor: string; rotulo: string }[]
  /** `conferida`: a resposta se perdeu e o banco confirmou na releitura. */
  aoAgendar: (dados: DadosCompromisso, conferida: boolean) => void
}

interface Pendente {
  dados: DadosCompromisso
  antes: Compromisso[]
}

type Mensagem = { tipo: 'ok' | 'erro'; texto: string } | null

export function NovoCompromisso({ diaEscolhido, lojaInicial, opcoesLoja, aoAgendar }: Props) {
  const id = useId()
  const [titulo, setTitulo] = useState('')
  const [data, setData] = useState(diaEscolhido ?? '')
  const [hora, setHora] = useState('')
  const [tipo, setTipo] = useState<string>(TIPOS_EVENTO[0].valor)
  const [loja, setLoja] = useState(lojaInicial)
  const [responsavel, setResponsavel] = useState('')
  const [mensagem, setMensagem] = useState<Mensagem>(null)
  const [gravando, setGravando] = useState(false)
  /** Resposta perdida que a releitura não resolveu: o que foi enviado e como estava o dia. Enquanto houver, só conferir. */
  const [pendente, setPendente] = useState<Pendente | null>(null)
  const trava = useTrava()

  useEffect(() => {
    if (diaEscolhido) setData(diaEscolhido)
  }, [diaEscolhido])
  useEffect(() => setLoja(lojaInicial), [lojaInicial])

  const dizer = (tipoMsg: 'ok' | 'erro', texto: string) => setMensagem({ tipo: tipoMsg, texto })

  function terminou(dados: DadosCompromisso, conferida: boolean) {
    setPendente(null)
    setTitulo('')
    setHora('')
    setResponsavel('')
    dizer('ok', `Compromisso agendado para ${diaMes(dados.data)}: ${dados.titulo}${conferida ? ' (conferido no banco)' : ''}`)
    aoAgendar(dados, conferida)
  }

  /** Relê o dia e resolve a gravação de resposta perdida. */
  async function conferir(p: Pendente) {
    const r = conferirNovo(p.dados, p.antes, await lerDia(p.dados.data, p.dados.loja))
    if (r === 'gravado') return terminou(p.dados, true)
    if (r === 'nao_gravou') {
      setPendente(null)
      return dizer('erro', 'A conexão falhou e o compromisso não foi gravado. Pode agendar de novo.')
    }
    setPendente(p)
    dizer('erro', `Sem resposta do servidor. ${TEXTO_NAO_CONFERIU}`)
  }

  async function agendar(e: FormEvent) {
    e.preventDefault()
    if (!trava.pegar()) return
    setGravando(true)
    setMensagem(null)
    try {
      if (pendente) return await conferir(pendente)
      const dados: DadosCompromisso = { titulo: titulo.trim(), tipo, data, hora, loja, responsavel: responsavel.trim() }
      if (!dados.titulo) return dizer('erro', 'Informe o título do compromisso.')
      if (!diaValido(dados.data)) return dizer('erro', 'Informe a data do compromisso.')
      if (!horaValida(dados.hora)) return dizer('erro', 'Horário inválido. Use horas e minutos, como 08:30, ou deixe vazio.')
      if (!opcoesLoja.some((o) => o.valor === dados.loja)) return dizer('erro', 'Escolha a loja.')
      const antes = await lerDia(dados.data, dados.loja)
      if (!antes) return dizer('erro', 'Não foi possível ler a agenda desse dia. Nada foi agendado: tente de novo.')
      try {
        await gravarCompromisso(dados)
      } catch (err) {
        if (respostaIncerta(err)) return await conferir({ dados, antes })
        return dizer('erro', mensagemDoErro(err))
      }
      terminou(dados, false)
    } finally {
      trava.soltar()
      setGravando(false)
    }
  }

  const conferindo = pendente !== null
  return (
    <Cartao titulo="Novo compromisso" rotuloId={id}>
      <form noValidate onSubmit={agendar} aria-labelledby={id} className="grid grid-cols-2 gap-3">
        <CampoLoja
          className="col-span-2"
          rotulo="Título"
          placeholder="Ex.: captação de Reels"
          value={titulo}
          maxLength={120}
          disabled={conferindo}
          autoComplete="off"
          onChange={(e) => setTitulo(e.target.value)}
        />
        <CampoLoja rotulo="Data" type="date" value={data} disabled={conferindo} onChange={(e) => setData(e.target.value)} />
        <CampoLoja rotulo="Horário (opcional)" type="time" value={hora} disabled={conferindo} onChange={(e) => setHora(e.target.value)} />
        <SelecaoLoja visivel rotulo="Tipo" valor={tipo} desativado={conferindo} aoMudar={setTipo} opcoes={TIPOS_EVENTO.map((t) => ({ valor: t.valor, rotulo: t.rotulo }))} />
        <SelecaoLoja visivel rotulo="Loja" valor={loja} desativado={conferindo} aoMudar={setLoja} opcoes={opcoesLoja} />
        <CampoLoja
          className="col-span-2"
          rotulo="Responsável"
          placeholder="Opcional"
          value={responsavel}
          maxLength={60}
          disabled={conferindo}
          autoComplete="off"
          onChange={(e) => setResponsavel(e.target.value)}
        />
        <div className="col-span-2 flex flex-wrap items-center gap-3">
          <BotaoLoja type="submit" variante="verde" tamanho="grande" disabled={gravando}>
            {gravando ? (conferindo ? 'Conferindo' : 'Agendando') : conferindo ? 'Conferir de novo' : 'Agendar'}
          </BotaoLoja>
        </div>
        {(mensagem || pendente) && (
          <p
            role={mensagem?.tipo === 'erro' ? 'alert' : 'status'}
            className={cx('col-span-2 rounded-controle px-3.5 py-2.5 text-[13.5px] font-medium', mensagem?.tipo === 'erro' ? 'bg-loja-erro/8 text-loja-erro' : 'bg-loja-verde/10 text-loja-verde-escuro')}
          >
            {mensagem?.texto}
            {pendente && (
              <span className="mt-1 block font-normal text-loja-secundario">
                Enviado: {pendente.dados.titulo}, {diaMes(pendente.dados.data)}
                {pendente.dados.hora && ` às ${pendente.dados.hora}`}, {rotuloDaLoja(pendente.dados.loja)}.
              </span>
            )}
          </p>
        )}
      </form>
    </Cartao>
  )
}
