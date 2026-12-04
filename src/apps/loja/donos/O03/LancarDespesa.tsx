/*
  Lançar despesa (O03): vira uma conta a pagar da loja (salvar_conta_pagar). Aparece em "Contas a pagar" e, quando
  vence dentro do período, em "Despesas por categoria" e no resultado.
*/
import { useEffect, useState, type FormEvent } from 'react'
import { salvarContaPagar } from '@/lib/rpc'
import type { LojaSessao } from '@/lib/sessao'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import { SelecaoLoja } from '../_comum/pecas'
import { mensagemDoErro } from '../_comum/useDados'
import { lerDinheiro } from './demonstrativo'

export const CATEGORIAS_DESPESA = ['Aluguel', 'Energia', 'Internet', 'Fornecedor', 'Marketing', 'Salários', 'Impostos', 'Manutenção', 'Outros']

interface Props {
  lojas: LojaSessao[]
  lojaInicial: string
  /** Hoje, pela hora do servidor ('AAAA-MM-DD'): o vencimento começa nele. */
  hoje: string | null
  aoLancar: (descricao: string) => void
}

export function LancarDespesa({ lojas, lojaInicial, hoje, aoLancar }: Props) {
  const [descricao, setDescricao] = useState('')
  const [categoria, setCategoria] = useState('Energia')
  const [loja, setLoja] = useState(lojaInicial)
  const [valor, setValor] = useState('')
  const [vencimento, setVencimento] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)

  useEffect(() => setLoja((atual) => (lojas.some((l) => l.id === atual) ? atual : lojaInicial)), [lojas, lojaInicial])
  useEffect(() => setVencimento((atual) => atual || hoje || ''), [hoje])

  async function lancar(e: FormEvent) {
    e.preventDefault()
    if (gravando) return
    const v = lerDinheiro(valor)
    if (!descricao.trim() || !v || !vencimento) return setErro('Preencha descrição, valor e vencimento.')
    setGravando(true)
    setErro(null)
    try {
      await salvarContaPagar({
        p_id: null as unknown as string,
        p_loja_id: loja,
        p_dados: { descricao: descricao.trim(), categoria, valor: v, vencimento },
      })
      aoLancar(descricao.trim())
      setDescricao('')
      setValor('')
    } catch (err) {
      setErro(mensagemDoErro(err))
    } finally {
      setGravando(false)
    }
  }

  return (
    <form noValidate onSubmit={lancar} className="grid grid-cols-2 gap-3 tablet:grid-cols-4" aria-label="Lançar despesa">
      <CampoLoja className="col-span-2 tablet:col-span-3" rotulo="Descrição" placeholder="Ex.: conta de energia" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <SelecaoLoja visivel rotulo="Categoria" valor={categoria} aoMudar={setCategoria} opcoes={CATEGORIAS_DESPESA.map((c) => ({ valor: c, rotulo: c }))} className="tablet:col-span-1" />
      {lojas.length > 1 ? (
        <SelecaoLoja visivel rotulo="Loja" valor={loja} aoMudar={setLoja} opcoes={lojas.map((l) => ({ valor: l.id, rotulo: l.sigla }))} />
      ) : (
        <div className="hidden" />
      )}
      <CampoLoja rotulo="Valor (R$)" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
      <CampoLoja rotulo="Vencimento" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
      <div className="col-span-2 flex items-end tablet:col-span-1">
        <BotaoLoja type="submit" variante="verde" tamanho="grande" disabled={gravando} larguraTotal>
          {gravando ? 'Lançando' : 'Lançar'}
        </BotaoLoja>
      </div>
      <p role={erro ? 'alert' : undefined} className="col-span-2 min-h-5 text-[13px] font-medium text-loja-erro tablet:col-span-4">
        {erro}
      </p>
    </form>
  )
}
