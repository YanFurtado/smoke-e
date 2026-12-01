// Janela "Nova categoria" / "Padrões da categoria": nome e padrões fiscais (NCM sugerido, CEST, CFOP, CSOSN).
// É aqui que a regra P5 (provisória) vira dado: a categoria preenche o fiscal do produto ao ser escolhida.
import { useState } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { Aviso, Botao, Campo, Janela } from '@/ui'
import { gravarCategoria, type NovaCategoria } from './dados'
import { formatarCest, formatarNcm, soDigitos, type CategoriaFiscal } from './regras'

export interface JanelaCategoriaProps {
  aberta: boolean
  /** Categoria existente para editar os padrões; null = nova. */
  categoria: CategoriaFiscal | null
  aoFechar: () => void
  aoSalvar: (categoria: CategoriaFiscal) => void
}

export function JanelaCategoria({ aberta, categoria, aoFechar, aoSalvar }: JanelaCategoriaProps) {
  if (!aberta) return null
  return <Conteudo categoria={categoria} aoFechar={aoFechar} aoSalvar={aoSalvar} />
}

function Conteudo({ categoria, aoFechar, aoSalvar }: Omit<JanelaCategoriaProps, 'aberta'>) {
  const [c, setC] = useState<NovaCategoria>({
    id: categoria?.id ?? null,
    nome: categoria?.nome ?? '',
    ncm: formatarNcm(categoria?.ncm_sugerido),
    cest: formatarCest(categoria?.cest_sugerido),
    cfop: categoria?.cfop_padrao ?? '',
    csosn: categoria?.csosn_padrao ?? '',
  })
  const [erros, setErros] = useState<Partial<Record<keyof NovaCategoria, string>>>({})
  const [falha, setFalha] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const mudar = (k: keyof NovaCategoria, v: string) => {
    setC((x) => ({ ...x, [k]: v }))
    setErros((e) => ({ ...e, [k]: undefined }))
  }

  async function salvar() {
    const e: typeof erros = {}
    if (!c.nome.trim()) e.nome = 'Informe o nome'
    if (c.ncm && soDigitos(c.ncm).length !== 8) e.ncm = 'NCM com 8 dígitos'
    if (c.cest && soDigitos(c.cest).length !== 7) e.cest = 'CEST com 7 dígitos'
    if (c.cfop && soDigitos(c.cfop).length !== 4) e.cfop = 'CFOP com 4 dígitos'
    if (c.csosn && soDigitos(c.csosn).length !== 3) e.csosn = 'CSOSN com 3 dígitos'
    setErros(e)
    if (Object.keys(e).length) return
    setSalvando(true)
    setFalha(null)
    try {
      const id = await gravarCategoria(c)
      aoSalvar({
        id,
        nome: c.nome.trim(),
        ncm_sugerido: soDigitos(c.ncm) || null,
        cest_sugerido: soDigitos(c.cest) || null,
        cfop_padrao: soDigitos(c.cfop) || null,
        csosn_padrao: soDigitos(c.csosn) || null,
      })
    } catch (err) {
      const msg = err instanceof ErroRpc ? err.message : 'Não foi possível salvar a categoria'
      if (err instanceof ErroRpc && err.codigo === 'nome_repetido') setErros({ nome: msg })
      else setFalha(msg)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Janela
      aberta
      titulo={categoria ? 'Padrões da categoria' : 'Nova categoria'}
      aoFechar={aoFechar}
      largura={520}
      rodape={
        <>
          <Botao onClick={aoFechar}>Voltar</Botao>
          <Botao variante="principal" onClick={() => void salvar()} disabled={salvando}>
            {salvando ? 'Salvando' : 'Salvar categoria'}
          </Botao>
        </>
      }
    >
      <form
        className="grid grid-cols-2 gap-x-4 gap-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          void salvar()
        }}
      >
        <Campo rotulo="Nome" className="col-span-2" value={c.nome} onChange={(e) => mudar('nome', e.target.value)} erro={erros.nome} data-autofoco autoComplete="off" />
        <Campo rotulo="NCM sugerido" mono inputMode="numeric" value={c.ncm} onChange={(e) => mudar('ncm', formatarNcm(e.target.value))} erro={erros.ncm} autoComplete="off" />
        <Campo rotulo="CEST" mono inputMode="numeric" value={c.cest} onChange={(e) => mudar('cest', formatarCest(e.target.value))} erro={erros.cest} placeholder="Não se aplica" autoComplete="off" />
        <Campo rotulo="CFOP padrão" mono inputMode="numeric" value={c.cfop} onChange={(e) => mudar('cfop', soDigitos(e.target.value).slice(0, 4))} erro={erros.cfop} autoComplete="off" />
        <Campo rotulo="CSOSN padrão" mono inputMode="numeric" value={c.csosn} onChange={(e) => mudar('csosn', soDigitos(e.target.value).slice(0, 3))} erro={erros.csosn} autoComplete="off" />
        <p className="col-span-2 text-meta text-apagado">
          Regra fiscal provisória · aguarda contador. Ao escolher a categoria, o produto recebe esses padrões; dá para trocar no produto.
        </p>
        {falha && (
          <Aviso tom="erro" titulo={falha} className="col-span-2" />
        )}
        <button type="submit" hidden />
      </form>
    </Janela>
  )
}
