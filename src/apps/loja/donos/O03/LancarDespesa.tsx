/*
  Lançar despesa (O03): vira uma conta a pagar da loja (salvar_conta_pagar). Aparece em "Contas a pagar" e, quando
  vence dentro do período, em "Despesas por categoria" e no resultado.
  A RPC não tem p_uuid_local, então: um envio por vez (trava síncrona); lê as contas da loja antes de enviar; e, se a
  resposta se perder, lê de novo e compara (conferencia.ts) antes de dizer que gravou ou que não gravou.
*/
import { useEffect, useState, type FormEvent } from 'react'
import { salvarContaPagar } from '@/lib/rpc'
import type { LojaSessao } from '@/lib/sessao'
import { reais } from '@/ui'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import { respostaIncerta, TEXTO_NAO_CONFERIU, useTrava } from '../_comum/gravacao'
import { SelecaoLoja } from '../_comum/pecas'
import { mensagemDoErro } from '../_comum/useDados'
import { conferirLancamento, type ContaAPagar, type DadosDespesa } from './conferencia'
import { lerDinheiro } from './demonstrativo'
import { lerContasAPagar } from './leitura'

export const CATEGORIAS_DESPESA = ['Aluguel', 'Energia', 'Internet', 'Fornecedor', 'Marketing', 'Salários', 'Impostos', 'Manutenção', 'Outros']

interface Props {
  lojas: LojaSessao[]
  lojaInicial: string
  /** Hoje, pela hora do servidor ('AAAA-MM-DD'): o vencimento começa nele. */
  hoje: string | null
  /** `conferida`: a resposta se perdeu e o banco confirmou na releitura. */
  aoLancar: (descricao: string, conferida?: boolean) => void
}

interface Pendente {
  dados: DadosDespesa
  antes: ContaAPagar[]
}

export function LancarDespesa({ lojas, lojaInicial, hoje, aoLancar }: Props) {
  const [descricao, setDescricao] = useState('')
  const [categoria, setCategoria] = useState('Energia')
  const [loja, setLoja] = useState(lojaInicial)
  const [valor, setValor] = useState('')
  const [vencimento, setVencimento] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  /** Resposta perdida que a releitura não resolveu: o que foi enviado e como estava a lista. Enquanto houver, só conferir. */
  const [pendente, setPendente] = useState<Pendente | null>(null)
  const trava = useTrava()

  useEffect(() => setLoja((atual) => (lojas.some((l) => l.id === atual) ? atual : lojaInicial)), [lojas, lojaInicial])
  useEffect(() => setVencimento((atual) => atual || hoje || ''), [hoje])

  function terminou(dados: DadosDespesa, conferida: boolean) {
    aoLancar(dados.descricao, conferida)
    setPendente(null)
    setDescricao('')
    setValor('')
  }

  /** Relê o banco e resolve a gravação de resposta perdida. */
  async function conferir(p: Pendente) {
    const r = conferirLancamento(p.dados, p.antes, await lerContasAPagar(p.dados.loja))
    if (r === 'gravada') return terminou(p.dados, true)
    if (r === 'nao_gravou') {
      setPendente(null)
      setErro('A conexão falhou e a despesa não foi gravada. Pode lançar de novo.')
    } else {
      setPendente(p)
      setErro(`Sem resposta do servidor. ${TEXTO_NAO_CONFERIU}`)
    }
  }

  async function lancar(e: FormEvent) {
    e.preventDefault()
    if (!trava.pegar()) return
    setGravando(true)
    setErro(null)
    try {
      if (pendente) return await conferir(pendente)
      const v = lerDinheiro(valor)
      const sigla = lojas.find((l) => l.id === loja)?.sigla
      if (!descricao.trim() || !v || !vencimento) return setErro('Preencha descrição, valor e vencimento.')
      if (!sigla) return setErro('Escolha a loja.')
      const dados: DadosDespesa = { descricao: descricao.trim(), categoria, loja: sigla, valor: v, vencimento }
      const antes = await lerContasAPagar(sigla)
      if (!antes) return setErro('Não foi possível ler as contas a pagar. Nada foi lançado: tente de novo.')
      try {
        await salvarContaPagar({
          p_id: null as unknown as string,
          p_loja_id: loja,
          p_dados: { descricao: dados.descricao, categoria, valor: v, vencimento },
        })
      } catch (err) {
        if (respostaIncerta(err)) return await conferir({ dados, antes })
        return setErro(mensagemDoErro(err))
      }
      terminou(dados, false)
    } finally {
      trava.soltar()
      setGravando(false)
    }
  }

  const conferindo = pendente !== null
  return (
    <form noValidate onSubmit={lancar} className="grid grid-cols-2 gap-3 tablet:grid-cols-4" aria-label="Lançar despesa">
      <CampoLoja
        className="col-span-2 tablet:col-span-3"
        rotulo="Descrição"
        placeholder="Ex.: conta de energia"
        value={descricao}
        disabled={conferindo}
        onChange={(e) => setDescricao(e.target.value)}
      />
      <SelecaoLoja
        visivel
        rotulo="Categoria"
        valor={categoria}
        desativado={conferindo}
        aoMudar={setCategoria}
        opcoes={CATEGORIAS_DESPESA.map((c) => ({ valor: c, rotulo: c }))}
        className="tablet:col-span-1"
      />
      {lojas.length > 1 ? (
        <SelecaoLoja visivel rotulo="Loja" valor={loja} desativado={conferindo} aoMudar={setLoja} opcoes={lojas.map((l) => ({ valor: l.id, rotulo: l.sigla }))} />
      ) : (
        <div className="hidden" />
      )}
      <CampoLoja rotulo="Valor (R$)" inputMode="decimal" placeholder="0,00" value={valor} disabled={conferindo} onChange={(e) => setValor(e.target.value)} />
      <CampoLoja rotulo="Vencimento" type="date" value={vencimento} disabled={conferindo} onChange={(e) => setVencimento(e.target.value)} />
      <div className="col-span-2 flex items-end tablet:col-span-1">
        <BotaoLoja type="submit" variante="verde" tamanho="grande" disabled={gravando} larguraTotal>
          {gravando ? (conferindo ? 'Conferindo' : 'Lançando') : conferindo ? 'Conferir de novo' : 'Lançar'}
        </BotaoLoja>
      </div>
      <p role={erro ? 'alert' : undefined} className="col-span-2 min-h-5 text-[13px] font-medium text-loja-erro tablet:col-span-4">
        {erro}
        {conferindo && pendente && <span className="mt-1 block font-normal text-loja-secundario">Enviado: {pendente.dados.descricao}, {reais(pendente.dados.valor)}, Loja {pendente.dados.loja}.</span>}
      </p>
    </form>
  )
}
