/*
  "Bairros atendidos" (O08): os bairros onde a loja entrega e a taxa de cada um (bairros_entrega). O checkout só aceita
  bairro ativo e cobra a taxa do banco. Cadastrar, mudar nome ou taxa, pausar e reativar são por salvar_bairro_entrega, um
  por vez (trava síncrona). Não existe RPC para apagar: pausar tira o bairro da vitrine. Resposta perdida: a lista é lida de
  novo e comparada (ajustes.ts) antes de a tela dizer se gravou. Não está na prévia, que só tinha comissão e custos.
*/
import { useId, useState, type FormEvent } from 'react'
import { Chave, cx, Icone, reais } from '@/ui'
import { ErroRpc } from '@/lib/rpc'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import { respostaIncerta, useAcao } from '../_comum/gravacao'
import { Cartao } from '../_comum/pecas'
import { mensagemDoErro } from '../_comum/useDados'
import { conferirBairro, lerBairros, lerTaxa, taxaParaCampo, tentar, type Bairro, type DadosBairro } from './ajustes'
import { AvisoAjuste, type Mensagem } from './campos'
import { gravarBairro } from './escrever'

interface Props {
  sigla: string
  lojaId: string
  bairros: Bairro[]
  /** Depois de gravar (ou de uma resposta perdida): ler a lista de novo. */
  aoMudar: () => void
}

const cent = (n: number) => Math.round(n * 100)

export function CartaoBairros({ sigla, lojaId, bairros, aoMudar }: Props) {
  const id = useId()
  const acao = useAcao()
  const [mensagem, setMensagem] = useState<Mensagem>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [nomeNovo, setNomeNovo] = useState('')
  const [taxaNova, setTaxaNova] = useState('')
  const dizer = (tipo: 'ok' | 'erro', texto: string) => setMensagem({ tipo, texto })

  /** Grava o bairro; true se ficou gravado (inclusive confirmado na releitura). */
  async function gravar(dados: DadosBairro, ok: string): Promise<boolean> {
    setMensagem(null)
    const antes = bairros
    const r = await acao.rodar(() => gravarBairro(sigla, dados))
    if (!r) return false
    if (r.ok) {
      dizer('ok', ok)
      aoMudar()
      return true
    }
    if (!respostaIncerta(r.erro)) {
      dizer('erro', r.erro instanceof ErroRpc && r.erro.codigo === 'repetido' ? `Já existe o bairro ${dados.nome} nesta loja.` : mensagemDoErro(r.erro))
      return false
    }
    const conf = conferirBairro(dados, antes, await tentar(() => lerBairros(lojaId)))
    if (conf === 'gravado') {
      dizer('ok', `${ok} (conferido no banco)`)
      aoMudar()
      return true
    }
    aoMudar()
    dizer(
      'erro',
      conf === 'nao_gravou'
        ? 'A conexão falhou e o bairro não foi gravado. Pode tentar de novo.'
        : 'Sem resposta do servidor. Atualizei a lista para você conferir; se o bairro não estiver como você queria, grave de novo.',
    )
    return false
  }

  async function adicionar(e: FormEvent) {
    e.preventDefault()
    const nome = nomeNovo.trim()
    const taxa = lerTaxa(taxaNova)
    if (!nome) return dizer('erro', 'Informe o nome do bairro.')
    if (taxa === null) return dizer('erro', 'Informe a taxa de entrega (use 0 para entrega grátis).')
    if (bairros.some((b) => b.nome.toLowerCase() === nome.toLowerCase())) return dizer('erro', `Já existe o bairro ${nome} nesta loja.`)
    if (await gravar({ id: null, nome, taxa, ativo: true }, `Bairro cadastrado: ${nome}, ${reais(taxa)}`)) {
      setNomeNovo('')
      setTaxaNova('')
    }
  }

  const alternar = (b: Bairro) =>
    gravar({ id: b.id, nome: b.nome, taxa: b.taxa, ativo: !b.ativo }, b.ativo ? `${b.nome} pausado: a vitrine não entrega mais nesse bairro` : `${b.nome} reativado`)

  const ativos = bairros.filter((b) => b.ativo).length
  return (
    <Cartao titulo="Bairros atendidos" rotuloId={id} lateral={bairros.length > 0 ? `${ativos} de ${bairros.length} ativos` : undefined}>
      {bairros.some((b) => b.provisorio) && <p className="mb-3 text-[12.5px] text-loja-apagado">As taxas marcadas como provisórias vieram do protótipo e ainda não foram confirmadas com a loja.</p>}
      {bairros.length === 0 ? (
        <p className="mb-4 text-[13.5px] text-loja-apagado">Nenhum bairro cadastrado para esta loja.</p>
      ) : (
        <ul aria-labelledby={id} className="mb-4 grid gap-2">
          {bairros.map((b) =>
            editando === b.id ? (
              <LinhaEdicao
                key={b.id}
                bairro={b}
                bairros={bairros}
                gravando={acao.gravando}
                aoCancelar={() => setEditando(null)}
                aoSalvar={async (dados) => {
                  if (await gravar(dados, `Bairro atualizado: ${dados.nome}, ${reais(dados.taxa)}`)) setEditando(null)
                }}
                aoErro={(t) => dizer('erro', t)}
              />
            ) : (
              <li key={b.id} className={cx('flex items-center gap-2 rounded-[10px] bg-loja-campo px-3.5 py-2.5', !b.ativo && 'opacity-75')}>
                <span className="min-w-0 flex-1">
                  <b className="block text-[14.5px] font-semibold leading-snug">{b.nome}</b>
                  <small className="text-[12.5px] text-loja-apagado">
                    {b.taxa === 0 ? 'Entrega grátis' : `Taxa ${reais(b.taxa)}`}
                    {b.provisorio && ' · provisória'}
                    {!b.ativo && ' · pausado'}
                  </small>
                </span>
                <button
                  type="button"
                  disabled={acao.gravando}
                  onClick={() => {
                    setMensagem(null)
                    setEditando(b.id)
                  }}
                  aria-label={`Editar o bairro ${b.nome}`}
                  className="grid size-9 shrink-0 place-items-center rounded-full text-loja-secundario transition-colors hover:bg-loja-cartao hover:text-loja-texto disabled:opacity-50"
                >
                  <Icone nome="lapis" tamanho={17} />
                </button>
                <Chave ligada={b.ativo} aoMudar={() => void alternar(b)} desativada={acao.gravando} rotulo={
                    <>
                      <span aria-hidden className="max-tablet:hidden">
                        Atende
                      </span>
                      <span className="sr-only">Atende o bairro {b.nome}</span>
                    </>
                  }
                />
              </li>
            ),
          )}
        </ul>
      )}

      <form noValidate onSubmit={adicionar} aria-label="Novo bairro" className="grid grid-cols-[1fr_120px] gap-3">
        <CampoLoja className="col-span-2 tablet:col-span-1" rotulo="Novo bairro" placeholder="Ex.: Centro" value={nomeNovo} maxLength={60} disabled={acao.gravando} autoComplete="off" onChange={(e) => setNomeNovo(e.target.value)} />
        <CampoLoja className="col-span-2 tablet:col-span-1" rotulo="Taxa (R$)" inputMode="decimal" placeholder="0,00" value={taxaNova} disabled={acao.gravando} autoComplete="off" onChange={(e) => setTaxaNova(e.target.value)} />
        <div className="col-span-2">
          <BotaoLoja type="submit" variante="escuro" tamanho="grande" disabled={acao.gravando} className="max-tablet:w-full">
            {acao.gravando ? 'Gravando' : 'Adicionar bairro'}
          </BotaoLoja>
        </div>
      </form>
      <div className="mt-3 empty:hidden">
        <AvisoAjuste mensagem={mensagem} />
      </div>
    </Cartao>
  )
}

/** Um bairro em edição: nome e taxa, com Salvar e Cancelar. */
function LinhaEdicao({
  bairro,
  bairros,
  gravando,
  aoSalvar,
  aoCancelar,
  aoErro,
}: {
  bairro: Bairro
  bairros: Bairro[]
  gravando: boolean
  aoSalvar: (dados: DadosBairro) => void
  aoCancelar: () => void
  aoErro: (texto: string) => void
}) {
  const [nome, setNome] = useState(bairro.nome)
  const [taxa, setTaxa] = useState(taxaParaCampo(bairro.taxa))

  function salvar(e: FormEvent) {
    e.preventDefault()
    const n = nome.trim()
    const t = lerTaxa(taxa)
    if (!n) return aoErro('Informe o nome do bairro.')
    if (t === null) return aoErro('Informe a taxa de entrega (use 0 para entrega grátis).')
    if (bairros.some((b) => b.id !== bairro.id && b.nome.toLowerCase() === n.toLowerCase())) return aoErro(`Já existe o bairro ${n} nesta loja.`)
    if (n === bairro.nome && cent(t) === cent(bairro.taxa)) return aoCancelar()
    aoSalvar({ id: bairro.id, nome: n, taxa: t, ativo: bairro.ativo })
  }

  return (
    <li className="rounded-[10px] bg-loja-campo p-3">
      <form noValidate onSubmit={salvar} aria-label={`Editar o bairro ${bairro.nome}`} className="grid grid-cols-[1fr_120px] gap-3">
        <CampoLoja className="col-span-2 tablet:col-span-1" rotulo="Nome do bairro" value={nome} maxLength={60} disabled={gravando} autoComplete="off" onChange={(e) => setNome(e.target.value)} />
        <CampoLoja className="col-span-2 tablet:col-span-1" rotulo="Taxa (R$)" inputMode="decimal" value={taxa} disabled={gravando} autoComplete="off" onChange={(e) => setTaxa(e.target.value)} />
        <div className="col-span-2 flex gap-2">
          <BotaoLoja type="submit" variante="verde" tamanho="medio" disabled={gravando}>
            Salvar bairro
          </BotaoLoja>
          <BotaoLoja variante="contorno" tamanho="medio" disabled={gravando} onClick={aoCancelar}>
            Cancelar
          </BotaoLoja>
        </div>
      </form>
    </li>
  )
}
