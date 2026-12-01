// Janela Extrato do cliente a prazo: resumo e três saídas. Imprimir e PDF saem em A4 pelo motor de relatórios (o mesmo da
// H24); WhatsApp só abre o wa.me com o texto pronto. Valores e datas vêm de extrato_cliente (servidor).
import { useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ExtratoCliente } from '@/lib/rpc'
import { Aviso, Botao, Janela, reais } from '@/ui'
import { baixarArquivo, TIPOS_ARQUIVO, type ContextoEmissao, type Pagina } from '../../relatorios/_motor'
import { Impressao } from '../../relatorios/_motor/Impressao'
import { telefoneFormatado } from '../H14/regras'
import { hojeIso, mensagemExtrato, modeloDoExtrato, nomeDoPdf, paginasDoExtrato, pdfDoExtrato } from './extrato'
import { linkWhatsapp } from './regras'

export interface JanelaExtratoProps {
  aberta: boolean
  extrato: ExtratoCliente
  contexto: ContextoEmissao
  /** Nome da loja na mensagem ("Smoke House PNZ"). */
  nomeLoja: string
  aoFechar: () => void
}

const reaisTexto = (n: number) => reais(n)

export function JanelaExtrato(props: JanelaExtratoProps) {
  if (!props.aberta) return null
  return <JanelaExtratoAberta {...props} />
}

function JanelaExtratoAberta({ extrato, contexto, nomeLoja, aoFechar }: JanelaExtratoProps) {
  const [paginas, setPaginas] = useState<Pagina[] | null>(null)
  const [imprimindo, setImprimindo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const modelo = useMemo(() => modeloDoExtrato(extrato, contexto, reaisTexto), [extrato, contexto])
  const cliente = extrato.cliente
  const abertas = extrato.compras.flatMap((c) => (c.cancelada ? [] : c.parcelas.filter((p) => p.situacao === 'aberto')))
  const vencidas = abertas.filter((p) => Number(p.dias_atraso) > 0).length
  const compras = extrato.compras.filter((c) => !c.cancelada).length

  // A impressão do navegador (Ctrl+P também): a camada das folhas só existe enquanto imprime.
  useEffect(() => {
    const antes = () => flushSync(() => setImprimindo(true))
    const depois = () => setImprimindo(false)
    window.addEventListener('beforeprint', antes)
    window.addEventListener('afterprint', depois)
    return () => {
      window.removeEventListener('beforeprint', antes)
      window.removeEventListener('afterprint', depois)
    }
  }, [])

  async function folhas(): Promise<Pagina[]> {
    // a medida das folhas depende das fontes: espera elas carregarem
    if (typeof document !== 'undefined' && document.fonts?.ready) await document.fonts.ready.catch(() => undefined)
    const p = paginasDoExtrato(modelo)
    setPaginas(p)
    return p
  }

  async function imprimirA4() {
    setErro(null)
    try {
      const p = paginas ?? (await folhas())
      flushSync(() => setImprimindo(true))
      window.print()
      void p
    } catch {
      setErro('Não foi possível preparar a impressão')
    }
  }

  async function baixarPdf() {
    setErro(null)
    try {
      const p = paginas ?? (await folhas())
      baixarArquivo(pdfDoExtrato(modelo, p), nomeDoPdf(cliente.nome, hojeIso(contexto.emitidoEm)), TIPOS_ARQUIVO.pdf)
    } catch {
      setErro('Não foi possível gerar o PDF')
    }
  }

  function enviarWhatsapp() {
    window.open(linkWhatsapp(cliente.telefone, mensagemExtrato(extrato, nomeLoja, reaisTexto)), '_blank', 'noopener,noreferrer')
  }

  return (
    <>
      <Janela
        aberta
        largura={560}
        titulo={`Extrato · ${cliente.nome}`}
        aoFechar={aoFechar}
        rodape={
          <>
            <Botao onClick={aoFechar}>Fechar</Botao>
            <Botao icone="whats" onClick={enviarWhatsapp}>
              WhatsApp
            </Botao>
            <Botao icone="baixar" onClick={() => void baixarPdf()}>
              PDF
            </Botao>
            <Botao variante="principal" icone="impressora" onClick={() => void imprimirA4()}>
              Imprimir
            </Botao>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-corpo text-secundario">
            Cada compra a prazo com data, DAV, produtos e valores, as parcelas com vencimento e situação (vencida com multa e juros) e o total em aberto hoje.
          </p>
          <dl className="flex flex-col gap-2.5 text-corpo">
            <Linha rotulo="Compras a prazo" valor={String(compras)} />
            <Linha rotulo="Parcelas em aberto" valor={String(abertas.length)} />
            <Linha rotulo="Parcelas vencidas" valor={String(vencidas)} destaque={vencidas > 0} />
            <div className="flex items-baseline justify-between gap-4 border-t border-linha pt-3">
              <dt className="font-medium text-tinta">Em aberto hoje, com multa e juros</dt>
              <dd className="font-mono text-janela font-medium text-tinta" data-testid="extrato-total">
                {reais(Number(extrato.total_hoje) || 0)}
              </dd>
            </div>
          </dl>
          {!cliente.telefone && <p className="text-meta text-apagado">Cliente sem telefone com DDD: o WhatsApp abre para você escolher o contato</p>}
          {cliente.telefone && <p className="text-meta text-apagado">WhatsApp para {telefoneFormatado(cliente.telefone) ?? cliente.telefone}</p>}
          {erro && <Aviso tom="erro" titulo={erro} />}
        </div>
      </Janela>
      {imprimindo && paginas && <Impressao paginas={paginas} orientacao={modelo.definicao.orientacao} />}
    </>
  )
}

function Linha({ rotulo, valor, destaque = false }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className={destaque ? 'font-mono text-erro' : 'font-mono text-tinta'}>{valor}</dd>
    </div>
  )
}
